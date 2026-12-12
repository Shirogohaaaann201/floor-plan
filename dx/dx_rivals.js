'use strict';
/**
 * dx_rivals.js
 * Floor Plan DX ライバル不動産会社マスター＆表彰演出ヘルパー
 * - 配列 RIVAL_COMPANIES に企業定義を追加するだけで、年末アワードやコンペに自動対応する
 */
(function (global) {
  const RIVAL_COMPANIES = [
    {
      id: 'magokoro',
      name: 'まごころ工務店',
      icon: '🏠',
      specialtyLabel: '王道・快適動線',
      color: '#38bdf8',
      bg: 'rgba(56, 189, 248, 0.14)',
      border: 'rgba(56, 189, 248, 0.42)',
      minOfficeLevel: 0,
      awardCategories: ['design'],
      compIds: ['comp_entry_rookie', 'comp_std_spring', 'comp_std_autumn'],
      compTiers: ['entry', 'standard'],
      motto: '「奇をてらわず、暮らしやすい動線と安心感で勝負です。」',
      awardWorks: {
        design: [
          '家族が自然と集まる回遊2LDK',
          '家事ラク一直線・水回り集約邸',
          '防音も採光も妥協しない理想住宅',
          '三世代がのびのび暮らせる陽だまりの家'
        ]
      },
      compWorks: {
        default: ['王道快適プラン・まごころ仕様', '生活動線パーフェクトモデル', '家族の笑顔が続く堅実住宅']
      }
    },
    {
      id: 'kiso',
      name: '奇想デザイン工房',
      icon: '🎪',
      specialtyLabel: '珍間取り・SNSバズ',
      color: '#f472b6',
      bg: 'rgba(244, 114, 182, 0.14)',
      border: 'rgba(244, 114, 182, 0.42)',
      minOfficeLevel: 0,
      awardCategories: ['funny'],
      compIds: ['comp_adv_summer'],
      compTiers: [],
      motto: '「常識なんて壁と一緒に撤去しちゃいましょう♪」',
      awardWorks: {
        funny: [
          '全室ガラス張りスケルトン荘',
          '玄関から10m廊下しか勝たん家',
          'もはや屋内が全部公園レジデンス',
          '浴室3連・湯めぐり銭湯ハウス',
          '収納が主役で居室がオマケの館'
        ]
      },
      compWorks: {
        default: ['SNS炎上上等・奇抜アトリエ', '配信特化・無窓ブラックボックス', '常識破壊の回遊迷宮プラン']
      }
    },
    {
      id: 'sukima',
      name: 'スキマ住宅販売',
      icon: '📐',
      specialtyLabel: '狭小・高利回り',
      color: '#34d399',
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.42)',
      minOfficeLevel: 0,
      awardCategories: ['profit'],
      compIds: ['comp_std_winter', 'comp_adv_winter', 'comp_adv_autumn', 'comp_maj_winter'],
      compTiers: ['standard'],
      motto: '「1マスも無駄にしない、それがプロの高利回りです。」',
      awardWorks: {
        profit: [
          '超狭小ペンシル・高利回り1K',
          '建築費極限カット・スマート賃貸',
          '変形地すきまフル活用アパート',
          '無駄廊下ゼロ・即回収レジデンス'
        ]
      },
      compWorks: {
        default: ['予算余裕残し・極小機能美プラン', '変形敷地ねじ伏せ高密度モデル', '坪効率MAXのタイニー名作']
      }
    },
    {
      id: 'soyokaze',
      name: 'そよ風リゾート開発',
      icon: '🌿',
      specialtyLabel: '景観・自然・庭園',
      color: '#a3e635',
      bg: 'rgba(163, 230, 53, 0.14)',
      border: 'rgba(163, 230, 53, 0.42)',
      minOfficeLevel: 0,
      awardCategories: ['design'],
      compIds: ['comp_std_autumn', 'comp_adv_spring', 'comp_maj_spring'],
      compTiers: ['standard'],
      motto: '「光と風、そして借景を味方につければ勝ちですよ。」',
      awardWorks: {
        design: [
          '桜並木を望む縁側和モダン邸',
          '南公園つづきの箱庭サンルーム',
          '海見えビューバスのある絶景住宅',
          '四季の風を感じる広大庭園ハウス'
        ]
      },
      compWorks: {
        default: ['自然借景・アクアサンルーム邸', '桜と庭園が調和する和モダン', '風通し抜群のパノラマ設計']
      }
    },
    {
      id: 'grand',
      name: 'グランド・アーキテクツ',
      icon: '👑',
      specialtyLabel: '大手総合・ハイグレード',
      color: '#fbbf24',
      bg: 'rgba(251, 191, 36, 0.14)',
      border: 'rgba(251, 191, 36, 0.45)',
      minOfficeLevel: 2,
      awardCategories: ['design', 'profit'],
      compIds: ['comp_std_summer', 'comp_adv_summer', 'comp_adv_autumn', 'comp_maj_winter', 'comp_maj_spring', 'comp_maj_summer', 'comp_maj_autumn'],
      compTiers: ['advanced', 'major'],
      motto: '「資本と技術の差を、結果でお見せしましょう。」',
      awardWorks: {
        design: [
          '都心プレミアム・特大LDK邸宅',
          '完全防音スタジオ＆ガレージ豪邸',
          '次世代ラグジュアリー複合レジデンス'
        ],
        profit: [
          '高単価ブランド・都心フラッグシップ',
          '駅前好立地プレミアム収益タワー'
        ]
      },
      compWorks: {
        default: ['グランド仕様・ハイスコア設計案', '総合力圧倒のプレミアムモデル', '都市型フラッグシッププラン']
      }
    }
  ];

  function hashSeed(str) {
    const s = String(str || 'rival');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pickFrom(arr, seedNum) {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return arr[Math.abs(seedNum) % arr.length];
  }

  function getAllRivals() {
    return RIVAL_COMPANIES.slice();
  }

  function pickAwardRivalWinner(category, ctx) {
    const c = ctx || {};
    const officeLv = Number(c.officeLevel || 0);
    const yearNum = Number(c.yearNum || 1);
    const seedBase = hashSeed(`award_${category}_${yearNum}_${officeLv}`);

    let pool = RIVAL_COMPANIES.filter(r =>
      r.awardCategories.includes(category) && officeLv >= (r.minOfficeLevel || 0)
    );
    if (pool.length === 0) {
      pool = RIVAL_COMPANIES.filter(r => r.awardCategories.includes(category));
    }
    if (pool.length === 0) pool = RIVAL_COMPANIES;

    const rival = pickFrom(pool, seedBase);
    const workPool = (rival.awardWorks && rival.awardWorks[category]) || ['話題の代表作モデル'];
    const workTitle = pickFrom(workPool, seedBase + yearNum * 7);

    return {
      isRival: true,
      category,
      rivalId: rival.id,
      rivalName: rival.name,
      rivalIcon: rival.icon,
      specialtyLabel: rival.specialtyLabel,
      color: rival.color,
      bg: rival.bg,
      border: rival.border,
      workTitle,
      motto: rival.motto
    };
  }

  function pickCompetitionGoldRival(compDef, res, seedStr) {
    if (!compDef) return null;
    const seed = hashSeed(seedStr || `${compDef.id}_${(res && res.monthLabel) || ''}`);
    let pool = RIVAL_COMPANIES.filter(r => Array.isArray(r.compIds) && r.compIds.includes(compDef.id));
    if (pool.length === 0) {
      pool = RIVAL_COMPANIES.filter(r => Array.isArray(r.compTiers) && r.compTiers.includes(compDef.tier));
    }
    if (pool.length === 0) pool = RIVAL_COMPANIES;

    const rival = pickFrom(pool, seed);
    const workList = (rival.compWorks && (rival.compWorks[compDef.id] || rival.compWorks.default)) || ['コンペ特選プラン'];
    const workTitle = pickFrom(workList, seed + 13);

    const goldLine = Number(compDef.goldScore || (res && res.goldScore) || 84);
    const playerScore = Number((res && res.totalScore) || 0);
    const ngBlocked = Boolean(res && res.ngGoldBlocked && res.passedGate);

    let rivalScore;
    if (ngBlocked) {
      rivalScore = Math.min(97, goldLine + (seed % 4));
    } else {
      const floorScore = Math.max(goldLine, Math.min(95, playerScore + 2));
      const span = Math.max(1, Math.min(98, goldLine + 7) - floorScore + 1);
      rivalScore = Math.min(98, floorScore + (seed % span));
    }

    const note = ngBlocked
      ? '自社のNGコンボ規定対象外に伴い、基準を満たした同社が金賞を獲得しました。'
      : `金賞ライン(${goldLine}点)を超える完成度で今大会の頂点に立ちました。`;

    return {
      rivalId: rival.id,
      rivalName: rival.name,
      rivalIcon: rival.icon,
      specialtyLabel: rival.specialtyLabel,
      color: rival.color,
      bg: rival.bg,
      border: rival.border,
      workTitle,
      score: rivalScore,
      motto: rival.motto,
      note
    };
  }

  global.DXRivals = {
    RIVAL_COMPANIES,
    getAllRivals,
    pickAwardRivalWinner,
    pickCompetitionGoldRival
  };
})(window);
