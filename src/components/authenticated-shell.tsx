import { Suspense } from "react";
import { getAuthContext } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";

async function ShellWithAuth({ children }: { children: React.ReactNode }) {
  const { profile, configured } = await getAuthContext();
  return (
    <AppShell profile={profile} configured={configured}>
      {children}
    </AppShell>
  );
}

function ShellFallback({ children }: { children: React.ReactNode }) {
  return (
    <AppShell profile={null} configured={true}>
      {children}
    </AppShell>
  );
}

export function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback>{children}</ShellFallback>}>
      <ShellWithAuth>{children}</ShellWithAuth>
    </Suspense>
  );
}
