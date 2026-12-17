import "server-only";
import Stripe from "stripe";
import { env } from "@/env";
import type { ItemPedido } from "@/lib/pedidos-calculo";
import { siteUrl } from "@/lib/site";

export const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
  timeout: 5_000,
  maxNetworkRetries: 1,
});

export const monedaCheckout = "eur";

export function lineasStripe(
  items: readonly ItemPedido[],
): Stripe.Checkout.SessionCreateParams.LineItem[] {
  return items.map((item) => ({
    quantity: item.cantidad,
    price_data: {
      currency: monedaCheckout,
      unit_amount: item.precioUnitarioCentimos,
      product_data: { name: item.nombre },
    },
  }));
}

export function urlCheckout(session: Stripe.Checkout.Session): string | null {
  if (
    session.livemode !== false ||
    !session.id.startsWith("cs_test_") ||
    session.status !== "open" ||
    !session.url
  ) {
    return null;
  }
  return new URL(session.url).origin === "https://checkout.stripe.com"
    ? session.url
    : null;
}

export async function crearSesionCheckout(
  codigo: string,
  email: string,
  items: readonly ItemPedido[],
) {
  // En un preview, SITE_URL puede apuntar al dominio canónico de producción.
  const preview = process.env.VERCEL_URL;
  const origen =
    process.env.VERCEL_ENV === "preview" && preview
      ? `https://${preview}`
      : siteUrl;
  const retorno = new URL(`/pedido/${codigo}`, origen).toString();

  return stripe.checkout.sessions.create(
    {
      mode: "payment",
      allowed_payment_method_types: ["card"],
      // Stripe mide el mínimo al recibir la petición. El margen de 15 s
      // cubre el tránsito y el reintento sin arriesgar un expires_at inválido.
      expires_at: Math.ceil(Date.now() / 1_000) + 30 * 60 + 15,
      customer_email: email,
      client_reference_id: codigo,
      metadata: { codigo },
      success_url: retorno,
      cancel_url: retorno,
      line_items: lineasStripe(items),
    },
    { idempotencyKey: `checkout-${codigo}` },
  );
}
