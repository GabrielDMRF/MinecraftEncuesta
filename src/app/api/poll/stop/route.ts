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

  let body: { pollId?: string };
  try { body = await request.json() as { pollId?: string }; }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }
  if (typeof body.pollId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.pollId)) {
    return NextResponse.json({ error: "pollId UUID válido es obligatorio" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin.from("polls").update({ status: "closed" })
    .eq("id", body.pollId).eq("status", "active").select("id, status").maybeSingle();
  if (error) {
    console.error("Could not stop poll", error.message);
    return NextResponse.json({ error: "No se pudo detener la encuesta" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "La encuesta no está activa" }, { status: 409 });
  return NextResponse.json({ poll: data });
}
