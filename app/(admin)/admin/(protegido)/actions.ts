"use server";

import { redirect } from "next/navigation";
import { cerrarSesion, requerirAdmin } from "@/lib/sesion";

export async function salir() {
  await requerirAdmin();
  await cerrarSesion();
  redirect("/admin/acceso");
}
