import { expect, test, type Page } from '@playwright/test';
import { buildTemplateHtml, templateFields } from '../lib/template-builder';
import {
  findSiteTemplate,
  SITE_TEMPLATES,
  TEMPLATE_CASE_TYPES,
  TEMPLATE_RESULTS,
} from '../lib/templates';
import { clientIp } from './helpers';

/** UDF_EDITOR.md §11 — şablon metinleri (madde 10-17). */
const TODAY = new Date(2027, 2, 5, 12);
const IHTIYARI = 'İhtiyari Arabuluculuk Başvuru Dosyası';
const TICARI = 'Ticari Dava Şartı Arabuluculuk Başvuru Dosyası';
const NOT_HELD = 'GÖRÜŞME YAPILMADAN ANLAŞAMAMA';
const MOOT = 'KONUSUZ KALMA - BAŞVURUCUNUN VAZGEÇMESİ';

interface Options {
  applicants?: number;
  opponents?: number;
  bureau?: string;
  caseType?: string;
  result?: string;
  closure?: 'konusuz' | 'vazgecme';
}

function build(type: string, options: Options = {}): string {
  return buildTemplateHtml(
    findSiteTemplate(type)!,
    {
      applicants: options.applicants ?? 1,
      opponents: options.opponents ?? 1,
      bureau: options.bureau ?? '',
      caseType: options.caseType ?? TICARI,
      result: options.result ?? TEMPLATE_RESULTS[0],
      closure: options.closure ?? 'konusuz',
    },
    TODAY,
  );
}

const paragraphs = (html: string) => html.match(/<p[^>]*>[\s\S]*?<\/p>/g) ?? [];
const plain = (html: string) =>
  html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

/** Her şablonun her tür/sonuç bileşimi. */
const VARIANTS = SITE_TEMPLATES.flatMap(({ type }) => {
  const fields = templateFields(type);
  const types = fields.caseType ? TEMPLATE_CASE_TYPES : [TICARI];
  const results = fields.result ? TEMPLATE_RESULTS : [TEMPLATE_RESULTS[0]];
  return types.flatMap((caseType) =>
    results.flatMap((result) =>
      (result === MOOT ? (['konusuz', 'vazgecme'] as const) : (['konusuz'] as const)).map(
        (closure) => ({ type, caseType, result, closure }),
      ),
    ),
  );
});

test('hiçbir şablonda sabit tarih ve açıkta işaretleyici kalmaz', () => {
  expect(VARIANTS.length).toBeGreaterThan(50);
  for (const variant of VARIANTS) {
    const html = build(variant.type, variant);
    expect(html, variant.type).not.toMatch(/2026/);
    expect(html, variant.type).not.toContain('{{');
  }
});

test('tarih satırı belgenin hazırlandığı günü yazar', () => {
  for (const type of [
    'makbuz-talep',
    'yetki-itirazi',
    'bilgi-talep-dilekcesi',
    'anlasma-belgesi',
  ]) {
    expect(plain(build(type)), type).toContain('05.03.2027');
  }
});

