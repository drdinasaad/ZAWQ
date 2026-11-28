import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Camera,
  History,
  Info,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { TasteDNAProfile } from '../services/tasteDnaService';
import { sanitizeImageUrl } from '../services/catalogSanitizer';
import {
  ActiveConflictNotice,
  analyzeActiveConflicts,
  getMedicalRedFlagNotice,
  hasMedicalRedFlags,
} from '../services/ingredientRules';
import { generateAdvisorReply } from '../services/beautyAdvisorEngine';
import {
  AdvisorRecommendation,
  AdvisorSource,
  detectTextLanguage,
  FallbackReason,
  PendingClarificationType,
  ShelfScanContext,
} from '../shared/advisorConstants';
import { BathroomShelfScanner, ShelfScanResult } from './BathroomShelfScanner';
import { useAuth } from '../contexts/AuthContext';
import { postAuthenticatedJson } from '../services/apiClient';
import {
  StorageScope,
  USER_SCOPED_KEYS,
  StorageLike,
  getActiveStorageScope,
  getDefaultStorage,
  readScopedJson,
  removeScopedKey,
  resolveUserScope,
  writeScopedJson,
} from '../services/userStorage';
import {
  findProductByIdOrAlias,
  isProductIdInListOrAlias,
  resolveCanonicalProductId,
} from '../services/productIdentity';

export type SkinConcernType = 'acne' | 'pigmentation' | 'hairloss' | 'dryness';

interface AIAgentScreenProps {
  products: Product[];
  onBack: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  onUpdateRank?: (productId: string, status: ProductStatus) => void;
  onOpenProductDetail?: (product: Product) => void;
  onNavigateToLibrary?: () => void;
  tasteDna?: TasteDNAProfile;
  ownedProductIds?: string[];
  onMarkProductOwned?: (productId: string) => void;
  onOpenAuth?: () => void;
  authModalOpen?: boolean;
}

export interface AdvisorMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  timestamp: string;
  topic?: string;
  needsClarification?: boolean;
  pendingClarification?: PendingClarificationType;
  source?: AdvisorSource;
  fallbackReason?: FallbackReason;
  recommendations?: AdvisorRecommendation[];
  conflictNotices?: ActiveConflictNotice[];
  redFlag?: boolean;
  redFlagTitle?: string;
  shelfScanSummary?: {
    detectedCount: number;
    itemsLabel: string;
    gapsCount: number;
  };
}

export interface SavedConsultationSession {
  id: string;
  title: string;
  createdAt: string;
  messages: AdvisorMessage[];
}

export interface LegacySkinPlan {
  id: string;
  createdAt: string;
  concern: string;
  summary: string;
  amSteps?: string[];
  pmSteps?: string[];
  recommendedProducts?: Product[];
}

export interface ScopedState<T> {
  scope: StorageScope;
  data: T;
}

const ADVISOR_SESSIONS_KEY = USER_SCOPED_KEYS.ADVISOR_SESSIONS;

const WELCOME_MESSAGE_AR = `أهلاً بيكي! 🌸
أنا خبيرة زوق، مساعدتك في فهم احتياجات بشرتك وشعرك واختيار المكونات والمنتجات المناسبة.

احكيلي إيه اللي شاغل بالك، حتى لو مش عارفة اسم المشكلة. هنفهمها سوا خطوة بخطوة.`;

const WELCOME_MESSAGE_EN = `Welcome! 🌸
I am your Zawq Beauty Advisor—here to help you understand your skin and hair needs and choose suitable ingredients and care.

Tell me what's on your mind in your own words, even if you don't know the exact name of the issue. We'll figure it out together step by step.`;

