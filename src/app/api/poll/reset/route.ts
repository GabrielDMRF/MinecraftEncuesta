import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) return NextResponse.json({ error: "Supabase no está configurado" }, { status: 500 });
  const expected = process.env.API_SECRET_KEY;
  if (!expected) return NextResponse.json({ error: "API_SECRET_KEY no está configurada" }, { status: 500 });
  if (request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin.rpc("reset_poll_dashboard");
  if (error) {
    console.error("reset_poll_dashboard failed", error.message);
    const migrationMissing = error.code === "PGRST202" || error.code === "42883";
    return NextResponse.json({
      error: migrationMissing
        ? "Ejecuta supabase/reset-poll-dashboard.sql en Supabase antes de limpiar el panel."
        : "No se pudo limpiar el panel"
    }, { status: 500 });
  }
  if (data !== true) {
    console.error("reset_poll_dashboard returned false");
    return NextResponse.json({ error: "No se pudo limpiar el panel" }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
