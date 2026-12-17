"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { acceso } from "@/lib/validaciones/auth";
import { autenticar } from "@/services/auth.service";
import type { ActionResult } from "@/types/action-result";

export async function iniciarSesion(
  _previo: ActionResult<null> | null,
  formulario: FormData,
): Promise<ActionResult<null>> {
  if (!(formulario instanceof FormData)) {
    return { ok: false, error: "El formulario de acceso no es válido." };
  }
  const datos = acceso.safeParse({
    email: formulario.get("email") ?? "",
    password: formulario.get("password") ?? "",
  });
  if (!datos.success) {
    return {
      ok: false,
      error: "Revisa los datos introducidos.",
      fieldErrors: z.flattenError(datos.error).fieldErrors,
    };
  }
  const cabeceras = await headers();
  const origen =
    cabeceras.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    cabeceras.get("x-real-ip") ||
    "local";
  const resultado = await autenticar(datos.data, origen);
  if (!resultado.ok) return resultado;
  redirect("/admin");
}
