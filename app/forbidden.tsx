import Link from "next/link";

export default function Prohibido() {
  return (
    <main className="mx-auto max-w-xl px-5 py-24">
      <h1 className="font-display text-h2">Acceso denegado</h1>
      <p className="my-6">Tu cuenta no tiene permisos de administración.</p>
      <Link href="/admin/acceso" className="text-accent underline">
        Usar otra cuenta
      </Link>
    </main>
  );
}
