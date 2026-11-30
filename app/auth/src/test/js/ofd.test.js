const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const base = path.resolve(__dirname, '../../main/resources/static/kagaz-auth/');
const O = require(path.join(base, 'ofd.js'));
const fflate = require(path.join(base, 'vendor/fflate.js'));
const enc = (s) => new TextEncoder().encode(s);

function sample() {
  return fflate.zipSync({
    'OFD.xml': enc('<ofd:OFD xmlns:ofd="http://www.ofdspec.org/2016" Version="1.0"><ofd:DocBody><ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot></ofd:DocBody></ofd:OFD>'),
    'Doc_0/Document.xml': enc('<ofd:Document xmlns:ofd="http://www.ofdspec.org/2016"><ofd:CommonData><ofd:PageArea><ofd:PhysicalBox>0 0 210 297</ofd:PhysicalBox></ofd:PageArea><ofd:PublicRes>PublicRes.xml</ofd:PublicRes><ofd:DocumentRes>DocumentRes.xml</ofd:DocumentRes></ofd:CommonData><ofd:Pages><ofd:Page ID="1" BaseLoc="Pages/Page_0/Content.xml"/><ofd:Page ID="2" BaseLoc="Pages/Page_1/Content.xml"/></ofd:Pages></ofd:Document>'),
    'Doc_0/PublicRes.xml': enc('<ofd:Res xmlns:ofd="x" BaseLoc="Res"><ofd:Fonts><ofd:Font ID="3" FontName="SimSun" FamilyName="SimSun"/></ofd:Fonts></ofd:Res>'),
    'Doc_0/DocumentRes.xml': enc('<ofd:Res xmlns:ofd="x" BaseLoc="Res"><ofd:MultiMedias><ofd:MultiMedia ID="5" Type="Image"><ofd:MediaFile>img.png</ofd:MediaFile></ofd:MultiMedia></ofd:MultiMedias></ofd:Res>'),
    'Doc_0/Res/img.png': new Uint8Array([137, 80, 78, 71]),
    'Doc_0/Pages/Page_0/Content.xml': enc('<ofd:Page xmlns:ofd="x"><ofd:Content><ofd:Layer ID="9"><ofd:TextObject ID="10" Boundary="20 30 80 10" Font="3" Size="5"><ofd:FillColor Value="255 0 0"/><ofd:TextCode X="0" Y="4" DeltaX="g 2 5">你好</ofd:TextCode></ofd:TextObject><ofd:PathObject ID="11" Boundary="10 10 50 20" LineWidth="0.5" Stroke="true" Fill="true"><ofd:FillColor Value="0 128 0"/><ofd:AbbreviatedData>M 0 0 L 50 0 L 50 20 L 0 20 C</ofd:AbbreviatedData></ofd:PathObject><ofd:ImageObject ID="12" Boundary="100 100 30 30" ResourceID="5"/></ofd:Layer></ofd:Content></ofd:Page>'),
    'Doc_0/Pages/Page_1/Content.xml': enc('<ofd:Page xmlns:ofd="x"><ofd:Area><ofd:PhysicalBox>0 0 100 50</ofd:PhysicalBox></ofd:Area><ofd:Content/></ofd:Page>')
  });
}

test('pages, text, paths, images and fonts are read', () => {
  const m = O.parse(sample());
  assert.strictEqual(m.pages.length, 2);
  assert.deepStrictEqual([m.pages[0].width, m.pages[0].height], [210, 297]);
  assert.deepStrictEqual([m.pages[1].width, m.pages[1].height], [100, 50]);
  const [text, shape, picture] = m.pages[0].objects;
  assert.strictEqual(text.codes[0].text, '你好');
  assert.strictEqual(text.fill, 'rgb(255,0,0)');
  assert.strictEqual(shape.fillIt, true);
  assert.strictEqual(picture.resource, '5');
  assert.strictEqual(m.fonts['3'], 'SimSun');
  assert.ok(m.images['5']);
});

test('glyph advances expand g runs', () => {
  assert.deepStrictEqual(O.advances('g 3 4.5 2', 5), [4.5, 4.5, 4.5, 2]);
  assert.strictEqual(O.advances('', 3), null);
});

test('non-OFD input is refused clearly', () => {
  assert.throws(() => O.parse(enc('nope')), /not an OFD/);
  assert.throws(() => O.parse(fflate.zipSync({'a.txt': enc('x')})), /OFD.xml is missing/);
});

test('template pages, PageBlock nesting, case-mismatched paths and vertical glyph spacing', () => {
  const zip = fflate.zipSync({
    'OFD.xml': enc('<ofd:OFD xmlns:ofd="x"><ofd:DocBody><ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot></ofd:DocBody></ofd:OFD>'),
    'Doc_0/Document.xml': enc('<ofd:Document xmlns:ofd="x"><ofd:CommonData><ofd:TemplatePage ID="2" BaseLoc="Tpls/T/Content.xml"/><ofd:PageArea><ofd:PhysicalBox>0 0 210 140</ofd:PhysicalBox></ofd:PageArea><ofd:DocumentRes>DocumentRes.xml</ofd:DocumentRes></ofd:CommonData><ofd:Pages><ofd:Page ID="1" BaseLoc="Pages/P/Content.xml"/></ofd:Pages></ofd:Document>'),
    'Doc_0/DocumentRes.xml': enc('<ofd:Res xmlns:ofd="x" BaseLoc="Res"><ofd:MultiMedias><ofd:MultiMedia ID="4" Type="Image"><ofd:MediaFile>Image_4.JPEG</ofd:MediaFile></ofd:MultiMedia></ofd:MultiMedias></ofd:Res>'),
    'DOC_0/Res/Image_4.JPEG': new Uint8Array([255, 216]),
    'Doc_0/Tpls/T/Content.xml': enc('<ofd:Page xmlns:ofd="x"><ofd:Content><ofd:Layer ID="1"><ofd:PathObject Boundary="0 0 10 10"><ofd:AbbreviatedData>M 0 0 L 10 10</ofd:AbbreviatedData></ofd:PathObject></ofd:Layer></ofd:Content></ofd:Page>'),
    'Doc_0/Pages/P/Content.xml': enc('<ofd:Page xmlns:ofd="x"><ofd:Template TemplateID="2" ZOrder="Foreground"/><ofd:Content><ofd:Layer ID="3"><ofd:PageBlock ID="4"><ofd:TextObject Boundary="0 0 50 50" Font="1" Size="4"><ofd:TextCode X="0" Y="4" DeltaY="g 2 4.5">abc</ofd:TextCode></ofd:TextObject><ofd:ImageObject Boundary="0 0 5 5" CTM="5 0 0 5 0 0" ResourceID="4"/></ofd:PageBlock></ofd:Layer></ofd:Content></ofd:Page>')
  });
  const m = O.parse(zip);
  assert.deepStrictEqual(m.pages[0].objects.map((o) => o.type), ['text', 'image', 'path'], 'foreground template is drawn last');
  assert.deepStrictEqual(m.pages[0].objects[1].ctm, [5, 0, 0, 5, 0, 0]);
  assert.ok(m.images['4'], 'image found despite DOC_0 vs Doc_0');
  assert.strictEqual(m.pages[0].objects[0].codes[0].deltaY, 'g 2 4.5');
});

module.exports = {sample};
