const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/logic.js');

function deck() { return G.makeDeck(); }
function cardsOf(deckCards, suit, rank, count) {
  return deckCards.filter((c) => (suit == null || c.suit === suit) && c.rank === rank).slice(0, count || 1);
}
function ctx(level, trump) { return { level, trump }; }
function engineWith(seed) {
  const e = new G.Engine();
  let a = seed >>> 0;
  e.rng = () => {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return e;
}
function autoBid(e) {
  let guard = 0;
  while (e.phase === 'bid' && guard++ < 80) e.aiBid(e.bid.turn);
  assert.notEqual(e.phase, 'bid', '亮主阶段应当结束');
}
function autoBury(e) {
  if (e.phase !== 'kitty') return;
  e.bury(e.banker, e.chooseBury(e.banker));
}
function autoTrick(e) {
  let guard = 0;
  while (e.phase === 'play' && guard++ < 100) {
    const seat = e.turn;
    const ids = e.chooseAI(seat);
    assert.ok(ids && ids.length, `AI 应能出牌 seat=${seat}`);
    const preview = e.previewPlay(seat, ids);
    assert.equal(preview.valid, true, `AI 出牌应合法: ${preview.reason}`);
    e.play(seat, ids);
  }
  assert.notEqual(e.phase, 'play', '一圈应能在有限步内结束');
  if (e.phase === 'trickEnd') e.advanceTrick();
}
function playHand(e) {
  autoBid(e);
  autoBury(e);
  let guard = 0;
  while (e.phase !== 'handEnded' && e.phase !== 'gameOver' && guard++ < 60) {
    autoTrick(e);
  }
  assert.ok(['handEnded', 'gameOver'].includes(e.phase), '一手牌应结束');
}

test('两副牌 108 张且 ID 唯一', () => {
  const d = deck();
  assert.equal(d.length, 108);
  assert.equal(new Set(d.map((c) => c.id)).size, 108);
  assert.equal(d.filter((c) => c.rank === G.BIG_JOKER).length, 2);
  assert.equal(d.filter((c) => c.rank === G.SMALL_JOKER).length, 2);
});

test('主牌大小：王 > 主级牌 > 副级牌 > A，副牌按点数', () => {
  const d = deck();
  const c = ctx(2, 1); // 打 2，红桃主
  const big = cardsOf(d, null, G.BIG_JOKER)[0];
  const small = cardsOf(d, null, G.SMALL_JOKER)[0];
  const main = cardsOf(d, 1, 2)[0];
  const off = cardsOf(d, 0, 2)[0];
  const ace = cardsOf(d, 0, 14)[0];
  assert.ok(G.cardStrength(big, c) > G.cardStrength(small, c));
  assert.ok(G.cardStrength(small, c) > G.cardStrength(main, c));
  assert.ok(G.cardStrength(main, c) > G.cardStrength(off, c));
  assert.ok(G.cardStrength(off, c) > G.cardStrength(ace, c));
  assert.equal(G.groupOf(main, c), 'T');
  assert.equal(G.groupOf(off, c), 'T');
  assert.equal(G.groupOf(ace, c), 0);
});

test('牌型：单张、对子、连对；级牌和王不参与主牌拖拉机', () => {
  const d = deck();
  const c = ctx(5, 1);
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  assert.equal(G.classifyCombo([s(0, 7)[0]], c).type, 'single');
  assert.equal(G.classifyCombo([...s(0, 7, 2)], c).type, 'pair');
  assert.equal(G.classifyCombo([...s(0, 6, 2), ...s(0, 7, 2)], c).type, 'tractor');
  assert.equal(G.classifyCombo([...s(0, 6, 2), ...s(0, 8, 2)], c), null);
  assert.equal(G.classifyCombo([...s(0, 4, 2), ...s(0, 6, 2)], c), null, '5 是级牌，4/6 不连续');
  assert.equal(G.classifyCombo([...s(1, 4, 2), ...s(1, 6, 2)], c), null, '主牌连对不跨级牌');
  assert.equal(G.classifyCombo([...s(1, 13, 2), ...s(1, 14, 2)], c).type, 'tractor');
  assert.equal(G.classifyCombo([...s(null, G.SMALL_JOKER, 2), ...s(null, G.BIG_JOKER, 2)], c), null, '对王不是拖拉机');
});

test('跟牌：有对子必须跟对子，无对子可跟两同花；无本门才能将吃', () => {
  const d = deck();
  const c = ctx(5, 1);
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  const lead = G.classifyCombo([...s(0, 8, 2)], c);
  const handPair = [...s(0, 6, 2), ...s(0, 9, 1), ...s(2, 14, 1)];
  assert.equal(G.validateFollow(handPair, lead, [...s(0, 6, 2)], c), true);
  assert.equal(G.validateFollow(handPair, lead, [...s(0, 6, 1), ...s(0, 9, 1)], c), false, '有对子不能拆成两张散牌');
  const handTwo = [...s(0, 6, 1), ...s(0, 9, 1), ...s(2, 14, 1)];
  assert.equal(G.validateFollow(handTwo, lead, [...s(0, 6, 1), ...s(0, 9, 1)], c), true);
  const handVoid = [...s(2, 14, 1), ...s(2, 13, 1)];
  assert.equal(G.validateFollow(handVoid, lead, [...s(2, 14, 1), ...s(2, 13, 1)], c), true);
  assert.equal(G.validateFollow(handVoid, lead, [...s(1, 5, 2)], c), true, '无本门可用主对将吃');
});

test('跟牌：拖拉机有同长度连对必须跟；无连对按对子数跟', () => {
  const d = deck();
  const c = ctx(5, 1);
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  const lead = G.classifyCombo([...s(0, 6, 2), ...s(0, 7, 2)], c);
  const handWithTractor = [...s(0, 8, 2), ...s(0, 9, 2), ...s(0, 10, 1), ...s(0, 11, 1)];
  assert.equal(G.validateFollow(handWithTractor, lead, [...s(0, 8, 2), ...s(0, 9, 2)], c), true);
  assert.equal(G.validateFollow(handWithTractor, lead, [...s(0, 8, 2), ...s(0, 10, 1), ...s(0, 11, 1)], c), false);
  const handNoTractor = [...s(0, 8, 2), ...s(0, 10, 2), ...s(0, 11, 1), ...s(0, 12, 1)];
  assert.equal(G.validateFollow(handNoTractor, lead, [...s(0, 8, 2), ...s(0, 10, 2)], c), true);
  assert.equal(G.validateFollow(handNoTractor, lead, [...s(0, 8, 2), ...s(0, 11, 1), ...s(0, 12, 1)], c), false);
  assert.equal(G.validateFollow(handNoTractor, lead, [...s(0, 8, 2), ...s(0, 11, 1), ...s(1, 6, 1)], c), false);
});

test('压牌：主牌压副牌；拖拉机比较最高对；对王只能由对王压', () => {
  const d = deck();
  const c = ctx(5, 1);
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  const sidePair = G.classifyCombo([...s(0, 8, 2)], c);
  const trumpPair = G.classifyCombo([...s(1, 3, 2)], c);
  const mainLevelPair = G.classifyCombo([...s(1, 5, 2)], c);
  const offLevelPair = G.classifyCombo([...s(0, 5, 2)], c);
  const bigPair = G.classifyCombo([...s(null, G.BIG_JOKER, 2)], c);
  assert.equal(G.comboBeats(trumpPair, sidePair, c), true);
  assert.equal(G.comboBeats(mainLevelPair, offLevelPair, c), true);
  assert.equal(G.comboBeats(bigPair, mainLevelPair, c), true);
  const t6 = G.classifyCombo([...s(0, 6, 2), ...s(0, 7, 2)], c);
  const t8 = G.classifyCombo([...s(0, 8, 2), ...s(0, 9, 2)], c);
  assert.equal(G.comboBeats(t8, t6, c), true);
});

test('计分与升级：0/40/80/120/160/200 档位', () => {
  assert.equal(G.upgradeForBanker(0), 3);
  assert.equal(G.upgradeForBanker(1), 2);
  assert.equal(G.upgradeForBanker(39), 2);
  assert.equal(G.upgradeForBanker(40), 1);
  assert.equal(G.upgradeForBanker(79), 1);
  assert.equal(G.upgradeForDefenders(80), 0);
  assert.equal(G.upgradeForDefenders(119), 0);
  assert.equal(G.upgradeForDefenders(120), 1);
  assert.equal(G.upgradeForDefenders(159), 1);
  assert.equal(G.upgradeForDefenders(160), 2);
  assert.equal(G.upgradeForDefenders(200), 3);
});

test('抠底倍数：单张 2，对子 4，连对按对数递增', () => {
  const d = deck();
  const c = ctx(5, 1);
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  assert.equal(G.bottomMultiplier(G.classifyCombo([s(0, 9)[0]], c)), 2);
  assert.equal(G.bottomMultiplier(G.classifyCombo([...s(0, 9, 2)], c)), 4);
  assert.equal(G.bottomMultiplier(G.classifyCombo([...s(0, 8, 2), ...s(0, 9, 2)], c)), 6);
  assert.equal(G.bottomMultiplier(G.classifyCombo([...s(0, 8, 2), ...s(0, 9, 2), ...s(0, 10, 2)], c)), 8);
});

test('一手牌能跑完：亮主 → 扣底 → 出牌 → 结算 → 下一局', () => {
  const e = engineWith(12345);
  e.newMatch({ allowNoTrump: true, allowCounter: true });
  playHand(e);
  assert.ok(e.banker != null);
  assert.ok(e.hands.every((h) => h.length === 0));
  assert.equal(e.buried.length, 8);
  assert.ok(e.currentTrick && e.currentTrick.winner != null);
  assert.ok(e.lastResult && typeof e.lastResult.score === 'number');
  assert.ok(e.lastResult.teamLevels.every((v) => v >= 2 && v <= 14));
  if (!e.gameOver) {
    const next = e.nextBanker;
    e.beginNextHand();
    assert.equal(e.banker, next);
    assert.equal(e.phase, 'bid');
  }
});

test('连续自动对局不死锁、级别不越界，并最终在 A 结束', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const e = engineWith(seed * 977);
    e.newMatch({ allowNoTrump: seed % 2 === 0, allowCounter: true, bottomBonus: true });
    let hands = 0;
    while (!e.gameOver && hands < 300) {
      playHand(e);
      hands++;
      if (!e.gameOver) e.beginNextHand();
    }
    assert.ok(e.gameOver, `seed ${seed} 应在 300 手内结束，实际 ${hands}`);
    assert.ok([0, 1].includes(e.winnerTeam));
    assert.equal(e.teamLevels[e.winnerTeam], 14, '胜方应在 A 上过 A');
    assert.ok(e.teamLevels.every((v) => v >= 2 && v <= 14));
  }
});

