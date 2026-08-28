import type { Metadata, Viewport } from 'next';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: 'Neun — Sudoku',
  description: 'Das ruhige Sudoku für jeden Tag.',
  applicationName: 'Neun',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Neun' },
  icons: { icon: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/icon-192.png' },
  openGraph: { title: 'Neun — Sudoku', description: 'Das ruhige Sudoku für jeden Tag.', type: 'website', images: [{ url: '/og.png', width: 1792, height: 928, alt: 'Neun — Sudoku' }] },
  twitter: { card: 'summary_large_image', title: 'Neun — Sudoku', description: 'Das ruhige Sudoku für jeden Tag.', images: ['/og.png'] },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f5f3ee' }, { media: '(prefers-color-scheme: dark)', color: '#101512' }] };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