test('cümle içinde işaretsiz boşluk kalmaz', () => {
  for (const variant of VARIANTS) {
    for (const paragraph of paragraphs(build(variant.type, variant))) {
      if (/class="(blank-line|center-bold|title)"/.test(paragraph)) continue;
      const text = plain(paragraph);
      // Künye satırı: "Etiket<sekme>: değer" — değeri boş kalabilir.
      if (/<span class="udf-tab">/.test(paragraph) && /^[^:]*:\s*(Arb\.)?[\s\u200b]*$/.test(text.trim())) {
        continue;
      }
      const where = `${variant.type} / ${variant.caseType} / ${variant.result}: ${text}`;
      expect(text, where).not.toMatch(/\u200b/);
      expect(text.replace(/\t/g, ''), where).not.toMatch(/^ | {2}|\( | [,.;]/);
      expect(text.trim(), where).not.toBe('');
    }
  }
});

test('büro adı girilirse cümleye de işler, girilmezse yer tutucu yazılır', () => {
  const caseType = TICARI;
  const empty = plain(build('davet-mektubu', { caseType }));
  expect(empty).toContain('başvurucu tarafından [BÜRO ADI] Arabuluculuk Bürosuna yapılan başvuru üzerine');
  expect(empty).toContain('[SİCİL NO] numarasıyla kayıtlı arabulucuyum');

  const named = plain(
    build('davet-mektubu', { caseType, bureau: 'İzmir Arabuluculuk Bürosu' }),
  );
  expect(named).toContain('başvurucu tarafından İzmir Arabuluculuk Bürosuna yapılan başvuru üzerine');
  expect(named).toContain('İZMİR ARABULUCULUK BÜROSU tarafından UYAP');

  const short = plain(build('davet-mektubu', { caseType, bureau: 'İzmir' }));
  expect(short).toContain('tarafından İzmir Arabuluculuk Bürosuna yapılan');
});

test('SARU’daki güncel cümleler sitede de vardır', () => {
  expect(plain(build('davet-mektubu', { caseType: IHTIYARI }))).toContain(
    'ihtiyari arabuluculuk sürecinde arabulucu olarak görev yapmaktayım.',
  );
  const receipt = plain(build('makbuz-talep', { applicants: 2, opponents: 3 }));
  expect(receipt).toContain('dosya 5 taraflıdır');
  expect(receipt).not.toContain('(2) saatlik');
});

test('görüşme yapılmadan anlaşamamada yalnız arabulucu imzalar', () => {
  const signatures = (html: string) =>
    paragraphs(html)
      .filter((paragraph) => /class="signature/.test(paragraph))
      .map((paragraph) => plain(paragraph).split('\t')[0].trim());

  const labels = signatures(build('son-tutanak', { result: NOT_HELD, applicants: 2 }));
  expect(labels).toEqual(['Arabulucu']);

  for (const result of TEMPLATE_RESULTS.filter((item) => item !== NOT_HELD)) {
    expect(signatures(build('son-tutanak', { result })), result).toEqual([
      'Başvurucu',
      'Vekili',
      'Karşı Taraf',
      'Vekili',
      'Arabulucu',
    ]);
  }
});

test('sona erme sebebine göre konusuz kalma ya da vazgeçme metni gelir', () => {
  const moot = plain(build('son-tutanak', { result: MOOT, closure: 'konusuz' }));
  expect(moot).toContain('konusuz kalma nedeniyle sona erdirilmiştir');
  expect(moot).not.toContain('vazgeçtiğini bildirmiştir');

  const withdrawn = plain(build('son-tutanak', { result: MOOT, closure: 'vazgecme' }));
  expect(withdrawn).toContain('arabuluculuk başvurusundan vazgeçtiğini bildirmiştir');
  expect(withdrawn).not.toContain('konusuz kalma nedeniyle');
});

test('kısmi anlaşma ve bilgi talepte boş kalan yerler yer tutucudur', () => {
  expect(plain(build('son-tutanak', { result: 'KISMİ ANLAŞMA' }))).toContain(
    '[ANLAŞILAMAYAN HUSUSLAR]',
  );
  expect(plain(build('bilgi-talep-dilekcesi'))).toContain(
    '[BÜRO ADI] ARABULUCULUK BÜROSUNA',
  );
  expect(plain(build('bilgi-talep-dilekcesi', { caseType: IHTIYARI }))).toContain(
    '[TARAF ADI]',
  );
});

test('anlaşma belgesi peşin ödemeyle ve karşı taraf kimliğiyle uyumludur', () => {
  const html = build('anlasma-belgesi');
  const text = plain(html);
  expect(text).toContain('peşin ödeme');
  expect(text).not.toContain('vade tarihlerinde');
  expect(text).toContain('T.C. Kimlik/Vergi No');
  expect(text).toContain('Av. [VEKİL ADI]');
  expect(paragraphs(html).map(plain).filter((line) => /: Av\.[\s\u200b]*$/.test(line))).toEqual([]);

  const crowded = plain(build('anlasma-belgesi', { applicants: 2 }));
  expect(crowded).toContain('[BAŞVURUCU 1 ADI]');
  expect(crowded).toContain('[BAŞVURUCU 2 ADI]');
});

for (const [applicants, opponents] of [
  [1, 1],
  [2, 2],
  [3, 3],
]) {
  test(`taraf blokları arası boşluk eşittir: ${applicants}+${opponents}`, async ({
    page,
  }) => {
    for (const type of ['son-tutanak', 'davet-mektubu', 'arabuluculuk-sozlesmesi']) {
      await prepare(page, type, { applicants, opponents });
      const gaps = await page.locator('.uyap-editor-content').evaluate((root) => {
        const nodes = Array.from(root.querySelectorAll<HTMLElement>('p'));
        const heads = nodes.filter((node) =>
          /^(Başvurucu|Karşı Taraf)( \d+)?$/.test(node.textContent?.trim() ?? ''),
        );
        return heads.slice(1).map((head) => {
          let previous = head.previousElementSibling as HTMLElement;
          while (!previous.textContent?.replace(/\u200b/g, '').trim()) {
            previous = previous.previousElementSibling as HTMLElement;
          }
          return Math.round(
            head.offsetTop - (previous.offsetTop + previous.offsetHeight),
          );
        });
      });
      expect(gaps, type).toHaveLength(applicants + opponents - 1);
      expect(Math.max(...gaps) - Math.min(...gaps), `${type}: ${gaps}`).toBeLessThanOrEqual(1);
    }
  });
}

test('sona erme sebebi yalnız konusuz kalma/vazgeçme sonucunda sorulur', async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp() });
  await page.goto('/sablonlar/son-tutanak');
  const reason = page.getByLabel('Sona erme sebebi');
  await expect(reason).toHaveCount(0);
  await page.getByLabel('Dosya türü').selectOption(TICARI);
  await page.getByLabel('Arabuluculuk sonucu').selectOption(MOOT);
  await expect(reason).toBeVisible();
  await reason.selectOption({ label: 'Başvurucu başvurudan vazgeçti' });
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  await expect(page.locator('.uyap-editor-content')).toContainText(
    'arabuluculuk başvurusundan vazgeçtiğini bildirmiştir',
    { timeout: 30_000 },
  );
});

async function prepare(
  page: Page,
  type: string,
  { applicants, opponents }: { applicants: number; opponents: number },
): Promise<void> {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp() });
  await page.goto(`/sablonlar/${type}`);
  if (templateFields(type).caseType) {
    await page.getByLabel('Dosya türü').selectOption(TICARI);
  }
  await page.getByLabel('Başvurucu taraf sayısı').fill(String(applicants));
  await page.getByLabel('Karşı taraf sayısı').fill(String(opponents));
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  await expect(page.locator('.uyap-editor-content')).toBeVisible({ timeout: 30_000 });
}
