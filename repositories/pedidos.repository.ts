import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
export function pedidoPorClave(claveIdempotencia: string) {
  return prisma.pedido.findUnique({
    where: { claveIdempotencia },
    select: {
      codigo: true,
      estado: true,
      stripeSessionId: true,
      lineas: { select: { productoId: true } },
    },
  });
}

async function devolverStock(tx: Prisma.TransactionClient, pedidoId: number) {
  const lineas = await tx.pedidoItem.findMany({
    where: { pedidoId },
    orderBy: { productoId: "asc" },
    select: { productoId: true, cantidad: true },
  });
  for (const linea of lineas) {
    await tx.producto.update({
      where: { id: linea.productoId },
      data: { stock: { increment: linea.cantidad } },
      select: { id: true },
    });
  }
}

export function pedidoPorSesion(codigo: string, stripeSessionId: string) {
  return prisma.pedido.findUnique({
    where: { codigo, stripeSessionId },
    select: {
      id: true,
      estado: true,
      totalCentimos: true,
      caducadoEn: true,
      lineas: { select: { productoId: true } },
    },
  });
}

export function aplicarEvento(
  eventoId: string,
  pedidoId: number,
  cambio:
    | { estado: "cancelado"; caducadoEn: Date }
    | { estado: "confirmado"; pagadoEn: Date },
) {
  return prisma.$transaction(async (tx) => {
    const evento = await tx.eventoStripe.createMany({
      data: { id: eventoId },
      skipDuplicates: true,
    });
    if (!evento.count) return false;
    const { count } = await tx.pedido.updateMany({
      where: { id: pedidoId, estado: "pendiente" },
      data: cambio,
    });
    if (count && cambio.estado === "cancelado")
      await devolverStock(tx, pedidoId);
    return count === 1;
  });
}

export function consultarResumen(codigo: string) {
  return prisma.pedido.findUnique({
    where: { codigo },
    select: {
      codigo: true,
      estado: true,
      nombre: true,
      email: true,
      localidad: true,
      provincia: true,
      totalCentimos: true,
      creadoEn: true,
      pagadoEn: true,
      caducadoEn: true,
      lineas: {
        orderBy: { id: "asc" },
        select: {
          productoId: true,
          nombre: true,
          marca: true,
          precioUnitarioCentimos: true,
          cantidad: true,
        },
      },
    },
  });
}
