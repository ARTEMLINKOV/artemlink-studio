import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { CUSTOMER_COOKIE_NAME, isHttpsRequest, isSameOriginRequest } from '../../../../lib/auth';
import { deleteCustomerSession } from '../../../../lib/store';

export const runtime = 'nodejs';

export async function POST() {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const jar = await cookies();
  await deleteCustomerSession(jar.get(CUSTOMER_COOKIE_NAME)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CUSTOMER_COOKIE_NAME, '', {
    httpOnly: true,
    secure: await isHttpsRequest(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  });
  return response;
}
