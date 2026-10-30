import { copy } from '@/lib/copy';

export default function HomePage() {
  return (
    <main>
      <h1>{copy.brand}</h1>
      <p>{copy.home.intro}</p>
      <p>{copy.home.scope}</p>
    </main>
  );
}
