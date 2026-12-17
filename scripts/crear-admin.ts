import { altaAdmin } from "@/lib/validaciones/auth";
import { crearAdministrador } from "@/services/auth.service";

async function main() {
  const datos = altaAdmin.safeParse({
    name: process.env.ADMIN_NAME ?? "Administrador",
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  if (!datos.success) {
    console.error(
      "Define ADMIN_EMAIL y ADMIN_PASSWORD (12–128 caracteres). ADMIN_NAME es opcional.",
    );
    process.exitCode = 1;
    return;
  }
  await crearAdministrador(datos.data);
  console.log("Administrador creado.");
}

main().catch(() => {
  console.error(
    "No se pudo crear el administrador. Revisa la conexión y si el correo ya existe.",
  );
  process.exitCode = 1;
});
