import type { Metadata } from 'next';
import { getLang } from '@/lib/i18n';
import './globals.css';

export const metadata: Metadata = {
  title: 'AOAO · Accounting for contractors',
  description: 'Bilingual accounting and project finance for UAE contracting companies.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;700&family=IBM+Plex+Sans+Arabic:wght@400;500;700&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
