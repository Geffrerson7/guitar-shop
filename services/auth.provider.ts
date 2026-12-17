import "server-only";
import { configurarAuth } from "@/lib/auth";
import { adaptadorAuth } from "@/repositories/auth.repository";

export const auth = configurarAuth(adaptadorAuth);
