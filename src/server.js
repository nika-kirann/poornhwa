const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');

const db = require('./db');
const storage = require('./storage');
const views = require('./views');
const adminViews = require('./admin-views');
const inbox = require('./telegram-inbox');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const CONTACT_EMAIL = process.env.CONTACT_EMAIL || '';
const IS_PROD = process.env.NODE_ENV === 'production';
const STARTED = Date.now();

let SECRET = ''; // set in start()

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
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* malformed cookie */ }
    }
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
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/gif', test: (b) => b.subarray(0, 4).toString() === 'GIF8' },
  { mime: 'image/webp', test: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  { mime: 'image/avif', test: (b) => b.subarray(4, 8).toString() === 'ftyp' && /avi[fs]/.test(b.subarray(8, 12).toString()) },
];

const upload = multer({
  dest: path.join(os.tmpdir(), 'poornhwa-uploads'),
  limits: { fileSize: storage.MAX_FILE_BYTES, files: 1000 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

// Checks each file's real type from its first bytes. Returns [{path, mime}] or throws.
function checkImages(files) {
  return files.map((file) => {
    const head = Buffer.alloc(16);
    const fd = fs.openSync(file.path, 'r');
    fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    const sig = IMAGE_SIGS.find((s) => s.test(head));
    if (!sig) throw new Error(`“${file.originalname}” is not a supported image (JPEG, PNG, GIF, WebP or AVIF).`);
    return { path: file.path, mime: sig.mime };
  });
}
const cleanupTmp = (req) => {
  const files = Array.isArray(req.files) ? [...req.files] : Object.values(req.files || {}).flat();
  if (req.file) files.push(req.file);
  for (const f of files) fs.rmSync(f.path, { force: true });
};

async function slugify(title) {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 80) || 'series';
  const taken = new Set((await db.all('SELECT slug FROM series WHERE slug = $1 OR slug LIKE $2', [base, `${base}-%`])).map((r) => r.slug));
  let slug = base; let n = 2;
  while (taken.has(slug)) slug = `${base}-${n++}`;
  return slug;
}

const safeBack = (v, fallback = '/') => (typeof v === 'string' && /^\/(?!\/)/.test(v) ? v : fallback);

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
// Render (and most hosts) put one proxy in front of the app.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));

// Health check for Render and uptime monitors. Kept outside the age gate and cheap.
// It also runs a tiny query, which keeps a free Supabase project from pausing.
app.get('/healthz', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await Promise.race([db.q('SELECT 1'), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))]);
    res.json({ status: 'ok', db: 'ok', storage: storage.DRIVER, uptime: Math.round((Date.now() - STARTED) / 1000) });
  } catch (e) {
    res.status(503).json({ status: 'error', db: e.message });
  }
});

app.use((req, res, next) => {
  req.cookies = parseCookies(req);
  req.admin = adminSession(req);
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'",
  });
  if (IS_PROD) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use('/static', express.static(path.join(ROOT, 'public'), { maxAge: IS_PROD ? '7d' : 0 }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

app.get('/age-check', (req, res) => res.send(views.ageGate({ next: safeBack(req.query.next) })));
app.post('/age-check', (req, res) => {
  if (req.body?.confirm !== 'yes') return res.redirect('/age-check');
  setCookie(res, AGE_COOKIE, sign('1'), { maxAge: 60 * 60 * 24 * 30 });
  res.redirect(safeBack(req.body.next));
});

// Telegram delivers the bot's updates here (Telegram import). Checked by a secret header, not the age gate.
app.post(inbox.WEBHOOK_PATH, express.json({ limit: '1mb' }), async (req, res) => {
  if (!inbox.verify(req.get('x-telegram-bot-api-secret-token'))) return res.status(401).end();
  try { await inbox.handleUpdate(req.body || {}); } catch (e) { console.error(`Telegram update failed: ${e.message}`); }
  res.json({ ok: true });
});

// Everything below needs the age confirmation, media included.
app.use((req, res, next) => {
  if (unsign(req.cookies[AGE_COOKIE]) === '1') return next();
  if (req.path.startsWith('/media/')) return res.status(403).end();
  res.redirect(`/age-check?next=${encodeURIComponent(req.originalUrl)}`);
});

app.get('/media/:id', (req, res, next) => {
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  next();
}, storage.serve);

// ---------- public pages ----------
app.get('/', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 100);
  const tag = String(req.query.tag || '').slice(0, 50);
  const sort = String(req.query.sort || 'updated');
  const browsing = !!(q || tag);
  const [series, tags, popular, fresh, pinned] = await Promise.all([
    db.listSeries({ q, tag, sort }),
    db.allTags(),
    browsing ? [] : db.listSeries({ sort: 'popular', limit: 40 }),
    browsing ? [] : db.listSeries({ sort: 'new', limit: 40 }),
    browsing ? [] : db.listSeries({ sort: 'featured', limit: 5 }),
  ]);
  const withChapters = popular.filter((s) => s.chapter_count > 0);
  // Pinned series lead the carousel; the most-read fill the rest.
  const hero = pinned.filter((s) => s.featured && s.chapter_count > 0);
  for (const s of withChapters) if (hero.length < 5 && !hero.some((h) => h.id === s.id)) hero.push(s);
  res.send(views.home({
    series, tags, q, tag, sort, admin: !!req.admin,
    featured: hero,
    trending: withChapters.slice(0, 10),
    fresh: fresh.filter((s) => s.chapter_count > 0).slice(0, 10),
  }));
});

