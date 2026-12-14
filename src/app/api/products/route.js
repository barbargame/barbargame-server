import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyAdminHeader } from '@/lib/supabase';

function normalizeImages(rawList, fallbackThumbnail = null) {
  const source = Array.isArray(rawList) ? rawList : [];
  const cleaned = source
    .filter((u) => typeof u === 'string' && u.trim().length > 0)
    .map((u) => u.trim())
    .slice(0, 8);

  if (cleaned.length === 0 && typeof fallbackThumbnail === 'string' && fallbackThumbnail.trim()) {
    cleaned.push(fallbackThumbnail.trim());
  }

  return cleaned.slice(0, 8);
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    const category = (searchParams.get('category') || '').trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '30', 10)));
    const isAdmin = verifyAdminHeader(request);

    let query = supabaseAdmin
      .from('products')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (!isAdmin) {
      query = query.eq('is_active', true);
    }

    if (category && category !== 'Semua') {
      query = query.eq('category', category);
    }

    if (q) {
      query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%`);
    }

    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) throw error;
    return NextResponse.json({
      items: data || [],
      total: count || 0,
      page,
      limit,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Akses khusus admin.' }, { status: 401 });
    }

    const body = await request.json();

    // Mode 1: Import Massal Array (dari Excel/CSV)
    if (Array.isArray(body.items)) {
      const rows = body.items
        .filter((item) => item.sku && item.name)
        .map((item) => {
          const imgs = normalizeImages(item.image_urls ?? item.gallery_urls, item.thumbnail_url);
          const thumb =
            (typeof item.thumbnail_url === 'string' && item.thumbnail_url.trim()) ||
            imgs[0] ||
            null;

          return {
            sku: String(item.sku).trim().toUpperCase(),
            name: String(item.name).trim(),
            category: String(item.category || 'Umum').trim(),
            description: item.description ? String(item.description) : '',
            delivery_type: ['voucher_code', 'download_file', 'manual_process'].includes(
              item.delivery_type
            )
              ? item.delivery_type
              : 'voucher_code',
            price: Number(item.price || 0),
            wholesale_min_qty: Number(item.wholesale_min_qty || 0),
            wholesale_price: item.wholesale_price ? Number(item.wholesale_price) : null,
            thumbnail_url: thumb,
            gallery_urls: imgs,
            image_urls: imgs,
            file_r2_key: item.file_r2_key || null,
            stock_count: Number(item.stock_count || 0),
            is_active: item.is_active !== false,
            updated_at: new Date().toISOString(),
          };
        });

      const { data, error } = await supabaseAdmin
        .from('products')
        .upsert(rows, { onConflict: 'sku' })
        .select();

      if (error) throw error;
      return NextResponse.json({ imported: data.length, items: data }, { status: 201 });
    }

    // Mode 2: Tambah Produk Satuan (maks. 8 foto)
    const imgs = normalizeImages(body.image_urls ?? body.gallery_urls, body.thumbnail_url);
    const thumb =
      (typeof body.thumbnail_url === 'string' && body.thumbnail_url.trim()) ||
      imgs[0] ||
      null;

    const payload = {
      sku: String(body.sku || '').trim().toUpperCase(),
      name: String(body.name || '').trim(),
      category: String(body.category || 'Umum').trim(),
      description: body.description || '',
      delivery_type: body.delivery_type || 'voucher_code',
      price: Number(body.price || 0),
      wholesale_min_qty: Number(body.wholesale_min_qty || 0),
      wholesale_price: body.wholesale_price ? Number(body.wholesale_price) : null,
      thumbnail_url: thumb,
      gallery_urls: imgs,
      image_urls: imgs,
      file_r2_key: body.file_r2_key || null,
      stock_count: Number(body.stock_count || 0),
      is_active: body.is_active !== false,
    };

    if (!payload.sku || !payload.name) {
      return NextResponse.json({ error: 'SKU dan nama produk wajib diisi.' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('products')
      .insert(payload)
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}