# MindPulse — Gamified AI Study & Productivity Companion

> A calmer way to learn.

MindPulse turns your notes into summaries, quizzes and flashcards, keeps you in flow with a Pomodoro timer, schedules revision with spaced repetition, and keeps you company with **PurrPulse**, an original animated study cat.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, PostgreSQL + Drizzle ORM and Better Auth.

---

## Feature overview

| Area | What works |
| --- | --- |
| **Accounts** | Email + password sign-up, sign-in, sign-out, email verification, forgot password, password reset, secure cookie sessions. |
| **Study workspace** | Upload PDFs, images (OCR) or paste text; extract and store the source text; generate summaries, key concepts and revision notes. |
| **Quizzes** | AI-generated multiple-choice quizzes with difficulty and length controls, instant feedback, explanations, scoring, history and accuracy tracking. |
| **Flashcards** | AI-generated or hand-written cards, flip animation, search/filter, and SM-2 spaced repetition with Easy / Medium / Hard ratings. |
| **Focus timer** | 25 / 50 / custom focus modes, short and long breaks, pause/resume/reset, full-screen mode, optional chime, browser-tab interruption tracking, saved session history. |
| **Gamification** | XP for genuine study actions, levels, streaks, 10 achievement badges, optional privacy-conscious leaderboard. |
| **Revision** | Automatic SM-2 scheduling, due-today list, 28-day calendar, mastery tracking. |
| **Analytics** | Weekly activity charts, accuracy trend, per-topic accuracy, weak-topic detection. |
| **AI coach** | Server-side coach that reads your real quiz/focus/revision data and recommends next steps. |
| **PurrPulse** | Floating companion + full chat page, 8 moods, 5 outfits, custom name, text-to-speech and optional speech-to-text. |
| **PWA** | Web app manifest, installable icons, service worker with app-shell caching and offline fallbacks. |
| **Privacy** | JSON data export, permanent data deletion, clear statements about what is and is not collected. |

---

## Getting started

### Prerequisites

