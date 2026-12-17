// 出来事の記録から、局・点数を求める。画面にも通信にも依存しない。
import { isValidHand, settleWin, settleDraw, handName, handValue, valueLabel } from "./scoring.js";

export const WINDS = ["東", "南", "西", "北"];

function initialState(start) {
  const players = start.rules?.players === 3 ? 3 : 4;
  const rules = {
    length: "hanchan",
    startPoints: players === 3 ? 35000 : 25000,
    tobi: true,
    ...(start.rules || {}),
    players,
  };
  return {
    rules,
    players,
    names: start.names.slice(0, players),
    scores: Array(players).fill(rules.startPoints),
    roundWind: 0, // 0=東場 1=南場
    handInRound: 0, // 0..players-1。親の席と同じ
    honba: 0,
    kyotaku: 0,
    riichi: Array(players).fill(false),
    hand: 1, // 局の通し番号
    ended: false,
    endReason: null,
    results: [], // 局ごとの結果（表示用）
  };
}

export const dealerOf = (st) => st.handInRound;

export function roundLabel(st) {
  return `${WINDS[st.roundWind]}${st.handInRound + 1}局`;
}

/** 席 seat の自風 */
export const seatWind = (st, seat) => WINDS[(seat - dealerOf(st) + st.players) % st.players];

/** 席の一覧 [0, 1, ...] */
export const seatsOf = (st) => [...Array(st.players).keys()];

function clone(st) {
  return {
    ...st,
    names: [...st.names],
    scores: [...st.scores],
    riichi: [...st.riichi],
    results: [...st.results],
  };
}

function nextHand(st, dealerContinues, honbaUp) {
  st.riichi = Array(st.players).fill(false);
  st.hand += 1;
  if (dealerContinues) {
    st.honba += 1;
    return;
  }
  st.honba = honbaUp ? st.honba + 1 : 0;
  st.handInRound += 1;
  if (st.handInRound >= st.players) {
    st.handInRound = 0;
    st.roundWind += 1;
    const lastWind = st.rules.length === "tonpu" ? 0 : 1;
    if (st.roundWind > lastWind) {
      st.roundWind = lastWind;
      st.handInRound = st.players - 1;
      end(st, "complete");
    }
  }
}

function end(st, reason) {
  st.ended = true;
  st.endReason = reason;
  st.riichi = Array(st.players).fill(false);
}

function checkTobi(st) {
  if (st.rules.tobi && st.scores.some((s) => s < 0)) end(st, "tobi");
}

