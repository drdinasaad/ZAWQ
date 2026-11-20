import { Product } from '../types';
import { getEquivalentProductIds } from '../services/productIdentity';

export interface ExpertTipData {
  routineSlot: 'AM' | 'PM' | 'AM & PM';
  routineSlotAr: string;
  frequency: string;
  frequencyAr: string;
  howToApply: string;
  howToApplyAr: string;
  dermatologistWarning: string;
  dermatologistWarningAr: string;
  synergyWith: string;
  synergyWithAr: string;
  doNotMixWith: string;
  doNotMixWithAr: string;
  keyActive: string;
  keyActiveAr: string;
  doctorVerdict: string;
  doctorVerdictAr: string;
}

// Curated dermatologist tips by product ID or key ingredients
export const PRODUCT_EXPERT_TIPS: Record<string, ExpertTipData> = {
  'lrp-effaclar': {
    routineSlot: 'PM',
    routineSlotAr: 'روتين المساء 🌙',
    frequency: '2-3 nights per week (increase gradually)',
    frequencyAr: '٢ إلى ٣ ليالٍ أسبوعياً (تدرجي حسب تحمل بشرتكِ)',
    howToApply: 'Apply 3-4 drops directly to cleansed, completely dry skin. Avoid the eye contour area. Follow with a barrier-repair moisturizer.',
    howToApplyAr: 'ضعي ٣-٤ قطرات على بشرة جافة تماماً بعد الغسول. تجنبي محيط العين، ثم اتبعيه بمرطب مهدئ.',
    dermatologistWarning: 'Contains AHA/BHA. Daily broad-spectrum SPF 50+ is mandatory the following morning.',
    dermatologistWarningAr: 'يحتوي على أحماض تقشير ثلاثية. استخدام واقي شمس SPF 50+ صباحاً إلزامي لتفادي التصبغات.',
    synergyWith: 'Hyaluronic acid, Ceramides, Centella Asiatica',
    synergyWithAr: 'حمض الهيالورونيك، السيراميد، سنتيلا آسياتيكا',
    doNotMixWith: 'Pure Vitamin C, Strong Retinoids, Physical Scrubs',
    doNotMixWithAr: 'فيتامين سي المركز، الريتينول، المقشرات الفيزيائية',
    keyActive: 'Tri-Acid Peeling Complex (Salicylic + Glycolic + LHA) & Niacinamide',
    keyActiveAr: 'مركب الأحماض الثلاثي (حمض الساليسيليك + الجليكوليك + LHA) والنياسيناميد',
    doctorVerdict: 'Excellent clinical solution for persistent acne, clogged comedones, and enlarged pores in Egyptian humid weather.',
    doctorVerdictAr: 'علاج إكلينيكي ممتاز للحبوب العنيدة والمسام الواسعة وإفراز الدهون في الطقس الحار.',
  },
  'ordinary-niacinamide': {
    routineSlot: 'AM & PM',
    routineSlotAr: 'صباحاً ومساءً ☀️🌙',
    frequency: 'Daily (Morning & Evening)',
    frequencyAr: 'يومياً مرتين صباحاً ومساءً',
    howToApply: 'Apply 2-3 drops to face before heavier creams or oils. Gently pat into skin until absorbed.',
    howToApplyAr: 'ضعي قطرتين إلى ثلاث قبل الكريمات الثقيلة. ربتي بلطف حتى تمتصه البشرة بالكامل.',
    dermatologistWarning: 'High 10% concentration can cause temporary flushing if skin barrier is broken. Start with every other day if sensitive.',
    dermatologistWarningAr: 'تركيز ١٠٪ قوي وقد يسبب وخزاً خفيفاً إذا كان حاجز البشرة متضرراً. ابدئي يوم بعد يوم للبشرة الحساسة.',
    synergyWith: 'Zinc PCA, Hyaluronic Acid, Salicylic Acid, Sunscreen',
    synergyWithAr: 'الزنك، حمض الهيالورونيك، الساليسيليك، واقي الشمس',
    doNotMixWith: 'Direct L-Ascorbic Acid (Pure Vitamin C) in the same step',
    doNotMixWithAr: 'حمض الأسكوربيك النقي (فيتامين سي) في نفس الخطوة مباشرة',
    keyActive: 'Niacinamide 10% + Zinc PCA 1%',
    keyActiveAr: 'نياسيناميد ١٠٪ + زنك بّي سي إيه ١٪',
    doctorVerdict: 'The most reliable budget regulator for sebum, post-acne blemishes, and redness.',
    doctorVerdictAr: 'الحل الاقتصادي الأكثر موثوقية لتنظيم الدهون والتخلص من آثار الحبوب الحمراء.',
  },
  'ordinary-hyaluronic': {
    routineSlot: 'AM & PM',
    routineSlotAr: 'صباحاً ومساءً ☀️🌙',
    frequency: 'Twice daily on damp skin',
    frequencyAr: 'مرتين يومياً على بشرة مبللة بالماء',
    howToApply: 'CRITICAL TIP: Always apply to DAMP skin (after thermal water mist or toner) and seal immediately with moisturizer.',
    howToApplyAr: 'نصيحة ذهبية: ضعيه دائماً على بشرة ندية مبللة بماء الورد أو التونر، واحبسيه فوراً بكريم مرطب.',
    dermatologistWarning: 'Applying Hyaluronic Acid to bone-dry skin in arid climates can draw moisture out of deeper skin layers.',
    dermatologistWarningAr: 'وضعه على بشرة جافة في الأجواء الحارة أو الجافة قد يسحب الرطوبة من داخل البشرة مسبباً جفافاً عكسياً.',
    synergyWith: 'Every skincare active! Especially Retinol, Vitamin C, Peptides',
    synergyWithAr: 'متوافق مع جميع المواد الفعالة! خاصة الريتينول وفيتامين سي',
    doNotMixWith: 'None (Safe with all actives)',
    doNotMixWithAr: 'آمن تماماً مع كافة المكونات',
    keyActive: 'Multi-molecular Hyaluronic Acid (2%) + Provitamin B5',
    keyActiveAr: 'حمض الهيالورونيك متعدد الأوزان الجزيئية (٢٪) + فيتامين B5',
    doctorVerdict: 'A universal hydration cornerstone. Perfect cushion for reducing irritation from stronger actives.',
    doctorVerdictAr: 'حجر أساس الترطيب لكل أنواع البشرة؛ ممتاز لتهدئة تهيجات المقشرات.',
  },
  'boj-glow-serum': {
    routineSlot: 'AM & PM',
    routineSlotAr: 'صباحاً أو مساءً ☀️🌙',
    frequency: 'Daily in morning or night routine',
    frequencyAr: 'يومياً في روتينك الصباحي أو المسائي',
    howToApply: 'Dispense 2-3 drops after toner, gently massage across cheeks and T-zone for that coveted Korean glass skin honey dew.',
    howToApplyAr: 'ضعي ٢-٣ قطرات بعد التونر، ودلكي بلطف على الوجنتين والجبين للحصول على نضارة العسل الكورية.',
    dermatologistWarning: 'Patch test first if you have known bee venom or honey allergies.',
    dermatologistWarningAr: 'ينصح باختبار الحساسية لمن لديهم تحسس من منتجات النحل أو العكبر.',
    synergyWith: 'Goji berry, Centella, Squalane, Niacinamide',
    synergyWithAr: 'سنتيلا، السكوالين، النياسيناميد، الببتيدات',
    doNotMixWith: 'Strong chemical peels (over-exfoliation risk)',
    doNotMixWithAr: 'جلسات التقشير الكيميائي القوية في نفس اليوم',
    keyActive: 'Propolis Extract (60%) + Niacinamide (2%)',
    keyActiveAr: 'مستخلص العكبر الطبيعي (٦٠٪) + نياسيناميد (٢٪)',
    doctorVerdict: 'Anti-bacterial, soothing, and intensely glowing. Ideal for hormonal breakouts and dull dehydrated complexions.',
    doctorVerdictAr: 'مضاد للبكتيريا ومغذي يمنح توهجاً صحياً بدون أي ملمس دهني مزعج.',
  },
  'skinceuticals-ce-ferulic': {
    routineSlot: 'AM',
    routineSlotAr: 'روتين الصباح فقط ☀️',
    frequency: 'Every morning on dry clean skin',
    frequencyAr: 'كل صباح على بشرة نظيفة وجافة',
    howToApply: 'Apply 4-5 drops to palms and press onto face, neck, and chest. Allow 2 minutes to absorb before moisturizer and SPF.',
    howToApplyAr: 'ضعي ٤-٥ قطرات واضغطي بها على الوجه والرقبة. انتظري دقيقتين قبل وضع واقي الشمس.',
    dermatologistWarning: 'High potency 15% Pure L-Ascorbic Acid has a distinct smoky scent and turns darker amber with oxidation. Keep in cool dark place.',
    dermatologistWarningAr: 'تركيز نقي ١٥٪، احفظيه في مكان مظلم وبارد. لا تستخدميه إذا تحول للون البني الداكن.',
    synergyWith: 'Broad-spectrum Sunscreen SPF 50+, Vitamin E, Hyaluronic Acid',
    synergyWithAr: 'واقي الشمس الفيزيائي/الكيميائي، فيتامين E، حمض الهيالورونيك',
    doNotMixWith: 'Benzoyl Peroxide, Retinol, Copper Peptides',
    doNotMixWithAr: 'بنزويل بيروكسايد، الريتينول، ببتيدات النحاس',
    keyActive: '15% L-Ascorbic Acid + 1% Alpha-Tocopherol + 0.5% Ferulic Acid',
    keyActiveAr: '١٥٪ فيتامين سي نقي + ١٪ فيتامين E + ٠.٥٪ حمض الفيروليك',
    doctorVerdict: 'The medical gold standard for photodamage prevention, hyperpigmentation fading, and collagen synthesis.',
    doctorVerdictAr: 'المعيار الطبي الذهبي عالمياً لحماية البشرة من التصبغات والشمس وتجديد الكولاجين.',
  },
  'cosrx-snail-96': {
    routineSlot: 'AM & PM',
    routineSlotAr: 'صباحاً ومساءً ☀️🌙',
    frequency: 'Daily as essence step',
    frequencyAr: 'يومياً كخطوة أساسية في التهدئة',
    howToApply: 'Apply onto damp skin right after cleansing. Pat repeatedly until the stringy mucin texture sinks in fully.',
    howToApplyAr: 'وزعي كمية مناسبة على بشرة رطبة بعد الغسول مباشرة وربتي جيداً حتى تتشربه المسام.',
    dermatologistWarning: 'Cross-allergy warning: If allergic to dust mites or shellfish, test a tiny amount behind your ear first.',
    dermatologistWarningAr: 'تنبيه لمن لديهم حساسية من عث الغبار أو القشريات: قومي باختبار رقعة صغيرة أولاً.',
    synergyWith: 'AHA/BHA (reduces dryness), Retinoids, Barrier creams',
    synergyWithAr: 'المقشرات، الريتينول، كريمات السيراميد المرممة',
    doNotMixWith: 'None! Great buffer with all irritating medications.',
    doNotMixWithAr: 'لا يوجد، عازل طبيعي ممتاز يحمي البشرة من التهيج.',
    keyActive: '96.3% Snail Secretion Filtrate + Sodium Hyaluronate',
    keyActiveAr: '٩٦.٣٪ مستخلص مفرزات الحلزون المفلترة + هيالورونات الصوديوم',
    doctorVerdict: 'A must-have healing elixir for barrier damage, acne scarring, and tight dehydrated skin.',
    doctorVerdictAr: 'إكسير سحري لترميم حاجز البشرة المتضرر وتهدئة آثار الحبوب وشد البشرة.',
  },
};

