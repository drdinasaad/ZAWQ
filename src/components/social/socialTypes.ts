import {
  StorageLike,
  StorageScope,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  writeScopedJson,
} from '../../services/userStorage';

export type MainView =
  | 'discover'
  | 'search'
  | 'my-clubs'
  | 'notifications'
  | 'club-preview'
  | 'club-detail'
  | 'post-detail'
  | 'my-feed'
  | 'member-profile';

export interface ClubShelfProduct {
  id: string;
  productId?: string;
  name: string;
  brand: string;
  image: string;
  rating: number | null;
  reviewsCount: number | null;
  category: string;
  priceEgp: number | null;
}

export interface ClubChatMessage {
  id: string;
  curatedMemberId?: string;
  userName: string;
  userAvatar: string;
  isCurrentUser?: boolean;
  text: string;
  timestamp: string;
}

export interface ClubMemberSummary {
  id: string;
  curatedMemberId?: string;
  name: string;
  nameAr: string;
  handle: string;
  avatar: string;
  roleEn: string;
  roleAr: string;
  cityEn: string;
  cityAr: string;
}

export interface BeautyClub {
  id: string;
  nameEn: string;
  nameAr: string;
  category: 'Skincare' | 'Perfume' | 'Makeup' | 'Body';
  descEn: string;
  descAr: string;
  coverImage: string;
  avatarImage: string;
  membersCount: string;
  membersNumeric: number;
  isJoined?: boolean;
  isCreatedByMe?: boolean;
  chatMessages: ClubChatMessage[];
  shelfProducts: ClubShelfProduct[];
  featuredMembers: ClubMemberSummary[];
}

export interface ClubNotification {
  id: string;
  userName: string;
  userAvatar: string;
  titleEn: string;
  titleAr: string;
  subtextEn: string;
  subtextAr: string;
  category: 'clubs' | 'activity';
  timestamp: string;
  timestampAr: string;
  clubId?: string;
  postId?: string;
  unread?: boolean;
}

export interface SocialMemberProfile {
  uid?: string;
  isCurated?: boolean;
  key: string;
  name: string;
  nameAr: string;
  handle: string;
  avatar: string;
  cityEn: string;
  cityAr: string;
  skinTypeEn: string;
  skinTypeAr: string;
  bioEn: string;
  bioAr: string;
  isVerified: boolean;
  followersBase: number;
  followingBase: number;
  publicLibrarySlug?: string;
}

