import { FileText } from "lucide-react";

export function AcademyDocumentCard({ title, description, document }: {
  title: string;
  description: string;
  document: "coach-policy" | "holiday-policy" | "level-assessment";
}) {
  const href = "/api/member-documents/" + document;
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111723] p-5 space-y-3">
      <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white"><FileText className="h-5 w-5" />{title}</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">{description}</p>
      <div className="flex flex-wrap gap-4 text-sm font-semibold text-blue-700 dark:text-blue-300">
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={"View " + title + " PDF"}>View PDF</a>
        <a href={href + "?download=1"} download aria-label={"Download " + title + " PDF"}>Download PDF</a>
      </div>
    </section>
  );
}
