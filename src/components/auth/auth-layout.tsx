import type { ReactNode } from "react";
import Image from "next/image";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f6ecdd] px-4 py-12 dark:bg-[#1d140f]">
      <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-amber-300/20 blur-3xl dark:bg-amber-500/10" />
      <div className="pointer-events-none absolute -right-16 -bottom-32 h-96 w-96 rounded-full bg-orange-900/10 blur-3xl dark:bg-orange-900/15" />
      <div className="pointer-events-none absolute top-1/3 right-10 h-40 w-40 rounded-full bg-amber-400/10 blur-2xl dark:bg-amber-500/10" />

      <div className="relative w-full max-w-md">
        <div className="mb-6 text-center text-[#382316] dark:text-[#f8efe2]">
          <div className="mx-auto mb-3 inline-flex h-[84px] items-center justify-center overflow-hidden rounded-2xl border border-[#eadcc8] bg-[#1c1108] px-4 shadow-md">
            {/* Logo is white-on-black; screen blending drops the black onto the dark tile. */}
            <Image src="/image.png" alt="SMC Logo" width={302} height={171} className="h-[84px] w-auto object-contain mix-blend-screen" priority />
          </div>
          <p className="text-sm font-medium text-[#695746] dark:text-[#d0bda5]">
            Strategic Mind Chess
          </p>
        </div>

        <div className="rounded-3xl border border-[#eadcc8] bg-[#fffdf9] p-8 shadow-[0_24px_70px_rgba(56,35,22,0.14)] dark:border-[#503823] dark:bg-[#2b1d15]">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-[#21170f] dark:text-[#fff8ed]">{title}</h1>
            {subtitle && (
              <p className="mt-1 text-sm text-slate-500 dark:text-[#d0bda5]">{subtitle}</p>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

