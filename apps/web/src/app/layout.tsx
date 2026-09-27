import type React from 'react';
import type { Metadata } from 'next';
import { HydrationMarker } from '@/components/HydrationMarker';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Patudos', template: '%s · Patudos' },
  description: 'A rede social dos animais de estimação, com Perdidos & Achados.',
  openGraph: { siteName: 'Patudos', locale: 'pt_PT', type: 'website' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT">
      <body>
        {children}
        <HydrationMarker />
      </body>
    </html>
  );
}
