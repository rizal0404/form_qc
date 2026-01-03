
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function isHex(s: string) {
    return /^[0-9a-fA-F]+$/.test(s) && s.length % 2 === 0;
}

function hexToBytes(hex: string) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
    }
    return bytes;
}

function base64ToBytes(b64: string) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

async function hmacSha256(keyStr: string, dataStr: string) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
        "raw",
        enc.encode(keyStr),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, enc.encode(dataStr));
    return new Uint8Array(sig);
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}

Deno.serve(async (req) => {
    if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

    const hmacKey = Deno.env.get("WUZAPI_WEBHOOK_HMAC_KEY");
    const sigHeader = req.headers.get("x-hmac-signature") ?? "";

    const rawBody = await req.text();

    if (!hmacKey) {
        console.error("Missing WUZAPI_WEBHOOK_HMAC_KEY");
        return new Response("Server not configured", { status: 500 });
    }
    if (!sigHeader) return new Response("Missing signature", { status: 401 });

    const expected = await hmacSha256(hmacKey, rawBody);

    // Decode signature header (hex or base64)
    let provided: Uint8Array;
    try {
        provided = isHex(sigHeader) ? hexToBytes(sigHeader) : base64ToBytes(sigHeader);
    } catch {
        return new Response("Bad signature encoding", { status: 400 });
    }

    if (!timingSafeEqual(expected, provided)) {
        return new Response("Invalid signature", { status: 401 });
    }

    // Parse JSON
    let bodyJson: unknown = null;
    try {
        bodyJson = rawBody ? JSON.parse(rawBody) : null;
    } catch {
        // ignore
    }

    // Log to DB
    const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    await supabase.from("wuzapi_webhook_logs").insert({
        headers: Object.fromEntries(req.headers.entries()),
        body: bodyJson,
        raw_body: rawBody,
    });

    return new Response("ok", { status: 200 });
});
