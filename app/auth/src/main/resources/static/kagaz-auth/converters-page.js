(function () {
  function $(id) { return document.getElementById(id); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function stem(n) { return n.replace(/\.[^.]+$/, ''); }
  function bytesOf(file) { return file.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function task(button, msgId, fileId, work) {
    $(button).addEventListener('click', function () {
      var msg = $(msgId), input = $(fileId); msg.textContent = '';
      if (!input.files.length) { msg.textContent = 'Choose a file first.'; return; }
      msg.textContent = 'Working…';
      Promise.resolve().then(function () { return work(input.files, msg); }).then(function () { msg.textContent = ''; })
        .catch(function (e) { msg.textContent = 'Could not convert: ' + (e && e.message ? e.message : e); });
    });
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc = 'kagaz-auth/vendor/pdf.worker.min.js';
  function openPdf(file) { return bytesOf(file).then(function (b) { return pdfjsLib.getDocument({data: b}).promise; }); }

  var heifLib = libheif;
  function decodeHeic(file) {
    return bytesOf(file).then(function (bytes) {
      var images = new (heifLib()).HeifDecoder().decode(bytes);
      if (!images || !images.length) { throw new Error('No image found in ' + file.name + '.'); }
      var img = images[0], w = img.get_width(), h = img.get_height();
      var canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext('2d'), data = ctx.createImageData(w, h);
      return new Promise(function (resolve, reject) {
        img.display(data, function (result) {
          if (!result) { reject(new Error('Could not decode ' + file.name + '.')); return; }
          ctx.putImageData(result, 0, 0); resolve(canvas);
        });
      });
    });
  }
  function canvasBlob(canvas, mime) {
    return new Promise(function (resolve, reject) { canvas.toBlob(function (b) { if (b) { resolve(b); } else { reject(new Error('Could not encode the image.')); } }, mime, 0.92); });
  }

  task('hgo', 'hmsg', 'hf', function (files, msg) {
    var type = $('ht').value, list = Array.prototype.slice.call(files), jpegs = [];
    return list.reduce(function (chain, f, i) {
      return chain.then(function () {
        msg.textContent = 'Converting ' + (i + 1) + ' of ' + list.length + '…';
        return decodeHeic(f).then(function (canvas) {
          if (type === 'png') { return canvasBlob(canvas, 'image/png').then(function (b) { save(b, stem(f.name) + '.png'); }); }
          return canvasBlob(canvas, 'image/jpeg').then(function (b) {
            if (type === 'jpg') { save(b, stem(f.name) + '.jpg'); return null; }
            return b.arrayBuffer().then(function (buf) { jpegs.push({type: 'jpg', bytes: new Uint8Array(buf)}); });
          });
        });
      });
    }, Promise.resolve()).then(function () {
      if (type === 'pdf') { return KagazConvert.imagesToPdf(jpegs).then(function (pdf) { save(new Blob([pdf], {type: 'application/pdf'}), stem(list[0].name) + '.pdf'); }); }
    });
  });

  task('sgo', 'smsg', 'sf', function (files) {
    var file = files[0], n = Number($('sp').value) || 1;
    return openPdf(file).then(function (pdf) {
      if (n < 1 || n > pdf.numPages) { throw new Error('This PDF has ' + pdf.numPages + ' page(s).'); }
      return pdf.getPage(n).then(function (page) {
        var viewport = page.getViewport({scale: 1});
        return page.getOperatorList().then(function (ops) {
          var gfx = new pdfjsLib.SVGGraphics(page.commonObjs, page.objs);
          return gfx.getSVG(ops, viewport);
        }).then(function (svg) {
          var xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg);
          save(new Blob([xml], {type: 'image/svg+xml'}), stem(file.name) + '_page' + n + '.svg');
        });
      });
    });
  });

  task('ogo', 'omsg', 'of', function (files, msg) {
    var file = files[0], sheets = [];
    return openPdf(file).then(function (pdf) {
      var chain = Promise.resolve();
      for (var p = 1; p <= pdf.numPages; p++) {
        (function (pageNo) {
          chain = chain.then(function () {
            msg.textContent = 'Reading page ' + pageNo + ' of ' + pdf.numPages + '…';
            return pdf.getPage(pageNo).then(function (page) { return page.getTextContent(); }).then(function (tc) {
              var items = tc.items.map(function (i) { return {str: i.str, x: i.transform[4], y: i.transform[5], w: i.width}; });
              var rows = KagazConvert.alignColumns(KagazConvert.textToRows(items));
              if (rows.length) { sheets.push({name: 'Page ' + pageNo, rows: rows}); }
            });
          });
        })(p);
      }
      return chain;
    }).then(function () {
      if (!sheets.length) { throw new Error('No text found. If this is a scan, run OCR first.'); }
      save(new Blob([KagazConvert.buildOds(sheets)], {type: 'application/vnd.oasis.opendocument.spreadsheet'}), stem(file.name) + '.ods');
    });
  });

  var fontPromise = null;
  function unicodeFont() {
    if (!fontPromise) {
      fontPromise = fetch('kagaz-auth/vendor/DejaVuSans.ttf').then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) { return b ? new Uint8Array(b) : null; }).catch(function () { return null; });
    }
    return fontPromise;
  }

  task('ugo', 'umsg', 'uf', function (files) {
    var file = files[0];
    return Promise.all([bytesOf(file), unicodeFont()]).then(function (r) { return KagazConvert.udfToPdf(r[0], stem(file.name), r[1]); }).then(function (pdf) { save(new Blob([pdf], {type: 'application/pdf'}), stem(file.name) + '.pdf'); });
  });

  task('fgo', 'fmsg', 'ff', function (files, msg) {
    var file = files[0];
    return bytesOf(file).then(function (b) {
      var model = KagazOfd.parse(b), images = [];
      return model.pages.reduce(function (chain, page, i) {
        return chain.then(function () {
          msg.textContent = 'Drawing page ' + (i + 1) + ' of ' + model.pages.length + '…';
          return KagazOfd.renderPage(model, page, 150).then(function (canvas) {
            return canvasBlob(canvas, 'image/jpeg').then(function (blob) { return blob.arrayBuffer(); }).then(function (buf) {
              images.push({type: 'jpg', bytes: new Uint8Array(buf), widthMm: page.width, heightMm: page.height, textRuns: KagazOfd.textRuns(page)});
            });
          });
        });
      }, Promise.resolve()).then(function () { return KagazConvert.imagesToPdf(images); });
    }).then(function (pdf) { save(new Blob([pdf], {type: 'application/pdf'}), stem(file.name) + '.pdf'); });
  });
})();
