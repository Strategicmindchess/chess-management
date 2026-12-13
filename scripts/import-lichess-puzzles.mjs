// Import puzzles from the Lichess puzzle database (CC0) into our own `puzzles` table.
//
//   1. Download https://database.lichess.org/lichess_db_puzzle.csv.zst
//      (a partial download is fine: the file is in random ID order).
//   2. node scripts/import-lichess-puzzles.mjs <path-to-.csv.zst> [perLevel=3000]
//
// Needs DATABASE_URL in the environment. Re-running is safe: existing puzzle
// IDs are skipped. Needs Node 22.15+ for built-in zstd.

import fs from "node:fs";
import zlib from "node:zlib";
import pg from "pg";

const file = process.argv[2];
const perLevel = Number(process.argv[3] ?? 3000);
if (!file || !process.env.DATABASE_URL) {
  console.error("Usage: DATABASE_URL=... node scripts/import-lichess-puzzles.mjs <file.csv.zst> [perLevel]");
  process.exit(1);
}

// Must match DEFAULT_LEVELS in src/lib/puzzles/config.ts
const BANDS = [
  ["EASIEST", 400, 899],
  ["EASIER", 900, 1199],
  ["EASY", 1200, 1499],
  ["NORMAL", 1500, 1799],
  ["HARD", 1800, 2199],
  ["HARDEST", 2200, 3400],
];

// Must match classifyPuzzle in src/lib/puzzles/config.ts
function classify(themes) {
  const t = new Set(themes);
  if (t.has("mateIn1")) return "MATE_IN_1";
  if (t.has("mateIn2")) return "MATE_IN_2";
  if (t.has("hangingPiece")) return "FREE_CAPTURE";
  if (t.has("oneMove")) return "SIMPLE_TACTIC";
  if (t.has("veryLong") || t.has("mateIn4") || t.has("mateIn5")) return "DEEP_CALCULATION";
  if (t.has("long") || t.has("mateIn3")) return "ADVANCED_COMBINATION";
  return "STANDARD_COMBINATION";
}

// Reservoir sample per band, keeping only well-tested, well-liked puzzles.
const pools = BANDS.map(() => []);
const seen = BANDS.map(() => 0);
function consider(line) {
  const f = line.split(",");
  if (f.length < 8 || f[0] === "PuzzleId") return;
  const [id, fen, moves, rating, rd, pop, plays, themes, , openings] = f;
  const r = Number(rating);
  if (!(Number(rd) <= 90 && Number(pop) >= 80 && Number(plays) >= 200)) return;
  if (!/^[a-zA-Z0-9]{5,8}$/.test(id) || moves.split(" ").length < 2) return;
  const i = BANDS.findIndex(([, lo, hi]) => r >= lo && r <= hi);
  if (i < 0) return;
  const row = {
    id,
    fen,
    moves,
    rating: r,
    rd: Number(rd),
    pop: Number(pop),
    plays: Number(plays),
    themes: themes ? themes.split(" ") : [],
    openings: openings ? openings.split(" ") : [],
  };
  seen[i]++;
  if (pools[i].length < perLevel) pools[i].push(row);
  else {
    const j = Math.floor(Math.random() * seen[i]);
    if (j < perLevel) pools[i][j] = row;
  }
}

await new Promise((resolve) => {
  const dec = zlib.createZstdDecompress();
  let buf = "";
  dec.on("data", (d) => {
    buf += d.toString("utf8");
    const lines = buf.split("\n");
    buf = lines.pop();
    lines.forEach(consider);
  });
  dec.on("end", resolve);
  dec.on("error", () => resolve()); // partial download: use what we have
  fs.createReadStream(file).pipe(dec);
});

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
let inserted = 0;
try {
  for (const [b, pool] of pools.entries()) {
    for (let k = 0; k < pool.length; k += 500) {
      const chunk = pool.slice(k, k + 500);
      const values = [];
      const params = [];
      chunk.forEach((p, n) => {
        const o = n * 9;
        values.push(`($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6},$${o + 7},$${o + 8}::text[],$${o + 9}::text[],'${classify(p.themes)}'::"PuzzleComplexity",NOW())`);
        params.push(p.id, p.fen, p.moves, p.rating, p.rd, p.pop, p.plays, p.themes, p.openings);
      });
      const res = await client.query(
        `INSERT INTO puzzles (id, fen, moves, rating, "ratingDeviation", popularity, "nbPlays", themes, "openingTags", "autoComplexity", "updatedAt")
         VALUES ${values.join(",")} ON CONFLICT (id) DO NOTHING`,
        params,
      );
      inserted += res.rowCount;
    }
    console.log(`${BANDS[b][0]}: ${pool.length} selected (from ${seen[b]} eligible)`);
  }
  console.log(`Inserted ${inserted} new puzzles.`);
} finally {
  await client.end();
}
