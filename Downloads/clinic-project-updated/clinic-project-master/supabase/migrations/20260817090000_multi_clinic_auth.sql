-- ============================================================================
-- Multi-clinic authentication & data isolation
--
-- Problem this migration fixes: clinic_members already let a person belong to
-- more than one clinic, but nothing tracked *which* clinic they were currently
-- working in. RLS only checked "is this person a member of this row's
-- clinic?" — for a person who belongs to Clinic A and Clinic B, that allowed
-- Clinic B data to leak into a session that should be scoped to Clinic A.
--
-- Fix: every login now selects a clinic. That selection is stamped into the
-- user's auth.users.raw_app_meta_data (service-role only — the client can
-- never write to app_metadata) and then injected into the session JWT as an
-- `active_clinic_id` claim by the custom_access_token_hook below. RLS policies
-- on every clinical table now require BOTH:
--   1. membership in the row's clinic (public.is_clinic_member), and
--   2. that clinic being the one active in the current session's JWT
--      (public.is_active_clinic)
-- This is enforced in Postgres, so it holds even if a client crafts a raw
-- PostgREST request with a different clinic_id filter — the bearer token's
-- claim is the only thing that decides which rows are visible, and the
-- client cannot forge that claim.
-- ============================================================================

-- ---------- Clinic login code (the "Clinic ID" employees type at login) ----------
ALTER TABLE public.clinics ADD COLUMN IF NOT EXISTS code TEXT;

CREATE OR REPLACE FUNCTION public.generate_clinic_code()
RETURNS TEXT LANGUAGE sql AS $$
  SELECT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;

CREATE OR REPLACE FUNCTION public.set_clinic_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
    NEW.code := public.generate_clinic_code();
  ELSE
    NEW.code := upper(btrim(NEW.code));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS clinics_set_code ON public.clinics;
CREATE TRIGGER clinics_set_code BEFORE INSERT ON public.clinics
  FOR EACH ROW EXECUTE FUNCTION public.set_clinic_code();

-- Backfill existing clinics with a generated code before enforcing NOT NULL/UNIQUE.
UPDATE public.clinics SET code = public.generate_clinic_code() WHERE code IS NULL OR btrim(code) = '';

ALTER TABLE public.clinics ALTER COLUMN code SET NOT NULL;
ALTER TABLE public.clinics DROP CONSTRAINT IF EXISTS clinics_code_format;
ALTER TABLE public.clinics ADD CONSTRAINT clinics_code_format CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{2,19}$');
DROP INDEX IF EXISTS clinics_code_unique_idx;
CREATE UNIQUE INDEX clinics_code_unique_idx ON public.clinics (upper(code));

REVOKE EXECUTE ON FUNCTION public.generate_clinic_code() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_clinic_code() FROM public, anon, authenticated;

-- ---------- Active-clinic JWT claim helpers ----------
CREATE OR REPLACE FUNCTION public.jwt_active_clinic_id()
RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT NULLIF(auth.jwt() ->> 'active_clinic_id', '')::uuid;
$$;

CREATE OR REPLACE FUNCTION public.is_active_clinic(_clinic UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT _clinic IS NOT NULL AND _clinic = public.jwt_active_clinic_id();
$$;

REVOKE EXECUTE ON FUNCTION public.jwt_active_clinic_id() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_active_clinic(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.jwt_active_clinic_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_clinic(uuid) TO authenticated;

-- ---------- Super admin bypass on clinic administration ----------
CREATE OR REPLACE FUNCTION public.is_super_admin(_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user, 'super_admin');
$$;
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated;

CREATE POLICY "clinics: super admin manage" ON public.clinics FOR ALL TO authenticated
  USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));
CREATE POLICY "cm: super admin manage" ON public.clinic_members FOR ALL TO authenticated
  USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));

-- ---------- Custom access token hook: stamp active_clinic_id into the JWT ----------
-- This function is invoked by Supabase Auth (as the supabase_auth_admin role)
-- every time an access token is minted or refreshed. It reads the clinic the
-- user activated at login (stored server-side, service-role only, in
-- raw_app_meta_data) and copies it into the token's claims so PostgREST/RLS
-- can see it as auth.jwt() ->> 'active_clinic_id'.
--
-- NOTE: enabling this hook also requires turning it on in the Supabase
-- dashboard (Authentication → Hooks → Custom Access Token) or, for local
-- dev, the [auth.hook.custom_access_token] block in supabase/config.toml —
-- see that file for the matching entry.
CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event JSONB)
RETURNS JSONB LANGUAGE plpgsql STABLE AS $$
DECLARE
  claims JSONB;
  clinic UUID;
