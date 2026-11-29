import { normalizeText } from '@/lib/normalize';

import { MOCK_CATEGORIES } from './mockData';
import type { Category, UsualPrice, UsualPriceParams } from './types';

type MockJob = Omit<UsualPrice['job'], 'category_id'> & { low: number; typical: number; high: number };

/**
 * Usual prices for mock mode: each mock category's main job with its Beirut
 * figures, copied from docs/price-survey/price_estimates_2026-11.csv and
 * backend/data/price_jobs.csv (the real backend shows only founder-approved rows).
 * The mock answers for Beirut wherever the phone is.
 */
const MAIN_JOBS: Record<string, MockJob> = {
  'plumber': { slug: 'plumber.unblock-sink', name_en: 'Unblock a kitchen or bathroom sink', name_ar: 'تسليك مجلى أو مغسلة', unit: 'job', includes: 'all', low: 15, typical: 30, high: 80 },
  'electrician': { slug: 'electrician.changeover-switch', name_en: 'Install a change-over switch (state power / generator)', name_ar: 'تركيب تحويلة دولة / اشتراك', unit: 'job', includes: 'labour', low: 20, typical: 40, high: 80 },
  'appliance-repair': { slug: 'appliance-repair.fridge-gas', name_en: 'Fridge: refill gas', name_ar: 'تعباية غاز براد', unit: 'job', includes: 'all', low: 25, typical: 40, high: 70 },
  'locksmith': { slug: 'locksmith.open-door', name_en: 'Open a locked-out house door', name_ar: 'فتح باب بيت مقفول', unit: 'job', includes: 'all', low: 15, typical: 35, high: 60 },
  'cleaning': { slug: 'cleaning.hourly', name_en: 'House cleaner, per hour', name_ar: 'عاملة تنظيف، بالساعة', unit: 'hour', includes: 'all', low: 5.5, typical: 7, high: 9 },
  'solar': { slug: 'solar.system-5kw', name_en: 'Complete system: ~5 kW inverter, ~10 kWh lithium battery, panels, fitted', name_ar: 'نظام طاقة شمسية كامل حوالي 5 كيلوواط مع التركيب', unit: 'job', includes: 'all', low: 4500, typical: 6500, high: 9000 },
  'laptop-repair': { slug: 'laptop-repair.windows-reinstall', name_en: 'Reinstall Windows, keep files if possible', name_ar: 'تنزيل ويندوز من جديد', unit: 'job', includes: 'all', low: 10, typical: 20, high: 30 },
  'phone-repair': { slug: 'phone-repair.screen-iphone-11', name_en: 'iPhone 11 screen, non-original, fitted', name_ar: 'شاشة آيفون 11 (مش أصلية) مع التركيب', unit: 'job', includes: 'all', low: 30, typical: 50, high: 90 },
  'barber': { slug: 'barber.haircut', name_en: "Men's haircut", name_ar: 'قصّة شعر رجّالي', unit: 'job', includes: 'all', low: 10, typical: 16, high: 25 },
  'hair-salon': { slug: 'hair-salon.blow-dry', name_en: 'Blow-dry, medium hair', name_ar: 'سشوار، شعر وسط', unit: 'job', includes: 'all', low: 7, typical: 10, high: 15 },
  'mechanic': { slug: 'mechanic.front-brake-pads', name_en: 'Front brake pads, common sedan, standard pads, fitted', name_ar: 'فحمات فرام قدّام مع التركيب', unit: 'job', includes: 'all', low: 40, typical: 70, high: 120 },
  'car-electrician': { slug: 'car-electrician.battery-70ah', name_en: 'Car battery ~70 Ah, fitted', name_ar: 'بطارية سيارة 70 أمبير مع التركيب', unit: 'item', includes: 'all', low: 75, typical: 105, high: 150 },
  'tyres': { slug: 'tyres.puncture', name_en: 'Puncture repair', name_ar: 'تصليح بنشر', unit: 'job', includes: 'all', low: 2, typical: 3, high: 5 },
  'laundry': { slug: 'laundry.wash-fold-kg', name_en: 'Wash and fold, per kg', name_ar: 'غسيل وطوي، بالكيلو', unit: 'kg', includes: 'all', low: 1.5, typical: 2.2, high: 3 },
  'printing': { slug: 'printing.bw-a4', name_en: 'Black and white copy, A4, one page', name_ar: 'نسخة أبيض وأسود A4، صفحة', unit: 'item', includes: 'all', low: 0.1, typical: 0.2, high: 0.25 },
  'pediatrician': { slug: 'pediatrician.consultation', name_en: 'Clinic consultation', name_ar: 'كشفية بالعيادة', unit: 'visit', includes: 'all', low: 30, typical: 45, high: 60 },
  'dermatologist': { slug: 'dermatologist.consultation', name_en: 'Clinic consultation', name_ar: 'كشفية بالعيادة', unit: 'visit', includes: 'all', low: 35, typical: 50, high: 70 },
  'dentist': { slug: 'dentist.cleaning', name_en: 'Cleaning and scaling', name_ar: 'تنظيف أسنان وإزالة كلس', unit: 'job', includes: 'all', low: 30, typical: 45, high: 70 },
  'optician': { slug: 'optician.eye-exam', name_en: 'Eye test', name_ar: 'فحص نظر', unit: 'visit', includes: 'all', low: 0, typical: 10, high: 30 },
  'vet': { slug: 'vet.consultation', name_en: 'Clinic consultation', name_ar: 'كشفية بيطري بالعيادة', unit: 'visit', includes: 'all', low: 20, typical: 35, high: 50 },
  'lawyer': { slug: 'lawyer.consultation', name_en: 'First consultation, about 1 hour', name_ar: 'استشارة أولى، حوالي ساعة', unit: 'visit', includes: 'all', low: 50, typical: 100, high: 200 },
  'personal-trainer': { slug: 'personal-trainer.session', name_en: 'One session, 1 hour', name_ar: 'جلسة تمرين خاص، ساعة', unit: 'hour', includes: 'all', low: 20, typical: 35, high: 50 },
  'shawarma-manakish': { slug: 'shawarma-manakish.manousheh-zaatar', name_en: 'Manousheh zaatar', name_ar: 'منقوشة زعتر', unit: 'item', includes: 'all', low: 1, typical: 1.75, high: 3 },
  'fast-food': { slug: 'fast-food.burger-meal', name_en: 'Classic burger meal (burger, fries, soft drink)', name_ar: 'وجبة برغر (برغر، بطاطا، مشروب)', unit: 'item', includes: 'all', low: 7, typical: 10, high: 13 },
  'restaurant': { slug: 'restaurant.hummus', name_en: 'Hummus plate', name_ar: 'صحن حمّص', unit: 'item', includes: 'all', low: 3, typical: 5, high: 8 },
  'cafe': { slug: 'cafe.espresso', name_en: 'Espresso, single', name_ar: 'إسبرسو', unit: 'item', includes: 'all', low: 1.5, typical: 2.5, high: 3.5 },
  'bakery': { slug: 'bakery.croissant', name_en: 'Plain croissant', name_ar: 'كرواسون سادة', unit: 'item', includes: 'all', low: 1, typical: 1.8, high: 2.5 },
  'juice-ice-cream': { slug: 'juice-ice-cream.orange-juice-small', name_en: 'Fresh orange juice, small (~250–350 ml)', name_ar: 'كاسة عصير ليمون طازة، صغيرة', unit: 'item', includes: 'all', low: 2.5, typical: 4, high: 6 },
  'arabic-sweets': { slug: 'arabic-sweets.knefeh', name_en: "Knefeh in ka'ak (one)", name_ar: 'كنافة بالكعكة', unit: 'item', includes: 'all', low: 2, typical: 3, high: 4.5 },
  'supermarket': { slug: 'supermarket.tomatoes-kg', name_en: 'Tomatoes, 1 kg', name_ar: 'بندورة، كيلو', unit: 'kg', includes: 'all', low: 0.9, typical: 1.4, high: 2.2 },
  'mini-market': { slug: 'mini-market.milk-1l', name_en: 'Fresh milk, 1 L', name_ar: 'حليب طازة، ليتر', unit: 'litre', includes: 'all', low: 1.8, typical: 2.2, high: 3 },
  'greengrocer': { slug: 'greengrocer.tomatoes-kg', name_en: 'Tomatoes, 1 kg', name_ar: 'بندورة، كيلو', unit: 'kg', includes: 'all', low: 0.8, typical: 1.3, high: 2.1 },
  'butcher': { slug: 'butcher.beef-kg', name_en: 'Beef (local cut for stew), 1 kg', name_ar: 'لحمة بقر للطبخ، كيلو', unit: 'kg', includes: 'all', low: 13, typical: 14.75, high: 18 },
  'clothes': { slug: 'clothes.jeans', name_en: 'Adult jeans, everyday, mid-range', name_ar: 'بنطلون جينز عادي', unit: 'item', includes: 'all', low: 15, typical: 30, high: 70 },
  'shoes': { slug: 'shoes.sneakers', name_en: 'Everyday sneakers, non-designer', name_ar: 'صبّاط سبور عادي (مش ماركة)', unit: 'item', includes: 'all', low: 25, typical: 60, high: 150 },
  'jewellery': { slug: 'jewellery.making-charge-gram', name_en: "Making charge on 21K gold, per gram, on top of the day's gold price", name_ar: 'مصنعية دهب عيار 21، للغرام', unit: 'item', includes: 'all', low: 2, typical: 4, high: 8 },
  'perfume-cosmetics': { slug: 'perfume-cosmetics.refill-perfume-50ml', name_en: 'Refill (copy) perfume, 50 ml', name_ar: 'تعباية عطر 50 مل', unit: 'item', includes: 'all', low: 5, typical: 8, high: 15 },
  'hardware': { slug: 'hardware.cement-50kg', name_en: 'Cement, 50 kg bag', name_ar: 'كيس ترابة 50 كيلو', unit: 'item', includes: 'all', low: 8, typical: 11, high: 15 },
  'furniture': { slug: 'furniture.sofa-3-seat', name_en: '3-seat sofa, mid-range', name_ar: 'كنباية 3 مقاعد، نوع وسط', unit: 'item', includes: 'all', low: 220, typical: 380, high: 800 },
  'pet-shop': { slug: 'pet-shop.cat-litter-10l', name_en: 'Cat litter, 10 L', name_ar: 'رمل قطط 10 ليتر', unit: 'item', includes: 'all', low: 5.5, typical: 7, high: 9 },
  'phone-shop': { slug: 'phone-shop.screen-protector', name_en: 'Glass screen protector, fitted', name_ar: 'لزقة شاشة قزاز مع التركيب', unit: 'item', includes: 'all', low: 3, typical: 6, high: 10 },
  'computer-shop': { slug: 'computer-shop.wireless-mouse', name_en: 'Basic wireless mouse', name_ar: 'ماوس لاسلكي عادي', unit: 'item', includes: 'all', low: 8, typical: 9.5, high: 13 },
  'florist': { slug: 'florist.single-rose', name_en: 'One red rose', name_ar: 'وردة حمرا وحدة', unit: 'item', includes: 'all', low: 1.5, typical: 2.5, high: 4 },
  'bookshop': { slug: 'bookshop.paperback-novel', name_en: 'New paperback novel', name_ar: 'رواية جديدة', unit: 'item', includes: 'all', low: 12, typical: 17, high: 25 },
  'stationery': { slug: 'stationery.notebook-100', name_en: 'Notebook, 100 pages', name_ar: 'دفتر 100 صفحة', unit: 'item', includes: 'all', low: 0.6, typical: 1.5, high: 8 },
  'toy-shop': { slug: 'toy-shop.rc-car', name_en: 'Basic remote-control car', name_ar: 'سيارة ريموت عادية', unit: 'item', includes: 'all', low: 15, typical: 30, high: 70 },
  'generator': { slug: 'generator.flat-5a-month', name_en: 'Unmetered flat subscription, 5 A, per month', name_ar: 'اشتراك موتير مقطوع 5 أمبير، بالشهر', unit: 'month', includes: 'all', low: 150, typical: 200, high: 250 },
  'gas-cylinders': { slug: 'gas-cylinders.delivery-fee', name_en: 'Delivery fee for one cylinder', name_ar: 'توصيل جرّة غاز', unit: 'item', includes: 'all', low: 0, typical: 1.4, high: 3 },
  'movers': { slug: 'movers.apartment-in-city', name_en: 'Move a 2-bedroom apartment within the same city', name_ar: 'نقل شقة غرفتين ضمن نفس المدينة', unit: 'job', includes: 'all', low: 100, typical: 180, high: 400 },
  'event-venue': { slug: 'event-venue.wedding-per-person', name_en: 'Wedding dinner, per guest', name_ar: 'عشا عرس، للشخص', unit: 'person', includes: 'all', low: 50, typical: 85, high: 130 },
  'money-transfer': { slug: 'money-transfer.send-100-local', name_en: 'Fee to send $100 inside Lebanon', name_ar: 'رسم تحويل 100$ داخل لبنان', unit: 'item', includes: 'all', low: 0, typical: 1, high: 2 },
};

