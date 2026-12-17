// Postgres data layer. Works with Supabase (use its pooler connection string) or any Postgres.
const crypto = require('node:crypto');
const { Pool, types } = require('pg');

// Return timestamps as ISO strings and bigint counts as numbers.
types.setTypeParser(1184, (v) => new Date(v).toISOString()); // timestamptz
types.setTypeParser(1114, (v) => new Date(`${v}Z`).toISOString()); // timestamp
types.setTypeParser(20, (v) => Number(v)); // int8

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL is not set. Use your Supabase connection string (Project Settings → Database → Session pooler).');
  process.exit(1);
}

// All tables live in their own schema, not "public". Supabase exposes "public" through its REST API
// with a key that is meant to be public, and other apps or templates may already use names like
// "reports" there.
const SCHEMA = process.env.DB_SCHEMA || 'poornhwa';
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(SCHEMA)) {
  console.error('DB_SCHEMA may only contain lowercase letters, digits and underscores.');
  process.exit(1);
}

const isLocal = /@(localhost|127\.0\.0\.1|postgres|db)(:|\/)/.test(DATABASE_URL);
const pool = new Pool({
  connectionString: DATABASE_URL,
  // Supabase requires TLS; its pooler certificate is not in Node's default CA list.
  ssl: isLocal || process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX) || 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  application_name: 'poornhwa',
});
pool.on('error', (err) => console.error('Postgres pool error:', err.message));
// Runs before any other query on each new connection.
pool.on('connect', (client) => { client.query(`SET search_path TO ${SCHEMA}`).catch(() => {}); });

const q = (text, params) => pool.query(text, params);
const one = async (text, params) => (await pool.query(text, params)).rows[0] || null;
const all = async (text, params) => (await pool.query(text, params)).rows;

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const TABLES = `
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

-- Every stored image. Bytes live in Telegram (or on local disk in development).
CREATE TABLE IF NOT EXISTS media (
  id text PRIMARY KEY,
  driver text NOT NULL,
  tg_file_id text,
  tg_message_id bigint,
  local_path text,
  mime text NOT NULL,
  size integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS series (
  id serial PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  author text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ongoing',
  cover text REFERENCES media(id) ON DELETE SET NULL,
  views integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tags (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS series_tags (
  series_id integer NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  tag_id integer NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (series_id, tag_id)
);

CREATE TABLE IF NOT EXISTS chapters (
  id serial PRIMARY KEY,
  series_id integer NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  number double precision NOT NULL,
  title text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (series_id, number)
);

CREATE TABLE IF NOT EXISTS pages (
  id serial PRIMARY KEY,
  chapter_id integer NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  idx integer NOT NULL,
  file text NOT NULL REFERENCES media(id)
);

CREATE TABLE IF NOT EXISTS reports (
  id serial PRIMARY KEY,
  series_id integer REFERENCES series(id) ON DELETE SET NULL,
  chapter_id integer REFERENCES chapters(id) ON DELETE SET NULL,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chapters_series ON chapters(series_id, number);
CREATE INDEX IF NOT EXISTS idx_pages_chapter ON pages(chapter_id, idx);
CREATE INDEX IF NOT EXISTS idx_pages_file ON pages(file);
CREATE INDEX IF NOT EXISTS idx_series_updated ON series(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_open ON reports(resolved, created_at DESC);

-- Added later: safe to re-run on existing databases.
ALTER TABLE series ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_media_created ON media(created_at);

-- Telegram import: chats the bot has seen, and images posted in the allowed ones.
CREATE TABLE IF NOT EXISTS tg_sources (
  chat_id bigint PRIMARY KEY,
  title text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tg_inbox (
  id serial PRIMARY KEY,
  chat_id bigint NOT NULL,
  message_id bigint NOT NULL,
  media_group_id text,
  file_id text NOT NULL,
  file_unique_id text NOT NULL,
  thumb_file_id text,
  kind text NOT NULL,
  mime text NOT NULL,
  size integer,
  width integer,
  height integer,
  file_name text NOT NULL DEFAULT '',
  caption text NOT NULL DEFAULT '',
  posted_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chat_id, message_id, file_unique_id)
);
CREATE INDEX IF NOT EXISTS idx_tg_inbox_status ON tg_inbox(status, chat_id, message_id);
`;

async function migrate() {
  // Serialise migrations if several instances start at once.
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(727274)');
    await c.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
    await c.query(`SET LOCAL search_path TO ${SCHEMA}`);
    await c.query(TABLES);
  });
}

// Cookie-signing secret: SESSION_SECRET if set, otherwise one generated once and kept in the database,
// so logins survive restarts on hosts with throwaway disks (like Render's free tier).
async function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  await q(`INSERT INTO settings (key, value) VALUES ('session_secret', $1) ON CONFLICT (key) DO NOTHING`,
    [crypto.randomBytes(32).toString('hex')]);
  return (await one(`SELECT value FROM settings WHERE key = 'session_secret'`)).value;
}

