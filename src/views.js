const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { mascotSvg } = require('./mascot');

const SITE = process.env.SITE_NAME || 'Poornhwa';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

// Static file URLs carry a fingerprint of the file's contents, so browsers that cached an older
// version (static files are cached for days) fetch the new one as soon as it changes.
const assetVersions = new Map();
function asset(rel) {
  if (!assetVersions.has(rel)) {
    let v = '';
    try { v = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'public', rel))).digest('hex').slice(0, 10); } catch { /* missing file: no version */ }
    assetVersions.set(rel, v);
  }
  const v = assetVersions.get(rel);
  return `/static/${rel}${v ? `?v=${v}` : ''}`;
}
const fmtNum = (n) => (n == null ? '' : String(n));
const isNew = (iso) => Date.now() - Date.parse(iso) < 7 * 864e5;
const media = (rel) => `/media/${esc(rel)}`;

// Inline SVG icons (stroke style, inherit currentColor).
const ICONS = {
  heart: '<path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.7 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.2 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M19 19v2H6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-7 0-4-3-6.5-4-10-2 1.5-3 3.5-3 6-1.5-1-2.5-2.5-2.5-4.5C6.5 9 5 11.5 5 15c0 4.3 3 7 7 7z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  scroll: '<path d="M12 3v18M7 16l5 5 5-5M7 8l5-5 5 5"/>',
  pages: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v18"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H17a4 4 0 0 0 4-4c0-4.4-4-8.2-9-8.2z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15.5" cy="7.5" r="1.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  send: '<path d="M21 3 3 10.5l7 2.5 2.5 7z"/><path d="m10 13 4.5-4.5"/>',
};
const icon = (name, cls = '') => `<svg class="ic ic-${name} ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

function layout({ title, body, bodyClass = '', admin = false, chrome = true, script = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="rating" content="adult">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0b0609">
<title>${esc(title ? `${title} · ${SITE}` : SITE)}</title>
<link rel="preload" href="/static/fonts/playfair-display-latin-wght-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset('css/style.css')}">
<script src="${asset('js/pre.js')}"></script>
</head>
<body class="${esc(bodyClass)}">
<div class="ambient" aria-hidden="true"><i></i><i></i><i></i></div>
${chrome ? `<header class="topbar">
  <a class="brand" href="/"><span class="brand-mark">${icon('heart')}</span><span class="brand-name">${esc(SITE)}</span></a>
  <div class="search" role="search">
    <form action="/" method="get">
      ${icon('search')}
      <input type="search" name="q" placeholder="Find your next obsession…" aria-label="Search" autocomplete="off" spellcheck="false">
      <kbd>/</kbd>
    </form>
    <div class="suggest" hidden></div>
  </div>
  <nav>
    <a href="/random" class="nav-btn" title="Surprise me">${icon('shuffle')}<span>Surprise me</span></a>
    <a href="/library" class="nav-btn" title="My library">${icon('book')}<span>Library</span><b class="fav-count" hidden></b></a>
    <div class="mood-wrap">
      <button type="button" class="nav-btn" data-mood-toggle aria-haspopup="true" aria-expanded="false" title="Change the mood">${icon('palette')}<span>Mood</span></button>
      <div class="mood-menu" role="menu" hidden>
        <p>Set the mood</p>
        <button type="button" role="menuitem" data-mood="crimson"><i class="sw crimson"></i>Crimson night</button>
        <button type="button" role="menuitem" data-mood="amethyst"><i class="sw amethyst"></i>Amethyst haze</button>
        <button type="button" role="menuitem" data-mood="noir"><i class="sw noir"></i>Noir &amp; gold</button>
      </div>
    </div>
    <button type="button" class="nav-btn" data-discreet title="Discreet mode: blur covers until hovered">${icon('eye', 'when-off')}${icon('eyeOff', 'when-on')}<span>Discreet</span></button>
    ${admin ? `<a href="/admin" class="nav-btn" title="Admin">${icon('user')}<span>Admin</span></a>` : ''}
  </nav>
</header>` : ''}
<main>${body}</main>
${chrome ? `<footer class="footer">
  <p class="footer-brand">${esc(SITE)}</p>
  <p>All characters depicted are 18 years of age or older. Strictly for adults.</p>
  <p><a href="/policy">Content policy &amp; takedowns</a> · Press <kbd>Esc</kbd> twice to leave in a hurry.</p>
