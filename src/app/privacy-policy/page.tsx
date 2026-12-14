import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { privacyLines } from "@/components/legal/legal-copy";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      details={<p>Privacy and data protection summary from section 12 of the <Link href="/terms" className="text-brand-600 underline">Terms of Service</Link>.</p>}
      lines={privacyLines}
      related={{ href: "/terms", label: "Terms of Service" }}
    />
  );
}
