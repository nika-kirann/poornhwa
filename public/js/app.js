(() => {
  'use strict';

  // ---------- helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or disabled */ } },
  };
  const getFavs = () => store.get('favs', []);
  const getHistory = () => store.get('history', {});
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const ICON = {
    heart: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.7 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.2 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4z"/></svg>',
    play: '<svg class="ic" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
    flag: '<svg class="ic" viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  };

  // ---------- toasts ----------
  const toastBox = $('.toasts');
  function toast(html) {
    if (!toastBox) return;
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = html;
    toastBox.append(t);
    setTimeout(() => { t.classList.add('out'); t.addEventListener('animationend', () => t.remove()); }, 2600);
  }

  // ---------- heart burst ----------
  function burst(x, y, hearts = false) {
    if (reduceMotion) return;
    const b = document.createElement('div');
    b.className = hearts ? 'burst hearts' : 'burst';
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
    for (let i = 0; i < 14; i++) {
      const p = document.createElement('i');
      if (hearts) p.textContent = '\u2665';
      const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.4;
      const d = 34 + Math.random() * 34;
      p.style.setProperty('--x', `${Math.cos(a) * d}px`);
      p.style.setProperty('--y', `${Math.sin(a) * d}px`);
      b.append(p);
    }
    document.body.append(b);
    setTimeout(() => b.remove(), 900);
  }
  const centerOf = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  // ---------- ripple on buttons ----------
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.btn');
    if (!btn || reduceMotion) return;
    const r = btn.getBoundingClientRect();
    const size = Math.max(r.width, r.height);
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = `${size}px`;
    s.style.left = `${e.clientX - r.left - size / 2}px`;
    s.style.top = `${e.clientY - r.top - size / 2}px`;
    btn.append(s);
    setTimeout(() => s.remove(), 650);
  });

  // ---------- favourites ----------
  const favCount = $('.fav-count');
  function paintFavs() {
    const favs = new Set(getFavs());
    $$('[data-fav]').forEach((b) => {
      const on = favs.has(b.dataset.fav);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
      const label = $('.fav-label', b);
      if (label) label.textContent = on ? 'Saved' : 'Save';
    });
    if (favCount) { favCount.textContent = favs.size; favCount.hidden = !favs.size; }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const slug = b.dataset.fav;
    const favs = getFavs();
    const adding = !favs.includes(slug);
    store.set('favs', adding ? [slug, ...favs] : favs.filter((s) => s !== slug));
    paintFavs();
    $$(`[data-fav="${CSS.escape(slug)}"]`).forEach((x) => { x.classList.remove('pop'); void x.offsetWidth; x.classList.add('pop'); });
    if (adding) {
      burst(...centerOf(b), true);
      document.dispatchEvent(new CustomEvent('pw:fav', { detail: slug }));
      toast(`${ICON.heart} Saved <b>${esc(b.dataset.title || '')}</b> to your library`);
      if (favCount) { favCount.classList.remove('bump'); void favCount.offsetWidth; favCount.classList.add('bump'); }
    } else toast(`Removed from your library`);
  });
  paintFavs();

  // ---------- discreet mode & panic exit ----------
  const discreetBtn = $('[data-discreet]');
  discreetBtn?.addEventListener('click', () => {
    const on = document.documentElement.classList.toggle('discreet');
    try { localStorage.setItem('discreet', on ? '1' : '0'); } catch { /* ignore */ }
    toast(on ? 'Discreet mode on: covers stay blurred until you hover' : 'Discreet mode off');
  });
  let lastEsc = 0;
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const now = Date.now();
    if (now - lastEsc < 450) location.replace('https://www.google.com');
    lastEsc = now;
  });

  // ---------- top bar shadow ----------
  const topbar = $('.topbar');
  if (topbar) {
    const onScroll = () => topbar.classList.toggle('scrolled', window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ---------- live search ----------
  const searchInput = $('.search input');
  const suggest = $('.suggest');
  if (searchInput && suggest) {
    let timer; let ctrl; let sel = -1;
    const hl = (text, q) => {
      const i = text.toLowerCase().indexOf(q.toLowerCase());
      return i < 0 ? esc(text) : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
    };
    const close = () => { suggest.hidden = true; sel = -1; };
    const items = () => $$('a', suggest);
    const mark = () => items().forEach((a, i) => a.classList.toggle('sel', i === sel));
    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      const q = searchInput.value.trim();
      if (q.length < 2) return close();
      timer = setTimeout(async () => {
        ctrl?.abort();
        ctrl = new AbortController();
        try {
          const rows = await (await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })).json();
          suggest.innerHTML = rows.length ? rows.map((r) => `<a href="/series/${esc(r.slug)}">
              ${r.cover ? `<img src="/media/${esc(r.cover)}" alt="">` : '<div class="nocover"></div>'}
              <div><strong>${hl(r.title, q)}</strong><small>${r.latest != null ? `Ch. ${esc(r.latest)} · ` : ''}${r.tags.map(esc).join(', ')}</small></div></a>`).join('')
              + `<a class="all" href="/?q=${encodeURIComponent(q)}#browse">See all results for “${esc(q)}”</a>`
            : `<div class="none">Nothing matches “${esc(q)}” — yet.</div>`;
          sel = -1;
          suggest.hidden = false;
        } catch { /* aborted */ }
      }, 160);
    });
    searchInput.addEventListener('keydown', (e) => {
      const list = items();
      if (suggest.hidden || !list.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % list.length; mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + list.length) % list.length; mark(); }
      else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); location.href = list[sel].href; }
      else if (e.key === 'Escape') close();
    });
    searchInput.addEventListener('focus', () => { if (suggest.innerHTML && searchInput.value.trim().length >= 2) suggest.hidden = false; });
    document.addEventListener('click', (e) => { if (!e.target.closest('.search')) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !e.target.closest('input, textarea, select')) { e.preventDefault(); searchInput.focus(); }
    });
  }

  // ---------- 3D tilt + shine ----------
  if (finePointer && !reduceMotion) {
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest?.('[data-tilt]');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      el.classList.add('tilting');
      el.style.setProperty('--ry', `${(px - 0.5) * 14}deg`);
      el.style.setProperty('--rx', `${(0.5 - py) * 12}deg`);
      el.style.setProperty('--mx', `${px * 100}%`);
      el.style.setProperty('--my', `${py * 100}%`);
    });
    document.addEventListener('pointerout', (e) => {
      const el = e.target.closest?.('[data-tilt]');
      if (!el || el.contains(e.relatedTarget)) return;
      el.classList.remove('tilting');
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  }

  // ---------- images fade in ----------
  const markLoaded = (img) => img.classList.add('loaded');
  $$('img').forEach((img) => (img.complete && img.naturalWidth ? markLoaded(img) : img.addEventListener('load', () => markLoaded(img), { once: true })));

  // ---------- confirm forms ----------
  document.addEventListener('submit', (e) => {
    const msg = e.target.dataset.confirm;
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  // ---------- report dialog (sent in the background) ----------
  const dialog = $('#report-dialog');
  if (dialog) {
    const form = $('form', dialog);
    $('input[name=back]', dialog).value = location.pathname;
    $$('[data-report]').forEach((b) => b.addEventListener('click', () => dialog.showModal()));
    form.addEventListener('submit', async (e) => {
      if (e.submitter?.getAttribute('formmethod') === 'dialog') return;
      e.preventDefault();
      try {
        const res = await fetch('/report', { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams(new FormData(form)) });
        if (!res.ok) throw new Error();
        dialog.close();
        form.reset();
        toast(`${ICON.flag} Report sent. Thank you — a moderator will review it.`);
      } catch { form.submit(); }
    });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  }

  // ---------- rails ----------
  $$('[data-rail]').forEach((b) => b.addEventListener('click', () => {
    const rail = $('.rail', b.closest('.rail-wrap'));
    rail.scrollBy({ left: Number(b.dataset.rail) * rail.clientWidth * 0.8, behavior: 'smooth' });
  }));

  // ---------- history / continue reading ----------
  function historyItem(slug, h) {
    const img = h.cover ? `<img src="/media/${esc(h.cover)}" alt="">` : '<div class="nocover"></div>';
    const pct = Math.round((h.pos || 0) * 100);
    return `<a class="continue-item" href="/series/${esc(slug)}/${esc(h.ch)}">${img}
      <div><strong>${esc(h.title)}</strong><span>Chapter ${esc(h.ch)}${pct > 2 && pct < 98 ? ` · ${pct}%` : ''}</span></div>
      <span class="go">${ICON.play}</span><span class="bar"></span></a>`;
  }
  function renderHistory(container, limit) {
    const entries = Object.entries(getHistory()).sort((a, b) => b[1].at - a[1].at).slice(0, limit);
    container.innerHTML = entries.map(([slug, h]) => historyItem(slug, h)).join('');
    // Inline style attributes are blocked by CSP, so set widths through the DOM.
    $$('.bar', container).forEach((bar, i) => { bar.style.width = `${Math.round((entries[i][1].pos || 0) * 100)}%`; });
    $$('img', container).forEach(markLoaded);
    return entries.length;
  }
  const cont = $('#continue');
  if (cont && renderHistory($('.continue-list', cont), 12)) cont.hidden = false;

  // "Start reading" buttons become "Continue" when there is history.
  $$('[data-continue]').forEach((a) => {
    const h = getHistory()[a.dataset.continue];
    if (!h) return;
    a.href = `/series/${a.dataset.continue}/${h.ch}`;
    $('span', a).textContent = `Continue ch. ${h.ch}`;
  });

  // ---------- hero carousel ----------
  const hero = $('[data-hero]');
  if (hero) {
    const slides = $$('.slide', hero);
    const dots = $$('.dot', hero);
    const DUR = 7000;
    hero.style.setProperty('--hero-dur', `${DUR}ms`);
    let i = 0; let timer; let paused = false;
    const go = (n) => {
      slides[i].classList.remove('active'); dots[i]?.classList.remove('active');
      i = (n + slides.length) % slides.length;
      slides[i].classList.add('active');
      if (dots[i]) { void dots[i].offsetWidth; dots[i].classList.add('active'); }
      schedule();
    };
    const schedule = () => { clearTimeout(timer); if (slides.length > 1 && !paused && !reduceMotion) timer = setTimeout(() => go(i + 1), DUR); };
    $$('[data-hero-step]', hero).forEach((b) => b.addEventListener('click', () => go(i + Number(b.dataset.heroStep))));
    dots.forEach((d) => d.addEventListener('click', () => go(Number(d.dataset.dot))));
    hero.addEventListener('mouseenter', () => { paused = true; hero.classList.add('paused'); clearTimeout(timer); });
    hero.addEventListener('mouseleave', () => { paused = false; hero.classList.remove('paused'); go(i); });
    let sx = null;
    hero.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener('touchend', (e) => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
      sx = null;
    });
    schedule();
  }

  // ---------- series page ----------
  const series = $('article.series');
  if (series) {
    const { slug } = series.dataset;
    const h = getHistory()[slug];
    if (h) {
      const btn = $('#read-btn');
      if (btn) { btn.href = `/series/${slug}/${h.ch}`; $('span', btn).textContent = `Continue chapter ${h.ch}`; }
      const read = new Set(h.read || []);
      $$('.chapters a[data-ch]').forEach((a) => {
        if (read.has(a.dataset.ch)) a.classList.add('read');
        if (a.dataset.ch === h.ch) a.classList.add('current');
      });
    }
    const list = $('.chapters');
    const filter = $('.ch-filter');
    filter?.addEventListener('input', () => {
      const q = filter.value.trim().toLowerCase();
      $$('li', list).forEach((li) => { li.hidden = q && !li.textContent.toLowerCase().includes(q); });
    });
    const sortBtn = $('[data-ch-sort]');
    sortBtn?.addEventListener('click', () => {
      $$('li', list).reverse().forEach((li) => list.append(li));
      const span = $('span', sortBtn);
      span.textContent = span.textContent === 'Newest first' ? 'Oldest first' : 'Newest first';
    });
    const clamp = $('[data-clamp]');
    if (clamp) {
      const p = $('p', clamp);
      const more = $('.more', clamp);
      if (p.scrollHeight > p.clientHeight + 4) {
        more.hidden = false;
        more.addEventListener('click', () => {
          const open = clamp.classList.toggle('clamp');
          more.textContent = open ? 'Read more' : 'Show less';
        });
      }
    }
  }

  // ---------- library page ----------
  const favGrid = $('#fav-grid');
  if (favGrid) {
    const favs = getFavs();
    const empty = $('#fav-empty');
    if (!favs.length) empty.hidden = false;
    else {
      fetch(`/partials/cards?slugs=${favs.map(encodeURIComponent).join(',')}`)
        .then((r) => r.text())
        .then((html) => {
          favGrid.innerHTML = html;
          if (!favGrid.children.length) empty.hidden = false;
          $$('img', favGrid).forEach((img) => img.addEventListener('load', () => markLoaded(img), { once: true }));
          paintFavs();
        });
    }
    // Un-saving from the library removes the card.
    favGrid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fav]');
      if (!b || b.classList.contains('on')) return;
      const card = b.closest('.card');
      card.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.9)' }], { duration: 300, easing: 'ease-in' }).onfinish = () => {
        card.remove();
        if (!favGrid.children.length) empty.hidden = false;
      };
    });
    const hist = $('#history-list');
    const noHist = () => { hist.innerHTML = '<p class="empty">No reading history yet.</p>'; };
    if (!renderHistory(hist, 100)) noHist();
    $('#clear-history').addEventListener('click', () => {
      if (!window.confirm('Clear your reading history?')) return;
      store.set('history', {});
      noHist();
      toast('Reading history cleared');
    });
  }

  // ---------- mood (colour theme) menu ----------
  const moodToggle = $('[data-mood-toggle]');
  const moodMenu = $('.mood-menu');
  const MOODS = { crimson: 'Crimson night', amethyst: 'Amethyst haze', noir: 'Noir & gold' };
  const MOOD_ORDER = Object.keys(MOODS);
  const currentMood = () => document.documentElement.dataset.mood || 'crimson';
  function setMood(m, quiet) {
    if (!MOODS[m]) m = 'crimson';
    if (m === 'crimson') delete document.documentElement.dataset.mood;
    else document.documentElement.dataset.mood = m;
    try { localStorage.setItem('mood', m); } catch { /* ignore */ }
    $$('[data-mood]', moodMenu || document.createElement('div')).forEach((b) => b.classList.toggle('on', b.dataset.mood === m));
    if (!quiet) toast(`Mood: <b>${esc(MOODS[m])}</b>`);
  }
  if (moodToggle && moodMenu) {
    setMood(currentMood(), true);
    const closeMood = () => { moodMenu.hidden = true; moodToggle.setAttribute('aria-expanded', 'false'); };
    moodToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      moodMenu.hidden = !moodMenu.hidden;
      moodToggle.setAttribute('aria-expanded', String(!moodMenu.hidden));
    });
    moodMenu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mood]');
      if (!b) return;
      setMood(b.dataset.mood);
      closeMood();
      document.dispatchEvent(new CustomEvent('pw:mood', { detail: b.dataset.mood }));
    });
    document.addEventListener('click', (e) => { if (!moodMenu.hidden && !e.target.closest('.mood-wrap')) closeMood(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMood(); });
  }

  // ---------- magnetic buttons + heart sparks ----------
  if (finePointer && !reduceMotion) {
    let magnet = null;
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest?.('.btn, .round, .heart-btn');
      if (magnet && magnet !== el) {
        magnet.classList.remove('magnet-active');
        magnet.style.removeProperty('--mx-t'); magnet.style.removeProperty('--my-t');
        magnet = null;
      }
      if (!el || el.closest('.gate-card, .admin')) return;
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const pull = Math.min(8, 4 + r.width / 40);
      magnet = el;
      el.classList.add('magnet-active');
      el.style.setProperty('--mx-t', `${(dx * pull).toFixed(1)}px`);
      el.style.setProperty('--my-t', `${(dy * pull * 0.6).toFixed(1)}px`);
    }, { passive: true });
    document.addEventListener('pointerleave', () => { magnet?.style.removeProperty('--mx-t'); magnet?.style.removeProperty('--my-t'); magnet = null; });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.btn.primary, .hero .btn');
    if (b && !b.closest('form')) burst(e.clientX || centerOf(b)[0], e.clientY || centerOf(b)[1], true);
  });

  // hero spotlight
  const heroEl = $('.hero');
  if (heroEl && finePointer) {
    heroEl.addEventListener('pointermove', (e) => {
      const r = heroEl.getBoundingClientRect();
      heroEl.style.setProperty('--sx', `${e.clientX - r.left}px`);
      heroEl.style.setProperty('--sy', `${e.clientY - r.top}px`);
    }, { passive: true });
  }

  // ---------- Scarlet, the hostess ----------
  const mascot = $('[data-mascot]');
  const summon = $('[data-mascot-summon]');
  if (mascot && summon) {
    const figure = $('.m-figure', mascot);
    const bubble = $('.m-bubble', mascot);
    const textEl = $('.m-text', bubble);
    const actionsEl = $('.m-actions', bubble);
    const looks = $$('.m-look', mascot);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } } };
    let typing; let bubbleTimer; let stateTimers = {};

    const flash = (cls, ms) => {
      clearTimeout(stateTimers[cls]);
      mascot.classList.add(cls);
      stateTimers[cls] = setTimeout(() => mascot.classList.remove(cls), ms);
    };

    function hideBubble() {
      clearTimeout(bubbleTimer); clearInterval(typing);
      mascot.classList.remove('talk');
      if (bubble.hidden) return;
      bubble.classList.add('out');
      setTimeout(() => { bubble.hidden = true; bubble.classList.remove('out'); }, 240);
    }
    function say(text, actions = [], linger = 7000) {
      clearTimeout(bubbleTimer); clearInterval(typing);
      bubble.hidden = false; bubble.classList.remove('out');
      actionsEl.innerHTML = '';
      for (const a of actions) {
        const b = document.createElement(a.href ? 'a' : 'button');
        b.className = 'chip';
        b.textContent = a.label;
        if (a.href) b.href = a.href; else { b.type = 'button'; b.addEventListener('click', a.run); }
        actionsEl.append(b);
      }
      mascot.classList.add('talk');
      if (reduceMotion) { textEl.textContent = text; mascot.classList.remove('talk'); }
      else {
        let n = 0;
        textEl.innerHTML = '<span class="caret"></span>';
        const caret = textEl.firstChild;
        typing = setInterval(() => {
          n += 1;
          textEl.textContent = text.slice(0, n);
          textEl.append(caret);
          mascot.classList.toggle('talk', n < text.length && n % 4 < 2);
          if (n >= text.length) { clearInterval(typing); caret.remove(); mascot.classList.remove('talk'); }
        }, 28);
      }
      if (linger) bubbleTimer = setTimeout(hideBubble, linger + text.length * 28);
    }

    // where to go next
    const lastRead = () => Object.entries(getHistory()).sort((a, b) => b[1].at - a[1].at)[0];
    const menu = () => {
      const acts = [{ label: 'Surprise me', href: '/random' }];
      const lr = lastRead();
      if (lr) acts.push({ label: 'Continue reading', href: `/series/${encodeURIComponent(lr[0])}/${encodeURIComponent(lr[1].ch)}` });
      acts.push({ label: 'Change the mood', run: () => { const i = MOOD_ORDER.indexOf(currentMood()); setMood(MOOD_ORDER[(i + 1) % MOOD_ORDER.length]); react('mood'); } });
      acts.push({ label: 'Hide for now', run: () => setVisible(false) });
      return acts;
    };

    const LINES = {
      click: [
        'Mm, you found me. Looking for something to keep you up tonight?',
        'Careful, darling. Poke me again and I might start choosing your stories for you.',
        'Your taste is showing… and I like it.',
        'One more chapter? I won’t tell anyone.',
        'You look like you need a little drama in your life.',
        'Stay a while. The best part is always the next page.',
      ],
      fav: ['Ooh, good choice. I’ll keep that one warm for you.', 'Saved! You have excellent taste, sweetheart.', 'That one? Mm. Bold. I approve.'],
      idle: ['Still there? Don’t leave me waiting…', 'Psst. The next chapter is getting lonely.', 'If you can’t decide, let me pick something for you.'],
      mood: ['How’s this for a change of mood?', 'Do you like me in this light?', 'A new colour for a new kind of night.'],
    };
    const page = document.body.className;
    function greeting() {
      const h = new Date().getHours();
      const when = h < 5 ? 'Up this late? Naughty.' : h < 12 ? 'Good morning, darling.' : h < 18 ? 'Hello, gorgeous.' : 'Good evening, darling.';
      if (page.includes('library')) return `${when} Your little collection is right here.`;
      if (page.includes('series-page')) return `${when} This one’s a favourite. Shall we start at chapter one?`;
      const lr = lastRead();
      if (lr) return `${when} Back for more of “${lr[1].title || 'your story'}”?`;
      return `${when} I’m Scarlet. Let me show you around.`;
    }
    function react(kind) {
      if (kind === 'fav') { flash('hearts', 2200); flash('blush', 3000); say(pick(LINES.fav)); return; }
      if (kind === 'mood') { flash('wink', 900); say(pick(LINES.mood), [], 4000); return; }
    }

    function kissAt() {
      flash('kiss', 900);
      if (reduceMotion) return;
      const k = document.createElement('span');
      k.className = 'm-kiss';
      k.textContent = '♥';
      k.style.left = '42%'; k.style.top = '30%';
      mascot.append(k);
      setTimeout(() => k.remove(), 1700);
    }

    function setVisible(on) {
      store.set('mascot', on ? 'on' : 'off');
      if (on) {
        summon.hidden = true; mascot.hidden = false;
        requestAnimationFrame(() => requestAnimationFrame(() => mascot.classList.add('in')));
        setTimeout(() => { flash('wink', 800); say('Missed me? I knew you would.', menu()); }, 700);
      } else {
        hideBubble();
        mascot.classList.remove('in');
        setTimeout(() => { mascot.hidden = true; summon.hidden = false; }, 500);
        toast('Scarlet will be waiting. Tap the heart to call her back.');
      }
    }

    const hiddenPref = store.get('mascot', 'on') === 'off';
    if (hiddenPref) summon.hidden = false;
    else {
      mascot.hidden = false;
      setTimeout(() => mascot.classList.add('in'), 500);
      const key = `greeted:${page}`;
      if (!ss.get(key)) {
        ss.set(key, '1');
        setTimeout(() => { flash('wink', 800); say(greeting(), menu(), 9000); }, 1700);
      }
    }
    summon.addEventListener('click', () => setVisible(true));
    $('[data-m-hide-bubble]', bubble).addEventListener('click', hideBubble);

    figure.addEventListener('click', () => {
      kissAt();
      say(pick(LINES.click), menu());
    });
    figure.addEventListener('pointerenter', () => { if (!mascot.classList.contains('kiss')) flash('wink', 650); });

    // blink every few seconds
    (function blinkLoop() {
      setTimeout(() => {
        if (!mascot.hidden && !document.hidden) {
          flash('blink', 140);
          if (Math.random() < 0.25) setTimeout(() => flash('blink', 130), 260);
        }
        blinkLoop();
      }, 2400 + Math.random() * 3600);
    }());

    // eyes follow the pointer
    if (finePointer && !reduceMotion) {
      let raf = 0; let px = 0; let py = 0;
      document.addEventListener('pointermove', (e) => {
        px = e.clientX; py = e.clientY;
        if (raf || mascot.hidden) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const r = figure.getBoundingClientRect();
          const cx = r.left + r.width / 2; const cy = r.top + r.height * 0.42;
          const dx = px - cx; const dy = py - cy;
          const d = Math.hypot(dx, dy) || 1;
          const m = Math.min(1, d / 260);
          const tx = (dx / d) * 2.6 * m; const ty = (dy / d) * 1.8 * m;
          looks.forEach((l) => { l.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`; });
        });
      }, { passive: true });
    }

    // react when something is saved or the mood changes
    document.addEventListener('pw:fav', () => { if (!mascot.hidden) react('fav'); });
    document.addEventListener('pw:mood', () => { if (!mascot.hidden) react('mood'); });

    // a little tease if you go quiet
    let idleTimer;
    const resetIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { if (!mascot.hidden && bubble.hidden && !document.hidden) { flash('wink', 900); say(pick(LINES.idle), [{ label: 'Surprise me', href: '/random' }]); } }, 45000);
    };
    ['pointerdown', 'keydown', 'scroll'].forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
    resetIdle();
  }

  // ---------- reader ----------
  const reader = $('.reader');
  if (!reader) return;

  const { slug, title, cover, ch, nextUrl, prevUrl } = reader.dataset;
  const pages = $$('.pages img', reader);
  const fill = $('.progress-fill', reader);
  const pageInd = $('.page-ind', reader);
  const pager = $('.pager', reader);
  const end = $('.chapter-end', reader);
  const prefs = { mode: 'scroll', width: 760, ...store.get('readerPrefs', {}) };
  let current = 0;

  if (nextUrl) {
    const l = document.createElement('link');
    l.rel = 'prefetch';
    l.href = nextUrl;
    document.head.append(l);
  }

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

  // chrome (top bar / pager) visibility
  const setChrome = (show) => reader.classList.toggle('chrome-hidden', !show);
  let lastY = window.scrollY;

  // page indicator in scroll mode
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting && prefs.mode === 'scroll') {
      current = Number(en.target.dataset.i);
      pageInd.textContent = `· ${current + 1}/${pages.length}`;
    }
  }, { rootMargin: '-45% 0px -45% 0px' });
  pages.forEach((p) => io.observe(p));

  // auto-advance when the end card is in view
  const nextCta = $('[data-next]', end);
  const countdown = $('.countdown', end);
  const cancelBtn = $('[data-cancel-auto]', end);
  let autoTimer; let autoCancelled = store.get('autoNext', true) === false;
  function startAuto() {
    if (!nextCta || autoTimer || autoCancelled) return;
    const secs = 6;
    countdown.hidden = false;
    cancelBtn.hidden = false;
    countdown.style.setProperty('--cd', `${secs}s`);
    let left = secs;
    $('b', countdown).textContent = left;
    autoTimer = setInterval(() => {
      left -= 1;
      $('b', countdown).textContent = left;
      if (left <= 0) { clearInterval(autoTimer); location.href = nextCta.href; }
    }, 1000);
  }
  function stopAuto(permanent) {
    clearInterval(autoTimer);
    autoTimer = null;
    if (countdown) { countdown.hidden = true; const c = $('circle', countdown); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; }
    if (cancelBtn) cancelBtn.hidden = true;
    if (permanent) autoCancelled = true;
  }
  cancelBtn?.addEventListener('click', () => { stopAuto(true); toast('Auto-advance paused for this chapter'); });
  if (end) {
    new IntersectionObserver(([en]) => {
      if (prefs.mode !== 'scroll') return;
      if (en.isIntersecting) startAuto(); else stopAuto(false);
    }, { threshold: 0.6 }).observe(end);
  }

  // love button (kept locally)
  const loveBtn = $('[data-love]', reader);
  const loves = store.get('loves', {});
  const loveKey = `${slug}:${ch}`;
  const paintLove = () => loveBtn?.classList.toggle('on', !!loves[loveKey]);
  paintLove();
  loveBtn?.addEventListener('click', () => {
    loves[loveKey] = !loves[loveKey];
    if (!loves[loveKey]) delete loves[loveKey];
    store.set('loves', loves);
    paintLove();
    loveBtn.classList.remove('pop'); void loveBtn.offsetWidth; loveBtn.classList.add('pop');
    if (loves[loveKey]) { burst(...centerOf($('.ic', loveBtn))); burst(...centerOf($('.ic', loveBtn))); }
  });

  // scroll mode: progress, auto-hide chrome, remember position
  let saveTimer;
  function onScroll() {
    if (prefs.mode !== 'scroll') return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const frac = max > 0 ? Math.min(1, window.scrollY / max) : 1;
    fill.style.width = `${frac * 100}%`;
    const y = window.scrollY;
    if (Math.abs(y - lastY) > 6) setChrome(y < lastY || y < 120);
    lastY = y;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => savePos(frac), 300);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  // Tap on a page toggles the chrome in scroll mode.
  $('.pages', reader).addEventListener('click', () => {
    if (prefs.mode === 'scroll') setChrome(reader.classList.contains('chrome-hidden'));
  });

  // paged mode
  function show(i, dir = 1) {
    if (!pages.length) return;
    reader.classList.remove('at-end');
    current = Math.max(0, Math.min(pages.length - 1, i));
    pages.forEach((p, n) => { p.classList.toggle('current', n === current); p.classList.toggle('back', dir < 0); });
    [1, 2].forEach((k) => { if (pages[current + k]) pages[current + k].loading = 'eager'; });
    $('.page-count', pager).textContent = `${current + 1} / ${pages.length}`;
    pageInd.textContent = `· ${current + 1}/${pages.length}`;
    fill.style.width = `${((current + 1) / pages.length) * 100}%`;
    window.scrollTo(0, 0);
    savePos(current / Math.max(1, pages.length - 1));
  }
  function step(d) {
    if (prefs.mode === 'paged') {
      if (reader.classList.contains('at-end')) {
        if (d < 0) { reader.classList.remove('at-end'); stopAuto(false); return; }
        if (nextUrl) location.href = nextUrl;
        return;
      }
      if (current + d >= pages.length) { reader.classList.add('at-end'); startAuto(); return; }
      if (current + d < 0) { if (prevUrl) location.href = prevUrl; return; }
      show(current + d, d);
    } else if (d > 0 ? nextUrl : prevUrl) location.href = d > 0 ? nextUrl : prevUrl;
  }
  $$('[data-tap]', reader).forEach((z) => z.addEventListener('click', () => {
    const d = Number(z.dataset.tap);
    if (d) step(d); else setChrome(reader.classList.contains('chrome-hidden'));
  }));
  $$('[data-step]', reader).forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.step))));
  let tx = null;
  reader.addEventListener('touchstart', (e) => { tx = e.touches[0].clientX; }, { passive: true });
  reader.addEventListener('touchend', (e) => {
    if (tx == null || prefs.mode !== 'paged') return;
    const dx = e.changedTouches[0].clientX - tx;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    tx = null;
  });

  // controls
  function applyPrefs() {
    reader.classList.toggle('paged', prefs.mode === 'paged');
    reader.style.setProperty('--page-w', `${prefs.width}px`);
    pager.hidden = prefs.mode !== 'paged';
    setChrome(true);
    store.set('readerPrefs', prefs);
  }
  function zoom(d) {
    prefs.width = Math.max(420, Math.min(1400, prefs.width + d * 120));
    applyPrefs();
    toast(`Page width ${prefs.width}px`);
  }
  $('[data-mode]', reader).addEventListener('click', () => {
    prefs.mode = prefs.mode === 'paged' ? 'scroll' : 'paged';
    applyPrefs();
    stopAuto(false);
    if (prefs.mode === 'paged') show(current);
    else { reader.classList.remove('at-end'); pages[current]?.scrollIntoView({ block: 'start' }); onScroll(); }
    toast(prefs.mode === 'paged' ? 'Page-by-page mode · tap or swipe the sides' : 'Vertical scroll mode');
  });
  $$('[data-zoom]', reader).forEach((b) => b.addEventListener('click', () => zoom(Number(b.dataset.zoom))));
  const fsBtn = $('[data-fullscreen]', reader);
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});
  fsBtn.addEventListener('click', toggleFs);
  if (!document.fullscreenEnabled) fsBtn.hidden = true;

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
    const paged = prefs.mode === 'paged';
    if (e.key === 'ArrowRight' || (paged && (e.key === ' ' || e.key === 'd'))) { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft' || (paged && e.key === 'a')) { e.preventDefault(); step(-1); }
    else if (e.key === 'm') $('[data-mode]', reader).click();
    else if (e.key === 'f') toggleFs();
    else if (e.key === '+' || e.key === '=') zoom(1);
    else if (e.key === '-') zoom(-1);
  });

  applyPrefs();
  const startPos = sameChapter ? prev.pos || 0 : 0;
  if (prefs.mode === 'paged') show(Math.round(startPos * Math.max(0, pages.length - 1)));
  else if (startPos > 0.02 && startPos < 0.98) {
    window.addEventListener('load', () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo({ top: startPos * max, behavior: 'instant' });
      toast(`Picked up where you left off · ${Math.round(startPos * 100)}%`);
    }, { once: true });
  }
})();
