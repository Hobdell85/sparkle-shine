/* Sparkle & Shine – connects the app to Google (Apps Script, Sheets, Drive, Gmail). */
window.SSP = (() => {
  const LS = {
    get: k => { try { return localStorage.getItem(k) || '' } catch (_) { return '' } },
    set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch (_) {} },
  };
  let api = LS.get('ss-api'), pin = LS.get('ss-pin');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function call(action, payload = {}) {
    if (!api) throw new Error('The app is not connected yet.');
    const r = await fetch(api, { method: 'POST', body: JSON.stringify({ action, pin, ...payload }) });
    let j; try { j = await r.json() } catch (_) { throw new Error('The Google back end did not answer properly. Check the Apps Script link.') }
    if (!j.ok) { if (j.error === 'pin') { LS.set('ss-pin', ''); throw new Error('The PIN is wrong.') } throw new Error(j.error || 'Something went wrong.') }
    return j;
  }

  /* ---------- connect screen ---------- */
  const ready = new Promise(resolve => {
    async function tryConnect() {
      try { await call('ping'); return true } catch (_) { return false }
    }
    function screen(msg) {
      const d = document.createElement('div');
      d.id = 'connect';
      d.innerHTML = `<form><h2>Connect Sparkle &amp; Shine</h2>
        <p>Enter the app link from your setup and your PIN. You only need to do this once on each phone or computer.</p>
        <label for="c-api">Apps Script link</label><input id="c-api" type="url" required placeholder="https://script.google.com/macros/s/…/exec" value="${esc(api)}">
        <label for="c-pin">PIN</label><input id="c-pin" type="password" inputmode="numeric" required autocomplete="current-password">
        <p class="err">${esc(msg || '')}</p><button class="p" type="submit">Connect</button></form>`;
      document.body.appendChild(d);
      d.querySelector('form').addEventListener('submit', async e => {
        e.preventDefault();
        const b = d.querySelector('button'); b.disabled = true; b.textContent = 'Connecting…';
        api = d.querySelector('#c-api').value.trim(); pin = d.querySelector('#c-pin').value.trim();
        if (await tryConnect()) { LS.set('ss-api', api); LS.set('ss-pin', pin); d.remove(); resolve(true) }
        else { b.disabled = false; b.textContent = 'Connect'; d.querySelector('.err').textContent = 'That link or PIN did not work. Check both and try again.' }
      });
    }
    const start = async () => {
      if (api && pin) {
        if (!navigator.onLine) return resolve(true); // work from the saved copy until signal returns
        if (await tryConnect()) return resolve(true);
      }
      screen(api && pin ? 'Could not connect. Check the link and PIN.' : '');
    };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
  });

  /* ---------- data store (mirrors the Google Sheet) ---------- */
  const COLS = ['jobs', 'clients', 'services', 'app'];
  const mem = Object.fromEntries(COLS.map(c => [c, new Map()]));
  const subs = new Set();
  let loaded = false;
  const OUT = 'ss-outbox';
  let outbox = []; try { outbox = JSON.parse(LS.get(OUT) || '[]') } catch (_) {}
  const CACHE = 'ss-cache';
  try { const c = JSON.parse(LS.get(CACHE) || 'null'); if (c) { fill(c); loaded = true } } catch (_) {}

  function fill(all) {
    mem.app.clear(); if (all.settings) mem.app.set('settings', all.settings);
    for (const c of ['jobs', 'clients', 'services']) { mem[c].clear(); for (const d of all[c] || []) if (d && d.id) mem[c].set(d.id, d) }
  }
  function applyOutbox() { for (const o of outbox) o.op === 'save' ? mem[o.col].set(o.id, o.data) : mem[o.col].delete(o.id) }
  function saveCache() {
    try { LS.set(CACHE, JSON.stringify({ settings: mem.app.get('settings') || null, jobs: [...mem.jobs.values()], clients: [...mem.clients.values()], services: [...mem.services.values()] })) } catch (_) {}
  }
  function notify(col) { for (const s of subs) if (!col || s.col === col) s.fire() }

  async function load() {
    try { const all = await call('getAll'); fill(all); applyOutbox(); loaded = true; saveCache(); notify() }
    catch (e) { for (const s of subs) s.err && !loaded && s.err({ code: 'unavailable', message: e.message }) }
  }
  let pushing = false;
  async function push() {
    if (pushing || !outbox.length) return; pushing = true;
    try {
      while (outbox.length) {
        const o = outbox[0];
        await call(o.op === 'save' ? 'save' : 'remove', { col: o.col, id: o.id, data: o.data });
        outbox.shift(); LS.set(OUT, JSON.stringify(outbox));
      }
    } catch (_) { /* try again later */ } finally { pushing = false }
  }
  function queue(o) {
    outbox = outbox.filter(x => !(x.col === o.col && x.id === o.id)); outbox.push(o); LS.set(OUT, JSON.stringify(outbox));
    o.op === 'save' ? mem[o.col].set(o.id, o.data) : mem[o.col].delete(o.id);
    saveCache(); notify(o.col);
    return push();
  }
  const snap = (id, d) => ({ id, exists: !!d, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } });
  function split(path) { const [col, id] = path.split('/'); if (!mem[col]) throw new TypeError('Unknown collection ' + col); return [col, id] }
  function doc(path) {
    const [col, id] = split(path);
    return {
      id, path,
      get: async () => snap(id, mem[col].get(id)),
      set: async data => queue({ op: 'save', col, id, data: JSON.parse(JSON.stringify({ ...data })) }),
      update: async data => queue({ op: 'save', col, id, data: { ...(mem[col].get(id) || {}), ...data } }),
      delete: async () => queue({ op: 'remove', col, id }),
      onSnapshot(next, err) { const s = { col, fire: () => loaded && next(snap(id, mem[col].get(id))), err }; subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s) },
    };
  }
  function collection(col) {
    if (!mem[col]) throw new TypeError('Unknown collection ' + col);
    let ord = null;
    const q = {
      path: col,
      doc: id => doc(col + '/' + (id || ('d' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)))),
      orderBy(f, dir) { ord = [f, dir]; return q },
      limit() { return q },
      where() { return q },
      async get() { return build() },
      onSnapshot(next, err) { const s = { col, fire: () => loaded && next(build()), err }; subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s) },
    };
    function build() {
      let ds = [...mem[col].entries()].map(([id, d]) => snap(id, d));
      if (ord) { const [f, dir] = ord; ds.sort((a, b) => ((a.data()[f] ?? 0) > (b.data()[f] ?? 0) ? 1 : -1) * (dir === 'desc' ? -1 : 1)) }
      return { docs: ds, size: ds.length, empty: !ds.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
    }
    return q;
  }
  const db = { doc, collection };
  setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) push().then(load) }, 45000);
  addEventListener('online', () => push().then(load));
  addEventListener('focus', () => { if (navigator.onLine) push().then(load) });

  /* ---------- files in Google Drive ---------- */
  const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob) });
  const assets = {
    async upload(blob) {
      const ext = /pdf/.test(blob.type) ? '.pdf' : '.jpg';
      const r = await call('upload', { b64: await b64(blob), mime: blob.type || 'image/jpeg', name: 'Sparkle-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + ext });
      blobCache.set(r.id, Promise.resolve(blob));
      return { id: r.id, url: img(r.id) };
    },
    delete: id => call('trash', { id }),
  };
  const blobCache = new Map();
  let wanted = [], timer = null;
  function blob(id) {
    if (blobCache.has(id)) return blobCache.get(id);
    const p = new Promise((res, rej) => { wanted.push({ id, res, rej }); clearTimeout(timer); timer = setTimeout(flushWanted, 30) });
    blobCache.set(id, p); p.catch(() => blobCache.delete(id));
    return p;
  }
  async function flushWanted() {
    while (wanted.length) {
      const batch = wanted.splice(0, 8);
      try {
        const r = await call('files', { ids: batch.map(b => b.id) });
        for (const b of batch) {
          const f = r.files[b.id];
          if (!f) { b.rej(new Error('File not found')); continue }
          const bin = atob(f.b64), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          b.res(new Blob([u], { type: f.mime }));
        }
      } catch (e) { batch.forEach(b => b.rej(e)) }
    }
  }
  const img = id => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1200`;
  const open = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

  /* ---------- sharing and downloads ---------- */
  const MIME = { pdf: 'application/pdf', csv: 'text/csv', json: 'application/json', jpg: 'image/jpeg' };
  const phone = () => matchMedia('(pointer:coarse)').matches;
  function tapToShare(file, text) {
    return new Promise((res, rej) => {
      const d = document.createElement('div'); d.id = 'connect';
      d.innerHTML = `<form><h2>Ready to send</h2><p>${esc(file.name)}</p><button class="p" type="button" data-go>Tap to Share</button><button type="button" data-no style="margin-top:8px">Cancel</button></form>`;
      document.body.appendChild(d);
      d.querySelector('[data-go]').onclick = async () => { try { await navigator.share({ files: [file], ...(text ? { text } : {}) }); d.remove(); res({ status: 'saved' }) } catch (e) { d.remove(); rej(e.name === 'AbortError' ? { code: 'declined', message: 'Cancelled' } : e) } };
      d.querySelector('[data-no]').onclick = () => { d.remove(); rej({ code: 'declined', message: 'Cancelled' }) };
    });
  }
  const downloads = {
    async save({ filename, data }) {
      const ext = (filename.split('.').pop() || '').toLowerCase();
      const blob = data instanceof Blob ? new Blob([data], { type: MIME[ext] || data.type }) : new Blob([data], { type: MIME[ext] || 'application/octet-stream' });
      const file = new File([blob], filename, { type: blob.type });
      const text = SSP.shareText || undefined; SSP.shareText = null;
      if (phone() && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], ...(text ? { text } : {}) }); return { status: 'saved' } }
        catch (e) {
          if (e.name === 'AbortError') throw { code: 'declined', message: 'Cancelled' };
          if (e.name === 'NotAllowedError') return tapToShare(file, text);
          throw e;
        }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000);
      return { status: 'saved' };
    },
  };

  /* ---------- import from the Claude version ---------- */
  function addImport() {
    const host = document.querySelector('#v-settings'); if (!host || document.querySelector('#imp')) return;
    host.insertAdjacentHTML('beforeend', `<div class="sec" id="imp"><h3>Import from the Claude App</h3>
      <p class="saved" style="margin-top:0">One-off move. Choose the backup file and all the photo and PDF files from the migration folder in one go.</p>
      <label class="lib" style="color:var(--ink)">Choose Files<input type="file" multiple id="impf"></label>
      <p class="up" id="impmsg" aria-live="polite"></p></div>
      <div class="sec"><h3>This Device</h3><p class="saved" style="margin-top:0">Disconnect to change the Apps Script link or PIN on this phone or computer.</p><button id="disc">Disconnect</button></div>`);
    document.querySelector('#disc').onclick = () => { LS.set('ss-api', ''); LS.set('ss-pin', ''); LS.set(CACHE, ''); location.reload() };
    document.querySelector('#impf').onchange = async e => {
      const files = [...e.target.files], msg = document.querySelector('#impmsg');
      const bf = files.find(f => /\.json$/i.test(f.name));
      if (!bf) { msg.textContent = 'Include the backup .json file in your selection.'; return }
      let data; try { data = JSON.parse(await bf.text()) } catch (_) { msg.textContent = 'That backup file could not be read.'; return }
      const byId = new Map(files.filter(f => f !== bf).map(f => [f.name.replace(/\.[^.]+$/, ''), f]));
      const map = new Map(); let n = 0, total = 0, missing = 0;
      const ids = new Set();
      for (const j of data.jobs || []) { for (const r of j.rooms || []) for (const p of [...(r.before || []), ...(r.after || [])]) if (p.assetId) ids.add(p.assetId); for (const x of Object.values(j.docs || {})) if (x && x.id) ids.add(x.id) }
      total = ids.size;
      for (const id of ids) {
        const f = byId.get(id); if (!f) { missing++; continue }
        msg.textContent = `Uploading ${++n} of ${total}…`;
        try { const r = await call('upload', { b64: await b64(f), mime: f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : 'image/jpeg'), name: f.name }); map.set(id, r.id) }
        catch (err) { msg.textContent = 'Upload failed: ' + err.message + '. Choose the files again to carry on.'; return }
      }
      msg.textContent = 'Saving jobs and settings…';
      const fix = id => map.get(id) || null;
      for (const j of data.jobs || []) {
        for (const r of j.rooms || []) for (const st of ['before', 'after']) r[st] = (r[st] || []).map(p => ({ ...p, assetId: fix(p.assetId) })).filter(p => p.assetId);
        for (const k of Object.keys(j.docs || {})) { const nid = fix(j.docs[k].id); nid ? (j.docs[k].id = nid) : delete j.docs[k] }
      }
      if (data.settings) await call('save', { col: 'app', id: 'settings', data: data.settings });
      for (const c of data.clients || []) await call('save', { col: 'clients', id: c.id, data: c });
      for (const s of data.services || []) await call('save', { col: 'services', id: s.id, data: s });
      for (const j of data.jobs || []) await call('save', { col: 'jobs', id: j.id, data: j });
      msg.textContent = `Done: ${(data.jobs || []).length} jobs and ${map.size} files imported${missing ? `, ${missing} files were not in your selection` : ''}. Reloading…`;
      LS.set(CACHE, ''); setTimeout(() => location.reload(), 1500);
    };
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', addImport) : addImport();

  const SSP = {
    img, open, blob,
    shareText: null,
    notConnected: 'The app is not connected to Google yet.',
    email: o => call('email', o),
    async use(name) {
      await ready;
      if (name === 'db') { push().then(load); return db }
      if (name === 'assets') return assets;
      if (name === 'downloads') return downloads;
      return null;
    },
  };
  return SSP;
})();
