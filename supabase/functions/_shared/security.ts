import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

declare const Deno: any;

const defaultAllowedOrigins = [
  "https://localhost",
  "http://localhost:3000",
  "http://localhost:5173",
];

function configuredOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGINS") || Deno.env.get("APP_ORIGIN") || "";
  return raw
    .split(",")
    .map((origin: string) => origin.trim())
    .filter(Boolean);
}

function isAllowedPreviewOrigin(origin: string): boolean {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === "https:" && hostname.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

export function buildCorsHeaders(req: Request, extraHeaders = "authorization, x-client-info, apikey, content-type, x-cron-secret") {
  const origin = req.headers.get("origin") || "";
  const allowedOrigins = [...configuredOrigins(), ...defaultAllowedOrigins];
  const allowOrigin = allowedOrigins.includes(origin) || isAllowedPreviewOrigin(origin)
    ? origin
    : allowedOrigins[0];

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": extraHeaders,
    "Vary": "Origin",
  };
}

export function jsonResponse(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...buildCorsHeaders(req), "Content-Type": "application/json" },
  });
}

export function methodNotAllowed(req: Request): Response {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: buildCorsHeaders(req),
  });
}

function hasValidCronSecret(req: Request): boolean {
  const configuredSecret = Deno.env.get("CRON_SECRET")?.trim();
  const providedSecret = req.headers.get("x-cron-secret")?.trim();
  return Boolean(configuredSecret && providedSecret && configuredSecret === providedSecret);
}

export async function requirePrivilegedAccess(
  req: Request,
  options: { roles?: string[]; allowCron?: boolean } = {},
): Promise<{ ok: true; userId?: string; role?: string; via: "user" | "cron" } | { ok: false; response: Response }> {
  const roles = options.roles || ["admin", "manager"];

  if (options.allowCron && hasValidCronSecret(req)) {
    return { ok: true, via: "cron" };
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, response: jsonResponse(req, { error: "Unauthorized" }, 401) };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return { ok: false, response: jsonResponse(req, { error: "Security configuration is incomplete" }, 500) };
  }

  const token = authHeader.slice("Bearer ".length);
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await userClient.auth.getUser(token);

  if (userError || !user) {
    return { ok: false, response: jsonResponse(req, { error: "Invalid or expired token" }, 401) };
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  const { data: profile, error: profileError } = await adminClient
    .from("user_profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profileError || !profile?.role || !roles.includes(profile.role)) {
    return { ok: false, response: jsonResponse(req, { error: "Forbidden" }, 403) };
  }

  return { ok: true, userId: user.id, role: profile.role, via: "user" };
}
