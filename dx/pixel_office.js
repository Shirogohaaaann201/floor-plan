'use strict';
/**
 * pixel_office.js
 * Step B+: チラシ2.5D統一ジオラマオフィス（太壁・壁寄せスナップ・主役リンク強調版）
 * - 10x8 固定比率キャンパス内で Rank 1(4x4) -> Rank 5(10x8) へ拡張
 * - チラシ画像と同じ 2.5D 北壁・濃紺太壁・アルミサッシ窓＆外観でビジュアル統一
 * - 5大リンク家具（受付・社長机・書庫・物件棚・カレンダー/ボード）を主役サイズ化＆動的ディテール追加
 * - 実ピクセル計測に基づく壁寄せスナップ & 横向き脇役什器（_west / _east）配置
 */
(function (global) {
  const COLS = 10;
  const ROWS = 8;
  const GUIDE_STORAGE_KEY = 'floorplan_pixel_office_guides';

  const RANK_LAYOUTS = [
    // Rank 1 (officeLevel 0): 一人親方 4x4 自宅兼事務所
    {
      level: 0,
      c0: 3, r0: 2, cols: 4, rows: 4,
      floor: 'floor_room',
      wallBg: '#fef6e4',
      wallTopShade: '#f5e4c3',
      trimCol: '#b4845a',
      facadeStyle: 'home',
      facadeColor: '#e2e8f0',
      facadeTrim: '#64748b',
      extStyle: 'home_yard',
      boss: {
        deskSpr: 'off_desk_boss_0', charSpr: 'boss_0',
        rugSpr: 'off_boss_rug_warm', rugW: 1.72, rugH: 1.12,
        c: 5.42, r: 3.32, w: 1.50, h: 1.0, snap: 'east', seatFrac: 0.44
      },
      reception: {
        spr: 'off_counter_small', c: 3, r: 4.24, w: 1.50, h: 1.0, snap: 'west',
        doorC: 3.55, clientC: 3.52, clientR: 5.06, tagPos: 'top'
      },
      bookshelf: {
        spr: 'off_bookshelf_mid', c: 3, r: 2, w: 1.24, h: 1.08, snap: 'nw', northReach: 0.52
      },
      cabinet: {
        spr: 'off_cabinet_mid', c: 5.76, r: 2, w: 1.24, h: 1.08, snap: 'ne', northReach: 0.52
      },
      calendar: {
        spr: 'off_calendar_wide', c: 4.31, r: 2, w: 1.38, h: 0.72, isWallPanel: true,
        calRect: { x: 4 / 72, y: 12 / 36, w: 27 / 72, h: 17 / 36 }
      },
      trophySpot: { c: 4.08, mini: true },
      staffSlots: [],
      props: [
        { spr: 'furn_rug_foyer', c: 3.52, r: 5.08, w: 1.0, h: 0.92, isRug: true },
        { spr: 'off_plant_slim', c: 3, r: 2.94, w: 0.85, h: 0.88, snap: 'west' }
      ],
      competition: {
        spr: 'off_stand_east', c: 6.1, r: 5.02, w: 0.95, h: 0.95, snap: 'se', tagPos: 'bottom'
      },
      wallDecos: [],
      facadeWindows: [4.75, 5.75]
    },
    // Rank 2 (officeLevel 1): 地元事務所 6x5
    {
      level: 1,
      c0: 2, r0: 2, cols: 6, rows: 5,
      floor: 'floor_office_blue',
      wallBg: '#f1f5f9',
      wallTopShade: '#e2e8f0',
      trimCol: '#94a3b8',
      facadeStyle: 'office',
      facadeColor: '#e2e8f0',
      facadeTrim: '#475569',
      extStyle: 'street',
      boss: {
        deskSpr: 'off_desk_boss_1', charSpr: 'boss_1',
        rugSpr: 'off_boss_rug_blue', rugW: 1.82, rugH: 1.16,
        c: 6.28, r: 3.45, w: 1.60, h: 1.0, snap: 'east', seatFrac: 0.44
      },
      reception: {
        spr: 'off_counter', c: 2, r: 5.02, w: 2.0, h: 1.0, snap: 'west',
        doorC: 2.68, clientC: 2.62, clientR: 5.95, tagPos: 'top'
      },
      bookshelf: {
        spr: 'off_bookshelf_mid', c: 2, r: 2, w: 1.54, h: 1.08, snap: 'nw', northReach: 0.52
      },
      cabinet: {
        spr: 'off_cabinet_mid', c: 6.46, r: 2, w: 1.54, h: 1.08, snap: 'ne', northReach: 0.52
      },
      calendar: {
        spr: 'off_calendar_wide', c: 4.30, r: 2, w: 1.56, h: 0.72, isWallPanel: true,
        calRect: { x: 4 / 72, y: 12 / 36, w: 27 / 72, h: 17 / 36 }
      },
      trophySpot: { c: 5.88, w: 0.58 },
      staffSlots: [
        { c: 3.55, r: 3.55, w: 1.22, sprPrefix: 'off_desk_staff', seatFrac: 0.5 }
      ],
      props: [
        { spr: 'furn_rug_foyer', c: 2.62, r: 6.02, w: 1.0, h: 0.94, isRug: true },
        { spr: 'off_printer_west', c: 2, r: 3.20, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_water_east', c: 7, r: 4.72, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_meeting_set', c: 5.18, r: 5.88, w: 1.78, h: 0.94, snap: 'south' },
        { spr: 'off_plant_slim', c: 7, r: 6.0, w: 0.95, h: 0.95, snap: 'se' }
      ],
      competition: {
        spr: 'off_stand', c: 4.02, r: 6.0, w: 0.92, h: 0.92, snap: 'south', tagPos: 'top'
      },
      wallDecos: [
        { type: 'window', c: 3.60, w: 0.66 },
        { spr: 'wall_clock', c: 5.88, w: 0.56 }
      ],
      facadeWindows: [4.2, 5.4, 6.6]
    },
    // Rank 3 (officeLevel 2): 駅前オフィス 8x6（石目来客ロビー＆木枠すりガラス仕切り）
    {
      level: 2,
      c0: 1, r0: 1, cols: 8, rows: 6,
      floor: 'floor_office_blue',
      lobbyFloor: 'floor_office_lobby',
      lobbyEdgeRow: 5.05,
      lobbyTrimColor: '#94a3b8',
      wallBg: '#eef2f6',
      wallTopShade: '#dde5ee',
      trimCol: '#64748b',
      facadeStyle: 'office',
      facadeColor: '#cbd5e1',
      facadeTrim: '#475569',
      extStyle: 'plaza',
      boss: {
        deskSpr: 'off_desk_boss_1_wide', charSpr: 'boss_1',
        rugSpr: 'off_boss_rug_blue', rugW: 2.15, rugH: 1.18,
        c: 6.85, r: 2.58, w: 2.0, h: 1.0, snap: 'east', seatFrac: 0.40
      },
      reception: {
        spr: 'off_counter_wide', c: 1, r: 4.72, w: 2.95, h: 1.0, snap: 'west',
        doorC: 2.05, clientC: 2.02, clientR: 5.92, tagPos: 'top'
      },
      bookshelf: {
        spr: 'off_bookshelf_wide', c: 1, r: 1, w: 2.0, h: 1.10, snap: 'nw', northReach: 0.52
      },
      cabinet: {
        spr: 'off_cabinet_wide', c: 7, r: 1, w: 2.0, h: 1.10, snap: 'ne', northReach: 0.52
      },
      calendar: {
        spr: 'off_whiteboard_stand_mid', c: 3.92, r: 1, w: 2.16, h: 0.94, isStanding: true, northReach: 0.62,
        calRect: { x: 9 / 96, y: 11 / 44, w: 30 / 96, h: 18 / 44 }
      },
      trophySpot: { c: 6.18, w: 0.72 },
      staffSlots: [
        { c: 2.12, r: 3.12, w: 1.54, sprPrefix: 'off_desk_staff_mid', seatFrac: 0.38 },
        { c: 4.10, r: 3.12, w: 1.54, sprPrefix: 'off_desk_staff_mid', seatFrac: 0.38 }
      ],
      props: [
        { spr: 'furn_rug_foyer', c: 2.02, r: 6.0, w: 1.05, h: 0.96, isRug: true },
        { spr: 'off_lounge_rug', c: 5.56, r: 5.38, w: 2.34, h: 1.48, isRug: true },
        { spr: 'off_printer_west', c: 1, r: 2.08, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_locker_west', c: 1, r: 3.12, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_water_east', c: 8, r: 3.74, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_part_planter_h', c: 5.20, r: 4.76, w: 0.92, h: 0.56 },
        { spr: 'off_part_wood_h', c: 6.12, r: 4.80, w: 1.98, h: 0.52 },
        { spr: 'off_part_planter_h', c: 8.10, r: 4.76, w: 0.85, h: 0.56, snap: 'east' },
        { spr: 'furn_sofa_v_west', c: 5.78, r: 5.32, w: 0.90, h: 1.56 },
        { spr: 'off_lounge_table_v', c: 6.25, r: 5.32, w: 0.95, h: 1.56 },
        { spr: 'furn_sofa_v_east', c: 6.76, r: 5.32, w: 0.90, h: 1.56 },
        { spr: 'off_plant_slim', c: 8, r: 6.0, w: 0.92, h: 0.92, snap: 'se' }
      ],
      competition: {
        spr: 'off_stand', c: 4.30, r: 6.0, w: 0.92, h: 0.92, snap: 'south', tagPos: 'top'
      },
      wallDecos: [
        { type: 'window', c: 3.10, w: 0.76 },
        { type: 'window', c: 6.18, w: 0.76 }
      ],
      facadeWindows: [3.6, 4.9, 6.2, 7.5]
    },
    // Rank 4 (officeLevel 3): 本格スタジオ 9x7（石目ロビー＆クリアガラス＋ゲート柱仕切り）
    {
      level: 3,
      c0: 0, r0: 1, cols: 9, rows: 7,
      floor: 'floor_office_studio',
      lobbyFloor: 'floor_office_lobby',
      lobbyEdgeRow: 5.82,
      lobbyTrimColor: '#64748b',
      wallBg: '#f8fafc',
      wallTopShade: '#e2e8f0',
      trimCol: '#1e293b',
      facadeStyle: 'studio',
      facadeColor: '#94a3b8',
      facadeTrim: '#1e293b',
      extStyle: 'city_terrace',
      boss: {
        deskSpr: 'off_desk_boss_2', charSpr: 'boss_2',
        rugSpr: 'off_boss_rug_exec', rugW: 2.26, rugH: 1.20,
        c: 5.45, r: 2.40, w: 2.08, h: 1.0, seatFrac: 0.50
      },
      reception: {
        spr: 'off_counter_l', c: 0, r: 5.84, w: 2.12, h: 2.12, snap: 'sw', isLShape: true,
        doorC: 1.18, clientC: 1.10, clientR: 6.92, tagPos: 'top', tagXOffset: 1.06
      },
      bookshelf: {
        spr: 'off_bookshelf_wide', c: 0, r: 1, w: 2.04, h: 1.10, snap: 'nw', northReach: 0.52
      },
      cabinet: {
        spr: 'off_cabinet_wide', c: 6.96, r: 1, w: 2.04, h: 1.10, snap: 'ne', northReach: 0.52
      },
      calendar: {
        spr: 'off_whiteboard_stand_pro', c: 3.22, r: 1, w: 2.50, h: 0.96, isStanding: true, northReach: 0.60,
        calRect: { x: 9 / 108, y: 12 / 48, w: 32 / 108, h: 20 / 48 }
      },
      trophySpot: { c: 5.78, w: 0.52 },
      staffSlots: [
        { c: 1.94, r: 3.66, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_west', facing: 'east', seatFrac: 0.20, deskFrac: 0.68 },
        { c: 3.11, r: 3.66, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_east', facing: 'west', seatFrac: 0.80, deskFrac: 0.32 },
        { c: 5.56, r: 3.66, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_east', facing: 'west', seatFrac: 0.80, deskFrac: 0.32 }
      ],
      props: [
        { spr: 'furn_rug_foyer', c: 1.10, r: 7.0, w: 1.0, h: 0.94, isRug: true },
        { spr: 'off_lounge_rug', c: 5.24, r: 6.12, w: 2.52, h: 1.72, isRug: true },
        { spr: 'off_locker_west', c: 0, r: 2.32, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_draft_table', c: 1.18, r: 2.34, w: 1.88, h: 0.92 },
        { spr: 'off_printer_west', c: 0, r: 3.84, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_plant_slim', c: 8, r: 2.30, w: 0.95, h: 0.95, snap: 'east' },
        { spr: 'off_water_east', c: 8, r: 3.74, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_shelf_sample_east', c: 8, r: 4.66, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_gate_post', c: 2.22, r: 5.46, w: 0.42, h: 0.62 },
        { spr: 'off_gate_post', c: 3.92, r: 5.46, w: 0.42, h: 0.62 },
        { spr: 'off_part_planter_h', c: 4.34, r: 5.48, w: 0.92, h: 0.56 },
        { spr: 'off_part_glass_h', c: 5.26, r: 5.52, w: 1.98, h: 0.52 },
        { spr: 'off_part_glass_h', c: 7.22, r: 5.52, w: 1.72, h: 0.52, snap: 'east' },
        { spr: 'furn_sofa_v_west', c: 5.52, r: 6.12, w: 0.92, h: 1.70 },
        { spr: 'off_lounge_table_v', c: 6.02, r: 6.12, w: 0.96, h: 1.70 },
        { spr: 'furn_sofa_v_east', c: 6.56, r: 6.12, w: 0.92, h: 1.70 },
        { spr: 'off_plant_slim', c: 8, r: 7.0, w: 0.92, h: 0.92, snap: 'se' }
      ],
      competition: {
        spr: 'off_stand', c: 3.12, r: 7.0, w: 0.92, h: 0.92, snap: 'south', tagPos: 'top'
      },
      wallDecos: [
        { type: 'window_city', c: 2.15, w: 0.88 },
        { spr: 'wall_clock', c: 5.78, w: 0.52 },
        { type: 'window_city', c: 6.32, w: 0.62 }
      ],
      facadeWindows: [2.8, 4.1, 5.5, 6.9]
    },
    // Rank 5 (officeLevel 4): 本社自社ビル 10x8（案A：右奥オープン社長コーナー＋左2x2チーム執務＋大理石ロビー）
    {
      level: 4,
      c0: 0, r0: 0, cols: 10, rows: 8,
      floor: 'floor_office_studio',
      lobbyFloor: 'floor_office_marble',
      lobbyEdgeRow: 5.68,
      lobbyTrimColor: '#cbd5e1',
      wallBg: '#f8fafc',
      wallTopShade: '#e2e8f0',
      trimCol: '#b45309',
      facadeStyle: 'hq',
      facadeColor: '#cbd5e1',
      facadeTrim: '#1e293b',
      extStyle: 'hq',
      boss: {
        deskSpr: 'off_desk_boss_2', charSpr: 'boss_2',
        rugSpr: 'off_boss_rug_exec', rugW: 2.34, rugH: 1.24,
        c: 6.50, r: 2.26, w: 2.10, h: 1.0, seatFrac: 0.50
      },
      reception: {
        spr: 'off_counter_l', c: 0, r: 5.84, w: 2.12, h: 2.12, snap: 'sw', isLShape: true,
        doorC: 1.18, clientC: 1.10, clientR: 6.92, tagPos: 'top', tagXOffset: 1.06
      },
      bookshelf: {
        spr: 'off_bookshelf_wide', c: 0, r: 0, w: 2.08, h: 1.12, snap: 'nw', northReach: 0.52
      },
      cabinet: {
        spr: 'off_cabinet_wide', c: 7.92, r: 0, w: 2.08, h: 1.12, snap: 'ne', northReach: 0.52
      },
      calendar: {
        spr: 'off_whiteboard_stand_pro', c: 3.74, r: 0, w: 2.52, h: 0.96, isStanding: true, northReach: 0.60,
        calRect: { x: 9 / 108, y: 12 / 48, w: 32 / 108, h: 20 / 48 }
      },
      trophySpot: { c: 6.32, w: 0.72 },
      staffSlots: [
        { c: 1.80, r: 2.34, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_west', facing: 'east', seatFrac: 0.20, deskFrac: 0.68 },
        { c: 2.97, r: 2.34, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_east', facing: 'west', seatFrac: 0.80, deskFrac: 0.32 },
        { c: 1.80, r: 3.62, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_west', facing: 'east', seatFrac: 0.20, deskFrac: 0.68 },
        { c: 2.97, r: 3.62, w: 1.25, h: 1.333, sprPrefix: 'off_desk_staff_v_east', facing: 'west', seatFrac: 0.80, deskFrac: 0.32 }
      ],
      props: [
        { spr: 'furn_rug_foyer', c: 1.10, r: 7.0, w: 1.0, h: 0.94, isRug: true },
        { spr: 'off_lounge_rug', c: 5.92, r: 6.04, w: 2.66, h: 1.80, isRug: true },
        { spr: 'off_locker_west', c: 0, r: 1.48, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_draft_table', c: 1.18, r: 1.38, w: 1.94, h: 0.88 },
        { spr: 'off_printer_west', c: 0, r: 2.82, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_shelf_sample_west', c: 0, r: 4.10, w: 1.0, h: 1.0, snap: 'west' },
        { spr: 'off_part_glass_v', c: 5.56, r: 1.72, w: 0.42, h: 1.68 },
        { spr: 'off_part_planter_v', c: 5.54, r: 3.44, w: 0.46, h: 0.92 },
        { spr: 'off_meeting_set', c: 6.60, r: 3.96, w: 1.90, h: 0.90 },
        { spr: 'off_server_east', c: 9, r: 1.50, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_water_east', c: 9, r: 2.82, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_shelf_sample_east', c: 9, r: 4.10, w: 1.0, h: 1.0, snap: 'east' },
        { spr: 'off_gate_post', c: 2.26, r: 5.38, w: 0.42, h: 0.62 },
        { spr: 'off_gate_post', c: 4.36, r: 5.38, w: 0.42, h: 0.62 },
        { spr: 'off_part_planter_h', c: 4.78, r: 5.36, w: 0.94, h: 0.58 },
        { spr: 'off_part_glass_h', c: 5.72, r: 5.40, w: 2.04, h: 0.52 },
        { spr: 'off_part_glass_h', c: 7.74, r: 5.40, w: 2.18, h: 0.52, snap: 'east' },
        { spr: 'furn_sofa_v_west', c: 6.24, r: 6.06, w: 0.94, h: 1.76 },
        { spr: 'off_lounge_table_v', c: 6.76, r: 6.06, w: 0.98, h: 1.76 },
        { spr: 'furn_sofa_v_east', c: 7.32, r: 6.06, w: 0.94, h: 1.76 },
        { spr: 'off_plant_slim', c: 9, r: 7.0, w: 0.92, h: 0.92, snap: 'se' }
      ],
      competition: {
        spr: 'off_stand', c: 3.22, r: 7.0, w: 0.92, h: 0.92, snap: 'south', tagPos: 'top'
      },
      wallDecos: [
        { type: 'window_city', c: 2.18, w: 0.78 },
        { spr: 'wall_clock', c: 3.02, w: 0.68 },
        { spr: 'wall_art_2', c: 6.32, w: 0.72 },
        { type: 'window_city', c: 7.08, w: 0.78 }
      ],
      facadeWindows: [2.8, 4.1, 4.9, 6.2, 7.6]
    }
  ];

  const SKILL_TO_STAFF_SPR = {
    broker: 'staff_field',
    plumber: 'staff_field',
    recycle: 'staff_field',
    space_designer: 'staff_design',
    storage_master: 'staff_design',
    hand_refresh: 'staff_design',
    negotiator: 'staff_sales',
    listener: 'staff_sales',
    concierge: 'staff_sales',
    loan_negotiator: 'staff_finance',
    property_manager: 'staff_finance'
  };

  function getClientCharPrefix(client) {
    if (global.PixelRenderer && typeof global.PixelRenderer.resolveClientActors === 'function') {
      const resolved = global.PixelRenderer.resolveClientActors({ client });
      if (resolved && Array.isArray(resolved.actors) && resolved.actors[0]) {
        return resolved.actors[0];
      }
    }
    return 'char_casual_blue';
  }

  function loadGuideSetting() {
    try {
      const v = localStorage.getItem(GUIDE_STORAGE_KEY);
      return v === null ? true : v === '1';
    } catch (e) {
      return true;
    }
  }

  let guidesEnabled = loadGuideSetting();
  let initialized = false;
  let rafId = null;
  let lastDrawAt = 0;
  let canvasEl = null;
  let logicalW = 360;
  let logicalH = 320;
  let viewW = 360;
  let viewH = 320;
  let officeOriginX = 0;
  let officeOriginY = 0;
  let cellSize = 36;
  let hoverTargetId = null;
  let hitHotspots = [];
  let hitStaffBoxes = [];
  let activeBubble = null;
  let bubbleTapCounts = {};
  const spriteBoundsCache = new Map();

  // 社長の空き床タップ＆各アクション先への移動状態（office interactive画面のみ）
  const BOSS_WALK_STEP = 0.25;
  const BOSS_WALK_SPEED = 3.2;
  const BOSS_ACTION_SPEED = 5.4;
  const BOSS_IDLE_RETURN_MS = 7500;
  const BOSS_WALK_CYCLE = [1, 0, 2, 0];
  let bossWalk = {
    level: -1,
    mode: 'desk', // 'desk' | 'walking' | 'standing' | 'returning'
    col: 0,
    row: 0,
    dir: 'down',
    standFacing: 'down',
    speed: BOSS_WALK_SPEED,
    path: [],
    lastMoveAt: 0,
    standUntil: 0,
    ripple: null, // { col, row, startedAt, color }
    pendingAction: null // { kind: 'hotspot'|'staff', id, box?, facePt?, destCol, destRow, isReturnToDesk? }
  };
  let lastOfficeNav = null;

  function resetBossWalk(level = -1) {
    bossWalk.level = level;
    bossWalk.mode = 'desk';
    bossWalk.path = [];
    bossWalk.dir = 'down';
    bossWalk.standFacing = 'down';
    bossWalk.speed = BOSS_WALK_SPEED;
    bossWalk.lastMoveAt = 0;
    bossWalk.standUntil = 0;
    bossWalk.ripple = null;
    bossWalk.pendingAction = null;
  }

  function facingFromDelta(dx, dy, fallback = 'down') {
    if (Math.hypot(dx, dy) < 0.05) return fallback;
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
    return dy >= 0 ? 'down' : 'up';
  }

  function buildNavGrid(nav) {
    const { minC, maxC, minR, maxR, obstacles } = nav;
    const colsN = Math.max(1, Math.floor((maxC - minC) / BOSS_WALK_STEP) + 1);
    const rowsN = Math.max(1, Math.floor((maxR - minR) / BOSS_WALK_STEP) + 1);
    const blocked = new Uint8Array(colsN * rowsN);
    for (let ir = 0; ir < rowsN; ir++) {
      const r = minR + ir * BOSS_WALK_STEP;
      for (let ic = 0; ic < colsN; ic++) {
        const c = minC + ic * BOSS_WALK_STEP;
        for (let i = 0; i < obstacles.length; i++) {
          const o = obstacles[i];
          if (c >= o.c0 && c <= o.c1 && r >= o.r0 && r <= o.r1) {
            blocked[ir * colsN + ic] = 1;
            break;
          }
        }
      }
    }
    return { colsN, rowsN, minC, minR, blocked };
  }

  function findNearestWalkableCell(grid, targetC, targetR, maxRadiusCells = 1.5, preferFn = null) {
    const baseC = Math.max(0, Math.min(grid.colsN - 1, Math.round((targetC - grid.minC) / BOSS_WALK_STEP)));
    const baseR = Math.max(0, Math.min(grid.rowsN - 1, Math.round((targetR - grid.minR) / BOSS_WALK_STEP)));
    if (!grid.blocked[baseR * grid.colsN + baseC]) {
      return { ic: baseC, ir: baseR };
    }
    const maxStep = Math.ceil(maxRadiusCells / BOSS_WALK_STEP);
    let best = null;
    let bestScore = Infinity;
    for (let dr = -maxStep; dr <= maxStep; dr++) {
      for (let dc = -maxStep; dc <= maxStep; dc++) {
        const ic = baseC + dc;
        const ir = baseR + dr;
        if (ic < 0 || ir < 0 || ic >= grid.colsN || ir >= grid.rowsN) continue;
        if (grid.blocked[ir * grid.colsN + ic]) continue;
        const dist = Math.hypot(dc * BOSS_WALK_STEP, dr * BOSS_WALK_STEP);
        if (dist > maxRadiusCells) continue;
        const score = dist + (preferFn ? preferFn(grid.minC + ic * BOSS_WALK_STEP, grid.minR + ir * BOSS_WALK_STEP) : 0);
        if (score < bestScore) {
          bestScore = score;
          best = { ic, ir };
        }
      }
    }
    return best;
  }

  function resolveDeskExit(grid, nav) {
    const h = nav.exitHint;
    const cell = findNearestWalkableCell(
      grid,
      h.leftExitC,
      h.midDeskR,
      1.8,
      (wc, wr) => Math.hypot(wc - h.seatC, wr - h.exitR) * 0.15
    );
    if (!cell) return { col: h.seatC, row: h.exitR };
    return {
      col: grid.minC + cell.ic * BOSS_WALK_STEP,
      row: grid.minR + cell.ir * BOSS_WALK_STEP
    };
  }

  function findBossPath(nav, startC, startR, goalC, goalR, maxGoalSnap = 1.25, gridOverride = null) {
    const grid = gridOverride || buildNavGrid(nav);
    const startCell = findNearestWalkableCell(grid, startC, startR, 1.5);
    const goalCell = findNearestWalkableCell(grid, goalC, goalR, maxGoalSnap);
    if (!startCell || !goalCell) return null;
    if (startCell.ic === goalCell.ic && startCell.ir === goalCell.ir) {
      return [{ col: grid.minC + goalCell.ic * BOSS_WALK_STEP, row: grid.minR + goalCell.ir * BOSS_WALK_STEP }];
    }
    const total = grid.colsN * grid.rowsN;
    const startIdx = startCell.ir * grid.colsN + startCell.ic;
    const goalIdx = goalCell.ir * grid.colsN + goalCell.ic;
    const visited = new Uint8Array(total);
    const prev = new Int32Array(total).fill(-1);
    const queue = new Int32Array(total);
    let qh = 0;
    let qt = 0;
    visited[startIdx] = 1;
    queue[qt++] = startIdx;
    const dirs = [1, 0, -1, 0, 0, 1, 0, -1];
    let found = false;
    while (qh < qt) {
      const cur = queue[qh++];
      if (cur === goalIdx) {
        found = true;
        break;
      }
      const cr = Math.floor(cur / grid.colsN);
      const cc = cur - cr * grid.colsN;
      for (let d = 0; d < 8; d += 2) {
        const nc = cc + dirs[d];
        const nr = cr + dirs[d + 1];
        if (nc < 0 || nr < 0 || nc >= grid.colsN || nr >= grid.rowsN) continue;
        const nIdx = nr * grid.colsN + nc;
        if (visited[nIdx] || grid.blocked[nIdx]) continue;
        visited[nIdx] = 1;
        prev[nIdx] = cur;
        queue[qt++] = nIdx;
      }
    }
    if (!found) return null;
    const rev = [];
    for (let idx = goalIdx; idx !== -1 && idx !== startIdx; idx = prev[idx]) {
      const ir = Math.floor(idx / grid.colsN);
      const ic = idx - ir * grid.colsN;
      rev.push({ col: grid.minC + ic * BOSS_WALK_STEP, row: grid.minR + ir * BOSS_WALK_STEP });
    }
    rev.reverse();
    // 同一直線上の不要な中間点を間引く
    if (rev.length <= 2) return rev;
    const simplified = [];
    for (let i = 0; i < rev.length; i++) {
      if (i === 0 || i === rev.length - 1) {
        simplified.push(rev[i]);
        continue;
      }
      const a = simplified[simplified.length - 1];
      const b = rev[i];
      const c = rev[i + 1];
      const sameX = Math.abs(a.col - b.col) < 0.01 && Math.abs(b.col - c.col) < 0.01;
      const sameY = Math.abs(a.row - b.row) < 0.01 && Math.abs(b.row - c.row) < 0.01;
      if (!sameX && !sameY) simplified.push(b);
    }
    return simplified;
  }

  function advanceBossWalk(now) {
    if (bossWalk.ripple && now - bossWalk.ripple.startedAt > 520) {
      bossWalk.ripple = null;
    }
    if (bossWalk.mode === 'desk') return;
    if (bossWalk.mode === 'standing') {
      if (now >= bossWalk.standUntil) {
        if (!lastOfficeNav) {
          resetBossWalk(bossWalk.level);
          return;
        }
        const grid = buildNavGrid(lastOfficeNav);
        const exit = resolveDeskExit(grid, lastOfficeNav);
        const retPath = findBossPath(lastOfficeNav, bossWalk.col, bossWalk.row, exit.col, exit.row, 1.5, grid);
        if (!retPath || retPath.length === 0) {
          resetBossWalk(bossWalk.level);
          return;
        }
        bossWalk.mode = 'returning';
        bossWalk.path = retPath;
        bossWalk.lastMoveAt = now;
      }
      return;
    }
    const dt = bossWalk.lastMoveAt ? Math.min(0.12, Math.max(0, (now - bossWalk.lastMoveAt) / 1000)) : 0;
    bossWalk.lastMoveAt = now;
    let budget = (bossWalk.speed || BOSS_WALK_SPEED) * dt;
    while (budget > 0 && bossWalk.path.length > 0) {
      const next = bossWalk.path[0];
      const dx = next.col - bossWalk.col;
      const dy = next.row - bossWalk.row;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0.001) {
        bossWalk.path.shift();
        continue;
      }
      bossWalk.dir = facingFromDelta(dx, dy, bossWalk.dir);
      if (dist <= budget) {
        bossWalk.col = next.col;
        bossWalk.row = next.row;
        bossWalk.path.shift();
        budget -= dist;
      } else {
        bossWalk.col += (dx / dist) * budget;
        bossWalk.row += (dy / dist) * budget;
        budget = 0;
      }
    }
    if (bossWalk.path.length === 0) {
      const act = bossWalk.pendingAction;
      bossWalk.pendingAction = null;
      if (bossWalk.mode === 'returning') {
        resetBossWalk(bossWalk.level);
        if (act && act.kind === 'hotspot') {
          setTimeout(() => { if (isOfficeScreenVisible()) triggerHotspot(act.id); }, 0);
        }
      } else {
        bossWalk.mode = 'standing';
        bossWalk.speed = BOSS_WALK_SPEED;
        bossWalk.standFacing = act && act.facePt
          ? facingFromDelta(act.facePt.col - bossWalk.col, act.facePt.row - bossWalk.row, act.fallbackFacing || 'down')
          : 'down';
        bossWalk.dir = bossWalk.standFacing;
        bossWalk.standUntil = now + BOSS_IDLE_RETURN_MS;
        if (act) {
          if (act.kind === 'staff' && act.box) {
            showStaffBubble(act.box, now);
          } else if (act.kind === 'hotspot') {
            setTimeout(() => { if (isOfficeScreenVisible()) triggerHotspot(act.id); }, 0);
          }
        }
      }
    }
  }

  function tryStartBossWalk(px, py) {
    if (!lastOfficeNav) return false;
    const { floorPx, cs, oy } = lastOfficeNav;
    if (px < floorPx.x0 || px > floorPx.x1 || py < floorPx.y0 || py > floorPx.y1) return false;
    const targetCol = px / cs;
    const targetRow = (py - oy) / cs;
    const grid = buildNavGrid(lastOfficeNav);
    const startPt = bossWalk.mode === 'desk'
      ? resolveDeskExit(grid, lastOfficeNav)
      : { col: bossWalk.col, row: bossWalk.row };
    const path = findBossPath(lastOfficeNav, startPt.col, startPt.row, targetCol, targetRow, 1.0, grid);
    if (!path || path.length === 0) return false;
    const endPt = path[path.length - 1];
    const now = performance.now();
    if (bossWalk.mode === 'desk') {
      bossWalk.col = startPt.col;
      bossWalk.row = startPt.row;
    }
    bossWalk.mode = 'walking';
    bossWalk.speed = BOSS_WALK_SPEED;
    bossWalk.standFacing = 'down';
    bossWalk.pendingAction = null;
    bossWalk.path = path;
    bossWalk.lastMoveAt = now;
    bossWalk.standUntil = 0;
    bossWalk.ripple = { col: endPt.col, row: endPt.row, startedAt: now, color: '#d97706' };
    return true;
  }

  function isActionTutorialBlocked(id) {
    const tutPhase = (typeof GameState !== 'undefined' && GameState && GameState.tutorialPhase) ? GameState.tutorialPhase : 'done';
    if (tutPhase === 'start_home' && id !== 'reception') return true;
    if (tutPhase === 'home_advance_month' && id !== 'calendar') return true;
    return false;
  }

  function executePendingActionNow(act) {
    if (!act) return;
    const now = performance.now();
    bossWalk.pendingAction = null;
    bossWalk.path = [];
    if (act.isReturnToDesk) {
      resetBossWalk(bossWalk.level);
    } else if (typeof act.destCol === 'number' && typeof act.destRow === 'number') {
      bossWalk.mode = 'standing';
      bossWalk.col = act.destCol;
      bossWalk.row = act.destRow;
      bossWalk.speed = BOSS_WALK_SPEED;
      bossWalk.standFacing = act.facePt
        ? facingFromDelta(act.facePt.col - act.destCol, act.facePt.row - act.destRow, act.fallbackFacing || 'down')
        : 'down';
      bossWalk.dir = bossWalk.standFacing;
      bossWalk.standUntil = now + BOSS_IDLE_RETURN_MS;
    }
    if (act.kind === 'staff' && act.box) {
      showStaffBubble(act.box, now);
      renderOffice(now);
    } else if (act.kind === 'hotspot') {
      renderOffice(now);
      triggerHotspot(act.id);
    }
  }

  function dispatchBossAction(kind, id, box = null) {
    // チュートリアル中の誤タップ警告は即表示
    if (kind === 'hotspot' && isActionTutorialBlocked(id)) {
      activeBubble = null;
      triggerHotspot(id);
      return;
    }
    // 同じ目的地へ移動中にもう一度タップしたら即実行（連打・慣れたプレイヤー配慮）
    if (bossWalk.pendingAction && bossWalk.pendingAction.kind === kind && bossWalk.pendingAction.id === id) {
      executePendingActionNow(bossWalk.pendingAction);
      return;
    }
    // 社長机：すでに着席していれば即オープン、離席中なら戻ってからオープン
    if (kind === 'hotspot' && id === 'boss' && bossWalk.mode === 'desk') {
      activeBubble = null;
      triggerHotspot('boss');
      return;
    }
    if (!lastOfficeNav) {
      if (kind === 'staff' && box) {
        showStaffBubble(box, performance.now());
        renderOffice(performance.now());
      } else {
        activeBubble = null;
        triggerHotspot(id);
      }
      return;
    }

    const now = performance.now();
    const grid = buildNavGrid(lastOfficeNav);
    const startPt = bossWalk.mode === 'desk'
      ? resolveDeskExit(grid, lastOfficeNav)
      : { col: bossWalk.col, row: bossWalk.row };

    if (kind === 'hotspot' && id === 'boss') {
      const exit = resolveDeskExit(grid, lastOfficeNav);
      const retPath = findBossPath(lastOfficeNav, startPt.col, startPt.row, exit.col, exit.row, 1.5, grid);
      if (!retPath || retPath.length === 0) {
        resetBossWalk(bossWalk.level);
        activeBubble = null;
        triggerHotspot('boss');
        return;
      }
      if (typeof initAudio === 'function') initAudio();
      if (typeof playSound === 'function') playSound('tap');
      activeBubble = null;
      bossWalk.mode = 'returning';
      bossWalk.speed = BOSS_ACTION_SPEED;
      bossWalk.path = retPath;
      bossWalk.lastMoveAt = now;
      bossWalk.pendingAction = { kind: 'hotspot', id: 'boss', isReturnToDesk: true };
      bossWalk.ripple = { col: exit.col, row: exit.row, startedAt: now, color: '#d97706' };
      renderOffice(now);
      return;
    }

    const spot = kind === 'staff'
      ? (lastOfficeNav.staffSpots && lastOfficeNav.staffSpots[id])
      : (lastOfficeNav.hotspotSpots && lastOfficeNav.hotspotSpots[id]);

    if (!spot) {
      if (kind === 'staff' && box) {
        showStaffBubble(box, now);
        renderOffice(now);
      } else {
        activeBubble = null;
        triggerHotspot(id);
      }
      return;
    }

    const path = findBossPath(lastOfficeNav, startPt.col, startPt.row, spot.col, spot.row, 1.8, grid);
    if (!path || path.length === 0) {
      if (kind === 'staff' && box) {
        showStaffBubble(box, now);
        renderOffice(now);
      } else {
        activeBubble = null;
        triggerHotspot(id);
      }
      return;
    }

    const endPt = path[path.length - 1];
    const distLeft = Math.hypot(endPt.col - startPt.col, endPt.row - startPt.row);
    if (typeof initAudio === 'function') initAudio();
    if (typeof playSound === 'function') playSound('tap');
    activeBubble = null;
    if (bossWalk.mode === 'desk') {
      bossWalk.col = startPt.col;
      bossWalk.row = startPt.row;
    }
    const act = {
      kind,
      id,
      box,
      facePt: spot.facePt,
      fallbackFacing: spot.fallbackFacing || 'down',
      destCol: endPt.col,
      destRow: endPt.row
    };
    // すでに目の前に立っているなら移動待ちせず即実行
    if (bossWalk.mode !== 'desk' && distLeft < 0.20) {
      executePendingActionNow(act);
      return;
    }
    bossWalk.mode = 'walking';
    bossWalk.speed = BOSS_ACTION_SPEED;
    bossWalk.path = path;
    bossWalk.lastMoveAt = now;
    bossWalk.standUntil = 0;
    bossWalk.pendingAction = act;
    bossWalk.ripple = { col: endPt.col, row: endPt.row, startedAt: now, color: '#0284c7' };
    renderOffice(now);
  }

  // 将来の全画面「時間帯切替」対応用の受け口（Phase 1 は昼トーン統一）
  const ENV_THEMES = {
    day: {
      id: 'day',
      windowStyle: 'day',
      lampGlowAlpha: 0.09,
      lampGlowColor: 'rgba(254,240,138,0.22)',
      desatOverlay: 'rgba(248, 250, 252, 0.14)',
      ambientOverlay: null
    }
  };
  function resolveEnvTheme() {
    return ENV_THEMES.day;
  }

  // 季節判定（北壁カレンダー monthInYear と自動連動）
  const SEASON_DEFS = {
    spring: {
      id: 'spring',
      baseBg: '#dfeee2',
      lawnA: '#b8efc0',
      lawnB: '#a4e6b1',
      hedgeOut: '#15803d',
      hedgeMid: '#22c55e',
      hedgeHi: '#86efac',
      pavingTint: 'rgba(244, 114, 182, 0.04)',
      blossom: true,
      scatterColors: ['#fbcfe8', '#f9a8d4', '#f472b6', '#fce7f3'],
      particleColors: ['#fbcfe8', '#f9a8d4', '#fce7f3'],
      flowerColors: ['#f472b6', '#fde047', '#fb7185', '#ffffff'],
      treePalettes: [
        { out: '#831843', shd: '#be185d', mid: '#f472b6', hi: '#f9a8d4', dot: '#fce7f3' },
        { out: '#14532d', shd: '#15803d', mid: '#22c55e', hi: '#4ade80', dot: '#bbf7d0' }
      ],
      hasSnow: false
    },
    summer: {
      id: 'summer',
      baseBg: '#dcece0',
      lawnA: '#9ee6a8',
      lawnB: '#8bd99a',
      hedgeOut: '#14532d',
      hedgeMid: '#16a34a',
      hedgeHi: '#4ade80',
      pavingTint: null,
      blossom: false,
      scatterColors: ['#bbf7d0', '#fef08a', '#f8fafc'],
      particleColors: null,
      flowerColors: ['#facc15', '#38bdf8', '#fb923c', '#f8fafc'],
      treePalettes: [
        { out: '#14532d', shd: '#15803d', mid: '#16a34a', hi: '#4ade80', dot: '#bbf7d0' },
        { out: '#14532d', shd: '#166534', mid: '#2f8540', hi: '#4ade80', dot: '#dcfce7' }
      ],
      hasSnow: false
    },
    autumn: {
      id: 'autumn',
      baseBg: '#e8e5d8',
      lawnA: '#cbdaa0',
      lawnB: '#b9ca8e',
      hedgeOut: '#78350f',
      hedgeMid: '#b45309',
      hedgeHi: '#f59e0b',
      pavingTint: 'rgba(217, 119, 6, 0.05)',
      blossom: false,
      scatterColors: ['#f97316', '#eab308', '#dc2626', '#fbbf24'],
      particleColors: ['#f97316', '#eab308', '#ef4444'],
      flowerColors: ['#f97316', '#facc15', '#e11d48', '#c084fc'],
      treePalettes: [
        { out: '#7c2d12', shd: '#c2410c', mid: '#f97316', hi: '#fdba74', dot: '#ffedd5' },
        { out: '#713f12', shd: '#a16207', mid: '#eab308', hi: '#fde047', dot: '#fef9c3' },
        { out: '#7f1d1d', shd: '#b91c1c', mid: '#ef4444', hi: '#fca5a5', dot: '#fee2e2' }
      ],
      hasSnow: false
    },
    winter: {
      id: 'winter',
      baseBg: '#e2eaf0',
      lawnA: '#dcebe3',
      lawnB: '#cbe0d6',
      hedgeOut: '#1e3a2f',
      hedgeMid: '#2f6f52',
      hedgeHi: '#e2e8f0',
      pavingTint: 'rgba(241, 245, 249, 0.12)',
      blossom: false,
      scatterColors: ['#f8fafc', '#e2e8f0', '#f1f5f9', '#cbd5e1'],
      particleColors: ['#ffffff', '#e0f2fe', '#f8fafc'],
      flowerColors: ['#e2e8f0', '#a78bfa', '#60a5fa', '#fef08a'],
      treePalettes: [
        { out: '#1e293b', shd: '#1e4d3b', mid: '#2f6f52', hi: '#cbd5e1', dot: '#f8fafc' },
        { out: '#334155', shd: '#155e44', mid: '#3a7d60', hi: '#e2e8f0', dot: '#ffffff' }
      ],
      hasSnow: true
    }
  };
  function getSeasonDef(monthInYear) {
    const m = ((Math.floor(Number(monthInYear) || 1) - 1 + 12) % 12) + 1;
    if (m >= 3 && m <= 5) return SEASON_DEFS.spring;
    if (m >= 6 && m <= 8) return SEASON_DEFS.summer;
    if (m >= 9 && m <= 11) return SEASON_DEFS.autumn;
    return SEASON_DEFS.winter;
  }
  function extHash(a, b, c) {
    let h = ((a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2147483647) | 0;
    h = ((h ^ (h >> 13)) * 1274126177) | 0;
    return (h ^ (h >> 16)) >>> 0;
  }

  function getSpriteBounds(sprId) {
    if (spriteBoundsCache.has(sprId)) return spriteBoundsCache.get(sprId);
    const spr = global.PixelAssets && global.PixelAssets.getSprite ? global.PixelAssets.getSprite(sprId) : null;
    if (!spr || !spr.canvas) return null;
    try {
      const sctx = spr.canvas.getContext('2d');
      const w = spr.width || spr.canvas.width;
      const h = spr.height || spr.canvas.height;
      const data = sctx.getImageData(0, 0, w, h).data;
      let minX = w, minY = h, maxX = -1, maxY = -1;
      for (let y = 0; y < h; y++) {
        const off = y * w * 4;
        for (let x = 0; x < w; x++) {
          if (data[off + x * 4 + 3] >= 120) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const res = (maxX >= minX && maxY >= minY) ? { minX, minY, maxX, maxY, w, h } : null;
      spriteBoundsCache.set(sprId, res);
      return res;
    } catch (e) {
      spriteBoundsCache.set(sprId, null);
      return null;
    }
  }

  /**
   * チラシレンダーと同等の実ピクセル境界計測＋壁寄せスナップを計算し、
   * 実際の描画位置と視覚バウンディング矩形を返す。
   */
  function computeOfficePlacement(sprId, drawX, drawY, drawW, drawH, boundsInfo) {
    const { snap, northReach = 0.48, wallH, wallTopY, innerLeft, innerRight, innerTopY, innerBotY } = boundsInfo;
    const b = getSpriteBounds(sprId);
    if (!b) {
      return {
        dx: drawX, dy: drawY, dw: drawW, dh: drawH,
        vis: { x: drawX, y: drawY, w: drawW, h: drawH }
      };
    }

    const sx = drawW / b.w;
    const sy = drawH / b.h;
    const bodyLeft = b.minX * sx;
    const bodyRight = (b.maxX + 1) * sx;
    const bodyTop = b.minY * sy;
    const bodyBot = (b.maxY + 1) * sy;
    const bodyW = bodyRight - bodyLeft;
    const bodyH = bodyBot - bodyTop;

    let offX = 0;
    let offY = 0;

    if (snap === 'west' || snap === 'nw' || snap === 'sw') {
      offX = Math.round(innerLeft - (drawX + bodyLeft));
    } else if (snap === 'east' || snap === 'ne' || snap === 'se') {
      offX = Math.round(innerRight - (drawX + bodyRight));
    }

    if (snap === 'north' || snap === 'nw' || snap === 'ne') {
      const targetTop = innerTopY - Math.round(wallH * northReach);
      offY = Math.round(targetTop - (drawY + bodyTop));
      const minWallTop = wallTopY + 2;
      if (drawY + bodyTop + offY < minWallTop) {
        offY = Math.ceil(minWallTop - (drawY + bodyTop));
      }
      if (drawY + bodyBot + offY < innerTopY + 6) {
        offY = Math.ceil((innerTopY + 6) - (drawY + bodyBot));
      }
    } else if (snap === 'south' || snap === 'sw' || snap === 'se') {
      offY = Math.round(innerBotY - (drawY + bodyBot));
    }

    // 横クランプ（左右壁の枠内に必ず収める）
    if (drawX + bodyLeft + offX < innerLeft) {
      offX = Math.ceil(innerLeft - (drawX + bodyLeft));
    }
    if (drawX + bodyRight + offX > innerRight) {
      offX = Math.floor(innerRight - (drawX + bodyRight));
    }
    // 下端クランプ（南外壁にはみ出させない）
    if (drawY + bodyBot + offY > innerBotY) {
      offY = Math.floor(innerBotY - (drawY + bodyBot));
    }

    return {
      dx: drawX + offX,
      dy: drawY + offY,
      dw: drawW,
      dh: drawH,
      vis: {
        x: drawX + offX + bodyLeft,
        y: drawY + offY + bodyTop,
        w: bodyW,
        h: bodyH
      }
    };
  }

  function getOfficeSnapshot() {
    const gs = (typeof GameState !== 'undefined') ? GameState : null;
    const co = (gs && gs.company) ? gs.company : {};
    const officeLevel = Math.max(0, Math.min(RANK_LAYOUTS.length - 1, co.officeLevel || 0));
    const layout = RANK_LAYOUTS[officeLevel];
    const deskCount = Math.min(layout.staffSlots.length, co.deskCount || 0);
    const hiredStaff = Array.isArray(co.hiredStaff) ? co.hiredStaff : [];
    const hasCleared = Boolean(gs && gs.hasCleared);

    const activeCount = (typeof getActivePropertyCount === 'function')
      ? getActivePropertyCount()
      : (Array.isArray(gs?.properties) ? gs.properties.filter(p => !p.sold).length : 0);
    const maxCap = (typeof getMaxPropertyCapacity === 'function') ? getMaxPropertyCapacity() : 4;
    const isAtCap = activeCount >= maxCap;

    let vacantCount = 0;
    if (Array.isArray(gs?.properties)) {
      gs.properties.forEach(p => {
        if (!p || p.sold) return;
        const st = (typeof calcPropertyStats === 'function') ? calcPropertyStats(p) : null;
        if (st && st.isVacant) vacantCount++;
      });
    }

    const comboFound = (typeof getDiscoveredMasterComboCount === 'function')
      ? getDiscoveredMasterComboCount()
      : ((gs?.discovered?.combos || []).length);
    const comboTotal = (typeof COMBO_MASTER_LIST !== 'undefined' && Array.isArray(COMBO_MASTER_LIST))
      ? COMBO_MASTER_LIST.length : 46;
    const furnFound = (typeof getDiscoveredFurnitureCount === 'function')
      ? getDiscoveredFurnitureCount()
      : ((gs?.discovered?.furniture || []).length);
    const furnTotal = (global.FurnitureCatalog && Array.isArray(global.FurnitureCatalog.ITEMS))
      ? global.FurnitureCatalog.ITEMS.length : 0;

    const curM = gs?.month || 1;
    const curYear = Math.floor((curM - 1) / 12) + 1;
    const monthInYear = ((curM - 1) % 12) + 1;

    const tutorialPhase = (gs && gs.tutorialPhase) ? gs.tutorialPhase : 'done';
    let missionMode = 'search';
    let receptionClient = null;
    let hasSpecialWaiting = false;
    if (gs?.activeBuild && gs.activeBuild.stage) {
      missionMode = gs.activeBuild.screen === 'result' ? 'result' : 'resume';
      receptionClient = gs.activeBuild.stage.client || null;
      hasSpecialWaiting = Boolean(gs.activeBuild.stage.customCombo);
    } else if (gs?.currentMission) {
      missionMode = 'current';
      receptionClient = gs.currentMission.client || null;
      hasSpecialWaiting = Boolean(gs.currentMission.customCombo);
    } else if (tutorialPhase === 'start_home') {
      missionMode = 'tutorial_start';
      receptionClient = { typeBadge: '単身者' };
    } else if (isAtCap) {
      missionMode = 'capped';
      receptionClient = (gs?.availableMissions && gs.availableMissions[0]) ? gs.availableMissions[0].client : null;
    } else {
      missionMode = 'search';
      const pool = Array.isArray(gs?.availableMissions) ? gs.availableMissions : [];
      const spMission = pool.find(m => m && m.customCombo) || pool[0] || null;
      receptionClient = spMission ? spMission.client : null;
      hasSpecialWaiting = Boolean(spMission && spMission.customCombo);
    }

    const rankDef = (typeof UPGRADE_CONFIG !== 'undefined' && UPGRADE_CONFIG.office)
      ? (UPGRADE_CONFIG.office[officeLevel] || null) : null;

    let compHeldNow = false;
    let compGoldCount = 0;
    let compTotal = 0;
    if (global.DXCompetition && Array.isArray(global.DXCompetition.COMPETITIONS)) {
      const comps = global.DXCompetition.COMPETITIONS;
      compTotal = comps.length;
      const compSt = global.DXCompetition.ensureState ? global.DXCompetition.ensureState(gs) : null;
      compHeldNow = Boolean(
        global.DXCompetition.isCompetitionMonth &&
        global.DXCompetition.isCompetitionMonth(curM) &&
        (!compSt || compSt.lastPlayedMonth !== curM) &&
        tutorialPhase === 'done'
      );
      if (typeof global.DXCompetition.getBestRank === 'function') {
        compGoldCount = comps.filter(c => global.DXCompetition.getBestRank(c.id, gs) === 'gold').length;
      } else if (compSt && compSt.medals) {
        compGoldCount = comps.filter(c => compSt.medals[c.id] && compSt.medals[c.id].bestRank === 'gold').length;
      }
    }

    return {
      gs, co, officeLevel, layout, deskCount, hiredStaff, hasCleared,
      activeCount, maxCap, isAtCap, vacantCount,
      comboFound, comboTotal, furnFound, furnTotal, curYear, monthInYear,
      tutorialPhase, missionMode, receptionClient, hasSpecialWaiting, rankDef,
      compHeldNow, compGoldCount, compTotal,
      attempts: gs?.attempts ?? 2
    };
  }

  function computeOfficeMetrics(cSize) {
    const wH = Math.max(10, Math.round(cSize * 0.46));
    const rT = Math.round(cSize * 0.14);
    const wT = Math.max(4, rT % 2 === 0 ? rT : rT + 1);
    const hT = wT / 2;
    const tP = wH + hT + Math.max(4, Math.round(cSize * 0.08));
    const bP = hT + Math.round(cSize * 0.42);
    return {
      cs: cSize,
      wallH: wH,
      wallThick: wT,
      halfT: hT,
      topPad: tP,
      botPad: bP,
      lW: COLS * cSize,
      lH: ROWS * cSize + tP + bP
    };
  }

  function getExteriorPadUnits(level, isWide) {
    if (level === 0) return { side: isWide ? 3.2 : 2.85, top: isWide ? 2.15 : 1.75, bot: isWide ? 3.65 : 3.25 };
    if (level === 1) return { side: isWide ? 2.35 : 1.45, top: isWide ? 1.85 : 1.45, bot: isWide ? 3.45 : 3.00 };
    if (level === 2) return { side: isWide ? 1.85 : 1.05, top: isWide ? 2.45 : 2.00, bot: isWide ? 3.40 : 2.95 };
    if (level === 3) return { side: isWide ? 1.75 : 0.95, top: isWide ? 1.65 : 1.25, bot: isWide ? 3.35 : 2.85 };
    return { side: isWide ? 1.65 : 0.95, top: isWide ? 1.55 : 1.15, bot: isWide ? 3.45 : 2.95 };
  }

  function resizeOfficeCanvas(layoutOverride) {
    canvasEl = document.getElementById('office-canvas');
    if (!canvasEl) return false;
    const wrap = canvasEl.parentElement;
    const availW = (wrap && wrap.clientWidth > 100) ? wrap.clientWidth : Math.min(window.innerWidth - 24, 620);
    const availH = (wrap && wrap.clientHeight > 100) ? wrap.clientHeight : Math.max(240, window.innerHeight - 190);
    const isWide = availW >= 560;
    const lv = layoutOverride ? layoutOverride.level : (
      (typeof GameState !== 'undefined' && GameState?.company?.officeLevel) ? GameState.company.officeLevel : 0
    );
    const layout = layoutOverride || RANK_LAYOUTS[Math.max(0, Math.min(RANK_LAYOUTS.length - 1, lv))];
    const padU = getExteriorPadUnits(layout.level, isWide);

    const maxCs = isWide ? 54 : 44;
    const minCs = 18;
    const totalColsNeed = layout.cols + padU.side * 2;
    const totalRowsNeed = layout.rows + padU.top + padU.bot;

    let cs = Math.max(
      minCs,
      Math.min(maxCs, Math.floor(availW / totalColsNeed), Math.floor(availH / totalRowsNeed))
    );
    const dims = computeOfficeMetrics(cs);
    const { wallH, wallThick, halfT, topPad, botPad } = dims;
    cellSize = cs;
    logicalW = dims.lW;
    logicalH = dims.lH;
    viewW = Math.round(availW);
    viewH = Math.round(availH);

    // 建物中心を画面中央に配置（Rank 3 駅前は北駅を見せるためやや下寄り）
    const bCenterX = (layout.c0 + layout.cols * 0.5) * cs;
    const bCenterY = topPad + (layout.r0 + layout.rows * 0.5) * cs - wallH * 0.28;
    const targetYOffset = layout.level === 2 ? Math.round(cs * 0.16) : -Math.round(cs * 0.22);
    let oxOff = Math.round(viewW * 0.5 - bCenterX);
    let oyOff = Math.round(viewH * 0.5 + targetYOffset - bCenterY);

    // 建物の外壁・北壁が画面端で切れないよう安全クランプ
    const bTopLocal = topPad + layout.r0 * cs - wallH - halfT;
    const bBotLocal = topPad + (layout.r0 + layout.rows) * cs + halfT + Math.max(8, Math.round(cs * 0.34));
    const minTopMargin = layout.level === 2 ? Math.round(cs * 1.45) : Math.round(cs * 0.55);
    const minBotMargin = Math.round(cs * 1.68);
    if (oyOff + bTopLocal < minTopMargin) oyOff = Math.round(minTopMargin - bTopLocal);
    if (oyOff + bBotLocal > viewH - minBotMargin) oyOff = Math.round((viewH - minBotMargin) - bBotLocal);
    officeOriginX = oxOff;
    officeOriginY = oyOff;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvasEl.width !== Math.round(viewW * dpr) || canvasEl.height !== Math.round(viewH * dpr)) {
      canvasEl.width = Math.round(viewW * dpr);
      canvasEl.height = Math.round(viewH * dpr);
      canvasEl.style.width = `${viewW}px`;
      canvasEl.style.height = `${viewH}px`;
    }
    return {
      canvas: canvasEl, cs, wallH, wallThick, halfT, topPad, botPad,
      lW: logicalW, lH: logicalH, viewW, viewH, offsetX: officeOriginX, offsetY: officeOriginY, dpr
    };
  }

  // チラシと同じトーンの 2.5D アルミサッシ窓 / 都市窓（テーマ対応：Phase 1 は昼統一）
  function drawWindowTile(ctx, x, wy, cellW, wallH, isCityWindow, tick, theme) {
    const ww = Math.max(10, Math.round(cellW * 0.72));
    const wh = Math.max(7, wallH - 6);
    const wx = Math.round(x + (cellW - ww) / 2);
    const wyTop = Math.round(wy + 3);
    const isNight = Boolean(theme && theme.windowStyle === 'night');

    if (isCityWindow && isNight) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(wx - 1, wyTop - 1, ww + 2, wh + 2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(wx, wyTop, ww, wh);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx + 1, wyTop + 3, Math.max(3, Math.floor(ww * 0.28)), wh - 3);
      ctx.fillRect(wx + Math.floor(ww * 0.35), wyTop + 1, Math.max(4, Math.floor(ww * 0.30)), wh - 1);
      ctx.fillRect(wx + Math.floor(ww * 0.68), wyTop + 4, Math.max(3, Math.floor(ww * 0.28)), wh - 4);
      const twinkle = (tick + Math.floor(x)) % 4;
      ctx.fillStyle = twinkle === 0 ? '#fde047' : '#fbbf24';
      ctx.fillRect(wx + 2, wyTop + 4, 2, 2);
      ctx.fillRect(wx + Math.floor(ww * 0.42), wyTop + 3, 2, 2);
      ctx.fillStyle = twinkle === 2 ? '#38bdf8' : '#fef08a';
      ctx.fillRect(wx + Math.floor(ww * 0.42), wyTop + 7, 2, 2);
      if (ww > 18) ctx.fillRect(wx + Math.floor(ww * 0.74), wyTop + 6, 2, 2);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.fillRect(wx + Math.floor(ww / 2), wyTop, 1, wh);
    } else if (isCityWindow) {
      // 昼の都会ビル街ビュー（外構トーンと完全整合）
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx - 1, wyTop - 1, ww + 2, wh + 2);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(wx, wyTop, ww, wh);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(wx, wyTop, ww, Math.max(2, Math.floor(wh * 0.45)));
      // 遠景オフィスビルシルエット
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(wx + 1, wyTop + Math.round(wh * 0.42), Math.max(3, Math.floor(ww * 0.28)), Math.ceil(wh * 0.58));
      ctx.fillStyle = '#64748b';
      ctx.fillRect(wx + Math.floor(ww * 0.36), wyTop + Math.round(wh * 0.22), Math.max(4, Math.floor(ww * 0.30)), Math.ceil(wh * 0.78));
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(wx + Math.floor(ww * 0.69), wyTop + Math.round(wh * 0.48), Math.max(3, Math.floor(ww * 0.28)), Math.ceil(wh * 0.52));
      // 窓ガラス反射＆サッシ
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fillRect(wx + 2, wyTop + 2, Math.max(2, Math.round(ww * 0.18)), Math.max(2, wh - 5));
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(wx + Math.floor(ww / 2), wyTop, 1, wh);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(wx - 1, wyTop, ww + 2, wh);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(wx, wyTop + 1, ww, wh - 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(wx + 2, wyTop + 2, Math.max(2, Math.round(ww * 0.34)), Math.max(2, wh - 5));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(wx + Math.floor(ww / 2), wyTop + 1, 1, wh - 2);
      ctx.fillRect(wx, wyTop + Math.floor(wh / 2), ww, 1);
      // 淡いカーテン両袖
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(wx - 1, wyTop, 2, wh);
      ctx.fillRect(wx + ww - 1, wyTop, 2, wh);
    }
  }

  function drawFacadeWindow(ctx, x, fy, cs, extH, layout) {
    const winW = Math.round(cs * 0.54);
    const winX = Math.round(x + (cs - winW) / 2);
    const winH = Math.max(5, extH - 5);
    const wy = fy + 2;

    if (layout.facadeStyle === 'home') {
      ctx.fillStyle = '#475569';
      ctx.fillRect(winX - 1, wy, winW + 2, winH);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(winX, wy + 1, winW, winH - 2);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(winX - 1, wy, winW + 2, winH);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(winX, wy + 1, winW, winH - 2);
    }
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(winX + 1, wy + 2, Math.max(2, winW - 2), Math.max(2, winH - 4));
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(winX + 2, wy + 2, Math.max(2, Math.floor(winW * 0.36)), Math.max(1, winH - 5));
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(winX + Math.floor(winW / 2), wy + 1, 1, winH - 2);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(winX - 1, wy + winH, winW + 2, 1);
  }

  // 太い濃紺外壁フレームを 2.5D 北壁天端・東西・南側でシームレス描画
  function drawPerimeterFrame(ctx, rx, wallTopY, rw, fullH, doorStartX, doorEndX, wallThick) {
    const halfT = wallThick / 2;
    const inset = wallThick >= 6 ? Math.max(1, Math.round(wallThick * 0.22)) : 1;
    const coreThick = Math.max(2, wallThick - inset * 2);
    const x1 = rx;
    const x2 = rx + rw;
    const y1 = wallTopY;
    const y2 = wallTopY + fullH;

    // Pass 1: base (#0f172a)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x1 - halfT, y1 - halfT, rw + wallThick, wallThick); // 北
    ctx.fillRect(x1 - halfT, y1 - halfT, wallThick, fullH + wallThick); // 西
    ctx.fillRect(x2 - halfT, y1 - halfT, wallThick, fullH + wallThick); // 東
    // 南（ドア開口あり）
    if (doorStartX > x1) {
      ctx.fillRect(x1 - halfT, y2 - halfT, (doorStartX - x1) + halfT, wallThick);
    }
    if (doorEndX < x2) {
      ctx.fillRect(doorEndX, y2 - halfT, (x2 - doorEndX) + halfT, wallThick);
    }

    // Pass 2: inner core (#1e293b) & specular (#334155)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x1 - halfT + inset, y1 - halfT + inset, rw + wallThick - inset * 2, coreThick);
    ctx.fillRect(x1 - halfT + inset, y1 - halfT + inset, coreThick, fullH + wallThick - inset * 2);
    ctx.fillRect(x2 - halfT + inset, y1 - halfT + inset, coreThick, fullH + wallThick - inset * 2);
    if (doorStartX > x1) {
      ctx.fillRect(x1 - halfT + inset, y2 - halfT + inset, (doorStartX - x1) + halfT - inset, coreThick);
    }
    if (doorEndX < x2) {
      ctx.fillRect(doorEndX, y2 - halfT + inset, (x2 - doorEndX) + halfT - inset, coreThick);
    }

    if (coreThick >= 2) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(x1 - halfT + inset, y1 - halfT + inset, rw + wallThick - inset * 2, 1);
      ctx.fillRect(x1 - halfT + inset, y1 - halfT + inset, 1, fullH + wallThick - inset * 2);
    }
  }

  function drawGuidePill(ctx, cx, cy, text, accentColor, isUrgent, blinkOn) {
    ctx.save();
    ctx.font = '800 9.5px "Zen Kaku Gothic New", sans-serif';
    const textW = ctx.measureText(text).width;
    const padX = 5.5;
    const bw = Math.round(textW + padX * 2);
    const bh = 15;
    const minX = -officeOriginX + 3;
    const maxX = viewW - officeOriginX - bw - 3;
    const minY = -officeOriginY + 3;
    const maxY = viewH - officeOriginY - bh - 3;
    const bx = Math.round(Math.max(minX, Math.min(maxX, cx - bw / 2)));
    const by = Math.round(Math.max(minY, Math.min(maxY, cy - bh / 2)));

    ctx.fillStyle = isUrgent && blinkOn ? '#be123c' : 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = isUrgent ? '#fda4af' : accentColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 7.5);
    else ctx.rect(bx, by, bw, bh);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
    return { x: bx, y: by, w: bw, h: bh };
  }

  function drawAlertBadge(ctx, cx, cy, label, bgColor, borderColor, bobY) {
    ctx.save();
    ctx.font = '900 9px "Zen Kaku Gothic New", sans-serif';
    const w = Math.max(14, Math.ceil(ctx.measureText(label).width + 7));
    const h = 14;
    const minX = -officeOriginX + 2;
    const maxX = viewW - officeOriginX - w - 2;
    const minY = -officeOriginY + 2;
    const x = Math.round(Math.max(minX, Math.min(maxX, cx - w / 2)));
    const y = Math.round(Math.max(minY, cy + bobY));
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 7);
    else ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  }

  function drawStaffSpeechBubble(ctx, bubble) {
    if (!bubble || !bubble.lines || bubble.lines.length === 0) return;
    ctx.save();
    ctx.font = 'bold 10.5px "Zen Kaku Gothic New", sans-serif';
    const padX = 9;
    const padY = 6;
    const lineH = 14;
    let maxTW = 40;
    bubble.lines.forEach(line => {
      maxTW = Math.max(maxTW, ctx.measureText(line).width);
    });
    const bw = Math.min(viewW - 12, Math.ceil(maxTW + padX * 2));
    const bh = bubble.lines.length * lineH + padY * 2;
    const minX = -officeOriginX + 6;
    const maxX = viewW - officeOriginX - bw - 6;
    const minY = -officeOriginY + 4;
    let bx = Math.round(bubble.x - bw / 2);
    bx = Math.max(minX, Math.min(maxX, bx));
    let by = Math.round(bubble.y - bh - 10);
    let tailDown = true;
    if (by < minY) {
      by = Math.round(bubble.y + 18);
      tailDown = false;
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 8);
    else ctx.rect(bx, by, bw, bh);
    ctx.fill();
    ctx.stroke();

    const tx = Math.max(bx + 12, Math.min(bx + bw - 12, bubble.x));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    if (tailDown) {
      ctx.moveTo(tx - 5, by + bh - 1);
      ctx.lineTo(tx + 5, by + bh - 1);
      ctx.lineTo(tx, by + bh + 6);
    } else {
      ctx.moveTo(tx - 5, by + 1);
      ctx.lineTo(tx + 5, by + 1);
      ctx.lineTo(tx, by - 6);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    bubble.lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#1e40af' : '#334155';
      ctx.fillText(line, bx + padX, by + padY + idx * lineH, bw - padX * 2);
    });
    ctx.restore();
  }

  // ===== 昼トーン統一・季節連動・経営連動のシームレス外構レンダラー =====
  function drawSeasonalTree(ctx, cx, cy, r, idx, season) {
    const pals = season.treePalettes;
    const pal = pals[Math.abs(idx) % pals.length];
    if (global.DXEnv && typeof global.DXEnv.drawTree === 'function') {
      global.DXEnv.drawTree(ctx, cx, cy, r, idx % 2, season.blossom && (idx % 2 === 0), pal);
    } else {
      global.PixelAssets.drawSprite(ctx, 'furn_tree', cx - r, cy - r, r * 2, r * 2);
    }
    if (season.hasSnow) {
      const p = Math.max(1, (r * 2) / 14);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(Math.round(cx - 3.6 * p), Math.round(cy - 6.4 * p), Math.round(7.2 * p), Math.max(2, Math.round(1.4 * p)));
      ctx.fillRect(Math.round(cx - 5.2 * p), Math.round(cy - 4.8 * p), Math.round(4.0 * p), Math.max(1.5, Math.round(1.1 * p)));
      ctx.fillRect(Math.round(cx + 1.0 * p), Math.round(cy - 4.6 * p), Math.round(3.4 * p), Math.max(1.5, Math.round(1.0 * p)));
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(Math.round(cx - 3.0 * p), Math.round(cy - 5.1 * p), Math.round(5.8 * p), Math.max(1, Math.round(0.8 * p)));
    }
  }

  // パンしても絶対にズレないワールド固定の散布ヘルパー
  function drawWorldScatter(ctx, visX0, visX1, y, h, cs, seed, season, density = 1) {
    if (h <= 4) return;
    const chunkW = Math.max(96, Math.round(cs * 4));
    const cStart = Math.floor(visX0 / chunkW);
    const cEnd = Math.ceil(visX1 / chunkW);
    for (let ci = cStart; ci <= cEnd; ci++) {
      drawSeasonalScatter(ctx, ci * chunkW, y, chunkW, h, cs, extHash(seed, ci, 313), season, density);
    }
  }

  function drawSeasonalScatter(ctx, x, y, w, h, cs, seed, season, density = 1) {
    if (w <= 4 || h <= 4) return;
    const cols = season.scatterColors;
    if (!cols || cols.length === 0) return;
    const area = (w * h) / Math.max(1, cs * cs);
    const count = Math.min(85, Math.max(3, Math.round(area * (season.hasSnow ? 3.2 : (season.id === 'summer' ? 1.0 : 3.6)) * density)));
    const u = Math.max(1, cs / 24);
    for (let i = 0; i < count; i++) {
      const hv1 = extHash(seed, i, 17);
      const hv2 = extHash(seed, i, 53);
      const px = x + ((hv1 % 1000) / 1000) * Math.max(1, w - 4 * u);
      const py = y + ((hv2 % 1000) / 1000) * Math.max(1, h - 3 * u);
      ctx.fillStyle = cols[hv1 % cols.length];
      if (season.hasSnow) {
        const sw = Math.max(3, (3.2 + (hv2 % 5)) * u);
        const sh = Math.max(2, (1.8 + (hv1 % 3)) * u);
        ctx.fillRect(Math.round(px), Math.round(py), Math.round(sw), Math.round(sh));
      } else {
        const sz = Math.max(2, Math.round((season.id === 'summer' ? 1.5 : 2.1 + (hv1 % 2)) * u));
        ctx.fillRect(Math.round(px), Math.round(py), sz, Math.max(1.5, Math.round(sz * 0.72)));
        if (season.id === 'autumn' && (hv2 % 3 === 0)) {
          ctx.fillStyle = cols[(hv1 + 1) % cols.length];
          ctx.fillRect(Math.round(px + sz * 0.8), Math.round(py + 1), Math.max(2, sz - 1), Math.max(1.5, Math.round(sz * 0.65)));
        }
      }
    }
  }

  function drawSeasonalRoofCap(ctx, x, y, w, cs, season, seed) {
    if (w < 10) return;
    const u = Math.max(1, cs / 24);
    if (season.hasSnow) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(Math.round(x + 1), Math.round(y), Math.round(w - 2), Math.max(3, Math.round(3.2 * u)));
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(Math.round(x + 1), Math.round(y + Math.max(2, 2.2 * u)), Math.round(w - 2), Math.max(1, Math.round(u)));
      // 不均等な雪だまり
      const bumps = Math.max(2, Math.floor(w / Math.max(16, cs * 0.48)));
      for (let i = 0; i < bumps; i++) {
        const hv = extHash(seed, i, 91);
        const bx = x + 3 + (hv % Math.max(1, Math.round(w - 10)));
        const bw = Math.min(x + w - bx - 1, Math.max(5, (5 + (hv % 6)) * u));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(bx), Math.round(y + 1), Math.round(bw), Math.max(2, Math.round(2.4 * u)));
      }
    } else if (season.id === 'autumn' || season.id === 'spring') {
      const n = Math.max(2, Math.floor(w / Math.max(14, cs * 0.45)));
      const cols = season.scatterColors;
      for (let i = 0; i < n; i++) {
        const hv = extHash(seed, i, 131);
        const lx = x + 3 + (hv % Math.max(1, Math.round(w - 8)));
        const ly = y + 2 + ((hv >> 8) % Math.max(1, Math.round(4 * u)));
        ctx.fillStyle = cols[hv % cols.length];
        ctx.fillRect(Math.round(lx), Math.round(ly), Math.max(2, Math.round(2.4 * u)), Math.max(2, Math.round(1.8 * u)));
      }
    }
  }

  function drawOfficeHedge(ctx, x, y, w, h, cs, season, isPlanter = false) {
    if (w <= 2 || h <= 2) return;
    const rx = Math.round(x), ry = Math.round(y), rw = Math.round(w), rh = Math.round(h);
    const u = Math.max(1, cs / 24);
    // 接地影
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fillRect(rx + 1, ry + rh, rw, 2);
    if (isPlanter) {
      // 石造プランター縁
      ctx.fillStyle = '#64748b';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));
      const pad = Math.max(2, Math.round(1.8 * u));
      if (rw <= pad * 2 + 2 || rh <= pad * 2 + 2) return;
      ctx.fillStyle = season.hedgeOut;
      ctx.fillRect(rx + pad, ry + pad, rw - pad * 2, rh - pad * 2);
      ctx.fillStyle = season.hedgeMid;
      ctx.fillRect(rx + pad + 1, ry + pad + 1, Math.max(1, rw - pad * 2 - 2), Math.max(1, rh - pad * 2 - 2));
      // もこもこ葉クラスタ（縦長/横長どちらでも自然！）
      const step = Math.max(6, Math.round(cs * 0.28));
      const innerX = rx + pad + 1, innerY = ry + pad + 1;
      const innerW = Math.max(2, rw - pad * 2 - 2), innerH = Math.max(2, rh - pad * 2 - 2);
      const vertical = rh > rw * 1.4;
      if (vertical) {
        for (let py = innerY + 1; py < innerY + innerH - 3; py += step) {
          const ch = Math.min(step - 2, innerY + innerH - py - 1);
          if (ch < 2) break;
          ctx.fillStyle = season.hedgeOut;
          ctx.fillRect(innerX, py + ch, innerW, 1);
          ctx.fillStyle = season.hasSnow ? '#f8fafc' : season.hedgeHi;
          ctx.fillRect(innerX + 1, py, Math.max(2, innerW - 2), Math.max(2, Math.round(ch * (season.hasSnow ? 0.55 : 0.45))));
          if (!season.hasSnow && season.id === 'spring' && ((Math.round(py) % 2) === 0)) {
            ctx.fillStyle = '#f9a8d4';
            ctx.fillRect(innerX + Math.floor(innerW * 0.45), py + 2, 2, 2);
          } else if (!season.hasSnow && season.id === 'autumn' && ((Math.round(py) % 2) === 0)) {
            ctx.fillStyle = '#facc15';
            ctx.fillRect(innerX + Math.floor(innerW * 0.45), py + 2, 2, 2);
          }
        }
      } else {
        for (let px = innerX + 1; px < innerX + innerW - 3; px += step) {
          const cw = Math.min(step - 2, innerX + innerW - px - 1);
          if (cw < 2) break;
          ctx.fillStyle = season.hedgeOut;
          ctx.fillRect(px + cw, innerY, 1, innerH);
          ctx.fillStyle = season.hasSnow ? '#f8fafc' : season.hedgeHi;
          ctx.fillRect(px, innerY + 1, Math.max(2, cw), Math.max(2, Math.round(innerH * (season.hasSnow ? 0.48 : 0.42))));
        }
      }
      return;
    }

    // 生垣（庭の囲い：縦長でも横長でも段差と自然なドット雪）
    ctx.fillStyle = season.hedgeOut;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = season.hedgeMid;
    ctx.fillRect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));
    const vertical = rh > rw * 1.4;
    const step = Math.max(6, Math.round(cs * 0.24));
    if (vertical) {
      for (let sy = ry + 2; sy < ry + rh - 3; sy += step) {
        const seg = Math.min(Math.max(3, step - 3), ry + rh - sy - 2);
        ctx.fillStyle = season.hedgeHi;
        ctx.fillRect(rx + 1, sy, Math.max(2, rw - 3), Math.max(2, Math.round(seg * 0.45)));
        if (season.hasSnow) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(rx + 1, sy, Math.max(2, rw - 2), Math.max(2, Math.round(seg * 0.40)));
        }
      }
    } else {
      for (let sx = rx + 2; sx < rx + rw - 3; sx += step) {
        const seg = Math.min(Math.max(3, step - 2), rx + rw - sx - 2);
        ctx.fillStyle = season.hedgeHi;
        ctx.fillRect(sx, ry + 1, seg, Math.max(2, Math.round(rh * 0.35)));
      }
      if (season.hasSnow) {
        ctx.fillStyle = '#f8fafc';
        for (let sx = rx + 2; sx < rx + rw - 4; sx += Math.max(10, Math.round(cs * 0.42))) {
          const sw = Math.min(Math.max(6, Math.round(cs * 0.28)), rx + rw - sx - 2);
          ctx.fillRect(sx, ry + 1, sw, Math.max(2, Math.round(rh * 0.36)));
        }
      }
    }
  }

  function drawFlowerBed(ctx, x, y, w, h, cs, season, seed) {
    if (w < 8 || h < 6) return;
    ctx.fillStyle = '#78350f';
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    ctx.fillStyle = '#92400e';
    ctx.fillRect(Math.round(x + 1), Math.round(y + 1), Math.round(w - 2), Math.round(h - 2));
    ctx.fillStyle = season.hasSnow ? '#e2e8f0' : '#15803d';
    ctx.fillRect(Math.round(x + 2), Math.round(y + 2), Math.round(w - 4), Math.round(h - 4));
    const u = Math.max(1, cs / 24);
    const cols = season.flowerColors;
    const count = Math.max(3, Math.floor((w * h) / Math.max(28, 120 * u)));
    for (let i = 0; i < count; i++) {
      const hv = extHash(seed, i, 29);
      const fx = x + 3 + (hv % Math.max(1, Math.round(w - 7)));
      const fy = y + 3 + ((hv >> 7) % Math.max(1, Math.round(h - 7)));
      ctx.fillStyle = cols[hv % cols.length];
      ctx.fillRect(Math.round(fx), Math.round(fy), Math.max(2, Math.round(2.3 * u)), Math.max(2, Math.round(2.3 * u)));
    }
  }

  function drawMiniBicycle(ctx, x, y, cs, color) {
    const u = Math.max(1, cs / 24);
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    ctx.fillRect(Math.round(x), Math.round(y + 4 * u), Math.round(9 * u), Math.max(1, Math.round(u)));
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(Math.round(x), Math.round(y + 2 * u), Math.round(3 * u), Math.round(3 * u));
    ctx.fillRect(Math.round(x + 6 * u), Math.round(y + 2 * u), Math.round(3 * u), Math.round(3 * u));
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x + 2 * u), Math.round(y + 1 * u), Math.round(5 * u), Math.max(1.5, Math.round(1.6 * u)));
    ctx.fillStyle = '#475569';
    ctx.fillRect(Math.round(x + 6.5 * u), Math.round(y - 0.5 * u), Math.max(1.5, Math.round(1.2 * u)), Math.round(2.5 * u));
  }

  function drawOfficeLamp(ctx, cx, by, cs, theme) {
    if (global.DXEnv && typeof global.DXEnv.drawLamp === 'function') {
      global.DXEnv.drawLamp(ctx, cx, by, cs);
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(Math.round(cx - 1), Math.round(by - cs * 0.52), 2, Math.round(cs * 0.52));
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(cx - 3), Math.round(by - cs * 0.56), 6, 3);
    }
    if (theme && theme.lampGlowAlpha > 0.15) {
      ctx.save();
      ctx.globalAlpha = theme.lampGlowAlpha;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx, by - cs * 0.56, cs * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBollardLamp(ctx, cx, by, cs, theme) {
    const u = Math.max(1, cs / 24);
    ctx.fillStyle = 'rgba(15,23,42,0.20)';
    ctx.fillRect(Math.round(cx - 2 * u), Math.round(by - u), Math.round(4 * u), Math.round(2 * u));
    ctx.fillStyle = '#334155';
    ctx.fillRect(Math.round(cx - 1.4 * u), Math.round(by - 7.5 * u), Math.round(2.8 * u), Math.round(7.5 * u));
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(Math.round(cx - 1.0 * u), Math.round(by - 6.6 * u), Math.round(2.0 * u), Math.round(2.0 * u));
    if (theme && theme.lampGlowAlpha > 0.15) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.35)';
      ctx.fillRect(Math.round(cx - 4 * u), Math.round(by - 9 * u), Math.round(8 * u), Math.round(6 * u));
    }
  }

  function drawListingBoard(ctx, x, y, cs, propCount) {
    const u = Math.max(1, cs / 24);
    const bw = Math.round(14 * u), bh = Math.round(10 * u);
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    ctx.fillRect(Math.round(x + 1), Math.round(y + bh + 3 * u), bw, Math.max(2, Math.round(1.6 * u)));
    // 支柱
    ctx.fillStyle = '#475569';
    ctx.fillRect(Math.round(x + 2 * u), Math.round(y + bh - u), Math.max(1.5, Math.round(1.5 * u)), Math.round(5 * u));
    ctx.fillRect(Math.round(x + bw - 3.5 * u), Math.round(y + bh - u), Math.max(1.5, Math.round(1.5 * u)), Math.round(5 * u));
    // フレーム＆白板
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(Math.round(x), Math.round(y), bw, bh);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(Math.round(x + u), Math.round(y + u), bw - 2 * u, Math.max(2, Math.round(2 * u)));
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(Math.round(x + u), Math.round(y + 3 * u), bw - 2 * u, bh - 4 * u);
    // 所有物件数に応じてマイソク紙片を貼る
    const slots = Math.min(6, Math.max(1, propCount));
    const cardColors = ['#38bdf8', '#fbbf24', '#34d399', '#fb7185', '#a78bfa', '#fb923c'];
    for (let i = 0; i < slots; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = x + 2.2 * u + col * 3.5 * u;
      const cy = y + 3.8 * u + row * 2.8 * u;
      ctx.fillStyle = cardColors[i % cardColors.length];
      ctx.fillRect(Math.round(cx), Math.round(cy), Math.max(2, Math.round(2.6 * u)), Math.max(1.8, Math.round(2.1 * u)));
    }
  }

  function drawFlagPole(ctx, cx, by, cs, color, hiColor, now, phase = 0) {
    const u = Math.max(1, cs / 24);
    const poleH = Math.round(13.5 * u);
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(Math.round(cx - 2 * u), Math.round(by - u), Math.round(5 * u), Math.max(2, Math.round(2 * u)));
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(Math.round(cx - 1.5 * u), Math.round(by - 2 * u), Math.round(3 * u), Math.round(2 * u));
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(Math.round(cx - 0.8 * u), Math.round(by - poleH), Math.max(1.5, Math.round(1.6 * u)), poleH);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(Math.round(cx - 1.2 * u), Math.round(by - poleH - 1.6 * u), Math.round(2.4 * u), Math.round(2.4 * u));
    const wave = Math.sin(now * 0.0045 + phase) > 0 ? 1 : 0;
    const fy = by - poleH + u;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(cx + u), Math.round(fy), Math.round(5 * u), Math.round(5.4 * u));
    ctx.fillRect(Math.round(cx + 5.5 * u), Math.round(fy + (wave ? 0.6 * u : -0.4 * u)), Math.round(4.5 * u), Math.round(4.8 * u));
    ctx.fillStyle = hiColor;
    ctx.fillRect(Math.round(cx + 2 * u), Math.round(fy + 1.5 * u), Math.round(5.5 * u), Math.max(1.5, Math.round(1.6 * u)));
  }

  function drawCompBanner(ctx, cx, by, cs, now, phase = 0) {
    const u = Math.max(1, cs / 24);
    const poleH = Math.round(14 * u);
    const wave = Math.sin(now * 0.006 + phase) > 0 ? 1 : 0;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(Math.round(cx - 2 * u), Math.round(by - 1.5 * u), Math.round(4 * u), Math.round(2 * u));
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(Math.round(cx), Math.round(by - poleH), Math.max(1.2, Math.round(1.2 * u)), poleH);
    ctx.fillRect(Math.round(cx), Math.round(by - poleH), Math.round(5 * u), Math.max(1, Math.round(u)));
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(Math.round(cx + u), Math.round(by - poleH + u), Math.round(4.5 * u + wave * u), Math.round(9 * u));
    ctx.fillStyle = '#fde047';
    ctx.fillRect(Math.round(cx + 2 * u), Math.round(by - poleH + 2.5 * u), Math.round(2.5 * u), Math.round(6 * u));
  }

  function drawClearMonument(ctx, cx, by, cs, now) {
    const u = Math.max(1, cs / 24);
    ctx.fillStyle = 'rgba(15,23,42,0.20)';
    ctx.fillRect(Math.round(cx - 5 * u), Math.round(by - 1 * u), Math.round(10 * u), Math.round(2.5 * u));
    ctx.fillStyle = '#64748b';
    ctx.fillRect(Math.round(cx - 4.5 * u), Math.round(by - 4.5 * u), Math.round(9 * u), Math.round(4.5 * u));
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(Math.round(cx - 4 * u), Math.round(by - 4 * u), Math.round(8 * u), Math.round(2.5 * u));
    ctx.fillStyle = '#d97706';
    ctx.fillRect(Math.round(cx - 2.6 * u), Math.round(by - 9.5 * u), Math.round(5.2 * u), Math.round(5.5 * u));
    ctx.fillStyle = '#facc15';
    ctx.fillRect(Math.round(cx - 1.8 * u), Math.round(by - 8.7 * u), Math.round(3.6 * u), Math.round(3.8 * u));
    if (Math.floor(now / 480) % 2 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(cx + 1.2 * u), Math.round(by - 10.2 * u), Math.max(2, Math.round(2 * u)), Math.max(2, Math.round(2 * u)));
    }
  }

  function drawParasolSet(ctx, cx, cy, cs, accentColor = '#0284c7') {
    const u = Math.max(1, cs / 24);
    // 影
    ctx.fillStyle = 'rgba(15,23,42,0.20)';
    ctx.fillRect(Math.round(cx - 7 * u + 2), Math.round(cy - 3 * u + 3), Math.round(14 * u), Math.round(8 * u));
    // イス2脚
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(Math.round(cx - 8 * u), Math.round(cy - u), Math.round(2.8 * u), Math.round(3.4 * u));
    ctx.fillRect(Math.round(cx + 5.2 * u), Math.round(cy - u), Math.round(2.8 * u), Math.round(3.4 * u));
    // パラソル円傘（ドット風）
    ctx.fillStyle = '#334155';
    ctx.fillRect(Math.round(cx - 6.5 * u), Math.round(cy - 5.5 * u), Math.round(13 * u), Math.round(10 * u));
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(Math.round(cx - 5.8 * u), Math.round(cy - 4.8 * u), Math.round(11.6 * u), Math.round(8.6 * u));
    ctx.fillStyle = accentColor;
    ctx.fillRect(Math.round(cx - 5.8 * u), Math.round(cy - 1.5 * u), Math.round(11.6 * u), Math.round(2.6 * u));
    ctx.fillRect(Math.round(cx - 1.5 * u), Math.round(cy - 4.8 * u), Math.round(3.0 * u), Math.round(8.6 * u));
    ctx.fillStyle = '#facc15';
    ctx.fillRect(Math.round(cx - 1.1 * u), Math.round(cy - 1.1 * u), Math.round(2.2 * u), Math.round(2.2 * u));
  }

  // パズル外構（DXEnv.drawHouse / drawShopBuilding）をそのまま共用し、画風・2.5D俯瞰アングル・縮尺を完全統一
  function drawEnvHouse(ctx, x, y, w, h, cs, seedId, season, facesRoad, clip, pathBottomY) {
    if (!global.DXEnv || typeof global.DXEnv.drawHouse !== 'function') return;
    const hv = extHash(seedId, Math.round(w), Math.round(h));
    const rect = { id: (Math.abs(seedId) % 997) + 1, c: 0, r: 0, w: 4, h: 4, variant: hv % 5 };
    const fakeMap = { g: 12, seed: 777, facingDir: 'bottom' };
    const ph = pathBottomY !== undefined ? Math.max(h, pathBottomY - y) : h;
    global.DXEnv.drawHouse(ctx, rect, cs, fakeMap, {
      box: { x0: x, x1: x + w, y0: y, y1: y + h, hw: w, hh: h, px: x, py: y, pw: w, ph },
      facesRoad: Boolean(facesRoad),
      facingDir: 'bottom',
      clip,
      skipTree: true
    });
    drawSeasonalRoofCap(ctx, x + 2, y + 1, w - 4, cs, season, seedId);
  }

  function drawEnvBuilding(ctx, x, y, w, h, cs, seedId, season, isModern, clip) {
    if (!global.DXEnv || typeof global.DXEnv.drawShopBuilding !== 'function') return;
    const hv = extHash(seedId, Math.round(w), Math.round(h));
    const rect = { id: (Math.abs(seedId) % 997) + 1, c: 0, r: 0, w: 4, h: 3, variant: hv % 4 };
    const fakeMap = { g: 12, seed: 777, facingDir: 'bottom' };
    global.DXEnv.drawShopBuilding(ctx, rect, cs, fakeMap, {
      box: { x0: x, x1: x + w, y0: y, y1: y + h, hw: w, hh: h, px: x, py: y, pw: w, ph: h },
      facingDir: 'bottom',
      clip,
      modern: Boolean(isModern),
      skipVending: true
    });
    drawSeasonalRoofCap(ctx, x + 2, y + 1, w - 4, cs, season, seedId);
  }

  function drawEnvParkette(ctx, x, y, w, h, cs, seedId, season) {
    const rw = w / cs, rh = h / cs;
    const rect = { id: (Math.abs(seedId) % 997) + 1, c: 0, r: 0, w: rw, h: rh, variant: 0 };
    // 縁石付きの公園芝生ベース
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    ctx.fillStyle = season.lawnA;
    ctx.fillRect(Math.round(x + 2), Math.round(y + 2), Math.round(w - 4), Math.round(h - 4));
    ctx.fillStyle = season.lawnB;
    const patchW = Math.round(w * 0.56), patchH = Math.round(h * 0.52);
    ctx.fillRect(Math.round(x + (w - patchW) * 0.5), Math.round(y + (h - patchH) * 0.45), patchW, patchH);
    // 公園の小道（十字の薄い砂利道）
    ctx.fillStyle = '#e7e5e4';
    const pathT = Math.max(8, Math.round(cs * 0.30));
    ctx.fillRect(Math.round(x + 4), Math.round(y + h * 0.54 - pathT * 0.5), Math.round(w - 8), pathT);
    ctx.fillRect(Math.round(x + w * 0.5 - pathT * 0.5), Math.round(y + h * 0.54 - pathT * 0.5), pathT, Math.round(h * 0.46 - 2));
    drawSeasonalScatter(ctx, x + 4, y + 4, w - 8, h - 8, cs, seedId, season, 0.9);
    if (global.DXEnv && typeof global.DXEnv.drawParkette === 'function') {
      ctx.save();
      ctx.translate(x, y);
      global.DXEnv.drawParkette(ctx, rect, cs, { seed: 777 + (seedId % 97) });
      ctx.restore();
    }
    // 季節の彩りをもう1本（秋・春・冬も公園の空気感を合わせる）
    if (season.id !== 'summer') {
      drawSeasonalTree(ctx, x + w * 0.22, y + h * 0.30, cs * 0.34, seedId % 2, season);
    }
    if (w >= cs * 3.8 && h >= cs * 3.0) {
      drawSeasonalTree(ctx, x + w * 0.78, y + h * 0.32, cs * 0.32, (seedId + 1) % 2, season);
    }
  }

  function drawEnvVacant(ctx, x, y, w, h, cs, seedId, season) {
    const rw = w / cs, rh = h / cs;
    const rect = { id: (Math.abs(seedId) % 997) + 1, c: 0, r: 0, w: rw, h: rh, variant: 0 };
    ctx.fillStyle = season.hasSnow ? '#dce4ea' : (season.id === 'autumn' ? '#dfd6be' : '#d6dfc0');
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    drawSeasonalScatter(ctx, x + 6, y + 6, w - 12, h - 12, cs, seedId, season, 0.85);
    if (global.DXEnv && typeof global.DXEnv.drawVacant === 'function') {
      ctx.save();
      ctx.translate(x, y);
      global.DXEnv.drawVacant(ctx, rect, cs, { seed: 777 + (seedId % 97) });
      ctx.restore();
    }
  }

  function drawEnvGarden(ctx, x, y, w, h, cs, seedId, season) {
    const rw = w / cs, rh = h / cs;
    const rect = { id: (Math.abs(seedId) % 997) + 1, c: 0, r: 0, w: rw, h: rh, variant: 0 };
    ctx.fillStyle = season.lawnA;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    if (global.DXEnv && typeof global.DXEnv.drawGardenPlot === 'function') {
      ctx.save();
      ctx.translate(x, y);
      global.DXEnv.drawGardenPlot(ctx, rect, cs, { seed: 777 + (seedId % 97) });
      ctx.restore();
    }
    drawSeasonalScatter(ctx, x + 4, y + 4, w - 8, h - 8, cs, seedId, season, 0.5);
  }

  function drawEnvParking(ctx, x, y, w, h, cs, seedId, season, isCoin) {
    const rw = w / cs, rh = h / cs;
    const rect = { id: (Math.abs(seedId) % 997) + 1, c: 0, r: 0, w: rw, h: rh, variant: isCoin ? 1 : 0 };
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    ctx.fillStyle = '#64748b';
    ctx.fillRect(Math.round(x + 2), Math.round(y + 2), Math.round(w - 4), Math.round(h - 4));
    if (global.DXEnv && typeof global.DXEnv.drawParking === 'function') {
      ctx.save();
      ctx.translate(x, y);
      global.DXEnv.drawParking(ctx, rect, cs, { seed: 777 + (seedId % 97), facingDir: 'bottom' });
      ctx.restore();
    }
    drawSeasonalScatter(ctx, x + 4, y + 4, w - 8, h - 8, cs, seedId, season, 0.45);
  }

  function pickResidentialLotKind(zone, row, idx) {
    // 事務所を挟む左右すぐ隣（i = 0）は立派な民家で埋もれ感を演出
    if ((zone === 'left' || zone === 'right') && idx === 0) return 'house';
    // 画面内で確実に見える位置に公園・売地（空き地）・駐車場・家庭菜園をバランス配置
    if (zone === 'left' && idx === 1) return 'parkette';
    if (zone === 'right' && idx === 1) return 'vacant';
    if (zone === 'north' && row === 0 && idx === 0) return 'parkette';
    if (zone === 'north' && row === 0 && idx === 1) return 'vacant';
    if (zone === 'north' && row === 0 && idx === -1) return 'house';
    if (zone === 'south' && row === 0 && idx === 0) return 'vacant';
    if (zone === 'south' && row === 0 && idx === -1) return 'house';
    if (zone === 'south' && row === 0 && idx === 1) return 'garden';
    const hv = extHash(row * 17 + zone.charCodeAt(0), idx, 907) % 100;
    if (hv < 50) return 'house';
    if (hv < 66) return 'parkette';
    if (hv < 78) return 'vacant';
    if (hv < 89) return 'garden';
    return 'parking';
  }

  function pickCityLotKind(zone, row, idx, allowVacant) {
    if (zone === 'side' && row === 0 && idx === 0) return 'building';
    const hv = extHash(row * 23 + zone.charCodeAt(0), idx, 613) % 100;
    if (hv < (allowVacant ? 68 : 78)) return 'building';
    if (hv < (allowVacant ? 82 : 90)) return 'parking';
    if (hv < (allowVacant ? 92 : 100)) return 'parkette';
    return 'vacant';
  }

  function drawEnvResidentialLot(ctx, kind, x, y, w, h, cs, seedId, season, facesRoad, clip, pathBottomY) {
    if (kind === 'parkette') {
      drawEnvParkette(ctx, x, y, w, h, cs, seedId, season);
    } else if (kind === 'vacant') {
      drawEnvVacant(ctx, x, y, w, h, cs, seedId, season);
    } else if (kind === 'garden') {
      drawEnvGarden(ctx, x, y, w, h, cs, seedId, season);
    } else if (kind === 'parking') {
      drawEnvParking(ctx, x, y, w, h, cs, seedId, season, false);
    } else {
      drawEnvHouse(ctx, x, y, w, h, cs, seedId, season, facesRoad, clip, pathBottomY);
    }
  }

  function drawEnvCityLot(ctx, kind, x, y, w, h, cs, seedId, season, isModern, clip) {
    if (kind === 'parking') {
      drawEnvParking(ctx, x, y, w, h, cs, seedId, season, true);
    } else if (kind === 'parkette') {
      drawEnvParkette(ctx, x, y, w, h, cs, seedId, season);
    } else if (kind === 'vacant') {
      drawEnvVacant(ctx, x, y, w, h, cs, seedId, season);
    } else {
      drawEnvBuilding(ctx, x, y, w, h, cs, seedId, season, isModern, clip);
    }
  }

  function drawOfficeNorthStation(ctx, visX0, visX1, platBotY, doorCx, cs, now, season) {
    const u = Math.max(1, cs / 24);
    const platH = Math.max(16, Math.round(cs * 0.62));
    const trackH = Math.max(14, Math.round(cs * 0.52));
    const platY = platBotY - platH;
    const trackY = platY - trackH;
    const spanW = visX1 - visX0;

    // 1. 砕石バラスト＆線路・枕木
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(Math.round(visX0), Math.round(trackY - cs * 0.8), Math.ceil(spanW), Math.ceil(trackH + cs * 0.8));
    // 枕木
    ctx.fillStyle = '#475569';
    const tieStep = Math.max(7, Math.round(cs * 0.28));
    for (let tx = Math.floor(visX0 / tieStep) * tieStep; tx < visX1; tx += tieStep) {
      ctx.fillRect(Math.round(tx), Math.round(trackY + 2), Math.max(2, Math.round(2.5 * u)), Math.round(trackH - 4));
    }
    // 銀レール2本
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(Math.round(visX0), Math.round(trackY + trackH * 0.28), Math.ceil(spanW), Math.max(2, Math.round(1.8 * u)));
    ctx.fillRect(Math.round(visX0), Math.round(trackY + trackH * 0.72), Math.ceil(spanW), Math.max(2, Math.round(1.8 * u)));

    // 2. 往来する2〜3両ミニ電車（到着→停車→出発）
    const cycleMs = 15000;
    const phase = (now % cycleMs) / cycleMs;
    const carLen = Math.max(44, Math.round(cs * 1.9));
    const carGap = Math.max(2, Math.round(2 * u));
    const numCars = spanW >= cs * 9 ? 3 : 2;
    const trainW = numCars * carLen + (numCars - 1) * carGap;
    const stopX = doorCx + cs * 1.2 - trainW * 0.5;
    let trainX = stopX;
    if (phase < 0.24) {
      const t = phase / 0.24;
      const ease = 1 - Math.pow(1 - t, 2.2);
      trainX = (visX0 - trainW - cs) + (stopX - (visX0 - trainW - cs)) * ease;
    } else if (phase < 0.62) {
      trainX = stopX;
    } else if (phase < 0.86) {
      const t = (phase - 0.62) / 0.24;
      const ease = t * t * 0.7 + t * 0.3;
      trainX = stopX + ((visX1 + cs) - stopX) * ease;
    } else {
      trainX = visX1 + cs * 2;
    }
    const ty = trackY + 1;
    const th = Math.max(11, trackH - 3);
    if (trainX + trainW > visX0 - 10 && trainX < visX1 + 10) {
      for (let i = 0; i < numCars; i++) {
        const cx = trainX + i * (carLen + carGap);
        if (i < numCars - 1) {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(Math.round(cx + carLen), Math.round(ty + 2), carGap, Math.round(th - 4));
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(Math.round(cx), Math.round(ty), carLen, th);
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(Math.round(cx + 1), Math.round(ty + 1), carLen - 2, th - 2);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(Math.round(cx + 1), Math.round(ty + 1), carLen - 2, Math.max(3, Math.round(th * 0.35)));
        ctx.fillStyle = '#64748b';
        ctx.fillRect(Math.round(cx + carLen * 0.34), Math.round(ty + 2), Math.round(carLen * 0.32), Math.max(2, Math.round(th * 0.24)));
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(Math.round(cx + 1), Math.round(ty + th * 0.58), carLen - 2, Math.max(2, Math.round(th * 0.18)));
        for (let wx = cx + 4; wx < cx + carLen - 7; wx += Math.max(6, Math.round(6 * u))) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(Math.round(wx), Math.round(ty + th * 0.36), Math.max(3, Math.round(3.8 * u)), Math.max(2, Math.round(th * 0.24)));
        }
        if (i === numCars - 1) {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(Math.round(cx + carLen - 3), Math.round(ty + th * 0.34), 2, Math.round(th * 0.36));
        }
      }
    }

    // 3. ホーム上面＋点字ブロック＋駅舎上屋＋南外壁
    const topDeckH = Math.round(platH * 0.54);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(Math.round(visX0), Math.round(platY), Math.ceil(spanW), topDeckH);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(Math.round(visX0), Math.round(platY + 2), Math.ceil(spanW), Math.max(2, Math.round(1.8 * u)));
    // ホーム側面壁
    ctx.fillStyle = '#475569';
    ctx.fillRect(Math.round(visX0), Math.round(platY + topDeckH), Math.ceil(spanW), platH - topDeckH);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(Math.round(visX0), Math.round(platY + topDeckH + 1), Math.ceil(spanW), Math.max(2, platH - topDeckH - 3));
    // 駅上屋（オフィス北側の中央あたり）
    const stW = Math.min(spanW * 0.72, cs * 5.6);
    const stX = Math.round(doorCx + cs * 1.4 - stW * 0.5);
    const roofY = platY + 1;
    const roofH = Math.max(7, Math.round(topDeckH * 0.85));
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    ctx.fillRect(stX + 2, roofY + 3, Math.round(stW), roofH);
    ctx.fillStyle = '#334155';
    ctx.fillRect(stX, roofY, Math.round(stW), roofH);
    ctx.fillStyle = '#475569';
    ctx.fillRect(stX + 2, roofY + 2, Math.round(stW - 4), Math.max(2, roofH - 4));
    // 駅名標＆改札口
    const signW = Math.max(30, Math.round(cs * 1.35));
    const signX = Math.round(stX + (stW - signW) * 0.5);
    const faceY = platY + topDeckH + 2;
    const faceH = Math.max(5, platH - topDeckH - 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(signX - 4, faceY, signW + 8, faceH);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(signX - 2, faceY + 1, signW + 4, Math.max(2, faceH - 2));
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(signX + 3, roofY - 1, signW - 6, Math.max(4, Math.round(4 * u)));
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(signX + 5, roofY + 1, signW - 10, Math.max(1.5, Math.round(1.6 * u)));
    // 上屋・ホームの季節積もり表現
    drawSeasonalRoofCap(ctx, stX + 2, roofY + 1, stW - 4, cs, season, 404);
    drawWorldScatter(ctx, visX0, visX1, platY + 2, topDeckH - 3, cs, 505, season, 0.55);
  }

  function drawRoadHorizontal(ctx, visX0, visX1, roadY, roadH, swH, doorCx, cs, layoutLv, season, theme) {
    const spanW = visX1 - visX0;
    const swY = roadY - swH;
    // 歩道舗装
    ctx.fillStyle = layoutLv >= 3 ? '#dce3ea' : '#e2e8f0';
    ctx.fillRect(Math.round(visX0), Math.round(swY), Math.ceil(spanW), Math.ceil(swH));
    // 歩道目地ライン
    const tileStep = Math.max(14, Math.round(cs * 0.65));
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    for (let tx = Math.floor(visX0 / tileStep) * tileStep; tx < visX1; tx += tileStep) {
      ctx.fillRect(Math.round(tx), Math.round(swY), 1, Math.ceil(swH));
    }
    // 縁石
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(Math.round(visX0), Math.round(roadY - 3), Math.ceil(spanW), 3);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(Math.round(visX0), Math.round(roadY - 4), Math.ceil(spanW), 1);

    // アスファルト道路
    ctx.fillStyle = layoutLv >= 4 ? '#475569' : '#586678';
    ctx.fillRect(Math.round(visX0), Math.round(roadY), Math.ceil(spanW), Math.ceil(roadH));
    // 白い路肩線
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.fillRect(Math.round(visX0), Math.round(roadY + 3), Math.ceil(spanW), 2);
    ctx.fillRect(Math.round(visX0), Math.round(roadY + roadH - 5), Math.ceil(spanW), 2);

    // センターライン（破線 / Rank 5 は黄or中央分離帯植栽）
    const midY = Math.round(roadY + roadH * 0.5 - 1);
    const dashStep = Math.max(20, Math.round(cs * 0.78));
    if (layoutLv >= 4) {
      ctx.fillStyle = '#facc15';
      for (let dx = Math.floor(visX0 / dashStep) * dashStep; dx < visX1; dx += dashStep) {
        if (Math.abs(dx - doorCx) < cs * 1.1) continue;
        ctx.fillRect(Math.round(dx), midY, Math.round(dashStep * 0.55), 2.5);
      }
    } else {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      for (let dx = Math.floor(visX0 / dashStep) * dashStep; dx < visX1; dx += dashStep) {
        if (Math.abs(dx - doorCx) < cs * 1.0) continue;
        ctx.fillRect(Math.round(dx), midY, Math.round(dashStep * 0.48), 2);
      }
    }

    // 横断歩道（玄関の正面延長）
    if (layoutLv >= 1) {
      const cwW = Math.round(cs * 1.05);
      const cwX = Math.round(doorCx - cwW * 0.5);
      ctx.fillStyle = '#f8fafc';
      const stripeH = Math.max(4, Math.round(roadH * 0.10));
      for (let sy = roadY + 6; sy + stripeH <= roadY + roadH - 5; sy += stripeH * 2) {
        ctx.fillRect(cwX, Math.round(sy), cwW, stripeH);
      }
    }

    // 季節の積もり（歩道端・路肩に花びら/落ち葉/うっすら雪）
    drawWorldScatter(ctx, visX0, visX1, swY + 1, Math.max(5, swH * 0.42), cs, 101 + layoutLv * 7, season, 0.75);
    if (season.hasSnow || season.id === 'autumn' || season.id === 'spring') {
      drawWorldScatter(ctx, visX0, visX1, roadY + 1, 5, cs, 211 + layoutLv * 5, season, 0.55);
    }
    void theme;
  }

  function drawRoadTraffic(ctx, visX0, visX1, roadY, roadH, cs, now, layoutLv, activeCount) {
    if (!global.DXEnv) return;
    const carPalettes = {
      white: ['#f8fafc', '#e2e8f0'],
      red: ['#ef4444', '#fca5a5'],
      blue: ['#3b82f6', '#93c5fd'],
      yellow: ['#eab308', '#fef08a']
    };
    // パズル本体の実車スケール（長辺約1.60〜1.70*cs × 短辺約0.70〜0.75*cs）に一致させる！
    const carH = Math.max(18, Math.round(roadH * 0.37));
    const carW = Math.round(carH * 2.26);
    const spanW = (visX1 - visX0) + carW * 3.2;
    const laneTopY = roadY + roadH * 0.27;
    const laneBotY = roadY + roadH * 0.73;
    // 同一レーン（同じ向き）は完全に同じ速度＋等間隔にして追突・重なりを根絶！
    const speedRight = layoutLv >= 3 ? 0.042 : (layoutLv === 0 ? 0.025 : 0.034);
    const speedLeft = layoutLv >= 3 ? 0.047 : (layoutLv === 0 ? 0.028 : 0.038);

    const cars = [];
    const densityBoost = activeCount >= 4 ? 1 : 0;
    const rColors = ['white', 'red', 'blue'];
    const lColors = ['blue', 'yellow', 'white'];
    const rCount = layoutLv >= 4 ? 3 : (layoutLv >= 2 ? 2 : 1);
    const lCount = layoutLv >= 3 ? 2 : ((layoutLv >= 1 || densityBoost) ? 1 : 0);

    for (let i = 0; i < rCount; i++) {
      cars.push({ lane: 'R', color: rColors[i % rColors.length], speed: speedRight, offset: (0.14 + i / rCount) % 1 });
    }
    for (let i = 0; i < lCount; i++) {
      cars.push({ lane: 'L', color: lColors[i % lColors.length], speed: speedLeft, offset: (0.28 + i / lCount) % 1 });
    }

    cars.forEach(car => {
      const dist = (now * car.speed + car.offset * spanW) % spanW;
      const cx = car.lane === 'R' ? (visX0 - carW * 1.6 + dist) : (visX1 + carW * 1.6 - dist);
      const cy = car.lane === 'R' ? laneBotY : laneTopY;
      if (typeof global.DXEnv.drawCar === 'function') {
        const pal = carPalettes[car.color] || carPalettes.white;
        global.DXEnv.drawCar(ctx, Math.round(cx - carW * 0.5), Math.round(cy - carH * 0.5), carW, carH, car.lane, pal[0], pal[1]);
      } else if (typeof global.DXEnv.drawTrafficCar === 'function') {
        global.DXEnv.drawTrafficCar(ctx, cx, cy, cs, car.lane, car.color, Math.min(0.84, carH / cs));
      }
    });
  }

  function drawPedestrians(ctx, visX0, visX1, walkY, cs, now, snap, baseCount, seed) {
    if (!global.PixelAssets) return;
    const staffSprs = (snap.hiredStaff || [])
      .map(s => (s && s.aptitude && global.DXStaff && global.DXStaff.getAptitudeDef)
        ? global.DXStaff.getAptitudeDef(s.aptitude).spr : null)
      .filter(Boolean);
    const basePool = ['char_casual_blue', 'char_catlover', 'char_worker', 'staff_sales', 'staff_design', 'staff_field'];
    const pool = [...staffSprs, ...basePool];
    const count = Math.min(8, baseCount + Math.min(3, Math.floor((snap.hiredStaff || []).length * 0.8)));
    const sprSize = Math.max(16, Math.round(cs * 0.74));
    const spanW = (visX1 - visX0) + sprSize * 4;
    const WALK_CYCLE = [1, 0, 2, 0];

    for (let i = 0; i < count; i++) {
      const hv = extHash(seed, i, 77);
      const sprBase = pool[i % pool.length];
      const dir = (i % 2 === 0) ? 1 : -1;
      const speed = 0.011 + (hv % 6) * 0.0022;
      const off = ((hv % 100) / 100);
      const raw = (now * speed + off * spanW) % spanW;
      const x = dir > 0 ? (visX0 - sprSize * 2 + raw) : (visX1 + sprSize * 2 - raw);
      const stepFrame = WALK_CYCLE[(Math.floor(now / 180) + i) % 4];
      const dirKey = dir > 0 ? 'right' : 'left';
      const sprId = global.PixelAssets.getSprite(`${sprBase}_${dirKey}_${stepFrame}`)
        ? `${sprBase}_${dirKey}_${stepFrame}`
        : `${sprBase}_${stepFrame % 2}`;
      const footY = Math.round(walkY + ((i % 2) * 2));
      const y = Math.round(footY - sprSize * 0.92);
      // 接地影（足元0.92位置に合わせて接地）
      ctx.fillStyle = 'rgba(15, 23, 42, 0.17)';
      ctx.fillRect(Math.round(x + sprSize * 0.28), footY - 1, Math.round(sprSize * 0.44), 2);
      global.PixelAssets.drawSprite(ctx, sprId, Math.round(x), y, sprSize, sprSize);
    }
  }

  function drawSeasonalAirParticles(ctx, visX0, visX1, visY0, visY1, outL, outT, outR, outB, cs, now, season) {
    const spanW = visX1 - visX0;
    const spanH = visY1 - visY0;
    if (spanW <= 20 || spanH <= 20) return;

    ctx.save();
    // even-odd クリップで社内領域を抜き、外構側にだけ季節粒子／雲影を描く
    ctx.beginPath();
    ctx.rect(visX0, visY0, spanW, spanH);
    ctx.rect(outL, outT, outR - outL, outB - outT);
    ctx.clip('evenodd');

    if (season.id === 'summer') {
      // 夏：ごく薄い雲影がゆっくり斜めに横切る
      const cw = Math.max(80, cs * 3.8);
      const ch = Math.max(40, cs * 1.9);
      for (let i = 0; i < 2; i++) {
        const px = visX0 - cw + ((now * (0.012 + i * 0.004) + i * spanW * 0.55) % (spanW + cw * 2));
        const py = visY0 + (i === 0 ? spanH * 0.12 : spanH * 0.72);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.045)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, cw, ch, ch * 0.5);
        else ctx.rect(px, py, cw, ch);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const pCols = season.particleColors;
    if (!pCols || pCols.length === 0) {
      ctx.restore();
      return;
    }
    const count = season.hasSnow ? 24 : (season.id === 'spring' ? 16 : 12);
    for (let i = 0; i < count; i++) {
      const hv = extHash(709, i, season.id.charCodeAt(0));
      const speedY = season.hasSnow ? (0.018 + (hv % 8) * 0.002) : (0.014 + (hv % 7) * 0.0025);
      const drift = Math.sin(now * 0.0018 + i * 1.7) * (season.hasSnow ? 6 : 11);
      const px = visX0 + (((hv % 1000) / 1000) * spanW + now * 0.006 + drift + spanW * 2) % spanW;
      const py = visY0 + ((((hv >> 6) % 1000) / 1000) * spanH + now * speedY) % spanH;
      const sz = season.hasSnow ? (hv % 2 === 0 ? 3 : 2) : (hv % 3 === 0 ? 4 : 3);
      ctx.globalAlpha = season.hasSnow ? 0.85 : 0.78;
      ctx.fillStyle = pCols[hv % pCols.length];
      ctx.fillRect(Math.round(px), Math.round(py), sz, season.hasSnow ? sz : Math.max(2, sz - 1));
    }
    ctx.restore();
  }

  function drawOfficeExteriorWorld(ctx, layout, snap, dim, oxOff, oyOff, extViewW, extViewH, now, season, theme) {
    const { cs, wallH, halfT, topPad } = dim;
    const oy = topPad;
    const extH = Math.max(8, Math.round(cs * 0.34));
    const rx = layout.c0 * cs;
    const ry = oy + layout.r0 * cs;
    const rw = layout.cols * cs;
    const rh = layout.rows * cs;
    const outL = rx - halfT;
    const outR = rx + rw + halfT;
    const outT = ry - wallH - halfT;
    const outB = ry + rh + halfT + extH;
    const doorW = Math.round(cs * (layout.level >= 3 ? 0.88 : 0.70));
    const doorX = Math.round(layout.reception.doorC * cs + (cs - doorW) * 0.5);
    const doorCx = Math.max(rx + halfT + 2, doorX - 1) * 0.5 + Math.min(rx + rw - halfT - 2, doorX + doorW + 1) * 0.5;

    const visX0 = -oxOff;
    const visY0 = -oyOff;
    const visX1 = extViewW - oxOff;
    const visY1 = extViewH - oyOff;
    const spanW = visX1 - visX0;
    const spanH = visY1 - visY0;
    const bClip = { x0: visX0 - cs * 6, x1: visX1 + cs * 6, y0: visY0 - cs * 6, y1: visY1 + cs * 6 };

    ctx.save();
    ctx.translate(oxOff, oyOff);

    // 1. ベース地面（昼トーン統一・季節微妙反映）
    ctx.fillStyle = season.baseBg;
    ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(spanH));

    // 2. 前面道路パラメータ（パズル外構の実車・2車線スケールに合わせて幅を確保！）
    const plazaFrontH = Math.max(14, Math.round(cs * (layout.level === 0 ? 0.50 : (layout.level === 4 ? 0.62 : 0.42))));
    const swH = Math.max(15, Math.round(cs * (layout.level >= 2 ? 0.50 : 0.44)));
    const roadH = Math.max(46, Math.round(cs * (layout.level === 0 ? 1.88 : (layout.level === 1 ? 1.94 : (layout.level === 2 ? 1.98 : 2.04)))));
    const swY = outB + plazaFrontH;
    const roadY = swY + swH;
    const southEdgeY = roadY + roadH;

    // 3. ランク別：敷地基盤・外周街区・隣接建物
    if (layout.level === 0) {
      // Rank 1: 閑静な住宅街に埋もれる小さな自宅兼事務所（4×4）
      // 街区全体を柔らかい芝生ベースに（無機質な白背景・余白感をなくす）
      ctx.fillStyle = season.lawnB;
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(swY - visY0));
      const blkStep = Math.max(40, Math.round(cs * 1.5));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.035)';
      for (let gx = Math.floor(visX0 / blkStep) * blkStep; gx < visX1; gx += blkStep) {
        ctx.fillRect(gx, visY0, 1, swY - visY0);
      }
      drawWorldScatter(ctx, visX0, visX1, visY0, swY - visY0, cs, 1009, season, 0.45);

      // 控えめで狭い自宅兼事務所の敷地（豪邸感をなくし、隣の大きな一軒家に挟まれる！）
      const yardL = outL - cs * 0.42;
      const yardR = outR + cs * 1.12;
      const yardT = outT - cs * 0.28;
      const yardB = swY;
      const yStartC = Math.floor(yardL / cs);
      const yEndC = Math.ceil(yardR / cs);
      const yStartR = Math.floor((yardT - oy) / cs);
      const yEndR = Math.ceil((yardB - oy) / cs);
      ctx.save();
      ctx.beginPath();
      ctx.rect(yardL, yardT, yardR - yardL, yardB - yardT);
      ctx.clip();
      for (let r = yStartR; r <= yEndR; r++) {
        for (let c = yStartC; c <= yEndC; c++) {
          ctx.fillStyle = ((r + c) % 2 === 0) ? season.lawnA : season.lawnB;
          ctx.fillRect(c * cs, oy + r * cs, cs, cs);
        }
      }
      drawSeasonalScatter(ctx, yardL + 4, yardT + 4, yardR - yardL - 8, yardB - yardT - 8, cs, 1001, season, 0.90);
      ctx.restore();

      // 庭の生垣＆南のブロック塀（門扉開口あり）
      const gateL = doorCx - cs * 0.44;
      const gateR = doorCx + cs * 0.44;
      const hedgeT = Math.max(5, Math.round(cs * 0.14));
      drawOfficeHedge(ctx, yardL, yardT, yardR - yardL, hedgeT, cs, season);
      drawOfficeHedge(ctx, yardL, yardT, hedgeT, yardB - yardT, cs, season);
      drawOfficeHedge(ctx, yardR - hedgeT, yardT, hedgeT, yardB - yardT, cs, season);
      // 南塀
      const wallT = Math.max(5, Math.round(cs * 0.14));
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(Math.round(yardL), Math.round(yardB - wallT), Math.round(Math.max(0, gateL - yardL)), wallT);
      ctx.fillRect(Math.round(gateR), Math.round(yardB - wallT), Math.round(Math.max(0, yardR - gateR)), wallT);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(Math.round(yardL), Math.round(yardB - wallT), Math.round(Math.max(0, gateL - yardL)), 2);
      ctx.fillRect(Math.round(gateR), Math.round(yardB - wallT), Math.round(Math.max(0, yardR - gateR)), 2);
      // 門柱
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(Math.round(gateL - 4), Math.round(yardB - wallT - 5), 5, wallT + 5);
      ctx.fillRect(Math.round(gateR - 1), Math.round(yardB - wallT - 5), 5, wallT + 5);
      ctx.fillStyle = '#475569';
      ctx.fillRect(Math.round(gateL - 4), Math.round(yardB - wallT - 6), 5, 2);
      ctx.fillRect(Math.round(gateR - 1), Math.round(yardB - wallT - 6), 5, 2);

      // 飛び石アプローチ（玄関→門扉。道路には絶対に飛び出さない！）
      const stepStartY = outB + 3;
      const stepW = Math.round(cs * 0.50);
      const stepH = Math.max(5, Math.round(cs * 0.18));
      const stepLimitY = yardB - wallT - 2;
      for (let sy = stepStartY; sy + stepH <= stepLimitY; sy += stepH + Math.max(3, Math.round(cs * 0.07))) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(Math.round(doorCx - stepW * 0.5), Math.round(sy), stepW, stepH);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(Math.round(doorCx - stepW * 0.5 + 2), Math.round(sy + 1), stepW - 4, Math.max(2, stepH - 3));
      }

      // 東側のコンパクト駐車スペース＆自転車（所有物件数連動で実車サイズ寄りの小型車が登場）
      const parkX = outR + cs * 0.10;
      const parkW = Math.round(cs * 0.88);
      const parkH = Math.round(cs * 1.66);
      const parkY = Math.max(yardT + 8, outB - parkH + 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(Math.round(parkX), Math.round(parkY), parkW, parkH);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(Math.round(parkX + 2), Math.round(parkY + 2), parkW - 4, parkH - 4);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(parkX + 3), Math.round(parkY + 3), parkW - 6, parkH - 6);
      if (snap.activeCount >= 2 && global.DXEnv?.drawCar) {
        const cw = Math.round(parkW * 0.78);
        const ch = Math.round(parkH * 0.84);
        global.DXEnv.drawCar(ctx, parkX + (parkW - cw) * 0.5, parkY + (parkH - ch) * 0.5, cw, ch, 'D', '#3b82f6', '#93c5fd');
      } else {
        drawMiniBicycle(ctx, parkX + parkW * 0.18, parkY + parkH * 0.34, cs, '#ef4444');
        drawMiniBicycle(ctx, parkX + parkW * 0.18, parkY + parkH * 0.64, cs, '#0284c7');
      }

      // 東側小花壇（駐車枠の上）
      drawFlowerBed(ctx, outR + cs * 0.12, parkY - cs * 0.44, cs * 0.84, cs * 0.32, cs, season, 47);

      // 隣家・公園・売地（空き地）・菜園・駐車場（事務所4×4より立派な一軒家に囲まれるスケール！）
      const houseW = Math.round(cs * 5.45);
      const houseH = Math.round(cs * 5.05);
      const houseRowY = Math.round(outB - houseH + cs * 0.10);
      const houseGapX = Math.round(cs * 0.56);
      const hStepX = houseW + houseGapX;
      for (let i = 0, hx = yardL - cs * 0.28 - houseW; hx + houseW > visX0 - 10; i++, hx -= hStepX) {
        const kind = pickResidentialLotKind('left', 0, i);
        drawEnvResidentialLot(ctx, kind, hx, houseRowY, houseW, houseH, cs, extHash(10, i, 1), season, true, bClip, swY);
        if (kind === 'house') {
          drawSeasonalTree(ctx, hx + houseW + houseGapX * 0.48, houseRowY + houseH - cs * 0.42, cs * 0.24, i, season);
        }
      }
      for (let i = 0, hx = yardR + cs * 0.28; hx < visX1 + 10; i++, hx += hStepX) {
        const kind = pickResidentialLotKind('right', 0, i);
        drawEnvResidentialLot(ctx, kind, hx, houseRowY, houseW, houseH, cs, extHash(13, i, 2), season, true, bClip, swY);
        if (kind === 'house') {
          drawSeasonalTree(ctx, hx - houseGapX * 0.48, houseRowY + houseH - cs * 0.42, cs * 0.24, i + 1, season);
        }
      }
      const nStepX = houseW + Math.round(cs * 0.68);
      const nRowStep = houseH + Math.round(cs * 0.62);
      for (let ny = yardT - houseH - Math.round(cs * 0.46), row = 0; ny + houseH > visY0 - 10; ny -= nRowStep, row++) {
        const anchorX = outL - Math.round(cs * 0.70) + ((row % 2) ? Math.round(cs * 1.1) : 0);
        const i0 = Math.floor((visX0 - anchorX) / nStepX) - 1;
        const i1 = Math.ceil((visX1 - anchorX) / nStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          const kind = pickResidentialLotKind('north', row, i);
          drawEnvResidentialLot(ctx, kind, anchorX + i * nStepX, ny, houseW, houseH, cs, extHash(row + 20, i, 3), season, false, bClip);
        }
      }

      // 前面道路より南（向かい側の住宅・売地・菜園・公園）
      if (visY1 > southEdgeY) {
        ctx.fillStyle = season.lawnB;
        ctx.fillRect(Math.floor(visX0), Math.round(southEdgeY), Math.ceil(spanW), Math.ceil(visY1 - southEdgeY));
        drawWorldScatter(ctx, visX0, visX1, southEdgeY + 2, visY1 - southEdgeY, cs, 1103, season, 0.7);
        for (let ny = southEdgeY + 14, row = 0; ny < visY1; ny += nRowStep, row++) {
          const anchorX = outL - Math.round(cs * 0.90) + ((row % 2) ? Math.round(cs * 1.0) : 0);
          const i0 = Math.floor((visX0 - anchorX) / nStepX) - 1;
          const i1 = Math.ceil((visX1 - anchorX) / nStepX) + 1;
          for (let i = i0; i <= i1; i++) {
            const kind = pickResidentialLotKind('south', row, i);
            drawEnvResidentialLot(ctx, kind, anchorX + i * nStepX, ny, houseW, houseH, cs, extHash(row + 40, i, 4), season, false, bClip);
          }
        }
      }

      // 道路描画
      drawRoadHorizontal(ctx, visX0, visX1, roadY, roadH, swH, doorCx, cs, 0, season, theme);
      // 門扉〜歩道接続の小さな敷石（アスファルトより手前のみ）
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(Math.round(doorCx - stepW * 0.46), Math.round(swY + 1), Math.round(stepW * 0.92), Math.max(4, Math.min(swH - 6, Math.round(swH * 0.46))));

      // 控えめな庭木・ポスト・電柱
      drawSeasonalTree(ctx, yardR - cs * 0.38, outT + cs * 0.36, cs * 0.32, 1, season);
      // 赤い郵便ポスト（敷石を含まないコンパクト本体のみ）
      {
        const pu = Math.max(1, cs / 24);
        const mx = Math.round(gateL - cs * 0.28);
        const my = Math.round(yardB - wallT - 7.5 * pu);
        ctx.fillStyle = 'rgba(15,23,42,0.22)';
        ctx.fillRect(mx + Math.round(pu), Math.round(yardB - wallT - pu), Math.round(3 * pu), Math.max(1, Math.round(pu)));
        ctx.fillStyle = '#475569';
        ctx.fillRect(mx + Math.round(1.6 * pu), my + Math.round(3.5 * pu), Math.max(1.5, Math.round(1.4 * pu)), Math.round(4 * pu));
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(mx, my, Math.round(4.8 * pu), Math.round(4.2 * pu));
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(mx + 1, my + 1, Math.max(2, Math.round(4.8 * pu - 2)), Math.max(2, Math.round(4.2 * pu - 2)));
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(mx + Math.round(pu), my + Math.round(1.3 * pu), Math.max(2, Math.round(2.8 * pu)), Math.max(1, Math.round(0.9 * pu)));
      }
      if (global.DXEnv?.drawUtilityPole) {
        global.DXEnv.drawUtilityPole(ctx, yardL - cs * 0.08, swY + swH * 0.45, cs * 0.9, true);
      }
      drawOfficeLamp(ctx, yardR + cs * 0.14, swY + swH * 0.55, cs, theme);
    } else if (layout.level === 1) {
      // Rank 2: 地元事務所（雑居ビルの1室・下町の通り沿い）
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(visY1 - visY0));
      const tile = Math.max(18, cs);
      for (let r = Math.floor(visY0 / tile) * tile; r < swY; r += tile) {
        for (let c = Math.floor(visX0 / tile) * tile; c < visX1; c += tile) {
          global.PixelAssets.drawSprite(ctx, 'floor_outside', c, r, tile, tile);
        }
      }
      if (season.pavingTint) {
        ctx.fillStyle = season.pavingTint;
        ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(swY - visY0));
      }
      drawWorldScatter(ctx, visX0, visX1, visY0, swY - visY0, cs, 2002, season, 0.55);

      // 隣接商店ビル群＋コインパーキング・小公園・売地（ワールド固定）
      const bW = Math.round(cs * 3.8);
      const bH = Math.round(cs * 3.15);
      const bRowY = Math.round(outB - bH + cs * 0.12);
      const bStepX = bW + Math.round(cs * 0.72);
      for (let i = 0, bx = outL - cs * 0.50 - bW; bx + bW > visX0 - 10; i++, bx -= bStepX) {
        drawEnvCityLot(ctx, pickCityLotKind('side', 0, i, true), bx, bRowY, bW, bH, cs, extHash(10, i, 21), season, false, bClip);
      }
      for (let i = 0, bx = outR + cs * 1.56; bx < visX1 + 10; i++, bx += bStepX) {
        drawEnvCityLot(ctx, pickCityLotKind('side', 0, i + 10, true), bx, bRowY, bW, bH, cs, extHash(12, i, 22), season, false, bClip);
      }
      for (let ny = outT - bH - Math.round(cs * 0.55), row = 0; ny + bH > visY0 - 10; ny -= bH + Math.round(cs * 0.65), row++) {
        const anchorX = outL + ((row % 2) ? Math.round(cs * 0.9) : -Math.round(cs * 0.7));
        const i0 = Math.floor((visX0 - anchorX) / bStepX) - 1;
        const i1 = Math.ceil((visX1 - anchorX) / bStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('north', row, i, true), anchorX + i * bStepX, ny, bW, bH, cs, extHash(row + 30, i, 23), season, false, bClip);
        }
      }

      // 東脇ミニコインパーキング（所有物件数に応じて台数変化）
      const pX = outR + cs * 0.20;
      const pW = Math.round(cs * 1.12);
      const pH = Math.round(cs * 3.20);
      const pY = outT + cs * 0.55;
      // 道路への乗り入れスロープ（歩道を跨いで車道と接続）
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(Math.round(pX + 4), Math.round(pY + pH), pW - 8, Math.max(8, Math.round(roadY - (pY + pH) + 2)));
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(Math.round(pX + 6), Math.round(pY + pH), pW - 12, Math.max(6, Math.round(roadY - (pY + pH))));
      ctx.fillStyle = '#64748b';
      ctx.fillRect(Math.round(pX), Math.round(pY), pW, pH);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(pX + 3), Math.round(pY + 3), pW - 6, pH - 6);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(Math.round(pX + 3), Math.round(pY + pH * 0.5), pW - 6, 1.5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(Math.round(pX + 2), Math.round(pY + 2), 4, 8);
      if (global.DXEnv?.drawCar) {
        const cw = Math.round(pW * 0.68);
        const ch = Math.round(cs * 1.32);
        global.DXEnv.drawCar(ctx, pX + (pW - cw) * 0.5, pY + 7, cw, ch, 'D', '#ef4444', '#fca5a5');
        if (snap.activeCount >= 2) {
          global.DXEnv.drawCar(ctx, pX + (pW - cw) * 0.5, pY + pH * 0.5 + 7, cw, ch, 'D', '#f8fafc', '#e2e8f0');
        }
      }

      // 向かい側の歩道＋商店端（ワールド固定・公園や駐車場も混在）
      if (visY1 > southEdgeY) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(Math.floor(visX0), Math.round(southEdgeY), Math.ceil(spanW), Math.ceil(visY1 - southEdgeY));
        const sStepX = bW + Math.round(cs * 0.8);
        const i0 = Math.floor((visX0 - outL) / sStepX) - 1;
        const i1 = Math.ceil((visX1 - outL) / sStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('south', 0, i, true), outL + i * sStepX, southEdgeY + 12, bW, bH, cs, extHash(50, i, 24), season, false, bClip);
        }
      }

      drawRoadHorizontal(ctx, visX0, visX1, roadY, roadH, swH, doorCx, cs, 1, season, theme);

      // 店頭小物：自販機・駐輪・マイソク掲示ボード・ベンチ・街路樹・街灯・電柱
      if (global.DXEnv?.drawVendingMachine) {
        global.DXEnv.drawVendingMachine(ctx, outL - cs * 0.34, outB - cs * 0.95, cs, true);
      }
      drawMiniBicycle(ctx, outL - cs * 0.42, outB - cs * 0.42, cs, '#16a34a');
      drawListingBoard(ctx, doorCx + cs * 0.72, outB + Math.max(2, (plazaFrontH - cs * 0.42) * 0.35), cs, snap.activeCount);
      if (global.DXEnv?.drawBench) {
        global.DXEnv.drawBench(ctx, outR - cs * 1.25, outB + Math.max(2, plazaFrontH * 0.18), cs * 0.88);
      }
      drawSeasonalTree(ctx, outL - cs * 0.62, swY - cs * 0.16, cs * 0.40, 0, season);
      drawSeasonalTree(ctx, outR + cs * 1.15, swY - cs * 0.16, cs * 0.40, 1, season);
      drawOfficeLamp(ctx, outL - cs * 0.22, swY + swH * 0.35, cs, theme);
      drawOfficeLamp(ctx, outR + cs * 0.18, swY + swH * 0.35, cs, theme);
      if (global.DXEnv?.drawUtilityPole) {
        global.DXEnv.drawUtilityPole(ctx, outL - cs * 1.15, swY + swH * 0.45, cs * 0.92, true);
      }
    } else if (layout.level === 2) {
      // Rank 3: 駅前オフィス（北側に駅ホーム＆線路＆電車！＋石畳駅前広場）
      ctx.fillStyle = '#dde5ee';
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(visY1 - visY0));
      const tile = Math.max(16, Math.round(cs * 0.62));
      for (let ty = Math.floor(visY0 / tile) * tile; ty < swY; ty += tile) {
        for (let tx = Math.floor(visX0 / tile) * tile; tx < visX1; tx += tile) {
          ctx.fillStyle = ((Math.round(tx / tile) + Math.round(ty / tile)) % 2 === 0) ? '#e6edf4' : '#d8e2ec';
          ctx.fillRect(tx, ty, tile - 1, tile - 1);
        }
      }
      if (season.pavingTint) {
        ctx.fillStyle = season.pavingTint;
        ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(swY - visY0));
      }
      drawWorldScatter(ctx, visX0, visX1, outT - cs * 0.42, swY - (outT - cs * 0.42), cs, 3003, season, 0.58);

      // 左右の駅前商店ビル（DXEnv.drawShopBuilding 本物・ワールド固定）
      const bW = Math.round(cs * 3.8);
      const bH = Math.round(cs * 2.95);
      for (let i = 0, bx = outL - cs * 0.90 - bW; bx + bW > visX0 - 10; i++, bx -= bW + cs * 0.65) {
        drawEnvBuilding(ctx, bx, outT + cs * 0.12, bW, bH, cs, extHash(10, i, 31), season, false, bClip);
        drawEnvBuilding(ctx, bx, outT + cs * 3.50, bW, bH, cs, extHash(11, i, 31), season, true, bClip);
      }
      for (let i = 0, bx = outR + cs * 0.90; bx < visX1 + 10; i++, bx += bW + cs * 0.65) {
        drawEnvBuilding(ctx, bx, outT + cs * 0.12, bW, bH, cs, extHash(12, i, 32), season, false, bClip);
        drawEnvBuilding(ctx, bx, outT + cs * 3.50, bW, bH, cs, extHash(13, i, 32), season, true, bClip);
      }

      // 北側の駅ホーム・線路・ミニ電車（ユーザー確定：駅は北！）
      const platBotY = outT - Math.round(cs * 0.34);
      const trackTopY = platBotY - Math.max(16, Math.round(cs * 0.62)) - Math.max(14, Math.round(cs * 0.52)) - Math.round(cs * 0.55);
      // 線路のさらに北側（北口の街並み・ワールド固定）
      if (trackTopY - visY0 > cs * 0.55) {
        ctx.fillStyle = season.lawnB;
        ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(trackTopY - visY0));
        drawWorldScatter(ctx, visX0, visX1, visY0, trackTopY - visY0, cs, 3109, season, 0.45);
        const nbStepX = bW + Math.round(cs * 0.72);
        for (let ny = trackTopY - bH - Math.round(cs * 0.42), row = 0; ny + bH > visY0 - 10; ny -= bH + Math.round(cs * 0.60), row++) {
          const i0 = Math.floor((visX0 - outL) / nbStepX) - 1;
          const i1 = Math.ceil((visX1 - outL) / nbStepX) + 1;
          for (let i = i0; i <= i1; i++) {
            drawEnvCityLot(ctx, pickCityLotKind('north', row, i, true), outL + i * nbStepX, ny, bW, bH, cs, extHash(row + 30, i, 33), season, row % 2 === 0, bClip);
          }
        }
      }
      drawOfficeNorthStation(ctx, visX0, visX1, platBotY, doorCx, cs, now, season);

      // 駅前ロータリー向かい側（ワールド固定）
      if (visY1 > southEdgeY) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(Math.floor(visX0), Math.round(southEdgeY), Math.ceil(spanW), Math.ceil(visY1 - southEdgeY));
        const sStepX = bW + Math.round(cs * 0.80);
        const i0 = Math.floor((visX0 - outL) / sStepX) - 1;
        const i1 = Math.ceil((visX1 - outL) / sStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('south', 0, i, true), outL + i * sStepX, southEdgeY + 12, bW, bH, cs, extHash(50, i, 34), season, true, bClip);
        }
      }

      drawRoadHorizontal(ctx, visX0, visX1, roadY, roadH, swH, doorCx, cs, 2, season, theme);

      // 駅前広場の石縁プランター（分割配置）・街灯・ベンチ・案内板
      drawOfficeHedge(ctx, outL - cs * 0.62, outT + cs * 0.40, cs * 0.42, cs * 1.05, cs, season, true);
      drawOfficeHedge(ctx, outL - cs * 0.62, outT + cs * 1.72, cs * 0.42, cs * 1.05, cs, season, true);
      drawOfficeHedge(ctx, outR + cs * 0.20, outT + cs * 0.40, cs * 0.42, cs * 1.05, cs, season, true);
      drawOfficeHedge(ctx, outR + cs * 0.20, outT + cs * 1.72, cs * 0.42, cs * 1.05, cs, season, true);
      drawListingBoard(ctx, doorCx + cs * 0.85, outB + Math.max(2, (plazaFrontH - cs * 0.42) * 0.35), cs, snap.activeCount);
      if (global.DXEnv?.drawBench) {
        global.DXEnv.drawBench(ctx, outR - cs * 1.35, swY - cs * 0.28, cs * 0.92);
        global.DXEnv.drawBench(ctx, outL + cs * 0.12, outT - cs * 0.30, cs * 0.78);
      }
      drawSeasonalTree(ctx, outL - cs * 0.42, outB - cs * 0.35, cs * 0.38, 0, season);
      drawSeasonalTree(ctx, outR + cs * 0.42, outB - cs * 0.35, cs * 0.38, 1, season);
      drawOfficeLamp(ctx, outL - cs * 0.16, swY + swH * 0.32, cs, theme);
      drawOfficeLamp(ctx, outR + cs * 0.16, swY + swH * 0.32, cs, theme);
      drawOfficeLamp(ctx, outL + cs * 0.6, platBotY + 4, cs * 0.85, theme);
      drawOfficeLamp(ctx, outR - cs * 0.6, platBotY + 4, cs * 0.85, theme);
    } else if (layout.level === 3) {
      // Rank 4: 本格スタジオ（昼トーン統一の都市テラス・デザイン街区）
      ctx.fillStyle = '#dde6ee';
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(visY1 - visY0));
      const tile = Math.max(18, Math.round(cs * 0.72));
      for (let ty = Math.floor(visY0 / tile) * tile; ty < swY; ty += tile) {
        for (let tx = Math.floor(visX0 / tile) * tile; tx < visX1; tx += tile) {
          ctx.fillStyle = ((Math.round(tx / tile) + Math.round(ty / tile)) % 2 === 0) ? '#e8eef5' : '#dae3ec';
          ctx.fillRect(tx, ty, tile - 1, tile - 1);
        }
      }
      if (season.pavingTint) {
        ctx.fillStyle = season.pavingTint;
        ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(swY - visY0));
      }
      drawWorldScatter(ctx, visX0, visX1, visY0, swY - visY0, cs, 4004, season, 0.50);

      // 東側ウッドデッキテラス（明るいチーク材＋ガラス手すり＋パラソル席！）
      const tx = outR;
      const tw = Math.max(Math.round(cs * 0.96), Math.round(cs * 1.15));
      const ty = outT + 4;
      const th = (outB - outT) - 4;
      ctx.fillStyle = 'rgba(15,23,42,0.18)';
      ctx.fillRect(Math.round(tx + 3), Math.round(ty + 4), tw, th);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(Math.round(tx), Math.round(ty), tw, th);
      ctx.fillStyle = '#d4a373';
      ctx.fillRect(Math.round(tx + 2), Math.round(ty + 2), tw - 4, th - 4);
      // ウッド板目
      ctx.fillStyle = 'rgba(120, 53, 15, 0.25)';
      for (let py = ty + 6; py < ty + th - 4; py += Math.max(5, Math.round(cs * 0.18))) {
        ctx.fillRect(Math.round(tx + 2), Math.round(py), tw - 4, 1);
      }
      // ガラス手すり
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(Math.round(tx + tw - 4), Math.round(ty + 2), 3, th - 4);
      ctx.fillRect(Math.round(tx + 2), Math.round(ty + th - 4), tw - 4, 3);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(Math.round(tx + tw - 2), Math.round(ty + 2), 2, th - 4);
      ctx.fillRect(Math.round(tx), Math.round(ty + th - 2), tw, 2);
      // パラソル席 & 鉢植え & ボラード灯
      drawParasolSet(ctx, tx + tw * 0.50, ty + th * 0.28, cs * 0.92, '#0284c7');
      drawParasolSet(ctx, tx + tw * 0.50, ty + th * 0.68, cs * 0.92, '#059669');
      drawBollardLamp(ctx, tx + tw * 0.22, ty + th * 0.12, cs, theme);
      drawBollardLamp(ctx, tx + tw * 0.22, ty + th * 0.90, cs, theme);
      drawSeasonalTree(ctx, tx + tw * 0.50, ty + th * 0.48, cs * 0.26, 0, season);

      // 外周の近代オフィスビル群（DXEnv.drawShopBuilding modern 本物・ワールド固定）
      const bW = Math.round(cs * 4.0);
      const bH = Math.round(cs * 3.15);
      const bStepX = bW + Math.round(cs * 0.72);
      for (let i = 0, bx = outL - cs * 0.90 - bW; bx + bW > visX0 - 10; i++, bx -= bStepX) {
        drawEnvBuilding(ctx, bx, outT + cs * 0.18, bW, bH, cs, extHash(10, i, 41), season, true, bClip);
        drawEnvBuilding(ctx, bx, outT + cs * 3.85, bW, bH, cs, extHash(11, i, 41), season, true, bClip);
      }
      for (let i = 0, bx = tx + tw + cs * 0.55; bx < visX1 + 10; i++, bx += bStepX) {
        drawEnvBuilding(ctx, bx, outT + cs * 0.18, bW, bH, cs, extHash(12, i, 42), season, true, bClip);
        drawEnvBuilding(ctx, bx, outT + cs * 3.85, bW, bH, cs, extHash(13, i, 42), season, true, bClip);
      }
      for (let ny = outT - bH - Math.round(cs * 0.55), row = 0; ny + bH > visY0 - 10; ny -= bH + Math.round(cs * 0.65), row++) {
        const anchorX = outL + ((row % 2) ? Math.round(cs * 0.95) : -Math.round(cs * 0.75));
        const i0 = Math.floor((visX0 - anchorX) / bStepX) - 1;
        const i1 = Math.ceil((visX1 - anchorX) / bStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('north', row, i, false), anchorX + i * bStepX, ny, bW, bH, cs, extHash(row + 30, i, 43), season, true, bClip);
        }
      }
      if (visY1 > southEdgeY) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(Math.floor(visX0), Math.round(southEdgeY), Math.ceil(spanW), Math.ceil(visY1 - southEdgeY));
        const sStepX = bW + Math.round(cs * 0.80);
        const i0 = Math.floor((visX0 - outL) / sStepX) - 1;
        const i1 = Math.ceil((visX1 - outL) / sStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('south', 0, i, false), outL + i * sStepX, southEdgeY + 12, bW, bH, cs, extHash(50, i, 44), season, true, bClip);
        }
      }

      drawRoadHorizontal(ctx, visX0, visX1, roadY, roadH, swH, doorCx, cs, 3, season, theme);

      // 噴水・石縁プランター（分割）・並木（ウッドデッキと完全分離）・街灯
      if (global.DXEnv?.drawParkFountain && (outL - visX0 > cs * 0.60)) {
        global.DXEnv.drawParkFountain(ctx, outL - cs * 0.46, outB - cs * 0.65, cs * 0.78, now);
      }
      drawOfficeHedge(ctx, outL - cs * 0.62, outT + cs * 0.90, cs * 0.40, cs * 1.35, cs, season, true);
      drawOfficeHedge(ctx, outL - cs * 0.62, outT + cs * 2.55, cs * 0.40, cs * 1.35, cs, season, true);
      drawSeasonalTree(ctx, outL - cs * 0.42, outT + cs * 0.40, cs * 0.36, 0, season);
      drawSeasonalTree(ctx, tx + tw + cs * 0.42, swY - cs * 0.25, cs * 0.36, 1, season);
      drawOfficeLamp(ctx, outL - cs * 0.14, swY + swH * 0.30, cs, theme);
      drawOfficeLamp(ctx, tx + tw * 0.85, swY + swH * 0.30, cs, theme);
    } else {
      // Rank 5: 本社自社ビル（都心ランドマーク・本社スクエア・昼トーン統一）
      ctx.fillStyle = '#e5ebf2';
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(visY1 - visY0));
      const tile = Math.max(18, Math.round(cs * 0.78));
      for (let ty = Math.floor(visY0 / tile) * tile; ty < swY; ty += tile) {
        for (let tx = Math.floor(visX0 / tile) * tile; tx < visX1; tx += tile) {
          ctx.fillStyle = ((Math.round(tx / tile) + Math.round(ty / tile)) % 2 === 0) ? '#f1f5f9' : '#e2e8f0';
          ctx.fillRect(tx, ty, tile - 1, tile - 1);
        }
      }
      if (season.pavingTint) {
        ctx.fillStyle = season.pavingTint;
        ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(swY - visY0));
      }
      drawWorldScatter(ctx, visX0, visX1, visY0, swY - visY0, cs, 5005, season, 0.48);

      // 周囲の高層オフィスビル群（DXEnv.drawShopBuilding modern 本物・ワールド固定）
      const bW = Math.round(cs * 4.2);
      const bH = Math.round(cs * 3.3);
      const bStepX = bW + Math.round(cs * 0.76);
      for (let i = 0, bx = outL - cs * 1.15 - bW; bx + bW > visX0 - 10; i++, bx -= bStepX) {
        drawEnvBuilding(ctx, bx, outT + cs * 0.22, bW, bH, cs, extHash(10, i, 51), season, true, bClip);
        drawEnvBuilding(ctx, bx, outT + cs * 4.10, bW, bH, cs, extHash(11, i, 51), season, true, bClip);
      }
      for (let i = 0, bx = outR + cs * 1.15; bx < visX1 + 10; i++, bx += bStepX) {
        drawEnvBuilding(ctx, bx, outT + cs * 0.22, bW, bH, cs, extHash(13, i, 52), season, true, bClip);
        drawEnvBuilding(ctx, bx, outT + cs * 4.10, bW, bH, cs, extHash(14, i, 52), season, true, bClip);
      }
      for (let ny = outT - bH - Math.round(cs * 0.55), row = 0; ny + bH > visY0 - 10; ny -= bH + Math.round(cs * 0.65), row++) {
        const anchorX = outL + ((row % 2) ? Math.round(cs * 1.0) : -Math.round(cs * 0.8));
        const i0 = Math.floor((visX0 - anchorX) / bStepX) - 1;
        const i1 = Math.ceil((visX1 - anchorX) / bStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('north', row, i, false), anchorX + i * bStepX, ny, bW, bH, cs, extHash(row + 30, i, 53), season, true, bClip);
        }
      }
      if (visY1 > southEdgeY) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(Math.floor(visX0), Math.round(southEdgeY), Math.ceil(spanW), Math.ceil(visY1 - southEdgeY));
        const sStepX = bW + Math.round(cs * 0.80);
        const i0 = Math.floor((visX0 - outL) / sStepX) - 1;
        const i1 = Math.ceil((visX1 - outL) / sStepX) + 1;
        for (let i = i0; i <= i1; i++) {
          drawEnvCityLot(ctx, pickCityLotKind('south', 0, i, false), outL + i * sStepX, southEdgeY + 12, bW, bH, cs, extHash(50, i, 54), season, true, bClip);
        }
      }

      drawRoadHorizontal(ctx, visX0, visX1, roadY, roadH, swH, doorCx, cs, 4, season, theme);

      // 本社正面の延長レッドカーペット＋ゴールド縁＋石造り車寄せポーチ
      const carpetW = Math.max(16, Math.round(doorW * 0.96));
      const cpH = Math.max(10, Math.round(swY - outB));
      ctx.fillStyle = '#78350f';
      ctx.fillRect(Math.round(doorCx - carpetW * 0.5 - 3), Math.round(outB), carpetW + 6, cpH);
      ctx.fillStyle = '#be123c';
      ctx.fillRect(Math.round(doorCx - carpetW * 0.5), Math.round(outB), carpetW, cpH);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(Math.round(doorCx - carpetW * 0.5 + 2), Math.round(outB), 2, cpH);
      ctx.fillRect(Math.round(doorCx + carpetW * 0.5 - 4), Math.round(outB), 2, cpH);

      // 本社スクエア噴水（画面内に確実に収まるX座標へクランプ）・分割プランター・並木・社旗2本
      const rightRoom = visX1 - outR;
      const leftRoom = outL - visX0;
      if (global.DXEnv?.drawParkFountain) {
        if (rightRoom >= cs * 0.95) {
          global.DXEnv.drawParkFountain(ctx, outR + cs * 0.52, outB - cs * 0.62, cs * 0.78, now);
        } else {
          // 狭幅モバイルでも切れない南東フロント広場にミニ噴水
          global.DXEnv.drawParkFountain(ctx, outR - cs * 1.15, swY - cs * 0.24, cs * 0.62, now);
        }
      }
      drawOfficeHedge(ctx, outL - cs * 0.60, outT + cs * 0.90, cs * 0.40, cs * 1.55, cs, season, true);
      drawOfficeHedge(ctx, outL - cs * 0.60, outT + cs * 2.85, cs * 0.40, cs * 1.55, cs, season, true);
      drawOfficeHedge(ctx, outR + cs * 0.20, outT + cs * 0.90, cs * 0.40, cs * 1.55, cs, season, true);
      drawOfficeHedge(ctx, outR + cs * 0.20, outT + cs * 2.85, cs * 0.40, cs * 1.55, cs, season, true);
      drawSeasonalTree(ctx, outL - cs * 0.40, outT + cs * 0.42, cs * 0.36, 0, season);
      drawSeasonalTree(ctx, outR + cs * 0.40, outT + cs * 0.42, cs * 0.36, 1, season);
      if (leftRoom >= cs * 0.75) {
        drawSeasonalTree(ctx, outL - cs * 0.40, outB - cs * 0.35, cs * 0.38, 1, season);
      }
      // 社旗ポール2本（玄関レッドカーペット両脇）
      drawFlagPole(ctx, doorCx - carpetW * 0.5 - cs * 0.34, swY - 2, cs, '#0284c7', '#bae6fd', now, 0);
      drawFlagPole(ctx, doorCx + carpetW * 0.5 + cs * 0.34, swY - 2, cs, '#1e3a8a', '#facc15', now, 1.4);
      drawBollardLamp(ctx, outL + cs * 0.40, swY - 2, cs, theme);
      drawBollardLamp(ctx, outR - cs * 0.40, swY - 2, cs, theme);
      drawOfficeLamp(ctx, outL - cs * 0.14, swY + swH * 0.30, cs, theme);
      drawOfficeLamp(ctx, outR + cs * 0.14, swY + swH * 0.30, cs, theme);
    }

    // 4. 外周の彩度を一段落ち着かせる薄いレイヤー（社内を目立たせる）
    if (theme.desatOverlay) {
      ctx.fillStyle = theme.desatOverlay;
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(spanH));
    }

    // 5. 経営連動小物（クリア記念モニュメント／コンペ開催月ののぼり）
    if (snap.hasCleared) {
      drawClearMonument(ctx, doorCx + cs * 1.15, swY - 3, cs * 0.92, now);
    }
    if (snap.compHeldNow) {
      const bannerY = layout.level === 0 ? (swY - 4) : (swY - 2);
      const offR = layout.level === 4 ? cs * 1.55 : cs * 1.05;
      const offL = layout.level === 4 ? cs * 1.55 : cs * 1.15;
      drawCompBanner(ctx, doorCx + offR, bannerY, cs, now, 0);
      drawCompBanner(ctx, doorCx - offL, bannerY, cs, now, 1.8);
    }

    // 6. 歩道の歩行者（社員数連動）＆道路の車（所有物件数連動）
    const baseWalkers = layout.level === 0 ? 1 : (layout.level === 1 ? 2 : (layout.level === 2 ? 4 : (layout.level === 3 ? 4 : 5)));
    drawPedestrians(ctx, visX0, visX1, swY + swH * 0.78, cs, now, snap, baseWalkers, 601 + layout.level * 13);
    drawRoadTraffic(ctx, visX0, visX1, roadY, roadH, cs, now, layout.level, snap.activeCount);

    // 将来の夜・夕オーバーレイ受け口（Phase 1 は null）
    if (theme.ambientOverlay) {
      ctx.fillStyle = theme.ambientOverlay;
      ctx.fillRect(Math.floor(visX0), Math.floor(visY0), Math.ceil(spanW), Math.ceil(spanH));
    }
    ctx.restore();
  }

  function renderOffice(now = performance.now()) {
    const snap = getOfficeSnapshot();
    const dim = resizeOfficeCanvas(snap.layout);
    if (!dim || !global.PixelAssets) return;
    global.PixelAssets.initAllAssets();

    const { canvas, dpr } = dim;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    drawOfficeScene(ctx, dim, snap, now, {
      interactive: true,
      viewW: dim.viewW,
      viewH: dim.viewH,
      offsetX: dim.offsetX,
      offsetY: dim.offsetY
    });
  }

  function renderOfficeBackdrop(targetCanvas, targetViewW, targetViewH, now = performance.now(), opts = {}) {
    if (!targetCanvas || !global.PixelAssets || targetViewW <= 0 || targetViewH <= 0) return null;
    global.PixelAssets.initAllAssets();

    const snap = getOfficeSnapshot();
    const { layout } = snap;
    const isWide = targetViewW >= 769;
    const minCs = 20;
    const maxCs = isWide ? 54 : 48;
    const padU = getExteriorPadUnits(layout.level, isWide);
    const spanCols = Math.max(layout.cols + padU.side * (layout.level === 0 ? 1.9 : 1.4), 6.2);
    const spanRows = Math.max(layout.rows + padU.top * 0.9 + padU.bot * 0.9, 6.2);
    const availW = targetViewW * 0.94;
    const availH = Math.max(180, (opts.windowHeight || targetViewH * 0.56));
    const cs = Math.max(minCs, Math.min(maxCs, Math.floor(availW / spanCols), Math.floor(availH / spanRows)));
    const dims = computeOfficeMetrics(cs);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (targetCanvas.width !== Math.round(targetViewW * dpr) || targetCanvas.height !== Math.round(targetViewH * dpr)) {
      targetCanvas.width = Math.round(targetViewW * dpr);
      targetCanvas.height = Math.round(targetViewH * dpr);
      targetCanvas.style.width = `${targetViewW}px`;
      targetCanvas.style.height = `${targetViewH}px`;
    }

    const ctx = targetCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, targetViewW, targetViewH);

    const buildingCx = (layout.c0 + layout.cols * 0.5) * cs;
    const buildingCy = dims.topPad + (layout.r0 + layout.rows * 0.5) * cs - dims.wallH * 0.3;
    const targetCx = targetViewW * 0.5;
    const targetCy = typeof opts.centerY === 'number' ? opts.centerY : (targetViewH * 0.45);
    // 物件背景と同じゆったりカメラパンをオフィス背景にも統一適用
    const panX = Math.sin(now * 0.00055) * Math.min(12, cs * 0.32);
    const panY = Math.cos(now * 0.00042) * Math.min(7, cs * 0.18);
    const oxOff = Math.round(targetCx - buildingCx + panX);
    const oyOff = Math.round(targetCy - buildingCy + panY);

    drawOfficeScene(ctx, dims, snap, now, {
      interactive: false,
      isBackdrop: true,
      viewW: targetViewW,
      viewH: targetViewH,
      offsetX: oxOff,
      offsetY: oyOff
    });
    return snap;
  }

  function drawOfficeScene(ctx, dim, snap, now, opts = {}) {
    const interactive = opts.interactive !== false;
    const { cs, wallH, wallThick, halfT, topPad } = dim;
    const sceneW = dim.lW || logicalW;
    const sceneH = dim.lH || logicalH;
    const extViewW = opts.viewW || sceneW;
    const extViewH = opts.viewH || sceneH;
    const oxOff = typeof opts.offsetX === 'number' ? opts.offsetX : 0;
    const oyOff = typeof opts.offsetY === 'number' ? opts.offsetY : 0;
    const { layout } = snap;
    const theme = resolveEnvTheme();
    const season = getSeasonDef(snap.monthInYear);
    const tick = Math.floor(now / 420);
    const fastTick = Math.floor(now / 260);
    const oy = topPad;

    // 1. シームレス全画面・季節＆経営連動の外構ワールド描画
    drawOfficeExteriorWorld(ctx, layout, snap, dim, oxOff, oyOff, extViewW, extViewH, now, season, theme);

    ctx.save();
    ctx.translate(oxOff, oyOff);

    // 2. オフィス本体枠＆床タイル
    const rx = layout.c0 * cs;
    const ry = oy + layout.r0 * cs;
    const rw = layout.cols * cs;
    const rh = layout.rows * cs;
    const wallTopY = ry - wallH;
    const extH = Math.max(8, Math.round(cs * 0.34));
    const frontWallY = ry + rh;

    // 建物ドロップシャドウ
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.fillRect(rx + 4, wallTopY + 5, rw, wallH + rh + extH);

    for (let r = layout.r0; r < layout.r0 + layout.rows; r++) {
      for (let c = layout.c0; c < layout.c0 + layout.cols; c++) {
        let floorSpr = layout.floor;
        if (layout.vipAisleCols && layout.vipAisleCols.includes(c)) {
          floorSpr = 'floor_office_vip';
        }
        global.PixelAssets.drawSprite(ctx, floorSpr, c * cs, oy + r * cs, cs, cs);
      }
    }

    // Rank 3〜5: 手前「来客ロビー」の床材ゾーニング＆見切り材ライン
    if (layout.lobbyFloor && layout.lobbyEdgeRow !== undefined) {
      const lobY = Math.round(oy + layout.lobbyEdgeRow * cs);
      if (lobY < frontWallY) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, lobY, rw, frontWallY - lobY);
        ctx.clip();
        const rStart = Math.max(layout.r0, Math.floor(layout.lobbyEdgeRow));
        for (let r = rStart; r < layout.r0 + layout.rows; r++) {
          for (let c = layout.c0; c < layout.c0 + layout.cols; c++) {
            global.PixelAssets.drawSprite(ctx, layout.lobbyFloor, c * cs, oy + r * cs, cs, cs);
          }
        }
        ctx.restore();
        ctx.fillStyle = layout.lobbyTrimColor || '#94a3b8';
        ctx.fillRect(rx, lobY - 1, rw, 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(rx, lobY + 1, rw, 1);
      }
    }

    // 3. 2.5D 北壁立ち上がり面（天井影＋壁紙＋幅木：チラシ準拠）
    ctx.fillStyle = layout.wallBg;
    ctx.fillRect(rx, wallTopY, rw, wallH);
    ctx.fillStyle = layout.wallTopShade || '#e8e2d5';
    ctx.fillRect(rx, wallTopY, rw, Math.max(2, Math.round(wallH * 0.16)));
    ctx.fillStyle = layout.trimCol || '#64748b';
    ctx.fillRect(rx, ry - 3, rw, 3);

    // 北壁装飾（窓・時計・アート）※背高家具の背後に綺麗に収まる区間のみ
    const wallDecoSkipCol = new Set();
    if (snap.hasCleared && layout.trophySpot && !layout.trophySpot.mini) {
      wallDecoSkipCol.add(layout.trophySpot.c);
    }
    (layout.wallDecos || []).forEach(wd => {
      if (wallDecoSkipCol.has(wd.c)) return;
      const wx = wd.c * cs;
      const ww = (wd.w || 1) * cs;
      if (wd.type === 'window' || wd.type === 'window_city') {
        drawWindowTile(ctx, wx, wallTopY, ww, wallH, wd.type === 'window_city', tick, theme);
      } else if (wd.spr) {
        global.PixelAssets.drawSprite(ctx, wd.spr, wx, wallTopY + 2, ww, wallH - 5);
      }
    });

    let trophySpotRect = null;
    if (snap.hasCleared && layout.trophySpot) {
      const tx = layout.trophySpot.c * cs;
      const tw = (layout.trophySpot.w || 0.72) * cs;
      const ty = wallTopY + 2;
      const th = wallH - 5;
      global.PixelAssets.drawSprite(ctx, 'off_trophy', tx, ty, tw, th);
      trophySpotRect = { tx, ty, tw, th };
    }

    // スナップ基準境界
    const boundsInfo = {
      wallH,
      wallTopY,
      innerLeft: rx + halfT + 1,
      innerRight: rx + rw - halfT - 1,
      innerTopY: ry,
      innerBotY: frontWallY - halfT - 1
    };

    // 4. ラグ描画（玄関ラグ & 社長デスク足元ラグ）
    (layout.props || []).forEach(pr => {
      if (pr.isRug) {
        global.PixelAssets.drawSprite(ctx, pr.spr, pr.c * cs, oy + pr.r * cs, (pr.w || 1) * cs, (pr.h || 1) * cs);
      }
    });

    // 5. 家具・什器・人物の配置計算 & Yソート描画
    const renderQueue = [];
    const bsCfg = layout.bookshelf;
    const cabCfg = layout.cabinet;
    const calCfg = layout.calendar;
    const bCfg = layout.boss;
    const rec = layout.reception;
    const navObstacles = [];
    const addNavObstacle = (vis, topTrimRatio = 0.20, padXCells = 0.12) => {
      if (!interactive || !vis) return;
      navObstacles.push({
        c0: (vis.x - cs * padXCells) / cs,
        c1: (vis.x + vis.w + cs * padXCells) / cs,
        r0: (vis.y + vis.h * topTrimRatio - oy) / cs,
        r1: (vis.y + vis.h + cs * 0.04 - oy) / cs
      });
    };

    if (interactive) {
      if (bossWalk.level !== layout.level) {
        resetBossWalk(layout.level);
      } else {
        advanceBossWalk(now);
      }
      // タップ行き先波紋（通常移動はアンバー、アクション実行移動はスカイ）
      if (bossWalk.ripple) {
        const elapsed = now - bossWalk.ripple.startedAt;
        if (elapsed >= 0 && elapsed <= 520) {
          const p = elapsed / 520;
          const rrx = bossWalk.ripple.col * cs;
          const rry = oy + bossWalk.ripple.row * cs;
          const radX = cs * (0.14 + 0.34 * p);
          const radY = cs * (0.08 + 0.18 * p);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 0.85 * (1 - p));
          ctx.strokeStyle = bossWalk.ripple.color || '#d97706';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(rrx, rry, radX, radY, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 5a. 壁掛けカレンダー（Rank 1–2）または自立スタンドボード（Rank 3–5）
    let calDraw = null;
    const calBaseX = calCfg.c * cs;
    const calBaseW = (calCfg.w || 1.4) * cs;
    const calBaseH = (calCfg.h || 0.72) * cs;
    if (calCfg.isWallPanel) {
      // Rank 1–2: 北壁面中心からやや床上部へ跨ぐ視認性の高い壁掛けコンボボード
      const cdx = calBaseX;
      const cdy = wallTopY + Math.max(2, Math.round(wallH * 0.14));
      calDraw = {
        dx: cdx, dy: cdy, dw: calBaseW, dh: calBaseH,
        vis: { x: cdx + 2, y: cdy + 1, w: calBaseW - 4, h: calBaseH - 3 }
      };
    } else {
      calDraw = computeOfficePlacement(
        calCfg.spr,
        calBaseX,
        oy + calCfg.r * cs,
        calBaseW,
        calBaseH,
        { ...boundsInfo, snap: 'north', northReach: calCfg.northReach || 0.60 }
      );
    }

    const drawCalendarNode = () => {
      global.PixelAssets.drawSprite(ctx, calCfg.spr, calDraw.dx, calDraw.dy, calDraw.dw, calDraw.dh);
      // 現在月マーカー（1..12月の位置をカレンダーグリッド上にさりげなく赤ハイライト）
      if (calCfg.calRect) {
        const cr = calCfg.calRect;
        const mIdx = (snap.monthInYear - 1) % 12;
        const colsCal = 4;
        const mCol = mIdx % colsCal;
        const mRow = Math.floor(mIdx / colsCal);
        const mx = calDraw.dx + calDraw.dw * cr.x + (calDraw.dw * cr.w) * (mCol / colsCal);
        const my = calDraw.dy + calDraw.dh * cr.y + (calDraw.dh * cr.h) * (mRow / 3);
        const mw = Math.max(3, (calDraw.dw * cr.w) / colsCal - 1);
        const mh = Math.max(2.5, (calDraw.dh * cr.h) / 3 - 0.8);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.fillRect(Math.round(mx), Math.round(my), Math.round(mw), Math.round(mh));
      }
    };

    if (calCfg.isWallPanel) {
      drawCalendarNode();
    } else {
      addNavObstacle(calDraw.vis, 0.30, 0.10);
      renderQueue.push({ sortY: calDraw.vis.y + calDraw.vis.h, draw: drawCalendarNode });
    }

    // 5b. 書庫（図鑑・記録帳リンク）
    const bsDraw = computeOfficePlacement(
      bsCfg.spr || 'off_bookshelf',
      bsCfg.c * cs,
      oy + bsCfg.r * cs,
      (bsCfg.w || 1) * cs,
      (bsCfg.h || 1) * cs,
      { ...boundsInfo, snap: bsCfg.snap || 'nw', northReach: bsCfg.northReach || 0.52 }
    );
    addNavObstacle(bsDraw.vis, 0.32, 0.10);
    const totalColItems = Math.max(1, snap.comboTotal + snap.furnTotal);
    const discRatio = (snap.comboFound + snap.furnFound) / totalColItems;
    renderQueue.push({
      sortY: bsDraw.vis.y + bsDraw.vis.h,
      draw: () => {
        global.PixelAssets.drawSprite(ctx, bsCfg.spr || 'off_bookshelf', bsDraw.dx, bsDraw.dy, bsDraw.dw, bsDraw.dh);
        // 記録帳収集率に応じた書庫ビジュアル成長（5段階：積本・金背表紙・コンプ王冠プレート）
        const bw = bsDraw.vis.w;
        const bx = bsDraw.vis.x;
        const by = bsDraw.vis.y;
        const topY = Math.round(by);
        if (discRatio >= 0.20) {
          // 収集20%+：天板に増えた設計図バインダー（青・緑）
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(Math.round(bx + bw * 0.14), topY - 2, Math.max(4, Math.round(bw * 0.13)), 3);
          ctx.fillStyle = '#10b981';
          ctx.fillRect(Math.round(bx + bw * 0.16), topY - 4, Math.max(3, Math.round(bw * 0.10)), 2);
        }
        if (discRatio >= 0.45) {
          // 収集45%+：右側にも赤・橙の分厚い図鑑スタック＋栞リボン
          ctx.fillStyle = '#be123c';
          ctx.fillRect(Math.round(bx + bw * 0.72), topY - 3, Math.max(4, Math.round(bw * 0.14)), 4);
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(Math.round(bx + bw * 0.74), topY - 5, Math.max(3, Math.round(bw * 0.11)), 2);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(Math.round(bx + bw * 0.30), topY + 2, 2, 2);
        }
        if (discRatio >= 0.75) {
          // 収集75%+：中央に金縁百科事典スタンド
          ctx.fillStyle = '#92400e';
          ctx.fillRect(Math.round(bx + bw * 0.40), topY - 3, Math.max(6, Math.round(bw * 0.20)), 4);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(Math.round(bx + bw * 0.42), topY - 2, Math.max(4, Math.round(bw * 0.16)), 2);
        }
        if (discRatio >= 1.0) {
          // 100%コンプ：輝く黄金クラウンプレート
          const cx = Math.round(bx + bw * 0.50);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(cx - 4, topY - 7, 8, 4);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(cx - 3, topY - 9, 2, 2);
          ctx.fillRect(cx - 1, topY - 10, 2, 3);
          ctx.fillRect(cx + 1, topY - 9, 2, 2);
        }
        // 収集率に応じた天板・陳列キラキラ演出
        if (discRatio >= 0.30) {
          const glOn = (tick % 3 === 0);
          ctx.fillStyle = discRatio >= 0.65 ? (glOn ? '#fde047' : '#ffffff') : (glOn ? '#bae6fd' : '#f8fafc');
          ctx.fillRect(Math.round(bx + bw * 0.48), Math.round(by + 3), 2, 2);
          if (discRatio >= 0.65) {
            ctx.fillRect(Math.round(bx + bw * 0.25), Math.round(by + 4), 2, 2);
            ctx.fillRect(Math.round(bx + bw * 0.74), Math.round(by + 4), 2, 2);
          }
        }
      }
    });

    // 5c. 物件棚・マイソク掲示ボード（保有物件リンク）
    const cabDraw = computeOfficePlacement(
      cabCfg.spr || 'off_cabinet',
      cabCfg.c * cs,
      oy + cabCfg.r * cs,
      (cabCfg.w || 1) * cs,
      (cabCfg.h || 1) * cs,
      { ...boundsInfo, snap: cabCfg.snap || 'ne', northReach: cabCfg.northReach || 0.52 }
    );
    addNavObstacle(cabDraw.vis, 0.32, 0.10);
    renderQueue.push({
      sortY: cabDraw.vis.y + cabDraw.vis.h,
      draw: () => {
        global.PixelAssets.drawSprite(ctx, cabCfg.spr || 'off_cabinet', cabDraw.dx, cabDraw.dy, cabDraw.dw, cabDraw.dh);
        if (interactive && snap.vacantCount > 0) {
          // 掲示ボード上部LEDランプ赤点滅
          ctx.fillStyle = (fastTick % 2 === 0) ? '#ef4444' : '#fca5a5';
          ctx.fillRect(Math.round(cabDraw.vis.x + cabDraw.vis.w * 0.80), Math.round(cabDraw.vis.y + 2), 4, 2);
          const bob = (fastTick % 2 === 0) ? -2 : 0;
          drawAlertBadge(ctx, cabDraw.vis.x + cabDraw.vis.w * 0.78, cabDraw.vis.y - 3, `! 空${snap.vacantCount}`, '#e11d48', '#fecdd3', bob);
        }
      }
    });

    // 5d. 各種オフィス什器・備品（横向き脇役什器を壁スナップ）
    (layout.props || []).forEach(pr => {
      if (pr.isRug) return;
      const pDraw = computeOfficePlacement(
        pr.spr,
        pr.c * cs,
        oy + pr.r * cs,
        (pr.w || 1) * cs,
        (pr.h || 1) * cs,
        { ...boundsInfo, snap: pr.snap || null, northReach: 0.20 }
      );
      const isPartition = String(pr.spr || '').startsWith('off_part_');
      addNavObstacle(pDraw.vis, isPartition ? 0.36 : 0.24, isPartition ? 0.08 : 0.10);
      renderQueue.push({
        sortY: pDraw.vis.y + pDraw.vis.h,
        draw: () => global.PixelAssets.drawSprite(ctx, pr.spr, pDraw.dx, pDraw.dy, pDraw.dw, pDraw.dh)
      });
    });

    // 5d-2. 建築設計コンペ案内スタンド（ホットスポット）
    const compCfg = layout.competition || null;
    let compDraw = null;
    if (compCfg) {
      compDraw = computeOfficePlacement(
        compCfg.spr || 'off_stand',
        compCfg.c * cs,
        oy + compCfg.r * cs,
        (compCfg.w || 0.92) * cs,
        (compCfg.h || 0.92) * cs,
        { ...boundsInfo, snap: compCfg.snap || 'south', northReach: 0.20 }
      );
      addNavObstacle(compDraw.vis, 0.28, 0.08);
      renderQueue.push({
        sortY: compDraw.vis.y + compDraw.vis.h,
        draw: () => {
          global.PixelAssets.drawSprite(ctx, compCfg.spr || 'off_stand', compDraw.dx, compDraw.dy, compDraw.dw, compDraw.dh);
        }
      });
    }

    // 5e. 社長＋社長デスク＋足元ラグ（司令塔演出）
    const bossDraw = computeOfficePlacement(
      bCfg.deskSpr,
      bCfg.c * cs,
      oy + bCfg.r * cs,
      (bCfg.w || 1.5) * cs,
      (bCfg.h || 1.0) * cs,
      { ...boundsInfo, snap: bCfg.snap || null }
    );
    if (bCfg.rugSpr) {
      const rugW = (bCfg.rugW || 1.8) * cs;
      const rugH = (bCfg.rugH || 1.15) * cs;
      const rugX = Math.round(bossDraw.vis.x + bossDraw.vis.w * 0.5 - rugW * 0.5);
      const rugY = Math.round(bossDraw.vis.y + bossDraw.vis.h * 0.52 - rugH * 0.45);
      const clampedRugX = Math.max(boundsInfo.innerLeft, Math.min(boundsInfo.innerRight - rugW, rugX));
      const clampedRugY = Math.max(boundsInfo.innerTopY + 1, Math.min(boundsInfo.innerBotY - rugH, rugY));
      global.PixelAssets.drawSprite(ctx, bCfg.rugSpr, clampedRugX, clampedRugY, rugW, rugH);
    }
    const bossCharTopY = bossDraw.dy - Math.round(cs * 0.34);
    const seatFracBoss = bCfg.seatFrac !== undefined ? bCfg.seatFrac : 0.5;
    const bossCharX = bossDraw.dx + bossDraw.dw * seatFracBoss - cs * 0.5;
    const bossAwayFromDesk = interactive && bossWalk.mode !== 'desk';
    addNavObstacle(bossDraw.vis, 0.22, 0.12);
    renderQueue.push({
      sortY: bossDraw.vis.y + bossDraw.vis.h,
      draw: () => {
        if (!bossAwayFromDesk) {
          const bossFrame = (tick % 4 === 1) ? 1 : 0;
          global.PixelAssets.drawSprite(ctx, `${bCfg.charSpr}_${bossFrame}`, bossCharX, bossCharTopY, cs, cs);
        }
        global.PixelAssets.drawSprite(ctx, bCfg.deskSpr, bossDraw.dx, bossDraw.dy, bossDraw.dw, bossDraw.dh);
      }
    });
    if (bossAwayFromDesk) {
      const bFootX = bossWalk.col * cs;
      const bFootY = oy + bossWalk.row * cs;
      const isMoving = bossWalk.mode === 'walking' || bossWalk.mode === 'returning';
      renderQueue.push({
        sortY: bFootY,
        draw: () => {
          let sprId;
          if (isMoving) {
            const stepFrame = BOSS_WALK_CYCLE[Math.floor(now / (bossWalk.speed > 4 ? 105 : 145)) % 4];
            const cand = `${bCfg.charSpr}_${bossWalk.dir}_${stepFrame}`;
            sprId = global.PixelAssets.getSprite(cand) ? cand : `${bCfg.charSpr}_${stepFrame % 2}`;
          } else {
            const face = bossWalk.standFacing || 'down';
            if (face !== 'down' && global.PixelAssets.getSprite(`${bCfg.charSpr}_${face}_0`)) {
              sprId = `${bCfg.charSpr}_${face}_0`;
            } else {
              const idleFrame = (tick % 4 === 1) ? 1 : 0;
              sprId = `${bCfg.charSpr}_${idleFrame}`;
            }
          }
          // 接地影
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.fillRect(Math.round(bFootX - cs * 0.22), Math.round(bFootY - 2), Math.round(cs * 0.44), 3);
          global.PixelAssets.drawSprite(ctx, sprId, Math.round(bFootX - cs * 0.5), Math.round(bFootY - cs * 0.92), cs, cs);
        }
      });
    }

    // 5f. スタッフデスク＋雇用社員
    if (interactive) hitStaffBoxes = [];
    for (let i = 0; i < snap.deskCount; i++) {
      const slot = layout.staffSlots[i];
      if (!slot) break;
      const dw = (slot.w || 1) * cs;
      const dh = (slot.h || 1) * cs;
      const isSideFacing = slot.facing === 'east' || slot.facing === 'west';
      const sprPrefixDesk = slot.sprPrefix || 'off_desk_staff';
      const staff = snap.hiredStaff[i] || null;
      const starCount = staff ? (staff.rank === 'expert' ? 3 : (staff.rank === 'specialist' ? 2 : 1)) : 0;
      const deskSprId = staff ? `${sprPrefixDesk}_${starCount}` : `${sprPrefixDesk}_empty`;
      const sDraw = computeOfficePlacement(
        deskSprId,
        slot.c * cs,
        oy + slot.r * cs,
        dw,
        dh,
        { ...boundsInfo, snap: null }
      );
      const seatFrac = slot.seatFrac !== undefined ? slot.seatFrac : 0.5;
      const deskFrac = slot.deskFrac !== undefined ? slot.deskFrac : seatFrac;
      const charX = sDraw.dx + dw * seatFrac - cs * 0.5;
      const charY = isSideFacing ? (sDraw.dy + dh * 0.10) : (sDraw.dy - Math.round(cs * 0.34));
      addNavObstacle(sDraw.vis, 0.22, isSideFacing ? 0.04 : 0.12);
      if (isSideFacing && staff) {
        addNavObstacle({
          x: charX + cs * 0.18,
          y: charY + cs * 0.30,
          w: cs * 0.64,
          h: cs * 0.64
        }, 0.20, 0.05);
      }

      renderQueue.push({
        sortY: sDraw.vis.y + sDraw.vis.h,
        draw: () => {
          if (staff) {
            const mainSkill = (Array.isArray(staff.skills) && staff.skills[0]) ? staff.skills[0].id : null;
            const aptSpr = (staff.aptitude && global.DXStaff && global.DXStaff.getAptitudeDef)
              ? global.DXStaff.getAptitudeDef(staff.aptitude).spr
              : null;
            const charPrefix = aptSpr || SKILL_TO_STAFF_SPR[mainSkill] || 'staff_design';
            const frame = ((tick + i) % 3 === 0) ? 1 : 0;
            if (isSideFacing) {
              // 横向き島デスクは背もたれ入り机を先に描き、その上に社員を描いて座っている見え方に
              global.PixelAssets.drawSprite(ctx, deskSprId, sDraw.dx, sDraw.dy, dw, dh);
              const dirKey = slot.facing === 'east' ? 'right' : 'left';
              const sideSpr = global.PixelAssets.getSprite(`${charPrefix}_${dirKey}_0`)
                ? `${charPrefix}_${dirKey}_0`
                : `${charPrefix}_0`;
              const bobY = frame === 1 ? -1 : 0;
              global.PixelAssets.drawSprite(ctx, sideSpr, charX, charY + bobY, cs, cs);
            } else {
              global.PixelAssets.drawSprite(ctx, `${charPrefix}_${frame}`, charX, charY, cs, cs);
              global.PixelAssets.drawSprite(ctx, deskSprId, sDraw.dx, sDraw.dy, dw, dh);
            }
            for (let st = 0; st < starCount; st++) {
              ctx.fillStyle = '#facc15';
              ctx.fillRect(
                Math.round(sDraw.dx + dw * deskFrac - (starCount * 5) / 2 + st * 5),
                Math.round(sDraw.dy + dh * (isSideFacing ? 0.81 : 0.72)),
                3,
                3
              );
            }
          } else {
            global.PixelAssets.drawSprite(ctx, deskSprId, sDraw.dx, sDraw.dy, dw, dh);
          }
        }
      });

      if (interactive) {
        const hitMinX = Math.min(sDraw.vis.x - 1, isSideFacing ? (charX + cs * 0.14) : (sDraw.vis.x - 1));
        const hitMaxX = Math.max(sDraw.vis.x + sDraw.vis.w + 1, isSideFacing ? (charX + cs * 0.86) : (sDraw.vis.x + sDraw.vis.w + 1));
        const hitMinY = Math.round(charY + 3);
        const hitMaxY = Math.round(sDraw.vis.y + sDraw.vis.h + 2);
        hitStaffBoxes.push({
          id: `staff_${i}`,
          index: i,
          staff,
          facing: slot.facing || 'south',
          x: Math.round(hitMinX),
          y: hitMinY,
          w: Math.round(hitMaxX - hitMinX),
          h: Math.round(hitMaxY - hitMinY),
          anchorX: sDraw.dx + dw * seatFrac,
          anchorY: charY + 2
        });
      }
    }

    // 5g. 受付カウンター & 来店客
    const recDraw = computeOfficePlacement(
      rec.spr || 'off_counter',
      rec.c * cs,
      oy + rec.r * cs,
      (rec.w || 2) * cs,
      (rec.h || 1) * cs,
      { ...boundsInfo, snap: rec.snap || 'west' }
    );
    const cliX = rec.clientC * cs;
    const cliY = oy + rec.clientR * cs;
    addNavObstacle(recDraw.vis, 0.24, 0.12);
    if (interactive) {
      navObstacles.push({
        c0: (cliX + cs * 0.14) / cs,
        c1: (cliX + cs * 0.86) / cs,
        r0: (cliY + cs * 0.45 - oy) / cs,
        r1: (cliY + cs * 0.96 - oy) / cs
      });
      // 次回タップ時のBFS用に室内ナビ情報＋各ホットスポット／社員の立ち位置をスナップショット
      const toCol = (px) => px / cs;
      const toRow = (py) => (py - oy) / cs;
      const navMinC = (boundsInfo.innerLeft + cs * 0.22) / cs;
      const navMaxC = (boundsInfo.innerRight - cs * 0.22) / cs;
      const navMinR = (boundsInfo.innerTopY + cs * 0.22 - oy) / cs;
      const navMaxR = (boundsInfo.innerBotY - cs * 0.08 - oy) / cs;
      const hotspotSpots = {
        bookshelf: {
          col: toCol(bsDraw.vis.x + bsDraw.vis.w * 0.5),
          row: toRow(bsDraw.vis.y + bsDraw.vis.h + cs * 0.30),
          facePt: { col: toCol(bsDraw.vis.x + bsDraw.vis.w * 0.5), row: toRow(bsDraw.vis.y + bsDraw.vis.h * 0.5) },
          fallbackFacing: 'up'
        },
        cabinet: {
          col: toCol(cabDraw.vis.x + cabDraw.vis.w * 0.5),
          row: toRow(cabDraw.vis.y + cabDraw.vis.h + cs * 0.30),
          facePt: { col: toCol(cabDraw.vis.x + cabDraw.vis.w * 0.5), row: toRow(cabDraw.vis.y + cabDraw.vis.h * 0.5) },
          fallbackFacing: 'up'
        },
        calendar: {
          col: toCol(calDraw.vis.x + calDraw.vis.w * 0.5),
          row: toRow(calDraw.vis.y + calDraw.vis.h + cs * (calCfg.isWallPanel ? 0.52 : 0.32)),
          facePt: { col: toCol(calDraw.vis.x + calDraw.vis.w * 0.5), row: toRow(calDraw.vis.y) },
          fallbackFacing: 'up'
        },
        reception: rec.isLShape
          ? {
            col: toCol(recDraw.vis.x + recDraw.vis.w + cs * 0.26),
            row: toRow(cliY + cs * 0.72),
            facePt: { col: toCol(cliX + cs * 0.5), row: toRow(cliY + cs * 0.6) },
            fallbackFacing: 'left'
          }
          : {
            col: toCol(cliX + cs * 0.5),
            row: toRow(recDraw.vis.y - cs * 0.22),
            facePt: { col: toCol(cliX + cs * 0.5), row: toRow(cliY + cs * 0.5) },
            fallbackFacing: 'down'
          }
      };
      if (compDraw) {
        hotspotSpots.competition = {
          col: toCol(compDraw.vis.x - cs * 0.28),
          row: toRow(compDraw.vis.y + compDraw.vis.h * 0.72),
          facePt: { col: toCol(compDraw.vis.x + compDraw.vis.w * 0.5), row: toRow(compDraw.vis.y + compDraw.vis.h * 0.5) },
          fallbackFacing: 'right'
        };
      }
      if (trophySpotRect) {
        hotspotSpots.trophy = {
          col: toCol(trophySpotRect.tx + trophySpotRect.tw * 0.5),
          row: toRow(boundsInfo.innerTopY + cs * 0.42),
          facePt: { col: toCol(trophySpotRect.tx + trophySpotRect.tw * 0.5), row: toRow(wallTopY) },
          fallbackFacing: 'up'
        };
      }
      const staffSpots = {};
      hitStaffBoxes.forEach(sb => {
        if (sb.facing === 'east') {
          staffSpots[sb.id] = {
            col: toCol(sb.x - cs * 0.30),
            row: toRow(sb.y + sb.h * 0.68),
            facePt: { col: toCol(sb.anchorX), row: toRow(sb.anchorY + cs * 0.45) },
            fallbackFacing: 'right'
          };
        } else if (sb.facing === 'west') {
          staffSpots[sb.id] = {
            col: toCol(sb.x + sb.w + cs * 0.30),
            row: toRow(sb.y + sb.h * 0.68),
            facePt: { col: toCol(sb.anchorX), row: toRow(sb.anchorY + cs * 0.45) },
            fallbackFacing: 'left'
          };
        } else {
          staffSpots[sb.id] = {
            col: toCol(sb.anchorX),
            row: toRow(sb.y + sb.h + cs * 0.28),
            facePt: { col: toCol(sb.anchorX), row: toRow(sb.anchorY + cs * 0.4) },
            fallbackFacing: 'up'
          };
        }
      });
      const tempNav = {
        cs, oy,
        minC: navMinC, maxC: navMaxC,
        minR: navMinR, maxR: navMaxR,
        obstacles: navObstacles,
        hotspotSpots,
        staffSpots,
        floorPx: {
          x0: boundsInfo.innerLeft,
          x1: boundsInfo.innerRight,
          y0: boundsInfo.innerTopY,
          y1: boundsInfo.innerBotY
        },
        exitHint: {
          seatC: (bossCharX + cs * 0.5) / cs,
          exitR: (bossDraw.vis.y + bossDraw.vis.h + cs * 0.22 - oy) / cs,
          leftExitC: (bossDraw.vis.x - cs * 0.26) / cs,
          midDeskR: (bossDraw.vis.y + bossDraw.vis.h * 0.65 - oy) / cs
        }
      };
      lastOfficeNav = tempNav;
    }

    renderQueue.push({
      sortY: rec.isLShape
        ? (recDraw.vis.y + recDraw.vis.h * 0.44)
        : (recDraw.vis.y + recDraw.vis.h - 2),
      draw: () => global.PixelAssets.drawSprite(ctx, rec.spr || 'off_counter', recDraw.dx, recDraw.dy, recDraw.dw, recDraw.dh)
    });

    renderQueue.push({
      sortY: cliY + cs * 0.92,
      draw: () => {
        const cliPrefix = getClientCharPrefix(snap.receptionClient);
        const cliFrame = (snap.missionMode === 'result' || snap.missionMode === 'search' || snap.missionMode === 'tutorial_start') ? (fastTick % 2) : (tick % 2);
        const cliBob = (snap.missionMode === 'result' || snap.missionMode === 'tutorial_start') ? -((fastTick % 2) * 2) : 0;
        global.PixelAssets.drawSprite(ctx, `${cliPrefix}_${cliFrame}`, cliX, cliY + cliBob, cs, cs);
        if (interactive) {
          if (snap.missionMode === 'result') {
            drawAlertBadge(ctx, cliX + cs * 0.5, cliY - 6, '★引渡', '#d97706', '#fef08a', cliBob);
          } else if (snap.missionMode === 'tutorial_start') {
            drawAlertBadge(ctx, cliX + cs * 0.5, cliY - 6, '★初回', '#d97706', '#fef08a', cliBob);
          } else if (snap.missionMode === 'resume' || snap.missionMode === 'current') {
            drawAlertBadge(ctx, cliX + cs * 0.5, cliY - 6, '設計中', '#2563eb', '#bfdbfe', cliBob);
          } else if (snap.isAtCap) {
            drawAlertBadge(ctx, cliX + cs * 0.5, cliY - 6, '! 上限', '#be123c', '#fecdd3', 0);
          } else if (snap.hasSpecialWaiting) {
            drawAlertBadge(ctx, cliX + cs * 0.5, cliY - 6, '★特注', '#7c3aed', '#e9d5ff', (fastTick % 2 === 0 ? -1 : 0));
          } else {
            drawAlertBadge(ctx, cliX + cs * 0.5, cliY - 6, '!', '#059669', '#a7f3d0', (fastTick % 2 === 0 ? -1 : 0));
          }
        }
      }
    });

    renderQueue.sort((a, b) => a.sortY - b.sortY);
    renderQueue.forEach(item => item.draw());

    // 6. 太い濃紺外壁フレーム（2パス接続）＆ 南側外観ファサード＋玄関ドア＋アルミ外観窓
    const isWideDoor = layout.level >= 3;
    const doorW = Math.round(cs * (isWideDoor ? 0.88 : 0.70));
    const doorX = Math.round(rec.doorC * cs + (cs - doorW) * 0.5);
    const doorStartX = Math.max(rx + halfT + 2, doorX - 1);
    const doorEndX = Math.min(rx + rw - halfT - 2, doorX + doorW + 1);

    drawPerimeterFrame(ctx, rx, wallTopY, rw, wallH + rh, doorStartX, doorEndX, wallThick);

    const extTopY = frontWallY + halfT;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.20)';
    ctx.fillRect(rx - halfT, extTopY + extH, rw + wallThick, 3);
    ctx.fillStyle = layout.facadeColor || '#e2e8f0';
    ctx.fillRect(rx - halfT + 1, extTopY, rw + wallThick - 2, extH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(rx - halfT + 1, extTopY + Math.round(extH * 0.44), rw + wallThick - 2, 1);
    ctx.fillStyle = layout.facadeTrim || '#475569';
    ctx.fillRect(rx - halfT + 1, extTopY + extH - 3, rw + wallThick - 2, 3);

    // 南外壁外観窓（玄関ドアと重ならないもの）
    (layout.facadeWindows || []).forEach(fc => {
      const fx = fc * cs;
      if (fx + cs * 0.8 < doorStartX - 3 || fx + cs * 0.2 > doorEndX + 3) {
        drawFacadeWindow(ctx, fx, extTopY, cs, extH, layout);
      }
    });

    // 南側玄関ドア & ウェルカムマット
    const doorFullY = frontWallY - halfT + 1;
    const doorFullH = extH + halfT - 1;
    if (layout.facadeStyle === 'home') {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(doorStartX, doorFullY, doorEndX - doorStartX, doorFullH);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(doorStartX + 2, doorFullY + 1, doorEndX - doorStartX - 4, doorFullH - 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(Math.round((doorStartX + doorEndX) / 2) - 3, doorFullY + 3, 6, Math.max(3, doorFullH - 8));
      ctx.fillStyle = '#facc15';
      ctx.fillRect(doorEndX - 5, doorFullY + Math.round(doorFullH * 0.52), 2, 2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(doorStartX + 1, extTopY + extH + 1, doorEndX - doorStartX - 2, Math.max(3, Math.round(cs * 0.11)));
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(doorStartX, doorFullY, doorEndX - doorStartX, doorFullH);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(doorStartX + 2, doorFullY + 1, doorEndX - doorStartX - 4, doorFullH - 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(doorStartX + 3, doorFullY + 2, Math.max(3, Math.floor((doorEndX - doorStartX) * 0.35)), doorFullH - 4);
      ctx.fillStyle = isWideDoor ? '#facc15' : '#e2e8f0';
      ctx.fillRect(Math.round((doorStartX + doorEndX) / 2), doorFullY + 1, 1, doorFullH - 2);
      ctx.fillStyle = layout.level >= 4 ? '#be123c' : '#0284c7';
      ctx.fillRect(doorStartX + 1, extTopY + extH + 1, doorEndX - doorStartX - 2, Math.max(3, Math.round(cs * 0.11)));
    }

    if (interactive && compDraw && compCfg && snap.compHeldNow) {
      const bob = (fastTick % 2 === 0) ? -2 : 0;
      drawAlertBadge(ctx, compDraw.vis.x + compDraw.vis.w * 0.5, compDraw.vis.y - 6, '🏆開催', '#d97706', '#fef08a', bob);
    }

    // 季節の空中粒子（室内を even-odd で抜いて外構にだけ舞わせる）
    drawSeasonalAirParticles(
      ctx,
      -oxOff, extViewW - oxOff, -oyOff, extViewH - oyOff,
      rx - halfT, wallTopY - halfT, rx + rw + halfT, frontWallY + halfT + extH,
      cs, now, season
    );

    if (!interactive) {
      ctx.restore();
      return;
    }

    // 7. 実描画境界ベースの 5大リンクホットスポット構築
    const missionLabelMap = {
      result: '引渡確認',
      tutorial_start: '初回案件',
      resume: `設計再開(${snap.attempts})`,
      current: '設計開始',
      capped: `上限(${snap.activeCount}/${snap.maxCap})`,
      search: '新規案件'
    };
    const missionColorMap = {
      result: '#f59e0b',
      tutorial_start: '#f59e0b',
      resume: '#38bdf8',
      current: '#38bdf8',
      capped: '#fb7185',
      search: '#38bdf8'
    };

    const isTutStart = snap.tutorialPhase === 'start_home';
    const isTutAdvance = snap.tutorialPhase === 'home_advance_month';
    const tutTargetId = isTutStart ? 'reception' : (isTutAdvance ? 'calendar' : null);

    const cliVisMinX = cliX + cs * 0.16;
    const cliVisMaxX = cliX + cs * 0.84;
    const cliVisMinY = cliY + cs * 0.10;
    const cliVisMaxY = cliY + cs * 0.94;

    const recMinX = Math.min(recDraw.vis.x, cliVisMinX) - 2;
    const recMinY = Math.min(recDraw.vis.y, cliVisMinY) - 2;
    const recMaxX = Math.max(recDraw.vis.x + recDraw.vis.w, cliVisMaxX) + 2;
    const recMaxY = Math.max(recDraw.vis.y + recDraw.vis.h, cliVisMaxY) + 2;

    const bossTopY = Math.min(bossDraw.vis.y, bossCharTopY + 3);
    const bossBotY = bossDraw.vis.y + bossDraw.vis.h;

    const rawHotspots = [
      {
        id: 'bookshelf',
        x: Math.round(bsDraw.vis.x - 2),
        y: Math.round(bsDraw.vis.y - 2),
        w: Math.round(bsDraw.vis.w + 4),
        h: Math.round(bsDraw.vis.h + 4),
        tagX: bsDraw.vis.x + bsDraw.vis.w * 0.48,
        tagY: bsDraw.vis.y + bsDraw.vis.h + 7,
        tagText: snap.furnTotal > 0
          ? `図鑑 ${snap.comboFound + snap.furnFound}/${snap.comboTotal + snap.furnTotal}`
          : `記録帳 ${snap.comboFound}/${snap.comboTotal}`,
        tagColor: '#fbbf24',
        tagUrgent: false
      },
      {
        id: 'calendar',
        x: Math.round(calDraw.vis.x - 3),
        y: Math.round(calDraw.vis.y - 2),
        w: Math.round(calDraw.vis.w + 6),
        h: Math.round(calDraw.vis.h + 5),
        tagX: calDraw.vis.x + calDraw.vis.w * 0.5,
        tagY: calDraw.vis.y + calDraw.vis.h + (calCfg.isWallPanel ? 3 : 7),
        tagText: '月を進める',
        tagColor: isTutAdvance ? '#f59e0b' : '#f472b6',
        tagUrgent: isTutAdvance
      },
      {
        id: 'cabinet',
        x: Math.round(cabDraw.vis.x - 2),
        y: Math.round(cabDraw.vis.y - 2),
        w: Math.round(cabDraw.vis.w + 4),
        h: Math.round(cabDraw.vis.h + 4),
        tagX: cabDraw.vis.x + cabDraw.vis.w * 0.5,
        tagY: cabDraw.vis.y + cabDraw.vis.h + 6,
        tagText: snap.vacantCount > 0 ? `物件(空${snap.vacantCount})` : `物件 ${snap.activeCount}/${snap.maxCap}`,
        tagColor: snap.vacantCount > 0 ? '#fb7185' : '#34d399',
        tagUrgent: snap.vacantCount > 0
      },
      {
        id: 'boss',
        x: Math.round(bossDraw.vis.x - 2),
        y: Math.round(bossTopY),
        w: Math.round(bossDraw.vis.w + 4),
        h: Math.round(bossBotY - bossTopY + 3),
        tagX: bossDraw.vis.x + bossDraw.vis.w * 0.5,
        tagY: bossBotY + 7,
        tagText: '会社経営',
        tagColor: '#facc15',
        tagUrgent: false
      },
      {
        id: 'reception',
        x: Math.round(recMinX),
        y: Math.round(recMinY),
        w: Math.round(recMaxX - recMinX),
        h: Math.round(recMaxY - recMinY),
        tagX: rec.tagXOffset !== undefined
          ? (recDraw.dx + rec.tagXOffset * cs)
          : (recDraw.vis.x + recDraw.vis.w * 0.5),
        tagY: recDraw.vis.y - 9,
        tagText: missionLabelMap[snap.missionMode] || '新規案件',
        tagColor: missionColorMap[snap.missionMode] || '#38bdf8',
        tagUrgent: snap.missionMode === 'result' || isTutStart
      }
    ];

    if (compDraw && compCfg) {
      rawHotspots.push({
        id: 'competition',
        x: Math.round(compDraw.vis.x - 3),
        y: Math.round(compDraw.vis.y - 3),
        w: Math.round(compDraw.vis.w + 6),
        h: Math.round(compDraw.vis.h + 6),
        tagX: compDraw.vis.x + compDraw.vis.w * 0.5,
        tagY: Math.min(extViewH - oyOff - 17, compDraw.vis.y + compDraw.vis.h + 4),
        tagText: snap.compGoldCount > 0 ? `コンペ ${snap.compGoldCount}/${snap.compTotal}` : 'コンペ',
        tagColor: snap.compHeldNow ? '#fde047' : '#fbbf24',
        tagUrgent: snap.compHeldNow
      });
    }

    if (trophySpotRect) {
      rawHotspots.push({
        id: 'trophy',
        x: Math.round(trophySpotRect.tx - 6),
        y: Math.round(wallTopY - 2),
        w: Math.round(Math.max(28, trophySpotRect.tw + 12)),
        h: Math.round(Math.max(24, wallH + 4)),
        tagX: trophySpotRect.tx + trophySpotRect.tw * 0.5,
        tagY: Math.max(2, wallTopY - 14),
        tagText: '🏆表彰状',
        tagColor: '#f59e0b',
        tagUrgent: false
      });
    }

    // 8. チュートリアルスポットライト＆ホバーハイライト
    if (tutTargetId) {
      const tutBox = rawHotspots.find(h => h.id === tutTargetId);
      if (tutBox) {
        const pulse = 0.55 + 0.4 * Math.sin(now * 0.006);
        ctx.save();
        ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.fillStyle = `rgba(251, 191, 36, ${(0.12 * pulse).toFixed(2)})`;
        ctx.fillRect(tutBox.x - 2, tutBox.y - 2, tutBox.w + 4, tutBox.h + 4);
        ctx.strokeRect(tutBox.x - 2, tutBox.y - 2, tutBox.w + 4, tutBox.h + 4);
        ctx.restore();
      }
    }

    if (hoverTargetId) {
      const targetBox = rawHotspots.find(h => h.id === hoverTargetId) || hitStaffBoxes.find(s => s.id === hoverTargetId);
      if (targetBox) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.92)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(targetBox.x, targetBox.y, targetBox.w, targetBox.h, 5);
        else ctx.rect(targetBox.x, targetBox.y, targetBox.w, targetBox.h);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9. スリムガイドピル表示
    hitHotspots = rawHotspots.map(h => {
      let pillRect = null;
      if (guidesEnabled || tutTargetId === h.id) {
        pillRect = drawGuidePill(ctx, h.tagX, h.tagY, h.tagText, h.tagColor, h.tagUrgent, fastTick % 2 === 0);
      }
      return { ...h, pillRect };
    });

    // 10. スタッフ吹き出し
    if (activeBubble) {
      if (now > activeBubble.expiresAt) {
        activeBubble = null;
      } else {
        drawStaffSpeechBubble(ctx, activeBubble);
      }
    }
    ctx.restore();

    const rankSub = document.getElementById('office-rank-subtitle');
    if (rankSub && snap.rankDef) {
      rankSub.textContent = `${snap.rankDef.desc.replace(/。$/, '')} (${layout.cols}×${layout.rows})`;
    }
    const emptyText = document.getElementById('office-staff-count-badge');
    if (emptyText) {
      emptyText.textContent = `社員 ${snap.hiredStaff.length}/${snap.deskCount}人`;
    }
  }

  function isOfficeScreenVisible() {
    const sc = document.getElementById('screen-home');
    return Boolean(sc && sc.classList.contains('active'));
  }

  function loop(now) {
    if (!isOfficeScreenVisible()) {
      rafId = null;
      return;
    }
    const fastMode = (bossWalk.mode === 'walking' || bossWalk.mode === 'returning' || Boolean(bossWalk.ripple));
    if (now - lastDrawAt >= (fastMode ? 55 : 85)) {
      lastDrawAt = now;
      renderOffice(now);
    }
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    lastDrawAt = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function findTargetAt(px, py) {
    for (let i = hitHotspots.length - 1; i >= 0; i--) {
      const p = hitHotspots[i].pillRect;
      if (p && px >= p.x - 3 && px <= p.x + p.w + 3 && py >= p.y - 3 && py <= p.y + p.h + 3) {
        return { kind: 'hotspot', id: hitHotspots[i].id };
      }
    }
    for (let i = hitStaffBoxes.length - 1; i >= 0; i--) {
      const sb = hitStaffBoxes[i];
      if (px >= sb.x && px <= sb.x + sb.w && py >= sb.y && py <= sb.y + sb.h) {
        return { kind: 'staff', box: sb };
      }
    }
    for (let i = hitHotspots.length - 1; i >= 0; i--) {
      const h = hitHotspots[i];
      if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) {
        return { kind: 'hotspot', id: h.id };
      }
    }
    return null;
  }

  function buildStaffLines(staff, cycleIdx) {
    if (!staff) {
      return ['🪑 空席のPCデスクです', '社長机 → 人事で社員を雇用できます！'];
    }
    const defs = (typeof STAFF_SKILL_DEFS !== 'undefined') ? STAFF_SKILL_DEFS : {};
    const skills = Array.isArray(staff.skills) ? staff.skills : [];
    const primary = skills[0] ? defs[skills[0].id] : null;
    const skillStr = primary
      ? `${primary.name} Lv.${skills[0].level || 1}`
      : (staff.role || 'スタッフ');
    const aptDef = (staff.aptitude && global.DXStaff && global.DXStaff.getAptitudeDef)
      ? global.DXStaff.getAptitudeDef(staff.aptitude)
      : null;
    const aptTxt = aptDef ? ` / 適性:${aptDef.shortName}` : '';

    const rankQuote = staff.rank === 'expert'
      ? `${staff.name}「統括として完璧な提案を！」`
      : (staff.rank === 'specialist'
        ? `${staff.name}「主任として設計も抜かりなく！」`
        : `${staff.name}「良い物件を作りましょう！」`);

    const linesByMode = [
      [`${staff.name} (${staff.stars || '★'}${aptTxt})`, `得意: ${skillStr}`],
      [`${staff.name}「間取りお任せを！」`, `月給: ${Number(staff.salary || 0).toFixed(1)}万 / 業務中`],
      [rankQuote, `${staff.role || '設計スタッフ'}として活躍中！`]
    ];
    if (staff.activeTraining) {
      const t = staff.activeTraining;
      const tDef = defs[t.skillId];
      linesByMode.push([
        `📚 ${staff.name} (${t.courseName})`,
        `「${tDef ? tDef.name : t.skillId}」修得中・あと${t.remainingMonths}ヶ月！`
      ]);
    }
    return linesByMode[cycleIdx % linesByMode.length];
  }

  function showStaffBubble(box, now = performance.now()) {
    const count = (bubbleTapCounts[box.id] || 0);
    bubbleTapCounts[box.id] = count + 1;
    activeBubble = {
      targetId: box.id,
      x: box.anchorX,
      y: box.anchorY,
      lines: buildStaffLines(box.staff, count),
      expiresAt: now + 3600
    };
  }

  function triggerHotspot(id) {
    if (typeof initAudio === 'function') initAudio();
    if (typeof playSound === 'function') playSound('tap');

    const tutPhase = (typeof GameState !== 'undefined' && GameState && GameState.tutorialPhase) ? GameState.tutorialPhase : 'done';
    if (tutPhase === 'start_home' && id !== 'reception') {
      const h = hitHotspots.find(x => x.id === id);
      activeBubble = {
        targetId: id,
        x: h ? h.x + h.w * 0.5 : logicalW * 0.5,
        y: h ? Math.max(24, h.y + 4) : logicalH * 0.45,
        lines: ['💡 初回チュートリアル中', 'まずは左下の「受付（初回案件）」をタップ！'],
        expiresAt: performance.now() + 3200
      };
      renderOffice(performance.now());
      return;
    }
    if (tutPhase === 'home_advance_month' && id !== 'calendar') {
      const h = hitHotspots.find(x => x.id === id);
      activeBubble = {
        targetId: id,
        x: h ? h.x + h.w * 0.5 : logicalW * 0.5,
        y: h ? Math.max(24, h.y + 4) : logicalH * 0.45,
        lines: ['💡 初回チュートリアル中', '北壁の「カレンダー／ボード（月を進める）」をタップ！'],
        expiresAt: performance.now() + 3200
      };
      renderOffice(performance.now());
      return;
    }

    if (id === 'reception') {
      if (typeof global.openHomeMissionFlow === 'function') global.openHomeMissionFlow();
      return;
    }
    if (id === 'boss') {
      if (typeof openCompanyUpgradeModal === 'function') openCompanyUpgradeModal('company');
      return;
    }
    if (id === 'bookshelf') {
      if (typeof openRecordsModal === 'function') openRecordsModal();
      return;
    }
    if (id === 'cabinet') {
      if (typeof updateHomeUI === 'function') updateHomeUI();
      const modal = document.getElementById('office-properties-modal');
      if (modal) modal.style.display = 'flex';
      return;
    }
    if (id === 'calendar') {
      if (typeof openSkipModal === 'function') openSkipModal();
      return;
    }
    if (id === 'competition') {
      if (global.DXCompetition && typeof global.DXCompetition.openModal === 'function') {
        global.DXCompetition.openModal();
      }
      return;
    }
    if (id === 'trophy') {
      if (typeof openEndingModal === 'function') openEndingModal(false);
    }
  }

  function syncGuideToggleButton() {
    const btn = document.getElementById('btn-toggle-office-guides');
    if (!btn) return;
    if (guidesEnabled) {
      btn.classList.add('is-on');
      btn.innerHTML = `<i class="ph-bold ph-tag"></i> ガイド: ON`;
      btn.title = 'オブジェクト名ガイドを非表示にする';
    } else {
      btn.classList.remove('is-on');
      btn.innerHTML = `<i class="ph-bold ph-tag"></i> ガイド: OFF`;
      btn.title = 'オブジェクト名ガイドを表示する';
    }
  }

  function bindEvents() {
    canvasEl = document.getElementById('office-canvas');
    if (!canvasEl) return;

    const getLogicalXY = (e) => {
      const rect = canvasEl.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (viewW / Math.max(1, rect.width)) - officeOriginX,
        y: (e.clientY - rect.top) * (viewH / Math.max(1, rect.height)) - officeOriginY
      };
    };

    canvasEl.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const pt = getLogicalXY(e);
      const hit = findTargetAt(pt.x, pt.y);
      const newId = hit ? (hit.kind === 'hotspot' ? hit.id : hit.box.id) : null;
      canvasEl.style.cursor = newId ? 'pointer' : 'default';
      if (newId !== hoverTargetId) {
        hoverTargetId = newId;
        renderOffice(performance.now());
      }
    });

    canvasEl.addEventListener('pointerleave', () => {
      if (hoverTargetId !== null) {
        hoverTargetId = null;
        canvasEl.style.cursor = 'default';
        renderOffice(performance.now());
      }
    });

    canvasEl.addEventListener('click', (e) => {
      const pt = getLogicalXY(e);
      const hit = findTargetAt(pt.x, pt.y);
      if (!hit) {
        let dirty = false;
        if (activeBubble) {
          activeBubble = null;
          dirty = true;
        }
        if (tryStartBossWalk(pt.x, pt.y)) {
          if (typeof initAudio === 'function') initAudio();
          if (typeof playSound === 'function') playSound('tap');
          dirty = true;
        }
        if (dirty) renderOffice(performance.now());
        return;
      }
      if (hit.kind === 'staff') {
        dispatchBossAction('staff', hit.box.id, hit.box);
        return;
      }
      if (hit.kind === 'hotspot') {
        dispatchBossAction('hotspot', hit.id);
      }
    });

    document.getElementById('btn-toggle-office-guides')?.addEventListener('click', () => {
      if (typeof initAudio === 'function') initAudio();
      if (typeof playSound === 'function') playSound('tap');
      guidesEnabled = !guidesEnabled;
      try { localStorage.setItem(GUIDE_STORAGE_KEY, guidesEnabled ? '1' : '0'); } catch (e) {}
      syncGuideToggleButton();
      renderOffice(performance.now());
    });

    window.addEventListener('resize', () => {
      if (isOfficeScreenVisible()) renderOffice(performance.now());
    });

    syncGuideToggleButton();
  }

  function init() {
    if (initialized) return;
    initialized = true;
    if (global.PixelAssets) global.PixelAssets.initAllAssets();
    bindEvents();
    if (isOfficeScreenVisible()) {
      renderOffice(performance.now());
      startLoop();
    }
  }

  function refresh() {
    if (!initialized) init();
    if (isOfficeScreenVisible()) {
      renderOffice(performance.now());
      startLoop();
    } else {
      stopLoop();
    }
  }

  global.PixelOffice = {
    init,
    refresh,
    renderOffice,
    renderOfficeBackdrop,
    startLoop,
    stopLoop,
    isGuidesEnabled: () => guidesEnabled
  };
})(window);
