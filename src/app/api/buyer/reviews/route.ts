import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { canBuyerReviewOrder, maskReviewerName, validateReviewInput } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

const reviewSchema = z.object({
  orderId: z.string().uuid('ID pesanan tidak valid.'),
  rating: z.unknown(),
  comment: z.unknown().optional(),
});

export async function POST(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Data ulasan tidak valid.' }, { status: 400 });
  }

  const validated = validateReviewInput({
    rating: parsed.data.rating,
    comment: parsed.data.comment,
  });
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const { orderId } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: order, error: ordErr } = await supabase
    .from('orders')
    .select('id, order_code, product_id, seller_id, buyer_user_id, product_name_snapshot, status')
    .eq('id', orderId)
    .maybeSingle();

  if (ordErr || !order || order.buyer_user_id !== buyer.userId) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  if (!canBuyerReviewOrder(order.status)) {
    return NextResponse.json(
      { error: 'Konfirmasi penerimaan pesanan terlebih dahulu sebelum memberi rating.' },
      { status: 409 }
    );
  }

  const { data: profile } = await supabase
    .from('buyer_profiles')
    .select('display_name')
    .eq('user_id', buyer.userId)
    .maybeSingle();

  const maskedName = maskReviewerName(profile?.display_name || buyer.email || 'Pembeli');

  const { data: inserted, error: insErr } = await supabase
    .from('product_reviews')
    .insert({
      order_id: order.id,
      product_id: order.product_id,
      seller_id: order.seller_id,
      buyer_user_id: buyer.userId,
      buyer_display_name: maskedName,
      rating: validated.rating,
      comment: validated.comment,
    })
    .select('id, rating, comment, buyer_display_name, created_at')
    .single();

  if (insErr) {
    if (insErr.code === '23505') {
      return NextResponse.json(
        { error: 'Pesanan ini sudah pernah diberi rating.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Gagal menyimpan ulasan.' }, { status: 500 });
  }

  if (order.seller_id && order.seller_id !== buyer.userId) {
    try {
      await supabase.from('buyer_notifications').insert({
        user_id: order.seller_id,
        order_id: order.id,
        title: `Rating baru ${validated.rating}★ (${order.order_code})`,
        body: validated.comment
          ? `${maskedName}: "${validated.comment.slice(0, 120)}"`
          : `${maskedName} memberi bintang ${validated.rating} untuk ${order.product_name_snapshot}.`,
      });
    } catch {
      // Non-blocking notification failure
    }
  }

  return NextResponse.json(
    {
      ok: true,
      review: {
        id: inserted.id,
        rating: inserted.rating,
        comment: inserted.comment,
        buyerDisplayName: inserted.buyer_display_name,
        createdAt: inserted.created_at,
      },
    },
    { status: 201 }
  );
}
