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
      'px-4 py-2 rounded-md font-semibold text-xs text-white bg-[#006838] hover:bg-[#00522c] focus:outline-none focus:ring-2 focus:ring-[#006838]/30',
    cancelButton:
      'px-4 py-2 rounded-md font-medium text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300',
  },
  buttonsStyling: false,
});

export const confirmAction = async (
  title = 'Konfirmasi Tindakan',
  text = 'Apakah Anda yakin ingin melanjutkan proses ini?',
  confirmText = 'Ya, Lanjutkan'
) => {
  const result = await VaultSwal.fire({
    title,
    text,
    icon: 'warning',
    iconColor: '#b45309',
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Batal',
    reverseButtons: true,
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
