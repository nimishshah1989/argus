// "Book a demo" form. On the live site it posts to /api/interest (Lambda: stores the entry and emails Bhaven).
// Anywhere else (previews) nothing is sent.
(function () {
  var LIVE = location.hostname === 'uptimo.parallaxindia.com';
  document.querySelectorAll('form[data-demo]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var out = f.querySelector('.form-note'),
        btn = f.querySelector('button[type=submit]');
      if (!f.checkValidity()) {
        f.reportValidity();
        return;
      }
      var data = {};
      new FormData(f).forEach(function (v, k) {
        data[k] = String(v);
      });
      if ((data.phone || '').replace(/\D/g, '').length < 10) {
        out.textContent = 'Phone numbers need at least 10 digits.';
        f.phone.focus();
        return;
      }
      if (!LIVE) {
        out.textContent =
          'Preview: this form is not connected here. On the live site it goes straight to Aakash.';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Sending…';
      fetch('/api/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);
          f.reset();
          out.textContent = 'Thank you. Your details reached us, and Aakash will get in touch.';
        })
        .catch(function () {
          out.textContent =
            'That did not go through. Check your connection and try again, or call +91 88666 11715.';
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = 'Book a demo';
        });
    });
  });
})();
