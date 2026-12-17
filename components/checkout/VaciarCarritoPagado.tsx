"use client";

import { useEffect } from "react";
import { useCarrito } from "@/features/carrito/CarritoProvider";
import { CLAVE_PAGO } from "@/features/checkout/tipos";

export default function VaciarCarritoPagado({ codigo }: { codigo: string }) {
  const { hidratado, lineas, vaciar } = useCarrito();

  useEffect(() => {
    if (!hidratado) return;
    try {
      const pendiente = sessionStorage.getItem(CLAVE_PAGO);
      if (!pendiente) return;
      const [pedido, lineasDelEnvio] = JSON.parse(pendiente);
      if (pedido !== codigo) return;
      sessionStorage.removeItem(CLAVE_PAGO);
      const carritoActual = lineas.map(({ productoId, cantidad }) => ({
        productoId,
        cantidad,
      }));
      // Una compra no debe borrar artículos añadidos en otra pestaña.
      if (JSON.stringify(carritoActual) === lineasDelEnvio) vaciar();
    } catch {
      // El pago ya está confirmado en servidor; el carrito puede conservarse.
    }
  }, [codigo, hidratado, lineas, vaciar]);

  return null;
}
