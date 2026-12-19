import "server-only";
import type Stripe from "stripe";
import { revalidateTag, updateTag } from "next/cache";
import { cacheTags } from "@/lib/cache-tags";
import { crearLimitador } from "@/lib/limite-frecuencia";
import {
  calcularPedido,
  esCodigoPedido,
  generarCodigoPedido,
} from "@/lib/pedidos-calculo";
import {
  parametrosCheckout,
  monedaCheckout,
  stripe,
  urlCheckout,
} from "@/lib/stripe";
import type { DatosCheckout } from "@/lib/validaciones/checkout";
import * as pedidos from "@/repositories/pedidos.repository";
import type { ProblemaLinea, ResultadoCheckout } from "@/types/checkout";

type ResultadoPedido =
  | {
      ok: true;
      codigo: string;
      repetido: boolean;
      productoIds: number[];
      urlPago: string | null;
    }
  | { ok: false; problemas: ProblemaLinea[] };

const limitador = crearLimitador({ maximo: 5, ventanaMs: 10 * 60_000 });

export class CheckoutCancelado extends Error {
  constructor() {
    super(
      "No hemos podido abrir Stripe Checkout. Hemos liberado la reserva. Puedes volver a intentarlo.",
    );
  }
}

function actualizarStock(ids: number[]) {
  for (const id of ids) updateTag(cacheTags.producto(id));
}

async function reutilizarPedido(
  pedido: NonNullable<Awaited<ReturnType<typeof pedidos.pedidoPorClave>>>,
  clave: string,
): Promise<ResultadoPedido> {
  // Otra instancia puede haber confirmado la reserva y seguir esperando a
  // Stripe. No abrir una segunda sesión ni mantener conexiones al esperar.
  for (const ms of [50, 150, 400]) {
    if (pedido.estado !== "pendiente" || pedido.stripeSessionId) break;
    await new Promise((resolve) => setTimeout(resolve, ms));
    pedido = (await pedidos.pedidoPorClave(clave)) ?? pedido;
  }
  if (pedido.estado === "cancelado" && !pedido.stripeSessionId)
    throw new CheckoutCancelado();
  let urlPago = null;
  if (pedido.estado === "pendiente") {
    if (!pedido.stripeSessionId) throw new CheckoutEnCurso();
    urlPago = urlCheckout(
      await stripe.checkout.sessions.retrieve(pedido.stripeSessionId),
    );
  }
  const productoIds = pedido.lineas.map((l) => l.productoId);
  actualizarStock(productoIds);
  return {
    ok: true,
    codigo: pedido.codigo,
    productoIds,
    repetido: true,
    urlPago,
  };
}

class CheckoutEnCurso extends Error {
  constructor() {
    super("Estamos preparando el pago. Vuelve a intentarlo en unos segundos.");
  }
}

export async function crearPedido(
  datos: DatosCheckout,
  ahora = new Date(),
): Promise<ResultadoPedido> {
  const clave = datos.claveIdempotencia;
  const existente = await pedidos.pedidoPorClave(clave);
  if (existente) return reutilizarPedido(existente, clave);

  const reserva = await pedidos.reservarPedidoPendiente(
    datos,
    generarCodigoPedido(),
    ahora,
    (productos) => calcularPedido(datos.lineas, productos),
  );
  if ("repetido" in reserva) return reutilizarPedido(reserva.repetido, clave);
  if (!reserva.ok) {
    // El ganador pudo llevarse la última unidad mientras esperábamos el bloqueo.
    const ganador = await pedidos.pedidoPorClave(clave);
    return ganador ? reutilizarPedido(ganador, clave) : reserva;
  }

  const { pedido, items } = reserva;
  const productoIds = items.map((i) => i.productoId);
  let urlPago: string;
  try {
    // La transacción ya terminó. La URL solo sale después de guardar la sesión.
    const sesion = await stripe.checkout.sessions.create(
      parametrosCheckout(pedido.codigo, pedido.email, items, datos.tema),
      { idempotencyKey: `checkout-${pedido.codigo}` },
    );
    const url = urlCheckout(sesion);
    if (!url) throw new Error("Sesión de Stripe no utilizable");
    await pedidos.asignarSesionStripe(pedido.id, sesion.id);
    urlPago = url;
  } catch {
    if (await pedidos.compensarFalloCheckout(pedido.id)) {
      actualizarStock(productoIds);
      throw new CheckoutCancelado();
    }
    const actual = await pedidos.pedidoPorClave(clave);
    if (actual) return reutilizarPedido(actual, clave);
    throw new Error("No se pudo verificar el estado del pedido.");
  }
  actualizarStock(productoIds);
  return {
    ok: true,
    codigo: pedido.codigo,
    productoIds,
    repetido: false,
    urlPago,
  };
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
    return {
      ok: true,
      data: { codigo: resultado.codigo, urlPago: resultado.urlPago },
    };
  } catch (error) {
    if (error instanceof CheckoutCancelado) {
      return {
        ok: false,
        error: error.message,
        fieldErrors: { claveIdempotencia: ["Intento cancelado"] },
      };
    }
    if (error instanceof CheckoutEnCurso)
      return { ok: false, error: error.message };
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
