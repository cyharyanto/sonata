// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: what is sent to the AI model and how its reply is read.
   The model is memory-less, so every request carries the whole piece and the conversation so far. */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./core.js') : root.Core);
  if (node) module.exports = api; else root.AI = api;
})(typeof self !== 'undefined' ? self : this, function (Core) {
'use strict';

const MENU = [0, 4, 6, 8, 9, 10, 11, 12, 13, 14, 19, 21, 24, 25, 27, 32, 33, 38, 40, 41, 42, 43, 45, 46, 47, 48, 52, 56, 57, 58, 60, 61, 65, 66, 68, 70, 71, 72, 73, 74, 79, 80, 81, 88, 89, 105, 108, 114, 116];

function instrumentMenu() {
  return MENU.map(gm => { const r = Core.rangeFor(gm); return gm + ' ' + Core.GM[gm] + ' ' + Core.pitchName(r[0]) + '-' + Core.pitchName(r[1]); }).join('; ');
}

const STANDARD = [
  'THE STANDARD (what a competent arranger would hand over)',
  '- Each part does exactly one job: "tune" (the melody), "bass", "harmony" (chords or a pad), "rhythm" (drums or a repeated pattern) or "colour" (accents, answers, sparkle). Never give one part two jobs.',
  '- Keep every note inside its instrument\'s comfortable range, given in this message.',
  '- The tune must be heard above the rest: it is the highest sounding line and harmony sits below it.',
  '- Keep the low register clear: among the pitched parts only the bass line plays below C3, and no close chords sit down there. Drums and timpani are percussion and are free to play low.',
  '- Loudness (1-127) is the mix. Typical: tune 88-112, bass 78-100, harmony 48-80, rhythm 45-105, colour 55-90. Shape phrases; never write every note at one loudness.',
  '- The music keeps changing: neighbouring stretches differ in who plays, register, density or rhythm, and no part loops the same bar pattern for more than about eight bars.',
  '- A moment marked SUDDEN must happen at an instant: hold back or thin out just before it, then exactly on it at least three parts start a note together, clearly louder than what came before, with a cymbal or drum hit if drums play.',
  '- The ending must land: finish on the home note with all parts stopping together, on a last note of at least 2 beats or a clear final hit. Nothing may ring past the last bar.',
  '- Stay inside General MIDI so the file plays anywhere, and suit what the music is for.'
].join('\n');

const NOTATION = [
  'HOW NOTES ARE WRITTEN',
  'One line per part per bar:   <part id> <bar>: <note> <note> ...',
  'A note is   beat:pitch:length:loudness',
  '  beat      where it starts in the bar, counted in quarter notes from 1 (1, 2.5, 4.75)',
  '  pitch     C4 is middle C. Sharps and flats: F#3, Bb4. A chord joins pitches with +: C4+E4+G4',
  '  length    in quarter notes: 0.25, 0.5, 1, 2, 4. A note may ring into the next bar.',
  '  loudness  1 to 127',
  'Drum parts use these names in place of pitches: kick snare rim clap hat openhat pedalhat crash ride ridebell splash china tomhi tommid tomlo floor tamb shaker cowbell wood tri congahi congalo bongohi bongolo clave. Length may be left out for drums.',
  'Shorthand (use it wherever bars repeat; it keeps the reply short):',
  '  tune 5: =1          bar 5 copies bar 1 of the same part',
  '  tune 5-8: =1        bars 5 to 8 copy bars 1 to 4',
  '  tune 5: =1^+2       a copy moved up 2 semitones (^-3 moves it down 3)',
  '  drums 3-6: 1:kick 2:snare 3:kick 4:snare      one bar written once, used for each of bars 3 to 6',
  '  bass 9-10: -        silent bars. Bars you leave out are silent too.',
  'Bars are numbered through the whole piece from 1.',
  'Example:',
  '  tune 1: 1:E5:1.5:96 2.5:D5:0.5:84 3:C5:2:90',
  '  harmony 1: 1:C4+E4+G4:4:60',
  '  drums 1: 1:kick:0.25:96 2:snare:0.25:88 3:kick:0.25:92 4:snare:0.25:90'
].join('\n');

const OPS = [
  'THE OPS YOU MAY USE',
  'Each note op applies to "parts" over a range. "bars":[5,8] means bars 5 to 8 inclusive. For a finer range use "from":[bar,beat] and "to":[bar,beat], where "to" is the first beat NOT included. Leave the range out to mean the whole piece, or the whole AIM when there is one. "parts" is a list of part ids, or "all", or "pitched" (every part except drums).',
  '{"op":"transpose","parts":"pitched","semitones":-2}                      move notes up or down',
  '{"op":"loudness","parts":["tune"],"bars":[1,8],"scale":0.8}               also "set":90, "add":-10, or "ramp":[50,110] for a gradual change across the range',
  '{"op":"length","parts":["harmony"],"bars":[1,8],"scale":0.5}              shorter or longer notes; also "set":0.25 (quarter notes)',
  '{"op":"clear","parts":["drums"],"bars":[7,8]}                             remove notes',
  '{"op":"rewrite","parts":["harmony"],"bars":[5,8]}                         replace the notes there with note lines you write after the REPLY line, for exactly those parts and bars',
  '{"op":"place","clip":"<library id>","bar":9,"repeat":2,"transpose":0,"map":{"<clip part id>":"<piece part id>"},"mode":"replace"}   lay a library clip into the piece; "mode":"add" layers it over what is there',
  '{"op":"split","part":"piano","take":"below","pitch":"C4","to":{"id":"bass","name":"Double bass","role":"bass","gm":43}}   move notes out of a part that does several jobs into a new part, each note unchanged. "take" is "below" or "above" a pitch, or "top" / "bottom" (the highest / lowest note at each start; add "pitch" to move it only when it is at or above / below that pitch)',
  '{"op":"instrument","part":"tune","gm":73,"name":"Flute"}                  change the sound of a whole part (add "role" to change its job)',
  '{"op":"mix","part":"harmony","vol":80,"pan":40}                           part volume 0-127 and left-right position 0-127 (64 is the middle)',
  '{"op":"addPart","id":"bells","name":"Glockenspiel","role":"colour","gm":9,"drums":false}   then rewrite to give it notes',
  '{"op":"removePart","part":"bells"}',
  '{"op":"mark","time":30,"name":"...","story":"...","sudden":false}        name a moment, at a clock time in seconds or at "at":[bar,beat]. It changes no note and no timing. Add "fixed":true to hold it at its present clock time, or "pin":28 to make it land at a different clock time by changing the speed before it (only when the person asks for the timing to change)',
  '{"op":"unmark","section":"m3"}                                            take a moment away',
  '{"op":"describe","section":"s1","name":"...","story":"...","sudden":false}   rename a stretch or say what happens in it',
  '{"op":"speed","section":"s1","bpm":88}                                    change the speed of a stretch whose time is not fixed',
  '{"op":"resize","section":"s2","bars":10}                                  make a stretch longer (silent bars are added at its end) or shorter (its last bars go); also "beats"; 0 removes it',
  '{"op":"addSection","after":"s2","id":"s3","name":"...","story":"...","bars":4,"bpm":100}   "after" may also be "start" or "end"',
  '{"op":"meta","title":"...","key":"D major"}',
  'Order: mark, speed, resize and addSection run first; split, addPart and the like next; note ops last. Bar numbers in note ops and in your note lines use the layout after the earlier ops. When a stretch\'s time is fixed, the page sets its speed from its length, so choose bars = seconds x bpm / 60 / beats per bar.'
].join('\n');

function partsBlock(snap) {
  return snap.parts.map(p => {
    const r = Core.rangeFor(p.gm);
    return p.id + ' | ' + p.name + ' | ' + p.role + ' | ' + (p.drums ? 'drum kit' : 'gm ' + p.gm + ' ' + Core.GM[p.gm] + ' | range ' + Core.pitchName(r[0]) + '-' + Core.pitchName(r[1])) +
      (p.ctl && p.ctl.length ? ' | also carries ' + p.ctl.length + ' control notes from the original file (not music, not shown here, kept by the page)' : '');
  }).join('\n');
}
function posWords(L, t) {
  if (t >= L.totalTicks) return 'the end';
  const p = Core.tickToPos(L, t);
  return 'bar ' + p.bar + ' beat ' + Core.fmtNum(p.beat);
}
function sectionsBlock(snap) {
  const L = Core.computeLayout(snap);
  return snap.sections.map((s, i) => {
    const o = L.secs[i];
    const fixed = Core.isTimeFixed(snap, i);
    return s.id + ' | ' + posWords(L, o.t0) + ' to ' + posWords(L, o.t1) + ' | ' + Core.fmtTime(o.us0 / 1e6, 1) + ' to ' + Core.fmtTime(o.us1 / 1e6, 1) + ' | ' + Core.fmtNum(Math.round(o.bpm * 10) / 10) + ' bpm, ' + (fixed ? 'time fixed' : 'speed may change') +
      ' | ' + (s.name ? '"' + s.name + '"' : '(unnamed)') + (s.story ? ': ' + s.story : '') + (i > 0 && s.pin != null ? ' | this start is FIXED at ' + Core.fmtNum(s.pin) + 's' : '') + (s.sudden ? ' | SUDDEN' : '');
  }).join('\n');
}
function timingLine(snap) {
  const fixed = [];
  snap.sections.forEach((s, i) => { if (i > 0 && s.pin != null) fixed.push('"' + Core.secLabel(snap, i) + '" at ' + Core.fmtNum(s.pin) + 's'); });
  if (snap.endPin != null) fixed.push('the end at ' + Core.fmtNum(snap.endPin) + 's');
  return fixed.length ? 'TIMING: fixed to the clock: ' + fixed.join(', ') + '. Everything else may change speed or length.'
    : 'TIMING: nothing is fixed to the clock. You may change speeds and lengths when the request calls for it.';
}
function pieceBlock(snap) {
  const L = Core.computeLayout(snap);
  const total = Core.countNotes(snap);
  let notes = Core.serializeNotes(snap);
  if (notes.length > 90000) notes = notes.slice(0, 90000) + '\n(the rest is left out to save space)';
  return [
    'THE PIECE: "' + snap.title + '"',
    'WHAT IT IS FOR: ' + (snap.purpose || 'not stated yet'),
    'KEY: ' + (snap.key || 'not named') + '   METER: ' + Core.meterText(snap) + '   LENGTH: ' + L.totalBars + ' bars, ' + Core.fmtTime(L.totalSec, 1) + ', ' + total + ' notes',
    timingLine(snap),
    'PARTS (id | instrument as the person sees it | job | sound | comfortable range)',
    partsBlock(snap),
    'STRETCHES AND MOMENTS (id | where | clock time | speed | name: what happens). A named start is a moment in the person\'s story.',
    sectionsBlock(snap),
    'THE NOTES AS THEY ARE NOW',
    notes || '(no notes yet)'
  ].join('\n');
}

function libraryBlock(clips, attach, composing) {
  if (!clips || !clips.length) return '';
  const lines = [composing ? 'LIBRARY (music you may draw on)' : 'LIBRARY (music you may draw on with the "place" op, or take ideas from). Use a clip only where it truly suits the request; never use one as a stand-in for writing what the request needs.'];
  let budget = 9000;
  const order = clips.slice().sort((a, b) => (attach.indexOf(b.id) >= 0) - (attach.indexOf(a.id) >= 0) || (b.mine ? 1 : 0) - (a.mine ? 1 : 0));
  for (const c of order) {
    const head = 'clip "' + c.id + '": ' + c.name + (c.mine ? ' (kept by the person)' : ' (built in)') + '. ' + (c.about ? c.about + ' ' : '') + c.bars + (c.bars === 1 ? ' bar' : ' bars') + (c.key ? ', written in ' + c.key : '') + '. Parts: ' + c.parts.map(p => p.id + ' (' + p.role + ', ' + (p.drums ? 'drum kit' : p.name) + ')').join(', ') + '.';
    const body = Core.serializeNotes(Core.clipSnap(c));
    if (budget - head.length - body.length < 0 && attach.indexOf(c.id) < 0) { lines.push(head + ' (notes left out to save space)'); continue; }
    budget -= head.length + body.length;
    lines.push(head); lines.push(body.split('\n').map(l => '  ' + l).join('\n'));
  }
  if (attach.length) lines.push('ATTACHED TO THIS REQUEST BY THE PERSON: ' + attach.map(a => '"' + a + '"').join(', ') + '. Use what they attached.');
  return lines.join('\n');
}
function vocabBlock(vocab) {
  if (!vocab || !vocab.length) return '';
  return 'THIS PERSON\'S KEPT WAYS OF ASKING (their words, and what they turned out to mean)\n' + vocab.slice(0, 8).map(v => '"' + Core.cleanText(v.text, 200) + '"' + (v.led ? ' led to: ' + Core.cleanText(v.led, 200) : '')).join('\n');
}

function aimLine(snap, aim) {
  if (!aim) return 'AIM: none. The person is speaking about the whole piece; work out from their words where the change belongs.';
  const L = Core.computeLayout(snap);
  const names = aim.parts.join(', ');
  return 'AIM (set by the person; no note outside it may change): parts ' + names + '; from ' + posWords(L, aim.t0) + ' up to, not including, ' + posWords(L, aim.t1) + ' (' + Core.fmtTime(Core.tickToSec(L, aim.t0), 1) + ' to ' + Core.fmtTime(Core.tickToSec(L, aim.t1), 1) + '). Ops without a range apply to exactly this aim.' +
    (aim.allParts ? ' The aim covers every part, so you may also add a new part (addPart); its notes must lie inside this stretch.' : ' You cannot add a part or change a whole part\'s sound under this aim.');
}

function composePrompt(o) {
  const out = [];
  out.push('You are the arranger inside a page called "Sonata". A person describes what should happen, in whatever words they have, and you write short instrumental music as written notes that fits their story. A professional musician may pick it up and finish it later, so write cleanly. Decide every musical question yourself; do not ask anything.');
  out.push('THE PERSON\'S STORY\n"""' + o.story + '"""');
  out.push('WHAT THE MUSIC IS FOR\n' + (o.purpose ? o.purpose : 'Not stated. Infer it from the story and say it in PLAN.purpose.'));
  const ms = (o.moments || []).filter(m => m.at != null).sort((a, b) => a.at - b.at);
  if (ms.length || o.endAt != null) {
    const lines = ['MOMENTS WITH A FIXED CLOCK TIME (seconds from the start)', '0  the music starts'];
    ms.forEach(m => { if (m.at > 0) lines.push(Core.fmtNum(m.at) + '  ' + (m.what || 'a moment') + (m.sudden ? '  SUDDEN' : '')); });
    if (o.endAt != null) lines.push(Core.fmtNum(o.endAt) + '  the music ends');
    lines.push('Each of these must be the first beat of a section ("at" in the plan).' + (o.endAt != null ? ' Put the end time in "endAt".' : ''));
    out.push(lines.join('\n'));
  } else {
    out.push('MOMENTS WITH A FIXED CLOCK TIME\nNone were given as a list. If the story itself states times, honour them the same way: each timed moment is the first beat of a section. Otherwise choose a length that suits the story, between 20 and 60 seconds unless they asked for something else or the story needs more.');
  }
  out.push('FITTING REAL TIME\nThe page sets the exact speed so each fixed moment lands on the first beat of its section. You choose a whole number of bars for each section so the speed stays close to what you intend: bars = seconds x bpm / 60 / beats per bar, rounded to a whole number. Give that bar count and the bpm you intend. Give every section a short name that tells its part of the story.');
  if (o.like) out.push('MAKE IT BELONG WITH THIS EARLIER PIECE BY THE SAME PERSON\nKeep the same family of instruments and the same key unless the story needs otherwise, and echo its main idea so the two sound like they belong together.\n' + o.like);
  const lib = libraryBlock(o.clips || [], o.attach || [], true);
  if (lib) out.push(lib + '\nYou may copy from these clips by writing their notes into your own lines (transposed to your key as needed), where they truly suit.');
  const vb = vocabBlock(o.vocab);
  if (vb) out.push(vb);
  out.push(STANDARD + '\n- Use 3 to 6 parts. Keep the reply compact: use the copy shorthand for repeated bars.');
  out.push('INSTRUMENTS (General MIDI number, name, comfortable range)\n' + instrumentMenu());
  out.push(NOTATION);
  out.push([
    'YOUR REPLY has exactly this shape. No markdown, no commentary, nothing else.',
    'PLAN {one line of JSON}',
    '<note lines, part by part, each part\'s bars in order>',
    'DONE {one line of JSON}',
    '',
    'PLAN is {"title": a short title, "purpose": what the music is for, "understood": one or two sentences saying what you understood, "key": "D major", "meter": [4,4], "parts": [{"id":"tune","name":"Trumpet","role":"tune","gm":56,"drums":false}], "sections": [{"id":"s1","name": a short plain name,"story": what happens here,"bars":8,"bpm":96,"at":0,"sudden":false}], "endAt": seconds or null}',
    '- Part ids are short lowercase words. "role" is one of tune, bass, harmony, rhythm, colour. A drum kit has "drums": true.',
    '- "at" is the fixed clock time in seconds when a section must begin, or null when none was given. The first section begins at 0.',
    'DONE is {"did": up to four sentences on what you wrote, "shortfalls": [each place this falls short of the standard, said plainly; [] when there is none]}',
    '- "understood" and "did" are written in the person\'s own language and vocabulary' + (o.view === 'musician' ? '. This person reads music: be precise and use musical terms.' : ': plain words only, no musical jargon unless they used it, times in seconds.')
  ].join('\n'));
  return out.join('\n\n');
}

function requestPrompt(o) {
  const out = [];
  out.push('You are the arranger inside a page called "Sonata". A person directs you in their own words and you change written notes. A professional musician may finish the music later. You have no memory: everything you know is in this message.');
  out.push(pieceBlock(o.snap));
  if (o.earlier && o.earlier.length) out.push('EARLIER IN THIS PIECE (oldest first)\n' + o.earlier.join('\n'));
  const vb = vocabBlock(o.vocab);
  if (vb) out.push(vb);
  const lib = libraryBlock(o.clips || [], o.attach || []);
  if (lib) out.push(lib);
  out.push('VIEW: ' + (o.view === 'musician' ? 'musician' : 'plain') + '\nMODE: ' + (o.mode === 'talk' ? 'talk' : 'do') + '\n' + aimLine(o.snap, o.aim));
  out.push('THE PERSON SAYS\n"""' + o.text + '"""');
  out.push([
    'HOW TO ANSWER',
    '1. Work out what the person wants. They may give a scene, a feeling, a plain complaint or an exact musical instruction. All four are welcome.',
    '2. MODE do: carry it out now ("kind":"change"). When the amount is left open ("a bit", "more", "too high"), choose a moderate amount that will be clearly heard and say what you chose, so they can steer by listening.',
    '   Ask instead ("kind":"question") in two cases only. First, when the answer would change the music and no reasonable attempt exists. Second, when the request depends on WHERE something in their story happens (a line of a song, a cut in a video, "when the balloon pops") and that place is neither a named moment above nor given in their words: you cannot hear a story in the notes, so ask where it is instead of guessing. Ask one question, offer 2 or 3 answers of under ten words each, and never ask something only a musician could answer unless the person used musical terms themselves.',
    '   If they only ask about the music or want your opinion, answer with "kind":"talk" and change nothing.',
    '3. MODE talk: the music must stay exactly as it is. Reply with "kind":"talk". Talk the idea through briefly in "say". When there is something concrete to carry out, put it in "plan" as one self-contained instruction in the person\'s vocabulary. Never include ops.',
    '4. AIM: when the person has aimed, change notes only inside the aim. The page enforces this and discards anything outside. If a good result needs a change elsewhere, do not make it; name it in "followups" instead.',
    '   When everything the person asks for lies outside the aim, change nothing: reply with "kind":"talk", say in one sentence that their aim covers something else, and add "outsideAim":true. The page then offers to drop the aim and send the request again.',
    '5. FACTS ABOUT THE STORY: when the person tells you where or when something happens in the music as it is ("the chorus comes in at 0:30", "the balloon pops on the high note in bar 15"), that is information, not a request to change notes. Record it with a mark op, change nothing else, and say you marked it. Move or rewrite music only when they ask for something to happen at a different time or in a different way.',
    '6. HOW MUCH TO CHANGE. A fix or a detail: change as little as the request needs; prefer the exact ops (transpose, loudness, length, instrument, speed) to rewriting; rewrite only the bars that need new notes and keep everything that was already right.',
    '   A new version, style or arrangement of the whole piece with no aim ("make it epic", "turn it into gamelan", "full orchestra"): arrange it properly. Keep the tune\'s notes as they are unless asked otherwise, then give the style what it needs: separate a part that does several jobs (split), add the instruments the style calls for, write a real bass line and percussion that suits, and let the music build and change. Swapping instrument sounds alone is not a new version.',
    '7. What the music is for holds until the person says otherwise. When they state it or change it, put the new wording in "purpose".',
    '8. After your change the music must still meet the standard below. Where it falls short, say so in "shortfalls".',
    '9. "understood" and "did" are written in the person\'s own language and vocabulary, "did" in at most four sentences. Speak of each part by its instrument name as the person sees it, never by its id. VIEW plain: plain words only. Avoid transpose, semitone, octave, velocity, tempo, bpm, bar, chord, key and similar unless the person used them; say "lower", "louder", "faster", "the tune", "the drums", and give times in seconds. VIEW musician: be precise and use musical terms.'
  ].join('\n'));
  out.push(STANDARD);
  out.push(OPS);
  out.push('INSTRUMENTS (General MIDI number, name, comfortable range)\n' + instrumentMenu());
  out.push(NOTATION);
  out.push([
    'YOUR REPLY has exactly this shape. No markdown, nothing else.',
    'REPLY {one line of JSON}',
    '<note lines, only when you used a rewrite op>',
    '',
    'For a change:   {"kind":"change","understood":"...","did":"...","ops":[...],"followups":["..."],"shortfalls":["..."],"purpose":"..."}',
    'For a question: {"kind":"question","understood":"...","question":"...","options":["...","..."]}',
    'For talk:       {"kind":"talk","say":"...","plan":"..."}   (add "outsideAim":true only in the case described under AIM)',
    'Leave out fields you do not need. "followups" holds at most two next requests the person might make, written as they would say them.'
  ].join('\n'));
  return out.join('\n\n');
}

/* ---------- reading the reply ---------- */

function extractJson(text, start) {
  const i = text.indexOf('{', start);
  if (i < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let k = i; k < text.length; k++) {
    const c = text[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try { return { value: JSON.parse(text.slice(i, k + 1)), end: k + 1 }; } catch (e) { return { value: null, end: k + 1, bad: true }; }
      }
    }
  }
  return null;   // not finished yet
}

/* word: 'PLAN' or 'REPLY'. Returns { head, body, done, complete } and tolerates a reply that is still streaming. */
function parseReply(text, word) {
  const t = String(text || '');
  const m = new RegExp('(^|\\n)[ \\t>*`]*' + word + '\\b').exec(t);
  let from = m ? m.index + m[0].length : -1;
  if (from < 0) { const b = t.indexOf('{'); if (b >= 0 && b < 60) from = b; }
  if (from < 0) return { head: null, body: '', done: null, complete: false };
  const h = extractJson(t, from);
  if (!h) return { head: null, body: '', done: null, complete: false };
  let body = t.slice(h.end), done = null;
  const dm = /(^|\n)[ \t>*`]*DONE\b/.exec(body);
  if (dm) {
    const d = extractJson(body, dm.index + dm[0].length);
    if (d && d.value) done = d.value;
    body = body.slice(0, dm.index);
  }
  return { head: h.value, body: body, done: done, complete: !!dm, bad: !!h.bad };
}

function strList(x, max, each) {
  if (!Array.isArray(x)) return [];
  return x.filter(s => typeof s === 'string' && s.trim()).slice(0, max).map(s => Core.cleanText(s, each || 240));
}

return { composePrompt, requestPrompt, parseReply, extractJson, instrumentMenu, pieceBlock, strList, STANDARD, NOTATION, OPS };
});
