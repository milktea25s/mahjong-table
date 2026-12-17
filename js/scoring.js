// 点数計算。画面にも通信にも依存しない純粋な関数だけを置く。

export const FU_OPTIONS = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];

const ceil100 = (n) => Math.ceil(n / 100) * 100;

/** 飜・符の組み合わせが実在するか。yakuman > 0 なら飜符は問わない。 */
export function isValidHand({ han, fu, kind, yakuman = 0 }) {
  if (yakuman > 0) return true;
  if (!Number.isInteger(han) || han < 1) return false;
  if (han >= 5) return true; // 満貫以上は符を問わない
  if (!FU_OPTIONS.includes(fu)) return false;
  if (fu === 20 && (kind === "ron" || han < 2)) return false;
  if (fu === 25 && han < 2) return false;
  return true;
}

/** 基本点。切り上げ満貫なし。 */
export function basePoints(han, fu, yakuman = 0) {
  if (yakuman > 0) return 8000 * yakuman;
  if (han >= 13) return 8000; // 数え役満
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  return Math.min(fu * 2 ** (han + 2), 2000);
}

export function handName(han, fu, yakuman = 0) {
  if (yakuman > 0) return yakuman === 1 ? "役満" : `${yakuman}倍役満`;
  const b = basePoints(han, fu, 0);
  if (han >= 13) return "数え役満";
  if (b === 6000) return "三倍満";
  if (b === 4000) return "倍満";
  if (b === 3000) return "跳満";
  if (b === 2000) return "満貫";
  return `${fu}符${han}飜`;
}

/**
 * 和了の支払い（本場・供託を含まない素点）。
 * 戻り値: { ron } または { fromDealer, fromChild }（子のツモ）または { all }（親のツモ）
 */
export function handValue({ han, fu, yakuman = 0, kind, dealer }) {
  const b = basePoints(han, fu, yakuman);
  if (kind === "ron") return { ron: ceil100(b * (dealer ? 6 : 4)) };
  if (dealer) return { all: ceil100(b * 2) };
  return { fromDealer: ceil100(b * 2), fromChild: ceil100(b) };
}

/**
 * 全員分の点数移動を返す（本場・供託込み）。
 * seats: 0..players-1、dealerSeat: 親の席。
 * 3麻（players=3）はツモ損: いない北家の分は誰も払わない。
 */
export function settleWin({ winner, loser, kind, han, fu, yakuman = 0, dealerSeat, honba = 0, kyotaku = 0, players = 4 }) {
  const delta = Array(players).fill(0);
  const dealer = winner === dealerSeat;
  const v = handValue({ han, fu, yakuman, kind, dealer });
  if (kind === "ron") {
    const pay = v.ron + honba * 300;
    delta[loser] -= pay;
    delta[winner] += pay;
  } else {
    for (let s = 0; s < players; s++) {
      if (s === winner) continue;
      const base = dealer ? v.all : s === dealerSeat ? v.fromDealer : v.fromChild;
      const pay = base + honba * 100;
      delta[s] -= pay;
      delta[winner] += pay;
    }
  }
  delta[winner] += kyotaku * 1000;
  return delta;
}

/** 流局のノーテン罰符（4麻は場に 3,000、3麻は場に 2,000）。 */
export function settleDraw(tenpai, players = 4) {
  const delta = Array(players).fill(0);
  const pot = players === 3 ? 2000 : 3000;
  const n = tenpai.length;
  if (n === 0 || n === players) return delta;
  for (let s = 0; s < players; s++) {
    delta[s] = tenpai.includes(s) ? pot / n : -pot / (players - n);
  }
  return delta;
}

/** 表示用の「1000」「500/1000」「2000オール」 */
export function valueLabel(v) {
  if ("ron" in v) return `${v.ron.toLocaleString()}`;
  if ("all" in v) return `${v.all.toLocaleString()}オール`;
  return `${v.fromChild.toLocaleString()}/${v.fromDealer.toLocaleString()}`;
}
