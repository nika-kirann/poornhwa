const SITE = process.env.SITE_NAME || 'Poornhwa';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const fmtNum = (n) => (n == null ? '' : Number.isInteger(n) ? String(n) : String(n));

function layout({ title, body, bodyClass = '', head = '', admin = false }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="rating" content="adult">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title ? `${title} · ${SITE}` : SITE)}</title>
<link rel="stylesheet" href="/static/css/style.css">
${head}
</head>
<body class="${esc(bodyClass)}">
<header class="topbar">
  <a class="brand" href="/">${esc(SITE)}<span class="badge18">18+</span></a>
  <form class="search" action="/" method="get">
    <input type="search" name="q" placeholder="Search titles, authors…" aria-label="Search">
  </form>
  <nav>
    <a href="/library">My library</a>
    ${admin ? '<a href="/admin">Admin</a>' : ''}
  </nav>
</header>
<main>${body}</main>
<footer class="footer">
  <p>All characters depicted are 18 years of age or older. Content is for adults only.</p>
  <p><a href="/policy">Content policy &amp; takedowns</a></p>
</footer>
<script src="/static/js/app.js" defer></script>
</body>
</html>`;
}

function ageGate({ next }) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="rating" content="adult"><meta name="robots" content="noindex, nofollow">
<title>Adults only · ${esc(SITE)}</title>
<link rel="stylesheet" href="/static/css/style.css">
</head>
<body class="gate">
  <div class="gate-card">
    <div class="gate-icon">18+</div>
    <h1>Adults only</h1>
    <p>${esc(SITE)} hosts sexually explicit comics intended for adults. You must be at least
    18 years old (or the age of majority where you live, if higher) to enter.</p>
    <p>By entering, you confirm that you are an adult, that viewing this material is legal where
    you are, and that you will not show it to minors.</p>
    <form method="post" action="/age-check">
      <input type="hidden" name="next" value="${esc(next)}">
      <button class="btn primary" name="confirm" value="yes">I am 18 or older — Enter</button>
    </form>
    <a class="btn ghost" href="https://www.google.com" rel="noreferrer">Leave</a>
  </div>
</body></html>`;
}

function seriesCard(s) {
  return `<a class="card" href="/series/${esc(s.slug)}" data-slug="${esc(s.slug)}">
    <div class="cover">${s.cover ? `<img loading="lazy" src="/media/${esc(s.cover)}" alt="">` : '<div class="nocover"></div>'}
      <span class="status ${esc(s.status)}">${esc(s.status)}</span></div>
    <div class="meta">
      <h3>${esc(s.title)}</h3>
      <p class="sub">${s.latest_chapter != null ? `Ch. ${esc(fmtNum(s.latest_chapter))}` : 'No chapters yet'}</p>
    </div>
  </a>`;
}

function home({ series, tags, q, tag, sort, admin }) {
  const sortLink = (key, label) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (tag) p.set('tag', tag);
    p.set('sort', key);
    return `<a class="${sort === key ? 'active' : ''}" href="/?${p}">${label}</a>`;
  };
  const tagLink = (t) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (tag !== t.name) p.set('tag', t.name);
    if (sort) p.set('sort', sort);
    return `<a class="chip ${tag === t.name ? 'active' : ''}" href="/?${p}">${esc(t.name)} <small>${t.n}</small></a>`;
  };
  const body = `
  <section id="continue" class="continue" hidden>
    <h2>Continue reading</h2>
    <div class="continue-list"></div>
  </section>
  <section>
    <div class="toolbar">
      <h2>${q ? `Results for “${esc(q)}”` : tag ? `Tagged “${esc(tag)}”` : 'All series'}</h2>
      <div class="sorts">${sortLink('updated', 'Updated')}${sortLink('popular', 'Popular')}${sortLink('new', 'New')}${sortLink('title', 'A–Z')}</div>
    </div>
    ${tags.length ? `<div class="chips">${tags.map(tagLink).join('')}</div>` : ''}
    ${series.length ? `<div class="grid">${series.map(seriesCard).join('')}</div>`
      : `<p class="empty">Nothing here yet.${admin ? ' <a href="/admin/series/new">Add a series</a>.' : ''}</p>`}
  </section>`;
  return layout({ title: '', body, admin });
}

