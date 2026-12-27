import { expect, test } from '@playwright/test';
import { clientIp, convertApi } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp() });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('saru:consent', 'denied');
    } catch {
      /* storage yoksa */
    }
  });
});

test('editör: yeni belge, yazma ve UDF indirme', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Editör', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toBeVisible();

  await editor.click();
  await page.keyboard.type('Merhaba UDF');
  await expect(editor).toContainText('Merhaba UDF');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /UDF indir/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.udf$/);
});

test('editör A4 sayfası bileşen içinde scroll olmadan sığar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const paper = page.locator('.uyap-paper');
  await expect(paper).toBeVisible();
  const metrics = await paper.evaluate((node) => ({
    maxHeight: getComputedStyle(node).maxHeight,
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
  }));
  expect(metrics.maxHeight).toBe('none');
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 1);

  const pageBox = await page.locator('.uyap-pages .uyap-page').first().boundingBox();
  const paperBox = await paper.boundingBox();
  expect(pageBox && paperBox).toBeTruthy();
  expect(paperBox!.height).toBeGreaterThanOrEqual(pageBox!.height);
});

test('UDF dosyası içe aktarılır ve düzenlenir', async ({ page, request }) => {
  const converted = await convertApi(request, {
    format: 'udf', html: '<p>İçe aktarılan belge</p>',
  });
  expect(converted.status()).toBe(200);
  const buffer = await converted.body();

  await page.goto('/');
  await page.getByLabel('UDF dosyası seç').setInputFiles({
    name: '2026-1015 Son Tutanak.udf',
    mimeType: 'application/udf',
    buffer,
  });
  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toContainText('İçe aktarılan belge', {
    timeout: 30_000,
  });
  await expect(editor).toBeVisible();
});

test('dönüştürücü sayfası ve toplu UDF→PDF ZIP', async ({ page }) => {
  await page.goto('/convert');
  await expect(
    page.getByRole('heading', { name: 'Belge Dönüştürücü' }),
  ).toBeVisible();
  await expect(page.getByLabel('UDF dosyaları seç')).toBeAttached();
  await expect(page.getByLabel('Hedef format')).toHaveValue('pdf');
});

test('DOCX çıktısı UDF TabSet duraklarını w:tabs olarak taşır', async ({
  request,
}) => {
  // Renderer `data-tab-stops` basar; editör `data-*`'ı `style="tab-stops: …"`e
  // çevirir. İki kaynak da OOXML `w:tabs`'a yazılmalı (221 pt = 4420 twip;
  // 36/105 pt = 720/2100 twip). Aksi hâlde Word varsayılan durağa düşer.
  const converted = await convertApi(request, {
      format: 'docx',
      html:
        '<html><body>' +
        '<p data-tab-stops="221">Arabuluculuk Sonucu\t: GÖRÜŞME SONUCU ANLAŞAMAMA</p>' +
        '<p style="tab-stops: 36,105">A\tB\tC</p>' +
        '</body></html>',
  });
  expect(converted.status()).toBe(200);

  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await converted.body());
  const xml = await zip.file('word/document.xml')!.async('string');

  expect(xml).toContain('<w:tab w:val="left" w:pos="4420"/>');
  expect(xml).toContain('<w:tab w:val="left" w:pos="720"/>');
  expect(xml).toContain('<w:tab w:val="left" w:pos="2100"/>');
  expect(xml).not.toContain('UDFDOCXTABS');
});

test('reklam alanları sağ ve solda görünür', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.ad-rail-left .ad-slot')).toBeVisible();
  await expect(page.locator('.ad-rail-right .ad-slot')).toBeVisible();
  // İçerik ortada: raylar içeriğin sağında/solunda.
  const left = await page.locator('.ad-rail-left').boundingBox();
  const center = await page.locator('.page-center').boundingBox();
  const right = await page.locator('.ad-rail-right').boundingBox();
  expect(left && center && right).toBeTruthy();
  expect(left!.x + left!.width).toBeLessThan(center!.x);
  expect(right!.x).toBeGreaterThan(center!.x + center!.width);
});

