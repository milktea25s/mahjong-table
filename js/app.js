// 画面。状態は「出来事の記録」から毎回作り直し、記録が変わるたびに描き直す。
import { connect, newRoomId, mode } from "./transport.js";
import { replay, ranking, rankOf, roundLabel, seatWind, dealerOf, seatsOf, WINDS } from "./game.js";
import { FU_OPTIONS, isValidHand, settleWin, handName, handValue, valueLabel } from "./scoring.js";

const $app = document.getElementById("app");
const $sheet = document.getElementById("sheet-root");
const $toast = document.getElementById("toast");
const $offline = document.getElementById("offline");

// ---------- 端末ごとの保存 ----------
// タブごとの値（sessionStorage）を優先し、なければ端末の値（localStorage）を使う。
// 同じブラウザでタブを4つ開いて試すときも、席がタブごとに分かれる。
const store = {
  get: (k, d = null) => {
    try {
      const v = sessionStorage.getItem(`mt:${k}`) ?? localStorage.getItem(`mt:${k}`);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    const s = JSON.stringify(v);
    sessionStorage.setItem(`mt:${k}`, s);
    localStorage.setItem(`mt:${k}`, s);
  },
};
const device = store.get("device") || (() => {
  const id = Math.random().toString(36).slice(2, 10);
  store.set("device", id);
  return id;
})();

// ---------- 状態 ----------
const S = {
  room: null,
  conn: null,
  events: [],
  game: null, // replay の結果
  online: false,
  loaded: false,
  tab: "play",
  pending: new Map(), // key -> 送った時刻
  form: null, // 和了入力
  drawTenpai: new Set(),
  home: { names: ["", "", "", ""], mySeat: 0, players: 4, length: "hanchan", tobi: true },
};
const mySeat = () => store.get(`seat:${S.room}`);
const isAdmin = () => store.get(`admin:${S.room}`) === true;

// ---------- ユーティリティ ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => n.toLocaleString("ja-JP");
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "±0");
const roomUrl = (id) => `${location.origin}${location.pathname}#${id}`;
let toastTimer;
function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $toast.classList.remove("show"), 2600);
}
const REL4 = { 1: { name: "下家", pos: "right" }, 2: { name: "対面", pos: "top" }, 3: { name: "上家", pos: "left" } };
const REL3 = { 1: { name: "下家", pos: "right" }, 2: { name: "上家", pos: "left" } };
const relOf = (st, me, seat) => (st.players === 3 ? REL3 : REL4)[(seat - me + st.players) % st.players];
/** 自分以外の席を、下家から順に */
const othersOf = (st, me) => seatsOf(st).slice(1).map((d) => (me + d) % st.players);

// ---------- 部屋への接続 ----------
async function openRoom(id) {
  if (S.conn) S.conn.close();
  Object.assign(S, { room: id, events: [], game: null, loaded: false, tab: "play", form: null });
  S.drawTenpai = new Set();
  render();
  S.conn = await connect(id, {
    onEvents(list) {
      S.events = list;
      S.loaded = true;
      S.game = replay(list.filter((e) => e.type !== "next"));
      checkPending();
      render();
      if (S.form) renderSheet();
    },
    onConnection(ok) {
      S.online = ok;
      $offline.hidden = ok || !S.loaded;
      if (!ok) setTimeout(() => ($offline.hidden = S.online || !S.loaded), 1500);
    },
  });
}

function waitOnline(ms = 8000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => (S.online || Date.now() - t0 > ms ? resolve(S.online) : setTimeout(tick, 50));
    tick();
  });
}

async function send(ev) {
  if (!S.online) return toast("通信が切れています");
  try {
    const key = await S.conn.append({ ...ev, by: device, seat_by: mySeat() ?? -1 });
    S.pending.set(key, Date.now());
    setTimeout(checkPending, 900);
    return key;
  } catch (e) {
    console.error(e);
    toast("送信できませんでした");
  }
}

// 自分が送った操作が無効になったら知らせる（他の端末の操作と同時だった場合など）
function checkPending() {
  if (!S.game) return;
  for (const [key, t] of S.pending) {
    const st = S.game.statuses.get(key);
    if (!st) continue;
    if (Date.now() - t < 800) continue;
    S.pending.delete(key);
    if (!st.ok) toast(st.error);
  }
}

