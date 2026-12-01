'use strict';
/**
 * dx_staff.js
 * DX 第3段階 B-2: 社員適性・スキル研修育成・生え抜き優遇＆高ランク契約金システム
 */
(function (global) {
  const APTITUDE_DEFS = {
    field: {
      id: 'field',
      name: '現場・施工系',
      shortName: '現場系',
      spr: 'staff_field',
      badgeColor: '#38bdf8',
      badgeBg: 'rgba(56, 189, 248, 0.16)',
      badgeBorder: 'rgba(56, 189, 248, 0.42)',
      skills: ['broker', 'plumber', 'recycle']
    },
    design: {
      id: 'design',
      name: '設計・空間系',
      shortName: '設計系',
      spr: 'staff_design',
      badgeColor: '#c084fc',
      badgeBg: 'rgba(168, 85, 247, 0.18)',
      badgeBorder: 'rgba(168, 85, 247, 0.42)',
      skills: ['space_designer', 'storage_master', 'hand_refresh']
    },
    sales: {
      id: 'sales',
      name: '営業・接客系',
      shortName: '営業系',
      spr: 'staff_sales',
      badgeColor: '#fb7185',
      badgeBg: 'rgba(244, 63, 94, 0.16)',
      badgeBorder: 'rgba(244, 63, 94, 0.42)',
      skills: ['negotiator', 'listener', 'concierge']
    },
    finance: {
      id: 'finance',
      name: '財務・管理系',
      shortName: '管理系',
      spr: 'staff_finance',
      badgeColor: '#34d399',
      badgeBg: 'rgba(16, 185, 129, 0.16)',
      badgeBorder: 'rgba(16, 185, 129, 0.42)',
      skills: ['loan_negotiator', 'property_manager']
    }
  };

  const SKILL_TO_APTITUDE = {};
  Object.values(APTITUDE_DEFS).forEach(def => {
    def.skills.forEach(sk => { SKILL_TO_APTITUDE[sk] = def.id; });
  });

  // 即戦力採用時の契約金 & 割増月給係数（★1は0万で育てやすい）
  const HIRE_SALARY_MULT = {
    assistant: 1.0,
    specialist: 1.2,
    expert: 1.35
  };

  // 研修コース定義（短期連打の期待コスト > 集中 > 長期 となる厳しめ配分）
  const TRAINING_COURSES = [
    {
      id: 'short',
      name: '短期スポット',
      badge: '1ヶ月・博打',
      costMult: 1.0,
      baseMonths: 1,
      lv3Months: 1,
      rateBonus: 0,
      pityOnFail: 10,
      desc: '初期出費は低いが成功率はシビア。緊急・あと少しの追込用'
    },
    {
      id: 'long',
      name: 'じっくり長期育成',
      badge: '3〜4ヶ月・最安',
      costMult: 1.3,
      baseMonths: 3,
      lv3Months: 4,
      rateBonus: 45,
      pityOnFail: 25,
      desc: '時間は掛かるが期待コスト最安！計画的に生え抜きを育てる本命'
    },
    {
      id: 'intensive',
      name: '集中特訓プログラム',
      badge: '1ヶ月・高確率',
      costMult: 2.6,
      baseMonths: 1,
      lv3Months: 1,
      rateBonus: 55,
      pityOnFail: 25,
      desc: '高額投資で時間も成功率も買う！潤沢な資金で即仕上げたい時用'
    }
  ];

  let _ctx = {};
  let _modalState = { staffId: null, offerIdx: 0, courseId: 'long' };

  function init(ctx) {
    _ctx = ctx || {};
  }

  function gsRef() {
    if (_ctx.getGameState) return _ctx.getGameState();
    return (typeof GameState !== 'undefined') ? GameState : null;
  }

  function getSkillDefs() {
    if (_ctx.getStaffSkillDefs) return _ctx.getStaffSkillDefs();
    return (typeof STAFF_SKILL_DEFS !== 'undefined') ? STAFF_SKILL_DEFS : {};
  }

  function callSaveGame() {
    if (_ctx.saveGame) _ctx.saveGame();
    else if (typeof saveGame === 'function') saveGame();
  }

  function callInitAudio() {
    if (_ctx.initAudio) _ctx.initAudio();
    else if (typeof initAudio === 'function') initAudio();
  }

  function callPlaySound(id) {
    if (_ctx.playSound) _ctx.playSound(id);
    else if (typeof playSound === 'function') playSound(id);
  }

  function callRefreshUI() {
    if (_ctx.renderCompanyUpgradeUI) _ctx.renderCompanyUpgradeUI();
    else if (typeof renderCompanyUpgradeUI === 'function') renderCompanyUpgradeUI();
    if (_ctx.updateHomeUI) _ctx.updateHomeUI();
    else if (typeof updateHomeUI === 'function') updateHomeUI();
  }

  function callFeedback(msg, color) {
    if (_ctx.showUpgradeFeedback) _ctx.showUpgradeFeedback(msg, color);
    else if (typeof showUpgradeFeedback === 'function') showUpgradeFeedback(msg, color);
  }

  function escHtml(str) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(str == null ? '' : str).replace(/[\x26\x3c\x3e\x22\x27]/g, ch => map[ch]);
  }

  /* ============================================================
     1. 適性判定・採用条件（契約金/割増月給）・ランク昇格
  ============================================================ */
  function inferAptitudeFromSkills(skills) {
    if (Array.isArray(skills)) {
      for (const s of skills) {
        if (s && s.id && SKILL_TO_APTITUDE[s.id]) {
          return SKILL_TO_APTITUDE[s.id];
        }
      }
    }
    return 'design';
  }

  function getAptitudeDef(aptId) {
    return APTITUDE_DEFS[aptId] || APTITUDE_DEFS.design;
  }

  function computeContractFee(staffOrCand) {
    if (!staffOrCand) return 0;
    const rank = staffOrCand.rank || 'assistant';
    if (rank === 'assistant') return 0;
    const skills = Array.isArray(staffOrCand.skills) ? staffOrCand.skills : [];
    const totalLv = skills.reduce((sum, s) => sum + (Number(s.level) || 1), 0);
    if (rank === 'specialist') {
      return skills.length >= 2 ? 145 : 120;
    }
    if (totalLv >= 5 || skills.length >= 3) return 450;
    if (skills.length >= 2 || totalLv >= 4) return 380;
    return 320;
  }

  function decorateNewCandidate(cand) {
    if (!cand) return cand;
    if (!cand.aptitude || !APTITUDE_DEFS[cand.aptitude]) {
      cand.aptitude = inferAptitudeFromSkills(cand.skills);
    }
    const mult = HIRE_SALARY_MULT[cand.rank || 'assistant'] || 1.0;
    cand.salary = Math.round((Number(cand.salary) || 0.8) * mult * 10) / 10;
    cand.contractFee = computeContractFee(cand);
    return cand;
  }

  function ensureStaffMember(staff) {
    if (!staff || typeof staff !== 'object') return staff;
    if (!Array.isArray(staff.skills)) staff.skills = [];
    if (!staff.avatar) staff.avatar = '🧑‍💼';
    if (!staff.aptitude || !APTITUDE_DEFS[staff.aptitude]) {
      staff.aptitude = inferAptitudeFromSkills(staff.skills);
    }
    if (staff.trainingPityBonus === undefined || typeof staff.trainingPityBonus !== 'number') {
      staff.trainingPityBonus = 0;
    }
    if (staff.activeTraining === undefined) staff.activeTraining = null;
    if (staff.trainingOffers === undefined) staff.trainingOffers = null;
    if (staff.trainedLevels === undefined) staff.trainedLevels = 0;
    return staff;
  }

  function ensureStaffState(gs) {
    const state = gs || gsRef();
    if (!state) return;
    if (!Array.isArray(state.pendingTrainingResults)) {
      state.pendingTrainingResults = [];
    }
    const co = state.company;
    if (!co) return;
    if (Array.isArray(co.hiredStaff)) {
      co.hiredStaff.forEach(ensureStaffMember);
    }
    if (co.recruitment && Array.isArray(co.recruitment.candidates)) {
      co.recruitment.candidates.forEach(c => {
        if (!c.aptitude || !APTITUDE_DEFS[c.aptitude]) {
          c.aptitude = inferAptitudeFromSkills(c.skills);
        }
        if (c.contractFee === undefined) {
          c.contractFee = computeContractFee(c);
        }
      });
    }
  }

  function syncStaffRankAndRole(staff) {
    if (!staff || !Array.isArray(staff.skills)) return false;
    const defs = getSkillDefs();
    const totalLv = staff.skills.reduce((sum, s) => sum + (Number(s.level) || 1), 0);
    const maxLv = staff.skills.reduce((m, s) => Math.max(m, Number(s.level) || 1), 0);
    const oldRank = staff.rank || 'assistant';

    let nextRank = 'assistant';
    if (maxLv >= 3 || totalLv >= 4) nextRank = 'expert';
    else if (maxLv >= 2 || totalLv >= 2) nextRank = 'specialist';

    // 降格はさせない（既存の採用ランクを維持）
    const order = { assistant: 1, specialist: 2, expert: 3 };
    if ((order[nextRank] || 1) < (order[oldRank] || 1)) {
      nextRank = oldRank;
    }

    staff.rank = nextRank;
    if (nextRank === 'expert') {
      staff.rankLabel = 'エキスパート';
      staff.stars = '★★★';
    } else if (nextRank === 'specialist') {
      staff.rankLabel = 'スペシャリスト';
      staff.stars = '★★';
    } else {
      staff.rankLabel = 'アシスタント';
      staff.stars = '★';
    }

    if (nextRank !== oldRank) {
      const topSkill = [...staff.skills].sort((a, b) => (b.level || 1) - (a.level || 1))[0];
      const skName = (topSkill && defs[topSkill.id]) ? defs[topSkill.id].name : '総合';
      if (nextRank === 'expert') {
        staff.role = staff.skills.length >= 3 ? 'チーフエグゼクティブ' : (staff.skills.length >= 2 ? 'シニアパートナー' : `${skName}統括`);
      } else if (nextRank === 'specialist') {
        staff.role = staff.skills.length >= 2 ? 'マルチ主任' : `${skName}主任`;
      }
      return true;
    }
    return false;
  }

  /* ============================================================
     2. 研修パラメータ・3択生成・確率/月給計算
  ============================================================ */
  function isSkillAptitude(staff, skillId) {
    const apt = ensureStaffMember(staff).aptitude;
    return SKILL_TO_APTITUDE[skillId] === apt;
  }

  function getOfferBaseParams(staff, offerType, skillId, toLevel) {
    const isApt = isSkillAptitude(staff, skillId);
    const curSkillCnt = Array.isArray(staff.skills) ? staff.skills.length : 0;

    let baseCost = 110;
    let baseRate = 35;

    if (offerType === 'upgrade') {
      if (toLevel >= 3) {
        baseCost = 260;
        baseRate = isApt ? 25 : 15;
      } else {
        baseCost = 110;
        baseRate = isApt ? 35 : 20;
      }
    } else {
      if (curSkillCnt >= 2) {
        baseCost = 220;
        baseRate = isApt ? 25 : 15;
      } else {
        baseCost = 150;
        baseRate = isApt ? 30 : 18;
      }
    }

    return { baseCost, baseRate, isApt };
  }

  function calcTrainingSalaryDelta(skillId, fromLevel, toLevel) {
    const defs = getSkillDefs();
    const def = defs[skillId];
    if (!def || !Array.isArray(def.salary)) return 0.4;
    const prevSal = fromLevel > 0 ? (def.salary[fromLevel - 1] || 0) : 0;
    const nextSal = def.salary[toLevel - 1] || prevSal;
    const rawDiff = Math.max(0.5, nextSal - prevSal);
    // 生え抜き育成優遇：研修成長分は正規昇給の50%に抑制
    return Math.max(0.2, Math.round(rawDiff * 0.5 * 10) / 10);
  }

  function computeCourseQuote(staff, offer, course) {
    const s = ensureStaffMember(staff);
    const pity = Math.min(60, Math.max(0, Number(s.trainingPityBonus) || 0));
    const cost = Math.round((offer.baseCost * course.costMult) / 5) * 5;
    const isHighStep = (offer.toLevel >= 3) || (offer.type === 'learn' && (s.skills.length >= 2));
    const months = isHighStep ? course.lv3Months : course.baseMonths;
    const rawRate = offer.baseRate + course.rateBonus + pity;
    const successRate = Math.min(100, Math.max(5, Math.round(rawRate)));
    return {
      cost,
      months,
      baseSuccessRate: Math.min(100, offer.baseRate + course.rateBonus),
      pityBonus: pity,
      successRate,
      pityOnFail: course.pityOnFail
    };
  }

  function pickRandomOne(arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function getStaffTrainingOffers(staff, curMonth) {
    const s = ensureStaffMember(staff);
    const defs = getSkillDefs();
    const m = Math.max(1, Number(curMonth) || 1);

    if (s.trainingOffers && s.trainingOffers.month === m && Array.isArray(s.trainingOffers.items) && s.trainingOffers.items.length > 0) {
      // 最新定義へ再計算（セーブ互換用）
      return s.trainingOffers.items.map(it => {
        const bp = getOfferBaseParams(s, it.type, it.skillId, it.toLevel);
        return { ...it, ...bp };
      });
    }

    const ownedIds = new Set(s.skills.map(sk => sk.id));
    const upgrades = s.skills
      .filter(sk => (sk.level || 1) < 3 && defs[sk.id])
      .map(sk => {
        const fromLv = sk.level || 1;
        const toLv = fromLv + 1;
        const bp = getOfferBaseParams(s, 'upgrade', sk.id, toLv);
        return { type: 'upgrade', skillId: sk.id, fromLevel: fromLv, toLevel: toLv, ...bp };
      });

    const learns = (s.skills.length < 3)
      ? Object.keys(defs)
          .filter(id => !ownedIds.has(id))
          .map(id => {
            const bp = getOfferBaseParams(s, 'learn', id, 1);
            return { type: 'learn', skillId: id, fromLevel: 0, toLevel: 1, ...bp };
          })
      : [];

    const allPool = [...upgrades, ...learns];
    if (allPool.length === 0) return [];

    const chosen = [];
    const usedKeys = new Set();
    const pushItem = (item) => {
      if (!item) return false;
      const key = `${item.type}:${item.skillId}`;
      if (usedKeys.has(key)) return false;
      usedKeys.add(key);
      chosen.push(item);
      return true;
    };

    // 1枠目：適性に合うもの（強化または新規）を優先選出
    const aptPool = allPool.filter(x => x.isApt);
    if (aptPool.length > 0) {
      pushItem(pickRandomOne(aptPool));
    }
    // 2枠目：強化枠がまだ無ければ優先的に強化候補を入れ、あればランダムで多様化
    if (chosen.length < 3 && upgrades.length > 0 && !chosen.some(c => c.type === 'upgrade')) {
      pushItem(pickRandomOne(upgrades));
    }
    if (chosen.length < 3 && learns.length > 0 && !chosen.some(c => c.type === 'learn')) {
      pushItem(pickRandomOne(learns));
    }
    // 残り枠：重複なく全体プールから埋める
    let guard = 0;
    while (chosen.length < 3 && usedKeys.size < allPool.length && guard < 40) {
      guard++;
      const avail = allPool.filter(x => !usedKeys.has(`${x.type}:${x.skillId}`));
      if (avail.length === 0) break;
      pushItem(pickRandomOne(avail));
    }

    s.trainingOffers = { month: m, items: chosen };
    callSaveGame();
    return chosen;
  }

  function isStaffMaxed(staff) {
    const s = ensureStaffMember(staff);
    const defs = getSkillDefs();
    const hasUpgrade = s.skills.some(sk => (sk.level || 1) < 3 && defs[sk.id]);
    const canLearn = s.skills.length < 3 && Object.keys(defs).length > s.skills.length;
    return !hasUpgrade && !canLearn;
  }

  /* ============================================================
     3. 人事タブ UIレンダリングヘルパー（game-2.js スリム維持用）
  ============================================================ */
  function renderAptitudeBadgeHtml(aptId) {
    const apt = getAptitudeDef(aptId);
    return `<span style="font-size:9px; padding:1px 6px; border-radius:4px; background:${apt.badgeBg}; color:${apt.badgeColor}; border:1px solid ${apt.badgeBorder}; font-weight:800;">適性:${escHtml(apt.shortName)}</span>`;
  }

  function renderRankBadgeHtml(rank) {
    if (rank === 'expert') {
      return `<span style="font-size:9px; background:rgba(244,63,94,0.2); color:#fda4af; border:1px solid rgba(244,63,94,0.4); padding:1px 5px; border-radius:4px;">★★★ エキスパート</span>`;
    }
    if (rank === 'specialist') {
      return `<span style="font-size:9px; background:rgba(245,158,11,0.2); color:#fcd34d; border:1px solid rgba(245,158,11,0.4); padding:1px 5px; border-radius:4px;">★★ スペシャリスト</span>`;
    }
    return `<span style="font-size:9px; background:rgba(59,130,246,0.15); color:#93c5fd; border:1px solid rgba(59,130,246,0.3); padding:1px 5px; border-radius:4px;">★ アシスタント</span>`;
  }

  function renderHiredStaffListHtml(co) {
    const defs = getSkillDefs();
    const list = (co && Array.isArray(co.hiredStaff)) ? co.hiredStaff : [];
    if (list.length === 0) {
      return `<div style="font-size:11px; color:var(--c-text3); text-align:center; padding:12px; background:rgba(15,23,42,0.3); border-radius:6px; border:1px dashed rgba(255,255,255,0.1);">現在雇用中のスタッフはいません</div>`;
    }

    let html = '';
    for (const rawStaff of list) {
      const s = ensureStaffMember(rawStaff);
      const isConfirming = (typeof window !== 'undefined' && window.dismissConfirmingStaffId === s.id);
      const dismissBtn = isConfirming
        ? `<button class="btn btn-rose" onclick="confirmDismissStaff('${escHtml(s.id)}')" style="padding:4px 8px; font-size:10.5px; font-weight:bold; background:#e11d48; color:white;">本当に解雇？</button>`
        : `<button class="btn btn-slate" onclick="startDismissStaff('${escHtml(s.id)}')" style="padding:4px 8px; font-size:10.5px;">解雇</button>`;

      let skillsHtml = '';
      if (Array.isArray(s.skills)) {
        skillsHtml = s.skills.map(sk => {
          const def = defs[sk.id];
          const desc = def ? def.desc[(sk.level || 1) - 1] : '';
          const aptMark = isSkillAptitude(s, sk.id) ? `<span style="color:#fde047; font-size:9px; margin-left:3px;">◎適性</span>` : '';
          return `
            <div style="font-size:10px; color:var(--c-text); background:rgba(255,255,255,0.06); padding:3px 6px; border-radius:4px; margin-top:3px; border-left:2px solid var(--c-amber);">
              <strong style="color:var(--c-amber-lt);">${escHtml(def ? def.name : sk.id)} Lv${sk.level}</strong>${aptMark}: ${escHtml(desc)}
            </div>
          `;
        }).join('');
      } else if (s.desc) {
        skillsHtml = `<div style="font-size:10px; color:var(--c-text2); margin-top:2px;">${escHtml(s.desc)}</div>`;
      }

      let statusBanner = '';
      if (s.activeTraining) {
        const t = s.activeTraining;
        const tDef = defs[t.skillId];
        const tLabel = t.mode === 'learn'
          ? `${tDef ? tDef.name : t.skillId} 新習得`
          : `${tDef ? tDef.name : t.skillId} Lv${t.toLevel}`;
        statusBanner += `
          <div style="margin-top:6px; padding:5px 8px; border-radius:5px; background:rgba(56,189,248,0.14); border:1px solid rgba(56,189,248,0.4); font-size:10px; color:#bae6fd; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span>📚 <strong>${escHtml(t.courseName)}</strong>：${escHtml(tLabel)}</span>
            <span style="font-weight:900; color:#fde047; white-space:nowrap;">あと${t.remainingMonths}ヶ月 (${t.successRate}%)</span>
          </div>
        `;
      }
      if ((s.trainingPityBonus || 0) > 0) {
        statusBanner += `
          <div style="margin-top:4px; font-size:9.5px; color:#fcd34d; display:flex; align-items:center; gap:4px;">
            <span>🔥 研修蓄積ボーナス: <strong>次回成功率 +${s.trainingPityBonus}%</strong></span>
          </div>
        `;
      }

      const maxed = isStaffMaxed(s);
      let trainBtn = '';
      if (s.activeTraining) {
        trainBtn = `<button type="button" class="btn btn-slate" disabled style="padding:4px 8px; font-size:10.5px; opacity:0.65; cursor:not-allowed;">📚 研修中</button>`;
      } else if (maxed) {
        trainBtn = `<span style="font-size:10px; color:#6ee7b7; font-weight:800; padding:3px 7px; border-radius:4px; background:rgba(16,185,129,0.15); border:1px solid rgba(16,185,129,0.35);">🎓 最大到達</span>`;
      } else {
        trainBtn = `<button type="button" class="btn btn-primary" onclick="DXStaff.openTrainingModal('${escHtml(s.id)}')" style="padding:4px 9px; font-size:10.5px; font-weight:800; gap:4px;"><i class="ph-bold ph-graduation-cap"></i> 研修</button>`;
      }

      html += `
        <div style="padding:10px; background:rgba(15,23,42,0.5); border:1px solid rgba(245,158,11,0.25); border-radius:8px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="display:flex; gap:8px; align-items:center; min-width:0; flex:1;">
              <span style="font-size:24px; line-height:1;">${escHtml(s.avatar || '🧑‍💼')}</span>
              <div style="min-width:0; flex:1;">
                <div style="font-size:13px; font-weight:bold; color:var(--c-text); display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                  <span>${escHtml(s.name)}</span>
                  ${renderRankBadgeHtml(s.rank)}
                  ${renderAptitudeBadgeHtml(s.aptitude)}
                </div>
                <div style="font-size:10px; color:var(--c-text2); margin-top:2px;">${escHtml(s.role || '')}${(s.trainedLevels || 0) > 0 ? ` <span style="color:#6ee7b7;">(生え抜き育成+${s.trainedLevels}Lv)</span>` : ''}</div>
              </div>
            </div>
            <div style="text-align:right; flex-shrink:0;">
              <div style="font-size:11px; color:var(--c-rose); font-weight:bold;">-${Number(s.salary || 0).toFixed(1)}万/月</div>
              <div style="display:flex; gap:4px; justify-content:flex-end; align-items:center; margin-top:4px;">
                ${trainBtn}
                ${dismissBtn}
              </div>
            </div>
          </div>
          <div style="margin-top:6px;">${skillsHtml}</div>
          ${statusBanner}
        </div>
      `;
    }
    return html;
  }

  function renderCandidateCardMetaHtml(c) {
    if (!c) return { badgesHtml: '', feeHtml: '' };
    const aptId = c.aptitude || inferAptitudeFromSkills(c.skills);
    const fee = (c.contractFee !== undefined) ? c.contractFee : computeContractFee(c);
    const badgesHtml = renderAptitudeBadgeHtml(aptId);
    const feeHtml = fee > 0
      ? `<div style="font-size:10px; color:#fb7185; font-weight:800;">契約金: ${fee}万</div>`
      : `<div style="font-size:10px; color:#34d399; font-weight:700;">契約金: 0万</div>`;
    return { badgesHtml, feeHtml, contractFee: fee };
  }

  function getHireActionCheck(cand) {
    const state = gsRef();
    const fee = (cand && cand.contractFee !== undefined) ? cand.contractFee : computeContractFee(cand);
    const funds = state ? (Number(state.funds) || 0) : 0;
    return { fee, canAfford: funds >= fee };
  }

  function chargeCandidateContractFee(cand) {
    const state = gsRef();
    if (!state || !cand) return { ok: false, fee: 0 };
    const fee = (cand.contractFee !== undefined) ? cand.contractFee : computeContractFee(cand);
    if (fee <= 0) return { ok: true, fee: 0 };
    if ((Number(state.funds) || 0) < fee) {
      return { ok: false, fee };
    }
    state.funds = Math.round((state.funds - fee) * 10) / 10;
    return { ok: true, fee };
  }

  /* ============================================================
     4. 社員研修モーダル UI & 受講開始
  ============================================================ */
  function ensureModalRoot(id) {
    let el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id;
    el.className = 'dx-ev-overlay';
    document.body.appendChild(el);
    return el;
  }

  function openTrainingModal(staffId) {
    const state = gsRef();
    const co = state && state.company;
    if (!co || !Array.isArray(co.hiredStaff)) return;
    const staff = co.hiredStaff.find(s => s.id === staffId);
    if (!staff) return;

    ensureStaffMember(staff);
    if (staff.activeTraining) {
      callFeedback(`${staff.name}は現在研修中です`, 'var(--c-amber)');
      return;
    }
    if (isStaffMaxed(staff)) {
      callFeedback(`${staff.name}は全スキル最大に到達しています！`, 'var(--c-emerald)');
      return;
    }

    callInitAudio();
    callPlaySound('tap');
    _modalState = { staffId: staff.id, offerIdx: 0, courseId: 'long' };
    renderTrainingModal();
    const el = document.getElementById('dx-staff-training-modal');
    if (el) el.style.display = 'flex';
  }

  function closeTrainingModal() {
    const el = document.getElementById('dx-staff-training-modal');
    if (el) el.style.display = 'none';
  }

  function selectOffer(idx) {
    callInitAudio();
    callPlaySound('tap');
    _modalState.offerIdx = Math.max(0, Math.min(2, Number(idx) || 0));
    renderTrainingModal();
  }

  function selectCourse(courseId) {
    callInitAudio();
    callPlaySound('tap');
    _modalState.courseId = courseId;
    renderTrainingModal();
  }

  function renderTrainingModal() {
    const state = gsRef();
    const defs = getSkillDefs();
    const staff = state?.company?.hiredStaff?.find(s => s.id === _modalState.staffId);
    if (!staff) {
      closeTrainingModal();
      return;
    }

    const offers = getStaffTrainingOffers(staff, state.month || 1);
    if (offers.length === 0) {
      closeTrainingModal();
      return;
    }
    if (_modalState.offerIdx >= offers.length) _modalState.offerIdx = 0;

    const selOffer = offers[_modalState.offerIdx];
    const selCourse = TRAINING_COURSES.find(c => c.id === _modalState.courseId) || TRAINING_COURSES[1];
    const selQuote = computeCourseQuote(staff, selOffer, selCourse);
    const funds = Number(state.funds || 0);
    const canAfford = funds >= selQuote.cost;
    const apt = getAptitudeDef(staff.aptitude);

    const offersHtml = offers.map((off, idx) => {
      const def = defs[off.skillId];
      const isSel = idx === _modalState.offerIdx;
      const salDelta = calcTrainingSalaryDelta(off.skillId, off.fromLevel, off.toLevel);
      const typeLabel = off.type === 'upgrade'
        ? `強化 Lv${off.fromLevel}→Lv${off.toLevel}`
        : `✨ 新規習得 Lv1`;
      const descTxt = def && def.desc ? def.desc[off.toLevel - 1] : '';
      return `
        <button type="button" class="dx-trn-offer-btn ${isSel ? 'is-selected' : ''}" onclick="DXStaff.selectOffer(${idx})">
          <div class="dx-trn-offer-top">
            <span class="dx-trn-offer-name">${escHtml(def ? def.name : off.skillId)}</span>
            <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">
              ${off.isApt ? `<span class="dx-trn-apt-tag">◎適性</span>` : `<span class="dx-trn-apt-tag is-off">適性外</span>`}
              <span class="dx-trn-type-tag">${escHtml(typeLabel)}</span>
            </div>
          </div>
          <div class="dx-trn-offer-desc">${escHtml(descTxt)}</div>
          <div class="dx-trn-offer-meta">合格時 月給 +${salDelta.toFixed(1)}万（生え抜き半額）</div>
        </button>
      `;
    }).join('');

    const coursesHtml = TRAINING_COURSES.map(c => {
      const q = computeCourseQuote(staff, selOffer, c);
      const isSel = c.id === selCourse.id;
      const affordable = funds >= q.cost;
      const rateColor = q.successRate >= 80 ? '#34d399' : (q.successRate >= 55 ? '#fbbf24' : '#fb7185');
      return `
        <button type="button" class="dx-trn-course-btn ${isSel ? 'is-selected' : ''} ${affordable ? '' : 'is-short'}" onclick="DXStaff.selectCourse('${c.id}')">
          <div class="dx-trn-course-top">
            <div>
              <strong style="font-size:12px; color:#f8fafc;">${escHtml(c.name)}</strong>
              <span class="dx-trn-course-badge">${escHtml(q.months + 'ヶ月')}</span>
            </div>
            <div style="text-align:right;">
              <span style="font-size:13px; font-weight:900; color:${affordable ? '#fde047' : '#fb7185'};">${q.cost}万</span>
            </div>
          </div>
          <div class="dx-trn-course-stats">
            <span>成功率: <strong style="color:${rateColor}; font-size:12.5px;">${q.successRate}%</strong>${q.pityBonus > 0 ? ` <small style="color:#fcd34d;">(蓄積+${q.pityBonus}%込)</small>` : ''}</span>
            <span>失敗時次回 <strong style="color:#7dd3fc;">+${q.pityOnFail}%</strong></span>
          </div>
          <div class="dx-trn-course-desc">${escHtml(c.desc)}</div>
        </button>
      `;
    }).join('');

    const el = ensureModalRoot('dx-staff-training-modal');
    el.style.zIndex = '270';
    el.innerHTML = `
      <div class="mission-card dx-ev-modal" style="max-width:420px; border-color:rgba(56,189,248,0.45);">
        <div class="dx-ev-head" style="margin-bottom:6px;">
          <span class="dx-ev-pill dx-ev-pill--sky">📚 スキル研修プラン</span>
          <span style="font-size:11px; color:#cbd5e1;">資金: <strong style="color:${canAfford ? '#34d399' : '#fb7185'};">${funds.toFixed(1)}万</strong></span>
        </div>

        <div style="display:flex; align-items:center; gap:9px; padding:8px 10px; border-radius:7px; background:rgba(15,23,42,0.72); border:1px solid #334155; margin-bottom:10px;">
          <span style="font-size:24px;">${escHtml(staff.avatar || '🧑‍💼')}</span>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; font-size:13px; font-weight:900; color:#f8fafc;">
              <span>${escHtml(staff.name)}</span>
              ${renderRankBadgeHtml(staff.rank)}
              ${renderAptitudeBadgeHtml(staff.aptitude)}
            </div>
            <div style="font-size:10px; color:#94a3b8; margin-top:2px;">
              適性「${escHtml(apt.name)}」スキルは基本成功率が高く設定されています
            </div>
          </div>
        </div>

        <div style="font-size:11px; font-weight:800; color:#7dd3fc; margin-bottom:5px;">1. 今月の研修候補（3択）</div>
        <div class="dx-trn-offer-list">${offersHtml}</div>

        <div style="font-size:11px; font-weight:800; color:#fde047; margin:10px 0 5px;">2. 期間・投資コースを選択</div>
        <div class="dx-trn-course-list">${coursesHtml}</div>

        <div style="font-size:10px; color:#94a3b8; margin:8px 0 10px; line-height:1.45;">
          ※ 研修中も既存スキル効果は通常通り発揮されます（1人1件ずつ進行／月末処理で残り月数が減少）。
        </div>

        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-slate" onclick="DXStaff.closeTrainingModal()" style="padding:10px 12px; font-size:11.5px;">閉じる</button>
          <button type="button" class="btn btn-primary" ${canAfford ? '' : 'disabled'} onclick="DXStaff.startSelectedTraining()" style="flex:1; justify-content:center; padding:10px 12px; font-size:12px; font-weight:900; opacity:${canAfford ? '1' : '0.5'}; cursor:${canAfford ? 'pointer' : 'not-allowed'};">
            ${canAfford ? `📚 研修を開始する (-${selQuote.cost}万 / ${selQuote.months}ヶ月)` : `資金不足 (${selQuote.cost}万必要)`}
          </button>
        </div>
      </div>
    `;
    el.onclick = (e) => {
      if (e.target === el) closeTrainingModal();
    };
  }

  function startSelectedTraining() {
    const state = gsRef();
    const defs = getSkillDefs();
    const staff = state?.company?.hiredStaff?.find(s => s.id === _modalState.staffId);
    if (!staff || staff.activeTraining) return;

    const offers = getStaffTrainingOffers(staff, state.month || 1);
    const off = offers[_modalState.offerIdx];
    const course = TRAINING_COURSES.find(c => c.id === _modalState.courseId);
    if (!off || !course) return;

    const quote = computeCourseQuote(staff, off, course);
    if ((Number(state.funds) || 0) < quote.cost) {
      callPlaySound('error');
      return;
    }

    callInitAudio();
    state.funds = Math.round((state.funds - quote.cost) * 10) / 10;
    staff.activeTraining = {
      skillId: off.skillId,
      mode: off.type,
      fromLevel: off.fromLevel,
      toLevel: off.toLevel,
      courseId: course.id,
      courseName: course.name,
      totalMonths: quote.months,
      remainingMonths: quote.months,
      successRate: quote.successRate,
      pityOnFail: quote.pityOnFail,
      costPaid: quote.cost
    };

    callPlaySound('clear');
    closeTrainingModal();
    const def = defs[off.skillId];
    callFeedback(`📚 ${staff.name}の「${def ? def.name : off.skillId}」${course.name}（${quote.months}ヶ月）を開始しました！`, 'var(--c-emerald)');
    callSaveGame();
    callRefreshUI();
  }

  /* ============================================================
     5. 月末完了判定 ＆ 研修結果モーダル
  ============================================================ */
  function onMonthProcessed(gs, isPractice) {
    const state = gs || gsRef();
    ensureStaffState(state);
    if (!state || isPractice || !state.company || !Array.isArray(state.company.hiredStaff)) {
      return { hasTrainingResult: false };
    }

    const defs = getSkillDefs();
    const completedNow = [];

    for (const rawStaff of state.company.hiredStaff) {
      const s = ensureStaffMember(rawStaff);
      if (!s.activeTraining) continue;

      const t = s.activeTraining;
      t.remainingMonths = Math.max(0, (Number(t.remainingMonths) || 1) - 1);
      if (t.remainingMonths > 0) continue;

      // 完了判定
      s.activeTraining = null;
      s.trainingOffers = null; // 翌月から新3択を再選出
      const roll = Math.random() * 100;
      const success = roll < (Number(t.successRate) || 0);
      const def = defs[t.skillId];
      const skillName = def ? def.name : t.skillId;

      if (success) {
        let actualFrom = 0;
        let actualTo = 1;
        if (t.mode === 'upgrade') {
          const skObj = s.skills.find(sk => sk.id === t.skillId);
          if (skObj && (skObj.level || 1) < 3) {
            actualFrom = skObj.level || 1;
            skObj.level = actualFrom + 1;
            actualTo = skObj.level;
          } else if (!skObj && s.skills.length < 3) {
            s.skills.push({ id: t.skillId, level: 1 });
            actualFrom = 0;
            actualTo = 1;
          } else {
            actualTo = t.toLevel || 2;
          }
        } else {
          if (!s.skills.some(sk => sk.id === t.skillId) && s.skills.length < 3) {
            s.skills.push({ id: t.skillId, level: 1 });
            actualFrom = 0;
            actualTo = 1;
          } else {
            const skObj = s.skills.find(sk => sk.id === t.skillId);
            if (skObj && (skObj.level || 1) < 3) {
              actualFrom = skObj.level || 1;
              skObj.level = actualFrom + 1;
              actualTo = skObj.level;
            }
          }
        }

        const salaryDelta = calcTrainingSalaryDelta(t.skillId, actualFrom, actualTo);
        s.salary = Math.round(((Number(s.salary) || 0.8) + salaryDelta) * 10) / 10;
        s.trainedLevels = (Number(s.trainedLevels) || 0) + 1;
        s.trainingPityBonus = 0;
        const promoted = syncStaffRankAndRole(s);

        completedNow.push({
          staffId: s.id,
          name: s.name,
          avatar: s.avatar || '🧑‍💼',
          courseName: t.courseName,
          skillName,
          mode: t.mode,
          fromLevel: actualFrom,
          toLevel: actualTo,
          success: true,
          successRate: t.successRate,
          salaryDelta,
          newSalary: s.salary,
          promoted,
          newStars: s.stars,
          newRankLabel: s.rankLabel,
          newRole: s.role,
          effectDesc: def && def.desc ? (def.desc[actualTo - 1] || '') : ''
        });
      } else {
        const gain = Number(t.pityOnFail) || 15;
        s.trainingPityBonus = Math.min(60, (Number(s.trainingPityBonus) || 0) + gain);
        completedNow.push({
          staffId: s.id,
          name: s.name,
          avatar: s.avatar || '🧑‍💼',
          courseName: t.courseName,
          skillName,
          mode: t.mode,
          fromLevel: t.fromLevel,
          toLevel: t.toLevel,
          success: false,
          successRate: t.successRate,
          pityGain: gain,
          newPityBonus: s.trainingPityBonus
        });
      }
    }

    if (completedNow.length > 0) {
      state.pendingTrainingResults.push(...completedNow);
    }
    return { hasTrainingResult: state.pendingTrainingResults.length > 0 };
  }

  function hasPendingResults(gs) {
    const state = gs || gsRef();
    return Boolean(state && Array.isArray(state.pendingTrainingResults) && state.pendingTrainingResults.length > 0);
  }

  function showPendingResultsModal(onDone) {
    const state = gsRef();
    if (!state || !Array.isArray(state.pendingTrainingResults) || state.pendingTrainingResults.length === 0) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    const items = state.pendingTrainingResults.splice(0, state.pendingTrainingResults.length);
    callSaveGame();
    callInitAudio();
    const anySuccess = items.some(x => x.success);
    callPlaySound(anySuccess ? 'clear' : 'tap');

    const rowsHtml = items.map(r => {
      if (r.success) {
        const promoHtml = r.promoted
          ? `<div style="margin-top:4px; padding:3px 7px; border-radius:5px; background:rgba(245,158,11,0.22); border:1px solid rgba(250,204,21,0.5); color:#fde047; font-size:10.5px; font-weight:900;">🌟 ランク昇格！「${escHtml(r.newStars)} ${escHtml(r.newRankLabel)} (${escHtml(r.newRole)})」へ成長！</div>`
          : '';
        return `
          <div class="dx-ev-stat-box" style="border-color:rgba(16,185,129,0.48); margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <div style="font-size:12.5px; font-weight:900; color:#f8fafc;">${escHtml(r.avatar)} ${escHtml(r.name)}</div>
              <span class="heb-chip" style="background:rgba(16,185,129,0.2); color:#6ee7b7; border-color:rgba(16,185,129,0.45);">🎓 修了・成功！</span>
            </div>
            <div style="font-size:11.5px; font-weight:800; color:#34d399;">
              「${escHtml(r.skillName)} Lv${r.toLevel}」を習得しました！（${escHtml(r.courseName)}）
            </div>
            <div style="font-size:10.5px; color:#cbd5e1;">${escHtml(r.effectDesc)}</div>
            <div style="font-size:10px; color:#94a3b8;">月給 +${Number(r.salaryDelta).toFixed(1)}万（生え抜き優遇）→ 月${Number(r.newSalary).toFixed(1)}万</div>
            ${promoHtml}
          </div>
        `;
      }
      return `
        <div class="dx-ev-stat-box" style="border-color:rgba(245,158,11,0.42); margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div style="font-size:12.5px; font-weight:900; color:#f8fafc;">${escHtml(r.avatar)} ${escHtml(r.name)}</div>
            <span class="heb-chip heb-chip--amber">💦 未達…</span>
          </div>
          <div style="font-size:11px; color:#fecdd3;">
            「${escHtml(r.skillName)} Lv${r.toLevel}」（成功率 ${r.successRate}%）の合格まであと一歩でした…
          </div>
          <div style="font-size:10.5px; color:#fcd34d; font-weight:800;">
            🔥 研修経験蓄積：次回成功率 +${r.pityGain}%（合計ボーナス +${r.newPityBonus}%）
          </div>
        </div>
      `;
    }).join('');

    const el = ensureModalRoot('dx-staff-result-modal');
    el.style.zIndex = '325';
    el.innerHTML = `
      <div class="mission-card dx-ev-modal ${anySuccess ? 'dx-ev-modal--gold' : ''}" style="max-width:390px;">
        <div class="dx-ev-head">
          <span class="dx-ev-pill ${anySuccess ? 'dx-ev-pill--gold' : 'dx-ev-pill--amber'}">🎓 社員研修 完了報告</span>
        </div>
        ${rowsHtml}
        <button id="btn-dx-staff-res-ok" type="button" class="btn btn-primary" style="width:100%; justify-content:center; padding:10px; font-size:12.5px; font-weight:900;">
          確認して次へ
        </button>
      </div>
    `;
    el.style.display = 'flex';
    const okBtn = document.getElementById('btn-dx-staff-res-ok');
    if (okBtn) {
      okBtn.onclick = () => {
        callPlaySound('tap');
        el.style.display = 'none';
        callRefreshUI();
        if (typeof onDone === 'function') onDone();
      };
    }
  }

  function debugTriggerTrainingResult() {
    const state = gsRef();
    if (!state || !state.company) return;
    ensureStaffState(state);
    const s = state.company.hiredStaff && state.company.hiredStaff[0];
    state.pendingTrainingResults = [{
      staffId: s ? s.id : 'dbg',
      name: s ? s.name : 'テスト 社員',
      avatar: s ? (s.avatar || '🧑‍💼') : '🧑‍💼',
      courseName: 'じっくり長期育成',
      skillName: '空間デザイン',
      mode: 'upgrade',
      fromLevel: 1,
      toLevel: 2,
      success: true,
      successRate: 80,
      salaryDelta: 0.8,
      newSalary: s ? Number((Number(s.salary || 1.0) + 0.8).toFixed(1)) : 1.8,
      promoted: true,
      newStars: '★★',
      newRankLabel: 'スペシャリスト',
      newRole: '空間デザイン主任',
      effectDesc: 'LDKセルの基本家賃利回り評価が +20% 向上'
    }];
    showPendingResultsModal(() => {});
  }

  global.DXStaff = {
    APTITUDE_DEFS,
    SKILL_TO_APTITUDE,
    TRAINING_COURSES,
    init,
    inferAptitudeFromSkills,
    getAptitudeDef,
    computeContractFee,
    decorateNewCandidate,
    ensureStaffMember,
    ensureStaffState,
    syncStaffRankAndRole,
    getStaffTrainingOffers,
    computeCourseQuote,
    isStaffMaxed,
    renderHiredStaffListHtml,
    renderCandidateCardMetaHtml,
    getHireActionCheck,
    chargeCandidateContractFee,
    openTrainingModal,
    closeTrainingModal,
    selectOffer,
    selectCourse,
    startSelectedTraining,
    onMonthProcessed,
    hasPendingResults,
    showPendingResultsModal,
    debugTriggerTrainingResult
  };
})(window);
