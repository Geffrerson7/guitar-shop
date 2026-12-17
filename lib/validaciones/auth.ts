import { z } from "zod";

export const acceso = z.object({
  email: z
    .string({ error: "Introduce un correo válido." })
    .trim()
    .toLowerCase()
    .max(254, "Correo demasiado largo.")
    .pipe(z.email("Introduce un correo válido.")),
  password: z
    .string({ error: "Introduce la contraseña." })
    .min(1, "Introduce la contraseña.")
    .max(128, "Contraseña demasiado larga."),
});

export const altaAdmin = acceso.extend({
  name: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(128),
});

export type Credenciales = z.infer<typeof acceso>;
