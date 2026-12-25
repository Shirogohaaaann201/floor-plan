  'use strict';
  /* ============================================================
     BFS EVALUATOR
  ============================================================ */
  function runBFS() {
    if (!STAGE) return new Set();
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    const visited = new Set(entCells.map(c => `${c.r},${c.c}`));
    const queue = entCells.map(c => ({ r: c.r, c: c.c }));
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];

    while (queue.length) {
      const cur = queue.shift();
      for (const {dr,dc} of dirs) {
        const nr = cur.r+dr, nc = cur.c+dc;
        const key = `${nr},${nc}`;
        if (nr<0||nr>=GRID||nc<0||nc>=GRID||visited.has(key)) continue;
        const et = edgeType(cur.r, cur.c, nr, nc);
        if (et === E.NONE || et === E.DOOR) {
          visited.add(key);
          queue.push({r:nr, c:nc});
        }
      }
    }
    return visited;
  }

  function countCells(visited) {
    const counts = {
      ldkRooms:0, bedRooms:0, bath:0, toilet:0, washroom:0, closetRooms:0,
      corridor:0, garden:0, unreachable:0, unreachableCells:0, totalOcc:0,
      ldkCells:0, bedCells:0, closetCells:0, totalBaseRent:0,
      maxToiletSize:0, maxBathSize:0, maxClosetSize:0,
      separateBathCount:0, separateToiletCount:0, unitBathCount:0,
      hasBath:false, hasToilet:false, isBtSeparated:false
    };
    const seenRooms = new Map(); // pieceId -> type（統合後も元ピース単位で数える）
    const mergedSize = new Map(); // roomId -> セル数（統合後の広さ）
    const unreachableRooms = new Set();
    let unreachableCells = 0;

    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const cell = grid[r][c];
        if (cell.type === T.EMPTY || cell.type === T.GARDEN || cell.type === T.OBSTACLE) { counts.garden++; continue; }
        if (cell.type !== T.ENTRANCE) counts.totalOcc++;

        // 玄関からの到達判定（未到達のマス・部屋を集計）
        if (cell.type !== T.ENTRANCE) {
          const key = `${r},${c}`;
          if (!visited || !visited.has(key)) {
            unreachableCells++;
            unreachableRooms.add(cell.roomId || key);
          }
        }

        const spaceLv = getStaffSkillLevel('space_designer');
        const ldkMult = (cell.type === T.LDK && spaceLv > 0) ? (1 + [0, 0.10, 0.20, 0.30][spaceLv]) : 1.0;
        counts.totalBaseRent += (cell.costPerCell || 0) * 0.05 * ldkMult;
        if (cell.roomId && !seenRooms.has(cell.roomId)) {
          seenRooms.set(cell.roomId, cell.type);
          if (cell.type === T.LDK)           counts.ldkRooms++;
          else if (cell.type === T.ROOM)      counts.bedRooms++;
          else if (cell.type === T.BATH) {
            if (cell.pieceLibId === 'unit-bath' || cell.label === 'UB') {
              counts.unitBathCount++;
            } else {
              counts.separateBathCount++;
            }
          }
          else if (cell.type === T.TOILET)    counts.separateToiletCount++;
          else if (cell.type === T.WASHROOM)  counts.washroom++;
          else if (cell.type === T.CLOSET)    counts.closetRooms++;
        }
        if (cell.roomId && (cell.type === T.TOILET || cell.type === T.BATH || (cell.type === T.CLOSET && !(typeof DXStage3 !== 'undefined' && DXStage3.isGarageCell(cell))))) {
          const n = (mergedSize.get(cell.roomId) || 0) + 1;
          mergedSize.set(cell.roomId, n);
          if (cell.type === T.TOILET) counts.maxToiletSize = Math.max(counts.maxToiletSize, n);
          if (cell.type === T.BATH)   counts.maxBathSize   = Math.max(counts.maxBathSize, n);
          if (cell.type === T.CLOSET) counts.maxClosetSize = Math.max(counts.maxClosetSize, n);
        }
        if (cell.type === T.LDK) counts.ldkCells++;
        if (cell.type === T.ROOM) counts.bedCells++;
        if (cell.type === T.CORRIDOR) counts.corridor++;
        if (cell.type === T.CLOSET) counts.closetCells++;
      }
    }
    counts.unreachable = unreachableRooms.size;
    counts.unreachableCells = unreachableCells;
    counts.bath = counts.separateBathCount + counts.unitBathCount;
    counts.toilet = counts.separateToiletCount + counts.unitBathCount;
    counts.hasBath = counts.bath > 0;
    counts.hasToilet = counts.toilet > 0;
    counts.isBtSeparated = (counts.separateBathCount > 0 && counts.separateToiletCount > 0);

    const fp = calcFootprintStats(grid, (typeof encroachCount !== 'undefined') ? encroachCount : 0);
    counts.floorCells = fp.floorCells;
    counts.marginGardenCells = fp.marginGardenCells;
    counts.maxGardenCluster = fp.maxGardenCluster;
    counts.occupiedArea = fp.occupiedArea;
    counts.encroachedCells = fp.encroachedCells;

    return counts;
  }

  function hasDirectConnection(grid, typeA, typeB) {
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
    for (let r=0; r<GRID; r++) {
      for (let c=0; c<GRID; c++) {
        if (grid[r][c].type === typeA) {
          for (const {dr,dc} of dirs) {
            const nr=r+dr, nc=c+dc;
            if (nr>=0 && nr<GRID && nc>=0 && nc<GRID && grid[nr][nc].type === typeB) {
              const et = edgeType(r, c, nr, nc);
              if (et === E.DOOR || et === E.NONE) return true;
            }
          }
        }
      }
    }
    return false;
  }

  // 洗面所がLDKと廊下の2方向へ通り抜け可能な「家事回遊動線」かを判定
  function hasCirculationRoute(grid, visited = null) {
    if (!grid) return false;
    const vSet = (visited && typeof visited.has === 'function')
      ? visited
      : ((typeof runBFS === 'function') ? runBFS() : null);
    const seen = new Set();
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];

    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if (grid[r] && grid[r][c] && grid[r][c].type === T.WASHROOM && !seen.has(`${r},${c}`) && (!vSet || vSet.has(`${r},${c}`))) {
          // 洗面所の連結成分を探索
          const comp = [];
          const queue = [{ r, c }];
          seen.add(`${r},${c}`);

          while (queue.length > 0) {
            const cur = queue.shift();
            comp.push(cur);
            for (const {dr,dc} of dirs) {
              const nr = cur.r + dr, nc = cur.c + dc;
              if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
                if (grid[nr] && grid[nr][nc] && grid[nr][nc].type === T.WASHROOM && !seen.has(`${nr},${nc}`) && (!vSet || vSet.has(`${nr},${nc}`))) {
                  const et = edgeType(cur.r, cur.c, nr, nc);
                  if (et === E.NONE || et === E.DOOR) {
                    seen.add(`${nr},${nc}`);
                    queue.push({ r: nr, c: nc });
                  }
                }
              }
            }
          }

          // この洗面所連結成分がLDKと廊下の両方に接続（扉または壁なし）しているか判定
          let connectsToLDK = false;
          let connectsToCorridor = false;

          for (const cell of comp) {
            for (const {dr,dc} of dirs) {
              const nr = cell.r + dr, nc = cell.c + dc;
              if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID && grid[nr] && grid[nr][nc] && (!vSet || vSet.has(`${nr},${nc}`))) {
                const targetType = grid[nr][nc].type;
                const et = edgeType(cell.r, cell.c, nr, nc);
                if (et === E.NONE || et === E.DOOR) {
                  if (targetType === T.LDK) {
                    connectsToLDK = true;
                  } else if (targetType === T.CORRIDOR) {
                    connectsToCorridor = true;
                  }
                }
              }
            }
          }

          if (connectsToLDK && connectsToCorridor) {
            return true;
          }
        }
      }
    }
    return false;
  }

  // 田の字プラン判定: 和室4部屋が田の字（2×2）に隣接し、襖（ドア）で直結しているかを判定
  function hasTanojiWashitsu(visited) {
    const washitsuRooms = new Map();
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const cell = grid[r][c];
        if (!cell || cell.type !== T.ROOM || cell.label !== '和室' || !cell.roomId) continue;
        const key = `${r},${c}`;
        if (visited && !visited.has(key)) continue;
        if (!washitsuRooms.has(cell.roomId)) {
          washitsuRooms.set(cell.roomId, {
            id: cell.roomId,
            cells: [],
            minR: r, maxR: r,
            minC: c, maxC: c,
            sumR: 0, sumC: 0
          });
        }
        const rm = washitsuRooms.get(cell.roomId);
        rm.cells.push({r, c});
        rm.minR = Math.min(rm.minR, r);
        rm.maxR = Math.max(rm.maxR, r);
        rm.minC = Math.min(rm.minC, c);
        rm.maxC = Math.max(rm.maxC, c);
        rm.sumR += r;
        rm.sumC += c;
      }
    }

    if (washitsuRooms.size < 4) return false;

    // ドア接続関係の集計
    const connected = new Map();
    for (const id of washitsuRooms.keys()) connected.set(id, new Set());

    const dirs = [{dr:0, dc:1}, {dr:1, dc:0}];
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const c1 = grid[r][c];
        if (!c1 || c1.type !== T.ROOM || c1.label !== '和室' || !c1.roomId) continue;
        for (const {dr, dc} of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr >= GRID || nc >= GRID) continue;
          const c2 = grid[nr][nc];
          if (!c2 || c2.type !== T.ROOM || c2.label !== '和室' || !c2.roomId) continue;
          if (c1.roomId === c2.roomId) continue;
          if (edgeType(r, c, nr, nc) === E.DOOR) {
            connected.get(c1.roomId)?.add(c2.roomId);
            connected.get(c2.roomId)?.add(c1.roomId);
          }
        }
      }
    }

    // パターン1: 2×2のセル交差点で4つの異なる和室が接合しているかチェック
    for (let r = 0; r < GRID - 1; r++) {
      for (let c = 0; c < GRID - 1; c++) {
        const cTL = grid[r][c],   cTR = grid[r][c+1];
        const cBL = grid[r+1][c], cBR = grid[r+1][c+1];
        if (cTL?.label === '和室' && cTR?.label === '和室' && cBL?.label === '和室' && cBR?.label === '和室') {
          const idTL = cTL.roomId, idTR = cTR.roomId;
          const idBL = cBL.roomId, idBR = cBR.roomId;
          const set = new Set([idTL, idTR, idBL, idBR]);
          if (set.size === 4) {
            if (connected.get(idTL)?.has(idTR) &&
                connected.get(idBL)?.has(idBR) &&
                connected.get(idTL)?.has(idBL) &&
                connected.get(idTR)?.has(idBR)) {
              return true;
            }
          }
        }
      }
    }

    // パターン2: 各和室の重心・位置関係と接続ループによる判定（サイズ混在・境界オフセット対応）
    const roomList = Array.from(washitsuRooms.values()).map(rm => ({
      id: rm.id,
      avgR: rm.sumR / rm.cells.length,
      avgC: rm.sumC / rm.cells.length
    }));

    const n = roomList.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        for (let k = 0; k < n; k++) {
          if (k === i || k === j) continue;
          for (let l = 0; l < n; l++) {
            if (l === i || l === j || l === k) continue;
            const TL = roomList[i], TR = roomList[j];
            const BL = roomList[k], BR = roomList[l];
            if (TR.avgC > TL.avgC && BR.avgC > BL.avgC && BL.avgR > TL.avgR && BR.avgR > TR.avgR) {
              if (connected.get(TL.id)?.has(TR.id) &&
                  connected.get(BL.id)?.has(BR.id) &&
                  connected.get(TL.id)?.has(BL.id) &&
                  connected.get(TR.id)?.has(BR.id)) {
                return true;
              }
            }
          }
        }
      }
    }

    return false;
  }

  // 隠し部屋判定: 玄関からの動線において、「収納」を通らないと到達できない居室（洋室・和室・LDK）が存在するか
  function hasHiddenRoom(visited) {
    if (!STAGE) return false;
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    const visitedNoCloset = new Set(entCells.map(c => `${c.r},${c.c}`));
    const queue = entCells.map(c => ({ r: c.r, c: c.c }));
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];

    while (queue.length) {
      const cur = queue.shift();
      for (const {dr,dc} of dirs) {
        const nr = cur.r+dr, nc = cur.c+dc;
        const key = `${nr},${nc}`;
        if (nr<0||nr>=GRID||nc<0||nc>=GRID||visitedNoCloset.has(key)) continue;
        const nextCell = grid[nr][nc];
        if (!nextCell || (nextCell.type === T.CLOSET && !(typeof DXStage3 !== 'undefined' && DXStage3.isGarageCell(nextCell)))) continue; // 収納は通り抜けない
        const et = edgeType(cur.r, cur.c, nr, nc);
        if (et === E.NONE || et === E.DOOR) {
          visitedNoCloset.add(key);
          queue.push({r:nr, c:nc});
        }
      }
    }

    // 通常のBFS(visited)で到達できる居室の中で、収納を迂回できない部屋が存在するかチェック
    for (let r=0; r<GRID; r++) {
      for (let c=0; c<GRID; c++) {
        const cell = grid[r][c];
        if (cell && (cell.type === T.ROOM || cell.type === T.LDK)) {
          const key = `${r},${c}`;
          if (visited && visited.has(key) && !visitedNoCloset.has(key)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /* ============================================================
     COMBO MASTER DATA (26 TYPES) & DETECTION
  ============================================================ */
  const COMBO_MASTER_LIST = [
    { id: 1,  name: '水回り集約',     category: '王道',     bonus: '+0.8〜2万', icon: 'ph-drop',             hint: '風呂・トイレ・洗面所をまとめて配置すると…？', desc: '風呂・トイレ・洗面が隣接（部分集約+0.8万 / 全集約+2.0万）' },
    { id: 2,  name: '家事ラク動線',   category: '王道',     bonus: '+1.0万', icon: 'ph-washing-machine',  hint: '料理と洗濯の移動をスムーズに',             desc: 'LDKと洗面所が直通で接続' },
    { id: 3,  name: '日当たり良好',   category: '王道',     bonus: '+1.5万', icon: 'ph-sun',              hint: 'リビングを一番明るい方角へ',               desc: '南側（下辺）外壁に面する窓付きLDK' },
    { id: 4,  name: '完全防音',       category: '王道',     bonus: '+1.0万', icon: 'ph-ear-slash',        hint: 'トイレの音やプライバシーを守る配置',       desc: 'トイレが廊下を挟んで居室に接続' },
    { id: 5,  name: '古き良き日本家屋', category: '王道',   bonus: '+5.0万', icon: 'ph-house-line',       hint: '伝統的な和室の並び（田の字）',             desc: '和室4部屋が2×2の田の字型に直結' },
    { id: 6,  name: '陽だまりの家',   category: '王道',     bonus: '+2.0万', icon: 'ph-sun',              hint: '外壁にたくさんの窓を配置',                 desc: '建物全体の窓が8〜14箇所' },
    { id: 7,  name: 'セレブ浴室',     category: '王道',     bonus: '+4.0万', icon: 'ph-bathtub',          hint: 'ゆったり足を伸ばせる大きなお風呂',         desc: '浴室が4〜7マス連結' },
    { id: 8,  name: '倉庫付き物件',   category: '王道',     bonus: '+3.0万', icon: 'ph-package',          hint: '荷物が多くても安心の収納スペース',         desc: '収納が4〜7マス連結' },
    { id: 9,  name: '食欲減退',       category: 'NG',       bonus: '-3.0万', icon: 'ph-warning',          hint: '食事の場と便器が近すぎる…',               desc: 'LDKとトイレが直結ドア' },
    { id: 10, name: '玄関直風呂',     category: 'NG',       bonus: '-2.0万', icon: 'ph-warning',          hint: 'ドアを開けたらすぐにお風呂場',             desc: '玄関と浴室が直結ドア' },
    { id: 11, name: 'バカデカトイレ', category: '珍間取り', bonus: '+2.5万', icon: 'ph-toilet',           hint: 'トイレに情熱を注ぎすぎた空間',             desc: 'トイレが4マス以上連結' },
    { id: 12, name: 'もはや銭湯',     category: '珍間取り', bonus: '+4.0万', icon: 'ph-shower',           hint: '家の中に広大な温泉施設…？',               desc: '浴室が8マス以上連結' },
    { id: 13, name: '収納が本体',     category: '珍間取り', bonus: '+2.5万', icon: 'ph-package',          hint: '住居というより倉庫',                       desc: '収納が8マス以上連結' },
    { id: 14, name: '究極のオープン', category: '珍間取り', bonus: '+3.5万', icon: 'ph-door',             hint: '廊下を一切作らず全ての部屋を繋ぐ',         desc: '廊下0マスで居室・LDK合計4室以上' },
    { id: 15, name: '封印されし闇',   category: '珍間取り', bonus: '+5.0万', icon: 'ph-ghost',            hint: '入口も窓も存在しない謎の密室',             desc: '到達不能かつ窓なしの部屋' },
    { id: 16, name: '水門',           category: '珍間取り', bonus: '+1.5万', icon: 'ph-waves',            hint: '玄関から水回りにしか行けない構造',         desc: '玄関隣接が水回りのみ' },
    { id: 17, name: '秘密のトイレ',   category: '珍間取り', bonus: '+1.0万', icon: 'ph-lock-key',         hint: 'クローゼットの奥に潜む便器',               desc: '収納経由でのみ入れるトイレ' },
    { id: 18, name: '隠し部屋',       category: '珍間取り', bonus: '+1.5万', icon: 'ph-door',             hint: '収納の奥に広がるプライベート空間',         desc: '収納経由でのみ入れる居室' },
    { id: 19, name: 'トイレビュッフェ', category: 'NG',       bonus: '-1.5万', icon: 'ph-toilet',         hint: '廊下にずらりと並ぶ便器',                   desc: '1つの廊下にトイレ3つ以上隣接' },
    { id: 20, name: 'スケルトンバス', category: 'NG',       bonus: '-1.0万', icon: 'ph-shower',           hint: '玄関正面の廊下の突き当たりが浴室',         desc: '玄関から廊下一直線の先に浴室ドア（洗面所等を挟めば回避）' },
    { id: 21, name: '無限回廊',       category: '珍間取り', bonus: '+1.5万', icon: 'ph-arrows-clockwise', hint: '廊下がぐるりと一周ループ',                 desc: '廊下が環状に連結' },
    { id: 22, name: 'マトリョーシカ', category: 'NG',       bonus: '-1.0万', icon: 'ph-tree-structure',   hint: '部屋の奥に部屋、その奥にさらに部屋',       desc: '居室を3室以上連続で通り抜け' },
    { id: 23, name: 'プライバシーゼロ', category: 'NG',     bonus: '-1.5万', icon: 'ph-eye',            hint: 'お風呂やトイレが通り道になっている',       desc: '浴室またはトイレが通り抜け動線' },
    { id: 24, name: 'ガラス張りハウス', category: '珍間取り', bonus: '+3.0万', icon: 'ph-sparkle',        hint: '壁一面が窓だらけのパノラマ住宅',           desc: '建物全体の窓が15箇所以上' },
    { id: 25, name: '大ホワイエ',       category: '王道',     bonus: '+2〜4万', icon: 'ph-columns',        hint: '玄関を入った先に、広間のようなゆったりとした廊下（2×3以上）を設けると…？', desc: '玄関から広がるエントランスホール（2×3で+2.0万 / 特大で+4.0万）' },
    { id: 26, name: 'ロングコリドー',   category: '珍間取り', bonus: '+2.5万', icon: 'ph-arrows-left-right', hint: '縦または横に、一直線に伸びる長い廊下（7マス以上）を作ると…？',             desc: '視線がすっと抜ける一本の長廊下（直線7マス以上の連続廊下）' },
    { id: 27, name: '箱庭のある暮らし', category: '王道',     bonus: '+0.3万', icon: 'ph-plant',            hint: '建物に囲まれた憩いのプライベートガーデン（4マス以上連結）を設けると…？', desc: '占有枠内に4マス以上連結した庭' },
    { id: 28, name: '広大なる庭園',     category: '王道',     bonus: '+0.6万', icon: 'ph-tree',             hint: '四季を愛でる贅沢なガーデンスペース（8マス以上連結）を確保すると…？',     desc: '占有枠内に8マス以上連結した庭' },
    { id: 29, name: 'もはや公園',       category: '珍間取り', bonus: '+1.2万', icon: 'ph-tree',             hint: '家よりも広大な敷地を庭にしてしまうと…？',                                 desc: '占有枠内の庭が12マス以上連結、または合計12マス以上で延床面積以上' },
    { id: 30, name: '要塞化',           category: '珍間取り', bonus: '+2.0万', icon: 'ph-shield-check',     hint: '外界の視線と光を完全に遮断した空間を作ると…？',                         desc: '居室・LDKがあるのに外壁窓が0箇所（完全遮光）' },
    { id: 31, name: 'パークビュー',     category: '立地',     bonus: '+1〜1.5万', icon: 'ph-tree',           hint: '南側公園立地の物件で、南向きに遮蔽なしの窓を向けると…？',               desc: '公園側へ遮られず面する窓付きLDK(+1.5万)または居室(+1.0万)' },
    { id: 32, name: '公園つづきの庭',   category: '立地',     bonus: '+0.8万', icon: 'ph-plant',            hint: '南側公園立地の物件で、南へ開けた専用庭を作ると…？',                     desc: '公園側へ遮蔽なく繋がる3マス以上の専用庭' },
    { id: 33, name: 'オーシャンビュー', category: '立地',     bonus: '+1.2〜2万', icon: 'ph-waves',          hint: '海沿い立地の物件で、海側へ遮蔽なしの窓を向けると…？',                   desc: '海側へ遮られず面する窓付きLDK(+2.0万)または居室(+1.2万)' },
    { id: 34, name: '海見えビューバス', category: '立地',     bonus: '+1.5万', icon: 'ph-bathtub',          hint: '海沿い立地の物件で、独立浴室を海側に面させると…？',                     desc: '海側外壁に赤壁なしで遮蔽なく面する独立浴室（UB不可）' },
    { id: 35, name: '桜並木ビュー',     category: '立地',     bonus: '+1.5〜2万', icon: 'ph-flower-lotus',   hint: '桜並木立地の物件で、桜側へ窓を向けると…？（和室ならさらに…？）',       desc: '桜側へ遮蔽なく面する窓付き和室(+2.0万)またはLDK/洋室(+1.5万)' },
    { id: 36, name: '幹線道路の騒音',   category: 'NG',       bonus: '-1.5万', icon: 'ph-warning',          hint: '幹線道路沿いの物件で、道路側へ居室/LDKの窓を向けると…',                 desc: '幹線道路側へ遮蔽なく直面する窓付きLDK・居室' },
    { id: 37, name: '防音緩衝レイアウト', category: '立地',   bonus: '+1.2万', icon: 'ph-shield-check',     hint: '幹線道路沿いで道路側窓を0にし、収納・水回り・廊下や赤壁を緩衝帯に！',   desc: '道路側の居室/LDK窓をゼロにし、緩衝部屋または遮音赤壁を配置' },
    { id: 38, name: '駅前好立地',       category: '立地',     bonus: '+1.5〜2万', icon: 'ph-train',          hint: '駅前立地の物件で玄関動線を繋ぐと…？（延床16ﾏｽ以下で高評価！）',        desc: '駅前物件で全室到達（延床16ﾏｽ以下で+2.0万・通常+1.5万・維持費-20%）' }
  ];
  if (typeof DXStage3 !== 'undefined' && Array.isArray(DXStage3.COMBO_MASTER_ITEMS)) {
    COMBO_MASTER_LIST.push(...DXStage3.COMBO_MASTER_ITEMS);
  }

  function getPendingNewCombos(combos) {
    ensureGameState();
    const discoveredSet = new Set(GameState.discovered.combos || []);
    const pending = [];
    if (Array.isArray(combos)) {
      for (const c of combos) {
        if (c && c.name && !discoveredSet.has(c.name) && !pending.includes(c.name)) {
          pending.push(c.name);
        }
      }
    }
    return pending;
  }

  function recordDiscoveredCombos(combos) {
    if (window._inFreeMode) return [];
    ensureGameState();
    const newlyDiscovered = [];
    if (Array.isArray(combos)) {
      for (const c of combos) {
        if (c && c.name && !GameState.discovered.combos.includes(c.name)) {
          GameState.discovered.combos.push(c.name);
          newlyDiscovered.push(c.name);
        }
      }
    }
    if (newlyDiscovered.length > 0) {
      saveGame();
    }
    return newlyDiscovered;
  }

  function getPendingNewFurniture(furnitureIds) {
    ensureGameState();
    const discoveredSet = new Set(GameState.discovered.furniture || []);
    const cat = window.FurnitureCatalog || null;
    const pending = [];
    if (Array.isArray(furnitureIds)) {
      for (const rawId of furnitureIds) {
        const id = (cat && cat.normalizeAssetId) ? (cat.normalizeAssetId(rawId) || rawId) : rawId;
        if (id && (!cat || cat.getById(id)) && !discoveredSet.has(id) && !pending.includes(id)) {
          pending.push(id);
        }
      }
    }
    return pending;
  }

  function recordDiscoveredFurniture(furnitureIds) {
    if (window._inFreeMode) return [];
    ensureGameState();
    const cat = window.FurnitureCatalog || null;
    const newlyDiscovered = [];
    if (Array.isArray(furnitureIds)) {
      for (const rawId of furnitureIds) {
        const id = (cat && cat.normalizeAssetId) ? (cat.normalizeAssetId(rawId) || rawId) : rawId;
        if (id && (!cat || cat.getById(id)) && !GameState.discovered.furniture.includes(id)) {
          GameState.discovered.furniture.push(id);
          newlyDiscovered.push(id);
        }
      }
    }
    if (newlyDiscovered.length > 0) {
      saveGame();
    }
    return newlyDiscovered;
  }

  function getDiscoveredMasterComboCount() {
    ensureGameState();
    const set = new Set(GameState.discovered.combos || []);
    return COMBO_MASTER_LIST.filter(item => set.has(item.name)).length;
  }

  function getDiscoveredFurnitureCount() {
    ensureGameState();
    const set = new Set(GameState.discovered.furniture || []);
    const cat = window.FurnitureCatalog || null;
    if (!cat || !Array.isArray(cat.ITEMS)) return set.size;
    return cat.ITEMS.filter(item => set.has(item.id)).length;
  }

  function backfillDiscoveredFurnitureFromProperties() {
    ensureGameState();
    if (!Array.isArray(GameState.properties) || !window.PixelRenderer || typeof window.PixelRenderer.buildFurniturePlan !== 'function') {
      return;
    }
    const cat = window.FurnitureCatalog || null;
    const discoveredSet = new Set(GameState.discovered.furniture || []);
    let changed = false;
    for (const p of GameState.properties) {
      if (!p) continue;
      if (Array.isArray(p.discoveredFurniture)) {
        for (const rawId of p.discoveredFurniture) {
          const id = (cat && cat.normalizeAssetId) ? (cat.normalizeAssetId(rawId) || rawId) : rawId;
          if (id && (!cat || cat.getById(id)) && !discoveredSet.has(id)) {
            discoveredSet.add(id);
            GameState.discovered.furniture.push(id);
            changed = true;
          }
        }
        continue;
      }
      const normGrid = normalizeGridForRender(p.propertyGrid);
      if (!normGrid) {
        p.discoveredFurniture = [];
        continue;
      }
      const pseudoStage = {
        id: p.level || p.propertyNo || 0,
        location: p.location || null,
        lotType: p.lotType || '',
        entranceCells: p.entranceCells || null,
        entranceFacing: p.entranceFacing || 'bottom',
        customCombo: p.customCombo || null,
        client: { name: p.clientName || '', typeBadge: p.clientTypeBadge || '' },
        renovation: p.isRenovation ? { title: p.renovationTitle || 'リフォーム' } : null
      };
      try {
        const plan = window.PixelRenderer.buildFurniturePlan(normGrid, p.combosList || [], null, pseudoStage);
        const ids = (plan && Array.isArray(plan.catalogIds))
          ? plan.catalogIds
          : (window.PixelRenderer.collectFurnitureCatalogIds ? window.PixelRenderer.collectFurnitureCatalogIds(plan) : []);
        p.discoveredFurniture = ids;
        for (const id of ids) {
          if (id && (!cat || cat.getById(id)) && !discoveredSet.has(id)) {
            discoveredSet.add(id);
            GameState.discovered.furniture.push(id);
            changed = true;
          }
        }
      } catch (e) {}
    }
    if (changed) {
      saveGame();
    }
  }

  function detectCombos(counts, visited) {
    const combos = [];
    
    // NGコンボ（生活導線・衛生上の問題）
    if (hasDirectConnection(grid, T.LDK, T.TOILET)) {
      combos.push({ name:'食欲減退', bonus:-3.0, icon:'ph-warning text-red-600', type:'funny',
        text:'【NG】食欲減退 — 食事の場とトイレが直結、においと音が直撃 (-3.0万)' });
    }
    if (hasDirectConnection(grid, T.ENTRANCE, T.BATH)) {
      combos.push({ name:'玄関直風呂', bonus:-2.0, icon:'ph-warning text-red-600', type:'funny',
        text:'【NG】玄関直風呂 — 玄関あけたらすぐ風呂、宅配便が来たら大惨事 (-2.0万)' });
    }

    // 統合サイズコンボ（同種ピース統合で生まれた大きな水回り・収納）
    // トイレ: 4マス以上で珍間取り / 浴室: 4マス以上で王道、8マス以上で珍間取り / 収納: 4マス以上で王道、8マス以上で珍間取り
    if (counts.maxToiletSize >= 4) {
      combos.push({ name:'バカデカトイレ', bonus:2.5, icon:'ph-toilet text-purple-600', type:'funny',
        text:`【珍間取り】バカデカトイレ — トイレが${counts.maxToiletSize}マス連結、何を目指しているのか (+2.5万)` });
    }
    if (counts.maxBathSize >= 8) {
      combos.push({ name:'もはや銭湯', bonus:4.0, icon:'ph-shower text-cyan-600', type:'funny',
        text:`【珍間取り】もはや銭湯 — 浴室が${counts.maxBathSize}マス連結、住居より風呂が主役 (+4.0万)` });
    } else if (counts.maxBathSize >= 4) {
      combos.push({ name:'セレブ浴室', bonus:4.0, icon:'ph-bathtub text-cyan-600', type:'good',
        text:`【王道】セレブ浴室 — 浴室が${counts.maxBathSize}マス連結、足を伸ばして入れる贅沢 (+4.0万)` });
    }
    if (counts.maxClosetSize >= 8) {
      combos.push({ name:'収納が本体', bonus:2.5, icon:'ph-package text-amber-600', type:'funny',
        text:`【珍間取り】収納が本体 — 収納が${counts.maxClosetSize}マス連結、もはや倉庫に住んでいる (+2.5万)` });
    } else if (counts.maxClosetSize >= 4) {
      combos.push({ name:'倉庫付き物件', bonus:3.0, icon:'ph-package text-amber-600', type:'good',
        text:`【王道】倉庫付き物件 — 収納が${counts.maxClosetSize}マス連結、荷物が多くても安心 (+3.0万)` });
    }

    // 新コンボ1: 古き良き日本家屋（田の字プラン）
    if (hasTanojiWashitsu(visited)) {
      combos.push({ name:'古き良き日本家屋', bonus:5.0, icon:'ph-house-line text-emerald-600', type:'good',
        text:'【王道】古き良き日本家屋 — 和室4部屋が田の字に直結する伝統的構造 (+5.0万)' });
    }

    // 新コンボ2: 究極のオープン（全室オープン構造：廊下ゼロかつ全室到達）
    const livingRooms = counts.ldkRooms + counts.bedRooms;
    if (counts.corridor === 0 && livingRooms >= 4 && counts.unreachable === 0) {
      combos.push({ name:'究極のオープン', bonus:3.5, icon:'ph-door text-teal-600', type:'funny',
        text:'【珍間取り】究極のオープン — 廊下ゼロで居室が直結 (+3.5万)' });
    }
    // 新コンボ2: 封印されし闇（到達不能かつ実窓なしの部屋）
    if (counts.unreachable > 0) {
      const unreachRooms = new Map();
      const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
      for (let r=0; r<GRID; r++) {
        for (let c=0; c<GRID; c++) {
          const cell = grid[r][c];
          if (cell.type === T.EMPTY || cell.type === T.GARDEN || cell.type === T.OBSTACLE || cell.type === T.ENTRANCE || cell.type === T.CORRIDOR) continue;
          if (!visited.has(`${r},${c}`)) {
            const rid = cell.roomId || `${r},${c}`;
            if (!unreachRooms.has(rid)) unreachRooms.set(rid, false);
            for (const {dr,dc} of dirs) {
              const nr=r+dr, nc=c+dc;
              if (edgeType(r, c, nr, nc) === E.WINDOW && !hasSolidWall(r, c, nr, nc)) {
                unreachRooms.set(rid, true);
                break;
              }
            }
          }
        }
      }
      let sealed = false;
      for (const hasWin of unreachRooms.values()) {
        if (!hasWin) { sealed = true; break; }
      }
      if (sealed) {
        combos.push({ name:'封印されし闇', bonus:5.0, icon:'ph-ghost text-purple-600', type:'funny',
          text:'【珍間取り】封印されし闇 — 窓もない絶対到達不能部屋 (+5.0万)' });
      }
    }
    // 新コンボ3: 水門（玄関の周囲が水回りのみ）
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    let waterGate = true;
    let hasNext = false;
    const dirs=[{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
    for (const ec of entCells) {
      for (const {dr,dc} of dirs) {
        const nr=ec.r+dr, nc=ec.c+dc;
        if (nr>=0&&nr<GRID&&nc>=0&&nc<GRID) {
          if (entCells.some(c => c.r === nr && c.c === nc)) continue;
          const et = edgeType(ec.r, ec.c, nr, nc);
          if (et === E.DOOR || et === E.NONE) {
            hasNext = true;
            const type = grid[nr][nc].type;
            if (type !== T.BATH && type !== T.TOILET && type !== T.WASHROOM) waterGate = false;
          }
        }
      }
    }
    if (hasNext && waterGate) {
      combos.push({ name:'水門', bonus:1.5, icon:'ph-waves text-blue-600', type:'funny',
        text:'【珍間取り】水門 — 玄関から水回りしか行けない (+1.5万)' });
    }
    // 新コンボ4: 秘密のトイレ（トイレ部屋単位で、収納からのみ入れるトイレがあるか）
    const toiletStats = new Map();
    for (let r=0; r<GRID; r++) {
      for (let c=0; c<GRID; c++) {
        const cell = grid[r][c];
        if (cell.type === T.TOILET && visited.has(`${r},${c}`)) {
          const rid = cell.roomId ? `id_${cell.roomId}` : `${r},${c}`;
          if (!toiletStats.has(rid)) toiletStats.set(rid, { closet: false, nonCloset: false });
          const st = toiletStats.get(rid);
          for (const {dr,dc} of dirs) {
            const nr = r+dr, nc = c+dc;
            if (nr>=0&&nr<GRID&&nc>=0&&nc<GRID) {
              const et = edgeType(r, c, nr, nc);
              if (et === E.NONE || et === E.DOOR) {
                const nb = grid[nr][nc];
                if (!nb || nb.type === T.EMPTY || nb.type === T.GARDEN || nb.type === T.OBSTACLE) continue;
                const nbRid = nb.roomId ? `id_${nb.roomId}` : `${nr},${nc}`;
                if (nbRid === rid) continue;
                if (nb.type === T.CLOSET && !(typeof DXStage3 !== 'undefined' && DXStage3.isGarageCell(nb))) st.closet = true;
                else st.nonCloset = true;
              }
            }
          }
        }
      }
    }
    if (Array.from(toiletStats.values()).some(st => st.closet && !st.nonCloset)) {
      combos.push({ name:'秘密のトイレ', bonus:1.0, icon:'ph-lock-key text-slate-600', type:'funny',
        text:'【珍間取り】秘密のトイレ — 収納の奥に潜む便器 (+1.0万)' });
    }

    // 新コンボ5: 隠し部屋（収納を通らないと行けない居室）
    if (hasHiddenRoom(visited)) {
      combos.push({ name:'隠し部屋', bonus:1.5, icon:'ph-door text-purple-600', type:'funny',
        text:'【珍間取り】隠し部屋 — 収納の奥に広がる秘密空間 (+1.5万)' });
    }

    // 1. 水回り集約: 風呂・トイレ・洗面が相互に隣接（全集約: +2.0万 / 部分集約: +0.8万）
    const wetTier = wetAdjacencyCluster(visited);
    if (wetTier >= 2) {
      const plumbLv = getStaffSkillLevel('plumber');
      const extraBonus = plumbLv > 0 ? ([0, 0.3, 0.6, 1.0][plumbLv] || 0.3) : 0;
      const b = 2.0 + extraBonus;
      const bDesc = plumbLv > 0 ? ` (+${b.toFixed(1)}万 配管バフLv${plumbLv})` : ' (+2.0万)';
      combos.push({ name:'水回り集約', bonus:b, icon:'ph-drop text-blue-600', type:'good',
        text:`【王道】水回り集約（全集約） — 風呂・トイレ・洗面が集中${bDesc}` });
    } else if (wetTier === 1) {
      const plumbLv = getStaffSkillLevel('plumber');
      const extraBonus = plumbLv > 0 ? ([0, 0.1, 0.2, 0.4][plumbLv] || 0.1) : 0;
      const b = 0.8 + extraBonus;
      const bDesc = plumbLv > 0 ? ` (+${b.toFixed(1)}万 配管バフLv${plumbLv})` : ' (+0.8万)';
      combos.push({ name:'水回り集約', bonus:b, icon:'ph-drop text-blue-600', type:'good',
        text:`【王道】水回り集約（部分） — 2箇所の水回りが隣接${bDesc}` });
    }
    // 2. 家事ラク動線: LDKと洗面所が直通接続
    if (hasDirectConnection(grid, T.LDK, T.WASHROOM)) {
      combos.push({ name:'家事ラク動線', bonus:1.0, icon:'ph-washing-machine text-teal-600', type:'good',
        text:'【王道】家事ラク動線 — キッチン↔洗面直通 (+1.0万)' });
    }
    // 3. 日当たり良好: LDKが敷地南側（下辺）外壁に面する
    if (ldkFacesSouth()) {
      combos.push({ name:'日当たり良好', bonus:1.5, icon:'ph-sun text-amber-500', type:'good',
        text:'【王道】日当たり良好 — 南向きLDK (+1.5万)' });
    }
    // 4. 完全防音: トイレが廊下から入れ、居室/LDKに直結しない
    if (toiletHasCorridor(visited)) {
      combos.push({ name:'完全防音', bonus:1.0, icon:'ph-ear-slash text-slate-600', type:'good',
        text:'【王道】完全防音 — トイレ廊下隔離でプライバシー保護 (+1.0万)' });
    }
    // 5. トイレビュッフェ: 1廊下に3トイレ以上
    if (toiletBuffet(visited)) {
      combos.push({ name:'トイレビュッフェ', bonus:-1.5, icon:'ph-toilet text-purple-600', type:'funny',
        text:'【NG】トイレビュッフェ — 廊下に便器が並ぶ異常事態 (-1.5万)' });
    }
    // 6. スケルトンバス: 玄関正面の廊下突き当たりに浴室ドア（他室を挟めば視線遮断・玄関直風呂とは重複させない）
    if (!combos.some(c => c.name === '玄関直風呂') && skeletonBath()) {
      combos.push({ name:'スケルトンバス', bonus:-1.0, icon:'ph-shower text-cyan-600', type:'funny',
        text:'【NG】スケルトンバス — 玄関正面の廊下突き当たりが風呂で丸見え (-1.0万)' });
    }
    // 7. 無限回廊: 廊下ループ検出
    if (infiniteLoop(visited)) {
      combos.push({ name:'無限回廊', bonus:1.5, icon:'ph-arrows-clockwise text-indigo-600', type:'funny',
        text:'【珍間取り】無限回廊 — 謎の回遊動線を評価 (+1.5万)' });
    }
    // 8. マトリョーシカ: 3室以上通り抜け
    if (matroshka(visited)) {
      combos.push({ name:'マトリョーシカ', bonus:-1.0, icon:'ph-tree-structure text-rose-600', type:'funny',
        text:'【NG】マトリョーシカ — 部屋の中に部屋がある迷宮 (-1.0万)' });
    }
    // 9. プライバシーゼロ: トイレ・風呂の通り抜け
    if (walkthroughWater(visited)) {
      combos.push({ name:'プライバシーゼロ', bonus:-1.5, icon:'ph-eye text-red-600', type:'funny',
        text:'【NG】プライバシーゼロ — トイレ・風呂が通り抜け動線 (-1.5万)' });
    }

    // 10. 窓関連コンボ（窓の数による王道・珍間取り判定）
    const winCount = countWindows(grid);
    const hasLiving = (counts.bedRooms + counts.ldkRooms) > 0;
    if (hasLiving && winCount === 0) {
      combos.push({ name:'要塞化', bonus:2.0, icon:'ph-shield-check text-slate-700', type:'funny',
        text:'【珍間取り】要塞化 — 外界の視線と光を拒絶した完全遮光空間 (+2.0万)' });
    } else if (winCount >= 8 && winCount <= 14) {
      combos.push({ name:'陽だまりの家', bonus:2.0, icon:'ph-sun text-amber-500', type:'good',
        text:`【王道】陽だまりの家 — 窓${winCount}箇所で光と風が通る (+2.0万)` });
    } else if (winCount >= 15) {
      combos.push({ name:'ガラス張りハウス', bonus:3.0, icon:'ph-sparkle text-cyan-600', type:'funny',
        text:`【珍間取り】ガラス張りハウス — 窓${winCount}箇所の超パノラマビュー (+3.0万)` });
    }

    // 11. 廊下空間のこだわりコンボ
    const foyerTier = hasGrandFoyer(visited);
    if (foyerTier === 2) {
      combos.push({ name:'大ホワイエ', bonus:4.0, icon:'ph-columns text-amber-500', type:'good',
        text:'【王道】大ホワイエ（特大） — 玄関から広がる壮大なエントランス空間 (+4.0万)' });
    } else if (foyerTier === 1) {
      combos.push({ name:'大ホワイエ', bonus:2.0, icon:'ph-columns text-amber-500', type:'good',
        text:'【王道】大ホワイエ — 玄関から広がる贅沢なエントランスホール (+2.0万)' });
    }
    if (hasLongCorridor(visited)) {
      combos.push({ name:'ロングコリドー', bonus:2.5, icon:'ph-arrows-left-right text-teal-600', type:'funny',
        text:'【珍間取り】ロングコリドー — 視線がすっと抜ける7マス以上の長廊下 (+2.5万)' });
    }

    // 庭園コンボ（余白庭の積極活用 & 珍間取り）
    const maxGardenBlock = counts.maxGardenCluster || 0;
    const totalGarden = counts.marginGardenCells || 0;
    const flCells = counts.floorCells || 0;

    if (maxGardenBlock >= 12 || (totalGarden >= 12 && totalGarden >= flCells)) {
      combos.push({ name:'もはや公園', bonus:1.2, icon:'ph-tree text-emerald-700', type:'funny',
        text:`【珍間取り】もはや公園 — 庭が${totalGarden}マス(最大${maxGardenBlock}マス塊)。住まいというより広場、草むしりが追いつかない (+1.2万)` });
    } else if (maxGardenBlock >= 8) {
      combos.push({ name:'広大なる庭園', bonus:0.6, icon:'ph-tree text-emerald-600', type:'good',
        text:`【王道】広大なる庭園 (${maxGardenBlock}マス連結) — 四季を愛でる贅沢なガーデンスペース (+0.6万)` });
    } else if (maxGardenBlock >= 4) {
      combos.push({ name:'箱庭のある暮らし', bonus:0.3, icon:'ph-plant text-emerald-600', type:'good',
        text:`【王道】箱庭のある暮らし (${maxGardenBlock}マス連結) — 建物に囲まれた憩いのプライベートガーデン (+0.3万)` });
    }

    if (typeof DXStage2 !== 'undefined' && DXStage2.detectLocationCombos && STAGE && STAGE.location) {
      const locCombos = DXStage2.detectLocationCombos(grid, STAGE, counts, visited, edgeType, hasSolidWall);
      if (Array.isArray(locCombos) && locCombos.length > 0) combos.push(...locCombos);
    }
    if (typeof DXStage3 !== 'undefined' && DXStage3.detectStage3Combos) {
      const s3Combos = DXStage3.detectStage3Combos(grid, STAGE, counts, visited, edgeType, hasSolidWall, calcFootprintStats);
      if (Array.isArray(s3Combos) && s3Combos.length > 0) combos.push(...s3Combos);
    }

    return combos;
  }

  function walkthroughWater(visited = null) {
    const vSet = (visited && typeof visited.has === 'function') ? visited : null;
    const wetRooms = new Map();
    for (let r=0; r<GRID; r++) {
      for (let c=0; c<GRID; c++) {
        const cell = grid[r][c];
        if ((cell.type === T.TOILET || cell.type === T.BATH) && (!vSet || vSet.has(`${r},${c}`))) {
          if (cell.roomId && !wetRooms.has(cell.roomId)) {
            wetRooms.set(cell.roomId, new Set());
          }
          if (cell.roomId) {
            const dirs=[{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
            for (const {dr,dc} of dirs) {
              const nr=r+dr, nc=c+dc;
              if (nr>=0 && nr<GRID && nc>=0 && nc<GRID && (!vSet || vSet.has(`${nr},${nc}`))) {
                const nCell = grid[nr][nc];
                if (nCell.roomId && nCell.roomId !== cell.roomId) {
                  const et = edgeType(r, c, nr, nc);
                  if (et === E.DOOR) {
                    wetRooms.get(cell.roomId).add(nCell.roomId);
                  }
                }
              }
            }
          }
        }
      }
    }
    for (const connections of wetRooms.values()) {
      if (connections.size >= 2) return true;
    }
    return false;
  }

  // ---- Combo helpers ----
  function getNeighbors(r, c) {
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
    return dirs.map(({dr,dc}) => {
      const nr=r+dr, nc=c+dc;
      return (nr>=0&&nr<GRID&&nc>=0&&nc<GRID) ? grid[nr][nc] : null;
    }).filter(Boolean);
  }

  function wetAdjacencyCluster(visited = null) {
    const vSet = (visited && typeof visited.has === 'function') ? visited : null;
    const wetCells = [];
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const cell = grid[r][c];
        if (cell && (cell.type === T.BATH || cell.type === T.TOILET || cell.type === T.WASHROOM) && (!vSet || vSet.has(`${r},${c}`))) {
          wetCells.push({
            r, c,
            type: cell.type,
            isUB: (cell.pieceLibId === 'unit-bath' || cell.label === 'UB')
          });
        }
      }
    }
    if (wetCells.length === 0) return 0;

    const seen = new Set();
    let maxTier = 0;

    for (let i = 0; i < wetCells.length; i++) {
      const startKey = `${wetCells[i].r},${wetCells[i].c}`;
      if (seen.has(startKey)) continue;

      const compCells = [];
      const queue = [wetCells[i]];
      seen.add(startKey);

      while (queue.length > 0) {
        const cur = queue.shift();
        compCells.push(cur);

        const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
        for (const {dr, dc} of dirs) {
          const nr = cur.r + dr, nc = cur.c + dc;
          const nKey = `${nr},${nc}`;
          if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID && !seen.has(nKey) && (!vSet || vSet.has(nKey))) {
            const nCell = grid[nr][nc];
            if (nCell && (nCell.type === T.BATH || nCell.type === T.TOILET || nCell.type === T.WASHROOM)) {
              seen.add(nKey);
              queue.push({
                r: nr, c: nc,
                type: nCell.type,
                isUB: (nCell.pieceLibId === 'unit-bath' || nCell.label === 'UB')
              });
            }
          }
        }
      }

      const hasOrdinaryBath = compCells.some(c => c.type === T.BATH && !c.isUB);
      const hasOrdinaryToilet = compCells.some(c => c.type === T.TOILET);
      const hasWash = compCells.some(c => c.type === T.WASHROOM);
      const hasUB = compCells.some(c => c.isUB);

      // 全集約: 風呂・トイレ・洗面の3種すべて（またはユニットバス+洗面所）
      if ((hasOrdinaryBath && hasOrdinaryToilet && hasWash) || (hasUB && hasWash)) {
        maxTier = Math.max(maxTier, 2);
      } else {
        // 部分集約: 2種類の水回りが隣接
        const distinctPairs = (hasOrdinaryBath && hasOrdinaryToilet) ||
                              (hasOrdinaryBath && hasWash) ||
                              (hasOrdinaryToilet && hasWash) ||
                              (hasUB && (hasOrdinaryBath || hasOrdinaryToilet));
        if (distinctPairs) {
          maxTier = Math.max(maxTier, 1);
        }
      }
    }

    return maxTier;
  }

  function isDirectlyConnected(typeA, typeB) {
    for (let r=0;r<GRID;r++) for (let c=0;c<GRID;c++) {
      if (grid[r][c].type !== typeA) continue;
      for (const n of getNeighbors(r,c))
        if (n.type === typeB) return true;
    }
    return false;
  }

  function ldkFacesSouth() {
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if (grid[r][c]?.type !== T.LDK) continue;
        // LDKの南辺が窓であり、かつ南方向（下側）に遮蔽する他の部屋ピースが存在しない（敷地最南端または南庭に面している）
        if (edgeType(r, c, r + 1, c) === E.WINDOW && !hasSolidWall(r, c, r + 1, c)) {
          let blockedSouth = false;
          for (let nr = r + 1; nr < GRID; nr++) {
            const t = grid[nr][c]?.type;
            if (t && t !== T.EMPTY && t !== T.GARDEN && t !== T.OBSTACLE) {
              blockedSouth = true;
              break;
            }
          }
          if (!blockedSouth) return true;
        }
      }
    }
    return false;
  }

  function toiletHasCorridor(visited = null) {
    const vSet = (visited && typeof visited.has === 'function')
      ? visited
      : ((typeof runBFS === 'function') ? runBFS() : null);
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
    const tStats = new Map();
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const cell = grid[r][c];
        if (!cell || cell.type !== T.TOILET) continue;
        if (vSet && !vSet.has(`${r},${c}`)) continue;
        const rid = cell.roomId ? `id_${cell.roomId}` : `${r},${c}`;
        if (!tStats.has(rid)) tStats.set(rid, { hasCorridor: false, touchesLiving: false });
        const st = tStats.get(rid);
        for (const { dr, dc } of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) continue;
          const nb = grid[nr][nc];
          if (!nb || nb.type === T.EMPTY || nb.type === T.GARDEN || nb.type === T.OBSTACLE) continue;
          const et = edgeType(r, c, nr, nc);
          if (et !== E.NONE && et !== E.DOOR) continue;
          if (nb.type === T.CORRIDOR && (!vSet || vSet.has(`${nr},${nc}`))) st.hasCorridor = true;
          if (nb.type === T.LDK || nb.type === T.ROOM) st.touchesLiving = true;
        }
      }
    }
    return Array.from(tStats.values()).some(st => st.hasCorridor && !st.touchesLiving);
  }

  function toiletBuffet(visited = null) {
    const vSet = (visited && typeof visited.has === 'function')
      ? visited
      : ((typeof runBFS === 'function') ? runBFS() : null);
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
    const corrToilets = new Map();
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const cell = grid[r][c];
        if (!cell || cell.type !== T.CORRIDOR) continue;
        if (vSet && !vSet.has(`${r},${c}`)) continue;
        const corrKey = cell.roomId ? `id_${cell.roomId}` : `${r},${c}`;
        if (!corrToilets.has(corrKey)) corrToilets.set(corrKey, new Set());
        for (const { dr, dc } of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) continue;
          const nb = grid[nr][nc];
          if (!nb || nb.type !== T.TOILET) continue;
          if (vSet && !vSet.has(`${nr},${nc}`)) continue;
          const et = edgeType(r, c, nr, nc);
          if (et === E.NONE || et === E.DOOR) {
            const tKey = nb.roomId ? `id_${nb.roomId}` : `${nr},${nc}`;
            corrToilets.get(corrKey).add(tKey);
          }
        }
      }
    }
    for (const tSet of corrToilets.values()) {
      if (tSet.size >= 3) return true;
    }
    return false;
  }

  function skeletonBath() {
    if (!STAGE) return false;
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    const facing = getEntranceFacing(STAGE, grid);
    for (const ec of entCells) {
      let r = ec.r, c = ec.c;
      let dr = 0, dc = 0;
      if (facing.dir === 'bottom') dr = -1;
      else if (facing.dir === 'top') dr = 1;
      else if (facing.dir === 'left') dc = 1;
      else if (facing.dir === 'right') dc = -1;
      let passedCorridor = false;

      while (true) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) break;
        const et = edgeType(r, c, nr, nc);
        if (et !== E.NONE && et !== E.DOOR) break;
        r = nr; c = nc;
        const cell = grid[r][c];
        if (cell.type === T.CORRIDOR) {
          passedCorridor = true;
          continue;
        }
        if (cell.type === T.BATH) {
          if (passedCorridor) return true;
          break;
        }
        break;
      }
    }
    return false;
  }

  function infiniteLoop(visited) {
    if (typeof DXStage3 !== 'undefined' && typeof DXStage3.hasWalkableCorridorLoop === 'function') {
      return DXStage3.hasWalkableCorridorLoop(grid, visited, edgeType);
    }
    return false;
  }

  function matroshka(visited) {
    const adj = new Map();
    const typeMap = new Map();
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    for (const ec of entCells) {
      if (grid[ec.r] && grid[ec.r][ec.c]) grid[ec.r][ec.c].roomId = 'entrance';
    }
    
    for (let r=0; r<GRID; r++) {
      for (let c=0; c<GRID; c++) {
        const cell = grid[r][c];
        if (!cell.roomId) continue;
        typeMap.set(cell.roomId, cell.type);
        if (!adj.has(cell.roomId)) adj.set(cell.roomId, new Set());
        
        const dirs=[{dr:1,dc:0},{dr:0,dc:1}];
        for (const {dr,dc} of dirs) {
          const nr=r+dr, nc=c+dc;
          if (nr>=GRID || nc>=GRID) continue;
          const nCell = grid[nr][nc];
          if (!nCell.roomId) continue;
          if (cell.roomId !== nCell.roomId) {
            const et = edgeType(r, c, nr, nc);
            if (et === E.NONE || et === E.DOOR) {
              adj.get(cell.roomId).add(nCell.roomId);
              if (!adj.has(nCell.roomId)) adj.set(nCell.roomId, new Set());
              adj.get(nCell.roomId).add(cell.roomId);
            }
          }
        }
      }
    }
    
    const dist = new Map();
    for (const id of adj.keys()) dist.set(id, Infinity);
    dist.set('entrance', 0);
    
    let changed = true;
    while(changed) {
      changed = false;
      for (const [u, neighbors] of adj.entries()) {
        const d_u = dist.get(u);
        if (d_u === Infinity) continue;
        for (const v of neighbors) {
          const t = typeMap.get(v);
          const weight = (t === T.ROOM || t === T.LDK) ? 1 : 0;
          if (d_u + weight < dist.get(v)) {
            dist.set(v, d_u + weight);
            changed = true;
          }
        }
      }
    }
    
    let maxDist = 0;
    for (const d of dist.values()) {
      if (d !== Infinity) maxDist = Math.max(maxDist, d);
    }
    return maxDist >= 3;
  }

  // 玄関直結の広間状廊下（廊下セルのみで 2x3以上、3x2以上は通常+2.0万、2x4/4x2/3x3以上の特大は+4.0万）
  function hasGrandFoyer(visited) {
    if (!STAGE) return 0;
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    const foyerCorridor = new Set();
    const queue = [];
    const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];

    // 玄関セル自身は含めず、玄関に直結する廊下セルのみを起点とする
    for (const ec of entCells) {
      for (const {dr,dc} of dirs) {
        const nr = ec.r + dr, nc = ec.c + dc;
        if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
          const et = edgeType(ec.r, ec.c, nr, nc);
          if ((et === E.NONE || et === E.DOOR) && grid[nr][nc].type === T.CORRIDOR) {
            const key = `${nr},${nc}`;
            if (!foyerCorridor.has(key)) {
              foyerCorridor.add(key);
              queue.push({ r: nr, c: nc });
            }
          }
        }
      }
    }

    if (queue.length === 0) return 0;

    // 玄関直結の廊下連結成分を広げる（廊下セルのみ）
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const {dr,dc} of dirs) {
        const nr = cur.r + dr, nc = cur.c + dc;
        if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
          const key = `${nr},${nc}`;
          if (!foyerCorridor.has(key) && grid[nr][nc].type === T.CORRIDOR) {
            const et = edgeType(cur.r, cur.c, nr, nc);
            if (et === E.NONE || et === E.DOOR) {
              foyerCorridor.add(key);
              queue.push({ r: nr, c: nc });
            }
          }
        }
      }
    }

    // 廊下セルだけで最低6マス以上存在すること
    if (foyerCorridor.size < 6) return 0;

    // 矩形領域がすべてfoyerCorridorに含まれ、かつ内部に壁がないかを判定
    function checkRect(r0, c0, h, w) {
      if (r0 + h > GRID || c0 + w > GRID) return false;
      for (let dr = 0; dr < h; dr++) {
        for (let dc = 0; dc < w; dc++) {
          const cr = r0 + dr, cc = c0 + dc;
          if (!foyerCorridor.has(`${cr},${cc}`)) return false;
          if (dc < w - 1) {
            const et = edgeType(cr, cc, cr, cc + 1);
            if (et === E.WALL) return false;
          }
          if (dr < h - 1) {
            const et = edgeType(cr, cc, cr + 1, cc);
            if (et === E.WALL) return false;
          }
        }
      }
      return true;
    }

    let hasTier2 = false;
    let hasTier1 = false;

    // 廊下セルのみで判定: 特大(3x3, 2x4, 4x2) / 通常(2x3, 3x2)
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if (checkRect(r, c, 3, 3) || checkRect(r, c, 2, 4) || checkRect(r, c, 4, 2)) {
          hasTier2 = true;
        }
        if (checkRect(r, c, 2, 3) || checkRect(r, c, 3, 2)) {
          hasTier1 = true;
        }
      }
    }

    if (hasTier2) return 2;
    if (hasTier1) return 1;
    return 0;
  }

  // 縦または横に一直線に7マス以上連続する長廊下
  function hasLongCorridor(bfsOrVisited) {
    const vSet = (bfsOrVisited && typeof bfsOrVisited.has === 'function')
      ? bfsOrVisited
      : ((bfsOrVisited && bfsOrVisited.visited && typeof bfsOrVisited.visited.has === 'function')
        ? bfsOrVisited.visited
        : ((typeof runBFS === 'function') ? runBFS() : null));
    const checkVisited = (r, c) => {
      if (vSet) return vSet.has(`${r},${c}`);
      return true;
    };

    // 水平方向
    for (let r = 0; r < GRID; r++) {
      let currentLen = 0;
      for (let c = 0; c < GRID; c++) {
        if (grid[r][c].type === T.CORRIDOR && checkVisited(r, c)) {
          if (currentLen > 0) {
            const et = edgeType(r, c - 1, r, c);
            if (et === E.NONE || et === E.DOOR) {
              currentLen++;
            } else {
              currentLen = 1;
            }
          } else {
            currentLen = 1;
          }
          if (currentLen >= 7) return true;
        } else {
          currentLen = 0;
        }
      }
    }

    // 垂直方向
    for (let c = 0; c < GRID; c++) {
      let currentLen = 0;
      for (let r = 0; r < GRID; r++) {
        if (grid[r][c].type === T.CORRIDOR && checkVisited(r, c)) {
          if (currentLen > 0) {
            const et = edgeType(r - 1, c, r, c);
            if (et === E.NONE || et === E.DOOR) {
              currentLen++;
            } else {
              currentLen = 1;
            }
          } else {
            currentLen = 1;
          }
          if (currentLen >= 7) return true;
        } else {
          currentLen = 0;
        }
      }
    }
    return false;
  }

  /* ============================================================
     WINDOW COUNT & HELPERS
  ============================================================ */
  function countWindows(grid) {
    let count = 0;
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if (edgeType(r, c, r, c + 1) === E.WINDOW && !hasSolidWall(r, c, r, c + 1)) count++;
        if (edgeType(r, c, r + 1, c) === E.WINDOW && !hasSolidWall(r, c, r + 1, c)) count++;
        if (r === 0 && edgeType(-1, c, r, c) === E.WINDOW && !hasSolidWall(-1, c, r, c)) count++;
        if (c === 0 && edgeType(r, -1, r, c) === E.WINDOW && !hasSolidWall(r, -1, r, c)) count++;
      }
    }
    return count;
  }

  function hasAnyWindow(grid) {
    return countWindows(grid) > 0;
  }

  /* ============================================================
     SCORE CALCULATOR
  ============================================================ */
  function calcRent(counts, combos, visited) {
    const reports = [];
    let rent = 0;

    // 1. Base floor area (cost based)
    const baseRent = counts.totalBaseRent;
    rent += baseRent;
    const spaceLv = getStaffSkillLevel('space_designer');
    const spaceNote = spaceLv > 0 ? ` (空間デザインLv${spaceLv}適用)` : '';
    const isRenoStage = Boolean(STAGE && STAGE.renovation);
    if (isRenoStage) {
      reports.push({ icon:'ph-hammer text-amber-500', text:`施工規模ベース評価 (延床${counts.floorCells}ﾏｽ・基礎点 +${baseRent.toFixed(1)})` });
    } else {
      reports.push({ icon:'ph-check text-emerald-600', text:`資産価値ベース利回り (+${baseRent.toFixed(1)}万)${spaceNote}` });
    }

    // 1.5 ホスピタリティバフ
    const conLv = getStaffSkillLevel('concierge');
    if (conLv > 0) {
      const conBonus = [0, 4, 8, 12][conLv] || 5;
      reports.push({ icon:'ph-bell-ringing text-indigo-500', text:`【ホスピタリティLv${conLv}】初期満足度 +${conBonus}% (${conBonus}ヶ月バリア延長)` });
    }

    // 1.6 収納・管理バフ
    const storeLv = getStaffSkillLevel('storage_master');
    if (storeLv > 0 && counts.closetCells > 0) {
      const storeRiskRed = [0, 1.0, 2.0, 3.5][storeLv] || 1.0;
      reports.push({ icon:'ph-archive-box text-sky-500', text:`【収納・管理Lv${storeLv}】退去リスク -${storeRiskRed}% (収納物件特典)` });
    }

    // 2. Public requests
    let satisfiedCount = 0;
    for (const req of STAGE.requests) {
      const ok = req.fn ? req.fn(counts, { unreachable: counts.unreachable, visited }, STAGE) : false;
      if (ok) {
        satisfiedCount++;
        reports.push({ icon:'ph-star-fill text-amber-500', text:`【依頼達成】${req.text} (満足度UP)` });
      } else {
        reports.push({ icon:'ph-x text-rose-500', text:`【依頼未達】${req.text} (満足度低下)` });
      }
    }

    // 2.5 任意オプション (バリア延長)
    let optSatisfiedCount = 0;
    const satisfiedOptIds = [];
    if (STAGE.optionalRequests) {
      for (const opt of STAGE.optionalRequests) {
        const ok = opt.fn ? opt.fn(counts, { unreachable: counts.unreachable, visited }, STAGE) : false;
        if (ok) {
          optSatisfiedCount++;
          satisfiedOptIds.push(opt.id);
          reports.push({ icon:'ph-sparkle-fill text-amber-500', text:`【任意達成】${getOptionalReqText(opt)}` });
        }
      }
    }

    // 2.8 基礎生活設備（トイレ・風呂）ペナルティ
    let amenityPenalty = 0;
    if (!counts.hasToilet) {
      amenityPenalty += 25;
      reports.push({ icon:'ph-warning-octagon text-rose-600', text:'【欠陥】トイレ未設置 — 生活不可 (満足度-25%)' });
    }
    if (!counts.hasBath) {
      amenityPenalty += 15;
      reports.push({ icon:'ph-warning text-amber-600', text:'【不便】浴室未設置 — 銭湯必須 (満足度-15%)' });
    }
    if (counts.unitBathCount > 0 && STAGE && STAGE.requests && STAGE.requests.some(r => r.id === 'btsep')) {
      reports.push({ icon:'ph-info text-blue-500', text:'【設備】ユニットバス — 風呂トイレ同室' });
    }

    // 3. Movement factor (吸血鬼など壁抜け特注時は初代のみ免除)
    const moveFactor = Math.max(0.1, 1.0 - counts.unreachable * 0.3);
    let normalRent = rent * moveFactor;
    if (moveFactor < 1.0) {
      if (STAGE && STAGE.customCombo && STAGE.customCombo.allowUnreachable) {
        reports.push({ icon:'ph-ghost text-purple-400', text:`【特注免除】壁抜け特注により未到達密室も許容 (一般市場評価 ×${moveFactor.toFixed(1)})` });
      } else {
        reports.push({ icon:'ph-warning-octagon text-rose-500', text:`【欠陥】到達不能部屋 ×${moveFactor.toFixed(1)} (-${(rent * (1-moveFactor)).toFixed(1)}万)` });
        rent *= moveFactor;
      }
    }

    // 4. Combos & Custom Combos
    let customBonusDiff = 0;

    for (const combo of combos) {
      let b = combo.bonus;
      if (STAGE.customCombo && STAGE.customCombo.name === combo.name) {
        customBonusDiff = STAGE.customCombo.customBonus - combo.bonus;
        reports.push({ icon:'ph-crown text-amber-500', text:`【特注ボーナス】${combo.name} 初代プレミアム (+${STAGE.customCombo.customBonus.toFixed(1)}万)` });
      } else {
        reports.push({ icon:`${combo.icon}`, text: combo.text });
      }
      rent += b;
      normalRent += b;
    }

    rent += customBonusDiff;

    // 営業力・営業交渉スキル・雑誌特集イベントの成約家賃補正（コンペ・スポットリフォーム時は除外）
    if (!(STAGE && STAGE.competition) && !(STAGE && STAGE.renovation)) {
      const salesMult = (typeof getSalesRentMultiplier === 'function') ? getSalesRentMultiplier() : 1.0;
      if (salesMult > 1.001) {
        rent *= salesMult;
        normalRent *= salesMult;
        reports.push({ icon:'ph-trend-up text-sky-500', text:`【営業力】ブランド成約家賃補正 (+${Math.round((salesMult - 1) * 100)}%)` });
      }
      const negMult = (typeof getNegotiatorRentMultiplier === 'function') ? getNegotiatorRentMultiplier() : 1.0;
      if (negMult > 1.001) {
        rent *= negMult;
        normalRent *= negMult;
        reports.push({ icon:'ph-briefcase text-indigo-500', text:`【営業交渉】成約家賃アップ (+${Math.round((negMult - 1) * 100)}%)` });
      }
      const boostMult = (STAGE && typeof STAGE.rentBoostMult === 'number') ? STAGE.rentBoostMult : 1.0;
      if (boostMult > 1.001) {
        rent *= boostMult;
        normalRent *= boostMult;
        reports.push({ icon:'ph-megaphone text-amber-500', text:`【特集タイアップ】受注案件家賃プレミアム (+${Math.round((boostMult - 1) * 100)}%)` });
      }
    }

    rent = Math.round(rent * 10) / 10;
    normalRent = Math.round(normalRent * 10) / 10;
    return { rent, normalRent, reports, optSatisfiedCount, satisfiedOptIds, amenityPenalty };
  }

  /* ============================================================
     CATCHPHRASE & COMMENT GENERATOR
  ============================================================ */
  function genCatchphrase(counts, combos, optSatisfiedCount, targetGrid = grid, stageObj = null) {
    const st = stageObj || (typeof STAGE !== 'undefined' ? STAGE : null);
    const cc = (st && st.customCombo) ? st.customCombo : null;
    const isOrig = !st || st.isOriginalTenant !== false;
    const isInv = (name) => Boolean(isOrig && cc && cc.isNegativeInversion && cc.name === name);
    const allowUnreach = Boolean(isOrig && cc && cc.allowUnreachable);
    const hasName = (name) => combos.some(c => c && c.name === name);
    const hasUninvertedNg = combos.some(c => c && c.bonus < 0 && !isInv(c.name));

    const funnyNames = combos.filter(c => c.type === 'funny').map(c => c.name);
    if (funnyNames.includes('もはや公園') || hasName('もはや公園'))
      return { main:'ここは家か、それとも緑地広場か。\n見渡す限りの芝生と吹き抜ける風', sub:'【公園物件】' };
    if (hasName('ガラス張りハウス'))
      return { main:'空と光に溶け込むパノラマビュー。\n全面ガラス張りの圧倒的開放感', sub:'【ガラス張り物件】' };
    if (hasName('要塞化'))
      return { main:'光なき城。\n外界を完全に遮断した静寂の要塞邸宅', sub:'【要塞物件】' };
    if (counts.unreachable > 0 && !allowUnreach)
      return { main:'封印されし部屋を抱えるミステリー邸。\n謎解き好きにどうぞ', sub:'【ミステリー物件】' };
    if (!counts.hasToilet || !counts.hasBath)
      return { main:'最小限の機能に潔さを感じる個性派邸。\n工夫次第で住みこなせます', sub:'【ミニマル個性派】' };
    if (hasName('食欲減退') && !isInv('食欲減退'))
      return { main:'食事スペースと最短距離の効率重視配置！\n話題性抜群の個性派', sub:'【超効率物件】' };
    if (hasName('玄関直風呂') && !isInv('玄関直風呂'))
      return { main:'帰宅後0秒でバスルームへ！\n開放的すぎる驚き動線の家', sub:'【個性派物件】' };
    if (hasName('プライバシーゼロ') && !isInv('プライバシーゼロ'))
      return { main:'水回りをハブにした驚愕の通過動線！\n常識を覆すユニーク設計', sub:'【個性派物件】' };
    if (hasName('幹線道路の騒音') && !isInv('幹線道路の騒音'))
      return { main:'都市の鼓動を間近に感じる立地！\nにぎやかな大通り沿いレジデンス', sub:'【幹線沿い物件】' };
    if (hasName('陽だまりの家') && !hasUninvertedNg)
      return { main:'光と風が家中を駆け巡る。\n窓辺にぬくもり溢れる陽だまり邸', sub:'【採光特選物件】' };
    if (hasName('日当たり良好') && !hasUninvertedNg)
      return { main:'太陽が注ぐ特選邸宅。\n心地よい南向きの光に包まれる暮らし', sub:'【陽光物件】' };
    if (funnyNames.includes('トイレビュッフェ'))
      return { main:'急な腹痛も安心！\nトイレ直通パラダイスハウス', sub:'【ユニーク物件】' };
    if (funnyNames.includes('無限回廊'))
      return { main:'帰れない…廊下が私を呼んでいる。\n無限回廊エンドレスハウス', sub:'【哲学的物件】' };
    if (funnyNames.includes('マトリョーシカ')) {
      return isInv('マトリョーシカ')
        ? { main:'幾重にも連なる秘密の部屋。\n仕掛けを極めたミステリー密室邸', sub:'【特注トリック邸】' }
        : { main:'辿り着けない最奥の部屋。\n謎と神秘のマトリョーシカ邸', sub:'【謎多き物件】' };
    }
    if (funnyNames.includes('隠し部屋'))
      return { main:'扉の向こうに広がる別世界。\n男のロマンを叶える秘密基地邸', sub:'【秘密物件】' };
    if (funnyNames.includes('スケルトンバス'))
      return { main:'玄関を開けたら浴室が見える。\nオープンな暮らしを体現した家', sub:'【開放的物件】' };
    if (counts.ldkRooms >= 1 && counts.bedRooms >= 2 && !hasUninvertedNg) {
      const madori = (typeof computeFloorplanNotation === 'function' && targetGrid)
        ? computeFloorplanNotation(targetGrid)
        : '';
      const madoriLabel = (madori && madori !== '—') ? madori : `${counts.bedRooms}LDK`;
      return { main:`理想の${madoriLabel}が完成！\n生活動線も完璧な快適スマート邸宅`, sub:'【特選・最新物件】' };
    }
    return { main:'ユニークな間取りが生み出す、\n他にはない暮らし方', sub:'【特選物件】' };
  }

  /** 依頼の画面表示テキストを依頼主コメント向けの自然な表現に整形する */
  function formatReqForComment(req) {
    if (!req) return '';
    const byId = {
      reach: '全部屋への動線',
      reno_no_ng: '間取りの欠陥解消',
      reno_no_ub: '風呂・トイレ別'
    };
    if (req.id && byId[req.id]) return byId[req.id];
    return String(req.text || '').replace(new RegExp('\\s*\\([^)]*\\)', 'g'), '').trim();
  }

  function genComment(counts, combos, optSatisfiedCount, satisfaction, satisfiedReqs, unmetReqs, stageObj) {
    const st = stageObj || null;
    const cc = (st && st.customCombo) ? st.customCombo : null;
    const isOrig = !st || st.isOriginalTenant !== false;
    const isInv = (name) => Boolean(isOrig && cc && cc.isNegativeInversion && cc.name === name);
    const hasName = (name) => combos.some(c => c && c.name === name);
    const unmetList = Array.isArray(unmetReqs) ? unmetReqs.filter(Boolean) : [];
    const unmetLabels = unmetList.map(formatReqForComment).filter(Boolean);
    const firstUnmet = unmetLabels[0] || '';
    const hasMultiUnmet = unmetLabels.length >= 2;

    // 0. 基礎設備欠陥（トイレ・風呂）へのリアクション
    if (!counts.hasToilet) {
      return 'あの…部屋を見渡したんですが、トイレが見当たりません…！トイレのない家にどうやって住めばいいんでしょうか…！？';
    }
    if (!counts.hasBath) {
      return 'お風呂がついていないんですね…毎日銭湯に通うのはちょっと大変ですが、仕方ありませんね…';
    }
    // 1. 到達不能（重大欠陥）への困惑（特注許可時は除く）
    if (counts.unreachable > 0 && !(isOrig && cc && cc.allowUnreachable)) {
      return 'えっ…？ 玄関から入れない部屋があるんですが…どうやって生活すればいいんでしょうか？（困惑）';
    }
    if (counts.unreachable > 0 && isOrig && cc && cc.allowUnreachable) {
      return '完璧です…！誰にも踏み込まれない闇の密室を用意していただけて最高ですよ…！';
    }
    // 1.5 UB妥協（BT別要望のみがUBで未達かつ満足度75〜99%の場合）
    if (
      st && st.requests && st.requests.some(r => r.id === 'btsep' || r.id === 'reno_no_ub') &&
      !counts.isBtSeparated && counts.unitBathCount > 0 &&
      unmetList.every(r => r.id === 'btsep' || r.id === 'reno_no_ub')
    ) {
      if (satisfaction >= 75 && satisfaction < 100) {
        return 'ユニットバスなのは少し妥協ですが、その他の間取りは希望通りで悪くないお部屋ですね！';
      }
    }
    // 1.8 未反転NGコンボへのリアルな違和感（良い採光等のコメントより先にチェック）
    if (hasName('食欲減退')) {
      return isInv('食欲減退')
        ? 'LDKのすぐ隣にトイレ！この距離感こそ私の理想通りで最高です！'
        : 'リビング・食事の場のすぐ隣にトイレがあって…においや音がちょっと気になりますね…。';
    }
    if (hasName('玄関直風呂')) {
      return isInv('玄関直風呂')
        ? '帰宅して0秒で湯船に直行できる夢の間取り！最高に気に入りました！'
        : '玄関ドアを開けたら目の前にお風呂が…！宅配便や来客時にちょっと落ち着かないですね…。';
    }
    if (hasName('プライバシーゼロ')) {
      return isInv('プライバシーゼロ')
        ? 'トイレや浴室を通り抜けて移動できる個性的な回遊構造、面白くて気に入りました！'
        : '浴室やトイレが通り抜け通路になっていて、誰かが入っている時に移動できないのが困ります…。';
    }
    if (hasName('幹線道路の騒音') && !isInv('幹線道路の騒音')) {
      return '大通り沿いの道路側に居室の窓が向いているので、昼夜の車の走行音が少し気になります…。';
    }
    // 2. ユニークコンボ・特殊設計へのリアクション（満足度低下・未達がある場合は過剰に褒めない）
    const canPraiseCombo = satisfaction >= 75 && unmetList.length === 0;
    if (hasName('もはや公園'))
      return '庭が広すぎて…これ、家というより近所の児童公園じゃないですか！？草むしりだけで一日が終わっちゃいそうです！';
    if (hasName('ガラス張りハウス'))
      return '部屋中が窓だらけでまるで温室かパノラマラウンジですね…！外からの視線と日差しがちょっと気になりますがすごい迫力です！';
    if (hasName('トイレビュッフェ'))
      return isInv('トイレビュッフェ')
        ? '廊下に便器がずらり！これこそ私の思い描いた夢のトイレパラダイスです！'
        : 'こんなにたくさんのトイレに囲まれるなんて…！急な腹痛の時もこれなら安心ですね！';
    if (hasName('無限回廊'))
      return '廊下がぐるぐる繋がっていて、歩いているだけで迷子になりそうです…不思議な魅力がありますね。';
    if (hasName('マトリョーシカ'))
      return isInv('マトリョーシカ')
        ? '部屋の奥にまた部屋が連なる多重構造…最高の隠れ家になりました！'
        : '部屋の中にさらに部屋が…動線は少し大変ですが独特の不思議さがありますね。';
    if (hasName('スケルトンバス'))
      return '玄関を開けたらすぐにお風呂が…！？ちょっと開放的すぎて来客時にドキドキしちゃいますね。';
    if (hasName('要塞化') && (canPraiseCombo || isInv('要塞化') || (cc && cc.name === '要塞化')))
      return '窓が一つもない…！誰の視線も届かない、まさに私の求めていた完全なプライベート空間です…！';
    if (hasName('隠し部屋') && canPraiseCombo)
      return 'クローゼットの扉を開けたら別の部屋に…！？まるで隠し部屋みたいでテンションが上がります！';
    if (hasName('陽だまりの家') && canPraiseCombo)
      return '窓がたくさんあって光と風が部屋中に満ちています！朝起きた時の気持ちよさが段違いですね！';
    if (hasName('日当たり良好') && canPraiseCombo)
      return '南向きの窓から心地よい日差しが差し込んできて、毎朝気持ちよく起きられそうです！';

    // 3. 満足度別・要望達成状況に応じた依頼人の生の声
    if (satisfaction >= 100) {
      if (firstUnmet) {
        const prefix = hasMultiUnmet
          ? `「${firstUnmet}」など叶わなかった希望もありますが、`
          : `「${firstUnmet}」が叶わなかった点だけは惜しいですが、`;
        const suffix = optSatisfiedCount > 0
          ? '追加のこだわりや工夫が素晴らしすぎて大満足です！'
          : 'それ以上の魅力が詰まった素敵な間取りで大満足です！';
        return prefix + suffix;
      }
      if (optSatisfiedCount > 0) {
        return '私の希望をすべて叶えてくれた上に、追加のこだわりまで完璧です！これ以上ない理想のマイホームになりました！';
      }
      return 'うわあ、素晴らしいです！間取りも動線も希望通りで、今日からここに住めると思うと本当にワクワクします！';
    }
    if (satisfaction >= 90) {
      if (!firstUnmet) {
        return '希望通りの暮らしやすそうなお部屋を作ってくださり感謝しています！とても快適に暮らせそうです。';
      }
      const head = hasMultiUnmet
        ? `「${firstUnmet}」など叶わなかった点は少し惜しいですが、`
        : `「${firstUnmet}」が叶わなかった点は少し惜しいですが、`;
      return `${head}それを除けば十分すぎるほど素敵なお部屋です！大切に使わせていただきますね。`;
    }
    if (satisfaction >= 75) {
      if (firstUnmet) {
        return hasMultiUnmet
          ? `「${firstUnmet}」などいくつか叶わなかったのは惜しいですが、全体としては悪くない間取りだと思います。`
          : `「${firstUnmet}」が叶わなかったのは少し惜しいですが、全体としては悪くない間取りだと思います。`;
      }
      return '敷地の使い方や配置で少し悩ましいところもありますが、概ね希望通りですし、納得して暮らせそうです。';
    }
    if (satisfaction >= 50) {
      if (firstUnmet) {
        const suffix = hasMultiUnmet ? 'など' : '';
        return `希望していた「${firstUnmet}」${suffix}が叶っていないのは正直残念ですが…生活はできるので今回は妥協して住んでみます。`;
      }
      return '少し住みづらそうな気もしますが…まあ敷地の形や予算のこともありますし、工夫して暮らしてみます。';
    }
    // 50%未満 (不満)
    if (firstUnmet) {
      const hopePhrase = hasMultiUnmet ? 'などの希望' : 'という希望';
      return `私の出した「${firstUnmet}」${hopePhrase}、ちゃんと確認していただけましたか…？この間取りで暮らすのは正直厳しいです…`;
    }
    return 'うーん…敷地活用と間取りのバランスが希望とかなりかけ離れていて、正直不満が残る結果です…';
  }

  /* ============================================================
     RESULT CANVAS & MULTI-VIEW RENDERER (家具付 / 空室 / 図面)
  ============================================================ */
  let currentPlanViewMode = 'furnished';
  let currentShareContext = null;

  function normalizeGridForRender(rawGrid) {
    if (!rawGrid || !Array.isArray(rawGrid)) return null;
    if (typeof grid !== 'undefined' && rawGrid === grid) return grid;
    return rawGrid.map(row => Array.isArray(row) ? row.map(cell => (cell ? { ...cell } : { type: T.EMPTY })) : []);
  }

  function drawBlueprintBoard(rctx, targetGrid, stageObj, cs, isCompact = false) {
    const gSize = targetGrid.length || GRID;
    const fp = calcFootprintStats(targetGrid);
    const bbox = fp ? fp.bbox : null;

    for (let r = 0; r < gSize; r++) for (let c = 0; c < gSize; c++) {
      const cell = targetGrid[r]?.[c];
      const inBox = bbox && r >= bbox.minR && r <= bbox.maxR && c >= bbox.minC && c <= bbox.maxC;
      if (!cell || cell.type === T.GARDEN || cell.type === T.EMPTY) {
        rctx.fillStyle = inBox ? '#d9f99d' : '#eef2f6';
        rctx.fillRect(c * cs, r * cs, cs, cs);
        if (!inBox) {
          rctx.fillStyle = '#cbd5e1';
          rctx.fillRect(c * cs + cs * 0.46, r * cs + cs * 0.46, Math.max(1.2, cs * 0.08), Math.max(1.2, cs * 0.08));
        }
        rctx.strokeStyle = inBox ? '#bef264' : '#e2e8f0';
      } else if (cell.type === T.OBSTACLE) {
        const s = CELL_STYLE[T.OBSTACLE] || { bg: '#cbd5e1', border: '#94a3b8' };
        rctx.fillStyle = s.bg;
        rctx.fillRect(c * cs, r * cs, cs, cs);
        rctx.strokeStyle = s.border;
        rctx.beginPath();
        rctx.moveTo(c * cs + 2, r * cs + 2); rctx.lineTo((c + 1) * cs - 2, (r + 1) * cs - 2);
        rctx.moveTo((c + 1) * cs - 2, r * cs + 2); rctx.lineTo(c * cs + 2, (r + 1) * cs - 2);
        rctx.stroke();
        rctx.strokeStyle = '#94a3b8';
      } else {
        const s = (typeof DXStage3 !== 'undefined' && DXStage3.getCellStyle(cell)) || CELL_STYLE[cell.type] || CELL_STYLE[T.EMPTY];
        rctx.fillStyle = cell.color || s.bg;
        rctx.fillRect(c * cs, r * cs, cs, cs);
        rctx.strokeStyle = isCompact ? (s.border || '#cbd5e1') : '#e2e8f0';
      }
      rctx.lineWidth = isCompact ? 0.7 : 0.5;
      rctx.strokeRect(c * cs, r * cs, cs, cs);
    }

    if (typeof DXStage2 !== 'undefined' && DXStage2.drawBlueprintLocationOverlay && stageObj) {
      DXStage2.drawBlueprintLocationOverlay(rctx, targetGrid, stageObj, cs, isCompact);
    }

    if (!isCompact) {
      rctx.save();
      for (let r = 0; r < gSize; r++) for (let c = 0; c < gSize; c++) {
        const x = c * cs, y = r * cs;
        drawEdgeOn(rctx, x + cs, y, x + cs, y + cs, r, c, r, c + 1, 'v', cs, targetGrid);
        drawEdgeOn(rctx, x, y + cs, x + cs, y + cs, r, c, r + 1, c, 'h', cs, targetGrid);
        if (r === 0) drawEdgeOn(rctx, x, y, x + cs, y, -1, c, r, c, 'h', cs, targetGrid);
        if (c === 0) drawEdgeOn(rctx, x, y, x, y + cs, r, -1, r, c, 'v', cs, targetGrid);
      }
      rctx.restore();
    }

    const rooms = extractRoomsFromProperty(targetGrid);
    rctx.save();
    rctx.textAlign = 'center';
    rctx.textBaseline = 'middle';
    rctx.lineJoin = 'round';
    for (const room of rooms) {
      let sumR = 0, sumC = 0;
      room.cells.forEach(({ r, c }) => { sumR += (r + 0.5) * cs; sumC += (c + 0.5) * cs; });
      const ax = sumC / room.cells.length;
      const ay = sumR / room.cells.length;
      const dynLdkLabel = room.type === T.LDK
        ? (room.cells.length <= 1 ? 'K' : (room.cells.length <= 4 ? 'DK' : 'LDK'))
        : null;
      const labelText = isCompact
        ? getShortRoomLabel(room.type, dynLdkLabel || room.label, room.cells.length)
        : (dynLdkLabel || room.label || getDefaultRoomLabel(room.type));
      const fontSize = isCompact
        ? (room.cells.length >= 4 ? 9.5 : (room.cells.length >= 2 ? 8.5 : 7.5))
        : Math.max(7, cs * 0.22);
      rctx.font = `bold ${fontSize}px "Zen Kaku Gothic New", sans-serif`;
      if (isCompact) {
        rctx.strokeStyle = 'rgba(255,255,255,0.9)';
        rctx.lineWidth = 2.2;
        rctx.strokeText(labelText, ax, ay);
      }
      rctx.fillStyle = '#0f172a';
      rctx.fillText(labelText, ax, ay);
    }

    let entCells = (stageObj && Array.isArray(stageObj.entranceCells) && stageObj.entranceCells.length > 0)
      ? stageObj.entranceCells
      : [];
    if (entCells.length === 0) {
      for (let r = 0; r < gSize; r++) for (let c = 0; c < gSize; c++) {
        if (targetGrid[r]?.[c]?.type === T.ENTRANCE) entCells.push({ r, c });
      }
    }
    if (entCells.length > 0) {
      const facing = getEntranceFacing(stageObj, targetGrid);
      const label = isCompact ? `${facing.arrow}玄` : `${facing.arrow}玄関`;
      const fontSize = isCompact ? Math.max(6.5, cs * 0.28) : Math.max(7, cs * 0.2);
      rctx.font = `bold ${fontSize}px "Zen Kaku Gothic New", sans-serif`;

      const minC = Math.min(...entCells.map(c => c.c));
      const maxC = Math.max(...entCells.map(c => c.c));
      const minR = Math.min(...entCells.map(c => c.r));
      const maxR = Math.max(...entCells.map(c => c.r));
      const startX = minC * cs, endX = (maxC + 1) * cs;
      const startY = minR * cs, endY = (maxR + 1) * cs;

      let rx = (startX + endX) / 2, ry = (startY + endY) / 2;
      if (facing.dir === 'bottom') {
        rx = (startX + endX) / 2; ry = endY - 1.5;
        rctx.textAlign = 'center'; rctx.textBaseline = 'bottom';
      } else if (facing.dir === 'top') {
        rx = (startX + endX) / 2; ry = startY + 1.5;
        rctx.textAlign = 'center'; rctx.textBaseline = 'top';
      } else if (facing.dir === 'left') {
        rx = startX + 1.5; ry = (startY + endY) / 2;
        rctx.textAlign = 'left'; rctx.textBaseline = 'middle';
      } else if (facing.dir === 'right') {
        rx = endX - 1.5; ry = (startY + endY) / 2;
        rctx.textAlign = 'right'; rctx.textBaseline = 'middle';
      }

      rctx.strokeStyle = 'rgba(255,255,255,0.9)';
      rctx.lineWidth = isCompact ? 2 : 2;
      rctx.strokeText(label, rx, ry);
      rctx.fillStyle = '#92400e';
      rctx.fillText(label, rx, ry);
    }
    rctx.restore();
  }

  function renderPlanCanvasByMode(canvas, rawGrid, stageObj, combos, mode = 'furnished', baseSize = 280, opts = {}) {
    if (!canvas) return;
    const gSize = (rawGrid && rawGrid.length) ? rawGrid.length : GRID;
    const cs = Math.max(4, Math.floor(baseSize / gSize));
    const total = cs * gSize;
    const dpr = opts.dpr || window.devicePixelRatio || 1;
    canvas.width = total * dpr;
    canvas.height = total * dpr;
    canvas.style.width = `${total}px`;
    canvas.style.height = `${total}px`;
    const rctx = canvas.getContext('2d');
    rctx.resetTransform();
    rctx.scale(dpr, dpr);
    rctx.clearRect(0, 0, total, total);

    const normGrid = normalizeGridForRender(rawGrid);
    if (!normGrid) {
      rctx.fillStyle = '#64748b';
      rctx.font = '11px sans-serif';
      rctx.textAlign = 'center';
      rctx.textBaseline = 'middle';
      rctx.fillText('図面データなし', total / 2, total / 2);
      return;
    }

    if ((mode === 'furnished' || mode === 'vacant') && window.PixelRenderer) {
      canvas.classList.add('is-pixel-canvas');
      window.PixelRenderer.drawPixelBoard(rctx, normGrid, cs, {
        showFurniture: true,
        vacantMode: mode === 'vacant',
        enable25DWalls: true,
        showBlueprintOverlay: false,
        showSolidRedOverlay: false,
        showRoomLabels: mode === 'vacant' && !opts.isCompact,
        furniturePlan: opts.furniturePlan || null,
        combos: combos || [],
        stageObj: stageObj || null,
        timeMs: 0,
        furnitureElapsedMs: 99999
      });
    } else {
      canvas.classList.remove('is-pixel-canvas');
      drawBlueprintBoard(rctx, normGrid, stageObj, cs, !!opts.isCompact);
    }
  }

  function drawResultCanvas(overrideMode = null) {
    const rc = document.getElementById('result-canvas');
    if (!rc) return;
    const maxDim = Math.min(window.innerWidth - 60, 280);
    const combos = window._lastBuiltCombos || (window.currentPropertyData?.combosList || []);
    const mode = overrideMode || currentPlanViewMode || 'furnished';
    renderPlanCanvasByMode(rc, grid, STAGE, combos, mode, maxDim, {
      isCompact: false,
      furniturePlan: window._lastBuiltPlan || null
    });
  }

  function drawEdgeOn(rctx, x1, y1, x2, y2, r1, c1, r2, c2, ori, cs, targetGrid = grid) {
    const useLive = (targetGrid === grid);
    const et = useLive
      ? edgeType(r1, c1, r2, c2)
      : (window.PixelRenderer ? window.PixelRenderer.getEdgeType(targetGrid, r1, c1, r2, c2) : E.NONE);
    if (et === E.NONE) return;

    const isSolid = useLive
      ? hasSolidWall(r1, c1, r2, c2)
      : (window.PixelRenderer ? window.PixelRenderer.hasSolidWall(targetGrid, r1, c1, r2, c2) : false);
    const c1_cell = targetGrid[r1]?.[c1], c2_cell = targetGrid[r2]?.[c2];
    const ext = !c1_cell || c1_cell.type === T.EMPTY || c1_cell.type === T.GARDEN || c1_cell.type === T.OBSTACLE ||
                !c2_cell || c2_cell.type === T.EMPTY || c2_cell.type === T.GARDEN || c2_cell.type === T.OBSTACLE;

    if (et === E.DOOR) {
      const len = ori === 'h' ? Math.abs(x2-x1) : Math.abs(y2-y1);
      const post = len * 0.18; // 壁の出っ張り
      const isWashitsu = Boolean((c1_cell && (c1_cell.label === '和室' || c1_cell.label?.includes('和') || c1_cell.pieceLibId === 'room-wa' || c1_cell.pieceLibId === 'room-wa2')) || 
                                 (c2_cell && (c2_cell.label === '和室' || c2_cell.label?.includes('和') || c2_cell.pieceLibId === 'room-wa' || c2_cell.pieceLibId === 'room-wa2')));
      rctx.strokeStyle = '#1e293b';
      rctx.lineWidth = 1.5;
      rctx.lineCap = 'round';
      
      const dw = len - post * 2;
      if (ori === 'h') {
        rctx.beginPath(); rctx.moveTo(x1,y1); rctx.lineTo(x1+post,y1); rctx.stroke();
        rctx.beginPath(); rctx.moveTo(x2-post,y2); rctx.lineTo(x2,y2); rctx.stroke();
        if (isWashitsu) {
          rctx.strokeStyle = '#94a3b8';
          rctx.lineWidth = 1.2;
          const off = Math.max(1.5, cs * 0.06);
          rctx.beginPath(); rctx.moveTo(x1+post, y1-off); rctx.lineTo(x1+post+dw, y1-off); rctx.stroke();
          rctx.beginPath(); rctx.moveTo(x1+post, y1+off); rctx.lineTo(x1+post+dw, y1+off); rctx.stroke();
        } else {
          rctx.strokeStyle = '#94a3b8'; rctx.lineWidth = 1;
          rctx.beginPath(); rctx.arc(x1+post, y1, dw, 0, Math.PI/2, false); rctx.stroke();
          rctx.strokeStyle = '#0f172a'; rctx.lineWidth = 1.5;
          rctx.beginPath(); rctx.moveTo(x1+post,y1); rctx.lineTo(x1+post+dw*0.7, y1+dw*0.7); rctx.stroke();
        }
      } else {
        rctx.beginPath(); rctx.moveTo(x1,y1); rctx.lineTo(x1,y1+post); rctx.stroke();
        rctx.beginPath(); rctx.moveTo(x2,y2-post); rctx.lineTo(x2,y2); rctx.stroke();
        if (isWashitsu) {
          rctx.strokeStyle = '#94a3b8';
          rctx.lineWidth = 1.2;
          const off = Math.max(1.5, cs * 0.06);
          rctx.beginPath(); rctx.moveTo(x1-off, y1+post); rctx.lineTo(x1-off, y1+post+dw); rctx.stroke();
          rctx.beginPath(); rctx.moveTo(x1+off, y1+post); rctx.lineTo(x1+off, y1+post+dw); rctx.stroke();
        } else {
          rctx.strokeStyle = '#94a3b8'; rctx.lineWidth = 1;
          rctx.beginPath(); rctx.arc(x1, y1+post, dw, -Math.PI/2, 0, false); rctx.stroke();
          rctx.strokeStyle = '#0f172a'; rctx.lineWidth = 1.5;
          rctx.beginPath(); rctx.moveTo(x1,y1+post); rctx.lineTo(x1+dw*0.7, y1+post-dw*0.7); rctx.stroke();
        }
      }
      return;
    }

    rctx.strokeStyle= isSolid ? '#000000' : (et===E.WINDOW ? '#0284c7' : (ext ? '#0f172a' : '#1e293b'));
    rctx.lineWidth  = isSolid ? 2.5 : (et===E.WINDOW ? 1.5 : (ext ? 2.5 : 1.5));
    rctx.lineCap='round';
    rctx.beginPath(); rctx.moveTo(x1,y1); rctx.lineTo(x2,y2); rctx.stroke();
  }

  /* ============================================================
     EVALUATE & SHOW RESULT
  ============================================================ */
  let activeCombos = [];
  let activeMetRequestIds = new Set();

  function updateRealtimeRequests(counts, visited, skipToast = false) {
    if (!STAGE || !STAGE.requests) return;
    const container = document.getElementById('mission-req-pills');
    if (!container) return;

    let html = '';
    const newlyMet = [];

    if (STAGE.location) {
      html += `<div class="req-pill" style="background:${STAGE.location.badgeBg || 'rgba(2,132,199,0.2)'}; border-color:${STAGE.location.badgeBorder || '#38bdf8'}; color:${STAGE.location.badgeFg || '#7dd3fc'};">
        <i class="ph-bold ${STAGE.location.icon || 'ph-compass'}"></i>
        <span>${STAGE.location.shortTag}</span>
      </div>`;
    }
    if (STAGE.renovation) {
      html += `<div class="req-pill" style="background:rgba(217,119,6,0.22); border-color:rgba(251,191,36,0.55); color:#fde68a;">
        <i class="ph-bold ph-hammer"></i>
        <span>リフォーム</span>
      </div>`;
    }

    // Main requests
    for (const req of STAGE.requests) {
      const isMet = !!(req.fn && req.fn(counts, { unreachable: counts.unreachable, visited }, STAGE));
      const wasMet = activeMetRequestIds.has(req.id);
      if (isMet && !wasMet) {
        newlyMet.push(req);
      }
      const iconCls = isMet ? 'ph-check-circle' : 'ph-clock';
      const statusCls = isMet ? 'met' : 'unmet';
      html += `<div class="req-pill ${statusCls}">
        <i class="ph-bold ${iconCls}"></i>
        <span>${req.text}</span>
      </div>`;
    }

    // Optional requests
    if (STAGE.optionalRequests) {
      for (const opt of STAGE.optionalRequests) {
        const isMet = !!(opt.fn && opt.fn(counts, { unreachable: counts.unreachable, visited }, STAGE));
        const wasMet = activeMetRequestIds.has(opt.id);
        if (isMet && !wasMet) {
          newlyMet.push(opt);
        }
        const iconCls = isMet ? 'ph-star' : 'ph-clock';
        const statusCls = isMet ? 'opt met' : 'opt unmet';
        html += `<div class="req-pill ${statusCls}">
          <i class="ph-bold ${iconCls}"></i>
          <span>${getOptionalReqText(opt)}</span>
        </div>`;
      }
    }

    if (STAGE.customCombo) {
      const ccMet = detectCombos(counts, visited).some(c => c.name === STAGE.customCombo.name);
      const iconCls = ccMet ? 'ph-sparkle' : 'ph-clock';
      const statusCls = ccMet ? 'opt met' : 'opt unmet';
      html += `<div class="req-pill ${statusCls}" style="border-color:rgba(192,132,252,0.6);">
        <i class="ph-bold ${iconCls}" style="color:#c084fc;"></i>
        <span>特注:${STAGE.customCombo.name}</span>
      </div>`;
    }

    container.innerHTML = html;

    if (!skipToast) {
      // Toast notification for newly achieved requests
      newlyMet.forEach((r, idx) => {
        setTimeout(() => {
          const reqLabel = (r.id && r.id.startsWith('opt-')) ? getOptionalReqText(r) : r.text;
          showFloatingText(`✨ ${reqLabel} 達成！`, 'var(--c-emerald)');
          playSound('combo');
        }, idx * 250);
      });
    }

    // Update the set of met request IDs
    activeMetRequestIds = new Set();
    for (const req of STAGE.requests) {
      if (req.fn && req.fn(counts, { unreachable: counts.unreachable, visited }, STAGE)) activeMetRequestIds.add(req.id);
    }
    if (STAGE.optionalRequests) {
      for (const opt of STAGE.optionalRequests) {
        if (opt.fn && opt.fn(counts, { unreachable: counts.unreachable, visited }, STAGE)) activeMetRequestIds.add(opt.id);
      }
    }
  }

  function formatCustomComboHtml(cc, isAchieved = null) {
    if (!cc) return '';
    const riskNote = (cc.isNegativeInversion || cc.allowUnreachable)
      ? '<div style="font-size:10px; color:#fda4af; margin-top:3px;">※退去後の2代目（一般市場）では本来のNG/未到達評価に戻ります</div>'
      : '';
    const badge = isAchieved === null
      ? ''
      : `<span class="badge ${isAchieved ? 'badge-amber' : 'badge-slate'}" style="font-size:10px; padding:2px 6px;">${isAchieved ? '✨ 達成' : '⏳ 特注'}</span>`;
    return `
      <div style="background:rgba(126,34,206,0.22); border:1px solid rgba(168,85,247,0.55); border-radius:6px; padding:7px 9px; margin-top:6px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
          <div style="font-size:11px; font-weight:800; color:#e9d5ff;"><i class="ph-fill ph-sparkle" style="color:#facc15; margin-right:3px;"></i>特注テーマ：${cc.name}</div>
          ${badge}
        </div>
        <div style="font-size:10.5px; color:#cbd5e1; margin-top:2px;">${cc.hint || ''}</div>
        ${riskNote}
      </div>
    `;
  }

  function updateModalMissionList(counts, visited) {
    const mrl = document.getElementById('modal-req-list');
    if (!mrl || !STAGE) return;
    mrl.innerHTML = '';
    const reqHead = document.createElement('div');
    reqHead.style.cssText = 'font-size:11px; font-weight:bold; color:#93c5fd; margin-bottom:4px; display:flex; align-items:center; gap:4px;';
    reqHead.innerHTML = '<i class="ph-bold ph-clipboard-text"></i> 基本の依頼内容';
    mrl.appendChild(reqHead);
    for (const req of STAGE.requests) {
      const isMet = !!(req.fn && req.fn(counts, { unreachable: counts.unreachable, visited }, STAGE));
      const item = document.createElement('div');
      item.className = 'req-item';
      item.style.marginBottom = '6px';
      item.style.display = 'flex';
      item.style.alignItems = 'center';
      item.style.justifyContent = 'space-between';
      item.innerHTML = `
        <div style="display:flex; align-items:center; gap:6px;">
          <i class="ph-bold ${req.icon}" style="color:${req.color};font-size:14px;"></i>
          <span style="font-size:12px;">${req.text}</span>
        </div>
        <span class="badge ${isMet ? 'badge-emerald' : 'badge-slate'}" style="font-size:10px; padding:2px 6px;">
          ${isMet ? '✅ 達成' : '⏳ 未達'}
        </span>
      `;
      mrl.appendChild(item);
    }
    if (STAGE.optionalRequests && STAGE.optionalRequests.length > 0) {
      const optHead = document.createElement('div');
      optHead.style.cssText = 'font-size:11px; font-weight:bold; color:var(--c-amber); margin:8px 0 4px;';
      optHead.textContent = '🌟 任意オプション (満足度UP)';
      mrl.appendChild(optHead);
      for (const opt of STAGE.optionalRequests) {
        const isMet = !!(opt.fn && opt.fn(counts, { unreachable: counts.unreachable, visited }, STAGE));
        const item = document.createElement('div');
        item.className = 'req-item req-item--optional';
        item.style.marginBottom = '6px';
        item.style.display = 'flex';
        item.style.alignItems = 'center';
        item.style.justifyContent = 'space-between';
        item.innerHTML = `
          <div style="display:flex; align-items:center; gap:6px;">
            <i class="ph-bold ${opt.icon}" style="color:${opt.color};font-size:14px;"></i>
            <span style="font-size:12px;">${getOptionalReqText(opt)}</span>
          </div>
          <span class="badge ${isMet ? 'badge-amber' : 'badge-slate'}" style="font-size:10px; padding:2px 6px;">
            ${isMet ? '⭐ 達成' : '⏳ 未達'}
          </span>
        `;
        mrl.appendChild(item);
      }
    }
    if (STAGE.customCombo) {
      const ccMet = detectCombos(counts, visited).some(c => c.name === STAGE.customCombo.name);
      const wrap = document.createElement('div');
      wrap.innerHTML = formatCustomComboHtml(STAGE.customCombo, ccMet);
      mrl.appendChild(wrap);
    }
    if (STAGE.location) {
      const locDiv = document.createElement('div');
      locDiv.className = 'stage2-info-card';
      locDiv.style.marginTop = '8px';
      locDiv.innerHTML = `<div style="font-weight:800; color:${STAGE.location.badgeFg || '#7dd3fc'}; margin-bottom:2px;"><i class="ph-bold ${STAGE.location.icon || 'ph-compass'}"></i> 立地ギミック：${STAGE.location.name}</div><div style="color:#cbd5e1;">${STAGE.location.desc}</div>`;
      mrl.appendChild(locDiv);
    }
    if (STAGE.renovation) {
      const renoDiv = document.createElement('div');
      renoDiv.className = 'stage2-info-card stage2-info-card--reno';
      renoDiv.style.marginTop = '8px';
      const baseFeeTxt = Number(STAGE.renovation.contractBase || 60).toFixed(0);
      renoDiv.innerHTML = `<div style="font-weight:800; color:#fde68a; margin-bottom:2px;"><i class="ph-bold ph-hammer"></i> ${STAGE.renovation.title}</div><div style="color:#fef3c7;">${STAGE.renovation.summary}<br><span style="font-size:10px; color:#86efac; font-weight:700;">💰 スポット請負契約（管理枠不要／基本報酬 ${baseFeeTxt}万＋出来高）</span><br><span style="font-size:10px; color:#fcd34d;">※🔒固定躯体・鉄骨壁は撤去不可／橙破線の既存部屋は「🔨解体」で撤去可</span></div>`;
      mrl.appendChild(renoDiv);
    }
  }

  function computeRenovationRewardSnapshot(counts, combos, visited, rentRes, covOverride = null) {
    if (!STAGE || !STAGE.renovation || typeof DXStage2 === 'undefined' || typeof DXStage2.calcRenovationReward !== 'function') {
      return null;
    }
    const fp = calcFootprintStats(grid, encroachCount);
    const cov = covOverride || calcCoverageMetrics(fp, STAGE);
    let satisfiedCount = 0;
    const reqs = Array.isArray(STAGE.requests) ? STAGE.requests : [];
    for (const req of reqs) {
      if (req && req.fn && req.fn(counts, { unreachable: counts.unreachable, visited }, STAGE)) {
        satisfiedCount++;
      }
    }
    let badCombos = 0;
    let goodCombos = 0;
    (combos || []).forEach(c => {
      if (STAGE.customCombo && STAGE.customCombo.name === c.name && STAGE.customCombo.isNegativeInversion) {
        goodCombos++;
      } else if (c.bonus < 0) {
        badCombos++;
      } else {
        goodCombos++;
      }
    });
    if ((counts.unreachable || 0) > 0 && !(STAGE.customCombo && STAGE.customCombo.allowUnreachable)) {
      badCombos++;
    }
    const optIds = (rentRes && Array.isArray(rentRes.satisfiedOptIds)) ? rentRes.satisfiedOptIds : [];
    const optCnt = (rentRes && typeof rentRes.optSatisfiedCount === 'number') ? rentRes.optSatisfiedCount : optIds.length;
    const amenPen = (rentRes && typeof rentRes.amenityPenalty === 'number') ? rentRes.amenityPenalty : 0;
    const totalSpentCost = Math.round(((buildPiecePaidCost || 0) + (buildRerollCost || 0) + (buildWallRemoveCost || 0) + (buildEncroachCost || 0) + (buildDemolishCost || 0)) * 10) / 10;
    const pseudoProp = {
      usesCoverageModel: true,
      baseLotCells: cov.baseLotCells,
      unusedLotCells: cov.unusedLotCells,
      allowGardenCoverage: cov.allowGardenCoverage,
      countedGardenCells: cov.countedGardenCells,
      targetCoveragePct: cov.targetCoveragePct,
      coveragePct: cov.coveragePct,
      satisfiedCount,
      totalRequests: reqs.length,
      optionalSatisfied: optCnt,
      satisfiedOptIds: optIds,
      amenityPenalty: amenPen,
      badCombos,
      goodCombos,
      combosList: (combos || []).map(c => ({ name: c.name, icon: c.icon, bonus: c.bonus })),
      floorCells: fp.floorCells,
      marginGardenCells: fp.marginGardenCells,
      occupiedArea: fp.occupiedArea,
      encroachCount: fp.encroachedCells,
      totalCost: totalSpentCost
    };
    const stats = calcPropertyStats(pseudoProp);
    const salesMult = (typeof getSalesRentMultiplier === 'function') ? getSalesRentMultiplier() : 1.0;
    const negMult = (typeof getNegotiatorRentMultiplier === 'function') ? getNegotiatorRentMultiplier() : 1.0;
    const boostMult = (STAGE && typeof STAGE.rentBoostMult === 'number') ? STAGE.rentBoostMult : 1.0;
    const reward = DXStage2.calcRenovationReward(STAGE, {
      counts,
      combos,
      cov,
      sat: stats.satisfaction,
      satisfiedCount,
      totalRequests: reqs.length,
      optSatisfiedCount: optCnt,
      totalSpentCost,
      buildBaseCost: buildBaseCost || 0,
      demolishCount: demolishCount || 0,
      wallRemoveCount: wallRemoveCount || 0,
      badCombos,
      salesMult,
      negMult,
      boostMult
    });
    return { reward, sat: stats.satisfaction, cov, totalSpentCost };
  }

  function updateRealtimeRent(skipToast = false) {
    const visited = runBFS();
    const counts  = countCells(visited);
    const combos  = detectCombos(counts, visited);
    const rentRes = calcRent(counts, combos, visited);
    let { rent }  = rentRes;

    updateRealtimeRequests(counts, visited, skipToast);

    if (STAGE && STAGE.competition && window.DXCompetition) {
      window.DXCompetition.updateRealtimeFromGame(counts, combos, rentRes);
    } else {
      const fp = calcFootprintStats(grid, encroachCount);
      const cov = calcCoverageMetrics(fp, STAGE);
      const isReno = Boolean(STAGE && STAGE.renovation);
      const renoSnap = isReno ? computeRenovationRewardSnapshot(counts, combos, visited, rentRes, cov) : null;
      const displayVal = (renoSnap && renoSnap.reward) ? renoSnap.reward.totalPayout : rent;
      const isHighlightOk = (renoSnap && renoSnap.reward) ? renoSnap.reward.isComplete : (cov.coverageOk && rent > 0);
      const rentEl = document.getElementById('realtime-rent-badge');
      if (rentEl) {
        rentEl.innerHTML = `${displayVal.toFixed(1)}<span style="font-size:9px;color:var(--c-text2);">万</span>`;
        rentEl.style.transform = 'scale(1.18)';
        rentEl.style.color = '#fbbf24';
        setTimeout(() => {
          rentEl.style.transform = 'scale(1)';
          rentEl.style.color = isHighlightOk ? 'var(--c-emerald)' : 'var(--c-amber-lt)';
        }, 200);
      }
      const hdrCovEl = document.getElementById('hdr-target-rent');
      if (hdrCovEl) {
        const gardenMark = cov.allowGardenCoverage ? '🌿' : '';
        hdrCovEl.innerHTML = `${cov.coveragePct}%<span style="font-size:9px;color:var(--c-text2);">/${cov.targetCoveragePct}%${gardenMark}</span>`;
        hdrCovEl.style.color = cov.coveragePct >= 100
          ? '#fde047'
          : (cov.coverageOk ? 'var(--c-emerald)' : 'var(--c-amber-lt)');
      }
    }

    const newCombos = combos.filter(c => !activeCombos.some(ac => ac.name === c.name));
    const lostCombos = activeCombos.filter(ac => !combos.some(c => c.name === ac.name));

    newCombos.forEach((c, idx) => {
       setTimeout(() => {
         showFloatingText(`✨ ${c.name}`);
         playSound('combo');
       }, idx * 300);
    });

    lostCombos.forEach((ac, idx) => {
       setTimeout(() => {
         showFloatingText(`💨 失効: ${ac.name}`, '#64748b');
         playSound('error');
       }, (newCombos.length + idx) * 300);
    });

    activeCombos = combos;
  }

  function evaluate(isRestoring = false) {
    gardenize();
    drawPlan();

    const visited = runBFS();
    const counts  = countCells(visited);
    const combos  = detectCombos(counts, visited);
    const builtPlan = (window.PixelRenderer && typeof window.PixelRenderer.buildFurniturePlan === 'function')
      ? window.PixelRenderer.buildFurniturePlan(grid, combos, visited, STAGE)
      : null;
    window._lastBuiltPlan = builtPlan;
    const builtFurnitureIds = (builtPlan && Array.isArray(builtPlan.catalogIds))
      ? builtPlan.catalogIds
      : ((builtPlan && window.PixelRenderer && typeof window.PixelRenderer.collectFurnitureCatalogIds === 'function')
        ? window.PixelRenderer.collectFurnitureCatalogIds(builtPlan)
        : []);
    const pendingNewCombos = getPendingNewCombos(combos);
    const pendingNewFurniture = getPendingNewFurniture(builtFurnitureIds);

    const { rent, normalRent, reports, optSatisfiedCount, satisfiedOptIds, amenityPenalty } = calcRent(counts, combos, visited);

    // 資金の正式確定は「物件を引き渡す」で行う（トランザクション確定方式）。
    // ここでは結果画面の中断状態をオートセーブする。
    saveActiveBuild('result');

    // 依頼達成・未達成の集計
    let satisfiedCount = 0;
    const satisfiedReqs = [];
    const unmetReqs = [];
    for (const req of STAGE.requests) {
      const ok = req.fn ? req.fn(counts, { unreachable: counts.unreachable, visited }, STAGE) : false;
      if (ok) {
        satisfiedCount++;
        satisfiedReqs.push(req);
      } else {
        unmetReqs.push(req);
      }
    }

    let badCombos = 0;
    let goodCombos = 0;
    combos.forEach(c => {
      if (STAGE.customCombo && STAGE.customCombo.name === c.name && STAGE.customCombo.isNegativeInversion) {
        goodCombos++; // 初代では特注反転により良コンボ扱い
      } else if (c.bonus < 0) {
        badCombos++;
      } else {
        goodCombos++;
      }
    });
    if (counts.unreachable > 0 && !(STAGE && STAGE.customCombo && STAGE.customCombo.allowUnreachable)) {
      badCombos++; // 到達不能ペナルティ
    }

    const totalSpentCost = Math.round((buildPiecePaidCost + buildRerollCost + buildWallRemoveCost + buildEncroachCost + (buildDemolishCost || 0)) * 10) / 10;
    const discountSaved = Math.max(0, Math.round((buildBaseCost - (buildPiecePaidCost - buildMirrorExtraCost - buildCycleExtraCost)) * 10) / 10);
    const fp = calcFootprintStats(grid, encroachCount);
    const cov = calcCoverageMetrics(fp, STAGE);
    const isClear = cov.coverageOk && satisfiedCount >= STAGE.requests.length;
    const preservedBaseCost = (STAGE && STAGE.renovation && typeof DXStage2 !== 'undefined' && DXStage2.calcPreservedBaseCost)
      ? DXStage2.calcPreservedBaseCost(grid)
      : 0;

    const isSpotReno = Boolean(STAGE && STAGE.renovation);
    const salesMult = (typeof getSalesRentMultiplier === 'function') ? getSalesRentMultiplier() : 1.0;
    const negMult = (typeof getNegotiatorRentMultiplier === 'function') ? getNegotiatorRentMultiplier() : 1.0;
    const boostMult = (STAGE && typeof STAGE.rentBoostMult === 'number') ? STAGE.rentBoostMult : 1.0;

    window.currentPropertyData = {
      rent: rent,
      normalRent: normalRent,
      targetRent: STAGE.targetRent,
      usesCoverageModel: true,
      baseLotCells: cov.baseLotCells,
      unusedLotCells: cov.unusedLotCells,
      allowGardenCoverage: cov.allowGardenCoverage,
      countedGardenCells: cov.countedGardenCells,
      targetCoveragePct: cov.targetCoveragePct,
      coveragePct: cov.coveragePct,
      baseRent: counts.totalBaseRent,
      baseCost: buildBaseCost,
      piecePaidCost: buildPiecePaidCost,
      mirrorCost: buildMirrorExtraCost,
      cycleExtraCost: buildCycleExtraCost,
      rerollCost: buildRerollCost,
      wallRemoveCost: buildWallRemoveCost,
      encroachCost: buildEncroachCost,
      encroachCount: fp.encroachedCells,
      demolishCost: buildDemolishCost || 0,
      demolishCount: demolishCount || 0,
      isRenovation: isSpotReno,
      isSpotContract: isSpotReno,
      renovationTitle: isSpotReno ? STAGE.renovation.title : '',
      preservedBaseCost: preservedBaseCost,
      location: (STAGE && STAGE.location) ? { ...STAGE.location } : null,
      lotType: (STAGE && STAGE.lotType) ? STAGE.lotType : '',
      floorCells: fp.floorCells,
      marginGardenCells: fp.marginGardenCells,
      maxGardenCluster: fp.maxGardenCluster,
      occupiedArea: fp.occupiedArea,
      totalCost: totalSpentCost,
      discountSaved: discountSaved,
      bbox: fp.bbox,
      isClear: isClear,
      satisfiedCount: satisfiedCount,
      totalRequests: STAGE.requests.length,
      optionalSatisfied: optSatisfiedCount || 0,
      satisfiedOptIds: satisfiedOptIds || [],
      hasStorage: (counts.closetCells > 0) || (counts.closetRooms > 0),
      closetCells: counts.closetCells || 0,
      amenityPenalty: amenityPenalty || 0,
      unreachableCount: counts.unreachable || 0,
      badCombos: badCombos,
      goodCombos: goodCombos,
      combosList: combos.map(c => ({name:c.name, icon:c.icon, bonus:c.bonus})),
      discoveredFurniture: builtFurnitureIds,
      createdMonth: GameState.month,
      isOriginalTenant: true,
      clientName: STAGE.client.name,
      customCombo: STAGE.customCombo || null
    };

    const stats = calcPropertyStats(window.currentPropertyData);
    const sat = stats.satisfaction;

    const renoRewardInfo = (isSpotReno && typeof DXStage2 !== 'undefined' && typeof DXStage2.calcRenovationReward === 'function')
      ? DXStage2.calcRenovationReward(STAGE, {
          counts,
          combos,
          cov,
          sat,
          satisfiedCount,
          totalRequests: STAGE.requests.length,
          optSatisfiedCount: optSatisfiedCount || 0,
          totalSpentCost,
          buildBaseCost: buildBaseCost || 0,
          demolishCount: demolishCount || 0,
          wallRemoveCount: wallRemoveCount || 0,
          badCombos,
          salesMult,
          negMult,
          boostMult
        })
      : null;

    if (renoRewardInfo) {
      window.currentPropertyData.renoReward = renoRewardInfo.totalPayout;
      window.currentPropertyData.renoBaseReward = renoRewardInfo.basePayout;
      window.currentPropertyData.renoContractBase = renoRewardInfo.contractBase;
      window.currentPropertyData.renoQualityBonus = renoRewardInfo.qualityBonus;
      window.currentPropertyData.renoSalesBonus = renoRewardInfo.salesBonus;
      window.currentPropertyData.renoNetProfit = renoRewardInfo.netProfit;
      window.currentPropertyData.renoIsComplete = renoRewardInfo.isComplete;
      window.currentPropertyData.renoSettlementRatePct = renoRewardInfo.settlementRatePct;
    }

    const catch_ = genCatchphrase(counts, combos, optSatisfiedCount, grid, STAGE);
    const comment = genComment(counts, combos, optSatisfiedCount, sat, satisfiedReqs, unmetReqs, STAGE);

    window.currentPropertyData.subCatch = catch_.sub;
    window.currentPropertyData.mainCatch = catch_.main;
    window.currentPropertyData.clientComment = comment;
    window.currentPropertyData.lotName = (STAGE && STAGE.lotName) ? STAGE.lotName : '';
    window.currentPropertyData.entranceFacing = (STAGE && STAGE.entranceFacing) ? STAGE.entranceFacing : 'bottom';
    window.currentPropertyData.isWideEntrance = !!(STAGE && STAGE.entranceCells && STAGE.entranceCells.length >= 2);

    const nextNo = (GameState.properties && GameState.properties.length > 0)
      ? Math.max(...GameState.properties.map(x => x.propertyNo || 0)) + 1
      : 1;
    const flyerMeta = buildFlyerSharePayload(window.currentPropertyData, true, nextNo);

    // Populate result flyer header, specs & combo pills
    const headMetaEl = document.getElementById('flyer-head-meta');
    if (headMetaEl) {
      headMetaEl.textContent = window._inFreeMode
        ? `フリー設計 ｜ ${(STAGE && STAGE.name) || '自由設計プラン'}`
        : (isSpotReno
          ? `${flyerMeta.companyName} ｜ スポットリフォーム案件`
          : `${flyerMeta.companyName} ｜ 物件 No.${flyerMeta.propNo}`);
    }
    const headStatusEl = document.getElementById('flyer-head-status');
    if (headStatusEl) headStatusEl.textContent = window._inFreeMode ? '自由設計' : flyerMeta.statusLabel;
    const headRankEl = document.getElementById('flyer-head-rank');
    if (headRankEl) {
      const rk = getFlyerRankColors(flyerMeta.rank);
      headRankEl.textContent = `Rank ${flyerMeta.rank}`;
      headRankEl.style.background = rk.bg;
      headRankEl.style.color = rk.fg;
    }

    const specRowsEl = document.getElementById('flyer-spec-rows');
    if (specRowsEl) {
      const gardenTxt = flyerMeta.gardenCells > 0 ? ` / 庭${flyerMeta.gardenCells}ﾏｽ` : '';
      const locBadgeTxt = flyerMeta.locationName ? `・${flyerMeta.locationName}` : '';
      const lotStr = flyerMeta.lotName
        ? `${flyerMeta.lotName}${locBadgeTxt} (${flyerMeta.facingText}${flyerMeta.isWideEnt ? '2ﾏｽ' : ''})`
        : `${flyerMeta.facingText}玄関${flyerMeta.isWideEnt ? ' (2ﾏｽ)' : ''}${locBadgeTxt}`;
      const row3Label = isSpotReno ? '契約' : '築年数';
      const row3Val = isSpotReno
        ? `スポット請負（管理外） ・ 品質Rank ${flyerMeta.rank}`
        : `${flyerMeta.ageLabel} ・ 品質Rank ${flyerMeta.rank}`;
      specRowsEl.innerHTML = `
        <div class="flyer-spec-row"><span class="flyer-spec-k">間取り</span><span class="flyer-spec-v">${flyerMeta.madori}（延床${flyerMeta.floorCells}ﾏｽ${gardenTxt}）</span></div>
        <div class="flyer-spec-row"><span class="flyer-spec-k">敷地</span><span class="flyer-spec-v">${lotStr}</span></div>
        <div class="flyer-spec-row"><span class="flyer-spec-k">${row3Label}</span><span class="flyer-spec-v">${row3Val}</span></div>
      `;
    }

    const comboPillsEl = document.getElementById('flyer-combo-pills');
    if (comboPillsEl) {
      if (flyerMeta.combos && flyerMeta.combos.length > 0) {
        comboPillsEl.innerHTML = flyerMeta.combos.map(c => {
          const st = getFlyerComboBadgeStyle(c, window.currentPropertyData);
          return `<span class="flyer-combo-chip" style="background:${st.bg}; border-color:${st.border}; color:${st.fg};">${st.prefix} ${c.name}</span>`;
        }).join('');
      } else {
        comboPillsEl.innerHTML = '<span class="flyer-combo-chip" style="background:#f1f5f9; border-color:#cbd5e1; color:#475569;">シンプル標準仕様</span>';
      }
    }

    // Populate result UI
    document.getElementById('flyer-sub-catch').textContent = flyerMeta.subCatch;
    document.getElementById('flyer-main-catch').textContent = flyerMeta.mainCatch;
    const rentBoxEl = document.querySelector('#screen-result .flyer-rent-box');
    const rentLabelEl = rentBoxEl?.querySelector('.flyer-rent-label');
    const rentUnitEl = rentBoxEl?.querySelector('.flyer-rent-unit');
    const rentNoteEl = rentBoxEl?.querySelector('.flyer-rent-note');
    if (isSpotReno && renoRewardInfo) {
      document.getElementById('flyer-rent').textContent = renoRewardInfo.totalPayout.toFixed(1);
      if (rentLabelEl) rentLabelEl.textContent = renoRewardInfo.isComplete ? '請負報酬（一括受取）' : '請負報酬（未達成・減額精算）';
      if (rentUnitEl) rentUnitEl.textContent = '万円（一括）';
      if (rentNoteEl) {
        const profitSign = renoRewardInfo.netProfit >= 0 ? '+' : '';
        rentNoteEl.textContent = `施工収支: ${profitSign}${renoRewardInfo.netProfit.toFixed(1)}万（受取 ${renoRewardInfo.totalPayout.toFixed(1)}万 − 工事費 ${totalSpentCost.toFixed(1)}万）`;
        rentNoteEl.style.color = renoRewardInfo.netProfit >= 0 ? '#059669' : '#dc2626';
        rentNoteEl.style.fontWeight = '700';
      }
    } else {
      document.getElementById('flyer-rent').textContent = rent.toFixed(1);
      if (rentLabelEl) rentLabelEl.textContent = '月額家賃';
      if (rentUnitEl) rentUnitEl.textContent = '万円 / 月';
      if (rentNoteEl) {
        rentNoteEl.textContent = '敷金0・礼金0 / 仲介手数料無料';
        rentNoteEl.style.color = '';
        rentNoteEl.style.fontWeight = '';
      }
    }

    // Populate flyer construction cost & ROI summary
    const fTotalEl = document.getElementById('flyer-total-cost');
    const fDetailEl = document.getElementById('flyer-cost-detail');
    const fRoiEl = document.getElementById('flyer-roi-note');
    const fDrawerEl = document.getElementById('flyer-breakdown-drawer');
    window.activeFlyerBreakdownKey = null;
    if (fDrawerEl) fDrawerEl.style.display = 'none';
    const fCostRow = document.getElementById('flyer-cost-row');
    if (fCostRow) {
      fCostRow.style.background = 'transparent';
      const costTitleSpan = fCostRow.querySelector('span');
      if (costTitleSpan) {
        costTitleSpan.innerHTML = isSpotReno
          ? '💰 工事費（解体・新設） <i class="ph-bold ph-info" style="font-size:11px; color:#64748b;"></i>'
          : '💰 建築費 <i class="ph-bold ph-info" style="font-size:11px; color:#64748b;"></i>';
      }
    }

    if (fTotalEl) fTotalEl.textContent = `${totalSpentCost.toFixed(1)}万円`;
    if (fDetailEl) {
      const extraItems = [];
      if (buildCycleExtraCost > 0) extraItems.push(`追加発注+${buildCycleExtraCost.toFixed(1)}万`);
      if (buildMirrorExtraCost > 0) extraItems.push(`反転+${buildMirrorExtraCost.toFixed(1)}万`);
      if (buildRerollCost > 0) extraItems.push(`更新+${buildRerollCost.toFixed(1)}万`);
      if (buildWallRemoveCost > 0) extraItems.push(`壁撤去+${buildWallRemoveCost.toFixed(1)}万`);
      if (buildEncroachCost > 0) extraItems.push(`造成+${buildEncroachCost.toFixed(1)}万`);
      if ((buildDemolishCost || 0) > 0) extraItems.push(`解体+${buildDemolishCost.toFixed(1)}万`);
      const extraPart = extraItems.length > 0 ? extraItems.join('・') : '諸経費 0.0万';
      const discPart = discountSaved > 0 ? ` ・ 割引 -${discountSaved.toFixed(1)}万` : '';
      fDetailEl.textContent = `ピース原価 ${buildBaseCost.toFixed(1)}万 ・ ${extraPart}${discPart}`;
    }
    if (fRoiEl) {
      if (isSpotReno && renoRewardInfo) {
        const extraSum = Math.round((renoRewardInfo.qualityBonus + renoRewardInfo.salesBonus) * 10) / 10;
        const valPillTxt = renoRewardInfo.isComplete
          ? `請負内訳: <strong>基本${renoRewardInfo.basePayout.toFixed(0)}＋出来高${extraSum.toFixed(1)}万</strong>`
          : `減額精算: <strong>${renoRewardInfo.settlementRatePct}% (${renoRewardInfo.totalPayout.toFixed(1)}万)</strong>`;
        const profitColor = renoRewardInfo.netProfit >= 0 ? '#059669' : '#e11d48';
        fRoiEl.innerHTML = `
          <span id="flyer-pill-val" onclick="toggleFlyerBreakdown('val')" style="cursor:pointer; padding:2px 5px; border-radius:4px; transition:background 0.15s;" title="タップで請負報酬の内訳">${valPillTxt} <i class="ph-bold ph-info" style="font-size:10px; opacity:0.75;"></i></span>
          <span id="flyer-pill-cost" onclick="toggleFlyerBreakdown('cost')" style="cursor:pointer; padding:2px 5px; border-radius:4px; transition:background 0.15s;" title="タップで工事費の内訳">工事費: <strong>-${totalSpentCost.toFixed(1)}万</strong></span>
          <span id="flyer-pill-roi" onclick="toggleFlyerBreakdown('roi')" style="cursor:pointer; padding:2px 5px; border-radius:4px; transition:background 0.15s;" title="タップで施工収支の内訳">施工収支: <strong style="color:${profitColor};">${renoRewardInfo.netProfit >= 0 ? '+' : ''}${renoRewardInfo.netProfit.toFixed(1)}万</strong> <i class="ph-bold ph-info" style="font-size:10px; opacity:0.75;"></i></span>
        `;
      } else {
        const netMonthly = Math.round((rent - stats.maintCost) * 10) / 10;
        const paybackText = netMonthly > 0
          ? (totalSpentCost <= 0 ? '即時回収' : `回収目安: <strong>約${Math.ceil(totalSpentCost / netMonthly)}ヶ月</strong>`)
          : '<strong>回収不可</strong>';
        fRoiEl.innerHTML = `
          <span id="flyer-pill-val" onclick="toggleFlyerBreakdown('val')" style="cursor:pointer; padding:2px 5px; border-radius:4px; transition:background 0.15s;" title="タップで査定額の内訳">査定額: <strong>${stats.resaleValue}万</strong> <i class="ph-bold ph-info" style="font-size:10px; opacity:0.75;"></i></span>
          <span id="flyer-pill-maint" onclick="toggleFlyerBreakdown('maint')" style="cursor:pointer; padding:2px 5px; border-radius:4px; transition:background 0.15s;" title="タップで維持費の内訳">維持費: <strong>-${stats.maintCost.toFixed(1)}万/月</strong> <i class="ph-bold ph-info" style="font-size:10px; opacity:0.75;"></i></span>
          <span id="flyer-pill-roi" onclick="toggleFlyerBreakdown('roi')" style="cursor:pointer; padding:2px 5px; border-radius:4px; transition:background 0.15s;" title="タップで回収目安の内訳">${paybackText} <i class="ph-bold ph-info" style="font-size:10px; opacity:0.75;"></i></span>
        `;
      }
    }

    const badge = document.getElementById('flyer-clear-badge');
    const diff  = document.getElementById('flyer-rent-diff');
    const btnNext = document.getElementById('btn-next-stage');
    const btnRestart = document.getElementById('btn-restart');
    const btnGiveup = document.getElementById('btn-giveup');
    const isTutResult = !!(STAGE && STAGE.isTutorial && isTutorialPhaseActive());
    const tutResultBanner = document.getElementById('tutorial-result-banner');
    const tutResultText = document.getElementById('tutorial-result-text');
    const tutResultGuide = document.getElementById('tutorial-result-guide');
    const btnSkipTutResult = document.getElementById('btn-skip-tutorial-result');
    
    // 足切り撤廃：常に納品（引き渡し）可能
    btnNext.style.display = 'block';
    btnNext.innerHTML = isSpotReno
      ? '<i class="ph-bold ph-key" style="font-size:13px; margin-right:4px;"></i>リフォームを引き渡す'
      : '<i class="ph-bold ph-key" style="font-size:13px; margin-right:4px;"></i>物件を引き渡す';
    if (btnGiveup) btnGiveup.style.display = isTutResult ? 'none' : 'block';
    btnNext.classList.toggle('tutorial-spotlight', isTutResult);
    if (tutResultGuide) {
      tutResultGuide.style.display = isTutResult ? 'block' : 'none';
    }
    if (tutResultBanner && tutResultText) {
      if (isTutResult) {
        const netMonthly = Math.round((rent - stats.maintCost) * 10) / 10;
        const prefix = isTutorialPracticeMode ? '[練習] ' : '';
        tutResultText.textContent = `${prefix}建築費${totalSpentCost.toFixed(1)}万 → 家賃${rent.toFixed(1)}万/月（実質+${netMonthly.toFixed(1)}万）！「物件を引き渡す」を押そう`;
        if (btnSkipTutResult) btnSkipTutResult.textContent = isTutorialPracticeMode ? '練習終了' : 'スキップ';
        tutResultBanner.style.display = 'flex';
      } else {
        tutResultBanner.style.display = 'none';
      }
    }
    
    // 満足度スタンプ (100%〜: 大満足, 90〜: 満足, 75〜: 納得, 50〜: 妥協, 50未満: 不満)
    if (typeof closeFlyerSatModal === 'function') closeFlyerSatModal();
    const stampMeta = getFlyerStampMeta(sat);
    if (badge) {
      badge.className = 'flyer-stamp';
      badge.style.borderColor = stampMeta.color;
      badge.style.color = stampMeta.color;
      badge.style.boxShadow = `inset 0 0 0 2px #ffffff, inset 0 0 0 3px ${stampMeta.color}`;
      badge.innerHTML = `<span class="flyer-stamp-top">満足度</span><span class="flyer-stamp-val font-num">${stampMeta.val}%</span><span class="flyer-stamp-sub">${stampMeta.sub}</span><span class="flyer-stamp-hint"><i class="ph-bold ph-info"></i>根拠</span>`;
    }

    if (cov.coverageOk) {
      const densityNote = cov.coveragePct >= 100
        ? '・100%超'
        : (cov.coveragePct >= 90 ? '・高密度' : '・目標達成');
      diff.textContent = `(敷地活用 ${cov.coveragePct}%${densityNote})`;
      diff.className   = 'flyer-rent-diff clear';
    } else {
      diff.textContent = `(敷地活用 ${cov.coveragePct}% / 目標${cov.targetCoveragePct}%)`;
      diff.className   = 'flyer-rent-diff fail';
    }
    
    if (isTutResult) {
      btnRestart.style.display = 'none';
    } else {
      btnRestart.style.display = 'block';
      if (GameState.attempts > 0) {
        btnRestart.disabled = false;
        btnRestart.style.opacity = '1';
        btnRestart.innerHTML = `<i class="ph-bold ph-arrow-counter-clockwise" style="font-size:13px;"></i> もう一度設計 (残${GameState.attempts}回)`;
      } else {
        btnRestart.disabled = true;
        btnRestart.style.opacity = '0.5';
        btnRestart.innerHTML = `<i class="ph-bold ph-arrow-counter-clockwise" style="font-size:13px;"></i> もう一度設計 (残0回)`;
      }
    }

    // Report list
    const rl = document.getElementById('report-list');
    rl.innerHTML = '';
    if (!window._inFreeMode && pendingNewCombos.length > 0) {
      const newBanner = document.createElement('div');
      newBanner.className = 'report-item';
      newBanner.style.cssText = 'background:#fef3c7; border:1px solid #f59e0b; color:#92400e; font-weight:bold;';
      newBanner.innerHTML = `<i class="ph-fill ph-trophy" style="font-size:15px; color:#d97706;"></i><span>🆕 引き渡しでコンボ図鑑に初登録：「${pendingNewCombos.join('」「')}」</span>`;
      rl.appendChild(newBanner);
    }
    if (!window._inFreeMode && pendingNewFurniture.length > 0) {
      const cat = window.FurnitureCatalog || null;
      const sampleNames = pendingNewFurniture.slice(0, 4).map(id => cat?.getById(id)?.name || id);
      const moreTxt = pendingNewFurniture.length > 4 ? ` ほか+${pendingNewFurniture.length - 4}種` : '';
      const furnBanner = document.createElement('div');
      furnBanner.className = 'report-item';
      furnBanner.style.cssText = 'background:#e0f2fe; border:1px solid #38bdf8; color:#0c4a6e; font-weight:bold;';
      furnBanner.innerHTML = `<i class="ph-fill ph-armchair" style="font-size:15px; color:#0284c7;"></i><span>🪑 引き渡しで家具図鑑に初登録 (${pendingNewFurniture.length}種)：「${sampleNames.join('」「')}」${moreTxt}</span>`;
      rl.appendChild(furnBanner);
    }
    if (renoRewardInfo) {
      const sumBanner = document.createElement('div');
      sumBanner.className = 'report-item';
      const okCol = renoRewardInfo.isComplete ? '#065f46' : '#9f1239';
      const okBg = renoRewardInfo.isComplete ? '#ecfdf5' : '#fff1f2';
      const okBd = renoRewardInfo.isComplete ? '#10b981' : '#fb7185';
      sumBanner.style.cssText = `background:${okBg}; border:1px solid ${okBd}; color:${okCol}; font-weight:bold;`;
      if (renoRewardInfo.isComplete) {
        sumBanner.innerHTML = `<i class="ph-fill ph-check-circle" style="font-size:15px; color:#059669;"></i><span>🔨 リフォーム完工：請負報酬 ${renoRewardInfo.totalPayout.toFixed(1)}万（基本 ${renoRewardInfo.basePayout.toFixed(1)}万＋出来高 ${renoRewardInfo.qualityBonus.toFixed(1)}万${renoRewardInfo.salesBonus > 0 ? `＋営業補正 ${renoRewardInfo.salesBonus.toFixed(1)}万` : ''}）</span>`;
      } else if (!renoRewardInfo.hasWorkDone) {
        sumBanner.innerHTML = `<i class="ph-fill ph-warning-octagon" style="font-size:15px; color:#e11d48;"></i><span>⚠️ リフォーム未施工：解体・建築が行われていないため報酬は 0.0万 になります</span>`;
      } else {
        sumBanner.innerHTML = `<i class="ph-fill ph-warning-octagon" style="font-size:15px; color:#e11d48;"></i><span>⚠️ 条件未達・欠陥あり：減額精算 (${renoRewardInfo.settlementRatePct}%) → 受取 ${renoRewardInfo.totalPayout.toFixed(1)}万</span>`;
      }
      rl.appendChild(sumBanner);
    }
    for (const rep of reports) {
      const item = document.createElement('div');
      item.className = 'report-item';
      item.innerHTML = `<i class="ph-bold ${rep.icon}" style="font-size:14px;"></i><span>${rep.text}</span>`;
      rl.appendChild(item);
    }

    // 初代借主コメント
    const commentTitleEl = document.getElementById('flyer-comment-title');
    if (commentTitleEl) {
      commentTitleEl.innerHTML = `<i class="ph-bold ph-chat-centered-dots"></i><span>${STAGE.client ? (STAGE.client.avatar || '👤') + ' ' + STAGE.client.name + ' 様の感想' : 'ご入居者の感想'}</span>`;
    }
    document.getElementById('flyer-comment').textContent = comment;

    // Draw thumbnail
    window._lastBuiltCombos = combos;
    syncPlanViewButtons();
    drawResultCanvas();
    const rc = document.getElementById('result-canvas');
    if (rc) {
      try {
        window.currentPropertyData.thumbnail = rc.toDataURL('image/png');
      } catch(e) {}
    }

    if (window._inFreeMode && window.DXFreeMode && typeof window.DXFreeMode.syncResultScreen === 'function') {
      window.DXFreeMode.syncResultScreen();
    }
    const finishToResult = () => {
      showScreen('result');
      if (window._inFreeMode && window.DXFreeMode && typeof window.DXFreeMode.syncResultScreen === 'function') {
        window.DXFreeMode.syncResultScreen();
      }
      if (!isRestoring) {
        if (sat >= 75) {
          playSound('clear');
        } else {
          playSound('error');
        }
      }
    };

    if (!isRestoring && window.PixelRenderer) {
      window.PixelRenderer.startCompletionTour({
        gridData: grid,
        stageObj: STAGE,
        combos: combos,
        furniturePlan: builtPlan,
        isVampireDemo: Boolean(STAGE?.client?.typeBadge?.includes('吸血鬼')),
        onFinish: finishToResult
      });
    } else {
      finishToResult();
    }
  }

  /* ============================================================
     MISSION SCREEN SETUP
  ============================================================ */
  const clientSpeechTimers = new WeakMap();

  function triggerClientTapTalk(canvasEl, stageObj, quoteEl) {
    if (!canvasEl || !quoteEl || !stageObj) return;
    initAudio();
    playSound('tap');

    canvasEl.classList.remove('is-char-hop');
    void canvasEl.offsetWidth;
    canvasEl.classList.add('is-char-hop');

    if (!quoteEl.dataset.origQuote) {
      quoteEl.dataset.origQuote = quoteEl.textContent;
    }
    if (!quoteEl.style.minHeight && quoteEl.offsetHeight > 0) {
      quoteEl.style.minHeight = `${quoteEl.offsetHeight}px`;
    }

    const prevIdx = quoteEl.dataset.lastTapIdx !== undefined ? parseInt(quoteEl.dataset.lastTapIdx, 10) : -1;
    const speech = (window.PixelRenderer && typeof window.PixelRenderer.getClientTapSpeech === 'function')
      ? window.PixelRenderer.getClientTapSpeech(stageObj, Number.isNaN(prevIdx) ? -1 : prevIdx)
      : { text: quoteEl.dataset.origQuote, idx: 0 };

    quoteEl.textContent = speech.text;
    quoteEl.dataset.lastTapIdx = String(speech.idx);

    quoteEl.classList.remove('is-speaking');
    void quoteEl.offsetWidth;
    quoteEl.classList.add('is-speaking');

    const prevTimer = clientSpeechTimers.get(quoteEl);
    if (prevTimer) clearTimeout(prevTimer);
    const timer = setTimeout(() => {
      if (quoteEl.dataset.origQuote) quoteEl.textContent = quoteEl.dataset.origQuote;
      quoteEl.classList.remove('is-speaking');
      quoteEl.style.minHeight = '';
      clientSpeechTimers.delete(quoteEl);
    }, 3200);
    clientSpeechTimers.set(quoteEl, timer);
  }

  document.getElementById('client-stage-canvas')?.addEventListener('click', () => {
    const stageCanvas = document.getElementById('client-stage-canvas');
    const quoteEl = document.getElementById('client-quote');
    if (STAGE && stageCanvas && quoteEl) {
      triggerClientTapTalk(stageCanvas, STAGE, quoteEl);
    }
  });

  function setupMissionScreen() {
    if (!STAGE) return;
    // Client info
    document.getElementById('client-name').textContent = STAGE.client.name;
    const isSpecial = Boolean(STAGE.customCombo || (STAGE.client.typeBadge && STAGE.client.typeBadge.includes('案B')));
    const quoteEl = document.getElementById('client-quote');
    if (quoteEl) {
      const prevTimer = clientSpeechTimers.get(quoteEl);
      if (prevTimer) {
        clearTimeout(prevTimer);
        clientSpeechTimers.delete(quoteEl);
      }
      delete quoteEl.dataset.origQuote;
      delete quoteEl.dataset.lastTapIdx;
      quoteEl.style.minHeight = '';
      quoteEl.classList.remove('is-speaking');
      quoteEl.classList.toggle('client-speech-bubble--special', isSpecial);
      quoteEl.textContent = STAGE.client.quote;
    }
    const stageCanvas = document.getElementById('client-stage-canvas');
    if (stageCanvas && window.PixelRenderer && typeof window.PixelRenderer.renderClientPortraitCanvas === 'function') {
      window.PixelRenderer.renderClientPortraitCanvas(stageCanvas, STAGE, { mode: 'stage', tick: 0 });
      if (quoteEl) {
        quoteEl.style.setProperty('--tail-left', `${Math.min(54, Math.max(20, Math.round(stageCanvas.width / 2) - 6))}px`);
      }
      if (typeof window.PixelRenderer.startMissionIdle === 'function') {
        window.PixelRenderer.startMissionIdle(STAGE);
      }
    }
    const ctb = document.getElementById('client-type-badge');
    if (ctb && STAGE.client.typeBadge) {
      ctb.textContent = STAGE.client.typeBadge.replace('（案B）', '').replace('(案B)', '').trim();
      ctb.className = isSpecial ? 'badge badge-purple' : 'badge badge-amber';
    }

    // Request list
    const rl = document.getElementById('req-list');
    rl.innerHTML = '';

    const reqHeader = document.createElement('div');
    reqHeader.style.cssText = 'font-size:11px; font-weight:bold; color:#93c5fd; margin-bottom:4px; display:flex; align-items:center; gap:4px;';
    reqHeader.innerHTML = '<i class="ph-bold ph-clipboard-text"></i> 基本の依頼内容';
    rl.appendChild(reqHeader);

    for (const req of STAGE.requests) {
      const item = document.createElement('div');
      item.className = 'req-item';
      item.innerHTML = `<i class="ph-bold ${req.icon}" style="color:${req.color};font-size:16px;"></i><span>${req.text}</span>`;
      rl.appendChild(item);
    }
    if (STAGE.optionalRequests && STAGE.optionalRequests.length > 0) {
      const optHeader = document.createElement('div');
      optHeader.style.cssText = 'font-size:11px; font-weight:bold; color:var(--c-amber); margin:10px 0 4px; display:flex; align-items:center; gap:4px;';
      optHeader.innerHTML = '<i class="ph-fill ph-star" style="color:var(--c-amber);"></i> 任意オプション (満足度UP)';
      rl.appendChild(optHeader);
      for (const opt of STAGE.optionalRequests) {
        const item = document.createElement('div');
        item.className = 'req-item req-item--optional';
        item.innerHTML = `<i class="ph-bold ${opt.icon}" style="color:${opt.color};font-size:16px;"></i><span>${getOptionalReqText(opt)}</span>`;
        rl.appendChild(item);
      }
    }
    if (STAGE.customCombo) {
      const wrap = document.createElement('div');
      wrap.innerHTML = formatCustomComboHtml(STAGE.customCombo);
      rl.appendChild(wrap);
    }

    // Modal Client Info
    const mcq = document.getElementById('modal-client-quote');
    if (mcq) mcq.textContent = STAGE.client.quote;
    
    // Update Stats
    const missionLotCells = STAGE.baseLotCells || (Array.isArray(STAGE.obstacles) ? calcBaseLotAreaFromObstacles(STAGE.obstacles) : calcBaseLotAreaFromLotKey(STAGE.lotType)) || 16;
    const tgtCov = STAGE.targetCoveragePct || 80;
    const allowGardenCov = isGardenCoverageAllowed(STAGE);
    const boostTag = (STAGE.rentBoostMult && STAGE.rentBoostMult > 1.01) ? ' <span style="font-size:10px; color:#fde047;">+18%</span>' : '';
    document.getElementById('stat-rent').innerHTML = `${tgtCov}<span class="stat-unit">%${allowGardenCov ? ' 🌿庭OK' : ''}</span>${boostTag}`;
    
    const facingMap = { bottom: '南向き', top: '北向き', left: '西向き', right: '東向き' };
    const facingText = facingMap[STAGE.entranceFacing] || '南向き';
    const entSizeText = (STAGE.entranceCells && STAGE.entranceCells.length > 1) ? '（2マス玄関）' : '玄関';
    const lotNameEl = document.getElementById('stat-lot-name');
    if (lotNameEl) lotNameEl.textContent = `${STAGE.lotName || 'スクエアL'} (${missionLotCells}ﾏｽ)`;
    const entFacingEl = document.getElementById('stat-entrance-facing');
    if (entFacingEl) entFacingEl.textContent = `${facingText}${entSizeText}`;

    // Site preview canvas
    drawSitePreview();

    const s2InfoEl = document.getElementById('mission-stage2-info');
    if (s2InfoEl) {
      const blocks = [];
      if (STAGE.location) {
        blocks.push(`<div class="stage2-info-card"><div style="font-weight:800; color:${STAGE.location.badgeFg || '#7dd3fc'}; margin-bottom:2px;"><i class="ph-bold ${STAGE.location.icon || 'ph-compass'}"></i> 立地：${STAGE.location.name}</div><div style="color:#cbd5e1;">${STAGE.location.desc}</div></div>`);
      }
      if (STAGE.renovation) {
        const baseFeeTxt = Number(STAGE.renovation.contractBase || 60).toFixed(0);
        blocks.push(`<div class="stage2-info-card stage2-info-card--reno"><div style="font-weight:800; color:#fde68a; margin-bottom:2px;"><i class="ph-bold ph-hammer"></i> リフォーム：${STAGE.renovation.title}（固定${STAGE.renovation.lockedCount}／解体可${STAGE.renovation.removableCount}）</div><div style="color:#fef3c7;">${STAGE.renovation.summary}</div><div style="margin-top:4px; font-size:10.5px; color:#86efac; font-weight:700;">💰 スポット請負：基本報酬 ${baseFeeTxt}万＋出来高（管理枠不要・一括受取）</div></div>`);
      }
      if (blocks.length > 0) {
        s2InfoEl.innerHTML = blocks.join('<div style="height:6px;"></div>');
        s2InfoEl.style.display = 'block';
      } else {
        s2InfoEl.innerHTML = '';
        s2InfoEl.style.display = 'none';
      }
    }

    const isTutMission = !!(STAGE && STAGE.isTutorial && isTutorialPhaseActive());
    const tutMissionBanner = document.getElementById('tutorial-mission-banner');
    const tutMissionText = document.getElementById('tutorial-mission-text');
    const btnSkipTutMission = document.getElementById('btn-skip-tutorial-mission');
    const btnStart = document.getElementById('btn-start');
    const btnDeck = document.getElementById('btn-mission-deck');
    const btnBackSel = document.getElementById('btn-back-to-select');
    if (tutMissionBanner) {
      if (isTutMission) {
        if (tutMissionText) {
          tutMissionText.textContent = isTutorialPracticeMode
            ? '[練習] 固定モデルの1Kで操作と家賃の目安をおさらいしよう'
            : '初回モデル：固定の1Kで建築費と家賃の目安を体験しよう';
        }
        if (btnSkipTutMission) {
          btnSkipTutMission.textContent = isTutorialPracticeMode ? '練習終了' : 'スキップ';
        }
      }
      tutMissionBanner.style.display = isTutMission ? 'flex' : 'none';
    }
    if (btnStart) btnStart.classList.toggle('tutorial-spotlight', isTutMission);
    if (btnDeck) {
      btnDeck.classList.toggle('tutorial-locked', isTutMission);
      btnDeck.disabled = isTutMission;
    }
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.renderMissionDeckPanel === 'function') {
      DXDeck.renderMissionDeckPanel(STAGE);
    }
    const detailTitle = document.getElementById('mission-detail-title');
    const detailSub = document.getElementById('mission-detail-subtitle');
    if (detailTitle) {
      detailTitle.innerHTML = isTutMission
        ? '<i class="ph-bold ph-compass"></i><span>初回ガイド</span>'
        : '<i class="ph-bold ph-clipboard-text"></i><span>案件詳細</span>';
    }
    if (detailSub) {
      detailSub.textContent = isTutMission
        ? `${formatYearMonth(GameState.month)} ｜ チュートリアル`
        : `${formatYearMonth(GameState.month)} ｜ ${STAGE.client.name} 様`;
    }
    if (btnBackSel) {
      btnBackSel.innerHTML = isTutMission
        ? '<i class="ph-bold ph-arrow-left"></i><span>ホーム</span>'
        : '<i class="ph-bold ph-arrow-left"></i><span>一覧</span>';
    }
    if (window.DXCompetition && window.DXCompetition.setupPreMissionButtons) {
      window.DXCompetition.setupPreMissionButtons(STAGE);
    }
  }

  function drawSitePreview() {
    const c = document.getElementById('site-preview-canvas');
    if (!c || !STAGE) return;
    const pcs = 20; // preview cell size
    const total = pcs * GRID;
    c.width  = total * devicePixelRatio;
    c.height = total * devicePixelRatio;
    c.style.width  = `${total}px`;
    c.style.height = `${total}px`;
    const pc = c.getContext('2d');
    pc.resetTransform();
    pc.scale(devicePixelRatio, devicePixelRatio);
    for (let r=0;r<GRID;r++) for (let col=0;col<GRID;col++) {
      let isObs = false;
      if (STAGE.obstacles) {
        for (const obs of STAGE.obstacles) {
          if (r >= obs.r && r < obs.r + (obs.h || 1) && col >= obs.c && col < obs.c + (obs.w || 1)) {
            isObs = true;
          }
        }
      }
      if (isObs) {
        pc.fillStyle = '#cbd5e1';
      } else {
        pc.fillStyle = '#f8fafc';
      }
      pc.fillRect(col*pcs, r*pcs, pcs, pcs);
      pc.strokeStyle = '#e2e8f0';
      pc.lineWidth = 0.5;
      pc.strokeRect(col*pcs, r*pcs, pcs, pcs);
      
      if (isObs) {
        pc.strokeStyle = '#94a3b8';
        pc.beginPath();
        pc.moveTo(col*pcs, r*pcs); pc.lineTo((col+1)*pcs, (r+1)*pcs);
        pc.moveTo((col+1)*pcs, r*pcs); pc.lineTo(col*pcs, (r+1)*pcs);
        pc.stroke();
      }
    }
    // Exterior walls
    pc.strokeStyle = '#0f172a'; pc.lineWidth = 2.5;
    pc.strokeRect(1, 1, total-2, total-2);
    if (typeof DXStage2 !== 'undefined' && DXStage2.drawSitePreviewExtras) {
      DXStage2.drawSitePreviewExtras(pc, STAGE, pcs);
    }
    // Entrance marker
    const entCells = STAGE.entranceCells || [{ r: STAGE.entranceRow, c: STAGE.entranceCol }];
    const facing = getEntranceFacing(STAGE);
    pc.fillStyle = '#fef08a';
    for (const ec of entCells) {
      pc.fillRect(ec.c*pcs+1, ec.r*pcs+1, pcs-2, pcs-2);
    }
    pc.fillStyle = '#92400e';
    pc.font = `bold ${pcs*0.4}px sans-serif`;
    pc.textAlign = 'center'; pc.textBaseline = 'middle';
    if (entCells.length === 1) {
      pc.fillText(facing.arrow, entCells[0].c*pcs+pcs/2, entCells[0].r*pcs+pcs/2);
    } else {
      const minC = Math.min(...entCells.map(c => c.c));
      const maxC = Math.max(...entCells.map(c => c.c));
      const minR = Math.min(...entCells.map(c => c.r));
      const maxR = Math.max(...entCells.map(c => c.r));
      const midX = (minC + (maxC - minC + 1) / 2) * pcs;
      const midY = (minR + (maxR - minR + 1) / 2) * pcs;
      pc.fillText(facing.arrow, midX, midY);
    }
  }

  /* ============================================================
     GAME START
  ============================================================ */
  function startGame() {
    loadGame();
    updateStage();
    const isComp = Boolean(STAGE && STAGE.competition);
    budget = isComp ? STAGE.competition.budgetLimit : GameState.funds;
    buildBaseCost = 0;
    buildPiecePaidCost = 0;
    buildMirrorExtraCost = 0;
    buildCycleExtraCost = 0;
    buildRerollCost = 0;
    buildWallRemoveCost = 0;
    wallRemoveCount = 0;
    buildEncroachCost = 0;
    encroachCount = 0;
    buildDemolishCost = 0;
    demolishCount = 0;
    selectedWallTarget = null;
    selectedDemolishTarget = null;
    demolishMode = false;
    hintDismissedForBuild = false;
    currentLevelIdx = GameState.level;
    
    updateCompanyUI();

    initGrid();
    budget = (STAGE && STAGE.competition) ? STAGE.competition.budgetLimit : GameState.funds;
    selectedSlot = 0; selectedRot = 0;
    isMirrored = false;
    previewMode = false; hoverCell = null;
    tutorialBuildStep = (STAGE && STAGE.isTutorial && isTutorialPhaseActive()) ? 0 : 0;
    const co = document.getElementById('confirm-overlay');
    if (co) co.style.display = 'none';
    const maxSlots = getMaxHandSlots();
    draftSlots = Array(maxSlots).fill(null);
    keepStates = Array(maxSlots).fill(false);
    keepCounts = Array(maxSlots).fill(0);
    discardCount = 0;
    handRefreshesRemaining = getStaffSkillLevel('hand_refresh');
    initDeckPiles();
    refillDraft();
    updateHandRefreshButton();
    
    // Update Header UI
    updateCompanyUI();
    const _hdrT = document.getElementById('hdr-target-rent');
    if (_hdrT && !(STAGE && STAGE.competition)) {
      const fpInit = calcFootprintStats(grid, encroachCount);
      const covInit = calcCoverageMetrics(fpInit, STAGE);
      const gardenMark = covInit.allowGardenCoverage ? '🌿' : '';
      _hdrT.innerHTML = `${covInit.coveragePct}%<span style="font-size:9px;color:var(--c-text2);">/${covInit.targetCoveragePct}%${gardenMark}</span>`;
      _hdrT.style.color = covInit.coveragePct >= 100
        ? '#fde047'
        : (covInit.coverageOk ? 'var(--c-emerald)' : 'var(--c-amber-lt)');
    }
    if (window.DXCompetition && window.DXCompetition.syncGameScreenChrome) {
      window.DXCompetition.syncGameScreenChrome(STAGE);
    } else {
      const lblSpent = document.getElementById('hdr-spent-cost')?.previousElementSibling;
      const lblScore = document.getElementById('realtime-rent-badge')?.previousElementSibling;
      const isRenoChrome = Boolean(STAGE && STAGE.renovation);
      if (lblSpent) lblSpent.textContent = isRenoChrome ? '工事費' : '総投資';
      if (lblScore) lblScore.textContent = isRenoChrome ? '請負報酬' : '現在査定';
    }
    if (STAGE && STAGE.renovation && typeof updateRealtimeRent === 'function') {
      updateRealtimeRent(true);
    }
    updateBudgetUI();
    
    if (typeof syncHintOverlay === 'function') syncHintOverlay(false);
    const mbt = document.getElementById('mission-banner-text');
    if (mbt) {
      const spPrefix = STAGE.customCombo ? `✨特注[${STAGE.customCombo.name}] ／ ` : '';
      mbt.textContent = `${spPrefix}「${STAGE.requests.map(r=>r.text).join('・')}でお願い！」`;
    }
    resizeCanvas();
    if (typeof syncDemolishModeButton === 'function') syncDemolishModeButton();
    showScreen('game');
    saveActiveBuild('game');
  }

  /* ============================================================
     RESTART
  ============================================================ */
  function restart() {
    showScreen('mission');
  }

  /* ============================================================
     BUTTON WIRING
  ============================================================ */
  function showCapacityAlertModal(activeCount, maxCap) {
    const modal = document.getElementById('capacity-alert-modal');
    if (!modal) return;
    const countEl = document.getElementById('cap-alert-count');
    const statusText = activeCount > maxCap ? '上限超過' : '満杯';
    if (countEl) countEl.textContent = `${activeCount} / ${maxCap}棟 (${statusText})`;
    modal.style.display = 'flex';
  }

  function closeCapacityAlertModal() {
    const modal = document.getElementById('capacity-alert-modal');
    if (modal) modal.style.display = 'none';
  }

  document.getElementById('btn-close-capacity-alert')?.addEventListener('click', () => {
    initAudio();
    closeCapacityAlertModal();
  });
  document.getElementById('capacity-alert-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'capacity-alert-modal') {
      initAudio();
      closeCapacityAlertModal();
    }
  });

  document.getElementById('btn-cap-to-upgrade')?.addEventListener('click', () => {
    initAudio();
    closeCapacityAlertModal();
    openCompanyUpgradeModal('company');
  });

  document.getElementById('btn-cap-to-sell')?.addEventListener('click', () => {
    initAudio();
    closeCapacityAlertModal();
  });

  function ensureCanStartBuild(targetMission = null) {
    const deadEnd = checkDeadEndBankruptcy();
    if (deadEnd.isBankrupt) {
      playSound('error');
      showGameOverModal(deadEnd.reason);
      return false;
    }

    // 管理戸数上限チェック（スポット請負のリフォーム案件は管理枠を消費しないため除外）
    const activeMission = targetMission || GameState.currentMission;
    const isSpotReno = Boolean(activeMission && activeMission.renovation);
    if (!GameState.currentMission && !isSpotReno) {
      const activeCount = getActivePropertyCount();
      const maxCap = getMaxPropertyCapacity();
      if (activeCount >= maxCap) {
        playSound('error');
        showCapacityAlertModal(activeCount, maxCap);
        return false;
      }
    }

    if (GameState.funds < MIN_BUILD_FUNDS) {
      playSound('error');
      showScreen('home');
      updateHomeUI();
      openCompanyUpgradeModal('bank');
      const emergDebt = (GameState.company && GameState.company.emergencyDebt) || 0;
      if (emergDebt > 0) {
        if (GameState.funds >= emergDebt && getRemainingLoanCapacity() > 0) {
          showUpgradeFeedback(`⚠️ 建築資金が不足しています（最低${MIN_BUILD_FUNDS}万円必要）。街金を完済すると銀行融資が再開されます！`, 'var(--c-rose)');
        } else {
          showUpgradeFeedback(`⚠️ 街金残債により銀行融資が停止中です（最低${MIN_BUILD_FUNDS}万円必要）。物件を売却するか月を進めて返済してください！`, 'var(--c-rose)');
        }
      } else if (getRemainingLoanCapacity() > 0) {
        showUpgradeFeedback(`⚠️ 建築資金が不足しています（最低${MIN_BUILD_FUNDS}万円必要）。銀行から運転資金の融資を受けてください！`, 'var(--c-rose)');
      } else {
        showUpgradeFeedback(`⚠️ 建築資金および融資枠が不足しています（最低${MIN_BUILD_FUNDS}万円必要）。所有物件を売却するか、1ヶ月進めて家賃収入を得てください！`, 'var(--c-rose)');
      }
      return false;
    }
    return true;
  }

  document.getElementById('btn-mission-deck')?.addEventListener('click', () => {
    if (STAGE && STAGE.competition && STAGE.competition.deckMode !== 'free' && window.DXCompetition) {
      window.DXCompetition.openDeckModal(STAGE.competition.compId);
      return;
    }
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.openPrePuzzleEditor === 'function') {
      DXDeck.openPrePuzzleEditor();
    } else {
      openCompanyUpgradeModal('deck');
    }
  });

  document.getElementById('btn-start').addEventListener('click', () => {
    initAudio();
    const launchPuzzle = () => {
      if (GameState.attempts === undefined || GameState.attempts < 0) GameState.attempts = getMaxAttempts();
      if (!(STAGE && STAGE.competition)) GameState.lastFunds = GameState.funds;
      saveGame();
      startGame();
    };
    if (STAGE && STAGE.competition && window.DXCompetition) {
      window.DXCompetition.startCompetitionBuild(STAGE, launchPuzzle);
      return;
    }
    if (!ensureCanStartBuild()) return;
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.confirmStartWithDiagnosis === 'function') {
      DXDeck.confirmStartWithDiagnosis(STAGE, launchPuzzle);
    } else {
      launchPuzzle();
    }
  });
  document.getElementById('btn-sound-mission').addEventListener('click', toggleSound);
  document.getElementById('btn-sound-mission-select')?.addEventListener('click', toggleSound);
  document.getElementById('btn-sound-mission-detail')?.addEventListener('click', toggleSound);
  document.getElementById('btn-sound-game')?.addEventListener('click', toggleSound);

  document.getElementById('btn-rotate')?.addEventListener('click', (e) => {
    rotateSelectedPiece();
    if (e.detail > 0) e.currentTarget.blur();
  });
  document.getElementById('btn-confirm-rotate')?.addEventListener('click', (e) => {
    rotateSelectedPiece();
    if (e.detail > 0) e.currentTarget.blur();
  });
  document.getElementById('btn-mirror')?.addEventListener('click', (e) => {
    toggleMirrorSelectedPiece();
    if (e.detail > 0) e.currentTarget.blur();
  });
  document.getElementById('btn-confirm-mirror')?.addEventListener('click', (e) => {
    toggleMirrorSelectedPiece();
    if (e.detail > 0) e.currentTarget.blur();
  });

  function isGameShortcutBlockedByModal() {
    // 子要素(btn-help-mission-modal等)の誤一致を防ぎ、実際に表示中のモーダル本体だけを判定する
    const modals = document.querySelectorAll('div[id$="-modal"], #modal-ending, #modal-records, #modal-help');
    return Array.from(modals).some(m => getComputedStyle(m).display !== 'none' && m.getClientRects().length > 0);
  }

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement;
    const tag = active?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) return;
    const gameScreen = document.getElementById('screen-game');
    if (!gameScreen || !gameScreen.classList.contains('active')) return;
    if (isGameShortcutBlockedByModal()) return;

    const k = (e.key || '').toLowerCase();
    const code = e.code || '';
    const tutStep = (typeof getCurrentTutorialStep === 'function') ? getCurrentTutorialStep() : null;

    if (k === 'r' || code === 'KeyR') {
      e.preventDefault();
      if (!tutStep || tutStep.allowRotate) rotateSelectedPiece();
    } else if (k === 'f' || code === 'KeyF') {
      e.preventDefault();
      if (!tutStep || tutStep.allowMirror) toggleMirrorSelectedPiece();
    } else if (k === 'w' || code === 'KeyW' || code === 'ArrowUp' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (typeof moveSelectedPiecePreview === 'function') moveSelectedPiecePreview(-1, 0);
    } else if (k === 's' || code === 'KeyS' || code === 'ArrowDown' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (typeof moveSelectedPiecePreview === 'function') moveSelectedPiecePreview(1, 0);
    } else if (k === 'a' || code === 'KeyA' || code === 'ArrowLeft' || e.key === 'ArrowLeft') {
      e.preventDefault();
      if (typeof moveSelectedPiecePreview === 'function') moveSelectedPiecePreview(0, -1);
    } else if (k === 'd' || code === 'KeyD' || code === 'ArrowRight' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (typeof moveSelectedPiecePreview === 'function') moveSelectedPiecePreview(0, 1);
    } else if (!e.shiftKey && (/^Digit[1-5]$/.test(code) || /^Numpad[1-5]$/.test(code) || /^[1-5]$/.test(e.key))) {
      const numMatch = code.match(/^(?:Digit|Numpad)([1-5])$/);
      const num = numMatch ? parseInt(numMatch[1], 10) : parseInt(e.key, 10);
      if (num >= 1 && num <= 5 && typeof selectDraftSlotByNumber === 'function') {
        e.preventDefault();
        selectDraftSlotByNumber(num - 1);
      }
    } else if ((e.key === 'Enter' || e.key === ' ' || code === 'Space') && !e.repeat && tag !== 'BUTTON' && active?.id !== 'mission-banner') {
      if (selectedDemolishTarget || selectedWallTarget || (previewMode && hoverCell)) {
        e.preventDefault();
        confirmSelectedAction();
      }
    } else if (e.key === 'Escape') {
      if (selectedDemolishTarget || selectedWallTarget || previewMode || demolishMode) {
        selectedDemolishTarget = null;
        selectedWallTarget = null;
        demolishMode = false;
        previewMode = false;
        if (typeof syncDemolishModeButton === 'function') syncDemolishModeButton();
        showConfirmUI(false);
        drawPlan();
      } else if (selectedSlot !== null && !tutStep) {
        selectedSlot = null;
        selectedRot = 0;
        isMirrored = false;
        hoverCell = null;
        renderDraftUI();
        updatePieceLabel();
        drawPlan();
      }
    }
  });

  document.getElementById('btn-reroll')?.addEventListener('click', (e) => {
    e.stopPropagation();
    initAudio();
    const tutStep = (typeof getCurrentTutorialStep === 'function') ? getCurrentTutorialStep() : null;
    if (tutStep && !tutStep.isReroll) {
      playSound('tap');
      return;
    }
    const costs = getRerollCost();
    if (budget < costs.total) {
      playSound('error');
      cancelRerollConfirm();
      if (STAGE && STAGE.competition) {
        showFloatingText('モデル予算不足！', 'var(--c-rose)');
      } else {
        showFloatingText('資金不足！', 'var(--c-rose)');
        showEmergencyLoanPrompt(costs.total - budget);
      }
      return;
    }

    if (!isRerollConfirming) {
      // 1回目のタップ: 確認状態（ハイライト）へ
      isRerollConfirming = true;
      playSound('tap');
      updateRerollButton();
      if (tutStep) syncTutorialPuzzleUI();
      if (rerollConfirmTimer) clearTimeout(rerollConfirmTimer);
      rerollConfirmTimer = setTimeout(() => {
        cancelRerollConfirm();
        if (isTutorialPuzzleActive()) syncTutorialPuzzleUI();
      }, 4000);
      return;
    }

    // 2回目のタップ: 実行
    cancelRerollConfirm();
    
    let discarded = 0;
    for (let i = 0; i < draftSlots.length; i++) {
      if (draftSlots[i] !== null) {
        if (!keepStates[i]) {
          discarded++;
        }
      }
    }

    budget = Math.round((budget - costs.total) * 10) / 10;
    buildRerollCost = Math.round((buildRerollCost + costs.total) * 10) / 10;
    discardCount += discarded;
    updateBudgetUI();
    if (costs.total > 0) {
      showFloatingText(`-${costs.total.toFixed(1)}万`, 'var(--c-rose)');
    }

    if (tutStep && tutStep.isReroll) {
      for (let i = 0; i < draftSlots.length; i++) {
        if (draftSlots[i] && draftSlots[i].id) {
          discardPile.push(draftSlots[i].id);
        }
      }
      drawPile = [];
      draftSlots = [
        makeTutorialPiece('bath', true),
        makeTutorialPiece('toilet', false),
        makeTutorialPiece('k-1', false)
      ];
      keepStates = [false, false, false];
      keepCounts = [0, 0, 0];
      tutorialBuildStep = 3;
      selectedSlot = 0;
    } else {
      // 捨てたカードが直後のシャッフルで即座に引き直されないよう、
      // 先に山札から新しいカードを引き、その後で今回捨てたカードを捨て札へ送る
      const newlyDiscardedIds = [];
      for (let i = 0; i < draftSlots.length; i++) {
        if (draftSlots[i] !== null && keepStates[i]) {
          keepCounts[i]++;
        } else {
          if (draftSlots[i] && draftSlots[i].id) {
            newlyDiscardedIds.push(draftSlots[i].id);
          }
          draftSlots[i] = drawPieceFromDeck();
          keepStates[i] = false;
          keepCounts[i] = 0;
        }
      }
      for (const did of newlyDiscardedIds) {
        discardPile.push(did);
      }
      if (selectedSlot !== null && draftSlots[selectedSlot] === null) {
        let next = draftSlots.findIndex(p => p !== null);
        if (next !== -1) selectedSlot = next;
        else selectedSlot = null;
      }
    }
    updateDeckPeekButton();

    isMirrored = false;
    selectedRot = 0;
    renderDraftUI();
    updatePieceLabel();
    drawPlan();
    if (STAGE && STAGE.competition && window.DXCompetition) {
      window.DXCompetition.updateRealtimeFromGame();
    }
    playSound('clear');
    saveActiveBuild('game');
  });

  function openDeckPeekModal() {
    initAudio();
    cancelRerollConfirm();
    const modal = document.getElementById('deck-peek-modal');
    const sub = document.getElementById('deck-peek-subtitle');
    const body = document.getElementById('deck-peek-body');
    if (!modal || !body) return;

    const totalDeck = getActiveDeckPieceIds().length;
    const handPieces = draftSlots.filter(p => p !== null);
    const curCycle = deckCycle || 1;
    const curPct = getCycleSurchargePct(curCycle);
    const nextCycle = curCycle + 1;
    const nextPct = getCycleSurchargePct(nextCycle);
    if (sub) {
      const cycleStr = curCycle >= 2 ? `現在 ${curCycle}周目 (+${curPct}%割増)` : `現在 1周目 (標準原価)`;
      sub.textContent = `${cycleStr} ｜ 山札残り ${drawPile.length}/${totalDeck}枚 ｜ 手札 ${handPieces.length}枚 ｜ 捨て札 ${discardPile.length}枚`;
    }

    const renderGroupedList = (idList, emptyText, targetCycle = curCycle) => {
      if (!idList || idList.length === 0) {
        return `<div style="font-size:11px; color:var(--c-text3); text-align:center; padding:10px; background:rgba(15,23,42,0.35); border-radius:6px; border:1px dashed rgba(255,255,255,0.08);">${emptyText}</div>`;
      }
      const counts = {};
      for (const pid of idList) counts[pid] = (counts[pid] || 0) + 1;
      const tPct = getCycleSurchargePct(targetCycle);
      let html = `<div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:6px;">`;
      for (const p of PIECE_LIB) {
        const cnt = counts[p.id];
        if (!cnt) continue;
        const unitCost = getPieceCost(p, false, targetCycle);
        const priceColor = tPct > 0 ? '#fbbf24' : 'var(--c-emerald)';
        const pctBadge = tPct > 0 ? `<span style="font-size:8.5px; color:#fde68a; margin-left:3px;">(+${tPct}%)</span>` : '';
        html += `
          <div style="display:flex; align-items:center; justify-content:space-between; padding:6px 8px; background:rgba(15,23,42,0.55); border:1px solid rgba(255,255,255,0.1); border-radius:6px; gap:6px;">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              <div style="min-width:26px; display:flex; justify-content:center;">${renderMiniPieceShape(p, 8)}</div>
              <div style="min-width:0;">
                <div style="font-size:11px; font-weight:bold; color:var(--c-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</div>
                <div style="font-size:9.5px; color:${priceColor}; font-weight:bold;">${unitCost.toFixed(1)}万${pctBadge}</div>
              </div>
            </div>
            <span style="font-size:11px; font-weight:900; padding:2px 6px; border-radius:99px; background:rgba(56,189,248,0.18); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); flex-shrink:0;">×${cnt}</span>
          </div>
        `;
      }
      html += `</div>`;
      return html;
    };

    body.innerHTML = `
      <div style="margin-bottom:12px;">
        <div style="font-size:12px; font-weight:bold; color:#38bdf8; margin-bottom:6px; display:flex; align-items:center; justify-content:space-between;">
          <span><i class="ph-bold ph-stack"></i> 山札の残りピース（${curCycle}周目${curPct > 0 ? `：+${curPct}%割増` : '：標準価格'}）</span>
          <span class="font-num">${drawPile.length}枚</span>
        </div>
        ${renderGroupedList(drawPile, `山札は空です（次のドローで捨て札がシャッフルされ${nextCycle}周目[+${nextPct}%]に入ります）`, curCycle)}
      </div>
      <div style="margin-bottom:10px;">
        <div style="font-size:12px; font-weight:bold; color:var(--c-text2); margin-bottom:6px; display:flex; align-items:center; justify-content:space-between;">
          <span><i class="ph-bold ph-trash"></i> 捨て札・配置済み（次周${nextCycle}周目引直し時：+${nextPct}%）</span>
          <span class="font-num">${discardPile.length}枚</span>
        </div>
        ${renderGroupedList(discardPile, 'まだ捨て札・配置済みピースはありません', nextCycle)}
      </div>
      <div style="font-size:10px; color:var(--c-text3); line-height:1.45; background:rgba(15,23,42,0.4); padding:8px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.06);">
        💡 <strong>山札周回ルール:</strong> 山札が0枚になると捨て札がシャッフルされ、<strong>2周目は+25%、3周目以降は+50%の追加発注手数料</strong>がピース配置時に上乗せされます（※物件の原価評価額や基礎家賃は変わりません）。
      </div>
    `;
    modal.style.display = 'flex';
  }

  function closeDeckPeekModal() {
    initAudio();
    const modal = document.getElementById('deck-peek-modal');
    if (modal) modal.style.display = 'none';
  }

  document.getElementById('btn-deck-peek')?.addEventListener('click', openDeckPeekModal);
  document.getElementById('btn-hand-refresh')?.addEventListener('click', refreshHand);
  document.getElementById('btn-close-deck-peek')?.addEventListener('click', closeDeckPeekModal);
  document.getElementById('deck-peek-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target.id === 'deck-peek-modal') closeDeckPeekModal();
  });

  // 更新ハイライト中に画面のどこかをタップしたらキャンセル
  document.addEventListener('pointerdown', (e) => {
    if (isRerollConfirming) {
      const btn = document.getElementById('btn-reroll');
      if (btn && !btn.contains(e.target)) {
        cancelRerollConfirm();
      }
    }
  });

  function openMissionModal() {
    initAudio();
    cancelRerollConfirm();
    
    // 現在のコンボ状況 & 要望達成状況を計算して表示
    const visited = runBFS();
    const counts  = countCells(visited);
    const combos  = detectCombos(counts, visited);
    
    updateModalMissionList(counts, visited);

    const cl = document.getElementById('modal-combo-list');
    if (cl) {
      if (combos.length === 0) {
        cl.innerHTML = '<span style="color:var(--c-text2);">発生中のコンボはありません</span>';
      } else {
        cl.innerHTML = combos.map(c => `<div style="margin-bottom:4px;"><i class="ph-bold ${c.icon}" style="margin-right:4px;"></i>${c.text}</div>`).join('');
      }
    }
    
    if (window.DXCompetition && window.DXCompetition.renderInGameDetailModal) {
      window.DXCompetition.renderInGameDetailModal(STAGE);
    }
    document.getElementById('mission-modal').style.display = 'flex';
  }

  document.getElementById('btn-show-mission')?.addEventListener('click', openMissionModal);

  // ミッションバナー（要件バー）のタップで詳細表示（横スクロール操作と誤爆しないよう移動量を判定）
  (() => {
    const banner = document.getElementById('mission-banner');
    if (!banner) return;
    let downX = 0, downY = 0, isDown = false;
    banner.addEventListener('pointerdown', (e) => {
      isDown = true;
      downX = e.clientX;
      downY = e.clientY;
    });
    banner.addEventListener('pointerup', (e) => {
      if (!isDown) return;
      isDown = false;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 8) {
        openMissionModal();
      }
    });
    banner.addEventListener('pointercancel', () => { isDown = false; });
    banner.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMissionModal();
      }
    });
  })();

  function closeMissionModal() {
    initAudio();
    document.getElementById('mission-modal').style.display = 'none';
  }
  document.getElementById('btn-close-mission')?.addEventListener('click', closeMissionModal);
  document.getElementById('btn-close-mission-bottom')?.addEventListener('click', closeMissionModal);
  document.getElementById('mission-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target.id === 'mission-modal') closeMissionModal();
  });

  document.getElementById('btn-borrow-emerg-10')?.addEventListener('click', () => borrowEmergencyLoan(10));
  document.getElementById('btn-borrow-emerg-20')?.addEventListener('click', () => borrowEmergencyLoan(20));
  document.getElementById('btn-close-emerg-loan')?.addEventListener('click', () => closeEmergencyLoanModal());
  document.getElementById('emergency-loan-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target.id === 'emergency-loan-modal') closeEmergencyLoanModal();
  });

  document.getElementById('btn-finish').addEventListener('click', () => {
    initAudio();
    if (window._inFreeMode) {
      evaluate();
      return;
    }
    const tutStep = (typeof getCurrentTutorialStep === 'function') ? getCurrentTutorialStep() : null;
    if (tutStep) {
      if (!tutStep.isFinish) {
        playSound('tap');
        showFloatingText(getTutorialHintText() || '順番に配置しよう', '#fbbf24');
        return;
      }
      evaluate();
      return;
    }
    if (STAGE && STAGE.competition && window.DXCompetition) {
      window.DXCompetition.handleFinishButton();
      return;
    }
    const visited = runBFS();
    const counts = countCells(visited);
    const warnings = [];
    if (counts.unreachable > 0) {
      warnings.push(`⚠️ 孤立部屋が${counts.unreachable}箇所あります（選択解除→赤壁タップで撤去可）`);
    }
    if (!counts.hasToilet) warnings.push('⚠️ トイレがありません');
    if (!counts.hasBath)   warnings.push('⚠️ 浴室がありません');
    const isSpotReno = Boolean(STAGE && STAGE.renovation);
    if (isSpotReno && STAGE.requests) {
      const fpCheck = calcFootprintStats(grid, encroachCount);
      const covCheck = calcCoverageMetrics(fpCheck, STAGE);
      const unmetCount = STAGE.requests.filter(r => !(r.fn && r.fn(counts, { unreachable: counts.unreachable, visited }, STAGE))).length;
      if (!covCheck.coverageOk || unmetCount > 0) {
        warnings.push('🔨 リフォーム要件または目標活用率が未達のため請負報酬が減額されます');
      }
    }
    const confirmMsg = warnings.length > 0
      ? `設計を完了して査定に進みますか？\n\n${warnings.join('\n')}`
      : (isSpotReno
        ? "設計を完了してリフォーム査定に進みますか？\n（現在の状態から請負報酬が確定されます）"
        : "設計を完了して査定に進みますか？\n（現在の状態から家賃が確定されます）");
    const doEvaluate = () => evaluate();
    if (window.DXSave && typeof window.DXSave.openConfirmModal === 'function') {
      window.DXSave.openConfirmModal({
        title: isSpotReno ? 'リフォーム査定に進む' : '設計を完了して査定へ',
        message: confirmMsg,
        okText: '査定へ進む',
        cancelText: '設計に戻る',
        danger: warnings.length > 0,
        onConfirm: doEvaluate
      });
    } else if (confirm(confirmMsg)) {
      doEvaluate();
    }
  });



  document.getElementById('btn-restart').addEventListener('click', () => {
    initAudio();
    if (window._inFreeMode && window.DXFreeMode) {
      window.DXFreeMode.handleResultBackToEdit();
      return;
    }
    if (GameState.attempts > 0) {
      const msg = `現在の間取りを破棄し、もう一度設計し直しますか？\n（残り再設計回数: ${GameState.attempts}回 → ${GameState.attempts - 1}回）`;
      const doRestart = () => {
        if (GameState.lastFunds !== undefined) GameState.funds = GameState.lastFunds;
        GameState.attempts -= 1;
        GameState.lastFunds = GameState.funds;
        window._lastBuiltPlan = null;
        clearActiveBuild();
        saveGame();
        startGame();
        showScreen('game');
      };
      if (window.DXSave && typeof window.DXSave.openConfirmModal === 'function') {
        window.DXSave.openConfirmModal({
          title: 'もう一度設計し直す',
          message: msg,
          okText: 'やり直す',
          danger: true,
          onConfirm: doRestart
        });
      } else if (confirm(msg)) {
        doRestart();
      }
    }
  });


  // 所有物件リストのクリック委譲（スマホ対応）
  document.getElementById('property-list')?.addEventListener('click', (e) => {
    const item = e.target.closest('.prop-list-item');
    if (item) {
      initAudio();
      const id = parseInt(item.dataset.id);
      const p = GameState.properties.find(x => x.id === id);
      if (p) showPropertyDetail(p);
    }
  });

  // 売却ボタンのリスナーは showPropertyDetail 内で毎回付け直すので委譲しなくても良い
  function renderMissionSelectUI() {
    const container = document.getElementById('mission-pool-cards');
    if (!container) return;
    const pool = GameState.availableMissions || [];
    const sub = document.getElementById('mission-select-subtitle');
    const activePropsCount = typeof getActivePropertyCount === 'function' ? getActivePropertyCount() : 0;
    const maxPropsCap = typeof getMaxPropertyCapacity === 'function' ? getMaxPropertyCapacity() : 99;
    const isCapFull = activePropsCount >= maxPropsCap;
    if (sub) {
      sub.textContent = isCapFull
        ? `${formatYearMonth(GameState.month)} ｜ 管理上限(${activePropsCount}/${maxPropsCap}棟)・リフォームのみ可`
        : `${formatYearMonth(GameState.month)} ｜ ${pool.length}件から選択`;
    }
    if (pool.length === 0) {
      container.innerHTML = '<div style="color:#94a3b8; text-align:center; padding:30px;">現在提示可能な案件がありません</div>';
      return;
    }

    let html = '';
    pool.forEach((m, idx) => {
      const facingMap = { bottom: '南向き', top: '北向き', left: '西向き', right: '東向き' };
      const facingText = facingMap[m.entranceFacing] || '南向き';
      const entSizeText = (m.entranceCells && m.entranceCells.length > 1) ? '（2マス玄関）' : '';

      const isSpecial = Boolean(m.customCombo || (m.client.typeBadge && m.client.typeBadge.includes('案B')));
      const cleanTypeBadge = (m.client.typeBadge || '').replace('（案B）', '').replace('(案B)', '').trim();
      let badgeBg = 'background:rgba(59,130,246,0.2); color:#60a5fa; border:1px solid #3b82f6;';
      if (cleanTypeBadge.includes('DINKS')) badgeBg = 'background:rgba(16,185,129,0.2); color:#34d399; border:1px solid #10b981;';
      if (cleanTypeBadge.includes('ファミリー')) badgeBg = 'background:rgba(245,158,11,0.2); color:#fbbf24; border:1px solid #f59e0b;';
      if (cleanTypeBadge.includes('豪邸')) badgeBg = 'background:rgba(168,85,247,0.2); color:#c084fc; border:1px solid #a855f7;';
      if (cleanTypeBadge.includes('リフォーム')) badgeBg = 'background:rgba(217,119,6,0.25); color:#fde68a; border:1px solid #f59e0b;';
      if (isSpecial) badgeBg = 'background:rgba(168,85,247,0.28); color:#e9d5ff; border:1px solid #c084fc;';

      const missingPiece = (m.requiredPieceId && typeof isPieceUnlocked === 'function' && !isPieceUnlocked(m.requiredPieceId))
        ? ((typeof PIECE_MAP !== 'undefined' && PIECE_MAP[m.requiredPieceId]) ? PIECE_MAP[m.requiredPieceId] : { id: m.requiredPieceId, name: m.requiredPieceId })
        : null;
      const isCapBlocked = !m.renovation && isCapFull;

      const locTagHtml = m.location
        ? `<span style="display:inline-block; font-size:10px; font-weight:bold; padding:1px 6px; border-radius:4px; margin-top:2px; margin-left:4px; background:${m.location.badgeBg}; color:${m.location.badgeFg}; border:1px solid ${m.location.badgeBorder};">${m.location.shortTag}</span>`
        : '';
      const renoFeeTxt = (m.renovation && m.renovation.contractBase) ? `基本報酬 ${Number(m.renovation.contractBase).toFixed(0)}万＋出来高` : 'スポット請負報酬';
      const renoBoxHtml = m.renovation
        ? `<div style="margin-bottom:8px; padding:6px 9px; border-radius:6px; background:rgba(120,53,15,0.28); border:1px solid rgba(245,158,11,0.45); font-size:10.5px; color:#fef3c7;"><strong>🔨 ${m.renovation.title}</strong>（固定${m.renovation.lockedCount}・解体可${m.renovation.removableCount}）<br><span style="color:#fde68a;">${m.renovation.summary}</span><div style="margin-top:3px; color:#86efac; font-weight:700;">💰 ${renoFeeTxt}（管理枠不要・一括受取）</div></div>`
        : '';
      const locNoteHtml = m.location
        ? `<div style="margin-bottom:8px; padding:5px 8px; border-radius:6px; background:rgba(15,23,42,0.55); border:1px solid ${m.location.badgeBorder || 'rgba(56,189,248,0.4)'}; font-size:10px; color:#cbd5e1;"><strong style="color:${m.location.badgeFg || '#7dd3fc'};">${m.location.name}</strong>：${m.location.desc}</div>`
        : '';

      const reqPills = (m.requests || []).map(r => `
        <span style="font-size:10px; background:rgba(59,130,246,0.15); border:1px solid rgba(59,130,246,0.3); color:#93c5fd; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:3px;">
          <i class="ph-bold ${r.icon}"></i>${r.text}
        </span>
      `).join('');

      const optPills = (m.optionalRequests || []).map(o => `
        <span style="font-size:10px; background:rgba(245,158,11,0.15); border:1px solid rgba(245,158,11,0.3); color:#fcd34d; padding:2px 6px; border-radius:4px; display:inline-flex; align-items:center; gap:3px;">
          <i class="ph-bold ${o.icon}"></i>${getOptionalReqText(o)}
        </span>
      `).join('');

      const boostBadgeTxt = (m.rentBoostMult && m.rentBoostMult > 1.01)
        ? (m.renovation ? '<div style="font-size:9.5px; color:#fde047; font-weight:700;">📣報酬+18%</div>' : '<div style="font-size:9.5px; color:#fde047; font-weight:700;">📣家賃+18%</div>')
        : '';
      const spotRightBadge = m.renovation
        ? `<div style="font-size:9.5px; color:#fbbf24; font-weight:800;">🔨スポット(${Number(m.renovation.contractBase || 60).toFixed(0)}万〜)</div>`
        : '';

      let actionBtnHtml = '';
      if (missingPiece) {
        const unlockInfo = missingPiece.unlockCost ? ` (開発${missingPiece.unlockCost}万)` : '';
        actionBtnHtml = `
          <button class="btn btn-slate btn-select-mission" data-idx="${idx}" aria-disabled="true" style="width:100%; padding:10px; font-size:12px; font-weight:bold; gap:6px; justify-content:center; opacity:0.68; border:1px dashed rgba(248,113,113,0.55); color:#fecaca;">
            <i class="ph-bold ph-lock"></i> R&D未開発: ${missingPiece.name}${unlockInfo} が必要
          </button>
        `;
      } else if (isCapBlocked) {
        actionBtnHtml = `
          <button class="btn btn-slate btn-select-mission" data-idx="${idx}" aria-disabled="true" style="width:100%; padding:10px; font-size:12px; font-weight:bold; gap:6px; justify-content:center; opacity:0.68; border:1px dashed rgba(248,113,113,0.45); color:#fca5a5;">
            <i class="ph-bold ph-warning"></i> 管理上限(${activePropsCount}/${maxPropsCap})のため新築不可
          </button>
        `;
      } else if (m.renovation) {
        actionBtnHtml = `
          <button class="btn btn-amber btn-select-mission" data-idx="${idx}" style="width:100%; padding:10px; font-size:13px; font-weight:bold; gap:6px; justify-content:center;">
            <i class="ph-bold ph-hammer"></i> このリフォームを受注する（管理枠不要）
          </button>
        `;
      } else {
        actionBtnHtml = `
          <button class="btn btn-amber btn-select-mission" data-idx="${idx}" style="width:100%; padding:10px; font-size:13px; font-weight:bold; gap:6px; justify-content:center;">
            <i class="ph-bold ph-pencil-simple-line"></i> この案件を受注する
          </button>
        `;
      }

      html += `
        <div class="mission-card">
          <!-- Header -->
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4px; gap:8px;">
            <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
              <canvas class="mission-select-char-canvas" data-mission-idx="${idx}" width="68" height="52" title="タップでひとこと"></canvas>
              <div style="min-width:0;">
                <div style="font-size:14px; font-weight:bold; color:var(--c-text);">${m.client.name} 様</div>
                <span style="display:inline-block; font-size:10px; font-weight:bold; padding:1px 6px; border-radius:4px; margin-top:2px; ${badgeBg}">
                  ${cleanTypeBadge}
                </span>${locTagHtml}
              </div>
            </div>
            <div style="text-align:right; flex-shrink:0;">
              <div style="font-size:10px; color:var(--c-text2);">目標活用</div>
              <div class="font-num" style="font-size:16px; font-weight:900; color:var(--c-amber-lt);">${m.targetCoveragePct || 80}<span style="font-size:10px; color:var(--c-text2); font-weight:normal;">%</span></div>
              ${spotRightBadge}
              ${(typeof isGardenCoverageAllowed === 'function' && isGardenCoverageAllowed(m)) ? '<div style="font-size:9.5px; color:#86efac; font-weight:700;">🌿庭もOK</div>' : ''}
              ${boostBadgeTxt}
            </div>
          </div>

          <!-- Quote (Speech Bubble) -->
          <div class="client-speech-bubble mission-card-quote${isSpecial ? ' client-speech-bubble--special' : ''}" data-mission-quote="${idx}">${m.client.quote}</div>

          <!-- Lot Specs Banner -->
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:11px; margin-bottom:8px; background:rgba(30,41,59,0.5); padding:8px 12px; border-radius:6px; border:1px solid rgba(255,255,255,0.05);">
            <div><span style="color:var(--c-text2);">敷地タイプ:</span> <strong style="color:var(--c-text);">${m.lotName} (${m.baseLotCells || (Array.isArray(m.obstacles) ? calcBaseLotAreaFromObstacles(m.obstacles) : calcBaseLotAreaFromLotKey(m.lotType)) || 16}ﾏｽ)</strong></div>
            <div><span style="color:var(--c-text2);">玄関:</span> <strong style="color:#fde047;">${facingText}玄関${entSizeText}</strong></div>
          </div>
          ${locNoteHtml}
          ${renoBoxHtml}

          <!-- Requirements -->
          <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:${m.customCombo ? '6' : '12'}px;">
            ${reqPills}
            ${optPills}
          </div>
          ${m.customCombo ? `<div style="margin-bottom:12px;">${formatCustomComboHtml(m.customCombo)}</div>` : ''}

          <!-- Action Button -->
          ${actionBtnHtml}
        </div>
      `;
    });

    container.innerHTML = html;
    if (window.DXCompetition && window.DXCompetition.renderMissionSelectBanner) {
      window.DXCompetition.renderMissionSelectBanner(container);
    }
    if (window.PixelRenderer && typeof window.PixelRenderer.renderClientPortraitCanvas === 'function') {
      container.querySelectorAll('.mission-select-char-canvas').forEach(cv => {
        const mIdx = parseInt(cv.dataset.missionIdx, 10);
        if (!Number.isNaN(mIdx) && pool[mIdx]) {
          window.PixelRenderer.renderClientPortraitCanvas(cv, pool[mIdx], { mode: 'portrait', tick: mIdx });
        }
      });
      if (document.getElementById('screen-mission-select')?.classList.contains('active') &&
          typeof window.PixelRenderer.startMissionSelectIdle === 'function') {
        window.PixelRenderer.startMissionSelectIdle(pool);
      }
    }
  }

  function openMissionSelect() {
    initAudio();
    if (!GameState.availableMissions || GameState.availableMissions.length === 0) {
      GameState.availableMissions = generateMissionPool(GameState.level);
      saveGame();
    }
    GameState.availableMissions.forEach(m => attachRequestFunctions(m));
    renderMissionSelectUI();
    showScreen('missionSelect');
  }

  function selectMission(idx) {
    initAudio();
    if (!GameState.availableMissions || !GameState.availableMissions[idx]) return;
    const picked = GameState.availableMissions[idx];
    if (picked.requiredPieceId && typeof isPieceUnlocked === 'function' && !isPieceUnlocked(picked.requiredPieceId)) {
      const pInfo = (typeof PIECE_MAP !== 'undefined' && PIECE_MAP[picked.requiredPieceId]) ? PIECE_MAP[picked.requiredPieceId] : { name: picked.requiredPieceId };
      playSound('error');
      showFloatingText(`🔒 「オフィス＞技術開発」で${pInfo.name}を開放すると受注できます`, '#fca5a5');
      return;
    }
    if (!ensureCanStartBuild(picked)) return;
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearMissionTempDeck === 'function') {
      DXDeck.clearMissionTempDeck();
    }
    GameState.currentMission = picked;
    STAGE = GameState.currentMission;
    attachRequestFunctions(STAGE);
    GameState.attempts = getMaxAttempts();
    saveGame();
    setupMissionScreen();
    showScreen('mission');
  }

  document.getElementById('mission-pool-cards')?.addEventListener('click', (e) => {
    const charCv = e.target.closest('.mission-select-char-canvas');
    if (charCv) {
      const idx = parseInt(charCv.dataset.missionIdx, 10);
      const card = charCv.closest('.mission-card');
      const quoteEl = card?.querySelector(`[data-mission-quote="${idx}"]`);
      const pool = GameState.availableMissions || [];
      if (!Number.isNaN(idx) && pool[idx] && quoteEl) {
        triggerClientTapTalk(charCv, pool[idx], quoteEl);
      }
      return;
    }
    const btn = e.target.closest('.btn-select-mission');
    if (btn) {
      const idx = parseInt(btn.dataset.idx, 10);
      selectMission(idx);
    }
  });

  document.getElementById('btn-back-to-home')?.addEventListener('click', () => {
    initAudio();
    updateHomeUI();
    showScreen('home');
  });

  document.getElementById('btn-back-to-select')?.addEventListener('click', () => {
    initAudio();
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearMissionTempDeck === 'function') {
      DXDeck.clearMissionTempDeck();
    }
    if (STAGE && STAGE.competition) {
      GameState.currentMission = null;
      STAGE = null;
      saveGame();
      updateHomeUI();
      showScreen('home');
      if (window.DXCompetition) window.DXCompetition.openModal('current');
      return;
    }
    if (STAGE && STAGE.isTutorial && isTutorialPhaseActive()) {
      updateHomeUI();
      showScreen('home');
      return;
    }
    renderMissionSelectUI();
    showScreen('missionSelect');
  });

  function openHomeMissionFlow() {
    initAudio();
    if (GameState.tutorialPhase === 'home_advance_month') return;
    if (GameState.activeBuild && GameState.activeBuild.stage && GameState.activeBuild.stage.competition) {
      if (restoreActiveBuild()) return;
    }
    if (GameState.currentMission && GameState.currentMission.competition && !(GameState.activeBuild && GameState.activeBuild.stage)) {
      STAGE = GameState.currentMission;
      attachRequestFunctions(STAGE);
      setupMissionScreen();
      showScreen('mission');
      return;
    }
    const pendingMission = GameState.currentMission || (GameState.activeBuild && GameState.activeBuild.stage) || null;
    const hasSelectableReno = !pendingMission && Array.isArray(GameState.availableMissions) && GameState.availableMissions.some(m =>
      m && m.renovation && (!m.requiredPieceId || (typeof isPieceUnlocked === 'function' && isPieceUnlocked(m.requiredPieceId)))
    );
    if (hasSelectableReno) {
      if (!ensureCanStartBuild({ renovation: true })) return;
    } else {
      if (!ensureCanStartBuild(pendingMission)) return;
    }
    if (GameState.activeBuild && GameState.activeBuild.stage) {
      if (restoreActiveBuild()) return;
    }
    if (GameState.tutorialPhase === 'start_home' && !GameState.currentMission) {
      openTutorialIntroModal('first');
      return;
    }
    if (GameState.currentMission) {
      STAGE = GameState.currentMission;
      attachRequestFunctions(STAGE);
      setupMissionScreen();
      showScreen('mission');
    } else {
      openMissionSelect();
    }
  }
  window.openHomeMissionFlow = openHomeMissionFlow;

  document.getElementById('btn-go-mission')?.addEventListener('click', openHomeMissionFlow);

  let monthEndCallback = null;

  function showMonthEndModal({
    type = 'deliver',
    month = 1,
    startMonth = null,
    endMonth = null,
    monthsElapsed = 1,
    customSubtitle = null,
    income = 0,
    maintCost = 0,
    officeCost = 0,
    propertyTax = 0,
    salaries = 0,
    loanPayment = 0,
    remainingDebt = 0,
    overdraftAmount = 0,
    bailout = null,
    isBankrupt = false,
    bankruptReason = '',
    netIncome = 0,
    reward = 0,
    evicted = [],
    reEntered = [],
    onConfirm = null
  }) {
    const modal = document.getElementById('month-end-modal');
    if (!modal) return;
    
    monthEndCallback = () => {
      if (typeof onConfirm === 'function') onConfirm();
      if (isBankrupt) {
        showGameOverModal(bankruptReason);
      }
    };
    
    const titleEl = document.getElementById('mem-title');
    const badgeEl = document.getElementById('mem-badge');
    const subtitleEl = document.getElementById('mem-subtitle');
    const incomeEl = document.getElementById('mem-income');
    const propCountEl = document.getElementById('mem-prop-count');
    const troubleBox = document.getElementById('mem-trouble-box');
    const troubleText = document.getElementById('mem-trouble-text');
    const rewardBox = document.getElementById('mem-reward-breakdown');
    const rewardEl = document.getElementById('mem-reward');
    const salaryBox = document.getElementById('mem-salary-breakdown');
    const rawIncomeEl = document.getElementById('mem-raw-income');
    const salariesEl = document.getElementById('mem-salaries');
    const loanBox = document.getElementById('mem-loan-breakdown');
    const loanPayEl = document.getElementById('mem-loan-pay');
    const debtRemEl = document.getElementById('mem-debt-rem');
    const overdraftBox = document.getElementById('mem-overdraft-box');
    const overdraftText = document.getElementById('mem-overdraft-text');
    const btnConfirm = document.getElementById('btn-mem-confirm');

    if (titleEl) {
      if (monthsElapsed > 1 && startMonth && endMonth) {
        titleEl.textContent = `${formatYearMonth(startMonth)}〜${formatYearMonth(endMonth)}（計${monthsElapsed}ヶ月分）決算報告`;
      } else {
        titleEl.textContent = `${formatYearMonth(month)} 決算報告`;
      }
    }
    
    if (type === 'deliver') {
      badgeEl.textContent = '物件引き渡し';
      badgeEl.className = 'badge badge-emerald';
      subtitleEl.textContent = '物件を引き渡しました。';
    } else if (type === 'deliver_reno') {
      badgeEl.textContent = 'リフォーム納品';
      badgeEl.className = 'badge badge-amber';
      subtitleEl.textContent = 'リフォームを引き渡し、請負報酬を受け取りました。';
    } else if (type === 'skip') {
      if (monthsElapsed > 1) {
        badgeEl.textContent = '一括月送り';
        badgeEl.className = 'badge badge-slate';
        subtitleEl.textContent = customSubtitle || `${monthsElapsed}ヶ月経過`;
      } else {
        badgeEl.textContent = '月送り';
        badgeEl.className = 'badge badge-slate';
        subtitleEl.textContent = customSubtitle || '1ヶ月経過';
      }
    } else if (type === 'giveup') {
      badgeEl.textContent = '案件破棄';
      badgeEl.className = 'badge badge-rose';
      subtitleEl.textContent = '依頼を破棄しました。';
    } else if (type === 'competition') {
      badgeEl.textContent = 'コンペ終了';
      badgeEl.className = 'badge badge-amber';
      subtitleEl.textContent = '設計コンペの審査を終えました。';
    } else if (type === 'comp_giveup') {
      badgeEl.textContent = 'コンペ棄権';
      badgeEl.className = 'badge badge-rose';
      subtitleEl.textContent = 'コンペを棄権しました。';
    }

    const rewardLabelEl = rewardBox?.querySelector('span');
    if (rewardLabelEl) {
      rewardLabelEl.textContent = type === 'deliver_reno' ? 'リフォーム請負報酬:' : '完工・設計報酬:';
    }
    if (reward > 0 || type === 'deliver_reno') {
      if (rewardBox) rewardBox.style.display = 'flex';
      if (rewardEl) rewardEl.textContent = `+${reward.toFixed(1)}万`;
    } else {
      if (rewardBox) rewardBox.style.display = 'none';
    }

    const grandTotal = netIncome + reward;
    if (salaries > 0 || maintCost > 0 || officeCost > 0 || propertyTax > 0 || income > 0 || loanPayment > 0) {
      if (salaryBox) {
        salaryBox.style.display = 'flex';
        salaryBox.style.flexWrap = 'wrap';
        salaryBox.style.gap = '4px 10px';
        const expParts = [];
        if (maintCost > 0) expParts.push(`維持費: <strong style="color:var(--c-rose);">-${maintCost.toFixed(1)}万</strong>`);
        if (officeCost > 0) expParts.push(`事務所費: <strong style="color:var(--c-rose);">-${officeCost.toFixed(1)}万</strong>`);
        if (salaries > 0) expParts.push(`人件・求人: <strong id="mem-salaries" style="color:var(--c-rose);">-${salaries.toFixed(1)}万</strong>`);
        if (propertyTax > 0) expParts.push(`固定資産税: <strong style="color:#fbbf24;">-${propertyTax.toFixed(1)}万</strong>`);
        if (expParts.length === 0) expParts.push(`経費: <strong id="mem-salaries" style="color:var(--c-rose);">-0.0万</strong>`);
        salaryBox.innerHTML = `
          <span>家賃: <strong id="mem-raw-income" style="color:var(--c-emerald);">+${income.toFixed(1)}万</strong></span>
          <span>${expParts.join(' / ')}</span>
        `;
      }
    } else {
      if (salaryBox) salaryBox.style.display = 'none';
    }

    const curEmergDebt = (GameState.company && GameState.company.emergencyDebt) || 0;
    if (loanBox) {
      if (loanPayment > 0 || remainingDebt > 0) {
        loanBox.style.display = 'flex';
        if (loanPayEl) loanPayEl.textContent = `-${loanPayment.toFixed(1)}万`;
        if (debtRemEl) {
          debtRemEl.textContent = curEmergDebt > 0
            ? `${remainingDebt.toFixed(1)}万 (うち街金${curEmergDebt.toFixed(1)}万)`
            : `${remainingDebt.toFixed(1)}万`;
        }
      } else {
        loanBox.style.display = 'none';
      }
    }

    if (incomeEl) {
      incomeEl.textContent = `${grandTotal >= 0 ? '+' : ''}${grandTotal.toFixed(1)}`;
      incomeEl.style.color = grandTotal >= 0 ? 'var(--c-emerald)' : 'var(--c-rose)';
    }

    if (propCountEl) {
      const activeCount = (GameState.properties || []).filter(p => !p.isSold && (p.vacantMonths || 0) <= 0 && (p.vacancyTurns || 0) <= 0).length;
      propCountEl.textContent = `稼働: ${activeCount}棟`;
    }

    if (overdraftBox && overdraftText) {
      if (isBankrupt) {
        overdraftBox.style.display = 'block';
        overdraftBox.style.background = 'rgba(244,63,94,0.18)';
        overdraftBox.style.borderColor = '#f43f5e';
        overdraftText.innerHTML = `<strong style="color:#fda4af;">🚨 経営破綻（不渡り）発生</strong><br>${bankruptReason}`;
      } else if (bailout && overdraftAmount <= 0) {
        overdraftBox.style.display = 'block';
        overdraftBox.style.background = 'rgba(16,185,129,0.14)';
        overdraftBox.style.borderColor = 'rgba(16,185,129,0.45)';
        overdraftText.innerHTML = `<strong style="color:#6ee7b7;">🏛️ 商工会 事業継続応援金（+${bailout.amount.toFixed(1)}万）を受給</strong><br>資金ショートを緊急支援で回避しました（詳細は次画面へ）。`;
      } else if (overdraftAmount > 0) {
        overdraftBox.style.display = 'block';
        overdraftBox.style.background = 'rgba(245,158,11,0.15)';
        overdraftBox.style.borderColor = 'rgba(245,158,11,0.4)';
        const debtDetail = curEmergDebt > 0
          ? `${remainingDebt.toFixed(1)}万円［うち街金${curEmergDebt.toFixed(1)}万］`
          : `${remainingDebt.toFixed(1)}万円`;
        overdraftText.textContent = `運転資金が不足したため、融資枠から ${overdraftAmount.toFixed(1)}万円 の自動つなぎ融資が実行されました（現在残債: ${debtDetail}）。`;
      } else {
        overdraftBox.style.display = 'none';
      }
    }

    if (btnConfirm) {
      if (isBankrupt) {
        btnConfirm.innerHTML = `<i class="ph-bold ph-warning-octagon" style="margin-right:6px;"></i>倒産報告を確認する`;
        btnConfirm.style.background = '#e11d48';
      } else if (monthsElapsed > 1) {
        btnConfirm.innerHTML = `<i class="ph-bold ph-check" style="margin-right:6px;"></i>確認して戻る`;
        btnConfirm.style.background = '';
      } else {
        btnConfirm.innerHTML = `<i class="ph-bold ph-arrow-right" style="margin-right:6px;"></i>次月へ進む`;
        btnConfirm.style.background = '';
      }
    }

    if (troubleBox && troubleText) {
      const troubleTitle = document.getElementById('mem-trouble-title');
      const hasEvicted = evicted && evicted.length > 0;
      const hasReEntered = reEntered && reEntered.length > 0;

      if (hasEvicted || hasReEntered) {
        troubleBox.style.display = 'block';

        let messages = [];
        if (hasReEntered) {
          const reTxt = reEntered.map(r => `物件No.${r.num}（家賃${r.rent.toFixed(1)}万）`).join('、');
          messages.push(`🎉 <strong style="color:var(--c-emerald);">新入居決定！</strong> ${reTxt} に新しい入居者が決まりました！`);
        }
        if (hasEvicted) {
          messages.push(`⚠️ <strong style="color:var(--c-rose);">退去発生</strong> 物件No.${evicted.join(', ')} の入居者が退去しました。再入居が決まるまで家賃収入が停止します。`);
        }
        troubleText.innerHTML = messages.join('<br>');

        if (hasEvicted && hasReEntered) {
          // 両方発生
          troubleBox.style.background = 'rgba(120, 53, 15, 0.45)';
          troubleBox.style.borderColor = '#f59e0b';
          if (troubleTitle) {
            troubleTitle.style.color = '#fcd34d';
            troubleTitle.innerHTML = `<i class="ph-bold ph-arrows-left-right"></i> 入居・退去の変動報告`;
          }
          troubleText.style.color = '#fef3c7';
          playSound('combo');
        } else if (hasReEntered) {
          // 新入居決定（嬉しいニュース！）
          troubleBox.style.background = 'rgba(6, 78, 59, 0.6)';
          troubleBox.style.borderColor = '#10b981';
          if (troubleTitle) {
            troubleTitle.style.color = '#6ee7b7';
            troubleTitle.innerHTML = `<i class="ph-bold ph-sparkle"></i> 嬉しいお知らせ（新入居決定！）`;
          }
          troubleText.style.color = '#d1fae5';
          playSound('combo');
        } else {
          // 退去発生（トラブル・警告）
          troubleBox.style.background = '#450a0a';
          troubleBox.style.borderColor = '#f87171';
          if (troubleTitle) {
            troubleTitle.style.color = '#fca5a5';
            troubleTitle.innerHTML = `<i class="ph-bold ph-warning"></i> 空室トラブル発生！`;
          }
          troubleText.style.color = '#fecaca';
          playSound('error');
        }
      } else {
        troubleBox.style.display = 'none';
        if (isBankrupt || overdraftAmount > 0) playSound('error');
        else playSound('clear');
      }
    }

    // 年末（第12, 24, 36...ヶ月目の終了時）に雇用スタッフがおり破産していない場合、契約更改（昇給交渉）を実施
    const finishedMonth = endMonth || month || (GameState.month - 1);
    const isYearEnd = !isBankrupt && (finishedMonth > 0) && (finishedMonth % 12 === 0);
    const hasHiredStaff = (GameState?.company?.hiredStaff?.length || 0) > 0;
    window.pendingSalaryNegMonth = (isYearEnd && hasHiredStaff) ? finishedMonth : null;

    modal.style.display = 'flex';
  }

  let salaryNegSession = null;

  function openSalaryNegotiationModal(finishedMonth, onDone) {
    const modal = document.getElementById('salary-negotiation-modal');
    const listEl = document.getElementById('sal-neg-list');
    const subEl = document.getElementById('sal-neg-subtitle');
    const doneBtn = document.getElementById('btn-sal-neg-done');
    const staffList = GameState?.company?.hiredStaff || [];
    if (!modal || !listEl || staffList.length === 0) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    const yearNum = Math.max(1, Math.round(finishedMonth / 12));
    if (subEl) {
      subEl.textContent = `${yearNum}年目 終了 — 在籍スタッフ${staffList.length}名が来期の契約更改を希望しています。`;
    }

    salaryNegSession = {
      onDone: onDone,
      items: staffList.map(s => {
        const curSal = Number(s.salary) || 1.0;
        const inc = Math.max(0.3, Math.round((curSal * 0.15) * 10) / 10);
        const reqSal = Math.round((curSal + inc) * 10) / 10;
        const quitProb = (s.rejectedCount || 0) >= 1 ? 80 : 40;
        return {
          staffId: s.id,
          name: s.name,
          avatar: s.avatar || '🧑‍💼',
          role: s.role || '',
          curSalary: curSal,
          reqSalary: reqSal,
          incAmount: inc,
          quitProb: quitProb,
          decided: false,
          resultHtml: ''
        };
      })
    };

    renderSalaryNegotiationList();
    modal.style.display = 'flex';
  }

  function renderSalaryNegotiationList() {
    const listEl = document.getElementById('sal-neg-list');
    const doneBtn = document.getElementById('btn-sal-neg-done');
    if (!listEl || !salaryNegSession) return;

    let html = '';
    let allDecided = true;

    for (const item of salaryNegSession.items) {
      if (!item.decided) allDecided = false;
      const staffObj = (GameState?.company?.hiredStaff || []).find(s => s.id === item.staffId);
      const skillsSummary = (staffObj && Array.isArray(staffObj.skills))
        ? staffObj.skills.map(sk => {
            const def = STAFF_SKILL_DEFS[sk.id];
            return `<span style="display:inline-block; font-size:9.5px; background:rgba(255,255,255,0.08); color:#fde68a; padding:1px 5px; border-radius:4px; margin-right:4px;">${def ? def.name : sk.id} Lv${sk.level}</span>`;
          }).join('')
        : '';

      html += `
        <div style="padding:10px; background:rgba(15,23,42,0.65); border:1px solid rgba(255,255,255,0.12); border-radius:8px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:22px;">${item.avatar}</span>
              <div>
                <div style="font-size:13px; font-weight:bold; color:var(--c-text);">${item.name}</div>
                <div style="font-size:10px; color:var(--c-text2);">${item.role}</div>
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:10px; color:var(--c-text2);">希望月額給与</div>
              <div style="font-size:12.5px; font-weight:bold; color:var(--c-amber-lt);">
                ${item.curSalary.toFixed(1)}万 ➔ <span style="color:#fde047;">${item.reqSalary.toFixed(1)}万</span> <span style="font-size:10px; color:#fca5a5;">(+${item.incAmount.toFixed(1)})</span>
              </div>
            </div>
          </div>
          ${skillsSummary ? `<div style="margin-top:5px;">${skillsSummary}</div>` : ''}
          ${item.decided ? `
            <div style="margin-top:8px; padding:6px 8px; border-radius:6px; background:rgba(15,23,42,0.85); border:1px solid rgba(255,255,255,0.1); font-size:11px; line-height:1.4;">
              ${item.resultHtml}
            </div>
          ` : `
            <div style="display:flex; gap:8px; margin-top:8px;">
              <button class="btn btn-primary" onclick="handleSalaryDecision('${item.staffId}', true)" style="flex:1; padding:7px 8px; font-size:11.5px; font-weight:bold; justify-content:center; gap:4px;">
                <i class="ph-bold ph-sparkle"></i> 昇給承認 (+${item.incAmount.toFixed(1)}万)
              </button>
              <button class="btn btn-slate" onclick="handleSalaryDecision('${item.staffId}', false)" style="flex:1; padding:7px 8px; font-size:11px; justify-content:center; border:1px solid rgba(244,63,94,0.35); color:#fda4af;">
                据え置き (退職率${item.quitProb}%)
              </button>
            </div>
          `}
        </div>
      `;
    }

    listEl.innerHTML = html;
    if (doneBtn) {
      doneBtn.disabled = !allDecided;
      doneBtn.style.opacity = allDecided ? '1' : '0.45';
      doneBtn.style.cursor = allDecided ? 'pointer' : 'not-allowed';
    }
  }

  function handleSalaryDecision(staffId, approved) {
    initAudio();
    if (!salaryNegSession) return;
    const item = salaryNegSession.items.find(x => x.staffId === staffId);
    if (!item || item.decided) return;

    const staffList = GameState?.company?.hiredStaff || [];
    const staff = staffList.find(s => s.id === staffId);
    if (!staff) {
      item.decided = true;
      item.resultHtml = `<span style="color:var(--c-text2);">契約終了</span>`;
      renderSalaryNegotiationList();
      return;
    }

    item.decided = true;

    if (approved) {
      staff.salary = item.reqSalary;
      staff.rejectedCount = 0;
      let msg = `<div style="color:var(--c-emerald); font-weight:bold;">✅ 昇給を承認しました！（新給与: ${staff.salary.toFixed(1)}万/月）</div>`;

      // スキル成長イベント抽選（既存スキル強化: 10% / 新スキル獲得: 5%）
      if (!Array.isArray(staff.skills)) staff.skills = [];
      const upgradableSkills = staff.skills.filter(sk => (sk.level || 1) < 3);
      const ownedIds = new Set(staff.skills.map(sk => sk.id));
      const unownedIds = Object.keys(STAFF_SKILL_DEFS).filter(k => !ownedIds.has(k));

      const roll = Math.random();
      let bonusTriggered = false;

      if (roll < 0.05 && staff.skills.length < 3 && unownedIds.length > 0) {
        // 5%: 新スキル獲得！
        const newSkillId = unownedIds[Math.floor(Math.random() * unownedIds.length)];
        staff.skills.push({ id: newSkillId, level: 1 });
        if (window.DXStaff && window.DXStaff.syncStaffRankAndRole) window.DXStaff.syncStaffRankAndRole(staff);
        const def = STAFF_SKILL_DEFS[newSkillId];
        msg += `<div style="margin-top:4px; padding:4px 6px; background:rgba(245,158,11,0.22); border:1px solid #f59e0b; border-radius:4px; color:#fef08a; font-weight:bold;">🌟 【新能力開眼！】「${def ? def.name : newSkillId} Lv1」を新たに習得しました！</div>`;
        bonusTriggered = true;
      } else if (roll < 0.15 && upgradableSkills.length > 0) {
        // 10%: 既存スキル成長！
        const targetSk = upgradableSkills[Math.floor(Math.random() * upgradableSkills.length)];
        const oldLv = targetSk.level || 1;
        targetSk.level = oldLv + 1;
        if (window.DXStaff && window.DXStaff.syncStaffRankAndRole) window.DXStaff.syncStaffRankAndRole(staff);
        const def = STAFF_SKILL_DEFS[targetSk.id];
        msg += `<div style="margin-top:4px; padding:4px 6px; background:rgba(16,185,129,0.22); border:1px solid #10b981; border-radius:4px; color:#a7f3d0; font-weight:bold;">🎉 【スキル成長！】「${def ? def.name : targetSk.id}」が Lv${oldLv} ➔ Lv${targetSk.level} にパワーアップ！</div>`;
        bonusTriggered = true;
      }

      playSound(bonusTriggered ? 'combo' : 'clear');
      item.resultHtml = msg;
    } else {
      // 据え置き（拒否）: 40%（連続拒否で80%）の確率で退職
      const quitRoll = Math.random() * 100;
      if (quitRoll < item.quitProb) {
        GameState.company.hiredStaff = GameState.company.hiredStaff.filter(s => s.id !== staffId);
        playSound('error');
        item.resultHtml = `<div style="color:var(--c-rose); font-weight:bold;">💔 「他社から良い条件を頂いたので…」<br>${item.name}は退職しました。</div>`;
      } else {
        staff.rejectedCount = (staff.rejectedCount || 0) + 1;
        playSound('tap');
        item.resultHtml = `<div style="color:#fcd34d; font-weight:bold;">😅 不満そうですが、現在の給与（${staff.salary.toFixed(1)}万/月）で残留してくれました。（次回拒否時の退職率80%）</div>`;
      }
    }

    saveGame();
    updateHomeUI();
    renderSalaryNegotiationList();
  }

  window.handleSalaryDecision = handleSalaryDecision;

  document.getElementById('btn-sal-neg-done')?.addEventListener('click', () => {
    initAudio();
    const modal = document.getElementById('salary-negotiation-modal');
    if (modal) modal.style.display = 'none';
    const cb = salaryNegSession ? salaryNegSession.onDone : null;
    salaryNegSession = null;
    saveGame();
    updateHomeUI();
    if (typeof cb === 'function') cb();
  });

  document.getElementById('btn-mem-confirm')?.addEventListener('click', () => {
    initAudio();
    const modal = document.getElementById('month-end-modal');
    if (modal) modal.style.display = 'none';
    const pendingMonth = window.pendingSalaryNegMonth;
    window.pendingSalaryNegMonth = null;
    const cb = monthEndCallback;
    monthEndCallback = null;
    const salFn = (pendingMonth && (GameState?.company?.hiredStaff?.length || 0) > 0)
      ? openSalaryNegotiationModal
      : null;
    if (window.DXEvents && typeof window.DXEvents.drainPostMonthModals === 'function') {
      window.DXEvents.drainPostMonthModals({
        salaryNegMonth: salFn ? pendingMonth : null,
        openSalaryNeg: salFn,
        onAllDone: cb
      });
    } else if (salFn) {
      salFn(pendingMonth, () => { if (typeof cb === 'function') cb(); });
    } else if (typeof cb === 'function') {
      cb();
    }
  });

  function openSkipModal() {
    const modal = document.getElementById('confirm-skip-modal');
    if (!modal) return;

    const currentMonth = GameState.month || 1;
    const monthInYear = ((currentMonth - 1) % 12) + 1;
    const year = Math.floor((currentMonth - 1) / 12) + 1;
    const remainingToDec = 12 - monthInYear;

    const dateEl = document.getElementById('skip-modal-current-date');
    if (dateEl) {
      dateEl.textContent = `現在：${year}年目 ${monthInYear}月`;
    }

    const net = getEstimatedMonthlyNetIncome();
    const netEl = document.getElementById('skip-modal-net-income');
    if (netEl) {
      const sign = net >= 0 ? '+' : '';
      netEl.textContent = `${sign}${net.toFixed(1)}万/月`;
      netEl.style.color = net >= 0 ? 'var(--c-emerald)' : 'var(--c-rose)';
    }

    const container = document.getElementById('skip-options-container');
    if (container) {
      container.innerHTML = '';

      const options = [];

      if (monthInYear === 12) {
        options.push({
          months: 1,
          title: '年越し（翌年1月へ進める）',
          sub: `1年の締めくくりを終え、新年の${year + 1}年目を迎えます。`,
          badge: '年越し',
          btnClass: 'btn-primary',
          btnStyle: 'background:linear-gradient(135deg, #f59e0b, #d97706); color:#0f172a;'
        });
      } else if (monthInYear === 11) {
        options.push({
          months: 1,
          title: '今年の年末（12月）へ進める',
          sub: '年の締めくくりとなる12月へ進みます。',
          badge: '1ヶ月',
          btnClass: 'btn-primary',
          btnStyle: 'background:var(--c-amber); color:#0f172a;'
        });
      } else {
        // 1〜10月
        // 1. 1ヶ月進める
        options.push({
          months: 1,
          title: '1ヶ月進める',
          sub: `次月（${year}年目 ${monthInYear + 1}月）へ進みます。`,
          badge: '1ヶ月',
          btnClass: 'btn-slate',
          btnStyle: 'background:#334155; color:#f8fafc;'
        });

        // 2. 3ヶ月進める (3ヶ月進めて12月未満の場合のみ)
        if (monthInYear + 3 < 12) {
          options.push({
            months: 3,
            title: '3ヶ月進める',
            sub: `${year}年目 ${monthInYear + 3}月 へ進みます。`,
            badge: '3ヶ月',
            btnClass: 'btn-secondary',
            btnStyle: 'background:#1e293b; color:#e2e8f0; border:1px solid #475569;'
          });
        }

        // 3. 6ヶ月進める (6ヶ月進めて12月未満の場合のみ)
        if (monthInYear + 6 < 12) {
          options.push({
            months: 6,
            title: '6ヶ月進める',
            sub: `${year}年目 ${monthInYear + 6}月 へ進みます。`,
            badge: '6ヶ月',
            btnClass: 'btn-secondary',
            btnStyle: 'background:#1e293b; color:#e2e8f0; border:1px solid #475569;'
          });
        }

        // 4. 今年の年末（12月）まで進める (残り2ヶ月以上の場合)
        if (remainingToDec >= 2) {
          options.push({
            months: remainingToDec,
            title: `今年の年末（12月）まで進める`,
            sub: `年の節目となる12月まで一括で進めます（${remainingToDec}ヶ月分）。`,
            badge: `${remainingToDec}ヶ月`,
            btnClass: 'btn-primary',
            btnStyle: 'background:var(--c-amber); color:#0f172a;'
          });
        }
      }

      const isTutAdvance = (GameState.tutorialPhase === 'home_advance_month');
      options.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = `btn ${opt.btnClass}`;
        if (isTutAdvance) {
          if (opt.months === 1) btn.classList.add('tutorial-spotlight');
          else btn.classList.add('tutorial-locked');
        }
        btn.style.cssText = `width:100%; padding:10px 12px; text-align:left; display:flex; justify-content:space-between; align-items:center; cursor:pointer; ${opt.btnStyle || ''}`;
        btn.innerHTML = `
          <div>
            <div style="font-weight:bold; font-size:13px; display:flex; align-items:center; gap:6px;">
              <i class="ph-bold ph-fast-forward"></i> ${opt.title}
            </div>
            <div style="font-size:10px; opacity:0.85; margin-top:2px;">${opt.sub}</div>
          </div>
          <span style="font-size:11px; font-weight:bold; padding:2px 8px; border-radius:10px; background:rgba(0,0,0,0.25); white-space:nowrap; margin-left:8px;">
            ${opt.badge}
          </span>
        `;
        btn.addEventListener('click', () => {
          initAudio();
          modal.style.display = 'none';
          executeMultiMonthSkip(opt.months);
        });
        container.appendChild(btn);
      });
    }

    modal.style.display = 'flex';
  }

  function executeMultiMonthSkip(targetMonths) {
    if (!targetMonths || targetMonths < 1) targetMonths = 1;

    const startMonth = GameState.month;
    let monthsRun = 0;
    let totalIncome = 0;
    let totalMaintCost = 0;
    let totalOfficeCost = 0;
    let totalPropertyTax = 0;
    let totalSalaries = 0;
    let totalLoanPayment = 0;
    let totalLoanPrincipal = 0;
    let totalLoanInterest = 0;
    let totalNetIncome = 0;
    let totalOverdraft = 0;
    let lastBailout = null;
    let lastRemainingDebt = (GameState.company && GameState.company.debt) || 0;
    let lastEvicted = [];
    let lastReEntered = [];
    let isBankrupt = false;
    let bankruptReason = '';
    let stopReason = 'completed';

    for (let i = 0; i < targetMonths; i++) {
      const res = processMonthEnd();
      monthsRun++;
      totalIncome += res.income;
      totalMaintCost += (res.maintCost || 0);
      totalOfficeCost += (res.officeCost || 0);
      totalPropertyTax += (res.propertyTax || 0);
      totalSalaries += res.salaries;
      totalLoanPayment += res.loanPayment;
      totalLoanPrincipal += res.loanPrincipal;
      totalLoanInterest += res.loanInterest;
      totalNetIncome += res.netIncome;
      lastRemainingDebt = res.remainingDebt;
      if (res.overdraftAmount > 0) totalOverdraft += res.overdraftAmount;
      if (res.bailout) lastBailout = res.bailout;

      if (res.isBankrupt) {
        isBankrupt = true;
        bankruptReason = res.bankruptReason;
        stopReason = 'bankrupt';
        break;
      }
      if (res.evicted && res.evicted.length > 0) {
        lastEvicted = res.evicted;
        stopReason = 'eviction';
        break;
      }
      if (res.reEntered && res.reEntered.length > 0) {
        lastReEntered = res.reEntered;
        stopReason = 'reentry';
        break;
      }
      if (res.overdraftAmount > 0) {
        stopReason = 'overdraft';
        break;
      }
      if (res.bailout) { stopReason = 'bailout'; break; }
      if (res.hasAward) { stopReason = 'award'; break; }
      if (res.hasTrainingResult) { stopReason = 'training'; break; }
      if (res.hasChoiceEvent) { stopReason = 'event'; break; }
    }

    totalIncome = Math.round(totalIncome * 10) / 10;
    totalMaintCost = Math.round(totalMaintCost * 10) / 10;
    totalOfficeCost = Math.round(totalOfficeCost * 10) / 10;
    totalPropertyTax = Math.round(totalPropertyTax * 10) / 10;
    totalSalaries = Math.round(totalSalaries * 10) / 10;
    totalLoanPayment = Math.round(totalLoanPayment * 10) / 10;
    totalNetIncome = Math.round(totalNetIncome * 10) / 10;
    totalOverdraft = Math.round(totalOverdraft * 10) / 10;

    const endMonth = GameState.month - 1;

    let customSubtitle = null;
    if (monthsRun > 1) {
      if (stopReason === 'eviction') {
        customSubtitle = `⚠️ 入居者の退去が発生したため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else if (stopReason === 'reentry') {
        customSubtitle = `🎉 空室に新しい入居者が決まったため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else if (stopReason === 'overdraft') {
        customSubtitle = `🚨 運転資金不足が発生したため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else if (stopReason === 'bailout') {
        customSubtitle = `🏛️ 商工会応援金が発動したため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else if (stopReason === 'award') {
        customSubtitle = `🏆 年末間取りアワード開催のため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else if (stopReason === 'training') {
        customSubtitle = `🎓 社員研修が完了したため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else if (stopReason === 'event') {
        customSubtitle = `📰 月次イベントが発生したため、${formatYearMonth(endMonth)}で一時停止しました。`;
      } else {
        customSubtitle = `予定していた期間（${monthsRun}ヶ月分）時間を進めました。`;
      }
    }

    showMonthEndModal({
      type: 'skip',
      month: endMonth,
      startMonth: startMonth,
      endMonth: endMonth,
      monthsElapsed: monthsRun,
      customSubtitle: customSubtitle,
      income: totalIncome,
      maintCost: totalMaintCost,
      officeCost: totalOfficeCost,
      propertyTax: totalPropertyTax,
      salaries: totalSalaries,
      loanPayment: totalLoanPayment,
      loanPrincipal: totalLoanPrincipal,
      loanInterest: totalLoanInterest,
      remainingDebt: lastRemainingDebt,
      overdraftAmount: totalOverdraft,
      bailout: lastBailout,
      isBankrupt: isBankrupt,
      bankruptReason: bankruptReason,
      netIncome: totalNetIncome,
      reward: 0,
      evicted: lastEvicted,
      reEntered: lastReEntered,
      onConfirm: () => {
        if (isTutorialPracticeMode) {
          exitTutorialPracticeMode('練習チュートリアルを完了しました！（本編データはそのままです）');
          return;
        }
        if (GameState.tutorialPhase === 'home_advance_month') {
          GameState.tutorialPhase = 'done';
          window.tutorialDoneMessage = 'チュートリアル完了！ここからは自由に物件を増やして会社を大きくしよう！';
          window.justCompletedTutorial = true;
        }
        GameState.currentMission = null;
        GameState.availableMissions = generateMissionPool(GameState.level);
        saveGame();
        updateHomeUI();
      }
    });
  }

  function closeSkipModal() {
    initAudio();
    const skipModal = document.getElementById('confirm-skip-modal');
    if (skipModal) skipModal.style.display = 'none';
  }

  document.getElementById('btn-skip-month')?.addEventListener('click', () => {
    initAudio();
    openSkipModal();
  });

  document.getElementById('btn-skip-cancel')?.addEventListener('click', closeSkipModal);
  document.getElementById('btn-skip-close')?.addEventListener('click', closeSkipModal);
  document.getElementById('confirm-skip-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'confirm-skip-modal') closeSkipModal();
  });

  document.getElementById('btn-giveup')?.addEventListener('click', () => {
    initAudio();
    if (window._inFreeMode && window.DXFreeMode) {
      window.DXFreeMode.exitToTitle();
      return;
    }
    const isReno = Boolean((window.currentPropertyData && (window.currentPropertyData.isSpotContract || window.currentPropertyData.isRenovation)) || (STAGE && STAGE.renovation));
    const ctx = {
      isRenovation: isReno,
      isSpotContract: isReno,
      contractBase: (STAGE && STAGE.renovation && STAGE.renovation.contractBase) || 0,
      baseLotCells: (STAGE && STAGE.baseLotCells) || 16,
      piecePaidCost: buildPiecePaidCost || 0,
      rerollCost: buildRerollCost || 0,
      wallRemoveCost: buildWallRemoveCost || 0,
      encroachCost: buildEncroachCost || 0,
      demolishCost: buildDemolishCost || 0
    };
    const executeGiveup = (pen) => {
      const baseFunds = (GameState.lastFunds !== undefined) ? GameState.lastFunds : GameState.funds;
      const loss = (pen && typeof pen.totalLoss === 'number') ? pen.totalLoss : 0;
      GameState.funds = Math.round((baseFunds - loss) * 10) / 10;
      window._lastBuiltPlan = null;
      clearActiveBuild();
      const result = processMonthEnd();
      showMonthEndModal({
        type: 'giveup',
        month: GameState.month - 1,
        ...result,
        onConfirm: () => {
          GameState.attempts = getMaxAttempts();
          GameState.currentMission = null;
          clearActiveBuild();
          GameState.availableMissions = generateMissionPool(GameState.level);
          saveGame();
          updateHomeUI();
          showScreen('home');
        }
      });
    };
    if (window.DXDifficulty && typeof window.DXDifficulty.confirmGiveup === 'function') {
      window.DXDifficulty.confirmGiveup(GameState, ctx, executeGiveup);
    } else {
      executeGiveup({ totalLoss: 0 });
    }
  });

  document.getElementById('btn-next-stage')?.addEventListener('click', () => {
    initAudio();
    if (window._inFreeMode && window.DXFreeMode) {
      window.DXFreeMode.handleResultPrimarySave();
      return;
    }
    // トランザクション確定: ここで初めて正式に資金・コンボ・家具図鑑を更新！
    GameState.funds = budget;
    clearActiveBuild();
    if (!GameState.properties) GameState.properties = [];
    const p = window.currentPropertyData || {};
    recordDiscoveredCombos(p.combosList || window._lastBuiltCombos || []);
    const builtFurnIds = Array.isArray(p.discoveredFurniture)
      ? p.discoveredFurniture
      : ((window._lastBuiltPlan && window._lastBuiltPlan.catalogIds) ? window._lastBuiltPlan.catalogIds : []);
    recordDiscoveredFurniture(builtFurnIds);
    if (window.DXTrophy && typeof window.DXTrophy.checkAndUnlock === 'function') {
      window.DXTrophy.checkAndUnlock(GameState);
    }
    window._lastBuiltPlan = null;

    const wasTutorialBuild = !!(STAGE && STAGE.isTutorial && isTutorialPhaseActive());
    const isSpotReno = Boolean(p.isSpotContract || p.isRenovation || (STAGE && STAGE.renovation));

    if (isSpotReno) {
      const spotReward = Math.max(0, Math.round((Number(p.renoReward) || 0) * 10) / 10);
      if (spotReward > 0) {
        GameState.funds = Math.round((GameState.funds + spotReward) * 10) / 10;
      }
      if (window.DXEvents && window.DXEvents.consumeNextBuildDiscount && !wasTutorialBuild && !isTutorialPracticeMode) {
        window.DXEvents.consumeNextBuildDiscount(GameState);
      }
      const result = processMonthEnd();
      showMonthEndModal({
        type: 'deliver_reno',
        month: GameState.month - 1,
        reward: spotReward,
        ...result,
        onConfirm: () => {
          GameState.level++;
          if (!GameState.stats) getLifetimeStats();
          GameState.stats.lifetimeClearedMissions = (GameState.stats.lifetimeClearedMissions || 0) + 1;
          GameState.stats.lifetimeGoodCombos = (GameState.stats.lifetimeGoodCombos || 0) + (p.goodCombos || 0);
          GameState.stats.lifetimeBadCombos = (GameState.stats.lifetimeBadCombos || 0) + (p.badCombos || 0);
          GameState.attempts = getMaxAttempts();
          GameState.currentMission = null;
          clearActiveBuild();
          GameState.availableMissions = generateMissionPool(GameState.level);
          saveGame();
          updateHomeUI();
          showScreen('home');
        }
      });
      return;
    }

    // currentPropertyData がない場合のフォールバック（念のため）
    const rentToSave = p.rent !== undefined ? p.rent : parseFloat(document.getElementById('flyer-rent').textContent);
    // gridの簡易コピーを保存 (type, label, roomId, pieceLibId, encroached, walls)
    const savedGrid = grid.map(row => row.map(cell => {
      if (!cell || cell.type === T.EMPTY || cell.type === T.GARDEN) return null;
      return {
        type: cell.type,
        label: cell.label,
        roomId: cell.roomId,
        pieceLibId: cell.pieceLibId,
        encroached: !!cell.encroached,
        walls: cell.walls ? { ...cell.walls } : undefined
      };
    }));
    
    const propNo = (GameState.properties.length > 0) ? Math.max(...GameState.properties.map(x => x.propertyNo || 0)) + 1 : 1;
    const newPropObj = {
      propertyNo: propNo,
      id: Date.now(),
      level: GameState.level,
      rent: rentToSave,
      normalRent: p.normalRent !== undefined ? p.normalRent : rentToSave,
      targetRent: p.targetRent || (STAGE ? STAGE.targetRent : 5.0),
      usesCoverageModel: p.usesCoverageModel !== undefined ? !!p.usesCoverageModel : true,
      baseLotCells: p.baseLotCells || (STAGE && STAGE.baseLotCells) || 16,
      unusedLotCells: p.unusedLotCells !== undefined ? p.unusedLotCells : 0,
      allowGardenCoverage: p.allowGardenCoverage !== undefined ? !!p.allowGardenCoverage : false,
      countedGardenCells: p.countedGardenCells !== undefined ? p.countedGardenCells : 0,
      targetCoveragePct: p.targetCoveragePct || (STAGE && STAGE.targetCoveragePct) || 80,
      coveragePct: p.coveragePct !== undefined ? p.coveragePct : 0,
      baseRent: p.baseRent || 0,
      baseCost: p.baseCost !== undefined ? p.baseCost : 0,
      piecePaidCost: p.piecePaidCost !== undefined ? p.piecePaidCost : 0,
      mirrorCost: p.mirrorCost || 0,
      cycleExtraCost: p.cycleExtraCost || 0,
      rerollCost: p.rerollCost || 0,
      wallRemoveCost: p.wallRemoveCost || 0,
      encroachCost: p.encroachCost || 0,
      encroachCount: p.encroachCount || 0,
      demolishCost: p.demolishCost || 0,
      demolishCount: p.demolishCount || 0,
      isRenovation: !!p.isRenovation,
      renovationTitle: p.renovationTitle || '',
      preservedBaseCost: p.preservedBaseCost || 0,
      location: p.location || (STAGE && STAGE.location ? { ...STAGE.location } : null),
      lotType: p.lotType || (STAGE && STAGE.lotType ? STAGE.lotType : ''),
      floorCells: p.floorCells,
      marginGardenCells: p.marginGardenCells,
      maxGardenCluster: p.maxGardenCluster || 0,
      occupiedArea: p.occupiedArea,
      totalCost: p.totalCost !== undefined ? p.totalCost : 0,
      discountSaved: p.discountSaved || 0,
      bbox: p.bbox || null,
      closetCells: p.closetCells || 0,
      earnedRent: 0,
      paidMaint: 0,
      isClear: p.isClear || false,
      satisfiedCount: p.satisfiedCount !== undefined ? p.satisfiedCount : 1,
      totalRequests: p.totalRequests || 1,
      optionalSatisfied: p.optionalSatisfied || 0,
      satisfiedOptIds: Array.isArray(p.satisfiedOptIds) ? [...p.satisfiedOptIds] : [],
      amenityPenalty: p.amenityPenalty || 0,
      badCombos: p.badCombos || 0,
      goodCombos: p.goodCombos || 0,
      combosList: p.combosList || [],
      discoveredFurniture: Array.isArray(builtFurnIds) ? [...builtFurnIds] : [],
      createdMonth: p.createdMonth || GameState.month,
      moveInMonth: p.moveInMonth || GameState.month,
      vacantMonths: 0,
      vacancyTurns: 0,
      propertyGrid: savedGrid,
      thumbnail: p.thumbnail || null,
      isOriginalTenant: true,
      hasStorage: !!(p.hasStorage || (p.closetCells && p.closetCells > 0) || (p.combosList && p.combosList.some(c => c.name && c.name.includes('収納')))),
      clientName: p.clientName || (STAGE && STAGE.client ? STAGE.client.name : '入居者'),
      clientTypeBadge: (STAGE && STAGE.client && STAGE.client.typeBadge) ? STAGE.client.typeBadge : '',
      subCatch: p.subCatch || '',
      mainCatch: p.mainCatch || '',
      clientComment: p.clientComment || '',
      lotName: p.lotName || (STAGE && STAGE.lotName ? STAGE.lotName : ''),
      entranceCells: (STAGE && STAGE.entranceCells) ? STAGE.entranceCells : null,
      entranceFacing: p.entranceFacing || (STAGE && STAGE.entranceFacing ? STAGE.entranceFacing : 'bottom'),
      isWideEntrance: p.isWideEntrance !== undefined ? !!p.isWideEntrance : !!(STAGE && STAGE.entranceCells && STAGE.entranceCells.length >= 2),
      customCombo: p.customCombo || null
    };
    GameState.properties.push(newPropObj);

    const deliveryReward = (window.DXEvents && !wasTutorialBuild && !isTutorialPracticeMode && window.DXEvents.calcDeliveryBonus)
      ? window.DXEvents.calcDeliveryBonus(newPropObj, STAGE, GameState) : 0;
    if (deliveryReward > 0) {
      GameState.funds = Math.round((GameState.funds + deliveryReward) * 10) / 10;
    }
    if (window.DXEvents && window.DXEvents.consumeNextBuildDiscount && !wasTutorialBuild && !isTutorialPracticeMode) {
      window.DXEvents.consumeNextBuildDiscount(GameState);
    }
    const result = processMonthEnd();
    showMonthEndModal({
      type: 'deliver',
      month: GameState.month - 1,
      reward: deliveryReward,
      ...result,
      onConfirm: () => {
        GameState.level++;
        if (wasTutorialBuild) {
          GameState.tutorialPhase = 'home_advance_month';
        }
        if (!GameState.stats) getLifetimeStats();
        GameState.stats.lifetimeClearedMissions = (GameState.stats.lifetimeClearedMissions || 0) + 1;
        GameState.stats.lifetimeGoodCombos = (GameState.stats.lifetimeGoodCombos || 0) + (p.goodCombos || 0);
        GameState.stats.lifetimeBadCombos = (GameState.stats.lifetimeBadCombos || 0) + (p.badCombos || 0);
        GameState.attempts = getMaxAttempts();
        GameState.currentMission = null;
        clearActiveBuild();
        GameState.availableMissions = generateMissionPool(GameState.level);
        saveGame();
        updateHomeUI();
        showScreen('home');
      }
    });
  });



  window.addEventListener('resize', () => {
    if (typeof syncAppViewport === 'function') syncAppViewport();
    if (typeof syncPlicyHeaderActions === 'function') syncPlicyHeaderActions();
    if (screens.game.classList.contains('active')) resizeCanvas();
  });

  /* ============================================================
     INIT
  ============================================================ */
  
