import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { monedaCheckout } from "@/lib/stripe";

/** Aplica el evento firmado; devuelve los productos que necesitan revalidación. */
export async function procesarEventoStripe(evento: Stripe.Event) {
  if (
    evento.livemode !== false ||
    (evento.type !== "checkout.session.completed" &&
      evento.type !== "checkout.session.expired")
  ) {
    return [];
  }

  const sesion = evento.data.object;
  const codigo = sesion.client_reference_id;
  if (
    sesion.livemode !== false ||
    !sesion.id.startsWith("cs_test_") ||
    !codigo ||
    sesion.metadata?.codigo !== codigo
  ) {
    return [];
  }

  const caducada = evento.type === "checkout.session.expired";
  const fecha = new Date(evento.created * 1_000);

  return prisma.$transaction(async (tx) => {
    const { count: nuevos } = await tx.eventoStripe.createMany({
      data: { id: evento.id },
      skipDuplicates: true,
    });
    const pedido = await tx.pedido.findUnique({
      where: { stripeSessionId: sesion.id, codigo },
      include: { lineas: { orderBy: { productoId: "asc" } } },
    });
    if (!pedido) return [];

    // En una redelivery también repetimos la invalidación de caché si la
    // respuesta anterior se perdió después de confirmar la transacción.
    if (caducada && pedido.caducadoEn) {
      return pedido.lineas.map((linea) => linea.productoId);
    }
    if (!nuevos || pedido.estado !== "pendiente") return [];

    if (!caducada) {
      if (sesion.payment_status !== "paid") return [];
      if (
        sesion.amount_total !== pedido.totalCentimos ||
        sesion.currency !== monedaCheckout
      ) {
        console.error("stripe: importe o moneda no coinciden", evento.id);
        return [];
      }
    }

    const { count: actualizados } = await tx.pedido.updateMany({
      where: { id: pedido.id, estado: "pendiente" },
      data: caducada
        ? { estado: "cancelado", caducadoEn: fecha }
        : { estado: "confirmado", pagadoEn: fecha },
    });
    if (!actualizados || !caducada) return [];

    for (const linea of pedido.lineas) {
      await tx.producto.update({
        where: { id: linea.productoId },
        data: { stock: { increment: linea.cantidad } },
      });
    }
    return pedido.lineas.map((linea) => linea.productoId);
  });
}
