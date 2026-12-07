// Digistore24 IPN: creates/invites an account on payment, blocks it on refund/chargeback.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PASSPHRASE = Deno.env.get("DIGISTORE_IPN_PASSPHRASE") ?? "";
const SITE_URL = "https://archangelkey.site/";

async function sha512Upper(s: string) {
  const buf = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

// Digistore24 signature: keys sorted, skip empty values and sha_sign, "key=value"+passphrase each.
async function validSignature(params: Record<string, string>) {
  const received = params["sha_sign"];
  if (!received || !PASSPHRASE) return false;
  const keys = Object.keys(params).filter((k) => k !== "sha_sign" && k !== "SHA_SIGN").sort((a, b) =>
    a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0
  );
  let str = "";
  for (const k of keys) {
    const v = params[k];
    if (v === "" || v === undefined) continue;
    str += `${k}=${v}${PASSPHRASE}`;
  }
  return (await sha512Upper(str)) === received.toUpperCase();
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const form = await req.formData();
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) params[k] = String(v);

  if (!(await validSignature(params))) return new Response("ERROR: invalid sha_sign", { status: 403 });

  const event = params["event"] ?? "";
  if (event === "connection_test") return new Response("OK");

  const email = (params["email"] ?? params["address_email"] ?? "").trim().toLowerCase();
  const orderId = params["order_id"] ?? "";
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    if (event === "on_payment") {
      if (!email) return new Response("ERROR: missing email", { status: 400 });
      let userId: string | null = null;
      const { data: prev } = await admin.from("digistore_orders").select("user_id").eq("email", email)
        .not("user_id", "is", null).limit(1).maybeSingle();
      if (prev?.user_id) {
        userId = prev.user_id;
        await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
        await admin.auth.signInWithOtp({ email, options: { emailRedirectTo: SITE_URL, shouldCreateUser: false } });
      } else {
        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: SITE_URL });
        if (data?.user) userId = data.user.id;
        else if (error) {
          // Already has an account (signed up manually): send a sign-in link instead.
          await admin.auth.signInWithOtp({ email, options: { emailRedirectTo: SITE_URL, shouldCreateUser: false } });
        }
      }
      await admin.from("digistore_orders").upsert(
        { order_id: orderId || crypto.randomUUID(), email, user_id: userId, event, status: "paid", updated_at: new Date().toISOString() },
        { onConflict: "order_id" },
      );
    } else if (["on_refund", "on_chargeback", "on_payment_missed"].includes(event)) {
      const { data: order } = await admin.from("digistore_orders").select("user_id").eq("order_id", orderId).maybeSingle();
      if (order?.user_id) await admin.auth.admin.updateUserById(order.user_id, { ban_duration: "876000h" });
      await admin.from("digistore_orders").update({ status: "revoked", event, updated_at: new Date().toISOString() }).eq("order_id", orderId);
    }
  } catch (e) {
    console.error("digistore-ipn error", e);
    return new Response("ERROR", { status: 500 });
  }
  return new Response("OK");
});
