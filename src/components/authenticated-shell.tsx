import { Suspense } from "react";
import { getAuthContext } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { Logo } from "@/components/logo";

async function ShellWithAuth({ children }: { children: React.ReactNode }) {
  const { profile, configured } = await getAuthContext();
  return (
    <AppShell profile={profile} configured={configured}>
      {children}
    </AppShell>
  );
}

/**
 * Pure static fallback (no usePathname/cookies) so dynamic routes like
 * /participants/[id] prerender cleanly with Next.js 16.5 Cache Components.
 */
function ShellFallback({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <Logo className="size-5" />
            <span>מסודרים</span>
            <span className="ltr-num text-xs font-medium text-muted-foreground">2027</span>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-5 pb-24 sm:pb-10">
        {children}
      </main>
    </div>
  );
}

export function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback>{children}</ShellFallback>}>
      <ShellWithAuth>{children}</ShellWithAuth>
    </Suspense>
  );
}
