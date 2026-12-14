import { cookies, headers } from 'next/headers';
import { sessionIsValid, customerFromSession } from './store';

export const COOKIE_NAME = 'artemlink_owner_session';
export async function getOwnerSession() {
  const jar = await cookies();
  return await sessionIsValid(jar.get(COOKIE_NAME)?.value) ? jar.get(COOKIE_NAME)?.value : undefined;
}
export async function isSameOriginRequest() {
  const h = await headers();
  const origin = h.get('origin');
  if (!origin) return false;

  const host = (h.get('x-forwarded-host') || h.get('host') || '').split(',')[0].trim().toLowerCase();
  if (!host) return false;

  // Cloudflare Tunnel forwards the visitor's original scheme in X-Forwarded-Proto.
  // The local Electron server is plain HTTP, so request.url alone is not authoritative.
  const forwardedProto = (h.get('x-forwarded-proto') || 'http').split(',')[0].trim().toLowerCase();
  if (forwardedProto !== 'http' && forwardedProto !== 'https') return false;

  try {
    const originUrl = new URL(origin);
    return originUrl.host.toLowerCase() === host && originUrl.protocol === `${forwardedProto}:`;
  } catch {
    return false;
  }
}
export async function isHttpsRequest() {
  const h = await headers();
  const origin = h.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function sessionCookieOptions(expiresAt: number) {
  return { httpOnly: true, secure: await isHttpsRequest(), sameSite: 'strict' as const, path: '/', expires: new Date(expiresAt) };
}

export const CUSTOMER_COOKIE_NAME = 'artemlink_customer_session';
export async function getCustomerSession() {
  const jar = await cookies();
  return await customerFromSession(jar.get(CUSTOMER_COOKIE_NAME)?.value);
}
export async function customerSessionCookieOptions(expiresAt: number) {
  return { httpOnly: true, secure: await isHttpsRequest(), sameSite: 'lax' as const, path: '/', expires: new Date(expiresAt) };
}
