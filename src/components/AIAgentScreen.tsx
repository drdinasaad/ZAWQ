import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Sparkles,
  Send,
  Mic,
  MoreVertical,
  Search,
  ShoppingBag,
  Box,
  Plus,
  Check,
  ShoppingCart,
  Video,
  Camera,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Sprout,
  ArrowRight,
  ShieldCheck,
  Play,
  HelpCircle,
  Heart,
  Info,
  ThumbsUp,
  Stethoscope,
  Pill,
  Droplets,
  Activity,
  Layers,
  Sparkle,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';
import { BathroomShelfScanner } from './BathroomShelfScanner';

interface AIAgentScreenProps {
  products: Product[];
  onBack: () => void;
  onOrderSampleBox: (boxProducts: Product[]) => void;
  onAddEcoPoints: (points: number) => void;
  userEcoPoints: number;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  onUpdateRank?: (productId: string, status: ProductStatus) => void;
  onOpenProductDetail?: (product: Product) => void;
  onNavigateToLibrary?: () => void;
}

type AgentSubView = 'concierge' | 'thinking' | 'shelf-scanner' | 'recycling';

export type SkinConcernType = 'acne' | 'pigmentation' | 'hairloss' | 'dryness';

interface ActiveIngredientInfo {
  nameEn: string;
  nameAr: string;
  category: string;
  benefitEn: string;
  benefitAr: string;
  mechanismEn: string;
  mechanismAr: string;
  idealForEn: string;
  idealForAr: string;
  cautionEn: string;
  cautionAr: string;
  compatibilityEn: string;
  compatibilityAr: string;
}

interface CuratedRoutineItem {
  id: string;
  productId?: string;
  name: string;
  brand: string;
  size: string;
  priceEgp: number;
  samplePriceEgp: number;
  image: string;
  activeIngredient: string;
  whyChosen: string;
  whyChosenAr: string;
}

interface ChatMessage {
  id: string;
  sender: 'expert' | 'user';
  text: string;
  chips?: string[];
  activeIngredientCard?: ActiveIngredientInfo;
  recommendations?: CuratedRoutineItem[];
  timestamp: string;
}

const INGREDIENTS_BY_CONCERN: Record<SkinConcernType, ActiveIngredientInfo> = {
  acne: {
    nameEn: 'Salicylic Acid 2% (BHA) + Zinc PCA',
    nameAr: 'حمض الساليسيليك 2% (BHA) + زنك بي سي إيه',
    category: 'Beta Hydroxy Acid & Sebum Regulator',
    benefitEn: 'Penetrates inside oily pores to dissolve excess sebum, unclog micro-comedones, and refine skin texture without stripping barrier moisture.',
    benefitAr: 'حمض دهني لطيف يتغلغل داخل المسام لإذابة الزهم المتراكم وتنظيف الرؤوس السوداء وتحسين ملمس البشرة بدون تجفيف الحاجز الواقي.',
    mechanismEn: 'Oil-soluble exfoliation that loosens dead skin build-up within pore walls and normalizes surface shine.',
    mechanismAr: 'تقشير سطحي لطيف ذائب في الدهون يزيل تراكم الخلايا الميتة وينظم لمعان البشرة الدهنية.',
    idealForEn: 'Oily, combination, and congestion-prone skin',
    idealForAr: 'البشرة الدهنية والمختلطة والمعرضة للرؤوس السوداء والمسام الواسعة',
    cautionEn: 'Use 2-3 evenings weekly. Always apply broad-spectrum sunscreen in the morning.',
    cautionAr: 'يُستخدم 2-3 مرات أسبوعياً مساءً مع الالتزام اليومي بواقي الشمس صباحاً.',
    compatibilityEn: 'Synergy: Hyaluronic Acid, Niacinamide, Ceramides. Incompatibility: Avoid layering with strong Retinol or high-strength AHAs on the same night.',
    compatibilityAr: 'التوافق: ممتاز مع الهيالورونيك والنياسيناميد والسيراميد. تجنبي الخلط المباشر في نفس المساء مع الريتينول المركز أو المقشرات القوية.',
  },
  pigmentation: {
    nameEn: 'Alpha Arbutin 2% + Glycolic Acid & Vitamin C Derivative',
    nameAr: 'ألفا أربوتين 2% + حمض الجليكوليك ومشتق فيتامين سي',
    category: 'Brightening Complex & Surface Renewal',
    benefitEn: 'Helps balance surface tone, visibly fading post-blemish marks and sun spots for a luminous, even-toned complexion.',
    benefitAr: 'يساعد على توحيد لون البشرة وتفتيح مظهر البقع الشمسية وآثار الحبوب السطحية لمنح الوجه نضارة وإشراقة طبيعية.',
    mechanismEn: 'Assists in evening out melanin distribution while gently promoting fresh surface cellular turnover.',
    mechanismAr: 'يساعد في تقليل ظهور التصبغات السطحية مع تحفيز تجدد خلايا البشرة الخارجية بلطف.',
    idealForEn: 'Uneven tone, sun spots, and post-blemish discoloration',
    idealForAr: 'تفاوت لون البشرة، البقع الداكنة السطحية، والبهتان بعد التعرض للشمس',
    cautionEn: 'Mandatory daily broad-spectrum SPF 50+. Patch test before first application.',
    cautionAr: 'ضرورة استخدام واقي شمس SPF 50+ يومياً صباحاً، واختبار المنتج على مساحة صغيرة أولاً.',
    compatibilityEn: 'Synergy: Niacinamide, Hyaluronic Acid, Daily Sunscreen. Incompatibility: Do not combine pure L-Ascorbic Acid and aggressive exfoliating acids simultaneously if skin is reactive.',
    compatibilityAr: 'التوافق: يتناغم بامتياز مع النياسيناميد وواقي الشمس. يُفضل عدم خلطه مع مقشرات كيميائية حارقة لتجنب التهيج.',
  },
  hairloss: {
    nameEn: 'Rosemary Extract + Multi-Peptides & Caffeine',
    nameAr: 'مستخلص الروزماري + مركب الببتيدات والكافيين',
    category: 'Scalp Revitalizer & Follicle Tonic',
    benefitEn: 'Nourishes the scalp environment, invigorates micro-circulation, and reinforces root anchorage for healthier-looking density.',
    benefitAr: 'يغذي بيئة فروة الرأس وينشط الدورة الدموية السطحية ويقوي مظهر الجذور ليمنح الشعر كثافة وحيوية صحية.',
    mechanismEn: 'Delivers peptide nutrients and botanical caffeine directly to the scalp to refresh and support hair strands.',
    mechanismAr: 'يمد بصيلات الشعر بالمغذيات الببتيدية وخلاصة الكافيين لتعزيز مظهر الشعر وكثافته اليومية.',
    idealForEn: 'Seasonal shedding, weak roots, and thinning appearance',
    idealForAr: 'التساقط الموسمي، ضعف مظهر الجذور، والشعر المجهد',
    cautionEn: 'Gently massage onto clean, towel-dry scalp for 2-3 minutes. Leave in without rinsing.',
    cautionAr: 'يُدلك بلطف على فروة رأس نظيفة لمدة 2-3 دقائق بدون شطف.',
    compatibilityEn: 'Synergy: Scalp serums, gentle sulfate-free shampoos. Incompatibility: Avoid applying heavy styling waxes directly to the scalp pores.',
    compatibilityAr: 'التوافق: آمن مع معظم شامبوهات العناية اللطيفة وسيرومات الترطيب. تجنبي وضع واكس أو كريمات تصفيف ثقيلة على مسام الفروة مباشرة.',
  },
  dryness: {
    nameEn: 'Ceramides Complex (1, 3, 6-II) + Multi-Hyaluronic Acid',
    nameAr: 'مركب السيراميدات المتعددة + حمض الهيالورونيك',
    category: 'Moisture Barrier Support & Hydration Buffer',
    benefitEn: 'Replenishes essential moisture lipids, soothes feeling of tightness, and locks in hydration for a supple, calm barrier.',
    benefitAr: 'يعزز دهون الترطيب الطبيعية، ويهدئ الإحساس بالشد، ويحبس الماء داخل البشرة لمظهر نضر ومريح.',
    mechanismEn: 'Mimics skin surface lipid structure to prevent transepidermal moisture loss.',
    mechanismAr: 'يتكامل مع الطبقة القرنية السطحية لحبس الرطوبة ومنع جفاف البشرة المجهدة.',
    idealForEn: 'Dry, tight, peeling, or weather-exposed barrier skin',
    idealForAr: 'البشرة الجافة، المشدودة، أو المتهيجة بسبب تغيرات الطقس والمقشرات',
    cautionEn: 'Apply over slightly damp skin right after cleansing to maximize water-binding efficacy.',
    cautionAr: 'يُوضع على بشرة رطبة بعد الغسول مباشرة لتحقيق أقصى امتصاص وترطيب.',
    compatibilityEn: 'Synergy: Compatible with all active ingredients as a protective barrier buffer. Incompatibility: None.',
    compatibilityAr: 'التوافق: متوافق مع كافة الروتينات التجميلية ويعمل كحاجز حماية مهدئ عند استخدام الأحماض.',
  },
};

