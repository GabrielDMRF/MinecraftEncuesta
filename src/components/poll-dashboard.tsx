"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Activity, ArrowUpRight, Check, Clock3, Crown, Flame, Radio, Sparkles, Swords, Users, Vote, Wifi, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { EventRecord, PollStatusResponse } from "@/lib/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

function formatTime(seconds: number) {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60).toString().padStart(2, "0")}:${(safe % 60).toString().padStart(2, "0")}`;
}

function getVoterId() {
  let id = localStorage.getItem("mc-voter-id");
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem("mc-voter-id", id);
  }
  return id;
}

function useSavedVote(pollId: string | null) {
  const subscribe = useCallback((notify: () => void) => {
    if (!pollId) return () => {};
    window.addEventListener("storage", notify);
    window.addEventListener("mc-vote-updated", notify);
    return () => {
      window.removeEventListener("storage", notify);
      window.removeEventListener("mc-vote-updated", notify);
    };
  }, [pollId]);
  const getSnapshot = useCallback(() => pollId ? localStorage.getItem(`mc-vote-${pollId}`) : null, [pollId]);
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

function usePollStatus() {
  const [data, setData] = useState<PollStatusResponse>({ poll: null, chaos: 0, history: [] });
  const [connected, setConnected] = useState(false);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/poll/status", { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo cargar el estado de la encuesta");
    setData(await response.json() as PollStatusResponse);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try { await refresh(); } catch { if (active) setConnected(false); }
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 5000);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return () => { active = false; window.clearInterval(timer); };
    const channel = supabase.channel("live-poll-updates")
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, () => { void load(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "votes" }, () => { void load(); })
      .subscribe((status) => setConnected(status === "SUBSCRIBED"));
    return () => {
      active = false;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [refresh]);
  return { ...data, connected, refresh };
}

function EventHistory({ events }: { events: EventRecord[] }) {
  if (!events.length) {
    return <p className="py-7 text-center text-sm text-zinc-500">Aún no hay eventos. El servidor está tomando aire.</p>;
  }
  return (
    <div className="divide-y divide-white/[.06]">
      {events.slice(0, 5).map((event) => {
        const winner = event.winner === "A" ? event.option_a : event.option_b;
        return (
          <div className="flex items-center gap-3 py-3.5 first:pt-1 last:pb-1" key={event.id}>
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-violet-400/15 bg-violet-500/10 text-violet-300">
              <Crown size={15} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium text-zinc-200">{winner.title}</p>
                {event.double_event && <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-fuchsia-300">DOBLE</span>}
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {event.target_player ? `Objetivo: ${event.target_player}` : "Evento ejecutado"}
                {event.tie_break ? " · Resuelto al azar" : ""}
              </p>
            </div>
            <span className="whitespace-nowrap text-[10px] text-zinc-600">
              {new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" }).format(new Date(event.completed_at))}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function PollDashboard() {
  const { poll, chaos, history, connected, refresh } = usePollStatus();
  const [now, setNow] = useState(0);
  const [voted, setVoted] = useState<string | null>(null);
  const [pendingVote, setPendingVote] = useState<{ pollId: string; option: "A" | "B" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const savedVote = useSavedVote(poll?.id ?? null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = poll && now ? Math.ceil((new Date(poll.ends_at).getTime() - now) / 1000) : 0;
  const active = poll?.status === "active" && remaining > 0;
  const winnerPulse = poll?.status === "completed" && poll.tie_break;
  const hasVoted = Boolean(savedVote || voted);
  const pendingChoice = pendingVote && poll && pendingVote.pollId === poll.id
    ? pendingVote.option === "A" ? poll.option_a : poll.option_b
    : null;

  const totalVotes = (poll?.votes_a ?? 0) + (poll?.votes_b ?? 0);
  const percentages = useMemo(() => {
    if (!totalVotes) return { a: 50, b: 50 };
    return { a: Math.round(((poll?.votes_a ?? 0) / totalVotes) * 100), b: 100 - Math.round(((poll?.votes_a ?? 0) / totalVotes) * 100) };
  }, [poll?.votes_a, totalVotes]);

  async function castVote(option: "A" | "B") {
    if (!poll || busy || hasVoted) return;
    setBusy(true);
    setError("");
    try {
      const voterId = getVoterId();
      const response = await fetch("/api/poll/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId: poll.id, option, voterId })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo registrar el voto");
      localStorage.setItem(`mc-vote-${poll.id}`, option);
      window.dispatchEvent(new Event("mc-vote-updated"));
      setVoted(option);
      setPendingVote(null);
      await refresh();
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : "Error al votar");
    } finally { setBusy(false); }
  }

  const winners = poll?.winner ? [poll.winner] : [];

  return (
    <main className="relative min-h-screen overflow-hidden px-4 pb-14 pt-6 sm:px-7 sm:pt-8">
      <div className="pixel-grid pointer-events-none absolute inset-x-0 top-0 h-[540px] opacity-50" />
      <div className="noise pointer-events-none absolute inset-0 opacity-[.025]" />
      <div className="relative mx-auto max-w-6xl">
        <header className="flex items-center justify-between border-b border-white/[.07] pb-5">
          <Link href="/" className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-violet-400/25 bg-violet-500/10 text-violet-300 shadow-glow">
              <Swords size={19} />
            </div>
            <div>
              <p className="text-sm font-black tracking-[.19em] text-white">BLOCK <span className="text-violet-400">OR</span> CHAOS</p>
              <p className="mt-0.5 text-[9px] font-semibold tracking-[.22em] text-zinc-500">MINECRAFT LIVE EVENTS</p>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <a href="/overlay" target="_blank" rel="noreferrer" className="hidden items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[11px] font-medium text-zinc-400 transition hover:border-violet-400/40 hover:text-white sm:flex">
              OBS OVERLAY <ArrowUpRight size={13} />
            </a>
            <div className="flex items-center gap-2 rounded-full border border-white/[.08] bg-white/[.025] px-3 py-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${connected ? "animate-pulse bg-emerald-400" : "bg-zinc-600"}`} />
              <span className="text-[10px] font-semibold tracking-widest text-zinc-400">{connected ? "EN VIVO" : "CONECTANDO"}</span>
            </div>
          </div>
        </header>

        <section className="grid gap-8 pb-12 pt-9 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10 lg:pt-12">
          <div>
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-[10px] font-bold tracking-[.23em] text-violet-300">
                <span className="h-px w-5 bg-violet-400/70" /> DECISIONES DEL SERVIDOR
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                <Radio size={12} className={active ? "text-emerald-400" : "text-zinc-600"} />
                {active ? "VOTACIÓN ABIERTA" : "SISTEMA EN ESPERA"}
              </div>
            </div>

            <AnimatePresence mode="wait">
              {poll ? (
                <motion.div key={poll.id} initial={{ opacity: 0, y: 18, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .45, ease: [.22, 1, .36, 1] }}>
                  <div className="glass mb-5 rounded-2xl p-4 sm:px-6 sm:py-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold tracking-[.17em] text-zinc-500">EL SERVIDOR PREGUNTA</p>
                        <h1 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">¿Qué prefieres?</h1>
                        {poll.target_player && <p className="mt-1 text-xs text-zinc-500">Evento dirigido a <span className="text-violet-300">{poll.target_player}</span></p>}
                      </div>
                      <div className={`min-w-[91px] rounded-xl border px-3 py-2 text-center ${remaining <= 10 && active ? "border-red-400/30 bg-red-500/10" : "border-white/[.08] bg-black/20"}`}>
                        <div className="mb-0.5 flex items-center justify-center gap-1 text-[9px] font-bold tracking-widest text-zinc-500"><Clock3 size={10} /> TIEMPO</div>
                        <span className={`font-mono text-lg font-bold tabular-nums ${remaining <= 10 && active ? "text-red-300" : "text-white"}`}>{active ? formatTime(remaining) : poll.status === "completed" ? "FINAL" : "CERRADA"}</span>
                      </div>
                    </div>
                    {poll.status === "active" && (
                      <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[.07]">
                        <motion.div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-400" animate={{ width: `${Math.min(100, Math.max(0, (remaining / Math.max(1, (new Date(poll.ends_at).getTime() - new Date(poll.started_at).getTime()) / 1000)) * 100))}%` }} transition={{ duration: .25 }} />
                      </div>
                    )}
                  </div>

                  {poll.double_event && <motion.div initial={{ opacity: 0, scale: .95 }} animate={{ opacity: 1, scale: 1 }} className="mb-4 flex items-center justify-center gap-2 rounded-xl border border-fuchsia-400/25 bg-fuchsia-500/[.08] py-2.5 text-[11px] font-black tracking-[.2em] text-fuchsia-200"><Sparkles size={14} /> EVENTO DOBLE ACTIVADO <Sparkles size={14} /></motion.div>}

                  <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch sm:gap-3">
                    {(["A", "B"] as const).map((option, index) => {
                      const choice = option === "A" ? poll.option_a : poll.option_b;
                      const count = option === "A" ? poll.votes_a : poll.votes_b;
                      const percentage = option === "A" ? percentages.a : percentages.b;
                      const isWinner = winners.includes(option);
                      return (
                        <motion.div
                          key={option}
                          initial={{ opacity: 0, x: index === 0 ? -24 : 24, y: 8 }}
                          animate={{ opacity: 1, x: 0, y: 0, scale: winnerPulse && isWinner ? [1, 1.025, 1] : 1 }}
                          transition={{ delay: .12 + index * .12, duration: winnerPulse && isWinner ? .8 : .55, repeat: winnerPulse && isWinner ? 2 : 0 }}
                          className={`option-card relative flex min-h-[290px] flex-col overflow-hidden rounded-2xl border p-5 text-left sm:min-h-[330px] sm:p-6 ${isWinner ? "border-emerald-400/60 shadow-[0_0_38px_rgba(52,211,153,.16)]" : "border-white/[.1]"}`}
                        >
                          <div className="absolute right-4 top-4 text-[10px] font-bold tracking-[.2em] text-zinc-600">0{index + 1}</div>
                          {isWinner && <span className="absolute right-4 top-10 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-2 py-1 text-[9px] font-black tracking-widest text-emerald-300">GANADORA</span>}
                          <div className="mb-5 flex items-center gap-2">
                            <span className="rounded-md border border-violet-400/20 bg-violet-400/[.08] px-2 py-1 text-[9px] font-black tracking-[.18em] text-violet-300">OPCIÓN {option}</span>
                            <span className="rounded-md border border-white/[.08] bg-white/[.035] px-2 py-1 text-[9px] font-semibold text-zinc-400">{choice.difficulty}</span>
                          </div>
                          <h2 className="max-w-[16rem] text-[22px] font-bold leading-tight tracking-tight text-white sm:text-[26px]">{choice.title}</h2>
                          <p className="mt-3 max-w-[19rem] text-sm leading-relaxed text-zinc-400">{choice.description}</p>
                          <div className="mt-auto pt-6">
                            <div className="mb-2 flex items-center justify-between text-[11px]">
                              <span className="flex items-center gap-1.5 text-zinc-400"><Users size={12} /> {count} {count === 1 ? "voto" : "votos"}</span>
                              <span className="font-mono font-bold text-white">{active || totalVotes > 0 ? `${percentage}%` : "—"}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-white/[.07]">
                              <motion.div className={`h-full rounded-full ${isWinner ? "bg-emerald-400" : option === "A" ? "bg-violet-500" : "bg-fuchsia-400"}`} initial={{ width: 0 }} animate={{ width: `${active || totalVotes > 0 ? percentage : 0}%` }} transition={{ duration: .7, ease: "easeOut" }} />
                            </div>
                            <button
                              type="button"
                              disabled={!active || hasVoted || busy}
                              onClick={() => {
                                if (active && !hasVoted && !busy) setPendingVote({ pollId: poll.id, option });
                              }}
                              aria-label={`Votar por opción ${option}: ${choice.title}`}
                              className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-violet-300/40 bg-violet-500 px-4 py-3 text-sm font-black tracking-wide text-white shadow-[0_0_24px_rgba(139,92,246,.2)] transition hover:border-violet-200 hover:bg-violet-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b] disabled:cursor-not-allowed disabled:border-white/[.08] disabled:bg-white/[.06] disabled:text-zinc-500 disabled:shadow-none"
                            >
                              {hasVoted ? <><Check size={16} /> VOTO REGISTRADO</> : active ? <><Vote size={16} /> ¡VOTAR POR OPCIÓN {option}!</> : "VOTACIÓN CERRADA"}
                            </button>
                          </div>
                        </motion.div>
                      );
                    }).flatMap((card, index) => index === 0 ? [card, <div key="versus" className="flex items-center justify-center sm:px-0"><span className="grid h-9 w-9 place-items-center rounded-full border border-white/[.09] bg-[#101014] text-[10px] font-black tracking-wider text-zinc-500">VS</span></div>] : [card])}
                  </div>

                  <div className="mt-4 flex min-h-8 flex-wrap items-center justify-between gap-2 px-1 text-xs">
                    <span className="text-zinc-400">{(savedVote || voted) ? `Tu voto por la opción ${savedVote || voted} está contado.` : active ? "Pulsa el botón de tu opción y confirma tu voto." : poll.tie_break ? "Empate: el destino se decidió al azar." : poll.winner ? `La opción ${poll.winner} ganó la votación.` : "La votación ha terminado."}</span>
                    <span className="flex items-center gap-1.5 text-zinc-500"><Users size={12} /> {totalVotes} votos</span>
                  </div>
                  {error && <p role="alert" className="mt-2 text-center text-xs text-red-300">{error}</p>}
                  {!active && poll.tie_break && <motion.div initial={{ scale: .7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={`coin-flip mx-auto mt-2 grid h-12 w-12 place-items-center rounded-full border border-amber-300/40 bg-gradient-to-br from-amber-300/20 to-violet-500/20 text-xs font-black text-amber-100 ${winnerPulse ? "shadow-[0_0_32px_rgba(251,191,36,.4)]" : ""}`}>?</motion.div>}
                </motion.div>
              ) : (
                <motion.div key="idle" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .35 }}>
                  <div className="glass relative overflow-hidden rounded-2xl px-6 py-10 text-center sm:px-12 sm:py-14">
                    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,92,246,.09),transparent_60%)]" />
                    <motion.div animate={{ boxShadow: ["0 0 0 0 rgba(139,92,246,0)", "0 0 0 12px rgba(139,92,246,.04)", "0 0 0 0 rgba(139,92,246,0)"] }} transition={{ duration: 2.4, repeat: Infinity }} className="relative mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl border border-violet-400/20 bg-violet-500/[.08] text-violet-300">
                      <Swords size={28} />
                    </motion.div>
                    <p className="relative text-[10px] font-bold tracking-[.25em] text-violet-300">TODO PUEDE PASAR</p>
                    <h1 className="relative mx-auto mt-3 max-w-md text-2xl font-bold tracking-tight text-white sm:text-3xl">Esperando el siguiente evento en el servidor...</h1>
                    <p className="relative mx-auto mt-3 max-w-sm text-sm leading-relaxed text-zinc-500">El destino del mundo está en tus manos. La próxima decisión aparecerá aquí en tiempo real.</p>
                    <div className="relative mx-auto mt-7 flex w-fit items-center gap-2 rounded-full border border-white/[.07] bg-black/20 px-3 py-2 text-[10px] font-medium text-zinc-500"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-400" /> CONECTADO AL MUNDO</div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="glass mt-5 rounded-2xl p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="grid h-8 w-8 place-items-center rounded-lg border border-orange-400/15 bg-orange-400/[.07] text-orange-300"><Flame size={15} /></div>
                  <div><h2 className="text-xs font-bold text-zinc-200">MEDIDOR DE CAOS</h2><p className="mt-0.5 text-[10px] text-zinc-500">Al 100%, el siguiente evento será doble</p></div>
                </div>
                <span className="font-mono text-sm font-bold text-orange-200">{chaos}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/[.06]">
                <motion.div className="h-full rounded-full bg-gradient-to-r from-orange-500 via-rose-500 to-fuchsia-400" animate={{ width: `${chaos}%` }} transition={{ duration: .8, ease: "easeOut" }} />
              </div>
              <div className="mt-2 flex justify-between text-[9px] font-semibold tracking-wider text-zinc-600"><span>ESTABLE</span><span>CAOS TOTAL</span></div>
            </div>
          </div>

          <aside className="space-y-5 lg:pt-8">
            <div className="glass rounded-2xl p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2"><Activity size={15} className="text-violet-300" /><h2 className="text-xs font-bold tracking-wide text-zinc-200">ÚLTIMOS EVENTOS</h2></div>
                <span className="rounded-md bg-white/[.04] px-2 py-1 text-[9px] font-bold text-zinc-500">{history.length} / 05</span>
              </div>
              <EventHistory events={history} />
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-violet-400/15 bg-violet-500/[.055] p-5">
              <div className="absolute -right-7 -top-8 h-24 w-24 rounded-full bg-violet-500/10 blur-2xl" />
              <div className="relative flex items-center gap-2 text-violet-300"><Wifi size={14} /><span className="text-[10px] font-bold tracking-[.18em]">CÓMO FUNCIONA</span></div>
              <p className="relative mt-3 text-xs leading-relaxed text-zinc-400">Vota antes de que el tiempo termine. La opción ganadora se ejecuta en el servidor. ¡Cada decisión aumenta el caos!</p>
            </div>
            <a href="/overlay" target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-white/[.07] bg-white/[.02] px-4 py-3 text-xs text-zinc-400 transition hover:border-violet-400/30 hover:text-white sm:hidden">
              Abrir overlay para OBS <ArrowUpRight size={14} />
            </a>
          </aside>
        </section>
        <footer className="flex flex-col items-center justify-between gap-2 border-t border-white/[.06] py-5 text-[10px] text-zinc-600 sm:flex-row">
          <span>BLOCK OR CHAOS <span className="mx-1.5 text-zinc-800">/</span> HECHO PARA EL CAOS</span>
          <span>Votos en vivo <span className="mx-1 text-zinc-800">·</span> Powered by Supabase</span>
        </footer>
      </div>

      <AnimatePresence>
        {pendingVote && pendingChoice && poll && (
          <motion.div
            key="vote-confirmation"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={(event) => {
              if (event.target === event.currentTarget && !busy) setPendingVote(null);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="vote-confirmation-title"
              initial={{ opacity: 0, y: 14, scale: .97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: .98 }}
              className="glass w-full max-w-md rounded-2xl border border-violet-300/25 p-5 shadow-[0_0_60px_rgba(139,92,246,.18)] sm:p-6"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold tracking-[.18em] text-violet-300">CONFIRMACIÓN</p>
                  <h2 id="vote-confirmation-title" className="mt-2 text-xl font-bold text-white">¿Confirmas tu voto?</h2>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingVote(null)}
                  aria-label="Cancelar voto"
                  className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/[.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 disabled:opacity-40"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="mt-5 rounded-xl border border-violet-300/20 bg-violet-500/[.08] p-4">
                <p className="text-[10px] font-bold tracking-widest text-violet-300">OPCIÓN {pendingVote.option}</p>
                <p className="mt-2 text-lg font-bold text-white">{pendingChoice.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{pendingChoice.description}</p>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-zinc-400">Tu voto no se podrá cambiar después de confirmarlo.</p>
              {!active && <p role="alert" className="mt-2 text-xs text-amber-300">El tiempo de votación terminó. Ya no se puede registrar el voto.</p>}
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingVote(null)}
                  className="min-h-11 rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:bg-white/[.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 disabled:opacity-40"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!active || busy || hasVoted}
                  onClick={() => void castVote(pendingVote.option)}
                  className="min-h-11 rounded-xl border border-violet-300/40 bg-violet-500 px-4 py-2 text-sm font-black text-white transition hover:bg-violet-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-200 disabled:cursor-not-allowed disabled:border-white/[.08] disabled:bg-white/[.06] disabled:text-zinc-500"
                >
                  {busy ? "Registrando..." : "Confirmar voto"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
