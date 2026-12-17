"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Chess } from "chess.js";
import type { Key, Piece, Role as PieceRole } from "chessground/types";
import {
  CheckCircle2, ChevronLeft, ChevronRight, Clock, Eraser, Eye, FlipVertical2, HelpCircle, Lightbulb, Lock, Plus, Puzzle, RotateCcw, Send,
  Settings2, Trash2, Undo2, Upload, X, XCircle,
} from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "@/components/puzzles/puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";
import { publishPositionAction, submitLiveAnswerAction, takeHintAction, updatePositionAction, updateScoringAction } from "@/actions/classroom-actions";
import { Btn, Card, Notice, PointsChip, TimerChip, destsOf, inputCls, tryMove, turnColor, uciParts, useCountdown, type Refresh, type State } from "./ui";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const THEMES = ["Calculation", "Tactics", "Checkmate", "Fork", "Pin", "Skewer", "Discovered attack", "Sacrifice", "Defence", "Endgame", "Opening", "Middlegame", "Promotion"];

export type ImportRequest = { kind: "pgn" | "fen"; n: number } | null;

const timeLabel = (s: number) => (s === 0 ? "No timer" : s < 60 ? `${s} sec` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min`);

// ─── Shared frame (mockup layout) ───────────────────────────────────────────

function Frame({ head, board, side, below }: { head: ReactNode; board: ReactNode; side: ReactNode; below?: ReactNode }) {
  return (
    <section className="smc-card !rounded-[22px] p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">{head}</div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(200px,230px)] md:items-start lg:gap-5">
        <div className="mx-auto w-full max-w-[600px]">{board}</div>
        <div className="flex flex-col gap-3">{side}</div>
      </div>
      {below}
    </section>
  );
}

function Title({ seq, theme, label }: { seq: number | null; theme: string | null; label?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-full bg-[#f8f1e6] px-3 py-2 sm:px-4">
      <Puzzle className="h-5 w-5 shrink-0 text-[#a87412]" />
      <span className="truncate text-[15px] font-bold text-[#1a1714] sm:text-[17px]">{label ?? (seq ? `Class Puzzle ${seq}` : "Class Puzzle")}</span>
      {theme && (
        <>
          <span className="h-5 w-px shrink-0 bg-[#d8c8b2]" />
          <span className="truncate text-[14px] font-semibold text-[#1a1714] sm:text-[16px]">Theme: {theme}</span>
        </>
      )}
    </div>
  );
}

function ToPlay({ fen, text }: { fen: string | null; text: string }) {
  const white = !fen || fen.split(" ")[1] !== "b";
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-[#2a1d14] px-4 py-3 text-white shadow-[0_10px_24px_-14px_rgba(26,23,20,0.9)]">
      <span className={`text-[30px] leading-none ${white ? "text-white" : "text-[#d9c7ad]"}`} aria-hidden="true">{white ? "♙" : "♟"}</span>
      <span className="min-w-0">
        <span className="block text-[16px] font-bold leading-tight">{fen ? `${white ? "White" : "Black"} to play` : "Waiting…"}</span>
        <span className="block text-[12px] text-white/75">{text}</span>
      </span>
    </div>
  );
}

const bigGold =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#f6c33b] px-4 text-[16px] font-bold text-[#1a1714] shadow-[0_8px_18px_-10px_rgba(200,140,20,0.9)] transition hover:bg-[#f0b520] disabled:cursor-not-allowed disabled:opacity-50";
const bigWhite =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#e3d8c9] bg-white px-4 text-[15px] font-semibold text-[#1a1714] transition hover:bg-[#f8f1e6] disabled:cursor-not-allowed disabled:opacity-50";

// ─── Student ────────────────────────────────────────────────────────────────

export function LiveBoardStudent({ state, refresh }: { state: State; refresh: Refresh }) {
  const live = state.live;
  const board = useRef<PuzzleBoardHandle>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const game = useRef<Chess | null>(null);
  const [line, setLine] = useState<string[]>([]);
  const [sans, setSans] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [askHint, setAskHint] = useState(false);
  const [pending, start] = useTransition();
  const positionId = live?.id;
  const left = useCountdown(live?.status === "LIVE" ? live.endsAt : null, state.serverNow);
  const timeUp = Boolean(live?.endsAt) && live?.status === "LIVE" && left <= 0;
  const solved = Boolean(live?.mine?.correct);
  const open = Boolean(live) && live!.status === "LIVE" && !timeUp && state.session.status === "OPEN";
  const locked = !open || solved;
  const tries = live?.mine?.attempts ?? 0;

  const draw = useCallback(
    (lastUci?: string) => {
      const c = game.current;
      if (!c || !live) return;
      board.current?.set({
        fen: c.fen(),
        orientation: live.orientation,
        turnColor: turnColor(c),
        movableColor: locked ? undefined : turnColor(c),
        dests: locked ? new Map() : destsOf(c),
        lastMove: lastUci ? [lastUci.slice(0, 2) as Key, lastUci.slice(2, 4) as Key] : undefined,
        check: c.inCheck(),
        shapes:
          live.solutionShown && live.answers?.[0]?.line[0] && lastUci === undefined
            ? [{ orig: live.answers[0].line[0].slice(0, 2) as Key, dest: live.answers[0].line[0].slice(2, 4) as Key, brush: "green" }]
            : [],
      });
    },
    [live, locked],
  );

  const reset = useCallback(() => {
    if (!live) return;
    game.current = new Chess(live.fen);
    setLine([]);
    setSans([]);
    draw();
  }, [live, draw]);

  // New position from the coach: start over.
  useEffect(() => {
    if (!live) return;
    game.current = new Chess(live.fen);
    setLine([]);
    setSans([]);
    setError(null);
    setAskHint(false);
    draw();
    // Bring the new position on screen (phones: the board can sit below the fold).
    const r = wrap.current?.getBoundingClientRect();
    if (live.status === "LIVE" && !live.mine?.correct && r && (r.top < 0 || r.bottom > window.innerHeight)) {
      wrap.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the position itself changes
  }, [positionId]);

  // Lock/unlock or reveal without losing the moves already played.
  useEffect(() => draw(line[line.length - 1]), [locked, live?.solutionShown]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = (from: Key, to: Key) => {
    const c = game.current;
    if (!c || locked) return;
    const uci = tryMove(c, from, to);
    if (!uci) return draw(line[line.length - 1]);
    setLine((l) => [...l, uci]);
    setSans((s) => [...s, c.history().slice(-1)[0]]);
    setError(null);
    draw(uci);
  };

  const undo = () => {
    const c = game.current;
    if (!c || line.length === 0) return;
    c.undo();
    setLine((l) => l.slice(0, -1));
    setSans((s) => s.slice(0, -1));
    draw(line[line.length - 2]);
  };
  const submit = () => {
    if (!live || line.length === 0) return;
    setError(null);
    start(async () => {
      const res = await submitLiveAnswerAction(state.session.id, live.id, line, tries);
      if (!res.ok) setError(res.error);
      else if (!res.data.correct) reset(); // wrong: back to the start for another try
      refresh();
    });
  };
  const hint = () => {
    if (!live) return;
    start(async () => {
      const res = await takeHintAction(state.session.id, live.id);
      if (!res.ok) setError(res.error);
      setAskHint(false);
      refresh();
    });
  };

  const mine = live?.mine;
  const status = !live ? null : solved ? (
    <Notice tone="good">
      <p className="flex items-center gap-2 text-[16px] font-bold"><CheckCircle2 className="h-5 w-5" /> Correct!</p>
      <p className="mt-1">
        <b>{mine!.san}</b> · {mine!.points >= 0 ? "+" : ""}{mine!.points} {Math.abs(mine!.points) === 1 ? "pt" : "pts"}
        {mine!.attempts > 1 ? ` (try ${mine!.attempts})` : ""}{mine!.firstCorrect ? " · first correct bonus!" : ""}
      </p>
    </Notice>
  ) : mine && mine.attempts > 0 ? (
    <Notice tone="bad">
      <p className="flex items-center gap-2 text-[16px] font-bold"><XCircle className="h-5 w-5" /> Not quite</p>
      <p className="mt-1">
        <b>{mine.san}</b> isn&apos;t it.{" "}
        {open ? <>Try again — a correct answer now earns <b>{mine.nextPoints} {mine.nextPoints === 1 ? "pt" : "pts"}</b>{mine.hintUsed ? " (after the hint)" : ""}.</> : "Answers are closed."}
      </p>
    </Notice>
  ) : !open ? (
    <Notice tone="info">{timeUp ? "Time's up — answers are closed." : "Answers are closed for this puzzle."}</Notice>
  ) : null;

  return (
    <div ref={wrap} className="scroll-mt-4">
      <Frame
        head={
          <>
            <Title seq={live?.seq ?? null} theme={live?.theme ?? null} />
            {live && (
              <div className="flex items-center gap-2">
                <TimerChip endsAt={live.endsAt} serverNow={state.serverNow} closed={live.status !== "LIVE"} />
                <PointsChip points={live.points.correct} />
              </div>
            )}
          </>
        }
        board={
          <div className="relative">
            <PuzzleBoard ref={board} onMove={onMove} />
            {!live && (
              <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-[#fdfaf5]/85 px-6 text-center">
                <Puzzle className="mb-2 h-10 w-10 text-[#c9b597]" />
                <p className="smc-serif text-[20px] font-bold text-[#1a1714]">Waiting for your coach</p>
                <p className="mt-1 max-w-xs text-[14px] text-[#7a6e62]">The next puzzle appears here the moment your coach publishes it.</p>
              </div>
            )}
          </div>
        }
        side={
          <>
            <ToPlay fen={live?.fen ?? null} text={solved ? "Well done!" : "Find the best move."} />
            {status}
            {live && open && !solved && (
              <>
                {sans.length > 0 && <p className="rounded-xl bg-[#f8f1e6] px-3 py-2 text-[15px] font-bold text-[#1a1714]">{sans.join(" ")}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <Btn onClick={undo} disabled={line.length === 0 || pending} aria-label="Undo last move"><Undo2 className="h-4 w-4" /> Undo</Btn>
                  <Btn onClick={reset} disabled={line.length === 0 || pending}><RotateCcw className="h-4 w-4" /> Reset</Btn>
                </div>
                <button type="button" className={bigGold} onClick={submit} disabled={line.length === 0 || pending}>
                  <Send className="h-5 w-5" /> {pending ? "Checking…" : tries > 0 ? "Try again" : "Submit answer"}
                </button>
              </>
            )}
            {live && open && !solved && live.hasHint && !live.hint && (
              askHint ? (
                <div className="rounded-2xl border border-[#e3d8c9] bg-white p-3 text-[14px]">
                  <p className="font-semibold text-[#1a1714]">Take the hint? It costs {live.points.hint} pts.</p>
                  <div className="mt-2 flex gap-2">
                    <Btn tone="dark" onClick={hint} disabled={pending}>Yes, show it</Btn>
                    <Btn tone="ghost" onClick={() => setAskHint(false)}>No</Btn>
                  </div>
                </div>
              ) : (
                <button type="button" className={bigWhite} onClick={() => setAskHint(true)}>
                  <HelpCircle className="h-5 w-5" /> Hint (−{live.points.hint} pts)
                </button>
              )
            )}
            {live?.hint && (
              <Notice tone="info">
                <span className="flex items-start gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#c8892a]" /><span><b>Hint:</b> {live.hint}</span></span>
              </Notice>
            )}
            {error && <p className="text-[13px] font-medium text-[#a1281b]">{error}</p>}
            {live && (
              <p className="text-[12px] leading-relaxed text-[#7a6e62]">
                1st try {live.points.correct} pts · 2nd try {Math.round(live.points.correct / 2)} · 3rd+ {Math.round(live.points.correct / 4)}
                {live.points.firstBonus ? ` · +${live.points.firstBonus} for the first to solve it first time` : ""}
              </p>
            )}
            <BoardThemePicker />
          </>
        }
        below={
          live?.solutionShown && live.answers ? (
            <div className="mt-4">
              <Card title="Solution" icon={<Eye className="h-5 w-5 text-[#17692f]" />}>
                <ul className="space-y-1 text-[15px] font-semibold text-[#17692f]">
                  {live.answers.map((a, i) => <li key={i}>{a.san}</li>)}
                </ul>
              </Card>
            </div>
          ) : null
        }
      />
    </div>
  );
}

// ─── Coach ──────────────────────────────────────────────────────────────────

type Mode = "edit" | "record";
const PIECES: { role: PieceRole; label: string }[] = [
  { role: "king", label: "K" }, { role: "queen", label: "Q" }, { role: "rook", label: "R" },
  { role: "bishop", label: "B" }, { role: "knight", label: "N" }, { role: "pawn", label: "P" },
];
const GLYPH: Record<string, string> = { king: "♚", queen: "♛", rook: "♜", bishop: "♝", knight: "♞", pawn: "♟" };

/** The position after playing a line (for the side-to-move card while recording). */
function fenAfter(fen: string, line: string[]) {
  try {
    const c = new Chess(fen);
    for (const m of line) c.move(uciParts(m));
    return c.fen();
  } catch {
    return fen;
  }
}

/** Castling rights that still make sense for where the kings and rooks stand. */
function castlingFor(placement: string) {
  const rows = placement.split("/");
  const at = (rank: number, file: number) => {
    let col = 0;
    for (const ch of rows[8 - rank] ?? "") {
      if (/\d/.test(ch)) col += Number(ch);
      else {
        if (col === file) return ch;
        col++;
      }
    }
    return "";
  };
  let s = "";
  if (at(1, 4) === "K" && at(1, 7) === "R") s += "K";
  if (at(1, 4) === "K" && at(1, 0) === "R") s += "Q";
  if (at(8, 4) === "k" && at(8, 7) === "r") s += "k";
  if (at(8, 4) === "k" && at(8, 0) === "r") s += "q";
  return s || "-";
}

export function LiveBoardCoach({ state, refresh, importRequest }: { state: State; refresh: Refresh; importRequest?: ImportRequest }) {
  const live = state.live;
  const sid = state.session.id;
  const isOpen = state.session.status === "OPEN";
  const board = useRef<PuzzleBoardHandle>(null);
  const [composing, setComposing] = useState(false);
  const [mode, setMode] = useState<Mode>("edit");
  const [placement, setPlacement] = useState(START_FEN.split(" ")[0]);
  const [turn, setTurn] = useState<"w" | "b">("w");
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [tool, setTool] = useState<{ color: "white" | "black"; role: PieceRole } | "trash" | null>(null);
  const [answers, setAnswers] = useState<{ line: string[]; san: string }[]>([]);
  const [recorded, setRecorded] = useState<{ line: string[]; sans: string[] }>({ line: [], sans: [] });
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const [theme, setTheme] = useState("");
  const [timeSec, setTimeSec] = useState(state.session.scoring.timeSec);
  const [fenInput, setFenInput] = useState("");
  const [pgnInput, setPgnInput] = useState("");
  const [pgnFens, setPgnFens] = useState<string[] | null>(null);
  const [pgnIndex, setPgnIndex] = useState(0);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const recorder = useRef<Chess | null>(null);
  const setupRef = useRef<HTMLDivElement>(null);
  const fenRef = useRef<HTMLInputElement>(null);
  const pgnRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const left = useCountdown(live?.status === "LIVE" ? live.endsAt : null, state.serverNow);
  const timeUp = Boolean(live?.endsAt) && live?.status === "LIVE" && left <= 0;

  const fullFen = `${placement} ${turn} ${castlingFor(placement)} - 0 1`;

  /** Pull the piece layout back from the board after drags in edit mode. */
  const syncFromBoard = useCallback(() => {
    const api = board.current?.api();
    if (api) setPlacement(api.getFen());
  }, []);

  // "Upload PGN" / "FEN" in the classroom header open the composer there.
  useEffect(() => {
    if (!importRequest) return;
    setComposing(true);
    setMode("edit");
    setTimeout(() => {
      setupRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      (importRequest.kind === "pgn" ? pgnRef.current : fenRef.current)?.focus({ preventScroll: true });
    }, 60);
  }, [importRequest]);

  // Draw the board for the current mode.
  useEffect(() => {
    const api = board.current?.api();
    if (!api) return;
    if (!composing) {
      if (!live) {
        api.set({ fen: "8/8/8/8/8/8/8/8", movable: { color: undefined, free: false, dests: new Map() }, lastMove: undefined, draggable: { deleteOnDropOff: false }, events: { change: undefined } });
        api.setAutoShapes([]);
        return;
      }
      const c = new Chess(live.fen);
      api.set({
        fen: live.fen,
        orientation: live.orientation,
        turnColor: turnColor(c),
        movable: { color: undefined, free: false, dests: new Map() },
        lastMove: undefined,
        draggable: { deleteOnDropOff: false },
        events: { change: undefined },
      });
      api.setAutoShapes(
        live.answers?.[0]?.line[0]
          ? [{ orig: live.answers[0].line[0].slice(0, 2) as Key, dest: live.answers[0].line[0].slice(2, 4) as Key, brush: "green" }]
          : [],
      );
      return;
    }
    api.setAutoShapes([]);
    if (mode === "edit") {
      api.set({
        fen: placement,
        orientation,
        turnColor: turn === "w" ? "white" : "black",
        lastMove: undefined,
        check: false,
        movable: { free: true, color: "both", dests: undefined, showDests: false },
        draggable: { deleteOnDropOff: true },
        events: { change: syncFromBoard },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composing, mode, live?.id, live?.solutionShown, orientation]);

  // Placing pieces by tapping: pick a piece below, then tap squares.
  const onSelect = (key: Key) => {
    if (!composing || mode !== "edit" || !tool) return;
    const api = board.current?.api();
    if (!api) return;
    const pieces = new Map<Key, Piece | undefined>([[key, tool === "trash" ? undefined : { role: tool.role, color: tool.color }]]);
    api.setPieces(pieces);
    setPlacement(api.getFen());
  };

  const loadPlacement = (p: string, t: "w" | "b") => {
    setPlacement(p);
    setTurn(t);
    board.current?.api()?.set({ fen: p, turnColor: t === "w" ? "white" : "black", lastMove: undefined });
  };

  const startRecording = () => {
    syncFromBoard();
    const fen = `${board.current?.api()?.getFen() ?? placement} ${turn} ${castlingFor(board.current?.api()?.getFen() ?? placement)} - 0 1`;
    let c: Chess;
    try {
      c = new Chess(fen);
    } catch (e) {
      setMsg({ tone: "bad", text: `Fix the position first: ${e instanceof Error ? e.message.replace(/^Invalid FEN: /i, "") : "invalid position"}` });
      return;
    }
    setMsg(null);
    recorder.current = c;
    setRecorded({ line: [], sans: [] });
    setMode("record");
    drawRecorder();
  };
  const drawRecorder = (last?: string) => {
    const c = recorder.current;
    const api = board.current?.api();
    if (!c || !api) return;
    api.set({
      fen: c.fen(),
      orientation,
      turnColor: turnColor(c),
      lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined,
      check: c.inCheck() ? turnColor(c) : false,
      movable: { free: false, color: turnColor(c), dests: destsOf(c), showDests: true },
      draggable: { deleteOnDropOff: false },
      events: { change: undefined },
    });
  };
  const onMove = (from: Key, to: Key) => {
    if (!composing || mode !== "record" || !recorder.current) return;
    const uci = tryMove(recorder.current, from, to);
    if (uci) setRecorded((r) => ({ line: [...r.line, uci], sans: [...r.sans, recorder.current!.history().slice(-1)[0]] }));
    drawRecorder(uci ?? recorded.line[recorded.line.length - 1]);
  };
  const undoRecorded = () => {
    if (!recorder.current || recorded.line.length === 0) return;
    recorder.current.undo();
    setRecorded((r) => ({ line: r.line.slice(0, -1), sans: r.sans.slice(0, -1) }));
    drawRecorder(recorded.line[recorded.line.length - 2]);
  };
  const addRecorded = () => {
    if (recorded.line.length === 0) return;
    setAnswers((a) => [...a, { line: recorded.line, san: recorded.sans.join(" ") }]);
    recorder.current = new Chess(fullFen);
    setRecorded({ line: [], sans: [] });
    drawRecorder();
  };
  const addTyped = () => {
    let c: Chess;
    try {
      c = new Chess(fullFen);
    } catch {
      setMsg({ tone: "bad", text: "Fix the position first." });
      return;
    }
    const tokens = typed.replace(/\d+\.(\.\.)?/g, " ").split(/[\s,]+/).filter(Boolean);
    const line: string[] = [];
    const out: string[] = [];
    for (const t of tokens) {
      try {
        const m = /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t) ? c.move(uciParts(t.toLowerCase())) : c.move(t);
        line.push(m.from + m.to + (m.promotion ?? ""));
        out.push(m.san);
      } catch {
        setMsg({ tone: "bad", text: `"${t}" is not a legal move here.` });
        return;
      }
    }
    if (!line.length) return;
    setAnswers((a) => [...a, { line, san: out.join(" ") }]);
    setTyped("");
    setMsg(null);
  };

  const loadFen = () => {
    const f = fenInput.trim();
    try {
      const c = new Chess(f);
      loadPlacement(c.fen().split(" ")[0], c.turn());
      setAnswers([]);
      setMsg({ tone: "good", text: "Position loaded. Now add the accepted answer(s)." });
      setMode("edit");
    } catch (e) {
      setMsg({ tone: "bad", text: `That FEN isn't valid: ${e instanceof Error ? e.message.replace(/^Invalid FEN: /i, "") : ""}` });
    }
  };
  const importPgn = (text: string) => {
    const c = new Chess();
    try {
      c.loadPgn(text.trim());
    } catch {
      setMsg({ tone: "bad", text: "That PGN couldn't be read." });
      return;
    }
    const replay = new Chess();
    const header = c.getHeaders();
    if (header.FEN) replay.load(header.FEN);
    const fens = [replay.fen()];
    for (const m of c.history()) {
      replay.move(m);
      fens.push(replay.fen());
    }
    setPgnFens(fens);
    setPgnIndex(fens.length - 1);
    const last = fens[fens.length - 1];
    loadPlacement(last.split(" ")[0], last.split(" ")[1] as "w" | "b");
    setAnswers([]);
    setMode("edit");
    setMsg({ tone: "good", text: "PGN loaded — step back with ◀ ▶ to choose the position." });
  };
  const onPgnFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 512 * 1024) return setMsg({ tone: "bad", text: "That file is too big for a PGN (max 512 KB)." });
    const text = await file.text();
    setPgnInput(text);
    importPgn(text);
  };
  const pickPgn = (i: number) => {
    if (!pgnFens) return;
    const j = Math.max(0, Math.min(pgnFens.length - 1, i));
    setPgnIndex(j);
    loadPlacement(pgnFens[j].split(" ")[0], pgnFens[j].split(" ")[1] as "w" | "b");
    setAnswers([]);
  };

  const publish = () => {
    setMsg(null);
    syncFromBoard();
    const p = board.current?.api()?.getFen() ?? placement;
    const fen = `${p} ${turn} ${castlingFor(p)} - 0 1`;
    start(async () => {
      const res = await publishPositionAction(sid, { fen, orientation, answers: answers.map((a) => a.line), hint, theme, timeLimitSec: timeSec });
      if (!res.ok) return setMsg({ tone: "bad", text: res.error });
      setComposing(false);
      setMode("edit");
      setAnswers([]);
      setHint("");
      setRecorded({ line: [], sans: [] });
      refresh();
    });
  };
  const createPuzzle = () => {
    if (live?.status === "LIVE" && !timeUp) start(async () => void (await updatePositionAction(sid, live.id, "close")));
    setAnswers([]);
    setHint("");
    setRecorded({ line: [], sans: [] });
    setMode("edit");
    setMsg(null);
    setComposing(true);
    refresh();
  };
  const act = (change: "hint" | "solution" | "close" | "time") => {
    if (!live) return;
    start(async () => {
      const res = await updatePositionAction(sid, live.id, change);
      if (!res.ok) setMsg({ tone: "bad", text: res.error });
      refresh();
    });
  };

  const present = state.connected.students;
  const liveOpen = live?.status === "LIVE" && !timeUp;

  const head = composing ? (
    <>
      <Title seq={null} theme={theme || null} label={mode === "record" ? "Recording an answer" : `Create Puzzle ${state.positionsCount + 1}`} />
      <div className="flex items-center gap-2">
        <Btn tone="ghost" className="!min-h-9 !px-3" onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))} aria-label="Flip board">
          <FlipVertical2 className="h-4 w-4" /> Flip
        </Btn>
        <Btn tone="ghost" className="!min-h-9 !px-3" onClick={() => { setComposing(false); setMode("edit"); }} aria-label="Cancel">
          <X className="h-4 w-4" /> Cancel
        </Btn>
      </div>
    </>
  ) : (
    <>
      <Title seq={live?.seq ?? null} theme={live?.theme ?? null} />
      {live && (
        <div className="flex items-center gap-2">
          <TimerChip endsAt={live.endsAt} serverNow={state.serverNow} closed={live.status !== "LIVE"} />
          <PointsChip points={live.points.correct} />
        </div>
      )}
    </>
  );

  const side = composing ? (
    mode === "edit" ? (
      <>
        <ToPlay fen={fullFen} text="Who moves first in this puzzle?" />
        <div className="inline-flex w-full rounded-full border border-[#e3d8c9] bg-white p-0.5">
          {(["w", "b"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTurn(t)}
              className={`flex-1 rounded-full px-3 py-2 text-[13px] font-semibold ${turn === t ? "bg-[#3a2210] text-white" : "text-[#4a4038]"}`}
            >
              {t === "w" ? "White" : "Black"} to move
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => { loadPlacement(START_FEN.split(" ")[0], "w"); setAnswers([]); }}><RotateCcw className="h-4 w-4" /> Start</Btn>
          <Btn onClick={() => { loadPlacement("8/8/8/8/8/8/8/8", turn); setAnswers([]); }}><Trash2 className="h-4 w-4" /> Clear</Btn>
        </div>
        <button type="button" className={bigWhite} onClick={startRecording}><Plus className="h-5 w-5" /> Record answer on board</button>
        <button type="button" className={bigGold} onClick={publish} disabled={pending || !answers.length || !isOpen}>
          <Send className="h-5 w-5" /> {pending ? "Publishing…" : "Publish to students"}
        </button>
        {!answers.length && <p className="text-[12px] text-[#7a6e62]">Add at least one accepted answer to publish.</p>}
      </>
    ) : (
      <>
        <ToPlay fen={fenAfter(fullFen, recorded.line)} text="Play the answer on the board (both sides for a line)." />
        <p className="rounded-xl bg-[#f8f1e6] px-3 py-2 text-[15px] font-bold text-[#1a1714]">{recorded.sans.join(" ") || "—"}</p>
        <Btn onClick={undoRecorded} disabled={!recorded.line.length}><Undo2 className="h-4 w-4" /> Undo</Btn>
        <button type="button" className={bigGold} onClick={addRecorded} disabled={!recorded.line.length}><Plus className="h-5 w-5" /> Add as accepted answer</button>
        <Btn tone="ghost" onClick={() => setMode("edit")}>Back to editing</Btn>
      </>
    )
  ) : (
    <>
      <ToPlay fen={live?.fen ?? null} text={live ? "Find the best move." : "Create a puzzle to start."} />
      <button type="button" className={bigGold} onClick={createPuzzle} disabled={pending || !isOpen}>
        <Plus className="h-5 w-5" /> Create Puzzle
      </button>
      <button type="button" className={bigWhite} onClick={() => { setComposing(true); setTimeout(() => pgnRef.current?.focus(), 60); }} disabled={!isOpen}>
        <Upload className="h-5 w-5" /> Upload PGN / FEN
      </button>
      {live?.hasHint && !live.hintShown && liveOpen && (
        <button type="button" className={bigWhite} onClick={() => act("hint")} disabled={pending} title="Shows the hint to every student, free of charge">
          <HelpCircle className="h-5 w-5" /> Show hint to all
        </button>
      )}
      {live && (
        <div className="grid grid-cols-2 gap-2">
          {liveOpen && live.endsAt && <Btn onClick={() => act("time")} disabled={pending}><Clock className="h-4 w-4" /> +1 min</Btn>}
          {liveOpen && <Btn onClick={() => act("close")} disabled={pending}><Lock className="h-4 w-4" /> Close</Btn>}
          {!live.solutionShown && <Btn className="col-span-2" onClick={() => act("solution")} disabled={pending}><Eye className="h-4 w-4" /> Show solution</Btn>}
        </div>
      )}
      {live?.hint && (
        <p className="text-[12px] text-[#4a4038]"><Lightbulb className="mr-1 inline h-3.5 w-3.5 text-[#c8892a]" />Hint: {live.hint}{live.hintShown ? " (shown to all)" : ""}</p>
      )}
      <BoardThemePicker />
    </>
  );

  const below = composing ? (
    <div ref={setupRef} className="mt-4 scroll-mt-4 space-y-4">
      {mode === "edit" && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(["white", "black"] as const).map((color) =>
            PIECES.map((p) => {
              const active = tool !== null && tool !== "trash" && tool.color === color && tool.role === p.role;
              return (
                <button
                  key={color + p.role}
                  type="button"
                  onClick={() => setTool(active ? null : { color, role: p.role })}
                  aria-label={`Place ${color} ${p.role}`}
                  aria-pressed={active}
                  className={`flex h-10 w-10 items-center justify-center rounded-lg border text-[24px] leading-none transition ${
                    active ? "border-[#e0a43a] bg-[#fbe8c4]" : "border-[#efe5d7] bg-white hover:border-[#e0a43a]/60"
                  } ${color === "white" ? "text-[#fffaf2] [text-shadow:0_0_1px_#1a1714,0_0_1px_#1a1714,0_0_1px_#1a1714]" : "text-[#1a1714]"}`}
                >
                  {GLYPH[p.role]}
                </button>
              );
            }),
          )}
          <button
            type="button"
            onClick={() => setTool(tool === "trash" ? null : "trash")}
            aria-label="Remove pieces"
            aria-pressed={tool === "trash"}
            className={`flex h-10 w-10 items-center justify-center rounded-lg border transition ${tool === "trash" ? "border-[#f2c4bd] bg-[#fdecea] text-[#a1281b]" : "border-[#efe5d7] bg-white text-[#4a4038]"}`}
          >
            <Eraser className="h-4 w-4" />
          </button>
          <span className="w-full text-[12px] text-[#7a6e62]">Drag pieces to move them, drag off the board to remove, or pick a piece and tap squares.</span>
        </div>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Upload PGN / FEN">
          <div className="space-y-3">
            <div className="flex gap-2">
              <input ref={fenRef} value={fenInput} onChange={(e) => setFenInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && loadFen()} placeholder="Paste a FEN" className={inputCls} aria-label="FEN" />
              <Btn onClick={loadFen} disabled={!fenInput.trim()}>Load</Btn>
            </div>
            <textarea ref={pgnRef} value={pgnInput} onChange={(e) => setPgnInput(e.target.value)} placeholder="…or paste a PGN" rows={3} className={`${inputCls} h-auto py-2`} aria-label="PGN" />
            <div className="flex flex-wrap items-center gap-2">
              <Btn onClick={() => importPgn(pgnInput)} disabled={!pgnInput.trim()}>Import PGN</Btn>
              <Btn tone="ghost" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> PGN file</Btn>
              <input ref={fileRef} type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" className="hidden" onChange={(e) => { void onPgnFile(e.target.files?.[0]); e.target.value = ""; }} />
              {pgnFens && (
                <span className="flex items-center gap-1 text-[13px] text-[#4a4038]">
                  <Btn tone="ghost" className="!min-h-8 !px-2" onClick={() => pickPgn(pgnIndex - 1)} aria-label="Previous move"><ChevronLeft className="h-4 w-4" /></Btn>
                  Move {pgnIndex} / {pgnFens.length - 1}
                  <Btn tone="ghost" className="!min-h-8 !px-2" onClick={() => pickPgn(pgnIndex + 1)} aria-label="Next move"><ChevronRight className="h-4 w-4" /></Btn>
                </span>
              )}
            </div>
            <p className="break-all font-mono text-[11px] text-[#7a6e62]">{fullFen}</p>
          </div>
        </Card>

        <Card title="Accepted answers">
          {answers.length === 0 ? (
            <p className="text-[14px] text-[#7a6e62]">Record on the board or type moves. Any line reaching the same position counts.</p>
          ) : (
            <ul className="space-y-1.5">
              {answers.map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-xl bg-[#e8f6ea] px-3 py-2 text-[15px] font-semibold text-[#17692f]">
                  {a.san}
                  <button type="button" aria-label="Remove answer" onClick={() => setAnswers((x) => x.filter((_, j) => j !== i))} className="text-[#a1281b]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTyped()} placeholder="e.g. Qh5+ Kg8 Qh7#" className={inputCls} aria-label="Type an answer" />
            <Btn onClick={addTyped} disabled={!typed.trim()}>Add</Btn>
          </div>
        </Card>

        <Card title="Theme, timer & hint" className="lg:col-span-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-[12px] font-semibold text-[#4a4038]">
              Theme
              <input list="smc-puzzle-themes" value={theme} onChange={(e) => setTheme(e.target.value)} maxLength={40} placeholder="e.g. Calculation" className={`${inputCls} mt-1`} />
              <datalist id="smc-puzzle-themes">{THEMES.map((t) => <option key={t} value={t} />)}</datalist>
            </label>
            <label className="text-[12px] font-semibold text-[#4a4038]">
              Timer
              <select value={timeSec} onChange={(e) => setTimeSec(Number(e.target.value))} className={`${inputCls} mt-1`}>
                {state.answerTimes.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
              </select>
            </label>
            <label className="text-[12px] font-semibold text-[#4a4038]">
              Hint (optional · costs {state.session.scoring.hint} pts)
              <input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={300} placeholder="e.g. Look at the back rank" className={`${inputCls} mt-1`} />
            </label>
          </div>
        </Card>
      </div>
    </div>
  ) : (
    <div className="mt-4 space-y-4">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {live && (
        <Card
          title="Answers"
          right={
            <span className="text-[13px] font-semibold text-[#4a4038]">
              {live.submittedCount} / {present} answered · {live.correctCount ?? 0} correct
            </span>
          }
        >
          {live.answers && (
            <p className="mb-3 text-[13px] text-[#4a4038]">
              Accepted: <b className="text-[#17692f]">{live.answers.map((a) => a.san).join("  ·  ")}</b>
            </p>
          )}
          {!live.submissions?.length ? (
            <p className="text-[14px] text-[#7a6e62]">No answers yet. Students see the puzzle the moment it&apos;s published.</p>
          ) : (
            <ul className="divide-y divide-[#efe5d7]">
              {live.submissions.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                  <span className="flex min-w-0 items-center gap-2">
                    {s.correct ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#17692f]" /> : <XCircle className="h-4 w-4 shrink-0 text-[#a1281b]" />}
                    <span className="truncate font-semibold text-[#1a1714]">{s.name}</span>
                    <span className="truncate text-[#4a4038]">{s.san}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[12px] text-[#7a6e62]">
                    {s.attempts > 1 && <span>{s.attempts} tries</span>}
                    {s.hintUsed && <span title="Took the hint">💡</span>}
                    <span className={`text-[14px] font-bold ${s.correct ? "text-[#17692f]" : "text-[#a1281b]"}`}>
                      {s.points >= 0 ? "+" : ""}{s.points}{s.firstCorrect ? " ⚡" : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <ScoringCard state={state} refresh={refresh} />
    </div>
  );

  return <Frame head={head} board={<PuzzleBoard ref={board} onMove={onMove} onSelect={onSelect} />} side={side} below={below} />;
}

function ScoringCard({ state, refresh }: { state: State; refresh: Refresh }) {
  const init = state.session.scoring;
  const [s, setS] = useState(init);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<string | null>(null);
  const changed = (Object.keys(init) as (keyof typeof init)[]).some((k) => s[k] !== init[k]);
  const field = (k: "correct" | "firstBonus" | "wrong" | "hint", label: string) => (
    <label className="text-[12px] font-semibold text-[#4a4038]">
      {label}
      <input type="number" value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} className={`${inputCls} mt-1`} />
    </label>
  );
  return (
    <details className="smc-card group !rounded-[22px] p-4 sm:p-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[16px] font-bold text-[#1a1714]">
        <span className="flex items-center gap-2"><Settings2 className="h-5 w-5 text-[#a87412]" /> Scoring & timer</span>
        <span className="text-[12px] font-semibold text-[#7a6e62]">
          {init.correct} pts · hint −{init.hint} · {timeLabel(init.timeSec)}
        </span>
      </summary>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {field("correct", "Correct (1st try)")}
        {field("firstBonus", "First solver bonus")}
        {field("wrong", "Wrong")}
        {field("hint", "Hint costs")}
        <label className="text-[12px] font-semibold text-[#4a4038]">
          Default timer
          <select value={s.timeSec} onChange={(e) => setS({ ...s, timeSec: Number(e.target.value) })} className={`${inputCls} mt-1`}>
            {state.answerTimes.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-2 text-[12px] text-[#7a6e62]">2nd try earns half the points, 3rd and later a quarter. Changes apply to the next puzzle.</p>
      <div className="mt-2 flex items-center gap-3">
        <Btn
          disabled={!changed || pending || state.session.status !== "OPEN"}
          onClick={() =>
            start(async () => {
              const res = await updateScoringAction(state.session.id, s);
              setSaved(res.ok ? "Saved — applies to the next puzzle." : res.error);
              refresh();
            })
          }
        >
          Save
        </Btn>
        {saved && <span className="text-[12px] text-[#4a4038]">{saved}</span>}
      </div>
    </details>
  );
}
