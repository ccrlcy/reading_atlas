#!/usr/bin/env node
/**
 * PR #15 verification — Personal Exhibition API handler tests (worker/index.ts).
 *
 * Bundles `worker/index.ts` with esbuild and runs every `/api/spaces/:id/exhibitions`,
 * `/api/exhibitions/:id`, `/api/share/:slug` (with exhibitions[]) and regression route
 * against an in-memory D1 mock — no network, no Cloudflare account, no wrangler:
 *
 *   health / 503 db_unconfigured · X-Owner-Token 401 · owner A/B 403 isolation
 *   POST/GET/PUT/DELETE exhibitions · same creation in multiple spaces & slots
 *   delete exhibition → source creation preserved · edit creation → live join reflected
 *   visitor only sees public exhibits of a shared space · private → 403/404 · no owner_hash
 *   /api/share/:slug sanitized exhibitions[] · 0003 migration schema · 0001/0002 regression
 */
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
import { readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
    this.creations = new Map();
    this.versions = new Map();
    this.sources = new Map();
    this.exhibitions = new Map();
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

  #first(sql, v) {
    /* ---- spaces ---- */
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
    if (sql === 'SELECT id, owner_hash, share_slug, visibility FROM spaces WHERE id = ?') {
      const row = this.spaces.get(v[0]);
      return row ? { id: row.id, owner_hash: row.owner_hash, share_slug: row.share_slug, visibility: row.visibility } : null;
    }
    if (sql === 'SELECT 1 AS hit FROM spaces WHERE share_slug = ?') {
      for (const row of this.spaces.values()) if (row.share_slug === v[0]) return { hit: 1 };
      return null;
    }
    if (sql === 'SELECT id, title, theme_id, space_type, visibility, payload_json, updated_at, created_at FROM spaces WHERE share_slug = ?') {
      for (const row of this.spaces.values()) if (row.share_slug === v[0]) return { ...row };
      return null;
    }
    /* ---- journals ---- */
    if (sql === 'SELECT payload_json, updated_at FROM journals WHERE owner_hash = ?') {
      const row = this.journals.get(v[0]);
      return row ? { ...row } : null;
    }
    /* ---- creations ---- */
    if (sql === 'SELECT id, owner_hash, kind, title, body, status, current_version, created_at, updated_at FROM creations WHERE id = ?') {
      const row = this.creations.get(v[0]);
      return row ? { ...row } : null;
    }
    if (sql === 'SELECT owner_hash FROM creations WHERE id = ?') {
      const row = this.creations.get(v[0]);
      return row ? { owner_hash: row.owner_hash } : null;
    }
    /* ---- exhibitions ---- */
    if (sql === 'SELECT owner_hash FROM exhibitions WHERE id = ?') {
      const row = this.exhibitions.get(v[0]);
      return row ? { owner_hash: row.owner_hash } : null;
    }
    if (sql === 'SELECT id FROM exhibitions WHERE space_id = ? AND slot_key = ?') {
      for (const row of this.exhibitions.values()) {
        if (row.space_id === v[0] && row.slot_key === v[1]) return { id: row.id };
      }
      return null;
    }
    if (sql === 'SELECT COUNT(*) AS n FROM exhibitions WHERE space_id = ?') {
      let n = 0;
      for (const row of this.exhibitions.values()) if (row.space_id === v[0]) n++;
      return { n };
    }
    if (
      sql ===
      'SELECT id, owner_hash, creation_id, space_id, exhibition_type, slot_key, position_json, sort_order, visibility, created_at, updated_at FROM exhibitions WHERE id = ?'
    ) {
      const row = this.exhibitions.get(v[0]);
      return row ? { ...row } : null;
    }
    throw new Error(`InMemoryD1: unhandled first() SQL → ${sql}`);
  }

  #all(sql, v) {
    if (sql === 'SELECT id, title, theme_id, space_type, visibility, share_slug, payload_json, updated_at, created_at FROM spaces WHERE owner_hash = ? ORDER BY updated_at DESC') {
      return [...this.spaces.values()]
        .filter((row) => row.owner_hash === v[0])
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map((row) => ({ ...row }));
    }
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
    if (sql === 'SELECT id, book_id, quote_id, author_name, book_title, excerpt, created_at FROM creation_sources WHERE creation_id = ? ORDER BY created_at ASC') {
      return [...this.sources.values()]
        .filter((row) => row.creation_id === v[0])
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((row) => ({ ...row }));
    }
    if (sql === 'SELECT id, version_number, title, body, created_at FROM creation_versions WHERE creation_id = ? ORDER BY version_number DESC') {
      return [...this.versions.values()]
        .filter((row) => row.creation_id === v[0])
        .sort((a, b) => b.version_number - a.version_number)
        .map((row) => ({ ...row }));
    }
    if (
      sql ===
      'SELECT id, creation_id, space_id, exhibition_type, slot_key, position_json, sort_order, visibility, created_at, updated_at FROM exhibitions WHERE space_id = ? ORDER BY sort_order ASC, created_at ASC'
    ) {
      return [...this.exhibitions.values()]
        .filter((row) => row.space_id === v[0])
        .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
        .map((row) => this.#exhibitionPublicRow(row));
    }
    if (
      sql ===
      "SELECT id, creation_id, space_id, exhibition_type, slot_key, position_json, sort_order, visibility, created_at, updated_at FROM exhibitions WHERE space_id = ? AND visibility = 'public' ORDER BY sort_order ASC, created_at ASC"
    ) {
      return [...this.exhibitions.values()]
        .filter((row) => row.space_id === v[0] && row.visibility === 'public')
        .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
        .map((row) => this.#exhibitionPublicRow(row));
    }
    throw new Error(`InMemoryD1: unhandled all() SQL → ${sql}`);
  }

  #exhibitionPublicRow(row) {
    return {
      id: row.id,
      creation_id: row.creation_id,
      space_id: row.space_id,
      exhibition_type: row.exhibition_type,
      slot_key: row.slot_key,
      position_json: row.position_json,
      sort_order: row.sort_order,
      visibility: row.visibility,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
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
    /* ---- spaces ---- */
    if (sql === 'INSERT INTO spaces (id, owner_hash, share_slug, visibility, title, theme_id, space_type, payload_json, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)') {
      if (this.spaces.has(v[0])) throw new Error('UNIQUE constraint failed: spaces.id');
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
    if (sql === "UPDATE spaces SET share_slug = ?, visibility = 'unlisted' WHERE id = ?") {
      const row = this.spaces.get(v[1]);
      if (!row) return 0;
      for (const other of this.spaces.values()) {
        if (other.id !== v[1] && other.share_slug === v[0]) throw new Error('UNIQUE constraint failed: spaces.share_slug');
      }
      row.share_slug = v[0];
      row.visibility = 'unlisted';
      return 1;
    }
    if (sql === 'DELETE FROM spaces WHERE id = ?') {
      return this.spaces.delete(v[0]) ? 1 : 0;
    }
    /* ---- journals ---- */
    if (sql === 'INSERT INTO journals (owner_hash, payload_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner_hash) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at') {
      this.journals.set(v[0], { payload_json: v[1], updated_at: v[2] });
      return 1;
    }
    /* ---- creations ---- */
    if (sql === 'INSERT INTO creations (id, owner_hash, kind, title, body, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)') {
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
    if (sql === 'INSERT INTO creation_versions (id, creation_id, version_number, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)') {
      this.versions.set(v[0], { id: v[0], creation_id: v[1], version_number: v[2], title: v[3], body: v[4], created_at: v[5] });
      return 1;
    }
    if (sql === 'INSERT INTO creation_sources (id, creation_id, book_id, quote_id, author_name, book_title, excerpt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)') {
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
    /* ---- exhibitions ---- */
    if (sql === 'INSERT INTO exhibitions (id, owner_hash, creation_id, space_id, exhibition_type, slot_key, position_json, sort_order, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)') {
      if (this.exhibitions.has(v[0])) throw new Error('UNIQUE constraint failed: exhibitions.id');
      this.exhibitions.set(v[0], {
        id: v[0],
        owner_hash: v[1],
        creation_id: v[2],
        space_id: v[3],
        exhibition_type: v[4],
        slot_key: v[5],
        position_json: v[6],
        sort_order: v[7],
        visibility: v[8],
        created_at: v[9],
        updated_at: v[10]
      });
      return 1;
    }
    if (sql === 'UPDATE exhibitions SET exhibition_type = ?, slot_key = ?, position_json = ?, sort_order = ?, visibility = ?, updated_at = ? WHERE id = ?') {
      const row = this.exhibitions.get(v[6]);
      if (!row) return 0;
      row.exhibition_type = v[0];
      row.slot_key = v[1];
      row.position_json = v[2];
      row.sort_order = v[3];
      row.visibility = v[4];
      row.updated_at = v[5];
      return 1;
    }
    if (sql === 'DELETE FROM exhibitions WHERE id = ?') {
      return this.exhibitions.delete(v[0]) ? 1 : 0;
    }
    throw new Error(`InMemoryD1: unhandled run() SQL → ${sql}`);
  }
}

/* ------------------------------------------------------------------ */
/* Test harness                                                        */
/* ------------------------------------------------------------------ */

const outfile = join(tmpdir(), `ra-exhibition-api-test-${process.pid}.mjs`);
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
try {
  unlinkSync(outfile);
} catch {
  /* temp file already gone */
}

let failed = 0;
let total = 0;
function check(name, cond, detail = '') {
  total++;
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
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
  return { status: res.status, data, raw: typeof data === 'string' ? data : JSON.stringify(data ?? null) };
}

const TOKEN_A = '2f1c9e5a-8b3d-4c17-9a60-1d2e3f4a5b6c';
const TOKEN_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function spacePayload(id, name) {
  return {
    space: {
      id,
      type: 'standalone',
      name,
      description: '개인 전시 테스트 서재',
      themeId: 'classic-library',
      visibility: 'PUBLIC',
      createdAt: '2027-01-01T08:00:00.000Z',
      updatedAt: '2027-01-01T08:00:00.000Z'
    },
    layout: {
      spaceId: id,
      version: 1,
      placements: [
        {
          id: `${id}_shelf1`,
          spaceId: id,
          furnitureType: 'bookshelf',
          positionX: -3.25,
          positionY: 0,
          positionZ: -4.0,
          rotationY: 0,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1
        }
      ],
      updatedAt: '2027-01-01T08:00:00.000Z'
    }
  };
}

function creationPayload(id, kind, title, body, sources = []) {
  return {
    id,
    kind,
    title,
    body,
    status: 'saved',
    createdAt: '2027-01-01T08:10:00.000Z',
    updatedAt: '2027-01-01T08:10:00.000Z',
    sources
  };
}

const SOURCE_A = {
  id: 'src_exhibit001',
  quoteId: 'aurelius-iv-7',
  bookId: 'aurelius-iv-7',
  authorName: '마르쿠스 아우렐리우스 · Marcus Aurelius',
  bookTitle: '명상록 (Meditations)',
  excerpt: '네 의견을 걷어내라. 그러면 “나는 상처받았다”는 불평도 함께 걷힌다.'
};

const db = new InMemoryD1();
const env = { DB: db };
const S1 = 'space-exhibit-a1';
const S2 = 'space-exhibit-a2';
const SB = 'space-exhibit-b1';
const C1 = 'cr_exhibit0001';
const C2 = 'cr_exhibit0002';
const CB = 'cr_exhibit0003';

/* ------------------------------------------------------------------ */
/* 1. Health & db_unconfigured 503                                     */
/* ------------------------------------------------------------------ */
console.log('\n[1] /api/health & 503 db_unconfigured');
{
  const h = await call({}, 'GET', '/api/health');
  check('health without DB → 200 { ok:true, db:"unconfigured" }', h.status === 200 && h.data.ok === true && h.data.db === 'unconfigured');
  const h2 = await call(env, 'GET', '/api/health');
  check('health with DB → 200 { ok:true, db:"d1" }', h2.status === 200 && h2.data.ok === true && h2.data.db === 'd1');

  const routes = [
    ['GET', `/api/spaces/${S1}/exhibitions`],
    ['POST', `/api/spaces/${S1}/exhibitions`],
    ['GET', '/api/exhibitions/ex_abc'],
    ['PUT', '/api/exhibitions/ex_abc'],
    ['DELETE', '/api/exhibitions/ex_abc'],
    ['GET', '/api/share/ABCD2345']
  ];
  for (const [method, path] of routes) {
    const r = await call({}, method, path, method === 'GET' || method === 'DELETE' ? {} : { body: {} });
    check(`${method} ${path} without DB → 503 db_unconfigured`, r.status === 503 && r.data?.reason === 'db_unconfigured', `${r.status} ${r.raw}`);
  }
}

/* ------------------------------------------------------------------ */
/* 2. Owner token authentication                                       */
/* ------------------------------------------------------------------ */
console.log('\n[2] X-Owner-Token auth');
{
  const noToken = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { body: { creationId: C1, exhibitionType: 'frame', slotKey: 'wall-east' } });
  check('POST without token → 401 missing_owner_token', noToken.status === 401 && noToken.data.reason === 'missing_owner_token');
  const badToken = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: 'short', body: {} });
  check('POST with malformed token → 401 invalid_owner_token', badToken.status === 401 && badToken.data.reason === 'invalid_owner_token');
  const putNoToken = await call(env, 'PUT', '/api/exhibitions/ex_x', { body: { visibility: 'public' } });
  check('PUT without token → 401', putNoToken.status === 401);
  const delNoToken = await call(env, 'DELETE', '/api/exhibitions/ex_x');
  check('DELETE without token → 401', delNoToken.status === 401);
  const badRead = await call(env, 'GET', '/api/exhibitions/ex_x', { token: 'tiny' });
  check('GET exhibition with malformed token → 401', badRead.status === 401 && badRead.data.reason === 'invalid_owner_token');
}

