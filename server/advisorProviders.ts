import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Product } from '../src/types';
import {
  AdvisorConversationState,
  FallbackReason,
  inferPendingClarificationFromAssistant,
  normalizeForMatch,
  PendingClarificationType,
  STANDARD_ADVISOR_TOPICS,
} from '../src/services/beautyAdvisorEngine';

export type LlmProviderId = 'gemini' | 'openrouter' | 'groq';

export const DEFAULT_OPENROUTER_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b:free';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

const STANDARD_TOPIC_SET = new Set<string>(STANDARD_ADVISOR_TOPICS);
const VALID_PENDING_CLARIFICATIONS = new Set<string>([
  'general_subject',
  'product_disambiguation',
  'product_name',
  'product_goal',
  'shine_subject',
  'facial_shine_detail',
  'gaps_area',
  'acne_type',
  'routine_skintype',
  'hair_area',
  'shelf_item',
]);

export interface GeminiStructuredTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export interface OpenAIChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ValidatedAdvisorLlmOutput {
  reply: string;
  needsClarification: boolean;
  topic: string;
  pendingClarification: PendingClarificationType;
  recommendedProducts: Array<{ productId: string; rationale: string }>;
}

export interface ProviderChainInput {
  geminiClient: GoogleGenAI | null;
  geminiModel: string;
  openrouterApiKey: string;
  openrouterModel?: string;
  groqApiKey: string;
  groqModel?: string;
  systemInstruction: string;
  structuredContents: GeminiStructuredTurn[];
  trustedCatalogMap: Map<string, Product>;
  advisorState: AdvisorConversationState;
  lastAssistantText: string;
  replyLang: 'en' | 'ar';
  budgetMaxEgp: number | null;
  appUrl?: string;
  timeoutsMs?: { gemini?: number; openrouter?: number; groq?: number };
  fetchImpl?: typeof fetch;
}

export interface ProviderAttemptRecord {
  provider: LlmProviderId;
  outcome: 'success' | 'skipped' | 'quota_exhausted' | 'timeout' | 'invalid_output' | 'safety_refusal' | 'unavailable';
  latencyMs: number;
  reason?: string;
}

export interface ProviderChainResult {
  handled: boolean;
  source: LlmProviderId | null;
  fallbackReason: FallbackReason;
  safetyRefusal?: boolean;
  output?: ValidatedAdvisorLlmOutput;
  attempts: ProviderAttemptRecord[];
}

// Per-provider cooldown circuit-breakers to avoid 429 retry loops and 503 demand-spike stalls
const providerCooldownUntil: Record<LlmProviderId, number> = {
  gemini: 0,
  openrouter: 0,
  groq: 0,
};

const providerTransientCooldownUntil: Record<LlmProviderId, number> = {
  gemini: 0,
  openrouter: 0,
  groq: 0,
};

const TRANSIENT_DEMAND_COOLDOWN_SECONDS = 45;

export function resetProviderCooldowns(): void {
  providerCooldownUntil.gemini = 0;
  providerCooldownUntil.openrouter = 0;
  providerCooldownUntil.groq = 0;
  providerTransientCooldownUntil.gemini = 0;
  providerTransientCooldownUntil.openrouter = 0;
  providerTransientCooldownUntil.groq = 0;
}

export function resolveOpenRouterModel(envValue?: string): string {
  const candidate = (envValue || '').trim();
  if (!candidate) return DEFAULT_OPENROUTER_MODEL;
  // Never allow a non-free OpenRouter model override
  if (!candidate.endsWith(':free')) {
    console.info('[AI] Ignoring non-free OPENROUTER_ADVISOR_MODEL override; using free default.');
    return DEFAULT_OPENROUTER_MODEL;
  }
  return candidate;
}

export function resolveGroqModel(envValue?: string): string {
  const candidate = (envValue || '').trim();
  return candidate || DEFAULT_GROQ_MODEL;
}

