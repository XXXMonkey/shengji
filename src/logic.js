/* 双升（两副牌升级）单机规则引擎 —— 纯逻辑，无 DOM 依赖。
 *
 * 本版口味（四人双升）：
 * - 两副牌 108 张，四人固定对家，每人 25 张，底牌 8 张；
 * - 级牌从 2 打起，所有级牌、大小王、主花色牌都是主牌；
 * - 单张、对子、拖拉机；本版暂不支持甩牌；
 * - 80 分上台，每 40 分一级；先打过 A 者胜；
 * - 发牌后统一竞亮/反主（单人游戏的简化），首局亮主方坐庄（可改为随机庄）；
 * - 庄家取底后扣 8 张；闲家赢末圈时，按末圈牌型把底牌分翻倍计入。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShengjiLogic = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUITS = ['♠', '♥', '♣', '♦'];
  const SUIT_NAMES = ['黑桃', '红桃', '梅花', '方块'];
  const RANK_LABEL = {
    2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
    10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '小王', 16: '大王',
  };
  const SMALL_JOKER = 15;
  const BIG_JOKER = 16;
  const ACE = 14;
  const PILE = 80; // 两副牌：闲家 80 分上台
  const LEVEL_STEP = 40; // 每 40 分一级

  function teamOf(seat) { return seat % 2; }
  function partnerOf(seat) { return (seat + 2) % 4; }
  function rankText(rank) { return RANK_LABEL[rank] || String(rank); }
  function cardText(card) {
    if (card.rank >= SMALL_JOKER) return rankText(card.rank);
    return SUITS[card.suit] + rankText(card.rank);
  }
  function cardPoints(card) {
    if (card.rank === 5) return 5;
    if (card.rank === 10 || card.rank === 13) return 10;
    return 0;
  }
  function pointsInCards(cards) {
    return cards.reduce((sum, c) => sum + cardPoints(c), 0);
  }

  function isTrumpCard(card, ctx) {
    if (card.rank >= SMALL_JOKER) return true;
    if (card.rank === ctx.level) return true;
    return ctx.trump != null && card.suit === ctx.trump;
  }
  function groupOf(card, ctx) {
    return isTrumpCard(card, ctx) ? 'T' : card.suit;
  }

  // 主牌：大王 > 小王 > 主级牌 > 副级牌 > 主花色 A..2。
  // 副牌按自然点数。无主（ctx.trump == null）时所有级牌同档。
  function cardStrength(card, ctx) {
    if (card.rank === BIG_JOKER) return 1000;
    if (card.rank === SMALL_JOKER) return 999;
    if (card.rank === ctx.level) {
      if (ctx.trump != null && card.suit === ctx.trump) return 998;
      if (ctx.trump == null) return 998;
      return 997;
    }
    if (ctx.trump != null && card.suit === ctx.trump) return card.rank;
    return card.rank;
  }

  function groupSortOrder(group) {
    return group === 'T' ? 4 : group;
  }
  function sortHand(cards, ctx) {
    return cards.slice().sort((a, b) => {
      const ga = groupOf(a, ctx);
      const gb = groupOf(b, ctx);
      const oa = groupSortOrder(ga);
      const ob = groupSortOrder(gb);
      if (oa !== ob) return oa - ob;
      const sa = cardStrength(a, ctx);
      const sb = cardStrength(b, ctx);
      if (sa !== sb) return sb - sa;
      if (a.suit !== b.suit) return a.suit - b.suit;
      if (a.rank !== b.rank) return b.rank - a.rank;
      return a.id < b.id ? -1 : 1;
    });
  }

  function makeDeck() {
    const cards = [];
    let n = 0;
    for (let deck = 0; deck < 2; deck++) {
      for (let suit = 0; suit < 4; suit++) {
        for (let rank = 2; rank <= ACE; rank++) {
          cards.push({ id: 'c' + (n++), deck, suit, rank });
        }
      }
      cards.push({ id: 'c' + (n++), deck, suit: -1, rank: SMALL_JOKER });
      cards.push({ id: 'c' + (n++), deck, suit: -1, rank: BIG_JOKER });
    }
    return cards;
  }

  function shuffle(list, rng) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function allPairsInGroup(cards, group, ctx) {
    const bySuitRank = new Map();
    for (const card of cards) {
      if (groupOf(card, ctx) !== group) continue;
      const key = card.suit + '-' + card.rank;
      if (!bySuitRank.has(key)) bySuitRank.set(key, []);
      bySuitRank.get(key).push(card);
    }
    const pairs = [];
    for (const list of bySuitRank.values()) {
      if (list.length >= 2) pairs.push(list.slice(0, 2));
    }
    return pairs;
  }

  function tractorPool(cards, group, ctx) {
    const eligible = cards.filter((c) => groupOf(c, ctx) === group);
    // 两副牌里主牌拖拉机只用主花色自然牌；级牌、王、副级牌不参与连对。
    if (group === 'T') {
      if (ctx.trump == null) return [];
      const natural = eligible.filter(
        (c) => c.suit === ctx.trump && c.rank !== ctx.level && c.rank < SMALL_JOKER
      );
      const byRank = new Map();
      for (const c of natural) {
        if (!byRank.has(c.rank)) byRank.set(c.rank, []);
        byRank.get(c.rank).push(c);
      }
      return [...byRank.entries()]
        .filter(([, list]) => list.length >= 2)
        .map(([rank, list]) => ({ rank, pair: list.slice(0, 2) }));
    }
    const byRank = new Map();
    for (const c of eligible) {
      if (!byRank.has(c.rank)) byRank.set(c.rank, []);
      byRank.get(c.rank).push(c);
    }
    return [...byRank.entries()]
      .filter(([, list]) => list.length >= 2)
      .map(([rank, list]) => ({ rank, pair: list.slice(0, 2) }));
  }

  function findTractorsInGroup(cards, k, ctx, group) {
    if (k === 1) return allPairsInGroup(cards, group, ctx);
    const pool = tractorPool(cards, group, ctx).sort((a, b) => a.rank - b.rank);
    if (pool.length < k) return [];
    const result = [];
    for (let i = 0; i + k <= pool.length; i++) {
      let ok = true;
      for (let j = 1; j < k; j++) {
        if (pool[i + j].rank !== pool[i + j - 1].rank + 1) { ok = false; break; }
      }
      if (!ok) continue;
      const cardsInTractor = [];
      for (let j = 0; j < k; j++) cardsInTractor.push(...pool[i + j].pair);
      result.push(cardsInTractor);
    }
    return result;
  }

  function findTractorsOfLength(cards, k, ctx) {
    const result = [];
    for (const group of [0, 1, 2, 3, 'T']) {
      result.push(...findTractorsInGroup(cards, k, ctx, group));
    }
    return result;
  }

  function classifyCombo(cards, ctx) {
    if (!cards || !cards.length) return null;
    const list = cards.slice();
    const n = list.length;
    const group = groupOf(list[0], ctx);
    if (n === 1) {
      if (list.some((c) => groupOf(c, ctx) !== group)) return null;
      return {
        type: 'single', group, cards: list, pairs: 1,
        topStrength: cardStrength(list[0], ctx),
      };
    }
    if (n === 2) {
      if (list[0].suit !== list[1].suit || list[0].rank !== list[1].rank) return null;
      if (groupOf(list[1], ctx) !== group) return null;
      return {
        type: 'pair', group, cards: list, pairs: 1,
        topStrength: cardStrength(list[0], ctx),
      };
    }
    if (n < 4 || n % 2 !== 0) return null;
    if (list.some((c) => groupOf(c, ctx) !== group)) return null;
    if (group === 'T') {
      if (ctx.trump == null) return null;
      // 主牌拖拉机只能由主花色的自然连对构成。
      if (list.some((c) => c.rank === ctx.level || c.rank >= SMALL_JOKER || c.suit !== ctx.trump)) return null;
    }
    const countByRank = new Map();
    for (const c of list) {
      countByRank.set(c.rank, (countByRank.get(c.rank) || 0) + 1);
    }
    const ranks = [...countByRank.keys()].sort((a, b) => a - b);
    if (ranks.length !== n / 2) return null;
    for (const r of ranks) if (countByRank.get(r) !== 2) return null;
    for (let i = 1; i < ranks.length; i++) {
      if (ranks[i] !== ranks[i - 1] + 1) return null;
    }
    return {
      type: 'tractor', group, cards: list, pairs: ranks.length,
      topStrength: Math.max(...list.map((c) => cardStrength(c, ctx))),
    };
  }

  function comboName(combo) {
    if (!combo) return '垫牌';
    if (combo.type === 'single') return '单张';
    if (combo.type === 'pair') return '对子';
    if (combo.type === 'tractor') return `拖拉机（${combo.pairs}连对）`;
    return '牌';
  }

  function comboBeats(candidate, lead, ctx) {
    if (!candidate || !lead) return false;
    if (candidate.type !== lead.type) return false;
    if (candidate.cards.length !== lead.cards.length) return false;
    if (candidate.type === 'tractor' && candidate.pairs !== lead.pairs) return false;
    if (candidate.group === lead.group) return candidate.topStrength > lead.topStrength;
    if (lead.group !== 'T' && candidate.group === 'T') return true;
    return false;
  }

  function cardsKey(cards) {
    return cards.map((c) => c.id).sort().join('|');
  }
  function cardsFaceKey(cards) {
    return cards.map((c) => c.rank + '-' + c.suit).sort().join('|');
  }

  function validateFollow(hand, lead, cards, ctx) {
    const n = lead.cards.length;
    if (cards.length !== n) return false;
    const leadGroup = lead.group;
    const groupCards = hand.filter((c) => groupOf(c, ctx) === leadGroup);
    if (n === 1) {
      return groupCards.length === 0 || groupOf(cards[0], ctx) === leadGroup;
    }
    const k = n / 2;
    if (!Number.isInteger(k) || k < 1) return false;
    if (!groupCards.length) return true;
    const tractors = findTractorsInGroup(groupCards, k, ctx, leadGroup);
    if (tractors.length) {
      const key = cardsKey(cards);
      return tractors.some((t) => cardsKey(t) === key);
    }
    const allPairs = allPairsInGroup(groupCards, leadGroup, ctx);
    const requiredPairs = Math.min(k, allPairs.length);
    if (groupCards.length >= n) {
      if (!cards.every((c) => groupOf(c, ctx) === leadGroup)) return false;
    } else {
      const selectedIds = new Set(cards.map((c) => c.id));
      if (!groupCards.every((c) => selectedIds.has(c.id))) return false;
    }
    const selectedIds = new Set(cards.map((c) => c.id));
    const selectedPairs = allPairs.filter((pair) => pair.every((c) => selectedIds.has(c.id))).length;
    return selectedPairs >= requiredPairs;
  }

  function makeCandidate(cards, ctx) {
    return { cards: cards.slice(), combo: classifyCombo(cards, ctx) };
  }

  function generateLeads(hand, ctx) {
    const result = [];
    for (const c of hand) result.push(makeCandidate([c], ctx));
    const maxK = Math.floor(hand.length / 2);
    for (let k = 1; k <= maxK; k++) {
      const tractors = findTractorsOfLength(hand, k, ctx);
      for (const t of tractors) result.push(makeCandidate(t, ctx));
    }
    return result;
  }

  function makeFollowCandidate(hand, lead, selected, ctx) {
    return makeCandidate(selected, ctx);
  }

  function generateFollowCandidates(hand, lead, ctx) {
    const n = lead.cards.length;
    const groupCards = hand.filter((c) => groupOf(c, ctx) === lead.group);
    if (lead.type === 'single') {
      const source = groupCards.length ? groupCards : hand;
      return source.map((c) => makeCandidate([c], ctx));
    }
    const k = n / 2;
    if (!Number.isInteger(k) || k < 1) return [];
    const result = [];
    const seen = new Set();
    const add = (selected) => {
      if (selected.length !== n) return;
      const key = cardsKey(selected);
      if (seen.has(key)) return;
      seen.add(key);
      result.push(makeFollowCandidate(hand, lead, selected, ctx));
    };
    if (groupCards.length) {
      const tractors = findTractorsInGroup(groupCards, k, ctx, lead.group);
      if (tractors.length) {
        for (const t of tractors) add(t);
        return result;
      }
      const pairs = allPairsInGroup(groupCards, lead.group, ctx)
        .sort((a, b) => cardStrength(a[0], ctx) - cardStrength(b[0], ctx));
      const requiredPairs = Math.min(k, pairs.length);
      const selected = [];
      for (let i = 0; i < requiredPairs; i++) selected.push(...pairs[i]);
      const used = new Set(selected.map((c) => c.id));
      const restGroup = groupCards
        .filter((c) => !used.has(c.id))
        .sort((a, b) => cardStrength(a, ctx) - cardStrength(b, ctx));
      if (groupCards.length >= n) {
        for (const c of restGroup) {
          if (selected.length >= n) break;
          selected.push(c);
        }
      } else {
        selected.push(...restGroup);
        const outside = hand
          .filter((c) => groupOf(c, ctx) !== lead.group)
          .sort((a, b) => cardStrength(a, ctx) - cardStrength(b, ctx));
        for (const c of outside) {
          if (selected.length >= n) break;
          selected.push(c);
        }
      }
      add(selected);
      return result;
    }
    // 没有这门牌：任何 n 张都合法；把低牌垫牌和所有同长度牌型都列出来。
    const low = hand.slice().sort((a, b) => cardStrength(a, ctx) - cardStrength(b, ctx)).slice(0, n);
    add(low);
    const combos = findTractorsOfLength(hand, k, ctx);
    for (const t of combos) add(t);
    return result;
  }

  function bestPlay(plays, lead, ctx) {
    if (!plays.length) return null;
    let best = plays[0];
    for (let i = 1; i < plays.length; i++) {
      const p = plays[i];
      if (p.combo && comboBeats(p.combo, best.combo, ctx)) best = p;
    }
    return best;
  }

  // 领出建议的顺序：先找能打出的组合，不总是从单张开始。
  // 非主拖拉机 > 非主对子 > 非主单张 > 主牌拖拉机 > 主牌对子 > 主牌单张。
  function leadCategory(combo) {
    const trump = combo.group === 'T';
    if (combo.type === 'tractor') return trump ? 3 : 0;
    if (combo.type === 'pair') return trump ? 4 : 1;
    if (combo.type === 'single') return trump ? 5 : 2;
    return 6;
  }
  function compareLeadCandidates(a, b) {
    const ca = leadCategory(a.combo);
    const cb = leadCategory(b.combo);
    if (ca !== cb) return ca - cb;
    if (a.combo.type === 'tractor' && a.combo.pairs !== b.combo.pairs) {
      return b.combo.pairs - a.combo.pairs;
    }
    if (a.combo.topStrength !== b.combo.topStrength) {
      return a.combo.topStrength - b.combo.topStrength;
    }
    const ka = cardsKey(a.cards);
    const kb = cardsKey(b.cards);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  }
  function followCost(cand, ctx) {
    const points = pointsInCards(cand.cards);
    if (cand.combo) {
      return cand.combo.topStrength + (cand.combo.group === 'T' ? 500 : 0) + points * 4;
    }
    return cand.cards.reduce((sum, c) => sum + cardStrength(c, ctx), 0) + points * 4;
  }

  function bottomMultiplier(combo) {
    if (!combo) return 1;
    if (combo.type === 'single') return 2;
    if (combo.type === 'pair') return 4;
    if (combo.type === 'tractor') return 2 * (combo.pairs + 1);
    return 1;
  }

  function upgradeForBanker(score) {
    if (score === 0) return 3;
    return Math.ceil((PILE - score) / LEVEL_STEP);
  }
  function upgradeForDefenders(score) {
    return Math.max(0, Math.floor((score - PILE) / LEVEL_STEP));
  }

  class Engine {
    constructor() {
      this.rng = Math.random;
      this.phase = 'idle';
      this.handNumber = 0;
      this.teamLevels = [2, 2];
      this.level = 2;
      this.banker = null;
      this.bankerTeam = null;
      this.nextBanker = null;
      this.trump = null;
      this.hands = [[], [], [], []];
      this.kitty = [];
      this.buried = [];
      this.turn = 0;
      this.currentTrick = null;
      this.lastTrick = null;
      this.defenderPoints = 0;
      this.bid = null;
      this.options = {};
      this.gameOver = false;
      this.winnerTeam = null;
      this.lastResult = null;
      this.burySeat = null;
      this.bidLog = [];
    }

    ctx() { return { level: this.level, trump: this.trump }; }
    defenderTeam() { return this.bankerTeam == null ? null : 1 - this.bankerTeam; }
    isHuman(seat) { return seat === 0; }
    currentLeader() {
      return this.currentTrick ? this.currentTrick.leader : null;
    }
    humanTurn() {
      return this.phase === 'play' && this.turn === 0;
    }
    sort(idList) {
      const cards = this.hands[0] || [];
      const byId = new Map(cards.map((c) => [c.id, c]));
      return sortHand(idList.map((id) => byId.get(id)).filter(Boolean), this.ctx());
    }

    newMatch(options) {
      this.options = Object.assign({
        allowNoTrump: false,
        allowCounter: true,
        randomFirstBanker: false,
        bottomBonus: true,
        allowHistory: true,
      }, options || {});
      this.handNumber = 0;
      this.teamLevels = [2, 2];
      this.level = 2;
      this.banker = null;
      this.bankerTeam = null;
      this.nextBanker = null;
      this.trump = null;
      this.gameOver = false;
      this.winnerTeam = null;
      this.lastResult = null;
      this.startHand();
    }

    startHand() {
      this.handNumber += 1;
      this.nextBanker = null;
      this.currentTrick = null;
      this.lastTrick = null;
      this.defenderPoints = 0;
      this.buried = [];
      this.bidLog = [];
      this.gameOver = false;
      this.winnerTeam = null;
      this.trump = null;
      this.phase = 'bid';
      if (this.handNumber === 1 && this.options.randomFirstBanker) {
        this.banker = Math.floor(this.rng() * 4);
        this.bankerTeam = teamOf(this.banker);
      }
      if (this.banker == null) {
        this.level = 2;
        this.bankerTeam = null;
      } else {
        this.bankerTeam = teamOf(this.banker);
        this.level = this.teamLevels[this.bankerTeam];
      }
      this.dealHands();
      this.bid = {
        turn: this.banker == null ? 0 : (this.banker + 1) % 4,
        current: null,
        passes: 0,
        log: [],
      };
    }

    dealHands() {
      const deck = shuffle(makeDeck(), this.rng);
      this.hands = [[], [], [], []];
      let p = 0;
      for (let i = 0; i < 100; i++) {
        this.hands[p % 4].push(deck[i]);
        p++;
      }
      this.kitty = deck.slice(100, 108);
      const ctx = this.ctx();
      this.hands = this.hands.map((hand) => sortHand(hand, ctx));
    }

    legalBids(seat) {
      if (this.phase !== 'bid' || !this.bid || this.bid.turn !== seat) return [];
      const currentPriority = this.bid.current ? this.bid.current.priority : 0;
      if (this.bid.current && !this.options.allowCounter) return [];
      const hand = this.hands[seat];
      const options = [];
      const hasCard = (rank, suit) => hand.some((c) => c.rank === rank && c.suit === suit);
      const countCard = (rank, suit) => hand.filter((c) => c.rank === rank && c.suit === suit).length;
      for (let suit = 0; suit < 4; suit++) {
        if (currentPriority < 1 && hasCard(this.level, suit)) {
          options.push({
            key: 'p1-' + suit, priority: 1, suit, label: '亮 ' + SUITS[suit],
            cards: hand.filter((c) => c.rank === this.level && c.suit === suit).slice(0, 1),
          });
        }
        if (currentPriority < 2 && countCard(this.level, suit) >= 2) {
          options.push({
            key: 'p2-' + suit, priority: 2, suit, label: (currentPriority ? '反主 · 对 ' : '亮主 · 对 ') + SUITS[suit],
            cards: hand.filter((c) => c.rank === this.level && c.suit === suit).slice(0, 2),
          });
        }
      }
      if (this.options.allowNoTrump) {
        const small = hand.filter((c) => c.rank === SMALL_JOKER);
        const big = hand.filter((c) => c.rank === BIG_JOKER);
        if (currentPriority < 3 && small.length >= 2) {
          options.push({
            key: 'p3-NT', priority: 3, suit: null, label: currentPriority ? '反无主 · 对小王' : '亮无主 · 对小王',
            cards: small.slice(0, 2),
          });
        }
        if (currentPriority < 4 && big.length >= 2) {
          options.push({
            key: 'p4-NT', priority: 4, suit: null, label: currentPriority ? '反无主 · 对大王' : '亮无主 · 对大王',
            cards: big.slice(0, 2),
          });
        }
      }
      return options;
    }

    placeBid(seat, key) {
      const options = this.legalBids(seat);
      const option = options.find((o) => o.key === key);
      if (!option) throw new Error('这次亮主不可用');
      this.bid.current = { ...option, seat };
      this.bid.passes = 0;
      this.bid.log.push({ type: 'bid', seat, option });
      this.bidLog.push({ type: 'bid', seat, option });
      if (!this.options.allowCounter) {
        this.finalizeBidding();
        return { type: 'bid', seat, option, finalized: true };
      }
      this.bid.turn = (seat + 1) % 4;
      return { type: 'bid', seat, option, finalized: false };
    }

    passBid(seat) {
      if (this.phase !== 'bid' || !this.bid || this.bid.turn !== seat) {
        throw new Error('现在不是你的亮主回合');
      }
      this.bid.passes += 1;
      this.bid.log.push({ type: 'pass', seat });
      this.bidLog.push({ type: 'pass', seat });
      if (this.bid.passes >= 4) {
        this.finalizeBidding();
        return { type: 'pass', seat, finalized: true };
      }
      this.bid.turn = (seat + 1) % 4;
      return { type: 'pass', seat, finalized: false };
    }

    aiBid(seat) {
      if (this.phase !== 'bid' || !this.bid || this.bid.turn !== seat) {
        throw new Error('现在不是 AI 的亮主回合');
      }
      const options = this.legalBids(seat);
      if (!options.length) return this.passBid(seat);
      const current = this.bid.current;
      if (!current) {
        const singles = options.filter((o) => o.priority === 1);
        let pick = singles[0];
        if (singles.length) {
          const hand = this.hands[seat];
          const scoreSuit = (suit) => hand.filter(
            (c) => c.suit === suit && c.rank !== this.level && c.rank < SMALL_JOKER
          ).length;
          pick = singles.reduce((best, o) => (scoreSuit(o.suit) > scoreSuit(best.suit) ? o : best), singles[0]);
        } else {
          pick = options.slice().sort((a, b) => b.priority - a.priority)[0];
        }
        return this.placeBid(seat, pick.key);
      }
      if (this.rng() < 0.35) {
        const pick = options[Math.floor(this.rng() * options.length)];
        return this.placeBid(seat, pick.key);
      }
      return this.passBid(seat);
    }

    fallbackTrump() {
      const first = this.kitty[0];
      if (!first) return Math.floor(this.rng() * 4);
      if (first.rank >= SMALL_JOKER) {
        if (this.options.allowNoTrump) return null;
        const nonJoker = this.kitty.find((c) => c.rank < SMALL_JOKER);
        return nonJoker ? nonJoker.suit : Math.floor(this.rng() * 4);
      }
      return first.suit;
    }

    finalizeBidding() {
      const current = this.bid.current;
      const firstHand = this.handNumber === 1;
      if (current) {
        this.trump = current.suit;
        if (firstHand && !this.options.randomFirstBanker && this.banker == null) {
          this.banker = current.seat;
        }
      } else {
        this.trump = this.fallbackTrump();
      }
      if (this.banker == null) this.banker = Math.floor(this.rng() * 4);
      this.bankerTeam = teamOf(this.banker);
      this.level = this.teamLevels[this.bankerTeam];
      // 庄家拿底牌（8 张），随后扣回 8 张。
      if (this.kitty.length) {
        this.hands[this.banker].push(...this.kitty);
        this.hands[this.banker] = sortHand(this.hands[this.banker], this.ctx());
        this.kitty = [];
      }
      this.burySeat = this.banker;
      this.phase = 'kitty';
      this.turn = this.banker;
    }

    recommendedBurial(seat) {
      const hand = this.hands[seat];
      const ctx = this.ctx();
      const score = (card) => {
        let value = card.rank;
        if (card.rank >= SMALL_JOKER) value += 100;
        if (card.rank === this.level) value += 60;
        if (cardPoints(card) > 0) value += 30;
        if (isTrumpCard(card, ctx)) value += 20;
        return value;
      };
      return hand.slice().sort((a, b) => score(a) - score(b)).slice(0, 8);
    }

    bury(seat, ids) {
      if (this.phase !== 'kitty' || seat !== this.burySeat) throw new Error('现在不是扣底阶段');
      if (ids.length !== 8 || new Set(ids).size !== 8) throw new Error('需要正好扣 8 张牌');
      const hand = this.hands[seat];
      const byId = new Map(hand.map((c) => [c.id, c]));
      const chosen = ids.map((id) => byId.get(id));
      if (chosen.some((c) => !c)) throw new Error('扣底牌不在手里');
      const chosenIds = new Set(ids);
      this.buried = chosen.slice();
      this.hands[seat] = hand.filter((c) => !chosenIds.has(c.id));
      this.phase = 'play';
      this.turn = this.banker;
      this.currentTrick = null;
      this.lastTrick = null;
      return { type: 'bury', seat, cards: this.buried };
    }

    chooseBury(seat) {
      return this.recommendedBurial(seat).map((c) => c.id);
    }

    previewPlay(seat, ids) {
      if (this.phase !== 'play') return { valid: false, reason: '现在不能出牌' };
      if (this.turn !== seat) return { valid: false, reason: '还没轮到你' };
      if (!Array.isArray(ids) || !ids.length) return { valid: false, reason: '请先选牌' };
      if (new Set(ids).size !== ids.length) return { valid: false, reason: '牌有重复' };
      const hand = this.hands[seat];
      const byId = new Map(hand.map((c) => [c.id, c]));
      const cards = ids.map((id) => byId.get(id));
      if (cards.some((c) => !c)) return { valid: false, reason: '牌不在手里' };
      const ctx = this.ctx();
      if (!this.currentTrick) {
        const combo = classifyCombo(cards, ctx);
        if (!combo) return { valid: false, reason: '领出只能是单张、对子或拖拉机' };
        return { valid: true, combo, name: comboName(combo), beats: false };
      }
      const lead = this.currentTrick.leadCombo;
      if (cards.length !== lead.cards.length) {
        return { valid: false, reason: `需要跟 ${lead.cards.length} 张` };
      }
      if (!validateFollow(hand, lead, cards, ctx)) {
        return { valid: false, reason: '没有按这门花色/牌型跟牌' };
      }
      const combo = classifyCombo(cards, ctx);
      return {
        valid: true, combo, name: comboName(combo),
        beats: combo ? comboBeats(combo, lead, ctx) : false,
      };
    }

    play(seat, ids) {
      if (this.phase !== 'play') throw new Error('现在不能出牌');
      const preview = this.previewPlay(seat, ids);
      if (!preview.valid) throw new Error(preview.reason || '这手牌不合法');
      const byId = new Map(this.hands[seat].map((c) => [c.id, c]));
      const cards = ids.map((id) => byId.get(id));
      const idsSet = new Set(ids);
      this.hands[seat] = this.hands[seat].filter((c) => !idsSet.has(c.id));
      if (!this.currentTrick) {
        this.currentTrick = {
          leader: seat,
          leadCombo: preview.combo,
          leadGroup: preview.combo.group,
          plays: [],
          winner: null,
          winnerTeam: null,
          points: 0,
        };
      }
      this.currentTrick.plays.push({
        seat,
        cards,
        combo: preview.combo,
      });
      if (this.currentTrick.plays.length === 4) {
        const resolved = this.resolveTrick();
        return {
          type: 'play', seat, cards, combo: preview.combo,
          trickEnded: true, winner: resolved.winner,
          winnerTeam: resolved.winnerTeam, points: resolved.points,
        };
      }
      this.turn = (seat + 1) % 4;
      return { type: 'play', seat, cards, combo: preview.combo, trickEnded: false };
    }

    resolveTrick() {
      const ctx = this.ctx();
      const trick = this.currentTrick;
      const best = bestPlay(trick.plays, trick.leadCombo, ctx);
      const points = trick.plays.reduce((sum, p) => sum + pointsInCards(p.cards), 0);
      trick.winner = best.seat;
      trick.winnerTeam = teamOf(best.seat);
      trick.points = points;
      if (trick.winnerTeam === this.defenderTeam()) {
        this.defenderPoints += points;
      }
      this.lastTrick = trick;
      this.phase = 'trickEnd';
      this.turn = best.seat;
      return trick;
    }

    advanceTrick() {
      if (this.phase !== 'trickEnd') throw new Error('这一圈还没结束');
      if (this.hands.every((hand) => hand.length === 0)) {
        this.settleHand();
        return { type: 'handEnded', result: this.lastResult };
      }
      const leader = this.currentTrick.winner;
      this.lastTrick = this.currentTrick;
      this.currentTrick = null;
      this.phase = 'play';
      this.turn = leader;
      return { type: 'nextTrick', leader };
    }

    settleHand() {
      const last = this.currentTrick || this.lastTrick;
      const trickPoints = this.defenderPoints;
      let bottomPoints = 0;
      let bottomMult = 0;
      let bottomAdded = 0;
      if (this.options.bottomBonus && last && teamOf(last.winner) === this.defenderTeam()) {
        bottomPoints = pointsInCards(this.buried);
        bottomMult = bottomMultiplier(last.leadCombo);
        bottomAdded = bottomPoints * bottomMult;
        this.defenderPoints += bottomAdded;
      }
      const score = this.defenderPoints;
      const held = score < PILE;
      const bankerUpgrade = held ? upgradeForBanker(score) : 0;
      const defenderUpgrade = held ? 0 : upgradeForDefenders(score);
      const prevLevels = this.teamLevels.slice();
      const playedLevel = this.level;
      const overA = held && playedLevel === ACE;
      if (!overA) {
        if (held) {
          this.teamLevels[this.bankerTeam] = Math.min(ACE, this.teamLevels[this.bankerTeam] + bankerUpgrade);
        } else {
          this.teamLevels[this.defenderTeam()] = Math.min(ACE, this.teamLevels[this.defenderTeam()] + defenderUpgrade);
        }
      }
      const nextBanker = overA
        ? null
        : held
          ? partnerOf(this.banker)
          : (this.banker + 1) % 4;
      const nextBankerTeam = nextBanker == null ? null : teamOf(nextBanker);
      const result = {
        handNumber: this.handNumber,
        playedLevel,
        banker: this.banker,
        bankerTeam: this.bankerTeam,
        defenderTeam: this.defenderTeam(),
        score,
        trickPoints,
        bottomPoints,
        bottomMultiplier: bottomMult,
        bottomAdded,
        bankerHeld: held,
        bankerUpgrade,
        defenderUpgrade,
        prevLevels,
        teamLevels: this.teamLevels.slice(),
        nextBanker,
        nextBankerTeam,
        nextLevel: nextBanker == null ? null : this.teamLevels[teamOf(nextBanker)],
        overA,
        gameOver: overA,
        winnerTeam: overA ? this.bankerTeam : null,
        lastTrickType: last && last.leadCombo ? last.leadCombo.type : null,
        lastTrickWinner: last ? last.winner : null,
        lastTrickWinnerTeam: last ? last.winnerTeam : null,
      };
      this.nextBanker = nextBanker;
      this.lastResult = result;
      this.gameOver = overA;
      this.winnerTeam = result.winnerTeam;
      this.phase = overA ? 'gameOver' : 'handEnded';
      return result;
    }

    beginNextHand() {
      if (this.phase !== 'handEnded' || this.gameOver) throw new Error('现在不能继续下一局');
      this.banker = this.nextBanker;
      this.bankerTeam = teamOf(this.banker);
      this.level = this.teamLevels[this.bankerTeam];
      this.startHand();
      return { type: 'handStart', banker: this.banker };
    }

    chooseFollowCandidate(seat, candidates) {
      if (!candidates.length) return null;
      const ctx = this.ctx();
      const lead = this.currentTrick.leadCombo;
      const best = bestPlay(this.currentTrick.plays, lead, ctx);
      const partnerWinning = best && teamOf(best.seat) === teamOf(seat);
      const beatCurrent = (cand) => cand.combo && comboBeats(cand.combo, best.combo, ctx);
      const byCost = candidates.slice().sort((a, b) => followCost(a, ctx) - followCost(b, ctx));
      if (partnerWinning) {
        const safe = byCost.filter((c) => !beatCurrent(c));
        return safe[0] || byCost[0];
      }
      const winning = byCost.filter(beatCurrent);
      return winning[0] || byCost[0];
    }

    chooseAI(seat) {
      if (this.phase !== 'play' || this.turn !== seat) return null;
      const ctx = this.ctx();
      const hand = this.hands[seat];
      if (!this.currentTrick) {
        const leads = generateLeads(hand, ctx).slice().sort(compareLeadCandidates);
        return leads.length ? leads[0].cards.map((c) => c.id) : [];
      }
      const lead = this.currentTrick.leadCombo;
      const candidates = generateFollowCandidates(hand, lead, ctx);
      const pick = this.chooseFollowCandidate(seat, candidates);
      return pick ? pick.cards.map((c) => c.id) : [];
    }

    // "提示"的可轮换列表：第一条是推荐出法，后面的按代价依次列出。
    // 两副牌里同面目的牌会有多张，提示按牌面去重，免得点两次还像同一手牌。
    hintMoves(seat) {
      if (this.phase !== 'play' || this.turn !== seat) return [];
      const ctx = this.ctx();
      const hand = this.hands[seat];
      const pushUnique = (result, seen, cand) => {
        const key = cardsFaceKey(cand.cards);
        if (seen.has(key)) return;
        seen.add(key);
        result.push(cand.cards.map((c) => c.id));
      };
      const result = [];
      const seen = new Set();
      if (!this.currentTrick) {
        const sorted = generateLeads(hand, ctx).slice().sort(compareLeadCandidates);
        for (const cand of sorted) pushUnique(result, seen, cand);
        return result;
      }
      const lead = this.currentTrick.leadCombo;
      const candidates = generateFollowCandidates(hand, lead, ctx);
      const pick = this.chooseFollowCandidate(seat, candidates);
      const sorted = candidates.slice().sort((a, b) =>
        followCost(a, ctx) - followCost(b, ctx)
      );
      const ordered = [];
      if (pick) ordered.push(pick);
      for (const cand of sorted) if (cand !== pick) ordered.push(cand);
      for (const cand of ordered) pushUnique(result, seen, cand);
      return result;
    }

    hint(seat) {
      const moves = this.hintMoves(seat);
      return moves[0] || [];
    }
  }

  return {
    Engine,
    SUITS, SUIT_NAMES, RANK_LABEL,
    SMALL_JOKER, BIG_JOKER, ACE, PILE, LEVEL_STEP,
    teamOf, partnerOf, rankText, cardText, cardPoints, pointsInCards,
    isTrumpCard, groupOf, cardStrength, sortHand,
    classifyCombo, comboName, comboBeats, validateFollow,
    findTractorsInGroup, findTractorsOfLength,
    generateLeads, generateFollowCandidates, bestPlay,
    bottomMultiplier, upgradeForBanker, upgradeForDefenders,
    makeDeck, shuffle,
  };
});