/* ------------------------------------------------------------------ */
/* 3. Seed spaces & creations (owners A / B)                           */
/* ------------------------------------------------------------------ */
console.log('\n[3] Seed spaces & creations');
{
  const putA1 = await call(env, 'PUT', `/api/spaces/${S1}`, { token: TOKEN_A, body: spacePayload(S1, '주용의 전시 서재') });
  check('PUT space S1 (owner A) → 200', putA1.status === 200 && putA1.data.ok === true, putA1.raw);
  const putA2 = await call(env, 'PUT', `/api/spaces/${S2}`, { token: TOKEN_A, body: spacePayload(S2, '두 번째 서재') });
  check('PUT space S2 (owner A) → 200', putA2.status === 200);
  const putB = await call(env, 'PUT', `/api/spaces/${SB}`, { token: TOKEN_B, body: spacePayload(SB, '다른 사람의 서재') });
  check('PUT space SB (owner B) → 200', putB.status === 200);

  const c1 = await call(env, 'POST', '/api/creations', {
    token: TOKEN_A,
    body: creationPayload(C1, 'review', '명상록 서평 — 흔들리는 아침을 위한 책', '아우렐리우스는 황제의 자리에서도 매일 아침 자신을 기록했다.\n\n이 책은 그 기록의 힘을 보여 준다.', [SOURCE_A])
  });
  check('POST creation C1 → 201 + sources[1]', c1.status === 201 && c1.data.creation.sources.length === 1, c1.raw);
  const c2 = await call(env, 'POST', '/api/creations', {
    token: TOKEN_A,
    body: creationPayload(C2, 'essay', '독서대 위의 문장', '조용한 방에서 우리는 자기만의 속도로 읽는다.')
  });
  check('POST creation C2 → 201', c2.status === 201);
  const cb = await call(env, 'POST', '/api/creations', {
    token: TOKEN_B,
    body: creationPayload(CB, 'quote', '남의 글', '소유자가 다른 글입니다.')
  });
  check('POST creation CB (owner B) → 201', cb.status === 201);
}

