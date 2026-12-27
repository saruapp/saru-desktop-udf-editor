import type {
  BreadcrumbList,
  FAQPage,
  HowTo,
  SoftwareApplication,
  WebSite,
  WithContext,
} from 'schema-dts';
import { IS_DESKTOP_BUILD, IS_LINUX_BUILD } from './desktop';
import { SITE_URL, absoluteUrl } from './seo';

interface FaqItem {
  question: string;
  answer: string;
}

const WEB_FAQ_ITEMS: FaqItem[] = [
  {
    question: 'UDF dosyası nedir?',
    answer:
      "UDF (Ulusal Yargı Ağı Projesi Doküman Formatı), UYAP ve Adalet Bakanlığı arabuluculuk sisteminde kullanılan belge biçimidir. İçeriği XML olarak saklar; Times New Roman yazı tipi, A4 sayfa düzeni ve sekme duraklarını korur. Bu editör .udf dosyalarını tarayıcıda açıp düzenlemenizi sağlar.",
  },
  {
    question: "UDF'yi PDF'e nasıl çeviririm?",
    answer:
      "Belgeyi editörde açıp “PDF indir” düğmesiyle tarayıcının yazdırma penceresinden PDF olarak kaydedebilirsiniz. Birden fazla .udf dosyasını toplu olarak PDF, DOCX veya UDF'e çevirmek için Belge Dönüştürücü sayfasını kullanın; çıktılar tek ZIP dosyasında iner.",
  },
  {
    question: 'DOCX indirebilir miyim?',
    answer:
      "Evet. Editörde düzenlediğiniz belgeyi “DOCX indir” düğmesiyle Word uyumlu .docx dosyası olarak indirebilirsiniz. Sekme durakları ve A4 kenar boşlukları korunur.",
  },
  {
    question: 'UDF düzenlemek ücretsiz mi?',
    answer:
      "Evet, UDF Editör tamamen ücretsizdir ve üyelik gerektirmez. Reklam gelirleri hizmetin sunulmasını destekler; reklamları görmek istemezseniz tarayıcı reklam engelleyicinizi kullanabilirsiniz.",
  },
  {
    question: "UYAP'ta UDF dosyasını nasıl kullanırım?",
    answer:
      "İndirdiğiniz .udf dosyasını UYAP Doküman Editörü veya arabuluculuk portalındaki ilgili belge alanına yükleyebilirsiniz. Editör ve dönüştürücü, UYAP'ın beklediği XML yapısını ve sayfa biçimini korur.",
  },
  {
    question: 'Belgelerim sunucuya yükleniyor mu?',
    answer:
      "PDF → UDF dönüşümü tamamen tarayıcınızda, cihazınızdan çıkmadan yapılır. UDF → PDF, DOCX veya toplu dönüştürme işlemleri sunucuda gerçekleşir; yüklenen belge yalnızca dönüştürme sırasında işlenir ve kalıcı olarak saklanmaz. İş sonuçları bellekten en geç 15 dakika içinde silinir.",
  },
  {
    question: 'Belgeyi elektronik imza ile imzalayabilir miyim?',
    answer:
      "Evet. Belgeyi editörde açıp İmzala düğmesine basın; bilgisayarınızda Saru E-İmza Köprüsü açık ve USB akıllı kart/token takılıysa köprünün PIN penceresinde onayladıktan sonra imzalı UDF dosyası iner. Kurulum ve ayrıntılar için E-İmza sayfasına bakın.",
  },
];

/** Masaüstünde farklı olan yanıtlar: reklam, sunucu ve ayrı imza köprüsü yoktur. */
const DESKTOP_FAQ_ANSWERS: Record<string, string> = {
  'UDF düzenlemek ücretsiz mi?':
    'Evet, UDF Editör tamamen ücretsizdir ve üyelik gerektirmez.',
  'Belgelerim sunucuya yükleniyor mu?':
    'Hayır. Bütün işlemler bilgisayarınızda yapılır; belgeleriniz bize veya başka birine gönderilmez.',
  'Belgeyi elektronik imza ile imzalayabilir miyim?':
    'Evet. Kartınızı takın, belgeyi editörde açıp İmzala düğmesine basın ve PIN kodunuzu girin. Ayrı bir yardımcı program gerekmez; yalnız kartınızın sürücüsü kurulu olmalıdır. PIN ve özel anahtar bilgisayarınızdan çıkmaz.',
};

/** Ana sayfa SSS'i — UI bloğu ve FAQPage JSON-LD birebir aynı metni kullanır. */
export const FAQ_ITEMS: FaqItem[] = IS_DESKTOP_BUILD
  ? WEB_FAQ_ITEMS.map((item) => ({
      ...item,
      answer: DESKTOP_FAQ_ANSWERS[item.question] ?? item.answer,
    }))
  : WEB_FAQ_ITEMS;

