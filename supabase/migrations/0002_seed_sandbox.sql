-- =============================================================================
-- RAPUNEO Digital Goods Marketplace — Migration 0002: Sandbox Seed Data
-- =============================================================================
-- OPSIONAL (khusus lingkungan Dev / Sandbox / Preview).
-- Berisi contoh 1 produk auto_stock (voucher/kode instan) dan 1 produk
-- manual_queue (Robux/item trade) agar alur end-to-end langsung bisa diuji.
-- =============================================================================

insert into public.categories (slug, name, sort_order, is_active)
values
  ('robux-gift', 'Robux & Gift Card', 1, true),
  ('blox-fruits', 'Blox Fruits', 2, true),
  ('gamepass-item', 'Gamepass & Item', 3, true)
on conflict (slug) do nothing;

-- Produk 1: auto_stock (kode voucher/redeem otomatis terbuka setelah lunas)
insert into public.products (
  slug,
  category_id,
  name,
  description,
  delivery_rules,
  delivery_eta,
  fulfillment_type,
  requires_roblox_username,
  price_idr,
  manual_stock,
  image_url,
  is_active
)
select
  'roblox-gift-card-sandbox-100',
  c.id,
  'Roblox Gift Card 100 Robux (SANDBOX)',
  'Kode digital contoh untuk pengujian alur auto_stock di lingkungan Sandbox/Preview.',
  'Kode otomatis terbuka di halaman Cek Pesanan segera setelah pembayaran terkonfirmasi oleh webhook server.',
  'Otomatis Instan',
  'auto_stock',
  false,
  15000,
  0,
  '',
  true
from public.categories c
where c.slug = 'robux-gift'
on conflict (slug) do nothing;

-- Seed 3 kode dummy sandbox (hanya bila belum ada item untuk produk ini)
insert into public.digital_items (product_id, secret_payload, status)
select p.id, v.code, 'available'::public.digital_item_status
from public.products p
cross join (
  values
    ('SANDBOX-RBX-0001-DEMO'),
    ('SANDBOX-RBX-0002-DEMO'),
    ('SANDBOX-RBX-0003-DEMO')
) as v(code)
where p.slug = 'roblox-gift-card-sandbox-100'
  and not exists (
    select 1 from public.digital_items di where di.product_id = p.id
  );

-- Produk 2: manual_queue (wajib Username Roblox, masuk antrean admin setelah lunas)
insert into public.products (
  slug,
  category_id,
  name,
  description,
  delivery_rules,
  delivery_eta,
  fulfillment_type,
  requires_roblox_username,
  price_idr,
  manual_stock,
  image_url,
  is_active
)
select
  'robux-via-trade-100-sandbox',
  c.id,
  '100 Robux / Item Trade (SANDBOX)',
  'Contoh produk manual_queue yang masuk antrean admin setelah pembayaran lunas terverifikasi.',
  'Wajib isi Username Roblox yang valid (3-20 karakter). Admin akan memproses pengiriman/trade setelah status menjadi Lunas — Menunggu Proses Admin.',
  '5 - 30 Menit',
  'manual_queue',
  true,
  14000,
  10,
  '',
  true
from public.categories c
where c.slug = 'gamepass-item'
on conflict (slug) do nothing;
