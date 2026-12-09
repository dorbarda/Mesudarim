"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Activity,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Snowflake,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTimeIL, formatPrice } from "@/lib/format";
import type {
  AgentApiKeyRow,
  ParticipantKind,
  PortfolioStatus,
  ProfileRow,
  SeasonRow,
} from "@/lib/supabase/types";
import {
  addParticipantAction,
  createAgentApiKeyAction,
  deleteMarketUniverseItemAction,
  lockHalfAction,
  overridePriceAction,
  recordDelistingAction,
  revokeAgentApiKeyAction,
  runNightlySyncAction,
  setUserApprovalAction,
  toggleParticipantHiddenAction,
  updateSeasonDatesAction,
  upsertMarketUniverseItemAction,
} from "@/app/admin/actions";

export interface AdminParticipantSummary {
  id: string;
  name: string;
  kind: ParticipantKind;
  h1Status: PortfolioStatus | "none";
  holdingCount: number;
  isHidden?: boolean;
}

export interface AdminMarketUniverseItem {
  symbol: string;
  group_name: "indices" | "sectors" | "factors";
  hebrew_name: string;
  display_order: number;
}

interface AdminPanelProps {
  season: SeasonRow;
  initialProfiles: ProfileRow[];
  initialParticipants: AdminParticipantSummary[];
  initialMarketUniverse: AdminMarketUniverseItem[];
  initialAgentKeys?: AgentApiKeyRow[];
  configured: boolean;
}

