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
  const host = h.get('host');
  if (!host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}
export function sessionCookieOptions(expiresAt: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/', expires: new Date(expiresAt) };
}

export const CUSTOMER_COOKIE_NAME = 'artemlink_customer_session';
export async function getCustomerSession() {
  const jar = await cookies();
  return await customerFromSession(jar.get(CUSTOMER_COOKIE_NAME)?.value);
}
export function customerSessionCookieOptions(expiresAt: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', expires: new Date(expiresAt) };
}
