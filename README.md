# Clockwise

Clockwise is a private, local-first **daily attendance and salary tracker** built as an installable PWA. It runs entirely in the browser (no backend, no account, no analytics), stores everything in IndexedDB on the device, and deploys as a static site on Vercel.

- **Today** — one-tap check-in / check-out with a live ring timer, Remote / Onsite switch, expected end time, remaining time, status chips, daily note, and safe handling of forgotten checkouts, overnight shifts and double taps.
- **Calendar** — color-coded month grid, month summary strip, day bottom sheet with full details and that day's salary impact, manual create/edit (flagged as manual), leave marking, and delete.
- **Salary** — deterministic month calculation with every amount itemized and explained, Remote vs Onsite split, monthly adjustments (bonus / deduction), **locked monthly snapshots**, salary history, and PDF / CSV export.
- **Admin** — PIN-protected area (PBKDF2 salted hash, auto-lock on background or 5 minutes idle) with separate versioned Remote and Onsite configs, shared settings, holidays, leave balances, appearance, and data tools (export, import, reset, demo data).
- **Offline-first PWA** — service worker precaches the app shell; installable on iOS/Android/desktop; dark theme by default with Light / Dark / System options.

---

## Quick start

Requires Node.js 18+ (Node 20 recommended) and npm.

```bash
npm install
npm run dev        # Vite dev server (http://localhost:5173)
npm run build      # Type-check (tsc --noEmit) + production build into dist/
npm run preview    # Serve the production build locally
npm run test       # Vitest run (src/**/*.test.ts)
npm run lint       # ESLint (flat config)
npm run format     # Prettier write
```

On first launch Clockwise opens the **onboarding wizard** (welcome → base salary, currency and locale → remote/onsite required hours, allowances and weekend days → optional Admin PIN). Completed users land on Today. Resetting all data from Admin → Data Tools returns to onboarding.

---

## Tech stack

