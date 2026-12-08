// ───────────────────────── MONARCH data ─────────────────────────
// Bundled catalogue = offline fallback. At runtime api.hydrate() replaces these arrays in place with live DB records.
import GEO_SEED from './geodata.js'
// Geography: [id, parentId, level(0 governorate · 1 district · 2 subdistrict · 3 locality), ar, en, lat, lng, slug]
export const GEO = [...GEO_SEED]
export const BANNERS = []
export const SECTIONS = []
export const SETTINGS = { nearbyRadiusKm: 25 }
export const CITIES = [
  { id: 'damascus', ar: 'دمشق', en: 'Damascus', areas: [['المالكي', 'Al-Malki'], ['أبو رمانة', 'Abu Rummaneh'], ['المزة', 'Mezzeh'], ['كفرسوسة', 'Kafr Sousa'], ['الشعلان', 'Shaalan'], ['باب توما', 'Bab Touma'], ['مشروع دمر', 'Dummar']] },
  { id: 'rif-dimashq', ar: 'ريف دمشق', en: 'Rif Dimashq', areas: [['جرمانا', 'Jaramana'], ['قدسيا', 'Qudsaya'], ['صحنايا', 'Sahnaya'], ['بلودان', 'Bloudan'], ['الزبداني', 'Al-Zabadani'], ['معلولا', 'Maaloula'], ['يعفور', 'Yaafour'], ['الديماس', 'Al-Dimas']] },
  { id: 'aleppo', ar: 'حلب', en: 'Aleppo', areas: [['العزيزية', 'Al-Aziziyeh'], ['الفرقان', 'Al-Furqan'], ['الشهباء', 'Al-Shahba']] },
  { id: 'latakia', ar: 'اللاذقية', en: 'Latakia', areas: [['الشاطئ الأزرق', 'Blue Beach'], ['الزراعة', 'Al-Ziraa']] },
  { id: 'homs', ar: 'حمص', en: 'Homs', areas: [['الإنشاءات', 'Al-Inshaat'], ['الغوطة', 'Al-Ghouta']] },
  { id: 'tartus', ar: 'طرطوس', en: 'Tartus', areas: [['الكورنيش', 'Corniche']] },
]

export const REST_CATS = [
  ['all', 'الكل', 'All'], ['arabic', 'مطاعم عربية', 'Arabic'], ['italian', 'إيطالية', 'Italian'], ['turkish', 'تركية', 'Turkish'],
  ['fast', 'وجبات سريعة', 'Fast food'], ['grill', 'مشويات', 'Grills'], ['seafood', 'مأكولات بحرية', 'Seafood'],
  ['family', 'مطاعم عائلية', 'Family'], ['fine', 'مطاعم فاخرة', 'Fine dining'],
]
export const CAFE_CATS = [
  ['all', 'الكل', 'All'], ['luxury', 'كافيهات فاخرة', 'Luxury'], ['specialty', 'قهوة مختصة', 'Specialty'], ['desserts', 'حلويات', 'Desserts'],
  ['bakery', 'مخابز', 'Bakeries'], ['icecream', 'آيس كريم', 'Ice cream'], ['work', 'للعمل والدراسة', 'Work & study'], ['family', 'كافيهات عائلية', 'Family'],
]
export const PROD_CATS = [
  ['all', 'الكل', 'All'], ['clothing', 'الملابس', 'Clothing'], ['shoes', 'الأحذية', 'Shoes'], ['accessories', 'الإكسسوارات', 'Accessories'],
  ['perfume', 'العطور', 'Perfumes'], ['electronics', 'الإلكترونيات', 'Electronics'], ['home', 'المنزل', 'Home'],
  ['care', 'العناية الشخصية', 'Personal care'], ['daily', 'المنتجات اليومية', 'Daily essentials'],
]