const WEB_EIMZA_FAQ_ITEMS: FaqItem[] = [
  {
    question: 'UDF belgesini elektronik imza ile nasıl imzalarım?',
    answer:
      'Belgeyi editörde açıp İmzala düğmesine basın. Bilgisayarınızda Saru E-İmza Köprüsü açık ve USB akıllı kart/token takılıysa imza, köprünün PIN penceresinde onaylandıktan sonra imzalı UDF dosyası olarak indirilir.',
  },
  {
    question: 'E-imza için hangi donanım ve yazılım gerekir?',
    answer:
      'PKCS#11 sürücüsüyle çalışan akıllı kart veya USB token ve Saru E-İmza Köprüsü yardımcı uygulaması gerekir. Yardımcı uygulama Windows, macOS ve Linux için GitHub Releases sayfasından indirilebilir.',
  },
  {
    question: 'PIN kodum ve özel anahtarım siteye gönderilir mi?',
    answer:
      'Hayır. PIN ve özel anahtar bilgisayarınızdaki köprü uygulamasında kalır; tarayıcı yalnız imzalanacak veriyi köprüye iletir, imza zarfı (sign.sgn) tarayıcıda üretilir ve belge sunucuya yüklenmez.',
  },
  {
    question: 'İmzalı UDF dosyası UYAP ile uyumlu mu?',
    answer:
      'Evet. İmza, UYAP editörünün beklediği detached CAdES-BES sign.sgn yapısındadır ve content.xml baytları değiştirilmez. İmzalı belge UDF Editörde açıldığında imzalayan bilgisi doğrulanarak gösterilir.',
  },
];

/** Masaüstünde imzayı uygulamanın kendisi atar; ayrı köprü yoktur. */
const DESKTOP_EIMZA_FAQ_ITEMS: FaqItem[] = [
  {
    question: 'E-imza için ne gerekir?',
    answer:
      'E-imza kartınız veya USB tokenınız, içinde geçerli bir sertifika ve kartınızın sürücüsü. Bunların dışında bir program kurmanız gerekmez.',
  },
  {
    question: 'PIN kodumu hangi pencere sorar?',
    answer: IS_LINUX_BUILD
      ? 'UDF Editör’ün kendi penceresi sorar. PIN yalnız o imza için kullanılır ve kaydedilmez.'
      : 'Kartınızın sürücüsüne göre Windows ya da UDF Editör sorar. İki durumda da PIN yalnız o imza için kullanılır ve kaydedilmez.',
  },
  {
    question: 'İmzaladığım belgede hangi bilgilerim görünür?',
    answer:
      'Sertifikanızda yer alan adınız, soyadınız ve T.C. kimlik numaranız gibi bilgiler imzalı dosyada bulunur; dosyayı paylaştığınız kişiler bunları görebilir.',
  },
  {
    question: 'İmzalı UDF dosyası UYAP ile uyumlu mu?',
    answer:
      'İmza, UYAP editörünün beklediği yapıda atılır ve belgenin içeriği değiştirilmez. İmzalı belgeyi UDF Editör’de açtığınızda imzalayan bilgisi gösterilir.',
  },
];

/** E-imza sayfası SSS'i — UI bloğu ve FAQPage JSON-LD birebir aynı metni kullanır. */
export const EIMZA_FAQ_ITEMS: FaqItem[] = IS_DESKTOP_BUILD
  ? DESKTOP_EIMZA_FAQ_ITEMS
  : WEB_EIMZA_FAQ_ITEMS;

export const HOME_SEO_PARAGRAPHS: string[] = [
  'UDF Editör, UYAP ve arabuluculuk süreçlerinde kullanılan .udf belgelerini tarayıcınızdan çıkmadan düzenlemenizi sağlayan ücretsiz bir çevrimiçi araçtır. Herhangi bir kurulum veya hesap oluşturma gerekmez; sayfayı açar açmaz yeni bir belge hazırlayabilir ya da cihazınızdaki mevcut bir UDF dosyasını içe aktarabilirsiniz.',
  'Editör A4 sayfa düzenini, üst ve alt bilgi alanlarını, tabloları, resimleri, Times New Roman yazı tipi zincirini ve UDF sekme duraklarını birebir korur. Yazı tipi boyutu, paragraf aralığı, girinti, hizalama, renk paleti, Türkçe harf dönüşümleri ve ara-değiştir gibi günlük işinizi hızlandıran araçlar şeritte hazırdır. Düzenlediğiniz belgeyi UDF, PDF veya DOCX olarak indirebilirsiniz.',
  'Birden fazla belgeyle çalışıyorsanız Belge Dönüştürücü sayfasında .udf dosyalarını toplu olarak PDF, DOCX ya da UDF biçimine çevirip tek bir ZIP dosyası olarak indirebilir, taranmış PDF belgelerini isteğe bağlı Türkçe OCR ile UDF\u2019e dönüştürebilirsiniz. Hazır arabuluculuk tutanakları, davet mektupları ve dilekçeler için Şablonlar bölümüne göz atabilirsiniz. Belgelerinizi USB akıllı kart veya token ile elektronik imzayla imzalamak için E-İmza sayfasındaki adımları izleyin.',
];

