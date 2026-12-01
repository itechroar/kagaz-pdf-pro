(function () {
  function $(id) { return document.getElementById(id); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function errorText(r) {
    return r.text().then(function (t) {
      try { var j = JSON.parse(t); return j.message || j.detail || j.error || t.slice(0, 300); } catch (e) { return t.slice(0, 300) || ('Failed (' + r.status + ')'); }
    });
  }
  function wire(button, fileId, msgId, url) {
    $(button).addEventListener('click', function () {
      var msg = $(msgId), f = $(fileId).files[0]; msg.textContent = '';
      if (!f) { msg.textContent = 'Choose a file first.'; return; }
      var form = new FormData(); form.append('fileInput', f);
      msg.textContent = 'Converting on the server…';
      fetch(url, {method: 'POST', body: form, credentials: 'same-origin'}).then(function (r) {
        if (r.status === 401) { window.kagazSession.expired(); return null; }
        if (!r.ok) { return errorText(r).then(function (t) { throw new Error(t); }); }
        return r.blob();
      }).then(function (b) {
        if (!b) { return; }
        msg.textContent = '';
        save(b, f.name.replace(/\.[^.]+$/, '') + '.pdf');
      }).catch(function (e) { msg.textContent = 'Could not convert: ' + e.message; });
    });
  }
  wire('psgo', 'psf', 'psmsg', '/api/v1/convert/ps/pdf');
  wire('pubgo', 'pubf', 'pubmsg', '/api/v1/convert/pub/pdf');
})();
