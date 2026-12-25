'use strict';
/**
 * dx_bgm.js — マドリビルダー DX BGM エンジン（Tone.Transport ベース）
 * ----------------------------------------------------------------------------
 * - dx_bgm_data.js（window.DX_BGM_DATA）の MIDI 由来ノート配列を Tone.Transport でループ再生
 * - loopStart / loopEnd によるイントロ付きシームレスループ対応
 * - 画面切替（拠点 / パズル / 内見ツアー＆結果）と将来の拡張（title / result / award / ending）対応
 * - アレンジ展開（コンペ / フリー等の tempoScale / bpm / mutedTracks / overrideTracks 等）対応
 * - 既存ミュート（soundEnabled）および完全版Webの合言葉ゲート（__MADORI_GATE_LOCKED__）と連動
 */
(function (global) {
  const DEFAULT_BASE_VOLUME_DB = -15;
  const DEFAULT_ROUTES = {
    title:         ['title', 'hub'],
    home:          ['hub'],
    missionSelect: ['hub'],
    mission:       ['hub'],
    game:          ['puzzle'],
    tour:          ['tour'],
    result:        ['result', 'tour'],
    award:         ['award', 'result', 'tour'],
    ending:        ['ending', 'award', 'result', 'hub']
  };

  const DRUM_NOTE_MAP = {
    35: 'kick', 36: 'kick',
    38: 'snare', 40: 'snare', 37: 'snare', 39: 'snare',
    42: 'hat', 44: 'hat',
    46: 'ohat', 49: 'ohat', 51: 'ohat'
  };

  const state = {
    initialized: false,
    unlocked: false,
    muted: false,
    playing: false,
    pausedByVisibility: false,
    baseVolumeDb: DEFAULT_BASE_VOLUME_DB,
    baseScene: 'title',
    variant: 'normal',
    overlayStack: [], // [{ name, variant }]
    activeKey: null,  // `${trackId}|${arrangeKey}`
    activeTrackId: null,
    activeArrangeKey: null,
    activeBpm: 120,
    activeLoopStart: 0,
    activeLoopEnd: 0,
    activeTimeUnit: 'beats',
    activeIsPlaceholder: false,
    getSoundEnabled: null
  };

  let tracks = {};
  let routes = Object.assign({}, DEFAULT_ROUTES);
  let arranges = {};

  let masterBus = null;
  let fadeBus = null;
  let duckBus = null;
  let synthPool = new Map();
  let drumKit = null;
  let activeParts = [];
  let activeSynths = [];
  let switchTimer = null;
  let duckTimer = null;
  let switchToken = 0;
  let gestureBound = false;
  let visibilityBound = false;

  function dbToGain(db) {
    return Math.pow(10, (Number(db) || 0) / 20);
  }

  function isGateLocked() {
    return Boolean(global.__MADORI_GATE_LOCKED__);
  }

  function hasTone() {
    return Boolean(global.Tone && global.Tone.Transport);
  }

  function loadDataFromGlobal() {
    const data = global.DX_BGM_DATA;
    if (!data || typeof data !== 'object') return;
    if (typeof data.baseVolumeDb === 'number' && Number.isFinite(data.baseVolumeDb)) {
      state.baseVolumeDb = data.baseVolumeDb;
    }
    if (data.routes && typeof data.routes === 'object') {
      routes = Object.assign({}, DEFAULT_ROUTES, data.routes);
    }
    if (data.arranges && typeof data.arranges === 'object') {
      arranges = Object.assign({}, data.arranges);
    }
    if (data.tracks && typeof data.tracks === 'object') {
      tracks = Object.assign({}, data.tracks);
    }
  }

  function ensureBuses() {
    if (!hasTone()) return false;
    if (masterBus) return true;
    try {
      const Tone = global.Tone;
      duckBus = new Tone.Gain(1).toDestination();
      fadeBus = new Tone.Gain(0).connect(duckBus);
      masterBus = new Tone.Gain(state.muted ? 0 : dbToGain(state.baseVolumeDb)).connect(fadeBus);
      return true;
    } catch (e) {
      return false;
    }
  }

  function createPitchedSynth(presetName) {
    const Tone = global.Tone;
    const p = presetName || 'triangle';
    let poly = null;
    let outputNode = null;
    let filter = null;

    if (p === 'soft_square') {
      filter = new Tone.Filter({ type: 'lowpass', frequency: 1850, Q: 0.7 }).connect(masterBus);
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'square' },
        envelope: { attack: 0.008, decay: 0.14, sustain: 0.25, release: 0.20 }
      }).connect(filter);
      poly.volume.value = -2;
      outputNode = filter;
    } else if (p === 'square' || p === 'pulse50') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'square' },
        envelope: { attack: 0.005, decay: 0.10, sustain: 0.35, release: 0.14 }
      }).connect(masterBus);
      poly.volume.value = -6;
    } else if (p === 'pulse25') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'pulse', width: 0.25 },
        envelope: { attack: 0.004, decay: 0.10, sustain: 0.30, release: 0.12 }
      }).connect(masterBus);
      poly.volume.value = -6;
    } else if (p === 'pulse12' || p === 'arp') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'pulse', width: 0.125 },
        envelope: { attack: 0.003, decay: 0.08, sustain: 0.08, release: 0.08 }
      }).connect(masterBus);
      poly.volume.value = -8;
    } else if (p === 'bass') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.004, decay: 0.12, sustain: 0.45, release: 0.10 }
      }).connect(masterBus);
      poly.volume.value = -2;
    } else if (p === 'ep_chiptune') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.012, decay: 0.22, sustain: 0.30, release: 0.28 }
      }).connect(masterBus);
      poly.volume.value = -4;
    } else if (p === 'sine') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.010, decay: 0.16, sustain: 0.30, release: 0.24 }
      }).connect(masterBus);
      poly.volume.value = -2;
    } else if (p === 'sawtooth') {
      filter = new Tone.Filter({ type: 'lowpass', frequency: 2200, Q: 0.8 }).connect(masterBus);
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.008, decay: 0.14, sustain: 0.28, release: 0.18 }
      }).connect(filter);
      poly.volume.value = -6;
      outputNode = filter;
    } else {
      // default: 'triangle'
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.005, decay: 0.12, sustain: 0.25, release: 0.18 }
      }).connect(masterBus);
      poly.volume.value = -3;
    }

    return { poly, filter: outputNode, baseDb: poly.volume.value };
  }

  function getPitchedSynth(presetName, trackKey) {
    const pName = presetName || 'triangle';
    const key = trackKey ? `${trackKey}:${pName}` : pName;
    if (synthPool.has(key)) return synthPool.get(key);
    const entry = createPitchedSynth(pName);
    synthPool.set(key, entry);
    return entry;
  }

  function ensureDrumKit() {
    if (drumKit) return drumKit;
    const Tone = global.Tone;
    const hatFilter = new Tone.Filter({ type: 'highpass', frequency: 7500 }).connect(masterBus);
    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 4,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.002, decay: 0.14, sustain: 0.01, release: 0.06 }
    }).connect(masterBus);
    kick.volume.value = -2;

    const snare = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: 0.10, sustain: 0 }
    }).connect(masterBus);
    snare.volume.value = -8;

    const hat = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.032, sustain: 0 }
    }).connect(hatFilter);
    hat.volume.value = -13;

    const ohat = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: 0.13, sustain: 0 }
    }).connect(hatFilter);
    ohat.volume.value = -14;

    drumKit = {
      kick:  { synth: kick,  baseDb: kick.volume.value,  lastTime: -1 },
      snare: { synth: snare, baseDb: snare.volume.value, lastTime: -1 },
      hat:   { synth: hat,   baseDb: hat.volume.value,   lastTime: -1 },
      ohat:  { synth: ohat,  baseDb: ohat.volume.value,  lastTime: -1 },
      hatFilter
    };
    return drumKit;
  }

  function resolveEffectiveContext() {
    if (state.overlayStack.length > 0) {
      const top = state.overlayStack[state.overlayStack.length - 1];
      return { routeName: top.name, variant: top.variant || 'normal' };
    }
    return { routeName: state.baseScene || 'title', variant: state.variant || 'normal' };
  }

  function resolveTrackAndArrange() {
    const ctx = resolveEffectiveContext();
    const chain = routes[ctx.routeName] || routes.hub || ['hub'];
    let trackId = null;
    for (let i = 0; i < chain.length; i++) {
      if (tracks[chain[i]]) {
        trackId = chain[i];
        break;
      }
    }
    if (!trackId) {
      const keys = Object.keys(tracks);
      trackId = keys.length > 0 ? keys[0] : null;
    }

    // アレンジ優先順: `${routeName}:${variant}` → `${trackId}:${variant}`
    const candidateKeys = [];
    if (ctx.variant && ctx.variant !== 'normal') {
      candidateKeys.push(`${ctx.routeName}:${ctx.variant}`);
      if (trackId) candidateKeys.push(`${trackId}:${ctx.variant}`);
    }
    let arrangeKey = null;
    let arrange = null;
    for (let i = 0; i < candidateKeys.length; i++) {
      if (arranges[candidateKeys[i]]) {
        arrangeKey = candidateKeys[i];
        arrange = arranges[candidateKeys[i]];
        break;
      }
    }
    return { routeName: ctx.routeName, variant: ctx.variant, trackId, arrangeKey, arrange };
  }

  function normalizeNoteEvent(ev, secPerUnit) {
    let time, note, dur, vel;
    if (Array.isArray(ev)) {
      time = Number(ev[0]) || 0;
      note = ev[1];
      dur  = ev[2] !== undefined ? Number(ev[2]) : 0.25;
      vel  = ev[3] !== undefined ? Number(ev[3]) : 0.7;
    } else if (ev && typeof ev === 'object') {
      time = Number(ev.time !== undefined ? ev.time : ev.t) || 0;
      note = ev.note !== undefined ? ev.note : ev.n;
      dur  = ev.duration !== undefined ? Number(ev.duration) : (ev.d !== undefined ? Number(ev.d) : 0.25);
      vel  = ev.velocity !== undefined ? Number(ev.velocity) : (ev.v !== undefined ? Number(ev.v) : 0.7);
    } else {
      return null;
    }
    if (note === undefined || note === null || time < 0) return null;
    return {
      time: time * secPerUnit,
      note,
      dur: Math.max(0.02, dur * secPerUnit),
      vel: Math.max(0.05, Math.min(1, Number.isFinite(vel) ? vel : 0.7))
    };
  }

  function transposePitch(noteVal, semitones) {
    if (!semitones) return noteVal;
    try {
      if (typeof noteVal === 'number') return noteVal + semitones;
      return global.Tone.Frequency(noteVal).transpose(semitones).toNote();
    } catch (e) {
      return noteVal;
    }
  }

  function clearScheduledPlayback() {
    if (activeParts.length > 0) {
      activeParts.forEach((p) => {
        try { p.stop(); } catch (e) {}
        try { p.dispose(); } catch (e) {}
      });
      activeParts = [];
    }
    if (activeSynths.length > 0) {
      activeSynths.forEach((entry) => {
        try {
          if (entry && entry.poly && typeof entry.poly.releaseAll === 'function') {
            entry.poly.releaseAll();
          }
        } catch (e) {}
      });
      activeSynths = [];
    }
    if (drumKit) {
      drumKit.kick.lastTime = -1;
      drumKit.snare.lastTime = -1;
      drumKit.hat.lastTime = -1;
      drumKit.ohat.lastTime = -1;
    }
    if (hasTone()) {
      try {
        const tr = global.Tone.Transport;
        tr.stop();
        tr.cancel(0);
        tr.position = 0;
      } catch (e) {}
    }
    state.playing = false;
  }

  function startTrackImmediate(trackId, arrangeKey, arrange) {
    if (!hasTone() || !ensureBuses()) return false;
    const rawTrack = tracks[trackId];
    if (!rawTrack || !Array.isArray(rawTrack.tracks)) return false;

    const Tone = global.Tone;
    const tr = Tone.Transport;
    clearScheduledPlayback();

    const baseBpm = Number(rawTrack.bpm) || 120;
    const activeBpm = Math.max(40, Math.min(260,
      arrange && typeof arrange.bpm === 'number'
        ? arrange.bpm
        : baseBpm * ((arrange && typeof arrange.tempoScale === 'number') ? arrange.tempoScale : 1)
    ));
    const timeUnit = rawTrack.timeUnit === 'seconds' ? 'seconds' : 'beats';
    const secPerUnit = timeUnit === 'seconds'
      ? (baseBpm / activeBpm)
      : (60 / activeBpm);

    const loopStartUnit = Math.max(0, Number(rawTrack.loopStart) || 0);
    const loopEndUnit = Math.max(loopStartUnit + 0.5, Number(rawTrack.loopEnd) || 16);
    const loopStartSec = loopStartUnit * secPerUnit;
    const loopEndSec = loopEndUnit * secPerUnit;

    tr.bpm.value = activeBpm;
    tr.timeSignature = Array.isArray(rawTrack.timeSignature) ? rawTrack.timeSignature : [4, 4];
    tr.loop = true;
    tr.loopStart = loopStartSec;
    tr.loopEnd = loopEndSec;

    const mutedSet = new Set((arrange && Array.isArray(arrange.mutedTracks)) ? arrange.mutedTracks : []);
    const trackPresets = (arrange && arrange.trackPresets) || {};
    const trackVolumes = (arrange && arrange.trackVolumes) || {};
    const overrideTracks = (arrange && arrange.overrideTracks) || {};
    const transpose = (arrange && Number(arrange.transpose)) || 0;
    const songVolDb = (Number(rawTrack.volume) || 0) + ((arrange && Number(arrange.masterVolume)) || 0);

    // overrideTracks 適用 + 既存にない追加トラックも合流
    const mergedTracks = [];
    const seenIds = new Set();
    for (let i = 0; i < rawTrack.tracks.length; i++) {
      const baseTr = rawTrack.tracks[i];
      if (!baseTr) continue;
      const tid = baseTr.id || `track_${i}`;
      seenIds.add(tid);
      if (overrideTracks[tid]) {
        mergedTracks.push(Object.assign({}, baseTr, overrideTracks[tid], { id: tid }));
      } else {
        mergedTracks.push(Object.assign({}, baseTr, { id: tid }));
      }
    }
    Object.keys(overrideTracks).forEach((tid) => {
      if (!seenIds.has(tid) && overrideTracks[tid]) {
        mergedTracks.push(Object.assign({}, overrideTracks[tid], { id: tid }));
      }
    });

    // トラックごとに Tone.Part を登録
    mergedTracks.forEach((mt) => {
      if (mutedSet.has(mt.id) || (mt.role && mutedSet.has(mt.role))) return;
      if (!Array.isArray(mt.notes) || mt.notes.length === 0) return;

      const presetName = trackPresets[mt.id] || mt.preset || (mt.role === 'drums' ? 'drums' : 'triangle');
      const volOffsetDb = (Number(mt.volume) || 0) + (Number(trackVolumes[mt.id]) || 0) + songVolDb;
      const isDrums = presetName === 'drums' || mt.role === 'drums';

      const events = [];
      for (let i = 0; i < mt.notes.length; i++) {
        const n = normalizeNoteEvent(mt.notes[i], secPerUnit);
        if (!n) continue;
        // ループ終端ぴったり（>= loopEndSec）のイベントは次周頭と二重鳴りしないよう除外
        if (n.time >= loopEndSec - 0.001) continue;
        if (!isDrums && transpose) n.note = transposePitch(n.note, transpose);
        events.push(n);
      }
      if (events.length === 0) return;

      if (isDrums) {
        const kit = ensureDrumKit();
        const part = new Tone.Part((time, ev) => {
          const drumKey = typeof ev.note === 'number'
            ? (DRUM_NOTE_MAP[ev.note] || 'hat')
            : (kit[ev.note] ? ev.note : 'hat');
          const d = kit[drumKey];
          if (!d) return;
          const safeTime = Math.max(time, d.lastTime + 0.002);
          d.lastTime = safeTime;
          try {
            d.synth.volume.value = d.baseDb + volOffsetDb;
            if (drumKey === 'kick') {
              d.synth.triggerAttackRelease('C2', ev.dur, safeTime, ev.vel);
            } else {
              d.synth.triggerAttackRelease(ev.dur, safeTime, ev.vel);
            }
          } catch (e) {}
        }, events);
        part.loop = false;
        part.start(0);
        activeParts.push(part);
      } else {
        const synthEntry = getPitchedSynth(presetName, mt.id);
        synthEntry.poly.volume.value = synthEntry.baseDb + volOffsetDb;
        activeSynths.push(synthEntry);

        const part = new Tone.Part((time, ev) => {
          try {
            const pitch = typeof ev.note === 'number'
              ? Tone.Frequency(ev.note, 'midi').toNote()
              : ev.note;
            synthEntry.poly.triggerAttackRelease(pitch, ev.dur, time, ev.vel);
          } catch (e) {}
        }, events);
        part.loop = false;
        part.start(0);
        activeParts.push(part);
      }
    });

    state.activeTrackId = trackId;
    state.activeArrangeKey = arrangeKey;
    state.activeKey = `${trackId}|${arrangeKey || ''}`;
    state.activeBpm = activeBpm;
    state.activeLoopStart = loopStartUnit;
    state.activeLoopEnd = loopEndUnit;
    state.activeTimeUnit = timeUnit;
    state.activeIsPlaceholder = Boolean(rawTrack.isPlaceholder);

    if (fadeBus) {
      const now = Tone.now();
      fadeBus.gain.cancelScheduledValues(now);
      fadeBus.gain.setValueAtTime(0, now);
      fadeBus.gain.linearRampToValueAtTime(1, now + 0.08);
    }

    if (!state.muted && !isGateLocked() && !document.hidden) {
      try {
        tr.start('+0.02');
        state.playing = true;
      } catch (e) {
        state.playing = false;
      }
    }
    return true;
  }

  function applyResolvedScene(forceRestart) {
    const resolved = resolveTrackAndArrange();
    if (!resolved.trackId) return;
    const nextKey = `${resolved.trackId}|${resolved.arrangeKey || ''}`;

    // 同じ曲・同じアレンジなら止めずにシームレス継続
    if (!forceRestart && nextKey === state.activeKey) {
      if (state.unlocked && !state.muted && !isGateLocked() && !state.playing && !document.hidden && hasTone()) {
        try {
          global.Tone.Transport.start('+0.02');
          state.playing = true;
        } catch (e) {}
      }
      return;
    }

    state.activeTrackId = resolved.trackId;
    state.activeArrangeKey = resolved.arrangeKey;
    state.activeKey = nextKey;

    if (!state.unlocked || state.muted || isGateLocked() || !hasTone()) {
      clearScheduledPlayback();
      return;
    }

    if (switchTimer) {
      clearTimeout(switchTimer);
      switchTimer = null;
    }
    const token = ++switchToken;

    if (state.playing && fadeBus) {
      try {
        const now = global.Tone.now();
        fadeBus.gain.cancelScheduledValues(now);
        fadeBus.gain.setValueAtTime(fadeBus.gain.value, now);
        fadeBus.gain.linearRampToValueAtTime(0, now + 0.09);
      } catch (e) {}
      switchTimer = setTimeout(() => {
        switchTimer = null;
        if (token !== switchToken) return;
        startTrackImmediate(resolved.trackId, resolved.arrangeKey, resolved.arrange);
      }, 105);
    } else {
      startTrackImmediate(resolved.trackId, resolved.arrangeKey, resolved.arrange);
    }
  }

  function bindGlobalListeners() {
    if (!gestureBound) {
      gestureBound = true;
      const onFirstGesture = () => {
        if (isGateLocked()) return;
        unlock();
      };
      ['pointerdown', 'keydown', 'click'].forEach((evName) => {
        document.addEventListener(evName, onFirstGesture, { capture: true, passive: true });
      });
    }
    if (!visibilityBound) {
      visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!hasTone()) return;
        if (document.hidden) {
          if (state.playing) {
            state.pausedByVisibility = true;
            try { global.Tone.Transport.pause(); } catch (e) {}
            state.playing = false;
          }
        } else if (state.pausedByVisibility) {
          state.pausedByVisibility = false;
          if (state.unlocked && !state.muted && !isGateLocked()) {
            try {
              global.Tone.Transport.start('+0.02');
              state.playing = true;
            } catch (e) {}
          }
        }
      });
    }
  }

  function init(options = {}) {
    loadDataFromGlobal();
    if (typeof options.getSoundEnabled === 'function') {
      state.getSoundEnabled = options.getSoundEnabled;
      state.muted = !options.getSoundEnabled();
    } else if (typeof options.muted === 'boolean') {
      state.muted = options.muted;
    }
    if (typeof options.baseVolumeDb === 'number') {
      state.baseVolumeDb = options.baseVolumeDb;
    }
    state.initialized = true;
    bindGlobalListeners();
    if (options.initialScene) {
      setScene(options.initialScene, { variant: options.initialVariant || 'normal' });
    }
    return getState();
  }

  function unlock() {
    if (isGateLocked() || !hasTone()) return false;
    if (typeof state.getSoundEnabled === 'function') {
      state.muted = !state.getSoundEnabled();
    }
    ensureBuses();
    try {
      const p = global.Tone.context.state !== 'running' ? global.Tone.start() : Promise.resolve();
      Promise.resolve(p).then(() => {
        state.unlocked = true;
        if (masterBus) {
          masterBus.gain.value = state.muted ? 0 : dbToGain(state.baseVolumeDb);
        }
        if (!state.muted && !isGateLocked()) {
          applyResolvedScene(activeParts.length === 0);
        }
      }).catch(() => {});
      return true;
    } catch (e) {
      return false;
    }
  }

  function setScene(sceneName, options = {}) {
    if (!state.initialized) loadDataFromGlobal();
    state.baseScene = sceneName || 'title';
    if (options.variant !== undefined) {
      state.variant = options.variant || 'normal';
    }
    if (Array.isArray(options.clearOverlays) && options.clearOverlays.length > 0) {
      state.overlayStack = state.overlayStack.filter((o) => !options.clearOverlays.includes(o.name));
    } else if (options.clearAllOverlays) {
      state.overlayStack = [];
    }
    applyResolvedScene(Boolean(options.forceRestart));
  }

  function enterOverlay(overlayName, options = {}) {
    if (!overlayName) return;
    if (!state.initialized) loadDataFromGlobal();
    const variant = options.variant || 'normal';
    state.overlayStack = state.overlayStack.filter((o) => o.name !== overlayName);
    state.overlayStack.push({ name: overlayName, variant });
    applyResolvedScene(Boolean(options.forceRestart));
  }

  function exitOverlay(overlayName) {
    if (!overlayName) return;
    const before = state.overlayStack.length;
    state.overlayStack = state.overlayStack.filter((o) => o.name !== overlayName);
    if (state.overlayStack.length !== before) {
      applyResolvedScene(false);
    }
  }

  function hasOverlay(overlayName) {
    return state.overlayStack.some((o) => o.name === overlayName);
  }

  function setMuted(muted) {
    state.muted = Boolean(muted);
    if (masterBus && hasTone()) {
      const now = global.Tone.now();
      masterBus.gain.cancelScheduledValues(now);
      masterBus.gain.setValueAtTime(state.muted ? 0 : dbToGain(state.baseVolumeDb), now);
    }
    if (state.muted) {
      if (switchTimer) { clearTimeout(switchTimer); switchTimer = null; switchToken++; }
      if (state.playing && hasTone()) {
        try { global.Tone.Transport.pause(); } catch (e) {}
        state.playing = false;
      }
      activeSynths.forEach((entry) => {
        try { if (entry && entry.poly) entry.poly.releaseAll(); } catch (e) {}
      });
    } else if (!isGateLocked()) {
      if (!state.unlocked) {
        unlock();
      } else if (activeParts.length === 0) {
        applyResolvedScene(true);
      } else if (hasTone() && !document.hidden) {
        try {
          global.Tone.Transport.start('+0.02');
          state.playing = true;
        } catch (e) {}
      }
    }
  }

  function setVolume(db) {
    if (typeof db !== 'number' || !Number.isFinite(db)) return;
    state.baseVolumeDb = Math.max(-40, Math.min(0, db));
    if (masterBus && !state.muted && hasTone()) {
      masterBus.gain.value = dbToGain(state.baseVolumeDb);
    }
  }

  function duck(durationSec = 1.4, deltaDb = -10) {
    if (!duckBus || state.muted || !hasTone()) return;
    try {
      const Tone = global.Tone;
      const now = Tone.now();
      const target = dbToGain(deltaDb);
      if (duckTimer) clearTimeout(duckTimer);
      duckBus.gain.cancelScheduledValues(now);
      duckBus.gain.setValueAtTime(duckBus.gain.value, now);
      duckBus.gain.linearRampToValueAtTime(target, now + 0.05);
      duckTimer = setTimeout(() => {
        duckTimer = null;
        if (!duckBus || !hasTone()) return;
        const t = Tone.now();
        duckBus.gain.cancelScheduledValues(t);
        duckBus.gain.setValueAtTime(duckBus.gain.value, t);
        duckBus.gain.linearRampToValueAtTime(1, t + 0.35);
      }, Math.max(200, durationSec * 1000));
    } catch (e) {}
  }

  function registerTrack(trackId, trackData, options = {}) {
    if (!trackId || !trackData || typeof trackData !== 'object') return false;
    tracks[trackId] = trackData;
    if (options.applyIfActive && state.activeTrackId === trackId) {
      applyResolvedScene(true);
    }
    return true;
  }

  function registerArrange(routeKey, arrangeDef) {
    if (!routeKey || !arrangeDef || typeof arrangeDef !== 'object') return false;
    arranges[routeKey] = arrangeDef;
    return true;
  }

  function stop() {
    if (switchTimer) { clearTimeout(switchTimer); switchTimer = null; switchToken++; }
    clearScheduledPlayback();
    state.activeKey = null;
  }

  function preview(trackId, variant) {
    if (!tracks[trackId]) return false;
    unlock();
    const arr = (variant && arranges[`${trackId}:${variant}`])
      || (variant && arranges[`game:${variant}`])
      || null;
    const arrKey = arr ? (arranges[`${trackId}:${variant}`] ? `${trackId}:${variant}` : `game:${variant}`) : null;
    return startTrackImmediate(trackId, arrKey, arr);
  }

  function getState() {
    return {
      initialized: state.initialized,
      unlocked: state.unlocked,
      muted: state.muted,
      playing: state.playing,
      baseScene: state.baseScene,
      variant: state.variant,
      overlayStack: state.overlayStack.map((o) => ({ name: o.name, variant: o.variant })),
      trackId: state.activeTrackId,
      isPlaceholder: state.activeIsPlaceholder,
      arrangeKey: state.activeArrangeKey,
      bpm: state.activeBpm,
      loopStart: state.activeLoopStart,
      loopEnd: state.activeLoopEnd,
      timeUnit: state.activeTimeUnit,
      baseVolumeDb: state.baseVolumeDb,
      availableTracks: Object.keys(tracks)
    };
  }

  global.DXBgm = {
    init,
    unlock,
    setScene,
    enterOverlay,
    exitOverlay,
    hasOverlay,
    setMuted,
    setVolume,
    duck,
    registerTrack,
    registerArrange,
    stop,
    preview,
    getState
  };
})(window);
