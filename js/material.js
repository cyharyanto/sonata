// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: the product's own material.
   Everything here was written for this page: the example piece, the library clips and the starter ways of asking. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Material = api;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const example = {
  request: 'Imagine someone walking down the aisle, and there\'s a drumbeat. Then suddenly we make everyone look at the stage. The turn is at 0:22 and it all ends at 0:40. It should feel epic, yet suitable for a company event.',
  understood: 'A walk to the stage over a steady drumbeat, then at exactly 0:22 the whole room turns at once, and it finishes at 0:40. Big, but still right for a company evening.',
  did: 'I started with a marching drum on its own and let low strings creep in under it. A drum roll swells into 0:22, where a cymbal, a kettledrum, the strings and a trumpet all arrive together. The trumpet then carries a bright tune to a firm ending at 0:40.',
  plan: {
    title: 'Awards night: the walk and the turn',
    purpose: 'A company awards night. Epic, yet suitable for a company event.',
    key: 'D major', meter: [4, 4], endAt: 40,
    parts: [
      { id: 'tune', name: 'Trumpet', role: 'tune', gm: 56, drums: false, vol: 104, pan: 70 },
      { id: 'strings', name: 'Strings', role: 'harmony', gm: 48, drums: false, vol: 92, pan: 52 },
      { id: 'bass', name: 'Double bass', role: 'bass', gm: 43, drums: false, vol: 100, pan: 64 },
      { id: 'timp', name: 'Kettledrum', role: 'colour', gm: 47, drums: false, vol: 100, pan: 44 },
      { id: 'drums', name: 'Drums', role: 'rhythm', gm: 0, drums: true, vol: 100, pan: 64 }
    ],
    sections: [
      { id: 's1', name: 'The walk', story: 'Someone walks down the aisle to a drumbeat.', bars: 8, bpm: 87, at: 0, sudden: false },
      { id: 's2', name: 'Everyone looks at the stage', story: 'Suddenly the whole room turns to the stage.', bars: 8, bpm: 107, at: 22, sudden: true }
    ]
  },
  notes: [
    'tune 9: 1:D5:1.5:112 2.5:D5:.5:98 3:F#5:1:104 4:A5:1:110',
    'tune 10: 1:G5:1.5:108 2.5:F#5:.5:96 3:E5:1:100 4:D5:1:98',
    'tune 11: =9',
    'tune 12: 1:A5:2:112 3:E5:1:100 4:C#5:1:98',
    'tune 13: 1:B4:1:98 2:D5:1:100 3:G5:1.5:108 4.5:G5:.5:98',
    'tune 14: 1:F#5:1.5:108 2.5:E5:.5:98 3:D5:1:100 4:F#5:1:104',
    'tune 15: 1:E5:1.5:106 2.5:E5:.5:100 3:G5:1:108 4:A5:1:114',
    'tune 16: 1:D5:2.5:118 4:D5:1:124',
    'strings 3-4: 1:D3+A3+F4:4:48',
    'strings 5-6: 1:D3+Bb3+F4:4:54',
    'strings 7: 1:E3+A3+C#4:4:60',
    'strings 8: 1:E3+G3+C#4:2:66 3:E3+G3+C#4+E4:2:78',
    'strings 9: 1:A3+D4+F#4:2:96 3:A3+D4+F#4:2:88',
    'strings 10: 1:B3+D4+G4:2:90 3:B3+D4+G4:2:86',
    'strings 11: =9',
    'strings 12: 1:A3+C#4+E4:2:92 3:A3+C#4+E4:2:88',
    'strings 13: 1:G3+B3+D4:2:94 3:G3+B3+D4:2:90',
    'strings 14: 1:A3+D4+F#4:2:92 3:A3+D4+F#4:2:90',
    'strings 15: 1:A3+C#4+E4:2:94 3:A3+C#4+G4:2:102',
    'strings 16: 1:A3+D4+F#4:2.5:110 4:A3+D4+F#4:1:118',
    'bass 3-4: 1:D2:.5:66 2:D2:.5:58 3:D2:.5:64 4:D2:.5:58',
    'bass 5-6: 1:Bb1:.5:68 2:Bb1:.5:60 3:Bb1:.5:66 4:Bb1:.5:60',
    'bass 7: 1:A1:.5:72 2:A1:.5:64 3:A1:.5:72 4:A1:.5:66',
    'bass 8: 1:A1:.5:76 2:A1:.5:70 3:A1:.5:80 4:A1:.5:86 4.5:A1:.5:92',
    'bass 9: 1:D2:2:104 3:D2:1:94 4:A1:1:92',
    'bass 10: 1:G1:2:98 3:G1:1:92 4:B1:1:92',
    'bass 11: 1:D2:2:100 3:D2:1:94 4:F#2:1:94',
    'bass 12: 1:A1:2:100 3:A1:1:94 4:C#2:1:94',
    'bass 13: 1:G1:2:102 3:G1:2:96',
    'bass 14: 1:F#2:2:100 3:F#2:1:94 4:G2:1:96',
    'bass 15: 1:A2:2:104 3:A1:2:108',
    'bass 16: 1:D2:2.5:114 4:D2:1:120',
    'timp 7: 1:A2:1:46 3:A2:1:54',
    'timp 8: 1:A2:.5:56 1.5:A2:.5:60 2:A2:.5:66 2.5:A2:.5:72 3:A2:.5:80 3.5:A2:.5:90 4:A2:.5:100 4.5:A2:.5:110',
    'timp 9: 1:D3:2:122',
    'timp 12: 1:A2:1:96 4:A2:.5:90 4.5:A2:.5:98',
    'timp 13: 1:D3:2:108',
    'timp 15: 1:A2:.5:84 1.5:A2:.5:88 2:A2:.5:92 2.5:A2:.5:96 3:A2:.5:102 3.5:A2:.5:108 4:A2:.5:114 4.5:A2:.5:120',
    'timp 16: 1:D3:2.5:124 4:D3:1:127',
    'drums 1-2: 1:snare:.25:64 1.75:snare:.25:38 2:snare:.25:56 2.5:snare:.25:40 3:snare:.25:64 3.75:snare:.25:38 4:snare:.25:56 4.5:snare:.25:40 4.75:snare:.25:44',
    'drums 3-6: 1:kick:.25:70 1:snare:.25:68 1.75:snare:.25:40 2:snare:.25:60 2.5:snare:.25:42 3:kick:.25:66 3:snare:.25:68 3.75:snare:.25:40 4:snare:.25:60 4.5:snare:.25:42 4.75:snare:.25:46',
    'drums 7: 1:kick:.25:76 1:snare:.25:74 1.75:snare:.25:46 2:snare:.25:66 2.5:snare:.25:48 3:kick:.25:74 3:snare:.25:76 3.75:snare:.25:50 4:snare:.25:70 4.5:snare:.25:54 4.75:snare:.25:58',
    'drums 8: 1:kick:.25:80 1:snare:.25:78 1.5:snare:.25:56 2:snare:.25:72 2.5:snare:.25:60 3:snare:.25:64 3.25:snare:.25:68 3.5:snare:.25:74 3.75:snare:.25:80 4:snare:.25:88 4.25:snare:.25:96 4.5:snare:.25:104 4.75:snare:.25:112',
    'drums 9: 1:crash:2:124 1:kick:.25:120 1.5:hat:.25:60 2:snare:.25:104 2.5:hat:.25:60 3:kick:.25:108 3.5:kick:.25:86 4:snare:.25:106 4.5:hat:.25:64',
    'drums 10-12: 1:kick:.25:108 1:hat:.25:66 1.5:hat:.25:54 2:snare:.25:102 2.5:hat:.25:56 3:kick:.25:106 3.5:kick:.25:84 4:snare:.25:104 4.5:hat:.25:58',
    'drums 13: =9',
    'drums 14: =10',
    'drums 15: 1:kick:.25:110 1:hat:.25:66 2:snare:.25:104 2.5:snare:.25:70 3:kick:.25:108 3:tomhi:.25:96 3.5:tomhi:.25:100 4:tommid:.25:106 4.5:tomlo:.25:112',
    'drums 16: 1:crash:2.5:126 1:kick:.25:122 4:crash:1:127 4:kick:.25:126 4:snare:.25:120'
  ].join('\n')
};

