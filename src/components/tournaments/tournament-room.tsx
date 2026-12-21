"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, Swords, Users } from "lucide-react";
import { TournamentChat } from "@/components/tournaments/tournament-chat";
import { Celebration } from "@/components/tournaments/celebration";
import { Trophy } from "@/components/tournaments/trophy";
import { TournamentGame, resultText } from "@/components/tournaments/tournament-game";
import { fmtCountdown, fmtIST } from "@/components/tournaments/tournament-lobby";
import { disqualifyPlayerAction, joinTournamentAction, setGameResultAction, withdrawTournamentAction } from "@/actions/tournament-actions";
import type { TournamentView } from "@/lib/tournaments/service";
import { useUsernameGate } from "@/components/tournaments/username";

type Res = { ok: boolean; error?: string };

/** Inside a live class: joining, starting and results go through the classroom. */
export type ClassControls = {
  canManage: boolean;
  join: () => Promise<Res>;
  start: () => Promise<Res>;
  cancel: () => Promise<Res>;
  setResult: (gameId: string, result: "1-0" | "0-1" | "1/2-1/2") => Promise<Res>;
  disqualify: (playerId: string, disqualified: boolean) => Promise<Res>;
  onNew?: () => void;
};

const scoreText = (n: number) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ""}½`);
/** Gold, silver and bronze, as on Lichess. */
const MEDALS = [
  { label: "Gold", disc: "from-[#f6d77c] to-[#c8952e]", text: "text-[#a77a1c]", dot: "bg-[#d4a536]" },
  { label: "Silver", disc: "from-[#eeeeee] to-[#9fa3a8]", text: "text-[#7b8088]", dot: "bg-[#aeb2b8]" },
  { label: "Bronze", disc: "from-[#eab48a] to-[#a5622f]", text: "text-[#9a5a2a]", dot: "bg-[#b9773f]" },
];
const resultCell =(r: string | null) => (r === "1/2-1/2" ? "½-½" : r === "bye" ? "bye" : r === "half" ? "½ bye" : r ?? "…");

export function TournamentRoom({ id, base, isAdmin, cls }: { id: string; base: string; isAdmin: boolean; cls?: ClassControls }) {
  const gate = useUsernameGate();
  /** Coach in their class, or an admin: may set results and disqualify. */
  const manage = isAdmin || !!cls?.canManage;
  const [view, setView] = useState<TournamentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [watch, setWatch] = useState<string | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(0);
  // The winners' confetti plays once per visit for each tournament.
  const celebrateKey = `smc-celebrated-${id}`;
  const [celebrated] = useState(() => {
    try {
      return window.sessionStorage.getItem(celebrateKey) === "1";
    } catch {
      return false;
    }
  });
  const offset = useRef(0);
  const versionRef = useRef(-1);

  // One reload at a time: a burst of updates (chat, joins, games ending at
  // once) becomes a single follow-up reload instead of one per update.
  const inflight = useRef(false);
  const again = useRef(false);
  const load = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      do {
        again.current = false;
        try {
          const r = await fetch(`/api/tournaments/${id}`, { cache: "no-store" });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error ?? "Could not load the tournament.");
          offset.current = j.serverNow - Date.now();
          setNow(j.serverNow);
          versionRef.current = j.version;
          setView(j);
          setError(null);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not load the tournament.");
        }
      } while (again.current);
    } finally {
      inflight.current = false;
    }
  }, [id]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const es = new EventSource(`/api/tournaments/${id}/stream`);
    es.onmessage = (e) => {
      try {
        const { v } = JSON.parse(e.data) as { v: number };
        if (v !== versionRef.current) void load();
      } catch {
        /* ignore */
      }
    };
    const poll = setInterval(() => void load(), 10_000);
    const t = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => {
      clearTimeout(first);
      es.close();
      clearInterval(poll);
      clearInterval(t);
    };
  }, [id, load]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      await load();
    });

  const joinNow = (): void => act(async () => gate.check(await (cls ? cls.join() : joinTournamentAction(id)), joinNow));
  const setResult = (gameId: string, r: "1-0" | "0-1" | "1/2-1/2") => act(() => (cls ? cls.setResult(gameId, r) : setGameResultAction(gameId, r)));
  const disqualify = (playerId: string, dq: boolean) => act(() => (cls ? cls.disqualify(playerId, dq) : disqualifyPlayerAction(playerId, dq)));

  if (!view) return <div className="smc-card mx-auto max-w-5xl p-6 text-sm text-[#7a6e62]">{error ?? "Loading the tournament…"}</div>;

  const t = view.tournament;
  const me = view.me;
  const joined = !!me && !me.withdrawn && !me.disqualified;
  const myGameId = me?.gameId ?? null;
  // Your last game stays on screen for a while after the tournament ends, so you see how it finished.
  const justFinished = t.status === "FINISHED" && !!t.finishedAt && now - Date.parse(t.finishedAt) < 15 * 60_000;
  const showMine = !!myGameId && (me?.gamePlaying || t.status === "RUNNING" || justFinished);
  const shownRound = round ?? t.currentRound;
  const roundGames = view.games.filter((g) => g.round === shownRound).sort((a, b) => a.board - b.board);
  const ranked = view.standings.filter((s) => s.rank > 0);
  const podium = t.status === "FINISHED" ? ranked.slice(0, 3) : [];
  // Confetti once per visit, while the results are fresh (first 2 hours).
  const celebrate = t.status === "FINISHED" && !!t.finishedAt && now - Date.parse(t.finishedAt) < 2 * 3600_000 && !celebrated;

  return (
    <div className={cls ? "space-y-4" : "mx-auto max-w-6xl space-y-5"}>
      {gate.dialog}
      {!cls && (
        <Link href={`${base}/tournaments`} className="inline-flex items-center gap-1 text-sm font-semibold text-[#7a6e62] hover:text-[#1a1714]">
          <ArrowLeft className="h-4 w-4" /> All tournaments
        </Link>
      )}

      <div className="smc-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="smc-serif flex items-center gap-2 text-2xl font-bold text-[#1a1714] sm:text-3xl">
            <Swords className="h-6 w-6 text-[#a0692a]" /> {t.name}
          </h1>
          <p className="mt-1 text-sm text-[#7a6e62]">
            {t.kind === "BLITZ" ? "Blitz" : "Rapid"} {t.timeControl} · Swiss, {t.rounds} rounds{cls ? "" : ` · ${fmtIST(t.startsAt)} IST`} · <Users className="inline h-3.5 w-3.5" /> {view.standings.length} players
          </p>
          <p className="mt-1 text-sm font-semibold text-[#3a2210]" data-testid="status-line">
            {t.status === "SCHEDULED" && (cls ? "Open to join — the coach starts it when everyone is in" : `Starts ${fmtCountdown(new Date(t.startsAt).getTime() - now)}`)}
            {t.status === "RUNNING" &&
              (t.nextRoundAt
                ? `Round ${t.currentRound} finished · round ${t.currentRound + 1} starts in ${Math.max(0, Math.ceil((t.nextRoundAt - now) / 1000))}s`
                : `Round ${t.currentRound} of ${t.rounds} in play`)}
            {t.status === "FINISHED" && "Finished"}
            {t.status === "CANCELLED" && `Cancelled${t.note ? `: ${t.note}` : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(t.status === "SCHEDULED" || t.status === "RUNNING") &&
            (joined ? (
              <button type="button" disabled={pending} onClick={() => act(() => withdrawTournamentAction(id))} className="smc-control rounded-full px-4 py-2 text-sm font-semibold">
                {t.status === "RUNNING" ? "Leave tournament" : "Leave"}
              </button>
            ) : (
              t.canJoin &&
              !me?.disqualified && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={joinNow}
                  className="rounded-full bg-[#3a2210] px-5 py-2 text-sm font-semibold text-white hover:bg-[#5a3a24]"
                  data-testid="join"
                >
                  {me?.withdrawn ? "Rejoin" : "Join"}
                </button>
              )
            ))}
          {cls?.canManage && t.status === "SCHEDULED" && (
            <button
              type="button"
              disabled={pending || view.standings.filter((s) => !s.withdrawn).length < 2}
              onClick={() => act(cls.start)}
              className="smc-btn-gold rounded-full px-5 py-2 text-sm font-bold disabled:opacity-50"
              data-testid="start-tournament"
              title="At least two players must join"
            >
              Start tournament
            </button>
          )}
          {cls?.canManage && (t.status === "SCHEDULED" || t.status === "RUNNING") && (
            <button
              type="button"
              disabled={pending}
              onClick={() => window.confirm(t.status === "RUNNING" ? "Stop this tournament now? Games in play end without a result." : "Cancel this tournament?") && act(cls.cancel)}
              className="smc-control rounded-full px-4 py-2 text-sm font-semibold text-[#b3261e]"
            >
              {t.status === "RUNNING" ? "Stop" : "Cancel"}
            </button>
          )}
          {cls?.canManage && cls.onNew && (t.status === "FINISHED" || t.status === "CANCELLED") && (
            <button type="button" onClick={cls.onNew} className="smc-btn-gold rounded-full px-5 py-2 text-sm font-bold">
              New tournament
            </button>
          )}
        </div>
      </div>

      {error && <p className="rounded-lg bg-[#fde8e6] px-4 py-2 text-sm text-[#b3261e]">{error}</p>}

      {t.status === "SCHEDULED" && (
        <div className="smc-card p-4 text-sm text-[#4a4038]">
          {joined
            ? `You're in as ${view.myUsername ?? "you"}! Stay here: your first game opens by itself when the tournament starts.`
            : "Join to play. Games are played right here on the SMC board — no other account needed."}{" "}
          If you don&apos;t make your first move within a minute you lose that game and leave the tournament (you can rejoin).
        </div>
      )}

      {me?.withdrawn && t.status === "RUNNING" && (
        <div className="smc-card p-4 text-sm text-[#7a4a12]">You are not being paired (you left or missed a game). Press Rejoin to play the next rounds.</div>
      )}
      {joined && t.status === "RUNNING" && me?.bye && (
        <div className="smc-card p-4 text-sm font-semibold text-[#3d5a1e]">
          {me.bye === "half" ? "You joined during this round: ½ point. You'll be paired next round." : "You have a bye this round: 1 point. Wait here for the next round."}
        </div>
      )}

      {showMine && myGameId && !watch && <TournamentGame key={myGameId} gameId={myGameId} onFinished={() => void load()} />}

      {watch && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[#7a6e62]">
              <Eye className="h-4 w-4" /> Watching a game
            </p>
            <button type="button" onClick={() => setWatch(null)} className="smc-control rounded-full px-3 py-1.5 text-xs font-semibold">
              {showMine ? "Back to my game" : "Close"}
            </button>
          </div>
          <TournamentGame key={watch} gameId={watch} />
        </div>
      )}

      {podium.length > 0 && celebrate && <Celebration storageKey={celebrateKey} />}
      {podium.length > 0 && (
        <div className="smc-card overflow-hidden bg-gradient-to-b from-[#fffaf0] to-[#fbf3e4] p-4 sm:p-6" data-testid="podium">
          <h2 className="smc-serif text-center text-2xl font-bold text-[#a77a1c] sm:text-3xl">{t.name}</h2>
          <p className="mb-4 text-center text-xs font-semibold uppercase tracking-widest text-[#7a6e62]">Winners</p>
          <div className="grid grid-cols-[1fr_1.15fr_1fr] items-end gap-1 sm:grid-cols-3 sm:gap-6">
            {[podium[1], podium[0], podium[2]].map((p, i) => {
              if (!p) return <div key={i} />;
              const place = p.rank as 1 | 2 | 3;
              const m = MEDALS[place - 1];
              const first = place === 1;
              return (
                <div key={p.id} className={`flex flex-col items-center text-center ${first ? "" : "pb-1"}`} data-testid={`podium-${place}`}>
                  <Trophy place={place} className={`${first ? "w-24 sm:w-36" : "w-16 sm:w-24"} drop-shadow-[0_8px_10px_rgba(90,58,36,0.25)] ${first ? "smc-trophy-pop" : ""}`} />
                  <p className={`mt-1 text-[10px] font-bold uppercase tracking-widest ${m.text}`}>{m.label}</p>
                  <p className={`line-clamp-2 w-full break-words font-bold leading-tight text-[#1a1714] ${first ? "text-[15px] sm:text-xl" : "text-[13px] sm:text-base"}`} title={p.name}>
                    {p.name}
                  </p>
                  <dl className={`mt-1.5 grid w-full max-w-[190px] grid-cols-[1fr_auto] gap-x-1 gap-y-0.5 text-left sm:gap-x-2 ${first ? "text-[11px] sm:text-sm" : "text-[10.5px] sm:text-[13px]"}`}>
                    <dt className="text-[#7a6e62]">Score</dt>
                    <dd className="font-bold text-[#1a1714]">{scoreText(p.score)}/{t.rounds}</dd>
                    {p.performance !== null && (
                      <>
                        <dt className="text-[#7a6e62]"><span className="sm:hidden">Perf.</span><span className="hidden sm:inline">Performance</span></dt>
                        <dd className="font-bold text-[#1a1714]">{p.performance}</dd>
                      </>
                    )}
                    <dt className="text-[#7a6e62]"><span className="sm:hidden">Games</span><span className="hidden sm:inline">Games played</span></dt>
                    <dd className="font-bold text-[#1a1714]">{p.gamesPlayed}</dd>
                    {p.winRate !== null && (
                      <>
                        <dt className="text-[#7a6e62]">Win rate</dt>
                        <dd className="font-bold text-[#1a1714]">{p.winRate}%</dd>
                      </>
                    )}
                  </dl>
                  {p.points !== null && (
                    <p className={`mt-2 rounded-full bg-gradient-to-b ${m.disc} px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm sm:text-xs`} title="Leaderboard points won">
                      +{p.points} LB points
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="smc-card overflow-hidden px-2 py-4 sm:p-5">
          <h2 className="smc-serif mb-2 px-2 text-xl font-bold sm:px-0">Standings</h2>
          {view.standings.length === 0 ? (
            <p className="px-2 text-sm text-[#7a6e62] sm:px-0">Nobody has joined yet.</p>
          ) : (
            // One compact line per player, like Lichess: rank, name + rating, a cell per round, points, tie-break.
            <table className="w-full table-fixed border-collapse text-[13px] sm:text-sm" data-testid="standings">
              <colgroup>
                <col className="w-6 sm:w-8" />
                <col />
                {Array.from({ length: t.currentRound }, (_, i) => (
                  <col key={i} className="w-[17px] sm:w-6" />
                ))}
                <col className="w-8 sm:w-10" />
                <col className="w-9 sm:w-12" />
                <col className="hidden w-12 sm:table-column" />
                {t.status === "FINISHED" && <col className="hidden w-10 sm:table-column" />}
                {manage && <col className="w-8" />}
              </colgroup>
              <thead className="text-[10px] uppercase tracking-wide text-[#9a8f84]">
                <tr>
                  <th className="pb-1.5 text-left font-semibold">#</th>
                  <th className="pb-1.5 text-left font-semibold">Player</th>
                  {Array.from({ length: t.currentRound }, (_, i) => (
                    <th key={i} className="pb-1.5 text-center font-semibold">
                      {i + 1}
                    </th>
                  ))}
                  <th className="pb-1.5 text-right font-semibold">Pts</th>
                  <th className="pb-1.5 text-right font-semibold" title="Tie-break: Buchholz Cut 1">TB</th>
                  <th className="hidden pb-1.5 text-right font-semibold sm:table-cell" title="Performance rating">Perf</th>
                  {t.status === "FINISHED" && (
                    <th className="hidden pb-1.5 text-right font-semibold sm:table-cell" title="Student leaderboard points">
                      LB
                    </th>
                  )}
                  {manage && <th />}
                </tr>
              </thead>
              <tbody>
                {view.standings.map((s, idx) => {
                  const medal = t.status === "FINISHED" && s.rank >= 1 && s.rank <= 3 ? MEDALS[s.rank - 1] : null;
                  return (
                    <tr
                      key={s.id}
                      className={`${s.isMe ? "bg-[#fbe8c4]/70" : idx % 2 ? "bg-[#faf5ef]" : ""} ${s.withdrawn || s.disqualified ? "text-[#9a8f84]" : "text-[#1a1714]"}`}
                    >
                      <td className="py-1.5 pl-1 text-xs font-bold text-[#7a6e62]">
                        {medal ? <span className={`inline-block h-4 w-4 rounded-full text-center text-[10px] leading-4 text-white ${medal.dot}`}>{s.rank}</span> : s.rank || "–"}
                      </td>
                      <td className="truncate py-1.5 pr-1" title={`${s.name} · ${s.rating}${s.performance !== null ? ` · performance ${s.performance}` : ""}`}>
                        <span className="font-semibold">{s.name}</span>
                        <span className="ml-1 text-[11px] italic text-[#9a8f84]">{s.rating}</span>
                        {s.role === "TEACHER" && <span className="ml-1 rounded-full bg-[#2a1d14] px-1 py-px align-middle text-[8px] font-bold uppercase text-white">Coach</span>}
                        {s.disqualified && <span className="ml-1 text-[10px] font-bold uppercase text-[#b3261e]">DQ</span>}
                        {s.withdrawn && !s.disqualified && <span className="ml-1 text-[10px] uppercase">left</span>}
                      </td>
                      {Array.from({ length: t.currentRound }, (_, i) => {
                        const r = s.rounds.find((x) => x.round === i + 1);
                        const txt = !r ? "–" : r.result === "W" ? "1" : r.result === "L" ? "0" : r.result === "D" ? "½" : r.result === "BYE" ? "1" : r.result === "HALF" ? "½" : "*";
                        const colour = r?.result === "W" || r?.result === "BYE" ? "text-[#3d7a1e]" : r?.result === "L" ? "text-[#b3261e]" : r?.result === "D" || r?.result === "HALF" ? "text-[#b07a1a]" : "text-[#9a8f84]";
                        return (
                          <td key={i} className={`py-1.5 text-center font-bold ${colour}`} title={r?.opponent ? `vs ${r.opponent}` : r?.result === "BYE" ? "Bye" : r?.result === "HALF" ? "Late join" : ""}>
                            {txt}
                          </td>
                        );
                      })}
                      <td className="py-1.5 text-right font-black">{scoreText(s.score)}</td>
                      <td className="py-1.5 pr-1 text-right text-xs text-[#7a6e62]">{s.buchholzCut1}</td>
                      <td className="hidden py-1.5 text-right text-xs text-[#7a6e62] sm:table-cell">{s.performance ?? "–"}</td>
                      {t.status === "FINISHED" && <td className="hidden py-1.5 text-right font-semibold text-[#7a4a12] sm:table-cell">{s.points ?? ""}</td>}
                      {manage && (
                        <td className="py-1.5 pr-1 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(s.disqualified ? `Allow ${s.name} back?` : `Disqualify ${s.name} (fair play)? They get no points.`)) disqualify(s.id, !s.disqualified);
                            }}
                            className="text-[10px] font-semibold uppercase text-[#b3261e]"
                          >
                            {s.disqualified ? "Undo" : "DQ"}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="mt-3 px-2 text-xs text-[#7a6e62] sm:px-0">
            TB = tie-break (Buchholz Cut 1: opponents&apos; scores minus the lowest), then Buchholz, Sonneborn-Berger and wins. Perf = performance rating.{" "}
            {cls ? "Class tournament: points count in the class leaderboard." : `Students in a batch earn up to ${t.maxPoints} leaderboard points in proportion to their score.`}
          </p>
        </div>

        <div className="space-y-5">
        <div className="smc-card p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="smc-serif text-xl font-bold">Pairings</h2>
            {t.currentRound > 0 && (
              <select value={shownRound} onChange={(e) => setRound(Number(e.target.value))} className="smc-control h-9 rounded-lg px-2 text-sm" aria-label="Round">
                {Array.from({ length: t.currentRound }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Round {i + 1}
                  </option>
                ))}
              </select>
            )}
          </div>
          {roundGames.length === 0 ? (
            <p className="text-sm text-[#7a6e62]">Pairings appear when the round starts.</p>
          ) : (
            <ul className="space-y-1.5" data-testid="pairings">
              {roundGames.map((g) => (
                <li key={g.id} className="rounded-lg border border-[#efe5d7] px-3 py-2 text-sm">
                  {g.black ? (
                    <div className="flex items-center gap-2">
                      <span className="w-5 text-xs text-[#7a6e62]">{g.board}</span>
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-semibold">{g.white}</span> <span className="text-[#9a8f84]">v</span> <span className="font-semibold">{g.black}</span>
                      </span>
                      <span className={`shrink-0 font-mono text-xs font-bold ${g.status === "PLAYING" ? "text-[#b3261e]" : ""}`} title={g.endReason ? resultText(g.result, g.endReason).why : ""}>
                        {g.status === "PLAYING" ? "live" : resultCell(g.result)}
                      </span>
                      <button type="button" onClick={() => setWatch(g.id)} className="shrink-0 text-[#7a6e62] hover:text-[#1a1714]" aria-label="Watch">
                        <Eye className="h-4 w-4" />
                      </button>
                      {manage && (
                        <select
                          aria-label="Set result"
                          value=""
                          onChange={(e) => {
                            const v = e.target.value as "1-0" | "0-1" | "1/2-1/2";
                            if (v && window.confirm(`Set ${g.white} v ${g.black} to ${v}?`)) setResult(g.id, v);
                          }}
                          className="smc-control h-7 shrink-0 rounded px-1 text-xs"
                        >
                          <option value="">Set</option>
                          <option value="1-0">1-0</option>
                          <option value="0-1">0-1</option>
                          <option value="1/2-1/2">½-½</option>
                        </select>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-[#7a6e62]">
                      <span className="w-5 text-xs">–</span>
                      <span className="flex-1 font-semibold text-[#1a1714]">{g.white}</span>
                      <span className="text-xs font-bold">{g.result === "half" ? "½ (late join)" : "bye (1)"}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <TournamentChat
          tournamentId={t.id}
          messages={view.chat}
          canChat={view.canChat}
          isAdmin={isAdmin}
          closed={t.status === "CANCELLED"}
          onChange={() => void load()}
        />
        </div>
      </div>
    </div>
  );
}
