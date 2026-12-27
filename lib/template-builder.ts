import type { SiteTemplate } from './templates';

/** Şablon formunun girdileri. */
/** Taraf sayısı üst sınırı (form + bloklar + toplam aynı sınırı kullanır). */
export const MAX_PARTIES = 50;

export interface TemplateFieldConfig {
  caseType: boolean;
  bureau: boolean;
  applicants: boolean;
  opponents: boolean;
  result: boolean;
}

const ALL_FIELDS: TemplateFieldConfig = {
  caseType: true,
  bureau: true,
  applicants: true,
  opponents: true,
  result: false,
};

/** Şablonun gerçekten kullandığı form alanları. */
export const TEMPLATE_FIELDS: Record<string, TemplateFieldConfig> = {
  'davet-mektubu': ALL_FIELDS,
  'ilk-toplanti': ALL_FIELDS,
  'arabuluculuk-sozlesmesi': {
    caseType: false,
    bureau: true,
    applicants: true,
    opponents: true,
    result: false,
  },
  'son-tutanak': { ...ALL_FIELDS, result: true },
  'anlasma-belgesi': ALL_FIELDS,
  'makbuz-talep': { ...ALL_FIELDS, caseType: false },
  'yetki-itirazi': { ...ALL_FIELDS, caseType: false, bureau: false },
  'bilgi-talep-dilekcesi': {
    caseType: true,
    bureau: false,
    applicants: false,
    opponents: true,
    result: false,
  },
};

export function templateFields(type: string): TemplateFieldConfig {
  return TEMPLATE_FIELDS[type] ?? ALL_FIELDS;
}

/** Taraf sayısını 0–MAX_PARTIES aralığına kırpar. */
export function clampPartyCount(value: number): number {
  return Math.max(0, Math.min(MAX_PARTIES, Math.floor(value) || 0));
}

export type ClosureReason = 'konusuz' | 'vazgecme';

/** Sebebin ayrıca sorulduğu birleşik son tutanak sonucu. */
export const MOOT_RESULT = 'KONUSUZ KALMA - BAŞVURUCUNUN VAZGEÇMESİ';

export const CLOSURE_REASONS: ReadonlyArray<{
  value: ClosureReason;
  label: string;
}> = [
  { value: 'konusuz', label: 'Uyuşmazlık konusuz kaldı' },
  { value: 'vazgecme', label: 'Başvurucu başvurudan vazgeçti' },
];

export interface TemplateFormValues {
  applicants: number;
  opponents: number;
  bureau: string;
  result: string;
  /** Konusuz kalma/vazgeçme sonucunda sürecin sona erme sebebi. */
  closure?: ClosureReason;
  /** Dosya türü (uygulamadaki dava türü adı). */
  caseType: string;
}

/** "… Arabuluculuk Başvuru Dosyası" sonekini atar. */
export function shortTypeName(rawTypeName: string): string {
  return rawTypeName
    .replace(/\s+Arabuluculuk\s+Başvuru\s+Dosyası\s*$/i, '')
    .trim();
}

const DEFAULT_SHORT_TYPE = 'İşçi-İşveren Dava Şartı';

const TITLE_SUFFIX: Record<string, string> = {
  'davet-mektubu': 'DAVET MEKTUBU',
  'ilk-toplanti': 'İLK OTURUM TUTANAĞI',
  'son-tutanak': 'SON TUTANAĞI',
  'anlasma-belgesi': 'ANLAŞMA BELGESİ',
};