/* Library clips, all in 4/4 and written around C so they are easy to move. */
const clips = [
  { id: 'march', name: 'Marching drumbeat', about: 'A steady walking beat on a snare drum.', bars: 2, bpm: 92, key: null,
    parts: [{ id: 'drums', name: 'Drums', role: 'rhythm', gm: 0, drums: true }],
    notes: 'drums 1: 1:kick:.25:84 1:snare:.25:78 1.75:snare:.25:44 2:snare:.25:68 2.5:snare:.25:46 3:kick:.25:80 3:snare:.25:78 3.75:snare:.25:44 4:snare:.25:68 4.5:snare:.25:50 4.75:snare:.25:54\ndrums 2: 1:kick:.25:84 1:snare:.25:78 1.5:snare:.25:50 2:snare:.25:70 2.5:snare:.25:48 3:kick:.25:80 3:snare:.25:76 3.25:snare:.25:50 3.5:snare:.25:56 3.75:snare:.25:62 4:snare:.25:74 4.5:snare:.25:60 4.75:snare:.25:66' },
  { id: 'arrival', name: 'Big arrival', about: 'Everything lands at once: a cymbal, low notes and a bright brass chord that holds.', bars: 2, bpm: 104, key: 'C major',
    parts: [{ id: 'brass', name: 'Brass', role: 'harmony', gm: 61, drums: false }, { id: 'low', name: 'Double bass', role: 'bass', gm: 43, drums: false }, { id: 'drums', name: 'Drums', role: 'rhythm', gm: 0, drums: true }],
    notes: 'brass 1: 1:G3+C4+E4+G4:3:112 4:G3+C4+E4+G4:1:104\nbrass 2: 1:G3+C4+E4+C5:4:116\nlow 1: 1:C2:3:108 4:G1:1:98\nlow 2: 1:C2:4:110\ndrums 1: 1:crash:2:124 1:kick:.25:120 3:kick:.25:96 4:snare:.25:100 4.5:snare:.25:104\ndrums 2: 1:crash:2:120 1:kick:.25:118' },
  { id: 'lullaby', name: 'Music-box lullaby', about: 'A gentle rocking pattern, soft enough for a sleepy scene.', bars: 4, bpm: 84, key: 'C major',
    parts: [{ id: 'box', name: 'Music box', role: 'tune', gm: 10, drums: false }],
    notes: 'box 1: 1:C5:.5:70 1.5:E5:.5:62 2:G5:.5:66 2.5:E5:.5:60 3:C6:1:72 4:G5:1:64\nbox 2: 1:A4:.5:68 1.5:C5:.5:60 2:E5:.5:64 2.5:C5:.5:58 3:A5:1:70 4:E5:1:62\nbox 3: 1:F4:.5:68 1.5:A4:.5:60 2:C5:.5:64 2.5:A4:.5:58 3:F5:1:70 4:C5:1:62\nbox 4: 1:G4:.5:66 1.5:B4:.5:60 2:D5:.5:64 2.5:B4:.5:58 3:G5:2:68' },
  { id: 'pulse', name: 'Bright product pulse', about: 'A light, modern pattern that keeps a short video moving.', bars: 2, bpm: 112, key: 'C major',
    parts: [{ id: 'pulse', name: 'Marimba', role: 'colour', gm: 12, drums: false }, { id: 'low', name: 'Synth bass', role: 'bass', gm: 38, drums: false }, { id: 'drums', name: 'Drums', role: 'rhythm', gm: 0, drums: true }],
    notes: 'pulse 1: 1:E4:.25:84 1.5:G4:.25:70 2:C5:.25:80 2.5:G4:.25:68 3:E4:.25:82 3.5:G4:.25:70 4:D5:.25:80 4.5:G4:.25:68\npulse 2: 1:F4:.25:84 1.5:A4:.25:70 2:C5:.25:80 2.5:A4:.25:68 3:F4:.25:82 3.5:A4:.25:70 4:E5:.25:82 4.5:C5:.25:70\nlow 1: 1:C2:.75:92 2.5:C2:.5:80 3:C2:.75:90 4.5:G1:.5:80\nlow 2: 1:F1:.75:92 2.5:F1:.5:80 3:F1:.75:90 4.5:G1:.5:84\ndrums 1-2: 1:kick:.25:96 1.5:hat:.25:56 2:clap:.25:84 2.5:hat:.25:56 3:kick:.25:92 3.5:hat:.25:58 4:clap:.25:86 4.5:hat:.25:60' },
  { id: 'tiptoe', name: 'Playful tiptoe', about: 'Plucked strings creeping about, with a wood block for mischief.', bars: 2, bpm: 100, key: 'C major',
    parts: [{ id: 'pizz', name: 'Plucked strings', role: 'tune', gm: 45, drums: false }, { id: 'drums', name: 'Wood block', role: 'rhythm', gm: 0, drums: true }],
    notes: 'pizz 1: 1:C4:.25:72 1.5:E4:.25:64 2:G4:.25:70 3:A4:.25:74 3.5:G4:.25:64 4:E4:.25:68\npizz 2: 1:D4:.25:72 1.5:F4:.25:64 2:A4:.25:70 3:B4:.25:76 4:G4:.5:70\ndrums 1-2: 2.5:wood:.25:60 4.5:wood:.25:66' },
  { id: 'landing', name: 'An ending that lands', about: 'Three chords that come home and stop together.', bars: 2, bpm: 96, key: 'C major',
    parts: [{ id: 'strings', name: 'Strings', role: 'harmony', gm: 48, drums: false }, { id: 'low', name: 'Double bass', role: 'bass', gm: 43, drums: false }],
    notes: 'strings 1: 1:A3+C4+F4:2:84 3:B3+D4+G4:2:92\nstrings 2: 1:G3+C4+E4:3:104 4:G3+C4+E4:1:112\nlow 1: 1:F2:2:88 3:G2:2:94\nlow 2: 1:C2:3:104 4:C2:1:112' }
];

