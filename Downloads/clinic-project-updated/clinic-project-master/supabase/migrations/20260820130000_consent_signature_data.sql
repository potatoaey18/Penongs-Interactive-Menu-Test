-- ============================================================================
-- Adds a captured e-signature (drawn, not just typed) to informed_consents.
-- Stored as a PNG data URL from the signature pad canvas. Nullable so older
-- rows (typed-name-only consents) remain valid; new consents from the
-- full-page consent form always populate it.
-- ============================================================================

ALTER TABLE public.informed_consents
  ADD COLUMN signature_data TEXT;

COMMENT ON COLUMN public.informed_consents.signature_data IS
  'Base64 PNG data URL of the patient/guardian''s drawn e-signature, captured on the consent form page.';
