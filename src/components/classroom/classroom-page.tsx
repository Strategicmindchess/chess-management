import Link from "next/link";
import { ArrowLeft, Radio } from "lucide-react";
import { ClassroomError, getClassroomState, loadCtx, openClassroom, toViewer } from "@/lib/classroom/service";
import { ClassroomShell } from "./classroom-shell";

/** Server part of every classroom page: checks access, loads the first state. */
export async function ClassroomPage({
  user,
  classInstanceId,
  sessionId,
  backHref,
}: {
  user: { id: string; name: string; role: string };
  classInstanceId?: string;
  sessionId?: string;
  backHref: string;
}) {
  try {
    const viewer = await toViewer(user);
    const ctx = sessionId ? await loadCtx(viewer, sessionId) : await openClassroom(viewer, classInstanceId!);
    const state = await getClassroomState(ctx);
    return <ClassroomShell initial={state} backHref={backHref} />;
  } catch (e) {
    if (!(e instanceof ClassroomError)) throw e;
    return (
      <div className="mx-auto max-w-xl pt-6">
        <div className="smc-card flex flex-col items-center !rounded-[22px] px-6 py-12 text-center">
          <Radio className="mb-3 h-10 w-10 text-[#c9b597]" />
          <p className="smc-serif text-[22px] font-bold text-[#1a1714]">Classroom not available</p>
          <p className="mt-1 text-[15px] text-[#4a4038]">{e.message}</p>
          <Link href={backHref} className="mt-5 inline-flex items-center gap-1 text-[14px] font-semibold text-[#a87412] hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
        </div>
      </div>
    );
  }
}
