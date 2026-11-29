'use strict';
const crypto = require('crypto');
const { getDb } = require('./db');
const A = require('./auth');
const { POLICY, Forbidden, Invalid, ID_RE, ROLES, isAdm, visibleBoard } = require('./policy');

const COLLS = Object.keys(POLICY);
const MAX_JSON = 1_000_000, MAX_FILE = 4 * 1024 * 1024;
const USER_RE = /^[a-z0-9._-]{3,32}$/;

class HttpError extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const send = (res, status, body) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); };
const normUser = u => String(u || '').trim().toLowerCase();
const asJson = v => (typeof v === 'string' ? JSON.parse(v) : v);

async function readRaw(req, limit) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new HttpError(413, 'Conteúdo grande demais.'); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const raw = await readRaw(req, MAX_JSON);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'JSON inválido.'); }
}

// ---------- sessão / ator ----------
async function currentActor(req, db) {
  const t = A.verifyToken(A.tokenFromReq(req));
  if (!t) return null;
  const rows = await db.query(
    `SELECT u.id, u.username, u.pw_ver, u.must_change, m.data AS member,
            (SELECT COALESCE(json_agg(d.id), '[]'::json) FROM gtarp_docs d WHERE d.coll = 'departments' AND d.data->>'leaderId' = u.id) AS led
       FROM gtarp_users u LEFT JOIN gtarp_docs m ON m.coll = 'members' AND m.id = u.id WHERE u.id = $1`, [t.u]);
  const r = rows[0];
  if (!r || r.pw_ver !== t.v) return null;
  const m = r.member ? asJson(r.member) : null;
  if (!m || m.active === false) return null;
  const role = ROLES.includes(m.role) ? m.role : 'leader'; // contas antigas sem cargo válido ficam com o menor acesso
  const led = asJson(r.led) || [];
  const managed = role === 'manager' ? [...new Set([m.departmentId, ...(Array.isArray(m.deptIds) ? m.deptIds : []), ...led].filter(Boolean))] : [];
  return { id: r.id, username: r.username, mustChange: r.must_change, role, departmentId: m.departmentId || null, managed, member: m };
}
async function requireActor(req, db) { const a = await currentActor(req, db); if (!a) throw new HttpError(401, 'Sessão expirada. Entre novamente.', 'unauthorized'); return a; }

// ---------- documentos ----------
const getDocFn = db => async (coll, id) => { if (!id) return null; const r = await db.query('SELECT data FROM gtarp_docs WHERE coll = $1 AND id = $2', [coll, String(id)]); return r[0] ? asJson(r[0].data) : null; };
async function bump(db) { const r = await db.query(`UPDATE gtarp_meta SET v = v + 1 WHERE k = 'version' RETURNING v`); return Number(r[0].v); }
async function putDoc(db, coll, id, data) {
  const r = await db.query(
    `WITH w AS (INSERT INTO gtarp_docs (coll, id, data, updated_at) VALUES ($1, $2, $3::jsonb, $4)
                ON CONFLICT (coll, id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at RETURNING 1)
     UPDATE gtarp_meta SET v = v + 1 WHERE k = 'version' RETURNING v`, [coll, id, JSON.stringify(data), Date.now()]);
  return Number(r[0].v);
}
async function delDoc(db, coll, id) {
  const r = await db.query(`WITH w AS (DELETE FROM gtarp_docs WHERE coll = $1 AND id = $2 RETURNING 1) UPDATE gtarp_meta SET v = v + 1 WHERE k = 'version' RETURNING v`, [coll, id]);
  return Number(r[0].v);
}

async function applyWrite(db, actor, { op, c, id, data }) {
  if (!COLLS.includes(c)) throw new Invalid('Coleção inválida.');
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Invalid('Identificador inválido.');
  if (!['set', 'update', 'delete'].includes(op)) throw new Invalid('Operação inválida.');
  if (op !== 'delete' && JSON.stringify(data || {}).length > 250_000) throw new Invalid('Documento grande demais.');
  const getDoc = getDocFn(db), existing = await getDoc(c, id);
  if (op === 'update' && !existing) throw new HttpError(404, 'Documento não encontrado.', 'not_found');
  const final = await POLICY[c]({ actor, op, id, data: data || {}, existing, getDoc });
  if (final !== null) return putDoc(db, c, id, final);
  // exclusão em cascata (feita no servidor, já autorizada acima): votos/comentários de sugestões e comentários de cartões
  if (c === 'suggestions') await db.query(`DELETE FROM gtarp_docs WHERE (coll = 'votes' AND data->>'sid' = $1) OR (coll = 'comments' AND data->>'parentType' = 'suggestion' AND data->>'parentId' = $1)`, [id]);
  if (c === 'cards') await db.query(`DELETE FROM gtarp_docs WHERE coll = 'comments' AND data->>'parentType' = 'card' AND data->>'parentId' = $1`, [id]);
  return delDoc(db, c, id);
}

