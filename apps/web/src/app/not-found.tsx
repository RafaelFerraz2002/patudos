import Link from 'next/link';

export default function NotFound() {
  return (
    <main>
      <h1>Página não encontrada</h1>
      <p>O link pode ter expirado ou o alerta já não estar ativo.</p>
      <Link className="button" href="/">
        Ir para o início
      </Link>
    </main>
  );
}
