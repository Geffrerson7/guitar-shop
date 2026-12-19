import type Stripe from "stripe";
import { env } from "@/env";
import { procesarEventoStripe } from "@/services/checkout";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const firma = request.headers.get("stripe-signature");
  if (!firma) return new Response("Falta la firma", { status: 400 });

  let evento: Stripe.Event;
  try {
    evento = stripe.webhooks.constructEvent(
      await request.text(),
      firma,
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return new Response("Firma no válida", { status: 400 });
  }

  try {
    await procesarEventoStripe(evento);
    return new Response(null, { status: 200 });
  } catch {
    console.error("stripe: no se pudo procesar el evento", evento.id);
    return new Response("Error al procesar el evento", { status: 500 });
  }
}
