package com.kagazsoftware.pdf

/**
 * The offline Studio bundled in the APK, served by WebViewAssetLoader from a fixed https origin so the
 * tools run with no server. The origin is reserved by the loader and never reaches the network.
 */
object OfflineTools {
    const val ORIGIN = "https://appassets.androidplatform.net"
    const val START = "$ORIGIN/assets/studio/index.html"
    private const val PREFIX = "$ORIGIN/assets/studio/"

    fun isOfflineUrl(url: String): Boolean = url == START || url.startsWith(PREFIX)

    /** A file name safe to create in Downloads: no path separators or characters Android rejects. */
    fun safeName(name: String): String {
        val cleaned = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trim().trimStart('.')
        return cleaned.ifEmpty { "file" }.take(120)
    }

    /**
     * Turns blob: downloads, which DownloadManager cannot fetch, into messages for [BRIDGE]. Installed once
     * per page; covers real clicks and anchors the page clicks from script.
     */
    const val BRIDGE = "KagazAndroid"
    val DOWNLOAD_SCRIPT = """
(function () {
  if (window.__kagazDownloads || !window.$BRIDGE) { return; }
  window.__kagazDownloads = true;
  function send(a) {
    fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) {
      var fr = new FileReader();
      fr.onload = function () { $BRIDGE.postMessage(JSON.stringify({name: a.download || 'file', mime: b.type || 'application/octet-stream', data: String(fr.result).split(',')[1]})); };
      fr.readAsDataURL(b);
    });
  }
  function isBlobDownload(a) { return a && a.download !== undefined && a.hasAttribute('download') && a.href.indexOf('blob:') === 0; }
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (isBlobDownload(this)) { send(this); } else { click.call(this); } };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (isBlobDownload(a)) { e.preventDefault(); send(a); }
  }, true);
})();
""".trimIndent()
}
