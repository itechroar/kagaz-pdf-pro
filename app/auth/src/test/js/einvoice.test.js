const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const E = require(path.resolve(__dirname, '../../main/resources/static/kagaz-auth/einvoice.js'));
const PDFLib = require(path.resolve(__dirname, '../../main/resources/static/kagaz-auth/vendor/pdf-lib.min.js'));

const input = () => ({
  number: 'INV-2026-001', issueDate: '2026-11-29', dueDate: '2026-12-29', currency: 'EUR', iban: 'DE89 3704 0044 0532 0130 00', note: 'Thanks & regards',
  seller: {name: 'Acme & Sons GmbH', street: 'Main St 1', postcode: '10115', city: 'Berlin', country: 'DE', vatId: 'DE123456789'},
  buyer: {name: 'Buyer Ltd', street: '5 High Rd', postcode: 'N1 9GU', city: 'London', country: 'GB', vatId: ''},
  lines: [{name: 'Consulting', qty: 3, unit: 'HUR', price: 100, vatRate: 19}, {name: 'Books', qty: 2, unit: 'C62', price: 12.5, vatRate: 7}, {name: 'Export item', qty: 1, unit: 'C62', price: 50, vatRate: 0}]
});

test('built XML round-trips and validates clean', () => {
  const xml = E.buildXml(input());
  const inv = E.parseInvoice(xml);
  assert.strictEqual(inv.number, 'INV-2026-001');
  assert.strictEqual(inv.issueDate, '2026-11-29');
  assert.strictEqual(inv.seller.name, 'Acme & Sons GmbH');
  assert.strictEqual(inv.lines.length, 3);
  assert.strictEqual(inv.totals.lineTotal, 375);
  assert.strictEqual(inv.totals.taxTotal, 58.75);
  assert.strictEqual(inv.totals.grand, 433.75);
  assert.deepStrictEqual(E.validate(inv), []);
});

test('validation catches a tampered total and a missing seller VAT id', () => {
  const xml = E.buildXml(input()).replace('<ram:GrandTotalAmount>433.75', '<ram:GrandTotalAmount>400.00');
  const rules = E.validate(E.parseInvoice(xml)).map((r) => r.rule);
  assert.ok(rules.includes('BR-CO-15'));
  const noVat = E.buildXml(input()).replace(/<ram:SpecifiedTaxRegistration>.*?<\/ram:SpecifiedTaxRegistration>/, '');
  assert.ok(E.validate(E.parseInvoice(noVat)).some((r) => r.rule === 'BR-S-02'));
});

test('input problems are reported together', () => {
  const bad = input(); bad.number = ''; bad.currency = 'eur'; bad.lines = [];
  assert.throws(() => E.buildXml(bad), /Invoice number is required[\s\S]*Currency[\s\S]*at least one line/);
});

test('UBL invoices are read and validated', () => {
  const ubl = `<?xml version="1.0"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<cbc:CustomizationID>urn:cen.eu:en16931:2017</cbc:CustomizationID><cbc:ID>U-1</cbc:ID><cbc:IssueDate>2026-01-05</cbc:IssueDate><cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
<cac:AccountingSupplierParty><cac:Party><cac:PostalAddress><cbc:CityName>Paris</cbc:CityName><cac:Country><cbc:IdentificationCode>FR</cbc:IdentificationCode></cac:Country></cac:PostalAddress><cac:PartyTaxScheme><cbc:CompanyID>FR123</cbc:CompanyID></cac:PartyTaxScheme><cac:PartyLegalEntity><cbc:RegistrationName>Seller SA</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>
<cac:AccountingCustomerParty><cac:Party><cac:PostalAddress><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress><cac:PartyLegalEntity><cbc:RegistrationName>Buyer AG</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
<cac:TaxTotal><cbc:TaxAmount currencyID="EUR">20.00</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">100.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">20.00</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>20</cbc:Percent></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">100.00</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">120.00</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">120.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
<cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="C62">4</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount><cac:Item><cbc:Name>Widget</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>20</cbc:Percent></cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount currencyID="EUR">25.00</cbc:PriceAmount></cac:Price></cac:InvoiceLine></Invoice>`;
  const inv = E.parseInvoice(ubl);
  assert.strictEqual(inv.syntax, 'UBL');
  assert.strictEqual(inv.seller.name, 'Seller SA');
  assert.strictEqual(inv.lines[0].net, 100);
  assert.deepStrictEqual(E.validate(inv), []);
});

test('non-invoice and malformed XML are refused', () => {
  assert.throws(() => E.parseInvoice('<html/>'), /not an e-invoice/);
  assert.throws(() => E.parseInvoice('<a><b></a>'), /Mismatched/);
});

test('hybrid PDF carries the XML and it can be read back', async () => {
  const xml = E.buildXml(input());
  const inv = E.parseInvoice(xml);
  const visual = await E.renderPdf(inv);
  assert.strictEqual(Buffer.from(visual.slice(0, 5)).toString(), '%PDF-');
  const hybrid = await E.attachXml(visual, xml);
  const back = await E.extractXml(hybrid);
  assert.strictEqual(back, xml);
  const doc = await PDFLib.PDFDocument.load(hybrid);
  assert.ok(doc.catalog.lookup(PDFLib.PDFName.of('Metadata')), 'XMP metadata present');
  const raw = Buffer.from(hybrid).toString('latin1');
  assert.ok(raw.includes('/AFRelationship') && raw.includes('/Data'), 'AFRelationship Data present');
  assert.strictEqual(await E.extractXml(visual), null);
});

test('createHybrid output carries the PDF/A-3b structures and embedded fonts', async () => {
  const fs = require('node:fs');
  const vendor = path.resolve(__dirname, '../../main/resources/static/kagaz-auth/vendor');
  const fontkit = require(path.join(vendor, 'fontkit.umd.min.js'));
  global.fontkit = fontkit;
  const fonts = {regular: fs.readFileSync(path.join(vendor, 'DejaVuSans.ttf')), bold: fs.readFileSync(path.join(vendor, 'DejaVuSans-Bold.ttf'))};
  const pdf = await E.createHybrid(E.buildXml(input()), fonts);
  const raw = Buffer.from(pdf).toString('latin1');
  for (const marker of ['/OutputIntents', '/GTS_PDFA1', '/AF', '/FontFile2', '<pdfaid:part>3</pdfaid:part>', '<pdfaid:conformance>B</pdfaid:conformance>']) {
    assert.ok(raw.includes(marker), 'missing ' + marker);
  }
  assert.ok(await E.extractXml(pdf), 'XML still extractable');
});