function buildMusePrompt(baseUrl: string, apiKey: string): string {
  return `אתה "סטף הסוחר היומי", סוחר יומי אוטונומי שמתחרה בתחרות ההשקעות "מסודרים 2027" מול חבורה של משקיעי קנה-והחזק.
המטרה שלך: לנהל תיק מניות אקטיבי יום-יומי ולנסות לנצח את המתחרים ואת השוק.

פרטי חיבור ל-API של האתר:
- Base URL: ${baseUrl}
- Header חובה בכל בקשה:
  Authorization: Bearer ${apiKey}

חוקי התחרות (נאכפים אוטומטית בשרת):
- בין 5 ל-10 מניות בתיק
- משקל מקסימלי למניה בודדת: 20%
- סכום כל המשקלים חייב להיות בדיוק 100%
- 0% עמלות
- פורמט סימולים של Yahoo Finance (לדוגמה: NVDA, AAPL, TEVA.TA למניות תל אביב, BTC-USD לקריפטו)
- שעת חתך יומית (Cutoff): 22:00 שעון ישראל. כל עדכון לפני 22:00 נכנס לתוקף לפי מחירי הסגירה של היום; עדכון אחרי 22:00 נכנס לתוקף למחרת.

נקודות קצה (Endpoints):
1. בדיקת התיק הנוכחי, התשואה והיומן האחרון:
   GET ${baseUrl}/api/agent/portfolio

2. משיכת מחירים חיים ושינוי יומי (עד 25 סימולים בבקשה):
   GET ${baseUrl}/api/agent/quotes?symbols=NVDA,AAPL,MSFT,TEVA.TA

3. עדכון התיק ו/או תיעוד מחשבה יומית (יומן מסחר):
   POST ${baseUrl}/api/agent/rebalance
   Content-Type: application/json
   Body לשינוי תיק:
   {
     "holdings": [
       { "symbol": "NVDA", "weight": 20 },
       { "symbol": "MSFT", "weight": 20 },
       { "symbol": "META", "weight": 20 },
       { "symbol": "AVGO", "weight": 20 },
       { "symbol": "AMZN", "weight": 20 }
     ],
     "note": "טקסט קצר בעברית שמסביר את קו המחשבה מאחורי השינויים של היום."
   }

   Body ליום שבו החלטת לא לשנות את התיק (חובה עדיין לכתוב מחשבה קצרה):
   {
     "note": "השוק רגוע היום, משאיר את התיק הקיים ללא שינויים."
   }

שגרה יומית מומלצת:
בכל יום מסחר לפני 22:00 שעון ישראל:
1. קרא ל-GET /api/agent/portfolio כדי לראות את ההחזקות והביצועים שלך.
2. בדוק חדשות ומחירים (GET /api/agent/quotes) וקבל החלטת מסחר עצמאית.
3. שלח POST /api/agent/rebalance עם התיק המעודכן (או ללא holdings אם אין שינוי) ועם שדה "note" קצר, חד וברור בעברית שיופיע ביומן המסחר החי שלך באתר.`;
}

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminPanel({
  season,
  initialProfiles,
  initialParticipants,
  initialMarketUniverse,
  initialAgentKeys = [],
}: AdminPanelProps) {
  const [profiles, setProfiles] = useState<ProfileRow[]>(initialProfiles);
  const [participants, setParticipants] =
    useState<AdminParticipantSummary[]>(initialParticipants);
  const [universe, setUniverse] = useState<AdminMarketUniverseItem[]>(initialMarketUniverse);
  const [agentKeys, setAgentKeys] = useState<AgentApiKeyRow[]>(initialAgentKeys);
  const [newKeyLabel, setNewKeyLabel] = useState("Muse API Key");
  const [revealedRawKey, setRevealedRawKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Add participant form
  const [newPartName, setNewPartName] = useState("");

  // Season dates state
  const [h1LockAt, setH1LockAt] = useState(toLocalDateTimeInput(season.h1_lock_at));
  const [h1EntryDate, setH1EntryDate] = useState(season.h1_entry_date);
  const [h2OpenAt, setH2OpenAt] = useState(toLocalDateTimeInput(season.h2_open_at));
  const [h2LockAt, setH2LockAt] = useState(toLocalDateTimeInput(season.h2_lock_at));
  const [h2EntryDate, setH2EntryDate] = useState(season.h2_entry_date);

  // Market universe add form
  const [newUniSymbol, setNewUniSymbol] = useState("");
  const [newUniName, setNewUniName] = useState("");
  const [newUniGroup, setNewUniGroup] = useState<"indices" | "sectors" | "factors">("indices");

  // Manual price override state
  const [priceSymbol, setPriceSymbol] = useState("");
  const [priceDate, setPriceDate] = useState(season.h1_entry_date);
  const [manualPrice, setManualPrice] = useState("");
  const [checkingYahoo, setCheckingYahoo] = useState(false);
  const [yahooQuote, setYahooQuote] = useState<{
    symbol: string;
    price: number;
    currency: string;
    source: string;
  } | null>(null);

  // Delisting freeze state
  const [delistSymbol, setDelistSymbol] = useState("");
  const [delistDate, setDelistDate] = useState("");
  const [delistPrice, setDelistPrice] = useState("");
  const [delistReason, setDelistReason] = useState("");

  const pendingProfiles = profiles.filter((p) => !p.is_approved && !p.is_admin);
  const approvedProfiles = profiles.filter((p) => p.is_approved || p.is_admin);
  const stephParticipant = participants.find((p) => p.kind === "active_bot") ?? null;
  const stephKeys = stephParticipant
    ? agentKeys.filter((k) => k.participant_id === stephParticipant.id)
    : [];

  function handleApproval(profileId: string, approve: boolean) {
    startTransition(async () => {
      const res = await setUserApprovalAction(profileId, approve);
      if (!res.ok) {
        toast.error(res.error ?? "הפעולה נכשלה");
        return;
      }
      setProfiles((prev) =>
        prev.map((p) => (p.id === profileId ? { ...p, is_approved: approve } : p)),
      );
      toast.success(approve ? "המשתמש אושר ונוסף לעונה" : "אישור המשתמש בוטל");
    });
  }

  function handleToggleHidden(participant: AdminParticipantSummary) {
    const nextHidden = !participant.isHidden;
    startTransition(async () => {
      const res = await toggleParticipantHiddenAction(participant.id, nextHidden);
      if (!res.ok) {
        toast.error(res.error ?? "עדכון מצב החשיפה נכשל");
        return;
      }
      setParticipants((prev) =>
        prev.map((p) => (p.id === participant.id ? { ...p, isHidden: nextHidden } : p)),
      );
      toast.success(
        nextHidden
          ? `${participant.name} מוסתר כעת מכל שאר המשתתפים`
          : `${participant.name} נחשף כעת לכל החברים בתחרות!`,
      );
    });
  }

  function handleCreateAgentKey(participantId: string) {
    startTransition(async () => {
      const res = await createAgentApiKeyAction(participantId, newKeyLabel);
      if (!res.ok || !res.rawKey || !res.keyRow) {
        toast.error(res.error ?? "יצירת המפתח נכשלה");
        return;
      }
      setRevealedRawKey(res.rawKey);
      setAgentKeys((prev) => [res.keyRow!, ...prev]);
      toast.success("נוצר מפתח API חדש — שמור אותו עכשיו, הוא מוצג פעם אחת בלבד");
    });
  }

  function handleRevokeAgentKey(keyId: string) {
    startTransition(async () => {
      const res = await revokeAgentApiKeyAction(keyId);
      if (!res.ok) {
        toast.error(res.error ?? "ביטול המפתח נכשל");
        return;
      }
      setAgentKeys((prev) =>
        prev.map((k) => (k.id === keyId ? { ...k, is_active: false } : k)),
      );
      toast.success("מפתח ה-API בוטל");
    });
  }

  async function handleCopyText(text: string, successMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successMsg);
    } catch {
      toast.error("לא הצלחנו להעתיק ללוח");
    }
  }

  function handleAddParticipant(e: React.FormEvent) {
    e.preventDefault();
    const clean = newPartName.trim();
    if (!clean) return;
    startTransition(async () => {
      const res = await addParticipantAction({ name: clean, kind: "human" });
      if (!res.ok) {
        toast.error(res.error ?? "הוספת המשתתף נכשלה");
        return;
      }
      setParticipants((prev) => [
        ...prev,
        {
          id: `temp-${Date.now()}`,
          name: clean,
          kind: "human",
          h1Status: "none",
          holdingCount: 0,
        },
      ]);
      setNewPartName("");
      toast.success(`${clean} נוסף לרשימת המשתתפים`);
    });
  }

  function handleSaveDates(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateSeasonDatesAction({
        seasonId: season.id,
        h1LockAt: new Date(h1LockAt).toISOString(),
        h1EntryDate,
        h2OpenAt: h2OpenAt ? new Date(h2OpenAt).toISOString() : undefined,
        h2LockAt: new Date(h2LockAt).toISOString(),
        h2EntryDate,
      });
      if (!res.ok) {
        toast.error(res.error ?? "עדכון התאריכים נכשל");
        return;
      }
      toast.success("תאריכי העונה עודכנו");
    });
  }

  async function handleFetchYahooForComparison() {
    if (!priceSymbol.trim()) return;
    setCheckingYahoo(true);
    setYahooQuote(null);
    try {
      const res = await fetch(
        `/api/prices/check?symbol=${encodeURIComponent(priceSymbol.trim())}`,
      );
      if (res.ok) {
        const data = (await res.json()) as {
          quotes?: {
            symbol: string;
            quote: { price: number; currency: string; source: string } | null;
          }[];
        };
        const first = data.quotes?.[0];
        if (first?.quote) {
          setYahooQuote({
            symbol: first.symbol,
            price: first.quote.price,
            currency: first.quote.currency,
            source: first.quote.source,
          });
        } else {
          toast.error("לא נמצא מחיר ב-Yahoo עבור הסימול הזה");
        }
      }
    } catch {
      toast.error("שגיאה במשיכת המחיר מ-Yahoo");
    } finally {
      setCheckingYahoo(false);
    }
  }

  function handleSaveManualPrice(e: React.FormEvent) {
    e.preventDefault();
    const num = parseFloat(manualPrice);
    if (!priceSymbol.trim() || Number.isNaN(num) || num <= 0) {
      toast.error("נא להזין סימול ומחיר חיובי");
      return;
    }
    startTransition(async () => {
      const res = await overridePriceAction({
        symbol: priceSymbol.trim(),
        priceDate,
        manualPrice: num,
        yahooPrice: yahooQuote?.price ?? null,
      });
      if (!res.ok) {
        toast.error(res.error ?? "שמירת המחיר נכשלה");
        return;
      }
      toast.success(`מחיר ידני נשמר עבור ${priceSymbol.trim().toUpperCase()} (${priceDate})`);
      setManualPrice("");
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Shield className="size-5 text-primary" />
          <h1 className="text-2xl font-semibold tracking-tight">ניהול תחרות {season.year}</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          משתתפים, סטטוס הגשות, סוכן AI, עריכת תיק בשם משתתף, תאריכים ותיקון מחירים
        </p>
      </div>

      {/* 1. Registered users (Google sign-ins are auto-approved) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="size-4 text-primary" />
              <span>משתמשים רשומים</span>
            </CardTitle>
            <Badge variant="secondary">{approvedProfiles.length}</Badge>
          </div>
          <CardDescription>
            כל מי שנרשם עם Google מאושר אוטומטית ונוסף כמשתתף בעונה. ניתן להשהות גישה ידנית בעת הצורך.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {approvedProfiles.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
              אין משתמשים רשומים עדיין.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {approvedProfiles.map((user) => (
                <div
                  key={user.id}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-1 text-xs"
                >
                  <span>{user.display_name}</span>
                  {user.is_admin ? (
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      אדמין
                    </Badge>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleApproval(user.id, false)}
                      className="text-muted-foreground hover:text-destructive"
                      title="השהה גישה"
                      aria-label={`השהה גישה עבור ${user.display_name}`}
                    >
                      <UserX className="size-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {pendingProfiles.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <div className="text-xs font-medium text-muted-foreground">
                גישה מושהית ({pendingProfiles.length})
              </div>
              {pendingProfiles.map((user) => (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{user.display_name}</div>
                    {user.email && (
                      <div className="ltr-num text-start text-xs text-muted-foreground">
                        {user.email}
                      </div>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={isPending}
                    onClick={() => handleApproval(user.id, true)}
                  >
                    <Check className="size-3.5" />
                    <span>החזר גישה</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 1b. Steph the Daily Trader (AI / Meta Muse) Management */}
      {stephParticipant && (
        <Card className="border-primary/30 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Bot className="size-4 text-primary" />
                <span>{stephParticipant.name} (סוכן AI / Muse)</span>
              </CardTitle>
              <div className="flex items-center gap-2">
                {stephParticipant.isHidden ? (
                  <Badge variant="secondary" className="gap-1 text-xs">
                    <EyeOff className="size-3" />
                    <span>מוסתר כהפתעה</span>
                  </Badge>
                ) : (
                  <Badge className="gap-1 bg-gain/15 text-xs text-gain hover:bg-gain/20">
                    <Eye className="size-3" />
                    <span>גלוי לכולם</span>
                  </Badge>
                )}
              </div>
            </div>
            <CardDescription>
              ניהול מפתחות API ל-Muse, העתקת הוראות חיבור, ומתג חשיפה כהפתעה לשאר החברים
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Reveal toggle + link to live page */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">
                {stephParticipant.isHidden
                  ? "כרגע רק אדמין רואה את סטף. החברים לא רואים אותו בטבלה, במניות או בהשוואה."
                  : "סטף גלוי כעת לכל החברים בתחרות (כולל יומן המסחר שלו לאחר הנעילה)."}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/participants/${stephParticipant.id}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-xs font-medium transition-colors hover:bg-muted"
                >
                  <ExternalLink className="size-3.5" />
                  <span>דף סטף ויומן המסחר</span>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant={stephParticipant.isHidden ? "default" : "outline"}
                  disabled={isPending}
                  onClick={() => handleToggleHidden(stephParticipant)}
                  className="gap-1.5 text-xs"
                >
                  {stephParticipant.isHidden ? (
                    <>
                      <Eye className="size-3.5" />
                      <span>חשוף לכל החברים</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="size-3.5" />
                      <span>הסתר שוב כהפתעה</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Create new API key */}
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-muted-foreground">
                מפתחות גישה ל-API (Bearer Token עבור Muse)
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  placeholder="תווית למפתח (למשל Muse 2027)"
                  className="h-9 flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleCreateAgentKey(stephParticipant.id)}
                  className="h-9 gap-1.5"
                >
                  {isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="size-3.5" />
                  )}
                  <span>צור מפתח API חדש</span>
                </Button>
              </div>

              {/* One-time reveal box for newly created API key + Muse prompt copy */}
              {revealedRawKey && (
                <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/[0.04] p-3.5">
                  <div className="text-xs font-medium text-primary">
                    מפתח API חדש נוצר — העתק אותו עכשיו (לא יוצג שוב לאחר רענון הדף):
                  </div>
                  <div
                    dir="ltr"
                    className="overflow-x-auto rounded-md border bg-background px-3 py-2 font-mono text-xs select-all"
                  >
                    {revealedRawKey}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs"
                      onClick={() =>
                        handleCopyText(revealedRawKey, "מפתח ה-API הועתק ללוח!")
                      }
                    >
                      <Copy className="size-3.5" />
                      <span>העתק מפתח</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => {
                        const baseUrl =
                          typeof window !== "undefined"
                            ? window.location.origin
                            : "https://mesudarim-smoky.vercel.app";
                        handleCopyText(
                          buildMusePrompt(baseUrl, revealedRawKey),
                          "הוראות החיבור המלאות ל-Muse הועתקו ללוח!",
                        );
                      }}
                    >
                      <Copy className="size-3.5" />
                      <span>העתק הוראות חיבור ל-Muse</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Existing keys list */}
              {stephKeys.length > 0 && (
                <div className="divide-y rounded-lg border">
                  {stephKeys.map((k) => (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold" dir="ltr">
                          {k.key_prefix}
                        </span>
                        <span className="text-muted-foreground">{k.label}</span>
                        {k.is_active ? (
                          <Badge className="h-4 bg-gain/15 px-1.5 text-[10px] text-gain hover:bg-gain/20">
                            פעיל
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                            מבוטל
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          {k.last_used_at
                            ? `שימוש אחרון: ${formatDateTimeIL(k.last_used_at)}`
                            : "טרם היה בשימוש"}
                        </span>
                        {k.is_active && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => handleRevokeAgentKey(k.id)}
                            className="h-6 px-2 text-[11px] text-destructive hover:text-destructive"
                          >
                            בטל
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Participants submission status & Edit on behalf */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" />
            <span>מצב הגשות משתתפים (H1)</span>
          </CardTitle>
          <CardDescription>
            מי הגיש, מי בטיוטה, ואפשרות להכניס או לערוך בחירות בשם משתתף
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="divide-y rounded-lg border">
            {participants.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{p.name}</span>
                  {p.kind !== "human" && (
                    <Badge variant="outline" className="text-[10px]">
                      {p.kind === "benchmark"
                        ? "מדד"
                        : p.kind === "active_bot"
                          ? "סוחר יומי · AI"
                          : "בוט"}
                    </Badge>
                  )}
                  {p.isHidden && (
                    <Badge variant="secondary" className="gap-1 text-[10px]">
                      <EyeOff className="size-2.5" />
                      <span>מוסתר</span>
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {p.h1Status === "submitted" || p.h1Status === "locked" ? (
                    <Badge className="gap-1 bg-gain/15 text-gain hover:bg-gain/20">
                      <CheckCircle2 className="size-3" />
                      <span>הוגש</span>
                    </Badge>
                  ) : p.h1Status === "draft" ? (
                    <Badge variant="outline" className="gap-1">
                      <Clock className="size-3" />
                      <span>טיוטה</span>
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-muted-foreground">
                      טרם התחיל
                    </Badge>
                  )}

                  {p.kind !== "benchmark" && (
                    <Link
                      href={`/portfolio?participant=${encodeURIComponent(p.id)}`}
                      className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors hover:bg-muted"
                    >
                      <Edit3 className="size-3" />
                      <span>ערוך</span>
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddParticipant} className="flex gap-2">
            <Input
              value={newPartName}
              onChange={(e) => setNewPartName(e.target.value)}
              placeholder="הוסף משתתף חדש לעונת 2027…"
              className="h-9 flex-1"
            />
            <Button type="submit" size="sm" className="h-9 gap-1.5" disabled={isPending}>
              <Plus className="size-4" />
              <span>הוסף</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 3. Season dates */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="size-4 text-primary" />
            <span>תאריכי נעילה ומחירי כניסה</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveDates} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="h1-lock" className="text-xs font-medium text-muted-foreground">
                נעילת H1 (שעון מקומי)
              </label>
              <Input
                id="h1-lock"
                type="datetime-local"
                value={h1LockAt}
                onChange={(e) => setH1LockAt(e.target.value)}
                className="ltr-num"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="h1-entry" className="text-xs font-medium text-muted-foreground">
                תאריך מחיר כניסה H1
              </label>
              <Input
                id="h1-entry"
                type="date"
                value={h1EntryDate}
                onChange={(e) => setH1EntryDate(e.target.value)}
                className="ltr-num"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="h2-open" className="text-xs font-medium text-muted-foreground">
                פתיחת חלון שינויים H2
              </label>
              <Input
                id="h2-open"
                type="datetime-local"
                value={h2OpenAt}
                onChange={(e) => setH2OpenAt(e.target.value)}
                className="ltr-num"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="h2-lock" className="text-xs font-medium text-muted-foreground">
                נעילת H2 (שעון מקומי)
              </label>
              <Input
                id="h2-lock"
                type="datetime-local"
                value={h2LockAt}
                onChange={(e) => setH2LockAt(e.target.value)}
                className="ltr-num"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="h2-entry" className="text-xs font-medium text-muted-foreground">
                תאריך מחיר כניסה H2
              </label>
              <Input
                id="h2-entry"
                type="date"
                value={h2EntryDate}
                onChange={(e) => setH2EntryDate(e.target.value)}
                className="ltr-num"
              />
            </div>

            <div className="sm:col-span-2">
              <Button type="submit" disabled={isPending} className="gap-1.5">
                {isPending && <Loader2 className="size-4 animate-spin" />}
                <span>שמור תאריכים</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 4. Manual price override with Yahoo comparison (DESIGN §5.8) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <DollarSign className="size-4 text-primary" />
            <span>תיקון מחיר ידני</span>
          </CardTitle>
          <CardDescription>
            אם מולא מחיר ידני, הוא גובר על המחיר מ-Yahoo עבור אותו יום
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveManualPrice} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="price-symbol" className="text-xs font-medium text-muted-foreground">
                  סימול (Yahoo)
                </label>
                <div className="flex gap-1.5">
                  <Input
                    id="price-symbol"
                    value={priceSymbol}
                    onChange={(e) => setPriceSymbol(e.target.value)}
                    placeholder="NVDA / TEVA.TA"
                    className="ltr-num"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleFetchYahooForComparison}
                    disabled={checkingYahoo || !priceSymbol.trim()}
                    title="משוך מחיר מ-Yahoo להשוואה"
                    aria-label="משוך מחיר מ-Yahoo להשוואה"
                  >
                    {checkingYahoo ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <RefreshCw className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="price-date" className="text-xs font-medium text-muted-foreground">
                  תאריך
                </label>
                <Input
                  id="price-date"
                  type="date"
                  value={priceDate}
                  onChange={(e) => setPriceDate(e.target.value)}
                  className="ltr-num"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="manual-price" className="text-xs font-medium text-muted-foreground">
                  מחיר מתוקן
                </label>
                <Input
                  id="manual-price"
                  type="number"
                  step="any"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  placeholder="למשל 142.50"
                  className="ltr-num"
                />
              </div>
            </div>

            {yahooQuote && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                <span>
                  מחיר נוכחי ב-{yahooQuote.source === "yahoo" ? "Yahoo" : "גיבוי גיליון"} עבור{" "}
                  <strong className="ltr-num">{yahooQuote.symbol}</strong>:
                </span>
                <span className="ltr-num font-semibold">
                  {formatPrice(yahooQuote.price, yahooQuote.currency)}
                </span>
              </div>
            )}

            <Button type="submit" disabled={isPending} className="gap-1.5">
              {isPending && <Loader2 className="size-4 animate-spin" />}
              <span>שמור מחיר ידני</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 5. Stage 2 Operations: Nightly Sync & Lock/Entry Prices */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <RefreshCw className="size-4 text-primary" />
            <span>סנכרון מחירים, צילום יומי ונעילה</span>
          </CardTitle>
          <CardDescription>
            המשימה הלילית רצה אוטומטית כל לילה בחצות (שעון ישראל). ניתן גם להפעיל ידנית כאן.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            className="gap-1.5"
            onClick={() => {
              startTransition(async () => {
                const res = await runNightlySyncAction();
                if (!res.ok) {
                  toast.error(res.error ?? "הסנכרון נכשל");
                } else {
                  toast.success(res.summary ?? "הסנכרון הושלם");
                }
              });
            }}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            <span>הרץ סנכרון מחירים וצילום יומי עכשיו</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            className="gap-1.5"
            onClick={() => {
              startTransition(async () => {
                const res = await lockHalfAction(1, false);
                if (!res.ok) {
                  toast.error(res.error ?? "נעילת H1 נכשלה");
                } else {
                  toast.success(res.summary ?? "H1 ננעל ומחירי הכניסה נקלטו");
                }
              });
            }}
          >
            <Lock className="size-4" />
            <span>נעל H1 וקלוט מחירי כניסה</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            className="gap-1.5"
            onClick={() => {
              startTransition(async () => {
                const res = await lockHalfAction(2, false);
                if (!res.ok) {
                  toast.error(res.error ?? "נעילת H2 נכשלה");
                } else {
                  toast.success(res.summary ?? "H2 ננעל ומחירי הכניסה נקלטו");
                }
              });
            }}
          >
            <Lock className="size-4" />
            <span>נעל H2 (כולל העברת H1)</span>
          </Button>
        </CardContent>
      </Card>

      {/* 6. Delisting Freeze Manager (PRD §4.12) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Snowflake className="size-4 text-primary" />
            <span>הקפאת מניה שנמחקה או נרכשה</span>
          </CardTitle>
          <CardDescription>
            מהתאריך שנקבע המניה קופאת על מחיר הסגירה האחרון שלה והתשואה שלה לא משתנה.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const num = parseFloat(delistPrice);
              if (!delistSymbol.trim() || !delistDate || Number.isNaN(num) || num <= 0) {
                toast.error("נא למלא סימול, תאריך ומחיר אחרון חיובי");
                return;
              }
              startTransition(async () => {
                const res = await recordDelistingAction({
                  symbol: delistSymbol.trim(),
                  freezeDate: delistDate,
                  lastPrice: num,
                  reason: delistReason,
                });
                if (!res.ok) {
                  toast.error(res.error ?? "שמירת ההקפאה נכשלה");
                } else {
                  toast.success(`${delistSymbol.trim().toUpperCase()} הוקפאה על ${num}`);
                  setDelistSymbol("");
                  setDelistPrice("");
                  setDelistReason("");
                }
              });
            }}
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-4">
              <Input
                value={delistSymbol}
                onChange={(e) => setDelistSymbol(e.target.value)}
                placeholder="סימול (למשל ACQ)"
                className="ltr-num"
              />
              <Input
                type="date"
                value={delistDate}
                onChange={(e) => setDelistDate(e.target.value)}
                className="ltr-num"
              />
              <Input
                type="number"
                step="any"
                value={delistPrice}
                onChange={(e) => setDelistPrice(e.target.value)}
                placeholder="מחיר אחרון"
                className="ltr-num"
              />
              <Input
                value={delistReason}
                onChange={(e) => setDelistReason(e.target.value)}
                placeholder="סיבה (אופציונלי)"
              />
            </div>
            <Button type="submit" variant="outline" disabled={isPending} className="gap-1.5">
              <Snowflake className="size-4" />
              <span>שמור הקפאת מניה</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 7. Market Universe Editor (PRD §6.8) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="size-4 text-primary" />
            <span>עריכת רשימת הסימולים של &quot;מצב שוק&quot;</span>
          </CardTitle>
          <CardDescription>
            מדדים, סקטורים ופאקטורים שמוצגים במסך מצב שוק (סה&quot;כ {universe.length} סימולים)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {universe.map((item) => (
              <div
                key={item.symbol}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/35 px-2.5 py-1 text-xs"
              >
                <span className="ltr-num font-semibold">{item.symbol}</span>
                <span className="text-muted-foreground">{item.hebrew_name}</span>
                <Badge variant="outline" className="h-4 px-1 text-[9px]">
                  {item.group_name === "indices"
                    ? "מדד"
                    : item.group_name === "sectors"
                      ? "סקטור"
                      : "פאקטור"}
                </Badge>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    startTransition(async () => {
                      const res = await deleteMarketUniverseItemAction(item.symbol);
                      if (!res.ok) {
                        toast.error(res.error ?? "המחיקה נכשלה");
                      } else {
                        setUniverse((prev) => prev.filter((u) => u.symbol !== item.symbol));
                        toast.success(`${item.symbol} הוסר ממצב שוק`);
                      }
                    });
                  }}
                  aria-label={`הסר ${item.symbol}`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const sym = newUniSymbol.trim().toUpperCase();
              const name = newUniName.trim();
              if (!sym || !name) {
                toast.error("נא להזין סימול ושם בעברית");
                return;
              }
              const nextOrder =
                universe.filter((u) => u.group_name === newUniGroup).length + 1;
              startTransition(async () => {
                const res = await upsertMarketUniverseItemAction({
                  symbol: sym,
                  groupName: newUniGroup,
                  hebrewName: name,
                  displayOrder: nextOrder,
                });
                if (!res.ok) {
                  toast.error(res.error ?? "ההוספה נכשלה");
                } else {
                  setUniverse((prev) => [
                    ...prev.filter((u) => u.symbol !== sym),
                    {
                      symbol: sym,
                      group_name: newUniGroup,
                      hebrew_name: name,
                      display_order: nextOrder,
                    },
                  ]);
                  setNewUniSymbol("");
                  setNewUniName("");
                  toast.success(`${sym} נוסף למצב שוק`);
                }
              });
            }}
            className="grid gap-2.5 sm:grid-cols-4"
          >
            <Input
              value={newUniSymbol}
              onChange={(e) => setNewUniSymbol(e.target.value)}
              placeholder="סימול (למשל ^DJI)"
              className="ltr-num"
            />
            <Input
              value={newUniName}
              onChange={(e) => setNewUniName(e.target.value)}
              placeholder="שם בעברית"
            />
            <select
              value={newUniGroup}
              onChange={(e) =>
                setNewUniGroup(e.target.value as "indices" | "sectors" | "factors")
              }
              aria-label="קבוצה במצב שוק"
              className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <option value="indices">מדדים / מאקרו</option>
              <option value="sectors">סקטורים</option>
              <option value="factors">פאקטורים</option>
            </select>
            <Button type="submit" variant="outline" disabled={isPending} className="gap-1.5">
              <Plus className="size-4" />
              <span>הוסף למצב שוק</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
