import { Mail } from "lucide-react";

export const SUPPORT_EMAIL = "support@smchess.in";
export const HEAD_COACH_EMAIL = "head_coach@smchess.in";

/** An email address that opens the visitor's own mail app with the address filled in. */
export function EmailLink({ email, className = "" }: { email: string; className?: string }) {
  return (
    <a href={`mailto:${email}`} className={`inline-flex items-center gap-2 font-semibold text-[#8a5f12] underline-offset-2 hover:underline ${className}`}>
      <Mail className="h-4 w-4 shrink-0" /> <span className="break-all">{email}</span>
    </a>
  );
}
