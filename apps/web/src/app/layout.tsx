import type React from 'react';
import type { Metadata } from 'next';
import { HydrationMarker } from '@/components/HydrationMarker';
import { SiteFooter } from '@/components/SiteFooter';
import { copy } from '@/lib/copy';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: copy.brand, template: `%s · ${copy.brand}` },
  description: copy.meta.siteDescription,
  openGraph: { siteName: copy.brand, locale: 'pt_PT', type: 'website' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT">
      <body>
        {children}
        <SiteFooter />
        <HydrationMarker />
      </body>
    </html>
  );
}