- [Bun](https://bun.sh) 1.x (the project uses `bun` for installs and scripts)
- A PostgreSQL 14+ database (Neon is a good fit)
- Node.js 20+ if you prefer npm/pnpm

### 1. Install dependencies

```bash
bun install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Fill in at least:

```env
DATABASE_URL=postgresql://...
BETTER_AUTH_SECRET=<openssl rand -base64 32>
```

AI and email settings are optional — see below.

### 3. Create the database schema

```bash
bun run db:migrate
```

Useful companion commands:

```bash
bun run db:generate   # generate a migration after editing the schema
bun run db:push       # push schema without a migration (prototyping)
bun run db:studio     # open Drizzle Studio
```

### 4. Run the app

```bash
bun run dev
```

Open <http://localhost:4000>.

### 5. Type-check and build

```bash
bun run typecheck
bun run build
bun run start
```

---

## Configuration

### AI provider

MindPulse talks to any OpenAI-compatible `/chat/completions` endpoint. Set:

```env
AI_API_BASE_URL=https://api.openai.com/v1
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
```

Works with OpenAI, OpenRouter, Groq, Together AI, or a local Ollama server (`http://localhost:11434/v1`). If these are missing, every AI route returns a clear `503` explaining that the AI provider is not configured — it never fabricates output.

Requests are made server-side only. Keys are never sent to the browser.

### Email

Verification and password-reset emails are written to the `email_outbox` table and printed to the server console by default, so the flows are usable without a provider. To send real email, set:

```env
EMAIL_PROVIDER_URL=https://your-provider/send
EMAIL_PROVIDER_KEY=...
```

MindPulse POSTs `{ to, subject, body, actionUrl }` as JSON to that URL.

### Error monitoring

Errors are logged to stdout/stderr. To add Sentry:

```bash
bun add @sentry/nextjs
```

Then set `NEXT_PUBLIC_SENTRY_DSN` and initialise Sentry per the Next.js SDK docs. All server errors are already funnelled through route-level `try/catch` blocks, so adding a `Sentry.captureException` in those handlers is a small change.

---

## Project structure

```
src/
  app/
    (app)/                # authenticated shell: dashboard, study, quizzes, …
      actions.ts          # server actions (XP, quizzes, cards, settings, delete)
    api/
      auth/[...all]/      # Better Auth handler
      documents/          # upload + extraction
      ai/{summary,quiz,flashcards,coach,companion}/
      export/             # JSON data export
    auth/                 # sign-in, sign-up, forgot/reset password
    privacy/  terms/      # public legal pages
    page.tsx              # marketing landing page
  components/
    app/                  # sidebar, nav, mobile bottom bar
    auth/                 # auth forms
    brand/                # logo + PurrPulse character
    companion/            # dock + full chat
    focus/ quiz/ flashcards/ revision/ analytics/ settings/ profile/ privacy/
    ui/                   # shadcn/ui primitives
  lib/
    ai/                   # provider client + prompts
    db/                   # Drizzle schema + pool
    auth.ts auth-client.ts session.ts email.ts
    progress.ts           # XP, levels, streaks, achievements
    srs.ts                # SM-2 scheduler
    extract.ts            # PDF.js + Tesseract OCR
    rate-limit.ts
    queries/dashboard.ts
public/
  manifest.webmanifest  sw.js  icons
drizzle/                 # generated SQL migrations
```

---

## Database

All tables live in `src/lib/db/schema.ts` (app) and `src/lib/db/auth-schema.ts` (Better Auth). Migrations are generated with `drizzle-kit` and stored in `drizzle/`.

Key tables: `user`, `session`, `account`, `verification`, `profiles`, `user_settings`, `documents`, `summaries`, `quizzes`, `quiz_questions`, `quiz_attempts`, `flashcards`, `flashcard_reviews`, `revision_items`, `focus_sessions`, `xp_transactions`, `achievements`, `daily_activity`, `companion_messages`, `email_outbox`.

### Access control

Supabase Row Level Security is not used because the database is plain PostgreSQL. Instead, **every** query is scoped by the authenticated `userId` on the server, and pages under `(app)` are gated by `requireSession()`. API routes re-check the session before touching the database. This gives the same isolation guarantee: one student can never read another student's rows.

---

## Spaced repetition (SM-2)

Implemented in `src/lib/srs.ts`:

- New cards start at ease factor `2.5`, interval `0`, repetitions `0`.
- **Hard** → repetitions reset to `0`, interval `1` day, ease reduced.
- **Medium** → interval `1` → `3` → `previous × ease`, ease unchanged.
- **Easy** → interval `1` → `4` → `previous × ease × 1.3`, ease increased.
- Ease factor is clamped to `[1.3, 2.8]` and every review records the resulting due date.

`describeSchedule()` turns the next interval into human-readable copy ("in 6 days").

---

## Gamification rules

XP is only awarded for real learning actions (`src/lib/progress.ts`):

| Action | XP |
| --- | --- |
| Focus minute | 2 |
| Completed focus session | 15 |
| Quiz question answered | 3 |
| Quiz completed | 25 |
| Flashcard review | 2 |
| Summary generated | 20 |
| Document uploaded | 10 |

Levels follow a fixed threshold table. Streaks advance once per calendar day with study activity. Badges unlock server-side only after the underlying records exist.

---

## Focus protection

The web app uses the browser **Page Visibility API** only:

- leaving the MindPulse tab during a running session counts as an interruption;
- returning restores the timer;
- the app never claims to know which other app or site you opened, and nothing is monitored outside a running session.

### Future native companion (Android / iOS)

The web app is designed to keep focus tracking isolated in `src/components/focus/focus-timer.tsx` so a native client can replace it without touching study data models.

- **Android (Kotlin or React Native):** `UsageStatsManager` (with the user granting `PACKAGE_USAGE_STATS`) or `AccessibilityService` can report foreground package changes. Requires an explicit opt-in screen, a user-selected allowlist of distracting apps, an always-visible privacy notice, and a one-tap disable switch. Never collect app usage outside an active focus session.
- **iOS:** cross-app monitoring is only possible with Apple's **Family Controls / Screen Time** frameworks, which require the `com.apple.developer.family-controls` entitlement granted by Apple after review. Individual developers cannot assume it is available. Plan a graceful fallback: in-app focus reminders and manual break prompts.

Do not promise unrestricted cross-app monitoring on either platform.

---

## Accessibility & performance notes

- Mobile-first layouts, no horizontal overflow, ≥44px touch targets, bottom navigation on small screens.
- Semantic landmarks, labelled form controls, visible focus rings, `aria-live` for async status.
- `prefers-reduced-motion` disables the PurrPulse animations and large transitions.
- Fonts are loaded through `next/font` (self-hosted, no layout shift).
- Images are SVG or generated PNG icons; PDF/OCR work happens on the server after upload.
- Service worker caches the app shell and previously visited pages; API requests fail fast with an offline message.

---

## Deployment (Vercel)

1. Push the repository to GitHub.
2. Import it into Vercel as a Next.js project.
3. Add the environment variables from `.env.example` (at minimum `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`).
4. Run `bun run db:migrate` once against the production database (locally with the production `DATABASE_URL`, or from a CI step).
5. Deploy. The build command is `bun run build`; the output is standard Next.js.

Any Node.js host works too — the app only needs a Postgres connection and the env vars above.

---

## Remaining items before public launch

These need credentials, services or human review that cannot be created in code alone:

1. **AI provider key** — set `AI_API_*`; AI features stay disabled (with a clear message) until then.
2. **Transactional email** — connect a provider via `EMAIL_PROVIDER_URL`/`EMAIL_PROVIDER_KEY` for real verification and reset mail. Until then links appear in the server log and `email_outbox`.
3. **Legal review** — the privacy policy and terms are templates; have them reviewed for your jurisdiction and fill in the operator contact details.
4. **Domain & auth URL** — set `BETTER_AUTH_URL` to the production origin.
5. **Error monitoring** — install and configure Sentry (or similar) if you want alerting beyond server logs.
6. **Native companion** — Android/iOS clients require separate app-store work, permission prompts and (for iOS) Apple entitlement approval.
7. **Backups & retention** — configure automated database backups and a retention policy with your Postgres provider.
8. **Rate limits** — the in-memory limiter is per-instance; use a shared store (Redis/Upstash) if you run multiple server instances.

---

## Manual QA checklist

- [ ] Register, verify, sign in, sign out, reset password
- [ ] Upload a PDF and a photographed page; confirm extracted text
- [ ] Generate a summary, quiz and flashcards
- [ ] Complete a quiz; check score, history and accuracy
- [ ] Review cards with all three ratings; confirm due dates move
- [ ] Run a focus session; check interruption count and XP
- [ ] Visit every dashboard page on a phone, tablet and desktop
- [ ] Install the PWA and reload offline
- [ ] Export and delete data from the Privacy screen
- [ ] Confirm AI pages show the setup message when `AI_API_*` is unset

---

## License

Private project scaffold. Replace with your preferred licence before publishing.
