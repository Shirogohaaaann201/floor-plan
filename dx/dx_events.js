'use strict';
/**
 * dx_events.js
 * DX 第3段階 B-1（月次イベント ＆ 年末間取りアワード）
 * ＋ 経済バランス刷新（オフィス固定費・設計成約ボーナス・救済補助金・固定資産税）
 */
(function (global) {
  const OFFICE_MONTHLY_COSTS = [0.0, 6.0, 18.0, 42.0, 85.0];
  const BAILOUT_AMOUNTS = [45.0, 90.0, 180.0, 360.0, 600.0];
  const DELIVERY_BONUS_CAPS = [12.0, 22.0, 36.0, 55.0, 80.0];

  const YEAR_END_PROFILES = {
    easy: {
      id: 'easy',
      taxRate: 0.05,
      newBuildTaxMult: 0.5,
      vacantSurchargeMult: 1.3,
      designMinSat: 100,
      designMinGoodCombos: 1,
      funnyMinCount: 1,
      funnyMinSat: 70,
      funnyMaxNg: 1,
      profitMinAnnualRoi: 75,
      prizes: {
        design: [20, 38, 70, 120, 190],
        funny:  [15, 28, 52, 90, 140],
        profit: [8, 16, 30, 52, 85]
      }
    },
    normal: {
      id: 'normal',
      taxRate: 0.08,
      newBuildTaxMult: 0.75,
      vacantSurchargeMult: 1.7,
      designMinSat: 115,
      designMinGoodCombos: 2,
      funnyMinCount: 1,
      funnyMinSat: 85,
      funnyMaxNg: 0,
      profitMinAnnualRoi: 95,
      prizes: {
        design: [22, 42, 70, 105, 145],
        funny:  [12, 24, 40, 60, 85],
        profit: [6, 14, 24, 35, 50]
      }
    },
    hard: {
      id: 'hard',
      taxRate: 0.10,
      newBuildTaxMult: 1.0,
      vacantSurchargeMult: 2.0,
      designMinSat: 125,
      designMinGoodCombos: 3,
      funnyMinCount: 2,
      funnyMinSat: 95,
      funnyMaxNg: 0,
      profitMinAnnualRoi: 115,
      prizes: {
        design: [20, 35, 52, 68, 95],
        funny:  [12, 22, 34, 45, 65],
        profit: [8, 18, 28, 37, 55]
      }
    }
  };

  function getYearEndProfile(gs) {
    const state = gs || gsRef();
    const diff = (state && typeof state.difficulty === 'string') ? state.difficulty : 'normal';
    return YEAR_END_PROFILES[diff] || YEAR_END_PROFILES.normal;
  }

  const MARKET_DEFS = {
    spring_rush: {
      id: 'spring_rush',
      icon: '🌸',
      badge: '季節好機',
      title: '春の引越しシーズン',
      shortText: '再入居率 +25% / 新築成約ボーナス +4%',
      detailText: '3〜4月の新生活シーズン！空室の再入居抽選が大きく上がり、満足度100%以上で完成させた物件の成約ボーナスも +4% 加算されます。',
      tone: 'emerald',
      fillBonus: 25,
      bonusRateAdd: 0.04,
      minSatForBonus: 100,
      buildCostMult: 1.0,
      lowSatEvictMult: 1.0
    },
    year_end_tax: {
      id: 'year_end_tax',
      icon: '📋',
      badge: '12月決算',
      title: '年末決算・アワード＆固定資産税',
      shortText: '月末に固定資産税課税＆年間間取りアワード開催！',
      detailText: '12月末に保有物件への固定資産税（評価額の8%：受賞物件は半額、築0〜2ヶ月は25%引、長期空室は1.7倍）が課税され、1年以内の新築未受賞物件を対象とした年間表彰アワードが開催されます。',
      tone: 'amber',
      fillBonus: 0,
      bonusRateAdd: 0,
      buildCostMult: 1.0,
      lowSatEvictMult: 1.0
    },
    material_sale: {
      id: 'material_sale',
      icon: '🪵',
      badge: '建築割安',
      title: '建材アウトレット市',
      shortText: '今月だけピース建築費 -15%！',
      detailText: '建材問屋の在庫一掃セール！今月中のピース配置コストが 15% 割引されます。大型物件やリフォーム案件の狙い目です。',
      tone: 'sky',
      fillBonus: 0,
      bonusRateAdd: 0,
      buildCostMult: 0.85,
      lowSatEvictMult: 1.0
    },
    material_surge: {
      id: 'material_surge',
      icon: '🧱',
      badge: '相場警戒',
      title: '資材価格高騰',
      shortText: '今月はピース建築費 +15%（慎重に検討）',
      detailText: '輸送・建材費の上昇により今月のピース配置コストが +15% 上昇中。無理に建てず、資金温存・売却・開発に回すのも戦略です。',
      tone: 'rose',
      fillBonus: 0,
      bonusRateAdd: 0,
      buildCostMult: 1.15,
      lowSatEvictMult: 1.0
    },
    quality_boom: {
      id: 'quality_boom',
      icon: '✨',
      badge: '品質注目',
      title: 'こだわりの住まいブーム',
      shortText: '満足度115%以上の新築に成約ボーナス +5%',
      detailText: '上質な間取りへの関心が高まっています！基本要望を満たし満足度 115% 以上で引き渡すと成約ボーナスが +5% 上乗せされます。',
      tone: 'emerald',
      fillBonus: 5,
      bonusRateAdd: 0.05,
      minSatForBonus: 115,
      buildCostMult: 1.0,
      lowSatEvictMult: 1.0
    },
    market_chill: {
      id: 'market_chill',
      icon: '🌧️',
      badge: '市況警戒',
      title: '賃貸市況の冷え込み',
      shortText: '満足度100%未満の物件のみ退去率 ×1.6',
      detailText: '借り手側の目が厳しくなっています。満足度 100% 未満の物件は退去リスクが 1.6 倍になりますが、高品質物件には影響ありません。',
      tone: 'rose',
      fillBonus: -5,
      bonusRateAdd: 0,
      buildCostMult: 1.0,
      lowSatEvictMult: 1.6
    },
    area_redev: {
      id: 'area_redev',
      icon: '🏙️',
      badge: '立地人気',
      title: '沿線・エリア人気上昇中',
      shortText: '良好立地（公園・海・桜・駅前）の家賃 +15%',
      detailText: '再開発の注目により、今月中は公園前・オーシャン・桜並木・駅前立地の保有物件家賃が +15% 上昇しています。',
      tone: 'sky',
      fillBonus: 8,
      bonusRateAdd: 0,
      locRentBonusIds: ['station_front', 'park_south', 'ocean_view', 'sakura_alley'],
      locRentMult: 1.15,
      buildCostMult: 1.0,
      lowSatEvictMult: 1.0
    }
  };

  const RANDOM_MARKET_IDS = ['material_sale', 'material_surge', 'quality_boom', 'market_chill', 'area_redev'];

  let deps = {};

  function init(cfg) {
    deps = cfg || {};
  }

  function gsRef() {
    return (deps.getGameState ? deps.getGameState() : null) || global.GameState || null;
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\x22/g, '&quot;')
      .replace(/\x27/g, '&#39;');
  }

  function getOfficeLevel(gs) {
    const lv = (gs && gs.company && typeof gs.company.officeLevel === 'number') ? gs.company.officeLevel : 0;
    return Math.max(0, Math.min(OFFICE_MONTHLY_COSTS.length - 1, lv));
  }

  function ensureEventsState(gs) {
    const state = gs || gsRef();
    if (!state) return null;
    if (!state.events || typeof state.events !== 'object') {
      state.events = {};
    }
    const ev = state.events;
    if (ev.activeMarket === undefined) ev.activeMarket = null;
    if (typeof ev.lastEventMonth !== 'number') ev.lastEventMonth = 0;
    if (!Array.isArray(ev.bailoutUsedRanks)) ev.bailoutUsedRanks = [];
    if (!Array.isArray(ev.awardHistory)) ev.awardHistory = [];
    if (typeof ev.nextBuildDiscount !== 'number') ev.nextBuildDiscount = 0;
    if (typeof ev.nextMissionBoost !== 'boolean') ev.nextMissionBoost = false;
    if (ev.pendingChoiceEvent === undefined) ev.pendingChoiceEvent = null;
    if (ev.pendingBailout === undefined) ev.pendingBailout = null;
    if (ev.pendingAward === undefined) ev.pendingAward = null;
    if (ev.pendingTrueEnding === undefined) ev.pendingTrueEnding = false;
    return ev;
  }

  function getActiveMarketDef(gs) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    if (!ev || !ev.activeMarket) return null;
    const def = MARKET_DEFS[ev.activeMarket.id] || null;
    if (!def) return null;
    if (ev.activeMarket.untilMonth && (state.month || 1) > ev.activeMarket.untilMonth) {
      return null;
    }
    return def;
  }

  function rollMarketForMonth(gs) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    if (!ev) return null;
    const curM = state.month || 1;
    const mInY = ((curM - 1) % 12) + 1;

    if (mInY === 3 || mInY === 4) {
      ev.activeMarket = { id: 'spring_rush', untilMonth: mInY === 3 ? curM + 1 : curM };
      return MARKET_DEFS.spring_rush;
    }
    if (mInY === 12) {
      ev.activeMarket = { id: 'year_end_tax', untilMonth: curM };
      return MARKET_DEFS.year_end_tax;
    }

    const cur = ev.activeMarket;
    const curDef = cur ? MARKET_DEFS[cur.id] : null;
    if (cur && curDef && curDef.id !== 'spring_rush' && curDef.id !== 'year_end_tax' && curM <= (cur.untilMonth || 0)) {
      return curDef;
    }

    if (curM >= 2 && Math.random() < 0.45) {
      const diffProf = (global.DXDifficulty && typeof global.DXDifficulty.getProfile === 'function')
        ? global.DXDifficulty.getProfile(state)
        : null;
      const allowNeg = diffProf ? diffProf.allowNegativeMarkets !== false : true;
      const negBoost = diffProf ? (Number(diffProf.negativeMarketBoost) || 0) : 0;
      const NEG_IDS = ['material_surge', 'market_chill'];
      let pool = RANDOM_MARKET_IDS.filter(id => !(cur && cur.id === id));
      if (!allowNeg) {
        pool = pool.filter(id => !NEG_IDS.includes(id));
      }
      let picked = null;
      if (allowNeg && negBoost > 0 && Math.random() < Math.min(0.75, 0.38 + negBoost)) {
        const negPool = pool.filter(id => NEG_IDS.includes(id));
        if (negPool.length > 0) picked = negPool[Math.floor(Math.random() * negPool.length)];
      }
      if (!picked) {
        picked = pool[Math.floor(Math.random() * pool.length)];
      }
      const dur = (picked === 'material_sale' || picked === 'material_surge') ? 1 : (Math.random() < 0.5 ? 2 : 1);
      const safeUntil = (dur === 2 && ((curM % 12) === 11)) ? curM : (curM + dur - 1);
      ev.activeMarket = { id: picked, untilMonth: safeUntil };
      return MARKET_DEFS[picked];
    }

    ev.activeMarket = null;
    return null;
  }

  function getOfficeMonthlyCost(gs) {
    const state = gs || gsRef();
    const lv = getOfficeLevel(state);
    const base = OFFICE_MONTHLY_COSTS[lv] || 0;
    const mult = (global.DXDifficulty && typeof global.DXDifficulty.getMonthlyCostMult === 'function')
      ? global.DXDifficulty.getMonthlyCostMult(state)
      : 1.0;
    return Math.round(base * mult * 10) / 10;
  }

  function getBuildCostMultiplier(gs) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    const mDef = getActiveMarketDef(state);
    const mMult = (mDef && typeof mDef.buildCostMult === 'number') ? mDef.buildCostMult : 1.0;
    const disc = (ev && ev.nextBuildDiscount > 0) ? Math.min(0.4, ev.nextBuildDiscount) : 0;
    return Math.round((mMult * (1 - disc)) * 1000) / 1000;
  }

  function consumeNextBuildDiscount(gs) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    if (!ev) return;
    ev.nextBuildDiscount = 0;
    ev.nextMissionBoost = false;
  }

  function applyMissionPoolBoost(pool, gs) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    if (!ev || !ev.nextMissionBoost || !Array.isArray(pool)) return pool;
    pool.forEach(st => {
      if (st) {
        st.rentBoostMult = 1.18;
        st.isBoostedByPromo = true;
      }
    });
    return pool;
  }

  function getFillChanceBonus(gs) {
    const mDef = getActiveMarketDef(gs);
    return mDef ? (mDef.fillBonus || 0) : 0;
  }

  function getEffectivePropRent(prop, gs) {
    if (!prop) return 0;
    const state = gs || gsRef();
    let rent = Number(prop.rent) || 0;
    if (rent <= 0) return 0;
    const curM = (state && state.month) || 1;
    if ((prop.buzzUntilMonth || 0) >= curM) {
      rent *= (prop.buzzMult || 1.25);
    }
    const mDef = getActiveMarketDef(state);
    if (mDef && mDef.locRentBonusIds && prop.location && prop.location.id && mDef.locRentBonusIds.includes(prop.location.id)) {
      rent *= (mDef.locRentMult || 1.15);
    }
    return Math.round(rent * 10) / 10;
  }

  function getEvictMultiplier(prop, satisfaction, gs) {
    const mDef = getActiveMarketDef(gs);
    if (!mDef || !mDef.lowSatEvictMult || mDef.lowSatEvictMult === 1.0) return 1.0;
    return (Number(satisfaction) < 100) ? mDef.lowSatEvictMult : 1.0;
  }

  function calcDeliveryBonus(prop, stage, gs) {
    const state = gs || gsRef();
    if (!prop || (stage && stage.isTutorial)) return 0;
    const isPractice = deps.isPracticeMode ? deps.isPracticeMode() : false;
    if (isPractice) return 0;

    const reqSat = prop.satisfiedCount !== undefined ? prop.satisfiedCount : 0;
    const reqTot = prop.totalRequests !== undefined ? prop.totalRequests : 1;
    if (reqSat < reqTot) return 0;
    if ((prop.badCombos || 0) > 0) return 0;

    const stats = deps.calcPropertyStats ? deps.calcPropertyStats(prop) : null;
    const sat = stats ? (stats.satisfaction || 0) : 100;
    if (sat < 100) return 0;

    let rate = 0.08;
    if (sat >= 130) rate += 0.04;
    else if (sat >= 115) rate += 0.02;

    const mDef = getActiveMarketDef(state);
    if (mDef && mDef.bonusRateAdd > 0) {
      const minSat = mDef.minSatForBonus || 100;
      if (sat >= minSat) rate += mDef.bonusRateAdd;
    }

    const base = Math.max(15, Number(prop.totalCost) || Number(prop.piecePaidCost) || 0);
    const lv = getOfficeLevel(state);
    const cap = DELIVERY_BONUS_CAPS[lv] || 12.0;
    return Math.min(cap, Math.round((base * rate) * 10) / 10);
  }

  function calcPropertyAnnualTax(prop, gs, statsOverride) {
    const state = gs || gsRef();
    const prof = getYearEndProfile(state);
    if (!prop || prop.isSold) {
      return {
        tax: 0,
        taxRatePct: Math.round(prof.taxRate * 100),
        newBuildTaxMult: prof.newBuildTaxMult,
        vacantSurchargeMult: prof.vacantSurchargeMult,
        isNewDiscount: false,
        isVacantSurcharge: false,
        isAwardDiscount: false,
        age: 0
      };
    }
    let val = 0;
    let age = Math.max(0, ((state && state.month) || 1) - (prop.createdMonth || 1));
    let isVacant = (prop.vacantMonths || 0) > 0 || (prop.vacancyTurns || 0) > 0;

    if (statsOverride) {
      val = parseFloat(statsOverride.standardResaleValue) || 0;
      if (typeof statsOverride.buildingAge === 'number') age = statsOverride.buildingAge;
      if (typeof statsOverride.isVacant === 'boolean') isVacant = statsOverride.isVacant;
    } else if (deps.calcPropertyStats) {
      const st = deps.calcPropertyStats(prop);
      val = parseFloat(st.standardResaleValue) || 0;
      age = st.buildingAge || 0;
      isVacant = !!st.isVacant;
    }
    if (val <= 0) {
      const bCost = Number(prop.baseCost) || ((Number(prop.baseRent) || Number(prop.rent) || 4) * 12);
      val = bCost * Math.max(0.3, 1.0 - age * 0.02);
    }

    let raw = val * prof.taxRate;
    const isNewDiscount = prof.newBuildTaxMult < 1.0 && age <= 2;
    const isVacantSurcharge = age >= 12 && isVacant && prof.vacantSurchargeMult > 1.0;
    const isAwardDiscount = (prop.awardCount || 0) > 0;

    if (isNewDiscount) raw *= prof.newBuildTaxMult;
    if (isVacantSurcharge) raw *= prof.vacantSurchargeMult;
    if (isAwardDiscount) raw *= 0.5;

    return {
      tax: Math.max(0.5, Math.round(raw * 10) / 10),
      taxRatePct: Math.round(prof.taxRate * 100),
      newBuildTaxMult: prof.newBuildTaxMult,
      vacantSurchargeMult: prof.vacantSurchargeMult,
      isNewDiscount,
      isVacantSurcharge,
      isAwardDiscount,
      age
    };
  }

  function calcYearEndPropertyTax(gs) {
    const state = gs || gsRef();
    const list = (state && Array.isArray(state.properties)) ? state.properties : [];
    let totalTax = 0;
    let propCount = 0;
    let newDiscountCount = 0;
    let vacantSurchargeCount = 0;
    let awardDiscountCount = 0;

    for (const p of list) {
      if (!p || p.isSold) continue;
      const t = calcPropertyAnnualTax(p, state);
      totalTax = Math.round((totalTax + t.tax) * 10) / 10;
      propCount++;
      if (t.isNewDiscount) newDiscountCount++;
      if (t.isVacantSurcharge) vacantSurchargeCount++;
      if (t.isAwardDiscount) awardDiscountCount++;
    }

    return { totalTax, propCount, newDiscountCount, vacantSurchargeCount, awardDiscountCount };
  }

  function tryTriggerBailout(gs, isPractice) {
    const state = gs || gsRef();
    if (!state || isPractice) return null;
    if ((state.funds || 0) >= 0) return null;
    const ev = ensureEventsState(state);
    const lv = getOfficeLevel(state);
    if (ev.bailoutUsedRanks.includes(lv)) return null;

    const deficitBefore = Math.round(state.funds * 10) / 10;
    const bMult = (global.DXDifficulty && typeof global.DXDifficulty.getBailoutMult === 'function')
      ? global.DXDifficulty.getBailoutMult(state)
      : 1.0;
    const amount = Math.round((BAILOUT_AMOUNTS[lv] || 45.0) * bMult * 10) / 10;
    state.funds = Math.round((state.funds + amount) * 10) / 10;
    ev.bailoutUsedRanks.push(lv);

    const cfg = deps.getUpgradeConfig ? deps.getUpgradeConfig() : null;
    const rankName = (cfg && cfg.office && cfg.office[lv]) ? cfg.office[lv].name : `Rank ${lv + 1}`;
    const payload = {
      rankLv: lv,
      rankName,
      amount,
      deficitBefore,
      fundsAfter: state.funds
    };
    ev.pendingBailout = payload;
    return payload;
  }

  function isFunnyComboName(name, fMap) {
    return !!(name && ((fMap && fMap[name]) || name === 'ロングコリドー'));
  }

  function isFunnyProperty(p) {
    if (!p || !Array.isArray(p.combosList)) return false;
    const fMap = (typeof FUNNY_LAYOUT_PROPS !== 'undefined') ? FUNNY_LAYOUT_PROPS : (global.FUNNY_LAYOUT_PROPS || {});
    return p.combosList.some(c => {
      const n = (typeof c === 'string') ? c : (c && c.name);
      return isFunnyComboName(n, fMap);
    });
  }

  function buildRivalAwardEntry(category, categoryLabel, criteriaText, yearNum, lv) {
    const rivalRes = (global.DXRivals && typeof global.DXRivals.pickAwardRivalWinner === 'function')
      ? global.DXRivals.pickAwardRivalWinner(category, { yearNum, officeLevel: lv })
      : null;
    if (rivalRes) {
      return {
        category,
        categoryLabel,
        isRival: true,
        prize: 0,
        rivalName: rivalRes.rivalName,
        rivalIcon: rivalRes.rivalIcon,
        specialtyLabel: rivalRes.specialtyLabel,
        color: rivalRes.color,
        bg: rivalRes.bg,
        border: rivalRes.border,
        workTitle: rivalRes.workTitle,
        motto: rivalRes.motto,
        criteriaText
      };
    }
    return {
      category,
      categoryLabel,
      isRival: true,
      prize: 0,
      rivalName: '他社不動産会社',
      rivalIcon: '🏢',
      specialtyLabel: 'ライバル企業',
      color: '#94a3b8',
      bg: 'rgba(148, 163, 184, 0.14)',
      border: 'rgba(148, 163, 184, 0.35)',
      workTitle: '基準クリア建築プラン',
      motto: '「来年こそ負けない間取りで勝負しましょう！」',
      criteriaText
    };
  }

  function applyAwardWinBuff(prop, badgeLabel) {
    const isFirstWin = !(prop.awardCount > 0);
    prop.awardCount = (prop.awardCount || 0) + 1;
    if (!prop.awardBadge) prop.awardBadge = badgeLabel;
    if (isFirstWin) {
      prop.rent = Math.round((prop.rent || 0) * 1.10 * 10) / 10;
    }
    return isFirstWin;
  }

  function evaluateYearEndAwards(gs, finishedMonth) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    const prof = getYearEndProfile(state);
    const props = (state && Array.isArray(state.properties)) ? state.properties.filter(p => p && !p.isSold) : [];

    const lv = getOfficeLevel(state);
    const yearNum = Math.max(1, Math.round(finishedMonth / 12));
    const fMap = (typeof FUNNY_LAYOUT_PROPS !== 'undefined') ? FUNNY_LAYOUT_PROPS : (global.FUNNY_LAYOUT_PROPS || {});

    // 対象限定: 12ヶ月以内（今年の新築）かつ未受賞の保有物件のみ
    const eligible = props.filter(p => {
      const age = Math.max(0, finishedMonth - (p.createdMonth || 1));
      return age < 12 && !(p.awardCount > 0);
    });

    const scored = eligible.map(p => {
      const st = deps.calcPropertyStats ? deps.calcPropertyStats(p) : { satisfaction: 100, isVacant: false, netMonthlyProfit: 0 };
      const goodC = p.goodCombos || 0;
      const badC = p.badCombos || 0;
      const designScore = (st.satisfaction || 100) + goodC * 6 - badC * 30;
      const fNames = Array.isArray(p.combosList)
        ? p.combosList.map(c => (typeof c === 'string' ? c : (c && c.name))).filter(n => isFunnyComboName(n, fMap))
        : [];
      const investCost = Math.max(20, Number(p.totalCost) || Number(p.baseCost) || 40);
      const monthlyProfit = (typeof st.netMonthlyProfit === 'number')
        ? st.netMonthlyProfit
        : ((Number(p.rent) || 0) - (Number(st.maintCost) || 0));
      const annualRoiPct = st.isVacant ? 0 : Math.round(((monthlyProfit * 12) / investCost) * 100);
      return { prop: p, stats: st, goodC, badC, designScore, fNames, investCost, monthlyProfit, annualRoiPct };
    });

    const awards = [];
    let totalPrize = 0;
    let playerWins = 0;
    let rivalWins = 0;

    // 1. 年間最優秀設計賞（今年新築＆未受賞＆入居中＆NGなし＆満足度・良コンボ基準達成）
    const designCriteria = `今年新築(未受賞)・入居中・NGなし・満足度${prof.designMinSat}%+・良コンボ${prof.designMinGoodCombos}個+`;
    const designCands = scored.filter(x =>
      !x.stats.isVacant &&
      x.badC === 0 &&
      (x.stats.satisfaction || 0) >= prof.designMinSat &&
      x.goodC >= prof.designMinGoodCombos
    );
    designCands.sort((a, b) => (b.designScore - a.designScore) || ((b.prop.createdMonth || 0) - (a.prop.createdMonth || 0)));
    const designWin = designCands[0] || null;
    if (designWin) {
      const prize = (prof.prizes.design && prof.prizes.design[lv]) || 22;
      totalPrize += prize;
      playerWins++;
      const isFirstWin = applyAwardWinBuff(designWin.prop, `🏆${yearNum}年目設計賞`);
      awards.push({
        category: 'design',
        categoryLabel: '👑 年間最優秀設計賞',
        isRival: false,
        prize,
        firstTimeBuff: isFirstWin,
        propNo: designWin.prop.propertyNo || 1,
        propId: designWin.prop.id,
        clientType: designWin.prop.clientTypeBadge || designWin.prop.clientType || '',
        subInfo: `満足度 ${designWin.stats.satisfaction}%・良コンボ ${designWin.goodC}個`,
        propertyGrid: designWin.prop.propertyGrid || null,
        location: designWin.prop.location || null,
        combosList: designWin.prop.combosList || [],
        isClear: designWin.prop.isClear
      });
    } else {
      rivalWins++;
      awards.push(buildRivalAwardEntry('design', '👑 年間最優秀設計賞', designCriteria, yearNum, lv));
    }

    // 2. ベスト珍間取り賞（今年新築＆未受賞＆入居中＆珍コンボ数・満足度・NG上限基準達成）
    const funnyNgText = prof.funnyMaxNg === 0 ? 'NGなし・' : '';
    const funnyCriteria = `今年新築(未受賞)・入居中・${funnyNgText}満足度${prof.funnyMinSat}%+・珍コンボ${prof.funnyMinCount}種+`;
    const funnyCands = scored.filter(x =>
      !x.stats.isVacant &&
      x.fNames.length >= prof.funnyMinCount &&
      x.badC <= prof.funnyMaxNg &&
      (x.stats.satisfaction || 0) >= prof.funnyMinSat
    );
    funnyCands.sort((a, b) => (b.fNames.length - a.fNames.length) || (b.stats.satisfaction - a.stats.satisfaction));
    const funnyWin = funnyCands[0] || null;
    if (funnyWin) {
      const prize = (prof.prizes.funny && prof.prizes.funny[lv]) || 12;
      totalPrize += prize;
      playerWins++;
      const isFirstWin = applyAwardWinBuff(funnyWin.prop, `✨${yearNum}年目珍間取り賞`);
      awards.push({
        category: 'funny',
        categoryLabel: '✨ ベスト珍間取り賞',
        isRival: false,
        prize,
        firstTimeBuff: isFirstWin,
        propNo: funnyWin.prop.propertyNo || 1,
        propId: funnyWin.prop.id,
        clientType: funnyWin.prop.clientTypeBadge || '',
        subInfo: `注目コンボ: ${funnyWin.fNames.slice(0, 2).join('・')} (満足度 ${funnyWin.stats.satisfaction}%)`,
        propertyGrid: funnyWin.prop.propertyGrid || null,
        location: funnyWin.prop.location || null,
        combosList: funnyWin.prop.combosList || [],
        isClear: funnyWin.prop.isClear
      });
    } else {
      rivalWins++;
      awards.push(buildRivalAwardEntry('funny', '✨ ベスト珍間取り賞', funnyCriteria, yearNum, lv));
    }

    // 3. 年間トップ収益賞（今年新築＆未受賞＆入居中＆NGなし＆年換算ROI基準達成）
    const profitCriteria = `今年新築(未受賞)・入居中・NGなし・年換算ROI ${prof.profitMinAnnualRoi}%+`;
    const profitCands = scored.filter(x =>
      !x.stats.isVacant &&
      x.badC === 0 &&
      x.monthlyProfit > 0 &&
      x.annualRoiPct >= prof.profitMinAnnualRoi
    );
    profitCands.sort((a, b) => (b.annualRoiPct - a.annualRoiPct) || (b.monthlyProfit - a.monthlyProfit));
    const profitWin = profitCands[0] || null;
    if (profitWin) {
      const prize = (prof.prizes.profit && prof.prizes.profit[lv]) || 6;
      totalPrize += prize;
      playerWins++;
      const isFirstWin = applyAwardWinBuff(profitWin.prop, `💰${yearNum}年目収益賞`);
      awards.push({
        category: 'profit',
        categoryLabel: '💰 年間トップ収益賞',
        isRival: false,
        prize,
        firstTimeBuff: isFirstWin,
        propNo: profitWin.prop.propertyNo || 1,
        propId: profitWin.prop.id,
        clientType: profitWin.prop.clientTypeBadge || '',
        subInfo: `年換算ROI ${profitWin.annualRoiPct}% (月純利益 +${profitWin.monthlyProfit.toFixed(1)}万 / 投資 ${profitWin.investCost.toFixed(1)}万)`,
        propertyGrid: profitWin.prop.propertyGrid || null,
        location: profitWin.prop.location || null,
        combosList: profitWin.prop.combosList || [],
        isClear: profitWin.prop.isClear
      });
    } else {
      rivalWins++;
      awards.push(buildRivalAwardEntry('profit', '💰 年間トップ収益賞', profitCriteria, yearNum, lv));
    }

    if (totalPrize > 0) {
      state.funds = Math.round(((state.funds || 0) + totalPrize) * 10) / 10;
    }
    const result = { yearNum, awards, totalPrize, playerWins, rivalWins };
    ev.pendingAward = result;
    ev.awardHistory.push({
      yearNum,
      totalPrize,
      playerWins,
      categories: awards.filter(a => !a.isRival).map(a => a.category)
    });
    if (global.DXTrophy && typeof global.DXTrophy.checkAndUnlock === 'function') {
      const tRes = global.DXTrophy.checkAndUnlock(state, { suppressEndingModal: true });
      if (tRes && tRes.triggeredTrueEnding) {
        ev.pendingTrueEnding = true;
      }
    }
    return result;
  }

  function buildChoiceEventCandidate(gs, forceAny) {
    const state = gs || gsRef();
    const lv = getOfficeLevel(state);
    const curM = state.month || 1;
    const props = (state && Array.isArray(state.properties)) ? state.properties.filter(p => p && !p.isSold) : [];
    const pool = [];

    // 1. 保有物件TV/SNSバズ取材（満足度115%以上または珍コンボあり）
    const buzzCands = props.filter(p => {
      if ((p.buzzUntilMonth || 0) >= curM) return false;
      const st = deps.calcPropertyStats ? deps.calcPropertyStats(p) : { satisfaction: 100 };
      return (st.satisfaction || 0) >= 115 || isFunnyProperty(p);
    });
    if (buzzCands.length > 0) {
      const target = buzzCands[Math.floor(Math.random() * buzzCands.length)];
      const isFunny = isFunnyProperty(target);
      const bonus = [5, 10, 20, 35, 50][lv] || 5;
      const pNo = target.propertyNo || 1;
      pool.push({
        id: 'tv_buzz',
        icon: isFunny ? '📱' : '📺',
        badge: isFunny ? 'SNSバズ' : 'メディア取材',
        title: isFunny ? `物件No.${pNo}の珍間取りがSNSで話題！` : `物件No.${pNo}が住宅特集TVに出演！`,
        body: isFunny
          ? `個性的な間取り設計がネットで話題になり、内見希望が急増！今月から3ヶ月間の家賃が +25% となり、出演謝礼 +${bonus}万 を獲得します。`
          : `高い完成度が評価され番組取材が入りました！3ヶ月間の家賃が +25% となり、協力謝礼 +${bonus}万 を受け取れます。`,
        choices: [
          { label: `🎉 取材を快諾する (+${bonus}万 / 家賃+25% 3ヶ月)`, style: 'emerald', action: 'apply_buzz', propId: target.id, bonus, labelTag: isFunny ? '📱バズ+25%' : '📺取材+25%' }
        ]
      });
    }

    // 2. 台風・暴風点検（2択）
    if (props.length > 0 || forceAny) {
      const checkCost = [4, 10, 22, 42, 70][lv] || 4;
      const riskyCount = props.filter(p => {
        const age = Math.max(0, curM - (p.createdMonth || 1));
        return age >= 6 || (p.badCombos || 0) > 0 || (p.amenityPenalty || 0) > 0;
      }).length;
      pool.push({
        id: 'typhoon_prep',
        icon: '🌀',
        badge: '緊急点検',
        title: '大型台風が接近中！',
        body: `保有物件（${props.length}棟）への事前点検・養生を行いますか？築浅・無欠陥の物件だけなら被害を受けにくいですが、老朽・欠陥物件があると修繕費がかさむ恐れがあります。`,
        choices: [
          { label: `🛡️ 事前点検を実施する (-${checkCost}万)`, style: 'sky', action: 'typhoon_inspect', cost: checkCost },
          { label: `🤞 今回は様子を見る (0万 / 被害判定)`, style: 'slate', action: 'typhoon_skip', riskyCount, lv }
        ]
      });
    }

    // 3. 建材一括仕入れオファー（2択）
    const bulkCost = [10, 22, 45, 85, 150][lv] || 10;
    pool.push({
      id: 'bulk_purchase',
      icon: '🚚',
      badge: '特売オファー',
      title: '建材商社からの一括仕入れ枠',
      body: `「余剰資材の先行枠があります。今 ${bulkCost}万円 で確保すれば、次回建築時のピース費用を 20% OFF にできますよ！」`,
      choices: [
        { label: `📦 仕入れ枠を確保する (-${bulkCost}万 / 次回建築-20%)`, style: 'amber', action: 'bulk_buy', cost: bulkCost },
        { label: `今回は見送る (資金温存)`, style: 'slate', action: 'dismiss' }
      ]
    });

    // 4. 地域住宅情報誌タイアップ（2択）
    const adCost = [12, 25, 50, 95, 160][lv] || 12;
    pool.push({
      id: 'local_promo',
      icon: '📰',
      badge: 'PRタイアップ',
      title: '地元住宅誌の巻頭特集オファー',
      body: `今月号の地域特集に自社コラムを掲載しませんか？掲載すると受付中の新規案件が家賃 +18% 相当の良質オファーに入れ替わります。`,
      choices: [
        { label: `📣 特集枠を出稿する (-${adCost}万 / 案件家賃+18%)`, style: 'amber', action: 'promo_buy', cost: adCost },
        { label: `通常営業を続ける`, style: 'slate', action: 'dismiss' }
      ]
    });

    // 5. 行政優良住宅奨励金（健全経営ご褒美）
    const goodProps = props.filter(p => {
      if ((p.badCombos || 0) > 0) return false;
      const st = deps.calcPropertyStats ? deps.calcPropertyStats(p) : { satisfaction: 100 };
      return (st.satisfaction || 0) >= 100;
    });
    if (goodProps.length >= 2) {
      const grant = [8, 18, 35, 65, 110][lv] || 8;
      pool.push({
        id: 'eco_grant',
        icon: '🌱',
        badge: '行政補助金',
        title: '自治体「良質住まい推進」奨励金',
        body: `欠陥のない快適な住居を複数供給している実績が認められ、自治体から設計奨励金 +${grant}万円 の交付が決まりました！`,
        choices: [
          { label: `✨ 奨励金を受け取る (+${grant}万)`, style: 'emerald', action: 'eco_grant', bonus: grant }
        ]
      });
    }

    if (pool.length === 0) return null;
    if (forceAny) {
      const choicePool = pool.filter(e => e.choices.length >= 2);
      const list = choicePool.length > 0 ? choicePool : pool;
      return list[Math.floor(Math.random() * list.length)];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function onMonthProcessed(gs, finishedMonth, isPractice) {
    const state = gs || gsRef();
    const ev = ensureEventsState(state);
    if (!state || !ev) return { hasAward: false, hasChoiceEvent: false, activeMarket: null };

    const isYearEnd = !isPractice && finishedMonth > 0 && (finishedMonth % 12 === 0);
    let awardRes = null;
    if (isYearEnd) {
      awardRes = evaluateYearEndAwards(state, finishedMonth);
    }

    const activeMarket = rollMarketForMonth(state);

    let hasChoiceEvent = false;
    const curM = state.month || 1;
    const evChance = (global.DXDifficulty && typeof global.DXDifficulty.getProfile === 'function')
      ? (Number(global.DXDifficulty.getProfile(state).choiceEventChance) || 0.42)
      : 0.42;
    if (!isYearEnd && !ev.pendingBailout && !isPractice && curM >= 3 && (curM - ev.lastEventMonth) >= 2) {
      if (Math.random() < evChance) {
        const cand = buildChoiceEventCandidate(state, false);
        if (cand) {
          ev.pendingChoiceEvent = cand;
          ev.lastEventMonth = curM;
          hasChoiceEvent = true;
        }
      }
    }

    return {
      hasAward: !!awardRes,
      hasChoiceEvent,
      activeMarket
    };
  }

  function applyChoiceOutcome(choice) {
    const state = gsRef();
    const ev = ensureEventsState(state);
    if (!state || !ev || !choice) return;

    const floatFn = deps.showFloatingText || (() => {});
    if (choice.action === 'apply_buzz') {
      const p = (state.properties || []).find(x => x.id === choice.propId);
      if (p) {
        p.buzzUntilMonth = (state.month || 1) + 2;
        p.buzzMult = 1.25;
        p.buzzLabel = choice.labelTag || '📺取材+25%';
      }
      state.funds = Math.round(((state.funds || 0) + (choice.bonus || 0)) * 10) / 10;
      floatFn(`📺 取材バズ発生！ +${choice.bonus}万`, '#10b981');
    } else if (choice.action === 'typhoon_inspect') {
      state.funds = Math.round(((state.funds || 0) - (choice.cost || 0)) * 10) / 10;
      floatFn(`🛡️ 事前点検完了 (-${choice.cost}万) 被害ゼロ！`, '#38bdf8');
    } else if (choice.action === 'typhoon_skip') {
      const risky = choice.riskyCount || 0;
      const lv = choice.lv || 0;
      if (risky > 0 && Math.random() < Math.min(0.85, 0.35 + risky * 0.15)) {
        const tMult = (global.DXDifficulty && typeof global.DXDifficulty.getProfile === 'function')
          ? (Number(global.DXDifficulty.getProfile(state).typhoonDmgMult) || 1.0)
          : 1.0;
        const dmg = Math.round(([6, 15, 32, 60, 100][lv] || 6) * Math.min(2, 0.7 + risky * 0.3) * tMult);
        state.funds = Math.round(((state.funds || 0) - dmg) * 10) / 10;
        floatFn(`🌀 台風被害！修繕費 -${dmg}万`, '#f43f5e');
      } else {
        floatFn('☀️ 台風は逸れて被害ゼロでした！', '#10b981');
      }
    } else if (choice.action === 'bulk_buy') {
      state.funds = Math.round(((state.funds || 0) - (choice.cost || 0)) * 10) / 10;
      ev.nextBuildDiscount = Math.max(ev.nextBuildDiscount || 0, 0.20);
      floatFn(`📦 次回建築費 20% OFF 確保！ (-${choice.cost}万)`, '#fbbf24');
    } else if (choice.action === 'promo_buy') {
      state.funds = Math.round(((state.funds || 0) - (choice.cost || 0)) * 10) / 10;
      ev.nextMissionBoost = true;
      if (deps.generateMissionPool) {
        state.availableMissions = deps.generateMissionPool(state.level || 0);
      }
      floatFn(`📣 巻頭特集掲載！案件家賃+18% (-${choice.cost}万)`, '#fbbf24');
    } else if (choice.action === 'eco_grant') {
      state.funds = Math.round(((state.funds || 0) + (choice.bonus || 0)) * 10) / 10;
      floatFn(`🌱 奨励金受給 +${choice.bonus}万`, '#10b981');
    }

    if (deps.saveGame) deps.saveGame();
    if (deps.updateHomeUI) deps.updateHomeUI();
  }

  function ensureModalRoot(id) {
    let el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id;
    el.className = 'dx-ev-overlay';
    el.style.display = 'none';
    document.body.appendChild(el);
    return el;
  }

  function showBailoutModal(info, onDone) {
    const el = ensureModalRoot('dx-bailout-modal');
    el.innerHTML = `
      <div class="mission-card dx-ev-modal dx-ev-modal--gold">
        <div class="dx-ev-head">
          <span class="dx-ev-pill dx-ev-pill--amber">🏛️ 緊急経営支援（各ランク1回限り）</span>
        </div>
        <h3 class="dx-ev-title">商工会 事業継続応援金</h3>
        <p class="dx-ev-body">
          月末の支払いで資金が <strong>${escHtml(info.deficitBefore.toFixed(1))}万円</strong> へ落ち込みましたが、地元商工会の特別経営支援枠により応援金が緊急交付され、経営破綻を回避しました！
        </p>
        <div class="dx-ev-stat-box">
          <div class="dx-ev-stat-row">
            <span>対象ランク</span>
            <strong>Rank ${info.rankLv + 1}（${escHtml(info.rankName)}）</strong>
          </div>
          <div class="dx-ev-stat-row">
            <span>応援金交付額</span>
            <strong style="color:#34d399; font-size:15px;">+${info.amount.toFixed(1)} 万円</strong>
          </div>
          <div class="dx-ev-stat-row">
            <span>交付後の資金</span>
            <strong style="color:#7dd3fc;">${info.fundsAfter.toFixed(1)} 万円</strong>
          </div>
        </div>
        <p class="dx-ev-note">※ この応援金は現在のオフィスランクにつき1度のみ利用可能です。赤字物件の売却や固定費の見直しで立て直しましょう。</p>
        <button id="btn-dx-bailout-ok" type="button" class="btn btn-amber" style="width:100%; justify-content:center; padding:11px; font-weight:900;">
          ありがたく受け取る（事業を継続）
        </button>
      </div>
    `;
    el.style.display = 'flex';
    document.getElementById('btn-dx-bailout-ok').onclick = () => {
      if (deps.initAudio) deps.initAudio();
      if (deps.playSound) deps.playSound('coin');
      el.style.display = 'none';
      if (deps.saveGame) deps.saveGame();
      if (deps.updateHomeUI) deps.updateHomeUI();
      if (onDone) onDone();
    };
  }

  function renderMiniAwardCanvas(canvas, item) {
    if (!canvas || !item || !item.propertyGrid || !global.PixelRenderer || !global.PixelRenderer.drawPixelBoard) return;
    const gSize = item.propertyGrid.length;
    const size = 84;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cs = Math.max(4, Math.floor(size / Math.max(1, gSize)));
    const pad = Math.floor((size - cs * gSize) / 2);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(pad, pad);
    global.PixelRenderer.drawPixelBoard(ctx, item.propertyGrid, cs, {
      showFurniture: true,
      vacantMode: false,
      enable25DWalls: true,
      showBlueprintOverlay: false,
      showSolidRedOverlay: false,
      showRoomLabels: false,
      combos: item.combosList || [],
      stageObj: { location: item.location || null }
    });
    ctx.restore();
  }

  function showAwardModal(awardData, onDone) {
    const el = ensureModalRoot('dx-award-modal');
    const cardsHtml = awardData.awards.map((a, idx) => {
      if (a.isRival) {
        return `
          <div class="dx-award-card dx-award-card--rival" style="border-color:${escHtml(a.border || 'rgba(148,163,184,0.35)')};">
            <div class="dx-award-rival-emblem" style="background:${escHtml(a.bg || 'rgba(148,163,184,0.14)')}; border-color:${escHtml(a.border || 'rgba(148,163,184,0.35)')};">
              <span style="font-size:24px; line-height:1;">${escHtml(a.rivalIcon || '🏢')}</span>
              <span class="dx-award-rival-tag" style="color:${escHtml(a.color || '#cbd5e1')};">他社受賞</span>
            </div>
            <div class="dx-award-info">
              <div class="dx-award-cat" style="color:#94a3b8;">${escHtml(a.categoryLabel)}</div>
              <div class="dx-award-prop" style="color:${escHtml(a.color || '#e2e8f0')};">${escHtml(a.rivalName)}『${escHtml(a.workTitle)}』</div>
              <div class="dx-award-sub" style="color:#cbd5e1;">${escHtml(a.motto || '')}</div>
              <div class="dx-award-criteria">自社選出条件: ${escHtml(a.criteriaText || '')}</div>
            </div>
          </div>
        `;
      }
      return `
        <div class="dx-award-card">
          <canvas id="dx-award-cv-${idx}" class="dx-award-thumb" width="84" height="84"></canvas>
          <div class="dx-award-info">
            <div class="dx-award-cat">${escHtml(a.categoryLabel)}</div>
            <div class="dx-award-prop">自社 物件 No.${a.propNo}</div>
            <div class="dx-award-sub">${escHtml(a.subInfo)}</div>
            <div class="dx-award-prize">
              <span>賞金 <strong>+${a.prize}万</strong></span>
              ${a.firstTimeBuff ? '<span class="dx-award-buff">家賃永久+10%・税半額!</span>' : '<span class="dx-award-buff" style="opacity:0.85;">今年すでに受賞バフ獲得済</span>'}
            </div>
          </div>
        </div>
      `;
    }).join('');

    const playerWins = awardData.playerWins !== undefined ? awardData.playerWins : awardData.awards.filter(a => !a.isRival).length;
    const summaryText = playerWins > 0
      ? `自社は <strong>${playerWins}部門</strong> で受賞！賞金合計 <strong style="color:#fde047;">+${awardData.totalPrize}万円</strong> を獲得しました。`
      : `今年の自社物件は基準に届かず、<strong style="color:#fca5a5;">他社が全3部門を独占</strong>しました。次年度は受賞条件を意識した新築で巻き返しましょう！`;

    el.innerHTML = `
      <div class="mission-card dx-ev-modal dx-ev-modal--award">
        <div class="dx-ev-head">
          <span class="dx-ev-pill dx-ev-pill--gold">🏆 YEAR-END AWARD</span>
          <span style="font-size:10.5px; color:#cbd5e1; font-weight:700;">対象: 今年の新築(1年以内)・未受賞物件</span>
        </div>
        <h3 class="dx-ev-title">第${awardData.yearNum}回 マドリ・オブ・ザ・イヤー</h3>
        <p class="dx-ev-body" style="margin-bottom:10px;">
          ${summaryText}
        </p>
        <div class="dx-award-list">${cardsHtml}</div>
        <button id="btn-dx-award-ok" type="button" class="btn btn-amber" style="width:100%; justify-content:center; padding:11px; font-weight:900; margin-top:10px;">
          表彰式を終える
        </button>
      </div>
    `;
    el.style.display = 'flex';
    awardData.awards.forEach((a, idx) => {
      if (!a.isRival) {
        renderMiniAwardCanvas(document.getElementById(`dx-award-cv-${idx}`), a);
      }
    });
    if (deps.playSound) deps.playSound(playerWins > 0 ? 'combo' : 'tap');

    document.getElementById('btn-dx-award-ok').onclick = () => {
      if (deps.initAudio) deps.initAudio();
      if (deps.playSound) deps.playSound(playerWins > 0 ? 'coin' : 'tap');
      el.style.display = 'none';
      if (deps.saveGame) deps.saveGame();
      if (deps.updateHomeUI) deps.updateHomeUI();
      if (onDone) onDone();
    };
  }

  function showChoiceEventModal(evData, onDone) {
    const el = ensureModalRoot('dx-event-modal');
    const state = gsRef();
    const curFunds = (state && typeof state.funds === 'number') ? state.funds : 0;

    const btnsHtml = evData.choices.map((ch, idx) => {
      const needCost = ch.cost || 0;
      const canAfford = needCost <= 0 || curFunds >= needCost;
      const clsMap = {
        emerald: 'btn-primary',
        sky: 'btn-primary',
        amber: 'btn-amber',
        slate: 'btn-slate'
      };
      const btnCls = clsMap[ch.style] || 'btn-slate';
      return `
        <button type="button" class="btn ${btnCls} dx-ev-choice-btn" data-idx="${idx}" ${canAfford ? '' : 'disabled'} style="opacity:${canAfford ? '1' : '0.5'};">
          <span>${escHtml(ch.label)}</span>
          ${!canAfford ? '<span style="font-size:10px; color:#fda4af;">(資金不足)</span>' : ''}
        </button>
      `;
    }).join('');

    el.innerHTML = `
      <div class="mission-card dx-ev-modal">
        <div class="dx-ev-head">
          <span class="dx-ev-pill dx-ev-pill--sky">${escHtml(evData.icon)} ${escHtml(evData.badge)}</span>
          <span style="font-size:11px; color:#94a3b8;">現在資金: <strong style="color:#7dd3fc;">${curFunds.toFixed(1)}万</strong></span>
        </div>
        <h3 class="dx-ev-title">${escHtml(evData.title)}</h3>
        <p class="dx-ev-body">${escHtml(evData.body)}</p>
        <div class="dx-ev-choices">${btnsHtml}</div>
      </div>
    `;
    el.style.display = 'flex';
    if (deps.playSound) deps.playSound('tap');

    el.querySelectorAll('.dx-ev-choice-btn').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.dataset.idx, 10) || 0;
        const picked = evData.choices[idx];
        if (deps.initAudio) deps.initAudio();
        if (deps.playSound) deps.playSound('coin');
        applyChoiceOutcome(picked);
        el.style.display = 'none';
        if (onDone) onDone();
      };
    });
  }

  function drainPostMonthModals(opts) {
    const o = opts || {};
    const state = gsRef();
    const ev = ensureEventsState(state);
    const done = () => {
      if (typeof o.onAllDone === 'function') o.onAllDone();
      if (ev && ev.pendingTrueEnding) {
        ev.pendingTrueEnding = false;
        if (deps && typeof deps.saveGame === 'function') deps.saveGame();
        if (typeof global.openEndingModal === 'function') {
          setTimeout(() => global.openEndingModal(true), 250);
        }
      }
    };

    const runStep4Choice = () => {
      if (ev && ev.pendingChoiceEvent) {
        const ce = ev.pendingChoiceEvent;
        ev.pendingChoiceEvent = null;
        showChoiceEventModal(ce, done);
      } else {
        done();
      }
    };

    const runStep3Salary = () => {
      if (o.salaryNegMonth && typeof o.openSalaryNeg === 'function') {
        o.openSalaryNeg(o.salaryNegMonth, runStep4Choice);
      } else {
        runStep4Choice();
      }
    };

    const runStep2bTraining = () => {
      if (global.DXStaff && typeof global.DXStaff.hasPendingResults === 'function' && global.DXStaff.hasPendingResults(state)) {
        global.DXStaff.showPendingResultsModal(runStep3Salary);
      } else {
        runStep3Salary();
      }
    };

    const runStep2Award = () => {
      if (ev && ev.pendingAward) {
        const aw = ev.pendingAward;
        ev.pendingAward = null;
        showAwardModal(aw, runStep2bTraining);
      } else {
        runStep2bTraining();
      }
    };

    if (ev && ev.pendingBailout) {
      const bo = ev.pendingBailout;
      ev.pendingBailout = null;
      showBailoutModal(bo, runStep2Award);
    } else {
      runStep2Award();
    }
  }

  function openMarketDetailModal(gs) {
    const state = gs || gsRef();
    const prof = getYearEndProfile(state);
    const ev = ensureEventsState(state);
    const mDef = getActiveMarketDef(state);
    const taxInfo = calcYearEndPropertyTax(state);
    const offCost = getOfficeMonthlyCost(state);
    const lv = getOfficeLevel(state);
    const bailUsed = ev ? ev.bailoutUsedRanks.includes(lv) : false;
    const taxRatePct = Math.round(prof.taxRate * 100);
    const newBuildNote = prof.newBuildTaxMult < 1.0
      ? `築0〜2ヶ月は${Math.round((1 - prof.newBuildTaxMult) * 100)}%引・`
      : '新築割引なし・';
    const marketDetail = (mDef && mDef.id === 'year_end_tax')
      ? `12月末に保有物件への固定資産税（評価額の${taxRatePct}%：受賞物件は半額、${newBuildNote}築1年以上の長期空室は${prof.vacantSurchargeMult}倍）が課税され、1年以内の新築未受賞物件を対象とした年間表彰アワードも開催されます。`
      : (mDef ? mDef.detailText : '特別な市況変動はありません。物件の質の追求や開発投資を計画的に進めましょう。');

    const el = ensureModalRoot('dx-market-detail-modal');
    el.innerHTML = `
      <div class="mission-card dx-ev-modal">
        <div class="dx-ev-head">
          <span class="dx-ev-pill dx-ev-pill--sky">📊 市況・経営レポート</span>
        </div>
        <div class="dx-ev-stat-box" style="margin-top:4px;">
          <div style="font-size:12px; font-weight:800; color:#f8fafc; margin-bottom:4px;">
            ${mDef ? `${escHtml(mDef.icon)} ${escHtml(mDef.title)}` : '🌤️ 通常の安定した不動産市況'}
          </div>
          <div style="font-size:11px; color:#cbd5e1; line-height:1.5;">
            ${escHtml(marketDetail)}
          </div>
        </div>
        <div class="dx-ev-stat-box">
          <div class="dx-ev-stat-row">
            <span>🏢 事務所月額固定費 (Rank ${lv + 1})</span>
            <strong style="color:${offCost > 0 ? '#fb7185' : '#34d399'};">${offCost > 0 ? `-${offCost.toFixed(1)}万/月` : '0.0万 (自宅)'}</strong>
          </div>
          <div class="dx-ev-stat-row">
            <span>📋 年越し固定資産税見込 (${taxInfo.propCount}棟)</span>
            <strong style="color:${taxInfo.totalTax > 0 ? '#fbbf24' : '#94a3b8'};">-${taxInfo.totalTax.toFixed(1)}万/年</strong>
          </div>
          <div class="dx-ev-stat-row">
            <span>🏛️ 現ランク商工会応援金枠</span>
            <strong style="color:${bailUsed ? '#94a3b8' : '#34d399'};">${bailUsed ? '使用済み' : `未使用 (+${(Math.round((BAILOUT_AMOUNTS[lv] || 45) * ((global.DXDifficulty && global.DXDifficulty.getBailoutMult) ? global.DXDifficulty.getBailoutMult(state) : 1) * 10) / 10)}万)`}</strong>
          </div>
          ${(ev && ev.nextBuildDiscount > 0) ? `
            <div class="dx-ev-stat-row">
              <span>📦 確保済み仕入れ割引</span>
              <strong style="color:#7dd3fc;">次回建築 -${Math.round(ev.nextBuildDiscount * 100)}%</strong>
            </div>
          ` : ''}
          ${(ev && ev.nextMissionBoost) ? `
            <div class="dx-ev-stat-row">
              <span>📣 特集タイアップ効果</span>
              <strong style="color:#fde047;">受注案件家賃 +18%</strong>
            </div>
          ` : ''}
        </div>
        <p class="dx-ev-note">固定資産税は毎年12月末に評価額の${taxRatePct}%が課税されます（受賞物件は半額・${newBuildNote}築1年以上の空室は${prof.vacantSurchargeMult}倍）。</p>
        <button id="btn-dx-market-close" type="button" class="btn btn-slate" style="width:100%; justify-content:center; padding:10px; font-weight:bold;">
          閉じる
        </button>
      </div>
    `;
    el.style.display = 'flex';
    document.getElementById('btn-dx-market-close').onclick = () => {
      el.style.display = 'none';
    };
    el.onclick = (e) => {
      if (e.target === el) el.style.display = 'none';
    };
  }

  function renderHomeBanner(gs) {
    const state = gs || gsRef();
    const banner = document.getElementById('home-event-banner');
    if (!banner || !state) return;

    if (state.tutorialPhase && state.tutorialPhase !== 'done') {
      banner.style.display = 'none';
      return;
    }

    const ev = ensureEventsState(state);
    const mDef = getActiveMarketDef(state);
    const curM = state.month || 1;
    const mInY = ((curM - 1) % 12) + 1;
    const taxInfo = mInY >= 11 ? calcYearEndPropertyTax(state) : null;

    const tone = mDef ? mDef.tone : 'slate';
    banner.className = `home-event-banner home-event-banner--${tone}`;

    const SHORT_EFFECT_PILLS = {
      spring_rush: '入居+25%・成約+4%',
      year_end_tax: '12月アワード＆課税',
      material_sale: '建築費-15%',
      material_surge: '建築費+15%',
      quality_boom: '満115%+成約+5%',
      market_chill: '満100%未満退去×1.6',
      area_redev: '好立地+15%'
    };

    const pills = [];
    if (mDef && SHORT_EFFECT_PILLS[mDef.id]) {
      pills.push(`<span class="heb-chip heb-chip--${tone}">${escHtml(SHORT_EFFECT_PILLS[mDef.id])}</span>`);
    }
    if (ev && ev.nextBuildDiscount > 0) {
      pills.push(`<span class="heb-chip heb-chip--sky">📦 次建築-${Math.round(ev.nextBuildDiscount * 100)}%</span>`);
    }
    if (ev && ev.nextMissionBoost) {
      pills.push(`<span class="heb-chip heb-chip--amber">📣 案件+18%</span>`);
    }
    if (taxInfo && taxInfo.totalTax > 0) {
      pills.push(`<span class="heb-chip heb-chip--rose">📋 年末税見込 -${taxInfo.totalTax.toFixed(1)}万</span>`);
    }

    const icon = mDef ? mDef.icon : '🌤️';
    const title = mDef ? mDef.title : '安定市況（通常月）';
    const sub = mDef ? mDef.shortText : '特段の市況変動なし・タップで詳細＆税見込';

    banner.innerHTML = `
      <div class="heb-main">
        <span class="heb-icon">${icon}</span>
        <div class="heb-texts">
          <div class="heb-title-row">
            <span class="heb-title">${escHtml(title)}</span>
            ${pills.join('')}
          </div>
          <div class="heb-sub">${escHtml(sub)}</div>
        </div>
      </div>
      <i class="ph-bold ph-caret-right" style="color:#94a3b8; font-size:13px; flex-shrink:0;"></i>
    `;
    banner.style.display = 'flex';
    banner.onclick = () => {
      if (deps.initAudio) deps.initAudio();
      if (deps.playSound) deps.playSound('tap');
      openMarketDetailModal(state);
    };
  }

  // --- 検証ツール用デバッグ関数 ---
  function debugTriggerChoiceEvent() {
    const state = gsRef();
    ensureEventsState(state);
    if (state && state.tutorialPhase !== 'done') state.tutorialPhase = 'done';
    const cand = buildChoiceEventCandidate(state, true);
    if (cand) {
      showChoiceEventModal(cand, () => {
        if (deps.updateHomeUI) deps.updateHomeUI();
      });
    }
  }

  function debugTriggerYearEndAward() {
    const state = gsRef();
    if (!state) return;
    ensureEventsState(state);
    if (state.tutorialPhase !== 'done') state.tutorialPhase = 'done';
    // 現在を今年の12月に合わせて月末決算を実行
    const curY = Math.floor(((state.month || 1) - 1) / 12) + 1;
    state.month = curY * 12;
    if (deps.processMonthEnd && deps.showMonthEndModal) {
      const res = deps.processMonthEnd();
      deps.showMonthEndModal({
        type: 'skip',
        month: curY * 12,
        ...res,
        onConfirm: () => {
          if (deps.updateHomeUI) deps.updateHomeUI();
        }
      });
    }
  }

  function debugTriggerBailout() {
    const state = gsRef();
    if (!state) return;
    const ev = ensureEventsState(state);
    if (state.tutorialPhase !== 'done') state.tutorialPhase = 'done';
    const lv = getOfficeLevel(state);
    ev.bailoutUsedRanks = ev.bailoutUsedRanks.filter(r => r !== lv);
    state.funds = -12.5;
    const payload = tryTriggerBailout(state, false);
    if (payload) {
      showBailoutModal(payload, () => {
        ev.pendingBailout = null;
        if (deps.saveGame) deps.saveGame();
        if (deps.updateHomeUI) deps.updateHomeUI();
      });
    }
  }

  global.DXEvents = {
    init,
    OFFICE_MONTHLY_COSTS,
    BAILOUT_AMOUNTS,
    YEAR_END_PROFILES,
    getYearEndProfile,
    MARKET_DEFS,
    ensureEventsState,
    getOfficeMonthlyCost,
    getActiveMarketDef,
    getBuildCostMultiplier,
    consumeNextBuildDiscount,
    applyMissionPoolBoost,
    getFillChanceBonus,
    getEffectivePropRent,
    getEvictMultiplier,
    calcDeliveryBonus,
    calcPropertyAnnualTax,
    calcYearEndPropertyTax,
    tryTriggerBailout,
    onMonthProcessed,
    drainPostMonthModals,
    renderHomeBanner,
    openMarketDetailModal,
    debugTriggerChoiceEvent,
    debugTriggerYearEndAward,
    debugTriggerBailout
  };
})(window);
