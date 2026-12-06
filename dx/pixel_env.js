'use strict';
/**
 * pixel_env.js
 * 完成図（家具付／空室／内見ツアー／チラシ）用の外構・周辺環境描画モジュール
 * - 隣家：プレイヤー物件と同等スケール（約5.5×4.6マス）で画面端に見切れ配置（小型ミニチュア家は作らない）
 * - 車・駐車場：1台＝約1×2マスの実車サイズ（道路走行・幹線道路・駐車場で共通スケール）
 * - 立地別シーン：駅前（線路＋ホーム＋電車＋ロータリー）／桜並木（大桜＋石畳遊歩道）／公園（連続園路＋大木＋花壇）
 * - 道路交差角は前面道路を自然に貫通させ、パズル中盤面には適用しない
 */
(function (global) {
  const TY = () => (typeof T !== 'undefined' ? T : { OBSTACLE: 'obstacle', EMPTY: 'empty', GARDEN: 'garden', ENTRANCE: 'entrance' });

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  const rnd = (seed, ...p) => hash(`${seed}|${p.join('|')}`);

  function fr(ctx, x, y, w, h, col) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.ceil(x + w), y1 = Math.ceil(y + h);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.fillStyle = col;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  function dot(ctx, x, y, s, col) { fr(ctx, x, y, s, s, col); }
  function circle(ctx, cx, cy, r, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ============================================================
     1. 外構マップ生成（盤面シグネチャでキャッシュ）
  ============================================================ */
  let cacheKey = '';
  let cacheMap = null;

  function computeBounds(grid, tt) {
    const g = grid.length;
    let minR = g, maxR = -1, minC = g, maxC = -1;
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (cell && cell.type !== tt.OBSTACLE) {
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    if (maxR < 0) return { minR: 1, maxR: g - 2, minC: 1, maxC: g - 2 };
    return { minR, maxR, minC, maxC };
  }

  function splitRect(rc, seed) {
    if (rc.w > 6 || rc.h > 6) {
      const out0 = splitRectOnce(rc, seed);
      if (out0.length === 1) return out0;
      return out0.flatMap(s => splitRect(s, seed));
    }
    return [rc];
  }

  function splitRectOnce(rc, seed) {
    const out = [];
    const long = rc.w >= rc.h ? 'w' : 'h';
    const len = rc[long];
    if (len <= 6) return [rc];
    const sizes = [5, 4, 6, 4, 5];
    let pos = 0, i = 0;
    while (pos < len) {
      let s = sizes[(rnd(seed, rc.r, rc.c, i) + i) % sizes.length];
      const rem = len - pos;
      if (rem <= 6) {
        s = rem;
      } else if (rem - s < 2) {
        s = Math.max(2, rem - 2);
      }
      out.push(long === 'w'
        ? { r: rc.r, c: rc.c + pos, w: s, h: rc.h }
        : { r: rc.r + pos, c: rc.c, w: rc.w, h: s });
      pos += s;
      i++;
    }
    return out;
  }

  // 隣家の実サイズ（外周見切れ込み）を事前判定し、ミニチュア家を防ぐ
  function calcHouseBox(rect, cs, g0, fd) {
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const mSide = 0.22 * cs, mFront = 0.36 * cs, mBack = 0.18 * cs;
    const bleed = 3.2 * cs;
    let x0 = (rect.c === 0) ? -bleed : (px + mSide);
    let x1 = (rect.c + rect.w === g0) ? (g0 * cs + bleed) : (px + pw - mSide);
    let y0 = (rect.r === 0) ? -bleed : (py + mBack);
    let y1 = (rect.r + rect.h === g0) ? (g0 * cs + bleed) : (py + ph - mBack);
    if (fd === 'bottom' && rect.r + rect.h < g0) y1 = py + ph - mFront;
    if (fd === 'top' && rect.r > 0) y0 = py + mFront;
    if (fd === 'right' && rect.c + rect.w < g0) x1 = px + pw - mFront;
    if (fd === 'left' && rect.c > 0) x0 = px + mFront;

    const capW = 6.0 * cs, capH = 4.2 * cs;
    if (x1 - x0 > capW) {
      if (rect.c === 0) x0 = x1 - capW;
      else if (rect.c + rect.w === g0) x1 = x0 + capW;
      else { const cx = (x0 + x1) / 2; x0 = cx - capW / 2; x1 = cx + capW / 2; }
    }
    if (y1 - y0 > capH) {
      if (rect.r === 0) y0 = y1 - capH;
      else if (rect.r + rect.h === g0) y1 = y0 + capH;
      else { const cy = (y0 + y1) / 2; y0 = cy - capH / 2; y1 = cy + capH / 2; }
    }
    return { x0, x1, y0, y1, hw: x1 - x0, hh: y1 - y0, px, py, pw, ph };
  }

  function pickType(rc, seed, g, fd, isStation) {
    if (Math.min(rc.w, rc.h) === 1) {
      if (isStation) return { type: 'strip', variant: 'hedge' };
      const v = rnd(seed, 'strip', rc.r, rc.c) % 3;
      return { type: 'strip', variant: ['hedge', 'wall', 'pole'][v] };
    }
    if (isStation) {
      if (rc.w >= 2 && rc.h >= 2) {
        return (rnd(seed, 'st_in', rc.r, rc.c) % 2 === 0)
          ? { type: 'parking', variant: 0 }
          : { type: 'station_pocket', variant: 0 };
      }
      return { type: 'station_pocket', variant: 0 };
    }
    const touchesEdge = rc.r === 0 || rc.c === 0 || rc.r + rc.h === g || rc.c + rc.w === g;
    const box = calcHouseBox(rc, 24, g, fd);
    const canBeHouse = touchesEdge && box.hw >= 4.0 * 24 && box.hh >= 3.3 * 24;
    const canBeParking = rc.w >= 2 && rc.h >= 2;

    const v = rnd(seed, 'type', rc.r, rc.c) % 100;
    if (canBeHouse) {
      if (v < 58) return { type: 'house', variant: rnd(seed, 'hv', rc.r, rc.c) % 5 };
      if (canBeParking && v < 72) return { type: 'parking', variant: 0 };
      if (v < 86) return { type: 'parkette', variant: 0 };
      if (v < 94) return { type: 'vacant', variant: 0 };
      return { type: 'garden', variant: 0 };
    }
    if (canBeParking && v < 26) return { type: 'parking', variant: 0 };
    if (v < 56) return { type: 'parkette', variant: 0 };
    if (v < 78) return { type: 'vacant', variant: 0 };
    return { type: 'garden', variant: 0 };
  }

  function getExteriorMap(grid, opts) {
    const tt = TY();
    const g = grid.length;
    const facingDir = opts.facingDir || 'bottom';
    const stageObj = opts.stageObj || null;
    const loc = stageObj && stageObj.location ? stageObj.location : null;
    const locId = loc ? loc.id : '';
    const locSide = loc ? loc.side : '';
    const seed = `${stageObj && stageObj.lotType || ''}|${stageObj && stageObj.client && stageObj.client.name || ''}|${stageObj && stageObj.id || ''}|${stageObj && stageObj.seed || ''}`;
    const bounds = opts.lotBounds || computeBounds(grid, tt);
    const isBand = opts.isInBand || (() => false);

    let sig = `${seed}#${facingDir}#${locId}:${locSide}#${bounds.minR},${bounds.maxR},${bounds.minC},${bounds.maxC}#`;
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        sig += (!cell || cell.type !== tt.OBSTACLE) ? '0' : (isBand(r, c) ? '2' : '1');
      }
    }
    if (cacheMap && cacheKey === sig) return cacheMap;

    const map = {
      g, facingDir, bounds, seed, locId, locSide,
      cells: new Array(g * g).fill(null),
      rects: [],
      locRects: [],
      entrances: [],
      stationSide: null
    };

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (cell && cell.type === tt.ENTRANCE) map.entrances.push({ r, c });
      }
    }

    // 駅前立地：どの辺に「駅ホーム・線路」を置くか決定（玄関向きと反対/別の最も深い辺）
    if (locId === 'station_front') {
      const depths = [
        { side: 'top',    d: bounds.minR },
        { side: 'bottom', d: g - 1 - bounds.maxR },
        { side: 'left',   d: bounds.minC },
        { side: 'right',  d: g - 1 - bounds.maxC }
      ].filter(x => x.d >= 1);
      const nonFront = depths.filter(x => x.side !== facingDir);
      nonFront.sort((a, b) => b.d - a.d);
      map.stationSide = (nonFront[0] && nonFront[0].side) || (depths[0] && depths[0].side) || 'top';
    }

    const frontInfo = (r, c) => {
      if (facingDir === 'bottom' && r > bounds.maxR) return { dist: r - bounds.maxR, n: g - 1 - bounds.maxR, along: c };
      if (facingDir === 'top' && r < bounds.minR) return { dist: bounds.minR - r, n: bounds.minR, along: c };
      if (facingDir === 'right' && c > bounds.maxC) return { dist: c - bounds.maxC, n: g - 1 - bounds.maxC, along: r };
      if (facingDir === 'left' && c < bounds.minC) return { dist: bounds.minC - c, n: bounds.minC, along: r };
      return null;
    };
    const entAlong = new Set(map.entrances.map(e => (facingDir === 'bottom' || facingDir === 'top') ? e.c : e.r));

    // 外周に接しない閉じた障害物領域（ロの字の中庭など）
    const enclosed = new Array(g * g).fill(false);
    {
      const seen = new Array(g * g).fill(false);
      for (let sr = 0; sr < g; sr++) {
        for (let sc = 0; sc < g; sc++) {
          const sc0 = grid[sr] && grid[sr][sc];
          if (!sc0 || sc0.type !== tt.OBSTACLE || seen[sr * g + sc]) continue;
          const comp = [];
          let touches = false;
          const stack = [[sr, sc]];
          seen[sr * g + sc] = true;
          while (stack.length) {
            const [cr, cc] = stack.pop();
            comp.push(cr * g + cc);
            if (cr === 0 || cc === 0 || cr === g - 1 || cc === g - 1) touches = true;
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
              const nr = cr + dr, nc = cc + dc;
              if (nr < 0 || nr >= g || nc < 0 || nc >= g || seen[nr * g + nc]) return;
              const nb = grid[nr] && grid[nr][nc];
              if (nb && nb.type === tt.OBSTACLE) { seen[nr * g + nc] = true; stack.push([nr, nc]); }
            });
          }
          if (!touches) comp.forEach(i => { enclosed[i] = true; });
        }
      }
    }

    const groundMask = new Array(g * g).fill(false);
    const locMask = new Array(g * g).fill(false);
    const keepLegacyBand = (locId === 'ocean_view' || locId === 'highway_road');

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (!cell || cell.type !== tt.OBSTACLE) continue;
        const inBand = isBand(r, c);
        if (keepLegacyBand && inBand) continue;

        const f = frontInfo(r, c);
        const parkBlocksFront = (locId === 'park_south' && facingDir === 'bottom' && f && (f.n === 1 || f.dist >= 2));
        // 桜並木・公園角の交差は前面道路を自然に貫通（南公園×南向き玄関のみ歩道から公園へ接続）
        if (f && (!inBand || !parkBlocksFront)) {
          const kind = (f.n === 1 || f.dist === 1) ? 'sidewalk' : 'road';
          map.cells[r * g + c] = {
            t: kind,
            outerIdx: f.n - f.dist,
            k: Math.max(0, f.n - 1),
            along: f.along,
            aligned: kind === 'sidewalk' && entAlong.has(f.along),
            nearSakura: locId === 'sakura_alley',
            isStation: locId === 'station_front'
          };
        } else if (inBand && (locId === 'sakura_alley' || locId === 'park_south' || locId === 'station_front')) {
          const kind = locId === 'sakura_alley' ? 'loc_sakura' : (locId === 'park_south' ? 'loc_park' : 'loc_station');
          map.cells[r * g + c] = { t: kind };
          locMask[r * g + c] = true;
        } else {
          groundMask[r * g + c] = true;
        }
      }
    }

    const extractRects = (mask) => {
      const out = [];
      const used = new Array(g * g).fill(false);
      for (let r = 0; r < g; r++) {
        for (let c = 0; c < g; c++) {
          if (!mask[r * g + c] || used[r * g + c]) continue;
          let w = 1;
          while (c + w < g && mask[r * g + c + w] && !used[r * g + c + w]) w++;
          let h = 1;
          outer: while (r + h < g) {
            for (let k = 0; k < w; k++) {
              if (!mask[(r + h) * g + c + k] || used[(r + h) * g + c + k]) break outer;
            }
            h++;
          }
          for (let rr = 0; rr < h; rr++) for (let cc = 0; cc < w; cc++) used[(r + rr) * g + c + cc] = true;
          out.push({ r, c, w, h });
        }
      }
      return out;
    };

    extractRects(locMask).forEach(rc => {
      map.locRects.push({ ...rc, id: map.locRects.length });
    });

    let parkingCount = 0;
    extractRects(groundMask).forEach(rc => {
      splitRect(rc, seed).forEach(sub => {
        let t = enclosed[sub.r * g + sub.c]
          ? { type: 'courtyard', variant: 0 }
          : pickType(sub, seed, g, facingDir, locId === 'station_front');
        if (t.type === 'parking') {
          if (parkingCount >= 2) t = { type: 'parkette', variant: 0 };
          else parkingCount++;
        }
        const rect = { ...sub, ...t, id: map.rects.length };
        map.rects.push(rect);
        for (let rr = 0; rr < sub.h; rr++) {
          for (let cc = 0; cc < sub.w; cc++) {
            map.cells[(sub.r + rr) * g + sub.c + cc] = { t: 'ground', rect };
          }
        }
      });
    });

    cacheKey = sig;
    cacheMap = map;
    return map;
  }

  /* ============================================================
     2. セル単位の地面タイル
  ============================================================ */
  function speckle(ctx, x, y, cs, r, c, cols, n, salt) {
    for (let i = 0; i < n; i++) {
      const hv = rnd('sp', r, c, i, salt);
      const px = x + ((hv % 22) / 24) * cs;
      const py = y + (((hv >>> 6) % 22) / 24) * cs;
      dot(ctx, px, py, Math.max(1, cs / 24), cols[hv % cols.length]);
    }
  }

  function drawRoadCell(ctx, x, y, cs, cellInfo, facingDir, r, c) {
    const horiz = (facingDir === 'top' || facingDir === 'bottom');
    const u = cs / 24;
    fr(ctx, x, y, cs, cs, '#4b5563');
    speckle(ctx, x, y, cs, r, c, ['#566170', '#414b59'], 4, 1);
    const inner = cellInfo.outerIdx === cellInfo.k - 1;
    const outer = cellInfo.outerIdx === 0;
    const gut = 3 * u;
    if (inner) {
      if (facingDir === 'bottom') fr(ctx, x, y, cs, gut, '#6b7280');
      if (facingDir === 'top') fr(ctx, x, y + cs - gut, cs, gut, '#6b7280');
      if (facingDir === 'right') fr(ctx, x, y, gut, cs, '#6b7280');
      if (facingDir === 'left') fr(ctx, x + cs - gut, y, gut, cs, '#6b7280');
    }
    if (outer) {
      const ln = 2 * u;
      if (facingDir === 'bottom') fr(ctx, x, y + cs - 5 * u, cs, ln, '#e5e7eb');
      if (facingDir === 'top') fr(ctx, x, y + 3 * u, cs, ln, '#e5e7eb');
      if (facingDir === 'right') fr(ctx, x + cs - 5 * u, y, ln, cs, '#e5e7eb');
      if (facingDir === 'left') fr(ctx, x + 3 * u, y, ln, cs, '#e5e7eb');
    }
    const mid = Math.floor((cellInfo.k - 1) / 2);
    if (cellInfo.k >= 3 && cellInfo.outerIdx === mid) {
      if (horiz) {
        fr(ctx, x + 2 * u, y + 11 * u, 8 * u, 2 * u, '#facc15');
        fr(ctx, x + 14 * u, y + 11 * u, 8 * u, 2 * u, '#facc15');
      } else {
        fr(ctx, x + 11 * u, y + 2 * u, 2 * u, 8 * u, '#facc15');
        fr(ctx, x + 11 * u, y + 14 * u, 2 * u, 8 * u, '#facc15');
      }
    }
  }

  function drawSidewalkCell(ctx, x, y, cs, cellInfo, facingDir, r, c) {
    const u = cs / 24;
    const base = cellInfo.isStation ? '#cbd5e1' : (cellInfo.nearSakura ? '#ded6dc' : '#d9d5cc');
    const line = cellInfo.isStation ? '#94a3b8' : (cellInfo.nearSakura ? '#cbc0c8' : '#c8c3b8');
    fr(ctx, x, y, cs, cs, base);
    if (cellInfo.isStation && ((r + c) % 2 === 0)) {
      fr(ctx, x, y, cs, cs, '#c3cddb');
    }
    fr(ctx, x, y + 11 * u, cs, u, line);
    fr(ctx, x + 11 * u, y, u, cs, line);
    speckle(ctx, x, y, cs, r, c, ['#e8e5de', '#cfcabf'], 2, 2);
    const cb = 3 * u;
    const edge = cellInfo.k >= 1 ? '#9ca3af' : '#94a3b8';
    if (facingDir === 'bottom') { fr(ctx, x, y + cs - cb, cs, cb, edge); fr(ctx, x, y + cs - cb, cs, u, '#e5e7eb'); }
    if (facingDir === 'top') { fr(ctx, x, y, cs, cb, edge); fr(ctx, x, y + cb - u, cs, u, '#e5e7eb'); }
    if (facingDir === 'right') { fr(ctx, x + cs - cb, y, cb, cs, edge); fr(ctx, x + cs - cb, y, u, cs, '#e5e7eb'); }
    if (facingDir === 'left') { fr(ctx, x, y, cb, cs, edge); fr(ctx, x + cb - u, y, u, cs, '#e5e7eb'); }
  }

  function drawGroundBase(ctx, x, y, cs, rect, r, c) {
    const u = cs / 24;
    if (rect.type === 'parking') {
      fr(ctx, x, y, cs, cs, '#64748b');
      speckle(ctx, x, y, cs, r, c, ['#758499', '#566376'], 5, 3);
    } else if (rect.type === 'vacant') {
      fr(ctx, x, y, cs, cs, '#b9c97c');
      speckle(ctx, x, y, cs, r, c, ['#a8b96a', '#c9d68c', '#a48a5a'], 7, 4);
      if (rnd('vc', r, c, rect.id) % 3 === 0) fr(ctx, x + 6 * u, y + 8 * u, 9 * u, 5 * u, '#b49a69');
    } else if (rect.type === 'courtyard' || rect.type === 'parkette') {
      fr(ctx, x, y, cs, cs, '#7fbf63');
      speckle(ctx, x, y, cs, r, c, ['#73b258', '#92cf74', '#fde68a'], 6, 8);
    } else if (rect.type === 'station_pocket') {
      fr(ctx, x, y, cs, cs, '#cbd5e1');
      if (((r >> 1) + (c >> 1)) % 2 === 0) fr(ctx, x, y, cs, cs, '#c4cede');
      if (r % 2 === 1) fr(ctx, x, y + cs - u, cs, u, '#aebacc');
      if (c % 2 === 1) fr(ctx, x + cs - u, y, u, cs, '#aebacc');
    } else if (rect.type === 'garden') {
      fr(ctx, x, y, cs, cs, '#8a6a45');
      speckle(ctx, x, y, cs, r, c, ['#7a5d3b', '#9a7a52'], 5, 5);
    } else {
      fr(ctx, x, y, cs, cs, '#93c96a');
      speckle(ctx, x, y, cs, r, c, ['#86bc5d', '#a3d67a', '#fde68a'], 6, 6);
    }
  }

  function drawGroundCell(ctx, map, r, c, x, y, cs, timeMs) {
    const cellInfo = map.cells[r * map.g + c];
    if (!cellInfo) return false;
    if (cellInfo.t === 'road') { drawRoadCell(ctx, x, y, cs, cellInfo, map.facingDir, r, c); return true; }
    if (cellInfo.t === 'sidewalk') { drawSidewalkCell(ctx, x, y, cs, cellInfo, map.facingDir, r, c); return true; }
    if (cellInfo.t === 'ground') { drawGroundBase(ctx, x, y, cs, cellInfo.rect, r, c); return true; }
    if (cellInfo.t === 'loc_sakura') {
      const u = cs / 24;
      fr(ctx, x, y, cs, cs, '#8dc46e');
      speckle(ctx, x, y, cs, r, c, ['#7fb75f', '#9fd280', '#fce7f3'], 5, 11);
      if (c > 0 && map.cells[r * map.g + c - 1]?.t !== 'loc_sakura') fr(ctx, x, y, 1.5 * u, cs, '#c5bbb2');
      if (c + 1 < map.g && map.cells[r * map.g + c + 1]?.t !== 'loc_sakura') fr(ctx, x + cs - 1.5 * u, y, 1.5 * u, cs, '#c5bbb2');
      if (r > 0 && map.cells[(r - 1) * map.g + c]?.t !== 'loc_sakura') fr(ctx, x, y, cs, 1.5 * u, '#c5bbb2');
      if (r + 1 < map.g && map.cells[(r + 1) * map.g + c]?.t !== 'loc_sakura') fr(ctx, x, y + cs - 1.5 * u, cs, 1.5 * u, '#c5bbb2');
      return true;
    }
    if (cellInfo.t === 'loc_park') {
      const u = cs / 24;
      fr(ctx, x, y, cs, cs, '#6cb75c');
      speckle(ctx, x, y, cs, r, c, ['#5ea64e', '#7ec66d', '#fef08a'], 5, 12);
      if (r > 0 && map.cells[(r - 1) * map.g + c]?.t !== 'loc_park') {
        fr(ctx, x, y, cs, 2.5 * u, '#b8ab96');
        fr(ctx, x, y, cs, u, '#8c765a');
      }
      return true;
    }
    if (cellInfo.t === 'loc_station') {
      const u = cs / 24;
      fr(ctx, x, y, cs, cs, '#cbd5e1');
      if (((r >> 1) + (c >> 1)) % 2 === 0) fr(ctx, x, y, cs, cs, '#c4cede');
      if (r % 2 === 1) fr(ctx, x, y + cs - u, cs, u, '#aebacc');
      if (c % 2 === 1) fr(ctx, x + cs - u, y, u, cs, '#aebacc');
      speckle(ctx, x, y, cs, r, c, ['#dde4ee', '#b7c2d0'], 3, 13);
      return true;
    }
    return false;
  }

  /* ============================================================
     3. 敷地内の余り敷地（砂利）バリエーション
  ============================================================ */
  function drawLotCell(ctx, map, r, c, x, y, cs) {
    const u = cs / 24;
    const hv = rnd(map.seed, 'lot', r, c) % 100;
    fr(ctx, x, y, cs, cs, '#d6dde7');
    fr(ctx, x, y + cs - u, cs, u, '#c8d1de');
    fr(ctx, x + cs - u, y, u, cs, '#c8d1de');
    speckle(ctx, x, y, cs, r, c, ['#a3b0c2', '#e6ebf2', '#bcc7d6'], 8, 7);
    if (hv < 18) {
      dot(ctx, x + 5 * u, y + 15 * u, 2 * u, '#65a30d');
      dot(ctx, x + 6 * u, y + 13 * u, u, '#84cc16');
      dot(ctx, x + 7 * u, y + 15 * u, u, '#65a30d');
      dot(ctx, x + 16 * u, y + 7 * u, 2 * u, '#84cc16');
      dot(ctx, x + 17 * u, y + 5 * u, u, '#65a30d');
    } else if (hv < 28) {
      fr(ctx, x + 4 * u, y + 5 * u, 9 * u, 6 * u, '#e5e9f0');
      fr(ctx, x + 4 * u, y + 11 * u, 9 * u, u, '#b7c2d2');
      fr(ctx, x + 13 * u, y + 13 * u, 7 * u, 6 * u, '#e9edf3');
      fr(ctx, x + 13 * u, y + 19 * u, 7 * u, u, '#b7c2d2');
    } else if (hv < 36) {
      fr(ctx, x + 6 * u, y + 7 * u, 5 * u, u, '#b0bccd');
      fr(ctx, x + 10 * u, y + 8 * u, u, 5 * u, '#b0bccd');
    }
  }

  /* ============================================================
     4. 2.5D 共通パーツ（木・桜・実車・ベンチ・街灯・駅）
  ============================================================ */
  const ROOFS = [
    { hi: '#e2674a', lo: '#b8442c', rim: '#7f2d1c' },
    { hi: '#5b8def', lo: '#3a63c0', rim: '#243f80' },
    { hi: '#7a8798', lo: '#566273', rim: '#35404d' },
    { hi: '#4fb46a', lo: '#2f8a49', rim: '#1d5a30' },
    { hi: '#c9884a', lo: '#9a6330', rim: '#5f3a17' }
  ];

  function drawTree(ctx, cx, cy, r, tone, blossom = false) {
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.62, r * 0.72, r * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();
    const tw = Math.max(3, r * 0.36);
    const th = Math.max(3, r * 0.56);
    fr(ctx, cx - tw / 2, cy + r * 0.08, tw, th, '#7c4a26');
    fr(ctx, cx, cy + r * 0.08, tw / 2, th, '#5c371e');
    const cr = r * 0.88;
    const ccy = cy - r * 0.16;
    if (blossom) {
      circle(ctx, cx, ccy, cr, '#be185d');
      circle(ctx, cx, ccy - cr * 0.05, cr * 0.88, '#f472b6');
      circle(ctx, cx - cr * 0.25, ccy + cr * 0.08, cr * 0.48, '#f472b6');
      circle(ctx, cx + cr * 0.26, ccy + cr * 0.06, cr * 0.44, '#ec4899');
      circle(ctx, cx - cr * 0.14, ccy - cr * 0.24, cr * 0.62, '#f9a8d4');
      dot(ctx, cx - cr * 0.36, ccy - cr * 0.42, Math.max(2, r * 0.20), '#fce7f3');
      dot(ctx, cx + cr * 0.14, ccy - cr * 0.28, Math.max(2, r * 0.16), '#fce7f3');
    } else {
      circle(ctx, cx, ccy, cr, '#1e5e2b');
      circle(ctx, cx, ccy - cr * 0.06, cr * 0.86, tone === 1 ? '#2f8540' : '#3b9649');
      circle(ctx, cx - cr * 0.14, ccy - cr * 0.24, cr * 0.58, tone === 1 ? '#43a047' : '#58b865');
      dot(ctx, cx - cr * 0.34, ccy - cr * 0.44, Math.max(2, r * 0.22), '#86efac');
    }
  }

  function drawBench(ctx, x, y, cs) {
    const u = cs / 24;
    const w = 13 * u, h = 6 * u;
    fr(ctx, x, y + h, w, 2 * u, 'rgba(15,23,42,0.20)');
    fr(ctx, x + 1.5 * u, y + h - 1.5 * u, 1.5 * u, 2.5 * u, '#451a03');
    fr(ctx, x + w - 3 * u, y + h - 1.5 * u, 1.5 * u, 2.5 * u, '#451a03');
    fr(ctx, x, y, w, 3 * u, '#92400e');
    fr(ctx, x + u, y + 0.5 * u, w - 2 * u, 2 * u, '#b45309');
    fr(ctx, x, y + 3 * u, w, 2.6 * u, '#d97706');
    fr(ctx, x, y + 5.2 * u, w, 0.8 * u, '#78350f');
  }

  function drawLamp(ctx, cx, by, cs) {
    const u = cs / 24;
    circle(ctx, cx, by, 2.4 * u, 'rgba(15,23,42,0.22)');
    fr(ctx, cx - 1.2 * u, by - 13 * u, 2.4 * u, 13 * u, '#334155');
    circle(ctx, cx, by - 14 * u, 5.5 * u, 'rgba(254,240,138,0.24)');
    fr(ctx, cx - 3 * u, by - 16 * u, 6 * u, 3.6 * u, '#1e293b');
    fr(ctx, cx - 2 * u, by - 15 * u, 4 * u, 2.2 * u, '#fef08a');
  }

  // 実車スケールの 2.5D 車描画（長さ ~1.84*cs × 幅 ~0.90*cs）
  function drawCar(ctx, x, y, w, h, vertical, body, hi) {
    const u = Math.min(w, h) / 20;
    fr(ctx, x + 1, y + 2, w, h, 'rgba(15,23,42,0.24)');
    if (vertical) {
      fr(ctx, x - 1.5 * u, y + h * 0.16, w + 3 * u, h * 0.17, '#1e293b');
      fr(ctx, x - 1.5 * u, y + h * 0.68, w + 3 * u, h * 0.17, '#1e293b');
      fr(ctx, x, y, w, h, '#0f172a');
      fr(ctx, x + 1.5 * u, y + 1.5 * u, w - 3 * u, h - 3 * u, body);
      fr(ctx, x + 1.5 * u, y + h - 4 * u, w - 3 * u, 2.5 * u, 'rgba(15,23,42,0.28)');
      fr(ctx, x + 2.5 * u, y + h * 0.24, w - 5 * u, h * 0.42, hi);
      fr(ctx, x + 2.5 * u, y + h * 0.56, w - 5 * u, h * 0.16, '#bae6fd');
      fr(ctx, x + 3 * u, y + h * 0.58, (w - 6 * u) * 0.35, h * 0.08, '#e0f2fe');
      fr(ctx, x + 2.5 * u, y + h - 3.5 * u, 3 * u, 2 * u, '#fef08a');
      fr(ctx, x + w - 5.5 * u, y + h - 3.5 * u, 3 * u, 2 * u, '#fef08a');
    } else {
      fr(ctx, x + w * 0.16, y + h - 1.5 * u, w * 0.19, 3 * u, '#1e293b');
      fr(ctx, x + w * 0.65, y + h - 1.5 * u, w * 0.19, 3 * u, '#1e293b');
      fr(ctx, x, y, w, h, '#0f172a');
      fr(ctx, x + 1.5 * u, y + 1.5 * u, w - 3 * u, h - 3 * u, body);
      fr(ctx, x + 1.5 * u, y + h - 3.5 * u, w - 3 * u, 2 * u, 'rgba(15,23,42,0.22)');
      fr(ctx, x + w * 0.24, y + 2.5 * u, w * 0.45, h - 6 * u, hi);
      fr(ctx, x + w * 0.56, y + 3 * u, w * 0.16, h - 7 * u, '#bae6fd');
      fr(ctx, x + w - 3.5 * u, y + 2.5 * u, 2 * u, 3 * u, '#fef08a');
      fr(ctx, x + w - 3.5 * u, y + h - 5.5 * u, 2 * u, 3 * u, '#fef08a');
    }
  }

  function drawTrafficCar(ctx, cx, cy, cs, horiz, colorKind) {
    const palette = colorKind === 'blue' ? ['#3b82f6', '#93c5fd']
      : (colorKind === 'white' ? ['#f8fafc', '#e2e8f0'] : ['#ef4444', '#fca5a5']);
    if (horiz) {
      const w = 1.82 * cs, h = 0.84 * cs;
      drawCar(ctx, cx - w / 2, cy - h / 2, w, h, false, palette[0], palette[1]);
    } else {
      const w = 0.84 * cs, h = 1.82 * cs;
      drawCar(ctx, cx - w / 2, cy - h / 2, w, h, true, palette[0], palette[1]);
    }
  }

  /* ============================================================
     5. 住宅街区オブジェクト（隣家・実車駐車場・中庭・空き地・畑・塀）
  ============================================================ */
  function drawHouse(ctx, rect, cs, map) {
    const g0 = map.g;
    const fd = map.facingDir;
    const { x0, x1, y0, y1, hw, hh, px, py, pw, ph } = calcHouseBox(rect, cs, g0, fd);
    if (hw < cs * 1.6 || hh < cs * 1.4) return;

    const midR = Math.min(g0 - 1, Math.max(0, fd === 'bottom' ? rect.r + rect.h : (fd === 'top' ? rect.r - 1 : rect.r + Math.floor(rect.h / 2))));
    const midC = Math.min(g0 - 1, Math.max(0, fd === 'right' ? rect.c + rect.w : (fd === 'left' ? rect.c - 1 : rect.c + Math.floor(rect.w / 2))));
    const beyond = map.cells[midR * g0 + midC];
    const facesRoad = Boolean(beyond && beyond.t === 'sidewalk');
    const roof = ROOFS[rect.variant % ROOFS.length];
    const u = cs / 24;
    const seed = map.seed;

    const dcx = (fd === 'bottom' || fd === 'top')
      ? x0 + hw * (0.35 + (rnd(seed, 'door', rect.id) % 30) / 100) : 0;
    const dcy = (fd === 'left' || fd === 'right')
      ? y0 + hh * (0.35 + (rnd(seed, 'door', rect.id) % 30) / 100) : 0;
    const pathW = 0.36 * cs;
    if (facesRoad) {
      if (fd === 'bottom') fr(ctx, dcx - pathW / 2, y1, pathW, py + ph - y1, '#e7e5e4');
      if (fd === 'top') fr(ctx, dcx - pathW / 2, py, pathW, y0 - py, '#e7e5e4');
      if (fd === 'right') fr(ctx, x1, dcy - pathW / 2, px + pw - x1, pathW, '#e7e5e4');
      if (fd === 'left') fr(ctx, px, dcy - pathW / 2, x0 - px, pathW, '#e7e5e4');
    }

    // 2.5D 外壁（プレイヤーの壁・窓と同等のスケール感）
    const wallH = Math.max(9 * u, Math.min(13 * u, hh * 0.30));
    const roofBot = y1 - wallH + 2 * u;
    const roofH = roofBot - y0;
    const wallCols = ['#f8fafc', '#fef3c7', '#e2e8f0', '#f1f5f9', '#fef9c3'];
    const wallCol = wallCols[rect.variant % wallCols.length];

    fr(ctx, x0 + u, y1, hw, 3.5 * u, 'rgba(15,23,42,0.22)');
    fr(ctx, x0, y1 - wallH, hw, wallH, '#1e293b');
    fr(ctx, x0 + u, y1 - wallH, hw - 2 * u, wallH - u, wallCol);
    fr(ctx, x0 + u, y1 - 2.4 * u, hw - 2 * u, 1.5 * u, '#64748b');
    fr(ctx, x0 + u, y1 - wallH, hw - 2 * u, 2 * u, 'rgba(15,23,42,0.18)');

    // プレイヤー物件の窓（~0.58 * cs）と揃えたアルミ窓
    const winW = Math.min(0.60 * cs, hw * 0.16);
    const winH = Math.max(4 * u, wallH * 0.48);
    const winY = y1 - wallH + Math.max(2.5 * u, (wallH - winH) * 0.42);
    const drawWin = (wx) => {
      if (wx < 0 || wx + winW > g0 * cs) return;
      fr(ctx, wx - u, winY - u, winW + 2 * u, winH + 2 * u, '#ffffff');
      fr(ctx, wx, winY, winW, winH, '#38bdf8');
      fr(ctx, wx, winY, winW * 0.42, winH * 0.55, '#e0f2fe');
      fr(ctx, wx + winW * 0.48, winY, u, winH, '#ffffff');
    };
    if (facesRoad && fd === 'bottom') {
      if (dcx - x0 > winW + 6 * u) drawWin(dcx - winW - 5 * u);
      if (x1 - dcx > winW + 6 * u) drawWin(dcx + 5 * u);
      const dw = 0.52 * cs, dh = Math.max(5 * u, wallH - 2 * u);
      fr(ctx, dcx - dw / 2 - u, y1 - dh - u, dw + 2 * u, dh + u, '#451a03');
      fr(ctx, dcx - dw / 2, y1 - dh, dw, dh - u, '#92400e');
      dot(ctx, dcx + dw * 0.22, y1 - dh * 0.55, Math.max(1.5, u * 1.2), '#facc15');
    } else {
      const step = 1.65 * cs;
      for (let wx = x0 + 0.55 * cs; wx + winW <= x1 - 0.45 * cs; wx += step) {
        drawWin(wx);
      }
    }

    // 立体切妻屋根
    const rx0 = x0 - u, rx1 = x1 + u, rw = rx1 - rx0;
    fr(ctx, rx0, y0, rw, roofH, roof.rim);
    const ix = rx0 + u, iy = y0 + u, iw = rw - 2 * u, ih = Math.max(6 * u, roofH - 2 * u);
    const ridgeY = iy + ih * 0.44;
    if (hw >= hh) {
      fr(ctx, ix, iy, iw, ridgeY - iy, roof.lo);
      fr(ctx, ix, ridgeY, iw, iy + ih - ridgeY, roof.hi);
      fr(ctx, ix, ridgeY - u, iw, 2.2 * u, '#f3f4f6');
      for (let ty2 = iy + 3.5 * u; ty2 < iy + ih - u; ty2 += 4 * u) {
        if (Math.abs(ty2 - ridgeY) > 2 * u) fr(ctx, ix, ty2, iw, Math.max(1, u * 0.6), 'rgba(15,23,42,0.13)');
      }
    } else {
      fr(ctx, ix, iy, iw / 2, ih, roof.hi);
      fr(ctx, ix + iw / 2, iy, iw / 2, ih, roof.lo);
      fr(ctx, ix + iw / 2 - u, iy, 2.2 * u, ih, '#f3f4f6');
      for (let tx2 = ix + 3.5 * u; tx2 < ix + iw - u; tx2 += 4 * u) {
        if (Math.abs(tx2 - (ix + iw / 2)) > 2 * u) fr(ctx, tx2, iy, Math.max(1, u * 0.6), ih, 'rgba(15,23,42,0.13)');
      }
    }

    // 太陽光パネル／煙突（画面内の見える位置に寄せる）
    const extra = rnd(seed, 'extra', rect.id) % 3;
    const visX0 = Math.max(ix + 4 * u, 4 * u);
    const visX1 = Math.min(ix + iw - 4 * u, g0 * cs - 4 * u);
    const visY0 = Math.max(iy + 3 * u, 4 * u);
    const visY1 = Math.min(iy + ih - 3 * u, g0 * cs - 4 * u);
    if (extra === 0 && visX1 - visX0 >= 14 * u && visY1 - visY0 >= 8 * u) {
      const sw = 12 * u, sh = 6 * u;
      const sx = (visX0 + visX1) / 2 - sw / 2;
      const sy = Math.max(visY0, (hw >= hh ? ridgeY + 2 * u : (visY0 + visY1) / 2 - sh / 2));
      if (sy + sh <= visY1) {
        fr(ctx, sx, sy, sw, sh, '#1e3a8a');
        fr(ctx, sx + u, sy + u, sw - 2 * u, sh - 2 * u, '#2563eb');
        fr(ctx, sx + sw / 2, sy, u, sh, '#1e3a8a');
      }
    } else if (extra === 1 && visX1 - visX0 >= 8 * u && visY1 - visY0 >= 8 * u) {
      const cx2 = visX0 + 3 * u, cy2 = visY0 + 2 * u;
      fr(ctx, cx2, cy2, 4 * u, 4.5 * u, '#6b7280');
      fr(ctx, cx2 + u, cy2 + u, 1.8 * u, 1.8 * u, '#1f2937');
    }

    // 庭木（屋根と重ならない画面内余白があれば）
    const bush = rnd(seed, 'bush', rect.id) % 3;
    if (bush !== 2) {
      const leftPad = x0 - px, rightPad = (px + pw) - x1;
      const botPad = (py + ph) - y1;
      let tx = null, ty = null;
      if (leftPad >= 0.45 * cs && x0 > 0) {
        tx = px + leftPad * 0.5; ty = Math.min(g0 * cs - 0.35 * cs, Math.max(0.45 * cs, py + 0.5 * cs));
      } else if (rightPad >= 0.45 * cs && x1 < g0 * cs) {
        tx = x1 + rightPad * 0.5; ty = Math.min(g0 * cs - 0.35 * cs, Math.max(0.45 * cs, py + 0.5 * cs));
      } else if (botPad >= 0.55 * cs && y1 < g0 * cs) {
        tx = Math.min(g0 * cs - 0.4 * cs, Math.max(0.4 * cs, px + 0.5 * cs));
        ty = y1 + botPad * 0.55;
      }
      if (tx !== null) drawTree(ctx, tx, ty, 0.24 * cs, bush % 2);
    }

    if (!facesRoad) return;
    if (fd === 'top' && y0 > 0) fr(ctx, dcx - 0.25 * cs, y0 - 1.5 * u, 0.5 * cs, 2.5 * u, '#78350f');
    if (fd === 'right' && x1 < g0 * cs) fr(ctx, x1 - u, dcy - 0.25 * cs, 2.5 * u, 0.5 * cs, '#78350f');
    if (fd === 'left' && x0 > 0) fr(ctx, x0 - 1.5 * u, dcy - 0.25 * cs, 2.5 * u, 0.5 * cs, '#78350f');
  }

  function drawCourtyard(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    if (rect.w * rect.h >= 4 && rnd(map.seed, 'pond', rect.id) % 2 === 0) {
      const cx = px + pw / 2, cy = py + ph / 2;
      circle(ctx, cx, cy, Math.min(pw, ph) * 0.26, '#2e86c1');
      circle(ctx, cx - u, cy - u, Math.min(pw, ph) * 0.19, '#5dade2');
      dot(ctx, cx - 4 * u, cy - 4 * u, 2 * u, '#d6eaf8');
    } else {
      drawTree(ctx, px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.32, rnd(map.seed, 'ct', rect.id) % 2);
    }
    drawBench(ctx, px + 3 * u, py + ph - 8 * u, cs);
  }

  // 実車スケール駐車場（1区画 ≒ 1〜1.5マス幅 × 2マス奥行）
  function drawParking(ctx, rect, cs, map) {
    const u = cs / 24;
    const seed = map.seed;
    const vertical = (rect.h >= 2 && (map.facingDir === 'bottom' || map.facingDir === 'top' || rect.w < 2));
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const colsArr = [['#ef4444', '#fca5a5'], ['#3b82f6', '#93c5fd'], ['#f8fafc', '#e2e8f0'], ['#facc15', '#fef9c3'], ['#22c55e', '#bbf7d0']];

    if (vertical) {
      const stallRows = Math.floor(rect.h / 2);
      const stallCols = rect.w <= 2 ? rect.w : (rect.w === 3 ? 2 : Math.floor(rect.w / 1.25));
      const sw = pw / stallCols;
      const sh = 2 * cs;
      for (let sr = 0; sr < stallRows; sr++) {
        const sy = py + sr * sh;
        for (let sc = 0; sc <= stallCols; sc++) {
          fr(ctx, px + sc * sw - u * 0.8, sy + 2 * u, 1.6 * u, sh - 4 * u, '#f1f5f9');
        }
        for (let sc = 0; sc < stallCols; sc++) {
          const sx = px + sc * sw;
          fr(ctx, sx + 3 * u, sy + 2 * u, sw - 6 * u, 1.5 * u, '#cbd5e1');
          const hv = rnd(seed, 'car', rect.id, sr, sc);
          if (hv % 100 < 68) {
            const [body, hi] = colsArr[hv % colsArr.length];
            const cw = Math.min(0.94 * cs, sw * 0.80), ch = 1.72 * cs;
            drawCar(ctx, sx + (sw - cw) / 2, sy + (sh - ch) / 2 + 1.5 * u, cw, ch, true, body, hi);
          }
        }
      }
    } else {
      const stallCols = Math.floor(rect.w / 2);
      const stallRows = rect.h <= 2 ? rect.h : (rect.h === 3 ? 2 : Math.floor(rect.h / 1.25));
      const sw = 2 * cs;
      const sh = ph / stallRows;
      for (let sc = 0; sc < stallCols; sc++) {
        const sx = px + sc * sw;
        for (let sr = 0; sr <= stallRows; sr++) {
          fr(ctx, sx + 2 * u, py + sr * sh - u * 0.8, sw - 4 * u, 1.6 * u, '#f1f5f9');
        }
        for (let sr = 0; sr < stallRows; sr++) {
          const sy = py + sr * sh;
          fr(ctx, sx + 2 * u, sy + 3 * u, 1.5 * u, sh - 6 * u, '#cbd5e1');
          const hv = rnd(seed, 'car', rect.id, sr, sc);
          if (hv % 100 < 68) {
            const [body, hi] = colsArr[hv % colsArr.length];
            const cw = 1.72 * cs, ch = Math.min(0.94 * cs, sh * 0.80);
            drawCar(ctx, sx + (sw - cw) / 2 + 1.5 * u, sy + (sh - ch) / 2, cw, ch, false, body, hi);
          }
        }
      }
    }
  }

  function drawParkette(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    drawTree(ctx, px + pw * 0.45, py + ph * 0.48, Math.min(0.68 * cs, Math.min(pw, ph) * 0.36), rnd(map.seed, 'pk', rect.id) % 2, false);
    if (pw >= 2.5 * cs && ph >= 2 * cs) {
      drawBench(ctx, px + pw - 16 * u, py + ph - 9 * u, cs);
    }
    fr(ctx, px + 4 * u, py + ph - 6 * u, 10 * u, 3 * u, '#78350f');
    dot(ctx, px + 6 * u, py + ph - 5.5 * u, 2 * u, '#f43f5e');
    dot(ctx, px + 10 * u, py + ph - 5.5 * u, 2 * u, '#facc15');
  }

  function drawStationPocket(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    fr(ctx, px + 3 * u, py + 3 * u, pw - 6 * u, 7 * u, '#334155');
    fr(ctx, px + 4 * u, py + 4 * u, pw - 8 * u, 5 * u, '#2f8540');
    dot(ctx, px + 6 * u, py + 5 * u, 2 * u, '#86efac');
    dot(ctx, px + pw - 9 * u, py + 5 * u, 2 * u, '#f472b6');
    if (ph >= 1.8 * cs) {
      drawBench(ctx, px + 4 * u, py + ph - 9 * u, cs);
      for (let i = 0; i < 2; i++) {
        const bx = px + pw - (18 - i * 8) * u, by = py + ph - 10 * u;
        if (bx > px + 14 * u) {
          circle(ctx, bx + 2 * u, by + 3 * u, 2 * u, '#1e293b');
          fr(ctx, bx + u, by + u, 4 * u, 1.5 * u, i === 0 ? '#0ea5e9' : '#ef4444');
        }
      }
    }
  }

  function drawVacant(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const m = 3 * u;
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1, u * 1.2);
    ctx.setLineDash([3 * u, 2 * u]);
    ctx.strokeRect(Math.round(px + m) + 0.5, Math.round(py + m) + 0.5, Math.round(pw - m * 2), Math.round(ph - m * 2));
    ctx.restore();
    [[px + m, py + m], [px + pw - m, py + m], [px + m, py + ph - m], [px + pw - m, py + ph - m]].forEach(([qx, qy]) => {
      fr(ctx, qx - u, qy - u, 2.5 * u, 2.5 * u, '#1e293b');
      fr(ctx, qx - u, qy - u, 2.5 * u, u, '#facc15');
    });
    const sx = px + pw / 2 - 5 * u, sy = py + ph / 2 - 4 * u;
    fr(ctx, sx + 4 * u, sy + 7 * u, 2 * u, 5 * u, '#78716c');
    fr(ctx, sx, sy, 10 * u, 7 * u, '#1e293b');
    fr(ctx, sx + u, sy + u, 8 * u, 5 * u, '#f8fafc');
    fr(ctx, sx + u, sy + u, 8 * u, 1.6 * u, '#dc2626');
    if (cs >= 20) {
      ctx.save();
      ctx.fillStyle = '#b91c1c';
      ctx.font = `bold ${Math.max(6, Math.round(cs * 0.17))}px "Zen Kaku Gothic New", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('売地', sx + 5 * u, sy + 4.2 * u);
      ctx.restore();
    }
    for (let i = 0; i < rect.w * rect.h * 2; i++) {
      const hv = rnd(map.seed, 'w', rect.id, i);
      const wx = px + ((hv % 100) / 100) * (pw - 6 * u) + 3 * u;
      const wy = py + (((hv >>> 7) % 100) / 100) * (ph - 6 * u) + 3 * u;
      fr(ctx, wx, wy, u * 1.5, u * 2.5, '#65a30d');
      fr(ctx, wx + u, wy - u, u, u * 2, '#84cc16');
    }
  }

  function drawGardenPlot(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const horiz = rect.w >= rect.h;
    const m = 4 * u;
    fr(ctx, px + m - u, py + m - u, pw - 2 * m + 2 * u, ph - 2 * m + 2 * u, '#6b4f30');
    const cropCols = ['#4ade80', '#22c55e', '#facc15', '#ef4444'];
    const rows = Math.max(2, Math.floor((horiz ? ph : pw) / (7 * u)) - 1);
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows;
      const cc = cropCols[(rect.id + i) % cropCols.length];
      if (horiz) {
        const yy = py + m + (ph - 2 * m) * t;
        fr(ctx, px + m, yy, pw - 2 * m, 2.4 * u, '#7c5a36');
        for (let x = px + m + 3 * u; x < px + pw - m - 3 * u; x += 6 * u) {
          dot(ctx, x, yy - 1.5 * u, 2.8 * u, '#16a34a');
          if (i % 3 === 1) dot(ctx, x + 0.6 * u, yy - 1.2 * u, 1.4 * u, cc);
        }
      } else {
        const xx = px + m + (pw - 2 * m) * t;
        fr(ctx, xx, py + m, 2.4 * u, ph - 2 * m, '#7c5a36');
        for (let y = py + m + 3 * u; y < py + ph - m - 3 * u; y += 6 * u) {
          dot(ctx, xx - 1.5 * u, y, 2.8 * u, '#16a34a');
          if (i % 3 === 1) dot(ctx, xx - 1.2 * u, y + 0.6 * u, 1.4 * u, cc);
        }
      }
    }
    if (rnd(map.seed, 'scare', rect.id) % 2 === 0) {
      fr(ctx, px + pw - 7 * u, py + 3 * u, 2 * u, 5 * u, '#92400e');
      fr(ctx, px + pw - 9 * u, py + 3 * u, 6 * u, 2 * u, '#fbbf24');
    } else if (pw >= 2 * cs && ph >= 2 * cs) {
      fr(ctx, px + 4 * u, py + 4 * u, 8 * u, 7 * u, '#92400e');
      fr(ctx, px + 3 * u, py + 3 * u, 10 * u, 3 * u, '#475569');
    }
  }

  function drawStrip(ctx, rect, cs, map) {
    const u = cs / 24;
    const horiz = rect.w >= rect.h;
    const len = horiz ? rect.w : rect.h;
    const px = rect.c * cs, py = rect.r * cs;
    if (rect.variant === 'wall') {
      for (let i = 0; i < len; i++) {
        const x = px + (horiz ? i * cs : 0), y = py + (horiz ? 0 : i * cs);
        if (horiz) {
          fr(ctx, x, y + 5 * u, cs, 4 * u, '#e2e8f0');
          fr(ctx, x, y + 5 * u, cs, u, '#f8fafc');
          fr(ctx, x, y + 9 * u, cs, 8 * u, '#cbd5e1');
          fr(ctx, x, y + 13 * u, cs, u, '#94a3b8');
          fr(ctx, x + 6 * u, y + 9 * u, u, 4 * u, '#94a3b8');
          fr(ctx, x + 18 * u, y + 9 * u, u, 4 * u, '#94a3b8');
          fr(ctx, x, y + 17 * u, cs, 2.5 * u, 'rgba(15,23,42,0.22)');
        } else {
          fr(ctx, x + 7 * u, y, 8 * u, cs, '#cbd5e1');
          fr(ctx, x + 7 * u, y, 8 * u, 3 * u, '#e2e8f0');
          fr(ctx, x + 7 * u, y, u, cs, '#f8fafc');
          fr(ctx, x + 7 * u, y + 11 * u, 8 * u, u, '#94a3b8');
          fr(ctx, x + 15 * u, y, 2.5 * u, cs, 'rgba(15,23,42,0.22)');
        }
      }
    } else {
      for (let i = 0; i < len; i++) {
        const x = px + (horiz ? i * cs : 0), y = py + (horiz ? 0 : i * cs);
        if (horiz) {
          fr(ctx, x + u, y + 15 * u, cs - 2 * u, 3.5 * u, 'rgba(15,23,42,0.20)');
          fr(ctx, x + u, y + 5 * u, cs - 2 * u, 11 * u, '#1e5e2b');
          fr(ctx, x + 2 * u, y + 9 * u, cs - 4 * u, 6 * u, '#2f8540');
          fr(ctx, x + 2 * u, y + 5 * u, cs - 4 * u, 5 * u, '#43a047');
          dot(ctx, x + 5 * u, y + 6 * u, 2 * u, '#86efac');
          dot(ctx, x + 14 * u, y + 7 * u, 2 * u, '#86efac');
        } else {
          fr(ctx, x + 5 * u, y + u, 14 * u, cs - 2 * u, '#1e5e2b');
          fr(ctx, x + 6 * u, y + 2 * u, 12 * u, cs - 4 * u, '#2f8540');
          fr(ctx, x + 6 * u, y + 2 * u, 12 * u, cs * 0.45, '#43a047');
          fr(ctx, x + 19 * u, y + u, 2 * u, cs - 2 * u, 'rgba(15,23,42,0.18)');
          dot(ctx, x + 8 * u, y + 5 * u, 2 * u, '#86efac');
          dot(ctx, x + 13 * u, y + 9 * u, 2 * u, '#86efac');
        }
      }
      if (rect.variant === 'pole') {
        const mid = Math.floor(len / 2);
        const cx = px + (horiz ? mid * cs + cs * 0.5 : cs * 0.5);
        const cy = py + (horiz ? cs * 0.5 : mid * cs + cs * 0.5);
        fr(ctx, cx - 2 * u, cy - 8 * u, 4 * u, 15 * u, '#374151');
        fr(ctx, cx - u, cy - 8 * u, 1.5 * u, 14 * u, '#6b7280');
        fr(ctx, cx - 6 * u, cy - 6 * u, 12 * u, 2 * u, '#9ca3af');
      }
    }
  }

  /* ============================================================
     6. 立地別の一体シーン（桜並木／南公園／駅前）
  ============================================================ */
  function drawSakuraScene(ctx, map, cs, timeMs) {
    const u = cs / 24;
    const g = map.g;
    map.locRects.forEach(rc => {
      const px = rc.c * cs, py = rc.r * cs, pw = rc.w * cs, ph = rc.h * cs;
      const vert = ph >= pw;
      const treeR = (vert ? rc.w : rc.h) >= 2 ? 0.78 * cs : 0.62 * cs;
      if (vert) {
        const walkX = px + (rc.w >= 2 ? pw * 0.34 : pw * 0.5);
        const walkW = rc.w >= 2 ? 12 * u : 10 * u;
        fr(ctx, walkX - walkW / 2, py, walkW, ph, '#dfd6cd');
        fr(ctx, walkX - walkW / 2, py, u, ph, '#c2b6aa');
        fr(ctx, walkX + walkW / 2 - u, py, u, ph, '#c2b6aa');
        const tx = px + (rc.w >= 2 ? pw * 0.68 : pw * 0.54);
        const count = Math.max(2, Math.round(rc.h / 2.8));
        for (let i = 0; i < count; i++) {
          const ty = py + ((i + 0.5) / count) * ph;
          fr(ctx, tx - 6 * u, ty - 5 * u, 12 * u, 10 * u, '#6b4f30');
          drawTree(ctx, tx, ty, treeR, i % 2, true);
        }
        if (rc.h >= 4 && rc.w >= 2) drawBench(ctx, px + 3 * u, py + ph * 0.45, cs);
      } else {
        const walkY = py + (rc.h >= 2 ? ph * 0.36 : ph * 0.5);
        const walkH = rc.h >= 2 ? 12 * u : 10 * u;
        fr(ctx, px, walkY - walkH / 2, pw, walkH, '#dfd6cd');
        fr(ctx, px, walkY - walkH / 2, pw, u, '#c2b6aa');
        fr(ctx, px, walkY + walkH / 2 - u, pw, u, '#c2b6aa');
        const ty = py + (rc.h >= 2 ? ph * 0.66 : ph * 0.52);
        const count = Math.max(2, Math.round(rc.w / 2.8));
        for (let i = 0; i < count; i++) {
          const tx = px + ((i + 0.5) / count) * pw;
          fr(ctx, tx - 5 * u, ty - 5 * u, 10 * u, 10 * u, '#6b4f30');
          drawTree(ctx, tx, ty, treeR, i % 2, true);
        }
        if (rc.w >= 4 && rc.h >= 2) drawBench(ctx, px + pw * 0.5 - 6 * u, py + 3 * u, cs);
      }
      for (let i = 0; i < rc.w * rc.h * 2; i++) {
        const hv = rnd(map.seed, 'skp', rc.id, i);
        const sx = px + ((hv % 92) / 100) * pw + 2 * u;
        const sy = py + (((hv >>> 7) % 92) / 100) * ph + 2 * u;
        dot(ctx, sx, sy, Math.max(1.5, 1.6 * u), (i % 2 === 0) ? '#f9a8d4' : '#fbcfe8');
      }
    });

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const info = map.cells[r * g + c];
        if (!info) continue;
        const nearLoc = info.t === 'sidewalk' && info.nearSakura
          || (info.t !== 'loc_sakura' && [
            map.cells[(r - 1) * g + c], map.cells[(r + 1) * g + c],
            map.cells[r * g + c - 1], map.cells[r * g + c + 1]
          ].some(n => n && n.t === 'loc_sakura'));
        if (!nearLoc) continue;
        if ((r + c) % 2 === 0) {
          dot(ctx, c * cs + 5 * u, r * cs + 8 * u, 1.8 * u, '#f9a8d4');
          dot(ctx, c * cs + 16 * u, r * cs + 14 * u, 1.5 * u, '#fbcfe8');
        }
      }
    }
  }

  function drawParkScene(ctx, map, cs) {
    const u = cs / 24;
    map.locRects.forEach(rc => {
      const px = rc.c * cs, py = rc.r * cs, pw = rc.w * cs, ph = rc.h * cs;
      const pathY = py + ph * (rc.h >= 2 ? 0.44 : 0.52);
      const pathH = rc.h >= 2 ? 14 * u : 10 * u;
      fr(ctx, px, pathY - pathH / 2, pw, pathH, '#cbb997');
      fr(ctx, px, pathY - pathH / 2 + 1.5 * u, pw, pathH - 3 * u, '#e7dbc3');
      const count = Math.max(2, Math.round(rc.w / 3.0));
      const treeR = rc.h >= 2 ? 0.76 * cs : 0.58 * cs;
      for (let i = 0; i < count; i++) {
        const tx = px + ((i + 0.5) / count) * pw;
        const ty = rc.h >= 2
          ? ((i % 2 === 0) ? (py + ph * 0.28) : (py + ph * 0.76))
          : (py + ph * 0.48);
        drawTree(ctx, tx, ty, treeR, i % 2, false);
      }
      if (rc.w >= 4) {
        const by = rc.h >= 2 ? (pathY - 12 * u) : (py + 3 * u);
        drawBench(ctx, px + pw * 0.28, by, cs);
        if (rc.w >= 8) drawBench(ctx, px + pw * 0.72, by, cs);
      }
      if (rc.w >= 6 && rc.h >= 2) {
        const fx = px + pw * 0.5, fy = py + ph * 0.72;
        circle(ctx, fx, fy, 11 * u, '#94a3b8');
        circle(ctx, fx, fy, 8.5 * u, '#38bdf8');
        circle(ctx, fx - 2 * u, fy - 2 * u, 3 * u, '#bae6fd');
      }
      [[px + 10 * u, py + ph - 6 * u], [px + pw - 22 * u, py + ph - 6 * u]].forEach(([bx, by]) => {
        if (bx > px && bx + 12 * u < px + pw && by > py) {
          fr(ctx, bx, by, 12 * u, 4 * u, '#78350f');
          fr(ctx, bx + u, by + u, 10 * u, 2 * u, '#16a34a');
          dot(ctx, bx + 2 * u, by + u, 2 * u, '#f43f5e');
          dot(ctx, bx + 6 * u, by + u, 2 * u, '#facc15');
          dot(ctx, bx + 9 * u, by + u, 2 * u, '#f43f5e');
        }
      });
    });
  }

  function drawStationScene(ctx, map, cs, timeMs) {
    const u = cs / 24;
    const g = map.g;
    const stSide = map.stationSide;
    const b = map.bounds;
    const railSet = new Set();

    const drawSign = (cx, cy) => {
      fr(ctx, cx - 10 * u, cy - 3 * u, 20 * u, 6 * u, '#f8fafc');
      fr(ctx, cx - 9 * u, cy + u, 18 * u, 1.5 * u, '#16a34a');
      if (cs >= 18) {
        ctx.save();
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold ${Math.max(5.5, Math.round(cs * 0.16))}px "Zen Kaku Gothic New", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('マドリ駅', cx, cy - 0.5 * u);
        ctx.restore();
      }
    };

    const drawRailH = (rx, ry, rw, rh, platformOnBottom, cells) => {
      ctx.save();
      ctx.beginPath();
      cells.forEach(([rr, cc]) => ctx.rect(cc * cs, rr * cs, cs, cs));
      ctx.clip();

      const trackH = rh >= 2 * cs ? cs : rh * 0.44;
      const trackY = platformOnBottom ? ry : (ry + rh - trackH);
      const platY = platformOnBottom ? (ry + trackH) : ry;
      const platH = rh - trackH;

      fr(ctx, rx, trackY, rw, trackH, '#57534e');
      for (let x = rx + 2 * u; x < rx + rw; x += 6 * u) {
        fr(ctx, x, trackY + 2 * u, 3 * u, trackH - 4 * u, '#78350f');
      }
      fr(ctx, rx, trackY + trackH * 0.25, rw, 2 * u, '#d6d3d1');
      fr(ctx, rx, trackY + trackH * 0.72, rw, 2 * u, '#d6d3d1');

      const trainW = Math.min(rw - 1.2 * cs, 7.6 * cs);
      const trainX = rx + (rw - trainW) * 0.5;
      const trainY = trackY + 2 * u;
      const trainH = Math.max(7 * u, trackH - 4 * u);
      if (trainW >= 2 * cs) {
        fr(ctx, trainX, trainY, trainW, trainH, '#1e293b');
        fr(ctx, trainX + u, trainY + u, trainW - 2 * u, trainH - 2 * u, '#e2e8f0');
        fr(ctx, trainX + u, trainY + trainH * 0.58, trainW - 2 * u, Math.max(2, trainH * 0.16), '#16a34a');
        for (let wx = trainX + 4 * u; wx < trainX + trainW - 6 * u; wx += 7 * u) {
          fr(ctx, wx, trainY + 2.5 * u, 4.5 * u, trainH * 0.28, '#38bdf8');
        }
        if (trainW >= 4.5 * cs) {
          fr(ctx, trainX + trainW * 0.5 - u, trainY, 2 * u, trainH, '#0f172a');
        }
      }

      if (platH >= 11 * u) {
        fr(ctx, rx, platY, rw, platH, '#cbd5e1');
        const edgeY = platformOnBottom ? (platY + 1.5 * u) : (platY + platH - 3.5 * u);
        fr(ctx, rx, edgeY, rw, 2 * u, '#facc15');
        const shedW = Math.min(rw * 0.66, 6 * cs);
        const shedX = rx + (rw - shedW) * 0.5;
        const shedY = platformOnBottom ? (platY + 4 * u) : (platY + 2 * u);
        const shedH = Math.max(6 * u, platH - 6.5 * u);
        fr(ctx, shedX, shedY + shedH, shedW, 2 * u, 'rgba(15,23,42,0.22)');
        fr(ctx, shedX, shedY, shedW, shedH, '#334155');
        fr(ctx, shedX + u, shedY + u, shedW - 2 * u, shedH - 2 * u, '#475569');
        drawSign(shedX + shedW * 0.5, shedY + shedH * 0.5);
      }
      ctx.restore();
    };

    const drawRailV = (rx, ry, rw, rh, platformOnRight, cells) => {
      ctx.save();
      ctx.beginPath();
      cells.forEach(([rr, cc]) => ctx.rect(cc * cs, rr * cs, cs, cs));
      ctx.clip();

      const trackW = rw >= 2 * cs ? cs : rw * 0.44;
      const trackX = platformOnRight ? rx : (rx + rw - trackW);
      const platX = platformOnRight ? (rx + trackW) : rx;
      const platW = rw - trackW;

      fr(ctx, trackX, ry, trackW, rh, '#57534e');
      for (let y = ry + 2 * u; y < ry + rh; y += 6 * u) {
        fr(ctx, trackX + 2 * u, y, trackW - 4 * u, 3 * u, '#78350f');
      }
      fr(ctx, trackX + trackW * 0.25, ry, 2 * u, rh, '#d6d3d1');
      fr(ctx, trackX + trackW * 0.72, ry, 2 * u, rh, '#d6d3d1');

      const trainH = Math.min(rh - 1.2 * cs, 7.6 * cs);
      const trainY = ry + (rh - trainH) * 0.5;
      const trainX = trackX + 2 * u;
      const trainW = Math.max(7 * u, trackW - 4 * u);
      if (trainH >= 2 * cs) {
        fr(ctx, trainX, trainY, trainW, trainH, '#1e293b');
        fr(ctx, trainX + u, trainY + u, trainW - 2 * u, trainH - 2 * u, '#e2e8f0');
        fr(ctx, trainX + trainW * 0.58, trainY + u, Math.max(2, trainW * 0.16), trainH - 2 * u, '#16a34a');
        for (let wy = trainY + 4 * u; wy < trainY + trainH - 6 * u; wy += 7 * u) {
          fr(ctx, trainX + 2.5 * u, wy, trainW * 0.28, 4.5 * u, '#38bdf8');
        }
        if (trainH >= 4.5 * cs) {
          fr(ctx, trainX, trainY + trainH * 0.5 - u, trainW, 2 * u, '#0f172a');
        }
      }

      if (platW >= 11 * u) {
        fr(ctx, platX, ry, platW, rh, '#cbd5e1');
        const edgeX = platformOnRight ? (platX + 1.5 * u) : (platX + platW - 3.5 * u);
        fr(ctx, edgeX, ry, 2 * u, rh, '#facc15');
        const shedH = Math.min(rh * 0.62, 5.5 * cs);
        const shedY = ry + (rh - shedH) * 0.5;
        const shedX = platformOnRight ? (platX + 4 * u) : (platX + 2 * u);
        const shedW = Math.max(6 * u, platW - 6.5 * u);
        fr(ctx, shedX, shedY, shedW, shedH, '#334155');
        fr(ctx, shedX + u, shedY + u, shedW - 2 * u, shedH - 2 * u, '#475569');
        if (platW >= 14 * u) drawSign(shedX + shedW * 0.5, shedY + shedH * 0.5);
      }
      ctx.restore();
    };

    const gatherBand = (inRange) => {
      const cells = [];
      let r0 = g, r1 = -1, c0 = g, c1 = -1;
      for (let r = 0; r < g; r++) {
        for (let c = 0; c < g; c++) {
          if (!inRange(r, c) || map.cells[r * g + c]?.t !== 'loc_station') continue;
          cells.push([r, c]);
          railSet.add(r * g + c);
          if (r < r0) r0 = r;
          if (r > r1) r1 = r;
          if (c < c0) c0 = c;
          if (c > c1) c1 = c;
        }
      }
      return { cells, r0, r1, c0, c1 };
    };

    if (stSide === 'top' && b.minR >= 1) {
      const bd = gatherBand(r => r < b.minR);
      if (bd.cells.length) drawRailH(bd.c0 * cs, 0, (bd.c1 - bd.c0 + 1) * cs, b.minR * cs, true, bd.cells);
    } else if (stSide === 'bottom' && g - 1 - b.maxR >= 1) {
      const bd = gatherBand(r => r > b.maxR);
      if (bd.cells.length) drawRailH(bd.c0 * cs, (b.maxR + 1) * cs, (bd.c1 - bd.c0 + 1) * cs, (g - 1 - b.maxR) * cs, false, bd.cells);
    } else if (stSide === 'left' && b.minC >= 1) {
      const bd = gatherBand((r, c) => c < b.minC);
      if (bd.cells.length) drawRailV(0, bd.r0 * cs, b.minC * cs, (bd.r1 - bd.r0 + 1) * cs, true, bd.cells);
    } else if (stSide === 'right' && g - 1 - b.maxC >= 1) {
      const bd = gatherBand((r, c) => c > b.maxC);
      if (bd.cells.length) drawRailV((b.maxC + 1) * cs, bd.r0 * cs, (g - 1 - b.maxC) * cs, (bd.r1 - bd.r0 + 1) * cs, false, bd.cells);
    }

    // 線路帯以外の駅前スペースを「広場・駐輪場・植栽」として自然に整理
    const wingUsed = new Array(g * g).fill(false);
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const idx = r * g + c;
        if (wingUsed[idx] || railSet.has(idx) || map.cells[idx]?.t !== 'loc_station') continue;
        let w = 1;
        while (c + w < g && !railSet.has(r * g + c + w) && !wingUsed[r * g + c + w] && map.cells[r * g + c + w]?.t === 'loc_station') w++;
        let h = 1;
        outer: while (r + h < g) {
          for (let k = 0; k < w; k++) {
            const ii = (r + h) * g + c + k;
            if (railSet.has(ii) || wingUsed[ii] || map.cells[ii]?.t !== 'loc_station') break outer;
          }
          h++;
        }
        for (let rr = 0; rr < h; rr++) for (let cc = 0; cc < w; cc++) wingUsed[(r + rr) * g + c + cc] = true;
        const px = c * cs, py = r * cs, pw = w * cs, ph = h * cs;
        if (w >= 4 && h >= 2) {
          // 駅前ロータリー植栽＋ベンチ＋駐輪ラック
          fr(ctx, px + 6 * u, py + 4 * u, pw * 0.44, ph - 8 * u, '#64748b');
          fr(ctx, px + 7 * u, py + 5 * u, pw * 0.44 - 2 * u, ph - 10 * u, '#5ea64e');
          drawTree(ctx, px + 6 * u + pw * 0.22, py + ph * 0.5, 0.55 * cs, 0, false);
          drawBench(ctx, px + pw * 0.56, py + 5 * u, cs);
          for (let bi = 0; bi < 3; bi++) {
            const bx = px + pw * 0.56 + bi * 10 * u, by = py + ph - 10 * u;
            if (bx + 8 * u < px + pw - 3 * u) {
              circle(ctx, bx + 2 * u, by + 3 * u, 2 * u, '#1e293b');
              fr(ctx, bx + u, by + u, 4 * u, 1.5 * u, bi % 2 ? '#ef4444' : '#0ea5e9');
            }
          }
          drawLamp(ctx, px + pw - 8 * u, py + ph * 0.6, cs);
        } else if (w >= 2 && h >= 3) {
          fr(ctx, px + 4 * u, py + 6 * u, pw - 8 * u, ph * 0.42, '#64748b');
          fr(ctx, px + 5 * u, py + 7 * u, pw - 10 * u, ph * 0.42 - 2 * u, '#5ea64e');
          drawTree(ctx, px + pw * 0.5, py + 6 * u + ph * 0.21, 0.52 * cs, 1, false);
          drawBench(ctx, px + 4 * u, py + ph - 14 * u, cs);
          drawLamp(ctx, px + pw * 0.72, py + ph - 4 * u, cs);
        } else if (w >= 2 && h >= 2) {
          fr(ctx, px + 4 * u, py + 4 * u, pw - 8 * u, 7 * u, '#64748b');
          fr(ctx, px + 5 * u, py + 5 * u, pw - 10 * u, 5 * u, '#5ea64e');
          drawLamp(ctx, px + pw - 7 * u, py + ph - 6 * u, cs);
        } else if (w >= 3 || h >= 3) {
          drawLamp(ctx, px + pw * 0.5, py + ph * 0.65, cs);
        }
      }
    }
  }

  function drawRoadFurniture(ctx, map, grid, cs, timeMs) {
    const g = map.g;
    const u = cs / 24;
    const fd = map.facingDir;
    const roadRowCells = [];
    let lampCount = 0;

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const info = map.cells[r * g + c];
        if (!info) continue;
        const x = c * cs, y = r * cs;
        if (info.t === 'sidewalk') {
          if (info.aligned) {
            const horiz = (fd === 'top' || fd === 'bottom');
            if (horiz) fr(ctx, x + 4 * u, fd === 'top' ? y + 3 * u : y, 16 * u, cs - 3 * u, '#efe9dd');
            else fr(ctx, fd === 'left' ? x + 3 * u : x, y + 4 * u, cs - 3 * u, 16 * u, '#efe9dd');
            const mx = horiz ? (x + 1.2 * u) : (fd === 'left' ? (x + cs - 7 * u) : (x + 2.5 * u));
            const my = horiz ? (fd === 'top' ? (y + cs - 10 * u) : (y + 2 * u)) : (y + 1.2 * u);
            fr(ctx, mx + u, my + 6.5 * u, 2.5 * u, u, 'rgba(15,23,42,0.22)');
            fr(ctx, mx + 1.6 * u, my + 3.5 * u, 1.3 * u, 3.5 * u, '#475569');
            fr(ctx, mx, my, 4.5 * u, 4 * u, '#991b1b');
            fr(ctx, mx + 0.5 * u, my + 0.5 * u, 3.5 * u, 3 * u, '#dc2626');
            fr(ctx, mx + u, my + 1.2 * u, 2.5 * u, 0.8 * u, '#f8fafc');
            continue;
          }
          if (info.isStation && Math.abs(info.along - (map.entrances[0] ? (fd === 'top' || fd === 'bottom' ? map.entrances[0].c : map.entrances[0].r) : -99)) === 1) {
            if (fd === 'bottom') fr(ctx, x + 2 * u, y + cs - 2 * u, cs - 4 * u, u, '#facc15');
            if (fd === 'top') fr(ctx, x + 2 * u, y + u, cs - 4 * u, u, '#facc15');
          }
          const hv = rnd(map.seed, 'sw', r, c) % 100;
          if (hv < 16) {
            drawTree(ctx, x + cs * 0.5, y + cs * 0.52, 0.36 * cs, hv % 2, info.nearSakura);
          } else if (hv < 24 && lampCount < 3) {
            lampCount++;
            drawLamp(ctx, x + cs * 0.5, y + cs * 0.72, cs);
          } else if (hv >= 24 && hv < 28) {
            const bx = x + 5 * u, by = y + 9 * u;
            circle(ctx, bx + 2.5 * u, by + 4 * u, 2.4 * u, '#1e293b');
            circle(ctx, bx + 11.5 * u, by + 4 * u, 2.4 * u, '#1e293b');
            fr(ctx, bx + 2.5 * u, by + 2 * u, 9 * u, 1.4 * u, '#0ea5e9');
            fr(ctx, bx + 4 * u, by, 2.5 * u, 1.5 * u, '#334155');
            fr(ctx, bx + 10 * u, by - u, 2 * u, 2.5 * u, '#475569');
          }
        } else if (info.t === 'road' && info.outerIdx === 0) {
          roadRowCells.push({ r, c });
        }
      }
    }

    if (timeMs > 0 && roadRowCells.length > 0) {
      ctx.save();
      ctx.beginPath();
      roadRowCells.forEach(p => ctx.rect(p.c * cs, p.r * cs, cs, cs));
      ctx.clip();
      const horiz = (fd === 'top' || fd === 'bottom');
      const info0 = roadRowCells[0];
      const span = g + 4;
      const p1 = ((timeMs * 0.0014) % span) - 2;
      const p2 = g + 1 - ((timeMs * 0.0011 + 5.2) % span);
      if (horiz) {
        const cy = (info0.r + 0.5) * cs;
        drawTrafficCar(ctx, p1 * cs, cy, cs, true, 'blue');
        drawTrafficCar(ctx, p2 * cs, cy, cs, true, 'red');
      } else {
        const cx = (info0.c + 0.5) * cs;
        drawTrafficCar(ctx, cx, p1 * cs, cs, false, 'blue');
        drawTrafficCar(ctx, cx, p2 * cs, cs, false, 'red');
      }
      ctx.restore();
    }
  }

  function drawEntrancePath(ctx, map, grid, cs) {
    const tt = TY();
    const fd = map.facingDir;
    const dr = fd === 'bottom' ? 1 : (fd === 'top' ? -1 : 0);
    const dc = fd === 'right' ? 1 : (fd === 'left' ? -1 : 0);
    const u = cs / 24;
    map.entrances.forEach(e => {
      let r = e.r + dr, c = e.c + dc;
      while (r >= 0 && r < map.g && c >= 0 && c < map.g) {
        const cell = grid[r] && grid[r][c];
        if (!cell || (cell.type !== tt.EMPTY && cell.type !== tt.GARDEN)) break;
        const x = c * cs, y = r * cs;
        fr(ctx, x + 6 * u, y + 5 * u, 12 * u, 6 * u, '#cbd5e1');
        fr(ctx, x + 6 * u, y + 11 * u, 12 * u, u, '#94a3b8');
        fr(ctx, x + 7 * u, y + 14 * u, 10 * u, 5 * u, '#d4dbe5');
        fr(ctx, x + 7 * u, y + 19 * u, 10 * u, u, '#94a3b8');
        r += dr; c += dc;
      }
    });
  }

  function drawExteriorObjects(ctx, map, grid, cs, timeMs) {
    if (!map) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, map.g * cs, map.g * cs);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;

    if (map.locId === 'sakura_alley') drawSakuraScene(ctx, map, cs, timeMs || 0);
    else if (map.locId === 'park_south') drawParkScene(ctx, map, cs);
    else if (map.locId === 'station_front') drawStationScene(ctx, map, cs, timeMs || 0);

    map.rects.forEach(rect => {
      if (rect.type === 'courtyard') drawCourtyard(ctx, rect, cs, map);
      else if (rect.type === 'house') drawHouse(ctx, rect, cs, map);
      else if (rect.type === 'parking') drawParking(ctx, rect, cs, map);
      else if (rect.type === 'parkette') drawParkette(ctx, rect, cs, map);
      else if (rect.type === 'station_pocket') drawStationPocket(ctx, rect, cs, map);
      else if (rect.type === 'vacant') drawVacant(ctx, rect, cs, map);
      else if (rect.type === 'garden') drawGardenPlot(ctx, rect, cs, map);
      else if (rect.type === 'strip') drawStrip(ctx, rect, cs, map);
    });
    drawRoadFurniture(ctx, map, grid, cs, timeMs || 0);
    drawEntrancePath(ctx, map, grid, cs);
    ctx.restore();
  }

  global.DXEnv = {
    getExteriorMap,
    drawGroundCell,
    drawLotCell,
    drawExteriorObjects,
    drawTrafficCar
  };
})(window);
