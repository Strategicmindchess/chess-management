"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ExternalLink, Flag, Loader2, Play, RefreshCw, Swords, Trophy } from "lucide-react";
import {
  createTournamentAction, finishTournamentAction, retryGameAction, setGameResultAction, startNextRoundAction, syncTournamentAction,
} from "@/actions/classroom-actions";
import { Btn, Card, Chip, Empty, Notice, inputCls, type Refresh, type State } from "./ui";

type T = NonNullable<State["tournament"]>;
type G = T["games"][number];

const statusChip = (g: G) => {
  if (g.result === "bye") return <Chip>Bye</Chip>;
  if (g.result) return <Chip tone="green">{g.result === "1/2-1/2" ? "½–½" : g.result}{g.manual ? " · set by coach" : ""}</Chip>;
  if (g.status === "STARTED") return <Chip tone="live">Playing</Chip>;
  if (g.status === "CREATED") return <Chip tone="gold">Waiting to start</Chip>;
  if (g.status === "ABORTED") return <Chip tone="red">Aborted</Chip>;
  return <Chip tone="red">Not created</Chip>;
};

export function TournamentPanel({ state, refresh }: { state: State; refresh: Refresh }) {
  const t = state.tournament;
  const manage = state.viewer.canManage;
  const sid = state.session.id;
  const [msg, setMsg] = useState<{ tone: "good" | "bad" | "info"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [creating, setCreating] = useState(false);

  const call = (fn: () => Promise<{ ok: boolean; error?: string }>, okText?: string) =>
    start(async () => {
      const res = await fn();
      setMsg(res.ok ? (okText ? { tone: "good", text: okText } : null) : { tone: "bad", text: res.error ?? "Failed." });
      refresh();
    });

  // Results come back from Lichess automatically while games are open.
  const openGames = t?.status === "RUNNING" && t.games.some((g) => g.round === t.currentRound && !g.result && g.lichessGameId);
  const myOpen = t?.games.some((g) => g.mine && g.round === t.currentRound && !g.result);
  const syncing = useRef(false);
  useEffect(() => {
    if (!t || !openGames || (!manage && !myOpen)) return;
    const tick = async () => {
      if (syncing.current || document.hidden) return;
      syncing.current = true;
      const res = await syncTournamentAction(sid, t.id).catch(() => null);
      syncing.current = false;
      if (res?.ok && res.data.error && manage) setMsg({ tone: "info", text: res.data.error });
    };
    tick();
    const timer = setInterval(tick, manage ? 15_000 : 30_000);
    return () => clearInterval(timer);
  }, [t?.id, openGames, manage, myOpen, sid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!t || (manage && creating)) {
    return manage ? <CreateForm state={state} onDone={() => { setCreating(false); refresh(); }} onCancel={t ? () => setCreating(false) : undefined} /> : <NoTournament />;
  }

  const round = t.games.filter((g) => g.round === t.currentRound);
  const myGame = round.find((g) => g.mine);
  const finished = t.status === "FINISHED";

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_380px] xl:gap-6">
      <div className="space-y-4">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

        {!manage && myGame && !finished && (
          <Card title="Your game" icon={<Swords className="h-5 w-5 text-[#c8892a]" />}>
            {myGame.result === "bye" ? (
              <Notice tone="info">You have a bye this round — that counts as a win. Relax and watch the others!</Notice>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[16px] font-bold text-[#1a1714]">
                    {myGame.white} <span className="text-[#7a6e62]">vs</span> {myGame.black}
                  </p>
                  <p className="text-[13px] text-[#4a4038]">Round {myGame.round} · {t.timeControl} · on Lichess</p>
                </div>
                <div className="flex items-center gap-2">
                  {statusChip(myGame)}
                  {myGame.playUrl && !myGame.result && (
                    <a href={myGame.playUrl} target="_blank" rel="noopener noreferrer" className="smc-btn-gold inline-flex min-h-11 items-center gap-2 px-5 text-[15px] font-bold">
                      <Play className="h-4 w-4" /> Play on Lichess
                    </a>
                  )}
                </div>
              </div>
            )}
            {myGame.error && !myGame.result && <p className="mt-2 text-[13px] text-[#7a6e62]">{myGame.error}</p>}
            {!myGame.result && myGame.playUrl && (
              <p className="mt-3 text-[12px] text-[#7a6e62]">Open the link while signed in to your linked Lichess account — only you and your opponent can join. Your result appears here automatically.</p>
            )}
          </Card>
        )}

        <Card
          title={finished ? "Tournament finished" : `Round ${t.currentRound} of ${t.rounds}`}
          icon={<Trophy className="h-5 w-5 text-[#c8892a]" />}
          right={<Chip tone="gold">{t.timeControl}</Chip>}
        >
          <ul className="divide-y divide-[#efe5d7]">
            {round.map((g) => (
              <li key={g.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-[#1a1714]">
                    <span className="mr-2 text-[12px] font-bold text-[#7a6e62]">B{g.board}</span>
                    {g.white} <span className="text-[#7a6e62]">{g.black ? "vs" : ""}</span> {g.black ?? ""}
                  </p>
                  {manage && g.error && !g.result && <p className="text-[12px] text-[#a1281b]">{g.error}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {statusChip(g)}
                  {g.watchUrl && (
                    <a href={g.watchUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#a87412] hover:underline">
                      {g.result ? "View game" : "Watch"} <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {manage && !g.result && g.black && (
                    <>
                      {(g.status === "ERROR" || g.status === "ABORTED") && (
                        <Btn className="!min-h-8 !px-3 text-[13px]" disabled={pending} onClick={() => call(() => retryGameAction(sid, g.id), "New Lichess game created.")}>
                          Recreate game
                        </Btn>
                      )}
                      <select
                        aria-label={`Enter result for board ${g.board}`}
                        defaultValue=""
                        disabled={pending}
                        onChange={(e) => e.target.value && call(() => setGameResultAction(sid, g.id, e.target.value), "Result saved.")}
                        className="h-8 rounded-full border border-[#dccfbd] bg-white px-2 text-[13px] font-semibold text-[#1a1714]"
                      >
                        <option value="">Enter result…</option>
                        <option value="1-0">1–0 ({g.white} won)</option>
                        <option value="0-1">0–1 ({g.black} won)</option>
                        <option value="1/2-1/2">½–½ draw</option>
                      </select>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {manage && !finished && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-[#efe5d7] pt-3">
              <Btn disabled={pending} onClick={() => call(async () => {
                const res = await syncTournamentAction(sid, t.id);
                return res.ok && res.data.error ? { ok: false, error: res.data.error } : res;
              }, "Checked Lichess for results.")}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Check results now
              </Btn>
              {t.currentRound < t.rounds && (
                <Btn tone="gold" disabled={pending || !t.roundComplete} onClick={() => call(() => startNextRoundAction(sid, t.id), `Round ${t.currentRound + 1} paired — games created on Lichess.`)}>
                  Start round {t.currentRound + 1}
                </Btn>
              )}
              <Btn tone={t.currentRound >= t.rounds ? "gold" : "outline"} disabled={pending || !t.roundComplete} onClick={() => call(() => finishTournamentAction(sid, t.id), "Tournament finished — results saved.")}>
                <Flag className="h-4 w-4" /> Finish tournament
              </Btn>
            </div>
          )}
          {manage && finished && state.session.status === "OPEN" && (
            <div className="mt-3 border-t border-[#efe5d7] pt-3">
              <Btn tone="gold" onClick={() => setCreating(true)}>New tournament</Btn>
            </div>
          )}
        </Card>

        {t.currentRound > 1 && (
          <Card title="Earlier rounds">
            <ul className="space-y-1 text-[14px]">
              {t.games.filter((g) => g.round < t.currentRound).map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#1a1714]">R{g.round} · {g.white}{g.black ? ` vs ${g.black}` : ""}</span>
                  <span className="flex items-center gap-2">
                    {statusChip(g)}
                    {g.watchUrl && g.result && (
                      <a href={g.watchUrl} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-[#a87412] hover:underline">PGN</a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <Card title="Standings">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-left text-[12px] text-[#7a6e62]">
              <th className="py-1 pr-2">#</th><th className="py-1">Player</th><th className="py-1 text-right">Pts</th><th className="py-1 pl-2 text-right">TB</th>
            </tr>
          </thead>
          <tbody>
            {t.standings.map((s) => (
              <tr key={s.playerId} className={`border-t border-[#efe5d7] ${s.playerId === t.myPlayerId ? "bg-[#fbe8c4]/50" : ""}`}>
                <td className="py-2 pr-2 font-bold text-[#7a6e62]">{s.rank}</td>
                <td className="py-2 font-semibold text-[#1a1714]">{s.name}</td>
                <td className="py-2 text-right font-bold text-[#1a1714]">{s.score}</td>
                <td className="py-2 pl-2 text-right text-[#7a6e62]">{s.buchholz}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-[#7a6e62]">TB = Buchholz (sum of opponents&apos; points). Win 1, draw ½, bye 1.</p>
      </Card>
    </div>
  );
}

function NoTournament() {
  return <Empty icon={<Swords className="h-10 w-10" />} title="No tournament yet" text="When your coach starts a mini tournament, your Lichess game link appears here. Make sure your Lichess username is linked in your profile." />;
}

function CreateForm({ state, onDone, onCancel }: { state: State; onDone: () => void; onCancel?: () => void }) {
  const students = state.students ?? [];
  const [tc, setTc] = useState("3+2");
  const [rounds, setRounds] = useState(3);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(students.filter((s) => s.lichess && s.present).map((s) => s.studentProfileId)));
  const [coachPlays, setCoachPlays] = useState(false);
  const [coachLichess, setCoachLichess] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const count = chosen.size + (coachPlays ? 1 : 0);

  const toggle = (id: string) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Card title="Start a mini tournament" icon={<Swords className="h-5 w-5 text-[#c8892a]" />}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#4a4038]">Time control</p>
            <div className="flex gap-2">
              {["3+0", "3+2", "5+0"].map((x) => (
                <button key={x} type="button" onClick={() => setTc(x)} className={`h-10 flex-1 rounded-xl border text-[15px] font-bold ${tc === x ? "border-[#e0a43a] bg-[#fbe8c4]" : "border-[#efe5d7] bg-white"}`}>
                  {x}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#4a4038]">Rounds</p>
            <div className="flex gap-2">
              {[1, 2, 3].map((x) => (
                <button key={x} type="button" onClick={() => setRounds(x)} className={`h-10 flex-1 rounded-xl border text-[15px] font-bold ${rounds === x ? "border-[#e0a43a] bg-[#fbe8c4]" : "border-[#efe5d7] bg-white"}`}>
                  {x}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-start gap-2 text-[14px] text-[#1a1714]">
            <input type="checkbox" checked={coachPlays} onChange={(e) => setCoachPlays(e.target.checked)} className="mt-1 h-4 w-4 accent-[#c8892a]" />
            <span>
              <b>I&apos;ll play too</b>
              <span className="block text-[12px] text-[#7a6e62]">Join as a normal player — handy when the number of students is odd (otherwise one student gets a bye each round).</span>
            </span>
          </label>
          {coachPlays && (
            <input value={coachLichess} onChange={(e) => setCoachLichess(e.target.value)} placeholder="Your Lichess username" className={inputCls} aria-label="Your Lichess username" />
          )}
          <p className="text-[13px] text-[#4a4038]">
            {count} player{count === 1 ? "" : "s"}{count % 2 === 1 && count > 1 ? " · one bye per round" : ""}. Games are created on Lichess and results sync back automatically.
          </p>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-[13px] font-semibold text-[#4a4038]">Players</p>
            <button type="button" className="text-[12px] font-semibold text-[#a87412]" onClick={() => setChosen(new Set(students.filter((s) => s.lichess).map((s) => s.studentProfileId)))}>
              Select all with Lichess
            </button>
          </div>
          <ul className="max-h-[320px] space-y-1 overflow-y-auto rounded-xl border border-[#efe5d7] bg-white p-2">
            {students.map((s) => (
              <li key={s.studentProfileId}>
                <label className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[14px] ${s.lichess ? "cursor-pointer hover:bg-[#f8f1e6]" : "opacity-60"}`}>
                  <input type="checkbox" disabled={!s.lichess} checked={chosen.has(s.studentProfileId)} onChange={() => toggle(s.studentProfileId)} className="h-4 w-4 accent-[#c8892a]" />
                  <span className={`h-2 w-2 shrink-0 rounded-full ${s.present ? "bg-[#16a34a]" : "bg-[#d6cbbd]"}`} title={s.present ? "In the classroom" : "Not connected"} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-[#1a1714]">{s.name}</span>
                  <span className="shrink-0 text-[12px] text-[#7a6e62]">{s.lichess ?? "no Lichess linked"}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {err && <p className="mt-3 text-[13px] font-medium text-[#a1281b]">{err}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn
          tone="gold"
          disabled={pending || count < 2 || state.session.status !== "OPEN"}
          onClick={() =>
            start(async () => {
              setErr(null);
              const res = await createTournamentAction(state.session.id, { timeControl: tc, rounds, studentProfileIds: [...chosen], coachPlays, coachLichess });
              if (!res.ok) return setErr(res.error);
              onDone();
            })
          }
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Create & pair round 1
        </Btn>
        {onCancel && <Btn tone="ghost" onClick={onCancel}>Cancel</Btn>}
      </div>
    </Card>
  );
}
