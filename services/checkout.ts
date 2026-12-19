import "server-only";
import type Stripe from "stripe";
import { revalidateTag, updateTag } from "next/cache";
import { cacheTags } from "@/lib/cache-tags";
import { crearLimitador } from "@/lib/limite-frecuencia";
import { crearPedido } from "@/lib/pedidos";
import type { DatosCheckout } from "@/lib/validaciones/checkout";
import type { ProblemaLinea, ResultadoCheckout } from "@/types/checkout";

import { esCodigoPedido } from "@/lib/pedidos-calculo";
import { monedaCheckout } from "@/lib/stripe";
import * as pedidos from "@/repositories/pedidos.repository";
export { crearPedido };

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

export async function getPedidoPorCodigo(codigo: string) {
  return esCodigoPedido(codigo) ? pedidos.consultarResumen(codigo) : null;
}

export async function procesarEventoStripe(evento: Stripe.Event) {
  if (
    evento.livemode !== false ||
    (evento.type !== "checkout.session.completed" &&
      evento.type !== "checkout.session.expired")
  )
    return;
  const sesion = evento.data.object;
  const codigo = sesion.client_reference_id;
  if (
    sesion.livemode !== false ||
    !sesion.id.startsWith("cs_test_") ||
    !codigo ||
    sesion.metadata?.codigo !== codigo
  )
    return;

  const pedido = await pedidos.pedidoPorSesion(codigo, sesion.id);
  if (!pedido) return;
  const fecha = new Date(evento.created * 1_000);
  if (evento.type === "checkout.session.completed") {
    if (pedido.estado !== "pendiente" || sesion.payment_status !== "paid")
      return;
    if (
      sesion.amount_total !== pedido.totalCentimos ||
      sesion.currency !== monedaCheckout
    ) {
      console.error("stripe: importe o moneda no coinciden", evento.id);
      return;
    }
    await pedidos.aplicarEvento(evento.id, pedido.id, {
      estado: "confirmado",
      pagadoEn: fecha,
    });
    return;
  }
  // Si el acuse se perdió, repetir la invalidación sin volver a sumar stock.
  if (
    pedido.caducadoEn ||
    (pedido.estado === "pendiente" &&
      (await pedidos.aplicarEvento(evento.id, pedido.id, {
        estado: "cancelado",
        caducadoEn: fecha,
      })))
  ) {
    for (const { productoId } of pedido.lineas) {
      revalidateTag(cacheTags.producto(productoId), { expire: 0 });
    }
  }
}
