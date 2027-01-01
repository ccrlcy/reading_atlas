#!/usr/bin/env node
/**
 * PR #13 verification — Creator Studio API handler tests (worker/index.ts).
 *
 * Bundles `worker/index.ts` with esbuild (already in node_modules) and runs every
 * `/api/creations*` route against an in-memory D1 mock — no network, no Cloudflare
 * account, no wrangler:
 *
 *   health / 503 db_unconfigured · X-Owner-Token 401 · owner A/B 403 isolation
 *   GET/POST /api/creations (kind filter, sourceCount, v1 snapshot, sources[])
 *   GET/PUT/DELETE /api/creations/:id (version bump on title/body change, source replace)
 *   GET /api/creations/:id/versions (newest first) · cascade delete
 *   400 / 404 / 405 / 409 / 413 validation · migration 0002 schema · journal regression
 */
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
import { readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* Cloudflare Workers expose Web Crypto as a global; Node needs the polyfill. */
if (!globalThis.crypto || !globalThis.crypto.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/* ------------------------------------------------------------------ */
/* In-memory D1 mock (matches the exact SQL used by worker/index.ts)   */
/* ------------------------------------------------------------------ */

class InMemoryD1 {
  constructor() {
    this.creations = new Map();
    this.versions = new Map(); // id -> row
    this.sources = new Map(); // id -> row
    this.journals = new Map();
    this.spaces = new Map();
    this.queries = [];
  }

  prepare(sql) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    const db = this;
    return {
      values: [],
      bind(...values) {
        this.values = values;
        return this;
      },
      async first() {
        db.queries.push({ mode: 'first', sql: norm });
        return db.#first(norm, this.values);
      },
      async all() {
        db.queries.push({ mode: 'all', sql: norm });
        return { results: db.#all(norm, this.values), success: true };
      },
      async run() {
        db.queries.push({ mode: 'run', sql: norm });
        return { success: true, meta: { changes: db.#run(norm, this.values) } };
      }
    };
  }

  #creationRow(row) {
    return row ? { ...row } : null;
  }

  #first(sql, v) {
    if (
      sql ===
      'SELECT id, owner_hash, kind, title, body, status, current_version, created_at, updated_at FROM creations WHERE id = ?'
    ) {
      return this.#creationRow(this.creations.get(v[0]));
    }
    if (sql === 'SELECT owner_hash FROM creations WHERE id = ?') {
      const row = this.creations.get(v[0]);
      return row ? { owner_hash: row.owner_hash } : null;
    }
    if (sql === 'SELECT payload_json, updated_at FROM journals WHERE owner_hash = ?') {
      const row = this.journals.get(v[0]);
      return row ? { payload_json: row.payload_json, updated_at: row.updated_at } : null;
    }
    throw new Error(`InMemoryD1: unhandled first() SQL → ${sql}`);
  }

  #all(sql, v) {
    const baseSelect =
      'SELECT c.id, c.kind, c.title, c.body, c.status, c.current_version, c.created_at, c.updated_at, (SELECT COUNT(*) FROM creation_sources s WHERE s.creation_id = c.id) AS source_count FROM creations c';
    if (sql === `${baseSelect} WHERE c.owner_hash = ? ORDER BY c.updated_at DESC`) {
      return [...this.creations.values()]
        .filter((row) => row.owner_hash === v[0])
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map((row) => ({ ...this.#summary(row) }));
    }
    if (sql === `${baseSelect} WHERE c.owner_hash = ? AND c.kind = ? ORDER BY c.updated_at DESC`) {
      return [...this.creations.values()]
        .filter((row) => row.owner_hash === v[0] && row.kind === v[1])
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map((row) => ({ ...this.#summary(row) }));
    }
    if (
      sql ===
      'SELECT id, book_id, quote_id, author_name, book_title, excerpt, created_at FROM creation_sources WHERE creation_id = ? ORDER BY created_at ASC'
    ) {
      return [...this.sources.values()]
        .filter((row) => row.creation_id === v[0])
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((row) => ({ ...row }));
    }
    if (
      sql ===
      'SELECT id, version_number, title, body, created_at FROM creation_versions WHERE creation_id = ? ORDER BY version_number DESC'
    ) {
      return [...this.versions.values()]
        .filter((row) => row.creation_id === v[0])
        .sort((a, b) => b.version_number - a.version_number)
        .map((row) => ({ ...row }));
    }
    throw new Error(`InMemoryD1: unhandled all() SQL → ${sql}`);
  }

  #summary(row) {
    let count = 0;
    for (const s of this.sources.values()) if (s.creation_id === row.id) count++;
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      status: row.status,
      current_version: row.current_version,
      created_at: row.created_at,
      updated_at: row.updated_at,
      source_count: count
    };
  }

  #run(sql, v) {
    if (
      sql ===
      'INSERT INTO creations (id, owner_hash, kind, title, body, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ) {
      if (this.creations.has(v[0])) throw new Error('UNIQUE constraint failed: creations.id');
      this.creations.set(v[0], {
        id: v[0],
        owner_hash: v[1],
        kind: v[2],
        title: v[3],
        body: v[4],
        status: v[5],
        current_version: v[6],
        created_at: v[7],
        updated_at: v[8]
      });
      return 1;
    }
    if (
      sql ===
      'INSERT INTO creation_versions (id, creation_id, version_number, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ) {
      for (const row of this.versions.values()) {
        if (row.creation_id === v[1] && row.version_number === v[2]) {
          throw new Error('UNIQUE constraint failed: creation_versions.creation_id, creation_versions.version_number');
        }
      }
      if (this.versions.has(v[0])) throw new Error('UNIQUE constraint failed: creation_versions.id');
      this.versions.set(v[0], {
        id: v[0],
        creation_id: v[1],
        version_number: v[2],
        title: v[3],
        body: v[4],
        created_at: v[5]
      });
      return 1;
    }
    if (
      sql ===
      'INSERT INTO creation_sources (id, creation_id, book_id, quote_id, author_name, book_title, excerpt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ) {
      if (this.sources.has(v[0])) throw new Error('UNIQUE constraint failed: creation_sources.id');
      this.sources.set(v[0], {
        id: v[0],
        creation_id: v[1],
        book_id: v[2],
        quote_id: v[3],
        author_name: v[4],
        book_title: v[5],
        excerpt: v[6],
        created_at: v[7]
      });
      return 1;
    }
    if (sql === 'UPDATE creations SET kind = ?, title = ?, body = ?, status = ?, current_version = ?, updated_at = ? WHERE id = ?') {
      const row = this.creations.get(v[6]);
      if (!row) return 0;
      row.kind = v[0];
      row.title = v[1];
      row.body = v[2];
      row.status = v[3];
      row.current_version = v[4];
      row.updated_at = v[5];
      return 1;
    }
    if (sql === 'DELETE FROM creation_sources WHERE creation_id = ?') {
      let n = 0;
      for (const [id, row] of this.sources) {
        if (row.creation_id === v[0]) {
          this.sources.delete(id);
          n++;
        }
      }
      return n;
    }
    if (sql === 'DELETE FROM creation_versions WHERE creation_id = ?') {
      let n = 0;
      for (const [id, row] of this.versions) {
        if (row.creation_id === v[0]) {
          this.versions.delete(id);
          n++;
        }
      }
      return n;
    }
    if (sql === 'DELETE FROM creations WHERE id = ?') {
      return this.creations.delete(v[0]) ? 1 : 0;
    }
    if (
      sql ===
      'INSERT INTO journals (owner_hash, payload_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner_hash) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at'
    ) {
      this.journals.set(v[0], { payload_json: v[1], updated_at: v[2] });
      return 1;
    }
    throw new Error(`InMemoryD1: unhandled run() SQL → ${sql}`);
  }
}

/* ------------------------------------------------------------------ */
/* Test harness                                                        */
/* ------------------------------------------------------------------ */

const outfile = join(tmpdir(), `ra-creator-api-test-${process.pid}.mjs`);
await build({
  entryPoints: [join(REPO, 'worker/index.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile,
  logLevel: 'silent'
});
const mod = await import(pathToFileURL(outfile).href);
const worker = mod.default;

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    results.push({ ok: true, name });
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    results.push({ ok: false, name, detail });
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const BASE = 'https://reading-atlas.example.workers.dev';
async function call(env, method, path, opts = {}) {
  const headers = { ...(opts.headers ?? {}) };
  if (opts.token !== undefined) headers['X-Owner-Token'] = opts.token;
  let body;
  if (opts.body !== undefined) {
    body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    if (!headers['content-type']) headers['content-type'] = 'application/json';
  }
  const req = new Request(`${BASE}${path}`, { method, headers, body });
  const res = await worker.fetch(req, env);
  let data = null;
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    data = await res.text();
  }
  return { status: res.status, data, headers: res.headers };
}

const TOKEN_A = '2f1c9e5a-8b3d-4c17-9a60-1d2e3f4a5b6c';
const TOKEN_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function sourceA() {
  return {
    quoteId: 'aurelius-iv-7',
    bookId: 'aurelius-iv-7',
    authorName: '마르쿠스 아우렐리우스 · Marcus Aurelius',
    bookTitle: '명상록 (Meditations)',
    excerpt: '네 의견을 걷어내라. 그러면 “나는 상처받았다”는 불평도 함께 걷힌다.'
  };
}
function sourceB() {
  return {
    quoteId: 'seneca-01',
    bookId: 'seneca-01',
    authorName: '세네카 · Seneca',
    bookTitle: '편지 (Letters)',
    excerpt: '우리는 시간을 아끼지 않는다.'
  };
}

const db = new InMemoryD1();
const env = { DB: db };
const CREATION_ID = 'cr_test0001';

/* ------------------------------------------------------------------ */
/* 1. Health & db_unconfigured 503                                     */
/* ------------------------------------------------------------------ */
console.log('\n[1] /api/health & db_unconfigured 503');
{
  const h = await call({}, 'GET', '/api/health');
  check('health without DB → 200 { ok:true, db:"unconfigured" }', h.status === 200 && h.data.ok === true && h.data.db === 'unconfigured');
  const h2 = await call(env, 'GET', '/api/health');
  check('health with DB → 200 { ok:true, db:"d1" }', h2.status === 200 && h2.data.ok === true && h2.data.db === 'd1');

  const routes = [
    ['GET', '/api/creations'],
    ['POST', '/api/creations'],
    ['GET', `/api/creations/${CREATION_ID}`],
    ['PUT', `/api/creations/${CREATION_ID}`],
    ['DELETE', `/api/creations/${CREATION_ID}`],
    ['GET', `/api/creations/${CREATION_ID}/versions`]
  ];
  let all503 = true;
  for (const [m, p] of routes) {
    const r = await call({}, m, p, { token: TOKEN_A, body: m === 'POST' || m === 'PUT' ? { kind: 'quote', title: 't', body: 'b' } : undefined });
    if (!(r.status === 503 && r.data && r.data.ok === false && r.data.reason === 'db_unconfigured')) {
      all503 = false;
      console.log(`    ${m} ${p} → ${r.status} ${JSON.stringify(r.data)}`);
    }
  }
  check('all 6 creation routes → 503 { ok:false, reason:"db_unconfigured" } when DB missing', all503);
}

/* ------------------------------------------------------------------ */
/* 2. Owner token validation                                           */
/* ------------------------------------------------------------------ */
console.log('\n[2] X-Owner-Token validation (401)');
{
  const rMissing = await call(env, 'GET', '/api/creations');
  check('GET /api/creations without token → 401 missing_owner_token', rMissing.status === 401 && rMissing.data.reason === 'missing_owner_token', JSON.stringify(rMissing.data));
  const rShort = await call(env, 'POST', '/api/creations', { token: 'short-token-123', body: { kind: 'quote', title: 't', body: 'b' } });
  check('POST /api/creations token < 16 chars → 401 invalid_owner_token', rShort.status === 401 && rShort.data.reason === 'invalid_owner_token', JSON.stringify(rShort.data));
  const rVersions = await call(env, 'GET', `/api/creations/${CREATION_ID}/versions`);
  check('GET versions without token → 401', rVersions.status === 401 && rVersions.data.reason === 'missing_owner_token');
}

/* ------------------------------------------------------------------ */
/* 3. POST create — v1 snapshot + sources                              */
/* ------------------------------------------------------------------ */
console.log('\n[3] POST /api/creations');
{
  const create = await call(env, 'POST', '/api/creations', {
    token: TOKEN_A,
    body: {
      id: CREATION_ID,
      kind: 'margin_note',
      title: '명상록 · 마르쿠스 아우렐리우스',
      body: '네 의견을 걷어내라.\n\n이 문장을 읽고 떠오른 생각을 적어 보세요.',
      status: 'saved',
      createdAt: '2027-01-01T10:00:00.000Z',
      updatedAt: '2027-01-01T10:00:00.000Z',
      sources: [sourceA()]
    }
  });
  const c = create.data?.creation;
  check('POST create → 201 { ok:true, creation }', create.status === 201 && create.data?.ok === true && !!c, `${create.status} ${JSON.stringify(create.data).slice(0, 200)}`);
  check('creation fields: id/kind/title/body/status/currentVersion=1', c?.id === CREATION_ID && c?.kind === 'margin_note' && c?.title === '명상록 · 마르쿠스 아우렐리우스' && c?.body.includes('\n\n') && c?.status === 'saved' && c?.currentVersion === 1, JSON.stringify(c).slice(0, 220));
  check('creation response never contains owner_hash / ownerHash / raw token', !JSON.stringify(create.data).includes('owner_hash') && !JSON.stringify(create.data).includes('ownerHash') && !JSON.stringify(create.data).includes(TOKEN_A));
  check('sources[] persisted with attribution (1 source, bookTitle/excerpt/quoteId)', Array.isArray(c?.sources) && c.sources.length === 1 && c.sources[0].bookTitle === '명상록 (Meditations)' && c.sources[0].quoteId === 'aurelius-iv-7' && /src_/.test(c.sources[0].id) && c.sources[0].excerpt.includes('의견'), JSON.stringify(c?.sources));

  const row = db.creations.get(CREATION_ID);
  check('DB: owner_hash is 64-hex SHA-256 (not raw token), status saved, current_version 1', row && /^[0-9a-f]{64}$/.test(row.owner_hash) && row.owner_hash !== TOKEN_A && row.status === 'saved' && row.current_version === 1);
  const vRows = [...db.versions.values()].filter((v) => v.creation_id === CREATION_ID);
  check('DB: creation_versions has v1 snapshot with title/body', vRows.length === 1 && vRows[0].version_number === 1 && vRows[0].title === c.title && vRows[0].body === c.body);

  const gen = await call(env, 'POST', '/api/creations', {
    token: TOKEN_A,
    body: { kind: 'quote', title: '자동 생성 id', body: '본문' }
  });
  check('POST without id generates cr_… id; status defaults to draft', gen.status === 201 && /^cr_[0-9a-f]{20}$/.test(gen.data.creation.id) && gen.data.creation.status === 'draft' && gen.data.creation.currentVersion === 1, JSON.stringify(gen.data).slice(0, 200));
  check('POST without sources → sources []', Array.isArray(gen.data.creation.sources) && gen.data.creation.sources.length === 0);

  const dup = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { id: CREATION_ID, kind: 'quote', title: 'dup', body: 'x' } });
  check('POST duplicate id (same owner) → 409 creation_exists', dup.status === 409 && dup.data.reason === 'creation_exists', `${dup.status} ${JSON.stringify(dup.data)}`);
  const dupB = await call(env, 'POST', '/api/creations', { token: TOKEN_B, body: { id: CREATION_ID, kind: 'quote', title: '탈취', body: 'x' } });
  check('POST existing id as owner B → 403 forbidden', dupB.status === 403 && dupB.data.reason === 'forbidden', `${dupB.status} ${JSON.stringify(dupB.data)}`);
}

/* ------------------------------------------------------------------ */
/* 4. GET /api/creations — list, filter, isolation                     */
/* ------------------------------------------------------------------ */
console.log('\n[4] GET /api/creations');
{
  const listA = await call(env, 'GET', '/api/creations', { token: TOKEN_A });
  check('GET /api/creations (owner A) → 2 creations', listA.status === 200 && listA.data.ok === true && listA.data.creations.length === 2, JSON.stringify(listA.data).slice(0, 200));
  const first = listA.data.creations[0];
  check('list summary: excerpt/currentVersion/sourceCount/createdAt/updatedAt', typeof first.excerpt === 'string' && typeof first.currentVersion === 'number' && typeof first.sourceCount === 'number' && typeof first.createdAt === 'string' && typeof first.updatedAt === 'string', JSON.stringify(first));
  const target = listA.data.creations.find((c) => c.id === CREATION_ID);
  check('list carries sourceCount=1 for the creation with a source', target && target.sourceCount === 1, JSON.stringify(target));
  check('list never exposes owner_hash or full sources', !JSON.stringify(listA.data).includes('owner_hash') && !('sources' in first));

  const filtered = await call(env, 'GET', '/api/creations?kind=margin_note', { token: TOKEN_A });
  check('GET ?kind=margin_note → only that kind', filtered.status === 200 && filtered.data.creations.length === 1 && filtered.data.creations[0].id === CREATION_ID, JSON.stringify(filtered.data).slice(0, 200));
  const filteredNone = await call(env, 'GET', '/api/creations?kind=essay', { token: TOKEN_A });
  check('GET ?kind=essay → empty list', filteredNone.status === 200 && filteredNone.data.creations.length === 0);
  const badKind = await call(env, 'GET', '/api/creations?kind=poem', { token: TOKEN_A });
  check('GET ?kind=poem → 400 invalid_kind', badKind.status === 400 && badKind.data.reason === 'invalid_kind');

  const listB = await call(env, 'GET', '/api/creations', { token: TOKEN_B });
  check('GET /api/creations (owner B) → 0 (owner isolation)', listB.status === 200 && listB.data.creations.length === 0);
}

/* ------------------------------------------------------------------ */
/* 5. GET /api/creations/:id — detail + 403/404                        */
/* ------------------------------------------------------------------ */
console.log('\n[5] GET /api/creations/:id');
{
  const detail = await call(env, 'GET', `/api/creations/${CREATION_ID}`, { token: TOKEN_A });
  check('GET detail (owner A) → 200 with sources[]', detail.status === 200 && detail.data.creation.id === CREATION_ID && detail.data.creation.sources.length === 1 && detail.data.creation.sources[0].authorName.includes('아우렐리우스'), JSON.stringify(detail.data).slice(0, 200));
  const forbidden = await call(env, 'GET', `/api/creations/${CREATION_ID}`, { token: TOKEN_B });
  check('GET detail (owner B) → 403 forbidden', forbidden.status === 403 && forbidden.data.reason === 'forbidden' && !JSON.stringify(forbidden.data).includes('명상록'));
  const missing = await call(env, 'GET', '/api/creations/cr_does_not_exist', { token: TOKEN_A });
  check('GET unknown id → 404 not_found', missing.status === 404 && missing.data.reason === 'not_found');
  const badId = await call(env, 'GET', '/api/creations/bad%20id', { token: TOKEN_A });
  check('GET invalid id → 400 invalid_id', badId.status === 400 && badId.data.reason === 'invalid_id');
}

/* ------------------------------------------------------------------ */
/* 6. PUT /api/creations/:id — versioning + sources                    */
/* ------------------------------------------------------------------ */
console.log('\n[6] PUT /api/creations/:id');
{
  /* same title/body → no bump */
  const same = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, {
    token: TOKEN_A,
    body: { title: '명상록 · 마르쿠스 아우렐리우스', body: '네 의견을 걷어내라.\n\n이 문장을 읽고 떠오른 생각을 적어 보세요.' }
  });
  check('PUT unchanged title/body → versioned:false, currentVersion stays 1', same.status === 200 && same.data.ok === true && same.data.versioned === false && same.data.creation.currentVersion === 1, JSON.stringify(same.data).slice(0, 200));
  check('PUT without sources field keeps existing sources (1)', same.data.creation.sources.length === 1);

  /* body changed → v2, sources omitted → kept */
  const v2 = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, {
    token: TOKEN_A,
    body: { body: '네 의견을 걷어내라.\n\n오늘의 생각: 판단을 내려놓는 연습.' }
  });
  check('PUT body change → versioned:true, currentVersion 2', v2.status === 200 && v2.data.versioned === true && v2.data.creation.currentVersion === 2, JSON.stringify(v2.data).slice(0, 200));
  check('PUT omitted sources → sources untouched (still 1)', v2.data.creation.sources.length === 1 && v2.data.creation.sources[0].quoteId === 'aurelius-iv-7');
  check('PUT body newlines preserved', v2.data.creation.body === '네 의견을 걷어내라.\n\n오늘의 생각: 판단을 내려놓는 연습.');

  /* title changed + sources replaced → v3 */
  const v3 = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, {
    token: TOKEN_A,
    body: { title: '명상록 — 판단을 내려놓기', kind: 'impression', status: 'saved', sources: [sourceB(), sourceA()] }
  });
  check('PUT title change → versioned:true, currentVersion 3, kind/status updated', v3.status === 200 && v3.data.versioned === true && v3.data.creation.currentVersion === 3 && v3.data.creation.kind === 'impression' && v3.data.creation.status === 'saved', JSON.stringify(v3.data).slice(0, 200));
  check('PUT sources[] provided → replaced (2 sources, old row gone)', v3.data.creation.sources.length === 2 && v3.data.creation.sources.some((s) => s.quoteId === 'seneca-01') && [...db.sources.values()].filter((s) => s.creation_id === CREATION_ID).length === 2 && new Set(v3.data.creation.sources.map((s) => s.quoteId)).size === 2, JSON.stringify(v3.data.creation.sources));

  /* sources [] explicit → cleared, no version bump */
  const v3clear = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: { sources: [] } });
  check('PUT sources:[] → cleared with no version bump (still 3)', v3clear.status === 200 && v3clear.data.versioned === false && v3clear.data.creation.currentVersion === 3 && v3clear.data.creation.sources.length === 0);
  /* restore one source for later versions/detail checks */
  const v3src = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: { sources: [sourceA()] } });
  check('PUT sources restored (1 source, no bump)', v3src.status === 200 && v3src.data.versioned === false && v3src.data.creation.sources.length === 1);

  const putB = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_B, body: { title: '탈취 시도', body: 'hack' } });
  check('PUT as owner B → 403 forbidden', putB.status === 403 && putB.data.reason === 'forbidden');
  check('owner A row untouched after forbidden PUT', db.creations.get(CREATION_ID).title === '명상록 — 판단을 내려놓기' && db.creations.get(CREATION_ID).current_version === 3);
  const putMissing = await call(env, 'PUT', '/api/creations/cr_nope', { token: TOKEN_A, body: { title: 'x' } });
  check('PUT unknown id → 404 not_found', putMissing.status === 404 && putMissing.data.reason === 'not_found');
}

