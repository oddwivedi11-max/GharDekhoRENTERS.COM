import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://ghardekhorenters.com",
  "https://www.ghardekhorenters.com",
  "https://ghardekhorenters-com.od-dwivedi11.workers.dev",
]);

function responseHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : "https://ghardekhorenters.com";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: responseHeaders(origin),
  });
}

function canonicalIndianPhone(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  let digits = raw.replace(/\D/g, "");

  if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits) || /^([0-9])\1{9}$/.test(digits)) {
    return null;
  }
  return "+91" + digits;
}

async function constantAuthFailure(authClient: ReturnType<typeof createClient>, password: string) {
  // Make unknown and ambiguous phone numbers follow the same generic failure
  // path as an incorrect password. The .invalid domain cannot be registered.
  await authClient.auth.signInWithPassword({
    email: "phone-login-unavailable@ghardekho.invalid",
    password,
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) {
      return new Response("Forbidden", { status: 403, headers: responseHeaders(null) });
    }
    return new Response(null, { status: 204, headers: responseHeaders(origin) });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." }, origin);
  }

  if (origin && !allowedOrigins.has(origin)) {
    return jsonResponse(403, { error: "This origin is not allowed." }, null);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(400, { error: "Enter your registered phone number and password." }, origin);
  }

  const phone = canonicalIndianPhone(payload.phone);
  const selectedRole = payload.role === "owner"
    ? "owner"
    : (payload.role === "renter" || payload.role === "tenant" ? "tenant" : null);
  const password = typeof payload.password === "string" ? payload.password : "";

  if (!phone || !selectedRole || password.length < 8 || password.length > 128) {
    return jsonResponse(401, { error: "Incorrect phone number or password." }, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Phone login is missing a required server environment variable.");
    return jsonResponse(503, { error: "Phone login is temporarily unavailable. Use your registered email or try again later." }, origin);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    // A phone may identify one primary Renter profile and one primary Owner
    // profile. Resolve against the role explicitly selected on the login form.
    // Prefer the exact primary role; use a secondary roles[] membership only
    // when no exact primary-role profile exists (legacy dual-role accounts).
    const { data: primaryMatches, error: lookupError } = await adminClient
      .from("users")
      .select("email")
      .eq("phone", phone)
      .eq("role", selectedRole)
      .limit(2);

    if (lookupError) {
      console.error("Phone login account lookup failed.");
      return jsonResponse(503, { error: "Phone login is temporarily unavailable. Use your registered email or try again later." }, origin);
    }

    let match = Array.isArray(primaryMatches) && primaryMatches.length === 1
      ? primaryMatches[0]
      : null;
    const ambiguousPrimaryMatch = Array.isArray(primaryMatches) && primaryMatches.length > 1;

    if (!match && !ambiguousPrimaryMatch && Array.isArray(primaryMatches) && primaryMatches.length === 0) {
      const { data: roleMatches, error: roleLookupError } = await adminClient
        .from("users")
        .select("email")
        .eq("phone", phone)
        .contains("roles", [selectedRole])
        .limit(2);

      if (roleLookupError) {
        console.error("Phone login role lookup failed.");
        return jsonResponse(503, { error: "Phone login is temporarily unavailable. Use your registered email or try again later." }, origin);
      }
      match = Array.isArray(roleMatches) && roleMatches.length === 1
        ? roleMatches[0]
        : null;
    }

    const email = typeof match?.email === "string" ? match.email.trim().toLowerCase() : "";

    if (!email) {
      await constantAuthFailure(authClient, password);
      return jsonResponse(401, { error: "Incorrect phone number or password." }, origin);
    }

    const { data, error } = await authClient.auth.signInWithPassword({ email, password });

    if (error || !data.session?.access_token || !data.session?.refresh_token) {
      return jsonResponse(401, { error: "Incorrect phone number or password." }, origin);
    }

    // Do not return the matched email or user phone. The client exchanges this
    // short response for the normal Supabase session via auth.setSession().
    return jsonResponse(200, {
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
    }, origin);
  } catch {
    console.error("Phone login failed unexpectedly.");
    return jsonResponse(503, { error: "Phone login is temporarily unavailable. Use your registered email or try again later." }, origin);
  }
});
