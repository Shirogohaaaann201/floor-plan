'use strict';
/**
 * pixel_assets.js
 * ハイブリッド型ドット絵アセットエンジン
 * - 床タイル: 24x24 基準（背景に徹する低コントラスト配色）
 * - 家具・設備・人物・オフィス什器: 48x48 基準（大型 96x48 / 48x96 / L字 96x96 / 壁飾 48x22 / 96x22）
 * - 外部PNG登録があればそちらを優先し、なければプロシージャル高精細ドット絵を生成する
 */
(function (global) {
  const registry = new Map();
  const externalSources = new Map();

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function registerCanvasAsset(id, w, h, drawFn) {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const g = makeDrawHelper(ctx);
    drawFn(g, w, h);
    registry.set(id, { width: w, height: h, canvas: c, isExternal: false });
    return c;
  }

  function registerMirroredX(newId, sourceId) {
    const src = registry.get(sourceId);
    if (!src) return null;
    const c = createCanvas(src.width, src.height);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.translate(src.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(src.canvas, 0, 0);
    registry.set(newId, { width: src.width, height: src.height, canvas: c, isExternal: false });
    return c;
  }

  function makeDrawHelper(ctx) {
    const px = (x, y, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
    };
    const rect = (x, y, w, h, col) => {
      if (w <= 0 || h <= 0) return;
      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
    };
    const box = (x, y, w, h, fill, stroke, bw = 1) => {
      rect(x, y, w, h, stroke);
      if (w > bw * 2 && h > bw * 2) rect(x + bw, y + bw, w - bw * 2, h - bw * 2, fill);
    };
    const roundBox = (x, y, w, h, fill, stroke, r = 1) => {
      if (r >= 2 && w >= 6 && h >= 6) {
        rect(x + 2, y, w - 4, h, stroke);
        rect(x, y + 2, w, h - 4, stroke);
        rect(x + 1, y + 1, w - 2, h - 2, stroke);
        rect(x + 2, y + 2, w - 4, h - 4, fill);
      } else {
        rect(x + 1, y, w - 2, h, stroke);
        rect(x, y + 1, w, h - 2, stroke);
        if (w > 2 && h > 2) rect(x + 1, y + 1, w - 2, h - 2, fill);
      }
    };
    const shadow = (x, y, w, h = 4) => {
      rect(x, y, w, h, 'rgba(15, 23, 42, 0.16)');
    };
    const hline = (x, y, w, col) => rect(x, y, w, 1, col);
    const vline = (x, y, h, col) => rect(x, y, 1, h, col);
    return { ctx, px, rect, box, roundBox, shadow, hline, vline };
  }

  function registerExternal(id, url) {
    const img = new Image();
    const entry = { url, img, loaded: false };
    externalSources.set(id, entry);
    img.onload = () => {
      entry.loaded = true;
      const c = createCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      registry.set(id, { width: c.width, height: c.height, canvas: c, isExternal: true });
    };
    img.src = url;
  }

  function getSprite(id) {
    return registry.get(id) || null;
  }

  function drawSprite(ctx, id, dx, dy, dw, dh) {
    const spr = getSprite(id);
    if (!spr) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spr.canvas, dx, dy, dw, dh);
    ctx.restore();
    return true;
  }

  /* ============================================================
     1. 床タイル (24x24: 低コントラストで圧の少ない優しい背景)
  ============================================================ */
  function registerFloorTiles() {
    registerCanvasAsset('floor_outside', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e2e8f0');
      g.hline(0, 11, 24, '#d8e0eb');
      g.hline(0, 23, 24, '#d8e0eb');
      g.vline(11, 0, 12, '#d8e0eb');
      g.vline(23, 12, 12, '#d8e0eb');
      g.px(4, 4, '#eef2f7'); g.px(16, 7, '#d5dde8');
      g.px(7, 17, '#eef2f7'); g.px(19, 19, '#d5dde8');
    });

    registerCanvasAsset('floor_obstacle', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#94a3b8');
      g.rect(2, 2, 5, 3, '#8897ab');
      g.rect(14, 13, 6, 4, '#8897ab');
      g.roundBox(4, 6, 5, 4, '#cbd5e1', '#64748b');
      g.roundBox(15, 16, 5, 4, '#cbd5e1', '#64748b');
      g.px(17, 5, '#65a30d'); g.px(18, 4, '#84cc16'); g.px(19, 5, '#65a30d');
      g.px(6, 18, '#65a30d'); g.px(7, 17, '#84cc16');
    });

    registerCanvasAsset('floor_garden', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#b8e27a');
      const spots = [[3,4],[9,2],[17,6],[20,14],[12,11],[5,16],[15,20],[2,21],[21,3]];
      spots.forEach(([x, y], i) => {
        g.px(x, y, i % 2 === 0 ? '#a7d666' : '#c6ec8c');
        g.px(x + 1, y, i % 2 === 0 ? '#a7d666' : '#c6ec8c');
      });
    });

    registerCanvasAsset('floor_entrance', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e7e5e4');
      g.hline(0, 11, 24, '#d6d3d1');
      g.hline(0, 23, 24, '#d6d3d1');
      g.vline(11, 0, 24, '#d6d3d1');
      g.vline(23, 0, 24, '#d6d3d1');
      g.px(3, 3, '#f5f5f4'); g.px(15, 3, '#f5f5f4');
      g.px(3, 15, '#f5f5f4'); g.px(15, 15, '#f5f5f4');
    });

    registerCanvasAsset('floor_corridor', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#fcf0d2');
      for (let x = 5; x < 24; x += 6) g.vline(x, 0, 24, '#f2dfb8');
      g.hline(0, 8, 6, '#f2dfb8');
      g.hline(6, 18, 6, '#f2dfb8');
      g.hline(12, 5, 6, '#f2dfb8');
      g.hline(18, 14, 6, '#f2dfb8');
    });

    registerCanvasAsset('floor_ldk', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#fae0be');
      for (let y = 5; y < 24; y += 6) g.hline(0, y, 24, '#efd0aa');
      g.vline(8, 0, 6, '#efd0aa');
      g.vline(18, 6, 6, '#efd0aa');
      g.vline(4, 12, 6, '#efd0aa');
      g.vline(14, 18, 6, '#efd0aa');
      g.hline(2, 2, 4, '#fdf0dc');
      g.hline(11, 14, 5, '#fdf0dc');
    });

    registerCanvasAsset('floor_room', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#efe0cb');
      for (let y = 5; y < 24; y += 6) g.hline(0, y, 24, '#e3d0b6');
      g.vline(12, 0, 6, '#e3d0b6');
      g.vline(6, 6, 6, '#e3d0b6');
      g.vline(18, 12, 6, '#e3d0b6');
      g.vline(10, 18, 6, '#e3d0b6');
    });

    registerCanvasAsset('floor_washitsu', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#c1d691');
      for (let y = 2; y < 24; y += 2) {
        g.hline(0, y, 24, y % 4 === 0 ? '#b7cd86' : '#c9dc9c');
      }
      g.hline(0, 0, 24, '#6b8749');
      g.hline(0, 11, 24, '#6b8749');
      g.hline(0, 12, 24, '#8aa564');
      g.vline(11, 0, 12, '#8aa564');
      g.vline(23, 12, 12, '#8aa564');
    });

    registerCanvasAsset('floor_bath', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#d8f1fd');
      g.hline(0, 7, 24, '#c3e7fa'); g.hline(0, 15, 24, '#c3e7fa'); g.hline(0, 23, 24, '#c3e7fa');
      g.vline(7, 0, 24, '#c3e7fa'); g.vline(15, 0, 24, '#c3e7fa'); g.vline(23, 0, 24, '#c3e7fa');
      g.px(2, 2, '#eef9ff'); g.px(10, 10, '#eef9ff'); g.px(18, 18, '#eef9ff');
    });

    registerCanvasAsset('floor_ub', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#f8fafc');
      g.hline(0, 11, 24, '#e8eef5'); g.hline(0, 23, 24, '#e8eef5');
      g.vline(11, 0, 24, '#e8eef5'); g.vline(23, 0, 24, '#e8eef5');
    });

    registerCanvasAsset('floor_toilet', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#fefce8');
      g.rect(0, 0, 12, 12, '#fcf6d2');
      g.rect(12, 12, 12, 12, '#fcf6d2');
    });

    registerCanvasAsset('floor_washroom', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e6fbf3');
      g.hline(0, 11, 24, '#cff3e5'); g.hline(0, 23, 24, '#cff3e5');
      g.vline(11, 0, 24, '#cff3e5'); g.vline(23, 0, 24, '#cff3e5');
    });

    registerCanvasAsset('floor_closet', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#cbb195');
      for (let y = 5; y < 24; y += 6) g.hline(0, y, 24, '#bda183');
      g.vline(9, 0, 6, '#bda183'); g.vline(16, 12, 6, '#bda183');
    });

    // A-3 新部屋4種床タイル (防音書斎 / サンルーム / 土間ガレージ / 家事室)
    registerCanvasAsset('floor_studio', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#1e293b');
      g.hline(0, 11, 24, '#0f172a'); g.hline(0, 23, 24, '#0f172a');
      g.vline(11, 0, 24, '#0f172a'); g.vline(23, 0, 24, '#0f172a');
      g.rect(2, 2, 8, 8, '#283548'); g.rect(14, 14, 8, 8, '#283548');
      g.px(5, 5, '#334155'); g.px(17, 17, '#334155');
    });

    registerCanvasAsset('floor_sunroom', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#fef3c7');
      for (let y = 5; y < 24; y += 6) g.hline(0, y, 24, '#f3d999');
      g.vline(10, 0, 6, '#f3d999'); g.vline(18, 6, 6, '#f3d999');
      g.vline(6, 12, 6, '#f3d999'); g.vline(15, 18, 6, '#f3d999');
      g.hline(2, 2, 6, '#fffbeb'); g.hline(12, 14, 5, '#fffbeb');
    });

    registerCanvasAsset('floor_garage', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#94a3b8');
      g.hline(0, 11, 24, '#7f8ea3'); g.hline(0, 23, 24, '#7f8ea3');
      g.vline(11, 0, 24, '#7f8ea3'); g.vline(23, 0, 24, '#7f8ea3');
      g.hline(1, 21, 5, '#eab308'); g.hline(13, 21, 5, '#eab308');
      g.px(4, 5, '#cbd5e1'); g.px(17, 14, '#cbd5e1');
    });

    registerCanvasAsset('floor_laundry', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e0fdfa');
      g.rect(0, 0, 12, 12, '#ccfbf1');
      g.rect(12, 12, 12, 12, '#ccfbf1');
      g.hline(0, 11, 24, '#99f6e4'); g.vline(11, 0, 24, '#99f6e4');
    });

    registerCanvasAsset('floor_darkness', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#241f3b');
      g.hline(0, 11, 24, '#1b172e'); g.hline(0, 23, 24, '#1b172e');
      g.vline(11, 0, 12, '#1b172e'); g.vline(23, 12, 12, '#1b172e');
    });

    // 未使用外構（bbox外の空き地）：専用庭の芝と明確に区別する地味な砂利・淡グレー舗装
    registerCanvasAsset('floor_gravel_lot', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#d3dbe5');
      g.hline(0, 23, 24, '#c3cddb');
      g.vline(23, 0, 24, '#c3cddb');
      const dots = [[3,4],[9,2],[16,5],[20,10],[6,11],[13,14],[4,19],[18,18],[11,21],[21,2]];
      dots.forEach(([x, y], i) => {
        g.px(x, y, i % 2 === 0 ? '#94a3b8' : '#e2e8f0');
        g.px(x + 1, y + 1, '#b6c2d1');
      });
    });

    // 公園タイル（専用庭より落ち着いた濃い公園緑・木立・園路）
    registerCanvasAsset('env_park_grass', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#6cb75c');
      [[2,3],[11,5],[19,4],[6,14],[15,17],[21,20]].forEach(([x, y], i) => {
        g.rect(x, y, 2, 1, i % 2 === 0 ? '#5ea64e' : '#7ec66d');
      });
      g.px(8, 19, '#fde047'); g.px(17, 9, '#fef08a');
    });

    registerCanvasAsset('env_park_tree', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#6cb75c');
      g.rect(5, 16, 14, 5, '#4b8f3f');
      g.rect(10, 14, 4, 6, '#7c4a26');
      g.roundBox(4, 4, 16, 12, '#2f8540', '#1e5e2b', 2);
      g.roundBox(6, 5, 11, 7, '#43a047', '#2f8540', 1);
      g.px(9, 6, '#86efac'); g.px(12, 8, '#86efac');
    });

    registerCanvasAsset('env_park_path', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#6cb75c');
      g.rect(0, 6, 24, 12, '#e2d4b7');
      g.hline(0, 6, 24, '#cbb997');
      g.hline(0, 17, 24, '#cbb997');
      g.roundBox(6, 2, 12, 4, '#b45309', '#78350f');
      g.hline(7, 3, 10, '#f59e0b');
    });

    // オーシャン（海面2フレーム＋各辺の砂浜ショアライン）
    registerCanvasAsset('env_ocean_0', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#0ea5e9');
      g.hline(2, 5, 7, '#7dd3fc');
      g.hline(14, 11, 6, '#38bdf8');
      g.hline(5, 17, 8, '#bae6fd');
      g.hline(15, 21, 5, '#7dd3fc');
    });

    registerCanvasAsset('env_ocean_1', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#0ea5e9');
      g.hline(5, 6, 7, '#bae6fd');
      g.hline(12, 10, 8, '#7dd3fc');
      g.hline(2, 18, 6, '#38bdf8');
      g.hline(13, 20, 7, '#bae6fd');
    });

    registerCanvasAsset('env_shore_south', 24, 24, (g) => {
      g.rect(0, 0, 24, 8, '#f3deb0');
      g.px(4, 3, '#e2c58a'); g.px(17, 5, '#e2c58a');
      g.rect(0, 8, 24, 16, '#0ea5e9');
      g.hline(0, 8, 24, '#e0f2fe');
      g.hline(3, 9, 8, '#ffffff'); g.hline(15, 9, 6, '#ffffff');
      g.hline(6, 16, 9, '#7dd3fc');
    });

    registerCanvasAsset('env_shore_north', 24, 24, (g) => {
      g.rect(0, 0, 24, 16, '#0ea5e9');
      g.rect(0, 16, 24, 8, '#f3deb0');
      g.px(5, 19, '#e2c58a'); g.px(16, 21, '#e2c58a');
      g.hline(0, 15, 24, '#e0f2fe');
      g.hline(2, 14, 8, '#ffffff'); g.hline(14, 14, 7, '#ffffff');
      g.hline(7, 7, 8, '#7dd3fc');
    });

    registerCanvasAsset('env_shore_west', 24, 24, (g) => {
      g.rect(0, 0, 16, 24, '#0ea5e9');
      g.rect(16, 0, 8, 24, '#f3deb0');
      g.px(19, 6, '#e2c58a'); g.px(21, 17, '#e2c58a');
      g.vline(15, 0, 24, '#e0f2fe');
      g.vline(14, 3, 7, '#ffffff'); g.vline(14, 14, 7, '#ffffff');
      g.vline(7, 5, 8, '#7dd3fc');
    });

    registerCanvasAsset('env_shore_east', 24, 24, (g) => {
      g.rect(0, 0, 8, 24, '#f3deb0');
      g.rect(8, 0, 16, 24, '#0ea5e9');
      g.px(3, 7, '#e2c58a'); g.px(5, 18, '#e2c58a');
      g.vline(8, 0, 24, '#e0f2fe');
      g.vline(9, 2, 8, '#ffffff'); g.vline(9, 13, 8, '#ffffff');
      g.vline(17, 6, 8, '#7dd3fc');
    });

    // 幹線道路（水平・垂直）＆ミニカー
    registerCanvasAsset('env_road_h', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#475569');
      g.rect(0, 0, 24, 2, '#94a3b8');
      g.rect(0, 22, 24, 2, '#94a3b8');
      g.hline(0, 2, 24, '#334155');
      g.hline(0, 21, 24, '#334155');
      g.rect(2, 11, 8, 2, '#f8fafc');
      g.rect(14, 11, 8, 2, '#f8fafc');
    });

    registerCanvasAsset('env_road_v', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#475569');
      g.rect(0, 0, 2, 24, '#94a3b8');
      g.rect(22, 0, 2, 24, '#94a3b8');
      g.vline(2, 0, 24, '#334155');
      g.vline(21, 0, 24, '#334155');
      g.rect(11, 2, 2, 8, '#f8fafc');
      g.rect(11, 14, 2, 8, '#f8fafc');
    });

    const drawMiniCarH = (g, body, hi, dark) => {
      g.roundBox(3, 6, 18, 12, body, '#0f172a', 2);
      g.rect(7, 8, 9, 8, hi);
      g.rect(9, 9, 5, 6, '#bae6fd');
      g.rect(5, 5, 4, 2, '#1e293b'); g.rect(15, 5, 4, 2, '#1e293b');
      g.rect(5, 17, 4, 2, '#1e293b'); g.rect(15, 17, 4, 2, '#1e293b');
      g.px(19, 8, '#fef08a'); g.px(19, 15, '#fef08a');
      g.px(4, 9, dark); g.px(4, 14, dark);
    };
    const drawMiniCarV = (g, body, hi, dark) => {
      g.roundBox(6, 3, 12, 18, body, '#0f172a', 2);
      g.rect(8, 7, 8, 9, hi);
      g.rect(9, 9, 6, 5, '#bae6fd');
      g.rect(5, 5, 2, 4, '#1e293b'); g.rect(17, 5, 2, 4, '#1e293b');
      g.rect(5, 15, 2, 4, '#1e293b'); g.rect(17, 15, 2, 4, '#1e293b');
      g.px(8, 19, '#fef08a'); g.px(15, 19, '#fef08a');
      g.px(9, 4, dark); g.px(14, 4, dark);
    };
    registerCanvasAsset('env_car_red_h', 24, 24, (g) => drawMiniCarH(g, '#ef4444', '#fca5a5', '#991b1b'));
    registerCanvasAsset('env_car_blue_h', 24, 24, (g) => drawMiniCarH(g, '#3b82f6', '#93c5fd', '#1e40af'));
    registerCanvasAsset('env_car_red_v', 24, 24, (g) => drawMiniCarV(g, '#ef4444', '#fca5a5', '#991b1b'));
    registerCanvasAsset('env_car_blue_v', 24, 24, (g) => drawMiniCarV(g, '#3b82f6', '#93c5fd', '#1e40af'));

    // 桜並木タイル
    registerCanvasAsset('env_sakura_path', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e5dce2');
      g.hline(0, 11, 24, '#d1c4cd');
      g.hline(0, 23, 24, '#d1c4cd');
      g.vline(11, 0, 12, '#d1c4cd');
      g.vline(22, 12, 12, '#d1c4cd');
      [[4,5],[15,3],[9,16],[19,19],[6,20]].forEach(([x, y], i) => {
        g.px(x, y, i % 2 === 0 ? '#f472b6' : '#fbcfe8');
      });
    });

    registerCanvasAsset('env_sakura_tree', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e5dce2');
      g.rect(5, 17, 14, 4, '#cbbdc6');
      g.rect(10, 15, 4, 6, '#7c4a26');
      g.roundBox(3, 3, 18, 13, '#f472b6', '#be185d', 2);
      g.roundBox(5, 4, 13, 9, '#f9a8d4', '#ec4899', 1);
      g.px(8, 6, '#fce7f3'); g.px(13, 7, '#fce7f3'); g.px(10, 10, '#fbcfe8');
      g.px(3, 20, '#f472b6'); g.px(18, 21, '#fbcfe8');
    });

    // 駅前好立地タイル
    registerCanvasAsset('env_station_tile', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#cbd5e1');
      g.rect(0, 0, 12, 12, '#bfc9d6');
      g.rect(12, 12, 12, 12, '#bfc9d6');
      g.hline(0, 11, 24, '#94a3b8');
      g.vline(11, 0, 24, '#94a3b8');
      g.rect(2, 20, 20, 2, '#facc15');
    });

    registerCanvasAsset('env_station_plaza', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#cbd5e1');
      g.hline(0, 11, 24, '#94a3b8');
      g.vline(11, 0, 24, '#94a3b8');
      g.rect(10, 10, 4, 10, '#334155');
      g.roundBox(8, 4, 8, 6, '#fef08a', '#0f172a', 1);
      g.rect(4, 18, 4, 4, '#64748b');
      g.rect(16, 18, 4, 4, '#64748b');
    });
  }

  /* ============================================================
     2. 家具・設備・ネタ家具 (48x48 基準 / 96x48 / 48x96 / 壁48x22)
     - 主要輪郭2px + 繊細1pxディテールで壁際密着＆質感を際立たせる
  ============================================================ */
  function registerFurniture() {
    const INK = '#1e293b';
    const SLATE_LN = '#475569';
    const WOOD_DK = '#5c371e';
    const WOOD_MD = '#9c5d33';
    const WOOD_LT = '#d49a6a';
    const WOOD_HI = '#f0c8a0';

    const drawPottedAccent = (g, x, y) => {
      g.roundBox(x, y + 6, 8, 8, '#e07a5f', '#7c2d12');
      g.hline(x + 1, y + 7, 6, '#f4a261');
      g.roundBox(x - 1, y + 1, 10, 6, '#16a34a', '#14532d');
      g.rect(x + 1, y, 5, 3, '#4ade80');
      g.px(x + 2, y + 2, '#bbf7d0');
    };

    // 玄関: 下駄箱＋小鉢 (48x48)
    registerCanvasAsset('furn_shoesbox', 48, 48, (g) => {
      g.shadow(7, 36, 34, 4);
      g.roundBox(7, 14, 27, 22, WOOD_MD, WOOD_DK, 2);
      g.rect(9, 16, 23, 6, WOOD_LT);
      g.hline(9, 16, 23, WOOD_HI);
      g.hline(9, 22, 23, WOOD_DK);
      g.rect(20, 23, 2, 11, WOOD_DK);
      g.rect(14, 26, 4, 2, WOOD_HI); g.rect(24, 26, 4, 2, WOOD_HI);
      // ルーバー
      [25, 28, 31].forEach(yy => {
        g.hline(11, yy, 7, WOOD_DK);
        g.hline(24, yy, 7, WOOD_DK);
      });
      drawPottedAccent(g, 35, 22);
    });

    // 玄関: マット＆傘立て (48x48)
    registerCanvasAsset('furn_mat', 48, 48, (g) => {
      g.roundBox(7, 26, 27, 14, '#dc2626', '#7f1d1d', 2);
      g.box(11, 29, 19, 8, '#fca5a5', '#b91c1c');
      g.rect(14, 31, 13, 4, '#ef4444');
      // 傘立て＋傘2本
      g.shadow(34, 36, 9, 3);
      g.roundBox(34, 19, 9, 17, '#94a3b8', INK, 2);
      g.rect(36, 12, 2, 9, '#3b82f6');
      g.rect(39, 14, 2, 7, '#eab308');
      g.px(35, 11, '#1d4ed8'); g.px(41, 13, '#a16207');
    });

    // 観葉植物 (48x48: 葉の陰影と木製鉢カバー付き)
    registerCanvasAsset('furn_plant', 48, 48, (g) => {
      g.shadow(15, 38, 18, 4);
      g.roundBox(17, 29, 14, 11, '#d97706', '#78350f', 2);
      g.rect(18, 30, 12, 3, '#f59e0b');
      g.rect(22, 22, 4, 8, WOOD_DK);
      // 重なり合う葉
      g.roundBox(11, 15, 26, 14, '#15803d', '#14532d', 2);
      g.roundBox(15, 9, 18, 12, '#16a34a', '#14532d', 2);
      g.rect(18, 11, 10, 5, '#22c55e');
      g.rect(12, 18, 8, 5, '#22c55e');
      g.rect(27, 17, 8, 5, '#16a34a');
      g.rect(19, 12, 4, 2, '#86efac');
      g.rect(14, 19, 3, 2, '#86efac');
    });

    // 大ホワイエ豪華ラグ (48x48)
    registerCanvasAsset('furn_rug_foyer', 48, 48, (g) => {
      g.rect(4, 4, 40, 40, '#991b1b');
      g.box(6, 6, 36, 36, '#b91c1c', '#fbbf24', 2);
      g.box(12, 12, 24, 24, '#991b1b', '#fde68a', 2);
      g.rect(18, 18, 12, 12, '#fbbf24');
      g.rect(20, 20, 8, 8, '#dc2626');
      // 房飾り
      for (let x = 6; x < 42; x += 4) {
        g.rect(x, 2, 2, 2, '#fef3c7');
        g.rect(x, 44, 2, 2, '#fef3c7');
      }
    });

    // ロングコリドー・レッドカーペット (48x48)
    registerCanvasAsset('furn_rug_red', 48, 48, (g) => {
      g.rect(0, 8, 48, 32, '#991b1b');
      g.rect(0, 10, 48, 2, '#fbbf24');
      g.rect(0, 36, 48, 2, '#fbbf24');
      g.rect(0, 14, 48, 20, '#dc2626');
      g.hline(0, 16, 48, '#ef4444');
    });

    // システムキッチン (96x48: 2マス幅・ステンレス＋包丁＆まな板＋コンロ＆お鍋)
    registerCanvasAsset('furn_kitchen', 96, 48, (g) => {
      g.shadow(7, 38, 82, 4);
      g.roundBox(7, 9, 82, 29, '#f8fafc', SLATE_LN, 2);
      // 背面パネル＆前面キャビネット
      g.rect(9, 26, 78, 10, '#cbd5e1');
      g.vline(34, 26, 10, '#94a3b8');
      g.vline(61, 26, 10, '#94a3b8');
      g.hline(17, 29, 10, '#64748b');
      g.hline(43, 29, 10, '#64748b');
      g.hline(70, 29, 10, '#64748b');
      // 左: ステンレスシンク＋蛇口
      g.box(13, 13, 20, 11, '#7dd3fc', '#64748b', 2);
      g.rect(16, 16, 6, 3, '#bae6fd');
      g.rect(22, 11, 3, 4, '#334155');
      g.rect(22, 14, 3, 2, '#cbd5e1');
      // 中央: 木製まな板＋野菜＋包丁
      g.roundBox(39, 15, 16, 9, '#fde68a', '#d97706');
      g.rect(42, 17, 5, 3, '#f97316'); // にんじん
      g.rect(48, 17, 5, 2, '#94a3b8');
      // 右: IH/ガス2口コンロ＋赤い両手鍋
      g.box(61, 13, 23, 11, '#334155', INK, 2);
      g.roundBox(64, 15, 7, 7, '#ef4444', '#991b1b');
      g.rect(66, 16, 3, 2, '#fca5a5');
      g.roundBox(74, 15, 7, 7, '#64748b', '#1e293b');
    });

    // 冷蔵庫 (48x48)
    registerCanvasAsset('furn_fridge', 48, 48, (g) => {
      g.shadow(13, 39, 22, 4);
      g.roundBox(13, 6, 22, 33, '#f8fafc', '#64748b', 2);
      g.rect(15, 8, 18, 11, '#ffffff');
      g.rect(15, 19, 18, 2, '#94a3b8');
      g.rect(15, 21, 18, 16, '#f1f5f9');
      // ドアハンドル＆製氷タッチパネル
      g.rect(29, 11, 2, 6, '#64748b');
      g.rect(29, 24, 2, 9, '#64748b');
      g.rect(17, 11, 4, 3, '#bae6fd');
    });

    // ダイニングテーブル＆椅子 (48x48・2.5D脚＋天板側面厚)
    registerCanvasAsset('furn_dining', 48, 48, (g) => {
      g.roundBox(17, 5, 14, 7, WOOD_MD, WOOD_DK, 2);
      g.hline(19, 6, 10, WOOD_LT);
      // 椅子(南側)＋背もたれ厚み
      g.shadow(17, 41, 14, 3);
      g.rect(18, 39, 3, 4, WOOD_DK); g.rect(27, 39, 3, 4, WOOD_DK);
      g.roundBox(17, 34, 14, 7, WOOD_MD, WOOD_DK, 2);
      g.rect(19, 38, 10, 2, WOOD_DK);
      // テーブル影＋前脚2本
      g.shadow(9, 36, 30, 4);
      g.rect(11, 31, 4, 7, WOOD_DK); g.rect(33, 31, 4, 7, WOOD_DK);
      g.px(12, 32, WOOD_MD); g.px(34, 32, WOOD_MD);
      // 天板＆前縁厚み
      g.roundBox(8, 12, 32, 21, WOOD_LT, WOOD_DK, 2);
      g.rect(10, 14, 28, 15, WOOD_HI);
      g.rect(10, 29, 28, 3, WOOD_MD);
      // ランチョンマット＋お皿＋ティーポット
      g.roundBox(13, 18, 7, 7, '#ffffff', '#cbd5e1');
      g.roundBox(28, 20, 7, 7, '#ffffff', '#cbd5e1');
      g.roundBox(21, 16, 5, 5, '#ef4444', '#991b1b');
      g.rect(22, 17, 2, 2, '#fecaca');
    });

    // ソファ (96x48: ふかふかクッション＋ひじ掛け＋ステッチ)
    registerCanvasAsset('furn_sofa', 96, 48, (g) => {
      g.shadow(11, 39, 74, 4);
      g.roundBox(11, 11, 74, 28, '#e11d48', '#881337', 2);
      g.rect(13, 13, 70, 9, '#fb7185'); // 背もたれ
      g.hline(14, 15, 68, '#fda4af');
      // 肘掛け
      g.roundBox(13, 18, 7, 17, '#be123c', '#881337');
      g.roundBox(76, 18, 7, 17, '#be123c', '#881337');
      // 座面クッション2つ
      g.roundBox(21, 22, 26, 13, '#f43f5e', '#9f1239');
      g.roundBox(49, 22, 26, 13, '#f43f5e', '#9f1239');
      // アクセント小さなクッション
      g.roundBox(23, 21, 7, 6, '#fef3c7', '#d97706');
    });

    // テレビ＆TVボード (48x48)
    registerCanvasAsset('furn_tv', 48, 48, (g) => {
      g.shadow(7, 36, 34, 4);
      g.roundBox(7, 24, 34, 12, WOOD_MD, WOOD_DK, 2);
      g.rect(9, 26, 30, 4, WOOD_LT);
      g.rect(12, 31, 10, 3, WOOD_DK); g.rect(26, 31, 10, 3, WOOD_DK);
      g.roundBox(11, 9, 26, 17, '#1e293b', INK, 2);
      g.rect(13, 11, 22, 13, '#38bdf8');
      g.rect(15, 13, 8, 4, '#bae6fd');
      g.px(32, 24, '#22c55e');
    });

    // シングルベッド (48x48)
    registerCanvasAsset('furn_bed_s', 48, 48, (g) => {
      g.shadow(11, 39, 26, 4);
      g.roundBox(11, 7, 26, 33, '#f8fafc', WOOD_DK, 2);
      g.rect(13, 9, 22, 4, WOOD_MD);
      g.roundBox(15, 14, 18, 7, '#ffffff', '#cbd5e1', 2);
      g.rect(13, 21, 22, 17, '#60a5fa');
      g.rect(13, 21, 22, 3, '#93c5fd'); // 折り返しシーツ
      g.rect(13, 32, 22, 6, '#3b82f6');
    });

    // ダブルベッド (96x48)
    registerCanvasAsset('furn_bed_w', 96, 48, (g) => {
      g.shadow(15, 39, 66, 4);
      g.roundBox(15, 7, 66, 33, '#f8fafc', WOOD_DK, 2);
      g.rect(17, 9, 62, 4, WOOD_MD);
      g.roundBox(21, 14, 23, 7, '#ffffff', '#cbd5e1', 2);
      g.roundBox(52, 14, 23, 7, '#ffffff', '#cbd5e1', 2);
      g.rect(17, 21, 62, 17, '#a855f7');
      g.rect(17, 21, 62, 3, '#d8b4fe');
      g.rect(17, 32, 62, 6, '#7e22ce');
    });

    // パソコンデスク＆チェア (48x48)
    registerCanvasAsset('furn_desk', 48, 48, (g) => {
      g.shadow(7, 31, 34, 4);
      g.roundBox(7, 9, 34, 19, WOOD_LT, WOOD_DK, 2);
      g.rect(9, 22, 30, 4, WOOD_MD);
      g.box(15, 11, 18, 9, '#38bdf8', INK, 2);
      g.rect(17, 13, 7, 3, '#bae6fd');
      g.rect(17, 21, 12, 3, '#e2e8f0'); // キーボード
      g.rect(31, 21, 3, 3, '#94a3b8');  // マウス
      g.rect(9, 14, 4, 4, '#d97706');   // マグ
      g.roundBox(17, 30, 14, 11, '#475569', INK, 2);
      g.rect(19, 32, 10, 6, '#64748b');
    });

    // 本棚 (48x48)
    registerCanvasAsset('furn_bookshelf', 48, 48, (g) => {
      g.shadow(9, 38, 30, 4);
      g.roundBox(9, 6, 30, 33, WOOD_MD, WOOD_DK, 2);
      const cols = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#f8fafc', '#a855f7', '#fb923c'];
      [10, 19, 28].forEach((ry, rowI) => {
        g.rect(11, ry + 7, 26, 2, WOOD_DK);
        for (let bx = 12; bx < 36; bx += 3) {
          const hDiff = ((bx + rowI) % 2);
          g.rect(bx, ry + hDiff, 2, 7 - hDiff, cols[(bx + rowI * 3) % cols.length]);
        }
      });
    });

    // 和室: ちゃぶ台＆座布団 (48x48・2.5D前脚＋天板側面厚)
    registerCanvasAsset('furn_chabudai', 48, 48, (g) => {
      g.roundBox(17, 5, 14, 9, '#15803d', '#14532d', 2);
      g.hline(19, 12, 10, '#0f5132');
      g.roundBox(17, 34, 14, 9, '#15803d', '#14532d', 2);
      g.hline(19, 41, 10, '#0f5132');
      g.shadow(11, 32, 26, 4);
      // ちゃぶ台 前脚2本
      g.rect(14, 29, 3, 6, WOOD_DK); g.rect(31, 29, 3, 6, WOOD_DK);
      g.px(15, 30, WOOD_MD); g.px(32, 30, WOOD_MD);
      // 天板＆側面
      g.roundBox(11, 12, 26, 19, WOOD_LT, WOOD_DK, 2);
      g.rect(13, 14, 22, 13, WOOD_HI);
      g.rect(13, 27, 22, 3, WOOD_MD);
      // 急須＆湯呑み2つ
      g.roundBox(17, 17, 5, 5, '#f8fafc', '#94a3b8');
      g.roundBox(26, 16, 4, 4, '#16a34a', '#14532d');
      g.roundBox(25, 22, 4, 4, '#16a34a', '#14532d');
    });

    // 和室: こたつ＆みかん (48x48・元絵の布団そのまま、天板＋お盆のみ北へ-3pxシフト)
    registerCanvasAsset('furn_kotatsu', 48, 48, (g) => {
      g.shadow(7, 37, 34, 4);
      g.roundBox(7, 11, 34, 28, '#dc2626', '#7f1d1d', 2);
      g.box(9, 13, 30, 24, '#ef4444', '#b91c1c');
      g.roundBox(12, 13, 24, 18, WOOD_LT, WOOD_DK, 2);
      g.rect(14, 15, 20, 14, WOOD_HI);
      // お盆＋みかん盛り
      g.roundBox(19, 17, 10, 9, '#78350f', WOOD_DK);
      g.rect(21, 19, 3, 3, '#f97316');
      g.rect(24, 20, 3, 3, '#fb923c');
      g.rect(22, 17, 3, 3, '#f97316');
      g.px(23, 17, '#22c55e');
    });

    // 和室: お布団 (48x48)
    registerCanvasAsset('furn_futon', 48, 48, (g) => {
      g.shadow(11, 39, 26, 4);
      g.roundBox(11, 7, 26, 33, '#f8fafc', '#64748b', 2);
      g.roundBox(15, 10, 18, 6, '#e2e8f0', '#94a3b8', 2);
      g.rect(13, 18, 22, 20, '#f43f5e');
      g.rect(13, 18, 22, 3, '#fda4af');
      g.rect(13, 32, 22, 6, '#e11d48');
    });

    // 和室: 床の間（掛け軸＋盆栽）(48x48)
    registerCanvasAsset('furn_tokonoma', 48, 48, (g) => {
      g.box(15, 5, 18, 21, '#fef3c7', WOOD_DK, 2);
      g.rect(17, 7, 14, 17, '#fef9c3');
      g.rect(23, 10, 2, 10, '#1e293b');
      g.rect(21, 13, 6, 2, '#1e293b');
      g.px(26, 21, '#dc2626');
      // 床板＋盆栽
      g.roundBox(7, 26, 34, 13, WOOD_MD, WOOD_DK, 2);
      g.roundBox(27, 20, 9, 8, '#15803d', '#14532d');
      g.rect(29, 18, 5, 4, '#22c55e');
      g.rect(29, 28, 5, 4, '#78350f');
    });

    // 浴室: 標準バスタブ＋風呂桶 (48x48)
    registerCanvasAsset('furn_bath_tub', 48, 48, (g) => {
      g.shadow(7, 33, 34, 4);
      g.roundBox(7, 9, 34, 25, '#ffffff', '#64748b', 2);
      g.rect(11, 13, 26, 17, '#38bdf8');
      g.rect(13, 15, 9, 4, '#bae6fd');
      g.rect(24, 24, 9, 2, '#7dd3fc');
      // 蛇口＆シャンプーボトル
      g.rect(9, 18, 3, 4, '#cbd5e1');
      g.rect(34, 11, 3, 4, '#f43f5e');
      g.rect(38, 12, 3, 3, '#3b82f6');
      // 黄色の桶
      g.roundBox(11, 36, 9, 6, '#facc15', '#ca8a04');
    });

    // ユニットバス (96x48: 浴槽＋洗面＋便器一体)
    registerCanvasAsset('furn_ub', 96, 48, (g) => {
      g.shadow(7, 37, 82, 4);
      g.roundBox(7, 9, 42, 29, '#ffffff', '#64748b', 2);
      g.rect(11, 13, 34, 21, '#38bdf8');
      g.rect(15, 16, 11, 4, '#bae6fd');
      g.roundBox(52, 11, 16, 15, '#f8fafc', '#64748b', 2);
      g.rect(56, 15, 8, 7, '#7dd3fc');
      g.roundBox(71, 9, 17, 10, '#ffffff', '#64748b', 2);
      g.roundBox(73, 19, 13, 16, '#f1f5f9', '#64748b', 2);
      g.rect(76, 23, 7, 6, '#bae6fd');
    });

    // トイレ: 洋式便器 (48x48)
    registerCanvasAsset('furn_toilet', 48, 48, (g) => {
      g.roundBox(13, 28, 22, 13, '#fce7f3', '#f472b6', 2);
      g.shadow(15, 32, 18, 4);
      g.roundBox(15, 8, 18, 9, '#ffffff', '#64748b', 2);
      g.rect(31, 11, 3, 2, '#94a3b8'); // レバー
      g.roundBox(17, 17, 14, 15, '#ffffff', '#64748b', 2);
      g.rect(20, 21, 8, 7, '#bae6fd');
      g.roundBox(35, 14, 5, 7, '#f8fafc', '#94a3b8'); // ペーパー
    });

    // 独立洗面台 (48x48)
    registerCanvasAsset('furn_washbasin', 48, 48, (g) => {
      g.box(13, 6, 22, 11, '#bae6fd', '#64748b', 2);
      g.hline(17, 10, 6, '#ffffff');
      g.shadow(9, 34, 30, 4);
      g.roundBox(9, 18, 30, 18, '#ffffff', '#64748b', 2);
      g.roundBox(15, 22, 18, 10, '#7dd3fc', '#38bdf8');
      g.rect(22, 19, 4, 4, '#475569');
      g.rect(11, 20, 3, 5, '#fb7185'); // コップ
    });

    // 洗濯機 (48x48)
    registerCanvasAsset('furn_washer', 48, 48, (g) => {
      g.shadow(11, 38, 26, 4);
      g.roundBox(11, 8, 26, 30, '#ffffff', '#64748b', 2);
      g.rect(13, 10, 22, 6, '#cbd5e1');
      g.rect(15, 12, 6, 2, '#38bdf8');
      g.roundBox(17, 19, 14, 14, '#38bdf8', '#475569', 2);
      g.rect(20, 22, 4, 4, '#e0f2fe');
    });

    // 収納: ハンガーラック & 段ボール (48x48)
    registerCanvasAsset('furn_closet_rack', 48, 48, (g) => {
      g.rect(9, 8, 30, 2, '#475569');
      g.rect(11, 9, 2, 14, '#64748b'); g.rect(35, 9, 2, 14, '#64748b');
      g.roundBox(14, 11, 5, 12, '#ef4444', '#991b1b');
      g.roundBox(21, 11, 5, 12, '#3b82f6', '#1e3a8a');
      g.roundBox(28, 11, 5, 12, '#eab308', '#a16207');
      g.shadow(11, 36, 26, 4);
      g.roundBox(11, 25, 26, 13, WOOD_LT, WOOD_DK, 2);
      g.rect(13, 30, 22, 2, WOOD_MD);
    });

    // 収納が本体: 大型スチールラック (48x48)
    registerCanvasAsset('furn_rack_steel', 48, 48, (g) => {
      g.shadow(7, 38, 34, 4);
      g.box(7, 7, 34, 32, '#94a3b8', '#475569', 2);
      [17, 27].forEach(sy => g.rect(9, sy, 30, 2, '#475569'));
      g.roundBox(11, 9, 11, 7, WOOD_LT, WOOD_DK);
      g.roundBox(25, 9, 10, 7, '#3b82f6', '#1e3a8a');
      g.roundBox(11, 19, 9, 7, '#eab308', '#a16207');
      g.roundBox(23, 20, 12, 6, WOOD_MD, WOOD_DK);
      g.roundBox(13, 29, 22, 8, WOOD_LT, WOOD_DK);
    });

    // 庭: 花壇 (48x48)
    registerCanvasAsset('furn_flower', 48, 48, (g) => {
      g.rect(11, 20, 9, 4, '#15803d'); g.roundBox(13, 15, 5, 5, '#f43f5e', '#be123c'); g.px(15, 17, '#fef08a');
      g.rect(27, 13, 9, 4, '#15803d'); g.roundBox(29, 8, 5, 5, '#facc15', '#ca8a04'); g.px(31, 10, '#ffffff');
      g.rect(19, 32, 9, 4, '#15803d'); g.roundBox(21, 27, 5, 5, '#a855f7', '#6b21a8'); g.px(23, 29, '#fef08a');
    });

    // 庭: 木 (48x48)
    registerCanvasAsset('furn_tree', 48, 48, (g) => {
      g.shadow(14, 38, 20, 4);
      g.rect(20, 28, 8, 12, WOOD_DK);
      g.rect(22, 28, 4, 12, WOOD_MD);
      g.roundBox(9, 7, 30, 25, '#15803d', '#14532d', 2);
      g.roundBox(13, 10, 21, 15, '#16a34a', '#15803d', 2);
      g.rect(16, 12, 10, 5, '#22c55e');
      g.rect(17, 13, 4, 2, '#86efac');
    });

    // もはや公園: 砂場 (96x48)
    registerCanvasAsset('furn_sandbox', 96, 48, (g) => {
      g.shadow(9, 38, 78, 4);
      g.roundBox(9, 9, 78, 29, '#d97706', WOOD_DK, 2);
      g.rect(13, 13, 70, 21, '#fde68a');
      g.roundBox(22, 19, 12, 8, '#fcd34d', '#f59e0b'); // 砂山
      g.roundBox(57, 17, 9, 9, '#ef4444', '#991b1b');   // 赤バケツ
      g.rect(69, 23, 7, 4, '#3b82f6');                  // スコップ
    });

    // もはや公園: すべり台 (48x48)
    registerCanvasAsset('furn_slide', 48, 48, (g) => {
      g.shadow(8, 36, 32, 4);
      g.rect(10, 11, 7, 25, '#475569');
      g.roundBox(13, 9, 11, 8, '#ef4444', INK, 2);
      for (let i = 0; i < 16; i++) {
        g.rect(20 + i, 16 + i, 8, 3, '#facc15');
        g.rect(20 + i, 19 + i, 8, 2, '#ca8a04');
      }
    });

    // もはや公園: ベンチ (48x48)
    registerCanvasAsset('furn_bench', 48, 48, (g) => {
      g.shadow(7, 35, 34, 4);
      g.roundBox(7, 13, 34, 19, WOOD_LT, WOOD_DK, 2);
      g.rect(9, 20, 30, 2, WOOD_DK);
      g.rect(9, 24, 30, 4, WOOD_HI);
      g.rect(11, 32, 4, 5, '#334155');
      g.rect(33, 32, 4, 5, '#334155');
    });

    // もはや銭湯: 富士山壁画 (96x48)
    registerCanvasAsset('furn_fuji', 96, 48, (g) => {
      g.box(4, 4, 88, 39, '#38bdf8', WOOD_DK, 2);
      g.roundBox(18, 9, 9, 9, '#fde047', '#facc15');
      for (let row = 0; row < 22; row++) {
        const halfW = 6 + row * 2;
        const cx = 50;
        const y = 12 + row;
        g.hline(cx - halfW, y, halfW * 2, row < 8 ? '#ffffff' : '#2563eb');
      }
      g.rect(6, 33, 84, 7, '#16a34a');
      g.rect(6, 38, 84, 3, '#14532d');
    });

    // もはや銭湯: 大浴槽 (96x48)
    registerCanvasAsset('furn_sento_tub', 96, 48, (g) => {
      g.shadow(5, 38, 86, 4);
      g.roundBox(5, 7, 86, 33, '#f8fafc', '#64748b', 2);
      g.rect(9, 11, 78, 25, '#0ea5e9');
      g.rect(13, 13, 70, 21, '#38bdf8');
      g.rect(19, 17, 17, 4, '#bae6fd');
      g.rect(54, 24, 20, 4, '#bae6fd');
    });

    // もはや銭湯: 黄色い洗面桶（ケロリン風）(48x48)
    registerCanvasAsset('furn_kerorin', 48, 48, (g) => {
      g.shadow(10, 31, 15, 3);
      g.roundBox(10, 17, 15, 13, '#facc15', '#a16207', 2);
      g.rect(12, 19, 11, 7, '#e0f2fe');
      g.rect(16, 21, 3, 2, '#ef4444');
      g.roundBox(28, 21, 11, 9, '#38bdf8', '#0284c7', 2);
    });

    // 封印されし闇: 棺桶 (48x48)
    registerCanvasAsset('furn_coffin', 48, 48, (g) => {
      g.shadow(13, 39, 22, 4);
      g.roundBox(15, 7, 18, 9, '#4c1d95', '#1e1b4b', 2);
      g.roundBox(13, 13, 22, 18, '#581c87', '#1e1b4b', 2);
      g.roundBox(15, 29, 18, 10, '#4c1d95', '#1e1b4b', 2);
      g.rect(23, 14, 2, 16, '#fbbf24');
      g.rect(18, 19, 12, 2, '#fbbf24');
    });

    // 封印されし闇: ロウソク台 (48x48)
    registerCanvasAsset('furn_candle', 48, 48, (g) => {
      g.rect(22, 9, 4, 4, '#fef08a');
      g.rect(22, 12, 4, 4, '#f97316');
      g.box(19, 16, 10, 13, '#f8fafc', '#64748b', 2);
      g.roundBox(15, 29, 18, 8, '#fbbf24', '#92400e', 2);
    });

    // 玄関土間: 揃えて脱いだ靴 (48x24 / 24x48 東西玄関用)
    registerCanvasAsset('furn_shoes_pair', 48, 24, (g) => {
      // 革靴ペア
      g.roundBox(9, 5, 7, 13, '#b45309', '#451a03');
      g.rect(11, 7, 3, 3, '#fde68a');
      g.roundBox(18, 5, 7, 13, '#b45309', '#451a03');
      g.rect(20, 7, 3, 3, '#fde68a');
      // スニーカーペア
      g.roundBox(28, 7, 7, 11, '#3b82f6', '#1e3a8a');
      g.rect(30, 8, 3, 3, '#ffffff');
      g.roundBox(37, 7, 7, 11, '#3b82f6', '#1e3a8a');
      g.rect(39, 8, 3, 3, '#ffffff');
    });
    registerCanvasAsset('furn_shoes_pair_west', 24, 48, (g) => {
      // 革靴ペア（つま先が西/外向き、踵が東/廊下側）
      g.roundBox(5, 8, 13, 6, '#b45309', '#451a03');
      g.rect(13, 9, 3, 4, '#fde68a');
      g.roundBox(5, 16, 13, 6, '#b45309', '#451a03');
      g.rect(13, 17, 3, 4, '#fde68a');
      // スニーカーペア
      g.roundBox(7, 27, 11, 6, '#3b82f6', '#1e3a8a');
      g.rect(10, 28, 3, 4, '#ffffff');
      g.roundBox(7, 35, 11, 6, '#3b82f6', '#1e3a8a');
      g.rect(10, 36, 3, 4, '#ffffff');
    });
    registerMirroredX('furn_shoes_pair_east', 'furn_shoes_pair_west');

    // 玄関隅: スリム下駄箱 (4方向壁密着・48x48・2.5D立面付)
    registerCanvasAsset('furn_shoesbox_slim_north', 48, 48, (g) => {
      g.shadow(11, 21, 26, 3);
      g.roundBox(11, 1, 26, 19, WOOD_MD, WOOD_DK, 2);
      g.rect(13, 3, 22, 5, WOOD_LT);
      g.rect(13, 9, 22, 9, WOOD_MD);
      g.rect(13, 9, 22, 1, WOOD_DK);
      g.rect(17, 12, 5, 2, WOOD_HI); g.rect(26, 12, 5, 2, WOOD_HI);
      g.roundBox(31, 0, 5, 4, '#16a34a', '#14532d');
    });
    registerCanvasAsset('furn_shoesbox_slim_west', 48, 48, (g) => {
      // 正立2.5D：奥行き狭い上面＋南側縦木板＋東側扉フレーム（横に倒さない）
      g.shadow(1, 38, 16, 3);
      g.roundBox(1, 7, 15, 31, WOOD_MD, WOOD_DK, 2);
      g.rect(3, 9, 10, 14, WOOD_LT);   // 上面天板（北〜南）
      g.rect(3, 23, 10, 13, WOOD_MD);  // 南側面（立ち上がり高さ）
      g.hline(3, 23, 10, WOOD_DK);
      g.rect(3, 36, 10, 2, WOOD_DK);   // 台輪
      // 東正面の薄い縦扉エッジ＆真鍮ノブ
      g.rect(13, 9, 2, 27, '#a16207');
      g.px(15, 26, WOOD_HI); g.px(15, 31, WOOD_HI);
      // 天板上の小鉢・トレイ
      g.roundBox(4, 15, 5, 5, '#e07a5f', '#7c2d12');
      g.rect(7, 10, 4, 5, '#16a34a'); g.px(9, 9, '#4ade80');
    });
    registerMirroredX('furn_shoesbox_slim_east', 'furn_shoesbox_slim_west');
    registerCanvasAsset('furn_shoesbox_slim_south', 48, 48, (g) => {
      g.shadow(11, 44, 26, 3);
      g.roundBox(11, 24, 26, 21, WOOD_MD, WOOD_DK, 2);
      g.rect(13, 26, 22, 7, WOOD_LT); // 上面天板
      g.rect(13, 33, 22, 10, '#78350f'); // 背面立面
      g.rect(30, 27, 6, 4, '#16a34a');
    });
    registry.set('furn_shoesbox_slim', registry.get('furn_shoesbox_slim_north'));

    // 壁向き別: 洗面台 (48x48 — 鏡＆蛇口＆ボウルが壁側にしっかり寄る！)
    registerCanvasAsset('furn_washbasin_north', 48, 48, (g) => {
      g.box(13, 0, 22, 10, '#bae6fd', '#64748b', 2);
      g.hline(17, 4, 6, '#ffffff');
      g.shadow(9, 28, 30, 3);
      g.roundBox(9, 10, 30, 18, '#ffffff', '#64748b', 2);
      g.roundBox(15, 13, 18, 10, '#7dd3fc', '#38bdf8');
      g.rect(22, 10, 4, 4, '#475569');
      g.rect(11, 12, 3, 5, '#fb7185');
    });
    registerCanvasAsset('furn_washbasin_west', 48, 48, (g) => {
      g.shadow(1, 37, 19, 3);
      // 左壁に縦鏡＋張り出した白カウンター＋丸ボウル＋銀蛇口
      g.rect(1, 9, 4, 28, '#38bdf8');
      g.rect(1, 9, 2, 28, '#475569');
      g.roundBox(4, 9, 17, 28, '#ffffff', '#64748b', 2);
      g.roundBox(8, 16, 9, 14, '#7dd3fc', '#38bdf8');
      g.rect(5, 22, 4, 2, '#475569'); // 横蛇口
      g.rect(9, 11, 3, 4, '#fb7185'); // コップ
    });
    registerMirroredX('furn_washbasin_east', 'furn_washbasin_west');
    registerCanvasAsset('furn_washbasin_south', 48, 48, (g) => {
      g.roundBox(9, 25, 30, 20, '#ffffff', '#64748b', 2);
      g.roundBox(15, 28, 18, 10, '#7dd3fc', '#38bdf8');
      g.rect(11, 43, 26, 3, '#475569');
    });
    registry.set('furn_washbasin', registry.get('furn_washbasin_north'));

    // 壁向き別: 本棚 (48x48 — 東西壁にピッタリ沿うスリム書棚)
    registerCanvasAsset('furn_bookshelf_north', 48, 48, (g) => {
      g.shadow(9, 34, 30, 3);
      g.roundBox(9, 2, 30, 31, WOOD_MD, WOOD_DK, 2);
      const cols = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#f8fafc', '#a855f7'];
      [6, 14, 22].forEach((ry, rowI) => {
        g.rect(11, ry + 6, 26, 2, WOOD_DK);
        for (let bx = 12; bx < 36; bx += 3) {
          g.rect(bx, ry, 2, 6, cols[(bx + rowI * 2) % cols.length]);
        }
      });
    });
    registerCanvasAsset('furn_bookshelf_west', 48, 48, (g) => {
      g.shadow(1, 40, 17, 3);
      // 正立2.5D本棚（幅細・上面木板＋南側閉鎖側板＋東縁に棚段の先端が少し覗く）
      g.roundBox(1, 5, 16, 35, WOOD_MD, WOOD_DK, 2);
      g.rect(3, 7, 11, 14, WOOD_LT);   // 上面天板（本は倒さずきれいな天板）
      g.rect(3, 21, 11, 16, WOOD_MD);  // 南側の縦板（木製側板のみ）
      g.hline(3, 21, 11, WOOD_DK);
      g.vline(7, 23, 12, '#7c2d12');   // 側板木目
      g.rect(3, 37, 11, 2, WOOD_DK);   // 台輪
      // 東向き正面縁：上から下へ3段（Z方向の立ち段！横倒し禁止）
      g.rect(14, 7, 2, 30, '#451a03');
      // 棚板断面（最上・中・下）と直立した背表紙先端のみ
      g.rect(14, 20, 2, 5, '#ef4444');
      g.hline(14, 25, 2, WOOD_LT);
      g.rect(14, 26, 2, 5, '#3b82f6');
      g.hline(14, 31, 2, WOOD_LT);
      g.rect(14, 32, 2, 5, '#eab308');
      g.hline(14, 37, 2, WOOD_DK);
    });
    registerMirroredX('furn_bookshelf_east', 'furn_bookshelf_west');
    registerCanvasAsset('furn_bookshelf_south', 48, 48, (g) => {
      g.shadow(9, 43, 30, 3);
      g.roundBox(9, 22, 30, 22, WOOD_MD, WOOD_DK, 2);
      g.rect(11, 24, 26, 7, WOOD_LT);
      g.rect(11, 31, 26, 11, '#78350f');
      g.hline(11, 31, 26, WOOD_DK);
    });
    registry.set('furn_bookshelf', registry.get('furn_bookshelf_north'));

    // 壁向き別: 洗濯機 (48x48・2.5D側面高さ＋操作部)
    registerCanvasAsset('furn_washer_north', 48, 48, (g) => {
      g.shadow(11, 34, 26, 3);
      g.roundBox(11, 3, 26, 29, '#ffffff', '#64748b', 2);
      g.rect(13, 5, 22, 6, '#cbd5e1');
      g.roundBox(17, 14, 14, 13, '#38bdf8', '#475569', 2);
      g.rect(20, 17, 4, 4, '#e0f2fe');
    });
    registerCanvasAsset('furn_washer_west', 48, 48, (g) => {
      g.shadow(1, 39, 19, 3);
      g.roundBox(1, 7, 18, 32, '#ffffff', '#64748b', 2);
      g.rect(3, 9, 14, 14, '#f8fafc');    // 上面蓋
      g.rect(3, 9, 4, 14, '#cbd5e1');     // 奥操作部
      g.roundBox(8, 11, 8, 10, '#38bdf8', '#475569', 2);
      g.rect(3, 23, 14, 13, '#e2e8f0');   // 南側面立ち上がり
      g.hline(3, 23, 14, '#94a3b8');
      g.rect(3, 36, 14, 2, '#64748b');
    });
    registerMirroredX('furn_washer_east', 'furn_washer_west');
    registerCanvasAsset('furn_washer_south', 48, 48, (g) => {
      g.roundBox(11, 21, 26, 25, '#ffffff', '#64748b', 2);
      g.roundBox(17, 25, 14, 11, '#38bdf8', '#475569', 2);
      g.rect(13, 38, 22, 6, '#cbd5e1');
    });
    registry.set('furn_washer', registry.get('furn_washer_north'));

    // 壁向き別: TV台 (48x48・2.5D立面キャビネット＋画面傾斜)
    registerCanvasAsset('furn_tv_north', 48, 48, (g) => {
      g.shadow(7, 31, 34, 3);
      g.roundBox(7, 17, 34, 13, WOOD_MD, WOOD_DK, 2);
      g.rect(9, 19, 30, 5, WOOD_LT);
      g.roundBox(11, 3, 26, 16, '#1e293b', INK, 2);
      g.rect(13, 5, 22, 12, '#38bdf8');
      g.rect(15, 7, 8, 4, '#bae6fd');
    });
    registerCanvasAsset('furn_tv_west', 48, 48, (g) => {
      g.shadow(1, 39, 17, 3);
      // ローボード本体（細長上面＋南側面＋脚）
      g.roundBox(1, 10, 15, 29, WOOD_MD, WOOD_DK, 2);
      g.rect(3, 12, 11, 17, WOOD_LT);
      g.rect(3, 29, 11, 8, WOOD_MD);
      g.hline(3, 29, 11, WOOD_DK);
      g.rect(4, 37, 3, 2, WOOD_DK); g.rect(10, 37, 3, 2, WOOD_DK);
      // 直立する薄型テレビ側面パネル（上へ立ち上がる）
      g.box(5, 5, 5, 22, '#1e293b', INK, 2);
      g.rect(8, 7, 2, 18, '#38bdf8');
    });
    registerMirroredX('furn_tv_east', 'furn_tv_west');
    registerCanvasAsset('furn_tv_south', 48, 48, (g) => {
      g.roundBox(7, 29, 34, 17, WOOD_MD, WOOD_DK, 2);
      g.rect(11, 33, 26, 9, '#1e293b');
    });
    registry.set('furn_tv', registry.get('furn_tv_north'));

    // 壁向き別: 冷蔵庫 (48x48・北壁時は白頭面＋2段正面扉、東西壁時はコンパクトな2.5D)
    registerCanvasAsset('furn_fridge_north', 48, 48, (g) => {
      g.shadow(13, 30, 22, 3);
      g.roundBox(13, 1, 22, 29, '#f8fafc', '#64748b', 2);
      // 頭面（白上面天板）
      g.rect(15, 3, 18, 9, '#ffffff');
      g.hline(15, 3, 18, '#f1f5f9');
      g.hline(15, 11, 18, '#cbd5e1');
      g.hline(15, 12, 18, '#94a3b8'); // 天板と正面扉の角ライン
      // 正面（上段冷蔵＋下段冷凍）
      g.rect(15, 13, 18, 8, '#f8fafc');
      g.hline(15, 21, 18, '#94a3b8');
      g.rect(15, 22, 18, 6, '#e2e8f0');
      g.rect(29, 15, 2, 4, '#94a3b8');
      g.rect(29, 23, 2, 3, '#94a3b8');
    });
    registerCanvasAsset('furn_fridge_west', 48, 48, (g) => {
      g.shadow(1, 35, 19, 3);
      // コンパクト正立冷蔵庫：頭面(11px)＋南側面(10px)で寝そべり感を解消
      g.roundBox(1, 11, 19, 25, '#f8fafc', '#64748b', 2);
      g.rect(3, 13, 14, 11, '#ffffff');   // 頭面（上面天板）
      g.hline(3, 13, 14, '#f1f5f9');
      g.hline(3, 23, 14, '#cbd5e1');       // 角折れハイライト
      g.rect(3, 24, 14, 10, '#e2e8f0');  // 南側面（高さ10pxに抑える）
      g.hline(3, 33, 14, '#cbd5e1');
      // 東正面縁：2段ドアのスリット＆ハンドル
      g.vline(16, 13, 21, '#cbd5e1');
      g.rect(17, 14, 1, 12, '#ffffff');
      g.px(17, 26, '#94a3b8');
      g.rect(17, 27, 1, 6, '#f1f5f9');
      g.rect(18, 17, 2, 4, '#94a3b8');
      g.rect(18, 28, 2, 3, '#94a3b8');
    });
    registerMirroredX('furn_fridge_east', 'furn_fridge_west');
    registerCanvasAsset('furn_fridge_south', 48, 48, (g) => {
      g.shadow(13, 44, 22, 3);
      g.roundBox(13, 19, 22, 26, '#e2e8f0', '#64748b', 2);
      g.rect(15, 21, 18, 8, '#ffffff');   // 上面天板
      g.rect(15, 29, 18, 14, '#cbd5e1');  // 背面パネル
      g.hline(15, 29, 18, '#94a3b8');
    });
    registry.set('furn_fridge', registry.get('furn_fridge_north'));

    // 壁向き別: シングルベッド (48x48)
    registerCanvasAsset('furn_bed_s_north', 48, 48, (g) => {
      g.shadow(11, 35, 26, 3);
      g.roundBox(11, 3, 26, 31, '#f8fafc', WOOD_DK, 2);
      g.rect(13, 5, 22, 4, WOOD_MD);
      g.roundBox(15, 9, 18, 6, '#ffffff', '#cbd5e1', 2);
      g.rect(13, 15, 22, 17, '#60a5fa');
      g.rect(13, 15, 22, 3, '#93c5fd');
      g.rect(13, 26, 22, 6, '#3b82f6');
    });
    registerCanvasAsset('furn_bed_s_west', 48, 48, (g) => {
      g.shadow(1, 35, 34, 3);
      g.roundBox(1, 11, 34, 24, '#f8fafc', WOOD_DK, 2);
      g.rect(3, 13, 4, 20, WOOD_MD);
      g.roundBox(7, 15, 7, 16, '#ffffff', '#cbd5e1', 2);
      g.rect(14, 13, 19, 20, '#60a5fa');
      g.rect(14, 13, 3, 20, '#93c5fd');
      g.rect(27, 13, 6, 20, '#3b82f6');
    });
    registerMirroredX('furn_bed_s_east', 'furn_bed_s_west');
    registerCanvasAsset('furn_bed_s_south', 48, 48, (g) => {
      g.roundBox(11, 13, 26, 32, '#f8fafc', WOOD_DK, 2);
      g.rect(13, 39, 22, 4, WOOD_MD);
      g.roundBox(15, 32, 18, 7, '#ffffff', '#cbd5e1', 2);
      g.rect(13, 15, 22, 17, '#60a5fa');
    });
    registry.set('furn_bed_s', registry.get('furn_bed_s_north'));

    // 壁向き別: 収納ラック & スチールラック (48x48・2.5D立面付)
    registerCanvasAsset('furn_closet_rack_north', 48, 48, (g) => {
      g.rect(9, 5, 30, 2, '#475569');
      g.rect(11, 7, 2, 12, '#64748b'); g.rect(35, 7, 2, 12, '#64748b');
      g.roundBox(15, 8, 5, 11, '#ef4444', '#991b1b');
      g.roundBox(21, 8, 5, 11, '#3b82f6', '#1e3a8a');
      g.roundBox(27, 8, 5, 11, '#eab308', '#a16207');
      g.shadow(11, 33, 26, 3);
      g.roundBox(11, 21, 26, 13, WOOD_LT, WOOD_DK, 2);
      g.rect(13, 26, 22, 2, WOOD_MD);
    });
    registerCanvasAsset('furn_closet_rack_west', 48, 48, (g) => {
      g.shadow(1, 39, 17, 3);
      // 正立2.5D：下段木製チェスト（上面＋南側面）の上にハンガーパイプ＆縦垂れ衣類
      g.rect(4, 5, 2, 22, '#475569'); g.rect(12, 5, 2, 22, '#475569');
      g.hline(4, 5, 10, '#64748b');
      // 縦に吊るされたジャケット類（上から下へ垂れる形）
      g.roundBox(4, 8, 4, 15, '#ef4444', '#991b1b');
      g.roundBox(7, 10, 4, 15, '#3b82f6', '#1e3a8a');
      g.roundBox(10, 12, 4, 14, '#eab308', '#a16207');
      // 下段木製収納ボックス（上面＋南側面高さ）
      g.roundBox(1, 23, 15, 16, WOOD_MD, WOOD_DK, 2);
      g.rect(3, 25, 11, 6, WOOD_LT);
      g.rect(3, 31, 11, 6, WOOD_MD);
      g.hline(3, 31, 11, WOOD_DK);
    });
    registerMirroredX('furn_closet_rack_east', 'furn_closet_rack_west');
    registerCanvasAsset('furn_closet_rack_south', 48, 48, (g) => {
      g.shadow(11, 43, 26, 3);
      g.roundBox(11, 25, 26, 20, WOOD_MD, WOOD_DK, 2);
      g.rect(13, 27, 22, 6, WOOD_LT);
      g.rect(13, 33, 22, 10, '#78350f');
    });
    registry.set('furn_closet_rack', registry.get('furn_closet_rack_north'));

    registerCanvasAsset('furn_rack_steel_west', 48, 48, (g) => {
      g.shadow(1, 39, 17, 3);
      // 正立スチールラック：4本風フレーム支柱＋上中下の3段棚（上面板＋物）
      g.rect(2, 6, 2, 33, '#475569'); g.rect(14, 6, 2, 33, '#475569');
      g.box(1, 6, 16, 10, '#cbd5e1', '#475569', 2);  // 上段棚上面
      g.roundBox(4, 8, 9, 6, WOOD_LT, WOOD_DK);
      g.roundBox(4, 17, 9, 6, '#3b82f6', '#1e3a8a'); // 中段上の箱
      g.rect(2, 23, 14, 3, '#64748b');               // 中段棚板厚み
      g.roundBox(4, 27, 10, 6, '#eab308', '#a16207');// 下段上の箱
      g.rect(2, 33, 14, 3, '#475569');               // 下段棚板厚み
    });
    registerMirroredX('furn_rack_steel_east', 'furn_rack_steel_west');
    registry.set('furn_rack_steel_north', registry.get('furn_rack_steel'));
    registry.set('furn_rack_steel_south', registry.get('furn_rack_steel'));

    // 壁向き別: トイレ (48x48)
    registerCanvasAsset('furn_toilet_west', 48, 48, (g) => {
      g.roundBox(13, 13, 20, 22, '#fce7f3', '#f472b6', 2);
      g.shadow(3, 33, 24, 3);
      g.roundBox(1, 15, 9, 18, '#ffffff', '#64748b', 2);
      g.roundBox(9, 17, 16, 14, '#ffffff', '#64748b', 2);
      g.rect(13, 20, 7, 8, '#bae6fd');
    });
    registerMirroredX('furn_toilet_east', 'furn_toilet_west');
    registerCanvasAsset('furn_toilet_south', 48, 48, (g) => {
      g.roundBox(13, 11, 22, 17, '#fce7f3', '#f472b6', 2);
      g.roundBox(15, 34, 18, 10, '#ffffff', '#64748b', 2);
      g.roundBox(17, 21, 14, 14, '#ffffff', '#64748b', 2);
      g.rect(20, 25, 8, 5, '#bae6fd');
    });
    registry.set('furn_toilet_north', registry.get('furn_toilet'));

    // 縦2マス壁用 (48x96): 縦キッチン & 縦ソファ & 縦ダブルベッド
    registerCanvasAsset('furn_kitchen_v_west', 48, 96, (g) => {
      g.shadow(2, 87, 28, 4);
      g.roundBox(1, 7, 27, 82, '#f8fafc', SLATE_LN, 2);
      g.rect(20, 9, 6, 78, '#cbd5e1');
      g.box(5, 13, 13, 21, '#7dd3fc', '#64748b', 2);
      g.roundBox(7, 40, 9, 14, '#fde68a', '#d97706');
      g.box(5, 61, 13, 21, '#334155', INK, 2);
      g.roundBox(7, 65, 7, 7, '#ef4444', '#991b1b');
    });
    registerMirroredX('furn_kitchen_v_east', 'furn_kitchen_v_west');

    registerCanvasAsset('furn_sofa_v_west', 48, 96, (g) => {
      g.shadow(3, 85, 27, 4);
      g.roundBox(3, 11, 25, 74, '#e11d48', '#881337', 2);
      g.rect(5, 13, 8, 70, '#fb7185');
      g.roundBox(13, 19, 13, 27, '#f43f5e', '#9f1239');
      g.roundBox(13, 50, 13, 27, '#f43f5e', '#9f1239');
    });
    registerMirroredX('furn_sofa_v_east', 'furn_sofa_v_west');

    registerCanvasAsset('furn_bed_w_v_west', 48, 96, (g) => {
      g.shadow(3, 81, 33, 4);
      g.roundBox(1, 15, 35, 66, '#f8fafc', WOOD_DK, 2);
      g.rect(3, 17, 4, 62, WOOD_MD);
      g.roundBox(7, 21, 7, 23, '#ffffff', '#cbd5e1', 2);
      g.roundBox(7, 52, 7, 23, '#ffffff', '#cbd5e1', 2);
      g.rect(14, 17, 20, 62, '#a855f7');
      g.rect(14, 17, 3, 62, '#d8b4fe');
    });
    registerMirroredX('furn_bed_w_v_east', 'furn_bed_w_v_west');

    // 立ち上がり北壁用装飾 (48x22 / 96x22)
    registerCanvasAsset('wall_art_1', 48, 22, (g) => {
      g.box(9, 2, 30, 18, '#e0f2fe', WOOD_DK, 2);
      g.rect(11, 4, 26, 8, '#7dd3fc');
      g.rect(15, 6, 6, 2, '#ffffff');
      g.rect(30, 5, 3, 3, '#fde047');
      g.rect(11, 12, 26, 6, '#22c55e');
      g.rect(23, 10, 9, 4, '#16a34a');
    });

    registerCanvasAsset('wall_art_2', 48, 22, (g) => {
      g.box(11, 2, 26, 18, '#fef3c7', '#78350f', 2);
      g.rect(15, 4, 18, 14, '#ef4444');
      g.roundBox(19, 7, 10, 8, '#fde047', '#f59e0b');
      g.rect(22, 9, 4, 4, '#ffffff');
    });

    registerCanvasAsset('wall_clock', 48, 22, (g) => {
      g.roundBox(16, 2, 16, 17, '#ffffff', '#334155', 2);
      g.rect(23, 4, 2, 7, '#ef4444');
      g.rect(23, 9, 6, 2, '#0f172a');
      g.px(20, 10, '#64748b'); g.px(28, 10, '#64748b');
    });

    registerCanvasAsset('wall_kakejiku', 48, 22, (g) => {
      g.rect(15, 0, 18, 20, '#d97706');
      g.rect(17, 2, 14, 16, '#fef3c7');
      g.rect(23, 4, 2, 9, '#1e293b');
      g.rect(20, 7, 8, 2, '#1e293b');
      g.rect(25, 14, 3, 3, '#dc2626');
      g.rect(13, 18, 22, 2, '#78350f');
    });

    registerCanvasAsset('wall_fuji', 96, 22, (g) => {
      g.box(4, 0, 88, 22, '#38bdf8', '#cbd5e1', 2);
      g.roundBox(15, 4, 8, 7, '#fde047', '#facc15');
      g.rect(68, 4, 12, 4, '#ffffff');
      for (let r = 0; r < 14; r++) {
        const hw = 6 + r * 3;
        g.hline(48 - hw, 4 + r, hw * 2, r < 5 ? '#ffffff' : '#2563eb');
      }
      g.rect(6, 16, 84, 4, '#16a34a');
      g.rect(6, 19, 84, 1, '#14532d');
    });

    // --- Step C: コンボ・珍間取り専用家具 (48x48 / 96x48 / 壁48x22) ---
    // 要塞化: セキュリティ3画面監視デスク (48x48)
    registerCanvasAsset('furn_fortress_console', 48, 48, (g) => {
      g.shadow(6, 36, 36, 4);
      g.roundBox(6, 14, 36, 20, '#334155', '#0f172a', 2);
      g.box(9, 10, 9, 10, '#22c55e', '#0f172a', 1);
      g.box(19, 9, 10, 11, '#38bdf8', '#0f172a', 1);
      g.box(30, 10, 9, 10, '#ef4444', '#0f172a', 1);
      g.rect(20, 11, 4, 3, '#bae6fd');
      g.rect(14, 24, 20, 4, '#94a3b8'); // キーコンソール
      g.px(36, 26, '#ef4444'); // 警告ランプ
      g.roundBox(19, 35, 10, 6, '#1e293b', '#020617', 1);
    });

    // 要塞化: 非常用備蓄食料クレート＆水箱 (48x48)
    registerCanvasAsset('furn_supplies', 48, 48, (g) => {
      g.shadow(8, 37, 32, 4);
      g.roundBox(8, 18, 16, 18, '#65a30d', '#365314', 2); // ミリタリーボックス
      g.hline(10, 25, 12, '#4d7c0f');
      g.roundBox(25, 22, 15, 15, '#3b82f6', '#1e3a8a', 2); // 飲料水ケース
      g.rect(28, 25, 4, 5, '#bae6fd');
      g.rect(33, 25, 4, 5, '#bae6fd');
      g.roundBox(13, 10, 14, 9, '#d97706', '#78350f', 2); // 上積み缶詰箱
    });

    // 隠し部屋: 忍びの巻物・刀台 (48x48)
    registerCanvasAsset('furn_ninja_gear', 48, 48, (g) => {
      g.shadow(8, 36, 32, 4);
      g.roundBox(8, 14, 32, 20, '#1e1b4b', '#0f172a', 2);
      g.rect(10, 16, 28, 15, '#312e81');
      // 横たわる刀＋鞘＋赤い巻物
      g.rect(13, 18, 22, 3, '#cbd5e1');
      g.rect(13, 18, 5, 3, '#b91c1c');
      g.roundBox(14, 25, 12, 4, '#dc2626', '#7f1d1d');
      g.rect(18, 25, 4, 4, '#facc15');
      // 手裏剣
      g.rect(31, 25, 5, 1, '#94a3b8');
      g.rect(33, 23, 1, 5, '#94a3b8');
    });

    // 隠し部屋・倉庫: 秘密の金庫箱 (48x48)
    registerCanvasAsset('furn_safe_box', 48, 48, (g) => {
      g.shadow(11, 37, 26, 4);
      g.roundBox(11, 12, 26, 25, '#475569', '#0f172a', 2);
      g.box(14, 15, 20, 19, '#64748b', '#334155', 1);
      g.roundBox(22, 20, 8, 8, '#facc15', '#a16207'); // 金ダイヤル
      g.rect(16, 21, 3, 7, '#cbd5e1'); // ハンドル
    });

    // 無限回廊: 回廊フロアランプ (48x48)
    registerCanvasAsset('furn_infinity_lamp', 48, 48, (g) => {
      g.shadow(15, 37, 18, 3);
      g.roundBox(16, 30, 16, 9, '#334155', '#0f172a', 2);
      g.roundBox(18, 14, 12, 17, '#fef08a', '#b45309', 2);
      g.rect(20, 17, 8, 10, '#ffffff');
      g.rect(16, 12, 16, 3, '#78350f');
    });

    // 箱庭・庭園: 石灯籠＋つくばい (48x48)
    registerCanvasAsset('furn_lantern', 48, 48, (g) => {
      g.shadow(14, 38, 20, 4);
      g.rect(20, 24, 8, 14, '#94a3b8');
      g.roundBox(16, 16, 16, 9, '#cbd5e1', '#475569', 1);
      g.rect(21, 18, 6, 5, '#fef08a'); // 火袋灯り
      g.roundBox(12, 11, 24, 6, '#94a3b8', '#475569', 2); // 笠
      g.roundBox(21, 8, 6, 4, '#cbd5e1', '#475569');
      // 脇の水鉢
      g.roundBox(31, 28, 11, 9, '#64748b', '#334155', 2);
      g.rect(33, 30, 7, 5, '#38bdf8');
    });

    // 広大なる庭園: 鯉の泳ぐ池＋飛び石 (96x48)
    registerCanvasAsset('furn_pond', 96, 48, (g) => {
      g.roundBox(7, 7, 82, 34, '#64748b', '#334155', 2);
      g.roundBox(11, 11, 74, 26, '#0ea5e9', '#0284c7', 2);
      g.rect(16, 14, 64, 20, '#38bdf8');
      g.rect(22, 17, 16, 3, '#bae6fd');
      // 赤白の鯉 2匹
      g.roundBox(32, 23, 8, 4, '#ef4444', '#ffffff');
      g.roundBox(57, 19, 9, 4, '#f97316', '#f8fafc');
      // 岩アクセント
      g.roundBox(11, 27, 10, 9, '#94a3b8', '#475569', 2);
      g.roundBox(74, 12, 11, 9, '#94a3b8', '#475569', 2);
    });

    // 広大なる庭園: ガーデンパラソル＆ティー卓 (48x48)
    registerCanvasAsset('furn_garden_table', 48, 48, (g) => {
      g.shadow(11, 36, 26, 4);
      g.roundBox(14, 20, 20, 16, '#f8fafc', '#64748b', 2);
      g.roundBox(9, 10, 30, 15, '#ef4444', '#991b1b', 2); // 赤パラソル
      g.rect(18, 11, 12, 13, '#ffffff'); // ストライプ
      g.rect(23, 25, 2, 12, WOOD_DK);
    });

    // 収納が本体: 台車＆積み上げ木箱 (48x48)
    registerCanvasAsset('furn_warehouse_crate', 48, 48, (g) => {
      g.shadow(9, 38, 30, 4);
      g.roundBox(10, 24, 24, 14, '#dc2626', '#7f1d1d', 1); // 台車ベース
      g.roundBox(12, 11, 16, 13, WOOD_LT, WOOD_DK, 2); // 木箱
      g.roundBox(26, 15, 11, 10, '#fbbf24', '#92400e', 1); // 段ボール
      g.rect(34, 14, 3, 20, '#475569'); // 台車ハンドル
      g.roundBox(12, 36, 5, 5, '#1e293b', '#020617');
      g.roundBox(28, 36, 5, 5, '#1e293b', '#020617');
    });

    // 水門: 玄関吸水バスマット＆すのこ (48x48)
    registerCanvasAsset('furn_bathmat', 48, 48, (g) => {
      g.roundBox(9, 25, 30, 15, '#fef3c7', WOOD_DK, 1);
      [29, 34].forEach(yy => g.hline(11, yy, 26, WOOD_MD));
      g.roundBox(14, 12, 20, 12, '#bae6fd', '#0284c7', 2);
    });

    // 隠し部屋用北壁装飾: 「忍」掛け軸 (48x22)
    registerCanvasAsset('wall_scroll_ninja', 48, 22, (g) => {
      g.rect(15, 0, 18, 20, '#312e81');
      g.rect(17, 2, 14, 16, '#1e1b4b');
      g.rect(20, 5, 8, 2, '#facc15');
      g.rect(23, 7, 2, 7, '#f8fafc');
      g.px(20, 11, '#ef4444'); g.px(27, 11, '#ef4444');
      g.rect(13, 18, 22, 2, '#0f172a');
    });

    // --- 第2段階: 部屋インテリアテーマバリエーション用スプライト (48x48 × 10種) ---
    // 1. ゲーミングデスク＆チェア
    registerCanvasAsset('furn_gaming_desk', 48, 48, (g) => {
      g.shadow(6, 33, 36, 4);
      g.roundBox(6, 9, 36, 19, '#1e293b', '#020617', 2);
      g.hline(8, 26, 32, '#38bdf8'); // RGBエッジライト
      // デュアルモニター（シアン＆ライム）
      g.box(9, 10, 14, 10, '#06b6d4', '#020617', 2);
      g.rect(11, 12, 7, 3, '#a5f3fc');
      g.box(25, 10, 14, 10, '#22c55e', '#020617', 2);
      g.rect(27, 12, 7, 3, '#bbf7d0');
      // 光るキーボード＆マウス
      g.rect(14, 21, 14, 3, '#a855f7');
      g.rect(31, 21, 4, 3, '#f43f5e');
      // 黒赤ゲーミングチェア
      g.roundBox(17, 29, 14, 13, '#0f172a', '#020617', 2);
      g.rect(19, 30, 10, 8, '#dc2626');
      g.rect(21, 32, 6, 4, '#1e293b');
    });

    // 2. 子ども用シングルベッド（パステル＆星柄布団）
    registerCanvasAsset('furn_kids_bed', 48, 48, (g) => {
      g.shadow(11, 39, 26, 4);
      g.roundBox(11, 6, 26, 35, '#93c5fd', '#2563eb', 2);
      g.rect(13, 8, 22, 4, '#60a5fa');
      g.roundBox(15, 12, 18, 7, '#e0f2fe', '#38bdf8', 1); // 水色枕
      g.roundBox(13, 19, 22, 20, '#fef08a', '#ca8a04', 2); // 星柄イエロー布団
      g.rect(13, 19, 22, 3, '#ffffff');
      g.px(18, 26, '#f97316'); g.px(29, 30, '#ef4444'); g.px(23, 34, '#3b82f6');
      g.rect(22, 27, 3, 3, '#facc15');
    });

    // 3. おもちゃ箱＆積み木＆丸ラグ
    registerCanvasAsset('furn_toy_box', 48, 48, (g) => {
      g.roundBox(8, 20, 32, 22, '#fbcfe8', '#f472b6', 2);
      g.roundBox(12, 24, 24, 14, '#fef08a', '#facc15', 2);
      g.shadow(10, 22, 28, 3);
      g.roundBox(10, 7, 28, 15, '#fb923c', '#9a3412', 2); // おもちゃ箱
      g.rect(12, 9, 24, 4, '#fdba74');
      // 積み木ブロック
      g.box(14, 24, 6, 6, '#ef4444', '#7f1d1d', 1);
      g.box(22, 25, 6, 6, '#3b82f6', '#1e3a8a', 1);
      g.box(18, 19, 6, 6, '#facc15', '#854d0e', 1);
      g.box(30, 27, 5, 5, '#22c55e', '#14532d', 1);
    });

    // 4. 文豪・書斎デスク（濃木目＋バンカーズランプ＋原稿）
    registerCanvasAsset('furn_book_desk', 48, 48, (g) => {
      g.shadow(6, 33, 36, 4);
      g.roundBox(6, 9, 36, 20, '#7c2d12', '#451a03', 2);
      g.rect(8, 11, 32, 15, '#9a3412');
      // 緑シェードのバンカーズランプ
      g.roundBox(9, 10, 8, 6, '#15803d', '#052e16', 1);
      g.rect(12, 16, 2, 3, '#fbbf24');
      // 原稿用紙＆インク瓶＆羽ペン
      g.box(19, 13, 12, 11, '#fefce8', '#64748b', 1);
      g.hline(21, 16, 8, '#94a3b8'); g.hline(21, 19, 6, '#94a3b8'); g.hline(21, 21, 7, '#94a3b8');
      g.roundBox(34, 15, 5, 5, '#1e293b', '#020617');
      g.rect(36, 11, 2, 4, '#f8fafc');
      // 重厚チェア
      g.roundBox(17, 30, 14, 11, '#78350f', '#451a03', 2);
      g.rect(19, 32, 10, 6, '#b45309');
    });

    // 5. 茶室囲炉裏・茶道具（仏壇に見えないよう明るい緋毛氈＋桧炉縁＋白灰に刷新）
    registerCanvasAsset('furn_tea_set', 48, 48, (g) => {
      g.shadow(6, 37, 36, 4);
      // 下敷きの緋毛氈（赤い茶席敷物）
      g.box(6, 11, 36, 27, INK, '#b91c1c');
      g.rect(7, 12, 34, 25, '#dc2626');
      // 左〜中央：明るい桧枠の炉・灰・鉄瓶
      g.box(9, 14, 21, 21, INK, '#e6be8a');
      g.rect(10, 15, 19, 19, '#f3d5a5');
      g.rect(12, 17, 15, 15, '#94a3b8');
      g.rect(13, 18, 13, 13, '#e2e8f0'); // 白灰
      g.px(17, 27, '#f97316'); // 炭火アクセント
      // 小さな茶釜
      g.box(15, 19, 9, 8, INK, '#475569');
      g.rect(16, 20, 7, 4, '#64748b');
      g.rect(18, 18, 3, 2, '#facc15'); // 金蓋つまみ
      // 右：抹茶碗と和菓子小盆
      g.box(32, 15, 8, 20, WOOD_DK, '#d49a6a');
      g.box(33, 17, 6, 6, INK, '#16a34a');
      g.rect(34, 18, 4, 3, '#86efac');
      g.box(34, 26, 4, 4, '#9c5d33', '#fce7f3'); // 和菓子
    });

    // 茶室中央配置専用：囲炉裏・茶道具＋座布団2枚（周囲に他の床家具を置かない主役配置）
    registerCanvasAsset('furn_tea_set_center', 64, 52, (g) => {
      // 左の藍座布団
      g.shadow(2, 34, 9, 3);
      g.box(1, 18, 10, 16, INK, '#1e3a8a');
      g.rect(2, 19, 8, 13, '#2563eb');
      g.rect(4, 22, 4, 7, '#60a5fa');
      // 右の藍座布団
      g.shadow(53, 34, 9, 3);
      g.box(53, 18, 10, 16, INK, '#1e3a8a');
      g.rect(54, 19, 8, 13, '#2563eb');
      g.rect(56, 22, 4, 7, '#60a5fa');
      // 中央：緋毛氈
      g.shadow(12, 43, 40, 4);
      g.box(12, 9, 40, 34, INK, '#b91c1c');
      g.rect(13, 10, 38, 32, '#dc2626');
      g.hline(14, 11, 36, '#ef4444');
      // 明るい桧炉縁＋白灰の囲炉裏
      g.box(15, 14, 24, 24, INK, '#d49a6a');
      g.rect(16, 15, 22, 22, '#f3d5a5');
      g.rect(19, 18, 16, 16, '#94a3b8');
      g.rect(20, 19, 14, 14, '#e2e8f0');
      g.rect(24, 29, 5, 2, '#f97316');
      g.px(26, 29, '#fef08a');
      // 鉄釜＋金蓋つまみ＋竹柄杓
      g.box(22, 20, 10, 9, INK, '#334155');
      g.rect(23, 21, 8, 5, '#475569');
      g.hline(24, 22, 4, '#94a3b8');
      g.rect(25, 19, 4, 2, '#facc15');
      g.hline(31, 22, 6, '#d97706');
      g.rect(35, 21, 3, 3, '#fde68a');
      // 右：木製茶盆＋抹茶碗・棗・和菓子
      g.box(41, 14, 9, 24, WOOD_DK, '#d49a6a');
      g.box(42, 16, 7, 7, INK, '#15803d');
      g.rect(43, 17, 5, 4, '#4ade80');
      g.px(44, 18, '#dcfce7');
      g.box(43, 24, 5, 5, INK, '#7f1d1d');
      g.px(45, 25, '#facc15');
      g.box(42, 31, 7, 5, '#4d7c0f', '#f8fafc');
      g.rect(44, 32, 3, 3, '#f472b6');
    });

    // 6. 飾り棚（違い棚）上の控えめな小盆栽＆青磁花瓶
    registerCanvasAsset('furn_bonsai', 48, 48, (g) => {
      g.shadow(8, 37, 32, 4);
      g.box(8, 22, 32, 16, INK, '#4a2518');
      g.rect(9, 23, 30, 4, '#6d3924');
      g.hline(9, 23, 30, '#9c5d33');
      g.rect(10, 28, 28, 8, '#2d150c');
      g.rect(10, 28, 2, 9, '#6d3924');
      g.rect(23, 28, 2, 9, '#6d3924');
      g.rect(36, 28, 2, 9, '#6d3924');
      g.rect(25, 31, 11, 2, '#78350f');
      // 左上：控えめな小盆栽
      g.box(12, 17, 10, 6, INK, '#334155');
      g.rect(13, 18, 8, 2, '#64748b');
      g.rect(16, 12, 2, 6, '#5c371e');
      g.box(10, 8, 8, 6, INK, '#15803d');
      g.rect(11, 9, 6, 3, '#22c55e');
      g.px(12, 9, '#4ade80');
      g.box(17, 10, 6, 4, INK, '#166534');
      g.rect(18, 11, 4, 2, '#22c55e');
      // 右上：青磁花瓶と梅小枝
      g.box(29, 14, 6, 9, INK, '#2dd4bf');
      g.rect(30, 15, 3, 6, '#99f6e4');
      g.px(32, 11, '#5c371e');
      g.px(31, 10, '#fbcfe8');
      g.px(34, 11, '#ffffff');
    });

    registerCanvasAsset('furn_bonsai_south', 48, 48, (g) => {
      g.shadow(8, 37, 32, 4);
      g.box(8, 20, 32, 18, INK, '#4a2518');
      g.rect(9, 21, 30, 9, '#6d3924');
      g.rect(12, 18, 10, 6, INK, '#334155');
      g.box(11, 10, 8, 6, INK, '#15803d');
      g.rect(12, 11, 5, 3, '#22c55e');
      g.box(28, 16, 6, 8, INK, '#2dd4bf');
      g.px(31, 13, '#fbcfe8');
      g.rect(9, 30, 30, 7, '#2d150c');
    });

    registerCanvasAsset('furn_bonsai_west', 48, 48, (g) => {
      g.shadow(4, 38, 18, 3);
      g.box(4, 16, 17, 22, INK, '#4a2518');
      g.rect(5, 17, 15, 13, '#6d3924');
      g.hline(5, 17, 15, '#9c5d33');
      g.vline(5, 17, 13, '#854d27');
      g.hline(5, 30, 15, INK);
      g.rect(5, 31, 15, 6, '#3b1d12');
      g.rect(7, 32, 11, 4, '#231009');
      g.box(7, 18, 9, 6, INK, '#334155');
      g.rect(8, 19, 7, 2, '#64748b');
      g.rect(10, 14, 2, 5, '#5c371e');
      g.box(6, 11, 8, 5, INK, '#15803d');
      g.rect(7, 12, 6, 2, '#22c55e');
      g.px(8, 12, '#4ade80');
      g.box(11, 13, 6, 4, INK, '#166534');
      g.rect(12, 14, 4, 2, '#22c55e');
      g.box(11, 24, 6, 6, INK, '#2dd4bf');
      g.rect(12, 25, 3, 4, '#99f6e4');
      g.px(14, 22, '#5c371e');
      g.px(13, 21, '#fbcfe8');
      g.px(15, 22, '#ffffff');
    });
    registerMirroredX('furn_bonsai_east', 'furn_bonsai_west');

    // 7. カフェ風丸テーブル＆椅子2脚（2.5D前脚＋側面厚）
    registerCanvasAsset('furn_cafe_table', 48, 48, (g) => {
      g.shadow(5, 31, 9, 3); g.shadow(34, 31, 9, 3);
      g.rect(6, 29, 2, 4, WOOD_DK); g.rect(11, 29, 2, 4, WOOD_DK);
      g.rect(35, 29, 2, 4, WOOD_DK); g.rect(40, 29, 2, 4, WOOD_DK);
      g.roundBox(5, 17, 9, 12, WOOD_MD, WOOD_DK, 2);
      g.roundBox(34, 17, 9, 12, WOOD_MD, WOOD_DK, 2);
      g.shadow(11, 37, 26, 4);
      g.rect(14, 33, 3, 6, WOOD_DK); g.rect(31, 33, 3, 6, WOOD_DK);
      g.roundBox(11, 10, 26, 24, WOOD_HI, WOOD_DK, 2);
      g.rect(14, 13, 20, 17, WOOD_LT);
      g.rect(13, 30, 22, 3, WOOD_MD);
      // コーヒーカップ2客＋小皿
      g.roundBox(16, 15, 6, 6, '#ffffff', '#64748b');
      g.rect(18, 17, 2, 2, '#78350f');
      g.roundBox(26, 22, 6, 6, '#ffffff', '#64748b');
      g.rect(28, 24, 2, 2, '#78350f');
      g.roundBox(22, 14, 5, 5, '#fde047', '#b45309');
    });

    // 8. ローズアーチ（イングリッシュガーデン用）
    registerCanvasAsset('furn_rose_arch', 48, 48, (g) => {
      g.shadow(7, 38, 34, 4);
      g.roundBox(9, 16, 6, 24, '#f8fafc', '#64748b', 1);
      g.roundBox(33, 16, 6, 24, '#f8fafc', '#64748b', 1);
      g.roundBox(8, 6, 32, 12, '#ffffff', '#64748b', 2);
      g.rect(13, 12, 22, 6, '#86efac');
      // 緑のツル＆赤・ピンクのバラ花
      g.roundBox(8, 10, 10, 15, '#15803d', '#14532d', 1);
      g.roundBox(30, 10, 10, 15, '#15803d', '#14532d', 1);
      g.roundBox(16, 5, 16, 8, '#16a34a', '#14532d', 1);
      [[11, 13, '#e11d48'], [20, 7, '#f43f5e'], [27, 8, '#fb7185'], [34, 14, '#e11d48'], [10, 21, '#fb7185'], [35, 22, '#f43f5e']].forEach(([rx, ry, rc]) => {
        g.rect(rx, ry, 3, 3, rc);
        g.px(rx + 1, ry + 1, '#ffe4e6');
      });
    });

    // 9. 白い石造りバードバス
    registerCanvasAsset('furn_birdbath', 48, 48, (g) => {
      g.shadow(13, 38, 22, 4);
      g.roundBox(16, 33, 16, 7, '#e2e8f0', '#64748b', 1); // 台座
      g.box(20, 20, 8, 14, '#f1f5f9', '#64748b', 1); // 石柱
      g.roundBox(10, 10, 28, 13, '#f8fafc', '#64748b', 2); // 水盤
      g.roundBox(13, 12, 22, 8, '#38bdf8', '#0284c7', 1);
      g.rect(16, 14, 9, 2, '#bae6fd');
      // 小鳥アクセント
      g.rect(31, 8, 4, 3, '#f59e0b');
      g.px(35, 9, '#ef4444');
    });

    // 10. 日本庭園の飛び石＆苔小岩
    registerCanvasAsset('furn_stepping_stone', 48, 48, (g) => {
      g.roundBox(6, 26, 14, 11, '#cbd5e1', '#475569', 2);
      g.rect(8, 28, 9, 6, '#e2e8f0');
      g.roundBox(18, 17, 13, 10, '#cbd5e1', '#475569', 2);
      g.rect(20, 19, 8, 5, '#e2e8f0');
      g.roundBox(28, 7, 14, 10, '#cbd5e1', '#475569', 2);
      // 苔＆小岩・低木
      g.roundBox(6, 9, 11, 9, '#64748b', '#334155', 2);
      g.rect(7, 9, 7, 4, '#22c55e');
      g.roundBox(31, 28, 11, 10, '#15803d', '#14532d', 2);
      g.rect(33, 30, 6, 4, '#4ade80');
    });

    // === Furniture v2 拡張（対面アイランド・向き別4方向差分・浴室・和家具） ===
    // 1. 対面アイランドキッチン + バースツール2脚 (96x48)
    registerCanvasAsset('furn_island_kitchen', 96, 48, (g) => {
      g.shadow(6, 30, 84, 5);
      [25, 61].forEach((sx) => {
        g.shadow(sx, 40, 10, 3);
        g.roundBox(sx, 33, 10, 9, WOOD_LT, WOOD_DK, 2);
        g.rect(sx + 2, 35, 6, 4, WOOD_HI);
      });
      g.roundBox(5, 8, 86, 25, '#f8fafc', SLATE_LN, 2);
      g.rect(7, 25, 82, 6, WOOD_MD);
      for (let x = 14; x < 84; x += 8) g.vline(x, 25, 6, WOOD_DK);
      g.hline(7, 24, 82, '#e2e8f0');
      g.box(11, 11, 21, 11, '#7dd3fc', '#64748b', 2);
      g.rect(14, 14, 7, 3, '#bae6fd');
      g.rect(20, 9, 3, 4, '#334155');
      g.rect(20, 12, 3, 2, '#cbd5e1');
      g.roundBox(39, 13, 16, 8, '#fde68a', '#d97706');
      g.rect(42, 15, 5, 3, '#f97316');
      g.box(62, 11, 23, 11, '#334155', INK, 2);
      g.roundBox(65, 13, 7, 7, '#ef4444', '#991b1b');
      g.roundBox(75, 13, 7, 7, '#64748b', '#1e293b');
    });

    // 2. 南背もたれ・北向きソファ (96x48: 広いLDKのTV対面中央配置用)
    registerCanvasAsset('furn_sofa_south', 96, 48, (g) => {
      g.shadow(11, 40, 74, 4);
      g.roundBox(11, 12, 74, 29, '#e11d48', '#881337', 2);
      g.roundBox(21, 14, 26, 15, '#f43f5e', '#9f1239');
      g.roundBox(49, 14, 26, 15, '#f43f5e', '#9f1239');
      g.roundBox(13, 14, 7, 17, '#be123c', '#881337');
      g.roundBox(76, 14, 7, 17, '#be123c', '#881337');
      g.rect(13, 30, 70, 9, '#fb7185');
      g.hline(14, 36, 68, '#fda4af');
      g.roundBox(64, 22, 7, 6, '#fef3c7', '#d97706');
    });

    // 3. リビング織りラグ (96x48)
    registerCanvasAsset('furn_living_rug', 96, 48, (g) => {
      g.roundBox(5, 4, 86, 40, '#fef3c7', '#d97706', 2);
      g.rect(8, 7, 80, 34, '#fef9c3');
      g.box(12, 10, 72, 28, '#fde68a', '#f59e0b', 1);
      for (let x = 16; x < 80; x += 8) {
        g.hline(x, 15, 4, '#fcd34d');
        g.hline(x + 2, 31, 4, '#fcd34d');
      }
      for (let y = 7; y < 41; y += 4) {
        g.hline(3, y, 2, '#f59e0b');
        g.hline(91, y, 2, '#f59e0b');
      }
    });

    // 4. PCデスク＆チェア 方向別 (west / east / south・2.5D机側面高さ付)
    registerCanvasAsset('furn_desk_west', 48, 48, (g) => {
      g.shadow(1, 39, 22, 3);
      g.rect(3, 35, 3, 6, WOOD_DK); g.rect(15, 35, 3, 6, WOOD_DK);
      g.roundBox(1, 6, 19, 31, WOOD_LT, WOOD_DK, 2);
      g.rect(14, 8, 4, 22, WOOD_MD);
      g.rect(3, 30, 15, 5, WOOD_MD); // 手前側面幕板
      g.hline(3, 30, 15, WOOD_DK);
      g.box(3, 12, 9, 16, '#38bdf8', INK, 2);
      g.rect(5, 14, 3, 6, '#bae6fd');
      g.rect(13, 14, 3, 11, '#e2e8f0');
      g.rect(13, 26, 3, 3, '#94a3b8');
      g.rect(6, 8, 4, 3, '#d97706');
      g.shadow(22, 32, 11, 3);
      g.rect(24, 31, 2, 3, INK); g.rect(29, 31, 2, 3, INK);
      g.roundBox(22, 16, 11, 15, '#475569', INK, 2);
      g.rect(24, 18, 6, 10, '#64748b');
    });
    registerMirroredX('furn_desk_east', 'furn_desk_west');
    registerCanvasAsset('furn_desk_south', 48, 48, (g) => {
      g.shadow(7, 41, 34, 3);
      g.roundBox(17, 11, 14, 11, '#475569', INK, 2);
      g.rect(19, 13, 10, 6, '#64748b');
      g.roundBox(7, 23, 34, 19, WOOD_LT, WOOD_DK, 2);
      g.rect(9, 25, 30, 4, WOOD_MD);
      g.box(15, 31, 18, 8, '#38bdf8', INK, 2);
      g.rect(17, 26, 12, 3, '#e2e8f0');
    });

    // 5. ゲーミングデスク＆チェア 方向別 (west / east / south)
    registerCanvasAsset('furn_gaming_desk_west', 48, 48, (g) => {
      g.shadow(1, 39, 22, 3);
      g.roundBox(1, 6, 19, 36, '#1e293b', '#020617', 2);
      g.vline(18, 8, 32, '#38bdf8');
      g.box(2, 9, 10, 14, '#06b6d4', '#020617', 2);
      g.box(2, 25, 10, 14, '#22c55e', '#020617', 2);
      g.rect(13, 14, 3, 14, '#a855f7');
      g.rect(13, 31, 3, 4, '#f43f5e');
      g.roundBox(21, 17, 13, 14, '#0f172a', '#020617', 2);
      g.rect(22, 19, 8, 10, '#dc2626');
    });
    registerMirroredX('furn_gaming_desk_east', 'furn_gaming_desk_west');
    registerCanvasAsset('furn_gaming_desk_south', 48, 48, (g) => {
      g.shadow(6, 41, 36, 3);
      g.roundBox(17, 9, 14, 12, '#0f172a', '#020617', 2);
      g.rect(19, 12, 10, 7, '#dc2626');
      g.roundBox(6, 22, 36, 20, '#1e293b', '#020617', 2);
      g.hline(8, 24, 32, '#38bdf8');
      g.box(9, 31, 14, 9, '#06b6d4', '#020617', 2);
      g.box(25, 31, 14, 9, '#22c55e', '#020617', 2);
      g.rect(14, 26, 14, 3, '#a855f7');
    });

    // 6. 文豪書斎デスク 方向別 (west / east / south)
    registerCanvasAsset('furn_book_desk_west', 48, 48, (g) => {
      g.shadow(1, 39, 22, 3);
      g.roundBox(1, 6, 20, 36, '#7c2d12', '#451a03', 2);
      g.rect(3, 8, 15, 32, '#9a3412');
      g.roundBox(2, 9, 6, 8, '#15803d', '#052e16', 1);
      g.box(5, 19, 11, 12, '#fefce8', '#64748b', 1);
      g.roundBox(7, 34, 5, 5, '#1e293b', '#020617');
      g.roundBox(22, 17, 11, 14, '#78350f', '#451a03', 2);
      g.rect(24, 19, 6, 10, '#b45309');
    });
    registerMirroredX('furn_book_desk_east', 'furn_book_desk_west');
    registerCanvasAsset('furn_book_desk_south', 48, 48, (g) => {
      g.shadow(6, 41, 36, 3);
      g.roundBox(17, 10, 14, 11, '#78350f', '#451a03', 2);
      g.rect(19, 12, 10, 6, '#b45309');
      g.roundBox(6, 22, 36, 20, '#7c2d12', '#451a03', 2);
      g.rect(8, 24, 32, 15, '#9a3412');
      g.roundBox(9, 32, 8, 6, '#15803d', '#052e16', 1);
      g.box(19, 25, 12, 11, '#fefce8', '#64748b', 1);
    });

    // 7. 子ども用ベッド 方向別 (west / east / south)
    registerCanvasAsset('furn_kids_bed_west', 48, 48, (g) => {
      g.shadow(1, 36, 35, 3);
      g.roundBox(1, 11, 35, 24, '#93c5fd', '#2563eb', 2);
      g.rect(3, 13, 4, 20, '#60a5fa');
      g.roundBox(7, 15, 7, 16, '#e0f2fe', '#38bdf8', 1);
      g.roundBox(14, 13, 20, 20, '#fef08a', '#ca8a04', 2);
      g.rect(14, 13, 3, 20, '#ffffff');
      g.rect(22, 21, 3, 3, '#facc15');
      g.px(20, 17, '#f97316'); g.px(28, 27, '#ef4444');
    });
    registerMirroredX('furn_kids_bed_east', 'furn_kids_bed_west');
    registerCanvasAsset('furn_kids_bed_south', 48, 48, (g) => {
      g.shadow(11, 41, 26, 3);
      g.roundBox(11, 7, 26, 35, '#93c5fd', '#2563eb', 2);
      g.rect(13, 36, 22, 4, '#60a5fa');
      g.roundBox(15, 29, 18, 7, '#e0f2fe', '#38bdf8', 1);
      g.roundBox(13, 9, 22, 20, '#fef08a', '#ca8a04', 2);
      g.rect(13, 26, 22, 3, '#ffffff');
      g.rect(22, 16, 3, 3, '#facc15');
    });

    // 8. 浴室壁面シャワー＆鏡・水栓 (48x22) ＋ 風呂椅子＆洗面器 (48x48)
    registerCanvasAsset('wall_shower', 48, 22, (g) => {
      g.box(7, 2, 13, 17, '#334155', '#bae6fd');
      g.rect(8, 3, 11, 15, '#e0f2fe');
      g.hline(9, 4, 7, '#ffffff');
      g.hline(9, 5, 5, '#ffffff');
      g.vline(9, 6, 8, '#ffffff');
      g.rect(8, 16, 11, 2, '#64748b');
      g.box(23, 2, 15, 17, '#334155', '#64748b');
      g.rect(24, 3, 13, 15, '#94a3b8');
      g.box(29, 3, 3, 12, '#1e293b', '#e2e8f0');
      g.vline(26, 6, 9, '#1e293b');
      g.px(27, 14, '#1e293b');
      g.box(24, 2, 7, 4, '#1e293b', '#f8fafc');
      g.px(24, 6, '#38bdf8');
      g.px(26, 6, '#7dd3fc');
      g.box(22, 14, 17, 5, '#1e293b', '#f8fafc');
      g.hline(23, 15, 15, '#cbd5e1');
      g.rect(24, 16, 3, 2, '#0284c7');
      g.rect(34, 16, 3, 2, '#dc2626');
      g.box(21, 19, 18, 2, '#1e293b', '#e2e8f0');
    });

    registerCanvasAsset('furn_bath_stool', 48, 48, (g) => {
      g.shadow(11, 29, 25, 4);
      g.box(11, 20, 14, 11, INK, '#d49a6a');
      g.rect(12, 21, 12, 4, '#f3d5a5');
      g.hline(13, 22, 10, '#fef3c7');
      g.rect(15, 27, 6, 4, '#1e293b');
      g.rect(12, 26, 2, 4, '#9c5d33');
      g.rect(22, 26, 2, 4, '#9c5d33');
      g.box(26, 22, 10, 8, INK, '#fde047');
      g.rect(27, 23, 8, 5, '#fef08a');
      g.rect(28, 24, 6, 3, '#bae6fd');
      g.px(29, 24, '#ffffff');
    });

    // 9. 民芸和箪笥 4方向 (north / south / west / east: 黒鉄の隅金具・丸金具錠前)
    const WATANSU_DK = '#5c2414';
    const WATANSU_MD = '#8a391e';
    const WATANSU_LT = '#b55633';
    const IRON = '#0f172a';
    const IRON_HI = '#475569';

    registerCanvasAsset('furn_watansu', 48, 48, (g) => {
      g.shadow(6, 35, 36, 4);
      g.box(6, 11, 36, 25, INK, WATANSU_MD);
      g.rect(7, 12, 34, 6, WATANSU_LT);
      g.hline(7, 12, 34, '#d9835c');
      g.hline(7, 17, 34, WATANSU_DK);
      g.box(28, 13, 9, 4, WATANSU_DK, '#9c5d33');
      g.box(30, 13, 3, 3, INK, '#f8fafc');
      g.px(31, 14, '#4ade80');
      g.rect(7, 18, 34, 17, WATANSU_MD);
      g.box(8, 18, 22, 5, WATANSU_DK, WATANSU_LT);
      g.box(8, 24, 22, 5, WATANSU_DK, WATANSU_LT);
      g.box(8, 30, 22, 5, WATANSU_DK, WATANSU_LT);
      g.box(31, 18, 9, 5, WATANSU_DK, WATANSU_LT);
      g.box(31, 24, 9, 11, WATANSU_DK, WATANSU_LT);
      g.rect(7, 18, 4, 2, IRON); g.rect(7, 18, 2, 4, IRON);
      g.rect(37, 18, 4, 2, IRON); g.rect(39, 18, 2, 4, IRON);
      g.rect(7, 33, 4, 2, IRON); g.rect(7, 31, 2, 4, IRON);
      g.rect(37, 33, 4, 2, IRON); g.rect(39, 31, 2, 4, IRON);
      g.rect(11, 20, 4, 2, IRON); g.rect(23, 20, 4, 2, IRON);
      g.px(12, 20, IRON_HI); g.px(24, 20, IRON_HI);
      g.rect(11, 26, 4, 2, IRON); g.rect(23, 26, 4, 2, IRON);
      g.px(12, 26, IRON_HI); g.px(24, 26, IRON_HI);
      g.rect(11, 32, 4, 2, IRON); g.rect(23, 32, 4, 2, IRON);
      g.px(12, 32, IRON_HI); g.px(24, 32, IRON_HI);
      g.rect(34, 20, 3, 2, IRON);
      g.rect(33, 27, 6, 5, IRON);
      g.rect(34, 28, 4, 3, '#1e293b');
      g.px(35, 29, '#fbbf24');
      g.px(36, 29, IRON_HI);
    });

    registerCanvasAsset('furn_watansu_south', 48, 48, (g) => {
      g.shadow(6, 38, 36, 4);
      g.box(6, 12, 36, 28, INK, WATANSU_MD);
      g.rect(7, 13, 34, 17, WATANSU_LT);
      g.hline(7, 13, 34, '#d9835c');
      g.rect(7, 13, 4, 2, IRON); g.rect(7, 13, 2, 4, IRON);
      g.rect(37, 13, 4, 2, IRON); g.rect(39, 13, 2, 4, IRON);
      g.rect(7, 28, 4, 2, IRON); g.rect(7, 26, 2, 4, IRON);
      g.rect(37, 28, 4, 2, IRON); g.rect(39, 26, 2, 4, IRON);
      g.box(12, 17, 10, 7, INK, '#15803d');
      g.hline(14, 19, 6, '#4ade80');
      g.box(27, 17, 9, 8, WATANSU_DK, '#9c5d33');
      g.box(30, 19, 3, 3, INK, '#f8fafc');
      g.rect(7, 30, 34, 9, WATANSU_DK);
      g.rect(12, 33, 7, 3, IRON); g.rect(29, 33, 7, 3, IRON);
      g.px(32, 34, '#fbbf24');
    });

    registerCanvasAsset('furn_watansu_west', 48, 48, (g) => {
      g.shadow(4, 38, 19, 3);
      g.box(4, 14, 18, 24, INK, WATANSU_MD);
      g.rect(5, 15, 16, 15, WATANSU_LT);
      g.hline(5, 15, 16, '#d9835c');
      g.vline(5, 15, 15, '#d9835c');
      g.rect(5, 15, 3, 2, IRON); g.rect(5, 15, 2, 3, IRON);
      g.rect(18, 15, 3, 2, IRON); g.rect(19, 15, 2, 3, IRON);
      g.rect(5, 28, 3, 2, IRON); g.rect(5, 27, 2, 3, IRON);
      g.rect(18, 28, 3, 2, IRON); g.rect(19, 27, 2, 3, IRON);
      g.box(8, 17, 7, 5, INK, '#15803d');
      g.hline(9, 19, 5, '#4ade80');
      g.box(8, 23, 8, 5, WATANSU_DK, '#9c5d33');
      g.box(11, 24, 3, 3, INK, '#f8fafc');
      g.px(12, 25, '#4ade80');
      g.rect(20, 17, 2, 11, WATANSU_DK);
      g.rect(21, 18, 2, 3, IRON); g.px(21, 19, IRON_HI);
      g.rect(21, 24, 2, 3, IRON); g.px(21, 25, IRON_HI);
      g.hline(5, 30, 16, INK);
      g.rect(5, 31, 16, 6, WATANSU_DK);
      g.rect(7, 32, 12, 4, '#471b0e');
      g.rect(10, 33, 6, 2, IRON);
      g.hline(11, 33, 4, IRON_HI);
      g.rect(5, 35, 3, 2, IRON);
      g.rect(18, 35, 3, 2, IRON);
    });
    registerMirroredX('furn_watansu_east', 'furn_watansu_west');

    // 10. お布団 方向別 (west / east / south) & 部屋中央テーブル回転版 (chabudai_lr / dining_lr / cafe_table_tb / kotatsu_v / tea_set_center_v)
    registerCanvasAsset('furn_futon_west', 48, 48, (g) => {
      g.shadow(7, 36, 33, 4);
      g.roundBox(7, 11, 33, 26, '#f8fafc', '#64748b', 2);
      g.roundBox(10, 15, 6, 18, '#e2e8f0', '#94a3b8', 2);
      g.rect(18, 13, 20, 22, '#f43f5e');
      g.rect(18, 13, 3, 22, '#fda4af');
      g.rect(32, 13, 6, 22, '#e11d48');
    });
    registerMirroredX('furn_futon_east', 'furn_futon_west');
    registerCanvasAsset('furn_futon_south', 48, 48, (g) => {
      g.shadow(11, 39, 26, 4);
      g.roundBox(11, 7, 26, 33, '#f8fafc', '#64748b', 2);
      g.roundBox(15, 31, 18, 6, '#e2e8f0', '#94a3b8', 2);
      g.rect(13, 9, 22, 20, '#f43f5e');
      g.rect(13, 26, 22, 3, '#fda4af');
      g.rect(13, 9, 22, 6, '#e11d48');
    });

    registerCanvasAsset('furn_chabudai_lr', 48, 48, (g) => {
      g.roundBox(5, 16, 9, 14, '#15803d', '#14532d', 2);
      g.hline(7, 28, 5, '#0f5132');
      g.roundBox(34, 16, 9, 14, '#15803d', '#14532d', 2);
      g.hline(36, 28, 5, '#0f5132');
      g.shadow(14, 37, 20, 4);
      g.rect(16, 35, 3, 5, WOOD_DK); g.rect(29, 35, 3, 5, WOOD_DK);
      g.roundBox(14, 9, 20, 27, WOOD_LT, WOOD_DK, 2);
      g.rect(16, 11, 16, 20, WOOD_HI);
      g.rect(16, 31, 16, 3, WOOD_MD);
      // 急須＆湯呑み2つ
      g.roundBox(20, 15, 5, 5, '#f8fafc', '#94a3b8');
      g.roundBox(18, 24, 4, 4, '#16a34a', '#14532d');
      g.roundBox(25, 23, 4, 4, '#16a34a', '#14532d');
    });

    registerCanvasAsset('furn_dining_lr', 48, 48, (g) => {
      g.shadow(6, 31, 7, 3); g.shadow(35, 31, 7, 3);
      g.rect(7, 29, 2, 4, WOOD_DK); g.rect(10, 29, 2, 4, WOOD_DK);
      g.rect(36, 29, 2, 4, WOOD_DK); g.rect(39, 29, 2, 4, WOOD_DK);
      g.roundBox(6, 16, 7, 14, WOOD_MD, WOOD_DK, 2);
      g.roundBox(35, 16, 7, 14, WOOD_MD, WOOD_DK, 2);
      g.shadow(13, 39, 22, 4);
      g.rect(15, 36, 3, 6, WOOD_DK); g.rect(30, 36, 3, 6, WOOD_DK);
      g.roundBox(13, 7, 22, 31, WOOD_LT, WOOD_DK, 2);
      g.rect(15, 9, 18, 24, WOOD_HI);
      g.rect(15, 33, 18, 3, WOOD_MD);
      // お皿2枚＋赤いティーポット
      g.roundBox(16, 12, 7, 7, '#ffffff', '#cbd5e1');
      g.roundBox(25, 25, 7, 7, '#ffffff', '#cbd5e1');
      g.roundBox(21, 19, 5, 5, '#ef4444', '#991b1b');
      g.rect(22, 20, 2, 2, '#fecaca');
    });

    registerCanvasAsset('furn_cafe_table_tb', 48, 48, (g) => {
      g.roundBox(18, 4, 12, 8, WOOD_MD, WOOD_DK, 2);
      g.shadow(18, 42, 12, 3);
      g.rect(19, 40, 3, 4, WOOD_DK); g.rect(26, 40, 3, 4, WOOD_DK);
      g.roundBox(18, 34, 12, 8, WOOD_MD, WOOD_DK, 2);
      g.shadow(12, 35, 24, 4);
      g.rect(14, 32, 3, 6, WOOD_DK); g.rect(31, 32, 3, 6, WOOD_DK);
      g.roundBox(12, 10, 24, 24, WOOD_HI, WOOD_DK, 2);
      g.rect(15, 13, 18, 17, WOOD_LT);
      g.rect(14, 30, 20, 3, WOOD_MD);
      // コーヒーカップ2客＋小皿
      g.roundBox(18, 14, 6, 6, '#ffffff', '#64748b');
      g.rect(20, 16, 2, 2, '#78350f');
      g.roundBox(24, 23, 6, 6, '#ffffff', '#64748b');
      g.rect(26, 25, 2, 2, '#78350f');
      g.roundBox(16, 21, 5, 5, '#fde047', '#b45309');
    });

    registerCanvasAsset('furn_kotatsu_v', 48, 48, (g) => {
      g.shadow(10, 40, 28, 4);
      g.roundBox(10, 7, 28, 34, '#dc2626', '#7f1d1d', 2);
      g.box(12, 9, 24, 30, '#ef4444', '#b91c1c');
      g.roundBox(15, 9, 18, 24, WOOD_LT, WOOD_DK, 2);
      g.rect(17, 11, 14, 20, WOOD_HI);
      // お盆＋みかん盛り
      g.roundBox(19, 16, 10, 9, '#78350f', WOOD_DK);
      g.rect(21, 18, 3, 3, '#f97316');
      g.rect(24, 19, 3, 3, '#fb923c');
      g.rect(22, 16, 3, 3, '#f97316');
      g.px(23, 16, '#22c55e');
    });

    registerCanvasAsset('furn_tea_set_center_v', 52, 64, (g) => {
      // 上の藍座布団
      g.shadow(18, 11, 16, 3);
      g.box(18, 1, 16, 10, INK, '#1e3a8a');
      g.rect(19, 2, 14, 8, '#2563eb');
      g.rect(22, 4, 8, 4, '#60a5fa');
      // 下の藍座布団
      g.shadow(18, 61, 16, 3);
      g.box(18, 52, 16, 10, INK, '#1e3a8a');
      g.rect(19, 53, 14, 8, '#2563eb');
      g.rect(22, 55, 8, 4, '#60a5fa');
      // 中央：緋毛氈
      g.shadow(9, 51, 34, 4);
      g.box(9, 12, 34, 39, INK, '#b91c1c');
      g.rect(10, 13, 32, 37, '#dc2626');
      g.hline(11, 14, 30, '#ef4444');
      // 明るい桧炉縁＋白灰の囲炉裏
      g.box(14, 15, 24, 24, INK, '#d49a6a');
      g.rect(15, 16, 22, 22, '#f3d5a5');
      g.rect(18, 19, 16, 16, '#94a3b8');
      g.rect(19, 20, 14, 14, '#e2e8f0');
      g.rect(23, 30, 5, 2, '#f97316');
      g.px(25, 30, '#fef08a');
      // 鉄釜＋金蓋つまみ＋竹柄杓
      g.box(21, 21, 10, 9, INK, '#334155');
      g.rect(22, 22, 8, 5, '#475569');
      g.hline(23, 23, 4, '#94a3b8');
      g.rect(24, 20, 4, 2, '#facc15');
      g.hline(30, 23, 6, '#d97706');
      g.rect(34, 22, 3, 3, '#fde68a');
      // 下：木製茶盆＋抹茶碗・棗・和菓子
      g.box(14, 40, 24, 9, WOOD_DK, '#d49a6a');
      g.box(16, 41, 7, 7, INK, '#15803d');
      g.rect(17, 42, 5, 4, '#4ade80');
      g.px(18, 43, '#dcfce7');
      g.box(24, 42, 5, 5, INK, '#7f1d1d');
      g.px(26, 43, '#facc15');
      g.box(30, 41, 7, 6, '#4d7c0f', '#f8fafc');
      g.rect(32, 43, 3, 3, '#f472b6');
    });

    // ============================================================
    // A-3 DX限定 新家具＆壁装飾 13種（全23スプライト）
    // ============================================================
    // 1. 配信スタジオデスク 4方向
    registerCanvasAsset('furn_stream_desk', 48, 48, (g) => {
      g.shadow(5, 25, 38, 3);
      g.roundBox(5, 4, 38, 22, '#1e293b', '#020617', 2);
      g.hline(7, 6, 34, '#38bdf8');
      // リングライト
      g.box(19, 1, 10, 10, '#f8fafc', '#475569', 2);
      g.rect(22, 4, 4, 4, '#38bdf8');
      // デュアルモニター & ミキサー
      g.box(7, 8, 13, 10, '#38bdf8', '#020617', 2);
      g.rect(9, 10, 9, 4, '#bae6fd');
      g.box(28, 8, 13, 10, '#a855f7', '#020617', 2);
      g.rect(30, 10, 9, 4, '#f0abfc');
      g.roundBox(15, 19, 18, 5, '#334155', '#020617');
      g.px(18, 21, '#22c55e'); g.px(22, 21, '#ef4444'); g.px(26, 21, '#38bdf8');
      // アームマイク
      g.hline(12, 16, 7, '#64748b');
      g.roundBox(17, 13, 5, 5, '#0f172a', '#94a3b8');
      // 配信チェア
      g.roundBox(17, 27, 14, 15, '#0f172a', '#020617', 2);
      g.rect(19, 29, 10, 10, '#06b6d4');
    });
    registerCanvasAsset('furn_stream_desk_west', 48, 48, (g) => {
      g.shadow(2, 38, 22, 3);
      g.roundBox(2, 5, 20, 38, '#1e293b', '#020617', 2);
      g.vline(20, 7, 34, '#38bdf8');
      g.box(3, 8, 10, 13, '#38bdf8', '#020617', 2);
      g.box(3, 27, 10, 13, '#a855f7', '#020617', 2);
      g.box(1, 19, 8, 10, '#f8fafc', '#475569', 2);
      g.rect(14, 16, 5, 16, '#334155');
      g.px(16, 20, '#22c55e'); g.px(16, 24, '#ef4444');
      g.roundBox(24, 17, 14, 14, '#0f172a', '#020617', 2);
      g.rect(25, 19, 10, 10, '#06b6d4');
    });
    registerMirroredX('furn_stream_desk_east', 'furn_stream_desk_west');
    registerCanvasAsset('furn_stream_desk_south', 48, 48, (g) => {
      g.shadow(5, 42, 38, 3);
      g.roundBox(17, 7, 14, 14, '#0f172a', '#020617', 2);
      g.rect(19, 10, 10, 8, '#06b6d4');
      g.roundBox(5, 22, 38, 22, '#1e293b', '#020617', 2);
      g.hline(7, 24, 34, '#38bdf8');
      g.box(7, 30, 13, 10, '#38bdf8', '#020617', 2);
      g.box(28, 30, 13, 10, '#a855f7', '#020617', 2);
      g.roundBox(15, 26, 18, 5, '#334155', '#020617');
      g.box(19, 36, 10, 9, '#f8fafc', '#475569', 2);
    });

    // 2. ギター＆アンプ機材ラック
    registerCanvasAsset('furn_gear_rack', 48, 48, (g) => {
      g.shadow(7, 39, 34, 4);
      // 黒いギターアンプ
      g.roundBox(7, 13, 16, 26, '#1e293b', '#020617', 2);
      g.rect(10, 16, 10, 4, '#334155');
      g.px(12, 17, '#ef4444'); g.px(15, 17, '#facc15');
      g.box(10, 22, 10, 14, '#0f172a', '#475569');
      g.rect(12, 24, 6, 10, '#1e293b');
      // エレキギター on スタンド
      g.rect(31, 7, 4, 16, '#78350f');
      g.box(30, 5, 6, 4, '#451a03', '#020617');
      g.roundBox(26, 21, 14, 16, '#ef4444', '#7f1d1d', 2);
      g.rect(29, 25, 8, 6, '#f8fafc');
      g.hline(25, 39, 16, '#64748b');
    });

    // 3. 吸音スタジオパネル＆ON AIRランプ (wall 48x22)
    registerCanvasAsset('wall_acoustic_panel', 48, 22, (g) => {
      g.box(4, 2, 24, 17, '#334155', '#0f172a', 1);
      g.rect(6, 4, 9, 6, '#475569'); g.rect(17, 4, 9, 6, '#1e293b');
      g.rect(6, 11, 9, 6, '#1e293b'); g.rect(17, 11, 9, 6, '#475569');
      g.hline(6, 6, 9, '#64748b'); g.hline(17, 13, 9, '#64748b');
      // ON AIR ボックス
      g.box(31, 5, 14, 10, '#dc2626', '#450a0a', 1);
      g.rect(33, 7, 10, 6, '#fef2f2');
      g.rect(34, 8, 8, 4, '#ef4444');
      g.px(35, 9, '#ffffff'); g.px(39, 9, '#ffffff');
    });

    // 4. 伝説の金の再生盾（レア wall 48x22）
    registerCanvasAsset('wall_gold_trophy', 48, 22, (g) => {
      g.box(12, 2, 24, 18, '#b45309', '#451a03', 1);
      g.rect(14, 4, 20, 14, '#facc15');
      g.hline(15, 5, 18, '#fef08a');
      g.rect(18, 6, 12, 10, '#eab308');
      // 再生マーク
      g.rect(21, 8, 2, 6, '#ffffff');
      g.rect(23, 9, 2, 4, '#ffffff');
      g.rect(25, 10, 2, 2, '#ffffff');
      g.px(8, 5, '#fef08a'); g.px(39, 6, '#fef08a');
    });

    // 5. エッグ型ハンギングチェア
    registerCanvasAsset('furn_hammock_chair', 48, 48, (g) => {
      g.shadow(12, 40, 24, 4);
      g.roundBox(14, 38, 20, 6, '#64748b', INK, 1);
      g.vline(23, 5, 34, '#475569'); g.vline(24, 5, 34, '#64748b');
      g.hline(18, 4, 12, '#475569');
      g.roundBox(11, 9, 26, 28, '#f8fafc', '#94a3b8', 3);
      g.roundBox(14, 12, 20, 22, '#fef08a', '#f59e0b', 2);
      g.roundBox(16, 22, 16, 10, '#fb923c', '#c2410c', 2);
      g.hline(18, 24, 12, '#fed7aa');
    });

    // 6. キャットタワー
    registerCanvasAsset('furn_cat_tower', 48, 48, (g) => {
      g.shadow(9, 40, 30, 4);
      g.roundBox(9, 36, 30, 8, '#e7d3b5', '#9c6b3b', 2);
      g.rect(15, 14, 4, 23, '#d97706');
      g.rect(29, 22, 4, 15, '#d97706');
      g.roundBox(10, 20, 14, 5, '#f5e6cc', '#9c6b3b', 1);
      g.roundBox(25, 25, 14, 5, '#f5e6cc', '#9c6b3b', 1);
      // 最上段ハウス＋肉球＆ぶら下がりボール
      g.roundBox(11, 6, 16, 11, '#f5e6cc', '#9c6b3b', 2);
      g.roundBox(15, 9, 8, 6, '#451a03', '#78350f', 1);
      g.vline(34, 30, 5, '#64748b');
      g.rect(32, 35, 4, 4, '#f43f5e');
      g.px(13, 39, '#fb7185'); g.px(15, 39, '#fb7185');
    });

    // 7. ハーブプランター棚
    registerCanvasAsset('furn_sunroom_planter', 48, 48, (g) => {
      g.shadow(8, 39, 32, 4);
      g.roundBox(8, 9, 32, 32, WOOD_LT, WOOD_DK, 2);
      g.rect(10, 11, 28, 28, WOOD_MD);
      // 上段・下段ポット
      [14, 27].forEach((py, rowIdx) => {
        g.hline(10, py + 9, 28, WOOD_HI);
        [12, 21, 30].forEach((px, i) => {
          g.roundBox(px, py + 3, 6, 6, '#ea580c', '#9a3412');
          g.roundBox(px - 1, py - 2, 8, 6, (i + rowIdx) % 2 === 0 ? '#22c55e' : '#16a34a', '#14532d');
          if (i === 1 && rowIdx === 0) g.px(px + 2, py, '#fef08a');
        });
      });
    });

    // 8. 黄金の招き猫（レア furn_gold_cat 48x48）
    registerCanvasAsset('furn_gold_cat', 48, 48, (g) => {
      g.shadow(10, 40, 28, 4);
      // 赤い豪華座布団
      g.roundBox(8, 32, 32, 11, '#dc2626', '#7f1d1d', 2);
      g.rect(11, 34, 26, 7, '#ef4444');
      g.px(10, 41, '#facc15'); g.px(37, 41, '#facc15');
      // 招き猫本体（黄金）
      g.roundBox(15, 16, 18, 20, '#facc15', '#b45309', 2);
      g.roundBox(14, 7, 20, 13, '#fde047', '#b45309', 2);
      // 猫耳 & 小判
      g.rect(15, 4, 4, 4, '#facc15'); g.px(16, 5, '#ef4444');
      g.rect(29, 4, 4, 4, '#facc15'); g.px(30, 5, '#ef4444');
      g.hline(17, 19, 14, '#ef4444'); // 赤首輪
      g.roundBox(21, 21, 6, 9, '#fef08a', '#b45309'); // 小判
      // 上げた右手＆顔
      g.roundBox(10, 11, 5, 9, '#fde047', '#b45309', 1);
      g.rect(18, 12, 3, 2, INK); g.rect(27, 12, 3, 2, INK);
      g.px(23, 15, '#ef4444');
      // キラキラ
      g.px(8, 7, '#fef08a'); g.px(39, 10, '#ffffff'); g.px(37, 24, '#fef08a');
    });

    // 9. ドラム式洗濯乾燥機 4方向
    registerCanvasAsset('furn_drum_washer', 48, 48, (g) => {
      g.shadow(10, 40, 28, 4);
      g.roundBox(10, 6, 28, 35, '#f8fafc', '#475569', 2);
      g.rect(12, 8, 24, 6, '#e2e8f0');
      g.rect(14, 10, 6, 3, '#38bdf8');
      g.px(31, 10, '#22c55e');
      // 前面丸ドア
      g.roundBox(15, 16, 18, 18, '#64748b', INK, 3);
      g.roundBox(18, 19, 12, 12, '#0ea5e9', '#1e293b', 2);
      g.rect(20, 21, 4, 4, '#bae6fd');
      // 上のたたみタオル
      g.roundBox(16, 2, 16, 5, '#f472b6', '#be185d');
    });
    registerCanvasAsset('furn_drum_washer_west', 48, 48, (g) => {
      g.shadow(1, 39, 19, 3);
      // 正立2.5D：奥行き細身（白上面＋南側面高さ）＋東正面ドラム扉断面
      g.roundBox(1, 6, 18, 33, '#f8fafc', '#475569', 2);
      g.rect(3, 8, 13, 13, '#ffffff');   // 上面天板
      g.rect(10, 10, 4, 4, '#38bdf8');
      g.rect(3, 21, 13, 14, '#e2e8f0');  // 南側面ボディ高さ
      g.hline(3, 21, 13, '#94a3b8');
      g.rect(3, 35, 13, 2, '#475569');   // 台座
      // 東面の丸ドア立ち上がりエッジ
      g.roundBox(17, 20, 4, 15, '#64748b', INK, 2);
      g.rect(18, 22, 2, 11, '#0ea5e9');
    });
    registerMirroredX('furn_drum_washer_east', 'furn_drum_washer_west');
    registerCanvasAsset('furn_drum_washer_south', 48, 48, (g) => {
      g.shadow(10, 41, 28, 4);
      g.roundBox(10, 7, 28, 35, '#f8fafc', '#475569', 2);
      g.roundBox(15, 8, 18, 16, '#64748b', INK, 3);
      g.roundBox(18, 10, 12, 12, '#0ea5e9', '#1e293b', 2);
      g.rect(12, 33, 24, 6, '#e2e8f0');
      g.rect(14, 35, 6, 3, '#38bdf8');
      g.roundBox(16, 24, 16, 7, '#f472b6', '#be185d');
    });

    // 10. アイロン台＆リネンセット
    registerCanvasAsset('furn_ironing_set', 48, 48, (g) => {
      g.shadow(6, 37, 36, 4);
      // 折り畳みアイロン台
      g.hline(12, 36, 24, '#64748b');
      g.roundBox(6, 16, 34, 14, '#bae6fd', '#334155', 2);
      g.rect(8, 18, 30, 10, '#e0f2fe');
      // スチームアイロン
      g.roundBox(15, 19, 10, 6, '#f8fafc', '#1e293b', 1);
      g.rect(16, 17, 6, 3, '#0284c7');
      // 横のたたみリネンカゴ
      g.roundBox(30, 29, 12, 11, '#f5d0a9', '#92400e', 2);
      g.rect(32, 26, 8, 4, '#ffffff');
      g.rect(32, 30, 8, 3, '#99f6e4');
    });

    // 11. 愛車のクラシックカー (横 96x48 / 縦 48x96・元絵ベースで北不可視部カット＋北寄せ＋南パーツ微延長)
    registerCanvasAsset('furn_classic_car', 96, 48, (g) => {
      g.shadow(8, 38, 80, 5);
      // 南側2タイヤ（北タイヤはボディに隠れるためカット＋南側タイヤは少し厚めに）
      g.roundBox(16, 34, 14, 7, '#0f172a', '#020617');
      g.roundBox(64, 34, 14, 7, '#0f172a', '#020617');
      g.rect(20, 37, 6, 2, '#64748b');
      g.rect(68, 37, 6, 2, '#64748b');
      // 赤い車体（元より-3px北へずらし、南側へ+2px延長して立体厚み）
      g.roundBox(8, 7, 80, 30, '#dc2626', '#7f1d1d', 3);
      g.rect(11, 10, 74, 24, '#ef4444');
      g.rect(11, 31, 74, 3, '#dc2626');
      g.hline(12, 11, 70, '#fca5a5');
      // 白レーシングストライプ（-4px北寄りライン）
      g.hline(10, 18, 76, '#f8fafc');
      g.hline(10, 21, 76, '#f8fafc');
      // キャビン＆ガラス（-4px北寄せで元フォルムそのまま）
      g.roundBox(26, 9, 38, 22, '#991b1b', '#450a0a', 2);
      g.rect(52, 11, 9, 18, '#38bdf8');
      g.rect(54, 13, 3, 14, '#bae6fd');
      g.rect(28, 11, 7, 18, '#38bdf8');
      g.rect(37, 11, 13, 18, '#dc2626');
      // 銀バンパー＆ヘッドライト（南側少し長め）
      g.rect(85, 10, 4, 24, '#e2e8f0');
      g.rect(84, 10, 4, 5, '#fef08a');
      g.rect(84, 28, 4, 5, '#fef08a');
      g.rect(6, 10, 3, 24, '#94a3b8');
    });
    registerCanvasAsset('furn_classic_car_v', 48, 96, (g) => {
      g.shadow(10, 84, 28, 5);
      // 北側リアバンパー飛び出しをカットして-2px北寄せ、前輪・フロント（南端）を少し伸ばす
      g.roundBox(7, 14, 4, 12, '#0f172a', '#020617');
      g.roundBox(37, 14, 4, 12, '#0f172a', '#020617');
      g.roundBox(6, 62, 5, 17, '#0f172a', '#020617');
      g.roundBox(37, 62, 5, 17, '#0f172a', '#020617');
      g.roundBox(10, 6, 28, 82, '#dc2626', '#7f1d1d', 3);
      g.rect(13, 9, 22, 76, '#ef4444');
      g.rect(13, 82, 22, 3, '#dc2626');
      g.vline(22, 8, 77, '#f8fafc');
      g.vline(25, 8, 77, '#f8fafc');
      g.roundBox(13, 22, 22, 38, '#991b1b', '#450a0a', 2);
      g.rect(15, 48, 18, 9, '#38bdf8');
      g.rect(17, 50, 14, 3, '#bae6fd');
      g.rect(15, 24, 18, 7, '#38bdf8');
      g.rect(15, 33, 18, 13, '#dc2626');
      // 前バンパー＆ライト（南側に気持ち厚み延長）
      g.rect(13, 85, 22, 5, '#e2e8f0');
      g.hline(13, 89, 22, '#94a3b8');
      g.rect(13, 83, 5, 5, '#fef08a');
      g.rect(30, 83, 5, 5, '#fef08a');
    });

    // 12. 工具ワークベンチ 4方向（正立2.5D：南側面赤チェスト・東正面引き出し線）
    registerCanvasAsset('furn_tool_bench', 48, 48, (g) => {
      g.shadow(6, 34, 36, 4);
      g.roundBox(6, 8, 36, 25, WOOD_LT, WOOD_DK, 2);
      g.rect(8, 10, 32, 6, WOOD_HI);
      g.rect(8, 17, 32, 14, '#dc2626');
      g.hline(10, 22, 28, '#991b1b'); g.hline(10, 27, 28, '#991b1b');
      g.rect(20, 19, 8, 2, '#f8fafc'); g.rect(20, 24, 8, 2, '#f8fafc');
      // 天板のスパナ
      g.hline(14, 12, 12, '#cbd5e1');
      g.rect(12, 11, 3, 3, '#94a3b8');
      g.rect(30, 11, 6, 4, '#0284c7');
    });
    registerCanvasAsset('furn_tool_bench_west', 48, 48, (g) => {
      g.shadow(1, 39, 19, 3);
      g.rect(3, 36, 3, 4, '#1e293b'); g.rect(14, 36, 3, 4, '#1e293b');
      g.roundBox(1, 6, 18, 31, WOOD_LT, WOOD_DK, 2);
      g.rect(3, 8, 13, 13, WOOD_HI);   // 天板上面（奥〜手前）
      g.rect(3, 21, 13, 14, '#dc2626'); // 南側面（平らな赤スチールパネル＋取っ手）
      g.hline(3, 21, 13, '#991b1b');
      g.vline(5, 25, 6, '#7f1d1d');
      g.rect(16, 21, 2, 14, '#991b1b'); // 東正面引き出しエッジ
      g.px(17, 25, '#f8fafc'); g.px(17, 30, '#f8fafc');
      g.vline(8, 10, 8, '#cbd5e1');
      g.rect(11, 11, 4, 5, '#0284c7');
    });
    registerMirroredX('furn_tool_bench_east', 'furn_tool_bench_west');
    registerCanvasAsset('furn_tool_bench_south', 48, 48, (g) => {
      g.shadow(6, 42, 36, 4);
      g.roundBox(6, 15, 36, 26, WOOD_LT, WOOD_DK, 2);
      g.rect(8, 32, 32, 7, WOOD_HI);
      g.rect(8, 17, 32, 14, '#dc2626');
      g.hline(10, 22, 28, '#991b1b');
      g.hline(14, 34, 12, '#cbd5e1');
    });

    // 13. ロードバイクスタンド
    registerCanvasAsset('furn_road_bike', 48, 48, (g) => {
      g.shadow(8, 38, 32, 4);
      // 前後タイヤ
      g.box(6, 21, 13, 13, 'transparent', '#1e293b', 2);
      g.box(29, 21, 13, 13, 'transparent', '#1e293b', 2);
      g.px(12, 27, '#94a3b8'); g.px(35, 27, '#94a3b8');
      // シアンフレーム
      g.hline(15, 16, 16, '#06b6d4');
      g.hline(12, 27, 14, '#06b6d4');
      g.vline(20, 14, 14, '#06b6d4');
      g.vline(32, 14, 14, '#06b6d4');
      // サドル＆ドロップハンドル
      g.hline(17, 13, 6, '#0f172a');
      g.hline(31, 12, 6, '#0f172a');
      g.vline(36, 12, 5, '#0f172a');
    });
  }

  /* ============================================================
     3. ちびキャラ生成 (48x48 高精細2フレーム: 1px輪郭＋体型差分＋細密衣装/髪型)
     - 通常キャラはスマートな2〜2.3頭身、社長(Rank昇格)やVIP/王様等は恰幅のよい体型で差別化
     - 全キャラ頭頂〜肩・胸元ラインを y=5..30 に揃え、オフィス机裏着席時とも完全整合
  ============================================================ */
  function registerCharacters() {
    const INK = '#1e293b';

    function shadeHex(hex, delta) {
      if (!hex || hex[0] !== '#' || hex.length !== 7) return hex;
      const clamp = (n) => Math.max(0, Math.min(255, n));
      const r = clamp(parseInt(hex.slice(1, 3), 16) + delta);
      const g = clamp(parseInt(hex.slice(3, 5), 16) + delta);
      const b = clamp(parseInt(hex.slice(5, 7), 16) + delta);
      return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
    }

    const BODY_SPECS = {
      slim:   { faceW: 16, headY: 6,  torsoY: 23, torsoW: 12, bellyW: 12, torsoH: 13, armX: [15, 30], armW: 3, legX: [19, 25], legW: 4, legY: 36 },
      female: { faceW: 16, headY: 6,  torsoY: 23, torsoW: 10, bellyW: 11, torsoH: 13, armX: [16, 29], armW: 3, legX: [19, 25], legW: 4, legY: 36 },
      solid:  { faceW: 16, headY: 6,  torsoY: 23, torsoW: 14, bellyW: 14, torsoH: 13, armX: [14, 31], armW: 3, legX: [18, 25], legW: 5, legY: 36 },
      portly: { faceW: 18, headY: 6,  torsoY: 23, torsoW: 16, bellyW: 20, torsoH: 14, armX: [11, 34], armW: 3, legX: [17, 26], legW: 5, legY: 37 },
      kid:    { faceW: 16, headY: 11, torsoY: 26, torsoW: 10, bellyW: 10, torsoH: 10, armX: [16, 29], armW: 3, legX: [19, 25], legW: 4, legY: 36 }
    };

    function makePerson(idPrefix, cfg) {
      const bodyType = cfg.body || 'slim';
      const spec = BODY_SPECS[bodyType] || BODY_SPECS.slim;
      const skin = cfg.skin || '#fde68a';
      const skinShade = cfg.skinShade || shadeHex(skin, -22);
      const hair = cfg.hair || '#451a03';
      const hairHi = cfg.hairHi || shadeHex(hair, 26);
      const hairDark = cfg.hairDark || shadeHex(hair, -22);
      const cloth = cfg.cloth || '#3b82f6';
      const clothDark = cfg.clothDark || shadeHex(cloth, -34);
      const clothHi = cfg.clothHi || shadeHex(cloth, 24);
      const pants = cfg.pants || '#334155';
      const pantsDark = shadeHex(pants, -22);
      const shoe = cfg.shoe || '#1e293b';
      const eye = cfg.eye || '#0f172a';
      const accent = cfg.accent || '#f8fafc';
      const hairStyle = cfg.hairStyle || (bodyType === 'female' ? 'bob' : 'short');
      const outfit = cfg.outfit || 'casual';
      const hatType = cfg.hatType || (cfg.hat ? 'cap' : (cfg.crown ? 'crown' : (cfg.towel ? 'towel' : null)));
      const glassType = cfg.glassType || (cfg.glasses ? 'square' : null);
      const beardType = cfg.beardType || (cfg.beard ? 'full' : null);

      const p = {
        bodyType, spec, skin, skinShade,
        hair, hairHi, hairDark,
        cloth, clothDark, clothHi,
        pants, pantsDark, shoe, eye, accent,
        hairStyle, outfit, hatType, glassType, beardType,
        skirtColor: cfg.skirtColor || clothDark,
        capeColor: cfg.capeColor || clothDark,
        hatColor: cfg.hatColor || null,
        glassColor: cfg.glassColor || null,
        beardColor: cfg.beardColor || null,
        isKid: bodyType === 'kid',
        isPortly: bodyType === 'portly',
        isSolid: bodyType === 'solid',
        isFemale: bodyType === 'female',
        cfg
      };

      const drawHandProp = (g, prop, hx, hy, dir) => {
        if (!prop) return;
        if (prop === 'bucket') {
          if (dir === 'right') {
            g.roundBox(hx - 2, hy + 1, 6, 5, '#facc15', '#a16207', 1);
            g.hline(hx - 1, hy + 2, 4, '#fef08a');
          } else {
            g.roundBox(hx - 2, hy, 6, 5, '#facc15', '#a16207', 1);
            g.hline(hx - 1, hy + 1, 4, '#fef08a');
          }
        } else if (prop === 'clipboard') {
          if (dir === 'up') {
            g.box(hx - 1, hy - 1, 5, 5, '#92400e', INK, 1);
            g.hline(hx, hy - 1, 3, '#cbd5e1');
          } else {
            g.box(hx - 1, hy - 1, 5, 5, '#92400e', INK, 1);
            g.rect(hx, hy, 3, 3, '#f8fafc');
          }
        } else if (prop === 'fan') {
          g.roundBox(hx - 2, hy - 2, 6, 6, '#fef3c7', '#b45309', 1);
          g.px(hx, hy, '#16a34a');
        }
      };

      const drawDown = (g, mode) => {
        // mode: 'stand' | 'idle1' | 'stepL' | 'stepR'
        const isStepL = mode === 'stepL';
        const isStepR = mode === 'stepR';
        const isStand = mode === 'stand';
        const bob = isStand ? 0 : -1;
        const sway = isStepL ? 1 : (isStepR ? -1 : (mode === 'idle1' ? 1 : 0));

        const hy = spec.headY + bob;
        const fy = hy + 5;
        const fx = 24 - Math.floor(spec.faceW / 2);
        const fw = spec.faceW;
        const ty = spec.torsoY + bob;
        const tx = 24 - Math.floor(spec.torsoW / 2);
        const bx = 24 - Math.floor(spec.bellyW / 2);

        // 1. 背面マント・長髪・スカーフ尾
        if (cfg.cape) {
          const capeIn = shadeHex(p.capeColor, -18);
          const cw = spec.bellyW + 8;
          const cx = 24 - Math.floor(cw / 2);
          g.roundBox(cx, ty + 1, cw, 17, capeIn, INK, 1);
          g.rect(cx + 2, ty + 3, cw - 4, 12, p.capeColor);
          if (cfg.capeFur) {
            g.rect(cx + 2, ty, cw - 4, 3, '#f8fafc');
            g.px(cx + 4, ty + 1, '#1e293b');
            g.px(cx + cw - 5, ty + 1, '#1e293b');
          }
          if (cfg.highCollar) {
            g.rect(fx - 1, fy + 7, 3, 6, INK);
            g.px(fx, fy + 8, '#dc2626');
            g.rect(fx + fw - 2, fy + 7, 3, 6, INK);
            g.px(fx + fw - 1, fy + 8, '#dc2626');
          }
        }

        if (hairStyle === 'long') {
          g.roundBox(fx - 2, hy + 4, fw + 4, 21, hairDark, INK, 1);
          g.rect(fx - 1, hy + 6, fw + 2, 16, hair);
        } else if (hairStyle === 'ponytail') {
          const pSway = sway > 0 ? 1 : 0;
          g.roundBox(fx + fw - 1, hy + 6 + pSway, 4, 9, hair, INK, 1);
          g.rect(fx + fw - 2, hy + 6, 2, 2, accent);
        } else if (cfg.ninjaScarf) {
          const sLen = sway > 0 ? 4 : 6;
          g.rect(fx + fw - 1, ty, sLen, 3, accent);
          g.rect(fx + fw + 2, ty + 2, 4, 2, shadeHex(accent, -24));
        }

        // 2. 脚＆靴
        const leftDown = !isStepR;
        const rightDown = !isStepL;
        const legTop = spec.legY + bob;
        const legHLeft = leftDown ? (44 - legTop) : (42 - legTop);
        const legHRight = rightDown ? (44 - legTop) : (42 - legTop);
        const lx = spec.legX[0];
        const rx = spec.legX[1];
        const lw = spec.legW;

        if (outfit === 'kimono') {
          g.roundBox(bx + 1, ty + 9, spec.bellyW - 2, 10, clothDark, INK, 1);
          g.rect(bx + 2, ty + 10, spec.bellyW - 4, 7, cloth);
          g.vline(23, ty + 10, 7, clothDark);
          const footCol = cfg.tabi ? '#f8fafc' : skin;
          g.box(lx, 40, lw, 4, footCol, INK, 1);
          g.box(rx, 40, lw, 4, footCol, INK, 1);
          g.rect(lx, leftDown ? 42 : 41, lw, 2, '#92400e');
          g.rect(rx, rightDown ? 42 : 41, lw, 2, '#92400e');
        } else {
          const legCol = cfg.bareLegs ? skin : pants;
          const legShade = cfg.bareLegs ? skinShade : pantsDark;
          g.box(lx, legTop, lw, legHLeft, legCol, INK, 1);
          g.vline(lx + lw - 2, legTop + 1, Math.max(1, legHLeft - 3), legShade);
          g.box(rx, legTop, lw, legHRight, legCol, INK, 1);
          g.vline(rx + lw - 2, legTop + 1, Math.max(1, legHRight - 3), legShade);

          const shoeY_L = legTop + legHLeft - 3;
          const shoeY_R = legTop + legHRight - 3;
          g.rect(lx, shoeY_L, lw, 3, shoe);
          g.px(lx + 1, shoeY_L, shadeHex(shoe, 45));
          g.rect(rx, shoeY_R, lw, 3, shoe);
          g.px(rx + 1, shoeY_R, shadeHex(shoe, 45));
          if (isStepL) g.rect(lx - 1, shoeY_L + 1, 2, 2, shoe);
          else if (isStepR) g.rect(rx + lw - 1, shoeY_R + 1, 2, 2, shoe);
        }

        // 3. 胴体
        const th = spec.torsoH;
        if (p.isPortly) {
          g.roundBox(tx, ty, spec.torsoW, 4, cloth, INK, 1);
          g.roundBox(bx, ty + 2, spec.bellyW, th - 2, cloth, INK, 1);
          g.rect(bx + 1, ty + 3, spec.bellyW - 2, 2, clothHi);
          g.rect(bx + 1, ty + th - 4, spec.bellyW - 2, 3, clothDark);
        } else if (p.isFemale && (outfit === 'dress' || outfit === 'skirt')) {
          g.roundBox(tx, ty, spec.torsoW, 9, cloth, INK, 1);
          const skTop = ty + 7;
          const skW = spec.torsoW + 4;
          const skX = 24 - Math.floor(skW / 2);
          g.roundBox(skX, skTop, skW, 8, p.skirtColor, INK, 1);
          g.vline(skX + 3, skTop + 2, 5, shadeHex(p.skirtColor, -24));
          g.vline(skX + skW - 4, skTop + 2, 5, shadeHex(p.skirtColor, -24));
        } else {
          g.roundBox(tx, ty, spec.torsoW, th, cloth, INK, 1);
          g.rect(tx + 1, ty + 1, spec.torsoW - 2, 2, clothHi);
          g.rect(tx + 1, ty + th - 3, spec.torsoW - 2, 2, clothDark);
        }

        // 衣装ディテール
        const bellyTop = ty + th - 3;
        if (outfit === 'suit') {
          const vW = p.isPortly ? 6 : 4;
          g.rect(24 - Math.floor(vW / 2), ty + 1, vW, 5, '#ffffff');
          g.rect(23, ty + 2, 2, p.isPortly ? 8 : 6, accent);
          if (p.isPortly) {
            g.rect(21, ty + 6, 6, 5, clothDark);
            g.rect(23, ty + 2, 2, 5, accent);
            g.px(23, ty + 8, '#facc15');
            g.px(23, ty + 10, '#facc15');
            g.hline(bx + 2, bellyTop, spec.bellyW - 4, '#1e293b');
            g.rect(23, bellyTop, 2, 1, '#facc15');
          } else {
            g.px(23, ty + 9, clothDark);
          }
          if (cfg.badge) g.px(tx + 2, ty + 4, cfg.badge);
          if (cfg.bowtie) {
            g.rect(22, ty + 2, 4, 2, accent);
            g.px(23, ty + 3, shadeHex(accent, -30));
          }
        } else if (outfit === 'work') {
          g.rect(22, ty + 1, 4, 3, '#f8fafc');
          g.vline(23, ty + 3, th - 5, clothDark);
          g.rect(tx + 2, ty + 4, 3, 3, clothDark);
          g.px(tx + 2, ty + 4, accent);
          g.hline(tx + 1, ty + th - 3, spec.torsoW - 2, '#1e293b');
          g.rect(23, ty + th - 3, 2, 2, accent);
        } else if (outfit === 'trench') {
          g.rect(22, ty + 1, 4, 6, '#f8fafc');
          if (cfg.bowtie) {
            g.rect(22, ty + 2, 4, 2, accent);
            g.px(23, ty + 3, shadeHex(accent, -30));
          } else {
            g.rect(23, ty + 2, 2, 4, accent);
          }
          g.vline(22, ty + 3, 5, clothDark);
          g.vline(25, ty + 3, 5, clothDark);
          g.hline(tx + 1, ty + 7, spec.torsoW - 2, clothDark);
          g.px(23, ty + 7, accent);
          g.px(23, ty + 10, clothDark);
        } else if (outfit === 'kimono') {
          g.rect(21, ty + 1, 6, 3, '#ffffff');
          g.px(22, ty + 3, clothDark);
          g.px(25, ty + 3, clothDark);
          g.rect(tx + 1, ty + 6, spec.torsoW - 2, 3, accent);
          g.hline(tx + 1, ty + 7, spec.torsoW - 2, shadeHex(accent, -24));
        } else if (outfit === 'racer') {
          g.rect(22, ty + 1, 4, 2, '#f8fafc');
          g.vline(22, ty + 3, th - 4, '#f8fafc');
          g.vline(25, ty + 3, th - 4, '#1e293b');
          g.hline(tx + 1, ty + 7, spec.torsoW - 2, '#f8fafc');
          g.px(23, ty + 7, '#0f172a');
          g.px(24, ty + 7, '#0f172a');
        } else if (outfit === 'royal') {
          g.rect(21, ty + 1, 6, 4, '#f8fafc');
          g.rect(23, ty + 2, 2, 4, accent);
          g.hline(bx + 1, ty + 8, spec.bellyW - 2, '#facc15');
          if (p.isPortly) {
            g.px(23, ty + 8, '#ef4444');
            g.px(21, ty + 5, '#facc15');
            g.px(26, ty + 5, '#facc15');
          }
        } else if (outfit === 'ninja') {
          g.px(tx + 2, ty + 2, '#475569'); g.px(tx + 3, ty + 3, '#475569');
          g.px(tx + spec.torsoW - 3, ty + 2, '#475569'); g.px(tx + spec.torsoW - 4, ty + 3, '#475569');
          g.rect(23, ty + 4, 2, 2, '#94a3b8');
          g.hline(tx + 1, ty + 8, spec.torsoW - 2, accent);
        } else if (outfit === 'apron') {
          g.rect(22, ty + 1, 4, 3, '#ffffff');
          g.rect(tx + 2, ty + 2, 1, 3, '#f8fafc');
          g.rect(tx + spec.torsoW - 3, ty + 2, 1, 3, '#f8fafc');
          g.roundBox(tx + 2, ty + 4, spec.torsoW - 4, th - 4, '#ffffff', '#cbd5e1', 1);
          g.rect(tx + 3, ty + 8, spec.torsoW - 6, 3, '#e2e8f0');
        } else {
          g.rect(22, ty + 1, 4, 4, accent);
          if (cfg.hoodieStrings) {
            g.vline(22, ty + 2, 4, '#f8fafc');
            g.vline(25, ty + 2, 4, '#f8fafc');
          }
          if (cfg.catCharm) {
            g.rect(23, ty + 6, 2, 2, '#fef08a');
          } else if (!p.isKid) {
            g.hline(tx + 1, ty + th - 2, spec.torsoW - 2, clothDark);
          }
          if (cfg.backpackStraps) {
            g.vline(tx + 2, ty + 1, 7, '#334155');
            g.vline(tx + spec.torsoW - 3, ty + 1, 7, '#334155');
          }
        }

        // 4. 腕＆手
        const armBaseY = ty + 2;
        const armOffL = isStepL ? -1 : (isStepR ? 1 : 0);
        const armOffR = isStepR ? -1 : (isStepL ? 1 : 0);
        const armH = p.isKid ? 6 : (p.isPortly ? 8 : 7);
        const sleeveCol = cfg.sleeveless ? skin : cloth;
        const sleeveShade = cfg.sleeveless ? skinShade : clothDark;

        const lax = spec.armX[0];
        const lay = armBaseY + armOffL;
        g.box(lax, lay, spec.armW, armH, sleeveCol, INK, 1);
        g.rect(lax + 1, lay + armH - 3, spec.armW - 2, 2, skin);
        g.px(lax + 1, lay + 1, sleeveShade);

        const rax = spec.armX[1];
        const ray = armBaseY + armOffR;
        g.box(rax, ray, spec.armW, armH, sleeveCol, INK, 1);
        g.rect(rax + 1, ray + armH - 3, spec.armW - 2, 2, skin);
        g.px(rax + 1, ray + 1, sleeveShade);

        if (cfg.handProp === 'bucket') {
          drawHandProp(g, 'bucket', rax + 1, ray + armH - 2, 'down');
        } else if (cfg.handProp === 'clipboard') {
          drawHandProp(g, 'clipboard', lax, lay + armH - 2, 'down');
        } else if (cfg.handProp === 'fan') {
          drawHandProp(g, 'fan', lax, lay + armH - 2, 'down');
        }

        // 5. 首＆頭部
        g.rect(22, fy + 10, 4, 2, skinShade);
        const fh = 12;
        g.roundBox(fx, fy, fw, fh, skin, INK, 1);
        g.px(fx + 1, fy + fh - 2, INK);
        g.px(fx + fw - 2, fy + fh - 2, INK);
        if (p.isPortly) {
          g.hline(fx + 5, fy + fh - 2, fw - 10, skinShade);
        } else {
          g.hline(fx + 4, fy + fh - 2, fw - 8, skinShade);
        }

        if (!cfg.hideEars && hairStyle !== 'hood' && hairStyle !== 'long') {
          g.rect(fx - 1, fy + 4, 2, 4, INK);
          g.rect(fx, fy + 5, 1, 2, skin);
          g.rect(fx + fw - 1, fy + 4, 2, 4, INK);
          g.rect(fx + fw - 1, fy + 5, 1, 2, skin);
        }

        const eyeLX = 24 - 5;
        const eyeRX = 24 + 3;
        const eyeY = fy + 5;

        if (hairStyle === 'hood') {
          g.roundBox(fx, fy, fw, fh, hair, INK, 1);
          g.rect(fx + 2, fy + 4, fw - 4, 4, skin);
          g.rect(eyeLX, eyeY, 2, 2, eye);
          g.px(eyeLX, eyeY, '#ffffff');
          g.rect(eyeRX, eyeY, 2, 2, eye);
          g.px(eyeRX, eyeY, '#ffffff');
          g.rect(fx + 1, fy + 1, fw - 2, 2, accent);
          g.px(23, fy + 1, '#cbd5e1');
          g.px(24, fy + 1, '#cbd5e1');
        } else {
          if (cfg.sternEyes) {
            g.hline(eyeLX, eyeY - 1, 2, hairDark);
            g.hline(eyeRX, eyeY - 1, 2, hairDark);
            g.rect(eyeLX, eyeY, 2, 2, eye);
            g.px(eyeLX, eyeY, '#ffffff');
            g.rect(eyeRX, eyeY, 2, 2, eye);
            g.px(eyeRX, eyeY, '#ffffff');
          } else if (cfg.kindEyes) {
            g.px(eyeLX, eyeY - 1, hairDark);
            g.px(eyeRX + 1, eyeY - 1, hairDark);
            g.rect(eyeLX, eyeY, 2, 3, eye);
            g.px(eyeLX, eyeY, '#ffffff');
            g.rect(eyeRX, eyeY, 2, 3, eye);
            g.px(eyeRX, eyeY, '#ffffff');
          } else {
            g.hline(eyeLX, eyeY - 1, 2, hairDark);
            g.hline(eyeRX, eyeY - 1, 2, hairDark);
            g.rect(eyeLX, eyeY, 2, 3, eye);
            g.px(eyeLX, eyeY, '#ffffff');
            g.rect(eyeRX, eyeY, 2, 3, eye);
            g.px(eyeRX, eyeY, '#ffffff');
            if (p.isFemale || p.isKid) {
              g.px(eyeLX + 1, eyeY + 2, shadeHex(eye, 35));
              g.px(eyeRX + 1, eyeY + 2, shadeHex(eye, 35));
            }
          }

          if (!cfg.noBlush) {
            g.rect(eyeLX - 2, eyeY + 3, 2, 1, '#fda4af');
            g.rect(eyeRX + 2, eyeY + 3, 2, 1, '#fda4af');
          }

          const mouthY = fy + 9;
          if (beardType === 'full') {
            const bCol = p.beardColor || '#f8fafc';
            const bLen = cfg.longBeard ? 10 : 7;
            g.roundBox(24 - 5, mouthY - 1, 10, bLen, bCol, shadeHex(bCol, -36), 1);
            g.hline(22, mouthY, 4, shadeHex(bCol, -18));
          } else if (beardType === 'stache') {
            const mCol = p.beardColor || hairDark;
            g.rect(21, mouthY - 1, 6, 2, mCol);
            g.px(20, mouthY, mCol);
            g.px(27, mouthY, mCol);
          } else {
            g.hline(23, mouthY, 2, cfg.smile ? '#ea580c' : '#c2410c');
            if (cfg.fangs) {
              g.px(22, mouthY + 1, '#ffffff');
              g.px(25, mouthY + 1, '#ffffff');
            }
          }

          if (glassType === 'shades') {
            g.rect(eyeLX - 1, eyeY, 4, 3, '#0f172a');
            g.rect(eyeRX - 1, eyeY, 4, 3, '#0f172a');
            g.px(eyeLX, eyeY, '#475569');
            g.px(eyeRX, eyeY, '#475569');
            g.hline(eyeLX + 3, eyeY, 4, '#1e293b');
            g.vline(fx + fw, eyeY + 2, 3, '#e2e8f0');
            g.px(fx + fw - 1, eyeY + 4, '#38bdf8');
          } else if (glassType === 'round') {
            const rCol = p.glassColor || '#475569';
            g.rect(eyeLX, eyeY, 2, 3, 'rgba(186,230,253,0.22)');
            g.rect(eyeRX, eyeY, 2, 3, 'rgba(186,230,253,0.22)');
            g.hline(eyeLX, eyeY - 1, 2, rCol);
            g.hline(eyeLX, eyeY + 3, 2, rCol);
            g.vline(eyeLX - 1, eyeY, 3, rCol);
            g.vline(eyeLX + 2, eyeY, 3, rCol);
            g.hline(eyeRX, eyeY - 1, 2, rCol);
            g.hline(eyeRX, eyeY + 3, 2, rCol);
            g.vline(eyeRX - 1, eyeY, 3, rCol);
            g.vline(eyeRX + 2, eyeY, 3, rCol);
            g.hline(eyeLX + 3, eyeY + 1, 4, rCol);
          } else if (glassType === 'square') {
            const frameCol = p.glassColor || '#334155';
            g.hline(eyeLX - 1, eyeY - 1, 4, frameCol);
            g.hline(eyeRX - 1, eyeY - 1, 4, frameCol);
            g.hline(eyeLX - 1, eyeY + 3, 4, frameCol);
            g.hline(eyeRX - 1, eyeY + 3, 4, frameCol);
            g.vline(eyeLX - 1, eyeY, 3, frameCol);
            g.vline(eyeLX + 2, eyeY, 3, frameCol);
            g.vline(eyeRX - 1, eyeY, 3, frameCol);
            g.vline(eyeRX + 2, eyeY, 3, frameCol);
            g.hline(eyeLX + 3, eyeY, 4, frameCol);
          }

          // 6. 髪型
          const hw = fw + 2;
          const hx = fx - 1;
          if (hairStyle === 'balding') {
            g.roundBox(fx, hy + 1, fw, 4, skin, INK, 1);
            g.rect(fx + 1, hy + 2, fw - 2, 4, skin);
            g.px(21, hy + 2, '#fffbeb');
            g.roundBox(hx - 1, hy + 3, 4, 6, hair, INK, 1);
            g.roundBox(hx + hw - 3, hy + 3, 4, 6, hair, INK, 1);
          } else {
            g.roundBox(hx, hy, hw, 8, hair, INK, 1);
            g.rect(hx + 2, hy + 1, hw - 4, 2, hairHi);
            if (hairStyle === 'spiky') {
              g.rect(20, hy - 1, 2, 2, hair);
              g.rect(24, hy - 2, 3, 3, hair);
              g.rect(fx + 1, fy, fw - 2, 2, hair);
              g.rect(fx + 1, fy + 2, 2, 2, hair);
              g.rect(23, fy + 2, 2, 2, cfg.streak || hair);
              g.rect(fx + fw - 3, fy + 2, 2, 2, hair);
            } else if (hairStyle === 'parted') {
              g.rect(fx + 1, fy, fw - 2, 3, hair);
              g.rect(fx + 2, fy + 2, 7, 2, hair);
              g.px(25, fy + 1, hairHi);
              g.rect(fx + fw - 4, fy + 1, 3, 3, hairDark);
            } else if (hairStyle === 'swept') {
              g.rect(fx + 1, hy + 1, fw, 4, hair);
              g.rect(fx + 1, fy, fw - 2, 2, hair);
              if (cfg.widowPeak) {
                g.rect(23, fy + 1, 2, 2, hair);
              } else {
                g.hline(fx + 3, hy + 1, fw - 6, hairHi);
              }
              g.vline(fx + 1, fy + 1, 4, hairDark);
              g.vline(fx + fw - 2, fy + 1, 4, hairDark);
            } else if (hairStyle === 'bob' || hairStyle === 'long') {
              g.rect(fx + 1, fy, fw - 2, 3, hair);
              g.rect(fx, fy + 2, 2, 7, hair);
              g.rect(fx + fw - 2, fy + 2, 2, 7, hair);
              g.px(21, fy + 3, hair);
              g.px(26, fy + 3, hair);
            } else if (hairStyle === 'updo') {
              g.roundBox(20, hy - 4, 8, 5, hair, INK, 1);
              g.rect(21, hy - 3, 6, 2, hairHi);
              g.rect(fx + 1, fy, fw - 2, 3, hair);
              g.rect(fx, fy + 2, 2, 4, hair);
              g.rect(fx + fw - 2, fy + 2, 2, 4, hair);
            } else {
              g.rect(fx + 1, fy, fw - 2, 3, hair);
              g.rect(fx + 2, fy + 2, 3, 2, hair);
              g.rect(fx + fw - 5, fy + 2, 3, 2, hair);
            }
          }
        }

        // 7. 頭部アクセント
        if (hatType === 'cap') {
          const capCol = p.hatColor || cloth;
          g.roundBox(fx, hy - 2, fw, 6, capCol, INK, 1);
          g.rect(fx + 2, hy - 1, fw - 4, 2, shadeHex(capCol, 24));
          g.rect(fx + 1, hy + 3, fw, 2, INK);
          g.rect(fx + 2, hy + 3, fw - 2, 1, accent);
        } else if (hatType === 'helmet') {
          const hCol = p.hatColor || '#facc15';
          g.roundBox(fx - 1, hy - 2, fw + 2, 7, hCol, INK, 1);
          g.hline(20, hy - 1, 8, '#fef9c3');
          g.rect(fx - 2, hy + 4, fw + 4, 2, INK);
          g.rect(fx, hy + 4, fw, 1, shadeHex(hCol, -28));
        } else if (hatType === 'beret') {
          const bCol = p.hatColor || '#92400e';
          g.roundBox(fx - 1, hy - 2, fw, 6, bCol, INK, 1);
          g.px(24, hy - 3, INK);
        } else if (hatType === 'fedora') {
          const fCol = p.hatColor || '#5c371e';
          g.roundBox(fx + 1, hy - 4, fw - 2, 7, fCol, INK, 1);
          g.hline(fx + 2, hy + 1, fw - 4, accent);
          g.rect(fx - 3, hy + 2, fw + 6, 2, INK);
          g.hline(fx - 2, hy + 2, fw + 4, fCol);
        } else if (hatType === 'tophat') {
          g.roundBox(fx + 2, hy - 5, fw - 4, 7, '#1e293b', '#0f172a', 1);
          g.hline(fx + 3, hy, fw - 6, '#facc15');
          g.rect(fx - 3, hy + 1, fw + 6, 2, '#0f172a');
          g.hline(fx - 2, hy + 1, fw + 4, '#334155');
        } else if (hatType === 'crown') {
          g.rect(17, hy - 4, 14, 5, '#78350f');
          g.rect(18, hy - 3, 12, 3, '#facc15');
          g.rect(17, hy - 5, 3, 2, '#78350f'); g.px(18, hy - 4, '#facc15');
          g.rect(22, hy - 5, 4, 3, '#78350f'); g.rect(23, hy - 4, 2, 2, '#facc15');
          g.rect(28, hy - 5, 3, 2, '#78350f'); g.px(29, hy - 4, '#facc15');
          g.hline(18, hy, 12, '#b45309');
          g.px(23, hy - 2, '#ef4444');
          g.px(19, hy - 2, '#38bdf8');
          g.px(28, hy - 2, '#38bdf8');
        } else if (hatType === 'tiara') {
          g.rect(20, hy - 2, 8, 3, '#facc15');
          g.px(23, hy - 3, '#f43f5e');
          g.px(24, hy - 3, '#f43f5e');
        } else if (hatType === 'towel') {
          g.roundBox(17, hy - 3, 14, 5, '#ffffff', '#94a3b8', 1);
          g.hline(19, hy - 1, 10, '#e2e8f0');
        } else if (hatType === 'bandana') {
          const bdCol = p.hatColor || '#14b8a6';
          g.roundBox(fx, hy - 1, fw, 5, bdCol, INK, 1);
          g.hline(fx + 3, hy + 1, fw - 6, '#ffffff');
        }

        if (glassType === 'goggles') {
          g.hline(fx, hy + 2, fw, '#1e293b');
          g.box(17, hy + 1, 6, 4, '#38bdf8', '#0f172a', 1);
          g.box(25, hy + 1, 6, 4, '#38bdf8', '#0f172a', 1);
          g.px(18, hy + 2, '#e0f2fe');
          g.px(26, hy + 2, '#e0f2fe');
        }

        if (cfg.catEars) {
          g.hline(fx, hy + 1, fw, '#e11d48');
          g.rect(17, hy - 2, 2, 1, INK);
          g.rect(16, hy - 1, 4, 3, INK);
          g.rect(17, hy - 1, 2, 2, '#f97316');
          g.px(18, hy, '#fda4af');
          g.rect(29, hy - 2, 2, 1, INK);
          g.rect(28, hy - 1, 4, 3, INK);
          g.rect(29, hy - 1, 2, 2, '#fef3c7');
          g.px(29, hy, '#fda4af');
        }

        if (cfg.headphones) {
          g.hline(fx, hy - 1, fw, '#0f172a');
          g.box(fx - 3, fy, 4, 8, '#1e293b', '#020617', 1);
          g.rect(fx - 2, fy + 2, 2, 4, '#38bdf8');
          g.box(fx + fw - 1, fy, 4, 8, '#1e293b', '#020617', 1);
          g.rect(fx + fw, fy + 2, 2, 4, '#a855f7');
        }
      };

      const drawUp = (g, frame) => {
        // frame: 0=stand, 1=stepL(left奥/up, right手前), 2=stepR(right奥/up, left手前)
        const isStepL = frame === 1;
        const isStepR = frame === 2;
        const bob = frame === 0 ? 0 : -1;
        const sway = isStepL ? -1 : (isStepR ? 1 : 0);

        const hy = spec.headY + bob;
        const fy = hy + 5;
        const fx = 24 - Math.floor(spec.faceW / 2);
        const fw = spec.faceW;
        const hw = fw + 2;
        const hx = fx - 1;
        const ty = spec.torsoY + bob;
        const tx = 24 - Math.floor(spec.torsoW / 2);
        const bx = 24 - Math.floor(spec.bellyW / 2);
        const th = spec.torsoH;

        // 1. 脚＆靴（背面）
        const legTop = spec.legY + bob;
        const legHLeft = isStepL ? (42 - legTop) : (44 - legTop);
        const legHRight = isStepR ? (42 - legTop) : (44 - legTop);
        const lx = spec.legX[0];
        const rx = spec.legX[1];
        const lw = spec.legW;

        if (outfit === 'kimono') {
          g.roundBox(bx + 1, ty + 9, spec.bellyW - 2, 10, clothDark, INK, 1);
          g.rect(bx + 2, ty + 10, spec.bellyW - 4, 7, cloth);
          g.vline(23, ty + 10, 7, clothDark);
          const footCol = cfg.tabi ? '#f8fafc' : skin;
          g.box(lx, 40, lw, 4, footCol, INK, 1);
          g.box(rx, 40, lw, 4, footCol, INK, 1);
          g.rect(lx, isStepL ? 41 : 42, lw, 2, '#92400e');
          g.rect(rx, isStepR ? 41 : 42, lw, 2, '#92400e');
        } else {
          const legCol = cfg.bareLegs ? skin : pants;
          const legShade = cfg.bareLegs ? skinShade : pantsDark;
          g.box(lx, legTop, lw, legHLeft, legCol, INK, 1);
          g.vline(lx + lw - 2, legTop + 1, Math.max(1, legHLeft - 3), legShade);
          g.box(rx, legTop, lw, legHRight, legCol, INK, 1);
          g.vline(rx + lw - 2, legTop + 1, Math.max(1, legHRight - 3), legShade);

          const shoeY_L = legTop + legHLeft - 3;
          const shoeY_R = legTop + legHRight - 3;
          g.rect(lx, shoeY_L, lw, 3, shoe);
          g.hline(lx, shoeY_L + 2, lw, shadeHex(shoe, -22));
          if (isStepL) g.hline(lx + 1, shoeY_L + 2, lw - 2, '#475569');
          g.rect(rx, shoeY_R, lw, 3, shoe);
          g.hline(rx, shoeY_R + 2, lw, shadeHex(shoe, -22));
          if (isStepR) g.hline(rx + 1, shoeY_R + 2, lw - 2, '#475569');
        }

        // 2. 胴体（背面）
        if (p.isPortly) {
          g.roundBox(tx, ty, spec.torsoW, 4, cloth, INK, 1);
          g.roundBox(bx, ty + 2, spec.bellyW, th - 2, cloth, INK, 1);
          g.rect(bx + 1, ty + 3, spec.bellyW - 2, 2, clothHi);
          g.rect(bx + 1, ty + th - 4, spec.bellyW - 2, 3, clothDark);
        } else if (p.isFemale && (outfit === 'dress' || outfit === 'skirt')) {
          g.roundBox(tx, ty, spec.torsoW, 9, cloth, INK, 1);
          const skTop = ty + 7;
          const skW = spec.torsoW + 4;
          const skX = 24 - Math.floor(skW / 2);
          g.roundBox(skX, skTop, skW, 8, p.skirtColor, INK, 1);
          g.vline(skX + 3, skTop + 2, 5, shadeHex(p.skirtColor, -24));
          g.vline(skX + skW - 4, skTop + 2, 5, shadeHex(p.skirtColor, -24));
        } else {
          g.roundBox(tx, ty, spec.torsoW, th, cloth, INK, 1);
          g.rect(tx + 1, ty + 1, spec.torsoW - 2, 2, clothHi);
          g.rect(tx + 1, ty + th - 3, spec.torsoW - 2, 2, clothDark);
        }

        // 背面衣装ディテール
        if (outfit === 'suit') {
          g.hline(tx + 2, ty + 2, spec.torsoW - 4, clothDark);
          g.vline(23, ty + th - 5, 4, clothDark);
          g.vline(24, ty + th - 5, 4, INK);
          if (p.isPortly) {
            g.hline(bx + 2, ty + th - 3, spec.bellyW - 4, '#1e293b');
          }
        } else if (outfit === 'work') {
          g.hline(tx + 2, ty + 4, spec.torsoW - 4, clothDark);
          g.hline(tx + 1, ty + th - 3, spec.torsoW - 2, '#1e293b');
        } else if (outfit === 'trench') {
          g.rect(tx + 2, ty + 2, spec.torsoW - 4, 4, clothHi);
          g.hline(tx + 2, ty + 5, spec.torsoW - 4, clothDark);
          g.hline(tx + 1, ty + 7, spec.torsoW - 2, clothDark);
          g.vline(23, ty + th - 4, 3, clothDark);
        } else if (outfit === 'kimono') {
          g.rect(21, ty, 6, 2, '#ffffff');
          g.vline(23, ty + 3, th - 4, clothDark);
          g.rect(tx + 1, ty + 6, spec.torsoW - 2, 3, accent);
          g.roundBox(20, ty + 5, 8, 5, accent, shadeHex(accent, -30), 1);
        } else if (outfit === 'racer') {
          g.rect(22, ty + 1, 4, th - 2, '#f8fafc');
          g.vline(23, ty + 2, th - 4, '#1e293b');
          g.hline(tx + 1, ty + 7, spec.torsoW - 2, '#f8fafc');
        } else if (outfit === 'royal') {
          g.hline(bx + 1, ty + 8, spec.bellyW - 2, '#facc15');
        } else if (outfit === 'ninja') {
          g.px(tx + 2, ty + 2, '#475569'); g.px(tx + 3, ty + 3, '#475569');
          g.px(tx + spec.torsoW - 3, ty + 2, '#475569'); g.px(tx + spec.torsoW - 4, ty + 3, '#475569');
          g.hline(tx + 1, ty + 8, spec.torsoW - 2, accent);
        } else if (outfit === 'apron') {
          g.px(tx + 2, ty + 2, '#ffffff'); g.px(tx + 3, ty + 3, '#ffffff');
          g.px(tx + spec.torsoW - 3, ty + 2, '#ffffff'); g.px(tx + spec.torsoW - 4, ty + 3, '#ffffff');
          g.rect(23, ty + 4, 2, 2, '#ffffff');
          g.hline(tx + 1, ty + 7, spec.torsoW - 2, '#ffffff');
          g.rect(21, ty + 6, 6, 3, '#ffffff');
          g.px(22, ty + 9, '#cbd5e1');
          g.px(25, ty + 9, '#cbd5e1');
        } else {
          if (cfg.hoodieStrings) {
            g.roundBox(19, ty, 10, 5, clothDark, INK, 1);
            g.rect(20, ty + 1, 8, 3, cloth);
          } else if (!p.isKid) {
            g.hline(tx + 1, ty + th - 2, spec.torsoW - 2, clothDark);
          }
          if (cfg.backpackStraps) {
            g.roundBox(tx + 1, ty + 2, spec.torsoW - 2, 10, '#334155', INK, 1);
            g.rect(tx + 2, ty + 3, spec.torsoW - 4, 3, '#475569');
            g.hline(tx + 2, ty + 9, spec.torsoW - 4, '#1e293b');
          }
        }

        // 3. 腕＆手（背面：左腕=キャラの左、右腕=キャラの右）
        const armBaseY = ty + 2;
        const armOffL = isStepL ? -1 : (isStepR ? 1 : 0);
        const armOffR = isStepR ? -1 : (isStepL ? 1 : 0);
        const armH = p.isKid ? 6 : (p.isPortly ? 8 : 7);
        const sleeveCol = cfg.sleeveless ? skin : cloth;
        const sleeveShade = cfg.sleeveless ? skinShade : clothDark;

        const lax = spec.armX[0];
        const lay = armBaseY + armOffL;
        g.box(lax, lay, spec.armW, armH, sleeveCol, INK, 1);
        g.rect(lax + 1, lay + armH - 3, spec.armW - 2, 2, skin);
        g.px(lax + 1, lay + 1, sleeveShade);

        const rax = spec.armX[1];
        const ray = armBaseY + armOffR;
        g.box(rax, ray, spec.armW, armH, sleeveCol, INK, 1);
        g.rect(rax + 1, ray + armH - 3, spec.armW - 2, 2, skin);
        g.px(rax + 1, ray + 1, sleeveShade);

        // 後ろ姿では左右の持ち手が正面と入れ替わる（左手=lax, 右手=rax）
        if (cfg.handProp === 'bucket') {
          drawHandProp(g, 'bucket', lax, lay + armH - 2, 'up');
        } else if (cfg.handProp === 'clipboard') {
          drawHandProp(g, 'clipboard', rax, ray + armH - 2, 'up');
        } else if (cfg.handProp === 'fan') {
          drawHandProp(g, 'fan', rax, ray + armH - 2, 'up');
        }

        // 4. 背面マント（後ろ姿では背中を手前から覆う）
        if (cfg.cape) {
          const capeIn = shadeHex(p.capeColor, -18);
          const cw = spec.bellyW + 6;
          const cx = 24 - Math.floor(cw / 2);
          g.roundBox(cx, ty + 1, cw, 17, p.capeColor, INK, 1);
          g.vline(cx + 3, ty + 3, 12, capeIn);
          g.vline(cx + cw - 4, ty + 3, 12, capeIn);
          if (cfg.capeFur) {
            g.rect(cx + 2, ty, cw - 4, 3, '#f8fafc');
            g.px(cx + 4, ty + 1, '#1e293b');
            g.px(cx + cw - 5, ty + 1, '#1e293b');
          }
          if (cfg.highCollar) {
            g.rect(fx, fy + 6, fw, 4, INK);
            g.hline(fx + 1, fy + 7, fw - 2, '#dc2626');
          }
        }

        // 5. 首＆耳＆後頭部・髪
        g.rect(22, fy + 9, 4, 3, skinShade);
        if (!cfg.hideEars && hairStyle !== 'hood' && hairStyle !== 'long') {
          g.rect(fx - 1, fy + 4, 2, 4, INK);
          g.rect(fx, fy + 5, 1, 2, skinShade);
          g.rect(fx + fw - 1, fy + 4, 2, 4, INK);
          g.rect(fx + fw - 1, fy + 5, 1, 2, skinShade);
        }

        if (hairStyle === 'hood') {
          g.roundBox(fx, fy, fw, 12, hair, INK, 1);
          g.rect(fx + 1, fy + 1, fw - 2, 2, accent);
          g.rect(23, fy + 1, 2, 2, '#cbd5e1');
          g.rect(22, fy + 3, 2, 3, accent);
          g.rect(24, fy + 3, 2, 2, shadeHex(accent, -24));
          if (cfg.ninjaScarf) {
            g.rect(20, ty - 1, 8, 3, accent);
            g.rect(22 + sway, ty + 2, 4, 6, accent);
            g.rect(23 + sway, ty + 5, 3, 4, shadeHex(accent, -24));
          }
        } else if (hairStyle === 'balding') {
          g.roundBox(fx, hy + 1, fw, 12, skin, INK, 1);
          g.px(21, hy + 2, '#fffbeb');
          g.roundBox(hx, fy + 3, hw, 8, hair, INK, 1);
          g.hline(hx + 2, fy + 8, hw - 4, hairDark);
        } else if (hairStyle === 'long') {
          g.roundBox(hx, hy, hw, 24, hair, INK, 1);
          g.rect(hx + 1, hy + 2, hw - 2, 20, hair);
          g.rect(hx + 3, hy + 2, hw - 6, 2, hairHi);
          g.hline(hx + 2, hy + 9, hw - 4, hairHi);
          g.hline(hx + 2, hy + 21, hw - 4, hairDark);
        } else if (hairStyle === 'bob') {
          g.roundBox(hx, hy, hw, 17, hair, INK, 1);
          g.rect(hx + 3, hy + 2, hw - 6, 2, hairHi);
          g.hline(hx + 2, hy + 14, hw - 4, hairDark);
        } else {
          g.roundBox(hx, hy, hw, 15, hair, INK, 1);
          g.rect(hx + 3, hy + 2, hw - 6, 2, hairHi);
          g.hline(hx + 2, hy + 12, hw - 4, hairDark);
          if (hairStyle === 'spiky') {
            g.rect(20, hy - 1, 2, 2, hair);
            g.rect(24, hy - 2, 3, 3, hair);
            g.rect(hx + 2, hy + 13, 2, 2, hair);
            g.rect(hx + hw - 4, hy + 13, 2, 2, hair);
            if (cfg.streak) g.rect(22, hy + 3, 3, 7, cfg.streak);
          } else if (hairStyle === 'ponytail') {
            g.rect(22, fy + 4, 4, 2, accent);
            g.roundBox(22 + sway, fy + 6, 4, 10, hair, INK, 1);
            g.vline(23 + sway, fy + 7, 7, hairHi);
          } else if (hairStyle === 'updo') {
            g.roundBox(20, hy - 4, 8, 5, hair, INK, 1);
            g.rect(21, hy - 3, 6, 2, hairHi);
            g.rect(22, hy + 1, 4, 1, accent);
          }
        }

        // 6. 頭部アクセント（背面）
        if (hatType === 'cap') {
          const capCol = p.hatColor || cloth;
          g.roundBox(fx, hy - 2, fw, 7, capCol, INK, 1);
          g.rect(fx + 2, hy - 1, fw - 4, 2, shadeHex(capCol, 24));
          g.rect(21, hy + 3, 6, 2, hair);
          g.hline(21, hy + 2, 6, accent);
        } else if (hatType === 'helmet') {
          const hCol = p.hatColor || '#facc15';
          g.roundBox(fx - 1, hy - 2, fw + 2, 8, hCol, INK, 1);
          g.hline(20, hy - 1, 8, '#fef9c3');
          g.hline(fx + 2, hy + 4, fw - 4, shadeHex(hCol, -28));
        } else if (hatType === 'beret') {
          const bCol = p.hatColor || '#92400e';
          g.roundBox(fx - 1, hy - 2, fw, 7, bCol, INK, 1);
          g.px(24, hy - 3, INK);
        } else if (hatType === 'fedora') {
          const fCol = p.hatColor || '#5c371e';
          g.roundBox(fx + 1, hy - 4, fw - 2, 7, fCol, INK, 1);
          g.hline(fx + 2, hy + 1, fw - 4, accent);
          g.rect(fx - 3, hy + 2, fw + 6, 2, INK);
          g.hline(fx - 2, hy + 2, fw + 4, fCol);
        } else if (hatType === 'tophat') {
          g.roundBox(fx + 2, hy - 5, fw - 4, 7, '#1e293b', '#0f172a', 1);
          g.hline(fx + 3, hy, fw - 6, '#facc15');
          g.rect(fx - 3, hy + 1, fw + 6, 2, '#0f172a');
          g.hline(fx - 2, hy + 1, fw + 4, '#334155');
        } else if (hatType === 'crown') {
          g.rect(17, hy - 4, 14, 5, '#78350f');
          g.rect(18, hy - 3, 12, 3, '#facc15');
          g.rect(17, hy - 5, 3, 2, '#78350f'); g.px(18, hy - 4, '#facc15');
          g.rect(22, hy - 5, 4, 3, '#78350f'); g.rect(23, hy - 4, 2, 2, '#facc15');
          g.rect(28, hy - 5, 3, 2, '#78350f'); g.px(29, hy - 4, '#facc15');
          g.hline(18, hy, 12, '#b45309');
        } else if (hatType === 'tiara') {
          g.hline(fx + 2, hy, fw - 4, '#facc15');
        } else if (hatType === 'towel') {
          g.roundBox(17, hy - 3, 14, 5, '#ffffff', '#94a3b8', 1);
          g.hline(19, hy - 1, 10, '#e2e8f0');
        } else if (hatType === 'bandana') {
          const bdCol = p.hatColor || '#14b8a6';
          g.roundBox(fx, hy - 1, fw, 5, bdCol, INK, 1);
          g.rect(22, hy + 1, 4, 2, '#ffffff');
          g.rect(21, hy + 3, 2, 3, bdCol);
          g.rect(25, hy + 3, 2, 3, bdCol);
        }

        if (glassType === 'goggles') {
          g.hline(hx + 1, hy + 2, hw - 2, '#1e293b');
        }

        if (cfg.catEars) {
          g.hline(fx, hy + 1, fw, '#e11d48');
          g.rect(17, hy - 2, 2, 1, INK);
          g.rect(16, hy - 1, 4, 3, INK);
          g.rect(17, hy - 1, 2, 2, '#f97316');
          g.rect(29, hy - 2, 2, 1, INK);
          g.rect(28, hy - 1, 4, 3, INK);
          g.rect(29, hy - 1, 2, 2, '#fef3c7');
        }

        if (cfg.headphones) {
          g.hline(fx, hy - 1, fw, '#0f172a');
          g.box(fx - 3, fy, 4, 8, '#1e293b', '#020617', 1);
          g.rect(fx - 2, fy + 2, 2, 4, '#38bdf8');
          g.box(fx + fw - 1, fy, 4, 8, '#1e293b', '#020617', 1);
          g.rect(fx + fw, fy + 2, 2, 4, '#a855f7');
        }
      };

      const drawAngledArm = (g, sx, sy, armH, dxDir, sleeveCol, sleeveShade) => {
        if (dxDir === 0) {
          g.box(sx, sy, 3, armH, sleeveCol, INK, 1);
          g.px(sx + 1, sy + 1, sleeveShade);
          g.rect(sx + 1, sy + armH - 3, 1, 2, skin);
          return { handX: sx + 1, handY: sy + armH - 2 };
        }
        const midY = sy + Math.floor(armH / 2);
        const lowX = sx + dxDir;
        g.rect(sx, sy, 3, midY - sy + 1, INK);
        g.rect(lowX, midY, 3, armH - (midY - sy), INK);
        g.rect(sx + 1, sy + 1, 1, midY - sy, sleeveCol);
        g.px(sx + 1, sy + 1, sleeveShade);
        g.rect(lowX + 1, midY, 1, Math.max(1, armH - (midY - sy) - 3), sleeveCol);
        g.rect(lowX + 1, sy + armH - 3, 1, 2, skin);
        return { handX: lowX + 1, handY: sy + armH - 2 };
      };

      const drawRight = (g, frame) => {
        // frame: 0=stand, 1=手前脚が前・手前腕が後ろ, 2=奥脚が前・手前腕が前
        const bob = frame === 0 ? 0 : -1;
        const sway = frame === 1 ? 1 : (frame === 2 ? -1 : 0);

        const hy = spec.headY + bob;
        const fy = hy + 5;
        const fw = p.isPortly ? 15 : 14;
        const fx = 17;
        const hw = fw + 2;
        const hx = fx - 1;
        const ty = spec.torsoY + bob;
        const th = spec.torsoH;
        const tx = p.isPortly ? 18 : (p.isSolid ? 19 : 20);
        const tw = p.isPortly ? 11 : (p.isSolid ? 11 : (p.isFemale ? 8 : 9));
        const bx = p.isPortly ? 17 : tx;
        const bw = p.isPortly ? 14 : tw;

        // 1. 背面パーツ（左＝背中側に垂れる要素＋奥の腕）
        if (cfg.cape) {
          const capeIn = shadeHex(p.capeColor, -18);
          g.roundBox(tx - 6, ty + 1, 9, 17, capeIn, INK, 1);
          g.rect(tx - 5, ty + 2, 6, 13, p.capeColor);
          if (cfg.capeFur) {
            g.rect(tx - 4, ty, 8, 3, '#f8fafc');
            g.px(tx - 2, ty + 1, '#1e293b');
          }
          if (cfg.highCollar) {
            g.rect(fx + 1, fy + 6, 4, 6, INK);
            g.rect(fx + 2, fy + 7, 2, 4, '#dc2626');
          }
        }

        if (hairStyle === 'long') {
          g.roundBox(fx - 2, hy + 4, 7, 20, hairDark, INK, 1);
          g.rect(fx - 1, hy + 6, 5, 16, hair);
        } else if (hairStyle === 'ponytail') {
          g.roundBox(fx - 5, hy + 6 + (sway > 0 ? 1 : 0), 5, 8, hair, INK, 1);
          g.rect(fx - 1, hy + 6, 2, 2, accent);
        } else if (cfg.ninjaScarf) {
          const sLen = sway > 0 ? 5 : 7;
          g.rect(fx - sLen + 1, ty, sLen, 3, accent);
          g.rect(fx - sLen - 1, ty + 2, 4, 2, shadeHex(accent, -24));
        }

        // 奥腕（歩行時のみ胴体の前/後ろから覗かせる）
        const armBaseY = ty + 2;
        const armH = p.isKid ? 6 : (p.isPortly ? 8 : 7);
        const sleeveCol = cfg.sleeveless ? skin : cloth;
        const sleeveShade = cfg.sleeveless ? skinShade : clothDark;
        const armPivotX = tx + Math.floor(tw / 2) - 1;
        const frontBodyRight = p.isPortly ? (bx + bw) : (tx + tw);
        if (frame === 1) {
          // 手前腕は後ろなので奥腕が前(+X)へ覗く
          drawAngledArm(g, frontBodyRight - 2, armBaseY, armH, 1, shadeHex(sleeveCol, -24), shadeHex(sleeveCol, -36));
        } else if (frame === 2) {
          // 手前腕は前なので奥腕が後ろ(-X)へ覗く
          drawAngledArm(g, tx - 1, armBaseY, armH, -1, shadeHex(sleeveCol, -24), shadeHex(sleeveCol, -36));
        }

        // 2. 脚＆靴（奥脚 → 手前脚）
        const legTop = spec.legY + bob;
        const legCol = cfg.bareLegs ? skin : pants;
        const legShade = cfg.bareLegs ? skinShade : pantsDark;
        const backShoe = shadeHex(shoe, -22);
        const frontLegX = p.isPortly ? 26 : 25;
        const backLegX = 18;
        const standX = p.isPortly ? 22 : 21;

        if (outfit === 'kimono') {
          const hemX = frame === 0 ? tx : tx - 1;
          const hemW = frame === 0 ? tw + 1 : tw + 3;
          g.roundBox(hemX, ty + 9, hemW, 10, clothDark, INK, 1);
          g.rect(hemX + 1, ty + 10, hemW - 2, 7, cloth);
          g.vline(hemX + hemW - 3, ty + 10, 7, clothDark);
          const footCol = cfg.tabi ? '#f8fafc' : skin;
          if (frame === 0) {
            g.box(standX + 1, 40, 4, 4, footCol, INK, 1);
            g.rect(standX + 1, 42, 5, 2, '#92400e');
          } else {
            g.box(backLegX + 1, 40, 4, 4, shadeHex(footCol, -20), INK, 1);
            g.rect(backLegX + 1, 42, 4, 2, '#78350f');
            g.box(frontLegX - 1, 40, 4, 4, footCol, INK, 1);
            g.rect(frontLegX - 1, 42, 5, 2, '#92400e');
          }
        } else {
          if (frame === 0) {
            // 奥脚の縁チラ見せ＋手前脚
            g.box(standX + 2, legTop, 4, 44 - legTop, legShade, INK, 1);
            g.rect(standX + 2, 41, 5, 3, backShoe);
            g.box(standX, legTop, 4, 44 - legTop, legCol, INK, 1);
            g.rect(standX, 41, 5, 3, shoe);
            g.px(standX + 2, 41, shadeHex(shoe, 45));
          } else if (frame === 1) {
            // 奥脚(後ろ・左) → 手前脚(前・右)
            g.box(backLegX, legTop, 4, 43 - legTop, legShade, INK, 1);
            g.rect(backLegX, 40, 4, 3, backShoe);
            g.px(backLegX + 4, 42, backShoe);
            g.box(frontLegX, legTop, 4, 44 - legTop, legCol, INK, 1);
            g.rect(frontLegX, 41, 5, 3, shoe);
            g.px(frontLegX + 2, 41, shadeHex(shoe, 45));
          } else {
            // 奥脚(前・右) → 手前脚(後ろ・左)
            g.box(frontLegX, legTop, 4, 43 - legTop, legShade, INK, 1);
            g.rect(frontLegX, 40, 5, 3, backShoe);
            g.box(backLegX, legTop, 4, 44 - legTop, legCol, INK, 1);
            g.rect(backLegX, 41, 5, 3, shoe);
            g.px(backLegX + 2, 41, shadeHex(shoe, 45));
          }
        }

        // 3. 胴体（横向き）
        if (p.isPortly) {
          g.roundBox(tx, ty, tw, 4, cloth, INK, 1);
          g.roundBox(bx, ty + 2, bw, th - 2, cloth, INK, 1);
          g.rect(bx + 1, ty + 3, bw - 2, 2, clothHi);
          g.rect(bx + 1, ty + th - 4, bw - 2, 3, clothDark);
        } else if (p.isFemale && (outfit === 'dress' || outfit === 'skirt')) {
          g.roundBox(tx, ty, tw, 9, cloth, INK, 1);
          const skTop = ty + 7;
          const skW = tw + 4;
          const skX = tx - 2;
          g.roundBox(skX, skTop, skW, 8, p.skirtColor, INK, 1);
          g.vline(skX + 3, skTop + 2, 5, shadeHex(p.skirtColor, -24));
        } else {
          g.roundBox(tx, ty, tw, th, cloth, INK, 1);
          g.rect(tx + 1, ty + 1, tw - 2, 2, clothHi);
          g.rect(tx + 1, ty + th - 3, tw - 2, 2, clothDark);
        }

        // 横向き衣装ディテール
        const frontEdge = (p.isPortly ? bx + bw : tx + tw) - 1;
        if (outfit === 'suit') {
          g.rect(frontEdge - 2, ty + 1, 2, 5, '#ffffff');
          g.px(frontEdge - 1, ty + 3, accent);
          if (p.isPortly) {
            g.hline(bx + 1, ty + th - 3, bw - 2, '#1e293b');
            g.px(frontEdge - 1, ty + th - 3, '#facc15');
          }
          if (cfg.badge) g.px(frontEdge - 2, ty + 4, cfg.badge);
          if (cfg.bowtie) g.rect(frontEdge - 1, ty + 2, 2, 2, accent);
        } else if (outfit === 'work') {
          g.rect(frontEdge - 2, ty + 1, 2, 3, '#f8fafc');
          g.hline(tx + 1, ty + th - 3, tw - 2, '#1e293b');
          g.px(frontEdge - 1, ty + th - 3, accent);
        } else if (outfit === 'trench') {
          g.rect(frontEdge - 2, ty + 1, 2, 5, '#f8fafc');
          g.hline(tx + 1, ty + 7, tw - 2, clothDark);
          g.px(frontEdge - 1, ty + 7, accent);
        } else if (outfit === 'kimono') {
          g.rect(frontEdge - 2, ty + 1, 2, 3, '#ffffff');
          g.rect(tx + 1, ty + 6, tw - 2, 3, accent);
          const obiH = p.isFemale ? 5 : 4;
          g.roundBox(tx - 2, ty + 5, 3, obiH, accent, shadeHex(accent, -26), 1);
        } else if (outfit === 'racer') {
          g.vline(tx + Math.floor(tw / 2), ty + 2, th - 3, '#f8fafc');
          g.hline(tx + 1, ty + 7, tw - 2, '#f8fafc');
        } else if (outfit === 'royal') {
          g.rect(frontEdge - 2, ty + 1, 2, 4, '#f8fafc');
          g.hline(bx + 1, ty + 8, bw - 2, '#facc15');
        } else if (outfit === 'ninja') {
          g.hline(tx + 1, ty + 8, tw - 2, accent);
        } else if (outfit === 'apron') {
          g.hline(tx + 1, ty + 2, tw - 2, '#f8fafc');
          g.roundBox(frontEdge - 4, ty + 4, 4, th - 4, '#ffffff', '#cbd5e1', 1);
          g.hline(tx + 1, ty + 7, tw - 2, '#ffffff');
        } else {
          if (cfg.hoodieStrings) {
            g.roundBox(tx - 3, ty, 5, 5, clothDark, INK, 1);
            g.vline(frontEdge - 1, ty + 2, 4, '#f8fafc');
          }
          if (cfg.backpackStraps) {
            g.roundBox(tx - 5, ty + 2, 6, 10, '#334155', INK, 1);
            g.rect(tx - 4, ty + 3, 4, 3, '#475569');
            g.vline(tx + tw - 3, ty + 1, 6, '#334155');
          }
          if (!p.isKid && !(p.isFemale && (outfit === 'skirt' || outfit === 'dress'))) {
            g.hline(tx + 1, ty + th - 2, tw - 2, clothDark);
          }
        }

        // 4. 首＆頭部（横顔：右が前）
        g.rect(21, fy + 10, 4, 2, skinShade);
        const fh = 12;
        g.roundBox(fx, fy, fw, fh, skin, INK, 1);
        g.px(fx + 1, fy + fh - 2, INK);
        g.px(fx + fw - 2, fy + fh - 2, INK);
        g.hline(fx + 4, fy + fh - 2, fw - 7, skinShade);

        const eyeX = fx + fw - 5;
        const eyeY = fy + 5;
        const mouthY = fy + 9;

        if (hairStyle === 'hood') {
          g.roundBox(fx, fy, fw, fh, hair, INK, 1);
          g.rect(fx + fw - 6, fy + 4, 4, 4, skin);
          g.rect(eyeX, eyeY, 2, 2, eye);
          g.px(eyeX, eyeY, '#ffffff');
          g.rect(fx + 1, fy + 1, fw - 2, 2, accent);
        } else {
          if (cfg.sternEyes) {
            g.hline(eyeX, eyeY - 1, 2, hairDark);
            g.rect(eyeX, eyeY, 2, 2, eye);
            g.px(eyeX, eyeY, '#ffffff');
          } else if (cfg.kindEyes) {
            g.px(eyeX, eyeY - 1, hairDark);
            g.rect(eyeX, eyeY, 2, 3, eye);
            g.px(eyeX, eyeY, '#ffffff');
          } else {
            g.hline(eyeX, eyeY - 1, 2, hairDark);
            g.rect(eyeX, eyeY, 2, 3, eye);
            g.px(eyeX, eyeY, '#ffffff');
            if (p.isFemale || p.isKid) g.px(eyeX + 1, eyeY + 2, shadeHex(eye, 35));
          }

          if (!cfg.noBlush) {
            g.rect(eyeX - 2, eyeY + 3, 2, 1, '#fda4af');
          }

          if (beardType === 'full') {
            const bCol = p.beardColor || '#f8fafc';
            const bLen = cfg.longBeard ? 10 : 7;
            g.roundBox(eyeX - 2, mouthY - 1, 7, bLen, bCol, shadeHex(bCol, -36), 1);
            g.hline(eyeX, mouthY, 3, shadeHex(bCol, -18));
          } else if (beardType === 'stache') {
            const mCol = p.beardColor || hairDark;
            g.rect(eyeX - 1, mouthY - 1, 5, 2, mCol);
          } else {
            g.hline(eyeX + 1, mouthY, 2, cfg.smile ? '#ea580c' : '#c2410c');
            if (cfg.fangs) g.px(eyeX + 2, mouthY + 1, '#ffffff');
          }

          if (glassType === 'shades') {
            g.rect(eyeX - 1, eyeY, 4, 3, '#0f172a');
            g.px(eyeX, eyeY, '#475569');
            g.hline(fx + 5, eyeY + 1, Math.max(2, eyeX - fx - 6), '#1e293b');
            g.vline(fx + 5, eyeY + 2, 3, '#e2e8f0');
            g.px(fx + 5, eyeY + 4, '#38bdf8');
          } else if (glassType === 'round') {
            const rCol = p.glassColor || '#475569';
            g.rect(eyeX, eyeY, 2, 3, 'rgba(186,230,253,0.22)');
            g.hline(eyeX, eyeY - 1, 2, rCol);
            g.hline(eyeX, eyeY + 3, 2, rCol);
            g.vline(eyeX - 1, eyeY, 3, rCol);
            g.vline(eyeX + 2, eyeY, 3, rCol);
            g.hline(fx + 5, eyeY + 1, Math.max(2, eyeX - fx - 6), rCol);
          } else if (glassType === 'square') {
            const frameCol = p.glassColor || '#334155';
            g.hline(eyeX - 1, eyeY - 1, 4, frameCol);
            g.hline(eyeX - 1, eyeY + 3, 4, frameCol);
            g.vline(eyeX - 1, eyeY, 3, frameCol);
            g.vline(eyeX + 2, eyeY, 3, frameCol);
            g.hline(fx + 5, eyeY, Math.max(2, eyeX - fx - 6), frameCol);
          }

          // 横向き髪型（左側＝後頭部を覆う）
          if (hairStyle === 'balding') {
            g.roundBox(fx, hy + 1, fw, 4, skin, INK, 1);
            g.rect(fx + 1, hy + 2, fw - 2, 4, skin);
            g.px(fx + 5, hy + 2, '#fffbeb');
            g.roundBox(hx, hy + 3, 7, 9, hair, INK, 1);
          } else {
            g.roundBox(hx, hy, hw, 8, hair, INK, 1);
            g.rect(hx + 2, hy + 1, hw - 5, 2, hairHi);
            if (hairStyle === 'bob' || hairStyle === 'long') {
              g.roundBox(hx, hy + 4, 7, 13, hair, INK, 1);
              g.rect(hx + 1, fy, 7, 3, hair);
              g.rect(fx + 3, fy, fw - 4, 3, hair);
              g.vline(hx + 5, fy + 2, 8, hairDark);
            } else {
              g.roundBox(hx, hy + 4, 6, 9, hair, INK, 1);
              g.vline(hx + 4, hy + 6, 6, hairDark);
            }
            if (hairStyle === 'ponytail') {
              g.rect(fx - 1, hy + 6, 2, 2, accent);
            }
            if (hairStyle === 'spiky') {
              g.rect(hx + 3, hy - 1, 2, 2, hair);
              g.rect(hx + 7, hy - 2, 3, 3, hair);
              g.rect(fx + fw - 4, fy, 3, 3, hair);
              if (cfg.streak) g.rect(hx + 4, hy + 3, 3, 5, cfg.streak);
            } else if (hairStyle === 'parted') {
              g.rect(fx + 3, fy, fw - 4, 3, hair);
              g.px(fx + fw - 4, fy + 1, hairHi);
            } else if (hairStyle === 'swept') {
              g.rect(fx + 1, hy + 1, fw - 1, 4, hair);
              g.rect(fx + 2, fy, fw - 5, 2, hair);
            } else if (hairStyle === 'updo') {
              g.roundBox(hx + 2, hy - 4, 7, 5, hair, INK, 1);
              g.rect(hx + 3, hy - 3, 5, 2, hairHi);
              g.rect(fx + 3, fy, fw - 4, 3, hair);
            } else if (hairStyle !== 'bob' && hairStyle !== 'long') {
              g.rect(fx + 3, fy, fw - 4, 3, hair);
              g.rect(fx + fw - 4, fy + 2, 2, 2, hair);
            }
          }

          // 耳（横顔中央やや後ろ・髪の上）
          if (!cfg.hideEars && hairStyle !== 'long') {
            g.rect(fx + 4, fy + 4, 3, 4, INK);
            g.rect(fx + 5, fy + 5, 1, 2, skin);
          }
        }

        // 5. 手前の腕＆小道具（最前面で前後に振る）
        const frontArmDir = frame === 1 ? -1 : (frame === 2 ? 1 : 0);
        const handPos = drawAngledArm(g, armPivotX + frontArmDir, armBaseY, armH, frontArmDir, sleeveCol, sleeveShade);
        if (cfg.handProp) {
          drawHandProp(g, cfg.handProp, handPos.handX, handPos.handY, 'right');
        }

        // 6. 頭部アクセント（横向き）
        if (hatType === 'cap') {
          const capCol = p.hatColor || cloth;
          g.roundBox(fx - 1, hy - 2, fw + 1, 6, capCol, INK, 1);
          g.rect(fx + 1, hy - 1, fw - 3, 2, shadeHex(capCol, 24));
          g.rect(fx + fw - 4, hy + 2, 7, 2, INK);
          g.hline(fx + fw - 3, hy + 2, 5, accent);
        } else if (hatType === 'helmet') {
          const hCol = p.hatColor || '#facc15';
          g.roundBox(fx - 1, hy - 2, fw + 2, 7, hCol, INK, 1);
          g.hline(fx + 2, hy - 1, fw - 4, '#fef9c3');
          g.rect(fx + fw - 3, hy + 4, 6, 2, INK);
          g.hline(fx + fw - 2, hy + 4, 4, shadeHex(hCol, -28));
        } else if (hatType === 'beret') {
          const bCol = p.hatColor || '#92400e';
          g.roundBox(fx - 2, hy - 2, fw, 6, bCol, INK, 1);
          g.px(fx + 4, hy - 3, INK);
        } else if (hatType === 'fedora') {
          const fCol = p.hatColor || '#5c371e';
          g.roundBox(fx + 1, hy - 4, fw - 2, 7, fCol, INK, 1);
          g.hline(fx + 2, hy + 1, fw - 4, accent);
          g.rect(fx - 2, hy + 2, fw + 5, 2, INK);
          g.hline(fx - 1, hy + 2, fw + 3, fCol);
        } else if (hatType === 'tophat') {
          g.roundBox(fx + 2, hy - 5, fw - 4, 7, '#1e293b', '#0f172a', 1);
          g.hline(fx + 3, hy, fw - 6, '#facc15');
          g.rect(fx - 2, hy + 1, fw + 5, 2, '#0f172a');
          g.hline(fx - 1, hy + 1, fw + 3, '#334155');
        } else if (hatType === 'crown') {
          g.rect(fx + 1, hy - 4, fw - 2, 5, '#78350f');
          g.rect(fx + 2, hy - 3, fw - 4, 3, '#facc15');
          g.rect(fx + 1, hy - 5, 3, 2, '#78350f'); g.px(fx + 2, hy - 4, '#facc15');
          g.rect(fx + 6, hy - 5, 3, 3, '#78350f'); g.px(fx + 7, hy - 4, '#facc15');
          g.rect(fx + fw - 4, hy - 5, 3, 2, '#78350f'); g.px(fx + fw - 3, hy - 4, '#facc15');
          g.hline(fx + 2, hy, fw - 4, '#b45309');
          g.px(fx + fw - 4, hy - 2, '#ef4444');
        } else if (hatType === 'tiara') {
          g.rect(fx + fw - 7, hy - 2, 6, 3, '#facc15');
          g.px(fx + fw - 4, hy - 3, '#f43f5e');
        } else if (hatType === 'towel') {
          g.roundBox(fx + 1, hy - 3, fw - 2, 5, '#ffffff', '#94a3b8', 1);
          g.hline(fx + 3, hy - 1, fw - 6, '#e2e8f0');
        } else if (hatType === 'bandana') {
          const bdCol = p.hatColor || '#14b8a6';
          g.roundBox(fx - 1, hy - 1, fw + 1, 5, bdCol, INK, 1);
          g.hline(fx + 2, hy + 1, fw - 4, '#ffffff');
          g.rect(fx - 3, hy + 1, 3, 2, '#ffffff');
          g.rect(fx - 4, hy + 3, 3, 2, bdCol);
        }

        if (glassType === 'goggles') {
          g.hline(hx + 1, hy + 2, hw - 4, '#1e293b');
          g.box(eyeX - 1, hy + 1, 6, 4, '#38bdf8', '#0f172a', 1);
          g.px(eyeX, hy + 2, '#e0f2fe');
        }

        if (cfg.catEars) {
          g.hline(fx, hy + 1, fw, '#e11d48');
          // 奥耳(前寄り)・手前耳(中央)
          g.rect(fx + fw - 5, hy - 2, 2, 1, INK);
          g.rect(fx + fw - 6, hy - 1, 4, 3, INK);
          g.rect(fx + fw - 5, hy - 1, 2, 2, '#fef3c7');
          g.rect(fx + 4, hy - 2, 2, 1, INK);
          g.rect(fx + 3, hy - 1, 4, 3, INK);
          g.rect(fx + 4, hy - 1, 2, 2, '#f97316');
          g.px(fx + 5, hy, '#fda4af');
        }

        if (cfg.headphones) {
          g.rect(fx + 2, hy - 1, 5, 2, '#0f172a');
          g.rect(fx + 3, hy, 3, 6, '#0f172a');
          g.box(fx + 2, fy, 5, 8, '#1e293b', '#020617', 1);
          g.rect(fx + 3, fy + 2, 3, 4, '#38bdf8');
        }
      };

      // 4方向 × 3フレーム登録
      [0, 1, 2].forEach(frame => {
        const downMode = frame === 0 ? 'stand' : (frame === 1 ? 'stepL' : 'stepR');
        registerCanvasAsset(`${idPrefix}_down_${frame}`, 48, 48, (g) => drawDown(g, downMode));
        registerCanvasAsset(`${idPrefix}_up_${frame}`, 48, 48, (g) => drawUp(g, frame));
        registerCanvasAsset(`${idPrefix}_right_${frame}`, 48, 48, (g) => drawRight(g, frame));
        registerMirroredX(`${idPrefix}_left_${frame}`, `${idPrefix}_right_${frame}`);
      });

      // 既存互換エイリアス（オフィス・依頼立ち絵・ロゴ横マスコット等の定位置待機用）
      const downStand = registry.get(`${idPrefix}_down_0`);
      if (downStand) registry.set(`${idPrefix}_0`, downStand);
      registerCanvasAsset(`${idPrefix}_1`, 48, 48, (g) => drawDown(g, 'idle1'));
    }

    function makeKid(idPrefix, cfg) {
      const c = typeof cfg === 'string'
        ? { cloth: cfg, clothDark: arguments[2], hair: arguments[3] }
        : cfg;
      makePerson(idPrefix, {
        body: 'kid',
        outfit: c.outfit || 'casual',
        hairStyle: c.hairStyle || 'short',
        hatType: c.hatType || null,
        hatColor: c.hatColor || null,
        cloth: c.cloth || '#f97316',
        clothDark: c.clothDark || '#c2410c',
        hair: c.hair || '#451a03',
        pants: c.pants || '#334155',
        accent: c.accent || '#ffffff',
        bareLegs: c.bareLegs || false,
        smile: true
      });
    }

    // --- 一般客（普通な人は普通のシルエット＋色バリエーション）---
    makePerson('char_casual_blue',     { body: 'slim',   outfit: 'casual', hairStyle: 'spiky',  cloth: '#3b82f6', clothDark: '#1d4ed8', hair: '#451a03', pants: '#475569', accent: '#f8fafc', hoodieStrings: true });
    makePerson('char_casual_green',    { body: 'slim',   outfit: 'casual', hairStyle: 'short',  cloth: '#16a34a', clothDark: '#15803d', hair: '#1e293b', pants: '#78716c', accent: '#fef3c7' });
    makePerson('char_casual_beige',    { body: 'slim',   outfit: 'casual', hairStyle: 'parted', cloth: '#d97706', clothDark: '#b45309', hair: '#78350f', pants: '#1e293b', accent: '#f8fafc' });

    makePerson('char_casual_pink',     { body: 'female', outfit: 'skirt',  hairStyle: 'bob',    cloth: '#ec4899', clothDark: '#be185d', skirtColor: '#334155', hair: '#78350f', accent: '#fce7f3', bareLegs: true, smile: true });
    makePerson('char_casual_lavender', { body: 'female', outfit: 'skirt',  hairStyle: 'long',   cloth: '#a855f7', clothDark: '#7e22ce', skirtColor: '#475569', hair: '#451a03', accent: '#faf5ff', bareLegs: true });
    makePerson('char_casual_mint',     { body: 'female', outfit: 'casual', hairStyle: 'ponytail', cloth: '#14b8a6', clothDark: '#0f766e', hair: '#451a03', pants: '#d6d3d1', accent: '#ffffff' });

    makePerson('char_suit',            { body: 'slim',   outfit: 'suit',   hairStyle: 'parted', cloth: '#334155', clothDark: '#1e293b', hair: '#0f172a', pants: '#1e293b', accent: '#ef4444' });
    makePerson('char_suit_gray',       { body: 'slim',   outfit: 'suit',   hairStyle: 'short',  cloth: '#64748b', clothDark: '#475569', hair: '#1e293b', pants: '#334155', accent: '#38bdf8' });

    makePerson('char_worker',          { body: 'slim',   outfit: 'casual', hairStyle: 'short',  cloth: '#10b981', clothDark: '#047857', hair: '#451a03', pants: '#475569', accent: '#fef08a', glassType: 'round' });
    makePerson('char_cafe',            { body: 'female', outfit: 'skirt',  hairStyle: 'bob',    cloth: '#f59e0b', clothDark: '#b45309', skirtColor: '#78350f', hair: '#78350f', accent: '#fffbeb', hatType: 'beret', hatColor: '#92400e', bareLegs: true });
    makePerson('char_wa',              { body: 'female', outfit: 'kimono', hairStyle: 'updo',   cloth: '#7c3aed', clothDark: '#5b21b6', hair: '#0f172a', accent: '#fde047', tabi: true });
    makePerson('char_wa_indigo',       { body: 'slim',   outfit: 'kimono', hairStyle: 'short',  cloth: '#1e40af', clothDark: '#1e3a8a', hair: '#0f172a', accent: '#d97706', tabi: true });

    makeKid('char_kid_1', { cloth: '#f97316', clothDark: '#c2410c', hair: '#451a03', hatType: 'cap', hatColor: '#ef4444', pants: '#334155', hairStyle: 'spiky' });
    makeKid('char_kid_2', { cloth: '#eab308', clothDark: '#a16207', hair: '#78350f', hairStyle: 'bob', pants: '#475569', bareLegs: true });
    makeKid('char_kid_3', { cloth: '#38bdf8', clothDark: '#0284c7', hair: '#1e293b', hairStyle: 'short', pants: '#1e293b' });

    makePerson('char_minimal',         { body: 'slim',   outfit: 'casual', hairStyle: 'short',  cloth: '#84cc16', clothDark: '#4d7c0f', hair: '#1e293b', pants: '#475569', accent: '#f8fafc', backpackStraps: true });
    makePerson('char_fashion',         { body: 'female', outfit: 'trench', hairStyle: 'bob',    cloth: '#db2777', clothDark: '#9d174d', hair: '#78350f', pants: '#1e293b', accent: '#fef08a', glassType: 'round' });
    makePerson('char_senior_m',        { body: 'solid',  outfit: 'casual', hairStyle: 'balding', cloth: '#64748b', clothDark: '#475569', hair: '#e2e8f0', pants: '#334155', accent: '#cbd5e1', beardType: 'stache', kindEyes: true });
    makePerson('char_senior_f',        { body: 'female', outfit: 'skirt',  hairStyle: 'updo',   cloth: '#9333ea', clothDark: '#6b21a8', skirtColor: '#475569', hair: '#e2e8f0', accent: '#fef3c7', kindEyes: true });

    // --- 属性がはっきりしている特注・VIP・ネタ客（シルエット・小道具を強調）---
    makePerson('char_vip',           { body: 'portly', outfit: 'suit',   hairStyle: 'swept',  cloth: '#b45309', clothDark: '#78350f', clothHi: '#f59e0b', hair: '#e2e8f0', pants: '#1e293b', accent: '#9333ea', hatType: 'tophat', glassType: 'round', glassColor: '#b45309', beardType: 'full', beardColor: '#f8fafc', badge: '#facc15' });
    makePerson('char_lady_vip',      { body: 'female', outfit: 'dress',  hairStyle: 'updo',   cloth: '#be185d', clothDark: '#831843', skirtColor: '#9f1239', hair: '#facc15', accent: '#fef08a', cape: true, capeColor: '#f8fafc', capeFur: true, hatType: 'tiara', smile: true });
    makePerson('char_sp',            { body: 'solid',  outfit: 'suit',   hairStyle: 'short',  cloth: '#0f172a', clothDark: '#020617', hair: '#020617', pants: '#020617', accent: '#1e293b', noBlush: true, glassType: 'shades', badge: '#38bdf8' });

    makePerson('char_ninja',         { body: 'slim',   outfit: 'ninja',  hairStyle: 'hood',   ninjaScarf: true, cloth: '#1e1b4b', clothDark: '#0f172a', hair: '#0f172a', pants: '#0f172a', accent: '#dc2626', noBlush: true, hideEars: true, sternEyes: true });
    makePerson('char_vampire',       { body: 'slim',   outfit: 'royal',  hairStyle: 'swept',  cloth: '#18181b', clothDark: '#09090b', skin: '#e2e8f0', hair: '#0f172a', pants: '#09090b', accent: '#dc2626', eye: '#ef4444', noBlush: true, cape: true, capeColor: '#7f1d1d', highCollar: true, widowPeak: true, fangs: true, sternEyes: true });
    makePerson('char_king',          { body: 'portly', outfit: 'royal',  hairStyle: 'swept',  cloth: '#dc2626', clothDark: '#991b1b', hair: '#facc15', pants: '#7f1d1d', accent: '#fef08a', hatType: 'crown', cape: true, capeColor: '#991b1b', capeFur: true, beardType: 'stache', beardColor: '#b45309' });
    makePerson('char_sennin',        { body: 'slim',   outfit: 'kimono', hairStyle: 'updo',   cloth: '#16a34a', clothDark: '#14532d', hair: '#f8fafc', accent: '#fde047', beardType: 'full', beardColor: '#f8fafc', longBeard: true, kindEyes: true, handProp: 'fan', tabi: true });

    makePerson('char_sento',         { body: 'solid',  outfit: 'kimono', hairStyle: 'balding', cloth: '#0ea5e9', clothDark: '#0369a1', hair: '#451a03', accent: '#facc15', hatType: 'towel', smile: true, handProp: 'bucket' });
    makePerson('char_toilet_critic', { body: 'slim',   outfit: 'trench', hairStyle: 'parted', cloth: '#f8fafc', clothDark: '#cbd5e1', hair: '#334155', pants: '#334155', accent: '#3b82f6', glassType: 'square', bowtie: true, handProp: 'clipboard' });
    makePerson('char_mystery',       { body: 'slim',   outfit: 'trench', hairStyle: 'parted', cloth: '#92400e', clothDark: '#5c371e', hair: '#1e293b', pants: '#451a03', accent: '#dc2626', hatType: 'fedora', hatColor: '#78350f', glassType: 'round', sternEyes: true });

    // A-3 DX限定 特注客4名
    makePerson('char_streamer',      { body: 'slim',   outfit: 'casual', hairStyle: 'spiky',  cloth: '#1e293b', clothDark: '#0f172a', hair: '#0ea5e9', streak: '#a855f7', pants: '#0f172a', accent: '#a855f7', headphones: true, hoodieStrings: true });
    makePerson('char_catlover',      { body: 'female', outfit: 'skirt',  hairStyle: 'long',   cloth: '#fb7185', clothDark: '#e11d48', skirtColor: '#78350f', hair: '#78350f', accent: '#fef3c7', catEars: true, catCharm: true, bareLegs: true, smile: true });
    makePerson('char_racer',         { body: 'slim',   outfit: 'racer',  hairStyle: 'spiky',  cloth: '#dc2626', clothDark: '#991b1b', hair: '#451a03', pants: '#991b1b', accent: '#f8fafc', glassType: 'goggles', noBlush: true, sternEyes: true });
    makePerson('char_housepro',      { body: 'female', outfit: 'apron',  hairStyle: 'bob',    cloth: '#14b8a6', clothDark: '#0f766e', hair: '#451a03', pants: '#334155', accent: '#ffffff', hatType: 'bandana', hatColor: '#0d9488', smile: true });

    // --- オフィス社長（ランク昇格とともにスリム青年 → 貫禄のある恰幅良い社長おじさんへ成長！）---
    makePerson('boss_0', { body: 'slim',   outfit: 'work', hairStyle: 'spiky',  cloth: '#3b82f6', clothDark: '#1d4ed8', hair: '#1e293b', pants: '#334155', accent: '#fde047', hatType: 'cap', hatColor: '#eab308', smile: true });
    makePerson('boss_1', { body: 'solid',  outfit: 'suit', hairStyle: 'parted', cloth: '#1e3a8a', clothDark: '#172554', hair: '#0f172a', pants: '#0f172a', accent: '#ef4444', badge: '#facc15', beardType: 'stache', beardColor: '#1e293b' });
    makePerson('boss_2', { body: 'portly', outfit: 'suit', hairStyle: 'swept',  cloth: '#1e293b', clothDark: '#0f172a', clothHi: '#334155', hair: '#475569', hairHi: '#94a3b8', pants: '#0f172a', accent: '#facc15', glassType: 'square', glassColor: '#b45309', badge: '#fde047', beardType: 'stache', beardColor: '#475569' });

    // --- オフィススタッフ（4職種グループ）---
    makePerson('staff_field',   { body: 'slim',   outfit: 'work',   hairStyle: 'short',  cloth: '#0284c7', clothDark: '#0369a1', hair: '#451a03', pants: '#334155', accent: '#facc15', hatType: 'helmet', hatColor: '#facc15', handProp: 'clipboard' });
    makePerson('staff_design',  { body: 'slim',   outfit: 'casual', hairStyle: 'spiky',  cloth: '#7c3aed', clothDark: '#5b21b6', hair: '#78350f', pants: '#1e293b', accent: '#e0e7ff', glassType: 'round' });
    makePerson('staff_sales',   { body: 'female', outfit: 'skirt',  hairStyle: 'bob',    cloth: '#e11d48', clothDark: '#be123c', skirtColor: '#1e293b', hair: '#451a03', accent: '#ffffff', bareLegs: true, smile: true });
    makePerson('staff_finance', { body: 'slim',   outfit: 'suit',   hairStyle: 'parted', cloth: '#334155', clothDark: '#1e293b', hair: '#0f172a', pants: '#0f172a', accent: '#38bdf8', glassType: 'square' });
  }

  /* ============================================================
     4. オフィス画面専用アセット (48x48 / 72x48 / 84x48 / 96x48 / 144x48 / 96x96)
  ============================================================ */
  function registerOfficeAssets() {
    const INK = '#1e293b';
    const SLATE_LN = '#475569';
    const WOOD_DK = '#5c371e';
    const WOOD_MD = '#9c5d33';
    const WOOD_LT = '#d49a6a';
    const WOOD_HI = '#f0c8a0';

    // オフィス床タイル (24x24: 低コントラスト)
    registerCanvasAsset('floor_office_blue', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#dbeafe');
      g.hline(0, 11, 24, '#cfe3fc'); g.hline(0, 23, 24, '#cfe3fc');
      g.vline(11, 0, 24, '#cfe3fc'); g.vline(23, 0, 24, '#cfe3fc');
      g.px(4, 4, '#eff6ff'); g.px(16, 16, '#eff6ff');
    });
    registerCanvasAsset('floor_office_studio', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e7d7c1');
      for (let y = 5; y < 24; y += 6) g.hline(0, y, 24, '#dbc6aa');
      g.vline(10, 0, 6, '#dbc6aa'); g.vline(18, 12, 6, '#dbc6aa');
    });
    registerCanvasAsset('floor_office_vip', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#e11d48');
      g.rect(1, 0, 22, 24, '#be123c');
      g.vline(2, 0, 24, '#fbbf24');
      g.vline(21, 0, 24, '#fbbf24');
      g.rect(4, 2, 16, 20, '#9f1239');
    });
    // 来客ロビー用 石目タイル（Rank 3–4）
    registerCanvasAsset('floor_office_lobby', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#f1f5f9');
      g.hline(0, 11, 24, '#e2e8f0'); g.hline(0, 23, 24, '#e2e8f0');
      g.vline(11, 0, 12, '#e2e8f0'); g.vline(23, 12, 12, '#e2e8f0');
      g.px(4, 4, '#ffffff'); g.px(16, 16, '#ffffff');
    });
    // 本社ロビー用 大理石タイル（Rank 5）
    registerCanvasAsset('floor_office_marble', 24, 24, (g) => {
      g.rect(0, 0, 24, 24, '#f8fafc');
      g.rect(1, 1, 10, 10, '#f3f1ec');
      g.rect(13, 13, 10, 10, '#f3f1ec');
      g.hline(0, 11, 24, '#e2e8f0'); g.hline(0, 23, 24, '#e2e8f0');
      g.vline(11, 0, 24, '#e2e8f0'); g.vline(23, 0, 24, '#e2e8f0');
      g.px(3, 5, '#e7e5e4'); g.px(17, 18, '#e7e5e4');
      g.px(19, 4, '#ffffff'); g.px(6, 19, '#ffffff');
    });

    // --- 2.5D 共通ヘルパ：南向き机用モニタ背面（案B：整合性重視）＆側面モニタ ---
    const drawMonitorBack = (g, x, y, w, h, active, caseCol = '#334155', edgeCol = '#64748b') => {
      // 稼働時：奥側（北側キーボード面）にごく控えめな青光り反射だけ漏らす
      if (active) {
        g.rect(x + 2, y - 2, Math.max(4, w - 4), 2, 'rgba(56, 189, 248, 0.34)');
      }
      // スタンド台座（天板に接地）＋支柱
      const px = Math.round(x + w * 0.5) - 2;
      g.rect(px - 2, y + h, 8, 2, '#1e293b');
      g.rect(px, y + h - 3, 4, 4, '#475569');
      // モニタ背面ケース（プレイヤー側に見える背中）
      g.roundBox(x, y, w, h, caseCol, INK, 1);
      g.hline(x + 1, y + 1, w - 2, edgeCol); // 上縁ベゼルハイライト
      g.hline(x + 3, y + 3, Math.max(2, w - 6), '#1e293b'); // 放熱スリット
      // 中央シルバーエンブレム
      g.rect(Math.round(x + w * 0.5) - 1, Math.round(y + h * 0.5), 2, 2, '#cbd5e1');
    };
    const drawSideMonitorEast = (g, x, y, h, active) => {
      // 社員が西に座り東を向く → モニタは東側で西向き（背面が東・薄く画面光が西）
      if (active) {
        g.rect(x - 2, y + 1, 2, h - 2, 'rgba(56, 189, 248, 0.55)');
      }
      g.rect(x + 1, y + h - 2, 5, 3, '#1e293b'); // 台座
      g.rect(x + 2, y + 4, 3, Math.max(2, h - 6), '#475569'); // 支柱
      g.box(x, y, 5, h, '#334155', INK, 1); // 側面フレーム＆背面
      g.vline(x + 1, y + 1, Math.max(1, h - 2), active ? '#38bdf8' : '#64748b'); // 西側の細い画面縁
      g.vline(x + 3, y + 2, Math.max(1, h - 4), '#475569'); // 背面エッジ
    };

    // --- 社長デスク 4段階（統一2.5D：明るい天板＋南側幕板・袖引出立面＋モニタ背面）---
    // Rank 1 (72x48, w=1.5): 温かい木の作業机（図面・赤電卓・ペン立て・南面袖引出）
    registerCanvasAsset('off_desk_boss_0', 72, 48, (g) => {
      g.shadow(4, 39, 64, 4);
      // 本体外枠（天板 y=11..28 / 南面幕板・引出 y=29..39）
      g.roundBox(4, 11, 64, 29, WOOD_MD, WOOD_DK, 2);
      g.rect(6, 13, 60, 15, WOOD_HI);          // 天板（明るい上面）
      g.hline(6, 27, 60, '#f5d7b5');           // 天板手前リップ光沢
      g.rect(6, 28, 60, 2, WOOD_LT);           // 天板厚みエッジ
      g.rect(6, 30, 60, 8, WOOD_MD);           // 南側：幕板（正面パネル。引き出し・足元は北向き）
      g.rect(6, 30, 4, 8, WOOD_LT);            // 左脚フレーム
      g.rect(62, 30, 4, 8, WOOD_LT);           // 右脚フレーム
      g.box(12, 31, 48, 5, '#8c522b', WOOD_DK, 1); // 化粧パネル枠
      g.hline(10, 37, 52, WOOD_DK);            // 下端影・巾木ライン
      // 天板小物
      g.box(9, 14, 23, 11, '#f8fafc', '#64748b', 1); // 青焼き図面
      g.hline(12, 17, 15, '#38bdf8');
      g.rect(14, 20, 10, 3, '#bae6fd');
      g.roundBox(35, 16, 8, 7, '#ef4444', '#991b1b'); // 赤い電卓
      g.px(37, 18, '#fef08a');
      g.roundBox(53, 14, 6, 6, '#1e293b', '#0f172a'); // ペン立て
      g.px(55, 12, '#ef4444'); g.px(57, 12, '#facc15');
      g.rect(49, 21, 12, 5, '#fef3c7'); // メモ束
    });

    // Rank 2 (72x48, w=1.5): 事務社長デスク＋2.5Dモニタ背面＋決裁書類
    registerCanvasAsset('off_desk_boss_1', 72, 48, (g) => {
      g.shadow(4, 39, 64, 4);
      g.roundBox(4, 11, 64, 29, '#94a3b8', SLATE_LN, 2);
      g.rect(6, 13, 60, 15, '#f1f5f9');        // 明るい天板
      g.hline(6, 27, 60, '#ffffff');
      g.rect(6, 28, 60, 2, '#cbd5e1');         // 天板厚み
      g.rect(6, 30, 60, 8, '#cbd5e1');         // 南側：スチール幕板（引き出し・足元は北向き）
      g.rect(6, 30, 4, 8, '#64748b');          // 左脚フレーム
      g.rect(62, 30, 4, 8, '#64748b');         // 右脚フレーム
      g.rect(12, 31, 48, 5, '#94a3b8');        // 中央幕板パネル
      g.hline(12, 33, 48, '#cbd5e1');          // 装飾リブ溝
      g.hline(10, 37, 52, '#475569');          // 下端影ライン
      // 決裁書類・金ペン皿（天板奥〜中）
      g.roundBox(36, 15, 11, 8, '#fef3c7', '#d97706');
      g.rect(38, 18, 5, 2, '#ef4444');
      g.roundBox(53, 15, 7, 4, '#facc15', '#a16207');
      // 案B：南側エッジ寄りに背面を見せるワイドモニタ
      drawMonitorBack(g, 10, 16, 22, 10, true, '#334155', '#94a3b8');
    });

    // Rank 3 (96x48, w=2.0): 駅前オフィス ワイド社長デスク＋袖キャビネット正面＋モニタ背面
    registerCanvasAsset('off_desk_boss_1_wide', 96, 48, (g) => {
      g.shadow(4, 40, 88, 4);
      g.roundBox(4, 11, 88, 30, '#94a3b8', '#334155', 2);
      g.rect(6, 13, 84, 16, '#f1f5f9');        // 明るい天板
      g.hline(6, 28, 84, '#ffffff');
      g.rect(6, 29, 84, 2, '#cbd5e1');         // 天板厚み
      g.rect(6, 31, 84, 8, '#cbd5e1');         // 南側：スチール幕板（引き出し・足元は北向き）
      g.rect(6, 31, 5, 8, '#64748b');          // 左脚フレーム
      g.rect(85, 31, 5, 8, '#64748b');         // 右脚フレーム
      g.rect(13, 32, 70, 5, '#94a3b8');        // 化粧幕板パネル
      g.hline(13, 34, 70, '#cbd5e1');          // 装飾リブ溝
      g.hline(11, 38, 74, '#475569');          // 下端影ライン
      // 天板小物
      g.roundBox(45, 16, 15, 9, '#fef3c7', '#d97706');
      g.rect(48, 19, 7, 2, '#ef4444');
      g.roundBox(71, 15, 10, 5, '#facc15', '#a16207');
      g.roundBox(68, 22, 16, 5, '#ffffff', '#64748b'); // 銘板
      g.rect(71, 24, 9, 1, '#0f172a');
      drawMonitorBack(g, 13, 16, 24, 11, true, '#334155', '#94a3b8');
    });

    // Rank 4-5 (96x48, w=2.0): 重厚マホガニー重役デスク（統一2.5D立面＋真鍮トリム＋モニタ背面）
    registerCanvasAsset('off_desk_boss_2', 96, 48, (g) => {
      g.shadow(5, 40, 86, 4);
      g.roundBox(5, 11, 86, 30, '#7c2d12', '#451a03', 2);
      g.rect(7, 13, 82, 16, '#b45309');        // 明るいマホガニー天板
      g.rect(9, 14, 78, 14, '#9a3412');
      g.rect(28, 16, 30, 10, '#1e293b');       // 黒レザーデスクマット
      g.hline(7, 28, 82, '#d97706');           // 天板前エッジハイライト
      g.rect(7, 29, 82, 2, '#92400e');         // 天板厚み
      g.rect(7, 31, 82, 8, '#7c2d12');         // 重厚な南側正面パネル
      // パネル装飾枠（真鍮アクセント）
      g.box(11, 32, 20, 6, '#5c1f09', '#d4af37', 1);
      g.box(35, 32, 26, 6, '#5c1f09', '#d4af37', 1);
      g.box(65, 32, 20, 6, '#5c1f09', '#d4af37', 1);
      // 天板小物
      g.roundBox(41, 17, 14, 8, '#fef3c7', '#d97706');
      g.roundBox(61, 15, 10, 7, '#facc15', '#a16207');
      g.roundBox(68, 22, 15, 5, '#ffffff', '#64748b');
      g.rect(71, 24, 9, 1, '#0f172a');
      drawMonitorBack(g, 13, 15, 22, 11, true, '#1e293b', '#64748b');
    });

    // 社長デスク足元ラグ（司令塔演出用）
    registerCanvasAsset('off_boss_rug_warm', 96, 56, (g) => {
      g.roundBox(2, 4, 92, 48, '#d97706', '#92400e', 2);
      g.rect(5, 7, 86, 42, '#fde68a');
      g.rect(8, 10, 80, 36, '#fef3c7');
    });
    registerCanvasAsset('off_boss_rug_blue', 96, 56, (g) => {
      g.roundBox(2, 4, 92, 48, '#38bdf8', '#1e3a8a', 2);
      g.rect(5, 7, 86, 42, '#dbeafe');
      g.rect(8, 10, 80, 36, '#eff6ff');
    });
    registerCanvasAsset('off_boss_rug_vip', 112, 60, (g) => {
      g.roundBox(2, 4, 108, 52, '#facc15', '#881337', 2);
      g.rect(5, 7, 102, 46, '#be123c');
      g.rect(9, 11, 94, 38, '#9f1239');
    });
    // モダンエグゼクティブラグ（ダークネイビー＆シャンパン細線）
    registerCanvasAsset('off_boss_rug_exec', 112, 60, (g) => {
      g.roundBox(2, 4, 108, 52, '#334155', '#1e293b', 2);
      g.rect(5, 7, 102, 46, '#475569');
      g.rect(7, 9, 98, 42, '#334155');
      g.hline(9, 10, 94, '#d4af37');
      g.hline(9, 49, 94, '#d4af37');
      g.rect(9, 12, 94, 36, '#1e293b');
    });
    // 来客応接ラウンジ用 サンドベージュラグ
    registerCanvasAsset('off_lounge_rug', 112, 84, (g) => {
      g.roundBox(2, 3, 108, 78, '#cbd5e1', '#94a3b8', 2);
      g.rect(5, 6, 102, 72, '#e2e8f0');
      g.rect(8, 9, 96, 66, '#ebe7df');
    });

    // --- スタッフデスク（統一2.5D：天板＋南側幕板・引出正面＋案Bモニタ背面）---
    function makeStaffDeskSet(prefix, w, mode) {
      ['empty', '1', '2', '3'].forEach(tier => {
        registerCanvasAsset(`${prefix}_${tier}`, w, 48, (g) => {
          const isEmpty = tier === 'empty';
          const pad = 4;
          const dw = w - pad * 2;
          g.shadow(pad, 39, dw, 4);

          if (mode === 'pro') {
            g.roundBox(pad, 12, dw, 28, '#94a3b8', '#334155', 2);
            g.rect(pad + 2, 14, dw - 4, 15, '#f8fafc');
            g.hline(pad + 2, 28, dw - 4, '#ffffff');
            g.rect(pad + 2, 29, dw - 4, 2, '#cbd5e1');
            g.rect(pad + 2, 31, dw - 4, 7, '#cbd5e1'); // 南側：フラット幕板（引き出し・足元は北向き）
            g.rect(pad + 2, 31, 4, 7, '#64748b');      // 左脚
            g.rect(w - pad - 6, 31, 4, 7, '#64748b');  // 右脚
            g.rect(pad + 8, 32, dw - 16, 4, '#94a3b8');
            g.hline(pad + 6, 37, dw - 12, '#475569');  // 下端影
            // 左袖ワークマット
            g.roundBox(pad + 3, 16, 12, 9, '#dbeafe', '#3b82f6');
            if (isEmpty) {
              drawMonitorBack(g, Math.round(w * 0.34), 17, 22, 9, false, '#475569', '#94a3b8');
              g.roundBox(Math.round(w * 0.41), 39, 16, 5, '#64748b', SLATE_LN);
            } else {
              if (tier === '3' || tier === '2') {
                drawMonitorBack(g, 21, 17, 17, 9, true, '#1e293b', '#64748b');
                drawMonitorBack(g, 41, 17, 17, 9, true, '#1e293b', '#64748b');
              } else {
                drawMonitorBack(g, 28, 17, 22, 9, true, '#334155', '#94a3b8');
              }
              if (tier === '3') g.roundBox(w - 15, 16, 6, 8, '#16a34a', '#14532d');
            }
          } else if (mode === 'mid') {
            g.roundBox(pad, 13, dw, 27, '#94a3b8', '#475569', 2);
            g.rect(pad + 2, 15, dw - 4, 14, '#f8fafc');
            g.hline(pad + 2, 28, dw - 4, '#ffffff');
            g.rect(pad + 2, 29, dw - 4, 2, '#cbd5e1');
            g.rect(pad + 2, 31, dw - 4, 7, '#cbd5e1'); // 南側：フラット幕板（引き出し・足元は北向き）
            g.rect(pad + 2, 31, 4, 7, '#64748b');
            g.rect(w - pad - 6, 31, 4, 7, '#64748b');
            g.rect(pad + 8, 32, dw - 16, 4, '#94a3b8');
            g.hline(pad + 6, 37, dw - 12, '#475569');
            if (isEmpty) {
              drawMonitorBack(g, 18, 17, 20, 9, false, '#475569', '#94a3b8');
              g.roundBox(26, 39, 14, 5, '#64748b', SLATE_LN);
            } else {
              drawMonitorBack(g, 12, 17, 18, 9, true, '#334155', '#94a3b8');
              if (tier === '3') drawMonitorBack(g, 33, 17, 15, 9, true, '#334155', '#94a3b8');
              else g.roundBox(34, 18, 11, 7, '#ffffff', '#64748b');
              g.rect(52, 18, 5, 5, '#d97706');
            }
          } else {
            g.roundBox(pad + 1, 14, dw - 2, 26, '#94a3b8', '#64748b', 2);
            g.rect(pad + 3, 16, dw - 6, 13, '#f8fafc');
            g.hline(pad + 3, 28, dw - 6, '#ffffff');
            g.rect(pad + 3, 29, dw - 6, 2, '#cbd5e1');
            g.rect(pad + 3, 31, dw - 6, 7, '#cbd5e1'); // 南側：フラット幕板
            g.rect(pad + 3, 31, 3, 7, '#64748b');
            g.rect(w - pad - 6, 31, 3, 7, '#64748b');
            g.rect(pad + 7, 32, dw - 14, 4, '#94a3b8');
            g.hline(pad + 6, 37, dw - 12, '#475569');
            if (isEmpty) {
              drawMonitorBack(g, 14, 18, 18, 9, false, '#475569', '#94a3b8');
              g.roundBox(18, 39, 12, 5, '#64748b', SLATE_LN);
            } else {
              if (tier === '3') {
                drawMonitorBack(g, 8, 18, 14, 9, true, '#1e293b', '#64748b');
                drawMonitorBack(g, 24, 18, 14, 9, true, '#1e293b', '#64748b');
              } else {
                drawMonitorBack(g, 13, 18, 18, 9, true, '#334155', '#94a3b8');
              }
              g.rect(35, 19, 4, 4, '#d97706');
            }
          }
        });
      });
    }

    makeStaffDeskSet('off_desk_staff', 48, 'std');
    makeStaffDeskSet('off_desk_staff_mid', 72, 'mid');
    makeStaffDeskSet('off_desk_staff_pro', 84, 'pro');

    // --- Rank 4〜5 島配置用・横向きスタッフデスク (60x64, w=1.25, h=1.333: 正確な1:1ドット比＆南北に長い天板) ---
    function makeSideStaffDeskSet(prefixWest, prefixEast) {
      ['empty', '1', '2', '3'].forEach(tier => {
        registerCanvasAsset(`${prefixWest}_${tier}`, 60, 64, (g) => {
          const isEmpty = tier === 'empty';
          // 机の南端下ドロップシャドウ（x=24..58）
          g.shadow(24, 58, 34, 4);
          // 椅子（西側：着席時は背もたれ端だけ自然に見せる）
          g.roundBox(5, 22, 14, 18, '#475569', '#1e293b', 1);
          g.rect(7, 24, 4, 14, '#334155');
          g.rect(11, 24, 6, 14, isEmpty ? '#64748b' : '#475569');
          // 机本体（x=24..58 = 34px幅, y=6..58 = 52px高: 上面 y=8..47 [40px南北高!], 南端立面 y=48..57 [10px]）
          g.roundBox(24, 6, 34, 53, '#94a3b8', '#334155', 2);
          g.rect(26, 8, 30, 39, '#f8fafc');     // 明るい天板（南北にしっかり長い 30x39！）
          g.hline(26, 46, 30, '#ffffff');       // 天板南端リップ光沢
          g.rect(26, 47, 30, 2, '#cbd5e1');     // 天板厚み
          g.rect(26, 49, 30, 8, '#cbd5e1');     // 南側：フラット側板（引き出し・足元は座面側向き）
          g.rect(26, 49, 3, 8, '#64748b');      // 外側スチール脚
          g.rect(52, 49, 3, 8, '#64748b');      // 中央側スチール脚
          g.rect(30, 50, 21, 5, '#94a3b8');     // フラット側板パネル
          g.hline(29, 56, 23, '#475569');       // 下端接地影ライン
          // 島中央パーティション・ケーブルスピン（東端）
          g.rect(55, 6, 3, 51, '#475569');
          g.vline(56, 7, 49, '#94a3b8');
          // 天板レイアウト：西側にキーボード・書類マット、東側に縦並びモニタ
          g.roundBox(29, 21, 9, 17, '#e2e8f0', '#94a3b8', 1); // キーボード＆リストレスト
          g.vline(32, 23, 13, '#64748b');
          g.vline(35, 23, 13, '#64748b');
          g.roundBox(28, 10, 13, 9, '#dbeafe', '#3b82f6');    // 北側図面
          g.hline(30, 13, 8, '#60a5fa');
          g.hline(30, 16, 6, '#93c5fd');
          if (!isEmpty) {
            g.rect(30, 40, 5, 4, tier === '3' ? '#16a34a' : '#d97706'); // マグ／ミニ観葉
            if (tier === '3') g.px(32, 39, '#4ade80');
          }
          // 側面モニタ（社員が西から東を向くので画面光が西・背中が東の島中央向き）
          if (tier === '3' || tier === '2') {
            drawSideMonitorEast(g, 47, 11, 16, !isEmpty);
            drawSideMonitorEast(g, 47, 29, 15, !isEmpty);
          } else {
            drawSideMonitorEast(g, 47, 19, 20, !isEmpty);
          }
        });
        registerMirroredX(`${prefixEast}_${tier}`, `${prefixWest}_${tier}`);
      });
    }
    makeSideStaffDeskSet('off_desk_staff_v_west', 'off_desk_staff_v_east');

    // --- 受付カウンター 4段階（統一2.5D：天板＋南側腰壁パネル＋案Bモニタ背面）---
    // Rank 1 (72x48, w=1.5): 温かい対面木製受付カウンター
    registerCanvasAsset('off_counter_small', 72, 48, (g) => {
      g.shadow(4, 39, 64, 4);
      g.roundBox(4, 12, 64, 28, WOOD_MD, WOOD_DK, 2);
      g.rect(6, 14, 60, 12, WOOD_HI);
      g.hline(6, 25, 60, '#fef3c7');
      g.rect(6, 26, 60, 2, WOOD_LT);
      g.rect(6, 28, 60, 10, WOOD_MD);
      g.hline(8, 30, 56, WOOD_LT); // 南面パネル飾り溝
      g.hline(8, 36, 56, WOOD_DK); // 巾木
      g.roundBox(10, 15, 13, 8, '#ef4444', '#991b1b');
      g.rect(13, 17, 7, 3, '#fef08a');
      g.roundBox(31, 17, 9, 6, '#facc15', '#a16207');
      g.roundBox(47, 15, 14, 9, '#f8fafc', '#64748b');
      g.hline(49, 18, 8, '#38bdf8');
    });

    // Rank 2 (96x48): 標準2マス受付カウンター
    registerCanvasAsset('off_counter', 96, 48, (g) => {
      g.shadow(4, 40, 88, 4);
      g.roundBox(4, 12, 88, 29, WOOD_MD, WOOD_DK, 2);
      g.rect(6, 14, 84, 12, WOOD_HI);
      g.hline(6, 25, 84, '#fef3c7');
      g.rect(6, 26, 84, 2, WOOD_LT);
      g.rect(6, 28, 84, 11, WOOD_MD);
      g.hline(8, 31, 80, WOOD_LT);
      g.hline(8, 37, 80, WOOD_DK);
      g.roundBox(12, 15, 16, 8, '#ef4444', '#991b1b');
      g.rect(15, 17, 10, 3, '#fef08a');
      g.roundBox(41, 17, 10, 6, '#facc15', '#a16207');
      drawMonitorBack(g, 64, 15, 18, 9, true, '#334155', '#94a3b8');
    });

    // Rank 3 (144x48): 駅前ワイド3マス受付カウンター
    registerCanvasAsset('off_counter_wide', 144, 48, (g) => {
      g.shadow(4, 40, 136, 4);
      g.roundBox(4, 12, 136, 29, WOOD_MD, WOOD_DK, 2);
      g.rect(6, 14, 132, 12, '#f8fafc');
      g.hline(6, 25, 132, '#ffffff');
      g.rect(6, 26, 132, 2, '#cbd5e1');
      g.rect(6, 28, 132, 11, WOOD_MD);
      g.hline(8, 31, 128, WOOD_LT);
      g.hline(8, 37, 128, WOOD_DK);
      g.roundBox(12, 15, 16, 8, '#ef4444', '#991b1b');
      g.rect(15, 17, 10, 3, '#fef08a');
      drawMonitorBack(g, 37, 15, 18, 9, true, '#334155', '#94a3b8');
      g.roundBox(67, 17, 10, 6, '#facc15', '#a16207');
      drawMonitorBack(g, 89, 15, 18, 9, true, '#334155', '#94a3b8');
      g.roundBox(119, 14, 12, 9, '#16a34a', '#14532d');
      g.rect(122, 12, 6, 4, '#f43f5e');
    });

    // Rank 4-5 (96x96, 2x2): 西・南コーナー密着 L字型コンシェルジュカウンター（統一2.5D厚み・南面）
    registerCanvasAsset('off_counter_l', 96, 96, (g) => {
      g.shadow(2, 87, 32, 5);
      g.shadow(2, 37, 90, 4);
      // 横ウィング（奥側: y=6..39, 天板 y=8..24 / 南立面 y=25..37）
      g.roundBox(2, 6, 90, 33, WOOD_MD, WOOD_DK, 2);
      g.rect(4, 8, 86, 16, '#f8fafc');
      g.hline(4, 23, 86, '#ffffff');
      g.rect(4, 24, 86, 2, '#cbd5e1');
      g.rect(4, 26, 86, 11, WOOD_MD);
      g.hline(6, 29, 82, WOOD_LT);
      g.hline(6, 35, 82, WOOD_DK);
      // 縦ウィング（左壁側: x=2..31, y=6..90 / 南端立面 y=77..88）
      g.roundBox(2, 6, 29, 84, WOOD_MD, WOOD_DK, 2);
      g.rect(4, 8, 21, 69, '#f8fafc');
      g.rect(25, 25, 4, 52, WOOD_LT);       // 東側側面エッジ
      g.rect(25, 76, 4, 12, WOOD_DK);
      g.rect(4, 77, 25, 2, '#cbd5e1');      // 縦ウィング南端天板厚
      g.rect(4, 79, 25, 9, WOOD_MD);        // 縦ウィング南立面
      g.hline(6, 86, 21, WOOD_DK);
      // 接続コーナー継ぎ目消し
      g.rect(4, 8, 24, 16, '#f8fafc');
      // 受付端末2台（案B背面）＆呼び鈴＆卓上装花＆カタログ
      drawMonitorBack(g, 38, 11, 18, 9, true, '#334155', '#94a3b8');
      drawMonitorBack(g, 64, 11, 18, 9, true, '#334155', '#94a3b8');
      g.roundBox(9, 34, 12, 10, '#16a34a', '#14532d');
      g.rect(12, 32, 6, 4, '#fb7185');
      g.roundBox(10, 52, 10, 7, '#facc15', '#a16207');
      g.roundBox(8, 65, 13, 9, '#ef4444', '#991b1b');
    });

    // --- 物件ファイル棚（統一2.5D：天板奥行面6〜7px＋南側引き出し・掲示パネル正面）---
    registerCanvasAsset('off_cabinet', 48, 48, (g) => {
      g.shadow(8, 39, 32, 4);
      g.roundBox(8, 3, 32, 37, '#94a3b8', '#475569', 2);
      g.rect(10, 5, 28, 7, '#f1f5f9');   // 明るい天板（奥行面）
      g.hline(10, 11, 28, '#ffffff');
      g.rect(10, 12, 28, 1, '#64748b');  // 天板リップ影
      g.rect(10, 13, 28, 12, '#e2e8f0');
      g.rect(10, 26, 28, 12, '#cbd5e1');
      g.rect(18, 18, 12, 2, '#334155');
      g.rect(18, 31, 12, 2, '#334155');
      g.rect(12, 6, 4, 4, '#ef4444');    // 天板上の色バインダー
      g.rect(18, 6, 4, 4, '#3b82f6');
      g.rect(24, 6, 4, 4, '#10b981');
      g.rect(30, 6, 4, 4, '#f59e0b');
    });

    // Rank 1-2 (72x52): 物件ファイル棚（天板奥行付）＋ マイソク掲示パネル（上部ベゼル厚）
    registerCanvasAsset('off_cabinet_mid', 72, 52, (g) => {
      g.shadow(2, 46, 68, 4);
      // 左: 3段ファイルキャビネット (x=2..34, 天板 y=5..11 / 南立面 y=12..46)
      g.roundBox(2, 3, 32, 45, '#94a3b8', '#334155', 2);
      g.rect(4, 5, 28, 7, '#f1f5f9');    // 天板奥行面
      g.hline(4, 11, 28, '#ffffff');
      g.rect(4, 12, 28, 1, '#475569');
      g.rect(4, 13, 28, 10, '#e2e8f0');
      g.rect(4, 24, 28, 10, '#cbd5e1');
      g.rect(4, 35, 28, 11, '#e2e8f0');
      g.rect(13, 17, 10, 2, '#334155');
      g.rect(13, 28, 10, 2, '#334155');
      g.rect(13, 40, 10, 2, '#334155');
      // 天板上に立てかけた色フォルダ群
      g.rect(6, 6, 4, 4, '#ef4444');
      g.rect(12, 6, 4, 4, '#3b82f6');
      g.rect(18, 6, 4, 4, '#10b981');
      g.rect(24, 6, 4, 4, '#f59e0b');
      // 右: 物件間取りチラシ（マイソク）掲示パネル（天板上面 y=3..6 / 正面 y=7..46）
      g.roundBox(35, 2, 35, 46, '#0f766e', '#134e4a', 2);
      g.rect(37, 4, 31, 4, '#5eead4');   // 天板上面（明るいティール）
      g.hline(37, 7, 31, '#99f6e4');
      g.rect(37, 8, 31, 3, '#0f766e');   // ヘッダ帯正面
      g.rect(37, 11, 31, 35, '#f8fafc');
      // ミニ間取りカード 2x2
      g.box(39, 13, 13, 14, '#e0f2fe', '#0284c7');
      g.rect(41, 15, 6, 3, '#38bdf8');
      g.box(53, 13, 13, 14, '#fef3c7', '#d97706');
      g.rect(55, 15, 6, 3, '#f59e0b');
      g.box(39, 29, 13, 14, '#dcfce7', '#16a34a');
      g.rect(41, 31, 6, 3, '#22c55e');
      g.box(53, 29, 13, 14, '#ffe4e6', '#e11d48');
      g.rect(55, 31, 6, 3, '#fb7185');
    });

    // Rank 3-5 (96x54): ワイド物件キャビネット ＋ LED照光 大判物件パネル（統一2.5D）
    registerCanvasAsset('off_cabinet_wide', 96, 54, (g) => {
      g.shadow(2, 48, 92, 4);
      // 左: 2列ファイル棚 (天板 y=4..10 / 正面 y=11..48)
      g.roundBox(2, 2, 41, 48, '#94a3b8', '#1e293b', 2);
      g.rect(4, 4, 37, 7, '#f1f5f9');
      g.hline(4, 10, 37, '#ffffff');
      g.rect(4, 11, 37, 1, '#475569');
      g.vline(22, 12, 36, '#64748b');
      [13, 25, 37].forEach((yy) => {
        g.rect(4, yy, 17, 10, '#f1f5f9');
        g.rect(24, yy, 17, 10, '#e2e8f0');
        g.rect(9, yy + 4, 6, 2, '#334155');
        g.rect(29, yy + 4, 6, 2, '#334155');
      });
      g.rect(6, 5, 4, 4, '#ef4444');
      g.rect(12, 5, 4, 4, '#3b82f6');
      g.rect(26, 5, 4, 4, '#10b981');
      g.rect(32, 5, 4, 4, '#f59e0b');
      // 右: LED照光 大型物件情報ガラスボード（上部ベゼル奥行付）
      g.roundBox(44, 1, 50, 49, '#0f172a', '#020617', 2);
      g.rect(46, 3, 46, 4, '#334155');   // 上面ベゼル奥行
      g.hline(46, 6, 46, '#64748b');
      g.rect(46, 7, 46, 4, '#10b981');   // 営業ステータス帯
      g.rect(49, 8, 16, 2, '#a7f3d0');
      g.rect(46, 12, 46, 36, '#f8fafc');
      const cardCols = [
        ['#e0f2fe', '#0284c7'], ['#fef3c7', '#d97706'], ['#dcfce7', '#16a34a'],
        ['#f3e8ff', '#9333ea'], ['#ffe4e6', '#e11d48'], ['#e0e7ff', '#4f46e5']
      ];
      cardCols.forEach((cc, idx) => {
        const cx = 48 + (idx % 3) * 14;
        const cy = 14 + Math.floor(idx / 3) * 16;
        g.box(cx, cy, 13, 14, cc[0], cc[1]);
        g.rect(cx + 2, cy + 2, 7, 3, cc[1]);
        g.rect(cx + 2, cy + 7, 8, 4, '#ffffff');
      });
    });

    // --- 書庫・図鑑ライブラリー（統一2.5D：天板奥行面6〜8px＋棚段奥行き陰影）---
    registerCanvasAsset('off_bookshelf', 48, 48, (g) => {
      g.shadow(8, 39, 32, 4);
      g.roundBox(8, 3, 32, 37, WOOD_MD, WOOD_DK, 2);
      g.rect(10, 5, 28, 7, WOOD_HI);     // 明るい天板奥行面
      g.hline(10, 11, 28, '#fef3c7');
      g.rect(10, 12, 28, 2, WOOD_DK);    // 庇影
      const cols = ['#f59e0b', '#3b82f6', '#ef4444', '#10b981', '#a855f7', '#e2e8f0'];
      [15, 23, 31].forEach((ry, ri) => {
        g.rect(10, ry, 28, 6, '#3e2310');
        g.rect(10, ry + 6, 28, 2, WOOD_LT);
        for (let bx = 11; bx < 36; bx += 3) {
          g.rect(bx, ry + 1, 2, 5, cols[(bx + ri * 2) % cols.length]);
        }
      });
    });

    // Rank 1-2 (72x52): 2連背高図鑑書庫（天板奥行付）＋ 建築ミニ模型飾棚
    registerCanvasAsset('off_bookshelf_mid', 72, 52, (g) => {
      g.shadow(2, 46, 68, 4);
      g.roundBox(2, 2, 68, 46, WOOD_MD, WOOD_DK, 2);
      g.rect(4, 4, 64, 7, WOOD_HI);      // 明るい天板奥行面
      g.hline(4, 10, 64, '#fef3c7');
      g.rect(4, 11, 64, 2, WOOD_DK);     // 天板エッジ影
      g.rect(4, 13, 64, 33, '#4a2912');  // 棚内部の奥行き陰影
      const cols = ['#f59e0b', '#3b82f6', '#ef4444', '#10b981', '#a855f7', '#fef3c7'];
      // 左本棚 (x=4..42)
      [14, 25, 36].forEach((ry, ri) => {
        g.rect(5, ry + 8, 37, 2, WOOD_LT);
        g.hline(5, ry + 9, 37, WOOD_DK);
        for (let bx = 6; bx < 40; bx += 3) {
          g.rect(bx, ry + 1, 2, 7, cols[(bx + ri * 2) % cols.length]);
        }
      });
      // 中仕切り柱
      g.rect(42, 12, 3, 34, WOOD_MD);
      // 右: 建築ミニ模型＆図鑑カタログ展示 (x=45..67)
      g.rect(46, 14, 21, 17, '#fefce8');
      g.rect(49, 20, 15, 9, '#f1f5f9');
      g.rect(48, 17, 17, 4, '#dc2626');
      g.rect(53, 23, 5, 6, '#38bdf8');
      g.rect(46, 31, 21, 2, WOOD_LT);
      for (let bx = 47; bx < 65; bx += 4) {
        g.rect(bx, 35, 3, 9, cols[bx % cols.length]);
      }
      g.rect(46, 44, 21, 2, WOOD_LT);
    });

    // Rank 3-5 (96x54): 3連豪華建築ライブラリー（天板奥行付）＋ 中央ガラス展示ケース
    registerCanvasAsset('off_bookshelf_wide', 96, 54, (g) => {
      g.shadow(2, 48, 92, 4);
      g.roundBox(2, 2, 92, 48, '#7c2d12', '#451a03', 2);
      g.rect(4, 4, 88, 7, WOOD_HI);      // 明るい天板奥行面
      g.hline(6, 5, 84, '#facc15');      // 真鍮トリム
      g.hline(4, 10, 88, '#fef3c7');
      g.rect(4, 11, 88, 2, '#451a03');
      g.rect(4, 13, 88, 35, '#3b1606');
      const cols = ['#f59e0b', '#3b82f6', '#ef4444', '#10b981', '#a855f7', '#fef3c7'];
      [14, 26, 38].forEach((ry, ri) => {
        g.rect(5, ry + 8, 26, 2, WOOD_LT);
        g.rect(65, ry + 8, 26, 2, WOOD_LT);
        for (let bx = 6; bx < 29; bx += 3) {
          g.rect(bx, ry + 1, 2, 7, cols[(bx + ri) % cols.length]);
        }
        for (let bx = 66; bx < 89; bx += 3) {
          g.rect(bx, ry + 1, 2, 7, cols[(bx + ri * 3) % cols.length]);
        }
      });
      // 中央ガラス展示ケース (x=33..63)
      g.box(33, 13, 30, 35, '#1e293b', '#facc15', 1);
      g.rect(35, 15, 26, 16, '#e0f2fe');
      g.rect(38, 20, 20, 9, '#ffffff');
      g.rect(37, 17, 22, 4, '#ef4444');
      g.rect(43, 23, 6, 6, '#38bdf8');
      g.rect(35, 32, 26, 14, '#334155');
      g.rect(38, 35, 6, 8, '#facc15');
      g.rect(46, 35, 4, 8, '#38bdf8');
      g.rect(52, 35, 4, 8, '#f43f5e');
      g.rect(57, 35, 3, 8, '#10b981');
    });

    // 製図台（統一2.5D：明るい天板＋南側幕板・脚フレーム）
    registerCanvasAsset('off_draft_table', 96, 48, (g) => {
      g.shadow(8, 40, 80, 4);
      g.roundBox(8, 8, 80, 32, '#94a3b8', '#475569', 2);
      g.rect(10, 10, 76, 20, '#f8fafc');     // 明るい天板
      g.hline(10, 29, 76, '#ffffff');
      g.rect(10, 30, 76, 2, '#cbd5e1');      // 天板厚み
      g.rect(10, 32, 76, 6, '#94a3b8');      // 南側幕板・フレーム
      g.rect(18, 33, 60, 5, '#475569');      // 下空間陰影
      g.rect(12, 33, 4, 5, '#64748b');       // 左脚
      g.rect(80, 33, 4, 5, '#64748b');       // 右脚
      // 天板上の青焼き図面＆白模型
      g.box(14, 13, 30, 15, '#e0f2fe', '#60a5fa', 2);
      g.hline(18, 17, 14, '#93c5fd');
      g.rect(21, 20, 16, 5, '#dbeafe');
      g.roundBox(54, 13, 24, 15, '#f8fafc', '#64748b', 2);
      g.rect(57, 11, 18, 6, '#f87171');
      g.rect(60, 20, 12, 5, '#cbd5e1');
    });

    // --- カレンダー・大型スケジュールボード（互換＋新規主役版）---
    registerCanvasAsset('off_calendar', 48, 22, (g) => {
      g.box(13, 2, 22, 18, '#ffffff', '#334155', 2);
      g.rect(15, 3, 18, 5, '#ef4444');
      for (let gx = 18; gx <= 28; gx += 5) {
        g.rect(gx, 10, 2, 2, '#0f172a');
        g.rect(gx, 14, 2, 2, gx === 28 ? '#ef4444' : '#0f172a');
      }
    });

    // Rank 1-2 (72x36): 大型壁掛けカレンダー ＋ 予定ボードコンビ
    registerCanvasAsset('off_calendar_wide', 72, 36, (g) => {
      g.shadow(2, 31, 68, 3);
      // 左: カレンダー本体 (x=2..33)
      g.box(2, 2, 31, 30, '#ffffff', '#334155', 2);
      g.rect(4, 4, 27, 7, '#ef4444');
      g.rect(7, 6, 10, 2, '#ffffff');
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
          const isHl = (row === 1 && col === 2);
          g.rect(6 + col * 6, 13 + row * 5, 4, 3, isHl ? '#f43f5e' : '#334155');
        }
      }
      // 右: 予定ホワイトボード (x=35..70)
      g.box(35, 2, 35, 29, '#f8fafc', '#475569', 2);
      g.rect(37, 4, 31, 4, '#0284c7');
      g.rect(39, 10, 18, 2, '#475569');
      g.rect(39, 14, 24, 2, '#94a3b8');
      g.rect(39, 18, 16, 2, '#94a3b8');
      g.rect(60, 10, 7, 7, '#fde047'); // 付箋
      g.rect(60, 19, 7, 6, '#fda4af');
      // マーカー置きトレイ
      g.rect(39, 30, 27, 3, '#334155');
      g.rect(43, 29, 5, 1, '#ef4444');
      g.rect(51, 29, 5, 1, '#2563eb');
    });

    registerCanvasAsset('off_whiteboard_mid', 96, 22, (g) => {
      g.box(6, 1, 84, 19, '#f8fafc', '#64748b', 2);
      g.rect(10, 3, 30, 4, '#ef4444');
      g.box(10, 7, 30, 10, '#ffffff', '#94a3b8');
      for (let gx = 13; gx < 37; gx += 6) {
        g.rect(gx, 9, 3, 2, '#334155');
        g.rect(gx, 13, 3, 2, gx === 25 ? '#ef4444' : '#334155');
      }
      g.rect(45, 4, 26, 2, '#2563eb');
      g.rect(45, 8, 36, 2, '#64748b');
      g.rect(45, 12, 28, 2, '#64748b');
      g.rect(76, 4, 5, 5, '#facc15');
      g.rect(82, 4, 4, 4, '#ef4444');
      g.rect(24, 19, 48, 2, '#334155');
    });

    // Rank 3 (96x44): 自立スタンド脚付き 大型ホワイトボード（2.5D上部ベゼル・脚奥行き影）
    registerCanvasAsset('off_whiteboard_stand_mid', 96, 44, (g) => {
      g.shadow(6, 40, 84, 3);
      // 金属スタンド脚（左右下端まで接地）
      g.rect(10, 34, 4, 8, '#64748b');
      g.rect(82, 34, 4, 8, '#64748b');
      g.rect(6, 39, 12, 3, '#334155');
      g.hline(6, 39, 12, '#94a3b8');
      g.rect(78, 39, 12, 3, '#334155');
      g.hline(78, 39, 12, '#94a3b8');
      g.rect(14, 38, 68, 2, '#94a3b8');
      // ボード盤面（上端2px奥行ベゼル）
      g.box(4, 1, 88, 34, '#f8fafc', '#475569', 2);
      g.rect(6, 2, 84, 3, '#cbd5e1');
      g.hline(6, 2, 84, '#f1f5f9');
      // 左: 月カレンダー（calRect = 9/96, 11/44, 30/96, 18/44 互換位置）
      g.rect(8, 6, 32, 4, '#ef4444');
      g.box(8, 10, 32, 20, '#ffffff', '#94a3b8');
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
          g.rect(11 + col * 5, 13 + row * 5, 3, 3, (row === 1 && col === 3) ? '#ef4444' : '#334155');
        }
      }
      // 右: 工程・販売スケジュール表
      g.rect(44, 7, 28, 3, '#2563eb');
      g.rect(44, 12, 32, 2, '#64748b');
      g.rect(44, 17, 26, 2, '#64748b');
      g.rect(44, 22, 34, 2, '#94a3b8');
      g.rect(44, 27, 20, 2, '#10b981');
      g.rect(76, 7, 8, 7, '#fde047');
      g.rect(76, 16, 8, 7, '#fda4af');
      // ペン置きトレイ（天板＋南側エッジ）
      g.rect(18, 33, 60, 2, '#94a3b8');
      g.rect(18, 35, 60, 2, '#334155');
      g.rect(24, 32, 7, 1, '#ef4444');
      g.rect(34, 32, 7, 1, '#2563eb');
    });

    registerCanvasAsset('off_whiteboard_pro', 96, 24, (g) => {
      g.box(4, 1, 88, 21, '#f0f9ff', '#334155', 2);
      g.rect(6, 3, 84, 3, '#1e3a8a');
      g.box(9, 8, 32, 11, '#ffffff', '#94a3b8');
      for (let gx = 12; gx < 38; gx += 5) {
        g.rect(gx, 10, 2, 2, '#0f172a');
        g.rect(gx, 14, 2, 2, gx === 27 ? '#ef4444' : '#334155');
      }
      g.rect(46, 16, 4, 3, '#10b981');
      g.rect(52, 13, 4, 6, '#38bdf8');
      g.rect(58, 10, 4, 9, '#f59e0b');
      g.rect(67, 8, 9, 5, '#fef08a');
      g.rect(78, 8, 9, 5, '#fecdd3');
      g.rect(67, 15, 20, 2, '#475569');
      g.rect(22, 21, 52, 2, '#475569');
    });

    // Rank 4-5 (108x48): プロ仕様 キャスター付き大型ガラススケジュールボード（2.5D上部ベゼル・トレイ）
    registerCanvasAsset('off_whiteboard_stand_pro', 108, 48, (g) => {
      g.shadow(7, 44, 94, 3);
      // キャスター脚
      g.rect(11, 38, 4, 7, '#475569');
      g.rect(93, 38, 4, 7, '#475569');
      g.rect(7, 43, 12, 3, '#1e293b');
      g.hline(7, 43, 12, '#64748b');
      g.rect(89, 43, 12, 3, '#1e293b');
      g.hline(89, 43, 12, '#64748b');
      g.rect(15, 42, 78, 2, '#64748b');
      // ガラス盤面（上面ベゼル奥行付）
      g.box(3, 1, 102, 37, '#f0f9ff', '#1e293b', 2);
      g.rect(5, 2, 98, 3, '#475569');
      g.hline(5, 2, 98, '#94a3b8');
      g.rect(5, 5, 98, 4, '#1e3a8a');
      g.rect(8, 7, 26, 1, '#7dd3fc');
      // 左: カレンダー枠（calRect = 9/108, 12/48, 32/108, 20/48 互換）
      g.box(8, 11, 34, 22, '#ffffff', '#64748b');
      g.rect(9, 12, 32, 4, '#ef4444');
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
          g.rect(11 + col * 6, 18 + row * 4, 3, 2, (row === 1 && col === 3) ? '#ef4444' : '#0f172a');
        }
      }
      // 中央: 売上グラフ
      g.box(45, 11, 28, 22, '#ffffff', '#cbd5e1');
      g.rect(48, 24, 4, 7, '#10b981');
      g.rect(54, 20, 4, 11, '#38bdf8');
      g.rect(60, 15, 4, 16, '#f59e0b');
      g.rect(66, 13, 4, 18, '#f43f5e');
      // 右: KPIメモ・付箋
      g.rect(76, 11, 11, 8, '#fef08a');
      g.rect(89, 11, 11, 8, '#fecdd3');
      g.rect(76, 22, 24, 2, '#475569');
      g.rect(76, 27, 19, 2, '#64748b');
      // ペン置きトレイ（2.5D上面＋南側面）
      g.rect(20, 36, 68, 2, '#94a3b8');
      g.rect(20, 38, 68, 2, '#334155');
      g.rect(27, 35, 7, 1, '#ef4444');
      g.rect(37, 35, 7, 1, '#38bdf8');
    });

    registerCanvasAsset('off_trophy', 48, 22, (g) => {
      g.box(13, 2, 22, 18, '#fef3c7', '#b45309', 2);
      g.rect(19, 5, 10, 8, '#facc15');
      g.rect(22, 13, 4, 4, '#b45309');
      g.rect(18, 16, 12, 2, '#92400e');
    });

    // --- 脇役什器（統一2.5D：明るい上面奥行＋1pxリップ＋南立面・側面パネル）---
    registerCanvasAsset('off_printer', 48, 48, (g) => {
      g.shadow(9, 39, 30, 4);
      g.roundBox(9, 8, 30, 32, '#cbd5e1', '#475569', 2);
      g.rect(11, 10, 26, 9, '#f1f5f9');  // 原稿台上面
      g.rect(14, 12, 16, 4, '#cbd5e1');  // 原稿フィーダー
      g.hline(11, 18, 26, '#ffffff');
      g.rect(11, 19, 26, 2, '#64748b');  // 排紙口エッジ
      g.rect(31, 14, 4, 2, '#22c55e');
      g.rect(11, 21, 26, 17, '#e2e8f0'); // 南正面ボディ
      g.rect(13, 23, 22, 6, '#cbd5e1');  // 用紙カセット1
      g.rect(13, 31, 22, 6, '#94a3b8');  // 用紙カセット2
      g.rect(39, 17, 5, 6, '#f8fafc');   // サイド給紙トレイ
    });
    // 西壁密着・東向き横顔コピー機 (_west -> _east)
    registerCanvasAsset('off_printer_west', 48, 48, (g) => {
      g.shadow(2, 39, 27, 4);
      g.roundBox(2, 8, 24, 32, '#cbd5e1', '#475569', 2);
      g.rect(4, 10, 20, 9, '#f8fafc');   // 原稿台上面奥行
      g.rect(5, 12, 14, 4, '#cbd5e1');
      g.hline(4, 18, 20, '#ffffff');
      g.rect(4, 19, 20, 2, '#64748b');
      g.rect(4, 21, 20, 17, '#e2e8f0');  // 南面パネル
      g.rect(5, 23, 17, 6, '#cbd5e1');
      g.rect(5, 31, 17, 6, '#94a3b8');
      g.rect(24, 18, 6, 6, '#f8fafc');
      g.rect(20, 13, 3, 2, '#22c55e');
    });
    registerMirroredX('off_printer_east', 'off_printer_west');

    registerCanvasAsset('off_water', 48, 48, (g) => {
      g.shadow(14, 40, 20, 4);
      g.roundBox(15, 18, 18, 22, '#e2e8f0', '#64748b', 2);
      g.rect(17, 20, 14, 4, '#f8fafc');  // 本体上面
      g.hline(17, 23, 14, '#cbd5e1');
      g.rect(17, 24, 14, 14, '#e2e8f0'); // 南正面
      g.rect(19, 26, 10, 6, '#334155');
      g.px(22, 28, '#ef4444'); g.px(25, 28, '#3b82f6');
      // ウォーターボトル（上丸みハイライト付）
      g.roundBox(17, 5, 14, 15, '#7dd3fc', '#0284c7', 2);
      g.rect(19, 6, 10, 3, '#bae6fd');
      g.rect(20, 10, 4, 5, '#e0f2fe');
    });
    // 西壁密着・スリムウォーターサーバー (_west -> _east)
    registerCanvasAsset('off_water_west', 48, 48, (g) => {
      g.shadow(2, 40, 19, 4);
      g.roundBox(2, 18, 17, 22, '#e2e8f0', '#64748b', 2);
      g.rect(4, 20, 13, 4, '#f8fafc');
      g.hline(4, 23, 13, '#cbd5e1');
      g.rect(4, 24, 13, 14, '#e2e8f0');
      g.rect(13, 25, 6, 6, '#334155');
      g.px(16, 27, '#ef4444'); g.px(16, 29, '#3b82f6');
      g.roundBox(4, 5, 13, 15, '#7dd3fc', '#0284c7', 2);
      g.rect(6, 6, 9, 3, '#bae6fd');
      g.rect(6, 10, 3, 5, '#e0f2fe');
    });
    registerMirroredX('off_water_east', 'off_water_west');

    registerCanvasAsset('off_locker', 48, 48, (g) => {
      g.shadow(8, 40, 32, 4);
      g.roundBox(8, 4, 32, 37, '#94a3b8', '#475569', 2);
      g.rect(10, 6, 28, 7, '#cbd5e1');   // 天板上面奥行
      g.hline(10, 12, 28, '#f1f5f9');
      g.rect(10, 13, 28, 1, '#475569');
      g.rect(10, 14, 28, 25, '#94a3b8'); // 扉正面
      g.vline(24, 14, 25, '#475569');
      g.rect(12, 17, 8, 2, '#475569'); g.rect(28, 17, 8, 2, '#475569');
      g.px(21, 25, '#1e293b'); g.px(27, 25, '#1e293b');
    });
    // 西壁密着・横向きロッカー (_west -> _east)
    registerCanvasAsset('off_locker_west', 48, 48, (g) => {
      g.shadow(2, 40, 22, 4);
      g.roundBox(2, 4, 20, 37, '#94a3b8', '#475569', 2);
      g.rect(4, 6, 16, 6, '#e2e8f0');    // 天板上面奥行
      g.hline(4, 11, 16, '#ffffff');
      g.rect(4, 12, 16, 1, '#475569');
      g.rect(4, 13, 9, 26, '#64748b');   // 背側南面
      g.rect(13, 13, 7, 26, '#cbd5e1');  // 室内側扉面
      g.rect(14, 16, 4, 2, '#475569');
      g.rect(14, 30, 4, 2, '#475569');
      g.px(17, 23, '#1e293b');
    });
    registerMirroredX('off_locker_east', 'off_locker_west');

    registerCanvasAsset('off_shelf_sample', 48, 48, (g) => {
      g.shadow(7, 39, 34, 4);
      g.roundBox(7, 5, 34, 35, WOOD_MD, WOOD_DK, 2);
      g.rect(9, 7, 30, 6, WOOD_HI);      // 天板上面奥行
      g.hline(9, 12, 30, '#fef3c7');
      g.rect(9, 13, 30, 2, WOOD_DK);
      g.rect(9, 15, 30, 23, '#4a2912');
      g.rect(9, 24, 30, 2, WOOD_LT);
      g.rect(11, 16, 7, 7, '#f8fafc');
      g.rect(20, 16, 7, 7, '#fde68a');
      g.rect(29, 16, 7, 7, '#bae6fd');
      g.rect(12, 27, 8, 10, '#cbd5e1');
      g.rect(24, 27, 12, 9, '#e2e8f0');
    });
    // 西壁密着・建材見本棚 (_west -> _east)
    registerCanvasAsset('off_shelf_sample_west', 48, 48, (g) => {
      g.shadow(2, 40, 23, 4);
      g.roundBox(2, 5, 21, 36, WOOD_MD, WOOD_DK, 2);
      g.rect(4, 7, 17, 6, WOOD_HI);      // 天板上面奥行
      g.hline(4, 12, 17, '#fef3c7');
      g.rect(4, 13, 17, 1, WOOD_DK);
      g.rect(4, 14, 9, 25, WOOD_MD);     // 南側側板
      g.rect(13, 14, 8, 25, '#4a2912');  // 内側棚面
      g.rect(14, 16, 6, 6, '#f1f5f9');
      g.rect(14, 24, 6, 6, '#fde68a');
      g.rect(14, 32, 6, 6, '#bae6fd');
    });
    registerMirroredX('off_shelf_sample_east', 'off_shelf_sample_west');

    registerCanvasAsset('off_stand', 48, 48, (g) => {
      g.shadow(13, 39, 22, 3);
      g.roundBox(14, 8, 20, 31, '#475569', INK, 2);
      g.rect(16, 10, 16, 4, '#94a3b8');  // 上面厚み
      g.hline(16, 13, 16, '#cbd5e1');
      g.rect(16, 14, 16, 20, '#334155');
      g.rect(17, 15, 6, 8, '#f87171');
      g.rect(25, 15, 6, 8, '#60a5fa');
      g.rect(17, 25, 6, 7, '#34d399');
      g.rect(25, 25, 6, 7, '#fbbf24');
      g.rect(15, 34, 18, 4, '#1e293b');  // ベース台座南面
    });
    registerCanvasAsset('off_stand_west', 48, 48, (g) => {
      g.shadow(2, 39, 19, 3);
      g.roundBox(2, 8, 17, 31, '#475569', INK, 2);
      g.rect(4, 10, 13, 4, '#94a3b8');
      g.hline(4, 13, 13, '#cbd5e1');
      g.rect(4, 14, 6, 20, '#334155');
      g.rect(10, 14, 7, 20, '#1e293b');
      g.rect(11, 15, 5, 8, '#f87171');
      g.rect(11, 25, 5, 7, '#60a5fa');
      g.rect(3, 34, 15, 4, '#1e293b');
    });
    registerMirroredX('off_stand_east', 'off_stand_west');

    // スリム観葉植物（主役を邪魔しない控えめ幅）
    registerCanvasAsset('off_plant_slim', 48, 48, (g) => {
      g.shadow(15, 38, 18, 4);
      g.roundBox(16, 29, 16, 11, '#b45309', '#78350f', 2);
      g.rect(18, 30, 12, 3, '#d97706');
      g.roundBox(14, 14, 20, 16, '#15803d', '#14532d', 2);
      g.roundBox(17, 11, 14, 10, '#22c55e', '#14532d', 1);
      g.rect(20, 13, 4, 3, '#86efac');
    });

    // 商談・打合せセット (96x48: 統一2.5D天板＋南側幕板・脚＋椅子厚み)
    registerCanvasAsset('off_meeting_set', 96, 48, (g) => {
      g.shadow(11, 39, 74, 4);
      // 左右チェア（座面上面＋南面クッション厚）
      g.roundBox(11, 13, 14, 21, '#3b82f6', '#1e3a8a', 2);
      g.rect(13, 15, 10, 11, '#60a5fa');
      g.rect(13, 26, 10, 6, '#2563eb');
      g.roundBox(71, 13, 14, 21, '#3b82f6', '#1e3a8a', 2);
      g.rect(73, 15, 10, 11, '#60a5fa');
      g.rect(73, 26, 10, 6, '#2563eb');
      // 商談テーブル（天板＋南側厚み＋脚陰影）
      g.roundBox(26, 8, 44, 32, '#94a3b8', SLATE_LN, 2);
      g.rect(28, 10, 40, 20, '#f8fafc');
      g.hline(28, 29, 40, '#ffffff');
      g.rect(28, 30, 40, 2, '#cbd5e1');
      g.rect(28, 32, 40, 6, '#94a3b8');
      g.rect(34, 33, 28, 5, '#475569');
      // 資料＆コーヒー
      g.box(33, 13, 18, 13, '#e0f2fe', '#60a5fa');
      g.roundBox(56, 16, 8, 8, '#f8fafc', '#94a3b8');
      g.rect(58, 18, 4, 4, '#78350f');
    });

    // 応接ローテーブル (96x48 / 縦向き 48x96: 統一2.5D天板＋南面幕板・脚)
    registerCanvasAsset('off_lounge_table', 96, 48, (g) => {
      g.shadow(14, 38, 68, 4);
      g.roundBox(14, 10, 68, 29, WOOD_MD, WOOD_DK, 2);
      g.rect(16, 12, 64, 17, '#f8fafc');
      g.hline(16, 28, 64, '#ffffff');
      g.rect(16, 29, 64, 2, WOOD_LT);
      g.rect(16, 31, 64, 6, WOOD_MD);
      g.rect(22, 32, 52, 5, WOOD_DK);
      g.roundBox(24, 16, 16, 10, '#fbbf24', '#b45309');
      g.roundBox(54, 15, 12, 10, '#e2e8f0', '#64748b');
      g.rect(58, 17, 4, 4, '#16a34a');
    });
    registerCanvasAsset('off_lounge_table_v', 48, 96, (g) => {
      g.shadow(11, 82, 26, 4);
      g.roundBox(11, 14, 26, 69, WOOD_MD, WOOD_DK, 2);
      g.rect(13, 16, 22, 55, '#f8fafc');     // 明るい天板
      g.hline(13, 70, 22, '#ffffff');
      g.rect(13, 71, 22, 2, WOOD_LT);        // 天板南端厚み
      g.rect(13, 73, 22, 8, WOOD_MD);        // 南立面
      g.rect(16, 75, 16, 6, WOOD_DK);        // 脚間陰影
      // 上：パンフレット＆間取り資料
      g.roundBox(17, 21, 14, 13, '#fbbf24', '#b45309');
      g.rect(19, 23, 9, 4, '#fef3c7');
      g.box(17, 36, 14, 7, '#ffffff', '#94a3b8');
      g.hline(19, 39, 8, '#38bdf8');
      // 下：対面2客分のお茶セット
      g.roundBox(16, 48, 16, 17, '#e2e8f0', '#64748b');
      g.rect(18, 50, 5, 5, '#ffffff');
      g.rect(19, 51, 3, 3, '#16a34a');
      g.rect(25, 58, 5, 5, '#ffffff');
      g.rect(26, 59, 3, 3, '#16a34a');
    });

    // サーバーラック (48x48 + _west/_east: 統一2.5D天板奥行＋南面)
    registerCanvasAsset('off_server', 48, 48, (g) => {
      g.shadow(10, 40, 28, 4);
      g.roundBox(10, 3, 28, 38, '#1e293b', '#020617', 2);
      g.rect(12, 5, 24, 6, '#475569');   // 上面奥行
      g.hline(12, 10, 24, '#94a3b8');
      g.rect(12, 11, 24, 1, '#020617');
      [13, 20, 27, 34].forEach((yy, idx) => {
        g.rect(13, yy, 22, 5, '#334155');
        g.rect(15, yy + 2, 3, 2, idx % 2 === 0 ? '#38bdf8' : '#22c55e');
        g.rect(20, yy + 2, 3, 2, '#facc15');
      });
    });
    registerCanvasAsset('off_server_west', 48, 48, (g) => {
      g.shadow(2, 40, 22, 4);
      g.roundBox(2, 3, 20, 38, '#1e293b', '#020617', 2);
      g.rect(4, 5, 16, 6, '#475569');
      g.hline(4, 10, 16, '#94a3b8');
      g.rect(4, 11, 16, 1, '#020617');
      [13, 20, 27, 34].forEach((yy, idx) => {
        g.rect(10, yy, 10, 5, '#334155');
        g.rect(14, yy + 2, 3, 2, idx % 2 === 0 ? '#38bdf8' : '#22c55e');
        g.px(18, yy + 2, '#facc15');
      });
    });
    registerMirroredX('off_server_east', 'off_server_west');

    // --- 見通しの良いオープン仕切り・プランター・ゲートパーツ（統一2.5D上面・南立面）---
    registerCanvasAsset('off_part_wood_h', 96, 28, (g) => {
      g.shadow(2, 24, 92, 3);
      g.rect(2, 2, 4, 22, WOOD_DK);
      g.rect(90, 2, 4, 22, WOOD_DK);
      g.rect(46, 5, 4, 18, WOOD_MD);
      // 上面笠木（奥行ハイライト）＋腰板南面
      g.rect(2, 2, 92, 4, WOOD_HI);
      g.hline(2, 5, 92, WOOD_DK);
      g.rect(2, 16, 92, 2, WOOD_LT);
      g.rect(2, 18, 92, 6, WOOD_MD);
      g.hline(4, 23, 88, WOOD_DK);
      // 半透明すりガラス帯
      g.rect(6, 6, 40, 10, 'rgba(224, 242, 254, 0.72)');
      g.rect(50, 6, 40, 10, 'rgba(224, 242, 254, 0.72)');
      g.hline(8, 8, 12, '#ffffff');
      g.hline(52, 8, 12, '#ffffff');
    });

    registerCanvasAsset('off_part_glass_h', 96, 28, (g) => {
      g.shadow(2, 24, 92, 3);
      g.rect(2, 2, 3, 22, '#334155');
      g.rect(91, 2, 3, 22, '#334155');
      g.rect(47, 5, 2, 19, '#475569');
      // 上面アルミ笠木奥行＋巾木南面
      g.rect(2, 2, 92, 3, '#cbd5e1');
      g.hline(3, 2, 90, '#f8fafc');
      g.hline(2, 5, 92, '#334155');
      g.rect(2, 18, 92, 2, '#94a3b8');
      g.rect(2, 20, 92, 4, '#334155');
      g.rect(5, 6, 42, 12, 'rgba(186, 230, 253, 0.44)');
      g.rect(49, 6, 42, 12, 'rgba(186, 230, 253, 0.44)');
      g.rect(9, 8, 10, 2, 'rgba(255, 255, 255, 0.75)');
      g.rect(13, 11, 8, 2, 'rgba(255, 255, 255, 0.55)');
      g.rect(55, 8, 10, 2, 'rgba(255, 255, 255, 0.75)');
      g.rect(59, 11, 8, 2, 'rgba(255, 255, 255, 0.55)');
    });

    registerCanvasAsset('off_part_glass_v', 20, 72, (g) => {
      g.shadow(7, 4, 7, 65);
      g.rect(6, 2, 8, 5, '#475569');
      g.hline(6, 2, 8, '#cbd5e1');
      g.rect(6, 63, 8, 7, '#1e293b');
      g.rect(7, 63, 6, 2, '#64748b');
      g.rect(8, 5, 4, 58, 'rgba(186, 230, 253, 0.52)');
      g.vline(6, 5, 58, '#475569');
      g.vline(13, 5, 58, '#475569');
      g.hline(6, 34, 8, '#64748b');
      g.vline(9, 10, 16, 'rgba(255, 255, 255, 0.75)');
      g.vline(9, 41, 16, 'rgba(255, 255, 255, 0.75)');
    });

    registerCanvasAsset('off_part_planter_h', 48, 30, (g) => {
      g.shadow(3, 25, 42, 3);
      g.roundBox(3, 11, 42, 15, '#475569', '#1e293b', 2);
      g.rect(5, 13, 38, 4, '#64748b');  // ボックス上縁・土面
      g.rect(6, 14, 36, 2, '#451a03');  // 鉢土
      g.hline(5, 17, 38, '#94a3b8');
      g.rect(5, 18, 38, 6, '#334155');  // 南面パネル
      g.roundBox(5, 4, 14, 11, '#16a34a', '#14532d', 2);
      g.roundBox(17, 3, 14, 12, '#22c55e', '#14532d', 2);
      g.roundBox(29, 4, 14, 11, '#16a34a', '#14532d', 2);
      g.rect(8, 6, 4, 3, '#86efac');
      g.rect(21, 5, 5, 3, '#bbf7d0');
      g.rect(33, 6, 4, 3, '#86efac');
    });

    registerCanvasAsset('off_part_planter_v', 24, 48, (g) => {
      g.shadow(5, 41, 14, 4);
      g.roundBox(4, 12, 16, 30, '#475569', '#1e293b', 2);
      g.rect(6, 14, 12, 20, '#451a03'); // 土面
      g.hline(6, 34, 12, '#94a3b8');
      g.rect(6, 35, 12, 5, '#334155');  // 南面パネル
      g.roundBox(3, 4, 18, 15, '#16a34a', '#14532d', 2);
      g.roundBox(5, 14, 14, 14, '#22c55e', '#14532d', 2);
      g.roundBox(4, 24, 16, 12, '#15803d', '#14532d', 2);
      g.rect(7, 7, 4, 3, '#86efac');
      g.rect(9, 17, 4, 3, '#bbf7d0');
    });

    // スマート案内ゲート柱 (24x32)
    registerCanvasAsset('off_gate_post', 24, 32, (g) => {
      g.shadow(6, 25, 12, 4);
      g.roundBox(6, 21, 12, 7, '#1e293b', '#0f172a', 1); // 台座
      g.rect(9, 7, 6, 16, '#94a3b8'); // メタル柱
      g.rect(10, 8, 2, 14, '#e2e8f0');
      g.roundBox(8, 3, 8, 5, '#38bdf8', '#0f172a', 1); // 青LEDサインヘッド
      g.px(10, 5, '#e0f2fe');
    });
  }

  function initAllAssets() {
    if (registry.size > 0) return;
    registerFloorTiles();
    registerFurniture();
    registerCharacters();
    registerOfficeAssets();
  }

  global.PixelAssets = {
    initAllAssets,
    registerExternal,
    getSprite,
    drawSprite,
    listIds: () => Array.from(registry.keys())
  };
})(window);
