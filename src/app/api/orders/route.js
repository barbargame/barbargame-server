import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyUserToken, verifyAdminHeader } from '@/lib/supabase';

export async function GET(request) {
  try {
    const isAdmin = verifyAdminHeader(request);
    const user = verifyUserToken(request);

    if (!isAdmin && !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let query = supabaseAdmin
      .from('orders')
      .select('*, users(full_name, email, whatsapp), order_items(*)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (!isAdmin) {
      query = query.eq('user_id', user.id);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ orders: data || [] });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = verifyUserToken(request);
    if (!user) {
      return NextResponse.json({ error: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }

    const { items, delivery_email, delivery_whatsapp, payment_method } = await request.json();
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Keranjang kosong.' }, { status: 400 });
    }

    const productIds = items.map((i) => i.product_id);
    const { data: products, error: prodErr } = await supabaseAdmin
      .from('products')
      .select('*')
      .in('id', productIds)
      .eq('is_active', true);

    if (prodErr) throw prodErr;

    const productMap = new Map(products.map((p) => [p.id, p]));
    let totalAmount = 0;
    const preparedItems = [];

    for (const item of items) {
      const prod = productMap.get(item.product_id);
      const qty = Math.max(1, parseInt(item.quantity || 1, 10));

      if (!prod) {
        return NextResponse.json({ error: 'Produk tidak tersedia.' }, { status: 400 });
      }
      if (prod.stock_count < qty) {
        return NextResponse.json(
          { error: `Stok ${prod.name} tidak mencukupi (tersisa ${prod.stock_count}).` },
          { status: 400 }
        );
      }

      const isWholesale =
        prod.wholesale_min_qty > 0 &&
        prod.wholesale_price &&
        qty >= prod.wholesale_min_qty;
      const unitPrice = Number(isWholesale ? prod.wholesale_price : prod.price);
      totalAmount += unitPrice * qty;

      preparedItems.push({
        product_id: prod.id,
        product_name_snapshot: prod.name,
        sku_snapshot: prod.sku,
        quantity: qty,
        unit_price: unitPrice,
      });
    }

    const invoiceNumber = `INV-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const expiredAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const { data: order, error: orderErr } = await supabaseAdmin
      .from('orders')
      .insert({
        invoice_number: invoiceNumber,
        user_id: user.id,
        delivery_email: delivery_email || user.email,
        delivery_whatsapp: delivery_whatsapp || '',
        total_amount: totalAmount,
        payment_method: payment_method || 'QRIS',
        status: 'pending',
        expired_at: expiredAt,
      })
      .select()
      .single();

    if (orderErr) throw orderErr;

    const orderItemsRows = preparedItems.map((pi) => ({
      ...pi,
      order_id: order.id,
    }));

    const { data: insertedItems, error: itemsErr } = await supabaseAdmin
      .from('order_items')
      .insert(orderItemsRows)
      .select();

    if (itemsErr) throw itemsErr;

    return NextResponse.json(
      { order: { ...order, order_items: insertedItems } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}