/* Starter ways of asking. "kind" names the sort of request; all four sorts work. */
const phrases = [
  { id: 'scene', kind: 'A scene', text: 'Someone tiptoes into a dark room, then the lights snap on and everybody shouts "surprise".' },
  { id: 'feeling', kind: 'A feeling', text: 'Make this feel more epic, yet still suitable for a company event.' },
  { id: 'complaint', kind: 'A plain complaint', text: 'This feels a bit too high. Bring it down.' },
  { id: 'busy', kind: 'A plain complaint', text: 'It gets too busy before the big moment. Clear some space so the moment feels bigger.' },
  { id: 'exact', kind: 'An exact instruction', text: 'Make the chord progression I\u2013II here.', needsAim: true },
  { id: 'exact2', kind: 'An exact instruction', text: 'Double the tune an octave below on a French horn, at about two thirds of its loudness.' },
  { id: 'timing', kind: 'A change of timing', text: 'The cut moved. The big moment is three seconds earlier now. Rewrite the lead-up so it still feels unhurried.' },
  { id: 'ending', kind: 'A finish', text: 'Give it an ending that lands, then stops.' },
  { id: 'think', kind: 'Thinking first', text: 'Before you change anything: how would you make the opening calmer without losing the drumbeat?', talk: true }
];

const stories = [
  { label: 'An awards night', story: 'Someone walks down the aisle to a drumbeat. Then suddenly everyone looks at the stage.', purpose: 'A company awards night. Epic, yet suitable for a company event.', moments: [{ at: '0:22', what: 'Everyone looks at the stage', sudden: true }], endAt: '0:40' },
  { label: 'A school play', story: 'A sleepy forest wakes up. Small animals peek out one by one, then they all dance together.', purpose: 'A children\'s school play. Light, easy to follow, never scary.', moments: [{ at: '0:18', what: 'They all dance together', sudden: false }], endAt: '0:45' },
  { label: 'A product video', story: 'A tidy desk, a box slides into view, the lid lifts and the product is revealed. Finish on the logo.', purpose: 'A short product video for a small business. Bright, modern, confident.', moments: [{ at: '0:12', what: 'The product is revealed', sudden: true }, { at: '0:26', what: 'The logo', sudden: false }], endAt: '0:30' },
  { label: 'Just an idea', story: 'A cat stalks a butterfly across a sunny garden, pounces, misses, and pretends it meant to.', purpose: '', moments: [], endAt: '' }
];

return { example: example, clips: clips, phrases: phrases, stories: stories };
});
