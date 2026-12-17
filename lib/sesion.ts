import "server-only";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { auth } from "@/services/auth.provider";
import { autorizarAdmin } from "@/services/auth.service";

export async function requerirAdmin() {
  const sesion = await auth.api.getSession({ headers: await headers() });
  if (!sesion) redirect("/admin/acceso");
  const admin = await autorizarAdmin(sesion.user.id);
  if (!admin) forbidden();
  return admin;
}

export async function cerrarSesion() {
  await auth.api.signOut({ headers: await headers() });
}
