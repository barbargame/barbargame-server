import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET() {
  try {
    const { data, error } = await supabaseAdmin
      .from('app_versions')
      .select('version_code, version_name, apk_download_url, release_notes, is_force_update')
      .order('version_code', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return NextResponse.json({
        version_code: 0,
        version_name: 'Belum ada versi dirilis',
        apk_download_url: '-',
        release_notes: '',
        is_force_update: false,
      });
    }

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}