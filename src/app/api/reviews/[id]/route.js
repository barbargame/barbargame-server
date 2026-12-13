import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyAdminHeader } from '@/lib/supabase';
import { deleteR2FileByUrl } from '@/lib/r2';

export async function PATCH(request, context) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const { id } = await context.params;
    const { is_hidden } = await request.json();

    const { data, error } = await supabaseAdmin
      .from('product_reviews')
      .update({ is_hidden: Boolean(is_hidden) })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request, context) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const { id } = await context.params;
    const { data: review } = await supabaseAdmin
      .from('product_reviews')
      .select('image_urls')
      .eq('id', id)
      .single();

    if (Array.isArray(review?.image_urls)) {
      for (const url of review.image_urls) {
        await deleteR2FileByUrl(url);
      }
    }

    const { error } = await supabaseAdmin.from('product_reviews').delete().eq('id', id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}