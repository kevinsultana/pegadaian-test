'use client';

import Swal from 'sweetalert2';
import toast from 'react-hot-toast';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeErrorText(input) {
  if (typeof input === 'string') return input.trim() || 'Terjadi kesalahan pada sistem';
  return (
    input?.response?.data?.message ||
    input?.data?.message ||
    input?.message ||
    'Terjadi kesalahan pada sistem'
  );
}

function parseStructuredError(rawMsg) {
  const rawText = normalizeErrorText(rawMsg);
  const colonIdx = rawText.lastIndexOf(':');
  let headline = '';
  let items = [];

  if (colonIdx > 0 && colonIdx < rawText.length - 1) {
    const prefix = rawText.slice(0, colonIdx).trim();
    const tail = rawText.slice(colonIdx + 1).trim();
    const parts = tail
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length >= 2 && parts.every((p) => p.length <= 64)) {
      headline = prefix;
      items = parts;
    }
  }

  const isDetailed = items.length >= 2 || rawText.length > 105 || rawText.includes('\n');
  return { rawText, headline, items, isDetailed };
}

async function copyErrorToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document !== 'undefined') {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }
}

/**
 * Light enterprise SweetAlert2 configuration aligned with Pegadaian Smart Vault UI
 */
export const VaultSwal = Swal.mixin({
  background: '#ffffff',
  color: '#0f172a',
  confirmButtonColor: '#006838',
  cancelButtonColor: '#e2e8f0',
  customClass: {
    popup: 'border border-slate-300 rounded-lg shadow-lg font-sans',
    title: 'text-base font-semibold text-slate-900',
    htmlContainer: 'text-sm text-slate-600',
    confirmButton:
      'px-4 py-2 rounded-md font-semibold text-xs text-white bg-[#006838] hover:bg-[#00522c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006838]/40',
    cancelButton:
      'px-4 py-2 rounded-md font-medium text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300',
  },
  buttonsStyling: false,
});

const TONE_CONFIRM_CLASSES = {
  primary:
    'px-4 py-2 rounded-md font-semibold text-xs text-white bg-[#006838] hover:bg-[#00522c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006838]/40',
  warn:
    'px-4 py-2 rounded-md font-semibold text-xs text-white bg-amber-600 hover:bg-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600/40',
  danger:
    'px-4 py-2 rounded-md font-semibold text-xs text-white bg-rose-600 hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600/40',
};

/**
 * Konfirmasi aksi terstandar — mendukung argumen posisional `(title, text, confirmText)`
 * maupun objek konfigurasi `{ title, text, confirmText, tone }`.
 */
export const confirmAction = async (
  titleOrOptions = 'Konfirmasi Tindakan',
  textArg = 'Apakah Anda yakin ingin melanjutkan proses ini?',
  confirmTextArg = 'Ya, Lanjutkan'
) => {
  const opts =
    titleOrOptions && typeof titleOrOptions === 'object'
      ? titleOrOptions
      : { title: titleOrOptions, text: textArg, confirmText: confirmTextArg };

  const title = opts.title || 'Konfirmasi Tindakan';
  const text = opts.text ?? 'Apakah Anda yakin ingin melanjutkan proses ini?';
  const confirmButtonText = opts.confirmText || 'Ya, Lanjutkan';
  const tone = opts.tone || 'primary';

  const result = await VaultSwal.fire({
    title,
    text,
    icon: tone === 'danger' ? 'error' : 'warning',
    iconColor: tone === 'danger' ? '#dc2626' : '#b45309',
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText: 'Batal',
    reverseButtons: true,
    customClass: {
      popup: 'border border-slate-300 rounded-lg shadow-lg font-sans',
      title: 'text-base font-semibold text-slate-900',
      htmlContainer: 'text-sm text-slate-600',
      confirmButton: TONE_CONFIRM_CLASSES[tone] || TONE_CONFIRM_CLASSES.primary,
      cancelButton:
        'px-4 py-2 rounded-md font-medium text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300',
    },
  });

  return result.isConfirmed;
};

export const alertSuccess = (title = 'Berhasil', text = '') => {
  return VaultSwal.fire({
    title,
    text,
    icon: 'success',
    iconColor: '#006838',
    timer: 2200,
    showConfirmButton: false,
  });
};

