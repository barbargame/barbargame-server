import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabaseAdmin, signUserToken } from '@/lib/supabase';

export async function POST(request) {
  try {
    const body = await request.json();
    const fullName = (body.full_name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const whatsapp = (body.whatsapp || '').trim().replace(/[^0-9]/g, '');
    const password = body.password || '';
    const fcmToken = body.fcm_token || null;

    if (!fullName || !email || !whatsapp || password.length < 6) {
      return NextResponse.json(
        { error: 'Nama, email, WhatsApp, dan password (min. 6 karakter) wajib diisi.' },
        { status: 400 }
      );
    }

    const { data: existing } = await supabaseAdmin
      .from('users')
      .select('id')
      .or(`email.eq.${email},whatsapp.eq.${whatsapp}`)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: 'Email atau nomor WhatsApp sudah terdaftar.' },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const { data: newUser, error } = await supabaseAdmin
      .from('users')
      .insert({
        full_name: fullName,
        email,
        whatsapp,
        password_hash: passwordHash,
        fcm_token: fcmToken,
        role: 'buyer',
      })
      .select('id, full_name, email, whatsapp, role, created_at')
      .single();

    if (error) throw error;

    const token = signUserToken(newUser);
    return NextResponse.json({ token, user: newUser }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}