const ORGANIZATION = {
  '@type': 'Organization',
  name: 'SaruApp',
  url: 'https://saruapp.tech',
} as const;

export function websiteJsonLd(): WithContext<WebSite> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'UDF Editör',
    alternateName: 'SaruApp UDF Editör',
    url: absoluteUrl('/'),
    inLanguage: 'tr-TR',
    publisher: ORGANIZATION,
  };
}

export function softwareApplicationJsonLd(): WithContext<SoftwareApplication> {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'UDF Editör',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: absoluteUrl('/'),
    description:
      'UYAP UDF belgelerini tarayıcıda ücretsiz düzenleyin; UDF, PDF ve DOCX olarak indirin.',
    inLanguage: 'tr-TR',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'TRY',
    },
    publisher: ORGANIZATION,
  };
}

export function faqJsonLd(): WithContext<FAQPage> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function eimzaFaqJsonLd(): WithContext<FAQPage> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: EIMZA_FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function eimzaHowToJsonLd(): WithContext<HowTo> {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'UDF belgesini USB akıllı kart ile elektronik imzayla imzalama',
    description:
      'Saru E-İmza Köprüsü ile USB akıllı kart veya token kullanarak UYAP UDF belgesini nitelikli elektronik imzayla imzalayın.',
    step: [
      {
        '@type': 'HowToStep',
        name: 'Yardımcıyı kurun',
        text: 'Saru E-İmza Köprüsü uygulamasını indirip kurun; Ayarlar penceresinde kartınızın PKCS#11 modül yolunu girin.',
      },
      {
        '@type': 'HowToStep',
        name: 'Belgeyi hazırlayın',
        text: 'UDF Editörde belgeyi açın veya yeni belge oluşturup düzenleyin, ardından İmzala düğmesine basın.',
      },
      {
        '@type': 'HowToStep',
        name: 'Kartı takın ve izin verin',
        text: 'USB akıllı kart veya tokenı takın; ilk kullanımda köprünün site erişim izni penceresini onaylayın.',
      },
      {
        '@type': 'HowToStep',
        name: 'PIN girin ve indirin',
        text: 'Köprünün PIN penceresinde kart PIN kodunuzu girin; imzalı UDF dosyası indirilir.',
      },
    ],
  };
}

export function breadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
): WithContext<BreadcrumbList> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function howToJsonLd(): WithContext<HowTo> {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'UDF dosyasını PDF, DOCX veya UDF’e dönüştürme',
    description:
      'Birden fazla .udf belgesini toplu olarak PDF, DOCX veya UDF biçimine çevirip ZIP olarak indirin; PDF ve DOCX belgelerini UDF’e dönüştürün.',
    step: [
      {
        '@type': 'HowToStep',
        name: 'Dosyaları seçin',
        text: 'Kaynak türünü (UDF, PDF veya DOCX) seçip dönüştürmek istediğiniz dosyaları ekleyin.',
      },
      {
        '@type': 'HowToStep',
        name: 'Biçim seçin',
        text: 'Hedef biçimi (PDF, DOCX veya UDF) belirleyin; taranmış PDF’ler için OCR seçeneğini açın.',
      },
      {
        '@type': 'HowToStep',
        name: 'Dönüştürün ve indirin',
        text: 'Dönüştür düğmesine basın, kuyruk ve ilerleme ekranını bekleyin ve hazır dosyayı indirin.',
      },
    ],
  };
}

export function templateHowToJsonLd(label: string): WithContext<HowTo> {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: `${label} şablonunu doldurma ve indirme`,
    description: `${label} şablonunu formla hazırlayın, editörde düzenleyin ve UDF, PDF veya DOCX olarak indirin.`,
    step: [
      {
        '@type': 'HowToStep',
        name: 'Formu doldurun',
        text: 'Dosya türü, taraf sayıları, büro ve sonuç gibi alanları girin.',
      },
      {
        '@type': 'HowToStep',
        name: 'Belgeyi hazırlayın',
        text: '“Belgeyi hazırla” düğmesine basın; şablon bilgilerinizle editörde açılır.',
      },
      {
        '@type': 'HowToStep',
        name: 'Düzenleyip indirin',
        text: 'Yer tutucuları doldurup belgeyi UDF, PDF veya DOCX olarak indirin.',
      },
    ],
  };
}

export const SITEMAP_PATH = `${SITE_URL}/sitemap.xml`;
