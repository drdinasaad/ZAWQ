import { CodOrderStatus } from '../shared/orderConstants';
import { CodOrder, CodShippingConfig } from '../types';
import { AuthTokenSourceUser } from './apiClient';
import { auth } from './firebase';

export interface OrderApiClientDeps {
  getCurrentUser: () => AuthTokenSourceUser | null;
  fetchImpl: typeof fetch;
}

const defaultDeps: OrderApiClientDeps = {
  getCurrentUser: () => auth.currentUser,
  fetchImpl: (...args) => fetch(...args),
};

export interface CreateCodOrderPayload {
  idempotencyKey: string;
  items: Array<{ productId: string; quantity: number }>;
  customer: {
    fullName: string;
    phone: string;
    governorate: string;
    city: string;
    addressLine: string;
    notes?: string;
  };
}

export interface IneligibleOrderItemError {
  productId: string;
  reasonCode: string;
  messageEn: string;
  messageAr: string;
}

export interface CreateCodOrderResult {
  ok: boolean;
  status: number;
  order?: CodOrder;
  deduplicated?: boolean;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
  ineligibleItems?: IneligibleOrderItemError[];
  iamLimitation?: boolean;
}

export interface ShippingConfigResult {
  ok: boolean;
  status: number;
  shippingConfig?: CodShippingConfig;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
}

export interface OrdersListResult {
  ok: boolean;
  status: number;
  orders: CodOrder[];
  authRequired?: boolean;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
  iamLimitation?: boolean;
}

export interface UpdateOrderStatusResult {
  ok: boolean;
  status: number;
  order?: CodOrder;
  authRequired?: boolean;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
  iamLimitation?: boolean;
}

