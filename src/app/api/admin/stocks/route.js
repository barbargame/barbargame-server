import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyAdminHeader } from '@/lib/supabase';

export async function POST(request) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const { product_id, codes_text } = await request.json();
    if (!product_id || !codes_text) {
      return NextResponse.json(
        { error: 'product_id dan daftar kode wajib diisi.' },
        { status: 400 }
      );
    }

    const lines = String(codes_text)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return NextResponse.json({ error: 'Tidak ada kode valid.' }, { status: 400 });
    }

    const rows = lines.map((secret_content) => ({
      product_id,
      secret_content,
      status: 'available',
    }));

    const { error } = await supabaseAdmin.from('digital_stocks').insert(rows);
    if (error) throw error;

    return NextResponse.json({ added: rows.length }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}