import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/services/auth.provider";

const handlers = toNextJsHandler(auth);

// El acceso pasa por la acción limitada. El plugin admin solo se usa en servidor.
export function GET(request: Request) {
  if (new URL(request.url).pathname !== "/api/auth/get-session") {
    return new Response(null, { status: 404 });
  }
  return handlers.GET(request);
}

export function POST(request: Request) {
  if (new URL(request.url).pathname !== "/api/auth/sign-out") {
    return new Response(null, { status: 404 });
  }
  return handlers.POST(request);
}