test('首局随机坐庄：亮主不改变已定庄家', () => {
  const e = engineWith(4321);
  e.newMatch({ randomFirstBanker: true, allowCounter: true });
  const banker = e.banker;
  assert.ok(banker != null, '随机庄应在亮主前确定');
  assert.equal(e.bankerTeam, banker % 2);
  let guard = 0;
  while (e.phase === 'bid' && guard++ < 40) e.aiBid(e.bid.turn);
  assert.equal(e.banker, banker);
  assert.ok(['kitty', 'play'].includes(e.phase));
});

test('关闭反主：第一位亮主者直接定庄、定主', () => {
  const e = engineWith(777);
  e.newMatch({ allowCounter: false });
  // 构造一手必定有级牌的场景，避免随机发牌恰好没有可亮牌。
  const d = deck();
  const c = ctx(2, null);
  const levelCards = d.filter((card) => card.rank === 2);
  e.hands[0] = [levelCards[0], ...e.hands[0].slice(1, 25)];
  e.level = 2;
  e.trump = null;
  e.banker = null;
  e.bankerTeam = null;
  e.phase = 'bid';
  e.bid = { turn: 0, current: null, passes: 0, log: [] };
  e.kitty = [];
  const options = e.legalBids(0);
  assert.ok(options.some((o) => o.priority === 1));
  e.placeBid(0, options.find((o) => o.priority === 1).key);
  assert.equal(e.phase, 'kitty');
  assert.equal(e.banker, 0);
});

