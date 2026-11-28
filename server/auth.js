'use strict';
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const COOKIE = 'gtarp_session';
const SESSION_DAYS = 14;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.VERCEL) throw new Error('SESSION_SECRET não configurada (mínimo 16 caracteres). Veja o README.');
  return 'dev-only-secret-change-me';
}

// ---------- senhas (scrypt + sal individual) ----------
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${key.toString('base64')}`;
}
async function verifyPassword(pw, stored) {
  try {
    const [alg, n, salt, hash] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const key = await scrypt(pw, Buffer.from(salt, 'base64'), 32, { N: +n, r: 8, p: 1 });
    const want = Buffer.from(hash, 'base64');
    return key.length === want.length && crypto.timingSafeEqual(key, want);
  } catch { return false; }
}
// custo equivalente para usuário inexistente (evita revelar quais usuários existem)
async function fakeVerify(pw) { await scrypt(pw, Buffer.alloc(16), 32, { N: 16384, r: 8, p: 1 }); }

// ---------- sessão: token assinado (HMAC-SHA256) em cookie HttpOnly ----------
const b64u = b => Buffer.from(b).toString('base64url');
function sign(payload) {
  const body = b64u(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function verifyToken(tok) {
  if (!tok || typeof tok !== 'string' || !tok.includes('.')) return null;
  const [body, mac] = tok.split('.');
  const want = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.e > Date.now() ? p : null;
  } catch { return null; }
}
const makeToken = (uid, pwVer) => sign({ u: uid, v: pwVer, e: Date.now() + SESSION_DAYS * 864e5 });
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function isHttps(req) { return req.headers['x-forwarded-proto'] === 'https' || !!process.env.VERCEL; }
function setCookie(res, req, token) {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 86400}`];
  if (isHttps(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
function clearCookie(res, req) {
  const parts = [`${COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
const tokenFromReq = req => parseCookies(req)[COOKIE];

module.exports = { hashPassword, verifyPassword, fakeVerify, makeToken, verifyToken, setCookie, clearCookie, tokenFromReq };
