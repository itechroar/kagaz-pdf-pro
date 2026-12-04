/*
 * Marks a page as running inside the browser workspace: no server navigation, no server-only cards.
 * The flag lives in window.name so it survives navigation within the workspace frame and does not leak
 * into ordinary tabs. Load before tools-page.js, which reads KAGAZ_OFFLINE_ONLY.
 */
(function () {
  if (window.name !== 'kagaz-local' && !/[?&]local=1(&|$)/.test(location.search)) { return; }
  window.name = 'kagaz-local';
  window.KAGAZ_OFFLINE_ONLY = true;
  document.documentElement.classList.add('kagaz-local');
})();
