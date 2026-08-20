# Agent notes

This is a TanStack Start (React 19 + Vite + Nitro) app deployed on Vercel,
backed by Supabase (Postgres, Auth, Storage). See `README.md` for local setup
and deployment steps.

- Routes live in `src/routes` (file-based routing via TanStack Router).
- Supabase clients: `src/integrations/supabase/client.ts` (browser, anon key),
  `client.server.ts` (server-only, service role — never import outside
  `*.server.ts` files), and `auth-middleware.ts` (verifies bearer tokens on
  server functions).
- Database schema changes go in `supabase/migrations/`.
- Keep the branch in a deployable state — pushes to `main` trigger a Vercel
  deployment.

## Multi-clinic auth & data isolation

The app is multi-tenant: one deployment serves many independent clinics.
Employees can belong to more than one clinic, but a given session is always
scoped to exactly **one** — the "active clinic" — selected via the Clinic ID
(`clinics.code`) field on the login form.

How it's wired together:

1. **Login** (`src/routes/auth.tsx`) signs the user in with
   `supabase.auth.signInWithPassword`, then calls the
   `activateClinicSession` server function with the typed Clinic ID.
2. **`src/server/clinic-auth.ts`** (`activateClinicSession`) verifies the
   caller actually belongs to that clinic (or is a `super_admin`), then
   writes `active_clinic_id` into `auth.users.raw_app_meta_data` using the
   **service role**. The client can never write `app_metadata` itself
   (`supabase.auth.updateUser()` only touches `user_metadata`), so this
   claim can't be forged from the browser.
3. **`public.custom_access_token_hook`** (a Postgres function, see
   `supabase/migrations/20260817090000_multi_clinic_auth.sql`) copies that
   value into the session JWT as the `active_clinic_id` claim every time a
   token is minted or refreshed. After activation, the client calls
   `supabase.auth.refreshSession()` to pick up the new claim.
4. **RLS** on every clinical table (`patients`, `consultations`, `vitals`,
   `prescriptions`, `prescription_items`, `lab_results`, `appointments`,
   `audit_logs`, and the `lab-results`/`clinic-logos` storage buckets)
   requires both `public.is_clinic_member(clinic_id, auth.uid())` **and**
   `public.is_active_clinic(clinic_id)`. This is the actual security
   boundary — it holds even against a hand-crafted PostgREST request that
   tries to filter by a different `clinic_id`, because the JWT claim is the
   only thing the policy trusts.
5. **Frontend** reads `activeClinicId` from route context
   (`src/routes/_authenticated/route.tsx` → `getActiveClinicId()` in
   `src/lib/active-clinic.ts`, which just decodes the claim client-side for
   UI purposes) and passes it into every clinic-scoped query as a
   `.eq("clinic_id", activeClinicId)` filter. This is defense-in-depth /
   avoids over-fetching — RLS is what actually enforces isolation.
