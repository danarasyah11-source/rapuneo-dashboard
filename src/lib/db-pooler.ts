import 'server-only';

/**
 * Helper konfigurasi Supavisor Transaction Pooler (Supabase).
 *
 * Saat ini MVP menggunakan `@supabase/supabase-js` (HTTPS REST/RPC) sehingga
 * tidak membuka koneksi TCP Postgres langsung di serverless Vercel.
 * Gunakan helper ini HANYA jika nanti menambahkan driver Postgres langsung
 * (`pg`, Drizzle, atau Prisma).
 */
export function getSupavisorPoolerConfig() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    return {
      configured: false as const,
      reason: 'DATABASE_URL belum diset (tidak wajib selama memakai @supabase/supabase-js HTTPS).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL tidak valid.');
  }

  const isPoolerHost = parsed.hostname.includes('pooler.supabase.com');
  const isTxPoolerPort = parsed.port === '6543';

  return {
    configured: true as const,
    connectionString: databaseUrl,
    usesSupavisorPooler: isPoolerHost && isTxPoolerPort,
    prepareStatements: false, // Wajib false untuk PgBouncer / Supavisor transaction mode
    maxConnections: 1, // Rekomendasi untuk Vercel Serverless Function
    warning:
      isPoolerHost && isTxPoolerPort
        ? null
        : 'Peringatan: di Vercel Serverless disarankan memakai Supabase Supavisor Transaction Pooler (port 6543, host *.pooler.supabase.com, ?pgbouncer=true).',
  };
}
