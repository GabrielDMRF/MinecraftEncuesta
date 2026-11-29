import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import type { PollRow } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) return NextResponse.json({ error: "Supabase no está configurado" }, { status: 500 });
  const requestedPollId = new URL(request.url).searchParams.get("pollId");
  if (requestedPollId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedPollId)) {
    return NextResponse.json({ error: "pollId inválido" }, { status: 400 });
  }
  const { data: active, error: activeError } = requestedPollId
    ? await supabaseAdmin.from("polls").select("*").eq("id", requestedPollId).maybeSingle()
    : await supabaseAdmin.from("polls").select("*").eq("status", "active").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (activeError) {
    console.error("Could not load active poll", activeError.message);
    return NextResponse.json({ error: "No se pudo cargar el estado" }, { status: 500 });
  }

  let poll: (PollRow & { votes_a?: number; votes_b?: number }) | null = active;
  if (active && new Date(active.ends_at).getTime() <= Date.now()) {
    const { data, error } = await supabaseAdmin.rpc("resolve_poll", { p_poll_id: active.id });
    if (error) {
      console.error("resolve_poll failed", error.message);
      return NextResponse.json({ error: "No se pudo resolver la encuesta" }, { status: 500 });
    }
    poll = data;
  } else if (!active && !requestedPollId) {
    const recentCutoff = new Date(Date.now() - 8000).toISOString();
    const { data: recent, error: recentError } = await supabaseAdmin
      .from("polls").select("*").eq("status", "completed").gt("completed_at", recentCutoff)
      .order("completed_at", { ascending: false }).limit(1).maybeSingle();
    if (recentError) {
      console.error("Could not load recently completed poll", recentError.message);
      return NextResponse.json({ error: "No se pudo cargar el último resultado" }, { status: 500 });
    }
    poll = recent;
  }

  if (poll) {
    const { data: counts, error: countError } = await supabaseAdmin
      .from("votes").select("option").eq("poll_id", poll.id);
    if (countError) {
      console.error("Could not load vote counts", countError.message);
      return NextResponse.json({ error: "No se pudieron cargar los votos" }, { status: 500 });
    }
    poll = {
      ...poll,
      votes_a: counts.filter((vote) => vote.option === "A").length,
      votes_b: counts.filter((vote) => vote.option === "B").length
    };
  }

  const [{ data: chaos, error: chaosError }, { data: history, error: historyError }] = await Promise.all([
    supabaseAdmin.from("chaos_meter").select("value").eq("id", 1).single(),
    supabaseAdmin.from("polls").select("id, option_a, option_b, winner, target_player, completed_at, double_event, tie_break")
      .eq("status", "completed").order("completed_at", { ascending: false }).limit(5)
  ]);
  if (chaosError || historyError) {
    console.error("Could not load poll metadata", chaosError?.message ?? historyError?.message);
    return NextResponse.json({ error: "No se pudo cargar el historial" }, { status: 500 });
  }
  return NextResponse.json({ poll, chaos: chaos.value, history: history ?? [] }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
