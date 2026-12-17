// @vitest-environment node
import { expect, it, vi } from "vitest";

vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
const { lineasStripe } = await import("./stripe");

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
