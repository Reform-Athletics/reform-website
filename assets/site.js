// Reform Athletics — site script
(function () {
  document.documentElement.classList.remove('no-js');

  // Reveal sections as they scroll into view
  var els = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    els.forEach(function (el) { io.observe(el); });
  } else {
    els.forEach(function (el) { el.classList.add('in'); });
  }

  // Close mobile menu after tapping a link
  document.querySelectorAll('.nav-links a').forEach(function (a) {
    a.addEventListener('click', function () { var c = document.getElementById('menu-check'); if (c) c.checked = false; });
  });

  // Contact form: sends the inquiry to the CRM (n8n). If that fails for any reason,
  // it falls back to opening the visitor's email app with the inquiry pre-filled.
  var form = document.getElementById('inquiry-form');
  if (form) {
    var INQUIRY_URL = 'https://n8n.crm.reformathletics.net/webhook/website-inquiry';
    var ts = document.createElement('input'); ts.type = 'hidden'; ts.name = 't'; ts.value = String(Date.now()); form.appendChild(ts);
    var status = form.querySelector('.form-status');
    function say(msg, ok) { if (!status) return; status.textContent = msg; status.className = 'form-status full ' + (ok ? 'ok' : 'err'); }
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = new FormData(form);
      if (f.get('website')) { return; } // honeypot
      var btn = form.querySelector('button[type=submit]');
      var label = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      var body = new URLSearchParams();
      f.forEach(function (v, k) { body.append(k, v); });
      body.append('source', 'website-contact');
      body.append('page', location.pathname);
      var q = new URLSearchParams(location.search);
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) { if (q.get(k)) body.append(k, q.get(k)); });
      function mailtoFallback() {
        var lines = [
          'Full name: ' + (f.get('name') || ''), 'Email: ' + (f.get('email') || ''), 'Phone: ' + (f.get('phone') || ''),
          'Preferred training type: ' + (f.get('type') || ''), 'Primary fitness goal: ' + (f.get('goal') || ''),
          'Preferred training frequency: ' + (f.get('frequency') || ''), 'General availability: ' + (f.get('availability') || ''),
          'Location / ZIP: ' + (f.get('zip') || ''), 'Preferred contact method: ' + (f.get('contact_method') || ''),
          '', 'Anything else: ' + (f.get('notes') || '')
        ];
        var subject = 'Training Inquiry — ' + (f.get('type') || 'Reform Athletics') + ' — ' + (f.get('name') || '');
        if (btn) { btn.disabled = false; btn.textContent = label; }
        say('We could not send that automatically, so your email app is opening with your inquiry filled in. Please press send there.', false);
        window.location.href = 'mailto:priscilla@reformathletics.net?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
      }
      fetch(INQUIRY_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), keepalive: true })
        .then(function (r) { if (!r.ok) throw new Error(r.status); })
        .then(function () {
          form.reset();
          if (btn) { btn.disabled = false; btn.textContent = label; }
          say('Thank you. Your inquiry is in, and Priscilla will follow up personally.', true);
        })
        .catch(mailtoFallback);
    });
  }
})();

// Newsletter forms: record when the form was shown (simple bot check)
document.querySelectorAll('.form-ts').forEach(function (el) { el.value = String(Date.now()); });

// Intro sequence: tap or click anywhere to skip
(function () {
  var intro = document.querySelector('.intro');
  if (!intro) return;
  intro.addEventListener('click', function () { intro.classList.add('done'); });
})();

// Chatwoot chat widget
window.chatwootSettings = { position: 'right', type: 'standard', launcherTitle: 'Chat with Priscilla' };
(function(d,t) {
  var BASE_URL = "https://inbox.crm.reformathletics.net";
  var g = d.createElement(t), s = d.getElementsByTagName(t)[0];
  g.src = BASE_URL + "/packs/js/sdk.js";
  g.async = true;
  s.parentNode.insertBefore(g, s);
  g.onload = function() {
    window.chatwootSDK.run({ websiteToken: 'Egfzn3NvW29C4rVHodsqrH6T', baseUrl: BASE_URL });
  };
})(document, "script");

/* Top banner: challenge message until Jan 3, then back to the booking line */
(function () {
  var b = document.getElementById('topBanner');
  if (!b) return;
  if (Date.now() >= Date.UTC(2027, 0, 4, 6, 0, 0)) {
    var d = b.getAttribute('data-default');
    if (d) b.innerHTML = d;
  }
})();

/* Skip link for keyboard and screen reader users */
(function () {
  var m = document.querySelector('main');
  if (!m || document.querySelector('.skip')) return;
  if (!m.id) m.id = 'main';
  m.setAttribute('tabindex', '-1');
  var a = document.createElement('a');
  a.className = 'skip'; a.href = '#' + m.id; a.textContent = 'Skip to main content';
  document.body.insertBefore(a, document.body.firstChild);
})();
