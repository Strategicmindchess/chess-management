import { describe, expect, it } from "vitest";
import { liveReply, matchAnswer } from "@/lib/classroom/chess-logic";

// Scholar's mate set-up: White to play Qxf7#, or a longer line.
const FEN = "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3";

describe("Live Board: students play only their side", () => {
  it("a one-move answer needs no reply", () => {
    expect(liveReply(FEN, ["h5f7"], [["h5f7"]])).toBeNull();
    expect(matchAnswer(FEN, ["h5f7"], [["h5f7"]]).correct).toBe(true);
  });

  it("replies with the coach's next move and says when the line is complete", () => {
    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const line = ["e2e4", "e7e5", "g1f3", "b8c6"];
    expect(liveReply(start, ["e2e4"], [line])).toEqual({ reply: "e7e5", complete: false });
    expect(liveReply(start, ["e2e4", "e7e5", "g1f3"], [line])).toEqual({ reply: "b8c6", complete: true });
  });

  it("a move that leaves every line gets no reply (it is checked as a wrong try)", () => {
    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    expect(liveReply(start, ["d2d4"], [["e2e4", "e7e5", "g1f3"]])).toBeNull();
    expect(matchAnswer(start, ["d2d4"], [["e2e4", "e7e5", "g1f3"]]).correct).toBe(false);
  });

  it("works when Black is to play", () => {
    const fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    expect(liveReply(fen, ["e7e5"], [["e7e5", "g1f3", "b8c6"]])).toEqual({ reply: "g1f3", complete: false });
  });

  it("picks the line that matches when there are several answers", () => {
    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const answers = [["e2e4", "e7e5", "g1f3"], ["d2d4", "d7d5", "c2c4"]];
    expect(liveReply(start, ["d2d4"], answers)).toEqual({ reply: "d7d5", complete: false });
  });
});
