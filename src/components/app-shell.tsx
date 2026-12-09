"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BookOpen,
  Briefcase,
  GitCompare,
  LogOut,
  MoreHorizontal,
  Shield,
  TrendingUp,
  Trophy,
  User,
  X,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import type { ProfileRow } from "@/lib/supabase/types";

interface AppShellProps {
  profile: ProfileRow | null;
  configured: boolean;
  children: React.ReactNode;
}

export function AppShell({ profile, configured, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);

  const desktopNav = [
    { href: "/", label: "דירוג", icon: Trophy },
    { href: "/portfolio", label: "התיק שלי", icon: Briefcase },
    { href: "/market", label: "שוק", icon: Activity },
    { href: "/compare", label: "השוואה", icon: GitCompare },
    { href: "/stocks", label: "מניות", icon: TrendingUp },
    { href: "/rules", label: "חוקים", icon: BookOpen },
    ...(profile?.is_admin ? [{ href: "/admin", label: "אדמין", icon: Shield }] : []),
  ];

  // Mobile bottom navigation per docs/DESIGN.md §4: דירוג · התיק שלי · שוק · עוד
  const mobilePrimary = [
    { href: "/", label: "דירוג", icon: Trophy },
    { href: "/portfolio", label: "התיק שלי", icon: Briefcase },
    { href: "/market", label: "שוק", icon: Activity },
  ];

  const mobileMoreItems = [
    { href: "/compare", label: "השוואת מתמודדים", icon: GitCompare },
    { href: "/stocks", label: "כל המניות", icon: TrendingUp },
    { href: "/rules", label: "חוקי התחרות", icon: BookOpen },
    ...(profile?.is_admin ? [{ href: "/admin", label: "אדמין", icon: Shield }] : []),
  ];

  const isMoreActive = mobileMoreItems.some((i) => pathname.startsWith(i.href));

  async function handleSignOut() {
    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      {!configured && (
        <div className="border-b bg-accent/70 px-4 py-1.5 text-center text-xs text-accent-foreground">
          מצב תצוגה מקומית (דמו) — חברו את משתני הסביבה של Supabase ב-<code className="ltr-num font-mono">.env.local</code> לשמירה והתחברות חיה.
        </div>
      )}

      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-5">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <Logo className="size-5" />
              <span>מסודרים</span>
              <span className="ltr-num text-xs font-medium text-muted-foreground">2027</span>
            </Link>

            <nav className="hidden items-center gap-0.5 md:flex" aria-label="ניווט ראשי">
              {desktopNav.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {profile ? (
              <>
                <div className="flex items-center gap-2 rounded-full border bg-background px-2.5 py-1 text-xs">
                  <User className="size-3.5 text-muted-foreground" />
                  <span className="max-w-[120px] truncate font-medium">
                    {profile.display_name}
                  </span>
                </div>
                {configured && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={handleSignOut}
                    aria-label="התנתקות"
                    title="התנתקות"
                  >
                    <LogOut className="size-4" />
                  </Button>
                )}
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                כניסה
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-24 md:pb-10">
        {children}
      </main>

      {/* Mobile "More" Drawer */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="fixed inset-x-0 bottom-14 mx-auto max-w-md rounded-t-2xl border-t bg-card p-3 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-xs font-semibold text-muted-foreground">עוד מסכים</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="סגור"
                className="rounded-md p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {mobileMoreItems.map((item) => {
                const active = pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
                      active
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    <Icon className="size-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom navigation bar (DESIGN §4: דירוג · התיק שלי · שוק · עוד) */}
      <nav
        aria-label="ניווט תחתון"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {mobilePrimary.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
              moreOpen || isMoreActive ? "text-primary" : "text-muted-foreground",
            )}
          >
            <MoreHorizontal className="size-4" />
            <span>עוד</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
