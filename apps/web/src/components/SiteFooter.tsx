import { LEGAL_PATHS } from '@patudos/shared';
import Link from 'next/link';
import { copy } from '@/lib/copy';

/**
 * Footer of every web page (decision 190), rendered once by the root layout: links to the
 * privacy policy, the terms and the account deletion section. No state and no fetch.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <nav aria-label={copy.footer.label}>
        <ul>
          <li>
            <Link href={LEGAL_PATHS.privacy}>{copy.footer.privacy}</Link>
          </li>
          <li>
            <Link href={LEGAL_PATHS.terms}>{copy.footer.terms}</Link>
          </li>
          <li>
            <Link href={LEGAL_PATHS.deleteAccount}>{copy.footer.deleteAccount}</Link>
          </li>
        </ul>
      </nav>
      <p>{copy.footer.copyright}</p>
    </footer>
  );
}
