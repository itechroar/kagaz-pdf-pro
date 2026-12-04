/*
 * Marks a page as running inside the browser workspace: no server navigation, no server-only cards.
 * The flag lives in window.name so it survives navigation within the workspace frame and does not leak
 * into ordinary tabs. Load before tools-page.js, which reads KAGAZ_OFFLINE_ONLY.
 *
 * A page with several tool cards shows only card N (1-based, counting visible cards) when the URL has
 * card=N, so the workspace presents one tool per screen.
 */
(function () {
  if (window.name !== 'kagaz-local' && !/[?&]local=1(&|$)/.test(location.search)) { return; }
  window.name = 'kagaz-local';
  window.KAGAZ_OFFLINE_ONLY = true;
  document.documentElement.classList.add('kagaz-local');
  var m = /[?&]card=(\d+)/.exec(location.search);
  if (!m) { return; }
  document.documentElement.classList.add('kagaz-solo');
  document.addEventListener('DOMContentLoaded', function () {
    var cards = Array.prototype.filter.call(document.querySelectorAll('main > .card'), function (c) { return !c.hasAttribute('data-server'); });
    cards.forEach(function (c, i) { if (i !== Number(m[1]) - 1) { c.hidden = true; } });
  });
})();
