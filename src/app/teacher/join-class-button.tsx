"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Video } from "lucide-react";
import { recordClassJoinTime } from "@/actions/join-class-actions";

export function JoinClassButton({
  meetLink,
  classInstanceId,
  highlighted = true,
}: {
  meetLink: string;
  classInstanceId: string;
  /** Solid gold when the class is live; outlined otherwise. */
  highlighted?: boolean;
}) {
  const [clicked, setClicked] = useState(false);
  const router = useRouter();

  const handleClick = () => {
    // We don't want to spam the server if they click multiple times quickly
    if (!clicked) {
      setClicked(true);
      recordClassJoinTime(classInstanceId).catch(console.error);
    }
    // Meet opens in a new tab; this tab becomes the live classroom.
    router.push(`/teacher/classroom/${classInstanceId}`);
  };

  return (
    <a
      href={meetLink}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      className={`inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[15px] font-semibold transition ${highlighted ? "bg-[#c8892a] text-white shadow-[0_6px_14px_-4px_rgba(168,116,18,0.55)] hover:bg-[#b07720]" : "border border-[#1a1714]/70 bg-white text-[#1a1714] hover:bg-[#f8f1e6]"}`}
    >
      <Video className="h-5 w-5" /> Join Class
    </a>
  );
}
