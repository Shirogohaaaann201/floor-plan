'use strict';
/**
 * dx_difficulty.js
 * マドリビルダー DX — 難易度3段階（Easy / Normal / Hard）・エディション判定・着工後撤退ペナルティ管理
 * - EDITION_MODE = 'full' | 'trial' で体験版／完全版の出し分けを一元管理
 * - 新規開始時の難易度選択モーダル、ホーム画面の難易度バッジ、着工後「諦める」確認モーダルを提供
 */
(function (global) {
  function detectEditionMode() {
    if (global.MADORI_EDITION_MODE === 'trial' || global.MADORI_EDITION_MODE === 'full') {
      return global.MADORI_EDITION_MODE;
    }
    try {
      const q = new URLSearchParams(window.location.search).get('edition');
      if (q === 'trial' || q === 'full') return q;
    } catch (e) {}
    return 'full';
  }

  let editionMode = detectEditionMode();
  let deps = null;
  let modalsReady = false;
  let selectState = { slotNo: 1, selected: 'normal', onConfirm: null, onCancel: null };
  let giveupCallback = null;

  const PROFILES = {
    easy: {
      id: 'easy',
      label: 'Easy',
      jpLabel: 'ライト',
      icon: '🌱',
      color: '#047857',
      bg: '#d1fae5',
      border: '#10b981',
      tagline: 'まず楽しく建築と経営を体験！',
      bullets: [
        '敷き詰め目標 75%（庭算入上限 45%）',
        '逆風市況（資材高騰・冷え込み）なし',
        '事務所固定費・維持費 0.85倍／固定資産税 5%',
        'コンペ目標 -4点 ／ Rank3条件を短縮',
        '撤退ペナルティ軽め（諸経費50%返金）'
      ],
      coverageTargetPct: 75,
      gardenCapRatio: 0.45,
      compScoreOffset: -4,
      rank3PromoRule: 'easy', // 一般4大会のうち任意2大会で銀以上（うち1金）
      allowNegativeMarkets: false,
      negativeMarketBoost: 0,
      choiceEventChance: 0.36,
      typhoonDmgMult: 0.7,
      monthlyCostMult: 0.85,
      bailoutMult: 1.0,
      giveupExpenseKeepRatio: 0.5,
      giveupRenoFeeRate: 0.05,
      giveupNewFeeRate: 0.0,
      spotLowSatMult: 1.0,
      hasTrueEnding: false,
      trialAllowed: true
    },
    normal: {
      id: 'normal',
      label: 'Normal',
      jpLabel: '標準',
      icon: '🏠',
      color: '#0369a1',
      bg: '#e0f2fe',
      border: '#38bdf8',
      tagline: '本来の手応えを楽しむ本編標準',
      bullets: [
        '敷き詰め目標 80%（庭算入上限 35%）',
        'すべての市況・イベントが発生',
        '事務所固定費・維持費 1.0倍／固定資産税 8%',
        '標準コンペ基準・4大大会制覇で表エンド',
        '着工後撤退：諸経費没収（リフォーム+15%）'
      ],
      coverageTargetPct: 80,
      gardenCapRatio: 0.35,
      compScoreOffset: 0,
      rank3PromoRule: 'normal',
      allowNegativeMarkets: true,
      negativeMarketBoost: 0,
      choiceEventChance: 0.42,
      typhoonDmgMult: 1.0,
      monthlyCostMult: 1.0,
      bailoutMult: 1.0,
      giveupExpenseKeepRatio: 0.0,
      giveupRenoFeeRate: 0.15,
      giveupNewFeeRate: 0.0,
      spotLowSatMult: 1.0,
      hasTrueEnding: false,
      trialAllowed: false
    },
    hard: {
      id: 'hard',
      label: 'Hard',
      jpLabel: 'プロ',
      icon: '🔥',
      color: '#be123c',
      bg: '#ffe4e6',
      border: '#fb7185',
      tagline: '厳格な経営と真エンドに挑む上級枠',
      bullets: [
        '敷き詰め目標 80%（庭算入上限 35%）',
        '逆風市況・対処型イベント発生率UP',
        '事務所固定費・維持費 1.2倍／固定資産税 10%',
        '商工会応援金 半額 ／ コンペ目標 +2点',
        '撤退：諸経費没収＋違約金（新築5%/リノベ30%）',
        '★ 真エンディング条件（4冠＋無借金＋設計賞）解禁'
      ],
      coverageTargetPct: 80,
      gardenCapRatio: 0.35,
      compScoreOffset: 2,
      rank3PromoRule: 'normal',
      allowNegativeMarkets: true,
      negativeMarketBoost: 0.15,
      choiceEventChance: 0.56,
      typhoonDmgMult: 1.45,
      monthlyCostMult: 1.2,
      bailoutMult: 0.5,
      giveupExpenseKeepRatio: 0.0,
      giveupRenoFeeRate: 0.30,
      giveupNewFeeRate: 0.05,
      spotLowSatMult: 0.8,
      hasTrueEnding: true,
      trialAllowed: false
    }
  };

  function getEditionMode() {
    return editionMode;
  }

  function setEditionMode(mode) {
    if (mode === 'trial' || mode === 'full') editionMode = mode;
    return editionMode;
  }

  function isTrialEdition() {
    return editionMode === 'trial';
  }

  function gsRef(gs) {
    if (gs) return gs;
    if (deps && typeof deps.getGameState === 'function') return deps.getGameState();
    return global.GameState || null;
  }

  function getDifficultyId(gs) {
    const state = gsRef(gs);
    const d = state && state.difficulty;
    if (d === 'easy' || d === 'hard') return d;
    return 'normal';
  }

  function getProfile(gs) {
    return PROFILES[getDifficultyId(gs)] || PROFILES.normal;
  }

  function getProfileById(id) {
    return PROFILES[id] || PROFILES.normal;
  }

  function getCoverageTargetPct(gs) {
    return getProfile(gs).coverageTargetPct;
  }

  function getGardenCapRatio(gs) {
    return getProfile(gs).gardenCapRatio;
  }

  function getMonthlyCostMult(gs) {
    return getProfile(gs).monthlyCostMult;
  }

  function getCompScoreOffset(gs) {
    return getProfile(gs).compScoreOffset;
  }

  function getBailoutMult(gs) {
    return getProfile(gs).bailoutMult;
  }

  function isRank3Shortened(gs) {
    return getProfile(gs).rank3PromoRule === 'easy';
  }

  const TRIAL_LOCKED_PIECE_IDS = new Set([
    'room-23',   // 洋室(中6) 220万
    'room-wa2',  // 和室(中6) 240万
    'bath-wide', // 大型浴室(4) 260万
    'ldk-23',    // 大型LDK(6) 300万
    'ldk-33'     // 特大LDK(9) 350万
  ]);

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .split('&').join('&amp;')
      .split('<').join('&lt;')
      .split('>').join('&gt;')
      .split('"').join('&quot;')
      .split("'").join('&#39;');
  }

  function getStoreUrl() {
    return (typeof global.MADORI_STORE_URL === 'string' && global.MADORI_STORE_URL.trim())
      ? global.MADORI_STORE_URL.trim()
      : '';
  }

  function isTrialLockedPiece(pieceOrId) {
    if (!isTrialEdition()) return false;
    if (typeof pieceOrId === 'string') return TRIAL_LOCKED_PIECE_IDS.has(pieceOrId);
    if (!pieceOrId || typeof pieceOrId !== 'object') return false;
    return TRIAL_LOCKED_PIECE_IDS.has(pieceOrId.id) || (Number(pieceOrId.unlockCost) || 0) >= 220;
  }

  function isTrialLockedRank(targetLv) {
    return isTrialEdition() && targetLv >= 3; // Rank 4-5 locked in trial
  }

  function isTrialLockedCompTier(tier) {
    return isTrialEdition() && (tier === 'advanced' || tier === 'major');
  }

  function calcGiveupPenalty(gs, ctx = {}) {
    const prof = getProfile(gs);
    const isReno = Boolean(ctx.isRenovation || ctx.isSpotContract);
    const piecePaid = Math.max(0, Number(ctx.piecePaidCost) || 0);
    const reroll = Math.max(0, Number(ctx.rerollCost) || 0);
    const wallRem = Math.max(0, Number(ctx.wallRemoveCost) || 0);
    const encroach = Math.max(0, Number(ctx.encroachCost) || 0);
    const demolish = Math.max(0, Number(ctx.demolishCost) || 0);
    const contractBase = Math.max(0, Number(ctx.contractBase) || 0);

    const otherExpenses = Math.round((reroll + wallRem + encroach) * 10) / 10;
    const lostOther = Math.round(otherExpenses * (1 - prof.giveupExpenseKeepRatio) * 10) / 10;
    const lostDemolish = isReno ? demolish : Math.round(demolish * (1 - prof.giveupExpenseKeepRatio) * 10) / 10;
    const expenseLoss = Math.round((lostOther + lostDemolish) * 10) / 10;
    const keepExpenseRefund = Math.round((otherExpenses + demolish - expenseLoss) * 10) / 10;

    let contractFee = 0;
    if (isReno) {
      contractFee = Math.round(contractBase * prof.giveupRenoFeeRate * 10) / 10;
    } else if (prof.giveupNewFeeRate > 0) {
      const basis = Math.max(piecePaid, Number(ctx.baseLotCells || 16) * 2.0);
      contractFee = Math.round(basis * prof.giveupNewFeeRate * 10) / 10;
    }

    const totalLoss = Math.round((expenseLoss + contractFee) * 10) / 10;
    return {
      difficulty: prof.id,
      diffLabel: prof.label,
      isReno,
      pieceRefund: Math.round(piecePaid * 10) / 10,
      otherExpenses,
      demolish,
      expenseLoss,
      keepExpenseRefund,
      contractFee,
      totalLoss
    };
  }

  function renderDiffBadgeHtml(gs) {
    const p = getProfile(gs);
    return `<span class="home-diff-pill" style="background:${p.bg}; color:${p.color}; border:1px solid ${p.border};" title="難易度: ${p.label}（${p.jpLabel}）">${p.icon} ${p.label}</span>`;
  }

  function playTap() {
    if (deps && typeof deps.initAudio === 'function') deps.initAudio();
    if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
  }

  function ensureModals() {
    if (modalsReady) return;
    modalsReady = true;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <!-- 難易度選択モーダル -->
      <div id="difficulty-select-modal" class="title-modal-overlay" style="display:none; z-index:320;">
        <div class="save-modal-card diff-modal-card" role="dialog" aria-modal="true" aria-labelledby="diff-modal-title">
          <button id="btn-close-diff-modal" type="button" class="title-continue-close" aria-label="閉じる">
            <i class="ph-bold ph-x"></i>
          </button>
          <div id="diff-modal-title" class="title-continue-heading" style="margin-bottom:4px;">
            <i class="ph-fill ph-sliders-horizontal" style="color:#0284c7;"></i>
            <span>難易度を選んでください</span>
          </div>
          <div id="diff-modal-sub" class="save-panel-desc" style="margin-bottom:10px;"></div>
          <div id="diff-cards-list" class="diff-cards-list"></div>
          <div class="save-confirm-actions" style="margin-top:10px;">
            <button id="btn-diff-cancel" type="button" class="title-btn title-btn--cream" style="flex:0.85; padding:10px;">もどる</button>
            <button id="btn-diff-start" type="button" class="title-btn title-btn--primary" style="flex:1.5; padding:10px;">
              <span class="title-btn-main"><i class="ph-fill ph-play"></i> この難易度で始める</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 着工後・諦める確認モーダル -->
      <div id="giveup-confirm-modal" class="title-modal-overlay" style="display:none; z-index:335;">
        <div class="save-modal-card" style="max-width:356px;" role="dialog" aria-modal="true">
          <div class="title-continue-heading" style="margin-bottom:8px;">
            <i class="ph-bold ph-warning-circle" style="color:#be123c; font-size:19px;"></i>
            <span>この案件を諦めますか？</span>
          </div>
          <div id="giveup-confirm-body" class="save-confirm-body"></div>
          <div class="save-confirm-actions">
            <button id="btn-giveup-cancel" type="button" class="btn btn-slate" style="flex:1; padding:10px;">引き渡す画面に戻る</button>
            <button id="btn-giveup-execute" type="button" class="btn btn-primary" style="flex:1.15; padding:10px; background:linear-gradient(135deg,#f43f5e,#e11d48); border-color:#881337; color:#fff;">諦めて撤退する</button>
          </div>
        </div>
      </div>

      <!-- 完全版案内モーダル（体験版モード時） -->
      <div id="trial-upsell-modal" class="title-modal-overlay" style="display:none; z-index:345;">
        <div class="save-modal-card" style="max-width:350px; text-align:center;" role="dialog" aria-modal="true">
          <div style="font-size:32px; margin-bottom:4px;">👑</div>
          <div class="title-continue-heading" style="justify-content:center; padding-right:0; margin-bottom:8px;">
            <span>完全版で開放される要素です</span>
          </div>
          <div id="trial-upsell-body" class="save-panel-desc" style="text-align:left; background:#fffbeb; border:1.5px solid #f59e0b; border-radius:10px; padding:10px 12px; margin-bottom:12px;"></div>
          <button id="btn-trial-upsell-store" type="button" class="title-btn title-btn--primary" style="width:100%; padding:10px; margin-bottom:8px; display:none;">
            <span class="title-btn-main"><i class="ph-bold ph-shopping-bag"></i> 完全版をチェックする</span>
          </button>
          <button id="btn-trial-upsell-close" type="button" class="title-btn title-btn--cream" style="width:100%; padding:10px;">
            <span class="title-btn-main">とじる</span>
          </button>
        </div>
      </div>

      <!-- 体験版クリア記念モーダル（Rank 3 到達時） -->
      <div id="trial-clear-modal" class="title-modal-overlay" style="display:none; z-index:346;">
        <div class="save-modal-card" style="max-width:366px; text-align:center;" role="dialog" aria-modal="true" aria-labelledby="trial-clear-title">
          <div style="font-size:34px; margin-bottom:2px;">🎉</div>
          <div id="trial-clear-title" class="title-continue-heading" style="justify-content:center; padding-right:0; margin-bottom:2px;">
            <span>体験版クリア！</span>
          </div>
          <div style="font-size:12px; font-weight:800; color:#047857; margin-bottom:10px;">
            Rank 3「駅前オフィス」到達おめでとうございます！
          </div>
          <div id="trial-clear-stats" style="text-align:left; background:#f0fdf4; border:1.5px solid #34d399; border-radius:10px; padding:9px 12px; margin-bottom:9px; font-size:11.5px; line-height:1.65; color:#0f172a;"></div>
          <div style="text-align:left; background:#fffbeb; border:1.5px solid #f59e0b; border-radius:10px; padding:9px 12px; margin-bottom:11px; font-size:11px; line-height:1.55; color:#1e293b;">
            <div style="font-weight:900; color:#b45309; margin-bottom:4px;">👑 完全版で開放される要素</div>
            ・<strong>Normal / Hard 難易度</strong>（Hard真エンディング対応）<br>
            ・<strong>Rank 4〜5 オフィス移転</strong>＆<strong>上級・4大大会</strong><br>
            ・<strong>上位大型ピース5種</strong>（洋室中6 / 和室中6 / 大型浴室4 / 大型LDK6 / 特大LDK9）<br>
            ・<strong>フリーモード</strong>（自由設計・設計図20件保存）
          </div>
          <button id="btn-trial-clear-export" type="button" class="title-btn title-btn--primary" style="width:100%; padding:10px; margin-bottom:7px; background:linear-gradient(135deg,#10b981,#059669); border-color:#065f46; color:#fff;">
            <span class="title-btn-main"><i class="ph-bold ph-floppy-disk"></i> セーブデータを書き出す（完全版へ引き継ぎ）</span>
          </button>
          <button id="btn-trial-clear-store" type="button" class="title-btn title-btn--primary" style="width:100%; padding:10px; margin-bottom:7px; display:none;">
            <span class="title-btn-main"><i class="ph-bold ph-shopping-bag"></i> 完全版をチェックする</span>
          </button>
          <button id="btn-trial-clear-continue" type="button" class="title-btn title-btn--cream" style="width:100%; padding:9px;">
            <span class="title-btn-main" style="font-size:12px;">このまま体験版で遊び続ける（Rank 3上限）</span>
          </button>
        </div>
      </div>
    `;
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

    document.getElementById('btn-close-diff-modal')?.addEventListener('click', () => { playTap(); cancelSelectModal(); });
    document.getElementById('btn-diff-cancel')?.addEventListener('click', () => { playTap(); cancelSelectModal(); });
    document.getElementById('difficulty-select-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'difficulty-select-modal') { playTap(); cancelSelectModal(); }
    });
    document.getElementById('btn-diff-start')?.addEventListener('click', () => {
      playTap();
      const chosen = selectState.selected;
      const cb = selectState.onConfirm;
      closeSelectModal();
      if (typeof cb === 'function') cb(chosen);
    });

    document.getElementById('btn-giveup-cancel')?.addEventListener('click', () => { playTap(); closeGiveupModal(); });
    document.getElementById('giveup-confirm-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'giveup-confirm-modal') { playTap(); closeGiveupModal(); }
    });
    document.getElementById('btn-giveup-execute')?.addEventListener('click', () => {
      playTap();
      const cb = giveupCallback;
      closeGiveupModal();
      if (typeof cb === 'function') cb();
    });

    document.getElementById('btn-trial-upsell-store')?.addEventListener('click', () => {
      playTap();
      const url = getStoreUrl();
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });
    document.getElementById('btn-trial-upsell-close')?.addEventListener('click', () => { playTap(); closeTrialUpsell(); });
    document.getElementById('trial-upsell-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'trial-upsell-modal') { playTap(); closeTrialUpsell(); }
    });

    document.getElementById('btn-trial-clear-export')?.addEventListener('click', () => {
      playTap();
      closeTrialClearModal();
      if (global.DXSave && typeof global.DXSave.openTransferModal === 'function') {
        const slotNo = (typeof global.DXSave.getActiveSlot === 'function') ? global.DXSave.getActiveSlot() : 1;
        global.DXSave.openTransferModal({ mode: 'export', target: slotNo });
      }
    });
    document.getElementById('btn-trial-clear-store')?.addEventListener('click', () => {
      playTap();
      const url = getStoreUrl();
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });
    document.getElementById('btn-trial-clear-continue')?.addEventListener('click', () => {
      playTap();
      closeTrialClearModal();
    });
    document.getElementById('trial-clear-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'trial-clear-modal') { playTap(); closeTrialClearModal(); }
    });
  }

  function openTrialUpsell(featureText) {
    ensureModals();
    const body = document.getElementById('trial-upsell-body');
    if (body) {
      body.innerHTML = `
        <strong>${escapeHtml(featureText || 'このモード・コンテンツ')}</strong>は、マドリビルダー DX <strong>完全版</strong>でお楽しみいただけます。<br><br>
        ・<strong>Normal / Hard 難易度</strong>（真エンディング対応）<br>
        ・<strong>Rank 4〜5 オフィス移転</strong>＆<strong>上級・4大大会</strong><br>
        ・<strong>上位大型ピース5種</strong>（洋室中6・和室中6・大型浴室4・大型LDK6・特大LDK9）<br>
        ・<strong>フリーモード（自由設計）</strong>＆設計図保存<br><br>
        ※ 体験版のセーブデータ・図鑑は「データ管理」のJSONファイルまたは引き継ぎコードで完全版へそのまま引き継げます。
      `;
    }
    const storeBtn = document.getElementById('btn-trial-upsell-store');
    if (storeBtn) storeBtn.style.display = getStoreUrl() ? 'flex' : 'none';
    const modal = document.getElementById('trial-upsell-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeTrialUpsell() {
    const modal = document.getElementById('trial-upsell-modal');
    if (modal) modal.style.display = 'none';
  }

  function openTrialClearModal() {
    ensureModals();
    const gs = gsRef();
    const statsEl = document.getElementById('trial-clear-stats');
    if (statsEl) {
      const coName = escapeHtml((gs && gs.companyName) || '焼飯不動産');
      const monthRaw = (gs && gs.month) || 1;
      const monthText = (deps && typeof deps.formatCalendarMonth === 'function')
        ? deps.formatCalendarMonth(monthRaw)
        : `${monthRaw}ヶ月目`;
      const clearedCnt = (gs && gs.stats && Number(gs.stats.lifetimeClearedMissions)) || 0;
      const comboFound = (deps && typeof deps.getComboFound === 'function') ? deps.getComboFound() : 0;
      const comboTotal = (deps && typeof deps.getComboTotal === 'function') ? deps.getComboTotal() : 46;
      const furnFound = (deps && typeof deps.getFurnitureFound === 'function') ? deps.getFurnitureFound() : 0;
      const furnTotal = (deps && typeof deps.getFurnitureTotal === 'function') ? deps.getFurnitureTotal() : 78;
      statsEl.innerHTML = `
        <div>🏢 社名：<strong>${coName}</strong></div>
        <div>📅 到達年月：<strong>${escapeHtml(monthText)}</strong> ／ 累計施工：<strong>${clearedCnt}件</strong></div>
        <div>📖 コンボ図鑑：<strong>${comboFound}/${comboTotal}種</strong> ／ 家具図鑑：<strong>${furnFound}/${furnTotal}種</strong></div>
      `;
    }
    const storeBtn = document.getElementById('btn-trial-clear-store');
    if (storeBtn) storeBtn.style.display = getStoreUrl() ? 'flex' : 'none';
    const modal = document.getElementById('trial-clear-modal');
    if (modal) modal.style.display = 'flex';
    if (deps && typeof deps.initAudio === 'function') deps.initAudio();
    if (deps && typeof deps.playSound === 'function') deps.playSound('fanfare');
  }

  function closeTrialClearModal() {
    const modal = document.getElementById('trial-clear-modal');
    if (modal) modal.style.display = 'none';
  }

  function renderDifficultyCards() {
    const listEl = document.getElementById('diff-cards-list');
    if (!listEl) return;
    const trial = isTrialEdition();

    listEl.innerHTML = ['easy', 'normal', 'hard'].map(id => {
      const p = PROFILES[id];
      const locked = trial && !p.trialAllowed;
      const selected = selectState.selected === id;
      return `
        <div class="diff-card ${selected ? 'is-selected' : ''} ${locked ? 'is-locked' : ''}" data-diff-id="${id}" style="--diff-accent:${p.border}; --diff-bg:${p.bg}; --diff-col:${p.color};" role="button" tabindex="0">
          <div class="diff-card-head">
            <div class="diff-card-title">
              <span class="diff-card-icon">${p.icon}</span>
              <strong>${p.label}</strong>
              <span class="diff-card-jp">（${p.jpLabel}）</span>
              ${id === 'normal' && !trial ? '<span class="diff-rec-pill">おすすめ</span>' : ''}
              ${locked ? '<span class="diff-lock-pill">🔒 完全版</span>' : ''}
            </div>
            <span class="diff-radio-dot">${selected ? '●' : '○'}</span>
          </div>
          <div class="diff-card-tagline">${p.tagline}</div>
          <ul class="diff-card-bullets">
            ${p.bullets.map(b => `<li>${b}</li>`).join('')}
          </ul>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.diff-card').forEach(card => {
      const id = card.getAttribute('data-diff-id');
      const choose = () => {
        playTap();
        const p = PROFILES[id];
        if (trial && p && !p.trialAllowed) {
          openTrialUpsell(`難易度「${p.label}（${p.jpLabel}）」`);
          return;
        }
        selectState.selected = id;
        renderDifficultyCards();
      };
      card.addEventListener('click', choose);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); }
      });
    });
  }

  function openSelectModal({ slotNo = 1, initialDiff = null, onConfirm, onCancel } = {}) {
    ensureModals();
    const trial = isTrialEdition();
    const fallback = trial ? 'easy' : 'normal';
    const picked = (initialDiff && PROFILES[initialDiff] && (!trial || PROFILES[initialDiff].trialAllowed))
      ? initialDiff
      : fallback;
    selectState = { slotNo, selected: picked, onConfirm, onCancel };
    const sub = document.getElementById('diff-modal-sub');
    if (sub) {
      sub.textContent = trial
        ? `スロット${slotNo}で新規開始します（無料体験版は Easy のみプレイ可能）。`
        : `スロット${slotNo}で新規開始します。※ 開始後の難易度変更はできません。`;
    }
    renderDifficultyCards();
    const modal = document.getElementById('difficulty-select-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeSelectModal() {
    const modal = document.getElementById('difficulty-select-modal');
    if (modal) modal.style.display = 'none';
  }

  function cancelSelectModal() {
    const cb = selectState.onCancel;
    closeSelectModal();
    if (typeof cb === 'function') cb();
  }

  function confirmGiveup(gs, ctx, onExecute) {
    ensureModals();
    const pen = calcGiveupPenalty(gs, ctx);
    const bodyEl = document.getElementById('giveup-confirm-body');
    if (bodyEl) {
      const lines = [];
      lines.push(`<div>建築ピース本体費 <strong style="color:#047857;">+${pen.pieceRefund.toFixed(1)}万 返金</strong></div>`);
      if (pen.otherExpenses + pen.demolish > 0) {
        lines.push(`<div>諸経費・解体費 <strong style="color:#be123c;">-${pen.expenseLoss.toFixed(1)}万 没収</strong>${pen.keepExpenseRefund > 0 ? ` <span style="color:#047857;">(返金+${pen.keepExpenseRefund.toFixed(1)}万)</span>` : ''}</div>`);
      }
      if (pen.contractFee > 0) {
        lines.push(`<div>契約破棄違約金 <strong style="color:#be123c;">-${pen.contractFee.toFixed(1)}万</strong>${pen.isReno ? '（リフォーム案件）' : ''}</div>`);
      }
      const totalColor = pen.totalLoss > 0 ? '#be123c' : '#047857';
      bodyEl.innerHTML = `
        <div class="save-warn-box" style="background:#fffbeb; border-color:#f59e0b; color:#1e293b;">
          <div style="font-size:11px; font-weight:800; color:#475569; margin-bottom:5px;">難易度 ${pen.diffLabel}｜着工後撤退の精算</div>
          ${lines.join('')}
          <div style="border-top:1px dashed #d97706; margin-top:7px; padding-top:6px; display:flex; justify-content:space-between; font-size:13px;">
            <strong>最終差し引き</strong>
            <strong style="color:${totalColor};">${pen.totalLoss > 0 ? `-${pen.totalLoss.toFixed(1)}万` : '0.0万'}</strong>
          </div>
        </div>
        <div style="font-size:11px; color:#64748b; margin-top:8px;">1ヶ月経過して事務所へ戻ります（案件は更新されます）。</div>
      `;
    }
    giveupCallback = () => {
      if (typeof onExecute === 'function') onExecute(pen);
    };
    const modal = document.getElementById('giveup-confirm-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeGiveupModal() {
    giveupCallback = null;
    const modal = document.getElementById('giveup-confirm-modal');
    if (modal) modal.style.display = 'none';
  }

  function init(config) {
    deps = config || {};
    ensureModals();
  }

  global.DXDifficulty = {
    PROFILES,
    init,
    getEditionMode,
    setEditionMode,
    isTrialEdition,
    getDifficultyId,
    getProfile,
    getProfileById,
    getCoverageTargetPct,
    getGardenCapRatio,
    getMonthlyCostMult,
    getCompScoreOffset,
    getBailoutMult,
    isRank3Shortened,
    isTrialLockedRank,
    isTrialLockedCompTier,
    isTrialLockedPiece,
    getStoreUrl,
    calcGiveupPenalty,
    renderDiffBadgeHtml,
    openSelectModal,
    closeSelectModal,
    confirmGiveup,
    openTrialUpsell,
    closeTrialUpsell,
    openTrialClearModal,
    closeTrialClearModal
  };
})(window);
