"use client";

import { useState } from "react";
import { BookOpen, ImageOff } from "lucide-react";

interface CourseImageProps {
  src?: string | null;
  alt: string;
  title?: string;
  className?: string;
  aspectRatio?: string;
}

export default function CourseImage({
  src,
  alt,
  title,
  className = "h-full w-full object-cover transition duration-500 group-hover:scale-105",
  aspectRatio = "16/9",
}: CourseImageProps) {
  const [hasError, setHasError] = useState(false);

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={alt}
        onError={() => setHasError(true)}
        className={className}
        style={{ width: "100%", aspectRatio, objectFit: "cover" }}
      />
    );
  }

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br from-[#3a2412] via-[#24160b] to-[#5a3a1c] text-[#f3c669] transition duration-500 group-hover:scale-105"
      style={{ aspectRatio }}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f3c669]/15 ring-1 ring-[#f3c669]/30">
        <BookOpen className="h-6 w-6 text-[#f3c669]" />
      </div>
      <span className="smc-serif max-w-[85%] truncate text-center text-[15px] font-semibold tracking-wide text-[#fff3dc] px-2">
        {title || alt || "Chess Course"}
      </span>
    </div>
  );
}
