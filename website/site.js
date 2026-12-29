/* Uptimo website. Plain script, no libraries. Spec: brief/DESIGN-WEB.md section 7.
   Default HTML is the finished, readable state; this script only adds motion and controls. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOLD = 2800; // --step-hold
  // Live site: the form posts to its own address (infra/website). Anywhere else (previews) nothing is sent.
  const FORM_ENDPOINT = location.hostname === 'uptimo.parallaxindia.com' ? '/api/interest' : '';

  /* run fn once when el is 40% in view; returns nothing */
  function whenSeen(el, fn) {
    if (!('IntersectionObserver' in window)) return fn();
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          fn();
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
  }
  /* a timer that pauses while the tab is hidden */
  const timers = new Set();
  function later(fn, ms) {
    const t = { fn, left: ms, start: Date.now(), id: 0 };
    t.id = setTimeout(() => (timers.delete(t), fn()), ms);
    timers.add(t);
    return t;
  }
  function cancel(t) {
    if (t) clearTimeout(t.id), timers.delete(t);
  }
  document.addEventListener('visibilitychange', () => {
    timers.forEach((t) => {
      if (document.hidden) {
        clearTimeout(t.id);
        t.left -= Date.now() - t.start;
      } else {
        t.start = Date.now();
        t.id = setTimeout(() => (timers.delete(t), t.fn()), Math.max(0, t.left));
      }
    });
  });

  /* ---------- header ---------- */
  const header = $('.site-header');
  if (header) {
    const onScroll = () => header.classList.toggle('scrolled', scrollY > 8);
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  // a menu whose links are all switched off is hidden
  $$('[data-group]').forEach((g) => {
    if (!$$('a[data-page]', g).some((a) => !a.hidden)) g.hidden = true;
  });
  // current page
  const here = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
  $$('a[data-page="' + here + '"]').forEach((a) => {
    a.setAttribute('aria-current', 'page');
    a.closest('.nav-group')?.classList.add('current');
  });

  const groups = $$('.nav-group');
  function closeMenus(except) {
    groups.forEach((g) => {
      if (g === except) return;
      g.classList.remove('open');
      $('.nav-btn', g)?.setAttribute('aria-expanded', 'false');
    });
  }
  groups.forEach((g) => {
    const btn = $('.nav-btn', g);
    if (!btn) return;
    btn.addEventListener('click', () => {
      const open = !g.classList.contains('open');
      closeMenus(g);
      g.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      if (open) $('.menu a:not([hidden])', g)?.focus({ preventScroll: true });
    });
    g.addEventListener('keydown', (e) => {
      const links = $$('.menu a:not([hidden])', g);
      const i = links.indexOf(document.activeElement);
      if (e.key === 'Escape' && g.classList.contains('open')) {
        closeMenus();
        btn.focus();
      } else if (i > -1 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        links[(i + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
      }
    });
    g.addEventListener('focusout', (e) => {
      if (!g.contains(e.relatedTarget)) closeMenus();
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-group')) closeMenus();
  });

  /* phone menu sheet */
  const sheet = $('#sheet'),
    toggle = $('.menu-toggle');
  if (sheet && toggle) {
    const close = () => {
      sheet.classList.remove('open');
      sheet.hidden = true;
      document.body.classList.remove('locked');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    };
    toggle.addEventListener('click', () => {
      sheet.hidden = false;
      // focus only once the sheet is visible: a visibility:hidden button cannot take focus
      requestAnimationFrame(() => {
        sheet.classList.add('open');
        $('.sheet-close', sheet).focus();
      });
      document.body.classList.add('locked');
      toggle.setAttribute('aria-expanded', 'true');
    });
    $('.sheet-close', sheet).addEventListener('click', close);
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet || e.target.closest('.sheet-body a, .sheet-foot a')) {
        if (e.target.closest('a')) {
          sheet.classList.remove('open');
          sheet.hidden = true;
          document.body.classList.remove('locked');
          toggle.setAttribute('aria-expanded', 'false');
        } else close();
      }
    });
    sheet.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return close();
      if (e.key !== 'Tab') return;
      const f = $$('a:not([hidden]), button', sheet).filter((x) => x.offsetParent);
      const first = f[0],
        last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    });
  }

  /* ---------- lightbox: every screen frame opens the whole screen ---------- */
  let lb;
  function lightbox(img, note) {
    if (!lb) {
      lb = document.createElement('dialog');
      lb.className = 'lightbox';
      lb.innerHTML =
        '<div class="lb-bar"><span></span><button class="lb-close" type="button" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><img alt="">';
      document.body.append(lb);
      $('.lb-close', lb).addEventListener('click', () => lb.close());
      lb.addEventListener('click', (e) => e.target === lb && lb.close());
    }
    const big = $('img', lb);
    big.src = img.dataset.full || img.currentSrc || img.src;
    big.alt = img.alt;
    big.className = img.closest('.frame-phone') ? 'is-phone' : '';
    const wide = !big.className && matchMedia('(max-width: 599px)').matches;
    $('.lb-bar span', lb).textContent = wide ? 'Scroll to see the whole screen. ' + note : note;
    lb.showModal();
    lb.scrollTo(0, 0);
  }
  const NOTE = 'Screen from Demo Precision Works, an invented plant. Names and figures are made up.';
  document.addEventListener('click', (e) => {
    const f = e.target.closest('button.frame');
    if (!f) return;
    const img = $$('img', f).find((i) => i.classList.contains('on')) || $('img', f);
    if (img) lightbox(img, NOTE);
  });

  /* ---------- hotspot sequences: <figure data-spots> with .hotspot and an .legend ---------- */
  $$('[data-spots]').forEach((fig) => {
    const spots = $$('.hotspot', fig),
      items = $$('.legend li', fig),
      layer = $('.spots', fig),
      legend = $('.legend', fig);
    if (!spots.length) return;
    const rest = () => {
      spots.forEach((s) => s.classList.remove('on'));
      items.forEach((s) => s.classList.remove('on'));
      layer?.classList.add('rest');
      legend?.classList.remove('playing');
    };
    rest();
    if (reduce) return;
    whenSeen(fig, () => {
      layer?.classList.remove('rest');
      legend?.classList.add('playing');
      spots.forEach((s, i) => {
        later(() => {
          spots.forEach((x, j) => x.classList.toggle('on', i === j));
          items.forEach((x, j) => x.classList.toggle('on', i === j));
        }, i * HOLD);
      });
      later(rest, spots.length * HOLD);
    });
  });

  /* ---------- tabs: [data-tabs] (role switcher) and [data-tour] (step-through) ---------- */
  function setupTabs(root, auto) {
    const tabs = $$('[role=tab]', root);
    const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
    const clock = $('.clock', root),
      pause = $('.tour-pause', root);
    let cur = 0,
      timer = null,
      playing = false;
    function show(i, focus) {
      cur = i;
      tabs.forEach((t, j) => {
        t.setAttribute('aria-selected', String(i === j));
        t.tabIndex = i === j ? 0 : -1;
        panels[j].hidden = i !== j;
      });
      // load this step's and the next step's screens now, so a frame is never shown empty
      [panels[i], panels[i + 1]].forEach((p) => p && $$('img[loading=lazy]', p).forEach((im) => (im.loading = 'eager')));
      if (focus) tabs[i].focus();
      // keep the active tab visible inside its own row; never scroll the page
      const list = tabs[i].parentElement;
      if (list.scrollWidth > list.clientWidth)
        list.scrollTo({ left: tabs[i].offsetLeft - list.offsetLeft - 16, behavior: reduce ? 'auto' : 'smooth' });
      if (!playing) label();
      if (clock) {
        $('b', clock).textContent = tabs[i].dataset.clock || '';
        clock.dataset.s = tabs[i].dataset.clockState || '';
      }
    }
    // after the last step the button offers a replay
    const label = () => pause && (pause.textContent = playing ? 'Pause' : cur >= tabs.length - 1 ? 'Replay' : 'Play');
    function stop() {
      cancel(timer);
      playing = false;
      label();
    }
    function step() {
      if (cur >= tabs.length - 1) return stop();
      show(cur + 1);
      timer = later(step, HOLD + 400);
    }
    function play() {
      playing = true;
      label();
      if (cur >= tabs.length - 1) show(0);
      timer = later(step, HOLD + 400);
    }
    tabs.forEach((t, i) =>
      t.addEventListener('click', () => {
        stop();
        show(i);
      }),
    );
    root.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      let n = null;
      if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') n = 0;
      if (e.key === 'End') n = tabs.length - 1;
      if (n === null) return;
      e.preventDefault();
      stop();
      show(n, true);
    });
    $('.tour-prev', root)?.addEventListener('click', () => (stop(), show(Math.max(0, cur - 1))));
    $('.tour-next', root)?.addEventListener('click', () =>
      (stop(), show(Math.min(tabs.length - 1, cur + 1))),
    );
    pause?.addEventListener('click', () => (playing ? stop() : play()));
    show(0);
    // auto-play only where every step keeps one stage height; on narrower screens steps differ in height and would move the page
    if (auto && !reduce && matchMedia('(min-width: 1024px)').matches) {
      // hold the stage at its tallest step, so content below never moves between steps
      const stage = $('.tour-stage', root);
      const wide = matchMedia('(min-width: 1024px)');
      const fit = () => {
        stage.style.minHeight = '';
        if (!wide.matches) return;
        const shown = panels.map((p) => p.hidden);
        let tallest = 0;
        panels.forEach((p, j) => {
          panels.forEach((q, k) => (q.hidden = k !== j));
          tallest = Math.max(tallest, stage.offsetHeight);
        });
        panels.forEach((p, j) => (p.hidden = shown[j]));
        stage.style.minHeight = tallest + 'px';
      };
      if (stage) {
        fit();
        addEventListener('resize', fit);
        document.fonts?.ready.then(fit);
      }
      whenSeen(root, play);
      root.addEventListener('pointerenter', () => playing && stop());
      root.addEventListener('focusin', (e) => e.target !== pause && playing && stop());
    }
  }
  $$('[data-tabs]').forEach((r) => setupTabs(r, false));
  $$('[data-tour]').forEach((r) => setupTabs(r, true));
  // a tab row fades at its right edge only when it really scrolls sideways (site.css: .is-scrollable)
  const tabRows = $$('.tour-tabs, .role-tabs');
  const markScroll = () => tabRows.forEach((el) => el.classList.toggle('is-scrollable', el.scrollWidth > el.clientWidth + 1));
  markScroll();
  addEventListener('resize', markScroll);
  document.fonts?.ready.then(markScroll);

  /* ---------- hero: phone report, Desk lights up, chips move along the rail ---------- */
  $$('[data-hero]').forEach((hero) => {
    const beats = $$('.rail li', hero),
      replay = $('.replay', hero),
      rail = $('.rail', hero);
    const stacks = $$('.stack', hero);
    function frame(n) {
      beats.forEach((b, i) => b.classList.toggle('on', i === n));
      stacks.forEach((s) => {
        const imgs = $$('img', s);
        const want = Number(beats[n]?.dataset[s.dataset.key] ?? imgs.length - 1);
        imgs.forEach((im, i) => im.classList.toggle('on', i === want));
        // the frame bar names the screen on show (Desk, Live board, Chat)
        const bar = s.parentElement.querySelector('.bar-label'),
          lbl = imgs[want]?.dataset.bar;
        if (bar && lbl) bar.textContent = lbl;
      });
    }
    function end() {
      rail.classList.remove('playing');
      beats.forEach((b) => b.classList.remove('on'));
      frame(beats.length - 1);
      beats[beats.length - 1].classList.remove('on');
    }
    function run() {
      rail.classList.add('playing');
      beats.forEach((_, i) => later(() => frame(i), i * 1600));
      later(end, beats.length * 1600 + 800);
    }
    end();
    if (!reduce) whenSeen(hero, run);
    replay?.addEventListener('click', () => (reduce ? end() : run()));
  });

  /* ---------- who-did-what strip: rows write in once, one after another ---------- */
  $$('[data-write]').forEach((list) => {
    if (reduce) return;
    list.classList.add('wait');
    whenSeen(list, () => {
      const rows = $$('li', list);
      list.classList.remove('wait');
      rows.forEach((r) => {
        r.style.opacity = '0';
        r.style.transform = 'translateX(-8px)';
      });
      rows.forEach((r, i) =>
        later(() => {
          r.style.opacity = '';
          r.style.transform = '';
        }, 240 + i * 400),
      );
    });
  });

  /* ---------- calculator: the reader's own arithmetic ---------- */
  const calc = $('#calc');
  if (calc) {
    const num = (id) => Number(($('#' + id).value || '').replace(/[^\d.]/g, ''));
    const inr = (n) => Math.round(n).toLocaleString('en-IN');
    const upd = () => {
      const m = num('c-m'),
        h = num('c-h'),
        r = num('c-r');
      const ok = m > 0 && h > 0 && r > 0;
      const hours = m * h * 52;
      $('#c-hours').textContent = ok ? inr(hours) : '—';
      $('#c-money').textContent = ok ? '₹ ' + inr(hours * r) : '₹ —';
      $$('#c-hours, #c-money').forEach((d) => d.classList.toggle('empty', !ok));
      $('#c-empty').hidden = ok;
    };
    calc.addEventListener('input', upd);
    upd();
  }

  /* ---------- interest form (unchanged logic) ---------- */
  const form = $('#int-form'),
    err = $('#f-err');
  if (form)
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = (id) => $('#' + id);
      [f('f-name'), f('f-company'), f('f-phone'), f('f-email')].forEach((x) =>
        x.removeAttribute('aria-invalid'),
      );
      const miss = [];
      if (!f('f-name').value.trim()) {
        miss.push('your name');
        f('f-name').setAttribute('aria-invalid', true);
      }
      if (!f('f-company').value.trim()) {
        miss.push('your company');
        f('f-company').setAttribute('aria-invalid', true);
      }
      const phone = f('f-phone').value.trim(),
        email = f('f-email').value.trim();
      if (!phone) {
        miss.push('a phone or WhatsApp number');
        f('f-phone').setAttribute('aria-invalid', true);
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        err.textContent = 'That email address looks incomplete. Check it, or leave it blank.';
        f('f-email').setAttribute('aria-invalid', true);
        f('f-email').focus();
        return;
      }
      if (phone && phone.replace(/\D/g, '').length < 10) {
        err.textContent = 'Phone numbers need at least 10 digits.';
        f('f-phone').setAttribute('aria-invalid', true);
        f('f-phone').focus();
        return;
      }
      if (miss.length) {
        err.textContent = `Please add ${miss.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
        $('[aria-invalid=true]', form).focus();
        return;
      }
      err.textContent = '';
      const btn = $('#f-send');
      btn.disabled = true;
      btn.textContent = 'Sending…';
      const data = Object.fromEntries(new FormData(form));
      let sent = false;
      if (FORM_ENDPOINT) {
        try {
          const r = await fetch(FORM_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(data),
          });
          sent = r.ok;
          if (!sent) throw new Error(r.status);
        } catch {
          err.textContent = 'That did not go through. Check your connection and try again.';
          btn.disabled = false;
          btn.textContent = 'Book a demo';
          return;
        }
      }
      $('#f-done-p').textContent = sent
        ? 'Your details reached us.'
        : 'This is a preview, so nothing was sent yet.';
      $('#f-done').hidden = false;
      form.reset();
      btn.disabled = false;
      btn.textContent = 'Book a demo';
    });

  /* a link to a folded question opens it */
  addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const d = document.getElementById(a.getAttribute('href').slice(1));
    if (d && d.tagName === 'DETAILS') d.open = true;
  });

  /* film: nothing loads until the play button is pressed; then the video replaces the poster */
  $$('[data-film]').forEach((fig) => {
    const btn = $('.film-play', fig),
      tpl = $('template', fig);
    btn?.addEventListener('click', () => {
      const v = tpl.content.firstElementChild.cloneNode(true);
      btn.replaceWith(v);
      v.focus();
      v.play().catch(() => {}); // a blocked play still leaves the controls to press
    });
  });
})();
