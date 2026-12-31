# Buyer & Seller Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable unified buyer+seller accounts where any buyer can apply to open a Roblox shop (admin-approved), manage only their own products/digital stock/orders on `/penjual`, view their escrow wallet balances on `/akun`, and prevent self-purchases.

**Architecture:** Extends the existing Supabase PostgreSQL schema (`0006_seller_accounts.sql`), server-only Next.js API routes verified via Supabase Bearer JWT (`requireBuyer`, `requireApprovedSeller`, `requireAdmin`), and mobile-first dark UI views (`/akun`, `/penjual`, `/admin`, drawer).

**Tech Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, Supabase PostgreSQL (RLS + RPC), Zod.

**Spec:** `docs/superpowers/specs/2026-12-31-buyer-seller-accounts-design.md`

## Global Constraints
- 1 akun = Pembeli sekaligus Penjual; toko baru berstatus `pending` dan wajib disetujui Admin sebelum bisa menjual.
- Seluruh tabel baru memakai RLS aktif dengan `(select auth.uid())` dan `public.is_admin_user()`; mutasi status/saldo lewat `service_role` API routes.
- Penjual hanya bisa membaca/mengubah produk, stok kode digital, dan pesanan miliknya (`seller_id = auth.uid()`).
- Self-purchase dilarang: pembeli tidak boleh checkout produk miliknya sendiri (`buyer_id <> seller_id`).
- Default fee platform: `store_settings.platform_fee_bps = 500` (`5%`), rentang `0..5000`.
- Pertahankan tema gelap RAPUNEO (`#090d16`, indigo `#6366f1`, emerald `#10b981`) dan bottom nav 4 tab.
- Target deployment: **Vercel Preview** (bukan `--prod`), database **`rapuneo-staging`** (`rtkcqbdtkjzmkloqaucc`).

## Review Focus
1. **Self-purchase prevention**: authenticated buyer attempting `/api/checkout` or `/api/buyer/cart/checkout` for a product with `seller_id === buyer.userId` must receive `400` and create no order/stock reservation.
2. **Cross-seller ownership isolation**: approved seller A sending `PATCH /api/seller/products`, `POST /api/seller/digital-items`, or `POST /api/seller/orders` with seller B's `productId`/`orderId` must receive `403`/`404` with zero side effects.
3. **Unapproved / suspended seller gate**: users with `status` of `null`, `pending`, `rejected`, or `suspended` calling `/api/seller/products` or `/api/seller/digital-items` must receive `403`.
4. **Re-application flow**: a `rejected` seller submitting `POST /api/seller/profile` resets `status` to `pending` and clears `rejection_reason`, while an `approved` seller cannot reset their own `status` via `POST /api/seller/profile`.
5. **Slug collision & validation**: `shop_slug` normalization and unique constraint error handling return friendly `409` JSON instead of `500`.

---

### Task 1: Database Migration `0006_seller_accounts.sql`

**Files:**
- Create: `supabase/migrations/0006_seller_accounts.sql`

**Interfaces:**
- Produces:
  - `public.seller_profiles` (`user_id` PK, `shop_name`, `shop_slug` unique, `description`, `wa_number`, `roblox_username`, `status`, `rejection_reason`, `approved_at`, `created_at`, `updated_at`)
  - `public.products.seller_id uuid references auth.users(id) on delete set null` (+ `idx_products_seller_id`)
  - `public.orders.seller_id uuid references auth.users(id) on delete set null` (+ `idx_orders_seller_id`)
  - `public.store_settings.platform_fee_bps integer not null default 500 check (platform_fee_bps between 0 and 5000)`
  - Updated `public.get_public_catalog()` returning extra `seller_id uuid` and `shop_name text` columns (with `drop function` before `create` since return table changes)

- [ ] **Step 1: Write `supabase/migrations/0006_seller_accounts.sql`**
  Include RLS (`seller_profiles_select_own_or_admin`, `revoke insert, update, delete, truncate from anon, authenticated`), covering indexes for all new FKs, `trg_seller_profiles_updated_at`, backfill existing sandbox products' `seller_id` to admin `d39180af-8488-4e35-b5ef-7f2ec703715b` (only if row exists in `auth.users`), and updated `get_public_catalog()`.
- [ ] **Step 2: Apply migration `0006_seller_accounts` to `rapuneo-staging` (`rtkcqbdtkjzmkloqaucc`)**
- [ ] **Step 3: Run verification SQL (rollback-wrapped constraints test + `get_public_catalog()` output check) and `get_advisors` (security & performance)**
  Expected: `seller_profiles` RLS enabled, 0 new security/FK warnings, `get_public_catalog()` returns `seller_id` & `shop_name`.

---

### Task 2: Seller Auth Helper & Seller/Admin API Routes

**Files:**
- Create: `src/lib/supabase/auth-seller.ts`
- Create: `src/app/api/seller/profile/route.ts`
- Create: `src/app/api/seller/products/route.ts`
- Create: `src/app/api/seller/digital-items/route.ts`
- Create: `src/app/api/seller/orders/route.ts`
- Create: `src/app/api/admin/sellers/route.ts`
- Modify: `src/app/api/buyer/profile/route.ts`
- Modify: `src/app/api/checkout/route.ts`
- Modify: `src/app/api/buyer/cart/checkout/route.ts`