// ── Tourism & Entertainment | السياحة والترفيه — 3 groups, each with sub-categories ──
export const TOUR_CATS = [
  ['all', 'الكل', 'All'], ['games', 'ألعاب وترفيه', 'Games & fun'], ['trips', 'سياحة ورحلات', 'Tourism & trips'], ['activities', 'أنشطة وتجارب', 'Activities'],
]
export const TOUR_SUBS = {
  games: [['bowling', 'بولينغ', 'Bowling'], ['billiards', 'بلياردو', 'Billiards'], ['playstation', 'بلايستيشن', 'PlayStation'], ['arcade', 'ألعاب إلكترونية', 'Arcade'], ['vr', 'واقع افتراضي VR', 'VR'], ['escape', 'غرف الهروب', 'Escape rooms'], ['familyfun', 'ترفيه عائلي', 'Family fun'], ['amusement', 'مدن ملاهي', 'Amusement parks']],
  trips: [['resorts', 'منتجعات', 'Resorts'], ['hotels', 'فنادق', 'Hotels'], ['chalets', 'شاليهات', 'Chalets'], ['summer', 'مصايف', 'Summer retreats'], ['tours', 'رحلات سياحية', 'Tours'], ['nature', 'أماكن طبيعية', 'Nature spots'], ['heritage', 'أماكن أثرية وتاريخية', 'Heritage sites'], ['familytrips', 'رحلات عائلية', 'Family trips'], ['nearby', 'أماكن سياحية قريبة', 'Nearby getaways']],
  activities: [['horse', 'ركوب الخيل', 'Horse riding'], ['sports', 'أنشطة رياضية', 'Sports'], ['pools', 'مسابح', 'Pools'], ['clubs', 'نوادي رياضية', 'Sports clubs'], ['outdoor', 'أنشطة خارجية', 'Outdoor'], ['experiences', 'تجارب ترفيهية', 'Experiences']],
}

const TOUR_GAL = { bloudan: ['t-chalet'], orchard: ['t-resort'], maaloula: [], luna: [], strike: ['t-gaming'], aqua: ['t-chalet'] }
const v = (id, type, cat, ar, en, img, gallery, rating, reviews, city, area, dist, logo, tagAr, tagEn, hours = '12:00 – 00:00') =>
  ({ id, type, cat, name: { ar, en }, img, gallery, rating, reviews, city, area, dist, logo, tagline: { ar: tagAr, en: tagEn }, hours })