/** The one leaf category a search text names, like the backend's search line. */
function categoryForText(q: string): Category | undefined {
  const text = normalizeText(q);
  if (text.length < 2) return undefined;
  const hasChildren = new Set(MOCK_CATEGORIES.map((c) => c.parent_id));
  const matches = MOCK_CATEGORIES.filter(
    (c) =>
      !hasChildren.has(c.id) &&
      [c.name_en, c.name_ar, ...(c.aliases ?? [])].some((name) => normalizeText(name).includes(text)),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * The backend's display rounding (round_price in backend/app/services/prices.py): whole
 * dollars from $10, $0.50 steps from $1, $0.05 steps below, halves up. Counted in cents
 * so 2.25 does not become 2.2499999.
 */
function roundPrice(amount: number): number {
  const cents = Math.round(amount * 100);
  const step = cents >= 1000 ? 100 : cents >= 100 ? 50 : 5;
  return (Math.floor((cents + step / 2) / step) * step) / 100;
}

/** GET /prices/usual in mock mode. */
export function mockUsualPrice(params: UsualPriceParams): UsualPrice | null {
  const category =
    params.category_id !== undefined
      ? MOCK_CATEGORIES.find((c) => c.id === params.category_id)
      : params.q
        ? categoryForText(params.q)
        : undefined;
  const job = category ? MAIN_JOBS[category.slug] : undefined;
  if (!category || !job) return null;
  const { low, typical, high, ...rest } = job;
  return {
    job: { ...rest, category_id: category.id },
    region: 'beirut',
    source: 'estimate',
    low: roundPrice(low),
    typical: roundPrice(typical),
    high: roundPrice(high),
    count: null,
    as_of: '2026-11-01',
    first_date: null,
    last_date: null,
  };
}
