@AGENTS.md

# Mesudarim – investment competition site

Two people work on this repo, each with their own Claude Code:
- **Dor** – product owner and capital-markets expert. Owns rules, formulas, number/price validation and design approval.
- **Tamir** – developer. Owns all technical tasks (DB, code, integrations, deploy, tests).

Follow these rules so both stay in sync.

## Read first
- `docs/PRD.md` – what we build and the rules (source of truth).
- `docs/schema.md` – data model.
- `docs/DESIGN.md` – design principles, visual language and screen sketches. Do not build a screen before its sketch is approved there.
- `docs/PROGRESS.md` – task board. **Update it** when you start (🔄 + owner) or finish (✅) a task, in the same commit.
- `docs/DECISIONS.md` – log every product/design decision with date and who approved.

## Working method
- Planning and design decisions (schema, formulas, UI, rule interpretation) are done by the main session on Opus and **must be approved by Dor** before building. See the approval gates in PRD §10.
- Building is delegated to subagents on Sonnet with a clear spec (files, tests, how to verify). The main session reviews before commit.
- Accurate numbers matter: never change an expected number in a test to make it pass. Report the discrepancy.

## Git
- Never commit directly to `main`. Work on a branch per task (`<name>/<task>`), open a PR, and let the other person review.
- Pull before starting work; claim the task in `PROGRESS.md` first to avoid both working on the same thing.

## Code conventions
- UI in Hebrew, RTL (`dir="rtl"`), mobile-first (375px).
- All return math lives in `src/lib/scoring.ts`, rules in `src/lib/rules.ts`, risk/factors in `src/lib/analytics.ts`. Pages never re-implement formulas.
- Weights are percents (20 = 20%); returns are fractions (0.1 = 10%).
- Symbols use Yahoo format: `NXSN.TA`, `BTC-USD`, `USDILS=X`.
- Before finishing: `npm test`, `npm run lint`, `npm run build` must pass.
