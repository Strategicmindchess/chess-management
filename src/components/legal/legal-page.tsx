import Link from "next/link";
import type { ReactNode } from "react";

const linkClass = "font-medium text-brand-600 underline underline-offset-4";

export function LegalPage({
  title,
  details,
  lines,
  related,
}: {
  title: string;
  details?: ReactNode;
  lines: readonly string[];
  related: { href: string; label: string };
}) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
      <nav aria-label="Legal pages" className="mb-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link href="/login" className={linkClass}>Back to sign in</Link>
        <Link href={related.href} className={linkClass}>{related.label}</Link>
      </nav>
      <article className="space-y-4 break-words text-base leading-relaxed">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {details}
        {lines.map((line, index) => {
          if (!line.trim()) return null;
          if (/^\d+\. /.test(line)) {
            return <h2 key={index} className="pt-4 text-xl font-semibold">{line}</h2>;
          }
          return <p key={index}>{line}</p>;
        })}
      </article>
    </main>
  );
}
