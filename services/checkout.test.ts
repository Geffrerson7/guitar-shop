// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import type { DatosCheckout } from "@/lib/validaciones/checkout";
import { crearPedido } from "./checkout";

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

it("un fallo de consulta de una sesión existente no cancela ni reserva otra vez", async () => {
  buscar.mockResolvedValueOnce(pendiente);
  recuperar.mockRejectedValueOnce(new Error("tiempo agotado"));
  await expect(crearPedido(datos)).rejects.toThrow("tiempo agotado");
  expect(reservar).not.toHaveBeenCalled();
  expect(crear).not.toHaveBeenCalled();
  expect(compensar).not.toHaveBeenCalled();
});