function seriesPage({ s, admin }) {
  const first = s.chapters[s.chapters.length - 1];
  const body = `
  <article class="series" data-slug="${esc(s.slug)}" data-title="${esc(s.title)}" data-cover="${esc(s.cover || '')}">
    <div class="series-head">
      <div class="cover big">${s.cover ? `<img src="/media/${esc(s.cover)}" alt="">` : '<div class="nocover"></div>'}</div>
      <div class="info">
        <h1>${esc(s.title)}</h1>
        ${s.author ? `<p class="author">by ${esc(s.author)}</p>` : ''}
        <p class="status-line"><span class="status ${esc(s.status)}">${esc(s.status)}</span> · ${s.chapters.length} chapters · ${s.views} views</p>
        <div class="chips">${s.tags.map((t) => `<a class="chip" href="/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>
        <p class="desc">${esc(s.description).replace(/\n/g, '<br>')}</p>
        <div class="actions">
          ${first ? `<a class="btn primary" id="read-btn" href="/series/${esc(s.slug)}/${esc(fmtNum(first.number))}">Read first chapter</a>` : ''}
          <button class="btn" id="fav-btn" type="button">☆ Add to library</button>
          <button class="btn ghost" type="button" data-report>Report</button>
          ${admin ? `<a class="btn ghost" href="/admin/series/${esc(s.slug)}">Edit</a>` : ''}
        </div>
      </div>
    </div>
    <h2>Chapters</h2>
    <ul class="chapters">
      ${s.chapters.map((c) => `<li><a href="/series/${esc(s.slug)}/${esc(fmtNum(c.number))}" data-ch="${esc(fmtNum(c.number))}">
        <span>Chapter ${esc(fmtNum(c.number))}${c.title ? ` — ${esc(c.title)}` : ''}</span>
        <time>${esc(c.created_at.slice(0, 10))}</time></a></li>`).join('') || '<li class="empty">No chapters yet.</li>'}
    </ul>
  </article>
  ${reportDialog({ seriesId: s.id })}`;
  return layout({ title: s.title, body, admin });
}

function reader({ s, c }) {
  const chUrl = (n) => `/series/${esc(s.slug)}/${esc(fmtNum(n))}`;
  const nav = (pos) => `<nav class="chnav ${pos}">
    ${c.prev ? `<a class="btn" href="${chUrl(c.prev.number)}" data-prev>‹ Prev</a>` : '<span class="btn disabled">‹ Prev</span>'}
    <select class="ch-select" aria-label="Jump to chapter">
      ${s.chapters.map((x) => `<option value="${chUrl(x.number)}" ${x.number === c.number ? 'selected' : ''}>Chapter ${esc(fmtNum(x.number))}</option>`).join('')}
    </select>
    ${c.next ? `<a class="btn" href="${chUrl(c.next.number)}" data-next>Next ›</a>` : '<span class="btn disabled">Next ›</span>'}
  </nav>`;
  const body = `
  <div class="reader" data-slug="${esc(s.slug)}" data-title="${esc(s.title)}" data-cover="${esc(s.cover || '')}"
       data-ch="${esc(fmtNum(c.number))}" data-series-id="${s.id}" data-chapter-id="${c.id}">
    <div class="reader-bar">
      <a href="/series/${esc(s.slug)}" class="back">‹ ${esc(s.title)}</a>
      <span class="ch-label">Ch. ${esc(fmtNum(c.number))}${c.title ? ` — ${esc(c.title)}` : ''}</span>
      <div class="reader-opts">
        <button type="button" class="btn small" data-mode title="Toggle scroll / page mode (M)">Scroll</button>
        <button type="button" class="btn small" data-fit title="Toggle width (F)">Fit</button>
        <button type="button" class="btn small ghost" data-report>Report</button>
      </div>
      <div class="progress"><div class="progress-fill"></div></div>
    </div>
    ${nav('top')}
    <div class="pages">
      ${c.pages.map((p, i) => `<img class="page" ${i < 3 ? '' : 'loading="lazy"'} src="/media/${esc(p.file)}" alt="Page ${i + 1}" data-i="${i}">`).join('') || '<p class="empty">This chapter has no pages.</p>'}
    </div>
    <div class="pager" hidden><span class="page-count"></span></div>
    ${nav('bottom')}
  </div>
  ${reportDialog({ seriesId: s.id, chapterId: c.id })}`;
  return layout({ title: `${s.title} — Ch. ${fmtNum(c.number)}`, body, bodyClass: 'reading' });
}

function reportDialog({ seriesId, chapterId = '' }) {
  return `<dialog id="report-dialog">
    <form method="post" action="/report">
      <h3>Report content</h3>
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
  <section>
    <h2>My library</h2>
    <p class="hint">Saved in this browser only.</p>
    <div class="grid" id="fav-grid"></div>
    <p class="empty" id="fav-empty" hidden>You haven’t saved anything yet.</p>
  </section>
  <section>
    <h2>History</h2>
    <div class="continue-list" id="history-list"></div>
    <button class="btn ghost small" id="clear-history" type="button">Clear history</button>
  </section>`;
  return layout({ title: 'My library', body, admin });
}

function policy({ admin, contact }) {
  const body = `<article class="prose">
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
  return layout({ title, admin, body: `<article class="prose"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a class="btn" href="${esc(link)}">Continue</a></p></article>` });
}

module.exports = { esc, fmtNum, layout, ageGate, home, seriesPage, reader, libraryPage, policy, message, SITE };
