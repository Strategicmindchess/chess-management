"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Ban, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Eye, Medal, Swords, Users } from "lucide-react";
import { TournamentChat } from "@/components/tournaments/tournament-chat";
import { Celebration } from "@/components/tournaments/celebration";
import { Trophy } from "@/components/tournaments/trophy";
import { RatingChange, TournamentGame } from "@/components/tournaments/tournament-game";
import { CompletedGames, LivePairings } from "@/components/tournaments/live-games";
import { PlayerGames } from "@/components/tournaments/player-games";
import { GamePeek } from "@/components/tournaments/game-peek";
import { RoundTimer } from "@/components/tournaments/round-timer";
import { shownPoints } from "@/lib/leaderboard-score";
import { fmtCountdown, fmtIST } from "@/components/tournaments/tournament-lobby";
import { banPlayerAction, disqualifyPlayerAction, joinTournamentAction, removePlayerAction, setGameResultAction, withdrawTournamentAction } from "@/actions/tournament-actions";
import type { TournamentView } from "@/lib/tournaments/service";
import { SoundButton } from "@/components/chess/board-theme";
import { playTournamentSound } from "@/lib/chess-sound";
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

const PAGE = 10;

/** The line under the title: the countdown runs here, so the rest of the page isn't redrawn every second. */
function StatusLine({ t, inClass, offset }: { t: TournamentView["tournament"]; inClass: boolean; offset: number }) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [offset]);
  return (
    // The countdown may differ by a second between the server and the phone.
    <p suppressHydrationWarning className="mt-1 text-sm font-semibold text-[#3a2210]" data-testid="status-line">
      {t.status === "SCHEDULED" && (inClass ? "Open to join — the coach starts it when everyone is in" : `Starts ${fmtCountdown(new Date(t.startsAt).getTime() - now)}`)}
      {t.status === "RUNNING" &&
        (t.nextRoundAt
          ? `Round ${t.currentRound} finished · round ${t.currentRound + 1} starts in ${Math.max(0, Math.ceil((t.nextRoundAt - now) / 1000))}s`
          : `Round ${t.currentRound} of ${t.rounds} in play`)}
      {t.status === "FINISHED" && "Finished"}
      {t.status === "CANCELLED" && `Cancelled${t.note ? `: ${t.note}` : ""}`}
    </p>
  );
}

/** What a player who isn't playing right now is waiting for, in plain words. */
function WaitingNote({ me, t, left }: { me: NonNullable<TournamentView["me"]>; t: TournamentView["tournament"]; left: number }) {
  const next = t.currentRound + 1;
  const last = t.currentRound >= t.rounds;
  const games = `${left} ${left === 1 ? "game is" : "games are"} still being played`;
  const when = t.nextRoundAt ? `Round ${next} starts in a few seconds.` : `Round ${next} starts when this round is over (${games}).`;
  const text =
    me.bye === "full"
      ? `You have a bye this round. The number of players is odd, so there is no opponent for you: you get 1 free point.${last ? "" : ` You play again in round ${next}. ${when}`}`
      : me.bye === "half"
        ? `You joined during round ${t.currentRound}, so you get ½ point for it. You will be paired in round ${next}. ${when}`
        : !me.gameId
          ? last
            ? "The last round is being played. There are no more games for you in this tournament."
            : `You're in! Round ${t.currentRound} had already started, so you will be paired in round ${next}. ${when}`
          : last
            ? null
            : `Your game is over. ${when} Stay on this page: your next game opens by itself.`;
  if (!text) return null;
  return (
    <div className="smc-card p-4 text-sm font-semibold text-[#3d5a1e]" data-testid="waiting-note">
      {text}
    </div>
  );
}

function ChocolatePoint() {
  return <span className="mt-1.5 inline-block shrink-0 rounded-full bg-[#4a2a16] px-2.5 py-1 text-[10px] font-bold text-[#f8d98a] sm:text-xs">🍫 +1 Chocolate Point</span>;
}