export const CURATED_SOCIAL_MEMBERS: Record<string, SocialMemberProfile> = {
  'mona ahmed': {
    uid: 'curated-mona-ahmed',
    isCurated: true,
    key: 'mona ahmed',
    name: 'Mona Ahmed',
    nameAr: 'منى أحمد',
    handle: '@mona_barrier',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
    cityEn: 'Cairo, Egypt',
    cityAr: 'القاهرة، مصر',
    skinTypeEn: 'Sensitive Skin · Barrier Care',
    skinTypeAr: 'بشرة حساسة · ترميم الحاجز',
    bioEn: 'Documenting gentle barrier-repair routines, soothing cica staples, and fragrance-free essentials in Cairo.',
    bioAr: 'أوثّق تجاربي مع مستحضرات ترميم حاجز البشرة والتركيبات اللطيفة الخالية من العطور في القاهرة.',
    isVerified: true,
    followersBase: 1240,
    followingBase: 185,
    publicLibrarySlug: 'dina',
  },
  'sama karim': {
    uid: 'curated-sama-karim',
    isCurated: true,
    key: 'sama karim',
    name: 'Sama Karim',
    nameAr: 'سما كريم',
    handle: '@sama_glow',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&auto=format&fit=crop&q=80',
    cityEn: 'Alexandria, Egypt',
    cityAr: 'الإسكندرية، مصر',
    skinTypeEn: 'Oily / Combination · Brightening',
    skinTypeAr: 'بشرة دهنية / مختلطة · نضارة وتفتيح',
    bioEn: 'Testing lightweight serums, niacinamide formulas, and humid-weather sunscreens without clogged pores.',
    bioAr: 'أختبر السيرومات الخفيفة وتركيبات النياسيناميد وواقيات الشمس المناسبة لأجواء الرطوبة دون انسداد المسام.',
    isVerified: true,
    followersBase: 980,
    followingBase: 214,
    publicLibrarySlug: 'sarah_a',
  },
  'nour el-din': {
    uid: 'curated-nour-eldin',
    isCurated: true,
    key: 'nour el-din',
    name: 'Nour El-Din',
    nameAr: 'نور الدين',
    handle: '@nour_scents',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
    cityEn: 'Giza, Egypt',
    cityAr: 'الجيزة، مصر',
    skinTypeEn: 'Fragrance Collector · Gourmand & Oud',
    skinTypeAr: 'هاوي عطور · العطور الدافئة والعود',
    bioEn: 'Exploring Middle Eastern gourmands, amber layers, and niche fragrance longevity in warm and cool seasons.',
    bioAr: 'أستكشف العطور الشرقية والغورماند والعنبر وأشارك مراجعات الثبات والفوحان طوال العام.',
    isVerified: true,
    followersBase: 1520,
    followingBase: 140,
  },
  'heba adel': {
    uid: 'curated-heba-adel',
    isCurated: true,
    key: 'heba adel',
    name: 'Heba Adel',
    nameAr: 'هبة عادل',
    handle: '@heba_clean',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=200&auto=format&fit=crop&q=80',
    cityEn: 'Cairo, Egypt',
    cityAr: 'القاهرة، مصر',
    skinTypeEn: 'Dry Skin · Hydration',
    skinTypeAr: 'بشرة جافة · ترطيب عميق',
    bioEn: 'Focused on hyaluronic layering, ceramide creams, and calming active ingredients.',
    bioAr: 'مهتمة بطبقات الترطيب بالهيالورونيك وكريمات السيراميد واستخدام المواد الفعالة بأمان.',
    isVerified: true,
    followersBase: 640,
    followingBase: 192,
  },
  'rana salah': {
    uid: 'curated-rana-salah',
    isCurated: true,
    key: 'rana salah',
    name: 'Rana Salah',
    nameAr: 'رنا صلاح',
    handle: '@ranasalah_glow',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80',
    cityEn: 'Mansoura, Egypt',
    cityAr: 'المنصورة، مصر',
    skinTypeEn: 'Combination Skin · Routine Curator',
    skinTypeAr: 'بشرة مختلطة · تنسيق الروتين',
    bioEn: 'Sharing honest mini-sample impressions before committing to full-size bottles.',
    bioAr: 'أشارك انطباعاتي الصادقة عن العينات قبل شراء العبوات الكاملة.',
    isVerified: false,
    followersBase: 410,
    followingBase: 165,
  },
  'dr. salma': {
    uid: 'curated-dr-salma',
    isCurated: true,
    key: 'dr. salma',
    name: 'Dr. Salma',
    nameAr: 'د. سلمى',
    handle: '@dr_salma_derm',
    avatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=200&auto=format&fit=crop&q=80',
    cityEn: 'Cairo, Egypt',
    cityAr: 'القاهرة، مصر',
    skinTypeEn: 'Dermatology Advisor',
    skinTypeAr: 'استشارية جلدية',
    bioEn: 'Evidence-based dermatology tips on active pairing, retinoid buffering, and barrier safety.',
    bioAr: 'نصائح جلدية مبنية على الأدلة العلمية حول دمج المكونات الفعالة وحماية حاجز البشرة.',
    isVerified: true,
    followersBase: 3890,
    followingBase: 94,
    publicLibrarySlug: 'dr_yasmine',
  },
};

export const CURATED_SOCIAL_MEMBERS_BY_UID: Record<string, SocialMemberProfile> = Object.values(
  CURATED_SOCIAL_MEMBERS
).reduce<Record<string, SocialMemberProfile>>((acc, member) => {
  if (member.uid) {
    acc[member.uid] = member;
  }
  return acc;
}, {});

