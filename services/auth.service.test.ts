// @vitest-environment node
import { expect, it, vi } from "vitest";
import { buscarUsuario } from "@/repositories/auth.repository";
import { auth } from "./auth.provider";
import { autenticar, autorizarAdmin } from "./auth.service";

vi.mock("@/repositories/auth.repository", () => ({ buscarUsuario: vi.fn() }));
vi.mock("./auth.provider", () => ({ auth: { api: { signInEmail: vi.fn() } } }));

it("rechaza cuentas eliminadas, suspendidas o sin rol de administrador", async () => {
  const usuario = { id: "1", name: "Ana", role: "admin", banned: false };
  for (const cuenta of [
    null,
    { ...usuario, banned: true },
    { ...usuario, role: "user" },
    { ...usuario, role: null },
  ]) {
    vi.mocked(buscarUsuario).mockResolvedValueOnce(cuenta);
    expect(await autorizarAdmin("1")).toBeNull();
  }
  vi.mocked(buscarUsuario).mockResolvedValueOnce(usuario);
  expect(await autorizarAdmin("1")).toEqual({ id: "1", nombre: "Ana" });
});

it("limita intentos por correo incluso si cambia el origen y oculta errores internos", async () => {
  const datos = { email: "ana@example.com", password: "prueba" };
  vi.mocked(auth.api.signInEmail).mockRejectedValue(new Error("interno"));
  for (let i = 0; i < 5; i++) {
    expect(await autenticar(datos, String(i))).toMatchObject({
      ok: false,
      error: expect.not.stringContaining("interno"),
    });
  }
  expect(await autenticar(datos, "otro")).toMatchObject({
    ok: false,
    error: expect.stringContaining("Demasiados"),
  });
  expect(auth.api.signInEmail).toHaveBeenCalledTimes(5);
});
