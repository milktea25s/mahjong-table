// 点数早見表（切り上げ満貫なし）を手で書き写した表と、計算結果を突き合わせる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { handValue, isValidHand, settleWin, settleDraw } from "../js/scoring.js";

// [符]: [1飜, 2飜, 3飜, 4飜]（null は存在しない組み合わせ）
const CHILD_RON = {
  25: [null, 1600, 3200, 6400],
  30: [1000, 2000, 3900, 7700],
  40: [1300, 2600, 5200, 8000],
  50: [1600, 3200, 6400, 8000],
  60: [2000, 3900, 7700, 8000],
  70: [2300, 4500, 8000, 8000],
  80: [2600, 5200, 8000, 8000],
  90: [2900, 5800, 8000, 8000],
  100: [3200, 6400, 8000, 8000],
  110: [3600, 7100, 8000, 8000],
};
const DEALER_RON = {
  25: [null, 2400, 4800, 9600],
  30: [1500, 2900, 5800, 11600],
  40: [2000, 3900, 7700, 12000],
  50: [2400, 4800, 9600, 12000],
  60: [2900, 5800, 11600, 12000],
  70: [3400, 6800, 12000, 12000],
  80: [3900, 7700, 12000, 12000],
  90: [4400, 8700, 12000, 12000],
  100: [4800, 9600, 12000, 12000],
  110: [5300, 10600, 12000, 12000],
};
// 子のツモ [子の払い, 親の払い]
const CHILD_TSUMO = {
  20: [null, [400, 700], [700, 1300], [1300, 2600]],
  25: [null, [400, 800], [800, 1600], [1600, 3200]],
  30: [[300, 500], [500, 1000], [1000, 2000], [2000, 3900]],
  40: [[400, 700], [700, 1300], [1300, 2600], [2000, 4000]],
  50: [[400, 800], [800, 1600], [1600, 3200], [2000, 4000]],
  60: [[500, 1000], [1000, 2000], [2000, 3900], [2000, 4000]],
  70: [[600, 1200], [1200, 2300], [2000, 4000], [2000, 4000]],
  80: [[700, 1300], [1300, 2600], [2000, 4000], [2000, 4000]],
  90: [[800, 1500], [1500, 2900], [2000, 4000], [2000, 4000]],
  100: [[800, 1600], [1600, 3200], [2000, 4000], [2000, 4000]],
  110: [[900, 1800], [1800, 3600], [2000, 4000], [2000, 4000]],
};
// 親のツモ（オール）
const DEALER_TSUMO = {
  20: [null, 700, 1300, 2600],
  25: [null, 800, 1600, 3200],
  30: [500, 1000, 2000, 3900],
  40: [700, 1300, 2600, 4000],
  50: [800, 1600, 3200, 4000],
  60: [1000, 2000, 3900, 4000],
  70: [1200, 2300, 4000, 4000],
  80: [1300, 2600, 4000, 4000],
  90: [1500, 2900, 4000, 4000],
  100: [1600, 3200, 4000, 4000],
  110: [1800, 3600, 4000, 4000],
};

for (const [fu, row] of Object.entries(CHILD_RON)) {
  row.forEach((want, i) => {
    const han = i + 1;
    test(`子ロン ${fu}符${han}飜`, () => {
      if (want === null) return assert.equal(isValidHand({ han, fu: +fu, kind: "ron" }), false);
      assert.deepEqual(handValue({ han, fu: +fu, kind: "ron", dealer: false }), { ron: want });
    });
  });
}
for (const [fu, row] of Object.entries(DEALER_RON)) {
  row.forEach((want, i) => {
    const han = i + 1;
    test(`親ロン ${fu}符${han}飜`, () => {
      if (want === null) return assert.equal(isValidHand({ han, fu: +fu, kind: "ron" }), false);
      assert.deepEqual(handValue({ han, fu: +fu, kind: "ron", dealer: true }), { ron: want });
    });
  });
}
for (const [fu, row] of Object.entries(CHILD_TSUMO)) {
  row.forEach((want, i) => {
    const han = i + 1;
    test(`子ツモ ${fu}符${han}飜`, () => {
      if (want === null) return assert.equal(isValidHand({ han, fu: +fu, kind: "tsumo" }), false);
      assert.deepEqual(handValue({ han, fu: +fu, kind: "tsumo", dealer: false }), { fromChild: want[0], fromDealer: want[1] });
    });
  });
}
for (const [fu, row] of Object.entries(DEALER_TSUMO)) {
  row.forEach((want, i) => {
    const han = i + 1;
    test(`親ツモ ${fu}符${han}飜`, () => {
      if (want === null) return assert.equal(isValidHand({ han, fu: +fu, kind: "tsumo" }), false);
      assert.deepEqual(handValue({ han, fu: +fu, kind: "tsumo", dealer: true }), { all: want });
    });
  });
}

