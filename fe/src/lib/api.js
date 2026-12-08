import axios from 'axios';
import { showToast } from './alerts';
import { startRequestLoading, finishRequestLoading } from './loadingTracker';

// Ambil base URL endpoint dari environment variable
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '/api';

/**
 * Axios instance terkonfigurasi untuk Pegadaian Smart Vault
 */
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Request Interceptor:
 * Otomatis menyematkan Authorization Bearer Token dari localStorage di setiap request
 */
apiClient.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('pegadaian_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      const scannerId = localStorage.getItem('pegadaian_scanner_id');
      if (scannerId) {
        config.headers['X-Scanner-Id'] = scannerId;
      }
      const outletCode = localStorage.getItem('pegadaian_outlet_code');
      if (outletCode) {
        config.headers['X-Outlet-Code'] = outletCode;
      }
      if (!config.skipGlobalOverlay) {
        config._loadingToken = startRequestLoading(config.method, config.loadingLabel);
      }
    }
    return config;
  },
  (error) => {
    if (error?.config?._loadingToken && !error.config._loadingFinished) {
      error.config._loadingFinished = true;
      finishRequestLoading(error.config._loadingToken);
    }
    return Promise.reject(error);
  }
);

/**
 * Response Interceptor:
 * Menangani respon sukses dan sentralisasi penanganan error seperti token kedaluwarsa (401),
 * izin ditolak (403), atau server error.
 */
apiClient.interceptors.response.use(
  (response) => {
    if (response?.config?._loadingToken && !response.config._loadingFinished) {
      response.config._loadingFinished = true;
      finishRequestLoading(response.config._loadingToken);
    }
    // Kembalikan data dari API jika berformat standar { success: true, ... }
    return response.data;
  },
  (error) => {
    if (error?.config?._loadingToken && !error.config._loadingFinished) {
      error.config._loadingFinished = true;
      finishRequestLoading(error.config._loadingToken);
    }
    if (error.response) {
      const { status, data } = error.response;
      const message =
        data?.message ||
        (Array.isArray(data?.errors) ? data.errors.join(', ') : null) ||
        error.message ||
        'Terjadi kesalahan pada server';

      // Jika sesi login expired atau unauthorized
      if (status === 401 && typeof window !== 'undefined') {
        const currentPath = window.location.pathname;
        if (currentPath !== '/login') {
          localStorage.removeItem('pegadaian_token');
          localStorage.removeItem('pegadaian_user');
          showToast.error('Sesi login telah kedaluwarsa. Silakan login kembali.');
          window.location.href = '/login';
        }
      }

      const customError = new Error(message);
      customError.status = status;
      customError.data = data;
      customError.response = error.response;
      return Promise.reject(customError);
    } else if (error.request) {
      const msg = 'Gagal terhubung ke server backend API. Pastikan service backend aktif.';
      const networkError = new Error(msg);
      networkError.response = { data: { success: false, message: msg } };
      return Promise.reject(networkError);
    }

    return Promise.reject(error);
  }
);

/**
 * Wrapper seragam apiRequest menggunakan Axios
 * Mendukung kompatibilitas signature: apiRequest(endpoint, { method, body/data, params, headers })
 */
export async function apiRequest(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const data = options.body ? (typeof options.body === 'string' ? JSON.parse(options.body) : options.body) : options.data;

  return apiClient.request({
    url: endpoint,
    method,
    data,
    params: options.params,
    headers: options.headers,
    loadingLabel: options.loadingLabel,
    skipGlobalOverlay: options.skipGlobalOverlay,
  });
}

export default apiClient;
