import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const { password } = await request.json();
    const expected = process.env.ADMIN_PASSWORD;

    if (!expected) {
      return NextResponse.json(
        {
          error:
            'ADMIN_PASSWORD belum terbaca oleh server. Pastikan file .env.local berada di folder utama barbargame-server lalu restart npm run dev.',
        },
        { status: 500 }
      );
    }

    if (!password || password !== expected) {
      return NextResponse.json(
        { error: 'Password Admin tidak cocok dengan ADMIN_PASSWORD di .env.local.' },
        { status: 401 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}