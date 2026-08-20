import type { Session } from "@supabase/supabase-js";

/**
 * Reads the `active_clinic_id` claim (injected server-side by
 * custom_access_token_hook, see supabase/migrations/20260817090000_multi_clinic_auth.sql)
 * out of the current session's access token.
 *
 * This is read-only, browser-side convenience for the UI (which clinic name
 * to show, which nav items to allow). It is NOT the security boundary —
 * actual enforcement happens in Postgres RLS via public.is_active_clinic(),
 * which reads the same claim straight off the verified JWT on every query.
 * Nothing here needs to be cryptographically verified for that reason: at
 * worst a tampered decode here just shows the wrong label in the UI, it
 * can never grant access to another clinic's data.
 */
export function getActiveClinicId(session: Session | null | undefined): string | null {
  const token = session?.access_token;
  if (!token) return null;
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(base64)) as { active_clinic_id?: unknown };
    return typeof json.active_clinic_id === "string" ? json.active_clinic_id : null;
  } catch {
    return null;
  }
}