test("20符ロンは存在しない", () => {
  for (const han of [1, 2, 3, 4]) assert.equal(isValidHand({ han, fu: 20, kind: "ron" }), false);
});

test("満貫以上", () => {
  const cases = [
    [5, 8000, 12000, [2000, 4000], 4000],
    [6, 12000, 18000, [3000, 6000], 6000],
    [7, 12000, 18000, [3000, 6000], 6000],
    [8, 16000, 24000, [4000, 8000], 8000],
    [10, 16000, 24000, [4000, 8000], 8000],
    [11, 24000, 36000, [6000, 12000], 12000],
    [12, 24000, 36000, [6000, 12000], 12000],
    [13, 32000, 48000, [8000, 16000], 16000],
  ];
  for (const [han, cr, dr, ct, dt] of cases) {
    assert.equal(handValue({ han, fu: 30, kind: "ron", dealer: false }).ron, cr, `${han}飜 子ロン`);
    assert.equal(handValue({ han, fu: 30, kind: "ron", dealer: true }).ron, dr, `${han}飜 親ロン`);
    assert.deepEqual(handValue({ han, fu: 30, kind: "tsumo", dealer: false }), { fromChild: ct[0], fromDealer: ct[1] });
    assert.deepEqual(handValue({ han, fu: 30, kind: "tsumo", dealer: true }), { all: dt });
  }
});

test("役満の倍数", () => {
  assert.equal(handValue({ han: 0, fu: 0, yakuman: 1, kind: "ron", dealer: false }).ron, 32000);
  assert.equal(handValue({ han: 0, fu: 0, yakuman: 2, kind: "ron", dealer: true }).ron, 96000);
  assert.deepEqual(handValue({ han: 0, fu: 0, yakuman: 1, kind: "tsumo", dealer: false }), { fromChild: 8000, fromDealer: 16000 });
});

test("本場と供託: 子ロン 2本場 供託2", () => {
  const d = settleWin({ winner: 1, loser: 3, kind: "ron", han: 1, fu: 30, dealerSeat: 0, honba: 2, kyotaku: 2 });
  assert.deepEqual(d, [0, 1000 + 600 + 2000, 0, -1600]);
});

test("本場: 子ツモ 1本場（親は子の倍、本場は各100）", () => {
  const d = settleWin({ winner: 2, kind: "tsumo", han: 1, fu: 30, dealerSeat: 0, honba: 1, kyotaku: 0 });
  assert.deepEqual(d, [-600, -400, 1400, -400]);
});

test("本場: 親ツモ 1本場", () => {
  const d = settleWin({ winner: 0, kind: "tsumo", han: 2, fu: 30, dealerSeat: 0, honba: 1, kyotaku: 1 });
  assert.deepEqual(d, [3300 + 1000, -1100, -1100, -1100]);
});

test("点数移動の合計は供託分だけ増える", () => {
  for (const kind of ["ron", "tsumo"]) {
    for (const winner of [0, 1, 2, 3]) {
      const d = settleWin({ winner, loser: (winner + 1) % 4, kind, han: 3, fu: 40, dealerSeat: 2, honba: 3, kyotaku: 2 });
      assert.equal(d.reduce((a, b) => a + b, 0), 2000);
    }
  }
});

test("ノーテン罰符", () => {
  assert.deepEqual(settleDraw([]), [0, 0, 0, 0]);
  assert.deepEqual(settleDraw([0, 1, 2, 3]), [0, 0, 0, 0]);
  assert.deepEqual(settleDraw([2]), [-1000, -1000, 3000, -1000]);
  assert.deepEqual(settleDraw([0, 3]), [1500, -1500, -1500, 1500]);
  assert.deepEqual(settleDraw([0, 1, 2]), [1000, 1000, 1000, -3000]);
});
