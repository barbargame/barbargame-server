import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabaseAdmin } from '@/lib/supabase';

export async function POST(request) {
  try {
    const body = await request.json();
    const email = (body.email || '').trim().toLowerCase();

    if (!email) {
      return NextResponse.json({ error: 'Email wajib diisi.' }, { status: 400 });
    }

    const { data: user } = await supabaseAdmin
      .from('users')
      .select('id, email, is_active')
      .eq('email', email)
      .maybeSingle();

    if (!user || !user.is_active) {
      return NextResponse.json(
        { error: 'Akun dengan email tersebut tidak ditemukan atau tidak aktif.' },
        { status: 404 }
      );
    }

    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // Membutuhkan tabel `password_resets` di Supabase:
    // columns: id (uuid/serial), user_id (uuid/int8), email (text), otp_code (text), expires_at (timestamptz), used (bool)
    const { error: insertErr } = await supabaseAdmin
      .from('password_resets')
      .insert({
        user_id: user.id,
        email: user.email,
        otp_code: otpCode,
        expires_at: expiresAt,
        used: false,
      });

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    // Catatan: Hubungkan ke layanan email (Resend / Nodemailer / SMTP) jika ingin mengirim OTP otomatis ke email.
    // Selama belum ada provider email terpasang, kembalikan otp_code hanya untuk pengujian awal.
    return NextResponse.json({
      message: 'Kode OTP reset password dibuat (berlaku 15 menit).',
      otp_code: otpCode,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}