import "server-only";
import { APIError } from "better-auth/api";
import { crearLimitador } from "@/lib/limite-frecuencia";
import type { Credenciales } from "@/lib/validaciones/auth";
import { buscarUsuario } from "@/repositories/auth.repository";
import type { ActionResult } from "@/types/action-result";
import type { Administrador } from "@/types/auth";
import { auth } from "./auth.provider";

const porCorreo = crearLimitador({ maximo: 5, ventanaMs: 5 * 60_000 });
const porOrigen = crearLimitador({ maximo: 20, ventanaMs: 5 * 60_000 });

// La identidad procede de una sesión verificada, nunca del formulario.
export async function autorizarAdmin(
  id: string,
): Promise<Administrador | null> {
  const usuario = await buscarUsuario(id);
  if (!usuario || usuario.banned || usuario.role !== "admin") return null;
  return { id: usuario.id, nombre: usuario.name };
}

export async function autenticar(
  credenciales: Credenciales,
  origen: string,
): Promise<ActionResult<null>> {
  if (!porOrigen.intentar(origen) || !porCorreo.intentar(credenciales.email)) {
    return {
      ok: false,
      error: "Demasiados intentos. Vuelve a intentarlo en cinco minutos.",
    };
  }
  try {
    await auth.api.signInEmail({
      body: { ...credenciales, rememberMe: false },
    });
    return { ok: true, data: null };
  } catch (error) {
    if (error instanceof APIError && error.statusCode < 500) {
      return { ok: false, error: "Correo o contraseña incorrectos." };
    }
    return {
      ok: false,
      error: "No se pudo iniciar sesión. Inténtalo más tarde.",
    };
  }
}

// Exclusivo del script local; no se expone como acción ni endpoint de alta.
export async function crearAdministrador(
  datos: Credenciales & { name: string },
) {
  await auth.api.createUser({ body: { ...datos, role: "admin" } });
}