/* ------------------------------------------------------------------ */
/* 4. Create exhibitions · same creation in multiple spaces & slots    */
/* ------------------------------------------------------------------ */
console.log('\n[4] POST /api/spaces/:id/exhibitions');
const E1 = 'ex_exhibit001'; // bookshelf on S1 (will become private later)
const E2 = 'ex_exhibit002'; // lectern on S1 (public)
const E3 = 'ex_exhibit003'; // frame on S2 — same creation C1 (public)
const E4 = 'ex_exhibit004'; // frame on SB — owner B's own creation
{
  const e1 = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, {
    token: TOKEN_A,
    body: { id: E1, creationId: C1, exhibitionType: 'bookshelf', slotKey: 'shelf-1', position: { x: -3.2, y: 2.02, z: -3.9, rotY: 0 }, sortOrder: 0, visibility: 'public' }
  });
  check('POST bookshelf exhibit on S1 → 201', e1.status === 201 && e1.data.ok === true, e1.raw);
  const ex = e1.data?.exhibition;
  check(
    'joined creation carries live title/body/kind/currentVersion/updatedAt/sources/authorLabel',
    ex &&
      ex.creation.title === '명상록 서평 — 흔들리는 아침을 위한 책' &&
      ex.creation.body.includes('아우렐리우스') &&
      ex.creation.kind === 'review' &&
      ex.creation.currentVersion === 1 &&
      typeof ex.creation.updatedAt === 'string' &&
      ex.creation.sources.length === 1 &&
      ex.creation.sources[0].excerpt.includes('네 의견을') &&
      typeof ex.creation.authorLabel === 'string' &&
      ex.creation.authorLabel.length > 0,
    JSON.stringify(ex?.creation)
  );
  check('exhibition payload fields (spaceId, creationId, type, slotKey, position, sortOrder, visibility)', ex && ex.spaceId === S1 && ex.creationId === C1 && ex.exhibitionType === 'bookshelf' && ex.slotKey === 'shelf-1' && ex.position.x === -3.2 && ex.position.y === 2.02 && ex.sortOrder === 0 && ex.visibility === 'public');
  check('response never contains owner_hash', !e1.raw.includes('owner_hash') && !e1.raw.includes('ownerHash'));

  const e2 = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, {
    token: TOKEN_A,
    body: { id: E2, creationId: C1, exhibitionType: 'lectern', slotKey: 'lectern-main', sortOrder: 1, visibility: 'public' }
  });
  check('same creation C1 on a second slot of S1 (lectern) → 201', e2.status === 201 && e2.data.exhibition.creationId === C1, e2.raw);

  const e3 = await call(env, 'POST', `/api/spaces/${S2}/exhibitions`, {
    token: TOKEN_A,
    body: { id: E3, creationId: C1, exhibitionType: 'frame', slotKey: 'wall-east', position: { x: 4.74, y: 1.55, z: 0, rotY: -1.5708 }, visibility: 'public' }
  });
  check('same creation C1 in a second space S2 (frame) → 201', e3.status === 201 && e3.data.exhibition.spaceId === S2, e3.raw);

  const e4 = await call(env, 'POST', `/api/spaces/${SB}/exhibitions`, {
    token: TOKEN_B,
    body: { id: E4, creationId: CB, exhibitionType: 'frame', slotKey: 'wall-west', visibility: 'public' }
  });
  check('owner B exhibits own creation on SB → 201', e4.status === 201);

  const dupSlot = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, {
    token: TOKEN_A,
    body: { creationId: C2, exhibitionType: 'lectern', slotKey: 'lectern-main' }
  });
  check('same slot_key already occupied → 409 slot_occupied', dupSlot.status === 409 && dupSlot.data.reason === 'slot_occupied', dupSlot.raw);

  const autoId = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, {
    token: TOKEN_A,
    body: { creationId: C2, exhibitionType: 'frame', slotKey: 'wall-east', sortOrder: 2, visibility: 'private' }
  });
  check('POST without id → 201 with generated ex_ id', autoId.status === 201 && /^ex_[0-9a-f]{20}$/.test(autoId.data.exhibition.id), autoId.raw);
  const E5 = autoId.data?.exhibition?.id;
  check('auto-id exhibit keeps visibility private + default position', autoId.data.exhibition.visibility === 'private' && autoId.data.exhibition.position.x === 0);

  const dupId = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, {
    token: TOKEN_A,
    body: { id: E1, creationId: C2, exhibitionType: 'frame', slotKey: 'wall-south' }
  });
  check('duplicate exhibition id (same owner) → 409 exhibition_exists', dupId.status === 409 && dupId.data.reason === 'exhibition_exists', dupId.raw);
}

