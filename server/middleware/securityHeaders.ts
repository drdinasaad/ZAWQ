import type { NextFunction, Request, Response } from 'express';

export interface SecurityHeadersOptions {
  isProduction?: boolean;
  trustProxyEnabled?: boolean;
}

function isRequestHttps(req: Request, trustProxyEnabled: boolean): boolean {
  if (trustProxyEnabled && req.secure) {
    return true;
  }
  const sock = req.socket as { encrypted?: boolean } | undefined;
  return Boolean(sock && sock.encrypted);
}

/**
 * Applies baseline HTTP security headers without breaking cross-origin preview iframes
 * (e.g., Google AI Studio) or authenticated camera access for the shelf scanner.
 * Intentionally omits X-Frame-Options and restrictive CSP frame-ancestors policies.
 */
export function createSecurityHeadersMiddleware(options?: SecurityHeadersOptions) {
  const isProduction = options?.isProduction ?? process.env.NODE_ENV === 'production';
  const trustProxyEnabled = Boolean(options?.trustProxyEnabled);

  return function securityHeaders(req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');

    if (isProduction && isRequestHttps(req, trustProxyEnabled)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
}
