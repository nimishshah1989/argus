(function () {
  var top = document.getElementById('top');
  addEventListener(
    'scroll',
    function () {
      top.classList.toggle('scrolled', scrollY > 8);
    },
    { passive: true },
  );
  var mb = document.querySelector('.menu-btn'),
    nav = document.getElementById('nav');
  mb.addEventListener('click', function () {
    var o = nav.classList.toggle('open');
    mb.setAttribute('aria-expanded', o);
  });
  nav.addEventListener('click', function (e) {
    if (e.target.tagName === 'A') {
      nav.classList.remove('open');
      mb.setAttribute('aria-expanded', 'false');
    }
  });
})();

(function () {
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.pl[data-seq]').forEach(function (pl) {
    var small = matchMedia('(max-width: 699px)').matches && pl.dataset.seqM;
    if (small && pl.dataset.mFrame === 'pp') {
      pl.classList.remove('dk');
      pl.classList.add('pp');
    }
    var seq = JSON.parse(small ? pl.dataset.seqM : pl.dataset.seq),
      v = pl.querySelector('.pl-v'),
      k = -1,
      timer,
      cur = -1,
      vis = false;
    var srcs = [];
    seq.forEach(function (st) {
      if (srcs.indexOf(st.s) < 0) srcs.push(st.s);
    });
    var imgs = {};
    srcs.forEach(function (src) {
      var im = document.createElement('img');
      // Pictures load only when the player comes near the screen (see the observer below).
      im.dataset.src = 'img/' + src;
      im.alt = '';
      im.decoding = 'async';
      v.appendChild(im);
      imgs[src] = im;
      // Re-place the crop once the picture's real size is known (the first frame is placed before it loads).
      im.addEventListener('load', function () {
        if (cur >= 0 && seq[cur].s === src) show(cur, false);
      });
    });
    var tap = document.createElement('span');
    tap.className = 'tap';
    v.appendChild(tap);
    var hl = document.createElement('span');
    hl.className = 'hl';
    v.appendChild(hl);
    var spot = document.createElement('span');
    spot.className = 'spot';
    v.appendChild(spot);
    var bar = document.createElement('div');
    bar.className = 'pl-bar';
    bar.innerHTML = seq
      .map(function () {
        return '<i></i>';
      })
      .join('');
    pl.appendChild(bar);
    var bars = [].slice.call(bar.children);
    function geo(im, st) {
      var fr = v.clientWidth / Math.max(1, v.clientHeight),
        ia = im.naturalWidth ? im.naturalWidth / im.naturalHeight : fr,
        ph = pl.classList.contains('pp');
      var wc = 1,
        hc = 1,
        ox = 0,
        oy = 0;
      if (!ph) {
        if (ia >= fr) {
          hc = fr / ia;
        } else {
          wc = ia / fr;
          ox = (1 - wc) / 2;
        }
      }
      var sc = 1,
        tx = 0,
        ty = 0;
      if (st.r) {
        var X0 = ox + st.r[0] * wc,
          X1 = ox + st.r[2] * wc,
          Y0 = oy + st.r[1] * hc,
          Y1 = oy + st.r[3] * hc;
        sc = Math.min(1 / (X1 - X0), 1 / (Y1 - Y0));
        var cx = (X0 + X1) / 2,
          cy = (Y0 + Y1) / 2;
        tx = Math.min(0, Math.max(1 - sc, 0.5 - cx * sc));
        ty = Math.min(0, Math.max(1 - sc, 0.5 - cy * sc));
      }
      return {
        tf:
          'translate(' +
          (tx * 100).toFixed(2) +
          '%,' +
          (ty * 100).toFixed(2) +
          '%) scale(' +
          sc.toFixed(3) +
          ')',
        pt: function (x, y) {
          return [tx + sc * (ox + x * wc), ty + sc * (oy + y * hc)];
        },
      };
    }
    function show(i, anim) {
      cur = i;
      var st = seq[i],
        im = imgs[st.s];
      Object.keys(imgs).forEach(function (s2) {
        if (imgs[s2] !== im) imgs[s2].classList.remove('on');
      });
      var g = geo(im, st);
      if (!anim) {
        im.style.transition = 'none';
      }
      im.style.transform = g.tf;
      im.classList.add('on');
      if (st.r) {
        var a = g.pt(st.r[0], st.r[1]),
          b = g.pt(st.r[2], st.r[3]);
        spot.style.left = a[0] * 100 + '%';
        spot.style.top = a[1] * 100 + '%';
        spot.style.width = (b[0] - a[0]) * 100 + '%';
        spot.style.height = (b[1] - a[1]) * 100 + '%';
        spot.classList.toggle('on', true);
      } else {
        spot.classList.remove('on');
      }
      if (st.h) {
        var h0 = g.pt(st.h[0], st.h[1]),
          h1 = g.pt(st.h[2], st.h[3]);
        if (!anim) hl.style.transition = 'none';
        hl.style.left = h0[0] * 100 + '%';
        hl.style.top = h0[1] * 100 + '%';
        hl.style.width = (h1[0] - h0[0]) * 100 + '%';
        hl.style.height = (h1[1] - h0[1]) * 100 + '%';
        hl.classList.add('on');
        if (!anim) {
          void hl.offsetWidth;
          hl.style.transition = '';
        }
      } else {
        hl.classList.remove('on');
      }
      if (!anim) {
        void im.offsetWidth;
        im.style.transition = '';
      }
      var d = st.d || 2000;
      bars.forEach(function (b, j) {
        b.classList.remove('run');
        b.classList.toggle('done', j < i);
      });
      if (anim) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            bars[i].style.setProperty('--d', d + 'ms');
            bars[i].classList.add('run');
          });
        });
      }
      if (anim && st.t) {
        timer = setTimeout(function () {
          var q = g.pt(st.t[0], st.t[1]);
          tap.style.left = q[0] * 100 + '%';
          tap.style.top = q[1] * 100 + '%';
          tap.classList.remove('go');
          void tap.offsetWidth;
          tap.classList.add('go');
          timer = setTimeout(next, 560);
        }, d - 560);
      } else if (anim) {
        timer = setTimeout(next, d);
      }
    }
    function next() {
      k = (k + 1) % seq.length;
      show(k, true);
    }
    pl.__n = seq.length;
    pl.__go = function (i) {
      clearTimeout(timer);
      vis = true;
      show(i, false);
    };
    pl.restart = function () {
      if (reduce) return;
      clearTimeout(timer);
      k = -1;
      timer = setTimeout(next, +pl.dataset.delay || 0);
    };
    var rz;
    addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () {
        if (cur >= 0) show(cur, false);
      }, 150);
    });
    var near = new IntersectionObserver(
      function (es) {
        if (
          !es.some(function (e) {
            return e.isIntersecting;
          })
        )
          return;
        near.disconnect();
        srcs.forEach(function (src) {
          imgs[src].src = imgs[src].dataset.src;
        });
      },
      { rootMargin: '800px 0px' },
    );
    near.observe(pl);
    if (reduce) {
      show(seq.length - 1, false);
      return;
    }
    show(0, false);
    new IntersectionObserver(
      function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && !vis) {
            vis = true;
            clearTimeout(timer);
            setTimeout(next, +pl.dataset.delay || 0);
          } else if (!e.isIntersecting && vis) {
            vis = false;
            clearTimeout(timer);
          }
        });
      },
      { threshold: 0.25 },
    ).observe(pl);
  });
})();