// ---------- 描画 ----------
function render() {
  if (!S.room) return renderHome();
  if (!S.loaded) {
    $app.innerHTML = `<p class="loading">部屋 ${esc(S.room)} に接続中…</p>`;
    return;
  }
  if (!S.game.state) return renderMissing();
  const next = S.events.find((e) => e.type === "next");
  const seat = mySeat();
  if (!Number.isInteger(seat) || seat < 0 || seat >= S.game.state.players) return renderSeat();
  renderPlay(next);
}

function renderHome() {
  const h = S.home;
  $app.innerHTML = `
  <div class="page">
    <h1>麻雀テーブル</h1>
    <p class="sub">各自のスマホで、自分から見た卓と点数差を表示します。</p>
    ${mode() === "local" ? `<div class="mode-note">いまは<b>手元モード</b>です（Firebase 未設定）。同じブラウザのタブどうしでだけ同期します。動作確認用です。</div>` : ""}
    <div class="panel">
      <h2>部屋を作る（管理役）</h2>
      <div class="row">
        <div class="seg">
          <button data-act="home-players" data-v="4" class="${h.players === 4 ? "on" : ""}">4人打ち</button>
          <button data-act="home-players" data-v="3" class="${h.players === 3 ? "on" : ""}">3人打ち</button>
        </div>
      </div>
      ${[...Array(h.players).keys()].map((i) => `
        <div class="field"><label>${WINDS[i]}${i === 0 ? "（起家）" : ""}</label>
        <input type="text" data-name="${i}" maxlength="8" placeholder="${["Aさん", "Bさん", "Cさん", "Dさん"][i]}" value="${esc(h.names[i])}"></div>`).join("")}
      <div class="row"><span class="check">あなたの席</span>
        <div class="seg">${WINDS.slice(0, h.players).map((w, i) => `<button data-act="home-seat" data-v="${i}" class="${h.mySeat === i ? "on" : ""}">${w}</button>`).join("")}</div>
      </div>
      <div class="row">
        <div class="seg">
          <button data-act="home-len" data-v="hanchan" class="${h.length === "hanchan" ? "on" : ""}">東南戦</button>
          <button data-act="home-len" data-v="tonpu" class="${h.length === "tonpu" ? "on" : ""}">東風戦</button>
        </div>
        <label class="check"><input type="checkbox" data-act="home-tobi" ${h.tobi ? "checked" : ""}> 飛びあり</label>
      </div>
      <button class="btn" data-act="create">部屋を作って始める</button>
    </div>
    <div class="panel">
      <h2>部屋に入る</h2>
      <input class="code-input" id="join-code" maxlength="6" placeholder="ABC123" autocomplete="off">
      <div style="height:10px"></div>
      <button class="btn secondary" data-act="join">入る</button>
    </div>
  </div>`;
}

function renderMissing() {
  $app.innerHTML = `
  <div class="page">
    <h1>部屋が見つかりません</h1>
    <p class="sub">部屋コード ${esc(S.room)} の対局はまだ始まっていないか、コードが違います。</p>
    <button class="btn secondary" data-act="home">ホームへ</button>
  </div>`;
}

function renderSeat() {
  const st = S.game.state;
  $app.innerHTML = `
  <div class="page">
    <h1>あなたの席は？</h1>
    <p class="sub">部屋 ${esc(S.room)}・${roundLabel(st)}</p>
    <div class="seat-grid">
      ${seatsOf(st).map((s) => `<button data-act="pick-seat" data-v="${s}"><b>${esc(st.names[s])}</b>${WINDS[s]}家スタート</button>`).join("")}
    </div>
    <div style="height:16px"></div>
    <button class="btn secondary" data-act="home">ホームへ</button>
  </div>`;
}

function renderPlay(next) {
  const st = S.game.state;
  const me = mySeat();
  const admin = isAdmin();
  const topbar = `
    <div class="topbar">
      <span class="round">${roundLabel(st)}</span>
      <span class="meta">${st.honba}本場</span>
      <span class="spacer"></span>
      <button class="chip" data-act="share">部屋 ${esc(S.room)}</button>
    </div>`;
  const tabs = admin
    ? `<div class="tabs">
        <button data-act="tab" data-v="play" class="${S.tab === "play" ? "on" : ""}">プレイ</button>
        <button data-act="tab" data-v="admin" class="${S.tab === "admin" ? "on" : ""}">管理</button>
      </div>`
    : "";
  const nextBanner = next
    ? `<div class="actions" style="grid-template-columns:1fr"><button class="act-win" data-act="goto-next" data-v="${esc(next.room)}">次の対局へ移る</button></div>`
    : "";

  let body;
  if (admin && S.tab === "admin") body = adminView(st);
  else if (st.ended) body = resultView(st, me) + nextBanner;
  else body = boardView(st, me) + actionsView(st, me);

  $app.innerHTML = `<div class="play">${topbar}${body}${tabs}</div>`;
}