async function syncData(db, actor) {
  const v = Number((await db.query(`SELECT v FROM gtarp_meta WHERE k = 'version'`))[0].v);
  const rows = await db.query('SELECT coll, id, data FROM gtarp_docs');
  const by = {}; COLLS.forEach(c => { by[c] = []; });
  rows.forEach(r => { if (by[r.coll]) by[r.coll].push({ id: r.id, ...asJson(r.data) }); });
  const visBoards = new Set(by.boards.filter(b => visibleBoard(actor, b)).map(b => b.id));
  by.boards = by.boards.filter(b => visBoards.has(b.id));
  by.cards = by.cards.filter(c => visBoards.has(c.boardId));
  const visCards = new Set(by.cards.map(c => c.id));
  by.comments = by.comments.filter(c => c.parentType !== 'card' || visCards.has(c.parentId));
  by.notifications = by.notifications.filter(n => n.to === actor.id);
  by.activity = by.activity.filter(a => (!a.boardId || visBoards.has(a.boardId)) && (!a.cardId || visCards.has(a.cardId)));
  return { v, data: by };
}

// ---------- usuários ----------
const cleanName = n => { const s = String(n || '').trim(); if (s.length < 1 || s.length > 60) throw new Invalid('Informe o nome (até 60 caracteres).'); return s; };
const cleanUser = u => { const s = normUser(u); if (!USER_RE.test(s)) throw new Invalid('Usuário inválido: use 3 a 32 caracteres (letras minúsculas, números, ponto, hífen ou _).'); return s; };
const cleanPw = p => { if (typeof p !== 'string' || p.length < 8 || p.length > 128) throw new Invalid('A senha precisa ter entre 8 e 128 caracteres.'); return p; };
const newId = () => 'u' + crypto.randomBytes(8).toString('hex');