BEGIN
  claims := event -> 'claims';

  SELECT (raw_app_meta_data ->> 'active_clinic_id')::uuid INTO clinic
  FROM auth.users
  WHERE id = (event ->> 'user_id')::uuid;

  IF clinic IS NOT NULL THEN
    claims := jsonb_set(claims, '{active_clinic_id}', to_jsonb(clinic::text));
  END IF;

  event := jsonb_set(event, '{claims}', claims);
  RETURN event;
END;
$$;

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) FROM authenticated, anon, public;

-- ---------- Re-scope clinical-data RLS to the active clinic ----------

-- patients
DROP POLICY IF EXISTS "patients: clinic members read" ON public.patients;
DROP POLICY IF EXISTS "patients: clinic members create" ON public.patients;
DROP POLICY IF EXISTS "patients: clinic members update" ON public.patients;
DROP POLICY IF EXISTS "patients: owner delete" ON public.patients;

CREATE POLICY "patients: active clinic read" ON public.patients FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "patients: active clinic create" ON public.patients FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "patients: active clinic update" ON public.patients FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "patients: owner delete" ON public.patients FOR DELETE TO authenticated
  USING (public.is_clinic_owner(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));

-- consultations
DROP POLICY IF EXISTS "consult: clinic members read" ON public.consultations;
DROP POLICY IF EXISTS "consult: doctors create" ON public.consultations;
DROP POLICY IF EXISTS "consult: author update" ON public.consultations;
DROP POLICY IF EXISTS "consult: author delete" ON public.consultations;

CREATE POLICY "consult: active clinic read" ON public.consultations FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "consult: active clinic create" ON public.consultations FOR INSERT TO authenticated
  WITH CHECK (doctor_id = auth.uid() AND public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "consult: author update" ON public.consultations FOR UPDATE TO authenticated
  USING (doctor_id = auth.uid() AND public.is_active_clinic(clinic_id))
  WITH CHECK (doctor_id = auth.uid() AND public.is_active_clinic(clinic_id));
CREATE POLICY "consult: author delete" ON public.consultations FOR DELETE TO authenticated
  USING (doctor_id = auth.uid() AND public.is_active_clinic(clinic_id));

-- vitals (scoped via patients.clinic_id)
DROP POLICY IF EXISTS "vitals: read via patient" ON public.vitals;
DROP POLICY IF EXISTS "vitals: insert via patient" ON public.vitals;
DROP POLICY IF EXISTS "vitals: update own" ON public.vitals;
DROP POLICY IF EXISTS "vitals: delete own" ON public.vitals;

CREATE POLICY "vitals: read via patient" ON public.vitals FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.patients p WHERE p.id = vitals.patient_id
      AND public.is_clinic_member(p.clinic_id, auth.uid()) AND public.is_active_clinic(p.clinic_id)
  ));
CREATE POLICY "vitals: insert via patient" ON public.vitals FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.patients p WHERE p.id = patient_id
      AND public.is_clinic_member(p.clinic_id, auth.uid()) AND public.is_active_clinic(p.clinic_id)
  ));
CREATE POLICY "vitals: update own" ON public.vitals FOR UPDATE TO authenticated
  USING (recorded_by = auth.uid() AND EXISTS (
    SELECT 1 FROM public.patients p WHERE p.id = vitals.patient_id AND public.is_active_clinic(p.clinic_id)
  ))
  WITH CHECK (recorded_by = auth.uid() AND EXISTS (
    SELECT 1 FROM public.patients p WHERE p.id = vitals.patient_id AND public.is_active_clinic(p.clinic_id)
  ));
CREATE POLICY "vitals: delete own" ON public.vitals FOR DELETE TO authenticated
  USING (recorded_by = auth.uid() AND EXISTS (
    SELECT 1 FROM public.patients p WHERE p.id = vitals.patient_id AND public.is_active_clinic(p.clinic_id)
  ));

-- prescriptions
DROP POLICY IF EXISTS "rx: clinic members read" ON public.prescriptions;
DROP POLICY IF EXISTS "rx: doctor create" ON public.prescriptions;
DROP POLICY IF EXISTS "rx: author update" ON public.prescriptions;
DROP POLICY IF EXISTS "rx: author delete" ON public.prescriptions;

