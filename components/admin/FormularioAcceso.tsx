"use client";

import { useActionState } from "react";
import { iniciarSesion } from "@/app/(admin)/admin/acceso/actions";
import { buttonClasses } from "@/components/ui/buttonStyles";

export default function FormularioAcceso() {
  const [estado, enviar, enviando] = useActionState(iniciarSesion, null);
  const error = estado && !estado.ok ? estado : null;
  return (
    <form action={enviar} className="mt-10 space-y-6">
      {(["email", "password"] as const).map((campo) => {
        const mensaje = error?.fieldErrors?.[campo]?.[0];
        return (
          <div key={campo}>
            <label className="block text-sm font-medium" htmlFor={campo}>
              {campo === "email" ? "Correo electrónico" : "Contraseña"}
            </label>
            <input
              id={campo}
              name={campo}
              type={campo}
              required
              maxLength={campo === "email" ? 254 : 128}
              autoComplete={campo === "email" ? "username" : "current-password"}
              aria-invalid={!!mensaje}
              aria-describedby={mensaje ? `${campo}-error` : undefined}
              className="mt-2 w-full rounded-sm border border-ink-soft bg-paper px-4 py-3"
            />
            {mensaje && (
              <p id={`${campo}-error`} className="mt-2 text-sm text-accent">
                {mensaje}
              </p>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-accent">
          {error.error}
        </p>
      )}
      <button
        type="submit"
        disabled={enviando}
        className={buttonClasses("solid", "w-full cursor-pointer")}
      >
        {enviando ? "Verificando…" : "Iniciar sesión"}
      </button>
    </form>
  );
}