/* ------------------------------------------------------------------ */
/* 7. GET /api/creations/:id/versions                                  */
/* ------------------------------------------------------------------ */
console.log('\n[7] GET /api/creations/:id/versions');
{
  const vers = await call(env, 'GET', `/api/creations/${CREATION_ID}/versions`, { token: TOKEN_A });
  const v = vers.data?.versions ?? [];
  check('GET versions → 200, 3 snapshots newest first [3,2,1]', vers.status === 200 && v.length === 3 && v[0].versionNumber === 3 && v[1].versionNumber === 2 && v[2].versionNumber === 1, JSON.stringify(v.map((x) => x.versionNumber)));
  check('v2 snapshot keeps the v2 body; v3 snapshot keeps the v3 title', v[1].body.includes('오늘의 생각') && v[0].title === '명상록 — 판단을 내려놓기' && v[2].title === '명상록 · 마르쿠스 아우렐리우스');
  check('versions never expose owner_hash', !JSON.stringify(vers.data).includes('owner_hash'));
  const versB = await call(env, 'GET', `/api/creations/${CREATION_ID}/versions`, { token: TOKEN_B });
  check('GET versions as owner B → 403 forbidden', versB.status === 403 && versB.data.reason === 'forbidden');
  const versMissing = await call(env, 'GET', '/api/creations/cr_nope/versions', { token: TOKEN_A });
  check('GET versions unknown id → 404 not_found', versMissing.status === 404 && versMissing.data.reason === 'not_found');
  const versMethod = await call(env, 'POST', `/api/creations/${CREATION_ID}/versions`, { token: TOKEN_A, body: {} });
  check('POST versions → 405 method_not_allowed', versMethod.status === 405 && versMethod.data.reason === 'method_not_allowed');
}

