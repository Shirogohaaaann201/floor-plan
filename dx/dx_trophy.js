'use strict';
/**
 * dx_trophy.js
 * マドリビルダー DX — 共通トロフィー棚・Hard真エンディング4本柱管理モジュール
 * - 全スロット共通メタデータ（DXSave.getTrophies / setTrophy）へ実績を保存
 * - フリーモード（window._inFreeMode）中はトロフィー判定を完全スキップ
 */
(function (global) {
  let deps = null;
  let modalReady = false;

  const TROPHY_DEFS = [
    { id: 'clear_easy',     icon: '🥉', group: 'difficulty', name: 'ライト制覇',         desc: 'Easyで Rank 3（駅前オフィス）に到達する' },
    { id: 'clear_normal',   icon: '🥈', group: 'difficulty', name: '建築会社クリア',     desc: 'Normalで Rank 5 ＆ 4大大会 全4冠を達成する' },
    { id: 'clear_hard_true',icon: '🥇', group: 'difficulty', name: '真・建築王',         desc: 'Hardで真エンディング4条件をすべて達成する' },
    { id: 'combo_half',     icon: '📘', group: 'collection', name: '間取り研究家',       desc: 'コンボ図鑑を50%以上発見する' },
    { id: 'combo_all',      icon: '📗', group: 'collection', name: '間取りの達人',       desc: 'コンボ図鑑を全種コンプリートする' },
    { id: 'furn_half',      icon: '🪑', group: 'collection', name: 'インテリア愛好家',   desc: '家具図鑑を50%以上発見する' },
    { id: 'furn_all',       icon: '👑', group: 'collection', name: 'インテリア王',       desc: '家具図鑑を全種コンプリートする' },
    { id: 'first_major',    icon: '🌟', group: 'challenge',  name: 'メジャー制覇',       desc: '4大大会のいずれかで金賞を獲得する' },
    { id: 'award_triple',   icon: '🏆', group: 'challenge',  name: 'アワード三冠王',     desc: '1つのセーブで年末アワード3部門をすべて受賞する' },
    { id: 'speed_clear',    icon: '⚡', group: 'challenge',  name: 'スピード出世',       desc: 'Normal以上で30ヶ月（2年6ヶ月）以内にRank 5到達' }
  ];

  function gsRef(gs) {
    if (gs) return gs;
    if (deps && typeof deps.getGameState === 'function') return deps.getGameState();
    return global.GameState || null;
  }

  function getTrophiesMap() {
    if (global.DXSave && typeof global.DXSave.getTrophies === 'function') {
      return global.DXSave.getTrophies();
    }
    return {};
  }

  function getMajorGoldCount(gs) {
    if (!global.DXCompetition || !Array.isArray(global.DXCompetition.COMPETITIONS)) return 0;
    const state = gsRef(gs);
    if (!state) return 0;
    const majors = global.DXCompetition.COMPETITIONS.filter(c => c.tier === 'major');
    let g = 0;
    majors.forEach(c => {
      if (global.DXCompetition.getBestRank && global.DXCompetition.getBestRank(c.id, state) === 'gold') g++;
    });
    return g;
  }

  function hasDesignAward(gs) {
    const state = gsRef(gs);
    const hist = (state && state.events && Array.isArray(state.events.awardHistory))
      ? state.events.awardHistory
      : [];
    return hist.some(h => h && Array.isArray(h.categories) && h.categories.includes('design'));
  }

  function getAwardedCategories(gs) {
    const state = gsRef(gs);
    const hist = (state && state.events && Array.isArray(state.events.awardHistory))
      ? state.events.awardHistory
      : [];
    const set = new Set();
    hist.forEach(h => {
      if (h && Array.isArray(h.categories)) h.categories.forEach(c => set.add(c));
    });
    return set;
  }

  function evaluateHardTrueEnding(gs) {
    const state = gsRef(gs);
    const isHard = Boolean(state && state.difficulty === 'hard');
    const offLv = (state && state.company && typeof state.company.officeLevel === 'number') ? state.company.officeLevel : 0;
    const hqBuilt = offLv >= 4;
    const majors = (global.DXCompetition && Array.isArray(global.DXCompetition.COMPETITIONS))
      ? global.DXCompetition.COMPETITIONS.filter(c => c.tier === 'major')
      : [];
    const majorTotal = majors.length || 4;
    const majorGolds = getMajorGoldCount(state);
    const majorsDone = majorGolds >= majorTotal;
    const bankDebt = (state && state.company && Number(state.company.debt)) || 0;
    const emergDebt = (state && state.company && Number(state.company.emergencyDebt)) || 0;
    const totalDebt = Math.round((bankDebt + emergDebt) * 10) / 10;
    const debtFree = totalDebt <= 0;
    const designWon = hasDesignAward(state);

    const pillars = [
      { id: 'hq', label: '① Rank 5 本社自社ビル建設', met: hqBuilt, text: hqBuilt ? '達成済' : `現在 Rank ${offLv + 1}/5` },
      { id: 'majors', label: `② 4大大会 全${majorTotal}冠（金賞制覇）`, met: majorsDone, text: majorsDone ? '達成済' : `金賞 ${majorGolds}/${majorTotal}` },
      { id: 'debt', label: '③ 無借金経営（銀行・街金 0円）', met: debtFree, text: debtFree ? '達成済' : `残債 ${totalDebt.toFixed(1)}万` },
      { id: 'design', label: '④ 年間最優秀設計賞 受賞（1回以上）', met: designWon, text: designWon ? '達成済' : '未受賞' }
    ];
    const doneCount = pillars.filter(p => p.met).length;
    return {
      isHard,
      allMet: pillars.every(p => p.met),
      doneCount,
      total: pillars.length,
      pillars
    };
  }

  function showUnlockToast(defs) {
    if (!Array.isArray(defs) || defs.length === 0) return;
    if (deps && typeof deps.showFloatingText === 'function') {
      const names = defs.map(d => `${d.icon}${d.name}`).join('・');
      deps.showFloatingText(`🏆 トロフィー獲得！ ${names}`, '#d97706');
    }
  }

  function checkAndUnlock(gs, opts = {}) {
    if (global._inFreeMode) return { newlyUnlocked: [], triggeredTrueEnding: false };
    const state = gsRef(gs);
    if (!state || !global.DXSave || typeof global.DXSave.setTrophy !== 'function') {
      return { newlyUnlocked: [], triggeredTrueEnding: false };
    }
    const diff = state.difficulty || 'normal';
    const offLv = (state.company && typeof state.company.officeLevel === 'number') ? state.company.officeLevel : 0;
    const majorGolds = getMajorGoldCount(state);
    const hardEval = evaluateHardTrueEnding(state);
    const awardCats = getAwardedCategories(state);

    const cFound = (deps && typeof deps.getComboFound === 'function') ? deps.getComboFound() : 0;
    const cTotal = (deps && typeof deps.getComboTotal === 'function') ? deps.getComboTotal() : 46;
    const fFound = (deps && typeof deps.getFurnitureFound === 'function') ? deps.getFurnitureFound() : 0;
    const fTotal = (deps && typeof deps.getFurnitureTotal === 'function') ? deps.getFurnitureTotal() : 78;

    const unlock = (id) => global.DXSave.setTrophy(id, {
      unlockedAt: Date.now(),
      month: state.month || 1,
      companyName: state.companyName || '焼飯不動産',
      difficulty: diff
    });

    const checks = {
      clear_easy: diff === 'easy' && (offLv >= 2 || Boolean(state.hasCleared)),
      clear_normal: diff === 'normal' && Boolean(state.hasCleared),
      clear_hard_true: diff === 'hard' && hardEval.allMet,
      combo_half: cTotal > 0 && cFound >= Math.ceil(cTotal * 0.5),
      combo_all: cTotal > 0 && cFound >= cTotal,
      furn_half: fTotal > 0 && fFound >= Math.ceil(fTotal * 0.5),
      furn_all: fTotal > 0 && fFound >= fTotal,
      first_major: majorGolds >= 1,
      award_triple: awardCats.has('design') && awardCats.has('funny') && awardCats.has('profit'),
      speed_clear: (diff === 'normal' || diff === 'hard') && offLv >= 4 && (Number(state.month) || 999) <= 30
    };

    const newlyUnlocked = [];
    TROPHY_DEFS.forEach(def => {
      if (checks[def.id] && unlock(def.id)) newlyUnlocked.push(def);
    });

    let triggeredTrueEnding = false;
    if (diff === 'hard' && hardEval.allMet && !state.hasTrueCleared) {
      state.hasTrueCleared = true;
      state.trueClearedMonth = state.month || 1;
      if (!state.hasCleared) {
        state.hasCleared = true;
        state.clearedMonth = state.month || 1;
      }
      if (deps && typeof deps.captureClearedSnapshot === 'function') {
        state.clearedSnapshot = deps.captureClearedSnapshot();
      }
      if (deps && typeof deps.saveGame === 'function') deps.saveGame();
      triggeredTrueEnding = true;
      if (!opts.suppressEndingModal && deps && typeof deps.openEndingModal === 'function') {
        setTimeout(() => deps.openEndingModal(true), 300);
      }
    }

    if (newlyUnlocked.length > 0 && !opts.silent) {
      showUnlockToast(newlyUnlocked);
    }
    return { newlyUnlocked, triggeredTrueEnding };
  }

  function renderHardGoalBoxHtml(gs) {
    const ev = evaluateHardTrueEnding(gs);
    return `
      <div class="trophy-hard-box ${ev.allMet ? 'is-complete' : ''}">
        <div class="trophy-hard-title">
          <span>🔥 Hard 真エンディング条件</span>
          <strong>${ev.doneCount} / ${ev.total}</strong>
        </div>
        <div class="trophy-hard-list">
          ${ev.pillars.map(p => `
            <div class="trophy-hard-row ${p.met ? 'is-met' : ''}">
              <span>${p.met ? '✅' : '⬜'} ${p.label}</span>
              <strong>${p.text}</strong>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function getProgressCounts() {
    const map = getTrophiesMap();
    const got = TROPHY_DEFS.filter(d => Boolean(map[d.id])).length;
    return { got, total: TROPHY_DEFS.length };
  }

  function playTap() {
    if (deps && typeof deps.initAudio === 'function') deps.initAudio();
    if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
  }

  function ensureModal() {
    if (modalReady) return;
    modalReady = true;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div id="trophy-shelf-modal" class="title-modal-overlay" style="display:none; z-index:322;">
        <div class="save-modal-card trophy-modal-card" role="dialog" aria-modal="true" aria-labelledby="trophy-modal-title">
          <button id="btn-close-trophy-modal" type="button" class="title-continue-close" aria-label="閉じる">
            <i class="ph-bold ph-x"></i>
          </button>
          <div id="trophy-modal-title" class="title-continue-heading" style="margin-bottom:6px;">
            <i class="ph-fill ph-medal" style="color:#d97706;"></i>
            <span>トロフィー棚</span>
            <span id="trophy-count-pill" class="trophy-count-pill">0/10</span>
          </div>
          <div class="save-shared-bar" style="margin-bottom:9px;">
            <i class="ph-fill ph-sparkle" style="color:#d97706;"></i>
            <span>全スロット共通で記録されます（フリーモードは対象外）</span>
          </div>
          <div class="trophy-progress-track"><div id="trophy-progress-fill" class="trophy-progress-fill"></div></div>
          <div id="trophy-hard-container"></div>
          <div id="trophy-grid-list" class="trophy-grid-list"></div>
          <button id="btn-trophy-close-bottom" type="button" class="title-btn title-btn--cream save-back-full" style="margin-top:10px;">閉じる</button>
        </div>
      </div>
    `;
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

    document.getElementById('btn-close-trophy-modal')?.addEventListener('click', () => { playTap(); closeModal(); });
    document.getElementById('btn-trophy-close-bottom')?.addEventListener('click', () => { playTap(); closeModal(); });
    document.getElementById('trophy-shelf-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'trophy-shelf-modal') { playTap(); closeModal(); }
    });
  }

  function renderModal() {
    ensureModal();
    const map = getTrophiesMap();
    const { got, total } = getProgressCounts();
    const pct = total > 0 ? Math.round((got / total) * 100) : 0;

    const pill = document.getElementById('trophy-count-pill');
    if (pill) pill.textContent = `${got}/${total}`;
    const fill = document.getElementById('trophy-progress-fill');
    if (fill) fill.style.width = `${pct}%`;

    const hardWrap = document.getElementById('trophy-hard-container');
    const gs = gsRef();
    if (hardWrap) {
      hardWrap.innerHTML = (gs && gs.difficulty === 'hard') ? renderHardGoalBoxHtml(gs) : '';
    }

    const listEl = document.getElementById('trophy-grid-list');
    if (!listEl) return;

    listEl.innerHTML = TROPHY_DEFS.map(d => {
      const rec = map[d.id];
      const unlocked = Boolean(rec);
      const subText = unlocked && rec.companyName
        ? `達成：${String(rec.companyName)}（${rec.month ? `${Math.floor((rec.month - 1) / 12) + 1}年目${((rec.month - 1) % 12) + 1}月` : '達成済'}）`
        : d.desc;
      return `
        <div class="trophy-card ${unlocked ? 'is-unlocked' : 'is-locked'}">
          <div class="trophy-card-icon">${unlocked ? d.icon : '🔒'}</div>
          <div class="trophy-card-body">
            <div class="trophy-card-name">${unlocked ? d.name : `？？？`} <span class="trophy-card-subname">${unlocked ? '' : `（${d.name}）`}</span></div>
            <div class="trophy-card-desc">${subText}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  function openModal() {
    ensureModal();
    checkAndUnlock(gsRef(), { silent: true, suppressEndingModal: true });
    renderModal();
    const modal = document.getElementById('trophy-shelf-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeModal() {
    const modal = document.getElementById('trophy-shelf-modal');
    if (modal) modal.style.display = 'none';
  }

  function init(config) {
    deps = config || {};
    ensureModal();
  }

  global.DXTrophy = {
    TROPHY_DEFS,
    init,
    evaluateHardTrueEnding,
    renderHardGoalBoxHtml,
    checkAndUnlock,
    getProgressCounts,
    openModal,
    closeModal
  };
})(window);