/** ⏮ ◀ 1–10 / 48 ▶ ⏭ above the standings, as on Lichess; "Me" goes to the page you are on. */
function Pager({ page, pages, total, mine, onPage }: { page: number; pages: number; total: number; mine: number | null; onPage: (page: number) => void }) {
  const steps = [
    { icon: ChevronFirst, label: "First page", to: 0, off: page === 0 },
    { icon: ChevronLeft, label: "Previous page", to: page - 1, off: page === 0 },
    { icon: ChevronRight, label: "Next page", to: page + 1, off: page >= pages - 1 },
    { icon: ChevronLast, label: "Last page", to: pages - 1, off: page >= pages - 1 },
  ];
  const button = (s: (typeof steps)[number]) => (
    <button key={s.label} type="button" aria-label={s.label} title={s.label} disabled={s.off} onClick={() => onPage(s.to)} className="flex h-9 w-9 items-center justify-center rounded-lg text-[#3a2210] hover:bg-[#fbe8c4] disabled:opacity-30">
      <s.icon className="h-5 w-5" />
    </button>
  );
  return (
    <div className="mb-2 flex items-center justify-center gap-1 rounded-xl bg-[#f7f0e5] px-1" data-testid="pager">
      {steps.slice(0, 2).map(button)}
      <span className="min-w-[96px] text-center text-sm font-semibold tabular-nums text-[#4a4038]" data-testid="pager-range">
        {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} / {total}
      </span>
      {steps.slice(2).map(button)}
      {mine !== null && (
        <button type="button" onClick={() => onPage(mine)} disabled={mine === page} className="ml-1 rounded-full bg-[#3a2210] px-3 py-1 text-xs font-semibold text-white disabled:opacity-40" data-testid="pager-me">
          Me
        </button>
      )}
    </div>
  );
}

