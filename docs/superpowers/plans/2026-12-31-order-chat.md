# Order Chat (Pembeli ↔ Penjual, Terpantau Admin) Implementation Plan

> **For agentic workers:** Executing natively in this session task-by-task using `superpowers:executing-plans`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build order-scoped text chat between buyers and sellers with automatic full monitoring and mediation access for Admins (`rapuneo@gmail.com`), plus update the `paid_pending_admin` status label for clarity.

**Architecture:** Add append-only `public.order_messages` with RLS and read flags per role, three thin server routes using `service_role` and strict Bearer JWT checks, unread counts attached to buyer/seller order APIs, and one reusable `OrderChatPanel` client component mounted in `/cek-pesanan`, `/penjual`, and a new **Pantau Chat** tab in `/admin`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Zod v4, Supabase PostgreSQL (RLS + service_role server APIs).

**Spec:** `docs/superpowers/specs/2026-12-31-order-chat-design.md`

## Global Constraints
- Only target active Supabase project `rapuneo-staging` (`rtkcqbdtkjzmkloqaucc`); never touch `rapuneo-db`.
- Append-only messages (no edit/delete API for buyers or sellers); `message` trimmed 1–1000 chars.
- Never trust client-sent role/user IDs; derive `sender_role` strictly from DB (`orders` + `admin_users`).
- Keep RAPUNEO dark theme (`#090d16`, indigo `#6366f1`, emerald `#10b981`), 44px+ touch targets, plain text rendering (no HTML injection).
- Update `paid_pending_admin` status label to `'Lunas • Menunggu Pengiriman Penjual'`.

## Review Focus
- Invalid UUID `orderId` returns `400` cleanly instead of Postgres `500`.
- Cross-user access (unrelated buyer or seller) returns `403` without leaking order or message data.
- Role spoofing (`senderRole: 'admin'` in JSON body) is ignored for non-admins.
- Admin who also owns the shop replies as `'seller'` from `/penjual` and `'admin'` from `/admin` (`asAdmin: true`).
- Whitespace-only or `>1000` char messages are rejected with `400`.

---

### Task 1: Migration `0007_order_messages.sql`
**Files:**
- Create: `supabase/migrations/0007_order_messages.sql`
- [ ] Apply migration to `rapuneo-staging` via Supabase MCP `apply_migration`.
- [ ] Verify table columns, RLS enabled, write privileges revoked from `anon`/`authenticated`, and check `get_advisors` (`security`).

### Task 2: Chat Helper & API Routes
**Files:**
- Create: `src/lib/order-chat.ts` (pure role-resolution + UUID/message validation helper, testable from Node).
- Create: `src/app/api/orders/[orderId]/messages/route.ts` (`GET`, `POST`).
- Create: `src/app/api/admin/order-chats/route.ts` (`GET`).
- Modify: `src/app/api/buyer/orders/route.ts` (add `unreadChatCount`).
- Modify: `src/app/api/seller/orders/route.ts` (add `unreadChatCount`).
- [ ] Reject non-UUID `orderId` (`400`), unauthorized (`401`), unrelated user (`403`), and bad message (`400`).
- [ ] Derive `sender_role` strictly via `resolveOrderChatSenderRole(...)` (`asAdmin` allowed only when `isAdmin === true`).
- [ ] Mark role-appropriate `is_read_by_*` flags on `GET` and send `buyer_notifications` when seller/admin posts.

### Task 3: Status Copy & Reusable UI (`OrderChatPanel`)
**Files:**
- Modify: `src/lib/format.ts` (`paid_pending_admin` label & description, `completed` description).
- Create: `src/components/OrderChatPanel.tsx` (10s polling while open, manual refresh, role-colored bubbles, safe plain text).
- Modify: `src/components/OrderTrackerClient.tsx` (add **Chat Penjual** toggle + unread badge in Pesanan Akun Saya).
- Modify: `src/components/SellerClient.tsx` (add **Chat Pembeli** toggle + unread badge in Pesanan Masuk).
- Modify: `src/components/AdminClient.tsx` (add **Pantau Chat** tab with `Semua` / `Belum dibaca` filter + mediator reply as `Admin RAPUNEO`).

### Task 4: Automated Contract Tests, Build & Production Deploy
**Files:**
- Create: `scripts/test-order-chat.mjs`
- Modify: `package.json` (`"test:chat": "node scripts/test-order-chat.mjs"`)
- [ ] Test all 5 Review Focus cases in `scripts/test-order-chat.mjs`.
- [ ] Run `npm run typecheck && npm run test:payments && npm run test:chat && npm run build`.
- [ ] Commit & push to `origin feat/marketplace-mvp`, deploy to Vercel Production (`rapuneo.store`), and smoke-test `/api/catalog` + auth guard on `/api/admin/order-chats` (`401`).
