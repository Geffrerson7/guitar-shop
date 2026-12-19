// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import type { DatosCheckout } from "@/lib/validaciones/checkout";
import { crearPedido, iniciarCheckout } from "./checkout";

const { buscar, reservar, asignar, compensar, crear, recuperar } = vi.hoisted(
  () => ({
    buscar: vi.fn(),
    reservar: vi.fn(),
    asignar: vi.fn(),
    compensar: vi.fn(),
    crear: vi.fn(),
    recuperar: vi.fn(),
  }),
);
vi.mock("@/repositories/pedidos.repository", () => ({
  pedidoPorClave: buscar,
  reservarPedidoPendiente: reservar,
  asignarSesionStripe: asignar,
  compensarFalloCheckout: compensar,
}));
vi.mock("@/lib/stripe", () => ({
  stripe: { checkout: { sessions: { create: crear, retrieve: recuperar } } },
  parametrosCheckout: vi.fn(),
  urlCheckout: (sesion: { url: string | null }) => sesion.url,
}));

const datos: DatosCheckout = {
  tema: "dark",
  claveIdempotencia: crypto.randomUUID(),
  contacto: {
    nombre: "Ana",
    email: "ana@example.com",
    direccion: "Calle Real 1",
    codigoPostal: "28001",
    localidad: "Madrid",
    provincia: "Madrid",
  },
  lineas: [{ productoId: 1, cantidad: 1 }],
};
const pendiente = {
  codigo: "VM-test",
  estado: "pendiente",
  stripeSessionId: "cs_test_1",
  lineas: datos.lineas,
};

beforeEach(() => {
  vi.clearAllMocks();
  buscar.mockResolvedValue(null);
  reservar.mockResolvedValue({
    ok: true,
    pedido: { id: 42, codigo: pendiente.codigo, email: datos.contacto.email },
    items: datos.lineas,
  });
  compensar.mockResolvedValue(true);
});

it("comunica el fallo de Stripe solo después de compensar y no filtra su causa", async () => {
  crear.mockRejectedValueOnce(new Error("detalle privado de Stripe"));
  const resultado = await iniciarCheckout(datos, "local");
  expect(resultado).toMatchObject({
    ok: false,
    error: expect.stringContaining("liberado la reserva"),
  });
  expect(JSON.stringify(resultado)).not.toContain("detalle privado");
  expect(compensar).toHaveBeenCalledWith(42);
  expect(asignar).not.toHaveBeenCalled();
});

it("una sesión sin URL no se vincula ni conserva stock reservado", async () => {
  crear.mockResolvedValueOnce({ id: "cs_test_1", url: null });
  await expect(crearPedido(datos)).rejects.toThrow("liberado la reserva");
  expect(compensar).toHaveBeenCalledWith(42);
  expect(asignar).not.toHaveBeenCalled();
});

it("si se pierde la respuesta de la escritura, recupera la sesión ya guardada", async () => {
  const sesion = {
    id: pendiente.stripeSessionId,
    url: "https://checkout.stripe.com/c/pay/cs_test_1",
  };
  crear.mockResolvedValueOnce(sesion);
  asignar.mockRejectedValueOnce(new Error("conexión interrumpida"));
  compensar.mockResolvedValueOnce(false);
  buscar.mockResolvedValueOnce(null).mockResolvedValueOnce(pendiente);
  recuperar.mockResolvedValueOnce(sesion);
  expect(await crearPedido(datos)).toMatchObject({
    ok: true,
    urlPago: sesion.url,
  });
  expect(recuperar).toHaveBeenCalledWith(sesion.id);
  expect(crear).toHaveBeenCalledTimes(1);
});

it("un fallo de consulta de una sesión existente no cancela ni reserva otra vez", async () => {
  buscar.mockResolvedValueOnce(pendiente);
  recuperar.mockRejectedValueOnce(new Error("tiempo agotado"));
  await expect(crearPedido(datos)).rejects.toThrow("tiempo agotado");
  expect(reservar).not.toHaveBeenCalled();
  expect(crear).not.toHaveBeenCalled();
  expect(compensar).not.toHaveBeenCalled();
});
