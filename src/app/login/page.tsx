import type { Metadata } from "next";
import Link from "next/link";
import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";
import { isGoogleOAuthConfigured } from "@/services/auth/google-oauth";

// Read the server settings on every visit (shows Google sign-in only when it is set up).
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sign in · SMC CRM" };

export default function LoginPage() {
  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your SMC account">
      <LoginForm google={isGoogleOAuthConfigured()} />
      <nav aria-label="Legal" className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        <Link href="/privacy-policy" className="font-medium text-brand-600 underline">Privacy Policy</Link>
        <Link href="/terms" className="font-medium text-brand-600 underline">Terms of Service</Link>
      </nav>
    </AuthLayout>
  );
}

