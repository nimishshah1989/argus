/* Uptimo website. Plain script, no libraries. */
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );

  /* Where the interest form sends details. Empty = preview: nothing is sent. */
  // Live site: the form posts to its own address (infra/website). Anywhere else (previews) nothing is sent.
  const FORM_ENDPOINT = location.hostname === 'uptimo.parallaxindia.com' ? '/api/interest' : '';

  /* ---------- nav ---------- */
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- hero: the plant floor ---------- */
  const floor = $('#floor');
  const cols = [0.5, 2.15, 3.8, 5.45];
  const rows = [0.5, 2.05, 3.6];
  const names = [
    ['VC-05', 'VC-06', 'VC-07', 'HC-01'],
    ['HC-02', 'TC-04', 'TC-05', 'GR-01'],
    ['PR-01', 'PR-02', 'PR-03', 'WS-01'],
  ];
  const heights = [0.5, 0.62, 0.55, 0.7, 0.52, 0.6];
  const machines = {};
  rows.forEach((y, r) =>
    cols.forEach((x, c) => {
      const el = document.createElement('div');
      el.className = 'm';
      el.style.left = `calc(var(--u)*${x})`;
      el.style.top = `calc(var(--u)*${y})`;
      el.style.setProperty('--hh', heights[(r * 3 + c) % heights.length]);
      el.innerHTML = '<i class="f"></i><i class="s"></i><i class="t"></i><i class="l"></i>';
      machines[names[r][c]] = el;
      floor.append(el);
    }),
  );

  const runs = [
    {
      m: 'VC-07',
      p: 'Coolant not reaching the spindle',
      who: 'Ravi M.',
      ref: 'BD-0558',
      ack: [2, 10],
      res: [38, 20],
      down: 38,
    },
    {
      m: 'PR-03',
      p: 'Hydraulic oil leak',
      who: 'Imran S.',
      ref: 'BD-0559',
      ack: [3, 45],
      res: [52, 5],
      down: 52,
    },
    {
      m: 'HC-02',
      p: 'Pallet changer stuck',
      who: 'Kiran P.',
      ref: 'BD-0560',
      ack: [1, 30],
      res: [24, 40],
      down: 25,
    },
  ];
  const T = {
    ticket: $('#ticket'),
    state: $('#t-state'),
    ref: $('#t-ref'),
    mach: $('#t-machine'),
    prob: $('#t-problem'),
    ack: $('#t-ack'),
    res: $('#t-res'),
    owner: $('#t-owner'),
    trace: $('#trace-path'),
    svg: $('#trace'),
    plant: $('#plant'),
  };
  const mmss = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const setState = (cls, word) => {
    T.state.className = `state ${cls}`;
    T.state.innerHTML = `<i></i><b>${word}</b>`;
  };

  function drawTrace(m) {
    const p = T.plant.getBoundingClientRect();
    const a = $('.t', m).getBoundingClientRect();
    const b = T.ticket.getBoundingClientRect();
    const x1 = a.left + a.width / 2 - p.left,
      y1 = a.top + a.height / 2 - p.top;
    const x2 = b.left - p.left,
      y2 = b.top + 34 - p.top;
    T.trace.setAttribute('d', `M${x1},${y1} C${x1},${y1 - 80} ${x2 - 90},${y2} ${x2 - 6},${y2}`);
  }

  let runIdx = 0,
    timers = [],
    clockRaf = 0,
    playing = false;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  function stopAll() {
    timers.forEach(clearTimeout);
    timers = [];
    cancelAnimationFrame(clockRaf);
  }

  function clock(el, target, ms, done) {
    const t0 = performance.now(),
      total = target[0] * 60 + target[1];
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      el.textContent = mmss(total * k);
      if (k < 1) clockRaf = requestAnimationFrame(tick);
      else if (done) done();
    };
    clockRaf = requestAnimationFrame(tick);
  }

  function frame(run) {
    /* draw one still state: used for reduced motion */
    const m = machines[run.m];
    m.classList.add('stop');
    T.ref.textContent = run.ref;
    T.mach.textContent = run.m;
    T.prob.textContent = run.p;
    setState('state-stop', 'Stopped');
    T.ack.textContent = mmss(run.ack[0] * 60 + run.ack[1]);
    T.res.textContent = '12:40';
    T.owner.innerHTML = `<span class="av">${run.who[0]}</span>${esc(run.who)} took it. Work started.`;
    T.ticket.classList.add('on');
    requestAnimationFrame(() => {
      drawTrace(m);
      T.trace.classList.add('on');
    });
  }

  function play() {
    if (playing) return;
    playing = true;
    const run = runs[runIdx % runs.length];
    runIdx++;
    const m = machines[run.m];
    Object.values(machines).forEach((x) => x.classList.remove('fixed'));
    T.ref.textContent = run.ref;
    T.mach.textContent = run.m;
    T.prob.textContent = run.p;
    T.ack.textContent = '00:00';
    T.res.textContent = '00:00';
    $$('.ticket-clocks div').forEach((d) => d.classList.remove('done'));
    setState('state-stop', 'Stopped');
    T.owner.textContent = 'Waiting for someone to take it';
    later(() => m.classList.add('stop'), 300);
    later(() => {
      T.ticket.classList.add('on');
      drawTrace(m);
      T.trace.classList.add('on');
      clock(T.ack, run.ack, 2200, () => {
        $('.ticket-clocks div').classList.add('done');
        T.owner.innerHTML = `<span class="av">${run.who[0]}</span>${esc(run.who)} took it. Work started.`;
        setState('state-work', 'In progress');
        m.classList.remove('stop');
        m.classList.add('work');
        T.trace.classList.remove('on');
        clock(T.res, run.res, 3600, () => {
          $$('.ticket-clocks div')[1].classList.add('done');
          setState('state-fixed', 'Fixed');
          m.classList.remove('work');
          m.classList.add('fixed');
          T.owner.innerHTML = `Production confirmed it runs. ${run.down} min added to today's downtime.`;
          later(() => {
            T.ticket.classList.remove('on');
          }, 3200);
          later(() => {
            playing = false;
            if (heroVisible) play();
          }, 4600);
        });
      });
    }, 1300);
  }

  let heroVisible = false;
  function resetHero() {
    stopAll();
    playing = false;
    Object.values(machines).forEach((m) => m.classList.remove('stop', 'work', 'fixed'));
    T.ticket.classList.remove('on');
    T.trace.classList.remove('on');
  }
  const heroObs = new IntersectionObserver(
    ([e]) => {
      heroVisible = e.isIntersecting;
      if (reduce.matches) {
        resetHero();
        frame(runs[0]);
        return;
      }
      if (heroVisible && !document.hidden) play();
      else {
        resetHero();
      }
    },
    { threshold: 0.25 },
  );
  heroObs.observe(T.plant);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetHero();
    else if (heroVisible && !reduce.matches) play();
  });
  addEventListener('resize', () => {
    const m = $('.m.stop', floor);
    if (m && T.trace.classList.contains('on')) drawTrace(m);
  });

  /* ---------- where the money leaks: the story floor ---------- */
  const sfloor = $('#sfloor');
  const sm = {};
  rows.forEach((y, r) =>
    cols.forEach((x, c) => {
      const n = names[r][c];
      const el = document.createElement('div');
      el.className = n === 'WS-01' ? 'm rack' : 'm';
      el.style.left = `calc(var(--u)*${x})`;
      el.style.top = `calc(var(--u)*${y})`;
      el.style.setProperty('--hh', n === 'WS-01' ? 0.32 : heights[(r * 3 + c) % heights.length]);
      el.innerHTML =
        '<i class="f"></i><i class="s"></i><i class="t"></i>' +
        (n === 'WS-01' ? '' : '<i class="l"></i><i class="b"></i>');
      sm[n] = el;
      sfloor.append(el);
    }),
  );
  /* hours lost per machine for the "blind spots" scene (sample) */
  const lost = {
    'VC-05': 0.3,
    'VC-06': 0.45,
    'VC-07': 0.55,
    'HC-01': 0.35,
    'HC-02': 0.6,
    'TC-04': 0.4,
    'TC-05': 0.5,
    'GR-01': 0.3,
    'PR-01': 0.35,
    'PR-02': 0.42,
    'PR-03': 1.25,
  };
  Object.entries(lost).forEach(([n, v]) => sm[n].style.setProperty('--bh', v));

  /* each scene: which machine, what it looks like, the loss, and how it closes */
  const leaks = {
    wait: {
      m: 'VC-07',
      cls: 'stop',
      loss: 'VC-07 stopped · nobody told',
      fix: 'Reported · owner and clock',
    },
    repeat: {
      m: 'HC-02',
      cls: 'stop',
      loss: 'Same fault, third time',
      fix: 'Last fix shown on the machine',
    },
    pm: {
      m: 'TC-05',
      cls: 'work',
      loss: 'Maintenance skipped again',
      fix: 'Date agreed with production',
    },
    part: { m: 'WS-01', cls: 'hot', loss: 'Repair waiting for a part', fix: 'At minimum, flagged' },
    warranty: {
      m: 'GR-01',
      cls: 'hot',
      loss: 'Paid for a covered repair',
      fix: 'Warranty reminder in time',
    },
    cost: {
      m: 'PR-03',
      cls: 'worst',
      loss: 'Which machine costs most?',
      fix: 'Most hours lost, counted',
      bar: true,
    },
  };
  const pin = $('#pin'),
    pinLoss = $('#pin-loss'),
    pinFix = $('#pin-fix'),
    stageIn = $('.stage-in');
  let curLeak = '',
    closeT = 0;
  function placePin() {
    const L = leaks[curLeak];
    if (!L) return;
    const s = stageIn.getBoundingClientRect(),
      t = $(L.bar ? '.b' : '.t', sm[L.m]).getBoundingClientRect();
    pin.style.left = `${Math.max(8, Math.min(s.width - pin.offsetWidth - 8, t.left + t.width / 2 - s.left - pin.offsetWidth / 2))}px`;
    pin.style.top = `${Math.max(8, t.top - s.top - pin.offsetHeight - (L.bar ? 14 : 26))}px`;
  }
  function showLeak(k, i) {
    if (k === curLeak) return;
    curLeak = k;
    clearTimeout(closeT);
    const L = leaks[k];
    Object.values(sm).forEach((m) =>
      m.classList.remove('stop', 'work', 'fixed', 'hot', 'worst', 'focus'),
    );
    sfloor.className = `floor sfloor s-${k}`;
    sm[L.m].classList.add(L.cls, 'focus');
    pinLoss.textContent = L.loss;
    pinFix.textContent = L.fix;
    pin.classList.remove('closed');
    pin.classList.add('on');
    $$('#dots li').forEach((d, j) => d.classList.toggle('on', j === i));
    const sc = scenes[i];
    if (sc)
      $('#stage-cap').textContent =
        `${$('.kick', sc).textContent.slice(0, 2)} · ${$('h3', sc).textContent}`;
    placePin();
    if (L.bar) setTimeout(placePin, 800);
    const close = () => {
      pin.classList.add('closed');
      if (L.cls === 'stop' || L.cls === 'work' || L.cls === 'hot') {
        sm[L.m].classList.remove('stop', 'work', 'hot');
        sm[L.m].classList.add('fixed');
      }
    };
    if (reduce.matches) close();
    else closeT = setTimeout(close, 1800);
  }
  const scenes = $$('.scene');
  const sceneObs = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          const i = scenes.indexOf(e.target);
          scenes.forEach((x) => x.classList.toggle('on', x === e.target));
          showLeak(e.target.dataset.s, i);
        }
      }),
    {
      rootMargin: matchMedia('(max-width:900px)').matches
        ? '-45% 0px -40% 0px'
        : '-40% 0px -45% 0px',
    },
  );
  scenes.forEach((s) => sceneObs.observe(s));
  showLeak('wait', 0);
  addEventListener('resize', placePin);

  /* ---------- the operator's voice (floor app) ---------- */
  const lines = {
    gu: ['gu', 'VC-07 માં સ્પિન્ડલ સુધી કૂલન્ટ નથી પહોંચતું, મશીન બંધ છે'],
    hi: ['hi', 'VC-07 में स्पिंडल तक कूलेंट नहीं पहुँच रहा, मशीन बंद है'],
    en: ['en', 'VC-07 coolant is not reaching the spindle, the machine has stopped'],
  };
  const said = $('#said-line');
  $('#lang-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('#lang-tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
    const [l, t] = lines[b.dataset.lang];
    said.lang = l;
    said.textContent = t;
  });
  segKeys($('#lang-tabs'));

  /* ---------- SOS ---------- */
  const sosBtn = $('#sos-btn'),
    ring = $('#sos-ring'),
    sosState = $('#sos-state');
  let holdRaf = 0,
    holdStart = 0,
    sosDone = 0;
  const RING = 339.3,
    HOLD = 3000;
  function holdTick(now) {
    const k = Math.min(1, (now - holdStart) / HOLD);
    ring.style.strokeDashoffset = RING * (1 - k);
    if (k < 1) holdRaf = requestAnimationFrame(holdTick);
    else fire();
  }
  function startHold(e) {
    if (e) e.preventDefault();
    if (holdStart) return;
    clearTimeout(sosDone);
    sosBtn.classList.add('holding');
    $('span', sosBtn).textContent = 'Hold';
    sosState.textContent = 'Keep holding…';
    holdStart = performance.now();
    holdRaf = requestAnimationFrame(holdTick);
  }
  function endHold() {
    if (!holdStart) return;
    cancelAnimationFrame(holdRaf);
    holdStart = 0;
    sosBtn.classList.remove('holding');
    ring.style.strokeDashoffset = RING;
    sosState.textContent = 'Press and hold to try it.';
  }
  function fire() {
    holdStart = 0;
    sosBtn.classList.remove('holding');
    $('span', sosBtn).textContent = 'Sent';
    sosState.textContent =
      'Sent: phones alarm, the wall board turns red with the place, and it asks again every minute until someone answers.';
    sosDone = setTimeout(() => {
      $('span', sosBtn).textContent = 'Hold';
      ring.style.strokeDashoffset = RING;
      sosState.textContent = 'Press and hold to try it.';
    }, 15000);
  }
  sosBtn.addEventListener('pointerdown', startHold);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) =>
    sosBtn.addEventListener(t, endHold),
  );
  sosBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  sosBtn.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) startHold(e);
  });
  sosBtn.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') endHold();
  });
  sosBtn.addEventListener('click', (e) => e.preventDefault());

  /* ---------- your numbers (start blank) ---------- */
  const inr = (n) => {
    if (n >= 1e7)
      return `₹ ${(n / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} crore`;
    if (n >= 1e5)
      return `₹ ${(n / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 })} lakh`;
    return `₹ ${Math.round(n).toLocaleString('en-IN')}`;
  };
  function cost() {
    const v = (id) => {
      const x = parseFloat($('#' + id).value);
      return x > 0 ? x : 0;
    };
    const b = v('n-b'),
      h = v('n-h'),
      r = v('n-r'),
      m = v('n-m');
    const hrs = b * 12 * h;
    $('#cost-hrs-all').textContent = hrs ? `${Math.round(hrs).toLocaleString('en-IN')} h` : '—';
    $('#cost-year').textContent = hrs && r ? inr(hrs * r) : '—';
    const backHrs = Math.min(hrs, (b * 12 * m) / 60);
    $('#cost-back').textContent = backHrs && r ? inr(backHrs * r) : '—';
  }
  $('#nums').addEventListener('input', cost);
  cost();
  $('#n-example').addEventListener('click', () => {
    [
      ['n-b', 40],
      ['n-h', 1.5],
      ['n-r', 5000],
      ['n-m', ''],
    ].forEach(([id, v]) => {
      $('#' + id).value = v;
    });
    $('#n-ex-note').hidden = false;
    cost();
    $('#n-b').focus();
  });

  /* ---------- where it is going (six plans approved by Nimish 29 Dec; always Planned, no dates) ---------- */
  const ahead = [
    [
      'Machines that report themselves',
      'Signals from the machine record a stop, its length and its cycle count, with nobody typing.',
    ],
    [
      'Production beside downtime',
      'Output against plan, and how well each machine is used, next to the reason it was lost.',
    ],
    [
      'Warning before failure',
      'Vibration, temperature, current and past faults show a machine starting to go wrong.',
    ],
    [
      'The true cost of each machine',
      'Repairs, spares, contracts, energy and lost hours in one figure, for repair or replace.',
    ],
    ['Energy per part', 'Where power goes when nothing is being made.'],
    ['All plants on one page', 'Compare sites, and carry a fix from one to the rest.'],
  ];
  $('#ahead-list').innerHTML = ahead
    .map(([n, d]) => `<li><span class="tag tag-plan">Planned</span><b>${n}</b><p>${d}</p></li>`)
    .join('');

  /* ---------- everything it does today (folded) ---------- */
  const feat = [
    [
      'On the floor',
      [
        'Breakdown report in three steps; say what is wrong in Gujarati, Hindi or English',
        'Shared line phone asks “Who is using this phone?”',
        'Operator confirms the fix, or says it is not fixed',
        'SOS emergency button',
        'Company chat on the machine and the ticket',
      ],
    ],
    [
      'Maintenance',
      [
        'Owner, response and repair clocks; who is told next if nobody takes it',
        'Maintenance desk and wall board',
        'Planned maintenance: dates agreed with production, checklists at the machine',
        'Spares stock and minimums; SAP stock file in, consumption file out',
        'Service contract (AMC), warranty, legal test and calibration reminders',
        'Manpower planner',
      ],
    ],
    [
      'Heads and owners',
      [
        'Which faults cost most hours, how they were fixed before, machine against machine',
        'A home page for each role',
        'Monthly and annual reports as PDF; every list downloads to Excel',
        'Audit pack in PDF and Excel, ready to support your ISO 9001 or IATF 16949 audit',
        'Setup from Excel templates',
      ],
    ],
    [
      'In testing',
      ['AI suggests likely causes; a person always confirms', "Reporting from workers' own phones"],
    ],
  ];
  $('#feat').innerHTML = feat
    .map(([h, xs]) => `<div><h4>${h}</h4><ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul></div>`)
    .join('');

  /* arrow keys move between tabs in a tab list */
  function segKeys(list, vertical) {
    list.addEventListener('keydown', (e) => {
      const keys = vertical
        ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
        : ['ArrowLeft', 'ArrowRight'];
      if (!keys.includes(e.key)) return;
      const bs = $$('button', list),
        i = bs.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const n = bs[(i + (/Right|Down/.test(e.key) ? 1 : -1) + bs.length) % bs.length];
      n.focus();
      n.click();
    });
  }

  /* ---------- interest form ---------- */
  const form = $('#int-form'),
    err = $('#f-err');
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
}
/* a link to a folded question opens it */
addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const d = document.getElementById(a.getAttribute('href').slice(1));
  if (d && d.tagName === 'DETAILS') d.open = true;
});
