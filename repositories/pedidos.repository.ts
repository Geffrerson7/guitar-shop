import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { CalculoPedido, ProductoPedido } from "@/lib/pedidos-calculo";
import type { DatosCheckout } from "@/lib/validaciones/checkout";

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

// El servicio aporta una función pura y síncrona: se calcula con las filas
// bloqueadas sin exponer el cliente transaccional ni esperar a Stripe.
export async function reservarPedidoPendiente(
  datos: DatosCheckout,
  codigo: string,
  consentimientoEn: Date,
  calcular: (productos: ProductoPedido[]) => CalculoPedido,
) {
  const ids = datos.lineas.map((l) => l.productoId);
  try {
    return await prisma.$transaction(async (tx) => {
      const productos = await tx.$queryRaw<ProductoPedido[]>`
        SELECT "id", "nombre", "marca", "precioCentimos", "stock", "activo"
        FROM "Producto" WHERE "id" IN (${Prisma.join(ids)})
        ORDER BY "id" FOR UPDATE`;
      const calculo = calcular(productos);
      if (!calculo.ok) return calculo;

      for (const item of calculo.items) {
        await tx.producto.update({
          where: { id: item.productoId },
          data: { stock: { decrement: item.cantidad } },
          select: { id: true },
        });
      }
      const pedido = await tx.pedido.create({
        data: {
          codigo,
          consentimientoEn,
          claveIdempotencia: datos.claveIdempotencia,
          estado: "pendiente",
          ...datos.contacto,
          totalCentimos: calculo.totalCentimos,
          lineas: { create: calculo.items },
        },
        select: { id: true, codigo: true, email: true },
      });
      return { ok: true, pedido, items: calculo.items } as const;
    });
  } catch (error) {
    // La restricción única deshace también el descuento del intento perdedor.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existente = await pedidoPorClave(datos.claveIdempotencia);
      if (existente) return { repetido: existente };
    }
    throw error;
  }
}

export async function asignarSesionStripe(id: number, stripeSessionId: string) {
  const { count } = await prisma.pedido.updateMany({
    where: { id, estado: "pendiente", stripeSessionId: null },
    data: { stripeSessionId },
  });
  if (!count) throw new Error("El pedido ya no admite una sesión de pago.");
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

export function compensarFalloCheckout(id: number) {
  return prisma.$transaction(async (tx) => {
    // Solo quien adquiere la transición devuelve stock. Una sesión ya
    // guardada queda protegida incluso si se perdió el acuse de la escritura.
    const { count } = await tx.pedido.updateMany({
      where: { id, estado: "pendiente", stripeSessionId: null },
      data: { estado: "cancelado" },
    });
    if (count) await devolverStock(tx, id);
    return count === 1;
  });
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
