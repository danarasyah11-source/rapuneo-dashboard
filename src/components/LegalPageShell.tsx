import Link from 'next/link';
import { ArrowLeft, ExternalLink, Mail, MessageCircle } from 'lucide-react';
import { LEGAL_LINKS, LEGAL_META } from '@/lib/legal';

export interface LegalSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

interface LegalPageShellProps {
  activeHref: string;
  badge: string;
  title: string;
  intro: string;
  sections: LegalSection[];
}

export default function LegalPageShell({
  activeHref,
  badge,
  title,
  intro,
  sections,
}: LegalPageShellProps) {
  const waHref = `https://wa.me/${LEGAL_META.waNumber}?text=${encodeURIComponent(
    `Halo Admin ${LEGAL_META.brandName}, saya ingin bertanya mengenai ${title}.`
  )}`;

  return (
    <article className="max-w-3xl mx-auto space-y-5">
      <div>
        <Link
          href="/"
          className="inline-flex min-h-[42px] items-center gap-1.5 px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-200 transition"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Kembali ke Katalog</span>
        </Link>
      </div>

      <header className="glass-card rounded-3xl p-5 sm:p-7 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-block px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 text-xs font-bold">
            {badge}
          </span>
          <span className="text-xs text-slate-400">
            Diperbarui {LEGAL_META.lastUpdated}
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
          {title}
        </h1>
        <p className="text-sm text-slate-300 leading-relaxed">{intro}</p>
      </header>

      <div className="space-y-3.5">
        {sections.map((section, idx) => (
          <section
            key={section.title}
            className="glass-card rounded-2xl p-5 sm:p-6 space-y-2.5"
          >
            <h2 className="text-base sm:text-lg font-extrabold text-white leading-snug">
              {idx + 1}. {section.title}
            </h2>
            {section.paragraphs?.map((text) => (
              <p key={text} className="text-sm text-slate-300 leading-relaxed">
                {text}
              </p>
            ))}
            {section.bullets && section.bullets.length > 0 && (
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-300 leading-relaxed">
                {section.bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-extrabold text-white">Butuh Bantuan atau Konfirmasi?</h2>
        <p className="text-sm text-slate-300 leading-relaxed">
          Hubungi kontak resmi {LEGAL_META.brandName} ({LEGAL_META.domain}) jika kamu memiliki pertanyaan seputar pesanan, pembayaran, privasi data, atau pengajuan pengembalian dana.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            <span>WhatsApp {LEGAL_META.waDisplay}</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <a
            href={`mailto:${LEGAL_META.email}`}
            className="inline-flex min-h-[44px] items-center gap-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold transition"
          >
            <Mail className="w-4 h-4 text-indigo-300" aria-hidden="true" />
            <span>{LEGAL_META.email}</span>
          </a>
        </div>
      </section>

      <nav aria-label="Kebijakan terkait" className="flex flex-wrap gap-2 pt-1">
        {LEGAL_LINKS.map((link) => {
          const isCurrent = link.href === activeHref;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isCurrent ? 'page' : undefined}
              className={`inline-flex min-h-[42px] items-center px-3.5 rounded-xl text-xs font-bold border transition ${
                isCurrent
                  ? 'bg-indigo-600/25 border-indigo-400/50 text-indigo-100'
                  : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </article>
  );
}
