/*
 * Versalo landing page behaviour.
 *
 * This file is served exactly as written (no bundler, no minifier), so the
 * analytics call in onSuccess() ships character for character as specified.
 *
 * 1. dataLayer    created up front, so a tag manager can be added later.
 * 2. Attribution  UTM parameters and gclid from the landing URL, sent with the lead.
 * 3. Store demo   switches the example product page between languages.
 * 4. Signup form  checks name and email (errors appear under the field), posts the
 *                 lead to /api/lead and only when the server confirms it shows the
 *                 success message and pushes generate_lead. No page reload.
 */
(function () {
  'use strict';

  /* 1. dataLayer ------------------------------------------------------------ */

  window.dataLayer = window.dataLayer || [];

  /* 2. Attribution ----------------------------------------------------------- */

  var ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid'];
  var ATTRIBUTION_STORAGE_KEY = 'versalo:attribution';

  // Values from this URL win; otherwise keep what the visit started with.
  function readAttribution() {
    var params = new URLSearchParams(window.location.search);
    var fromUrl = {};
    var found = false;
    ATTRIBUTION_KEYS.forEach(function (key) {
      var value = params.get(key);
      if (value) {
        fromUrl[key] = value.slice(0, 200);
        found = true;
      }
    });
    try {
      if (found) {
        window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(fromUrl));
        return fromUrl;
      }
      return JSON.parse(window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY) || '{}');
    } catch (error) {
      return fromUrl; // storage can be blocked (private mode, strict settings)
    }
  }

  var attribution = readAttribution();

  /* 3. Store demo ------------------------------------------------------------ */

  function initDemo() {
    var demo = document.querySelector('[data-demo]');
    var source = document.getElementById('demo-copy');
    if (!demo || !source) return;

    var copy = JSON.parse(source.textContent);
    var store = demo.querySelector('[data-store]');
    var slots = Array.prototype.slice.call(demo.querySelectorAll('[data-t]'));
    var buttons = Array.prototype.slice.call(demo.querySelectorAll('[data-lang]'));
    var order = buttons.map(function (button) {
      return button.getAttribute('data-lang');
    });
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var current = order[0];
    var swapTimer = null;

    function show(code) {
      var text = copy[code];
      if (!text) return;
      current = code;
      buttons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-lang') === code));
      });
      function swap() {
        store.setAttribute('lang', text.lang);
        store.setAttribute('dir', text.dir);
        slots.forEach(function (slot) {
          slot.textContent = text[slot.getAttribute('data-t')];
        });
        store.classList.remove('is-switching');
      }
      window.clearTimeout(swapTimer);
      if (reduceMotion) {
        swap();
      } else {
        store.classList.add('is-switching');
        swapTimer = window.setTimeout(swap, 140);
      }
    }

    // A one-time tour through the languages, back to English. It starts on the
    // visitor's first scroll, touch, mouse move or key press while the demo is on
    // screen, and stops for good as soon as they pick a language themselves.
    var tourTimer = null;
    var tourDone = reduceMotion;
    var visible = false;

    function stopTour() {
      window.clearInterval(tourTimer);
      tourTimer = null;
    }

    function startTour() {
      if (tourDone || tourTimer || !visible || document.hidden) return;
      tourTimer = window.setInterval(function () {
        var next = order[(order.indexOf(current) + 1) % order.length];
        show(next);
        if (next === order[0]) {
          tourDone = true;
          stopTour();
        }
      }, 2200);
    }

    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        tourDone = true;
        stopTour();
        show(button.getAttribute('data-lang'));
      });
    });

    var engaged = false;
    function onFirstEngagement() {
      if (engaged) return;
      engaged = true;
      ['scroll', 'pointermove', 'touchstart', 'keydown'].forEach(function (type) {
        window.removeEventListener(type, onFirstEngagement);
      });
      startTour();
    }
    ['scroll', 'pointermove', 'touchstart', 'keydown'].forEach(function (type) {
      window.addEventListener(type, onFirstEngagement, { passive: true });
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible && engaged) startTour();
        else stopTour();
      }).observe(demo);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopTour();
      else if (engaged) startTour();
    });
  }

  /* 4. Signup form ----------------------------------------------------------- */

  // The same rules and wording as api/lead.php.
  var EMAIL_PATTERN = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/;
  var NAME_MAX = 100;
  var EMAIL_MAX = 254;
  var REQUEST_TIMEOUT_MS = 10000;
  var MESSAGES = {
    nameMissing: 'Enter your name.',
    nameTooLong: 'Use 100 characters or fewer.',
    emailMissing: 'Enter your email address.',
    emailInvalid: 'Enter a valid email address, like name@yourstore.com.',
    rateLimited: 'Too many sign-ups from this network. Try again in a few minutes.',
    network: 'We couldn’t reach Versalo. Check your connection and try again.',
    server: 'Your trial couldn’t be started because of a problem on our side. Try again in a minute.',
  };

  function initSignup() {
    var form = document.getElementById('signup-form');
    if (!form) return;

    // With JavaScript, our messages (next to each field) replace the browser's bubbles.
    form.noValidate = true;

    var inputs = {
      name: form.querySelector('#name'),
      email: form.querySelector('#email'),
    };
    var honeypot = form.querySelector('#hp');
    var submit = form.querySelector('[type="submit"]');
    var submitLabel = submit.textContent;
    var formError = document.getElementById('form-error');
    var success = document.getElementById('signup-success');
    var pending = false;
    var judged = { name: false, email: false };

    function check(field) {
      var value = inputs[field].value.trim();
      if (field === 'name') {
        if (!value) return MESSAGES.nameMissing;
        if (value.length > NAME_MAX) return MESSAGES.nameTooLong;
        return '';
      }
      if (!value) return MESSAGES.emailMissing;
      if (value.length > EMAIL_MAX || !EMAIL_PATTERN.test(value)) return MESSAGES.emailInvalid;
      return '';
    }

    function setFieldError(field, message) {
      var input = inputs[field];
      var output = document.getElementById(field + '-error');
      output.textContent = message;
      output.hidden = !message;
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }

    function setFormError(message) {
      formError.textContent = message;
      formError.hidden = !message;
    }

    function setPending(isPending) {
      pending = isPending;
      // aria-disabled instead of disabled keeps keyboard focus on the button.
      submit.setAttribute('aria-disabled', String(isPending));
      submit.textContent = isPending ? 'Starting your trial…' : submitLabel;
      form.setAttribute('aria-busy', String(isPending));
    }

    function focusFirstInvalid() {
      var first = inputs.name.getAttribute('aria-invalid') ? inputs.name : inputs.email;
      first.focus();
    }

    // Judge a field once the visitor has typed into it and left it; after that,
    // re-check while they type so the message disappears as soon as it is fixed.
    ['name', 'email'].forEach(function (field) {
      inputs[field].addEventListener('blur', function () {
        if (inputs[field].value.trim() === '') return;
        judged[field] = true;
        setFieldError(field, check(field));
      });
      inputs[field].addEventListener('input', function () {
        if (judged[field]) setFieldError(field, check(field));
      });
    });

    function onSuccess(lead) {
      document.getElementById('success-name').textContent = lead.name;
      document.getElementById('success-email').textContent = lead.email;
      form.reset();
      judged.name = false;
      judged.email = false;
      success.hidden = false;
      success.focus();
      window.dataLayer.push({event: "generate_lead", plan: "starter"});
    }

    function onRejected(status, body) {
      if (status === 422 && body && body.errors) {
        setFieldError('name', body.errors.name || '');
        setFieldError('email', body.errors.email || '');
        if (body.errors.name || body.errors.email) {
          focusFirstInvalid();
          return;
        }
      }
      setFormError(status === 429 ? MESSAGES.rateLimited : MESSAGES.server);
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (pending) return;

      success.hidden = true;
      setFormError('');
      setFieldError('name', check('name'));
      setFieldError('email', check('email'));
      judged.name = true;
      judged.email = true;
      if (inputs.name.getAttribute('aria-invalid') || inputs.email.getAttribute('aria-invalid')) {
        focusFirstInvalid();
        return;
      }

      var lead = {
        name: inputs.name.value.trim(),
        email: inputs.email.value.trim(),
        plan: 'starter',
        hp: honeypot ? honeypot.value : '',
      };
      ATTRIBUTION_KEYS.forEach(function (key) {
        if (attribution[key]) lead[key] = attribution[key];
      });

      setPending(true);
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timeout = window.setTimeout(function () {
        if (controller) controller.abort();
      }, REQUEST_TIMEOUT_MS);

      window
        .fetch(form.getAttribute('action'), {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(lead),
          signal: controller ? controller.signal : undefined,
        })
        .then(
          function (response) {
            return response
              .json()
              .catch(function () {
                return {};
              })
              .then(function (body) {
                return { status: response.status, ok: response.ok, body: body };
              });
          },
          function () {
            return null; // offline, blocked or timed out
          }
        )
        .then(function (result) {
          window.clearTimeout(timeout);
          setPending(false);
          if (!result) setFormError(MESSAGES.network);
          else if (result.ok && result.body && result.body.ok === true) onSuccess(lead);
          else onRejected(result.status, result.body);
        });
    });
  }

  initDemo();
  initSignup();
})();
