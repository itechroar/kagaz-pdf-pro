/**
 * Small namespace-agnostic XML reader shared by the e-invoice and UDF tools. Element and
 * attribute names are kept without their prefix, because invoice syntaxes (CII, UBL) are told
 * apart by element name alone. Not a validating parser: DTDs are skipped, never expanded.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); } else { root.KagazXml = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  var ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};

  function decode(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, function (m, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1) === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : m;
      }
      return Object.prototype.hasOwnProperty.call(ENTITIES, e) ? ENTITIES[e] : m;
    });
  }
  function local(name) { var i = name.indexOf(':'); return i < 0 ? name : name.slice(i + 1); }

  function parseAttrs(src) {
    var attrs = {}, re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g, m;
    while ((m = re.exec(src))) { attrs[local(m[1])] = decode(m[3] !== undefined ? m[3] : m[4]); }
    return attrs;
  }

  /** Parses a document and returns its root element: {name, attrs, children, text}. */
  function parse(xml) {
    var s = String(xml).replace(/^﻿/, ''), i = 0, stack = [], root = null;
    function open(el) { if (stack.length) { stack[stack.length - 1].children.push(el); } else if (!root) { root = el; } else { throw new Error('More than one root element'); } }
    while (i < s.length) {
      var lt = s.indexOf('<', i);
      if (lt < 0) { break; }
      if (lt > i && stack.length) { stack[stack.length - 1].text += decode(s.slice(i, lt)); }
      if (s.startsWith('<!--', lt)) { var ce = s.indexOf('-->', lt); if (ce < 0) { throw new Error('Unterminated comment'); } i = ce + 3; continue; }
      if (s.startsWith('<![CDATA[', lt)) {
        var de = s.indexOf(']]>', lt); if (de < 0) { throw new Error('Unterminated CDATA'); }
        if (stack.length) { stack[stack.length - 1].text += s.slice(lt + 9, de); }
        i = de + 3; continue;
      }
      if (s.startsWith('<?', lt)) { var pe = s.indexOf('?>', lt); if (pe < 0) { throw new Error('Unterminated declaration'); } i = pe + 2; continue; }
      if (s.startsWith('<!', lt)) {
        var depth = 0, j = lt;
        for (; j < s.length; j++) { if (s[j] === '<') { depth++; } else if (s[j] === '>') { depth--; if (depth === 0) { break; } } }
        i = j + 1; continue;
      }
      var gt = lt + 1, quote = null;
      for (; gt < s.length; gt++) {
        var ch = s[gt];
        if (quote) { if (ch === quote) { quote = null; } } else if (ch === '"' || ch === "'") { quote = ch; } else if (ch === '>') { break; }
      }
      if (gt >= s.length) { throw new Error('Unterminated tag'); }
      var inner = s.slice(lt + 1, gt);
      if (inner.charAt(0) === '/') {
        var closing = local(inner.slice(1).trim());
        var top = stack.pop();
        if (!top || top.name !== closing) { throw new Error('Mismatched closing tag </' + closing + '>'); }
      } else {
        var selfClose = inner.charAt(inner.length - 1) === '/';
        if (selfClose) { inner = inner.slice(0, -1); }
        var sp = inner.search(/\s/), rawName = sp < 0 ? inner : inner.slice(0, sp);
        var el = {name: local(rawName), attrs: parseAttrs(sp < 0 ? '' : inner.slice(sp)), children: [], text: ''};
        open(el);
        if (!selfClose) { stack.push(el); }
      }
      i = gt + 1;
    }
    if (stack.length) { throw new Error('Unclosed element <' + stack[stack.length - 1].name + '>'); }
    if (!root) { throw new Error('No XML element found'); }
    return root;
  }

  /** First descendant reached by following the element names in order, or null. */
  function find(node, path) {
    var cur = node;
    var names = Array.isArray(path) ? path : String(path).split('/');
    for (var k = 0; k < names.length && cur; k++) {
      var next = null;
      for (var c = 0; c < cur.children.length; c++) { if (cur.children[c].name === names[k]) { next = cur.children[c]; break; } }
      cur = next;
    }
    return cur;
  }
  /** Direct children with the given name. */
  function all(node, name) { return node ? node.children.filter(function (c) { return c.name === name; }) : []; }
  /** Trimmed text of find(), or ''. */
  function text(node, path) { var n = find(node, path); return n ? n.text.trim() : ''; }
  function escape(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  return {parse: parse, find: find, all: all, text: text, escape: escape};
});
