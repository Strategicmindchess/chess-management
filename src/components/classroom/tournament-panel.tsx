"use client";

import { useState, useTransition } from "react";
import { Loader2, Play, Swords } from "lucide-react";
import {
  cancelClassSwissAction,
  createClassSwissAction,
  disqualifyClassSwissAction,
  joinClassSwissAction,
  setClassSwissResultAction,
  startClassSwissAction,
} from "@/actions/classroom-actions";
import { TournamentRoom } from "@/components/tournaments/tournament-room";
import { Btn, Card, IdleBoard, type Refresh, type State } from "./ui";

/**
 * The class mini tournament, played here on the SMC board — no Lichess or
 * other account. The coach sets it up, everyone (the coach too, if they like)
 * presses Join under their tournament username, and the coach presses Start.
 */
export function TournamentPanel({ state, refresh }: { state: State; refresh: Refresh }) {
  const manage = state.viewer.canManage;
  const sid = state.session.id;
  const sw = state.swiss;
  const [creating, setCreating] = useState(false);

  if (!sw || (manage && creating)) {
    return manage ? (
      <CreateForm state={state} onDone={() => { setCreating(false); refresh(); }} onCancel={sw ? () => setCreating(false) : undefined} />
    ) : (
      <IdleBoard
        icon={<Swords className="h-10 w-10" />}
        title="No tournament yet"
        text="When your coach sets up a class tournament, a Join button appears here. Games are played right on this board."
      />
    );
  }

  const base = state.viewer.role === "TEACHER" ? "/teacher" : state.viewer.role === "STUDENT" ? "/student" : "/admin";
  const after = async <T extends { ok: boolean; error?: string }>(p: Promise<T>) => {
    const r = await p;
    refresh();
    return r;
  };
  return (
    <TournamentRoom
      key={sw.id}
      id={sw.id}
      base={base}
      isAdmin={false}
      cls={{
        canManage: manage,
        join: () => after(joinClassSwissAction(sid, sw.id)),
        start: () => after(startClassSwissAction(sid, sw.id)),
        cancel: () => after(cancelClassSwissAction(sid, sw.id)),
        setResult: (gameId, result) => after(setClassSwissResultAction(sid, gameId, result)),
        disqualify: (playerId, dq) => after(disqualifyClassSwissAction(sid, playerId, dq)),
        onNew: state.session.status === "OPEN" ? () => setCreating(true) : undefined,
      }}
    />
  );
}

const TIME_CONTROLS = ["3+0", "3+2", "5+0", "10+0"];

function CreateForm({ state, onDone, onCancel }: { state: State; onDone: () => void; onCancel?: () => void }) {
  const [tc, setTc] = useState("3+2");
  const [rounds, setRounds] = useState(3);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const choice = (on: boolean) => `h-11 flex-1 rounded-xl border text-[15px] font-bold ${on ? "border-[#e0a43a] bg-[#fbe8c4]" : "border-[#efe5d7] bg-white"}`;

  return (
    <Card title="Set up a class tournament" icon={<Swords className="h-5 w-5 text-[#c8892a]" />}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#4a4038]">Time control</p>
            <div className="flex gap-2">
              {TIME_CONTROLS.map((x) => (
                <button key={x} type="button" onClick={() => setTc(x)} className={choice(tc === x)}>
                  {x}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#4a4038]">Rounds</p>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((x) => (
                <button key={x} type="button" onClick={() => setRounds(x)} className={choice(rounds === x)}>
                  {x}
                </button>
              ))}
            </div>
          </div>
        </div>
        <ol className="list-decimal space-y-1.5 rounded-2xl bg-[#f8f1e6] py-3 pl-8 pr-4 text-[14px] text-[#4a4038]">
          <li>Set it up — it opens for your class straight away.</li>
          <li>Students press <b>Join</b> here. You can join too and play.</li>
          <li>Press <b>Start tournament</b> when everyone is in.</li>
          <li>Games are played on the SMC board with clocks; pairings are Swiss.</li>
        </ol>
      </div>
      <p className="mt-3 text-[12px] text-[#7a6e62]">
        Everyone plays under their SMC tournament username (chosen once, the first time they join). Results count in the class leaderboard.
      </p>
      {err && <p className="mt-3 text-[13px] font-medium text-[#a1281b]">{err}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn
          tone="gold"
          disabled={pending || state.session.status !== "OPEN"}
          onClick={() =>
            start(async () => {
              setErr(null);
              const res = await createClassSwissAction(state.session.id, { timeControl: tc, rounds });
              if (!res.ok) return setErr(res.error);
              onDone();
            })
          }
          data-testid="setup-tournament"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Set up tournament
        </Btn>
        {onCancel && <Btn tone="ghost" onClick={onCancel}>Cancel</Btn>}
      </div>
    </Card>
  );
}