export const FRIENDS_STRIP_LIST = [
  {
    id: 'mona ahmed',
    curatedMemberId: 'curated-mona-ahmed',
    shortNameEn: 'Mona',
    shortNameAr: 'منى',
    fullName: 'Mona Ahmed',
    avatar: CURATED_SOCIAL_MEMBERS['mona ahmed'].avatar,
    hasRecentPost: true,
  },
  {
    id: 'sama karim',
    curatedMemberId: 'curated-sama-karim',
    shortNameEn: 'Sama',
    shortNameAr: 'سما',
    fullName: 'Sama Karim',
    avatar: CURATED_SOCIAL_MEMBERS['sama karim'].avatar,
    hasRecentPost: true,
  },
  {
    id: 'nour el-din',
    curatedMemberId: 'curated-nour-eldin',
    shortNameEn: 'Nour',
    shortNameAr: 'نور',
    fullName: 'Nour El-Din',
    avatar: CURATED_SOCIAL_MEMBERS['nour el-din'].avatar,
    hasRecentPost: true,
  },
  {
    id: 'heba adel',
    curatedMemberId: 'curated-heba-adel',
    shortNameEn: 'Heba',
    shortNameAr: 'هبة',
    fullName: 'Heba Adel',
    avatar: CURATED_SOCIAL_MEMBERS['heba adel'].avatar,
    hasRecentPost: false,
  },
  {
    id: 'rana salah',
    curatedMemberId: 'curated-rana-salah',
    shortNameEn: 'Rana',
    shortNameAr: 'رنا',
    fullName: 'Rana Salah',
    avatar: CURATED_SOCIAL_MEMBERS['rana salah'].avatar,
    hasRecentPost: false,
  },
];

