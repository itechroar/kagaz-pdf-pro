if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(function () {});
}
var status = document.getElementById('offline-status');
if (status) {
  function show() { status.textContent = ''; }
  addEventListener('online', show); addEventListener('offline', show); show();
}