/** 1つの出来事を当てはめる。無効なら { error } を返す。 */
function apply(st, ev) {
  const seatOk = (s) => Number.isInteger(s) && s >= 0 && s < st.players;
  if (ev.type === "end") {
    if (st.ended) return { error: "すでに終局しています" };
    const n = clone(st);
    end(n, "aborted");
    return { state: n, label: "途中終了" };
  }
  if (st.ended) return { error: "対局は終わっています" };
  if ("hand" in ev && ev.hand !== st.hand) {
    return { error: ev.type === "win" ? "すでに和了が入力されました" : "局が進んだため無効になりました" };
  }

  if (ev.type === "riichi") {
    if (!seatOk(ev.seat)) return { error: "席が不正です" };
    if (st.riichi[ev.seat]) return { error: "すでにリーチしています" };
    if (st.scores[ev.seat] < 1000) return { error: "1,000点未満ではリーチできません" };
    const n = clone(st);
    n.riichi[ev.seat] = true;
    n.scores[ev.seat] -= 1000;
    n.kyotaku += 1;
    return { state: n, label: `${st.names[ev.seat]} リーチ` };
  }

  if (ev.type === "riichiCancel") {
    if (!seatOk(ev.seat) || !st.riichi[ev.seat]) return { error: "リーチしていません" };
    const n = clone(st);
    n.riichi[ev.seat] = false;
    n.scores[ev.seat] += 1000;
    n.kyotaku -= 1;
    return { state: n, label: `${st.names[ev.seat]} リーチ取り消し` };
  }

  if (ev.type === "win") {
    const { winner, loser, kind } = ev;
    const han = Number(ev.han) || 0;
    const fu = Number(ev.fu) || 0;
    const yakuman = Number(ev.yakuman) || 0;
    if (!seatOk(winner)) return { error: "和了者が不正です" };
    if (kind !== "ron" && kind !== "tsumo") return { error: "和了方法が不正です" };
    if (kind === "ron" && (!seatOk(loser) || loser === winner)) return { error: "放銃者が不正です" };
    if (!isValidHand({ han, fu, kind, yakuman })) return { error: "ありえない飜・符です" };
    const dealer = dealerOf(st);
    const delta = settleWin({ winner, loser, kind, han, fu, yakuman, dealerSeat: dealer, honba: st.honba, kyotaku: st.kyotaku, players: st.players });
    const n = clone(st);
    for (let s = 0; s < st.players; s++) n.scores[s] += delta[s];
    const v = handValue({ han, fu, yakuman, kind, dealer: winner === dealer });
    const label =
      `${st.names[winner]} ${kind === "ron" ? `ロン（${st.names[loser]}から）` : "ツモ"} ` +
      `${handName(han, fu, yakuman)} ${valueLabel(v)}`;
    n.results.push({ hand: st.hand, round: roundLabel(st), honba: st.honba, label, delta });
    n.kyotaku = 0;
    checkTobi(n);
    if (!n.ended) nextHand(n, winner === dealer, false);
    return { state: n, label };
  }

  if (ev.type === "draw") {
    const n = clone(st);
    if (ev.kind === "abort") {
      n.results.push({ hand: st.hand, round: roundLabel(st), honba: st.honba, label: "途中流局", delta: Array(st.players).fill(0) });
      nextHand(n, true, true);
      return { state: n, label: "途中流局" };
    }
    const tenpai = [...new Set((ev.tenpai || []).filter(seatOk))];
    const delta = settleDraw(tenpai, st.players);
    for (let s = 0; s < st.players; s++) n.scores[s] += delta[s];
    const label = tenpai.length
      ? `流局（テンパイ: ${tenpai.map((s) => st.names[s]).join("・")}）`
      : "流局（全員ノーテン）";
    n.results.push({ hand: st.hand, round: roundLabel(st), honba: st.honba, label, delta });
    checkTobi(n);
    if (!n.ended) nextHand(n, tenpai.includes(dealerOf(st)), true);
    return { state: n, label };
  }

  return { error: `不明な操作: ${ev.type}` };
}

/**
 * 記録を最初から当てはめる。
 * events: 時刻順の配列（先頭は start）。各要素に key がある前提。
 * 戻り値: { state, statuses: Map<key, {ok, label?, error?}>, lastUndoable }
 */
export function replay(events) {
  const statuses = new Map();
  if (!events.length || events[0].type !== "start") return { state: null, statuses, lastUndoable: null };
  const stack = [{ state: initialState(events[0]), key: events[0].key, label: "対局開始" }];
  statuses.set(events[0].key, { ok: true, label: "対局開始" });
  for (const ev of events.slice(1)) {
    if (ev.type === "start") {
      statuses.set(ev.key, { ok: false, error: "対局はすでに始まっています" });
      continue;
    }
    if (ev.type === "undo") {
      if (stack.length <= 1) {
        statuses.set(ev.key, { ok: false, error: "取り消せる操作がありません" });
        continue;
      }
      const popped = stack.pop();
      statuses.set(ev.key, { ok: true, label: `取り消し: ${popped.label}` });
      statuses.set(popped.key, { ...statuses.get(popped.key), undone: true });
      continue;
    }
    const top = stack[stack.length - 1];
    const r = apply(top.state, ev);
    if (r.error) {
      statuses.set(ev.key, { ok: false, error: r.error });
    } else {
      stack.push({ state: r.state, key: ev.key, label: r.label });
      statuses.set(ev.key, { ok: true, label: r.label });
    }
  }
  const top = stack[stack.length - 1];
  return {
    state: top.state,
    statuses,
    lastUndoable: stack.length > 1 ? top.label : null,
  };
}

/** 順位（同点は起家に近い席が上）。終局後は残った供託をトップに加える。 */
export function ranking(st) {
  const order = seatsOf(st).sort((a, b) => st.scores[b] - st.scores[a] || a - b);
  const final = [...st.scores];
  if (st.ended && st.kyotaku > 0) final[order[0]] += st.kyotaku * 1000;
  return order.map((seat, i) => ({ seat, rank: i + 1, score: final[seat], name: st.names[seat] }));
}

export function rankOf(st, seat) {
  return ranking(st).find((r) => r.seat === seat).rank;
}