async function safeJson<T>(response: Response): Promise<T | null> {
  try {
    const raw = await response.text();
    if (!raw || !raw.trim()) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function getSignedInNonAnonymousUser(
  deps: OrderApiClientDeps
): AuthTokenSourceUser | null {
  const user = deps.getCurrentUser();
  if (!user || user.isAnonymous || !user.uid) {
    return null;
  }
  return user;
}

async function sendSignedInRequest<T>(
  method: 'GET' | 'PATCH' | 'POST',
  url: string,
  payload: Record<string, unknown> | undefined,
  deps: OrderApiClientDeps
): Promise<{
  response: Response | null;
  data: (T & { error?: string; messageEn?: string; messageAr?: string; iamLimitation?: boolean }) | null;
  authRequired: boolean;
}> {
  const user = getSignedInNonAnonymousUser(deps);
  if (!user) {
    return { response: null, data: null, authRequired: true };
  }

  let token: string;
  try {
    token = await user.getIdToken(false);
  } catch {
    return { response: null, data: null, authRequired: true };
  }

  if (!token) {
    return { response: null, data: null, authRequired: true };
  }

  const execute = (bearer: string) =>
    deps.fetchImpl(url, {
      method,
      headers: {
        ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${bearer}`,
      },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
    });

  let response = await execute(token);
  if (response.status === 401) {
    try {
      const freshToken = await user.getIdToken(true);
      if (freshToken && freshToken !== token) {
        response = await execute(freshToken);
      }
    } catch {
      // Keep original 401 response
    }
  }

  const data = await safeJson<
    T & { error?: string; messageEn?: string; messageAr?: string; iamLimitation?: boolean }
  >(response);

  return {
    response,
    data,
    authRequired: response.status === 401,
  };
}

export async function fetchCodShippingConfig(
  deps: OrderApiClientDeps = defaultDeps
): Promise<ShippingConfigResult> {
  try {
    const response = await deps.fetchImpl('/api/orders/shipping-config', {
      method: 'GET',
    });
    const data = await safeJson<{
      shippingConfig?: CodShippingConfig;
      error?: string;
      messageEn?: string;
      messageAr?: string;
    }>(response);

    if (!response.ok || !data?.shippingConfig) {
      return {
        ok: false,
        status: response.status,
        errorCode: data?.error || 'SHIPPING_CONFIG_UNAVAILABLE',
        messageEn: data?.messageEn || 'Could not load current shipping fee.',
        messageAr: data?.messageAr || 'تعذر تحميل رسوم الشحن الحالية.',
      };
    }

    return {
      ok: true,
      status: response.status,
      shippingConfig: data.shippingConfig,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading shipping fee. Please retry.',
      messageAr: 'تعذر الاتصال بالخادم لتحميل رسوم الشحن. يرجى المحاولة مرة أخرى.',
    };
  }
}

export async function submitCodOrder(
  payload: CreateCodOrderPayload,
  deps: OrderApiClientDeps = defaultDeps
): Promise<CreateCodOrderResult> {
  const user = getSignedInNonAnonymousUser(deps);
  let token: string | null = null;

  if (user) {
    try {
      token = await user.getIdToken(false);
    } catch {
      token = null;
    }
  }

  const execute = (bearer: string | null) =>
    deps.fetchImpl('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(payload),
    });

  try {
    let response = await execute(token);
    if (response.status === 401 && user) {
      try {
        const refreshed = await user.getIdToken(true);
        if (refreshed && refreshed !== token) {
          response = await execute(refreshed);
        }
      } catch {
        // Keep 401 response
      }
    }

    const data = await safeJson<{
      order?: CodOrder;
      deduplicated?: boolean;
      error?: string;
      messageEn?: string;
      messageAr?: string;
      ineligibleItems?: IneligibleOrderItemError[];
      iamLimitation?: boolean;
    }>(response);

    if (!response.ok || !data?.order) {
      return {
        ok: false,
        status: response.status,
        errorCode: data?.error || 'ORDER_SUBMIT_FAILED',
        messageEn: data?.messageEn || 'Could not place your order. Please check your details and retry.',
        messageAr: data?.messageAr || 'تعذر تأكيد الطلب. يرجى مراجعة البيانات والمحاولة مرة أخرى.',
        ineligibleItems: data?.ineligibleItems,
        iamLimitation: Boolean(data?.iamLimitation),
      };
    }

    return {
      ok: true,
      status: response.status,
      order: data.order,
      deduplicated: Boolean(data.deduplicated),
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Connection error while submitting your order. Your bag was preserved so you can retry safely.',
      messageAr: 'حدث خطأ في الاتصال أثناء إرسال الطلب. تم الاحتفاظ بسلتكِ ويمكنكِ المحاولة مرة أخرى بأمان.',
    };
  }
}

export async function fetchMyCodOrders(
  deps: OrderApiClientDeps = defaultDeps
): Promise<OrdersListResult> {
  try {
    const res = await sendSignedInRequest<{ orders?: CodOrder[] }>(
      'GET',
      '/api/orders/my',
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        orders: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Sign in to view your order history.',
        messageAr: res.data?.messageAr || 'سجلي الدخول لعرض سجل طلباتكِ.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        orders: [],
        errorCode: res.data?.error || 'ORDER_LIST_FAILED',
        messageEn: res.data?.messageEn || 'Failed to load orders.',
        messageAr: res.data?.messageAr || 'تعذر تحميل الطلبات.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      orders: Array.isArray(res.data?.orders) ? res.data.orders : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      orders: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading orders.',
      messageAr: 'تعذر الاتصال بالخادم لتحميل الطلبات.',
    };
  }
}

export async function fetchAdminCodOrders(
  deps: OrderApiClientDeps = defaultDeps
): Promise<OrdersListResult> {
  try {
    const res = await sendSignedInRequest<{ orders?: CodOrder[] }>(
      'GET',
      '/api/admin/orders',
      undefined,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        orders: [],
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
        messageAr: res.data?.messageAr || 'يلزم تسجيل دخول الإدارة.',
      };
    }
    if (!res.response.ok) {
      return {
        ok: false,
        status: res.response.status,
        orders: [],
        errorCode: res.data?.error || 'ADMIN_ORDERS_LOAD_FAILED',
        messageEn: res.data?.messageEn || 'Failed to load store orders.',
        messageAr: res.data?.messageAr || 'تعذر تحميل طلبات المتجر.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      orders: Array.isArray(res.data?.orders) ? res.data.orders : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      orders: [],
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while loading admin orders.',
      messageAr: 'حدث خطأ في الشبكة أثناء تحميل الطلبات.',
    };
  }
}

export async function updateAdminCodOrderStatus(
  orderId: string,
  payload: { status: CodOrderStatus; note?: string; trackingNumber?: string },
  deps: OrderApiClientDeps = defaultDeps
): Promise<UpdateOrderStatusResult> {
  try {
    const res = await sendSignedInRequest<{ order?: CodOrder }>(
      'PATCH',
      `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin session expired. Please sign in again.',
        messageAr: res.data?.messageAr || 'انتهت جلسة الإدارة. يرجى تسجيل الدخول مرة أخرى.',
      };
    }
    if (!res.response.ok || !res.data?.order) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'ORDER_STATUS_UPDATE_FAILED',
        messageEn: res.data?.messageEn || 'Could not update order status.',
        messageAr: res.data?.messageAr || 'تعذر تحديث حالة الطلب.',
        iamLimitation: Boolean(res.data?.iamLimitation),
      };
    }
    return {
      ok: true,
      status: res.response.status,
      order: res.data.order,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while updating order status.',
      messageAr: 'حدث خطأ في الاتصال أثناء تحديث حالة الطلب.',
    };
  }
}

export async function updateAdminCodShippingConfig(
  payload: { shippingFeeEgp: number; codEnabled?: boolean },
  deps: OrderApiClientDeps = defaultDeps
): Promise<ShippingConfigResult> {
  try {
    const res = await sendSignedInRequest<{ shippingConfig?: CodShippingConfig }>(
      'PATCH',
      '/api/admin/shipping-config',
      payload,
      deps
    );
    if (res.authRequired || !res.response) {
      return {
        ok: false,
        status: 401,
        errorCode: res.data?.error || 'AUTH_REQUIRED',
        messageEn: res.data?.messageEn || 'Admin sign-in is required.',
        messageAr: res.data?.messageAr || 'يلزم تسجيل دخول الإدارة.',
      };
    }
    if (!res.response.ok || !res.data?.shippingConfig) {
      return {
        ok: false,
        status: res.response.status,
        errorCode: res.data?.error || 'SHIPPING_CONFIG_UPDATE_FAILED',
        messageEn: res.data?.messageEn || 'Could not update shipping settings.',
        messageAr: res.data?.messageAr || 'تعذر تحديث إعدادات الشحن.',
      };
    }
    return {
      ok: true,
      status: res.response.status,
      shippingConfig: res.data.shippingConfig,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      messageEn: 'Network error while saving shipping settings.',
      messageAr: 'حدث خطأ في الاتصال أثناء حفظ إعدادات الشحن.',
    };
  }
}
