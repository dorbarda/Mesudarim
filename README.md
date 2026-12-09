# מסודרים 2027 – אתר תחרות ההשקעות

אתר תחרות ההשקעות השנתית של קבוצת "מסודרים". נבנה עם Next.js 16.5 (App Router), TypeScript, Tailwind CSS, shadcn/ui, Supabase ו-Yahoo Finance.

## מסמכים
- [`docs/PRD.md`](docs/PRD.md) – אפיון מלא וחוקים
- [`docs/schema.md`](docs/schema.md) – מבנה מסד הנתונים והרשאות
- [`docs/DESIGN.md`](docs/DESIGN.md) – שפה חזותית וסקיצות מסכים
- [`docs/RULES.md`](docs/RULES.md) – טקסט דף החוקים
- [`docs/PROGRESS.md`](docs/PROGRESS.md) – לוח משימות והתקדמות
- [`docs/DECISIONS.md`](docs/DECISIONS.md) – יומן החלטות

## הרצה מקומית

```bash
npm install
npm run dev
```

ללא `.env.local`, האתר עולה במצב תצוגה מקומית (דמו) שמאפשר לבדוק את כל המסכים (דירוג, התיק שלי, חוקים, אדמין).

## חיבור Supabase ו-Google Login
1. העתיקו את `.env.example` ל-`.env.local` ומלאו את פרטי הפרויקט `mesudarim` ב-Supabase:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
2. הריצו ב-Supabase SQL Editor את שני הקבצים לפי הסדר:
   - `supabase/migrations/20261209000000_initial_schema.sql`
   - `supabase/seed.sql`
3. ב-Supabase Dashboard → Authentication → Providers הפעילו את **Google** והגדירו את ה-Redirect URL:
   - מקומי: `http://localhost:3000/auth/callback`
   - פרודקשן: `https://<your-vercel-domain>/auth/callback`
4. לאחר התחברות ראשונה של דור, הפכו אותו לאדמין ב-SQL Editor:
   ```sql
   update public.profiles
   set is_admin = true, is_approved = true
   where email = '<your-email>';
   ```

## בדיקת מחירים (Yahoo + גיבוי מגיליון)
לאחר העלייה ל-Vercel, פתחו `/api/prices/check?symbols=SPY,NVDA,TEVA.TA,USDILS=X` כדי לוודא שמשיכת המחירים מ-Yahoo עובדת מהשרתים של Vercel.

## בדיקות ואיכות קוד

```bash
npm test
npm run lint
npm run build
```