export const VENDORS = [
  v('yasmin', 'restaurant', 'arabic', 'بيت الياسمين', 'Bayt Al Yasmin', 'r-arabic', ['r-arabic', 'r-grill'], 4.8, 2140, 'damascus', ['باب توما', 'Bab Touma'], 1.2, ['ي', 'Y', '#7A2E1F'], 'مطبخ شامي أصيل في قلب دمشق القديمة', 'Authentic Damascene kitchen in the old city', '09:00 – 00:00'),
  v('lumiere', 'restaurant', 'italian', 'تراتوريا لوميير', 'Trattoria Lumière', 'r-italian', ['r-italian', 'r-fine'], 4.7, 1386, 'damascus', ['أبو رمانة', 'Abu Rummaneh'], 2.4, ['L', 'L', '#1F3B2D'], 'بيتزا الحطب وباستا طازجة يومياً', 'Wood-fired pizza & fresh daily pasta'),
  v('saray', 'restaurant', 'turkish', 'إسطنبول سراي', 'Istanbul Saray', 'r-turkish', ['r-turkish', 'r-grill'], 4.6, 980, 'damascus', ['الشعلان', 'Shaalan'], 0.8, ['س', 'S', '#8C1D2C'], 'نكهات عثمانية على الفحم', 'Ottoman flavors over charcoal'),
  v('smash', 'restaurant', 'fast', 'سماش رويال', 'Smash Royale', 'r-burger', ['r-burger'], 4.5, 3210, 'damascus', ['المزة', 'Mezzeh'], 1.6, ['SR', 'SR', '#111111'], 'برجر حرفي بلمسة ملكية', 'Craft burgers with a royal touch', '11:00 – 02:00'),
  v('jamr', 'restaurant', 'grill', 'جمر الشام', 'Jamr Al Sham', 'r-grill', ['r-grill', 'r-arabic'], 4.8, 2655, 'damascus', ['مشروع دمر', 'Dummar'], 3.1, ['ج', 'J', '#3B1F12'], 'مشاوي على جمر السنديان', 'Grills over oak embers'),
  v('marina', 'restaurant', 'seafood', 'مارينا بلو', 'Marina Blue', 'r-seafood', ['r-seafood'], 4.7, 744, 'latakia', ['الشاطئ الأزرق', 'Blue Beach'], 0.6, ['M', 'M', '#0E3A5B'], 'صيد اليوم بإطلالة على البحر', 'Catch of the day with a sea view'),
  v('noir', 'restaurant', 'fine', 'ميزون نوار', 'Maison Noir', 'r-fine', ['r-fine', 'hero-dining'], 4.9, 512, 'damascus', ['أبو رمانة', 'Abu Rummaneh'], 2.2, ['N', 'N', '#0D0D1A'], 'تجربة طعام فاخرة بتوقيع الشيف', 'A chef-signed fine dining experience', '19:00 – 01:00'),
  v('sufra', 'restaurant', 'family', 'سفرة العيلة', 'Sufrat Al Aileh', 'r-arabic', ['r-arabic', 'r-turkish', 'r-grill'], 4.6, 1890, 'damascus', ['كفرسوسة', 'Kafr Sousa'], 2.9, ['ع', 'A', '#5C3A1E'], 'ولائم عائلية بكرم شامي', 'Family feasts with Damascene generosity'),

  v('origin', 'cafe', 'specialty', 'أوريجن روسترز', 'Origin Roasters', 'c-specialty', ['c-specialty', 'c-v60'], 4.9, 1120, 'damascus', ['المالكي', 'Al-Malki'], 0.4, ['O', 'O', '#3E2A1E'], 'محمصة قهوة مختصة', 'Specialty coffee roastery', '07:30 – 23:00'),
  v('qasr', 'cafe', 'desserts', 'حلويات القصر', 'Al Qasr Sweets', 'c-dessert', ['c-dessert', 'c-kunafa'], 4.8, 2302, 'damascus', ['الشعلان', 'Shaalan'], 0.9, ['ق', 'Q', '#6B4A1F'], 'حلويات شرقية منذ 1958', 'Oriental sweets since 1958', '09:00 – 00:00'),
  v('fournil', 'cafe', 'bakery', 'لو فورنيل', 'Le Fournil', 'c-bakery', ['c-bakery', 'c-croissant'], 4.7, 860, 'damascus', ['أبو رمانة', 'Abu Rummaneh'], 1.8, ['F', 'F', '#8A5A2B'], 'مخبز فرنسي حرفي', 'Artisan French bakery', '07:00 – 21:00'),
  v('gelato', 'cafe', 'icecream', 'جيلاتو ريالي', 'Gelato Reale', 'c-icecream', ['c-icecream'], 4.6, 640, 'damascus', ['المزة', 'Mezzeh'], 1.4, ['G', 'G', '#5E7D4E'], 'جيلاتو إيطالي يُحضّر يومياً', 'Italian gelato made daily', '11:00 – 01:00'),
  v('study', 'cafe', 'work', 'ذا ستادي روم', 'The Study Room', 'c-lounge', ['c-lounge', 'c-specialty'], 4.7, 1530, 'damascus', ['كفرسوسة', 'Kafr Sousa'], 2.6, ['SR', 'SR', '#2F3B33'], 'مساحة هادئة للعمل والدراسة', 'A calm space to work & study', '08:00 – 02:00'),
  v('velvet', 'cafe', 'luxury', 'فيلفيت كافيه', 'Velvet Café', 'hero-coffee', ['hero-coffee', 'c-croissant'], 4.8, 1270, 'damascus', ['المالكي', 'Al-Malki'], 0.7, ['V', 'V', '#4B2A6B'], 'كافيه فاخر بأجواء باريسية', 'A luxury café with Parisian charm', '08:00 – 00:00'),
  v('corner', 'cafe', 'family', 'ركن العائلة', 'Family Corner', 'c-croissant', ['c-croissant', 'c-dessert', 'c-icecream'], 4.5, 990, 'damascus', ['مشروع دمر', 'Dummar'], 3.4, ['FC', 'FC', '#7A4B2A'], 'جلسات عائلية ومساحة للأطفال', 'Family seating & kids corner', '10:00 – 00:00'),

  v('dor', 'store', 'perfume', 'ميزون دور', "Maison d'Or", 'p-perfume-dark', [], 4.9, 812, 'all', ['المالكي', 'Al-Malki'], 0.9, ['D', 'D', '#0D0D1A'], 'دار عطور فاخرة', 'Luxury fragrance house', '10:00 – 22:00'),
  v('stride', 'store', 'shoes', 'ستَرايد', 'Stride', 'p-sneakers', [], 4.7, 604, 'all', ['المزة', 'Mezzeh'], 1.5, ['S', 'S', '#222222'], 'أحذية جلدية بتصميم معاصر', 'Contemporary leather footwear', '10:00 – 22:00'),
  v('chronos', 'store', 'accessories', 'كرونوس', 'Chronos', 'p-watch', [], 4.8, 377, 'all', ['أبو رمانة', 'Abu Rummaneh'], 2.1, ['C', 'C', '#2A1458'], 'ساعات وإكسسوارات راقية', 'Fine watches & accessories', '10:00 – 22:00'),
  v('sonique', 'store', 'electronics', 'سونيك', 'Sonique', 'p-headphones', [], 4.6, 1105, 'all', ['المزة', 'Mezzeh'], 1.9, ['S', 'S', '#1C2B4A'], 'تقنية صوت متقدمة', 'Advanced audio technology', '10:00 – 23:00'),
  v('atelier', 'store', 'clothing', 'أتيليه مودا', 'Atelier Moda', 'p-blazer', [], 4.7, 520, 'all', ['الشعلان', 'Shaalan'], 1.1, ['A', 'A', '#14213D'], 'أزياء مفصّلة بإتقان', 'Expertly tailored fashion', '10:00 – 22:00'),
  v('beauty', 'store', 'care', 'لوميير بيوتي', 'Lumière Beauty', 'p-skincare', [], 4.8, 930, 'all', ['المالكي', 'Al-Malki'], 0.5, ['LB', 'LB', '#8A6A3B'], 'عناية فاخرة بالبشرة', 'Luxury skincare', '10:00 – 22:00'),
  v('casa', 'store', 'home', 'كازا نوفا', 'Casa Nova', 'p-home', [], 4.6, 288, 'all', ['كفرسوسة', 'Kafr Sousa'], 2.7, ['CN', 'CN', '#6B5B4B'], 'ديكور منزلي بلمسة هادئة', 'Calm, refined home décor', '10:00 – 21:00'),
  v('bean', 'store', 'daily', 'بين آند كو', 'Bean & Co', 'c-v60', [], 4.7, 455, 'all', ['المالكي', 'Al-Malki'], 0.6, ['B', 'B', '#3E2A1E'], 'أساسيات يومية مختارة', 'Curated daily essentials', '08:00 – 22:00'),

  // ── Tourism & Entertainment ──
  ...[
    ['strike', 'games', 'bowling', 'سترايك رويال', 'Strike Royale', 't-bowling', 4.8, 1320, 'rif-dimashq', ['جرمانا', 'Jaramana'], ['SR', 'SR', '#2A1458'], 'بولينغ فاخر بإضاءة سينمائية', 'Luxury bowling under cinematic light', '14:00 – 02:00'],
    ['cue', 'games', 'billiards', 'كيو لاونج', 'Cue Lounge', 't-billiards', 4.7, 640, 'damascus', ['الشعلان', 'Shaalan'], ['C', 'C', '#1F3B2D'], 'بلياردو بأجواء نادٍ خاص', 'Billiards with private-club ambience', '13:00 – 01:00'],
    ['pixel', 'games', 'playstation', 'بيكسل أرينا', 'Pixel Arena', 't-gaming', 4.6, 2210, 'damascus', ['المزة', 'Mezzeh'], ['PA', 'PA', '#1C2B4A'], 'صالة ألعاب PS5 وشاشات عملاقة', 'PS5 lounge with giant screens', '12:00 – 03:00'],
    ['vrverse', 'games', 'vr', 'في آر فيرس', 'VR Verse', 't-vr', 4.8, 870, 'rif-dimashq', ['قدسيا', 'Qudsaya'], ['VR', 'VR', '#3B1F6B'], 'عوالم افتراضية بتقنية متقدمة', 'Next-gen virtual worlds', '12:00 – 00:00'],
    ['enigma', 'games', 'escape', 'إنيغما — غرف الهروب', 'Enigma Escape Rooms', 't-escape', 4.9, 530, 'damascus', ['أبو رمانة', 'Abu Rummaneh'], ['E', 'E', '#3E2A1E'], 'ألغاز سينمائية لفريقك', 'Cinematic puzzles for your team', '13:00 – 00:00'],
    ['luna', 'games', 'amusement', 'لونا بارك', 'Luna Park', 't-amusement', 4.6, 3150, 'rif-dimashq', ['صحنايا', 'Sahnaya'], ['L', 'L', '#6C2BD9'], 'مدينة ملاهي للعائلة كلها', 'An amusement park for the whole family', '16:00 – 00:00'],
    ['bloudan', 'trips', 'resorts', 'منتجع بلودان الكبير', 'Bloudan Grand Resort', 't-resort', 4.9, 1180, 'rif-dimashq', ['بلودان', 'Bloudan'], ['B', 'B', '#0E3A5B'], 'منتجع جبلي بمسبح لا متناهٍ', 'Mountain resort with an infinity pool', '24/7'],
    ['orchard', 'trips', 'chalets', 'شاليهات البستان', 'Orchard Chalets', 't-chalet', 4.7, 460, 'rif-dimashq', ['الزبداني', 'Al-Zabadani'], ['O', 'O', '#3B5A2E'], 'شاليهات خاصة بين البساتين', 'Private chalets among the orchards', '24/7'],
    ['maaloula', 'trips', 'heritage', 'رحلات معلولا التراثية', 'Maaloula Heritage Trips', 't-heritage', 4.8, 720, 'rif-dimashq', ['معلولا', 'Maaloula'], ['م', 'M', '#8A5A2B'], 'رحلات يومية مع مرشد مختص', 'Guided day trips to living history', '08:00 – 18:00'],
    ['equestria', 'activities', 'horse', 'نادي يعفور للفروسية', 'Yaafour Equestrian Club', 't-horse', 4.8, 390, 'rif-dimashq', ['يعفور', 'Yaafour'], ['Y', 'Y', '#5C3A1E'], 'فروسية بإشراف مدربين محترفين', 'Riding with professional coaches', '07:00 – 19:00'],
    ['aqua', 'activities', 'pools', 'أكوا كلوب', 'Aqua Club', 't-resort', 4.5, 980, 'rif-dimashq', ['الديماس', 'Al-Dimas'], ['A', 'A', '#0E5B5B'], 'مسابح ونادٍ صيفي للعائلات', 'Pools & a summer club for families', '09:00 – 21:00'],
  ].map(([id, cat, sub, ar, en, img, rating, reviews, city, area, logo, tA, tE, hours], i) =>
    ({ ...v(id, 'tourism', cat, ar, en, img, [img, ...(TOUR_GAL[id] || [])], rating, reviews, city, area, [3.4, 1.9, 1.2, 6.8, 2.2, 9.5, 41, 38, 52, 24, 14][i], logo, tA, tE, hours), sub })),
]