async function throttle(db, keys, check) {
  const now = Date.now();
  if (check) {
    const rows = await db.query('SELECT k, n, until FROM gtarp_attempts WHERE k = ANY($1)', [keys]);
    const locked = rows.find(r => Number(r.until) > now);
    if (locked) throw new HttpError(429, `Muitas tentativas. Aguarde ${Math.ceil((Number(locked.until) - now) / 1000)} s.`, 'rate_limited');
  }
}
// bloqueio progressivo: por usuário após 5 falhas; por IP após 25 (evita travar um escritório inteiro atrás do mesmo IP)
async function recordFail(db, keys) {
  const now = Date.now();
  for (const k of keys) {
    const limit = k.startsWith('ip:') ? 25 : 5;
    await db.query(`INSERT INTO gtarp_attempts (k, n, until) VALUES ($1, 1, 0)
      ON CONFLICT (k) DO UPDATE SET n = gtarp_attempts.n + 1,
        until = CASE WHEN gtarp_attempts.n + 1 >= $3::int THEN $2::bigint + LEAST(900000, 30000 * POWER(2, LEAST(10, gtarp_attempts.n + 1 - $3::int)))::bigint ELSE gtarp_attempts.until END`, [k, now, limit]);
  }
}
const clearFails = (db, keys) => db.query('DELETE FROM gtarp_attempts WHERE k = ANY($1)', [keys]);
const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://local');
    const path = url.pathname.replace(/\/+$/, '') || '/', method = req.method;
    res.setHeader('Cache-Control', 'no-store');
    if (method !== 'GET' && method !== 'HEAD' && req.headers['x-gtarp'] !== '1') throw new HttpError(403, 'Requisição inválida.');
    const db = await getDb();
    const seg = path.split('/').filter(Boolean);              // ['api', ...]
    if (seg[0] !== 'api') throw new HttpError(404, 'Não encontrado.');
    const r = seg.slice(1).join('/');

    // ----- autenticação -----
    if (r === 'auth/status' && method === 'GET') {
      const n = Number((await db.query('SELECT COUNT(*)::int AS n FROM gtarp_users'))[0].n);
      const s = await getDocFn(db)('settings', 'app');
      return send(res, 200, { hasUsers: n > 0, name: (s && s.name) || '' });
    }
    if (r === 'auth/setup' && method === 'POST') {
      const b = await readJson(req);
      const name = cleanName(b.name), username = cleanUser(b.username), pw = cleanPw(b.password), id = newId();
      const ins = await db.query(`INSERT INTO gtarp_users (id, username, pw_hash, pw_ver, must_change, created_at)
        SELECT $1, $2, $3, 1, false, $4 WHERE NOT EXISTS (SELECT 1 FROM gtarp_users) RETURNING id`, [id, username, await A.hashPassword(pw), Date.now()]);
      if (!ins.length) throw new HttpError(409, 'Já existe um administrador. Recarregue a página para entrar.');
      await putDoc(db, 'members', id, { name, username, cargo: '', departmentId: null, role: 'admin', active: true, createdAt: Date.now() });
      A.setCookie(res, req, A.makeToken(id, 1));
      return send(res, 200, { id, username, mustChange: false });
    }
    if (r === 'auth/login' && method === 'POST') {
      const b = await readJson(req), username = normUser(b.username), pw = String(b.password || '');
      if (!username || !pw || pw.length > 256) throw new HttpError(400, 'Informe usuário e senha.');
      const keys = [`u:${username}`, `ip:${clientIp(req)}`];
      await throttle(db, keys, true);
      const u = (await db.query('SELECT id, username, pw_hash, pw_ver, must_change FROM gtarp_users WHERE username = $1', [username]))[0];
      const ok = u ? await A.verifyPassword(pw, u.pw_hash) : (await A.fakeVerify(pw), false);
      if (!ok) { await recordFail(db, keys); throw new HttpError(401, 'Usuário ou senha inválidos.', 'bad_credentials'); }
      const m = await getDocFn(db)('members', u.id);
      if (!m || m.active === false) throw new HttpError(403, 'Esta conta foi desativada. Fale com a Diretoria.', 'disabled');
      await clearFails(db, keys);
      A.setCookie(res, req, A.makeToken(u.id, u.pw_ver));
      return send(res, 200, { id: u.id, username: u.username, mustChange: u.must_change });
    }
    if (r === 'auth/logout' && method === 'POST') { A.clearCookie(res, req); return send(res, 200, { ok: true }); }

    // ----- a partir daqui, exige sessão -----
    const actor = await requireActor(req, db);

    if (r === 'auth/me' && method === 'GET') return send(res, 200, { id: actor.id, username: actor.username, mustChange: actor.mustChange });
    if (r === 'auth/password' && method === 'POST') {
      const b = await readJson(req), next = cleanPw(b.next);
      const u = (await db.query('SELECT pw_hash, pw_ver FROM gtarp_users WHERE id = $1', [actor.id]))[0];
      if (!(await A.verifyPassword(String(b.current || ''), u.pw_hash))) throw new HttpError(400, 'Senha atual incorreta.', 'bad_current');
      if (next === b.current) throw new HttpError(400, 'Escolha uma senha diferente da atual.');
      const ver = u.pw_ver + 1;
      await db.query('UPDATE gtarp_users SET pw_hash = $1, pw_ver = $2, must_change = false WHERE id = $3', [await A.hashPassword(next), ver, actor.id]);
      A.setCookie(res, req, A.makeToken(actor.id, ver));
      return send(res, 200, { ok: true });
    }
    if (r === 'users' && method === 'POST') {
      if (!isAdm(actor)) throw new Forbidden('Apenas a Diretoria cria contas.');
      const b = await readJson(req), name = cleanName(b.name), username = cleanUser(b.username), pw = cleanPw(b.password);
      const role = ROLES.includes(b.role) ? b.role : 'leader';
      const dept = b.departmentId ? String(b.departmentId) : null;
      if (dept && !(await getDocFn(db)('departments', dept))) throw new Invalid('Departamento inexistente.');
      const id = newId();
      try { await db.query('INSERT INTO gtarp_users (id, username, pw_hash, pw_ver, must_change, created_at) VALUES ($1, $2, $3, 1, true, $4)', [id, username, await A.hashPassword(pw), Date.now()]); }
      catch (e) { if (/unique|duplicate/i.test(String(e.message))) throw new HttpError(409, 'Este usuário já existe.'); throw e; }
      const v = await putDoc(db, 'members', id, { name, username, cargo: String(b.cargo || '').slice(0, 60), departmentId: dept, role, active: true, createdAt: Date.now() });
      return send(res, 200, { id, v });
    }
    let m;
    if ((m = r.match(/^users\/([^/]+)\/password$/)) && method === 'POST') {
      const target = await getDocFn(db)('members', m[1]);
      if (!target) throw new HttpError(404, 'Usuário não encontrado.');
      if (!isAdm(actor)) throw new Forbidden();
      const pw = cleanPw((await readJson(req)).password);
      await db.query('UPDATE gtarp_users SET pw_hash = $1, pw_ver = pw_ver + 1, must_change = true WHERE id = $2', [await A.hashPassword(pw), m[1]]);
      return send(res, 200, { ok: true });
    }
    if ((m = r.match(/^users\/([^/]+)$/)) && method === 'DELETE') {
      const target = await getDocFn(db)('members', m[1]);
      if (!target) throw new HttpError(404, 'Usuário não encontrado.');
      if (m[1] === actor.id) throw new Forbidden('Você não pode remover a si mesmo.');
      if (!isAdm(actor)) throw new Forbidden();
      await db.query('DELETE FROM gtarp_users WHERE id = $1', [m[1]]);
      const v = await putDoc(db, 'members', m[1], { ...target, active: false, departmentId: null });
      return send(res, 200, { ok: true, v });
    }

    // ----- dados -----
    if (r === 'sync' && method === 'GET') {
      const cur = Number((await db.query(`SELECT v FROM gtarp_meta WHERE k = 'version'`))[0].v);
      if (String(cur) === url.searchParams.get('v')) return send(res, 200, { v: cur, unchanged: true });
      return send(res, 200, await syncData(db, actor));
    }
    if (r === 'write' && method === 'POST') {
      const b = await readJson(req), ops = Array.isArray(b.ops) ? b.ops : [b];
      if (ops.length > 50) throw new Invalid('Operações demais.');
      let v = 0;
      for (const op of ops) v = await applyWrite(db, actor, op);
      return send(res, 200, { ok: true, v });
    }

    // ----- arquivos -----
    if (r === 'files' && method === 'POST') {
      const raw = await readRaw(req, MAX_FILE);
      if (!raw.length) throw new Invalid('Arquivo vazio.');
      if (raw.length > MAX_FILE) throw new HttpError(413, 'O arquivo excede 4 MB.');
      const name = String(url.searchParams.get('name') || 'arquivo').replace(/[\r\n"\\/]/g, '_').slice(0, 120);
      const type = String(url.searchParams.get('type') || 'application/octet-stream').slice(0, 100);
      const id = 'f' + crypto.randomBytes(10).toString('hex');
      await db.query('INSERT INTO gtarp_files (id, name, type, size, data_b64, owner, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)', [id, name, type, raw.length, raw.toString('base64'), actor.id, Date.now()]);
      return send(res, 200, { id, contentType: type, sizeBytes: raw.length });
    }
    if ((m = r.match(/^files\/([A-Za-z0-9]+)$/)) && method === 'GET') {
      const f = (await db.query('SELECT name, type, data_b64 FROM gtarp_files WHERE id = $1', [m[1]]))[0];
      if (!f) throw new HttpError(404, 'Arquivo não encontrado.');
      const buf = Buffer.from(f.data_b64, 'base64');
      const inline = /^image\/(png|jpe?g|gif|webp)$/.test(f.type);
      res.statusCode = 200;
      res.setHeader('Content-Type', inline ? f.type : 'application/octet-stream');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(f.name)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      return res.end(buf);
    }
    throw new HttpError(404, 'Rota não encontrada.');
  } catch (e) {
    if (e instanceof HttpError || e instanceof Forbidden || e instanceof Invalid) return send(res, e.status, { error: e.message, code: e.code });
    console.error(e);
    return send(res, 500, { error: process.env.VERCEL ? 'Erro interno do servidor.' : String(e.message), code: 'server' });
  }
}
module.exports = handler;
