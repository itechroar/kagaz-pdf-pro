fetch('/api/v1/auth/me', {credentials: 'same-origin'}).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
  if (m && m.role === 'ADMIN') { document.getElementById('adm').hidden = false; }
}).catch(function () {});