/* ------------------------------------------------------------------ */
/* 8. Validation — 400 / 405 / 409 / 413                               */
/* ------------------------------------------------------------------ */
console.log('\n[8] Validation (400 / 405 / 409 / 413)');
{
  const badJson = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: '{not json' });
  check('POST malformed JSON → 400 invalid_json', badJson.status === 400 && badJson.data.reason === 'invalid_json');
  const emptyBody = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: '' });
  check('POST empty body → 400 invalid_json', emptyBody.status === 400 && emptyBody.data.reason === 'invalid_json');
  const badKind = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { kind: 'poem', title: 'x', body: 'y' } });
  check('POST invalid kind → 400 invalid_kind', badKind.status === 400 && badKind.data.reason === 'invalid_kind');
  const noTitle = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { kind: 'quote', title: '   ', body: 'y' } });
  check('POST empty title → 400 invalid_title', noTitle.status === 400 && noTitle.data.reason === 'invalid_title');
  const longTitle = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { kind: 'quote', title: '가'.repeat(201), body: 'y' } });
  check('POST title > 200 chars → 400 title_too_long', longTitle.status === 400 && longTitle.data.reason === 'title_too_long');
  const badStatus = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { kind: 'quote', title: 'x', body: 'y', status: 'published' } });
  check('POST invalid status → 400 invalid_status', badStatus.status === 400 && badStatus.data.reason === 'invalid_status');
  const badSources = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { kind: 'quote', title: 'x', body: 'y', sources: 'nope' } });
  check('POST sources not an array → 400 invalid_sources', badSources.status === 400 && badSources.data.reason === 'invalid_sources');
  const badId = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: { id: 'bad id!', kind: 'quote', title: 'x', body: 'y' } });
  check('POST invalid id → 400 invalid_id', badId.status === 400 && badId.data.reason === 'invalid_id');

  const big = JSON.stringify({ kind: 'essay', title: 'big', body: 'x'.repeat(70 * 1024) });
  const bigPost = await call(env, 'POST', '/api/creations', { token: TOKEN_A, body: big });
  check('POST payload > 64 KB → 413 payload_too_large', bigPost.status === 413 && bigPost.data.reason === 'payload_too_large', `${bigPost.status} ${JSON.stringify(bigPost.data)}`);
  const bigPut = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: big });
  check('PUT payload > 64 KB → 413 payload_too_large', bigPut.status === 413 && bigPut.data.reason === 'payload_too_large');

  const putBadKind = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: { kind: 'poem' } });
  check('PUT invalid kind → 400 invalid_kind', putBadKind.status === 400 && putBadKind.data.reason === 'invalid_kind');
  const putLongTitle = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: { title: '가'.repeat(201) } });
  check('PUT title > 200 chars → 400 title_too_long', putLongTitle.status === 400 && putLongTitle.data.reason === 'title_too_long');
  const putBadStatus = await call(env, 'PUT', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: { status: 'nope' } });
  check('PUT invalid status → 400 invalid_status', putBadStatus.status === 400 && putBadStatus.data.reason === 'invalid_status');

  const delList = await call(env, 'DELETE', '/api/creations', { token: TOKEN_A });
  check('DELETE /api/creations → 405 method_not_allowed', delList.status === 405 && delList.data.reason === 'method_not_allowed');
  const patch = await call(env, 'PATCH', `/api/creations/${CREATION_ID}`, { token: TOKEN_A, body: {} });
  check('PATCH /api/creations/:id → 405 method_not_allowed', patch.status === 405 && patch.data.reason === 'method_not_allowed');
  const unknown = await call(env, 'GET', '/api/creations/x/y/z/w', { token: TOKEN_A });
  check('unknown /api/creations sub-route → 404 not_found', unknown.status === 404 && unknown.data.reason === 'not_found');
  check('rejected requests did not mutate the row', db.creations.get(CREATION_ID).current_version === 3 && db.creations.get(CREATION_ID).title === '명상록 — 판단을 내려놓기');
}

