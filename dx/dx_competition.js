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
    return (combos || []).filter(c => c && c.type === 'funny').length;
  }

  function hasAnyComboNamed(combos, names) {
    if (!Array.isArray(combos) || !Array.isArray(names)) return false;
    return combos.some(c => c && names.includes(c.name));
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
    good_combo_count: (need = 2, pts = 14, labelOverride = null) => ({
      id: `b_gcombo_${need}`,
      pts,
      label: labelOverride || `良コンボ ${need}種以上 (+${pts}点)`,
      check: (d) => countPositiveCombos(d.combos) >= need
    }),
    named_any: (id, label, names, pts = 14) => ({
      id,
      pts,
      label: `${label} (+${pts}点)`,
      check: (d) => hasAnyComboNamed(d.combos, names)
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
      lotPool: ['square_s', 'square_m', 'wide_rect', 'mini_l'],
      locationPool: ['park_south', 'station_front', 'sakura_alley'],
      budgetOptions: [84, 88, 92],
      maxFloorOptions: null,
      baseReqKeys: ['btsep', 'reach'],
      extraReqPool: [['opt-closet'], ['opt-wash']],
      goldScore: 78,
      silverScore: 58,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.no_ng(12),
        BONUS_BUILDERS.good_combo_count(1, 14, '王道・立地コンボ 1種以上 (+14点)'),
        BONUS_BUILDERS.budget_margin(15, 10)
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
      lotPool: ['square_xs', 'square_s', 'wide_rect', 'mini_l'],
      locationPool: ['station_front', 'park_south', 'sakura_alley'],
      budgetOptions: [70, 74, 78],
      maxFloorOptions: null,
      baseReqKeys: ['btsep', 'reach'],
      extraReqPool: [['ldk1_room1'], ['opt-kitchen', 'opt-closet']],
      goldScore: 80,
      silverScore: 60,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.budget_margin(18, 16),
        BONUS_BUILDERS.no_ng(12),
        BONUS_BUILDERS.good_combo_count(1, 10, '良コンボ 1種以上 (+10点)')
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
      lotPool: ['square_s', 'square_m', 'corner_cut', 'l_shape'],
      locationPool: ['park_south', 'sakura_alley', 'station_front'],
      budgetOptions: [96, 102, 108],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'wash', 'reach'],
      extraReqPool: [['opt-housework'], ['opt-plumbing']],
      goldScore: 80,
      silverScore: 60,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_housework', '家事ラク動線成立', ['家事ラク動線', '神家事動線'], 13),
        BONUS_BUILDERS.named_any('b_wet', '水回り集約成立', ['水回り集約'], 13),
        BONUS_BUILDERS.no_ng(12)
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
      lotPool: ['square_s', 'square_m', 'convex_t', 'wide_rect'],
      locationPool: ['highway_road', 'station_front', 'park_south'],
      budgetOptions: [94, 100, 106],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'closet2', 'reach'],
      extraReqPool: [['opt-closet2'], ['opt-soundproof']],
      goldScore: 80,
      silverScore: 60,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.closet_cells(4, 14),
        BONUS_BUILDERS.named_any('b_storage_sound', '倉庫・防音系コンボ成立', ['倉庫付き物件', '収納が本体', '完全防音', '防音緩衝レイアウト'], 14),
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
      lotPool: ['square_m', 'corner_cut', 'l_shape', 'u_shape'],
      locationPool: ['park_south', 'sakura_alley', 'ocean_view'],
      budgetOptions: [112, 118, 124],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room2', 'btsep', 'reach'],
      extraReqPool: [['opt-south'], ['opt-sunlight'], ['opt-garden']],
      goldScore: 80,
      silverScore: 60,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_sun_view', '日当たり・陽だまり・景観コンボ', ['日当たり良好', '陽だまりの家', 'パークビュー', '桜並木ビュー', 'オーシャンビュー'], 14),
        BONUS_BUILDERS.good_combo_count(2, 14, '良コンボ 2種以上 (+14点)'),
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
      lotPool: ['square_xs', 'micro_pencil', 'narrow_strip', 'mini_l'],
      locationPool: ['station_front', 'park_south', 'sakura_alley'],
      budgetOptions: [78, 84, 88],
      maxFloorOptions: [14, 15],
      baseReqKeys: ['ldk1_room1', 'btsep', 'reach'],
      extraReqPool: [['wash'], ['closet2']],
      goldScore: 82,
      silverScore: 62,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.floor_under(12, 14),
        BONUS_BUILDERS.budget_margin(14, 12),
        BONUS_BUILDERS.good_combo_count(2, 12, '良コンボ 2種以上 (+12点)')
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
      lotPool: ['square_m', 'square_l', 'l_shape', 'u_shape'],
      locationPool: ['sakura_alley', 'park_south', 'ocean_view'],
      budgetOptions: [112, 118, 126],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'opt-washitsu', 'garden_small', 'reach'],
      extraReqPool: [['opt-garden-large'], ['ldk1_room2']],
      goldScore: 82,
      silverScore: 62,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_wa_view', '桜・公園・オーシャン景観コンボ', ['桜並木ビュー', 'パークビュー', '公園つづきの庭', 'オーシャンビュー'], 12),
        BONUS_BUILDERS.named_any('b_wa_garden', '庭園・古き良き日本家屋コンボ', ['箱庭のある暮らし', '広大なる庭園', '古き良き日本家屋'], 14),
        BONUS_BUILDERS.no_ng(12)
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
      lotPool: ['square_s', 'square_m', 'crank', 'corner_cut'],
      locationPool: ['highway_road', 'station_front', 'ocean_view'],
      budgetOptions: [108, 116, 124],
      maxFloorOptions: null,
      baseReqKeys: ['btsep', 'reach', 'req_studio'],
      extraReqPool: [['ldk1_room1'], ['closet2']],
      goldScore: 82,
      silverScore: 62,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_studio_pro', '完全防音スタジオ / 配信要塞 / 要塞化', ['完全防音スタジオ', '究極の配信要塞', '要塞化'], 15),
        BONUS_BUILDERS.funny_count(1, 13),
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
      lotPool: ['flag_lot', 'crank', 'hourglass', 'courtyard'],
      locationPool: ['highway_road', 'park_south', 'sakura_alley', 'ocean_view'],
      budgetOptions: [120, 128, 136],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room2', 'btsep', 'closet2', 'reach'],
      extraReqPool: [['wash'], ['opt-circulation']],
      goldScore: 82,
      silverScore: 62,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(3, 15, '良コンボ 3種以上 (+15点)'),
        BONUS_BUILDERS.named_any('b_corridor_flow', '回遊・ホワイエ・遮音系成立', ['無限回廊', '家事回遊動線', '大ホワイエ', '完全防音', '防音緩衝レイアウト'], 12),
        BONUS_BUILDERS.no_ng(11)
      ]
    },

    // --- 4大大会（4季｜Rank 4〜｜4冠金賞でRank 5解禁） ---
    {
      id: 'comp_maj_winter',
      tier: 'major',
      seasonMonth: 2,
      minOfficeLevel: 3,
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
      lotPool: ['square_s', 'micro_pencil', 'narrow_strip', 'mini_l'],
      locationPool: ['station_front', 'highway_road', 'park_south'],
      budgetOptions: [92, 96, 100],
      maxFloorOptions: [16, 17],
      baseReqKeys: ['ldk1_room2', 'btsep', 'wash', 'closet2', 'reach'],
      extraReqPool: [],
      goldScore: 84,
      silverScore: 64,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(2, 14, '良コンボ 2種以上 (+14点)'),
        BONUS_BUILDERS.budget_margin(10, 12),
        BONUS_BUILDERS.high_sat(90, 12)
      ]
    },
    {
      id: 'comp_maj_spring',
      tier: 'major',
      seasonMonth: 5,
      minOfficeLevel: 3,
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
      lotPool: ['square_m', 'square_l', 'l_shape', 'courtyard'],
      locationPool: ['ocean_view', 'park_south', 'sakura_alley'],
      budgetOptions: [138, 145, 152],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'req_laundry', 'req_sunroom', 'reach'],
      extraReqPool: [['opt-bath'], ['opt-circulation']],
      goldScore: 85,
      silverScore: 64,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_maj_laundry', '神家事動線 / 回遊サンルーム', ['神家事動線', 'ネコと回遊サンルーム', '家事回遊動線'], 15),
        BONUS_BUILDERS.named_any('b_maj_aqua', 'セレブ浴室 / 海見え / ひなたぼっこ', ['セレブ浴室', '海見えビューバス', 'ひなたぼっこ空間', '水回り集約'], 14),
        BONUS_BUILDERS.high_sat(92, 10)
      ]
    },
    {
      id: 'comp_maj_summer',
      tier: 'major',
      seasonMonth: 8,
      minOfficeLevel: 3,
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
      lotPool: ['square_l', 'corner_cut', 'crank', 'l_shape'],
      locationPool: ['highway_road', 'station_front', 'ocean_view'],
      budgetOptions: [142, 150, 158],
      maxFloorOptions: null,
      baseReqKeys: ['ldk1_room1', 'btsep', 'req_studio', 'req_garage', 'reach'],
      extraReqPool: [['wash'], ['opt-soundproof']],
      goldScore: 85,
      silverScore: 64,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.named_any('b_maj_garage', 'インナーガレージ / ガレージライフ', ['インナーガレージ', 'ガレージライフ', '閉じ込めガレージ'], 15),
        BONUS_BUILDERS.named_any('b_maj_studio', '完全防音スタジオ / 防音緩衝 / 要塞', ['完全防音スタジオ', '防音緩衝レイアウト', '究極の配信要塞', '完全防音'], 14),
        BONUS_BUILDERS.good_combo_count(3, 10, '良コンボ 3種以上 (+10点)')
      ]
    },
    {
      id: 'comp_maj_autumn',
      tier: 'major',
      seasonMonth: 11,
      minOfficeLevel: 3,
      name: 'オータム・グランドスラム杯',
      tagline: '全技術・最強自由デッキで挑む3LDK+邸宅建築の頂上決戦',
      avatar: '👑',
      deckMode: 'free',
      requiredPieces: ['ldk-23'],
      entryFee: 140,
      prizes: { bronze: 140, silver: 310, gold: 580 },
      lotPool: ['square_xl', 'grand_step', 'courtyard', 'hourglass'],
      locationPool: ['park_south', 'ocean_view', 'sakura_alley'],
      budgetOptions: [165, 175, 185],
      maxFloorOptions: null,
      baseReqKeys: ['ldk2', 'btsep', 'toilet2', 'closet4', 'reach'],
      extraReqPool: [['opt-ldk8'], ['opt-plumbing'], ['opt-garden']],
      goldScore: 86,
      silverScore: 65,
      noNgForGold: true,
      bonuses: [
        BONUS_BUILDERS.good_combo_count(4, 16, '良コンボ 4種以上 (+16点)'),
        BONUS_BUILDERS.named_any('b_maj_grand', '大ホワイエ / 陽だまり / 庭園 / 水回り', ['大ホワイエ', '陽だまりの家', '広大なる庭園', '水回り集約'], 13),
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
  function getOfficeUpgradeGate(targetLevel, gs) {
    const state = gs || getGs();
    ensureState(state);
    if (targetLevel <= 0) return { unlocked: true, label: '', progressText: '' };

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
      const list = checkTierList('major');
      let golds = 0;
      list.forEach(c => {
        if (getBestRank(c.id, state) === 'gold') golds++;
      });
      const ok = golds >= list.length;
      return {
        unlocked: ok,
        label: '🏆 4大大会 全4冠',
        progressText: `金賞 ${golds}/4`,
        pct: Math.min(100, Math.round((golds / 4) * 100))
      };
    }

    return { unlocked: true, label: '', progressText: '', pct: 100 };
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
      if (typeof _deps.attachRequestFunctions === 'function') {
        _deps.attachRequestFunctions(cached);
      }
      return cached;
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
        goldScore: compDef.goldScore,
        silverScore: compDef.silverScore,
        noNgForGold: !!compDef.noNgForGold,
        month: curMonth
      }
    };

    if (typeof _deps.attachRequestFunctions === 'function') {
      _deps.attachRequestFunctions(stageObj);
    }
    compState.monthlyOffers[curMonth][compId] = stageObj;
    if (typeof _deps.saveGame === 'function') _deps.saveGame();
    return stageObj;
  }

  /* ============================================================
     7. ライブ＆最終審査採点
  ============================================================ */
  function evaluateCompetition(stage, evalCtx) {
    if (!stage || !stage.competition || !evalCtx) return null;
    const compDef = getCompDef(stage.competition.compId);
    if (!compDef) return null;

    const counts = evalCtx.counts || {};
    const combos = evalCtx.combos || [];
    const sat = Number(evalCtx.sat || 0);
    const totalSpent = Number(evalCtx.totalSpent || 0);
    const floorCells = Number(evalCtx.floorCells || 0);
    const budgetLimit = Number(stage.competition.budgetLimit || compDef.budgetOptions[0] || 100);
    const maxFloorCells = stage.competition.maxFloorCells || null;

    const reqResults = (stage.requests || []).map(r => ({
      id: r.id,
      text: r.text,
      met: !!(r.fn && r.fn(counts, { unreachable: counts.unreachable || 0 }, stage))
    }));
    const reqsOk = reqResults.every(r => r.met);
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

    const bonusCtx = {
      counts,
      combos,
      sat,
      totalSpent,
      budgetLimit,
      floorCells,
      maxFloorCells,
      ngCount
    };

    const bonusResults = (compDef.bonuses || []).map(b => {
      const met = Boolean(b.check && b.check(bonusCtx));
      return {
        id: b.id,
        label: b.label,
        pts: b.pts,
        met
      };
    });

    const bonusPts = bonusResults.reduce((acc, b) => acc + (b.met ? b.pts : 0), 0);
    const satBasePts = Math.round(Math.max(0, Math.min(25, (sat - 55) * (25 / 45))));
    const ngPenalty = ngCount * 16;
    const qualityPts = Math.max(0, satBasePts - ngPenalty);

    const rawScore = (passedGate ? 40 : 0) + qualityPts + bonusPts;
    const totalScore = passedGate
      ? Math.max(40, Math.min(100, rawScore))
      : Math.min(39, Math.max(0, rawScore));

    let rank = 'none';
    if (passedGate) {
      if (totalScore >= compDef.goldScore && (!compDef.noNgForGold || ngCount === 0)) {
        rank = 'gold';
      } else if (totalScore >= compDef.silverScore) {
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
      passedGate,
      failReasons,
      reqResults,
      budgetOk,
      totalSpent,
      budgetLimit,
      floorOk,
      floorCells,
      maxFloorCells,
      ngCount,
      sat,
      basePts: passedGate ? 40 : 0,
      qualityPts,
      satBasePts,
      ngPenalty,
      bonusPts,
      bonusResults,
      totalScore,
      goldScore: compDef.goldScore,
      silverScore: compDef.silverScore,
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
    const sat = (typeof _deps.calcPropertyStats === 'function')
      ? _deps.calcPropertyStats({
          rent: rentRes.rent || 0,
          normalRent: rentRes.normalRent || 0,
          targetRent: stage.targetRent,
          baseRent: counts.totalBaseRent || 0,
          satisfiedCount: (stage.requests || []).filter(r => r.fn && r.fn(counts, { unreachable: counts.unreachable || 0 }, stage)).length,
          totalRequests: (stage.requests || []).length,
          satisfiedOptIds: rentRes.satisfiedOptIds || [],
          amenityPenalty: rentRes.amenityPenalty || 0,
          badCombos,
          goodCombos
        }).satisfaction
      : 75;
    return {
      stage,
      grid: inp.grid,
      visited: inp.visited,
      counts,
      combos,
      sat,
      floorCells: (inp.fp && inp.fp.floorCells) || 0,
      totalSpent: inp.totalSpent || 0,
      ngCount,
      goodCombos,
      badCombos
    };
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
      const extras = commitCompetitionResult(res, { ...evalCtx, builtFurnitureIds: furnIds });

      let thumbUrl = '';
      if (typeof _deps.renderResultThumb === 'function') {
        thumbUrl = _deps.renderResultThumb();
      }
      const finishCompAward = () => {
        openResultAwardModal(res, extras, thumbUrl, () => {
          if (typeof _deps.completeCompetitionMonth === 'function') {
            _deps.completeCompetitionMonth('competition');
          }
        });
      };
      if (global.PixelRenderer && global.PixelRenderer.startCompletionTour) {
        global.PixelRenderer.startCompletionTour({
          gridData: evalCtx.grid,
          stageObj: evalCtx.stage,
          combos: evalCtx.combos || [],
          furniturePlan: builtPlan,
          isVampireDemo: false,
          onFinish: finishCompAward
        });
      } else {
        finishCompAward();
      }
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
          <strong>${b.met ? '対象' : '未達'}</strong>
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
          ${res.ngCount > 0 ? `<div class="dxc-check-row is-ng"><span>⚠️ NGコンボ</span><strong>${res.ngCount}件発生中</strong></div>` : ''}
        </div>
        <div class="dxc-sub-section" style="margin-top:8px;">
          <div class="dxc-sub-sec-title">審査テーマ加点</div>
          ${bonusLines}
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
    if (typeof _deps.saveGame === 'function') _deps.saveGame();

    return { newCombos, newFurniture };
  }

  function openResultAwardModal(res, extras, thumbnailDataUrl, onNextMonth) {
    ensureModals();
    _pendingAwardNextFn = onNextMonth;

    const modal = document.getElementById('comp-award-modal');
    const bodyEl = document.getElementById('comp-award-body');
    if (!modal || !bodyEl || !res) return;

    const rMeta = res.rankMeta || RANK_LABELS.none;
    const netSign = res.netProfit >= 0 ? '+' : '';
    const netColor = res.netProfit > 0 ? '#34d399' : (res.netProfit < 0 ? '#fb7185' : '#cbd5e1');

    const thumbHtml = thumbnailDataUrl
      ? `<img src="${thumbnailDataUrl}" alt="設計間取り" style="width:92px; height:92px; border-radius:8px; border:2px solid rgba(255,255,255,0.2); object-fit:cover; background:#0f172a; flex-shrink:0;" />`
      : '';

    const bonusListHtml = res.bonusResults.map(b => `
      <div class="dxc-check-row ${b.met ? 'is-ok' : 'is-wait'}">
        <span>${b.met ? '✅' : '⬜'} ${esc(b.label)}</span>
        <strong>${b.met ? `+${b.pts}点` : '0点'}</strong>
      </div>
    `).join('');

    const discNotes = [];
    if (extras && Array.isArray(extras.newCombos) && extras.newCombos.length > 0) {
      discNotes.push(`🏆 コンボ図鑑登録: 「${extras.newCombos.map(esc).join('」「')}」`);
    }
    if (extras && Array.isArray(extras.newFurniture) && extras.newFurniture.length > 0) {
      discNotes.push(`🪑 家具図鑑登録: 新規 ${extras.newFurniture.length}種`);
    }

    bodyEl.innerHTML = `
      <div class="dxc-award-hero dxc-award-hero--${rMeta.cls}">
        <div class="dxc-award-seal">
          <div style="font-size:28px; line-height:1;">${rMeta.icon}</div>
          <div style="font-size:15px; font-weight:900;">${rMeta.name}</div>
        </div>
        <div style="flex:1; min-width:0;">
          <div style="font-size:11px; color:#cbd5e1; font-weight:700;">${esc(res.tierLabel)} ｜ ${esc(res.compName)}</div>
          <div style="display:flex; align-items:baseline; gap:8px; margin-top:4px;">
            <span class="font-num" style="font-size:26px; font-weight:900; color:#fde047;">${res.totalScore}<span style="font-size:12px;">点</span></span>
            <span style="font-size:10.5px; color:#94a3b8;">銀${res.silverScore} / 金${res.goldScore}</span>
          </div>
          <div style="font-size:11px; margin-top:3px;">
            賞金 <strong class="font-num" style="color:#fde047;">+${res.prize}万</strong>
            <span style="color:${netColor}; font-weight:800; margin-left:6px;">収支 ${netSign}${res.netProfit}万</span>
          </div>
        </div>
        ${thumbHtml}
      </div>

      ${!res.passedGate ? `
        <div class="dxc-submit-alert is-danger" style="margin-top:10px;">
          <strong>選外理由:</strong> ${res.failReasons.map(esc).join(' ／ ')}
        </div>
      ` : ''}

      <div class="dxc-sub-section" style="margin-top:10px;">
        <div class="dxc-sub-sec-title">採点明細</div>
        <div class="dxc-check-row ${res.passedGate ? 'is-ok' : 'is-ng'}">
          <span>必須レギュレーション</span>
          <strong>${res.passedGate ? '+40点' : '0点'}</strong>
        </div>
        <div class="dxc-check-row">
          <span>間取り品質・満足度 ${res.sat}%${res.ngCount > 0 ? ` / NG -${res.ngPenalty}` : ''}</span>
          <strong>+${res.qualityPts}点</strong>
        </div>
        ${bonusListHtml}
      </div>

      ${discNotes.length > 0 ? `
        <div class="dxc-disc-banner">
          ${discNotes.map(n => `<div>${n}</div>`).join('')}
        </div>
      ` : ''}
    `;

    modal.style.display = 'flex';
    callSound(res.rank === 'none' ? 'error' : 'clear');
  }

  function closeAwardModalAndProceed() {
    const fn = _pendingAwardNextFn;
    const modal = document.getElementById('comp-award-modal');
    if (modal) modal.style.display = 'none';
    _pendingAwardNextFn = null;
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
    const reqHeader = document.querySelector('#req-list > div');

    if (stage && stage.competition) {
      const comp = stage.competition;
      if (statRentLabel) statRentLabel.textContent = 'モデル予算上限';
      if (statRentEl) {
        statRentEl.innerHTML = `${comp.budgetLimit}<span class="stat-unit">万${comp.maxFloorCells ? ` / 延床${comp.maxFloorCells}ﾏｽ` : ''}</span>`;
      }
      if (reqHeader) {
        reqHeader.innerHTML = '<i class="ph-bold ph-trophy"></i> 必須レギュレーション';
      }
      if (btnBack) {
        btnBack.innerHTML = '<i class="ph-bold ph-arrow-left"></i> コンペ一覧';
      }
      if (btnStart) {
        btnStart.innerHTML = `<i class="ph-bold ph-play-circle" style="font-size:17px;"></i> 参加費 ${comp.entryFee}万で開始`;
      }

      // テーマ加点一覧を #req-list に明示
      const rl = document.getElementById('req-list');
      const compDef = getCompDef(comp.compId);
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
      }
    } else {
      if (statRentLabel) statRentLabel.textContent = '目標家賃';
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
    if (lblBudget) lblBudget.textContent = isComp ? '予算残' : '残資金';
    if (lblSpent) lblSpent.textContent = isComp ? '建築費' : '総投資';
    if (lblScore) lblScore.textContent = isComp ? '審査点' : '現在査定';
    if (lblTarget) lblTarget.textContent = isComp ? (stage.competition.maxFloorCells ? '延床' : '金賞ライン') : '目標家賃';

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

    const gateHtml = nextGate ? `
      <div class="dxc-gate-summary ${nextGate.unlocked ? 'is-clear' : ''}">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <strong>次ランク昇格条件: ${esc(nextGate.label)}</strong>
          <span>${esc(nextGate.progressText)}</span>
        </div>
      </div>
    ` : `
      <div class="dxc-gate-summary is-clear">
        <strong>🏆 全ランク昇格条件達成済み</strong>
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
    award.className = 'dxc-modal-backdrop';
    award.style.zIndex = '275';
    award.innerHTML = `
      <div class="mission-card dxc-modal-shell" style="max-width:420px; max-height:90vh;">
        <div class="dxc-modal-head">
          <div style="font-size:15.5px; font-weight:900; color:#fde047; display:flex; align-items:center; gap:6px;">
            <i class="ph-fill ph-trophy" style="color:#f59e0b;"></i> コンペ審査結果
          </div>
        </div>
        <div id="comp-award-body" class="dxc-scroll-body"></div>
        <button type="button" id="btn-comp-award-next" class="btn btn-primary" style="width:100%; justify-content:center; padding:12px; margin-top:12px; font-size:13.5px; font-weight:900;">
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
    isCompetitionMonth,
    getNextCompetitionMonth,
    getOfficeUpgradeGate,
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