CREATE POLICY "rx: active clinic read" ON public.prescriptions FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "rx: active clinic create" ON public.prescriptions FOR INSERT TO authenticated
  WITH CHECK (doctor_id = auth.uid() AND public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "rx: author update" ON public.prescriptions FOR UPDATE TO authenticated
  USING (doctor_id = auth.uid() AND public.is_active_clinic(clinic_id))
  WITH CHECK (doctor_id = auth.uid() AND public.is_active_clinic(clinic_id));
CREATE POLICY "rx: author delete" ON public.prescriptions FOR DELETE TO authenticated
  USING (doctor_id = auth.uid() AND public.is_active_clinic(clinic_id));

-- prescription_items (scoped via prescriptions.clinic_id)
DROP POLICY IF EXISTS "rx_items: read via rx" ON public.prescription_items;
DROP POLICY IF EXISTS "rx_items: insert via rx" ON public.prescription_items;
DROP POLICY IF EXISTS "rx_items: update via rx" ON public.prescription_items;
DROP POLICY IF EXISTS "rx_items: delete via rx" ON public.prescription_items;

CREATE POLICY "rx_items: read via rx" ON public.prescription_items FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.prescriptions r WHERE r.id = prescription_id
      AND public.is_clinic_member(r.clinic_id, auth.uid()) AND public.is_active_clinic(r.clinic_id)
  ));
CREATE POLICY "rx_items: insert via rx" ON public.prescription_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.prescriptions r WHERE r.id = prescription_id
      AND r.doctor_id = auth.uid() AND public.is_active_clinic(r.clinic_id)
  ));
CREATE POLICY "rx_items: update via rx" ON public.prescription_items FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.prescriptions r WHERE r.id = prescription_id
      AND r.doctor_id = auth.uid() AND public.is_active_clinic(r.clinic_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.prescriptions r WHERE r.id = prescription_id
      AND r.doctor_id = auth.uid() AND public.is_active_clinic(r.clinic_id)
  ));
CREATE POLICY "rx_items: delete via rx" ON public.prescription_items FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.prescriptions r WHERE r.id = prescription_id
      AND r.doctor_id = auth.uid() AND public.is_active_clinic(r.clinic_id)
  ));

-- lab_results
DROP POLICY IF EXISTS "labs: clinic members read" ON public.lab_results;
DROP POLICY IF EXISTS "labs: clinic members create" ON public.lab_results;
DROP POLICY IF EXISTS "labs: uploader update" ON public.lab_results;
DROP POLICY IF EXISTS "labs: uploader delete" ON public.lab_results;

CREATE POLICY "labs: active clinic read" ON public.lab_results FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "labs: active clinic create" ON public.lab_results FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid() AND public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "labs: uploader update" ON public.lab_results FOR UPDATE TO authenticated
  USING (uploaded_by = auth.uid() AND public.is_active_clinic(clinic_id))
  WITH CHECK (uploaded_by = auth.uid() AND public.is_active_clinic(clinic_id));
CREATE POLICY "labs: uploader delete" ON public.lab_results FOR DELETE TO authenticated
  USING (uploaded_by = auth.uid() AND public.is_active_clinic(clinic_id));

-- appointments
DROP POLICY IF EXISTS "appt: clinic members read" ON public.appointments;
DROP POLICY IF EXISTS "appt: clinic members create" ON public.appointments;
DROP POLICY IF EXISTS "appt: clinic members update" ON public.appointments;
DROP POLICY IF EXISTS "appt: doctor or owner delete" ON public.appointments;

CREATE POLICY "appt: active clinic read" ON public.appointments FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "appt: active clinic create" ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id) AND created_by = auth.uid());
CREATE POLICY "appt: active clinic update" ON public.appointments FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "appt: doctor or owner delete" ON public.appointments FOR DELETE TO authenticated
  USING ((doctor_id = auth.uid() OR public.is_clinic_owner(clinic_id, auth.uid())) AND public.is_active_clinic(clinic_id));

-- audit_logs: clinic-scoped rows require the active clinic; a user can
-- always see their own actions (harmless — it's metadata about themselves).
DROP POLICY IF EXISTS "audit: clinic members read" ON public.audit_logs;
CREATE POLICY "audit: active clinic or self read" ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (clinic_id IS NOT NULL AND public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
    OR user_id = auth.uid()
  );

-- storage: lab-results, path convention <clinic_id>/<patient_id>/<filename>
DROP POLICY IF EXISTS "labs storage read" ON storage.objects;
DROP POLICY IF EXISTS "labs storage insert" ON storage.objects;
CREATE POLICY "labs storage read" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'lab-results'
    AND public.is_clinic_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
    AND public.is_active_clinic((string_to_array(name, '/'))[1]::uuid)
  );
CREATE POLICY "labs storage insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'lab-results'
    AND public.is_clinic_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
    AND public.is_active_clinic((string_to_array(name, '/'))[1]::uuid)
  );

COMMENT ON COLUMN public.clinics.code IS 'Short human-entered "Clinic ID" used at login to select which clinic a session is scoped to.';
COMMENT ON FUNCTION public.custom_access_token_hook(jsonb) IS 'Supabase Auth Hook (Custom Access Token). Must be enabled in Dashboard → Authentication → Hooks, or via supabase/config.toml [auth.hook.custom_access_token] for local dev.';