| Concern | Choice |
| --- | --- |
| Build | Vite 5, TypeScript 5 (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`) |
| UI | React 18, React Router 6, Tailwind CSS 3 + CSS custom properties, Framer Motion, lucide-react |
| State | Zustand (UI + security stores) and `dexie-react-hooks` live queries |
| Storage | Dexie 4 over IndexedDB; all writes validated with Zod |
| Dates / math | date-fns |
| PDF | jsPDF (lazy-loaded chunk, loaded only when exporting) |
| PWA | vite-plugin-pwa (Workbox `generateSW`, `autoUpdate`) |
| Tests / quality | Vitest (node environment), ESLint 9 + typescript-eslint, Prettier |

---

## Architecture

### Directory map

```
src/
  app/               App shell, routes + onboarding guards, layout (TabBar, headers), providers
  components/
    ui/              Design-system primitives (Button, Card, Sheet, Ring, SegmentedControl,
                     Switch, Field, ListRow, Chip, EmptyState, Toaster, …)
  data/
    db.ts            Dexie database (tables + indexes)
    schemas.ts       Zod schemas for every persisted entity and the backup file
    hooks.ts         Live hooks (useSettings, useDayRecord, useDaysForMonth, useSnapshot, …)
    bootstrap.ts     First-run seeding (settings + baseline mode configs)
    repositories/    The only code that reads/writes the DB (settings, config, days, leaves,
                     holidays, adjustments, snapshots, backup)
  domain/
    types.ts         Core domain types shared by engine, data layer and UI
    dates.ts         Date-key helpers, month grids, weekend checks, shift windows
    config.ts        resolveConfigForDate() — pure version resolution
    attendance.ts    computeAttendanceMetrics(), deriveDayStatus(), overnight + expected end
    geo.ts           Geofence helpers (optional, off by default)
    salary/
      types.ts       SalaryInput / SalaryResult / MoneyLine / snapshot types
      engine.ts      Pure, deterministic salary engine
      engine.test.ts Vitest coverage of the engine (39 tests)
  features/
    onboarding/      First-run wizard
    today/           Today screen
    calendar/        Month grid, day detail / edit / leave sheets
    salary/          Salary screen, adjustment sheet, PDF/CSV export
    admin/           PIN lock, admin home, config/shared/holidays/leaves/appearance/data pages
  lib/               i18n dictionary + helpers, formatting, date formatting, crypto, utils
  store/             Zustand UI store (theme, toasts) and security store (lock state)
  styles/            tokens.css (design tokens) and globals.css
public/              Icons, favicon, PWA assets
```

### Data flow

```
UI components ──► data/hooks.ts (live Dexie queries via useLiveQuery)
      │
      ├──► data/repositories/*  (Zod-validated reads/writes) ──► Dexie / IndexedDB
      │
      └──► domain/salary/engine.ts (pure)  ──► SalaryResult ──► screens, CSV, PDF, snapshots
```

- **All data access goes through `src/data/repositories/*`.** UI never touches Dexie tables directly. Replacing IndexedDB with a remote API later only requires changing the repository layer.
- **The salary engine is pure and framework-free.** It takes plain data (`month`, `settings`, config versions, day records, holidays, leaves, adjustments, optional `today`) and returns a complete `SalaryResult` with every line item carrying a `label`, `reason`, `category`, `kind`, `date` and `amount`. No clock, storage, React or i18n access — so it is fully unit-tested and deterministic.
- **`calculateDay()` is shared** between the engine's monthly aggregation, the calendar's day-detail salary impact, and the manual-edit previews, so those numbers always agree.

### IndexedDB tables (DB `clockwise`, schema v1)

| Table | Key / indexes | Content |
| --- | --- | --- |
| `settings` | `id` (singleton `'app'`) | Shared config (salary, currency, locale, date format, daily-rate formula, rounding, week start, weekend days, leave balances), theme, PIN hash/salt/iterations/length, `onboardingComplete`, `activeMode`, `schemaVersion` |
| `modeConfigs` | `++id, mode, effectiveFrom, [mode+effectiveFrom]` | Versioned Remote / Onsite rules; the version with the latest `effectiveFrom <= date` wins for that date |
| `holidays` | `++id, &date` | One holiday per date (`date`, `name`) |
| `dayRecords` | `date, mode, status` | One attendance record per date (mode, check-in/out ISO timestamps, status, worked minutes, note, `isManual`, optional location, audit, `updatedAt`) |
| `leaves` | `++id, &date, type` | One leave per date (`paid`, `unpaid`, `sick`, `annual`, optional note) |
| `adjustments` | `++id, month, kind` | Manual monthly bonus/deduction (`month` as `YYYY-MM`, `kind`, `amount`, `reason`) |
| `monthlySnapshots` | `++id, &month, createdAt` | Locked monthly results: a frozen copy of the computed result plus the shared config used at lock time |

Snapshots are single-copy per month: re-locking replaces the existing snapshot after confirmation.

---

## Salary engine: formulas and rules

Source: `src/domain/salary/engine.ts`.

### Daily rate

```
baseSalary   = round(settings.baseSalary)              // to 2 decimals with the configured rounding rule
divisorDays  = workingDaysInMonth                      // "workingDays" (default): weekdays excluding configured weekend days and weekday holidays
             | 30                                       // "fixed30"
             | customDays (settings.dailyRateFormula = customDays)
dailyRate    = divisorDays > 0 ? round(baseSalary / divisorDays) : 0
```

Working days are counted per calendar date in the month, so 28-, 30- and 31-day months are handled naturally; weekends and holidays that fall on Mon–Fri do not inflate the divisor (with the default `workingDays` formula).

### Day precedence

For each calendar date of the month, in this order:

1. **Leave** (`leaves` row for the date) → classification `leave`, worked minutes 0.
   - `annual`, `sick`, `paid` are paid leave → no money line.
   - `unpaid` on a working day → deduction `dailyRate × 1`. On a weekend/holiday it costs nothing.
2. **Open record** (`checkIn` present, `checkOut` null) → classification `open`; no penalties or absence are judged yet; base retained for a working day, `requiredMinutes` shown from the day's config.
3. **Closed record** with usable `checkIn`/`checkOut` → metrics from `computeAttendanceMetrics()` using the config version resolved **for that date** and the record's mode:
   - `workedMinutes = max(0, round((checkOut − checkIn) / 60000))` (overnight intervals are normalised by rolling the end to the next day).
   - `rawLate = max(0, round((checkIn − scheduledStart) / 60000))`; `lateMinutes = max(0, rawLate − graceMinutes)`.
   - `earlyLeaveMinutes = max(0, round((scheduledEnd − checkOut) / 60000))`.
   - `overtimeMinutes = max(0, workedMinutes − requiredMinutes − overtimeThresholdMinutes)` when overtime is enabled, else 0.
   - Classification on a **working day**, by worked minutes:
     - `< minHoursToCountPresent × 60` → `absent` (day counts as absent; below-minimum minutes give no credit)
     - `< halfDayThresholdHours × 60` → `half-day`
     - `lateMinutes > 0` → `late`
     - otherwise → `present`
   - A **zero-length record** on a weekend/holiday is ignored (classified weekend/holiday, no lines). Work on a weekend/holiday is never absent or late: below half-day threshold → `half-day`, otherwise `present`, with `lateMinutes`/`earlyLeaveMinutes` forced to 0. Base salary is not earned for weekend/holiday work (only overtime/allowance lines can apply).
4. **No record** → `weekend` if the date is in `settings.weekendDays`; else `holiday` if a holiday exists; else `future` if `today` is provided and `date >= today`; else `absent`.

### Money lines

Only positive, rounded amounts are emitted (`round()` uses `settings.rounding`: `nearest` (default), `up`, `down`; `none` behaves as nearest to 2 decimals). Lines are rounded individually to 2 decimals before aggregation.

| Category | Kind | When | Amount |
| --- | --- | --- | --- |
| `absence` | deduction | `absent` on a working day | `dailyRate × absenceMultiplier` (0 disables the deduction) |
| `halfDay` | deduction | `half-day` on a working day | `dailyRate × halfDayDeductionRatio`; retained base = `dailyRate × (1 − ratio)` |
| `late` | deduction | `late` on a working day, `lateMinutes > 0` | Penalty rule from that date's config: `perMinute`, `perHour` (`amount × minutes / 60`), `fixed`, `percentDailyRate` (`dailyRate × percent / 100`), or `none` |
| `earlyLeave` | deduction | `present`/`late` on a working day, `earlyLeaveMinutes > 0` | Same penalty rule options (`earlyLeavePenalty`) |
| `overtime` | addition | overtime enabled, `overtimeMinutes > 0`, `requiredHours > 0` | `(dailyRate / requiredHours) × overtimeMultiplier × (overtimeMinutes / 60)` — time beyond scheduled hours **plus** `overtimeThresholdMinutes` |
| `allowance` | addition | `present`/`late` on a working day (or also `half-day` when `allowanceOnlyWhenPresent` is false) and `dailyAllowance > 0` | `dailyAllowance` for the mode worked |
| `adjustment` | addition / deduction | each adjustment in the month | `adjustment.amount` (bonus → addition, deduction → deduction), labelled with its reason |

Base earnings: `dailyRate` for `present`/`late` working days, `dailyRate × (1 − halfDayDeductionRatio)` for `half-day` working days, 0 for absent, leave, weekends and holidays.

Child labor-style edge rules: deductions never push negative money lines; a deduction whose rounded amount is 0 is dropped; penalties and half-day/absence lines only apply to scheduled working days.

### Month totals

```
totalDeductions = round(Σ deduction line amounts)
totalAdditions  = round(Σ addition line amounts)
net             = round(baseSalary − totalDeductions + totalAdditions)
```

- Days with zero base salary and no records return `net = 0` with no deductions; the Salary screen shows a friendly empty state linking to Shared Config to set a base salary.
- The result also aggregates per-day counts (`presentDays`, `lateDays`, `halfDays`, `absentDays`, `leaveDays`, `paidLeaveDays`, `unpaidLeaveDays`, `holidayWeekdays`, `weekendDays`), totals for worked/required/overtime minutes, a `modeSplit` for Remote and Onsite (attended days, day equivalents, worked/required/overtime minutes, base earned, allowances, overtime pay, total earned, total deducted), a `leaveSummary` per leave type, and totals by category for deductions and additions.
- `modeSplit` only counts **attended** days (`present`, `late`, `half-day`) and attributes each to the mode stored on that day's record.

### Config versioning

- `ModeConfigValues` (times, required hours, grace, penalties, absence multiplier, half-day threshold/ratio, overtime, allowance, min hours, optional geofence) exist as separate versioned rows for `remote` and `onsite`.
- Each version has `effectiveFrom` (`YYYY-MM-DD`). `resolveConfigForDate(versions, mode, date)` picks the version with the greatest `effectiveFrom <= date`; if none qualify it falls back to the earliest version. This is why a config change mid-month only affects days on/after its effective date (covered by tests).
- Baseline versions are created at `CONFIG_EPOCH = '2000-01-01'` during seeding/onboarding; saving from Admin creates or updates a version effective **today** (same-day saves overwrite that day's version).

### Snapshots

- "Lock month" stores a copy of the computed `SalaryResult` and the shared settings it was computed with, under `monthlySnapshots` (one per month, confirmed before overwriting or unlocking).
- When a snapshot exists for the selected month, the Salary screen shows **the snapshot** (chip "Locked") instead of the live calculation, and mutations for that month (adjustments, unlock) are gated accordingly.
- Unlocking deletes the snapshot and returns to the live result.

---

## Admin, onboarding and security

- **Onboarding** (`/onboarding`, outside the tabbed shell): 4 steps. Finishing writes the baseline Remote/Onsite configs, shared settings (base salary, currency, locale, weekend days), an optional hashed PIN, and `onboardingComplete: true`. `RequireOnboarding` keeps first-run users on the wizard and `OnboardingRoute` redirects completed users away from it. Routes that need settings show a boot/loading screen while the singleton row is loading.
- **PIN**: 4–6 digits. Stored as PBKDF2 (Web Crypto) derived hash + random salt + iteration count; never in plaintext. `pinLength` lets the keypad auto-submit. Changing/removing the PIN happens inside Admin → Security and asks for the current PIN first.
- **Auto-lock**: the security store locks when the app is hidden/backgrounded (after a short grace on visibility change) or after 5 minutes of inactivity in Admin; interactions reset the idle timer. `AdminGate` renders the lock screen (`PinLockScreen` + `PinKeypad`) until the PIN is verified.
- **No accounts, no network calls.** Currency, locale, date format, first day of week, weekend days and leave balances are all configurable; no currency symbol is hardcoded in screens.
- **Geofence** is an optional per-mode config (off by default). When enabled with "require inside", check-in verifies browser geolocation against `latitude/longitude/radiusMeters`; the Today screen surfaces permission/accuracy guidance.

---

## Backup, restore, reset and demo data

Admin → Data Tools (`src/features/admin/DataToolsPage.tsx`, `src/data/backup.ts`):

- **Export**: downloads `clockwise-backup-YYYYMMDD-HHmm.json` containing:

  ```json
  {
    "app": "clockwise",
    "formatVersion": 1,
    "exportedAt": "…",
    "settings": { … },
    "modeConfigs": [ … ],
    "holidays": [ … ],
    "dayRecords": [ … ],
    "leaves": [ … ],
    "adjustments": [ … ],
    "monthlySnapshots": [ … ]
  }
  ```

- **Import**: validates the file with Zod (`backupFileSchema`, checking `app: "clockwise"`), then **replaces all tables** with the backup contents and re-applies theme/locale. Invalid files are rejected with an error toast; nothing is partially applied.
- **Reset all data**: double confirmation. Clears every table, removes note drafts (`clockwise.note.*`), re-seeds fresh defaults, resets theme/locale/security state and navigates back to `/onboarding`.
- **Load demo data**: deterministic sample dataset (`src/data/demo.ts`) that fills last month and the current month up to yesterday (today stays open), adds annual/sick/unpaid leave days, a `Demo Day` holiday on a weekday around the 18th–24th, two current-month adjustments (150 bonus, 25 deduction), baseline demo configs (only if the config rows are still untouched, effective from the 1st of last month), and a base salary of 5000 USD if none is set. Existing records are never overwritten, so it is safe to run more than once.

---

## Design, theming and i18n

- **Design tokens** live in `src/styles/tokens.css` as CSS custom properties: dark is the default (`#0B0B0F` background, `#1C1C1E` surfaces, `#0A84FF` accent, iOS-style green/orange/red/purple/yellow), with a full light palette under `[data-theme='light']`.
- **Theme** preference is `dark | light | system`, managed by the UI store + `ThemeProvider` (listens to `prefers-color-scheme` for `system` and writes `data-theme` on `<html>`).
- **HIG-inspired UI**: large titles, inset grouped lists, glass tab bar and headers with safe-area padding, bottom sheets with drag/backdrop dismissal, 44 px minimum touch targets, tabular numerals, reduced-motion awareness (Framer Motion `MotionConfig reducedMotion="user"` plus CSS media query).
- **i18n**: every visible string lives in `src/lib/i18n.ts` (typed dictionary, `t(key, params)`), with locale-aware number/money/date formatting helpers in `src/lib/format.ts`. The document `dir` tracks the active locale so an Arabic (`ar`) stub can grow into a full RTL translation without layout rewrites. Strings are English today; adding a language is a matter of extending the dictionary and locale map.

---

## PWA and offline behaviour

- `vite-plugin-pwa` generates the manifest (name, icons including maskable, standalone portrait, theme `#0B0B0F`) and a Workbox service worker precaching all built assets (JS/CSS/HTML/SVG/PNG/ICO/manifest/woff2) with `navigateFallback: '/index.html'` and `cleanupOutdatedCaches`.
- `registerType: 'autoUpdate'` means a new deployment activates on next load; the app pill shows offline state via the browser's online/offline events.
- All data stays local in IndexedDB, so the app is fully functional offline after the first successful load. Fonts are system SF/Inter-style stacks — no external font requests.

---

## Deploying on Vercel

The repository is ready for Vercel as a static Vite deployment (`vercel.json` included).

### Option A — Git integration (recommended)

1. Push the repository to GitHub/GitLab/Bitbucket.
2. In Vercel, **Add New → Project** and import the repo.
3. Framework preset: **Vite** (auto-detected). Build command `npm run build`, output directory `dist` (also declared in `vercel.json`).
4. Deploy. Vercel serves `dist/`, rewrites every unknown path to `/index.html` (SPA routing for `/today`, `/calendar`, `/salary`, `/admin/*`, `/onboarding`), sets long-lived immutable caching for `/assets/*`, no-cache revalidation for `/sw.js`, and adds `nosniff`, `Referrer-Policy` and `X-Frame-Options: DENY` headers.

### Option B — Vercel CLI

```bash
npm i -g vercel
vercel          # preview deployment
vercel --prod   # production deployment
```

No environment variables, server functions or database are required. Because data is stored per-browser/origin in IndexedDB, each user's data stays on their device; moving between domains does not carry data, so use **Export backup** before switching origins and **Import backup** on the new one.

### HTTPS and PWA install

Vercel serves HTTPS by default, which the service worker and geolocation require. On mobile, use "Add to Home Screen"; on desktop Chrome/Edge use the install icon in the address bar.

---

## Testing and quality

```bash
npm run test     # 39 engine tests: full attendance, absences, late within/beyond grace,
                 # half-days, overtime, unpaid leave, weekday holidays, mid-month config
                 # change, 28/30/31-day months, rounding rules, zero salary
npm run lint     # ESLint: no-explicit-any, react-hooks exhaustive-deps, react-refresh exports
npm run build    # tsc --noEmit in strict mode + production bundle + PWA generation
```

`src/domain/salary/engine.test.ts` exercises the engine through its public `computeSalary()` API with hand-built inputs. UI, Dexie and PWA runtime behaviour are not covered by automated browser tests in this repo.

---

## Known limitations and notes

- **Single user, single device.** Data is not synced between devices or browsers; use the JSON backup to move it. Clearing browser site data deletes everything.
- **PIN is a local admin gate, not disk encryption.** It protects the Admin area in the UI and locks on idle/background, but IndexedDB contents are readable by someone with access to the browser profile/device. Backup JSON files are plain text — store them accordingly.
- **Overnight shifts** are supported for manual edits (end earlier than start rolls to the next day) and the attendance window handles end-before-start; the Today timer keeps an open session running across midnight, and a forgotten checkout can be completed later.
- **Holidays on weekends** are treated as weekend days first and do not affect the working-day divisor.
- **Adjustments** only affect the month they belong to and are not included in Remote/Onsite mode splits (those cover attendance days only).
- **Half-day / late / early-leave lines are evaluated per day** using that day's resolved config version, so changing config mid-month never retroactively rewrites earlier days.
- **Export formats**: CSV includes summary, breakdown, mode split and leave summary with a UTF-8 BOM; PDF uses built-in Helvetica (Latin characters only — non-Latin scripts are not embedded).
- **Locale**: currency and number formatting are locale-aware for formatting, while the bundled UI strings are English with RTL-ready plumbing.