export const INITIAL_CLUBS: BeautyClub[] = [
  {
    id: 'club-perfume',
    nameEn: 'Eastern Perfume Lovers',
    nameAr: 'عشاق العطور الشرقية',
    category: 'Perfume',
    descEn: 'A community for everyone who loves perfumes. Share your favorites, get honest reviews, and discover new scents together.',
    descAr: 'مجتمع لكل محبي العطور الشرقية والنيش في مصر. شاركي عطورك المفضلة وتجاربك واكتشفي روائح جديدة سوياً.',
    coverImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=200&auto=format&fit=crop&q=80',
    membersCount: '4.8K',
    membersNumeric: 4820,
    isJoined: true,
    isCreatedByMe: false,
    featuredMembers: [
      {
        id: 'm1',
        curatedMemberId: 'curated-nour-eldin',
        name: 'Nour El-Din',
        nameAr: 'نور الدين',
        handle: '@nour_scents',
        avatar: CURATED_SOCIAL_MEMBERS['nour el-din'].avatar,
        roleEn: 'Host · Scent Curator',
        roleAr: 'منسق النادي',
        cityEn: 'Giza',
        cityAr: 'الجيزة',
      },
      {
        id: 'm2',
        curatedMemberId: 'curated-rana-salah',
        name: 'Rana Salah',
        nameAr: 'رنا صلاح',
        handle: '@ranasalah_glow',
        avatar: CURATED_SOCIAL_MEMBERS['rana salah'].avatar,
        roleEn: 'Active Reviewer',
        roleAr: 'عضوة نشطة',
        cityEn: 'Mansoura',
        cityAr: 'المنصورة',
      },
      {
        id: 'm3',
        curatedMemberId: 'curated-mona-ahmed',
        name: 'Mona Ahmed',
        nameAr: 'منى أحمد',
        handle: '@mona_barrier',
        avatar: CURATED_SOCIAL_MEMBERS['mona ahmed'].avatar,
        roleEn: 'Member',
        roleAr: 'عضوة',
        cityEn: 'Cairo',
        cityAr: 'القاهرة',
      },
    ],
    chatMessages: [
      {
        id: 'cm1',
        curatedMemberId: 'curated-rana-salah',
        userName: 'Rana Salah',
        userAvatar: CURATED_SOCIAL_MEMBERS['rana salah'].avatar,
        text: 'مبسوطة إني لقيت النادي ده! حد جرب عطر Khamrah أو بدائل الفانيلا الدافئة في الصيف؟',
        timestamp: '10:24 AM',
      },
      {
        id: 'cm2',
        userName: 'You',
        userAvatar: '',
        isCurrentUser: true,
        text: 'أيوة جربته! ثباته ممتاز جداً بالليل، ولو عايزة حاجة أخف للنهار رشحيلي اختياراتك.',
        timestamp: '10:28 AM',
      },
      {
        id: 'cm3',
        curatedMemberId: 'curated-nour-eldin',
        userName: 'Nour El-Din',
        userAvatar: CURATED_SOCIAL_MEMBERS['nour el-din'].avatar,
        text: 'للنهار جربوا Lattafa Yara Candy أو عطور المسك الأبيض، فوحانها لطيف ومش تقيل.',
        timestamp: '10:32 AM',
      },
    ],
    shelfProducts: [
      {
        id: 'sp1',
        productId: 'lattafa-khamrah',
        name: 'Khamrah Eau de Parfum',
        brand: 'Lattafa',
        image: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=500&auto=format&fit=crop&q=80',
        rating: 4.8,
        reviewsCount: 320,
        category: 'Perfume',
        priceEgp: 1350,
      },
      {
        id: 'sp2',
        productId: 'lattafa-yara',
        name: 'Yara Eau de Parfum',
        brand: 'Lattafa',
        image: 'https://images.unsplash.com/photo-1547887537-6158d64c35b3?w=500&auto=format&fit=crop&q=80',
        rating: 4.6,
        reviewsCount: 196,
        category: 'Perfume',
        priceEgp: 950,
      },
    ],
  },
  {
    id: 'club-skincare',
    nameEn: 'Skincare Routine Club',
    nameAr: 'نادي روتين العناية بالبشرة',
    category: 'Skincare',
    descEn: 'Dermatologist tips, ingredient deep-dives, and real Egyptian weather routines.',
    descAr: 'نصائح أطباء الجلد وتحليل المواد الفعالة وروتينات تناسب أجواء وطقس مصر.',
    coverImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80',
    membersCount: '6.2K',
    membersNumeric: 6210,
    isJoined: true,
    isCreatedByMe: false,
    featuredMembers: [
      {
        id: 'sm1',
        curatedMemberId: 'curated-dr-salma',
        name: 'Dr. Salma',
        nameAr: 'د. سلمى',
        handle: '@dr_salma_derm',
        avatar: CURATED_SOCIAL_MEMBERS['dr. salma'].avatar,
        roleEn: 'Dermatology Lead',
        roleAr: 'مشرفة علمية',
        cityEn: 'Cairo',
        cityAr: 'القاهرة',
      },
      {
        id: 'sm2',
        curatedMemberId: 'curated-sama-karim',
        name: 'Sama Karim',
        nameAr: 'سما كريم',
        handle: '@sama_glow',
        avatar: CURATED_SOCIAL_MEMBERS['sama karim'].avatar,
        roleEn: 'Active Reviewer',
        roleAr: 'عضوة نشطة',
        cityEn: 'Alexandria',
        cityAr: 'الإسكندرية',
      },
    ],
    chatMessages: [
      {
        id: 'sc1',
        curatedMemberId: 'curated-dr-salma',
        userName: 'Dr. Salma',
        userAvatar: CURATED_SOCIAL_MEMBERS['dr. salma'].avatar,
        text: 'دائماً ابدأوا باختبار التحسس على مساحة صغيرة قبل إدخال مكونات نشطة جديدة في الروتين.',
        timestamp: '11:00 AM',
      },
      {
        id: 'sc2',
        curatedMemberId: 'curated-sama-karim',
        userName: 'Sama Karim',
        userAvatar: CURATED_SOCIAL_MEMBERS['sama karim'].avatar,
        text: 'بالضبط! أنا بدأت النياسيناميد يوم بعد يوم الأول وبشرتي اتعودت عليه بدون أي احمرار.',
        timestamp: '11:08 AM',
      },
    ],
    shelfProducts: [
      {
        id: 'sp5',
        productId: 'ordinary-niacinamide',
        name: 'Niacinamide 10% + Zinc 1%',
        brand: 'The Ordinary',
        image: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=500&auto=format&fit=crop&q=80',
        rating: 4.8,
        reviewsCount: 412,
        category: 'Skincare',
        priceEgp: 480,
      },
      {
        id: 'sp6',
        productId: 'cosrx-snail-96',
        name: 'Advanced Snail 96 Mucin Power Essence',
        brand: 'COSRX',
        image: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=500&auto=format&fit=crop&q=80',
        rating: 4.9,
        reviewsCount: 520,
        category: 'Skincare',
        priceEgp: 950,
      },
    ],
  },
  {
    id: 'club-makeup',
    nameEn: 'Makeup & Dewy Finish',
    nameAr: 'عاشقات الماكياج والإطلالات',
    category: 'Makeup',
    descEn: 'Swatches, dupes, shade matching, and Egyptian summer-proof glam.',
    descAr: 'سواتشات، بدائل اقتصادية للبراندات العالمية، وماكياج مقاوم للحرارة والرطوبة.',
    coverImage: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=200&auto=format&fit=crop&q=80',
    membersCount: '3.9K',
    membersNumeric: 3940,
    isJoined: false,
    isCreatedByMe: false,
    featuredMembers: [
      {
        id: 'mm1',
        curatedMemberId: 'curated-heba-adel',
        name: 'Heba Adel',
        nameAr: 'هبة عادل',
        handle: '@heba_clean',
        avatar: CURATED_SOCIAL_MEMBERS['heba adel'].avatar,
        roleEn: 'Community Host',
        roleAr: 'منسقة النادي',
        cityEn: 'Cairo',
        cityAr: 'القاهرة',
      },
    ],
    chatMessages: [
      {
        id: 'mc1',
        curatedMemberId: 'curated-heba-adel',
        userName: 'Heba Adel',
        userAvatar: CURATED_SOCIAL_MEMBERS['heba adel'].avatar,
        text: 'مين جربت تينت الشفاه والخدود الثابت في الحر؟ شاركونا درجاتكم المفضلة!',
        timestamp: '09:15 AM',
      },
    ],
    shelfProducts: [],
  },
  {
    id: 'club-body',
    nameEn: 'Body Care & Glow',
    nameAr: 'العناية بالجسم والنعومة',
    category: 'Body',
    descEn: 'Body scrubs, gourmand body mists, post-shower oils, and glowing skin secrets.',
    descAr: 'مقشرات الجسم، معطرات الفانيلا والمسك، وزيوت النعومة بعد الشاور.',
    coverImage: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1608248597359-0a149a37704b?w=200&auto=format&fit=crop&q=80',
    membersCount: '2.7K',
    membersNumeric: 2710,
    isJoined: false,
    isCreatedByMe: false,
    featuredMembers: [],
    chatMessages: [],
    shelfProducts: [],
  },
  {
    id: 'club-sensitiveskin',
    nameEn: 'Sensitive Skin Support',
    nameAr: 'مجتمع البشرة الحساسة والوردية',
    category: 'Skincare',
    descEn: 'Barrier rescue, redness relief, and fragrance-free gentle routines.',
    descAr: 'ترميم الحاجز المتهتك، تهدئة الاحمرار، ومستحضرات لطيفة خالية من العطور.',
    coverImage: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=900&auto=format&fit=crop&q=80',
    avatarImage: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=200&auto=format&fit=crop&q=80',
    membersCount: '1.8K',
    membersNumeric: 1850,
    isJoined: false,
    isCreatedByMe: false,
    featuredMembers: [
      {
        id: 'ssm1',
        curatedMemberId: 'curated-mona-ahmed',
        name: 'Mona Ahmed',
        nameAr: 'منى أحمد',
        handle: '@mona_barrier',
        avatar: CURATED_SOCIAL_MEMBERS['mona ahmed'].avatar,
        roleEn: 'Host · Barrier Tester',
        roleAr: 'منسقة النادي',
        cityEn: 'Cairo',
        cityAr: 'القاهرة',
      },
    ],
    chatMessages: [
      {
        id: 'ssc1',
        curatedMemberId: 'curated-mona-ahmed',
        userName: 'Mona Ahmed',
        userAvatar: CURATED_SOCIAL_MEMBERS['mona ahmed'].avatar,
        text: 'أهلاً بيكم في مساحة البشرة الحساسة. شاركوا المنتجات اللي هدّت الاحمرار من غير تحسس.',
        timestamp: 'Yesterday',
      },
    ],
    shelfProducts: [
      {
        id: 'sp-cica',
        productId: 'lrp-cicaplast-baume',
        name: 'Cicaplast Baume B5+',
        brand: 'La Roche-Posay',
        image: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80',
        rating: 4.9,
        reviewsCount: 640,
        category: 'Skincare',
        priceEgp: 620,
      },
    ],
  },
];

