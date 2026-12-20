import { NextResponse } from 'next/server';

export function POST(request: Request) {
  return NextResponse.redirect(new URL('/', request.url), { status: 303 });
}
