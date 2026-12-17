const { esc, fmtNum, layout } = require('./views');

const STATUSES = ['ongoing', 'completed', 'hiatus'];

function login({ error }) {
  return layout({
    title: 'Admin login',
    body: `<form class="panel narrow" method="post" action="/admin/login">
      <h1>Admin login</h1>
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <label>Password <input type="password" name="password" required autofocus></label>
      <button class="btn primary">Log in</button>
    </form>`,
  });
}

function dashboard({ series, openReports, csrf, storage = '' }) {
  return layout({
    title: 'Admin',
    admin: true,
    body: `<section class="panel">
      <div class="toolbar"><h1>Admin</h1>
        <div><a class="btn primary" href="/admin/series/new">+ New series</a>
        <a class="btn" href="/admin/reports">Reports${openReports ? ` <span class="pill">${openReports}</span>` : ''}</a>
        <form class="inline" method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn ghost">Log out</button></form></div>
      </div>
      ${storage ? `<p class="${storage.startsWith('NOT WORKING') ? 'error' : 'hint'}">Image storage: ${esc(storage)}</p>` : ''}
      <table class="table">
        <thead><tr><th>Title</th><th>Status</th><th>Chapters</th><th>Views</th><th>Updated</th></tr></thead>
        <tbody>${series.map((s) => `<tr>
          <td><a href="/admin/series/${esc(s.slug)}">${esc(s.title)}</a></td>
          <td>${esc(s.status)}</td><td>${s.chapter_count}</td><td>${s.views}</td><td>${esc(s.updated_at.slice(0, 10))}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="empty">No series yet.</td></tr>'}</tbody>
      </table>
    </section>`,
  });
}

function seriesForm({ s, csrf, error }) {
  const isNew = !s.id;
  const action = isNew ? '/admin/series/new' : `/admin/series/${esc(s.slug)}`;
  return `<form class="panel" method="post" action="${action}" enctype="multipart/form-data">
    <h2>${isNew ? 'New series' : 'Series details'}</h2>
    ${error ? `<p class="error">${esc(error)}</p>` : ''}
    <input type="hidden" name="csrf" value="${esc(csrf)}">
    <label>Title <input name="title" required maxlength="200" value="${esc(s.title)}"></label>
    <label>Author / artist <input name="author" maxlength="200" value="${esc(s.author)}"></label>
    <label>Description <textarea name="description" rows="5" maxlength="5000">${esc(s.description)}</textarea></label>
    <label>Tags <small>(comma separated)</small> <input name="tags" value="${esc((s.tags || []).join(', '))}"></label>
    <label>Status <select name="status">${STATUSES.map((v) => `<option ${s.status === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>Cover image ${s.cover ? '<small>(leave empty to keep current)</small>' : ''} <input type="file" name="cover" accept="image/*"></label>
    ${isNew ? `<label class="check"><input type="checkbox" name="attest" value="1" required>
      I confirm that every character depicted in this work is an adult (18+), and that I own this work or have the rights holder’s permission to publish it here.</label>` : ''}
    <button class="btn primary">${isNew ? 'Create series' : 'Save changes'}</button>
  </form>`;
}

function newSeries({ csrf, error, values = {} }) {
  return layout({ title: 'New series', admin: true, body: seriesForm({ s: { status: 'ongoing', ...values }, csrf, error }) });
}

function editSeries({ s, csrf, error, notice }) {
  const nextNum = s.chapters.length ? Math.floor(Math.max(...s.chapters.map((c) => c.number))) + 1 : 1;
  return layout({
    title: `Edit ${s.title}`,
    admin: true,
    body: `<p><a href="/admin">‹ Admin</a> · <a href="/series/${esc(s.slug)}">View public page</a></p>
    ${notice ? `<p class="notice">${esc(notice)}</p>` : ''}
    <div class="two-col">
      ${seriesForm({ s, csrf, error })}
      <div>
        <form class="panel" method="post" action="/admin/series/${esc(s.slug)}/chapters" enctype="multipart/form-data">
          <h2>Upload chapter</h2>
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <label>Chapter number <input name="number" type="number" step="0.1" min="0" required value="${nextNum}"></label>
          <label>Title <small>(optional)</small> <input name="title" maxlength="200"></label>
          <label>Pages <small>(images, ordered by filename: 001.jpg, 002.jpg…)</small>
            <input type="file" name="pages" accept="image/*" multiple required></label>
          <button class="btn primary">Upload chapter</button>
        </form>
        <section class="panel">
          <h2>Chapters</h2>
          <ul class="chapters admin">
            ${s.chapters.map((c) => `<li><span><a href="/series/${esc(s.slug)}/${esc(fmtNum(c.number))}">Chapter ${esc(fmtNum(c.number))}</a>${c.title ? ` — ${esc(c.title)}` : ''} <small>(${c.page_count} pages)</small></span>
              <form class="inline" method="post" action="/admin/chapters/${c.id}/delete" data-confirm="Delete chapter ${esc(fmtNum(c.number))}?">
                <input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn small danger">Delete</button></form></li>`).join('') || '<li class="empty">No chapters yet.</li>'}
          </ul>
        </section>
        <form class="panel danger-zone" method="post" action="/admin/series/${esc(s.slug)}/delete" data-confirm="Delete “${esc(s.title)}” and all its chapters? This cannot be undone.">
          <h2>Danger zone</h2>
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="btn danger">Delete series</button>
        </form>
      </div>
    </div>`,
  });
}

function reports({ rows, csrf }) {
  return layout({
    title: 'Reports',
    admin: true,
    body: `<section class="panel">
      <p><a href="/admin">‹ Admin</a></p>
      <h1>Reports</h1>
      <p class="hint">Treat “minor” reports as urgent: take the content down first, then review it.</p>
      <table class="table">
        <thead><tr><th>When</th><th>Reason</th><th>Content</th><th>Details</th><th></th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.resolved ? 'resolved' : ''} ${r.reason === 'minor' ? 'urgent' : ''}">
          <td>${esc(String(r.created_at).slice(0, 16).replace("T", " "))}</td><td>${esc(r.reason)}</td>
          <td>${r.slug ? `<a href="/series/${esc(r.slug)}${r.chapter_number != null ? `/${esc(fmtNum(r.chapter_number))}` : ''}">${esc(r.title)}${r.chapter_number != null ? ` ch. ${esc(fmtNum(r.chapter_number))}` : ''}</a>` : '<em>deleted</em>'}</td>
          <td>${esc(r.details)}</td>
          <td>${r.resolved ? 'Resolved' : `<form class="inline" method="post" action="/admin/reports/${r.id}/resolve"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn small">Resolve</button></form>`}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="empty">No reports.</td></tr>'}</tbody>
      </table>
    </section>`,
  });
}

module.exports = { login, dashboard, newSeries, editSeries, reports, STATUSES };
