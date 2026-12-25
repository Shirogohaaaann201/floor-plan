'use strict';
/**
 * dx_save.js
 * マドリビルダー DX — 3スロットセーブ・共通メタデータ分離・JSON/引き継ぎコード管理モジュール
 * - スロット1〜3は個別キーに保存し、図鑑（コンボ・家具）・トロフィー・フリー設計図は共通メタキーで共有
 * - 既存単一セーブ（floorplan_pixel_sandbox_v1）は初回起動時にスロット1へ安全マイグレーション（元キーは保持）
 * - JSONファイル書き出し/読込 ＋ UTF-8/gzip対応 引き継ぎコード（MDXZ1:/MDX1:）を提供
 */
(function (global) {
  const LEGACY_SAVE_KEY = 'floorplan_pixel_sandbox_v1';
  const META_KEY = 'madori_dx_meta_v1';
  const SLOT_COUNT = 3;
  const SLOT_KEYS = {
    1: 'madori_dx_slot_1_v1',
    2: 'madori_dx_slot_2_v1',
    3: 'madori_dx_slot_3_v1'
  };
  const CODE_PREFIX_PLAIN = 'MDX1:';
  const CODE_PREFIX_GZIP = 'MDXZ1:';
  const EXPORT_FORMAT = 'madori_dx_save';
  const EXPORT_VERSION = 1;

  let deps = null;
  let migrationDone = false;
  let modalsReady = false;
  let currentSlotsMode = 'continue'; // 'continue' | 'new' | 'manage'
  let transferMode = 'export'; // 'export' | 'import'
  let exportTarget = 'active'; // '1' | '2' | '3' | 'full'
  let pendingImportPayload = null;
  let importTargetSlot = 1;
  let confirmCallback = null;
  let cachedMeta = null;

  function safeSlotNo(n) {
    const num = Number(n);
    if (num === 1 || num === 2 || num === 3) return num;
    return 1;
  }

  function safeGetItem(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function safeSetItem(key, val) {
    try { localStorage.setItem(key, val); return true; } catch (e) { return false; }
  }

  function safeRemoveItem(key) {
    try { localStorage.removeItem(key); return true; } catch (e) { return false; }
  }

  function safeParseJson(str) {
    if (!str || typeof str !== 'string') return null;
    try {
      const obj = JSON.parse(str);
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function uniqueStrings(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const v of arr) {
      if (typeof v === 'string' && v.length > 0 && !seen.has(v)) {
        seen.add(v);
        out.push(v);
      }
    }
    return out;
  }

  function normalizeMeta(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const disc = (src.discovered && typeof src.discovered === 'object') ? src.discovered : {};
    const trophies = (src.trophies && typeof src.trophies === 'object' && !Array.isArray(src.trophies))
      ? { ...src.trophies }
      : {};
    const freeBlueprints = Array.isArray(src.freeBlueprints) ? src.freeBlueprints.slice(0, 20) : [];
    return {
      version: 1,
      activeSlot: safeSlotNo(src.activeSlot || 1),
      migratedLegacyV1: Boolean(src.migratedLegacyV1),
      discovered: {
        combos: uniqueStrings(disc.combos),
        furniture: uniqueStrings(disc.furniture)
      },
      trophies,
      freeBlueprints
    };
  }

  function loadMeta() {
    if (cachedMeta) return cachedMeta;
    const raw = safeParseJson(safeGetItem(META_KEY));
    cachedMeta = normalizeMeta(raw);
    return cachedMeta;
  }

  function saveMeta() {
    const meta = loadMeta();
    return safeSetItem(META_KEY, JSON.stringify(meta));
  }

  function getActiveSlot() {
    return safeSlotNo(loadMeta().activeSlot);
  }

  function setActiveSlot(slotNo) {
    const meta = loadMeta();
    meta.activeSlot = safeSlotNo(slotNo);
    saveMeta();
    return meta.activeSlot;
  }

  function extractDiscoveredFromSlotObj(obj) {
    const combos = [];
    const furniture = [];
    if (!obj || typeof obj !== 'object') return { combos, furniture };
    if (obj.discovered && typeof obj.discovered === 'object') {
      if (Array.isArray(obj.discovered.combos)) combos.push(...obj.discovered.combos);
      if (Array.isArray(obj.discovered.furniture)) furniture.push(...obj.discovered.furniture);
    }
    if (Array.isArray(obj.properties)) {
      for (const p of obj.properties) {
        if (!p || typeof p !== 'object') continue;
        if (Array.isArray(p.combosList)) {
          for (const c of p.combosList) {
            if (c && typeof c.name === 'string' && c.name) combos.push(c.name);
          }
        }
        if (Array.isArray(p.discoveredFurniture)) {
          for (const fid of p.discoveredFurniture) {
            if (typeof fid === 'string' && fid) furniture.push(fid);
          }
        }
      }
    }
    return { combos, furniture };
  }

  function mergeDiscoveredIntoMeta(discoveredObj, persist = true) {
    const meta = loadMeta();
    if (!discoveredObj || typeof discoveredObj !== 'object') return false;
    const comboSet = new Set(meta.discovered.combos);
    const furnSet = new Set(meta.discovered.furniture);
    let changed = false;

    if (Array.isArray(discoveredObj.combos)) {
      for (const c of discoveredObj.combos) {
        if (typeof c === 'string' && c && !comboSet.has(c)) {
          comboSet.add(c);
          meta.discovered.combos.push(c);
          changed = true;
        }
      }
    }
    if (Array.isArray(discoveredObj.furniture)) {
      for (const f of discoveredObj.furniture) {
        if (typeof f === 'string' && f && !furnSet.has(f)) {
          furnSet.add(f);
          meta.discovered.furniture.push(f);
          changed = true;
        }
      }
    }
    if (changed && persist) saveMeta();
    return changed;
  }

  function mergeTrophiesIntoMeta(trophiesObj, persist = true) {
    if (!trophiesObj || typeof trophiesObj !== 'object' || Array.isArray(trophiesObj)) return false;
    const meta = loadMeta();
    let changed = false;
    for (const [k, v] of Object.entries(trophiesObj)) {
      if (!k || !v) continue;
      if (!meta.trophies[k]) {
        meta.trophies[k] = v;
        changed = true;
      }
    }
    if (changed && persist) saveMeta();
    return changed;
  }

  function getSharedDiscovered() {
    const meta = loadMeta();
    return {
      combos: [...meta.discovered.combos],
      furniture: [...meta.discovered.furniture]
    };
  }

  function getTrophies() {
    return { ...loadMeta().trophies };
  }

  function setTrophy(id, payload) {
    if (!id) return false;
    const meta = loadMeta();
    if (meta.trophies[id]) return false;
    meta.trophies[id] = payload || { unlockedAt: Date.now() };
    saveMeta();
    return true;
  }

  function getFreeBlueprints() {
    return Array.isArray(loadMeta().freeBlueprints) ? [...loadMeta().freeBlueprints] : [];
  }

  function saveFreeBlueprints(list) {
    const meta = loadMeta();
    meta.freeBlueprints = Array.isArray(list) ? list.slice(0, 20) : [];
    return saveMeta();
  }

  function readSlotRaw(slotNo) {
    const key = SLOT_KEYS[safeSlotNo(slotNo)];
    return safeParseJson(safeGetItem(key));
  }

  function writeSlotRaw(slotNo, data, opts = {}) {
    const sNo = safeSlotNo(slotNo);
    if (!data || typeof data !== 'object') return false;
    const extracted = extractDiscoveredFromSlotObj(data);
    mergeDiscoveredIntoMeta(extracted, true);
    const meta = loadMeta();
    const copy = { ...data };
    if (!copy.difficulty) copy.difficulty = 'normal';
    copy.savedAt = opts.preserveSavedAt && copy.savedAt ? copy.savedAt : Date.now();
    copy.discovered = {
      combos: [...meta.discovered.combos],
      furniture: [...meta.discovered.furniture]
    };
    const ok = safeSetItem(SLOT_KEYS[sNo], JSON.stringify(copy));
    if (ok && opts.setActive !== false) {
      meta.activeSlot = sNo;
      saveMeta();
    }
    return ok;
  }

  function deleteSlot(slotNo) {
    const sNo = safeSlotNo(slotNo);
    safeRemoveItem(SLOT_KEYS[sNo]);
    const meta = loadMeta();
    if (meta.activeSlot === sNo) {
      const next = getMostRecentSlot(sNo);
      meta.activeSlot = next || 1;
      saveMeta();
    }
    return true;
  }

  function isPlayableSaveObject(gs) {
    if (!gs || typeof gs !== 'object') return false;
    return Boolean(
      gs.hasNamedCompany ||
      (Number(gs.month) || 1) > 1 ||
      (Array.isArray(gs.properties) && gs.properties.length > 0) ||
      (gs.tutorialPhase && gs.tutorialPhase !== 'start_home') ||
      (gs.activeBuild && gs.activeBuild.stage) ||
      gs.currentMission
    );
  }

  function getMostRecentSlot(excludeSlot = null) {
    let bestSlot = null;
    let bestTime = -1;
    for (let i = 1; i <= SLOT_COUNT; i++) {
      if (i === excludeSlot) continue;
      const raw = readSlotRaw(i);
      if (!isPlayableSaveObject(raw)) continue;
      const t = Number(raw.savedAt) || 0;
      if (t > bestTime) {
        bestTime = t;
        bestSlot = i;
      }
    }
    return bestSlot;
  }

  function hasAnyPlayableSave() {
    initMigration();
    for (let i = 1; i <= SLOT_COUNT; i++) {
      if (isPlayableSaveObject(readSlotRaw(i))) return true;
    }
    return false;
  }

  function getFirstEmptySlot() {
    for (let i = 1; i <= SLOT_COUNT; i++) {
      if (!isPlayableSaveObject(readSlotRaw(i))) return i;
    }
    return null;
  }

  function initMigration() {
    if (migrationDone) return;
    migrationDone = true;
    const meta = loadMeta();

    // 既存スロットに保存されている図鑑情報は常にメタへ統合
    let anySlotExists = false;
    for (let i = 1; i <= SLOT_COUNT; i++) {
      const sRaw = readSlotRaw(i);
      if (sRaw) {
        anySlotExists = true;
        mergeDiscoveredIntoMeta(extractDiscoveredFromSlotObj(sRaw), false);
      }
    }

    if (!meta.migratedLegacyV1) {
      if (!anySlotExists) {
        const legacy = safeParseJson(safeGetItem(LEGACY_SAVE_KEY));
        if (legacy) {
          mergeDiscoveredIntoMeta(extractDiscoveredFromSlotObj(legacy), false);
          if (!legacy.difficulty) legacy.difficulty = 'normal';
          legacy.savedAt = Number(legacy.savedAt) || Date.now();
          legacy.discovered = {
            combos: [...meta.discovered.combos],
            furniture: [...meta.discovered.furniture]
          };
          safeSetItem(SLOT_KEYS[1], JSON.stringify(legacy));
          meta.activeSlot = 1;
        }
      }
      meta.migratedLegacyV1 = true;
      saveMeta();
    } else {
      // 念のためメタのアクティブスロット整合性を確認
      const activeRaw = readSlotRaw(meta.activeSlot);
      if (!isPlayableSaveObject(activeRaw)) {
        const fallback = getMostRecentSlot();
        if (fallback && fallback !== meta.activeSlot) {
          meta.activeSlot = fallback;
          saveMeta();
        }
      }
    }
  }

  function getDifficultyBadgeInfo(diff) {
    const d = (diff === 'easy' || diff === 'hard') ? diff : 'normal';
    if (d === 'easy') return { id: 'easy', label: 'Easy', color: '#047857', bg: '#d1fae5', border: '#10b981' };
    if (d === 'hard') return { id: 'hard', label: 'Hard', color: '#be123c', bg: '#ffe4e6', border: '#fb7185' };
    return { id: 'normal', label: 'Normal', color: '#0369a1', bg: '#e0f2fe', border: '#38bdf8' };
  }

  function formatCalendarFallback(month) {
    const m = Math.max(1, Number(month) || 1);
    const y = Math.floor((m - 1) / 12) + 1;
    const mm = ((m - 1) % 12) + 1;
    return `${y}年目 ${mm}月`;
  }

  function formatSavedAt(ts) {
    const n = Number(ts);
    if (!n || !Number.isFinite(n)) return '';
    try {
      const d = new Date(n);
      const mm = d.getMonth() + 1;
      const dd = d.getDate();
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return `${mm}/${dd} ${hh}:${mi}`;
    } catch (e) {
      return '';
    }
  }

  function getSharedRecordCounts() {
    const meta = loadMeta();
    const cFound = (deps && typeof deps.getComboFoundForSet === 'function')
      ? deps.getComboFoundForSet(meta.discovered.combos)
      : meta.discovered.combos.length;
    const fFound = (deps && typeof deps.getFurnitureFoundForSet === 'function')
      ? deps.getFurnitureFoundForSet(meta.discovered.furniture)
      : meta.discovered.furniture.length;
    const cTotal = (deps && typeof deps.getComboTotal === 'function') ? deps.getComboTotal() : 46;
    const fTotal = (deps && typeof deps.getFurnitureTotal === 'function') ? deps.getFurnitureTotal() : 78;
    return { cFound, cTotal, fFound, fTotal };
  }

  function getSlotSummary(slotNo) {
    const sNo = safeSlotNo(slotNo);
    const raw = readSlotRaw(sNo);
    const isPlayable = isPlayableSaveObject(raw);
    const isActive = (sNo === getActiveSlot());
    if (!raw || !isPlayable) {
      return {
        slotNo: sNo,
        exists: Boolean(raw),
        isPlayable: false,
        isActive
      };
    }

    const offLv = (raw.company && typeof raw.company.officeLevel === 'number') ? raw.company.officeLevel : 0;
    const rankInfo = (deps && typeof deps.getOfficeRankInfo === 'function') ? deps.getOfficeRankInfo(offLv) : null;
    const rankLabel = (rankInfo && rankInfo.name) ? `Rank ${offLv + 1}・${rankInfo.name}` : `Rank ${offLv + 1}`;
    const month = Number(raw.month) || 1;
    const monthStr = (deps && typeof deps.formatCalendarMonth === 'function')
      ? deps.formatCalendarMonth(month)
      : formatCalendarFallback(month);
    const staffCount = (raw.company && Array.isArray(raw.company.hiredStaff)) ? raw.company.hiredStaff.length : 0;
    const propCount = Array.isArray(raw.properties) ? raw.properties.filter(p => p && !p.sold).length : 0;
    const funds = Number(raw.funds) || 0;
    const debt = Number((raw.company && raw.company.debt) || 0) + Number((raw.company && raw.company.emergencyDebt) || 0);
    let netIncome = null;
    if (isActive && deps && typeof deps.getFinanceSummary === 'function') {
      const fin = deps.getFinanceSummary();
      if (fin && typeof fin.netIncome === 'number') netIncome = fin.netIncome;
    }
    if (netIncome === null && typeof raw._summaryNetIncome === 'number') {
      netIncome = raw._summaryNetIncome;
    }
    return {
      slotNo: sNo,
      exists: true,
      isPlayable: true,
      isActive,
      companyName: raw.companyName || '焼飯不動産',
      difficulty: raw.difficulty || 'normal',
      diffBadge: getDifficultyBadgeInfo(raw.difficulty || 'normal'),
      officeLevel: offLv,
      rankLabel,
      month,
      monthStr,
      staffCount,
      propCount,
      funds,
      debt,
      netIncome,
      hasCleared: Boolean(raw.hasCleared),
      hasTrueCleared: Boolean(raw.hasTrueCleared),
      hasActiveBuild: Boolean(raw.activeBuild && raw.activeBuild.stage),
      savedAt: Number(raw.savedAt) || 0,
      savedAtStr: formatSavedAt(raw.savedAt),
      raw
    };
  }

  function getAllSlotSummaries() {
    initMigration();
    return [1, 2, 3].map(i => getSlotSummary(i));
  }

  /* ============================================================
     EXPORT / IMPORT / TRANSFER CODE
  ============================================================ */
  function bytesToBase64Url(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      const sub = bytes.subarray(i, i + chunk);
      binary += String.fromCharCode.apply(null, sub);
    }
    return btoa(binary).split('+').join('-').split('/').join('_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64u) {
    let b64 = b64u.split('-').join('+').split('_').join('/');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function gzipBytes(bytes) {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const res = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(res);
  }

  async function gunzipBytes(bytes) {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const res = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(res);
  }

  function buildExportPayload(kind, slotNo) {
    const meta = loadMeta();
    const sharedMeta = {
      discovered: {
        combos: [...meta.discovered.combos],
        furniture: [...meta.discovered.furniture]
      },
      trophies: { ...meta.trophies }
    };

    if (kind === 'full') {
      const slots = {};
      for (let i = 1; i <= SLOT_COUNT; i++) {
        const s = readSlotRaw(i);
        if (s && isPlayableSaveObject(s)) slots[i] = s;
      }
      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        kind: 'full',
        exportedAt: new Date().toISOString(),
        slots,
        meta: {
          ...sharedMeta,
          activeSlot: meta.activeSlot,
          freeBlueprints: Array.isArray(meta.freeBlueprints) ? meta.freeBlueprints : []
        }
      };
    }

    const sNo = safeSlotNo(slotNo || getActiveSlot());
    const slotData = readSlotRaw(sNo);
    if (!slotData || !isPlayableSaveObject(slotData)) {
      throw new Error(`スロット${sNo}には書き出せるセーブデータがありません。`);
    }
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      kind: 'slot',
      slotNumber: sNo,
      exportedAt: new Date().toISOString(),
      slotData,
      meta: sharedMeta
    };
  }

  function makeDateStamp() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${day}`;
  }

  function downloadExportJson(kind, slotNo) {
    const payload = buildExportPayload(kind, slotNo);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = makeDateStamp();
    a.href = url;
    a.download = kind === 'full'
      ? `madori_dx_backup_${stamp}.json`
      : `madori_dx_slot${safeSlotNo(slotNo || getActiveSlot())}_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
    return a.download;
  }

  async function encodeTransferCode(payload) {
    const json = JSON.stringify(payload);
    const enc = new TextEncoder();
    const rawBytes = enc.encode(json);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const gz = await gzipBytes(rawBytes);
        return CODE_PREFIX_GZIP + bytesToBase64Url(gz);
      } catch (e) {}
    }
    return CODE_PREFIX_PLAIN + bytesToBase64Url(rawBytes);
  }

  async function decodeTransferCode(inputStr) {
    const cleaned = String(inputStr || '').trim().replace(/\s+/g, '');
    if (!cleaned) throw new Error('コードまたはJSONテキストが入力されていません。');

    if (cleaned.startsWith('{')) {
      const parsed = safeParseJson(String(inputStr).trim());
      if (!parsed) throw new Error('JSONの形式が正しくありません。');
      return parsed;
    }
    if (cleaned.startsWith(CODE_PREFIX_GZIP)) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('このブラウザでは圧縮コードの復号に対応していません。JSONファイルをご利用ください。');
      }
      try {
        const gzBytes = base64UrlToBytes(cleaned.slice(CODE_PREFIX_GZIP.length));
        const plainBytes = await gunzipBytes(gzBytes);
        const text = new TextDecoder().decode(plainBytes);
        const parsed = safeParseJson(text);
        if (!parsed) throw new Error('コードの中身が破損しています。');
        return parsed;
      } catch (e) {
        throw new Error('引き継ぎコードの復号に失敗しました。全文をコピーできているか確認してください。');
      }
    }
    if (cleaned.startsWith(CODE_PREFIX_PLAIN)) {
      try {
        const rawBytes = base64UrlToBytes(cleaned.slice(CODE_PREFIX_PLAIN.length));
        const text = new TextDecoder().decode(rawBytes);
        const parsed = safeParseJson(text);
        if (!parsed) throw new Error('コードの中身が破損しています。');
        return parsed;
      } catch (e) {
        throw new Error('引き継ぎコードの復号に失敗しました。全文をコピーできているか確認してください。');
      }
    }
    throw new Error('認識できない形式です。「MDXZ1:」「MDX1:」で始まるコード、またはJSONを指定してください。');
  }

  function looksLikeGameState(obj) {
    if (!obj || typeof obj !== 'object') return false;
    return (
      typeof obj.funds === 'number' ||
      typeof obj.month === 'number' ||
      Array.isArray(obj.properties) ||
      (obj.company && typeof obj.company === 'object')
    );
  }

  function parseImportData(obj) {
    if (!obj || typeof obj !== 'object') {
      throw new Error('読み込めるデータ形式ではありません。');
    }

    if (obj.format === EXPORT_FORMAT && obj.kind === 'full' && obj.slots && typeof obj.slots === 'object') {
      const validSlots = {};
      let count = 0;
      for (let i = 1; i <= SLOT_COUNT; i++) {
        const s = obj.slots[i] || obj.slots[String(i)];
        if (s && looksLikeGameState(s)) {
          validSlots[i] = s;
          count++;
        }
      }
      const metaObj = (obj.meta && typeof obj.meta === 'object') ? obj.meta : {};
      if (count === 0 && !metaObj.discovered && !metaObj.trophies) {
        throw new Error('バックアップ内に有効なスロットデータが見つかりませんでした。');
      }
      return {
        kind: 'full',
        slots: validSlots,
        slotCount: count,
        meta: metaObj
      };
    }

    if (obj.format === EXPORT_FORMAT && obj.kind === 'slot' && looksLikeGameState(obj.slotData)) {
      return {
        kind: 'slot',
        sourceSlotNo: safeSlotNo(obj.slotNumber || 1),
        slotData: obj.slotData,
        meta: (obj.meta && typeof obj.meta === 'object') ? obj.meta : {}
      };
    }

    // 互換：旧単一セーブJSONの生データ
    if (looksLikeGameState(obj)) {
      return {
        kind: 'slot',
        sourceSlotNo: 1,
        slotData: obj,
        meta: {
          discovered: extractDiscoveredFromSlotObj(obj)
        }
      };
    }

    throw new Error('マドリビルダー DX のセーブデータ形式ではありません。');
  }

  function applyImportData(parsed, targetSlotNo) {
    if (!parsed) throw new Error('インポートデータがありません。');
    const meta = loadMeta();
    if (parsed.meta && parsed.meta.discovered) {
      mergeDiscoveredIntoMeta(parsed.meta.discovered, false);
    }
    if (parsed.meta && parsed.meta.trophies) {
      mergeTrophiesIntoMeta(parsed.meta.trophies, false);
    }
    if (Array.isArray(parsed.meta && parsed.meta.freeBlueprints) && parsed.meta.freeBlueprints.length > 0) {
      const existingIds = new Set((meta.freeBlueprints || []).map(bp => bp && bp.id));
      for (const bp of parsed.meta.freeBlueprints) {
        if (bp && (!bp.id || !existingIds.has(bp.id))) {
          meta.freeBlueprints.push(bp);
        }
      }
      meta.freeBlueprints = meta.freeBlueprints.slice(0, 20);
    }
    saveMeta();

    if (parsed.kind === 'full') {
      let lastSlot = meta.activeSlot;
      for (let i = 1; i <= SLOT_COUNT; i++) {
        if (parsed.slots[i]) {
          writeSlotRaw(i, parsed.slots[i], { preserveSavedAt: true, setActive: false });
          lastSlot = i;
        }
      }
      const prefActive = safeSlotNo((parsed.meta && parsed.meta.activeSlot) || lastSlot);
      meta.activeSlot = parsed.slots[prefActive] ? prefActive : lastSlot;
      saveMeta();
      return { kind: 'full', activeSlot: meta.activeSlot, slotCount: parsed.slotCount };
    }

    const tNo = safeSlotNo(targetSlotNo || getFirstEmptySlot() || getActiveSlot());
    writeSlotRaw(tNo, parsed.slotData, { preserveSavedAt: false, setActive: true });
    return { kind: 'slot', targetSlot: tNo };
  }

  /* ============================================================
     MODALS UI (WARM CREAM LIGHT THEME)
  ============================================================ */
  function escapeHtml(str) {
    return String(str ?? '')
      .split('&').join('&amp;')
      .split('<').join('&lt;')
      .split('>').join('&gt;')
      .split('"').join('&quot;');
  }

  function playTap() {
    if (deps && typeof deps.initAudio === 'function') deps.initAudio();
    if (deps && typeof deps.playSound === 'function') deps.playSound('tap');
  }

  function ensureModals() {
    if (modalsReady) return;
    modalsReady = true;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <!-- 3スロット選択モーダル -->
      <div id="save-slots-modal" class="title-modal-overlay" style="display:none; z-index:315;">
        <div class="save-modal-card" role="dialog" aria-modal="true" aria-labelledby="save-slots-title">
          <button id="btn-close-save-slots" type="button" class="title-continue-close" aria-label="閉じる">
            <i class="ph-bold ph-x"></i>
          </button>
          <div id="save-slots-title" class="title-continue-heading" style="margin-bottom:6px;">
            <i class="ph-fill ph-folder-open"></i> <span id="save-slots-heading-text">つづきから</span>
          </div>
          <div id="save-slots-shared-bar" class="save-shared-bar"></div>
          <div id="save-slots-list" class="save-slots-list"></div>
          <div class="save-slots-footer">
            <button id="btn-save-open-import" type="button" class="btn btn-slate save-foot-btn">
              <i class="ph-bold ph-download-simple"></i> 引き継ぎ読込
            </button>
            <button id="btn-save-backup-all" type="button" class="btn btn-slate save-foot-btn">
              <i class="ph-bold ph-archive-box"></i> 全バックアップ
            </button>
          </div>
          <button id="btn-save-slots-back" type="button" class="title-btn title-btn--cream save-back-full">もどる</button>
        </div>
      </div>

      <!-- 書き出し / 引き継ぎモーダル -->
      <div id="save-transfer-modal" class="title-modal-overlay" style="display:none; z-index:325;">
        <div class="save-modal-card" role="dialog" aria-modal="true" aria-labelledby="save-transfer-title">
          <button id="btn-close-save-transfer" type="button" class="title-continue-close" aria-label="閉じる">
            <i class="ph-bold ph-x"></i>
          </button>
          <div id="save-transfer-title" class="title-continue-heading" style="margin-bottom:8px;">
            <i class="ph-fill ph-arrows-left-right" style="color:#0284c7;"></i> <span>データ管理・引き継ぎ</span>
          </div>

          <div class="save-tab-row">
            <button id="tab-save-export" type="button" class="save-tab-btn is-active">
              <i class="ph-bold ph-upload-simple"></i> 書き出し
            </button>
            <button id="tab-save-import" type="button" class="save-tab-btn">
              <i class="ph-bold ph-download-simple"></i> 読み込み
            </button>
          </div>

          <div id="save-transfer-status" class="save-status-banner" style="display:none;"></div>

          <!-- EXPORT PANEL -->
          <div id="save-panel-export">
            <div class="save-panel-desc">体験版から完全版への引き継ぎや、端末変更・バックアップに使えます。</div>
            <div class="save-field-label">書き出し対象</div>
            <select id="save-export-target" class="save-select"></select>
            <div class="save-action-stack">
              <button id="btn-save-export-json" type="button" class="btn btn-primary save-action-btn">
                <i class="ph-bold ph-file-arrow-down"></i> JSONファイルで保存
              </button>
              <button id="btn-save-export-code" type="button" class="btn btn-amber save-action-btn">
                <i class="ph-bold ph-copy"></i> 引き継ぎコードを生成・コピー
              </button>
            </div>
            <div id="save-export-code-wrap" style="display:none; margin-top:8px;">
              <div class="save-field-label">引き継ぎコード（コピーして保管・貼り付け）</div>
              <textarea id="save-export-code-area" class="save-textarea" readonly rows="4"></textarea>
            </div>
          </div>

          <!-- IMPORT PANEL -->
          <div id="save-panel-import" style="display:none;">
            <div class="save-panel-desc">保存したJSONファイルまたは引き継ぎコードを読み込みます。図鑑・トロフィーは消えずに統合されます。</div>
            <input id="save-import-file-input" type="file" accept=".json,application/json" style="display:none;" />
            <button id="btn-save-import-file" type="button" class="btn btn-slate save-action-btn" style="margin-bottom:8px;">
              <i class="ph-bold ph-folder-open"></i> JSONファイルを選択
            </button>
            <div class="save-field-label">または引き継ぎコードを貼り付け</div>
            <textarea id="save-import-code-area" class="save-textarea" rows="3" placeholder="MDXZ1:... / MDX1:... または JSON"></textarea>
            <button id="btn-save-parse-code" type="button" class="btn btn-primary save-action-btn" style="margin-top:6px;">
              <i class="ph-bold ph-magnifying-glass"></i> 内容を確認する
            </button>

            <div id="save-import-preview" class="save-import-preview" style="display:none;"></div>
          </div>

          <button id="btn-save-transfer-close-bottom" type="button" class="title-btn title-btn--cream save-back-full" style="margin-top:10px;">閉じる</button>
        </div>
      </div>

      <!-- スロット操作確認モーダル -->
      <div id="save-slot-confirm-modal" class="title-modal-overlay" style="display:none; z-index:340;">
        <div class="save-modal-card" style="max-width:336px;" role="dialog" aria-modal="true">
          <div id="save-confirm-heading" class="title-continue-heading" style="margin-bottom:8px;">確認</div>
          <div id="save-confirm-body" class="save-confirm-body"></div>
          <div class="save-confirm-actions">
            <button id="btn-save-confirm-cancel" type="button" class="btn btn-slate" style="flex:1; padding:10px;">キャンセル</button>
            <button id="btn-save-confirm-ok" type="button" class="btn btn-primary" style="flex:1.2; padding:10px;">実行する</button>
          </div>
        </div>
      </div>

      <!-- テキストコピー用モーダル（window.prompt代替） -->
      <div id="app-copy-text-modal" class="title-modal-overlay" style="display:none; z-index:345;">
        <div class="save-modal-card" style="max-width:360px;" role="dialog" aria-modal="true" aria-labelledby="app-copy-text-heading">
          <button id="btn-close-copy-text" type="button" class="title-continue-close" aria-label="閉じる">
            <i class="ph-bold ph-x"></i>
          </button>
          <div id="app-copy-text-heading" class="title-continue-heading" style="margin-bottom:8px;">
            <i class="ph-bold ph-copy" style="color:#0284c7;"></i>
            <span id="app-copy-text-title">テキストをコピー</span>
          </div>
          <textarea id="app-copy-text-area" class="save-textarea" readonly rows="7" style="font-size:11.5px; line-height:1.5; margin-bottom:8px;"></textarea>
          <div id="app-copy-text-status" class="save-status-banner" style="display:none; margin-bottom:8px;"></div>
          <div class="save-confirm-actions">
            <button id="btn-copy-text-close" type="button" class="btn btn-slate" style="flex:1; padding:10px;">閉じる</button>
            <button id="btn-copy-text-do" type="button" class="btn btn-primary" style="flex:1.2; padding:10px;">
              <i class="ph-bold ph-copy"></i> コピー
            </button>
          </div>
        </div>
      </div>
    `;
    while (wrap.firstChild) {
      document.body.appendChild(wrap.firstChild);
    }

    document.getElementById('btn-close-save-slots')?.addEventListener('click', () => { playTap(); closeSlotsModal(); });
    document.getElementById('btn-save-slots-back')?.addEventListener('click', () => { playTap(); closeSlotsModal(); });
    document.getElementById('save-slots-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'save-slots-modal') { playTap(); closeSlotsModal(); }
    });
    document.getElementById('btn-save-open-import')?.addEventListener('click', () => {
      playTap();
      openTransferModal({ mode: 'import' });
    });
    document.getElementById('btn-save-backup-all')?.addEventListener('click', () => {
      playTap();
      if (!hasAnyPlayableSave()) {
        openTransferModal({ mode: 'export', target: 'full' });
        setTransferStatus('バックアップ対象のセーブデータがまだありません。', 'warn');
        return;
      }
      try {
        const fn = downloadExportJson('full');
        openTransferModal({ mode: 'export', target: 'full' });
        setTransferStatus(`全データバックアップを保存しました（${fn}）`, 'ok');
      } catch (e) {
        openTransferModal({ mode: 'export', target: 'full' });
        setTransferStatus(e.message || '書き出しに失敗しました。', 'error');
      }
    });

    document.getElementById('btn-close-save-transfer')?.addEventListener('click', () => { playTap(); closeTransferModal(); });
    document.getElementById('btn-save-transfer-close-bottom')?.addEventListener('click', () => { playTap(); closeTransferModal(); });
    document.getElementById('save-transfer-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'save-transfer-modal') { playTap(); closeTransferModal(); }
    });
    document.getElementById('tab-save-export')?.addEventListener('click', () => { playTap(); switchTransferTab('export'); });
    document.getElementById('tab-save-import')?.addEventListener('click', () => { playTap(); switchTransferTab('import'); });

    document.getElementById('btn-save-export-json')?.addEventListener('click', () => {
      playTap();
      const sel = document.getElementById('save-export-target');
      const val = sel ? sel.value : 'full';
      try {
        const fn = val === 'full' ? downloadExportJson('full') : downloadExportJson('slot', Number(val));
        setTransferStatus(`JSONファイルを保存しました：${fn}`, 'ok');
      } catch (e) {
        setTransferStatus(e.message || '保存に失敗しました。', 'error');
      }
    });

    document.getElementById('btn-save-export-code')?.addEventListener('click', async () => {
      playTap();
      const sel = document.getElementById('save-export-target');
      const val = sel ? sel.value : 'full';
      const areaWrap = document.getElementById('save-export-code-wrap');
      const area = document.getElementById('save-export-code-area');
      try {
        const payload = val === 'full' ? buildExportPayload('full') : buildExportPayload('slot', Number(val));
        const code = await encodeTransferCode(payload);
        if (areaWrap) areaWrap.style.display = 'block';
        if (area) {
          area.value = code;
          area.focus();
          area.select();
        }
        let copied = false;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try {
            await navigator.clipboard.writeText(code);
            copied = true;
          } catch (e) {}
        }
        const kb = (code.length / 1024).toFixed(1);
        setTransferStatus(
          copied
            ? `引き継ぎコードをコピーしました（約 ${kb} KB）。別環境へ貼り付けて読み込めます。`
            : `引き継ぎコードを生成しました（約 ${kb} KB）。下の枠を全選択してコピーしてください。`,
          'ok'
        );
      } catch (e) {
        setTransferStatus(e.message || 'コード生成に失敗しました。', 'error');
      }
    });

    document.getElementById('btn-save-import-file')?.addEventListener('click', () => {
      playTap();
      const inp = document.getElementById('save-import-file-input');
      if (inp) {
        inp.value = '';
        inp.click();
      }
    });

    document.getElementById('save-import-file-input')?.addEventListener('change', (e) => {
      const file = e.target && e.target.files ? e.target.files[0] : null;
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const text = String(reader.result || '');
          const rawObj = await decodeTransferCode(text);
          handleParsedImport(rawObj);
        } catch (err) {
          pendingImportPayload = null;
          renderImportPreview();
          setTransferStatus(err.message || 'ファイルの読み込みに失敗しました。', 'error');
        }
      };
      reader.onerror = () => {
        setTransferStatus('ファイルの読み取りに失敗しました。', 'error');
      };
      reader.readAsText(file, 'utf-8');
    });

    document.getElementById('btn-save-parse-code')?.addEventListener('click', async () => {
      playTap();
      const area = document.getElementById('save-import-code-area');
      try {
        const rawObj = await decodeTransferCode(area ? area.value : '');
        handleParsedImport(rawObj);
      } catch (err) {
        pendingImportPayload = null;
        renderImportPreview();
        setTransferStatus(err.message || 'コードの読み込みに失敗しました。', 'error');
      }
    });

    document.getElementById('btn-save-confirm-cancel')?.addEventListener('click', () => {
      playTap();
      closeConfirmModal();
    });
    document.getElementById('save-slot-confirm-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'save-slot-confirm-modal') { playTap(); closeConfirmModal(); }
    });
    document.getElementById('btn-save-confirm-ok')?.addEventListener('click', () => {
      playTap();
      const cb = confirmCallback;
      closeConfirmModal();
      if (typeof cb === 'function') cb();
    });

    document.getElementById('btn-close-copy-text')?.addEventListener('click', () => { playTap(); closeCopyTextModal(); });
    document.getElementById('btn-copy-text-close')?.addEventListener('click', () => { playTap(); closeCopyTextModal(); });
    document.getElementById('app-copy-text-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'app-copy-text-modal') { playTap(); closeCopyTextModal(); }
    });
    document.getElementById('btn-copy-text-do')?.addEventListener('click', async () => {
      playTap();
      const area = document.getElementById('app-copy-text-area');
      const status = document.getElementById('app-copy-text-status');
      const val = area ? area.value : '';
      let copied = false;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(val);
          copied = true;
        } catch (e) {}
      }
      if (!copied && area) {
        area.focus();
        area.select();
        try {
          copied = document.execCommand && document.execCommand('copy');
        } catch (e) {}
      }
      if (status) {
        status.className = copied ? 'save-status-banner is-ok' : 'save-status-banner is-info';
        status.textContent = copied ? 'コピーしました！' : '全選択しました。Ctrl+C（または長押し）でコピーしてください。';
        status.style.display = 'block';
      }
    });
  }

  function openConfirmModal({ title, htmlBody, message, okText, cancelText, danger = false, onConfirm }) {
    ensureModals();
    const modal = document.getElementById('save-slot-confirm-modal');
    const titleEl = document.getElementById('save-confirm-heading');
    const bodyEl = document.getElementById('save-confirm-body');
    const okBtn = document.getElementById('btn-save-confirm-ok');
    const cancelBtn = document.getElementById('btn-save-confirm-cancel');
    if (titleEl) {
      titleEl.innerHTML = danger
        ? `<i class="ph-bold ph-warning-octagon" style="color:#be123c; font-size:18px;"></i> <span>${escapeHtml(title || '確認')}</span>`
        : `<i class="ph-fill ph-question" style="color:#0284c7; font-size:18px;"></i> <span>${escapeHtml(title || '確認')}</span>`;
    }
    if (bodyEl) {
      if (htmlBody !== undefined) {
        bodyEl.innerHTML = htmlBody || '';
      } else if (message !== undefined) {
        const escaped = escapeHtml(String(message)).split('\n').join('<br>');
        bodyEl.innerHTML = `<div style="line-height:1.55;">${escaped}</div>`;
      } else {
        bodyEl.innerHTML = '';
      }
    }
    if (cancelBtn) {
      cancelBtn.textContent = cancelText || 'キャンセル';
    }
    if (okBtn) {
      okBtn.textContent = okText || '実行する';
      okBtn.style.background = danger ? 'linear-gradient(135deg, #f43f5e, #e11d48)' : '';
      okBtn.style.borderColor = danger ? '#881337' : '';
      okBtn.style.color = danger ? '#fff' : '';
    }
    confirmCallback = onConfirm || null;
    if (modal) modal.style.display = 'flex';
  }

  function closeConfirmModal() {
    confirmCallback = null;
    const modal = document.getElementById('save-slot-confirm-modal');
    if (modal) modal.style.display = 'none';
  }

  function openCopyTextModal({ title, text }) {
    ensureModals();
    const modal = document.getElementById('app-copy-text-modal');
    const titleEl = document.getElementById('app-copy-text-title');
    const area = document.getElementById('app-copy-text-area');
    const status = document.getElementById('app-copy-text-status');
    if (titleEl) titleEl.textContent = title || 'テキストをコピー';
    if (area) area.value = String(text || '');
    if (status) {
      status.style.display = 'none';
      status.textContent = '';
    }
    if (modal) modal.style.display = 'flex';
    if (area) {
      setTimeout(() => {
        try {
          area.focus();
          area.select();
        } catch (e) {}
      }, 30);
    }
  }

  function closeCopyTextModal() {
    const modal = document.getElementById('app-copy-text-modal');
    if (modal) modal.style.display = 'none';
  }

  function setTransferStatus(msg, kind = 'info') {
    const el = document.getElementById('save-transfer-status');
    if (!el) return;
    if (!msg) {
      el.style.display = 'none';
      el.textContent = '';
      return;
    }
    el.className = `save-status-banner is-${kind}`;
    el.textContent = msg;
    el.style.display = 'block';
  }

  function populateExportTargets(preferred) {
    const sel = document.getElementById('save-export-target');
    if (!sel) return;
    const summaries = getAllSlotSummaries();
    const opts = [];
    summaries.forEach(s => {
      if (s.isPlayable) {
        opts.push(`<option value="${s.slotNo}">スロット${s.slotNo}：${escapeHtml(s.companyName)}（${escapeHtml(s.monthStr)}）</option>`);
      } else {
        opts.push(`<option value="${s.slotNo}" disabled>スロット${s.slotNo}（空き）</option>`);
      }
    });
    opts.push(`<option value="full">全データ一括（全3スロット＋共通図鑑）</option>`);
    sel.innerHTML = opts.join('');

    if (preferred === 'full') {
      sel.value = 'full';
    } else if (preferred && summaries[safeSlotNo(preferred) - 1]?.isPlayable) {
      sel.value = String(safeSlotNo(preferred));
    } else {
      const active = summaries[getActiveSlot() - 1];
      const firstPlayable = summaries.find(s => s.isPlayable);
      sel.value = (active && active.isPlayable)
        ? String(active.slotNo)
        : (firstPlayable ? String(firstPlayable.slotNo) : 'full');
    }
  }

  function switchTransferTab(mode) {
    transferMode = (mode === 'import') ? 'import' : 'export';
    document.getElementById('tab-save-export')?.classList.toggle('is-active', transferMode === 'export');
    document.getElementById('tab-save-import')?.classList.toggle('is-active', transferMode === 'import');
    const exp = document.getElementById('save-panel-export');
    const imp = document.getElementById('save-panel-import');
    if (exp) exp.style.display = transferMode === 'export' ? 'block' : 'none';
    if (imp) imp.style.display = transferMode === 'import' ? 'block' : 'none';
    setTransferStatus('');
    if (transferMode === 'export') {
      populateExportTargets(exportTarget);
    }
  }

  function handleParsedImport(rawObj) {
    const parsed = parseImportData(rawObj);
    pendingImportPayload = parsed;
    if (parsed.kind === 'slot') {
      importTargetSlot = getFirstEmptySlot() || getActiveSlot();
    }
    setTransferStatus('データを検証しました。内容を確認して「読み込みを実行」を押してください。', 'ok');
    renderImportPreview();
  }

  function renderImportPreview() {
    const box = document.getElementById('save-import-preview');
    if (!box) return;
    if (!pendingImportPayload) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    const p = pendingImportPayload;
    if (p.kind === 'full') {
      const rows = [1, 2, 3].map(i => {
        const s = p.slots[i];
        if (!s) return `<div>・スロット${i}：（データなし）</div>`;
        const offLv = (s.company && typeof s.company.officeLevel === 'number') ? s.company.officeLevel : 0;
        const mStr = (deps && deps.formatCalendarMonth) ? deps.formatCalendarMonth(s.month || 1) : formatCalendarFallback(s.month || 1);
        return `<div>・スロット${i}：<strong>${escapeHtml(s.companyName || '焼飯不動産')}</strong>（Rank ${offLv + 1}・${escapeHtml(mStr)}・${(Number(s.funds) || 0).toFixed(1)}万）</div>`;
      }).join('');
      const metaCombos = (p.meta && p.meta.discovered && Array.isArray(p.meta.discovered.combos)) ? p.meta.discovered.combos.length : 0;
      const metaFurn = (p.meta && p.meta.discovered && Array.isArray(p.meta.discovered.furniture)) ? p.meta.discovered.furniture.length : 0;
      box.innerHTML = `
        <div class="save-preview-title">📦 全データバックアップ（${p.slotCount}スロット）</div>
        <div class="save-preview-detail">${rows}<div style="margin-top:4px; color:#475569;">図鑑統合：コンボ ${metaCombos}件・家具 ${metaFurn}件（既存記録は保持）</div></div>
        <div class="save-preview-warn">※ バックアップに含まれるスロットは上書きされます。</div>
        <button id="btn-save-apply-import" type="button" class="btn btn-primary save-action-btn" style="margin-top:8px;">
          <i class="ph-bold ph-check-circle"></i> 読み込みを実行
        </button>
      `;
    } else {
      const s = p.slotData;
      const offLv = (s.company && typeof s.company.officeLevel === 'number') ? s.company.officeLevel : 0;
      const mStr = (deps && deps.formatCalendarMonth) ? deps.formatCalendarMonth(s.month || 1) : formatCalendarFallback(s.month || 1);
      const diffB = getDifficultyBadgeInfo(s.difficulty || 'normal');
      const summaries = getAllSlotSummaries();
      const targetOpts = summaries.map(sm => {
        const label = sm.isPlayable
          ? `スロット${sm.slotNo}（上書き：${sm.companyName}）`
          : `スロット${sm.slotNo}（空き）`;
        return `<option value="${sm.slotNo}" ${sm.slotNo === importTargetSlot ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      }).join('');
      const targetBusy = Boolean(summaries[importTargetSlot - 1] && summaries[importTargetSlot - 1].isPlayable);

      box.innerHTML = `
        <div class="save-preview-title">🏠 ${escapeHtml(s.companyName || '焼飯不動産')}
          <span class="save-diff-chip" style="background:${diffB.bg}; color:${diffB.color}; border-color:${diffB.border};">${diffB.label}</span>
        </div>
        <div class="save-preview-detail">Rank ${offLv + 1} ／ ${escapeHtml(mStr)} ／ 総資産 ${(Number(s.funds) || 0).toFixed(1)}万 ／ 物件 ${Array.isArray(s.properties) ? s.properties.filter(x => x && !x.sold).length : 0}棟</div>
        <div class="save-field-label" style="margin-top:8px;">保存先スロット</div>
        <select id="save-import-target-slot" class="save-select">${targetOpts}</select>
        ${targetBusy ? '<div class="save-preview-warn">※ 選択中スロットの既存データは上書きされます（共通図鑑は保持）。</div>' : ''}
        <button id="btn-save-apply-import" type="button" class="btn btn-primary save-action-btn" style="margin-top:8px;">
          <i class="ph-bold ph-check-circle"></i> スロット${importTargetSlot}へ読み込み
        </button>
      `;

      box.querySelector('#save-import-target-slot')?.addEventListener('change', (e) => {
        importTargetSlot = safeSlotNo(e.target.value);
        renderImportPreview();
      });
    }

    box.style.display = 'block';
    box.querySelector('#btn-save-apply-import')?.addEventListener('click', () => {
      playTap();
      try {
        const res = applyImportData(pendingImportPayload, importTargetSlot);
        pendingImportPayload = null;
        renderImportPreview();
        const codeInput = document.getElementById('save-import-code-area');
        if (codeInput) codeInput.value = '';
        if (deps && typeof deps.onDataChanged === 'function') {
          deps.onDataChanged(res);
        }
        renderSlotsList();
        const okMsg = res.kind === 'full'
          ? `全データバックアップを読み込みました（${res.slotCount}スロット）。`
          : `スロット${res.targetSlot}へセーブデータを読み込みました！`;
        setTransferStatus(okMsg, 'ok');
        if (deps && typeof deps.showFloatingText === 'function') {
          deps.showFloatingText(okMsg, '#047857');
        }
      } catch (err) {
        setTransferStatus(err.message || '読み込みの適用に失敗しました。', 'error');
      }
    });
  }

  function renderSlotsList() {
    const listEl = document.getElementById('save-slots-list');
    const sharedBar = document.getElementById('save-slots-shared-bar');
    const headingEl = document.getElementById('save-slots-heading-text');
    if (!listEl) return;

    const headings = {
      continue: 'つづきから（スロット選択）',
      new: 'はじめから（保存先を選択）',
      manage: 'セーブデータ管理（全3スロット）'
    };
    if (headingEl) headingEl.textContent = headings[currentSlotsMode] || headings.continue;

    const rec = getSharedRecordCounts();
    if (sharedBar) {
      sharedBar.innerHTML = `<i class="ph-fill ph-book-open-text" style="color:#d97706;"></i> 共通図鑑（全スロット共有）：コンボ <strong>${rec.cFound}/${rec.cTotal}</strong>・家具 <strong>${rec.fFound}/${rec.fTotal}</strong>`;
    }

    const summaries = getAllSlotSummaries();
    listEl.innerHTML = summaries.map(s => {
      if (!s.isPlayable) {
        const subText = currentSlotsMode === 'manage'
          ? '空きスロット（タップして新規開始）'
          : '空きスロット — ここから新しく始める';
        return `
          <div class="save-slot-card is-empty" data-slot="${s.slotNo}" role="button" tabindex="0">
            <div class="save-slot-head">
              <span class="save-slot-num">SLOT ${s.slotNo}</span>
              <span class="save-slot-empty-tag">EMPTY</span>
            </div>
            <div class="save-slot-empty-body">
              <i class="ph-bold ph-plus-circle"></i>
              <span>${subText}</span>
            </div>
          </div>
        `;
      }

      const d = s.diffBadge;
      const crown = s.hasTrueCleared ? '🌟👑 ' : (s.hasCleared ? '👑 ' : '');
      const incHtml = s.netIncome !== null
        ? `<strong style="color:${s.netIncome >= 0 ? '#047857' : '#be123c'};">${s.netIncome >= 0 ? '+' : ''}${s.netIncome.toFixed(1)}万</strong>`
        : `<strong>—</strong>`;
      const actionLabel = currentSlotsMode === 'new' ? '上書きして開始' : 'このデータで続ける';
      const actionCls = currentSlotsMode === 'new' ? 'save-slot-go-btn is-overwrite' : 'save-slot-go-btn';

      return `
        <div class="save-slot-card ${s.isActive ? 'is-active' : ''}" data-slot="${s.slotNo}">
          <div class="save-slot-head">
            <div class="save-slot-head-left">
              <span class="save-slot-num">SLOT ${s.slotNo}</span>
              ${s.isActive ? '<span class="save-latest-pill">最新</span>' : ''}
              <span class="save-diff-chip" style="background:${d.bg}; color:${d.color}; border-color:${d.border};">${d.label}</span>
            </div>
            ${s.savedAtStr ? `<span class="save-time-str">${escapeHtml(s.savedAtStr)}</span>` : ''}
          </div>
          <div class="save-slot-title-row">
            <span class="save-slot-co-name">${crown}${escapeHtml(s.companyName)}</span>
            <span class="title-save-rank-badge">${escapeHtml(s.rankLabel)}</span>
          </div>
          <div class="save-slot-meta">${escapeHtml(s.monthStr)} ｜ 社員 ${s.staffCount}人 ｜ 所有 ${s.propCount}棟</div>
          <div class="save-slot-stats">
            <span>総資産 <strong>${s.funds.toFixed(1)}万</strong></span>
            <span>月収 ${incHtml}</span>
          </div>
          ${s.hasActiveBuild ? '<div class="title-save-resume-pill" style="margin-top:6px;"><i class="ph-fill ph-lightning"></i> <span>設計中の間取りデータあり</span></div>' : ''}
          <div class="save-slot-actions">
            <button type="button" class="btn ${actionCls}" data-slot-act="go" data-slot="${s.slotNo}">
              <i class="ph-fill ${currentSlotsMode === 'new' ? 'ph-arrow-counter-clockwise' : 'ph-play'}"></i> ${actionLabel}
            </button>
            <button type="button" class="btn btn-slate save-slot-sub-btn" data-slot-act="export" data-slot="${s.slotNo}" title="このスロットを書き出し">
              <i class="ph-bold ph-upload-simple"></i>
            </button>
            <button type="button" class="btn btn-slate save-slot-sub-btn is-del" data-slot-act="delete" data-slot="${s.slotNo}" title="このスロットを削除">
              <i class="ph-bold ph-trash"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.save-slot-card.is-empty').forEach(card => {
      const slotNo = safeSlotNo(card.getAttribute('data-slot'));
      const go = () => {
        playTap();
        closeSlotsModal();
        if (deps && typeof deps.onStartNewSlot === 'function') deps.onStartNewSlot(slotNo);
      };
      card.addEventListener('click', go);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
      });
    });

    listEl.querySelectorAll('[data-slot-act]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        playTap();
        const act = btn.getAttribute('data-slot-act');
        const slotNo = safeSlotNo(btn.getAttribute('data-slot'));
        const summary = getSlotSummary(slotNo);

        if (act === 'export') {
          openTransferModal({ mode: 'export', target: slotNo });
          return;
        }
        if (act === 'delete') {
          openConfirmModal({
            title: `スロット${slotNo}を削除しますか？`,
            htmlBody: `<div class="save-warn-box"><strong>${escapeHtml(summary.companyName)}</strong>（${escapeHtml(summary.monthStr)}）のデータを削除します。<br>※ 共通の図鑑・記録帳や他のスロットは残ります。<br><strong>この操作は取り消せません。</strong></div>`,
            okText: '削除する',
            danger: true,
            onConfirm: () => {
              deleteSlot(slotNo);
              if (deps && typeof deps.onDataChanged === 'function') deps.onDataChanged({ kind: 'delete', slotNo });
              renderSlotsList();
            }
          });
          return;
        }
        if (act === 'go') {
          if (currentSlotsMode === 'new') {
            openConfirmModal({
              title: `スロット${slotNo}を上書きしますか？`,
              htmlBody: `<div class="save-warn-box"><strong>${escapeHtml(summary.companyName)}</strong>（${escapeHtml(summary.monthStr)}）を消去して新しく始めます。<br>※ 共通の図鑑・記録帳とトロフィーは引き継がれます。</div>`,
              okText: '上書きして開始',
              danger: true,
              onConfirm: () => {
                closeSlotsModal();
                if (deps && typeof deps.onStartNewSlot === 'function') deps.onStartNewSlot(slotNo);
              }
            });
          } else {
            closeSlotsModal();
            if (deps && typeof deps.onLoadSlot === 'function') deps.onLoadSlot(slotNo);
          }
        }
      });
    });
  }

  function openSlotsModal(opts = {}) {
    initMigration();
    ensureModals();
    currentSlotsMode = opts.mode || 'continue';
    renderSlotsList();
    const modal = document.getElementById('save-slots-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeSlotsModal() {
    const modal = document.getElementById('save-slots-modal');
    if (modal) modal.style.display = 'none';
  }

  function openTransferModal(opts = {}) {
    initMigration();
    ensureModals();
    exportTarget = opts.target || getActiveSlot();
    pendingImportPayload = null;
    renderImportPreview();
    switchTransferTab(opts.mode === 'import' ? 'import' : 'export');
    const codeWrap = document.getElementById('save-export-code-wrap');
    if (codeWrap) codeWrap.style.display = 'none';
    const modal = document.getElementById('save-transfer-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeTransferModal() {
    const modal = document.getElementById('save-transfer-modal');
    if (modal) modal.style.display = 'none';
  }

  function init(config) {
    deps = config || {};
    initMigration();
    ensureModals();
  }

  global.DXSave = {
    LEGACY_SAVE_KEY,
    META_KEY,
    SLOT_COUNT,
    SLOT_KEYS,
    init,
    initMigration,
    loadMeta,
    saveMeta,
    getActiveSlot,
    setActiveSlot,
    readSlotRaw,
    writeSlotRaw,
    deleteSlot,
    isPlayableSaveObject,
    hasAnyPlayableSave,
    getFirstEmptySlot,
    getMostRecentSlot,
    getSlotSummary,
    getAllSlotSummaries,
    getSharedDiscovered,
    mergeDiscoveredIntoMeta,
    mergeTrophiesIntoMeta,
    getTrophies,
    setTrophy,
    getFreeBlueprints,
    saveFreeBlueprints,
    getDifficultyBadgeInfo,
    buildExportPayload,
    downloadExportJson,
    encodeTransferCode,
    decodeTransferCode,
    parseImportData,
    applyImportData,
    openSlotsModal,
    closeSlotsModal,
    openTransferModal,
    closeTransferModal,
    openConfirmModal,
    closeConfirmModal,
    openCopyTextModal,
    closeCopyTextModal
  };
})(window);
