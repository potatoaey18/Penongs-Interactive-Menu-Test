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
