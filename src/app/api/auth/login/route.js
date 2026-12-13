import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabaseAdmin, signUserToken } from '@/lib/supabase';

export async function POST(request) {
  try {
    const body = await request.json();
    const identifier = (body.identifier || '').trim().toLowerCase();
    const password = body.password || '';
    const fcmToken = body.fcm_token || null;

    if (!identifier || !password) {
      return NextResponse.json(
        { error: 'Email/WhatsApp dan password wajib diisi.' },
        { status: 400 }
      );
    }

    const cleanWa = identifier.replace(/[^0-9]/g, '');
    const filter = cleanWa
      ? `email.eq.${identifier},whatsapp.eq.${cleanWa}`
      : `email.eq.${identifier}`;

    const { data: user } = await supabaseAdmin
      .from('users')
      .select('*')
      .or(filter)
      .maybeSingle();

    if (!user) {
      return NextResponse.json({ error: 'Akun tidak ditemukan.' }, { status: 401 });
    }

    if (!user.is_active) {
      return NextResponse.json({ error: 'Akun dinonaktifkan oleh admin.' }, { status: 403 });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return NextResponse.json({ error: 'Password salah.' }, { status: 401 });
    }

    if (fcmToken && fcmToken !== user.fcm_token) {
      await supabaseAdmin
        .from('users')
        .update({ fcm_token: fcmToken, updated_at: new Date().toISOString() })
        .eq('id', user.id);
    }

    const safeUser = {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      whatsapp: user.whatsapp,
      role: user.role,
    };

    const token = signUserToken(safeUser);
    return NextResponse.json({ token, user: safeUser });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}