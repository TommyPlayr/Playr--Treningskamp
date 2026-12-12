import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const headers = { "Access-Control-Allow-Origin": "https://playrmatch.com", "Cache-Control": "no-store" };
Deno.serve(async (request) => {
  if (request.method !== "GET") return Response.json({}, { status: 405, headers });
  const token = new URL(request.url).searchParams.get("lag") ?? "";
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(token)) {
    return Response.json({}, { status: 404, headers });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await db.rpc("cup_shared_day", { link_token: token });
  return Response.json(data ?? {}, { status: error ? 503 : data ? 200 : 404, headers });
});
