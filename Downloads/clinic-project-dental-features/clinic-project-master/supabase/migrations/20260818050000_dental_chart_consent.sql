-- ============================================================================
-- Dental chart, tabulated treatment record, and treatment-specific consent
--
-- New tables (all clinic-scoped, following the same is_clinic_member() RLS
-- pattern already used by patients/consultations/appointments):
--   - treatments        : clinic's catalog of procedures, each optionally
--                          flagged "Informed Consent Required"
--   - patient_teeth     : one row per tooth per patient (FDI numbering),
--                          the dental/tooth chart shown on the Patient
--                          Master Record and set up during patient creation
--   - treatment_records : the tabulated treatment chart/ledger (Date, Tooth
--                          No., Procedure, Dentist, Amount Charged, Amount
--                          Paid, Balance) — modeled on the "TREATMENT
--                          RECORD" table on the last page of PxChart.pdf.
--                          Optionally tied to a consultation ("PX Record")
--                          and to the treatment catalog entry used.
--   - informed_consents : a completed, treatment-specific consent, linked to
--                          patient + treatment (+ optionally the PX record
--                          and the treatment_records row it gates).
--
-- Relationship enforced end-to-end:
--   patient -> consultation (PX record) -> treatment_record -> tooth/teeth
--   treatment_record -> informed_consent (when the treatment requires one)
-- ============================================================================

-- ---------- Treatment catalog ----------
CREATE TABLE public.treatments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT,
  default_price NUMERIC(12,2),
  informed_consent_required BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, name)
);
CREATE INDEX treatments_clinic_idx ON public.treatments(clinic_id) WHERE active;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.treatments TO authenticated;
GRANT ALL ON public.treatments TO service_role;
ALTER TABLE public.treatments ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER treatments_set_updated_at BEFORE UPDATE ON public.treatments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "treatments: clinic members read" ON public.treatments FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "treatments: clinic members create" ON public.treatments FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "treatments: clinic members update" ON public.treatments FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid())) WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "treatments: owner delete" ON public.treatments FOR DELETE TO authenticated
  USING (public.is_clinic_owner(clinic_id, auth.uid()));

-- ---------- Dental / tooth chart ----------
-- status uses the PxChart.pdf legend: condition (D, M, F, I, RF, MO, Im),
-- restorations/prosthetics (J, A, AB, P, In, Fx, S, Rm), surgery (X, XO),
-- and others (Present, Cm, Sp). NULL/absent row = not yet charted.
CREATE TABLE public.patient_teeth (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  tooth_number TEXT NOT NULL,
  dentition TEXT NOT NULL DEFAULT 'permanent' CHECK (dentition IN ('permanent', 'primary')),
  status TEXT,
  notes TEXT,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (patient_id, tooth_number)
);
CREATE INDEX patient_teeth_patient_idx ON public.patient_teeth(patient_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.patient_teeth TO authenticated;
GRANT ALL ON public.patient_teeth TO service_role;
ALTER TABLE public.patient_teeth ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER patient_teeth_set_updated_at BEFORE UPDATE ON public.patient_teeth
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "teeth: clinic members read" ON public.patient_teeth FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "teeth: clinic members upsert" ON public.patient_teeth FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "teeth: clinic members update" ON public.patient_teeth FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid())) WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "teeth: owner delete" ON public.patient_teeth FOR DELETE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()));

-- ---------- Informed consent (treatment-specific) ----------
-- Created first (before treatment_records references it) since a consent is
-- often captured at the moment a treatment is being logged, then linked back.
CREATE TABLE public.informed_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  treatment_id UUID NOT NULL REFERENCES public.treatments(id) ON DELETE RESTRICT,
  consultation_id UUID REFERENCES public.consultations(id) ON DELETE SET NULL,
  clauses JSONB NOT NULL DEFAULT '{}'::jsonb,
  signature_name TEXT NOT NULL,
  is_guardian BOOLEAN NOT NULL DEFAULT false,
  dentist_id UUID REFERENCES public.profiles(id),
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX consents_patient_idx ON public.informed_consents(patient_id, treatment_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.informed_consents TO authenticated;
GRANT ALL ON public.informed_consents TO service_role;
ALTER TABLE public.informed_consents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "consents: clinic members read" ON public.informed_consents FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "consents: clinic members create" ON public.informed_consents FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND created_by = auth.uid());
CREATE POLICY "consents: author update" ON public.informed_consents FOR UPDATE TO authenticated
  USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());
CREATE POLICY "consents: owner delete" ON public.informed_consents FOR DELETE TO authenticated
  USING (public.is_clinic_owner(clinic_id, auth.uid()));

-- ---------- Tabulated treatment record (the treatment chart / ledger) ----------
CREATE TABLE public.treatment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  consultation_id UUID REFERENCES public.consultations(id) ON DELETE SET NULL,
  treatment_id UUID REFERENCES public.treatments(id) ON DELETE SET NULL,
  informed_consent_id UUID REFERENCES public.informed_consents(id) ON DELETE SET NULL,
  tooth_numbers TEXT,
  procedure TEXT NOT NULL,
  dentist_id UUID REFERENCES public.profiles(id),
  treatment_date DATE NOT NULL DEFAULT current_date,
  amount_charged NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  balance NUMERIC(12,2) GENERATED ALWAYS AS (amount_charged - amount_paid) STORED,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX treatment_records_patient_idx ON public.treatment_records(patient_id, treatment_date DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.treatment_records TO authenticated;
GRANT ALL ON public.treatment_records TO service_role;
ALTER TABLE public.treatment_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "txrecords: clinic members read" ON public.treatment_records FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "txrecords: clinic members create" ON public.treatment_records FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND created_by = auth.uid());
CREATE POLICY "txrecords: clinic members update" ON public.treatment_records FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid())) WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()));
CREATE POLICY "txrecords: owner delete" ON public.treatment_records FOR DELETE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()));

COMMENT ON TABLE public.treatments IS 'Clinic''s treatment/procedure catalog. informed_consent_required drives the consent redirect when a treatment_records row references it.';
COMMENT ON TABLE public.patient_teeth IS 'FDI-numbered dental chart, one row per tooth per patient. status codes follow the PxChart.pdf legend.';
COMMENT ON TABLE public.treatment_records IS 'Tabulated treatment chart / ledger: Date, Tooth No., Procedure, Dentist, Amount Charged, Amount Paid, Balance — modeled on the last page of PxChart.pdf.';
COMMENT ON TABLE public.informed_consents IS 'A completed, treatment-specific informed consent, linked to the patient, the treatment, and (optionally) the PX record and treatment_records row it was captured for.';
