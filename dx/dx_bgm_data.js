'use strict';
/**
 * dx_bgm_data.js — マドリビルダー DX BGM 曲データ定義（差し替え専用ファイル）
 * ----------------------------------------------------------------------------
 * ■ 現在の収録曲はすべて切替・ループ・差分アレンジ確認用の「仮テスト曲」です。
 *   自作 MIDI（.mid Format 1）を audio_src/midi_to_bgm.py で変換し、
 *   下の window.DX_BGM_DATA.tracks の中身を差し替えるだけで本番曲にできます。
 *
 * ■ 曲データの形式（1曲あたり）
 *   {
 *     title: '表示名',
 *     isPlaceholder: false,           // 本番曲に差し替えたら false
 *     bpm: 118,                       // テンポ（BPM）
 *     timeSignature: [4, 4],          // 拍子（例: [4, 4]）
 *     timeUnit: 'beats',              // 'beats'（推奨: BPM変更に自動追従）| 'seconds'
 *     loopStart: 2,                   // ループ開始位置（拍。イントロがある場合はイントロ長）
 *     loopEnd: 18,                    // ループ終了位置（拍。18 = 2拍イントロ + 4小節）
 *     volume: 0,                      // 曲全体の音量補正（dB）
 *     tracks: [
 *       {
 *         id: 'lead',                 // トラック識別子（arrange のミュート・差替えに使用）
 *         role: 'melody',             // 'melody' | 'chord' | 'arp' | 'bass' | 'drums'
 *         preset: 'pulse25',          // dx_bgm.js の PRESETS 名
 *         volume: -3,                 // トラック音量補正（dB）
 *         notes: [
 *           // タプル形式: [startBeat, noteOrDrum, durationBeats, velocity(0〜1)]
 *           //   ※ { time, note, duration, velocity } のオブジェクト形式にも対応
 *           [0, 'C5', 0.5, 0.8]
 *         ]
 *       }
 *     ]
 *   }
 *
 * ■ 将来の追加スロット（tracks にキーを足すだけで自動的に切り替わります）
 *   - title  : #screen-title 専用曲（未登録時は hub をシームレス継続）
 *   - result : #screen-result 専用曲（未登録時は tour をシームレス継続）
 *   - award  : 年間表彰・コンペ表彰専用曲（未登録時は result → tour）
 *   - ending : エンディング / 真エンド専用曲（未登録時は award → result → hub）
 */
