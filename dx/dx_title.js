'use strict';
/**
 * dx_title.js
 * 明るいカイロソフトリスペクト型タイトル画面コントローラ
 * - 起動時は最新プレイデータのオフィスをライブ背景として描画（白系フィルター）
 * - 選択肢外の背景タップで所持物件（未所有時はモデルルーム）へランダム切替
 * - 単一セーブデータで運用しつつ、将来的な複数スロット拡張へ差し替えやすい構成
 */
(function (global) {
  let deps = null;
  let initialized = false;
  let rafId = null;
  let lastBgRenderAt = 0;
  let lastParadeRenderAt = 0;
  let isPeekMode = false;

  // 'office' | 'property' | 'sample'
  let currentBackdrop = { kind: 'office', key: 'office', label: '🏢 オフィス' };
  let cachedPropertyScene = null;
  let offscreenBoardCanvas = null;
  let modelRoomsCache = null;

  const PARADE_ACTORS = [];

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function isTitleVisible() {
    const sc = document.getElementById('screen-title');
    return Boolean(sc && sc.classList.contains('active'));
  }

  function buildModelRooms() {
    if (modelRoomsCache) return modelRoomsCache;
    const T = deps && typeof deps.getT === 'function' ? deps.getT() : null;
    if (!T) return [];

    const makeEmptyGrid = (size = 12) => Array.from({ length: size }, () =>
      Array.from({ length: size }, () => ({ type: T.EMPTY, roomId: null, label: '', cost: 0 }))
    );

    const paintRect = (g, r0, c0, h, w, type, label, roomId, pieceLibId) => {
      for (let r = r0; r < r0 + h; r++) {
        for (let c = c0; c < c0 + w; c++) {
          if (g[r] && g[r][c]) {
            g[r][c] = { type, label, roomId, pieceLibId, cost: 0 };
          }
        }
      }
    };

    const markOuterObstacles = (g, minR, maxR, minC, maxC) => {
      for (let r = 0; r < g.length; r++) {
        for (let c = 0; c < g[r].length; c++) {
          if (r < minR || r > maxR || c < minC || c > maxC) {
            g[r][c] = { type: T.OBSTACLE, roomId: null, label: '', cost: 0 };
          }
        }
      }
    };

    // モデルルーム1：南公園テラス邸
    const g1 = makeEmptyGrid(12);
    markOuterObstacles(g1, 3, 8, 3, 8);
    paintRect(g1, 3, 3, 2, 3, T.LDK, 'LDK', 101, 'ldk-23');
    paintRect(g1, 3, 6, 2, 2, T.ROOM, '和室', 102, 'room-wa');
    paintRect(g1, 5, 3, 1, 3, T.CORRIDOR, '廊下', 103, 'corr-1');
    paintRect(g1, 6, 3, 1, 1, T.ENTRANCE, '玄関', 'entrance', 'entrance');
    paintRect(g1, 5, 6, 1, 2, T.WASHROOM, '洗面', 104, 'wash');
    paintRect(g1, 6, 6, 1, 2, T.BATH, '浴室', 105, 'bath');
    paintRect(g1, 6, 5, 1, 1, T.TOILET, 'WC', 106, 'toilet');
    paintRect(g1, 7, 3, 2, 6, T.GARDEN, '庭', null, 'garden');
    const locPark = (global.DXStage2 && typeof global.DXStage2.buildLocationPayload === 'function')
      ? global.DXStage2.buildLocationPayload('park_south', 'south') : null;

    // モデルルーム2：海辺のサンルーム別荘
    const g2 = makeEmptyGrid(12);
    markOuterObstacles(g2, 3, 8, 3, 8);
    paintRect(g2, 3, 4, 1, 1, T.ENTRANCE, '玄関', 'entrance', 'entrance');
    paintRect(g2, 4, 4, 2, 1, T.CORRIDOR, '廊下', 201, 'corr-1');
    paintRect(g2, 4, 5, 2, 3, T.ROOM, '洋室', 202, 'room-23');
    paintRect(g2, 6, 3, 3, 3, T.LDK, 'LDK', 203, 'ldk-23');
    paintRect(g2, 6, 6, 1, 1, T.WASHROOM, '洗面', 204, 'wash');
    paintRect(g2, 7, 6, 2, 2, T.BATH, '浴室', 205, 'bath-wide');
    paintRect(g2, 6, 7, 1, 1, T.TOILET, 'WC', 206, 'toilet');
    const locOcean = (global.DXStage2 && typeof global.DXStage2.buildLocationPayload === 'function')
      ? global.DXStage2.buildLocationPayload('ocean_view', 'south') : null;

    modelRoomsCache = [
      {
        kind: 'sample',
        key: 'sample_park',
        label: '🏡 モデルルーム「公園テラス邸」',
        grid: g1,
        combos: [{ name: '南向きLDK', bonus: 2.0 }, { name: 'パークビュー', bonus: 2.0 }],
        stageObj: {
          id: 9001,
          client: { name: 'モデル展示', typeBadge: 'ファミリー' },
          entranceCells: [{ r: 6, c: 3 }],
          entranceFacing: 'bottom',
          location: locPark,
          lotType: 'square_m'
        }
      },
      {
        kind: 'sample',
        key: 'sample_ocean',
        label: '🌊 モデルルーム「海辺の別荘」',
        grid: g2,
        combos: [{ name: 'オーシャンビュー', bonus: 3.0 }, { name: '海見えビューバス', bonus: 2.0 }],
        stageObj: {
          id: 9002,
          client: { name: 'モデル展示', typeBadge: '陽だまりDINKS' },
          entranceCells: [{ r: 3, c: 4 }],
          entranceFacing: 'top',
          location: locOcean,
          lotType: 'square_m'
        }
      }
    ];
    return modelRoomsCache;
  }

  function getOfficeLabel(gs) {
    const name = (gs && gs.companyName) ? gs.companyName : '焼飯不動産';
    const lv = (gs && gs.company && typeof gs.company.officeLevel === 'number') ? gs.company.officeLevel : 0;
    return `🏢 ${name} オフィス (Rank ${lv + 1})`;
  }

  function formatPropertyBackdropLabel(p) {
    const pNum = p.propertyNo || (p.level !== undefined ? p.level + 1 : 1);
    let rankStr = '';
    if (deps && typeof deps.calcPropertyStats === 'function' && typeof deps.getPropertyRank === 'function') {
      const st = deps.calcPropertyStats(p);
      rankStr = `｜Rank ${deps.getPropertyRank(st.degRate)}`;
    }
    const locTag = (p.location && (p.location.shortTag || p.location.shortLabel || p.location.name))
      ? `・${p.location.shortTag || p.location.shortLabel || p.location.name}`
      : '';
    return `🏠 物件 No.${pNum}${locTag}${rankStr}`;
  }

  function getOwnedPropertyBackdrops() {
    const gs = deps && typeof deps.getGameState === 'function' ? deps.getGameState() : null;
    if (!gs || !Array.isArray(gs.properties)) return [];
    return gs.properties
      .filter(p => p && !p.sold && Array.isArray(p.propertyGrid) && p.propertyGrid.length > 0)
      .map(p => ({
        kind: 'property',
        key: `prop_${p.id || p.propertyNo || Math.random()}`,
        prop: p,
        label: formatPropertyBackdropLabel(p)
      }));
  }

  function setOfficeBackdrop() {
    const gs = deps && typeof deps.getGameState === 'function' ? deps.getGameState() : null;
    currentBackdrop = {
      kind: 'office',
      key: 'office',
      label: getOfficeLabel(gs)
    };
    cachedPropertyScene = null;
    lastBgRenderAt = 0;
    syncBackdropBadge();
  }

  function syncBackdropBadge() {
    const el = document.getElementById('title-bg-badge-text');
    if (el) el.textContent = currentBackdrop.label || '🏢 オフィス';
  }

  function triggerFlash() {
    const flash = document.getElementById('title-bg-flash');
    if (!flash) return;
    flash.classList.add('is-flashing');
    void flash.offsetWidth;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => flash.classList.remove('is-flashing'));
    });
  }

  function switchBackdrop() {
    if (deps && typeof deps.initAudio === 'function') deps.initAudio();
    if (deps && typeof deps.playSound === 'function') deps.playSound('tap');

    const owned = getOwnedPropertyBackdrops();
    const candidates = owned.length > 0 ? owned : buildModelRooms();
    const gs = deps && typeof deps.getGameState === 'function' ? deps.getGameState() : null;

    let nextItem = null;
    if (currentBackdrop.kind === 'office') {
      if (candidates.length > 0) {
        nextItem = candidates[Math.floor(Math.random() * candidates.length)];
      }
    } else if (candidates.length <= 1) {
      nextItem = { kind: 'office', key: 'office', label: getOfficeLabel(gs) };
    } else {
      const others = candidates.filter(c => c.key !== currentBackdrop.key);
      const pool = [{ kind: 'office', key: 'office', label: getOfficeLabel(gs) }, ...others];
      nextItem = pool[Math.floor(Math.random() * pool.length)];
    }

    if (!nextItem) return;
    currentBackdrop = nextItem;
    cachedPropertyScene = null;
    lastBgRenderAt = 0;
    syncBackdropBadge();
    triggerFlash();
    renderTitleBackground(performance.now(), true);
  }

  function computeWindowGeometry(viewW, viewH) {
    const logoEl = document.getElementById('title-logo-zone');
    const dockEl = document.getElementById('title-bottom-dock');
    const scEl = document.getElementById('screen-title');
    if (!logoEl || !dockEl || !scEl) {
      return { centerY: viewH * 0.45, windowHeight: viewH * 0.48 };
    }
    const scRect = scEl.getBoundingClientRect();
    const logoRect = logoEl.getBoundingClientRect();
    const dockRect = dockEl.getBoundingClientRect();
    const topEdge = Math.max(0, logoRect.bottom - scRect.top);
    const botEdge = Math.min(viewH, dockRect.top - scRect.top);
    if (botEdge - topEdge >= 90) {
      return {
        centerY: (topEdge + botEdge) * 0.5,
        windowHeight: (botEdge - topEdge) * 0.92
      };
    }
    return { centerY: viewH * 0.45, windowHeight: viewH * 0.48 };
  }

  function preparePropertyScene(item) {
    const T = deps && typeof deps.getT === 'function' ? deps.getT() : null;
    if (!T) return null;

    let rawGrid = null;
    let stageObj = null;
    let combos = [];

    if (item.kind === 'property' && item.prop) {
      const p = item.prop;
      rawGrid = p.propertyGrid.map(row =>
        Array.isArray(row) ? row.map(cell => (cell ? { ...cell } : { type: T.EMPTY })) : []
      );
      stageObj = (deps && typeof deps.buildMockStageFromProperty === 'function')
        ? deps.buildMockStageFromProperty(p) : null;
      combos = Array.isArray(p.combosList) ? p.combosList : [];
    } else if (item.kind === 'sample') {
      rawGrid = item.grid.map(row => row.map(cell => ({ ...cell })));
      stageObj = item.stageObj || null;
      combos = item.combos || [];
    }

    if (!rawGrid || rawGrid.length === 0) return null;

    let minR = rawGrid.length, maxR = -1, minC = rawGrid[0].length, maxC = -1;
    for (let r = 0; r < rawGrid.length; r++) {
      for (let c = 0; c < rawGrid[r].length; c++) {
        const cell = rawGrid[r][c];
        if (cell && cell.type !== T.EMPTY && cell.type !== T.OBSTACLE) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }
    if (maxR < minR || maxC < minC) {
      minR = 0; maxR = rawGrid.length - 1;
      minC = 0; maxC = rawGrid[0].length - 1;
    }

    let furniturePlan = null;
    if (global.PixelRenderer && typeof global.PixelRenderer.buildFurniturePlan === 'function') {
      try {
        furniturePlan = global.PixelRenderer.buildFurniturePlan(rawGrid, combos, null, stageObj);
      } catch (e) {}
    }

    return {
      key: item.key,
      grid: rawGrid,
      stageObj,
      combos,
      furniturePlan,
      bbox: { minR, maxR, minC, maxC },
      lastBoardAt: 0,
      lastCs: 0
    };
  }

  function renderPropertyBackdrop(canvas, viewW, viewH, now, geom) {
    if (!global.PixelRenderer || !global.PixelAssets) return;
    global.PixelAssets.initAllAssets();

    if (!cachedPropertyScene || cachedPropertyScene.key !== currentBackdrop.key) {
      cachedPropertyScene = preparePropertyScene(currentBackdrop);
    }
    const scene = cachedPropertyScene;
    if (!scene) {
      setOfficeBackdrop();
      return;
    }

    const gSize = scene.grid.length;
    const spanC = Math.max(4.5, (scene.bbox.maxC - scene.bbox.minC + 1) + 2.4);
    const spanR = Math.max(4.5, (scene.bbox.maxR - scene.bbox.minR + 1) + 2.4);
    const cs = clamp(
      Math.floor(Math.min((viewW * 0.92) / spanC, Math.max(190, geom.windowHeight * 1.15) / spanR)),
      24,
      54
    );
    const boardPx = gSize * cs;

    if (!offscreenBoardCanvas) offscreenBoardCanvas = document.createElement('canvas');
    if (offscreenBoardCanvas.width !== boardPx || offscreenBoardCanvas.height !== boardPx || scene.lastCs !== cs) {
      offscreenBoardCanvas.width = boardPx;
      offscreenBoardCanvas.height = boardPx;
      scene.lastCs = cs;
      scene.lastBoardAt = 0;
    }

    if (now - scene.lastBoardAt >= 150) {
      scene.lastBoardAt = now;
      const octx = offscreenBoardCanvas.getContext('2d');
      octx.imageSmoothingEnabled = false;
      octx.clearRect(0, 0, boardPx, boardPx);
      global.PixelRenderer.drawPixelBoard(octx, scene.grid, cs, {
        showFurniture: true,
        vacantMode: false,
        enable25DWalls: true,
        showBlueprintOverlay: false,
        showSolidRedOverlay: false,
        showRoomLabels: false,
        furniturePlan: scene.furniturePlan,
        furnitureElapsedMs: 99999,
        timeMs: now,
        combos: scene.combos,
        stageObj: scene.stageObj
      });
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(viewW * dpr) || canvas.height !== Math.round(viewH * dpr)) {
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const focusCx = ((scene.bbox.minC + scene.bbox.maxC + 1) * 0.5) * cs;
    const focusCy = ((scene.bbox.minR + scene.bbox.maxR + 1) * 0.5) * cs;
    const panX = Math.sin(now * 0.00055) * Math.min(12, cs * 0.32);
    const panY = Math.cos(now * 0.00042) * Math.min(7, cs * 0.18);
    const drawX = Math.round(viewW * 0.5 - focusCx + panX);
    const drawY = Math.round(geom.centerY - focusCy + panY);

    const lotBounds = (global.DXStage2 && scene.stageObj)
      ? global.DXStage2.getLotBounds(scene.stageObj, scene.grid)
      : null;
    const loc = scene.stageObj && scene.stageObj.location;
    const resolveOuterTile = (r, c) => {
      if (!loc || !lotBounds || !global.DXStage2) return 'floor_outside';
      if (!global.DXStage2.isCellInLocationBand(r, c, loc, lotBounds)) return 'floor_outside';
      const side = loc.side || 'south';
      if (loc.id === 'ocean_view') {
        if (side === 'south' && r === lotBounds.maxR + 1) return 'env_shore_south';
        if (side === 'north' && r === lotBounds.minR - 1) return 'env_shore_north';
        if (side === 'west' && c === lotBounds.minC - 1) return 'env_shore_west';
        if (side === 'east' && c === lotBounds.maxC + 1) return 'env_shore_east';
        const wave = Math.floor(now / 520 + r + c) % 2;
        return wave === 0 ? 'env_ocean_0' : 'env_ocean_1';
      }
      if (loc.id === 'park_south') return 'env_park_grass';
      if (loc.id === 'highway_road') {
        return (side === 'west' || side === 'east') ? 'env_road_v' : 'env_road_h';
      }
      if (loc.id === 'sakura_alley') return 'env_sakura_path';
      if (loc.id === 'station_front') return 'env_station_tile';
      return 'floor_outside';
    };

    const startC = Math.floor(-drawX / cs) - 1;
    const endC = Math.ceil((viewW - drawX) / cs) + 1;
    const startR = Math.floor(-drawY / cs) - 1;
    const endR = Math.ceil((viewH - drawY) / cs) + 1;
    for (let r = startR; r <= endR; r++) {
      for (let c = startC; c <= endC; c++) {
        if (r >= 0 && r < gSize && c >= 0 && c < gSize) continue;
        global.PixelAssets.drawSprite(ctx, resolveOuterTile(r, c), drawX + c * cs, drawY + r * cs, cs, cs);
      }
    }

    ctx.drawImage(offscreenBoardCanvas, drawX, drawY, boardPx, boardPx);
  }

  function renderTitleBackground(now = performance.now(), force = false) {
    const canvas = document.getElementById('title-bg-canvas');
    if (!canvas) return;
    const sc = document.getElementById('screen-title');
    const viewW = (sc && sc.clientWidth > 0) ? sc.clientWidth : window.innerWidth;
    const viewH = (sc && sc.clientHeight > 0) ? sc.clientHeight : window.innerHeight;
    if (viewW <= 0 || viewH <= 0) return;

    const interval = currentBackdrop.kind === 'office' ? 220 : 60;
    if (!force && now - lastBgRenderAt < interval) return;
    lastBgRenderAt = now;

    const geom = computeWindowGeometry(viewW, viewH);
    if (currentBackdrop.kind === 'office') {
      if (global.PixelOffice && typeof global.PixelOffice.renderOfficeBackdrop === 'function') {
        global.PixelOffice.renderOfficeBackdrop(canvas, viewW, viewH, now, geom);
      }
    } else {
      renderPropertyBackdrop(canvas, viewW, viewH, now, geom);
    }
  }

  function renderMascotAndParade(now = performance.now()) {
    if (!global.PixelAssets) return;
    global.PixelAssets.initAllAssets();

    if (now - lastParadeRenderAt < 50) return;
    lastParadeRenderAt = now;

    const gs = deps && typeof deps.getGameState === 'function' ? deps.getGameState() : null;
    const officeLv = (gs && gs.company && typeof gs.company.officeLevel === 'number') ? gs.company.officeLevel : 0;
    const bossSpr = officeLv >= 3 ? 'boss_2' : (officeLv >= 1 ? 'boss_1' : 'boss_0');

    // 1. ロゴ横のマスコット（社長がぴょこぴょこ）
    const mCanvas = document.getElementById('title-logo-mascot');
    if (mCanvas) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const size = 44;
      if (mCanvas.width !== size * dpr) {
        mCanvas.width = size * dpr;
        mCanvas.height = size * dpr;
      }
      const mctx = mCanvas.getContext('2d');
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mctx.imageSmoothingEnabled = false;
      mctx.clearRect(0, 0, size, size);
      const frame = Math.floor(now / 380) % 2;
      const bob = frame === 1 ? -2 : 0;
      mctx.fillStyle = 'rgba(30, 41, 59, 0.14)';
      mctx.beginPath();
      mctx.ellipse(size * 0.5, size - 4, 13, 3.5, 0, 0, Math.PI * 2);
      mctx.fill();
      global.PixelAssets.drawSprite(mctx, `${bossSpr}_${frame}`, 3, 2 + bob, 38, 38);
    }

    // 2. メニュー上端をとことこ歩くミニパレード
    const pCanvas = document.getElementById('title-parade-canvas');
    if (pCanvas) {
      const pW = pCanvas.clientWidth || 340;
      const pH = pCanvas.clientHeight || 36;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (pCanvas.width !== Math.round(pW * dpr) || pCanvas.height !== Math.round(pH * dpr)) {
        pCanvas.width = Math.round(pW * dpr);
        pCanvas.height = Math.round(pH * dpr);
      }
      const pctx = pCanvas.getContext('2d');
      pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pctx.imageSmoothingEnabled = false;
      pctx.clearRect(0, 0, pW, pH);

      if (PARADE_ACTORS.length === 0) {
        seedParadeActors(gs, bossSpr);
      }

      const sprSize = Math.min(34, pH);
      const span = pW + sprSize * 2;
      PARADE_ACTORS.forEach((act, idx) => {
        const rawX = ((now * act.speed + act.offset * span) % span);
        const x = act.dir > 0 ? (rawX - sprSize) : (pW - rawX);
        const frame = Math.floor((now / 260) + idx) % 2;
        const bob = frame === 1 ? -1 : 0;
        const y = pH - sprSize + 2 + bob;

        pctx.save();
        if (act.dir < 0) {
          pctx.translate(x + sprSize, y);
          pctx.scale(-1, 1);
          global.PixelAssets.drawSprite(pctx, `${act.spr}_${frame}`, 0, 0, sprSize, sprSize);
        } else {
          global.PixelAssets.drawSprite(pctx, `${act.spr}_${frame}`, x, y, sprSize, sprSize);
        }
        pctx.restore();
      });
    }
  }

  function seedParadeActors(gs, bossSpr) {
    PARADE_ACTORS.length = 0;
    const hired = (gs && gs.company && Array.isArray(gs.company.hiredStaff)) ? gs.company.hiredStaff : [];
    const staffSprs = hired
      .map(s => (s && s.aptitude && global.DXStaff && global.DXStaff.getAptitudeDef)
        ? global.DXStaff.getAptitudeDef(s.aptitude).spr : null)
      .filter(Boolean);

    const pool = [bossSpr, ...staffSprs, 'char_casual_blue', 'char_catlover', 'char_worker'];
    const picked = [];
    for (const sp of pool) {
      if (!picked.includes(sp)) picked.push(sp);
      if (picked.length >= 3) break;
    }

    picked.forEach((spr, i) => {
      PARADE_ACTORS.push({
        spr,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 0.022 + i * 0.006,
        offset: i * 0.34
      });
    });
  }

  function loop(now) {
    if (!isTitleVisible()) {
      rafId = null;
      return;
    }
    renderTitleBackground(now, false);
    renderMascotAndParade(now);
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    lastBgRenderAt = 0;
    lastParadeRenderAt = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function syncSoundIcon() {
    const icon = document.getElementById('icon-sound-title');
    if (!icon || !deps || typeof deps.getSoundEnabled !== 'function') return;
    const on = Boolean(deps.getSoundEnabled());
    icon.className = on ? 'ph-bold ph-speaker-high' : 'ph-bold ph-speaker-slash';
    icon.style.color = on ? '' : '#94a3b8';
  }

  function syncPeekUI() {
    const sc = document.getElementById('screen-title');
    const btn = document.getElementById('btn-title-peek');
    const icon = document.getElementById('icon-title-peek');
    if (sc) sc.classList.toggle('is-peek', isPeekMode);
    if (btn) {
      btn.classList.toggle('is-active', isPeekMode);
      btn.setAttribute('aria-pressed', isPeekMode ? 'true' : 'false');
    }
    if (icon) {
      icon.className = isPeekMode ? 'ph-bold ph-eye-slash' : 'ph-bold ph-eye';
    }
  }

  function syncMenuUI() {
    if (!deps) return;
    const gs = deps.getGameState();
    const hasSave = Boolean(deps.hasPlayableSave && deps.hasPlayableSave());

    const iconPrim = document.getElementById('icon-title-primary');
    const labelPrim = document.getElementById('label-title-primary');
    const subPrim = document.getElementById('sub-title-primary');
    const iconLeft = document.getElementById('icon-title-sec-left');
    const labelLeft = document.getElementById('label-title-sec-left');
    const ribbon = document.getElementById('title-status-ribbon');
    const recPill = document.getElementById('title-records-pill');

    if (hasSave && gs) {
      const coName = gs.companyName || '焼飯不動産';
      const monthStr = deps.formatCalendarMonth ? deps.formatCalendarMonth(gs.month || 1) : `${gs.month || 1}ヶ月目`;
      const propCount = Array.isArray(gs.properties) ? gs.properties.filter(p => !p.sold).length : 0;
      const hasResume = Boolean(gs.activeBuild && gs.activeBuild.stage);

      if (iconPrim) iconPrim.className = 'ph-fill ph-play';
      if (labelPrim) labelPrim.textContent = 'つづきから';
      if (subPrim) {
        subPrim.textContent = hasResume
          ? `${coName}｜⚡ 設計中のデータあり`
          : `${coName}｜${monthStr}・物件${propCount}棟`;
      }
      if (iconLeft) iconLeft.className = 'ph-bold ph-arrow-counter-clockwise';
      if (labelLeft) labelLeft.textContent = 'はじめから';

      if (ribbon) {
        const offLv = (gs.company && typeof gs.company.officeLevel === 'number') ? gs.company.officeLevel : 0;
        const fundsVal = Number(gs.funds || 0).toFixed(1);
        ribbon.style.display = 'inline-flex';
        ribbon.textContent = `★ ${coName}｜Rank ${offLv + 1}・資金 ${fundsVal}万 ★`;
      }
    } else {
      if (iconPrim) iconPrim.className = 'ph-fill ph-play';
      if (labelPrim) labelPrim.textContent = 'はじめから';
      if (subPrim) subPrim.textContent = '新しい不動産会社を設立しよう！';
      if (iconLeft) iconLeft.className = 'ph-bold ph-book-open-text';
      if (labelLeft) labelLeft.textContent = '遊び方';
      if (ribbon) ribbon.style.display = 'none';
    }

    if (recPill && gs && gs.discovered) {
      const cFound = deps.getComboFound
        ? deps.getComboFound()
        : (Array.isArray(gs.discovered.combos) ? gs.discovered.combos.length : 0);
      const fFound = deps.getFurnitureFound
        ? deps.getFurnitureFound()
        : (Array.isArray(gs.discovered.furniture) ? gs.discovered.furniture.length : 0);
      const cTot = deps.getComboTotal ? deps.getComboTotal() : 46;
      const fTot = deps.getFurnitureTotal ? deps.getFurnitureTotal() : 78;
      recPill.textContent = `${cFound + fFound}/${cTot + fTot}`;
    }

    const offLv = (gs && gs.company && typeof gs.company.officeLevel === 'number') ? gs.company.officeLevel : 0;
    const bossSpr = offLv >= 3 ? 'boss_2' : (offLv >= 1 ? 'boss_1' : 'boss_0');
    seedParadeActors(gs, bossSpr);
    syncSoundIcon();
    syncPeekUI();
  }

  function bindEvents() {
    const screen = document.getElementById('screen-title');
    if (!screen) return;

    screen.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, select, .title-bottom-dock')) return;
      switchBackdrop();
    });

    document.getElementById('title-backdrop-tapzone')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        switchBackdrop();
      }
    });

    document.getElementById('btn-title-switch-bg')?.addEventListener('click', (e) => {
      e.stopPropagation();
      switchBackdrop();
    });

    document.getElementById('btn-title-peek')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (deps && typeof deps.initAudio === 'function') deps.initAudio();
      if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
      isPeekMode = !isPeekMode;
      syncPeekUI();
    });

    document.getElementById('btn-title-sound')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (deps && typeof deps.onToggleSound === 'function') deps.onToggleSound();
      syncSoundIcon();
      if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
    });

    document.getElementById('btn-title-help')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (deps && typeof deps.onOpenHelp === 'function') deps.onOpenHelp();
    });

    document.getElementById('btn-title-primary')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!deps) return;
      if (typeof deps.initAudio === 'function') deps.initAudio();
      if (typeof deps.playSound === 'function') deps.playSound('tap');
      if (deps.hasPlayableSave && deps.hasPlayableSave()) {
        if (typeof deps.onContinue === 'function') deps.onContinue();
      } else {
        if (typeof deps.onStartNew === 'function') deps.onStartNew();
      }
    });

    document.getElementById('btn-title-secondary-left')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!deps) return;
      if (typeof deps.initAudio === 'function') deps.initAudio();
      if (typeof deps.playSound === 'function') deps.playSound('tap');
      if (deps.hasPlayableSave && deps.hasPlayableSave()) {
        if (typeof deps.onStartNew === 'function') deps.onStartNew();
      } else {
        if (typeof deps.onOpenHelp === 'function') deps.onOpenHelp();
      }
    });

    document.getElementById('btn-title-records')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (deps && typeof deps.onOpenRecords === 'function') deps.onOpenRecords();
    });

    window.addEventListener('resize', () => {
      if (isTitleVisible()) {
        lastBgRenderAt = 0;
        renderTitleBackground(performance.now(), true);
      }
    });
  }

  function refresh() {
    if (!deps) return;
    isPeekMode = false;
    setOfficeBackdrop();
    syncMenuUI();
    if (isTitleVisible()) {
      renderTitleBackground(performance.now(), true);
      renderMascotAndParade(performance.now());
      startLoop();
    } else {
      stopLoop();
    }
  }

  function init(config) {
    deps = config;
    if (!initialized) {
      initialized = true;
      bindEvents();
    }
    refresh();
  }

  global.DXTitle = {
    init,
    refresh,
    startLoop,
    stopLoop,
    syncMenuUI,
    syncSoundIcon
  };
})(window);
