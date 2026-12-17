const { esc, fmtNum, compact, icon, layout, SITE } = require('./views');

const STATUSES = ['ongoing', 'completed', 'hiatus'];

const NOTICES = {
  saved: 'Changes saved.',
  created: 'Series created. Upload its first chapter below.',
  uploaded: 'Chapter uploaded.',
  'chapter-saved': 'Chapter updated.',
  'chapter-deleted': 'Chapter deleted.',
  deleted: 'Series deleted.',
  featured: 'Pinned to the home page carousel.',
  unfeatured: 'Removed from the home page carousel.',
  storage: 'Storage checked again.',
  resolved: 'Report resolved.',
  reopened: 'Report reopened.',
  imported: 'Chapter imported from Telegram.',
  dismissed: 'Pages dismissed.',
  restored: 'Dismissed pages are back in the inbox.',
  source: 'Chat updated.',
  reconnected: 'Reconnected to Telegram.',
};

const day = (iso) => String(iso || '').slice(0, 10);
function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return day(iso);
}
function bytes(n) {
  if (!n) return '0 MB';
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}
const shortDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const csrfField = (csrf) => `<input type="hidden" name="csrf" value="${esc(csrf)}">`;
const thumb = (cover, cls = 'adm-thumb') => (cover ? `<img class="${cls}" src="/media/${esc(cover)}" alt="" loading="lazy">` : `<span class="${cls} none">${icon('image')}</span>`);
const statusBadge = (s) => `<span class="st st-${esc(s)}">${esc(s)}</span>`;

