import { env } from '../config/env.js';
import { forbidden } from '../utils/ApiError.js';

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const sanitizeValue = (value) => {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (FORBIDDEN_PROTO_KEYS.has(key)) continue;
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = sanitizeValue(val);
    }
    return clean;
  }
  return value;
};

/**
 * Strips MongoDB query operators (keys starting with '$' or containing '.')
 * and prototype-pollution keys across body, query, and params.
 */
export const sanitizeRequest = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params);
  }
  next();
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Defends cookie-authenticated state-changing endpoints against cross-site request forgery
 * when auth cookie is sent without a matching Origin/Referer in env.clientUrls.
 */
export const csrfOriginGuard = (req, _res, next) => {
  if (!MUTATING_METHODS.has(req.method)) return next();

  const hasAuthCookie = Boolean(req.cookies?.token);
  const hasBearerHeader = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasAuthCookie || hasBearerHeader) {
    return next();
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  let requestOrigin = originHeader || '';

  if (!requestOrigin && refererHeader) {
    try {
      requestOrigin = new URL(refererHeader).origin;
    } catch {
      requestOrigin = '';
    }
  }

  if (!requestOrigin) {
    if (env.isProd) {
      return next(forbidden('Cross-origin request blocked: missing Origin header', 'CSRF_ORIGIN_REJECTED'));
    }
    return next();
  }

  if (!env.clientUrls.includes(requestOrigin)) {
    return next(forbidden('Cross-origin request blocked', 'CSRF_ORIGIN_REJECTED'));
  }

  return next();
};

/**
 * Escapes user search input before compiling MongoDB $regex to prevent ReDoS.
 */
export const escapeRegex = (input, maxLen = 80) =>
  String(input || '')
    .trim()
    .slice(0, maxLen)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