/* ------------------------------------------------------------------ */
/* 5. Ownership enforcement (owner A vs B vs creation owner)           */
/* ------------------------------------------------------------------ */
console.log('\n[5] Ownership security');
{
  const bOnS1 = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_B, body: { creationId: CB, exhibitionType: 'frame', slotKey: 'wall-south' } });
  check('owner B POST into owner A space → 403 forbidden', bOnS1.status === 403 && bOnS1.data.reason === 'forbidden', bOnS1.raw);

  const aWithBCreation = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { creationId: CB, exhibitionType: 'frame', slotKey: 'wall-south' } });
  check('owner A POST with owner B creation → 403 forbidden', aWithBCreation.status === 403 && aWithBCreation.data.reason === 'forbidden', aWithBCreation.raw);

  const missingCreation = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { creationId: 'cr_missing', exhibitionType: 'frame', slotKey: 'wall-south' } });
  check('POST with unknown creation → 404 creation_not_found', missingCreation.status === 404 && missingCreation.data.reason === 'creation_not_found', missingCreation.raw);

  const missingSpace = await call(env, 'POST', '/api/spaces/space-missing/exhibitions', { token: TOKEN_A, body: { creationId: C1, exhibitionType: 'frame', slotKey: 'wall-south' } });
  check('POST into unknown space → 404 not_found', missingSpace.status === 404 && missingSpace.data.reason === 'not_found');

  const badId = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { id: 'ex_bad id!', creationId: C1, exhibitionType: 'frame', slotKey: 'wall-north' } });
  check('POST with invalid id → 400 invalid_id', badId.status === 400 && badId.data.reason === 'invalid_id');

  const invalidType = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { creationId: C1, exhibitionType: 'statue', slotKey: 'wall-south' } });
  check('POST invalid exhibitionType → 400 invalid_exhibition_type', invalidType.status === 400 && invalidType.data.reason === 'invalid_exhibition_type');

  const invalidSlot = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { creationId: C1, exhibitionType: 'frame', slotKey: 'bad slot!' } });
  check('POST invalid slotKey → 400 invalid_slot_key', invalidSlot.status === 400 && invalidSlot.data.reason === 'invalid_slot_key');

  const invalidVis = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { creationId: C1, exhibitionType: 'frame', slotKey: 'wall-south', visibility: 'secret' } });
  check('POST invalid visibility → 400 invalid_visibility', invalidVis.status === 400 && invalidVis.data.reason === 'invalid_visibility');

  const missingCreationId = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: { exhibitionType: 'frame', slotKey: 'wall-south' } });
  check('POST missing creationId → 400 invalid_creation_id', missingCreationId.status === 400 && missingCreationId.data.reason === 'invalid_creation_id');

  const tooBig = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A, body: JSON.stringify({ creationId: C1, exhibitionType: 'frame', slotKey: 'wall-south', pad: 'x'.repeat(17000) }) });
  check('POST body > 16 KB → 413 payload_too_large', tooBig.status === 413 && tooBig.data.reason === 'payload_too_large', `${tooBig.status}`);

  const putB = await call(env, 'PUT', `/api/exhibitions/${E1}`, { token: TOKEN_B, body: { visibility: 'public' } });
  check('owner B PUT owner A exhibit → 403 forbidden', putB.status === 403 && putB.data.reason === 'forbidden', putB.raw);

  const delB = await call(env, 'DELETE', `/api/exhibitions/${E1}`, { token: TOKEN_B });
  check('owner B DELETE owner A exhibit → 403 forbidden', delB.status === 403 && delB.data.reason === 'forbidden', delB.raw);
}