test('允许无主：两张小王可以亮无主，主牌判定转为级牌/王', () => {
  const e = engineWith(888);
  e.newMatch({ allowNoTrump: true, allowCounter: false });
  const d = deck();
  const smalls = cardsOf(d, null, G.SMALL_JOKER, 2);
  e.hands[0] = [...smalls, ...e.hands[0].slice(2, 25)];
  e.level = 2; e.trump = null; e.banker = null; e.bankerTeam = null;
  e.phase = 'bid'; e.bid = { turn: 0, current: null, passes: 0, log: [] }; e.kitty = [];
  const noTrump = e.legalBids(0).find((o) => o.priority === 3);
  assert.ok(noTrump, '应能亮无主');
  e.placeBid(0, noTrump.key);
  assert.equal(e.phase, 'kitty');
  assert.equal(e.trump, null);
  const c = e.ctx();
  const aceSpade = cardsOf(d, 0, 14)[0];
  const levelSpade = cardsOf(d, 0, 2)[0];
  assert.equal(G.isTrumpCard(levelSpade, c), true);
  assert.equal(G.isTrumpCard(aceSpade, c), false);
  assert.equal(G.groupOf(levelSpade, c), 'T');
});

test('关闭抠底：闲家赢末圈也不计底牌分', () => {
  const e = engineWith(999);
  e.newMatch({ bottomBonus: true });
  // 直接构造一个只剩最终一圈的残局：闲家赢末圈，底牌有 10 分。
  e.banker = 1;
  e.bankerTeam = 0;
  e.level = 2;
  e.trump = 0;
  e.hands = [[], [], [], []];
  e.buried = [cardsOf(deck(), 0, 10)[0]];
  e.defenderPoints = 0;
  e.currentTrick = {
    leader: 1,
    leadCombo: G.classifyCombo([cardsOf(deck(), 0, 5)[0]], e.ctx()),
    leadGroup: 0,
    plays: [],
    winner: 1,
    winnerTeam: 1,
    points: 0,
  };
  e.options.bottomBonus = true;
  e.lastResult = null;
  e.phase = 'trickEnd';
  const rWith = e.settleHand();
  assert.equal(rWith.bottomAdded, 20, '单张抠底，底牌 10 分 × 2');
  assert.equal(rWith.lastTrickWinnerTeam, rWith.defenderTeam, '闲家赢末圈应标记为抠底');
  // 重新来一遍，关闭底牌计分。
  const e2 = engineWith(999);
  e2.newMatch({ bottomBonus: false });
  e2.banker = 1; e2.bankerTeam = 0; e2.level = 2; e2.trump = 0;
  e2.hands = [[], [], [], []]; e2.buried = [cardsOf(deck(), 0, 10)[0]];
  e2.defenderPoints = 0;
  e2.currentTrick = {
    leader: 1,
    leadCombo: G.classifyCombo([cardsOf(deck(), 0, 5)[0]], e2.ctx()),
    leadGroup: 0, plays: [], winner: 1, winnerTeam: 1, points: 0,
  };
  const rWithout = e2.settleHand();
  assert.equal(rWithout.bottomAdded, 0);
  assert.equal(rWithout.lastTrickWinnerTeam, rWithout.defenderTeam);
});

