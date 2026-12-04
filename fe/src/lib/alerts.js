import Swal from 'sweetalert2';
import toast from 'react-hot-toast';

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

export const alertError = (title = 'Terjadi Kesalahan', text = '') => {
  return VaultSwal.fire({
    title,
    text,
    icon: 'error',
    iconColor: '#dc2626',
    confirmButtonText: 'Tutup',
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

  error: (msg) =>
    toast.error(msg, {
      style: {
        ...baseToastStyle,
        borderLeft: '3px solid #dc2626',
      },
      iconTheme: {
        primary: '#dc2626',
        secondary: '#ffffff',
      },
    }),

  loading: (msg) =>
    toast.loading(msg, {
      style: {
        ...baseToastStyle,
        borderLeft: '3px solid #0284c7',
      },
    }),

  dismiss: (id) => toast.dismiss(id),
};