const o = (id, v, ar, en, old, price, endsIn, img, tags = [], sold = 200, gallery) => ({ id, v, title: { ar, en }, old, price, endsIn, img, tags, sold, gallery })

export const OFFERS = [
  o('o1', 'yasmin', 'مازة شامية فاخرة لشخصين', 'Damascene Mezze for Two', 100000, 60000, 52, 'r-arabic', ['exclusive', 'popular'], 1840),
  o('o2', 'yasmin', 'فطور شامي مفتوح', 'Open Damascene Breakfast', 75000, 52500, 140, 'r-arabic', [], 620),
  o('o3', 'lumiere', 'بيتزا بوراتا + باستا الترافل', 'Burrata Pizza + Truffle Pasta', 180000, 117000, 30, 'r-italian', ['popular'], 1312),
  o('o4', 'lumiere', 'عشاء إيطالي لشخصين', 'Italian Dinner for Two', 260000, 182000, 200, 'r-italian', [], 430),
  o('o5', 'saray', 'طبق إسكندر كباب', 'Iskender Kebab Plate', 95000, 66500, 70, 'r-turkish', [], 512),
  o('o6', 'saray', 'مشكل كباب أضنة للعائلة', 'Adana Kebab Family Platter', 220000, 143000, 9, 'r-turkish', [], 388),
  o('o7', 'smash', 'وجبة سماش برجر مزدوجة', 'Double Smash Burger Meal', 65000, 39000, 5, 'r-burger', ['popular'], 2960),
  o('o8', 'smash', 'برجر ×2 + بطاطا ترافل', '2 Burgers + Truffle Fries', 110000, 71500, 96, 'r-burger', [], 1004),
  o('o9', 'jamr', 'مشاوي مشكلة لأربعة أشخاص', 'Mixed Grill for Four', 320000, 192000, 20, 'r-grill', ['exclusive', 'popular'], 2210),
  o('o10', 'jamr', 'صحن شيش طاووق', 'Shish Tawook Plate', 70000, 49000, 160, 'r-grill', [], 740),
  o('o11', 'marina', 'طبق مأكولات بحرية ملكي', 'Royal Seafood Platter', 380000, 247000, 44, 'r-seafood', ['exclusive'], 356),
  o('o12', 'noir', 'قائمة التذوق — 7 أطباق', 'Tasting Menu — 7 Courses', 650000, 390000, 72, 'r-fine', ['exclusive'], 208, ['r-fine', 'hero-dining']),
  o('o13', 'noir', 'ستيك واغيو برقائق الذهب', 'Gold-Leaf Wagyu Steak', 480000, 336000, 15, 'hero-dining', [], 164, ['hero-dining', 'r-fine']),
  o('o14', 'sufra', 'سفرة عائلية لستة أشخاص', 'Family Feast for Six', 450000, 270000, 110, 'r-arabic', ['popular'], 1450, ['r-arabic', 'r-grill', 'r-turkish']),

  o('o15', 'origin', 'قهوة مقطرة V60 + حلى اليوم', 'V60 Pour-over + Dessert of the Day', 45000, 29250, 26, 'c-specialty', ['popular'], 1690, ['c-specialty', 'c-v60']),
  o('o16', 'origin', 'باقة تذوق 3 محاصيل', 'Three-Origin Tasting Flight', 70000, 49000, 120, 'c-v60', [], 320, ['c-v60', 'c-specialty']),
  o('o17', 'qasr', 'كنافة نابلسية بالفستق', 'Pistachio Nabulsi Kunafa', 40000, 26000, 8, 'c-kunafa', ['popular'], 2480, ['c-kunafa', 'c-dessert']),
  o('o18', 'qasr', 'صينية بقلاوة فاخرة 1 كغ', 'Premium Baklava Tray 1kg', 150000, 105000, 300, 'c-dessert', [], 690),
  o('o19', 'fournil', 'علبة كرواسون زبدة ×6', 'Butter Croissant Box ×6', 60000, 36000, 12, 'c-bakery', ['exclusive'], 870, ['c-bakery', 'c-croissant']),
  o('o20', 'gelato', 'كوب جيلاتو 3 نكهات', 'Three-Flavor Gelato Cup', 35000, 24500, 60, 'c-icecream', [], 760),
  o('o21', 'study', 'باقة دراسة 4 ساعات + مشروبين', '4-Hour Study Pass + 2 Drinks', 50000, 30000, 200, 'c-lounge', ['popular'], 1210),
  o('o22', 'velvet', 'لاتيه مختص + كرواسون', 'Specialty Latte + Croissant', 38000, 24700, 18, 'hero-coffee', ['exclusive'], 980, ['hero-coffee', 'c-croissant']),
  o('o23', 'corner', 'جلسة عائلية: 4 مشروبات + حلى', 'Family Set: 4 Drinks + Dessert', 120000, 78000, 90, 'c-croissant', [], 410, ['c-croissant', 'c-dessert']),

  o('p1', 'dor', 'عطر عود رويال 100 مل', 'Oud Royale Eau de Parfum 100ml', 850000, 595000, 64, 'p-perfume-dark', ['exclusive', 'popular'], 640, ['p-perfume-dark', 'hero-perfume']),
  o('p2', 'dor', 'عطر إيريس بلان 50 مل', 'Iris Blanc Eau de Parfum 50ml', 420000, 273000, 130, 'p-perfume', [], 288),
  o('p3', 'stride', 'حذاء كورت كلاسيك جلد', 'Court Classic Leather Sneaker', 380000, 228000, 40, 'p-sneakers', ['popular'], 1120),
  o('p4', 'chronos', 'ساعة هيريتج كلاسيك', 'Heritage Classic Watch', 1200000, 840000, 22, 'p-watch', ['exclusive'], 96),
  o('p5', 'chronos', 'حقيبة كويلتد ميني', 'Quilted Mini Bag', 650000, 422500, 90, 'p-bag2', [], 210),
  o('p6', 'sonique', 'سماعات Air لاسلكية', 'Air Wireless Headphones', 520000, 312000, 34, 'p-headphones', ['popular'], 1490),
  o('p7', 'atelier', 'بليزر صوف إيطالي', 'Italian Wool Blazer', 900000, 585000, 150, 'p-blazer', [], 174),
  o('p8', 'atelier', 'حقيبة توت جلد كونياك', 'Cognac Leather Tote', 780000, 546000, 11, 'p-bag', [], 233),
  o('p9', 'beauty', 'سيروم فيتامين C المركّز', 'Concentrated Vitamin C Serum', 180000, 108000, 76, 'p-skincare', ['popular'], 1830),
  o('p10', 'casa', 'طقم مزهريات سيراميك + شمعة', 'Ceramic Vase Set + Candle', 260000, 169000, 190, 'p-home', [], 352),
  o('p11', 'bean', 'قهوة مختصة مطحونة 500غ', 'Ground Specialty Coffee 500g', 90000, 67500, 240, 'c-v60', [], 905),

  o('t1', 'strike', 'ساعتا بولينغ لأربعة + مشروبات', '2h Bowling for Four + Drinks', 120000, 78000, 60, 't-bowling', ['popular'], 1240),
  o('t2', 'cue', '3 ساعات بلياردو مع ضيافة', '3h Billiards with Hospitality', 60000, 39000, 96, 't-billiards', [], 520),
  o('t3', 'pixel', 'بطاقة لعب PS5 لخمس ساعات', '5-Hour PS5 Play Pass', 50000, 30000, 18, 't-gaming', ['popular'], 1980),
  o('t4', 'vrverse', 'تجربة VR لشخصين — 4 عوالم', 'VR for Two — 4 Worlds', 90000, 58500, 130, 't-vr', [], 610),
  o('t5', 'enigma', 'غرفة هروب لفريق من 5', 'Escape Room for a Team of 5', 200000, 130000, 30, 't-escape', ['exclusive'], 430),
  o('t6', 'luna', 'يوم عائلي مفتوح الألعاب لأربعة', 'Unlimited Family Day for Four', 160000, 96000, 70, 't-amusement', ['popular'], 2380),
  o('t7', 'bloudan', 'ليلة لشخصين مع فطور وعشاء', 'Night for Two with Breakfast & Dinner', 1200000, 780000, 150, 't-resort', ['exclusive', 'popular'], 640, ['t-resort', 't-chalet']),
  o('t8', 'orchard', 'شاليه بمسبح خاص — يوم كامل', 'Private-Pool Chalet — Full Day', 600000, 390000, 110, 't-chalet', [], 280, ['t-chalet', 't-resort']),
  o('t9', 'maaloula', 'رحلة يوم إلى معلولا وصيدنايا مع مرشد', 'Day Trip to Maaloula & Saidnaya with a Guide', 150000, 105000, 200, 't-heritage', [], 760),
  o('t10', 'equestria', 'حصة ركوب خيل مع مدرب', 'Riding Session with a Coach', 100000, 65000, 46, 't-horse', [], 340),
  o('t11', 'aqua', 'دخول المسبح ليوم كامل لشخصين', 'Full-Day Pool Access for Two', 70000, 45500, 22, 't-resort', [], 1120),
]

