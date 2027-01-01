/** Place of one tournament result, for the colour of its medal. */
export type SpotlightPlace = "gold" | "silver" | "bronze" | "none";

export type Spotlight = {
  title: string;
  name: string;
  /** One line under the name. */
  tagline: string;
  /** Picture address: a storage key under thumbnails/, shown to logged-in users only. */
  photo: string;
  stats: { value: string; label: string }[];
  results: { event: string; detail: string; place: SpotlightPlace }[];
  /** A closing line under the results. */
  more: string;
  awarded: string;
  from: string;
  until: string;
};

const PLACES: SpotlightPlace[] = ["gold", "silver", "bronze", "none"];
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** Checks the stored file. A half-filled one shows nothing rather than a broken card. */
export function parseSpotlight(raw: unknown): Spotlight | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const s: Spotlight = {
    title: text(r.title),
    name: text(r.name),
    tagline: text(r.tagline),
    photo: text(r.photo),
    stats: list(r.stats).map((x) => ({ value: text(x?.value), label: text(x?.label) })).filter((x) => x.value),
    results: list(r.results)
      .map((x) => ({ event: text(x?.event), detail: text(x?.detail), place: PLACES.find((p) => p === x?.place) ?? "none" }))
      .filter((x) => x.event),
    more: text(r.more),
    awarded: text(r.awarded),
    from: text(r.from),
    until: text(r.until),
  };
  const ok = s.title && s.name && /^thumbnails\/[\w.-]+$/.test(s.photo) && Date.parse(s.from) < Date.parse(s.until);
  return ok ? s : null;
}

/** Shown from `from` up to, but not including, `until`. */
export function spotlightIsOn(s: Pick<Spotlight, "from" | "until">, now: Date): boolean {
  return now.getTime() >= Date.parse(s.from) && now.getTime() < Date.parse(s.until);
}
