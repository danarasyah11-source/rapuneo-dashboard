# Media Uploads & Homepage Polish Implementation Plan

> **For agentic workers:** Executing natively in this session task-by-task using `superpowers:executing-plans`.

**Goal:** Enable direct product photo and profile avatar uploads via Supabase Storage (`rapuneo-media`) and visually polish the RAPUNEO homepage while preserving its dark navy/indigo/emerald theme and mobile scrollable layout.

**Architecture:** One public Supabase Storage bucket (`rapuneo-media`, 2 MB, JPEG/PNG/WebP, writes restricted to server `service_role`), one authenticated upload endpoint (`POST /api/upload`) verifying magic bytes and folder permissions, one reusable `ImageUploadField` component wired into `/akun`, `/penjual`, and `/admin`, and a refined `CatalogClient.tsx` + `globals.css`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Zod v4, Supabase Storage + PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-12-31-media-uploads-homepage-polish-design.md`

## Review Focus
- SVG/HTML/disguised executables renamed to `.png` must be rejected by server magic-byte check (`400`).
- Files > 2 MB must be rejected both client-side and server-side (`400`).
- Buyers without approved seller or admin status attempting `POST /api/upload` with `folder="products"` must get `403`.
- Unsafe URL schemes (`javascript:`, `data:`) passed to `imageUrl` / `avatarUrl` API fields must be rejected (`400`).
- Existing products without `image_url` must render crisp themed fallback tiles (never broken `<img>` icons).

---

### Task 1: Migration `0008_media_uploads.sql`
- [ ] Add `avatar_url text` column to `public.buyer_profiles`.
- [ ] Create public bucket `rapuneo-media` (2 MB limit, `image/jpeg`, `image/png`, `image/webp`) with zero direct write policies for `anon`/`authenticated`.
- [ ] Apply to `rapuneo-staging` and verify via SQL + `get_advisors`.

### Task 2: Media Validation Helper & Server Upload API
- [ ] Create `src/lib/media-validation.ts` (`detectImageFormat(bytes)`, `isSafeImageUrl(url)`, `MAX_UPLOAD_BYTES = 2 * 1024 * 1024`).
- [ ] Create `src/app/api/upload/route.ts` (`POST`, Bearer JWT, `folder: 'avatars' | 'products'`, seller/admin check for `'products'`, magic-byte check, upload to `rapuneo-media`).
- [ ] Update `src/app/api/buyer/profile/route.ts`, `src/app/api/seller/products/route.ts`, `src/app/api/admin/products/route.ts`.

### Task 3: `ImageUploadField` & Forms (`/akun`, `/penjual`, `/admin`, `HeaderOverlays`)
- [ ] Create `src/components/ImageUploadField.tsx`.
- [ ] Update `AppContext.tsx` (`avatarUrl?: string`), `AccountClient.tsx` (avatar upload + header avatar), `HeaderOverlays.tsx` (avatar in drawer).
- [ ] Update `SellerClient.tsx` & `AdminClient.tsx` (add product photo + replace photo button on existing product cards like ⭐Corrupted General⭐).

### Task 4: Homepage Polish (`CatalogClient.tsx` + `globals.css`)
- [ ] Replace `Mode: midtrans` with buyer-friendly `QRIS Otomatis` / `QRIS Manual`.
- [ ] Upgrade hero spotlight banner carousel, trust strip, category rail, Quick Picks thumbnails, and catalog cards with rich category fallback tiles & smooth hover effects.

### Task 5: Automated Tests, Build & Production Deploy
- [ ] Create `scripts/test-media-validation.mjs` and add `"test:media"` in `package.json`.
- [ ] Run `npm run typecheck && npm run test:payments && npm run test:chat && npm run test:media && npm run build`.
- [ ] Commit, push to `origin feat/marketplace-mvp`, deploy to Vercel Production, and smoke-test `/api/catalog` + `POST /api/upload` (`401`).
