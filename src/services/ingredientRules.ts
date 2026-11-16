export interface ActiveConflictNotice {
  id: string;
  severity: 'caution' | 'info';
  titleEn: string;
  titleAr: string;
  detailEn: string;
  detailAr: string;
}

const MEDICAL_RED_FLAG_KEYWORDS = [
  'bleeding',
  'severe pain',
  'infection',
  'infected',
  'open wound',
  'wound',
  'cystic',
  'eczema flare',
  'allergic swelling',
  'swelling',
  'swollen',
  'pus',
  'oozing',
  'blister',
  'burn',
  'hives',
  'urticaria',
  'fever',
  'psoriasis',
  'rosacea flare',
  'نزيف',
  'ألم شديد',
  'التهاب حاد',
  'عدوى',
  'جرح مفتوح',
  'ورم',
  'تورم',
  'صديد',
  'حرق',
  'تقرح',
  'حساسية شديدة',
  'أرتيكاريا',
  'إكزيما شديدة',
];

export function hasMedicalRedFlags(input: string): boolean {
  const normalized = (input || '').trim().toLowerCase();
  if (!normalized) return false;
  return MEDICAL_RED_FLAG_KEYWORDS.some((kw) => normalized.includes(kw));
}

export function getMedicalRedFlagNotice(language: 'en' | 'ar'): {
  title: string;
  message: string;
} {
  if (language === 'ar') {
    return {
      title: 'يُنصح بمراجعة طبيب الجلدية أولاً',
      message:
        'تصفين أعراضاً (مثل التهاب حاد، تورم، نزيف، أو جروح/تقرحات) تستدعي تقييماً طبياً مباشراً من طبيب الأمراض الجلدية المختص وليس استخدام مستحضرات تجميلية. توقفي عن استخدام الأحماض أو العطور على المنطقة المصابة وراجعي الطبيب.',
    };
  }
  return {
    title: 'Please Consult a Dermatologist First',
    message:
      'You mentioned symptoms (such as severe irritation, swelling, bleeding, open wounds, or infection) that require direct evaluation by a licensed dermatologist rather than cosmetic routine suggestions. Pause strong actives or fragranced products on the area and seek clinical care.',
  };
}

export function analyzeActiveConflicts(params: {
  items: Array<{ name: string; ingredients?: string[] }>;
  skinType?: string;
  avoidIngredients?: string[];
}): ActiveConflictNotice[] {
  const notices: ActiveConflictNotice[] = [];
  const corpusList = params.items.map((item) =>
    `${item.name} ${(item.ingredients || []).join(' ')}`.toLowerCase()
  );
  const fullText = corpusList.join(' | ');

  const hasRetinoid = /(retinol|retinoid|retinal|adapalene|tretinoin|bakuchiol|ريتينول)/.test(
    fullText
  );
  const hasExfoliatingAcid =
    /(salicylic|bha|glycolic|lactic|mandelic|aha|pha|peeling|ساليسيليك|جليكوليك|أحماض)/.test(
      fullText
    );
  const hasPureVitaminC = /(ascorbic|vitamin c|vit c|فيتامين سي)/.test(fullText);
  const hasBenzoylPeroxide = /(benzoyl peroxide|بنزويل)/.test(fullText);
  const hasFragranceOrAlcohol =
    /(fragrance|parfum|perfume|linalool|limonene|geraniol|alcohol denat|essential oil|عطر)/.test(
      fullText
    );

  if (hasRetinoid && hasExfoliatingAcid) {
    notices.push({
      id: 'retinoid-acid-stack',
      severity: 'caution',
      titleEn: 'Avoid layering Retinoids + AHA/BHA on the same night',
      titleAr: 'تجنبي وضع الريتينول مع أحماض التقشير في نفس المساء',
      detailEn:
        'Combining retinoids with Salicylic/Glycolic acids in a single routine increases barrier dryness and stinging. Alternate them on separate evenings and buffer with ceramides + morning SPF.',
      detailAr:
        'الجمع بين الريتينول وأحماض مثل الساليسيليك أو الجليكوليك في ليلة واحدة قد يرهق حاجز البشرة. استخدمي كل منهما في ليالٍ متبادلة مع ترطيب بالسيراميد وواقي شمس صباحاً.',
    });
  }

  if (hasPureVitaminC && (hasExfoliatingAcid || hasBenzoylPeroxide)) {
    notices.push({
      id: 'vitc-acid-timing',
      severity: 'info',
      titleEn: 'Separate Vitamin C (AM) from Exfoliating Acids / BPO (PM)',
      titleAr: 'افصلي فيتامين سي (صباحاً) عن أحماض التقشير (مساءً)',
      detailEn:
        'Using Vitamin C under sunscreen in the morning while keeping exfoliants or benzoyl peroxide in the evening maintains formula stability and reduces surface tingling.',
      detailAr:
        'استخدام فيتامين سي صباحاً تحت واقي الشمس وترك المقشرات لروتين المساء يحافظ على ثبات التركيبة ويقلل من احتمالية التحسس.',
    });
  }

  const normalizedAvoid = (params.avoidIngredients || []).map((a) => a.toLowerCase());
  const isSensitive =
    (params.skinType || '').toLowerCase() === 'sensitive' ||
    normalizedAvoid.some((a) => a.includes('fragrance') || a.includes('parfum') || a.includes('alcohol'));

  if (hasFragranceOrAlcohol && isSensitive) {
    notices.push({
      id: 'sensitive-fragrance-check',
      severity: 'caution',
      titleEn: 'Fragrance or drying alcohol check for sensitive profile',
      titleAr: 'تنبيه للعطور أو الكحول للبشرة الحساسة',
      detailEn:
        'At least one item in this routine contains fragrance notes or volatile alcohol, which matches your sensitivity preference. Patch-test on the jawline first.',
      detailAr:
        'يحتوي أحد المستحضرات في هذه المجموعة على مكونات عطرية أو كحول متطاير مقارنةً بتفضيلات الحساسية لديكِ. يُفضّل اختبار الرقعة أولاً.',
    });
  }

  return notices;
}