</footer>` : ''}
${chrome ? mascotWidget() : ''}
<div class="toasts" aria-live="polite"></div>
<script src="${asset('js/app.js')}" defer></script>
${script ? `<script src="${esc(asset(`js/${script}`))}" defer></script>\n` : ''}</body>
</html>`;
}

function mascotWidget() {
  return `<aside class="mascot" data-mascot aria-label="Scarlet, your hostess" hidden>
  <div class="m-bubble" hidden aria-live="polite">
    <button type="button" class="m-close" data-m-hide-bubble aria-label="Close">${icon('close')}</button>
    <p class="m-who">Scarlet</p>
    <p class="m-text"></p>
    <div class="m-actions"></div>
  </div>
  <button type="button" class="m-figure" aria-label="Talk to Scarlet"><span class="m-halo"></span>${mascotSvg({ id: 'ms' })}</button>
</aside>
<button type="button" class="mascot-summon" data-mascot-summon aria-label="Call Scarlet back" hidden>${icon('heart')}<span>Scarlet</span></button>`;
}

function ageGate({ next }) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="rating" content="adult"><meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0b0609">
<title>After dark · ${esc(SITE)}</title>
<link rel="stylesheet" href="${asset('css/style.css')}">
</head>
<body class="gate">
  <div class="ambient" aria-hidden="true"><i></i><i></i><i></i></div>
  <div class="curtain left" aria-hidden="true"></div><div class="curtain right" aria-hidden="true"></div>
  <div class="gate-stage">
  <div class="gate-mascot mascot-auto" aria-hidden="true">
    <div class="gate-quote">“Come in, darling.<br>I’ve been waiting for you…”</div>
    ${mascotSvg({ id: 'gm' })}
  </div>
  <div class="gate-card">
    <div class="gate-seal"><span>18</span><small>+</small></div>
    <p class="eyebrow">Members of legal age only</p>
    <h1><em>Step inside</em><br>after dark.</h1>
    <p class="lede">Romance that doesn’t fade to black. ${esc(SITE)} hosts sexually explicit comics made for adults.</p>
    <p class="fine">By entering you confirm you are at least 18 (or the age of majority where you live, if higher),
      that viewing adult material is legal where you are, and that you won’t share it with minors.</p>
    <form method="post" action="/age-check">
      <input type="hidden" name="next" value="${esc(next)}">
      <button class="btn primary glow big" name="confirm" value="yes">I’m 18 or older — let me in</button>
    </form>
    <a class="leave" href="https://www.google.com" rel="noreferrer">No thanks, take me away</a>
  </div>
  </div>
