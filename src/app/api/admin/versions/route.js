import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyAdminHeader } from '@/lib/supabase';

export async function POST(request) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const { version_code, version_name, apk_download_url, release_notes, is_force_update } =
      await request.json();

    if (!version_code || !version_name || !apk_download_url) {
      return NextResponse.json(
        { error: 'version_code, version_name, dan apk_download_url wajib diisi.' },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from('app_versions')
      .upsert(
        {
          version_code: Number(version_code),
          version_name: String(version_name).trim(),
          apk_download_url: String(apk_download_url).trim(),
          release_notes: release_notes || '',
          is_force_update: Boolean(is_force_update),
        },
        { onConflict: 'version_code' }
      )
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}