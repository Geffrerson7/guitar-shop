// @vitest-environment node
import { expect, it } from "vitest";

it.skipIf(!process.env.DATABASE_URL)(
  "lee el rol actual sin devolver credenciales ni correo",
  async () => {
    const { prisma } = await import("@/lib/prisma");
    const { buscarUsuario } = await import("./auth.repository");
    const id = crypto.randomUUID();
    const data = { id, name: "Test", role: "admin", banned: false };
    await prisma.user.create({ data: { ...data, email: `${id}@example.com` } });
    try {
      expect(await buscarUsuario(id)).toEqual(data);
      await prisma.user.update({ where: { id }, data: { role: "user" } });
      expect((await buscarUsuario(id))?.role).toBe("user");
    } finally {
      await prisma.user.delete({ where: { id } });
    }
    expect(await buscarUsuario(id)).toBeNull();
  },
);
