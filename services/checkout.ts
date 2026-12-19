import "server-only";
import { updateTag } from "next/cache";
import { cacheTags } from "@/lib/cache-tags";
import { crearLimitador } from "@/lib/limite-frecuencia";
import { crearPedido } from "@/lib/pedidos";
import type { DatosCheckout } from "@/lib/validaciones/checkout";
import type { ProblemaLinea, ResultadoCheckout } from "@/types/checkout";

const limitador = crearLimitador({ maximo: 5, ventanaMs: 10 * 60_000 });

function actualizarStock(ids: number[]) {
  for (const id of ids) updateTag(cacheTags.producto(id));
}

function textoProblema({ nombre, motivo, disponibles }: ProblemaLinea) {
  const pieza = nombre ?? "Una pieza del carrito";
  if (motivo === "no-disponible") return `${pieza} ya no está a la venta.`;
  if (motivo === "agotado") return `${pieza} se ha agotado.`;
  return `${pieza}: solo ${disponibles === 1 ? "queda 1 unidad" : `quedan ${disponibles} unidades`}.`;
}

export async function iniciarCheckout(
  datos: DatosCheckout,
  ip: string,
): Promise<ResultadoCheckout> {
  if (!limitador.intentar(ip)) {
    return {
      ok: false,
      error:
        "Has hecho varios pedidos seguidos. Espera unos minutos antes de intentarlo de nuevo.",
    };
  }
  try {
    const resultado = await crearPedido(datos);
    if (!resultado.ok)
      return {
        ok: false,
        error:
          "No hemos creado el pedido: el stock ha cambiado mientras comprabas.",
        fieldErrors: { lineas: resultado.problemas.map(textoProblema) },
      };
    actualizarStock(resultado.productoIds);
    return {
      ok: true,
      data: { codigo: resultado.codigo, urlPago: resultado.urlPago },
    };
  } catch (error) {
    console.error(
      "checkout: no se pudo procesar el pedido",
      error instanceof Error ? error.name : typeof error,
    );
    return {
      ok: false,
      error:
        "No hemos podido abrir Stripe Checkout. Inténtalo de nuevo en unos minutos.",
    };
  }
}