(function () {
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.pl.vid video').forEach(function (vd) {
    var pl = vd.closest('.pl');
    var zoom = function () {
      var sp0 = pl.querySelector('.spot');
      if (sp0) sp0.remove();
      vd.style.transform = '';
      var src = pl.offsetWidth < 560 && pl.dataset.rs ? pl.dataset.rs : pl.dataset.r;
      if (!src) return;
      var r = JSON.parse(src),
        v = vd.parentNode,
        fw = v.clientWidth,
        fh = v.clientHeight,
        va = vd.videoWidth ? vd.videoWidth / vd.videoHeight : 1.6,
        rw = (r[2] - r[0]) * fw,
        rh = ((r[3] - r[1]) * fw) / va,
        sc = Math.min(fw / rw, fh / rh),
        tx = -r[0] * fw * sc + (fw - rw * sc) / 2,
        ty = -r[1] * (fw / va) * sc + (fh - rh * sc) / 2;
      tx = Math.min(0, Math.max(fw - fw * sc, tx));
      ty = Math.min(0, Math.max(fh - (fw / va) * sc, ty));
      vd.style.transform =
        'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';
    };
    vd.addEventListener('loadedmetadata', zoom);
    zoom();
    var zt;
    addEventListener('resize', function () {
      clearTimeout(zt);
      zt = setTimeout(zoom, 200);
    });
    // Clips are marked preload="none"; fetch their first bytes only when they come near the screen.
    var near = new IntersectionObserver(
      function (es) {
        if (
          !es.some(function (e) {
            return e.isIntersecting;
          })
        )
          return;
        near.disconnect();
        vd.preload = 'metadata';
      },
      { rootMargin: '600px 0px' },
    );
    near.observe(pl);
    if (reduce) return;
    new IntersectionObserver(
      function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) {
            var pr = vd.play();
            if (pr && pr.catch) pr.catch(function () {});
          } else vd.pause();
        });
      },
      { threshold: 0.25 },
    ).observe(pl);
    pl.restart = function () {
      vd.currentTime = 0;
      var pr = vd.play();
      if (pr && pr.catch) pr.catch(function () {});
    };
  });
})();

// "Watch a factory day": the whole film in a dialog, loaded only when asked for.
(function () {
  var btns = document.querySelectorAll('[data-film]');
  if (!btns.length) return;
  var dlg, vid;
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'film-dlg';
    dlg.setAttribute('aria-label', 'Our film of one factory day, 2 minutes 10 seconds, no sound');
    dlg.innerHTML =
      '<div class="fd-top"><p>One factory day, from the first stop to the evening. No sound.</p>' +
      '<button class="fd-x" type="button" aria-label="Close the film">Close</button></div>' +
      '<video controls playsinline preload="none" poster="film/day-poster.webp">' +
      '<source src="film/day.mp4?v=20261230hi" type="video/mp4"></video>';
    document.body.appendChild(dlg);
    vid = dlg.querySelector('video');
    dlg.querySelector('.fd-x').addEventListener('click', function () {
      dlg.close();
    });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) dlg.close();
    });
    dlg.addEventListener('close', function () {
      vid.pause();
    });
  }
  btns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (!dlg) build();
      dlg.showModal();
      var pr = vid.play();
      if (pr && pr.catch) pr.catch(function () {});
    });
  });
})();
