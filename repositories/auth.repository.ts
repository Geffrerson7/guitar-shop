import "server-only";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

export const adaptadorAuth = prismaAdapter(prisma, { provider: "postgresql" });

export function buscarUsuario(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, banned: true },
  });
}
