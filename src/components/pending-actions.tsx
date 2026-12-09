"use client";

import { useRouter } from "next/navigation";
import { LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";

export function PendingActions() {
  const router = useRouter();

  async function handleSignOut() {
    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex w-full flex-col gap-2 sm:flex-row">
      <Button
        type="button"
        className="flex-1 gap-1.5"
        onClick={() => {
          router.push("/portfolio");
          router.refresh();
        }}
      >
        <RefreshCw className="size-4" />
        <span>בדוק אם אושרתי</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="flex-1 gap-1.5"
        onClick={handleSignOut}
      >
        <LogOut className="size-4" />
        <span>התנתקות</span>
      </Button>
    </div>
  );
}
