'use client';

import { useId, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, ImagePlus, Trash2, Upload } from 'lucide-react';
import { MAX_UPLOAD_BYTES } from '@/lib/media-validation';

interface ImageUploadFieldProps {
  label: string;
  helperText?: string;
  folder: 'avatars' | 'products';
  value: string;
  accessToken: string;
  shape?: 'square' | 'circle' | 'banner';
  compact?: boolean;
  onChange: (url: string) => void;
}

export default function ImageUploadField({
  label,
  helperText = 'JPG, PNG, atau WebP • Maks. 2 MB',
  folder,
  value,
  accessToken,
  shape = 'banner',
  compact = false,
  onChange,
}: ImageUploadFieldProps) {
  const inputId = useId();
  const hintId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Pilih file JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Ukuran foto maksimal 2 MB. Pilih gambar yang lebih kecil.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('folder', folder);
      fd.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      const json = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !json.ok || !json.url) {
        setErrorMsg(json.error || 'Gagal mengunggah gambar.');
        return;
      }
      onChange(json.url);
    } catch {
      setErrorMsg('Koneksi bermasalah saat mengunggah gambar.');
    } finally {
      setUploading(false);
    }
  }

  const previewClass =
    shape === 'circle'
      ? 'w-16 h-16 rounded-full object-cover border border-slate-700 bg-slate-900 shrink-0'
      : shape === 'square'
        ? 'w-16 h-16 rounded-2xl object-cover border border-slate-700 bg-slate-900 shrink-0'
        : 'w-full sm:w-44 aspect-[16/9] rounded-xl object-cover border border-slate-700 bg-slate-900 shrink-0';

  const placeholderClass =
    shape === 'circle'
      ? 'w-16 h-16 rounded-full border border-dashed border-slate-700 bg-slate-900/70 flex items-center justify-center text-slate-500 shrink-0'
      : shape === 'square'
        ? 'w-16 h-16 rounded-2xl border border-dashed border-slate-700 bg-slate-900/70 flex items-center justify-center text-slate-500 shrink-0'
        : 'w-full sm:w-44 aspect-[16/9] rounded-xl border border-dashed border-slate-700 bg-slate-900/70 flex items-center justify-center text-slate-500 shrink-0';

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <label htmlFor={inputId} className="block text-xs font-bold text-slate-300">
        {label}
      </label>

      <div className={`flex ${compact ? 'flex-row items-center' : 'flex-col sm:flex-row sm:items-center'} gap-3`}>
        {!compact && (
          value ? (
            <img src={value} alt={label} className={previewClass} />
          ) : (
            <div className={placeholderClass} aria-hidden="true">
              <ImagePlus className="w-6 h-6" />
            </div>
          )
        )}

        <div className="space-y-1.5 min-w-0 flex-1">
          <input
            ref={fileRef}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby={hintId}
            onChange={handleFileChange}
            className="sr-only"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="min-h-[42px] px-3.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 disabled:opacity-60 border border-indigo-400/40 text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{uploading ? 'Mengunggah...' : value ? 'Ganti Foto' : 'Pilih Foto'}</span>
            </button>
            {value && !compact && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => onChange('')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            )}
          </div>
          <p id={hintId} className="text-[11px] text-slate-400">
            {helperText}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 flex items-center gap-1.5 text-xs text-rose-200"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
