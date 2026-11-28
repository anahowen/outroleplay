'use strict';
/**
 * Camada de banco de dados.
 *  - Produção (Vercel): Postgres serverless da Neon, via DATABASE_URL / POSTGRES_URL.
 *  - Desenvolvimento local: PGlite (Postgres embutido) — salvo em .data/ ou em memória.
 * Todas as consultas usam parâmetros ($1, $2…) — nunca concatenação de texto.
 */
let _db = null;
let _initPromise = null;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id text PRIMARY KEY,
     username text UNIQUE NOT NULL,
     pw_hash text NOT NULL,
     pw_ver integer NOT NULL DEFAULT 1,
     must_change boolean NOT NULL DEFAULT false,
     created_at bigint NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS docs (
     coll text NOT NULL,
     id text NOT NULL,
     data jsonb NOT NULL,
     updated_at bigint NOT NULL,
     PRIMARY KEY (coll, id))`,
  `CREATE TABLE IF NOT EXISTS files (
     id text PRIMARY KEY,
     name text NOT NULL,
     type text NOT NULL,
     size integer NOT NULL,
     data_b64 text NOT NULL,
     owner text NOT NULL,
     created_at bigint NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (k text PRIMARY KEY, v bigint NOT NULL)`,
  `INSERT INTO meta (k, v) VALUES ('version', 1) ON CONFLICT (k) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS attempts (k text PRIMARY KEY, n integer NOT NULL, until bigint NOT NULL)`,
];

async function create() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
  if (url) {
    const { neon } = require('@neondatabase/serverless');
    const sql = neon(url);
    return { kind: 'neon', query: async (text, params = []) => sql.query(text, params) };
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL não configurada. Conecte um banco Neon ao projeto (veja o README).');
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = process.env.PGLITE_DIR === 'memory' ? new PGlite() : new PGlite(process.env.PGLITE_DIR || '.data/pglite');
  await pg.waitReady;
  return { kind: 'pglite', query: async (text, params = []) => (await pg.query(text, params)).rows };
}

async function getDb() {
  if (_db) return _db;
  if (!_initPromise) {
    _initPromise = (async () => {
      const db = await create();
      for (const stmt of SCHEMA) await db.query(stmt);
      _db = db;
      return db;
    })().catch(e => { _initPromise = null; throw e; });
  }
  return _initPromise;
}
module.exports = { getDb };
