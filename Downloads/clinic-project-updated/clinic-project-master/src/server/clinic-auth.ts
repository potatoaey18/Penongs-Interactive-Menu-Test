// Server-side clinic session activation.
//
// This is the one place that decides which clinic a session is scoped to.
// It writes to auth.users.app_metadata using the service role — something a
// client can never do directly (supabase.auth.updateUser only touches
// user_metadata) — so the resulting `active_clinic_id` JWT claim (added by
// the custom_access_token_hook Postgres function, see
// supabase/migrations/20260817090000_multi_clinic_auth.sql) can't be forged
// or edited by the person signed in, only by this server function after it
// has verified they actually belong to the clinic.
//
// Used by:
//  - src/routes/auth.tsx        — right after signInWithPassword, to apply
//                                  the Clinic ID typed on the login form.
//  - src/routes/select-clinic.tsx — to switch the active clinic mid-session
//                                    for employees who belong to more than one.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const activateSchema = z
  .object({
    clinicCode: z.string().trim().min(1).max(32).optional(),
    clinicId: z.string().uuid().optional(),
  })
  .refine((v) => Boolean(v.clinicCode) !== Boolean(v.clinicId), {
    message: "Provide exactly one of clinicCode or clinicId",
  });

// Generic failure message on purpose: it must not reveal whether the clinic
// code, the account, or the membership was the part that was wrong.
const GENERIC_FAILURE = "That Clinic ID isn't recognized, or your account doesn't have access to it.";

export const activateClinicSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(activateSchema)
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId as string;

    let clinicLookup = supabaseAdmin.from("clinics").select("id, name, deleted_at").limit(1);
    clinicLookup = data.clinicId
      ? clinicLookup.eq("id", data.clinicId)
      : clinicLookup.ilike("code", data.clinicCode!.trim());
    const { data: clinic } = await clinicLookup.maybeSingle();

    if (!clinic || clinic.deleted_at) {
      throw new Error(GENERIC_FAILURE);
    }

    const [{ data: membership }, { data: superAdminRow }] = await Promise.all([
      supabaseAdmin
        .from("clinic_members")
        .select("active")
        .eq("clinic_id", clinic.id)
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin").maybeSingle(),
    ]);

    const authorized = Boolean(superAdminRow) || (Boolean(membership) && membership!.active);
    if (!authorized) {
      throw new Error(GENERIC_FAILURE);
    }

    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      app_metadata: { active_clinic_id: clinic.id },
    });
    if (updateErr) {
      throw new Error("Could not activate this clinic session. Please try again.");
    }

    await supabaseAdmin.from("audit_logs").insert({
      user_id: userId,
      clinic_id: clinic.id,
      action: "update",
      entity: "clinic",
      entity_id: clinic.id,
      metadata: { event: "clinic_session_activated" },
    });

    return { clinicId: clinic.id as string, clinicName: clinic.name as string };
  });