export const vendorById = {}
export const offerById = {}
export let START = Date.now()
// (re)build indexes & derived fields — called at load and after hydrating from the API
export function prepare() {
  for (const k in vendorById) delete vendorById[k]
  for (const k in offerById) delete offerById[k]
  const govSlug = {}; GEO.forEach(g => { if (g[2] === 0) govSlug[g[0]] = g[7] })
  const govOfId = id => { let g = GEO.find(r => r[0] === id); while (g && g[1]) g = GEO.find(r => r[0] === g[1]); return g ? g[7] : null }
  VENDORS.forEach(x => {
    vendorById[x.id] = x; x.dist0 = x.dist0 ?? x.dist
    if (x.lat == null) { // bundled data: resolve coordinates from the geography tree
      const gs = x.city === 'all' ? 'damascus' : x.city
      const l = GEO.find(g => g[2] === 3 && g[3] === x.area[0] && govOfId(g[0]) === gs)
      if (l) { x.lat = l[5]; x.lng = l[6]; x.loc = l[0] }
    }
  })
  START = Date.now()
  for (let i = OFFERS.length - 1; i >= 0; i--) {
    const o = OFFERS[i]
    if (!vendorById[o.v]) { OFFERS.splice(i, 1); continue }
    if (o.endsAt && o.endsAt <= START) OFFERS.splice(i, 1)
  }
  OFFERS.forEach(x => {
    offerById[x.id] = x
    const vd = vendorById[x.v]
    x.type = vd.type
    x.cat = vd.cat
    x.pct = Math.round((1 - x.price / x.old) * 100)
    x.expires = x.endsAt || START + x.endsIn * 3600e3 - 17 * 60e3
    x.endsIn = Math.max(0, Math.round((x.expires - START) / 3600e3))
    x.gallery = x.gallery && x.gallery.length ? x.gallery : (vd.gallery.length ? [x.img, ...vd.gallery.filter(g => g !== x.img)] : [x.img])
  })
}
prepare()
// replace array contents in place so every importer sees live data
export const replaceAll = (arr, items) => { arr.length = 0; arr.push(...items) }
export const offersOf = vid => OFFERS.filter(x => x.v === vid)
export const bestOffer = vid => offersOf(vid).sort((a, b) => b.pct - a.pct)[0]

