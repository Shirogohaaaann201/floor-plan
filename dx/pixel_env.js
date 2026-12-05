'use strict';
/**
 * pixel_env.js
 * 完成図（家具付／空室／内見ツアー／チラシ）用の外構・周辺環境描画モジュール
 * - 玄関が向く辺を「前面道路＋歩道」にする（街灯・街路樹・車の往来・玄関前アプローチ）
 * - 敷地外の障害物マスを隣家（屋根）／駐車場／空き地／家庭菜園／生垣・ブロック塀に自動構成
 * - 敷地内の余り敷地（砂利）に変化を付ける
 * - すべて決定論（stage + 盤面から算出）でチラつかず、パズル中の盤面には影響しない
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
    if (rc.w > 4 || rc.h > 4) {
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
    if (len <= 4) return [rc];
    const sizes = [3, 2, 4, 3, 2, 3];
    let pos = 0, i = 0;
    while (pos < len) {
      let s = sizes[(rnd(seed, rc.r, rc.c, i) + i) % sizes.length];
      const rem = len - pos;
      if (rem <= 4) {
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

  function pickType(rc, seed) {
    if (Math.min(rc.w, rc.h) === 1) {
      const v = rnd(seed, 'strip', rc.r, rc.c) % 3;
      return { type: 'strip', variant: ['hedge', 'wall', 'pole'][v] };
    }
    const v = rnd(seed, 'type', rc.r, rc.c) % 100;
    if (v < 55) return { type: 'house', variant: rnd(seed, 'hv', rc.r, rc.c) % 5 };
    if (v < 70) return { type: 'parking', variant: 0 };
    if (v < 85) return { type: 'vacant', variant: 0 };
    return { type: 'garden', variant: 0 };
  }

  function getExteriorMap(grid, opts) {
    const tt = TY();
    const g = grid.length;
    const facingDir = opts.facingDir || 'bottom';
    const stageObj = opts.stageObj || null;
    const seed = `${stageObj && stageObj.lotType || ''}|${stageObj && stageObj.client && stageObj.client.name || ''}|${stageObj && stageObj.id || ''}|${stageObj && stageObj.seed || ''}`;
    const bounds = opts.lotBounds || computeBounds(grid, tt);
    const isBand = opts.isInBand || (() => false);

    let sig = `${seed}#${facingDir}#${bounds.minR},${bounds.maxR},${bounds.minC},${bounds.maxC}#`;
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        sig += (!cell || cell.type !== tt.OBSTACLE) ? '0' : (isBand(r, c) ? '2' : '1');
      }
    }
    if (cacheMap && cacheKey === sig) return cacheMap;

    const map = { g, facingDir, bounds, seed, cells: new Array(g * g).fill(null), rects: [], entrances: [] };

    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (cell && cell.type === tt.ENTRANCE) map.entrances.push({ r, c });
      }
    }

    // 前面道路側の深さ（lot端から外側）
    const frontInfo = (r, c) => {
      if (facingDir === 'bottom' && r > bounds.maxR) return { dist: r - bounds.maxR, n: g - 1 - bounds.maxR, along: c };
      if (facingDir === 'top' && r < bounds.minR) return { dist: bounds.minR - r, n: bounds.minR, along: c };
      if (facingDir === 'right' && c > bounds.maxC) return { dist: c - bounds.maxC, n: g - 1 - bounds.maxC, along: r };
      if (facingDir === 'left' && c < bounds.minC) return { dist: bounds.minC - c, n: bounds.minC, along: r };
      return null;
    };
    const entAlong = new Set(map.entrances.map(e => (facingDir === 'bottom' || facingDir === 'top') ? e.c : e.r));

    // 外周に接しない障害物の塊（ロの字の中庭など）は道路に面さない＝中庭扱い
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
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cell = grid[r] && grid[r][c];
        if (!cell || cell.type !== tt.OBSTACLE || isBand(r, c)) continue;
        const f = frontInfo(r, c);
        if (f) {
          const kind = (f.n === 1 || f.dist === 1) ? 'sidewalk' : 'road';
          map.cells[r * g + c] = {
            t: kind,
            outerIdx: f.n - f.dist,
            k: Math.max(0, f.n - 1),
            along: f.along,
            aligned: kind === 'sidewalk' && entAlong.has(f.along)
          };
        } else {
          groundMask[r * g + c] = true;
        }
      }
    }

    // 地面領域を貪欲に長方形分割 → 長すぎるものは分割 → 用途決定
    const used = new Array(g * g).fill(false);
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        if (!groundMask[r * g + c] || used[r * g + c]) continue;
        let w = 1;
        while (c + w < g && groundMask[r * g + c + w] && !used[r * g + c + w]) w++;
        let h = 1;
        outer: while (r + h < g) {
          for (let k = 0; k < w; k++) {
            if (!groundMask[(r + h) * g + c + k] || used[(r + h) * g + c + k]) break outer;
          }
          h++;
        }
        for (let rr = 0; rr < h; rr++) for (let cc = 0; cc < w; cc++) used[(r + rr) * g + c + cc] = true;
        splitRect({ r, c, w, h }, seed).forEach(sub => {
          const t = enclosed[sub.r * g + sub.c] ? { type: 'courtyard', variant: 0 } : pickType(sub, seed);
          const rect = { ...sub, ...t, id: map.rects.length };
          map.rects.push(rect);
          for (let rr = 0; rr < sub.h; rr++) {
            for (let cc = 0; cc < sub.w; cc++) {
              map.cells[(sub.r + rr) * g + sub.c + cc] = { t: 'ground', rect };
            }
          }
        });
      }
    }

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
    // 歩道側の側溝帯（lotに近い側）
    const inner = cellInfo.outerIdx === cellInfo.k - 1; // 歩道と接する行
    const outer = cellInfo.outerIdx === 0;
    const gut = 3 * u;
    if (inner) {
      if (facingDir === 'bottom') fr(ctx, x, y, cs, gut, '#6b7280');
      if (facingDir === 'top') fr(ctx, x, y + cs - gut, cs, gut, '#6b7280');
      if (facingDir === 'right') fr(ctx, x, y, gut, cs, '#6b7280');
      if (facingDir === 'left') fr(ctx, x + cs - gut, y, gut, cs, '#6b7280');
    }
    // 外縁の路側帯ライン
    if (outer) {
      const ln = 2 * u;
      if (facingDir === 'bottom') fr(ctx, x, y + cs - 5 * u, cs, ln, '#e5e7eb');
      if (facingDir === 'top') fr(ctx, x, y + 3 * u, cs, ln, '#e5e7eb');
      if (facingDir === 'right') fr(ctx, x + cs - 5 * u, y, ln, cs, '#e5e7eb');
      if (facingDir === 'left') fr(ctx, x + 3 * u, y, ln, cs, '#e5e7eb');
    }
    // 中央破線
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
    fr(ctx, x, y, cs, cs, '#d9d5cc');
    // 舗装タイル目地
    fr(ctx, x, y + 11 * u, cs, u, '#c8c3b8');
    fr(ctx, x + 11 * u, y, u, cs, '#c8c3b8');
    speckle(ctx, x, y, cs, r, c, ['#e8e5de', '#cfcabf'], 3, 2);
    // 縁石（道路側）
    const cb = 3 * u;
    const hasRoad = cellInfo.k >= 1;
    const edge = hasRoad ? '#9ca3af' : '#94a3b8';
    if (facingDir === 'bottom') { fr(ctx, x, y + cs - cb, cs, cb, edge); fr(ctx, x, y + cs - cb, cs, u, '#e5e7eb'); }
    if (facingDir === 'top') { fr(ctx, x, y, cs, cb, edge); fr(ctx, x, y + cb - u, cs, u, '#e5e7eb'); }
    if (facingDir === 'right') { fr(ctx, x + cs - cb, y, cb, cs, edge); fr(ctx, x + cs - cb, y, u, cs, '#e5e7eb'); }
    if (facingDir === 'left') { fr(ctx, x, y, cb, cs, edge); fr(ctx, x + cb - u, y, u, cs, '#e5e7eb'); }
  }

  function drawGroundBase(ctx, x, y, cs, rect, r, c) {
    const u = cs / 24;
    if (rect.type === 'parking') {
      fr(ctx, x, y, cs, cs, '#6b7280');
      speckle(ctx, x, y, cs, r, c, ['#7b8494', '#5d6573'], 5, 3);
    } else if (rect.type === 'vacant') {
      fr(ctx, x, y, cs, cs, '#b9c97c');
      speckle(ctx, x, y, cs, r, c, ['#a8b96a', '#c9d68c', '#a48a5a'], 7, 4);
      if (rnd('vc', r, c, rect.id) % 3 === 0) fr(ctx, x + 6 * u, y + 8 * u, 9 * u, 5 * u, '#b49a69');
    } else if (rect.type === 'courtyard') {
      fr(ctx, x, y, cs, cs, '#7fbf63');
      speckle(ctx, x, y, cs, r, c, ['#73b258', '#92cf74', '#fde68a'], 6, 8);
    } else if (rect.type === 'garden') {
      fr(ctx, x, y, cs, cs, '#8a6a45');
      speckle(ctx, x, y, cs, r, c, ['#7a5d3b', '#9a7a52'], 5, 5);
    } else {
      // house / strip：隣家の庭（専用庭の鮮やかな芝よりやや落ち着いた緑）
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
      // 雑草の茂み
      dot(ctx, x + 5 * u, y + 15 * u, 2 * u, '#65a30d');
      dot(ctx, x + 6 * u, y + 13 * u, u, '#84cc16');
      dot(ctx, x + 7 * u, y + 15 * u, u, '#65a30d');
      dot(ctx, x + 16 * u, y + 7 * u, 2 * u, '#84cc16');
      dot(ctx, x + 17 * u, y + 5 * u, u, '#65a30d');
    } else if (hv < 28) {
      // 飛び石風スラブ
      fr(ctx, x + 4 * u, y + 5 * u, 9 * u, 6 * u, '#e5e9f0');
      fr(ctx, x + 4 * u, y + 11 * u, 9 * u, u, '#b7c2d2');
      fr(ctx, x + 13 * u, y + 13 * u, 7 * u, 6 * u, '#e9edf3');
      fr(ctx, x + 13 * u, y + 19 * u, 7 * u, u, '#b7c2d2');
    } else if (hv < 36) {
      // ひび割れ
      fr(ctx, x + 6 * u, y + 7 * u, 5 * u, u, '#b0bccd');
      fr(ctx, x + 10 * u, y + 8 * u, u, 5 * u, '#b0bccd');
    }
  }

  /* ============================================================
     4. 外構オブジェクト（隣家・駐車場・看板・街灯 など）
  ============================================================ */
  const ROOFS = [
    { hi: '#e2674a', lo: '#b8442c', rim: '#7f2d1c' },
    { hi: '#5b8def', lo: '#3a63c0', rim: '#243f80' },
    { hi: '#7a8798', lo: '#566273', rim: '#35404d' },
    { hi: '#4fb46a', lo: '#2f8a49', rim: '#1d5a30' },
    { hi: '#c9884a', lo: '#9a6330', rim: '#5f3a17' }
  ];

  function drawTree(ctx, cx, cy, r, tone) {
    circle(ctx, cx + r * 0.18, cy + r * 0.28, r, 'rgba(15,23,42,0.18)');
    circle(ctx, cx, cy, r, tone === 1 ? '#2f8540' : '#3f9a4d');
    circle(ctx, cx - r * 0.25, cy - r * 0.3, r * 0.55, tone === 1 ? '#43a047' : '#58b865');
    dot(ctx, cx - r * 0.5, cy - r * 0.55, Math.max(1, r * 0.22), '#a7e8a8');
  }

  function drawCar(ctx, x, y, w, h, vertical, body, hi) {
    // 簡易な上面ミニカー
    fr(ctx, x + 1, y + 2, w, h, 'rgba(15,23,42,0.2)');
    fr(ctx, x, y, w, h, '#0f172a');
    fr(ctx, x + 1, y + 1, w - 2, h - 2, body);
    if (vertical) {
      fr(ctx, x + w * 0.2, y + h * 0.28, w * 0.6, h * 0.42, '#bae6fd');
      fr(ctx, x + w * 0.2, y + h * 0.28, w * 0.6, Math.max(1, h * 0.06), hi);
    } else {
      fr(ctx, x + w * 0.28, y + h * 0.2, w * 0.42, h * 0.6, '#bae6fd');
      fr(ctx, x + w * 0.28, y + h * 0.2, Math.max(1, w * 0.06), h * 0.6, hi);
    }
  }

  function drawHouse(ctx, rect, cs, map, now) {
    const g0 = map.g;
    const fd = map.facingDir;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const mSide = 0.30 * cs, mFront = 0.58 * cs, mBack = 0.28 * cs;
    let x0 = px + mSide, x1 = px + pw - mSide, y0 = py + mBack, y1 = py + ph - mBack;
    if (fd === 'bottom') y1 = py + ph - mFront;
    if (fd === 'top') y0 = py + mFront;
    if (fd === 'right') x1 = px + pw - mFront;
    if (fd === 'left') x0 = px + mFront;
    // 家の大きさに上限（幅・奥行き）。余る分は庭にする
    const horizFront = (fd === 'bottom' || fd === 'top');
    const capW = 3.0 * cs, capH = 2.6 * cs;
    if (x1 - x0 > capW) {
      if (!horizFront && fd === 'right') x0 = x1 - capW;
      else if (!horizFront && fd === 'left') x1 = x0 + capW;
      else { const cx = (x0 + x1) / 2; x0 = cx - capW / 2; x1 = cx + capW / 2; }
    }
    if (y1 - y0 > capH) {
      if (horizFront && fd === 'bottom') y0 = y1 - capH;
      else if (horizFront && fd === 'top') y1 = y0 + capH;
      else { const cy = (y0 + y1) / 2; y0 = cy - capH / 2; y1 = cy + capH / 2; }
    }
    const hw = x1 - x0, hh = y1 - y0;
    if (hw < cs * 0.8 || hh < cs * 0.8) return;

    // 道路（歩道）に面する場合のみ玄関・アプローチを描く
    const midR = Math.min(g0 - 1, Math.max(0, fd === 'bottom' ? rect.r + rect.h : (fd === 'top' ? rect.r - 1 : rect.r + Math.floor(rect.h / 2))));
    const midC = Math.min(g0 - 1, Math.max(0, fd === 'right' ? rect.c + rect.w : (fd === 'left' ? rect.c - 1 : rect.c + Math.floor(rect.w / 2))));
    const beyond = map.cells[midR * g0 + midC];
    const facesRoad = Boolean(beyond && beyond.t === 'sidewalk');
    const roof = ROOFS[rect.variant % ROOFS.length];
    const u = cs / 24;
    const seed = map.seed;

    // アプローチ（玄関→道路方向）
    const dcx = (fd === 'bottom' || fd === 'top')
      ? x0 + hw * (0.30 + (rnd(seed, 'door', rect.id) % 40) / 100) : 0;
    const dcy = (fd === 'left' || fd === 'right')
      ? y0 + hh * (0.30 + (rnd(seed, 'door', rect.id) % 40) / 100) : 0;
    const pathW = 0.26 * cs;
    if (facesRoad) {
      if (fd === 'bottom') fr(ctx, dcx - pathW / 2, y1, pathW, py + ph - y1, '#e7e5e4');
      if (fd === 'top') fr(ctx, dcx - pathW / 2, py, pathW, y0 - py, '#e7e5e4');
      if (fd === 'right') fr(ctx, x1, dcy - pathW / 2, px + pw - x1, pathW, '#e7e5e4');
      if (fd === 'left') fr(ctx, px, dcy - pathW / 2, x0 - px, pathW, '#e7e5e4');
    }

    // 屋根の影
    fr(ctx, x0 + 2 * u, y0 + 3 * u, hw, hh, 'rgba(15,23,42,0.22)');
    // 屋根（切妻：長辺方向に棟）
    fr(ctx, x0, y0, hw, hh, roof.rim);
    const ix = x0 + u, iy = y0 + u, iw = hw - 2 * u, ih = hh - 2 * u;
    if (hw >= hh) {
      fr(ctx, ix, iy, iw, ih / 2, roof.hi);
      fr(ctx, ix, iy + ih / 2, iw, ih / 2, roof.lo);
      fr(ctx, ix, iy + ih / 2 - u, iw, 2 * u, '#f3f4f6');
      for (let ty2 = iy + 3 * u; ty2 < iy + ih - u; ty2 += 3.5 * u) {
        if (Math.abs(ty2 - (iy + ih / 2)) > 2 * u) fr(ctx, ix, ty2, iw, Math.max(1, u * 0.6), 'rgba(15,23,42,0.13)');
      }
    } else {
      fr(ctx, ix, iy, iw / 2, ih, roof.hi);
      fr(ctx, ix + iw / 2, iy, iw / 2, ih, roof.lo);
      fr(ctx, ix + iw / 2 - u, iy, 2 * u, ih, '#f3f4f6');
      for (let tx2 = ix + 3 * u; tx2 < ix + iw - u; tx2 += 3.5 * u) {
        if (Math.abs(tx2 - (ix + iw / 2)) > 2 * u) fr(ctx, tx2, iy, Math.max(1, u * 0.6), ih, 'rgba(15,23,42,0.13)');
      }
    }

    // 屋根ディテール：太陽光パネル／煙突
    const extra = rnd(seed, 'extra', rect.id) % 3;
    if (extra === 0) {
      const sw = Math.min(iw * 0.42, 9 * u), sh = Math.min(ih * 0.30, 5 * u);
      const sx = ix + iw * 0.12, sy = iy + ih * 0.12;
      fr(ctx, sx, sy, sw, sh, '#1e3a8a');
      fr(ctx, sx + u, sy + u, sw - 2 * u, sh - 2 * u, '#2563eb');
      fr(ctx, sx + sw / 2, sy, u, sh, '#1e3a8a');
    } else if (extra === 1) {
      const cx2 = ix + iw * 0.7, cy2 = iy + ih * 0.18;
      fr(ctx, cx2, cy2, 3.2 * u, 3.2 * u, '#6b7280');
      fr(ctx, cx2 + u, cy2 + u, 1.4 * u, 1.4 * u, '#1f2937');
    }

    // 庭木（屋根にかからない余白ヤード側へ配置）
    const bush = rnd(seed, 'bush', rect.id) % 4;
    if (bush !== 3) {
      const treeR = 0.16 * cs;
      const leftPad = x0 - px, rightPad = (px + pw) - x1;
      const topPad = y0 - py, botPad = (py + ph) - y1;
      let tx = null, ty = null;
      if (leftPad >= 0.36 * cs || rightPad >= 0.36 * cs) {
        const useLeft = leftPad >= rightPad && (rnd(seed, 'tx', rect.id) % 2 === 0 || rightPad < 0.36 * cs);
        tx = useLeft ? (px + leftPad * 0.5) : (x1 + rightPad * 0.5);
        ty = (fd === 'top') ? (py + ph - 0.25 * cs) : (py + 0.25 * cs);
      } else if (botPad >= 0.42 * cs) {
        tx = (rnd(seed, 'tx', rect.id) % 2 === 0) ? (px + 0.24 * cs) : (px + pw - 0.24 * cs);
        ty = y1 + botPad * 0.55;
      } else if (topPad >= 0.42 * cs) {
        tx = (rnd(seed, 'tx', rect.id) % 2 === 0) ? (px + 0.24 * cs) : (px + pw - 0.24 * cs);
        ty = py + topPad * 0.45;
      }
      if (tx !== null) drawTree(ctx, tx, ty, treeR, bush % 2);
    }

    if (!facesRoad) return;
    // 玄関ドア（前面側）
    if (fd === 'bottom') fr(ctx, dcx - 2 * u, y1 - u, 4 * u, 2.5 * u, '#78350f');
    if (fd === 'top') fr(ctx, dcx - 2 * u, y0 - 1.5 * u, 4 * u, 2.5 * u, '#78350f');
    if (fd === 'right') fr(ctx, x1 - u, dcy - 2 * u, 2.5 * u, 4 * u, '#78350f');
    if (fd === 'left') fr(ctx, x0 - 1.5 * u, dcy - 2 * u, 2.5 * u, 4 * u, '#78350f');

    // エアコン室外機（背面側）
    if (rnd(seed, 'ac', rect.id) % 2 === 0) {
      let ax = x0, ay = y0;
      if (fd === 'bottom') { ax = x1 - 6 * u; ay = y0 - 4.5 * u; }
      else if (fd === 'top') { ax = x1 - 6 * u; ay = y1 + 1 * u; }
      else if (fd === 'right') { ax = x0 - 5 * u; ay = y1 - 6 * u; }
      else { ax = x1 + 1 * u; ay = y1 - 6 * u; }
      fr(ctx, ax, ay, 5 * u, 4 * u, '#e5e7eb');
      fr(ctx, ax, ay + 3 * u, 5 * u, u, '#9ca3af');
      circle(ctx, ax + 2.5 * u, ay + 1.8 * u, 1.3 * u, '#6b7280');
    }
  }

  function drawCourtyard(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    // 中庭：中央に树とベンチ（大きい場合は池も）
    if (rect.w * rect.h >= 4 && rnd(map.seed, 'pond', rect.id) % 2 === 0) {
      const cx = px + pw / 2, cy = py + ph / 2;
      circle(ctx, cx, cy, Math.min(pw, ph) * 0.26, '#2e86c1');
      circle(ctx, cx - u, cy - u, Math.min(pw, ph) * 0.19, '#5dade2');
      dot(ctx, cx - 4 * u, cy - 4 * u, 2 * u, '#d6eaf8');
    } else {
      drawTree(ctx, px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.3, rnd(map.seed, 'ct', rect.id) % 2);
    }
    fr(ctx, px + 3 * u, py + ph - 6 * u, 8 * u, 3 * u, '#92400e');
    fr(ctx, px + 3 * u, py + ph - 6 * u, 8 * u, u, '#d6a56a');
  }

  function drawParking(ctx, rect, cs, map, now) {
    const u = cs / 24;
    const seed = map.seed;
    const vertical = (map.facingDir === 'bottom' || map.facingDir === 'top');
    for (let rr = 0; rr < rect.h; rr++) {
      for (let cc = 0; cc < rect.w; cc++) {
        const x = (rect.c + cc) * cs, y = (rect.r + rr) * cs;
        // 区画線
        if (vertical) {
          fr(ctx, x, y + 2 * u, u * 1.5, cs - 4 * u, '#f3f4f6');
          if (cc === rect.w - 1) fr(ctx, x + cs - 1.5 * u, y + 2 * u, u * 1.5, cs - 4 * u, '#f3f4f6');
        } else {
          fr(ctx, x + 2 * u, y, cs - 4 * u, u * 1.5, '#f3f4f6');
          if (rr === rect.h - 1) fr(ctx, x + 2 * u, y + cs - 1.5 * u, cs - 4 * u, u * 1.5, '#f3f4f6');
        }
        const hv = rnd(seed, 'car', rect.id, rr, cc);
        if (hv % 100 < 58) {
          const cols = [['#ef4444', '#fca5a5'], ['#3b82f6', '#93c5fd'], ['#f8fafc', '#ffffff'], ['#facc15', '#fef9c3'], ['#22c55e', '#bbf7d0']];
          const [body, hi] = cols[hv % cols.length];
          if (vertical) drawCar(ctx, x + 6 * u, y + 4 * u, 12 * u, 17 * u, true, body, hi);
          else drawCar(ctx, x + 4 * u, y + 6 * u, 17 * u, 12 * u, false, body, hi);
        }
      }
    }
  }

  function drawVacant(ctx, rect, cs, map) {
    const u = cs / 24;
    const px = rect.c * cs, py = rect.r * cs, pw = rect.w * cs, ph = rect.h * cs;
    const m = 3 * u;
    // ロープ柵（黄黒）＋四隅のポール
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
    // 売地看板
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
    // 雑草・小石（>>> で負数防止し区画外への描画はみ出しを根絶）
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
    const rows = Math.max(2, Math.floor((horiz ? ph : pw) / (5 * u)) - 1);
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows;
      if (horiz) {
        const yy = py + m + (ph - 2 * m) * t;
        fr(ctx, px + m, yy, pw - 2 * m, 2.2 * u, '#7c5a36');
        for (let x = px + m + 2 * u; x < px + pw - m - 2 * u; x += 3.6 * u) {
          dot(ctx, x, yy - u, 2 * u, i % 2 ? '#4ade80' : '#22c55e');
        }
      } else {
        const xx = px + m + (pw - 2 * m) * t;
        fr(ctx, xx, py + m, 2.2 * u, ph - 2 * m, '#7c5a36');
        for (let y = py + m + 2 * u; y < py + ph - m - 2 * u; y += 3.6 * u) {
          dot(ctx, xx - u, y, 2 * u, i % 2 ? '#4ade80' : '#22c55e');
        }
      }
    }
    // 麦わら帽の案山子風ワンポイント
    if (rnd(map.seed, 'scare', rect.id) % 2 === 0) {
      fr(ctx, px + pw - 7 * u, py + 3 * u, 2 * u, 5 * u, '#92400e');
      fr(ctx, px + pw - 9 * u, py + 3 * u, 6 * u, 2 * u, '#fbbf24');
    }
  }

  function drawStrip(ctx, rect, cs, map) {
    const u = cs / 24;
    const horiz = rect.w >= rect.h;
    const len = horiz ? rect.w : rect.h;
    const px = rect.c * cs, py = rect.r * cs;
    if (rect.variant === 'wall') {
      // ブロック塀（上面）：路面側に影
      for (let i = 0; i < len; i++) {
        const x = px + (horiz ? i * cs : 0), y = py + (horiz ? 0 : i * cs);
        if (horiz) {
          fr(ctx, x, y + 8 * u, cs, 8 * u, '#cbd5e1');
          fr(ctx, x, y + 8 * u, cs, u, '#f1f5f9');
          fr(ctx, x, y + 16 * u, cs, 3 * u, 'rgba(15,23,42,0.22)');
          fr(ctx, x + 11 * u, y + 8 * u, u, 8 * u, '#94a3b8');
        } else {
          fr(ctx, x + 8 * u, y, 8 * u, cs, '#cbd5e1');
          fr(ctx, x + 8 * u, y, u, cs, '#f1f5f9');
          fr(ctx, x + 16 * u, y, 3 * u, cs, 'rgba(15,23,42,0.22)');
          fr(ctx, x + 8 * u, y + 11 * u, 8 * u, u, '#94a3b8');
        }
      }
    } else {
      // 生垣（丸い植え込みを連ねる）
      for (let i = 0; i < len; i++) {
        const cx = px + (horiz ? i * cs + cs * 0.5 : cs * 0.5);
        const cy = py + (horiz ? cs * 0.5 : i * cs + cs * 0.5);
        circle(ctx, cx + 1.5 * u, cy + 2 * u, 0.36 * cs, 'rgba(15,23,42,0.18)');
        circle(ctx, cx, cy, 0.36 * cs, '#2f8540');
        circle(ctx, cx - 0.1 * cs, cy - 0.1 * cs, 0.2 * cs, '#4caf5a');
        dot(ctx, cx - 0.2 * cs, cy - 0.2 * cs, Math.max(1, u * 1.5), '#a7e8a8');
      }
      if (rect.variant === 'pole') {
        // 電柱
        const mid = Math.floor(len / 2);
        const cx = px + (horiz ? mid * cs + cs * 0.5 : cs * 0.5);
        const cy = py + (horiz ? cs * 0.5 : mid * cs + cs * 0.5);
        fr(ctx, cx - 6 * u, cy - u, 12 * u, 2 * u, '#6b7280');
        circle(ctx, cx, cy, 2.6 * u, '#374151');
        circle(ctx, cx - 0.6 * u, cy - 0.6 * u, 1.2 * u, '#9ca3af');
      }
    }
  }

  function drawRoadFurniture(ctx, map, grid, cs, timeMs) {
    const g = map.g;
    const u = cs / 24;
    const fd = map.facingDir;
    let roadRowCells = [];
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const info = map.cells[r * g + c];
        if (!info) continue;
        const x = c * cs, y = r * cs;
        if (info.t === 'sidewalk') {
          const hv = rnd(map.seed, 'sw', r, c) % 100;
          if (info.aligned) {
            // 玄関前の舗装アプローチ＋敷地側ポスト（縁石側と干渉しない配置）
            const horiz = (fd === 'top' || fd === 'bottom');
            if (horiz) fr(ctx, x + 4 * u, fd === 'top' ? y + 3 * u : y, 16 * u, cs - 3 * u, '#efe9dd');
            else fr(ctx, fd === 'left' ? x + 3 * u : x, y + 4 * u, cs - 3 * u, 16 * u, '#efe9dd');
            if (horiz) {
              const pyP = fd === 'top' ? (y + cs - 11 * u) : (y + 4 * u);
              fr(ctx, x + 2 * u, pyP + 2 * u, 2 * u, 6 * u, '#475569');
              fr(ctx, x + 1 * u, pyP, 4 * u, 3 * u, '#dc2626');
            } else {
              const pxP = fd === 'left' ? (x + cs - 11 * u) : (x + 4 * u);
              fr(ctx, pxP + 2 * u, y + 2 * u, 6 * u, 2 * u, '#475569');
              fr(ctx, pxP, y + 1 * u, 3 * u, 4 * u, '#dc2626');
            }
            continue;
          }
          if (hv < 16) {
            // 街路樹
            const cx = x + cs * 0.5, cy = y + cs * 0.46;
            drawTree(ctx, cx, cy, 0.3 * cs, hv % 2);
          } else if (hv < 26) {
            // 街灯
            const cx = x + cs * 0.5, cy = y + cs * 0.46;
            circle(ctx, cx, cy, 5.5 * u, 'rgba(254,240,138,0.30)');
            circle(ctx, cx, cy, 2.4 * u, '#475569');
            circle(ctx, cx - 0.5 * u, cy - 0.5 * u, 1.1 * u, '#fef08a');
          } else if (hv < 31) {
            // 自転車・ポールなどの小物
            fr(ctx, x + 6 * u, y + 7 * u, 12 * u, 2 * u, '#0ea5e9');
            circle(ctx, x + 7 * u, y + 11 * u, 2.6 * u, '#1e293b');
            circle(ctx, x + 17 * u, y + 11 * u, 2.6 * u, '#1e293b');
          }
        } else if (info.t === 'road' && info.outerIdx === 0) {
          roadRowCells.push({ r, c });
        }
      }
    }

    // 往来する車（時間が進む描画のみ・道路セル上にだけクリップ）
    if (timeMs > 0 && roadRowCells.length > 0) {
      ctx.save();
      ctx.beginPath();
      roadRowCells.forEach(p => ctx.rect(p.c * cs, p.r * cs, cs, cs));
      ctx.clip();
      const horiz = (fd === 'top' || fd === 'bottom');
      const info0 = roadRowCells[0];
      const sprites = global.PixelAssets;
      if (sprites && sprites.drawSprite) {
        const span = g + 2;
        const p1 = ((timeMs * 0.0016) % span) - 1;
        const p2 = g - (((timeMs * 0.0012 + 4.2) % span) - 1);
        if (horiz) {
          const yy = info0.r * cs;
          sprites.drawSprite(ctx, 'env_car_blue_h', p1 * cs, yy, cs, cs);
          sprites.drawSprite(ctx, 'env_car_red_h', p2 * cs - cs, yy, cs, cs);
        } else {
          const xx = info0.c * cs;
          sprites.drawSprite(ctx, 'env_car_blue_v', xx, p1 * cs, cs, cs);
          sprites.drawSprite(ctx, 'env_car_red_v', xx, p2 * cs - cs, cs, cs);
        }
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
    ctx.imageSmoothingEnabled = false;
    map.rects.forEach(rect => {
      if (rect.type === 'courtyard') drawCourtyard(ctx, rect, cs, map);
      else if (rect.type === 'house') drawHouse(ctx, rect, cs, map, timeMs);
      else if (rect.type === 'parking') drawParking(ctx, rect, cs, map, timeMs);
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
    drawExteriorObjects
  };
})(window);
