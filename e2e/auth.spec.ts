import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { cerrarDb, limpiarAdmin, revocarAdmin } from "./db";

test.afterAll(cerrarDb);

test("el panel exige sesión aunque se presente una cookie inválida", async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/acceso$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await expect(page.getByRole("link", { name: /Carrito/ })).toHaveCount(0);
  await context.addCookies([
    { name: "better-auth.session_token", value: "invalida", url: baseURL! },
  ]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/acceso$/);
});

test("la API no expone registro, alta administrativa ni acceso alternativo", async ({
  request,
}) => {
  for (const path of ["sign-up/email", "admin/create-user", "sign-in/email"]) {
    const response = await request.post(`/api/auth/${path}`, { data: {} });
    expect(response.status()).toBe(404);
  }
});

test("acceso, cierre y revocación de permisos en una sesión vigente", async ({
  page,
}) => {
  const email = `admin-${randomUUID()}@example.com`;
  const password = randomUUID();
  async function acceder(clave: string) {
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña").fill(clave);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
  }
  try {
    execFileSync(
      process.execPath,
      [
        "--conditions=react-server",
        "--import",
        "tsx",
        "scripts/crear-admin.ts",
      ],
      {
        env: { ...process.env, ADMIN_EMAIL: email, ADMIN_PASSWORD: password },
        timeout: 25000,
      },
    );
    await page.goto("/admin/acceso");
    await acceder("incorrecta");
    await expect(page.locator("form").getByRole("alert")).toHaveText(
      "Correo o contraseña incorrectos.",
    );
    await acceder(password);
    await expect(
      page.getByRole("heading", { name: "Panel de administración" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/admin\/acceso$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/acceso$/);
    await acceder(password);
    await expect(page).toHaveURL(/\/admin$/);
    await revocarAdmin(email);
    const respuesta = await page.reload();
    expect(respuesta?.status()).toBe(403);
    await expect(
      page.getByRole("heading", { name: "Acceso denegado" }),
    ).toBeVisible();
  } finally {
    await limpiarAdmin(email);
  }
});
