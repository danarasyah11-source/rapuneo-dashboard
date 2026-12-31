import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const actionSchema = z.object({
  orderId: z.string().uuid(),
  action: z.enum(['verify_manual_payment', 'complete_manual_queue', 'cancel_order']),
  adminNote: z.string().trim().max(300).optional().default(''),
});

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Aksi tidak valid.' }, { status: 400 });
  }

  const { orderId, action, adminNote } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: order, error: ordErr } = await supabase
    .from('orders')
    .select('id, order_code, product_name_snapshot, total_idr, status, fulfillment_type_snapshot, buyer_user_id')
    .eq('id', orderId)
    .maybeSingle();

  if (ordErr || !order) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  async function notifyBuyer(title: string, bodyText: string) {
    if (!order?.buyer_user_id) return;
    try {
      await supabase.from('buyer_notifications').insert({
        user_id: order.buyer_user_id,
        order_id: order.id,
        title,
        body: bodyText,
      });
    } catch {
      // Non-blocking
    }
  }

  if (action === 'verify_manual_payment') {
    // Menggunakan RPC atomik & idempotent yang SAMA dengan webhook otomatis
    const { data, error } = await supabase.rpc('confirm_order_payment_atomic', {
      p_order_code: order.order_code,
      p_provider: 'manual',
      p_event_key: `MANUAL-${order.order_code}`,
      p_amount_idr: order.total_idr,
      p_provider_ref: `ADMIN-${admin.userId.slice(0, 8)}`,
      p_payload_summary: { verifiedBy: admin.email, note: adminNote || 'Verifikasi manual admin' },
    });

    if (error) {
      return NextResponse.json({ error: 'Gagal memverifikasi pembayaran manual.' }, { status: 500 });
    }
    await notifyBuyer(
      `Pembayaran ${order.order_code} diverifikasi`,
      `Pesanan ${order.product_name_snapshot} sedang diproses atau kode sudah terbuka di tab Transaksi.`
    );
    return NextResponse.json({ ok: true, result: data });
  }

  if (action === 'complete_manual_queue') {
    if (!['paid_pending_admin', 'paid_needs_review', 'delivered'].includes(order.status)) {
      return NextResponse.json(
        { error: 'Hanya pesanan lunas yang menunggu proses/review/konfirmasi yang bisa ditandai selesai.' },
        { status: 409 }
      );
    }
    const { error } = await supabase
      .from('orders')
      .update({
        status: 'completed',
        admin_note: adminNote || 'Selesai dikirim admin.',
        completed_at: new Date().toISOString(),
      })
      .eq('id', order.id);

    if (error) {
      return NextResponse.json({ error: 'Gagal menyelesaikan pesanan.' }, { status: 500 });
    }
    await notifyBuyer(
      `Pesanan ${order.order_code} selesai`,
      adminNote || `${order.product_name_snapshot} sudah selesai dikirim admin.`
    );
    return NextResponse.json({ ok: true, status: 'completed' });
  }

  if (action === 'cancel_order') {
    const { data, error } = await supabase.rpc('cancel_order_atomic', {
      p_order_id: order.id,
      p_new_status: 'cancelled',
      p_reason: adminNote || `Dibatalkan oleh admin (${admin.email}).`,
    });

    if (error) {
      return NextResponse.json(
        { error: 'Pesanan non-pending tidak bisa dibatalkan otomatis.' },
        { status: 409 }
      );
    }
    await notifyBuyer(
      `Pesanan ${order.order_code} dibatalkan`,
      adminNote || 'Pesanan dibatalkan oleh admin dan reservasi stok dilepas.'
    );
    return NextResponse.json({ ok: true, result: data });
  }

  return NextResponse.json({ error: 'Aksi tidak didukung.' }, { status: 400 });
}
