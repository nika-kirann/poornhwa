// Fills the database with demo series made of abstract placeholder art (SVG), uploaded through the
// configured storage (your Telegram channel in production), so the site can be tried before real
// content is added.
// Usage: npm run seed            (add -- --reset to remove the demo series first)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const db = require('../src/db');
const storage = require('../src/storage');

const DEMOS = [
  { title: 'Demo: Midnight Contract', author: 'Placeholder Studio', status: 'ongoing', hue: 340, views: 18400,
    tags: ['romance', 'drama', 'office'], chapters: 6,
    description: 'A demo series. She signed the contract without reading the fine print — and her new boss intends to hold her to every clause. Replace it with your own work from the admin panel.' },
  { title: 'Demo: Neon Lovers', author: 'Placeholder Studio', status: 'completed', hue: 285, views: 12900,
    tags: ['romance', 'sci-fi'], chapters: 4,
    description: 'Another demo series with placeholder panels. In a city that never sleeps, two strangers keep finding each other after hours.' },
  { title: 'Demo: Summer Villa', author: 'Placeholder Studio', status: 'hiatus', hue: 18, views: 6400,
    tags: ['slice of life', 'romance'], chapters: 3,
    description: 'Demo content used to show the library, tags and reader. One long, hot summer at the seaside and a secret nobody was supposed to learn.' },
  { title: 'Demo: Velvet Rooms', author: 'Placeholder Studio', status: 'ongoing', hue: 355, views: 21700,
    tags: ['drama', 'mystery', 'romance'], chapters: 5,
    description: 'Demo series. Behind a door with no sign is a club where everyone wears a mask, and nobody uses their real name.' },
  { title: 'Demo: The Roommate Rule', author: 'Placeholder Studio', status: 'ongoing', hue: 320, views: 9800,
    tags: ['comedy', 'romance', 'slice of life'], chapters: 4,
    description: 'Demo series. Rule one: never fall for your roommate. Rule two is already broken.' },
  { title: 'Demo: Crimson Oath', author: 'Placeholder Studio', status: 'completed', hue: 5, views: 15300,
    tags: ['fantasy', 'drama'], chapters: 5,
    description: 'Demo series. A knight sworn to protect the vampire queen discovers his oath runs deeper than duty.' },
];

// Abstract placeholder art: deep gradients, soft glows and bokeh. No figures.
function rand(seed) { let x = seed; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); }
const svg = (w, h, hue, label, sub, seed = 1) => {
  const r = rand(seed * 7919 + hue);
  const bokeh = Array.from({ length: 14 }, () => {
    const cr = 8 + r() * (w / 7);
    return `<circle cx="${(r() * w).toFixed(0)}" cy="${(r() * h).toFixed(0)}" r="${cr.toFixed(0)}" fill="hsl(${(hue + r() * 40 - 20).toFixed(0)},90%,${(55 + r() * 20).toFixed(0)}%)" opacity="${(0.08 + r() * 0.22).toFixed(2)}"/>`;
  }).join('');
  const fs = Math.round(w / (label.length > 16 ? 11 : 9));
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2=".4" y2="1">
      <stop offset="0" stop-color="hsl(${hue},70%,16%)"/><stop offset=".6" stop-color="hsl(${(hue + 330) % 360},65%,9%)"/><stop offset="1" stop-color="hsl(${(hue + 300) % 360},60%,5%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="${(0.3 + r() * 0.4).toFixed(2)}" cy="${(0.25 + r() * 0.3).toFixed(2)}" r=".6">
      <stop offset="0" stop-color="hsl(${hue},95%,62%)" stop-opacity=".75"/><stop offset="1" stop-color="hsl(${hue},95%,50%)" stop-opacity="0"/>
    </radialGradient>
    <filter id="b"><feGaussianBlur stdDeviation="${(w / 60).toFixed(1)}"/></filter>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <rect width="100%" height="100%" fill="url(#glow)"/>
  <g filter="url(#b)">${bokeh}</g>
  <path d="M0 ${h * 0.72} C ${w * 0.3} ${h * 0.6}, ${w * 0.7} ${h * 0.88}, ${w} ${h * 0.7} L ${w} ${h} L 0 ${h} Z" fill="hsl(${(hue + 320) % 360},60%,4%)" opacity=".75"/>
  <text x="50%" y="${h * 0.8}" fill="#fff" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="${fs}" text-anchor="middle">${label}</text>
  <text x="50%" y="${h * 0.8 + fs * 0.9}" fill="hsl(${hue},80%,80%)" font-family="sans-serif" font-size="${Math.round(w / 34)}" letter-spacing="${Math.round(w / 120)}" text-anchor="middle">${sub.toUpperCase()}</text>
</svg>`;
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poornhwa-seed-'));
let n = 0;
const tmpSvg = (content) => {
  const p = path.join(tmpDir, `${n++}.svg`);
  fs.writeFileSync(p, content);
  return { path: p, mime: 'image/svg+xml' };
};

async function main() {
  await db.migrate();
  console.log(`Storage: ${await storage.check()}`);
  if (process.argv.includes('--reset')) {
    for (const d of DEMOS) {
      const s = await db.one('SELECT id, cover FROM series WHERE title = $1', [d.title]);
      if (!s) continue;
      const files = (await db.all('DELETE FROM pages WHERE chapter_id IN (SELECT id FROM chapters WHERE series_id = $1) RETURNING file', [s.id])).map((r) => r.file);
      await db.q('DELETE FROM series WHERE id = $1', [s.id]);
      await storage.remove([...files, s.cover]);
      console.log(`removed: ${d.title}`);
    }
  }
  for (const d of DEMOS) {
    if (await db.one('SELECT 1 FROM series WHERE title = $1', [d.title])) { console.log(`skip: ${d.title}`); continue; }
    const slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    // One upload call per series: the cover followed by every page of every chapter.
    const files = [tmpSvg(svg(600, 800, d.hue, d.title.replace('Demo: ', ''), 'a demo series', 1))];
    for (let c = 1; c <= d.chapters; c++) {
      for (let p = 0; p < 8; p++) {
        const h = [1200, 1600, 1000, 1400][p % 4];
        files.push(tmpSvg(svg(800, h, (d.hue + p * 8) % 360, `Chapter ${c}`, `panel ${p + 1} of 8`, c * 10 + p)));
      }
    }
    const ids = await storage.putMany(files, (done, total) => process.stdout.write(`\r  uploading ${d.title}: ${done}/${total}`));
    process.stdout.write('\n');
    await db.tx(async (cl) => {
      const { rows } = await cl.query('INSERT INTO series (slug, title, author, description, status, cover, views) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [slug, d.title, d.author, d.description, d.status, ids[0], d.views]);
      const sid = rows[0].id;
      await db.setTags(cl, sid, d.tags);
      for (let c = 1; c <= d.chapters; c++) {
        const ch = await cl.query('INSERT INTO chapters (series_id, number, title) VALUES ($1, $2, $3) RETURNING id', [sid, c, `Part ${c}`]);
        const pageIds = ids.slice(1 + (c - 1) * 8, 1 + c * 8);
        await cl.query('INSERT INTO pages (chapter_id, idx, file) SELECT $1, i - 1, f FROM unnest($2::text[]) WITH ORDINALITY AS t(f, i)', [ch.rows[0].id, pageIds]);
      }
    });
    console.log(`added: ${d.title}`);
  }
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => { fs.rmSync(tmpDir, { recursive: true, force: true }); db.pool.end(); });
