import { NextResponse } from 'next/server';
import { supabaseAdmin, verifyUserToken, verifyAdminHeader } from '@/lib/supabase';
import { sendPushNotification } from '@/lib/fcm';

export async function GET(request) {
  try {
    const isAdmin = verifyAdminHeader(request);
    const user = verifyUserToken(request);
    const { searchParams } = new URL(request.url);
    const targetRoomId = searchParams.get('room_user_id');

    if (!isAdmin && !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Admin melihat daftar pembeli yang pernah chat
    if (isAdmin && !targetRoomId) {
      const { data: rooms, error } = await supabaseAdmin
        .from('chat_messages')
        .select('room_user_id, message, created_at, is_read, sender_role, users(id, full_name, email, whatsapp)')
        .order('created_at', { ascending: false })
        .limit(300);

      if (error) throw error;

      const uniqueRooms = [];
      const seen = new Set();
      for (const row of rooms || []) {
        if (!seen.has(row.room_user_id) && row.users) {
          seen.add(row.room_user_id);
          uniqueRooms.push({
            user: row.users,
            last_message: row.message || '[Gambar]',
            last_at: row.created_at,
            unread: row.sender_role === 'buyer' && !row.is_read,
          });
        }
      }

      return NextResponse.json({ rooms: uniqueRooms });
    }

    const roomId = isAdmin ? targetRoomId : user.id;

    const { data: messages, error } = await supabaseAdmin
      .from('chat_messages')
      .select('*, products(id, sku, name, price, thumbnail_url)')
      .eq('room_user_id', roomId)
      .order('created_at', { ascending: true })
      .limit(200);

    if (error) throw error;

    await supabaseAdmin
      .from('chat_messages')
      .update({ is_read: true })
      .eq('room_user_id', roomId)
      .eq('sender_role', isAdmin ? 'buyer' : 'admin')
      .eq('is_read', false);

    return NextResponse.json({ messages: messages || [] });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const isAdmin = verifyAdminHeader(request);
    const user = verifyUserToken(request);

    if (!isAdmin && !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { room_user_id, product_id, message, image_url } = await request.json();
    const targetRoomId = isAdmin ? room_user_id : user.id;

    if (!targetRoomId || (!message && !image_url)) {
      return NextResponse.json({ error: 'Pesan atau gambar wajib diisi.' }, { status: 400 });
    }

    const { data: saved, error } = await supabaseAdmin
      .from('chat_messages')
      .insert({
        room_user_id: targetRoomId,
        sender_role: isAdmin ? 'admin' : 'buyer',
        product_id: product_id || null,
        message: message ? String(message).trim() : null,
        image_url: image_url || null,
      })
      .select('*, products(id, sku, name, price, thumbnail_url)')
      .single();

    if (error) throw error;

    // Jika admin membalas, kirim Push Notification ke HP pembeli
    if (isAdmin) {
      const { data: buyer } = await supabaseAdmin
        .from('users')
        .select('fcm_token')
        .eq('id', targetRoomId)
        .single();

      if (buyer?.fcm_token) {
        await sendPushNotification(
          buyer.fcm_token,
          'Balasan dari Admin BarbarGame',
          message ? String(message).slice(0, 100) : 'Admin mengirim gambar.',
          { type: 'chat_reply' }
        );
      }
    }

    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}