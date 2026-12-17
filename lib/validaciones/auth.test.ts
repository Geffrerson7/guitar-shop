import { expect, it } from "vitest";
import { acceso, altaAdmin } from "./auth";

it("normaliza el correo, conserva la contraseña exacta y descarta roles del cliente", () => {
  const password = "  clave con espacios  ";
  expect(
    acceso.parse({ email: " Ana@Example.COM ", password, role: "admin" }),
  ).toEqual({
    email: "ana@example.com",
    password,
  });
  expect(
    altaAdmin.safeParse({
      name: "Ana",
      email: "ana@example.com",
      password: "corta",
    }).success,
  ).toBe(false);
});
