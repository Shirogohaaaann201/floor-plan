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
  let logoCacheReady = false;
  let selectedLogoProps = ['furn_plant', 'furn_kotatsu'];

  const TITLE_PROP_POOL = [
    'furn_plant', 'furn_bonsai', 'furn_kotatsu', 'furn_chabudai',
    'furn_tv', 'furn_dining', 'furn_bookshelf', 'furn_cafe_table',
    'furn_toy_box', 'furn_cat_tower', 'furn_gold_cat', 'furn_bench',
    'furn_desk', 'furn_gaming_desk', 'furn_tree', 'furn_shoesbox',
    'furn_drum_washer', 'furn_hammock_chair', 'furn_sunroom_planter'
  ];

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

    const lotBounds = (global.DXStage2 && stageObj)
      ? global.DXStage2.getLotBounds(stageObj, rawGrid)
      : null;
    const loc = stageObj && stageObj.location;
    const facingDir = (typeof getEntranceFacing === 'function')
      ? (getEntranceFacing(stageObj, rawGrid).dir || 'bottom')
      : ((stageObj && stageObj.entranceFacing) || 'bottom');
    const envMap = (global.DXEnv && typeof global.DXEnv.getExteriorMap === 'function')
      ? global.DXEnv.getExteriorMap(rawGrid, {
          stageObj,
          facingDir,
          lotBounds,
          isInBand: (rr, cc) => Boolean(loc && global.DXStage2 && lotBounds && global.DXStage2.isCellInLocationBand(rr, cc, loc, lotBounds))
        })
      : null;

    // 境界に接する建物矩形＆各立地バンドの境界を事前計算（外側へシームレス延長するため）
    const gSize = rawGrid.length;
    const edgeRects = [];
    const sakuraBounds = { found: false, minR: gSize, maxR: -1, minC: gSize, maxC: -1, vert: false };
    const parkBounds = { found: false, minR: gSize, maxR: -1, minC: gSize, maxC: -1 };
    let stationBounds = null;
    if (envMap) {
      (envMap.rects || []).forEach(rect => {
        if (rect.type !== 'house' && rect.type !== 'shop_building') return;
        if (rect.c === 0 || rect.r === 0 || rect.c + rect.w === gSize || rect.r + rect.h === gSize) {
          edgeRects.push(rect);
        }
      });
      for (let r = 0; r < gSize; r++) {
        for (let c = 0; c < gSize; c++) {
          const ci = envMap.cells[r * gSize + c];
          if (!ci) continue;
          if (ci.t === 'loc_sakura') {
            sakuraBounds.found = true;
            if (r < sakuraBounds.minR) sakuraBounds.minR = r;
            if (r > sakuraBounds.maxR) sakuraBounds.maxR = r;
            if (c < sakuraBounds.minC) sakuraBounds.minC = c;
            if (c > sakuraBounds.maxC) sakuraBounds.maxC = c;
          } else if (ci.t === 'loc_park') {
            parkBounds.found = true;
            if (r < parkBounds.minR) parkBounds.minR = r;
            if (r > parkBounds.maxR) parkBounds.maxR = r;
            if (c < parkBounds.minC) parkBounds.minC = c;
            if (c > parkBounds.maxC) parkBounds.maxC = c;
          } else if (ci.t === 'loc_station' && r < (envMap.stationNorthRows || 0)) {
            if (!stationBounds) stationBounds = { minC: c, maxC: c };
            else {
              if (c < stationBounds.minC) stationBounds.minC = c;
              if (c > stationBounds.maxC) stationBounds.maxC = c;
            }
          }
        }
      }
      if (sakuraBounds.found) {
        const sCols = sakuraBounds.maxC - sakuraBounds.minC + 1;
        const sRows = sakuraBounds.maxR - sakuraBounds.minR + 1;
        sakuraBounds.vert = (envMap.locSide === 'east' || envMap.locSide === 'west') ? true
          : ((envMap.locSide === 'north' || envMap.locSide === 'south') ? false : (sRows >= sCols));
      }
    }

    return {
      key: item.key,
      grid: rawGrid,
      stageObj,
      combos,
      furniturePlan,
      bbox: { minR, maxR, minC, maxC },
      lotBounds,
      loc,
      facingDir,
      envMap,
      edgeRects,
      sakuraBounds,
      parkBounds,
      stationBounds,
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

    const lotBounds = scene.lotBounds;
    const loc = scene.loc;
    const envMap = scene.envMap;
    const facingDir = scene.facingDir || 'bottom';
    const horizRoad = (facingDir === 'top' || facingDir === 'bottom');
    const s2 = global.DXStage2 || null;

    const extHash = (a, b, c) => {
      let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return (h ^ (h >>> 16)) >>> 0;
    };

    const drawGrassCell = (x, y, r, c, colBase, colA, colB, flowerCol) => {
      ctx.fillStyle = colBase;
      ctx.fillRect(x, y, cs, cs);
      const u = cs / 24;
      for (let i = 0; i < 4; i++) {
        const hv = extHash(r, c, i + 11);
        const px = x + ((hv % 82) + 6) / 100 * cs;
        const py = y + (((hv >>> 7) % 82) + 6) / 100 * cs;
        ctx.fillStyle = (i === 3 && flowerCol && hv % 5 === 0) ? flowerCol : (i % 2 === 0 ? colA : colB);
        ctx.fillRect(Math.round(px), Math.round(py), Math.max(1.5, u * 1.6), Math.max(1.5, u * 1.6));
      }
    };

    const drawPlazaCell = (x, y, r, c) => {
      const u = cs / 24;
      const er = ((r % 2) + 2) % 2;
      const ec = ((c % 2) + 2) % 2;
      ctx.fillStyle = ((((r >> 1) + (c >> 1)) & 1) === 0) ? '#c4cede' : '#cbd5e1';
      ctx.fillRect(x, y, cs, cs);
      ctx.fillStyle = '#aebacc';
      if (er === 1) ctx.fillRect(x, y + cs - u, cs, u);
      if (ec === 1) ctx.fillRect(x + cs - u, y, u, cs);
    };

    const resolveRoadEdgeCell = (r, c) => {
      if (!envMap) return null;
      const inR = r >= 0 && r < gSize;
      const inC = c >= 0 && c < gSize;
      if (horizRoad && inR && !inC) {
        const edgeC = c < 0 ? 0 : gSize - 1;
        let ci = envMap.cells[r * gSize + edgeC];
        if (ci && ci.t === 'road' && ci.isCrossing) {
          for (let k = 0; k < gSize; k++) {
            const alt = envMap.cells[r * gSize + k];
            if (alt && alt.t === 'road' && !alt.isCrossing) { ci = alt; break; }
          }
        }
        return (ci && (ci.t === 'road' || ci.t === 'sidewalk')) ? ci : null;
      }
      if (!horizRoad && inC && !inR) {
        const edgeR = r < 0 ? 0 : gSize - 1;
        let ci = envMap.cells[edgeR * gSize + c];
        if (ci && ci.t === 'road' && ci.isCrossing) {
          for (let k = 0; k < gSize; k++) {
            const alt = envMap.cells[k * gSize + c];
            if (alt && alt.t === 'road' && !alt.isCrossing) { ci = alt; break; }
          }
        }
        return (ci && (ci.t === 'road' || ci.t === 'sidewalk')) ? ci : null;
      }
      return null;
    };

    const inOceanOuter = (r, c) => Boolean(loc && loc.id === 'ocean_view' && lotBounds && s2 && s2.isCellInLocationBand(r, c, loc, lotBounds));
    const inHighwayOuter = (r, c) => {
      if (!envMap || !envMap.hwBox) return false;
      const hb = envMap.hwBox;
      if (hb.horiz) return (r >= hb.r0 && r <= hb.r1) && (c < 0 || c >= gSize);
      return (c >= hb.c0 && c <= hb.c1) && (r < 0 || r >= gSize);
    };
    const inStationOuter = (r, c) => Boolean(envMap && envMap.stationNorthRows > 0 && r >= 0 && r < envMap.stationNorthRows && (c < 0 || c >= gSize));
    const inSakuraOuter = (r, c) => {
      const sb = scene.sakuraBounds;
      if (!sb || !sb.found) return false;
      if (sb.vert) return (c >= sb.minC && c <= sb.maxC) && ((sb.minR === 0 && r < 0) || (sb.maxR === gSize - 1 && r >= gSize));
      return (r >= sb.minR && r <= sb.maxR) && ((sb.minC === 0 && c < 0) || (sb.maxC === gSize - 1 && c >= gSize));
    };
    const inParkOuter = (r, c) => {
      const pb = scene.parkBounds;
      if (!pb || !pb.found) return false;
      const inHorizBand = (r >= pb.minR && r <= pb.maxR) || (pb.maxR === gSize - 1 && r >= pb.minR);
      if (inHorizBand && (c < 0 || c >= gSize)) return true;
      if (pb.maxR === gSize - 1 && r >= gSize) return true;
      if (pb.minR === 0 && r < 0 && c >= pb.minC && c <= pb.maxC) return true;
      return false;
    };

    const resolveOceanTile = (r, c) => {
      const side = (loc && loc.side) || 'south';
      if (side === 'south' && r === lotBounds.maxR + 1) return 'env_shore_south';
      if (side === 'north' && r === lotBounds.minR - 1) return 'env_shore_north';
      if (side === 'west' && c === lotBounds.minC - 1) return 'env_shore_west';
      if (side === 'east' && c === lotBounds.maxC + 1) return 'env_shore_east';
      const wave = Math.floor(now / 520 + r + c) % 2;
      return wave === 0 ? 'env_ocean_0' : 'env_ocean_1';
    };

    const isUrbanDistrict = Boolean(envMap && (envMap.locId === 'station_front' || envMap.locId === 'highway_road'));
    const visX0 = -drawX;
    const visY0 = -drawY;
    const visX1 = viewW - drawX;
    const visY1 = viewH - drawY;
    const startC = Math.floor(visX0 / cs) - 1;
    const endC = Math.ceil(visX1 / cs) + 1;
    const startR = Math.floor(visY0 / cs) - 1;
    const endR = Math.ceil(visY1 / cs) + 1;
    const u = cs / 24;

    // 1. 盤面外をボード座標系＆even-oddクリップでシームレス延長（盤面内は1pxも上書きしない）
    ctx.save();
    ctx.translate(drawX, drawY);
    ctx.beginPath();
    ctx.rect(visX0 - cs * 2, visY0 - cs * 2, (visX1 - visX0) + cs * 4, (visY1 - visY0) + cs * 4);
    ctx.rect(0, 0, boardPx, boardPx);
    ctx.clip('evenodd');

    // 1a. 外周ベース地面（道路・歩道・幹線・駅・桜・公園・海・街区）
    for (let r = startR; r <= endR; r++) {
      for (let c = startC; c <= endC; c++) {
        if (r >= 0 && r < gSize && c >= 0 && c < gSize) continue;
        const x = c * cs, y = r * cs;
        if (inOceanOuter(r, c)) {
          global.PixelAssets.drawSprite(ctx, resolveOceanTile(r, c), x, y, cs, cs);
          continue;
        }
        const roadCi = resolveRoadEdgeCell(r, c);
        if (roadCi && global.DXEnv) {
          const er = ((r % 2) + 2) % 2;
          const ec = ((c % 2) + 2) % 2;
          if (roadCi.t === 'road' && global.DXEnv.drawRoadCell) {
            global.DXEnv.drawRoadCell(ctx, x, y, cs, { outerIdx: roadCi.outerIdx, k: roadCi.k, isCrossing: false }, facingDir, er, ec);
          } else if (roadCi.t === 'sidewalk' && global.DXEnv.drawSidewalkCell) {
            global.DXEnv.drawSidewalkCell(ctx, x, y, cs, {
              isStation: roadCi.isStation,
              nearHighway: roadCi.nearHighway,
              nearSakura: roadCi.nearSakura,
              k: roadCi.k,
              isCrossing: false,
              parkJoin: roadCi.parkJoin,
              stationPromenade: roadCi.stationPromenade
            }, facingDir, er, ec);
          }
          continue;
        }
        if (inHighwayOuter(r, c)) {
          ctx.fillStyle = '#374151';
          ctx.fillRect(x, y, cs, cs);
          ctx.fillStyle = '#424d5c';
          ctx.fillRect(x + ((extHash(r, c, 3) % 14) + 3) * u, y + ((extHash(r, c, 5) % 14) + 3) * u, 2 * u, 2 * u);
          continue;
        }
        if (inStationOuter(r, c)) {
          drawPlazaCell(x, y, r, c);
          continue;
        }
        if (inSakuraOuter(r, c)) {
          drawGrassCell(x, y, r, c, '#8dc46e', '#7fb75f', '#9fd280', '#fce7f3');
          continue;
        }
        if (inParkOuter(r, c)) {
          drawGrassCell(x, y, r, c, '#6cb75c', '#5ea64e', '#7ec66d', '#fef08a');
          continue;
        }
        if (isUrbanDistrict && !(envMap && envMap.stationNorthRows > 0 && r < 0)) {
          drawPlazaCell(x, y, r, c);
        } else {
          drawGrassCell(x, y, r, c, '#93c96a', '#86bc5d', '#a3d67a', '#fde68a');
        }
      }
    }

    // 1b. 幹線道路の延長（歩道・白外線・中央オレンジ線）
    if (envMap && envMap.hwBox) {
      const hb = envMap.hwBox;
      const x0 = hb.c0 * cs, y0 = hb.r0 * cs;
      const w = (hb.c1 - hb.c0 + 1) * cs, h = (hb.r1 - hb.r0 + 1) * cs;
      const swW = (hb.sameSide && hb.depth >= 2)
        ? cs
        : (hb.depth >= 3 ? 13 * u : (hb.depth === 2 ? 6 * u : (hb.sameSide ? 10 * u : 4 * u)));
      const swSide = envMap.locSide;
      const hasMultiLane = hb.sameSide ? (hb.depth >= 3) : (hb.depth >= 2);
      if (hb.horiz) {
        const sy = swSide === 'north' ? (y0 + h - swW) : y0;
        const ry0 = swSide === 'north' ? y0 : (y0 + swW);
        const rh = Math.max(8 * u, h - swW);
        const spans = [[visX0 - cs, 0], [boardPx, visX1 + cs]];
        spans.forEach(([sx0, sx1]) => {
          if (sx1 <= sx0) return;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(sx0, sy, sx1 - sx0, swW);
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(sx0, swSide === 'north' ? sy : sy + swW - 2 * u, sx1 - sx0, 2 * u);
          ctx.fillStyle = '#e5e7eb';
          ctx.fillRect(sx0, swSide === 'north' ? ry0 + 2 * u : ry0 + rh - 4 * u, sx1 - sx0, 2 * u);
          if (hasMultiLane) {
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(sx0, ry0 + rh * 0.5 - u, sx1 - sx0, 2 * u);
          }
        });
      } else {
        const sx = swSide === 'west' ? (x0 + w - swW) : x0;
        const rx0 = swSide === 'west' ? x0 : (x0 + swW);
        const rw = Math.max(8 * u, w - swW);
        const spans = [[visY0 - cs, 0], [boardPx, visY1 + cs]];
        spans.forEach(([sy0, sy1]) => {
          if (sy1 <= sy0) return;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(sx, sy0, swW, sy1 - sy0);
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(swSide === 'west' ? sx : sx + swW - 2 * u, sy0, 2 * u, sy1 - sy0);
          ctx.fillStyle = '#e5e7eb';
          ctx.fillRect(swSide === 'west' ? rx0 + 2 * u : rx0 + rw - 4 * u, sy0, 2 * u, sy1 - sy0);
          if (hasMultiLane) {
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(rx0 + rw * 0.5 - u, sy0, 2 * u, sy1 - sy0);
          }
        });
      }
    }

    // 1c. 北駅の線路・ホーム・往来する電車の延長（boardTimeと完全同期で継ぎ目ゼロ）
    if (envMap && envMap.stationNorthRows > 0 && global.DXEnv && global.DXEnv.getTrackMetrics) {
      const rows = envMap.stationNorthRows;
      const { trackY, trackH, trackBot, hasNorthArcade } = global.DXEnv.getTrackMetrics(envMap, cs);
      const totalH = rows >= 2 ? rows * cs : (hasNorthArcade ? 0.62 * cs : cs);
      const platTopH = rows >= 2 ? Math.min(0.55 * cs, (totalH - trackBot) * 0.42) : (totalH - trackBot);
      const extSpans = [[visX0 - cs * 2, 0], [boardPx, visX1 + cs * 2]];
      extSpans.forEach(([sx0, sx1]) => {
        if (sx1 <= sx0) return;
        ctx.fillStyle = '#57534e';
        ctx.fillRect(sx0, trackY, sx1 - sx0, trackH);
        const tieStart = Math.floor(sx0 / (6 * u)) * (6 * u) + 2 * u;
        ctx.fillStyle = '#78350f';
        for (let tx = tieStart; tx < sx1; tx += 6 * u) {
          ctx.fillRect(tx, trackY + 2 * u, 3 * u, trackH - 4 * u);
        }
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(sx0, trackY + trackH * 0.28, sx1 - sx0, 2 * u);
        ctx.fillRect(sx0, trackY + trackH * 0.72, sx1 - sx0, 2 * u);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(sx0, trackBot, sx1 - sx0, Math.max(0, totalH - trackBot));
        ctx.fillStyle = '#facc15';
        ctx.fillRect(sx0, trackBot + 1.5 * u, sx1 - sx0, rows >= 2 ? 2 * u : 1.5 * u);
        if (rows >= 2) {
          const wallY = trackBot + platTopH;
          ctx.fillStyle = '#475569';
          ctx.fillRect(sx0, wallY, sx1 - sx0, Math.max(0, totalH - wallY));
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(sx0, wallY + u, sx1 - sx0, Math.max(0, totalH - wallY - 3 * u));
        }
      });

      // 電車（盤面と同じ lastBoardAt で座標を完全一致させる）
      if (scene.stationBounds && global.DXEnv.getCrossingState) {
        const px = scene.stationBounds.minC * cs;
        const pw = (scene.stationBounds.maxC - scene.stationBounds.minC + 1) * cs;
        const st = global.DXEnv.getCrossingState(scene.lastBoardAt || 0, envMap.crossingSide);
        const trainW = Math.min(pw - 0.8 * cs, 7.6 * cs);
        const homeX = px + (pw - trainW) * 0.5;
        let trainX = homeX;
        if (st.mode === 'depart') {
          const targetX = st.departRight ? (boardPx + 0.5 * cs) : (-trainW - 0.5 * cs);
          trainX = homeX + (targetX - homeX) * (st.u * st.u * 0.65 + st.u * 0.35);
        } else if (st.mode === 'arrive') {
          const startX = st.departRight ? (-trainW - 0.5 * cs) : (boardPx + 0.5 * cs);
          const easeOut = 1 - Math.pow(1 - st.u, 2.2);
          trainX = startX + (homeX - startX) * easeOut;
        }
        if (trainW >= 2.2 * cs) {
          const ty = trackY + u, th = Math.max(8 * u, trackH - 3 * u);
          const cars = trainW >= 5.4 * cs ? 3 : 2;
          const cw = (trainW - (cars - 1) * 2 * u) / cars;
          for (let i = 0; i < cars; i++) {
            const cx = trainX + i * (cw + 2 * u);
            if (i < cars - 1) {
              ctx.fillStyle = '#1e293b';
              ctx.fillRect(cx + cw, ty + 2 * u, 2 * u, th - 4 * u);
            }
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(cx, ty, cw, th);
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(cx + u, ty + u, cw - 2 * u, th - 2 * u);
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(cx + u, ty + u, cw - 2 * u, Math.max(2 * u, th * 0.34));
            ctx.fillStyle = '#64748b';
            ctx.fillRect(cx + cw * 0.35, ty + 2 * u, cw * 0.30, Math.max(2 * u, th * 0.22));
            ctx.fillStyle = '#16a34a';
            ctx.fillRect(cx + u, ty + th * 0.56, cw - 2 * u, Math.max(2, th * 0.16));
            ctx.fillStyle = '#38bdf8';
            for (let wx = cx + 3.5 * u; wx < cx + cw - 5 * u; wx += 6 * u) {
              ctx.fillRect(wx, ty + th * 0.38, 3.8 * u, th * 0.22);
            }
            if (i === 0) {
              ctx.fillStyle = '#fef08a';
              ctx.fillRect(cx + u, ty + th * 0.35, 2 * u, th * 0.35);
            }
            if (i === cars - 1) {
              ctx.fillStyle = '#fef08a';
              ctx.fillRect(cx + cw - 3 * u, ty + th * 0.35, 2 * u, th * 0.35);
            }
          }
        }
      }
    }

    // 1d. 桜並木・公園の園路／柵／樹木を盤面外へ連続延長
    if (scene.sakuraBounds && scene.sakuraBounds.found && global.DXEnv && global.DXEnv.drawTree) {
      const sb = scene.sakuraBounds;
      const px = sb.minC * cs, py = sb.minR * cs;
      const pw = (sb.maxC - sb.minC + 1) * cs, ph = (sb.maxR - sb.minR + 1) * cs;
      const rcCols = sb.maxC - sb.minC + 1, rcRows = sb.maxR - sb.minR + 1;
      const treeR = (sb.vert ? rcCols : rcRows) >= 2 ? 0.78 * cs : 0.62 * cs;
      if (!sb.vert) {
        const walkY = py + (rcRows >= 2 ? ph * 0.36 : ph * 0.5);
        const walkH = rcRows >= 2 ? 12 * u : 10 * u;
        const ty = py + (rcRows >= 2 ? ph * 0.66 : ph * 0.52);
        const spans = [[visX0 - cs * 2, 0], [boardPx, visX1 + cs * 2]];
        spans.forEach(([sx0, sx1]) => {
          if (sx1 <= sx0) return;
          ctx.fillStyle = '#dfd6cd';
          ctx.fillRect(sx0, walkY - walkH / 2, sx1 - sx0, walkH);
          ctx.fillStyle = '#c2b6aa';
          ctx.fillRect(sx0, walkY - walkH / 2, sx1 - sx0, u);
          ctx.fillRect(sx0, walkY + walkH / 2 - u, sx1 - sx0, u);
        });
        const step = 2.8 * cs;
        const i0 = Math.floor((visX0 - cs * 2) / step);
        const i1 = Math.ceil((visX1 + cs * 2) / step);
        for (let i = i0; i <= i1; i++) {
          const tx = (i + 0.5) * step;
          if (tx >= 0 && tx <= boardPx) continue;
          ctx.fillStyle = '#6b4f30';
          ctx.fillRect(tx - 5 * u, ty - 5 * u, 10 * u, 10 * u);
          global.DXEnv.drawTree(ctx, tx, ty, treeR, Math.abs(i) % 2, true);
        }
      } else {
        const walkX = px + (rcCols >= 2 ? pw * 0.34 : pw * 0.5);
        const walkW = rcCols >= 2 ? 12 * u : 10 * u;
        const tx = px + (rcCols >= 2 ? pw * 0.68 : pw * 0.54);
        const spans = [[visY0 - cs * 2, 0], [boardPx, visY1 + cs * 2]];
        spans.forEach(([sy0, sy1]) => {
          if (sy1 <= sy0) return;
          ctx.fillStyle = '#dfd6cd';
          ctx.fillRect(walkX - walkW / 2, sy0, walkW, sy1 - sy0);
          ctx.fillStyle = '#c2b6aa';
          ctx.fillRect(walkX - walkW / 2, sy0, u, sy1 - sy0);
          ctx.fillRect(walkX + walkW / 2 - u, sy0, u, sy1 - sy0);
        });
        const step = 2.8 * cs;
        const i0 = Math.floor((visY0 - cs * 2) / step);
        const i1 = Math.ceil((visY1 + cs * 2) / step);
        for (let i = i0; i <= i1; i++) {
          const ty = (i + 0.5) * step;
          if (ty >= 0 && ty <= boardPx) continue;
          ctx.fillStyle = '#6b4f30';
          ctx.fillRect(tx - 6 * u, ty - 5 * u, 12 * u, 10 * u);
          global.DXEnv.drawTree(ctx, tx, ty, treeR, Math.abs(i) % 2, true);
        }
      }
    }

    if (scene.parkBounds && scene.parkBounds.found && global.DXEnv && global.DXEnv.drawTree) {
      const pb = scene.parkBounds;
      const py = pb.minR * cs;
      const ph = (pb.maxR - pb.minR + 1) * cs;
      const rcH = pb.maxR - pb.minR + 1;
      const pathY = py + ph * (rcH >= 2 ? 0.44 : 0.52);
      const pathH = rcH >= 2 ? 14 * u : 10 * u;
      const spans = [[visX0 - cs * 2, 0], [boardPx, visX1 + cs * 2]];
      spans.forEach(([sx0, sx1]) => {
        if (sx1 <= sx0) return;
        ctx.fillStyle = '#cbb997';
        ctx.fillRect(sx0, pathY - pathH / 2, sx1 - sx0, pathH);
        ctx.fillStyle = '#e7dbc3';
        ctx.fillRect(sx0, pathY - pathH / 2 + 1.5 * u, sx1 - sx0, pathH - 3 * u);
        if (pb.minR > 0) {
          ctx.fillStyle = '#78350f';
          ctx.fillRect(sx0, py - u, sx1 - sx0, 2 * u);
          ctx.fillStyle = '#b45309';
          ctx.fillRect(sx0, py - 0.6 * u, sx1 - sx0, u);
          const p0 = Math.floor(sx0 / cs) * cs;
          ctx.fillStyle = '#451a03';
          for (let rx = p0; rx < sx1; rx += cs) {
            ctx.fillRect(rx + 3 * u, py - 2.5 * u, 2 * u, 3.8 * u);
            ctx.fillRect(rx + 15 * u, py - 2.5 * u, 2 * u, 3.8 * u);
          }
        }
      });
      const stepX = 3.0 * cs;
      const stepY = 2.8 * cs;
      const treeR = rcH >= 2 ? 0.74 * cs : 0.56 * cs;
      const maxRowY = pb.maxR === gSize - 1 ? visY1 + cs * 2 : (pb.maxR + 1) * cs;
      const ix0 = Math.floor((visX0 - cs * 2) / stepX);
      const ix1 = Math.ceil((visX1 + cs * 2) / stepX);
      for (let ty = py + ph * 0.26, row = 0; ty < maxRowY; ty += stepY, row++) {
        if (Math.abs(ty - pathY) < pathH * 0.9) ty += pathH;
        for (let ix = ix0; ix <= ix1; ix++) {
          const tx = (ix + ((row % 2) ? 0.55 : 0.15)) * stepX;
          if (tx >= -0.4 * cs && tx <= boardPx + 0.4 * cs && ty >= py - 0.4 * cs && ty <= boardPx + 0.4 * cs) continue;
          if (resolveRoadEdgeCell(Math.floor(ty / cs), Math.floor(tx / cs))) continue;
          global.DXEnv.drawTree(ctx, tx, ty, treeR, Math.abs(ix + row) % 2, false);
        }
      }
    }

    // 2. 盤面端に接して切れていた既存の民家・商店ビルをそのまま外側へ描画（ブツ切れ解消！）
    const occupiedBoxes = [];
    const outerClip = { x0: visX0 - cs * 4, x1: visX1 + cs * 4, y0: visY0 - cs * 4, y1: visY1 + cs * 4 };
    if (envMap && global.DXEnv && global.DXEnv.calcHouseBox && scene.edgeRects && scene.edgeRects.length) {
      scene.edgeRects.forEach(rect => {
        const box = global.DXEnv.calcHouseBox(rect, cs, gSize, facingDir);
        occupiedBoxes.push({ x0: box.x0 - 0.25 * cs, x1: box.x1 + 0.25 * cs, y0: box.y0 - 0.25 * cs, y1: box.y1 + 0.25 * cs });
        if (rect.type === 'house' && global.DXEnv.drawHouse) {
          global.DXEnv.drawHouse(ctx, rect, cs, envMap, { box, facingDir, clip: outerClip, skipTree: true });
        } else if (rect.type === 'shop_building' && global.DXEnv.drawShopBuilding) {
          global.DXEnv.drawShopBuilding(ctx, rect, cs, envMap, { box, facingDir, clip: outerClip, skipVending: true });
        }
      });
    }

    // 3. さらに外側の街区にも同じDXEnvの民家・商店・公園・売地・菜園・駐車場をワールド固定で配置
    if (global.DXEnv) {
      const bW = Math.round(cs * (isUrbanDistrict ? 3.8 : 4.8));
      const bH = Math.round(cs * (isUrbanDistrict ? 3.1 : 3.8));
      const stepX = bW + Math.round(cs * 0.65);
      const stepY = bH + Math.round(cs * 0.60);
      const baseSeed = (envMap && envMap.seed) || 777;

      const overlapsBox = (ax0, ay0, ax1, ay1, b) => ax0 < b.x1 && ax1 > b.x0 && ay0 < b.y1 && ay1 > b.y0;
      const hitsReservedBand = (bx, by, bw, bh) => {
        const pad = 0.14 * cs;
        const x0 = bx - pad, y0 = by - pad, x1 = bx + bw + pad, y1 = by + bh + pad;
        if (overlapsBox(x0, y0, x1, y1, { x0: 0, y0: 0, x1: boardPx, y1: boardPx })) return true;
        for (let k = 0; k < occupiedBoxes.length; k++) {
          if (overlapsBox(x0, y0, x1, y1, occupiedBoxes[k])) return true;
        }
        const c0 = Math.floor(x0 / cs), c1 = Math.floor((x1 - 1) / cs);
        const r0 = Math.floor(y0 / cs), r1 = Math.floor((y1 - 1) / cs);
        for (let rr = r0; rr <= r1; rr++) {
          for (let cc = c0; cc <= c1; cc++) {
            if (inOceanOuter(rr, cc) || resolveRoadEdgeCell(rr, cc) || inHighwayOuter(rr, cc)
              || inStationOuter(rr, cc) || inSakuraOuter(rr, cc) || inParkOuter(rr, cc)) {
              return true;
            }
          }
        }
        return false;
      };

      const bi0 = Math.floor((visX0 - bW) / stepX) - 1;
      const bi1 = Math.ceil((visX1 + bW) / stepX) + 1;
      const bj0 = Math.floor((visY0 - bH) / stepY) - 1;
      const bj1 = Math.ceil((visY1 + bH) / stepY) + 1;
      for (let bj = bj0; bj <= bj1; bj++) {
        const staggerX = (Math.abs(bj) % 2) ? Math.round(bW * 0.32) : 0;
        for (let bi = bi0; bi <= bi1; bi++) {
          const bx = bi * stepX + staggerX;
          const by = bj * stepY;
          if (bx + bW < visX0 - cs || bx > visX1 + cs || by + bH < visY0 - cs || by > visY1 + cs) continue;
          if (hitsReservedBand(bx, by, bW, bH)) continue;

          const hv = extHash(bi + baseSeed, bj * 3, 409) % 100;
          const rectId = (extHash(bi, bj, baseSeed) % 900) + 100;
          const pMap = { g: gSize, seed: baseSeed, facingDir: 'bottom' };
          const rw = bW / cs, rh = bH / cs;
          if (isUrbanDistrict && !(envMap && envMap.stationNorthRows > 0 && by + bH < 0)) {
            if (hv < 68 && global.DXEnv.drawShopBuilding) {
              const rect = { id: rectId, c: 0, r: 0, w: 4, h: 3, variant: hv % 4 };
              global.DXEnv.drawShopBuilding(ctx, rect, cs, pMap, {
                box: { x0: bx, x1: bx + bW, y0: by, y1: by + bH, hw: bW, hh: bH, px: bx, py: by, pw: bW, ph: bH },
                facingDir: 'bottom',
                clip: outerClip,
                modern: hv % 3 === 0,
                skipVending: true
              });
            } else if (hv < 84 && global.DXEnv.drawParking) {
              ctx.fillStyle = '#64748b';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawParking(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 1 }, cs, pMap);
              ctx.restore();
            } else if (hv < 94 && global.DXEnv.drawParkette) {
              ctx.fillStyle = '#7fbf63';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawParkette(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 0 }, cs, pMap);
              ctx.restore();
            } else if (global.DXEnv.drawVacant) {
              ctx.fillStyle = '#b9c97c';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawVacant(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 0 }, cs, pMap);
              ctx.restore();
            }
          } else {
            if (hv < 58 && global.DXEnv.drawHouse) {
              const rect = { id: rectId, c: 0, r: 0, w: 4, h: 4, variant: hv % 5 };
              global.DXEnv.drawHouse(ctx, rect, cs, pMap, {
                box: { x0: bx, x1: bx + bW, y0: by, y1: by + bH, hw: bW, hh: bH, px: bx, py: by, pw: bW, ph: bH },
                facingDir: 'bottom',
                facesRoad: false,
                clip: outerClip,
                skipTree: true
              });
            } else if (hv < 72 && global.DXEnv.drawParkette) {
              ctx.fillStyle = '#7fbf63';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawParkette(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 0 }, cs, pMap);
              ctx.restore();
            } else if (hv < 82 && global.DXEnv.drawVacant) {
              ctx.fillStyle = '#b9c97c';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawVacant(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 0 }, cs, pMap);
              ctx.restore();
            } else if (hv < 91 && global.DXEnv.drawGardenPlot) {
              ctx.fillStyle = '#8a6a45';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawGardenPlot(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 0 }, cs, pMap);
              ctx.restore();
            } else if (global.DXEnv.drawParking) {
              ctx.fillStyle = '#64748b';
              ctx.fillRect(bx, by, bW, bH);
              ctx.save();
              ctx.translate(bx, by);
              global.DXEnv.drawParking(ctx, { id: rectId, c: 0, r: 0, w: rw, h: rh, variant: 0 }, cs, pMap);
              ctx.restore();
            }
          }
        }
      }
    }

    // 4. 延長歩道上の街灯（自然な等間隔配置）
    if (global.DXEnv && global.DXEnv.drawLamp) {
      if (horizRoad) {
        for (let r = 0; r < gSize; r++) {
          const ciL = envMap && envMap.cells[r * gSize];
          const ciR = envMap && envMap.cells[r * gSize + gSize - 1];
          if (ciL && ciL.t === 'sidewalk') {
            for (let c = -3; c >= startC; c -= 4) {
              global.DXEnv.drawLamp(ctx, (c + 0.5) * cs, (r + 0.55) * cs, cs);
            }
          }
          if (ciR && ciR.t === 'sidewalk') {
            for (let c = gSize + 2; c <= endC; c += 4) {
              global.DXEnv.drawLamp(ctx, (c + 0.5) * cs, (r + 0.55) * cs, cs);
            }
          }
        }
      } else {
        for (let c = 0; c < gSize; c++) {
          const ciT = envMap && envMap.cells[c];
          const ciB = envMap && envMap.cells[(gSize - 1) * gSize + c];
          if (ciT && ciT.t === 'sidewalk') {
            for (let r = -3; r >= startR; r -= 4) {
              global.DXEnv.drawLamp(ctx, (c + 0.5) * cs, (r + 0.55) * cs, cs);
            }
          }
          if (ciB && ciB.t === 'sidewalk') {
            for (let r = gSize + 2; r <= endR; r += 4) {
              global.DXEnv.drawLamp(ctx, (c + 0.5) * cs, (r + 0.55) * cs, cs);
            }
          }
        }
      }
    }
    ctx.restore();

    ctx.drawImage(offscreenBoardCanvas, drawX, drawY, boardPx, boardPx);
  }

  function renderTitleBackground(now = performance.now(), force = false) {
    const canvas = document.getElementById('title-bg-canvas');
    if (!canvas) return;
    const sc = document.getElementById('screen-title');
    const viewW = (sc && sc.clientWidth > 0) ? sc.clientWidth : window.innerWidth;
    const viewH = (sc && sc.clientHeight > 0) ? sc.clientHeight : window.innerHeight;
    if (viewW <= 0 || viewH <= 0) return;

    const interval = 60;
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

  function pickRandomLogoProps() {
    const pool = TITLE_PROP_POOL.filter(id =>
      !global.PixelAssets || !global.PixelAssets.getSprite || global.PixelAssets.getSprite(id)
    );
    const src = pool.length >= 2 ? pool : TITLE_PROP_POOL;
    const idxA = Math.floor(Math.random() * src.length);
    let idxB = Math.floor(Math.random() * src.length);
    if (src.length > 1 && idxB === idxA) {
      idxB = (idxA + 1 + Math.floor(Math.random() * (src.length - 1))) % src.length;
    }
    selectedLogoProps = [src[idxA], src[idxB]];
  }

  function renderLogoProps() {
    if (!global.PixelAssets) return;
    global.PixelAssets.initAllAssets();
    const ids = ['title-logo-prop-a', 'title-logo-prop-b'];
    ids.forEach((domId, i) => {
      const c = document.getElementById(domId);
      if (!c) return;
      if (c.width !== 48 || c.height !== 48) {
        c.width = 48;
        c.height = 48;
      }
      const pctx = c.getContext('2d');
      pctx.imageSmoothingEnabled = false;
      pctx.clearRect(0, 0, 48, 48);
      const sprId = selectedLogoProps[i] || 'furn_plant';
      global.PixelAssets.drawSprite(pctx, sprId, 0, 0, 48, 48);
    });
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const LOGO_CHARS = ['マ', 'ド', 'リ', 'ビ', 'ル', 'ダ', 'ー'];
  const LOGO_LAYOUT_MAIN = {
    fontFamily: 'Dela Gothic One',
    fontSize: 37,
    navyStroke: 11.5,
    whiteStroke: 6.5,
    fillStroke: 0,
    cutWhiteStroke: 3.4,
    drawOrder: [0, 2, 4, 6, 1, 3, 5],
    xs: [60, 94, 125, 156, 190, 226, 262],
    ys: [55, 58, 54, 58, 55, 58, 56],
    rots: [-3.5, 2.5, -2.5, 2, -3, 2.5, -1.5]
  };
  const DX_BADGE_CONFIG = {
    family: 'Lilita One',
    fontSize: 27,
    dxGap: 18.8,
    centerX: 285,
    baseY: 34.5,
    rot: 8,
    layers: [
      { dy: 1.8, color: '#78350f' },
      { dy: 0.9, color: '#92400e' },
      { dy: 0,   color: '#92400e' }
    ],
    outerStroke: 6.4,
    whiteStroke: 4.1,
    innerRimColor: '#b45309',
    innerRimStroke: 0.7,
    cutWhiteStroke: 2.4
  };
  let logoSvgRendered = false;

  function createSvgGlyph(ch, x, y, rot, fontStack, fontSize) {
    const t = document.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', String(x));
    t.setAttribute('y', String(y));
    t.setAttribute('transform', `rotate(${rot} ${x} ${y - 14})`);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('font-family', fontStack);
    t.setAttribute('font-weight', '400');
    t.setAttribute('font-size', String(fontSize));
    t.style.fontFamily = fontStack;
    t.textContent = ch;
    return t;
  }

  function createStyledSvgLayer(id, dy, fill, stroke, strokeWidth, fontStack, fontSize, opacity, clipPath) {
    const g = document.createElementNS(SVG_NS, 'g');
    if (id) g.setAttribute('id', id);
    if (dy) g.setAttribute('transform', `translate(0, ${dy})`);
    g.setAttribute('text-anchor', 'middle');
    g.setAttribute('font-family', fontStack);
    g.setAttribute('font-weight', '400');
    g.setAttribute('font-size', String(fontSize));
    g.style.fontFamily = fontStack;
    g.setAttribute('fill', fill);
    if (stroke && stroke !== 'none' && strokeWidth > 0) {
      g.setAttribute('stroke', stroke);
      g.setAttribute('stroke-width', String(strokeWidth));
      g.setAttribute('stroke-linejoin', 'round');
      g.setAttribute('stroke-linecap', 'round');
      g.setAttribute('paint-order', 'stroke fill');
    } else {
      g.setAttribute('stroke', 'none');
    }
    if (opacity) g.setAttribute('opacity', opacity);
    if (clipPath) g.setAttribute('clip-path', clipPath);
    return g;
  }

  function renderDxSvgBadge(dxRoot) {
    const maskEl = document.getElementById('titleDxShimmerMask');
    const cfg = DX_BADGE_CONFIG;
    if (!dxRoot) return;

    const dxStack = `'${cfg.family}', 'Space Grotesk', 'Zen Kaku Gothic New', sans-serif`;
    const halfGap = cfg.dxGap / 2;
    const dxPositions = [
      { ch: 'D', x: cfg.centerX - halfGap, y: cfg.baseY, rot: -2 },
      { ch: 'X', x: cfg.centerX + halfGap, y: cfg.baseY + 0.5, rot: 2.5 }
    ];

    const dxGroup = document.createElementNS(SVG_NS, 'g');
    dxGroup.setAttribute('id', 'title-logo-dx-group');
    dxGroup.setAttribute('transform', `rotate(${cfg.rot} ${cfg.centerX} ${cfg.baseY - 10})`);
    dxGroup.setAttribute('font-family', dxStack);
    dxGroup.setAttribute('font-weight', '400');
    dxGroup.setAttribute('font-size', String(cfg.fontSize));
    dxGroup.style.fontFamily = dxStack;

    cfg.layers.forEach((l) => {
      const g = createStyledSvgLayer(null, l.dy, l.color, l.color, cfg.outerStroke, dxStack, cfg.fontSize);
      dxPositions.forEach((p) => {
        g.appendChild(createSvgGlyph(p.ch, p.x, p.y, p.rot, dxStack, cfg.fontSize));
      });
      dxGroup.appendChild(g);
    });

    const whiteRim = createStyledSvgLayer(null, 0, '#ffffff', '#ffffff', cfg.whiteStroke, dxStack, cfg.fontSize);
    dxPositions.forEach((p) => {
      whiteRim.appendChild(createSvgGlyph(p.ch, p.x, p.y, p.rot, dxStack, cfg.fontSize));
    });
    dxGroup.appendChild(whiteRim);

    dxPositions.forEach((p, idx) => {
      if (idx > 0) {
        const sepWhite = createStyledSvgLayer(null, 0, 'none', '#ffffff', cfg.cutWhiteStroke + cfg.innerRimStroke, dxStack, cfg.fontSize);
        sepWhite.appendChild(createSvgGlyph(p.ch, p.x, p.y, p.rot, dxStack, cfg.fontSize));
        dxGroup.appendChild(sepWhite);
      }
      const goldFace = createStyledSvgLayer(null, 0, 'url(#titleDxGoldGrad)', cfg.innerRimColor, cfg.innerRimStroke, dxStack, cfg.fontSize);
      goldFace.appendChild(createSvgGlyph(p.ch, p.x, p.y, p.rot, dxStack, cfg.fontSize));
      dxGroup.appendChild(goldFace);
    });

    if (maskEl) {
      const maskRotGroup = document.createElementNS(SVG_NS, 'g');
      maskRotGroup.setAttribute('transform', `rotate(${cfg.rot} ${cfg.centerX} ${cfg.baseY - 10})`);
      dxPositions.forEach((p) => {
        const mt = createSvgGlyph(p.ch, p.x, p.y, p.rot, dxStack, cfg.fontSize);
        mt.setAttribute('fill', '#ffffff');
        mt.setAttribute('stroke', 'none');
        maskRotGroup.appendChild(mt);
      });
      maskEl.textContent = '';
      maskEl.appendChild(maskRotGroup);

      const shimmerWrap = document.createElementNS(SVG_NS, 'g');
      shimmerWrap.setAttribute('mask', 'url(#titleDxShimmerMask)');
      const skewWrap = document.createElementNS(SVG_NS, 'g');
      skewWrap.setAttribute('transform', 'translate(242, 0) skewX(-20)');
      const shimmerRect = document.createElementNS(SVG_NS, 'rect');
      shimmerRect.setAttribute('class', 'title-logo-dx-shimmer');
      shimmerRect.setAttribute('x', '0');
      shimmerRect.setAttribute('y', '0');
      shimmerRect.setAttribute('width', '13');
      shimmerRect.setAttribute('height', '48');
      shimmerRect.setAttribute('fill', 'rgba(255, 255, 255, 0.72)');
      skewWrap.appendChild(shimmerRect);
      shimmerWrap.appendChild(skewWrap);
      dxRoot.textContent = '';
      dxRoot.appendChild(dxGroup);
      dxRoot.appendChild(shimmerWrap);
      return;
    }

    dxRoot.textContent = '';
    dxRoot.appendChild(dxGroup);
  }

  function applySvgLogoPreset() {
    const svg = document.getElementById('title-logo-svg');
    const layersRoot = document.getElementById('title-logo-layers');
    const dxRoot = document.getElementById('title-logo-dx-layer');
    if (!svg || !layersRoot) return;

    const layout = LOGO_LAYOUT_MAIN;
    const fontStack = `'${layout.fontFamily}', 'Zen Kaku Gothic New', sans-serif`;
    svg.classList.add('is-font-dela');
    svg.style.fontFamily = fontStack;

    if (logoSvgRendered && layersRoot.childElementCount > 0) return;
    logoSvgRendered = true;

    const baseLayers = [
      { id: 'shadow5', dy: 5, fill: '#0f172a', stroke: '#0f172a', strokeWidth: layout.navyStroke },
      { id: 'shadow4', dy: 4, fill: '#1e293b', stroke: '#1e293b', strokeWidth: layout.navyStroke },
      { id: 'shadow3', dy: 3, fill: '#1e293b', stroke: '#1e293b', strokeWidth: layout.navyStroke },
      { id: 'shadow2', dy: 2, fill: '#1e293b', stroke: '#1e293b', strokeWidth: layout.navyStroke },
      { id: 'shadow1', dy: 1, fill: '#1e293b', stroke: '#1e293b', strokeWidth: layout.navyStroke },
      { id: 'shadow0', dy: 0, fill: '#1e293b', stroke: '#1e293b', strokeWidth: layout.navyStroke },
      { id: 'white', dy: 0, fill: '#ffffff', stroke: '#ffffff', strokeWidth: layout.whiteStroke }
    ];

    const frag = document.createDocumentFragment();
    baseLayers.forEach((def) => {
      const g = createStyledSvgLayer(`title-layer-${def.id}`, def.dy, def.fill, def.stroke, def.strokeWidth, fontStack, layout.fontSize);
      LOGO_CHARS.forEach((ch, i) => {
        g.appendChild(createSvgGlyph(ch, layout.xs[i], layout.ys[i], layout.rots[i], fontStack, layout.fontSize));
      });
      frag.appendChild(g);
    });

    const fgGroup = createStyledSvgLayer('title-layer-fg', 0, 'none', 'none', 0, fontStack, layout.fontSize);
    layout.drawOrder.forEach((idx) => {
      const ch = LOGO_CHARS[idx];
      const x = layout.xs[idx];
      const y = layout.ys[idx];
      const rot = layout.rots[idx];
      const charGroup = document.createElementNS(SVG_NS, 'g');
      charGroup.setAttribute('data-char-idx', String(idx));

      const sep = createStyledSvgLayer(null, 0, 'none', '#ffffff', layout.cutWhiteStroke, fontStack, layout.fontSize);
      sep.appendChild(createSvgGlyph(ch, x, y, rot, fontStack, layout.fontSize));
      charGroup.appendChild(sep);

      const fillLayer = createStyledSvgLayer(null, 0, 'url(#titleLogoWarmGrad)', 'none', 0, fontStack, layout.fontSize);
      fillLayer.appendChild(createSvgGlyph(ch, x, y, rot, fontStack, layout.fontSize));
      charGroup.appendChild(fillLayer);

      const hiLayer = createStyledSvgLayer(null, 0, '#fef08a', 'none', 0, fontStack, layout.fontSize, '0.45', 'url(#titleLogoTopClip)');
      hiLayer.appendChild(createSvgGlyph(ch, x, y, rot, fontStack, layout.fontSize));
      charGroup.appendChild(hiLayer);

      fgGroup.appendChild(charGroup);
    });
    frag.appendChild(fgGroup);

    layersRoot.textContent = '';
    layersRoot.appendChild(frag);
    renderDxSvgBadge(dxRoot);
  }

  function syncSvgLogoFontFallback() {
    const svg = document.getElementById('title-logo-svg');
    if (!svg) return;
    applySvgLogoPreset();

    svg.classList.remove('is-fallback-font');
    if (document.fonts && typeof document.fonts.load === 'function') {
      document.fonts.load(`400 ${LOGO_LAYOUT_MAIN.fontSize}px "${LOGO_LAYOUT_MAIN.fontFamily}"`, 'マドリビルダー').then((faces) => {
        if (!Array.isArray(faces) || faces.length === 0) {
          const ok = typeof document.fonts.check === 'function' &&
            document.fonts.check(`400 ${LOGO_LAYOUT_MAIN.fontSize}px "${LOGO_LAYOUT_MAIN.fontFamily}"`, 'マドリビルダー');
          svg.classList.toggle('is-fallback-font', !ok);
          if (!ok) svg.style.fontFamily = "'Zen Kaku Gothic New', sans-serif";
        }
      }).catch(() => {
        svg.classList.add('is-fallback-font');
        svg.style.fontFamily = "'Zen Kaku Gothic New', sans-serif";
      });
      document.fonts.load(`400 ${DX_BADGE_CONFIG.fontSize}px "${DX_BADGE_CONFIG.family}"`, 'DX').catch(() => {});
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

    // 1. ロゴ左脇の社長マスコット（2フレーム待機アニメ）
    const mCanvas = document.getElementById('title-logo-mascot');
    if (mCanvas) {
      const size = 48;
      if (mCanvas.width !== size || mCanvas.height !== size) {
        mCanvas.width = size;
        mCanvas.height = size;
      }
      const mctx = mCanvas.getContext('2d');
      mctx.imageSmoothingEnabled = false;
      mctx.clearRect(0, 0, size, size);
      const frame = Math.floor(now / 420) % 2;
      global.PixelAssets.drawSprite(mctx, `${bossSpr}_${frame}`, 0, 0, size, size);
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

      const WALK_CYCLE = [1, 0, 2, 0];
      const sprSize = Math.min(34, pH);
      const span = pW + sprSize * 2;
      PARADE_ACTORS.forEach((act, idx) => {
        const rawX = ((now * act.speed + act.offset * span) % span);
        const x = act.dir > 0 ? (rawX - sprSize) : (pW - rawX);
        const stepMs = Math.max(120, Math.round(170 * (0.025 / act.speed)));
        const frame = WALK_CYCLE[(Math.floor(now / stepMs) + idx) % 4];
        const dirName = act.dir > 0 ? 'right' : 'left';
        const sprId = global.PixelAssets.getSprite(`${act.spr}_${dirName}_${frame}`)
          ? `${act.spr}_${dirName}_${frame}`
          : `${act.spr}_${frame % 2}`;
        const y = pH - sprSize + 2;

        global.PixelAssets.drawSprite(pctx, sprId, x, y, sprSize, sprSize);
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

  function openContinueModal() {
    if (!deps) return;
    const modal = document.getElementById('title-continue-modal');
    if (!modal) return;
    const gs = deps.getGameState ? deps.getGameState() : null;
    if (!gs) return;

    const coName = gs.companyName || '焼飯不動産';
    const offLv = (gs.company && typeof gs.company.officeLevel === 'number') ? gs.company.officeLevel : 0;
    const rankInfo = (typeof deps.getOfficeRankInfo === 'function') ? deps.getOfficeRankInfo(offLv) : null;
    const rankLabel = rankInfo && rankInfo.name
      ? `Rank ${offLv + 1}・${rankInfo.name}`
      : `Rank ${offLv + 1}`;
    const monthStr = deps.formatCalendarMonth ? deps.formatCalendarMonth(gs.month || 1) : `${gs.month || 1}ヶ月目`;
    const staffCount = (gs.company && Array.isArray(gs.company.hiredStaff)) ? gs.company.hiredStaff.length : 0;
    const propCount = Array.isArray(gs.properties) ? gs.properties.filter(p => p && !p.sold).length : 0;
    const fin = (typeof deps.getFinanceSummary === 'function') ? deps.getFinanceSummary() : null;
    const fundsVal = Number(gs.funds || 0);
    const netInc = fin ? Number(fin.netIncome || 0) : 0;

    const cFound = deps.getComboFound
      ? deps.getComboFound()
      : (Array.isArray(gs.discovered?.combos) ? gs.discovered.combos.length : 0);
    const fFound = deps.getFurnitureFound
      ? deps.getFurnitureFound()
      : (Array.isArray(gs.discovered?.furniture) ? gs.discovered.furniture.length : 0);
    const cTot = deps.getComboTotal ? deps.getComboTotal() : 46;
    const fTot = deps.getFurnitureTotal ? deps.getFurnitureTotal() : 78;

    const nameEl = document.getElementById('tcm-co-name');
    const rankEl = document.getElementById('tcm-rank-badge');
    const metaEl = document.getElementById('tcm-meta-line');
    const fundsEl = document.getElementById('tcm-funds');
    const incomeEl = document.getElementById('tcm-income');
    const propsEl = document.getElementById('tcm-props');
    const recEl = document.getElementById('tcm-records');
    const resumeEl = document.getElementById('tcm-resume-pill');

    if (nameEl) nameEl.textContent = gs.hasCleared ? `👑 ${coName}` : coName;
    if (rankEl) rankEl.textContent = rankLabel;
    if (metaEl) metaEl.textContent = `${monthStr}｜社員 ${staffCount}人`;
    if (fundsEl) fundsEl.textContent = `${fundsVal.toFixed(1)}万`;
    if (incomeEl) {
      incomeEl.textContent = `${netInc >= 0 ? '+' : ''}${netInc.toFixed(1)}万/月`;
      incomeEl.style.color = netInc >= 0 ? '#059669' : '#e11d48';
    }
    if (propsEl) propsEl.textContent = `${propCount}棟`;
    if (recEl) recEl.textContent = `${cFound + fFound}/${cTot + fTot}`;
    if (resumeEl) {
      resumeEl.style.display = (gs.activeBuild && gs.activeBuild.stage) ? 'flex' : 'none';
    }

    modal.style.display = 'flex';
  }

  function closeContinueModal() {
    const modal = document.getElementById('title-continue-modal');
    if (modal) modal.style.display = 'none';
  }

  function syncMenuUI() {
    if (!deps) return;
    const gs = deps.getGameState();
    const hasSave = Boolean(deps.hasPlayableSave && deps.hasPlayableSave());

    const iconPrim = document.getElementById('icon-title-primary');
    const labelPrim = document.getElementById('label-title-primary');
    const iconLeft = document.getElementById('icon-title-sec-left');
    const labelLeft = document.getElementById('label-title-sec-left');
    const recPill = document.getElementById('title-records-pill');

    if (hasSave && gs) {
      if (iconPrim) iconPrim.className = 'ph-fill ph-play';
      if (labelPrim) labelPrim.textContent = 'つづきから';
      if (iconLeft) iconLeft.className = 'ph-bold ph-arrow-counter-clockwise';
      if (labelLeft) labelLeft.textContent = 'はじめから';
    } else {
      if (iconPrim) iconPrim.className = 'ph-fill ph-play';
      if (labelPrim) labelPrim.textContent = 'はじめから';
      if (iconLeft) iconLeft.className = 'ph-bold ph-book-open-text';
      if (labelLeft) labelLeft.textContent = '遊び方';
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
      if (e.target.closest('button, a, input, select, .title-bottom-dock, .title-modal-overlay')) return;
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
        openContinueModal();
      } else {
        if (typeof deps.onStartNew === 'function') deps.onStartNew();
      }
    });

    document.getElementById('btn-title-continue-confirm')?.addEventListener('click', () => {
      if (!deps) return;
      if (typeof deps.initAudio === 'function') deps.initAudio();
      if (typeof deps.playSound === 'function') deps.playSound('tap');
      closeContinueModal();
      if (typeof deps.onContinue === 'function') deps.onContinue();
    });

    document.getElementById('btn-title-continue-cancel')?.addEventListener('click', () => {
      if (deps && typeof deps.initAudio === 'function') deps.initAudio();
      if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
      closeContinueModal();
    });

    document.getElementById('btn-close-title-continue')?.addEventListener('click', () => {
      if (deps && typeof deps.initAudio === 'function') deps.initAudio();
      if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
      closeContinueModal();
    });

    document.getElementById('title-continue-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'title-continue-modal') {
        if (deps && typeof deps.initAudio === 'function') deps.initAudio();
        if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
        closeContinueModal();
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

    if (document.fonts && document.fonts.ready && !logoCacheReady) {
      logoCacheReady = true;
      syncSvgLogoFontFallback();
      document.fonts.ready.then(() => {
        syncSvgLogoFontFallback();
      });
    }

    window.addEventListener('resize', () => {
      onResize();
    });
  }

  function onResize() {
    if (!deps || !isTitleVisible()) return;
    lastBgRenderAt = 0;
    syncSvgLogoFontFallback();
    renderLogoProps();
    renderTitleBackground(performance.now(), true);
    renderMascotAndParade(performance.now());
  }

  function refresh() {
    if (!deps) return;
    isPeekMode = false;
    closeContinueModal();
    setOfficeBackdrop();
    pickRandomLogoProps();
    syncMenuUI();
    if (isTitleVisible()) {
      syncSvgLogoFontFallback();
      renderLogoProps();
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
    onResize,
    startLoop,
    stopLoop,
    syncMenuUI,
    syncSoundIcon
  };
})(window);
