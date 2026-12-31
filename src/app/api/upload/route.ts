import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { detectImageFormat, MAX_UPLOAD_BYTES } from '@/lib/media-validation';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'rapuneo-media';

export async function POST(request: Request) {
  const user = await requireBuyer(request);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Format upload tidak valid.' }, { status: 400 });
  }

  const rawFolder = String(formData.get('folder') || '').trim().toLowerCase();
  if (rawFolder !== 'avatars' && rawFolder !== 'products') {
    return NextResponse.json({ error: 'Folder upload tidak valid.' }, { status: 400 });
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return NextResponse.json({ error: 'Pilih file gambar terlebih dahulu.' }, { status: 400 });
  }

  if (fileEntry.size <= 0) {
    return NextResponse.json({ error: 'File gambar kosong.' }, { status: 400 });
  }

  if (fileEntry.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: 'Ukuran gambar maksimal 2 MB. Pilih gambar yang lebih kecil.' },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdminClient();

  if (rawFolder === 'products') {
    const [{ data: adminRow }, { data: sellerRow }] = await Promise.all([
      supabase.from('admin_users').select('user_id').eq('user_id', user.userId).maybeSingle(),
      supabase.from('seller_profiles').select('status').eq('user_id', user.userId).maybeSingle(),
    ]);

    const allowed = Boolean(adminRow) || sellerRow?.status === 'approved';
    if (!allowed) {
      return NextResponse.json(
        { error: 'Hanya penjual aktif atau admin yang bisa mengunggah foto produk.' },
        { status: 403 }
      );
    }
  }

  const arrayBuffer = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const detected = detectImageFormat(bytes);

  if (!detected) {
    return NextResponse.json(
      { error: 'Format gambar harus JPG, PNG, atau WebP asli.' },
      { status: 400 }
    );
  }

  const objectPath = `${rawFolder}/${user.userId}/${randomUUID()}.${detected.ext}`;
  const { error: uploadErr } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(objectPath, bytes, {
      contentType: detected.mime,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json({ error: 'Gagal menyimpan gambar ke penyimpanan.' }, { status: 500 });
  }

  const { data: pubData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(objectPath);
  return NextResponse.json({
    ok: true,
    url: pubData.publicUrl,
    path: objectPath,
    mime: detected.mime,
  });
}
