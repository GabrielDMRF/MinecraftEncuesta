import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import type { PollOption } from "@/lib/types";

export const runtime = "nodejs";

type StartBody = {
  optionA?: PollOption;
  optionB?: PollOption;
  durationSeconds?: number;
  targetPlayer?: string | null;
};

function validOption(option: unknown): option is PollOption {
  if (!option || typeof option !== "object") return false;
  const value = option as Record<string, unknown>;
  return ["title", "description", "difficulty"].every((key) => typeof value[key] === "string" && value[key].trim().length > 0 && value[key].length <= 240);
}

export async function POST(request: Request) {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) return NextResponse.json({ error: "Supabase no está configurado" }, { status: 500 });
  const expected = process.env.API_SECRET_KEY;
  if (!expected) return NextResponse.json({ error: "API_SECRET_KEY no está configurada" }, { status: 500 });
  if (request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let body: StartBody;
  try { body = await request.json() as StartBody; }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const duration = body.durationSeconds;
  if (!validOption(body.optionA) || !validOption(body.optionB) || typeof duration !== "number" || !Number.isInteger(duration) || duration < 5 || duration > 3600) {
    return NextResponse.json({ error: "Se requieren optionA, optionB válidas y durationSeconds entre 5 y 3600" }, { status: 400 });
  }
  if (body.targetPlayer !== undefined && body.targetPlayer !== null && (typeof body.targetPlayer !== "string" || body.targetPlayer.trim().length > 64)) {
    return NextResponse.json({ error: "targetPlayer debe ser texto de hasta 64 caracteres" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin.rpc("start_poll", {
    p_option_a: body.optionA,
    p_option_b: body.optionB,
    p_duration_seconds: duration,
    p_target_player: body.targetPlayer?.trim() || null
  });
  if (error) {
    console.error("start_poll failed", error.message);
    return NextResponse.json({ error: "No se pudo iniciar la encuesta" }, { status: 500 });
  }
  return NextResponse.json({ poll: data }, { status: 201 });
}