export const INITIAL_NOTIFICATIONS: ClubNotification[] = [
  {
    id: 'notif-1',
    userName: 'Mona Ahmed',
    userAvatar: CURATED_SOCIAL_MEMBERS['mona ahmed'].avatar,
    titleEn: 'Mona Ahmed shared a barrier repair update',
    titleAr: 'شاركت منى أحمد تجربة لترميم حاجز البشرة',
    subtextEn: 'Cicaplast Baume B5+ · Skincare Routine Club',
    subtextAr: 'سيكابلاست بوم B5+ · نادي روتين العناية بالبشرة',
    category: 'clubs',
    timestamp: '2h ago',
    timestampAr: 'منذ ساعتين',
    clubId: 'club-skincare',
    postId: 'post-1',
    unread: true,
  },
  {
    id: 'notif-2',
    userName: 'Sama Karim',
    userAvatar: CURATED_SOCIAL_MEMBERS['sama karim'].avatar,
    titleEn: 'Sama Karim commented on a niacinamide review',
    titleAr: 'علّقت سما كريم على مراجعة النياسيناميد',
    subtextEn: '"Starting slowly every other night protects your barrier."',
    subtextAr: '"البدء تدريجياً يوم بعد يوم يحمي حاجز البشرة."',
    category: 'activity',
    timestamp: '3h ago',
    timestampAr: 'منذ 3 ساعات',
    postId: 'post-2',
    unread: true,
  },
  {
    id: 'notif-3',
    userName: 'Nour El-Din',
    userAvatar: CURATED_SOCIAL_MEMBERS['nour el-din'].avatar,
    titleEn: 'New scent discussion in Eastern Perfume Lovers',
    titleAr: 'نقاش جديد في نادي عشاق العطور الشرقية',
    subtextEn: 'Khamrah Eau de Parfum · Shared Shelf',
    subtextAr: 'عطر خمرة لطافة · الرف المشترك',
    category: 'clubs',
    timestamp: '5h ago',
    timestampAr: 'منذ 5 ساعات',
    clubId: 'club-perfume',
    postId: 'post-3',
    unread: false,
  },
];