const DESC = {
  restaurant: {
    ar: (t, n) => `استمتع بـ«${t}» في ${n}. أطباق تُحضَّر طازجة يومياً من مكونات مختارة بعناية، تُقدَّم في أجواء راقية تليق بلحظاتك المميزة. السعر يشمل الخدمة والضريبة.`,
    en: (t, n) => `Enjoy “${t}” at ${n}. Dishes prepared fresh every day from carefully selected ingredients, served in a refined setting worthy of your special moments. Price includes service and tax.`,
  },
  cafe: {
    ar: (t, n) => `«${t}» من ${n}. حبوب ومكونات مختارة، تحضير على يد فريق محترف، وأجواء دافئة تجعل كل زيارة لحظة هادئة تستحق التكرار.`,
    en: (t, n) => `“${t}” from ${n}. Curated beans and ingredients, crafted by a skilled team, in a warm atmosphere that makes every visit a calm moment worth repeating.`,
  },
  tourism: {
    ar: (t, n) => `«${t}» لدى ${n}. تجربة مختارة بعناية ضمن عالم السياحة والترفيه في MONARCH: أجواء راقية، خدمة محترفة، وذكريات تستحق المشاركة مع من تحب.`,
    en: (t, n) => `“${t}” at ${n}. A carefully selected experience from MONARCH Tourism & Entertainment: refined ambience, professional service and memories worth sharing.`,
  },
  store: {
    ar: (t, n) => `«${t}» من ${n}. منتج أصلي 100% بجودة استثنائية وتغليف فاخر، متوفر للاستلام من المتجر أو بالتوصيل السريع. الكمية محدودة ضمن عروض MONARCH.`,
    en: (t, n) => `“${t}” by ${n}. 100% authentic, exceptional quality with premium packaging, available for in-store pickup or fast delivery. Limited quantity within MONARCH offers.`,
  },
}
export const descOf = (offer, lang) => {
  const vd = vendorById[offer.v]
  if (offer.desc && offer.desc[lang]) return offer.desc[lang]
  return DESC[vd.type][lang](offer.title[lang], vd.name[lang])
}
export const termsOf = (offer, lang) => (offer.terms && offer.terms[lang] && offer.terms[lang].length ? offer.terms[lang] : TERMS[vendorById[offer.v].type][lang])
export const TERMS = {
  tourism: {
    ar: ['يُرجى الحجز المسبق قبل 24 ساعة', 'صالح طوال أيام الأسبوع ضمن ساعات العمل', 'لا يمكن دمجه مع عروض أخرى', 'أبرز رمز العرض عند الوصول'],
    en: ['Please book 24 hours in advance', 'Valid all week during opening hours', 'Cannot be combined with other offers', 'Show your offer code on arrival'],
  },
  restaurant: {
    ar: ['يُقدَّم العرض داخل المطعم فقط', 'صالح يومياً من 12 ظهراً حتى 11 مساءً', 'لا يمكن دمجه مع عروض أخرى', 'يُرجى إبراز رمز العرض قبل الطلب'],
    en: ['Valid for dine-in only', 'Valid daily from 12 PM to 11 PM', 'Cannot be combined with other offers', 'Show your offer code before ordering'],
  },
  cafe: {
    ar: ['صالح يومياً حتى الساعة 10 مساءً', 'يُستخدم مرة واحدة لكل مستخدم', 'لا يشمل خدمة التوصيل', 'أبرز الرمز عند الطلب'],
    en: ['Valid daily until 10 PM', 'One use per member', 'Delivery not included', 'Show the code when ordering'],
  },
  store: {
    ar: ['الاستلام من المتجر أو التوصيل خلال 48 ساعة', 'ضمان أصالة المنتج 100%', 'إمكانية الاستبدال خلال 7 أيام', 'الكمية محدودة'],
    en: ['In-store pickup or delivery within 48 hours', '100% authenticity guaranteed', 'Exchange within 7 days', 'Limited quantity'],
  },
}

