import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ colorScheme: "dark", reducedMotion: "reduce" });

test("el detalle de producto mantiene el contraste en modo oscuro", async ({
  page,
}) => {
  await page.goto("/producto/3", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "OM-Series Artisan",
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2aa"])
    .exclude("[data-decorativo]")
    .analyze();
  expect(violations).toEqual([]);
});

test("respeta el sistema hasta que se elige otro tema y recuerda la elección", async ({
  page,
}) => {
  await page.goto("/contacto");
  const fondo = page.locator("body");
  const claro = page.getByRole("button", { name: "Activar modo claro" });
  const oscuro = page.getByRole("button", { name: "Activar modo oscuro" });

  await expect(fondo).toHaveCSS("background-color", "rgb(28, 25, 23)");
  await claro.focus();
  await page.keyboard.press("Enter");
  await expect(fondo).toHaveCSS("background-color", "rgb(245, 239, 228)");
  await page.reload();
  await expect(fondo).toHaveCSS("background-color", "rgb(245, 239, 228)");

  await oscuro.click();
  await expect(claro).toBeVisible();
  await page.goto("/acerca");
  await expect(fondo).toHaveCSS("background-color", "rgb(28, 25, 23)");
  await expect(page.locator("footer")).toHaveCSS("color", "rgb(245, 239, 228)");
});
