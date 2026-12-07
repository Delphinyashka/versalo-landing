/**
 * The storefront in the hero: one product, shown in 7 of Versalo's 30 languages.
 * Copy is written the way a local shop would phrase it, not word for word.
 */
export interface DemoLanguage {
  /** Button id. */
  code: string;
  /** Language name in that language, shown on the button and in the store's switcher. */
  label: string;
  /** BCP 47 tag set on the storefront, so screen readers switch voice. */
  lang: string;
  dir: 'ltr' | 'rtl';
  title: string;
  desc: string;
  cta: string;
  ship: string;
}

export const TOTAL_LANGUAGES = 30;

export const demoLanguages: DemoLanguage[] = [
  {
    code: 'en',
    label: 'English',
    lang: 'en',
    dir: 'ltr',
    title: 'Stoneware mug, Fog',
    desc: 'Handmade in Lisbon. Holds 350 ml.',
    cta: 'Add to cart',
    ship: 'Free shipping on orders over $50',
  },
  {
    code: 'de',
    label: 'Deutsch',
    lang: 'de',
    dir: 'ltr',
    title: 'Steinzeugbecher, Nebel',
    desc: 'Handgefertigt in Lissabon. Fasst 350 ml.',
    cta: 'In den Warenkorb',
    ship: 'Kostenloser Versand ab 50 $',
  },
  {
    code: 'fr',
    label: 'Français',
    lang: 'fr',
    dir: 'ltr',
    title: 'Mug en grès, Brume',
    desc: 'Fait main à Lisbonne. Contenance : 350 ml.',
    cta: 'Ajouter au panier',
    ship: 'Livraison offerte dès 50 $',
  },
  {
    code: 'es',
    label: 'Español',
    lang: 'es',
    dir: 'ltr',
    title: 'Taza de gres, Niebla',
    desc: 'Hecha a mano en Lisboa. Capacidad: 350 ml.',
    cta: 'Añadir al carrito',
    ship: 'Envío gratis a partir de 50 $',
  },
  {
    code: 'ja',
    label: '日本語',
    lang: 'ja',
    dir: 'ltr',
    title: 'ストーンウェア マグ（フォグ）',
    desc: 'リスボンで手作り。容量350ml。',
    cta: 'カートに追加',
    ship: '50ドル以上のご注文で送料無料',
  },
  {
    code: 'ar',
    label: 'العربية',
    lang: 'ar',
    dir: 'rtl',
    title: 'كوب من الخزف الحجري، رمادي ضبابي',
    desc: 'مصنوع يدويًا في لشبونة. سعته 350 مل.',
    cta: 'أضف إلى السلة',
    ship: 'شحن مجاني للطلبات فوق 50 دولارًا',
  },
  {
    code: 'uk',
    label: 'Українська',
    lang: 'uk',
    dir: 'ltr',
    title: 'Кухоль із кам’яної кераміки, Туман',
    desc: 'Зроблено вручну в Лісабоні. Об’єм 350 мл.',
    cta: 'Додати в кошик',
    ship: 'Безкоштовна доставка від 50 $',
  },
];
