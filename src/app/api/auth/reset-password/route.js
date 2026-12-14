import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabaseAdmin } from '@/lib/supabase';

export async function POST(request) {
  try {
    const body = await request.json();
    const email = (body.email || '').trim().toLowerCase();
    const otpCode = (body.otp_code || '').trim();
    const newPassword = body.new_password || '';

    if (!email || !otpCode || newPassword.length < 6) {
      return NextResponse.json(
        { error: 'Email, kode OTP, dan password baru (min. 6 karakter) wajib diisi.' },
        { status: 400 }
      );
    }

    const { data: resetRow } = await supabaseAdmin
      .from('password_resets')
      .select('*')
      .eq('email', email)
      .eq('otp_code', otpCode)
      .eq('used', false)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!resetRow) {
      return NextResponse.json({ error: 'Kode OTP tidak valid atau sudah digunakan.' }, { status: 400 });
    }

    if (new Date(resetRow.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: 'Kode OTP sudah kedaluwarsa.' }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    const { error: updateUserErr } = await supabaseAdmin
      .from('users')
      .update({
        password_hash: passwordHash,
        updated_at: new Date().toISOString(),
      })
      .eq('id', resetRow.user_id);

    if (updateUserErr) {
      return NextResponse.json({ error: updateUserErr.message }, { status: 500 });
    }

    await supabaseAdmin
      .from('password_resets')
      .update({ used: true })
      .eq('id', resetRow.id);

    return NextResponse.json({ message: 'Password berhasil diperbarui. Silakan login.' });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}