export function parseQuotaOrRateLimitError(err: unknown): {
  isQuota: boolean;
  isTransientDemand: boolean;
  retrySeconds: number;
  statusCode: number | null;
  safeSummary: string;
} {
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null
      ? JSON.stringify(err)
      : String(err || '');

  let statusCode: number | null =
    typeof (err as any)?.status === 'number' ? (err as any).status : null;
  let parsedMessage = '';

  const trimmed = rawMsg.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.error?.code === 'number' && statusCode === null) {
        statusCode = parsed.error.code;
      }
      if (typeof parsed?.error?.message === 'string') {
        parsedMessage = parsed.error.message;
      }
    } catch {
      // Partial JSON string from SDK error message; extract fields via regex below
    }
  }

  if (statusCode === null) {
    const codeMatch = rawMsg.match(/(?:"code"|HTTP)\s*[: ]\s*(\d{3})\b/i);
    if (codeMatch) {
      statusCode = Number(codeMatch[1]);
    }
  }

  const combined = `${parsedMessage} ${rawMsg}`;
  const isQuota =
    statusCode === 429 ||
    /429|RESOURCE_EXHAUSTED|quota exceeded|rate[-_\s]?limit/i.test(combined);
  const isTransientDemand =
    !isQuota &&
    (statusCode === 503 ||
      statusCode === 502 ||
      statusCode === 504 ||
      /high demand|temporarily unavailable|overloaded|service unavailable|\bUNAVAILABLE\b/i.test(combined));

  let retrySeconds = 900;
  const delayMatch = rawMsg.match(/retryDelay["']?\s*:\s*["']?(\d+)s/i);
  if (delayMatch) {
    const parsed = Number(delayMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      retrySeconds = Math.min(parsed, 12 * 3600);
    }
  }

  let safeSummary = '';
  if (isQuota) {
    safeSummary = `status=${statusCode ?? 429} quota_exhausted`;
  } else if (isTransientDemand) {
    safeSummary = `status=${statusCode ?? 503} transient_high_demand`;
  } else if (statusCode !== null) {
    safeSummary = `status=${statusCode}`;
  } else {
    safeSummary = rawMsg
      .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
      .replace(/[\r\n]+/g, ' ')
      .slice(0, 100);
  }

  return { isQuota, isTransientDemand, retrySeconds, statusCode, safeSummary };
}

export function recordProviderFailure(
  provider: LlmProviderId,
  context: string,
  err: unknown
): 'quota_exhausted' | 'unavailable' {
  const { isQuota, isTransientDemand, retrySeconds, safeSummary } = parseQuotaOrRateLimitError(err);
  const now = Date.now();
  if (isQuota) {
    const wasInCooldown = now < providerCooldownUntil[provider];
    providerCooldownUntil[provider] = now + retrySeconds * 1000;
    if (!wasInCooldown) {
      console.info(
        `[AI] ${context} provider=${provider} quota_cooldown=${retrySeconds}s (${safeSummary}); advancing fallback.`
      );
    }
    return 'quota_exhausted';
  }
  if (isTransientDemand) {
    const wasInTransientCooldown = now < providerTransientCooldownUntil[provider];
    providerTransientCooldownUntil[provider] = now + TRANSIENT_DEMAND_COOLDOWN_SECONDS * 1000;
    if (!wasInTransientCooldown) {
      console.info(
        `[AI] ${context} provider=${provider} temporary_cooldown=${TRANSIENT_DEMAND_COOLDOWN_SECONDS}s (${safeSummary}); advancing fallback.`
      );
    }
    return 'unavailable';
  }
  console.info(`[AI] ${context} provider=${provider} unavailable (${safeSummary}); advancing fallback.`);
  return 'unavailable';
}

export function getProviderStatus(provider: LlmProviderId, configured: boolean): {
  configured: boolean;
  available: boolean;
  quotaExhausted: boolean;
  transientCooldown: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const quotaExhausted = configured && now < providerCooldownUntil[provider];
  const transientCooldown = configured && !quotaExhausted && now < providerTransientCooldownUntil[provider];
  const activeUntil = Math.max(providerCooldownUntil[provider], providerTransientCooldownUntil[provider]);
  const retryAfterSeconds =
    quotaExhausted || transientCooldown
      ? Math.max(1, Math.ceil((activeUntil - now) / 1000))
      : 0;
  return {
    configured,
    available: configured && !quotaExhausted && !transientCooldown,
    quotaExhausted,
    transientCooldown,
    retryAfterSeconds,
  };
}

export function sanitizeText(input: unknown, maxLength = 1500): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Translates Gemini structured systemInstruction + contents into OpenAI-compatible
 * messages while strictly preserving chronological roles and text content.
 */
export function translateToOpenAIMessages(
  systemInstruction: string,
  structuredContents: GeminiStructuredTurn[]
): OpenAIChatMessage[] {
  const jsonContractInstruction = `${systemInstruction}

OUTPUT FORMAT CONTRACT:
Respond ONLY with a valid JSON object (no markdown fences, no commentary outside JSON) matching these exact keys:
{
  "reply": "<natural concise response matching the user language>",
  "needsClarification": true or false,
  "topic": "<closest value from the standardized topic list>",
  "pendingClarification": "<one of the valid pendingClarification values or empty string>",
  "recommendedProducts": [
    { "productId": "<exact id from Verified Catalog above>", "rationale": "<short grounded reason>" }
  ]
}`;

  const turns: OpenAIChatMessage[] = [{ role: 'system', content: jsonContractInstruction }];
  for (const turn of structuredContents) {
    const text = (turn.parts || [])
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
    if (!text) continue;
    turns.push({
      role: turn.role === 'model' ? 'assistant' : 'user',
      content: text,
    });
  }
  return turns;
}

function hasInventedEgpPrice(
  replyText: string,
  trustedCatalogMap: Map<string, Product>,
  budgetMaxEgp: number | null
): boolean {
  const validPrices = new Set<number>();
  if (typeof budgetMaxEgp === 'number' && budgetMaxEgp > 0) {
    validPrices.add(Math.round(budgetMaxEgp));
  }
  for (const p of trustedCatalogMap.values()) {
    if (typeof p.priceEgp === 'number' && p.priceEgp > 0) validPrices.add(Math.round(p.priceEgp));
    if (typeof p.samplePriceEgp === 'number' && p.samplePriceEgp > 0) validPrices.add(Math.round(p.samplePriceEgp));
  }

  const pricePatterns = [
    /(\d[\d,]*)\s*(?:EGP|ج\.م|جنيه(?:\s+مصري)?)\b/gi,
    /(?:سعره|السعر|price)\s*[:\-]?\s*(\d[\d,]*)\b/gi,
  ];

  for (const rx of pricePatterns) {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(replyText)) !== null) {
      const numeric = Number(String(m[1]).replace(/,/g, ''));
      if (Number.isFinite(numeric) && numeric >= 20 && !validPrices.has(Math.round(numeric))) {
        return true;
      }
    }
  }
  return false;
}

