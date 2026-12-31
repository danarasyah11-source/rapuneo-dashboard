'use client';

import { useId, useState, type FormEvent } from 'react';
import { AlertCircle, Save, X } from 'lucide-react';

export interface EditableProductData {
  id: string;
  name: string;
  price_idr: number;
  manual_stock: number;
  fulfillment_type: 'auto_stock' | 'manual_queue';
  delivery_eta?: string;
  description?: string;
  delivery_rules?: string;
}

export interface ProductEditPatch {
  name: string;
  priceIdr: number;
  manualStock?: number;
  deliveryEta: string;
  description: string;
  deliveryRules: string;
}

interface ProductEditFormProps {
  product: EditableProductData;
  minPrice?: number;
  onSave: (patch: ProductEditPatch) => Promise<string | null>;
  onCancel: () => void;
}

export default function ProductEditForm({
  product,
  minPrice = 1000,
  onSave,
  onCancel,
}: ProductEditFormProps) {
  const idPrefix = useId();
  const [name, setName] = useState(product.name);
  const [priceIdr, setPriceIdr] = useState(String(product.price_idr));
  const [manualStock, setManualStock] = useState(String(product.manual_stock));
  const [deliveryEta, setDeliveryEta] = useState(product.delivery_eta || '');
  const [description, setDescription] = useState(product.description || '');
  const [deliveryRules, setDeliveryRules] = useState(product.delivery_rules || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg('');

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Nama produk minimal 2 karakter.');
      return;
    }

    const parsedPrice = Math.round(Number(priceIdr));
    if (!Number.isFinite(parsedPrice) || parsedPrice < minPrice) {
      setErrorMsg(`Harga minimal Rp${minPrice.toLocaleString('id-ID')}.`);
      return;
    }

    const patch: ProductEditPatch = {
      name: trimmedName,
      priceIdr: parsedPrice,
      deliveryEta: deliveryEta.trim() || (product.fulfillment_type === 'auto_stock' ? 'Otomatis Instan' : '5 - 30 Menit'),
      description: description.trim(),
      deliveryRules: deliveryRules.trim(),
    };

    if (product.fulfillment_type === 'manual_queue') {
      const parsedStock = Math.round(Number(manualStock));
      if (!Number.isFinite(parsedStock) || parsedStock < 0) {
        setErrorMsg('Stok manual tidak boleh negatif.');
        return;
      }
      patch.manualStock = parsedStock;
    }

    setSaving(true);
    try {
      const err = await onSave(patch);
      if (err) {
        setErrorMsg(err);
        return;
      }
      onCancel();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="pt-3 mt-1 border-t border-slate-800/80 space-y-3 bg-slate-950/50 rounded-xl p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-extrabold text-indigo-200">Edit Detail Produk</h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Tutup form edit"
          className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1 sm:col-span-2">
          <label htmlFor={`${idPrefix}-name`} className="block text-[11px] font-bold text-slate-300">
            Nama Produk
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field-input !min-h-[42px] text-xs"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-price`} className="block text-[11px] font-bold text-slate-300">
            Harga (IDR)
          </label>
          <input
            id={`${idPrefix}-price`}
            type="number"
            min={minPrice}
            required
            inputMode="numeric"
            value={priceIdr}
            onChange={(e) => setPriceIdr(e.target.value)}
            className="field-input !min-h-[42px] text-xs tabular-nums"
          />
        </div>

        {product.fulfillment_type === 'manual_queue' ? (
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-stock`} className="block text-[11px] font-bold text-slate-300">
              Stok Manual
            </label>
            <input
              id={`${idPrefix}-stock`}
              type="number"
              min={0}
              required
              inputMode="numeric"
              value={manualStock}
              onChange={(e) => setManualStock(e.target.value)}
              className="field-input !min-h-[42px] text-xs tabular-nums"
            />
          </div>
        ) : (
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-eta`} className="block text-[11px] font-bold text-slate-300">
              Estimasi Pengiriman
            </label>
            <input
              id={`${idPrefix}-eta`}
              type="text"
              maxLength={80}
              value={deliveryEta}
              onChange={(e) => setDeliveryEta(e.target.value)}
              placeholder="Otomatis Instan"
              className="field-input !min-h-[42px] text-xs"
            />
          </div>
        )}

        {product.fulfillment_type === 'manual_queue' && (
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor={`${idPrefix}-eta`} className="block text-[11px] font-bold text-slate-300">
              Estimasi Pengiriman
            </label>
            <input
              id={`${idPrefix}-eta`}
              type="text"
              maxLength={80}
              value={deliveryEta}
              onChange={(e) => setDeliveryEta(e.target.value)}
              placeholder="Contoh: 5 - 30 Menit"
              className="field-input !min-h-[42px] text-xs"
            />
          </div>
        )}

        <div className="space-y-1 sm:col-span-2">
          <label htmlFor={`${idPrefix}-desc`} className="block text-[11px] font-bold text-slate-300">
            Deskripsi Produk
          </label>
          <textarea
            id={`${idPrefix}-desc`}
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Jelaskan detail item, kelebihan, dan isi paket yang didapat pembeli..."
            className="field-input text-xs leading-relaxed"
          />
        </div>

        <div className="space-y-1 sm:col-span-2">
          <label htmlFor={`${idPrefix}-rules`} className="block text-[11px] font-bold text-slate-300">
            Aturan &amp; Cara Pengiriman di Roblox
          </label>
          <textarea
            id={`${idPrefix}-rules`}
            rows={2}
            maxLength={1000}
            value={deliveryRules}
            onChange={(e) => setDeliveryRules(e.target.value)}
            placeholder="Contoh: Tulis Username Roblox yang benar. Setelah lunas, penjual kirim lewat chat pesanan & trade in-game."
            className="field-input text-xs leading-relaxed"
          />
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

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={saving}
          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[42px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
        >
          Batal
        </button>
      </div>
    </form>
  );
}
