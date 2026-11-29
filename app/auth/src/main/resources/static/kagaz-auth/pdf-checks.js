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
  function post(url, form) {
    return fetch(url, {method: 'POST', body: form, credentials: 'same-origin'}).then(function (r) {
      if (r.status === 401) { window.kagazSession.expired(); return null; }
      if (!r.ok) { return errorText(r).then(function (t) { throw new Error(t); }); }
      return r.blob();
    });
  }
  function run(button, msgId, fileId, url, fields, outName, okText) {
    $(button).addEventListener('click', function () {
      var msg = $(msgId), f = $(fileId).files[0]; msg.textContent = '';
      if (!f) { msg.textContent = 'Choose a PDF first.'; return; }
      var form = new FormData(); form.append('fileInput', f);
      Object.keys(fields()).forEach(function (k) { form.append(k, fields()[k]); });
      msg.textContent = 'Working…';
      post(url, form).then(function (b) {
        if (!b) { return; }
        if (outName) { msg.textContent = ''; save(b, outName(f.name)); } else { msg.textContent = okText; }
      }).catch(function (e) { msg.textContent = (outName ? 'Could not finish: ' : 'Not compliant: ') + e.message; });
    });
  }
  function stem(n) { return n.replace(/\.pdf$/i, ''); }

  run('cabtn', 'camsg', 'ca', '/api/v1/security/validate-compliance', function () { return {}; }, null, 'This file passes PDF/A validation.');
  run('vgo', 'vmsg', 'vf', '/api/v1/misc/viewer-preferences', function () {
    var o = {pageLayout: $('vl').value, pageMode: $('vm').value, direction: $('vd').value};
    ['hideToolbar', 'hideMenubar', 'hideWindowUI', 'fitWindow', 'centerWindow', 'displayDocTitle'].forEach(function (k) { o[k] = $('v' + k).checked; });
    return o;
  }, function (n) { return stem(n) + '_viewer.pdf'; });
  run('sgo', 'smsg', 'sf', '/api/v1/misc/straighten-scans', function () { return {renderDpi: $('sd').value}; }, function (n) { return stem(n) + '_straight.pdf'; });
  run('rgo', 'rmsg', 'rf', '/api/v1/misc/flatten', function () { return {flattenOnlyForms: false, renderDpi: $('rd').value}; }, function (n) { return stem(n) + '_rasterized.pdf'; });
})();
