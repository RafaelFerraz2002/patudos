import Link from 'next/link';
import { copy } from '@/lib/copy';

/** Shared by every public page: unknown or cancelled alerts, regenerated collar QR codes, … */
export default function NotFound() {
  return (
    <main>
      <h1>{copy.notFound.title}</h1>
      <p>{copy.notFound.body}</p>
      <Link className="button" href="/">
        {copy.notFound.home}
      </Link>
    </main>
  );
}
