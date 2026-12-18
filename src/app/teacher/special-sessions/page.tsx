import { SessionBoard, type Filters } from "@/components/sessions/board";

export default async function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  return <SessionBoard demo={false} filters={await searchParams} />;
}
