"use server";

import { headers } from "next/headers";
import { validarCheckout } from "@/lib/validaciones/checkout";
import { iniciarCheckout } from "@/services/checkout";
import type { ResultadoCheckout } from "@/types/checkout";

export async function confirmarPedido(
  _previo: ResultadoCheckout | null,
  formulario: FormData,
): Promise<ResultadoCheckout> {
  if (!(formulario instanceof FormData)) {
    return { ok: false, error: "El formulario de compra no es válido." };
  }
  const validacion = validarCheckout(formulario);
  if (!validacion.ok) {
    if ("mensaje" in validacion)
      return { ok: false, error: validacion.mensaje };
    return {
      ok: false,
      error: "Revisa los datos introducidos.",
      fieldErrors: Object.fromEntries(
        Object.entries(validacion.errores).map(([campo, mensaje]) => [
          campo,
          [mensaje],
        ]),
      ),
    };
  }
  const cabeceras = await headers();
  const ip =
    cabeceras.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    cabeceras.get("x-real-ip") ||
    "desconocida";
  return iniciarCheckout(validacion.datos, ip);
}
