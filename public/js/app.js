(() => {
  'use strict';

  // ---------- local storage helpers ----------
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or disabled */ }
    },
  };
  const getFavs = () => store.get('favs', []);
  const getHistory = () => store.get('history', {});
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function historyItem(slug, h) {
    const img = h.cover ? `<img src="/media/${esc(h.cover)}" alt="">` : '<div class="nocover"></div>';
    return `<a class="continue-item" href="/series/${esc(slug)}/${esc(h.ch)}">${img}
      <div><strong>${esc(h.title)}</strong><span>Chapter ${esc(h.ch)}</span></div></a>`;
  }
  function renderHistory(container, limit) {
    const entries = Object.entries(getHistory()).sort((a, b) => b[1].at - a[1].at).slice(0, limit);
    container.innerHTML = entries.map(([slug, h]) => historyItem(slug, h)).join('');
    return entries.length;
  }

  // ---------- confirm forms ----------
  document.addEventListener('submit', (e) => {
    const msg = e.target.dataset.confirm;
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  // ---------- report dialog ----------
  const dialog = $('#report-dialog');
  if (dialog) {
    $('input[name=back]', dialog).value = location.pathname;
    $$('[data-report]').forEach((b) => b.addEventListener('click', () => dialog.showModal()));
  }

  // ---------- home: continue reading ----------
  const cont = $('#continue');
  if (cont && renderHistory($('.continue-list', cont), 12)) cont.hidden = false;

  // ---------- series page ----------
  const series = $('article.series');
  if (series) {
    const { slug } = series.dataset;
    const favBtn = $('#fav-btn');
    const paint = () => { favBtn.textContent = getFavs().includes(slug) ? '★ In library' : '☆ Add to library'; };
    paint();
    favBtn.addEventListener('click', () => {
      const favs = getFavs();
      store.set('favs', favs.includes(slug) ? favs.filter((s) => s !== slug) : [slug, ...favs]);
      paint();
    });
    const h = getHistory()[slug];
    if (h) {
      const btn = $('#read-btn');
      if (btn) { btn.href = `/series/${slug}/${h.ch}`; btn.textContent = `Continue chapter ${h.ch}`; }
      const read = new Set(h.read || []);
      $$('.chapters a[data-ch]').forEach((a) => { if (read.has(a.dataset.ch)) a.classList.add('read'); });
    }
  }

  // ---------- library page ----------
  const favGrid = $('#fav-grid');
  if (favGrid) {
    const favs = getFavs();
    if (!favs.length) $('#fav-empty').hidden = false;
    else {
      fetch(`/api/series?slugs=${favs.map(encodeURIComponent).join(',')}`)
        .then((r) => r.json())
        .then((rows) => {
          const bySlug = Object.fromEntries(rows.map((r) => [r.slug, r]));
          favGrid.innerHTML = favs.filter((s) => bySlug[s]).map((s) => {
            const r = bySlug[s];
            return `<a class="card" href="/series/${esc(r.slug)}"><div class="cover">${r.cover ? `<img loading="lazy" src="/media/${esc(r.cover)}" alt="">` : '<div class="nocover"></div>'}
              <span class="status ${esc(r.status)}">${esc(r.status)}</span></div>
              <div class="meta"><h3>${esc(r.title)}</h3><p class="sub">${r.latest_chapter != null ? `Ch. ${esc(r.latest_chapter)}` : ''}</p></div></a>`;
          }).join('');
          if (!favGrid.children.length) $('#fav-empty').hidden = false;
        });
    }
    const hist = $('#history-list');
    if (!renderHistory(hist, 100)) hist.innerHTML = '<p class="empty">No reading history.</p>';
    $('#clear-history').addEventListener('click', () => {
      if (!window.confirm('Clear your reading history?')) return;
      store.set('history', {});
      hist.innerHTML = '<p class="empty">No reading history.</p>';
    });
  }

  // ---------- reader ----------
  const reader = $('.reader');
  if (!reader) return;

  const { slug, title, cover, ch } = reader.dataset;
  const pages = $$('.pages img', reader);
  const bar = $('.reader-bar', reader);
  const fill = $('.progress-fill', reader);
  const prevLink = $('[data-prev]', reader);
  const nextLink = $('[data-next]', reader);
  const modeBtn = $('[data-mode]', reader);
  const fitBtn = $('[data-fit]', reader);
  const pager = $('.pager', reader);
  const prefs = store.get('readerPrefs', { mode: 'scroll', wide: false });
  let current = 0;

  // history
  const hist = getHistory();
  const prev = hist[slug] || {};
  const sameChapter = prev.ch === ch;
  hist[slug] = { title, cover, ch, at: Date.now(), read: [...new Set([...(prev.read || []), ch])], pos: sameChapter ? prev.pos || 0 : 0 };
  store.set('history', hist);

  function savePos(pos) {
    const h = getHistory();
    if (h[slug] && h[slug].ch === ch) { h[slug].pos = pos; h[slug].at = Date.now(); store.set('history', h); }
  }

  $$('.ch-select', reader).forEach((sel) => sel.addEventListener('change', () => { location.href = sel.value; }));

  // scroll mode: progress bar, auto-hiding bar, remembered position
  let lastY = window.scrollY;
  let saveTimer;
  function onScroll() {
    if (prefs.mode !== 'scroll') return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const frac = max > 0 ? Math.min(1, window.scrollY / max) : 1;
    fill.style.width = `${frac * 100}%`;
    const y = window.scrollY;
    bar.classList.toggle('hide', y > lastY && y > 200);
    lastY = y;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => savePos(frac), 300);
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  // paged mode
  function show(i) {
    if (!pages.length) return;
    current = Math.max(0, Math.min(pages.length - 1, i));
    pages.forEach((p, n) => p.classList.toggle('current', n === current));
    const next = pages[current + 1];
    if (next) next.loading = 'eager'; // preload the next page
    $('.page-count', pager).textContent = `${current + 1} / ${pages.length}`;
    fill.style.width = `${((current + 1) / pages.length) * 100}%`;
    window.scrollTo(0, 0);
    savePos(current / Math.max(1, pages.length - 1));
  }
  function step(d) {
    if (prefs.mode === 'paged') {
      if (current + d >= pages.length && nextLink) return (location.href = nextLink.href);
      if (current + d < 0 && prevLink) return (location.href = prevLink.href);
      show(current + d);
    } else {
      const l = d > 0 ? nextLink : prevLink;
      if (l) location.href = l.href;
    }
  }
  pages.forEach((p) => p.addEventListener('click', (e) => {
    if (prefs.mode !== 'paged') return;
    const r = p.getBoundingClientRect();
    step(e.clientX - r.left < r.width / 3 ? -1 : 1);
  }));

  function applyPrefs() {
    reader.classList.toggle('paged', prefs.mode === 'paged');
    reader.classList.toggle('wide', !!prefs.wide);
    modeBtn.textContent = prefs.mode === 'paged' ? 'Paged' : 'Scroll';
    fitBtn.textContent = prefs.wide ? 'Wide' : 'Fit';
    pager.hidden = prefs.mode !== 'paged';
    bar.classList.remove('hide');
    store.set('readerPrefs', prefs);
  }
  modeBtn.addEventListener('click', () => {
    prefs.mode = prefs.mode === 'paged' ? 'scroll' : 'paged';
    applyPrefs();
    if (prefs.mode === 'paged') show(0); else onScroll();
  });
  fitBtn.addEventListener('click', () => { prefs.wide = !prefs.wide; applyPrefs(); });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight' || (prefs.mode === 'paged' && (e.key === ' ' || e.key === 'd'))) { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft' || (prefs.mode === 'paged' && e.key === 'a')) { e.preventDefault(); step(-1); }
    else if (e.key === 'm') modeBtn.click();
    else if (e.key === 'f') fitBtn.click();
  });

  applyPrefs();
  const startPos = sameChapter ? prev.pos || 0 : 0;
  if (prefs.mode === 'paged') show(Math.round(startPos * Math.max(0, pages.length - 1)));
  else if (startPos > 0.02 && startPos < 0.98) {
    // Wait for images above the fold to size the page before restoring position.
    window.addEventListener('load', () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, startPos * max);
    }, { once: true });
  }
})();