function boardView(st, me) {
  const dealer = dealerOf(st);
  const windTag = (s) => `<span class="wind ${s === dealer ? "dealer" : ""}">${seatWind(st, s)}</span>`;
  const opps = othersOf(st, me).map((s) => {
    const rel = relOf(st, me, s);
    const diff = st.scores[s] - st.scores[me];
    const cls = diff > 0 ? "up" : diff < 0 ? "down" : "even";
    return `
      <div class="opp ${rel.pos}">
        <div class="rel">${rel.name}</div>
        <div class="name">${windTag(s)}${esc(st.names[s])}</div>
        <div class="score num">${fmt(st.scores[s])}</div>
        <div class="diff ${cls} num">${signed(diff)}</div>
        ${st.riichi[s] ? `<div class="riichi-stick" title="リーチ"></div>` : ""}
      </div>`;
  }).join("");
  const rank = rankOf(st, me);
  const order = ranking(st);
  let rankSub;
  if (rank === 1) {
    const gap = st.scores[me] - st.scores[order[1].seat];
    rankSub = `2位と ${fmt(gap)} 差`;
  } else {
    rankSub = `トップまで ${fmt(st.scores[order[0].seat] - st.scores[me])}`;
  }
  return `
    <div class="board${st.players === 3 ? " p3" : ""}">
      ${opps}
      <div class="center">
        <div class="pot">供託 ${st.kyotaku}本</div>
        <div class="pot">親：${esc(st.names[dealer])}</div>
        <div class="legend">数字の下は<br>あなたとの差</div>
      </div>
      <div class="me ${st.riichi[me] ? "riichi" : ""}">
        <div class="who">${windTag(me)}${esc(st.names[me])}${st.riichi[me] ? ` <span class="riichi-badge">リーチ中</span>` : ""}</div>
        <div class="score num">${fmt(st.scores[me])}</div>
        <div class="rank"><b>${rank}位</b><small>${rankSub}</small></div>
      </div>
    </div>`;
}

function actionsView(st, me) {
  const riichi = st.riichi[me];
  const canRiichi = riichi || st.scores[me] >= 1000;
  return `
    <div class="actions">
      <button class="act-riichi ${riichi ? "cancel" : ""}" data-act="${riichi ? "riichi-cancel" : "riichi"}" ${canRiichi ? "" : "disabled"}>${riichi ? "リーチ取消" : "リーチ"}</button>
      <button class="act-win" data-act="win-open">和了</button>
    </div>`;
}

function resultView(st, me) {
  const reason = { complete: "終局", tobi: "飛びで終了", aborted: "途中終了" }[st.endReason] || "終局";
  const rows = ranking(st).map((r) => `
    <div class="rank-row ${r.rank === 1 ? "first" : ""} ${r.seat === me ? "me-row" : ""}">
      <span class="r">${r.rank}</span><span class="n">${esc(r.name)}</span><span class="s num">${fmt(r.score)}</span>
    </div>`).join("");
  const potNote = st.kyotaku > 0 ? `<div class="reason">残った供託 ${fmt(st.kyotaku * 1000)} 点はトップに加算</div>` : "";
  return `<div class="result"><h2>対局結果</h2><div class="reason">${reason}</div>${rows}${potNote}</div>`;
}

