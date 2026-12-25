  'use strict';
  function getDefaultRoomLabel(type) {
    if (type === T.LDK) return 'LDK';
    if (type === T.ROOM) return '洋室';
    if (type === T.BATH) return '浴室';
    if (type === T.TOILET) return 'トイレ';
    if (type === T.WASHROOM) return '洗面所';
    if (type === T.CLOSET) return '収納';
    if (type === T.ENTRANCE) return '玄関';
    return '';
  }

  function getShortRoomLabel(type, label, cellCount) {
    const s3 = typeof DXStage3 !== 'undefined' ? DXStage3.getShortLabel({ type, label }) : null;
    if (s3) return s3;
    if (type === T.LDK) return cellCount >= 5 ? 'LDK' : (cellCount >= 2 ? 'DK' : 'K');
    if (type === T.ROOM) {
      if (label && label.includes('和')) return cellCount >= 2 ? '和室' : '和';
      return cellCount >= 2 ? '洋室' : '洋';
    }
    if (type === T.BATH) return cellCount >= 2 ? '浴室' : '浴';
    if (type === T.TOILET) return 'WC';
    if (type === T.WASHROOM) return cellCount >= 2 ? '洗面' : '洗';
    if (type === T.CLOSET) return cellCount >= 2 ? '収納' : '収';
    if (type === T.ENTRANCE) return '玄';
    return label || '';
  }

  function extractRoomsFromProperty(pGrid) {
    const gSize = pGrid.length || 12;
    const visited = Array.from({length: gSize}, () => Array(gSize).fill(false));
    const rooms = [];

    for (let r = 0; r < gSize; r++) {
      for (let c = 0; c < gSize; c++) {
        const cell = pGrid[r][c];
        if (!cell || visited[r][c]) continue;
        if (cell.type === T.EMPTY || cell.type === T.GARDEN || cell.type === T.OBSTACLE || cell.type === T.ENTRANCE) continue;

        const roomType = cell.type;
        const roomLabel = cell.label || getDefaultRoomLabel(roomType);
        const targetRoomId = cell.roomId;
        
        const q = [{r, c}];
        visited[r][c] = true;
        const cells = [];

        while (q.length > 0) {
          const curr = q.shift();
          cells.push(curr);

          const dirs = [{dr:-1,dc:0},{dr:1,dc:0},{dr:0,dc:-1},{dr:0,dc:1}];
          for (const {dr, dc} of dirs) {
            const nr = curr.r + dr, nc = curr.c + dc;
            if (nr >= 0 && nr < gSize && nc >= 0 && nc < gSize && !visited[nr][nc]) {
              const nb = pGrid[nr][nc];
              if (nb && nb.type === roomType) {
                if (targetRoomId !== undefined && nb.roomId !== undefined) {
                  if (nb.roomId === targetRoomId) {
                    visited[nr][nc] = true;
                    q.push({r: nr, c: nc});
                  }
                } else {
                  visited[nr][nc] = true;
                  q.push({r: nr, c: nc});
                }
              }
            }
          }
        }

        rooms.push({
          type: roomType,
          label: roomLabel,
          cells: cells
        });
      }
    }
    return rooms;
  }

  function buildMockStageFromProperty(p) {
    if (!p) return null;
    return {
      id: p.propertyNo || p.level || 0,
      client: { name: p.clientName || '入居者', typeBadge: p.clientTypeBadge || '' },
      entranceCells: p.entranceCells || null,
      entranceFacing: p.entranceFacing || null,
      location: p.location || null,
      lotType: p.lotType || null,
      customCombo: p.customCombo || null,
      renovation: p.isRenovation ? { title: p.renovationTitle || 'リフォーム済' } : null
    };
  }

  function renderPropertyPlanToCanvas(canvas, p, baseSize, isCompact, overrideMode = null) {
    if (!canvas) return;
    if (p && p.propertyGrid) {
      const mockStage = buildMockStageFromProperty(p);
      const mode = overrideMode || currentPlanViewMode || 'furnished';
      renderPlanCanvasByMode(canvas, p.propertyGrid, mockStage, p.combosList || [], mode, baseSize, { isCompact });
      return;
    }
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = baseSize * dpr;
    canvas.height = baseSize * dpr;
    canvas.style.width = `${baseSize}px`;
    canvas.style.height = `${baseSize}px`;
    canvas.classList.remove('is-pixel-canvas');
    ctx.resetTransform();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, baseSize, baseSize);

    if (p && p.thumbnail) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, baseSize, baseSize);
        ctx.drawImage(img, 0, 0, baseSize, baseSize);
      };
      img.src = p.thumbnail;
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('図面データなし', baseSize / 2, baseSize / 2);
    }
  }

  function openPlanViewer(p) {
    if (!p) return;
    initAudio();
    window.currentViewerProp = p;
    const pvModal = document.getElementById('plan-viewer-modal');
    const pvCanvas = document.getElementById('pv-canvas');
    const pvTitle = document.getElementById('pv-title');
    const pvSubinfo = document.getElementById('pv-subinfo');

    const pNum = p.propertyNo || (p.level !== undefined ? p.level + 1 : 1);
    pvTitle.innerHTML = `<i class="ph-fill ph-blueprint"></i> 物件 No.${pNum} 間取り図面`;
    
    const stats = calcPropertyStats(p);
    const rentInfo = stats.isVacant
      ? `空室（募集 ${stats.nextRecruitRent.toFixed(1)}万/月）`
      : `家賃 ${stats.currentRent.toFixed(1)}万/月`;
    pvSubinfo.textContent = `${formatBuildingAge(stats.buildingAge)} ｜ ${rentInfo} ｜ Rank ${getPropertyRank(stats.degRate)}`;

    syncPlanViewButtons();
    renderPropertyPlanToCanvas(pvCanvas, p, 280, false);
    pvModal.style.display = 'flex';
  }

  function closePlanViewer() {
    initAudio();
    const pvModal = document.getElementById('plan-viewer-modal');
    if (pvModal) pvModal.style.display = 'none';
  }

  let currentSaveImageDataUrl = null;
  let currentSaveImageFilename = 'madori.png';
  let currentSaveImageBlob = null;
  let currentSaveVariants = null;
  let currentSaveMode = 'flyer';

  function formatBuildingAge(months) {
    const mTotal = Math.max(0, Math.floor(months || 0));
    if (mTotal === 0) return '新築';
    if (mTotal < 12) return `築${mTotal}ヶ月`;
    const years = Math.floor(mTotal / 12);
    const rem = mTotal % 12;
    return rem > 0 ? `築${years}年${rem}ヶ月` : `築${years}年`;
  }

  function computeFloorplanNotation(targetGrid) {
    if (!targetGrid || !Array.isArray(targetGrid)) return '—';
    const rooms = extractRoomsFromProperty(targetGrid);
    const bedRooms = rooms.filter(r => r.type === T.ROOM).length;
    const ldkRooms = rooms.filter(r => r.type === T.LDK);
    const maxLdkSize = ldkRooms.reduce((m, r) => Math.max(m, (r.cells && r.cells.length) || 0), 0);
    let ldkCells = 0;
    let closetCells = 0;
    for (let r = 0; r < targetGrid.length; r++) {
      for (let c = 0; c < (targetGrid[r] ? targetGrid[r].length : 0); c++) {
        const cell = targetGrid[r][c];
        if (!cell) continue;
        if (cell.type === T.LDK) {
          ldkCells++;
        } else if (cell.type === T.CLOSET && !(typeof DXStage3 !== 'undefined' && DXStage3.isGarageCell(cell))) {
          closetCells++;
        }
      }
    }
    let suffix = '';
    if (maxLdkSize >= 5) suffix = 'LDK';
    else if (maxLdkSize >= 2) suffix = 'DK';
    else if (ldkCells >= 1) suffix = 'K';

    let base = 'ワンルーム';
    if (bedRooms >= 1) {
      base = suffix ? `${bedRooms}${suffix}` : `${bedRooms}部屋`;
    }
    return closetCells >= 2 ? `${base}+S` : base;
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function normalizeCatchphraseText(text) {
    let s = String(text || '').trim();
    if (s.startsWith('「') && s.endsWith('」') && s.length >= 2) {
      s = s.slice(1, -1).trim();
    }
    if (!s.includes('\n')) {
      // 句点・感嘆符（または最後の読点）で読みやすく2行分割する
      const match = s.match(/^(.+?[。！])(.+)$/) || s.match(/^(.+?、)(.+)$/);
      if (match) {
        s = `${match[1]}\n${match[2].trimStart()}`;
      }
    }
    return s;
  }

  function getFlyerStampMeta(satisfaction) {
    const val = Math.round(satisfaction || 0);
    const color = val >= 90 ? '#e11d48' : (val >= 75 ? '#d97706' : '#64748b');
    const sub = val >= 100 ? '大満足 ♥' : (val >= 90 ? '満足 😊' : (val >= 75 ? '納得' : (val >= 50 ? '妥協 💦' : '不満')));
    return { val, color, sub };
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
    const paragraphs = String(text || '').split(/\r?\n/);
    const noLineStart = new Set(['。', '、', '．', '，', '！', '？', ')', '）', '」', '』', 'ー', '〜', '…']);
    const lines = [];
    let truncated = false;

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const para = paragraphs[pIdx].trim();
      if (!para) continue;
      const chars = Array.from(para);
      let current = '';
      let i = 0;
      while (i < chars.length) {
        const ch = chars[i];
        const next = current + ch;
        if (ctx.measureText(next).width > maxWidth && current.length > 0) {
          if (noLineStart.has(ch) && current.length > 1) {
            const carried = current.slice(-1);
            lines.push(current.slice(0, -1));
            current = carried + ch;
          } else {
            lines.push(current);
            current = ch;
          }
          i++;
          if (lines.length >= maxLines) {
            truncated = true;
            break;
          }
        } else {
          current = next;
          i++;
        }
      }
      if (truncated) break;
      if (current) {
        if (lines.length < maxLines) {
          lines.push(current);
          if (lines.length >= maxLines && pIdx < paragraphs.length - 1) {
            truncated = true;
            break;
          }
        } else {
          truncated = true;
          break;
        }
      }
    }

    if (truncated && lines.length > 0) {
      let last = lines[lines.length - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[lines.length - 1] = last + '…';
    }
    return lines;
  }

  function fitCanvasText(ctx, text, maxWidth) {
    let s = String(text || '');
    if (ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) {
      s = s.slice(0, -1);
    }
    return s + '…';
  }

  function getFlyerRankColors(rank) {
    switch (rank) {
      case 'S': return { bg: '#f59e0b', fg: '#ffffff' };
      case 'A': return { bg: '#10b981', fg: '#ffffff' };
      case 'B': return { bg: '#3b82f6', fg: '#ffffff' };
      case 'C': return { bg: '#64748b', fg: '#ffffff' };
      default:  return { bg: '#94a3b8', fg: '#ffffff' };
    }
  }

  function getFlyerComboBadgeStyle(combo, prop) {
    const isCustom = !!(prop && prop.customCombo && prop.customCombo.name === combo.name);
    const isOriginal = prop ? (prop.isOriginalTenant !== false) : true;
    if (isCustom && isOriginal) {
      return { prefix: '👑', bg: '#fef3c7', border: '#f59e0b', fg: '#b45309' };
    }
    const isNeg = (combo.bonus < 0) || (isCustom && !isOriginal && prop.customCombo.isNegativeInversion);
    if (isNeg) {
      return { prefix: '🚨', bg: '#fff1f2', border: '#fda4af', fg: '#be123c' };
    }
    const master = (typeof COMBO_MASTER_LIST !== 'undefined') ? COMBO_MASTER_LIST.find(x => x.name === combo.name) : null;
    if (master && master.category === '立地') {
      return { prefix: '📍', bg: '#e0f2fe', border: '#38bdf8', fg: '#0369a1' };
    }
    const isFunny = !!(FUNNY_LAYOUT_PROPS && FUNNY_LAYOUT_PROPS[combo.name]) || (master && master.category === '珍間取り');
    if (isFunny) {
      return { prefix: '🤪', bg: '#f5f3ff', border: '#c4b5fd', fg: '#6d28d9' };
    }
    return { prefix: '👍', bg: '#ecfdf5', border: '#6ee7b7', fg: '#047857' };
  }

  function buildLegacySynthMeta(p, targetGrid, satisfaction) {
    const rooms = targetGrid ? extractRoomsFromProperty(targetGrid) : [];
    let hasToilet = false;
    let hasBath = false;
    if (targetGrid) {
      for (let r = 0; r < targetGrid.length; r++) {
        for (let c = 0; c < (targetGrid[r] ? targetGrid[r].length : 0); c++) {
          const cell = targetGrid[r][c];
          if (!cell) continue;
          if (cell.type === T.TOILET) hasToilet = true;
          if (cell.type === T.BATH) {
            hasBath = true;
            if (cell.label === 'UB' || cell.pieceLibId === 'unit-bath') hasToilet = true;
          }
        }
      }
    }
    const synthCounts = {
      unreachable: p.unreachableCount || 0,
      ldkRooms: rooms.filter(r => r.type === T.LDK).length,
      bedRooms: rooms.filter(r => r.type === T.ROOM).length,
      hasToilet: targetGrid ? hasToilet : true,
      hasBath: targetGrid ? hasBath : true,
      isBtSeparated: true,
      unitBathCount: 0
    };
    const synthCombos = (p.combosList || []).map(c => {
      const master = (typeof COMBO_MASTER_LIST !== 'undefined') ? COMBO_MASTER_LIST.find(x => x.name === c.name) : null;
      const isFunnyOrNeg = (c.bonus < 0) || !!(master && (master.category === '珍間取り' || master.category === 'NG'));
      return { ...c, type: isFunnyOrNeg ? 'funny' : 'good' };
    });
    const pseudoSt = { customCombo: p.customCombo || null, isOriginalTenant: p.isOriginalTenant !== false, requests: [] };
    const catch_ = genCatchphrase(synthCounts, synthCombos, p.optionalSatisfied || 0, targetGrid, pseudoSt);
    const comment = genComment(synthCounts, synthCombos, p.optionalSatisfied || 0, satisfaction, [], [], pseudoSt);
    return { subCatch: catch_.sub, mainCatch: catch_.main, comment };
  }

  function buildFlyerSharePayload(p, isResultPreview, propNo) {
    const stats = calcPropertyStats(p);
    const targetGrid = isResultPreview ? grid : (p.propertyGrid || null);
    const facingMap = { bottom: '南向き', top: '北向き', left: '西向き', right: '東向き' };
    const facingDir = p.entranceFacing || (targetGrid ? getEntranceFacing(isResultPreview ? STAGE : null, targetGrid).dir : 'bottom');
    const facingText = facingMap[facingDir] || '南向き';
    const isWideEnt = p.isWideEntrance !== undefined
      ? !!p.isWideEntrance
      : !!(isResultPreview && STAGE && STAGE.entranceCells && STAGE.entranceCells.length >= 2);
    const isReno = Boolean(p.isRenovation || (isResultPreview && typeof STAGE !== 'undefined' && STAGE && STAGE.renovation));
    const isSpotContract = Boolean(p.isSpotContract || (isResultPreview && typeof STAGE !== 'undefined' && STAGE && STAGE.renovation));
    const locObj = p.location || (isResultPreview && typeof STAGE !== 'undefined' && STAGE ? STAGE.location : null);
    const ageLabel = isResultPreview ? (isReno ? 'リノベ完了' : '新築') : formatBuildingAge(stats.buildingAge);

    let subCatch = p.subCatch || '';
    let mainCatch = p.mainCatch || '';
    let comment = p.clientComment || '';
    if (isResultPreview) {
      subCatch = subCatch || (document.getElementById('flyer-sub-catch')?.textContent || '【特選物件】');
      mainCatch = mainCatch || (document.getElementById('flyer-main-catch')?.textContent || '');
      comment = comment || (document.getElementById('flyer-comment')?.textContent || '');
    } else if (!mainCatch || !comment) {
      const synth = buildLegacySynthMeta(p, targetGrid, stats.satisfaction);
      if (!subCatch) subCatch = synth.subCatch;
      if (!mainCatch) mainCatch = synth.mainCatch;
      if (!comment) comment = synth.comment;
    }
    mainCatch = normalizeCatchphraseText(mainCatch || '個性あふれる間取り設計の注目物件');

    const clientName = p.clientName || (isResultPreview && STAGE && STAGE.client ? STAGE.client.name : '入居者');
    const commentLabel = isResultPreview
      ? `${clientName} 様の感想`
      : (stats.isVacant
        ? '物件アピール・当時の感想'
        : (stats.isOriginal ? `${clientName} 様の感想` : '入居者レビュー・特徴'));

    const isFree = Boolean(window._inFreeMode && isResultPreview);
    const createdMonth = p.createdMonth || GameState.month || 1;
    const statusLabel = isFree
      ? '自由設計'
      : (isResultPreview ? (isReno ? 'リフォーム済' : '新築物件') : (stats.isVacant ? '空室募集中' : '入居中'));
    const rentVal = (!isResultPreview && stats.isVacant) ? stats.nextRecruitRent : stats.currentRent;

    return {
      isFreeMode: isFree,
      freeTitle: isFree ? ((STAGE && STAGE.name) || '自由設計プラン') : '',
      companyName: isFree ? 'フリー設計' : (GameState.companyName || '焼飯不動産'),
      propNo: propNo || p.propertyNo || 1,
      subCatch: subCatch || '【特選物件】',
      mainCatch: mainCatch || '「個性あふれる間取り設計の注目物件」',
      rent: rentVal,
      isVacant: !isResultPreview && stats.isVacant,
      satisfaction: Math.round(stats.satisfaction || 0),
      ageLabel,
      statusLabel,
      isResultPreview,
      createdLabel: isResultPreview ? `${formatYearMonth(createdMonth)} 竣工予定` : `${formatYearMonth(createdMonth)} 竣工`,
      rank: getPropertyRank(stats.degRate),
      madori: computeFloorplanNotation(targetGrid),
      floorCells: stats.floorCells || 0,
      gardenCells: stats.marginGardenCells || 0,
      lotName: p.lotName || '',
      locationName: locObj ? locObj.name : '',
      isRenovation: isReno,
      isSpotContract,
      renoReward: p.renoReward !== undefined ? p.renoReward : rentVal,
      renoNetProfit: p.renoNetProfit !== undefined ? p.renoNetProfit : 0,
      totalCost: p.totalCost !== undefined ? p.totalCost : 0,
      facingText,
      isWideEnt,
      combos: p.combosList || [],
      prop: p,
      commentLabel,
      comment: comment || '住む人のライフスタイルに寄り添うユニークな間取りです。'
    };
  }

  function renderFlyerShareCanvas(planCanvas, data, opts = {}) {
    const W = 600;
    const scale = 2;
    const sheetX = 12, sheetY = 12, sheetW = W - 24;
    const innerX = 28, innerW = W - 56;
    const fontSans = '"Zen Kaku Gothic New", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    const fontNum = '"Space Grotesk", "Zen Kaku Gothic New", sans-serif';

    // Measure dynamic text blocks first
    const mCanvas = document.createElement('canvas');
    mCanvas.width = W;
    mCanvas.height = 100;
    const mCtx = mCanvas.getContext('2d');

    mCtx.font = `bold 19px ${fontSans}`;
    const mainLines = wrapCanvasText(mCtx, data.mainCatch, innerW - 108, 2);

    mCtx.font = `12.5px ${fontSans}`;
    const commentLines = wrapCanvasText(mCtx, data.comment, innerW - 28, 3);

    // Measure combo pills wrapping inside right column (width 248)
    const planSize = 278;
    const colGap = 18;
    const rightX = innerX + planSize + colGap;
    const rightW = innerX + innerW - rightX; // 248

    const visibleCombos = [];
    let overflowCount = 0;
    const maxComboPills = 8;
    for (let i = 0; i < data.combos.length; i++) {
      if (i < maxComboPills) visibleCombos.push(data.combos[i]);
      else overflowCount++;
    }

    mCtx.font = `bold 10.5px ${fontSans}`;
    let simX = 0;
    let comboRows = 1;
    const chipItems = visibleCombos.map(c => {
      const st = getFlyerComboBadgeStyle(c, data.prop);
      const label = `${st.prefix} ${c.name}`;
      const w = Math.min(rightW, Math.ceil(mCtx.measureText(label).width) + 14);
      return { label, w, st };
    });
    if (overflowCount > 0) {
      const moreLbl = `+他${overflowCount}件`;
      chipItems.push({ label: moreLbl, w: Math.ceil(mCtx.measureText(moreLbl).width) + 14, st: { bg: '#f1f5f9', border: '#cbd5e1', fg: '#475569' } });
    }
    if (chipItems.length === 0) {
      chipItems.push({ label: 'シンプル標準仕様', w: Math.ceil(mCtx.measureText('シンプル標準仕様').width) + 14, st: { bg: '#f1f5f9', border: '#cbd5e1', fg: '#475569' } });
    }
    chipItems.forEach(item => {
      if (simX > 0 && simX + item.w > rightW) {
        comboRows++;
        simX = 0;
      }
      simX += item.w + 5;
    });
    const cappedComboRows = comboRows;

    // Compute exact vertical coordinates
    const headerY = sheetY;
    const headerH = 52;
    const catchY = headerY + headerH + 16;
    const catchTextH = 20 + mainLines.length * 26;
    const stampH = 82;
    const headlineBottom = Math.max(catchY + catchTextH, catchY + stampH - 4);
    const heroY = headlineBottom + 16;

    const rentBoxH = 82;
    const specRowCount = 3;
    const specBoxH = 14 + specRowCount * 20;
    const combosHeaderY = heroY + rentBoxH + 10 + specBoxH + 10;
    const combosTotalH = 16 + cappedComboRows * 25;
    const rightBottom = combosHeaderY + combosTotalH;
    const heroBottom = Math.max(heroY + planSize, rightBottom);

    const commentY = heroBottom + 16;
    const commentBoxH = 34 + Math.max(1, commentLines.length) * 19;
    const footerY = commentY + commentBoxH + 12;
    const totalH = footerY + 26 + 14;

    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = totalH * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // Outer light background & flyer sheet border
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, W, totalH);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sheetX, sheetY, sheetW, totalH - 24);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(sheetX, sheetY, sheetW, totalH - 24);

    // 1. Header Band
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(sheetX, headerY, sheetW, headerH);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(sheetX, headerY + headerH - 3, sheetW, 3);

    // Gold tag pill
    drawRoundedRectPath(ctx, innerX, headerY + 13, 92, 24, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 11px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('特選物件チラシ', innerX + 46, headerY + 25.5);

    // Company & No.
    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold 13.5px ${fontSans}`;
    ctx.textAlign = 'left';
    const headerTitleStr = data.isFreeMode
      ? `フリー設計 ｜ ${data.freeTitle || '自由設計プラン'}`
      : (data.isSpotContract
        ? `${data.companyName} ｜ スポットリフォーム案件`
        : `${data.companyName} ｜ 物件 No.${data.propNo}`);
    const titleText = fitCanvasText(ctx, headerTitleStr, 275);
    ctx.fillText(titleText, innerX + 102, headerY + 25.5);

    // Right status & Rank badges
    const rk = getFlyerRankColors(data.rank);
    const rankW = 54;
    const rankX = innerX + innerW - rankW;
    drawRoundedRectPath(ctx, rankX, headerY + 13, rankW, 24, 4);
    ctx.fillStyle = rk.bg;
    ctx.fill();
    ctx.fillStyle = rk.fg;
    ctx.font = `900 11.5px ${fontNum}`;
    ctx.textAlign = 'center';
    ctx.fillText(`Rank ${data.rank}`, rankX + rankW / 2, headerY + 25.5);

    const statusBg = data.isVacant ? '#e11d48' : (data.isResultPreview ? (data.isRenovation ? '#d97706' : '#0284c7') : '#059669');
    const statusW = (data.isVacant || (data.statusLabel && data.statusLabel.length >= 5)) ? 74 : 58;
    const statusX = rankX - statusW - 6;
    drawRoundedRectPath(ctx, statusX, headerY + 13, statusW, 24, 4);
    ctx.fillStyle = statusBg;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 11px ${fontSans}`;
    ctx.fillText(data.statusLabel, statusX + statusW / 2, headerY + 25.5);

    // 2. Headline & Satisfaction Stamp
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `bold 12px ${fontSans}`;
    ctx.fillStyle = '#2563eb';
    ctx.fillText(data.subCatch, innerX, catchY);

    // Main catchphrase lines
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 19px ${fontSans}`;
    ctx.textBaseline = 'top';
    mainLines.forEach((line, idx) => {
      ctx.fillText(line, innerX, catchY + 22 + idx * 26);
    });

    // Satisfaction Japanese Seal Stamp (top-right)
    const stampMeta = getFlyerStampMeta(data.satisfaction);
    const satVal = stampMeta.val;
    const stampColor = stampMeta.color;
    const stampSub = stampMeta.sub;
    const scx = innerX + innerW - 44;
    const scy = catchY + 38;
    ctx.save();
    ctx.translate(scx, scy);
    ctx.rotate(-0.14);
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fill();
    ctx.strokeStyle = stampColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 35, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = stampColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 10px ${fontSans}`;
    ctx.fillText('満足度', 0, -18);
    ctx.font = `900 19px ${fontNum}`;
    ctx.fillText(`${satVal}%`, 0, 1);
    ctx.font = `bold 10.5px ${fontSans}`;
    ctx.fillText(stampSub, 0, 19);
    ctx.restore();

    // Divider below headline
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, heroY - 9);
    ctx.lineTo(innerX + innerW, heroY - 9);
    ctx.stroke();

    // 3. Main 2-Column Hero
    // Left: Floor plan canvas frame
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(innerX - 2, heroY - 2, planSize + 4, planSize + 4);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(innerX - 2, heroY - 2, planSize + 4, planSize + 4);
    if (planCanvas) {
      if (opts && opts.isPixel) ctx.imageSmoothingEnabled = false;
      ctx.drawImage(planCanvas, innerX, heroY, planSize, planSize);
      ctx.imageSmoothingEnabled = true;
    }

    // Right A: Rent Highlight Box
    drawRoundedRectPath(ctx, rightX, heroY, rightW, rentBoxH, 7);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Left gold bar accent
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(rightX, heroY + 4, 5, rentBoxH - 8);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#92400e';
    ctx.font = `bold 11px ${fontSans}`;
    const boxTitle = data.isSpotContract ? '請負報酬（一括受取）' : (data.isVacant ? '募集家賃（現在空室）' : '月額家賃');
    ctx.fillText(boxTitle, rightX + 14, heroY + 9);

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 34px ${fontNum}`;
    const rentStr = (data.isSpotContract ? (data.renoReward || 0) : data.rent).toFixed(1);
    ctx.fillText(rentStr, rightX + 14, heroY + 25);
    const rentW = ctx.measureText(rentStr).width;
    ctx.fillStyle = '#475569';
    ctx.font = `bold 14px ${fontSans}`;
    ctx.fillText(data.isSpotContract ? '万円（一括）' : '万円 / 月', rightX + 19 + rentW, heroY + 41);

    ctx.fillStyle = data.isSpotContract ? ((data.renoNetProfit || 0) >= 0 ? '#059669' : '#dc2626') : '#78716c';
    ctx.font = `${data.isSpotContract ? 'bold ' : ''}10px ${fontSans}`;
    const noteLine = data.isSpotContract
      ? `施工収支: ${(data.renoNetProfit || 0) >= 0 ? '+' : ''}${(data.renoNetProfit || 0).toFixed(1)}万（工事費 ${(data.totalCost || 0).toFixed(1)}万）`
      : '敷金0・礼金0 / 仲介手数料無料';
    ctx.fillText(fitCanvasText(ctx, noteLine, rightW - 22), rightX + 14, heroY + 64);

    // Right B: Property Spec Box
    const specY = heroY + rentBoxH + 10;
    drawRoundedRectPath(ctx, rightX, specY, rightW, specBoxH, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();

    const gardenTxt = data.gardenCells > 0 ? ` / 庭${data.gardenCells}ﾏｽ` : '';
    const locTxt = data.locationName ? `・${data.locationName}` : '';
    const lotStr = data.lotName
      ? `${data.lotName}${locTxt} (${data.facingText}${data.isWideEnt ? '2ﾏｽ' : ''})`
      : `${data.facingText}玄関${data.isWideEnt ? ' (2ﾏｽ)' : ''}${locTxt}`;
    const specRows = [
      { k: '間取り', v: `${data.madori}（延床${data.floorCells}ﾏｽ${gardenTxt}）` },
      { k: '敷地',   v: lotStr },
      data.isSpotContract
        ? { k: '契約', v: `スポット請負 ・ 品質Rank ${data.rank}` }
        : { k: '築年数', v: `${data.ageLabel} ・ 品質Rank ${data.rank}` }
    ];
    specRows.forEach((row, idx) => {
      const ry = specY + 8 + idx * 20;
      ctx.fillStyle = '#64748b';
      ctx.font = `bold 10.5px ${fontSans}`;
      ctx.fillText(row.k, rightX + 10, ry);
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 11px ${fontSans}`;
      ctx.fillText(fitCanvasText(ctx, row.v, rightW - 60), rightX + 52, ry);
    });

    // Right C: Combo Feature Pills
    ctx.fillStyle = '#475569';
    ctx.font = `bold 10.5px ${fontSans}`;
    ctx.fillText('■ 物件の特徴・コンボ', rightX, combosHeaderY);

    let px = rightX;
    let py = combosHeaderY + 17;
    let curRow = 1;
    ctx.font = `bold 10.5px ${fontSans}`;
    for (const item of chipItems) {
      if (px > rightX && px + item.w > rightX + rightW) {
        curRow++;
        if (curRow > cappedComboRows) break;
        px = rightX;
        py += 25;
      }
      drawRoundedRectPath(ctx, px, py, item.w, 20, 4);
      ctx.fillStyle = item.st.bg;
      ctx.fill();
      ctx.strokeStyle = item.st.border;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = item.st.fg;
      ctx.textBaseline = 'middle';
      ctx.fillText(fitCanvasText(ctx, item.label, item.w - 10), px + 7, py + 10.5);
      px += item.w + 5;
    }

    // 4. Bottom Comment Box
    drawRoundedRectPath(ctx, innerX, commentY, innerW, commentBoxH, 7);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(innerX, commentY + 4, 4, commentBoxH - 8);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1d4ed8';
    ctx.font = `bold 11px ${fontSans}`;
    ctx.fillText(`💬 ${data.commentLabel}`, innerX + 13, commentY + 9);

    ctx.fillStyle = '#1e293b';
    ctx.font = `12.5px ${fontSans}`;
    commentLines.forEach((line, idx) => {
      ctx.fillText(line, innerX + 13, commentY + 27 + idx * 19);
    });

    // 5. Footer Credit
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, footerY);
    ctx.lineTo(innerX + innerW, footerY);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = `bold 10.5px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('マドリビルダー DX 〜間取り図パズル〜', innerX, footerY + 14);
    ctx.textAlign = 'right';
    ctx.font = `10.5px ${fontSans}`;
    ctx.fillText(`${data.companyName} ｜ ${data.createdLabel}`, innerX + innerW, footerY + 14);

    return canvas;
  }

  function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(',');
    const mime = (parts[0] && parts[0].match(/:(.*?);/)) ? parts[0].match(/:(.*?);/)[1] : 'image/png';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  }

  function applyImageSaveVariant(mode) {
    if (!currentSaveVariants) return;
    const chosen = (mode === 'plan' && currentSaveVariants.plan)
      ? currentSaveVariants.plan
      : (currentSaveVariants.flyer || currentSaveVariants.plan);
    if (!chosen) return;

    currentSaveMode = (mode === 'plan' && currentSaveVariants.plan) ? 'plan' : 'flyer';
    currentSaveImageDataUrl = chosen.dataUrl;
    currentSaveImageFilename = chosen.filename;
    currentSaveImageBlob = dataUrlToBlob(chosen.dataUrl);

    const previewImg = document.getElementById('image-save-preview');
    if (previewImg) {
      previewImg.src = chosen.dataUrl;
    }

    const flyerBtn = document.getElementById('btn-img-mode-flyer');
    const planBtn = document.getElementById('btn-img-mode-plan');
    if (flyerBtn && planBtn) {
      const activeStyle = 'background:#0284c7; color:#ffffff; border:1px solid #38bdf8;';
      const idleStyle = 'background:transparent; color:#94a3b8; border:1px solid transparent;';
      flyerBtn.style.cssText = `flex:1; padding:6px 8px; font-size:11.5px; font-weight:bold; border-radius:6px; cursor:pointer; justify-content:center; ${currentSaveMode === 'flyer' ? activeStyle : idleStyle}`;
      planBtn.style.cssText = `flex:1; padding:6px 8px; font-size:11.5px; font-weight:bold; border-radius:6px; cursor:pointer; justify-content:center; ${currentSaveMode === 'plan' ? activeStyle : idleStyle}`;
    }

    const shareBtn = document.getElementById('btn-image-native-share');
    if (shareBtn) {
      let canShareFile = false;
      try {
        if (navigator.share && navigator.canShare && typeof File !== 'undefined') {
          const testFile = new File([currentSaveImageBlob], chosen.filename, { type: 'image/png' });
          canShareFile = navigator.canShare({ files: [testFile] });
        }
      } catch (_) {
        canShareFile = false;
      }
      shareBtn.style.display = canShareFile ? 'inline-flex' : 'none';
    }
  }

  function syncPlanViewButtons() {
    document.querySelectorAll('[data-plan-view]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.planView === currentPlanViewMode);
    });
  }

  function buildShareVariantsForMode(ctxObj, viewMode) {
    if (!ctxObj || !ctxObj.targetGrid) return null;
    const offCanvas = document.createElement('canvas');
    renderPlanCanvasByMode(offCanvas, ctxObj.targetGrid, ctxObj.stageObj, ctxObj.combos, viewMode, 288, { isCompact: false, dpr: 2 });
    const planUrl = offCanvas.toDataURL('image/png');
    let flyerUrl = null;
    if (ctxObj.propObj) {
      const payload = buildFlyerSharePayload(ctxObj.propObj, ctxObj.isResultPreview, ctxObj.propNo);
      const isPixel = (viewMode === 'furnished' || viewMode === 'vacant') && !!window.PixelRenderer;
      const flyerCanvas = renderFlyerShareCanvas(offCanvas, payload, { isPixel });
      flyerUrl = flyerCanvas.toDataURL('image/png');
    }
    return {
      flyer: flyerUrl ? { dataUrl: flyerUrl, filename: `madori_flyer_No${ctxObj.propNo}.png` } : null,
      plan:  { dataUrl: planUrl, filename: `madori_No${ctxObj.propNo}.png` }
    };
  }

  function setPlanViewMode(mode) {
    if (!['furnished', 'vacant', 'blueprint'].includes(mode)) return;
    currentPlanViewMode = mode;
    syncPlanViewButtons();

    const resScr = document.getElementById('screen-result');
    if (resScr && resScr.classList.contains('active')) {
      drawResultCanvas();
      const rc = document.getElementById('result-canvas');
      if (rc && window.currentPropertyData) {
        try {
          window.currentPropertyData.thumbnail = rc.toDataURL('image/png');
        } catch (e) {}
      }
    }

    const pvModal = document.getElementById('plan-viewer-modal');
    if (pvModal && pvModal.style.display && pvModal.style.display !== 'none' && window.currentViewerProp) {
      const pvCanvas = document.getElementById('pv-canvas');
      if (pvCanvas) renderPropertyPlanToCanvas(pvCanvas, window.currentViewerProp, 280, false);
    }

    const pdModal = document.getElementById('prop-detail-modal');
    if (pdModal && pdModal.style.display && pdModal.style.display !== 'none' && window.currentDetailProp) {
      const pdCanvas = document.getElementById('pd-canvas');
      if (pdCanvas) renderPropertyPlanToCanvas(pdCanvas, window.currentDetailProp, 104, true);
    }

    const imgModal = document.getElementById('image-save-modal');
    if (imgModal && imgModal.style.display && imgModal.style.display !== 'none' && currentShareContext) {
      const refreshed = buildShareVariantsForMode(currentShareContext, mode);
      if (refreshed) {
        currentSaveVariants = refreshed;
        applyImageSaveVariant(currentSaveMode);
      }
    }
  }

  function openImageSaveModal(variants, defaultMode = 'flyer') {
    initAudio();
    playSound('tap');
    currentSaveVariants = variants;

    const tabsEl = document.getElementById('image-save-mode-tabs');
    if (tabsEl) {
      tabsEl.style.display = (variants.flyer && variants.plan) ? 'flex' : 'none';
    }
    const styleTabsEl = document.getElementById('image-save-style-tabs');
    if (styleTabsEl) {
      styleTabsEl.style.display = currentShareContext ? 'flex' : 'none';
    }
    syncPlanViewButtons();
    applyImageSaveVariant(defaultMode);

    const modal = document.getElementById('image-save-modal');
    if (modal) {
      modal.style.display = 'flex';
    }
  }

  function closeImageSaveModal() {
    initAudio();
    playSound('tap');
    currentShareContext = null;
    const modal = document.getElementById('image-save-modal');
    if (modal) modal.style.display = 'none';
  }

  function downloadCanvasAsPng(canvasEl, filename = 'madori.png', btnEl = null) {
    if (!canvasEl) return;
    try {
      currentShareContext = null;
      const dataUrl = canvasEl.toDataURL('image/png');
      openImageSaveModal({ plan: { dataUrl, filename } }, 'plan');
    } catch (e) {
      console.error('Failed to save PNG:', e);
    }
  }

  document.querySelectorAll('[data-plan-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      initAudio();
      playSound('tap');
      setPlanViewMode(btn.dataset.planView);
    });
  });

  document.getElementById('btn-img-mode-flyer')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    applyImageSaveVariant('flyer');
  });
  document.getElementById('btn-img-mode-plan')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    applyImageSaveVariant('plan');
  });
  document.getElementById('btn-close-image-save')?.addEventListener('click', closeImageSaveModal);
  document.getElementById('btn-close-image-save-bottom')?.addEventListener('click', closeImageSaveModal);
  document.getElementById('image-save-modal')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'image-save-modal') closeImageSaveModal();
  });

  document.getElementById('btn-image-native-share')?.addEventListener('click', async () => {
    initAudio();
    playSound('tap');
    if (!currentSaveImageBlob) return;
    try {
      const file = new File([currentSaveImageBlob], currentSaveImageFilename, { type: 'image/png' });
      const coName = GameState.companyName || '焼飯不動産';
      const shareTitle = currentSaveMode === 'flyer' ? '物件チラシ' : '間取り図';
      const shareText = currentSaveMode === 'flyer' ? `${coName}の物件チラシ` : `${coName}の間取り図`;
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({
          files: [file],
          title: shareTitle,
          text: shareText
        });
      }
    } catch (err) {
      // ユーザーが共有シートをキャンセルした場合は何もしない
      console.log('Share canceled or failed:', err);
    }
  });

  document.getElementById('btn-image-direct-dl')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    if (!currentSaveImageBlob && !currentSaveImageDataUrl) return;
    try {
      const url = currentSaveImageBlob
        ? URL.createObjectURL(currentSaveImageBlob)
        : currentSaveImageDataUrl;
      const link = document.createElement('a');
      link.download = currentSaveImageFilename;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (currentSaveImageBlob) {
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
      const dlBtn = document.getElementById('btn-image-direct-dl');
      if (dlBtn) {
        const orig = dlBtn.innerHTML;
        dlBtn.innerHTML = `<i class="ph-bold ph-check"></i> ダウンロードを開始しました`;
        setTimeout(() => { dlBtn.innerHTML = orig; }, 2000);
      }
    } catch (e) {
      console.error('Direct download failed:', e);
    }
  });

  function getPropertyBreakdownHtml(p, stats, key) {
    if (!p || !stats) return '';
    const estBaseCost = Math.round(((p.baseRent || 0) * 20) * 10) / 10;
    const isLegacyCost = (p.totalCost === undefined);
    const totalCost = !isLegacyCost ? p.totalCost : estBaseCost;
    const baseCost = (p.baseCost !== undefined) ? p.baseCost : estBaseCost;
    const mirrorCost = p.mirrorCost || 0;
    const cycleExtraCost = p.cycleExtraCost || 0;
    const rerollCost = p.rerollCost || 0;
    const wallRemoveCost = p.wallRemoveCost || 0;
    const encroachCost = p.encroachCost || 0;
    const demolishCost = p.demolishCost || 0;
    const piecePaidCost = (p.piecePaidCost !== undefined) ? p.piecePaidCost : baseCost;
    const discountSaved = (p.discountSaved !== undefined)
      ? p.discountSaved
      : Math.max(0, Math.round((baseCost - (piecePaidCost - mirrorCost - cycleExtraCost)) * 10) / 10);

    if (key === 'cost') {
      const rows = [];
      const pieceLabel = p.isRenovation
        ? '新設ピース定価合計:'
        : `ピース定価合計 (${stats.floorCells}ﾏｽ):`;
      rows.push(`<div style="display:flex; justify-content:space-between;"><span>${pieceLabel}</span><strong>${baseCost.toFixed(1)}万</strong></div>`);
      if (discountSaved > 0) rows.push(`<div style="display:flex; justify-content:space-between; color:#059669;"><span>スタッフ割引:</span><strong>-${discountSaved.toFixed(1)}万</strong></div>`);
      if (cycleExtraCost > 0) rows.push(`<div style="display:flex; justify-content:space-between;"><span>山札2周目以降の割増:</span><strong>+${cycleExtraCost.toFixed(1)}万</strong></div>`);
      if (mirrorCost > 0) rows.push(`<div style="display:flex; justify-content:space-between;"><span>反転加工費:</span><strong>+${mirrorCost.toFixed(1)}万</strong></div>`);
      if (rerollCost > 0) rows.push(`<div style="display:flex; justify-content:space-between;"><span>手札更新・KEEP維持費:</span><strong>+${rerollCost.toFixed(1)}万</strong></div>`);
      if (wallRemoveCost > 0) rows.push(`<div style="display:flex; justify-content:space-between;"><span>赤壁(耐力壁)撤去費:</span><strong>+${wallRemoveCost.toFixed(1)}万</strong></div>`);
      if (encroachCost > 0) rows.push(`<div style="display:flex; justify-content:space-between; color:#d97706;"><span>障害物(✕)造成費 (${stats.encroachedCells}ﾏｽ):</span><strong>+${encroachCost.toFixed(1)}万</strong></div>`);
      if (demolishCost > 0) rows.push(`<div style="display:flex; justify-content:space-between; color:#ea580c;"><span>既存間取り解体費:</span><strong>+${demolishCost.toFixed(1)}万</strong></div>`);
      if (rows.length === 1) rows.push(`<div style="display:flex; justify-content:space-between; opacity:0.75;"><span>追加経費:</span><span>0.0万</span></div>`);
      const costTitle = (p.isRenovation && p.isSpotContract) ? '工事費の内訳' : '建築費の内訳';
      return `<div style="font-weight:bold; margin-bottom:3px; border-bottom:1px dashed rgba(148,163,184,0.35); padding-bottom:2px;">💰 ${costTitle}（計 ${totalCost.toFixed(1)}万）</div>` + rows.join('');
    }

    if (key === 'val') {
      if (p.isRenovation && p.isSpotContract) {
        const rows = [];
        const totalPayout = Number(p.renoReward || 0);
        const basePayout = Number(p.renoBaseReward || p.renoContractBase || 0);
        const qualityBonus = Number(p.renoQualityBonus || 0);
        const salesBonus = Number(p.renoSalesBonus || 0);
        if (p.renoIsComplete) {
          rows.push(`<div style="display:flex; justify-content:space-between;"><span>基本請負額:</span><strong>+${basePayout.toFixed(1)}万</strong></div>`);
          rows.push(`<div style="display:flex; justify-content:space-between; color:#059669;"><span>品質・コンボ・要望出来高:</span><strong>+${qualityBonus.toFixed(1)}万</strong></div>`);
          if (salesBonus > 0.01) {
            rows.push(`<div style="display:flex; justify-content:space-between; color:#0284c7;"><span>営業力・交渉スキル補正:</span><strong>+${salesBonus.toFixed(1)}万</strong></div>`);
          }
        } else {
          rows.push(`<div style="display:flex; justify-content:space-between; color:#e11d48;"><span>未達・欠陥による減額精算 (${p.renoSettlementRatePct || 0}%):</span><strong>+${totalPayout.toFixed(1)}万</strong></div>`);
          rows.push(`<div style="font-size:10px; color:#64748b;">※目標活用80%以上・必須要望全達成・NGゼロで基本請負額＋出来高を満額受取</div>`);
        }
        return `<div style="font-weight:bold; margin-bottom:3px; border-bottom:1px dashed rgba(148,163,184,0.35); padding-bottom:2px;">📜 請負報酬の内訳（計 ${totalPayout.toFixed(1)}万）</div>` + rows.join('');
      }
      const rows = [];
      const isBaseDiscounted = (stats.satBaseFactor || 1) < 0.999;
      const baseDiscountPct = Math.round((1 - (stats.satBaseFactor || 1)) * 100);
      const effectiveBaseVal = Math.round(stats.baseCostVal * (stats.satBaseFactor || 1) * 10) / 10;

      const valLabelPrefix = p.isRenovation ? '建物原価 (新設+既存4割+解体5割' : '建物原価 (定価';
      if (isBaseDiscounted) {
        rows.push(`<div style="display:flex; justify-content:space-between; color:#e11d48;"><span>${valLabelPrefix}${stats.baseCostVal.toFixed(1)}万・満足度不足で -${baseDiscountPct}%):</span><strong>${effectiveBaseVal.toFixed(1)}万</strong></div>`);
      } else {
        const plainValLabel = p.isRenovation ? '建物原価 (新設+既存4割+解体5割):' : '建物原価 (ピース定価):';
        rows.push(`<div style="display:flex; justify-content:space-between;"><span>${plainValLabel}</span><strong>${stats.baseCostVal.toFixed(1)}万</strong></div>`);
      }

      const diff = (stats.comboRentDiff !== undefined) ? stats.comboRentDiff : (Math.round(((stats.comboPremiumVal || 0) / 6) * 10) / 10);
      const cPrem = stats.comboPremiumVal || 0;
      const maxPrem = Math.round(stats.baseCostVal * 0.5 * 10) / 10;
      const uncappedPrem = Math.round((stats.rawComboPremium || 0) * ((stats.satPremiumRate || 0) / 100) * 10) / 10;
      const capNote = (cPrem > 0 && uncappedPrem > maxPrem + 0.05) ? '・上限:原価50%' : '';
      if (diff > 0.01) {
        if (stats.satisfaction >= 100) {
          rows.push(`<div style="display:flex; justify-content:space-between; color:#16a34a;"><span>コンボ設計価値 (家賃増 ${diff.toFixed(1)}万/月 × 6ヶ月${capNote}):</span><strong>+${cPrem.toFixed(1)}万</strong></div>`);
        } else if (stats.satisfaction >= 80) {
          rows.push(`<div style="display:flex; justify-content:space-between; color:#16a34a;"><span>コンボ設計価値 (家賃増 ${diff.toFixed(1)}万/月 × 6ヶ月 × 反映${stats.satPremiumRate}%${capNote}):</span><strong>+${cPrem.toFixed(1)}万</strong></div>`);
        } else {
          rows.push(`<div style="display:flex; justify-content:space-between; opacity:0.75;"><span>コンボ設計価値 (満足度80%未満のため査定除外):</span><span>0.0万</span></div>`);
        }
      } else if (diff < -0.01) {
        rows.push(`<div style="display:flex; justify-content:space-between; color:#e11d48;"><span>間取り欠陥ペナルティ (家賃減 ${Math.abs(diff).toFixed(1)}万/月 × 6ヶ月):</span><strong>-${Math.abs(cPrem).toFixed(1)}万</strong></div>`);
      } else {
        rows.push(`<div style="display:flex; justify-content:space-between; opacity:0.75;"><span>コンボ付加価値:</span><span>なし (0.0万)</span></div>`);
      }

      const rawInitVal = Math.round((effectiveBaseVal + cPrem) * 10) / 10;
      if (stats.initialValuation > rawInitVal + 0.05) {
        const floorDiff = Math.round((stats.initialValuation - rawInitVal) * 10) / 10;
        rows.push(`<div style="display:flex; justify-content:space-between; color:#0284c7;"><span>最低資産価値保証 (原価の30%下限):</span><strong>+${floorDiff.toFixed(1)}万</strong></div>`);
      }

      if (stats.buildingAge > 0) {
        const agePenaltyPct = Math.round((1 - (stats.ageValFactor || 1)) * 100);
        const agePenaltyVal = Math.round((stats.initialValuation - parseFloat(stats.standardResaleValue)) * 10) / 10;
        rows.push(`<div style="display:flex; justify-content:space-between; color:#64748b;"><span>経年減価 (築${stats.buildingAge}ヶ月で -${agePenaltyPct}%):</span><strong style="color:#e11d48;">-${agePenaltyVal.toFixed(1)}万</strong></div>`);
      }

      if (stats.isVacant) {
        const vacantPenaltyVal = Math.round((parseFloat(stats.standardResaleValue) - parseFloat(stats.resaleValue)) * 10) / 10;
        rows.push(`<div style="display:flex; justify-content:space-between; color:#e11d48;"><span>空室売却ペナルティ (-20%):</span><strong>-${vacantPenaltyVal.toFixed(1)}万</strong></div>`);
      }

      if (p.earnedRent !== undefined) {
        const earned = Math.round((p.earnedRent || 0) * 10) / 10;
        const paidMaint = Math.round((p.paidMaint || 0) * 10) / 10;
        const net = Math.round((earned - paidMaint + parseFloat(stats.resaleValue) - totalCost) * 10) / 10;
        const maintStr = paidMaint > 0 ? ` − 維持費 ${paidMaint.toFixed(1)}万` : '';
        rows.push(`<div style="display:flex; justify-content:space-between; border-top:1px dashed rgba(148,163,184,0.35); margin-top:3px; padding-top:2px;"><span>売却時通算 (家賃 ${earned.toFixed(1)}万${maintStr} ＋ 査定 ${stats.resaleValue}万 − 建築費 ${totalCost.toFixed(1)}万):</span><strong style="color:${net >= 0 ? '#16a34a' : '#e11d48'};">${net >= 0 ? '+' : ''}${net.toFixed(1)}万</strong></div>`);
      }

      return `<div style="font-weight:bold; margin-bottom:3px; border-bottom:1px dashed rgba(148,163,184,0.35); padding-bottom:2px;">🏷️ 査定額の内訳（${stats.resaleValue}万）</div>` + rows.join('');
    }

    if (key === 'maint') {
      const boxInfo = stats.bbox ? `（占有${stats.occupiedArea}マス・${stats.bbox.w}×${stats.bbox.h}枠）` : `（占有${stats.occupiedArea}マス）`;
      const gardenRateLabel = stats.usesCoverageModel ? '0.05万' : '0.06万';
      const rows = [];
      rows.push(`<div style="display:flex; justify-content:space-between;"><span>延床面積 (${stats.floorCells}マス × 0.04万):</span><strong>-${stats.floorMaint.toFixed(2)}万</strong></div>`);
      if (stats.marginGardenCells > 0) {
        rows.push(`<div style="display:flex; justify-content:space-between;"><span>占有内の余白庭 (${stats.marginGardenCells}マス × ${gardenRateLabel}):</span><strong>-${stats.gardenMaint.toFixed(2)}万</strong></div>`);
      }
      if (stats.unusedLotCells > 0) {
        rows.push(`<div style="display:flex; justify-content:space-between; color:#f97316;"><span>未活用の空き地 (${stats.unusedLotCells}マス × 0.08万):</span><strong>-${stats.unusedMaint.toFixed(2)}万</strong></div>`);
      }
      if (stats.encroachedCells > 0) {
        rows.push(`<div style="display:flex; justify-content:space-between; color:#d97706;"><span>造成区画ペナルティ (${stats.encroachedCells}マス × 0.20万):</span><strong>-${stats.encroachMaint.toFixed(2)}万</strong></div>`);
      }
      if ((stats.locMaintMult || 1) < 0.99) {
        const redPct = Math.round((1 - stats.locMaintMult) * 100);
        rows.push(`<div style="display:flex; justify-content:space-between; color:#0284c7;"><span>立地特典 (駅前好立地):</span><strong>-${redPct}%軽減</strong></div>`);
      }
      if (stats.buildingAge > 0) {
        const ageExtra = Math.round((stats.maintCost - stats.baseMaintCost) * 10) / 10;
        const agePct = Math.round((stats.ageMaintMult - 1) * 100);
        if (ageExtra > 0) {
          rows.push(`<div style="display:flex; justify-content:space-between; color:#e11d48;"><span>経年劣化割増 (築${stats.buildingAge}ヶ月で +${agePct}%):</span><strong>-${ageExtra.toFixed(1)}万</strong></div>`);
        } else {
          rows.push(`<div style="display:flex; justify-content:space-between; opacity:0.75;"><span>経年劣化割増 (築${stats.buildingAge}ヶ月で +${agePct}%):</span><span>0.0万</span></div>`);
        }
      }
      return `<div style="font-weight:bold; margin-bottom:3px; border-bottom:1px dashed rgba(148,163,184,0.35); padding-bottom:2px;">🧹 維持費の内訳（計 -${stats.maintCost.toFixed(1)}万/月 ${boxInfo}）</div>` + rows.join('');
    }

    if (key === 'roi') {
      if (p.isRenovation && p.isSpotContract) {
        const totalPayout = Number(p.renoReward || 0);
        const netProfit = Number(p.renoNetProfit !== undefined ? p.renoNetProfit : (totalPayout - totalCost));
        return `
          <div style="font-weight:bold; margin-bottom:3px; border-bottom:1px dashed rgba(148,163,184,0.35); padding-bottom:2px;">📊 施工収支の内訳</div>
          <div style="display:flex; justify-content:space-between;"><span>請負報酬（一括受取）:</span><strong style="color:#059669;">+${totalPayout.toFixed(1)}万</strong></div>
          <div style="display:flex; justify-content:space-between;"><span>工事費合計（支出）:</span><strong style="color:#e11d48;">-${totalCost.toFixed(1)}万</strong></div>
          <div style="display:flex; justify-content:space-between; border-top:1px dashed rgba(148,163,184,0.35); margin-top:3px; padding-top:2px;"><span>最終純利益:</span><strong style="color:${netProfit >= 0 ? '#059669' : '#e11d48'};">${netProfit >= 0 ? '+' : ''}${netProfit.toFixed(1)}万</strong></div>
        `;
      }
      const rentVal = stats.isVacant ? 0 : stats.currentRent;
      const netMonthly = Math.round((rentVal - stats.maintCost) * 10) / 10;
      const monthsStr = netMonthly > 0
        ? (totalCost <= 0 ? '即時回収' : `約${Math.ceil(totalCost / netMonthly)}ヶ月（計算値 ${(totalCost / netMonthly).toFixed(1)}ヶ月）`)
        : '回収不可（赤字）';
      return `
        <div style="font-weight:bold; margin-bottom:3px; border-bottom:1px dashed rgba(148,163,184,0.35); padding-bottom:2px;">⏱️ 回収目安の算出根拠</div>
        <div style="display:flex; justify-content:space-between;"><span>実質月収 (家賃 ${rentVal.toFixed(1)}万 − 維持費 ${stats.maintCost.toFixed(1)}万):</span><strong>${netMonthly >= 0 ? '+' : ''}${netMonthly.toFixed(1)}万/月</strong></div>
        <div style="display:flex; justify-content:space-between;"><span>建築費 ${totalCost.toFixed(1)}万 ÷ 実質月収:</span><strong>${monthsStr}</strong></div>
      `;
    }
    return '';
  }

  function toggleFlyerBreakdown(key) {
    initAudio();
    playSound('tap');
    const drawer = document.getElementById('flyer-breakdown-drawer');
    if (!drawer || !window.currentPropertyData) return;

    if (window.activeFlyerBreakdownKey === key && drawer.style.display !== 'none') {
      window.activeFlyerBreakdownKey = null;
      drawer.style.display = 'none';
    } else {
      window.activeFlyerBreakdownKey = key;
      const stats = calcPropertyStats(window.currentPropertyData);
      drawer.innerHTML = getPropertyBreakdownHtml(window.currentPropertyData, stats, key);
      drawer.style.display = 'block';
    }

    const activeKey = window.activeFlyerBreakdownKey;
    const costRow = document.getElementById('flyer-cost-row');
    if (costRow) costRow.style.background = (activeKey === 'cost') ? '#e2e8f0' : 'transparent';
    ['val', 'cost', 'maint', 'roi'].forEach(k => {
      const el = document.getElementById(`flyer-pill-${k}`);
      if (el) el.style.background = (activeKey === k) ? '#bae6fd' : 'transparent';
    });
  }
  window.toggleFlyerBreakdown = toggleFlyerBreakdown;

  function openFlyerSatModal() {
    const p = window.currentPropertyData;
    const modal = document.getElementById('flyer-sat-modal');
    if (!p || !modal) return;
    initAudio();
    playSound('tap');

    const stats = calcPropertyStats(p);
    const stampMeta = getFlyerStampMeta(stats.satisfaction);
    const summaryEl = document.getElementById('flyer-sat-summary');
    const rowsEl = document.getElementById('flyer-sat-rows');
    const noteEl = document.getElementById('flyer-sat-note');

    if (summaryEl) {
      const bg = stampMeta.val >= 90 ? '#fff1f2' : (stampMeta.val >= 75 ? '#fffbeb' : '#f8fafc');
      const bd = stampMeta.val >= 90 ? '#fecdd3' : (stampMeta.val >= 75 ? '#fde68a' : '#cbd5e1');
      summaryEl.style.background = bg;
      summaryEl.style.borderColor = bd;
      summaryEl.innerHTML = `
        <span style="font-size:12px; font-weight:800; color:#334155;">合計満足度（${stampMeta.sub}）</span>
        <strong class="font-num" style="font-size:19px; font-weight:900; color:${stampMeta.color};">${stats.satisfaction}%</strong>
      `;
    }

    const negLv = getStaffSkillLevel('negotiator');
    const rentVal = Number(p.rent || 0);
    const targetVal = Number(p.targetRent || 0);
    let primarySatRow;
    if (stats.usesCoverageModel) {
      const densTxt = stats.coverageDensityBonus > 0 ? `＋高密度+${stats.coverageDensityBonus}%` : '';
      const gardenNote = stats.allowGardenCoverage ? `・🌿庭${stats.countedGardenCells}ﾏｽ含む` : '';
      const covDesc = `活用率 ${stats.coveragePct}% / 目標${stats.targetCoveragePct}%（基準${stats.coverageBaseBonus}%${densTxt}${gardenNote}）`;
      primarySatRow = {
        label: '敷地活用評価',
        desc: covDesc,
        val: `+${stats.coverageBonus}%`,
        color: stats.coveragePct >= stats.targetCoveragePct ? '#16a34a' : '#d97706'
      };
    } else {
      let rentDesc = `基準50%（家賃 ${rentVal.toFixed(1)}万 / 希望 ${targetVal.toFixed(1)}万）`;
      if (negLv > 0 && rentVal > targetVal) {
        rentDesc += `・交渉人Lv${negLv}で減点軽減`;
      }
      primarySatRow = {
        label: '家賃評価',
        desc: rentDesc,
        val: `${stats.rentBonus >= 0 ? '+' : ''}${stats.rentBonus}%`,
        color: stats.rentBonus >= 50 ? '#16a34a' : '#dc2626'
      };
    }

    const satCnt = p.satisfiedCount !== undefined ? p.satisfiedCount : 0;
    const totReq = p.totalRequests || 1;
    const goodC = p.goodCombos || 0;
    const badC = p.badCombos || 0;
    const comboParts = [];
    if (goodC > 0) comboParts.push(`良いコンボ ${goodC}件 (+5%×${goodC})`);
    if (badC > 0) comboParts.push(`欠陥・到達不能 ${badC}件 (-20%×${badC})`);
    const comboDesc = comboParts.length > 0 ? comboParts.join(' / ') : '成立コンボなし';

    const optIds = Array.isArray(p.satisfiedOptIds) ? p.satisfiedOptIds : [];
    const optLabels = optIds.map(id => {
      const def = (typeof REQUEST_REGISTRY !== 'undefined' && REQUEST_REGISTRY[id]) ? REQUEST_REGISTRY[id] : { id };
      const cleanName = (def.text || id).replace(/\s*\(満足度\+\d+%\)/g, '').trim();
      const bPct = getOptionalReqBonus(def);
      return `${cleanName}(+${bPct}%)`;
    });

    const rows = [
      primarySatRow,
      {
        label: '必須要望',
        desc: `達成 ${satCnt} / ${totReq}件（全達成で+50%）`,
        val: `+${stats.reqBonus}%`,
        color: satCnt >= totReq ? '#16a34a' : '#d97706'
      },
      {
        label: 'コンボ補正',
        desc: comboDesc,
        val: `${stats.comboBonus >= 0 ? '+' : ''}${stats.comboBonus}%`,
        color: stats.comboBonus > 0 ? '#16a34a' : (stats.comboBonus < 0 ? '#dc2626' : '#64748b')
      }
    ];

    const hasOptOnStage = !!(STAGE && STAGE.optionalRequests && STAGE.optionalRequests.length > 0);
    if (stats.optBonus > 0 || optIds.length > 0 || hasOptOnStage) {
      rows.push({
        label: '任意要望ボーナス',
        desc: optLabels.length > 0 ? optLabels.join('・') : '達成項目なし',
        val: `+${stats.optBonus}%`,
        color: stats.optBonus > 0 ? '#059669' : '#64748b'
      });
    }
    if (stats.conciergeBonus > 0) {
      rows.push({
        label: 'スタッフ接客',
        desc: 'おもてなしコンシェルジュ効果',
        val: `+${stats.conciergeBonus}%`,
        color: '#0284c7'
      });
    }
    if (stats.amenityPenalty > 0) {
      rows.push({
        label: '設備欠陥ペナルティ',
        desc: 'トイレ・浴室などの未設置減点',
        val: `-${stats.amenityPenalty}%`,
        color: '#dc2626'
      });
    }

    if (rowsEl) {
      rowsEl.innerHTML = rows.map(row => `
        <div class="flyer-sat-row">
          <div>
            <div style="font-weight:800; color:#1e293b;">${row.label}</div>
            <div class="flyer-sat-row-sub">${row.desc}</div>
          </div>
          <div class="flyer-sat-row-val" style="color:${row.color};">${row.val}</div>
        </div>
      `).join('');
    }

    if (noteEl) {
      if (stats.satisfaction > 100) {
        noteEl.textContent = `🛡️ 100%を超えているため、入居後 約${stats.barrierMonths}ヶ月間は退去確率0%（退去保証）になります。`;
      } else if (stats.satisfaction === 100) {
        noteEl.textContent = '🛡️ 満足度100%です。維持できれば早期退去のリスクを抑えられます。';
      } else {
        noteEl.textContent = '⚠️ 100%未満だと毎月の退去リスクが発生します。敷地活用率（目標80%以上）や要望・コンボ達成で高められます。';
      }
    }

    modal.style.display = 'flex';
  }

  function closeFlyerSatModal() {
    const modal = document.getElementById('flyer-sat-modal');
    if (modal) modal.style.display = 'none';
  }

  document.getElementById('flyer-clear-badge')?.addEventListener('click', openFlyerSatModal);
  document.getElementById('btn-close-flyer-sat')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    closeFlyerSatModal();
  });
  document.getElementById('btn-close-flyer-sat-x')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    closeFlyerSatModal();
  });
  document.getElementById('flyer-sat-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'flyer-sat-modal') closeFlyerSatModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const m = document.getElementById('flyer-sat-modal');
      if (m && m.style.display !== 'none') closeFlyerSatModal();
    }
  });

  function togglePdBreakdown(key) {
    initAudio();
    playSound('tap');
    const p = window.currentDetailProp;
    if (!p) return;
    if (key === 'sat') {
      const satEl = document.getElementById('pd-sat-breakdown');
      if (satEl) satEl.style.display = (satEl.style.display === 'none') ? 'block' : 'none';
      return;
    }
    if (key === 'maint') {
      const maintEl = document.getElementById('pd-maint-breakdown');
      if (!maintEl) return;
      if (maintEl.style.display !== 'none') {
        maintEl.style.display = 'none';
      } else {
        const stats = calcPropertyStats(p);
        maintEl.innerHTML = getPropertyBreakdownHtml(p, stats, 'maint');
        maintEl.style.display = 'block';
      }
      return;
    }
    const drawer = document.getElementById('pd-breakdown-drawer');
    if (!drawer) return;
    if (window.activePdBreakdownKey === key && drawer.style.display !== 'none') {
      window.activePdBreakdownKey = null;
      drawer.style.display = 'none';
    } else {
      window.activePdBreakdownKey = key;
      const stats = calcPropertyStats(p);
      drawer.innerHTML = getPropertyBreakdownHtml(p, stats, key);
      drawer.style.display = 'block';
    }
  }
  window.togglePdBreakdown = togglePdBreakdown;

  function showPropertyDetail(p) {
    window.currentDetailProp = p;
    window.activePdBreakdownKey = null;
    const pdDrawer = document.getElementById('pd-breakdown-drawer');
    if (pdDrawer) pdDrawer.style.display = 'none';
    const pdSatBreak = document.getElementById('pd-sat-breakdown');
    if (pdSatBreak) pdSatBreak.style.display = 'none';
    const pdMaintBreak = document.getElementById('pd-maint-breakdown');
    if (pdMaintBreak) pdMaintBreak.style.display = 'none';

    const stats = calcPropertyStats(p);
    const rank = getPropertyRank(stats.degRate);
    const rankStyle = getRankBadgeStyle(rank);
    const propNo = p.propertyNo || (p.level !== undefined ? p.level + 1 : 1);

    // 1. ヘッダー + 状態バッジ
    document.getElementById('pd-name').textContent = `物件 No.${propNo}`;
    const rankBadgeEl = document.getElementById('pd-rank-badge');
    if (rankBadgeEl) {
      rankBadgeEl.textContent = `Rank ${rank}`;
      rankBadgeEl.setAttribute('style', `font-size:10px; font-weight:bold; padding:1px 6px; border-radius:4px; ${rankStyle}`);
    }
    document.getElementById('pd-age').textContent = stats.isVacant
      ? `築${stats.buildingAge}ヶ月 (空室中)`
      : `築${stats.buildingAge}ヶ月 (現入居${stats.tenantTenure}ヶ月目)`;

    let tenantBadge = '';
    if (stats.isVacant) {
      tenantBadge = `<span style="display:inline-block; padding:2px 7px; background:rgba(244,63,94,0.2); color:#fda4af; border:1px solid rgba(244,63,94,0.35); border-radius:4px; font-weight:bold;">⚠️ 空室 ${stats.vacantMonths || 1}ヶ月目</span>`;
    } else if (stats.isOriginal) {
      tenantBadge = `<span style="display:inline-block; padding:2px 7px; background:rgba(245,158,11,0.18); color:#fcd34d; border:1px solid rgba(245,158,11,0.35); border-radius:4px;">👤 初代 (${p.clientName || '特注主'})</span>`;
    } else {
      tenantBadge = `<span style="display:inline-block; padding:2px 7px; background:rgba(56,189,248,0.18); color:#93c5fd; border:1px solid rgba(56,189,248,0.35); border-radius:4px;">🌐 2代目以降 (一般入居)</span>`;
    }
    const tenantBadgeEl = document.getElementById('pd-tenant-badge');
    if (tenantBadgeEl) tenantBadgeEl.innerHTML = tenantBadge;
    
    // 図面の描画 (104px サムネイル・略称ラベル付き)
    const canvas = document.getElementById('pd-canvas');
    renderPropertyPlanToCanvas(canvas, p, 104, true);

    // 月次キャッシュフロー
    const rentEl = document.getElementById('pd-rent');
    const maintEl = document.getElementById('pd-maint');
    const netMonthlyEl = document.getElementById('pd-monthly-net');
    const nextRentRow = document.getElementById('pd-next-rent-row');

    if (rentEl) {
      rentEl.textContent = stats.isVacant ? '0.0万' : `+${stats.currentRent.toFixed(1)}万`;
      rentEl.style.color = stats.isVacant ? '#94a3b8' : 'var(--c-emerald)';
    }
    if (maintEl) {
      maintEl.textContent = `-${stats.maintCost.toFixed(1)}万`;
    }
    if (netMonthlyEl) {
      const mNet = stats.netMonthlyProfit;
      netMonthlyEl.textContent = `${mNet >= 0 ? '+' : ''}${mNet.toFixed(1)}万`;
      netMonthlyEl.style.color = mNet >= 0 ? 'var(--c-emerald)' : 'var(--c-rose)';
    }
    if (nextRentRow) {
      if (stats.isVacant) {
        const discountPct = Math.min(40, Math.round((stats.buildingAge / 12) * 8));
        nextRentRow.textContent = `次回募集想定: ${stats.nextRecruitRent.toFixed(1)}万/月 (築年相場 -${discountPct}%)`;
        nextRentRow.style.display = 'block';
      } else {
        nextRentRow.style.display = 'none';
      }
    }
    
    // 満足度
    document.getElementById('pd-sat-val').textContent = `${stats.satisfaction}%`;
    const bar = document.getElementById('pd-sat-bar');
    bar.style.width = `${Math.min(100, Math.max(0, stats.satisfaction))}%`;
    if (stats.satisfaction >= 100) bar.style.background = 'var(--c-emerald)';
    else if (stats.satisfaction >= 60) bar.style.background = 'var(--c-amber)';
    else bar.style.background = 'var(--c-rose)';

    const satSubEl = document.getElementById('pd-sat-sub');
    const remBarrier = (stats.barrierMonths > 0)
      ? Math.max(0, stats.barrierMonths - Math.max(0, stats.tenantTenure - 1))
      : 0;
    if (satSubEl) {
      if (stats.isVacant) {
        satSubEl.textContent = '空室中（募集待ち）';
        satSubEl.style.color = '#fda4af';
      } else if (stats.isOriginal && remBarrier > 0) {
        satSubEl.textContent = `🛡️ 退去保証 残${remBarrier}ヶ月`;
        satSubEl.style.color = '#34d399';
      } else if (!stats.isOriginal && stats.tenantTenure <= 3) {
        satSubEl.textContent = `🛡️ 初期定着 残${Math.max(1, 4 - stats.tenantTenure)}ヶ月`;
        satSubEl.style.color = '#38bdf8';
      } else {
        satSubEl.textContent = stats.isOriginal ? '保証終了・通常判定' : '一般市場基準';
        satSubEl.style.color = '#94a3b8';
      }
    }
    
    const optStr = stats.optBonus > 0 ? ` ＋ 任意 ${stats.optBonus}%` : '';
    const conciergeStr = stats.conciergeBonus > 0 ? ` ＋ 接客 ${stats.conciergeBonus}%` : '';
    const amenityStr = stats.amenityPenalty > 0 ? ` − 設備欠陥 ${stats.amenityPenalty}%` : '';
    const comboOp = (stats.comboBonus >= 0) ? `＋ コンボ ${stats.comboBonus}%` : `− コンボ ${Math.abs(stats.comboBonus)}%`;
    const firstLbl = stats.usesCoverageModel ? '敷地活用' : (stats.isOriginal ? '家賃' : '適正家賃');
    const firstVal = stats.usesCoverageModel ? stats.coverageBonus : stats.rentBonus;
    if (stats.isOriginal) {
      document.getElementById('pd-sat-breakdown').textContent = `満足度内訳: ${firstLbl} ${firstVal}% ＋ 依頼 ${stats.reqBonus}% ${comboOp}${optStr}${conciergeStr}${amenityStr} ＝ ${stats.satisfaction}%`;
    } else {
      document.getElementById('pd-sat-breakdown').textContent = `満足度内訳: ${firstLbl} ${firstVal}% ＋ 標準仕様 ${stats.reqBonus}% ${comboOp}${conciergeStr}${amenityStr} ＝ ${stats.satisfaction}%`;
    }

    // 2. 通算収支・投資回収パネルの更新 (維持費累計 paidMaint を反映)
    const estBaseCost = Math.round(((p.baseRent || 0) * 20) * 10) / 10;
    const isLegacyCost = (p.totalCost === undefined);
    const totalCost = !isLegacyCost ? p.totalCost : estBaseCost;
    const earnedRent = Math.round((p.earnedRent || 0) * 10) / 10;
    const paidMaint = Math.round((p.paidMaint || 0) * 10) / 10;
    const cumCashProfit = Math.round((earnedRent - paidMaint) * 10) / 10;
    const resaleNum = parseFloat(stats.resaleValue) || 0;
    const netIfSold = Math.round((cumCashProfit + resaleNum - totalCost) * 10) / 10;
    const cashRecPct = totalCost > 0 ? Math.floor((cumCashProfit / totalCost) * 100) : 100;

    const elTotalCost = document.getElementById('pd-total-cost');
    if (elTotalCost) elTotalCost.textContent = `-${totalCost.toFixed(1)}万${isLegacyCost ? ' (推定)' : ''}`;

    const elEarned = document.getElementById('pd-earned-rent');
    if (elEarned) elEarned.textContent = `+${earnedRent.toFixed(1)}万`;

    const elPaidMaint = document.getElementById('pd-paid-maint');
    if (elPaidMaint) elPaidMaint.textContent = `-${paidMaint.toFixed(1)}万`;

    const elValTag = document.getElementById('pd-val-tag');
    if (elValTag) {
      if (!stats.canSell) {
        elValTag.textContent = `(🔒残${stats.sellLockRemain}ヶ月)`;
        elValTag.style.color = '#94a3b8';
      } else if (stats.isVacant) {
        elValTag.textContent = `(空室20%引)`;
        elValTag.style.color = '#fda4af';
      } else {
        elValTag.textContent = `(満額)`;
        elValTag.style.color = '#34d399';
      }
    }

    const elCurResale = document.getElementById('pd-cur-resale');
    if (elCurResale) elCurResale.textContent = `${stats.resaleValue}万`;

    const elRoiBadge = document.getElementById('pd-roi-badge');
    if (elRoiBadge) {
      if (cumCashProfit >= totalCost) {
        elRoiBadge.textContent = `🎉 実質回収済 (${cashRecPct}%)`;
        elRoiBadge.style.background = 'rgba(16,185,129,0.2)';
        elRoiBadge.style.color = '#34d399';
      } else {
        elRoiBadge.textContent = `実質回収 ${cashRecPct}%`;
        elRoiBadge.style.background = cumCashProfit < 0 ? 'rgba(244,63,94,0.18)' : 'rgba(56,189,248,0.15)';
        elRoiBadge.style.color = cumCashProfit < 0 ? '#fda4af' : '#38bdf8';
      }
    }

    const elNetProfit = document.getElementById('pd-net-profit');
    if (elNetProfit) {
      elNetProfit.textContent = `${netIfSold >= 0 ? '+' : ''}${netIfSold.toFixed(1)}万`;
      elNetProfit.style.color = netIfSold >= 0 ? 'var(--c-emerald)' : 'var(--c-rose)';
    }
    
    // 3. リスク・劣化速度・担保評価カード
    const riskLabelEl = document.getElementById('pd-risk-label');
    const evictEl = document.getElementById('pd-current-evict');
    const riskSubEl = document.getElementById('pd-risk-sub');
    if (stats.isVacant) {
      if (riskLabelEl) riskLabelEl.textContent = '来月入居率';
      if (evictEl) {
        evictEl.textContent = `${stats.fillChance}%`;
        evictEl.style.color = 'var(--c-emerald)';
      }
      if (riskSubEl) riskSubEl.textContent = `空室${stats.vacantMonths || 1}ヶ月目`;
    } else {
      if (riskLabelEl) riskLabelEl.textContent = '退去率';
      if (evictEl) {
        evictEl.textContent = `${stats.evictRate}%`;
        evictEl.style.color = parseFloat(stats.evictRate) >= 15 ? 'var(--c-rose)' : (parseFloat(stats.evictRate) === 0 ? 'var(--c-emerald)' : 'var(--c-amber)');
      }
      if (riskSubEl) {
        riskSubEl.textContent = (stats.isOriginal && remBarrier > 0) ? `保証残${remBarrier}ヶ月` : `入居${stats.tenantTenure}ヶ月目`;
      }
    }

    const degRateEl = document.getElementById('pd-deg-rate');
    const degSubEl = document.getElementById('pd-deg-sub');
    if (degRateEl) degRateEl.textContent = `+${stats.degRate}%/月`;
    if (degSubEl) degSubEl.textContent = `品質 Rank ${rank}`;

    const colMult = stats.isVacant ? 0.5 : 2.0;
    const colVal = Math.round(resaleNum * colMult * 10) / 10;
    const colEl = document.getElementById('pd-collateral');
    const colSubEl = document.getElementById('pd-collateral-sub');
    if (colEl) colEl.textContent = `+${colVal.toFixed(1)}万`;
    if (colSubEl) colSubEl.textContent = `売価×${colMult.toFixed(1)}倍`;
    
    // 4. コンボ一覧（珍間取り・悪コンボのペナルティ付記）
    const combosEl = document.getElementById('pd-combos');
    if (combosEl) {
      if (p.combosList && p.combosList.length > 0) {
        const comboHtml = p.combosList.map(c => {
          let isNegative = c.bonus < 0;
          let bonusText = (c.bonus > 0 ? '+' : '') + c.bonus + '万';
          if (p.customCombo && p.customCombo.name === c.name) {
            if (stats.isOriginal) {
              bonusText = `+${p.customCombo.customBonus.toFixed(1)}万 (特注)`;
              isNegative = false;
            } else {
              bonusText = `${p.customCombo.normalBonus > 0 ? '+' : ''}${p.customCombo.normalBonus.toFixed(1)}万 (一般化)`;
              if (p.customCombo.isNegativeInversion) isNegative = true;
            }
          }
          const funnyProp = (typeof FUNNY_LAYOUT_PROPS !== 'undefined' && FUNNY_LAYOUT_PROPS[c.name]) ? FUNNY_LAYOUT_PROPS[c.name] : null;
          let effectNote = '';
          if (funnyProp) {
            effectNote = ` <span style="font-size:9.5px; color:#fca5a5;">(劣化+${funnyProp.deg}% / 入居${funnyProp.fill}%)</span>`;
          } else if (isNegative) {
            effectNote = ` <span style="font-size:9.5px; color:#fca5a5;">(満足-20% / 劣化+0.5%)</span>`;
          }
          const badgeColor = isNegative ? 'var(--c-rose)' : (funnyProp ? '#a855f7' : 'var(--c-emerald)');
          const icon = isNegative ? '🚨' : (funnyProp ? '🤪' : '👍');
          return `<div style="margin-bottom:3px; line-height:1.4;"><span style="font-size:9.5px; padding:1px 4px; border-radius:4px; margin-right:4px; color:#fff; background:${badgeColor};">${icon}</span><strong>${c.name}</strong> (${bonusText})${effectNote}</div>`;
        }).join('');
        combosEl.innerHTML = comboHtml;
        combosEl.style.display = 'block';
      } else {
        combosEl.innerHTML = '';
        combosEl.style.display = 'none';
      }
    }
    
    const btnSell = document.getElementById('btn-pd-sell');
    const newBtnSell = btnSell.cloneNode(true);
    const saleTypeLabel = stats.isVacant ? '空室売却 (20%引)' : 'オーナーチェンジ売却 (満額)';
    const saleIcon = stats.isVacant ? 'ph-house-line' : 'ph-handshake';
    if (!stats.canSell) {
      newBtnSell.disabled = true;
      newBtnSell.innerHTML = `<i class="ph-bold ph-lock-key"></i> 売却解禁まであと${stats.sellLockRemain}ヶ月 (査定 <span id="pd-sell-val">${stats.resaleValue}</span>万)`;
      newBtnSell.style.background = '#1e293b';
      newBtnSell.style.color = '#94a3b8';
      newBtnSell.style.borderColor = 'var(--c-border)';
      newBtnSell.style.opacity = '0.7';
      newBtnSell.style.cursor = 'not-allowed';
      btnSell.parentNode.replaceChild(newBtnSell, btnSell);
    } else {
      newBtnSell.disabled = false;
      newBtnSell.style.opacity = '1';
      newBtnSell.style.cursor = 'pointer';
      newBtnSell.innerHTML = `<i class="ph-bold ${saleIcon}"></i> ${saleTypeLabel} (<span id="pd-sell-val">${stats.resaleValue}</span>万)`;
      newBtnSell.style.background = '';
      newBtnSell.style.color = stats.isVacant ? '#fda4af' : 'var(--c-amber-lt)';
      newBtnSell.style.borderColor = 'var(--c-border)';
      btnSell.parentNode.replaceChild(newBtnSell, btnSell);
      let isSellConfirming = false;
      let sellConfirmTimer = null;

      newBtnSell.addEventListener('click', () => {
        initAudio();
        if (!isSellConfirming) {
          isSellConfirming = true;
          playSound('tap');
          const confirmText = stats.isVacant 
            ? `<i class="ph-bold ph-warning"></i> 空室割引で売却する？ (+${stats.resaleValue}万)`
            : `<i class="ph-bold ph-warning"></i> 満額で売却する？ (+${stats.resaleValue}万)`;
          newBtnSell.innerHTML = confirmText;
          newBtnSell.style.background = '#e11d48';
          newBtnSell.style.color = '#ffffff';
          newBtnSell.style.borderColor = '#f43f5e';
          if (sellConfirmTimer) clearTimeout(sellConfirmTimer);
          sellConfirmTimer = setTimeout(() => {
            isSellConfirming = false;
            newBtnSell.innerHTML = `<i class="ph-bold ${saleIcon}"></i> ${saleTypeLabel} (<span id="pd-sell-val">${stats.resaleValue}</span>万)`;
            newBtnSell.style.background = '';
            newBtnSell.style.color = stats.isVacant ? '#fda4af' : 'var(--c-amber-lt)';
            newBtnSell.style.borderColor = 'var(--c-border)';
          }, 3500);
          return;
        }
        if (sellConfirmTimer) clearTimeout(sellConfirmTimer);
        playSound('clear');
        GameState.funds = Math.round((GameState.funds + parseFloat(stats.resaleValue)) * 10) / 10;
        GameState.properties = GameState.properties.filter(x => x.id !== p.id);
        saveGame();
        document.getElementById('prop-detail-modal').style.display = 'none';
        updateHomeUI();
      });
    }
    
    document.getElementById('prop-detail-modal').style.display = 'flex';
  }
  
  // モーダル閉じる
  function closePropDetailModal() {
    initAudio();
    const modal = document.getElementById('prop-detail-modal');
    if (modal) modal.style.display = 'none';
  }
  document.getElementById('btn-close-prop-detail')?.addEventListener('click', closePropDetailModal);
  document.getElementById('prop-detail-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'prop-detail-modal') closePropDetailModal();
  });

  // 間取り図タップで拡大モーダルを開く
  document.getElementById('pd-canvas-wrapper')?.addEventListener('click', () => {
    if (window.currentDetailProp) {
      openPlanViewer(window.currentDetailProp);
    }
  });

  // 間取り拡大モーダル閉じる・画像保存
  document.getElementById('btn-close-plan-viewer')?.addEventListener('click', closePlanViewer);
  document.getElementById('btn-close-plan-viewer-bottom')?.addEventListener('click', closePlanViewer);
  document.getElementById('plan-viewer-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target.id === 'plan-viewer-modal') closePlanViewer();
  });
  function openPropertyShareModal(planCanvas, propObj, isResultPreview, propNo) {
    try {
      let targetGrid = null;
      let stageObj = null;
      let combos = [];
      if (propObj && propObj.propertyGrid) {
        targetGrid = propObj.propertyGrid;
        stageObj = buildMockStageFromProperty(propObj);
        combos = propObj.combosList || [];
      } else if (isResultPreview && typeof grid !== 'undefined' && Array.isArray(grid)) {
        targetGrid = grid;
        stageObj = typeof STAGE !== 'undefined' ? STAGE : null;
        combos = window._lastBuiltCombos || (propObj && propObj.combosList) || [];
      }

      if (targetGrid) {
        currentShareContext = { targetGrid, stageObj, combos, propObj, isResultPreview, propNo };
        const variants = buildShareVariantsForMode(currentShareContext, currentPlanViewMode);
        if (variants) {
          openImageSaveModal(variants, variants.flyer ? 'flyer' : 'plan');
          return;
        }
      }

      if (!planCanvas) return;
      currentShareContext = null;
      const planUrl = planCanvas.toDataURL('image/png');
      let flyerUrl = null;
      if (propObj) {
        const payload = buildFlyerSharePayload(propObj, isResultPreview, propNo);
        const isPixel = (currentPlanViewMode === 'furnished' || currentPlanViewMode === 'vacant') && !!window.PixelRenderer;
        const flyerCanvas = renderFlyerShareCanvas(planCanvas, payload, { isPixel });
        flyerUrl = flyerCanvas.toDataURL('image/png');
      }
      openImageSaveModal({
        flyer: flyerUrl ? { dataUrl: flyerUrl, filename: `madori_flyer_No${propNo}.png` } : null,
        plan:  { dataUrl: planUrl, filename: `madori_No${propNo}.png` }
      }, flyerUrl ? 'flyer' : 'plan');
    } catch (e) {
      console.error('Failed to prepare share image:', e);
    }
  }

  document.getElementById('btn-save-pv-png')?.addEventListener('click', function() {
    const p = window.currentViewerProp || window.currentDetailProp;
    const pNum = p ? (p.propertyNo || (p.level !== undefined ? p.level + 1 : 1)) : 1;
    const pvCanvas = document.getElementById('pv-canvas');
    openPropertyShareModal(pvCanvas, p, false, pNum);
  });
  document.getElementById('btn-save-result-png')?.addEventListener('click', function() {
    const nextNo = (GameState.properties && GameState.properties.length > 0)
      ? Math.max(...GameState.properties.map(x => x.propertyNo || 0)) + 1
      : 1;
    const rc = document.getElementById('result-canvas');
    openPropertyShareModal(rc, window.currentPropertyData, true, nextNo);
  });

  /* ============================================================
     COMPANY UPGRADES, BANK LOAN & STAFF MODAL UI
  ============================================================ */
  let dismissConfirmTimer = null;
  window.dismissConfirmingStaffId = null;
  window.activeDeckSubTab = window.activeDeckSubTab || 'edit';
  let upgradeFeedbackTimer = null;

  function setDeckSubTab(tab) {
    initAudio();
    playSound('tap');
    window.activeDeckSubTab = (tab === 'rd') ? 'rd' : 'edit';
    window.activeDeckEditingSlot = null;
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(true);
    }
    const sc = document.getElementById('upg-scroll-content');
    if (sc) sc.scrollTop = 0;
    renderCompanyUpgradeUI();
  }
  window.setDeckSubTab = setDeckSubTab;

  function showUpgradeFeedback(msg, color = 'var(--c-emerald)') {
    const fb = document.getElementById('upg-feedback-banner');
    if (!fb) return;
    const isRose = (color === 'var(--c-rose)');
    const isAmber = (color === 'var(--c-amber)' || color === 'var(--c-amber-lt)');
    const isMuted = (color === 'var(--c-text2)');
    const fgColor = isRose ? '#fda4af' : (isAmber ? '#fde047' : (isMuted ? '#cbd5e1' : '#6ee7b7'));
    const borderCol = isRose ? 'rgba(244,63,94,0.65)' : (isAmber ? 'rgba(251,191,36,0.6)' : (isMuted ? 'rgba(148,163,184,0.4)' : 'rgba(16,185,129,0.6)'));
    fb.textContent = msg;
    fb.style.color = fgColor;
    fb.style.border = `1px solid ${borderCol}`;
    fb.classList.add('is-visible');
    if (upgradeFeedbackTimer) clearTimeout(upgradeFeedbackTimer);
    upgradeFeedbackTimer = setTimeout(() => {
      fb.classList.remove('is-visible');
    }, isRose ? 3600 : 2400);
  }

  function switchUpgradeTab(tab) {
    const hadDismissConfirm = Boolean(window.dismissConfirmingStaffId);
    window.dismissConfirmingStaffId = null;
    if (dismissConfirmTimer) {
      clearTimeout(dismissConfirmTimer);
      dismissConfirmTimer = null;
    }
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(false);
    }
    if (hadDismissConfirm) renderCompanyUpgradeUI();
    const tabCo = document.getElementById('tab-upg-company');
    const tabDk = document.getElementById('tab-upg-deck');
    const tabSt = document.getElementById('tab-upg-staff');
    const tabBk = document.getElementById('tab-upg-bank');
    const viewCo = document.getElementById('upg-view-company');
    const viewDk = document.getElementById('upg-view-deck');
    const viewSt = document.getElementById('upg-view-staff');
    const viewBk = document.getElementById('upg-view-bank');
    if (!tabCo || !tabSt || !viewCo || !viewSt) return;

    tabCo.className = tab === 'company' ? 'btn btn-primary' : 'btn btn-slate';
    if (tabDk) tabDk.className = tab === 'deck' ? 'btn btn-primary' : 'btn btn-slate';
    tabSt.className = tab === 'staff'   ? 'btn btn-primary' : 'btn btn-slate';
    if (tabBk) tabBk.className = tab === 'bank' ? 'btn btn-primary' : 'btn btn-slate';

    viewCo.style.display = tab === 'company' ? 'block' : 'none';
    if (viewDk) viewDk.style.display = tab === 'deck' ? 'block' : 'none';
    viewSt.style.display = tab === 'staff'   ? 'block' : 'none';
    if (viewBk) viewBk.style.display = tab === 'bank' ? 'block' : 'none';

    const helpUpgBtn = document.getElementById('btn-help-upgrade');
    const helpUpgLbl = document.getElementById('btn-help-upgrade-label');
    if (helpUpgBtn && helpUpgLbl) {
      const map = {
        company: { tab: 'company', card: 'wiki-card-office', label: '強化・設備の仕様' },
        deck:    { tab: 'deck',    card: 'wiki-card-deck-struct', label: 'デッキ・手札の仕様' },
        staff:   { tab: 'company', card: 'wiki-card-staff',  label: '人事・採用の仕様' },
        bank:    { tab: 'company', card: 'wiki-card-bank',   label: '融資・返済の仕様' }
      };
      const cfg = map[tab] || map.company;
      helpUpgBtn.dataset.helpTab = cfg.tab;
      helpUpgBtn.dataset.helpCard = cfg.card;
      helpUpgLbl.textContent = cfg.label;
    }
  }

  function openCompanyUpgradeModal(initialTab = 'company') {
    initAudio();
    switchUpgradeTab(initialTab);
    renderCompanyUpgradeUI();
    const modal = document.getElementById('company-upgrade-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeCompanyUpgradeModal() {
    initAudio();
    const modal = document.getElementById('company-upgrade-modal');
    if (modal) modal.style.display = 'none';
    window.dismissConfirmingStaffId = null;
    if (dismissConfirmTimer) clearTimeout(dismissConfirmTimer);
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(true);
    }
    const fb = document.getElementById('upg-feedback-banner');
    if (fb) fb.classList.remove('is-visible');
    updateHomeUI();
    if (typeof STAGE !== 'undefined' && STAGE && typeof DXDeck !== 'undefined' && typeof DXDeck.renderMissionDeckPanel === 'function') {
      if (document.getElementById('screen-mission')?.classList.contains('active')) {
        DXDeck.renderMissionDeckPanel(STAGE);
      }
    }
  }
  window.openCompanyUpgradeModal = openCompanyUpgradeModal;
  window.closeCompanyUpgradeModal = closeCompanyUpgradeModal;

  function renderCompanyUpgradeUI() {
    ensureDeckState();
    const scrollEl = document.getElementById('upg-scroll-content');
    const upgScrollState = (typeof DXDeck !== 'undefined' && typeof DXDeck.captureScrollState === 'function')
      ? DXDeck.captureScrollState(scrollEl)
      : { top: scrollEl ? scrollEl.scrollTop : 0, h: {} };
    const isArmed = (k) => (typeof DXDeck !== 'undefined' && typeof DXDeck.isConfirming === 'function' && DXDeck.isConfirming(k));
    const co = GameState.company;
    if (co.debt === undefined) co.debt = 0;
    if (!co.features) co.features = { freeFlip: false, extraRerolls: 0, extraAttempts: 0 };
    if (!co.hiredStaff) co.hiredStaff = [];

    // Header values
    const fundsEl = document.getElementById('upg-current-funds');
    if (fundsEl) fundsEl.textContent = `${GameState.funds.toFixed(1)}万`;
    const debtEl = document.getElementById('upg-current-debt');
    if (debtEl) {
      const bankD = co.debt || 0;
      const emergD = co.emergencyDebt || 0;
      const totalD = Math.round((bankD + emergD) * 10) / 10;
      debtEl.textContent = emergD > 0 ? `${totalD.toFixed(1)}万 (街金${emergD.toFixed(1)}万)` : `${totalD.toFixed(1)}万`;
    }

    const maxSlots = getMaxStaffSlots();
    const hiredCount = co.hiredStaff ? co.hiredStaff.length : 0;
    const tabBadge = document.getElementById('upg-staff-count-tab');
    if (tabBadge) tabBadge.textContent = `${hiredCount}/${maxSlots}`;
    const deckTabBadge = document.getElementById('upg-deck-count-tab');
    if (deckTabBadge) deckTabBadge.textContent = `${getActiveDeckPieceIds().length}`;

    const curOfficeLv = co.officeLevel || 0;
    const curOfficeDef = UPGRADE_CONFIG.office[curOfficeLv] || UPGRADE_CONFIG.office[0];

    /* --- 1. 本社オフィス・会社規模カード (タウンホール) --- */
    const cardOffice = document.getElementById('upg-card-office');
    if (cardOffice) {
      const curLv = curOfficeLv;
      const curDef = curOfficeDef;
      const isMax = curLv >= UPGRADE_CONFIG.office.length - 1;
      const nextDef = !isMax ? UPGRADE_CONFIG.office[curLv + 1] : null;
      const stats = getLifetimeStats();

      let nextHtml = '';
      if (isMax) {
        nextHtml = (window.DXCompetition && typeof window.DXCompetition.renderRank5GoalHtml === 'function')
          ? window.DXCompetition.renderRank5GoalHtml(GameState)
          : `
          <div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:10px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">
            ★ 本社自社ビル完成（最高ランク到達済み）
          </div>
        `;
      } else {
        const effCost = getOfficeUpgradeCost(curLv + 1);
        const discountTotal = nextDef.basePrice - effCost;
        const canAfford = GameState.funds >= effCost;

        let missionsHtml = '';
        nextDef.missions.forEach(m => {
          let currentVal = 0;
          if (m.type === 'cleared') currentVal = stats.cleared;
          else if (m.type === 'netCombos') currentVal = stats.netCombos;
          else if (m.type === 'earnedRent') currentVal = stats.earnedRent;

          const isDone = currentVal >= m.target;
          const pct = Math.min(100, Math.max(0, Math.round((Math.max(0, currentVal) / m.target) * 100)));
          const displayVal = (m.type === 'earnedRent') ? currentVal.toFixed(1) : currentVal;

          missionsHtml += `
            <div style="margin-top:6px; padding:6px 8px; border-radius:6px; background:${isDone ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.03)'}; border:1px solid ${isDone ? 'rgba(16,185,129,0.35)' : 'rgba(255,255,255,0.08)'};">
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px;">
                <div style="display:flex; align-items:center; gap:5px;">
                  <span style="font-size:12px;">${isDone ? '✅' : '⬜'}</span>
                  <strong style="color:${isDone ? '#86efac' : 'var(--c-text)'};">${m.label}</strong>
                  <span style="color:var(--c-text3); font-size:10px;">(${displayVal} / ${m.target}${m.unit})</span>
                </div>
                <span style="font-size:10px; font-weight:bold; color:${isDone ? '#34d399' : '#f59e0b'};">
                  ${isDone ? `達成済 -${m.discount}万` : `達成で -${m.discount}万`}
                </span>
              </div>
              ${!isDone ? `
                <div style="margin-top:4px; height:4px; border-radius:2px; background:rgba(255,255,255,0.1); overflow:hidden;">
                  <div style="height:100%; width:${pct}%; background:#f59e0b; border-radius:2px;"></div>
                </div>
              ` : ''}
            </div>
          `;
        });

        const nextCapNum = UPGRADE_CONFIG.capacity[nextDef.maxCapacityLevel]?.capacity || 4;
        const nextPresetCnt = (typeof DXDeck !== 'undefined' && DXDeck.getMaxPresetCount) ? DXDeck.getMaxPresetCount(nextDef.level) : (2 + nextDef.level);
        const compGate = window.DXCompetition ? window.DXCompetition.getOfficeUpgradeGate(curLv + 1, GameState) : { unlocked: true };
        const canUpgradeOffice = canAfford && compGate.unlocked;
        const gateHtml = window.DXCompetition ? window.DXCompetition.renderOfficeGateHtml(curLv + 1, GameState) : '';
        nextHtml = `
          <div style="background:rgba(15,23,42,0.45); padding:10px; border-radius:6px; border:1px dashed rgba(255,255,255,0.15); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <span style="font-size:12px; color:#fde047; font-weight:bold;">
                次: Rank ${nextDef.level + 1} ${nextDef.name}
              </span>
              <span style="font-size:11px; color:var(--c-text2);">
                定価: <s>${nextDef.basePrice}万</s>
              </span>
            </div>
            <div style="font-size:10px; color:var(--c-text2); line-height:1.4; margin-bottom:6px;">
              ${nextDef.desc}（デスク${nextDef.maxDesks}席 / 管理${nextCapNum}棟 / プリセット${nextPresetCnt}枠 / 運営費 <strong>月${nextDef.monthlyCost || 0}万</strong>）
            </div>
            ${gateHtml}
            <div style="font-size:10.5px; font-weight:bold; color:#cbd5e1; margin-top:6px;">
              🎯 実績値引:
            </div>
            ${missionsHtml}

            <div style="display:flex; justify-content:space-between; align-items:baseline; margin-top:8px; padding-top:6px; border-top:1px dashed rgba(255,255,255,0.12);">
              <span style="font-size:11px; color:var(--c-text2);">移転費用（${discountTotal > 0 ? `値引 -${discountTotal}万` : '定価'}）:</span>
              <span style="font-size:15px; font-weight:900; color:${canAfford ? 'var(--c-emerald)' : 'var(--c-rose)'};">
                ${effCost} <span style="font-size:11px; font-weight:normal;">万円</span>
                ${effCost === nextDef.minPrice ? '<span style="font-size:10px; color:#34d399; font-weight:bold;"> (底値!)</span>' : ''}
              </span>
            </div>
          </div>

          <button class="btn ${compGate.trialLocked ? 'btn-slate' : (isArmed('upg:office') ? 'btn-confirm-armed' : (canUpgradeOffice ? 'btn-primary' : 'btn-slate'))}" ${(canUpgradeOffice || compGate.trialLocked) ? '' : 'disabled'} onclick="buyCompanyUpgrade('office')" style="width:100%; padding:10px; font-size:12px; font-weight:bold; cursor:${(canUpgradeOffice || compGate.trialLocked) ? 'pointer' : 'not-allowed'}; opacity:${(canUpgradeOffice || compGate.trialLocked) ? '1' : '0.55'}; ${compGate.trialLocked ? 'border-color:#f59e0b; color:#fde047;' : ''} justify-content:center; gap:6px;">
            ${compGate.trialLocked ? '👑 完全版で Rank 4〜5 へ移転' : `<i class="ph-bold ph-buildings"></i> ${!compGate.unlocked ? '🔒 昇格必須条件 未達成' : (isArmed('upg:office') ? `⚠️ もう一度押して確定 (-${effCost}万)` : `Rank ${nextDef.level + 1} ${nextDef.name} へ移転（${effCost}万）`)}`}
          </button>
        `;
      }

      const curCapNum = UPGRADE_CONFIG.capacity[curDef.maxCapacityLevel]?.capacity || 4;
      const curPresetCnt = (typeof DXDeck !== 'undefined' && DXDeck.getMaxPresetCount) ? DXDeck.getMaxPresetCount(curDef.level) : (2 + (curDef.level || 0));
      cardOffice.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:20px;">🏢</span>
            <div>
              <div style="font-size:14px; font-weight:bold; color:var(--c-text);">本社オフィス</div>
            </div>
          </div>
          <span style="font-size:10px; font-weight:bold; padding:2px 8px; border-radius:4px; background:rgba(245,158,11,0.18); border:1px solid rgba(245,158,11,0.35); color:#fcd34d;">
            Rank ${curDef.level + 1} ${curDef.name}
          </span>
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-bottom:8px; line-height:1.4;">
          上限: デスク <strong>${curDef.maxDesks}席</strong> / 管理 <strong>${curCapNum}棟</strong> / プリセット <strong>${curPresetCnt}枠</strong> / 運営費 <strong style="color:${(curDef.monthlyCost || 0) > 0 ? '#fb7185' : '#34d399'};">月${curDef.monthlyCost || 0}万</strong>
        </div>
        ${nextHtml}
        ${(window.DXDifficulty && window.DXDifficulty.isTrialEdition && window.DXDifficulty.isTrialEdition() && curLv >= 2) ? `<button type="button" class="btn btn-slate" onclick="window.DXDifficulty && window.DXDifficulty.openTrialClearModal && window.DXDifficulty.openTrialClearModal()" style="width:100%; margin-top:6px; padding:7px 10px; font-size:11px; font-weight:bold; border-color:#10b981; color:#6ee7b7; justify-content:center; gap:6px;"><i class="ph-bold ph-confetti"></i> 体験版クリア記念・完全版引き継ぎ案内</button>` : ''}
      `;
    }

    /* --- 2. 執務デスク増設カード (スタッフ枠) --- */
    const cardDesks = document.getElementById('upg-card-desks');
    if (cardDesks) {
      const curDesks = co.deskCount || 0;
      const maxDesksForOffice = curOfficeDef.maxDesks;
      const isMaxOverall = curDesks >= UPGRADE_CONFIG.desks.length;
      const isLockedByOffice = !isMaxOverall && (curDesks >= maxDesksForOffice);
      const nextDeskDef = !isMaxOverall ? UPGRADE_CONFIG.desks[curDesks] : null;
      const canAfford = nextDeskDef && !isLockedByOffice && GameState.funds >= nextDeskDef.cost;

      let actionHtml = '';
      if (isMaxOverall) {
        actionHtml = `<div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:8px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">★ デスク最大（4席）増設済み</div>`;
      } else if (isLockedByOffice) {
        actionHtml = `
          <div style="font-size:11px; color:#f59e0b; padding:8px; background:rgba(245,158,11,0.1); border-radius:6px; border:1px solid rgba(245,158,11,0.25); margin-bottom:8px; line-height:1.4;">
            <i class="ph-bold ph-lock"></i> オフィス移転で解放（上限 ${maxDesksForOffice}席）
          </div>
          <button class="btn btn-slate" disabled style="width:100%; padding:9px; font-size:12px; font-weight:bold; opacity:0.5; justify-content:center; gap:6px; cursor:not-allowed;">
            <i class="ph-bold ph-lock-key"></i> 事務所移転で解放
          </button>
        `;
      } else {
        actionHtml = `
          <div style="background:rgba(15,23,42,0.45); padding:8px 10px; border-radius:6px; border:1px dashed rgba(255,255,255,0.12); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:11px; color:#fde047; font-weight:bold;">次: ${nextDeskDef.name} (雇用枠 ${curDesks + 1}席)</span>
              <span style="font-size:11px; color:var(--c-emerald); font-weight:bold;">費用: ${nextDeskDef.cost}万</span>
            </div>
          </div>
          <button class="btn ${isArmed('upg:desk') ? 'btn-confirm-armed' : (canAfford ? 'btn-primary' : 'btn-slate')}" ${canAfford ? '' : 'disabled'} onclick="buyCompanyUpgrade('desk')" style="width:100%; padding:9px; font-size:12px; font-weight:bold; cursor:${canAfford ? 'pointer' : 'not-allowed'}; opacity:${canAfford ? '1' : '0.55'}; justify-content:center; gap:6px;">
            <i class="ph-bold ph-armchair"></i> ${isArmed('upg:desk') ? `⚠️ もう一度押して確定 (-${nextDeskDef.cost}万)` : `デスク増設（${nextDeskDef.cost}万）`}
          </button>
        `;
      }

      cardDesks.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:18px;">🪑</span>
            <div>
              <div style="font-size:14px; font-weight:bold; color:var(--c-text);">執務デスク</div>
            </div>
          </div>
          <span style="font-size:10px; font-weight:bold; padding:2px 8px; border-radius:4px; background:rgba(59,130,246,0.18); border:1px solid rgba(59,130,246,0.35); color:#93c5fd;">
            現在: ${curDesks}席 / 上限 ${maxDesksForOffice}席
          </span>
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-bottom:8px;">
          着席 <strong>${co.hiredStaff?.length || 0}名</strong> / 空き ${Math.max(0, curDesks - (co.hiredStaff?.length || 0))}席
        </div>
        ${actionHtml}
      `;
    }

    /* --- 3. 管理システム導入カード (管理戸数キャパシティ) --- */
    const cardCapacity = document.getElementById('upg-card-capacity');
    if (cardCapacity) {
      const curCapLv = co.capacityLevel || 0;
      const curCapDef = UPGRADE_CONFIG.capacity[curCapLv] || UPGRADE_CONFIG.capacity[0];
      const maxCapLvForOffice = curOfficeDef.maxCapacityLevel;
      const isMaxOverall = curCapLv >= UPGRADE_CONFIG.capacity.length - 1;
      const isLockedByOffice = !isMaxOverall && (curCapLv >= maxCapLvForOffice);
      const nextCapDef = !isMaxOverall ? UPGRADE_CONFIG.capacity[curCapLv + 1] : null;
      const canAfford = nextCapDef && !isLockedByOffice && GameState.funds >= nextCapDef.cost;

      let actionHtml = '';
      if (isMaxOverall) {
        actionHtml = `<div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:8px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">★ 最高管理システム（自社管理センター 22棟）導入済み</div>`;
      } else if (isLockedByOffice) {
        actionHtml = `
          <div style="font-size:11px; color:#f59e0b; padding:8px; background:rgba(245,158,11,0.1); border-radius:6px; border:1px solid rgba(245,158,11,0.25); margin-bottom:8px; line-height:1.4;">
            <i class="ph-bold ph-lock"></i> オフィス移転で解放（上限 Lv.${maxCapLvForOffice}）
          </div>
          <button class="btn btn-slate" disabled style="width:100%; padding:9px; font-size:12px; font-weight:bold; opacity:0.5; justify-content:center; gap:6px; cursor:not-allowed;">
            <i class="ph-bold ph-lock-key"></i> 事務所移転で解放
          </button>
        `;
      } else {
        actionHtml = `
          <div style="background:rgba(15,23,42,0.45); padding:8px 10px; border-radius:6px; border:1px dashed rgba(255,255,255,0.12); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:11px; color:#fde047; font-weight:bold;">次: ${nextCapDef.name} (管理 ${nextCapDef.capacity}棟)</span>
              <span style="font-size:11px; color:var(--c-emerald); font-weight:bold;">費用: ${nextCapDef.cost}万</span>
            </div>
            <div style="font-size:10px; color:var(--c-text2); margin-top:2px;">${nextCapDef.desc}</div>
          </div>
          <button class="btn ${isArmed('upg:capacity') ? 'btn-confirm-armed' : (canAfford ? 'btn-primary' : 'btn-slate')}" ${canAfford ? '' : 'disabled'} onclick="buyCompanyUpgrade('capacity')" style="width:100%; padding:9px; font-size:12px; font-weight:bold; cursor:${canAfford ? 'pointer' : 'not-allowed'}; opacity:${canAfford ? '1' : '0.55'}; justify-content:center; gap:6px;">
            <i class="ph-bold ph-hard-drives"></i> ${isArmed('upg:capacity') ? `⚠️ もう一度押して確定 (-${nextCapDef.cost}万)` : `${nextCapDef.name}導入（${nextCapDef.cost}万）`}
          </button>
        `;
      }

      const maxPropCap = getMaxPropertyCapacity();
      const activeProps = getActivePropertyCount();
      cardCapacity.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:18px;">📂</span>
            <div>
              <div style="font-size:14px; font-weight:bold; color:var(--c-text);">管理枠</div>
            </div>
          </div>
          <span style="font-size:10px; font-weight:bold; padding:2px 8px; border-radius:4px; background:rgba(16,185,129,0.18); border:1px solid rgba(16,185,129,0.35); color:#86efac;">
            ${curCapDef.name}
          </span>
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-bottom:8px;">
          現在: <strong>${activeProps} / ${maxPropCap}棟</strong> (基本${curCapDef.capacity}棟)
        </div>
        ${actionHtml}
      `;
    }

    /* --- 4. 営業力強化カード --- */
    const cardSales = document.getElementById('upg-card-sales');
    if (cardSales) {
      const curLv = co.salesLevel || 1;
      const curDef = UPGRADE_CONFIG.sales[curLv - 1] || UPGRADE_CONFIG.sales[0];
      const isMax = curLv >= UPGRADE_CONFIG.sales.length;
      const nextDef = !isMax ? UPGRADE_CONFIG.sales[curLv] : null;
      const maxSalesForOffice = curOfficeDef.maxSalesLevel;
      const isLockedByOffice = !isMax && (curLv >= maxSalesForOffice);
      const canAfford = nextDef && !isLockedByOffice && GameState.funds >= nextDef.cost;

      let actionHtml = '';
      if (isMax) {
        actionHtml = `<div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:8px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">★ 最大レベル（成約家賃 +25%）到達済み</div>`;
      } else if (isLockedByOffice) {
        actionHtml = `
          <div style="font-size:11px; color:#f59e0b; padding:8px; background:rgba(245,158,11,0.1); border-radius:6px; border:1px solid rgba(245,158,11,0.25); margin-bottom:8px; line-height:1.4;">
            <i class="ph-bold ph-lock"></i> オフィス移転で解放（上限 Lv.${maxSalesForOffice}）
          </div>
          <button class="btn btn-slate" disabled style="width:100%; padding:9px; font-size:12px; font-weight:bold; opacity:0.5; justify-content:center; gap:6px; cursor:not-allowed;">
            <i class="ph-bold ph-lock-key"></i> 事務所移転で解放
          </button>
        `;
      } else {
        actionHtml = `
          <div style="background:rgba(15,23,42,0.45); padding:8px 10px; border-radius:6px; border:1px dashed rgba(255,255,255,0.12); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:11px; color:#fde047; font-weight:bold;">次: Lv.${nextDef.level} ${nextDef.name}</span>
              <span style="font-size:11px; color:var(--c-emerald); font-weight:bold;">費用: ${nextDef.cost}万</span>
            </div>
            <div style="font-size:10px; color:var(--c-text2); margin-top:2px;">${nextDef.desc}</div>
          </div>
          <button class="btn ${isArmed('upg:sales') ? 'btn-confirm-armed' : (canAfford ? 'btn-primary' : 'btn-slate')}" ${canAfford ? '' : 'disabled'} onclick="buyCompanyUpgrade('sales')" style="width:100%; padding:9px; font-size:12px; font-weight:bold; cursor:${canAfford ? 'pointer' : 'not-allowed'}; opacity:${canAfford ? '1' : '0.55'}; justify-content:center; gap:6px;">
            <i class="ph-bold ph-arrow-circle-up"></i> ${isArmed('upg:sales') ? `⚠️ もう一度押して確定 (-${nextDef.cost}万)` : `Lv.${nextDef.level} へ強化（${nextDef.cost}万）`}
          </button>
        `;
      }

      cardSales.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:18px;">💼</span>
            <div>
              <div style="font-size:14px; font-weight:bold; color:var(--c-text);">営業力</div>
            </div>
          </div>
          <span style="font-size:10px; font-weight:bold; padding:2px 8px; border-radius:4px; background:rgba(59,130,246,0.18); border:1px solid rgba(59,130,246,0.35); color:#93c5fd;">
            Lv.${curDef.level} ${curDef.name}
          </span>
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-bottom:8px;">
          現在: <strong>成約家賃 +${Math.round((curDef.mult - 1) * 100)}%</strong>
        </div>
        ${actionHtml}
      `;
    }

    /* --- 5. ブランド力・知名度カード --- */
    const cardBrand = document.getElementById('upg-card-brand');
    if (cardBrand) {
      const curLv = co.brandLevel || 1;
      const curDef = UPGRADE_CONFIG.brand[curLv - 1] || UPGRADE_CONFIG.brand[0];
      const isMax = curLv >= UPGRADE_CONFIG.brand.length;
      const nextDef = !isMax ? UPGRADE_CONFIG.brand[curLv] : null;
      const maxBrandForOffice = curOfficeDef.maxBrandLevel;
      const isLockedByOffice = !isMax && (curLv >= maxBrandForOffice);
      const canAfford = nextDef && !isLockedByOffice && GameState.funds >= nextDef.cost;

      let actionHtml = '';
      if (isMax) {
        actionHtml = `<div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:8px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">★ 最高プレステージ到達済み</div>`;
      } else if (isLockedByOffice) {
        actionHtml = `
          <div style="font-size:11px; color:#f59e0b; padding:8px; background:rgba(245,158,11,0.1); border-radius:6px; border:1px solid rgba(245,158,11,0.25); margin-bottom:8px; line-height:1.4;">
            <i class="ph-bold ph-lock"></i> オフィス移転で解放（上限 Lv.${maxBrandForOffice}）
          </div>
          <button class="btn btn-slate" disabled style="width:100%; padding:9px; font-size:12px; font-weight:bold; opacity:0.5; justify-content:center; gap:6px; cursor:not-allowed;">
            <i class="ph-bold ph-lock-key"></i> 事務所移転で解放
          </button>
        `;
      } else {
        actionHtml = `
          <div style="background:rgba(15,23,42,0.45); padding:8px 10px; border-radius:6px; border:1px dashed rgba(255,255,255,0.12); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:11px; color:#fde047; font-weight:bold;">次: Lv.${nextDef.level} ${nextDef.name}</span>
              <span style="font-size:11px; color:var(--c-emerald); font-weight:bold;">費用: ${nextDef.cost}万</span>
            </div>
            <div style="font-size:10px; color:var(--c-text2); margin-top:2px;">${nextDef.desc}</div>
          </div>
          <button class="btn ${isArmed('upg:brand') ? 'btn-confirm-armed' : (canAfford ? 'btn-primary' : 'btn-slate')}" ${canAfford ? '' : 'disabled'} onclick="buyCompanyUpgrade('brand')" style="width:100%; padding:9px; font-size:12px; font-weight:bold; cursor:${canAfford ? 'pointer' : 'not-allowed'}; opacity:${canAfford ? '1' : '0.55'}; justify-content:center; gap:6px;">
            <i class="ph-bold ph-arrow-circle-up"></i> ${isArmed('upg:brand') ? `⚠️ もう一度押して確定 (-${nextDef.cost}万)` : `Lv.${nextDef.level} へ強化（${nextDef.cost}万）`}
          </button>
        `;
      }

      cardBrand.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:18px;">📢</span>
            <div>
              <div style="font-size:14px; font-weight:bold; color:var(--c-text);">知名度</div>
            </div>
          </div>
          <span style="font-size:10px; font-weight:bold; padding:2px 8px; border-radius:4px; background:rgba(168,85,247,0.18); border:1px solid rgba(168,85,247,0.35); color:#d8b4fe;">
            Lv.${curDef.level} ${curDef.name}
          </span>
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-bottom:8px;">
          客層: <strong>${curDef.desc}</strong>
        </div>
        ${actionHtml}
      `;
    }

    /* --- 6. 設備投資カード（段階強化・オフィス連動） --- */
    const cardFeat = document.getElementById('upg-card-features');
    if (cardFeat) {
      let featListHtml = '';
      const featKeys = ['handSize', 'freeFlip', 'extraRerolls', 'extraAttempts'];

      featKeys.forEach(key => {
        const featGroup = UPGRADE_CONFIG.features[key];
        if (!featGroup || !featGroup.levels) return;
        const curLv = getFeatureLevel(key);
        const maxLv = featGroup.levels.length - 1;
        const isMax = curLv >= maxLv;
        const curLvDef = featGroup.levels[curLv] || featGroup.levels[0];
        const nextLvDef = !isMax ? featGroup.levels[curLv + 1] : null;
        const reqOfficeLv = nextLvDef ? (nextLvDef.reqOfficeLevel || 0) : 0;
        const reqOfficeDef = UPGRADE_CONFIG.office[reqOfficeLv] || UPGRADE_CONFIG.office[0];
        const isLockedByOffice = !isMax && (curOfficeLv < reqOfficeLv);
        const canAfford = nextLvDef && !isLockedByOffice && GameState.funds >= nextLvDef.cost;

        let statusBadge = '';
        if (isMax) {
          statusBadge = `<span style="font-size:9.5px; font-weight:bold; padding:2px 7px; border-radius:4px; background:rgba(16,185,129,0.2); border:1px solid rgba(16,185,129,0.4); color:#34d399;">Lv.${curLv} MAX</span>`;
        } else if (curLv > 0) {
          statusBadge = `<span style="font-size:9.5px; font-weight:bold; padding:2px 7px; border-radius:4px; background:rgba(245,158,11,0.18); border:1px solid rgba(245,158,11,0.35); color:#fcd34d;">Lv.${curLv}/${maxLv} (${curLvDef.name})</span>`;
        } else {
          statusBadge = `<span style="font-size:9.5px; font-weight:bold; padding:2px 7px; border-radius:4px; background:rgba(148,163,184,0.15); border:1px solid rgba(148,163,184,0.3); color:#94a3b8;">未導入 (Lv.0/${maxLv})</span>`;
        }

        let bottomAction = '';
        if (isMax) {
          bottomAction = `<div style="font-size:10.5px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:6px; background:rgba(16,185,129,0.1); border-radius:5px; border:1px solid rgba(16,185,129,0.25); margin-top:6px;">★ 最大レベル（${curLvDef.name}）導入済み</div>`;
        } else if (isLockedByOffice) {
          bottomAction = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; padding:6px 8px; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); border-radius:5px; gap:8px;">
              <div style="font-size:10px; color:#fcd34d; line-height:1.35;">
                <div><strong>次: Lv.${nextLvDef.level} ${nextLvDef.name}</strong>（${nextLvDef.cost}万）</div>
                <div style="color:var(--c-text2); font-size:9.5px;">${nextLvDef.desc}</div>
                <div style="color:#f59e0b; margin-top:2px;"><i class="ph-bold ph-lock"></i> 要: Rank ${reqOfficeLv + 1} ${reqOfficeDef.name}</div>
              </div>
              <button class="btn btn-slate" disabled style="padding:6px 10px; font-size:10.5px; font-weight:bold; opacity:0.5; cursor:not-allowed; white-space:nowrap;">
                <i class="ph-bold ph-lock-key"></i> 移転で解放
              </button>
            </div>
          `;
        } else {
          bottomAction = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; padding:6px 8px; background:rgba(15,23,42,0.55); border:1px dashed rgba(255,255,255,0.14); border-radius:5px; gap:8px;">
              <div style="font-size:10px; line-height:1.35;">
                <div style="color:#fde047; font-weight:bold;">次: Lv.${nextLvDef.level} ${nextLvDef.name}</div>
                <div style="color:var(--c-text2); font-size:9.5px;">${nextLvDef.desc}</div>
              </div>
              <button class="btn ${isArmed(`upg:feature:${key}`) ? 'btn-confirm-armed' : (canAfford ? 'btn-primary' : 'btn-slate')}" ${canAfford ? '' : 'disabled'} onclick="buyCompanyUpgrade('feature', '${key}')" style="padding:7px 11px; font-size:11px; font-weight:bold; cursor:${canAfford ? 'pointer' : 'not-allowed'}; opacity:${canAfford ? '1' : '0.55'}; white-space:nowrap;">
                ${isArmed(`upg:feature:${key}`) ? `⚠️ 確定 (-${nextLvDef.cost}万)` : `Lv.${nextLvDef.level} 導入 (${nextLvDef.cost}万)`}
              </button>
            </div>
          `;
        }

        featListHtml += `
          <div style="padding:9px 10px; background:rgba(15,23,42,0.45); border-radius:6px; border:1px solid rgba(255,255,255,0.08); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div style="display:flex; align-items:center; gap:6px;">
                <i class="ph-bold ${featGroup.icon}" style="color:var(--c-amber); font-size:15px;"></i>
                <span style="font-size:12.5px; font-weight:bold; color:var(--c-text);">${featGroup.name}</span>
              </div>
              ${statusBadge}
            </div>
            <div style="font-size:10.5px; color:#cbd5e1; margin-top:4px;">
              現在: <strong>${curLvDef.desc}</strong>
            </div>
            ${bottomAction}
          </div>
        `;
      });

      cardFeat.innerHTML = `
        <div style="font-size:13px; font-weight:bold; color:var(--c-text); margin-bottom:8px; display:flex; align-items:center; gap:6px;">
          <i class="ph-bold ph-wrench" style="color:var(--c-amber);"></i> 設備投資（段階強化・永続設計バフ）
        </div>
        ${featListHtml}
      `;
    }

    /* --- 5. スタッフ雇用タブ --- */
    const statusBox = document.getElementById('upg-staff-status-box');
    if (statusBox) {
      const totalSalary = co.hiredStaff.reduce((sum, s) => sum + (s.salary || 0), 0);
      const recActive = co.recruitment?.status === 'active';
      const maintLine = recActive ? `<div style="font-size:10px; color:#fbbf24; margin-top:2px;">(＋求人掲載維持費 -${RECRUIT_MAINT_COST.toFixed(1)}万/月)</div>` : '';
      let noteHtml = '';
      if (maxSlots === 0) {
        noteHtml = `<div style="margin-top:6px; font-size:11px; color:#f59e0b; background:rgba(245,158,11,0.12); padding:6px 8px; border-radius:4px; border:1px solid rgba(245,158,11,0.25);"><i class="ph-bold ph-info"></i> デスクがありません。「事務所強化」でデスクを増設するとスタッフを雇用できます。</div>`;
      } else if (hiredCount >= maxSlots) {
        noteHtml = `<div style="margin-top:6px; font-size:10.5px; color:#38bdf8; background:rgba(56,189,248,0.1); padding:6px 8px; border-radius:4px; border:1px solid rgba(56,189,248,0.25);"><i class="ph-bold ph-arrows-left-right"></i> デスク満席（現在も求人を出して<strong>既存スタッフとの入れ替え採用</strong>が可能です）</div>`;
      }

      statusBox.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div>
            <div style="font-size:11px; color:var(--c-text2);">雇用スロット</div>
            <div style="font-size:16px; font-weight:bold; color:var(--c-text);">${hiredCount} / ${maxSlots}人</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:11px; color:var(--c-text2);">月間総人件費</div>
            <div style="font-size:16px; font-weight:bold; color:var(--c-rose);">-${totalSalary.toFixed(1)}<span style="font-size:10px; font-weight:normal;">万/月</span></div>
            ${maintLine}
          </div>
        </div>
        <div style="font-size:10px; color:var(--c-text3); margin-top:5px; line-height:1.3;">
          ※ 人件費は毎月末の家賃精算時に差し引かれます。毎年12月末に昇給交渉があります。
        </div>
        ${noteHtml}
      `;
    }

    // 雇用中リスト
    const hiredListEl = document.getElementById('upg-hired-staff-list');
    if (hiredListEl) {
      hiredListEl.innerHTML = (window.DXStaff && typeof window.DXStaff.renderHiredStaffListHtml === 'function')
        ? window.DXStaff.renderHiredStaffListHtml(co)
        : '';
    }

    // 候補リスト（満席でも入替採用のために求人可能・雇用人数に応じて費用上昇・掲載中は月次維持費発生）
    const candListEl = document.getElementById('upg-candidate-staff-list');
    if (candListEl) {
      if (!co.recruitment) co.recruitment = { status: 'none', candidates: [] };
      const rec = co.recruitment;
      const isSlotFull = hiredCount >= maxSlots;
      const adCost = getRecruitAdCost(hiredCount);
      const scoutCost = getRecruitScoutCost(hiredCount);

      if (maxSlots === 0) {
        candListEl.innerHTML = `<div style="font-size:11px; color:#f59e0b; text-align:center; padding:14px; background:rgba(245,158,11,0.1); border-radius:6px; border:1px solid rgba(245,158,11,0.25);"><i class="ph-bold ph-info"></i> デスクがありません。「事務所強化」でデスクを増設すると求人募集が可能になります。</div>`;
      } else if (rec.status === 'none') {
        candListEl.innerHTML = `
          <div style="text-align:center; padding:16px 12px; background:rgba(15,23,42,0.45); border:1px dashed rgba(255,255,255,0.15); border-radius:8px;">
            <div style="font-size:24px; margin-bottom:4px;">📢</div>
            <div style="font-size:13px; font-weight:bold; color:var(--c-text); margin-bottom:4px;">現在、求人広告は出していません</div>
            <div style="font-size:10.5px; color:var(--c-text2); margin-bottom:10px; line-height:1.45;">
              求人広告を掲載すると、翌月に応募者（3名）が到着します。<br>
              <span style="color:#fbbf24;">※応募到着後、求人掲載を継続すると毎月 <strong>${RECRUIT_MAINT_COST}万円の掲載維持費</strong> がかかります（いつでも停止可）。</span>
              ${isSlotFull ? `<br><span style="color:#38bdf8;">💡 デスク満席のため、採用時は<strong>現在のスタッフとの入れ替え</strong>になります。</span>` : ''}
            </div>
            <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
              <button class="btn ${isArmed('staff:ad') ? 'btn-confirm-armed' : 'btn-primary'}" onclick="postJobAd()" style="padding:8px 12px; font-size:11.5px; font-weight:bold; gap:5px;">
                <i class="ph-bold ph-megaphone"></i> ${isArmed('staff:ad') ? `⚠️ もう一度押して確定 (-${adCost}万)` : `求人広告を掲載 (${adCost}万 / 翌月到着)`}
              </button>
              <button class="btn ${isArmed('staff:scout') ? 'btn-confirm-armed' : 'btn-slate'}" onclick="scoutImmediately()" style="padding:8px 12px; font-size:11.5px; font-weight:bold; gap:5px; border:1px solid rgba(56,189,248,0.4); color:#bae6fd;">
                <i class="ph-bold ph-lightning" style="color:${isArmed('staff:scout') ? '#fff' : '#38bdf8'};"></i> ${isArmed('staff:scout') ? `⚠️ もう一度押して確定 (-${scoutCost}万)` : `即時スカウト (${scoutCost}万 / 即時到着)`}
              </button>
            </div>
          </div>
        `;
      } else if (rec.status === 'posted') {
        candListEl.innerHTML = `
          <div style="text-align:center; padding:16px 12px; background:rgba(59,130,246,0.12); border:1px solid rgba(59,130,246,0.3); border-radius:8px;">
            <div style="font-size:22px; margin-bottom:4px;">📢</div>
            <div style="font-size:13px; font-weight:bold; color:#93c5fd; margin-bottom:4px;">求人広告を掲載中！（翌月到着）</div>
            <div style="font-size:10.5px; color:var(--c-text2); margin-bottom:10px; line-height:1.45;">
              翌月になると応募者3名が到着します。<br>
              （到着した翌々月以降も掲載を続けると、月${RECRUIT_MAINT_COST}万の維持費で毎月新しい候補が届きます）
            </div>
            <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
              <button class="btn ${isArmed('staff:scout') ? 'btn-confirm-armed' : 'btn-slate'}" onclick="scoutImmediately()" style="padding:7px 12px; font-size:11px; font-weight:bold; gap:4px; border:1px solid rgba(56,189,248,0.4); color:#bae6fd;">
                <i class="ph-bold ph-lightning" style="color:${isArmed('staff:scout') ? '#fff' : '#38bdf8'};"></i> ${isArmed('staff:scout') ? `⚠️ もう一度押して確定 (-${scoutCost}万)` : `今すぐ即時スカウト (${scoutCost}万)`}
              </button>
              <button class="btn btn-slate" onclick="stopJobAd()" style="padding:7px 10px; font-size:10.5px; border:1px solid rgba(244,63,94,0.35); color:#fda4af;">
                求人を停止する
              </button>
            </div>
          </div>
        `;
      } else { // active
        let candHtml = `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px; background:rgba(30,41,59,0.55); padding:7px 10px; border-radius:6px; border:1px solid rgba(245,158,11,0.3);">
            <div>
              <div style="font-size:11px; font-weight:bold; color:var(--c-text);">
                応募者（全${rec.candidates ? rec.candidates.length : 0}名）
              </div>
              <div style="font-size:9.5px; color:#fbbf24; margin-top:1px;">
                📢 求人掲載継続中（翌月更新・維持費 -${RECRUIT_MAINT_COST}万/月）
              </div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button class="btn ${isArmed('staff:scout') ? 'btn-confirm-armed' : 'btn-slate'}" onclick="scoutImmediately()" style="padding:4px 8px; font-size:10px; font-weight:bold; gap:3px; border:1px solid rgba(56,189,248,0.3); color:#bae6fd;" title="新しい候補者3名を即時再募集">
                <i class="ph-bold ph-arrows-clockwise" style="color:${isArmed('staff:scout') ? '#fff' : '#38bdf8'};"></i> ${isArmed('staff:scout') ? `⚠️ 確定 (-${scoutCost}万)` : `即時再募集 (${scoutCost}万)`}
              </button>
              <button class="btn btn-slate" onclick="stopJobAd()" style="padding:4px 8px; font-size:10px; font-weight:bold; border:1px solid rgba(244,63,94,0.4); color:#fda4af;" title="求人掲載を終了し月次維持費を止めます">
                掲載停止
              </button>
            </div>
          </div>
        `;

        if (!rec.candidates || rec.candidates.length === 0) {
          candHtml += `<div style="font-size:11px; color:var(--c-text3); text-align:center; padding:12px; background:rgba(15,23,42,0.3); border-radius:6px;">現在応募者はいません（翌月新しい応募者が届きます。不要な場合は「掲載停止」を押してください）</div>`;
        } else {
          rec.candidates.forEach(c => {
            let skillsHtml = '';
            if (Array.isArray(c.skills)) {
              skillsHtml = c.skills.map(sk => {
                const def = STAFF_SKILL_DEFS[sk.id];
                const desc = def ? def.desc[sk.level - 1] : '';
                return `
                  <div style="font-size:10px; color:var(--c-text); background:rgba(255,255,255,0.06); padding:3px 6px; border-radius:4px; margin-top:3px; border-left:2px solid var(--c-blue);">
                    <strong style="color:#93c5fd;">${def ? def.name : sk.id} Lv${sk.level}</strong>: ${desc}
                  </div>
                `;
              }).join('');
            }

            let rankBadge = '';
            if (c.rank === 'expert') {
              rankBadge = `<span style="font-size:9px; background:rgba(244,63,94,0.2); color:#fda4af; border:1px solid rgba(244,63,94,0.4); padding:1px 5px; border-radius:4px;">★★★ エキスパート</span>`;
            } else if (c.rank === 'specialist') {
              rankBadge = `<span style="font-size:9px; background:rgba(245,158,11,0.2); color:#fcd34d; border:1px solid rgba(245,158,11,0.4); padding:1px 5px; border-radius:4px;">★★ スペシャリスト</span>`;
            } else {
              rankBadge = `<span style="font-size:9px; background:rgba(59,130,246,0.15); color:#93c5fd; border:1px solid rgba(59,130,246,0.3); padding:1px 5px; border-radius:4px;">★ アシスタント</span>`;
            }

            const candMeta = (window.DXStaff && window.DXStaff.renderCandidateCardMetaHtml)
              ? window.DXStaff.renderCandidateCardMetaHtml(c)
              : { badgesHtml: '', feeHtml: '', contractFee: c.contractFee || 0 };
            const hireCheck = (window.DXStaff && window.DXStaff.getHireActionCheck)
              ? window.DXStaff.getHireActionCheck(c)
              : { fee: c.contractFee || 0, canAfford: true };

            const isReplacingThis = (window.replacingCandidateId === c.id);
            let replaceSelectorHtml = '';
            if (isSlotFull && isReplacingThis) {
              const targetBtns = co.hiredStaff.map(hs => {
                const rKey = `staff:replace:${c.id}:${hs.id}`;
                const rArmed = isArmed(rKey);
                const feeNote = hireCheck.fee > 0 ? ` (-${hireCheck.fee}万)` : '';
                return `
                  <button class="btn ${rArmed ? 'btn-confirm-armed' : 'btn-slate'}" onclick="replaceHireCandidate('${c.id}', '${hs.id}')" style="padding:5px 8px; font-size:10.5px; border:1px solid rgba(245,158,11,0.45); color:#fde68a; justify-content:space-between; width:100%; margin-top:4px; opacity:${hireCheck.canAfford ? '1' : '0.55'};">
                    <span>${rArmed ? `⚠️ もう一度押して確定${feeNote}` : `🔄 ${hs.avatar || '🧑‍💼'} <strong>${hs.name}</strong> (${hs.role || ''}) と入替`}</span>
                    <span style="font-size:9.5px; color:${rArmed ? '#fff' : '#fca5a5'};">現給-${hs.salary.toFixed(1)}万</span>
                  </button>
                `;
              }).join('');
              replaceSelectorHtml = `
                <div style="margin-top:8px; padding:8px; background:rgba(15,23,42,0.85); border:1px solid rgba(245,158,11,0.4); border-radius:6px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; color:#fcd34d; font-weight:bold; margin-bottom:2px;">
                    <span>誰と入れ替えますか？${hireCheck.fee > 0 ? `（契約金 ${hireCheck.fee}万）` : ''}</span>
                    <button onclick="cancelReplaceCandidate()" style="background:none; border:none; color:var(--c-text2); font-size:10px; cursor:pointer; text-decoration:underline;">キャンセル</button>
                  </div>
                  ${targetBtns}
                </div>
              `;
            }

            const hKey = `staff:hire:${c.id}`;
            const hireLabel = isArmed(hKey)
              ? (hireCheck.fee > 0 ? `⚠️ 確定 (-${hireCheck.fee}万)` : '⚠️ 確定する')
              : (hireCheck.fee > 0 ? `採用 (${hireCheck.fee}万)` : '採用する');
            const actionBtnHtml = isSlotFull
              ? `<button class="btn btn-amber" onclick="startReplaceCandidate('${c.id}')" style="padding:6px 10px; font-size:11px; font-weight:bold; gap:4px; white-space:nowrap;">
                   <i class="ph-bold ph-arrows-left-right"></i> 入替採用
                 </button>`
              : `<button class="btn ${isArmed(hKey) ? 'btn-confirm-armed' : 'btn-primary'}" onclick="hireCandidate('${c.id}')" style="padding:6px 12px; font-size:11px; font-weight:bold; gap:4px; white-space:nowrap; opacity:${hireCheck.canAfford ? '1' : '0.55'};">
                   <i class="ph-bold ph-user-plus"></i> ${hireLabel}
                 </button>`;

            candHtml += `
              <div style="padding:10px; background:rgba(15,23,42,0.35); border:1px solid rgba(255,255,255,0.08); border-radius:8px; margin-bottom:8px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                  <div style="display:flex; gap:8px; align-items:center; min-width:0; flex:1;">
                    <span style="font-size:24px; line-height:1;">${c.avatar}</span>
                    <div style="min-width:0; flex:1;">
                      <div style="font-size:13px; font-weight:bold; color:var(--c-text); display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span>${c.name}</span>
                        ${rankBadge}
                        ${candMeta.badgesHtml}
                      </div>
                      <div style="font-size:10px; color:var(--c-text2); margin-top:1px;">${c.role || ''}</div>
                    </div>
                  </div>
                  <div style="text-align:right; flex-shrink:0;">
                    <div style="font-size:11px; color:var(--c-amber-lt); font-weight:bold;">給与: ${c.salary.toFixed(1)}万/月</div>
                    <div style="margin-bottom:4px;">${candMeta.feeHtml}</div>
                    ${actionBtnHtml}
                  </div>
                </div>
                <div style="margin-top:6px;">${skillsHtml}</div>
                ${replaceSelectorHtml}
              </div>
            `;
          });
        }
        candListEl.innerHTML = candHtml;
      }
    }

    /* --- 6. 銀行融資タブ --- */
    const bankContent = document.getElementById('upg-bank-content');
    if (bankContent) {
      const debt = co.debt || 0;
      const emergDebt = co.emergencyDebt || 0;
      const maxLoan = getMaxLoan();
      const remCap = getRemainingLoanCapacity();
      const loanPay = calcMonthlyLoanPayment(debt);
      const loanLv = getStaffSkillLevel('loan_negotiator');
      const interestDesc = loanLv > 0
        ? `月利1.5%➔Lv${loanLv}金利交渉で${[0, 15, 30, 50][loanLv]}%引`
        : '月利1.5%';
      const brandLv = co.brandLevel || 1;
      const colStats = calcCollateralStats();
      const isOverLimit = debt > maxLoan;
      const overAmount = Math.max(0, Math.round((debt - maxLoan) * 10) / 10);
      const canBorrow50 = remCap >= 50;
      const canBorrow100 = remCap >= 100;
      const canBorrowRem = remCap > 0 && remCap < 50;
      const canRepay50 = debt > 0 && GameState.funds >= Math.min(50, debt);
      const maxRepayable = Math.min(GameState.funds, debt);
      const canRepayAll = debt > 0 && maxRepayable >= 1.0;
      const canRepayEmerg = emergDebt > 0 && GameState.funds >= 0.1;
      const maxEmergRepayable = Math.min(GameState.funds, emergDebt);

      bankContent.innerHTML = `
        ${emergDebt > 0 ? `
          <div style="background:rgba(244,63,94,0.15); border:1.5px solid #f43f5e; border-radius:8px; padding:12px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <div style="color:#fb7185; font-size:12px; font-weight:bold; display:flex; align-items:center; gap:5px;">
                <i class="ph-bold ph-lightning"></i> 街金・緊急融資残高
              </div>
              <div style="font-size:16px; font-weight:900; color:#fb7185;">${emergDebt.toFixed(1)}<span style="font-size:10px; font-weight:normal;"> 万円</span></div>
            </div>
            <div style="font-size:10.5px; color:#fecdd3; line-height:1.4; margin-bottom:10px;">
              ⚠️ <strong>超高金利（月利 10.0%）</strong> が毎月発生しています！破産を防ぐため、手元資金ができ次第の最優先返済を強く推奨します。
            </div>
            <button class="btn ${isArmed('bank:repay_emerg') ? 'btn-confirm-armed' : ''}" onclick="repayEmergencyLoan('all')" ${canRepayEmerg ? '' : 'disabled'} style="background:#e11d48; color:#ffffff; width:100%; padding:9px; font-size:12px; font-weight:bold; justify-content:center; border:none; cursor:${canRepayEmerg ? 'pointer' : 'not-allowed'}; opacity:${canRepayEmerg ? '1' : '0.45'};">
              ${isArmed('bank:repay_emerg') ? `⚠️ もう一度押して街金返済 (-${maxEmergRepayable.toFixed(1)}万)` : (GameState.funds >= emergDebt ? `街金を一括完済 (-${emergDebt.toFixed(1)}万円)` : `街金を優先返済 (-${maxEmergRepayable.toFixed(1)}万円)`)}
            </button>
          </div>
        ` : ''}

        <div style="background:#1e293b; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:12px; margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div>
              <div style="font-size:11px; color:var(--c-text2);">現在の銀行借入残高</div>
              <div style="font-size:20px; font-weight:900; color:${debt > 0 ? 'var(--c-rose)' : 'var(--c-emerald)'};">${debt.toFixed(1)}<span style="font-size:11px; font-weight:normal;"> 万円</span></div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px; color:var(--c-text2);">残り融資可能枠 / 限度額</div>
              <div style="font-size:16px; font-weight:bold; color:#38bdf8;">${remCap.toFixed(1)} <span style="font-size:11px; color:var(--c-text2); font-weight:normal;">/ ${maxLoan.toFixed(1)}万</span></div>
            </div>
          </div>

          ${isOverLimit ? `
            <div style="background:rgba(245,158,11,0.15); border:1px solid rgba(245,158,11,0.4); color:#fcd34d; border-radius:6px; padding:6px 8px; font-size:10px; line-height:1.4; margin-bottom:8px;">
              ⚠️ 物件の空室・売却・経年劣化により、借入残高が現在の限度額を <strong>${overAmount.toFixed(1)}万円</strong> 超過しています（一括返済は不要ですが、残高が限度額を下回るまで新規の追加借入はできません）。
            </div>
          ` : ''}

          <div style="background:rgba(15,23,42,0.5); border-radius:6px; padding:8px 10px; font-size:11px; color:#cbd5e1; border:1px dashed rgba(255,255,255,0.1);">
            <div style="display:flex; justify-content:space-between; margin-bottom:3px;">
              <span>月末自動引き落とし予定 (元利合計):</span>
              <strong style="color:${loanPay.total > 0 ? 'var(--c-rose)' : 'var(--c-text2)'};">-${loanPay.total.toFixed(1)}万/月</strong>
            </div>
            <div style="font-size:10px; color:var(--c-text3);">
              内訳: 元本返済 ${loanPay.principal.toFixed(1)}万 (残債5%・最低10万) ＋ 金利 ${loanPay.interest.toFixed(1)}万 (${interestDesc})
            </div>
          </div>
        </div>

        <div style="background:var(--c-surface2); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:12px; margin-bottom:12px;">
          <div style="font-size:12px; font-weight:bold; color:var(--c-amber-lt); margin-bottom:8px; display:flex; align-items:center; gap:6px;">
            <i class="ph-bold ph-hand-coins"></i> 銀行運転資金の借入（即日融資）
          </div>
          <div style="font-size:11px; color:var(--c-text2); margin-bottom:10px; line-height:1.4;">
            物件の建築資金が足りない場合、銀行の信用枠の範囲内でいつでも融資を受けられます。
          </div>
          ${emergDebt > 0 ? `
            <div style="background:rgba(244,63,94,0.12); border:1px solid rgba(244,63,94,0.35); border-radius:6px; padding:10px 12px; color:#fecdd3; font-size:11px; line-height:1.5;">
              <div style="color:#fb7185; font-weight:bold; margin-bottom:4px; display:flex; align-items:center; gap:5px;">
                <i class="ph-bold ph-prohibit"></i> 銀行融資 審査落ち（利用停止中）
              </div>
              街金（ノンバンク）からの借入残高（${emergDebt.toFixed(1)}万円）が存在するため、信用審査により銀行融資が全面停止されています。<br>
              上の「街金を優先返済する」ボタンから全額完済すると、銀行との正常な融資取引が再開されます。
            </div>
          ` : `
            <div style="display:flex; gap:8px;">
              <button class="btn ${isArmed('bank:borrow:50') ? 'btn-confirm-armed' : (canBorrow50 ? 'btn-primary' : 'btn-slate')}" ${canBorrow50 ? '' : 'disabled'} onclick="borrowLoan(50)" style="flex:1; padding:10px 6px; font-size:12px; font-weight:bold; justify-content:center; cursor:${canBorrow50 ? 'pointer' : 'not-allowed'}; opacity:${canBorrow50 ? '1' : '0.45'};">
                ${isArmed('bank:borrow:50') ? '⚠️ 確定 (+50万借入)' : '+50万円 借入'}
              </button>
              <button class="btn ${isArmed('bank:borrow:100') ? 'btn-confirm-armed' : (canBorrow100 ? 'btn-primary' : 'btn-slate')}" ${canBorrow100 ? '' : 'disabled'} onclick="borrowLoan(100)" style="flex:1; padding:10px 6px; font-size:12px; font-weight:bold; justify-content:center; cursor:${canBorrow100 ? 'pointer' : 'not-allowed'}; opacity:${canBorrow100 ? '1' : '0.45'};">
                ${isArmed('bank:borrow:100') ? '⚠️ 確定 (+100万借入)' : '+100万円 借入'}
              </button>
            </div>
            ${canBorrowRem ? `
              <button class="btn ${isArmed('bank:borrow:rem') ? 'btn-confirm-armed' : 'btn-primary'}" onclick="borrowLoan(${remCap}, 'rem')" style="width:100%; margin-top:8px; padding:8px; font-size:11px; font-weight:bold; justify-content:center; cursor:pointer;">
                ${isArmed('bank:borrow:rem') ? `⚠️ もう一度押して確定 (+${remCap.toFixed(1)}万借入)` : `残り枠すべて（+${remCap.toFixed(1)}万円）を借入`}
              </button>
            ` : ''}
          `}
        </div>

        <div style="background:var(--c-surface2); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:12px; margin-bottom:12px;">
          <div style="font-size:12px; font-weight:bold; color:var(--c-emerald); margin-bottom:8px; display:flex; align-items:center; gap:6px;">
            <i class="ph-bold ph-check-circle"></i> 繰上返済（手数料・利息なし）
          </div>
          <div style="font-size:11px; color:var(--c-text2); margin-bottom:10px; line-height:1.4;">
            手元資金に余裕があるときに元本を直接返済し、毎月の金利負担を減らせます。
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn ${isArmed('bank:repay:50') ? 'btn-confirm-armed' : (canRepay50 ? 'btn-amber' : 'btn-slate')}" ${canRepay50 ? '' : 'disabled'} onclick="repayLoan(50)" style="flex:1; padding:10px 6px; font-size:12px; font-weight:bold; justify-content:center; cursor:${canRepay50 ? 'pointer' : 'not-allowed'}; opacity:${canRepay50 ? '1' : '0.45'};">
              ${isArmed('bank:repay:50') ? `⚠️ 確定 (-${Math.min(50, debt > 0 ? debt : 50).toFixed(0)}万返済)` : `-${Math.min(50, debt > 0 ? debt : 50).toFixed(0)}万円 返済`}
            </button>
            <button class="btn ${isArmed('bank:repay:all') ? 'btn-confirm-armed' : (canRepayAll ? 'btn-amber' : 'btn-slate')}" ${canRepayAll ? '' : 'disabled'} onclick="repayLoan('all')" style="flex:1; padding:10px 6px; font-size:12px; font-weight:bold; justify-content:center; cursor:${canRepayAll ? 'pointer' : 'not-allowed'}; opacity:${canRepayAll ? '1' : '0.45'};">
              ${isArmed('bank:repay:all') ? `⚠️ 確定 (-${(GameState.funds >= debt && debt > 0 ? debt : maxRepayable).toFixed(1)}万返済)` : (GameState.funds >= debt && debt > 0 ? `一括完済 (-${debt.toFixed(1)}万)` : `最大返済 (-${maxRepayable.toFixed(1)}万)`)}
            </button>
          </div>
        </div>

        <div style="background:rgba(15,23,42,0.4); border:1px solid rgba(255,255,255,0.06); border-radius:6px; padding:10px; font-size:10px; color:var(--c-text2); line-height:1.5;">
          <div style="font-weight:bold; color:var(--c-text); margin-bottom:4px;">📈 現在の銀行信用枠（限度額 ${maxLoan.toFixed(1)}万円）の内訳</div>
          <div>・基本信用枠: <strong>100万円</strong></div>
          <div>・知名度ボーナス (Lv.${brandLv}): <strong>+${(brandLv - 1) * 200}万円</strong> (1Lvにつき+200万)</div>
          <div>・所有物件担保ボーナス (稼働${colStats.activeProps}棟 / 空室${colStats.vacantProps}棟): <strong>+${colStats.totalCollateral.toFixed(1)}万円</strong><br>
            <span style="color:var(--c-text3); padding-left:10px;">※ 入居中物件は「現在売価×2.0倍」、空室中物件は「現在売価×0.5倍」で評価</span>
          </div>
        </div>
      `;
    }

    /* --- 7. デッキ編成・新規ピース技術開発タブ（ビジュアルカードバインダーUI） --- */
    const deckContent = document.getElementById('upg-deck-content');
    if (deckContent) {
      const activeIds = getActiveDeckPieceIds(co.deck);
      const totalCards = activeIds.length;
      const customAddedCount = co.deck.customSlots.filter(x => x && PIECE_MAP[x] && isPieceUnlocked(x)).length;
      const presetBarHtml = (typeof DXDeck !== 'undefined' && typeof DXDeck.renderOfficePresetBarHtml === 'function')
        ? DXDeck.renderOfficePresetBarHtml(co)
        : '';

      // カテゴリ別枚数集計
      const catCounts = { [T.ROOM]:0, [T.CORRIDOR]:0, [T.LDK]:0, wet:0, [T.CLOSET]:0 };
      for (const pid of activeIds) {
        const p = PIECE_MAP[pid];
        if (!p) continue;
        if (p.cat === T.ROOM) catCounts[T.ROOM]++;
        else if (p.cat === T.CORRIDOR) catCounts[T.CORRIDOR]++;
        else if (p.cat === T.LDK) catCounts[T.LDK]++;
        else if (p.cat === T.CLOSET) catCounts[T.CLOSET]++;
        else catCounts.wet++;
      }

      const catNameMap = {
        [T.CORRIDOR]: '廊下',
        [T.LDK]:      'LDK',
        [T.ROOM]:     '居室',
        [T.BATH]:     '浴室',
        [T.TOILET]:   'トイレ',
        [T.WASHROOM]: '洗面',
        [T.CLOSET]:   '収納'
      };

      const countCellsInShape = (shape) => {
        let n = 0;
        for (const row of shape) for (const v of row) if (v === 1) n++;
        return n;
      };

      const unlockedList = PIECE_LIB.filter(p => isPieceUnlocked(p.id));
      const editingSlot = window.activeDeckEditingSlot || null; // { type: 'upgrade'|'custom', id: string|number }

      // 個別カード描画ヘルパー（固定カード or 入替可能カード）
      const renderBinderCard = (pieceId, opts = {}) => {
        const p = PIECE_MAP[pieceId];
        if (!p) return '';
        const cells = countCellsInShape(p.shape);
        const effCost = getPieceCost(p, false);
        const perCell = (effCost / cells).toFixed(1);
        const isDiscounted = effCost < (p.cost || 0);
        const isLocked = !!opts.locked;
        const isEditing = !!opts.isEditing;
        const isModified = !!opts.isModified;
        const clickAttr = opts.onClick ? `onclick="${opts.onClick}"` : '';

        if (isLocked) {
          return `
            <div class="deck-hscroll-card" style="display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:5px 4px; border-radius:8px; background:rgba(15,23,42,0.45); border:1px solid rgba(148,163,184,0.18); opacity:0.78; min-height:76px; position:relative;">
              <div style="width:100%; display:flex; justify-content:space-between; align-items:center; font-size:8px; color:#94a3b8; padding:0 1px;">
                <span>🔒固定</span>
                <span>${cells}ﾏｽ</span>
              </div>
              <div style="margin:3px 0; min-height:24px; display:flex; align-items:center; justify-content:center;">
                ${renderMiniPieceShape(p, 7)}
              </div>
              <div style="text-align:center; width:100%;">
                <div style="font-size:9.5px; font-weight:bold; color:#cbd5e1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</div>
                <div style="font-size:8px; color:#94a3b8;">${effCost.toFixed(1)}万${isDiscounted ? ` <s style="font-size:7px;">${p.cost.toFixed(1)}</s>` : ''}</div>
              </div>
            </div>
          `;
        }

        const borderColor = isEditing
          ? '#f59e0b'
          : (isModified ? 'rgba(56,189,248,0.75)' : 'rgba(56,189,248,0.4)');
        const bgStyle = isEditing
          ? 'linear-gradient(180deg, rgba(245,158,11,0.22), rgba(15,23,42,0.9))'
          : (isModified ? 'linear-gradient(180deg, rgba(56,189,248,0.16), rgba(15,23,42,0.85))' : 'rgba(30,41,59,0.9)');
        const badgeText = isEditing ? '🎯選択' : (isModified ? '✨変更' : '🔄入替');
        const badgeColor = isEditing ? '#fde047' : '#38bdf8';

        return `
          <div ${clickAttr} class="deck-hscroll-card" style="display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:5px 4px; border-radius:8px; background:${bgStyle}; border:1.5px solid ${borderColor}; min-height:76px; cursor:pointer; box-shadow:${isEditing ? '0 0 0 2px rgba(245,158,11,0.35)' : '0 2px 5px rgba(0,0,0,0.25)'}; transition:transform 0.12s;">
            <div style="width:100%; display:flex; justify-content:space-between; align-items:center; font-size:8px; font-weight:bold; color:${badgeColor}; padding:0 1px;">
              <span>${badgeText}</span>
              <span style="color:#cbd5e1;">${cells}ﾏｽ</span>
            </div>
            <div style="margin:3px 0; min-height:24px; display:flex; align-items:center; justify-content:center;">
              ${renderMiniPieceShape(p, 7)}
            </div>
            <div style="text-align:center; width:100%;">
              <div style="font-size:9.5px; font-weight:bold; color:#ffffff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</div>
              <div style="font-size:8px; color:var(--c-emerald); font-weight:bold;">${effCost.toFixed(1)}万${isDiscounted ? ` <s style="color:#94a3b8; font-size:7px;">${p.cost.toFixed(1)}</s>` : ''}</div>
            </div>
          </div>
        `;
      };

      // インライン・カード選択ピッカー（カードをタップした時にその場に展開）
      const renderPickerTray = (slotType, slotKey, curPieceId, catFilterOrSlot = null, defaultPieceId = null) => {
        const allowFn = (catFilterOrSlot && typeof catFilterOrSlot === 'object')
          ? (p) => isPieceAllowedInSlot(catFilterOrSlot, p)
          : (catFilterOrSlot ? (p) => p.cat === catFilterOrSlot : () => true);
        const candidates = unlockedList.filter(allowFn);
        const lockedCandidates = PIECE_LIB.filter(p => allowFn(p) && !isPieceUnlocked(p.id));
        const defPiece = defaultPieceId ? PIECE_MAP[defaultPieceId] : null;
        const slotHeadText = (catFilterOrSlot && typeof catFilterOrSlot === 'object' && catFilterOrSlot.label)
          ? `${catFilterOrSlot.label}（初期: ${defPiece ? defPiece.name : ''}）`
          : `カード選択（初期: ${defPiece ? defPiece.name : ''}）`;

        let cardsHtml = `<div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; margin-top:6px;">`;
        if (slotType === 'custom') {
          const isEmptySel = !curPieceId;
          cardsHtml += `
            <div onclick="setDeckCustomSlot(${slotKey}, '')" style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:8px 4px; border-radius:7px; background:${isEmptySel ? 'rgba(244,63,94,0.18)' : 'rgba(15,23,42,0.6)'}; border:1.5px dashed ${isEmptySel ? '#f43f5e' : '#475569'}; cursor:pointer; min-height:78px;">
              <i class="ph-bold ph-prohibit" style="font-size:18px; color:#94a3b8; margin-bottom:4px;"></i>
              <div style="font-size:10px; font-weight:bold; color:#cbd5e1;">外す</div>
            </div>
          `;
        }
        for (const p of candidates) {
          const isSel = p.id === curPieceId;
          const cells = countCellsInShape(p.shape);
          const effCost = getPieceCost(p, false);
          const isDiscounted = effCost < (p.cost || 0);
          const actionCall = slotType === 'upgrade'
            ? `setDeckSlotOverride('${slotKey}', '${p.id}')`
            : `setDeckCustomSlot(${slotKey}, '${p.id}')`;
          cardsHtml += `
            <div onclick="${actionCall}" style="display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:6px 4px; border-radius:7px; background:${isSel ? 'rgba(16,185,129,0.22)' : 'rgba(15,23,42,0.75)'}; border:1.5px solid ${isSel ? '#10b981' : 'rgba(255,255,255,0.15)'}; cursor:pointer; min-height:78px;">
              <div style="width:100%; display:flex; justify-content:space-between; font-size:8px; color:${isSel ? '#6ee7b7' : '#94a3b8'}; padding:0 2px;">
                <span>${isSel ? '✓編成中' : (catNameMap[p.cat] || '')}</span>
                <span>${cells}ﾏｽ</span>
              </div>
              <div style="margin:3px 0; min-height:24px; display:flex; align-items:center; justify-content:center;">
                ${renderMiniPieceShape(p, 7)}
              </div>
              <div style="text-align:center; width:100%;">
                <div style="font-size:10px; font-weight:bold; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</div>
                <div style="font-size:8.5px; color:var(--c-emerald); font-weight:bold;">${effCost.toFixed(1)}万${isDiscounted ? ` <s style="color:#94a3b8; font-size:7.5px;">${p.cost.toFixed(1)}</s>` : ''}</div>
              </div>
            </div>
          `;
        }
        for (const lp of lockedCandidates) {
          const cells = countCellsInShape(lp.shape);
          const isTrialPiece = Boolean(window.DXDifficulty && window.DXDifficulty.isTrialLockedPiece && window.DXDifficulty.isTrialLockedPiece(lp));
          cardsHtml += `
            <div style="display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:6px 4px; border-radius:7px; background:rgba(15,23,42,0.35); border:1px dashed ${isTrialPiece ? 'rgba(245,158,11,0.45)' : 'rgba(148,163,184,0.2)'}; opacity:0.65; min-height:78px;">
              <div style="width:100%; display:flex; justify-content:space-between; font-size:8px; color:#f59e0b; padding:0 2px;">
                <span>${isTrialPiece ? '🔒完全版' : `🔒${lp.unlockCost}万`}</span>
                <span style="color:#94a3b8;">${cells}ﾏｽ</span>
              </div>
              <div style="margin:3px 0; min-height:24px; display:flex; align-items:center; justify-content:center;">
                ${renderMiniPieceShape(lp, 6)}
              </div>
              <div style="text-align:center; width:100%;">
                <div style="font-size:9.5px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${lp.name}</div>
              </div>
            </div>
          `;
        }
        cardsHtml += `</div>`;

        return `
          <div style="margin-top:8px; padding:9px 10px; border-radius:8px; background:#0f172a; border:1.5px solid #f59e0b; box-shadow:0 6px 16px rgba(0,0,0,0.4);">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div style="font-size:11px; font-weight:bold; color:#fde047;">
                <i class="ph-bold ph-hand-pointing"></i> ${slotType === 'upgrade' ? slotHeadText : `追加枠${slotKey + 1} のカード選択`}
              </div>
              <button class="btn btn-slate" onclick="toggleDeckSlotEditor(null, null)" style="padding:2px 7px; font-size:10px; cursor:pointer;">閉じる</button>
            </div>
            ${cardsHtml}
          </div>
        `;
      };

      // カテゴリグループ定義（固定カード＋入替枠カードを同じグループ内に並べて表示！）
      const binderGroups = [
        {
          key: 'room',
          title: '🛏️ 居室 (5)',
          fixedIds: ['room-22', 'room-22'],
          slotIds: ['room_slot_1', 'room_slot_2', 'room_slot_3'],
          cat: T.ROOM
        },
        {
          key: 'corr',
          title: '🏃 廊下 (4)',
          fixedIds: ['corr-1', 'corr-i2'],
          slotIds: ['corr_slot_1', 'corr_slot_2'],
          cat: T.CORRIDOR
        },
        {
          key: 'ldk',
          title: '🛋️ LDK (3)',
          fixedIds: ['k-1'],
          slotIds: ['ldk_slot_1', 'ldk_slot_2'],
          cat: T.LDK
        },
        {
          key: 'wet_closet',
          title: '🚿 水回り・収納 (8)',
          fixedIds: ['toilet', 'wash', 'bath', 'closet'],
          slotIds: ['utility_slot_1', 'bath_slot_1', 'wash_slot_1', 'closet_slot_1'],
          cat: null
        }
      ];

      let binderGroupsHtml = '';
      for (const grp of binderGroups) {
        let rowCardsHtml = `<div class="deck-hscroll-row" data-hscroll-key="off_${grp.key}">`;
        // 1) 固定カードを先に並べる
        for (const fid of grp.fixedIds) {
          rowCardsHtml += renderBinderCard(fid, { locked: true });
        }
        // 2) 入替可能カードを続けて並べる
        let activeSlotInGroup = null;
        for (const sid of grp.slotIds) {
          const slotDef = UPGRADE_DECK_SLOTS.find(s => s.id === sid);
          if (!slotDef) continue;
          const ovId = co.deck.slotOverrides[sid];
          const curId = (ovId && PIECE_MAP[ovId] && isPieceAllowedInSlot(slotDef, PIECE_MAP[ovId]) && isPieceUnlocked(ovId)) ? ovId : slotDef.defaultPieceId;
          const isEd = editingSlot && editingSlot.type === 'upgrade' && editingSlot.id === sid;
          if (isEd) activeSlotInGroup = { slotDef, curId };
          rowCardsHtml += renderBinderCard(curId, {
            locked: false,
            isEditing: isEd,
            isModified: curId !== slotDef.defaultPieceId,
            onClick: `toggleDeckSlotEditor('upgrade', '${sid}')`
          });
        }
        rowCardsHtml += `</div>`;

        const pickerHtml = activeSlotInGroup
          ? renderPickerTray('upgrade', activeSlotInGroup.slotDef.id, activeSlotInGroup.curId, activeSlotInGroup.slotDef, activeSlotInGroup.slotDef.defaultPieceId)
          : '';
        const hasOverflow = (grp.fixedIds.length + grp.slotIds.length) >= 5;

        binderGroupsHtml += `
          <div style="margin-bottom:8px; padding:8px; background:rgba(15,23,42,0.35); border-radius:8px; border:1px solid rgba(255,255,255,0.06);">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; font-weight:bold; color:#e2e8f0; margin-bottom:6px;">
              <span>${grp.title}</span>
              ${hasOverflow ? '<span style="font-size:9px; color:#7dd3fc; font-weight:normal;">↔ 横スクロール</span>' : ''}
            </div>
            ${rowCardsHtml}
            ${pickerHtml}
          </div>
        `;
      }

      // 自由追加枠（最大 +4枚）も横1列カードスロットとして表示
      let customCardsGridHtml = `<div class="deck-hscroll-row" data-hscroll-key="off_custom">`;
      let activeCustomIndex = null;
      for (let i = 0; i < CUSTOM_DECK_SLOTS_COUNT; i++) {
        const curId = co.deck.customSlots[i] || '';
        const isEd = editingSlot && editingSlot.type === 'custom' && editingSlot.id === i;
        if (isEd) activeCustomIndex = i;
        if (curId && PIECE_MAP[curId]) {
          customCardsGridHtml += renderBinderCard(curId, {
            locked: false,
            isEditing: isEd,
            isModified: true,
            onClick: `toggleDeckSlotEditor('custom', ${i})`
          });
        } else {
          customCardsGridHtml += `
            <div class="deck-hscroll-card" onclick="toggleDeckSlotEditor('custom', ${i})" style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:5px 4px; border-radius:8px; background:${isEd ? 'rgba(245,158,11,0.18)' : 'rgba(15,23,42,0.4)'}; border:1.5px dashed ${isEd ? '#f59e0b' : 'rgba(56,189,248,0.45)'}; min-height:76px; cursor:pointer;">
              <i class="ph-bold ph-plus-circle" style="font-size:16px; color:${isEd ? '#fde047' : '#38bdf8'}; margin-bottom:2px;"></i>
              <div style="font-size:9px; font-weight:bold; color:${isEd ? '#fde047' : '#bae6fd'};">＋ 追加</div>
            </div>
          `;
        }
      }
      customCardsGridHtml += `</div>`;
      const customPickerHtml = (activeCustomIndex !== null)
        ? renderPickerTray('custom', activeCustomIndex, co.deck.customSlots[activeCustomIndex] || '', null, null)
        : '';

      // 3. 新規ピース技術開発リスト (R&D 全種：未開発→開発済順)
      const isTrialLockedPiece = (p) => Boolean(window.DXDifficulty && typeof window.DXDifficulty.isTrialLockedPiece === 'function' && window.DXDifficulty.isTrialLockedPiece(p));
      const rdPieces = PIECE_LIB.filter(p => p.unlockCost > 0).sort((a, b) => (a.unlockCost || 0) - (b.unlockCost || 0));
      const unownedRd = rdPieces.filter(p => !isPieceUnlocked(p.id));
      const ownedRd = rdPieces.filter(p => isPieceUnlocked(p.id));
      const unlockedRdCount = ownedRd.length;
      const affordableRdCount = unownedRd.filter(p => !isTrialLockedPiece(p) && GameState.funds >= p.unlockCost).length;

      const renderRdRow = (p, owned) => {
        const trialLocked = !owned && isTrialLockedPiece(p);
        const canAfford = GameState.funds >= p.unlockCost;
        const cells = countCellsInShape(p.shape);
        const perCell = (p.cost / cells).toFixed(1);
        const rdKey = `rd:${p.id}`;
        const armed = isArmed(rdKey);
        const actionBtn = owned
          ? `<span style="font-size:10px; font-weight:bold; padding:5px 8px; border-radius:5px; background:rgba(16,185,129,0.2); border:1px solid rgba(16,185,129,0.4); color:#34d399; white-space:nowrap;"><i class="ph-bold ph-check"></i> 開発済</span>`
          : (trialLocked
            ? `<button type="button" class="btn btn-slate" onclick="unlockPiece('${p.id}')" style="padding:6px 10px; font-size:10.5px; font-weight:bold; cursor:pointer; border-color:#f59e0b; color:#fde047; white-space:nowrap;"><i class="ph-bold ph-lock-simple"></i> 完全版</button>`
            : `<button class="btn ${armed ? 'btn-confirm-armed' : (canAfford ? 'btn-primary' : 'btn-slate')}" ${canAfford ? '' : 'disabled'} onclick="unlockPiece('${p.id}')" style="padding:6px 10px; font-size:11px; font-weight:bold; cursor:${canAfford ? 'pointer' : 'not-allowed'}; opacity:${canAfford ? '1' : '0.5'}; white-space:nowrap;"><i class="ph-bold ph-flask"></i> ${armed ? `⚠️ 確定 (-${p.unlockCost}万)` : `開発 (${p.unlockCost}万)`}</button>`);
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; background:rgba(15,23,42,0.45); border:1px solid ${owned ? 'rgba(16,185,129,0.28)' : (trialLocked ? 'rgba(245,158,11,0.35)' : 'rgba(255,255,255,0.08)')}; border-radius:7px; margin-bottom:6px; gap:8px;">
            <div style="display:flex; align-items:center; gap:9px; flex:1; min-width:0;">
              <div style="min-width:38px; display:flex; justify-content:center; align-items:center; background:rgba(15,23,42,0.6); padding:5px; border-radius:6px; border:1px solid rgba(255,255,255,0.06);">
                ${renderMiniPieceShape(p, 9)}
              </div>
              <div style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                  <span style="font-size:12px; font-weight:bold; color:var(--c-text);">${p.name}</span>
                  <span style="font-size:9px; padding:1px 5px; border-radius:4px; background:rgba(59,130,246,0.18); color:#93c5fd; border:1px solid rgba(59,130,246,0.3);">${catNameMap[p.cat] || ''}・${cells}マス</span>
                </div>
                <div style="font-size:10px; color:var(--c-emerald); font-weight:bold; margin-top:2px;">
                  原価 ${p.cost.toFixed(1)}万 <span style="color:#38bdf8; font-weight:normal;">(${perCell}万/マス)</span>
                </div>
              </div>
            </div>
            <div style="flex-shrink:0;">${actionBtn}</div>
          </div>
        `;
      };

      const trialRdAllDoneBanner = (unownedRd.length > 0 && unownedRd.every(p => isTrialLockedPiece(p)))
        ? `<div style="padding:10px 12px; text-align:center; border-radius:7px; background:rgba(16,185,129,0.14); border:1px solid rgba(16,185,129,0.35); color:#6ee7b7; font-size:11px; font-weight:bold; margin-bottom:8px;">🎉 体験版で開発できる全${ownedRd.length}種の開発が完了しました！（以下の上位大型${unownedRd.length}種は完全版で開発できます）</div>`
        : '';
      const unownedRdHtml = unownedRd.length > 0
        ? trialRdAllDoneBanner + unownedRd.map(p => renderRdRow(p, false)).join('')
        : `<div style="padding:12px; text-align:center; border-radius:7px; background:rgba(16,185,129,0.14); border:1px solid rgba(16,185,129,0.35); color:#6ee7b7; font-size:11.5px; font-weight:bold; margin-bottom:8px;">🎉 すべての技術開発（${rdPieces.length}種）が完了しています！</div>`;
      const ownedRdHtml = ownedRd.length > 0
        ? `<div style="margin-top:10px; padding-top:8px; border-top:1px dashed rgba(255,255,255,0.12);">
             <div style="font-size:11px; font-weight:bold; color:#6ee7b7; margin-bottom:6px;">✅ 開発済み (${ownedRd.length}種)</div>
             ${ownedRd.map(p => renderRdRow(p, true)).join('')}
           </div>`
        : '';

      const subTab = (window.activeDeckSubTab === 'rd') ? 'rd' : 'edit';
      const subTabBarHtml = `
        <div class="deck-subtab-bar">
          <button type="button" class="deck-subtab-btn ${subTab === 'edit' ? 'active' : ''}" onclick="setDeckSubTab('edit')">
            🃏 デッキ編成 (${totalCards}枚)
          </button>
          <button type="button" class="deck-subtab-btn ${subTab === 'rd' ? 'active' : ''}" onclick="setDeckSubTab('rd')">
            🔬 ピース開発 (${unlockedRdCount}/${rdPieces.length})${affordableRdCount > 0 ? `<span style="font-size:9px; padding:1px 5px; border-radius:999px; background:rgba(16,185,129,0.25); border:1px solid rgba(16,185,129,0.5); color:#6ee7b7;">開発可 ${affordableRdCount}</span>` : ''}
          </button>
        </div>
      `;

      const editBodyHtml = `
        ${presetBarHtml}
        <div style="background:#1e293b; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:9px 12px; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <div style="display:flex; align-items:baseline; gap:8px;">
              <span style="font-size:11px; color:var(--c-text2); font-weight:bold;">山札構成</span>
              <span style="font-size:15px; font-weight:900; color:var(--c-amber-lt);">計 ${totalCards} 枚</span>
            </div>
            <button class="btn btn-slate" onclick="resetDeckToDefault()" style="padding:4px 8px; font-size:10px; cursor:pointer;">
              <i class="ph-bold ph-arrow-counter-clockwise"></i> リセット
            </button>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:5px; font-size:10px;">
            <span style="padding:2px 6px; border-radius:4px; background:rgba(59,130,246,0.18); color:#93c5fd;">居室 ${catCounts[T.ROOM]}</span>
            <span style="padding:2px 6px; border-radius:4px; background:rgba(148,163,184,0.2); color:#cbd5e1;">廊下 ${catCounts[T.CORRIDOR]}</span>
            <span style="padding:2px 6px; border-radius:4px; background:rgba(245,158,11,0.18); color:#fcd34d;">LDK ${catCounts[T.LDK]}</span>
            <span style="padding:2px 6px; border-radius:4px; background:rgba(16,185,129,0.18); color:#6ee7b7;">水回り ${catCounts.wet}</span>
            <span style="padding:2px 6px; border-radius:4px; background:rgba(168,85,247,0.18); color:#d8b4fe;">収納 ${catCounts[T.CLOSET]}</span>
          </div>
        </div>

        <div style="background:var(--c-surface2); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:10px 10px 2px; margin-bottom:10px;">
          <div style="font-size:12px; font-weight:bold; color:var(--c-amber-lt); margin-bottom:8px; display:flex; align-items:center; gap:5px;">
            <i class="ph-bold ph-cards"></i> 基本デッキ (20枚)
          </div>
          ${binderGroupsHtml}
        </div>

        <div style="background:var(--c-surface2); border:1px solid rgba(56,189,248,0.25); border-radius:8px; padding:10px; margin-bottom:8px;">
          <div style="font-size:12px; font-weight:bold; color:#38bdf8; margin-bottom:8px; display:flex; align-items:center; gap:5px;">
            <i class="ph-bold ph-plus-square"></i> 追加枠（最大 +4枚）
          </div>
          ${customCardsGridHtml}
          ${customPickerHtml}
        </div>
      `;

      const rdBodyHtml = `
        <div style="background:var(--c-surface2); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:11px 12px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="font-size:12.5px; font-weight:bold; color:var(--c-emerald); display:flex; align-items:center; gap:5px;">
              <i class="ph-bold ph-flask"></i> ピース開発（2回押しで確定）
            </div>
            <span style="font-size:10px; font-weight:bold; color:#6ee7b7;">${unlockedRdCount} / ${rdPieces.length}</span>
          </div>
          ${unownedRdHtml}
          ${ownedRdHtml}
        </div>
      `;

      deckContent.innerHTML = `${subTabBarHtml}${subTab === 'rd' ? rdBodyHtml : editBodyHtml}`;
    }
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.restoreScrollState === 'function') {
      DXDeck.restoreScrollState(scrollEl, upgScrollState);
    }
  }

  function toggleDeckSlotEditor(type, id) {
    initAudio();
    playSound('rotate');
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(true);
    }
    if (!type || (window.activeDeckEditingSlot && window.activeDeckEditingSlot.type === type && window.activeDeckEditingSlot.id === id)) {
      window.activeDeckEditingSlot = null;
    } else {
      window.activeDeckEditingSlot = { type, id };
    }
    renderCompanyUpgradeUI();
  }
  window.toggleDeckSlotEditor = toggleDeckSlotEditor;

  function unlockPiece(pieceId) {
    initAudio();
    ensureDeckState();
    const p = PIECE_MAP[pieceId];
    if (!p || !p.unlockCost) return;
    if (isPieceUnlocked(pieceId)) return;
    if (window.DXDifficulty && typeof window.DXDifficulty.isTrialLockedPiece === 'function' && window.DXDifficulty.isTrialLockedPiece(p)) {
      playSound('tap');
      window.DXDifficulty.openTrialUpsell(`上位技術開発「${p.name}」`);
      return;
    }
    if (GameState.funds < p.unlockCost) {
      playSound('error');
      showUpgradeFeedback('技術開発のための所持資金が足りません！', 'var(--c-rose)');
      return;
    }
    const execUnlock = () => {
      GameState.funds = Math.round((GameState.funds - p.unlockCost) * 10) / 10;
      GameState.company.unlockedPieces.push(pieceId);
      playSound('clear');
      showUpgradeFeedback(`🔬 新ピース「${p.name}」を開発しました！編成タブからデッキに入れられます！`, 'var(--c-emerald)');
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();

      const deadEnd = checkDeadEndBankruptcy();
      if (deadEnd.isBankrupt) {
        closeCompanyUpgradeModal();
        showGameOverModal(deadEnd.reason);
      } else if (GameState.funds < MIN_BUILD_FUNDS) {
        showUpgradeFeedback(`💡 建築資金が${MIN_BUILD_FUNDS}万円未満になりました。「🏦 銀行」タブから運転資金を借り入れできます！`, 'var(--c-rose)');
      }
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute(`rd:${pieceId}`, execUnlock);
    } else {
      execUnlock();
    }
  }

  function setDeckSlotOverride(slotId, pieceId) {
    initAudio();
    ensureDeckState();
    const slot = UPGRADE_DECK_SLOTS.find(s => s.id === slotId);
    if (!slot) return;
    const p = PIECE_MAP[pieceId];
    if (!p || !isPieceAllowedInSlot(slot, p) || !isPieceUnlocked(pieceId)) return;
    if (pieceId === slot.defaultPieceId) {
      delete GameState.company.deck.slotOverrides[slotId];
    } else {
      GameState.company.deck.slotOverrides[slotId] = pieceId;
    }
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.syncActivePresetFromDeck === 'function') {
      DXDeck.syncActivePresetFromDeck(GameState.company);
    }
    window.activeDeckEditingSlot = null;
    playSound('place');
    showUpgradeFeedback(`🃏 デッキのカードを「${p.name}」に入れ替えました！`, 'var(--c-emerald)');
    saveGame();
    renderCompanyUpgradeUI();
    updateHomeUI();
  }

  function setDeckCustomSlot(index, pieceId) {
    initAudio();
    ensureDeckState();
    if (index < 0 || index >= CUSTOM_DECK_SLOTS_COUNT) return;
    if (!pieceId) {
      GameState.company.deck.customSlots[index] = null;
      if (typeof DXDeck !== 'undefined' && typeof DXDeck.syncActivePresetFromDeck === 'function') {
        DXDeck.syncActivePresetFromDeck(GameState.company);
      }
      window.activeDeckEditingSlot = null;
      playSound('rotate');
      showUpgradeFeedback(`🃏 追加枠${index + 1} を空枠にしました（現在デッキ ${getActiveDeckPieceIds(GameState.company.deck).length}枚）`, 'var(--c-text2)');
    } else {
      const p = PIECE_MAP[pieceId];
      if (!p || !isPieceUnlocked(pieceId)) return;
      GameState.company.deck.customSlots[index] = pieceId;
      if (typeof DXDeck !== 'undefined' && typeof DXDeck.syncActivePresetFromDeck === 'function') {
        DXDeck.syncActivePresetFromDeck(GameState.company);
      }
      window.activeDeckEditingSlot = null;
      playSound('place');
      showUpgradeFeedback(`🃏 追加枠${index + 1} に「${p.name}」を編成しました（現在デッキ ${getActiveDeckPieceIds(GameState.company.deck).length}枚）`, 'var(--c-emerald)');
    }
    saveGame();
    renderCompanyUpgradeUI();
    updateHomeUI();
  }

  function resetDeckToDefault() {
    initAudio();
    ensureDeckState();
    GameState.company.deck = {
      slotOverrides: {},
      customSlots: [null, null, null, null]
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.syncActivePresetFromDeck === 'function') {
      DXDeck.syncActivePresetFromDeck(GameState.company);
    }
    window.activeDeckEditingSlot = null;
    playSound('rotate');
    const ap = (typeof DXDeck !== 'undefined' && DXDeck.getActivePreset) ? DXDeck.getActivePreset(GameState.company) : null;
    const pLabel = ap ? `「${ap.name}」を` : '';
    showUpgradeFeedback(`🃏 ${pLabel}初期の20枚構成にリセットしました`, 'var(--c-emerald)');
    saveGame();
    renderCompanyUpgradeUI();
    updateHomeUI();
  }

  function borrowLoan(amount, tag = '') {
    initAudio();
    if (!GameState.company) return;
    if ((GameState.company.emergencyDebt || 0) > 0) {
      playSound('error');
      showUpgradeFeedback('🚫 街金からの借入が残っているため、信用審査で銀行から融資を受けられません！', 'var(--c-rose)');
      return;
    }
    const remCap = getRemainingLoanCapacity();
    const borrowAmt = Math.min(Number(amount) || 0, remCap);
    if (borrowAmt <= 0) {
      playSound('error');
      showUpgradeFeedback('融資限度額に達しているため、これ以上借り入れできません！', 'var(--c-rose)');
      return;
    }
    const bKey = tag ? `bank:borrow:${tag}` : `bank:borrow:${amount}`;
    const execBorrow = () => {
      GameState.company.debt = Math.round(((GameState.company.debt || 0) + borrowAmt) * 10) / 10;
      GameState.funds = Math.round((GameState.funds + borrowAmt) * 10) / 10;
      playSound('clear');
      showUpgradeFeedback(`🏦 銀行から ${borrowAmt.toFixed(1)}万円 の融資を受けました！`, 'var(--c-emerald)');
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute(bKey, execBorrow);
    } else {
      execBorrow();
    }
  }

  function repayLoan(amount) {
    initAudio();
    if (!GameState.company) return;
    const debt = GameState.company.debt || 0;
    if (debt <= 0) return;
    let repayAmt = amount === 'all' ? Math.min(GameState.funds, debt) : Math.min(Number(amount) || 0, debt);
    repayAmt = Math.round(repayAmt * 10) / 10;
    if (repayAmt <= 0 || GameState.funds < repayAmt) {
      playSound('error');
      showUpgradeFeedback('返済するための所持資金が足りません！', 'var(--c-rose)');
      return;
    }
    const execRepay = () => {
      GameState.funds = Math.max(0, Math.round((GameState.funds - repayAmt) * 10) / 10);
      GameState.company.debt = Math.max(0, Math.round((debt - repayAmt) * 10) / 10);
      playSound('clear');
      if (GameState.company.debt === 0) {
        showUpgradeFeedback(`🎉 銀行からの借入金を全額完済しました！`, 'var(--c-emerald)');
        if (window.DXTrophy && window.DXTrophy.checkAndUnlock) window.DXTrophy.checkAndUnlock(GameState);
      } else {
        showUpgradeFeedback(`💸 借入金を ${repayAmt.toFixed(1)}万円 繰上返済しました（残債 ${GameState.company.debt.toFixed(1)}万）`, 'var(--c-emerald)');
      }
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();

      const deadEnd = checkDeadEndBankruptcy();
      if (deadEnd.isBankrupt) {
        closeCompanyUpgradeModal();
        showGameOverModal(deadEnd.reason);
      }
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute(`bank:repay:${amount}`, execRepay);
    } else {
      execRepay();
    }
  }

  function borrowEmergencyLoan(amount) {
    initAudio();
    if (!GameState.company) return;
    const curDebt = GameState.company.emergencyDebt || 0;
    const maxEmerg = 50.0;
    const remDebtRoom = Math.max(0, Math.round((maxEmerg - curDebt) * 10) / 10);
    // 手数料10%(×1.10)加算後の残債が上限50.0万円を超えない範囲で手元借入額を制限
    const maxCashUnderCap = Math.floor((remDebtRoom / 1.10) * 10) / 10;
    const borrowCash = Math.min(Number(amount) || 0, maxCashUnderCap);
    if (borrowCash <= 0) {
      playSound('error');
      showUpgradeFeedback('街金の借入限度額（50万円）に達しています！', 'var(--c-rose)');
      return;
    }
    // 街金即時手数料 10%: 手元に入る資金は borrowCash だが、借入残債には1.1倍が加算される（上限50.0万で厳密キャップ）
    const addedDebt = Math.min(remDebtRoom, Math.round(borrowCash * 1.10 * 10) / 10);
    GameState.company.emergencyDebt = Math.min(maxEmerg, Math.round((curDebt + addedDebt) * 10) / 10);
    GameState.funds = Math.round((GameState.funds + borrowCash) * 10) / 10;
    budget = Math.round((budget + borrowCash) * 10) / 10;
    updateBudgetUI();
    playSound('coin');
    closeEmergencyLoanModal();
    showFloatingText(`+${borrowCash.toFixed(1)}万（街金・手数料込残債+${addedDebt.toFixed(1)}万）`, 'var(--c-amber)');
    saveGame();
    updateHomeUI();
  }

  function repayEmergencyLoan(amount) {
    initAudio();
    if (!GameState.company) return;
    const debt = GameState.company.emergencyDebt || 0;
    if (debt <= 0) return;
    let repayAmt = amount === 'all' ? Math.min(GameState.funds, debt) : Math.min(Number(amount) || 0, debt);
    repayAmt = Math.round(repayAmt * 10) / 10;
    if (repayAmt <= 0 || GameState.funds < repayAmt) {
      playSound('error');
      showUpgradeFeedback('返済するための所持資金が足りません！', 'var(--c-rose)');
      return;
    }
    const execRepayEmerg = () => {
      GameState.funds = Math.max(0, Math.round((GameState.funds - repayAmt) * 10) / 10);
      GameState.company.emergencyDebt = Math.max(0, Math.round((debt - repayAmt) * 10) / 10);
      playSound('clear');
      if (GameState.company.emergencyDebt === 0) {
        showUpgradeFeedback(`🎉 街金・緊急融資を全額完済しました！重い利息から解放されました！`, 'var(--c-emerald)');
        if (window.DXTrophy && window.DXTrophy.checkAndUnlock) window.DXTrophy.checkAndUnlock(GameState);
      } else {
        showUpgradeFeedback(`💸 街金に ${repayAmt.toFixed(1)}万円 返済しました（残債 ${GameState.company.emergencyDebt.toFixed(1)}万）`, 'var(--c-emerald)');
      }
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute('bank:repay_emerg', execRepayEmerg);
    } else {
      execRepayEmerg();
    }
  }

  function showEmergencyLoanPrompt(deficit = 0) {
    const modal = document.getElementById('emergency-loan-modal');
    if (!modal) return;
    const curDebt = (GameState.company && GameState.company.emergencyDebt) || 0;
    const maxEmerg = 50.0;
    const remCapacity = Math.max(0, maxEmerg - curDebt);

    const deficitEl = document.getElementById('emerg-deficit-val');
    if (deficitEl) deficitEl.textContent = Math.max(0.1, deficit).toFixed(1);

    const debtEl = document.getElementById('emerg-current-debt');
    if (debtEl) debtEl.textContent = `${curDebt.toFixed(1)}万円`;

    const btn10 = document.getElementById('btn-borrow-emerg-10');
    if (btn10) {
      const can10 = remCapacity >= 10;
      btn10.disabled = !can10;
      btn10.style.opacity = can10 ? '1' : '0.4';
      btn10.style.cursor = can10 ? 'pointer' : 'not-allowed';
    }

    const btn20 = document.getElementById('btn-borrow-emerg-20');
    if (btn20) {
      const can20 = remCapacity >= 20;
      btn20.disabled = !can20;
      btn20.style.opacity = can20 ? '1' : '0.4';
      btn20.style.cursor = can20 ? 'pointer' : 'not-allowed';
    }

    modal.style.display = 'flex';
  }

  function closeEmergencyLoanModal() {
    const modal = document.getElementById('emergency-loan-modal');
    if (modal) modal.style.display = 'none';
  }

  function showGameOverModal(reason) {
    const modal = document.getElementById('gameover-modal');
    if (!modal) return;
    playSound('error');
    const nameEl = document.getElementById('go-company-name');
    const reasonEl = document.getElementById('go-reason-box');
    const monthsEl = document.getElementById('go-months');
    const propsEl = document.getElementById('go-props');
    const fundsEl = document.getElementById('go-funds');
    const debtEl = document.getElementById('go-debt');

    const m = GameState.month || 1;
    const clearedCnt = (typeof getLifetimeStats === 'function') ? getLifetimeStats().cleared : (GameState.level || 0);
    const activeProps = (typeof getActivePropertyCount === 'function') ? getActivePropertyCount() : (GameState.properties || []).length;
    const bankDebt = GameState.company?.debt || 0;
    const emergDebt = GameState.company?.emergencyDebt || 0;
    const totalDebt = Math.round((bankDebt + emergDebt) * 10) / 10;

    if (nameEl) nameEl.textContent = GameState.companyName || '焼飯不動産';
    if (reasonEl && reason) reasonEl.textContent = reason;
    if (monthsEl) monthsEl.textContent = `${formatYearMonth(m)}（全 ${m} ヶ月・施工 ${clearedCnt} 件）`;
    if (propsEl) propsEl.textContent = `${activeProps} 棟`;
    if (fundsEl) fundsEl.textContent = `${(GameState.funds || 0).toFixed(1)} 万`;
    if (debtEl) {
      debtEl.textContent = emergDebt > 0
        ? `${totalDebt.toFixed(1)} 万 (銀行${bankDebt.toFixed(1)}/街金${emergDebt.toFixed(1)})`
        : `${totalDebt.toFixed(1)} 万`;
    }

    modal.style.display = 'flex';
  }

  function openResetConfirmModal() {
    if (window._inFreeMode) return;
    initAudio();
    playSound('tap');
    const lbl = document.getElementById('reset-confirm-slot-label');
    if (lbl && window.DXSave) lbl.textContent = `スロット${window.DXSave.getActiveSlot()}`;
    const modal = document.getElementById('reset-confirm-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeResetConfirmModal() {
    initAudio();
    playSound('tap');
    const modal = document.getElementById('reset-confirm-modal');
    if (modal) modal.style.display = 'none';
  }

  function resetGameFull(targetSlotNo, chosenDifficulty) {
    initAudio();
    const slotNo = (window.DXSave)
      ? (Number(targetSlotNo) || window.DXSave.getActiveSlot())
      : 1;
    if (window.DXSave) {
      window.DXSave.deleteSlot(slotNo);
      window.DXSave.setActiveSlot(slotNo);
    } else {
      try { localStorage.removeItem(SAVE_KEY); } catch(e) {}
    }
    isTutorialPracticeMode = false;
    tutorialPracticeSnapshot = null;
    tutorialBuildStep = 0;
    window.justCompletedTutorial = false;
    window.tutorialDoneMessage = '';
    resetGameStateFields();
    if (window.DXDifficulty && typeof window.DXDifficulty.isTrialEdition === 'function' && window.DXDifficulty.isTrialEdition()) {
      GameState.difficulty = 'easy';
    } else if (chosenDifficulty === 'easy' || chosenDifficulty === 'normal' || chosenDifficulty === 'hard') {
      GameState.difficulty = chosenDifficulty;
    }
    window._lastBuiltPlan = null;
    window._latestHomeFinance = null;
    currentLevelIdx = 0;
    window.pendingSalaryNegMonth = null;
    window.dismissConfirmingStaffId = null;
    window.replacingCandidateId = null;
    window.activeDeckEditingSlot = null;
    window.activeFlyerBreakdownKey = null;
    window.activePdBreakdownKey = null;
    window.currentDetailProp = null;
    window.currentViewerProp = null;
    selectedWallTarget = null;
    selectedDemolishTarget = null;
    demolishMode = false;

    ensureDeckState();
    ensureGameState();
    GameState.availableMissions = generateMissionPool(0);
    saveGame();

    [
      'gameover-modal',
      'reset-confirm-modal',
      'modal-help',
      'company-upgrade-modal',
      'modal-records',
      'modal-ending',
      'prop-detail-modal',
      'plan-viewer-modal',
      'capacity-alert-modal',
      'month-end-modal',
      'emergency-loan-modal'
    ].forEach(id => {
      const m = document.getElementById(id);
      if (m) m.style.display = 'none';
    });

    playSound('clear');
    if (typeof syncTutorialPuzzleUI === 'function') syncTutorialPuzzleUI();
    updateCompanyUI();
    updateHomeUI();
    showScreen('home');
    openCompanyNameModal(true);
  }

  function switchToSlot(slotNo) {
    isTutorialPracticeMode = false;
    tutorialPracticeSnapshot = null;
    window._lastBuiltPlan = null;
    window._latestHomeFinance = null;
    window.pendingSalaryNegMonth = null;
    window.dismissConfirmingStaffId = null;
    window.replacingCandidateId = null;
    window.activeDeckEditingSlot = null;
    window.activeFlyerBreakdownKey = null;
    window.activePdBreakdownKey = null;
    window.currentDetailProp = null;
    window.currentViewerProp = null;
    selectedWallTarget = null;
    selectedDemolishTarget = null;
    demolishMode = false;
    loadGame(slotNo);
    currentLevelIdx = GameState.level || 0;
    backfillDiscoveredFurnitureFromProperties();
    updateCompanyUI();
    updateHomeUI();
    if (window.DXEvents && window.DXEvents.renderHomeBanner) window.DXEvents.renderHomeBanner(GameState);
    enterFromTitleContinue();
  }

  function buyCompanyUpgrade(type, key) {
    initAudio();
    ensureDeckState();
    const co = GameState.company;
    const curOfficeDef = UPGRADE_CONFIG.office[co.officeLevel || 0] || UPGRADE_CONFIG.office[0];
    let triggeredEnding = false;
    let triggeredTrialClear = false;
    let confirmKey = null;
    let doApply = null;

    if (type === 'office') {
      const curLevel = co.officeLevel || 0;
      if (curLevel >= UPGRADE_CONFIG.office.length - 1) return;
      const compGate = (window.DXCompetition && window.DXCompetition.getOfficeUpgradeGate)
        ? window.DXCompetition.getOfficeUpgradeGate(curLevel + 1, GameState)
        : { unlocked: true };
      if (!compGate.unlocked) {
        playSound('error');
        if (compGate.trialLocked && window.DXDifficulty && window.DXDifficulty.openTrialUpsell) {
          window.DXDifficulty.openTrialUpsell('Rank 4〜5 オフィス移転');
          return;
        }
        showUpgradeFeedback(`🔒 昇格必須条件 未達成（${compGate.label}）`, 'var(--c-rose)');
        return;
      }
      const nextDef = UPGRADE_CONFIG.office[curLevel + 1];
      const effCost = getOfficeUpgradeCost(curLevel + 1);
      if (GameState.funds < effCost) {
        playSound('error');
        showUpgradeFeedback('所持資金が足りません！', 'var(--c-rose)');
        return;
      }
      confirmKey = 'upg:office';
      doApply = () => {
        GameState.funds = Math.round((GameState.funds - effCost) * 10) / 10;
        co.officeLevel++;
        if (co.officeLevel === 2 && !GameState.hasShownTrialClear && window.DXDifficulty && typeof window.DXDifficulty.isTrialEdition === 'function' && window.DXDifficulty.isTrialEdition()) {
          GameState.hasShownTrialClear = true;
          triggeredTrialClear = true;
        }
        if (typeof DXDeck !== 'undefined' && typeof DXDeck.ensurePresets === 'function') {
          DXDeck.ensurePresets(co);
        }
        playSound('clear');
        const isHqNow = co.officeLevel >= UPGRADE_CONFIG.office.length - 1;
        showUpgradeFeedback(isHqNow ? '🏢 Rank 5「本社自社ビル」完成！社員4人目・🏆4大大会が解禁されました！' : `🏢 本社オフィスを「Rank ${co.officeLevel + 1} ${nextDef.name}」へ移転しました！プリセット枠・各種上限が拡張されました！`, 'var(--c-emerald)');
        if (isHqNow && window.DXCompetition && typeof window.DXCompetition.checkAndApplyClearState === 'function') {
          if (window.DXCompetition.checkAndApplyClearState()) triggeredEnding = true;
        }
        if (window.DXTrophy && typeof window.DXTrophy.checkAndUnlock === 'function') {
          const tRes = window.DXTrophy.checkAndUnlock(GameState, { suppressEndingModal: triggeredEnding });
          if (tRes && tRes.triggeredTrueEnding) triggeredEnding = true;
        }
      };
    } else if (type === 'desk') {
      const curDesks = co.deskCount || 0;
      if (curDesks >= UPGRADE_CONFIG.desks.length) return;
      if (curDesks >= curOfficeDef.maxDesks) {
        playSound('error');
        showUpgradeFeedback('現在のオフィスではこれ以上デスクを増やせません！本社オフィスを移転してください。', 'var(--c-rose)');
        return;
      }
      const deskDef = UPGRADE_CONFIG.desks[curDesks];
      if (GameState.funds < deskDef.cost) {
        playSound('error');
        showUpgradeFeedback('所持資金が足りません！', 'var(--c-rose)');
        return;
      }
      confirmKey = 'upg:desk';
      doApply = () => {
        GameState.funds = Math.round((GameState.funds - deskDef.cost) * 10) / 10;
        co.deskCount = curDesks + 1;
        playSound('clear');
        showUpgradeFeedback(`🪑 「${deskDef.name}」を設置しました！（雇用枠 ${co.deskCount}席）`, 'var(--c-emerald)');
      };
    } else if (type === 'capacity') {
      const curCapLv = co.capacityLevel || 0;
      if (curCapLv >= UPGRADE_CONFIG.capacity.length - 1) return;
      if (curCapLv >= curOfficeDef.maxCapacityLevel) {
        playSound('error');
        showUpgradeFeedback('現在のオフィスではこれ以上の上位管理システムを運用できません！本社オフィスを移転してください。', 'var(--c-rose)');
        return;
      }
      const nextCapDef = UPGRADE_CONFIG.capacity[curCapLv + 1];
      if (GameState.funds < nextCapDef.cost) {
        playSound('error');
        showUpgradeFeedback('所持資金が足りません！', 'var(--c-rose)');
        return;
      }
      confirmKey = 'upg:capacity';
      doApply = () => {
        GameState.funds = Math.round((GameState.funds - nextCapDef.cost) * 10) / 10;
        co.capacityLevel = curCapLv + 1;
        playSound('clear');
        showUpgradeFeedback(`📂 「${nextCapDef.name}」を導入しました！（基本管理枠 ${nextCapDef.capacity}棟）`, 'var(--c-emerald)');
      };
    } else if (type === 'sales') {
      const curLevel = co.salesLevel || 1;
      if (curLevel >= UPGRADE_CONFIG.sales.length) return;
      if (curLevel >= curOfficeDef.maxSalesLevel) {
        playSound('error');
        showUpgradeFeedback('オフィスランクの上限に達しています！本社オフィスを移転してください。', 'var(--c-rose)');
        return;
      }
      const nextDef = UPGRADE_CONFIG.sales[curLevel];
      if (GameState.funds < nextDef.cost) {
        playSound('error');
        showUpgradeFeedback('所持資金が足りません！', 'var(--c-rose)');
        return;
      }
      confirmKey = 'upg:sales';
      doApply = () => {
        GameState.funds = Math.round((GameState.funds - nextDef.cost) * 10) / 10;
        co.salesLevel++;
        playSound('clear');
        showUpgradeFeedback(`✨ 営業力 Lv.${co.salesLevel}（${nextDef.name}）へ強化しました！`, 'var(--c-emerald)');
      };
    } else if (type === 'brand') {
      const curLevel = co.brandLevel || 1;
      if (curLevel >= UPGRADE_CONFIG.brand.length) return;
      if (curLevel >= curOfficeDef.maxBrandLevel) {
        playSound('error');
        showUpgradeFeedback('オフィスランクの上限に達しています！本社オフィスを移転してください。', 'var(--c-rose)');
        return;
      }
      const nextDef = UPGRADE_CONFIG.brand[curLevel];
      if (GameState.funds < nextDef.cost) {
        playSound('error');
        showUpgradeFeedback('所持資金が足りません！', 'var(--c-rose)');
        return;
      }
      confirmKey = 'upg:brand';
      doApply = () => {
        GameState.funds = Math.round((GameState.funds - nextDef.cost) * 10) / 10;
        co.brandLevel++;
        playSound('clear');
        showUpgradeFeedback(`✨ ブランド知名度 Lv.${co.brandLevel}（${nextDef.name}）へ強化しました！`, 'var(--c-emerald)');
      };
    } else if (type === 'feature') {
      const featGroup = UPGRADE_CONFIG.features[key];
      if (!featGroup || !featGroup.levels) return;
      const curLv = getFeatureLevel(key);
      const maxLv = featGroup.levels.length - 1;
      if (curLv >= maxLv) return;
      const nextLvDef = featGroup.levels[curLv + 1];
      const curOfficeLv = co.officeLevel || 0;
      if (curOfficeLv < (nextLvDef.reqOfficeLevel || 0)) {
        playSound('error');
        showUpgradeFeedback('オフィスランクが不足しています！本社オフィスを移転してください。', 'var(--c-rose)');
        return;
      }
      if (GameState.funds < nextLvDef.cost) {
        playSound('error');
        showUpgradeFeedback('所持資金が足りません！', 'var(--c-rose)');
        return;
      }
      confirmKey = `upg:feature:${key}`;
      doApply = () => {
        GameState.funds = Math.round((GameState.funds - nextLvDef.cost) * 10) / 10;
        co.features[key] = curLv + 1;
        if (key === 'extraAttempts') {
          GameState.attempts = getMaxAttempts();
        }
        if (key === 'handSize') {
          const targetSlots = getMaxHandSlots();
          while (draftSlots.length < targetSlots) {
            draftSlots.push(drawPieceFromDeck());
            keepStates.push(false);
            keepCounts.push(0);
          }
          if (GameState.activeBuild && Array.isArray(GameState.activeBuild.draftSlots)) {
            while (GameState.activeBuild.draftSlots.length < targetSlots) {
              GameState.activeBuild.draftSlots.push(drawPieceFromDeck());
              if (Array.isArray(GameState.activeBuild.keepStates)) GameState.activeBuild.keepStates.push(false);
              if (Array.isArray(GameState.activeBuild.keepCounts)) GameState.activeBuild.keepCounts.push(0);
            }
            GameState.activeBuild.drawPile = drawPile;
            GameState.activeBuild.discardPile = discardPile;
          }
          if (screens.game?.classList.contains('active')) {
            renderDraftUI();
          }
        }
        if (key === 'freeFlip') {
          updateMirrorButton();
        }
        playSound('clear');
        showUpgradeFeedback(`✨ 設備投資「${featGroup.name} Lv.${co.features[key]}（${nextLvDef.name}）」を導入しました！`, 'var(--c-emerald)');
      };
    }

    if (!doApply) return;

    const finalizeUpgrade = () => {
      doApply();
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();

      if (triggeredEnding) {
        closeCompanyUpgradeModal();
        setTimeout(() => {
          openEndingModal(true);
        }, 350);
        return;
      } else if (triggeredTrialClear) {
        closeCompanyUpgradeModal();
        setTimeout(() => {
          if (window.DXDifficulty && typeof window.DXDifficulty.openTrialClearModal === 'function') {
            window.DXDifficulty.openTrialClearModal();
          }
        }, 260);
        return;
      }

      const deadEnd = checkDeadEndBankruptcy();
      if (deadEnd.isBankrupt) {
        closeCompanyUpgradeModal();
        showGameOverModal(deadEnd.reason);
      } else if (GameState.funds < MIN_BUILD_FUNDS) {
        showUpgradeFeedback(`💡 建築資金が${MIN_BUILD_FUNDS}万円未満になりました。「🏦 銀行融資」タブから運転資金を借り入れできます！`, 'var(--c-rose)');
      }
    };

    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute(confirmKey, finalizeUpgrade);
    } else {
      finalizeUpgrade();
    }
  }

  function postJobAd() {
    initAudio();
    if (!GameState?.company) return;
    const co = GameState.company;
    const maxSlots = getMaxStaffSlots();
    if (maxSlots === 0) {
      playSound('error');
      showUpgradeFeedback('デスクがありません。「執務デスク増設」でスロットを増設してください！', 'var(--c-rose)');
      return;
    }
    const adCost = getRecruitAdCost(co.hiredStaff?.length || 0);
    if (GameState.funds < adCost) {
      playSound('error');
      showUpgradeFeedback(`資金不足です！（掲載費: ${adCost}万円）`, 'var(--c-rose)');
      return;
    }
    const execAd = () => {
      GameState.funds = Math.round((GameState.funds - adCost) * 10) / 10;
      if (!co.recruitment) co.recruitment = { status: 'none', candidates: [] };
      co.recruitment.status = 'posted';
      window.replacingCandidateId = null;
      playSound('clear');
      showUpgradeFeedback(`📢 求人広告を掲載しました（-${adCost}万）。来月応募者が届きます！`, 'var(--c-emerald)');
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute('staff:ad', execAd);
    } else {
      execAd();
    }
  }

  function scoutImmediately() {
    initAudio();
    if (!GameState?.company) return;
    const co = GameState.company;
    const maxSlots = getMaxStaffSlots();
    if (maxSlots === 0) {
      playSound('error');
      showUpgradeFeedback('デスクがありません。「執務デスク増設」でスロットを増設してください！', 'var(--c-rose)');
      return;
    }
    const scoutCost = getRecruitScoutCost(co.hiredStaff?.length || 0);
    if (GameState.funds < scoutCost) {
      playSound('error');
      showUpgradeFeedback(`資金不足です！（即時スカウト費: ${scoutCost}万円）`, 'var(--c-rose)');
      return;
    }
    const execScout = () => {
      GameState.funds = Math.round((GameState.funds - scoutCost) * 10) / 10;
      if (!co.recruitment) co.recruitment = { status: 'none', candidates: [] };
      co.recruitment.status = 'active';
      co.recruitment.candidates = generateCandidateBatch(3, co.officeLevel || 1);
      window.replacingCandidateId = null;
      playSound('clear');
      showUpgradeFeedback(`⚡ 人材紹介エージェントから応募者3名が到着しました！（-${scoutCost}万）`, 'var(--c-emerald)');
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute('staff:scout', execScout);
    } else {
      execScout();
    }
  }

  function stopJobAd() {
    initAudio();
    if (!GameState?.company?.recruitment) return;
    GameState.company.recruitment.status = 'none';
    GameState.company.recruitment.candidates = [];
    window.replacingCandidateId = null;
    playSound('tap');
    showUpgradeFeedback('📢 求人掲載を停止しました（来月以降の維持費はかかりません）', 'var(--c-text2)');
    saveGame();
    renderCompanyUpgradeUI();
    updateHomeUI();
  }

  function startReplaceCandidate(candId) {
    initAudio();
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(true);
    }
    window.replacingCandidateId = (window.replacingCandidateId === candId) ? null : candId;
    playSound('tap');
    renderCompanyUpgradeUI();
  }

  function cancelReplaceCandidate() {
    initAudio();
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(true);
    }
    window.replacingCandidateId = null;
    playSound('tap');
    renderCompanyUpgradeUI();
  }

  function buildHiredStaffRecord(cand) {
    const rec = {
      id: cand.id, name: cand.name, avatar: cand.avatar,
      rank: cand.rank, rankLabel: cand.rankLabel, stars: cand.stars,
      role: cand.role, salary: cand.salary, skills: cand.skills,
      aptitude: cand.aptitude, contractFee: cand.contractFee || 0
    };
    return (window.DXStaff && window.DXStaff.ensureStaffMember) ? window.DXStaff.ensureStaffMember(rec) : rec;
  }

  function replaceHireCandidate(candId, targetStaffId) {
    initAudio();
    if (!GameState?.company) return;
    const co = GameState.company;
    if (!co.hiredStaff) co.hiredStaff = [];
    const cand = co.recruitment?.candidates?.find(c => c.id === candId);
    const staffIdx = co.hiredStaff.findIndex(s => s.id === targetStaffId);
    if (!cand || staffIdx === -1) return;
    const preCheck = window.DXStaff?.getHireActionCheck ? window.DXStaff.getHireActionCheck(cand) : { fee: 0, canAfford: true };
    if (!preCheck.canAfford) {
      playSound('error');
      showUpgradeFeedback(`契約金（${preCheck.fee}万円）が不足しています！`, 'var(--c-rose)');
      return;
    }

    const execReplace = () => {
      const cIdx = co.recruitment?.candidates?.findIndex(c => c.id === candId);
      const sIdx = co.hiredStaff.findIndex(s => s.id === targetStaffId);
      if (cIdx === -1 || cIdx === undefined || sIdx === -1) return;
      const picked = co.recruitment.candidates[cIdx];
      const oldStaff = co.hiredStaff[sIdx];
      const pay = window.DXStaff?.chargeCandidateContractFee ? window.DXStaff.chargeCandidateContractFee(picked) : { ok: true, fee: 0 };
      if (!pay.ok) {
        playSound('error');
        showUpgradeFeedback(`契約金（${pay.fee}万円）が不足しています！`, 'var(--c-rose)');
        return;
      }

      co.hiredStaff[sIdx] = buildHiredStaffRecord(picked);
      co.recruitment.candidates.splice(cIdx, 1);
      window.replacingCandidateId = null;

      // 満席での入替採用完了後は、意図しない維持費発生を防ぐため求人掲載を自動終了する
      const maxSlots = getMaxStaffSlots();
      if (co.hiredStaff.length >= maxSlots || co.recruitment.candidates.length === 0) {
        co.recruitment.status = 'none';
        co.recruitment.candidates = [];
      }

      playSound('clear');
      const feeTxt = pay.fee > 0 ? `（契約金 -${pay.fee}万）` : '';
      showUpgradeFeedback(`🔄 ${oldStaff.name}を解雇し、新たに${picked.name}を迎え入れました！${feeTxt}`, 'var(--c-emerald)');
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute(`staff:replace:${candId}:${targetStaffId}`, execReplace);
    } else {
      execReplace();
    }
  }

  function hireCandidate(candId) {
    initAudio();
    if (!GameState?.company) return;
    const co = GameState.company;
    const maxSlots = getMaxStaffSlots();
    if (!co.hiredStaff) co.hiredStaff = [];
    if (co.hiredStaff.length >= maxSlots) {
      startReplaceCandidate(candId);
      return;
    }
    const cand = co.recruitment?.candidates?.find(c => c.id === candId);
    if (!cand) return;
    const preCheck = window.DXStaff?.getHireActionCheck ? window.DXStaff.getHireActionCheck(cand) : { fee: 0, canAfford: true };
    if (!preCheck.canAfford) {
      playSound('error');
      showUpgradeFeedback(`契約金（${preCheck.fee}万円）が不足しています！`, 'var(--c-rose)');
      return;
    }

    const execHire = () => {
      const idx = co.recruitment?.candidates?.findIndex(c => c.id === candId);
      if (idx === -1 || idx === undefined) return;
      const picked = co.recruitment.candidates[idx];
      const pay = window.DXStaff?.chargeCandidateContractFee ? window.DXStaff.chargeCandidateContractFee(picked) : { ok: true, fee: 0 };
      if (!pay.ok) {
        playSound('error');
        showUpgradeFeedback(`契約金（${pay.fee}万円）が不足しています！`, 'var(--c-rose)');
        return;
      }
      co.hiredStaff.push(buildHiredStaffRecord(picked));

      co.recruitment.candidates.splice(idx, 1);
      window.replacingCandidateId = null;

      if (co.hiredStaff.length >= maxSlots || co.recruitment.candidates.length === 0) {
        co.recruitment.status = 'none';
        co.recruitment.candidates = [];
      }

      playSound('clear');
      const feeTxt = pay.fee > 0 ? `（契約金 -${pay.fee}万）` : '';
      showUpgradeFeedback(`🤝 ${picked.name}を採用しました！${feeTxt}`, 'var(--c-emerald)');
      saveGame();
      renderCompanyUpgradeUI();
      updateHomeUI();
    };
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.armOrExecute === 'function') {
      DXDeck.armOrExecute(`staff:hire:${candId}`, execHire);
    } else {
      execHire();
    }
  }

  function startDismissStaff(staffId) {
    initAudio();
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearConfirm === 'function') {
      DXDeck.clearConfirm(true);
    }
    window.dismissConfirmingStaffId = staffId;
    if (dismissConfirmTimer) clearTimeout(dismissConfirmTimer);
    dismissConfirmTimer = setTimeout(() => {
      window.dismissConfirmingStaffId = null;
      renderCompanyUpgradeUI();
    }, 3500);
    renderCompanyUpgradeUI();
  }

  function confirmDismissStaff(staffId) {
    if (dismissConfirmTimer) clearTimeout(dismissConfirmTimer);
    dismissStaff(staffId);
  }

  function dismissStaff(staffId) {
    initAudio();
    if (!GameState.company || !GameState.company.hiredStaff) return;
    const staff = GameState.company.hiredStaff.find(s => s.id === staffId);
    const staffName = staff ? staff.name : 'スタッフ';
    GameState.company.hiredStaff = GameState.company.hiredStaff.filter(s => s.id !== staffId);
    window.dismissConfirmingStaffId = null;
    playSound('tap');
    showUpgradeFeedback(`👋 ${staffName}を解雇しました`, 'var(--c-text2)');
    saveGame();
    renderCompanyUpgradeUI();
    updateHomeUI();
  }

  window.buyCompanyUpgrade = buyCompanyUpgrade;
  window.postJobAd = postJobAd;
  window.scoutImmediately = scoutImmediately;
  window.stopJobAd = stopJobAd;
  window.startReplaceCandidate = startReplaceCandidate;
  window.cancelReplaceCandidate = cancelReplaceCandidate;
  window.replaceHireCandidate = replaceHireCandidate;
  window.hireCandidate = hireCandidate;
  window.startDismissStaff = startDismissStaff;
  window.confirmDismissStaff = confirmDismissStaff;
  window.dismissStaff = dismissStaff;
  window.borrowLoan = borrowLoan;
  window.repayLoan = repayLoan;
  window.borrowEmergencyLoan = borrowEmergencyLoan;
  window.repayEmergencyLoan = repayEmergencyLoan;
  window.unlockPiece = unlockPiece;
  window.setDeckSlotOverride = setDeckSlotOverride;
  window.setDeckCustomSlot = setDeckCustomSlot;
  window.resetDeckToDefault = resetDeckToDefault;

  // Company Upgrade Modal Events
  document.getElementById('btn-open-upgrade')?.addEventListener('click', () => openCompanyUpgradeModal('company'));
  document.getElementById('btn-close-upgrade')?.addEventListener('click', closeCompanyUpgradeModal);
  document.getElementById('company-upgrade-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target.id === 'company-upgrade-modal') closeCompanyUpgradeModal();
  });
  document.getElementById('tab-upg-company')?.addEventListener('click', () => {
    initAudio();
    switchUpgradeTab('company');
  });
  document.getElementById('tab-upg-deck')?.addEventListener('click', () => {
    initAudio();
    switchUpgradeTab('deck');
  });
  document.getElementById('tab-upg-staff')?.addEventListener('click', () => {
    initAudio();
    switchUpgradeTab('staff');
  });
  document.getElementById('tab-upg-bank')?.addEventListener('click', () => {
    initAudio();
    switchUpgradeTab('bank');
  });
  const getResetDifficulty = () => (
    (window.DXDifficulty && typeof window.DXDifficulty.isTrialEdition === 'function' && window.DXDifficulty.isTrialEdition())
      ? 'easy'
      : (GameState.difficulty || 'normal')
  );
  document.getElementById('btn-gameover-reset')?.addEventListener('click', () => resetGameFull(undefined, getResetDifficulty()));
  document.getElementById('btn-open-reset-confirm')?.addEventListener('click', openResetConfirmModal);
  document.getElementById('btn-open-save-transfer')?.addEventListener('click', () => {
    initAudio(); playSound('tap');
    if (window.DXSave) window.DXSave.openTransferModal({ mode: 'export', target: window.DXSave.getActiveSlot() });
  });
  document.getElementById('btn-close-reset-confirm')?.addEventListener('click', closeResetConfirmModal);
  document.getElementById('btn-reset-cancel')?.addEventListener('click', closeResetConfirmModal);
  document.getElementById('btn-reset-execute')?.addEventListener('click', () => resetGameFull(undefined, getResetDifficulty()));
  document.getElementById('reset-confirm-modal')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'reset-confirm-modal') closeResetConfirmModal();
  });

  let latestHomeFinance = null;

  function renderHomeFinanceModal() {
    const bodyEl = document.getElementById('home-finance-body');
    const bankBtn = document.getElementById('btn-home-finance-bank');
    if (!bodyEl) return;
    const f = latestHomeFinance || {
      funds: GameState.funds || 0,
      debt: GameState.company?.debt || 0,
      emergDebt: GameState.company?.emergencyDebt || 0,
      totalRent: 0,
      totalMaint: 0,
      officeCost: 0,
      totalSalaries: 0,
      recMaint: 0,
      bankLoanPay: 0,
      emergLoanPay: 0,
      netIncome: 0
    };
    const netColor = f.netIncome >= 0 ? '#34d399' : '#fb7185';
    const netSign = f.netIncome >= 0 ? '+' : '';
    const rows = [
      { label: '家賃収入', val: `+${f.totalRent.toFixed(1)}万`, color: '#34d399' },
      { label: '物件維持費', val: `-${f.totalMaint.toFixed(1)}万`, color: f.totalMaint > 0 ? '#fb7185' : '#64748b' },
      { label: '事務所固定費', val: `-${f.officeCost.toFixed(1)}万`, color: f.officeCost > 0 ? '#fb7185' : '#64748b' },
      { label: '社員人件費', val: `-${f.totalSalaries.toFixed(1)}万`, color: f.totalSalaries > 0 ? '#fb7185' : '#64748b' },
      { label: '求人広告費', val: `-${f.recMaint.toFixed(1)}万`, color: f.recMaint > 0 ? '#fb7185' : '#64748b' },
      { label: '借入返済（元利）', val: `-${(f.bankLoanPay + f.emergLoanPay).toFixed(1)}万`, color: (f.bankLoanPay + f.emergLoanPay) > 0 ? '#fb7185' : '#64748b' }
    ];
    bodyEl.innerHTML = `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <div style="background:rgba(15,23,42,0.65); border:1px solid #334155; border-radius:8px; padding:8px 10px;">
          <div style="font-size:10.5px; color:#94a3b8;">所持資金</div>
          <div class="font-num" style="font-size:18px; font-weight:800; color:#7dd3fc;">${f.funds.toFixed(1)}万</div>
          ${f.debt > 0 ? `<div style="font-size:10px; color:#fb7185;">銀行借入: -${f.debt.toFixed(1)}万</div>` : ''}
          ${f.emergDebt > 0 ? `<div style="font-size:10px; color:#fda4af;">街金: -${f.emergDebt.toFixed(1)}万 (月利10%)</div>` : ''}
        </div>
        <div style="background:rgba(15,23,42,0.65); border:1px solid #334155; border-radius:8px; padding:8px 10px;">
          <div style="font-size:10.5px; color:#94a3b8;">月間純収支</div>
          <div class="font-num" style="font-size:18px; font-weight:800; color:${netColor};">${netSign}${f.netIncome.toFixed(1)}万/月</div>
        </div>
      </div>
      <div style="background:var(--c-surface2); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:9px 11px; display:flex; flex-direction:column; gap:5px; font-size:12px;">
        ${rows.map(r => `
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="color:#cbd5e1;">${r.label}</span>
            <strong class="font-num" style="color:${r.color};">${r.val}</strong>
          </div>
        `).join('')}
      </div>
    `;
    if (bankBtn) {
      bankBtn.style.display = isTutorialPhaseActive() ? 'none' : 'inline-flex';
    }
  }

  function openHomeFinanceModal() {
    initAudio();
    playSound('tap');
    renderHomeFinanceModal();
    const modal = document.getElementById('home-finance-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeHomeFinanceModal() {
    const modal = document.getElementById('home-finance-modal');
    if (modal) modal.style.display = 'none';
  }

  document.getElementById('btn-home-funds-card')?.addEventListener('click', openHomeFinanceModal);
  document.getElementById('btn-home-income-card')?.addEventListener('click', openHomeFinanceModal);
  document.getElementById('btn-close-home-finance')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); closeHomeFinanceModal();
  });
  document.getElementById('btn-close-home-finance-bottom')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); closeHomeFinanceModal();
  });
  document.getElementById('btn-home-finance-bank')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    closeHomeFinanceModal();
    if (!isTutorialPhaseActive()) {
      openCompanyUpgradeModal('bank');
    }
  });
  document.getElementById('home-finance-modal')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'home-finance-modal') closeHomeFinanceModal();
  });

function updateHomeUI() {
    ensureDeckState();
    const debt = GameState.company.debt || 0;
    const emergDebt = GameState.company.emergencyDebt || 0;
    const nameEl = document.getElementById('home-co-name');
    if (nameEl) nameEl.textContent = GameState.companyName || '焼飯不動産';
    const curM = GameState.month || 1;
    const monthInYear = ((curM - 1) % 12) + 1;
    const curYear = Math.floor((curM - 1) / 12) + 1;
    const calEl = document.getElementById('home-co-calendar');
    if (calEl) calEl.textContent = `${curYear}年目 ${monthInYear}月`;

    const fundsEl = document.getElementById('home-co-funds');
    if (fundsEl) {
      fundsEl.innerHTML = `${GameState.funds.toFixed(1)}<span class="stat-unit">万</span>`;
    }
    const debtPillEl = document.getElementById('home-funds-debt-pill');
    if (debtPillEl) {
      const totalDebt = debt + emergDebt;
      if (totalDebt > 0) {
        debtPillEl.textContent = `借-${totalDebt.toFixed(1)}万`;
        debtPillEl.style.display = 'inline-block';
      } else {
        debtPillEl.style.display = 'none';
      }
    }
    const fundsSubEl = document.getElementById('home-co-funds-sub');
    if (fundsSubEl) {
      const debtLines = [];
      if (debt > 0) debtLines.push(`<div style="color:var(--c-rose); font-weight:700;">(銀行借入: -${debt.toFixed(1)}万)</div>`);
      if (emergDebt > 0) debtLines.push(`<div style="color:#fb7185; font-weight:700;">(街金: -${emergDebt.toFixed(1)}万 / 月利10%)</div>`);
      if (debtLines.length > 0) {
        fundsSubEl.innerHTML = debtLines.join('');
        fundsSubEl.style.display = '';
      } else {
        fundsSubEl.innerHTML = '';
        fundsSubEl.style.display = 'none';
      }
    }

    // Company Badges (Rankのみシンプルに表示。クリア表彰状は壁トロフィーへ集約)
    const activeCount = getActivePropertyCount();
    const maxCap = getMaxPropertyCapacity();
    const isAtCap = activeCount >= maxCap;

    const badgesEl = document.getElementById('home-co-badges');
    if (badgesEl) {
      const curOfficeLv = GameState.company.officeLevel || 0;
      const curOfficeDef = UPGRADE_CONFIG.office[curOfficeLv] || UPGRADE_CONFIG.office[0];
      const diffBadge = (window.DXDifficulty && typeof window.DXDifficulty.renderDiffBadgeHtml === 'function')
        ? window.DXDifficulty.renderDiffBadgeHtml(GameState)
        : '';
      badgesEl.innerHTML = `
        <button id="btn-home-office-badge" type="button" class="btn" title="タップで会社強化を開く" style="font-size:11px; background:#fef3c7; color:#b45309; border:1px solid #fde68a; padding:2.5px 8px; border-radius:10px; font-weight:800; display:inline-flex; align-items:center; gap:3.5px; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.06); line-height:1.25;">
          <i class="ph-bold ph-buildings"></i>Rank ${curOfficeLv + 1} ${curOfficeDef.name}
        </button>
        ${diffBadge}
      `;

      const officeBtn = document.getElementById('btn-home-office-badge');
      if (officeBtn) {
        officeBtn.onclick = (e) => {
          e.stopPropagation();
          if (isTutorialPhaseActive()) return;
          initAudio();
          openCompanyUpgradeModal('company');
        };
      }
    }

    const recordsBadgeEl = document.getElementById('home-records-badge');
    if (recordsBadgeEl) {
      const furnTotal = (window.FurnitureCatalog && Array.isArray(window.FurnitureCatalog.ITEMS)) ? window.FurnitureCatalog.ITEMS.length : 0;
      recordsBadgeEl.textContent = furnTotal > 0
        ? `${getDiscoveredMasterComboCount()}/${COMBO_MASTER_LIST.length}・🪑${getDiscoveredFurnitureCount()}/${furnTotal}`
        : `${getDiscoveredMasterComboCount()}/${COMBO_MASTER_LIST.length}`;
    }

    const capEl = document.getElementById('home-property-capacity');
    if (capEl) {
      if (activeCount > maxCap) {
        capEl.textContent = `${activeCount} / ${maxCap}棟 (超過)`;
        capEl.style.background = 'rgba(225, 29, 72, 0.22)';
        capEl.style.color = '#fda4af';
        capEl.style.border = '1px solid rgba(244, 63, 94, 0.5)';
      } else if (activeCount === maxCap) {
        capEl.textContent = `${activeCount} / ${maxCap}棟 (満杯)`;
        capEl.style.background = 'rgba(245, 158, 11, 0.18)';
        capEl.style.color = '#fcd34d';
        capEl.style.border = '1px solid rgba(245, 158, 11, 0.45)';
      } else {
        const rem = maxCap - activeCount;
        capEl.textContent = `${activeCount} / ${maxCap}棟 (空き${rem})`;
        capEl.style.background = '#334155';
        capEl.style.color = '#e2e8f0';
        capEl.style.border = '1px solid #475569';
      }
    }

    const listEl = document.getElementById('property-list');
    listEl.innerHTML = '';
    let totalRent = 0;
    let totalMaint = 0;
    if (!GameState.properties || GameState.properties.length === 0) {
      listEl.innerHTML = '<div style="padding:20px; text-align:center; color:#94a3b8;">所有物件はありません</div>';
    } else {
      GameState.properties.forEach((p, idx) => {
        // フォールバック
        if (!p.id) p.id = Date.now() + idx;
        if (!p.propertyNo) p.propertyNo = (p.level !== undefined ? p.level + 1 : idx + 1);
        if (p.createdMonth === undefined) p.createdMonth = GameState.month - 1;
        if (p.baseRent === undefined) p.baseRent = (p.rent * 0.8) || 0;
        if (p.vacantMonths === undefined) {
          p.vacantMonths = (p.vacancyTurns && p.vacancyTurns > 0) ? p.vacancyTurns : 0;
        }

        const stats = calcPropertyStats(p);
        totalMaint += stats.maintCost;

        let rentDisplay = stats.effectiveRentMonthly !== undefined ? stats.effectiveRentMonthly : p.rent;
        if (stats.isVacant) {
          rentDisplay = 0;
        } else {
          totalRent += rentDisplay;
        }

        const rank = getPropertyRank(stats.degRate);
        const rankStyle = getRankBadgeStyle(rank);
        const color = p.isClear ? '#34d399' : '#fbbf24';
        const propNo = p.propertyNo || (p.level !== undefined ? p.level + 1 : idx + 1);
        const evBadges = [];
        if (p.awardBadge) evBadges.push(`<span class="dx-prop-badge-award">${p.awardBadge}</span>`);
        if ((p.buzzUntilMonth || 0) >= (GameState.month || 1)) evBadges.push(`<span class="dx-prop-badge-buzz">${p.buzzLabel || '📺取材+25%'}</span>`);
        const statusBadge = (stats.isVacant
          ? `<span style="font-size:10px; background:rgba(225,29,72,0.22); color:#fda4af; border:1px solid rgba(244,63,94,0.45); padding:2px 6px; border-radius:4px; font-weight:700;">⚠️ 空室${stats.vacantMonths || 1}ヶ月目</span>`
          : (!stats.canSell
            ? `<span style="font-size:10px; background:#334155; color:#cbd5e1; padding:2px 6px; border-radius:4px; font-weight:700;">🔒売ロック${stats.sellLockRemain}ヶ月</span>`
            : '')) + (evBadges.length ? ' ' + evBadges.join(' ') : '');
        const remBarrier = (stats.barrierMonths > 0)
          ? Math.max(0, stats.barrierMonths - Math.max(0, stats.tenantTenure - 1))
          : 0;
        const thirdMetricHtml = stats.isVacant
          ? `<span style="color:#60a5fa; font-weight:700;">入居率 ${stats.fillChance}%</span>`
          : (stats.isOriginal && remBarrier > 0
            ? `<span style="color:#34d399; font-weight:600;">🛡️ 保証残${remBarrier}ヶ月</span>`
            : (!stats.isOriginal && stats.tenantTenure <= 3
              ? `<span style="color:#38bdf8; font-weight:600;">🛡️ 定着残${Math.max(1, 4 - stats.tenantTenure)}ヶ月</span>`
              : `<span style="color:${parseFloat(stats.evictRate) >= 15 ? '#fb7185' : '#94a3b8'}; font-weight:${parseFloat(stats.evictRate) >= 15 ? '700' : 'normal'};">退去 ${stats.evictRate}%</span>`));
        const netMonthlyColor = stats.netMonthlyProfit >= 0 ? '#34d399' : '#fb7185';

        listEl.innerHTML += `
          <div class="prop-list-item" data-id="${p.id}" style="padding:11px 12px; background:rgba(15,23,42,0.55); border:1px solid #334155; border-radius:8px; margin-bottom:8px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:12px; transition: background 0.2s, border-color 0.2s;">
            <div style="flex:1; min-width:0;">
              <div style="font-weight:bold; color:#f8fafc; font-size:14px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span style="display:inline-block; padding:2px 6px; ${rankStyle} border-radius:4px; font-size:11px; font-weight:bold; box-shadow:0 1px 2px rgba(0,0,0,0.2);">Rank ${rank}</span>
                <span>物件 No.${propNo}</span>
                ${statusBadge}
              </div>
              <div style="font-size:11px; color:#94a3b8; margin-top:5px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                <span>築${stats.buildingAge}ヶ月</span>
                <span style="color:#fb7185;">維持費 -${stats.maintCost.toFixed(1)}万</span>
                ${thirdMetricHtml}
              </div>
            </div>
            <div style="flex-shrink:0; text-align:right; white-space:nowrap;">
              <div style="font-weight:900; color:${stats.isVacant ? '#64748b' : color}; font-size:16px;">
                ${stats.isVacant ? '0.0' : rentDisplay.toFixed(1)}<span style="font-size:10px; font-weight:normal;">万/月</span>
              </div>
              <div style="font-size:10.5px; font-weight:700; color:${netMonthlyColor}; margin-top:2px;">実質 ${stats.netMonthlyProfit >= 0 ? '+' : ''}${stats.netMonthlyProfit.toFixed(1)}万</div>
            </div>
          </div>
        `;
      });
    }

    totalMaint = Math.round(totalMaint * 10) / 10;
    const totalSalaries = (GameState.company?.hiredStaff || []).reduce((acc, s) => acc + (s.salary || 0), 0);
    const officeCost = (window.DXEvents && window.DXEvents.getOfficeMonthlyCost) ? window.DXEvents.getOfficeMonthlyCost(GameState) : 0;
    const recMaint = (GameState.company?.recruitment?.status === 'active') ? RECRUIT_MAINT_COST : 0;
    const loanPay = calcMonthlyLoanPayment(debt);
    const emergPay = (typeof calcMonthlyEmergencyPayment === 'function')
      ? calcMonthlyEmergencyPayment(emergDebt)
      : { total: 0 };
    const totalLoanPay = Math.round((loanPay.total + emergPay.total) * 10) / 10;
    const netIncome = Math.round((totalRent - totalMaint - officeCost - totalSalaries - recMaint - totalLoanPay) * 10) / 10;
    latestHomeFinance = {
      funds: GameState.funds || 0,
      debt,
      emergDebt,
      totalRent,
      totalMaint,
      officeCost,
      totalSalaries,
      recMaint,
      bankLoanPay: loanPay.total || 0,
      emergLoanPay: emergPay.total || 0,
      netIncome
    };
    window._latestHomeFinance = latestHomeFinance;
    const incomeEl = document.getElementById('home-co-income');
    const incomeSubEl = document.getElementById('home-co-income-sub');
    if (incomeEl) {
      const sign = netIncome >= 0 ? '+' : '';
      incomeEl.style.color = netIncome >= 0 ? 'var(--c-emerald)' : 'var(--c-rose)';
      incomeEl.innerHTML = `${sign}${netIncome.toFixed(1)}<span class="stat-unit">万/月</span>`;
    }
    if (incomeSubEl) {
      if (totalMaint > 0 || officeCost > 0 || totalSalaries > 0 || recMaint > 0 || totalLoanPay > 0) {
        const parts = [`家賃 ${totalRent.toFixed(1)}`];
        if (totalMaint > 0) parts.push(`維持費 -${totalMaint.toFixed(1)}`);
        if (officeCost > 0) parts.push(`事務所 -${officeCost.toFixed(1)}`);
        if (totalSalaries > 0) parts.push(`人件費 -${totalSalaries.toFixed(1)}`);
        if (recMaint > 0) parts.push(`求人 -${recMaint.toFixed(1)}`);
        if (totalLoanPay > 0) parts.push(`返済 -${totalLoanPay.toFixed(1)}`);
        incomeSubEl.textContent = `(${parts.join(' / ')})`;
        incomeSubEl.style.display = '';
      } else {
        incomeSubEl.textContent = '';
        incomeSubEl.style.display = 'none';
      }
    }
    
    const btnGo = document.getElementById('btn-go-mission');
    if (btnGo) {
      if (GameState.activeBuild && GameState.activeBuild.stage) {
        const isResult = GameState.activeBuild.screen === 'result';
        btnGo.innerHTML = isResult
          ? `<i class="ph-bold ph-key" style="margin-right:8px;"></i>設計完了した物件を確認・引き渡す`
          : `<i class="ph-bold ph-pencil-simple" style="margin-right:8px;"></i>設計中の間取りを再開（残${GameState.attempts}回）`;
        btnGo.className = 'btn btn-amber';
      } else if (GameState.currentMission) {
        btnGo.innerHTML = `<i class="ph-bold ph-pencil-simple" style="margin-right:8px;"></i>受注中の設計を開始（残${GameState.attempts}回）`;
        btnGo.className = 'btn btn-amber';
      } else if (isAtCap) {
        btnGo.innerHTML = `<i class="ph-bold ph-warning-octagon" style="margin-right:8px;"></i>管理上限（${activeCount}/${maxCap}棟・要整理）`;
        btnGo.className = 'btn btn-slate';
      } else if (GameState.tutorialPhase === 'start_home') {
        btnGo.innerHTML = `<i class="ph-bold ph-sparkle" style="margin-right:8px;"></i>最初の案件へ（チュートリアル）`;
        btnGo.className = 'btn btn-amber';
      } else {
        btnGo.innerHTML = `<i class="ph-bold ph-newspaper" style="margin-right:8px;"></i>今月の案件を探す（3件）`;
        btnGo.className = 'btn btn-primary';
      }
    }
    if (window.DXCompetition && window.DXCompetition.updateHomeUI) {
      window.DXCompetition.updateHomeUI(GameState);
    }

    const tutHomeBanner = document.getElementById('tutorial-home-banner');
    const tutHomeText = document.getElementById('tutorial-home-text');
    const btnSkipTutHome = document.getElementById('btn-skip-tutorial-home');
    const btnSkipMonth = document.getElementById('btn-skip-month');
    const btnOpenUpgrade = document.getElementById('btn-open-upgrade');
    const btnOpenRecords = document.getElementById('btn-open-records');
    const btnReplayFooter = document.getElementById('btn-replay-tutorial-footer');
    const sepReplayFooter = document.getElementById('home-footer-tut-sep');
    const btnEditCoName = document.getElementById('btn-edit-co-name');
    const btnResetFooter = document.getElementById('btn-open-reset-confirm');
    const btnHomeOfficeBadge = document.getElementById('btn-home-office-badge');

    [btnGo, btnSkipMonth, btnOpenUpgrade, btnOpenRecords, btnEditCoName, btnResetFooter, btnHomeOfficeBadge].forEach(el => {
      if (el) {
        el.classList.remove('tutorial-spotlight', 'tutorial-locked');
        el.disabled = false;
      }
    });
    if (tutHomeBanner) tutHomeBanner.classList.remove('is-done');
    const hideReplayFooter = isTutorialPhaseActive();
    if (btnReplayFooter) btnReplayFooter.style.display = hideReplayFooter ? 'none' : 'inline-flex';
    if (sepReplayFooter) sepReplayFooter.style.display = hideReplayFooter ? 'none' : 'inline';

    if (isTutorialPracticeMode) {
      [btnEditCoName, btnResetFooter].forEach(el => {
        if (el) {
          el.classList.add('tutorial-locked');
          el.disabled = true;
        }
      });
    }

    if (GameState.tutorialPhase === 'start_home') {
      if (tutHomeBanner && tutHomeText) {
        tutHomeText.textContent = isTutorialPracticeMode
          ? '[練習] オフィス左下の「受付（初回案件）」をタップして固定モデルを組んでみよう'
          : '初回ガイド：オフィス左下の「受付（初回案件）」をタップして1Kを建ててみよう';
        tutHomeBanner.style.display = 'flex';
      }
      if (btnSkipTutHome) btnSkipTutHome.textContent = isTutorialPracticeMode ? '練習終了' : 'スキップ';
      if (btnGo) btnGo.classList.add('tutorial-spotlight');
      [btnSkipMonth, btnOpenUpgrade, btnOpenRecords, btnHomeOfficeBadge].forEach(el => {
        if (el) {
          el.classList.add('tutorial-locked');
          el.disabled = true;
        }
      });
    } else if (GameState.tutorialPhase === 'home_advance_month') {
      if (tutHomeBanner && tutHomeText) {
        const prefix = isTutorialPracticeMode ? '[練習] ' : '';
        tutHomeText.textContent = `${prefix}物件完成！オフィス北壁の「カレンダー（月を進める）」→「1ヶ月進める」で家賃を回収しよう`;
        tutHomeBanner.style.display = 'flex';
      }
      if (btnSkipTutHome) btnSkipTutHome.textContent = isTutorialPracticeMode ? '練習終了' : '終了';
      if (btnSkipMonth) btnSkipMonth.classList.add('tutorial-spotlight');
      [btnGo, btnOpenUpgrade, btnOpenRecords, btnHomeOfficeBadge].forEach(el => {
        if (el) {
          el.classList.add('tutorial-locked');
          el.disabled = true;
        }
      });
    } else if (window.justCompletedTutorial) {
      if (tutHomeBanner && tutHomeText) {
        tutHomeBanner.classList.add('is-done');
        tutHomeText.textContent = window.tutorialDoneMessage || 'チュートリアル完了！ここからは自由に物件を増やして会社を大きくしよう！';
        tutHomeBanner.style.display = 'flex';
      }
      if (btnSkipTutHome) btnSkipTutHome.textContent = 'OK';
    } else {
      if (tutHomeBanner) tutHomeBanner.style.display = 'none';
    }
    if (window.PixelOffice) {
      window.PixelOffice.refresh();
    }
    if (window.DXEvents && typeof window.DXEvents.renderHomeBanner === 'function') {
      window.DXEvents.renderHomeBanner(GameState);
    }
  }

  function openCompanyNameModal(isInitial = false) {
    const modal = document.getElementById('company-name-modal');
    if (!modal) return;
    const input = document.getElementById('input-co-name');
    const cancelBtn = document.getElementById('btn-co-name-cancel');
    const titleEl = document.getElementById('co-name-modal-title');
    const descEl = document.getElementById('co-name-modal-desc');

    if (input) {
      input.value = GameState.companyName || '焼飯不動産';
    }
    if (titleEl) {
      titleEl.innerHTML = isInitial
        ? `<i class="ph-bold ph-buildings"></i> 会社設立・社名の決定`
        : `<i class="ph-bold ph-pencil-simple"></i> 会社名の変更`;
    }
    if (descEl) {
      descEl.textContent = isInitial
        ? '新たに設立するあなたの不動産・建築会社の名前を決めてください（後からホーム画面左上の社名タップでいつでも変更できます）。'
        : '新しい会社名を入力してください。';
    }
    if (cancelBtn) {
      cancelBtn.style.display = isInitial ? 'none' : 'inline-flex';
    }
    modal.style.display = 'flex';
    setTimeout(() => {
      if (input) {
        input.focus();
        input.select();
      }
    }, 50);
  }

  function saveCompanyName() {
    initAudio();
    const input = document.getElementById('input-co-name');
    const raw = input ? input.value.trim() : '';
    if (input && typeof input.blur === 'function') input.blur();
    GameState.companyName = raw ? raw.slice(0, 16) : '焼飯不動産';
    GameState.hasNamedCompany = true;
    saveGame();
    updateHomeUI();
    updateCompanyUI();
    const modal = document.getElementById('company-name-modal');
    if (modal) modal.style.display = 'none';
    if (typeof syncAppViewport === 'function') {
      syncAppViewport();
      setTimeout(syncAppViewport, 120);
    }
    playSound('tap');
  }

  document.getElementById('btn-edit-co-name')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    openCompanyNameModal(false);
  });

  document.getElementById('btn-co-name-save')?.addEventListener('click', saveCompanyName);

  document.getElementById('btn-co-name-cancel')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    const modal = document.getElementById('company-name-modal');
    if (modal) modal.style.display = 'none';
  });

  document.getElementById('input-co-name')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCompanyName();
    }
  });

  // --- エンディング（表彰状）モーダル＆実績・記録帳モーダル ---
  function formatYearMonthStr(monthNum) {
    const m = Math.max(1, monthNum || 1);
    const y = Math.floor((m - 1) / 12) + 1;
    const mi = ((m - 1) % 12) + 1;
    return `${y}年目 ${mi}月`;
  }

  function triggerEndingConfetti() {
    const canvas = document.getElementById('ending-confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#f59e0b', '#fbbf24', '#10b981', '#38bdf8', '#ec4899', '#8b5cf6', '#ffffff'];
    const particles = [];
    const count = 75;

    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height * 0.4 - canvas.height * 0.4,
        w: Math.random() * 8 + 5,
        h: Math.random() * 5 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 3,
        vy: Math.random() * 3 + 2.5,
        rot: Math.random() * 360,
        vrot: (Math.random() - 0.5) * 8,
        opacity: 1
      });
    }

    let animId = null;
    const startTime = Date.now();
    const duration = 3800;

    function render() {
      const elapsed = Date.now() - startTime;
      if (elapsed > duration) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (animId) cancelAnimationFrame(animId);
        return;
      }
      const fadeProgress = elapsed > 2800 ? Math.max(0, (duration - elapsed) / 1000) : 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.globalAlpha = Math.max(0, p.opacity * fadeProgress);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });

      animId = requestAnimationFrame(render);
    }
    render();
  }

  function captureClearedSnapshot() {
    const lifetime = getLifetimeStats();
    const debt = ((GameState.company && GameState.company.debt) || 0) + ((GameState.company && GameState.company.emergencyDebt) || 0);
    const clearedCount = lifetime.cleared !== undefined ? lifetime.cleared : (lifetime.lifetimeClearedMissions || 0);
    const earnedRentVal = lifetime.earnedRent !== undefined ? lifetime.earnedRent : (lifetime.lifetimeEarnedRent || 0);
    return {
      month: GameState.clearedMonth || GameState.month || 1,
      funds: Math.round((GameState.funds || 0) * 10) / 10,
      debt: Math.round(debt * 10) / 10,
      activeProps: getActivePropertyCount(),
      clearedCount,
      earnedRent: Math.round(Number(earnedRentVal || 0) * 10) / 10,
      comboCount: getDiscoveredMasterComboCount(),
      comboTotal: COMBO_MASTER_LIST.length
    };
  }

  function getEndingDisplayStats() {
    const coName = GameState.companyName || '焼飯不動産';
    const snap = GameState.clearedSnapshot;
    if (snap) {
      return {
        companyName: coName,
        month: snap.month || GameState.clearedMonth || GameState.month || 1,
        funds: Number(snap.funds || 0),
        debt: Number(snap.debt || 0),
        activeProps: Number(snap.activeProps || 0),
        clearedCount: Number(snap.clearedCount || 0),
        earnedRent: Number(snap.earnedRent || 0),
        comboCount: Number(snap.comboCount || 0),
        comboTotal: Number(snap.comboTotal || COMBO_MASTER_LIST.length)
      };
    }
    const cur = captureClearedSnapshot();
    if (GameState.hasCleared) {
      GameState.clearedSnapshot = cur;
      saveGame();
    }
    return { companyName: coName, ...cur };
  }

  function buildEndingShareText() {
    const s = getEndingDisplayStats();
    const debtNote = s.debt > 0 ? ` (借入 -${s.debt.toFixed(1)}万)` : '';
    const diffMap = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
    const diffLabel = diffMap[GameState.difficulty] || 'Normal';
    const isTrue = Boolean(GameState.hasTrueCleared);
    const headline = isTrue
      ? `🌟👑【マドリビルダー DX】難易度Hard 真エンディング完全制覇！`
      : `🏆【マドリビルダー DX】本社自社ビル＆4大大会全4冠制覇！（難易度: ${diffLabel}）`;
    return [
      headline,
      `🏢 社名: ${s.companyName}`,
      `📅 完全制覇達成: ${formatYearMonthStr(s.month)}`,
      `💰 所持資金: ${s.funds.toFixed(1)}万円${debtNote} / 管理物件: ${s.activeProps}棟`,
      `🔨 累計施工: ${s.clearedCount}件 / 累計家賃: ${s.earnedRent.toFixed(1)}万円`,
      `📖 コンボ図鑑: ${s.comboCount}/${s.comboTotal}種`,
      `#マドリビルダー`
    ].join('\n');
  }

  function openEndingModal(isFirstClear = false) {
    initAudio();
    const modal = document.getElementById('modal-ending');
    if (!modal) return;
    const s = getEndingDisplayStats();

    const nameEl = document.getElementById('ending-company-name');
    if (nameEl) nameEl.textContent = `${s.companyName} 殿`;
    const isTrue = Boolean(GameState.hasTrueCleared);
    const eIcon = document.getElementById('ending-icon');
    const eEng = document.getElementById('ending-eng-subtitle');
    const eTitle = document.getElementById('ending-main-title');
    const eBody = document.getElementById('ending-body-copy');
    const eRec = document.getElementById('ending-record-badge');
    if (eIcon) eIcon.textContent = isTrue ? '🌟👑' : '🏆';
    if (eEng) eEng.textContent = isTrue ? 'TRUE ENDING — GRAND MASTER ARCHITECT' : 'CERTIFICATE OF EXCELLENCE';
    if (eTitle) eTitle.textContent = isTrue ? '伝説の建築王 認定証（真エンド）' : '一流不動産会社認定 表彰状';
    if (eBody) {
      eBody.textContent = isTrue
        ? '難易度 Hard にて「本社自社ビル建設・4大大会全4冠・無借金経営・年間最優秀設計賞」の4大偉業を完全制覇しました！日本一の伝説的建築会社ここに誕生です！'
        : 'おめでとうございます！小さな個人事務所から始まった不動産屋は、立派な本社自社ビルを築き上げ、見事「4大大会 全4冠」を達成して全国屈指の建築・不動産会社へと昇り詰めました！';
    }
    if (eRec) eRec.textContent = isTrue ? '🌟 Hard 真エンディング完全制覇' : '🏆 4大大会 全4冠制覇';
    const dateEl = document.getElementById('ending-date');
    if (dateEl) dateEl.textContent = formatYearMonthStr(s.month);
    const fundsEl = document.getElementById('ending-funds');
    if (fundsEl) {
      fundsEl.innerHTML = s.debt > 0
        ? `${s.funds.toFixed(1)} 万円<span style="display:block; font-size:10px; color:#fda4af; font-weight:700;">(借入 -${s.debt.toFixed(1)}万)</span>`
        : `${s.funds.toFixed(1)} 万円`;
    }
    const propsEl = document.getElementById('ending-props');
    if (propsEl) propsEl.textContent = `${s.activeProps} 棟`;
    const lifeEl = document.getElementById('ending-lifetime');
    if (lifeEl) lifeEl.textContent = `${s.clearedCount}件 / ${s.earnedRent.toFixed(1)}万`;
    const combosEl = document.getElementById('ending-combos');
    if (combosEl) combosEl.textContent = `${s.comboCount} / ${s.comboTotal} 種`;

    const contBtn = document.getElementById('btn-ending-continue');
    if (contBtn) {
      contBtn.innerHTML = isFirstClear
        ? '<i class="ph-bold ph-buildings"></i> 経営を続ける（エンドレス）'
        : '<i class="ph-bold ph-check"></i> 閉じる';
    }

    modal.style.display = 'flex';
    if (window.DXBgm && typeof window.DXBgm.enterOverlay === 'function') {
      window.DXBgm.enterOverlay('ending');
    }
    playSound('fanfare');
    triggerEndingConfetti();
  }
  window.openEndingModal = openEndingModal;

  function closeEndingModal() {
    const modal = document.getElementById('modal-ending');
    if (modal) modal.style.display = 'none';
    if (window.DXBgm && typeof window.DXBgm.exitOverlay === 'function') {
      window.DXBgm.exitOverlay('ending');
    }
  }
  window.closeEndingModal = closeEndingModal;

  function shareEndingToX() {
    initAudio();
    playSound('tap');
    const text = buildEndingShareText();
    const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
    const win = window.open(intentUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      copyEndingStats();
    }
  }

  function copyEndingStats() {
    initAudio();
    const text = buildEndingShareText();
    const btn = document.getElementById('btn-ending-copy');
    const showCopiedFeedback = () => {
      playSound('clear');
      if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = `<i class="ph-bold ph-check"></i> コピーしました！`;
        setTimeout(() => { btn.innerHTML = orig; }, 2000);
      }
    };

    const openCopyFallback = () => {
      if (window.DXSave && typeof window.DXSave.openCopyTextModal === 'function') {
        window.DXSave.openCopyTextModal({ title: '共有テキストをコピー', text });
      }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(showCopiedFeedback).catch(openCopyFallback);
    } else {
      openCopyFallback();
    }
  }

  let activeRecordsTab = 'combos'; // 'combos' | 'furniture'
  let activeFurnCategory = 'すべて';
  let selectedFurnId = null;
  let selectedFurnViewIdx = 0;
  let isFurnHintRevealed = false;

  function drawFurniturePreviewCanvas(canvas, item, viewIdx, unlocked) {
    if (!canvas || !window.PixelAssets) return;
    if (window.PixelAssets.initAllAssets) window.PixelAssets.initAllAssets();
    const ctx = canvas.getContext('2d');
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;

    const floorId = (item && item.floorId) || 'floor_room';
    const tileSz = cw >= 120 ? 48 : 28;
    for (let y = 0; y < ch; y += tileSz) {
      for (let x = 0; x < cw; x += tileSz) {
        window.PixelAssets.drawSprite(ctx, floorId, x, y, tileSz, tileSz);
      }
    }

    if (item && item.isWall) {
      const wallH = Math.round(ch * 0.44);
      let wallBg = '#f3efe6';
      let shade = '#e8e2d5';
      let trim = '#b4845a';
      if (floorId === 'floor_washitsu') { wallBg = '#e3d5b8'; shade = '#d6c5a3'; trim = '#855832'; }
      else if (floorId === 'floor_bath') { wallBg = '#e0f4fe'; shade = '#bae6fd'; trim = '#7dd3fc'; }
      else if (floorId === 'floor_studio') { wallBg = '#1e293b'; shade = '#0f172a'; trim = '#38bdf8'; }
      else if (floorId === 'floor_sunroom') { wallBg = '#fefce8'; shade = '#fef08a'; trim = '#38bdf8'; }
      else if (floorId === 'floor_garage') { wallBg = '#cbd5e1'; shade = '#94a3b8'; trim = '#475569'; }
      else if (floorId === 'floor_laundry') { wallBg = '#ecfeff'; shade = '#cffafe'; trim = '#2dd4bf'; }
      ctx.fillStyle = wallBg;
      ctx.fillRect(0, 0, cw, wallH);
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, cw, Math.max(2, Math.round(cw * 0.03)));
      if (floorId === 'floor_bath') {
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(0, Math.round(wallH * 0.5), cw, 1);
      }
      ctx.fillStyle = trim;
      ctx.fillRect(0, wallH - 3, cw, 3);
    }

    if (!unlocked || !item) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(0, 0, cw, ch);
      ctx.font = `bold ${Math.round(cw * 0.32)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('🔒', cw / 2, ch / 2 - (cw >= 120 ? 10 : 0));
      if (cw >= 120) {
        ctx.font = 'bold 12px sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('未発見のインテリア', cw / 2, ch / 2 + 24);
      }
      return;
    }

    const views = Array.isArray(item.views) && item.views.length > 0
      ? item.views
      : [{ label: '正面', spriteId: item.id }];
    const safeIdx = ((viewIdx % views.length) + views.length) % views.length;
    const sprId = views[safeIdx].spriteId;
    const spr = window.PixelAssets.getSprite(sprId);
    if (!spr) return;

    const pad = cw >= 120 ? 14 : 6;
    const maxW = cw - pad * 2;
    const maxH = ch - pad * 2;
    let dw, dh;
    if (cw >= 120 && spr.width <= 72 && spr.height <= 72 && spr.width * 2 <= maxW && spr.height * 2 <= maxH) {
      dw = spr.width * 2;
      dh = spr.height * 2;
    } else {
      const sc = Math.min(maxW / spr.width, maxH / spr.height);
      dw = Math.max(8, Math.round(spr.width * sc));
      dh = Math.max(8, Math.round(spr.height * sc));
    }
    const dx = Math.round((cw - dw) / 2);
    const dy = item.isWall
      ? Math.max(4, Math.round((Math.round(ch * 0.44) - dh) / 2))
      : Math.round((ch - dh) / 2);
    window.PixelAssets.drawSprite(ctx, sprId, dx, dy, dw, dh);
  }

  function getFilteredCatalogItems() {
    const cat = window.FurnitureCatalog || null;
    if (!cat || !Array.isArray(cat.ITEMS)) return [];
    if (activeFurnCategory === 'すべて') return cat.ITEMS;
    return cat.ITEMS.filter(it => it.category === activeFurnCategory);
  }

  function renderFurnitureCategoryBar() {
    const bar = document.getElementById('records-furn-cats');
    if (!bar) return;
    if (activeRecordsTab !== 'furniture' || selectedFurnId) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    const cat = window.FurnitureCatalog || null;
    const cats = ['すべて', ...((cat && cat.CATEGORIES) || [])];
    const discoveredSet = new Set((GameState.discovered && GameState.discovered.furniture) || []);
    bar.innerHTML = cats.map(c => {
      const list = (c === 'すべて') ? ((cat && cat.ITEMS) || []) : ((cat && cat.ITEMS) || []).filter(i => i.category === c);
      const got = list.filter(i => discoveredSet.has(i.id)).length;
      const isAct = (c === activeFurnCategory);
      return `<button type="button" class="furn-cat-pill${isAct ? ' active' : ''}" data-furn-cat="${c}">${c} (${got}/${list.length})</button>`;
    }).join('');
  }

  function openFurnitureDetail(furnId) {
    const cat = window.FurnitureCatalog || null;
    const item = cat ? cat.getById(furnId) : null;
    if (!item) return;
    selectedFurnId = item.id;
    selectedFurnViewIdx = 0;
    isFurnHintRevealed = false;
    renderRecordsModal();
  }

  function closeFurnitureDetail() {
    selectedFurnId = null;
    selectedFurnViewIdx = 0;
    isFurnHintRevealed = false;
    renderRecordsModal();
  }

  function rotateFurnitureDetail(delta) {
    const cat = window.FurnitureCatalog || null;
    const item = (selectedFurnId && cat) ? cat.getById(selectedFurnId) : null;
    if (!item) return;
    const len = (item.views && item.views.length) || 1;
    if (len <= 1) return;
    selectedFurnViewIdx = (selectedFurnViewIdx + delta + len) % len;
    renderFurnitureDetailView(item);
  }

  function stepFurnitureDetail(delta) {
    const list = getFilteredCatalogItems();
    if (!list.length || !selectedFurnId) return;
    const curIdx = list.findIndex(x => x.id === selectedFurnId);
    if (curIdx < 0) return;
    const nextIdx = (curIdx + delta + list.length) % list.length;
    selectedFurnId = list[nextIdx].id;
    selectedFurnViewIdx = 0;
    isFurnHintRevealed = false;
    renderRecordsModal();
  }

  function renderFurnitureDetailView(item) {
    const cat = window.FurnitureCatalog || null;
    const discoveredSet = new Set((GameState.discovered && GameState.discovered.furniture) || []);
    const unlocked = discoveredSet.has(item.id);
    const catalogIdx = (cat && cat.ITEMS) ? cat.ITEMS.findIndex(x => x.id === item.id) : 0;
    const noStr = `No.${String(catalogIdx + 1).padStart(2, '0')}`;

    const titleEl = document.getElementById('furn-detail-title');
    if (titleEl) titleEl.textContent = unlocked ? `${noStr} ${item.name}` : `${noStr} 🔒 ？？？`;

    const badgesEl = document.getElementById('furn-detail-badges');
    if (badgesEl) {
      const rMeta = (cat && cat.RARITY_META && cat.RARITY_META[item.rarity]) || { label: '定番', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)', border: 'rgba(148,163,184,0.38)' };
      badgesEl.innerHTML = `
        <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:rgba(56,189,248,0.16);color:#7dd3fc;border:1px solid rgba(56,189,248,0.4);">${item.category}</span>
        <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:${rMeta.bg};color:${rMeta.color};border:1px solid ${rMeta.border};">${rMeta.label}</span>
      `;
    }

    const detailCanvas = document.getElementById('furn-detail-canvas');
    drawFurniturePreviewCanvas(detailCanvas, item, selectedFurnViewIdx, unlocked);

    const views = Array.isArray(item.views) && item.views.length > 0 ? item.views : [{ label: '正面', spriteId: item.id }];
    const canRotate = unlocked && views.length > 1;
    const rotLeftBtn = document.getElementById('btn-furn-rot-left');
    const rotRightBtn = document.getElementById('btn-furn-rot-right');
    const dirLabel = document.getElementById('furn-detail-dir-label');
    if (rotLeftBtn) rotLeftBtn.disabled = !canRotate;
    if (rotRightBtn) rotRightBtn.disabled = !canRotate;
    if (dirLabel) {
      if (!unlocked) dirLabel.textContent = '未発見';
      else if (views.length <= 1) dirLabel.textContent = `${views[0].label} (固定)`;
      else dirLabel.textContent = `${views[selectedFurnViewIdx].label} (${selectedFurnViewIdx + 1}/${views.length})`;
    }

    const flavorEl = document.getElementById('furn-detail-flavor');
    if (flavorEl) {
      if (unlocked) {
        const sigHtml = item.reviewer ? `<div class="furn-review-sig">― ${item.reviewer}</div>` : '';
        flavorEl.className = 'furn-detail-box furn-detail-box--review';
        flavorEl.innerHTML = `<div class="furn-review-label">💬 ひとこと口コミ</div><div class="furn-review-quote">「${item.flavor}」</div>${sigHtml}`;
      } else {
        flavorEl.className = 'furn-detail-box';
        flavorEl.innerHTML = `<strong>🔒 未発見:</strong> この家具が設置された間取りを設計し、「物件を引き渡す」と図鑑へ登録されます。`;
      }
    }

    const hintEl = document.getElementById('furn-detail-hint');
    if (hintEl) {
      if (!unlocked) {
        hintEl.className = 'furn-detail-box furn-detail-box--hint';
        hintEl.innerHTML = `<div class="furn-hint-label">💡 出現メモ</div><div class="furn-hint-body">${item.hint}</div>`;
      } else if (!isFurnHintRevealed) {
        hintEl.className = 'furn-detail-box furn-detail-box--hint is-collapsed';
        hintEl.innerHTML = `<button id="btn-toggle-furn-hint" type="button" class="furn-hint-toggle-btn" aria-expanded="false"><span>💡 出現ヒントを見る</span><span class="furn-hint-caret">▼</span></button>`;
      } else {
        hintEl.className = 'furn-detail-box furn-detail-box--hint is-expanded';
        hintEl.innerHTML = `<button id="btn-toggle-furn-hint" type="button" class="furn-hint-toggle-btn" aria-expanded="true"><span>💡 出現ヒントを隠す</span><span class="furn-hint-caret">▲</span></button><div class="furn-hint-body furn-hint-body--drawer">${item.hint}</div>`;
      }
    }

    const filtered = getFilteredCatalogItems();
    const prevBtn = document.getElementById('btn-furn-prev');
    const nextBtn = document.getElementById('btn-furn-next');
    if (prevBtn) prevBtn.disabled = filtered.length <= 1;
    if (nextBtn) nextBtn.disabled = filtered.length <= 1;
  }

  function switchRecordsTab(tabKey) {
    activeRecordsTab = (tabKey === 'furniture') ? 'furniture' : 'combos';
    selectedFurnId = null;
    selectedFurnViewIdx = 0;
    isFurnHintRevealed = false;
    renderRecordsModal();
  }

  function renderRecordsModal() {
    const listContainer = document.getElementById('records-list-container');
    const detailPanel = document.getElementById('furniture-detail-panel');
    const progText = document.getElementById('records-progress-text');
    const progBar = document.getElementById('records-progress-bar');
    const tabComboBtn = document.getElementById('tab-records-combos');
    const tabFurnBtn = document.getElementById('tab-records-furniture');
    const tabComboCnt = document.getElementById('tab-combos-count');
    const tabFurnCnt = document.getElementById('tab-furniture-count');
    if (!listContainer) return;

    const comboFoundList = (GameState.discovered && Array.isArray(GameState.discovered.combos))
      ? GameState.discovered.combos
      : [];
    const comboTotal = COMBO_MASTER_LIST.length;
    const comboCount = getDiscoveredMasterComboCount();

    const cat = window.FurnitureCatalog || null;
    const furnItems = (cat && Array.isArray(cat.ITEMS)) ? cat.ITEMS : [];
    const furnTotal = furnItems.length;
    const furnCount = getDiscoveredFurnitureCount();

    if (tabComboCnt) tabComboCnt.textContent = `${comboCount}/${comboTotal}`;
    if (tabFurnCnt) tabFurnCnt.textContent = `${furnCount}/${furnTotal}`;
    if (tabComboBtn) tabComboBtn.classList.toggle('active', activeRecordsTab === 'combos');
    if (tabFurnBtn) tabFurnBtn.classList.toggle('active', activeRecordsTab === 'furniture');

    const total = activeRecordsTab === 'furniture' ? furnTotal : comboTotal;
    const count = activeRecordsTab === 'furniture' ? furnCount : comboCount;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const labelPrefix = activeRecordsTab === 'furniture' ? '家具収集率' : 'コンボ収集率';
    if (progText) progText.textContent = `${labelPrefix}: ${count} / ${total} (${pct}%)`;
    if (progBar) progBar.style.width = `${pct}%`;

    renderFurnitureCategoryBar();

    if (activeRecordsTab === 'furniture') {
      const selectedItem = (selectedFurnId && cat) ? cat.getById(selectedFurnId) : null;
      if (selectedItem && detailPanel) {
        listContainer.classList.remove('is-furn-grid');
        listContainer.style.display = 'none';
        detailPanel.style.display = 'flex';
        renderFurnitureDetailView(selectedItem);
        return;
      }
      if (detailPanel) detailPanel.style.display = 'none';
      listContainer.style.display = '';
      listContainer.classList.add('is-furn-grid');

      const discoveredSet = new Set((GameState.discovered && GameState.discovered.furniture) || []);
      const filtered = getFilteredCatalogItems();
      let html = '';
      filtered.forEach(item => {
        const globalIdx = furnItems.findIndex(x => x.id === item.id);
        const noStr = `No.${String(globalIdx + 1).padStart(2, '0')}`;
        const unlocked = discoveredSet.has(item.id);
        const rotCount = (item.views && item.views.length) || 1;
        const rotBadge = (unlocked && rotCount > 1)
          ? `<span class="furn-card-rot-tag">↻ ${rotCount}向き</span>`
          : '';
        html += `
          <button type="button" class="furn-grid-card${unlocked ? '' : ' is-locked'}" data-furn-id="${item.id}">
            <span class="furn-card-no">${noStr}</span>
            <canvas class="furn-card-canvas" width="56" height="56" data-furn-id="${item.id}"></canvas>
            <span class="furn-card-name">${unlocked ? item.name : '🔒 ？？？'}</span>
            ${rotBadge}
          </button>
        `;
      });
      listContainer.innerHTML = html;

      listContainer.querySelectorAll('canvas[data-furn-id]').forEach(cv => {
        const fid = cv.getAttribute('data-furn-id');
        const it = cat ? cat.getById(fid) : null;
        if (it) drawFurniturePreviewCanvas(cv, it, 0, discoveredSet.has(it.id));
      });
      return;
    }

    if (detailPanel) detailPanel.style.display = 'none';
    listContainer.style.display = 'flex';
    listContainer.classList.remove('is-furn-grid');

    let html = '';
    COMBO_MASTER_LIST.forEach((item, index) => {
      const isFound = comboFoundList.includes(item.name) || comboFoundList.includes(item.id);
      const isGood = item.category === '王道';
      const isNG = item.category === 'NG';
      const isLoc = item.category === '立地';
      const badgeColor = isGood
        ? 'background:rgba(16,185,129,0.2); color:#34d399; border:1px solid rgba(16,185,129,0.4);'
        : (isNG
          ? 'background:rgba(239,68,68,0.2); color:#f87171; border:1px solid rgba(239,68,68,0.4);'
          : (isLoc
            ? 'background:rgba(56,189,248,0.2); color:#38bdf8; border:1px solid rgba(56,189,248,0.4);'
            : 'background:rgba(168,85,247,0.2); color:#c084fc; border:1px solid rgba(168,85,247,0.4);'));
      const cardBorder = isGood ? 'rgba(16,185,129,0.35)' : (isNG ? 'rgba(239,68,68,0.35)' : (isLoc ? 'rgba(56,189,248,0.35)' : 'rgba(168,85,247,0.35)'));
      const iconColor = isGood ? '#34d399' : (isNG ? '#f87171' : (isLoc ? '#38bdf8' : '#c084fc'));
      const bonusLabel = `${item.category} (${item.bonus})`;

      if (isFound) {
        html += `
          <div style="background:var(--c-surface2); border:1px solid ${cardBorder}; border-radius:8px; padding:10px 12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
              <div style="font-size:13px; font-weight:bold; color:var(--c-text); display:flex; align-items:center; gap:6px;">
                <span style="font-size:11px; color:var(--c-text2); font-family:monospace;">No.${String(index + 1).padStart(2, '0')}</span>
                <span><i class="ph-bold ${item.icon}" style="color:${iconColor};"></i> ${item.name}</span>
              </div>
              <span style="font-size:10px; font-weight:bold; padding:2px 7px; border-radius:999px; white-space:nowrap; ${badgeColor}">${bonusLabel}</span>
            </div>
            <div style="font-size:11.5px; color:var(--c-text2); line-height:1.45;">
              ${item.desc}
            </div>
          </div>
        `;
      } else {
        html += `
          <div style="background:rgba(15,23,42,0.55); border:1px dashed rgba(148,163,184,0.25); border-radius:8px; padding:10px 12px; opacity:0.85;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
              <div style="font-size:13px; font-weight:bold; color:#94a3b8; display:flex; align-items:center; gap:6px;">
                <span style="font-size:11px; color:#64748b; font-family:monospace;">No.${String(index + 1).padStart(2, '0')}</span>
                <span>🔒 ？？？</span>
              </div>
              <span style="font-size:10px; font-weight:bold; padding:2px 7px; border-radius:999px; white-space:nowrap; background:rgba(100,116,139,0.2); color:#94a3b8; border:1px solid rgba(100,116,139,0.35);">
                ${item.category}
              </span>
            </div>
            <div style="font-size:11px; color:#64748b; line-height:1.45;">
              💡 ヒント: ${item.hint}
            </div>
          </div>
        `;
      }
    });

    listContainer.innerHTML = html;
  }

  function openRecordsModal(initialTab = null) {
    initAudio();
    playSound('tap');
    backfillDiscoveredFurnitureFromProperties();
    if (initialTab === 'combos' || initialTab === 'furniture') activeRecordsTab = initialTab;
    selectedFurnId = null;
    selectedFurnViewIdx = 0;
    isFurnHintRevealed = false;
    renderRecordsModal();
    const modal = document.getElementById('modal-records');
    if (modal) modal.style.display = 'flex';
  }

  function closeRecordsModal() {
    initAudio();
    playSound('tap');
    const modal = document.getElementById('modal-records');
    if (modal) modal.style.display = 'none';
  }

  document.getElementById('btn-open-records')?.addEventListener('click', () => openRecordsModal());
  document.getElementById('btn-close-records')?.addEventListener('click', closeRecordsModal);
  document.getElementById('btn-close-records-bottom')?.addEventListener('click', closeRecordsModal);
  document.getElementById('modal-records')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'modal-records') closeRecordsModal();
  });
  document.getElementById('tab-records-combos')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); switchRecordsTab('combos');
  });
  document.getElementById('tab-records-furniture')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); switchRecordsTab('furniture');
  });
  document.getElementById('records-furn-cats')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-furn-cat]');
    if (!btn) return;
    initAudio(); playSound('tap');
    activeFurnCategory = btn.getAttribute('data-furn-cat') || 'すべて';
    renderRecordsModal();
  });
  document.getElementById('records-list-container')?.addEventListener('click', (e) => {
    const card = e.target.closest('.furn-grid-card[data-furn-id]');
    if (!card) return;
    initAudio(); playSound('tap');
    openFurnitureDetail(card.getAttribute('data-furn-id'));
  });
  document.getElementById('btn-furn-detail-back')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); closeFurnitureDetail();
  });
  document.getElementById('btn-furn-rot-left')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); rotateFurnitureDetail(-1);
  });
  document.getElementById('btn-furn-rot-right')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); rotateFurnitureDetail(1);
  });
  document.getElementById('btn-furn-prev')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); stepFurnitureDetail(-1);
  });
  document.getElementById('btn-furn-next')?.addEventListener('click', () => {
    initAudio(); playSound('tap'); stepFurnitureDetail(1);
  });
  document.getElementById('furn-detail-hint')?.addEventListener('click', (e) => {
    const btn = e.target.closest('#btn-toggle-furn-hint');
    if (!btn || !selectedFurnId) return;
    const cat = window.FurnitureCatalog || null;
    const item = cat ? cat.getById(selectedFurnId) : null;
    if (!item) return;
    initAudio();
    playSound('tap');
    isFurnHintRevealed = !isFurnHintRevealed;
    renderFurnitureDetailView(item);
  });

  function switchHelpTab(tabKey, playTapSound = true) {
    if (playTapSound) {
      initAudio();
      playSound('tap');
    }
    const keys = ['basic', 'lot', 'deck', 'biz', 'company'];
    const target = keys.includes(tabKey) ? tabKey : 'basic';
    keys.forEach(k => {
      const btn = document.getElementById(`tab-help-${k}`);
      const pane = document.getElementById(`help-view-${k}`);
      if (btn) btn.classList.toggle('active', k === target);
      if (pane) pane.style.display = (k === target) ? 'flex' : 'none';
    });
    const scrollEl = document.getElementById('help-scroll-content');
    if (scrollEl) scrollEl.scrollTop = 0;
  }

  function openHelpModal(initialTab = 'basic', targetCardId = null) {
    initAudio();
    playSound('tap');
    const inFree = Boolean(window._inFreeMode);
    const tutActive = isTutorialPhaseActive();
    const replayHelpBtn = document.getElementById('btn-replay-tutorial-help');
    if (replayHelpBtn) {
      replayHelpBtn.style.display = (tutActive || inFree) ? 'none' : 'flex';
    }
    const replayFooterBtn = document.getElementById('btn-replay-tutorial-footer');
    if (replayFooterBtn) {
      replayFooterBtn.style.display = (tutActive || inFree) ? 'none' : 'inline-flex';
    }
    const resetConfirmBtn = document.getElementById('btn-open-reset-confirm');
    if (resetConfirmBtn) {
      resetConfirmBtn.style.display = inFree ? 'none' : 'inline-flex';
    }
    const saveTransferBtn = document.getElementById('btn-open-save-transfer');
    if (saveTransferBtn) {
      saveTransferBtn.style.display = inFree ? 'none' : 'inline-flex';
    }
    switchHelpTab(initialTab, false);
    const modal = document.getElementById('modal-help');
    if (modal) modal.style.display = 'flex';
    const scrollEl = document.getElementById('help-scroll-content');
    if (scrollEl) {
      if (targetCardId) {
        const cardEl = document.getElementById(targetCardId);
        if (cardEl) {
          requestAnimationFrame(() => {
            scrollEl.scrollTop = Math.max(0, cardEl.offsetTop - scrollEl.offsetTop - 4);
          });
        }
      } else {
        scrollEl.scrollTop = 0;
      }
    }
  }

  function closeHelpModal() {
    initAudio();
    playSound('tap');
    const modal = document.getElementById('modal-help');
    if (modal) modal.style.display = 'none';
  }

  document.getElementById('btn-help-home')?.addEventListener('click', () => openHelpModal('basic'));
  document.getElementById('btn-help-mission-select')?.addEventListener('click', () => openHelpModal('basic'));
  document.getElementById('btn-help-mission-detail')?.addEventListener('click', () => openHelpModal('basic'));
  document.getElementById('btn-open-help-card')?.addEventListener('click', () => openHelpModal('basic'));
  document.getElementById('btn-help-game')?.addEventListener('click', () => openHelpModal('basic'));
  document.getElementById('btn-help-upgrade')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    openHelpModal(btn?.dataset?.helpTab || 'company', btn?.dataset?.helpCard || null);
  });
  document.getElementById('btn-help-prop-detail')?.addEventListener('click', () => openHelpModal('biz', 'wiki-card-sell'));
  document.getElementById('btn-help-records')?.addEventListener('click', () => openHelpModal('biz', 'wiki-card-combo'));
  document.getElementById('btn-help-deck-peek')?.addEventListener('click', () => openHelpModal('deck', 'wiki-card-reroll'));
  document.getElementById('btn-help-mission-req')?.addEventListener('click', () => openHelpModal('basic', 'wiki-card-merge'));
  document.getElementById('btn-help-mission-lot')?.addEventListener('click', () => openHelpModal('lot', 'wiki-card-site'));
  document.getElementById('btn-help-mission-modal')?.addEventListener('click', () => openHelpModal('lot', 'wiki-card-window'));
  document.getElementById('btn-help-result')?.addEventListener('click', () => openHelpModal('biz', 'wiki-card-cost'));
  document.querySelectorAll('.help-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchHelpTab(btn.dataset.helpTab, true));
  });
  document.getElementById('btn-close-help')?.addEventListener('click', closeHelpModal);
  document.getElementById('btn-close-help-bottom')?.addEventListener('click', closeHelpModal);
  document.getElementById('modal-help')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'modal-help') closeHelpModal();
  });

  document.getElementById('btn-ending-continue')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    closeEndingModal();
  });
  document.getElementById('btn-ending-x-share')?.addEventListener('click', shareEndingToX);
  document.getElementById('btn-ending-copy')?.addEventListener('click', copyEndingStats);
  document.getElementById('modal-ending')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'modal-ending') closeEndingModal();
  });
  document.getElementById('btn-close-ending-top')?.addEventListener('click', () => {
    initAudio();
    playSound('tap');
    closeEndingModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const em = document.getElementById('modal-ending');
      if (em && em.style.display !== 'none') closeEndingModal();
    }
  });

  let tutorialIntroMode = 'first';

  function openTutorialIntroModal(mode = 'first') {
    tutorialIntroMode = mode === 'practice' ? 'practice' : 'first';
    const modal = document.getElementById('tutorial-intro-modal');
    const titleEl = document.getElementById('tut-intro-title');
    const noteEl = document.getElementById('tut-intro-note');
    const skipBtn = document.getElementById('btn-tut-intro-skip');
    const startBtn = document.getElementById('btn-tut-intro-start');
    if (!modal) return;

    if (tutorialIntroMode === 'practice') {
      if (titleEl) titleEl.textContent = '基本の遊び方（練習チュートリアル）';
      if (noteEl) noteEl.textContent = '※練習モードのため、本編の所持金・所有物件・経過月は変わらず安全にやり直せます。';
      if (skipBtn) skipBtn.textContent = '閉じる';
      if (startBtn) startBtn.innerHTML = '<i class="ph-bold ph-play-circle"></i> 練習を始める';
    } else {
      if (titleEl) titleEl.textContent = '基本の遊び方';
      if (noteEl) noteEl.textContent = 'まずは固定の1Kを1棟組んで、建築費や家賃の目安・基本操作を体験しよう！';
      if (skipBtn) skipBtn.textContent = 'スキップ';
      if (startBtn) startBtn.innerHTML = '<i class="ph-bold ph-play-circle"></i> 始める';
    }
    modal.style.display = 'flex';
  }

  function closeTutorialIntroModal() {
    const modal = document.getElementById('tutorial-intro-modal');
    if (modal) modal.style.display = 'none';
  }

  function startTutorialPracticeSession() {
    if (isTutorialPhaseActive()) return;
    tutorialPracticeSnapshot = JSON.stringify(GameState);
    isTutorialPracticeMode = true;

    GameState.tutorialPhase = 'start_home';
    GameState.funds = 100.0;
    GameState.lastFunds = 100.0;
    GameState.month = 1;
    GameState.level = 0;
    GameState.attempts = 2;
    GameState.properties = [];
    GameState.activeBuild = null;
    GameState.currentMission = createTutorialStage();
    GameState.company = {
      salesLevel: 1,
      brandLevel: 1,
      officeLevel: 0,
      deskCount: 0,
      capacityLevel: 0,
      debt: 0,
      emergencyDebt: 0,
      features: { freeFlip: 0, extraRerolls: 0, extraAttempts: 0, handSize: 0 },
      hiredStaff: [],
      recruitment: { status: 'none', candidates: [] },
      unlockedPieces: [...STARTER_UNLOCKED_IDS],
      deck: { slotOverrides: {}, customSlots: [null, null, null, null] }
    };
    GameState.stats = {
      lifetimeClearedMissions: 0,
      lifetimeEarnedRent: 0,
      lifetimeGoodCombos: 0,
      lifetimeBadCombos: 0
    };

    STAGE = GameState.currentMission;
    attachRequestFunctions(STAGE);
    currentLevelIdx = 0;
    tutorialBuildStep = 0;
    window.justCompletedTutorial = false;
    window.tutorialDoneMessage = '';
    setupMissionScreen();
    showScreen('mission');
  }

  function exitTutorialPracticeMode(doneMessage = '') {
    if (!isTutorialPracticeMode) return;
    const snapJson = tutorialPracticeSnapshot;
    isTutorialPracticeMode = false;
    tutorialPracticeSnapshot = null;

    if (snapJson) {
      try {
        const snap = JSON.parse(snapJson);
        for (const k of Object.keys(GameState)) {
          if (!(k in snap)) delete GameState[k];
        }
        Object.assign(GameState, snap);
      } catch(e) {
        loadGame();
      }
    } else {
      loadGame();
    }

    ensureDeckState();
    ensureGameState();
    STAGE = GameState.currentMission || null;
    if (STAGE) attachRequestFunctions(STAGE);
    if (Array.isArray(GameState.availableMissions)) {
      GameState.availableMissions.forEach(m => attachRequestFunctions(m));
    }
    currentLevelIdx = GameState.level || 0;
    tutorialBuildStep = 0;
    previewMode = false;
    hoverCell = null;
    selectedWallTarget = null;
    selectedDemolishTarget = null;
    demolishMode = false;
    if (typeof syncDemolishModeButton === 'function') syncDemolishModeButton();
    showConfirmUI(false);

    if (doneMessage) {
      window.tutorialDoneMessage = doneMessage;
      window.justCompletedTutorial = true;
    } else {
      window.tutorialDoneMessage = '';
      window.justCompletedTutorial = false;
    }

    if (typeof syncTutorialPuzzleUI === 'function') syncTutorialPuzzleUI();
    updateCompanyUI();
    updateHomeUI();
    showScreen('home');
  }

  function requestTutorialReplay() {
    if (window._inFreeMode) return;
    initAudio();
    if (isTutorialPhaseActive()) return;
    const startPractice = (saveCurrent) => {
      if (saveCurrent) {
        saveActiveBuild(screens.result.classList.contains('active') ? 'result' : 'game');
      }
      const helpModal = document.getElementById('modal-help');
      if (helpModal) helpModal.style.display = 'none';
      playSound('tap');
      openTutorialIntroModal('practice');
    };
    if (STAGE && !STAGE.isTutorial && (screens.game?.classList.contains('active') || screens.result?.classList.contains('active'))) {
      const msg = '現在の設計はいったんホームへ保存して、練習用チュートリアルを開きますか？（今の設計データは消えません）';
      if (window.DXSave && typeof window.DXSave.openConfirmModal === 'function') {
        window.DXSave.openConfirmModal({
          title: '練習チュートリアルを開く',
          message: msg,
          okText: '開く',
          onConfirm: () => startPractice(true)
        });
      } else if (confirm(msg)) {
        startPractice(true);
      }
      return;
    }
    startPractice(false);
  }

  document.getElementById('btn-replay-tutorial-footer')?.addEventListener('click', requestTutorialReplay);
  document.getElementById('btn-replay-tutorial-help')?.addEventListener('click', requestTutorialReplay);

  document.getElementById('btn-tut-intro-start')?.addEventListener('click', () => {
    initAudio();
    closeTutorialIntroModal();
    playSound('tap');
    if (tutorialIntroMode === 'practice') {
      startTutorialPracticeSession();
      return;
    }
    if (!ensureCanStartBuild()) return;
    GameState.currentMission = createTutorialStage();
    STAGE = GameState.currentMission;
    attachRequestFunctions(STAGE);
    GameState.attempts = getMaxAttempts();
    saveGame();
    setupMissionScreen();
    showScreen('mission');
  });

  document.getElementById('btn-tut-intro-skip')?.addEventListener('click', () => {
    initAudio();
    closeTutorialIntroModal();
    playSound('tap');
    if (tutorialIntroMode === 'first') {
      skipTutorial('intro');
    }
  });

  document.getElementById('tutorial-intro-modal')?.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'tutorial-intro-modal') {
      initAudio();
      closeTutorialIntroModal();
    }
  });

  function skipTutorial(source = 'home') {
    initAudio();
    if (source === 'home' && window.justCompletedTutorial) {
      window.justCompletedTutorial = false;
      window.tutorialDoneMessage = '';
      playSound('tap');
      updateHomeUI();
      return;
    }
    if (isTutorialPracticeMode) {
      const exitPractice = () => {
        playSound('tap');
        exitTutorialPracticeMode('');
      };
      if ((source === 'game' || source === 'result') && isTutorialPuzzleActive()) {
        const msg = '練習チュートリアルを終了して本編へ戻りますか？';
        if (window.DXSave && typeof window.DXSave.openConfirmModal === 'function') {
          window.DXSave.openConfirmModal({
            title: '練習チュートリアルを終了',
            message: msg,
            okText: '本編へ戻る',
            onConfirm: exitPractice
          });
        } else if (confirm(msg)) {
          exitPractice();
        }
        return;
      }
      exitPractice();
      return;
    }
    const finishSkip = () => {
      if ((source === 'game' || source === 'result') && isTutorialPuzzleActive()) {
        if (GameState.lastFunds !== undefined) GameState.funds = GameState.lastFunds;
        clearActiveBuild();
        GameState.currentMission = null;
        STAGE = null;
        tutorialBuildStep = 0;
        previewMode = false;
        hoverCell = null;
        selectedWallTarget = null;
        selectedDemolishTarget = null;
        demolishMode = false;
        if (typeof syncDemolishModeButton === 'function') syncDemolishModeButton();
        showConfirmUI(false);
      } else if (source === 'mission') {
        if (GameState.currentMission && GameState.currentMission.isTutorial) {
          GameState.currentMission = null;
          STAGE = null;
        }
        tutorialBuildStep = 0;
      } else {
        if (GameState.currentMission && GameState.currentMission.isTutorial) {
          GameState.currentMission = null;
          STAGE = null;
        }
        if (GameState.activeBuild && GameState.activeBuild.stage && GameState.activeBuild.stage.isTutorial) {
          clearActiveBuild();
        }
      }

      GameState.tutorialPhase = 'done';
      window.justCompletedTutorial = false;
      window.tutorialDoneMessage = '';
      if (!GameState.availableMissions || GameState.availableMissions.length === 0) {
        GameState.availableMissions = generateMissionPool(GameState.level);
      }
      if (typeof syncTutorialPuzzleUI === 'function') syncTutorialPuzzleUI();
      saveGame();
      playSound('tap');
      updateHomeUI();
      showScreen('home');
    };
    if ((source === 'game' || source === 'result') && isTutorialPuzzleActive()) {
      const msg = 'チュートリアルをスキップしてホームへ戻りますか？\n（使用した資金は開始前に戻ります）';
      if (window.DXSave && typeof window.DXSave.openConfirmModal === 'function') {
        window.DXSave.openConfirmModal({
          title: 'チュートリアルをスキップ',
          message: msg,
          okText: 'スキップする',
          onConfirm: finishSkip
        });
      } else if (confirm(msg)) {
        finishSkip();
      }
      return;
    }
    finishSkip();
  }

  document.getElementById('btn-skip-tutorial-home')?.addEventListener('click', () => skipTutorial('home'));
  document.getElementById('btn-skip-tutorial-mission')?.addEventListener('click', () => skipTutorial('mission'));
  document.getElementById('btn-skip-tutorial-game')?.addEventListener('click', (e) => {
    e.stopPropagation();
    skipTutorial('game');
  });
  document.getElementById('btn-skip-tutorial-result')?.addEventListener('click', () => skipTutorial('result'));

  loadGame();
  if(!GameState.properties) GameState.properties = [];
  backfillDiscoveredFurnitureFromProperties();
  updateHomeUI();

  function hasPlayableSaveData() {
    if (window.DXSave && typeof window.DXSave.hasAnyPlayableSave === 'function') {
      return window.DXSave.hasAnyPlayableSave();
    }
    if (!GameState) return false;
    return Boolean(
      GameState.hasNamedCompany ||
      (GameState.month || 1) > 1 ||
      (Array.isArray(GameState.properties) && GameState.properties.length > 0) ||
      (GameState.tutorialPhase && GameState.tutorialPhase !== 'start_home') ||
      (GameState.activeBuild && GameState.activeBuild.stage) ||
      GameState.currentMission
    );
  }

  function enterFromTitleContinue() {
    let resumed = false;
    if (GameState.activeBuild && GameState.activeBuild.stage) {
      try {
        resumed = restoreActiveBuild();
      } catch(e) {
        console.error('Failed to restore active build:', e);
        clearActiveBuild();
        resumed = false;
      }
    }
    if (!resumed) {
      updateHomeUI();
      showScreen('home');
      const initialDeadEnd = checkDeadEndBankruptcy();
      if (initialDeadEnd.isBankrupt) {
        showGameOverModal(initialDeadEnd.reason);
      } else if (!GameState.hasNamedCompany) {
        openCompanyNameModal(true);
      }
    }
  }

  function startNewWithDifficulty(slotNo) {
    if (window.DXDifficulty && typeof window.DXDifficulty.openSelectModal === 'function') {
      window.DXDifficulty.openSelectModal({
        slotNo,
        onConfirm: (diff) => resetGameFull(slotNo, diff)
      });
      return;
    }
    resetGameFull(slotNo, 'normal');
  }

  function enterFromTitleStartNew() {
    if (window.DXSave && window.DXSave.hasAnyPlayableSave()) {
      window.DXSave.openSlotsModal({ mode: 'new' });
      return;
    }
    startNewWithDifficulty(1);
  }

  if (window.DXTitle) {
    showScreen('title');
  } else {
    enterFromTitleContinue();
  }

  /* ============================================================
     PIXEL SANDBOX UI HOOKS (Step A)
  ============================================================ */
  (function initPixelSandboxUI() {
    window.DX_SHOW_DEV_TOOLS = (() => {
      if (window.MADORI_DEV_MODE === true) return true;
      try {
        if (new URLSearchParams(window.location.search).get('dev') === '1') return true;
        if (localStorage.getItem('madori_dx_dev') === '1') return true;
      } catch (e) {}
      return false;
    })();
    if (!window.DX_SHOW_DEV_TOOLS) {
      const devHome = document.getElementById('btn-sandbox-tools-home');
      const devGame = document.getElementById('btn-sandbox-tools');
      if (devHome) devHome.style.display = 'none';
      if (devGame) devGame.style.display = 'none';
    }
    function syncTogglePixelBtn() {
      const btn = document.getElementById('btn-toggle-pixel-view');
      if (!btn) return;
      if (window.pixelPreviewMode) {
        btn.classList.add('is-pixel');
        btn.innerHTML = `<i class="ph-bold ph-blueprint"></i> 図面へ`;
        btn.title = '設計図面表示に戻す';
      } else {
        btn.classList.remove('is-pixel');
        btn.innerHTML = `<i class="ph-bold ph-image-square"></i> 実物`;
        btn.title = 'ピクセルアートの実物プレビューへ切替';
      }
    }

    document.getElementById('btn-toggle-pixel-view')?.addEventListener('click', () => {
      initAudio();
      playSound('tap');
      window.pixelPreviewMode = !window.pixelPreviewMode;
      syncTogglePixelBtn();
      drawPlan();
    });

    document.querySelectorAll('.pixel-speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        initAudio();
        playSound('tap');
        const spd = parseFloat(btn.dataset.speed) || 1;
        if (window.PixelRenderer) window.PixelRenderer.setTourSpeed(spd);
      });
    });

    // 結果チラシ画面から再鑑賞
    document.getElementById('btn-replay-result-tour')?.addEventListener('click', () => {
      initAudio();
      playSound('tap');
      if (!window.PixelRenderer) return;
      window.PixelRenderer.startCompletionTour({
        gridData: grid,
        stageObj: STAGE,
        combos: window._lastBuiltCombos || (window.currentPropertyData?.combosList || []),
        isVampireDemo: Boolean(STAGE?.client?.typeBadge?.includes('吸血鬼')),
        skipBlueprintFade: false
      });
    });

    // 物件拡大モーダルから再鑑賞
    document.getElementById('btn-replay-pv-tour')?.addEventListener('click', () => {
      initAudio();
      playSound('tap');
      const p = window.currentViewerProp;
      if (!p || !p.propertyGrid || !window.PixelRenderer) return;
      const pvGrid = p.propertyGrid.map(row => row.map(cell => cell ? { ...cell } : { type: T.EMPTY }));
      const mockStage = buildMockStageFromProperty(p);
      window.PixelRenderer.startCompletionTour({
        gridData: pvGrid,
        stageObj: mockStage,
        combos: p.combosList || [],
        isVampireDemo: Boolean(p.clientTypeBadge && p.clientTypeBadge.includes('吸血鬼')),
        skipBlueprintFade: false
      });
    });

    // 所有物件一覧モーダル（オフィス物件棚タップ）
    const propModal = document.getElementById('office-properties-modal');
    const closePropModal = () => { if (propModal) propModal.style.display = 'none'; };
    document.getElementById('btn-close-office-props')?.addEventListener('click', () => {
      initAudio(); playSound('tap'); closePropModal();
    });
    propModal?.addEventListener('pointerdown', (e) => { if (e.target === propModal) closePropModal(); });

    // 検証ツールモーダル
    const sbModal = document.getElementById('sandbox-tools-modal');
    const openSb = () => { initAudio(); playSound('tap'); if (sbModal) sbModal.style.display = 'flex'; };
    const closeSb = () => { if (sbModal) sbModal.style.display = 'none'; };
    document.getElementById('btn-sandbox-tools')?.addEventListener('click', openSb);
    document.getElementById('btn-sandbox-tools-home')?.addEventListener('click', openSb);
    document.getElementById('btn-close-sandbox-tools')?.addEventListener('click', closeSb);
    sbModal?.addEventListener('pointerdown', (e) => { if (e.target === sbModal) closeSb(); });

    // Step B: オフィス階級切替テスト
    document.querySelectorAll('.sb-office-rank-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        initAudio();
        playSound('coin');
        ensureDeckState();
        if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
          GameState.tutorialPhase = 'done';
        }
        const rk = Math.max(0, Math.min(4, parseInt(btn.dataset.rank, 10) || 0));
        GameState.company.officeLevel = rk;
        if (typeof DXDeck !== 'undefined' && typeof DXDeck.ensurePresets === 'function') {
          DXDeck.ensurePresets(GameState.company);
        }
        const maxDesks = UPGRADE_CONFIG.office[rk]?.maxDesks ?? rk;
        GameState.company.deskCount = maxDesks;
        if (Array.isArray(GameState.company.hiredStaff) && GameState.company.hiredStaff.length > maxDesks) {
          GameState.company.hiredStaff = GameState.company.hiredStaff.slice(0, maxDesks);
        }
        saveGame();
        updateHomeUI();
        closeSb();
        showFloatingText(`🏢 Rank ${rk + 1} (${UPGRADE_CONFIG.office[rk]?.name || ''}) に変更`, '#38bdf8');
      });
    });

    document.getElementById('btn-sb-fill-staff')?.addEventListener('click', () => {
      initAudio();
      playSound('coin');
      ensureDeckState();
      if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
        GameState.tutorialPhase = 'done';
      }
      if ((GameState.company.officeLevel || 0) < 1) {
        GameState.company.officeLevel = 4;
      }
      const rk = GameState.company.officeLevel;
      const maxDesks = UPGRADE_CONFIG.office[rk]?.maxDesks || 4;
      GameState.company.deskCount = maxDesks;
      const demoRoster = [
        { id: 'sb_staff_1', name: '佐藤 健太', avatar: '👷', rank: 'assistant', rankLabel: 'アシスタント', stars: '★', role: '資材調達補佐', salary: 0.9, skills: [{ id: 'broker', level: 1 }] },
        { id: 'sb_staff_2', name: '田中 美咲', avatar: '👩‍🎨', rank: 'specialist', rankLabel: 'スペシャリスト', stars: '★★', role: '空間デザイン主任', salary: 3.0, skills: [{ id: 'space_designer', level: 2 }] },
        { id: 'sb_staff_3', name: '高橋 大和', avatar: '🤵', rank: 'expert', rankLabel: 'エキスパート', stars: '★★★', role: '営業交渉統括', salary: 6.5, skills: [{ id: 'negotiator', level: 3 }] },
        { id: 'sb_staff_4', name: '山本 凛', avatar: '👩‍💻', rank: 'specialist', rankLabel: 'スペシャリスト', stars: '★★', role: '物件管理主任', salary: 2.9, skills: [{ id: 'property_manager', level: 2 }] }
      ];
      const hired = demoRoster.slice(0, maxDesks);
      if (window.DXStaff && window.DXStaff.ensureStaffMember) hired.forEach(s => window.DXStaff.ensureStaffMember(s));
      GameState.company.hiredStaff = hired;
      saveGame();
      updateHomeUI();
      closeSb();
      showFloatingText(`👥 社員 ${maxDesks}名を配置しました`, '#10b981');
    });

    document.getElementById('btn-sb-toggle-cleared')?.addEventListener('click', () => {
      initAudio();
      playSound('coin');
      GameState.hasCleared = !GameState.hasCleared;
      if (GameState.hasCleared && !GameState.clearedMonth) GameState.clearedMonth = GameState.month || 12;
      saveGame();
      updateHomeUI();
      closeSb();
      showFloatingText(GameState.hasCleared ? '🏆 表彰状態をONにしました' : '🏆 表彰状態をOFFにしました', '#f59e0b');
    });

    document.querySelectorAll('.sb-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        initAudio();
        playSound('place');
        if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
          GameState.tutorialPhase = 'done';
        }
        const pid = btn.dataset.preset;
        if (typeof DXDeck !== 'undefined' && typeof DXDeck.clearMissionTempDeck === 'function') {
          DXDeck.clearMissionTempDeck();
        }
        closeSb();
        if (window.PixelRenderer) window.PixelRenderer.loadTestPreset(pid);
        if (typeof syncTutorialPuzzleUI === 'function') syncTutorialPuzzleUI();
      });
    });

    document.getElementById('btn-sb-add-funds')?.addEventListener('click', () => {
      initAudio();
      playSound('coin');
      budget = Math.round((budget + 5000) * 10) / 10;
      GameState.funds = Math.round((GameState.funds + 5000) * 10) / 10;
      updateBudgetUI();
      if (typeof updateHomeUI === 'function') updateHomeUI();
      saveGame();
      showFloatingText('+5000万 (テスト資金)', '#10b981');
      closeSb();
    });

    document.getElementById('btn-sb-spawn-specials')?.addEventListener('click', () => {
      initAudio();
      playSound('combo');
      ensureDeckState();
      if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
        GameState.tutorialPhase = 'done';
      }
      GameState.company.officeLevel = Math.max(3, GameState.company.officeLevel || 0);
      GameState.company.brandLevel = Math.max(4, GameState.company.brandLevel || 1);
      GameState.currentMission = null;
      GameState.activeBuild = null;
      if (typeof SPECIAL_CLIENT_TEMPLATES !== 'undefined' && Array.isArray(SPECIAL_CLIENT_TEMPLATES) && typeof generateStage === 'function') {
        const shuffled = [...SPECIAL_CLIENT_TEMPLATES].sort(() => Math.random() - 0.5).slice(0, 3);
        GameState.availableMissions = shuffled.map(tpl => generateStage(Math.max(3, GameState.level || 0), tpl.clientType, tpl));
      } else {
        GameState.availableMissions = generateMissionPool(Math.max(3, GameState.level || 0));
      }
      saveGame();
      updateHomeUI();
      closeSb();
      showFloatingText('✨ 特注クライアントを受付へ招待しました！', '#c084fc');
    });

    document.getElementById('btn-sb-unlock-a3')?.addEventListener('click', () => {
      initAudio();
      playSound('coin');
      ensureDeckState();
      if (typeof DXStage3 !== 'undefined' && Array.isArray(DXStage3.PIECES)) {
        for (const p of DXStage3.PIECES) {
          if (!GameState.company.unlockedPieces.includes(p.id)) {
            GameState.company.unlockedPieces.push(p.id);
          }
        }
      }
      if (!GameState.company.unlockedPieces.includes('ldk-33')) {
        GameState.company.unlockedPieces.push('ldk-33');
      }
      saveGame();
      updateHomeUI();
      closeSb();
      showFloatingText('🔓 A-3 新部屋4種＆特大LDK(9)をR&D解放しました！', '#34d399');
    });

    document.getElementById('btn-sb-spawn-a3-specials')?.addEventListener('click', () => {
      initAudio();
      playSound('combo');
      ensureDeckState();
      if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
        GameState.tutorialPhase = 'done';
      }
      if (typeof DXStage3 !== 'undefined' && Array.isArray(DXStage3.PIECES)) {
        for (const p of DXStage3.PIECES) {
          if (!GameState.company.unlockedPieces.includes(p.id)) {
            GameState.company.unlockedPieces.push(p.id);
          }
        }
      }
      GameState.company.officeLevel = Math.max(3, GameState.company.officeLevel || 0);
      GameState.company.brandLevel = Math.max(4, GameState.company.brandLevel || 1);
      GameState.currentMission = null;
      GameState.activeBuild = null;
      const a3List = (typeof DXStage3 !== 'undefined' && Array.isArray(DXStage3.SPECIAL_CLIENTS)) ? DXStage3.SPECIAL_CLIENTS : [];
      if (a3List.length > 0 && typeof generateStage === 'function') {
        GameState.availableMissions = a3List.slice(0, 3).map(tpl => generateStage(Math.max(3, GameState.level || 0), tpl.clientType, tpl, { allowLocation: false }));
      }
      saveGame();
      updateHomeUI();
      closeSb();
      if (typeof openMissionSelect === 'function') openMissionSelect();
      showFloatingText('✨ A-3 特注客を受付へ招待しました！', '#f472b6');
    });

    document.getElementById('btn-sb-spawn-locations')?.addEventListener('click', () => {
      initAudio();
      playSound('combo');
      ensureDeckState();
      if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
        GameState.tutorialPhase = 'done';
      }
      GameState.company.officeLevel = Math.max(2, GameState.company.officeLevel || 0);
      GameState.company.brandLevel = Math.max(3, GameState.company.brandLevel || 1);
      GameState.currentMission = null;
      GameState.activeBuild = null;
      const locConfigs = [
        { locId: 'ocean_view', cType: 'dinks' },
        { locId: 'highway_road', cType: 'family' },
        { locId: ['park_south', 'sakura_alley', 'station_front'][Math.floor(Math.random() * 3)], cType: 'single' }
      ];
      GameState.availableMissions = locConfigs.map(cfg => {
        let st = null;
        for (let tries = 0; tries < 12; tries++) {
          const cand = generateStage(Math.max(2, GameState.level || 0), cfg.cType, null, { forceLocationId: cfg.locId });
          if (cand && cand.location && cand.location.id === cfg.locId) {
            st = cand;
            break;
          }
          if (!st) st = cand;
        }
        if (st && !st.location && typeof DXStage2 !== 'undefined' && DXStage2.buildLocationPayload) {
          st.location = DXStage2.buildLocationPayload(cfg.locId, cfg.locId === 'station_front' ? 'all' : 'south');
        }
        if (st && typeof isGardenCoverageAllowed === 'function') {
          st.allowGardenCoverage = isGardenCoverageAllowed(st);
        }
        return st;
      });
      saveGame();
      updateHomeUI();
      closeSb();
      if (typeof openMissionSelect === 'function') openMissionSelect();
      showFloatingText('🌍 立地ギミック案件3件を受付へ招待しました！', '#38bdf8');
    });

    document.getElementById('btn-sb-spawn-renovations')?.addEventListener('click', () => {
      initAudio();
      playSound('combo');
      ensureDeckState();
      if (GameState.tutorialPhase && GameState.tutorialPhase !== 'done') {
        GameState.tutorialPhase = 'done';
      }
      GameState.company.officeLevel = Math.max(2, GameState.company.officeLevel || 0);
      GameState.company.brandLevel = Math.max(3, GameState.company.brandLevel || 1);
      GameState.currentMission = null;
      GameState.activeBuild = null;
      const renoIds = ['reno_ub_single', 'reno_highway_noise', 'reno_park_villa'];
      if (typeof DXStage2 !== 'undefined' && DXStage2.generateRenovationMission) {
        const brandLv = GameState.company.brandLevel || 3;
        const lv = Math.max(2, GameState.level || 0);
        const salesLv = (GameState.company && GameState.company.salesLevel) || 1;
        const salesMult = 1.0 + (salesLv - 1) * 0.15;
        GameState.availableMissions = renoIds.map(rid => {
          const st = DXStage2.generateRenovationMission(lv, brandLv, salesMult, rid);
          if (st && typeof attachRequestFunctions === 'function') attachRequestFunctions(st);
          return st;
        }).filter(Boolean);
      }
      saveGame();
      updateHomeUI();
      closeSb();
      if (typeof openMissionSelect === 'function') openMissionSelect();
      showFloatingText('🔨 リフォーム案件3件を受付へ招待しました！', '#fbbf24');
    });

    document.getElementById('btn-sb-test-event')?.addEventListener('click', () => {
      initAudio(); closeSb();
      if (window.DXEvents) window.DXEvents.debugTriggerChoiceEvent();
    });
    document.getElementById('btn-sb-test-award')?.addEventListener('click', () => {
      initAudio(); closeSb();
      if (window.DXEvents) window.DXEvents.debugTriggerYearEndAward();
    });
    document.getElementById('btn-sb-test-bailout')?.addEventListener('click', () => {
      initAudio(); closeSb();
      if (window.DXEvents) window.DXEvents.debugTriggerBailout();
    });
    document.getElementById('btn-sb-test-training')?.addEventListener('click', () => {
      initAudio(); closeSb();
      if (window.DXStaff) window.DXStaff.debugTriggerTrainingResult();
    });
    document.getElementById('btn-sb-test-competition')?.addEventListener('click', () => {
      initAudio(); closeSb();
      if (window.DXCompetition) window.DXCompetition.debugJumpToNextCompMonth();
    });

    document.getElementById('btn-back-title')?.addEventListener('click', () => {
      initAudio();
      playSound('tap');
      saveGame();
      showScreen('title');
    });

    syncTogglePixelBtn();
    if (window.PixelOffice) window.PixelOffice.init();
    if (window.DXStaff && typeof window.DXStaff.init === 'function') {
      window.DXStaff.init({
        getGameState: () => GameState,
        getStaffSkillDefs: () => STAFF_SKILL_DEFS,
        saveGame,
        renderCompanyUpgradeUI,
        updateHomeUI,
        showUpgradeFeedback,
        initAudio,
        playSound
      });
      window.DXStaff.ensureStaffState(GameState);
    }
    if (window.DXEvents && typeof window.DXEvents.init === 'function') {
      window.DXEvents.init({
        getGameState: () => GameState,
        getUpgradeConfig: () => UPGRADE_CONFIG,
        calcPropertyStats,
        processMonthEnd,
        generateMissionPool,
        updateHomeUI,
        showMonthEndModal,
        saveGame,
        initAudio,
        playSound,
        showFloatingText,
        isPracticeMode: () => isTutorialPracticeMode
      });
      window.DXEvents.ensureEventsState(GameState);
      if (document.getElementById('screen-home')?.classList.contains('active')) {
        window.DXEvents.renderHomeBanner(GameState);
      }
    }
    if (typeof DXDeck !== 'undefined' && typeof DXDeck.init === 'function') {
      DXDeck.init({
        getGameState: () => GameState,
        getStage: () => STAGE,
        getPieceMap: () => PIECE_MAP,
        getPieceLib: () => PIECE_LIB,
        getFixedDeck: () => FIXED_BASE_DECK,
        getUpgradeSlots: () => UPGRADE_DECK_SLOTS,
        getCustomSlotsCount: () => CUSTOM_DECK_SLOTS_COUNT,
        getUpgradeConfig: () => UPGRADE_CONFIG,
        getT: () => T,
        isPieceUnlocked,
        isPieceAllowedInSlot,
        getPieceCost,
        getActiveDeckPieceIds,
        renderMiniPieceShape,
        renderCompanyUpgradeUI,
        updateHomeUI,
        openCompanyUpgradeModal,
        saveGame,
        initAudio,
        playSound,
        showUpgradeFeedback,
        showFloatingText,
        setDeckSubTab
      });
    }
    if (window.DXCompetition && typeof window.DXCompetition.init === 'function') {
      window.DXCompetition.init({
        getGameState: () => GameState, getStage: () => STAGE,
        getPieceMap: () => PIECE_MAP, getPieceLib: () => PIECE_LIB,
        getLotDefinitions: () => LOT_DEFINITIONS, getRequestRegistry: () => REQUEST_REGISTRY,
        pickEntranceForLot, isPieceUnlocked, getMaxAttempts, attachRequestFunctions, hasCirculationRoute,
        calcPropertyStats, clearActiveBuild, checkBankrupt: checkDeadEndBankruptcy,
        showGameOverModal, recordDiscoveredCombos, recordDiscoveredFurniture, captureClearedSnapshot, openEndingModal,
        saveGame, updateHomeUI, initAudio, playSound, showFloatingText,
        openBankModal: () => openCompanyUpgradeModal('bank'),
        clearMissionTempDeck: () => { if (typeof DXDeck !== 'undefined' && DXDeck.clearMissionTempDeck) DXDeck.clearMissionTempDeck(); },
        confirmFreeDeckStart: (st, cb) => { if (typeof DXDeck !== 'undefined' && DXDeck.confirmStartWithDiagnosis) DXDeck.confirmStartWithDiagnosis(st, cb); else cb(); },
        setCurrentMission: (m) => { GameState.currentMission = m; STAGE = m; },
        openPreparedStage: (st) => { GameState.currentMission = st; STAGE = st; attachRequestFunctions(STAGE); saveGame(); setupMissionScreen(); showScreen('mission'); },
        getEvalInputs: (oc, ocb, orr) => {
          const v = runBFS();
          const cts = oc || countCells(v);
          const cbs = ocb || detectCombos(cts, v);
          const rr = orr || calcRent(cts, cbs, v);
          return { stage: STAGE, grid, visited: v, counts: cts, combos: cbs, rentRes: rr, fp: calcFootprintStats(grid, encroachCount), totalSpent: Math.round((buildPiecePaidCost + buildRerollCost + buildWallRemoveCost + buildEncroachCost + (buildDemolishCost || 0)) * 10) / 10 };
        },
        prepareSubmissionVisuals: () => { gardenize(); drawPlan(); },
        renderResultThumb: (mode) => { drawResultCanvas(mode || 'furnished'); try { return document.getElementById('result-canvas')?.toDataURL('image/png') || ''; } catch (e) { return ''; } },
        completeCompetitionMonth: (kind) => {
          if (kind === 'comp_giveup') window._lastBuiltPlan = null;
          const mRes = processMonthEnd();
          showMonthEndModal({ type: kind, month: GameState.month - 1, reward: 0, ...mRes, onConfirm: () => { GameState.availableMissions = generateMissionPool(GameState.level); saveGame(); updateHomeUI(); showScreen('home'); if (window.DXCompetition && typeof window.DXCompetition.flushPendingEnding === 'function') window.DXCompetition.flushPendingEnding(); } });
        }
      });
    }
    if (window.DXDifficulty && typeof window.DXDifficulty.init === 'function') {
      window.DXDifficulty.init({
        getGameState: () => GameState,
        formatCalendarMonth: formatYearMonth,
        getComboFound: getDiscoveredMasterComboCount,
        getComboTotal: () => (typeof COMBO_MASTER_LIST !== 'undefined' ? COMBO_MASTER_LIST.length : 46),
        getFurnitureFound: getDiscoveredFurnitureCount,
        getFurnitureTotal: () => (window.FurnitureCatalog && Array.isArray(window.FurnitureCatalog.ITEMS) ? window.FurnitureCatalog.ITEMS.length : 78),
        initAudio,
        playSound
      });
    }
    if (window.DXFreeMode && typeof window.DXFreeMode.init === 'function') {
      window.DXFreeMode.init({
        getGameState: () => GameState,
        getT: () => T,
        getLotDefinitions: () => LOT_DEFINITIONS,
        getPieceLib: () => PIECE_LIB,
        pickEntranceForLot,
        calcBaseLotAreaFromObstacles,
        renderMiniPieceShape,
        showScreen,
        showFloatingText,
        initAudio,
        playSound,
        launchFreeStage: (stageObj, savedGrid) => {
          STAGE = stageObj;
          GameState.currentMission = stageObj;
          budget = 999999;
          buildBaseCost = 0; buildPiecePaidCost = 0; buildMirrorExtraCost = 0; buildCycleExtraCost = 0;
          buildRerollCost = 0; buildWallRemoveCost = 0; wallRemoveCount = 0;
          buildEncroachCost = 0; encroachCount = 0; buildDemolishCost = 0; demolishCount = 0;
          selectedWallTarget = null; selectedDemolishTarget = null; demolishMode = false;
          previewMode = false; hoverCell = null; selectedRot = 0; isMirrored = false;
          turnsLeft = 999;
          initGrid();
          if (Array.isArray(savedGrid) && typeof deserializeGrid === 'function') {
            deserializeGrid(savedGrid);
            let maxRid = 0;
            for (let r = 0; r < GRID; r++) {
              for (let c = 0; c < GRID; c++) {
                const rid = grid[r]?.[c]?.roomId;
                if (typeof rid === 'number' && rid > maxRid) maxRid = rid;
              }
            }
            nextRoomId = maxRid + 1;
          }
          draftSlots = [null];
          keepStates = [false];
          keepCounts = [0];
          selectedSlot = 0;
          updateBudgetUI();
          resizeCanvas();
          showScreen('game');
          drawPlan();
        },
        selectPieceById: (pid) => {
          const p = PIECE_MAP[pid];
          if (!p) return;
          draftSlots = [{ ...p, deckCycle: 1 }];
          selectedSlot = 0;
          selectedRot = 0;
          isMirrored = false;
          previewMode = false;
          hoverCell = null;
          selectedWallTarget = null;
          updatePieceLabel();
          drawPlan();
        },
        clearPlacementSelection: () => {
          selectedSlot = null;
          hoverCell = null;
          previewMode = false;
          selectedWallTarget = null;
          showConfirmUI(false);
          drawPlan();
        },
        clearPlacedRooms: () => {
          if (!STAGE) return;
          initGrid();
          selectedWallTarget = null;
          hoverCell = null;
          previewMode = false;
          if (typeof updateRealtimeRent === 'function') updateRealtimeRent();
          drawPlan();
          showFloatingText('🧹 盤面をクリアしました', '#64748b');
        },
        captureCurrentFreeBlueprint: () => ({
          stage: STAGE,
          grid: serializeGrid()
        }),
        afterExit: () => {
          STAGE = GameState.currentMission || null;
          if (STAGE) attachRequestFunctions(STAGE);
          updateCompanyUI();
          updateHomeUI();
        }
      });
    }
    if (window.DXTrophy && typeof window.DXTrophy.init === 'function') {
      window.DXTrophy.init({
        getGameState: () => GameState,
        getComboFound: getDiscoveredMasterComboCount,
        getComboTotal: () => (typeof COMBO_MASTER_LIST !== 'undefined' ? COMBO_MASTER_LIST.length : 46),
        getFurnitureFound: getDiscoveredFurnitureCount,
        getFurnitureTotal: () => (window.FurnitureCatalog && Array.isArray(window.FurnitureCatalog.ITEMS) ? window.FurnitureCatalog.ITEMS.length : 78),
        captureClearedSnapshot,
        openEndingModal,
        saveGame,
        showFloatingText,
        initAudio,
        playSound
      });
    }
    if (window.DXSave && typeof window.DXSave.init === 'function') {
      window.DXSave.init({
        getComboFoundForSet: (arr) => {
          const s = new Set(arr || []);
          return (typeof COMBO_MASTER_LIST !== 'undefined') ? COMBO_MASTER_LIST.filter(i => s.has(i.name)).length : s.size;
        },
        getComboTotal: () => (typeof COMBO_MASTER_LIST !== 'undefined' ? COMBO_MASTER_LIST.length : 46),
        getFurnitureFoundForSet: (arr) => {
          const s = new Set(arr || []);
          const cat = window.FurnitureCatalog || null;
          return (cat && Array.isArray(cat.ITEMS)) ? cat.ITEMS.filter(i => s.has(i.id)).length : s.size;
        },
        getFurnitureTotal: () => (window.FurnitureCatalog && Array.isArray(window.FurnitureCatalog.ITEMS) ? window.FurnitureCatalog.ITEMS.length : 78),
        getOfficeRankInfo: (lv) => (UPGRADE_CONFIG.office[lv] || UPGRADE_CONFIG.office[0]),
        formatCalendarMonth: formatYearMonth,
        getFinanceSummary: () => latestHomeFinance,
        onLoadSlot: (slotNo) => switchToSlot(slotNo),
        onStartNewSlot: (slotNo) => startNewWithDifficulty(slotNo),
        onDataChanged: () => {
          loadGame();
          backfillDiscoveredFurnitureFromProperties();
          updateCompanyUI();
          updateHomeUI();
          if (window.DXEvents && window.DXEvents.renderHomeBanner) window.DXEvents.renderHomeBanner(GameState);
          if (window.DXTitle && typeof window.DXTitle.refresh === 'function') window.DXTitle.refresh();
        },
        showFloatingText,
        initAudio,
        playSound
      });
    }
    if (window.DXTitle && typeof window.DXTitle.init === 'function') {
      window.DXTitle.init({
        getGameState: () => GameState,
        getT: () => T,
        hasPlayableSave: hasPlayableSaveData,
        getComboFound: getDiscoveredMasterComboCount,
        getComboTotal: () => (typeof COMBO_MASTER_LIST !== 'undefined' ? COMBO_MASTER_LIST.length : 46),
        getFurnitureFound: getDiscoveredFurnitureCount,
        getFurnitureTotal: () => (window.FurnitureCatalog && Array.isArray(window.FurnitureCatalog.ITEMS) ? window.FurnitureCatalog.ITEMS.length : 78),
        getPropertyRank,
        calcPropertyStats,
        buildMockStageFromProperty,
        formatCalendarMonth: formatYearMonth,
        getOfficeRankInfo: (lv) => (UPGRADE_CONFIG.office[lv] || UPGRADE_CONFIG.office[0]),
        getFinanceSummary: () => latestHomeFinance,
        onContinue: enterFromTitleContinue,
        onStartNew: enterFromTitleStartNew,
        onOpenSlots: (mode) => { if (window.DXSave) window.DXSave.openSlotsModal({ mode: mode || 'manage' }); },
        onOpenTrophies: () => { if (window.DXTrophy) window.DXTrophy.openModal(); },
        onOpenFreeMode: () => {
          if (window.DXDifficulty && window.DXDifficulty.isTrialEdition && window.DXDifficulty.isTrialEdition()) {
            window.DXDifficulty.openTrialUpsell('フリーモード（自由設計）');
            return;
          }
          if (window.DXFreeMode && typeof window.DXFreeMode.openLauncher === 'function') {
            window.DXFreeMode.openLauncher();
          }
        },
        onOpenRecords: () => openRecordsModal(),
        onOpenHelp: () => openHelpModal('basic'),
        onToggleSound: () => toggleSound('icon-sound-mission'),
        getSoundEnabled: () => soundEnabled,
        initAudio,
        playSound
      });
    }
    if (window.DXBgm && typeof window.DXBgm.init === 'function') {
      const activeEntry = Object.entries(screens).find(([, el]) => el && el.classList.contains('active'));
      const initScene = activeEntry ? activeEntry[0] : 'title';
      window.DXBgm.init({
        getSoundEnabled: () => soundEnabled,
        initialScene: initScene
      });
    }
  })();
