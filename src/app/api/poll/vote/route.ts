import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type VoteBody = { pollId?: string; option?: "A" | "B"; voterId?: string };

export async function POST(request: Request) {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) return NextResponse.json({ error: "Supabase no está configurado" }, { status: 500 });
  let body: VoteBody;
  try { body = await request.json() as VoteBody; }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (typeof body.pollId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.pollId)
    || (body.option !== "A" && body.option !== "B")
    || typeof body.voterId !== "string" || body.voterId.length < 8 || body.voterId.length > 128) {
    return NextResponse.json({ error: "pollId, option (A/B) y voterId válidos son obligatorios" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin.rpc("cast_poll_vote", {
    p_poll_id: body.pollId,
    p_voter_id: body.voterId,
    p_option: body.option
  });
  if (error) {
    if (error.message.includes("already_voted")) return NextResponse.json({ error: "Ya votaste en esta encuesta" }, { status: 409 });
    if (error.message.includes("poll_not_active")) return NextResponse.json({ error: "La encuesta no está activa" }, { status: 409 });
    if (error.message.includes("invalid_option")) return NextResponse.json({ error: "Opción inválida" }, { status: 400 });
    console.error("cast_poll_vote failed", error.message);
    return NextResponse.json({ error: "No se pudo registrar el voto" }, { status: 500 });
  }
  return NextResponse.json({ vote: data }, { status: 201 });
}