function adminView(st) {
  const g = S.game;
  const names = st.names;
  const scoreRows = seatsOf(st).map((s) => `<tr><td><span class="wind ${s === dealerOf(st) ? "dealer" : ""}">${seatWind(st, s)}</span>${esc(names[s])}${st.riichi[s] ? ' <span class="riichi-badge">リーチ</span>' : ""}</td><td class="num">${fmt(st.scores[s])}</td></tr>`).join("");
  const draw = st.ended ? "" : `
    <div class="panel">
      <h2>流局 <small>テンパイの人を選ぶ</small></h2>
      <div class="toggle-grid">
        ${seatsOf(st).map((s) => `<button data-act="tenpai" data-v="${s}" class="${S.drawTenpai.has(s) ? "on" : ""}">${esc(names[s])}</button>`).join("")}
      </div>
      <button class="btn" data-act="draw">流局を確定（テンパイ ${S.drawTenpai.size}人）</button>
      <button class="btn secondary" data-act="abort">途中流局（九種九牌など）</button>
    </div>`;
  const deviceName = (ev) => (Number.isInteger(ev.seat_by) && ev.seat_by >= 0 ? `${names[ev.seat_by]}の端末` : "不明な端末");
  const hist = S.events
    .filter((e) => e.type !== "next")
    .map((e) => ({ e, s: g.statuses.get(e.key) }))
    .reverse()
    .map(({ e, s }) => {
      const time = e.at ? new Date(e.at).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "";
      const cls = !s ? "" : !s.ok ? "bad" : s.undone ? "undone" : "";
      const text = !s ? e.type : s.ok ? s.label : `無効: ${s.error}`;
      return `<li class="${cls}"><span class="t">${time}</span><span class="l">${esc(text)}<small>${esc(deviceName(e))}</small></span></li>`;
    }).join("");
  return `
  <div class="admin">
    <div class="panel"><h2>${roundLabel(st)} ${st.honba}本場 <small>供託 ${st.kyotaku}本</small></h2>
      <table class="score-list">${scoreRows}</table>
    </div>
    ${draw}
    <div class="panel">
      <h2>取り消し</h2>
      <p style="margin:0 0 10px;font-size:14px">直前の操作：<b>${esc(g.lastUndoable || "なし")}</b></p>
      <button class="btn secondary" data-act="undo" ${g.lastUndoable ? "" : "disabled"}>直前の操作を取り消す</button>
    </div>
    <div class="panel">
      <h2>対局</h2>
      ${st.ended
        ? `<button class="btn" data-act="rematch">同じメンバーで次の対局</button>`
        : `<button class="btn danger" data-act="end">対局を途中で終える</button>`}
    </div>
    <div class="panel"><h2>記録</h2><ul class="history">${hist}</ul></div>
  </div>`;
}

// ---------- 和了入力 ----------
function openWin() {
  const st = S.game.state;
  S.form = { hand: st.hand, kind: "ron", loser: null, han: null, fu: 30, yakuman: 0 };
  renderSheet();
}
function closeSheet() {
  S.form = null;
  $sheet.innerHTML = "";
}
function renderSheet() {
  const f = S.form;
  if (!f) return closeSheet();
  const st = S.game.state;
  if (st.ended || st.hand !== f.hand) {
    closeSheet();
    return toast("局が進んだため入力を閉じました");
  }
  const me = mySeat();
  const dealer = dealerOf(st);
  const fuNeeded = f.yakuman === 0 && f.han !== null && f.han < 5;
  const hanBtns = Array.from({ length: 12 }, (_, i) => i + 1)
    .map((h) => `<button data-act="f-han" data-v="${h}" class="${f.yakuman === 0 && f.han === h ? "on" : ""}">${h}<small>${h >= 13 ? "" : h >= 11 ? "三倍満" : h >= 8 ? "倍満" : h >= 6 ? "跳満" : h === 5 ? "満貫" : "飜"}</small></button>`)
    .join("");
  const losers = othersOf(st, me).map((s) => {
    return `<button data-act="f-loser" data-v="${s}" class="${f.loser === s ? "on" : ""}">${esc(st.names[s])}<small>${relOf(st, me, s).name}</small></button>`;
  }).join("");
  const fuBtns = FU_OPTIONS.map((fu) => {
    const ok = f.han !== null && isValidHand({ han: f.han, fu, kind: f.kind });
    return `<button data-act="f-fu" data-v="${fu}" class="${f.fu === fu ? "on" : ""}" ${ok ? "" : "disabled"}>${fu}</button>`;
  }).join("");

  const ready = (f.yakuman > 0 || f.han !== null) && (f.kind === "tsumo" || f.loser !== null) && isValidHand({ han: f.han ?? 0, fu: f.fu, kind: f.kind, yakuman: f.yakuman });
  let preview = `<small>飜数を選んでください</small>`;
  if (ready) {
    const v = handValue({ han: f.han ?? 0, fu: f.fu, yakuman: f.yakuman, kind: f.kind, dealer: me === dealer });
    const delta = settleWin({ winner: me, loser: f.loser, kind: f.kind, han: f.han ?? 0, fu: f.fu, yakuman: f.yakuman, dealerSeat: dealer, honba: st.honba, kyotaku: st.kyotaku, players: st.players });
    const extra = [st.honba ? `${st.honba}本場` : "", st.kyotaku ? `供託${st.kyotaku}本` : ""].filter(Boolean).join("・");
    preview = `<small>${esc(handName(f.han ?? 0, f.fu, f.yakuman))} ${esc(valueLabel(v))}</small><b class="num">+${fmt(delta[me])}</b>${extra ? `<small>（${extra}込み）</small>` : ""}`;
  }

  $sheet.innerHTML = `
  <div class="sheet-back" data-act="sheet-close-back">
    <div class="sheet">
      <h3>和了の入力 <button data-act="sheet-close" aria-label="閉じる">×</button></h3>
      <div class="pick c2">
        <button data-act="f-kind" data-v="ron" class="${f.kind === "ron" ? "on" : ""}">ロン</button>
        <button data-act="f-kind" data-v="tsumo" class="${f.kind === "tsumo" ? "on" : ""}">ツモ</button>
      </div>
      ${f.kind === "ron" ? `<div class="label">放銃した人</div><div class="pick c${st.players - 1}">${losers}</div>` : ""}
      <div class="label">飜数</div>
      <div class="pick c6">${hanBtns}</div>
      <div class="label">役満</div>
      <div class="pick c4">
        ${[1, 2, 3, 4].map((y) => `<button data-act="f-yakuman" data-v="${y}" class="${f.yakuman === y ? "on" : ""}">${y === 1 ? "役満" : `${y}倍`}</button>`).join("")}
      </div>
      ${fuNeeded ? `<div class="label">符</div><div class="pick c6">${fuBtns}</div>` : ""}
      <div class="preview">${preview}</div>
      <button class="btn" data-act="f-submit" ${ready ? "" : "disabled"}>この内容で確定</button>
    </div>
  </div>`;
}

