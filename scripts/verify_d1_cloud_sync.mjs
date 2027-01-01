#!/usr/bin/env node
/**
 * PR #12 verification — Cloudflare Workers + D1 API handler tests.
 *
 * Bundles `worker/index.ts` with esbuild (already in node_modules) and runs every API
 * route against an in-memory D1 mock — no network, no Cloudflare account, no wrangler:
 *
 *   health (unconfigured / d1) · db_unconfigured 503 · owner token 401/403 isolation
 *   PUT/GET/DELETE /api/spaces · payload sanitisation (ownerId stripped, bad furniture dropped)
 *   POST /api/spaces/:id/share (8-char slug, reuse, unlisted visibility)
 *   GET /api/share/:slug (sanitised, no owner_hash / ownerId) · 404/400
 *   413 payload limits (space 128 KB, journal 256 KB) · 400 invalid JSON / id / space
 *   GET/PUT /api/journal backup & restore · static ASSETS fallback · migration schema
 */
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
import { readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* Cloudflare Workers expose Web Crypto as a global; Node 18 needs the polyfill. */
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
    this.spaces = new Map();
    this.journals = new Map();
    this.queries = [];
  }

  prepare(sql) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    const db = this;
    const stmt = {
      values: [],
      bind(...values) {
        this.values = values;
        return this;
      },
      async first() {
        db.queries.push(norm);
        return db.#first(norm, this.values);
      },
      async all() {
        db.queries.push(norm);
        return { results: db.#all(norm, this.values), success: true };
      },
      async run() {
        db.queries.push(norm);
        return { success: true, meta: { changes: db.#run(norm, this.values) } };
      }
    };
    return stmt;
  }

  #first(sql, v) {
    if (sql === 'SELECT owner_hash, share_slug, visibility, created_at FROM spaces WHERE id = ?') {
      const row = this.spaces.get(v[0]);
      return row
        ? { owner_hash: row.owner_hash, share_slug: row.share_slug, visibility: row.visibility, created_at: row.created_at }
        : null;
    }
    if (sql === 'SELECT owner_hash FROM spaces WHERE id = ?') {
      const row = this.spaces.get(v[0]);
      return row ? { owner_hash: row.owner_hash } : null;
    }
    if (sql === 'SELECT id, owner_hash, share_slug FROM spaces WHERE id = ?') {
      const row = this.spaces.get(v[0]);
      return row ? { id: row.id, owner_hash: row.owner_hash, share_slug: row.share_slug } : null;
    }
    if (sql === 'SELECT 1 AS hit FROM spaces WHERE share_slug = ?') {
      for (const row of this.spaces.values()) {
        if (row.share_slug === v[0]) return { hit: 1 };
      }
      return null;
    }
    if (
      sql ===
      'SELECT id, title, theme_id, space_type, visibility, payload_json, updated_at, created_at FROM spaces WHERE share_slug = ?'
    ) {
      for (const row of this.spaces.values()) {
        if (row.share_slug === v[0]) {
          return {
            id: row.id,
            title: row.title,
            theme_id: row.theme_id,
            space_type: row.space_type,
            visibility: row.visibility,
            payload_json: row.payload_json,
            updated_at: row.updated_at,
            created_at: row.created_at
          };
        }
      }
      return null;
    }
    if (sql === 'SELECT payload_json, updated_at FROM journals WHERE owner_hash = ?') {
      const row = this.journals.get(v[0]);
      return row ? { payload_json: row.payload_json, updated_at: row.updated_at } : null;
    }
    throw new Error(`InMemoryD1: unhandled first() SQL → ${sql}`);
  }

  #all(sql, v) {
    if (
      sql ===
      'SELECT id, title, theme_id, space_type, visibility, share_slug, payload_json, updated_at, created_at FROM spaces WHERE owner_hash = ? ORDER BY updated_at DESC'
    ) {
      return [...this.spaces.values()]
        .filter((row) => row.owner_hash === v[0])
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map((row) => ({
          id: row.id,
          title: row.title,
          theme_id: row.theme_id,
          space_type: row.space_type,
          visibility: row.visibility,
          share_slug: row.share_slug,
          payload_json: row.payload_json,
          updated_at: row.updated_at,
          created_at: row.created_at
        }));
    }
    throw new Error(`InMemoryD1: unhandled all() SQL → ${sql}`);
  }

  #run(sql, v) {
    if (sql === 'UPDATE spaces SET title = ?, theme_id = ?, space_type = ?, visibility = ?, payload_json = ?, updated_at = ? WHERE id = ?') {
      const row = this.spaces.get(v[6]);
      if (!row) return 0;
      row.title = v[0];
      row.theme_id = v[1];
      row.space_type = v[2];
      row.visibility = v[3];
      row.payload_json = v[4];
      row.updated_at = v[5];
      return 1;
    }
    if (
      sql ===
      'INSERT INTO spaces (id, owner_hash, share_slug, visibility, title, theme_id, space_type, payload_json, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ) {
      this.spaces.set(v[0], {
        id: v[0],
        owner_hash: v[1],
        share_slug: v[2],
        visibility: v[3],
        title: v[4],
        theme_id: v[5],
        space_type: v[6],
        payload_json: v[7],
        updated_at: v[8],
        created_at: v[9]
      });
      return 1;
    }
    if (sql === 'DELETE FROM spaces WHERE id = ?') {
      return this.spaces.delete(v[0]) ? 1 : 0;
    }
    if (sql === "UPDATE spaces SET share_slug = ?, visibility = 'unlisted' WHERE id = ?") {
      const row = this.spaces.get(v[1]);
      if (!row) return 0;
      for (const other of this.spaces.values()) {
        if (other.id !== row.id && other.share_slug === v[0]) throw new Error('UNIQUE constraint failed: spaces.share_slug');
      }
      row.share_slug = v[0];
      row.visibility = 'unlisted';
      return 1;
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

const outfile = join(tmpdir(), `ra-worker-test-${process.pid}.mjs`);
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

const TOKEN_A = '2f1c9e5a-8b3d-4c17-9a60-1d2e3f4a5b6c'; // UUID-like, 36 chars
const TOKEN_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function makeBundle(id, overrides = {}) {
  const now = '2027-01-01T01:00:00.000Z';
  return {
    space: {
      id,
      ownerId: 'reader_local_secret',
      type: 'standalone',
      name: '새벽의 서재',
      description: '조용히 고전을 읽는 공간',
      themeId: 'cozy-reading-room',
      visibility: 'PRIVATE',
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: now,
      ...(overrides.space ?? {})
    },
    layout: {
      spaceId: id,
      version: 2,
      updatedAt: now,
      placements: [
        { id: 'p1', spaceId: id, furnitureType: 'desk', positionX: 0, positionY: 0, positionZ: -1, rotationY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 },
        { id: 'p2', spaceId: id, furnitureType: 'rug', positionX: 0, positionY: 0, positionZ: 0.25, rotationY: 0, scaleX: 1.1, scaleY: 1.1, scaleZ: 1.1 },
        { id: 'bad', spaceId: id, furnitureType: 'spaceship', positionX: 0, positionY: 0, positionZ: 0, rotationY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }
      ],
      ...(overrides.layout ?? {})
    }
  };
}

/* ------------------------------------------------------------------ */
/* 1. Health & unconfigured fallback                                   */
/* ------------------------------------------------------------------ */
console.log('\n[1] /api/health & db_unconfigured 503');
{
  const r = await call({}, 'GET', '/api/health');
  check('health without DB → 200 { ok:true, db:"unconfigured" }', r.status === 200 && r.data.ok === true && r.data.db === 'unconfigured', JSON.stringify(r.data));

  const db = new InMemoryD1();
  const env = { DB: db };
  const r2 = await call(env, 'GET', '/api/health');
  check('health with DB → 200 { ok:true, db:"d1" }', r2.status === 200 && r2.data.ok === true && r2.data.db === 'd1', JSON.stringify(r2.data));

  const unconfigured = [
    ['GET', '/api/spaces'],
    ['PUT', '/api/spaces/lib_abc123'],
    ['DELETE', '/api/spaces/lib_abc123'],
    ['POST', '/api/spaces/lib_abc123/share'],
    ['GET', '/api/journal'],
    ['PUT', '/api/journal'],
    ['GET', '/api/share/abcd1234']
  ];
  let all503 = true;
  for (const [m, p] of unconfigured) {
    const res = await call({}, m, p, { token: TOKEN_A, body: m === 'PUT' || m === 'POST' ? { journal: {} } : undefined });
    if (!(res.status === 503 && res.data && res.data.ok === false && res.data.reason === 'db_unconfigured')) {
      all503 = false;
      console.log(`    ${m} ${p} → ${res.status} ${JSON.stringify(res.data)}`);
    }
  }
  check('all owner/share routes → 503 { ok:false, reason:"db_unconfigured" } when DB missing', all503);
}

/* ------------------------------------------------------------------ */
/* 2. Owner token hashing & validation                                 */
/* ------------------------------------------------------------------ */
console.log('\n[2] X-Owner-Token validation & SHA-256 hashing');
{
  const db = new InMemoryD1();
  const env = { DB: db };
  const rMissing = await call(env, 'GET', '/api/spaces');
  check('missing token → 401 missing_owner_token', rMissing.status === 401 && rMissing.data.reason === 'missing_owner_token', JSON.stringify(rMissing.data));
  const rShort = await call(env, 'GET', '/api/spaces', { token: 'short-token-123' });
  check('token < 16 chars → 401 invalid_owner_token', rShort.status === 401 && rShort.data.reason === 'invalid_owner_token', JSON.stringify(rShort.data));
  const rOk = await call(env, 'GET', '/api/spaces', { token: TOKEN_A });
  check('valid token → 200 empty list', rOk.status === 200 && Array.isArray(rOk.data.spaces) && rOk.data.spaces.length === 0, JSON.stringify(rOk.data));

  const digest = await mod.sha256Hex('abc');
  check('sha256Hex("abc") known vector', digest === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
}

/* ------------------------------------------------------------------ */
/* 3. Spaces CRUD, sanitisation, owner isolation                       */
/* ------------------------------------------------------------------ */
console.log('\n[3] PUT / GET / DELETE /api/spaces + owner isolation');
const db = new InMemoryD1();
const env = { DB: db };
let shareSlug = '';
{
  const bundle = makeBundle('lib_abc123');
  const put = await call(env, 'PUT', '/api/spaces/lib_abc123', { token: TOKEN_A, body: bundle });
  check('PUT new space → 200 created:true', put.status === 200 && put.data.ok === true && put.data.created === true && put.data.id === 'lib_abc123' && put.data.visibility === 'private' && put.data.shareSlug === null, JSON.stringify(put.data));

  const row = db.spaces.get('lib_abc123');
  check('DB stores SHA-256 hex owner_hash (64 hex) and never the raw token', !!row && /^[0-9a-f]{64}$/.test(row.owner_hash) && row.owner_hash !== TOKEN_A && !JSON.stringify(row).includes(TOKEN_A));
  check('DB columns: title/theme_id/space_type/visibility', row.title === '새벽의 서재' && row.theme_id === 'cozy-reading-room' && row.space_type === 'standalone' && row.visibility === 'private');
  const storedPayload = JSON.parse(row.payload_json);
  check('payload_json strips ownerId & drops invalid furniture (2 valid placements kept)', !('ownerId' in storedPayload.space) && storedPayload.layout.placements.length === 2 && storedPayload.layout.placements.every((p) => p.furnitureType !== 'spaceship'));

  const listA = await call(env, 'GET', '/api/spaces', { token: TOKEN_A });
  const sp = listA.data.spaces?.[0];
  check('GET /api/spaces (owner A) returns the space + payload', listA.status === 200 && listA.data.spaces.length === 1 && sp.id === 'lib_abc123' && sp.title === '새벽의 서재' && sp.payload.layout.placements.length === 2);

  const listB = await call(env, 'GET', '/api/spaces', { token: TOKEN_B });
  check('GET /api/spaces (owner B) sees nothing (owner_hash isolation)', listB.status === 200 && listB.data.spaces.length === 0);

  const putB = await call(env, 'PUT', '/api/spaces/lib_abc123', { token: TOKEN_B, body: makeBundle('lib_abc123', { space: { name: '탈취 시도' } }) });
  check('PUT same id as owner B → 403 forbidden', putB.status === 403 && putB.data.reason === 'forbidden', `${putB.status} ${JSON.stringify(putB.data)}`);
  check('owner A row untouched after forbidden PUT', JSON.parse(db.spaces.get('lib_abc123').payload_json).space.name === '새벽의 서재');

  const delB = await call(env, 'DELETE', '/api/spaces/lib_abc123', { token: TOKEN_B });
  check('DELETE as owner B → 403 forbidden', delB.status === 403 && delB.data.reason === 'forbidden' && db.spaces.has('lib_abc123'));

  const shareB = await call(env, 'POST', '/api/spaces/lib_abc123/share', { token: TOKEN_B });
  check('POST share as owner B → 403 forbidden', shareB.status === 403 && shareB.data.reason === 'forbidden');

  const delMissing = await call(env, 'DELETE', '/api/spaces/does_not_exist', { token: TOKEN_A });
  check('DELETE unknown id → 404 not_found', delMissing.status === 404 && delMissing.data.reason === 'not_found');
}

/* ------------------------------------------------------------------ */
/* 4. Share slug & public read-only room                               */
/* ------------------------------------------------------------------ */
console.log('\n[4] POST /api/spaces/:id/share & GET /api/share/:slug');
{
  const share = await call(env, 'POST', '/api/spaces/lib_abc123/share', { token: TOKEN_A });
  shareSlug = share.data?.shareSlug ?? '';
  check('POST share → 200 with 8-char alphanumeric slug', share.status === 200 && share.data.ok === true && /^[A-Za-z0-9]{8}$/.test(shareSlug), JSON.stringify(share.data));
  check('shareUrl is origin + /?room=<slug>', share.data.shareUrl === `${BASE}/?room=${shareSlug}`);
  check('share sets visibility=unlisted', db.spaces.get('lib_abc123').visibility === 'unlisted');

  const shareAgain = await call(env, 'POST', '/api/spaces/lib_abc123/share', { token: TOKEN_A });
  check('POST share again reuses the same slug', shareAgain.data.shareSlug === shareSlug);

  const pub = await call(env, 'GET', `/api/share/${shareSlug}`);
  const room = pub.data?.room;
  check('GET /api/share/:slug (no token) → 200 sanitized room', pub.status === 200 && pub.data.ok === true && room.id === 'lib_abc123' && room.slug === shareSlug && room.title === '새벽의 서재' && room.payload.layout.placements.length === 2, JSON.stringify(pub.data).slice(0, 200));
  const publicText = JSON.stringify(pub.data);
  check('public response contains no owner_hash / ownerId / raw token', !publicText.includes('owner_hash') && !publicText.includes('ownerId') && !publicText.includes('ownerHash') && !publicText.includes(TOKEN_A));

  const notFound = await call(env, 'GET', '/api/share/ZZZZ9999');
  check('GET /api/share unknown slug → 404 not_found', notFound.status === 404 && notFound.data.reason === 'not_found');
  const badSlug = await call(env, 'GET', '/api/share/bad');
  check('GET /api/share invalid slug → 400 invalid_slug', badSlug.status === 400 && badSlug.data.reason === 'invalid_slug');

  const updatedBundle = makeBundle('lib_abc123', {
    space: { name: '업데이트된 서재', visibility: 'PUBLIC', updatedAt: '2027-01-02T00:00:00.000Z' },
    layout: {
      spaceId: 'lib_abc123',
      version: 3,
      updatedAt: '2027-01-02T00:00:00.000Z',
      placements: [
        { id: 'p1', spaceId: 'lib_abc123', furnitureType: 'desk', positionX: 0, positionY: 0, positionZ: -1, rotationY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 },
        { id: 'p2', spaceId: 'lib_abc123', furnitureType: 'bookshelf', positionX: -2, positionY: 0, positionZ: -2, rotationY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 },
        { id: 'p3', spaceId: 'lib_abc123', furnitureType: 'plant', positionX: 2, positionY: 0, positionZ: 2, rotationY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }
      ]
    }
  });
  const upd = await call(env, 'PUT', '/api/spaces/lib_abc123', { token: TOKEN_A, body: updatedBundle });
  check('PUT update → 200 created:false, shareSlug preserved, visibility stays unlisted', upd.status === 200 && upd.data.created === false && upd.data.shareSlug === shareSlug && upd.data.visibility === 'unlisted' && upd.data.updatedAt === '2027-01-02T00:00:00.000Z', JSON.stringify(upd.data));

  const pub2 = await call(env, 'GET', `/api/share/${shareSlug}`);
  check('shared room reflects update (title + 3 placements)', pub2.data.room.title === '업데이트된 서재' && pub2.data.room.payload.layout.placements.length === 3);
}

/* ------------------------------------------------------------------ */
/* 5. Validation & payload limits                                      */
/* ------------------------------------------------------------------ */
console.log('\n[5] 400 / 413 validation');
{
  const big = JSON.stringify({ space: { id: 'lib_big', name: 'big', type: 'standalone', themeId: 'classic-library', visibility: 'PRIVATE', description: 'x'.repeat(140 * 1024) }, layout: { placements: [] } });
  const rBig = await call(env, 'PUT', '/api/spaces/lib_big', { token: TOKEN_A, body: big });
  check('PUT space > 128 KB → 413 payload_too_large', rBig.status === 413 && rBig.data.reason === 'payload_too_large', `${rBig.status} ${JSON.stringify(rBig.data)}`);

  const rJson = await call(env, 'PUT', '/api/spaces/lib_badjson', { token: TOKEN_A, body: '{not json' });
  check('PUT malformed JSON → 400 invalid_json', rJson.status === 400 && rJson.data.reason === 'invalid_json');

  const rEmpty = await call(env, 'PUT', '/api/spaces/lib_empty', { token: TOKEN_A, body: '' });
  check('PUT empty body → 400 invalid_json', rEmpty.status === 400 && rEmpty.data.reason === 'invalid_json');

  const rId = await call(env, 'PUT', '/api/spaces/bad%20id', { token: TOKEN_A, body: makeBundle('bad id') });
  check('PUT invalid id → 400 invalid_id', rId.status === 400 && rId.data.reason === 'invalid_id', `${rId.status} ${JSON.stringify(rId.data)}`);

  const mismatch = await call(env, 'PUT', '/api/spaces/lib_mismatch', { token: TOKEN_A, body: makeBundle('lib_other') });
  check('PUT with mismatched payload id → 400 invalid_space', mismatch.status === 400 && mismatch.data.reason === 'invalid_space');

  const rMethod = await call(env, 'DELETE', '/api/spaces', { token: TOKEN_A });
  check('DELETE /api/spaces → 405 method_not_allowed', rMethod.status === 405 && rMethod.data.reason === 'method_not_allowed');

  const rUnknown = await call(env, 'GET', '/api/nope', { token: TOKEN_A });
  check('unknown /api route → 404 not_found', rUnknown.status === 404 && rUnknown.data.reason === 'not_found');
}

/* ------------------------------------------------------------------ */
/* 6. Journal backup / restore                                         */
/* ------------------------------------------------------------------ */
console.log('\n[6] GET/PUT /api/journal');
{
  const journal = {
    version: 1,
    quotes: { 'marcus-01': { savedAt: '2027-01-01T00:00:00.000Z', note: '한 줄 메모', noteAt: '2027-01-01T00:00:00.000Z' } },
    contemplationSeconds: 300,
    atlas: { visited: ['peabody'], saved: ['peabody'] },
    readBookIds: ['marcus-01'],
    updatedAt: '2027-01-01T00:00:00.000Z'
  };
  const put = await call(env, 'PUT', '/api/journal', { token: TOKEN_A, body: { journal } });
  check('PUT /api/journal → 200', put.status === 200 && put.data.ok === true && typeof put.data.updatedAt === 'string', JSON.stringify(put.data));

  const getA = await call(env, 'GET', '/api/journal', { token: TOKEN_A });
  check('GET /api/journal (owner A) restores the document', getA.status === 200 && getA.data.journal?.contemplationSeconds === 300 && getA.data.journal?.quotes?.['marcus-01']?.note === '한 줄 메모' && getA.data.journal?.readBookIds?.[0] === 'marcus-01');

  const getB = await call(env, 'GET', '/api/journal', { token: TOKEN_B });
  check('GET /api/journal (owner B) → journal null (isolated)', getB.status === 200 && getB.data.journal === null);

  const big = JSON.stringify({ journal: { version: 1, quotes: {}, blob: 'y'.repeat(270 * 1024), updatedAt: '2027-01-01T00:00:00.000Z' } });
  const rBig = await call(env, 'PUT', '/api/journal', { token: TOKEN_A, body: big });
  check('PUT journal > 256 KB → 413 payload_too_large', rBig.status === 413 && rBig.data.reason === 'payload_too_large');

  const rBad = await call(env, 'PUT', '/api/journal', { token: TOKEN_A, body: { journal: [1, 2, 3] } });
  check('PUT journal array → 400 invalid_journal', rBad.status === 400 && rBad.data.reason === 'invalid_journal');

  const rMissing = await call(env, 'GET', '/api/journal');
  check('GET /api/journal without token → 401', rMissing.status === 401 && rMissing.data.reason === 'missing_owner_token');
}

/* ------------------------------------------------------------------ */
/* 7. Delete & static fallback                                         */
/* ------------------------------------------------------------------ */
console.log('\n[7] DELETE, static ASSETS fallback, migration schema');
{
  const pubBefore = await call(env, 'GET', `/api/share/${shareSlug}`);
  check('shared room reachable before delete', pubBefore.status === 200);
  const del = await call(env, 'DELETE', '/api/spaces/lib_abc123', { token: TOKEN_A });
  check('DELETE as owner A → 200 deleted', del.status === 200 && del.data.deleted === 'lib_abc123' && !db.spaces.has('lib_abc123'));
  const pubAfter = await call(env, 'GET', `/api/share/${shareSlug}`);
  check('shared room gone after delete → 404', pubAfter.status === 404 && pubAfter.data.reason === 'not_found');

  const assetEnv = { ASSETS: { fetch: async (req) => new Response(`asset:${new URL(req.url).pathname}`, { status: 200, headers: { 'content-type': 'text/plain' } }) } };
  const assetRes = await worker.fetch(new Request(`${BASE}/index.html`), assetEnv);
  check('non-API request is delegated to env.ASSETS', assetRes.status === 200 && (await assetRes.text()) === 'asset:/index.html');

  const apiNoAsset = await call(assetEnv, 'GET', '/api/health');
  check('/api/* never falls through to ASSETS', apiNoAsset.status === 200 && apiNoAsset.data.db === 'unconfigured');

  const noAssetRes = await worker.fetch(new Request(`${BASE}/index.html`), {});
  check('non-API without ASSETS → 404 text', noAssetRes.status === 404);

  const migration = readFileSync(join(REPO, 'migrations/0001_init.sql'), 'utf8');
  const spacesCols = ['id', 'owner_hash', 'share_slug', 'visibility', 'title', 'theme_id', 'space_type', 'payload_json', 'updated_at', 'created_at'];
  const spacesBlock = migration.slice(migration.indexOf('CREATE TABLE IF NOT EXISTS spaces'), migration.indexOf('CREATE TABLE IF NOT EXISTS journals'));
  check('migration: spaces table has all 10 required columns', spacesCols.every((c) => new RegExp(`\\b${c}\\b`).test(spacesBlock)));
  check('migration: share_slug UNIQUE, visibility DEFAULT \'private\'' , /share_slug TEXT UNIQUE/.test(spacesBlock) && /visibility TEXT NOT NULL DEFAULT 'private'/.test(spacesBlock));
  check('migration: journals table (owner_hash PK, payload_json, updated_at)', /CREATE TABLE IF NOT EXISTS journals[\s\S]*owner_hash TEXT PRIMARY KEY[\s\S]*payload_json TEXT NOT NULL[\s\S]*updated_at TEXT NOT NULL/.test(migration));
  check('migration: indexes on owner_hash & share_slug', /CREATE INDEX IF NOT EXISTS idx_spaces_owner_hash ON spaces\(owner_hash\)/.test(migration) && /CREATE INDEX IF NOT EXISTS idx_spaces_share_slug ON spaces\(share_slug\)/.test(migration));

  const wrangler = readFileSync(join(REPO, 'wrangler.jsonc'), 'utf8');
  const activeLines = wrangler.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
  const active = activeLines.join('\n');
  check('wrangler.jsonc: main → worker/index.ts', /"main"\s*:\s*"worker\/index\.ts"/.test(active));
  check('wrangler.jsonc: assets directory ./dist + binding ASSETS', /"directory"\s*:\s*"\.\/dist"/.test(active) && /"binding"\s*:\s*"ASSETS"/.test(active));
  check('wrangler.jsonc: d1_databases NOT active (no fake database_id)', !active.includes('d1_databases') && wrangler.includes('wrangler d1 create reading-atlas-db'));
}

try {
  unlinkSync(outfile);
} catch {
  /* ignore */
}

const total = results.length;
console.log(`\n===== D1 API HANDLER TESTS: ${total - failed}/${total} passed =====`);
if (failed > 0) {
  console.log('FAILED:');
  results.filter((r) => !r.ok).forEach((r) => console.log(`  - ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`));
  process.exit(1);
}
