'use strict';
/**
 * dx_freemode.js
 * マドリビルダー DX — フリーモード（自由設計クリエイティブモード / C-2）
 * - 全18敷地 × 立地5種(+なし) × 全ピース解放・資金/手札/ターン無制限
 * - 既存の2.5D描画・内見ツアー・3モードチラシ・PNG画像保存をそのまま再利用
 * - 本編のコンボ図鑑・家具図鑑・トロフィー・セーブスロットには一切影響しない
 * - お気に入り設計図を共通メタデータ（DXSave.getFreeBlueprints）へ最大20枠保存・再読込可能
 */
(function (global) {
  const MAX_BLUEPRINTS = 20;
  let deps = null;
  let modalsReady = false;
  let uiInjected = false;
  let prevStateSnapshot = null;
  let activeCategory = 'all';
  let activePieceId = null;
  let eraseMode = false;
  let currentBpTitle = '自由設計プラン';
  let launcherTab = 'new'; // 'new' | 'saved'
  let currentBlueprintId = null;

  const LOCATION_OPTIONS = [
    { id: 'none',          label: '指定なし（通常住宅地）', icon: '🏡' },
    { id: 'park_south',    label: '南公園前',               icon: '🌳' },
    { id: 'ocean_view',    label: 'オーシャンビュー',       icon: '🌊' },
    { id: 'sakura_alley',  label: '桜並木通り',             icon: '🌸' },
    { id: 'highway_road',  label: '幹線道路沿い',           icon: '🚗' },
    { id: 'station_front', label: '駅前好立地',             icon: '🚉' }
  ];

  function playTap() {
    if (deps && typeof deps.initAudio === 'function') deps.initAudio();
    if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
  }

  function escHtml(str) {
    return String(str ?? '')
      .split('&').join('&amp;')
      .split('<').join('&lt;')
      .split('>').join('&gt;')
      .split('"').join('&quot;');
  }

  function isActive() {
    return Boolean(global._inFreeMode);
  }

  function isEraseMode() {
    return Boolean(global._inFreeMode && eraseMode);
  }

  function getBlueprints() {
    if (global.DXSave && typeof global.DXSave.getFreeBlueprints === 'function') {
      return global.DXSave.getFreeBlueprints();
    }
    return [];
  }

  function saveBlueprints(list) {
    if (global.DXSave && typeof global.DXSave.saveFreeBlueprints === 'function') {
      return global.DXSave.saveFreeBlueprints(list.slice(0, MAX_BLUEPRINTS));
    }
    return false;
  }

  function getLotList() {
    const defs = (deps && typeof deps.getLotDefinitions === 'function') ? deps.getLotDefinitions() : {};
    const seen = new Set();
    const out = [];
    for (const [key, def] of Object.entries(defs)) {
      if (!def || !def.name || kSkipLot(key)) continue;
      const sig = `${def.name}|${def.minR},${def.maxR},${def.minC},${def.maxC}|${JSON.stringify(def.obstacles || [])}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({ key, def });
    }
    return out;
  }

  function kSkipLot(key) {
    return key === 'tut_xxs';
  }

  function buildLocation(locId) {
    if (!locId || locId === 'none') return null;
    if (global.DXStage2 && typeof global.DXStage2.buildLocationPayload === 'function') {
      return global.DXStage2.buildLocationPayload(locId, locId === 'park_south' ? 'south' : undefined);
    }
    return null;
  }

  function createFreeStage(lotKey, locId, title) {
    const defs = (deps && typeof deps.getLotDefinitions === 'function') ? deps.getLotDefinitions() : {};
    const lotDef = defs[lotKey] || defs.square_m || Object.values(defs)[0];
    const resolvedKey = defs[lotKey] ? lotKey : (defs.square_m ? 'square_m' : Object.keys(defs)[0]);
    const entInfo = (deps && typeof deps.pickEntranceForLot === 'function')
      ? deps.pickEntranceForLot(lotDef, false)
      : { cells: [{ r: lotDef.maxR, c: Math.floor((lotDef.minC + lotDef.maxC) / 2) }], facing: 'bottom' };
    const baseLotCells = (deps && typeof deps.calcBaseLotAreaFromObstacles === 'function')
      ? deps.calcBaseLotAreaFromObstacles(lotDef.obstacles)
      : 36;
    const locObj = buildLocation(locId);

    const stage = {
      id: 9999,
      freeMode: true,
      name: title || '自由設計プラン',
      lotName: lotDef.name,
      lotType: resolvedKey,
      baseLotCells,
      targetCoveragePct: 80,
      allowGardenCoverage: true,
      rentBoostMult: 1.0,
      usesCoverageModel: true,
      client: {
        name: title || 'フリー設計',
        avatar: '🎨',
        quote: '「予算・手札制限なし！好きな間取りを自由に描こう！」',
        typeBadge: 'フリー設計'
      },
      initialBudget: 999999,
      targetRent: 1,
      maxTurns: 999,
      entranceRow: entInfo.cells[0].r,
      entranceCol: entInfo.cells[0].c,
      entranceCells: entInfo.cells,
      entranceFacing: entInfo.facing || 'bottom',
      obstacles: lotDef.obstacles || [],
      requests: [],
      optionalRequests: [],
      customCombo: null,
      location: locObj,
      renovation: null
    };
    return stage;
  }

  function snapshotMainState() {
    if (prevStateSnapshot !== null) return;
    const gs = deps && deps.getGameState ? deps.getGameState() : null;
    if (gs) {
      try { prevStateSnapshot = JSON.stringify(gs); } catch (e) { prevStateSnapshot = null; }
    }
  }

  function restoreMainState() {
    const gs = deps && deps.getGameState ? deps.getGameState() : null;
    if (gs && prevStateSnapshot) {
      try {
        const snap = JSON.parse(prevStateSnapshot);
        for (const k of Object.keys(gs)) {
          if (!(k in snap)) delete gs[k];
        }
        Object.assign(gs, snap);
      } catch (e) {}
    }
    prevStateSnapshot = null;
  }

  function ensureGameUI() {
    if (uiInjected) return;
    const draftInner = document.querySelector('#draft-area .draft-area-inner');
    const toolbar = document.querySelector('#screen-game .game-toolbar') || document.querySelector('#screen-game footer');
    if (!draftInner) return;
    uiInjected = true;

    const paletteWrap = document.createElement('div');
    paletteWrap.id = 'freemode-palette-wrap';
    paletteWrap.className = 'fm-palette-wrap';
    paletteWrap.style.display = 'none';
    paletteWrap.innerHTML = `
      <div class="fm-top-actions">
        <button id="btn-fm-erase" type="button" class="btn btn-slate fm-tool-btn">
          <i class="ph-bold ph-eraser"></i> 消去
        </button>
        <button id="btn-fm-save-bp" type="button" class="btn btn-amber fm-tool-btn">
          <i class="ph-bold ph-floppy-disk"></i> 保存
        </button>
        <button id="btn-fm-clear" type="button" class="btn btn-slate fm-tool-btn">
          <i class="ph-bold ph-trash"></i> 全消去
        </button>
        <button id="btn-fm-exit" type="button" class="btn btn-slate fm-tool-btn">
          <i class="ph-bold ph-house-line"></i> 終了
        </button>
      </div>
      <div id="fm-cat-tabs" class="fm-cat-tabs">
        <button type="button" class="fm-cat-btn is-active" data-fm-cat="all">すべて</button>
        <button type="button" class="fm-cat-btn" data-fm-cat="ldk">LDK</button>
        <button type="button" class="fm-cat-btn" data-fm-cat="room">居室</button>
        <button type="button" class="fm-cat-btn" data-fm-cat="corr">廊下</button>
        <button type="button" class="fm-cat-btn" data-fm-cat="wet">水回り</button>
        <button type="button" class="fm-cat-btn" data-fm-cat="closet">収納・特注</button>
      </div>
      <div id="fm-piece-strip" class="fm-piece-strip"></div>
    `;
    draftInner.insertBefore(paletteWrap, draftInner.firstChild);

    paletteWrap.querySelector('#btn-fm-erase')?.addEventListener('click', () => {
      playTap();
      eraseMode = !eraseMode;
      syncFreeToolbar();
      if (eraseMode && deps && deps.clearPlacementSelection) deps.clearPlacementSelection();
      if (typeof syncHintOverlay === 'function') syncHintOverlay(false);
      if (deps && deps.showFloatingText) {
        deps.showFloatingText(eraseMode ? '🧹 消したい部屋をタップしてください' : '建築モードに戻りました', eraseMode ? '#be123c' : '#0284c7');
      }
      if (!eraseMode && deps && deps.selectPieceById && activePieceId) {
        deps.selectPieceById(activePieceId);
      }
    });
    paletteWrap.querySelector('#btn-fm-save-bp')?.addEventListener('click', () => {
      playTap();
      openSaveBlueprintPrompt();
    });
    paletteWrap.querySelector('#btn-fm-clear')?.addEventListener('click', () => {
      playTap();
      if (deps && deps.clearPlacedRooms) deps.clearPlacedRooms();
    });
    paletteWrap.querySelector('#btn-fm-exit')?.addEventListener('click', () => {
      playTap();
      exitToTitle();
    });
    paletteWrap.querySelector('#fm-cat-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fm-cat]');
      if (!btn) return;
      playTap();
      activeCategory = btn.getAttribute('data-fm-cat') || 'all';
      paletteWrap.querySelectorAll('.fm-cat-btn').forEach(b => b.classList.toggle('is-active', b === btn));
      renderPalettePieces();
    });
    if (toolbar) toolbar.dataset.fmChecked = '1';
  }

  function matchCategory(piece, catKey) {
    if (catKey === 'all') return true;
    const T = deps && deps.getT ? deps.getT() : {};
    if (catKey === 'ldk') return piece.cat === T.LDK;
    if (catKey === 'room') return piece.cat === T.ROOM;
    if (catKey === 'corr') return piece.cat === T.CORRIDOR;
    if (catKey === 'wet') return piece.cat === T.BATH || piece.cat === T.TOILET || piece.cat === T.WASHROOM;
    if (catKey === 'closet') return piece.cat === T.CLOSET || (piece.cat !== T.LDK && piece.cat !== T.ROOM && piece.cat !== T.CORRIDOR && piece.cat !== T.BATH && piece.cat !== T.TOILET && piece.cat !== T.WASHROOM);
    return true;
  }

  function renderPalettePieces() {
    const strip = document.getElementById('fm-piece-strip');
    if (!strip || !deps || typeof deps.getPieceLib !== 'function') return;
    const lib = deps.getPieceLib() || [];
    const items = lib.filter(p => p && matchCategory(p, activeCategory));

    strip.innerHTML = items.map(p => {
      const miniHtml = (typeof deps.renderMiniPieceShape === 'function')
        ? deps.renderMiniPieceShape(p, 7)
        : '';
      return `
      <button type="button" class="fm-piece-btn ${(!eraseMode && activePieceId === p.id) ? 'is-selected' : ''}" data-fm-pid="${escHtml(p.id)}" title="${escHtml(p.desc || p.name)}">
        <div class="fm-piece-mini">${miniHtml}</div>
        <span class="fm-piece-name">${escHtml(p.name)}</span>
      </button>
    `;
    }).join('');

    strip.querySelectorAll('.fm-piece-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        playTap();
        const pid = btn.getAttribute('data-fm-pid');
        eraseMode = false;
        activePieceId = pid;
        if (deps && deps.selectPieceById) deps.selectPieceById(pid);
        syncFreeToolbar();
        renderPalettePieces();
      });
    });
  }

  function syncFreeToolbar() {
    const eraseBtn = document.getElementById('btn-fm-erase');
    if (eraseBtn) {
      eraseBtn.classList.toggle('is-erase-on', eraseMode);
      eraseBtn.innerHTML = eraseMode
        ? '<i class="ph-bold ph-eraser"></i> 消去中'
        : '<i class="ph-bold ph-eraser"></i> 消去';
    }
    const pieceLbl = document.getElementById('piece-label');
    if (pieceLbl && eraseMode) {
      pieceLbl.textContent = '🧹 消去モード（部屋をタップ）';
    }
  }

  function applyFreeChrome(on) {
    ensureGameUI();
    const pal = document.getElementById('freemode-palette-wrap');
    const draftCont = document.getElementById('draft-container');
    const btnReroll = document.getElementById('btn-reroll');
    const btnDeckPeek = document.getElementById('btn-deck-peek');
    const btnRefresh = document.getElementById('btn-hand-refresh');
    const btnForfeit = document.getElementById('btn-comp-forfeit');
    const btnDemolish = document.getElementById('btn-demolish-mode');
    const btnMirrorSub = document.getElementById('btn-mirror-sub');
    const btnSandbox = document.getElementById('btn-sandbox-tools');

    if (pal) pal.style.display = on ? 'flex' : 'none';
    if (draftCont) draftCont.style.display = on ? 'none' : 'flex';
    if (btnReroll) btnReroll.style.display = on ? 'none' : 'flex';
    if (btnDeckPeek) btnDeckPeek.style.display = on ? 'none' : '';
    if (btnRefresh && on) btnRefresh.style.display = 'none';
    if (btnForfeit && on) btnForfeit.style.display = 'none';
    if (btnDemolish && on) btnDemolish.style.display = 'none';
    if (btnMirrorSub) btnMirrorSub.textContent = on ? '無料' : '+20%';
    if (btnSandbox && on) btnSandbox.style.display = 'none';
    if (!on && btnSandbox && typeof global.DX_SHOW_DEV_TOOLS !== 'undefined' && global.DX_SHOW_DEV_TOOLS) {
      btnSandbox.style.display = '';
    }
  }

  function enterFreeMode(stageObj, savedGridData = null, bpId = null) {
    if (!deps) return;
    if (!isActive()) snapshotMainState();
    global._inFreeMode = true;
    eraseMode = false;
    currentBpTitle = stageObj.name || '自由設計プラン';
    currentBlueprintId = bpId || null;

    applyFreeChrome(true);
    if (deps.launchFreeStage) deps.launchFreeStage(stageObj, savedGridData);

    const lib = deps.getPieceLib ? deps.getPieceLib() : [];
    const defaultPiece = lib.find(p => p.id === 'ldk-23') || lib.find(p => p.id === 'dk-22') || lib[0];
    if (defaultPiece) {
      activePieceId = defaultPiece.id;
      if (deps.selectPieceById) deps.selectPieceById(defaultPiece.id);
    }
    syncFreeToolbar();
    renderPalettePieces();
    requestAnimationFrame(() => {
      const strip = document.getElementById('fm-piece-strip');
      const sel = strip ? strip.querySelector('.fm-piece-btn.is-selected') : null;
      if (strip && sel) {
        const targetLeft = sel.offsetLeft - Math.max(0, (strip.clientWidth - sel.clientWidth) * 0.5);
        strip.scrollLeft = Math.max(0, targetLeft);
      }
      if (typeof syncAppViewport === 'function') syncAppViewport();
    });
    const mbt = document.getElementById('mission-banner-text');
    if (mbt) mbt.textContent = `🎨 フリー設計：${currentBpTitle}（${stageObj.lotName}）`;
  }

  function syncResultScreen() {
    if (!isActive()) return;
    const btnNext = document.getElementById('btn-next-stage');
    const btnRestart = document.getElementById('btn-restart');
    const btnGiveup = document.getElementById('btn-giveup');
    if (btnNext) {
      btnNext.style.display = 'block';
      btnNext.innerHTML = '<i class="ph-bold ph-floppy-disk" style="font-size:13px; margin-right:4px;"></i>設計図を保存';
    }
    if (btnRestart) {
      btnRestart.style.display = 'block';
      btnRestart.disabled = false;
      btnRestart.style.opacity = '1';
      btnRestart.innerHTML = '<i class="ph-bold ph-pencil-simple" style="font-size:13px;"></i> 設計に戻る';
    }
    if (btnGiveup) {
      btnGiveup.style.display = 'block';
      btnGiveup.style.background = '#475569';
      btnGiveup.innerHTML = '<i class="ph-bold ph-house-line" style="font-size:13px;"></i> タイトルへ';
    }
  }

  function handleResultPrimarySave() {
    openSaveBlueprintPrompt();
  }

  function handleResultBackToEdit() {
    if (!deps || !deps.showScreen) return;
    applyFreeChrome(true);
    deps.showScreen('game');
  }

  function exitToTitle() {
    eraseMode = false;
    currentBlueprintId = null;
    applyFreeChrome(false);
    const btnGiveup = document.getElementById('btn-giveup');
    if (btnGiveup) {
      btnGiveup.style.background = 'var(--c-rose)';
      btnGiveup.innerHTML = '<i class="ph-bold ph-x" style="font-size:13px;"></i> 諦める';
    }
    restoreMainState();
    global._inFreeMode = false;
    if (deps) {
      if (deps.afterExit) deps.afterExit();
      if (deps.showScreen) deps.showScreen('title');
    }
  }

  function openSaveBlueprintPrompt() {
    ensureModals();
    const modal = document.getElementById('fm-save-bp-modal');
    const inp = document.getElementById('fm-bp-title-input');
    if (inp) inp.value = currentBpTitle || '自由設計プラン';
    if (modal) modal.style.display = 'flex';
    setTimeout(() => { if (inp) { inp.focus(); inp.select(); } }, 40);
  }

  function executeSaveBlueprint() {
    if (!deps || !deps.captureCurrentFreeBlueprint) return;
    const inp = document.getElementById('fm-bp-title-input');
    const title = (inp ? inp.value.trim() : '') || '自由設計プラン';
    currentBpTitle = title.slice(0, 24);
    const snap = deps.captureCurrentFreeBlueprint();
    if (!snap || !snap.stage) return;

    const list = getBlueprints();
    const bp = {
      id: currentBlueprintId || `bp_${Date.now()}`,
      title: currentBpTitle,
      savedAt: Date.now(),
      lotType: snap.stage.lotType,
      lotName: snap.stage.lotName,
      locationId: (snap.stage.location && snap.stage.location.id) || 'none',
      locationName: (snap.stage.location && (snap.stage.location.name || snap.stage.location.shortLabel)) || '',
      stage: { ...snap.stage, name: currentBpTitle, client: { ...(snap.stage.client || {}), name: currentBpTitle } },
      grid: snap.grid
    };
    const existingIdx = list.findIndex(x => x && x.id === bp.id);
    if (existingIdx >= 0) {
      list[existingIdx] = bp;
    } else {
      if (list.length >= MAX_BLUEPRINTS) list.pop();
      list.unshift(bp);
    }
    currentBlueprintId = bp.id;
    saveBlueprints(list);
    const modal = document.getElementById('fm-save-bp-modal');
    if (modal) modal.style.display = 'none';
    if (deps.showFloatingText) deps.showFloatingText(`💾 設計図「${currentBpTitle}」を保存しました！`, '#047857');
  }

  function ensureModals() {
    if (modalsReady) return;
    modalsReady = true;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <!-- フリーモード ランチャーモーダル -->
      <div id="freemode-launcher-modal" class="title-modal-overlay" style="display:none; z-index:320;">
        <div class="save-modal-card" style="max-width:416px;" role="dialog" aria-modal="true" aria-labelledby="fm-launcher-title">
          <button id="btn-close-fm-launcher" type="button" class="title-continue-close" aria-label="閉じる">
            <i class="ph-bold ph-x"></i>
          </button>
          <div id="fm-launcher-title" class="title-continue-heading" style="margin-bottom:6px;">
            <i class="ph-bold ph-compass-tool" style="color:#0284c7;"></i>
            <span>フリーモード（自由設計）</span>
          </div>
          <div class="save-shared-bar" style="margin-bottom:9px;">
            <i class="ph-fill ph-sparkle" style="color:#d97706;"></i>
            <span>資金・手札制限なし！※ 本編の図鑑・トロフィーは解禁されません</span>
          </div>

          <div class="save-tab-row">
            <button id="tab-fm-new" type="button" class="save-tab-btn is-active">
              <i class="ph-bold ph-plus-circle"></i> 新規設計
            </button>
            <button id="tab-fm-saved" type="button" class="save-tab-btn">
              <i class="ph-bold ph-bookmarks"></i> 保存設計図 (<span id="fm-saved-count">0</span>)
            </button>
          </div>

          <div id="fm-panel-new">
            <div class="save-field-label">設計タイトル</div>
            <input id="fm-new-title" type="text" class="save-select" maxlength="24" value="自由設計プラン" placeholder="マイ理想の家" style="margin-bottom:8px;" />
            <div class="save-field-label" id="fm-lot-label">敷地形状</div>
            <select id="fm-new-lot" class="save-select" style="margin-bottom:8px;"></select>
            <div class="save-field-label">立地・周辺環境</div>
            <select id="fm-new-loc" class="save-select" style="margin-bottom:12px;"></select>
            <button id="btn-fm-start-new" type="button" class="title-btn title-btn--primary save-back-full">
              <span class="title-btn-main"><i class="ph-fill ph-hammer"></i> この敷地で自由に建てる</span>
            </button>
          </div>

          <div id="fm-panel-saved" style="display:none;">
            <div id="fm-saved-list" class="save-slots-list" style="max-height:46vh; overflow-y:auto;"></div>
          </div>

          <button id="btn-fm-launcher-back" type="button" class="title-btn title-btn--cream save-back-full" style="margin-top:8px;">もどる</button>
        </div>
      </div>

      <!-- 設計図保存名モーダル -->
      <div id="fm-save-bp-modal" class="title-modal-overlay" style="display:none; z-index:340;">
        <div class="save-modal-card" style="max-width:340px;" role="dialog" aria-modal="true">
          <div class="title-continue-heading" style="margin-bottom:8px;">
            <i class="ph-fill ph-floppy-disk" style="color:#d97706;"></i>
            <span>お気に入り設計図に保存</span>
          </div>
          <div class="save-field-label">設計図の名前（最大24文字）</div>
          <input id="fm-bp-title-input" type="text" class="save-select" maxlength="24" placeholder="自由設計プラン" />
          <div class="save-confirm-actions">
            <button id="btn-fm-bp-cancel" type="button" class="btn btn-slate" style="flex:1; padding:10px;">キャンセル</button>
            <button id="btn-fm-bp-save-ok" type="button" class="btn btn-primary" style="flex:1.2; padding:10px;">保存する</button>
          </div>
        </div>
      </div>
    `;
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

    document.getElementById('btn-close-fm-launcher')?.addEventListener('click', () => { playTap(); closeLauncher(); });
    document.getElementById('btn-fm-launcher-back')?.addEventListener('click', () => { playTap(); closeLauncher(); });
    document.getElementById('freemode-launcher-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'freemode-launcher-modal') { playTap(); closeLauncher(); }
    });
    document.getElementById('tab-fm-new')?.addEventListener('click', () => { playTap(); switchLauncherTab('new'); });
    document.getElementById('tab-fm-saved')?.addEventListener('click', () => { playTap(); switchLauncherTab('saved'); });
    document.getElementById('btn-fm-start-new')?.addEventListener('click', () => {
      playTap();
      const title = (document.getElementById('fm-new-title')?.value || '').trim() || '自由設計プラン';
      const lotKey = document.getElementById('fm-new-lot')?.value || 'square_m';
      const locId = document.getElementById('fm-new-loc')?.value || 'none';
      closeLauncher();
      enterFreeMode(createFreeStage(lotKey, locId, title), null, null);
    });

    document.getElementById('btn-fm-bp-cancel')?.addEventListener('click', () => {
      playTap();
      const m = document.getElementById('fm-save-bp-modal');
      if (m) m.style.display = 'none';
    });
    document.getElementById('btn-fm-bp-save-ok')?.addEventListener('click', () => {
      playTap();
      executeSaveBlueprint();
    });
  }

  function switchLauncherTab(tab) {
    launcherTab = (tab === 'saved') ? 'saved' : 'new';
    document.getElementById('tab-fm-new')?.classList.toggle('is-active', launcherTab === 'new');
    document.getElementById('tab-fm-saved')?.classList.toggle('is-active', launcherTab === 'saved');
    const pn = document.getElementById('fm-panel-new');
    const ps = document.getElementById('fm-panel-saved');
    if (pn) pn.style.display = launcherTab === 'new' ? 'block' : 'none';
    if (ps) ps.style.display = launcherTab === 'saved' ? 'block' : 'none';
    if (launcherTab === 'saved') renderSavedList();
  }

  function renderSavedList() {
    const list = getBlueprints();
    const cnt = document.getElementById('fm-saved-count');
    if (cnt) cnt.textContent = String(list.length);
    const el = document.getElementById('fm-saved-list');
    if (!el) return;
    if (list.length === 0) {
      el.innerHTML = `<div style="text-align:center; padding:18px 8px; color:#64748b; font-size:12px;">保存された設計図はまだありません。<br>自由設計の「💾 保存」から登録できます。</div>`;
      return;
    }
    el.innerHTML = list.map((bp, idx) => {
      const d = bp.savedAt ? new Date(bp.savedAt) : null;
      const dtStr = d ? `${d.getMonth() + 1}/${d.getDate()}` : '';
      return `
        <div class="save-slot-card">
          <div class="save-slot-title-row">
            <span class="save-slot-co-name">📐 ${escHtml(bp.title || '自由設計プラン')}</span>
            <span class="save-time-str">${escHtml(dtStr)}</span>
          </div>
          <div class="save-slot-meta">${escHtml(bp.lotName || bp.lotType || '')}${bp.locationName ? ` ｜ ${escHtml(bp.locationName)}` : ''}</div>
          <div class="save-slot-actions">
            <button type="button" class="btn save-slot-go-btn" data-bp-open="${idx}">
              <i class="ph-bold ph-pencil-simple"></i> 開いて編集
            </button>
            <button type="button" class="btn btn-slate save-slot-sub-btn is-del" data-bp-del="${idx}" title="削除">
              <i class="ph-bold ph-trash"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('[data-bp-open]').forEach(btn => {
      btn.addEventListener('click', () => {
        playTap();
        const bp = list[Number(btn.getAttribute('data-bp-open'))];
        if (!bp || !bp.stage) return;
        closeLauncher();
        enterFreeMode({ ...bp.stage, freeMode: true }, bp.grid || null, bp.id);
      });
    });
    el.querySelectorAll('[data-bp-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        playTap();
        const idx = Number(btn.getAttribute('data-bp-del'));
        const cur = getBlueprints();
        cur.splice(idx, 1);
        saveBlueprints(cur);
        renderSavedList();
      });
    });
  }

  function populateLauncherOptions() {
    const lotSel = document.getElementById('fm-new-lot');
    const lotLbl = document.getElementById('fm-lot-label');
    if (lotSel) {
      const lots = getLotList();
      if (lotLbl) lotLbl.textContent = `敷地形状（全${lots.length}種）`;
      lotSel.innerHTML = lots.map(({ key, def }) => `<option value="${escHtml(key)}" ${key === 'square_m' ? 'selected' : ''}>${escHtml(def.name)}</option>`).join('');
    }
    const locSel = document.getElementById('fm-new-loc');
    if (locSel) {
      locSel.innerHTML = LOCATION_OPTIONS.map(l => `<option value="${escHtml(l.id)}">${l.icon} ${escHtml(l.label)}</option>`).join('');
    }
  }

  function openLauncher() {
    ensureModals();
    populateLauncherOptions();
    renderSavedList();
    switchLauncherTab('new');
    const modal = document.getElementById('freemode-launcher-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeLauncher() {
    const modal = document.getElementById('freemode-launcher-modal');
    if (modal) modal.style.display = 'none';
  }

  function init(config) {
    deps = config || {};
    ensureModals();
    ensureGameUI();
  }

  global.DXFreeMode = {
    init,
    isActive,
    isEraseMode,
    openLauncher,
    closeLauncher,
    enterFreeMode,
    exitToTitle,
    syncResultScreen,
    handleResultPrimarySave,
    handleResultBackToEdit,
    openSaveBlueprintPrompt
  };
})(window);