// Picks a random series with at least one chapter.
app.get('/random', async (req, res) => {
  const r = await db.one('SELECT slug FROM series s WHERE EXISTS (SELECT 1 FROM chapters c WHERE c.series_id = s.id) ORDER BY random() LIMIT 1');
  res.redirect(r ? `/series/${r.slug}` : '/');
});

app.get('/library', (req, res) => res.send(views.libraryPage({ admin: !!req.admin })));
app.get('/policy', (req, res) => res.send(views.policy({ admin: !!req.admin, contact: CONTACT_EMAIL })));

// Card HTML for the library page (favourites are kept in the browser).
app.get('/partials/cards', async (req, res) => {
  const slugs = String(req.query.slugs || '').split(',').filter(Boolean).slice(0, 200);
  const bySlug = new Map((slugs.length ? await db.listSeries() : []).map((s) => [s.slug, s]));
  res.type('html').send(slugs.map((sl) => bySlug.get(sl)).filter(Boolean).map((s) => views.seriesCard(s)).join(''));
});

// Live search suggestions for the header search box.
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q.length < 2) return res.json([]);
  const rows = await db.listSeries({ q, sort: 'popular', limit: 6 });
  res.json(rows.map((s) => ({ slug: s.slug, title: s.title, cover: s.cover, author: s.author, tags: s.tags.slice(0, 3), latest: s.latest_chapter })));
});

app.get('/series/:slug', async (req, res, next) => {
  const s = await db.getSeries(req.params.slug);
  if (!s) return next();
  db.q('UPDATE series SET views = views + 1 WHERE id = $1', [s.id]).catch(() => {});
  s.views += 1;
  const related = s.tags.length ? (await db.all(`SELECT s.id FROM series s JOIN series_tags st ON st.series_id = s.id
      JOIN tags t ON t.id = st.tag_id WHERE t.name = ANY($1::text[]) AND s.id <> $2
      GROUP BY s.id ORDER BY count(*) DESC, max(s.views) DESC LIMIT 8`, [s.tags, s.id])).map((r) => r.id) : [];
  const relatedRows = related.length ? (await db.listSeries({ sort: 'popular' })).filter((x) => related.includes(x.id))
    .sort((a, b) => related.indexOf(a.id) - related.indexOf(b.id)) : [];
  res.send(views.seriesPage({ s, related: relatedRows, admin: !!req.admin }));
});

app.get('/series/:slug/:num', async (req, res, next) => {
  const num = Number(req.params.num);
  if (!Number.isFinite(num)) return next();
  const s = await db.getSeries(req.params.slug);
  if (!s) return next();
  const c = await db.getChapter(s.id, num);
  if (!c) return next();
  res.send(views.reader({ s, c }));
});

