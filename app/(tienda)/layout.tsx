import type { ReactNode } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CarritoProvider } from "@/features/carrito/CarritoProvider";

export default function TiendaLayout({ children }: { children: ReactNode }) {
  return (
    <CarritoProvider>
      <div className="flex min-h-screen flex-col bg-paper text-ink">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-paper"
        >
          Saltar al contenido
        </a>
        <Header />
        <main id="contenido" tabIndex={-1} className="flex-1">
          {children}
        </main>
        <Footer />
      </div>
    </CarritoProvider>
  );
}