/* ------------------------------------------------------------------ */
/* 6. GET /api/spaces/:id/exhibitions — owner vs visitor               */
/* ------------------------------------------------------------------ */
console.log('\n[6] GET /api/spaces/:id/exhibitions');
{
  const ownerList = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A });
  check('owner GET S1 → 200, all 3 exhibits (incl. private), visitorView:false', ownerList.status === 200 && ownerList.data.exhibitions.length === 3 && ownerList.data.visitorView === false, `${ownerList.status} ${ownerList.raw.slice(0, 200)}`);
  check('owner list sorted by sort_order and carries live creation joins', ownerList.data.exhibitions[0].id === E1 && ownerList.data.exhibitions[0].creation.title.includes('명상록') && ownerList.data.exhibitions[1].id === E2);
  check('owner list has zero owner_hash leakage', !ownerList.raw.includes('owner_hash'));

  const anonUnshared = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`);
  check('anonymous GET before sharing → 403 forbidden', anonUnshared.status === 403 && anonUnshared.data.reason === 'forbidden', anonUnshared.raw);

  const bUnshared = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_B });
  check('owner B GET on unshared S1 → 403 forbidden', bUnshared.status === 403 && bUnshared.data.reason === 'forbidden');

  const missing = await call(env, 'GET', '/api/spaces/space-missing/exhibitions', { token: TOKEN_A });
  check('GET unknown space → 404 not_found', missing.status === 404);

  const badSpaceId = await call(env, 'GET', '/api/spaces/bad%20id/exhibitions', { token: TOKEN_A });
  check('GET invalid space id → 400 invalid_id', badSpaceId.status === 400 && badSpaceId.data.reason === 'invalid_id');

  const postList = await call(env, 'POST', `/api/spaces/${S1}/exhibitions`);
  check('POST space exhibitions without token → 401', postList.status === 401);

  const delList = await call(env, 'DELETE', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A });
  check('DELETE /api/spaces/:id/exhibitions → 405 method_not_allowed', delList.status === 405);
}

/* ------------------------------------------------------------------ */
/* 7. PUT /api/exhibitions/:id — update visibility / slot / type       */
/* ------------------------------------------------------------------ */
console.log('\n[7] PUT /api/exhibitions/:id');
{
  const toPrivate = await call(env, 'PUT', `/api/exhibitions/${E1}`, { token: TOKEN_A, body: { visibility: 'private', sortOrder: 5 } });
  check('owner PUT visibility private + sortOrder → 200', toPrivate.status === 200 && toPrivate.data.exhibition.visibility === 'private' && toPrivate.data.exhibition.sortOrder === 5, toPrivate.raw);
  check('PUT keeps existing type/slot/position when omitted', toPrivate.data.exhibition.exhibitionType === 'bookshelf' && toPrivate.data.exhibition.slotKey === 'shelf-1' && toPrivate.data.exhibition.position.x === -3.2);

  const moveSlot = await call(env, 'PUT', `/api/exhibitions/${E1}`, {
    token: TOKEN_A,
    body: { exhibitionType: 'frame', slotKey: 'wall-south', position: { x: 0, y: 1.55, z: 4.74, rotY: 3.1416 } }
  });
  check('PUT changes type/slot/position → 200', moveSlot.status === 200 && moveSlot.data.exhibition.exhibitionType === 'frame' && moveSlot.data.exhibition.slotKey === 'wall-south' && moveSlot.data.exhibition.position.z === 4.74, moveSlot.raw);

  const collide = await call(env, 'PUT', `/api/exhibitions/${E1}`, { token: TOKEN_A, body: { slotKey: 'lectern-main' } });
  check('PUT slot already occupied by another exhibit → 409 slot_occupied', collide.status === 409 && collide.data.reason === 'slot_occupied', collide.raw);

  const sameSlot = await call(env, 'PUT', `/api/exhibitions/${E1}`, { token: TOKEN_A, body: { slotKey: 'wall-south', visibility: 'private' } });
  check('PUT keeping its own slot → 200 (not a collision with itself)', sameSlot.status === 200, sameSlot.raw);

  const putInvalid = await call(env, 'PUT', `/api/exhibitions/${E1}`, { token: TOKEN_A, body: { visibility: 'friends' } });
  check('PUT invalid visibility → 400 invalid_visibility', putInvalid.status === 400 && putInvalid.data.reason === 'invalid_visibility');

  const putInvalidType = await call(env, 'PUT', `/api/exhibitions/${E1}`, { token: TOKEN_A, body: { exhibitionType: 'poster' } });
  check('PUT invalid exhibitionType → 400 invalid_exhibition_type', putInvalidType.status === 400);

  const putMissing = await call(env, 'PUT', '/api/exhibitions/ex_missing', { token: TOKEN_A, body: { visibility: 'public' } });
  check('PUT unknown exhibit → 404 not_found', putMissing.status === 404);

  const putBadId = await call(env, 'PUT', '/api/exhibitions/bad%20id', { token: TOKEN_A, body: {} });
  check('PUT invalid id → 400 invalid_id', putBadId.status === 400);

  const patch = await call(env, 'PATCH', `/api/exhibitions/${E1}`, { token: TOKEN_A, body: {} });
  check('PATCH /api/exhibitions/:id → 405 method_not_allowed', patch.status === 405);
}

/* ------------------------------------------------------------------ */
/* 8. Share link — visitor reads only public exhibits                  */
/* ------------------------------------------------------------------ */
console.log('\n[8] Visitor visibility · /api/exhibitions/:id · /api/share/:slug');
let SHARE_S1 = '';
{
  const share = await call(env, 'POST', `/api/spaces/${S1}/share`, { token: TOKEN_A });
  check('POST share S1 → 200 with 8-char slug', share.status === 200 && /^[A-Za-z0-9]{8}$/.test(share.data.shareSlug), share.raw);
  SHARE_S1 = share.data.shareSlug;

  /* E1 is private (frame on wall-south), E2 lectern public, E5 frame wall-east private, plus one more public frame? */
  /* S1 currently: E1 private, E2 public (lectern-main, C1), E5 private (frame wall-east, C2) => 1 public */
  const visitorList = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`);
  const ids = (visitorList.data?.exhibitions ?? []).map((e) => e.id);
  check('anonymous GET shared S1 → 200 visitorView:true with only public exhibit', visitorList.status === 200 && visitorList.data.visitorView === true && ids.length === 1 && ids[0] === E2, JSON.stringify(ids));
  check('visitor list omits private titles/bodies', !visitorList.raw.includes('wall-south') && !visitorList.raw.includes('독서대 위의 문장') && !visitorList.raw.includes('owner_hash'));
  check('visitor list item has live creation join (title/body/sources)', visitorList.data.exhibitions[0].creation.title.includes('명상록') && visitorList.data.exhibitions[0].creation.sources.length === 1);

  const bList = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_B });
  check('owner B GET shared S1 → same public-only list (visitorView:true)', bList.status === 200 && bList.data.visitorView === true && bList.data.exhibitions.length === 1);

  const ownerAgain = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A });
  check('owner A GET shared S1 → still sees all 3 exhibits', ownerAgain.status === 200 && ownerAgain.data.exhibitions.length === 3 && ownerAgain.data.visitorView === false, `${ownerAgain.data?.exhibitions?.length}`);

  const vPublic = await call(env, 'GET', `/api/exhibitions/${E2}`);
  check('anonymous GET public exhibit of shared space → 200 visitorView:true', vPublic.status === 200 && vPublic.data.visitorView === true && vPublic.data.exhibition.id === E2 && vPublic.data.exhibition.creation.title.includes('명상록'), vPublic.raw.slice(0, 200));
  check('single-exhibit read has no owner_hash', !vPublic.raw.includes('owner_hash'));

  const vPrivate = await call(env, 'GET', `/api/exhibitions/${E1}`);
  check('anonymous GET private exhibit → 404 (no existence leak)', vPrivate.status === 404 && vPrivate.data.reason === 'not_found', vPrivate.raw);
  check('private exhibit response leaks no title/body/author', !vPrivate.raw.includes('흔들리는') && !vPrivate.raw.includes('명상록') && !vPrivate.raw.includes('아우렐리우스'));

  const bPrivate = await call(env, 'GET', `/api/exhibitions/${E1}`, { token: TOKEN_B });
  check('owner B GET owner A private exhibit → 404', bPrivate.status === 404);

  const aPrivate = await call(env, 'GET', `/api/exhibitions/${E1}`, { token: TOKEN_A });
  check('owner A GET own private exhibit → 200 visitorView:false', aPrivate.status === 200 && aPrivate.data.visitorView === false && aPrivate.data.exhibition.visibility === 'private', aPrivate.raw);

  /* S2 was never shared → its exhibit is not visitor-readable */
  const s2Anon = await call(env, 'GET', `/api/spaces/${S2}/exhibitions`);
  check('anonymous GET unshared S2 → 403 forbidden', s2Anon.status === 403);
  const e3Anon = await call(env, 'GET', `/api/exhibitions/${E3}`);
  check('anonymous GET exhibit of unshared S2 → 404', e3Anon.status === 404);
  const e3Owner = await call(env, 'GET', `/api/exhibitions/${E3}`, { token: TOKEN_A });
  check('owner A GET exhibit of unshared S2 → 200', e3Owner.status === 200 && e3Owner.data.visitorView === false);

  const missingEx = await call(env, 'GET', '/api/exhibitions/ex_missing');
  check('GET unknown exhibit → 404 not_found', missingEx.status === 404);
  const badExId = await call(env, 'GET', '/api/exhibitions/bad%20id');
  check('GET invalid exhibit id → 400 invalid_id', badExId.status === 400);

  /* /api/share/:slug — room + sanitized public exhibitions[] */
  const shared = await call(env, 'GET', `/api/share/${SHARE_S1}`);
  const exs = shared.data?.exhibitions ?? [];
  check('GET /api/share/:slug → 200 with exhibitions[] (only public)', shared.status === 200 && Array.isArray(exs) && exs.length === 1 && exs[0].id === E2, JSON.stringify(exs.map((e) => e.id)));
  check('shared exhibitions join live creation + sources + sortOrder/position', exs[0].creation.title.includes('명상록') && exs[0].creation.sources.length === 1 && exs[0].creation.authorLabel && exs[0].position && exs[0].exhibitionType === 'lectern' && exs[0].sortOrder === 1);
  check('shared room payload leaks no owner field or private exhibit', !shared.raw.includes('owner_hash') && !shared.raw.includes('ownerId') && !shared.raw.includes('wall-south') && !shared.raw.includes('독서대 위의 문장'));

  /* A room with no exhibits still returns an empty array */
  const shareS2 = await call(env, 'POST', `/api/spaces/${S2}/share`, { token: TOKEN_A });
  const sharedS2 = await call(env, 'GET', `/api/share/${shareS2.data.shareSlug}`);
  check('shared S2 returns its public frame exhibit (E3)', sharedS2.status === 200 && sharedS2.data.exhibitions.length === 1 && sharedS2.data.exhibitions[0].id === E3 && sharedS2.data.exhibitions[0].exhibitionType === 'frame');
}

