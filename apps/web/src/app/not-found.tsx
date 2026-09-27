import Link from 'next/link';

/** Shared by every public page: unknown or cancelled alerts, regenerated collar QR codes, … */
export default function NotFound() {
  return (
    <main>
      <h1>Página não encontrada</h1>
      <p>
        A ligação pode estar errada ou já não ser válida: o alerta pode ter sido removido, ou o
        código QR da coleira pode ter sido substituído por um novo.
      </p>
      <Link className="button" href="/">
        Ir para o início
      </Link>
    </main>
  );
}