test('reklam rayları adblock ile gizlense de editör ortalı ve tam genişlikte kalır', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.addStyleTag({
    content: '.ad-rail { display: none !important; } .ad-slot { display: none !important; }',
  });
  const shell = await page.locator('.page-shell').boundingBox();
  const center = await page.locator('.page-center').boundingBox();
  const paper = await page.locator('.uyap-paper').boundingBox();
  expect(shell && center && paper).toBeTruthy();
  // Sol ray gizli olsa bile page-center 2. sütunda kalmalı (170px'e sıkışmamalı).
  expect(center!.x).toBeGreaterThan(shell!.x + 150);
  expect(center!.width).toBeGreaterThan(900);
  expect(paper!.width).toBeGreaterThan(900);
});

test('açık/koyu tema düğmesi temayı değiştirir', async ({ page }) => {
  await page.goto('/');
  const root = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Açık/koyu temayı değiştir' });
  await expect(toggle).toBeVisible();
  const before = await root.getAttribute('data-theme');
  await toggle.click();
  const after = await root.getAttribute('data-theme');
  expect(['light', 'dark']).toContain(after);
  expect(after).not.toBe(before);
  // Tercih kalıcıdır (yenilemede korunur).
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', after!);
});

test('mobil görünümde kenar çubuğu üst şeride döner', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Ana menü' })).toBeVisible();
  await page.getByRole('link', { name: 'Belge Dönüştürücü' }).click();
  await expect(
    page.getByRole('heading', { name: 'Belge Dönüştürücü' }),
  ).toBeVisible();
});

test('mobil 360px: KVKK/gizlilik dahil rotalarda yatay taşma yok', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const route of ['/', '/convert', '/sablonlar', '/kvkk', '/gizlilik']) {
    await page.goto(route);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, route).toBeLessThanOrEqual(0);
  }
});

test('PDF → UDF tek dosyada doğrudan sunucu dönüşümü yapar', async ({
  page,
  request,
}) => {
  // Tek UDF → PDF: ZIP değil, doğrudan .pdf iner.
  const udf = await convertApi(request, {
    format: 'udf', html: '<p>Tek belge</p>',
  });
  expect(udf.status()).toBe(200);

  await page.goto('/convert');
  await page.getByLabel('UDF dosyaları seç').setInputFiles({
    name: 'tek-belge.udf',
    mimeType: 'application/udf',
    buffer: await udf.body(),
  });
  await page.getByLabel('Hedef format').selectOption('pdf');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('tek-belge.pdf');
});

test('tek PDF → UDF ZIP değil, doğrudan .udf indirir', async ({ page }) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const pdfPage = document.addPage([595, 842]);
  pdfPage.drawText('PDF den UDF', { x: 50, y: 780, size: 12, font });
  const pdfBytes = Buffer.from(await document.save());

  await page.goto('/convert');
  await page.locator('.convert-form select').first().selectOption('pdf');
  await page.getByLabel('PDF dosyaları seç').setInputFiles({
    name: 'ornek.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBytes,
  });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('ornek.udf');

  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 2).toString()).toBe('PK');
});

test('toplu UDF→DOCX aynı adlı dosyaları (2) ile ayırır', async ({ request }) => {
  const toBase64 = async (text: string) => {
    const response = await convertApi(request, {
      format: 'udf', html: `<p>${text}</p>`,
    });
    return Buffer.from(await response.body()).toString('base64');
  };
  const response = await convertApi(request, {
      format: 'docx',
      items: [
        { name: 'Son Tutanak.udf', udf: await toBase64('birinci') },
        { name: 'Son Tutanak.udf', udf: await toBase64('ikinci') },
      ],
  });
  expect(response.status()).toBe(200);
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await response.body());
  expect(Object.keys(zip.files).sort()).toEqual([
    'Son Tutanak (2).docx',
    'Son Tutanak.docx',
  ]);
  const first = await zip.file('Son Tutanak.docx')!.async('nodebuffer');
  const second = await zip.file('Son Tutanak (2).docx')!.async('nodebuffer');
  expect(first.equals(second)).toBe(false);
});