export const POPULAR_SEARCHES = {
  ar: ['مشاوي', 'كنافة', 'عطور', 'بولينغ', 'قهوة مختصة', 'منتجع', 'برجر', 'ساعات'],
  en: ['Grill', 'Kunafa', 'Perfume', 'Bowling', 'Specialty coffee', 'Resort', 'Burger', 'Watches'],
}

// Tourism place extras (static fallback — live values come from the API)
export const PLACE_EXTRA = {
  strike: { services: [['12 مسار بولينغ احترافي', '12 pro bowling lanes'], ['ركن مشروبات ووجبات خفيفة', 'Drinks & snacks bar'], ['حفلات أعياد ميلاد', 'Birthday parties']], phone: '+963 11 561 2026' },
  bloudan: { services: [['مسبح لا متناهٍ', 'Infinity pool'], ['سبا وساونا', 'Spa & sauna'], ['مطعم بإطلالة جبلية', 'Mountain-view restaurant'], ['نشاطات للأطفال', 'Kids activities']], phone: '+963 11 711 2026' },
}

// Tourism imagery per group / sub-category
export const TOUR_IMG = {
  games: 't-bowling', trips: 't-resort', activities: 't-horse',
  bowling: 't-bowling', billiards: 't-billiards', playstation: 't-gaming', arcade: 't-gaming', vr: 't-vr', escape: 't-escape', familyfun: 't-amusement', amusement: 't-amusement',
  resorts: 't-resort', hotels: 't-resort', chalets: 't-chalet', summer: 't-chalet', tours: 't-heritage', nature: 't-chalet', heritage: 't-heritage', familytrips: 't-amusement', nearby: 't-heritage',
  horse: 't-horse', sports: 't-horse', pools: 't-resort', clubs: 't-gaming', outdoor: 't-horse', experiences: 't-vr',
  events: 't-amusement', camps: 't-chalet', fitness: 't-horse',
}
// Main-section order & visibility (managed from the Super Admin dashboard; falls back to the approved order)
export function sectionOrder() {
  const def = ['restaurants', 'cafes', 'products', 'tourism']
  if (!SECTIONS.length) return def
  return SECTIONS.filter(x => x.visible && def.includes(x.key)).map(x => x.key)
}