</body></html>`;
}

function seriesCard(s, i = 0) {
  const latest = s.latest_chapter != null ? `Ch. ${esc(fmtNum(s.latest_chapter))}` : 'Coming soon';
  const fresh = s.updated_at && isNew(s.updated_at) && s.chapter_count > 0;
  return `<div class="card" data-slug="${esc(s.slug)}" data-tilt>
    <a class="card-link" href="/series/${esc(s.slug)}">
      <div class="cover">
        ${s.cover ? `<img loading="lazy" src="${media(s.cover)}" alt="">` : '<div class="nocover"></div>'}
        <div class="cover-shade"></div>
        <div class="badges">
          ${fresh ? '<span class="badge hot">NEW</span>' : ''}
          <span class="badge status ${esc(s.status)}">${esc(s.status)}</span>
        </div>
        <div class="peek">
          ${s.description ? `<p>${esc(s.description.slice(0, 140))}${s.description.length > 140 ? '…' : ''}</p>` : ''}
          <div class="peek-tags">${(s.tags || []).slice(0, 3).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
          <span class="peek-cta">${icon('play')} Read now</span>
        </div>
        <div class="shine"></div>
      </div>
      <div class="meta">
        <h3>${esc(s.title)}</h3>
        <p class="sub"><span>${latest}</span>${s.views ? `<span>${icon('flame')} ${compact(s.views)}</span>` : ''}</p>
      </div>
    </a>
    <button type="button" class="heart-btn" data-fav="${esc(s.slug)}" data-title="${esc(s.title)}" aria-label="Save ${esc(s.title)}">${icon('heart')}</button>
  </div>`;
}

const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));

function rail({ id, title, kicker, items, ranked = false, iconName }) {
  if (!items.length) return '';
  return `<section class="rail-wrap" ${id ? `id="${id}"` : ''}>
    <div class="rail-head">
      <h2>${iconName ? icon(iconName, 'h-ic') : ''}${esc(title)}${kicker ? ` <small>${esc(kicker)}</small>` : ''}</h2>
      <div class="rail-arrows"><button type="button" class="round" data-rail="-1" aria-label="Scroll left">${icon('left')}</button><button type="button" class="round" data-rail="1" aria-label="Scroll right">${icon('right')}</button></div>
    </div>
    <div class="rail ${ranked ? 'ranked' : ''}">
      ${items.map((s, i) => (ranked ? `<div class="rank-item"><span class="rank-num">${i + 1}</span>${seriesCard(s, i)}</div>` : seriesCard(s, i))).join('')}
    </div>
  </section>`;
}

function hero(featured) {
  if (!featured.length) return '';
  return `<section class="hero" data-hero>
    ${featured.map((s, i) => `<article class="slide ${i === 0 ? 'active' : ''}" data-i="${i}">
      ${s.cover ? `<img class="slide-bg" src="${media(s.cover)}" alt="" ${i ? 'loading="lazy"' : ''}>` : ''}
      <div class="slide-inner">
        <div class="slide-copy">
          <p class="eyebrow">${icon('flame')} ${i === 0 ? 'Tonight’s obsession' : `#${i + 1} most devoured`}</p>
          <h1>${esc(s.title)}</h1>
          ${s.author ? `<p class="byline">by ${esc(s.author)}</p>` : ''}
          <div class="chips">${s.tags.slice(0, 4).map((t) => `<a class="chip" href="/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>
          <p class="slide-desc">${esc(s.description.slice(0, 220))}${s.description.length > 220 ? '…' : ''}</p>
          <div class="actions">
            <a class="btn primary glow" href="/series/${esc(s.slug)}/1" data-continue="${esc(s.slug)}">${icon('play')} <span>Start reading</span></a>
            <a class="btn glass" href="/series/${esc(s.slug)}">Details</a>
            <button type="button" class="btn glass icon-only heart-btn" data-fav="${esc(s.slug)}" data-title="${esc(s.title)}" aria-label="Save">${icon('heart')}</button>
          </div>
        </div>
        <a class="slide-cover" href="/series/${esc(s.slug)}" data-tilt tabindex="-1">
          ${s.cover ? `<img src="${media(s.cover)}" alt="${esc(s.title)} cover" ${i ? 'loading="lazy"' : ''}>` : '<div class="nocover"></div>'}
          <div class="shine"></div>
        </a>
      </div>
    </article>`).join('')}
    ${featured.length > 1 ? `<div class="hero-nav">
      <button type="button" class="round" data-hero-step="-1" aria-label="Previous">${icon('left')}</button>
      <div class="dots">${featured.map((_, i) => `<button type="button" class="dot ${i === 0 ? 'active' : ''}" data-dot="${i}" aria-label="Slide ${i + 1}"><i></i></button>`).join('')}</div>
      <button type="button" class="round" data-hero-step="1" aria-label="Next">${icon('right')}</button>
    </div>` : ''}
  </section>`;
}

function home({ series, tags, q, tag, sort, admin, featured = [], trending = [], fresh = [] }) {
  const sortLink = (key, label) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (tag) p.set('tag', tag);
    p.set('sort', key);
    return `<a class="${sort === key ? 'active' : ''}" href="/?${p}#browse">${label}</a>`;
  };
  const tagLink = (t) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (tag !== t.name) p.set('tag', t.name);
    if (sort) p.set('sort', sort);
    return `<a class="chip ${tag === t.name ? 'active' : ''}" href="/?${p}#browse">${esc(t.name)} <small>${t.n}</small></a>`;
  };
  const body = `
  ${hero(featured)}
  <section class="rail-wrap" id="continue" hidden>
    <div class="rail-head"><h2>${icon('book', 'h-ic')}Pick up where you left off</h2></div>
    <div class="rail continue-list"></div>
  </section>
  ${rail({ title: 'Trending heat', kicker: 'what everyone’s reading', items: trending, ranked: true, iconName: 'flame' })}
  ${rail({ title: 'Fresh & new', items: fresh, iconName: 'sparkle' })}
  <section id="browse" class="browse">
    <div class="toolbar">
      <h2>${q ? `Results for <em>“${esc(q)}”</em>` : tag ? `Tagged <em>${esc(tag)}</em>` : 'Browse everything'}</h2>
      <div class="sorts">${sortLink('updated', 'Updated')}${sortLink('popular', 'Popular')}${sortLink('new', 'New')}${sortLink('title', 'A–Z')}</div>
    </div>
    ${tags.length ? `<div class="chips scroll-x">${tags.map(tagLink).join('')}</div>` : ''}
    ${series.length ? `<div class="grid">${series.map(seriesCard).join('')}</div>`
      : `<div class="empty-state">${icon('heart')}<p>Nothing here yet.${admin ? ' <a href="/admin/series/new">Add a series</a>.' : ' Try another search.'}</p></div>`}
  </section>`;
  return layout({ title: '', body, admin, bodyClass: 'home' });
}

function seriesPage({ s, related = [], admin }) {
  const first = s.chapters[s.chapters.length - 1];
  const totalPages = s.chapters.reduce((n, c) => n + c.page_count, 0);
  const body = `
  <article class="series" data-slug="${esc(s.slug)}" data-title="${esc(s.title)}" data-cover="${esc(s.cover || '')}">
    ${s.cover ? `<img class="series-bg" src="${media(s.cover)}" alt="">` : ''}
    <div class="series-head">
      <div class="cover big" data-tilt>${s.cover ? `<img src="${media(s.cover)}" alt="${esc(s.title)} cover">` : '<div class="nocover"></div>'}<div class="shine"></div></div>
      <div class="info">
        <p class="eyebrow"><span class="badge status ${esc(s.status)}">${esc(s.status)}</span></p>
        <h1>${esc(s.title)}</h1>
        ${s.author ? `<p class="byline">by ${esc(s.author)}</p>` : ''}
        <div class="stats">
          <div><b>${s.chapters.length}</b><span>chapters</span></div>
          <div><b>${compact(totalPages)}</b><span>pages</span></div>
          <div><b>${compact(s.views)}</b><span>views</span></div>
        </div>
        <div class="chips">${s.tags.map((t) => `<a class="chip" href="/?tag=${encodeURIComponent(t)}#browse">${esc(t)}</a>`).join('')}</div>
        ${s.description ? `<div class="desc clamp" data-clamp><p>${esc(s.description).replace(/\n/g, '<br>')}</p><button type="button" class="more" hidden>Read more</button></div>` : ''}
        <div class="actions">
          ${first ? `<a class="btn primary glow big" id="read-btn" href="/series/${esc(s.slug)}/${esc(fmtNum(first.number))}">${icon('play')} <span>Start reading</span></a>` : ''}
          <button class="btn glass big heart-btn with-label" type="button" data-fav="${esc(s.slug)}" data-title="${esc(s.title)}">${icon('heart')} <span class="fav-label">Save</span></button>
          <button class="btn ghost" type="button" data-report title="Report">${icon('flag')}</button>
          ${admin ? `<a class="btn ghost" href="/admin/series/${esc(s.slug)}">Edit</a>` : ''}
        </div>
      </div>
    </div>
    <section class="chapter-panel">
      <div class="toolbar">
        <h2>${icon('list', 'h-ic')}Chapters</h2>
        <div class="chapter-tools">
          <input type="search" class="ch-filter" placeholder="Jump to chapter…" aria-label="Filter chapters" inputmode="decimal">
          <button type="button" class="btn ghost small" data-ch-sort title="Reverse order">${icon('sort')} <span>Newest first</span></button>
        </div>
      </div>
      <ul class="chapters">
        ${s.chapters.map((c) => `<li><a href="/series/${esc(s.slug)}/${esc(fmtNum(c.number))}" data-ch="${esc(fmtNum(c.number))}">
          <span class="ch-num">${esc(fmtNum(c.number))}</span>
          <span class="ch-title">${c.title ? esc(c.title) : `Chapter ${esc(fmtNum(c.number))}`}${isNew(c.created_at) ? ' <span class="badge hot">NEW</span>' : ''}</span>
          <span class="ch-meta">${c.page_count} pages · <time>${esc(c.created_at.slice(0, 10))}</time></span>
          <span class="ch-read" aria-label="Read">✓</span></a></li>`).join('') || '<li class="empty">No chapters yet — check back soon.</li>'}
      </ul>
    </section>
  </article>
  ${rail({ title: 'If you liked this…', items: related, iconName: 'sparkle' })}
  ${reportDialog({ seriesId: s.id })}`;
  return layout({ title: s.title, body, admin, bodyClass: 'series-page' });
}

function reader({ s, c }) {
  const chUrl = (n) => `/series/${esc(s.slug)}/${esc(fmtNum(n))}`;
  const select = `<select class="ch-select" aria-label="Jump to chapter">
      ${s.chapters.map((x) => `<option value="${chUrl(x.number)}" ${x.number === c.number ? 'selected' : ''}>Chapter ${esc(fmtNum(x.number))}</option>`).join('')}
    </select>`;
  const body = `
  <div class="reader" data-slug="${esc(s.slug)}" data-title="${esc(s.title)}" data-cover="${esc(s.cover || '')}"
       data-ch="${esc(fmtNum(c.number))}" data-series-id="${s.id}" data-chapter-id="${c.id}"
       ${c.next ? `data-next-url="${chUrl(c.next.number)}"` : ''} ${c.prev ? `data-prev-url="${chUrl(c.prev.number)}"` : ''}>
    ${s.cover ? `<img class="reader-bg" src="${media(s.cover)}" alt="">` : ''}
    <div class="reader-bar">
      <a href="/series/${esc(s.slug)}" class="back round" aria-label="Back to series">${icon('left')}</a>
      <div class="titles">
        <a href="/series/${esc(s.slug)}" class="series-name">${esc(s.title)}</a>
        <span class="ch-label">Chapter ${esc(fmtNum(c.number))}${c.title ? ` · ${esc(c.title)}` : ''} <span class="page-ind"></span></span>
      </div>
      <div class="reader-opts">
        <button type="button" class="round" data-zoom="-1" title="Narrower (−)" aria-label="Zoom out">${icon('minus')}</button>
        <button type="button" class="round" data-zoom="1" title="Wider (+)" aria-label="Zoom in">${icon('plus')}</button>
        <button type="button" class="round" data-mode title="Scroll / page mode (M)" aria-label="Toggle mode">${icon('scroll', 'when-scroll')}${icon('pages', 'when-paged')}</button>
        <button type="button" class="round" data-fullscreen title="Fullscreen (F)" aria-label="Fullscreen">${icon('expand')}</button>
        <button type="button" class="round heart-btn" data-fav="${esc(s.slug)}" data-title="${esc(s.title)}" aria-label="Save">${icon('heart')}</button>
        <button type="button" class="round" data-report title="Report" aria-label="Report">${icon('flag')}</button>
      </div>
      <div class="progress"><div class="progress-fill"></div></div>
    </div>
    <div class="pages">
      ${c.pages.map((p, i) => `<img class="page" ${i < 3 ? '' : 'loading="lazy"'} src="${media(p.file)}" alt="Page ${i + 1}" data-i="${i}">`).join('') || '<p class="empty">This chapter has no pages.</p>'}
    </div>
    <div class="tapzones" aria-hidden="true"><i data-tap="-1"></i><i data-tap="0"></i><i data-tap="1"></i></div>
    <section class="chapter-end">
      <div class="end-mascot mascot-auto" aria-hidden="true">${mascotSvg({ id: 'em' })}</div>
      <p class="eyebrow">End of chapter ${esc(fmtNum(c.number))}</p>
      <h2>${c.next ? 'Don’t stop now…' : 'You’ve caught up.'}</h2>
      <button type="button" class="love-btn" data-love aria-label="Loved this chapter">${icon('heart')}<span>Loved it</span></button>
      ${c.next ? `<a class="btn primary glow big next-cta" href="${chUrl(c.next.number)}" data-next>
          <span class="countdown" hidden><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16"/></svg><b></b></span>
          <span>Chapter ${esc(fmtNum(c.next.number))}</span> ${icon('right')}</a>
        <button type="button" class="link-btn" data-cancel-auto hidden>Stay here</button>`
      : `<p class="muted">New chapters land here first. Save the series so you don’t miss them.</p>
         <a class="btn glass big" href="/series/${esc(s.slug)}">Back to series</a>`}
      <nav class="chnav">
        ${c.prev ? `<a class="btn ghost" href="${chUrl(c.prev.number)}" data-prev>${icon('left')} Previous</a>` : '<span></span>'}
        ${select}
        <a class="btn ghost" href="/random">${icon('shuffle')} Surprise me</a>
      </nav>
    </section>
    <div class="pager" hidden><button type="button" class="round" data-step="-1" aria-label="Previous page">${icon('left')}</button><span class="page-count"></span><button type="button" class="round" data-step="1" aria-label="Next page">${icon('right')}</button></div>
  </div>
  ${reportDialog({ seriesId: s.id, chapterId: c.id })}`;
  return layout({ title: `${s.title} — Ch. ${fmtNum(c.number)}`, body, bodyClass: 'reading', chrome: false });
}

function reportDialog({ seriesId, chapterId = '' }) {
  return `<dialog id="report-dialog">
    <form method="post" action="/report">
      <h3>${icon('flag', 'h-ic')}Report content</h3>
      <p class="muted">Reports go straight to the moderators.</p>
      <input type="hidden" name="series_id" value="${esc(seriesId)}">
      <input type="hidden" name="chapter_id" value="${esc(chapterId)}">
      <input type="hidden" name="back" value="">
      <label>Reason
        <select name="reason" required>
          <option value="minor">Depicts or appears to depict a minor</option>
          <option value="non-consent">Real non-consensual imagery / real person</option>
          <option value="copyright">Copyright infringement</option>
          <option value="broken">Broken or missing pages</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label>Details <textarea name="details" rows="4" maxlength="2000"></textarea></label>
      <div class="actions">
        <button class="btn primary">Send report</button>
        <button class="btn ghost" type="button" value="cancel" formmethod="dialog" formnovalidate>Cancel</button>
      </div>
    </form>
  </dialog>`;
}

function libraryPage({ admin }) {
  const body = `
  <section class="page-head">
    <p class="eyebrow">${icon('lock')} Private to this browser</p>
    <h1><em>Your</em> library</h1>
    <p class="muted">The series you’ve saved and the chapters you’ve read. Nothing leaves this device.</p>
  </section>
  <section class="rail-wrap">
    <div class="rail-head"><h2>${icon('heart', 'h-ic')}Saved</h2></div>
    <div class="grid" id="fav-grid"></div>
    <div class="empty-state" id="fav-empty" hidden>${icon('heart')}<p>Nothing saved yet. Tap the heart on anything that catches your eye.</p><a class="btn primary glow" href="/random">${icon('shuffle')} Surprise me</a></div>
  </section>
  <section class="rail-wrap">
    <div class="rail-head"><h2>${icon('book', 'h-ic')}History</h2><button class="btn ghost small" id="clear-history" type="button">Clear history</button></div>
    <div class="rail continue-list" id="history-list"></div>
  </section>`;
  return layout({ title: 'My library', body, admin, bodyClass: 'library' });
}

function policy({ admin, contact }) {
  const body = `<article class="prose">
  <p class="eyebrow">The fine print</p>
  <h1>Content policy</h1>
  <h2>Adults only</h2>
  <p>This site is for adults. You must be 18 or older, or the age of majority where you live if that is higher.</p>
  <h2>What isn’t allowed</h2>
  <ul>
    <li>Any sexual content depicting, or appearing to depict, minors, whatever the claimed age or art style. We remove it and report it to the relevant authorities.</li>
    <li>Sexual imagery of real people, or anything made or shared without consent.</li>
    <li>Works uploaded without permission from the rights holder.</li>
  </ul>
  <h2>Reporting &amp; takedowns</h2>
  <p>Every series and chapter has a <strong>Report</strong> button. Rights holders can send takedown
  notices${contact ? ` to <a href="mailto:${esc(contact)}">${esc(contact)}</a>` : ' to the site operator'}. Include the URL, proof of ownership, and your contact details.</p>
  </article>`;
  return layout({ title: 'Content policy', body, admin });
}

function message({ title, text, admin, link = '/' }) {
  return layout({ title, admin, body: `<article class="prose center"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a class="btn primary" href="${esc(link)}">Continue</a></p></article>` });
}

module.exports = { esc, fmtNum, compact, icon, layout, ageGate, home, seriesCard, seriesPage, reader, libraryPage, policy, message, SITE };