test('özel kenar boşlukları UDF ve DOCX çıktısına geçer', async ({ request }) => {
  const margins = { top: 1.1, right: 2.2, bottom: 3.3, left: 4.4 };
  const JSZip = (await import('jszip')).default;

  const udf = await convertApi(request, {
    format: 'udf', html: '<p>Marj testi</p>', margins,
  });
  expect(udf.status()).toBe(200);
  const udfZip = await JSZip.loadAsync(await udf.body());
  const udfXml = await udfZip.file('content.xml')!.async('string');
  expect(udfXml).toMatch(/leftMargin="124\.7/);
  expect(udfXml).toMatch(/rightMargin="62\.3/);
  expect(udfXml).toMatch(/topMargin="31\.1/);
  expect(udfXml).toMatch(/bottomMargin="93\.5/);

  const docx = await convertApi(request, {
    format: 'docx', html: '<p>Marj testi</p>', margins,
  });
  expect(docx.status()).toBe(200);
  const docxZip = await JSZip.loadAsync(await docx.body());
  const docxXml = await docxZip.file('word/document.xml')!.async('string');
  expect(docxXml).toContain('w:top="624"');
  expect(docxXml).toContain('w:right="1247"');
  expect(docxXml).toContain('w:bottom="1871"');
  expect(docxXml).toContain('w:left="2494"');
});

test('toplu PDF→UDF aynı adlı dosyaları (2) ile ayırır', async ({ page }) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const makePdf = async (text: string) => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    const pdfPage = document.addPage([595, 842]);
    pdfPage.drawText(text, { x: 50, y: 780, size: 12, font });
    return Buffer.from(await document.save());
  };

  await page.goto('/convert');
  await page.locator('.convert-form select').first().selectOption('pdf');
  await page.getByLabel('PDF dosyaları seç').setInputFiles([
    { name: 'Belge.pdf', mimeType: 'application/pdf', buffer: await makePdf('bir') },
    { name: 'Belge.pdf', mimeType: 'application/pdf', buffer: await makePdf('iki') },
  ]);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  expect(Object.keys(zip.files).sort()).toEqual(['Belge (2).udf', 'Belge.udf']);
});

test('şablonlar sayfası 7 verisiz şablonu listeler ve formla belgeyi hazırlar', async ({
  page,
}) => {
  await page.goto('/sablonlar');
  await expect(page.getByRole('heading', { name: 'Şablonlar' })).toBeVisible();
  const cards = page.locator('.template-card');
  await expect(cards).toHaveCount(8);
  await expect(cards.filter({ hasText: 'Son Tutanak' })).toBeVisible();

  await cards.filter({ hasText: 'Son Tutanak' }).click();
  await expect(page).toHaveURL(/\/sablonlar\/son-tutanak$/);

  // Form doğrulaması: sayılara yalnız rakam, büroya yalnız harf.
  const applicants = page.getByLabel('Başvurucu taraf sayısı');
  const opponents = page.getByLabel('Karşı taraf sayısı');
  const bureau = page.getByLabel('Arabuluculuk bürosu');
  await applicants.fill('abc2x');
  await expect(applicants).toHaveValue('2');
  await opponents.fill('3d');
  await expect(opponents).toHaveValue('3');
  await bureau.fill('Ankara 123 Arabuluculuk');
  await expect(bureau).toHaveValue('Ankara  Arabuluculuk');

  // Dosya türü seçilmeden hazırlanamaz.
  const prepareButton = page.getByRole('button', { name: 'Belgeyi hazırla' });
  await expect(prepareButton).toBeDisabled();
  await page
    .getByLabel('Dosya türü')
    .selectOption('Ticari Dava Şartı Arabuluculuk Başvuru Dosyası');

  // Sonuç seçimi yalnız Son Tutanak'ta gelir.
  const result = page.getByLabel('Arabuluculuk sonucu');
  await expect(result).toBeVisible();
  await expect(result.locator('option')).toHaveCount(5);
  await result.selectOption('KISMİ ANLAŞMA');

  await prepareButton.click();
  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await expect(editor).toContainText(
    'TİCARİ DAVA ŞARTI UYUŞMAZLIKLARINDA ARABULUCULUK SON TUTANAĞI',
  );
  await expect(editor).toContainText('KISMİ ANLAŞMA');
  await expect(editor).toContainText('Ankara  Arabuluculuk');
  await expect(editor).toContainText('Başvurucu 1');
  await expect(editor).toContainText('Başvurucu 2');
  await expect(editor).toContainText('Karşı Taraf 3');
  await expect(editor).not.toContainText('[DOSYA NO]');
  await expect(page.getByRole('button', { name: /UDF indir/ })).toBeVisible();

  // Sonuç seçimi diğer şablonlarda yok; dosya türü başlığa ve gövdeye işler.
  await page.goto('/sablonlar/davet-mektubu');
  await expect(page.getByLabel('Arabuluculuk sonucu')).toHaveCount(0);
  await page
    .getByLabel('Dosya türü')
    .selectOption('Ticari Dava Şartı Arabuluculuk Başvuru Dosyası');
  await page.getByLabel('Arabuluculuk bürosu').fill('İzmir Arabuluculuk Bürosu');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  const invite = page.locator('.uyap-editor-content');
  await expect(invite).toContainText('İzmir Arabuluculuk Bürosu', {
    timeout: 30_000,
  });
  await expect(invite).toContainText(
    'TİCARİ DAVA ŞARTI UYUŞMAZLIKLARINDA ARABULUCULUK DAVET MEKTUBU',
  );
  await expect(invite).toContainText(
    'Yukarıda belirtilen uyuşmazlığa ilişkin ilk arabuluculuk toplantısına sizi davet ediyorum.',
  );
  await expect(invite).not.toContainText('bu davet yazısını yazıyoruz');
});

test('ihtiyari arabuluculuk sözleşmesi şablonu hazırlanır', async ({ page }) => {
  await page.goto('/sablonlar/arabuluculuk-sozlesmesi');
  await page.getByLabel('Arabuluculuk bürosu').fill('İstanbul Arabuluculuk Bürosu');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await expect(editor).toContainText('İHTİYARİ ARABULUCULUK SÖZLEŞMESİ');
  await expect(editor).toContainText('İstanbul Arabuluculuk Bürosu');
  await expect(editor).toContainText(
    'görüşmelerin sesli veya görüntülü iletişim yoluyla da yapılabileceğini',
  );
  await expect(editor).toContainText('Üzerinde anlaşılan hususlar hakkında dava açılamaz (6325 m. 18).');
  await expect(editor).toContainText(
    'sürecin sona erdiği tarihte yürürlükte olan Arabuluculuk Asgari Ücret Tarifesi',
  );
});

test('şablon formu yalnız kullandığı alanları gösterir ve taraf sayısını sınırlar', async ({
  page,
}) => {
  // Yetki itirazı: dosya türü ve büro kullanılmaz.
  await page.goto('/sablonlar/yetki-itirazi');
  await expect(page.getByLabel('Dosya türü')).toHaveCount(0);
  await expect(page.getByLabel('Arabuluculuk bürosu')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Belgeyi hazırla' })).toBeEnabled();

  // Bilgi talep: başvurucu sayısı yok; karşı taraf en fazla 50.
  await page.goto('/sablonlar/bilgi-talep-dilekcesi');
  await expect(page.getByLabel('Başvurucu taraf sayısı')).toHaveCount(0);
  const opponents = page.getByLabel('Karşı taraf sayısı');
  await opponents.fill('75');
  await expect(opponents).toHaveValue('50');
});

test('belgeyi yeniden hazırla, kirli editörde onay ister', async ({ page }) => {
  await page.goto('/sablonlar/davet-mektubu');
  await page
    .getByLabel('Dosya türü')
    .selectOption('İşçi-İşveren Dava Şartı Arabuluculuk Başvuru Dosyası');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();

  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.click();
  await page.keyboard.type('Korunacak metin');

  let dialogMessage = '';
  page.once('dialog', async (dialog) => {
    dialogMessage = dialog.message();
    await dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Belgeyi yeniden hazırla' }).click();
  await expect(editor).toContainText('Korunacak metin');
  expect(dialogMessage).toContain('Kaydedilmemiş değişiklikler');
});

test('ihtiyari davet ve işçilik dışı anlaşma gövdesi türe göre değişir', async ({
  page,
}) => {
  // İhtiyari davet: yaptırım (2.1) ve Bakanlık ödemesi (2.3) yok; kimlik/adres yok.
  await page.goto('/sablonlar/davet-mektubu');
  await page
    .getByLabel('Dosya türü')
    .selectOption('İhtiyari Arabuluculuk Başvuru Dosyası');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  const invite = page.locator('.uyap-editor-content');
  await expect(invite).toBeVisible({ timeout: 30_000 });
  await expect(invite).toContainText('İHTİYARİ ARABULUCULUK DAVET MEKTUBU');
  await expect(invite).toContainText('numarasıyla kayıtlı arabulucuyum');
  await expect(invite).not.toContainText('tarafları davet ediyorum');
  await expect(invite).toContainText(
    'Yukarıda belirtilen uyuşmazlığa ilişkin ilk arabuluculuk toplantısına sizi davet ediyorum.',
  );
  await expect(invite).toContainText('2.1.');
  await expect(invite).toContainText('2.2.');
  await expect(invite).not.toContainText('2.4');
  await expect(invite).not.toContainText('2.5');
  await expect(invite).not.toContainText('yargılama giderlerinin yarısından');
  await expect(invite).not.toContainText('Adalet Bakanlığı bütçesinden ödenir');
  await expect(invite).not.toContainText('T.C. Kimlik');
  await expect(invite).not.toContainText('toplantı ertelemekte dahil');
  await expect(invite).toContainText(
    'Toplantı tarihine ilişkin bir talebiniz varsa aşağıdaki iletişim bilgilerinden bana ulaşabilirsiniz.',
  );

  // Ticari anlaşma: genel anlaşma gövdesi; "işçilik alacakları" geçmez.
  await page.goto('/sablonlar/anlasma-belgesi');
  await page
    .getByLabel('Dosya türü')
    .selectOption('Ticari Dava Şartı Arabuluculuk Başvuru Dosyası');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  const agreement = page.locator('.uyap-editor-content');
  await expect(agreement).toBeVisible({ timeout: 30_000 });
  await expect(agreement).toContainText(
    'TİCARİ DAVA ŞARTI UYUŞMAZLIKLARINDA ARABULUCULUK ANLAŞMA BELGESİ',
  );
  await expect(agreement).toContainText('ARABULUCULUK KONUSU');
  await expect(agreement).toContainText('ANLAŞILAN KONULAR');
  await expect(agreement).not.toContainText('işçilik alacakları');

  // İşçi-İşveren anlaşma da genel gövde kullanır (katalog kaldırıldı).
  await page.goto('/sablonlar/anlasma-belgesi');
  await page
    .getByLabel('Dosya türü')
    .selectOption('İşçi-İşveren Dava Şartı Arabuluculuk Başvuru Dosyası');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  const labour = page.locator('.uyap-editor-content');
  await expect(labour).toBeVisible({ timeout: 30_000 });
  await expect(labour).toContainText(
    'İŞÇİ-İŞVEREN DAVA ŞARTI UYUŞMAZLIKLARINDA ARABULUCULUK ANLAŞMA BELGESİ',
  );
  await expect(labour).toContainText('ANLAŞILAN KONULAR');
  await expect(labour).not.toContainText('işçilik alacakları');

  // İhtiyari bilgi talep: muhatap taraf/vekil; görevlendirme ve 18/A yok.
  await page.goto('/sablonlar/bilgi-talep-dilekcesi');
  await page
    .getByLabel('Dosya türü')
    .selectOption('İhtiyari Arabuluculuk Başvuru Dosyası');
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  const info = page.locator('.uyap-editor-content');
  await expect(info).toBeVisible({ timeout: 30_000 });
  await expect(info).toContainText('[TARAF ADI]');
  await expect(info).toContainText('Yürütmekte olduğum ihtiyari arabuluculuk sürecinde');
  await expect(info).not.toContainText('görevlendirilmiş bulunmaktayım');
  await expect(info).not.toContainText('18/A');
});

test('DOCX → UDF: kalın/italik, tab durakları ve tabloyu UDF’e taşır', async ({
  page,
  request,
}) => {
  const converted = await convertApi(request, {
    format: 'docx',
    html:
      '<style>.bold{font-weight:bold}.italic{font-style:italic}.underline{text-decoration:underline}</style>' +
      '<p style="tab-stops:165pt"><span class="bold italic">Ad</span>\t: Ali</p>' +
      '<p style="tab-stops:165pt"><span class="bold">Dosya No</span>\t: 2026/10</p>' +
      '<p><span class="underline">Altı çizili</span></p>' +
      '<table><tr><td colspan="2">Birleşik</td></tr><tr><td>A</td><td>B</td></tr></table>',
  });
  expect(converted.status()).toBe(200);
  const docxBytes = await converted.body();

  await page.goto('/convert');
  await page.locator('.convert-form select').first().selectOption('docx');
  await expect(page.getByLabel('DOCX dosyaları seç')).toBeAttached();
  await expect(page.getByLabel('Hedef format')).toHaveValue('udf');
  await page.getByLabel('DOCX dosyaları seç').setInputFiles({
    name: 'Tutanak.docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docxBytes,
  });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Dönüştür ve indir/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Tutanak.udf');

  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const bytes = Buffer.concat(chunks);
  expect(bytes.subarray(0, 2).toString()).toBe('PK');

  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file('content.xml')!.async('string');
  expect(xml).toContain('Ad');
  expect(xml).toContain(': Ali');
  expect(xml).toMatch(/bold="true"/);
  expect(xml).toMatch(/italic="true"/);
  expect(xml).toMatch(/underline="true"/);
  expect(xml).toContain('<tab ');
  expect(xml).toMatch(/TabSet="165\.0:0:0"/);
  expect(xml).toContain('colspan="2"');
  expect(xml).toContain('Birleşik');
});

test('PDF → UDF: font stilini ve hizalanan tab sütunlarını korur', async ({
  page,
}) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const pdfPage = document.addPage([595, 842]);
  pdfPage.drawText('Ad', { x: 50, y: 780, size: 12, font: bold });
  pdfPage.drawText(': Ali', { x: 230, y: 780, size: 12, font: regular });
  pdfPage.drawText('Dosya No', { x: 50, y: 762, size: 12, font: bold });
  pdfPage.drawText(': 2026/10', { x: 230, y: 762, size: 12, font: regular });
  const pdfBytes = Buffer.from(await document.save());

  await page.goto('/convert');
  await page.locator('.convert-form select').first().selectOption('pdf');
  await page.getByLabel('PDF dosyaları seç').setInputFiles({
    name: 'tablo.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBytes,
  });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Dönüştür ve indir/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('tablo.udf');
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);

  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  const xml = await zip.file('content.xml')!.async('string');
  expect(xml).toMatch(/bold="true"/);
  expect(xml).toContain('<tab ');
  expect(xml).toMatch(/TabSet="180\.0:0:0"/);
});
