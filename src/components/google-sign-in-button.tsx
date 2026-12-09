"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";

export function GoogleSignInButton({ nextPath = "/portfolio" }: { nextPath?: string }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const configured = isSupabaseBrowserConfigured();

  async function handleGoogleLogin() {
    if (!configured) {
      toast.info("Supabase עדיין לא מחובר — נכנסים למצב תצוגה מקומית");
      router.push("/portfolio");
      return;
    }

    try {
      setLoading(true);
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });

      if (error) {
        toast.error("ההתחברות עם Google נכשלה. נסו שוב.");
        setLoading(false);
      }
    } catch {
      toast.error("שגיאה בהתחברות. נסו שוב.");
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      size="lg"
      className="h-11 w-full gap-2.5 text-sm font-medium"
      onClick={handleGoogleLogin}
      disabled={loading}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.44l2.53-2.44C16.79 4.12 14.7 3.2 12.17 3.2 7.21 3.2 3.2 7.22 3.2 12.5s4.01 9.3 8.97 9.3c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.48z"
          />
        </svg>
      )}
      <span>{configured ? "כניסה עם Google" : "המשך למצב תצוגה מקומית"}</span>
    </Button>
  );
}
