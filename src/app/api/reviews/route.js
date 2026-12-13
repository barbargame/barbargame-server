import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyUserToken, verifyAdminHeader } from '@/lib/supabase';

export async function GET(request) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const { data, error } = await supabaseAdmin
      .from('product_reviews')
      .select('*, users(full_name, email), products(name, sku)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    return NextResponse.json({ reviews: data || [] });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = verifyUserToken(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { order_item_id, rating, comment, image_urls } = await request.json();
    const numericRating = Number(rating);

    if (!order_item_id || numericRating < 1 || numericRating > 5) {
      return NextResponse.json(
        { error: 'Item pesanan dan rating (1-5) wajib diisi.' },
        { status: 400 }
      );
    }

    const { data: orderItem, error: itemErr } = await supabaseAdmin
      .from('order_items')
      .select('id, product_id, orders!inner(user_id, status)')
      .eq('id', order_item_id)
      .single();

    if (itemErr || !orderItem || orderItem.orders.user_id !== user.id) {
      return NextResponse.json({ error: 'Transaksi tidak valid.' }, { status: 403 });
    }

    if (!['paid', 'completed'].includes(orderItem.orders.status)) {
      return NextResponse.json(
        { error: 'Ulasan hanya dapat dikirim setelah pesanan lunas.' },
        { status: 400 }
      );
    }

    const cleanImages = Array.isArray(image_urls) ? image_urls.slice(0, 3) : [];

    const { data, error } = await supabaseAdmin
      .from('product_reviews')
      .insert({
        product_id: orderItem.product_id,
        user_id: user.id,
        order_item_id: orderItem.id,
        rating: numericRating,
        comment: (comment || '').trim(),
        image_urls: cleanImages,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'Anda sudah memberikan ulasan untuk transaksi ini.' },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}