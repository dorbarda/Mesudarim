import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { BookOpen, Lock } from "lucide-react";
import { Logo } from "@/components/logo";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "כניסה · מסודרים 2027",
  description: "התחברות לתחרות ההשקעות של מסודרים 2027",
};

async function LoginCardInner({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const nextPath = params.next || "/portfolio";
  const hasError = params.error === "auth_failed";

  return (
    <Card className="w-full max-w-sm border shadow-xs">
      <CardContent className="flex flex-col items-center gap-6 px-6 py-8 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10">
            <Logo className="size-7" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">מסודרים 2027</h1>
            <p className="text-sm text-muted-foreground">
              תחרות ההשקעות השנתית של הקבוצה
            </p>
          </div>
        </div>

        {hasError && (
          <div className="w-full rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            ההתחברות לא הושלמה. נסו להתחבר שוב.
          </div>
        )}

        <div className="w-full space-y-3">
          <GoogleSignInButton nextPath={nextPath} />
          <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="size-3.5" />
            <span>כניסה למשתתפים מאושרים בלבד</span>
          </p>
        </div>

        <div className="w-full border-t pt-4">
          <Link
            href="/rules"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <BookOpen className="size-3.5" />
            <span>קריאת חוקי התחרות ולוח הזמנים</span>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense
        fallback={
          <Card className="w-full max-w-sm border shadow-xs">
            <CardContent className="flex flex-col items-center gap-4 px-6 py-10">
              <Logo className="size-7" />
              <p className="text-sm text-muted-foreground">טוען…</p>
            </CardContent>
          </Card>
        }
      >
        <LoginCardInner searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
