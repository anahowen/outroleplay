'use strict';
/* ============================================================
   DB — cliente da API do servidor (substitui o banco do Claude)
   Expõe a mesma interface usada pelo app: collection/doc/where/orderBy/limit/
   onSnapshot/set/update/delete. Escritas são otimistas; o servidor valida tudo.
   Sincronização: consulta leve de versão a cada ~4 s (20 s ocioso, pausa em aba oculta).
   ============================================================ */
const COLLS = ['members', 'departments', 'boards', 'cards', 'labels', 'dev', 'suggestions', 'votes', 'comments', 'notifications', 'activity', 'settings'];

const API = {
  async req(method, path, body, opts = {}) {
    const headers = { 'x-gtarp': '1' };
    let payload;
    if (opts.raw) { payload = opts.raw; headers['content-type'] = 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
    let r;
    try { r = await fetch(path, { method, headers, body: payload, credentials: 'same-origin' }); }
    catch (e) { throw { code: 'unavailable', message: 'Sem conexão com o servidor.' }; }
    let data = null; try { data = await r.json(); } catch (e) { /* corpo vazio */ }
    if (!r.ok) {
      const err = { status: r.status, code: (data && data.code) || 'error', message: (data && data.error) || 'Erro inesperado.' };
      if (r.status === 401 && !opts.quiet && typeof onUnauthorized === 'function') onUnauthorized();
      throw err;
    }
    return data;
  },
  get: (p, o) => API.req('GET', p, undefined, o),
  post: (p, b, o) => API.req('POST', p, b, o),
  del: (p, o) => API.req('DELETE', p, undefined, o),
};

const ASSETS_API = {
  async upload(file) {
    if (file.size > 4 * 1024 * 1024) throw { code: 'invalid', message: 'O arquivo excede 4 MB.' };
    return API.req('POST', `/api/files?name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(file.type || 'application/octet-stream')}`, undefined, { raw: file });
  },
};

function createDb() {
  const cache = {}, sigs = {}, listeners = new Set();
  COLLS.forEach(c => { cache[c] = new Map(); sigs[c] = new Map(); });
  let version = 0, pending = 0, loaded = false, syncing = false, again = false, lastSync = 0, lastInput = Date.now(), timer = null, writeTimer = null;
  const evs = [];

  const cmp = (a, op, b) => op === '==' ? a === b : op === '!=' ? a !== b : op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : op === 'array-contains' ? Array.isArray(a) && a.includes(b) : false;
  function runQuery(q) {
    let ds = [...cache[q.c]].map(([id, d]) => ({ id, d }));
    q.f.forEach(([f, op, v]) => { ds = ds.filter(x => cmp(x.d[f], op, v)); });
    if (q.o) ds.sort((a, b) => ((a.d[q.o[0]] ?? 0) < (b.d[q.o[0]] ?? 0) ? -1 : (a.d[q.o[0]] ?? 0) > (b.d[q.o[0]] ?? 0) ? 1 : 0) * (q.o[1] === 'desc' ? -1 : 1));
    if (q.l) ds = ds.slice(0, q.l);
    return { docs: ds.map(x => ({ id: x.id, exists: true, data: () => ({ ...x.d }) })), size: ds.length, empty: !ds.length };
  }
  const docSnap = (c, id) => { const d = cache[c].get(id); return { id, exists: !!d, data: () => (d ? { ...d } : undefined) }; };
  function fire(l) { try { l.kind === 'doc' ? l.next(docSnap(l.c, l.id)) : l.next(runQuery(l.q)); } catch (e) { console.error('listener', e); } }
  const emit = c => listeners.forEach(l => { if (l.c === c && loaded) fire(l); });

  function apply(r) {
    version = r.v;
    const first = !loaded; loaded = true;
    COLLS.forEach(c => {
      const next = new Map(), nsig = new Map();
      (r.data[c] || []).forEach(({ id, ...d }) => { next.set(id, d); nsig.set(id, JSON.stringify(d)); });
      let changed = first || next.size !== cache[c].size;
      if (!changed) for (const [id, s] of nsig) if (sigs[c].get(id) !== s) { changed = true; break; }
      cache[c] = next; sigs[c] = nsig;
      if (changed) emit(c);
    });
  }
  async function sync(force) {
    if (syncing) { again = true; return; }
    syncing = true;
    try {
      do {
        again = false; lastSync = Date.now();
        const r = await API.get('/api/sync?v=' + (force ? 0 : version));
        if (!r.unchanged && pending === 0) apply(r);
        force = false;
      } while (again);
    } catch (e) { if (!loaded) console.warn('sync', e); }
    finally { syncing = false; }
  }
  const scheduleSync = () => { clearTimeout(writeTimer); writeTimer = setTimeout(() => { if (pending === 0) sync(); else scheduleSync(); }, 150); };

  function local(op, c, id, data) {
    const m = cache[c];
    if (op === 'delete') m.delete(id);
    else if (op === 'update') m.set(id, { ...m.get(id), ...data });
    else m.set(id, { ...data });
    sigs[c].set(id, JSON.stringify(m.get(id) || null));
    emit(c);
  }
  async function write(op, c, id, data) {
    if (op === 'update' && !cache[c].has(id)) throw { code: 'invalid_argument', message: 'Documento não encontrado.' };
    pending++; local(op, c, id, data);
    try { await API.post('/api/write', { op, c, id, data: op === 'delete' ? undefined : data }); }
    catch (e) { pending--; await sync(true); throw e; }
    pending--; scheduleSync();
  }

  const newId = () => 'x' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  function docRef(c, id) {
    return {
      id, path: `${c}/${id}`,
      set: d => write('set', c, id, d), update: d => write('update', c, id, d), delete: () => write('delete', c, id),
      get: async () => docSnap(c, id),
      onSnapshot(next, err) { const l = { kind: 'doc', c, id, next, err }; listeners.add(l); if (loaded) setTimeout(() => listeners.has(l) && fire(l), 0); return () => listeners.delete(l); },
    };
  }
  function query(c, f = [], o = null, l = 0) {
    const q = { c, f, o, l };
    return {
      where: (field, op, v) => query(c, [...f, [field, op, v]], o, l),
      orderBy: (field, dir = 'asc') => query(c, f, [field, dir], l),
      limit: n => query(c, f, o, n),
      get: async () => runQuery(q),
      onSnapshot(next, err) { const lst = { kind: 'query', c, q, next, err }; listeners.add(lst); if (loaded) setTimeout(() => listeners.has(lst) && fire(lst), 0); return () => listeners.delete(lst); },
      doc: id => docRef(c, id || newId()),
      add: async d => { const r = docRef(c, newId()); await r.set(d); return r; },
    };
  }

  function start() {
    const mark = () => { lastInput = Date.now(); };
    ['pointerdown', 'keydown'].forEach(e => { document.addEventListener(e, mark, { passive: true }); evs.push([e, mark]); });
    const vis = () => { if (!document.hidden) sync(); };
    document.addEventListener('visibilitychange', vis); evs.push(['visibilitychange', vis]);
    timer = setInterval(() => { if (document.hidden) return; const gap = Date.now() - lastInput > 120000 ? 20000 : 4000; if (Date.now() - lastSync >= gap) sync(); }, 1000);
    return sync(true);
  }
  function stop() { clearInterval(timer); clearTimeout(writeTimer); evs.forEach(([e, f]) => document.removeEventListener(e, f)); listeners.clear(); }
  return { collection: c => query(c), doc: p => { const [c, id] = p.split('/'); return docRef(c, id); }, start, stop, sync };
}