export function validateProviderAdvisorOutput(params: {
  rawText: string;
  trustedCatalogMap: Map<string, Product>;
  advisorState: AdvisorConversationState;
  lastAssistantText: string;
  budgetMaxEgp: number | null;
}): { ok: true; output: ValidatedAdvisorLlmOutput } | { ok: false; reason: string } {
  const { rawText, trustedCatalogMap, advisorState, lastAssistantText, budgetMaxEgp } = params;

  const cleaned = (rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  if (!cleaned) {
    return { ok: false, reason: 'empty_response' };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Attempt extracting outer JSON object if wrapped by brief prose
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return { ok: false, reason: 'invalid_json' };
      }
    } else {
      return { ok: false, reason: 'invalid_json' };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'invalid_schema_root' };
  }

  const replyText = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
  if (!replyText) {
    return { ok: false, reason: 'empty_reply' };
  }

  if (typeof parsed.needsClarification !== 'boolean') {
    return { ok: false, reason: 'missing_needsClarification_boolean' };
  }

  if (!Array.isArray(parsed.recommendedProducts)) {
    return { ok: false, reason: 'missing_recommendedProducts_array' };
  }

  const validatedRecs: Array<{ productId: string; rationale: string }> = [];
  for (const item of parsed.recommendedProducts.slice(0, 4)) {
    if (!item || typeof item !== 'object' || typeof item.productId !== 'string') {
      return { ok: false, reason: 'invalid_recommendation_item' };
    }
    const pid = item.productId.trim();
    if (!trustedCatalogMap.has(pid)) {
      return { ok: false, reason: `hallucinated_product_id:${pid}` };
    }
    validatedRecs.push({
      productId: pid,
      rationale: sanitizeText(item.rationale, 280) || 'Verified catalog recommendation.',
    });
  }

  if (hasInventedEgpPrice(replyText, trustedCatalogMap, budgetMaxEgp)) {
    return { ok: false, reason: 'invented_price_claim' };
  }

  const isRepeatedLoop =
    Boolean(lastAssistantText) &&
    normalizeForMatch(replyText) === normalizeForMatch(lastAssistantText);
  if (isRepeatedLoop) {
    return { ok: false, reason: 'repeated_loop' };
  }

  const isBroadClarifyWhenResolved =
    Boolean(advisorState.resolvedProduct || advisorState.activeConcern) &&
    /(البشره.*الشعر.*مكون.*منتج|skin.*hair.*ingredient.*product)/.test(normalizeForMatch(replyText));
  if (isBroadClarifyWhenResolved) {
    return { ok: false, reason: 'broad_clarify_when_resolved' };
  }

  const rawTopic = sanitizeText(parsed.topic, 60);
  const normalizedTopic = STANDARD_TOPIC_SET.has(rawTopic) ? rawTopic : 'consultation';
  const rawPending = sanitizeText(parsed.pendingClarification, 40);
  const normalizedPending: PendingClarificationType = VALID_PENDING_CLARIFICATIONS.has(rawPending)
    ? (rawPending as PendingClarificationType)
    : inferPendingClarificationFromAssistant(replyText, normalizedTopic, undefined, parsed.needsClarification);

  return {
    ok: true,
    output: {
      reply: replyText,
      needsClarification: parsed.needsClarification,
      topic: normalizedTopic,
      pendingClarification: normalizedPending,
      recommendedProducts: validatedRecs.slice(0, 3),
    },
  };
}