**Interfaces:**
- Produces (`src/lib/supabase/auth-seller.ts`):
  - `SellerStatus = 'pending' | 'approved' | 'rejected' | 'suspended'`
  - `SellerProfileRecord`
  - `getSellerProfile(userId: string): Promise<SellerProfileRecord | null>`
  - `requireApprovedSeller(request: Request): Promise<{ userId: string; email: string; seller: SellerProfileRecord } | null>`
- Consumes: `requireBuyer`, `getOptionalBuyer`, `requireAdmin`, `getSupabaseAdminClient`, `slugify` regex, `buyer_notifications`.

- [ ] **Step 1: Create `src/lib/supabase/auth-seller.ts`**
- [ ] **Step 2: Create `/api/seller/profile` (`GET`, `POST`)**
  Validate `shopName`, `shopSlug` (`^[a-z0-9-]+$`), `waNumber` (`^62[0-9]{8,15}$`), `robloxUsername`. Handle `23505` slug collision (`409`). If existing status is `approved`, update metadata only (never downgrade/reset `status`); if `suspended`, reject edits (`403`); if `rejected`, reset to `pending` and clear `rejection_reason`.
- [ ] **Step 3: Create `/api/seller/products` (`GET`, `POST`, `PATCH`)**
  Enforce `requireApprovedSeller` (`403` for non-approved). Scope `GET`/`PATCH` strictly to `.eq('seller_id', seller.userId)`. Return `404` when target product is absent or owned by another seller.
- [ ] **Step 4: Create `/api/seller/digital-items` (`POST`)**
  Enforce `requireApprovedSeller`. Verify product belongs to `seller.userId` and is `auto_stock` before bulk-inserting lines.
- [ ] **Step 5: Create `/api/seller/orders` (`GET`, `POST`)**
  Enforce `requireApprovedSeller`. List orders where `seller_id = seller.userId`. Allow `complete_manual_queue` only for `seller_id = seller.userId` & status in `['paid_pending_admin', 'paid_needs_review']`, emitting a non-blocking `buyer_notifications` row.
- [ ] **Step 6: Create `/api/admin/sellers` (`GET`, `POST`)**
  Enforce `requireAdmin`. Actions: `approve`, `reject` (with optional `reason`), `suspend`. On `approve`, also call `ensure_user_wallet` or notify seller via `buyer_notifications`.
- [ ] **Step 7: Update `/api/buyer/profile` to include `sellerStatus` and `shopName`**
- [ ] **Step 8: Update `/api/checkout` and `/api/buyer/cart/checkout` to populate `orders.seller_id` and block self-purchase (`buyer.userId === product.seller_id` -> `400`)**

---

### Task 3: UI Integration (`/akun`, `/penjual`, `/admin`, `HeaderOverlays`)

**Files:**
- Modify: `src/components/AppContext.tsx` (add `sellerStatus`, `shopName` on `BuyerProfile`)
- Modify: `src/components/HeaderOverlays.tsx` (link to `/penjual` when `profile?.sellerStatus === 'approved'`)
- Modify: `src/components/AccountClient.tsx` (add **Dompet & Saldo** card from `/api/buyer/wallet` + **Toko / Penjual Saya** card with application form / status / re-apply / link to `/penjual`)
- Create: `src/components/SellerClient.tsx`
- Create: `src/app/penjual/page.tsx`
- Modify: `src/components/AdminClient.tsx` (add **Penjual** tab for approve/reject/suspend + system wallet balances overview)
- Modify: `src/components/CatalogClient.tsx` (add optional `seller_id`, `shop_name` fields on `PublicProduct` and display shop badge)

- [ ] **Step 1: Update `AppContext.tsx`, `HeaderOverlays.tsx`, and `CatalogClient.tsx`**
- [ ] **Step 2: Update `AccountClient.tsx` with wallet summary card and seller onboarding card**
- [ ] **Step 3: Create `SellerClient.tsx` and `/penjual/page.tsx` (Saldo Toko, Produk Saya + tambah/toggle, Stok Kode, Pesanan Masuk)**
- [ ] **Step 4: Add **Penjual** tab (approval queue + system wallet summary from `/api/admin/wallet`) to `AdminClient.tsx`**

---

### Task 4: Verification, Commit, Push & Vercel Preview Deploy

- [ ] **Step 1: Run `npm run typecheck && npm run test:payments && npm run build`**
  Expected: 0 TypeScript errors, all webhook tests pass, Next.js build succeeds cleanly.
- [ ] **Step 2: Run quick SQL/API ownership check on `rapuneo-staging` (verify `seller_profiles` RLS & constraints)**
- [ ] **Step 3: Commit and push to `origin feat/marketplace-mvp`**
- [ ] **Step 4: Deploy updated Vercel Preview (`target: null`, not `--prod`) and verify `GET /penjual`, `GET /api/seller/profile` (`401`), `GET /api/admin/sellers` (`401`), and `GET /api/catalog` (`200`, `configured: true`)**
