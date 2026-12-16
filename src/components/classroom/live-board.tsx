"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Chess } from "chess.js";
import type { Key, Piece, Role as PieceRole } from "chessground/types";
import {
  CheckCircle2, ChevronLeft, ChevronRight, Eraser, Eye, FlipVertical2, Lightbulb, Lock, Plus, Radio, RotateCcw, Send, Trash2, Undo2, XCircle,
} from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "@/components/puzzles/puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";
import { publishPositionAction, submitLiveAnswerAction, updatePositionAction, updateScoringAction } from "@/actions/classroom-actions";
import { Btn, Card, Chip, Empty, Notice, destsOf, inputCls, tryMove, turnColor, uciParts, type Refresh, type State } from "./ui";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// ─── Student ────────────────────────────────────────────────────────────────

export function LiveBoardStudent({ state, refresh }: { state: State; refresh: Refresh }) {
  const live = state.live;
  const board = useRef<PuzzleBoardHandle>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const game = useRef<Chess | null>(null);
  const [line, setLine] = useState<string[]>([]);
  const [sans, setSans] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const positionId = live?.id;
  const locked = !live || live.status !== "LIVE" || Boolean(live.mine) || state.session.status !== "OPEN";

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

  // New position from the coach: start over.
  useEffect(() => {
    if (!live) return;
    game.current = new Chess(live.fen);
    setLine([]);
    setSans([]);
    setError(null);
    draw();
    // Bring the new position on screen (phones: the board can sit below the fold).
    const r = wrap.current?.getBoundingClientRect();
    if (live.status === "LIVE" && !live.mine && r && (r.top < 0 || r.bottom > window.innerHeight)) {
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
  const reset = () => {
    if (!live) return;
    game.current = new Chess(live.fen);
    setLine([]);
    setSans([]);
    draw();
  };
  const submit = () => {
    if (!live || line.length === 0) return;
    setError(null);
    start(async () => {
      const res = await submitLiveAnswerAction(state.session.id, live.id, line);
      if (!res.ok) setError(res.error);
      refresh();
    });
  };

  if (!live) {
    return <Empty icon={<Radio className="h-10 w-10" />} title="Waiting for your coach" text="When your coach puts a position on the Live Board it will appear here instantly." />;
  }
  const side = live.fen.split(" ")[1] === "w" ? "White" : "Black";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,560px)_1fr] lg:gap-6">
      <div ref={wrap} className="smc-card mx-auto w-full max-w-[560px] scroll-mt-4 !rounded-[22px] p-2 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            {live.status === "LIVE" ? <Chip tone="live">LIVE</Chip> : <Chip>Closed</Chip>}
            <span className="text-[14px] font-semibold text-[#4a4038]">Position {live.seq}</span>
          </div>
          <span className="text-[13px] font-semibold text-[#4a4038]">{side} to move</span>
        </div>
        <PuzzleBoard ref={board} onMove={onMove} />
        {!live.mine && live.status === "LIVE" && state.session.status === "OPEN" && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Btn onClick={undo} disabled={line.length === 0 || pending} aria-label="Undo last move">
              <Undo2 className="h-4 w-4" /> Undo
            </Btn>
            <Btn onClick={reset} disabled={line.length === 0 || pending}>
              <RotateCcw className="h-4 w-4" /> Reset
            </Btn>
            <Btn tone="gold" className="ml-auto" onClick={submit} disabled={line.length === 0 || pending}>
              <Send className="h-4 w-4" /> {pending ? "Sending…" : "Submit answer"}
            </Btn>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <Card title="Your answer">
          {live.mine ? (
            <Notice tone={live.mine.correct ? "good" : "bad"}>
              <p className="flex items-center gap-2 text-[16px] font-bold">
                {live.mine.correct ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
                {live.mine.correct ? "Correct!" : "Not quite"}
              </p>
              <p className="mt-1">
                You played <b>{live.mine.san}</b> · {live.mine.points >= 0 ? "+" : ""}
                {live.mine.points} pts{live.mine.firstCorrect ? " (first correct bonus!)" : ""}
              </p>
            </Notice>
          ) : live.status !== "LIVE" ? (
            <Notice tone="info">Answers are closed for this position.</Notice>
          ) : (
            <p className="text-[14px] text-[#4a4038]">
              Play your move on the board — for a longer line, play both sides — then press <b>Submit answer</b>. You get one try.
              {sans.length > 0 && (
                <span className="mt-2 block text-[16px] font-bold text-[#1a1714]">{sans.join(" ")}</span>
              )}
            </p>
          )}
          {error && <p className="mt-2 text-[13px] font-medium text-[#a1281b]">{error}</p>}
          <p className="mt-3 text-[12px] text-[#7a6e62]">
            Scoring: +{live.points.correct} correct · +{live.points.firstBonus} first correct · {live.points.wrong} wrong
          </p>
        </Card>

        {live.hint && (
          <Notice tone="info">
            <span className="flex items-start gap-2">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#c8892a]" />
              <span><b>Hint:</b> {live.hint}</span>
            </span>
          </Notice>
        )}
        {live.solutionShown && live.answers && (
          <Card title="Solution" icon={<Eye className="h-5 w-5 text-[#17692f]" />}>
            <ul className="space-y-1 text-[15px] font-semibold text-[#17692f]">
              {live.answers.map((a, i) => <li key={i}>{a.san}</li>)}
            </ul>
          </Card>
        )}
        <BoardThemePicker />
      </div>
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

export function LiveBoardCoach({ state, refresh }: { state: State; refresh: Refresh }) {
  const live = state.live;
  const sid = state.session.id;
  const isOpen = state.session.status === "OPEN";
  const board = useRef<PuzzleBoardHandle>(null);
  const [composing, setComposing] = useState(!live || live.status !== "LIVE");
  const [mode, setMode] = useState<Mode>("edit");
  const [placement, setPlacement] = useState(START_FEN.split(" ")[0]);
  const [turn, setTurn] = useState<"w" | "b">("w");
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [tool, setTool] = useState<{ color: "white" | "black"; role: PieceRole } | "trash" | null>(null);
  const [answers, setAnswers] = useState<{ line: string[]; san: string }[]>([]);
  const [recorded, setRecorded] = useState<{ line: string[]; sans: string[] }>({ line: [], sans: [] });
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const [fenInput, setFenInput] = useState("");
  const [pgnInput, setPgnInput] = useState("");
  const [pgnFens, setPgnFens] = useState<string[] | null>(null);
  const [pgnIndex, setPgnIndex] = useState(0);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const recorder = useRef<Chess | null>(null);

  const fullFen = `${placement} ${turn} ${castlingFor(placement)} - 0 1`;

  /** Pull the piece layout back from the board after drags in edit mode. */
  const syncFromBoard = useCallback(() => {
    const api = board.current?.api();
    if (api) setPlacement(api.getFen());
  }, []);

  // Draw the board for the current mode.
  useEffect(() => {
    const api = board.current?.api();
    if (!api) return;
    if (!composing && live) {
      const c = new Chess(live.fen);
      api.set({ fen: live.fen, orientation: live.orientation, turnColor: turnColor(c), movable: { color: undefined, free: false, dests: new Map() }, lastMove: undefined });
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
      setMsg(null);
      setMode("edit");
    } catch (e) {
      setMsg({ tone: "bad", text: `That FEN isn't valid: ${e instanceof Error ? e.message.replace(/^Invalid FEN: /i, "") : ""}` });
    }
  };
  const loadPgn = () => {
    const c = new Chess();
    try {
      c.loadPgn(pgnInput.trim());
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
      const res = await publishPositionAction(sid, { fen, orientation, answers: answers.map((a) => a.line), hint });
      if (!res.ok) return setMsg({ tone: "bad", text: res.error });
      setComposing(false);
      setMode("edit");
      refresh();
    });
  };
  const nextPosition = () => {
    if (live?.status === "LIVE") start(async () => void (await updatePositionAction(sid, live.id, "close")));
    setAnswers([]);
    setHint("");
    setRecorded({ line: [], sans: [] });
    setMode("edit");
    setComposing(true);
    refresh();
  };
  const act = (change: "hint" | "solution" | "close") => {
    if (!live) return;
    start(async () => {
      const res = await updatePositionAction(sid, live.id, change);
      if (!res.ok) setMsg({ tone: "bad", text: res.error });
      refresh();
    });
  };

  const present = state.connected.students;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,540px)_1fr] lg:gap-6">
      <div className="smc-card mx-auto w-full max-w-[540px] !rounded-[22px] p-2 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            {composing ? (
              <Chip tone="gold">{mode === "edit" ? "Setting up" : "Recording an answer"}</Chip>
            ) : live?.status === "LIVE" ? (
              <Chip tone="live">LIVE · Position {live.seq}</Chip>
            ) : (
              <Chip>Position {live?.seq} closed</Chip>
            )}
          </div>
          <Btn tone="ghost" className="!min-h-8 !px-2" onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))} aria-label="Flip board">
            <FlipVertical2 className="h-4 w-4" /> Flip
          </Btn>
        </div>
        <PuzzleBoard ref={board} onMove={onMove} onSelect={onSelect} />

        {composing && mode === "edit" && (
          <div className="mt-3 space-y-3">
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
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border text-[22px] leading-none transition ${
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
                className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${tool === "trash" ? "border-[#f2c4bd] bg-[#fdecea] text-[#a1281b]" : "border-[#efe5d7] bg-white text-[#4a4038]"}`}
              >
                <Eraser className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[12px] text-[#7a6e62]">Drag pieces to move them, drag off the board to remove, or pick a piece above and tap squares.</p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-[#e3d8c9] p-0.5">
                {(["w", "b"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTurn(t)}
                    className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${turn === t ? "bg-[#3a2210] text-white" : "text-[#4a4038]"}`}
                  >
                    {t === "w" ? "White" : "Black"} to move
                  </button>
                ))}
              </div>
              <Btn tone="ghost" onClick={() => { loadPlacement(START_FEN.split(" ")[0], "w"); setAnswers([]); }}>
                <RotateCcw className="h-4 w-4" /> Start
              </Btn>
              <Btn tone="ghost" onClick={() => { loadPlacement("8/8/8/8/8/8/8/8", turn); setAnswers([]); }}>
                <Trash2 className="h-4 w-4" /> Clear
              </Btn>
            </div>
          </div>
        )}

        {composing && mode === "record" && (
          <div className="mt-3 space-y-2">
            <p className="text-[14px] text-[#4a4038]">
              Play the answer on the board (both sides for a line): <b className="text-[#1a1714]">{recorded.sans.join(" ") || "—"}</b>
            </p>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={undoRecorded} disabled={!recorded.line.length}><Undo2 className="h-4 w-4" /> Undo</Btn>
              <Btn tone="dark" onClick={addRecorded} disabled={!recorded.line.length}><Plus className="h-4 w-4" /> Add as accepted answer</Btn>
              <Btn tone="ghost" onClick={() => { setMode("edit"); }}>Back to editing</Btn>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

        {composing ? (
          <>
            <Card title="1 · Set up the position">
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input value={fenInput} onChange={(e) => setFenInput(e.target.value)} placeholder="Paste a FEN" className={inputCls} aria-label="FEN" />
                  <Btn onClick={loadFen} disabled={!fenInput.trim()}>Load</Btn>
                </div>
                <div className="space-y-2">
                  <textarea value={pgnInput} onChange={(e) => setPgnInput(e.target.value)} placeholder="…or paste a PGN" rows={2} className={`${inputCls} h-auto py-2`} aria-label="PGN" />
                  <div className="flex flex-wrap items-center gap-2">
                    <Btn onClick={loadPgn} disabled={!pgnInput.trim()}>Import PGN</Btn>
                    {pgnFens && (
                      <span className="flex items-center gap-1 text-[13px] text-[#4a4038]">
                        <Btn tone="ghost" className="!min-h-8 !px-2" onClick={() => pickPgn(pgnIndex - 1)} aria-label="Previous move"><ChevronLeft className="h-4 w-4" /></Btn>
                        Move {pgnIndex} / {pgnFens.length - 1}
                        <Btn tone="ghost" className="!min-h-8 !px-2" onClick={() => pickPgn(pgnIndex + 1)} aria-label="Next move"><ChevronRight className="h-4 w-4" /></Btn>
                      </span>
                    )}
                  </div>
                </div>
                <p className="font-mono text-[11px] break-all text-[#7a6e62]">{fullFen}</p>
              </div>
            </Card>

            <Card title="2 · Accepted answers" right={mode === "edit" ? <Btn tone="dark" onClick={startRecording}><Plus className="h-4 w-4" /> Record on board</Btn> : null}>
              {answers.length === 0 ? (
                <p className="text-[14px] text-[#7a6e62]">Add one or more answers — a single move or a whole line. Any line reaching the same position counts.</p>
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
                <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTyped()} placeholder="Or type moves, e.g. Qh5+ Kg8 Qh7#" className={inputCls} aria-label="Type an answer" />
                <Btn onClick={addTyped} disabled={!typed.trim()}>Add</Btn>
              </div>
            </Card>

            <Card title="3 · Hint (optional)">
              <input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={300} placeholder="e.g. Look at the weak back rank" className={inputCls} aria-label="Hint" />
            </Card>

            <Btn tone="gold" className="w-full !min-h-12 text-[16px]" onClick={publish} disabled={pending || !answers.length || !isOpen}>
              <Radio className="h-5 w-5" /> {pending ? "Publishing…" : "Publish to students"}
            </Btn>
            {live?.status === "LIVE" && (
              <Btn tone="ghost" className="w-full" onClick={() => setComposing(false)}>Back to the live position</Btn>
            )}
          </>
        ) : live ? (
          <>
            <Card
              title={`Position ${live.seq}`}
              right={
                <span className="text-[13px] font-semibold text-[#4a4038]">
                  {live.submittedCount} / {present} answered · {live.correctCount ?? 0} correct
                </span>
              }
            >
              <div className="flex flex-wrap gap-2">
                {live.hasHint && !live.hintShown && (
                  <Btn onClick={() => act("hint")} disabled={pending}><Lightbulb className="h-4 w-4" /> Show hint</Btn>
                )}
                {live.status === "LIVE" && (
                  <Btn onClick={() => act("close")} disabled={pending}><Lock className="h-4 w-4" /> Close answers</Btn>
                )}
                {!live.solutionShown && (
                  <Btn onClick={() => act("solution")} disabled={pending}><Eye className="h-4 w-4" /> Show solution</Btn>
                )}
                <Btn tone="gold" onClick={nextPosition} disabled={pending || !isOpen}>Next position <ChevronRight className="h-4 w-4" /></Btn>
              </div>
              {live.answers && (
                <p className="mt-3 text-[13px] text-[#4a4038]">
                  Accepted: <b className="text-[#17692f]">{live.answers.map((a) => a.san).join("  ·  ")}</b>
                </p>
              )}
            </Card>

            <Card title="Answers">
              {!live.submissions?.length ? (
                <p className="text-[14px] text-[#7a6e62]">No answers yet. Students see the position the moment it's published.</p>
              ) : (
                <ul className="divide-y divide-[#efe5d7]">
                  {live.submissions.map((s, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                      <span className="flex min-w-0 items-center gap-2">
                        {s.correct ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#17692f]" /> : <XCircle className="h-4 w-4 shrink-0 text-[#a1281b]" />}
                        <span className="truncate font-semibold text-[#1a1714]">{s.name}</span>
                        <span className="truncate text-[#4a4038]">{s.san}</span>
                      </span>
                      <span className={`shrink-0 font-bold ${s.correct ? "text-[#17692f]" : "text-[#a1281b]"}`}>
                        {s.points >= 0 ? "+" : ""}{s.points}{s.firstCorrect ? " ⚡" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        ) : null}

        <ScoringCard state={state} refresh={refresh} />
        <BoardThemePicker />
      </div>
    </div>
  );
}

function ScoringCard({ state, refresh }: { state: State; refresh: Refresh }) {
  const [s, setS] = useState(state.session.scoring);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<string | null>(null);
  const changed = s.correct !== state.session.scoring.correct || s.firstBonus !== state.session.scoring.firstBonus || s.wrong !== state.session.scoring.wrong;
  const field = (k: keyof typeof s, label: string) => (
    <label className="flex-1 text-[12px] font-semibold text-[#4a4038]">
      {label}
      <input type="number" value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} className={`${inputCls} mt-1`} />
    </label>
  );
  return (
    <Card title="Live Board scoring">
      <div className="flex gap-2">
        {field("correct", "Correct")}
        {field("firstBonus", "First correct")}
        {field("wrong", "Wrong")}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <Btn
          disabled={!changed || pending || state.session.status !== "OPEN"}
          onClick={() =>
            start(async () => {
              const res = await updateScoringAction(state.session.id, s);
              setSaved(res.ok ? "Saved — applies to the next position." : res.error);
              refresh();
            })
          }
        >
          Save scoring
        </Btn>
        {saved && <span className="text-[12px] text-[#4a4038]">{saved}</span>}
      </div>
    </Card>
  );
}