export function TournamentRoom({ id, base, isAdmin, cls }: { id: string; base: string; isAdmin: boolean; cls?: ClassControls }) {
  const gate = useUsernameGate();
  /** Coach in their class, or an admin: may set results and disqualify. */
  const manage = isAdmin || !!cls?.canManage;
  const [view, setView] = useState<TournamentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [watch, setWatch] = useState<string | null>(null);
  /** Whose games are open (a name was clicked). */
  const [player, setPlayer] = useState<string | null>(null);
  /** The game shown in the small pop-up board (a result in the standings was clicked). */
  const [peek, setPeek] = useState<string | null>(null);
  /** Standings: ten players a page (null = the page you are on), and everyone or the Best SMC category. */
  const [page, setPage] = useState<number | null>(null);
  const [category, setCategory] = useState<"all" | "smc">("all");
  const [pending, start] = useTransition();
  // The winners' confetti plays once per visit for each tournament.
  const celebrateKey = `smc-celebrated-${id}`;
  const [celebrated] = useState(() => {
    try {
      return window.sessionStorage.getItem(celebrateKey) === "1";
    } catch {
      return false;
    }
  });
  const [offset, setOffset] = useState(0);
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
          if (r.redirected || !r.headers.get("content-type")?.includes("json")) throw new Error("Please log in again.");
          const j = await r.json();
          if (!r.ok) throw new Error(j.error ?? "Could not load the tournament.");
          setOffset((old) => (Math.abs(old - (j.serverNow - Date.now())) > 500 ? j.serverNow - Date.now() : old));
          versionRef.current = j.version;
          setView(j);
          setLoadError(null);
        } catch (e) {
          setLoadError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Connection problem — check your internet. Trying again…");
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
    const back = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      clearTimeout(first);
      es.close();
      clearInterval(poll);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [id, load]);

  // A sound when the tournament starts and when it ends, for everyone who has this page open.
  const status = view?.tournament.status;
  const lastStatus = useRef(status);
  useEffect(() => {
    const before = lastStatus.current;
    lastStatus.current = status;
    if (before === "SCHEDULED" && status === "RUNNING") playTournamentSound("start");
    if (before === "RUNNING" && status === "FINISHED") playTournamentSound("end");
  }, [status]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "Something went wrong."));
      await load();
    });

  const joinNow = (): void => act(async () => gate.check(await (cls ? cls.join() : joinTournamentAction(id)), joinNow));
  const setResult = (gameId: string, r: "1-0" | "0-1" | "1/2-1/2") => act(() => (cls ? cls.setResult(gameId, r) : setGameResultAction(gameId, r)));
  const disqualify = (playerId: string, dq: boolean) => act(() => (cls ? cls.disqualify(playerId, dq) : disqualifyPlayerAction(playerId, dq)));

  /** A coach takes a player out of the tournament (admins disqualify, and can undo it). */
  const remove = (playerId: string) => {
    const name = view?.standings.find((x) => x.id === playerId)?.name ?? "this player";
    if (window.confirm(`Remove ${name} from this tournament?\n\nThey lose a game they are playing, get no points here and can't join again. Only an admin can bring them back.`)) act(() => removePlayerAction(playerId));
  };

  const ban = (playerId: string) => {
    const name = view?.standings.find((x) => x.id === playerId)?.name ?? "this player";
    const why = window.prompt(`Ban ${name} from all SMC tournaments for cheating?\n\nThey are disqualified here, lose the game they are playing, and can't join or chat until you unban them.\n\nReason (only admins see it):`, "Cheating");
    if (why !== null) act(() => banPlayerAction(playerId, why));
  };
  const reload = useCallback(() => void load(), [load]);
  const openGame = useCallback((gameId: string) => {
    setPlayer(null);
    setPeek(null);
    setWatch(gameId);
  }, []);
  const closePlayer = useCallback(() => setPlayer(null), []);
  const closePeek = useCallback(() => setPeek(null), []);

  if (!view) return <div className="smc-card mx-auto max-w-5xl p-6 text-sm text-[#7a6e62]">{loadError ?? "Loading the tournament…"}</div>;

  const t = view.tournament;
  const now = view.serverNow;
  const me = view.me;
  const joined = !!me && !me.withdrawn && !me.disqualified;
  const myGameId = me?.gameId ?? null;
  // Your last game stays on screen for a while after the tournament ends, so you see how it finished.
  const justFinished = t.status === "FINISHED" && !!t.finishedAt && now - Date.parse(t.finishedAt) < 15 * 60_000;
  const showMine = !!myGameId && (me?.gamePlaying || t.status === "RUNNING" || justFinished);
  // Watching your own game that is still on just shows your game.
  const watching = watch && watch !== (me?.gamePlaying ? myGameId : null) ? watch : null;
  const live = view.games.filter((g) => g.status === "PLAYING" && !(showMine && !watching && g.id === myGameId)).sort((a, b) => a.board - b.board);
  const nextRound = t.currentRound + 1;
  const canEnter = !me?.disqualified && !view.banned && (me ? me.withdrawn && t.canRejoin : t.canJoin);
  const leave = () => {
    const text = me?.gamePlaying
      ? "You are in the middle of a game. If you leave now, you lose this game.\n\nLeave the tournament?"
      : "Leave the tournament? You won't be paired any more.\n\nYou can come back with Rejoin until the last round starts.";
    if (t.status === "SCHEDULED" || window.confirm(text)) act(() => withdrawTournamentAction(id));
  };
  const ranked = view.standings.filter((s) => s.rank > 0);
  const bestSmc = view.standings.find((s) => s.bestSmc);
  // The class coach and admins disqualify; other coaches can remove students while the tournament is on.
  const coachRemoves = view.canModerate && !manage && (t.status === "SCHEDULED" || t.status === "RUNNING");
  // Best SMC: students of an active batch who aren't Advanced, ranked among themselves.
  const smcOnly = category === "smc" && !cls;
  const listed = smcOnly ? view.standings.filter((s) => s.smc).map((s, i) => ({ ...s, place: i + 1 })) : view.standings.map((s) => ({ ...s, place: s.rank }));
  const pages = Math.max(1, Math.ceil(listed.length / PAGE));
  const mine = listed.findIndex((s) => s.isMe);
  const onPage = Math.min(page ?? (mine >= 0 ? Math.floor(mine / PAGE) : 0), pages - 1);
  const shownRows = listed.slice(onPage * PAGE, (onPage + 1) * PAGE);
  const peekGame = peek ? view.games.find((g) => g.id === peek) : undefined;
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

      <div className="smc-card relative p-5">
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="smc-serif flex items-center gap-2 text-2xl font-bold text-[#1a1714] sm:text-3xl">
            <Swords className="h-6 w-6 text-[#a0692a]" /> {t.name}
          </h1>
          <p className="mt-1 text-sm text-[#7a6e62]">
            {t.kind === "BLITZ" ? "Blitz" : "Rapid"} {t.timeControl} · Swiss, {t.rounds} rounds{cls ? "" : ` · ${fmtIST(t.startsAt)} IST`} · <Users className="inline h-3.5 w-3.5" /> {view.standings.length} players
          </p>
          <StatusLine t={t} inClass={!!cls} offset={offset} />
        </div>
        <RoundTimer t={t} inClass={!!cls} offset={offset} />
      </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
          {/* (While a board is open its own sound button is there.) */}
          {!showMine && !watching && (t.status === "SCHEDULED" || t.status === "RUNNING") && <SoundButton />}
          {(t.status === "SCHEDULED" || t.status === "RUNNING") &&
            (joined ? (
              <button type="button" disabled={pending} onClick={leave} className="smc-control rounded-full px-4 py-2 text-sm font-semibold">
                {t.status === "RUNNING" ? "Leave tournament" : "Leave"}
              </button>
            ) : (
              canEnter && (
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

      {(error ?? loadError) && <p className="rounded-lg bg-[#fde8e6] px-4 py-2 text-sm text-[#b3261e]">{error ?? loadError}</p>}
      {view.banned && (
        <p className="flex items-center gap-2 rounded-lg bg-[#fde8e6] px-4 py-3 text-sm font-semibold text-[#b3261e]" data-testid="banned">
          <Ban className="h-4 w-4 shrink-0" /> You are banned from SMC tournaments for breaking the fair play rules. Please talk to the academy.
        </p>
      )}

      {t.status === "SCHEDULED" && (
        <div className="smc-card p-4 text-sm text-[#4a4038]">
          {joined
            ? `You're in as ${view.myUsername ?? "you"}! Stay here: your first game opens by itself when the tournament starts.`
            : "Join to play. Games are played right here on the SMC board — no other account needed."}{" "}
          If you don&apos;t make your first move within a minute you lose that game and are not paired any more until you press Rejoin.
        </div>
      )}

      {me?.withdrawn && !me.disqualified && !view.banned && t.status === "RUNNING" && (
        <div className="smc-card flex flex-col gap-3 border-[#e0a43a] p-4 text-sm text-[#7a4a12] sm:flex-row sm:items-center sm:justify-between" data-testid="left-note">
          <p>
            <b>{me.missed ? "You didn't make your first move in time, so you are out of the pairings." : "You left, so you are not being paired."}</b>{" "}
            {t.canRejoin ? `Press Rejoin and you play again from round ${nextRound}.` : "The last round has already started, so there are no more games to join."}
          </p>
          {t.canRejoin && (
            <button type="button" disabled={pending} onClick={joinNow} className="shrink-0 rounded-full bg-[#3a2210] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#5a3a24] disabled:opacity-60" data-testid="rejoin">
              Rejoin
            </button>
          )}
        </div>
      )}
      {joined && t.status === "RUNNING" && !me?.gamePlaying && (
        <WaitingNote me={me!} t={t} left={view.games.filter((g) => g.status === "PLAYING").length} />
      )}

      {showMine && myGameId && !watching && <TournamentGame key={myGameId} gameId={myGameId} onFinished={reload} onPlayer={setPlayer} />}

      {watching && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[#7a6e62]">
              <Eye className="h-4 w-4" /> {view.games.find((g) => g.id === watching)?.status === "PLAYING" ? "Watching a live game" : "Looking at a finished game"}
            </p>
            <button type="button" onClick={() => setWatch(null)} className="smc-control rounded-full px-3 py-1.5 text-xs font-semibold">
              {showMine ? "Back to my game" : "Close"}
            </button>
          </div>
          {me?.gamePlaying && <p className="rounded-lg bg-[#b3261e] px-4 py-2 text-sm font-bold text-white">Your own game is being played now — press “Back to my game”.</p>}
          <TournamentGame key={watching} gameId={watching} onPlayer={setPlayer} />
        </div>
      )}

      {peekGame && <GamePeek key={peekGame.id} g={peekGame} onOpen={openGame} onClose={closePeek} />}
      {player && (
        <PlayerGames
          playerId={player}
          view={view}
          manage={manage}
          isAdmin={isAdmin}
          pending={pending}
          onOpen={openGame}
          onClose={closePlayer}
          onDisqualify={disqualify}
          onRemove={coachRemoves ? remove : undefined}
          onBan={ban}
        />
      )}

      <LivePairings tournamentId={id} games={live} manage={manage} onWatch={openGame} onPlayer={setPlayer} onSetResult={setResult} />

      {podium.length > 0 && celebrate && <Celebration storageKey={celebrateKey} />}
      {podium.length > 0 && (
        <div className="smc-card overflow-hidden bg-gradient-to-b from-[#fffaf0] to-[#fbf3e4] p-4 sm:p-6" data-testid="podium">
          <h2 className="smc-serif text-center text-2xl font-bold text-[#a77a1c] sm:text-3xl">{t.name}</h2>
          <p className="mb-4 text-center text-xs font-semibold uppercase tracking-widest text-[#7a6e62]">Winners</p>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] items-end gap-1 sm:grid-cols-3 sm:gap-6">
            {[podium[1], podium[0], podium[2]].map((p, i) => {
              if (!p) return <div key={i} />;
              const place = p.rank as 1 | 2 | 3;
              const m = MEDALS[place - 1];
              const first = place === 1;
              return (
                <div key={p.id} className={`flex flex-col items-center text-center ${first ? "" : "pb-1"}`} data-testid={`podium-${place}`}>
                  <Trophy place={place} className={`${first ? "w-24 sm:w-36" : "w-16 sm:w-24"} drop-shadow-[0_8px_10px_rgba(90,58,36,0.25)] ${first ? "smc-trophy-pop" : ""}`} />
                  <p className={`mt-1 text-[10px] font-bold uppercase tracking-widest ${m.text}`}>{m.label}</p>
                  <button
                    type="button"
                    onClick={() => setPlayer(p.id)}
                    className={`line-clamp-2 w-full break-words font-bold leading-tight text-[#1a1714] underline-offset-2 hover:underline ${first ? "text-[15px] sm:text-xl" : "text-[13px] sm:text-base"}`}
                    title={`${p.name}'s games`}
                  >
                    {p.name}
                  </button>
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
                      +{shownPoints(p.points)} LB points
                    </p>
                  )}
                  {first && p.chocolate && <ChocolatePoint />}
                </div>
              );
            })}
          </div>
          {bestSmc && (
            <div className="mx-auto mt-5 flex max-w-md items-center gap-3 rounded-2xl border border-[#e0a43a] bg-[#fff8ea] px-4 py-3" data-testid="best-smc">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#8a5230] to-[#4a2a16] text-[#f8d98a]">
                <Medal className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#a77a1c]">Best SMC</p>
                <button type="button" onClick={() => setPlayer(bestSmc.id)} className="block max-w-full truncate text-left text-lg font-bold leading-tight text-[#1a1714] underline-offset-2 hover:underline">
                  {bestSmc.name}
                </button>
                <p className="text-xs text-[#7a6e62]">#{bestSmc.rank} · {scoreText(bestSmc.score)}/{t.rounds}</p>
              </div>
              <ChocolatePoint />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="smc-card overflow-hidden px-2 py-4 sm:p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2 sm:px-0">
            <h2 className="smc-serif text-xl font-bold">Standings</h2>
            {!cls && (
              <div className="flex gap-1" role="group" aria-label="Which players">
                {([["all", "All players"], ["smc", "Best SMC"]] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={category === k}
                    onClick={() => {
                      setCategory(k);
                      setPage(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${category === k ? "bg-[#3a2210] text-white" : "smc-control"}`}
                    data-testid={`category-${k}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {pages > 1 && <Pager page={onPage} pages={pages} total={listed.length} mine={mine >= 0 ? Math.floor(mine / PAGE) : null} onPage={setPage} />}
          {listed.length === 0 ? (
            <p className="px-2 text-sm text-[#7a6e62] sm:px-0">{smcOnly && view.standings.length ? "No students of an SMC batch (below Advanced) have joined yet." : "Nobody has joined yet."}</p>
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
                {(manage || coachRemoves) && <col className={isAdmin ? "w-8 sm:w-[74px]" : coachRemoves ? "w-[52px]" : "w-8"} />}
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
                  {(manage || coachRemoves) && <th />}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((s, idx) => {
                  const medal = t.status === "FINISHED" && s.place >= 1 && s.place <= 3 ? MEDALS[s.place - 1] : null;
                  return (
                    <tr
                      key={s.id}
                      className={`${s.isMe ? "bg-[#fbe8c4]/70" : idx % 2 ? "bg-[#faf5ef]" : ""} ${s.withdrawn || s.disqualified ? "text-[#9a8f84]" : "text-[#1a1714]"}`}
                    >
                      <td className="py-1.5 pl-1 text-xs font-bold text-[#7a6e62]">
                        {medal ? <span className={`inline-block h-4 w-4 rounded-full text-center text-[10px] leading-4 text-white ${medal.dot}`}>{s.place}</span> : s.place || "–"}
                      </td>
                      <td className="truncate py-1.5 pr-1" title={`${s.name} · ${s.rating}${s.performance !== null ? ` · performance ${s.performance}` : ""}`}>
                        <button type="button" onClick={() => setPlayer(s.id)} className="font-semibold underline-offset-2 hover:underline" data-testid="player-name">
                          {s.name}
                        </button>
                        <span className="ml-1 text-[11px] text-[#7a6e62]" data-testid="player-rating">
                          {s.rating} <RatingChange diff={s.ratingDiff} />
                        </span>
                        {s.bestSmc && <span className="ml-1 rounded-full bg-[#fbe8c4] px-1.5 py-px align-middle text-[9px] font-bold text-[#7a4a12]" title="Best SMC player">🏅 Best SMC</span>}
                        {s.role === "TEACHER" && <span className="ml-1 rounded-full bg-[#2a1d14] px-1 py-px align-middle text-[8px] font-bold uppercase text-white">Coach</span>}
                        {s.banned ? (
                          <span className="ml-1 text-[10px] font-bold uppercase text-[#b3261e]">Banned</span>
                        ) : (
                          s.disqualified && <span className="ml-1 text-[10px] font-bold uppercase text-[#b3261e]">DQ</span>
                        )}
                        {s.withdrawn && !s.disqualified && <span className="ml-1 text-[10px] uppercase">left</span>}
                      </td>
                      {Array.from({ length: t.currentRound }, (_, i) => {
                        const r = s.rounds.find((x) => x.round === i + 1);
                        const txt = !r ? "–" : r.result === "W" ? "1" : r.result === "L" ? "0" : r.result === "D" ? "½" : r.result === "BYE" ? "1" : r.result === "HALF" ? "½" : "*";
                        const colour = r?.result === "W" || r?.result === "BYE" ? "text-[#3d7a1e]" : r?.result === "L" ? "text-[#b3261e]" : r?.result === "D" || r?.result === "HALF" ? "text-[#b07a1a]" : "text-[#9a8f84]";
                        // A game (not a bye): a click shows its board.
                        const game = r?.opponent ? view.games.find((g) => g.round === i + 1 && g.black && (g.whiteId === s.id || g.blackId === s.id)) : undefined;
                        return (
                          <td key={i} className={`p-0 text-center font-bold ${colour}`} title={r?.opponent ? `vs ${r.opponent}` : r?.result === "BYE" ? "Bye" : r?.result === "HALF" ? "Late join" : ""}>
                            {game ? (
                              <button type="button" onClick={() => setPeek(game.id)} className={`block w-full rounded py-1.5 hover:bg-[#fbe8c4] ${txt === "*" ? "text-[#b3261e]" : ""}`} aria-label={`Round ${i + 1}: show ${s.name}'s board against ${r!.opponent}`} data-testid="round-cell">
                                {txt}
                              </button>
                            ) : (
                              txt
                            )}
                          </td>
                        );
                      })}
                      <td className="py-1.5 text-right font-black">{scoreText(s.score)}</td>
                      <td className="py-1.5 pr-1 text-right text-xs text-[#7a6e62]">{s.buchholzCut1}</td>
                      <td className="hidden py-1.5 text-right text-xs text-[#7a6e62] sm:table-cell">{s.performance ?? "–"}</td>
                      {t.status === "FINISHED" && <td className="hidden py-1.5 text-right font-semibold text-[#7a4a12] sm:table-cell">{s.points === null ? "" : shownPoints(s.points)}</td>}
                      {coachRemoves && (
                        <td className="whitespace-nowrap py-1.5 pr-1 text-right">
                          {s.role === "STUDENT" && !s.disqualified && (
                            <button type="button" disabled={pending} onClick={() => remove(s.id)} className="text-[10px] font-semibold uppercase text-[#b3261e]" data-testid="coach-remove">
                              Remove
                            </button>
                          )}
                        </td>
                      )}
                      {manage && (
                        <td className="whitespace-nowrap py-1.5 pr-1 text-right">
                          {isAdmin && !s.banned && s.role !== "ADMIN" && (
                            <button type="button" onClick={() => ban(s.id)} className="mr-2 hidden text-[10px] font-bold uppercase text-[#b3261e] sm:inline" title="Ban from all SMC tournaments for cheating">
                              Ban
                            </button>
                          )}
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
            Click a name to see that player&apos;s games, or a result to see that board. The number after a name is the SMC {t.kind === "BLITZ" ? "Blitz" : "Rapid"} rating and what this tournament changed. TB = tie-break (Buchholz Cut 1: opponents&apos; scores minus the lowest), then Buchholz, Sonneborn-Berger and wins. Perf = performance rating.{" "}
            {cls ? "Class tournament: points count in the class leaderboard." : `Students in a batch earn up to ${shownPoints(t.maxPoints)} leaderboard points in proportion to their score. The winner (if a student of a batch) and the Best SMC player (the highest placed student of an active batch, Advanced level not included) each get 1 Chocolate Point.`}
          </p>
        </div>

        <div className="space-y-5">
        <CompletedGames games={view.games} currentRound={t.currentRound} manage={manage} onOpen={openGame} onPlayer={setPlayer} onSetResult={setResult} />
        <TournamentChat
          tournamentId={t.id}
          messages={view.chat}
          canChat={view.canChat}
          canDelete={view.canModerate || manage}
          closed={t.status === "CANCELLED"}
          onChange={reload}
          onPlayer={setPlayer}
        />
        </div>
      </div>
    </div>
  );
}
