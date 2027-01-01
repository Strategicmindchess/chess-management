import { Suspense } from "react";
import { getSpotlight } from "@/lib/spotlight";
import { SpotlightCard } from "./spotlight-card";

async function Loaded() {
  const spotlight = await getSpotlight();
  return spotlight ? <SpotlightCard spotlight={spotlight} /> : null;
}

/** Student of the Year at the top of a dashboard; nothing when nobody is honoured. */
export function StudentSpotlight() {
  return (
    <Suspense fallback={null}>
      <Loaded />
    </Suspense>
  );
}
