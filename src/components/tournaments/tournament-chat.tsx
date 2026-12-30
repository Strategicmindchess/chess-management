"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { MessageCircle, Send, Trash2 } from "lucide-react";
import { deleteTournamentChatAction, postTournamentChatAction } from "@/actions/tournament-actions";

export type ChatMessage = { id: string; name: string; role: string; text: string; at: string; mine: boolean; playerId: string | null };

const MAX = 200;
const timeIST = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** The tournament chat: players who joined (and admins) write, everyone watching reads. */
export function TournamentChat({
  tournamentId,
  messages,
  canChat,
  canDelete,
  closed,
  onChange,
  onPlayer,
}: {
  tournamentId: string;
  messages: ChatMessage[];
  canChat: boolean;
  /** Admins and coaches may delete messages. */
  canDelete: boolean;
  /** Cancelled tournaments take no new messages. */
  closed: boolean;
  onChange: () => void;
  /** A player's name was clicked. */
  onPlayer?: (playerId: string) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastId = messages[messages.length - 1]?.id;

  // Follow new messages, but only if the reader is already at the bottom
  // (scrolls the chat box itself, never the page).
  useEffect(() => {
    const el = box.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const send = () => {
    const msg = text.trim();
    if (!msg || pending) return;
    start(async () => {
      const r = await postTournamentChatAction(tournamentId, msg);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setText("");
      setError(null);
      atBottom.current = true;
      onChange();
    });
  };

  const remove = (id: string) =>
    start(async () => {
      const r = await deleteTournamentChatAction(id);
      if (!r.ok) setError(r.error);
      onChange();
    });

  return (
    <div className="smc-card flex flex-col p-4 sm:p-5" data-testid="tournament-chat">
      <h2 className="smc-serif mb-3 flex items-center gap-2 text-xl font-bold">
        <MessageCircle className="h-5 w-5 text-[#a0692a]" /> Chat
      </h2>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="h-56 space-y-1.5 overflow-y-auto overscroll-contain rounded-xl bg-[#faf5ef] p-2.5 text-sm sm:h-64"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <p className="pt-16 text-center text-xs text-[#9a8f84]">No messages yet. Say good luck to everyone! 👋</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`group flex items-start gap-1.5 ${m.mine ? "rounded-lg bg-[#fbe8c4]/70 px-1.5 py-0.5" : "px-1.5 py-0.5"}`}>
              <p className="min-w-0 flex-1 break-words leading-snug">
                <button
                  type="button"
                  disabled={!m.playerId || !onPlayer}
                  onClick={() => m.playerId && onPlayer?.(m.playerId)}
                  className={`mr-1 font-bold underline-offset-2 enabled:hover:underline ${m.role === "TEACHER" || m.role === "ADMIN" ? "text-[#7a4a12]" : "text-[#3a2210]"}`}
                >
                  {m.name}
                </button>{" "}
                {(m.role === "TEACHER" || m.role === "ADMIN") && (
                  <span className="mr-1 rounded-full bg-[#2a1d14] px-1.5 py-px align-middle text-[8px] font-bold uppercase text-white">{m.role === "ADMIN" ? "SMC" : "Coach"}</span>
                )}
                <span className="text-[#2a211b]">{m.text}</span>
              </p>
              <span className="shrink-0 pt-0.5 text-[10px] text-[#9a8f84]">{timeIST(m.at)}</span>
              {canDelete && (
                <button type="button" onClick={() => remove(m.id)} className="shrink-0 pt-0.5 text-[#b3261e] opacity-60 hover:opacity-100" aria-label="Delete message" title="Delete message">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-[#b3261e]">{error}</p>}
      {closed ? (
        <p className="mt-2 text-xs text-[#7a6e62]">The chat is closed.</p>
      ) : canChat ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX))}
            placeholder="Message everyone…"
            maxLength={MAX}
            className="smc-control h-10 min-w-0 flex-1 rounded-full px-4 text-sm"
            aria-label="Chat message"
            data-testid="chat-input"
          />
          <button
            type="submit"
            disabled={pending || !text.trim()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#3a2210] text-white disabled:opacity-40"
            aria-label="Send"
            data-testid="chat-send"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <p className="mt-2 text-xs text-[#7a6e62]">Join the tournament to chat with the players.</p>
      )}
    </div>
  );
}
