import { SessionBoard, type Filters } from "@/components/sessions/board";
import { StudentSpotlight } from "@/components/spotlight/student-spotlight";

export default async function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  return (
    <>
      <StudentSpotlight />
      <SessionBoard demo={true} filters={await searchParams} />
    </>
  );
}
