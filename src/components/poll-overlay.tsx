"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { PollStatusResponse } from "@/lib/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

export default function PollOverlay() {
  const [poll, setPoll] = useState<PollStatusResponse["poll"]>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const response = await fetch("/api/poll/status", { cache: "no-store" });
      if (!response.ok) return;
      const result = await response.json() as PollStatusResponse;
      if (mounted) setPoll(result.poll);
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 5000);
    const supabase = getSupabaseBrowserClient();
    const channel = supabase?.channel("overlay-poll-updates")
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, () => { void load(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "votes" }, () => { void load(); })
      .subscribe();
    return () => {
      mounted = false;
      window.clearInterval(timer);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  if (!poll || poll.status !== "active") return <main className="min-h-screen bg-transparent" />;
  const seconds = now ? Math.max(0, Math.ceil((new Date(poll.ends_at).getTime() - now) / 1000)) : 0;
  const total = poll.votes_a + poll.votes_b;
  const a = total ? Math.round((poll.votes_a / total) * 100) : 50;
  const b = 100 - a;

  return (
    <main className="flex min-h-screen items-end justify-center bg-transparent p-4 sm:items-center">
      <section className="w-full max-w-[680px] rounded-2xl border border-violet-300/30 bg-[#09090b]/90 p-4 text-white shadow-[0_12px_60px_rgba(0,0,0,.5)] backdrop-blur-xl sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[9px] font-bold tracking-[.2em] text-violet-300">¿QUÉ PREFIERES?</p>
            <h1 className="mt-1 truncate text-sm font-bold sm:text-base">{poll.target_player ? `Destino de ${poll.target_player}` : "El servidor decide"}</h1>
          </div>
          <span className="shrink-0 rounded-lg border border-violet-300/20 bg-violet-500/10 px-3 py-1.5 font-mono text-sm font-bold tabular-nums">{Math.floor(seconds / 60).toString().padStart(2, "0")}:{(seconds % 60).toString().padStart(2, "0")}</span>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-3 text-xs font-semibold">
          <span className="truncate text-zinc-200">{poll.option_a.title}<span className="ml-2 text-violet-300">{a}%</span></span>
          <span className="truncate text-right text-zinc-200">{poll.option_b.title}<span className="ml-2 text-fuchsia-300">{b}%</span></span>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-white/10">
          <motion.div className="h-full bg-gradient-to-r from-violet-700 to-violet-400" animate={{ width: `${a}%` }} transition={{ duration: .65 }} />
          <motion.div className="h-full bg-gradient-to-r from-fuchsia-400 to-fuchsia-600" animate={{ width: `${b}%` }} transition={{ duration: .65 }} />
        </div>
        <div className="mt-2 flex justify-between text-[9px] font-medium text-zinc-500"><span>{poll.votes_a} votos</span><span>{poll.votes_b} votos</span></div>
        {poll.double_event && <p className="mt-3 text-center text-[9px] font-black tracking-[.2em] text-fuchsia-300">EVENTO DOBLE</p>}
      </section>
    </main>
  );
}
