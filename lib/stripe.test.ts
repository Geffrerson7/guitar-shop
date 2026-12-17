// @vitest-environment node
import { expect, it, vi } from "vitest";
import type Stripe from "stripe";

vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
const { crearSesionCheckout, lineasStripe, stripe } = await import("./stripe");

it.each([
  ["dark", "#1c1917", "#c99a5b"],
  ["light", "#f5efe4", "#854d0e"],
] as const)(
  "envía a Stripe la paleta del tema %s",
  async (tema, fondo, boton) => {
    const crear = vi
      .spyOn(stripe.checkout.sessions, "create")
      .mockResolvedValue({} as Stripe.Response<Stripe.Checkout.Session>);
    try {
      await crearSesionCheckout("pedido", "ana@example.com", [], tema);
      expect(crear).toHaveBeenCalledWith(
        expect.objectContaining({
          branding_settings: { background_color: fondo, button_color: boton },
        }),
        { idempotencyKey: "checkout-pedido" },
      );
    } finally {
      crear.mockRestore();
    }
  },
);

it("construye las líneas de Stripe con cantidades y precios unitarios en céntimos", () => {
  const items = [
    {
      productoId: 1,
      nombre: "Guitarra",
      marca: "Taller",
      precioUnitarioCentimos: 125_000,
      cantidad: 2,
    },
    {
      productoId: 2,
      nombre: "Accesorio",
      marca: "Taller",
      precioUnitarioCentimos: 450,
      cantidad: 1,
    },
  ];
  expect(lineasStripe(items)).toEqual([
    {
      quantity: 2,
      price_data: {
        currency: "eur",
        unit_amount: 125_000,
        product_data: { name: "Guitarra" },
      },
    },
    {
      quantity: 1,
      price_data: {
        currency: "eur",
        unit_amount: 450,
        product_data: { name: "Accesorio" },
      },
    },
  ]);
});
