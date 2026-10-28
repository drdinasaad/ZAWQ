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
    benefitEn: 'Penetrates deep inside oily pores to dissolve stubborn sebum, reduce inflammation, and prevent bacterial breakouts without stripping moisture.',
    benefitAr: 'حمض ذائب في الدهون يتغلغل بعمق داخل المسام لإذابة الزهم المتراكم وتنظيف الرؤوس السوداء ومنع البكتيريا المسببة للحبوب بدون تجفيف البشرة.',
    mechanismEn: 'Keratolytic lipid-soluble exfoliation that unglues dead skin cells inside pore walls and lowers inflammatory markers.',
    mechanismAr: 'تقشير كيراتيني ذائب في الدهون يفكك التصاق خلايا الجلد الميتة داخل بطانة المسام ويقلل الإفراز الدهني المفرط.',
    idealForEn: 'Oily, acne-prone, blackhead-troubled Egyptian skin in hot weather',
    idealForAr: 'البشرة الدهنية والمعرضة للحبوب والرؤوس السوداء في حرارة الصيف المصري',
    cautionEn: 'Use 2-3 times weekly at night. Always wear broad-spectrum SPF in the morning.',
    cautionAr: 'يُفضل استخدامه 2-3 مرات أسبوعياً ليلاً مع الالتزام التام بواقي الشمس صباحاً.',
  },
  pigmentation: {
    nameEn: 'Alpha Arbutin 2% + Glycolic Acid (AHA) & Vit C',
    nameAr: 'ألفا أربوتين 2% + حمض الجليكوليك وفيتامين سي',
    category: 'Tyrosinase Inhibitor & Cellular Turnover Accelerator',
    benefitEn: 'Directly suppresses melanin overproduction, fading stubborn post-acne marks, sun spots, and melasma for a radiant, uniform complexion.',
    benefitAr: 'يثبط إنزيم التيروزيناز المسؤول عن تصبغ الميلانين، فيفتح آثار الحبوب القديمة والبقع الشمسية والكلف لتوحيد لون البشرة بفاعلية آمنة.',
    mechanismEn: 'Blocks tyrosinase enzyme cascade and accelerates cellular renewal of pigmented stratum corneum layers.',
    mechanismAr: 'يوقف نشاط إنزيم التيروزيناز مع تجديد خلايا الطبقة القرنية السطحية المتصبغة بسرعة وأمان.',
    idealForEn: 'Post-inflammatory hyperpigmentation (PIH), dullness, uneven skin tone',
    idealForAr: 'تصبغات ما بعد الحبوب، البقع الداكنة، وبهتان البشرة وعدم تجانس اللون',
    cautionEn: 'Must be combined with daily SPF 50+. Avoid mixing with strong retinoids on the same evening.',
    cautionAr: 'ضرورة استخدام واقي شمس SPF 50+ يومياً وتجنب الخلط مع الريتينول القوي في نفس المساء.',
  },
  hairloss: {
    nameEn: 'Pure Rosemary Extract + Multi-Peptides & Caffeine',
    nameAr: 'مستخلص الروزماري النقي + مركب الببتيدات والكافيين',
    category: 'Microcirculation & Follicle Densifier',
    benefitEn: 'Stimulates micro-capillary blood flow to the hair follicles, blocks local DHT conversion, and anchors the hair root for visible density.',
    benefitAr: 'ينشط الدورة الدموية الشعرية في فروة الرأس، ويقلل تحول هرمون DHT المسبب لضعف البصيلات، ليقوي جذور الشعر ويقلل التساقط ويزيد الكثافة.',
    mechanismEn: 'Increases vascular endothelial growth factor (VEGF), extending the hair growth (anagen) phase.',
    mechanismAr: 'يرفع تدفق الدم الحامل للأكسجين والمغذيات للبصيلة ويمدد مرحلة نمو الشعرة (Anagen phase).',
    idealForEn: 'Diffuse shedding, thinning crown, weak roots, and postpartum hair loss',
    idealForAr: 'التساقط الموسمي، فراغات مقدمة الرأس، وضعف الجذور وتساقط ما بعد الإجهاد',
    cautionEn: 'Massage onto clean scalp for 3 minutes. Consistent use for 6-8 weeks yields clinical density.',
    cautionAr: 'يُدلك بلطف على فروة الرأس لمدة 3 دقائق يومياً، والالتزام 6-8 أسابيع يعطي نتائج واضحة.',
  },
  dryness: {
    nameEn: 'Essential Ceramides (1, 3, 6-II) + Multi-Hyaluronic Acid',
    nameAr: 'السيراميدات الثلاثية الأساسية + حمض الهيالورونيك متعدد الجزيئات',
    category: 'Skin Barrier Lipid Cement & Moisture Reservoir',
    benefitEn: 'Reconstructs the lipid matrix of the damaged skin barrier, locking in water and instantly halting transepidermal water loss (TEWL).',
    benefitAr: 'يعيد بناء الإسمنت الدهني لحاجز البشرة الواقي، ويحبس الرطوبة داخل الطبقات العميقة لمنع الجفاف والتحسس والتقشر تماماً.',
    mechanismEn: 'Biomimetic lamellar lipid integration mimicking natural skin stratum corneum structure.',
    mechanismAr: 'تكامل دهني بيولوجي مطابق لطبقات الجلد الطبيعية يمنع تسرب الرطوبة ويصلح التهتك الميكانيكي.',
    idealForEn: 'Dehydrated, barrier-compromised, flaking, or overly sensitive skin',
    idealForAr: 'البشرة شديدة الجفاف، متضررة الحاجز، المتقشرة أو المتهيجة من المقشرات القوية',
    cautionEn: 'Apply on slightly damp skin to maximize hyaluronic moisture retention.',
    cautionAr: 'يُفضل وضعه على بشرة مبللة قليلاً بعد الغسول لامتصاص الهيالورونيك أقصى قدر من الماء.',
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

    // Format with clinical rationale "Why I chose this for you"
    return matched.map((prod) => {
      let whyEn = '';
      let whyAr = '';

      if (concern === 'acne') {
        whyEn = `Clinically chosen because its concentrated Salicylic/Niacinamide controls sebum and unclogs micro-comedones without drying sensitive cheeks.`;
        whyAr = `اخترتهولك صيدلانياً لأن تركيبته الغنية بالساليسيليك والزنك بتنظف المسام من العمق وبتمنع الحبوب بدون جفاف أو قشور.`;
      } else if (concern === 'pigmentation') {
        whyEn = `Chosen because of its pure Tyrosinase inhibitors that fade persistent brown acne scars and Egyptian sun spots safely.`;
        whyAr = `اخترتهولك صيدلانياً لأنه بيوقف إنزيم التصبغ فبيفتح آثار الحبوب القديمة والبقع الشمسية ويوحد لون البشرة بسرعة.`;
      } else if (concern === 'hairloss') {
        whyEn = `Contains active peptides and circulation boosters that strengthen the hair follicle anchor, reducing seasonal and stress shedding.`;
        whyAr = `اخترتهولك صيدلانياً لأن الببتيدات ومستخلصات الفروة بتغذي البصيلة من الجذور وتوقف التساقط وتزيد كثافة الشعر.`;
      } else {
        whyEn = `Contains clinical-grade Ceramides and Hyaluronic molecules that repair cracked barrier lipids, delivering lasting barrier hydration.`;
        whyAr = `اخترتهولك صيدلانياً لأنه بيحتوي على سيراميدات حيوية بترمم حاجز البشرة التالف فورياً وتمنع فقدان الرطوبة.`;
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

  // Initial welcome message from Pharmacist AI "خبيرة زوق"
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
    {
      id: 'msg-welcome',
      sender: 'expert',
      text:
        language === 'ar'
          ? `أهلاً بيكي يا فندم! 🌸 أنا د. نورهان - "خبيرة زوق" (Zawq Beauty Expert)، استشارية الصيدلة والعناية السريرية بالبشرة والشعر.\n\nهدفي أوصلك للعلاج الطبي الصحيح بدون ما تضيعي آلاف الجنيهات في عبوات كاملة قد لا تناسبكِ.\n\nقوليلي، إيه المشكلة الأساسية اللي مسببالك إزعاج حالياً؟`
          : `Welcome! 🌸 I am Dr. Nourhan - "Zawq Beauty Expert", clinical pharmacist and skincare advisor.\n\nMy role is to diagnose your primary skin/hair concern, recommend the exact active ingredient, and match you with safe 2ml discovery samples before committing to expensive full bottles.\n\nWhat is your main concern right now?`,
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

    // Step 1: Pharmacist explains and highlights the ACTIVE INGREDIENT first
    setTimeout(() => {
      const activeIngredientMsg: ChatMessage = {
        id: `expert-ingredient-${Date.now()}`,
        sender: 'expert',
        text:
          language === 'ar'
            ? `تشخيص ممتاز يا فندم! 🩺 صيدلانياً، الحل الجذري مش بكثرة الكريمات التجارية، بل باستهداف **المادة الفعالة المعتمدة طبياً** لمشكلتكِ.\n\nالمادة الفعالة الأساسية التي أوصي بها لكِ هي: **${ingInfo.nameAr}**.\n\nشاهدي شرح آلية عمل المادة وتأثيرها على خلايا الجلد بالأسفل:`
            : `Accurate clinical diagnosis! 🩺 The real medical solution starts with identifying the proven **Active Ingredient** that directly targets your cellular concern.\n\nThe active ingredient I prescribe for you is: **${ingInfo.nameEn}**.\n\nReview the clinical mechanism below:`,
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
              ? `دلوقتي، بحثتلك في قاعدة بيانات "زوق" عن أفضل المنتجات الأصلية المتوفرة في مصر التي تحتوي على تركيز معتمد من **${ingInfo.nameAr}**.\n\nتقدري تطلبي عينات تجربة 2ml تبدأ من 35-50 جنيه فقط لتجربتها على بشرتكِ بأمان قبل شراء العبوة الكاملة:`
              : `Now, I have matched the top authenticated formulas in our Egyptian database containing verified concentrations of **${ingInfo.nameEn}**.\n\nYou can order 2ml discovery samples starting from just 35-50 EGP to patch-test safely before buying full bottles:`,
          recommendations,
          chips: [
            language === 'ar'
              ? 'أضيفي بوكس العينات الثلاثي للحقيبة (135 ج.م)'
              : 'Add 3-Sample Box to Cart (135 EGP)',
            language === 'ar' ? 'تشخيص مشكلة تانية' : 'Diagnose Another Concern',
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
              ? 'أنا معاكي! إيه المشكلة التانية اللي حابة تستشيري خبيرة زوق فيها؟'
              : 'Certainly! Which other concern would you like Dr. Nourhan to diagnose?',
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
                ? `فهمت استفسارك بخصوص "${textToSend}". كصيدلانية، أنصحكِ دائماً بالتركيز على المشكلة الأبرز لبشرتكِ أولاً لتحديد المادة الفعالة المناسبة وتجنب تضارب الأحماض.\n\nاختاري الحالة الأقرب لوصف مشكلتكِ لتقديم بروتوكول العينات المناسب:`
                : `I noted your question about "${textToSend}". As a pharmacist, I advise focusing on the primary active ingredient first to avoid conflicting actives.\n\nPlease select the primary concern closest to what you are experiencing:`,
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
                    <Stethoscope className="w-5 h-5" />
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
                      (Pharmacist AI)
                    </span>
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/30 text-[#D4AF37] text-[10px] font-bold">
                    CLINICAL
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-arabic">
                  {language === 'ar'
                    ? 'د. نورهان • صيدلانية واستشارية عناية بالبشرة والشعر'
                    : 'Dr. Nourhan • Skincare Pharmacist & Discovery Consultant'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
              <span>{language === 'ar' ? 'متصلة الآن' : 'Online'}</span>
            </div>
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
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>{language === 'ar' ? 'د. نورهان • خبيرة زوق الصيدلانية' : 'Dr. Nourhan • Skincare Pharmacist'}</span>
                    </div>
                  )}
                  <p className="font-arabic whitespace-pre-line text-[12px]">{msg.text}</p>

                  {/* ACTIVE INGREDIENT HIGHLIGHT CARD (Pharmacist Prescription) */}
                  {msg.activeIngredientCard && (
                    <div className="mt-3 p-3.5 rounded-2xl bg-gradient-to-br from-[#121B3A] to-[#0A1024] border-2 border-[#D4AF37]/60 shadow-xl text-left">
                      <div className="flex items-center justify-between pb-2 border-b border-[#D4AF37]/30 mb-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] flex items-center justify-center font-bold">
                            <Pill className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                              {language === 'ar' ? 'المادة الفعالة الموصى بها طبياً' : 'Prescribed Active Ingredient'}
                            </span>
                            <h4 className="text-sm font-bold text-[#F3E5AB]">
                              {language === 'ar'
                                ? msg.activeIngredientCard.nameAr
                                : msg.activeIngredientCard.nameEn}
                            </h4>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-mono">
                          CLINICAL GRADE
                        </span>
                      </div>

                      <div className="space-y-2 text-[11px]">
                        <div>
                          <span className="font-bold text-[#D4AF37] block font-arabic mb-0.5">
                            {language === 'ar' ? 'آلية العمل الدوائية في البشرة:' : 'Pharmacological Mechanism:'}
                          </span>
                          <p className="text-slate-200 font-arabic leading-relaxed">
                            {language === 'ar'
                              ? msg.activeIngredientCard.benefitAr
                              : msg.activeIngredientCard.benefitEn}
                          </p>
                        </div>

                        <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 font-arabic text-[10px]">
                          <strong>{language === 'ar' ? 'نصيحة الصيدلانية للاستخدام:' : 'Pharmacist Usage Tip:'} </strong>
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
