// Fills the database with demo series made of plain placeholder panels (SVG),
// so the reader can be tried out before any real content is uploaded.
// Usage: npm run seed   (add --reset to wipe existing demo data first)
const fs = require('node:fs');
const path = require('node:path');
const { db, tx, setTags } = require('../src/db');

const UPLOADS = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

const DEMOS = [
  { title: 'Demo: Midnight Contract', author: 'Placeholder Studio', status: 'ongoing', hue: 330,
    tags: ['romance', 'drama', 'office'], chapters: 4,
    description: 'A demo series. Replace it with your own work from the admin panel.' },
  { title: 'Demo: Neon Lovers', author: 'Placeholder Studio', status: 'completed', hue: 270,
    tags: ['romance', 'sci-fi'], chapters: 3,
    description: 'Another demo series with placeholder panels.' },
  { title: 'Demo: Summer Villa', author: 'Placeholder Studio', status: 'hiatus', hue: 20,
    tags: ['slice of life', 'romance'], chapters: 2,
    description: 'Demo content used to show the library, tags and reader.' },
];

const svg = (w, h, hue, label, sub) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="hsl(${hue},45%,22%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},50%,12%)"/>
  </linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <rect x="24" y="24" width="${w - 48}" height="${h - 48}" fill="none" stroke="hsl(${hue},40%,45%)" stroke-width="4" rx="8"/>
  <text x="50%" y="48%" fill="#fff" font-family="sans-serif" font-size="${Math.round(w / 12)}" font-weight="700" text-anchor="middle">${label}</text>
  <text x="50%" y="56%" fill="hsl(${hue},40%,75%)" font-family="sans-serif" font-size="${Math.round(w / 24)}" text-anchor="middle">${sub}</text>
</svg>`;

const write = (rel, content) => {
  fs.mkdirSync(path.dirname(path.join(UPLOADS, rel)), { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, rel), content);
  return rel;
};

if (process.argv.includes('--reset')) {
  for (const d of DEMOS) {
    const s = db.prepare('SELECT id FROM series WHERE title = ?').get(d.title);
    if (!s) continue;
    db.prepare('DELETE FROM series WHERE id = ?').run(s.id);
    fs.rmSync(path.join(UPLOADS, 'pages', String(s.id)), { recursive: true, force: true });
  }
}

for (const d of DEMOS) {
  if (db.prepare('SELECT 1 FROM series WHERE title = ?').get(d.title)) { console.log(`skip: ${d.title}`); continue; }
  const slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  tx(() => {
    const cover = write(`covers/${slug}.svg`, svg(600, 800, d.hue, d.title.replace('Demo: ', ''), 'cover'));
    const sid = Number(db.prepare('INSERT INTO series (slug, title, author, description, status, cover) VALUES (?, ?, ?, ?, ?, ?)')
      .run(slug, d.title, d.author, d.description, d.status, cover).lastInsertRowid);
    setTags(sid, d.tags);
    for (let n = 1; n <= d.chapters; n++) {
      const cid = Number(db.prepare('INSERT INTO chapters (series_id, number, title) VALUES (?, ?, ?)').run(sid, n, `Part ${n}`).lastInsertRowid);
      for (let p = 0; p < 8; p++) {
        const h = [1200, 1600, 1000, 1400][p % 4];
        const file = write(`pages/${sid}/c${n}-p${p + 1}.svg`, svg(800, h, (d.hue + p * 12) % 360, `Chapter ${n}`, `panel ${p + 1} of 8`));
        db.prepare('INSERT INTO pages (chapter_id, idx, file) VALUES (?, ?, ?)').run(cid, p, file);
      }
    }
  });
  console.log(`added: ${d.title}`);
}