/* ------------------------------------------------------------------ */
/* 9. DELETE — owner isolation + cascade                               */
/* ------------------------------------------------------------------ */
console.log('\n[9] DELETE /api/creations/:id (cascade)');
{
  check('before delete: 3 version rows + 1 source row exist for the creation', [...db.versions.values()].filter((v) => v.creation_id === CREATION_ID).length === 3 && [...db.sources.values()].filter((s) => s.creation_id === CREATION_ID).length === 1);
  const delB = await call(env, 'DELETE', `/api/creations/${CREATION_ID}`, { token: TOKEN_B });
  check('DELETE as owner B → 403 forbidden (row intact)', delB.status === 403 && delB.data.reason === 'forbidden' && db.creations.has(CREATION_ID));
  const delMissing = await call(env, 'DELETE', '/api/creations/cr_nope', { token: TOKEN_A });
  check('DELETE unknown id → 404 not_found', delMissing.status === 404 && delMissing.data.reason === 'not_found');
  const del = await call(env, 'DELETE', `/api/creations/${CREATION_ID}`, { token: TOKEN_A });
  check('DELETE as owner A → 200 deleted + cascade counts (3 versions, 1 source)', del.status === 200 && del.data.ok === true && del.data.deleted === CREATION_ID && del.data.versionsDeleted === 3 && del.data.sourcesDeleted === 1, JSON.stringify(del.data));
  check('cascade: creation, versions and sources all gone from DB', !db.creations.has(CREATION_ID) && [...db.versions.values()].filter((v) => v.creation_id === CREATION_ID).length === 0 && [...db.sources.values()].filter((s) => s.creation_id === CREATION_ID).length === 0);
  const after = await call(env, 'GET', `/api/creations/${CREATION_ID}`, { token: TOKEN_A });
  check('detail after delete → 404 not_found', after.status === 404 && after.data.reason === 'not_found');
  const afterV = await call(env, 'GET', `/api/creations/${CREATION_ID}/versions`, { token: TOKEN_A });
  check('versions after delete → 404 not_found', afterV.status === 404 && afterV.data.reason === 'not_found');
  const listA = await call(env, 'GET', '/api/creations', { token: TOKEN_A });
  check('owner A list has 1 remaining creation (the generated-id one)', listA.data.creations.length === 1);
}

