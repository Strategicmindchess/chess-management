import { FileText } from "lucide-react";

export function AcademyDocumentCard({ title, description, document, featured = false }: {
  title: string;
  description: string;
  document: "coach-policy" | "holiday-policy" | "level-assessment";
  featured?: boolean;
}) {
  const href = "/api/member-documents/" + document;
  return (
    <section className={featured
      ? "w-full rounded-2xl border border-amber-200 dark:border-amber-700 bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-[#302214] dark:via-[#241910] dark:to-[#302214] p-6 sm:p-10 space-y-6 shadow-sm"
      : "rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111723] p-5 space-y-3"}>
      <h2 className={`flex items-start gap-3 font-bold text-slate-900 dark:text-white ${featured ? "text-2xl sm:text-3xl lg:text-4xl leading-tight" : ""}`}><FileText className={featured ? "h-9 w-9 sm:h-11 sm:w-11 shrink-0 text-amber-700 dark:text-amber-300" : "h-5 w-5 shrink-0"} />{title}</h2>
      <p className={`${featured ? "max-w-3xl text-base sm:text-lg leading-relaxed" : "text-sm"} text-slate-600 dark:text-slate-400`}>{description}</p>
      <div className={`flex flex-wrap gap-4 font-semibold ${featured ? "text-base" : "text-sm"} text-blue-700 dark:text-blue-300`}>
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={"View " + title + " PDF"} className={featured ? "inline-flex min-h-12 w-full sm:w-auto items-center justify-center rounded-xl bg-amber-700 px-6 py-3 text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 transition-colors" : undefined}>View PDF</a>
        <a href={href + "?download=1"} download aria-label={"Download " + title + " PDF"} className={featured ? "inline-flex min-h-12 w-full sm:w-auto items-center justify-center rounded-xl border border-amber-300 dark:border-amber-700 px-6 py-3 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 transition-colors" : undefined}>Download PDF</a>
      </div>
    </section>
  );
}
