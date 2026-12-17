const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'poornhwa.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS series (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  author TEXT DEFAULT '',
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'ongoing',
  cover TEXT,
  views INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS series_tags (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (series_id, tag_id)
);

CREATE TABLE IF NOT EXISTS chapters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  number REAL NOT NULL,
  title TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE (series_id, number)
);

CREATE TABLE IF NOT EXISTS pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  file TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  series_id INTEGER REFERENCES series(id) ON DELETE SET NULL,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  resolved INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_chapters_series ON chapters(series_id, number);
CREATE INDEX IF NOT EXISTS idx_pages_chapter ON pages(chapter_id, idx);
`);

function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function setTags(seriesId, tagNames) {
  db.prepare('DELETE FROM series_tags WHERE series_id = ?').run(seriesId);
  const ins = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
  const get = db.prepare('SELECT id FROM tags WHERE name = ?');
  const link = db.prepare('INSERT OR IGNORE INTO series_tags (series_id, tag_id) VALUES (?, ?)');
  for (const raw of tagNames) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    ins.run(name);
    link.run(seriesId, get.get(name).id);
  }
}

function tagsFor(seriesId) {
  return db.prepare(`SELECT t.name FROM tags t JOIN series_tags st ON st.tag_id = t.id
    WHERE st.series_id = ? ORDER BY t.name`).all(seriesId).map(r => r.name);
}

function listSeries({ q = '', tag = '', sort = 'updated' } = {}) {
  const order = {
    updated: 's.updated_at DESC',
    title: 's.title COLLATE NOCASE ASC',
    popular: 's.views DESC',
    new: 's.created_at DESC',
  }[sort] || 's.updated_at DESC';
  const where = [];
  const params = [];
  if (q) {
    where.push('(s.title LIKE ? OR s.author LIKE ? OR s.description LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (tag) {
    where.push(`s.id IN (SELECT st.series_id FROM series_tags st JOIN tags t ON t.id = st.tag_id WHERE t.name = ?)`);
    params.push(tag.toLowerCase());
  }
  const rows = db.prepare(`
    SELECT s.*, (SELECT COUNT(*) FROM chapters c WHERE c.series_id = s.id) AS chapter_count,
      (SELECT MAX(number) FROM chapters c WHERE c.series_id = s.id) AS latest_chapter
    FROM series s ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${order}`).all(...params);
  return rows.map(r => ({ ...r, tags: tagsFor(r.id) }));
}

function allTags() {
  return db.prepare(`SELECT t.name, COUNT(st.series_id) AS n FROM tags t
    JOIN series_tags st ON st.tag_id = t.id GROUP BY t.id ORDER BY n DESC, t.name`).all();
}

function getSeries(slug) {
  const s = db.prepare('SELECT * FROM series WHERE slug = ?').get(slug);
  if (!s) return null;
  s.tags = tagsFor(s.id);
  s.chapters = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM pages p WHERE p.chapter_id = c.id) AS page_count
    FROM chapters c WHERE series_id = ? ORDER BY number DESC`).all(s.id);
  return s;
}

function getChapter(seriesId, number) {
  const c = db.prepare('SELECT * FROM chapters WHERE series_id = ? AND number = ?').get(seriesId, number);
  if (!c) return null;
  c.pages = db.prepare('SELECT * FROM pages WHERE chapter_id = ? ORDER BY idx').all(c.id);
  c.prev = db.prepare('SELECT number FROM chapters WHERE series_id = ? AND number < ? ORDER BY number DESC LIMIT 1').get(seriesId, number) || null;
  c.next = db.prepare('SELECT number FROM chapters WHERE series_id = ? AND number > ? ORDER BY number ASC LIMIT 1').get(seriesId, number) || null;
  return c;
}

module.exports = { db, tx, setTags, tagsFor, listSeries, allTags, getSeries, getChapter };