// ---------- shell ----------
function shell({ title, active, ctx, crumbs = '', actions = '', notice = '', error = '', body }) {
  const nav = [
    ['dashboard', '/admin', 'grid', 'Dashboard'],
    ['series', '/admin/series', 'layers', 'Series'],
    ['new', '/admin/series/new', 'plus', 'New series'],
    ['telegram', '/admin/telegram', 'send', 'Telegram', ctx.inbox],
    ['reports', '/admin/reports', 'flag', 'Reports', ctx.openReports],
  ];
  const msg = NOTICES[notice] || '';
  return layout({
    title: `${title} · Admin`,
    chrome: false,
    bodyClass: 'admin',
    script: 'admin.js',
    body: `<div class="adm">
  <aside class="adm-side">
    <a class="adm-brand" href="/admin"><span class="brand-mark">${icon('heart')}</span><span><b>${esc(SITE)}</b><small>Backstage</small></span></a>
    <nav class="adm-nav">
      ${nav.map(([key, href, ic, label, n]) => `<a href="${href}"${active === key ? ' class="active" aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${n ? `<b class="pill">${n}</b>` : ''}</a>`).join('')}
    </nav>
    <div class="adm-side-foot">
      <a href="/" target="_blank" rel="noopener">${icon('external')}<span>View site</span></a>
      <form method="post" action="/admin/logout">${csrfField(ctx.csrf)}<button type="submit">${icon('logout')}<span>Log out</span></button></form>
    </div>
  </aside>
  <div class="adm-main">
    <header class="adm-head">
      <div>${crumbs ? `<p class="adm-crumbs">${crumbs}</p>` : ''}<h1>${esc(title)}</h1></div>
      ${actions ? `<div class="adm-actions">${actions}</div>` : ''}
    </header>
    ${msg ? `<p class="notice" data-flash>${icon('check')} ${esc(msg)}</p>` : ''}
    ${error ? `<p class="error">${icon('alert')} ${esc(error)}</p>` : ''}
    ${body}
  </div>
</div>`,
  });
}

// ---------- login ----------
function login({ error }) {
  return layout({
    title: 'Backstage',
    chrome: false,
    bodyClass: 'admin admin-login',
    script: 'admin.js',
    body: `<form class="login-card" method="post" action="/admin/login">
      <span class="brand-mark big">${icon('lock')}</span>
      <p class="eyebrow">${esc(SITE)}</p>
      <h1>Backstage</h1>
      <p class="hint">Staff only. Enter the admin password to manage the library.</p>
      ${error ? `<p class="error">${icon('alert')} ${esc(error)}</p>` : ''}
      <label>Password
        <span class="pw-field"><input type="password" name="password" required autofocus autocomplete="current-password">
        <button type="button" class="pw-toggle" data-pw-toggle aria-label="Show password">${icon('eye')}</button></span>
      </label>
      <button class="btn primary big">Enter ${icon('right')}</button>
      <a class="back-link" href="/">${icon('left')} Back to the site</a>
    </form>`,
  });
}

// ---------- dashboard ----------
// One series (images stored per day), so one accent colour and no legend. Each bar has a hover/focus
// tooltip and the same numbers are available as a table.
function uploadsChart(daily) {
  const W = 420; const H = 150; const top = 16; const base = H - 22;
  const max = Math.max(1, ...daily.map((d) => d.n));
  const slot = W / daily.length; const bw = Math.max(4, Math.min(18, slot - 2));
  const bars = daily.map((d, i) => {
    const h = d.n ? Math.max(3, ((base - top) * d.n) / max) : 0;
    const x = i * slot + (slot - bw) / 2; const y = base - h; const r = Math.min(4, h, bw / 2);
    const label = `${shortDate(d.day)}: ${d.n} image${d.n === 1 ? '' : 's'}`;
    const path = h ? `<path class="bar" d="M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bw - r}Q${x + bw} ${y} ${x + bw} ${y + r}V${base}Z"/>` : '';
    return `<g class="hit" data-tip="${esc(label)}" tabindex="0" aria-label="${esc(label)}"><rect x="${(i * slot).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${base}" fill="transparent"/>${path}</g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Images stored per day, last 14 days">
    <line class="grid" x1="0" x2="${W}" y1="${top}" y2="${top}"/>
    <text class="axis" x="0" y="${top - 5}">${max}</text>
    ${bars}
    <line class="baseline" x1="0" x2="${W}" y1="${base}" y2="${base}"/>
    <text class="axis" x="0" y="${H - 4}">${shortDate(daily[0].day)}</text>
    <text class="axis" x="${W}" y="${H - 4}" text-anchor="end">Today</text>
  </svg>
  <details class="table-view"><summary>Show as table</summary>
    <table class="table compact"><thead><tr><th>Day</th><th class="num">Images</th></tr></thead>
    <tbody>${daily.map((d) => `<tr><td>${esc(shortDate(d.day))}</td><td class="num">${d.n}</td></tr>`).join('')}</tbody></table>
  </details>`;
}

function dashboard({ ctx, stats, storage, storageDriver, notice }) {
  const t = stats.totals;
  const storageOk = !!storage && !storage.startsWith('NOT WORKING');
  const kpis = [
    { ic: 'layers', label: 'Series', value: compact(t.series), sub: t.featured ? `${t.featured} pinned to the home page` : 'none pinned yet', href: '/admin/series' },
    { ic: 'book', label: 'Chapters', value: compact(t.chapters), sub: `${compact(t.pages)} pages in total` },
    { ic: 'flame', label: 'Total views', value: compact(t.views), sub: 'across every series' },
    { ic: 'flag', label: 'Open reports', value: String(t.open_reports), sub: t.urgent_reports ? `${t.urgent_reports} urgent: possible minor` : 'nothing urgent', href: '/admin/reports', warn: t.urgent_reports > 0 },
  ];
  const totalUploads = stats.daily.reduce((a, d) => a + d.n, 0);
  const maxViews = Math.max(1, ...stats.top.map((s) => s.views));
  return shell({
    title: 'Dashboard',
    active: 'dashboard',
    ctx,
    notice,
    actions: `<a class="btn" href="/admin/series">${icon('layers')} All series</a><a class="btn primary" href="/admin/series/new">${icon('plus')} New series</a>`,
    body: `
    ${t.urgent_reports ? `<a class="alert-bar" href="/admin/reports">${icon('alert')} <span><b>${t.urgent_reports} urgent report${t.urgent_reports > 1 ? 's' : ''}</b> about possible minors. Take the content down first, then review.</span> <span class="go">Review now ${icon('right')}</span></a>` : ''}
    ${ctx.inbox ? `<a class="info-bar" href="/admin/telegram">${icon('send')} <span><b>${ctx.inbox} page${ctx.inbox > 1 ? 's' : ''}</b> from Telegram are waiting to be imported.</span> <span class="go">Open inbox ${icon('right')}</span></a>` : ''}
    <section class="kpis">
      ${kpis.map((k) => `<${k.href ? `a href="${k.href}"` : 'div'} class="kpi${k.warn ? ' warn' : ''}">
        <span class="kpi-top"><span class="kpi-ic">${icon(k.ic)}</span><span class="kpi-label">${k.label}</span></span>
        <b class="kpi-value">${esc(k.value)}</b><span class="kpi-sub">${k.warn ? icon('alert') : ''}${esc(k.sub)}</span>
      </${k.href ? 'a' : 'div'}>`).join('')}
    </section>
    <div class="adm-grid">
      <section class="card">
        <div class="card-head"><h2>Uploads</h2><span class="hint">${totalUploads} image${totalUploads === 1 ? '' : 's'} in the last 14 days</span></div>
        ${uploadsChart(stats.daily)}
      </section>
      <section class="card">
        <div class="card-head"><h2>Most read</h2><a class="link" href="/admin/series">See all</a></div>
        ${stats.top.length ? `<ol class="toplist">${stats.top.map((s, i) => `<li>
          <span class="rank">${i + 1}</span>${thumb(s.cover)}
          <span class="tl-body"><a href="/admin/series/${esc(s.slug)}">${esc(s.title)}</a>
          <span class="meter" data-tip="${esc(`${s.title}: ${s.views.toLocaleString('en')} views`)}"><i data-pct="${((s.views / maxViews) * 100).toFixed(1)}"></i></span></span>
          <b class="tl-val">${compact(s.views)}</b></li>`).join('')}</ol>` : '<p class="empty">No series yet.</p>'}
      </section>
      <section class="card">
        <div class="card-head"><h2>Recent chapters</h2></div>
        ${stats.recent.length ? `<ul class="feed">${stats.recent.map((c) => `<li>${thumb(c.cover)}
          <span class="feed-body"><a href="/admin/series/${esc(c.slug)}">${esc(c.series_title)}</a>
          <small>Chapter ${esc(fmtNum(c.number))}${c.title ? ` · ${esc(c.title)}` : ''} · ${c.page_count} pages</small></span>
          <time datetime="${esc(c.created_at)}">${esc(ago(c.created_at))}</time></li>`).join('')}</ul>` : '<p class="empty">Nothing uploaded yet.</p>'}
      </section>
      <section class="card">
        <div class="card-head"><h2>Needs attention</h2></div>
        ${stats.attention.length ? `<ul class="feed">${stats.attention.map((s) => `<li><span class="dot-warn">${icon('alert')}</span>
          <span class="feed-body"><a href="/admin/series/${esc(s.slug)}">${esc(s.title)}</a>
          <small>${[s.no_chapters && 'no chapters yet, so it’s hidden from the home page', s.no_cover && 'no cover image'].filter(Boolean).join(' · ')}</small></span>
          <a class="btn small" href="/admin/series/${esc(s.slug)}${s.no_chapters ? '#upload' : ''}">Fix</a></li>`).join('')}</ul>` : `<p class="all-good">${icon('check')} Every series has a cover and at least one chapter.</p>`}
      </section>
      <section class="card wide storage-card">
        <div class="card-head"><h2>${icon('database')} Image storage</h2>
          <form method="post" action="/admin/storage/check">${csrfField(ctx.csrf)}<button class="btn small">${icon('refresh')} Check again</button></form></div>
        <p class="storage-line">${storageOk ? `<span class="tag-ok">${icon('check')} Working</span>` : `<span class="tag-bad">${icon('alert')} Not working</span>`} <span>${esc(storage || 'Not checked yet.')}</span></p>
        <dl class="facts"><div><dt>Driver</dt><dd>${esc(storageDriver === 'telegram' ? 'Telegram channel' : 'Local disk')}</dd></div><div><dt>Files</dt><dd>${compact(t.files)}</dd></div><div><dt>Stored</dt><dd>${bytes(t.bytes)}</dd></div></dl>
        ${storageDriver === 'local' ? '<p class="hint">Images are on the server’s disk. On Render’s free plan they disappear on every restart: set TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID.</p>' : ''}
      </section>
    </div>`,
  });
}

// ---------- series list ----------
function seriesList({ ctx, series, notice }) {
  const counts = { all: series.length, featured: series.filter((s) => s.featured).length };
  for (const st of STATUSES) counts[st] = series.filter((s) => s.status === st).length;
  return shell({
    title: 'Series',
    active: 'series',
    ctx,
    notice,
    actions: `<a class="btn primary" href="/admin/series/new">${icon('plus')} New series</a>`,
    body: `<section class="card">
      <div class="filterbar">
        <label class="search-field">${icon('search')}<input type="search" data-filter placeholder="Filter by title, author or tag…" aria-label="Filter series"></label>
        <div class="seg" role="group" aria-label="Show">
          <button type="button" class="on" data-show="all">All <span>${counts.all}</span></button>
          ${STATUSES.map((st) => `<button type="button" data-show="${st}">${st[0].toUpperCase() + st.slice(1)} <span>${counts[st]}</span></button>`).join('')}
          <button type="button" data-show="featured">${icon('star')} Pinned <span>${counts.featured}</span></button>
        </div>
      </div>
      <div class="table-wrap"><table class="table series-table">
        <thead><tr><th class="pin-cell"><span class="visually-hidden">Pinned</span></th><th>Series</th><th>Status</th><th class="num">Chapters</th><th class="num">Views</th><th>Updated</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${series.map((s) => `<tr data-row data-status="${esc(s.status)}" data-featured="${s.featured ? 1 : 0}" data-text="${esc([s.title, s.author, ...(s.tags || [])].join(' ').toLowerCase())}">
          <td class="pin-cell"><form method="post" action="/admin/series/${esc(s.slug)}/feature">${csrfField(ctx.csrf)}<input type="hidden" name="back" value="list">
            <button class="pin${s.featured ? ' on' : ''}" aria-pressed="${s.featured}" title="${s.featured ? 'Unpin from' : 'Pin to'} the home page carousel">${icon('star')}</button></form></td>
          <td><a class="series-cell" href="/admin/series/${esc(s.slug)}">${thumb(s.cover)}<span><b>${esc(s.title)}</b><small>${esc(s.author || 'Unknown author')}${s.tags?.length ? ` · ${esc(s.tags.slice(0, 3).join(', '))}` : ''}</small></span></a></td>
          <td>${statusBadge(s.status)}</td>
          <td class="num">${s.chapter_count || '<span class="zero">0</span>'}</td>
          <td class="num">${compact(s.views)}</td>
          <td><time datetime="${esc(s.updated_at)}" title="${esc(day(s.updated_at))}">${esc(ago(s.updated_at))}</time></td>
          <td class="row-actions"><a class="icon-btn" href="/admin/series/${esc(s.slug)}#upload" title="Upload a chapter" aria-label="Upload a chapter to ${esc(s.title)}">${icon('upload')}</a><a class="icon-btn" href="/admin/series/${esc(s.slug)}" title="Edit" aria-label="Edit ${esc(s.title)}">${icon('edit')}</a><a class="icon-btn" href="/series/${esc(s.slug)}" target="_blank" rel="noopener" title="View on the site" aria-label="View ${esc(s.title)} on the site">${icon('external')}</a></td>
        </tr>`).join('')}</tbody>
      </table></div>
      <p class="empty" data-empty${series.length ? ' hidden' : ''}>${series.length ? 'No series match that filter.' : 'No series yet. Create the first one.'}</p>
    </section>`,
  });
}

// ---------- series form ----------
function seriesForm({ s, csrf }) {
  const isNew = !s.id;
  const action = isNew ? '/admin/series/new' : `/admin/series/${esc(s.slug)}`;
  return `<form class="card details-form" method="post" action="${action}" enctype="multipart/form-data">
    <div class="card-head"><h2>${isNew ? 'Details' : 'Series details'}</h2></div>
    ${csrfField(csrf)}
    <div class="cover-row">
      <label class="cover-pick" title="Choose a cover image">
        <img alt="" data-cover-img${s.cover ? ` src="/media/${esc(s.cover)}"` : ' hidden'}>
        <span class="cover-empty"${s.cover ? ' hidden' : ''}>${icon('image')}<small>Add a cover</small></span>
        <span class="cover-change">${icon('upload')} ${s.cover ? 'Replace' : 'Choose'}</span>
        <input type="file" name="cover" accept="image/*" data-cover-input class="visually-hidden">
      </label>
      <div class="cover-fields">
        <label>Title <input name="title" required maxlength="200" value="${esc(s.title)}" placeholder="e.g. Velvet Rooms"></label>
        <label>Author / artist <input name="author" maxlength="200" value="${esc(s.author)}"></label>
        <fieldset class="field"><legend>Status</legend>
          <span class="seg radio">${STATUSES.map((v) => `<label><input type="radio" name="status" value="${v}"${(s.status || 'ongoing') === v ? ' checked' : ''}><span>${v}</span></label>`).join('')}</span>
        </fieldset>
      </div>
    </div>
    <label>Description <textarea name="description" rows="5" maxlength="5000" data-count>${esc(s.description)}</textarea><small class="counter" aria-live="polite"></small></label>
    <label>Tags <small>(comma separated)</small> <input name="tags" value="${esc((s.tags || []).join(', '))}" data-tags placeholder="romance, drama, office"></label>
    <div class="tag-preview" data-tag-preview></div>
    ${isNew ? `<label class="check attest"><input type="checkbox" name="attest" value="1" required>
      <span>I confirm that every character depicted in this work is an adult (18+), and that I own this work or have the rights holder’s permission to publish it here.</span></label>` : ''}
    <div class="form-foot"><button class="btn primary">${icon('check')} ${isNew ? 'Create series' : 'Save changes'}</button></div>
  </form>`;
}

function newSeries({ ctx, error, values = {} }) {
  return shell({
    title: 'New series',
    active: 'new',
    ctx,
    error,
    crumbs: '<a href="/admin/series">Series</a> ›',
    body: `<div class="narrow-col">${seriesForm({ s: { status: 'ongoing', ...values }, csrf: ctx.csrf })}</div>`,
  });
}

// ---------- edit series ----------
function editSeries({ ctx, s, error, notice, maxFileMb }) {
  const nextNum = s.chapters.length ? Math.floor(Math.max(...s.chapters.map((c) => c.number))) + 1 : 1;
  const pages = s.chapters.reduce((a, c) => a + c.page_count, 0);
  const pin = `<form method="post" action="/admin/series/${esc(s.slug)}/feature">${csrfField(ctx.csrf)}<input type="hidden" name="back" value="edit">
    <button class="btn${s.featured ? ' pinned' : ''}" aria-pressed="${s.featured}">${icon('star')} ${s.featured ? 'Pinned to home' : 'Pin to home'}</button></form>`;
  return shell({
    title: s.title,
    active: 'series',
    ctx,
    error,
    notice,
    crumbs: '<a href="/admin/series">Series</a> ›',
    actions: `${pin}<a class="btn" href="/series/${esc(s.slug)}" target="_blank" rel="noopener">${icon('external')} View</a>`,
    body: `<section class="strip">
      ${statusBadge(s.status)}
      <span><b>${s.chapters.length}</b> chapters</span><span><b>${compact(pages)}</b> pages</span>
      <span><b>${compact(s.views)}</b> views</span><span>Created ${esc(day(s.created_at))}</span><span>Updated ${esc(ago(s.updated_at))}</span>
    </section>
    <div class="adm-grid edit-grid">
      ${seriesForm({ s, csrf: ctx.csrf })}
      <div class="stack">
        <form class="card upload-card" id="upload" method="post" action="/admin/series/${esc(s.slug)}/chapters" enctype="multipart/form-data" data-xhr>
          <div class="card-head"><h2>${icon('upload')} Upload a chapter</h2></div>
          ${csrfField(ctx.csrf)}
          <div class="pair">
            <label>Number <input name="number" type="number" step="0.1" min="0" required value="${nextNum}"></label>
            <label>Title <small>(optional)</small> <input name="title" maxlength="200" placeholder="e.g. The first night"></label>
          </div>
          <div class="dropzone" data-dropzone data-max-mb="${maxFileMb}">
            <input type="file" name="pages" accept="image/*" multiple required aria-label="Page images">
            <div class="dz-empty">${icon('image')}<b>Drop page images here</b><small>or click to choose. Pages are ordered by filename (001.jpg, 002.jpg…), up to ${maxFileMb} MB each.</small></div>
          </div>
          <div class="dz-summary" data-dz-summary hidden></div>
          <ol class="thumbs" data-thumbs></ol>
          <div class="progress" data-progress hidden><div class="progress-track"><i></i></div><p aria-live="polite"></p></div>
          <div class="form-foot"><button class="btn primary">${icon('upload')} Upload chapter</button></div>
        </form>
        <section class="card">
          <div class="card-head"><h2>Chapters</h2><span class="hint">${s.chapters.length} total</span></div>
          ${s.chapters.length ? `<ul class="ch-admin">${s.chapters.map((c) => `<li>
            <div class="ch-row">
              <span class="ch-no">${esc(fmtNum(c.number))}</span>
              <span class="ch-info"><b>${c.title ? esc(c.title) : `Chapter ${esc(fmtNum(c.number))}`}</b><small>${c.page_count} pages · added ${esc(ago(c.created_at))}</small></span>
              <span class="row-actions">
                <a class="icon-btn" href="/series/${esc(s.slug)}/${esc(fmtNum(c.number))}" target="_blank" rel="noopener" title="Read" aria-label="Read chapter ${esc(fmtNum(c.number))}">${icon('external')}</a>
                <button type="button" class="icon-btn" data-edit-toggle title="Edit" aria-label="Edit chapter ${esc(fmtNum(c.number))}" aria-expanded="false">${icon('edit')}</button>
                <form method="post" action="/admin/chapters/${c.id}/delete" data-confirm="Delete chapter ${esc(fmtNum(c.number))} and its ${c.page_count} pages?">${csrfField(ctx.csrf)}<button class="icon-btn danger" title="Delete" aria-label="Delete chapter ${esc(fmtNum(c.number))}">${icon('trash')}</button></form>
              </span>
            </div>
            <form class="ch-edit" method="post" action="/admin/chapters/${c.id}" hidden>${csrfField(ctx.csrf)}
              <label>Number <input name="number" type="number" step="0.1" min="0" required value="${esc(fmtNum(c.number))}"></label>
              <label>Title <input name="title" maxlength="200" value="${esc(c.title)}"></label>
              <button class="btn small primary">Save</button>
            </form>
          </li>`).join('')}</ul>` : '<p class="empty">No chapters yet. Upload the first one above.</p>'}
        </section>
        <form class="card danger-zone" method="post" action="/admin/series/${esc(s.slug)}/delete">
          <div class="card-head"><h2>${icon('trash')} Danger zone</h2></div>
          ${csrfField(ctx.csrf)}
          <p class="hint">Deletes the series, every chapter, and their images in storage. This can’t be undone. Type the title to confirm.</p>
          <div class="pair"><input name="confirm" autocomplete="off" placeholder="${esc(s.title)}" data-confirm-match="${esc(s.title)}" aria-label="Type the series title to confirm">
          <button class="btn danger" disabled>Delete series</button></div>
        </form>
      </div>
    </div>`,
  });
}

// ---------- reports ----------
const REASONS = { minor: 'Possible minor', 'non-consent': 'Non-consensual', copyright: 'Copyright', broken: 'Broken pages', other: 'Other' };

function reports({ ctx, rows, show, counts, notice }) {
  const tabs = [['open', 'Open', counts.open], ['resolved', 'Resolved', counts.resolved], ['all', 'All', counts.all]];
  return shell({
    title: 'Reports',
    active: 'reports',
    ctx,
    notice,
    body: `<p class="hint lead">Treat “possible minor” reports as urgent: take the content down first, then review it.</p>
    <nav class="seg tabs" aria-label="Filter reports">${tabs.map(([k, label, n]) => `<a href="/admin/reports?show=${k}"${show === k ? ' class="on" aria-current="page"' : ''}>${label} <span>${n}</span></a>`).join('')}</nav>
    ${rows.length ? `<ul class="reports">${rows.map((r) => {
      const where = r.slug ? `${esc(r.title)}${r.chapter_number != null ? ` · ch. ${esc(fmtNum(r.chapter_number))}` : ''}` : '<em>deleted content</em>';
      const urgent = r.reason === 'minor' && !r.resolved;
      return `<li class="report${urgent ? ' urgent' : ''}${r.resolved ? ' resolved' : ''}">
        <span class="reason">${urgent ? icon('alert') : icon('flag')} ${esc(REASONS[r.reason] || r.reason)}</span>
        <div class="report-body">
          <p class="where">${r.slug ? `<a href="/series/${esc(r.slug)}${r.chapter_number != null ? `/${esc(fmtNum(r.chapter_number))}` : ''}" target="_blank" rel="noopener">${where} ${icon('external')}</a>` : where}</p>
          ${r.details ? `<blockquote>${esc(r.details)}</blockquote>` : '<p class="hint">No details given.</p>'}
          <time datetime="${esc(r.created_at)}">${esc(String(r.created_at).slice(0, 16).replace('T', ' '))} · ${esc(ago(r.created_at))}</time>
        </div>
        <div class="report-actions">
          ${r.slug ? `<a class="btn small" href="/admin/series/${esc(r.slug)}">Manage</a>` : ''}
          <form method="post" action="/admin/reports/${r.id}/${r.resolved ? 'reopen' : 'resolve'}">${csrfField(ctx.csrf)}<input type="hidden" name="show" value="${esc(show)}">
            <button class="btn small${r.resolved ? '' : ' primary'}">${r.resolved ? 'Reopen' : `${icon('check')} Resolve`}</button></form>
        </div>
      </li>`;
    }).join('')}</ul>` : `<p class="all-good big">${icon('check')} ${show === 'open' ? 'No open reports. All clear.' : 'Nothing here yet.'}</p>`}`,
  });
}


// ---------- Telegram import ----------
const SOURCE_STATUS = { allowed: 'Collecting', pending: 'Waiting for approval', blocked: 'Ignored' };

function telegram({ ctx, info, sources, batches, series, counts, storageDriver, notice, error }) {
  const bot = info.bot ? `@${esc(info.bot)}` : 'your bot';
  const modeLine = {
    webhook: info.webhook?.ok
      ? `<span class="tag-ok">${icon('check')} Listening</span> <span>Telegram sends new posts to this site as they happen.</span>`
      : `<span class="tag-bad">${icon('alert')} Not connected</span> <span>The webhook isn’t set. Click Reconnect.</span>`,
    polling: `<span class="tag-ok">${icon('check')} Listening</span> <span>Polling Telegram for new posts (TELEGRAM_POLLING=1).</span>`,
    off: storageDriver === 'telegram'
      ? `<span class="tag-bad">${icon('alert')} Off</span> <span>Set <code>PUBLIC_URL</code> to this site’s address (Render sets it for you), or <code>TELEGRAM_POLLING=1</code> for local testing.</span>`
      : `<span class="tag-bad">${icon('alert')} Off</span> <span>Set <code>TELEGRAM_BOT_TOKEN</code> and <code>TELEGRAM_CHANNEL_ID</code> first.</span>`,
  }[info.mode];
  const seriesOptions = (selected) => `<option value="">Choose a series…</option>${series.map((s) => `<option value="${s.id}"${s.id === selected ? ' selected' : ''}>${esc(s.title)}</option>`).join('')}`;
  const fmtTime = (iso) => String(iso).slice(0, 16).replace('T', ' ');
  return shell({
    title: 'Telegram import',
    active: 'telegram',
    ctx,
    notice,
    error,
    actions: `<form method="post" action="/admin/telegram/reconnect">${csrfField(ctx.csrf)}<button class="btn">${icon('refresh')} Reconnect</button></form>`,
    body: `<div class="adm-grid tg-top">
      <section class="card">
        <div class="card-head"><h2>${icon('send')} Connection</h2>${info.bot ? `<span class="hint">${bot}</span>` : ''}</div>
        <p class="storage-line">${modeLine}</p>
        ${info.webhook?.pending ? `<p class="hint">${info.webhook.pending} update(s) waiting at Telegram.</p>` : ''}
        ${info.webhook?.lastError ? `<p class="error">${icon('alert')} Telegram’s last delivery error: ${esc(info.webhook.lastError)}</p>` : ''}
        ${info.error ? `<p class="error">${icon('alert')} ${esc(info.error)}</p>` : ''}
      </section>
      <section class="card how">
        <div class="card-head"><h2>How it works</h2></div>
        <ol>
          <li>Add ${bot} to your group or channel and make it an <b>admin</b>. It doesn’t need any special rights, but bots only see every message when they’re admins.</li>
          <li>Post anything there, reload this page, and click <b>Allow</b> next to the chat.</li>
          <li>New chapter pages posted there show up below. Captions like “Velvet Rooms Ch 12” pick the series and number for you.</li>
          <li>Bots can’t read older posts. For chapters already in the group, forward them to ${bot} in a private chat and allow that chat too.</li>
        </ol>
        <p class="hint">Send pages <b>as files</b>: Telegram shrinks photos, and long webtoon strips lose detail. Files must be under 20 MB.</p>
      </section>
    </div>

    <section class="card">
      <div class="card-head"><h2>Chats</h2><span class="hint">Only allowed chats are collected</span></div>
      ${sources.length ? `<ul class="sources">${sources.map((c) => `<li class="src-${esc(c.status)}">
        <span class="src-ic">${icon(c.type === 'private' ? 'user' : 'send')}</span>
        <span class="src-body"><b>${esc(c.title || String(c.chat_id))}</b><small>${esc(c.type)} · ${esc(SOURCE_STATUS[c.status] || c.status)} · seen ${esc(ago(c.last_seen))}</small></span>
        <span class="row-actions">${c.status !== 'allowed' ? `<form method="post" action="/admin/telegram/sources/${c.chat_id}">${csrfField(ctx.csrf)}<input type="hidden" name="status" value="allowed"><button class="btn small primary">${icon('check')} Allow</button></form>` : ''}
        ${c.status !== 'blocked' ? `<form method="post" action="/admin/telegram/sources/${c.chat_id}">${csrfField(ctx.csrf)}<input type="hidden" name="status" value="blocked"><button class="btn small">${c.status === 'allowed' ? 'Stop collecting' : 'Ignore'}</button></form>` : ''}</span>
      </li>`).join('')}</ul>` : `<p class="empty">No chats yet. Add ${bot} to your group as an admin, post something, then reload.</p>`}
    </section>

    <div class="card-head inbox-head"><h2>Inbox</h2>
      <span class="hint">${batches.length} likely chapter${batches.length === 1 ? '' : 's'} · ${counts.used} pages imported so far</span>
      ${counts.ignored ? `<form method="post" action="/admin/telegram/restore">${csrfField(ctx.csrf)}<button class="link">Restore ${counts.ignored} dismissed</button></form>` : ''}
    </div>
    ${batches.length ? batches.map((b, i) => `<form class="card batch" method="post" action="/admin/telegram/import" data-batch>
      ${csrfField(ctx.csrf)}
      <div class="batch-head">
        <div><b>${esc(b.source)}</b><small>${esc(fmtTime(b.first))}${b.last !== b.first ? ` – ${esc(fmtTime(b.last).slice(11))}` : ''} · <span data-count>${b.items.length}</span> pages</small></div>
        ${b.captions.length ? `<p class="captions">${b.captions.slice(0, 3).map((c) => `<span>“${esc(c.length > 120 ? `${c.slice(0, 120)}…` : c)}”</span>`).join('')}</p>` : ''}
      </div>
      ${b.tooBig ? `<p class="error">${icon('alert')} ${b.tooBig} file(s) are over 20 MB. Bots can’t download those, so untick them and re-post smaller versions.</p>` : ''}
      <ol class="batch-thumbs" data-batch-thumbs>${b.items.map((it, n) => `<li${it.size && it.size > 20 * 1024 * 1024 ? ' class="too-big"' : ''}>
        <label><input type="checkbox" name="items" value="${it.id}" checked>
        <img src="/admin/telegram/thumb/${it.id}" alt="" loading="lazy"><b>${n + 1}</b>
        <small>${esc(it.file_name || (it.kind === 'photo' ? 'photo' : 'file'))}${it.size ? ` · ${bytes(it.size)}` : ''}</small></label>
      </li>`).join('')}</ol>
      <div class="batch-form">
        <label>Series <select name="series" required>${seriesOptions(b.seriesId)}</select></label>
        <label>Chapter <input name="number" type="number" step="0.1" min="0" required value="${esc(b.suggestedNumber)}"></label>
        <label>Title <small>(optional)</small> <input name="title" maxlength="200"></label>
      </div>
      <div class="form-foot batch-foot">
        <button type="button" class="link" data-select-all>Select none</button>
        ${i < batches.length - 1 ? `<button type="button" class="btn small" data-merge-next title="Pages of one chapter got split? Join them.">${icon('plus')} Merge with next</button>` : ''}
        <span class="spacer"></span>
        <button class="btn small" formaction="/admin/telegram/dismiss" formnovalidate>Dismiss</button>
        <button class="btn primary">${icon('check')} Import as chapter</button>
      </div>
    </form>`).join('') : `<p class="all-good big">${icon('check')} Inbox is empty. New pages posted in allowed chats will appear here.</p>`}
    ${series.length ? '' : '<p class="hint">Create a series first, then import chapters into it.</p>'}`,
  });
}

module.exports = { login, dashboard, seriesList, newSeries, editSeries, reports, telegram, STATUSES };
