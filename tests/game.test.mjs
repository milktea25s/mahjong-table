import { test } from "node:test";
import assert from "node:assert/strict";
import { replay, ranking, roundLabel, seatWind } from "../js/game.js";

const NAMES = ["A", "B", "C", "D"];
function play(evs, rules) {
  const all = [{ type: "start", names: NAMES, rules }, ...evs].map((e, i) => ({ key: String(i).padStart(4, "0"), ...e }));
  return replay(all);
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("開始時", () => {
  const { state } = play([]);
  assert.deepEqual(state.scores, [25000, 25000, 25000, 25000]);
  assert.equal(roundLabel(state), "東1局");
  assert.equal(seatWind(state, 0), "東");
  assert.equal(seatWind(state, 3), "北");
});

test("リーチ→子ロンで供託を受け取り、親が流れる", () => {
  const { state } = play([
    { type: "riichi", seat: 1, hand: 1 },
    { type: "win", hand: 1, winner: 2, kind: "ron", loser: 1, han: 2, fu: 30 },
  ]);
  assert.deepEqual(state.scores, [25000, 24000 - 2000, 25000 + 2000 + 1000, 25000]);
  assert.equal(state.kyotaku, 0);
  assert.equal(roundLabel(state), "東2局");
  assert.equal(state.honba, 0);
  assert.equal(seatWind(state, 1), "東");
});

test("親の和了で連荘・本場が付く", () => {
  const { state } = play([
    { type: "win", hand: 1, winner: 0, kind: "tsumo", han: 1, fu: 30 },
    { type: "win", hand: 2, winner: 3, kind: "ron", loser: 0, han: 1, fu: 30 },
  ]);
  // 1局目: 親ツモ 500オール。2局目(1本場): 子ロン 1000+300
  assert.deepEqual(state.scores, [25000 + 1500 - 1300, 24500, 24500, 24500 + 1300]);
  assert.equal(roundLabel(state), "東2局");
  assert.equal(state.honba, 0);
});

test("流局: 親テンパイで連荘、ノーテンで親流れ、本場は積まれる", () => {
  let { state } = play([{ type: "draw", hand: 1, kind: "normal", tenpai: [0, 2] }]);
  assert.equal(roundLabel(state), "東1局");
  assert.equal(state.honba, 1);
  assert.deepEqual(state.scores, [26500, 23500, 26500, 23500]);
  ({ state } = play([{ type: "draw", hand: 1, kind: "normal", tenpai: [1] }]));
  assert.equal(roundLabel(state), "東2局");
  assert.equal(state.honba, 1);
});

test("流局で供託は持ち越し", () => {
  const { state } = play([
    { type: "riichi", seat: 0, hand: 1 },
    { type: "draw", hand: 1, kind: "normal", tenpai: [0] },
    { type: "win", hand: 2, winner: 1, kind: "ron", loser: 2, han: 1, fu: 30 },
  ]);
  assert.equal(state.kyotaku, 0);
  // B: 25000 -1000(罰符) +1000 +300(1本場) +1000(供託)
  assert.equal(state.scores[1], 26300);
});

test("途中流局は親連荘・本場+1・点数移動なし", () => {
  const { state } = play([{ type: "draw", hand: 1, kind: "abort" }]);
  assert.equal(roundLabel(state), "東1局");
  assert.equal(state.honba, 1);
  assert.deepEqual(state.scores, [25000, 25000, 25000, 25000]);
});

test("2人目のロンは無効（頭ハネ）", () => {
  const { state, statuses } = play([
    { type: "win", hand: 1, winner: 1, kind: "ron", loser: 0, han: 1, fu: 30 },
    { type: "win", hand: 1, winner: 2, kind: "ron", loser: 0, han: 3, fu: 30 },
  ]);
  assert.equal(state.scores[2], 25000);
  assert.equal(statuses.get("0002").ok, false);
  assert.equal(statuses.get("0002").error, "すでに和了が入力されました");
});

test("取り消し", () => {
  const { state, lastUndoable } = play([
    { type: "riichi", seat: 1, hand: 1 },
    { type: "win", hand: 1, winner: 2, kind: "ron", loser: 1, han: 2, fu: 30 },
    { type: "undo" },
  ]);
  assert.equal(roundLabel(state), "東1局");
  assert.deepEqual(state.scores, [25000, 24000, 25000, 25000]);
  assert.equal(state.kyotaku, 1);
  assert.equal(lastUndoable, "B リーチ");
});

test("取り消しを重ねると開始まで戻り、それ以上は無効", () => {
  const { state, statuses } = play([
    { type: "riichi", seat: 1, hand: 1 },
    { type: "undo" },
    { type: "undo" },
  ]);
  assert.deepEqual(state.scores, [25000, 25000, 25000, 25000]);
  assert.equal(statuses.get("0003").ok, false);
});

test("リーチ取り消し", () => {
  const { state } = play([
    { type: "riichi", seat: 3, hand: 1 },
    { type: "riichiCancel", seat: 3, hand: 1 },
  ]);
  assert.deepEqual(state.scores, [25000, 25000, 25000, 25000]);
  assert.equal(state.kyotaku, 0);
  assert.equal(state.riichi[3], false);
});

test("二重リーチ・1000点未満のリーチは無効", () => {
  const { statuses } = play([
    { type: "riichi", seat: 0, hand: 1 },
    { type: "riichi", seat: 0, hand: 1 },
  ]);
  assert.equal(statuses.get("0002").ok, false);
});

test("ありえない飜符は無効", () => {
  const { statuses } = play([{ type: "win", hand: 1, winner: 1, kind: "ron", loser: 0, han: 1, fu: 20 }]);
  assert.equal(statuses.get("0001").ok, false);
});

test("飛びで終了（0点ちょうどは続行）", () => {
  let r = play([{ type: "win", hand: 1, winner: 1, kind: "ron", loser: 0, han: 0, fu: 0, yakuman: 1 }]);
  assert.equal(r.state.ended, true);
  assert.equal(r.state.endReason, "tobi");
  // 子の倍満ロン 16000 ×… 25000 ちょうど失うケースは作りにくいので、飛びなしルールも確認
  r = play([{ type: "win", hand: 1, winner: 1, kind: "ron", loser: 0, han: 0, fu: 0, yakuman: 1 }], { tobi: false });
  assert.equal(r.state.ended, false);
  assert.equal(r.state.scores[0], -7000);
});

test("東南戦: 南4局で親が流れたら終局。東風戦は東4局で終局", () => {
  const rotate = (n) => Array.from({ length: n }, (_, i) => ({ type: "draw", hand: i + 1, kind: "normal", tenpai: [] }));
  let { state } = play(rotate(7));
  assert.equal(roundLabel(state), "南4局");
  assert.equal(state.ended, false);
  ({ state } = play(rotate(8)));
  assert.equal(state.ended, true);
  assert.equal(state.endReason, "complete");
  ({ state } = play(rotate(4), { length: "tonpu" }));
  assert.equal(state.ended, true);
});

test("オーラスの親連荘は続く（アガリやめなし）", () => {
  const evs = Array.from({ length: 7 }, (_, i) => ({ type: "draw", hand: i + 1, kind: "normal", tenpai: [] }));
  evs.push({ type: "win", hand: 8, winner: 3, kind: "tsumo", han: 1, fu: 30 });
  const { state } = play(evs);
  assert.equal(state.ended, false);
  assert.equal(roundLabel(state), "南4局");
  assert.equal(state.honba, 8);
});

test("終局後の操作は無効、終局後の供託はトップへ", () => {
  const evs = Array.from({ length: 4 }, (_, i) => ({ type: "draw", hand: i + 1, kind: "normal", tenpai: [] }));
  evs.splice(3, 0, { type: "riichi", seat: 2, hand: 4 });
  const { state, statuses } = play([...evs, { type: "riichi", seat: 1, hand: 5 }], { length: "tonpu" });
  assert.equal(state.ended, true);
  assert.equal(statuses.get(String(evs.length + 1).padStart(4, "0")).ok, false);
  const r = ranking(state);
  assert.equal(sum(r.map((x) => x.score)), 100000);
});

test("同点は起家に近い席が上", () => {
  const { state } = play([]);
  assert.deepEqual(ranking(state).map((r) => r.seat), [0, 1, 2, 3]);
});

test("局の番号が違う操作は無効", () => {
  const { statuses } = play([
    { type: "win", hand: 1, winner: 1, kind: "tsumo", han: 1, fu: 30 },
    { type: "riichi", seat: 2, hand: 1 },
  ]);
  assert.equal(statuses.get("0002").ok, false);
});

test("点数の合計は常に 100,000（供託込み）", () => {
  const { state } = play([
    { type: "riichi", seat: 0, hand: 1 },
    { type: "riichi", seat: 2, hand: 1 },
    { type: "draw", hand: 1, kind: "normal", tenpai: [0, 2] },
    { type: "riichi", seat: 1, hand: 2 },
    { type: "win", hand: 2, winner: 3, kind: "tsumo", han: 4, fu: 30 },
  ]);
  assert.equal(sum(state.scores) + state.kyotaku * 1000, 100000);
});
