import { describe, expect, it } from "vitest";
import { parseSpotlight, spotlightIsOn } from "@/lib/spotlight-data";

const file = {
  title: "Student of the Year 2026",
  name: "Sample Student",
  photo: "thumbnails/sample-1.webp",
  stats: [{ value: "5 Medals", label: "District" }, { value: "" }],
  results: [{ event: "Sample Open", detail: "Under 10 · Champion", place: "gold" }, { event: "Other", place: "purple" }, {}],
  from: "2027-01-01T00:00:00+05:30",
  until: "2027-01-16T00:00:00+05:30",
};

describe("Student of the Year card", () => {
  it("shows for 15 days in Indian time, then goes away by itself", () => {
    const s = parseSpotlight(file)!;
    expect(spotlightIsOn(s, new Date("2026-12-31T23:59:59+05:30"))).toBe(false);
    expect(spotlightIsOn(s, new Date("2027-01-01T00:00:00+05:30"))).toBe(true);
    expect(spotlightIsOn(s, new Date("2027-01-15T23:59:59+05:30"))).toBe(true);
    expect(spotlightIsOn(s, new Date("2027-01-16T00:00:00+05:30"))).toBe(false);
  });

  it("drops empty lines and unknown medals", () => {
    const s = parseSpotlight(file)!;
    expect(s.stats).toHaveLength(1);
    expect(s.results.map((r) => r.place)).toEqual(["gold", "none"]);
  });

  it("shows nothing for a missing or broken file", () => {
    for (const bad of [null, "x", {}, { ...file, name: " " }, { ...file, photo: "https://example.com/a.png" }, { ...file, photo: "thumbnails/../a" }, { ...file, until: "soon" }, { ...file, until: file.from }])
      expect(parseSpotlight(bad)).toBeNull();
  });
});
