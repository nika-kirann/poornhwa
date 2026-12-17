const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');

const { db, tx, setTags, listSeries, allTags, getSeries, getChapter } = require('./db');
const views = require('./views');
const adminViews = require('./admin-views');

const ROOT = path.join(__dirname, '..');
const UPLOADS = process.env.UPLOADS_DIR || path.join(ROOT, 'uploads');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const CONTACT_EMAIL = process.env.CONTACT_EMAIL || '';
const IS_PROD = process.env.NODE_ENV === 'production';

fs.mkdirSync(UPLOADS, { recursive: true });

// Secret used to sign cookies. Persisted so sessions survive restarts.
const SECRET = process.env.SESSION_SECRET || (() => {
  const file = path.join(ROOT, 'data', '.secret');
  try { return fs.readFileSync(file, 'utf8'); } catch {}
  const s = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
})();

// ---------- signed cookies ----------
const sign = (v) => `${v}.${crypto.createHmac('sha256', SECRET).update(v).digest('base64url')}`;
function unsign(signed) {
  if (!signed) return null;
  const i = signed.lastIndexOf('.');
  if (i < 0) return null;
  const v = signed.slice(0, i);
  const a = Buffer.from(sign(v)); const b = Buffer.from(signed);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? v : null;
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setCookie(res, name, value, { maxAge, sameSite = 'Lax' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', `SameSite=${sameSite}`];
  if (maxAge != null) parts.push(`Max-Age=${maxAge}`);
  if (IS_PROD) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

const AGE_COOKIE = 'age_ok';
const ADMIN_COOKIE = 'admin';
const ADMIN_TTL = 60 * 60 * 12; // 12h

function adminSession(req) {
  const v = unsign(req.cookies[ADMIN_COOKIE]);
  if (!v) return null;
  const [nonce, exp] = v.split(':');
  if (!exp || Date.now() / 1000 > Number(exp)) return null;
  return { csrf: crypto.createHmac('sha256', SECRET).update(`csrf:${nonce}`).digest('hex') };
}

// ---------- uploads ----------
const IMAGE_SIGS = [
  { ext: '.jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: '.png', test: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: '.gif', test: (b) => b.slice(0, 4).toString() === 'GIF8' },
  { ext: '.webp', test: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' },
  { ext: '.avif', test: (b) => b.slice(4, 8).toString() === 'ftyp' && /avi[fs]/.test(b.slice(8, 12).toString()) },
];

const upload = multer({
  dest: path.join(UPLOADS, '.tmp'),
  limits: { fileSize: 25 * 1024 * 1024, files: 1000 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

// Checks the file's real type, moves it into place, and returns its stored name.
function storeImage(file, subdir) {
  const fd = fs.openSync(file.path, 'r');
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  fs.closeSync(fd);
  const sig = IMAGE_SIGS.find((s) => s.test(head));
  if (!sig) { fs.rmSync(file.path, { force: true }); throw new Error(`“${file.originalname}” is not a supported image (JPEG, PNG, GIF, WebP or AVIF).`); }
  const rel = path.posix.join(subdir, `${crypto.randomBytes(12).toString('hex')}${sig.ext}`);
  fs.mkdirSync(path.join(UPLOADS, subdir), { recursive: true });
  fs.renameSync(file.path, path.join(UPLOADS, rel));
  return rel;
}
const removeMedia = (rel) => rel && fs.rmSync(path.join(UPLOADS, rel), { force: true });
const cleanupTmp = (req) => {
  const files = Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
  if (req.file) files.push(req.file);
  for (const f of files) fs.rmSync(f.path, { force: true });
};

function slugify(title) {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 80) || 'series';
  let slug = base; let n = 2;
  while (db.prepare('SELECT 1 FROM series WHERE slug = ?').get(slug)) slug = `${base}-${n++}`;
  return slug;
}

const safeBack = (v, fallback = '/') => (typeof v === 'string' && /^\/(?!\/)/.test(v) ? v : fallback);

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

app.use((req, res, next) => {
  req.cookies = parseCookies(req);
  req.admin = adminSession(req);
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'",
  });
  next();
});

app.use('/static', express.static(path.join(ROOT, 'public'), { maxAge: IS_PROD ? '7d' : 0 }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

app.get('/age-check', (req, res) => res.send(views.ageGate({ next: safeBack(req.query.next) })));
app.post('/age-check', (req, res) => {
  if (req.body.confirm !== 'yes') return res.redirect('/age-check');
  setCookie(res, AGE_COOKIE, sign('1'), { maxAge: 60 * 60 * 24 * 30 });
  res.redirect(safeBack(req.body.next));
});

// Everything below needs the age confirmation, media included.
app.use((req, res, next) => {
  if (unsign(req.cookies[AGE_COOKIE]) === '1') return next();
  if (req.path.startsWith('/media/')) return res.status(403).end();
  res.redirect(`/age-check?next=${encodeURIComponent(req.originalUrl)}`);
});

app.use('/media', (req, res, next) => {
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  next();
}, express.static(UPLOADS, { maxAge: IS_PROD ? '30d' : 0, dotfiles: 'deny', index: false }));

// ---------- public pages ----------
app.get('/', (req, res) => {
  const q = String(req.query.q || '').slice(0, 100);
  const tag = String(req.query.tag || '').slice(0, 50);
  const sort = String(req.query.sort || 'updated');
  const series = listSeries({ q, tag, sort });
  const browsing = !!(q || tag);
  const withChapters = browsing ? [] : listSeries({ sort: 'popular' }).filter((s) => s.chapter_count > 0);
  res.send(views.home({
    series, tags: allTags(), q, tag, sort, admin: !!req.admin,
    featured: withChapters.slice(0, 5),
    trending: withChapters.slice(0, 10),
    fresh: browsing ? [] : listSeries({ sort: 'new' }).filter((s) => s.chapter_count > 0).slice(0, 10),
  }));
});

// Picks a random series with at least one chapter.
app.get('/random', (req, res) => {
  const r = db.prepare('SELECT slug FROM series s WHERE EXISTS (SELECT 1 FROM chapters c WHERE c.series_id = s.id) ORDER BY RANDOM() LIMIT 1').get();
  res.redirect(r ? `/series/${r.slug}` : '/');
});

app.get('/library', (req, res) => res.send(views.libraryPage({ admin: !!req.admin })));
app.get('/policy', (req, res) => res.send(views.policy({ admin: !!req.admin, contact: CONTACT_EMAIL })));

// Card HTML for the library page (favourites are kept in the browser).
app.get('/partials/cards', (req, res) => {
  const slugs = String(req.query.slugs || '').split(',').filter(Boolean).slice(0, 200);
  const bySlug = new Map(listSeries().map((s) => [s.slug, s]));
  res.type('html').send(slugs.map((sl) => bySlug.get(sl)).filter(Boolean).map(views.seriesCard).join(''));
});

// Live search suggestions for the header search box.
app.get('/api/search', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q.length < 2) return res.json([]);
  res.json(listSeries({ q, sort: 'popular' }).slice(0, 6).map((s) => ({
    slug: s.slug, title: s.title, cover: s.cover, author: s.author, tags: s.tags.slice(0, 3), latest: s.latest_chapter,
  })));
});

app.get('/series/:slug', (req, res, next) => {
  const s = getSeries(req.params.slug);
  if (!s) return next();
  db.prepare('UPDATE series SET views = views + 1 WHERE id = ?').run(s.id);
  s.views += 1;
  const related = s.tags.length ? listSeries({ sort: 'popular' })
    .filter((x) => x.id !== s.id && x.tags.some((t) => s.tags.includes(t)))
    .sort((a, b) => b.tags.filter((t) => s.tags.includes(t)).length - a.tags.filter((t) => s.tags.includes(t)).length)
    .slice(0, 8) : [];
  res.send(views.seriesPage({ s, related, admin: !!req.admin }));
});

app.get('/series/:slug/:num', (req, res, next) => {
  const s = getSeries(req.params.slug);
  const num = Number(req.params.num);
  if (!s || !Number.isFinite(num)) return next();
  const c = getChapter(s.id, num);
  if (!c) return next();
  res.send(views.reader({ s, c }));
});

app.post('/report', (req, res) => {
  const reasons = ['minor', 'non-consent', 'copyright', 'broken', 'other'];
  const reason = reasons.includes(req.body.reason) ? req.body.reason : 'other';
  const sid = Number(req.body.series_id) || null;
  const cid = Number(req.body.chapter_id) || null;
  db.prepare('INSERT INTO reports (series_id, chapter_id, reason, details) VALUES (?, ?, ?, ?)')
    .run(sid, cid, reason, String(req.body.details || '').slice(0, 2000));
  if (req.get('accept')?.includes('application/json')) return res.json({ ok: true });
  res.send(views.message({ title: 'Report received', text: 'Thanks. A moderator will review it.', link: safeBack(req.body.back), admin: !!req.admin }));
});

// ---------- admin ----------
const loginAttempts = new Map();
app.get('/admin/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.send(views.message({ title: 'Admin disabled', text: 'Set the ADMIN_PASSWORD environment variable and restart the server to enable the admin panel.' }));
  res.send(adminViews.login({}));
});
app.post('/admin/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.redirect('/admin/login');
  const key = req.ip;
  const rec = loginAttempts.get(key) || { n: 0, until: 0 };
  if (Date.now() < rec.until) return res.status(429).send(adminViews.login({ error: 'Too many attempts. Try again in a few minutes.' }));
  const a = crypto.createHash('sha256').update(String(req.body.password || '')).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    rec.n += 1;
    if (rec.n >= 5) { rec.until = Date.now() + 5 * 60 * 1000; rec.n = 0; }
    loginAttempts.set(key, rec);
    return res.status(401).send(adminViews.login({ error: 'Wrong password.' }));
  }
  loginAttempts.delete(key);
  const exp = Math.floor(Date.now() / 1000) + ADMIN_TTL;
  setCookie(res, ADMIN_COOKIE, sign(`${crypto.randomBytes(16).toString('hex')}:${exp}`), { maxAge: ADMIN_TTL, sameSite: 'Strict' });
  res.redirect('/admin');
});

function requireAdmin(req, res, next) {
  if (!req.admin) return res.redirect('/admin/login');
  next();
}
function checkCsrf(req, res, next) {
  const t = String(req.body?.csrf || '');
  const ok = t.length === req.admin.csrf.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(req.admin.csrf));
  if (!ok) { cleanupTmp(req); return res.status(403).send(views.message({ title: 'Session expired', text: 'Reload the page and try again.', link: '/admin', admin: true })); }
  next();
}

app.use('/admin', requireAdmin);

app.post('/admin/logout', checkCsrf, (req, res) => {
  setCookie(res, ADMIN_COOKIE, '', { maxAge: 0, sameSite: 'Strict' });
  res.redirect('/');
});

app.get('/admin', (req, res) => {
  const openReports = db.prepare('SELECT COUNT(*) AS n FROM reports WHERE resolved = 0').get().n;
  res.send(adminViews.dashboard({ series: listSeries({ sort: 'updated' }), openReports, csrf: req.admin.csrf }));
});

app.get('/admin/series/new', (req, res) => res.send(adminViews.newSeries({ csrf: req.admin.csrf })));
app.post('/admin/series/new', upload.single('cover'), checkCsrf, (req, res) => {
  const b = req.body;
  const values = { title: b.title, author: b.author, description: b.description, tags: String(b.tags || '').split(','), status: b.status };
  const fail = (error) => { cleanupTmp(req); res.status(400).send(adminViews.newSeries({ csrf: req.admin.csrf, error, values })); };
  if (!String(b.title || '').trim()) return fail('Title is required.');
  if (b.attest !== '1') return fail('You must confirm that all characters are adults and that you have the rights to publish this work.');
  let cover = null;
  try { if (req.file) cover = storeImage(req.file, 'covers'); } catch (e) { return fail(e.message); }
  const slug = slugify(b.title);
  tx(() => {
    const { lastInsertRowid } = db.prepare(`INSERT INTO series (slug, title, author, description, status, cover) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(slug, b.title.trim(), String(b.author || '').trim(), String(b.description || '').trim(),
        adminViews.STATUSES.includes(b.status) ? b.status : 'ongoing', cover);
    setTags(Number(lastInsertRowid), values.tags);
  });
  res.redirect(`/admin/series/${slug}`);
});

app.get('/admin/series/:slug', (req, res, next) => {
  const s = getSeries(req.params.slug);
  if (!s) return next();
  res.send(adminViews.editSeries({ s, csrf: req.admin.csrf, notice: req.query.ok ? 'Saved.' : '' }));
});

app.post('/admin/series/:slug', upload.single('cover'), checkCsrf, (req, res, next) => {
  const s = getSeries(req.params.slug);
  if (!s) { cleanupTmp(req); return next(); }
  const b = req.body;
  if (!String(b.title || '').trim()) { cleanupTmp(req); return res.status(400).send(adminViews.editSeries({ s, csrf: req.admin.csrf, error: 'Title is required.' })); }
  let cover = s.cover;
  if (req.file) {
    try { cover = storeImage(req.file, 'covers'); } catch (e) { return res.status(400).send(adminViews.editSeries({ s, csrf: req.admin.csrf, error: e.message })); }
    if (s.cover) removeMedia(s.cover);
  }
  tx(() => {
    db.prepare(`UPDATE series SET title = ?, author = ?, description = ?, status = ?, cover = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(b.title.trim(), String(b.author || '').trim(), String(b.description || '').trim(),
        adminViews.STATUSES.includes(b.status) ? b.status : s.status, cover, s.id);
    setTags(s.id, String(b.tags || '').split(','));
  });
  res.redirect(`/admin/series/${s.slug}?ok=1`);
});

app.post('/admin/series/:slug/chapters', upload.array('pages', 1000), checkCsrf, (req, res, next) => {
  const s = getSeries(req.params.slug);
  if (!s) { cleanupTmp(req); return next(); }
  const fail = (error) => { cleanupTmp(req); res.status(400).send(adminViews.editSeries({ s, csrf: req.admin.csrf, error })); };
  const number = Number(req.body.number);
  if (!Number.isFinite(number) || number < 0) return fail('Enter a valid chapter number.');
  if (s.chapters.some((c) => c.number === number)) return fail(`Chapter ${number} already exists. Delete it first to replace it.`);
  const files = (req.files || []).slice().sort((a, b) => a.originalname.localeCompare(b.originalname, undefined, { numeric: true, sensitivity: 'base' }));
  if (!files.length) return fail('Choose at least one page image.');
  const stored = [];
  try {
    for (const f of files) stored.push(storeImage(f, `pages/${s.id}`));
  } catch (e) {
    stored.forEach(removeMedia);
    return fail(e.message);
  }
  tx(() => {
    const { lastInsertRowid } = db.prepare('INSERT INTO chapters (series_id, number, title) VALUES (?, ?, ?)')
      .run(s.id, number, String(req.body.title || '').trim());
    const ins = db.prepare('INSERT INTO pages (chapter_id, idx, file) VALUES (?, ?, ?)');
    stored.forEach((file, i) => ins.run(Number(lastInsertRowid), i, file));
    db.prepare(`UPDATE series SET updated_at = datetime('now') WHERE id = ?`).run(s.id);
  });
  res.redirect(`/admin/series/${s.slug}?ok=1`);
});

app.post('/admin/chapters/:id/delete', checkCsrf, (req, res, next) => {
  const c = db.prepare('SELECT c.*, s.slug FROM chapters c JOIN series s ON s.id = c.series_id WHERE c.id = ?').get(Number(req.params.id));
  if (!c) return next();
  const files = db.prepare('SELECT file FROM pages WHERE chapter_id = ?').all(c.id);
  db.prepare('DELETE FROM chapters WHERE id = ?').run(c.id);
  files.forEach((f) => removeMedia(f.file));
  res.redirect(`/admin/series/${c.slug}?ok=1`);
});

app.post('/admin/series/:slug/delete', checkCsrf, (req, res, next) => {
  const s = getSeries(req.params.slug);
  if (!s) return next();
  db.prepare('DELETE FROM series WHERE id = ?').run(s.id);
  removeMedia(s.cover);
  fs.rmSync(path.join(UPLOADS, 'pages', String(s.id)), { recursive: true, force: true });
  res.redirect('/admin');
});

app.get('/admin/reports', (req, res) => {
  const rows = db.prepare(`SELECT r.*, s.slug, s.title, c.number AS chapter_number FROM reports r
    LEFT JOIN series s ON s.id = r.series_id LEFT JOIN chapters c ON c.id = r.chapter_id
    ORDER BY r.resolved ASC, (r.reason = 'minor') DESC, r.created_at DESC LIMIT 500`).all();
  res.send(adminViews.reports({ rows, csrf: req.admin.csrf }));
});
app.post('/admin/reports/:id/resolve', checkCsrf, (req, res) => {
  db.prepare('UPDATE reports SET resolved = 1 WHERE id = ?').run(Number(req.params.id));
  res.redirect('/admin/reports');
});

// ---------- errors ----------
app.use((req, res) => res.status(404).send(views.message({ title: 'Not found', text: 'That page doesn’t exist.', admin: !!req.admin })));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  cleanupTmp(req);
  console.error(err);
  const text = err instanceof multer.MulterError ? `Upload error: ${err.message}` : 'Something went wrong.';
  res.status(err instanceof multer.MulterError ? 400 : 500).send(views.message({ title: 'Error', text, admin: !!req.admin }));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`${views.SITE} running at http://localhost:${PORT}`);
    if (!ADMIN_PASSWORD) console.log('Admin panel disabled: set ADMIN_PASSWORD to enable it.');
  });
}

module.exports = app;
