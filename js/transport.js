// 通信層。部屋ごとの出来事の記録を、全端末で同じ順に共有する。
// Firebase が設定されていればそれを使い、なければ同じブラウザのタブ間だけで同期する。
import { firebaseConfig } from "./firebase-config.js";

const FB = "https://www.gstatic.com/firebasejs/10.12.2";

/**
 * connect(roomId, { onEvents(list), onConnection(bool) }) -> { append(ev) -> Promise<key>, close() }
 * onEvents には時刻順（key 順）の全件が毎回渡る。
 */
export async function connect(roomId, handlers) {
  return firebaseConfig ? connectFirebase(roomId, handlers) : connectLocal(roomId, handlers);
}

export const mode = () => (firebaseConfig ? "online" : "local");

// ---------- Firebase ----------
let fbPromise = null;
async function loadFirebase() {
  if (!fbPromise) {
    fbPromise = (async () => {
      const { initializeApp } = await import(`${FB}/firebase-app.js`);
      const db = await import(`${FB}/firebase-database.js`);
      const app = initializeApp(firebaseConfig);
      return { db, database: db.getDatabase(app) };
    })();
  }
  return fbPromise;
}

async function connectFirebase(roomId, { onEvents, onConnection }) {
  const { db, database } = await loadFirebase();
  const evRef = db.ref(database, `rooms/${roomId}/events`);
  const events = new Map();
  const emit = () => onEvents([...events.values()].sort((a, b) => (a.key < b.key ? -1 : 1)));
  let timer = null;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(emit, 30);
  };
  const offAdd = db.onChildAdded(evRef, (snap) => {
    events.set(snap.key, { key: snap.key, ...snap.val() });
    schedule();
  });
  const offConn = db.onValue(db.ref(database, ".info/connected"), (snap) => onConnection(snap.val() === true));
  // 空の部屋でも一度は知らせる
  db.get(evRef).then(() => schedule()).catch(() => schedule());
  return {
    async append(ev) {
      const r = db.push(evRef);
      await db.set(r, { ...ev, at: db.serverTimestamp() });
      return r.key;
    },
    close() {
      offAdd();
      offConn();
    },
  };
}

// ---------- 手元モード（localStorage + BroadcastChannel） ----------
function connectLocal(roomId, { onEvents, onConnection }) {
  const storeKey = `mahjong-table:${roomId}`;
  const ch = new BroadcastChannel(storeKey);
  const read = () => JSON.parse(localStorage.getItem(storeKey) || "[]");
  const emit = () => onEvents(read());
  ch.onmessage = emit;
  const onStorage = (e) => e.key === storeKey && emit();
  window.addEventListener("storage", onStorage);
  setTimeout(() => {
    onConnection(true);
    emit();
  }, 0);
  let seq = 0;
  return {
    async append(ev) {
      const list = read();
      const key = `${Date.now().toString(36).padStart(9, "0")}-${(seq++).toString(36).padStart(3, "0")}-${Math.random().toString(36).slice(2, 6)}`;
      list.push({ key, ...ev, at: Date.now() });
      localStorage.setItem(storeKey, JSON.stringify(list));
      ch.postMessage("changed");
      emit();
      return key;
    },
    close() {
      ch.close();
      window.removeEventListener("storage", onStorage);
    },
  };
}

/** 6文字の部屋コード（読み間違えやすい文字を除く） */
export function newRoomId() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto.getRandomValues(new Uint8Array(6));
  return [...buf].map((b) => abc[b % abc.length]).join("");
}