export function createWelcomeMessage(language: 'en' | 'ar'): AdvisorMessage {
  return {
    id: 'msg-welcome',
    role: 'assistant',
    text: language === 'ar' ? WELCOME_MESSAGE_AR : WELCOME_MESSAGE_EN,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export function loadLegacyPlansForScope(_scope: StorageScope): LegacySkinPlan[] {
  // Unscoped legacy Skin Assistant records are never auto-loaded in Guest or UID scopes.
  // Authenticated owners recover them strictly via review-gated migration into scoped sessions.
  return [];
}

export function resolveScopedValue<T>(
  state: ScopedState<T>,
  activeScope: StorageScope,
  fallback: () => T
): T {
  return state.scope === activeScope ? state.data : fallback();
}

export function buildSavedSessionFromMessages(
  msgsToSave: AdvisorMessage[],
  nowIso: string = new Date().toISOString()
): SavedConsultationSession | null {
  const userMsgs = msgsToSave.filter((m) => m.role === 'user');
  if (userMsgs.length === 0) return null;

  const firstUserText = userMsgs[0].text;
  const sessionId = `session-${userMsgs[0].id}`;
  return {
    id: sessionId,
    title: firstUserText.slice(0, 64),
    createdAt: nowIso,
    messages: msgsToSave,
  };
}

export function saveConversationForScope(params: {
  msgsToSave: AdvisorMessage[];
  targetScope: StorageScope;
  currentActiveScope: StorageScope;
  existingSessions?: SavedConsultationSession[];
  storage?: StorageLike | null;
}): { saved: boolean; nextSessions?: SavedConsultationSession[] } {
  if (params.currentActiveScope !== params.targetScope) {
    return { saved: false };
  }
  const updatedSession = buildSavedSessionFromMessages(params.msgsToSave);
  if (!updatedSession) {
    return { saved: false };
  }
  const storage = params.storage !== undefined ? params.storage : getDefaultStorage();
  const baseSessions =
    params.existingSessions ??
    (() => {
      const parsed = readScopedJson<SavedConsultationSession[] | null>(
        params.targetScope,
        ADVISOR_SESSIONS_KEY,
        null,
        storage
      );
      return Array.isArray(parsed) ? parsed : [];
    })();
  const filtered = baseSessions.filter((s) => s.id !== updatedSession.id);
  const nextSessions = [updatedSession, ...filtered].slice(0, 15);
  writeScopedJson(params.targetScope, ADVISOR_SESSIONS_KEY, nextSessions, storage);
  return { saved: true, nextSessions };
}

const CONVERSATION_STARTERS = [
  {
    id: 'acne',
    ar: 'حب الشباب والمسام',
    en: 'Acne & Pores',
    promptAr: 'عندي حبوب في وشي ومسام واضحة',
    promptEn: 'I have breakouts and visible pores',
  },
  {
    id: 'pigmentation',
    ar: 'التصبغات والبقع',
    en: 'Pigmentation & Spots',
    promptAr: 'عندي تصبغات وبقع داكنة في بشرتي',
    promptEn: 'I want help with dark spots and uneven skin tone',
  },
  {
    id: 'dryness',
    ar: 'الجفاف وحاجز البشرة',
    en: 'Dryness & Skin Barrier',
    promptAr: 'بشرتي جافة ومشدودة وحابة أدعم حاجز البشرة',
    promptEn: 'My skin feels dry and tight and needs barrier care',
  },
  {
    id: 'hair',
    ar: 'الشعر وفروة الرأس',
    en: 'Hair & Scalp',
    promptAr: 'محتاجة مساعدة في العناية بالشعر وفروة الرأس',
    promptEn: 'I need guidance for my hair and scalp routine',
  },
];

export const AIAgentScreen: React.FC<AIAgentScreenProps> = ({
  products,
  onBack,
  language,
  theme,
  onUpdateRank,
  onOpenProductDetail,
  tasteDna,
  ownedProductIds = [],
  onMarkProductOwned,
  onOpenAuth,
  authModalOpen = false,
}) => {
  const { firebaseUser, isAuthenticated } = useAuth();
  const activeScope: StorageScope = resolveUserScope(firebaseUser?.uid);
  const activeScopeRef = useRef<StorageScope>(activeScope);
  const prevScopeRef = useRef<StorageScope>(activeScope);
  activeScopeRef.current = activeScope;

  const isDark = theme === 'dark';
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const loadSessionsForScope = (scope: StorageScope): SavedConsultationSession[] => {
    const parsed = readScopedJson<SavedConsultationSession[] | null>(
      scope,
      ADVISOR_SESSIONS_KEY,
      null
    );
    return Array.isArray(parsed) ? parsed : [];
  };

  const [messagesState, setMessagesState] = useState<ScopedState<AdvisorMessage[]>>(() => ({
    scope: activeScope,
    data: [createWelcomeMessage(language)],
  }));
  const messages = resolveScopedValue(messagesState, activeScope, () => [
    createWelcomeMessage(language),
  ]);

  const setScopedMessages = (
    next: AdvisorMessage[] | ((prev: AdvisorMessage[]) => AdvisorMessage[]),
    targetScope: StorageScope = activeScopeRef.current
  ) => {
    if (activeScopeRef.current !== targetScope) return;
    setMessagesState((prev) => {
      const base =
        prev.scope === targetScope ? prev.data : [createWelcomeMessage(language)];
      const resolved = typeof next === 'function' ? next(base) : next;
      return { scope: targetScope, data: resolved };
    });
  };

  const [inputTextState, setInputTextState] = useState<ScopedState<string>>(() => ({
    scope: activeScope,
    data: '',
  }));
  const inputText = resolveScopedValue(inputTextState, activeScope, () => '');
  const setInputText = (val: string) => {
    setInputTextState({ scope: activeScopeRef.current, data: val });
  };

  const [isLoading, setIsLoading] = useState(false);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [fallbackReason, setFallbackReason] = useState<FallbackReason>(null);

  const [showScannerModal, setShowScannerModal] = useState(false);
  const pendingScannerAfterAuthRef = useRef(false);
  const prevAuthModalOpenRef = useRef(authModalOpen);
  const [lastShelfScanState, setLastShelfScanState] = useState<
    ScopedState<ShelfScanContext | null>
  >(() => ({
    scope: activeScope,
    data: null,
  }));
  const lastShelfScan = resolveScopedValue(lastShelfScanState, activeScope, () => null);
  const setLastShelfScan = (scan: ShelfScanContext | null, targetScope = activeScopeRef.current) => {
    if (activeScopeRef.current !== targetScope) return;
    setLastShelfScanState({ scope: targetScope, data: scan });
  };

  const [savedProductIdsState, setSavedProductIdsState] = useState<ScopedState<string[]>>(() => ({
    scope: activeScope,
    data: [],
  }));
  const savedProductIds = resolveScopedValue(savedProductIdsState, activeScope, () => []);
  const setSavedProductIds = (
    updater: string[] | ((prev: string[]) => string[]),
    targetScope: StorageScope = activeScopeRef.current
  ) => {
    if (activeScopeRef.current !== targetScope) return;
    setSavedProductIdsState((prev) => {
      const base = prev.scope === targetScope ? prev.data : [];
      return {
        scope: targetScope,
        data: typeof updater === 'function' ? updater(base) : updater,
      };
    });
  };

  const [showHistoryState, setShowHistoryState] = useState<ScopedState<boolean>>(() => ({
    scope: activeScope,
    data: false,
  }));
  const showHistory = resolveScopedValue(showHistoryState, activeScope, () => false);
  const setShowHistory = (val: boolean | ((prev: boolean) => boolean)) => {
    const scope = activeScopeRef.current;
    setShowHistoryState((prev) => {
      const base = prev.scope === scope ? prev.data : false;
      return { scope, data: typeof val === 'function' ? val(base) : val };
    });
  };

  const [sessionsState, setSessionsState] = useState<ScopedState<SavedConsultationSession[]>>(
    () => ({
      scope: activeScope,
      data: loadSessionsForScope(activeScope),
    })
  );
  const sessions = resolveScopedValue(sessionsState, activeScope, () =>
    loadSessionsForScope(activeScope)
  );

  const [legacyPlansState, setLegacyPlansState] = useState<ScopedState<LegacySkinPlan[]>>(() => ({
    scope: activeScope,
    data: loadLegacyPlansForScope(activeScope),
  }));
  const legacyPlans = resolveScopedValue(legacyPlansState, activeScope, () =>
    loadLegacyPlansForScope(activeScope)
  );

  // Synchronize effect-driven resets alongside synchronous scope guards whenever user logs out or switches accounts
  useEffect(() => {
    const prevScope = prevScopeRef.current;
    prevScopeRef.current = activeScope;

    setSessionsState({ scope: activeScope, data: loadSessionsForScope(activeScope) });
    setLegacyPlansState({ scope: activeScope, data: loadLegacyPlansForScope(activeScope) });

    // Preserve active unsaved guest conversation only when upgrading guest -> signed-in account
    setMessagesState((prev) => {
      const canCarryGuestChat =
        prevScope === 'guest' &&
        activeScope.startsWith('user:') &&
        prev.scope === 'guest' &&
        prev.data.length > 1;
      return {
        scope: activeScope,
        data: canCarryGuestChat ? prev.data : [createWelcomeMessage(language)],
      };
    });

    setLastShelfScanState({ scope: activeScope, data: null });
    setSavedProductIdsState({ scope: activeScope, data: [] });
    setShowHistoryState({ scope: activeScope, data: false });
    setInputTextState({ scope: activeScope, data: '' });
    setIsLoading(false);
  }, [activeScope]);

  // Resume scanner cleanly after guest completes sign-in; close scanner if user logs out
  useEffect(() => {
    if (isAuthenticated && pendingScannerAfterAuthRef.current) {
      pendingScannerAfterAuthRef.current = false;
      setShowScannerModal(true);
    } else if (!isAuthenticated && showScannerModal) {
      setShowScannerModal(false);
    }
  }, [isAuthenticated, showScannerModal]);

  // Clear pending scanner intent if user dismisses AuthModal without signing in
  useEffect(() => {
    const wasOpen = prevAuthModalOpenRef.current;
    prevAuthModalOpenRef.current = authModalOpen;
    if (wasOpen && !authModalOpen && !isAuthenticated) {
      pendingScannerAfterAuthRef.current = false;
    }
  }, [authModalOpen, isAuthenticated]);

  const handleOpenScanner = () => {
    if (!isAuthenticated) {
      pendingScannerAfterAuthRef.current = true;
      onOpenAuth?.();
      return;
    }
    setShowScannerModal(true);
  };

  // Update welcome bubble only if conversation has not started yet and UI language toggles
  useEffect(() => {
    const currentScope = activeScopeRef.current;
    setMessagesState((prev) => {
      const base =
        prev.scope === currentScope ? prev.data : [createWelcomeMessage(language)];
      if (base.length === 1 && base[0].id === 'msg-welcome') {
        return { scope: currentScope, data: [createWelcomeMessage(language)] };
      }
      return prev.scope === currentScope ? prev : { scope: currentScope, data: base };
    });
  }, [language]);

  // Verify public AI readiness status once ({ available, status } only)
  useEffect(() => {
    let active = true;
    fetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          const isReady = Boolean(data.available) && data.status !== 'unavailable';
          setAiConfigured(isReady);
          setFallbackReason(isReady ? null : 'unavailable');
        }
      })
      .catch(() => {
        if (active) {
          setAiConfigured(false);
          setFallbackReason('unavailable');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Scroll cleanly to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const persistSessions = (
    next: SavedConsultationSession[],
    targetScope: StorageScope = activeScopeRef.current
  ) => {
    if (activeScopeRef.current !== targetScope) return;
    setSessionsState({ scope: targetScope, data: next });
    writeScopedJson(targetScope, ADVISOR_SESSIONS_KEY, next);
  };

  const saveCurrentConversation = (
    msgsToSave: AdvisorMessage[],
    targetScope: StorageScope = activeScopeRef.current
  ) => {
    if (activeScopeRef.current !== targetScope) return;
    const existing =
      sessionsState.scope === targetScope ? sessionsState.data : loadSessionsForScope(targetScope);
    const result = saveConversationForScope({
      msgsToSave,
      targetScope,
      currentActiveScope: activeScopeRef.current,
      existingSessions: existing,
    });
    if (result.saved && result.nextSessions) {
      setSessionsState({ scope: targetScope, data: result.nextSessions });
    }
  };

  const handleClearHistory = () => {
    const targetScope = activeScopeRef.current;
    persistSessions([], targetScope);
    removeScopedKey(targetScope, ADVISOR_SESSIONS_KEY);
  };

  const handleStartNewChat = () => {
    const targetScope = activeScopeRef.current;
    if (messagesState.scope === targetScope) {
      saveCurrentConversation(messagesState.data, targetScope);
    }
    setScopedMessages([createWelcomeMessage(language)], targetScope);
    setLastShelfScan(null, targetScope);
    setShowHistory(false);
    setInputText('');
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isLoading) return;
    const callScope = activeScopeRef.current;
    const baseMessages =
      messagesState.scope === callScope
        ? messagesState.data
        : [createWelcomeMessage(language)];

    const userMsg: AdvisorMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...baseMessages, userMsg];
    setScopedMessages(nextMessages, callScope);
    setInputText('');
    setShowHistory(false);
    setIsLoading(true);

    const detectedLang = detectTextLanguage(text, language);

    // Local fast-path safety check before roundtrip
    if (hasMedicalRedFlags(text)) {
      const notice = getMedicalRedFlagNotice(detectedLang);
      const redFlagMsg: AdvisorMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: notice.message,
        redFlag: true,
        redFlagTitle: notice.title,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      const updated = [...nextMessages, redFlagMsg];
      setScopedMessages(updated, callScope);
      saveCurrentConversation(updated, callScope);
      setIsLoading(false);
      return;
    }

    try {
      const payloadMessages = nextMessages
        .filter((m) => m.id !== 'msg-welcome')
        .slice(-16)
        .map((m) => ({
          role: m.role,
          text: m.text,
          topic: m.topic,
          needsClarification: m.needsClarification,
          pendingClarification: m.pendingClarification,
          recommendedProductIds: m.recommendations?.map((r) => r.productId),
        }));

      if (!isAuthenticated) {
        const localReply = generateAdvisorReply({
          messages: payloadMessages,
          language,
          catalog: products,
          tasteDna,
          ownedProductIds,
          lastShelfScan,
        });
        const signInHint =
          language === 'ar'
            ? '\n\n(سجلي الدخول للاستفادة من تحليل الذكاء الاصطناعي المتقدم وحفظ توصياتكِ.)'
            : '\n\n(Sign in to unlock full AI Beauty Advisor enrichment and personalized shelf analysis.)';
        const assistantMsg: AdvisorMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: `${localReply.reply}${signInHint}`,
          topic: localReply.topic,
          needsClarification: localReply.needsClarification,
          pendingClarification: localReply.pendingClarification,
          source: 'advisor_engine',
          fallbackReason: null,
          recommendations: localReply.recommendedProducts,
          conflictNotices: localReply.conflictNotices,
          redFlag: localReply.redFlag,
          redFlagTitle: localReply.redFlagTitle,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        const updated = [...nextMessages, assistantMsg];
        setScopedMessages(updated, callScope);
        saveCurrentConversation(updated, callScope);
        return;
      }

      const apiRes = await postAuthenticatedJson<Record<string, any>>(
        '/api/ai/advisor',
        {
          messages: payloadMessages,
          language,
          tasteDna: tasteDna
            ? {
                skinType: tasteDna.skinType,
                skinConcerns: tasteDna.skinConcerns,
                avoidIngredients: tasteDna.avoidIngredients,
                budgetMaxEgp: tasteDna.budgetMaxEgp,
              }
            : undefined,
          ownedProductIds,
          lastShelfScan,
        },
        { language }
      );

      const data = apiRes.data;
      if (activeScopeRef.current !== callScope) return;

      if (apiRes.ok && data && typeof data.reply === 'string') {
        const respSource: AdvisorSource =
          data.source === 'gemini' || data.source === 'openrouter' || data.source === 'groq'
            ? data.source
            : 'advisor_engine';
        const respFallback: FallbackReason =
          data.fallbackReason === 'quota_exhausted' ||
          data.fallbackReason === 'timeout' ||
          data.fallbackReason === 'unavailable'
            ? data.fallbackReason
            : null;

        if (respSource === 'gemini' || respSource === 'openrouter' || respSource === 'groq') {
          setAiConfigured(true);
          setFallbackReason(null);
        } else if (!data.redFlag) {
          setAiConfigured(false);
          setFallbackReason(respFallback ?? 'unavailable');
        }

        const assistantMsg: AdvisorMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: data.reply,
          topic: typeof data.topic === 'string' ? data.topic : undefined,
          needsClarification: typeof data.needsClarification === 'boolean' ? data.needsClarification : undefined,
          pendingClarification: typeof data.pendingClarification === 'string' ? (data.pendingClarification as PendingClarificationType) : undefined,
          source: respSource,
          fallbackReason: respFallback,
          recommendations: Array.isArray(data.recommendedProducts) ? data.recommendedProducts : [],
          conflictNotices: Array.isArray(data.conflictNotices) ? data.conflictNotices : [],
          redFlag: Boolean(data.redFlag),
          redFlagTitle: typeof data.redFlagTitle === 'string' ? data.redFlagTitle : undefined,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        const updated = [...nextMessages, assistantMsg];
        setScopedMessages(updated, callScope);
        saveCurrentConversation(updated, callScope);
      } else {
        if (apiRes.authRequired) {
          onOpenAuth?.();
        }
        setAiConfigured(false);
        setFallbackReason('unavailable');
        // Fallback to local grounded conversational engine if endpoint unreachable
        const localReply = generateAdvisorReply({
          messages: payloadMessages,
          language,
          catalog: products,
          tasteDna,
          ownedProductIds,
          lastShelfScan,
        });
        const assistantMsg: AdvisorMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: localReply.reply,
          topic: localReply.topic,
          needsClarification: localReply.needsClarification,
          pendingClarification: localReply.pendingClarification,
          source: 'advisor_engine',
          fallbackReason: 'unavailable',
          recommendations: localReply.recommendedProducts,
          conflictNotices: localReply.conflictNotices,
          redFlag: localReply.redFlag,
          redFlagTitle: localReply.redFlagTitle,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        const updated = [...nextMessages, assistantMsg];
        setScopedMessages(updated, callScope);
        saveCurrentConversation(updated, callScope);
      }
    } catch {
      if (activeScopeRef.current !== callScope) return;
      setAiConfigured(false);
      setFallbackReason('unavailable');
      const payloadMessages = nextMessages
        .filter((m) => m.id !== 'msg-welcome')
        .slice(-16)
        .map((m) => ({
          role: m.role,
          text: m.text,
          topic: m.topic,
          needsClarification: m.needsClarification,
          pendingClarification: m.pendingClarification,
          recommendedProductIds: m.recommendations?.map((r) => r.productId),
        }));
      const localReply = generateAdvisorReply({
        messages: payloadMessages,
        language,
        catalog: products,
        tasteDna,
        ownedProductIds,
        lastShelfScan,
      });
      const assistantMsg: AdvisorMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: localReply.reply,
        topic: localReply.topic,
        needsClarification: localReply.needsClarification,
        pendingClarification: localReply.pendingClarification,
        source: 'advisor_engine',
        fallbackReason: 'unavailable',
        recommendations: localReply.recommendedProducts,
        conflictNotices: localReply.conflictNotices,
        redFlag: localReply.redFlag,
        redFlagTitle: localReply.redFlagTitle,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      const updated = [...nextMessages, assistantMsg];
      setScopedMessages(updated, callScope);
      saveCurrentConversation(updated, callScope);
    } finally {
      if (activeScopeRef.current === callScope) {
        setIsLoading(false);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(inputText);
  };

  const handleShelfScanIntoConversation = (result: ShelfScanResult, closeModal: boolean) => {
    const targetScope = activeScopeRef.current;
    const scanContext: ShelfScanContext = {
      detectedItems: result.detectedItems || [],
      routineGaps: result.routineGaps || [],
      diagnosisSummary: result.diagnosisSummary || '',
    };
    setLastShelfScan(scanContext, targetScope);

    const conflicts = analyzeActiveConflicts({
      items: (result.detectedItems || []).map((it) => ({
        name: `${it.brand} ${it.name}`,
        ingredients: it.activeIngredient ? [it.activeIngredient] : [],
      })),
      skinType: tasteDna?.skinType,
      avoidIngredients: tasteDna?.avoidIngredients,
    });

    const detectedNames = (result.detectedItems || [])
      .slice(0, 6)
      .map((it) => `${it.brand} ${it.name}`)
      .join(language === 'ar' ? '، ' : ', ');

    const matchedCatalogRecs: AdvisorRecommendation[] = (result.recommendedProductIds || [])
      .filter((id) => products.some((p) => p.id === id))
      .slice(0, 2)
      .map((id) => ({
        productId: id,
        rationale:
          language === 'ar'
            ? 'مقترح من الكتالوج لإكمال الفجوات المرصودة في روتينكِ.'
            : 'Suggested from the catalog to complement gaps observed on your shelf.',
      }));

    const summaryText =
      language === 'ar'
        ? `اطلعت على صورة رف منتجاتكِ (${result.detectedItems.length} منتجات مرصودة: ${
            detectedNames || 'غير محددة بوضوح'
          }).\n\n${result.diagnosisSummary}\n\nتنبيه شفافية: قد لا تكون بعض العبوات مقروءة بدقة 100% من الصورة—تقدري تسأليني الآن عن ترتيب استخدام المنتجات دي أو هل أي منتج منها يناسب بشرتكِ.`
        : `I reviewed your shelf photo (${result.detectedItems.length} items detected: ${
            detectedNames || 'unconfirmed labels'
          }).\n\n${result.diagnosisSummary}\n\nNote: Visual recognition may mark blurry labels with uncertainty—you can now ask me how to layer these items or whether a specific bottle fits your skin.`;

    const scanMsg: AdvisorMessage = {
      id: `scan-${Date.now()}`,
      role: 'assistant',
      text: summaryText,
      conflictNotices: conflicts,
      recommendations: matchedCatalogRecs,
      shelfScanSummary: {
        detectedCount: result.detectedItems.length,
        itemsLabel: detectedNames,
        gapsCount: (result.routineGaps || []).length,
      },
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const currentMsgs =
      messagesState.scope === targetScope
        ? messagesState.data
        : [createWelcomeMessage(language)];
    const updated = [...currentMsgs, scanMsg];
    setScopedMessages(updated, targetScope);
    saveCurrentConversation(updated, targetScope);

    if (closeModal) {
      setShowScannerModal(false);
    }
  };

  const handleSaveCatalogProduct = (productId: string) => {
    onUpdateRank?.(productId, 'wishlist');
    setSavedProductIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
  };

  const totalHistoryCount = sessions.length + legacyPlans.length;
  const hasStartedChat = messages.some((m) => m.role === 'user' || Boolean(m.shelfScanSummary));

  const statusText =
    aiConfigured === true
      ? language === 'ar'
        ? 'الذكاء الاصطناعي جاهز'
        : 'AI Connected'
      : language === 'ar'
      ? 'مستشارة زوق التفاعلية'
      : 'Cosmetic Advisor Ready';

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="w-full max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-6 animate-in fade-in duration-300"
    >
      {/* Top Minimal Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-4">
        <button
          type="button"
          onClick={onBack}
          className={`flex items-center gap-1.5 text-xs font-semibold py-1.5 px-2.5 rounded-lg transition-colors cursor-pointer ${
            isDark
              ? 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              : 'text-slate-700 hover:text-[#0A1128] hover:bg-slate-100'
          }`}
        >
          <ArrowLeft className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
          <span className="font-arabic">{language === 'ar' ? 'الرجوع للاستكشاف' : 'Back to Discovery'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {hasStartedChat && (
            <button
              type="button"
              onClick={handleStartNewChat}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer font-arabic ${
                isDark
                  ? 'border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 bg-[#0C142B]'
                  : 'border-[#E5E5DF] text-slate-700 hover:text-[#0A1128] hover:border-[#D4AF37] bg-white'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'استشارة جديدة' : 'New Consultation'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer font-arabic ${
              showHistory
                ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] font-bold'
                : isDark
                ? 'border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 bg-[#0C142B]'
                : 'border-[#E5E5DF] text-slate-700 hover:text-[#0A1128] hover:border-[#D4AF37] bg-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {language === 'ar' ? 'السجل' : 'History'} ({totalHistoryCount})
            </span>
          </button>
        </div>
      </div>

      {/* Unified Conversational Container */}
      <div
        className={`rounded-3xl border flex flex-col overflow-hidden transition-colors min-h-[640px] max-h-[82vh] ${
          isDark
            ? 'bg-[#070D1E] border-slate-800 shadow-2xl shadow-black/40'
            : 'bg-white border-[#E5E5DF] shadow-[0_8px_30px_rgba(10,17,40,0.06)]'
        }`}
      >
        {/* Minimalist Unified Header */}
        <div
          className={`px-4 sm:px-5 py-3.5 sm:py-4 border-b flex items-center justify-between gap-3 ${
            isDark ? 'border-slate-800/80 bg-[#0A1128]' : 'border-[#E5E5DF] bg-[#FAF9F5]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border ${
                isDark
                  ? 'bg-[#1C2541] border-[#D4AF37]/50 text-[#D4AF37]'
                  : 'bg-[#0A1128] border-[#D4AF37]/60 text-[#D4AF37]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1
                className={`text-base sm:text-lg font-bold font-serif-brand font-arabic truncate ${
                  isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                {language === 'ar' ? 'خبيرة زوق | Zawq Beauty Advisor' : 'Zawq Beauty Advisor | خبيرة زوق'}
              </h1>
              <p className={`text-xs font-arabic truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar'
                  ? 'مساعدتك الذكية لفهم احتياجات بشرتك وشعرك واختيار العناية المناسبة.'
                  : 'Your smart assistant for understanding your skin & hair needs and choosing the right care.'}
              </p>
            </div>
          </div>

          {/* Subtle Verified Status Indicator */}
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium font-arabic shrink-0 ${
              aiConfigured === true
                ? isDark
                  ? 'text-emerald-400'
                  : 'text-emerald-700'
                : isDark
                ? 'text-slate-400'
                : 'text-slate-600'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                aiConfigured === true ? 'bg-emerald-500' : 'bg-[#D4AF37]'
              }`}
            />
            <span>{statusText}</span>
          </span>
        </div>

        {/* Quiet Personalization Context & Transparent Fallback Notice Strip */}
        {!showHistory &&
          ((tasteDna?.skinType && tasteDna.skinType !== 'All') ||
            ownedProductIds.length > 0 ||
            fallbackReason !== null) && (
            <div
              className={`px-5 py-2 border-b text-[11px] font-arabic flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${
                isDark
                  ? 'border-slate-800/60 bg-[#091024] text-slate-400'
                  : 'border-[#E5E5DF] bg-[#F7F6F1] text-slate-600'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {tasteDna?.skinType && tasteDna.skinType !== 'All' && (
                  <span>
                    {language === 'ar' ? 'بشرتكِ المسجلة:' : 'Saved skin type:'}{' '}
                    <strong className={isDark ? 'text-slate-200' : 'text-[#0A1128]'}>
                      {tasteDna.skinType}
                    </strong>
                  </span>
                )}
                {tasteDna?.avoidIngredients && tasteDna.avoidIngredients.length > 0 && (
                  <span>
                    · {language === 'ar' ? 'تجنب:' : 'Avoiding:'} {tasteDna.avoidIngredients.slice(0, 3).join(', ')}
                  </span>
                )}
                {ownedProductIds.length > 0 && (
                  <span>
                    · {ownedProductIds.length} {language === 'ar' ? 'منتجات في مكتبتكِ' : 'owned items considered'}
                  </span>
                )}
              </div>

              {fallbackReason !== null && (
                <span className={isDark ? 'text-amber-300/85' : 'text-amber-800'}>
                  {fallbackReason === 'quota_exhausted'
                    ? language === 'ar'
                      ? 'تعمل حالياً بالمستشارة المدمجة مؤقتاً لحين تجدد حصة الذكاء الاصطناعي اليومية.'
                      : 'Using the built-in Cosmetic Advisor temporarily while daily AI quota resets.'
                    : fallbackReason === 'timeout'
                    ? language === 'ar'
                      ? 'تم الرد عبر المستشارة المدمجة لضمان سرعة واستمرارية المحادثة.'
                      : 'Answered via the built-in Cosmetic Advisor to keep the chat responsive.'
                    : language === 'ar'
                    ? 'مستشارة زوق المدمجة تتولى الرد حالياً.'
                    : 'Built-in Cosmetic Advisor is responding right now.'}
                </span>
              )}
            </div>
          )}

        {/* HISTORY VIEW (Preserves Consultation History & Clear History) */}
        {showHistory ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 font-arabic">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                {language === 'ar' ? 'سجل الاستشارات السابقة' : 'Saved Consultation History'}
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                {totalHistoryCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 text-xs font-semibold hover:bg-rose-500/10 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'مسح السجل' : 'Clear History'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    isDark
                      ? 'border-slate-700 text-slate-300 hover:text-white'
                      : 'border-[#E5E5DF] text-slate-700 hover:text-[#0A1128]'
                  }`}
                >
                  {language === 'ar' ? 'العودة للمحادثة' : 'Back to Chat'}
                </button>
              </div>
            </div>

            {totalHistoryCount === 0 ? (
              <div
                className={`p-10 rounded-2xl border text-center text-xs ${
                  isDark ? 'border-slate-800 text-slate-400' : 'border-[#E5E5DF] text-slate-600'
                }`}
              >
                {language === 'ar'
                  ? 'لا توجد استشارات محفوظة بعد. ابدئي محادثة مع خبيرة زوق وسيتم حفظها هنا تلقائياً.'
                  : 'No saved consultations yet. Start a conversation with Zawq Beauty Advisor and it will be saved here.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    onClick={() => {
                      setScopedMessages(session.messages, activeScopeRef.current);
                      setShowHistory(false);
                    }}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#0C142B] border-slate-800 hover:border-[#D4AF37]'
                        : 'bg-[#FAF9F5] border-[#E5E5DF] hover:border-[#D4AF37]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                      <span className={`font-bold truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                        {session.title}
                      </span>
                      <span className="font-mono text-slate-500 shrink-0">
                        {session.createdAt.slice(0, 10)}
                      </span>
                    </div>
                    <p className={`text-xs line-clamp-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {session.messages[session.messages.length - 1]?.text}
                    </p>
                  </div>
                ))}

                {legacyPlans.map((plan) => (
                  <div
                    key={plan.id}
                    onClick={() => {
                      const stepsText = [
                        plan.summary,
                        plan.amSteps?.length
                          ? `\nAM: ${plan.amSteps.join(' · ')}`
                          : '',
                        plan.pmSteps?.length
                          ? `\nPM: ${plan.pmSteps.join(' · ')}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join('');
                      setScopedMessages(
                        [
                          createWelcomeMessage(language),
                          {
                            id: `user-${plan.id}`,
                            role: 'user',
                            text: plan.concern,
                            timestamp: plan.createdAt.slice(0, 10),
                          },
                          {
                            id: `assistant-${plan.id}`,
                            role: 'assistant',
                            text: stepsText,
                            recommendations: (plan.recommendedProducts || []).map((p) => ({
                              productId: p.id,
                              rationale: '',
                            })),
                            timestamp: plan.createdAt.slice(0, 10),
                          },
                        ],
                        activeScopeRef.current
                      );
                      setShowHistory(false);
                    }}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#0C142B] border-slate-800 hover:border-[#D4AF37]'
                        : 'bg-[#FAF9F5] border-[#E5E5DF] hover:border-[#D4AF37]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                      <span className={`font-bold truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                        {plan.concern}
                      </span>
                      <span className="font-mono text-slate-500 shrink-0">
                        {plan.createdAt.slice(0, 10)}
                      </span>
                    </div>
                    <p className={`text-xs line-clamp-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {plan.summary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* MAIN CONVERSATION FEED */
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} animate-in fade-in duration-200`}
                >
                  <div
                    dir="auto"
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3.5 text-xs sm:text-[13px] leading-relaxed ${
                      isUser
                        ? isDark
                          ? 'bg-[#1C2C5E] text-white border border-[#D4AF37]/30'
                          : 'bg-[#0A1128] text-white'
                        : msg.redFlag
                        ? isDark
                          ? 'bg-rose-950/25 border border-rose-500/40 text-rose-100'
                          : 'bg-rose-50 border border-rose-200 text-rose-950'
                        : isDark
                        ? 'bg-[#0E1736] border border-slate-800 text-slate-100'
                        : 'bg-[#FAF9F5] border border-[#E5E5DF] text-[#0A1128]'
                    }`}
                  >
                    {msg.redFlag && msg.redFlagTitle && (
                      <div className="flex items-center gap-2 font-bold text-rose-500 mb-1.5 font-arabic">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{msg.redFlagTitle}</span>
                      </div>
                    )}

                    <p className="font-arabic whitespace-pre-line">{msg.text}</p>

                    {/* Shelf Scan Context Summary */}
                    {msg.shelfScanSummary && (
                      <div
                        className={`mt-3 pt-2.5 border-t text-[11px] font-arabic flex flex-wrap items-center gap-2 ${
                          isDark ? 'border-slate-700/60 text-slate-300' : 'border-[#E5E5DF] text-slate-700'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5 text-[#8C6D1F] dark:text-[#D4AF37] shrink-0" />
                        <span>
                          {language === 'ar'
                            ? `المنتجات المرصودة: ${msg.shelfScanSummary.detectedCount}`
                            : `Items detected: ${msg.shelfScanSummary.detectedCount}`}
                        </span>
                        {msg.shelfScanSummary.gapsCount > 0 && (
                          <span>
                            ·{' '}
                            {language === 'ar'
                              ? `ملاحظات روتين: ${msg.shelfScanSummary.gapsCount}`
                              : `Routine notes: ${msg.shelfScanSummary.gapsCount}`}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Deterministic Active Ingredient Safety / Conflict Notices */}
                    {msg.conflictNotices && msg.conflictNotices.length > 0 && (
                      <div
                        className={`mt-3 p-3 rounded-xl border text-[11px] font-arabic space-y-1.5 ${
                          isDark
                            ? 'bg-amber-950/25 border-amber-500/30 text-amber-200'
                            : 'bg-amber-50 border-amber-200 text-amber-950'
                        }`}
                      >
                        {msg.conflictNotices.map((notice) => (
                          <div key={notice.id} className="flex items-start gap-2">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <div>
                              <p className="font-bold">
                                {language === 'ar' ? notice.titleAr : notice.titleEn}
                              </p>
                              <p className="opacity-90 mt-0.5 leading-relaxed">
                                {language === 'ar' ? notice.detailAr : notice.detailEn}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Contextual Catalog Product Recommendations (Verified Facts vs AI Rationale) */}
                    {msg.recommendations && msg.recommendations.length > 0 && (
                      <div
                        className={`mt-3.5 pt-3 border-t space-y-2.5 ${
                          isDark ? 'border-slate-700/50' : 'border-[#E5E5DF]'
                        }`}
                      >
                        <p
                          className={`text-[11px] font-bold font-arabic ${
                            isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                          }`}
                        >
                          {language === 'ar'
                            ? 'خيارات مطابقة من كتالوج ذوق:'
                            : 'Matching Catalog Products:'}
                        </p>

                        <div className="space-y-2">
                          {(() => {
                            const seenRecIds = new Set<string>();
                            return msg.recommendations
                              .map((rec) => {
                                const prod = findProductByIdOrAlias(products, rec.productId);
                                if (!prod) return null;
                                const canonicalRecId = resolveCanonicalProductId(prod.id);
                                if (seenRecIds.has(canonicalRecId)) return null;
                                seenRecIds.add(canonicalRecId);
                                return { rec, prod };
                              })
                              .filter(
                                (item): item is { rec: AdvisorRecommendation; prod: Product } =>
                                  Boolean(item)
                              )
                              .map(({ rec, prod }) => {
                                const isSaved = isProductIdInListOrAlias(savedProductIds, prod.id);
                                const isOwned = isProductIdInListOrAlias(ownedProductIds, prod.id);
                                const estimatedPriceLabel =
                                  typeof prod.priceEgp === 'number' && prod.priceEgp > 0
                                    ? `${prod.priceEgp.toLocaleString()} EGP${prod.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                                    : language === 'ar'
                                    ? 'السعر غير متوفر'
                                    : 'Price unavailable';

                                return (
                                  <div
                                    key={prod.id}
                                    onClick={() => onOpenProductDetail?.(prod)}
                                    className={`p-3 rounded-xl border transition-colors cursor-pointer ${
                                      isDark
                                        ? 'bg-[#091024] border-slate-700/80 hover:border-[#D4AF37]'
                                        : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37]'
                                    }`}
                                  >
                                    <div className="flex items-start gap-3">
                                      {sanitizeImageUrl(prod.imageUrl) ? (
                                        <img
                                          src={sanitizeImageUrl(prod.imageUrl)}
                                          alt={prod.name}
                                          className="w-12 h-12 rounded-lg object-cover border border-slate-700/20 shrink-0"
                                          referrerPolicy="no-referrer"
                                        />
                                      ) : (
                                        <div className="w-12 h-12 rounded-lg border border-slate-700/20 bg-[#EFEAE0]/10 flex items-center justify-center shrink-0">
                                          <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                                          <span
                                            className={`text-[10px] font-bold uppercase tracking-wide truncate ${
                                              isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                                            }`}
                                          >
                                            {prod.brand}
                                            {isOwned
                                              ? ` · ${language === 'ar' ? 'لديكِ بالفعل' : 'Owned'}`
                                              : ''}
                                          </span>
                                          <span
                                            className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                                              isDark ? 'text-slate-200' : 'text-[#0A1128]'
                                            }`}
                                          >
                                            {estimatedPriceLabel}
                                          </span>
                                        </div>

                                    <h4
                                      className={`text-xs font-bold truncate mt-0.5 ${
                                        isDark ? 'text-white' : 'text-[#0A1128]'
                                      }`}
                                    >
                                      {language === 'ar' && prod.nameAr ? prod.nameAr : prod.name}
                                    </h4>

                                    <p
                                      className={`text-[10px] mt-0.5 ${
                                        isDark ? 'text-slate-400' : 'text-slate-600'
                                      }`}
                                    >
                                      {prod.size || prod.category}
                                      {typeof prod.rating === 'number' ? ` · ★ ${prod.rating.toFixed(1)}` : ''}
                                      {' · '}
                                      {language === 'ar' ? 'بيانات موثقة' : 'Catalog info'}
                                    </p>

                                    {rec.rationale && (
                                      <p
                                        className={`text-[11px] font-arabic mt-1.5 leading-relaxed ${
                                          isDark ? 'text-slate-300' : 'text-slate-700'
                                        }`}
                                      >
                                        {rec.rationale}
                                      </p>
                                    )}
                                  </div>

                                  {onUpdateRank && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleSaveCatalogProduct(prod.id);
                                      }}
                                      aria-label={language === 'ar' ? 'حفظ في المكتبة' : 'Save to Library'}
                                      title={language === 'ar' ? 'حفظ في المكتبة' : 'Save to Library'}
                                      className={`p-2 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                                        isSaved
                                          ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#8C6D1F] dark:text-[#D4AF37]'
                                          : isDark
                                          ? 'border-slate-700 text-slate-400 hover:text-[#D4AF37]'
                                          : 'border-[#E5E5DF] text-slate-500 hover:text-[#8C6D1F]'
                                      }`}
                                    >
                                      <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          });
                        })()}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Optional Conversation Starters: Shown ONLY before the first user message */}
            {!hasStartedChat && !isLoading && (
              <div className="pt-1 space-y-2 animate-in fade-in duration-300">
                <p
                  className={`text-[11px] font-medium font-arabic ${
                    isDark ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {language === 'ar'
                    ? 'يمكنكِ البدء بأحد المواضيع أو كتابة سؤالكِ بحرية:'
                    : 'Optional starters, or type anything in your own words:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {CONVERSATION_STARTERS.map((starter) => (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() =>
                        sendMessage(language === 'ar' ? starter.promptAr : starter.promptEn)
                      }
                      className={`px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer font-arabic ${
                        isDark
                          ? 'bg-[#0E1736] border-slate-700/80 text-slate-200 hover:border-[#D4AF37] hover:text-[#D4AF37]'
                          : 'bg-white border-[#E5E5DF] text-[#0A1128] hover:border-[#D4AF37] hover:bg-[#FAF9F5]'
                      }`}
                    >
                      {language === 'ar' ? starter.ar : starter.en}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Loading Indicator while Advisor responds */}
            {isLoading && (
              <div className="flex items-start animate-in fade-in duration-200">
                <div
                  className={`px-4 py-3 rounded-2xl border flex items-center gap-2 text-xs font-arabic ${
                    isDark
                      ? 'bg-[#0E1736] border-slate-800 text-slate-300'
                      : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700'
                  }`}
                >
                  <Loader2 className="w-3.5 h-3.5 text-[#D4AF37] animate-spin" />
                  <span>{language === 'ar' ? 'خبيرة زوق تفكر في إجابتكِ...' : 'Thinking about your question...'}</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Persistent Message Composer + Subtle Shelf Scanner Camera Action */}
        <div
          className={`px-4 sm:px-5 pt-3 pb-3.5 border-t ${
            isDark ? 'border-slate-800 bg-[#0A1128]' : 'border-[#E5E5DF] bg-[#FAF9F5]'
          }`}
        >
          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            {/* Subtle Optional Smart Shelf Scanner Trigger (Auth-gated for guests) */}
            <button
              type="button"
              onClick={handleOpenScanner}
              aria-label={language === 'ar' ? 'فتح ماسح رف المنتجات بالكاميرا' : 'Open Smart Shelf Scanner'}
              title={language === 'ar' ? 'ماسح رف المنتجات (اختياري)' : 'Smart Shelf Scanner (Optional)'}
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                isDark
                  ? 'border-slate-700/80 bg-[#0E1736] text-slate-400 hover:text-[#D4AF37] hover:border-[#D4AF37]/50'
                  : 'border-[#E5E5DF] bg-white text-slate-600 hover:text-[#8C6D1F] hover:border-[#D4AF37]'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>

            <input
              ref={inputRef}
              type="text"
              dir="auto"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isLoading}
              placeholder={
                language === 'ar'
                  ? 'اكتبي سؤالكِ هنا بحرية (مثال: لمعان، فراغات، تعارض مكونات، أو اسم منتج)...'
                  : 'Ask anything about your skin, hair, ingredients, or a product...'
              }
              className={`flex-1 min-w-0 py-2.5 px-3.5 sm:px-4 rounded-xl border text-xs sm:text-sm font-arabic focus:outline-none focus:border-[#D4AF37] transition-colors ${
                isDark
                  ? 'bg-[#0E1736] border-slate-700/80 text-white placeholder:text-slate-500'
                  : 'bg-white border-[#E5E5DF] text-[#0A1128] placeholder:text-slate-400'
              }`}
            />

            <button
              type="submit"
              disabled={isLoading || !inputText.trim()}
              aria-label={language === 'ar' ? 'إرسال' : 'Send'}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shrink-0 ${
                inputText.trim() && !isLoading
                  ? 'bg-[#D4AF37] text-slate-950 hover:brightness-105 cursor-pointer shadow-sm'
                  : isDark
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Send className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
                  <span className="hidden sm:inline font-arabic">
                    {language === 'ar' ? 'إرسال' : 'Send'}
                  </span>
                </>
              )}
            </button>
          </form>

          {/* Calm, Unobtrusive Cosmetic Guidance Disclaimer */}
          <p
            className={`mt-2 text-[11px] font-arabic flex items-center justify-center gap-1.5 text-center ${
              isDark ? 'text-slate-500' : 'text-slate-500'
            }`}
          >
            <Info className="w-3 h-3 shrink-0 opacity-75" />
            <span>
              {language === 'ar'
                ? 'إرشادات خبيرة زوق تجميلية وتوعوية، ولا تُعد تشخيصًا طبيًا أو بديلًا عن استشارة الطبيب المختص.'
                : 'Zawq Beauty Advisor provides cosmetic educational guidance and is not a medical diagnosis or substitute for a dermatologist.'}
            </span>
          </p>
        </div>
      </div>

      {/* Optional Smart Shelf Scanner Overlay Modal (Only mounted for authenticated users) */}
      {isAuthenticated && showScannerModal && (
        <div
          onClick={() => setShowScannerModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl my-auto max-h-[90vh] overflow-y-auto rounded-3xl"
          >
            <BathroomShelfScanner
              products={products}
              onAddToLibrary={onUpdateRank}
              onMarkOwned={onMarkProductOwned}
              onOpenProductDetail={(prod) => {
                setShowScannerModal(false);
                onOpenProductDetail?.(prod);
              }}
              onScanComplete={(result) => {
                // Keep context ready even if user closes modal manually
                setLastShelfScan({
                  detectedItems: result.detectedItems || [],
                  routineGaps: result.routineGaps || [],
                  diagnosisSummary: result.diagnosisSummary || '',
                });
              }}
              onContinueInAdvisor={(result) => handleShelfScanIntoConversation(result, true)}
              language={language}
              theme={theme}
              isAuthenticated={isAuthenticated}
              onOpenAuth={onOpenAuth}
              onClose={() => setShowScannerModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