export const alertError = (titleOrErr = 'Terjadi Kesalahan', textArg = '') => {
  const hasExplicitText = Boolean(textArg);
  const parsed = parseStructuredError(hasExplicitText ? textArg : titleOrErr);
  const modalTitle = hasExplicitText ? titleOrErr : parsed.headline || 'Gagal Memproses Permintaan';

  const bodyHtml =
    parsed.items.length > 0
      ? `
        <div class="text-left space-y-2.5">
          <div class="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>Ditemukan <strong class="text-rose-700 font-semibold">${parsed.items.length} item</strong> yang perlu diperiksa ulang:</span>
          </div>
          <div class="max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex flex-wrap gap-1.5">
            ${parsed.items
              .map(
                (item) =>
                  `<span class="inline-flex items-center px-2 py-1 rounded-md bg-white border border-rose-200 text-rose-800 font-mono text-xs font-semibold">${escapeHtml(item)}</span>`
              )
              .join('')}
          </div>
          <div class="flex items-center justify-between gap-2 pt-1">
            <span class="text-[11px] text-slate-400">Salin daftar untuk pengecekan ulang</span>
            <button id="vault-swal-copy-err" type="button" class="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition">
              Salin Pesan
            </button>
          </div>
        </div>
      `
      : `
        <div class="text-left space-y-2.5">
          <div class="max-h-52 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50/60 p-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line break-words">
            ${escapeHtml(parsed.rawText)}
          </div>
          <div class="flex justify-end">
            <button id="vault-swal-copy-err" type="button" class="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition">
              Salin Pesan
            </button>
          </div>
        </div>
      `;

  return VaultSwal.fire({
    title: modalTitle,
    html: bodyHtml,
    icon: 'error',
    iconColor: '#dc2626',
    width: '32rem',
    confirmButtonText: 'Tutup',
    didOpen: (popup) => {
      const copyBtn = popup.querySelector('#vault-swal-copy-err');
      if (!copyBtn) return;
      copyBtn.addEventListener('click', async () => {
        try {
          await copyErrorToClipboard(parsed.rawText);
          copyBtn.textContent = 'Tersalin!';
          copyBtn.className =
            'px-2.5 py-1.5 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 transition';
          setTimeout(() => {
            copyBtn.textContent = 'Salin Pesan';
            copyBtn.className =
              'px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition';
          }, 1800);
        } catch {
          copyBtn.textContent = 'Gagal Salin';
        }
      });
    },
  });
};

const baseToastStyle = {
  background: '#ffffff',
  color: '#0f172a',
  border: '1px solid #cbd5e1',
  borderRadius: '6px',
  fontSize: '13px',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
};

export const showToast = {
  success: (msg) =>
    toast.success(msg, {
      style: {
        ...baseToastStyle,
        borderLeft: '3px solid #006838',
      },
      iconTheme: {
        primary: '#006838',
        secondary: '#ffffff',
      },
    }),

  error: (msg) => {
    const parsed = parseStructuredError(msg);
    if (parsed.isDetailed) {
      return alertError(parsed.headline || 'Permintaan Ditolak', parsed.rawText);
    }

    return toast.custom(
      (t) => (
        <div
          role="alert"
          aria-live="assertive"
          className={`max-w-md w-full bg-white text-slate-900 border border-slate-200 border-l-4 border-l-rose-600 rounded-lg shadow-lg px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] transition-all ${
            t.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
          }`}
        >
          <span className="mt-0.5 w-4 h-4 rounded-full bg-rose-100 text-rose-600 font-bold text-[11px] flex items-center justify-center shrink-0">
            !
          </span>
          <span className="flex-1 leading-snug font-medium break-words">{parsed.rawText}</span>
          <button
            type="button"
            onClick={() => toast.dismiss(t.id)}
            aria-label="Tutup pesan error"
            className="text-slate-400 hover:text-slate-700 text-xs font-bold px-1 leading-none shrink-0"
          >
            ✕
          </button>
        </div>
      ),
      { duration: 5500 }
    );
  },

  loading: (msg) =>
    toast.loading(msg, {
      style: {
        ...baseToastStyle,
        borderLeft: '3px solid #0284c7',
      },
    }),

  dismiss: (id) => toast.dismiss(id),
};
