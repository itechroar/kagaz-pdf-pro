fetch('/api/v1/auth/me', {credentials: 'same-origin'}).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
  var adm = document.getElementById('adm'), nav = document.getElementById('nav') || (adm && adm.parentNode);
  if (!m || m.role !== 'ADMIN' || !adm) { return; }
  adm.hidden = false; adm.textContent = '← Back to dashboard'; adm.className = 'back';
  var brand = nav.querySelector('b');
  if (brand && brand.nextSibling) { nav.insertBefore(adm, brand.nextSibling); }
}).catch(function () {});
