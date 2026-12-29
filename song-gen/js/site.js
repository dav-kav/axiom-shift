/* ============================================
   Song-Gen — site shell behaviour
   FAQ accordion, current-nav marking, sample player
   stubs. No framework, no build step.
   ============================================ */

(function () {
  'use strict';

  /* ---------- FAQ accordion ---------- */
  function initFaq() {
    var items = document.querySelectorAll('.faq-item');
    Array.prototype.forEach.call(items, function (item) {
      var q = item.querySelector('.faq-q');
      if (!q) return;
      q.setAttribute('aria-expanded', item.classList.contains('is-open') ? 'true' : 'false');
      q.addEventListener('click', function () {
        var open = item.classList.contains('is-open');
        // Close siblings in the same list, accordion-style.
        var parent = item.parentNode;
        if (parent) {
          Array.prototype.forEach.call(parent.children, function (sib) {
            if (sib !== item && sib.classList && sib.classList.contains('faq-item')) {
              sib.classList.remove('is-open');
              var sq = sib.querySelector('.faq-q');
              if (sq) sq.setAttribute('aria-expanded', 'false');
            }
          });
        }
        item.classList.toggle('is-open', !open);
        q.setAttribute('aria-expanded', !open ? 'true' : 'false');
      });
    });
  }

  /* ---------- Mark the current nav item ---------- */
  function initNav() {
    var links = document.querySelectorAll('.site-nav a');
    if (!links.length) return;
    var path = window.location.pathname;
    Array.prototype.forEach.call(links, function (a) {
      var href = a.getAttribute('href');
      if (!href) return;
      // Normalise: strip trailing index.html, compare on the directory path.
      var norm = function (p) {
        return p.replace(/\/index\.html$/, '/').replace(/\/+$/, '/');
      };
      if (norm(path) === norm(href) || (norm(path).indexOf(norm(href)) === 0 && norm(href) !== '/')) {
        a.classList.add('is-current');
        a.setAttribute('aria-current', 'page');
      }
    });
  }

  /* ---------- Prototype notice on CTA buttons ---------- */
  function initPrototypeNotice() {
    // Any link into create/ from a marketing page keeps the prototype banner honest.
    var els = document.querySelectorAll('[data-prototype-note]');
    Array.prototype.forEach.call(els, function (el) {
      el.addEventListener('click', function () {
        try {
          sessionStorage.setItem('sg_proto_notice', '1');
        } catch (e) { /* private mode */ }
      });
    });
  }

  /* ---------- Unwired forms ----------
     The contact form and the order-tracking lookup are not connected yet, so
     they must not submit. The submit button is also disabled; this is the
     belt-and-braces stop for the Enter key and for a future enable.
     Kept in JS rather than an inline onsubmit handler so the pages stay
     free of inline event handlers. */
  function initNoSubmitForms() {
    var forms = document.querySelectorAll('form[data-no-submit]');
    Array.prototype.forEach.call(forms, function (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        return false;
      });
    });
  }

  /* ---------- Sample player (placeholder until audio exists) ---------- */
  function initSamplePlayer() {
    var buttons = document.querySelectorAll('.sample-play');
    Array.prototype.forEach.call(buttons, function (btn) {
      btn.addEventListener('click', function () {
        var row = btn.closest('.sample-row');
        var status = row ? row.querySelector('.sample-status') : null;
        if (!status) return;
        var isOn = btn.getAttribute('data-playing') === '1';
        btn.setAttribute('data-playing', isOn ? '0' : '1');
        btn.textContent = isOn ? '▶' : '❚❚';
        status.textContent = isOn
          ? 'Audio unavailable in the prototype — samples go live with the first rendered songs.'
          : 'Preview audio will play here once the render backend is connected.';
      });
    });
  }

  function boot() {
    initFaq();
    initNav();
    initPrototypeNotice();
    initNoSubmitForms();
    initSamplePlayer();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