/* ------------------------------------------------------------------ */
/* 10. Migration schema + journal regression                           */
/* ------------------------------------------------------------------ */
console.log('\n[10] migrations/0002_creator_studio.sql + regression');
{
  const sql = readFileSync(join(REPO, 'migrations/0002_creator_studio.sql'), 'utf8');
  const block = (name) => {
    const start = sql.indexOf(`CREATE TABLE IF NOT EXISTS ${name}`);
    const next = sql.indexOf('CREATE TABLE IF NOT EXISTS', start + 10);
    return sql.slice(start, next === -1 ? sql.indexOf('CREATE INDEX', start) : next);
  };
  const creations = block('creations');
  const versions = block('creation_versions');
  const sources = block('creation_sources');
  check('creations: all 9 columns + defaults', ['id TEXT PRIMARY KEY', 'owner_hash TEXT NOT NULL', 'kind TEXT NOT NULL', 'title TEXT NOT NULL', 'body TEXT NOT NULL', "status TEXT NOT NULL DEFAULT 'draft'", 'current_version INTEGER NOT NULL DEFAULT 1', 'created_at TEXT NOT NULL', 'updated_at TEXT NOT NULL'].every((c) => creations.includes(c)), creations);
  check('creation_versions: columns + UNIQUE(creation_id, version_number)', ['id TEXT PRIMARY KEY', 'creation_id TEXT NOT NULL', 'version_number INTEGER NOT NULL', 'title TEXT NOT NULL', 'body TEXT NOT NULL', 'created_at TEXT NOT NULL', 'UNIQUE(creation_id, version_number)'].every((c) => versions.includes(c)), versions);
  check('creation_sources: nullable attribution columns', ['id TEXT PRIMARY KEY', 'creation_id TEXT NOT NULL', 'book_id TEXT', 'quote_id TEXT', 'author_name TEXT', 'book_title TEXT', 'excerpt TEXT', 'created_at TEXT NOT NULL'].every((c) => sources.includes(c)), sources);
  check('indexes: creations(owner_hash, updated_at DESC) · versions(creation_id, version_number DESC) · sources(creation_id)', /CREATE INDEX IF NOT EXISTS idx_creations_owner_updated ON creations\(owner_hash, updated_at DESC\)/.test(sql) && /CREATE INDEX IF NOT EXISTS idx_creation_versions_creation ON creation_versions\(creation_id, version_number DESC\)/.test(sql) && /CREATE INDEX IF NOT EXISTS idx_creation_sources_creation ON creation_sources\(creation_id\)/.test(sql));
  check('0002 does not alter/drop spaces or journals', !/ALTER TABLE\s+(spaces|journals)/i.test(sql) && !/DROP TABLE\s+(spaces|journals)/i.test(sql) && !/UPDATE\s+(spaces|journals)/i.test(sql));
  const init = readFileSync(join(REPO, 'migrations/0001_init.sql'), 'utf8');
  check('0001_init.sql still defines spaces + journals untouched', init.includes('CREATE TABLE IF NOT EXISTS spaces') && init.includes('CREATE TABLE IF NOT EXISTS journals'));

  const jPut = await call(env, 'PUT', '/api/journal', { token: TOKEN_A, body: { journal: { version: 1, quotes: {}, contemplationSeconds: 60, atlas: { visited: [], saved: [] }, updatedAt: '2027-01-01T00:00:00.000Z' } } });
  const jGet = await call(env, 'GET', '/api/journal', { token: TOKEN_A });
  check('journal routes still work after adding creations (no regression)', jPut.status === 200 && jGet.status === 200 && jGet.data.journal?.contemplationSeconds === 60);
}

try {
  unlinkSync(outfile);
} catch {
  /* ignore */
}

const total = results.length;
console.log(`\n===== CREATOR API TESTS: ${total - failed}/${total} passed =====`);
if (failed > 0) {
  console.log('FAILED:');
  results.filter((r) => !r.ok).forEach((r) => console.log(`  - ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`));
  process.exit(1);
}
