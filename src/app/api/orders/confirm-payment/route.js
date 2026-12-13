import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyAdminHeader } from '@/lib/supabase';
import { sendPushNotification } from '@/lib/fcm';

export async function POST(request) {
  try {
    if (!verifyAdminHeader(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { invoice_number, payment_reference } = await request.json();
    if (!invoice_number) {
      return NextResponse.json({ error: 'invoice_number wajib diisi.' }, { status: 400 });
    }

    const { data: order, error: orderErr } = await supabaseAdmin
      .from('orders')
      .select('*, users(fcm_token, full_name), order_items(*, products(*))')
      .eq('invoice_number', invoice_number)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ error: 'Invoice tidak ditemukan.' }, { status: 404 });
    }

    if (order.status === 'paid' || order.status === 'completed') {
      return NextResponse.json({ message: 'Pesanan sudah lunas sebelumnya.', order });
    }

    for (const item of order.order_items) {
      const prod = item.products;
      let deliveredPayload = [];

      if (prod.delivery_type === 'voucher_code') {
        const { data: claimed, error: claimErr } = await supabaseAdmin.rpc(
          'claim_digital_codes',
          {
            p_product_id: prod.id,
            p_order_item_id: item.id,
            p_qty: item.quantity,
          }
        );
        if (claimErr) throw claimErr;
        deliveredPayload = (claimed || []).map((c) => c.secret_content);
      } else if (prod.delivery_type === 'download_file') {
        deliveredPayload = prod.file_r2_key
          ? [`${process.env.R2_PUBLIC_URL}/${prod.file_r2_key}`]
          : ['File siap diunduh'];
        await supabaseAdmin
          .from('products')
          .update({ stock_count: Math.max(0, prod.stock_count - item.quantity) })
          .eq('id', prod.id);
      } else {
        deliveredPayload = ['Pesanan sedang diproses manual oleh admin.'];
        await supabaseAdmin
          .from('products')
          .update({ stock_count: Math.max(0, prod.stock_count - item.quantity) })
          .eq('id', prod.id);
      }

      await supabaseAdmin
        .from('order_items')
        .update({ delivered_payload: deliveredPayload })
        .eq('id', item.id);

      await supabaseAdmin
        .from('products')
        .update({ sold_count: (prod.sold_count || 0) + item.quantity })
        .eq('id', prod.id);
    }

    const { data: updatedOrder } = await supabaseAdmin
      .from('orders')
      .update({
        status: 'completed',
        payment_reference: payment_reference || 'MANUAL-CONFIRM',
        paid_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .select('*, order_items(*)')
      .single();

    if (order.users?.fcm_token) {
      await sendPushNotification(
        order.users.fcm_token,
        'Pembayaran Lunas & Produk Terkirim!',
        `Pesanan ${order.invoice_number} sudah selesai. Buka Riwayat Pesanan untuk melihat kode/file Anda.`,
        { type: 'order_completed', invoice_number: order.invoice_number }
      );
    }

    return NextResponse.json({ order: updatedOrder });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}