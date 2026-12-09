import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Calendar, CheckCircle2 } from "lucide-react";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "חוקים · מסודרים 2027",
  description: "חוקי תחרות ההשקעות של מסודרים 2027 ולוח הזמנים",
};

interface RuleItem {
  number: number;
  title: string;
  body: string[];
}

// Approved copy from docs/RULES.md (3.12.2026)
const RULES: RuleItem[] = [
  {
    number: 1,
    title: "עד 10 מניות",
    body: ['בוחרים עד 10 ניירות ערך: מניות מארה"ב, מניות מתל אביב, ETF או קריפטו.'],
  },
  {
    number: 2,
    title: "כל מניה עד 20%",
    body: ["המשקלות יחד חייבים להיות בדיוק 100%. לכן צריך לפחות 5 מניות."],
  },
  {
    number: 3,
    title: "מחיר הכניסה הוא מחיר הסגירה",
    body: [
      "בחצי הראשון: מחיר הסגירה של 31.12.2026. בחצי השני: מחיר הסגירה של 30.6.2027.",
    ],
  },
  {
    number: 4,
    title: "הגשה עד 22:00",
    body: [
      "אפשר לשנות את התיק עד 31.12.2026 בשעה 22:00 (שעון ישראל). אחרי זה הוא ננעל.",
      'למה 22:00? כי זו שעה לפני סגירת הבורסה בארה"ב, ואף אחד לא מגיש כשהוא כבר יודע את מחיר הסגירה.',
    ],
  },
  {
    number: 5,
    title: "שינוי באמצע השנה",
    body: [
      "אפשר להחליף את התיק לקראת החצי השני, עד 30.6.2027 בשעה 22:00, לפי אותם חוקים.",
      "מי שלא משנה כלום ממשיך עם אותן מניות ואותם משקלים.",
    ],
  },
  {
    number: 6,
    title: "סודיות",
    body: ["עד הנעילה אף אחד לא רואה מה האחרים בחרו. רואים רק מי כבר הגיש."],
  },
  {
    number: 7,
    title: "איך מחשבים את התשואה",
    body: [
      "תשואה של כל חצי = סכום של (משקל × תשואת המניה).",
      "תשואה שנתית = (1 + חצי ראשון) × (1 + חצי שני) − 1.",
      "התשואה כוללת דיבידנדים, כאילו הם הושקעו מחדש.",
      "ספליטים מתוקנים אוטומטית.",
    ],
  },
  {
    number: 8,
    title: "מניה שנרכשת או נמחקת מהמסחר",
    body: [
      'המניה "קופאת" על מחיר הסגירה האחרון שלה. מאותו יום התשואה שלה לא משתנה.',
    ],
  },
  {
    number: 9,
    title: "מטבע",
    body: [
      "הדירוג לפי התשואה של כל מניה במטבע שלה. תשואה בשקלים, שכוללת את השינוי בשער הדולר, מוצגת בעמודה נפרדת לעניין בלבד.",
    ],
  },
  {
    number: 10,
    title: "תיקו",
    body: [
      "אם שני משתתפים סיימו עם אותה תשואה, מנצח מי שהתיק שלו היה פחות תנודתי. כלומר, מי שהגיע לאותה תוצאה עם פחות סיכון.",
    ],
  },
  {
    number: 11,
    title: "מדדי ייחוס",
    body: [
      'S&P 500 (SPY), נאסד"ק (QQQ) ות"א 125 מופיעים בטבלה, כדי שנראה מי באמת היכה את השוק. הם לא מתחרים על המקום.',
    ],
  },
];

const TIMELINE = [
  { date: "עכשיו עד 31.12.2026, 22:00", event: "בחירת תיק לחצי הראשון", active: true },
  { date: "31.12.2026", event: "מחיר הכניסה לחצי הראשון (סגירה)", active: false },
  { date: "30.6.2027, 22:00", event: "נעילת החצי השני ומחיר הכניסה שלו (סגירה)", active: false },
  { date: "31.12.2027", event: "סיום השנה והכרזת המנצח", active: false },
];

export default function RulesPage() {
  return (
    <AuthenticatedShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">החוקים של מסודרים 2027</h1>
            <p className="text-sm text-muted-foreground">
              כל מה שצריך לדעת לפני שבוחרים את התיק
            </p>
          </div>
          <Link
            href="/portfolio"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <span>לבחירת התיק שלי</span>
            <ArrowLeft className="size-4" />
          </Link>
        </div>

        {/* Timeline card */}
        <Card className="border shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="size-4 text-primary" />
              <span>לוח זמנים</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="relative space-y-4 border-s border-border ps-5">
              {TIMELINE.map((item) => (
                <li key={item.date} className="relative">
                  <span
                    className={`absolute -start-[25px] top-1 flex size-3 rounded-full border-2 ${
                      item.active
                        ? "border-primary bg-primary"
                        : "border-muted-foreground/40 bg-background"
                    }`}
                  />
                  <div className="text-xs font-medium text-primary">{item.date}</div>
                  <div className="text-sm font-medium text-foreground">{item.event}</div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* Numbered rules */}
        <div className="grid gap-3 sm:grid-cols-2">
          {RULES.map((rule) => (
            <Card key={rule.number} className="border shadow-xs">
              <CardContent className="flex items-start gap-3.5 p-4">
                <div className="ltr-num flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                  {rule.number}
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-sm font-semibold leading-snug">{rule.title}</h2>
                  {rule.body.length === 1 ? (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {rule.body[0]}
                    </p>
                  ) : rule.number === 7 ? (
                    <ul className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                      {rule.body.map((line) => (
                        <li key={line} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-1 size-3.5 shrink-0 text-primary/70" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="space-y-1.5">
                      {rule.body.map((line) => (
                        <p key={line} className="text-sm leading-relaxed text-muted-foreground">
                          {line}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AuthenticatedShell>
  );
}