// Smart fallback engine for any product based on ingredients & categories
export function getProductExpertTip(product: Product): ExpertTipData {
  for (const eqId of getEquivalentProductIds(product.id)) {
    if (PRODUCT_EXPERT_TIPS[eqId]) {
      return PRODUCT_EXPERT_TIPS[eqId];
    }
  }

  const ing = (product.ingredients || []).join(' ').toLowerCase();
  const desc = (product.description || '').toLowerCase();
  const name = (product.name || '').toLowerCase();

  // Salicylic Acid / BHA / Acne
  if (ing.includes('salicylic') || ing.includes('bha') || desc.includes('acne') || desc.includes('blemish')) {
    return {
      routineSlot: 'PM',
      routineSlotAr: 'روتين المساء 🌙',
      frequency: '2-3 nights weekly',
      frequencyAr: '٢ إلى ٣ ليالٍ أسبوعياً',
      howToApply: 'Apply to target zones or full face after cleansing. Wait 5 minutes before moisturizing.',
      howToApplyAr: 'ضعيه على مناطق الحبوب أو كامل الوجه بعد الغسول. انتظري ٥ دقائق قبل المرطب.',
      dermatologistWarning: 'Always follow with daily broad-spectrum SPF. Avoid harsh scrubs.',
      dermatologistWarningAr: 'استخدمي واقي الشمس نهاراً وتجنبي الفرك العنيف للبشرة.',
      synergyWith: 'Niacinamide, Hyaluronic Acid, Cica/Centella',
      synergyWithAr: 'نياسيناميد، هيالورونيك، سنتيلا مهدئة',
      doNotMixWith: 'Retinol, Glycolic acid on same night',
      doNotMixWithAr: 'الريتينول أو أحماض الفواكه في نفس الليلة',
      keyActive: 'Salicylic Acid (BHA) & Botanical Purifiers',
      keyActiveAr: 'حمض الساليسيليك (BHA) ومطهرات طبيعية',
      doctorVerdict: 'Penetrates oil inside the pore lining to dissolve blackheads and prevent cystic bumps.',
      doctorVerdictAr: 'يتغلغل داخل المسام لتذويب الدهون المتراكمة ومنع تكون الرؤوس السوداء.',
    };
  }

  // Vitamin C / Antioxidants / Brightening
  if (ing.includes('ascorbic') || ing.includes('vitamin c') || desc.includes('brighten') || desc.includes('glow')) {
    return {
      routineSlot: 'AM',
      routineSlotAr: 'روتين الصباح ☀️',
      frequency: 'Daily morning routine',
      frequencyAr: 'صباح كل يوم قبل واقي الشمس',
      howToApply: 'Smooth over clean, dry face and neck before applying moisturizer and sunscreen.',
      howToApplyAr: 'وزعيه على بشرة نظيفة وجافة قبل وضع المرطب وكريم الحماية.',
      dermatologistWarning: 'Do not leave bottle unsealed; store in a dark, dry cabinet away from direct heat.',
      dermatologistWarningAr: 'احفظي العبوة محكمة الإغلاق بعيداً عن الضوء والحرارة لتفادي أكسدة المادة الفعالة.',
      synergyWith: 'Vitamin E, Sunscreen SPF 50+, Ferulic Acid',
      synergyWithAr: 'فيتامين E، واقي شمس، حمض الفيروليك',
      doNotMixWith: 'Benzoyl Peroxide or AHAs simultaneously',
      doNotMixWithAr: 'بنزويل بيروكسايد أو مقشرات قوية في نفس الخطوة',
      keyActive: 'Antioxidant Vitamin C Complex',
      keyActiveAr: 'مركب فيتامين سي المضاد للأكسدة',
      doctorVerdict: 'Shields skin against free radical smog, stimulates collagen, and evens out tone.',
      doctorVerdictAr: 'يحمي من أضرار التلوث والشمس ويحفز إنتاج الكولاجين ويوحد لون البشرة.',
    };
  }

  // Retinol / Anti-aging
  if (ing.includes('retinol') || ing.includes('retinal') || desc.includes('wrinkle') || desc.includes('retinoid')) {
    return {
      routineSlot: 'PM',
      routineSlotAr: 'روتين المساء فقط 🌙',
      frequency: 'Start 2x weekly with sandwich method',
      frequencyAr: 'ابدئي مرتين أسبوعياً بطريقة الساندوتش',
      howToApply: 'Use a pea-sized amount over moisturizer (sandwich method). Avoid eyelid and lip borders.',
      howToApplyAr: 'استخدمي كمية بحجم حبة البازلاء فوق طبقة خفيفة من المرطب لتفادي التقشر.',
      dermatologistWarning: 'Contraindicated during pregnancy. Strict sun protection is non-negotiable.',
      dermatologistWarningAr: 'ممنوع أثناء الحمل والرضاعة. واقي الشمس الصباحي إلزامي لا غنى عنه.',
      synergyWith: 'Ceramides, Peptides, Hyaluronic acid',
      synergyWithAr: 'السيراميد، الببتيدات، الهيالورونيك',
      doNotMixWith: 'Direct acids (AHA/BHA) or Vitamin C',
      doNotMixWithAr: 'الأحماض المقشرة أو فيتامين سي بنفس الليلة',
      keyActive: 'Encapsulated Retinoid',
      keyActiveAr: 'ريتينويد متطور بطيء الإطلاق',
      doctorVerdict: 'The premier evidence-based active for cellular turnover, firming, and smooth texture.',
      doctorVerdictAr: 'المكون الطبي الأول المثبت علمياً لتجديد خلايا البشرة ومحاربة التجاعيد.',
    };
  }

  // Hydration / Barrier Repair / Default
  return {
    routineSlot: 'AM & PM',
    routineSlotAr: 'صباحاً ومساءً ☀️🌙',
    frequency: 'Daily as needed',
    frequencyAr: 'يومياً حسب حاجة البشرة',
    howToApply: 'Gently press into skin after cleansing. Layer under heavier creams for maximum barrier reinforcement.',
    howToApplyAr: 'اضغطي بلطف على البشرة بعد تنظيفها، واتبعيه بمرطب لحبس الفائدة.',
    dermatologistWarning: 'Do a 24-hour patch test before full facial application if you have reactive or eczema-prone skin.',
    dermatologistWarningAr: 'ينصح باختبار حساسية على جزء صغير من الرقبة إذا كانت بشرتك شديدة التحسس.',
    synergyWith: 'Gentle hydrating cleansers, Thermal spring water, SPF',
    synergyWithAr: 'الغسول اللطيف، المياه الحرارية، واقي الشمس',
    doNotMixWith: 'None (Universal skin compatibility)',
    doNotMixWithAr: 'لا موانع، متوافق مع كافة مستحضرات العناية',
    keyActive: `${product.brand} Specialized Barrier Complex`,
    keyActiveAr: `مركب ${product.brand} المتخصص لدعم البشرة`,
    doctorVerdict: 'Soothes dermal stress, prevents trans-epidermal water loss, and elevates skin health.',
    doctorVerdictAr: 'يحافظ على رطوبة الجلد ويحمي الحاجز الطبيعي للبشرة من الجفاف والعوامل الخارجية.',
  };
}
