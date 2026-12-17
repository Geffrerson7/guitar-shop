// @vitest-environment node
import { expect, it, vi } from "vitest";
import { requerirAdmin } from "./sesion";
import { salir } from "@/app/(admin)/admin/(protegido)/actions";

const { getSession, signOut, autorizarAdmin } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(),
  autorizarAdmin: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/services/auth.provider", () => ({
  auth: { api: { getSession, signOut } },
}));
vi.mock("@/services/auth.service", () => ({ autorizarAdmin }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(ruta);
  },
  forbidden: () => {
    throw new Error("403");
  },
}));

it("invocar la acción directamente sin sesión no ejecuta la operación", async () => {
  getSession.mockResolvedValueOnce(null);
  await expect(salir()).rejects.toThrow("/admin/acceso");
  expect(autorizarAdmin).not.toHaveBeenCalled();
  expect(signOut).not.toHaveBeenCalled();
});

it("comprueba el rol vigente a partir de la identidad de la sesión", async () => {
  getSession.mockResolvedValueOnce({ user: { id: "1", role: "admin" } });
  autorizarAdmin.mockResolvedValueOnce(null);
  await expect(requerirAdmin()).rejects.toThrow("403");
  expect(autorizarAdmin).toHaveBeenCalledWith("1");
});
