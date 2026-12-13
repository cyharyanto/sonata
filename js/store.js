// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: where a person's work is kept.
   Work is kept in this browser's localStorage. init(db, user) also accepts a per-user document store
   (documents at data/users/<their id>/...) so work can follow a person to another device; the page
   as published passes none, so it runs in local mode. */
(function (root) {
'use strict';
const Core = root.Core;
const LS = 'tysm1:';
const S = { mode: 'local', why: 'starting', uid: null, db: null, stored: {}, lastError: null };
const queues = {};

/* The copy in this browser is filed under the person's id, so two people who share a browser never see each other's work. */
function lsKey(k) { return LS + (S.uid ? S.uid + ':' : '') + k; }
function lsGet(k) { try { const v = root.localStorage.getItem(lsKey(k)); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function lsSet(k, v) { try { root.localStorage.setItem(lsKey(k), JSON.stringify(v)); return true; } catch (e) { return false; } }
function lsDel(k) { try { root.localStorage.removeItem(lsKey(k)); if (S.uid) root.localStorage.removeItem(LS + k); } catch (e) { /* nothing to remove */ } }
/* The first version of the page filed the browser copy under no name. Such a copy is taken over once, then removed. */
function adopt(k) {
  if (!S.uid) return null;
  try {
    const raw = root.localStorage.getItem(LS + k);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (lsSet(k, v)) root.localStorage.removeItem(LS + k);
    return v;
  } catch (e) { return null; }
}
function timeout(p, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej({ code: 'timeout', message: 'timed out' }), ms);
    Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
  });
}

async function init(db, user) {
  S.db = null; S.uid = null;
  if (db && user) { try { S.uid = await timeout(user.id(), 8000); } catch (e) { S.uid = null; } }
  if (db && S.uid) { S.db = db; S.mode = 'db'; S.why = ''; }
  else { S.mode = 'local'; S.why = db ? 'noid' : 'nodb'; }
  return S.mode;
}
function ref(name) { return S.db.doc('data/users/' + S.uid + '/' + name); }
function refused(e) {
  // A viewer who may only look cannot write, even to their own area. Stay local for the rest of the visit.
  if (e && (e.code === 'invalid_argument' || e.code === 'revoked' || e.code === 'not_granted' || e.code === 'capability_disabled' || e.code === 'capability_removed')) { S.mode = 'local'; S.why = 'readonly'; }
  S.lastError = e || null;
}

async function readDoc(name) {
  let local = lsGet(name);
  // a piece is asked for by an id from the person's own list, so an unnamed copy of it is theirs;
  // the list and the library are taken over only when this person has none in the store
  if (local == null && /^p_/.test(name)) local = adopt(name);
  if (S.mode !== 'db') return local != null ? local : adopt(name);
  try {
    const snap = await timeout(ref(name).get(), 10000);
    const remote = snap && snap.exists ? JSON.parse(JSON.stringify(snap.data())) : null;
    if (!remote && local == null) local = adopt(name);
    if (remote && local && (local.updated || 0) > (remote.updated || 0)) return local;   // a save that never reached the store
    return remote || local;
  } catch (e) { S.lastError = e; return local; }
}

function writeDoc(name, data, localOnly) {
  const localOk = lsSet(name, data);
  if (S.mode !== 'db' || localOnly) return Promise.resolve({ where: localOk ? 'local' : 'none', ok: localOk });
  const run = () => {
    if (S.mode !== 'db') return { where: localOk ? 'local' : 'none', ok: localOk };
    return timeout(ref(name).set(JSON.parse(JSON.stringify(data))), 20000).then(() => ({ where: 'db', ok: true }), e => { refused(e); return { where: localOk ? 'local' : 'none', ok: localOk, error: e }; });
  };
  const p = (queues[name] || Promise.resolve()).then(run, run);
  queues[name] = p.then(() => null, () => null);
  return p;
}

/* The list of a person's pieces. Before it is written, it is merged with the list in the store,
   so a piece made on another device (a phone, say) is not forgotten by this one. */
async function writeIndex(idx) {
  let merged = idx;
  if (S.mode === 'db') {
    try {
      const snap = await timeout(ref('index').get(), 10000);
      const r = snap && snap.exists ? snap.data() : null;
      if (r && Array.isArray(r.pieces)) {
        const gone = new Set((idx.gone || []).concat(r.gone || []));
        const by = new Map();
        r.pieces.forEach(p => { if (p && p.id && !gone.has(p.id)) by.set(p.id, JSON.parse(JSON.stringify(p))); });
        (idx.pieces || []).forEach(p => { if (gone.has(p.id)) return; const o = by.get(p.id); if (!o || (p.updated || 0) >= (o.updated || 0)) by.set(p.id, p); });
        merged = Object.assign({}, idx, { pieces: Array.from(by.values()), gone: Array.from(gone).slice(-300) });
      }
    } catch (e) { S.lastError = e; }
  }
  const res = await writeDoc('index', merged);
  return Object.assign({ index: merged }, res);
}

async function readBlobs(name, needed) {
  const local = lsGet(name + ':blobs') || adopt(name + ':blobs') || {};
  if (S.mode !== 'db') return local;
  const out = Object.assign({}, local);
  const have = new Set();
  try {
    const q = await timeout(ref(name).collection('blobs').limit(1000).get(), 12000);
    q.docs.forEach(d => { const x = d.data(); if (x && typeof x.s === 'string') { out[d.id] = x.s; have.add(d.id); } });
  } catch (e) { S.lastError = e; }
  // anything the piece needs that the list did not bring is fetched by name
  const missing = (needed || []).filter(r => out[r] == null).slice(0, 80);
  for (const r of missing) {
    try { const d = await timeout(ref(name).collection('blobs').doc(r).get(), 8000); const x = d && d.exists ? d.data() : null; if (x && typeof x.s === 'string') { out[r] = x.s; have.add(r); } } catch (e) { S.lastError = e; break; }
  }
  S.stored[name] = have;
  return out;
}

/* blobs: every note list the piece refers to. Only the ones not yet in the store are written. */
async function writeBlobs(name, blobs) {
  const localOk = lsSet(name + ':blobs', blobs);
  if (S.mode !== 'db') return { ok: localOk, where: localOk ? 'local' : 'none' };
  const have = S.stored[name] || (S.stored[name] = new Set());
  try {
    for (const r of Object.keys(blobs)) {
      if (have.has(r)) continue;
      await timeout(ref(name).collection('blobs').doc(r).set({ s: blobs[r] }), 20000);
      have.add(r);
    }
    return { ok: true, where: 'db' };
  } catch (e) { refused(e); return { ok: localOk, where: localOk ? 'local' : 'none', error: e }; }
}

async function removePiece(name) {
  lsDel(name); lsDel(name + ':blobs');
  if (S.mode !== 'db') return;
  try {
    let ids = S.stored[name] ? Array.from(S.stored[name]) : [];
    try { const q = await timeout(ref(name).collection('blobs').limit(1000).get(), 12000); ids = Array.from(new Set(ids.concat(q.docs.map(d => d.id)))); } catch (e) { /* delete what is known */ }
    for (const r of ids) await ref(name).collection('blobs').doc(r).delete();
    await ref(name).delete();
    delete S.stored[name];
  } catch (e) { refused(e); }
}

/* ---------- turning a piece into documents and back ---------- */

const refCache = new WeakMap();
function refOf(list) {
  let r = refCache.get(list);
  if (!r) { const s = Core.encodeNotes(list); r = { ref: 'n' + Core.hashStr(s), s: s }; refCache.set(list, r); }
  return r;
}
function without(o, keys) { const q = {}; for (const k in o) if (keys.indexOf(k) < 0) q[k] = o[k]; return q; }

function packSnap(snap, blobs) {
  const out = without(snap, ['parts', 'carry']);
  out.parts = snap.parts.map(p => {
    const q = without(p, ['notes', 'ctl', 'extra']);
    const r = refOf(p.notes); blobs[r.ref] = r.s; q.ref = r.ref;
    if (p.ctl && p.ctl.length) { const c = refOf(p.ctl); blobs[c.ref] = c.s; q.cref = c.ref; }
    if (p.extra && p.extra.length) { const x = refOf(p.extra); blobs[x.ref] = x.s; q.xref = x.ref; }
    return q;
  });
  if (snap.carry) { const s = JSON.stringify(snap.carry); const id = 'c' + Core.hashStr(s); blobs[id] = s; out.carryRef = id; }
  return out;
}
function snapRefs(ps) {
  const refs = [];
  (ps.parts || []).forEach(p => { refs.push(p.ref); if (p.cref) refs.push(p.cref); if (p.xref) refs.push(p.xref); });
  if (ps.carryRef) refs.push(ps.carryRef);
  return refs;
}

function pack(P) {
  let versions = P.versions.slice();
  let pruned = 0;
  // the states that lead to the present one are the last to be let go
  const keep = new Set();
  let v = versions.find(x => x.id === P.head);
  while (v) { keep.add(v.id); v = v.parent ? versions.find(x => x.id === v.parent) : null; }
  for (;;) {
    const blobs = {};
    const vs = versions.map(x => Object.assign(without(x, ['snap']), { snap: packSnap(x.snap, blobs) }));
    const head = versions.find(x => x.id === P.head) || versions[versions.length - 1];
    const doc = { v: 2, id: P.id, title: head.snap.title, purpose: head.snap.purpose || '', updated: P.updated, head: P.head, feed: (P.feed || []).slice(-160), handover: P.handover || {}, versions: vs };
    if (JSON.stringify(doc).length < 215000 || versions.length <= 2) return { doc: doc, blobs: blobs, pruned: pruned };
    let drop = versions.findIndex(x => !keep.has(x.id));
    if (drop < 0) drop = versions.findIndex(x => x.id !== P.head);
    versions.splice(drop, 1); pruned++;
  }
}

function neededRefs(doc) {
  const out = new Set();
  (doc && Array.isArray(doc.versions) ? doc.versions : []).forEach(v => { if (v && v.snap) snapRefs(v.snap).forEach(r => out.add(r)); });
  return Array.from(out);
}

function unpack(doc, blobs) {
  if (!doc || !Array.isArray(doc.versions)) return null;
  const cache = {};
  const listFor = r => cache[r] || (cache[r] = Core.sortNotes(Core.decodeNotes(blobs[r] || '')));
  const eventsFor = r => cache['x' + r] || (cache['x' + r] = Core.decodeNotes(blobs[r] || '').sort((a, b) => a[0] - b[0]));
  const versions = [];
  for (const v of doc.versions) {
    if (!v || !v.snap || !Array.isArray(v.snap.parts) || !Array.isArray(v.snap.sections)) continue;
    if (snapRefs(v.snap).some(r => blobs[r] == null)) continue;      // a state whose notes cannot be found is left out
    let carry;
    if (v.snap.carryRef) { try { carry = JSON.parse(blobs[v.snap.carryRef]); } catch (e) { carry = undefined; } }
    const snap = Object.assign(without(v.snap, ['carryRef']), {
      parts: v.snap.parts.map(p => Object.assign(without(p, ['ref', 'cref', 'xref']), { notes: listFor(p.ref), ctl: p.cref ? listFor(p.cref) : [], extra: p.xref ? eventsFor(p.xref) : [] }))
    });
    if (carry) snap.carry = carry;
    versions.push(Object.assign({}, v, { snap: Core.upgradeSnap(snap) }));
  }
  if (!versions.length) return null;
  const ids = new Set(versions.map(v => v.id));
  versions.forEach(v => { if (v.parent && !ids.has(v.parent)) v.parent = null; });
  return {
    id: doc.id, isExample: false, versions: versions, head: ids.has(doc.head) ? doc.head : versions[versions.length - 1].id,
    feed: (doc.feed || []).filter(f => f && (f.t !== 'v' || ids.has(f.id))), handover: doc.handover || { note: '' }, updated: doc.updated || 0,
    missing: doc.versions.length - versions.length
  };
}

function packLibrary(lib) {
  return { v: 2, updated: Date.now(), phrases: lib.phrases || [], clips: (lib.clips || []).map(c => Object.assign(without(c, ['parts']), { parts: c.parts.map(p => Object.assign(without(p, ['notes', 'ctl', 'extra']), { s: Core.encodeNotes(p.notes) })) })) };
}
function unpackLibrary(doc) {
  if (!doc) return { clips: [], phrases: [] };
  return {
    phrases: Array.isArray(doc.phrases) ? doc.phrases : [],
    clips: (Array.isArray(doc.clips) ? doc.clips : []).filter(c => c && Array.isArray(c.parts)).map(c => Object.assign(without(c, ['parts', 'bt']), { mine: true, ppq: c.ppq || 480, meter: c.meter || [4, 4], parts: c.parts.map(p => Object.assign(without(p, ['s']), { notes: Core.sortNotes(Core.decodeNotes(p.s || '')) })) }))
  };
}

root.Store = { state: S, init: init, readDoc: readDoc, writeDoc: writeDoc, writeIndex: writeIndex, readBlobs: readBlobs, writeBlobs: writeBlobs, removePiece: removePiece, pack: pack, unpack: unpack, neededRefs: neededRefs, packLibrary: packLibrary, unpackLibrary: unpackLibrary };
})(typeof self !== 'undefined' ? self : this);
