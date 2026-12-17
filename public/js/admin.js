(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const mb = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

  // ---------- login: show / hide password ----------
  $$('[data-pw-toggle]').forEach((b) => b.addEventListener('click', () => {
    const input = $('input', b.parentElement);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    b.classList.toggle('on', show);
    input.focus();
  }));

  // ---------- flash notice fades away ----------
  const flash = $('[data-flash]');
  if (flash) {
    setTimeout(() => flash.classList.add('fade'), 4000);
    // Drop ?ok=… so a reload doesn't show the message again.
    const url = new URL(location.href);
    if (url.searchParams.has('ok') || url.searchParams.has('error')) {
      url.searchParams.delete('ok'); url.searchParams.delete('error');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }

  // ---------- tooltip for chart bars and meters ----------
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  document.body.append(tip);
  const showTip = (el) => {
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(window.innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
    tip.style.top = `${Math.max(8, r.top - t.height - 8)}px`;
    el.classList.add('hover');
  };
  const hideTip = (el) => { tip.hidden = true; el?.classList.remove('hover'); };
  $$('[data-tip]').forEach((el) => {
    el.addEventListener('pointerenter', () => showTip(el));
    el.addEventListener('pointerleave', () => hideTip(el));
    el.addEventListener('focus', () => showTip(el));
    el.addEventListener('blur', () => hideTip(el));
  });
  window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

  // ---------- meters (widths set here: inline styles are blocked by the CSP) ----------
  $$('.meter i[data-pct]').forEach((i, n) => {
    i.style.width = '0%';
    requestAnimationFrame(() => setTimeout(() => { i.style.width = `${i.dataset.pct}%`; }, 80 + n * 60));
  });

  // ---------- series list filter ----------
  const filter = $('[data-filter]');
  if (filter) {
    const rows = $$('[data-row]');
    const empty = $('[data-empty]');
    let show = 'all';
    const apply = () => {
      const q = filter.value.trim().toLowerCase();
      let visible = 0;
      rows.forEach((r) => {
        const okShow = show === 'all' || (show === 'featured' ? r.dataset.featured === '1' : r.dataset.status === show);
        const on = okShow && (!q || r.dataset.text.includes(q));
        r.hidden = !on;
        if (on) visible += 1;
      });
      if (empty) empty.hidden = visible > 0 || !rows.length;
    };
    filter.addEventListener('input', apply);
    $$('[data-show]').forEach((b) => b.addEventListener('click', () => {
      show = b.dataset.show;
      $$('[data-show]').forEach((x) => x.classList.toggle('on', x === b));
      apply();
    }));
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !e.target.closest('input, textarea, select')) { e.preventDefault(); filter.focus(); }
    });
  }

  // ---------- cover preview ----------
  $$('[data-cover-input]').forEach((input) => {
    const pick = input.closest('.cover-pick');
    const img = $('[data-cover-img]', pick);
    const empty = $('.cover-empty', pick);
    let url;
    input.addEventListener('change', () => {
      const f = input.files[0];
      if (!f) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f);
      img.src = url;
      img.hidden = false;
      if (empty) empty.hidden = true;
      pick.classList.add('changed');
    });
  });

  // ---------- description counter ----------
  $$('textarea[data-count]').forEach((ta) => {
    const out = $('.counter', ta.closest('label'));
    const max = Number(ta.maxLength);
    const upd = () => { out.textContent = `${ta.value.length.toLocaleString()} / ${max.toLocaleString()}`; out.classList.toggle('near', ta.value.length > max * 0.9); };
    ta.addEventListener('input', upd);
    upd();
  });

  // ---------- tag chips preview ----------
  $$('[data-tags]').forEach((input) => {
    const box = $('[data-tag-preview]', input.closest('form'));
    const upd = () => {
      const tags = [...new Set(input.value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
      box.replaceChildren(...tags.map((t) => { const s = document.createElement('span'); s.className = 'chip'; s.textContent = t; return s; }));
    };
    input.addEventListener('input', upd);
    upd();
  });

  // ---------- chapter inline edit ----------
  $$('[data-edit-toggle]').forEach((b) => b.addEventListener('click', () => {
    const form = $('.ch-edit', b.closest('li'));
    form.hidden = !form.hidden;
    b.setAttribute('aria-expanded', String(!form.hidden));
    b.classList.toggle('on', !form.hidden);
    if (!form.hidden) $('input[name="title"]', form).focus();
  }));

  // ---------- delete series: type the title to arm the button ----------
  $$('[data-confirm-match]').forEach((input) => {
    const btn = $('button', input.closest('form'));
    input.addEventListener('input', () => { btn.disabled = input.value.trim() !== input.dataset.confirmMatch.trim(); });
  });

  // ---------- Telegram inbox: selection and merging ----------
  const countSel = (form) => {
    const boxes = $$('input[name="items"]', form);
    const on = boxes.filter((b) => b.checked).length;
    const c = $('[data-count]', form);
    if (c) c.textContent = on === boxes.length ? String(on) : `${on} of ${boxes.length}`;
    const t = $('[data-select-all]', form);
    if (t) t.textContent = on ? 'Select none' : 'Select all';
    // Renumber the ticked pages so the preview shows the final order.
    let n = 0;
    $$('[data-batch-thumbs] li', form).forEach((li) => {
      const box = $('input', li);
      li.classList.toggle('off', !box.checked);
      $('b', li).textContent = box.checked ? ++n : '–';
    });
  };
  $$('[data-batch]').forEach((form) => {
    form.addEventListener('change', (e) => { if (e.target.name === 'items') countSel(form); });
    $('[data-select-all]', form)?.addEventListener('click', () => {
      const boxes = $$('input[name="items"]', form);
      const anyOn = boxes.some((b) => b.checked);
      boxes.forEach((b) => { b.checked = !anyOn; });
      countSel(form);
    });
    $('[data-merge-next]', form)?.addEventListener('click', (e) => {
      const next = form.nextElementSibling;
      if (!next?.matches('[data-batch]')) return;
      $('[data-batch-thumbs]', form).append(...$$('[data-batch-thumbs] li', next));
      const caps = $('.captions', next);
      if (caps) { const mine = $('.captions', form); if (mine) mine.append(...caps.children); }
      // Keep this button only if there's still a batch after the one we absorbed.
      if (!$('[data-merge-next]', next)) e.currentTarget.remove();
      next.remove();
      countSel(form);
    });
  });

  // ---------- chapter upload: drop zone, thumbnails, progress ----------
  const zone = $('[data-dropzone]');
  if (zone) {
    const form = zone.closest('form');
    const input = $('input[type="file"]', zone);
    const thumbs = $('[data-thumbs]', form);
    const summary = $('[data-dz-summary]', form);
    const maxBytes = Number(zone.dataset.maxMb) * 1048576;
    let files = [];
    let urls = [];

    const sync = () => {
      // Put the (sorted, filtered) list back into the input so a normal submit sends it too.
      const dt = new DataTransfer();
      files.forEach((f) => dt.items.add(f));
      input.files = dt.files;
    };
    const render = () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls = [];
      thumbs.replaceChildren(...files.map((f, i) => {
        const li = document.createElement('li');
        if (f.size > maxBytes) li.className = 'too-big';
        const img = document.createElement('img');
        const u = URL.createObjectURL(f);
        urls.push(u);
        img.src = u; img.alt = ''; img.loading = 'lazy';
        const n = document.createElement('b'); n.textContent = i + 1;
        const name = document.createElement('small'); name.textContent = f.name;
        const rm = document.createElement('button');
        rm.type = 'button'; rm.className = 'thumb-rm'; rm.setAttribute('aria-label', `Remove ${f.name}`); rm.textContent = '×';
        rm.addEventListener('click', () => { files.splice(i, 1); sync(); render(); });
        li.append(img, n, name, rm);
        return li;
      }));
      const total = files.reduce((a, f) => a + f.size, 0);
      const big = files.filter((f) => f.size > maxBytes).length;
      summary.hidden = !files.length;
      summary.innerHTML = '';
      if (files.length) {
        const p = document.createElement('span');
        p.textContent = `${files.length} page${files.length === 1 ? '' : 's'} · ${mb(total)}`;
        const clear = document.createElement('button');
        clear.type = 'button'; clear.className = 'link'; clear.textContent = 'Clear';
        clear.addEventListener('click', () => { files = []; sync(); render(); });
        summary.append(p);
        if (big) {
          const w = document.createElement('em');
          w.textContent = `${big} file${big === 1 ? ' is' : 's are'} over ${zone.dataset.maxMb} MB and will be rejected`;
          summary.append(w);
        }
        summary.append(clear);
      }
      zone.classList.toggle('has-files', files.length > 0);
    };
    const take = (list) => {
      const imgs = [...list].filter((f) => f.type.startsWith('image/'));
      const seen = new Set(files.map((f) => `${f.name}:${f.size}`));
      files = [...files, ...imgs.filter((f) => !seen.has(`${f.name}:${f.size}`))].sort(byName);
      sync();
      render();
    };
    input.addEventListener('change', () => take(input.files));
    ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); }));
    ['dragleave', 'dragend'].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove('over')));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('over');
      take(e.dataTransfer.files);
    });

    // Submit with a progress bar instead of a frozen page.
    const prog = $('[data-progress]', form);
    const bar = $('.progress-track i', prog);
    const label = $('p', prog);
    const btn = $('.form-foot .btn', form);
    let uploading = false;
    form.addEventListener('submit', (e) => {
      if (!files.length) return; // let the browser show "please select a file"
      e.preventDefault();
      if (files.some((f) => f.size > maxBytes)) {
        label.textContent = `Remove the files over ${zone.dataset.maxMb} MB first.`;
        prog.hidden = false; prog.classList.add('bad');
        return;
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', form.action);
      xhr.setRequestHeader('Accept', 'application/json');
      prog.hidden = false; prog.classList.remove('bad', 'busy');
      btn.disabled = true;
      bar.style.width = '0%';
      label.textContent = 'Sending pages…';
      xhr.upload.addEventListener('progress', (ev) => {
        if (!ev.lengthComputable) return;
        const pct = Math.round((ev.loaded / ev.total) * 100);
        bar.style.width = `${pct * 0.6}%`;
        label.textContent = `Sending pages to the server… ${pct}%`;
      });
      xhr.upload.addEventListener('load', () => {
        prog.classList.add('busy');
        bar.style.width = '80%';
        label.textContent = `Storing ${files.length} pages. Large chapters take a minute; keep this tab open.`;
      });
      xhr.addEventListener('load', () => {
        uploading = false;
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
        if (xhr.status < 400 && data.ok) {
          prog.classList.remove('busy');
          bar.style.width = '100%';
          label.textContent = `Done: ${data.pages} pages uploaded.`;
          setTimeout(() => { location.href = data.redirect; }, 500);
          return;
        }
        prog.classList.remove('busy'); prog.classList.add('bad');
        label.textContent = data.error || `Upload failed (HTTP ${xhr.status}).`;
        btn.disabled = false;
      });
      xhr.addEventListener('error', () => {
        uploading = false;
        prog.classList.remove('busy'); prog.classList.add('bad');
        label.textContent = 'Connection lost during the upload. Check your network and try again.';
        btn.disabled = false;
      });
      uploading = true;
      xhr.send(new FormData(form));
    });
    window.addEventListener('beforeunload', (e) => { if (uploading) e.preventDefault(); });
  }
})();
