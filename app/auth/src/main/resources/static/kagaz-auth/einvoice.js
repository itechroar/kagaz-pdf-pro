/**
 * Electronic invoices in the browser: build a Factur-X / ZUGFeRD style hybrid PDF, read invoices
 * back from XML or PDF, draw a readable PDF from XML, and check the EN 16931 core arithmetic and
 * mandatory fields.
 *
 * Output uses the UN/CEFACT Cross Industry Invoice syntax with the plain EN 16931 profile. The PDF
 * that {@link createHybrid} draws itself is PDF/A-3b (embedded fonts, sRGB output intent, XMP
 * identification, associated file); a PDF supplied by the user is only given the attachment and
 * stays whatever it was. The checks in {@link validate} are a subset of the EN 16931 business
 * rules, not the official Schematron.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./xmlmini.js'), require('./vendor/pdf-lib.min.js'), require('./vendor/fontkit.umd.min.js'));
  } else {
    root.KagazEInvoice = factory(root.KagazXml, root.PDFLib, root.fontkit);
  }
})(typeof self !== 'undefined' ? self : this, function (Xml, PDFLib, fontkit) {
  var GUIDELINE = 'urn:cen.eu:en16931:2017';
  var ATTACHMENT_NAME = 'factur-x.xml';
  var TOLERANCE = 0.011;

  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function money(n) { return (Math.round(n * 100) / 100).toFixed(2); }
  function num(s) { var n = Number(String(s).trim()); return s === '' || s === null || s === undefined || isNaN(n) ? null : n; }
  function compactDate(iso) { return iso.replace(/-/g, ''); }
  function isoDate(s) {
    s = String(s || '').trim();
    return /^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6) : s;
  }
  function validIsoDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { return false; }
    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }

  /** Totals and VAT breakdown for form input: lines of {name, qty, unit, price, vatRate}. */
  function compute(lines) {
    var breakdown = {}, lineTotal = 0;
    var computed = lines.map(function (l, i) {
      var net = round2(l.qty * l.price), rate = l.vatRate || 0;
      lineTotal += net;
      var key = String(rate);
      if (!breakdown[key]) { breakdown[key] = {category: rate > 0 ? 'S' : 'Z', rate: rate, basis: 0, amount: 0}; }
      breakdown[key].basis += net;
      return {id: String(i + 1), name: l.name, qty: l.qty, unit: l.unit || 'C62', price: l.price, net: net, vatCategory: rate > 0 ? 'S' : 'Z', vatRate: rate};
    });
    var taxes = Object.keys(breakdown).map(function (k) {
      var t = breakdown[k]; t.basis = round2(t.basis); t.amount = round2(t.basis * t.rate / 100); return t;
    });
    var taxTotal = round2(taxes.reduce(function (a, t) { return a + t.amount; }, 0));
    lineTotal = round2(lineTotal);
    return {lines: computed, taxes: taxes, totals: {lineTotal: lineTotal, taxBasis: lineTotal, taxTotal: taxTotal, grand: round2(lineTotal + taxTotal), prepaid: 0, due: round2(lineTotal + taxTotal)}};
  }

  /** Problems with the form input that would make an invalid invoice; empty when usable. */
  function checkInput(inv) {
    var p = [];
    if (!inv.number) { p.push('Invoice number is required.'); }
    if (!validIsoDate(inv.issueDate || '')) { p.push('Invoice date must be a valid date.'); }
    if (inv.dueDate && !validIsoDate(inv.dueDate)) { p.push('Due date must be a valid date.'); }
    if (!/^[A-Z]{3}$/.test(inv.currency || '')) { p.push('Currency must be a 3-letter code such as EUR.'); }
    ['seller', 'buyer'].forEach(function (who) {
      var party = inv[who] || {}, label = who === 'seller' ? 'Seller' : 'Buyer';
      if (!party.name) { p.push(label + ' name is required.'); }
      if (!/^[A-Z]{2}$/.test(party.country || '')) { p.push(label + ' country must be a 2-letter code such as DE.'); }
    });
    if (!inv.seller || !inv.seller.vatId) { p.push('Seller VAT ID is required for VAT-rated invoices.'); }
    if (!inv.lines || !inv.lines.length) { p.push('Add at least one line.'); }
    (inv.lines || []).forEach(function (l, i) {
      if (!l.name) { p.push('Line ' + (i + 1) + ' needs a description.'); }
      if (!(l.qty > 0)) { p.push('Line ' + (i + 1) + ' quantity must be above zero.'); }
      if (l.price === null || isNaN(l.price) || l.price < 0) { p.push('Line ' + (i + 1) + ' price must be zero or more.'); }
      if (l.vatRate !== undefined && (isNaN(l.vatRate) || l.vatRate < 0 || l.vatRate > 100)) { p.push('Line ' + (i + 1) + ' VAT rate must be between 0 and 100.'); }
    });
    return p;
  }

  function party(tag, p, withTax) {
    var e = Xml.escape;
    return '<ram:' + tag + '><ram:Name>' + e(p.name) + '</ram:Name><ram:PostalTradeAddress>' +
      (p.postcode ? '<ram:PostcodeCode>' + e(p.postcode) + '</ram:PostcodeCode>' : '') +
      (p.street ? '<ram:LineOne>' + e(p.street) + '</ram:LineOne>' : '') +
      (p.city ? '<ram:CityName>' + e(p.city) + '</ram:CityName>' : '') +
      '<ram:CountryID>' + e(p.country) + '</ram:CountryID></ram:PostalTradeAddress>' +
      (withTax && p.vatId ? '<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">' + e(p.vatId) + '</ram:ID></ram:SpecifiedTaxRegistration>' : '') +
      '</ram:' + tag + '>';
  }

  /** Cross Industry Invoice XML for form input. Throws with the list of problems if unusable. */
  function buildXml(inv) {
    var problems = checkInput(inv);
    if (problems.length) { throw new Error(problems.join(' ')); }
    var c = compute(inv.lines), e = Xml.escape, cur = e(inv.currency);
    var x = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"' +
      ' xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"' +
      ' xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">\n' +
      '<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>' + GUIDELINE + '</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>\n' +
      '<rsm:ExchangedDocument><ram:ID>' + e(inv.number) + '</ram:ID><ram:TypeCode>380</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">' + compactDate(inv.issueDate) + '</udt:DateTimeString></ram:IssueDateTime>' +
      (inv.note ? '<ram:IncludedNote><ram:Content>' + e(inv.note) + '</ram:Content></ram:IncludedNote>' : '') + '</rsm:ExchangedDocument>\n' +
      '<rsm:SupplyChainTradeTransaction>\n';
    c.lines.forEach(function (l) {
      x += '<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>' + l.id + '</ram:LineID></ram:AssociatedDocumentLineDocument>' +
        '<ram:SpecifiedTradeProduct><ram:Name>' + e(l.name) + '</ram:Name></ram:SpecifiedTradeProduct>' +
        '<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>' + money(l.price) + '</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>' +
        '<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="' + e(l.unit) + '">' + l.qty + '</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>' +
        '<ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>' + l.vatCategory + '</ram:CategoryCode><ram:RateApplicablePercent>' + money(l.vatRate) + '</ram:RateApplicablePercent></ram:ApplicableTradeTax>' +
        '<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>' + money(l.net) + '</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>\n';
    });
    x += '<ram:ApplicableHeaderTradeAgreement>' + party('SellerTradeParty', inv.seller, true) + party('BuyerTradeParty', inv.buyer, false) + '</ram:ApplicableHeaderTradeAgreement>\n' +
      '<ram:ApplicableHeaderTradeDelivery/>\n<ram:ApplicableHeaderTradeSettlement><ram:InvoiceCurrencyCode>' + cur + '</ram:InvoiceCurrencyCode>';
    if (inv.iban) {
      x += '<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>' + e(inv.iban.replace(/\s+/g, '')) + '</ram:IBANID></ram:PayeePartyCreditorFinancialAccount></ram:SpecifiedTradeSettlementPaymentMeans>';
    }
    c.taxes.forEach(function (t) {
      x += '<ram:ApplicableTradeTax><ram:CalculatedAmount>' + money(t.amount) + '</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>' + money(t.basis) + '</ram:BasisAmount><ram:CategoryCode>' + t.category + '</ram:CategoryCode><ram:RateApplicablePercent>' + money(t.rate) + '</ram:RateApplicablePercent></ram:ApplicableTradeTax>';
    });
    if (inv.dueDate) {
      x += '<ram:SpecifiedTradePaymentTerms><ram:DueDateDateTime><udt:DateTimeString format="102">' + compactDate(inv.dueDate) + '</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>';
    }
    var t = c.totals;
    x += '<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>' + money(t.lineTotal) + '</ram:LineTotalAmount><ram:TaxBasisTotalAmount>' + money(t.taxBasis) + '</ram:TaxBasisTotalAmount>' +
      '<ram:TaxTotalAmount currencyID="' + cur + '">' + money(t.taxTotal) + '</ram:TaxTotalAmount><ram:GrandTotalAmount>' + money(t.grand) + '</ram:GrandTotalAmount><ram:DuePayableAmount>' + money(t.due) + '</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>' +
      '</ram:ApplicableHeaderTradeSettlement>\n</rsm:SupplyChainTradeTransaction>\n</rsm:CrossIndustryInvoice>\n';
    return x;
  }

  function ciiParty(node) {
    if (!node) { return {name: '', street: '', postcode: '', city: '', country: '', vatId: ''}; }
    var addr = Xml.find(node, 'PostalTradeAddress'), vat = '';
    Xml.all(node, 'SpecifiedTaxRegistration').forEach(function (r) { var id = Xml.find(r, 'ID'); if (id && (id.attrs.schemeID === 'VA' || !vat)) { vat = id.text.trim(); } });
    return {name: Xml.text(node, 'Name'), street: Xml.text(addr, 'LineOne'), postcode: Xml.text(addr, 'PostcodeCode'), city: Xml.text(addr, 'CityName'), country: Xml.text(addr, 'CountryID'), vatId: vat};
  }

  function readCii(r) {
    var tx = Xml.find(r, 'SupplyChainTradeTransaction'), agr = Xml.find(tx, 'ApplicableHeaderTradeAgreement'), set = Xml.find(tx, 'ApplicableHeaderTradeSettlement');
    var sum = Xml.find(set, 'SpecifiedTradeSettlementHeaderMonetarySummation');
    var inv = {
      syntax: 'CII', guideline: Xml.text(r, 'ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID'),
      number: Xml.text(r, 'ExchangedDocument/ID'), typeCode: Xml.text(r, 'ExchangedDocument/TypeCode'),
      issueDate: isoDate(Xml.text(r, 'ExchangedDocument/IssueDateTime/DateTimeString')),
      dueDate: isoDate(Xml.text(set, 'SpecifiedTradePaymentTerms/DueDateDateTime/DateTimeString')),
      currency: Xml.text(set, 'InvoiceCurrencyCode'), seller: ciiParty(Xml.find(agr, 'SellerTradeParty')), buyer: ciiParty(Xml.find(agr, 'BuyerTradeParty')),
      note: Xml.text(r, 'ExchangedDocument/IncludedNote/Content'), iban: Xml.text(set, 'SpecifiedTradeSettlementPaymentMeans/PayeePartyCreditorFinancialAccount/IBANID'),
      lines: [], taxes: [], totals: {}
    };
    Xml.all(tx, 'IncludedSupplyChainTradeLineItem').forEach(function (li) {
      var q = Xml.find(li, 'SpecifiedLineTradeDelivery/BilledQuantity'), st = Xml.find(li, 'SpecifiedLineTradeSettlement');
      inv.lines.push({
        id: Xml.text(li, 'AssociatedDocumentLineDocument/LineID'), name: Xml.text(li, 'SpecifiedTradeProduct/Name'), qty: num(q ? q.text.trim() : ''), unit: q ? (q.attrs.unitCode || '') : '',
        price: num(Xml.text(li, 'SpecifiedLineTradeAgreement/NetPriceProductTradePrice/ChargeAmount')), net: num(Xml.text(st, 'SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount')),
        vatCategory: Xml.text(st, 'ApplicableTradeTax/CategoryCode'), vatRate: num(Xml.text(st, 'ApplicableTradeTax/RateApplicablePercent'))
      });
    });
    Xml.all(set, 'ApplicableTradeTax').forEach(function (t) {
      inv.taxes.push({category: Xml.text(t, 'CategoryCode'), rate: num(Xml.text(t, 'RateApplicablePercent')), basis: num(Xml.text(t, 'BasisAmount')), amount: num(Xml.text(t, 'CalculatedAmount'))});
    });
    inv.totals = {lineTotal: num(Xml.text(sum, 'LineTotalAmount')), taxBasis: num(Xml.text(sum, 'TaxBasisTotalAmount')), taxTotal: num(Xml.text(sum, 'TaxTotalAmount')),
      grand: num(Xml.text(sum, 'GrandTotalAmount')), prepaid: num(Xml.text(sum, 'TotalPrepaidAmount')) || 0, due: num(Xml.text(sum, 'DuePayableAmount'))};
    return inv;
  }

  function ublParty(node) {
    var p = Xml.find(node, 'Party');
    if (!p) { return {name: '', street: '', postcode: '', city: '', country: '', vatId: ''}; }
    var a = Xml.find(p, 'PostalAddress');
    return {name: Xml.text(p, 'PartyLegalEntity/RegistrationName') || Xml.text(p, 'PartyName/Name'), street: Xml.text(a, 'StreetName'), postcode: Xml.text(a, 'PostalZone'), city: Xml.text(a, 'CityName'),
      country: Xml.text(a, 'Country/IdentificationCode'), vatId: Xml.text(p, 'PartyTaxScheme/CompanyID')};
  }

  function readUbl(r) {
    var credit = r.name === 'CreditNote', lineName = credit ? 'CreditNoteLine' : 'InvoiceLine', qtyName = credit ? 'CreditedQuantity' : 'InvoicedQuantity';
    var legal = Xml.find(r, 'LegalMonetaryTotal'), tt = Xml.find(r, 'TaxTotal');
    var inv = {
      syntax: 'UBL', guideline: Xml.text(r, 'CustomizationID'), number: Xml.text(r, 'ID'), typeCode: Xml.text(r, credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode') || (credit ? '381' : ''),
      issueDate: isoDate(Xml.text(r, 'IssueDate')), dueDate: isoDate(Xml.text(r, 'DueDate')), currency: Xml.text(r, 'DocumentCurrencyCode'),
      seller: ublParty(Xml.find(r, 'AccountingSupplierParty')), buyer: ublParty(Xml.find(r, 'AccountingCustomerParty')), note: Xml.text(r, 'Note'),
      iban: Xml.text(r, 'PaymentMeans/PayeeFinancialAccount/ID'), lines: [], taxes: [], totals: {}
    };
    Xml.all(r, lineName).forEach(function (li) {
      var q = Xml.find(li, qtyName), cat = Xml.find(li, 'Item/ClassifiedTaxCategory');
      inv.lines.push({id: Xml.text(li, 'ID'), name: Xml.text(li, 'Item/Name'), qty: num(q ? q.text.trim() : ''), unit: q ? (q.attrs.unitCode || '') : '', price: num(Xml.text(li, 'Price/PriceAmount')),
        net: num(Xml.text(li, 'LineExtensionAmount')), vatCategory: Xml.text(cat, 'ID'), vatRate: num(Xml.text(cat, 'Percent'))});
    });
    Xml.all(tt, 'TaxSubtotal').forEach(function (s) {
      inv.taxes.push({category: Xml.text(s, 'TaxCategory/ID'), rate: num(Xml.text(s, 'TaxCategory/Percent')), basis: num(Xml.text(s, 'TaxableAmount')), amount: num(Xml.text(s, 'TaxAmount'))});
    });
    inv.totals = {lineTotal: num(Xml.text(legal, 'LineExtensionAmount')), taxBasis: num(Xml.text(legal, 'TaxExclusiveAmount')), taxTotal: num(Xml.text(tt, 'TaxAmount')),
      grand: num(Xml.text(legal, 'TaxInclusiveAmount')), prepaid: num(Xml.text(legal, 'PrepaidAmount')) || 0, due: num(Xml.text(legal, 'PayableAmount'))};
    return inv;
  }

  /** Normalised invoice from CII or UBL XML text. Throws when the XML is malformed or not an invoice. */
  function parseInvoice(xml) {
    var r = Xml.parse(xml);
    if (r.name === 'CrossIndustryInvoice') { return readCii(r); }
    if (r.name === 'Invoice' || r.name === 'CreditNote') { return readUbl(r); }
    throw new Error('This is not an e-invoice: expected CrossIndustryInvoice (CII) or Invoice/CreditNote (UBL), found <' + r.name + '>.');
  }

  function near(a, b, tol) { return a !== null && b !== null && a !== undefined && b !== undefined && Math.abs(a - b) <= (tol || TOLERANCE); }

  /** EN 16931 core rule results for a normalised invoice: [{level, rule, message}]. Empty list means no findings. */
  function validate(inv) {
    var out = [];
    function err(rule, message) { out.push({level: 'error', rule: rule, message: message}); }
    if (!inv.guideline) { err('BR-1', 'Specification identifier is missing.'); }
    if (!inv.number) { err('BR-2', 'Invoice number is missing.'); }
    if (!validIsoDate(inv.issueDate || '')) { err('BR-3', 'Invoice issue date is missing or not a valid date.'); }
    if (!inv.typeCode) { err('BR-4', 'Invoice type code is missing.'); }
    if (!/^[A-Z]{3}$/.test(inv.currency || '')) { err('BR-5', 'Invoice currency code is missing or not a 3-letter code.'); }
    if (!inv.seller.name) { err('BR-6', 'Seller name is missing.'); }
    if (!inv.buyer.name) { err('BR-7', 'Buyer name is missing.'); }
    if (!/^[A-Z]{2}$/.test(inv.seller.country || '')) { err('BR-9', 'Seller country code is missing or not a 2-letter code.'); }
    if (!/^[A-Z]{2}$/.test(inv.buyer.country || '')) { err('BR-11', 'Buyer country code is missing or not a 2-letter code.'); }
    if (!inv.lines.length) { err('BR-16', 'The invoice has no lines.'); }
    var t = inv.totals, sum = 0, lineOk = true;
    inv.lines.forEach(function (l, i) {
      var n = i + 1;
      if (l.qty === null) { err('BR-22', 'Line ' + n + ' has no quantity.'); lineOk = false; }
      if (l.net === null) { err('BR-24', 'Line ' + n + ' has no line net amount.'); lineOk = false; }
      if (l.price === null) { err('BR-26', 'Line ' + n + ' has no net price.'); }
      if (!l.name) { err('BR-25', 'Line ' + n + ' has no item name.'); }
      if (!l.vatCategory) { err('BR-CO-4', 'Line ' + n + ' has no VAT category.'); }
      if (l.qty !== null && l.price !== null && l.net !== null && !near(round2(l.qty * l.price), l.net)) {
        err('BR-CO-LINE', 'Line ' + n + ' amount ' + money(l.net) + ' does not equal quantity x price (' + money(l.qty * l.price) + ').');
      }
      if (l.net !== null) { sum += l.net; }
    });
    if (t.lineTotal === null) { err('BR-12', 'Sum of invoice line net amounts is missing.'); }
    else if (lineOk && inv.lines.length && !near(round2(sum), t.lineTotal)) { err('BR-CO-10', 'Sum of line net amounts (' + money(sum) + ') differs from the stated total (' + money(t.lineTotal) + ').'); }
    if (t.taxBasis === null) { err('BR-13', 'Invoice total without VAT is missing.'); }
    else if (t.lineTotal !== null && !near(t.lineTotal, t.taxBasis)) { err('BR-CO-13', 'Total without VAT (' + money(t.taxBasis) + ') differs from the sum of lines (' + money(t.lineTotal) + ').'); }
    if (t.grand === null) { err('BR-14', 'Invoice total with VAT is missing.'); }
    else if (t.taxBasis !== null && t.taxTotal !== null && !near(t.grand, t.taxBasis + t.taxTotal)) { err('BR-CO-15', 'Total with VAT (' + money(t.grand) + ') is not total without VAT plus VAT (' + money(t.taxBasis + t.taxTotal) + ').'); }
    if (t.due === null) { err('BR-15', 'Amount due for payment is missing.'); }
    else if (t.grand !== null && !near(t.due, t.grand - (t.prepaid || 0))) { err('BR-CO-16', 'Amount due (' + money(t.due) + ') is not the total with VAT minus prepaid amounts.'); }
    if (!inv.taxes.length) { err('BR-CO-18', 'The invoice needs at least one VAT breakdown.'); }
    var taxSum = 0;
    inv.taxes.forEach(function (x, i) {
      var n = i + 1;
      if (x.basis === null || x.amount === null || !x.category) { err('BR-45', 'VAT breakdown ' + n + ' is missing its taxable amount, VAT amount or category.'); return; }
      taxSum += x.amount;
      var linesAtRate = inv.lines.filter(function (l) { return l.vatCategory === x.category && near(l.vatRate || 0, x.rate || 0, 0.0001); });
      var basis = linesAtRate.reduce(function (a, l) { return a + (l.net || 0); }, 0);
      if (!near(round2(basis), x.basis)) { err('BR-S-08', 'VAT breakdown ' + n + ' taxable amount (' + money(x.basis) + ') differs from the lines at that rate (' + money(basis) + ').'); }
      if (x.rate !== null && !near(round2(x.basis * x.rate / 100), x.amount)) { err('BR-CO-17', 'VAT breakdown ' + n + ' amount (' + money(x.amount) + ') is not basis x rate (' + money(x.basis * x.rate / 100) + ').'); }
      if (x.category === 'S' && !inv.seller.vatId) { err('BR-S-02', 'Seller VAT identifier is required when VAT category S is used.'); }
    });
    if (t.taxTotal !== null && inv.taxes.length && !near(round2(taxSum), t.taxTotal)) { err('BR-CO-14', 'Total VAT (' + money(t.taxTotal) + ') differs from the sum of VAT breakdowns (' + money(taxSum) + ').'); }
    return out;
  }

  function latinOnly(s) { return String(s === null || s === undefined ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/€/g, 'EUR').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'); }

  function printable(s) { return String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' '); }

  /**
   * Readable A4 PDF of a normalised invoice. With fontBytes {regular, bold} (TrueType) the fonts
   * are embedded and Latin, Greek and Cyrillic text is kept; without, text is limited to Latin-1.
   * Resolves to Uint8Array.
   */
  function renderPdf(inv, fontBytes) {
    var P = PDFLib, embedded = !!fontBytes, latin = embedded ? printable : latinOnly;
    return P.PDFDocument.create().then(function (doc) {
      if (embedded) { doc.registerFontkit(fontkit); }
      var pair = embedded ? [doc.embedFont(fontBytes.regular, {subset: true}), doc.embedFont(fontBytes.bold, {subset: true})] : [doc.embedFont(P.StandardFonts.Helvetica), doc.embedFont(P.StandardFonts.HelveticaBold)];
      return Promise.all(pair).then(function (fonts) {
        var f = fonts[0], b = fonts[1], W = 595, H = 842, M = 48, page = doc.addPage([W, H]), y = H - M, ink = P.rgb(0.1, 0.1, 0.1), grey = P.rgb(0.4, 0.4, 0.4);
        function draw(text, x, size, bold, color) { page.drawText(latin(text), {x: x, y: y, size: size, font: bold ? b : f, color: color || ink}); }
        function drawRight(text, xr, size, bold) { var s = latin(text), w = (bold ? b : f).widthOfTextAtSize(s, size); page.drawText(s, {x: xr - w, y: y, size: size, font: bold ? b : f, color: ink}); }
        function fit(text, w, size) { var s = latin(text); while (s.length > 1 && f.widthOfTextAtSize(s, size) > w) { s = s.slice(0, -1); } return s; }
        function line(h) { y -= h; }
        function ensure(h) { if (y - h < M) { page = doc.addPage([W, H]); y = H - M; } }
        draw(inv.typeCode === '381' ? 'CREDIT NOTE' : 'INVOICE', M, 22, true); drawRight('No. ' + inv.number, W - M, 12, true); line(18);
        drawRight('Date: ' + inv.issueDate, W - M, 10, false); if (inv.dueDate) { line(13); drawRight('Due: ' + inv.dueDate, W - M, 10, false); }
        line(30);
        var sy = y;
        [['From', inv.seller], ['Bill to', inv.buyer]].forEach(function (pair, col) {
          var x = M + col * 260, p = pair[1]; y = sy;
          draw(pair[0], x, 8, true, grey); line(13);
          draw(fit(p.name, 235, 11), x, 11, true); line(13);
          [p.street, [p.postcode, p.city].filter(Boolean).join(' '), p.country, p.vatId ? 'VAT ID: ' + p.vatId : ''].filter(Boolean).forEach(function (l) { draw(fit(l, 235, 10), x, 10, false); line(12); });
        });
        y = sy - 100;
        var cols = {desc: M, qty: 330, price: 410, vat: 450, total: W - M};
        page.drawRectangle({x: M - 4, y: y - 5, width: W - 2 * M + 8, height: 18, color: P.rgb(0.93, 0.94, 0.96)});
        draw('Description', cols.desc, 9, true); drawRight('Qty', cols.qty + 30, 9, true); drawRight('Price', cols.price + 30, 9, true); drawRight('VAT %', cols.vat + 30, 9, true); drawRight('Amount', cols.total, 9, true); line(22);
        inv.lines.forEach(function (l) {
          ensure(16);
          draw(fit(l.name, 265, 10), cols.desc, 10, false); drawRight(String(l.qty === null ? '' : l.qty) + (l.unit && l.unit !== 'C62' ? ' ' + l.unit : ''), cols.qty + 30, 10, false);
          drawRight(l.price === null ? '' : money(l.price), cols.price + 30, 10, false); drawRight(l.vatRate === null ? '' : money(l.vatRate), cols.vat + 30, 10, false); drawRight(l.net === null ? '' : money(l.net), cols.total, 10, false); line(16);
        });
        ensure(110); line(6);
        page.drawLine({start: {x: 330, y: y + 10}, end: {x: W - M, y: y + 10}, thickness: 0.7, color: grey});
        var t = inv.totals, cur = inv.currency;
        function row(label, value, bold) { draw(label, 330, 10, bold); drawRight(value, W - M, 10, bold); line(15); }
        row('Total without VAT', money(t.taxBasis === null ? 0 : t.taxBasis) + ' ' + cur, false);
        inv.taxes.forEach(function (x) { row('VAT ' + money(x.rate || 0) + '% on ' + money(x.basis || 0), money(x.amount || 0) + ' ' + cur, false); });
        row('Total with VAT', money(t.grand === null ? 0 : t.grand) + ' ' + cur, true);
        if (t.prepaid) { row('Prepaid', money(t.prepaid) + ' ' + cur, false); }
        row('Amount due', money(t.due === null ? 0 : t.due) + ' ' + cur, true);
        line(10);
        if (inv.iban) { ensure(30); draw('Pay to IBAN: ' + inv.iban, M, 10, false); line(14); }
        if (inv.note) { ensure(30); draw(fit(inv.note, W - 2 * M, 10), M, 10, false); line(14); }
        return doc.save();
      });
    });
  }

  function fxProperty(name, description) {
    return '<rdf:li rdf:parseType="Resource"><pdfaProperty:name>' + name + '</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>' + description + '</pdfaProperty:description></rdf:li>';
  }

  /** XMP packet; with pdfa it also carries the PDF/A-3b identification and the extension schema that declares the fx properties. */
  function xmpPacket(inv, level, when, pdfa) {
    var e = Xml.escape, now = when.toISOString().replace(/\.\d+Z$/, 'Z');
    var x = '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">';
    if (pdfa) { x += '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>'; }
    x += '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">' + e('Invoice ' + inv.number) + '</rdf:li></rdf:Alt></dc:title></rdf:Description>' +
      '<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>Kagaz Studio</xmp:CreatorTool><xmp:CreateDate>' + now + '</xmp:CreateDate><xmp:ModifyDate>' + now + '</xmp:ModifyDate></rdf:Description>' +
      '<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>Kagaz Studio</pdf:Producer></rdf:Description>';
    if (pdfa) {
      x += '<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">' +
        '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>' +
        '<pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix>' +
        '<pdfaSchema:property><rdf:Seq>' + fxProperty('DocumentFileName', 'name of the embedded XML invoice file') + fxProperty('DocumentType', 'INVOICE') + fxProperty('Version', 'The actual version of the Factur-X XML schema') + fxProperty('ConformanceLevel', 'The conformance level of the embedded Factur-X data') +
        '</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>';
    }
    return x + '<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>' + ATTACHMENT_NAME + '</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>' + level + '</fx:ConformanceLevel></rdf:Description>' +
      '</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>';
  }

  /** Minimal sRGB (IEC 61966-2.1 primaries and curve) ICC v2 display profile, written out here so no third-party profile is bundled. */
  function srgbProfile() {
    function fixed(v) { return Math.round(v * 65536); }
    function tag(sig) { return Array.prototype.map.call(sig, function (c) { return c.charCodeAt(0); }); }
    var chunks = {}, order = ['desc', 'cprt', 'wtpt', 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC'];
    function u32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
    function xyz(x, y, z) { return [].concat(tag('XYZ '), u32(0), u32(fixed(x)), u32(fixed(y)), u32(fixed(z))); }
    function ascii(text) { return Array.prototype.map.call(text, function (c) { return c.charCodeAt(0); }).concat([0]); }
    var desc = ascii('sRGB'), copyright = ascii('Public domain');
    chunks.desc = [].concat(tag('desc'), u32(0), u32(desc.length), desc, u32(0), u32(0), [0, 0], [0], new Array(67).fill(0));
    chunks.cprt = [].concat(tag('text'), u32(0), copyright);
    chunks.wtpt = xyz(0.9642, 1.0, 0.8249);
    chunks.rXYZ = xyz(0.43607, 0.22249, 0.01392);
    chunks.gXYZ = xyz(0.38515, 0.71687, 0.09708);
    chunks.bXYZ = xyz(0.14307, 0.06061, 0.71410);
    var curve = [].concat(tag('curv'), u32(0), u32(1024));
    for (var i = 0; i < 1024; i++) {
      var c = i / 1023, lin = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4), v = Math.round(lin * 65535);
      curve.push((v >> 8) & 255, v & 255);
    }
    chunks.rTRC = curve;
    var count = 9, offset = 128 + 4 + count * 12, entries = [], body = [], where = {};
    order.forEach(function (name) {
      var data = chunks[name]; where[name] = offset + body.length;
      body = body.concat(data); while (body.length % 4) { body.push(0); }
    });
    ['desc', 'cprt', 'wtpt', 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC'].forEach(function (name) {
      var src = /TRC$/.test(name) ? 'rTRC' : name, len = chunks[src].length;
      entries = entries.concat(tag(name), u32(where[src]), u32(len));
    });
    var size = offset + body.length, header = new Array(128).fill(0);
    function put(at, bytes) { for (var k = 0; k < bytes.length; k++) { header[at + k] = bytes[k]; } }
    put(0, u32(size)); put(8, [2, 0x10, 0, 0]); put(12, tag('mntr')); put(16, tag('RGB ')); put(20, tag('XYZ '));
    put(24, [0x07, 0xE0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]); put(36, tag('acsp'));
    put(68, u32(fixed(0.9642))); put(72, u32(fixed(1.0))); put(76, u32(fixed(0.8249)));
    return new Uint8Array([].concat(header, u32(count), entries, body));
  }

  function randomHex(bytes) {
    var a = new Uint8Array(bytes); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /** Associated-files array and PDF/A-3 colour/ID requirements for a document that already carries the attachment. */
  function makePdfa3(doc, inv, when) {
    var P = PDFLib, ctx = doc.context;
    var profile = ctx.stream(srgbProfile(), {N: 3});
    var intent = ctx.obj({Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: P.PDFString.of('sRGB'), Info: P.PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: ctx.register(profile)});
    doc.catalog.set(P.PDFName.of('OutputIntents'), ctx.obj([ctx.register(intent)]));
    var id = P.PDFHexString.of(randomHex(16));
    ctx.trailerInfo.ID = ctx.obj([id, id]);
    doc.setProducer('Kagaz Studio'); doc.setCreator('Kagaz Studio'); doc.setCreationDate(when); doc.setModificationDate(when);
  }

  function attachWith(doc, xml, inv, pdfa) {
    var P = PDFLib, enc = new TextEncoder(), when = new Date(Math.floor(Date.now() / 1000) * 1000);
    return doc.attach(enc.encode(xml), ATTACHMENT_NAME, {mimeType: 'text/xml', description: 'Factur-X Invoice', creationDate: when, modificationDate: when, afRelationship: P.AFRelationship.Data}).then(function () {
      return doc.flush();
    }).then(function () {
      var ctx = doc.context, names = doc.catalog.lookup(P.PDFName.of('Names')), ef = names.lookup(P.PDFName.of('EmbeddedFiles')), list = ef.lookup(P.PDFName.of('Names'));
      doc.catalog.set(P.PDFName.of('AF'), ctx.obj([list.get(1)]));
      var meta = ctx.stream(enc.encode(xmpPacket(inv, 'EN 16931', when, pdfa)), {Type: 'Metadata', Subtype: 'XML'});
      doc.catalog.set(P.PDFName.of('Metadata'), ctx.register(meta));
      doc.setTitle('Invoice ' + inv.number);
      if (pdfa) { makePdfa3(doc, inv, when); }
      return doc.save({useObjectStreams: false});
    });
  }

  /** Embeds the invoice XML in a PDF as factur-x.xml (AFRelationship Data) with Factur-X XMP metadata. The PDF keeps whatever conformance it had. Resolves to Uint8Array. */
  function attachXml(pdfBytes, xml) {
    return PDFLib.PDFDocument.load(pdfBytes, {ignoreEncryption: false}).then(function (doc) { return attachWith(doc, xml, parseInvoice(xml), false); });
  }

  /** Draws the invoice with embedded fonts and attaches the XML, as PDF/A-3b. fontBytes is {regular, bold}. Resolves to Uint8Array. */
  function createHybrid(xml, fontBytes) {
    var inv = parseInvoice(xml);
    return renderPdf(inv, fontBytes).then(function (pdf) { return PDFLib.PDFDocument.load(pdf); }).then(function (doc) { return attachWith(doc, xml, inv, true); });
  }

  /** All embedded files of a PDF as [{name, bytes}]. */
  function embeddedFiles(pdfBytes) {
    var P = PDFLib;
    return P.PDFDocument.load(pdfBytes).then(function (doc) {
      var found = [], ctx = doc.context;
      function walk(node, depth) {
        node = ctx.lookup(node);
        if (!node || depth > 12) { return; }
        var kids = node.lookup && node.lookup(P.PDFName.of('Kids'));
        if (kids instanceof P.PDFArray) { for (var k = 0; k < kids.size(); k++) { walk(kids.get(k), depth + 1); } }
        var names = node.lookup && node.lookup(P.PDFName.of('Names'));
        if (names instanceof P.PDFArray) {
          for (var i = 0; i + 1 < names.size(); i += 2) {
            var label = names.lookup(i), spec = names.lookup(i + 1);
            var ef = spec && spec.lookup ? spec.lookup(P.PDFName.of('EF')) : null, stream = ef && ef.lookup ? (ef.lookup(P.PDFName.of('UF')) || ef.lookup(P.PDFName.of('F'))) : null;
            if (stream && stream.contents !== undefined) {
              var name = label && label.decodeText ? label.decodeText() : String(i);
              found.push({name: name, bytes: stream instanceof P.PDFRawStream ? P.decodePDFRawStream(stream).decode() : stream.getContents()});
            }
          }
        }
      }
      var names = doc.catalog.lookup(P.PDFName.of('Names'));
      var ef = names && names.lookup ? names.lookup(P.PDFName.of('EmbeddedFiles')) : null;
      if (ef) { walk(ef, 0); }
      return found;
    });
  }

  /** Invoice XML text from a PDF's attachments: prefers factur-x.xml / zugferd-invoice.xml / xrechnung.xml, else the first XML. Null when none. */
  function extractXml(pdfBytes) {
    return embeddedFiles(pdfBytes).then(function (files) {
      var xmls = files.filter(function (f) { return /\.xml$/i.test(f.name); });
      var preferred = xmls.filter(function (f) { return /^(factur-x|zugferd-invoice|xrechnung|ZUGFeRD-invoice)\.xml$/i.test(f.name); })[0] || xmls[0];
      return preferred ? new TextDecoder('utf-8').decode(preferred.bytes) : null;
    });
  }

  return {buildXml: buildXml, parseInvoice: parseInvoice, validate: validate, renderPdf: renderPdf, attachXml: attachXml, createHybrid: createHybrid, srgbProfile: srgbProfile, extractXml: extractXml, embeddedFiles: embeddedFiles, compute: compute, checkInput: checkInput, ATTACHMENT_NAME: ATTACHMENT_NAME};
});
