if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(function () {});
}
var status = document.getElementById('offline-status');
if (status) {
  function show() { status.textContent = navigator.onLine ? 'Online' : 'Offline: everything on this page still works'; }
  addEventListener('online', show); addEventListener('offline', show); show();
}
