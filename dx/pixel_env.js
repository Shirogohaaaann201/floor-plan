'use strict';
/**
 * pixel_env.js
 * 完成図（家具付／空室／内見ツアー／チラシ）用の外構・周辺環境描画モジュール
 * - 車・車線：4方向車体描画＋日本式左側通行（敷地寄り＝反時計回り、狭路＝一方通行、広路/幹線＝2車線分離）
 * - 駅前立地：駅を北辺固定・上端見切れ配置＋連動踏切アニメ＋左右南は賑やかな駅前商店街
 * - 幹線道路＆立地境界：幹線道路をT字路・横断歩道・停止線つきで統合、海沿いは防波堤、公園・桜並木は入口/横断歩道接続
 * - 隣家：プレイヤー物件と同等スケール（約4〜6×3.3〜4.2マス）で外周見切れ配置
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
  const smooth01 = (v) => {
    const c = Math.max(0, Math.min(1, v));
    return c * c * (3 - 2 * c);
  };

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
      if (rem <= 6) s = rem;
      else if (rem - s < 2) s = Math.max(2, rem - 2);
      out.push(long === 'w'
        ? { r: rc.r, c: rc.c + pos, w: s, h: rc.h }
        : { r: rc.r + pos, c: rc.c, w: rc.w, h: s });
      pos += s;
      i++;
    }
    return out;
  }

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

  function pickType(rc, seed, g, fd, isStationDistrict) {
    if (Math.min(rc.w, rc.h) === 1) {
      if (isStationDistrict) {
        return (Math.max(rc.w, rc.h) >= 3 && rnd(seed, 'st1', rc.r, rc.c) % 2 === 0)
          ? { type: 'shop_strip', variant: rnd(seed, 'ssv', rc.r, rc.c) % 3 }
          : { type: 'strip', variant: rnd(seed, 'ss2', rc.r, rc.c) % 2 === 0 ? 'wall' : 'hedge' };
      }
      const v = rnd(seed, 'strip', rc.r, rc.c) % 3;
      return { type: 'strip', variant: ['hedge', 'wall', 'pole'][v] };
    }

    const touchesEdge = rc.r === 0 || rc.c === 0 || rc.r + rc.h === g || rc.c + rc.w === g;
    const box = calcHouseBox(rc, 24, g, fd);
    const canBeHouse = touchesEdge && box.hw >= 4.0 * 24 && box.hh >= 3.3 * 24;
    const canBeParking = rc.w >= 2 && rc.h >= 2;
    const v = rnd(seed, 'type', rc.r, rc.c) % 100;

    if (isStationDistrict) {
      if (canBeHouse && v < 46) return { type: 'shop_building', variant: rnd(seed, 'sbv', rc.r, rc.c) % 4 };
      if (canBeParking && v < 62) return { type: 'parking', variant: 1 };
      if (rc.w >= 2 && rc.h >= 2 && v < 90) return { type: 'shop_row', variant: rnd(seed, 'srv', rc.r, rc.c) % 4 };
      return { type: 'station_pocket', variant: 0 };
    }

    if (canBeHouse) {
      if (v < 58) return { type: 'house', variant: rnd(seed, 'hv', rc.r, rc.c) % 5 };
      if (canBeParking && v < 72) return { type: 'parking', variant: 0 };
      if (v < 86) return { type: 'parkette', variant: 0 };
      if (v < 94) return { type: 'vacant', variant: 0 };
      return { type: 'garden', variant: 0 };
    }
    if (canBeParking && v < 24) return { type: 'parking', variant: 0 };
    if (rc.w >= 2 && rc.h >= 2 && v >= 24 && v < 40) return { type: 'giant_tree', variant: 0 };
    if (v < 64) return { type: 'parkette', variant: 0 };
    if (v < 82) return { type: 'vacant', variant: 0 };
    return { type: 'garden', variant: 0 };
  }

  // 日本の左側通行に基づく「家寄り＝反時計回り / 外側＝時計回り」方向定義
  function getRoadDirs(facingDir) {
    if (facingDir === 'bottom') return { ccw: 'R', cw: 'L', horiz: true };
    if (facingDir === 'right')  return { ccw: 'U', cw: 'D', horiz: false };
    if (facingDir === 'top')    return { ccw: 'L', cw: 'R', horiz: true };
    return { ccw: 'D', cw: 'U', horiz: false }; // left
  }
  const FACING_TO_SIDE = { bottom: 'south', top: 'north', left: 'west', right: 'east' };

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
      lotType: (stageObj && stageObj.lotType) || '',
      cells: new Array(g * g).fill(null),
      rects: [],
      locRects: [],
      landmarks: [],
      entrances: [],
      stationNorthRows: 0,
      hasCrossing: false,
      crossingCols: [],
      crossingSide: null, // 'left' | 'right' | null
      hwBox: null,
      roadMeta: null
    };

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (cell && cell.type === tt.ENTRANCE) map.entrances.push({ r, c });
      }
    }

    const frontInfo = (r, c) => {
      if (facingDir === 'bottom' && r > bounds.maxR) return { dist: r - bounds.maxR, n: g - 1 - bounds.maxR, along: c };
      if (facingDir === 'top' && r < bounds.minR) return { dist: bounds.minR - r, n: bounds.minR, along: c };
      if (facingDir === 'right' && c > bounds.maxC) return { dist: c - bounds.maxC, n: g - 1 - bounds.maxC, along: r };
      if (facingDir === 'left' && c < bounds.minC) return { dist: bounds.minC - c, n: bounds.minC, along: r };
      return null;
    };
    const entAlong = new Set(map.entrances.map(e => (facingDir === 'bottom' || facingDir === 'top') ? e.c : e.r));

    // 北固定駅の範囲を計算
    if (locId === 'station_front' && bounds.minR >= 1) {
      if (facingDir === 'top') {
        map.stationNorthRows = bounds.minR >= 3 ? (bounds.minR - 2) : 1;
      } else {
        map.stationNorthRows = bounds.minR;
      }
    }

    // 外周に接しない閉じた障害物領域（中庭）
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
    const oceanCells = new Array(g * g).fill(false);

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (!cell || cell.type !== tt.OBSTACLE) continue;
        const inBand = isBand(r, c);
        if (locId === 'ocean_view' && inBand) {
          oceanCells[r * g + c] = true;
          continue;
        }

        const f = frontInfo(r, c);
        if (locId === 'highway_road' && inBand) {
          const isSw = f && (f.n === 1 || f.dist === 1);
          const isRd = f && f.n > 1 && f.dist >= 2;
          map.cells[r * g + c] = {
            t: 'loc_highway',
            crossRoad: Boolean(isRd),
            crossSidewalk: Boolean(isSw),
            sameSide: locSide === FACING_TO_SIDE[facingDir],
            aligned: Boolean(isSw && entAlong.has(f.along))
          };
          continue;
        }

        // 駅前立地（駅＝北端 r < minR に固定、線路 r === 0 と前面道路の交差は踏切に）
        if (locId === 'station_front') {
          const isNorthRailZone = r < map.stationNorthRows;
          if (facingDir === 'top' && bounds.minR === 1 && r === 0) {
            map.cells[r * g + c] = { t: 'loc_station', northArcade: true, aligned: entAlong.has(c) };
            locMask[r * g + c] = true;
            continue;
          }
          if (f && (facingDir === 'left' || facingDir === 'right' || facingDir === 'bottom' || (facingDir === 'top' && r >= map.stationNorthRows))) {
            const kind = (f.n === 1 || f.dist === 1) ? 'sidewalk' : 'road';
            const isCrossing = (r === 0) && (facingDir === 'left' || facingDir === 'right');
            map.cells[r * g + c] = {
              t: kind,
              outerIdx: f.n - f.dist,
              k: Math.max(0, f.n - 1),
              along: f.along,
              aligned: kind === 'sidewalk' && entAlong.has(f.along),
              isStation: true,
              isCrossing,
              crossWait: (r === 1 || (bounds.minR === 1 && r === 1)) && (facingDir === 'left' || facingDir === 'right') && kind === 'road'
            };
            if (isCrossing) {
              map.hasCrossing = true;
              map.crossingSide = facingDir;
              if (!map.crossingCols.includes(c)) map.crossingCols.push(c);
            }
            continue;
          }
          if (isNorthRailZone) {
            map.cells[r * g + c] = { t: 'loc_station' };
            locMask[r * g + c] = true;
            continue;
          }
          groundMask[r * g + c] = true;
          continue;
        }

        const parkHasFrontRowOnly = (locId === 'park_south' && facingDir === 'bottom' && f && f.n === 1);
        const parkBlocksFront = (locId === 'park_south' && facingDir === 'bottom' && f && f.n >= 2 && f.dist >= 2);
        if (f && (!inBand || (!parkBlocksFront && !parkHasFrontRowOnly))) {
          const kind = (f.n === 1 || f.dist === 1) ? 'sidewalk' : 'road';
          map.cells[r * g + c] = {
            t: kind,
            outerIdx: f.n - f.dist,
            k: Math.max(0, f.n - 1),
            along: f.along,
            aligned: kind === 'sidewalk' && entAlong.has(f.along),
            nearSakura: locId === 'sakura_alley',
            nearPark: locId === 'park_south',
            nearHighway: locId === 'highway_road'
          };
        } else if (inBand && (locId === 'sakura_alley' || locId === 'park_south')) {
          const kind = locId === 'sakura_alley' ? 'loc_sakura' : 'loc_park';
          map.cells[r * g + c] = {
            t: kind,
            frontOpen: Boolean(parkHasFrontRowOnly),
            aligned: Boolean(parkHasFrontRowOnly && f && entAlong.has(f.along))
          };
          locMask[r * g + c] = true;
        } else {
          groundMask[r * g + c] = true;
        }
      }
    }

    // 幹線道路メタ情報（T字路範囲・停止線位置・海/桜境界タグ）
    if (locId === 'highway_road') {
      let r0 = g, r1 = -1, c0 = g, c1 = -1, cr0 = g, cr1 = -1, cc0 = g, cc1 = -1;
      for (let r = 0; r < g; r++) {
        for (let c = 0; c < g; c++) {
          const ci = map.cells[r * g + c];
          if (!ci || ci.t !== 'loc_highway') continue;
          if (r < r0) r0 = r; if (r > r1) r1 = r;
          if (c < c0) c0 = c; if (c > c1) c1 = c;
          if (ci.crossRoad) {
            if (r < cr0) cr0 = r; if (r > cr1) cr1 = r;
            if (c < cc0) cc0 = c; if (c > cc1) cc1 = c;
          }
        }
      }
      if (r1 >= r0 && c1 >= c0) {
        const horiz = (locSide === 'north' || locSide === 'south');
        map.hwBox = {
          r0, r1, c0, c1, horiz,
          depth: horiz ? (r1 - r0 + 1) : (c1 - c0 + 1),
          hasCross: cr1 >= cr0,
          cr0, cr1, cc0, cc1,
          sameSide: locSide === FACING_TO_SIDE[facingDir]
        };
      }
    }

    // 道路・歩道への隣接情報（桜並木横断歩道／公園入口／海沿い防波堤／幹線道路停止線）
    const roadDirs = getRoadDirs(facingDir);
    let innerRoadPos = g, outerRoadPos = -1, roadK = 0;
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const ci = map.cells[r * g + c];
        if (!ci) continue;
        if (ci.t === 'road') {
          roadK = Math.max(roadK, ci.k);
          const pos = roadDirs.horiz ? r : c;
          const isInner = ci.outerIdx === ci.k - 1;
          const isOuter = ci.outerIdx === 0;
          if (isInner) innerRoadPos = pos;
          if (isOuter) outerRoadPos = pos;

          if (locId === 'highway_road') {
            if (c > 0 && map.cells[r * g + c - 1]?.t === 'loc_highway') ci.hwStop = 'left';
            if (c + 1 < g && map.cells[r * g + c + 1]?.t === 'loc_highway') ci.hwStop = 'right';
            if (r > 0 && map.cells[(r - 1) * g + c]?.t === 'loc_highway') ci.hwStop = 'top';
            if (r + 1 < g && map.cells[(r + 1) * g + c]?.t === 'loc_highway') ci.hwStop = 'bottom';
          }
          if (locId === 'sakura_alley') {
            if (roadDirs.horiz) {
              const pr = facingDir === 'bottom' ? bounds.maxR : bounds.minR;
              if (map.cells[pr * g + c]?.t === 'loc_sakura' && (c === 0 || map.cells[pr * g + c - 1]?.t !== 'loc_sakura')) {
                ci.sakuraCross = true;
              }
            } else {
              const pc = facingDir === 'right' ? bounds.maxC : bounds.minC;
              if (map.cells[r * g + pc]?.t === 'loc_sakura' && (r === 0 || map.cells[(r - 1) * g + pc]?.t !== 'loc_sakura')) {
                ci.sakuraCross = true;
              }
            }
          }
        }
        if (ci.t === 'sidewalk' && locId === 'sakura_alley') {
          if (roadDirs.horiz) {
            const pr = facingDir === 'bottom' ? bounds.maxR : bounds.minR;
            if (map.cells[pr * g + c]?.t === 'loc_sakura') ci.sakuraJoin = true;
          } else {
            const pc = facingDir === 'right' ? bounds.maxC : bounds.minC;
            if (map.cells[r * g + pc]?.t === 'loc_sakura') ci.sakuraJoin = true;
          }
        }
        if ((ci.t === 'road' || ci.t === 'sidewalk') && locId === 'ocean_view') {
          const edges = [];
          if (r > 0 && oceanCells[(r - 1) * g + c]) edges.push('top');
          if (r + 1 < g && oceanCells[(r + 1) * g + c]) edges.push('bottom');
          if (c > 0 && oceanCells[r * g + c - 1]) edges.push('left');
          if (c + 1 < g && oceanCells[r * g + c + 1]) edges.push('right');
          if (edges.length) ci.oceanEdges = edges;
        }
        if (ci.t === 'sidewalk' && locId === 'station_front' && r > 0 && map.cells[(r - 1) * g + c]?.t === 'loc_station') {
          ci.stationPromenade = true;
        }
        if (ci.t === 'sidewalk' && locId === 'park_south') {
          if (r + 1 < g && map.cells[(r + 1) * g + c]?.t === 'loc_park') ci.parkJoin = 'bottom';
          if (c > 0 && map.cells[r * g + c - 1]?.t === 'loc_park') ci.parkJoin = 'left';
          if (c + 1 < g && map.cells[r * g + c + 1]?.t === 'loc_park') ci.parkJoin = 'right';
        }
      }
    }
    if (roadK >= 1 && innerRoadPos < g && outerRoadPos >= 0) {
      map.roadMeta = {
        ...roadDirs,
        k: roadK,
        innerPos: innerRoadPos,
        outerPos: outerRoadPos
      };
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

    // ロの字中庭＆隅切り変形ポケットのみシンボル候補（一般欠け区画は通常ランダム判定へ）
    const landmarkMask = new Array(g * g).fill(false);
    const isCornerCut = (stageObj && stageObj.lotType === 'corner_cut');
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const idx = r * g + c;
        if (!groundMask[idx]) continue;
        const inBBox = r >= bounds.minR && r <= bounds.maxR && c >= bounds.minC && c <= bounds.maxC;
        if (enclosed[idx] || (inBBox && isCornerCut)) {
          landmarkMask[idx] = true;
          groundMask[idx] = false;
        }
      }
    }
    let giantTreeCount = 0;
    {
      const lSeen = new Array(g * g).fill(false);
      for (let sr = 0; sr < g; sr++) {
        for (let sc = 0; sc < g; sc++) {
          const sIdx = sr * g + sc;
          if (!landmarkMask[sIdx] || lSeen[sIdx]) continue;
          const comp = [];
          const stack = [[sr, sc]];
          lSeen[sIdx] = true;
          let r0 = g, r1 = -1, c0 = g, c1 = -1, sumR = 0, sumC = 0;
          while (stack.length) {
            const [cr, cc] = stack.pop();
            comp.push([cr, cc]);
            sumR += cr; sumC += cc;
            if (cr < r0) r0 = cr; if (cr > r1) r1 = cr;
            if (cc < c0) c0 = cc; if (cc > c1) c1 = cc;
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
              const nr = cr + dr, nc = cc + dc;
              if (nr < 0 || nr >= g || nc < 0 || nc >= g) return;
              const ni = nr * g + nc;
              if (!lSeen[ni] && landmarkMask[ni]) { lSeen[ni] = true; stack.push([nr, nc]); }
            });
          }
          const isCty = Boolean(enclosed[sr * g + sc]);
          const roll = rnd(seed, 'lm', sr, sc) % 100;
          const kind = (isCty ? roll < 65 : (roll < 35 && giantTreeCount < 1)) ? 'tree' : 'pond';
          if (kind === 'tree') giantTreeCount++;
          const lm = {
            id: map.landmarks.length,
            cells: comp,
            area: comp.length,
            r0, r1, c0, c1,
            w: c1 - c0 + 1,
            h: r1 - r0 + 1,
            cxUnit: (sumC / comp.length) + 0.5,
            cyUnit: (sumR / comp.length) + 0.5,
            isCourtyard: isCty,
            kind
          };
          map.landmarks.push(lm);
          comp.forEach(([cr, cc]) => {
            map.cells[cr * g + cc] = { t: 'landmark_ground', landmark: lm };
          });
        }
      }
    }

    let parkingCount = 0;
    const isStationDistrict = (locId === 'station_front');
    extractRects(groundMask).forEach(rc => {
      splitRect(rc, seed).forEach(sub => {
        let t = pickType(sub, seed, g, facingDir, isStationDistrict);
        if (t.type === 'giant_tree') {
          if (giantTreeCount >= 1) t = { type: 'parkette', variant: 0 };
          else giantTreeCount++;
        }
        if (t.type === 'parking') {
          if (parkingCount >= 2) t = { type: isStationDistrict ? 'shop_row' : 'parkette', variant: 0 };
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
    if (inner && !cellInfo.isCrossing) {
      if (facingDir === 'bottom') fr(ctx, x, y, cs, gut, '#6b7280');
      if (facingDir === 'top') fr(ctx, x, y + cs - gut, cs, gut, '#6b7280');
      if (facingDir === 'right') fr(ctx, x, y, gut, cs, '#6b7280');
      if (facingDir === 'left') fr(ctx, x + cs - gut, y, gut, cs, '#6b7280');
    }
    if (outer && !cellInfo.isCrossing) {
      const ln = 2 * u;
      if (facingDir === 'bottom') fr(ctx, x, y + cs - 5 * u, cs, ln, '#e5e7eb');
      if (facingDir === 'top') fr(ctx, x, y + 3 * u, cs, ln, '#e5e7eb');
      if (facingDir === 'right') fr(ctx, x + cs - 5 * u, y, ln, cs, '#e5e7eb');
      if (facingDir === 'left') fr(ctx, x + 3 * u, y, ln, cs, '#e5e7eb');
    }
    const mid = Math.floor((cellInfo.k - 1) / 2);
    if (cellInfo.k >= 3 && cellInfo.outerIdx === mid && !cellInfo.isCrossing) {
      if (horiz) {
        fr(ctx, x + 2 * u, y + 11 * u, 8 * u, 2 * u, '#facc15');
        fr(ctx, x + 14 * u, y + 11 * u, 8 * u, 2 * u, '#facc15');
      } else {
        fr(ctx, x + 11 * u, y + 2 * u, 2 * u, 8 * u, '#facc15');
        fr(ctx, x + 11 * u, y + 14 * u, 2 * u, 8 * u, '#facc15');
      }
    }
    // 桜並木・幹線道路交差の横断歩道・停止線
    if (cellInfo.sakuraCross) {
      for (let k = 0; k < 3; k++) {
        if (horiz) fr(ctx, x + 4 * u, y + (4 + k * 7) * u, cs - 8 * u, 3.5 * u, '#e2e8f0');
        else fr(ctx, x + (4 + k * 7) * u, y + 4 * u, 3.5 * u, cs - 8 * u, '#e2e8f0');
      }
    }
    if (cellInfo.hwStop) {
      const st = cellInfo.hwStop;
      for (let k = 0; k < 3; k++) {
        if (st === 'left' || st === 'right') {
          const bx = st === 'left' ? (x + 2 * u) : (x + cs - 10 * u);
          fr(ctx, bx, y + (3 + k * 7) * u, 8 * u, 3.5 * u, '#f8fafc');
        } else {
          const by = st === 'top' ? (y + 2 * u) : (y + cs - 10 * u);
          fr(ctx, x + (3 + k * 7) * u, by, 3.5 * u, 8 * u, '#f8fafc');
        }
      }
      if (st === 'left') fr(ctx, x + 12 * u, y + 2 * u, 2 * u, cs - 4 * u, '#f8fafc');
      if (st === 'right') fr(ctx, x + cs - 14 * u, y + 2 * u, 2 * u, cs - 4 * u, '#f8fafc');
      if (st === 'top') fr(ctx, x + 2 * u, y + 12 * u, cs - 4 * u, 2 * u, '#f8fafc');
      if (st === 'bottom') fr(ctx, x + 2 * u, y + cs - 14 * u, cs - 4 * u, 2 * u, '#f8fafc');
    }
  }

  function drawSidewalkCell(ctx, x, y, cs, cellInfo, facingDir, r, c) {
    const u = cs / 24;
    const grey = cellInfo.isStation || cellInfo.nearHighway;
    const base = grey ? '#cbd5e1' : (cellInfo.nearSakura ? '#ded6dc' : '#d9d5cc');
    const line = grey ? '#94a3b8' : (cellInfo.nearSakura ? '#cbc0c8' : '#c8c3b8');
    fr(ctx, x, y, cs, cs, base);
    if (grey && (((r >> 1) + (c >> 1)) % 2 === 0)) fr(ctx, x, y, cs, cs, '#c4cede');
    if (r % 2 === 1) fr(ctx, x, y + cs - u, cs, u, line);
    if (c % 2 === 1) fr(ctx, x + cs - u, y, u, cs, line);
    speckle(ctx, x, y, cs, r, c, ['#e8e5de', '#cfcabf'], 2, 2);
    const cb = 3 * u;
    const edge = cellInfo.k >= 1 ? '#9ca3af' : '#94a3b8';
    if (!cellInfo.isCrossing && !cellInfo.parkJoin && !cellInfo.stationPromenade) {
      if (facingDir === 'bottom') { fr(ctx, x, y + cs - cb, cs, cb, edge); fr(ctx, x, y + cs - cb, cs, u, '#e5e7eb'); }
      if (facingDir === 'top') { fr(ctx, x, y, cs, cb, edge); fr(ctx, x, y + cb - u, cs, u, '#e5e7eb'); }
      if (facingDir === 'right') { fr(ctx, x + cs - cb, y, cb, cs, edge); fr(ctx, x + cs - cb, y, u, cs, '#e5e7eb'); }
      if (facingDir === 'left') { fr(ctx, x, y, cb, cs, edge); fr(ctx, x + cb - u, y, u, cs, '#e5e7eb'); }
    }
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
    } else if (rect.type === 'courtyard' || rect.type === 'parkette' || rect.type === 'giant_tree') {
      fr(ctx, x, y, cs, cs, '#7fbf63');
      speckle(ctx, x, y, cs, r, c, ['#73b258', '#92cf74', '#fde68a'], 6, 8);
    } else if (rect.type === 'station_pocket' || rect.type === 'shop_row' || rect.type === 'shop_building' || rect.type === 'shop_strip') {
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
    if (cellInfo.t === 'landmark_ground') {
      const u = cs / 24;
      fr(ctx, x, y, cs, cs, '#72b95b');
      speckle(ctx, x, y, cs, r, c, ['#64a84f', '#88cb6f', '#fef08a'], 6, 15);
      if (c > 0 && map.cells[r * map.g + c - 1]?.t !== 'landmark_ground') fr(ctx, x, y, 1.5 * u, cs, '#a89f96');
      if (c + 1 < map.g && map.cells[r * map.g + c + 1]?.t !== 'landmark_ground') fr(ctx, x + cs - 1.5 * u, y, 1.5 * u, cs, '#a89f96');
      if (r > 0 && map.cells[(r - 1) * map.g + c]?.t !== 'landmark_ground') fr(ctx, x, y, cs, 1.5 * u, '#a89f96');
      if (r + 1 < map.g && map.cells[(r + 1) * map.g + c]?.t !== 'landmark_ground') fr(ctx, x, y + cs - 1.5 * u, cs, 1.5 * u, '#a89f96');
      return true;
    }
    if (cellInfo.t === 'loc_highway') {
      fr(ctx, x, y, cs, cs, '#374151');
      speckle(ctx, x, y, cs, r, c, ['#424d5c', '#2d3643'], 4, 14);
      return true;
    }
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
      fr(ctx, x, y, cs, cs, '#6cb75c');
      speckle(ctx, x, y, cs, r, c, ['#5ea64e', '#7ec66d', '#fef08a'], 5, 12);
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
     3. 敷地内の余り敷地（砂利）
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
     4. 2.5D 共通パーツ（木・桜・ベンチ・街灯・4方向対応実車）
  ============================================================ */
  const ROOFS = [
    { hi: '#e2674a', lo: '#b8442c', rim: '#7f2d1c' },
    { hi: '#5b8def', lo: '#3a63c0', rim: '#243f80' },
    { hi: '#7a8798', lo: '#566273', rim: '#35404d' },
    { hi: '#4fb46a', lo: '#2f8a49', rim: '#1d5a30' },
    { hi: '#c9884a', lo: '#9a6330', rim: '#5f3a17' }
  ];

  // 16×16 ドット絵調ツリー（縁取り＋階段状クラスタ＋木陰ハイライト）
  function drawTree(ctx, cx, cy, r, tone, blossom = false, paletteOverride = null) {
    const p = Math.max(1, (r * 2) / 14);
    const pr = (gx, gy, gw, gh, col) => fr(ctx, cx + gx * p, cy + gy * p, gw * p, gh * p, col);

    // ステップ接地影
    pr(-4.5, 4.5, 9, 1.2, 'rgba(15,23,42,0.22)');
    pr(-3.5, 5.5, 7, 1.0, 'rgba(15,23,42,0.16)');

    // 幹（黒縁＋明暗木目）
    pr(-1.5, 1.0, 3.0, 4.2, '#3f230e');
    pr(-0.9, 1.0, 1.0, 3.8, '#8a522a');
    pr(0.1, 1.0, 0.8, 3.8, '#5c371e');

    // 輪郭外枠（階段状ドット絵シルエット）
    const outCol = (paletteOverride && paletteOverride.out) || (blossom ? '#831843' : '#14532d');
    const shdCol = (paletteOverride && paletteOverride.shd) || (blossom ? '#be185d' : '#15803d');
    const midCol = (paletteOverride && paletteOverride.mid) || (blossom ? (tone ? '#ec4899' : '#f472b6') : (tone ? '#2f8540' : '#16a34a'));
    const hiCol  = (paletteOverride && paletteOverride.hi)  || (blossom ? '#f9a8d4' : '#4ade80');
    const dotCol = (paletteOverride && paletteOverride.dot) || (blossom ? '#fce7f3' : '#bbf7d0');

    const oy = -1.8;
    const outline = [
      [-3, -6, 6, 1.2], [-5, -5, 10, 1.4], [-6.5, -3.6, 13, 3.0],
      [-7, -1.6, 14, 3.0], [-6, 1.0, 12, 1.6], [-4, 2.2, 8, 1.2]
    ];
    outline.forEach(([gx, gy, gw, gh]) => pr(gx, gy + oy, gw, gh, outCol));

    // 下層陰影葉群
    pr(-5.8, -3.0 + oy, 11.6, 4.5, shdCol);
    pr(-4.2, 1.0 + oy, 8.4, 1.2, shdCol);

    // メイン葉クラスタ（もこもこ段差）
    pr(-5.4, -3.2 + oy, 5.5, 4.2, midCol);
    pr(0.2, -2.6 + oy, 5.4, 4.0, midCol);
    pr(-3.6, -5.0 + oy, 7.2, 4.6, midCol);

    // 左上ハイライト葉＋ドット抜き
    pr(-3.2, -4.4 + oy, 4.2, 2.4, hiCol);
    pr(-4.8, -2.4 + oy, 2.6, 1.8, hiCol);
    pr(1.0, -3.2 + oy, 2.4, 1.6, hiCol);
    pr(-2.6, -4.0 + oy, 1.2, 1.2, dotCol);
    pr(-4.2, -1.8 + oy, 1.0, 1.0, dotCol);
    pr(1.6, -2.6 + oy, 1.0, 1.0, dotCol);
  }

  // 中庭（ロの字）・変形ポケット用 シンボル大木 / 石池（幅に収まるスケール）
  function drawLandmarkTree(ctx, lm, cs, map) {
    const u = cs / 24;
    const cx = lm.cxUnit * cs;
    const cy = lm.cyUnit * cs;
    if (lm.kind === 'pond') {
      drawPixelPond(ctx, cx, cy, Math.min(lm.w, lm.h) * cs * 0.56);
      return;
    }
    const maxR = Math.max(0.75 * cs, Math.min(lm.w, lm.h) * 0.44 * cs);
    const r = Math.min(1.42 * cs, maxR, Math.max(0.86 * cs, Math.sqrt(lm.area) * 0.40 * cs));
    const p = Math.max(1.2, (r * 2) / 20);
    const pr = (gx, gy, gw, gh, col) => fr(ctx, cx + gx * p, cy + gy * p, gw * p, gh * p, col);
    const isSakura = map.locId === 'sakura_alley';

    // 根元の石縁・植え込み＆ベンチ（面積2以上）
    const baseY = cy + 6.8 * p;
    if (lm.area >= 4) {
      fr(ctx, cx - 10 * u, baseY - 3 * u, 20 * u, 6 * u, '#78716c');
      fr(ctx, cx - 9 * u, baseY - 2 * u, 18 * u, 4 * u, '#4d7c0f');
      if (lm.w >= 3) drawBench(ctx, cx - 18 * u, cy + 5 * u, cs);
    }

    // ステップ接地影
    pr(-7, 6.2, 14, 1.5, 'rgba(15,23,42,0.24)');
    pr(-5.5, 7.5, 11, 1.2, 'rgba(15,23,42,0.16)');

    // 根張り付き太幹
    pr(-3.2, 5.2, 6.4, 2.0, '#3f230e');
    pr(-2.2, 0.5, 4.4, 6.2, '#3f230e');
    pr(-1.5, 0.5, 1.6, 6.0, '#8a522a');
    pr(0.1, 0.5, 1.2, 6.0, '#5c371e');
    pr(-2.4, 5.4, 1.2, 1.2, '#7c4a26');
    pr(1.2, 5.4, 1.2, 1.2, '#5c371e');

    // 多段クラスタ巨木冠
    const outCol = isSakura ? '#831843' : '#14532d';
    const shdCol = isSakura ? '#be185d' : '#15803d';
    const midCol = isSakura ? '#ec4899' : '#16a34a';
    const hiCol  = isSakura ? '#f9a8d4' : '#4ade80';
    const dotCol = isSakura ? '#fce7f3' : '#bbf7d0';
    const oy = -2.0;
    const clusters = [
      [-6.5, -2.5, 7.2, 5.8], [0.0, -2.8, 7.0, 5.8],
      [-4.2, -7.2, 8.8, 6.4], [-9.2, -0.2, 6.2, 4.8],
      [3.4, -0.4, 6.2, 4.8],  [-5.2, 1.0, 10.6, 3.8]
    ];
    clusters.forEach(([gx, gy, gw, gh]) => pr(gx - 0.8, gy - 0.8 + oy, gw + 1.6, gh + 1.6, outCol));
    clusters.forEach(([gx, gy, gw, gh]) => pr(gx, gy + oy, gw, gh, shdCol));
    [[-6.0, -2.5, 6.4, 4.4], [0.2, -2.6, 6.0, 4.4], [-3.8, -6.8, 7.8, 5.2], [-8.4, -0.4, 4.8, 3.4], [3.6, -0.5, 4.6, 3.4]]
      .forEach(([gx, gy, gw, gh]) => pr(gx, gy + oy, gw, gh, midCol));
    [[-3.2, -6.2, 4.8, 2.8], [-7.4, -1.8, 3.8, 2.2], [1.2, -2.2, 3.2, 2.0]]
      .forEach(([gx, gy, gw, gh]) => pr(gx, gy + oy, gw, gh, hiCol));
    [[-2.4, -5.6], [-0.4, -4.8], [-6.4, -1.2], [2.2, -1.6], [-3.8, -2.2], [5.2, 0.2]]
      .forEach(([gx, gy]) => pr(gx, gy + oy, 1.1, 1.1, dotCol));
  }

  function drawUtilityPole(ctx, cx, by, cs, horiz) {
    const u = cs / 24;
    circle(ctx, cx, by, 2.2 * u, 'rgba(15,23,42,0.22)');
    // コンクリート電柱本体
    fr(ctx, cx - 1.5 * u, by - 16 * u, 3 * u, 16 * u, '#334155');
    fr(ctx, cx - u, by - 15.5 * u, 1.6 * u, 15 * u, '#94a3b8');
    // 変圧器ドラム
    fr(ctx, cx - 3 * u, by - 10 * u, 2.6 * u, 4.5 * u, '#1e293b');
    fr(ctx, cx - 2.5 * u, by - 9.5 * u, 1.6 * u, 3.5 * u, '#475569');
    // 腕金＋碍子
    if (horiz) {
      fr(ctx, cx - 5 * u, by - 14.5 * u, 10 * u, 1.5 * u, '#334155');
      dot(ctx, cx - 4 * u, by - 15.5 * u, 1.4 * u, '#f8fafc');
      dot(ctx, cx + 2.6 * u, by - 15.5 * u, 1.4 * u, '#f8fafc');
    } else {
      fr(ctx, cx - 4 * u, by - 14.5 * u, 8 * u, 1.5 * u, '#334155');
      dot(ctx, cx - 3 * u, by - 15.5 * u, 1.4 * u, '#f8fafc');
      dot(ctx, cx + 1.6 * u, by - 15.5 * u, 1.4 * u, '#f8fafc');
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

  // 4方向完全対応の 2.5D 実車描画 (dir: 'R'|'L'|'D'|'U')
  function drawCar(ctx, x, y, w, h, dirOrVert, body, hi) {
    const dir = dirOrVert === true ? 'D' : (dirOrVert === false ? 'R' : (dirOrVert || 'R'));
    const u = Math.min(w, h) / 20;
    fr(ctx, x + 1, y + 2, w, h, 'rgba(15,23,42,0.24)');
    if (dir === 'D' || dir === 'U') {
      fr(ctx, x - 1.4 * u, y + h * 0.16, w + 2.8 * u, h * 0.17, '#1e293b');
      fr(ctx, x - 1.4 * u, y + h * 0.67, w + 2.8 * u, h * 0.17, '#1e293b');
      fr(ctx, x, y, w, h, '#0f172a');
      fr(ctx, x + 1.5 * u, y + 1.5 * u, w - 3 * u, h - 3 * u, body);
      fr(ctx, x + 1.5 * u, y + h - 3.5 * u, w - 3 * u, 2 * u, 'rgba(15,23,42,0.24)');
      if (dir === 'D') {
        fr(ctx, x + 2.5 * u, y + h * 0.22, w - 5 * u, h * 0.40, hi);
        fr(ctx, x + 2.5 * u, y + h * 0.56, w - 5 * u, h * 0.17, '#bae6fd');
        fr(ctx, x + 3 * u, y + h * 0.16, w - 6 * u, h * 0.08, '#94a3b8');
        fr(ctx, x + 2.5 * u, y + h - 3.4 * u, 3 * u, 2 * u, '#fef08a');
        fr(ctx, x + w - 5.5 * u, y + h - 3.4 * u, 3 * u, 2 * u, '#fef08a');
        fr(ctx, x + 2.5 * u, y + 1.6 * u, 2.5 * u, 1.4 * u, '#dc2626');
        fr(ctx, x + w - 5 * u, y + 1.6 * u, 2.5 * u, 1.4 * u, '#dc2626');
      } else {
        fr(ctx, x + 2.5 * u, y + h * 0.38, w - 5 * u, h * 0.40, hi);
        fr(ctx, x + 2.5 * u, y + h * 0.24, w - 5 * u, h * 0.17, '#bae6fd');
        fr(ctx, x + 3 * u, y + h * 0.76, w - 6 * u, h * 0.08, '#94a3b8');
        fr(ctx, x + 2.5 * u, y + 1.6 * u, 3 * u, 2 * u, '#fef08a');
        fr(ctx, x + w - 5.5 * u, y + 1.6 * u, 3 * u, 2 * u, '#fef08a');
        fr(ctx, x + 2.5 * u, y + h - 3.2 * u, 2.5 * u, 1.4 * u, '#dc2626');
        fr(ctx, x + w - 5 * u, y + h - 3.2 * u, 2.5 * u, 1.4 * u, '#dc2626');
      }
    } else {
      fr(ctx, x + w * 0.16, y + h - 1.5 * u, w * 0.19, 3 * u, '#1e293b');
      fr(ctx, x + w * 0.65, y + h - 1.5 * u, w * 0.19, 3 * u, '#1e293b');
      fr(ctx, x, y, w, h, '#0f172a');
      fr(ctx, x + 1.5 * u, y + 1.5 * u, w - 3 * u, h - 3 * u, body);
      fr(ctx, x + 1.5 * u, y + h - 3.5 * u, w - 3 * u, 2 * u, 'rgba(15,23,42,0.22)');
      if (dir === 'R') {
        fr(ctx, x + w * 0.22, y + 2.5 * u, w * 0.40, h - 6 * u, hi);
        fr(ctx, x + w * 0.56, y + 3 * u, w * 0.17, h - 7 * u, '#bae6fd');
        fr(ctx, x + w * 0.15, y + 3.5 * u, w * 0.08, h - 8 * u, '#94a3b8');
        fr(ctx, x + w - 3.5 * u, y + 2.5 * u, 2 * u, 3 * u, '#fef08a');
        fr(ctx, x + w - 3.5 * u, y + h - 5.5 * u, 2 * u, 3 * u, '#fef08a');
        fr(ctx, x + 1.6 * u, y + 2.5 * u, 1.4 * u, 2.5 * u, '#dc2626');
        fr(ctx, x + 1.6 * u, y + h - 5 * u, 1.4 * u, 2.5 * u, '#dc2626');
      } else {
        fr(ctx, x + w * 0.38, y + 2.5 * u, w * 0.40, h - 6 * u, hi);
        fr(ctx, x + w * 0.24, y + 3 * u, w * 0.17, h - 7 * u, '#bae6fd');
        fr(ctx, x + w * 0.77, y + 3.5 * u, w * 0.08, h - 8 * u, '#94a3b8');
        fr(ctx, x + 1.6 * u, y + 2.5 * u, 2 * u, 3 * u, '#fef08a');
        fr(ctx, x + 1.6 * u, y + h - 5.5 * u, 2 * u, 3 * u, '#fef08a');
        fr(ctx, x + w - 3.2 * u, y + 2.5 * u, 1.4 * u, 2.5 * u, '#dc2626');
        fr(ctx, x + w - 3.2 * u, y + h - 5 * u, 1.4 * u, 2.5 * u, '#dc2626');
      }
    }
  }

  function drawTrafficCar(ctx, cx, cy, cs, dirOrHoriz, colorKind, laneWidthScale = 0.84) {
    const dir = dirOrHoriz === true ? 'R' : (dirOrHoriz === false ? 'D' : (dirOrHoriz || 'R'));
    const horiz = (dir === 'R' || dir === 'L');
    const palette = colorKind === 'blue' ? ['#3b82f6', '#93c5fd']
      : (colorKind === 'white' ? ['#f8fafc', '#e2e8f0']
        : (colorKind === 'yellow' ? ['#eab308', '#fef08a'] : ['#ef4444', '#fca5a5']));
    const w = horiz ? 1.82 * cs : laneWidthScale * cs;
    const h = horiz ? laneWidthScale * cs : 1.82 * cs;
    drawCar(ctx, cx - w / 2, cy - h / 2, w, h, dir, palette[0], palette[1]);
  }

  function drawTrafficCarRot(ctx, cx, cy, cs, angleRad, colorKind, laneWidthScale = 0.84) {
    const palette = colorKind === 'blue' ? ['#3b82f6', '#93c5fd']
      : (colorKind === 'white' ? ['#f8fafc', '#e2e8f0']
        : (colorKind === 'yellow' ? ['#eab308', '#fef08a'] : ['#ef4444', '#fca5a5']));
    const w = 1.82 * cs, h = laneWidthScale * cs;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    drawCar(ctx, -w / 2, -h / 2, w, h, 'R', palette[0], palette[1]);
    ctx.restore();
  }

  function drawVendingMachine(ctx, x, y, cs, blueTone) {
    const u = cs / 24;
    fr(ctx, x, y + 8 * u, 6 * u, 1.5 * u, 'rgba(15,23,42,0.22)');
    fr(ctx, x, y, 6 * u, 8.5 * u, '#1e293b');
    fr(ctx, x + 0.8 * u, y + 0.8 * u, 4.4 * u, 7 * u, blueTone ? '#0284c7' : '#dc2626');
    fr(ctx, x + 1.2 * u, y + 1.4 * u, 3.6 * u, 3 * u, '#f8fafc');
    dot(ctx, x + 1.6 * u, y + 2 * u, u, '#38bdf8');
    dot(ctx, x + 3 * u, y + 2 * u, u, '#4ade80');
    fr(ctx, x + 1.5 * u, y + 5.6 * u, 3 * u, 1.4 * u, '#0f172a');
  }

  /* ============================================================
     5. 住宅街区・駅前商店街オブジェクト
  ============================================================ */
  function drawHouse(ctx, rect, cs, map, opts = null) {
    const g0 = (map && map.g) || 12;
    const fd = (opts && opts.facingDir) || (map && map.facingDir) || 'bottom';
    const box = (opts && opts.box) ? opts.box : calcHouseBox(rect, cs, g0, fd);
    const { x0, x1, y0, y1, hw, hh, px, py, pw, ph } = box;
    if (hw < cs * 1.6 || hh < cs * 1.4) return;

    const clipX0 = (opts && opts.clip) ? opts.clip.x0 : 0;
    const clipX1 = (opts && opts.clip) ? opts.clip.x1 : (g0 * cs);
    const clipY0 = (opts && opts.clip) ? opts.clip.y0 : 0;
    const clipY1 = (opts && opts.clip) ? opts.clip.y1 : (g0 * cs);

    let facesRoad = false;
    if (opts && typeof opts.facesRoad === 'boolean') {
      facesRoad = opts.facesRoad;
    } else if (map && map.cells) {
      const midR = Math.min(g0 - 1, Math.max(0, fd === 'bottom' ? rect.r + rect.h : (fd === 'top' ? rect.r - 1 : rect.r + Math.floor(rect.h / 2))));
      const midC = Math.min(g0 - 1, Math.max(0, fd === 'right' ? rect.c + rect.w : (fd === 'left' ? rect.c - 1 : rect.c + Math.floor(rect.w / 2))));
      const beyond = map.cells[midR * g0 + midC];
      facesRoad = Boolean(beyond && beyond.t === 'sidewalk');
    }
    const roof = ROOFS[Math.abs(rect.variant || 0) % ROOFS.length];
    const u = cs / 24;
    const seed = (map && map.seed) || 1;

    const dcx = (fd === 'bottom' || fd === 'top')
      ? x0 + hw * (0.35 + (rnd(seed, 'door', rect.id) % 30) / 100) : 0;
    const dcy = (fd === 'left' || fd === 'right')
      ? y0 + hh * (0.35 + (rnd(seed, 'door', rect.id) % 30) / 100) : 0;
    const pathW = 0.36 * cs;
    if (facesRoad) {
      if (fd === 'bottom' && py + ph > y1) fr(ctx, dcx - pathW / 2, y1, pathW, py + ph - y1, '#e7e5e4');
      if (fd === 'top' && y0 > py) fr(ctx, dcx - pathW / 2, py, pathW, y0 - py, '#e7e5e4');
      if (fd === 'right' && px + pw > x1) fr(ctx, x1, dcy - pathW / 2, px + pw - x1, pathW, '#e7e5e4');
      if (fd === 'left' && x0 > px) fr(ctx, px, dcy - pathW / 2, x0 - px, pathW, '#e7e5e4');
    }

    const wallH = Math.max(9 * u, Math.min(13 * u, hh * 0.30));
    const roofBot = y1 - wallH + 2 * u;
    const roofH = roofBot - y0;
    const wallCols = ['#f8fafc', '#fef3c7', '#e2e8f0', '#f1f5f9', '#fef9c3'];
    const wallCol = wallCols[Math.abs(rect.variant || 0) % wallCols.length];

    fr(ctx, x0 + u, y1, hw, 3.5 * u, 'rgba(15,23,42,0.22)');
    fr(ctx, x0, y1 - wallH, hw, wallH, '#1e293b');
    fr(ctx, x0 + u, y1 - wallH, hw - 2 * u, wallH - u, wallCol);
    fr(ctx, x0 + u, y1 - 2.4 * u, hw - 2 * u, 1.5 * u, '#64748b');
    fr(ctx, x0 + u, y1 - wallH, hw - 2 * u, 2 * u, 'rgba(15,23,42,0.18)');

    const winW = Math.min(0.60 * cs, hw * 0.16);
    const winH = Math.max(4 * u, wallH * 0.48);
    const winY = y1 - wallH + Math.max(2.5 * u, (wallH - winH) * 0.42);
    const drawWin = (wx) => {
      if (wx < clipX0 || wx + winW > clipX1) return;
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
      for (let wx = x0 + 0.55 * cs; wx + winW <= x1 - 0.45 * cs; wx += step) drawWin(wx);
    }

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

    const extra = rnd(seed, 'extra', rect.id) % 3;
    const visX0 = Math.max(ix + 4 * u, clipX0 + 4 * u), visX1 = Math.min(ix + iw - 4 * u, clipX1 - 4 * u);
    const visY0 = Math.max(iy + 3 * u, clipY0 + 4 * u), visY1 = Math.min(iy + ih - 3 * u, clipY1 - 4 * u);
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

    if (!(opts && opts.skipTree)) {
      const bush = rnd(seed, 'bush', rect.id) % 3;
      if (bush !== 2) {
        const leftPad = x0 - px, rightPad = (px + pw) - x1, botPad = (py + ph) - y1;
        let tx = null, ty = null;
        if (leftPad >= 0.45 * cs && x0 > clipX0) {
          tx = px + leftPad * 0.5; ty = Math.min(clipY1 - 0.35 * cs, Math.max(clipY0 + 0.45 * cs, py + 0.5 * cs));
        } else if (rightPad >= 0.45 * cs && x1 < clipX1) {
          tx = x1 + rightPad * 0.5; ty = Math.min(clipY1 - 0.35 * cs, Math.max(clipY0 + 0.45 * cs, py + 0.5 * cs));
        } else if (botPad >= 0.55 * cs && y1 < clipY1) {
          tx = Math.min(clipX1 - 0.4 * cs, Math.max(clipX0 + 0.4 * cs, px + 0.5 * cs));
          ty = y1 + botPad * 0.55;
        }
        if (tx !== null) drawTree(ctx, tx, ty, 0.24 * cs, bush % 2);
      }
    }

    if (!facesRoad) return;
    if (fd === 'top' && y0 > clipY0) fr(ctx, dcx - 0.25 * cs, y0 - 1.5 * u, 0.5 * cs, 2.5 * u, '#78350f');
    if (fd === 'right' && x1 < clipX1) fr(ctx, x1 - u, dcy - 0.25 * cs, 2.5 * u, 0.5 * cs, '#78350f');
    if (fd === 'left' && x0 > clipX0) fr(ctx, x0 - 1.5 * u, dcy - 0.25 * cs, 2.5 * u, 0.5 * cs, '#78350f');
  }

  // 駅前商店街・商業ビル（駅周辺の左右・南に配置、カラフル軒先テント・ショーウィンドウ・屋上室外機）
  const SHOP_THEMES = [
    { wall: '#fef3c7', para: '#7c2d12', roof: '#9a6330', deck: '#b45309', aw1: '#ef4444', aw2: '#f8fafc', sign: '#dc2626' },
    { wall: '#f1f5f9', para: '#1e3a8a', roof: '#475569', deck: '#64748b', aw1: '#0284c7', aw2: '#f8fafc', sign: '#2563eb' },
    { wall: '#ecfdf5', para: '#14532d', roof: '#57534e', deck: '#78716c', aw1: '#16a34a', aw2: '#fef9c3', sign: '#15803d' },
    { wall: '#fff7ed', para: '#44403c', roof: '#78716c', deck: '#a8a29e', aw1: '#d97706', aw2: '#fef3c7', sign: '#ea580c' }
  ];

  function drawShopBuilding(ctx, rect, cs, map, opts = null) {
    const g0 = (map && map.g) || 12;
    const fd = (opts && opts.facingDir) || (map && map.facingDir) || 'bottom';
    const box = (opts && opts.box) ? opts.box : calcHouseBox(rect, cs, g0, fd);
    const { x0, x1, y0, y1, hw, hh, px, py, pw, ph } = box;
    if (hw < cs * 1.6 || hh < cs * 1.4) return;
    const u = cs / 24;
    const clipX0 = (opts && opts.clip) ? opts.clip.x0 : 0;
    const clipX1 = (opts && opts.clip) ? opts.clip.x1 : (g0 * cs);
    const clipY0 = (opts && opts.clip) ? opts.clip.y0 : 0;
    const clipY1 = (opts && opts.clip) ? opts.clip.y1 : (g0 * cs);
    const isModern = Boolean(opts && opts.modern);
    const modernThemes = [
      { wall: '#e2e8f0', para: '#334155', roof: '#94a3b8', deck: '#cbd5e1', aw1: '#0284c7', aw2: '#e0f2fe', sign: '#0284c7' },
      { wall: '#f1f5f9', para: '#475569', roof: '#cbd5e1', deck: '#e2e8f0', aw1: '#0f766e', aw2: '#ccfbf1', sign: '#0f766e' },
      { wall: '#eef2f6', para: '#1e293b', roof: '#64748b', deck: '#94a3b8', aw1: '#2563eb', aw2: '#dbeafe', sign: '#38bdf8' }
    ];
    const th = (opts && opts.themeOverride) || (isModern ? modernThemes : SHOP_THEMES)[Math.abs(rect.variant || 0) % (isModern ? modernThemes.length : SHOP_THEMES.length)];
    // 画面下端に接する商店ビルは軒先が見切れないよう下マージンを画面内に収める
    const visY1 = (opts && opts.box) ? y1 : Math.min(y1, clipY1 - 2 * u);
    const wallH = Math.max(11 * u, Math.min(15 * u, hh * 0.32));
    const roofBot = visY1 - wallH + 2 * u;
    const roofH = Math.max(12 * u, roofBot - y0);

    fr(ctx, x0 + u, visY1, hw, 3 * u, 'rgba(15,23,42,0.22)');
    fr(ctx, x0, visY1 - wallH, hw, wallH, '#1e293b');
    fr(ctx, x0 + u, visY1 - wallH, hw - 2 * u, wallH - u, th.wall);
    for (let wx = x0 + 0.42 * cs; wx + 0.72 * cs <= x1 - 0.35 * cs; wx += 1.20 * cs) {
      if (wx >= clipX0 && wx + 0.72 * cs <= clipX1) {
        if (isModern) {
          fr(ctx, wx, visY1 - wallH + 3.5 * u, 0.72 * cs, wallH - 5 * u, '#334155');
          fr(ctx, wx + u, visY1 - wallH + 4.5 * u, 0.72 * cs - 2 * u, wallH - 7 * u, '#7dd3fc');
          fr(ctx, wx + u, visY1 - wallH + 4.5 * u, (0.72 * cs - 2 * u) * 0.42, (wallH - 7 * u) * 0.52, '#e0f2fe');
        } else {
          fr(ctx, wx, visY1 - wallH + 4 * u, 0.72 * cs, wallH - 5 * u, '#38bdf8');
          fr(ctx, wx + u, visY1 - wallH + 5 * u, 0.72 * cs - 2 * u, wallH - 7 * u, '#fef08a');
        }
      }
    }
    if (!isModern) {
      const awY = visY1 - wallH - 2 * u;
      fr(ctx, x0 - u, awY, hw + 2 * u, 6 * u, '#0f172a');
      for (let sx = x0, si = 0; sx < x1; sx += 5 * u, si++) {
        fr(ctx, sx, awY + u, Math.min(5 * u, x1 - sx), 4 * u, (si % 2 === 0) ? th.aw1 : th.aw2);
      }
    } else {
      // 近代ビルの水平アルミ庇ライン
      fr(ctx, x0 - u, visY1 - wallH - u, hw + 2 * u, 2.5 * u, '#334155');
      fr(ctx, x0, visY1 - wallH - 0.5 * u, hw, 1.2 * u, '#94a3b8');
    }

    // パラペット＋陸屋根ペントハウス＋天窓・看板＋室外機バンク
    fr(ctx, x0 - u, y0, hw + 2 * u, roofH, th.para);
    fr(ctx, x0 + 2 * u, y0 + 2.5 * u, hw - 4 * u, Math.max(4 * u, roofH - 5 * u), th.roof);
    const vx0 = Math.max(x0 + 5 * u, clipX0 + 5 * u), vx1 = Math.min(x1 - 5 * u, clipX1 - 5 * u);
    const vy0 = Math.max(y0 + 5 * u, clipY0 + 5 * u), vy1 = Math.min(roofBot - 4 * u, clipY1 - 6 * u);
    if (vx1 - vx0 >= 16 * u && vy1 - vy0 >= 12 * u) {
      const mx = (vx0 + vx1) * 0.5, my = (vy0 + vy1) * 0.5;
      // ペントハウス＋屋上看板ボード（または近代ビルの屋上緑化）
      fr(ctx, mx - 8 * u, my - 5 * u, 16 * u, 10 * u, th.para);
      fr(ctx, mx - 7 * u, my - 4 * u, 14 * u, 8 * u, th.deck);
      if (isModern && (Math.abs(rect.variant || 0) % 2 === 0) && (vx1 - vx0 >= 28 * u)) {
        fr(ctx, vx0 + 2 * u, vy0 + 2 * u, 11 * u, Math.min(10 * u, vy1 - vy0 - 4 * u), '#15803d');
        fr(ctx, vx0 + 3 * u, vy0 + 3 * u, 9 * u, Math.min(8 * u, vy1 - vy0 - 6 * u), '#22c55e');
      } else {
        fr(ctx, vx0 + 2 * u, vy1 - 5 * u, Math.min(18 * u, vx1 - vx0 - 4 * u), 4 * u, '#f8fafc');
        fr(ctx, vx0 + 3 * u, vy1 - 4 * u, Math.min(16 * u, vx1 - vx0 - 6 * u), 2 * u, th.sign);
      }
      // 室外機2連
      fr(ctx, vx1 - 12 * u, vy0 + u, 9 * u, 5 * u, '#cbd5e1');
      circle(ctx, vx1 - 9.5 * u, vy0 + 3.5 * u, 1.5 * u, '#334155');
      circle(ctx, vx1 - 5.5 * u, vy0 + 3.5 * u, 1.5 * u, '#334155');
    }
    if (!(opts && opts.skipVending) && !isModern && py + ph - visY1 >= 0.45 * cs && x0 + 8 * u > clipX0 && x0 + 16 * u < clipX1) {
      drawVendingMachine(ctx, x0 + 8 * u, visY1 - 2 * u, cs, (rect.variant || 0) % 2 === 0);
    }
  }

  function drawShopRow(ctx, rect, cs) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const stalls = rect.w >= 3 ? 2 : 1;
    const sw = (pw - 4 * u) / stalls;
    for (let k = 0; k < stalls; k++) {
      const th = SHOP_THEMES[(rect.variant + k) % SHOP_THEMES.length];
      const sx = px + 2 * u + k * sw + (k > 0 ? u : 0);
      const w = sw - (k > 0 ? u : 0);
      const bh = Math.min(ph - 8 * u, 1.55 * cs);
      const by = py + 2 * u;
      fr(ctx, sx + u, by + bh, w, 2 * u, 'rgba(15,23,42,0.22)');
      fr(ctx, sx, by, w, bh, th.para);
      fr(ctx, sx + u, by + u, w - 2 * u, bh * 0.54, th.roof);
      fr(ctx, sx + u, by + bh * 0.54, w - 2 * u, bh * 0.46 - u, th.wall);
      const awY = by + bh * 0.48;
      for (let ax = sx, si = 0; ax < sx + w; ax += 4 * u, si++) {
        fr(ctx, ax, awY, Math.min(4 * u, sx + w - ax), 4 * u, si % 2 === 0 ? th.aw1 : th.aw2);
      }
      if (bh * 0.46 >= 6 * u) {
        for (let wx = sx + 3 * u; wx + 6 * u <= sx + w - 2 * u; wx += 9 * u) {
          fr(ctx, wx, awY + 4.5 * u, 5.5 * u, Math.max(3 * u, by + bh - awY - 5.5 * u), '#fef08a');
        }
      }
    }
    if (ph >= 2 * cs && pw >= 2 * cs) {
      drawBench(ctx, px + 4 * u, py + ph - 8 * u, cs);
      drawVendingMachine(ctx, px + pw - 10 * u, py + ph - 10 * u, cs, rect.id % 2 === 0);
    }
  }

  function drawShopStrip(ctx, rect, cs) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const horiz = rect.w >= rect.h;
    const cx = px + pw * 0.5, cy = py + ph * 0.5;
    if (horiz) {
      fr(ctx, px + 3 * u, py + 4 * u, pw - 6 * u, 5 * u, '#64748b');
      fr(ctx, px + 4 * u, py + 5 * u, pw - 8 * u, 3 * u, '#43a047');
      drawBench(ctx, cx - 12 * u, py + 11 * u, cs);
      drawVendingMachine(ctx, cx + 6 * u, py + 10 * u, cs, rect.id % 2 === 0);
    } else {
      fr(ctx, px + 4 * u, py + 4 * u, pw - 8 * u, ph - 8 * u, '#64748b');
      fr(ctx, px + 5 * u, py + 5 * u, pw - 10 * u, ph - 10 * u, '#5ea64e');
      drawTree(ctx, cx, py + ph * 0.3, 0.34 * cs, 0, false);
      drawVendingMachine(ctx, cx - 3 * u, py + ph - 12 * u, cs, true);
    }
  }

  function drawPixelPond(ctx, cx, cy, size) {
    const p = Math.max(1, size / 18);
    const pr = (gx, gy, gw, gh, col) => fr(ctx, cx + gx * p, cy + gy * p, gw * p, gh * p, col);
    pr(-7, -5, 14, 10, '#44403c');
    pr(-8, -3, 16, 6, '#44403c');
    pr(-6.5, -4.5, 13, 9, '#a8a29e');
    pr(-7.5, -2.5, 15, 5, '#78716c');
    pr(-5.5, -3.5, 11, 7, '#0369a1');
    pr(-6.5, -1.8, 13, 3.6, '#0284c7');
    pr(-4.5, -2.5, 9, 4.5, '#38bdf8');
    pr(-3.5, -1.5, 3, 1.2, '#e0f2fe');
    pr(1.5, 0.5, 2, 1.0, '#bae6fd');
  }

  function drawCourtyard(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    if (rect.w * rect.h >= 4 && rnd(map.seed, 'pond', rect.id) % 2 === 0) {
      drawPixelPond(ctx, px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.72);
    } else {
      drawTree(ctx, px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.34, rnd(map.seed, 'ct', rect.id) % 2);
    }
    drawBench(ctx, px + 3 * u, py + ph - 8 * u, cs);
  }

  function drawParking(ctx, rect, cs, map) {
    const u = cs / 24;
    const seed = map.seed;
    const fd = map.facingDir;
    const vertical = (rect.h >= 2 && (fd === 'bottom' || fd === 'top' || rect.w < 2));
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const colsArr = [['#ef4444', '#fca5a5'], ['#3b82f6', '#93c5fd'], ['#f8fafc', '#e2e8f0'], ['#facc15', '#fef9c3'], ['#22c55e', '#bbf7d0']];
    const isCoin = rect.variant === 1;

    if (vertical) {
      const stallRows = Math.floor(rect.h / 2);
      const stallCols = rect.w <= 2 ? rect.w : (rect.w === 3 ? 2 : Math.floor(rect.w / 1.25));
      const sw = pw / stallCols, sh = 2 * cs;
      const carDir = fd === 'top' ? 'U' : 'D';
      for (let sr = 0; sr < stallRows; sr++) {
        const sy = py + sr * sh;
        for (let sc = 0; sc <= stallCols; sc++) fr(ctx, px + sc * sw - u * 0.8, sy + 2 * u, 1.6 * u, sh - 4 * u, '#f1f5f9');
        for (let sc = 0; sc < stallCols; sc++) {
          const sx = px + sc * sw;
          const stopY = carDir === 'U' ? (sy + sh - 3.5 * u) : (sy + 2 * u);
          fr(ctx, sx + 3 * u, stopY, sw - 6 * u, 1.5 * u, '#cbd5e1');
          const hv = rnd(seed, 'car', rect.id, sr, sc);
          if (hv % 100 < 68) {
            const [body, hi] = colsArr[hv % colsArr.length];
            const cw = Math.min(0.92 * cs, sw * 0.80), ch = 1.70 * cs;
            const cy = carDir === 'U' ? (sy + (sh - ch) / 2 - 1.2 * u) : (sy + (sh - ch) / 2 + 1.2 * u);
            drawCar(ctx, sx + (sw - cw) / 2, cy, cw, ch, carDir, body, hi);
          }
        }
      }
    } else {
      const stallCols = Math.floor(rect.w / 2);
      const stallRows = rect.h <= 2 ? rect.h : (rect.h === 3 ? 2 : Math.floor(rect.h / 1.25));
      const sw = 2 * cs, sh = ph / stallRows;
      const carDir = fd === 'left' ? 'L' : 'R';
      for (let sc = 0; sc < stallCols; sc++) {
        const sx = px + sc * sw;
        for (let sr = 0; sr <= stallRows; sr++) fr(ctx, sx + 2 * u, py + sr * sh - u * 0.8, sw - 4 * u, 1.6 * u, '#f1f5f9');
        for (let sr = 0; sr < stallRows; sr++) {
          const sy = py + sr * sh;
          const stopX = carDir === 'L' ? (sx + sw - 3.5 * u) : (sx + 2 * u);
          fr(ctx, stopX, sy + 3 * u, 1.5 * u, sh - 6 * u, '#cbd5e1');
          const hv = rnd(seed, 'car', rect.id, sr, sc);
          if (hv % 100 < 68) {
            const [body, hi] = colsArr[hv % colsArr.length];
            const cw = 1.70 * cs, ch = Math.min(0.92 * cs, sh * 0.80);
            const cx = carDir === 'L' ? (sx + (sw - cw) / 2 - 1.2 * u) : (sx + (sw - cw) / 2 + 1.2 * u);
            drawCar(ctx, cx, sy + (sh - ch) / 2, cw, ch, carDir, body, hi);
          }
        }
      }
    }
    if (isCoin) {
      fr(ctx, px + 3 * u, py + 3 * u, 3 * u, 6 * u, '#facc15');
      fr(ctx, px + 3.6 * u, py + 3.6 * u, 1.8 * u, 2.2 * u, '#1e293b');
    }
  }

  function drawParkette(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    drawTree(ctx, px + pw * 0.45, py + ph * 0.48, Math.min(0.68 * cs, Math.min(pw, ph) * 0.36), rnd(map.seed, 'pk', rect.id) % 2, false);
    if (pw >= 2.5 * cs && ph >= 2 * cs) drawBench(ctx, px + pw - 16 * u, py + ph - 9 * u, cs);
    fr(ctx, px + 4 * u, py + ph - 6 * u, 10 * u, 3 * u, '#78350f');
    dot(ctx, px + 6 * u, py + ph - 5.5 * u, 2 * u, '#f43f5e');
    dot(ctx, px + 10 * u, py + ph - 5.5 * u, 2 * u, '#facc15');
  }

  function drawStationPocket(ctx, rect, cs) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    fr(ctx, px + 3 * u, py + 3 * u, pw - 6 * u, 7 * u, '#475569');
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
    for (let i = 0; i < rect.w * rect.h * 2; i++) {
      const hv = rnd(map.seed, 'w', rect.id, i);
      const wx = px + ((hv % 100) / 100) * (pw - 6 * u) + 3 * u;
      const wy = py + (((hv >>> 7) % 100) / 100) * (ph - 6 * u) + 3 * u;
      fr(ctx, wx, wy, u * 1.5, u * 2.5, '#65a30d');
      fr(ctx, wx + u, wy - u, u, u * 2, '#84cc16');
    }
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

  function drawStrip(ctx, rect, cs) {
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
     6. 立地別の一体シーン
        - 桜並木 / 南公園 / 海防波堤 / 幹線道路T字路 / 北固定見切れ駅＋踏切
  ============================================================ */
  function drawSakuraScene(ctx, map, cs) {
    const u = cs / 24;
    const g = map.g;
    if (!map.locRects.length) return;
    // 造成欠けで矩形が複数に分割されても歩道軸・景観の一体感を保つ
    let minR = g, maxR = -1, minC = g, maxC = -1;
    const sakuraCells = [];
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        if (map.cells[r * g + c]?.t === 'loc_sakura') {
          sakuraCells.push([r, c]);
          if (r < minR) minR = r; if (r > maxR) maxR = r;
          if (c < minC) minC = c; if (c > maxC) maxC = c;
        }
      }
    }
    if (!sakuraCells.length) return;

    const px = minC * cs, py = minR * cs, pw = (maxC - minC + 1) * cs, ph = (maxR - minR + 1) * cs;
    const rcCols = maxC - minC + 1, rcRows = maxR - minR + 1;
    const vert = (map.locSide === 'east' || map.locSide === 'west') ? true
      : ((map.locSide === 'north' || map.locSide === 'south') ? false : (ph >= pw));
    const treeR = (vert ? rcCols : rcRows) >= 2 ? 0.78 * cs : 0.62 * cs;

    ctx.save();
    ctx.beginPath();
    sakuraCells.forEach(([rr, cc]) => ctx.rect(cc * cs, rr * cs, cs, cs));
    ctx.clip();

    if (vert) {
      const walkX = px + (rcCols >= 2 ? pw * 0.34 : pw * 0.5);
      const walkW = rcCols >= 2 ? 12 * u : 10 * u;
      fr(ctx, walkX - walkW / 2, py, walkW, ph, '#dfd6cd');
      fr(ctx, walkX - walkW / 2, py, u, ph, '#c2b6aa');
      fr(ctx, walkX + walkW / 2 - u, py, u, ph, '#c2b6aa');
      const tx = px + (rcCols >= 2 ? pw * 0.68 : pw * 0.54);
      const count = Math.max(2, Math.round(rcRows / 2.8));
      for (let i = 0; i < count; i++) {
        const ty = py + ((i + 0.5) / count) * ph;
        fr(ctx, tx - 6 * u, ty - 5 * u, 12 * u, 10 * u, '#6b4f30');
        drawTree(ctx, tx, ty, treeR, i % 2, true);
      }
      if (rcRows >= 4 && rcCols >= 2) drawBench(ctx, px + 3 * u, py + ph * 0.45, cs);
    } else {
      const walkY = py + (rcRows >= 2 ? ph * 0.36 : ph * 0.5);
      const walkH = rcRows >= 2 ? 12 * u : 10 * u;
      fr(ctx, px, walkY - walkH / 2, pw, walkH, '#dfd6cd');
      fr(ctx, px, walkY - walkH / 2, pw, u, '#c2b6aa');
      fr(ctx, px, walkY + walkH / 2 - u, pw, u, '#c2b6aa');
      const ty = py + (rcRows >= 2 ? ph * 0.66 : ph * 0.52);
      const count = Math.max(2, Math.round(rcCols / 2.8));
      for (let i = 0; i < count; i++) {
        const tx = px + ((i + 0.5) / count) * pw;
        fr(ctx, tx - 5 * u, ty - 5 * u, 10 * u, 10 * u, '#6b4f30');
        drawTree(ctx, tx, ty, treeR, i % 2, true);
      }
      if (rcCols >= 4 && rcRows >= 2) drawBench(ctx, px + pw * 0.5 - 6 * u, py + 3 * u, cs);
    }
    for (let i = 0; i < sakuraCells.length * 2; i++) {
      const hv = rnd(map.seed, 'skp', 0, i);
      const sx = px + ((hv % 92) / 100) * pw + 2 * u;
      const sy = py + (((hv >>> 7) % 92) / 100) * ph + 2 * u;
      dot(ctx, sx, sy, Math.max(1.5, 1.6 * u), (i % 2 === 0) ? '#f9a8d4' : '#fbcfe8');
    }
    ctx.restore();

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const info = map.cells[r * g + c];
        if (!info) continue;
        const nearLoc = (info.t === 'sidewalk' && info.nearSakura)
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

  // 2.5D ドット絵石造り噴水（水盤・中央台座・噴き上げ水柱＆飛沫）
  function drawParkFountain(ctx, fx, fy, cs, timeMs) {
    const p = Math.max(1, cs / 20);
    const pr = (gx, gy, gw, gh, col) => fr(ctx, fx + gx * p, fy + gy * p, gw * p, gh * p, col);
    // 接地影＋石造水盤
    pr(-11, 5, 22, 2.5, 'rgba(15,23,42,0.22)');
    pr(-11, -5, 22, 10.5, '#334155');
    pr(-12, -3, 24, 6.5, '#334155');
    pr(-10, -4.5, 20, 9.5, '#94a3b8');
    pr(-11, -2.5, 22, 5.5, '#cbd5e1');
    pr(-10, 3.2, 20, 1.8, '#64748b'); // 水盤手前側面
    // 水面
    pr(-8.5, -3.0, 17, 5.6, '#0369a1');
    pr(-9.5, -1.8, 19, 3.2, '#0284c7');
    pr(-7.5, -2.2, 15, 3.6, '#0ea5e9');
    // 水面波紋ピクセル
    const shim = timeMs > 0 && (Math.floor(timeMs / 240) % 2 === 0);
    pr(-6, -0.5, 3, 1, shim ? '#e0f2fe' : '#38bdf8');
    pr(3, 0.2, 3, 1, shim ? '#38bdf8' : '#e0f2fe');
    // 中央石台座
    pr(-2.5, -5.5, 5, 5.5, '#475569');
    pr(-1.8, -5.0, 3.6, 4.5, '#cbd5e1');
    pr(-3.5, -4.2, 7, 1.6, '#94a3b8');
    // 噴き上げる水柱・左右アーチ飛沫
    pr(-1.2, -10.5, 2.4, 6.2, '#bae6fd');
    pr(-0.6, -11.5, 1.2, 6.8, '#ffffff');
    const dy = shim ? -1.0 : 0;
    pr(-3.5, -9.5 + dy, 1.6, 1.6, '#ffffff');
    pr(2.0, -9.5 + dy, 1.6, 1.6, '#ffffff');
    pr(-5.2, -6.5 - dy, 1.4, 1.6, '#e0f2fe');
    pr(3.8, -6.5 - dy, 1.4, 1.6, '#e0f2fe');
  }

  function drawParkScene(ctx, map, cs, timeMs) {
    const u = cs / 24;
    const g = map.g;
    const parkTrees = [];
    const entCols = new Set(map.entrances.map(e => e.c));
    const entCol = map.entrances[0] ? map.entrances[0].c : Math.floor(g / 2);

    // 公園全体の外包囲を計算し、造成分割に依存せず自然な園路・柵を描画
    let minR = g, maxR = -1, minC = g, maxC = -1;
    const parkCells = [];
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        if (map.cells[r * g + c]?.t === 'loc_park') {
          parkCells.push([r, c]);
          if (r < minR) minR = r; if (r > maxR) maxR = r;
          if (c < minC) minC = c; if (c > maxC) maxC = c;
        }
      }
    }
    if (!parkCells.length) return;

    // 1. 公園北外周の境界柵＆玄関連動ゲート（上隣がloc_parkではない行のみ、造成欠けの内側には引かない）
    const gateCols = new Set();
    map.entrances.forEach(e => {
      gateCols.add(e.c);
      if (map.entrances.length === 1 && e.c + 1 < g) gateCols.add(e.c + 1);
    });
    if (gateCols.size === 0) { gateCols.add(entCol); gateCols.add(Math.min(g - 1, entCol + 1)); }

    for (const [r, cc] of parkCells) {
      if (r <= 0) continue;
      const up = map.cells[(r - 1) * g + cc];
      if (up && up.t === 'loc_park') continue;
      const curInfo = map.cells[r * g + cc];
      const hasTopSidewalk = Boolean(up && up.t === 'sidewalk');
      const isDirectHouseFront = Boolean(curInfo && curInfo.frontOpen);
      const isGate = (hasTopSidewalk || isDirectHouseFront) && (gateCols.has(cc) || entCols.has(cc));
      const cx = cc * cs, py = r * cs, railY = py - u;
      if (isGate) {
        fr(ctx, cx, py - 2 * u, cs, Math.max(8 * u, cs * 0.44), '#e7dbc3');
      } else if (hasTopSidewalk || !isDirectHouseFront) {
        fr(ctx, cx, railY, cs, 2 * u, '#78350f');
        fr(ctx, cx, railY + 0.4 * u, cs, u, '#b45309');
        fr(ctx, cx + 3 * u, railY - 1.5 * u, 2 * u, 3.8 * u, '#451a03');
        fr(ctx, cx + 15 * u, railY - 1.5 * u, 2 * u, 3.8 * u, '#451a03');
      }
      // ゲート両端のボラード
      if (isGate) {
        const leftUp = cc > 0 ? map.cells[(r - 1) * g + cc - 1] : null;
        const leftCur = cc > 0 ? map.cells[r * g + cc - 1] : null;
        const leftIsGate = Boolean(leftCur && leftCur.t === 'loc_park' && (!leftUp || leftUp.t !== 'loc_park') && ((leftUp?.t === 'sidewalk') || leftCur.frontOpen) && (gateCols.has(cc - 1) || entCols.has(cc - 1)));
        if (!leftIsGate && (hasTopSidewalk || isDirectHouseFront)) {
          fr(ctx, cx - 2 * u, py - 5 * u, 3 * u, 6 * u, '#334155');
          fr(ctx, cx - 1.5 * u, py - 4 * u, 2 * u, 1.4 * u, '#facc15');
        }
        const rightUp = cc + 1 < g ? map.cells[(r - 1) * g + cc + 1] : null;
        const rightCur = cc + 1 < g ? map.cells[r * g + cc + 1] : null;
        const rightIsGate = Boolean(rightCur && rightCur.t === 'loc_park' && (!rightUp || rightUp.t !== 'loc_park') && ((rightUp?.t === 'sidewalk') || rightCur.frontOpen) && (gateCols.has(cc + 1) || entCols.has(cc + 1)));
        if (!rightIsGate && (hasTopSidewalk || isDirectHouseFront)) {
          fr(ctx, cx + cs - u, py - 5 * u, 3 * u, 6 * u, '#334155');
          fr(ctx, cx + cs - 0.5 * u, py - 4 * u, 2 * u, 1.4 * u, '#facc15');
        }
      }
    }

    // 2. 連続園路＋ベンチ＋花壇＋噴水（loc_parkセル群にクリップして一体描画）
    const px = minC * cs, py = minR * cs, pw = (maxC - minC + 1) * cs, ph = (maxR - minR + 1) * cs;
    const rcW = maxC - minC + 1, rcH = maxR - minR + 1;
    ctx.save();
    ctx.beginPath();
    parkCells.forEach(([rr, cc]) => ctx.rect(cc * cs, rr * cs, cs, cs));
    ctx.clip();

    const pathY = py + ph * (rcH >= 2 ? 0.44 : 0.52);
    const pathH = rcH >= 2 ? 14 * u : 10 * u;
    fr(ctx, px, pathY - pathH / 2, pw, pathH, '#cbb997');
    fr(ctx, px, pathY - pathH / 2 + 1.5 * u, pw, pathH - 3 * u, '#e7dbc3');
    if (rcW >= 4) {
      const by = rcH >= 2 ? (pathY - 12 * u) : (py + 3 * u);
      drawBench(ctx, px + pw * 0.28, by, cs);
      if (rcW >= 8) drawBench(ctx, px + pw * 0.72, by, cs);
    }
    if (rcW >= 6 && rcH >= 2) {
      drawParkFountain(ctx, px + pw * 0.5, py + ph * 0.76, cs, timeMs || 0);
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
    ctx.restore();

    const count = Math.max(2, Math.round(rcW / 3.0));
    const treeR = rcH >= 2 ? 0.74 * cs : 0.56 * cs;
    for (let i = 0; i < count; i++) {
      const tx = px + ((i + 0.5) / count) * pw;
      const ty = rcH >= 2
        ? ((i % 2 === 0) ? (py + ph * 0.26) : (py + ph * 0.74))
        : (py + ph * 0.48);
      const tc = Math.min(g - 1, Math.max(0, Math.floor(tx / cs)));
      const tr = Math.min(g - 1, Math.max(0, Math.floor(ty / cs)));
      if (map.cells[tr * g + tc]?.t === 'loc_park' && !(map.cells[tr * g + tc].aligned)) {
        parkTrees.push({ tx, ty, r: treeR, tone: i % 2 });
      }
    }

    // 3. Yソートして樹を最前面に描画（北の柵より確実に手前！）
    parkTrees.sort((a, b) => a.ty - b.ty);
    parkTrees.forEach(tr => drawTree(ctx, tr.tx, tr.ty, tr.r, tr.tone, false));
  }

  // 海と道路・歩道境界の太枠コンクリート防波堤＋黄黒バリケード＋転回補助線
  function drawOceanPromenade(ctx, map, cs) {
    const g = map.g, u = cs / 24;
    const drawHazardV = (x, y, toRight) => {
      const bx = toRight ? (x + cs - 8 * u) : x;
      const sx = toRight ? (bx - 4 * u) : (bx + 9 * u);
      fr(ctx, bx, y, 8 * u, cs, '#94a3b8');
      fr(ctx, bx + u, y, 6 * u, cs, '#cbd5e1');
      const gx = toRight ? (bx + 0.5 * u) : (bx + 3.5 * u);
      fr(ctx, gx, y + u, 4 * u, cs - 2 * u, '#0f172a');
      for (let yy = 2 * u, k = 0; yy < cs - 2 * u; yy += 4 * u, k++) {
        fr(ctx, gx + 0.6 * u, y + yy, 2.8 * u, Math.min(3 * u, cs - 2 * u - yy), k % 2 === 0 ? '#facc15' : '#1e293b');
      }
      fr(ctx, gx, y + 2 * u, 4 * u, 2.5 * u, '#dc2626');
      fr(ctx, gx, y + cs - 4.5 * u, 4 * u, 2.5 * u, '#dc2626');
      fr(ctx, sx, y + 3 * u, 2 * u, cs - 6 * u, '#f8fafc');
    };
    const drawHazardH = (x, y, toBottom) => {
      const by = toBottom ? (y + cs - 8 * u) : y;
      const sy = toBottom ? (by - 4 * u) : (by + 9 * u);
      fr(ctx, x, by, cs, 8 * u, '#94a3b8');
      fr(ctx, x, by + u, cs, 6 * u, '#cbd5e1');
      const gy = toBottom ? (by + 0.5 * u) : (by + 3.5 * u);
      fr(ctx, x + u, gy, cs - 2 * u, 4 * u, '#0f172a');
      for (let xx = 2 * u, k = 0; xx < cs - 2 * u; xx += 4 * u, k++) {
        fr(ctx, x + xx, gy + 0.6 * u, Math.min(3 * u, cs - 2 * u - xx), 2.8 * u, k % 2 === 0 ? '#facc15' : '#1e293b');
      }
      fr(ctx, x + 2 * u, gy, 2.5 * u, 4 * u, '#dc2626');
      fr(ctx, x + cs - 4.5 * u, gy, 2.5 * u, 4 * u, '#dc2626');
      fr(ctx, x + 3 * u, sy, cs - 6 * u, 2 * u, '#f8fafc');
    };

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const ci = map.cells[r * g + c];
        if (!ci || !ci.oceanEdges) continue;
        const x = c * cs, y = r * cs;
        ci.oceanEdges.forEach(edge => {
          if (ci.t === 'road') {
            if (edge === 'left') drawHazardV(x, y, false);
            if (edge === 'right') drawHazardV(x, y, true);
            if (edge === 'top') drawHazardH(x, y, false);
            if (edge === 'bottom') drawHazardH(x, y, true);
          } else {
            if (edge === 'top') { fr(ctx, x, y, cs, 6 * u, '#94a3b8'); fr(ctx, x, y + u, cs, 2.5 * u, '#f8fafc'); }
            if (edge === 'bottom') { fr(ctx, x, y + cs - 6 * u, cs, 6 * u, '#94a3b8'); fr(ctx, x, y + cs - 3.5 * u, cs, 2.5 * u, '#f8fafc'); }
            if (edge === 'left') { fr(ctx, x, y, 6 * u, cs, '#94a3b8'); fr(ctx, x + u, y, 2.5 * u, cs, '#f8fafc'); }
            if (edge === 'right') { fr(ctx, x + cs - 6 * u, y, 6 * u, cs, '#94a3b8'); fr(ctx, x + cs - 3.5 * u, y, 2.5 * u, cs, '#f8fafc'); }
          }
        });
      }
    }
  }

  // 10秒周期の「踏切＋列車」同期ステートマシン（timeMs=0 は静止駅停車状態）
  function getCrossingState(timeMs, crossSide) {
    if (!timeMs || timeMs <= 0) {
      return { t: 0, gateClosed: 0, alarmOn: false, alarmBlink: false, mode: 'parked', u: 0 };
    }
    const t = (timeMs % 10000) / 10000;
    const blink = (Math.floor(timeMs / 220) % 2) === 0;
    let gateClosed = 0;
    let alarmOn = false;
    let mode = 'parked';
    let u = 0;
    if (t < 0.28) {
      mode = 'parked';
    } else if (t < 0.36) {
      alarmOn = true;
      gateClosed = smooth01((t - 0.28) / 0.08);
      mode = 'parked';
    } else if (t < 0.60) {
      alarmOn = true;
      gateClosed = 1;
      mode = 'depart';
      u = (t - 0.36) / 0.24;
    } else if (t < 0.68) {
      alarmOn = (t < 0.63);
      gateClosed = 1 - smooth01((t - 0.60) / 0.08);
      mode = 'arrive';
      u = (t - 0.60) / 0.30;
    } else if (t < 0.90) {
      mode = 'arrive';
      u = (t - 0.60) / 0.30;
    } else {
      mode = 'parked';
    }
    return { t, gateClosed, alarmOn, alarmBlink: blink, mode, u, departRight: crossSide !== 'left' };
  }

  function getTrackMetrics(map, cs) {
    const rows = map.stationNorthRows;
    const hasNorthArcade = Boolean(map.cells.some((ci, idx) => idx < map.g && ci && ci.northArcade));
    const trackH = rows >= 2 ? 0.96 * cs : (hasNorthArcade ? 0.44 * cs : 0.54 * cs);
    const trackY = rows >= 2 ? 0 : -0.10 * cs;
    return { trackY, trackH, trackBot: trackY + trackH, hasNorthArcade };
  }

  function drawNorthStation(ctx, map, cs, timeMs, st) {
    if (map.stationNorthRows < 1) return;
    const g = map.g;
    const u = cs / 24;
    const totalW = g * cs;
    const northCells = [];
    let stC0 = g, stC1 = -1;
    for (let r = 0; r < map.stationNorthRows; r++) {
      for (let c = 0; c < g; c++) {
        const ci = map.cells[r * g + c];
        if (ci && ci.t === 'loc_station') {
          northCells.push([r, c]);
          if (c < stC0) stC0 = c;
          if (c > stC1) stC1 = c;
        }
      }
    }
    if (!northCells.length) return;

    const px = stC0 * cs, pw = (stC1 - stC0 + 1) * cs;
    const rows = map.stationNorthRows;
    const { trackY, trackH, trackBot, hasNorthArcade } = getTrackMetrics(map, cs);

    // 1. 線路（駅エリア＋踏切を貫通）
    ctx.save();
    ctx.beginPath();
    for (let c = 0; c < g; c++) {
      const ci = map.cells[0 * g + c];
      if (ci && (ci.t === 'loc_station' || ci.isCrossing)) ctx.rect(c * cs, 0, cs, Math.min(cs, trackBot + 2 * u));
    }
    ctx.clip();
    fr(ctx, 0, trackY, totalW, trackH, '#57534e');
    for (let x = 2 * u; x < totalW; x += 6 * u) fr(ctx, x, trackY + 2 * u, 3 * u, trackH - 4 * u, '#78350f');
    fr(ctx, 0, trackY + trackH * 0.28, totalW, 2 * u, '#d6d3d1');
    fr(ctx, 0, trackY + trackH * 0.72, totalW, 2 * u, '#d6d3d1');

    // 踏切の渡り板＆虎柄（交差セル上）
    if (map.hasCrossing) {
      map.crossingCols.forEach(cc => {
        const cx = cc * cs;
        const ci = map.cells[cc];
        const isSw = ci && ci.t === 'sidewalk';
        fr(ctx, cx + 2 * u, trackY + 1.5 * u, cs - 4 * u, trackH - 3 * u, isSw ? '#94a3b8' : '#64748b');
        fr(ctx, cx, trackY + trackH * 0.28, cs, 2 * u, '#e2e8f0');
        fr(ctx, cx, trackY + trackH * 0.72, cs, 2 * u, '#e2e8f0');
        fr(ctx, cx, trackBot - 2 * u, cs, 2 * u, '#1e293b');
        for (let sx = 0; sx < cs; sx += 6 * u) fr(ctx, cx + sx, trackBot - 2 * u, 3 * u, 2 * u, '#facc15');
      });
    }

    // 電車本体（屋根・クーラー・パンタグラフ・銀ドア・前照灯）
    const trainW = Math.min(pw - 0.8 * cs, 7.6 * cs);
    const homeX = px + (pw - trainW) * 0.5;
    let trainX = homeX;
    if (st.mode === 'depart') {
      const targetX = st.departRight ? (totalW + 0.5 * cs) : (-trainW - 0.5 * cs);
      trainX = homeX + (targetX - homeX) * (st.u * st.u * 0.65 + st.u * 0.35);
    } else if (st.mode === 'arrive') {
      const startX = st.departRight ? (-trainW - 0.5 * cs) : (totalW + 0.5 * cs);
      const easeOut = 1 - Math.pow(1 - st.u, 2.2);
      trainX = startX + (homeX - startX) * easeOut;
    }

    if (trainW >= 2.2 * cs) {
      const ty = trackY + u, th = Math.max(8 * u, trackH - 3 * u);
      const cars = trainW >= 5.4 * cs ? 3 : 2;
      const cw = (trainW - (cars - 1) * 2 * u) / cars;
      for (let i = 0; i < cars; i++) {
        const cx = trainX + i * (cw + 2 * u);
        if (i < cars - 1) fr(ctx, cx + cw, ty + 2 * u, 2 * u, th - 4 * u, '#1e293b');
        fr(ctx, cx, ty, cw, th, '#0f172a');
        fr(ctx, cx + u, ty + u, cw - 2 * u, th - 2 * u, '#e2e8f0');
        fr(ctx, cx + u, ty + u, cw - 2 * u, Math.max(2 * u, th * 0.34), '#cbd5e1'); // 屋根面
        fr(ctx, cx + cw * 0.35, ty + 2 * u, cw * 0.30, Math.max(2 * u, th * 0.22), '#64748b'); // クーラー
        if (i === 1) { // パンタグラフ
          fr(ctx, cx + cw * 0.44, ty + 2 * u, 3 * u, 2.5 * u, '#334155');
        }
        fr(ctx, cx + u, ty + th * 0.56, cw - 2 * u, Math.max(2, th * 0.16), '#16a34a'); // 緑帯
        for (let wx = cx + 3.5 * u; wx < cx + cw - 5 * u; wx += 6 * u) {
          fr(ctx, wx, ty + th * 0.38, 3.8 * u, th * 0.22, '#38bdf8');
        }
        if (i === 0) {
          fr(ctx, cx + u, ty + th * 0.35, 2 * u, th * 0.35, '#fef08a');
        }
        if (i === cars - 1) {
          fr(ctx, cx + cw - 3 * u, ty + th * 0.35, 2 * u, th * 0.35, '#fef08a');
        }
      }
    }
    ctx.restore();

    // 2. ホーム＆南正面駅舎（造成で北駅が一部欠けても全高保たれる最長区間に駅舎を収める）
    let fullC0 = stC0, fullC1 = stC1;
    if (rows >= 2) {
      let bestLen = 0, runStart = -1;
      for (let c = 0; c <= g; c++) {
        let allRowsOk = (c < g);
        if (allRowsOk) {
          for (let r = 0; r < rows; r++) {
            if (map.cells[r * g + c]?.t !== 'loc_station') { allRowsOk = false; break; }
          }
        }
        if (allRowsOk && runStart < 0) runStart = c;
        else if (!allRowsOk && runStart >= 0) {
          const len = c - runStart;
          if (len > bestLen) { bestLen = len; fullC0 = runStart; fullC1 = c - 1; }
          runStart = -1;
        }
      }
    }
    const bPx = fullC0 * cs, bPw = Math.max(cs, (fullC1 - fullC0 + 1) * cs);

    ctx.save();
    ctx.beginPath();
    northCells.forEach(([rr, cc]) => ctx.rect(cc * cs, rr * cs, cs, cs));
    ctx.clip();

    if (rows >= 2) {
      const totalH = rows * cs;
      const platY = trackBot;
      const platTopH = Math.min(0.55 * cs, (totalH - platY) * 0.42);
      const wallH = Math.max(9 * u, totalH - platY - platTopH);

      // ホーム上面＋点字ブロック1本
      fr(ctx, px, platY, pw, platTopH, '#cbd5e1');
      fr(ctx, px, platY + 1.5 * u, pw, 2 * u, '#facc15');
      // 端の転落防止柵・スロープ（踏切側）
      if (map.hasCrossing) {
        const fenceX = map.crossingSide === 'right' ? (px + pw - 3 * u) : (px + u);
        fr(ctx, fenceX, platY + 2 * u, 2 * u, platTopH - 3 * u, '#facc15');
      }

      // 駅舎南面（改札＋自動券売機＋駅看板「マドリ駅」＋上屋庇）
      const bdgW = Math.min(bPw - 0.6 * cs, 6.2 * cs);
      const bdgX = bPx + (bPw - bdgW) * 0.5;
      const facadeY = totalH - wallH;
      fr(ctx, bdgX + u, totalH - 2 * u, bdgW, 2 * u, 'rgba(15,23,42,0.22)');
      fr(ctx, bdgX, facadeY, bdgW, wallH, '#1e293b');
      fr(ctx, bdgX + u, facadeY + u, bdgW - 2 * u, wallH - 2 * u, '#f8fafc');
      // 上屋・庇（見切れ風にホーム側から覆う）
      const roofTop = Math.max(trackBot + 2 * u, facadeY - 4 * u);
      fr(ctx, bdgX - 3 * u, roofTop, bdgW + 6 * u, facadeY - roofTop + 3 * u, '#334155');
      fr(ctx, bdgX - 2 * u, roofTop + u, bdgW + 4 * u, Math.max(3 * u, facadeY - roofTop), '#475569');
      // 改札口＆ガラス窓コンコース＆券売機
      const gateW = Math.min(bdgW * 0.44, 2.6 * cs);
      const gateX = bdgX + (bdgW - gateW) * 0.5;
      const gateH = Math.max(6 * u, wallH - 4 * u);
      if (gateX - bdgX >= 10 * u) {
        const lw = gateX - bdgX - 4 * u;
        fr(ctx, bdgX + 2.5 * u, totalH - gateH + 2 * u, lw, gateH - 3 * u, '#38bdf8');
        fr(ctx, bdgX + 3.5 * u, totalH - gateH + 3 * u, lw - 2 * u, (gateH - 5 * u) * 0.55, '#bae6fd');
        fr(ctx, bdgX + 3.5 * u, totalH - 4 * u, lw * 0.45, 3 * u, '#0284c7');
      }
      if (bdgX + bdgW - (gateX + gateW) >= 10 * u) {
        const rx2 = gateX + gateW + 1.5 * u, rw2 = bdgX + bdgW - (gateX + gateW) - 4 * u;
        fr(ctx, rx2, totalH - gateH + 2 * u, rw2, gateH - 3 * u, '#38bdf8');
        fr(ctx, rx2 + u, totalH - gateH + 3 * u, rw2 - 2 * u, (gateH - 5 * u) * 0.55, '#fef08a');
        fr(ctx, rx2 + rw2 - 5 * u, totalH - 5 * u, 4 * u, 4 * u, '#16a34a');
      }
      fr(ctx, gateX, totalH - gateH, gateW, gateH, '#0f172a');
      fr(ctx, gateX + u, totalH - gateH + u, gateW - 2 * u, gateH - u, '#334155');
      for (let gx = gateX + 3 * u; gx + 2.5 * u <= gateX + gateW - 3 * u; gx += 6 * u) {
        fr(ctx, gx, totalH - gateH * 0.65, 2 * u, gateH * 0.65, '#cbd5e1');
        dot(ctx, gx + 0.5 * u, totalH - gateH * 0.55, u, '#22c55e');
      }
      // 駅名標＆時計
      const signW = Math.min(bdgW * 0.42, 22 * u), signX = bdgX + (bdgW - signW) * 0.5, signY = facadeY - 2 * u;
      fr(ctx, signX, signY, signW, 6 * u, '#f8fafc');
      fr(ctx, signX + u, signY + 4 * u, signW - 2 * u, 1.5 * u, '#16a34a');
      if (cs >= 18) {
        ctx.save();
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold ${Math.max(5.5, Math.round(cs * 0.16))}px "Zen Kaku Gothic New", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('マドリ駅', bdgX + bdgW * 0.5, signY + 2.3 * u);
        ctx.restore();
      }
      circle(ctx, bdgX + 6 * u, facadeY + 5 * u, 2.4 * u, '#f8fafc');
      dot(ctx, bdgX + 5.5 * u, facadeY + 4 * u, u, '#0f172a');
      // 両脇の街路樹／券売機
      if (bdgX - bPx >= 18 * u) drawTree(ctx, bPx + 9 * u, totalH - 8 * u, 0.34 * cs, 0, false);
      if (bPx + bPw - (bdgX + bdgW) >= 18 * u) drawLamp(ctx, bPx + bPw - 9 * u, totalH - 4 * u, cs);
    } else {
      // 1マス高北駅（上端見切れ＋ホーム庇＋駅舎正面を1行に凝縮）
      const totalH = hasNorthArcade ? 0.62 * cs : cs;
      fr(ctx, px, trackBot, pw, totalH - trackBot, '#cbd5e1');
      fr(ctx, px, trackBot + u, pw, 1.5 * u, '#facc15');
      const bdgW = Math.min(pw - 0.5 * cs, 5.2 * cs), bdgX = px + (pw - bdgW) * 0.5;
      fr(ctx, bdgX, trackBot + 2.5 * u, bdgW, totalH - trackBot - 2.5 * u, '#475569');
      fr(ctx, bdgX + bdgW * 0.5 - 10 * u, trackBot + 3.5 * u, 20 * u, 5.5 * u, '#f8fafc');
      fr(ctx, bdgX + bdgW * 0.5 - 9 * u, trackBot + 7.5 * u, 18 * u, 1.2 * u, '#16a34a');
      if (cs >= 18) {
        ctx.save();
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold ${Math.max(5.5, Math.round(cs * 0.15))}px "Zen Kaku Gothic New", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('マドリ駅', bdgX + bdgW * 0.5, trackBot + 5.8 * u);
        ctx.restore();
      }
      if (hasNorthArcade) {
        fr(ctx, 0, totalH, totalW, cs - totalH, '#cbd5e1');
        map.entrances.forEach(e => {
          fr(ctx, e.c * cs + 4 * u, totalH + u, 16 * u, cs - totalH - u, '#efe9dd');
        });
      }
    }
    ctx.restore();
  }

  // 踏切遮断機・赤点滅警報機・停止線（車・列車と連動）
  function drawCrossingGatesAndSignals(ctx, map, cs, st) {
    if (!map.hasCrossing || !map.crossingCols.length) return;
    const u = cs / 24;
    const cMin = Math.min(...map.crossingCols), cMax = Math.max(...map.crossingCols);
    const x0 = cMin * cs, x1 = (cMax + 1) * cs;
    const { trackBot } = getTrackMetrics(map, cs);

    // 踏切南側停止線（交差点に入る車の停止位置）
    if (map.facingDir === 'right' || (map.roadMeta && map.roadMeta.k >= 3)) {
      fr(ctx, x0 + 2 * u, trackBot + 2.5 * u, x1 - x0 - 4 * u, 2 * u, '#f8fafc');
    }

    // 左端・右端の警報機ポスト＋開閉式遮断バー
    [[x0 + 2 * u, 1], [x1 - 2 * u, -1]].forEach(([px, dir]) => {
      const py = trackBot + 2 * u;
      fr(ctx, px - 1.5 * u, py - 14 * u, 3 * u, 14 * u, '#1e293b');
      for (let sy = 2; sy < 14; sy += 4) fr(ctx, px - 1.5 * u, py - sy * u, 3 * u, 2 * u, '#facc15');
      // × 警標
      fr(ctx, px - 3 * u, py - 15 * u, 6 * u, 2 * u, '#f8fafc');
      // 赤灯（交互点滅）
      const litL = st.alarmOn && st.alarmBlink;
      const litR = st.alarmOn && !st.alarmBlink;
      circle(ctx, px - 2 * u, py - 10 * u, 1.8 * u, litL ? '#ef4444' : '#7f1d1d');
      circle(ctx, px + 2 * u, py - 10 * u, 1.8 * u, litR ? '#ef4444' : '#7f1d1d');
      if (litL) circle(ctx, px - 2 * u, py - 10 * u, 3.8 * u, 'rgba(239,68,68,0.32)');
      if (litR) circle(ctx, px + 2 * u, py - 10 * u, 3.8 * u, 'rgba(239,68,68,0.32)');

      // 遮断バー（gateClosed: 0=直立開, 1=水平閉）
      const armLen = Math.min((x1 - x0) * 0.56, 22 * u);
      const angle = (1 - st.gateClosed) * (-Math.PI * 0.44);
      ctx.save();
      ctx.translate(px, py - 3 * u);
      ctx.rotate(dir > 0 ? angle : -angle);
      const segW = 4 * u;
      for (let ax = 0, si = 0; ax < armLen; ax += segW, si++) {
        ctx.fillStyle = si % 2 === 0 ? '#ef4444' : '#f8fafc';
        ctx.fillRect(dir > 0 ? ax : -ax - segW, -1.2 * u, segW, 2.4 * u);
      }
      ctx.restore();
    });
  }

  // 幹線道路の連続車線＋T字路接続＋左側通行分離レーン走行
  function drawHighwayScene(ctx, map, cs, timeMs) {
    const hb = map.hwBox;
    if (!hb) return;
    const u = cs / 24;
    const x0 = hb.c0 * cs, y0 = hb.r0 * cs;
    const w = (hb.c1 - hb.c0 + 1) * cs, h = (hb.r1 - hb.r0 + 1) * cs;

    const swW = (hb.sameSide && hb.depth >= 2)
      ? cs
      : (hb.depth >= 3 ? 13 * u : (hb.depth === 2 ? 6 * u : (hb.sameSide ? 10 * u : 4 * u)));
    const swSide = map.locSide; // 'west' | 'east' | 'north' | 'south'
    const cMin = hb.cc0 * cs, cMax = (hb.cc1 + 1) * cs;
    const rMin = hb.cr0 * cs, rMax = (hb.cr1 + 1) * cs;

    // 敷地側歩道（T字路の交差区間は切り開いてL字接続）
    const drawCurbedStrip = (sx, sy, sw, sh, vert) => {
      fr(ctx, sx, sy, sw, sh, '#cbd5e1');
      if (vert) fr(ctx, swSide === 'west' ? sx : sx + sw - 2 * u, sy, 2 * u, sh, '#94a3b8');
      else fr(ctx, sx, swSide === 'north' ? sy : sy + sh - 2 * u, sw, 2 * u, '#94a3b8');
    };
    if (swSide === 'west' || swSide === 'east') {
      const sx = swSide === 'west' ? (x0 + w - swW) : x0;
      if (!hb.hasCross) {
        drawCurbedStrip(sx, y0, swW, h, true);
      } else {
        if (rMin > y0) drawCurbedStrip(sx, y0, swW, rMin - y0, true);
        if (y0 + h > rMax) drawCurbedStrip(sx, rMax, swW, y0 + h - rMax, true);
      }
    } else {
      const sy = swSide === 'north' ? (y0 + h - swW) : y0;
      if (!hb.hasCross) {
        drawCurbedStrip(x0, sy, w, swW, false);
      } else {
        if (cMin > x0) drawCurbedStrip(x0, sy, cMin - x0, swW, false);
        if (x0 + w > cMax) drawCurbedStrip(cMax, sy, x0 + w - cMax, swW, false);
      }
    }

    // 幹線道路白外線＋中央オレンジ線（T字路交差点クリアゾーンは線を描かない）
    const drawLineSeg = (a0, a1, fn) => {
      if (!hb.hasCross) { fn(a0, a1); return; }
      const j0 = hb.horiz ? cMin : rMin, j1 = hb.horiz ? cMax : rMax;
      if (j0 > a0) fn(a0, j0);
      if (a1 > j1) fn(j1, a1);
    };

    const effectiveRoadRows = hb.sameSide ? Math.max(1, hb.depth - 1) : hb.depth;
    const carWScale = (hb.sameSide && hb.depth === 1) ? 0.62 : (effectiveRoadRows <= 2 ? 0.72 : 0.84);
    const span = (map.g + 4) * cs;
    const u10 = timeMs > 0 ? ((timeMs % 10000) / 10000) : 0;
    const hwPos = (laneIdx) => {
      if (!hb.hasCross) {
        return (timeMs > 0 ? ((timeMs * 0.0042 * cs + laneIdx * 0.42 * span) % span) : (3.2 * cs + laneIdx * 4.5 * cs)) - 2 * cs;
      }
      if (timeMs <= 0) return (3.0 + laneIdx * 4.5) * cs;
      const win = (u10 - laneIdx * 0.12);
      return (win >= 0 && win <= 0.38) ? (-2 * cs + (win / 0.38) * span) : (-3 * cs);
    };
    const p1 = hwPos(0), p2 = hwPos(1);

    const drawHwCars = (horizHw, innerC, outerC, innerDir, outerDir) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
      const mapCoord = (d, p) => (d === 'D' || d === 'R') ? p : (map.g * cs - p);
      if (horizHw) {
        drawTrafficCar(ctx, mapCoord(innerDir, p1), innerC, cs, innerDir, 'red', carWScale);
        if (hb.depth >= 2) drawTrafficCar(ctx, mapCoord(outerDir, p2), outerC, cs, outerDir, 'blue', carWScale);
      } else {
        drawTrafficCar(ctx, innerC, mapCoord(innerDir, p1), cs, innerDir, 'red', carWScale);
        if (hb.depth >= 2) drawTrafficCar(ctx, outerC, mapCoord(outerDir, p2), cs, outerDir, 'blue', carWScale);
      }
      ctx.restore();
    };

    if (!hb.horiz) {
      const rx0 = swSide === 'west' ? x0 : (x0 + swW);
      const rw = Math.max(8 * u, w - swW);
      const hasMultiLane = hb.sameSide ? (hb.depth >= 3) : (hb.depth >= 2);
      fr(ctx, swSide === 'west' ? rx0 + 2 * u : rx0 + rw - 4 * u, y0, 2 * u, h, '#e5e7eb');
      if (hasMultiLane) {
        const midX = rx0 + rw * 0.5;
        drawLineSeg(y0, y0 + h, (ya, yb) => fr(ctx, midX - u, ya, 2 * u, yb - ya, '#f59e0b'));
      }
      const innerX = hasMultiLane ? (swSide === 'west' ? rx0 + rw * 0.75 : rx0 + rw * 0.25) : (rx0 + rw * 0.5);
      const outerX = swSide === 'west' ? rx0 + rw * 0.25 : rx0 + rw * 0.75;
      drawHwCars(false, innerX, outerX, swSide === 'west' ? 'D' : 'U', swSide === 'west' ? 'U' : 'D');
    } else {
      const ry0 = swSide === 'north' ? y0 : (y0 + swW);
      const rh = Math.max(8 * u, h - swW);
      const hasMultiLane = hb.sameSide ? (hb.depth >= 3) : (hb.depth >= 2);
      fr(ctx, x0, swSide === 'north' ? ry0 + 2 * u : ry0 + rh - 4 * u, w, 2 * u, '#e5e7eb');
      if (hasMultiLane) {
        const midY = ry0 + rh * 0.5;
        drawLineSeg(x0, x0 + w, (xa, xb) => fr(ctx, xa, midY - u, xb - xa, 2 * u, '#f59e0b'));
      }
      const innerY = hasMultiLane ? (swSide === 'north' ? ry0 + rh * 0.75 : ry0 + rh * 0.25) : (ry0 + rh * 0.5);
      const outerY = swSide === 'north' ? ry0 + rh * 0.25 : ry0 + rh * 0.75;
      drawHwCars(true, innerY, outerY, swSide === 'north' ? 'L' : 'R', swSide === 'north' ? 'R' : 'L');
    }
  }

  function drawMailboxAt(ctx, x, y, cs, fd, withPost = true, compactSw = false) {
    const u = cs / 24;
    const horiz = (fd === 'top' || fd === 'bottom');
    if (horiz) fr(ctx, x + 4 * u, fd === 'top' ? y + 3 * u : y, 16 * u, cs - 3 * u, '#efe9dd');
    else fr(ctx, fd === 'left' ? x + 3 * u : x, y + 4 * u, cs - 3 * u, 16 * u, '#efe9dd');
    if (!withPost) return;
    const mx = horiz ? (x + 1.2 * u) : (fd === 'left' ? (x + cs - (compactSw ? 6.5 : 7) * u) : (x + 2.5 * u));
    const my = horiz ? (fd === 'top' ? (y + cs - (compactSw ? 8 : 10) * u) : (y + 2 * u)) : (y + 1.2 * u);
    fr(ctx, mx + u, my + 6.5 * u, 2.5 * u, u, 'rgba(15,23,42,0.22)');
    fr(ctx, mx + 1.6 * u, my + 3.5 * u, 1.3 * u, 3.5 * u, '#475569');
    fr(ctx, mx, my, 4.5 * u, 4 * u, '#991b1b');
    fr(ctx, mx + 0.5 * u, my + 0.5 * u, 3.5 * u, 3 * u, '#dc2626');
    fr(ctx, mx + u, my + 1.2 * u, 2.5 * u, 0.8 * u, '#f8fafc');
  }

  function drawRoadFurniture(ctx, map, grid, cs, timeMs, crossingState) {
    const g = map.g;
    const u = cs / 24;
    const fd = map.facingDir;
    const horizSw = (fd === 'top' || fd === 'bottom');
    const roadCells = [];
    const crossRoadCells = [];
    const poleCoords = [];
    let mailboxDrawn = false;
    let oceanDeadEnd = false;
    let oceanEdgeLow = false, oceanEdgeHigh = false;

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const info = map.cells[r * g + c];
        if (!info) continue;
        const x = c * cs, y = r * cs;
        if (info.t === 'loc_park' && info.aligned) {
          drawMailboxAt(ctx, x, y, cs, fd, !mailboxDrawn, false);
          mailboxDrawn = true;
          continue;
        }
        if (info.t === 'loc_highway' && info.aligned) {
          const isCompactHwSw = Boolean(info.sameSide && map.hwBox && map.hwBox.depth === 1);
          drawMailboxAt(ctx, x, y, cs, fd, !mailboxDrawn, isCompactHwSw);
          mailboxDrawn = true;
          if (info.crossRoad) crossRoadCells.push({ r, c });
          continue;
        }
        if (info.t === 'loc_highway' && info.crossRoad) {
          crossRoadCells.push({ r, c });
          continue;
        }
        if (info.t === 'sidewalk') {
          if (info.aligned) {
            drawMailboxAt(ctx, x, y, cs, fd, !mailboxDrawn, false);
            mailboxDrawn = true;
            continue;
          }
          if (info.isCrossing || info.oceanEdges || info.sakuraJoin) continue;
          const pos = info.along;
          if (info.parkJoin || info.stationPromenade) {
            if (pos % 4 === 2) drawLamp(ctx, x + cs * 0.5, y + cs * 0.72, cs);
            continue;
          }
          // 街路樹・街灯・電柱をランダムではなく一定ピッチで規則配置
          if (pos % 4 === 0) {
            drawTree(ctx, x + cs * 0.5, y + cs * 0.52, 0.36 * cs, (pos >> 2) % 2, info.nearSakura);
          } else if (pos % 4 === 2) {
            drawLamp(ctx, x + cs * 0.5, y + cs * 0.72, cs);
          } else if ((pos - 1) % 6 === 0) {
            const pcx = horizSw ? (x + cs * 0.5) : (fd === 'left' ? x + 4.5 * u : x + cs - 4.5 * u);
            const pby = horizSw ? (fd === 'top' ? y + 5 * u : y + cs - 3.5 * u) : (y + cs * 0.7);
            drawUtilityPole(ctx, pcx, pby, cs, horizSw);
            poleCoords.push([pcx, pby - 14.5 * u]);
          } else if (pos % 4 === 3 && (rnd(map.seed, 'bk', r, c) % 4 === 0)) {
            const bx = x + 5 * u, by = y + 9 * u;
            circle(ctx, bx + 2.5 * u, by + 4 * u, 2.4 * u, '#1e293b');
            circle(ctx, bx + 11.5 * u, by + 4 * u, 2.4 * u, '#1e293b');
            fr(ctx, bx + 2.5 * u, by + 2 * u, 9 * u, 1.4 * u, '#0ea5e9');
            fr(ctx, bx + 4 * u, by, 2.5 * u, 1.5 * u, '#334155');
            fr(ctx, bx + 10 * u, by - u, 2 * u, 2.5 * u, '#475569');
          }
        } else if (info.t === 'road') {
          roadCells.push({ r, c });
          if (info.oceanEdges && info.oceanEdges.length) {
            oceanDeadEnd = true;
            if (info.oceanEdges.includes(horizSw ? 'left' : 'top')) oceanEdgeLow = true;
            if (info.oceanEdges.includes(horizSw ? 'right' : 'bottom')) oceanEdgeHigh = true;
          }
        }
      }
    }

    // 電柱間の架線（控えめな影線）
    if (poleCoords.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(15,23,42,0.22)';
      ctx.lineWidth = Math.max(1, u * 0.6);
      for (let i = 0; i < poleCoords.length - 1; i++) {
        ctx.beginPath();
        ctx.moveTo(poleCoords[i][0], poleCoords[i][1]);
        ctx.lineTo(poleCoords[i + 1][0], poleCoords[i + 1][1]);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 生活道路の車両走行（速度統一＋4方向一致＋左側通行＋海辺転回/展望停車＋踏切・T字路停止連動）
    const rm = map.roadMeta;
    if (rm && roadCells.length > 0) {
      ctx.save();
      ctx.beginPath();
      roadCells.forEach(p => ctx.rect(p.c * cs, p.r * cs, cs, cs));
      crossRoadCells.forEach(p => ctx.rect(p.c * cs, p.r * cs, cs, cs));
      ctx.clip();

      if (oceanDeadEnd) {
        const minA = Math.min(...roadCells.map(p => rm.horiz ? p.c : p.r));
        const maxA = Math.max(...roadCells.map(p => rm.horiz ? p.c : p.r));
        if (rm.k >= 2 && (oceanEdgeLow || oceanEdgeHigh)) {
          // 幅2マス以上：行き止まりロータリーUターン転回（ワープなし連続走行）
          const cHigh = (rm.horiz ? maxA + 1 : maxA + 1) * cs;
          const cLow = minA * cs;
          const laneA = (rm.innerPos + 0.5) * cs;
          const laneB = (rm.outerPos + 0.5) * cs;
          const arcR = Math.abs(laneB - laneA) * 0.5;
          const midLane = (laneA + laneB) * 0.5;
          const turnC = oceanEdgeLow ? (cLow + 1.45 * cs + arcR) : (cHigh - 1.45 * cs - arcR);
          const openEnd = oceanEdgeLow ? ((g + 1.6) * cs) : (-1.6 * cs);
          const t = timeMs > 0 ? ((timeMs % 8500) / 8500) : 0.45;
          let px, py, ang;
          if (t < 0.38) {
            const p = t / 0.38;
            const along = openEnd + (turnC - openEnd) * p;
            px = rm.horiz ? along : laneB;
            py = rm.horiz ? laneB : along;
            ang = rm.horiz ? (oceanEdgeLow ? Math.PI : 0) : (oceanEdgeLow ? -Math.PI * 0.5 : Math.PI * 0.5);
          } else if (t < 0.62) {
            const p = (t - 0.38) / 0.24;
            // laneB から laneA へ海前を大きく180°旋回
            const th = p * Math.PI;
            const sign = (laneB >= midLane) ? 1 : -1;
            if (rm.horiz) {
              const sgnX = oceanEdgeLow ? -1 : 1;
              px = turnC + sgnX * Math.sin(th) * arcR;
              py = midLane + sign * Math.cos(th) * arcR;
              const vx = sgnX * Math.cos(th), vy = -sign * Math.sin(th);
              ang = Math.atan2(vy, vx);
            } else {
              const sgnY = oceanEdgeLow ? -1 : 1;
              px = midLane + sign * Math.cos(th) * arcR;
              py = turnC + sgnY * Math.sin(th) * arcR;
              const vx = -sign * Math.sin(th), vy = sgnY * Math.cos(th);
              ang = Math.atan2(vy, vx);
            }
          } else {
            const p = (t - 0.62) / 0.38;
            const along = turnC + (openEnd - turnC) * p;
            px = rm.horiz ? along : laneA;
            py = rm.horiz ? laneA : along;
            ang = rm.horiz ? (oceanEdgeLow ? 0 : Math.PI) : (oceanEdgeLow ? Math.PI * 0.5 : -Math.PI * 0.5);
          }
          drawTrafficCarRot(ctx, px, py, cs, ang, 'blue', 0.80);
        } else {
          // 1マス細道：海辺の展望スペースに行き止まり手前で静かに停車（壁抜けなし）
          const stopCell = oceanEdgeLow ? (minA + 1.55) : (maxA - 0.55);
          const stopPos = stopCell * cs;
          const lanePos = (rm.innerPos + 0.5) * cs;
          if (rm.horiz) drawTrafficCar(ctx, stopPos, lanePos, cs, rm.ccw, 'blue');
          else drawTrafficCar(ctx, lanePos, stopPos, cs, rm.ccw, 'blue');
        }
        ctx.restore();
        return;
      }

      const trackBot = map.hasCrossing ? getTrackMetrics(map, cs).trackBot : 0;
      const hb = map.hwBox;

      const drawSideLaneCar = (posCell, dir, color, isStaticPos) => {
        const centerCoord = (posCell + 0.5) * cs;
        const axisLen = g * cs;
        const startA = (dir === 'R' || dir === 'D') ? -1.6 * cs : (axisLen + 1.6 * cs);
        const endA = (dir === 'R' || dir === 'D') ? (axisLen + 1.6 * cs) : -1.6 * cs;
        let alongA = isStaticPos;

        if (timeMs > 0) {
          if (map.hasCrossing && dir === 'U') {
            const stopA = trackBot + 1.32 * cs;
            const t = crossingState.t;
            if (t < 0.28) alongA = startA + (stopA - startA) * smooth01(t / 0.28);
            else if (t < 0.67) alongA = stopA;
            else if (t < 0.93) alongA = stopA + (endA - stopA) * smooth01((t - 0.67) / 0.26);
            else alongA = endA;
          } else if (map.hasCrossing && dir === 'D') {
            const t = crossingState.t;
            alongA = (t >= 0.68 || t < 0.24)
              ? startA + (endA - startA) * (((t >= 0.68 ? t - 0.68 : t + 0.32) / 0.56))
              : startA;
          } else if (hb && hb.hasCross) {
            const u10 = (timeMs % 10000) / 10000;
            const stopLineCoord = (rm.horiz
              ? (map.locSide === 'east' ? hb.c0 * cs - 1.05 * cs : (hb.c1 + 1) * cs + 1.05 * cs)
              : (map.locSide === 'south' ? hb.r0 * cs - 1.05 * cs : (hb.r1 + 1) * cs + 1.05 * cs));
            const headingIntoHw = (rm.horiz && ((dir === 'R' && map.locSide === 'east') || (dir === 'L' && map.locSide === 'west')))
              || (!rm.horiz && ((dir === 'D' && map.locSide === 'south') || (dir === 'U' && map.locSide === 'north')));
            if (headingIntoHw) {
              if (u10 < 0.26) alongA = startA + (stopLineCoord - startA) * smooth01(u10 / 0.26);
              else if (u10 < 0.54) alongA = stopLineCoord;
              else if (u10 < 0.94) alongA = stopLineCoord + (endA - stopLineCoord) * smooth01((u10 - 0.54) / 0.40);
              else alongA = endA;
            } else {
              if (u10 >= 0.54 && u10 < 0.96) alongA = startA + (endA - startA) * smooth01((u10 - 0.54) / 0.42);
              else alongA = startA;
            }
          } else {
            const span = axisLen + 3.4 * cs;
            const travel = (timeMs * 0.0032 * cs + (color === 'white' ? span * 0.52 : 0)) % span;
            alongA = (dir === 'R' || dir === 'D') ? (startA + travel) : (startA - travel);
          }
        }

        if (rm.horiz) drawTrafficCar(ctx, alongA, centerCoord, cs, dir, color);
        else drawTrafficCar(ctx, centerCoord, alongA, cs, dir, color);
      };

      const staticMain = map.hasCrossing ? Math.max(3.2 * cs, (map.bounds.maxR * 0.8) * cs) : 4.2 * cs;
      drawSideLaneCar(rm.innerPos, rm.ccw, 'blue', staticMain);
      if (rm.k >= 3 && rm.outerPos !== rm.innerPos && !(hb && hb.hasCross)) {
        drawSideLaneCar(rm.outerPos, rm.cw, 'white', (g - 3.5) * cs);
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

    const tMs = timeMs || 0;
    const crossingState = map.locId === 'station_front'
      ? getCrossingState(tMs, map.crossingSide)
      : { t: 0, gateClosed: 0, alarmOn: false, alarmBlink: false, mode: 'parked', u: 0 };

    if (map.locId === 'sakura_alley') drawSakuraScene(ctx, map, cs);
    else if (map.locId === 'station_front') drawNorthStation(ctx, map, cs, tMs, crossingState);
    else if (map.locId === 'highway_road') drawHighwayScene(ctx, map, cs, tMs);

    map.rects.forEach(rect => {
      if (rect.type === 'courtyard') drawCourtyard(ctx, rect, cs, map);
      else if (rect.type === 'giant_tree') {
        const px = (rect.c + rect.w * 0.5) * cs, py = (rect.r + rect.h * 0.5) * cs;
        const r = Math.min(1.25 * cs, Math.min(rect.w, rect.h) * 0.42 * cs);
        drawTree(ctx, px, py, r, rect.id % 2, map.locId === 'sakura_alley');
      } else if (rect.type === 'house') drawHouse(ctx, rect, cs, map);
      else if (rect.type === 'shop_building') drawShopBuilding(ctx, rect, cs, map);
      else if (rect.type === 'shop_row') drawShopRow(ctx, rect, cs);
      else if (rect.type === 'shop_strip') drawShopStrip(ctx, rect, cs);
      else if (rect.type === 'parking') drawParking(ctx, rect, cs, map);
      else if (rect.type === 'parkette') drawParkette(ctx, rect, cs, map);
      else if (rect.type === 'station_pocket') drawStationPocket(ctx, rect, cs);
      else if (rect.type === 'vacant') drawVacant(ctx, rect, cs, map);
      else if (rect.type === 'garden') drawGardenPlot(ctx, rect, cs, map);
      else if (rect.type === 'strip') drawStrip(ctx, rect, cs);
    });
    if (map.landmarks) map.landmarks.forEach(lm => drawLandmarkTree(ctx, lm, cs, map));

    drawRoadFurniture(ctx, map, grid, cs, tMs, crossingState);
    if (map.locId === 'park_south') drawParkScene(ctx, map, cs, tMs);
    if (map.locId === 'station_front') drawCrossingGatesAndSignals(ctx, map, cs, crossingState);
    if (map.locId === 'ocean_view') drawOceanPromenade(ctx, map, cs);
    drawEntrancePath(ctx, map, grid, cs);
    ctx.restore();
  }

  global.DXEnv = {
    getExteriorMap,
    drawGroundCell,
    drawLotCell,
    drawExteriorObjects,
    drawTrafficCar,
    drawCar,
    drawTree,
    drawBench,
    drawLamp,
    drawUtilityPole,
    drawVendingMachine,
    drawParkFountain,
    drawMailboxAt,
    drawHouse,
    drawShopBuilding,
    drawParking,
    drawParkette,
    drawVacant,
    drawGardenPlot,
    drawRoadCell,
    drawSidewalkCell,
    calcHouseBox,
    getTrackMetrics,
    getCrossingState
  };
})(window);
