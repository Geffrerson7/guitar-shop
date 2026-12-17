import Link from "next/link";

export default function Panel() {
  return (
    <>
      <h1 className="font-display text-h2">Panel de administración</h1>
      <Link
        href="/"
        className="mt-8 inline-block text-accent underline underline-offset-4"
      >
        Ver tienda
      </Link>
    </>
  );
}