6. **Switching clinics** (`src/routes/select-clinic.tsx`, and the "Work in
   this clinic" button on `/clinics`) reuses the same
   `activateClinicSession` + `refreshSession()` flow.
7. **Super admins** (`user_roles.role = 'super_admin'`) get a bypass on the
   `clinics` and `clinic_members` tables only (see `/admin`,
   `src/routes/_authenticated/admin.tsx`) — they can create clinics and
   assign employees across the whole system, but their access to clinical
   data (patients, consultations, etc.) is still scoped to whichever clinic
   is active in their own session, same as anyone else.

### Required manual setup (not doable from code)

The custom access token hook must be **enabled** for it to actually run:

- **Local dev**: already configured via `supabase/config.toml`
  (`[auth.hook.custom_access_token]`) — just run `supabase start`.
- **Hosted project**: enable it once in the Supabase dashboard under
  Authentication → Hooks → Custom Access Token, pointing at
  `public.custom_access_token_hook`. Without this step, logins will still
  "succeed" but `active_clinic_id` will never make it into the JWT, and RLS
  will correctly deny access to all clinical data (fails closed, not open).

### Extending this

- Any **new clinic-scoped table** needs a `clinic_id` column and RLS
  policies of the shape `is_clinic_member(clinic_id, auth.uid()) AND
  is_active_clinic(clinic_id)` — copy the pattern from
  `20260817090000_multi_clinic_auth.sql` rather than reusing the older
  `is_clinic_member`-only policies from the first migration.
- Any **new page that reads/writes clinical data** should pull
  `activeClinicId` from `Route.useRouteContext()` (inherited from
  `_authenticated/route.tsx`) and filter/guard on it, following the pattern
  in `dashboard.tsx`, `patients.index.tsx`, `appointments.tsx`, etc.

## Dental chart, treatment ledger & treatment-specific consent

Added in `supabase/migrations/20260818050000_dental_chart_consent.sql`:

- **`treatments`** — the clinic's procedure catalog. Each row has an
  `informed_consent_required` flag, editable from `/treatments`
  (`src/routes/_authenticated/treatments.tsx`).
- **`patient_teeth`** — the FDI-numbered dental chart, one row per tooth per
  patient (`UNIQUE(patient_id, tooth_number)`, always upserted — never
  duplicated). Rendered by the shared `<ToothChart>` component
  (`src/components/tooth-chart.tsx`), which has two modes:
  - `mode="draft"` — in-memory, used on `/patients/new` so a patient's
    initial dental chart can be set up in the same workflow as creating the
    patient, no separate navigation required.
  - `mode="live"` — reads/upserts `patient_teeth` directly, used on the
    Patient Master Record (`patients.$patientId.tsx`, "Dental chart" tab).
  Legend and FDI numbering live in `src/lib/dental.ts`.
- **`treatment_records`** — the tabulated treatment chart/ledger (Date,
  Tooth No./s, Procedure, Dentist, Amount Charged, Amount Paid, generated
  `Balance`), modeled on the last page of the clinic's PxChart.pdf. Shown on
  the "Treatment chart" tab of the Patient Master Record. Optionally linked
  to a `consultation_id` (the PX record) and a `treatment_id` (catalog
  entry).
- **`informed_consents`** — a completed, treatment-specific consent, linked
  to `patient_id` + `treatment_id` (+ optional `consultation_id`). Clause
  text lives in `src/components/informed-consent-dialog.tsx`, matching the
  clinic's own Patient Consent Form.

**The consent redirect flow** (in `NewTreatmentRecordDialog`, inside
`patients.$patientId.tsx`): picking a catalog treatment with
`informed_consent_required = true` checks for an existing
`informed_consents` row for that (patient, treatment) pair. If one exists,
the ledger entry saves immediately and links it. If not, the Informed
Consent dialog opens first; only on submission does the ledger entry get
created, with `informed_consent_id` set to the new consent. Treatments
without the flag save straight through — no redirect.

All four tables use the same `is_clinic_member(clinic_id, auth.uid())` RLS
pattern as the rest of the schema (`patients`, `consultations`, etc.) — see
that policy style for any new clinic-scoped table.

## Favorites

`patient_favorites` (see `supabase/migrations/20260726040000_personalization.sql`)
was already a working, DB-backed implementation — not a placeholder. What
was added: a shared `useFavorite`/`<FavoriteStar>` hook+component
(`src/components/favorite-star.tsx`) used on both the patient detail page
and the patients list rows, and a dedicated `/favorites` page
(`src/routes/_authenticated/favorites.tsx`) showing the full list rather
than only the sidebar's top-5 preview.

## Merge notes (multi-clinic + dental + workflow polish, combined)

This branch merges three previously separate efforts into one working tree:
1. Multi-clinic login/auth-hook (`active_clinic_id` JWT claim, see above).
2. PX Records: dental chart, treatment ledger, treatment-specific consent.
3. Workflow polish: previous-consultation modal, appointment overlap layout,
   universal edit support, and a shared confirmation-dialog pattern.

Specifics worth knowing when touching this code:

- **`supabase/migrations/20260818060000_dental_active_clinic_scope.sql`** —
  the dental-chart/treatment/consent tables (`treatments`, `patient_teeth`,
  `treatment_records`, `informed_consents`) were originally written against
  only `is_clinic_member()`. This follow-up migration adds
  `is_active_clinic()` to their RLS policies so they respect the same
  active-clinic isolation as `patients`/`consultations`/etc. Any *new*
  clinic-scoped table should just do this correctly from the start.
- **`src/components/confirm-dialog.tsx`** — a single `<ConfirmProvider>` is
  mounted once in `_authenticated/route.tsx`; anywhere under it call
  `const confirm = useConfirm()` and `await confirm({ title, description })`
  instead of hand-rolling a dialog + open-state for "are you sure?" prompts.
  Wired in so far: new patient, patient edit, new/edit treatment, new
  consultation, appointment booking/edit/cancel. Extend this pattern rather
  than adding ad-hoc `window.confirm()` or bespoke dialogs.
- **`src/components/patient-form-fields.tsx`** — the patient identity/
  contact/medical-history form is shared between `patients.new.tsx` (create)
  and `patients.$patientId.edit.tsx` (edit-in-place, no duplicate record).
  Add new patient fields here once, not in both places.
- **Appointment overlap layout** — `clusterOverlapping()` in
  `appointments.tsx` groups a day's appointments by a start-time sweep so
  same/overlapping-time appointments render as a horizontal row instead of
  stacking. This is a day-agenda-card layout, not a full hour-by-hour time
  grid — if a true pixel-positioned calendar view is wanted later, that's a
  larger follow-up, not a tweak to this function.
- **Previous consultation modal** — `consultations.new.tsx`'s history list is
  clickable; each item opens a read-only `<Dialog>` with the full SOAP note
  + linked prescription for that past visit, fetched lazily on open.

### Still open (not done in this pass)
- A full visual/IA redesign per the "modern healthcare SaaS" design brief
  (typography scale, spacing tokens, skeleton loaders, breadcrumb nav,
  dashboard "what do I need to do right now" redesign, tables with
  sorting/pagination, drawers vs. modals, etc.) has **not** been implemented
  — the existing shadcn/ui-based design system is consistent and reasonably
  clean, but a systematic pass against that brief (screen by screen) is a
  substantial follow-up effort of its own.
- Edit support was added for patients, treatments, and appointments.
  Consultations, PX-record treatment entries, and informed consents remain
  create/view-only in this pass — extend `useConfirm()` + an update mutation
  the same way `patients.$patientId.edit.tsx` does when adding those.
- Delete flows (vs. edit/deactivate) aren't implemented for most entities;
  where they exist, wire them through `useConfirm({ destructive: true })`.
