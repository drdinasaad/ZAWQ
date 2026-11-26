import type { NextFunction, Request, Response } from 'express';

/**
 * Ensures Content-Type is application/json on POST API routes.
 */
export function requireJsonContentType(req: Request, res: Response, next: NextFunction): void {
  if (!req.is('application/json')) {
    res.status(415).json({
      error: 'UNSUPPORTED_MEDIA_TYPE',
      messageEn: 'Content-Type must be application/json.',
      messageAr: 'يجب أن يكون نوع المحتوى application/json.',
    });
    return;
  }
  next();
}

/**
 * Explicit JSON 404 handler for unknown /api/* routes so they never fall through
 * to Vite dev middleware or SPA index.html.
 */
export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: 'API_ROUTE_NOT_FOUND',
  });
}

interface HttpLikeError {
  status?: number;
  statusCode?: number;
  type?: string;
  name?: string;
}

/**
 * Sanitized Express 4 error middleware for API routes.
 * Never exposes stack traces, file paths, API keys, or raw request payloads.
 */
export function apiErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const httpErr = (err && typeof err === 'object' ? err : {}) as HttpLikeError;
  const status =
    typeof httpErr.status === 'number'
      ? httpErr.status
      : typeof httpErr.statusCode === 'number'
      ? httpErr.statusCode
      : 500;

  if (httpErr.type === 'entity.too.large' || status === 413) {
    res.status(413).json({
      error: 'PAYLOAD_TOO_LARGE',
      messageEn: 'Request payload exceeds the maximum allowed size limit.',
      messageAr: 'حجم الطلب يتجاوز الحد الأقصى المسموح به.',
    });
    return;
  }

  if (
    httpErr.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && status === 400)
  ) {
    res.status(400).json({
      error: 'INVALID_JSON',
      messageEn: 'Malformed JSON in request body.',
      messageAr: 'صيغة JSON في الطلب غير صالحة.',
    });
    return;
  }

  if (httpErr.type === 'charset.unsupported' || httpErr.type === 'encoding.unsupported' || status === 415) {
    res.status(415).json({
      error: 'UNSUPPORTED_MEDIA_TYPE',
      messageEn: 'Unsupported Content-Type or encoding.',
      messageAr: 'نوع المحتوى أو الترميز غير مدعوم.',
    });
    return;
  }

  if (status === 429) {
    res.status(429).json({
      error: 'RATE_LIMIT_EXCEEDED',
      messageEn: 'Too many requests. Please try again shortly.',
      messageAr: 'تم تجاوز الحد المسموح من الطلبات مؤقتاً.',
    });
    return;
  }

  const safeType = typeof httpErr.name === 'string' ? httpErr.name : 'Error';
  console.error(`[API_ERROR] unexpected failure type=${safeType}`);

  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    messageEn: 'An unexpected error occurred while processing the request.',
    messageAr: 'حدث خطأ غير متوقع أثناء معالجة الطلب.',
  });
}
