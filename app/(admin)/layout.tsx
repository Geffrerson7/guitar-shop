import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import Container from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Administración",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b border-line">
        <Container className="flex items-center justify-between py-4">
          <Link href="/" className="font-display text-2xl sm:text-3xl">
            Voltio &amp; Madera
          </Link>
          <ThemeToggle />
        </Container>
      </header>
      <main className="flex flex-1 flex-col justify-center px-5 py-16">
        {children}
      </main>
    </div>
  );
}
