'use strict';
/**
 * dx_competition.js
 * Floor Plan DX版 第3段階 C-1（建築設計コンペ）
 * - 年4回（2月・5月・8月・11月）定期開催の全13大会（入門1 + 一般4 + 上級4 + 4大大会4）
 * - デッキ方式3種：完全指定（fixed） / 指定枠＋α（semi） / 自由デッキ（free）
 * - 主催者支給モデル予算 + 先払い参加費（銅賞で±0）+ 完全1発勝負（再設計不可・提出/棄権で1ヶ月進行）
 * - 事務所移転の必須関門（各階級独立）＋ 受賞結果・図鑑・実績反映
 */
(function (global) {
  const COMP_MONTHS = [2, 5, 8, 11];
  const SEASON_LABELS = {
    0: '通年（2・5・8・11月）',
    2: '2月・冬開催',
    5: '5月・春開催',
    8: '8月・夏開催',
    11: '11月・秋開催'
  };

  const TIER_META = {
    entry:    { id: 'entry',    label: '入門',     badgeCls: 'dxc-tier-entry',    order: 0 },
    standard: { id: 'standard', label: '一般',     badgeCls: 'dxc-tier-std',      order: 1 },
    advanced: { id: 'advanced', label: '上級',     badgeCls: 'dxc-tier-adv',      order: 2 },
    major:    { id: 'major',    label: '4大大会', badgeCls: 'dxc-tier-major',    order: 3 }
  };

  const RANK_SCORE = { none: 0, bronze: 1, silver: 2, gold: 3 };
  const RANK_LABELS = {
    gold:   { icon: '🥇', name: '金賞', cls: 'gold' },
    silver: { icon: '🥈', name: '銀賞', cls: 'silver' },
    bronze: { icon: '🥉', name: '銅賞', cls: 'bronze' },
    none:   { icon: '📄', name: '選外', cls: 'none' }
  };

  /* ============================================================
     1. 審査ボーナス用 共通ヘルパー（テーマ評価）
  ============================================================ */
  function countPositiveCombos(combos) {
    return (combos || []).filter(c => c && c.bonus > 0).length;
  }

  function countFunnyCombos(combos) {
    return (combos || []).filter(c => c && c.type === 'funny' && (c.bonus || 0) >= 0).length;
  }

  function hasAnyComboNamed(combos, names) {
    if (!Array.isArray(combos) || !Array.isArray(names)) return false;
    return combos.some(c => c && names.includes(c.name));
  }

  function matchesBonusTarget(d, names) {
    if (hasAnyComboNamed(d && d.combos, names)) return true;
    if (Array.isArray(names) && names.includes('家事回遊動線') && d && d.hasCirculation) return true;
    return false;
  }

  function countNamedCombos(combos, names) {
    if (!Array.isArray(combos) || !Array.isArray(names)) return 0;
    return combos.filter(c => c && names.includes(c.name)).length;
  }

  const BONUS_BUILDERS = {
    no_ng: (pts = 12) => ({
      id: 'b_no_ng',
      pts,
      label: `NGコンボなし (+${pts}点)`,
      check: (d) => d.ngCount === 0
    }),
    budget_margin: (pct = 15, pts = 10) => ({
      id: `b_budget_${pct}`,
      pts,
      label: `モデル予算 ${pct}%以上残し (+${pts}点)`,
      check: (d) => d.budgetLimit > 0 && (d.budgetLimit - d.totalSpent) >= d.budgetLimit * (pct / 100) - 0.05
    }),
    good_combo_count: (need = 2, pts = 12, labelOverride = null) => ({
      id: `b_gcombo_${need}`,
      pts,
      label: labelOverride ? `${labelOverride} (+${pts}点)` : `良コンボ ${need}種以上 (+${pts}点)`,
      check: (d) => countPositiveCombos(d.combos) >= need
    }),
    named_any: (id, label, names, pts = 14) => ({
      id,
      pts,
      label: `${label} (+${pts}点)`,
      check: (d) => matchesBonusTarget(d, names)
    }),
    named_multi: (id, label, names, need = 2, pts = 16) => ({
      id,
      pts,
      label: `${label} (+${pts}点)`,
      check: (d) => countNamedCombos(d.combos, names) >= need
    }),
    floor_under: (maxCells, pts = 14) => ({
      id: `b_floor_${maxCells}`,
      pts,
      label: `延床 ${maxCells}マス以下 (+${pts}点)`,
      check: (d) => d.floorCells > 0 && d.floorCells <= maxCells
    }),
    closet_cells: (need, pts = 10) => ({
      id: `b_closet_${need}`,
      pts,
      label: `収納合計 ${need}マス以上 (+${pts}点)`,
      check: (d) => (d.counts.closetCells || 0) >= need
    }),
    funny_count: (need, pts = 16) => ({
      id: `b_funny_${need}`,
      pts,
      label: `珍間取りコンボ ${need}種以上 (+${pts}点)`,
      check: (d) => countFunnyCombos(d.combos) >= need
    }),
    high_sat: (need = 92, pts = 10) => ({
      id: `b_sat_${need}`,
      pts,
      label: `住居満足度 ${need}%以上 (+${pts}点)`,
      check: (d) => (d.sat || 0) >= need
    })
  };

  /* ============================================================
     2. 全13大会マスタ定義
     - すべての fixed / baseDeckIds は初期解放(unlockCost=0) または
       当該大会の requiredPieces に含まれるピースのみ使用
  ============================================================ */
  const COMPETITIONS = [
    // --- 入門（共通1大会｜Rank 1〜） ---
    {
      id: 'comp_entry_rookie',
      tier: 'entry',
      seasonMonth: 0,
      minOfficeLevel: 0,
      name: 'ルーキー設計杯',
      tagline: '基本間取りで腕試し。初期構成の共通デッキで競う入門戦',
      avatar: '🔰',
      deckMode: 'fixed',
      fixedDeckIds: [
        'corr-1', 'corr-1', 'corr-i2', 'corr-i2', 'corr-l',
        'k-1', 'dk-22',
        'room-22', 'room-22', 'room-22',
        'toilet', 'toilet', 'wash', 'bath', 'unit-bath', 'closet'
      ],
      requiredPieces: [],
      entryFee: 15,
      prizes: { bronze: 15, silver: 35, gold: 65 },
      lotPool: ['rect_4x6', 'rect_6x4', 'square_xs', 'compact_l'],
      locationPool: ['park_south', 'station_front', 'sakura_alley'],
      budgetOptions: [84, 88, 92],
      maxFloorOptions: null,
      baseReqKeys: ['btsep', 'reach'],
      extraReqPool: [['opt-closet'], ['opt-wash']],
      goldScore: 82,
      silverScore: 64,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(2, 12),
        BONUS_BUILDERS.no_ng(11),
        BONUS_BUILDERS.budget_margin(15, 12)
      ]
    },

    // --- 一般（4季｜Rank 2〜｜指定枠＋α） ---
    {
      id: 'comp_std_winter',
      tier: 'standard',
      seasonMonth: 2,
      minOfficeLevel: 1,
      name: '冬・ローコスト設計賞',
      tagline: '限られたモデル予算を削り出す省コスト設計勝負',
      avatar: '❄️',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-1', 'corr-i2', 'corr-l',
        'k-1', 'k-1', 'dk-22',
        'room-22', 'room-22', 'room-22',
        'toilet', 'wash', 'bath', 'unit-bath', 'closet'
      ],
      requiredPieces: [],
      entryFee: 35,
      prizes: { bronze: 35, silver: 75, gold: 140 },
      lotPool: ['rect_4x5', 'rect_4x6', 'rect_6x4', 'square_xs'],
      locationPool: ['station_front', 'park_south', 'sakura_alley'],
      budgetOptions: [70, 74, 78],
      maxFloorOptions: null,
      baseReqKeys: ['btsep', 'reach'],
      extraReqPool: [['ldk1_room1'], ['opt-kitchen', 'opt-closet']],
      goldScore: 84,
      silverScore: 66,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.budget_margin(18, 15),
        BONUS_BUILDERS.no_ng(10),
        BONUS_BUILDERS.good_combo_count(2, 10)
      ]
    },
    {
      id: 'comp_std_spring',
      tier: 'standard',
      seasonMonth: 5,
      minOfficeLevel: 1,
      name: '春・家事ラク動線賞',
      tagline: 'LDK・洗面・水回りをなめらかに繋ぐ生活動線を審査',
      avatar: '🌷',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-i2', 'corr-i3', 'corr-l',
        'k-1', 'dk-22', 'dk-22',
        'room-22', 'room-22', 'room-22',
        'toilet', 'wash', 'wash', 'bath', 'closet'
      ],
      requiredPieces: ['corr-i3'],
      entryFee: 35,
      prizes: { bronze: 35, silver: 75, gold: 140 },
      lotPool: ['compact_l', 'compact_u', 'mini_l', 'square_s'],
      locationPool: ['park_south', 'sakura_alley', 'station_front'],
      budgetOptions: [96, 102, 108],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'wash', 'reach'],
      extraReqPool: [['opt-housework'], ['opt-plumbing']],
      goldScore: 84,
      silverScore: 66,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_housework', '家事ラク動線成立', ['家事ラク動線', '神家事動線'], 13),
        BONUS_BUILDERS.named_any('b_wet', '水回り集約成立', ['水回り集約'], 12),
        BONUS_BUILDERS.no_ng(10)
      ]
    },
    {
      id: 'comp_std_summer',
      tier: 'standard',
      seasonMonth: 8,
      minOfficeLevel: 1,
      name: '夏・収納スマート住宅賞',
      tagline: '豊富な収納量と遮音・快適性を両立する都市型プラン',
      avatar: '🌻',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-i2', 'corr-l',
        'k-1', 'dk-22',
        'room-22', 'room-22', 'room-22',
        'toilet', 'wash', 'bath', 'closet', 'closet', 'closet-2', 'closet-2'
      ],
      requiredPieces: ['closet-2'],
      entryFee: 35,
      prizes: { bronze: 35, silver: 75, gold: 140 },
      lotPool: ['compact_l', 'mini_l', 'rect_7x5', 'square_s'],
      locationPool: ['highway_road', 'station_front', 'park_south'],
      budgetOptions: [94, 100, 106],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'closet2', 'reach'],
      extraReqPool: [['opt-closet2'], ['opt-soundproof']],
      goldScore: 84,
      silverScore: 66,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.closet_cells(4, 13),
        BONUS_BUILDERS.named_any('b_storage_sound', '倉庫・防音系コンボ成立', ['倉庫付き物件', '収納が本体', '完全防音', '防音緩衝レイアウト'], 12),
        BONUS_BUILDERS.no_ng(10)
      ]
    },
    {
      id: 'comp_std_autumn',
      tier: 'standard',
      seasonMonth: 11,
      minOfficeLevel: 1,
      name: '秋・採光ファミリー2LDK賞',
      tagline: '家族がくつろぐ明るいLDKと豊かな窓・庭を評価',
      avatar: '🍁',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-i2', 'corr-i2', 'corr-l',
        'k-1', 'dk-22', 'dk-22',
        'room-22', 'room-22', 'room-22', 'room-22',
        'toilet', 'wash', 'bath', 'closet', 'closet'
      ],
      requiredPieces: [],
      entryFee: 35,
      prizes: { bronze: 35, silver: 75, gold: 140 },
      lotPool: ['square_s', 'wide_rect', 'rect_6x7', 'convex_t'],
      locationPool: ['park_south', 'sakura_alley', 'ocean_view'],
      budgetOptions: [112, 118, 124],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room2', 'btsep', 'reach'],
      extraReqPool: [['opt-south'], ['opt-sunlight'], ['opt-garden']],
      goldScore: 84,
      silverScore: 66,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_sun_view', '日当たり・陽だまり・景観コンボ', ['日当たり良好', '陽だまりの家', 'パークビュー', '桜並木ビュー', 'オーシャンビュー'], 12),
        BONUS_BUILDERS.good_combo_count(2, 13),
        BONUS_BUILDERS.no_ng(10)
      ]
    },

    // --- 上級（4季｜Rank 3〜｜自由＆指定+α＆完全指定混在） ---
    {
      id: 'comp_adv_winter',
      tier: 'advanced',
      seasonMonth: 2,
      minOfficeLevel: 2,
      name: '冬・タイニー空間職人杯',
      tagline: '厳しい延床上限の中で機能美を詰め込む極小設計戦',
      avatar: '🧊',
      deckMode: 'free',
      requiredPieces: ['ldk-l'],
      entryFee: 70,
      prizes: { bronze: 70, silver: 155, gold: 290 },
      lotPool: ['mini_l_14', 'pencil_s', 'square_xxs', 'rect_4x5'],
      locationPool: ['station_front', 'park_south', 'sakura_alley'],
      budgetOptions: [78, 84, 88],
      maxFloorOptions: [14, 15],
      baseReqKeys: ['ldk1_room1', 'btsep', 'reach'],
      extraReqPool: [['wash'], ['closet2']],
      goldScore: 86,
      silverScore: 68,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.floor_under(12, 13),
        BONUS_BUILDERS.budget_margin(14, 11),
        BONUS_BUILDERS.good_combo_count(2, 11)
      ]
    },
    {
      id: 'comp_adv_spring',
      tier: 'advanced',
      seasonMonth: 5,
      minOfficeLevel: 2,
      name: '春・和モダン庭園住宅杯',
      tagline: '和室と庭の調和が織りなす落ち着きの和風邸宅コンペ',
      avatar: '🎋',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-i2', 'corr-l',
        'dk-22', 'k-1',
        'room-wa', 'room-wa', 'room-22', 'room-22',
        'toilet', 'wash', 'bath', 'closet', 'closet', 'corr-1'
      ],
      requiredPieces: ['room-wa'],
      entryFee: 70,
      prizes: { bronze: 70, silver: 155, gold: 290 },
      lotPool: ['square_s', 'machiya_36', 'mid_l', 'mid_u'],
      locationPool: ['sakura_alley', 'park_south', 'ocean_view'],
      budgetOptions: [112, 118, 126],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'opt-washitsu', 'garden_small', 'reach'],
      extraReqPool: [['opt-garden-large'], ['ldk1_room2']],
      goldScore: 86,
      silverScore: 68,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_wa_view', '桜・公園・オーシャン景観コンボ', ['桜並木ビュー', 'パークビュー', '公園つづきの庭', 'オーシャンビュー'], 11),
        BONUS_BUILDERS.named_any('b_wa_garden', '庭園・古き良き日本家屋コンボ', ['箱庭のある暮らし', '広大なる庭園', '古き良き日本家屋'], 14),
        BONUS_BUILDERS.no_ng(10)
      ]
    },
    {
      id: 'comp_adv_summer',
      tier: 'advanced',
      seasonMonth: 8,
      minOfficeLevel: 2,
      name: '夏・アトリエ＆珍間取り祭',
      tagline: '防音書斎を核にユニークな発想力と遮音技術を競う特別祭',
      avatar: '🎙️',
      deckMode: 'free',
      requiredPieces: ['room-studio'],
      entryFee: 70,
      prizes: { bronze: 70, silver: 155, gold: 290 },
      lotPool: ['compact_l', 'mini_l', 'rect_7x5', 'square_s'],
      locationPool: ['highway_road', 'station_front', 'ocean_view'],
      budgetOptions: [108, 116, 124],
      maxFloorOptions: null,
      baseReqKeys: ['btsep', 'reach', 'req_studio'],
      extraReqPool: [['ldk1_room1'], ['closet2']],
      goldScore: 86,
      silverScore: 68,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_studio_pro', '完全防音スタジオ / 配信要塞 / 要塞化', ['完全防音スタジオ', '究極の配信要塞', '要塞化'], 14),
        BONUS_BUILDERS.funny_count(1, 11),
        BONUS_BUILDERS.no_ng(10)
      ]
    },
    {
      id: 'comp_adv_autumn',
      tier: 'advanced',
      seasonMonth: 11,
      minOfficeLevel: 2,
      name: '秋・変形地攻略マスターズ',
      tagline: '難関地形を固定18枚デッキだけでねじ伏せる実力テスト',
      avatar: '🧩',
      deckMode: 'fixed',
      fixedDeckIds: [
        'corr-1', 'corr-1', 'corr-i2', 'corr-i2', 'corr-t', 'corr-l',
        'k-1', 'dk-22', 'dk-22',
        'room-22', 'room-22', 'room-22', 'room-22',
        'toilet', 'wash', 'bath', 'closet-2', 'closet'
      ],
      requiredPieces: ['corr-t', 'closet-2'],
      entryFee: 70,
      prizes: { bronze: 70, silver: 155, gold: 290 },
      lotPool: ['convex_t', 'mid_courtyard', 'mid_l', 'mid_u'],
      locationPool: ['highway_road', 'park_south', 'sakura_alley', 'ocean_view'],
      budgetOptions: [120, 128, 136],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room2', 'btsep', 'closet2', 'reach'],
      extraReqPool: [['wash'], ['opt-circulation']],
      goldScore: 86,
      silverScore: 68,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(3, 14),
        BONUS_BUILDERS.named_any('b_corridor_flow', '回遊・ホワイエ・遮音系成立', ['無限回廊', '家事回遊動線', '大ホワイエ', '完全防音', '防音緩衝レイアウト'], 11),
        BONUS_BUILDERS.no_ng(10)
      ]
    },

    // --- 4大大会（4季｜Rank 5〜｜全4冠金賞でゲームクリア） ---
    {
      id: 'comp_maj_winter',
      tier: 'major',
      seasonMonth: 2,
      minOfficeLevel: 4,
      name: 'ウィンター・ミニマムGP',
      tagline: '完全指定18枚で挑む、延床・予算とも極限の建築パズル最高峰',
      avatar: '❄️',
      deckMode: 'fixed',
      fixedDeckIds: [
        'corr-1', 'corr-1', 'corr-i2', 'corr-t', 'corr-l',
        'k-1', 'ldk-l', 'dk-22',
        'room-22', 'room-22', 'room-22', 'room-22',
        'toilet', 'wash', 'bath', 'closet-2', 'closet', 'unit-bath'
      ],
      requiredPieces: ['ldk-l', 'corr-t', 'closet-2'],
      entryFee: 140,
      prizes: { bronze: 140, silver: 310, gold: 580 },
      lotPool: ['square_xxs', 'mini_l_s', 'rect_4x5', 'rect_4x6'],
      locationPool: ['station_front', 'highway_road', 'park_south'],
      budgetOptions: [92, 96, 100],
      maxFloorOptions: [16, 17],
      baseReqKeys: ['ldk1_room2', 'btsep', 'wash', 'closet2', 'reach'],
      extraReqPool: [],
      goldScore: 88,
      silverScore: 70,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(2, 13),
        BONUS_BUILDERS.budget_margin(10, 11),
        BONUS_BUILDERS.high_sat(90, 11)
      ]
    },
    {
      id: 'comp_maj_spring',
      tier: 'major',
      seasonMonth: 5,
      minOfficeLevel: 4,
      name: 'スプリング・アクア＆動線GP',
      tagline: '家事室・サンルーム・大型浴室を結ぶ究極の快適動線決戦',
      avatar: '🌿',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-i2', 'corr-i2', 'corr-l',
        'dk-22', 'k-1',
        'room-22', 'room-22', 'room-sunroom',
        'wash-laundry', 'wash', 'bath-wide', 'bath', 'toilet', 'closet', 'closet'
      ],
      requiredPieces: ['wash-laundry', 'bath-wide', 'room-sunroom'],
      entryFee: 140,
      prizes: { bronze: 140, silver: 310, gold: 580 },
      lotPool: ['square_s', 'mid_courtyard', 'mid_l', 'mid_u'],
      locationPool: ['ocean_view', 'park_south', 'sakura_alley'],
      budgetOptions: [138, 145, 152],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'req_laundry', 'req_sunroom', 'reach'],
      extraReqPool: [['opt-bath'], ['opt-circulation']],
      goldScore: 88,
      silverScore: 70,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_maj_laundry', '神家事動線 / 回遊サンルーム', ['神家事動線', 'ネコと回遊サンルーム', '家事回遊動線'], 13),
        BONUS_BUILDERS.named_any('b_maj_aqua', 'セレブ浴室 / 海見え / ひなたぼっこ', ['セレブ浴室', '海見えビューバス', 'ひなたぼっこ空間', '水回り集約'], 12),
        BONUS_BUILDERS.high_sat(92, 10)
      ]
    },
    {
      id: 'comp_maj_summer',
      tier: 'major',
      seasonMonth: 8,
      minOfficeLevel: 4,
      name: 'サマー・クリエイターズGP',
      tagline: '防音書斎と屋内ガレージが織りなす趣味人の理想郷バトル',
      avatar: '☀️',
      deckMode: 'semi',
      alphaSlotsCount: 4,
      baseDeckIds: [
        'corr-1', 'corr-i2', 'corr-i2', 'corr-l',
        'dk-22', 'k-1',
        'room-studio', 'room-22', 'room-22',
        'closet-garage', 'closet', 'toilet', 'wash', 'bath', 'bath', 'closet'
      ],
      requiredPieces: ['room-studio', 'closet-garage'],
      entryFee: 140,
      prizes: { bronze: 140, silver: 310, gold: 580 },
      lotPool: ['wide_rect', 'convex_t', 'square_ms', 'crank'],
      locationPool: ['highway_road', 'station_front', 'ocean_view'],
      budgetOptions: [142, 150, 158],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'req_studio', 'req_garage', 'reach'],
      extraReqPool: [['wash'], ['opt-soundproof']],
      goldScore: 88,
      silverScore: 70,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_maj_garage', 'インナーガレージ / ガレージライフ', ['インナーガレージ', 'ガレージライフ', '閉じ込めガレージ'], 13),
        BONUS_BUILDERS.named_any('b_maj_studio', '完全防音スタジオ / 防音緩衝 / 要塞', ['完全防音スタジオ', '防音緩衝レイアウト', '究極の配信要塞', '完全防音'], 12),
        BONUS_BUILDERS.good_combo_count(3, 10)
      ]
    },
    {
      id: 'comp_maj_autumn',
      tier: 'major',
      seasonMonth: 11,
      minOfficeLevel: 4,
      name: 'オータム・グランドスラム杯',
      tagline: '全技術・最強自由デッキで挑む3LDK+邸宅建築の頂上決戦',
      avatar: '👑',
      deckMode: 'free',
      requiredPieces: ['ldk-23'],
      entryFee: 140,
      prizes: { bronze: 140, silver: 310, gold: 580 },
      lotPool: ['mid_u', 'square_ms', 'crank', 'corner_cut'],
      locationPool: ['park_south', 'ocean_view', 'sakura_alley'],
      budgetOptions: [165, 175, 185],
      maxFloorOptions: null,
      baseReqKeys: ['ldk2', 'btsep', 'toilet2', 'closet4', 'reach'],
      extraReqPool: [['opt-ldk8'], ['opt-plumbing'], ['opt-garden']],
      goldScore: 89,
      silverScore: 72,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(4, 14),
        BONUS_BUILDERS.named_any('b_maj_grand', '大ホワイエ / 陽だまり / 庭園 / 水回り', ['大ホワイエ', '陽だまりの家', '広大なる庭園', '水回り集約'], 11),
        BONUS_BUILDERS.high_sat(94, 10)
      ]
    }
  ];

  const COMP_MAP = Object.fromEntries(COMPETITIONS.map(c => [c.id, c]));

  /* ============================================================
     3. State & Helpers
  ============================================================ */
  let _deps = {};
  let _hubTab = 'current';
  let _alphaEditingIndex = null;
  let _modalsCreated = false;
  let _pendingSubmitFn = null;
  let _pendingForfeitFn = null;
  let _pendingAwardNextFn = null;
  let _pendingAwardReplayFn = null;
  let _pendingEndingAfterComp = false;

  function getGs() {
    return typeof _deps.getGameState === 'function' ? _deps.getGameState() : null;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .split('"').join('&quot;');
  }

  function callAudio() {
    if (typeof _deps.initAudio === 'function') _deps.initAudio();
  }

  function callSound(kind) {
    if (typeof _deps.playSound === 'function') _deps.playSound(kind);
  }

  function toast(msg, color) {
    if (typeof _deps.showFloatingText === 'function') _deps.showFloatingText(msg, color);
  }

  function getCalendarMonth(monthNum) {
    const m = Math.max(1, Number(monthNum) || 1);
    return ((m - 1) % 12) + 1;
  }

  function getCalendarYear(monthNum) {
    const m = Math.max(1, Number(monthNum) || 1);
    return Math.floor((m - 1) / 12) + 1;
  }

  function isCompetitionMonth(monthNum) {
    return COMP_MONTHS.includes(getCalendarMonth(monthNum));
  }

  function getNextCompetitionMonth(monthNum) {
    const cur = Math.max(1, Number(monthNum) || 1);
    for (let offset = 1; offset <= 12; offset++) {
      const target = cur + offset;
      if (isCompetitionMonth(target)) return target;
    }
    return cur + 1;
  }

  function ensureState(gs) {
    const state = gs || getGs();
    if (!state) return null;
    if (!state.competition || typeof state.competition !== 'object') {
      state.competition = {};
    }
    const c = state.competition;
    if (!c.medals || typeof c.medals !== 'object') c.medals = {};
    if (typeof c.lastPlayedMonth !== 'number') c.lastPlayedMonth = 0;
    if (!c.semiAlphaByComp || typeof c.semiAlphaByComp !== 'object') c.semiAlphaByComp = {};
    if (!c.monthlyOffers || typeof c.monthlyOffers !== 'object') c.monthlyOffers = {};
    if (!Array.isArray(c.history)) c.history = [];
    return c;
  }

  function getCompDef(compId) {
    return COMP_MAP[compId] || null;
  }

  function getMedalRecord(compId, gs) {
    const state = gs || getGs();
    const compState = ensureState(state);
    return (compState && compState.medals && compState.medals[compId]) || null;
  }

  function getBestRank(compId, gs) {
    const rec = getMedalRecord(compId, gs);
    return (rec && rec.bestRank) ? rec.bestRank : 'none';
  }

  /* ============================================================
     4. 事務所移転の必須関門判定（階級ごとに完全独立）
  ============================================================ */
  function getEffectiveCompScores(compDef, gs) {
    const state = gs || getGs();
    const off = (global.DXDifficulty && typeof global.DXDifficulty.getCompScoreOffset === 'function')
      ? Number(global.DXDifficulty.getCompScoreOffset(state)) || 0
      : 0;
    return {
      goldScore: Math.min(98, Math.max(50, (Number(compDef.goldScore) || 84) + off)),
      silverScore: Math.min(90, Math.max(40, (Number(compDef.silverScore) || 66) + off))
    };
  }

  function getOfficeUpgradeGate(targetLevel, gs) {
    const state = gs || getGs();
    ensureState(state);
    if (targetLevel <= 0) return { unlocked: true, label: '', progressText: '' };

    if (global.DXDifficulty && typeof global.DXDifficulty.isTrialLockedRank === 'function' && global.DXDifficulty.isTrialLockedRank(targetLevel)) {
      return {
        unlocked: false,
        trialLocked: true,
        label: '🔒 完全版で開放（Rank 4〜5）',
        progressText: '体験版はRank 3まで',
        pct: 0
      };
    }

    const checkTierList = (tierName) => COMPETITIONS.filter(c => c.tier === tierName);

    if (targetLevel === 1) {
      const rank = getBestRank('comp_entry_rookie', state);
      const ok = RANK_SCORE[rank] >= RANK_SCORE.silver;
      const rankTxt = rank === 'none' ? '未達成' : RANK_LABELS[rank].name;
      return {
        unlocked: ok,
        label: '🏆 入門コンペ 銀賞以上',
        progressText: ok ? '達成済' : `現在: ${rankTxt}`,
        pct: ok ? 100 : (rank === 'bronze' ? 50 : 0)
      };
    }

    if (targetLevel === 2) {
      const list = checkTierList('standard');
      let silverPlus = 0;
      let golds = 0;
      list.forEach(c => {
        const rk = getBestRank(c.id, state);
        if (RANK_SCORE[rk] >= RANK_SCORE.silver) silverPlus++;
        if (rk === 'gold') golds++;
      });
      const isEasyShort = Boolean(global.DXDifficulty && typeof global.DXDifficulty.isRank3Shortened === 'function' && global.DXDifficulty.isRank3Shortened(state));
      if (isEasyShort) {
        const ok = silverPlus >= 2 && golds >= 1;
        return {
          unlocked: ok,
          label: '🏆 一般 任意2大会銀賞以上・金賞1',
          progressText: `銀以上 ${Math.min(silverPlus, 2)}/2 ・ 金 ${Math.min(golds, 1)}/1`,
          pct: Math.min(100, Math.round(((Math.min(2, silverPlus) + Math.min(1, golds)) / 3) * 100))
        };
      }
      const ok = silverPlus >= list.length && golds >= 1;
      return {
        unlocked: ok,
        label: '🏆 一般 全4大会銀賞以上・金賞1',
        progressText: `銀以上 ${silverPlus}/4 ・ 金 ${golds}/1`,
        pct: Math.min(100, Math.round(((silverPlus + Math.min(1, golds)) / 5) * 100))
      };
    }

    if (targetLevel === 3) {
      const list = checkTierList('advanced');
      let silverPlus = 0;
      let golds = 0;
      list.forEach(c => {
        const rk = getBestRank(c.id, state);
        if (RANK_SCORE[rk] >= RANK_SCORE.silver) silverPlus++;
        if (rk === 'gold') golds++;
      });
      const ok = silverPlus >= list.length && golds >= 2;
      return {
        unlocked: ok,
        label: '🏆 上級 全4大会銀賞以上・金賞2',
        progressText: `銀以上 ${silverPlus}/4 ・ 金 ${golds}/2`,
        pct: Math.min(100, Math.round(((silverPlus + Math.min(2, golds)) / 6) * 100))
      };
    }

    if (targetLevel === 4) {
      const list = checkTierList('advanced');
      let golds = 0;
      list.forEach(c => {
        if (getBestRank(c.id, state) === 'gold') golds++;
      });
      const ok = golds >= list.length;
      return {
        unlocked: ok,
        label: '🏆 上級 全4大会 金賞制覇',
        progressText: ok ? '達成済' : `金賞 ${golds}/4`,
        pct: Math.min(100, Math.round((golds / Math.max(1, list.length)) * 100))
      };
    }

    return { unlocked: true, label: '', progressText: '', pct: 100 };
  }

  function getTrueEndingGate(gs) {
    const state = gs || getGs();
    ensureState(state);
    const officeLv = (state && state.company && state.company.officeLevel) || 0;
    const list = COMPETITIONS.filter(c => c.tier === 'major');
    let golds = 0;
    list.forEach(c => {
      if (getBestRank(c.id, state) === 'gold') golds++;
    });
    const hqBuilt = officeLv >= 4;
    const majorsDone = golds >= list.length;
    const unlocked = hqBuilt && majorsDone;
    return {
      hqBuilt,
      majorsDone,
      unlocked,
      golds,
      total: list.length,
      label: '🏆 4大大会 全4冠',
      progressText: unlocked ? '達成済' : (hqBuilt ? `金賞 ${golds}/${list.length}` : `Rank 5で挑戦（金賞 ${golds}/${list.length}）`),
      pct: Math.min(100, Math.round((golds / Math.max(1, list.length)) * 100))
    };
  }

  function hasClearedMainGoal(gs) {
    return getTrueEndingGate(gs).unlocked;
  }

  function checkAndApplyClearState() {
    const gs = getGs();
    if (!gs || gs.hasCleared) return false;
    if (!hasClearedMainGoal(gs)) return false;
    gs.hasCleared = true;
    gs.clearedMonth = gs.month || 1;
    if (typeof _deps.captureClearedSnapshot === 'function') {
      gs.clearedSnapshot = _deps.captureClearedSnapshot();
    }
    if (typeof _deps.saveGame === 'function') _deps.saveGame();
    return true;
  }

  function flushPendingEnding() {
    if (!_pendingEndingAfterComp) return false;
    _pendingEndingAfterComp = false;
    if (typeof _deps.openEndingModal === 'function') {
      setTimeout(() => _deps.openEndingModal(true), 250);
    }
    return true;
  }

  function renderRank5GoalHtml(gs) {
    const state = gs || getGs();
    const g = getTrueEndingGate(state);
    if (state && state.difficulty === 'hard' && global.DXTrophy && typeof global.DXTrophy.renderHardGoalBoxHtml === 'function') {
      return `
        <div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:8px 10px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">
          ★ 本社自社ビル完成（最高ランク到達済み）
        </div>
        <div style="margin-top:8px;">${global.DXTrophy.renderHardGoalBoxHtml(state)}</div>
      `;
    }
    return `
      <div style="font-size:11px; color:var(--c-emerald); font-weight:bold; text-align:center; padding:8px 10px; background:rgba(16,185,129,0.1); border-radius:6px; border:1px solid rgba(16,185,129,0.25);">
        ★ 本社自社ビル完成（最高ランク到達済み）
      </div>
      <div style="margin-top:8px; padding:8px 10px; border-radius:6px; background:${g.unlocked ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)'}; border:1px solid ${g.unlocked ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.45)'};">
        <div style="font-size:10.5px; font-weight:bold; color:#fde047; margin-bottom:4px;">🏆 最終目標（ゲームクリア条件）:</div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px;">
          <strong style="color:${g.unlocked ? '#86efac' : '#fde68a'};">${g.unlocked ? '👑' : '⬜'} 4大大会 全4冠（金賞制覇）</strong>
          <span style="color:${g.unlocked ? '#34d399' : '#fcd34d'}; font-size:10.5px; font-weight:bold;">${esc(g.progressText)}</span>
        </div>
        ${!g.unlocked ? `<div style="margin-top:5px; height:5px; border-radius:3px; background:rgba(255,255,255,0.1); overflow:hidden;"><div style="height:100%; width:${g.pct || 0}%; background:linear-gradient(90deg, #f59e0b, #fde047); border-radius:3px;"></div></div>` : ''}
      </div>
    `;
  }

  function renderOfficeGateHtml(targetLevel, gs) {
    const g = getOfficeUpgradeGate(targetLevel, gs);
    if (!g || !g.label) return '';
    return `
      <div style="font-size:10.5px; font-weight:bold; color:#fde047; margin-top:6px;">
        🔒 昇格必須条件:
      </div>
      <div style="margin-top:4px; padding:6px 8px; border-radius:6px; background:${g.unlocked ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)'}; border:1px solid ${g.unlocked ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.4)'};">
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px;">
          <strong style="color:${g.unlocked ? '#86efac' : '#fde68a'};">${g.unlocked ? '✅' : '⬜'} ${esc(g.label)}</strong>
          <span style="color:${g.unlocked ? '#34d399' : '#fcd34d'}; font-size:10px; font-weight:bold;">${esc(g.progressText)}</span>
        </div>
        ${!g.unlocked ? `<div style="margin-top:4px; height:4px; border-radius:2px; background:rgba(255,255,255,0.1); overflow:hidden;"><div style="height:100%; width:${g.pct || 0}%; background:#fbbf24; border-radius:2px;"></div></div>` : ''}
      </div>
    `;
  }

  /* ============================================================
     5. 出場資格・R&D技術チェック・デッキ解決
  ============================================================ */
  function isPieceUnlockedSafe(pid) {
    if (typeof _deps.isPieceUnlocked === 'function') return _deps.isPieceUnlocked(pid);
    return false;
  }

  function getPieceMapSafe() {
    return typeof _deps.getPieceMap === 'function' ? _deps.getPieceMap() : {};
  }

  function getPieceLibSafe() {
    return typeof _deps.getPieceLib === 'function' ? _deps.getPieceLib() : [];
  }

  function checkEligibility(compDef, gs) {
    const state = gs || getGs();
    if (!compDef || !state) return { canEnter: false, lockReasons: ['状態読込エラー'] };
    const officeLv = (state.company && state.company.officeLevel) || 0;
    const missingPieces = (compDef.requiredPieces || []).filter(pid => !isPieceUnlockedSafe(pid));
    const pMap = getPieceMapSafe();
    const lockReasons = [];
    let trialLocked = false;
    if (global.DXDifficulty && typeof global.DXDifficulty.isTrialLockedCompTier === 'function' && global.DXDifficulty.isTrialLockedCompTier(compDef.tier)) {
      trialLocked = true;
      lockReasons.push('🔒 完全版で開放');
    }
    if (officeLv < compDef.minOfficeLevel) {
      lockReasons.push(`Rank ${compDef.minOfficeLevel + 1} で開放`);
    }
    if (missingPieces.length > 0) {
      const names = missingPieces.map(pid => (pMap[pid] && pMap[pid].name) || pid);
      lockReasons.push(`未開発: ${names.join('・')}`);
    }
    const fundsOk = (state.funds || 0) >= compDef.entryFee;
    return {
      canEnter: lockReasons.length === 0,
      trialLocked,
      rankOk: officeLv >= compDef.minOfficeLevel,
      techOk: missingPieces.length === 0,
      missingPieces,
      fundsOk,
      lockReasons
    };
  }

  function getSemiAlphaSlots(compId, gs) {
    const state = gs || getGs();
    const compState = ensureState(state);
    const compDef = getCompDef(compId);
    const cnt = (compDef && compDef.alphaSlotsCount) || 4;
    if (!compState) return Array(cnt).fill(null);

    if (!Array.isArray(compState.semiAlphaByComp[compId])) {
      // 初期おすすめ＋α枠（初期解放パーツで扱いやすい補助構成）
      compState.semiAlphaByComp[compId] = ['corr-1', 'closet', 'dk-22', 'room-22'].slice(0, cnt);
    }
    const raw = compState.semiAlphaByComp[compId];
    const pMap = getPieceMapSafe();
    const out = [];
    for (let i = 0; i < cnt; i++) {
      const pid = raw[i];
      if (pid && pMap[pid] && isPieceUnlockedSafe(pid)) {
        out.push(pid);
      } else {
        out.push(null);
      }
    }
    compState.semiAlphaByComp[compId] = out;
    return out;
  }

  function getActiveDeckIds(stage, gs) {
    if (!stage || !stage.competition) return null;
    const compDef = getCompDef(stage.competition.compId);
    if (!compDef) return null;
    if (compDef.deckMode === 'fixed') {
      return [...(compDef.fixedDeckIds || [])];
    }
    if (compDef.deckMode === 'semi') {
      const base = [...(compDef.baseDeckIds || [])];
      const alpha = getSemiAlphaSlots(compDef.id, gs);
      alpha.forEach(pid => { if (pid) base.push(pid); });
      return base;
    }
    return null; // free -> fallback to standard active deck
  }

  function getDeckModeShortLabel(compDef) {
    if (!compDef) return '';
    if (compDef.deckMode === 'fixed') {
      return `完全指定 ${(compDef.fixedDeckIds || []).length}枚`;
    }
    if (compDef.deckMode === 'semi') {
      return `指定 ${(compDef.baseDeckIds || []).length}枚＋α${compDef.alphaSlotsCount || 4}枠`;
    }
    return '自由デッキ';
  }

  /* ============================================================
     6. 月別コンペ案件生成（同月キャッシュで敷地リロール防止）
  ============================================================ */
  function pickFrom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function getOrCreateMonthlyOffer(compId, gs) {
    const state = gs || getGs();
    const compState = ensureState(state);
    const compDef = getCompDef(compId);
    if (!state || !compState || !compDef) return null;

    const curMonth = Math.max(1, Number(state.month) || 1);
    // 古い月のキャッシュは掃除してセーブ肥大化を防止
    Object.keys(compState.monthlyOffers).forEach(k => {
      if (Number(k) !== curMonth) delete compState.monthlyOffers[k];
    });
    if (!compState.monthlyOffers[curMonth]) {
      compState.monthlyOffers[curMonth] = {};
    }
    if (compState.monthlyOffers[curMonth][compId]) {
      const cached = compState.monthlyOffers[curMonth][compId];
      const isFreshUnstarted = !(state.activeBuild && state.activeBuild.stage) && compState.lastPlayedMonth !== curMonth;
      const needsScoringUpgrade = !cached.competition || cached.competition.scoringVer !== 2;
      if (isFreshUnstarted && needsScoringUpgrade) {
        delete compState.monthlyOffers[curMonth][compId];
      } else {
        if (typeof _deps.attachRequestFunctions === 'function') {
          _deps.attachRequestFunctions(cached);
        }
        return cached;
      }
    }

    const LOT_DEFS = typeof _deps.getLotDefinitions === 'function' ? _deps.getLotDefinitions() : {};
    const REQ_REG = typeof _deps.getRequestRegistry === 'function' ? _deps.getRequestRegistry() : {};
    const pickLotFn = typeof _deps.pickEntranceForLot === 'function' ? _deps.pickEntranceForLot : null;
    const DXS2 = global.DXStage2;

    const validLots = (compDef.lotPool || []).filter(k => LOT_DEFS[k]);
    const lotKey = validLots.length > 0 ? pickFrom(validLots) : 'square_m';
    const lotDef = LOT_DEFS[lotKey];
    const allowWide = compDef.tier === 'major' && compDef.id === 'comp_maj_autumn';
    const entInfo = pickLotFn ? pickLotFn(lotDef, allowWide) : {
      cells: [{ r: lotDef.maxR, c: Math.floor((lotDef.minC + lotDef.maxC) / 2) }],
      facing: 'bottom'
    };

    const locId = pickFrom(compDef.locationPool || ['park_south']);
    const location = (DXS2 && DXS2.buildLocationPayload)
      ? DXS2.buildLocationPayload(locId)
      : null;

    const budgetLimit = pickFrom(compDef.budgetOptions || [100]);
    const maxFloorCells = Array.isArray(compDef.maxFloorOptions) && compDef.maxFloorOptions.length > 0
      ? pickFrom(compDef.maxFloorOptions)
      : null;

    const reqKeySet = new Set(compDef.baseReqKeys || []);
    if (Array.isArray(compDef.extraReqPool) && compDef.extraReqPool.length > 0) {
      const pickedExtra = pickFrom(compDef.extraReqPool);
      pickedExtra.forEach(k => reqKeySet.add(k));
    }

    const requests = [];
    const optionalRequests = [];
    reqKeySet.forEach(k => {
      const def = REQ_REG[k];
      if (!def) return;
      // 基本設計コンペでは全項目を審査要件として分かりやすくreqListへ統一する
      requests.push({ id: def.id, icon: def.icon, color: def.color, text: def.text });
    });

    const calY = getCalendarYear(curMonth);
    const calM = getCalendarMonth(curMonth);
    const tierInfo = TIER_META[compDef.tier] || TIER_META.entry;

    const stageObj = {
      level: state.level || 0,
      clientType: compDef.tier === 'major' ? 'mansion' : (compDef.tier === 'advanced' ? 'family' : 'dinks'),
      lotType: lotKey,
      lotName: (lotDef && lotDef.name) || lotKey,
      baseLotCells: getBaseLotAreaFromStage({ obstacles: lotDef ? lotDef.obstacles : [] }),
      targetCoveragePct: 80,
      usesCoverageModel: true,
      obstacles: lotDef ? (lotDef.obstacles || []).map(o => ({ ...o })) : [],
      entranceRow: entInfo.cells[0].r,
      entranceCol: entInfo.cells[0].c,
      entranceCells: entInfo.cells.map(pt => ({ ...pt })),
      entranceFacing: entInfo.facing || 'bottom',
      client: {
        name: compDef.name,
        avatar: compDef.avatar || '🏆',
        quote: `「${compDef.tagline}」`,
        typeBadge: `${tierInfo.label}コンペ・${calY}年目${calM}月`
      },
      requests,
      optionalRequests,
      initialBudget: budgetLimit,
      targetRent: Math.max(4.0, Math.round((budgetLimit * 0.085) * 10) / 10),
      maxTurns: 20,
      customCombo: null,
      location,
      competition: {
        compId: compDef.id,
        tier: compDef.tier,
        tierLabel: tierInfo.label,
        name: compDef.name,
        deckMode: compDef.deckMode,
        budgetLimit,
        maxFloorCells,
        entryFee: compDef.entryFee,
        prizes: { ...compDef.prizes },
        goldScore: getEffectiveCompScores(compDef, state).goldScore,
        silverScore: getEffectiveCompScores(compDef, state).silverScore,
        noNgForGold: !!compDef.noNgForGold,
        scoringVer: 2,
        month: curMonth
      }
    };
    stageObj.allowGardenCoverage = isCompGardenAllowed(stageObj);

    if (typeof _deps.attachRequestFunctions === 'function') {
      _deps.attachRequestFunctions(stageObj);
    }
    compState.monthlyOffers[curMonth][compId] = stageObj;
    if (typeof _deps.saveGame === 'function') _deps.saveGame();
    return stageObj;
  }

  /* ============================================================
     7. ライブ＆最終審査採点（整数加算で内訳と合計を100%一致）
  ============================================================ */
  function getBaseLotAreaFromStage(stage) {
    if (!stage) return 36;
    const obsSet = new Set();
    if (Array.isArray(stage.obstacles)) {
      stage.obstacles.forEach(obs => {
        const w = obs.w || 1;
        const h = obs.h || 1;
        for (let r = obs.r; r < obs.r + h; r++) {
          for (let c = obs.c; c < obs.c + w; c++) {
            if (r >= 0 && r < 12 && c >= 0 && c < 12) obsSet.add(`${r},${c}`);
          }
        }
      });
    }
    return Math.max(1, 144 - obsSet.size);
  }

  function getJudgePanelInfo(tier) {
    if (tier === 'major') return { count: 5, title: '特別審査団（5名）' };
    if (tier === 'advanced') return { count: 4, title: '審査委員会（4名）' };
    if (tier === 'standard') return { count: 3, title: '審査員（3名）' };
    return { count: 2, title: '審査員（2名）' };
  }

  function isCompGardenAllowed(stage) {
    if (!stage) return false;
    const locId = stage.location && stage.location.id;
    if (locId === 'park_south' || locId === 'ocean_view' || locId === 'sakura_alley') return true;
    const reqIds = [...(stage.requests || []), ...(stage.optionalRequests || [])].map(r => r && r.id);
    return reqIds.some(id => id === 'garden_small' || id === 'garden_large' || id === 'opt-garden' || id === 'opt-garden-large');
  }

  function calcCompetitionCoverage(stage, counts, floorCells, marginGardenCells = 0) {
    const baseLotArea = getBaseLotAreaFromStage(stage);
    const maxFloorCells = (stage && stage.competition && stage.competition.maxFloorCells) || null;
    const targetArea = maxFloorCells ? Math.min(baseLotArea, maxFloorCells) : baseLotArea;
    const allowGardenCoverage = isCompGardenAllowed(stage);
    const gardenCap = allowGardenCoverage ? Math.floor(baseLotArea * 0.35) : 0;
    const countedGardenCells = allowGardenCoverage ? Math.min(Math.max(0, marginGardenCells || 0), gardenCap) : 0;
    const effectiveCells = (floorCells || 0) + countedGardenCells;
    const hasBuilding = ((counts && counts.totalOcc) || 0) > 0;
    const coveragePct = hasBuilding ? Math.round((effectiveCells / Math.max(1, targetArea)) * 100) : 0;
    return {
      baseLotArea,
      maxFloorCells,
      targetArea,
      allowGardenCoverage,
      countedGardenCells,
      effectiveCells,
      coveragePct
    };
  }

  function calcCompAreaPts(coveragePct, hasBuilding) {
    if (!hasBuilding || coveragePct <= 0) return 0;
    if (coveragePct >= 80) return 6;
    if (coveragePct >= 70) return 5;
    if (coveragePct >= 60) return 4;
    if (coveragePct >= 45) return 3;
    if (coveragePct >= 30) return 2;
    return 1;
  }

  function calcCompSatSubPts(sat, hasBuilding) {
    if (!hasBuilding) return 0;
    if (sat >= 110) return 7;
    if (sat >= 100) return 6;
    if (sat >= 95) return 5;
    if (sat >= 90) return 4;
    if (sat >= 85) return 3;
    if (sat >= 80) return 2;
    if (sat >= 70) return 1;
    return 0;
  }

  function buildJudgeComment(res, evalCtx) {
    if (!res) return '';
    const combos = (evalCtx && evalCtx.combos) || [];
    const comboNames = combos.filter(c => c && c.bonus > 0).map(c => c.name);
    if (!res.passedGate) {
      return `必須レギュレーション（${res.failReasons[0] || '規定条件'}）が未達のため今回は選外判定となりました。まずは基本規定と必要設備を満たした上で空間の完成度を競いましょう。`;
    }
    if (res.ngCount > 0) {
      const ngNote = res.ngGoldBlocked
        ? '金賞ラインの点数を超えていますが、NGコンボ減点・規定により金賞対象外となりました。'
        : '生活動線や住環境のマイナス要因が審査員の評価を下げています。';
      return `${ngNote}まずはNGコンボを解消することで上位入賞が一気に近づきます。`;
    }
    if (res.rank === 'gold') {
      const featureText = comboNames.length > 0
        ? `「${comboNames.slice(0, 2).join('」「')}」を軸にした設計力と`
        : 'テーマに沿った端正なゾーニングと';
      return `${featureText}建蔽率 ${res.coveragePct}% の空間完成度が審査員から満場一致で高く評価されました。文句なしの最優秀プランです。`;
    }
    if (res.rank === 'silver') {
      if (res.areaPts < 5) {
        return `基本規定とデザイン品質は良好です。敷地に対して余白が多め（建蔽 ${res.coveragePct}% → ${res.areaPts}/6点）のため、建蔽70〜80%を目指して空間を充実させると金賞に届きます。`;
      }
      if (res.coveragePts < 9) {
        return `敷地の使い方は良好です。基本4設備（LDK・BT別・洗面・収納）の不足分やテーマ加点を補えば金賞ライン（${res.goldScore}点）に届きます。`;
      }
      return `堅実で破綻のない優等生プランです。あと一歩、指定テーマに沿った審査加点コンボを積み上げれば金賞ライン（${res.goldScore}点）が見えてきます。`;
    }
    return `規定要件はしっかりクリアできています。建蔽率の引き上げ（80%で満点）やコンボの複合成立で銀賞・金賞へ躍進できます。`;
  }

  function evaluateCompetition(stage, evalCtx) {
    if (!stage || !stage.competition || !evalCtx) return null;
    const compDef = getCompDef(stage.competition.compId);
    if (!compDef) return null;

    const counts = evalCtx.counts || {};
    const combos = evalCtx.combos || [];
    const sat = Math.round(Number(evalCtx.sat || 0));
    const totalSpent = Number(evalCtx.totalSpent || 0);
    const floorCells = Math.round(Number(evalCtx.floorCells || 0));
    const marginGardenCells = Math.round(Number(evalCtx.marginGardenCells || 0));
    const budgetLimit = Number(stage.competition.budgetLimit || compDef.budgetOptions[0] || 100);
    const maxFloorCells = stage.competition.maxFloorCells || null;

    const reqResults = (stage.requests || []).map(r => ({
      id: r.id,
      text: r.text,
      met: !!(r.fn && r.fn(counts, { unreachable: counts.unreachable || 0, visited: evalCtx.visited || null }, stage))
    }));
    const hasBuilding = (counts.totalOcc || 0) > 0;
    const accessOk = hasBuilding && (counts.unreachable || 0) === 0;
    const amenityOk = Boolean(counts.hasToilet && counts.hasBath);
    const budgetOk = totalSpent <= budgetLimit + 0.05;
    const floorOk = !maxFloorCells || (hasBuilding && floorCells <= maxFloorCells);

    const failReasons = [];
    if (!hasBuilding) failReasons.push('建物が未配置');
    if (hasBuilding && !accessOk) failReasons.push(`孤立部屋 ${counts.unreachable}箇所`);
    if (!amenityOk) failReasons.push('トイレまたは浴室なし');
    if (!budgetOk) failReasons.push(`予算オーバー ${totalSpent.toFixed(1)}/${budgetLimit}万`);
    if (!floorOk) failReasons.push(`延床超過 ${floorCells}/${maxFloorCells}ﾏｽ`);
    reqResults.forEach(r => {
      if (!r.met) failReasons.push(`必須未達: ${r.text}`);
    });

    const passedGate = failReasons.length === 0;
    const ngCombos = combos.filter(c => c && c.bonus < 0);
    const ngCount = ngCombos.length;
    const goodComboCount = countPositiveCombos(combos);

    // 1. 基本規定達成点 (0 or 40)
    const reqPts = passedGate ? 40 : 0;

    // 2. 空間完成度 (0..10): 建蔽率・活用率(6) + 基本4設備(4)
    const covInfo = calcCompetitionCoverage(stage, counts, floorCells, marginGardenCells);
    const baseLotArea = covInfo.baseLotArea;
    const coveragePct = covInfo.coveragePct;
    const areaPts = calcCompAreaPts(coveragePct, hasBuilding);
    const structFlags = {
      hasLdk: hasBuilding && ((counts.ldkRooms || 0) > 0 || (counts.ldkCells || 0) > 0),
      hasBtSep: hasBuilding && Boolean(counts.hasToilet && counts.hasBath && (counts.unitBathCount || 0) === 0),
      hasWash: hasBuilding && (counts.washroom || 0) > 0,
      hasCloset: hasBuilding && (counts.closetCells || 0) > 0
    };
    const structPts = (structFlags.hasLdk ? 1 : 0)
      + (structFlags.hasBtSep ? 1 : 0)
      + (structFlags.hasWash ? 1 : 0)
      + (structFlags.hasCloset ? 1 : 0);
    const coveragePts = areaPts + structPts; // max 10

    // 3. 設計・快適品質 (0..15): 快適性評価(7) + 良コンボ設計(8)
    const satSubPts = calcCompSatSubPts(sat, hasBuilding);
    const comboSubPts = hasBuilding ? Math.min(8, goodComboCount * 2) : 0;
    const comfortPts = satSubPts + comboSubPts; // max 15
    const qualityPts = coveragePts + comfortPts; // max 25

    // 4. 審査テーマ加点 (合計35点・基本規定達成で有効化)
    const bonusCtx = {
      counts,
      combos,
      hasCirculation: Boolean(evalCtx.hasCirculation),
      sat,
      totalSpent,
      budgetLimit,
      floorCells,
      maxFloorCells,
      ngCount
    };

    const bonusResults = (compDef.bonuses || []).map(b => {
      const met = Boolean(b.check && b.check(bonusCtx));
      const awardedPts = (passedGate && met) ? b.pts : 0;
      return {
        id: b.id,
        label: b.label,
        pts: b.pts,
        met,
        awardedPts
      };
    });

    const bonusPts = bonusResults.reduce((acc, b) => acc + b.awardedPts, 0);

    // 5. NG減点（明示加算方式のため内訳行の和と完全一致）
    const preNgScore = reqPts + coveragePts + comfortPts + bonusPts;
    const ngDeduction = ngCount > 0 ? Math.min(preNgScore, ngCount * 15) : 0;
    const totalScore = preNgScore - ngDeduction;

    const effScores = (stage.competition && typeof stage.competition.goldScore === 'number' && typeof stage.competition.silverScore === 'number')
      ? { goldScore: stage.competition.goldScore, silverScore: stage.competition.silverScore }
      : getEffectiveCompScores(compDef);
    const ngGoldBlocked = Boolean(passedGate && compDef.noNgForGold && ngCount > 0 && totalScore >= effScores.goldScore);
    let rank = 'none';
    if (passedGate) {
      if (totalScore >= effScores.goldScore && !ngGoldBlocked) {
        rank = 'gold';
      } else if (totalScore >= effScores.silverScore) {
        rank = 'silver';
      } else {
        rank = 'bronze';
      }
    }

    const prize = rank === 'none' ? 0 : (compDef.prizes[rank] || 0);
    const netProfit = prize - compDef.entryFee;

    return {
      compId: compDef.id,
      compName: compDef.name,
      tier: compDef.tier,
      tierLabel: (TIER_META[compDef.tier] || TIER_META.entry).label,
      monthLabel: `${getCalendarYear(stage.competition.month || 1)}年目 ${getCalendarMonth(stage.competition.month || 1)}月開催`,
      passedGate,
      failReasons,
      reqResults,
      budgetOk,
      totalSpent,
      budgetLimit,
      floorOk,
      floorCells,
      marginGardenCells,
      countedGardenCells: covInfo.countedGardenCells,
      allowGardenCoverage: covInfo.allowGardenCoverage,
      maxFloorCells,
      baseLotArea,
      targetArea: covInfo.targetArea,
      coveragePct,
      ngCount,
      ngGoldBlocked,
      sat,
      goodComboCount,
      basePts: reqPts,
      areaPts,
      structPts,
      structFlags,
      coveragePts,
      satSubPts,
      comboSubPts,
      comfortPts,
      qualityPts,
      ngPenalty: ngDeduction,
      ngDeduction,
      bonusPts,
      bonusResults,
      totalScore,
      goldScore: effScores.goldScore,
      silverScore: effScores.silverScore,
      prizes: { ...compDef.prizes },
      rank,
      rankMeta: RANK_LABELS[rank],
      prize,
      entryFee: compDef.entryFee,
      netProfit
    };
  }

  function buildEvalContextFromGlobals(optCounts, optCombos, optRentRes) {
    if (typeof _deps.getEvalInputs !== 'function') return null;
    const inp = _deps.getEvalInputs(optCounts, optCombos, optRentRes);
    if (!inp || !inp.stage || !inp.stage.competition) return null;
    const stage = inp.stage;
    const counts = optCounts || inp.counts || {};
    const combos = optCombos || inp.combos || [];
    const rentRes = optRentRes || inp.rentRes || {};
    const ngCount = combos.filter(c => c && c.bonus < 0).length;
    const goodCombos = combos.filter(c => c && c.bonus > 0).length;
    const badCombos = ngCount + ((counts.unreachable || 0) > 0 ? 1 : 0);

    const floorCells = (inp.fp && inp.fp.floorCells) || 0;
    const marginGardenCells = (inp.fp && inp.fp.marginGardenCells) || 0;
    const hasBuilding = (counts.totalOcc || 0) > 0;

    // 建蔽率（敷地活用率）50% + 必須要望50% + 良コンボ(+5%) - 悪コンボ(-20%) - 設備欠陥 で一貫計算
    const reqs = stage.requests || [];
    const satisfiedReqs = reqs.filter(r => r.fn && r.fn(counts, { unreachable: counts.unreachable || 0, visited: inp.visited || null }, stage)).length;
    const covInfo = calcCompetitionCoverage(stage, counts, floorCells, marginGardenCells);
    const covPct = covInfo.coveragePct;
    let covSatPts = 0;
    if (hasBuilding) {
      if (covPct >= 80) {
        const dens = covPct >= 100 ? 5 : (covPct >= 95 ? 3 : (covPct >= 90 ? 2 : 0));
        covSatPts = 50 + dens;
      } else {
        covSatPts = Math.round((covPct / 80) * 50);
      }
    }
    const reqSatPts = reqs.length > 0 ? Math.round((satisfiedReqs / reqs.length) * 50) : 50;
    const sat = hasBuilding
      ? Math.max(0, covSatPts + reqSatPts + (goodCombos * 5) - (badCombos * 20) - (rentRes.amenityPenalty || 0))
      : 0;

    const hasCirculation = (typeof _deps.hasCirculationRoute === 'function' && inp.grid)
      ? Boolean(_deps.hasCirculationRoute(inp.grid, inp.visited))
      : false;

    return {
      stage,
      grid: inp.grid,
      visited: inp.visited,
      counts,
      combos,
      hasCirculation,
      sat,
      floorCells,
      marginGardenCells,
      totalSpent: inp.totalSpent || 0,
      ngCount,
      goodCombos,
      badCombos
    };
  }

  function renderScoreBreakdownRowsHtml(res, options = {}) {
    if (!res) return '';
    const isFinal = Boolean(options.isFinal);
    const sf = res.structFlags || {};
    const eqChip = (ok, label) => `<span style="color:${ok ? '#34d399' : '#64748b'};">${ok ? '✓' : '・'}${label}</span>`;
    const equipSummary = [
      eqChip(sf.hasLdk, 'LDK'),
      eqChip(sf.hasBtSep, 'BT別'),
      eqChip(sf.hasWash, '洗面'),
      eqChip(sf.hasCloset, '収納')
    ].join(' ');
    const covScopeLabel = res.maxFloorCells
      ? `上限比${res.coveragePct}%`
      : `建蔽${res.coveragePct}%${res.allowGardenCoverage ? '🌿' : ''}`;
    const ngRow = res.ngDeduction > 0
      ? `<div class="dxc-check-row is-ng"><span>⚠️ NGコンボ減点 (${res.ngCount}件)</span><strong>-${res.ngDeduction}点</strong></div>`
      : '';
    const bonusRows = res.bonusResults.map(b => {
      const pointTxt = res.passedGate
        ? (b.met ? `+${b.awardedPts}点` : '0点')
        : (b.met ? '0点 (規定後)' : '0点');
      return `
        <div class="dxc-check-row ${b.met ? (res.passedGate ? 'is-ok' : '') : 'is-wait'}">
          <span>${b.met ? (res.passedGate ? '✅' : '✨') : '⬜'} ${esc(b.label)}</span>
          <strong style="${(!res.passedGate && b.met) ? 'color:#fbbf24;' : ''}">${pointTxt}</strong>
        </div>
      `;
    }).join('');

    return `
      <div class="dxc-check-row ${res.passedGate ? 'is-ok' : 'is-ng'}">
        <span>必須レギュレーション (40点)</span>
        <strong>${res.basePts > 0 ? `+${res.basePts}点` : '0点'}</strong>
      </div>
      <div class="dxc-check-row">
        <span>空間完成度 (${covScopeLabel}→${res.areaPts}/6点 ＋ 設備${res.structPts}/4点)</span>
        <strong>+${res.coveragePts}点</strong>
      </div>
      <div style="font-size:9.5px; color:#94a3b8; line-height:1.4; padding:0 2px 4px; border-bottom:1px dashed rgba(148,163,184,0.2);">
        目安: ${res.maxFloorCells ? '上限枠比' : '建蔽'}${res.allowGardenCoverage ? '(庭35%迄込)' : ''} 30/45/60/70/80%→2/3/4/5/6点 ｜ 設備(各+1): ${equipSummary}
      </div>
      <div class="dxc-check-row" style="margin-top:2px;">
        <span>設計品質 (快適${res.sat}%→${res.satSubPts}/7点 ＋ 良コンボ${res.goodComboCount || 0}件→${res.comboSubPts}/8点)</span>
        <strong>+${res.comfortPts}点</strong>
      </div>
      <div style="font-size:9.5px; color:#94a3b8; line-height:1.4; padding:0 2px 4px; border-bottom:1px dashed rgba(148,163,184,0.2);">
        快適度=建蔽50%+要望50%+コンボ(+5%/-20%) [70/80/85/90/95/100/110%→1〜7点] ｜ 良コンボ+2点(最大4件)
      </div>
      ${ngRow}
      ${bonusRows}
      ${isFinal ? `
        <div class="dxc-check-row dxc-score-total-row">
          <span>総合審査スコア</span>
          <strong>${res.totalScore} / 100点</strong>
        </div>
      ` : ''}
    `;
  }

  function handleFinishButton() {
    openSubmitConfirm((res, evalCtx) => {
      if (typeof _deps.prepareSubmissionVisuals === 'function') {
        _deps.prepareSubmissionVisuals(evalCtx);
      }
      const builtPlan = (global.PixelRenderer && typeof global.PixelRenderer.buildFurniturePlan === 'function')
        ? global.PixelRenderer.buildFurniturePlan(evalCtx.grid, evalCtx.combos || [], evalCtx.visited, evalCtx.stage)
        : null;
      global._lastBuiltPlan = builtPlan;
      global._lastBuiltCombos = evalCtx.combos || [];
      const furnIds = (builtPlan && Array.isArray(builtPlan.catalogIds))
        ? builtPlan.catalogIds
        : ((builtPlan && global.PixelRenderer && global.PixelRenderer.collectFurnitureCatalogIds) ? global.PixelRenderer.collectFurnitureCatalogIds(builtPlan) : []);

      // ツアー完了後に確定結果を見せるため、提出盤面スナップショットを退避（再視聴でも利用）
      const tourGridSnap = Array.isArray(evalCtx.grid)
        ? evalCtx.grid.map(row => row.map(c => (c ? { ...c, walls: c.walls ? { ...c.walls } : undefined } : c)))
        : [];
      const tourStageSnap = {
        ...evalCtx.stage,
        _compTourHint: { rank: res.rank, passedGate: res.passedGate, ngCount: res.ngCount, totalScore: res.totalScore }
      };

      const renderModeThumb = (m) => (typeof _deps.renderResultThumb === 'function') ? _deps.renderResultThumb(m) : '';
      const previewBundle = {
        furnished: renderModeThumb('furnished'),
        vacant: renderModeThumb('vacant'),
        blueprint: renderModeThumb('blueprint')
      };

      const extras = commitCompetitionResult(res, { ...evalCtx, builtFurnitureIds: furnIds });
      const gsAfter = getGs();
      const curLv = (gsAfter && gsAfter.company && gsAfter.company.officeLevel) || 0;
      const nextGate = curLv < 4 ? getOfficeUpgradeGate(curLv + 1, gsAfter) : getTrueEndingGate(gsAfter);
      const judgeSummary = buildJudgeComment(res, evalCtx);

      const startTour = (afterTourFn) => {
        if (global.PixelRenderer && global.PixelRenderer.startCompletionTour) {
          global.PixelRenderer.startCompletionTour({
            gridData: tourGridSnap,
            stageObj: tourStageSnap,
            combos: evalCtx.combos || [],
            furniturePlan: builtPlan,
            isVampireDemo: false,
            onFinish: afterTourFn
          });
        } else if (typeof afterTourFn === 'function') {
          afterTourFn();
        }
      };

      const finishCompAward = () => {
        openResultAwardModal(
          res,
          { ...extras, combos: evalCtx.combos || [], nextGate, judgeSummary },
          previewBundle,
          () => {
            if (typeof _deps.completeCompetitionMonth === 'function') {
              _deps.completeCompetitionMonth('competition');
            }
          },
          () => {
            const modal = document.getElementById('comp-award-modal');
            if (modal) modal.style.display = 'none';
            startTour(() => { if (modal) modal.style.display = 'flex'; });
          }
        );
      };

      startTour(finishCompAward);
    });
  }

  /* ============================================================
     8. コンペエントリー・進行・確定・棄権処理
  ============================================================ */
  function selectCompetitionOffer(compId) {
    const gs = getGs();
    const compState = ensureState(gs);
    const compDef = getCompDef(compId);
    if (!gs || !compState || !compDef) return;

    if (gs.activeBuild && gs.activeBuild.stage) {
      toast('先に進行中の建築を完了または再開してください', '#fbbf24');
      return;
    }

    if (!isCompetitionMonth(gs.month)) {
      callSound('error');
      toast('現在は開催月ではありません', 'var(--c-rose)');
      return;
    }
    if (compState.lastPlayedMonth === gs.month) {
      callSound('error');
      toast('今月のコンペにはすでに出場済みです', 'var(--c-rose)');
      return;
    }

    const elig = checkEligibility(compDef, gs);
    if (!elig.canEnter) {
      callSound('error');
      toast(`出場不可: ${elig.lockReasons.join(' / ')}`, 'var(--c-rose)');
      return;
    }

    callAudio();
    callSound('tap');

    const stageObj = getOrCreateMonthlyOffer(compId, gs);
    if (!stageObj) return;

    if (typeof _deps.clearMissionTempDeck === 'function') {
      _deps.clearMissionTempDeck();
    }
    if (typeof _deps.setCurrentMission === 'function') {
      _deps.setCurrentMission(stageObj);
    }
    closeHubModal();
    if (typeof _deps.openPreparedStage === 'function') {
      _deps.openPreparedStage(stageObj);
    }
  }

  function startCompetitionBuild(stage, launchFn) {
    const gs = getGs();
    const compState = ensureState(gs);
    const compDef = stage && stage.competition ? getCompDef(stage.competition.compId) : null;
    if (!gs || !compState || !compDef) return false;

    if ((gs.tutorialPhase && gs.tutorialPhase !== 'done')) {
      callSound('error');
      toast('チュートリアル完了後に参加できます', '#fbbf24');
      return false;
    }
    if (typeof _deps.checkBankrupt === 'function') {
      const deadEnd = _deps.checkBankrupt();
      if (deadEnd && deadEnd.isBankrupt) {
        callSound('error');
        if (typeof _deps.showGameOverModal === 'function') _deps.showGameOverModal(deadEnd.reason);
        return false;
      }
    }
    if (!isCompetitionMonth(gs.month) || compState.lastPlayedMonth === gs.month) {
      callSound('error');
      toast('今月はこれ以上コンペに参加できません', 'var(--c-rose)');
      return false;
    }
    const elig = checkEligibility(compDef, gs);
    if (!elig.canEnter) {
      callSound('error');
      toast(elig.lockReasons.join(' / '), 'var(--c-rose)');
      return false;
    }
    if ((gs.funds || 0) < compDef.entryFee) {
      callSound('error');
      toast(`参加費 ${compDef.entryFee}万 が不足しています`, 'var(--c-rose)');
      if (typeof _deps.openBankModal === 'function') _deps.openBankModal();
      return false;
    }

    // 自由デッキ時のみ不足警告を表示、固定/＋αはそのまま着手確認
    const proceedPaidEntry = () => {
      // 参加費を先払い確定（以後リロード・棄権でも返金しない）
      gs.funds = Math.round(((gs.funds || 0) - compDef.entryFee) * 10) / 10;
      gs.lastFunds = gs.funds;
      gs.attempts = 0; // 完全1発勝負
      compState.lastPlayedMonth = gs.month;
      if (typeof _deps.saveGame === 'function') _deps.saveGame();
      if (typeof _deps.updateHomeUI === 'function') _deps.updateHomeUI();
      if (typeof launchFn === 'function') launchFn();
    };

    if (compDef.deckMode === 'free' && typeof _deps.confirmFreeDeckStart === 'function') {
      _deps.confirmFreeDeckStart(stage, proceedPaidEntry);
    } else {
      proceedPaidEntry();
    }
    return true;
  }

  /* ============================================================
     9. 提出確認・審査確定・棄権処理
  ============================================================ */
  function openSubmitConfirm(onSubmitConfirmed) {
    const evalCtx = buildEvalContextFromGlobals();
    if (!evalCtx || !evalCtx.stage || !evalCtx.stage.competition) return;
    const res = evaluateCompetition(evalCtx.stage, evalCtx);
    if (!res) return;

    ensureModals();
    _pendingSubmitFn = () => {
      closeSubmitModal();
      if (typeof onSubmitConfirmed === 'function') onSubmitConfirmed(res, evalCtx);
    };

    const modal = document.getElementById('comp-submit-modal');
    const summaryEl = document.getElementById('comp-submit-summary');
    const warnEl = document.getElementById('comp-submit-warn');
    if (summaryEl) {
      const floorLine = res.maxFloorCells
        ? `<div class="dxc-check-row ${res.floorOk ? 'is-ok' : 'is-ng'}"><span>延床上限</span><strong>${res.floorCells} / ${res.maxFloorCells} ﾏｽ</strong></div>`
        : '';
      const reqLines = res.reqResults.map(r => `
        <div class="dxc-check-row ${r.met ? 'is-ok' : 'is-ng'}">
          <span>${r.met ? '✅' : '❌'} ${esc(r.text)}</span>
          <strong>${r.met ? '達成' : '未達'}</strong>
        </div>
      `).join('');
      const bonusLines = res.bonusResults.map(b => `
        <div class="dxc-check-row ${b.met ? 'is-ok' : 'is-wait'}">
          <span>${b.met ? '✨' : '・'} ${esc(b.label)}</span>
          <strong>${b.met ? (res.passedGate ? `+${b.awardedPts}点` : '対象') : '未達'}</strong>
        </div>
      `).join('');

      summaryEl.innerHTML = `
        <div class="dxc-sub-section">
          <div class="dxc-sub-sec-title">基本レギュレーション</div>
          <div class="dxc-check-row ${res.budgetOk ? 'is-ok' : 'is-ng'}">
            <span>モデル予算</span>
            <strong>${res.totalSpent.toFixed(1)} / ${res.budgetLimit} 万</strong>
          </div>
          ${floorLine}
          ${reqLines}
        </div>
        <div class="dxc-sub-section" style="margin-top:8px;">
          <div class="dxc-sub-sec-title" style="display:flex; justify-content:space-between; align-items:center;">
            <span>審査見込・採点内訳</span>
            <strong style="color:#fde047;">計 ${res.totalScore} / 100点</strong>
          </div>
          ${renderScoreBreakdownRowsHtml(res, { isFinal: false })}
        </div>
      `;
    }
    if (warnEl) {
      if (!res.passedGate) {
        warnEl.className = 'dxc-submit-alert is-danger';
        warnEl.innerHTML = `
          <div><strong>⚠️ 未達成項目があるため「選外」になります。</strong></div>
          <div>${res.failReasons.map(esc).join(' ／ ')}</div>
          <div style="margin-top:4px;">提出するとやり直しはできません。終了後、1ヶ月進みます。</div>
        `;
      } else {
        warnEl.className = 'dxc-submit-alert';
        warnEl.innerHTML = `
          <div><strong>⚠️ 提出するとやり直しはできません。</strong></div>
          <div>終了後、1ヶ月進みます。</div>
        `;
      }
    }
    if (modal) modal.style.display = 'flex';
  }

  function closeSubmitModal() {
    const modal = document.getElementById('comp-submit-modal');
    if (modal) modal.style.display = 'none';
    _pendingSubmitFn = null;
  }

  function commitCompetitionResult(res, evalCtx) {
    const gs = getGs();
    const compState = ensureState(gs);
    if (!gs || !compState || !res) return null;

    // 賞金付与（所持金はモデル予算ではなく実資金に加算）
    if (res.prize > 0) {
      gs.funds = Math.round(((gs.funds || 0) + res.prize) * 10) / 10;
    }

    // 入賞メダル記録更新（最高ランクは降格しない）
    const prev = compState.medals[res.compId] || {
      bestRank: 'none',
      goldCount: 0,
      silverCount: 0,
      bronzeCount: 0,
      plays: 0,
      lastMonth: 0
    };
    prev.plays += 1;
    prev.lastMonth = gs.month || 1;
    if (res.rank === 'gold') prev.goldCount += 1;
    if (res.rank === 'silver') prev.silverCount += 1;
    if (res.rank === 'bronze') prev.bronzeCount += 1;
    if (RANK_SCORE[res.rank] > RANK_SCORE[prev.bestRank || 'none']) {
      prev.bestRank = res.rank;
    }
    compState.medals[res.compId] = prev;
    compState.lastPlayedMonth = gs.month || 1;

    compState.history.unshift({
      month: gs.month || 1,
      compId: res.compId,
      compName: res.compName,
      rank: res.rank,
      score: res.totalScore,
      prize: res.prize
    });
    if (compState.history.length > 24) compState.history.length = 24;

    // 本編の図鑑登録・実績加算（物件枠 GameState.properties には追加しない）
    const newCombos = typeof _deps.recordDiscoveredCombos === 'function'
      ? (_deps.recordDiscoveredCombos(evalCtx.combos || []) || [])
      : [];
    const furnIds = evalCtx.builtFurnitureIds || [];
    const newFurniture = typeof _deps.recordDiscoveredFurniture === 'function'
      ? (_deps.recordDiscoveredFurniture(furnIds) || [])
      : [];

    if (res.rank !== 'none') {
      if (!gs.stats) gs.stats = {};
      gs.stats.lifetimeClearedMissions = (gs.stats.lifetimeClearedMissions || 0) + 1;
      gs.stats.lifetimeGoodCombos = (gs.stats.lifetimeGoodCombos || 0) + (evalCtx.goodCombos || 0);
      gs.stats.lifetimeBadCombos = (gs.stats.lifetimeBadCombos || 0) + (evalCtx.badCombos || 0);
    }

    // やり直し防止のため盤面・進行中ミッションを即確定クリア
    gs.attempts = typeof _deps.getMaxAttempts === 'function' ? _deps.getMaxAttempts() : 2;
    if (typeof _deps.setCurrentMission === 'function') _deps.setCurrentMission(null);
    if (typeof _deps.clearActiveBuild === 'function') _deps.clearActiveBuild();
    if (checkAndApplyClearState()) {
      _pendingEndingAfterComp = true;
    }
    if (global.DXTrophy && typeof global.DXTrophy.checkAndUnlock === 'function') {
      const tRes = global.DXTrophy.checkAndUnlock(gs, { suppressEndingModal: true });
      if (tRes && tRes.triggeredTrueEnding) _pendingEndingAfterComp = true;
    }
    if (typeof _deps.saveGame === 'function') _deps.saveGame();

    return { newCombos, newFurniture };
  }

  function openResultAwardModal(res, extras, previewBundle, onNextMonth, onReplayTour) {
    ensureModals();
    _pendingAwardNextFn = onNextMonth;
    _pendingAwardReplayFn = onReplayTour || null;

    const modal = document.getElementById('comp-award-modal');
    const bodyEl = document.getElementById('comp-award-body');
    const headerTitleEl = document.getElementById('dxc-award-head-meta');
    if (!modal || !bodyEl || !res) return;

    const rMeta = res.rankMeta || RANK_LABELS.none;
    const rankSubtitles = {
      gold: '最優秀賞・金賞受賞',
      silver: '優秀賞・銀賞受賞',
      bronze: '入賞・銅賞受賞',
      none: '審査基準未達・選外'
    };
    const tierInfo = TIER_META[res.tier] || TIER_META.entry;
    const judgeInfo = getJudgePanelInfo(res.tier);
    const netSign = res.netProfit >= 0 ? '+' : '';
    const netCls = res.netProfit > 0 ? 'is-plus' : (res.netProfit < 0 ? 'is-minus' : '');

    if (headerTitleEl) {
      headerTitleEl.innerHTML = `<span class="dxc-tier-pill ${tierInfo.badgeCls}">${esc(res.tierLabel)}</span><span>${esc(res.compName)}</span>`;
    }

    const bundle = (typeof previewBundle === 'string')
      ? { furnished: previewBundle, vacant: '', blueprint: '' }
      : (previewBundle || {});
    const initialSrc = bundle.furnished || bundle.vacant || bundle.blueprint || '';
    const hasMultiViews = Boolean(bundle.furnished && (bundle.vacant || bundle.blueprint));

    const previewSection = initialSrc ? `
      <div class="dxc-preview-card">
        <div class="dxc-preview-top">
          <span style="font-size:12px; font-weight:900; color:#e2e8f0; display:inline-flex; align-items:center; gap:5px;">
            <i class="ph-bold ph-blueprint" style="color:#38bdf8;"></i> 提出設計プラン
          </span>
          <div style="display:inline-flex; gap:6px;">
            ${typeof onReplayTour === 'function' ? `
              <button type="button" id="btn-comp-award-replay" class="dxc-mini-act-btn is-gold">
                <i class="ph-bold ph-play"></i> 審査再生
              </button>
            ` : ''}
            <button type="button" id="btn-comp-award-savepng" class="dxc-mini-act-btn">
              <i class="ph-bold ph-download-simple"></i> 画像保存
            </button>
          </div>
        </div>
        ${hasMultiViews ? `
          <div class="dxc-view-tabs" role="tablist">
            <button type="button" class="dxc-view-tab is-active" data-dxc-view="furnished">家具付</button>
            <button type="button" class="dxc-view-tab" data-dxc-view="vacant">空室</button>
            <button type="button" class="dxc-view-tab" data-dxc-view="blueprint">図面</button>
          </div>
        ` : ''}
        <div class="dxc-preview-frame">
          <img id="dxc-award-preview-img" src="${initialSrc}" alt="コンペ提出間取り図" />
        </div>
      </div>
    ` : '';

    const silverPct = Math.min(96, Math.max(4, Number(res.silverScore || 64)));
    const goldPct = Math.min(98, Math.max(silverPct + 4, Number(res.goldScore || 82)));
    const scorePct = Math.min(100, Math.max(0, Number(res.totalScore || 0)));

    const comboList = ((extras && extras.combos) || []).filter(Boolean);
    const comboChipsHtml = comboList.length > 0
      ? comboList.map(c => `<span class="dxc-res-combo-chip ${c.bonus < 0 ? 'is-ng' : (c.type === 'funny' ? 'is-funny' : 'is-good')}">${c.bonus < 0 ? '⚠️' : '✨'} ${esc(c.name)}</span>`).join('')
      : '<span class="dxc-res-combo-chip">標準設計</span>';

    const discNotes = [];
    if (extras && Array.isArray(extras.newCombos) && extras.newCombos.length > 0) {
      discNotes.push(`🏆 コンボ図鑑登録: 「${extras.newCombos.map(esc).join('」「')}」`);
    }
    if (extras && Array.isArray(extras.newFurniture) && extras.newFurniture.length > 0) {
      discNotes.push(`🪑 家具図鑑登録: 新規 ${extras.newFurniture.length}種`);
    }

    const nextGate = extras && extras.nextGate;
    const gateHtml = nextGate ? `
      <div class="dxc-gate-summary ${nextGate.unlocked ? 'is-clear' : ''}" style="margin-top:10px; margin-bottom:0;">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <span>${nextGate.hqBuilt !== undefined ? '最終目標' : '次ランク昇格'}: <strong>${esc(nextGate.label)}</strong></span>
          <strong style="white-space:nowrap;">${esc(nextGate.progressText)}</strong>
        </div>
        <div class="dxc-gate-bar"><div class="dxc-gate-bar-fill" style="width:${Math.min(100, Number(nextGate.pct || 0))}%;"></div></div>
      </div>
    ` : '';

    const judgeText = (extras && extras.judgeSummary) || buildJudgeComment(res, { combos: comboList });
    const compDef = getCompDef(res.compId);
    const rivalGold = (res.rank !== 'gold' && compDef && global.DXRivals && typeof global.DXRivals.pickCompetitionGoldRival === 'function')
      ? global.DXRivals.pickCompetitionGoldRival(compDef, res, `${res.compId}_${res.monthLabel || ''}_${res.totalScore}`)
      : null;
    const rivalGoldHtml = rivalGold ? `
      <div class="dxc-rival-gold-box" style="border-color:${esc(rivalGold.border)}; background:${esc(rivalGold.bg)};">
        <div class="dxc-rival-gold-head">
          <span class="dxc-rival-gold-badge">🥇 今大会の金賞（他社）</span>
          <span class="font-num" style="font-size:12px; font-weight:900; color:#fde047;">${rivalGold.score}点</span>
        </div>
        <div class="dxc-rival-gold-main">
          <span style="font-size:18px; line-height:1;">${esc(rivalGold.rivalIcon)}</span>
          <div style="min-width:0; flex:1;">
            <div style="font-size:12px; font-weight:900; color:${esc(rivalGold.color)};">${esc(rivalGold.rivalName)}『${esc(rivalGold.workTitle)}』</div>
            <div style="font-size:10.5px; color:#cbd5e1; margin-top:2px; line-height:1.45;">${esc(rivalGold.note)} ${esc(rivalGold.motto)}</div>
          </div>
        </div>
      </div>
    ` : '';

    bodyEl.innerHTML = `
      <div class="dxc-award-banner dxc-award-banner--${rMeta.cls}">
        <div class="dxc-award-hero-top">
          <div class="dxc-award-seal dxc-award-seal--${rMeta.cls}">
            <div style="font-size:30px; line-height:1;">${rMeta.icon}</div>
            <div style="font-size:15px; font-weight:900; margin-top:2px;">${rMeta.name}</div>
          </div>
          <div style="flex:1; min-width:0;">
            <div style="font-size:11px; color:#cbd5e1; font-weight:800;">${esc(res.monthLabel || '')} ｜ ${rankSubtitles[res.rank] || rMeta.name}</div>
            <div style="display:flex; align-items:baseline; gap:6px; margin-top:3px; flex-wrap:wrap;">
              <span class="font-num" style="font-size:32px; font-weight:900; color:#fde047; line-height:1;">${res.totalScore}</span>
              <span style="font-size:13px; color:#e2e8f0; font-weight:800;">/ 100点</span>
            </div>
            <div class="dxc-finance-pills">
              <span class="dxc-fin-pill is-prize">賞金 +${res.prize}万</span>
              <span class="dxc-fin-pill">参加費 -${res.entryFee}万</span>
              <span class="dxc-fin-pill ${netCls}">収支 ${netSign}${res.netProfit}万</span>
            </div>
          </div>
        </div>

        <div class="dxc-score-gauge-wrap">
          <div class="dxc-score-gauge">
            <div class="dxc-score-gauge-fill is-${rMeta.cls}" style="width:${scorePct}%;"></div>
            <div class="dxc-score-tick" style="left:${silverPct}%;"><span>銀${res.silverScore}</span></div>
            <div class="dxc-score-tick is-gold" style="left:${goldPct}%;"><span>金${res.goldScore}</span></div>
          </div>
        </div>
        ${res.ngGoldBlocked && res.passedGate ? `
          <div style="margin-top:8px; font-size:11px; color:#fda4af; font-weight:800;">⚠️ NGコンボ発生のため金賞規定対象外となりました</div>
        ` : ''}
      </div>

      ${!res.passedGate ? `
        <div class="dxc-submit-alert is-danger" style="margin-top:10px;">
          <strong>選外理由:</strong> ${res.failReasons.map(esc).join(' ／ ')}
        </div>
      ` : ''}

      ${rivalGoldHtml}

      ${previewSection}

      <div class="dxc-judge-box">
        <div class="dxc-judge-head">
          <i class="ph-fill ph-users-three" style="color:#fbbf24; font-size:15px;"></i>
          <span>${esc(judgeInfo.title)} の講評</span>
        </div>
        <div class="dxc-judge-text">${esc(judgeText)}</div>
      </div>

      <div class="dxc-sub-section" style="margin-top:10px;">
        <div class="dxc-sub-sec-title" style="display:flex; justify-content:space-between; align-items:center;">
          <span>採点明細（100点満点）</span>
          <span style="color:#94a3b8; font-weight:700;">モデル予算 ${res.totalSpent.toFixed(1)}/${res.budgetLimit}万</span>
        </div>
        ${renderScoreBreakdownRowsHtml(res, { isFinal: true })}
        <div class="dxc-res-combos-wrap">
          <span style="font-size:10.5px; color:#94a3b8; font-weight:800; margin-right:4px;">成立コンボ:</span>
          ${comboChipsHtml}
        </div>
      </div>

      ${discNotes.length > 0 ? `
        <div class="dxc-disc-banner">
          ${discNotes.map(n => `<div>${n}</div>`).join('')}
        </div>
      ` : ''}
      ${gateHtml}
    `;

    // 3視点切替タブ・審査再生・画像保存イベント結線
    if (initialSrc) {
      let currentViewMode = 'furnished';
      const imgEl = document.getElementById('dxc-award-preview-img');
      bodyEl.querySelectorAll('.dxc-view-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.getAttribute('data-dxc-view');
          const nextSrc = bundle[mode] || initialSrc;
          if (!imgEl || !nextSrc) return;
          currentViewMode = mode;
          imgEl.src = nextSrc;
          bodyEl.querySelectorAll('.dxc-view-tab').forEach(b => b.classList.toggle('is-active', b === btn));
        });
      });
      document.getElementById('btn-comp-award-replay')?.addEventListener('click', () => {
        callSound('tap');
        if (typeof _pendingAwardReplayFn === 'function') _pendingAwardReplayFn();
      });
      document.getElementById('btn-comp-award-savepng')?.addEventListener('click', () => {
        callSound('tap');
        const src = (imgEl && imgEl.src) || initialSrc;
        if (!src) return;
        const a = document.createElement('a');
        a.href = src;
        a.download = `${res.compId}_${res.rank}_${currentViewMode}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      });
    }

    modal.style.display = 'flex';
    bodyEl.scrollTop = 0;
    if (global.DXBgm && typeof global.DXBgm.enterOverlay === 'function') {
      global.DXBgm.enterOverlay('award', { variant: 'competition' });
    }
    callSound(res.rank === 'none' ? 'error' : 'clear');
  }

  function closeAwardModalAndProceed() {
    const fn = _pendingAwardNextFn;
    const modal = document.getElementById('comp-award-modal');
    if (modal) modal.style.display = 'none';
    _pendingAwardNextFn = null;
    if (global.DXBgm && typeof global.DXBgm.exitOverlay === 'function') {
      global.DXBgm.exitOverlay('award');
    }
    if (typeof fn === 'function') fn();
  }

  function openForfeitConfirm(onForfeitConfirmed) {
    ensureModals();
    _pendingForfeitFn = () => {
      closeForfeitModal();
      if (typeof onForfeitConfirmed === 'function') onForfeitConfirmed();
    };
    const modal = document.getElementById('comp-forfeit-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeForfeitModal() {
    const modal = document.getElementById('comp-forfeit-modal');
    if (modal) modal.style.display = 'none';
    _pendingForfeitFn = null;
  }

  function executeForfeit() {
    const gs = getGs();
    const compState = ensureState(gs);
    if (!gs || !compState) return;
    compState.lastPlayedMonth = gs.month || 1;
    gs.attempts = typeof _deps.getMaxAttempts === 'function' ? _deps.getMaxAttempts() : 2;
    if (typeof _deps.setCurrentMission === 'function') _deps.setCurrentMission(null);
    if (typeof _deps.clearActiveBuild === 'function') _deps.clearActiveBuild();
    if (typeof _deps.saveGame === 'function') _deps.saveGame();
    if (typeof _deps.completeCompetitionMonth === 'function') _deps.completeCompetitionMonth('comp_giveup');
  }

  /* ============================================================
     10. 画面HUD・要望モーダル・事前デッキパネル連携
  ============================================================ */
  function renderMissionDeckPanel(stage) {
    const panel = document.getElementById('mission-deck-panel');
    if (!panel || !stage || !stage.competition) return false;
    const compDef = getCompDef(stage.competition.compId);
    if (!compDef) return false;

    const btnDeck = document.getElementById('btn-mission-deck');
    const pMap = getPieceMapSafe();

    if (compDef.deckMode === 'free') {
      if (btnDeck) {
        btnDeck.innerHTML = '<i class="ph-bold ph-cards" style="color:#38bdf8;"></i> デッキ調整';
        btnDeck.disabled = false;
      }
      return false; // 通常DXDeckパネルに委譲
    }

    if (compDef.deckMode === 'fixed') {
      const fixedIds = compDef.fixedDeckIds || [];
      if (btnDeck) {
        btnDeck.innerHTML = '<i class="ph-bold ph-cards" style="color:#fbbf24;"></i> 指定デッキ一覧';
        btnDeck.disabled = false;
      }
      const countsMap = new Map();
      fixedIds.forEach(pid => countsMap.set(pid, (countsMap.get(pid) || 0) + 1));
      const chipsHtml = Array.from(countsMap.entries()).map(([pid, cnt]) => {
        const name = (pMap[pid] && pMap[pid].name) || pid;
        return `<span class="dxc-piece-chip">${esc(name)}×${cnt}</span>`;
      }).join('');

      panel.style.display = 'block';
      panel.innerHTML = `
        <div class="mission-card-title" style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:7px;">
          <span style="display:inline-flex; align-items:center; gap:6px;">
            <i class="ph-bold ph-lock" style="color:#fbbf24;"></i> 大会指定デッキ
          </span>
          <span style="font-size:11px; color:#fde047; font-weight:900;">計 ${fixedIds.length}枚・固定</span>
        </div>
        <div class="dxc-piece-chips">${chipsHtml}</div>
      `;
      return true;
    }

    // deckMode === 'semi'
    const baseIds = compDef.baseDeckIds || [];
    const alphaSlots = getSemiAlphaSlots(compDef.id);
    const activeAlphaCount = alphaSlots.filter(Boolean).length;
    const totalCount = baseIds.length + activeAlphaCount;

    if (btnDeck) {
      btnDeck.innerHTML = '<i class="ph-bold ph-plus-circle" style="color:#38bdf8;"></i> ＋α枠を編成';
      btnDeck.disabled = false;
    }

    const alphaHtml = alphaSlots.map((pid, idx) => {
      const p = pid ? pMap[pid] : null;
      return `
        <button type="button" class="dxc-alpha-pill ${p ? 'is-filled' : ''}" onclick="DXCompetition.openDeckModal('${esc(compDef.id)}', ${idx})">
          <span>＋α${idx + 1}:</span>
          <strong>${p ? esc(p.name) : '空き枠'}</strong>
        </button>
      `;
    }).join('');

    panel.style.display = 'block';
    panel.innerHTML = `
      <div class="mission-card-title" style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:7px;">
        <span style="display:inline-flex; align-items:center; gap:6px;">
          <i class="ph-bold ph-cards" style="color:#38bdf8;"></i> 指定枠＋自由追加枠
        </span>
        <span style="font-size:11px; color:#fbbf24; font-weight:900;">計 ${totalCount}枚</span>
      </div>
      <div style="font-size:10.5px; color:#94a3b8; margin-bottom:6px;">
        指定基礎 ${baseIds.length}枚に加え、自由枠を最大${compDef.alphaSlotsCount || 4}枚まで持ち込めます。
      </div>
      <div class="dxc-alpha-grid">${alphaHtml}</div>
    `;
    return true;
  }

  function setupPreMissionButtons(stage) {
    const statRentEl = document.getElementById('stat-rent');
    const statRentLabel = statRentEl && statRentEl.previousElementSibling;
    const btnStart = document.getElementById('btn-start');
    const btnBack = document.getElementById('btn-back-to-select');
    const detailTitle = document.getElementById('mission-detail-title');
    const detailSub = document.getElementById('mission-detail-subtitle');
    const reqHeader = document.querySelector('#req-list > div');

    if (stage && stage.competition) {
      const comp = stage.competition;
      const compDef = getCompDef(comp.compId);
      const allowGarden = isCompGardenAllowed(stage);
      if (statRentLabel) statRentLabel.textContent = 'モデル予算上限';
      if (statRentEl) {
        statRentEl.innerHTML = `${comp.budgetLimit}<span class="stat-unit">万${comp.maxFloorCells ? ` / 延床${comp.maxFloorCells}ﾏｽ` : ''}${allowGarden ? ' 🌿庭OK' : ''}</span>`;
      }
      if (reqHeader) {
        reqHeader.innerHTML = '<i class="ph-bold ph-trophy"></i> 必須レギュレーション';
      }
      if (detailTitle) {
        detailTitle.innerHTML = '<i class="ph-bold ph-trophy"></i><span>コンペ詳細</span>';
      }
      if (detailSub) {
        detailSub.textContent = (compDef && compDef.name) || (stage.client && stage.client.name) || '建築設計コンペ';
      }
      if (btnBack) {
        btnBack.innerHTML = '<i class="ph-bold ph-arrow-left"></i><span>コンペ</span>';
      }
      if (btnStart) {
        btnStart.innerHTML = `<i class="ph-bold ph-play-circle" style="font-size:17px;"></i> 参加費 ${comp.entryFee}万で開始`;
      }

      // テーマ加点一覧と採点ルール目安を #req-list に明示
      const rl = document.getElementById('req-list');
      if (rl && compDef && Array.isArray(compDef.bonuses)) {
        const hdr = document.createElement('div');
        hdr.style.cssText = 'font-size:11px; font-weight:bold; color:#fde047; margin:10px 0 4px; display:flex; align-items:center; gap:4px;';
        hdr.innerHTML = '<i class="ph-fill ph-sparkle" style="color:#f59e0b;"></i> 審査加点ポイント';
        rl.appendChild(hdr);
        compDef.bonuses.forEach(b => {
          const item = document.createElement('div');
          item.className = 'req-item';
          item.style.background = '#1e293b';
          item.style.borderColor = 'rgba(251,191,36,0.35)';
          item.innerHTML = `<i class="ph-bold ph-medal" style="color:#fbbf24; font-size:15px;"></i><span style="color:#fef3c7;">${esc(b.label)}</span>`;
          rl.appendChild(item);
        });

        const ruleBox = document.createElement('div');
        ruleBox.className = 'dxc-sub-section';
        ruleBox.style.cssText = 'margin-top:8px; font-size:10px; color:#cbd5e1; line-height:1.55;';
        ruleBox.innerHTML = `
          <div style="font-weight:800; color:#7dd3fc; margin-bottom:3px;"><i class="ph-bold ph-info"></i> 採点基準（100点満点 ／ 銀${comp.silverScore}点・金${comp.goldScore}点）</div>
          <div>・<strong>必須規定 (40点)</strong>：全部屋動線・浴室トイレ・予算・延床・必須条件を全達成</div>
          <div>・<strong>空間完成度 (10点)</strong>：${comp.maxFloorCells ? '上限枠への' : ''}建蔽率${allowGarden ? '(🌿庭35%迄込)' : ''} [30/45/60/70/80%で2/3/4/5/6点] ＋ 基本4設備(LDK/BT別/洗面/収納 各1点)</div>
          <div>・<strong>設計品質 (15点)</strong>：快適度(建蔽50%+要望50%+コンボ) [70/80/85/90/95/100/110%で1〜7点] ＋ 良コンボ(+2点×最大4件)</div>
          <div>・<strong>テーマ加点 (35点)</strong>：上記加点条件の合計（NGコンボは -15点＆金賞不可）</div>
          <div style="color:#94a3b8; margin-top:2px;">※コンペ中は月次市況・社員の資材割引は適用されず全員共通の定価計算です（手札・反転・R&D等は有効）。</div>
        `;
        rl.appendChild(ruleBox);
      }
    } else {
      if (statRentLabel) statRentLabel.textContent = '目標活用';
      if (btnStart) {
        btnStart.innerHTML = '<i class="ph-bold ph-play-circle" style="font-size:17px;"></i> 設計開始';
      }
    }
  }

  function syncGameScreenChrome(stage) {
    const budgetVal = document.getElementById('hdr-budget');
    const spentVal = document.getElementById('hdr-spent-cost');
    const scoreVal = document.getElementById('realtime-rent-badge');
    const targetVal = document.getElementById('hdr-target-rent');

    const lblBudget = budgetVal && budgetVal.previousElementSibling;
    const lblSpent = spentVal && spentVal.previousElementSibling;
    const lblScore = scoreVal && scoreVal.previousElementSibling;
    const lblTarget = targetVal && targetVal.previousElementSibling;

    const btnFinish = document.getElementById('btn-finish');
    const btnForfeit = document.getElementById('btn-comp-forfeit');

    const isComp = Boolean(stage && stage.competition);
    const isReno = Boolean(!isComp && stage && stage.renovation);
    if (lblBudget) lblBudget.textContent = isComp ? '予算残' : '残資金';
    if (lblSpent) lblSpent.textContent = isComp ? '建築費' : (isReno ? '工事費' : '総投資');
    if (lblScore) lblScore.textContent = isComp ? '審査点' : (isReno ? '請負報酬' : '現在査定');
    if (lblTarget) lblTarget.textContent = isComp ? (stage.competition.maxFloorCells ? '延床' : '金賞ライン') : '敷地活用';

    if (btnFinish) {
      btnFinish.innerHTML = isComp
        ? '<i class="ph-bold ph-paper-plane-tilt" style="font-size:14px; color:var(--c-amber);"></i> 提出する'
        : '<i class="ph-bold ph-check-square-offset" style="font-size:14px; color:var(--c-emerald);"></i> 設計完了';
    }
    if (btnForfeit) {
      btnForfeit.style.display = isComp ? 'inline-flex' : 'none';
    }
    if (isComp) {
      if (scoreVal) {
        scoreVal.innerHTML = '0<span style="font-size:9px;color:var(--c-text2);">点</span>';
        scoreVal.style.color = '#94a3b8';
      }
      if (targetVal) {
        if (stage.competition.maxFloorCells) {
          targetVal.innerHTML = `0<span style="font-size:9px;color:var(--c-text2);">/${stage.competition.maxFloorCells}ﾏｽ</span>`;
          targetVal.style.color = 'var(--c-emerald)';
        } else {
          targetVal.innerHTML = `${stage.competition.goldScore}<span style="font-size:9px;color:var(--c-text2);">点</span>`;
          targetVal.style.color = '#fde047';
        }
      }
      updateRealtimeFromGame();
    }
  }

  function updateRealtimeFromGame(counts, combos, rentRes) {
    const evalCtx = buildEvalContextFromGlobals(counts, combos, rentRes);
    if (!evalCtx) return false;
    return updateRealtimeUI(evalCtx.stage, evalCtx, document.getElementById('mission-req-pills'));
  }

  function updateRealtimeUI(stage, evalCtx, pillsContainer) {
    if (!stage || !stage.competition) return false;
    const res = evaluateCompetition(stage, evalCtx);
    if (!res) return false;

    const scoreEl = document.getElementById('realtime-rent-badge');
    if (scoreEl) {
      scoreEl.innerHTML = `${res.totalScore}<span style="font-size:9px;color:var(--c-text2);">点</span>`;
      scoreEl.style.color = res.rank === 'gold'
        ? '#fde047'
        : (res.rank === 'silver' ? '#7dd3fc' : (res.rank === 'bronze' ? '#f59e0b' : '#94a3b8'));
    }

    const targetEl = document.getElementById('hdr-target-rent');
    if (targetEl) {
      if (res.maxFloorCells) {
        targetEl.innerHTML = `${res.floorCells}<span style="font-size:9px;color:var(--c-text2);">/${res.maxFloorCells}ﾏｽ</span>`;
        targetEl.style.color = res.floorOk ? 'var(--c-emerald)' : 'var(--c-rose)';
      } else {
        targetEl.innerHTML = `${res.goldScore}<span style="font-size:9px;color:var(--c-text2);">点</span>`;
        targetEl.style.color = '#fde047';
      }
    }

    if (pillsContainer) {
      pillsContainer.querySelectorAll('[data-comp-pill]').forEach(el => el.remove());
      let extraHtml = '';
      extraHtml += `<div class="req-pill ${res.budgetOk ? 'met' : 'unmet'}" data-comp-pill="1">
        <i class="ph-bold ${res.budgetOk ? 'ph-check-circle' : 'ph-warning'}"></i>
        <span>予算 ${res.totalSpent.toFixed(0)}/${res.budgetLimit}万</span>
      </div>`;
      if (res.maxFloorCells) {
        extraHtml += `<div class="req-pill ${res.floorOk ? 'met' : 'unmet'}" data-comp-pill="1">
          <i class="ph-bold ${res.floorOk ? 'ph-check-circle' : 'ph-warning'}"></i>
          <span>延床 ${res.floorCells}/${res.maxFloorCells}ﾏｽ</span>
        </div>`;
      }
      const metBonusCount = res.bonusResults.filter(b => b.met).length;
      extraHtml += `<div class="req-pill opt ${metBonusCount > 0 ? 'met' : 'unmet'}" data-comp-pill="1">
        <i class="ph-bold ph-medal"></i>
        <span>加点 ${metBonusCount}/${res.bonusResults.length} ｜ ${res.rankMeta.icon}${res.rankMeta.name}見込</span>
      </div>`;
      pillsContainer.insertAdjacentHTML('beforeend', extraHtml);
    }
    return true;
  }

  function renderInGameDetailModal(stage) {
    const titleEl = document.querySelector('#mission-modal .mission-card-title span');
    const quoteEl = document.getElementById('modal-client-quote');
    const mrl = document.getElementById('modal-req-list');
    if (!stage || !stage.competition) {
      if (titleEl) titleEl.innerHTML = '<i class="ph-fill ph-clipboard-text"></i> クライアントの要望';
      return;
    }
    if (titleEl) titleEl.innerHTML = '<i class="ph-fill ph-trophy" style="color:#fbbf24;"></i> コンペ審査要項';
    const evalCtx = buildEvalContextFromGlobals();
    const res = evalCtx ? evaluateCompetition(stage, evalCtx) : null;
    if (quoteEl && res) {
      quoteEl.innerHTML = `<strong>${esc(res.compName)}</strong> ／ 現在 <strong>${res.totalScore}点</strong> ｜ ${res.rankMeta.icon} ${res.rankMeta.name}見込<br><span style="color:#94a3b8; font-size:10.5px;">銀賞 ${res.silverScore}点 ・ 金賞 ${res.goldScore}点</span>`;
    }
    if (mrl && res) {
      const items = [
        `<div class="req-item"><i class="ph-bold ${res.budgetOk ? 'ph-check-circle' : 'ph-x-circle'}" style="color:${res.budgetOk ? '#10b981' : '#f43f5e'};font-size:16px;"></i><span>モデル予算 ${res.totalSpent.toFixed(1)} / ${res.budgetLimit}万</span></div>`
      ];
      if (res.maxFloorCells) {
        items.push(`<div class="req-item"><i class="ph-bold ${res.floorOk ? 'ph-check-circle' : 'ph-x-circle'}" style="color:${res.floorOk ? '#10b981' : '#f43f5e'};font-size:16px;"></i><span>延床上限 ${res.floorCells} / ${res.maxFloorCells}ﾏｽ</span></div>`);
      }
      res.reqResults.forEach(r => {
        items.push(`<div class="req-item"><i class="ph-bold ${r.met ? 'ph-check-circle' : 'ph-clock'}" style="color:${r.met ? '#10b981' : '#94a3b8'};font-size:16px;"></i><span>${esc(r.text)}</span></div>`);
      });
      res.bonusResults.forEach(b => {
        items.push(`<div class="req-item" style="background:${b.met ? '#fefce8' : '#1e293b'}; border-color:${b.met ? '#fef08a' : '#334155'};"><i class="ph-bold ${b.met ? 'ph-medal' : 'ph-circle'}" style="color:${b.met ? '#d97706' : '#64748b'};font-size:16px;"></i><span style="color:${b.met ? '#854d0e' : '#cbd5e1'};">${esc(b.label)}</span></div>`);
      });
      items.push(`<div class="dxc-sub-section" style="margin-top:8px;"><div class="dxc-sub-sec-title">現在の採点内訳</div>${renderScoreBreakdownRowsHtml(res, { isFinal: true })}</div>`);
      mrl.innerHTML = items.join('');
    }
  }

  /* ============================================================
     11. ＋α枠・指定デッキ モーダル UI
  ============================================================ */
  function openDeckModal(compId, slotIdx = null) {
    const compDef = getCompDef(compId);
    if (!compDef) return;
    ensureModals();
    callAudio();
    callSound('tap');

    if (compDef.deckMode === 'semi') {
      const slots = getSemiAlphaSlots(compId);
      _alphaEditingIndex = (slotIdx !== null && slotIdx >= 0 && slotIdx < slots.length) ? slotIdx : 0;
    } else {
      _alphaEditingIndex = null;
    }
    renderDeckModal(compDef);
    const modal = document.getElementById('comp-alpha-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeDeckModal() {
    const modal = document.getElementById('comp-alpha-modal');
    if (modal) modal.style.display = 'none';
    _alphaEditingIndex = null;
  }

  function setAlphaSlot(compId, slotIdx, pieceId) {
    const compDef = getCompDef(compId);
    if (!compDef || compDef.deckMode !== 'semi') return;
    const gs = getGs();
    const slots = getSemiAlphaSlots(compId, gs);
    if (slotIdx < 0 || slotIdx >= slots.length) return;
    if (pieceId && !isPieceUnlockedSafe(pieceId)) return;

    callAudio();
    callSound(pieceId ? 'place' : 'rotate');
    slots[slotIdx] = pieceId || null;
    ensureState(gs).semiAlphaByComp[compId] = slots;
    if (typeof _deps.saveGame === 'function') _deps.saveGame();
    renderDeckModal(compDef);
    const curStage = typeof _deps.getStage === 'function' ? _deps.getStage() : null;
    if (curStage && curStage.competition && curStage.competition.compId === compId) {
      renderMissionDeckPanel(curStage);
    }
  }

  function renderDeckModal(compDef) {
    const body = document.getElementById('comp-alpha-body');
    const titleEl = document.getElementById('comp-alpha-title');
    if (!body || !compDef) return;

    const pMap = getPieceMapSafe();
    const isFixed = compDef.deckMode === 'fixed';
    if (titleEl) {
      titleEl.innerHTML = isFixed
        ? `<i class="ph-bold ph-lock" style="color:#fbbf24;"></i> ${esc(compDef.name)} 指定デッキ`
        : `<i class="ph-bold ph-cards" style="color:#38bdf8;"></i> ＋α自由枠の編成`;
    }

    const baseList = isFixed ? (compDef.fixedDeckIds || []) : (compDef.baseDeckIds || []);
    const countsMap = new Map();
    baseList.forEach(pid => countsMap.set(pid, (countsMap.get(pid) || 0) + 1));
    const baseChips = Array.from(countsMap.entries()).map(([pid, cnt]) => {
      const p = pMap[pid];
      return `<span class="dxc-piece-chip">${esc(p ? p.name : pid)}×${cnt}</span>`;
    }).join('');

    if (isFixed) {
      body.innerHTML = `
        <div style="font-size:11.5px; color:#cbd5e1; margin-bottom:10px;">
          大会規定の固定構成（計 ${baseList.length}枚）です。手札を入れ替えずに挑みます。
        </div>
        <div class="dxc-piece-chips">${baseChips}</div>
      `;
      return;
    }

    const slots = getSemiAlphaSlots(compDef.id);
    const activeIdx = _alphaEditingIndex !== null ? _alphaEditingIndex : 0;
    const unlockedPieces = getPieceLibSafe().filter(p => isPieceUnlockedSafe(p.id));

    const slotBtns = slots.map((pid, idx) => {
      const p = pid ? pMap[pid] : null;
      const isSel = idx === activeIdx;
      return `
        <button type="button" class="dxc-alpha-pill ${p ? 'is-filled' : ''} ${isSel ? 'is-editing' : ''}" onclick="DXCompetition._selectAlphaSlot('${esc(compDef.id)}', ${idx})">
          <span>＋α${idx + 1}</span>
          <strong>${p ? esc(p.name) : '空き枠'}</strong>
        </button>
      `;
    }).join('');

    const pickerHtml = unlockedPieces.map(p => {
      const curSel = slots[activeIdx] === p.id;
      return `
        <button type="button" class="dxc-picker-btn ${curSel ? 'is-selected' : ''}" onclick="DXCompetition._setAlphaSlot('${esc(compDef.id)}', ${activeIdx}, '${esc(p.id)}')">
          <div style="font-weight:800; font-size:11px; color:#f8fafc;">${esc(p.name)}</div>
          <div style="font-size:9.5px; color:#94a3b8;">${p.cost.toFixed(1)}万</div>
        </button>
      `;
    }).join('');

    body.innerHTML = `
      <div class="dxc-sub-section" style="margin-bottom:10px;">
        <div class="dxc-sub-sec-title">大会指定の基礎セット (${baseList.length}枚)</div>
        <div class="dxc-piece-chips">${baseChips}</div>
      </div>

      <div class="dxc-sub-sec-title" style="margin-bottom:6px;">自由枠（＋α${activeIdx + 1} を選択中）</div>
      <div class="dxc-alpha-grid" style="margin-bottom:10px;">${slotBtns}</div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span style="font-size:10.5px; color:#cbd5e1;">解放済みパーツから選択</span>
        <button type="button" class="btn btn-slate" style="padding:3px 8px; font-size:10px;" onclick="DXCompetition._setAlphaSlot('${esc(compDef.id)}', ${activeIdx}, null)">空にする</button>
      </div>
      <div class="dxc-picker-grid">${pickerHtml}</div>
    `;
  }

  /* ============================================================
     12. コンペ会場モーダル（今月開催 ＋ 全13大会制覇状況）
  ============================================================ */
  function openCompetitionModal(initialTab = null) {
    const gs = getGs();
    if (!gs) return;
    ensureState(gs);
    ensureModals();
    callAudio();
    callSound('tap');

    if (initialTab === 'current' || initialTab === 'roster') {
      _hubTab = initialTab;
    } else {
      _hubTab = isCompetitionMonth(gs.month) ? 'current' : 'roster';
    }
    renderHubModal();
    const modal = document.getElementById('comp-hub-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeHubModal() {
    const modal = document.getElementById('comp-hub-modal');
    if (modal) modal.style.display = 'none';
  }

  function renderCompCard(compDef, opts = {}) {
    const gs = getGs();
    const compState = ensureState(gs);
    const elig = checkEligibility(compDef, gs);
    const best = getBestRank(compDef.id, gs);
    const medalMeta = RANK_LABELS[best] || RANK_LABELS.none;
    const tierInfo = TIER_META[compDef.tier] || TIER_META.entry;
    const isHeldNow = isCompetitionMonth(gs.month) && (compDef.seasonMonth === 0 || compDef.seasonMonth === getCalendarMonth(gs.month));
    const alreadyPlayedThisMonth = compState && compState.lastPlayedMonth === gs.month;
    const canPickNow = opts.allowEnter && isHeldNow && elig.canEnter && !alreadyPlayedThisMonth && !(gs.activeBuild && gs.activeBuild.stage);

    const reqNames = (compDef.requiredPieces || []).length > 0
      ? compDef.requiredPieces.map(pid => {
          const p = getPieceMapSafe()[pid];
          const ok = isPieceUnlockedSafe(pid);
          return `<span class="dxc-req-chip ${ok ? 'is-ok' : 'is-lock'}">${ok ? '✓' : '🔒'}${esc(p ? p.name : pid)}</span>`;
        }).join('')
      : '<span class="dxc-req-chip is-ok">R&D不要</span>';

    const medalPill = best !== 'none'
      ? `<span class="dxc-medal-pill dxc-medal-${best}">${medalMeta.icon} 最高 ${medalMeta.name}</span>`
      : '<span class="dxc-medal-pill dxc-medal-none">未入賞</span>';

    let btnHtml = '';
    if (opts.allowEnter) {
      if (alreadyPlayedThisMonth) {
        btnHtml = '<button type="button" class="btn btn-slate dxc-enter-btn" disabled>今月は出場済み</button>';
      } else if (elig.trialLocked) {
        btnHtml = `<button type="button" class="btn btn-slate dxc-enter-btn" onclick="window.DXDifficulty && window.DXDifficulty.openTrialUpsell && window.DXDifficulty.openTrialUpsell('上位コンペ（上級・4大大会）')">🔒 完全版で開放</button>`;
      } else if (!elig.canEnter) {
        btnHtml = `<button type="button" class="btn btn-slate dxc-enter-btn" disabled>🔒 ${esc(elig.lockReasons.join(' / '))}</button>`;
      } else if (!elig.fundsOk) {
        btnHtml = `<button type="button" class="btn btn-amber dxc-enter-btn" onclick="DXCompetition.selectOffer('${esc(compDef.id)}')">要項を見る・参加費${compDef.entryFee}万不足</button>`;
      } else {
        btnHtml = `<button type="button" class="btn btn-amber dxc-enter-btn" onclick="DXCompetition.selectOffer('${esc(compDef.id)}')"><i class="ph-bold ph-trophy"></i> 要項を見る・出場準備</button>`;
      }
    }

    return `
      <div class="dxc-comp-card ${elig.canEnter ? '' : 'is-locked'} ${compDef.tier === 'major' ? 'is-major' : ''}">
        <div class="dxc-comp-top">
          <div style="display:flex; align-items:center; gap:7px; min-width:0;">
            <span class="dxc-comp-avatar">${compDef.avatar || '🏆'}</span>
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                <span class="dxc-tier-pill ${tierInfo.badgeCls}">${tierInfo.label}</span>
                <span class="dxc-season-pill">${SEASON_LABELS[compDef.seasonMonth] || ''}</span>
              </div>
              <div class="dxc-comp-name">${esc(compDef.name)}</div>
            </div>
          </div>
          ${medalPill}
        </div>
        <div class="dxc-comp-desc">${esc(compDef.tagline)}</div>
        <div class="dxc-comp-meta">
          <span>参加条件: <strong>Rank ${compDef.minOfficeLevel + 1}〜</strong></span>
          <span>デッキ: <strong>${getDeckModeShortLabel(compDef)}</strong></span>
        </div>
        <div class="dxc-comp-reqs">${reqNames}</div>
        <div class="dxc-comp-prizes">
          <span>参加費 <strong>${compDef.entryFee}万</strong></span>
          <span>🥉${compDef.prizes.bronze} / 🥈${compDef.prizes.silver} / 🥇<strong>${compDef.prizes.gold}万</strong></span>
        </div>
        ${canPickNow || opts.allowEnter ? `<div style="margin-top:8px;">${btnHtml}</div>` : ''}
      </div>
    `;
  }

  function renderHubModal() {
    const gs = getGs();
    const compState = ensureState(gs);
    if (!gs || !compState) return;

    const calY = getCalendarYear(gs.month);
    const calM = getCalendarMonth(gs.month);
    const heldNow = isCompetitionMonth(gs.month);
    const playedThisMonth = compState.lastPlayedMonth === gs.month;

    const subEl = document.getElementById('comp-hub-subtitle');
    if (subEl) {
      const nextM = getNextCompetitionMonth(gs.month);
      const nextCalY = getCalendarYear(nextM);
      const nextCalM = getCalendarMonth(nextM);
      subEl.textContent = heldNow
        ? `${calY}年目 ${calM}月 ｜ コンペ開催月`
        : `${calY}年目 ${calM}月 ｜ 次回 ${nextCalY}年目${nextCalM}月`;
    }

    const tabCur = document.getElementById('comp-tab-current');
    const tabRos = document.getElementById('comp-tab-roster');
    if (tabCur) tabCur.className = `btn ${_hubTab === 'current' ? 'btn-primary' : 'btn-slate'}`;
    if (tabRos) tabRos.className = `btn ${_hubTab === 'roster' ? 'btn-primary' : 'btn-slate'}`;

    const bodyEl = document.getElementById('comp-hub-body');
    if (!bodyEl) return;

    if (_hubTab === 'current') {
      if (!heldNow) {
        const nextM = getNextCompetitionMonth(gs.month);
        const nextCalM = getCalendarMonth(nextM);
        const nextList = COMPETITIONS.filter(c => c.seasonMonth === 0 || c.seasonMonth === nextCalM);
        bodyEl.innerHTML = `
          <div class="dxc-offmonth-banner">
            <div><strong>今月（${calM}月）はコンペ非開催です</strong></div>
            <div>次回 <strong>${nextCalM}月</strong> に以下の4大会が開かれます。</div>
          </div>
          ${nextList.map(c => renderCompCard(c, { allowEnter: false })).join('')}
        `;
        return;
      }

      const activeList = COMPETITIONS.filter(c => c.seasonMonth === 0 || c.seasonMonth === calM);
      const activeNotice = (gs.activeBuild && gs.activeBuild.stage)
        ? `<div class="dxc-offmonth-banner">⚠️ 現在進行中の建築があります。ホームから再開してください。</div>`
        : (playedThisMonth
          ? `<div class="dxc-offmonth-banner">今月の出場は完了しています。</div>`
          : (gs.tutorialPhase && gs.tutorialPhase !== 'done'
            ? `<div class="dxc-offmonth-banner">チュートリアル完了後に出場できます。</div>`
            : ''));

      bodyEl.innerHTML = activeNotice + activeList.map(c => renderCompCard(c, { allowEnter: true })).join('');
      return;
    }

    // Tab 2: 全13大会制覇一覧
    const goldCount = COMPETITIONS.filter(c => getBestRank(c.id, gs) === 'gold').length;
    const silverOrMore = COMPETITIONS.filter(c => RANK_SCORE[getBestRank(c.id, gs)] >= RANK_SCORE.silver).length;
    const curOffLv = (gs.company && gs.company.officeLevel) || 0;
    const nextGate = curOffLv < 4 ? getOfficeUpgradeGate(curOffLv + 1, gs) : null;
    const endGate = curOffLv >= 4 ? getTrueEndingGate(gs) : null;

    const gateHtml = nextGate ? `
      <div class="dxc-gate-summary ${nextGate.unlocked ? 'is-clear' : ''}">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <strong>次ランク昇格条件: ${esc(nextGate.label)}</strong>
          <span>${esc(nextGate.progressText)}</span>
        </div>
      </div>
    ` : `
      <div class="dxc-gate-summary ${endGate && endGate.unlocked ? 'is-clear' : ''}">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <strong>最終目標: ${esc(endGate ? endGate.label : '🏆 4大大会 全4冠')}</strong>
          <span>${esc(endGate ? endGate.progressText : '')}</span>
        </div>
      </div>
    `;

    const sections = ['entry', 'standard', 'advanced', 'major'].map(tierKey => {
      const meta = TIER_META[tierKey];
      const list = COMPETITIONS.filter(c => c.tier === tierKey);
      return `
        <div class="dxc-roster-sec-title"><span class="dxc-tier-pill ${meta.badgeCls}">${meta.label}</span></div>
        ${list.map(c => renderCompCard(c, { allowEnter: heldNow && (c.seasonMonth === 0 || c.seasonMonth === calM) })).join('')}
      `;
    }).join('');

    bodyEl.innerHTML = `
      <div class="dxc-roster-stats">
        <span>金賞制覇 <strong>${goldCount} / ${COMPETITIONS.length}</strong></span>
        <span>銀賞以上 <strong>${silverOrMore} / ${COMPETITIONS.length}</strong></span>
      </div>
      ${gateHtml}
      ${sections}
    `;
  }

  /* ============================================================
     13. ホーム／受付UIバッジ連動＆動的モーダル構築
  ============================================================ */
  function updateHomeUI(gs) {
    const state = gs || getGs();
    if (!state) return;
    const compState = ensureState(state);
    const btn = document.getElementById('btn-open-competition');
    if (btn) {
      const tutActive = state.tutorialPhase && state.tutorialPhase !== 'done';
      const heldNow = isCompetitionMonth(state.month) && compState.lastPlayedMonth !== state.month && !tutActive;
      const goldCnt = COMPETITIONS.filter(c => getBestRank(c.id, state) === 'gold').length;
      btn.classList.toggle('is-comp-open', heldNow);
      btn.innerHTML = heldNow
        ? `<i class="ph-bold ph-trophy" style="color:#fde047;"></i> コンペ開催中`
        : `<i class="ph-bold ph-trophy" style="color:#fbbf24;"></i> コンペ${goldCnt > 0 ? ` ${goldCnt}/13` : ''}`;
    }

    const capCompBtn = document.getElementById('btn-cap-to-comp');
    if (capCompBtn) {
      const heldNow = isCompetitionMonth(state.month) && compState.lastPlayedMonth !== state.month;
      capCompBtn.style.display = heldNow ? 'flex' : 'none';
    }
  }

  function renderMissionSelectBanner(container) {
    const gs = getGs();
    if (!container || !gs) return;
    const compState = ensureState(gs);
    const existing = document.getElementById('comp-select-banner');
    if (existing) existing.remove();

    if (!isCompetitionMonth(gs.month) || compState.lastPlayedMonth === gs.month) return;
    if (gs.tutorialPhase && gs.tutorialPhase !== 'done') return;

    const calM = getCalendarMonth(gs.month);
    const banner = document.createElement('div');
    banner.id = 'comp-select-banner';
    banner.className = 'dxc-select-banner';
    banner.innerHTML = `
      <div>
        <div style="font-size:12.5px; font-weight:900; color:#fde047;">🏆 ${calM}月 建築設計コンペ開催中</div>
        <div style="font-size:10.5px; color:#e2e8f0; margin-top:2px;">所有棟数を増やさず賞金・昇格実績に挑戦</div>
      </div>
      <button type="button" class="btn btn-amber" style="padding:7px 11px; font-size:11.5px; font-weight:900; flex-shrink:0;" onclick="DXCompetition.openModal('current')">会場へ</button>
    `;
    container.prepend(banner);
  }

  function ensureModals() {
    if (_modalsCreated) return;
    _modalsCreated = true;

    const hub = document.createElement('div');
    hub.id = 'comp-hub-modal';
    hub.className = 'dxc-modal-backdrop';
    hub.style.zIndex = '225';
    hub.innerHTML = `
      <div class="mission-card dxc-modal-shell" style="max-width:460px; max-height:88vh;">
        <div class="dxc-modal-head">
          <div>
            <div style="font-size:16px; font-weight:900; color:#fde047; display:flex; align-items:center; gap:6px;">
              <i class="ph-fill ph-trophy" style="color:#f59e0b;"></i> 建築設計コンペ
            </div>
            <div id="comp-hub-subtitle" style="font-size:11px; color:var(--c-text2); margin-top:2px;">2・5・8・11月開催</div>
          </div>
          <button type="button" id="btn-close-comp-hub" class="dxc-close-btn"><i class="ph-bold ph-x"></i></button>
        </div>
        <div style="display:flex; gap:6px; margin-bottom:10px;">
          <button type="button" id="comp-tab-current" class="btn btn-primary" style="flex:1; justify-content:center; padding:8px; font-size:12px;">今月の大会</button>
          <button type="button" id="comp-tab-roster" class="btn btn-slate" style="flex:1; justify-content:center; padding:8px; font-size:12px;">全13大会・制覇表</button>
        </div>
        <div id="comp-hub-body" class="dxc-scroll-body"></div>
      </div>
    `;
    document.body.appendChild(hub);

    const alpha = document.createElement('div');
    alpha.id = 'comp-alpha-modal';
    alpha.className = 'dxc-modal-backdrop';
    alpha.style.zIndex = '235';
    alpha.innerHTML = `
      <div class="mission-card dxc-modal-shell" style="max-width:430px; max-height:88vh;">
        <div class="dxc-modal-head">
          <div id="comp-alpha-title" style="font-size:15px; font-weight:900; color:#e0f2fe; display:flex; align-items:center; gap:6px;"></div>
          <button type="button" id="btn-close-comp-alpha" class="dxc-close-btn"><i class="ph-bold ph-x"></i></button>
        </div>
        <div id="comp-alpha-body" class="dxc-scroll-body"></div>
        <button type="button" id="btn-done-comp-alpha" class="btn btn-primary" style="width:100%; justify-content:center; padding:10px; margin-top:10px; font-size:13px;">完了</button>
      </div>
    `;
    document.body.appendChild(alpha);

    const sub = document.createElement('div');
    sub.id = 'comp-submit-modal';
    sub.className = 'dxc-modal-backdrop';
    sub.style.zIndex = '270';
    sub.innerHTML = `
      <div class="mission-card dxc-modal-shell" style="max-width:390px; max-height:88vh;">
        <div class="dxc-modal-head">
          <div style="font-size:15px; font-weight:900; color:#fde047; display:flex; align-items:center; gap:6px;">
            <i class="ph-bold ph-paper-plane-tilt"></i> 審査へ提出
          </div>
          <button type="button" id="btn-close-comp-submit" class="dxc-close-btn"><i class="ph-bold ph-x"></i></button>
        </div>
        <div id="comp-submit-summary" class="dxc-scroll-body"></div>
        <div id="comp-submit-warn" class="dxc-submit-alert" style="margin-top:10px;"></div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button type="button" id="btn-cancel-comp-submit" class="btn btn-slate" style="flex:1; justify-content:center; padding:10px; font-size:12px;">戻って調整</button>
          <button type="button" id="btn-exec-comp-submit" class="btn btn-amber" style="flex:1.35; justify-content:center; padding:10px; font-size:12.5px; font-weight:900;">審査へ提出する</button>
        </div>
      </div>
    `;
    document.body.appendChild(sub);

    const forfeit = document.createElement('div');
    forfeit.id = 'comp-forfeit-modal';
    forfeit.className = 'dxc-modal-backdrop';
    forfeit.style.zIndex = '270';
    forfeit.innerHTML = `
      <div class="mission-card dxc-modal-shell" style="max-width:350px;">
        <div class="dxc-modal-head">
          <div style="font-size:15px; font-weight:900; color:#fda4af; display:flex; align-items:center; gap:6px;">
            <i class="ph-bold ph-flag"></i> コンペ棄権の確認
          </div>
          <button type="button" id="btn-close-comp-forfeit" class="dxc-close-btn"><i class="ph-bold ph-x"></i></button>
        </div>
        <div class="dxc-submit-alert is-danger">
          <div><strong>コンペを棄権しますか？</strong></div>
          <div>先払いした参加費は戻らず、1ヶ月進みます。</div>
        </div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button type="button" id="btn-cancel-comp-forfeit" class="btn btn-slate" style="flex:1; justify-content:center; padding:10px; font-size:12px;">設計へ戻る</button>
          <button type="button" id="btn-exec-comp-forfeit" class="btn" style="flex:1.2; justify-content:center; padding:10px; font-size:12px; font-weight:900; background:var(--c-rose); color:#fff;">棄権する</button>
        </div>
      </div>
    `;
    document.body.appendChild(forfeit);

    const award = document.createElement('div');
    award.id = 'comp-award-modal';
    award.className = 'dxc-modal-backdrop is-result-sheet';
    award.style.zIndex = '275';
    award.innerHTML = `
      <div class="mission-card dxc-modal-shell dxc-result-sheet">
        <div class="dxc-result-topbar">
          <div style="font-size:14.5px; font-weight:900; color:#fde047; display:flex; align-items:center; gap:6px;">
            <i class="ph-fill ph-trophy" style="color:#f59e0b;"></i> 公式審査結果通知書
          </div>
          <div id="dxc-award-head-meta" style="display:flex; align-items:center; gap:6px; font-size:11.5px; font-weight:800; color:#e2e8f0; min-width:0;"></div>
        </div>
        <div id="comp-award-body" class="dxc-scroll-body"></div>
        <button type="button" id="btn-comp-award-next" class="btn btn-primary" style="width:100%; justify-content:center; padding:12px; margin-top:10px; font-size:13.5px; font-weight:900; flex-shrink:0;">
          今月の決算へ進む
        </button>
      </div>
    `;
    document.body.appendChild(award);

    document.getElementById('btn-close-comp-hub')?.addEventListener('click', closeHubModal);
    hub.addEventListener('pointerdown', e => { if (e.target === hub) closeHubModal(); });
    document.getElementById('comp-tab-current')?.addEventListener('click', () => { _hubTab = 'current'; renderHubModal(); });
    document.getElementById('comp-tab-roster')?.addEventListener('click', () => { _hubTab = 'roster'; renderHubModal(); });

    document.getElementById('btn-close-comp-alpha')?.addEventListener('click', closeDeckModal);
    document.getElementById('btn-done-comp-alpha')?.addEventListener('click', closeDeckModal);
    alpha.addEventListener('pointerdown', e => { if (e.target === alpha) closeDeckModal(); });

    document.getElementById('btn-close-comp-submit')?.addEventListener('click', closeSubmitModal);
    document.getElementById('btn-cancel-comp-submit')?.addEventListener('click', closeSubmitModal);
    document.getElementById('btn-exec-comp-submit')?.addEventListener('click', () => {
      if (typeof _pendingSubmitFn === 'function') _pendingSubmitFn();
    });
    sub.addEventListener('pointerdown', e => { if (e.target === sub) closeSubmitModal(); });

    document.getElementById('btn-close-comp-forfeit')?.addEventListener('click', closeForfeitModal);
    document.getElementById('btn-cancel-comp-forfeit')?.addEventListener('click', closeForfeitModal);
    document.getElementById('btn-exec-comp-forfeit')?.addEventListener('click', () => {
      if (typeof _pendingForfeitFn === 'function') _pendingForfeitFn();
    });
    forfeit.addEventListener('pointerdown', e => { if (e.target === forfeit) closeForfeitModal(); });

    document.getElementById('btn-comp-award-next')?.addEventListener('click', closeAwardModalAndProceed);
  }

  /* ============================================================
     14. 検証ツール補助（次の開催月へジャンプ等）
  ============================================================ */
  function debugJumpToNextCompMonth() {
    const gs = getGs();
    if (!gs) return;
    ensureState(gs);
    if (gs.tutorialPhase && gs.tutorialPhase !== 'done') gs.tutorialPhase = 'done';
    if (!isCompetitionMonth(gs.month)) {
      gs.month = getNextCompetitionMonth(gs.month);
    }
    gs.competition.lastPlayedMonth = 0;
    if ((gs.funds || 0) < 200) gs.funds = 200;
    if (typeof _deps.saveGame === 'function') _deps.saveGame();
    if (typeof _deps.updateHomeUI === 'function') _deps.updateHomeUI();
    openCompetitionModal('current');
    toast(`🏆 ${getCalendarYear(gs.month)}年目${getCalendarMonth(gs.month)}月コンペを開きました`, '#fde047');
  }

  function init(deps) {
    _deps = deps || {};
    ensureState(getGs());
    updateHomeUI(getGs());
    document.getElementById('btn-open-competition')?.addEventListener('click', () => openCompetitionModal());
    document.getElementById('btn-cap-to-comp')?.addEventListener('click', () => {
      const capModal = document.getElementById('capacity-alert-modal');
      if (capModal) capModal.style.display = 'none';
      openCompetitionModal('current');
    });
    document.getElementById('btn-comp-forfeit')?.addEventListener('click', () => {
      callAudio();
      callSound('tap');
      openForfeitConfirm(executeForfeit);
    });
  }

  global.DXCompetition = {
    COMP_MONTHS,
    COMPETITIONS,
    init,
    ensureState,
    getBestRank,
    isCompetitionMonth,
    getNextCompetitionMonth,
    getOfficeUpgradeGate,
    getTrueEndingGate,
    hasClearedMainGoal,
    checkAndApplyClearState,
    flushPendingEnding,
    renderRank5GoalHtml,
    renderOfficeGateHtml,
    checkEligibility,
    getActiveDeckIds,
    openModal: openCompetitionModal,
    closeModal: closeHubModal,
    selectOffer: selectCompetitionOffer,
    openDeckModal,
    _selectAlphaSlot: (compId, idx) => {
      _alphaEditingIndex = idx;
      const def = getCompDef(compId);
      if (def) renderDeckModal(def);
    },
    _setAlphaSlot: setAlphaSlot,
    startCompetitionBuild,
    evaluateCompetition,
    handleFinishButton,
    openSubmitConfirm,
    commitCompetitionResult,
    openResultAwardModal,
    openForfeitConfirm,
    executeForfeit,
    renderMissionDeckPanel,
    setupPreMissionButtons,
    syncGameScreenChrome,
    updateRealtimeFromGame,
    updateRealtimeUI,
    renderInGameDetailModal,
    renderMissionSelectBanner,
    updateHomeUI,
    debugJumpToNextCompMonth
  };
})(window);