/* ------------------------------------------------------------------ */
/* 9. Live join — editing the source creation updates every exhibition */
/* ------------------------------------------------------------------ */
console.log('\n[9] Live join after source creation edit');
{
  const edit = await call(env, 'PUT', `/api/creations/${C1}`, {
    token: TOKEN_A,
    body: {
      title: '명상록 서평 (개정) — 아침의 기록',
      body: '고쳐 쓴 본문입니다. 전시된 모든 자리에 즉시 반영되어야 합니다.',
      sources: [{ ...SOURCE_A, id: 'src_exhibit001', excerpt: '고쳐 쓴 출처 문장.' }]
    }
  });
  check('PUT creation C1 → 200 versioned:true currentVersion 2', edit.status === 200 && edit.data.versioned === true && edit.data.creation.currentVersion === 2, edit.raw.slice(0, 200));

  const ownerList = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A });
  const e2Owner = ownerList.data.exhibitions.find((e) => e.id === E2);
  check('owner GET /api/spaces/:id/exhibitions reflects edited title/body/version/source', e2Owner?.creation.title === '명상록 서평 (개정) — 아침의 기록' && e2Owner.creation.body.includes('고쳐 쓴 본문') && e2Owner.creation.currentVersion === 2 && e2Owner.creation.sources[0].excerpt === '고쳐 쓴 출처 문장.');

  const single = await call(env, 'GET', `/api/exhibitions/${E2}`); // visitor
  check('GET /api/exhibitions/:id (visitor) reflects edit', single.status === 200 && single.data.exhibition.creation.title === '명상록 서평 (개정) — 아침의 기록' && single.data.exhibition.creation.currentVersion === 2);

  const shared = await call(env, 'GET', `/api/share/${SHARE_S1}`);
  check('GET /api/share/:slug exhibitions[] reflects edit', shared.data.exhibitions[0].creation.title === '명상록 서평 (개정) — 아침의 기록' && shared.data.exhibitions[0].creation.body.includes('고쳐 쓴 본문'));

  const s2List = await call(env, 'GET', `/api/spaces/${S2}/exhibitions`, { token: TOKEN_A });
  check('same creation in second space S2 also shows the edit (single source of truth)', s2List.data.exhibitions[0].creation.title === '명상록 서평 (개정) — 아침의 기록' && s2List.data.exhibitions[0].creation.currentVersion === 2);
}