function fixFu(f) {
  // 選んだ組み合わせで今の符が使えなければ、使える符に寄せる
  if (f.han === null || f.yakuman > 0 || f.han >= 5) return;
  if (isValidHand({ han: f.han, fu: f.fu, kind: f.kind })) return;
  f.fu = FU_OPTIONS.find((fu) => fu >= 30 && isValidHand({ han: f.han, fu, kind: f.kind })) ?? 30;
}

// ---------- 共有シート ----------
function openShare() {
  const url = roomUrl(S.room);
  let qr = "";
  if (window.qrcode) {
    const q = window.qrcode(0, "M");
    q.addData(url);
    q.make();
    qr = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }
  $sheet.innerHTML = `
  <div class="sheet-back" data-act="sheet-close-back">
    <div class="sheet">
      <h3>部屋の共有 <button data-act="sheet-close" aria-label="閉じる">×</button></h3>
      <div class="big-code">${esc(S.room)}</div>
      ${qr ? `<div class="qr">${qr}</div>` : ""}
      <div class="share-url">${esc(url)}</div>
      <button class="btn" data-act="copy-url">リンクをコピー</button>
      <button class="btn secondary" data-act="change-seat">席を選び直す</button>
      ${isAdmin() ? "" : `<button class="btn secondary" data-act="become-admin">管理役になる</button>`}
      <button class="btn secondary" data-act="home">ホームへ</button>
    </div>
  </div>`;
}