const SOCIAL_PREFS_KEY = 'zawq_social_prefs_v1';

export interface SocialUserState {
  followedAuthors: string[];
  joinedClubIds: string[];
  customClubs: BeautyClub[];
  clubMessagesMap: Record<string, ClubChatMessage[]>;
  clubShelvesMap: Record<string, ClubShelfProduct[]>;
  readNotificationIds: string[];
  customBio?: string;
}

const DEFAULT_SOCIAL_STATE: SocialUserState = {
  followedAuthors: ['sama karim'],
  joinedClubIds: ['club-perfume', 'club-skincare'],
  customClubs: [],
  clubMessagesMap: {},
  clubShelvesMap: {},
  readNotificationIds: ['notif-3'],
  customBio: '',
};

export function normalizeAuthorKey(name?: string | null): string {
  return (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function loadSocialUserState(
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): SocialUserState {
  const parsed = readScopedJson<Partial<SocialUserState> | null>(
    scope,
    SOCIAL_PREFS_KEY,
    null,
    storage
  );
  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_SOCIAL_STATE };
  }
  return {
    followedAuthors: Array.isArray(parsed.followedAuthors)
      ? parsed.followedAuthors
      : DEFAULT_SOCIAL_STATE.followedAuthors,
    joinedClubIds: Array.isArray(parsed.joinedClubIds)
      ? parsed.joinedClubIds
      : DEFAULT_SOCIAL_STATE.joinedClubIds,
    customClubs: Array.isArray(parsed.customClubs) ? parsed.customClubs : [],
    clubMessagesMap:
      parsed.clubMessagesMap && typeof parsed.clubMessagesMap === 'object'
        ? parsed.clubMessagesMap
        : {},
    clubShelvesMap:
      parsed.clubShelvesMap && typeof parsed.clubShelvesMap === 'object'
        ? parsed.clubShelvesMap
        : {},
    readNotificationIds: Array.isArray(parsed.readNotificationIds)
      ? parsed.readNotificationIds
      : DEFAULT_SOCIAL_STATE.readNotificationIds,
    customBio: typeof parsed.customBio === 'string' ? parsed.customBio : '',
  };
}