test('出牌提示：领出时先推荐组合，再轮到单张；列表不重复', () => {
  const d = deck();
  const e = new G.Engine();
  e.level = 5; e.trump = 1; e.phase = 'play'; e.turn = 0; e.currentTrick = null;
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  const hand = [
    ...s(0, 6, 2), ...s(0, 7, 2), // 6-7 黑桃拖拉机
    ...s(2, 9, 2),                 // 梅花 9 对子
    ...s(2, 10, 1),                // 梅花 10 单张
    ...s(1, 3, 1),                 // 红桃 3（主牌单张）
  ];
  e.hands[0] = hand;
  const moves = e.hintMoves(0);
  const byId = new Map(hand.map((c) => [c.id, c]));
  const first = moves[0].map((id) => byId.get(id));
  assert.equal(G.classifyCombo(first, e.ctx()).type, 'tractor', '提示不应总是单张捅');
  assert.ok(moves.some((ids) => ids.length === 2), '列表里应有对子');
  assert.ok(moves.some((ids) => ids.length === 1), '列表里应有单张');
  const keys = moves.map((ids) => ids.slice().sort().join(','));
  assert.equal(new Set(keys).size, moves.length, '提示列表不应重复');
  assert.deepEqual(e.chooseAI(0), moves[0], 'AI 领出沿着同一推荐顺序');
});

test('出牌提示：跟单张时先给能赢的最小牌', () => {
  const d = deck();
  const e = new G.Engine();
  e.level = 5; e.trump = 1; e.phase = 'play'; e.turn = 0;
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  const leadCard = s(2, 9)[0];
  const leadCombo = G.classifyCombo([leadCard], e.ctx());
  e.hands[0] = [...s(2, 10), ...s(2, 13), ...s(2, 6)];
  e.currentTrick = {
    leader: 1, leadCombo, leadGroup: 2,
    plays: [{ seat: 1, cards: [leadCard], combo: leadCombo }],
    winner: null, winnerTeam: null, points: 0,
  };
  const moves = e.hintMoves(0);
  assert.equal(moves[0][0], s(2, 10)[0].id, '应优先用 10 压 9，而不是最低的 6');
  assert.equal(moves.length, 3);
});

test('提示按牌面去重：两副牌里同面的单张不会重复占两个提示', () => {
  const d = deck();
  const e = new G.Engine();
  e.level = 5; e.trump = 1; e.phase = 'play'; e.turn = 0; e.currentTrick = null;
  const s = (suit, rank, n = 1) => cardsOf(d, suit, rank, n);
  e.hands[0] = [...s(2, 10, 2), ...s(0, 6, 1)];
  const moves = e.hintMoves(0);
  const singles = moves.filter((ids) => ids.length === 1);
  assert.equal(singles.length, 2, '梅花10 的两张副本只占一个单张提示，加黑桃6共两个');
  assert.ok(moves.some((ids) => ids.length === 2), '还应提示梅花10对子');
});