async function setTags(client, seriesId, tagNames) {
  const names = [...new Set(tagNames.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
  await client.query('DELETE FROM series_tags WHERE series_id = $1', [seriesId]);
  if (!names.length) return;
  await client.query('INSERT INTO tags (name) SELECT unnest($1::text[]) ON CONFLICT (name) DO NOTHING', [names]);
  await client.query('INSERT INTO series_tags (series_id, tag_id) SELECT $1, id FROM tags WHERE name = ANY($2::text[])', [seriesId, names]);
}

const SERIES_COLS = `s.*,
  (SELECT count(*)::int FROM chapters c WHERE c.series_id = s.id) AS chapter_count,
  (SELECT max(number) FROM chapters c WHERE c.series_id = s.id) AS latest_chapter,
  coalesce((SELECT array_agg(t.name ORDER BY t.name) FROM tags t JOIN series_tags st ON st.tag_id = t.id WHERE st.series_id = s.id), '{}') AS tags`;

const likeEscape = (v) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

async function listSeries({ q: search = '', tag = '', sort = 'updated', limit = 500 } = {}) {
  const order = {
    updated: 's.updated_at DESC',
    title: 'lower(s.title) ASC',
    popular: 's.views DESC, s.updated_at DESC',
    new: 's.created_at DESC',
    featured: 's.featured DESC, s.views DESC, s.updated_at DESC',
  }[sort] || 's.updated_at DESC';
  const where = [];
  const params = [];
  if (search) {
    params.push(`%${likeEscape(search)}%`);
    where.push(`(s.title ILIKE $${params.length} OR s.author ILIKE $${params.length} OR s.description ILIKE $${params.length})`);
  }
  if (tag) {
    params.push(tag.toLowerCase());
    where.push(`s.id IN (SELECT st.series_id FROM series_tags st JOIN tags t ON t.id = st.tag_id WHERE t.name = $${params.length})`);
  }
  params.push(limit);
  return all(`SELECT ${SERIES_COLS} FROM series s ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ${order} LIMIT $${params.length}`, params);
}

const allTags = () => all(`SELECT t.name, count(st.series_id)::int AS n FROM tags t
  JOIN series_tags st ON st.tag_id = t.id GROUP BY t.id ORDER BY n DESC, t.name`);

async function getSeries(slug) {
  const s = await one(`SELECT ${SERIES_COLS} FROM series s WHERE s.slug = $1`, [slug]);
  if (!s) return null;
  s.chapters = await all(`SELECT c.*, (SELECT count(*)::int FROM pages p WHERE p.chapter_id = c.id) AS page_count
    FROM chapters c WHERE series_id = $1 ORDER BY number DESC`, [s.id]);
  return s;
}

async function getChapter(seriesId, number) {
  const c = await one('SELECT * FROM chapters WHERE series_id = $1 AND number = $2', [seriesId, number]);
  if (!c) return null;
  const [pages, prev, next] = await Promise.all([
    all('SELECT * FROM pages WHERE chapter_id = $1 ORDER BY idx', [c.id]),
    one('SELECT number FROM chapters WHERE series_id = $1 AND number < $2 ORDER BY number DESC LIMIT 1', [seriesId, number]),
    one('SELECT number FROM chapters WHERE series_id = $1 AND number > $2 ORDER BY number ASC LIMIT 1', [seriesId, number]),
  ]);
  return Object.assign(c, { pages, prev, next });
}

// Numbers for the admin dashboard.
async function adminStats() {
  const [totals, daily, recent, top] = await Promise.all([
    one(`SELECT
      (SELECT count(*)::int FROM series) AS series,
      (SELECT count(*)::int FROM series WHERE featured) AS featured,
      (SELECT count(*)::int FROM chapters) AS chapters,
      (SELECT count(*)::int FROM pages) AS pages,
      (SELECT coalesce(sum(views), 0)::bigint FROM series) AS views,
      (SELECT count(*)::int FROM reports WHERE NOT resolved) AS open_reports,
      (SELECT count(*)::int FROM reports WHERE NOT resolved AND reason = 'minor') AS urgent_reports,
      (SELECT count(*)::int FROM media) AS files,
      (SELECT coalesce(sum(size), 0)::bigint FROM media) AS bytes`),
    // Images stored per day for the last 14 days (zero-filled).
    all(`SELECT to_char(d, 'YYYY-MM-DD') AS day, count(m.id)::int AS n
      FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') AS d
      LEFT JOIN media m ON m.created_at >= d AND m.created_at < d + interval '1 day'
      GROUP BY d ORDER BY d`),
    all(`SELECT c.id, c.number, c.title, c.created_at, s.slug, s.title AS series_title, s.cover,
        (SELECT count(*)::int FROM pages p WHERE p.chapter_id = c.id) AS page_count
      FROM chapters c JOIN series s ON s.id = c.series_id ORDER BY c.created_at DESC LIMIT 6`),
    all(`SELECT slug, title, cover, views FROM series ORDER BY views DESC, title LIMIT 6`),
  ]);
  const attention = await all(`SELECT slug, title,
      NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id = s.id) AS no_chapters,
      cover IS NULL AS no_cover
    FROM series s WHERE cover IS NULL OR NOT EXISTS (SELECT 1 FROM chapters c WHERE c.series_id = s.id)
    ORDER BY updated_at DESC LIMIT 8`);
  return { totals, daily, recent, top, attention };
}

module.exports = { SCHEMA, pool, q, one, all, tx, migrate, sessionSecret, setTags, listSeries, allTags, getSeries, getChapter, adminStats };
