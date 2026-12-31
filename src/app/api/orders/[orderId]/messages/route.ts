import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import {
  isValidUuid,
  resolveOrderChatSenderRole,
  sanitizeOrderChatMessage,
} from '@/lib/order-chat';

export const dynamic = 'force-dynamic';

const postBodySchema = z.object({
  message: z.string(),
  asAdmin: z.boolean().optional().default(false),
});

async function checkIsAdmin(supabase: ReturnType<typeof getSupabaseAdminClient>, userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(data);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const user = await requireBuyer(request);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const { orderId } = await context.params;
  if (!isValidUuid(orderId)) {
    return NextResponse.json({ error: 'ID pesanan tidak valid.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const [{ data: order, error: ordErr }, isAdmin] = await Promise.all([
    supabase
      .from('orders')
      .select('id, order_code, product_name_snapshot, buyer_user_id, seller_id, status')
      .eq('id', orderId)
      .maybeSingle(),
    checkIsAdmin(supabase, user.userId),
  ]);

  if (ordErr) {
    return NextResponse.json({ error: 'Gagal memeriksa pesanan.' }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  const url = new URL(request.url);
  const viewerHint = (url.searchParams.get('as') || '').trim().toLowerCase();
  const role = resolveOrderChatSenderRole({
    userId: user.userId,
    buyerUserId: order.buyer_user_id ? String(order.buyer_user_id) : null,
    sellerId: order.seller_id ? String(order.seller_id) : null,
    isAdmin,
    asAdmin: viewerHint === 'admin',
  });

  if (!role) {
    return NextResponse.json(
      { error: 'Kamu tidak punya akses ke chat pesanan ini.' },
      { status: 403 }
    );
  }

  const [{ data: rows, error: msgErr }, { data: sellerRow }] = await Promise.all([
    supabase
      .from('order_messages')
      .select('id, sender_role, message, created_at')
      .eq('order_id', order.id)
      .order('created_at', { ascending: true })
      .limit(200),
    order.seller_id
      ? supabase
          .from('seller_profiles')
          .select('shop_name')
          .eq('user_id', order.seller_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (msgErr) {
    return NextResponse.json({ error: 'Gagal memuat riwayat chat.' }, { status: 500 });
  }

  // Tandai pesan sudah dibaca sesuai peran penonton saat ini (non-blocking).
  try {
    if (role === 'buyer') {
      await supabase
        .from('order_messages')
        .update({ is_read_by_buyer: true })
        .eq('order_id', order.id)
        .neq('sender_role', 'buyer')
        .eq('is_read_by_buyer', false);
    } else if (role === 'seller') {
      await supabase
        .from('order_messages')
        .update({ is_read_by_seller: true })
        .eq('order_id', order.id)
        .neq('sender_role', 'seller')
        .eq('is_read_by_seller', false);
    } else if (role === 'admin') {
      await supabase
        .from('order_messages')
        .update({ is_read_by_admin: true })
        .eq('order_id', order.id)
        .eq('is_read_by_admin', false);
    }
  } catch {
    // Non-blocking read receipt update
  }

  return NextResponse.json({
    order: {
      id: order.id,
      orderCode: order.order_code,
      productName: order.product_name_snapshot,
      shopName: sellerRow?.shop_name || 'RAPUNEO Official',
      status: order.status,
    },
    viewerRole: role,
    messages: (rows || []).map((m) => ({
      id: String(m.id),
      senderRole: m.sender_role as 'buyer' | 'seller' | 'admin',
      message: String(m.message),
      createdAt: String(m.created_at),
    })),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const user = await requireBuyer(request);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const { orderId } = await context.params;
  if (!isValidUuid(orderId)) {
    return NextResponse.json({ error: 'ID pesanan tidak valid.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsedBody = postBodySchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: 'Isi pesan tidak valid.' }, { status: 400 });
  }

  const cleanMsg = sanitizeOrderChatMessage(parsedBody.data.message);
  if (!cleanMsg.ok) {
    return NextResponse.json({ error: cleanMsg.error }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const [{ data: order, error: ordErr }, isAdmin] = await Promise.all([
    supabase
      .from('orders')
      .select('id, order_code, product_name_snapshot, buyer_user_id, seller_id')
      .eq('id', orderId)
      .maybeSingle(),
    checkIsAdmin(supabase, user.userId),
  ]);

  if (ordErr) {
    return NextResponse.json({ error: 'Gagal memeriksa pesanan.' }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  const senderRole = resolveOrderChatSenderRole({
    userId: user.userId,
    buyerUserId: order.buyer_user_id ? String(order.buyer_user_id) : null,
    sellerId: order.seller_id ? String(order.seller_id) : null,
    isAdmin,
    asAdmin: parsedBody.data.asAdmin,
  });

  if (!senderRole) {
    return NextResponse.json(
      { error: 'Kamu tidak punya akses untuk mengirim pesan di pesanan ini.' },
      { status: 403 }
    );
  }

  const { data: inserted, error: insErr } = await supabase
    .from('order_messages')
    .insert({
      order_id: order.id,
      sender_user_id: user.userId,
      sender_role: senderRole,
      message: cleanMsg.text,
      is_read_by_buyer: senderRole === 'buyer',
      is_read_by_seller: senderRole === 'seller',
      is_read_by_admin: senderRole === 'admin',
    })
    .select('id, sender_role, message, created_at')
    .single();

  if (insErr || !inserted) {
    return NextResponse.json({ error: 'Gagal mengirim pesan.' }, { status: 500 });
  }

  // Kirim notifikasi ke pembeli jika penjual atau admin yang membalas
  if ((senderRole === 'seller' || senderRole === 'admin') && order.buyer_user_id) {
    try {
      await supabase.from('buyer_notifications').insert({
        user_id: order.buyer_user_id,
        order_id: order.id,
        title:
          senderRole === 'admin'
            ? `Pesan Admin di pesanan #${order.order_code}`
            : `Balasan penjual di pesanan #${order.order_code}`,
        body: cleanMsg.text.slice(0, 140),
      });
    } catch {
      // Non-blocking notification failure
    }
  }

  return NextResponse.json({
    message: {
      id: String(inserted.id),
      senderRole: inserted.sender_role as 'buyer' | 'seller' | 'admin',
      message: String(inserted.message),
      createdAt: String(inserted.created_at),
    },
  });
}