app.post('/report', async (req, res) => {
  const b = req.body || {};
  const reasons = ['minor', 'non-consent', 'copyright', 'broken', 'other'];
  const reason = reasons.includes(b.reason) ? b.reason : 'other';
  const sid = Number(b.series_id) || null;
  const cid = Number(b.chapter_id) || null;
  await db.q(`INSERT INTO reports (series_id, chapter_id, reason, details)
    VALUES ((SELECT id FROM series WHERE id = $1), (SELECT id FROM chapters WHERE id = $2), $3, $4)`,
  [sid, cid, reason, String(b.details || '').slice(0, 2000)]);
  if (req.get('accept')?.includes('application/json')) return res.json({ ok: true });
  res.send(views.message({ title: 'Report received', text: 'Thanks. A moderator will review it.', link: safeBack(b.back), admin: !!req.admin }));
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
  const a = crypto.createHash('sha256').update(String(req.body?.password || '')).digest();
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
  if (!ok) {
    cleanupTmp(req);
    if (String(req.get('accept') || '').includes('application/json')) return res.status(403).json({ error: 'Your session expired. Reload the page and try again.' });
    return res.status(403).send(views.message({ title: 'Session expired', text: 'Reload the page and try again.', link: '/admin', admin: true }));
  }
  next();
}

app.use('/admin', requireAdmin);

const wantsJson = (req) => String(req.get('accept') || '').includes('application/json');
const MAX_FILE_MB = Math.round(storage.MAX_FILE_BYTES / 1048576);
const okCode = (v) => String(v || '').replace(/[^a-z-]/g, '').slice(0, 30);

// Shared bits every admin page needs (CSRF token and the open-reports badge).
async function adminCtx(req) {
  const r = await db.one(`SELECT (SELECT count(*)::int FROM reports WHERE NOT resolved) AS n,
    (SELECT count(*)::int FROM tg_inbox WHERE status = 'new') AS inbox`);
  return { csrf: req.admin.csrf, openReports: r.n, inbox: r.inbox };
}

app.post('/admin/logout', checkCsrf, (req, res) => {
  setCookie(res, ADMIN_COOKIE, '', { maxAge: 0, sameSite: 'Strict' });
  res.redirect('/');
});

app.get('/admin', async (req, res) => {
  const [ctx, stats] = await Promise.all([adminCtx(req), db.adminStats()]);
  res.send(adminViews.dashboard({ ctx, stats, storage: storageStatus, storageDriver: storage.DRIVER, notice: okCode(req.query.ok) }));
});

app.post('/admin/storage/check', checkCsrf, async (req, res) => {
  try { storageStatus = await storage.check(); } catch (e) { storageStatus = `NOT WORKING: ${e.message}`; }
  res.redirect('/admin?ok=storage');
});

app.get('/admin/series', async (req, res) => {
  const [ctx, series] = await Promise.all([adminCtx(req), db.listSeries({ sort: 'updated' })]);
  res.send(adminViews.seriesList({ ctx, series, notice: okCode(req.query.ok) }));
});

app.get('/admin/series/new', async (req, res) => res.send(adminViews.newSeries({ ctx: await adminCtx(req) })));
app.post('/admin/series/new', upload.single('cover'), checkCsrf, async (req, res) => {
  const b = req.body;
  const values = { title: b.title, author: b.author, description: b.description, tags: String(b.tags || '').split(','), status: b.status };
  const fail = async (error) => { cleanupTmp(req); res.status(400).send(adminViews.newSeries({ ctx: await adminCtx(req), error, values })); };
  if (!String(b.title || '').trim()) return fail('Title is required.');
  if (b.attest !== '1') return fail('You must confirm that all characters are adults and that you have the rights to publish this work.');
  let cover = null;
  try { if (req.file) cover = await storage.put(checkImages([req.file])[0]); } catch (e) { return fail(e.message); }
  const slug = await slugify(b.title);
  await db.tx(async (c) => {
    const { rows } = await c.query(`INSERT INTO series (slug, title, author, description, status, cover) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [slug, b.title.trim(), String(b.author || '').trim(), String(b.description || '').trim(),
        adminViews.STATUSES.includes(b.status) ? b.status : 'ongoing', cover]);
    await db.setTags(c, rows[0].id, values.tags);
  });
  res.redirect(`/admin/series/${slug}?ok=created`);
});

async function renderEdit(req, res, s, { status = 200, error = '', notice = '' } = {}) {
  res.status(status).send(adminViews.editSeries({ ctx: await adminCtx(req), s, error, notice, maxFileMb: MAX_FILE_MB }));
}

app.get('/admin/series/:slug', async (req, res, next) => {
  const s = await db.getSeries(req.params.slug);
  if (!s) return next();
  await renderEdit(req, res, s, { notice: okCode(req.query.ok), error: String(req.query.error || '').slice(0, 300) });
});

app.post('/admin/series/:slug', upload.single('cover'), checkCsrf, async (req, res, next) => {
  const s = await db.getSeries(req.params.slug);
  if (!s) { cleanupTmp(req); return next(); }
  const b = req.body;
  if (!String(b.title || '').trim()) { cleanupTmp(req); return renderEdit(req, res, s, { status: 400, error: 'Title is required.' }); }
  let cover = s.cover;
  if (req.file) {
    try { cover = await storage.put(checkImages([req.file])[0]); } catch (e) {
      cleanupTmp(req);
      return renderEdit(req, res, s, { status: 400, error: e.message });
    }
  }
  await db.tx(async (c) => {
    await c.query(`UPDATE series SET title = $1, author = $2, description = $3, status = $4, cover = $5, updated_at = now() WHERE id = $6`,
      [b.title.trim(), String(b.author || '').trim(), String(b.description || '').trim(),
        adminViews.STATUSES.includes(b.status) ? b.status : s.status, cover, s.id]);
    await db.setTags(c, s.id, String(b.tags || '').split(','));
  });
  if (cover !== s.cover) await storage.remove([s.cover]);
  res.redirect(`/admin/series/${s.slug}?ok=saved`);
});

app.post('/admin/series/:slug/feature', checkCsrf, async (req, res, next) => {
  const r = await db.one('UPDATE series SET featured = NOT featured WHERE slug = $1 RETURNING slug, featured', [req.params.slug]);
  if (!r) return next();
  const ok = r.featured ? 'featured' : 'unfeatured';
  res.redirect(req.body.back === 'list' ? `/admin/series?ok=${ok}` : `/admin/series/${r.slug}?ok=${ok}`);
});

app.post('/admin/series/:slug/chapters', upload.array('pages', 1000), checkCsrf, async (req, res, next) => {
  const s = await db.getSeries(req.params.slug);
  if (!s) { cleanupTmp(req); return next(); }
  const fail = (error) => {
    cleanupTmp(req);
    if (wantsJson(req)) return res.status(400).json({ error });
    return renderEdit(req, res, s, { status: 400, error });
  };
  const number = Number(req.body.number);
  if (!Number.isFinite(number) || number < 0) return fail('Enter a valid chapter number.');
  if (s.chapters.some((c) => c.number === number)) return fail(`Chapter ${number} already exists. Delete it first to replace it.`);
  const files = (req.files || []).slice().sort((a, b) => a.originalname.localeCompare(b.originalname, undefined, { numeric: true, sensitivity: 'base' }));
  if (!files.length) return fail('Choose at least one page image.');
  let ids;
  try {
    ids = await storage.putMany(checkImages(files));
  } catch (e) {
    return fail(`Upload failed: ${e.message}`);
  }
  try {
    await db.tx(async (c) => {
      const { rows } = await c.query('INSERT INTO chapters (series_id, number, title) VALUES ($1, $2, $3) RETURNING id',
        [s.id, number, String(req.body.title || '').trim().slice(0, 200)]);
      await c.query('INSERT INTO pages (chapter_id, idx, file) SELECT $1, i - 1, f FROM unnest($2::text[]) WITH ORDINALITY AS t(f, i)', [rows[0].id, ids]);
      await c.query('UPDATE series SET updated_at = now() WHERE id = $1', [s.id]);
    });
  } catch (e) {
    await storage.remove(ids);
    throw e;
  }
  const redirect = `/admin/series/${s.slug}?ok=uploaded`;
  if (wantsJson(req)) return res.json({ ok: true, redirect, pages: ids.length });
  res.redirect(redirect);
});

app.post('/admin/chapters/:id', checkCsrf, async (req, res, next) => {
  const c = await db.one('SELECT c.id, c.series_id, s.slug FROM chapters c JOIN series s ON s.id = c.series_id WHERE c.id = $1', [Number(req.params.id) || 0]);
  if (!c) return next();
  const number = Number(req.body.number);
  const back = (q) => res.redirect(`/admin/series/${c.slug}?${q}`);
  if (!Number.isFinite(number) || number < 0) return back(`error=${encodeURIComponent('Enter a valid chapter number.')}`);
  const clash = await db.one('SELECT 1 FROM chapters WHERE series_id = $1 AND number = $2 AND id <> $3', [c.series_id, number, c.id]);
  if (clash) return back(`error=${encodeURIComponent(`Chapter ${number} already exists.`)}`);
  await db.q('UPDATE chapters SET number = $1, title = $2 WHERE id = $3', [number, String(req.body.title || '').trim().slice(0, 200), c.id]);
  back('ok=chapter-saved');
});

app.post('/admin/chapters/:id/delete', checkCsrf, async (req, res, next) => {
  const c = await db.one('SELECT c.id, s.slug FROM chapters c JOIN series s ON s.id = c.series_id WHERE c.id = $1', [Number(req.params.id) || 0]);
  if (!c) return next();
  const files = (await db.all('DELETE FROM pages WHERE chapter_id = $1 RETURNING file', [c.id])).map((r) => r.file);
  await db.q('DELETE FROM chapters WHERE id = $1', [c.id]);
  await storage.remove(files);
  res.redirect(`/admin/series/${c.slug}?ok=chapter-deleted`);
});

app.post('/admin/series/:slug/delete', checkCsrf, async (req, res, next) => {
  const s = await db.one('SELECT id, slug, title, cover FROM series WHERE slug = $1', [req.params.slug]);
  if (!s) return next();
  if (String(req.body.confirm || '').trim() !== s.title.trim()) {
    return res.redirect(`/admin/series/${s.slug}?error=${encodeURIComponent('Type the series title exactly to delete it.')}`);
  }
  const files = (await db.all(`DELETE FROM pages WHERE chapter_id IN (SELECT id FROM chapters WHERE series_id = $1) RETURNING file`, [s.id])).map((r) => r.file);
  await db.q('DELETE FROM series WHERE id = $1', [s.id]);
  await storage.remove([...files, s.cover]);
  res.redirect('/admin/series?ok=deleted');
});

app.get('/admin/reports', async (req, res) => {
  const show = ['open', 'resolved', 'all'].includes(req.query.show) ? req.query.show : 'open';
  const where = { open: 'WHERE NOT r.resolved', resolved: 'WHERE r.resolved', all: '' }[show];
  const [ctx, rows, counts] = await Promise.all([
    adminCtx(req),
    db.all(`SELECT r.*, s.slug, s.title, c.number AS chapter_number FROM reports r
      LEFT JOIN series s ON s.id = r.series_id LEFT JOIN chapters c ON c.id = r.chapter_id
      ${where} ORDER BY r.resolved ASC, (r.reason = 'minor') DESC, r.created_at DESC LIMIT 500`),
    db.one(`SELECT count(*) FILTER (WHERE NOT resolved)::int AS open, count(*) FILTER (WHERE resolved)::int AS resolved, count(*)::int AS all FROM reports`),
  ]);
  res.send(adminViews.reports({ ctx, rows, show, counts, notice: okCode(req.query.ok) }));
});
for (const [action, value] of [['resolve', true], ['reopen', false]]) {
  app.post(`/admin/reports/:id/${action}`, checkCsrf, async (req, res) => {
    await db.q('UPDATE reports SET resolved = $1 WHERE id = $2', [value, Number(req.params.id) || 0]);
    const show = ['open', 'resolved', 'all'].includes(req.body.show) ? req.body.show : 'open';
    res.redirect(`/admin/reports?show=${show}&ok=${value ? 'resolved' : 'reopened'}`);
  });
}

// ---------- Telegram import ----------
const listParam = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const backToInbox = (res, q) => res.redirect(`/admin/telegram?${q}`);

app.get('/admin/telegram', async (req, res) => {
  const [ctx, info, sources, data, counts] = await Promise.all([
    adminCtx(req),
    inbox.info(),
    db.all('SELECT * FROM tg_sources ORDER BY (status = \'blocked\'), last_seen DESC LIMIT 200'),
    inbox.batches('new'),
    db.one(`SELECT count(*) FILTER (WHERE status = 'ignored')::int AS ignored, count(*) FILTER (WHERE status = 'used')::int AS used FROM tg_inbox`),
  ]);
  res.send(adminViews.telegram({ ctx, info, sources, ...data, counts, storageDriver: storage.DRIVER,
    notice: okCode(req.query.ok), error: String(req.query.error || '').slice(0, 300) }));
});

app.post('/admin/telegram/reconnect', checkCsrf, async (req, res) => {
  await inbox.connect();
  backToInbox(res, 'ok=reconnected');
});

app.post('/admin/telegram/sources/:chatId', checkCsrf, async (req, res) => {
  const status = ['allowed', 'blocked', 'pending'].includes(req.body.status) ? req.body.status : 'pending';
  await db.q('UPDATE tg_sources SET status = $1 WHERE chat_id = $2', [status, Number(req.params.chatId) || 0]);
  backToInbox(res, 'ok=source');
});

app.post('/admin/telegram/import', checkCsrf, async (req, res) => {
  try {
    const r = await inbox.importChapter({
      seriesId: Number(req.body.series), number: Number(req.body.number), title: req.body.title, itemIds: listParam(req.body.items),
    });
    backToInbox(res, `ok=imported&slug=${encodeURIComponent(r.slug)}`);
  } catch (e) {
    if (!(e instanceof Error) || e.code) throw e;
    backToInbox(res, `error=${encodeURIComponent(e.message)}`);
  }
});

app.post('/admin/telegram/dismiss', checkCsrf, async (req, res) => {
  const ids = listParam(req.body.items).map(Number).filter(Number.isInteger);
  await db.q(`UPDATE tg_inbox SET status = 'ignored' WHERE status = 'new' AND id = ANY($1::int[])`, [ids]);
  backToInbox(res, 'ok=dismissed');
});

app.post('/admin/telegram/restore', checkCsrf, async (req, res) => {
  await db.q(`UPDATE tg_inbox SET status = 'new' WHERE status = 'ignored'`);
  backToInbox(res, 'ok=restored');
});

// Small previews of pending images, fetched from Telegram (admins only).
app.get('/admin/telegram/thumb/:id', async (req, res, next) => {
  const it = await db.one('SELECT file_id, thumb_file_id, mime, size FROM tg_inbox WHERE id = $1', [Number(req.params.id) || 0]);
  if (!it) return next();
  const fileId = it.thumb_file_id || (it.size && it.size <= 3 * 1024 * 1024 ? it.file_id : null);
  if (!fileId) return res.status(404).end();
  try {
    const buf = await storage.telegramFile(fileId);
    res.set({ 'Content-Type': it.thumb_file_id ? 'image/jpeg' : it.mime, 'Cache-Control': 'private, max-age=86400',
      'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.end(buf);
  } catch (e) {
    res.status(502).end();
  }
});

// ---------- errors ----------
app.use((req, res) => res.status(404).send(views.message({ title: 'Not found', text: 'That page doesn’t exist.', admin: !!req.admin })));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  cleanupTmp(req);
  const isUpload = err instanceof multer.MulterError;
  if (!isUpload) console.error(err);
  if (res.headersSent) return res.destroy();
  if (req.path.startsWith('/media/')) return res.status(502).end();
  const text = isUpload
    ? (err.code === 'LIMIT_FILE_SIZE' ? `Each image must be under ${Math.round(storage.MAX_FILE_BYTES / 1048576)} MB.` : `Upload error: ${err.message}`)
    : 'Something went wrong. Please try again.';
  if (String(req.get('accept') || '').includes('application/json')) return res.status(isUpload ? 400 : 500).json({ error: text });
  res.status(isUpload ? 400 : 500).send(views.message({ title: 'Error', text, admin: !!req.admin }));
});

// ---------- start ----------
let storageStatus = '';
async function start() {
  await db.migrate();
  SECRET = await db.sessionSecret();
  try {
    storageStatus = await storage.check();
  } catch (e) {
    storageStatus = `NOT WORKING: ${e.message}`;
    console.error(`Storage check failed: ${e.message}`);
  }
  if (storage.DRIVER === 'local' && IS_PROD) console.warn('WARNING: images are stored on local disk. On Render free they are lost on every restart. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID.');
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`${views.SITE} listening on port ${PORT}`);
    console.log(`Storage: ${storageStatus}`);
    if (!ADMIN_PASSWORD) console.log('Admin panel disabled: set ADMIN_PASSWORD to enable it.');
  });
  // Large chapter uploads to Telegram can take a while.
  server.requestTimeout = 15 * 60 * 1000;
  server.headersTimeout = 65 * 1000;
  server.keepAliveTimeout = 61 * 1000;
  inbox.connect();
  const stop = () => {
    console.log('Shutting down…');
    inbox.stop();
    server.close(() => db.pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (require.main === module) {
  start().catch((e) => { console.error('Failed to start:', e); process.exit(1); });
}

module.exports = { app, start };