export function saveSocialUserState(
  state: SocialUserState,
  scope: StorageScope = getActiveStorageScope(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  writeScopedJson(scope, SOCIAL_PREFS_KEY, state, storage);
}

export function resolveMemberProfile(
  authorName: string,
  fallbackAvatar?: string,
  fallbackCity?: string,
  fallbackTag?: string,
  isVerified?: boolean,
  authorUid?: string
): SocialMemberProfile {
  const key = normalizeAuthorKey(authorName);
  const cleanUid = typeof authorUid === 'string' && authorUid.trim() ? authorUid.trim() : undefined;

  if (cleanUid) {
    const curatedByUid = CURATED_SOCIAL_MEMBERS_BY_UID[cleanUid];
    if (curatedByUid) {
      if (isVerified === false && curatedByUid.isVerified) {
        return { ...curatedByUid, isVerified: false };
      }
      return curatedByUid;
    }

    // Authenticated / external UID: NEVER map to a curated persona by display name collision.
    return {
      uid: cleanUid,
      isCurated: false,
      key: cleanUid,
      name: authorName || 'Zawq Member',
      nameAr: authorName || 'عضوة ذوق',
      handle: `@${(authorName || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'member'}`,
      avatar: fallbackAvatar || '',
      cityEn: fallbackCity || 'Cairo, Egypt',
      cityAr: fallbackCity || 'القاهرة، مصر',
      skinTypeEn: fallbackTag || 'Beauty Community Member',
      skinTypeAr: fallbackTag || 'عضوة في مجتمع ذوق',
      bioEn: 'Sharing authentic product impressions and personal routine notes on Zawq.',
      bioAr: 'أشارك تجاربي الشخصية وملاحظاتي الصادقة حول مستحضرات التجميل على منصة ذوق.',
      isVerified: Boolean(isVerified),
      followersBase: 48,
      followingBase: 32,
    };
  }

  const curated = CURATED_SOCIAL_MEMBERS[key];
  if (curated && isVerified !== false) return curated;
  return {
    isCurated: false,
    key,
    name: authorName || 'Zawq Member',
    nameAr: authorName || 'عضوة ذوق',
    handle: `@${(authorName || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'member'}`,
    avatar: fallbackAvatar || '',
    cityEn: fallbackCity || 'Cairo, Egypt',
    cityAr: fallbackCity || 'القاهرة، مصر',
    skinTypeEn: fallbackTag || 'Beauty Community Member',
    skinTypeAr: fallbackTag || 'عضوة في مجتمع ذوق',
    bioEn: 'Sharing authentic product impressions and personal routine notes on Zawq.',
    bioAr: 'أشارك تجاربي الشخصية وملاحظاتي الصادقة حول مستحضرات التجميل على منصة ذوق.',
    isVerified: Boolean(isVerified),
    followersBase: 48,
    followingBase: 32,
  };
}