/* ------------------------------------------------------------------ */
/* 10. DELETE exhibition → source creation preserved                   */
/* ------------------------------------------------------------------ */
console.log('\n[10] DELETE /api/exhibitions/:id');
{
  const del = await call(env, 'DELETE', `/api/exhibitions/${E2}`, { token: TOKEN_A });
  check('owner DELETE exhibit → 200 { deleted, creationPreserved:true }', del.status === 200 && del.data.deleted === E2 && del.data.creationPreserved === true, del.raw);

  const stillThere = await call(env, 'GET', `/api/creations/${C1}`, { token: TOKEN_A });
  check('source creation C1 still exists after deleting the exhibition', stillThere.status === 200 && stillThere.data.creation.id === C1 && stillThere.data.creation.sources.length === 1);

  const creationList = await call(env, 'GET', '/api/creations', { token: TOKEN_A });
  check('GET /api/creations still lists C1 + C2', creationList.status === 200 && creationList.data.creations.length === 2);

  const gone = await call(env, 'GET', `/api/exhibitions/${E2}`);
  check('deleted exhibit → 404 for visitors', gone.status === 404);
  const goneOwner = await call(env, 'GET', `/api/exhibitions/${E2}`, { token: TOKEN_A });
  check('deleted exhibit → 404 for owner', goneOwner.status === 404);

  const delAgain = await call(env, 'DELETE', `/api/exhibitions/${E2}`, { token: TOKEN_A });
  check('DELETE again → 404 not_found', delAgain.status === 404);

  const shared = await call(env, 'GET', `/api/share/${SHARE_S1}`);
  check('shared room exhibitions[] no longer contains the deleted exhibit', shared.status === 200 && shared.data.exhibitions.length === 0);

  const dbStillHas = db.creations.has(C1) && db.sources.size >= 1 && !db.exhibitions.has(E2);
  check('D1 mock: creations row intact, exhibition row removed', dbStillHas);

  /* S2's E3 (same creation, another space) is untouched by deleting E2 */
  const s2List = await call(env, 'GET', `/api/spaces/${S2}/exhibitions`, { token: TOKEN_A });
  check('same creation exhibited in S2 is unaffected by deleting S1 exhibit', s2List.data.exhibitions.length === 1 && s2List.data.exhibitions[0].id === E3);
}