export const AIAgentScreen: React.FC<AIAgentScreenProps> = ({
  products,
  onBack,
  onOrderSampleBox,
  onAddEcoPoints,
  userEcoPoints,
  language,
  theme,
  onUpdateRank,
  onOpenProductDetail,
  onNavigateToLibrary,
}) => {
  const isDark = theme === 'dark';
  const [activeSubView, setActiveSubView] = useState<AgentSubView>('concierge');
  const [inputMessage, setInputMessage] = useState('');
  const [isScanningVideo, setIsScanningVideo] = useState(false);
  const [recyclingVerified, setRecyclingVerified] = useState<boolean | null>(null);
  const [isAddedToCart, setIsAddedToCart] = useState(false);

  // Diagnostic state
  const [selectedConcern, setSelectedConcern] = useState<SkinConcernType | null>(null);
  const [selectedSkinType, setSelectedSkinType] = useState<string>('');
  const [lastRecommendedProducts, setLastRecommendedProducts] = useState<Product[]>([]);

  // Function to dynamically find real matching products from database for a concern
  const findMatchingProducts = (concern: SkinConcernType): CuratedRoutineItem[] => {
    let matched: Product[] = [];

    if (concern === 'acne') {
      matched = products.filter((p) => {
        const text = `${p.name} ${p.category} ${p.brand} ${p.description || ''}`.toLowerCase();
        return (
          text.includes('salicylic') ||
          text.includes('effaclar') ||
          text.includes('acne') ||
          text.includes('niacinamide') ||
          text.includes('bha') ||
          text.includes('zinc') ||
          text.includes('sebium') ||
          text.includes('cleanser')
        );
      });
    } else if (concern === 'pigmentation') {
      matched = products.filter((p) => {
        const text = `${p.name} ${p.category} ${p.brand} ${p.description || ''}`.toLowerCase();
        return (
          text.includes('arbutin') ||
          text.includes('glycolic') ||
          text.includes('vitamin c') ||
          text.includes('bright') ||
          text.includes('peeling') ||
          text.includes('serum') ||
          text.includes('aha')
        );
      });
    } else if (concern === 'hairloss') {
      matched = products.filter((p) => {
        const text = `${p.name} ${p.category} ${p.brand} ${p.description || ''}`.toLowerCase();
        return (
          p.category === 'Haircare' ||
          text.includes('hair') ||
          text.includes('rosemary') ||
          text.includes('peptide') ||
          text.includes('shampoo') ||
          text.includes('scalp') ||
          text.includes('olaplex')
        );
      });
    } else if (concern === 'dryness') {
      matched = products.filter((p) => {
        const text = `${p.name} ${p.category} ${p.brand} ${p.description || ''}`.toLowerCase();
        return (
          text.includes('cerave') ||
          text.includes('hyaluronic') ||
          text.includes('snail') ||
          text.includes('moistur') ||
          text.includes('cream') ||
          text.includes('lipikar') ||
          text.includes('barrier') ||
          text.includes('hydrat')
        );
      });
    }

    // Fallback if matched count is low: take popular top rated from catalog
    if (matched.length < 3) {
      const remaining = products.filter((p) => !matched.find((m) => m.id === p.id));
      matched = [...matched, ...remaining].slice(0, 3);
    } else {
      matched = matched.slice(0, 3);
    }

    // Store for quick discovery box action
    setLastRecommendedProducts(matched);

    // Format with cosmetic routine rationale "Why I chose this for you"
    return matched.map((prod) => {
      let whyEn = '';
      let whyAr = '';

      if (concern === 'acne') {
        whyEn = `Chosen for your cosmetic routine because its balanced Salicylic/Zinc formula clarifies congested pores and reduces surface shine gently without over-drying.`;
        whyAr = `اخترته لكِ لروتينكِ التجميلي لأن تركيبته المتوازنة بالساليسيليك والزنك بتنظف المسام بلطف وتقلل اللمعان بدون جفاف.`;
      } else if (concern === 'pigmentation') {
        whyEn = `Chosen because of its brightening actives that help visibly even out skin tone and fade surface post-sun marks.`;
        whyAr = `اخترته لكِ لروتينكِ التجميلي لأنه غني بمكونات التفتيح التي تساعد على توحيد لون البشرة وتفتيح مظهر البقع السطحية.`;
      } else if (concern === 'hairloss') {
        whyEn = `Formulated with nourishing peptides and scalp conditioners that revitalize hair roots and support thicker-looking strands.`;
        whyAr = `اخترته لكِ لروتين العناية بالشعر لأنه مدعم بالببتيدات ومغذيات الفروة التي تدعم قوة الخصلات ومظهر الكثافة.`;
      } else {
        whyEn = `Infused with essential Ceramides and Hyaluronic hydration to nurture barrier moisture and restore silky softness.`;
        whyAr = `اخترته لكِ لروتين الترطيب اليومي لاحتوائه على سيراميدات حيوية وهيالورونيك للمحافظة على ترطيب البشرة ونعومتها.`;
      }

      return {
        id: `routine-${prod.id}`,
        productId: prod.id,
        name: prod.name,
        brand: prod.brand,
        size: '2ml Discovery Sample',
        priceEgp: prod.priceEgp,
        samplePriceEgp: prod.samplePriceEgp || 45,
        image: prod.imageUrl,
        activeIngredient: INGREDIENTS_BY_CONCERN[concern].nameAr,
        whyChosen: whyEn,
        whyChosenAr: whyAr,
      };
    });
  };

  // Initial welcome message from Zawq Beauty Advisor "خبيرة زوق"
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
    {
      id: 'msg-welcome',
      sender: 'expert',
      text:
        language === 'ar'
          ? `أهلاً بيكي! 🌸 أنا خبيرة زوق للعناية بالبشرة والشعر (Zawq Beauty Advisor).\n\nمهمتي مساعدتكِ في اختيار المكونات الفعالة والمنتجات التجميلية الأنسب لروتينكِ اليومي، واقتراح عينات تجربة 2ml لاختبار ملاءمتها لبشرتكِ بأمان قبل شراء العبوات الكاملة.\n\nقوليلي، إيه الهدف أو التحدي الأساسي لروتينكِ حالياً؟`
          : `Welcome! 🌸 I am your Zawq Beauty Advisor.\n\nMy role is to help you select effective cosmetic active ingredients, harmonize your routine, and match you with safe 2ml discovery samples to test before committing to full bottles.\n\nWhat is your main cosmetic skincare or haircare goal today?`,
      chips: [
        language === 'ar' ? 'حب الشباب والمسام (Acne)' : 'Acne & Pores',
        language === 'ar' ? 'التصبغات والبقع (Pigmentation)' : 'Pigmentation & Spots',
        language === 'ar' ? 'تساقط الشعر (Hair Loss)' : 'Hair Loss & Thinning',
        language === 'ar' ? 'الجفاف وترميم الحاجز (Dryness)' : 'Dryness & Barrier',
      ],
      timestamp: 'Just now',
    },
  ]);

  const handleDiagnoseConcern = (concern: SkinConcernType) => {
    setSelectedConcern(concern);
    const ingInfo = INGREDIENTS_BY_CONCERN[concern];

    // User message
    const concernLabel =
      concern === 'acne'
        ? language === 'ar'
          ? 'عندي مشكلة حب الشباب والمسام الواسعة'
          : 'I have Acne and enlarged pores'
        : concern === 'pigmentation'
        ? language === 'ar'
          ? 'عندي تصبغات وبقع داكنة وآثار حبوب'
          : 'I have Pigmentation and dark spots'
        : concern === 'hairloss'
        ? language === 'ar'
          ? 'عندي تساقط شعر وضعف في البصيلات'
          : 'I have Hair loss and thinning'
        : language === 'ar'
        ? 'عندي جفاف شديد وتلف في حاجز البشرة'
        : 'I have Severe dryness & damaged barrier';

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: concernLabel,
      timestamp: 'Just now',
    };

    setChatHistory((prev) => [...prev, userMsg]);

    // Step 1: Beauty Advisor explains the ACTIVE INGREDIENT first
    setTimeout(() => {
      const activeIngredientMsg: ChatMessage = {
        id: `expert-ingredient-${Date.now()}`,
        sender: 'expert',
        text:
          language === 'ar'
            ? `اختيار موفق! ✨ في روتين العناية التجميلية، الحل يكمن في اختيار **المادة الفعالة المناسبة** لطبيعة بشرتكِ واستخدامها بانتظام.\n\nالمكون الفعال الرئيسي الذي أقترحه لروتينكِ هو: **${ingInfo.nameAr}**.\n\nشاهدي شرح الفوائد والتوافق التجميلي بالأسفل:`
            : `Great choice! ✨ In a healthy cosmetic routine, the best results come from targeted, proven **Active Ingredients** paired safely.\n\nThe active ingredient recommended for your routine is: **${ingInfo.nameEn}**.\n\nReview the cosmetic benefits and compatibility below:`,
        activeIngredientCard: ingInfo,
        timestamp: 'Just now',
      };

      setChatHistory((prev) => [...prev, activeIngredientMsg]);

      // Step 2: Show matching products from the authentic database containing this ingredient
      setTimeout(() => {
        const recommendations = findMatchingProducts(concern);
        const productsMsg: ChatMessage = {
          id: `expert-prods-${Date.now()}`,
          sender: 'expert',
          text:
            language === 'ar'
              ? `بحثت لكِ في قاعدة بيانات "زوق" عن المنتجات التجميلية الموثوقة التي تحتوي على **${ingInfo.nameAr}**.\n\nتقدري تطلبي عينات تجربة 2ml تبدأ من 35-50 جنيه لتجربتها على بشرتكِ بأمان قبل شراء العبوة الكاملة:`
              : `I have matched authenticated products from our database formulated with **${ingInfo.nameEn}**.\n\nYou can order 2ml discovery samples starting from 35-50 EGP to patch-test safely before buying full bottles:`,
          recommendations,
          chips: [
            language === 'ar'
              ? 'أضيفي بوكس العينات الثلاثي للحقيبة (135 ج.م)'
              : 'Add 3-Sample Box to Cart (135 EGP)',
            language === 'ar' ? 'استشارة هدف آخر' : 'Explore Another Concern',
            language === 'ar' ? 'كيف أحصل على نقاط تدوير (+50)؟' : 'How to get Eco Points (+50)?',
          ],
          timestamp: 'Just now',
        };

        setChatHistory((prev) => [...prev, productsMsg]);
      }, 1000);
    }, 700);
  };

  const handleChipClick = (chip: string) => {
    // Map chip to concern if applicable
    if (chip.includes('Acne') || chip.includes('المسام') || chip.includes('حب الشباب')) {
      handleDiagnoseConcern('acne');
      return;
    }
    if (chip.includes('Pigmentation') || chip.includes('التصبغات') || chip.includes('البقع')) {
      handleDiagnoseConcern('pigmentation');
      return;
    }
    if (chip.includes('Hair') || chip.includes('الشعر') || chip.includes('تساقط')) {
      handleDiagnoseConcern('hairloss');
      return;
    }
    if (chip.includes('Dryness') || chip.includes('الجفاف') || chip.includes('الحاجز')) {
      handleDiagnoseConcern('dryness');
      return;
    }
    if (chip.includes('Cart') || chip.includes('البوكس') || chip.includes('135')) {
      handleAddToCart();
      return;
    }
    if (chip.includes('Eco') || chip.includes('تدوير')) {
      setActiveSubView('recycling');
      return;
    }
    if (chip.includes('Another') || chip.includes('تانية')) {
      setSelectedConcern(null);
      setChatHistory((prev) => [
        ...prev,
        {
          id: `restart-${Date.now()}`,
          sender: 'expert',
          text:
            language === 'ar'
              ? 'أنا معاكي! إيه الهدف أو الاستفسار التاني اللي حابة تستشيري خبيرة زوق فيه؟'
              : 'Certainly! Which other concern or goal would you like to explore with Zawq Beauty Advisor?',
          chips: [
            language === 'ar' ? 'حب الشباب والمسام (Acne)' : 'Acne & Pores',
            language === 'ar' ? 'التصبغات والبقع (Pigmentation)' : 'Pigmentation & Spots',
            language === 'ar' ? 'تساقط الشعر (Hair Loss)' : 'Hair Loss & Thinning',
            language === 'ar' ? 'الجفاف وترميم الحاجز (Dryness)' : 'Dryness & Barrier',
          ],
          timestamp: 'Just now',
        },
      ]);
      return;
    }

    // Default chat reply
    handleSendCustomText(chip);
  };

  const handleSendCustomText = (textToSend: string) => {
    if (!textToSend.trim()) return;

    setChatHistory((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: textToSend,
        timestamp: 'Just now',
      },
    ]);

    const lower = textToSend.toLowerCase();

    setTimeout(() => {
      // 1. Ingredient synergy & incompatibility questions
      if (
        (lower.includes('ريتينول') || lower.includes('retinol')) &&
        (lower.includes('فيتامين') || lower.includes('vitamin c') || lower.includes('ساليسيليك') || lower.includes('bha') || lower.includes('aha') || lower.includes('أحماض'))
      ) {
        setChatHistory((prev) => [
          ...prev,
          {
            id: `reply-compat-${Date.now()}`,
            sender: 'expert',
            text:
              language === 'ar'
                ? `سؤال ذكي جداً ومهم لحماية حاجز بشرتكِ! 🛡️\n\n**قاعدة التوافق التجميلي الأساسية:**\n• لا تخلطي الريتينول مع فيتامين سي النقي أو مقشرات AHA/BHA في نفس الروتين المسائي منعاً للتهيج والاحمرار.\n• **الروتين الأفضل:** استخدمي فيتامين سي صباحاً متبوعاً بواقي الشمس، والريتينول ليلاً (2-3 مرات أسبوعياً فقط).\n• بينهما، احرصي على ترطيب مكثف بالسيراميد أو الهيالورونيك لدعم الحاجز الواقي.`
                : `An excellent question for skin barrier safety! 🛡️\n\n**Cosmetic Compatibility Rule:**\n• Never layer strong Retinol with pure Vitamin C or direct AHA/BHA acids in the same evening routine to prevent irritation.\n• **Best Routine Harmony:** Apply Vitamin C in the morning followed by SPF 50+, and reserve Retinol for alternate evenings (2-3x weekly).\n• Always buffer with Ceramides or Hyaluronic Acid to nurture your moisture barrier.`,
            chips: [
              language === 'ar' ? 'الجفاف وترميم الحاجز (Dryness)' : 'Dryness & Barrier',
              language === 'ar' ? 'التصبغات والبقع (Pigmentation)' : 'Pigmentation & Spots',
              language === 'ar' ? 'حب الشباب والمسام (Acne)' : 'Acne & Pores',
            ],
            timestamp: 'Just now',
          },
        ]);
        return;
      }

      // 2. Sunscreen / UV protection queries
      if (lower.includes('واقي') || lower.includes('شمس') || lower.includes('sunscreen') || lower.includes('spf')) {
        setChatHistory((prev) => [
          ...prev,
          {
            id: `reply-spf-${Date.now()}`,
            sender: 'expert',
            text:
              language === 'ar'
                ? `واقي الشمس هو الخطوة التجميلية الأهم رقم #1 في مناخ مصر المشمس! ☀️\n\nأي روتين تفتيح أو معالجة للآثار بدون واقي شمس يومي واسع المجال (SPF 50+) يفقد 80% من فعاليته لأن الأشعة فوق البنفسجية تعيد تحفيز التصبغات وتكسر الكولاجين.\n\nهل ترغبين في استكشاف واقيات الشمس الخفيفة المناسبة للبشرة الدهنية أو المختلطة؟`
                : `Sunscreen is the #1 foundational step in our sunny climate! ☀️\n\nAny cosmetic brightening routine without broad-spectrum SPF 50+ loses most of its benefits because UV rays re-trigger melanin oxidation and break down collagen.\n\nWould you like recommendations for light, non-comedogenic sunscreens?`,
            chips: [
              language === 'ar' ? 'التصبغات والبقع' : 'Pigmentation & Spots',
              language === 'ar' ? 'حب الشباب والمسام' : 'Acne & Pores',
            ],
            timestamp: 'Just now',
          },
        ]);
        return;
      }

      // 3. Main concerns
      if (lower.includes('حبوب') || lower.includes('مسام') || lower.includes('acne') || lower.includes('oily')) {
        handleDiagnoseConcern('acne');
      } else if (lower.includes('تصبغ') || lower.includes('بقع') || lower.includes('كلف') || lower.includes('pigment')) {
        handleDiagnoseConcern('pigmentation');
      } else if (lower.includes('شعر') || lower.includes('صلع') || lower.includes('تساقط') || lower.includes('hair')) {
        handleDiagnoseConcern('hairloss');
      } else if (lower.includes('جفاف') || lower.includes('حاجز') || lower.includes('تقشر') || lower.includes('dry')) {
        handleDiagnoseConcern('dryness');
      } else {
        setChatHistory((prev) => [
          ...prev,
          {
            id: `reply-${Date.now()}`,
            sender: 'expert',
            text:
              language === 'ar'
                ? `استفسارك بخصوص "${textToSend}" وصلني باهتمام. كخبيرة تجميل، أنصحكِ دائماً بالتركيز على المكون الفعال الأنسب لاحتياج بشرتكِ الأساسي أولاً، والبدء بعينة تجربة 2ml.\n\nاختاري الهدف الأقرب لمظهر بشرتكِ حالياً لنعرض لكِ المكونات المناسبة:`
                : `Thank you for asking about "${textToSend}". As a cosmetic advisor, I recommend targeting your primary skin focus first with proven actives, starting with a 2ml discovery sample.\n\nPlease select your primary focus:`,
            chips: [
              language === 'ar' ? 'حب الشباب والمسام' : 'Acne & Pores',
              language === 'ar' ? 'التصبغات والبقع' : 'Pigmentation',
              language === 'ar' ? 'تساقط الشعر' : 'Hair Loss',
              language === 'ar' ? 'الجفاف وترميم الحاجز' : 'Dryness & Barrier',
            ],
            timestamp: 'Just now',
          },
        ]);
      }
    }, 700);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;
    const msg = inputMessage;
    setInputMessage('');
    handleSendCustomText(msg);
  };

  const handleAddToCart = () => {
    setIsAddedToCart(true);
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#FFFFFF'],
    });

    const boxProds =
      lastRecommendedProducts.length > 0 ? lastRecommendedProducts : products.slice(0, 3);
    onOrderSampleBox(boxProds);
  };

  const startRecycleScan = () => {
    setIsScanningVideo(true);
    setRecyclingVerified(null);

    setTimeout(() => {
      setIsScanningVideo(false);
      setRecyclingVerified(true);
      onAddEcoPoints(50);
      confetti({
        particleCount: 90,
        spread: 80,
        origin: { y: 0.5 },
        colors: ['#10B981', '#34D399', '#D4AF37'],
      });
    }, 2800);
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 animate-in fade-in duration-300">
      {/* Top Experience Sub-navigation Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 mb-6 border rounded-2xl p-2.5 text-xs font-semibold ${
          isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-white border-[#E5E5DF] shadow-xs'
        }`}
      >
        <button
          onClick={onBack}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
            isDark ? 'text-slate-300 hover:text-white hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'ar' ? 'الرجوع للمتجر' : 'Back to Store'}</span>
        </button>

        {/* 4 Screen Switcher */}
        <div
          className={`flex items-center gap-1 p-1 rounded-xl border ${
            isDark ? 'bg-[#090E21] border-slate-800' : 'bg-slate-100 border-slate-200'
          }`}
        >
          <button
            onClick={() => setActiveSubView('concierge')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubView === 'concierge'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? '1. خبيرة زوق' : '1. Expert'}</span>
          </button>

          <button
            onClick={() => setActiveSubView('shelf-scanner')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubView === 'shelf-scanner'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? '2. ماسح الرف بالكاميرا' : '2. Shelf Scanner'}</span>
          </button>

          <button
            onClick={() => setActiveSubView('thinking')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubView === 'thinking'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? '3. بوكس العينات' : '3. Sample Box'}</span>
          </button>

          <button
            onClick={() => setActiveSubView('recycling')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubView === 'recycling'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
          >
            <Sprout className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? '4. التدوير (+50)' : '4. Recycle'}</span>
          </button>
        </div>

        {/* User Eco Points badge */}
        <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-950/60 border border-emerald-500/40 rounded-full text-emerald-400 font-mono">
          <Sprout className="w-3.5 h-3.5" />
          <span>{userEcoPoints} Eco Points</span>
        </div>
      </div>

      {/* ========================================================
          SUB-VIEW 1: PHARMACIST AI "خبيرة زوق" (ZAWQ BEAUTY EXPERT)
         ======================================================== */}
      {activeSubView === 'concierge' && (
        <div
          className={`max-w-2xl mx-auto rounded-[32px] border shadow-2xl p-4 sm:p-6 relative overflow-hidden flex flex-col justify-between min-h-[720px] ${
            isDark ? 'border-slate-800 bg-[#070D1E]' : 'border-[#E5E5DF] bg-white'
          }`}
        >
          {/* Header */}
          <div
            className={`flex items-center justify-between text-xs pb-3 border-b ${
              isDark ? 'border-slate-800 text-slate-400' : 'border-[#E5E5DF] text-slate-600'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center shadow-md">
                  <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-[#D4AF37]">
                    <Sparkles className="w-5 h-5" />
                  </div>
                </div>
                <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-slate-950" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3
                    className={`font-serif-brand font-bold text-base sm:text-lg ${
                      isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                    }`}
                  >
                    <span>{language === 'ar' ? 'خبيرة زوق' : 'Zawq Beauty Expert'}</span>
                    <span className="text-[#D4AF37] text-xs font-sans ml-1.5 font-bold">
                      (Beauty Advisor)
                    </span>
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/30 text-[#D4AF37] text-[10px] font-bold">
                    COSMETIC EXPERT
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-arabic">
                  {language === 'ar'
                    ? 'خبيرة زوق • استشارية التجميل والعناية الروتينية بالبشرة'
                    : 'Zawq Advisor • Cosmetic Skincare & Routine Consultant'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
              <span>{language === 'ar' ? 'متصلة الآن' : 'Online'}</span>
            </div>
          </div>

          {/* Medical Disclaimer Banner */}
          <div className="my-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-amber-200/90 font-arabic leading-relaxed text-[11px]">
              {language === 'ar'
                ? 'تنبيه: جميع التوجيهات والمقترحات المقدمة هي إرشادات تجميلية روتينية للعناية اليومية بالبشرة والشعر، ولا تُعد تشخيصاً طبياً أو علاجاً سريرياً أو بديلاً عن استشارة طبيب الأمراض الجلدية المختص.'
                : 'Notice: All recommendations and guidance are cosmetic daily routine suggestions and do not constitute clinical diagnoses, medical treatments, or a substitute for professional dermatological consultation.'}
            </p>
          </div>

          {/* Shelf Scanner Vision AI Banner */}
          <div
            onClick={() => setActiveSubView('shelf-scanner')}
            className={`my-2 p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
              isDark
                ? 'bg-gradient-to-r from-[#1C2541] via-[#14203e] to-[#0A1128] border-[#D4AF37]/50 hover:border-[#D4AF37] shadow-md shadow-black/30'
                : 'bg-gradient-to-r from-amber-50 to-white border-amber-300 hover:border-[#D4AF37] shadow-xs'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] text-slate-950 flex items-center justify-center font-bold shadow-md shrink-0">
                <Camera className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-white font-arabic">
                    {language === 'ar' ? 'ماسح رف الحمام الذكي بالكاميرا' : 'AI Bathroom Shelf Camera Scanner'}
                  </h4>
                  <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-[#D4AF37] text-slate-950 font-bold font-mono">
                    VISION
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 font-arabic">
                  {language === 'ar'
                    ? 'صوري رفكِ الحالي لكشف ما تملكينه فوراً واكتشاف نواقص الروتين'
                    : 'Scan your vanity bottles to add owned items & fill routine gaps'}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#D4AF37] shrink-0" />
          </div>

          {/* Quick Problem Selector Carousel / Pills */}
          <div className="py-2.5 border-b border-slate-800/40">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">
              {language === 'ar' ? 'حددي استشارتكِ الصيدلانية:' : 'Quick Clinical Diagnosis:'}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                onClick={() => handleDiagnoseConcern('acne')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                  selectedConcern === 'acne'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                    : isDark
                    ? 'bg-[#0E1736] hover:bg-[#14214d] border-slate-700/80 text-slate-200'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-400 flex items-center justify-center shrink-0">
                  <Activity className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate">
                    {language === 'ar' ? 'حب الشباب والمسام' : 'Acne & Pores'}
                  </p>
                  <p className="text-[9px] text-slate-400">Salicylic Acid</p>
                </div>
              </button>

              <button
                onClick={() => handleDiagnoseConcern('pigmentation')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                  selectedConcern === 'pigmentation'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                    : isDark
                    ? 'bg-[#0E1736] hover:bg-[#14214d] border-slate-700/80 text-slate-200'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0">
                  <Sparkle className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate">
                    {language === 'ar' ? 'التصبغات والبقع' : 'Pigmentation'}
                  </p>
                  <p className="text-[9px] text-slate-400">Alpha Arbutin</p>
                </div>
              </button>

              <button
                onClick={() => handleDiagnoseConcern('hairloss')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                  selectedConcern === 'hairloss'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                    : isDark
                    ? 'bg-[#0E1736] hover:bg-[#14214d] border-slate-700/80 text-slate-200'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0">
                  <Sprout className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate">
                    {language === 'ar' ? 'تساقط الشعر' : 'Hair Loss'}
                  </p>
                  <p className="text-[9px] text-slate-400">Rosemary + Peptides</p>
                </div>
              </button>

              <button
                onClick={() => handleDiagnoseConcern('dryness')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                  selectedConcern === 'dryness'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                    : isDark
                    ? 'bg-[#0E1736] hover:bg-[#14214d] border-slate-700/80 text-slate-200'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <div className="w-6 h-6 rounded-lg bg-sky-500/10 text-sky-400 flex items-center justify-center shrink-0">
                  <Droplets className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate">
                    {language === 'ar' ? 'الجفاف وترميم الحاجز' : 'Dryness & Barrier'}
                  </p>
                  <p className="text-[9px] text-slate-400">Ceramides + HA</p>
                </div>
              </button>
            </div>
          </div>

          {/* Conversation Feed */}
          <div className="flex-1 overflow-y-auto py-3 space-y-4 pr-1">
            {chatHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                } animate-in fade-in duration-300`}
              >
                {/* Bubble */}
                <div
                  className={`max-w-[92%] rounded-2xl p-4 text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-[#1C2C5E] text-white rounded-tr-none border border-[#D4AF37]/30 font-medium'
                      : isDark
                      ? 'bg-[#0E1736] text-slate-200 rounded-tl-none border border-slate-700/80 shadow-lg'
                      : 'bg-slate-50 text-slate-800 rounded-tl-none border border-slate-200 shadow-sm'
                  }`}
                >
                  {msg.sender === 'expert' && (
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#D4AF37] mb-1.5 font-arabic">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{language === 'ar' ? 'خبيرة زوق • استشارية العناية التجميلية' : 'Zawq Advisor • Beauty Expert'}</span>
                    </div>
                  )}
                  <p className="font-arabic whitespace-pre-line text-[12px]">{msg.text}</p>

                  {/* ACTIVE INGREDIENT HIGHLIGHT CARD (Cosmetic Guidance) */}
                  {msg.activeIngredientCard && (
                    <div className="mt-3 p-3.5 rounded-2xl bg-gradient-to-br from-[#121B3A] to-[#0A1024] border-2 border-[#D4AF37]/60 shadow-xl text-left">
                      <div className="flex items-center justify-between pb-2 border-b border-[#D4AF37]/30 mb-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] flex items-center justify-center font-bold">
                            <Pill className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                              {language === 'ar' ? 'المكون الفعال التجميلي الأنسب' : 'Key Cosmetic Active Ingredient'}
                            </span>
                            <h4 className="text-sm font-bold text-[#F3E5AB]">
                              {language === 'ar'
                                ? msg.activeIngredientCard.nameAr
                                : msg.activeIngredientCard.nameEn}
                            </h4>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-mono">
                          COSMETIC GRADE
                        </span>
                      </div>

                      <div className="space-y-2 text-[11px]">
                        <div>
                          <span className="font-bold text-[#D4AF37] block font-arabic mb-0.5">
                            {language === 'ar' ? 'الفوائد التجميلية وآلية التأثير:' : 'Cosmetic Benefits & Action:'}
                          </span>
                          <p className="text-slate-200 font-arabic leading-relaxed">
                            {language === 'ar'
                              ? msg.activeIngredientCard.benefitAr
                              : msg.activeIngredientCard.benefitEn}
                          </p>
                        </div>

                        {/* Synergies & Incompatibilities */}
                        {(msg.activeIngredientCard.compatibilityAr || msg.activeIngredientCard.compatibilityEn) && (
                          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-[10px] font-arabic space-y-1">
                            <span className="font-bold text-[#D4AF37] block uppercase tracking-wider flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>{language === 'ar' ? 'التوافق والتعارض التجميلي:' : 'Compatibility & Layering:'}</span>
                            </span>
                            <p className="text-slate-300 leading-relaxed">
                              {language === 'ar'
                                ? msg.activeIngredientCard.compatibilityAr
                                : msg.activeIngredientCard.compatibilityEn}
                            </p>
                          </div>
                        )}

                        <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 font-arabic text-[10px]">
                          <strong>{language === 'ar' ? 'إرشادات الاستخدام الآمن:' : 'Safe Application Guidelines:'} </strong>
                          {language === 'ar'
                            ? msg.activeIngredientCard.cautionAr
                            : msg.activeIngredientCard.cautionEn}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* MATCHING PRODUCTS FROM DATABASE WITH "Why I chose this for you" */}
                  {msg.recommendations && (
                    <div className="mt-3.5 space-y-2.5 pt-2 border-t border-slate-700/60">
                      <span className="text-[10px] font-bold text-[#D4AF37] uppercase tracking-wider block font-arabic">
                        {language === 'ar'
                          ? 'عينات 2ml مطابقة في قاعدة بيانات مصر:'
                          : 'Matching 2ml Samples from Database:'}
                      </span>
                      {msg.recommendations.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-[#090F24] border border-[#D4AF37]/40 flex flex-col gap-2 shadow-md hover:border-[#D4AF37] transition-all"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-14 h-14 rounded-xl overflow-hidden bg-white/5 border border-slate-700 shrink-0 p-1 flex items-center justify-center">
                              <img
                                src={item.image}
                                alt={item.name}
                                className="w-full h-full object-contain"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] text-[#D4AF37] font-bold uppercase tracking-wider truncate">
                                  {item.brand}
                                </span>
                                <span className="text-[11px] font-bold text-[#D4AF37] font-mono">
                                  {item.samplePriceEgp} EGP <span className="text-[9px] text-slate-400 font-normal">/ 2ml</span>
                                </span>
                              </div>
                              <h5 className="text-xs font-bold text-white truncate">{item.name}</h5>
                              <p className="text-[10px] text-slate-400 font-mono">
                                Full Size: {item.priceEgp} EGP (Save ~90% sampling)
                              </p>
                            </div>
                          </div>

                          {/* Requirement: "Why I chose this for you" */}
                          <div className="bg-[#121B38] p-2.5 rounded-xl border border-slate-700/60 text-[11px] font-arabic">
                            <span className="font-bold text-[#D4AF37] block mb-1 flex items-center gap-1.5">
                              <Info className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>
                                {language === 'ar' ? 'لماذا اخترت هذا لكِ صيدلانياً:' : 'Why I chose this for you:'}
                              </span>
                            </span>
                            <span className="text-slate-300 leading-relaxed block">
                              {language === 'ar' ? item.whyChosenAr : item.whyChosen}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick Reply Chips */}
                {msg.chips && msg.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5 max-w-[95%]">
                    {msg.chips.map((chip, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleChipClick(chip)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer font-arabic ${
                          chip.includes('135') || chip.includes('البوكس')
                            ? 'bg-[#D4AF37] text-slate-950 font-bold border-[#D4AF37] shadow-md hover:brightness-105'
                            : isDark
                            ? 'bg-[#141F40] hover:bg-[#D4AF37] hover:text-slate-950 text-slate-200 border-slate-700/80 hover:border-[#D4AF37]'
                            : 'bg-white hover:bg-[#D4AF37] hover:text-slate-950 text-slate-700 border-[#E5E5DF] hover:border-[#D4AF37] shadow-xs'
                        }`}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Interactive Input Form */}
          <form onSubmit={handleSendMessage} className="relative flex items-center pt-2">
            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder={
                language === 'ar'
                  ? 'اسألي د. نورهان (مثال: عندي رؤوس سوداء ودهون في الأنف)...'
                  : 'Ask Dr. Nourhan (e.g. My cheeks are red and flaking)...'
              }
              className={`w-full py-3.5 pl-4 pr-20 rounded-full text-xs placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37] ${
                isDark ? 'bg-[#0E1736] border border-slate-700 text-white' : 'bg-slate-50 border border-slate-200 text-slate-900'
              }`}
            />
            <button
              type="submit"
              className="absolute right-1.5 w-9 h-9 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 flex items-center justify-center font-bold hover:brightness-110 transition-all cursor-pointer shadow-md"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* ========================================================
          SUB-VIEW 2: DISCOVERY ROUTINE BOX BUILDER
         ======================================================== */}
      {activeSubView === 'thinking' && (
        <div
          className={`max-w-md mx-auto rounded-[32px] border shadow-2xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[660px] ${
            isDark ? 'border-slate-800 bg-[#070D1E]' : 'border-[#E5E5DF] bg-white'
          }`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/60">
            <button onClick={() => setActiveSubView('concierge')} className="p-1 hover:text-[#D4AF37] cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <Box className="w-4 h-4 text-[#D4AF37]" />
              <span className="font-bold text-sm">
                {language === 'ar' ? 'بوكس استكشاف ذوق الطبي' : 'Zawq Discovery Routine Box'}
              </span>
            </div>
            <div className="w-5" />
          </div>

          <div className="my-auto py-4 space-y-4 text-center">
            <div className="relative w-28 h-28 mx-auto rounded-3xl bg-gradient-to-br from-[#D4AF37]/30 to-[#0E162E] border-2 border-[#D4AF37] flex items-center justify-center p-3 shadow-2xl">
              <Box className="w-14 h-14 text-[#D4AF37] animate-bounce" />
              <span className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-bold text-[10px]">
                3 x 2ml
              </span>
            </div>

            <div>
              <h3 className="text-lg font-bold text-white font-arabic">
                {language === 'ar' ? 'بوكس العينات السريري المخصص' : 'Your Prescribed Clinical Box'}
              </h3>
              <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1 font-arabic">
                {language === 'ar'
                  ? '3 عينات 2ml بأعلى تركيز من المواد الفعالة تناسب نوع بشرتكِ بالضبط لحمايتكِ من الشراء الخاطئ.'
                  : '3 targeted 2ml samples formulated with exact actives for your barrier before full investment.'}
              </p>
            </div>

            <div className="bg-[#0A1128] border border-slate-700/80 rounded-2xl p-4 text-left">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-slate-400">Total Samples Value (Full Size Equiv):</span>
                <span className="line-through text-slate-500">1,850 EGP</span>
              </div>
              <div className="flex items-center justify-between text-sm font-bold border-t border-slate-800 pt-2">
                <span className="text-white">Zawq Discovery Price:</span>
                <span className="text-[#D4AF37] text-base font-mono">135 EGP</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleAddToCart}
            className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/30 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
          >
            <ShoppingCart className="w-4 h-4 fill-slate-950" />
            <span>{language === 'ar' ? 'اطلبي بوكس العينات الآن (135 ج.م)' : 'Order Discovery Box (135 EGP)'}</span>
          </button>
        </div>
      )}

      {/* ========================================================
          SUB-VIEW 2: AI BATHROOM SHELF SCANNER
         ======================================================== */}
      {activeSubView === 'shelf-scanner' && (
        <div className="max-w-3xl mx-auto">
          <BathroomShelfScanner
            products={products}
            onAddToLibrary={onUpdateRank}
            onOrderSample={(prod) => onOrderSampleBox([prod])}
            onOpenProductDetail={onOpenProductDetail}
            onAddEcoPoints={onAddEcoPoints}
            language={language}
            theme={theme}
            onClose={() => setActiveSubView('concierge')}
          />
        </div>
      )}

      {/* ========================================================
          SUB-VIEW 4: SMART RECYCLING VERIFICATION (+50 ECO POINTS)
         ======================================================== */}
      {activeSubView === 'recycling' && (
        <div
          className={`max-w-md mx-auto rounded-[32px] border shadow-2xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[660px] ${
            isDark ? 'border-slate-800 bg-[#070D1E]' : 'border-[#E5E5DF] bg-white'
          }`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/60">
            <button onClick={() => setActiveSubView('concierge')} className="p-1 hover:text-[#D4AF37] cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <Sprout className="w-4 h-4 text-emerald-400" />
              <span className="font-bold text-sm">
                {language === 'ar' ? 'التحقق الذكي من التدوير' : 'Smart Bottle Return'}
              </span>
            </div>
            <div className="w-5" />
          </div>

          <div className="my-auto py-4 text-center space-y-4">
            <div className="relative w-48 h-48 mx-auto rounded-3xl bg-slate-900 border-2 border-emerald-500/50 overflow-hidden flex flex-col items-center justify-center p-4">
              {isScanningVideo ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs text-emerald-400 font-bold animate-pulse font-arabic">
                    {language === 'ar' ? 'جارٍ فحص قارورة العينة والباركود...' : 'Scanning sample vial barcode...'}
                  </p>
                </div>
              ) : recyclingVerified ? (
                <div className="flex flex-col items-center gap-2 animate-in zoom-in-50 duration-300">
                  <CheckCircle2 className="w-14 h-14 text-emerald-400" />
                  <p className="text-xs font-bold text-white font-arabic">
                    {language === 'ar' ? 'تم تأكيد التدوير بنجاح!' : 'Recycling Verified!'}
                  </p>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold font-mono">
                    +50 Eco Points Added
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Camera className="w-12 h-12 text-slate-500" />
                  <p className="text-[11px] text-slate-400 font-arabic">
                    {language === 'ar' ? 'وجهي الكاميرا نحو قارورة العينة الفارغة' : 'Point camera at empty 2ml vial'}
                  </p>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-bold text-white font-arabic">
                {language === 'ar' ? 'نظام الوديعة الخضراء في زوق' : 'Zawq Zero-Waste Eco Deposit'}
              </h4>
              <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1 font-arabic">
                {language === 'ar'
                  ? 'أعيدي عبوات 2ml الفارغة في طلبكِ القادم واحصلي على 50 نقطة بيئية قابلة للخصم كـ 50 ج.م على مشترياتك!'
                  : 'Return empty 2ml glass vials with your courier to receive 50 Eco Points (redeemable for 50 EGP).'}
              </p>
            </div>
          </div>

          <button
            onClick={startRecycleScan}
            disabled={isScanningVideo}
            className="w-full py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-xl shadow-emerald-900/40 transition-all cursor-pointer font-arabic flex items-center justify-center gap-2"
          >
            <Camera className="w-4 h-4" />
            <span>{language === 'ar' ? 'افحصي العبوة الآن بالكاميرا (+50 نقطة)' : 'Scan Vial Now (+50 Eco Points)'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
