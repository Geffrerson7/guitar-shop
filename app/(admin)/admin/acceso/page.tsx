import FormularioAcceso from "@/components/admin/FormularioAcceso";

export default function Acceso() {
  return (
    <section className="mx-auto w-full max-w-md">
      <p className="mb-4 text-sm font-medium tracking-[0.18em] text-accent uppercase">
        Administración
      </p>
      <h1 className="font-display text-h2">Iniciar sesión</h1>
      <FormularioAcceso />
    </section>
  );
}
