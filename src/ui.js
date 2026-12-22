(function () {
  'use strict';

  const G = window.ShengjiLogic;
  const AudioCtor = window.GuandanAudio;
  const sound = AudioCtor ? new AudioCtor.AudioManager() : null;
  const PLAYERS = [
    { role: '' },
    { role: '右家' },
    { role: '对家' },
    { role: '左家' },
  ];
  const AI_NAME_POOL = [
    '老陈', '老周', '老李', '老吴', '老孙', '老唐', '老胡', '老冯', '老郑', '老赵',
    '老徐', '老何', '老郭', '老罗', '老梁', '老宋', '老韩', '老袁', '老谢', '老彭',
    '阿玫', '阿强', '阿芳', '阿杰', '阿珍', '阿凯', '阿琴', '阿伟', '阿丽', '阿勇',
    '阿欣', '阿宁', '阿康', '阿琪', '阿峰', '阿宝',
    '小马', '小许', '小苏', '小丁', '小秦', '小夏', '小顾', '小沈', '小陆', '小江',
    '王姐', '刘叔', '玲姐', '大鹏', '梅姨',
  ];
  const TEAM_NAMES = ['我方', '对方'];
  const DEFAULT_OPTIONS = {
    allowNoTrump: false,
    allowCounter: true,
    randomFirstBanker: false,
    bottomBonus: true,
    allowHistory: true,
  };
  const COMMON_RULES = [
    ['四人两队，固定对家', '你与对家同队，右家与左家同队。'],
    ['两副牌 · 每人 25 张 · 底牌 8 张', '庄家拿底牌，扣回 8 张。'],
    ['级牌与主牌', '每局打庄家方级别；主牌顺序：大王 > 小王 > 主级牌 > 副级牌 > A > K > … > 2。'],
    ['分牌与升级', '5 / 10 / K 为分牌；闲家 80 分上台，每 40 分一级。'],
    ['单张、对子、拖拉机', '有本门须跟本门，有对子/拖拉机须跟同牌型；本版不含甩牌。'],
    ['首局亮主定庄，之后按分数轮庄', '首局由最后亮主/反主者坐庄（可选随机庄）；庄家保住由对家坐庄，下台由下家坐庄。'],
    ['先打过 A 者胜', 'A 必打：打 A 时庄家守住 80 分才算过 A。'],
    ['底牌与抠底', '庄家扣 8 张底牌；闲家赢末圈时，按末圈牌型结算底牌分（是否计入由可选规则决定）。'],
  ];
  const OPTIONAL_RULES = [
    { key: 'allowNoTrump', label: '允许无主', desc: '成对的大小王可亮无主；无主时只有王和级牌是主牌。' },
    { key: 'allowCounter', label: '允许反主', desc: '持有更强的对子级牌/对王时可以反主；关闭后第一位亮主者直接定主。' },
    { key: 'randomFirstBanker', label: '首局随机坐庄', desc: '首局不抢庄，随机定庄后再亮主定花色。' },
    { key: 'bottomBonus', label: '抠底计分', desc: '闲家赢末圈时底牌分翻倍计入；关闭则底牌不计分。' },
    { key: 'allowHistory', label: '允许查牌', desc: '开启后右上角显示「记录」，可回看本手牌每一圈各家出的牌；关闭则只能看到牌桌当前一圈。' },
  ];

  const ui = {
    startScreen: document.getElementById('startScreen'),
    gameScreen: document.getElementById('gameScreen'),
    startBtn: document.getElementById('startBtn'),
    startRulesBtn: document.getElementById('startRulesBtn'),
    rulesBtn: document.getElementById('rulesBtn'),
    newGameBtn: document.getElementById('newGameBtn'),
    historyBtn: document.getElementById('historyBtn'),
    currentLevel: document.getElementById('currentLevel'),
    teamLevel0: document.getElementById('teamLevel0'),
    teamLevel1: document.getElementById('teamLevel1'),
    trumpTag: document.getElementById('trumpTag'),
    scoreTag: document.getElementById('scoreTag'),
    seat1: document.getElementById('seat1'),
    seat2: document.getElementById('seat2'),
    seat3: document.getElementById('seat3'),
    trickLabel: document.getElementById('trickLabel'),
    trickCards: document.getElementById('trickCards'),
    tableFelt: document.getElementById('tableFelt'),
    selfShelf: document.getElementById('selfShelf'),
    turnStatus: document.getElementById('turnStatus'),
    hand: document.getElementById('hand'),
    playerCount: document.getElementById('playerCount'),
    playerDock: document.getElementById('playerDock'),
    playerPrompt: document.getElementById('playerPrompt'),
    actionBar: document.getElementById('actionBar'),
    modalLayer: document.getElementById('modalLayer'),
    toast: document.getElementById('toast'),
    soundBtn: document.getElementById('soundBtn'),
    soundPanel: document.getElementById('soundPanel'),
    musicToggle: document.getElementById('musicToggle'),
    sfxToggle: document.getElementById('sfxToggle'),
    teamTag: document.getElementById('teamTag'),
  };

  const state = {
    engine: new G.Engine(),
    screen: 'start',
    options: { ...DEFAULT_OPTIONS },
    selected: new Set(),
    modalKind: null,
    modalClosable: false,
    epoch: 0,
    timer: null,
    toastTimer: null,
    names: ['你', '老陈', '阿玫', '老周'],
    lastAINames: null,
    resultOpen: false,
    hintList: [],
    hintIndex: -1,
    hintSig: null,
    history: [],
  };

  function avatarInitial(name) {
    if (!name) return '';
    if (name.length > 1 && '老小阿大'.includes(name[0])) return name[1];
    return name[0];
  }
  function pickAINames() {
    const previous = new Set(state.lastAINames || []);
    let pool = AI_NAME_POOL.filter((name) => !previous.has(name));
    if (pool.length < 3) pool = AI_NAME_POOL.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3);
  }
  function assignPlayerNames() {
    const picked = pickAINames();
    state.names = ['你', ...picked];
    state.lastAINames = picked.slice();
  }
  function playerName(seat) {
    if (seat === 0) return '你';
    const p = PLAYERS[seat];
    return (p.role ? p.role + ' · ' : '') + state.names[seat];
  }
  function shortName(seat) {
    return seat === 0 ? '你' : state.names[seat];
  }
  function rankLabel(level) { return G.rankText(level); }
  function teamName(team) { return TEAM_NAMES[team] || ''; }
  function showScreen(name) {
    state.screen = name;
    ui.startScreen.hidden = name !== 'start';
    ui.gameScreen.hidden = name !== 'game';
  }
  function clearTimer() {
    if (state.timer != null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }
  function toast(message, ms) {
    if (state.toastTimer != null) clearTimeout(state.toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    state.toastTimer = setTimeout(() => {
      ui.toast.classList.remove('show');
      state.toastTimer = null;
    }, ms || 3200);
  }
  function hideToast() {
    if (state.toastTimer != null) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    ui.toast.classList.remove('show');
    ui.toast.textContent = '';
  }
  function clearHints() {
    state.hintList = [];
    state.hintIndex = -1;
    state.hintSig = null;
  }
  function resetHistory() {
    state.history = [];
  }
  function recordHistory(seat, event) {
    if (!event || !state.options.allowHistory) return;
    let trick = state.history[state.history.length - 1];
    if (!trick || trick.ended) {
      trick = { number: state.history.length + 1, plays: [], ended: false };
      state.history.push(trick);
    }
    trick.plays.push({ seat, cards: event.cards.slice(), combo: event.combo });
    if (event.trickEnded) {
      trick.ended = true;
      trick.winner = event.winner;
      trick.winnerTeam = event.winnerTeam;
      trick.points = event.points;
    }
  }
  function sfx(name) {
    if (!sound) return;
    try { sound.playSfx(name); } catch (err) { /* 没有音频能力时保持安静 */ }
  }
  function playMoveSfx(combo) {
    if (!combo) { sfx('single'); return; }
    sfx(combo.type === 'tractor' ? 'pairseq' : combo.type);
  }

  // ── 声音 ────────────────────────────────────────────────────────────────
  function updateSoundUI() {
    if (!ui.musicToggle) return;
    const hasAudio = !!sound;
    const musicOn = !!(sound && sound.musicEnabled);
    const sfxOn = !!(sound && sound.sfxEnabled);
    ui.musicToggle.textContent = musicOn ? '开' : '关';
    ui.musicToggle.setAttribute('aria-checked', musicOn ? 'true' : 'false');
    ui.musicToggle.classList.toggle('on', musicOn);
    ui.musicToggle.disabled = !hasAudio;
    ui.sfxToggle.textContent = sfxOn ? '开' : '关';
    ui.sfxToggle.setAttribute('aria-checked', sfxOn ? 'true' : 'false');
    ui.sfxToggle.classList.toggle('on', sfxOn);
    ui.sfxToggle.disabled = !hasAudio;
  }
  function openSoundPanel() {
    ui.soundPanel.hidden = false;
    ui.soundBtn.setAttribute('aria-expanded', 'true');
    updateSoundUI();
  }
  function closeSoundPanel() {
    if (!ui.soundPanel || ui.soundPanel.hidden) return;
    ui.soundPanel.hidden = true;
    ui.soundBtn.setAttribute('aria-expanded', 'false');
  }
  function toggleSoundPanel() {
    if (ui.soundPanel.hidden) openSoundPanel();
    else closeSoundPanel();
  }

  // ── 弹层 ────────────────────────────────────────────────────────────────
  function showModal(html, kind, closable) {
    clearTimer();
    closeSoundPanel();
    hideToast();
    state.modalKind = kind;
    state.modalClosable = !!closable;
    ui.modalLayer.innerHTML = html;
    ui.modalLayer.hidden = false;
    ui.startScreen.inert = true;
    ui.gameScreen.inert = true;
    const modal = ui.modalLayer.querySelector('.modal');
    if (modal) modal.focus();
  }
  function closeModal() {
    if (ui.modalLayer.hidden) return;
    ui.modalLayer.hidden = true;
    ui.modalLayer.innerHTML = '';
    state.modalKind = null;
    state.modalClosable = false;
    ui.startScreen.inert = false;
    ui.gameScreen.inert = false;
  }
  function closeUserModal() {
    const kind = state.modalKind;
    closeModal();
    if (state.screen === 'game' && (kind === 'rules' || kind === 'setup' || kind === 'history')) scheduleNext();
  }

  // ── 规则页 ──────────────────────────────────────────────────────────────
  function commonItemsHtml() {
    return COMMON_RULES.map(([label, desc]) => `
      <label class="rule-option locked">
        <input type="checkbox" checked disabled>
        <span>${label}<small>${desc}</small></span>
      </label>`).join('');
  }
  function optionalItemsHtml(editable) {
    return OPTIONAL_RULES.map((rule) => `
      <label class="rule-option">
        <input type="checkbox" data-rule="${rule.key}" ${state.options[rule.key] ? 'checked' : ''} ${editable ? '' : 'disabled'}>
        <span>${rule.label}<small>${rule.desc}</small></span>
      </label>`).join('');
  }
  function optionalBlockHtml(editable) {
    return `
      <div class="rule-group">
        <h3 class="rule-group-title">可选规则 <span class="rule-lock">${editable ? '开局前选择' : '当前选择'}</span></h3>
        <div class="rule-options">${optionalItemsHtml(editable)}</div>
      </div>`;
  }
  function commonBlockHtml() {
    return `
      <div class="rule-group">
        <h3 class="rule-group-title">通用规则 <span class="rule-lock">固定 · 不可取消</span></h3>
        <div class="rule-options">${commonItemsHtml()}</div>
      </div>`;
  }
  function fixedDetailsHtml() {
    return `
      <details class="rule-fixed">
        <summary><span>通用规则 <span class="rule-lock">固定 · 不可取消</span></span></summary>
        <div class="rule-options rule-fixed-body">${commonItemsHtml()}</div>
      </details>`;
  }
  const RULE_NOTE = '亮主采用单人版简化流程：发牌后统一竞亮、反主；首局由最后亮主/反主者坐庄（可改为随机）。本版暂不支持甩牌、炒底和三副牌以上玩法。';

  function openRuleSetup() {
    if (state.modalKind) return;
    const inGame = state.screen === 'game';
    // 与掼蛋一致：新开一局的确认层一出现，就在后台合成下一首。
    if (inGame && sound) sound.prefetchNextMusic();
    const html = `
      <div class="modal rules-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="setupTitle">
        <button type="button" class="modal-close" data-modal-action="close" aria-label="关闭">×</button>
        <div class="modal-kicker">${inGame ? '新开一局 · 先定可选规则' : '进入牌局 · 先定可选规则'}</div>
        <h2 id="setupTitle">${inGame ? '新开一局' : '双升 · 开局规则'}</h2>
        <p>先定可选规则；通用规则固定，展开只能查看，不能勾选或取消。${inGame ? '开始后会丢弃当前这局的手牌和级数。' : ''}</p>
        ${optionalBlockHtml(true)}
        ${fixedDetailsHtml()}
        <p class="rule-note2">${RULE_NOTE}</p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-action="close">取消</button>
          <button type="button" class="btn btn-primary" data-modal-action="start-setup">开始牌局</button>
        </div>
      </div>`;
    showModal(html, 'setup', true);
  }

  function openRules() {
    if (state.modalKind) return;
    const html = `
      <div class="modal rules-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="rulesTitle">
        <button type="button" class="modal-close" data-modal-action="close" aria-label="关闭牌桌规矩">×</button>
        <div class="modal-kicker">两副牌 · 四人两队 · 当前规则</div>
        <h2 id="rulesTitle">双升规矩</h2>
        <p>通用规则固定；可选规则在每次新开局前选择。</p>
        ${commonBlockHtml()}
        ${optionalBlockHtml(false)}
        <p class="rule-note2">${RULE_NOTE}</p>
        <div class="modal-actions"><button type="button" class="btn btn-primary" data-modal-action="close">知道了</button></div>
      </div>`;
    showModal(html, 'rules', true);
  }

  function readSetupOptions() {
    const opts = { ...DEFAULT_OPTIONS };
    ui.modalLayer.querySelectorAll('[data-rule]').forEach((input) => {
      opts[input.dataset.rule] = input.checked;
    });
    return opts;
  }

  // ── 牌面 ────────────────────────────────────────────────────────────────
  const JOKER_FIGURE = `
    <g stroke="#3b2418" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
      <path d="M18 63 L9 75 L21 70 L27 77 L32 70 L37 77 L43 70 L55 75 L46 63 Z" fill="#2d7c69"/>
      <circle cx="9" cy="75" r="2.4" fill="#e3aa4b"/>
      <circle cx="55" cy="75" r="2.4" fill="#e3aa4b"/>
      <ellipse cx="32" cy="50" rx="18.5" ry="16.5" fill="#f8e6cb"/>
      <circle cx="13.5" cy="50" r="4.6" fill="#f8e6cb"/>
      <circle cx="50.5" cy="50" r="4.6" fill="#f8e6cb"/>
      <ellipse cx="25" cy="47" rx="2.2" ry="3.1" fill="#271810" stroke="none"/>
      <ellipse cx="39" cy="47" rx="2.2" ry="3.1" fill="#271810" stroke="none"/>
      <path d="M20.2 41.4 Q24.8 38.4 29.4 41.2" fill="none" stroke-width="1.7"/>
      <path d="M34.6 41.2 Q39.2 38.4 43.8 41.4" fill="none" stroke-width="1.7"/>
      <circle cx="20.5" cy="55" r="3.1" fill="#e57d6a" stroke="none" opacity=".7"/>
      <circle cx="43.5" cy="55" r="3.1" fill="#e57d6a" stroke="none" opacity=".7"/>
      <circle cx="32" cy="51.5" r="2.6" fill="#c94838" stroke-width="1.2"/>
      <path d="M23 56 Q32 59 41 56 Q37 64 32 64 Q27 64 23 56 Z" fill="#631d18" stroke-width="1.5"/>
      <path d="M27.5 60.2 Q32 63.3 36.5 60.2" fill="none" stroke="#e8897b" stroke-width="1.8"/>
      <path d="M10 32 C9 23 7 17 4 11 C13 11 20 17 24 27 Z" fill="#c0392b"/>
      <path d="M21 29 C24 18 28 11 32 5 C36 11 40 18 43 29 Z" fill="#e0aa50"/>
      <path d="M40 27 C44 17 51 11 60 11 C57 17 55 23 54 32 Z" fill="#2d7c69"/>
      <path d="M11 30 Q32 23 53 30 L51.5 38 Q32 31 12.5 38 Z" fill="#c0392b"/>
      <circle cx="4" cy="10" r="3.2" fill="#e9b85e"/>
      <circle cx="32" cy="5" r="3.6" fill="#e9b85e"/>
      <circle cx="60" cy="10" r="3.2" fill="#e9b85e"/>
    </g>`;
  function jokerFace(where) {
    return `<svg class="joker-svg ${where}" viewBox="0 0 64 80" width="64" height="80" aria-hidden="true" focusable="false">${JOKER_FIGURE}</svg>`;
  }
  function cardAria(card) {
    const e = state.engine;
    if (card.rank >= 15) return G.rankText(card.rank) + '，主牌';
    const suit = G.SUIT_NAMES[card.suit];
    const lvl = card.rank === e.level ? '，级牌' : '';
    const tr = G.isTrumpCard(card, e.ctx()) ? '，主牌' : '';
    return `${suit}${G.rankText(card.rank)}${lvl}${tr}`;
  }
  function cardHtml(card, opts) {
    const o = opts || {};
    const e = state.engine;
    const level = e.level;
    const ctx = e.ctx();
    const red = card.suit === 1 || card.suit === 3 || card.rank === 16;
    const joker = card.rank >= 15;
    const trump = G.isTrumpCard(card, ctx);
    const classes = ['card'];
    if (red) classes.push('red');
    if (joker) classes.push('joker', card.rank === 16 ? 'big' : 'small');
    if (trump) classes.push('trump');
    if (o.selected) classes.push('selected');
    if (o.locked) classes.push('locked');
    let inner = '';
    if (joker) {
      inner = jokerFace('corner') + jokerFace('center');
    } else {
      const suit = G.SUITS[card.suit];
      inner = `<span class="card-ranks"><span class="card-rank">${G.rankText(card.rank)}</span><span class="card-suit">${suit}</span></span><span class="card-center">${suit}</span>`;
      if (card.rank === level) inner += '<span class="card-badge level">级</span>';
    }
    if (o.tag === 'div') {
      return `<div class="${classes.join(' ')}" aria-hidden="true">${inner}</div>`;
    }
    return `<button type="button" class="${classes.join(' ')}" data-card-id="${card.id}" aria-pressed="${o.selected ? 'true' : 'false'}" aria-label="${cardAria(card)}">${inner}</button>`;
  }

  function layoutTrickCards() {
    const cards = Array.from(ui.trickCards.querySelectorAll('.card'));
    cards.forEach((el) => { el.style.marginLeft = ''; });
    if (cards.length < 2) return;
    const width = ui.trickCards.clientWidth;
    if (!width) return;
    const cw = cards[0].getBoundingClientRect().width;
    if (!cw) return;
    const gap = 4;
    const full = cards.length * cw + (cards.length - 1) * gap;
    if (full <= width) {
      cards.forEach((el, i) => { if (i > 0) el.style.marginLeft = `${gap}px`; });
    } else {
      const step = Math.max(cw * 0.5, (width - cw) / (cards.length - 1));
      const overlap = cw - step;
      cards.forEach((el, i) => { if (i > 0) el.style.marginLeft = `${-overlap}px`; });
    }
  }
  function layoutCardStrip(container) {
    const cards = Array.from(container.querySelectorAll('.card'));
    cards.forEach((el) => { el.style.marginLeft = ''; });
    if (cards.length < 2) return;
    const width = container.clientWidth;
    if (!width) return;
    const cw = cards[0].getBoundingClientRect().width;
    if (!cw) return;
    const gap = 2;
    const full = cards.length * cw + (cards.length - 1) * gap;
    if (full <= width) {
      cards.forEach((el, i) => { if (i > 0) el.style.marginLeft = `${gap}px`; });
    } else {
      const step = Math.max(cw * 0.45, (width - cw) / (cards.length - 1));
      const overlap = cw - step;
      cards.forEach((el, i) => { if (i > 0) el.style.marginLeft = `${-overlap}px`; });
    }
  }
  function layoutHand() {
    const rows = ui.hand.querySelectorAll('.hand-row');
    rows.forEach((row) => {
      const cards = Array.from(row.children);
      if (!cards.length) return;
      cards.forEach((el) => { el.style.marginLeft = ''; });
      if (cards.length === 1) return;
      const rowWidth = row.clientWidth;
      const cw = cards[0].getBoundingClientRect().width;
      if (!rowWidth || !cw) return;
      const step = Math.min(cw - 4, Math.max(8, (rowWidth - cw) / (cards.length - 1)));
      const overlap = cw - step;
      cards.forEach((el, i) => {
        if (i > 0) el.style.marginLeft = `${-overlap}px`;
      });
    });
  }

  // ── 牌桌 ────────────────────────────────────────────────────────────────
  function playForSeat(seat) {
    const t = state.engine.currentTrick;
    if (!t) return null;
    return t.plays.find((p) => p.seat === seat) || null;
  }
  function actionShelfHtml(play) {
    if (!play) return '';
    const cards = G.sortHand(play.cards, state.engine.ctx());
    return `<div class="shelf-cards">${cards.map((c) => cardHtml(c, { tag: 'div', locked: true })).join('')}</div>`;
  }
  function renderSelfShelf() {
    const html = actionShelfHtml(playForSeat(0));
    ui.selfShelf.innerHTML = html ? `<span class="self-shelf-caption" aria-hidden="true">你本圈</span>${html}` : '';
    ui.selfShelf.hidden = !html;
    const cards = ui.selfShelf.querySelector('.shelf-cards');
    if (cards) layoutCardStrip(cards);
  }
  function renderSeat(seat) {
    const e = state.engine;
    const name = state.names[seat];
    const el = seat === 1 ? ui.seat1 : seat === 2 ? ui.seat2 : ui.seat3;
    const positionClass = seat === 1 ? 'seat-right' : seat === 2 ? 'seat-top' : 'seat-left';
    const classes = ['seat', positionClass];
    if (seat === 2) classes.push('partner');
    const isTurn = (e.phase === 'play' && e.turn === seat) ||
      (e.phase === 'bid' && e.bid && e.bid.turn === seat) ||
      (e.phase === 'kitty' && e.burySeat === seat);
    if (isTurn) classes.push('turn');
    el.className = classes.join(' ');
    const count = e.hands[seat].length;
    const countText = count > 0 ? `剩 ${count} 张` : '已出完';
    const low = count > 0 && count <= 10 ? ' low' : '';
    const mark = e.banker === seat ? '<span class="seat-mark">庄</span>' : '';
    const shelf = actionShelfHtml(playForSeat(seat));
    el.innerHTML = `<div class="avatar">${avatarInitial(name)}</div><div class="seat-text"><span class="seat-name"><span class="seat-role">${PLAYERS[seat].role} · </span>${name}</span><span class="seat-meta${low}">${countText}</span></div>${mark}${shelf ? `<div class="seat-shelf">${shelf}</div>` : ''}`;
    const shelfCards = el.querySelector('.seat-shelf .shelf-cards');
    if (shelfCards) layoutCardStrip(shelfCards);
  }
  function renderSeats() {
    renderSeat(1);
    renderSeat(2);
    renderSeat(3);
  }
  function trumpText() {
    const e = state.engine;
    if (e.phase === 'bid') {
      if (e.bid && e.bid.current) {
        if (e.bid.current.suit == null) return '无主 · 待定';
        return `主 ${G.SUITS[e.bid.current.suit]} · 待定`;
      }
      return '主 未定';
    }
    return e.trump == null ? '无主' : `主 ${G.SUITS[e.trump]}`;
  }
  function renderHeader() {
    const e = state.engine;
    ui.currentLevel.textContent = rankLabel(e.level);
    ui.teamLevel0.textContent = rankLabel(e.teamLevels[0]);
    ui.teamLevel1.textContent = rankLabel(e.teamLevels[1]);
    ui.trumpTag.textContent = trumpText();
    const redTrump = e.phase === 'bid'
      ? (e.bid && e.bid.current && (e.bid.current.suit === 1 || e.bid.current.suit === 3))
      : (e.trump === 1 || e.trump === 3);
    ui.trumpTag.classList.toggle('red', !!redTrump);
    ui.scoreTag.textContent = `闲家 ${e.defenderPoints} / 80`;
    const humanCount = e.hands[0].length;
    ui.playerCount.textContent = humanCount > 0 ? `${humanCount} 张` : '已出完';
    ui.playerCount.classList.toggle('low', humanCount > 0 && humanCount <= 10);
    ui.teamTag.textContent = `与 ${state.names[2]} 同队`;
    if (ui.historyBtn) {
      ui.historyBtn.hidden = !e.options.allowHistory;
      ui.historyBtn.disabled = !(e.phase === 'play' || e.phase === 'trickEnd');
    }
  }
  function renderTrick() {
    const e = state.engine;
    let label = '';
    let cardsHtml = '';
    let empty = '';
    if (e.phase === 'bid') {
      const current = e.bid && e.bid.current;
      if (current) {
        label = `亮主 · ${playerName(current.seat)} · ${current.label}`;
        cardsHtml = G.sortHand(current.cards, e.ctx()).map((c) => cardHtml(c, { tag: 'div', locked: true })).join('');
      } else {
        label = '亮主 · 等待';
        empty = '亮';
      }
    } else if (e.phase === 'kitty') {
      label = `扣底 · 庄家 ${shortName(e.banker)}`;
      empty = '扣';
    } else if (e.currentTrick) {
      const t = e.currentTrick;
      const ended = e.phase === 'handEnded' || e.phase === 'gameOver';
      label = ended ? '本局结束' : (e.phase === 'trickEnd' ? '本轮结束' : `领出：${playerName(t.leader)} · ${G.comboName(t.leadCombo)}`);
      cardsHtml = G.sortHand(t.leadCombo.cards, e.ctx()).map((c) => cardHtml(c, { tag: 'div', locked: true })).join('');
    } else if (e.phase === 'play') {
      label = '新的一圈';
      empty = '起';
    } else {
      label = '牌局准备';
    }
    ui.trickLabel.textContent = label;
    if (cardsHtml) {
      ui.trickCards.innerHTML = cardsHtml;
      layoutTrickCards();
    } else {
      ui.trickCards.innerHTML = empty ? `<div class="trick-empty">${empty}</div>` : '';
    }
    if (e.phase === 'bid') {
      if (!e.bid || e.bid.turn !== 0) ui.turnStatus.innerHTML = `<span class="thinking-dots">${e.bid ? playerName(e.bid.turn) + ' 亮主中' : '等待亮主'}</span>`;
      else ui.turnStatus.textContent = '轮到你亮主';
    } else if (e.phase === 'kitty') {
      ui.turnStatus.textContent = e.banker === 0 ? '请选 8 张扣底' : `${playerName(e.banker)} 扣底中`;
    } else if (e.phase === 'play') {
      if (e.turn === 0) ui.turnStatus.textContent = e.currentTrick ? '轮到你出牌' : '你先领出';
      else ui.turnStatus.innerHTML = `<span class="thinking-dots">${playerName(e.turn)} 思考中</span>`;
    } else if (e.phase === 'trickEnd') {
      const t = e.currentTrick;
      let extra = '';
      if (t && t.winnerTeam === e.defenderTeam() && t.points) extra = ` · 闲家 +${t.points}`;
      ui.turnStatus.textContent = `本轮结束 · 得主：${playerName(t ? t.winner : 0)}${extra}`;
    } else {
      ui.turnStatus.textContent = '这一局到这里';
    }
  }

  function selectionInfo() {
    const e = state.engine;
    if (e.phase !== 'play' || e.turn !== 0 || !state.selected.size) return null;
    return e.previewPlay(0, Array.from(state.selected));
  }
  function renderPlayerPrompt() {
    const e = state.engine;
    let html = '';
    if (e.phase === 'bid') {
      html = e.bid.turn === 0 ? '请选择亮主或反主' : '亮主阶段';
    } else if (e.phase === 'kitty') {
      if (e.banker === 0) {
        html = state.selected.size === 8 ? '已选 8 张，点「扣底」' : `选 8 张扣底（已选 ${state.selected.size}/8）`;
      } else {
        html = `${playerName(e.banker)} 正在扣底`;
      }
    } else if (e.phase === 'play') {
      if (e.turn !== 0) {
        html = `${playerName(e.turn)} 正在出牌`;
      } else if (!state.selected.size) {
        html = e.currentTrick ? '选牌跟牌' : '你先领出：选牌出牌';
      } else {
        const info = e.previewPlay(0, Array.from(state.selected));
        if (!info.valid) html = `<span class="bad">${info.reason || '这手牌不合法'}</span>`;
        else html = `<span class="good">将出：${info.name}${info.beats ? '（压过本轮最大）' : ''}</span>`;
      }
    } else if (e.phase === 'trickEnd') {
      html = '本轮结束';
    } else if (e.phase === 'handEnded' || e.phase === 'gameOver') {
      html = '本局结束';
    }
    ui.playerPrompt.innerHTML = html;
  }
  function renderActionBar() {
    const e = state.engine;
    let html = '';
    if (e.phase === 'play' && e.turn === 0) {
      const info = selectionInfo();
      const canPlay = info && info.valid;
      html += `<button type="button" class="btn btn-ghost" data-action="hint" title="再点一次换一手">提示</button>`;
      html += `<button type="button" class="btn btn-ghost" data-action="clear" ${state.selected.size ? '' : 'disabled'}>清空</button>`;
      html += `<button type="button" class="btn btn-primary" data-action="play" ${canPlay ? '' : 'disabled'}>出牌</button>`;
    } else if (e.phase === 'kitty' && e.banker === 0) {
      html += `<button type="button" class="btn btn-ghost" data-action="bury-auto">自动扣底</button>`;
      html += `<button type="button" class="btn btn-primary" data-action="bury" ${state.selected.size === 8 ? '' : 'disabled'}>扣底</button>`;
    } else {
      html += `<button type="button" class="btn btn-ghost" disabled>提示</button>`;
      html += `<button type="button" class="btn btn-ghost" disabled>清空</button>`;
      html += `<button type="button" class="btn btn-primary" disabled>出牌</button>`;
    }
    ui.actionBar.innerHTML = html;
  }
  function renderHand() {
    const e = state.engine;
    const cards = G.sortHand(e.hands[0], e.ctx());
    if (!cards.length) {
      ui.hand.innerHTML = '<div class="hand-empty">已出完</div>';
      return;
    }
    const width = ui.hand.clientWidth || window.innerWidth;
    const n = cards.length;
    let rows = 1;
    if (width < 820 && n > 10) rows = 2;
    if (n > 26) rows = Math.max(rows, 2);
    if (width < 820 && n > 26) rows = 3;
    const perRow = Math.ceil(n / rows);
    const chunks = [];
    for (let i = 0; i < n; i += perRow) chunks.push(cards.slice(i, i + perRow));
    ui.hand.innerHTML = chunks.map((chunk) => {
      const inner = chunk.map((card) => cardHtml(card, { selected: state.selected.has(card.id) })).join('');
      return `<div class="hand-row">${inner}</div>`;
    }).join('');
    layoutHand();
  }
  function humanCanAct() {
    const e = state.engine;
    return (e.phase === 'play' && e.turn === 0) || (e.phase === 'kitty' && e.banker === 0);
  }
  function renderAll() {
    if (state.screen !== 'game') return;
    renderHeader();
    renderSeats();
    renderSelfShelf();
    renderTrick();
    renderHand();
    renderPlayerPrompt();
    renderActionBar();
    ui.playerDock.classList.toggle('my-turn', humanCanAct());
  }

  // ── 亮主弹层 ────────────────────────────────────────────────────────────
  function openBidModal() {
    const e = state.engine;
    if (e.phase !== 'bid' || e.bid.turn !== 0 || state.modalKind) return;
    const options = e.legalBids(0);
    const current = e.bid.current;
    const title = current ? '反主' : '亮主';
    const currentLine = current
      ? `${playerName(current.seat)} 已亮：${current.label}`
      : '还没有人亮主';
    const optionButtons = options.map((option) =>
      `<button type="button" class="btn btn-ghost" data-bid-key="${option.key}">${option.label}</button>`
    ).join('');
    const html = `
      <div class="modal bid-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="bidTitle">
        <div class="modal-kicker">本局打 ${rankLabel(e.level)} · 开局亮主</div>
        <h2 id="bidTitle">${title}</h2>
        <p>${currentLine}。${e.options.allowCounter ? '持更高对子可以反主；也可以不亮。' : '本局关闭了反主，第一位亮主者直接定主。'}</p>
        <div class="bid-options">
          ${optionButtons || '<p class="rule-note">没有可亮的牌。</p>'}
          <button type="button" class="btn btn-ghost wide" data-bid-pass>${current ? '不反' : '不亮'}</button>
        </div>
        <p class="rule-note2">亮主阶段是单人版简化流程：发牌后统一竞亮；首局定主者坐庄（可改为随机庄）。</p>
      </div>`;
    showModal(html, 'bid', false);
  }

  // ── 出牌记录 ────────────────────────────────────────────────────────────
  function historyModalHtml() {
    const e = state.engine;
    const ctx = e.ctx();
    const tricks = state.history.map((trick) => {
      const actions = trick.plays.map((play) => {
        const cards = G.sortHand(play.cards, ctx);
        return `<div class="history-action">
          <div class="history-meta"><span class="history-who">${playerName(play.seat)}</span><span class="history-what">出 · ${G.comboName(play.combo)}</span></div>
          <div class="history-cards">${cards.map((c) => cardHtml(c, { tag: 'div', locked: true })).join('')}</div>
        </div>`;
      }).join('');
      const stateTag = trick.ended
        ? `<span class="history-ended">得主 ${shortName(trick.winner)} · 本圈 ${trick.points} 分</span>`
        : '<span class="history-live">进行中</span>';
      return `<div class="history-trick">
        <div class="history-trick-head"><span>第 ${trick.number} 圈</span>${stateTag}</div>
        ${actions}
      </div>`;
    }).join('');
    const empty = '<p class="history-empty">这一手牌还没有出牌。</p>';
    return `<div class="modal history-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="historyTitle">
      <button type="button" class="modal-close" data-modal-action="close" aria-label="关闭记录">×</button>
      <div class="modal-kicker">第 ${e.handNumber} 局 · 本局打 ${rankLabel(e.level)} · ${trumpText()}</div>
      <h2 id="historyTitle">本手牌出牌记录</h2>
      <p>只记录当前这一手牌；进入下一局会清空。扣底牌是暗牌，不列入出牌记录；闲家赢末圈时在结算里翻开。</p>
      <div class="history-list">${tricks || empty}</div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" data-modal-action="close">关闭</button></div>
    </div>`;
  }
  function openHistory() {
    if (state.modalKind) return;
    const e = state.engine;
    if (!e.options.allowHistory) return;
    showModal(historyModalHtml(), 'history', true);
  }

  // ── 结算 ────────────────────────────────────────────────────────────────
  function openResultModal() {
    const e = state.engine;
    const r = e.lastResult;
    if (!r || state.modalKind) return;
    const gameOver = r.gameOver;
    const title = gameOver
      ? `${teamName(r.winnerTeam)}过 A，牌局结束`
      : (r.bankerHeld ? '庄家守住' : '闲家上台');
    const trump = e.trump == null ? '无主' : `主 ${G.SUITS[e.trump]}`;
    const ourWon = gameOver
      ? r.winnerTeam === 0
      : (r.bankerHeld ? r.bankerTeam === 0 : r.defenderTeam === 0);
    sfx(gameOver ? (ourWon ? 'gameWin' : 'gameLose') : (ourWon ? 'roundWin' : 'roundLose'));
    let bottomLine = '';
    if (r.bottomAdded > 0) bottomLine = `（含抠底：底牌 ${r.bottomPoints} 分 × ${r.bottomMultiplier} = ${r.bottomAdded} 分）`;
    let moveLine = '';
    if (r.bankerHeld) {
      moveLine = `庄家守住：${teamName(r.bankerTeam)}升 <b>${r.bankerUpgrade}</b> 级`;
      if (r.teamLevels[r.bankerTeam] === 14) moveLine += '，升到 A';
      else moveLine += `，现在打 ${rankLabel(r.teamLevels[r.bankerTeam])}`;
    } else {
      moveLine = `闲家上台：${teamName(r.defenderTeam)}${r.defenderUpgrade > 0 ? `升 <b>${r.defenderUpgrade}</b> 级` : '不升级'}，现在打 ${rankLabel(r.teamLevels[r.defenderTeam])}`;
    }
    const nextLine = gameOver
      ? '先过 A 的一队获胜。'
      : `下一局：${playerName(r.nextBanker)} 坐庄，打 <b>${rankLabel(r.nextLevel)}</b>。${r.nextLevel === 14 ? 'A 必打，要坐庄守住才算过 A。' : ''}`;
    let bottomHtml = '';
    if (r.lastTrickWinnerTeam === r.defenderTeam && e.buried.length) {
      const cards = G.sortHand(e.buried, e.ctx());
      const bp = G.pointsInCards(e.buried);
      const mult = state.options.bottomBonus
        ? ` · 抠底 ×${r.bottomMultiplier} = ${r.bottomAdded} 分`
        : '（本局关闭了抠底计分）';
      bottomHtml = `<div class="result-bottom">
        <div class="result-bottom-title">闲家赢末圈，翻开底牌（8 张）· ${bp} 分${mult}</div>
        <div class="history-cards">${cards.map((c) => cardHtml(c, { tag: 'div', locked: true })).join('')}</div>
      </div>`;
    }
    const buttons = gameOver
      ? '<button type="button" class="btn btn-ghost" data-modal-action="home">返回首页</button><button type="button" class="btn btn-primary" data-modal-action="restart-same">同规则再来一场</button>'
      : '<button type="button" class="btn btn-primary" data-modal-action="next-hand">继续下一局</button>';
    const html = `
      <div class="modal result-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="resultTitle">
        <div class="modal-kicker">第 ${r.handNumber} 局 · 本局打 ${rankLabel(r.playedLevel)} · ${trump}</div>
        <h2 id="resultTitle">${title}</h2>
        <div class="result-summary">
          <div class="big">${r.bankerHeld ? `${teamName(r.bankerTeam)}守住庄` : `${teamName(r.defenderTeam)}上台`}</div>
          <div class="sub">庄家：${playerName(r.banker)}</div>
        </div>
        <div class="result-lines">
          <div>闲家得分：<b>${r.score}</b> / 80 ${bottomLine}</div>
          <div>${moveLine}</div>
          <div>${nextLine}</div>
          <div>我方打 ${rankLabel(r.teamLevels[0])} · 对方打 ${rankLabel(r.teamLevels[1])}</div>
        </div>
        ${bottomHtml}
        <div class="modal-actions">${buttons}</div>
      </div>`;
    showModal(html, 'result', false);
  }

  // ── 流程 ────────────────────────────────────────────────────────────────
  function scheduleNext() {
    clearTimer();
    const ep = state.epoch;
    if (state.screen !== 'game' || state.modalKind) return;
    const e = state.engine;
    if (e.phase === 'bid') {
      if (!e.bid || e.bid.turn === 0) { openBidModal(); return; }
      const seat = e.bid.turn;
      state.timer = setTimeout(() => {
        state.timer = null;
        if (ep !== state.epoch || state.screen !== 'game' || state.modalKind) return;
        if (state.engine.phase !== 'bid' || state.engine.bid.turn !== seat) return;
        try {
          const event = state.engine.aiBid(seat);
          if (event.type === 'bid') sfx('click');
          else sfx('pass');
          renderAll();
          scheduleNext();
        } catch (err) {
          console.error(err);
          toast('亮主出错：' + (err && err.message ? err.message : String(err)), 5000);
        }
      }, 340);
      return;
    }
    if (e.phase === 'kitty') {
      if (e.banker === 0) { renderAll(); return; }
      state.timer = setTimeout(() => {
        state.timer = null;
        if (ep !== state.epoch || state.screen !== 'game' || state.modalKind) return;
        if (state.engine.phase !== 'kitty' || state.engine.banker === 0) return;
        try {
          state.engine.bury(state.engine.banker, state.engine.chooseBury(state.engine.banker));
          sfx('deal');
          renderAll();
          scheduleNext();
        } catch (err) {
          console.error(err);
          toast('扣底出错：' + (err && err.message ? err.message : String(err)), 5000);
        }
      }, 500);
      return;
    }
    if (e.phase === 'play') {
      if (e.turn === 0) { renderAll(); return; }
      const seat = e.turn;
      state.timer = setTimeout(() => {
        state.timer = null;
        if (ep !== state.epoch || state.screen !== 'game' || state.modalKind) return;
        if (state.engine.phase !== 'play' || state.engine.turn !== seat) return;
        try {
          const ids = state.engine.chooseAI(seat);
          if (!ids || !ids.length) throw new Error('没有可出的牌');
          const event = state.engine.play(seat, ids);
          recordHistory(seat, event);
          if (event) playMoveSfx(event.combo);
          renderAll();
          scheduleNext();
        } catch (err) {
          console.error(err);
          toast('出牌出错：' + (err && err.message ? err.message : String(err)), 5000);
        }
      }, 480);
      return;
    }
    if (e.phase === 'trickEnd') {
      state.timer = setTimeout(() => {
        state.timer = null;
        if (ep !== state.epoch || state.screen !== 'game' || state.modalKind) return;
        if (state.engine.phase !== 'trickEnd') return;
        try {
          state.engine.advanceTrick();
          renderAll();
          scheduleNext();
        } catch (err) {
          console.error(err);
          toast('收圈出错：' + (err && err.message ? err.message : String(err)), 5000);
        }
      }, 900);
      return;
    }
    if (e.phase === 'handEnded' || e.phase === 'gameOver') {
      state.timer = setTimeout(() => {
        state.timer = null;
        if (ep !== state.epoch || state.screen !== 'game' || state.modalKind) return;
        renderAll();
        openResultModal();
      }, 420);
    }
  }

  function startMatch(options) {
    clearTimer();
    closeModal();
    closeSoundPanel();
    hideToast();
    state.epoch += 1;
    state.options = { ...DEFAULT_OPTIONS, ...(options || state.options) };
    state.selected.clear();
    state.resultOpen = false;
    clearHints();
    resetHistory();
    assignPlayerNames();
    showScreen('game');
    state.engine.newMatch(state.options);
    if (sound) {
      sound.startMatchMusic();
      sfx('deal');
    }
    renderAll();
    scheduleNext();
  }

  function nextHand() {
    const e = state.engine;
    if (e.phase !== 'handEnded' || e.gameOver) return;
    clearTimer();
    closeModal();
    hideToast();
    state.epoch += 1;
    state.selected.clear();
    clearHints();
    resetHistory();
    assignPlayerNames();
    e.beginNextHand();
    renderAll();
    scheduleNext();
  }

  // ── 玩家操作 ────────────────────────────────────────────────────────────
  function onCardClick(ev) {
    const btn = ev.target.closest('.card[data-card-id]');
    if (!btn || state.modalKind) return;
    const e = state.engine;
    const id = btn.dataset.cardId;
    const canPlay = e.phase === 'play' && e.turn === 0;
    const canBury = e.phase === 'kitty' && e.banker === 0;
    if (!canPlay && !canBury) return;
    if (state.selected.has(id)) {
      state.selected.delete(id);
      sfx('deselect');
    } else {
      if (canBury && state.selected.size >= 8) {
        sfx('invalid');
        toast('最多扣 8 张');
        return;
      }
      state.selected.add(id);
      sfx('select');
    }
    renderHand();
    renderPlayerPrompt();
    renderActionBar();
  }

  function humanPlay() {
    const e = state.engine;
    if (state.modalKind || e.phase !== 'play' || e.turn !== 0) return;
    const ids = Array.from(state.selected);
    const info = e.previewPlay(0, ids);
    if (!info.valid) {
      sfx('invalid');
      toast(info.reason || '这手牌不合法');
      return;
    }
    try {
      const event = e.play(0, ids);
      recordHistory(0, event);
      state.selected.clear();
      clearHints();
      if (event) playMoveSfx(event.combo);
      renderAll();
      scheduleNext();
    } catch (err) {
      console.error(err);
      sfx('invalid');
      toast('出牌失败：' + (err && err.message ? err.message : String(err)), 4000);
    }
  }
  function humanBury() {
    const e = state.engine;
    if (state.modalKind || e.phase !== 'kitty' || e.banker !== 0) return;
    if (state.selected.size !== 8) {
      sfx('invalid');
      toast('需要正好选 8 张扣底');
      return;
    }
    try {
      e.bury(0, Array.from(state.selected));
      state.selected.clear();
      clearHints();
      sfx('deal');
      renderAll();
      scheduleNext();
    } catch (err) {
      console.error(err);
      sfx('invalid');
      toast('扣底失败：' + (err && err.message ? err.message : String(err)), 4000);
    }
  }
  function humanAutoBury() {
    const e = state.engine;
    if (state.modalKind || e.phase !== 'kitty' || e.banker !== 0) return;
    try {
      e.bury(0, e.chooseBury(0));
      state.selected.clear();
      clearHints();
      sfx('deal');
      renderAll();
      scheduleNext();
    } catch (err) {
      console.error(err);
      toast('自动扣底失败：' + (err && err.message ? err.message : String(err)), 4000);
    }
  }
  function humanHint() {
    const e = state.engine;
    if (state.modalKind || e.phase !== 'play' || e.turn !== 0) return;
    const handSig = e.hands[0].map((c) => c.id).join(',');
    const trickSig = e.currentTrick
      ? e.currentTrick.plays.map((p) => p.seat + ':' + p.cards.map((c) => c.id).join('+')).join('|')
      : 'lead';
    const sig = `${e.handNumber}|${handSig}|${trickSig}`;
    if (state.hintSig !== sig) {
      state.hintSig = sig;
      state.hintList = e.hintMoves(0);
      state.hintIndex = -1;
    }
    if (!state.hintList.length) {
      sfx('invalid');
      return;
    }
    state.hintIndex = (state.hintIndex + 1) % state.hintList.length;
    state.selected = new Set(state.hintList[state.hintIndex]);
    sfx('hint');
    renderHand();
    renderPlayerPrompt();
    renderActionBar();
  }
  function humanClear() {
    state.selected.clear();
    sfx('deselect');
    renderHand();
    renderPlayerPrompt();
    renderActionBar();
  }
  function onActionClick(ev) {
    const btn = ev.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    if (action === 'hint') humanHint();
    else if (action === 'clear') humanClear();
    else if (action === 'play') humanPlay();
    else if (action === 'bury') humanBury();
    else if (action === 'bury-auto') humanAutoBury();
  }

  // ── 弹层按钮 ────────────────────────────────────────────────────────────
  function onModalClick(ev) {
    const bidBtn = ev.target.closest('[data-bid-key]');
    if (bidBtn) {
      if (state.modalKind !== 'bid') return;
      const e = state.engine;
      try {
        e.placeBid(0, bidBtn.dataset.bidKey);
        state.selected.clear();
        sfx('click');
        closeModal();
        renderAll();
        scheduleNext();
      } catch (err) {
        console.error(err);
        sfx('invalid');
        toast('亮主失败：' + (err && err.message ? err.message : String(err)), 4000);
      }
      return;
    }
    if (ev.target.closest('[data-bid-pass]')) {
      if (state.modalKind !== 'bid') return;
      try {
        state.engine.passBid(0);
        sfx('pass');
        closeModal();
        renderAll();
        scheduleNext();
      } catch (err) {
        console.error(err);
        toast('亮主失败：' + (err && err.message ? err.message : String(err)), 4000);
      }
      return;
    }
    const actionBtn = ev.target.closest('[data-modal-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.modalAction;
    sfx('click');
    if (action === 'close') {
      closeUserModal();
      return;
    }
    if (action === 'start-setup') {
      const opts = readSetupOptions();
      closeModal();
      startMatch(opts);
      return;
    }
    if (action === 'next-hand') {
      nextHand();
      return;
    }
    if (action === 'restart-same') {
      closeModal();
      startMatch(state.options);
      return;
    }
    if (action === 'home') {
      closeModal();
      clearTimer();
      state.epoch += 1;
      state.selected.clear();
      closeSoundPanel();
      showScreen('start');
      return;
    }
  }

  // ── 事件绑定 ────────────────────────────────────────────────────────────
  ui.startBtn.addEventListener('click', () => {
    sfx('click');
    openRuleSetup();
  });
  ui.startRulesBtn.addEventListener('click', () => {
    sfx('click');
    openRules();
  });
  ui.rulesBtn.addEventListener('click', () => {
    sfx('click');
    openRules();
  });
  ui.newGameBtn.addEventListener('click', () => {
    sfx('click');
    openRuleSetup();
  });
  if (ui.historyBtn) ui.historyBtn.addEventListener('click', () => {
    sfx('click');
    openHistory();
  });
  ui.soundBtn.addEventListener('click', () => {
    sfx('click');
    toggleSoundPanel();
  });
  if (ui.musicToggle) ui.musicToggle.addEventListener('click', () => {
    if (!sound) return;
    sound.setMusicEnabled(!sound.musicEnabled);
    updateSoundUI();
    sfx('click');
  });
  if (ui.sfxToggle) ui.sfxToggle.addEventListener('click', () => {
    if (!sound) return;
    sound.setSfxEnabled(!sound.sfxEnabled);
    updateSoundUI();
    sfx('click');
  });
  ui.hand.addEventListener('click', onCardClick);
  ui.actionBar.addEventListener('click', onActionClick);
  ui.modalLayer.addEventListener('click', onModalClick);
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modalKind && state.modalClosable) {
      ev.preventDefault();
      closeUserModal();
    }
  });
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (state.screen !== 'game') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.screen === 'game' && !state.modalKind) renderAll();
    }, 80);
  });

  updateSoundUI();
})();