function buildSafetyRefusalOutput(replyLang: 'en' | 'ar'): ValidatedAdvisorLlmOutput {
  return {
    reply:
      replyLang === 'ar'
        ? 'أعتذر، لا أستطيع متابعة هذا الطلب. أقدّم هنا إرشادات تجميلية عامة فقط حول العناية بالبشرة والشعر.'
        : 'I cannot fulfill that request. I can only provide general cosmetic skincare and haircare guidance.',
    needsClarification: false,
    topic: 'medical_safety',
    pendingClarification: null,
    recommendedProducts: [],
  };
}

async function callOpenAICompatibleProvider(params: {
  provider: 'openrouter' | 'groq';
  endpoint: string;
  apiKey: string;
  model: string;
  messages: OpenAIChatMessage[];
  timeoutMs: number;
  extraHeaders?: Record<string, string>;
  fetchImpl: typeof fetch;
}): Promise<{ rawText: string; safetyRefusal: boolean; promptTokens?: number; outputTokens?: number }> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const payloadBody: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      temperature: 0.25,
      max_tokens: params.provider === 'openrouter' ? 1400 : 1000,
    };
    if (params.provider === 'groq') {
      payloadBody.response_format = { type: 'json_object' };
    } else if (params.provider === 'openrouter') {
      payloadBody.reasoning = { effort: 'low' };
    }

    const response = await params.fetchImpl(params.endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
        ...(params.extraHeaders || {}),
      },
      body: JSON.stringify(payloadBody),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      const err = new Error(`${params.provider} HTTP ${response.status}: ${errText.slice(0, 200)}`);
      (err as any).status = response.status;
      throw err;
    }

    const data: any = await response.json();
    const choice = Array.isArray(data?.choices) ? data.choices[0] : undefined;
    if (choice?.finish_reason === 'content_filter') {
      return { rawText: '', safetyRefusal: true };
    }
    const content = typeof choice?.message?.content === 'string' ? choice.message.content : '';
    return {
      rawText: content,
      safetyRefusal: false,
      promptTokens: data?.usage?.prompt_tokens,
      outputTokens: data?.usage?.completion_tokens,
    };
  } catch (err) {
    if (controller.signal.aborted && err && typeof err === 'object') {
      (err as any).isTimeout = true;
    }
    throw err;
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function runAdvisorProviderChain(input: ProviderChainInput): Promise<ProviderChainResult> {
  const {
    geminiClient,
    geminiModel,
    openrouterApiKey,
    groqApiKey,
    systemInstruction,
    structuredContents,
    trustedCatalogMap,
    advisorState,
    lastAssistantText,
    replyLang,
    budgetMaxEgp,
    appUrl,
    timeoutsMs,
    fetchImpl = fetch,
  } = input;

  const attempts: ProviderAttemptRecord[] = [];
  let lastFailureReason: FallbackReason = null;

  // 1. Primary Provider: Gemini
  const geminiStatus = getProviderStatus('gemini', Boolean(geminiClient));
  if (geminiClient && geminiStatus.available) {
    const t0 = Date.now();
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutsMs?.gemini ?? 18000);
    try {
      const aiRes = await geminiClient.models.generateContent({
        model: geminiModel,
        contents: structuredContents,
        config: {
          abortSignal: controller.signal,
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              needsClarification: { type: Type.BOOLEAN },
              topic: { type: Type.STRING },
              pendingClarification: { type: Type.STRING },
              recommendedProducts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productId: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                  required: ['productId', 'rationale'],
                },
              },
            },
            required: ['reply', 'needsClarification', 'topic', 'recommendedProducts'],
          },
        },
      });

      const blockReason = (aiRes as any)?.promptFeedback?.blockReason;
      const finishReason = (aiRes as any)?.candidates?.[0]?.finishReason;
      if (blockReason || finishReason === 'SAFETY') {
        const latencyMs = Date.now() - t0;
        attempts.push({ provider: 'gemini', outcome: 'safety_refusal', latencyMs });
        return {
          handled: true,
          source: 'gemini',
          fallbackReason: null,
          safetyRefusal: true,
          output: buildSafetyRefusalOutput(replyLang),
          attempts,
        };
      }

      const validation = validateProviderAdvisorOutput({
        rawText: aiRes.text || '',
        trustedCatalogMap,
        advisorState,
        lastAssistantText,
        budgetMaxEgp,
      });

      const latencyMs = Date.now() - t0;
      if (validation.ok) {
        const usage = (aiRes as any)?.usageMetadata;
        attempts.push({ provider: 'gemini', outcome: 'success', latencyMs });
        console.info(
          `[AI] /api/ai/advisor provider=gemini ok | latency=${latencyMs}ms | promptTokens=${usage?.promptTokenCount ?? 'n/a'} | outputTokens=${usage?.candidatesTokenCount ?? 'n/a'}`
        );
        return {
          handled: true,
          source: 'gemini',
          fallbackReason: null,
          output: validation.output,
          attempts,
        };
      }

      lastFailureReason = 'unavailable';
      attempts.push({ provider: 'gemini', outcome: 'invalid_output', latencyMs, reason: validation.reason });
      console.info(`[AI] /api/ai/advisor provider=gemini rejected (${validation.reason}) | latency=${latencyMs}ms`);
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const isAbort =
        controller.signal.aborted ||
        (err instanceof Error && /abort|timeout/i.test(`${err.name} ${err.message}`));
      if (isAbort) {
        lastFailureReason = 'timeout';
        attempts.push({ provider: 'gemini', outcome: 'timeout', latencyMs });
        console.info(`[AI] /api/ai/advisor provider=gemini outcome=timeout latency=${latencyMs}ms; advancing fallback.`);
      } else {
        const failureKind = recordProviderFailure('gemini', '/api/ai/advisor', err);
        lastFailureReason = failureKind === 'quota_exhausted' ? 'quota_exhausted' : 'unavailable';
        attempts.push({
          provider: 'gemini',
          outcome: failureKind === 'quota_exhausted' ? 'quota_exhausted' : 'unavailable',
          latencyMs,
        });
      }
    } finally {
      clearTimeout(timeoutHandle);
    }
  } else {
    lastFailureReason = geminiStatus.quotaExhausted ? 'quota_exhausted' : 'unavailable';
    attempts.push({
      provider: 'gemini',
      outcome: geminiStatus.quotaExhausted ? 'quota_exhausted' : 'skipped',
      latencyMs: 0,
      reason: !geminiStatus.configured
        ? 'unconfigured'
        : geminiStatus.transientCooldown
        ? 'transient_cooldown'
        : 'cooldown',
    });
  }

  // Translate prompt + full chronological history once for OpenAI-compatible fallback providers
  const openAiMessages = translateToOpenAIMessages(systemInstruction, structuredContents);
  const openrouterModel = resolveOpenRouterModel(input.openrouterModel);
  const groqModel = resolveGroqModel(input.groqModel);

  // 2. Fallback LLM 1: OpenRouter Nemotron (:free)
  const openrouterStatus = getProviderStatus('openrouter', Boolean(openrouterApiKey));
  if (openrouterApiKey && openrouterStatus.available) {
    const t0 = Date.now();
    try {
      const res = await callOpenAICompatibleProvider({
        provider: 'openrouter',
        endpoint: OPENROUTER_ENDPOINT,
        apiKey: openrouterApiKey,
        model: openrouterModel,
        messages: openAiMessages,
        timeoutMs: timeoutsMs?.openrouter ?? 18000,
        extraHeaders: {
          'HTTP-Referer': appUrl || 'https://zawq.app',
          'X-Title': 'Zawq Beauty Advisor',
        },
        fetchImpl,
      });

      const latencyMs = Date.now() - t0;
      if (res.safetyRefusal) {
        attempts.push({ provider: 'openrouter', outcome: 'safety_refusal', latencyMs });
        return {
          handled: true,
          source: 'openrouter',
          fallbackReason: null,
          safetyRefusal: true,
          output: buildSafetyRefusalOutput(replyLang),
          attempts,
        };
      }

      const validation = validateProviderAdvisorOutput({
        rawText: res.rawText,
        trustedCatalogMap,
        advisorState,
        lastAssistantText,
        budgetMaxEgp,
      });

      if (validation.ok) {
        attempts.push({ provider: 'openrouter', outcome: 'success', latencyMs });
        console.info(
          `[AI] /api/ai/advisor provider=openrouter model=${openrouterModel} ok | latency=${latencyMs}ms | promptTokens=${res.promptTokens ?? 'n/a'} | outputTokens=${res.outputTokens ?? 'n/a'} | after=${lastFailureReason}`
        );
        return {
          handled: true,
          source: 'openrouter',
          fallbackReason: lastFailureReason,
          output: validation.output,
          attempts,
        };
      }

      lastFailureReason = 'unavailable';
      attempts.push({ provider: 'openrouter', outcome: 'invalid_output', latencyMs, reason: validation.reason });
      console.info(`[AI] /api/ai/advisor provider=openrouter rejected (${validation.reason}) | latency=${latencyMs}ms`);
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const isAbort =
        Boolean((err as any)?.isTimeout) ||
        (err instanceof Error && /abort|timeout/i.test(`${err.name} ${err.message}`));
      if (isAbort) {
        lastFailureReason = 'timeout';
        attempts.push({ provider: 'openrouter', outcome: 'timeout', latencyMs });
        console.info(`[AI] /api/ai/advisor provider=openrouter outcome=timeout latency=${latencyMs}ms; advancing fallback.`);
      } else {
        const failureKind = recordProviderFailure('openrouter', '/api/ai/advisor', err);
        lastFailureReason = failureKind === 'quota_exhausted' ? 'quota_exhausted' : 'unavailable';
        attempts.push({
          provider: 'openrouter',
          outcome: failureKind === 'quota_exhausted' ? 'quota_exhausted' : 'unavailable',
          latencyMs,
        });
      }
    }
  } else {
    attempts.push({
      provider: 'openrouter',
      outcome: openrouterStatus.quotaExhausted ? 'quota_exhausted' : 'skipped',
      latencyMs: 0,
      reason: !openrouterStatus.configured
        ? 'unconfigured'
        : openrouterStatus.transientCooldown
        ? 'transient_cooldown'
        : 'cooldown',
    });
  }

  // 3. Fallback LLM 2: Groq GPT-OSS 120B
  const groqStatus = getProviderStatus('groq', Boolean(groqApiKey));
  if (groqApiKey && groqStatus.available) {
    const t0 = Date.now();
    try {
      const res = await callOpenAICompatibleProvider({
        provider: 'groq',
        endpoint: GROQ_ENDPOINT,
        apiKey: groqApiKey,
        model: groqModel,
        messages: openAiMessages,
        timeoutMs: timeoutsMs?.groq ?? 12000,
        fetchImpl,
      });

      const latencyMs = Date.now() - t0;
      if (res.safetyRefusal) {
        attempts.push({ provider: 'groq', outcome: 'safety_refusal', latencyMs });
        return {
          handled: true,
          source: 'groq',
          fallbackReason: null,
          safetyRefusal: true,
          output: buildSafetyRefusalOutput(replyLang),
          attempts,
        };
      }

      const validation = validateProviderAdvisorOutput({
        rawText: res.rawText,
        trustedCatalogMap,
        advisorState,
        lastAssistantText,
        budgetMaxEgp,
      });

      if (validation.ok) {
        attempts.push({ provider: 'groq', outcome: 'success', latencyMs });
        console.info(
          `[AI] /api/ai/advisor provider=groq model=${groqModel} ok | latency=${latencyMs}ms | promptTokens=${res.promptTokens ?? 'n/a'} | outputTokens=${res.outputTokens ?? 'n/a'} | after=${lastFailureReason}`
        );
        return {
          handled: true,
          source: 'groq',
          fallbackReason: lastFailureReason,
          output: validation.output,
          attempts,
        };
      }

      lastFailureReason = 'unavailable';
      attempts.push({ provider: 'groq', outcome: 'invalid_output', latencyMs, reason: validation.reason });
      console.info(`[AI] /api/ai/advisor provider=groq rejected (${validation.reason}) | latency=${latencyMs}ms`);
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const isAbort =
        Boolean((err as any)?.isTimeout) ||
        (err instanceof Error && /abort|timeout/i.test(`${err.name} ${err.message}`));
      if (isAbort) {
        lastFailureReason = 'timeout';
        attempts.push({ provider: 'groq', outcome: 'timeout', latencyMs });
        console.info(`[AI] /api/ai/advisor provider=groq outcome=timeout latency=${latencyMs}ms; advancing fallback.`);
      } else {
        const failureKind = recordProviderFailure('groq', '/api/ai/advisor', err);
        lastFailureReason = failureKind === 'quota_exhausted' ? 'quota_exhausted' : 'unavailable';
        attempts.push({
          provider: 'groq',
          outcome: failureKind === 'quota_exhausted' ? 'quota_exhausted' : 'unavailable',
          latencyMs,
        });
      }
    }
  } else {
    attempts.push({
      provider: 'groq',
      outcome: groqStatus.quotaExhausted ? 'quota_exhausted' : 'skipped',
      latencyMs: 0,
      reason: !groqStatus.configured
        ? 'unconfigured'
        : groqStatus.transientCooldown
        ? 'transient_cooldown'
        : 'cooldown',
    });
  }

  return {
    handled: false,
    source: null,
    fallbackReason: lastFailureReason ?? 'unavailable',
    attempts,
  };
}