/** Dosya türünden belge başlığını türetir (sistem kalıbıyla aynı). */
export function buildCaseTitle(type: string, caseType: string): string {
  const suffix = TITLE_SUFFIX[type] ?? '';
  if (!suffix) return '';
  const short = shortTypeName(caseType || DEFAULT_SHORT_TYPE);
  if (short.toLocaleLowerCase('tr-TR') === 'ihtiyari') {
    return `İHTİYARİ ARABULUCULUK ${suffix}`;
  }
  return `${short.toLocaleUpperCase('tr-TR')} UYUŞMAZLIKLARINDA ARABULUCULUK ${suffix}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fillTokens(
  part: string,
  side: 'app' | 'opp',
  index: number,
  total: number,
): string {
  const isApp = side === 'app';
  const base = isApp ? 'Başvurucu' : 'Karşı Taraf';
  const upper = isApp ? 'BAŞVURUCU' : 'KARŞI TARAF';
  const numbered = total > 1;
  return part
    .replaceAll('{{APP}}', numbered && isApp ? `${base} ${index + 1}` : 'Başvurucu')
    .replaceAll(
      '{{APP_UP}}',
      numbered && isApp ? `${upper} ${index + 1}` : 'BAŞVURUCU',
    )
    .replaceAll(
      '{{OPP}}',
      numbered && !isApp ? `${base} ${index + 1}` : 'Karşı Taraf',
    )
    .replaceAll(
      '{{OPP_UP}}',
      numbered && !isApp ? `${upper} ${index + 1}` : 'KARŞI TARAF',
    )
    .replaceAll(
      '{{APP_NAME}}',
      numbered && isApp ? `[BAŞVURUCU ${index + 1} ADI]` : '[BAŞVURUCU ADI]',
    )
    .replaceAll(
      '{{OPP_NAME}}',
      numbered && !isApp ? `[KARŞI TARAF ${index + 1} ADI]` : '[KARŞI TARAF ADI]',
    )
    .replaceAll('{{N}}', String(index + 1));
}

const BLANK_LINE = '<p class="blank-line"></p>';

/**
 * Aynı tarafın blokları arasındaki ayraç: şablon, başvurucu ve karşı taraf
 * blokları arasına boş satır koyuyorsa aynısı, koymuyorsa hiçbir şey. Böylece
 * taraf sayısı artınca bloklar arası boşluk değişmez.
 */
function separatorFor(html: string, suffix: '' | '_SIG'): string {
  const between = new RegExp(
    `\\{\\{APPLICANTS${suffix}\\}\\}\\s*${BLANK_LINE}\\s*\\{\\{OPPONENTS${suffix}\\}\\}`,
  );
  return between.test(html) ? `\n    ${BLANK_LINE}\n` : '\n';
}

function renderPart(
  part: string | null | undefined,
  side: 'app' | 'opp',
  count: number,
  separator: string,
): string {
  if (!part) return '';
  const safeCount = clampPartyCount(count);
  return Array.from({ length: safeCount }, (_, index) =>
    fillTokens(part, side, index, safeCount),
  ).join(separator);
}

/** Cümlede geçen taraf adları: "[BAŞVURUCU 1 ADI], [BAŞVURUCU 2 ADI]". */
function partyNames(base: string, count: number): string {
  const safeCount = clampPartyCount(count);
  if (safeCount <= 1) return `[${base} ADI]`;
  return Array.from(
    { length: safeCount },
    (_, index) => `[${base} ${index + 1} ADI]`,
  ).join(', ');
}

/** Büro adını "… Arabuluculuk Bürosu" biçimine tamamlar; boşsa yer tutucu. */
function fullBureauName(bureau: string): string {
  const name = bureau.trim() || '[BÜRO ADI]';
  return /bürosu$/i.test(name) ? name : `${name} Arabuluculuk Bürosu`;
}

/** Belge tarihi: GG.AA.YYYY. */
function formatDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

function blockParts(block: string | null) {
  if (!block) return { info: null, sig: null };
  const parts = block.split('\n<!--SIG-->\n');
  return { info: parts[0], sig: parts[1] ?? null };
}

/**
 * Form girdileriyle verisiz şablon HTML'ini şekillendirir:
 * büro, belge tarihi, taraf sayılarına göre bloklar, (son tutanakta) sonuç ve
 * sona erme sebebi varyantı.
 */
export function buildTemplateHtml(
  template: SiteTemplate,
  values: TemplateFormValues,
  today: Date = new Date(),
): string {
  const shortType = shortTypeName(values.caseType || DEFAULT_SHORT_TYPE);
  const shortLower = shortType.toLocaleLowerCase('tr-TR');
  let html = template.resultVariants?.[values.result] ?? template.html;
  if (
    values.result === MOOT_RESULT &&
    values.closure === 'vazgecme' &&
    template.withdrawalVariant
  ) {
    html = template.withdrawalVariant;
  }
  if (
    (template.type === 'davet-mektubu' ||
      template.type === 'bilgi-talep-dilekcesi') &&
    shortLower === 'ihtiyari' &&
    template.ihtiyariVariant
  ) {
    html = template.ihtiyariVariant;
  }
  if (template.type === 'anlasma-belgesi' && template.genericVariant) {
    // Katalog kaldırıldı: her türde genel (elle konu) anlaşma gövdesi.
    html = template.genericVariant;
  }
  const app = blockParts(template.applicantBlock);
  const opp = blockParts(template.opponentBlock);
  const infoSeparator = separatorFor(html, '');
  const sigSeparator = separatorFor(html, '_SIG');
  const bureau = fullBureauName(values.bureau);
  return html
    .replaceAll(
      '{{TITLE}}',
      escapeHtml(buildCaseTitle(template.type, values.caseType)),
    )
    .replaceAll('{{TYPE_SHORT}}', escapeHtml(shortType))
    .replaceAll('{{RECIPIENT}}', '[TARAF ADI]')
    .replaceAll('{{TODAY}}', formatDay(today))
    .replaceAll('{{BUREAU_DATIVE}}', escapeHtml(`${bureau}na`))
    .replaceAll(
      '{{BUREAU_UPPER}}',
      escapeHtml(bureau.toLocaleUpperCase('tr-TR')),
    )
    .replaceAll('{{BUREAU}}', escapeHtml(values.bureau.trim()))
    .replaceAll(
      '{{TOTAL}}',
      String(clampPartyCount(values.applicants) + clampPartyCount(values.opponents)),
    )
    .replaceAll('{{APPLICANTS}}', renderPart(app.info, 'app', values.applicants, infoSeparator))
    .replaceAll(
      '{{APPLICANTS_SIG}}',
      renderPart(app.sig, 'app', values.applicants, sigSeparator),
    )
    .replaceAll('{{OPPONENTS}}', renderPart(opp.info, 'opp', values.opponents, infoSeparator))
    .replaceAll(
      '{{OPPONENTS_SIG}}',
      renderPart(opp.sig, 'opp', values.opponents, sigSeparator),
    )
    .replaceAll('{{APP_NAME}}', partyNames('BAŞVURUCU', values.applicants))
    .replaceAll('{{OPP_NAME}}', partyNames('KARŞI TARAF', values.opponents));
}

/** Serbest metin girdisinden rakam dışı karakterleri siler. */
export function digitsOnly(value: string): string {
  return value.replace(/[^0-9]/g, '');
}

/** Büro adı girdisinden harf/boşluk dışı karakterleri siler. */
export function lettersOnly(value: string): string {
  return value.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü\s]/g, '');
}
