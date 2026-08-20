import { Building2 } from "lucide-react";

/**
 * A calm, inline nudge — never a full-page block. Clinic-scoped pages stay
 * fully navigable and viewable with no active clinic; this just tells the
 * person where to pick one (their profile menu, top right) when they're
 * about to do something that needs clinic context.
 */
export function NoActiveClinicNotice({ action = "This action" }: { action?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <Building2 className="h-3.5 w-3.5 shrink-0" />
      <span>{action} needs an active clinic. Pick one from your profile menu, top right.</span>
    </div>
  );
}
