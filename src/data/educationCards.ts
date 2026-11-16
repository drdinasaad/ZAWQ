export interface BeautyEducationCard {
  id: string;
  topic: 'ingredients' | 'sunscreen' | 'fragrance' | 'textures' | 'claims';
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
  keyFactsEn: string[];
  keyFactsAr: string[];
  recommendedKeywords: string[];
}

export const BEAUTY_EDUCATION_CARDS: BeautyEducationCard[] = [
  {
    id: 'edu-actives',
    topic: 'ingredients',
    titleEn: 'Active Ingredients Without Over-Exfoliation',
    titleAr: 'المكونات الفعالة بدون إجهاد حاجز البشرة',
    summaryEn:
      'Higher percentages are not always better. Niacinamide works well at 2–5% for barrier calm, while layering multiple strong acids or retinoids in one evening increases irritation risk.',
    summaryAr:
      'التركيز الأعلى لا يعني دائماً نتيجة أفضل. النياسيناميد بتركيز 2–5% يدعم الحاجز بلطف، بينما دمج عدة أحماض مع الريتينويد في نفس الليلة يزيد خطر التهيج.',
    keyFactsEn: [
      'Niacinamide: supports sebum balance and barrier ceramides; 10% may feel strong for very reactive skin.',
      'Salicylic Acid (BHA): oil-soluble, helps decongest pores; start 2–3 nights weekly.',
      'Retinoids: boost cell turnover gradually; always pair with daily broad-spectrum sunscreen.',
    ],
    keyFactsAr: [
      'النياسيناميد: ينظم الدهون ويدعم حاجز البشرة؛ تركيز 10% قد يسبب وخزاً للبشرة الحساسة جداً.',
      'الساليسيليك (BHA): يذوب في الدهون لتنظيف المسام؛ ابدئي مرتين إلى 3 مرات أسبوعياً.',
      'الريتينويدات: تجدد البشرة تدريجياً وتحتاج يومياً إلى واقي شمس واسع الطيف.',
    ],
    recommendedKeywords: ['niacinamide', 'salicylic', 'effaclar', 'snail'],
  },
  {
    id: 'edu-sunscreen',
    topic: 'sunscreen',
    titleEn: 'UV Filters & Daily Sunscreen Reality',
    titleAr: 'فلاتر الشمس وحقيقة واقي الشمس اليومي',
    summaryEn:
      'In Egypt’s high UV index, SPF measures UVB burn protection while PA/broad-spectrum indicates UVA protection against pigmentation and photoaging.',
    summaryAr:
      'في أجواء مصر المشمسة، يشير SPF إلى الحماية من حروق UVB بينما يوضح PA أو Broad Spectrum الحماية من أشعة UVA المسببة للتصبغات.',
    keyFactsEn: [
      'Apply roughly two finger-lengths for face and neck 15 minutes before sun exposure.',
      'Chemical filters feel lighter without white cast; mineral filters (Zinc/Titanium) often suit ultra-sensitive skin.',
      'No sunscreen gives 100% all-day shield—reapply every 2 hours in direct sunlight.',
    ],
    keyFactsAr: [
      'ضعي مقدار إصبعين للوجه والرقبة قبل الخروج بـ 15 دقيقة.',
      'الفلاتر الكيميائية أخف ولا تترك أثراً أبيض؛ الفلاتر الفيزيائية مناسبة أكثر للبشرة شديدة الحساسية.',
      'لا يوجد واقي شمس يحمي طوال اليوم بلا تجديد؛ أعيدي التطبيق كل ساعتين تحت الشمس المباشرة.',
    ],
    recommendedKeywords: ['spf', 'sun', 'anthelios', 'uv'],
  },
  {
    id: 'edu-fragrance',
    topic: 'fragrance',
    titleEn: 'Fragrance Concentrations & Longevity',
    titleAr: 'تركيزات العطور وسبب تفاوت الثبات',
    summaryEn:
      'Concentration (EDP vs EDT vs Extrait) describes aromatic oil ratio—not automatically how loud a scent projects. Warm base notes (amber, oud, vanilla) last longer than crisp citruses.',
    summaryAr:
      'نسبة التركيز تعبر عن نسبة الزيوت العطرية وليس بالضرورة قوة الفوحان. النوتات القاعدية الدافئة كالعنبر والفانيليا تثبت أطول من الحمضيات المنعشة.',
    keyFactsEn: [
      'Extrait / Parfum (20–30%): sits closer or richer on skin with long endurance.',
      'Eau de Parfum (15–20%): versatile balance between noticeable projection and wear time.',
      'Skin hydration matters: fragrances fade faster on very dry skin, so test with a 2ml decant across a full Cairo day.',
    ],
    keyFactsAr: [
      'الإكستريت/البرفان (20–30%): غني وثابت لساعات طويلة على الجلد.',
      'أو دو برفان (15–20%): توازن يومي عملي بين الفوحان والثبات.',
      'ترطيب البشرة يؤثر على الثبات: العطور تتبخر أسرع على الجلد الجاف؛ جربي عينة 2ml ليوم كامل قبل شراء الزجاجة.',
    ],
    recommendedKeywords: ['edp', 'oud', 'lattafa', 'dior', 'khamrah'],
  },
  {
    id: 'edu-textures',
    topic: 'textures',
    titleEn: 'Formulation Textures & Layering Order',
    titleAr: 'قوام المستحضرات وترتيب الطبقات الصحيح',
    summaryEn:
      'Layering goes from thinnest water-based textures to richest emollients and occlusives so hydrating serums absorb before barrier creams seal them in.',
    summaryAr:
      'الترتيب الذهبي يبدأ من القوام المائي الخفيف إلى السيروم ثم المرطب الكريمي أو البلسم ليحبس الترطيب داخل البشرة.',
    keyFactsEn: [
      'Gel & Essences: absorb rapidly, ideal for oily/combination skin or humid mornings.',
      'Emulsions & Lotions: balance humectants + light lipids for daily comfort.',
      'Balms (like Cica/Panthenol balms): act as protective night seals over irritated areas.',
    ],
    keyFactsAr: [
      'الجل والإسنس: امتصاص سريع مثالي للبشرة الدهنية والمختلطة أو صباحات الرطوبة.',
      'اللوشن والمستحلبات: توازن بين الترطيب والدهون الخفيفة للاستخدام اليومي.',
      'البلسم العلاجي (مثل البانثينول/السيكا): يعمل كطبقة حماية ليلية للمناطق المتحسسة.',
    ],
    recommendedKeywords: ['mucin', 'gel', 'cicaplast', 'hyaluronic'],
  },
  {
    id: 'edu-claims',
    topic: 'claims',
    titleEn: 'Marketing Claims vs Formulation Evidence',
    titleAr: 'التمييز بين الشعارات التسويقية والحقائق العلمية',
    summaryEn:
      'Terms like "non-comedogenic", "hypoallergenic", or "clean beauty" are not strictly standardized globally. Individual ingredient tolerance matters more than front-label buzzwords.',
    summaryAr:
      'مصطلحات مثل "لا يسد المسام" أو "نظيف" لا تخضع لمعيار عالمي موحد. قائمة المكونات ومدى تقبل بشرتكِ هي المقياس الحقيقي.',
    keyFactsEn: [
      '"Dermatologist-tested" means a dermatologist supervised a study—it does not guarantee zero reactions.',
      '"Alcohol-free" on labels usually refers to drying simple alcohols (Alcohol Denat.), not moisturizing fatty alcohols (Cetearyl Alcohol).',
      'Cosmetics cannot replace medical treatment for persistent cystic acne, severe dermatitis, or infections.',
    ],
    keyFactsAr: [
      '"مختبر من أطباء الجلد" يعني إشراف طبي على اختبار أولي ولا يضمن عدم التحسس للجميع.',
      '"خالٍ من الكحول" يعني غالباً خلوه من الكحول المجفف، وليس الكحولات الدهنية المرطبة مثل Cetearyl Alcohol.',
      'مستحضرات التجميل لا تغني عن استشارة طبيب الجلدية في حالات حب الشباب التكيسي أو الالتهابات الحادة.',
    ],
    recommendedKeywords: ['cerave', 'cicaplast', 'ordinary'],
  },
];
