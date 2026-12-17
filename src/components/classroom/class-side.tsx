"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, Crown, MessageSquareText, MessageSquareOff, SendHorizontal, Trash2, Trophy } from "lucide-react";
import { deleteChatAction, sendChatAction, setChatEnabledAction } from "@/actions/classroom-actions";
import { LeaderboardPanel } from "./leaderboard-panel";
import { Gem, Modal, type Refresh, type State } from "./ui";

const CROWN = ["#e9a91f", "#a9a39b", "#b9773d"];

/** Top 5 of this class, with "View Full" opening the full leaderboard (awards, stars, batch view). */
export function ClassLeaderboardCard({ state, refresh }: { state: State; refresh: Refresh }) {
  const [full, setFull] = useState(false);
  const rows = state.leaderboard.session;
  const me = state.viewer.studentProfileId;
  const top = rows.slice(0, 5);
  const mineBelow = me ? rows.find((r) => r.studentProfileId === me && !top.includes(r)) : undefined;
  const any = rows.some((r) => r.total !== 0 || r.stars > 0);

  return (
    <section className="smc-card !rounded-[22px] p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[18px] font-bold text-[#1a1714]">
          <Trophy className="h-6 w-6 text-[#e9a91f]" fill="#f6c33b" /> Class Leaderboard
        </h2>
        <button type="button" onClick={() => setFull(true)} className="inline-flex items-center gap-1 text-[14px] font-semibold text-[#a87412] hover:underline">
          View Full <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      {!any ? (
        <p className="rounded-2xl bg-[#f8f3ec] px-4 py-6 text-center text-[14px] text-[#7a6e62]">Points appear here as students solve puzzles.</p>
      ) : (
        <ol className="space-y-1">
          {[...top, ...(mineBelow ? [mineBelow] : [])].map((r, i) => {
            const isMe = r.studentProfileId === me;
            const podium = r.rank <= 3 && r.total > 0;
            return (
              <li
                key={r.studentProfileId}
                className={`flex items-center gap-3 rounded-xl px-2.5 py-2 ${i === 0 && podium ? "bg-[#fbf0d9]" : isMe ? "bg-[#f8f1e6]" : ""} ${mineBelow === r ? "mt-2 border-t border-dashed border-[#e3d8c9] pt-3" : ""}`}
              >
                <span className="flex w-14 shrink-0 items-center gap-1.5">
                  {podium ? <Crown className="h-5 w-5" style={{ color: CROWN[r.rank - 1] }} fill={CROWN[r.rank - 1]} /> : <span className="w-5" />}
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-bold ${
                      podium ? "text-[#1a1714]" : "text-[#4a4038]"
                    }`}
                    style={podium ? { background: `${CROWN[r.rank - 1]}33` } : undefined}
                  >
                    {r.rank}
                  </span>
                </span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#1a1714]">
                  {r.name}{isMe ? " (you)" : ""}
                </span>
                {r.stars > 0 && <span className="text-[12px] font-bold text-[#c8892a]">{r.stars}★</span>}
                <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-[#1a1714]">
                  <Gem className="h-4 w-4" /> {r.total}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <Modal open={full} onClose={() => setFull(false)} title="Class Leaderboard" wide>
        <LeaderboardPanel state={state} refresh={refresh} />
      </Modal>
    </section>
  );
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** Class chat: everyone in the class; the coach can remove messages or pause the chat. */
export function ChatCard({ state, refresh }: { state: State; refresh: Refresh }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const manage = state.viewer.canManage;
  const enabled = state.session.chatEnabled;
  const msgs = state.chat;
  const last = msgs[msgs.length - 1]?.id;

  // Keep the newest message in view (only if the reader is already near the bottom).
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) el.scrollTop = el.scrollHeight;
  }, [last]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    setError(null);
    start(async () => {
      const res = await sendChatAction(state.session.id, t);
      if (!res.ok) return setError(res.error);
      setText("");
      refresh();
      requestAnimationFrame(() => list.current && (list.current.scrollTop = list.current.scrollHeight));
    });
  };

  const canType = state.session.status === "OPEN" && (enabled || manage);
  return (
    <section className="smc-card flex flex-col !rounded-[22px] p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[18px] font-bold text-[#1a1714]">
          <MessageSquareText className="h-6 w-6 text-[#4a4038]" /> Class Chat
        </h2>
        {manage && (
          <button
            type="button"
            onClick={() => start(async () => { await setChatEnabledAction(state.session.id, !enabled); refresh(); })}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold ${enabled ? "bg-[#e8f6ea] text-[#17692f]" : "bg-[#fdecea] text-[#a1281b]"}`}
            aria-pressed={enabled}
          >
            {enabled ? <MessageSquareText className="h-3.5 w-3.5" /> : <MessageSquareOff className="h-3.5 w-3.5" />}
            {enabled ? "Chat on" : "Chat paused"}
          </button>
        )}
      </div>
      <div ref={list} className="max-h-[300px] min-h-[120px] space-y-2 overflow-y-auto overscroll-contain pr-1">
        {msgs.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#7a6e62]">No messages yet. Say hello 👋</p>
        ) : (
          msgs.map((m) => {
            const coach = m.role === "COACH";
            return (
              <div key={m.id} className={`group flex items-start gap-2.5 rounded-2xl px-2.5 py-2 ${coach ? "bg-[#f8f1e6]" : "bg-[#fbf8f3]"}`}>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${coach ? "bg-[#2a1d14] text-white" : "bg-[#f3d9ea] text-[#9b3d79]"}`}
                  aria-hidden="true"
                >
                  {m.name.trim().charAt(0).toUpperCase() || "?"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-[13px] font-bold text-[#1a1714]">
                    <span className="truncate">{coach ? `Coach ${m.name}` : m.name}</span>
                    {coach && <Crown className="h-3.5 w-3.5 shrink-0 text-[#e9a91f]" fill="#f6c33b" />}
                  </p>
                  <p className="break-words text-[14px] text-[#1a1714]">{m.text}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-[11px] text-[#7a6e62]">{timeOf(m.at)}</span>
                  {manage && (
                    <button
                      type="button"
                      aria-label="Remove message"
                      onClick={() => start(async () => { await deleteChatAction(state.session.id, m.id); refresh(); })}
                      className="text-[#b8a58c] hover:text-[#a1281b]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      {canType ? (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder="Type a message…"
            aria-label="Chat message"
            className="h-12 min-w-0 flex-1 rounded-full border border-[#e3d8c9] bg-white px-4 text-[15px] text-[#1a1714] outline-none focus:border-[#d99418]"
          />
          <button
            type="submit"
            disabled={pending || !text.trim()}
            aria-label="Send message"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#f6c33b] text-[#1a1714] shadow-[0_6px_14px_-6px_rgba(200,140,20,0.9)] transition hover:bg-[#f0b520] disabled:opacity-50"
          >
            <SendHorizontal className="h-5 w-5" />
          </button>
        </form>
      ) : (
        <p className="mt-3 rounded-full bg-[#f3ece2] px-4 py-3 text-center text-[13px] text-[#4a4038]">
          {state.session.status !== "OPEN" ? "The class has ended." : "Your coach has paused the chat."}
        </p>
      )}
      {error && <p className="mt-2 text-[12px] font-medium text-[#a1281b]">{error}</p>}
    </section>
  );
}
