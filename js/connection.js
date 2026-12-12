// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: the connection to an AI model, and saving files.
   Talks to an Anthropic Messages endpoint or an OpenAI-compatible chat completions endpoint, streaming.
   The API key lives only in this closure: it is never written to storage, the URL, the page's markup or a log,
   and it is sent only to the endpoint entered. */
(function (root) {
'use strict';

root.Connection = (function () {
  const C = 'Recommended for composing', E = 'Recommended for simpler editing';
  const DEF = {
    anthropic: { endpoint: 'https://api.anthropic.com', model: 'claude-sonnet-5-5', list: [
      ['claude-opus-5-5', C], ['claude-sonnet-5-5', E], ['claude-haiku-5-5'], ['claude-fable-5-2']] },
    openai: { endpoint: 'https://api.openai.com/v1', model: 'gpt-6.2-terra', list: [
      ['gpt-6.2-sol', C], ['openai/gpt-6.2-sol', C], ['anthropic/claude-opus-5.5', C], ['nvidia/nemotron-3-ultra-550b-a55b:free', C], ['nvidia/nemotron-3-ultra-550b-a55b', C],
      ['gpt-6.2-terra', E], ['gpt-6.1-terra', E], ['openai/gpt-6.1-terra', E], ['anthropic/claude-sonnet-5.5', E], ['nvidia/nemotron-3-super-120b-a12b', E], ['nvidia/nemotron-3.5-super-vl:free', E], ['nvidia/nemotron-3.5-super-vl', E],
      ['nvidia/nemotron-3.5-lightning:free'], ['nvidia/nemotron-3.5-lightning']] }
  };
  let key = '', onChange = null;
  const el = id => document.getElementById(id);
  function cfg() {
    const provider = el('cfgProvider').value;
    const endpoint = (el('cfgEndpoint').value.trim() || DEF[provider].endpoint).replace(/\/+$/, '');
    let host = null;
    try { const u = new URL(endpoint); if (u.protocol === 'https:' || u.protocol === 'http:') host = u.host; } catch (e) { /* not a full URL */ }
    const model = el('cfgModel').value.trim();
    return { provider: provider, endpoint: endpoint, host: host, model: model };
  }
  function ready() { const c = cfg(); return !!(key && c.model && c.host); }
  /* A server's message can quote the key, or part of it; it is shown and saved with the piece, so the key is taken out first. */
  function scrub(m) {
    m = String(m || '');
    if (key) m = m.split(key).join('[key]');
    return m.replace(/\b(sk|key)-[A-Za-z0-9*._-]{4,}/g, '[key]');
  }
  function fail(code, message, status) { const e = new Error(scrub(message) || code); e.code = code; e.status = status; return e; }
  function codeFor(status, msg) {
    if (status === 401 || status === 403) return 'auth';
    if (status === 429 || status === 529) return 'rate_limited';
    if (status === 413 || /too long|context length|maximum context|too many tokens/i.test(msg || '')) return 'prompt_too_large';
    return 'http';
  }
  async function readSse(resp, onEvent, signal) {
    const reader = resp.body.getReader(), dec = new TextDecoder();
    let buf = '', cr = '';
    for (;;) {
      if (signal && signal.aborted) { reader.cancel().catch(() => { /* already closed */ }); throw fail('cancelled'); }
      const r = await reader.read();
      // line ends may be CRLF, LF or CR; a CR at the end of a chunk waits in case its LF comes next
      let chunk = cr + (r.done ? dec.decode() : dec.decode(r.value, { stream: true }));
      cr = !r.done && chunk.endsWith('\r') ? '\r' : '';
      if (cr) chunk = chunk.slice(0, -1);
      buf += chunk.replace(/\r\n?/g, '\n');
      if (r.done && buf.trim()) buf += '\n\n';
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).replace(/^ /, '')).join('\n');
        if (data) onEvent(data);
      }
      if (r.done) break;
    }
  }
  /* (prompt, {signal, onText}) -> {text, truncated, model}. onText gets the reply so far as it streams. */
  async function sample(prompt, opts) {
    opts = opts || {};
    const c = cfg();
    if (!key) throw fail('no_key');
    if (!c.host) throw fail('http', 'The endpoint must be a full address starting with https://');
    const model = c.model;
    let url, headers, body;
    if (c.provider === 'anthropic') {
      url = c.endpoint + '/v1/messages';
      headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
      if (!/(^|\.)anthropic\.com(:\d+)?$/i.test(c.host)) headers.authorization = 'Bearer ' + key;
      body = { model: model, max_tokens: 64000, stream: true, messages: [{ role: 'user', content: prompt }] };
    } else {
      url = c.endpoint + '/chat/completions';
      headers = { 'content-type': 'application/json', authorization: 'Bearer ' + key };
      body = { model: model, stream: true, messages: [{ role: 'user', content: prompt }] };
    }
    let resp;
    try { resp = await fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: opts.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { throw (opts.signal && opts.signal.aborted) ? fail('cancelled') : fail('network', 'The endpoint could not be reached, or it does not allow requests from a web page (CORS).'); }
    if (!resp.ok) {
      let msg = '';
      try { const j = await resp.json(); msg = (j.error && (j.error.message || (typeof j.error === 'string' ? j.error : JSON.stringify(j.error)))) || j.message || ''; } catch (e) { /* no JSON body */ }
      if (opts.signal && opts.signal.aborted) throw fail('cancelled');
      throw fail(codeFor(resp.status, String(msg)), String(msg || resp.statusText || ''), resp.status);
    }
    let text = '', truncated = false, refused = false, finished = false, err = null, usedModel = model;
    const push = t => { if (!t) return; text += t; if (opts.onText) { try { opts.onText({ text: text }); } catch (e) { /* the page's own handler */ } } };
    try {
      await readSse(resp, data => {
        if (data === '[DONE]') { finished = true; return; }
        let ev; try { ev = JSON.parse(data); } catch (e) { return; }
        if (c.provider === 'anthropic') {
          if (ev.type === 'message_start' && ev.message && ev.message.model) usedModel = ev.message.model;
          else if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') push(ev.delta.text);
          else if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason) {
            const r = ev.delta.stop_reason;
            if (r === 'max_tokens' || r === 'model_context_window_exceeded') truncated = true;
            if (r === 'refusal') refused = true;
          }
          else if (ev.type === 'message_stop') finished = true;
          else if (ev.type === 'error') err = fail(ev.error && /overloaded_error|rate_limit_error/.test(ev.error.type) ? 'rate_limited' : 'http', ev.error && ev.error.message);
        } else {
          if (ev.error) { err = fail('http', ev.error.message || String(ev.error)); return; }
          if (ev.model) usedModel = ev.model;
          const ch = ev.choices && ev.choices[0];
          if (!ch) return;
          if (ch.delta && typeof ch.delta.content === 'string') push(ch.delta.content);
          if (ch.finish_reason) finished = true;
          if (ch.finish_reason === 'length') truncated = true;
          if (ch.finish_reason === 'content_filter') refused = true;
        }
      }, opts.signal);
    } catch (e) { if (e && e.code) throw e; throw (opts.signal && opts.signal.aborted) ? fail('cancelled') : fail('network', 'The connection dropped before the reply finished.'); }
    if (err) throw err;
    if (refused) throw fail('refused');
    // a stream that closed before the reply said it was finished is treated as cut short
    return { text: text, truncated: truncated || !finished, model: usedModel };
  }
  function render() {
    const c = cfg();
    el('cfgEndpoint').placeholder = DEF[c.provider].endpoint;
    el('cfgModel').placeholder = 'Choose or type a model ID';
    const dl = el('cfgModels');
    if (dl.dataset.p !== c.provider) { dl.dataset.p = c.provider; dl.replaceChildren(...DEF[c.provider].list.map(v => { const o = document.createElement('option'); o.value = v[0]; if (v[1]) o.label = v[1]; return o; })); }
    el('connState').textContent = ready() ? c.model + ' at ' + c.host : !key ? 'no API key yet' : !c.host ? 'enter a full endpoint address, starting with https://' : 'name a model';
    if (onChange) onChange(ready() ? sample : null);
  }
  /* cb(sample) runs whenever the settings change; sample is null until a key and a model are set. */
  function wire(cb) {
    onChange = cb;
    el('cfgModel').value = DEF.anthropic.model;
    el('cfgProvider').addEventListener('change', () => {
      const p = el('cfgProvider').value, o = p === 'anthropic' ? 'openai' : 'anthropic';
      if (!el('cfgModel').value.trim() || el('cfgModel').value.trim() === DEF[o].model) el('cfgModel').value = DEF[p].model;
      render();
    });
    el('cfgKey').addEventListener('input', () => { key = el('cfgKey').value.trim(); render(); });
    ['cfgEndpoint', 'cfgModel'].forEach(id => el(id).addEventListener('input', render));
    el('cfgForget').addEventListener('click', () => { key = ''; el('cfgKey').value = ''; render(); });
    // nothing typed here is kept: browsers that restore form fields on back/forward get empty fields
    window.addEventListener('pagehide', () => { key = ''; el('cfgKey').value = ''; render(); });
    render();
  }
  return { wire: wire, ready: ready };
})();

/* Saves a file through the browser's own download. */
root.BrowserDownloads = {
  save(o) {
    const url = URL.createObjectURL(new Blob([o.data], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url; a.download = o.filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return Promise.resolve();
  }
};
})(typeof self !== 'undefined' ? self : this);
