"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/enums";
import { NAV_SECTIONS, NAV_ITEMS } from "./nav-config";
import { X, Loader2, ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

export function Sidebar({
  role,
  roleLabel,
  hasBatch = true,
  mobileOpen,
  onClose,
}: {
  role: Role;
  roleLabel: string;
  /** For STUDENT: whether the user is enrolled in any batch. Drives member-vs-student nav. */
  hasBatch?: boolean;
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();

  // Filter nav items by member/batched state (STUDENT role only).
  // Memoized so the reference is stable across renders — otherwise the
  // "auto-expand dropdown" effect below would loop forever on setState.
  const sections = useMemo(() => {
    const raw = NAV_SECTIONS[role] || [{ items: NAV_ITEMS[role] }];
    return raw
      .map((section) => ({
        ...section,
        items: section.items
          .filter((item) => {
            if (item.batchOnly && !hasBatch) return false;
            if (item.memberOnly && hasBatch) return false;
            return true;
          })
          .map((item) =>
            item.subItems
              ? {
                  ...item,
                  subItems: item.subItems.filter((sub) => {
                    if (sub.batchOnly && !hasBatch) return false;
                    if (sub.memberOnly && hasBatch) return false;
                    return true;
                  }),
                }
              : item,
          ),
      }))
      .filter((section) => section.items.length > 0);
  }, [role, hasBatch]);
  const [navigatingHref, setNavigatingHref] = useState<string | null>(null);
  const [openDropdowns, setOpenDropdowns] = useState<Record<string, boolean>>({});

  // Close sidebar on route change & clear pending link
  useEffect(() => {
    setNavigatingHref(null);
    onClose?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  // Auto-expand dropdown if any child matches current pathname
  useEffect(() => {
    sections.forEach((section) => {
      section.items.forEach((item) => {
        if (item.subItems) {
          const isChildActive = item.subItems.some(
            (sub) => pathname === sub.href || (sub.href !== "/admin" && pathname.startsWith(sub.href + "/"))
          );
          const isParentActive = pathname === item.href;
          if (isChildActive || isParentActive) {
            setOpenDropdowns((prev) => ({ ...prev, [item.label]: true }));
          }
        }
      });
    });
  }, [pathname, sections]);

  const toggleDropdown = (label: string) => {
    setOpenDropdowns((prev) => ({
      ...prev,
      [label]: !prev[label],
    }));
  };

  const inner = (
   <aside className="flex w-[268px] shrink-0 flex-col h-full border-r border-[#efe6da] dark:border-[#503823] bg-[#faf5ef] dark:bg-[#241910] overflow-y-auto z-20">
      {/* Mobile close button */}
      <div className="flex lg:hidden items-center justify-between border-b border-[#eee3d6] dark:border-[#503823] px-5 py-3 shrink-0">
        <p className="text-xs font-bold uppercase tracking-wider text-[#9a7c58]">{roleLabel}</p>
        <button
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-[#f4efe4] transition-colors"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav with Sections & Dropdowns */}
      <nav className="flex-1 pr-3 pb-8 pt-6 space-y-1">
        {sections.map((section, sIdx) => (
          <div key={section.title || sIdx} className="space-y-1">
            {section.title && (
              <div className="hidden" />
            )}
            

            {/* Section Items */}
            {section.items.map((item) => {
              const hasSubItems = Boolean(item.subItems && item.subItems.length > 0);
              const isDropdownOpen = Boolean(openDropdowns[item.label]);

              const isChildActive = hasSubItems && item.subItems!.some(
                (sub) => pathname === sub.href || (sub.href !== "/admin" && pathname.startsWith(sub.href + "/"))
              );
              const isDirectActive = pathname === item.href;
              const isItemActive = isDirectActive || isChildActive;
              const isNavigating = navigatingHref === item.href && pathname !== item.href;
              const Icon = item.icon;

              if (hasSubItems) {
                return (
                  <div key={item.label} className="space-y-0.5">
                    {/* Collapsible Dropdown Header */}
                    <button
                      type="button"
                      onClick={() => toggleDropdown(item.label)}
                      className={cn(
                        "group w-full flex items-center justify-between gap-2 rounded-r-xl pl-5 pr-3 py-2 text-[14.5px] font-semibold transition-all duration-200 text-left cursor-pointer",
                        isItemActive
                          ? "smc-nav-active dark:bg-brand-500/15 dark:text-brand-400"
                          : "text-[#1a1714] dark:text-slate-300 hover:bg-[#f4ebde] dark:hover:bg-slate-800/60 dark:hover:text-white"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="smc-nav-icon">
                          <Icon className="h-[19px] w-[19px]" />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </div>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-[#7a6e62] transition-transform duration-200",
                          isDropdownOpen && "rotate-180 text-brand-600"
                        )}
                      />
                    </button>

                    {/* Sub-items list */}
                    {isDropdownOpen && item.subItems && (
                      <div className="ml-[40px] pl-4 border-l border-[#eadcc6] dark:border-slate-800/80 space-y-1 py-1 animate-in fade-in duration-200">
                        {item.subItems.map((sub) => {
                          const isSubActive =
                            pathname === sub.href ||
                            (sub.href !== "/admin" && pathname.startsWith(sub.href + "/"));
                          const isSubNavigating =
                            navigatingHref === sub.href && pathname !== sub.href;

                          return (
                            <Link
                              key={sub.href}
                              href={sub.href}
                              onClick={() => {
                                if (pathname !== sub.href) {
                                  setNavigatingHref(sub.href);
                                }
                                onClose?.();
                              }}
                              className={cn(
                                "group flex items-center justify-between rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-all",
                                isSubActive
                                  ? "bg-[#fbe8c4] text-[#1a1714] dark:bg-brand-500/15 dark:text-brand-400 font-bold"
                                  : "text-[#4a4038] dark:text-slate-400 hover:text-[#1a1714] dark:hover:text-white hover:bg-[#f4ebde] dark:hover:bg-slate-800/40"
                              )}
                            >
                              <span className="truncate">{sub.label}</span>
                              <div className="flex items-center gap-1.5 shrink-0 ml-1">
                                {sub.badge && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                    {sub.badge}
                                  </span>
                                )}
                                {isSubNavigating && (
                                  <Loader2 className="h-3 w-3 animate-spin text-brand-500" />
                                )}
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              // Standard Direct Link Item
              return (
                <div key={item.href} className="space-y-0.5">
                  <Link
                    href={item.href}
                    onClick={() => {
                      if (pathname !== item.href) {
                        setNavigatingHref(item.href);
                      }
                      onClose?.();
                    }}
                    className={cn(
                      "group flex items-center gap-3 rounded-r-xl pl-5 pr-3 py-2 transition-all duration-200",
                      isDirectActive
                        ? "smc-nav-active text-[16px] dark:bg-brand-500/15 dark:text-brand-400"
                        : "text-[14.5px] font-semibold text-[#1a1714] dark:text-slate-300 hover:bg-[#f4ebde] dark:hover:bg-slate-800/60 dark:hover:text-white",
                      isNavigating && "opacity-80"
                    )}
                  >
                    <span className="smc-nav-icon">
                      {isNavigating ? (
                        <Loader2 className="h-[19px] w-[19px] animate-spin text-brand-600 dark:text-brand-400" />
                      ) : (
                        <Icon className="h-[19px] w-[19px]" />
                      )}
                    </span>
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.badge && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                        {item.badge}
                      </span>
                    )}
                    {isNavigating && (
                      <span className="text-[10px] uppercase font-bold tracking-wider text-brand-600 dark:text-brand-400 animate-pulse">
                        Loading
                      </span>
                    )}
                  </Link>
                </div>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar — always visible */}
      <div className="hidden lg:flex lg:w-[268px] lg:shrink-0 sticky top-[88px] h-[calc(100vh-88px)]">
        {inner}
      </div>

      {/* Mobile sidebar + overlay */}
      {mobileOpen && (
        <>
          {/* Backdrop overlay — click to close */}
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
            onClick={onClose}
            aria-hidden="true"
          />
          {/* Slide-in panel */}
          <div className="fixed inset-y-0 left-0 z-50 lg:hidden animate-in slide-in-from-left duration-300">
            {inner}
          </div>
        </>
      )}
    </>
  );
}