(function (global) {
  // 共通パターン生成ヘルパー（テストデータ記述を簡潔にするためだけに使用）
  function repeatBars(bars, beatsPerBar, fn) {
    const out = [];
    for (let b = 0; b < bars; b++) {
      const base = b * beatsPerBar;
      const items = fn(b, base);
      for (let i = 0; i < items.length; i++) out.push(items[i]);
    }
    return out;
  }

  function shiftNotes(notes, offsetBeats) {
    return notes.map(([t, n, d, v]) => [t + offsetBeats, n, d, v]);
  }

  // ---- テスト曲1: hub（拠点：タイトル・ホーム・依頼選択/詳細） ----
  // BPM 102 / 4/4 / イントロなし 4小節ループ（0〜16拍）
  const hubLead = [
    // Bar 1: Cmaj7
    [0.0, 'E5', 0.75, 0.68], [1.0, 'G5', 0.45, 0.64], [1.5, 'B5', 0.45, 0.62],
    [2.0, 'A5', 0.75, 0.66], [3.0, 'G5', 0.85, 0.62],
    // Bar 2: Am7
    [4.0, 'E5', 0.75, 0.66], [5.0, 'C5', 0.45, 0.62], [5.5, 'D5', 0.45, 0.64],
    [6.0, 'E5', 1.65, 0.66],
    // Bar 3: Dm7
    [8.0, 'F5', 0.75, 0.68], [9.0, 'A5', 0.45, 0.64], [9.5, 'G5', 0.45, 0.62],
    [10.0, 'F5', 0.75, 0.66], [11.0, 'E5', 0.85, 0.62],
    // Bar 4: G7
    [12.0, 'D5', 0.75, 0.66], [13.0, 'G5', 0.45, 0.62], [13.5, 'F5', 0.45, 0.60],
    [14.0, 'D5', 0.85, 0.58], [15.0, 'B4', 0.80, 0.56]
  ];
  const hubChords = [
    [0.0, 'C4', 1.85, 0.34], [0.0, 'E4', 1.85, 0.32], [0.0, 'B4', 1.85, 0.28],
    [2.0, 'C4', 1.85, 0.30], [2.0, 'E4', 1.85, 0.28], [2.0, 'G4', 1.85, 0.26],
    [4.0, 'A3', 1.85, 0.34], [4.0, 'C4', 1.85, 0.32], [4.0, 'G4', 1.85, 0.28],
    [6.0, 'A3', 1.85, 0.30], [6.0, 'C4', 1.85, 0.28], [6.0, 'E4', 1.85, 0.26],
    [8.0, 'D4', 1.85, 0.34], [8.0, 'F4', 1.85, 0.32], [8.0, 'C5', 1.85, 0.28],
    [10.0, 'D4', 1.85, 0.30], [10.0, 'F4', 1.85, 0.28], [10.0, 'A4', 1.85, 0.26],
    [12.0, 'G3', 1.85, 0.34], [12.0, 'B3', 1.85, 0.32], [12.0, 'F4', 1.85, 0.28],
    [14.0, 'G3', 1.85, 0.30], [14.0, 'B3', 1.85, 0.28], [14.0, 'D4', 1.85, 0.26]
  ];
  const hubBass = [
    [0.0, 'C3', 0.85, 0.72], [2.0, 'G2', 0.85, 0.62], [3.0, 'B2', 0.80, 0.56],
    [4.0, 'A2', 0.85, 0.72], [6.0, 'E2', 0.85, 0.62], [7.0, 'G2', 0.80, 0.56],
    [8.0, 'D3', 0.85, 0.72], [10.0, 'A2', 0.85, 0.62], [11.0, 'C3', 0.80, 0.56],
    [12.0, 'G2', 0.85, 0.72], [14.0, 'D2', 0.85, 0.62], [15.0, 'F2', 0.80, 0.56]
  ];

  // ---- テスト曲2: puzzle（パズル：通常・リフォーム・コンペ・フリー） ----
  // BPM 118 / 4/4 / 2拍イントロ(0〜2) + 4小節ループ(2〜18拍)
  const puzIntroLead = [
    [0.0, 'C5', 0.22, 0.70], [0.5, 'E5', 0.22, 0.72],
    [1.0, 'G5', 0.22, 0.74], [1.5, 'C6', 0.35, 0.76]
  ];
  const puzLoopLead = [
    // F
    [0.0, 'A5', 0.42, 0.72], [0.5, 'G5', 0.42, 0.66], [1.0, 'F5', 0.42, 0.70],
    [1.5, 'A5', 0.42, 0.68], [2.0, 'C6', 0.80, 0.74], [3.0, 'A5', 0.42, 0.64], [3.5, 'G5', 0.42, 0.62],
    // G
    [4.0, 'B5', 0.42, 0.72], [4.5, 'A5', 0.42, 0.66], [5.0, 'G5', 0.42, 0.70],
    [5.5, 'B5', 0.42, 0.68], [6.0, 'D6', 0.80, 0.74], [7.0, 'B5', 0.42, 0.64], [7.5, 'A5', 0.42, 0.62],
    // Em
    [8.0, 'G5', 0.42, 0.72], [8.5, 'F5', 0.42, 0.65], [9.0, 'E5', 0.42, 0.70],
    [9.5, 'G5', 0.42, 0.68], [10.0, 'B5', 0.80, 0.72], [11.0, 'G5', 0.42, 0.64], [11.5, 'E5', 0.42, 0.62],
    // Am -> G turnaround
    [12.0, 'A5', 0.42, 0.74], [12.5, 'G5', 0.42, 0.66], [13.0, 'E5', 0.42, 0.70],
    [13.5, 'C5', 0.42, 0.64], [14.0, 'D5', 0.42, 0.68], [14.5, 'E5', 0.42, 0.70],
    [15.0, 'G5', 0.82, 0.74]
  ];
  const puzArpChords = [
    ['F4', 'A4', 'C5', 'F4'],
    ['G4', 'B4', 'D5', 'G4'],
    ['E4', 'G4', 'B4', 'E4'],
    ['A3', 'C4', 'E4', 'G4']
  ];
  const puzLoopArp = repeatBars(4, 4, (bar, base) => {
    const pat = puzArpChords[bar];
    const items = [];
    for (let s = 0; s < 8; s++) {
      items.push([base + s * 0.5, pat[s % pat.length], 0.28, s % 2 === 0 ? 0.36 : 0.26]);
    }
    return items;
  });
  const puzIntroBass = [[0.0, 'C3', 0.4, 0.70], [1.0, 'G2', 0.4, 0.70]];
  const puzLoopBass = repeatBars(4, 4, (bar, base) => {
    const roots = [['F2', 'C3'], ['G2', 'D3'], ['E2', 'B2'], ['A2', 'G2']][bar];
    return [
      [base + 0.0, roots[0], 0.42, 0.76],
      [base + 1.0, roots[0], 0.35, 0.66],
      [base + 2.0, roots[1], 0.42, 0.74],
      [base + 3.0, roots[1], 0.35, 0.66]
    ];
  });
  const puzIntroDrums = [
    [0.0, 'kick', 0.12, 0.65], [1.0, 'snare', 0.10, 0.55], [1.5, 'hat', 0.05, 0.45]
  ];
  const puzLoopDrums = repeatBars(4, 4, (bar, base) => [
    [base + 0.0, 'kick',  0.12, 0.62],
    [base + 0.5, 'hat',   0.05, 0.32],
    [base + 1.0, 'snare', 0.10, 0.42],
    [base + 1.5, 'hat',   0.05, 0.30],
    [base + 2.0, 'kick',  0.12, 0.58],
    [base + 2.5, 'hat',   0.05, 0.34],
    [base + 3.0, 'snare', 0.10, 0.44],
    [base + 3.5, 'hat',   0.05, 0.32]
  ]);
  // コンペ用強化ドラム差分（8ビート＋キック増量＋フィルイン）
  const puzCompDrums = [
    ...puzIntroDrums,
    ...shiftNotes(repeatBars(4, 4, (bar, base) => {
      const barItems = [
        [base + 0.0, 'kick',  0.12, 0.85],
        [base + 0.5, 'hat',   0.05, 0.46],
        [base + 1.0, 'snare', 0.10, 0.72],
        [base + 1.5, 'kick',  0.10, 0.60],
        [base + 1.5, 'hat',   0.05, 0.44],
        [base + 2.0, 'kick',  0.12, 0.82],
        [base + 2.5, 'ohat',  0.12, 0.42],
        [base + 3.0, 'snare', 0.10, 0.76],
        [base + 3.5, 'hat',   0.05, 0.46]
      ];
      if (bar === 3) {
        barItems.push([base + 3.75, 'snare', 0.08, 0.66]);
      }
      return barItems;
    }), 2)
  ];

  // ---- テスト曲3: tour（内見ツアー＆査定結果） ----
  // BPM 128 / 4/4 / 2拍イントロ(0〜2) + 4小節ループ(2〜18拍)
  const tourIntroLead = [
    [0.0, 'G4', 0.22, 0.76], [0.5, 'C5', 0.22, 0.78],
    [1.0, 'E5', 0.22, 0.80], [1.5, 'G5', 0.38, 0.82]
  ];
  const tourLoopLead = [
    // C
    [0.0, 'E5', 0.45, 0.78], [0.5, 'G5', 0.45, 0.74], [1.0, 'C6', 0.82, 0.82],
    [2.0, 'B5', 0.45, 0.74], [2.5, 'A5', 0.45, 0.72], [3.0, 'G5', 0.80, 0.76],
    // G
    [4.0, 'D5', 0.45, 0.76], [4.5, 'G5', 0.45, 0.74], [5.0, 'B5', 0.82, 0.80],
    [6.0, 'A5', 0.45, 0.72], [6.5, 'G5', 0.45, 0.70], [7.0, 'F5', 0.80, 0.74],
    // Am
    [8.0, 'E5', 0.45, 0.78], [8.5, 'A5', 0.45, 0.74], [9.0, 'C6', 0.82, 0.82],
    [10.0, 'A5', 0.45, 0.74], [10.5, 'G5', 0.45, 0.70], [11.0, 'E5', 0.80, 0.74],
    // F -> G
    [12.0, 'F5', 0.45, 0.76], [12.5, 'A5', 0.45, 0.76], [13.0, 'C6', 0.45, 0.80], [13.5, 'D6', 0.45, 0.82],
    [14.0, 'B5', 0.45, 0.78], [14.5, 'G5', 0.45, 0.74], [15.0, 'D6', 0.78, 0.82]
  ];
  const tourLoopChords = [
    [0.0, 'C4', 0.85, 0.36], [0.0, 'E4', 0.85, 0.34], [0.0, 'G4', 0.85, 0.32],
    [2.0, 'C4', 0.85, 0.32], [2.0, 'E4', 0.85, 0.30], [2.0, 'G4', 0.85, 0.28],
    [4.0, 'B3', 0.85, 0.36], [4.0, 'D4', 0.85, 0.34], [4.0, 'G4', 0.85, 0.32],
    [6.0, 'B3', 0.85, 0.32], [6.0, 'D4', 0.85, 0.30], [6.0, 'G4', 0.85, 0.28],
    [8.0, 'C4', 0.85, 0.36], [8.0, 'E4', 0.85, 0.34], [8.0, 'A4', 0.85, 0.32],
    [10.0, 'C4', 0.85, 0.32], [10.0, 'E4', 0.85, 0.30], [10.0, 'A4', 0.85, 0.28],
    [12.0, 'C4', 0.85, 0.36], [12.0, 'F4', 0.85, 0.34], [12.0, 'A4', 0.85, 0.32],
    [14.0, 'D4', 0.85, 0.36], [14.0, 'G4', 0.85, 0.34], [14.0, 'B4', 0.85, 0.32]
  ];
  const tourLoopBass = repeatBars(4, 4, (bar, base) => {
    const seq = [
      ['C3', 'G2', 'C3', 'E3'],
      ['G2', 'D3', 'G2', 'B2'],
      ['A2', 'E2', 'A2', 'C3'],
      ['F2', 'A2', 'G2', 'D3']
    ][bar];
    return seq.map((n, i) => [base + i, n, 0.48, i % 2 === 0 ? 0.78 : 0.66]);
  });
  const tourLoopDrums = repeatBars(4, 4, (bar, base) => [
    [base + 0.0, 'kick',  0.12, 0.68],
    [base + 0.5, 'hat',   0.05, 0.36],
    [base + 1.0, 'snare', 0.10, 0.50],
    [base + 1.5, 'hat',   0.05, 0.34],
    [base + 2.0, 'kick',  0.12, 0.66],
    [base + 2.5, 'ohat',  0.12, 0.36],
    [base + 3.0, 'snare', 0.10, 0.52],
    [base + 3.5, 'hat',   0.05, 0.36]
  ]);

  global.DX_BGM_DATA = {
    version: 1,
    baseVolumeDb: -15, // 既存SE (-10dB) より一歩引いた控えめな音量感

    // シーン → 曲ID の解決順（先頭が未登録なら次へフォールバック）
    routes: {
      title:         ['title', 'hub'],
      home:          ['hub'],
      missionSelect: ['hub'],
      mission:       ['hub'],
      game:          ['puzzle'],
      tour:          ['tour'],
      result:        ['result', 'tour'],
      award:         ['award', 'result', 'tour'],
      ending:        ['ending', 'award', 'result', 'hub']
    },

    // モード別アレンジ展開（専用曲を増やさずテンポ・ドラム・音色で差別化可能）
    arranges: {
      'game:competition': {
        label: 'コンペ特別戦',
        tempoScale: 1.14,
        trackPresets: { lead: 'square', arp: 'pulse25' },
        trackVolumes: { lead: 1.0, drums: 2.0 },
        overrideTracks: {
          drums: { id: 'drums', role: 'drums', preset: 'drums', volume: -1, notes: puzCompDrums }
        }
      },
      'game:free': {
        label: 'フリーモード',
        tempoScale: 0.86,
        mutedTracks: ['drums'],
        trackPresets: { lead: 'sine', arp: 'ep_chiptune' },
        trackVolumes: { arp: -2.5 }
      },
      'game:renovation': {
        label: 'リフォーム',
        tempoScale: 1.0
      },
      'tour:competition': {
        label: 'コンペ現地審査',
        tempoScale: 1.06,
        trackVolumes: { drums: 1.0 }
      },
      'tour:free': {
        label: 'フリー内見',
        tempoScale: 0.94,
        mutedTracks: ['drums']
      }
    },

    // 核3曲（拠点／パズル／内見）の仮テストデータ
    tracks: {
      hub: {
        title: '拠点テーマ（仮テスト曲）',
        isPlaceholder: true,
        bpm: 102,
        timeSignature: [4, 4],
        timeUnit: 'beats',
        loopStart: 0,
        loopEnd: 16,
        volume: 0,
        tracks: [
          { id: 'lead',  role: 'melody', preset: 'soft_square', volume: -4, notes: hubLead },
          { id: 'chord', role: 'chord',  preset: 'ep_chiptune', volume: -5, notes: hubChords },
          { id: 'bass',  role: 'bass',   preset: 'bass',        volume: -3, notes: hubBass }
        ]
      },

      puzzle: {
        title: 'パズル建築テーマ（仮テスト曲）',
        isPlaceholder: true,
        bpm: 118,
        timeSignature: [4, 4],
        timeUnit: 'beats',
        loopStart: 2,   // 0〜2拍がイントロ、2〜18拍（4小節）をシームレスループ
        loopEnd: 18,
        volume: 0,
        tracks: [
          { id: 'lead',  role: 'melody', preset: 'pulse25', volume: -4, notes: [...puzIntroLead, ...shiftNotes(puzLoopLead, 2)] },
          { id: 'arp',   role: 'arp',    preset: 'arp',     volume: -5, notes: shiftNotes(puzLoopArp, 2) },
          { id: 'bass',  role: 'bass',   preset: 'bass',    volume: -3, notes: [...puzIntroBass, ...shiftNotes(puzLoopBass, 2)] },
          { id: 'drums', role: 'drums',  preset: 'drums',   volume: -3, notes: [...puzIntroDrums, ...shiftNotes(puzLoopDrums, 2)] }
        ]
      },

      tour: {
        title: '内見ツアー＆結果テーマ（仮テスト曲）',
        isPlaceholder: true,
        bpm: 128,
        timeSignature: [4, 4],
        timeUnit: 'beats',
        loopStart: 2,   // 0〜2拍がイントロ、2〜18拍（4小節）をシームレスループ
        loopEnd: 18,
        volume: 0,
        tracks: [
          { id: 'lead',  role: 'melody', preset: 'pulse25',     volume: -3, notes: [...tourIntroLead, ...shiftNotes(tourLoopLead, 2)] },
          { id: 'chord', role: 'chord',  preset: 'ep_chiptune', volume: -5, notes: shiftNotes(tourLoopChords, 2) },
          { id: 'bass',  role: 'bass',   preset: 'bass',        volume: -3, notes: shiftNotes(tourLoopBass, 2) },
          { id: 'drums', role: 'drums',  preset: 'drums',       volume: -3, notes: shiftNotes(tourLoopDrums, 2) }
        ]
      }

      // 将来の追加例（コメントを外すだけで画面切替に自動反映）:
      // title:  { title: 'タイトル曲', isPlaceholder: false, bpm: 112, timeSignature: [4, 4], timeUnit: 'beats', loopStart: 0, loopEnd: 32, volume: 0, tracks: [] },
      // result: { title: 'リザルト曲', isPlaceholder: false, bpm: 120, timeSignature: [4, 4], timeUnit: 'beats', loopStart: 0, loopEnd: 32, volume: 0, tracks: [] },
      // award:  { title: '表彰式曲',   isPlaceholder: false, bpm: 126, timeSignature: [4, 4], timeUnit: 'beats', loopStart: 0, loopEnd: 32, volume: 0, tracks: [] },
      // ending: { title: 'エンディング', isPlaceholder: false, bpm: 108, timeSignature: [4, 4], timeUnit: 'beats', loopStart: 0, loopEnd: 64, volume: 0, tracks: [] },
    }
  };
})(window);
