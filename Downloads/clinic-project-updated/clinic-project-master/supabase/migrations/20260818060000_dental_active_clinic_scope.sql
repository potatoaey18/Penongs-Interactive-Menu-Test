-- ============================================================================
-- Scope the dental chart / treatment ledger / consent tables to the active
-- clinic, matching the multi-clinic model introduced in
-- 20260817090000_multi_clinic_auth.sql.
--
-- 20260818050000_dental_chart_consent.sql predates that migration's merge
-- into this branch and only checked is_clinic_member() — sufficient for a
-- single-clinic session, but not for a user who belongs to more than one
-- clinic: without also checking is_active_clinic(), they could still read or
-- write treatments/teeth/consents for a clinic they belong to but aren't
-- currently working in. This migration closes that gap using the exact same
-- pattern already applied to patients/consultations/appointments/etc.
-- ============================================================================

-- treatments
DROP POLICY IF EXISTS "treatments: clinic members read" ON public.treatments;
DROP POLICY IF EXISTS "treatments: clinic members create" ON public.treatments;
DROP POLICY IF EXISTS "treatments: clinic members update" ON public.treatments;
DROP POLICY IF EXISTS "treatments: owner delete" ON public.treatments;

CREATE POLICY "treatments: active clinic read" ON public.treatments FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "treatments: active clinic create" ON public.treatments FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "treatments: active clinic update" ON public.treatments FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "treatments: owner delete" ON public.treatments FOR DELETE TO authenticated
  USING (public.is_clinic_owner(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));

-- patient_teeth
DROP POLICY IF EXISTS "teeth: clinic members read" ON public.patient_teeth;
DROP POLICY IF EXISTS "teeth: clinic members upsert" ON public.patient_teeth;
DROP POLICY IF EXISTS "teeth: clinic members update" ON public.patient_teeth;
DROP POLICY IF EXISTS "teeth: owner delete" ON public.patient_teeth;

CREATE POLICY "teeth: active clinic read" ON public.patient_teeth FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "teeth: active clinic upsert" ON public.patient_teeth FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "teeth: active clinic update" ON public.patient_teeth FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "teeth: active clinic delete" ON public.patient_teeth FOR DELETE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));

-- informed_consents
DROP POLICY IF EXISTS "consents: clinic members read" ON public.informed_consents;
DROP POLICY IF EXISTS "consents: clinic members create" ON public.informed_consents;
DROP POLICY IF EXISTS "consents: author update" ON public.informed_consents;
DROP POLICY IF EXISTS "consents: owner delete" ON public.informed_consents;

CREATE POLICY "consents: active clinic read" ON public.informed_consents FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "consents: active clinic create" ON public.informed_consents FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id) AND created_by = auth.uid());
CREATE POLICY "consents: author update" ON public.informed_consents FOR UPDATE TO authenticated
  USING (created_by = auth.uid() AND public.is_active_clinic(clinic_id))
  WITH CHECK (created_by = auth.uid() AND public.is_active_clinic(clinic_id));
CREATE POLICY "consents: owner delete" ON public.informed_consents FOR DELETE TO authenticated
  USING (public.is_clinic_owner(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));

-- treatment_records
DROP POLICY IF EXISTS "txrecords: clinic members read" ON public.treatment_records;
DROP POLICY IF EXISTS "txrecords: clinic members create" ON public.treatment_records;
DROP POLICY IF EXISTS "txrecords: clinic members update" ON public.treatment_records;
DROP POLICY IF EXISTS "txrecords: owner delete" ON public.treatment_records;

CREATE POLICY "txrecords: active clinic read" ON public.treatment_records FOR SELECT TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "txrecords: active clinic create" ON public.treatment_records FOR INSERT TO authenticated
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id) AND created_by = auth.uid());
CREATE POLICY "txrecords: active clinic update" ON public.treatment_records FOR UPDATE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id))
  WITH CHECK (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
CREATE POLICY "txrecords: active clinic delete" ON public.treatment_records FOR DELETE TO authenticated
  USING (public.is_clinic_member(clinic_id, auth.uid()) AND public.is_active_clinic(clinic_id));
