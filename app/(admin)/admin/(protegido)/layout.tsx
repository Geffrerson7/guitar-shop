import type { ReactNode } from "react";
import { requerirAdmin } from "@/lib/sesion";
import { buttonClasses } from "@/components/ui/buttonStyles";
import { salir } from "./actions";

export default async function PanelLayout({
  children,
}: {
  children: ReactNode;
}) {
  const admin = await requerirAdmin();
  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-6">
        <p className="text-ink-soft">{admin.nombre}</p>
        <form action={salir}>
          <button
            type="submit"
            className={buttonClasses("outline", "cursor-pointer")}
          >
            Cerrar sesión
          </button>
        </form>
      </div>
      {children}
    </section>
  );
}
