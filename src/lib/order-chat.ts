export type OrderChatRole = 'buyer' | 'seller' | 'admin';

export interface OrderChatParticipants {
  userId: string;
  buyerUserId: string | null;
  sellerId: string | null;
  isAdmin: boolean;
  asAdmin?: boolean;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

/**
 * Menentukan peran pengirim chat pesanan secara ketat dari data database.
 * - Tidak pernah mempercayai senderRole dari body request untuk non-admin.
 * - Jika admin merangkap pemilik toko, `asAdmin: true` memilih peran 'admin'
 *   (mis. dari tab Pantau Chat di /admin), selain itu berperan sebagai 'seller'.
 */
export function resolveOrderChatSenderRole(
  input: OrderChatParticipants
): OrderChatRole | null {
  const isBuyer = Boolean(input.buyerUserId && input.buyerUserId === input.userId);
  const isSeller = Boolean(input.sellerId && input.sellerId === input.userId);

  if (input.isAdmin && input.asAdmin) return 'admin';
  if (isBuyer) return 'buyer';
  if (isSeller) return 'seller';
  if (input.isAdmin) return 'admin';
  return null;
}

export function sanitizeOrderChatMessage(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Tulis pesan terlebih dahulu.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 1) {
    return { ok: false, error: 'Pesan tidak boleh kosong.' };
  }
  if (trimmed.length > 1000) {
    return { ok: false, error: 'Pesan maksimal 1000 karakter.' };
  }
  return { ok: true, text: trimmed };
}

export function getOrderChatRoleLabel(role: OrderChatRole): string {
  if (role === 'admin') return 'Admin RAPUNEO';
  if (role === 'seller') return 'Penjual';
  return 'Pembeli';
}
