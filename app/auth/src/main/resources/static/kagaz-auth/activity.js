/*
 * Local activity log for the browser workspace: every file a tool hands to the user is recorded in this
 * browser's storage and never sent anywhere. Capped so it cannot grow without bound.
 */
(function () {
  var KEY = 'kagaz.activity', MAX = 500;
  function record(anchor) {
    try {
      var list = JSON.parse(localStorage.getItem(KEY) || '[]');
      list.push({t: Date.now(), page: location.pathname.replace(/^.*\//, '') || 'index.html', tool: (location.hash || '').slice(1), card: (/[?&]card=(\d+)/.exec(location.search) || [])[1] || '', file: anchor.download});
      localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    } catch (e) { /* storage unavailable: the log is best effort */ }
  }
  function isDownload(a) { return a && a.hasAttribute && a.hasAttribute('download'); }
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (isDownload(this)) { record(this); } return click.call(this); };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (isDownload(a) && e.isTrusted) { record(a); }
  }, true);
})();
