import type { Metadata, Viewport } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import { LoginScreen } from "@/components/auth/login-screen";
import { isGoogleOAuthConfigured } from "@/services/auth/google-oauth";

const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

// Read the server settings on every visit (shows Google sign-in only when it is set up).
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sign in · Strategic Mind Chess" };
export const viewport: Viewport = { themeColor: "#24160c" };

export default function LoginPage() {
  return <LoginScreen google={isGoogleOAuthConfigured()} className={`${dmSans.variable} ${manrope.variable}`} />;
}
