// 3麻（3人打ち）: ツモ損、持ち点35,000、積み棒 ロン300・ツモ各100、ノーテン罰符 場に2,000
import { test } from "node:test";
import assert from "node:assert/strict";
import { settleWin, settleDraw } from "../js/scoring.js";
import { replay, ranking, roundLabel, seatWind, seatsOf } from "../js/game.js";

const NAMES = ["A", "B", "C"];
function play(evs, rules = {}) {
  const all = [{ type: "start", names: NAMES, rules: { players: 3, ...rules } }, ...evs].map((e, i) => ({
    key: String(i).padStart(4, "0"),
    ...e,
  }));
  return replay(all);
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
const win = (o) => settleWin({ players: 3, dealerSeat: 0, ...o });

test("点数: 子ロンは4麻と同じ", () => {
  assert.deepEqual(win({ winner: 1, loser: 2, kind: "ron", han: 3, fu: 30 }), [0, 3900, -3900]);
});

test("点数: 子ツモはツモ損（北家の分なし）", () => {
  // 30符3飜 1000/2000 → 計3000
  assert.deepEqual(win({ winner: 1, kind: "tsumo", han: 3, fu: 30 }), [-2000, 3000, -1000]);
  // 満貫 2000/4000 → 計6000
  assert.deepEqual(win({ winner: 2, kind: "tsumo", han: 5, fu: 30 }), [-4000, -2000, 6000]);
});

test("点数: 親ツモは2人分だけ", () => {
  // 30符3飜 2000オール → 計4000
  assert.deepEqual(win({ winner: 0, kind: "tsumo", han: 3, fu: 30 }), [4000, -2000, -2000]);
  // 役満 16000オール → 計32000
  assert.deepEqual(win({ winner: 0, kind: "tsumo", han: 0, fu: 0, yakuman: 1 }), [32000, -16000, -16000]);
});

test("点数: 積み棒はロン300・ツモ各100", () => {
  assert.deepEqual(win({ winner: 1, loser: 0, kind: "ron", han: 1, fu: 30, honba: 2 }), [-1600, 1600, 0]);
  assert.deepEqual(win({ winner: 1, kind: "tsumo", han: 1, fu: 30, honba: 2 }), [-700, 1200, -500]);
});

test("点数: 供託は和了者へ", () => {
  assert.deepEqual(win({ winner: 2, loser: 1, kind: "ron", han: 1, fu: 30, kyotaku: 2 }), [0, -1000, 3000]);
});

test("ノーテン罰符: 場に2,000", () => {
  assert.deepEqual(settleDraw([1], 3), [-1000, 2000, -1000]);
  assert.deepEqual(settleDraw([0, 2], 3), [1000, -2000, 1000]);
  assert.deepEqual(settleDraw([], 3), [0, 0, 0]);
  assert.deepEqual(settleDraw([0, 1, 2], 3), [0, 0, 0]);
});

test("開始時は3人・35,000点・席は東南西", () => {
  const { state } = play([]);
  assert.equal(state.players, 3);
  assert.deepEqual(state.scores, [35000, 35000, 35000]);
  assert.deepEqual(seatsOf(state), [0, 1, 2]);
  assert.deepEqual([0, 1, 2].map((s) => seatWind(state, s)), ["東", "南", "西"]);
});

test("親が3人で回り、東3局の次は南1局", () => {
  const { state } = play([
    { type: "win", hand: 1, winner: 1, kind: "ron", loser: 0, han: 1, fu: 30 },
    { type: "win", hand: 2, winner: 2, kind: "ron", loser: 0, han: 1, fu: 30 },
  ]);
  assert.equal(roundLabel(state), "東3局");
  assert.deepEqual([0, 1, 2].map((s) => seatWind(state, s)), ["南", "西", "東"]);
  const r = play([
    { type: "win", hand: 1, winner: 1, kind: "ron", loser: 0, han: 1, fu: 30 },
    { type: "win", hand: 2, winner: 2, kind: "ron", loser: 0, han: 1, fu: 30 },
    { type: "win", hand: 3, winner: 0, kind: "ron", loser: 1, han: 1, fu: 30 },
  ]);
  assert.equal(roundLabel(r.state), "南1局");
});

test("4人目の席は受け付けない", () => {
  const { statuses } = play([
    { type: "riichi", seat: 3, hand: 1 },
    { type: "win", hand: 1, winner: 3, kind: "tsumo", han: 1, fu: 30 },
    { type: "win", hand: 1, winner: 0, kind: "ron", loser: 3, han: 1, fu: 30 },
    { type: "draw", hand: 1, tenpai: [3] },
  ]);
  assert.equal(statuses.get("0001").ok, false);
  assert.equal(statuses.get("0002").ok, false);
  assert.equal(statuses.get("0003").ok, false);
  // テンパイに4人目を混ぜても無視され、全員ノーテン扱い
  assert.equal(statuses.get("0004").ok, true);
});

test("全員ノーテン流局を続けると南3局のあとで終局（半荘）", () => {
  const evs = [];
  for (let h = 1; h <= 6; h++) evs.push({ type: "draw", hand: h, tenpai: [] });
  const { state } = play(evs);
  assert.equal(state.ended, true);
  assert.equal(state.endReason, "complete");
  assert.equal(roundLabel(state), "南3局");
});

test("東風戦は東3局のあとで終局", () => {
  const evs = [1, 2, 3].map((h) => ({ type: "draw", hand: h, tenpai: [] }));
  const { state } = play(evs, { length: "tonpu" });
  assert.equal(state.ended, true);
  assert.equal(roundLabel(state), "東3局");
});

test("親テンパイで連荘、罰符は場に2,000", () => {
  const { state } = play([{ type: "draw", hand: 1, tenpai: [0] }]);
  assert.deepEqual(state.scores, [37000, 34000, 34000]);
  assert.equal(roundLabel(state), "東1局");
  assert.equal(state.honba, 1);
});

test("飛びで終局", () => {
  const { state } = play([
    { type: "win", hand: 1, winner: 0, kind: "ron", loser: 1, han: 0, fu: 0, yakuman: 1 }, // 48000
  ]);
  assert.equal(state.ended, true);
  assert.equal(state.endReason, "tobi");
  assert.deepEqual(ranking(state).map((r) => r.seat), [0, 2, 1]);
});

test("合計は常に105,000（供託を含む）", () => {
  const { state } = play([
    { type: "riichi", seat: 1, hand: 1 },
    { type: "riichi", seat: 2, hand: 1 },
    { type: "draw", hand: 1, tenpai: [1, 2] },
    { type: "win", hand: 2, winner: 0, kind: "tsumo", han: 4, fu: 30 },
    { type: "win", hand: 3, winner: 2, kind: "ron", loser: 1, han: 2, fu: 40 },
    { type: "riichi", seat: 0, hand: 4 },
  ]);
  assert.equal(sum(state.scores) + state.kyotaku * 1000, 105000);
});

test("4麻の部屋は今までどおり4人", () => {
  const r = replay([{ key: "0", type: "start", names: ["A", "B", "C", "D"] }]);
  assert.equal(r.state.players, 4);
  assert.deepEqual(r.state.scores, [25000, 25000, 25000, 25000]);
});