// ---------- 操作 ----------
const actions = {
  "home-seat": (v) => { S.home.mySeat = +v; renderHome(); },
  "home-len": (v) => { S.home.length = v; renderHome(); },
  "home-players": (v) => {
    S.home.players = +v;
    if (S.home.mySeat >= S.home.players) S.home.mySeat = 0;
    renderHome();
  },
  "home-tobi": () => { S.home.tobi = !S.home.tobi; },
  async create() {
    const p = S.home.players;
    const names = S.home.names.slice(0, p).map((n, i) => n.trim() || ["Aさん", "Bさん", "Cさん", "Dさん"][i]);
    const id = newRoomId();
    store.set(`admin:${id}`, true);
    store.set(`seat:${id}`, S.home.mySeat);
    location.hash = id;
    await openRoom(id);
    await waitOnline();
    await send({ type: "start", names, rules: { players: p, length: S.home.length, tobi: S.home.tobi, startPoints: p === 3 ? 35000 : 25000 } });
    openShare();
  },
  join() {
    const code = document.getElementById("join-code").value.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(code)) return toast("6文字の部屋コードを入れてください");
    location.hash = code;
  },
  home() {
    closeSheet();
    if (S.conn) S.conn.close();
    S.conn = null;
    S.room = null;
    $offline.hidden = true;
    history.pushState(null, "", location.pathname);
    render();
  },
  "pick-seat": (v) => { store.set(`seat:${S.room}`, +v); render(); },
  "change-seat": () => { closeSheet(); store.set(`seat:${S.room}`, null); render(); },
  "become-admin": () => {
    if (!confirm("この端末を管理役にしますか？（流局・取り消し・終了の操作ができるようになります）")) return;
    store.set(`admin:${S.room}`, true);
    closeSheet();
    render();
  },
  tab: (v) => { S.tab = v; render(); },
  share: () => openShare(),
  async "copy-url"() {
    try {
      await navigator.clipboard.writeText(roomUrl(S.room));
      toast("コピーしました");
    } catch {
      toast(roomUrl(S.room));
    }
  },
  "sheet-close": () => closeSheet(),
  "sheet-close-back": (v, el, e) => { if (e.target === el) closeSheet(); },
  riichi: () => send({ type: "riichi", seat: mySeat(), hand: S.game.state.hand }),
  "riichi-cancel": () => send({ type: "riichiCancel", seat: mySeat(), hand: S.game.state.hand }),
  "win-open": () => openWin(),
  "f-kind": (v) => { S.form.kind = v; if (v === "tsumo") S.form.loser = null; fixFu(S.form); renderSheet(); },
  "f-loser": (v) => { S.form.loser = +v; renderSheet(); },
  "f-han": (v) => { S.form.han = +v; S.form.yakuman = 0; fixFu(S.form); renderSheet(); },
  "f-yakuman": (v) => { S.form.yakuman = +v; S.form.han = null; renderSheet(); },
  "f-fu": (v) => { S.form.fu = +v; renderSheet(); },
  async "f-submit"() {
    const f = S.form;
    const ev = { type: "win", hand: f.hand, winner: mySeat(), kind: f.kind, han: f.han ?? 0, fu: f.fu, yakuman: f.yakuman };
    if (f.kind === "ron") ev.loser = f.loser;
    closeSheet();
    await send(ev);
  },
  tenpai: (v) => {
    const s = +v;
    S.drawTenpai.has(s) ? S.drawTenpai.delete(s) : S.drawTenpai.add(s);
    render();
  },
  async draw() {
    const st = S.game.state;
    await send({ type: "draw", hand: st.hand, kind: "normal", tenpai: [...S.drawTenpai] });
    S.drawTenpai = new Set();
  },
  async abort() {
    if (!confirm("途中流局にしますか？（親はそのまま、本場が1本増えます）")) return;
    await send({ type: "draw", hand: S.game.state.hand, kind: "abort" });
  },
  async undo() {
    if (!confirm(`「${S.game.lastUndoable}」を取り消しますか？`)) return;
    await send({ type: "undo" });
  },
  async end() {
    if (!confirm("対局を途中で終えますか？（取り消しで戻せます）")) return;
    await send({ type: "end" });
  },
  async rematch() {
    const st = S.game.state;
    const id = newRoomId();
    const seat = mySeat();
    await send({ type: "next", room: id });
    store.set(`admin:${id}`, true);
    store.set(`seat:${id}`, seat);
    const conn = S.conn;
    location.hash = id;
    await openRoom(id);
    conn?.close?.();
    await waitOnline();
    await send({ type: "start", names: st.names, rules: st.rules });
  },
  "goto-next": (v) => {
    store.set(`seat:${v}`, mySeat());
    location.hash = v;
  },
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el.dataset.v, el, e);
});
document.addEventListener("input", (e) => {
  const i = e.target.dataset?.name;
  if (i !== undefined) S.home.names[+i] = e.target.value;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id === "join-code") actions.join();
  if (e.key === "Escape") closeSheet();
});

function route() {
  const id = location.hash.replace(/^#/, "").toUpperCase();
  if (/^[A-Z2-9]{6}$/.test(id)) {
    if (id !== S.room) openRoom(id);
  } else if (S.room) {
    actions.home();
  } else {
    render();
  }
}
window.addEventListener("hashchange", route);
route();
