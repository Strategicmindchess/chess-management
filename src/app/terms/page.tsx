import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { termsDetails, termsLines, termsTitle } from "@/components/legal/legal-copy";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage
      title={termsTitle}
      details={<div className="text-sm">{termsDetails.map((line) => <p key={line}>{line}</p>)}</div>}
      lines={termsLines}
      related={{ href: "/privacy-policy", label: "Privacy Policy" }}
    />
  );
}
