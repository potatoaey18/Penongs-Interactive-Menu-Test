-- ============================================================================
-- Payment details on the treatment ledger, and a dedicated Health History
-- record matching the clinic's own Patient Information Record form
-- (see PX_RECORD-2.pdf — the Y/N health-history questionnaire under
-- "HEALTH HISTORY").
-- ============================================================================

-- ---------- Payment method / status on treatment_records ----------
DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('cash', 'gcash', 'maya', 'bank');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.treatment_records
  ADD COLUMN IF NOT EXISTS payment_method public.payment_method,
  ADD COLUMN IF NOT EXISTS payment_bank TEXT,
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS paid_at DATE,
  ADD COLUMN IF NOT EXISTS refunded BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_notes TEXT;

COMMENT ON COLUMN public.treatment_records.payment_method IS 'Cash, GCash, Maya, or Bank. When bank, payment_bank names the bank used.';
COMMENT ON COLUMN public.treatment_records.refunded IS 'True once this transaction has been refunded, regardless of amount_paid — surfaced as a distinct "Refunded" status in the UI.';

-- ---------- Health history (dedicated table, one row per patient) ----------
-- `answers` is keyed by the question codes in src/lib/health-history.ts
-- (anemia, herpes, stroke, ... pregnant, birth_control_pills), each value
-- 'yes' | 'no' | null — mirroring the paper form's Y / N columns exactly so
-- the digital version stays recognizable to clinic staff.
CREATE TABLE public.patient_health_history (
  patient_id UUID PRIMARY KEY REFERENCES public.patients(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  others_text TEXT,
  medications_taken TEXT,
  last_physical_exam TEXT,
  last_dental_treatment TEXT,
  last_full_mouth_xray TEXT,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.patient_health_history TO authenticated;
GRANT ALL ON public.patient_health_history TO service_role;
ALTER TABLE public.patient_health_history ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER health_history_set_updated_at BEFORE UPDATE ON public.patient_health_history
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "health history: active clinic read" ON public.patient_health_history FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "health history: active clinic upsert" ON public.patient_health_history FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "health history: active clinic update" ON public.patient_health_history FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "health history: active clinic delete" ON public.patient_health_history FOR DELETE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
