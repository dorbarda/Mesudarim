import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { BookOpen, Clock } from "lucide-react";
import { getAuthContext } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { PendingActions } from "@/components/pending-actions";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "מחכה לאישור · מסודרים 2027",
  description: "החשבון שלך ממתין לאישור מנהל התחרות",
};

async function PendingContent() {
  const { profile, configured } = await getAuthContext();

  if (configured && !profile) {
    redirect("/login");
  }

  if (profile && (profile.is_approved || profile.is_admin)) {
    redirect("/portfolio");
  }

  return (
    <Card className="w-full max-w-sm border shadow-xs">
      <CardContent className="flex flex-col items-center gap-5 px-6 py-8 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Clock className="size-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold">הגישה לחשבון הושהתה</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            היי {profile?.display_name ?? "חבר"}, הגישה של החשבון שלך לתחרות כרגע אינה פעילה.
            <br />
            אם מדובר בטעות, פנה לדור כדי להפעיל מחדש את החשבון.
          </p>
        </div>

        <PendingActions />

        <div className="w-full border-t pt-4">
          <Link
            href="/rules"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <BookOpen className="size-3.5" />
            <span>בינתיים אפשר לקרוא את החוקים</span>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function PendingPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense
        fallback={
          <Card className="w-full max-w-sm border shadow-xs">
            <CardContent className="flex flex-col items-center gap-4 px-6 py-10">
              <Logo className="size-7" />
              <p className="text-sm text-muted-foreground">בודק סטטוס אישור…</p>
            </CardContent>
          </Card>
        }
      >
        <PendingContent />
      </Suspense>
    </main>
  );
}
