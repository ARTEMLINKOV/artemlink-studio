import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { COOKIE_NAME, isHttpsRequest, isSameOriginRequest } from '../../../../lib/auth';
import { deleteSession } from '../../../../lib/store';

export const runtime = 'nodejs';

export async function POST() {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const jar = await cookies();
  await deleteSession(jar.get(COOKIE_NAME)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    secure: await isHttpsRequest(),
    sameSite: 'strict',
    path: '/',
    maxAge: 0
  });
  return response;
}