/* ------------------------------------------------------------------ */
/* 11. Deleting a creation leaves its exhibitions as empty shells      */
/* ------------------------------------------------------------------ */
console.log('\n[11] Creation deleted → exhibits degrade safely');
{
  const delC2 = await call(env, 'DELETE', `/api/creations/${C2}`, { token: TOKEN_A });
  check('DELETE creation C2 (owner) → 200', delC2.status === 200);

  const ownerList = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`, { token: TOKEN_A });
  const shell = ownerList.data.exhibitions.find((e) => e.creationId === C2);
  check('owner still sees the exhibit with creation:null (no crash)', !!shell && shell.creation === null, ownerList.raw.slice(0, 300));

  /* make that exhibit public on a shared space and confirm visitors never see it */
  await call(env, 'PUT', `/api/exhibitions/${shell.id}`, { token: TOKEN_A, body: { visibility: 'public' } });
  const visitorList = await call(env, 'GET', `/api/spaces/${S1}/exhibitions`);
  check('visitor list omits public exhibit whose source creation is gone', visitorList.status === 200 && visitorList.data.exhibitions.every((e) => e.creationId !== C2));
  const visitorSingle = await call(env, 'GET', `/api/exhibitions/${shell.id}`);
  check('visitor GET single exhibit with missing creation → 404', visitorSingle.status === 404);
}

/* ------------------------------------------------------------------ */
/* 12. Regressions on earlier routes (0001 / 0002)                     */
/* ------------------------------------------------------------------ */
console.log('\n[12] Regression — spaces · journals · creations · share');
{
  const journalPut = await call(env, 'PUT', '/api/journal', { token: TOKEN_A, body: { journal: { version: 1, quotes: {}, contemplationSeconds: 12 } } });
  check('PUT /api/journal → 200', journalPut.status === 200);
  const journalGet = await call(env, 'GET', '/api/journal', { token: TOKEN_A });
  check('GET /api/journal returns saved journal', journalGet.status === 200 && journalGet.data.journal.contemplationSeconds === 12);

  const spaces = await call(env, 'GET', '/api/spaces', { token: TOKEN_A });
  check('GET /api/spaces lists both owner A spaces', spaces.status === 200 && spaces.data.spaces.length === 2);

  const spaceDelByB = await call(env, 'DELETE', `/api/spaces/${S1}`, { token: TOKEN_B });
  check('owner B DELETE owner A space → 403', spaceDelByB.status === 403);

  const cListKind = await call(env, 'GET', '/api/creations?kind=review', { token: TOKEN_A });
  check('GET /api/creations?kind=review still filters', cListKind.status === 200 && cListKind.data.creations.length === 1 && cListKind.data.creations[0].id === C1);

  const versions = await call(env, 'GET', `/api/creations/${C1}/versions`, { token: TOKEN_A });
  check('GET /api/creations/:id/versions returns v2, v1', versions.status === 200 && versions.data.versions.length === 2 && versions.data.versions[0].versionNumber === 2);

  const sharedRoom = await call(env, 'GET', `/api/share/${SHARE_S1}`);
  check('GET /api/share/:slug still returns the room bundle', sharedRoom.status === 200 && sharedRoom.data.room && sharedRoom.data.room.payload.space.name === '주용의 전시 서재' && Array.isArray(sharedRoom.data.exhibitions));

  const badSlug = await call(env, 'GET', '/api/share/nope');
  check('GET /api/share/<invalid slug> → 400 invalid_slug', badSlug.status === 400);
}

/* ------------------------------------------------------------------ */
/* 13. Migration schema checks                                         */
/* ------------------------------------------------------------------ */
console.log('\n[13] migrations/0003_personal_exhibitions.sql schema');
{
  const sql = readFileSync(join(REPO, 'migrations/0003_personal_exhibitions.sql'), 'utf8');
  check('0003 creates table `exhibitions` (idempotent IF NOT EXISTS)', /CREATE TABLE IF NOT EXISTS exhibitions\s*\(/.test(sql));
  const tableMatch = /CREATE TABLE IF NOT EXISTS exhibitions\s*\(([\s\S]*?)\);/.exec(sql);
  const body = tableMatch ? tableMatch[1] : '';
  const required = [
    ['id TEXT PRIMARY KEY', /id\s+TEXT\s+PRIMARY\s+KEY/i],
    ['owner_hash', /owner_hash\s+TEXT\s+NOT\s+NULL/i],
    ['creation_id', /creation_id\s+TEXT\s+NOT\s+NULL/i],
    ['space_id', /space_id\s+TEXT\s+NOT\s+NULL/i],
    ['exhibition_type + bookshelf|frame|lectern', /exhibition_type\s+TEXT\s+NOT\s+NULL[\s\S]*?'bookshelf'[\s\S]*?'frame'[\s\S]*?'lectern'/i],
    ['slot_key', /slot_key\s+TEXT\s+NOT\s+NULL/i],
    ['position_json', /position_json\s+TEXT\s+NOT\s+NULL/i],
    ['sort_order INTEGER NOT NULL DEFAULT 0', /sort_order\s+INTEGER\s+NOT\s+NULL\s+DEFAULT\s+0/i],
    ['visibility default public + check', /visibility\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'public'[\s\S]*?'public'[\s\S]*?'private'/i],
    ['created_at', /created_at\s+TEXT\s+NOT\s+NULL/i],
    ['updated_at', /updated_at\s+TEXT\s+NOT\s+NULL/i]
  ];
  for (const [name, re] of required) check(`exhibitions column — ${name}`, re.test(body));
  check('index on exhibitions(space_id, sort_order)', /CREATE INDEX IF NOT EXISTS idx_exhibitions_space_sort ON exhibitions\(space_id,\s*sort_order\)/.test(sql));
  check('index on exhibitions(creation_id)', /CREATE INDEX IF NOT EXISTS idx_exhibitions_creation ON exhibitions\(creation_id\)/.test(sql));
  check('index on exhibitions(owner_hash)', /CREATE INDEX IF NOT EXISTS idx_exhibitions_owner ON exhibitions\(owner_hash\)/.test(sql));
  check('exhibitions does not duplicate the creation body (no body/title column)', !/^\s*(body|title)\s+TEXT/im.test(body));

  const m1 = readFileSync(join(REPO, 'migrations/0001_init.sql'), 'utf8');
  const m2 = readFileSync(join(REPO, 'migrations/0002_creator_studio.sql'), 'utf8');
  check('0001_init.sql still defines spaces + journals untouched', m1.includes('CREATE TABLE IF NOT EXISTS spaces') && m1.includes('CREATE TABLE IF NOT EXISTS journals'));
  check('0002_creator_studio.sql still defines creations/versions/sources', m2.includes('CREATE TABLE IF NOT EXISTS creations') && m2.includes('CREATE TABLE IF NOT EXISTS creation_versions') && m2.includes('CREATE TABLE IF NOT EXISTS creation_sources'));

  const workerSrc = readFileSync(join(REPO, 'worker/index.ts'), 'utf8');
  const exJsonBody = /function exhibitionJson\(([\s\S]*?)\n\}/.exec(workerSrc);
  const joinedBody = /function joinedCreationJson\(([\s\S]*?)\n\}/.exec(workerSrc);
  check(
    'worker exhibitionJson / joinedCreationJson never serialise owner_hash',
    !!exJsonBody && !!joinedBody && !/owner_hash\s*:/.test(exJsonBody[1]) && !/owner_hash\s*:/.test(joinedBody[1])
  );
  check('worker registers DELETE FROM exhibitions (not creations) for exhibit removal', /DELETE FROM exhibitions WHERE id = \?/.test(workerSrc));
}

/* ------------------------------------------------------------------ */
console.log(`\nPR #15 EXHIBITION API — ${total - failed}/${total} passed${failed ? ` · ${failed} FAILED` : ''}`);
if (failed > 0) process.exit(1);
console.log('ALL_EXHIBITION_API_TESTS_PASSED');
