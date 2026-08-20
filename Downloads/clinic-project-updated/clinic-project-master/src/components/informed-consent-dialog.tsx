import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";

// Clauses reproduced from the clinic's own Patient Consent Form. Each is
// tied to a stable key so a completed consent's `clauses` JSON records
// exactly what was initialed/agreed to.
export const CONSENT_CLAUSES: { key: string; title: string; body: string }[] = [
  {
    key: "treatment_consent",
    title: "Treatment consent",
    body: "I consent to any necessary dental treatments after the risks, benefits, and costs have been fully explained to me. These treatments include, but are not limited to, x-rays, cleanings, periodontal treatments, fillings, crowns, bridges, extractions, root canals, dentures, local anesthetics, and surgical procedures.",
  },
  {
    key: "medications",
    title: "Medications",
    body: "I understand that antibiotics, analgesics, and other medications may cause allergic reactions, including redness, swelling, pain, itching, vomiting, or anaphylactic shock.",
  },
  {
    key: "changes_in_treatment_plan",
    title: "Changes in treatment plan",
    body: "I acknowledge that treatment plans may need to be altered due to unforeseen conditions discovered during procedures. I give my permission for necessary changes and agree to cover any additional costs.",
  },
  {
    key: "xrays",
    title: "X-rays",
    body: "I understand that x-rays or radiographs are necessary for diagnosis and treatment planning but do not guarantee treatment success. Complications may arise, requiring changes to the treatment plan.",
  },
  {
    key: "tooth_removal",
    title: "Tooth removal",
    body: "I understand the alternatives to tooth removal and their risks and benefits. Removing teeth may not eliminate all infections and may require further treatment. Potential risks include pain, swelling, infection, dry socket, fractured jaw, and loss of sensation, which may require specialist intervention.",
  },
  {
    key: "crowns_bridges",
    title: "Crowns and bridges",
    body: "I understand tooth preparation for crowns and bridges may cause nerve irritation and sensitivity, that color mismatches are possible, and that delays in permanent cementation may incur additional charges and require remakes.",
  },
  {
    key: "root_canals",
    title: "Root canals",
    body: "I understand that root canal treatments do not guarantee tooth preservation, that complications can occur, and that a tooth may still require extraction despite treatment.",
  },
  {
    key: "periodontal_disease",
    title: "Periodontal disease",
    body: "I understand the severity of periodontal disease, which can cause gum and bone loss, potentially leading to tooth loss, and that treatment may include gum surgery or tooth extraction.",
  },
  {
    key: "fillings",
    title: "Fillings",
    body: "I understand the need for care when chewing on new fillings and the potential for temporary sensitivity, and that more extensive treatment may be required if additional decay or fractures are discovered.",
  },
  {
    key: "dentures",
    title: "Dentures",
    body: "I understand the importance of timely appointments for denture fitting to avoid poorly fitted dentures, and that delays may result in additional charges for remakes or adjustments.",
  },
  {
    key: "general_consent",
    title: "General consent",
    body: "I authorize dental treatments and understand modifications may be necessary. I accept responsibility for payment regardless of insurance coverage and confirm all treatments have been properly explained to me.",
  },
];

export function InformedConsentDialog({
  open,
  onOpenChange,
  patientId,
  clinicId,
  treatmentId,
  treatmentName,
  consultationId,
  dentistId,
  defaultSignatureName,
  onCompleted,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  patientId: string;
  clinicId: string;
  treatmentId: string;
  treatmentName: string;
  consultationId?: string | null;
  dentistId: string;
  defaultSignatureName?: string;
  onCompleted: (consentId: string) => void;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [signatureName, setSignatureName] = useState(defaultSignatureName ?? "");
  const [isGuardian, setIsGuardian] = useState(false);

  const allChecked = CONSENT_CLAUSES.every((c) => checked[c.key]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!allChecked) throw new Error("Please initial every clause to continue.");
      if (!signatureName.trim()) throw new Error("Signature name is required.");
      const { data, error } = await supabase
        .from("informed_consents")
        .insert({
          patient_id: patientId,
          clinic_id: clinicId,
          treatment_id: treatmentId,
          consultation_id: consultationId ?? null,
          clauses: checked,
          signature_name: signatureName.trim(),
          is_guardian: isGuardian,
          dentist_id: dentistId,
          created_by: dentistId,
        })
        .select("id")
        .single();
      if (error) throw error;
      await import("@/lib/audit").then(({ logAudit }) =>
        logAudit({ action: "create", entity: "informed_consent", entity_id: data.id, clinic_id: clinicId, metadata: { treatment: treatmentName } }),
      );
      return data.id as string;
    },
    onSuccess: (id) => {
      toast.success("Consent recorded");
      onCompleted(id);
      onOpenChange(false);
      setChecked({});
      setSignatureName(defaultSignatureName ?? "");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save consent"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" /> Informed consent — {treatmentName}
          </DialogTitle>
          <DialogDescription>
            This treatment requires informed consent before it can proceed. Review each item with the patient and check it once explained and agreed to.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {CONSENT_CLAUSES.map((c) => (
            <label key={c.key} className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-2.5 hover:bg-accent/50">
              <Checkbox
                checked={!!checked[c.key]}
                onCheckedChange={(v) => setChecked((prev) => ({ ...prev, [c.key]: !!v }))}
                className="mt-0.5"
              />
              <div>
                <div className="text-sm font-medium">{c.title}</div>
                <div className="text-xs text-muted-foreground">{c.body}</div>
              </div>
            </label>
          ))}
        </div>

        <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <div>
            <Label>Signed by (patient/parent/guardian) *</Label>
            <Input value={signatureName} onChange={(e) => setSignatureName(e.target.value)} placeholder="Full name" />
          </div>
          <label className="mt-6 flex items-center gap-2 text-sm">
            <Checkbox checked={isGuardian} onCheckedChange={(v) => setIsGuardian(!!v)} />
            Signed by parent/guardian
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending || !allChecked || !signatureName.trim()}>
            {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Submit consent & continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
