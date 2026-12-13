import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyAdminHeader } from '@/lib/supabase';
import { deleteR2FileByUrl } from '@/lib/r2';

export async function GET(request, context) {
  try {
    const { id } = await context.params;

    const { data: product, error } = await supabaseAdmin
      .from('products')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !product) {
      return NextResponse.json({ error: 'Produk tidak ditemukan.' }, { status: 404 });
    }

    const { data: reviews } = await supabaseAdmin
      .from('product_reviews')
      .select('id, rating, comment, image_urls, created_at, users(full_name)')
      .eq('product_id', id)
      .eq('is_hidden', false)
      .order('created_at', { ascending: false })
      .limit(50);

    return NextResponse.json({
      ...product,
      reviews: reviews || [],
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();

    const allowedFields = [
      'sku',
      'name',
      'category',
      'description',
      'delivery_type',
      'price',
      'wholesale_min_qty',
      'wholesale_price',
      'thumbnail_url',
      'gallery_urls',
      'file_r2_key',
      'stock_count',
      'is_active',
    ];

    const updates = { updated_at: new Date().toISOString() };
    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        updates[key] = key === 'sku' ? String(body[key]).trim().toUpperCase() : body[key];
      }
    }

    const { data, error } = await supabaseAdmin
      .from('products')
      .update(updates)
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
    const { data: existing } = await supabaseAdmin
      .from('products')
      .select('thumbnail_url')
      .eq('id', id)
      .single();

    if (existing?.thumbnail_url) {
      await deleteR2FileByUrl(existing.thumbnail_url);
    }

    const { error } = await supabaseAdmin.from('products').delete().eq('id', id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}