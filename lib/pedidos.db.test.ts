// @vitest-environment node
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { DatosCheckout } from "./validaciones/checkout";

/*
 * Integración de las transacciones cortas de checkout contra PostgreSQL real.
 * Cada prueba trabaja con productos propios (sufijo único) que se crean antes
 * y se borran al final junto con sus pedidos: el seed no se toca. Se omiten
 * si no hay DATABASE_URL.
 */

const hayBaseDeDatos = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hayBaseDeDatos)("pedidos contra PostgreSQL", () => {
  const sufijo = `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let pedidos: typeof import("@/services/checkout");
  let repositorio: typeof import("@/repositories/pedidos.repository");
  let prisma: (typeof import("./prisma"))["prisma"];
  let stripe: (typeof import("./stripe"))["stripe"];
  let POST: (typeof import("@/app/api/stripe/webhook/route"))["POST"];
  let secreto: string;
  const eventos: string[] = [];
  let n = 0;

  async function producto(stock: number, cambios: { activo?: boolean } = {}) {
    n += 1;
    return prisma.producto.create({
      data: {
        slug: `pedido-${n}-${sufijo}`,
        nombre: `Pieza de prueba ${n}`,
        marca: "Pruebas",
        descripcion: "Producto de prueba de pedidos.",
        precioCentimos: 125_000,
        imagen: "/guitarras/om-series-artisan.webp",
        specs: [],
        stock,
        categoria: { connect: { slug: "accesorios" } },
        ...cambios,
      },
    });
  }

  function datos(
    lineas: DatosCheckout["lineas"],
    clave: string = randomUUID(),
  ): DatosCheckout {
    return {
      tema: "light",
      contacto: {
        nombre: "Ana López",
        email: `ana+${sufijo}@example.com`,
        direccion: "Calle Mayor 12",
        codigoPostal: "28013",
        localidad: "Madrid",
        provincia: "Madrid",
      },
      lineas: [...lineas].sort((a, b) => a.productoId - b.productoId),
      claveIdempotencia: clave,
    };
  }

  async function stockDe(id: number) {
    return (await prisma.producto.findUniqueOrThrow({ where: { id } })).stock;
  }

  async function pedidosDePrueba() {
    return prisma.pedido.count({
      where: { email: `ana+${sufijo}@example.com` },
    });
  }

  beforeAll(async () => {
    pedidos = await import("@/services/checkout");
    repositorio = await import("@/repositories/pedidos.repository");
    ({ prisma } = await import("./prisma"));
    ({ stripe } = await import("./stripe"));
    ({ POST } = await import("@/app/api/stripe/webhook/route"));
    secreto = (await import("@/env")).env.STRIPE_WEBHOOK_SECRET;
  });

  function sesionAbierta(id: string) {
    return {
      id,
      livemode: false,
      status: "open",
      url: `https://checkout.stripe.com/c/pay/${id}`,
    } as Stripe.Response<Stripe.Checkout.Session>;
  }

  beforeEach(() => {
    vi.spyOn(stripe.checkout.sessions, "create").mockImplementation(
      async (parametros) =>
        sesionAbierta(`cs_test_${parametros?.client_reference_id}`),
    );
    vi.spyOn(stripe.checkout.sessions, "retrieve").mockImplementation(
      async (id) => sesionAbierta(id),
    );
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.eventoStripe.deleteMany({ where: { id: { in: eventos } } });
    await prisma.pedido.deleteMany({
      where: { email: `ana+${sufijo}@example.com` },
    });
    await prisma.producto.deleteMany({ where: { slug: { endsWith: sufijo } } });
    await prisma.$disconnect();
  });

  it("crea el pedido con sus líneas, copia los precios y descuenta el stock", async () => {
    const a = await producto(3);
    const b = await producto(1);

    const resultado = await pedidos.crearPedido(
      datos([
        { productoId: a.id, cantidad: 2 },
        { productoId: b.id, cantidad: 1 },
      ]),
    );

    expect(resultado).toMatchObject({ ok: true, repetido: false });
    if (!resultado.ok) return;
    expect(resultado.productoIds).toEqual([a.id, b.id]);

    const pedido = await prisma.pedido.findUniqueOrThrow({
      where: { codigo: resultado.codigo },
      include: { lineas: { orderBy: { productoId: "asc" } } },
    });
    expect(pedido).toMatchObject({
      estado: "pendiente",
      stripeSessionId: `cs_test_${resultado.codigo}`,
      pagadoEn: null,
      totalCentimos: 3 * 125_000,
      nombre: "Ana López",
      telefono: null,
    });
    expect(pedido.lineas).toEqual([
      expect.objectContaining({
        productoId: a.id,
        nombre: a.nombre,
        marca: "Pruebas",
        precioUnitarioCentimos: 125_000,
        cantidad: 2,
      }),
      expect.objectContaining({ productoId: b.id, cantidad: 1 }),
    ]);
    expect([await stockDe(a.id), await stockDe(b.id)]).toEqual([1, 0]);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        allowed_payment_method_types: ["card"],
        customer_email: `ana+${sufijo}@example.com`,
        client_reference_id: resultado.codigo,
        metadata: { codigo: resultado.codigo },
      }),
      { idempotencyKey: `checkout-${resultado.codigo}` },
    );
  });

  it("el pedido no cambia si después cambia el producto", async () => {
    const a = await producto(2);
    const resultado = await pedidos.crearPedido(
      datos([{ productoId: a.id, cantidad: 1 }]),
    );
    if (!resultado.ok) throw new Error("debía crearse");

    await prisma.producto.update({
      where: { id: a.id },
      data: { precioCentimos: 1, nombre: "Renombrada" },
    });

    const resumen = await pedidos.getPedidoPorCodigo(resultado.codigo);
    expect(resumen).toMatchObject({
      totalCentimos: 125_000,
      lineas: [{ nombre: a.nombre, precioUnitarioCentimos: 125_000 }],
    });
  });

  it("con stock insuficiente no crea nada ni descuenta ninguna línea", async () => {
    const bien = await producto(5);
    const corta = await producto(1);
    const antes = await pedidosDePrueba();

    const resultado = await pedidos.crearPedido(
      datos([
        { productoId: bien.id, cantidad: 1 },
        { productoId: corta.id, cantidad: 2 },
      ]),
    );

    expect(resultado).toEqual({
      ok: false,
      problemas: [
        {
          productoId: corta.id,
          nombre: corta.nombre,
          motivo: "stock-insuficiente",
          disponibles: 1,
        },
      ],
    });
    expect(await pedidosDePrueba()).toBe(antes);
    expect([await stockDe(bien.id), await stockDe(corta.id)]).toEqual([5, 1]);
  });

  it("rechaza un producto inactivo o inexistente", async () => {
    const inactivo = await producto(4, { activo: false });

    const resultado = await pedidos.crearPedido(
      datos([
        { productoId: inactivo.id, cantidad: 1 },
        { productoId: 2_000_000_000, cantidad: 1 },
      ]),
    );

    expect(resultado).toMatchObject({
      ok: false,
      problemas: [
        { productoId: inactivo.id, motivo: "no-disponible" },
        { productoId: 2_000_000_000, nombre: null, motivo: "no-disponible" },
      ],
    });
    expect(await stockDe(inactivo.id)).toBe(4);
  });

  it("dos pedidos a la vez sobre la última unidad: solo uno se crea", async () => {
    const ultima = await producto(1);
    const antes = await pedidosDePrueba();

    const resultados = await Promise.all([
      pedidos.crearPedido(datos([{ productoId: ultima.id, cantidad: 1 }])),
      pedidos.crearPedido(datos([{ productoId: ultima.id, cantidad: 1 }])),
    ]);

    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.find((r) => !r.ok)).toMatchObject({
      problemas: [{ productoId: ultima.id, motivo: "agotado" }],
    });
    expect(await stockDe(ultima.id)).toBe(0);
    expect(await pedidosDePrueba()).toBe(antes + 1);
  });

  it("pedidos cruzados sobre los mismos productos no se interbloquean", async () => {
    const a = await producto(10);
    const b = await producto(10);

    const resultados = await Promise.all(
      Array.from({ length: 6 }, () =>
        pedidos.crearPedido(
          datos([
            { productoId: a.id, cantidad: 1 },
            { productoId: b.id, cantidad: 1 },
          ]),
        ),
      ),
    );

    expect(resultados.every((r) => r.ok)).toBe(true);
    expect([await stockDe(a.id), await stockDe(b.id)]).toEqual([4, 4]);
  });

  it("reenviar con la misma clave devuelve el mismo pedido", async () => {
    const a = await producto(1);
    const clave = randomUUID();
    const antes = await pedidosDePrueba();

    const primero = await pedidos.crearPedido(
      datos([{ productoId: a.id, cantidad: 1 }], clave),
    );
    const segundo = await pedidos.crearPedido(
      datos([{ productoId: a.id, cantidad: 1 }], clave),
    );

    expect(primero).toMatchObject({ ok: true, repetido: false });
    expect(segundo).toMatchObject({ ok: true, repetido: true });
    if (primero.ok && segundo.ok) {
      expect(segundo.urlPago).toBe(primero.urlPago);
      expect(stripe.checkout.sessions.retrieve).toHaveBeenCalledWith(
        `cs_test_${primero.codigo}`,
      );
    }
    expect(primero.ok && segundo.ok && segundo.codigo).toBe(
      primero.ok && primero.codigo,
    );
    expect(await stockDe(a.id)).toBe(0);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect(await pedidosDePrueba()).toBe(antes + 1);
  });

  it("dos envíos simultáneos con la misma clave crean un solo pedido", async () => {
    const a = await producto(1);
    const clave = randomUUID();
    const antes = await pedidosDePrueba();

    const resultados = await Promise.all(
      Array.from({ length: 3 }, () =>
        pedidos.crearPedido(datos([{ productoId: a.id, cantidad: 1 }], clave)),
      ),
    );

    expect(resultados.every((r) => r.ok)).toBe(true);
    const codigos = new Set(resultados.map((r) => r.ok && r.codigo));
    expect(codigos.size).toBe(1);
    expect(await stockDe(a.id)).toBe(0);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect(await pedidosDePrueba()).toBe(antes + 1);
  });

  it("la base de datos impide un stock negativo", async () => {
    const a = await producto(0);
    await expect(
      prisma.producto.update({
        where: { id: a.id },
        data: { stock: { decrement: 1 } },
      }),
    ).rejects.toThrow();
  });

  it("getPedidoPorCodigo ignora códigos mal formados o inexistentes", async () => {
    expect(await pedidos.getPedidoPorCodigo("1")).toBeNull();
    expect(
      await pedidos.getPedidoPorCodigo("VM-0000-0000-0000-0000"),
    ).toBeNull();
  });

  it("la reserva está confirmada y sin bloqueos mientras Stripe sigue en curso", async () => {
    const pieza = await producto(3);
    const intento = datos([{ productoId: pieza.id, cantidad: 2 }]);
    vi.mocked(stripe.checkout.sessions.create).mockImplementationOnce(
      async () => {
        const pedido = await prisma.pedido.findUniqueOrThrow({
          where: { claveIdempotencia: intento.claveIdempotencia },
        });
        expect(pedido).toMatchObject({
          estado: "pendiente",
          stripeSessionId: null,
          totalCentimos: 250_000,
        });
        const filas = await prisma.$queryRaw<{ stock: number }[]>`
        SELECT stock FROM "Producto" WHERE id = ${pieza.id} FOR UPDATE NOWAIT`;
        expect(filas).toEqual([{ stock: 1 }]);
        return sesionAbierta(`cs_test_${pedido.codigo}`);
      },
    );
    const resultado = await pedidos.crearPedido(intento);
    expect(resultado.ok).toBe(true);
    const pedido = await prisma.pedido.findUniqueOrThrow({
      where: { claveIdempotencia: intento.claveIdempotencia },
    });
    expect(await repositorio.compensarFalloCheckout(pedido.id)).toBe(false);
    expect(await stockDe(pieza.id)).toBe(1);
  });

  it("si Stripe falla, cancela el pedido y devuelve todas las unidades exactamente una vez", async () => {
    const a = await producto(1);
    const b = await producto(5);
    const antes = await pedidosDePrueba();
    const intento = datos([
      { productoId: a.id, cantidad: 1 },
      { productoId: b.id, cantidad: 3 },
    ]);
    vi.mocked(stripe.checkout.sessions.create).mockRejectedValueOnce(
      new Error("Stripe no disponible"),
    );

    await expect(pedidos.crearPedido(intento)).rejects.toThrow(
      pedidos.CheckoutCancelado,
    );
    const pedido = await prisma.pedido.findUniqueOrThrow({
      where: { claveIdempotencia: intento.claveIdempotencia },
    });
    expect(pedido).toMatchObject({
      estado: "cancelado",
      stripeSessionId: null,
      caducadoEn: null,
    });
    expect([await stockDe(a.id), await stockDe(b.id)]).toEqual([1, 5]);
    expect(await pedidosDePrueba()).toBe(antes + 1);
    expect(await repositorio.compensarFalloCheckout(pedido.id)).toBe(false);
    await expect(pedidos.crearPedido(intento)).rejects.toThrow(
      pedidos.CheckoutCancelado,
    );
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect([await stockDe(a.id), await stockDe(b.id)]).toEqual([1, 5]);
    await expect(
      pedidos.crearPedido(datos(intento.lineas)),
    ).resolves.toMatchObject({ ok: true, repetido: false });
  });

  async function pedidoPendiente() {
    const pieza = await producto(1);
    const resultado = await pedidos.crearPedido(
      datos([{ productoId: pieza.id, cantidad: 1 }]),
    );
    if (!resultado.ok) throw new Error("El pedido debería haberse creado");
    return { codigo: resultado.codigo, productoId: pieza.id };
  }

  function eventoFirmado(
    codigo: string,
    tipo: "completed" | "expired",
    datosSesion = {},
    firmaValida = true,
  ) {
    const id = `evt_${randomUUID()}`;
    eventos.push(id);
    const payload = JSON.stringify({
      id,
      created: Math.floor(Date.now() / 1_000),
      type: `checkout.session.${tipo}`,
      livemode: false,
      data: {
        object: {
          id: `cs_test_${codigo}`,
          livemode: false,
          client_reference_id: codigo,
          metadata: { codigo },
          amount_total: 125_000,
          currency: "eur",
          payment_status: tipo === "completed" ? "paid" : "unpaid",
          ...datosSesion,
        },
      },
    });
    const firma = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: firmaValida ? secreto : "whsec_invalido",
    });
    return {
      id,
      enviar: () =>
        POST(
          new Request("http://localhost/api/stripe/webhook", {
            method: "POST",
            headers: { "stripe-signature": firma },
            body: payload,
          }),
        ),
    };
  }

  it("rechaza firmas inválidas y no confirma importes, monedas ni sesiones que no coinciden", async () => {
    const { codigo, productoId } = await pedidoPendiente();
    const invalido = eventoFirmado(codigo, "completed", {}, false);
    expect((await invalido.enviar()).status).toBe(400);
    expect(
      await prisma.eventoStripe.findUnique({ where: { id: invalido.id } }),
    ).toBeNull();
    const incidente = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const cambios of [
      { amount_total: 1 },
      { currency: "usd" },
      { payment_status: "unpaid" },
      { id: "cs_test_otra" },
    ]) {
      expect(
        (await eventoFirmado(codigo, "completed", cambios).enviar()).status,
      ).toBe(200);
    }
    expect(incidente).toHaveBeenCalledTimes(2);
    expect(await pedidos.getPedidoPorCodigo(codigo)).toMatchObject({
      estado: "pendiente",
      pagadoEn: null,
    });
    expect(await stockDe(productoId)).toBe(0);
  });

  it("confirma una sola vez y un expired tardío no devuelve el stock", async () => {
    const { codigo, productoId } = await pedidoPendiente();
    const pago = eventoFirmado(codigo, "completed");
    const resultados = await Promise.all([pago.enviar(), pago.enviar()]);
    expect(resultados.map(({ status }) => status)).toEqual([200, 200]);
    const antes = await pedidos.getPedidoPorCodigo(codigo);
    expect(antes).toMatchObject({
      estado: "confirmado",
      pagadoEn: expect.any(Date),
    });
    expect(await prisma.eventoStripe.count({ where: { id: pago.id } })).toBe(1);
    expect((await eventoFirmado(codigo, "expired").enviar()).status).toBe(200);
    expect(await pedidos.getPedidoPorCodigo(codigo)).toEqual(antes);
    expect(await stockDe(productoId)).toBe(0);
  });

  it("devuelve el stock una sola vez al caducar, aunque llegue más de un evento", async () => {
    const { codigo, productoId } = await pedidoPendiente();
    const caducado = eventoFirmado(codigo, "expired");
    const otro = eventoFirmado(codigo, "expired");
    const respuestas = await Promise.all([caducado.enviar(), otro.enviar()]);
    expect(respuestas.map(({ status }) => status)).toEqual([200, 200]);
    expect((await caducado.enviar()).status).toBe(200);
    expect(await stockDe(productoId)).toBe(1);
    expect(await pedidos.getPedidoPorCodigo(codigo)).toMatchObject({
      estado: "cancelado",
      caducadoEn: expect.any(Date),
      pagadoEn: null,
    });
  });
});
