import { IBM_Plex_Sans, JetBrains_Mono } from 'next/font/google';
import { AuthProvider } from '@/context/AuthContext';
import { Toaster } from 'react-hot-toast';
import GlobalLoadingIndicator from '@/components/ui/GlobalLoadingIndicator';
import './globals.css';

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata = {
  title: 'Khazanah Emas Pegadaian — Sistem Manajemen Stok & Vault',
  description: 'Sistem pengelolaan stok emas, khazanah Vault, dan Hub Cabang PT Pegadaian',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id" className={`${ibmPlexSans.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-[#f4f6f8] text-slate-900 font-sans antialiased min-h-screen">
        <AuthProvider>
          <GlobalLoadingIndicator />
          {children}
          <Toaster
            position="top-right"
            reverseOrder={false}
            toastOptions={{
              duration: 3500,
              style: {
                background: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                fontSize: '13px',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
              },
            }}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
