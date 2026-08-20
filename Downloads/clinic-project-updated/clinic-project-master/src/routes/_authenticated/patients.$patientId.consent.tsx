import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { CONSENT_CLAUSES, CONSENT_AGREEMENT_TEXT } from "@/lib/consent-clauses";
import { SignaturePad, type SignaturePadHandle } from "@/components/signature-pad";
import { logAudit } from "@/lib/audit";
import { formatDate, fullName } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/patients/$patientId/consent")({
  validateSearch: (search: Record<string, unknown>) => ({
    treatmentId: typeof search.treatmentId === "string" ? search.treatmentId : "",
    consultationId: typeof search.consultationId === "string" ? search.consultationId : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Patient Consent Form — MedFolio" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConsentPage,
});

// Sessionstorage key a caller (the treatment-record form) can watch for to
// pick back up after this page hands off. See patients.$patientId.tsx.
export function consentResultKey(patientId: string) {
  return `consent-result:${patientId}`;
}

function ConsentPage() {
  const { patientId } = Route.useParams();
  const { treatmentId, consultationId } = Route.useSearch();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const sigRef = useRef<SignaturePadHandle>(null);

  const { data: patient, isLoading: patientLoading } = useQuery({
    queryKey: ["patient", patientId, "consent-header"],
    queryFn: async () => {
      const { data } = await supabase
        .from("patients")
        .select("id, first_name, last_name, middle_name, address, contact_number, email, clinic_id")
        .eq("id", patientId)
        .maybeSingle();
      return data;
    },
  });

  const { data: treatment, isLoading: treatmentLoading } = useQuery({
    queryKey: ["treatment", treatmentId],
    queryFn: async () => {
      if (!treatmentId) return null;
      const { data } = await supabase.from("treatments").select("id, name").eq("id", treatmentId).maybeSingle();
      return data;
    },
    enabled: !!treatmentId,
  });

  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [signatureName, setSignatureName] = useState("");
  const [isGuardian, setIsGuardian] = useState(false);
  const allChecked = CONSENT_CLAUSES.every((c) => checked[c.key]);

  function goBack() {
    navigate({ to: "/patients/$patientId", params: { patientId } });
  }

  const submit = useMutation({
    mutationFn: async () => {
      if (!patient) throw new Error("Patient record not loaded yet.");
      if (!treatmentId) throw new Error("No treatment specified for this consent.");
      if (!allChecked) throw new Error("Please check every clause to continue.");
      if (!signatureName.trim()) throw new Error("Signature name is required.");
      const signatureData = sigRef.current?.toDataUrl();
      if (!signatureData) throw new Error("Please sign in the signature box before submitting.");

      const { data, error } = await supabase
        .from("informed_consents")
        .insert({
          patient_id: patientId,
          clinic_id: patient.clinic_id,
          treatment_id: treatmentId,
          consultation_id: consultationId ?? null,
          clauses: checked,
          signature_name: signatureName.trim(),
          signature_data: signatureData,
          is_guardian: isGuardian,
          dentist_id: user.id,
          created_by: user.id,
        })
        .select("id")
        .single();
      if (error) throw error;

      await logAudit({
        action: "create",
        entity: "informed_consent",
        entity_id: data.id,
        clinic_id: patient.clinic_id,
        metadata: { treatment: treatment?.name },
      });

      return data.id as string;
    },
    onSuccess: (consentId) => {
      toast.success("Consent recorded");
      sessionStorage.setItem(consentResultKey(patientId), JSON.stringify({ consentId, treatmentId, ts: Date.now() }));
      goBack();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save consent"),
  });

  const loading = patientLoading || treatmentLoading;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-16">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={goBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back to patient
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <ShieldCheck className="h-5 w-5 text-primary" /> Patient Consent Form
          </CardTitle>
          {treatment && <p className="text-sm text-muted-foreground">For treatment: {treatment.name}</p>}
        </CardHeader>
        <CardContent className="space-y-6">
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" /> Loading…
            </div>
          ) : !patient ? (
            <div className="py-10 text-center text-sm text-destructive">Patient not found.</div>
          ) : (
            <>
              <section className="space-y-3 rounded-md border border-border p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Patient's detail</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs text-muted-foreground">Name</Label>
                    <div className="text-sm font-medium">{fullName(patient)}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Appointment date</Label>
                    <div className="text-sm font-medium">{formatDate(new Date().toISOString())}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Address</Label>
                    <div className="text-sm">{patient.address || "—"}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Phone</Label>
                    <div className="text-sm">{patient.contact_number || "—"}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">E-mail</Label>
                    <div className="text-sm">{patient.email || "—"}</div>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Patient's consent</div>
                {CONSENT_CLAUSES.map((c) => (
                  <label key={c.key} className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-3 hover:bg-accent/50">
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
              </section>

              <section className="space-y-3 rounded-md border border-border p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Agreement</div>
                <p className="text-xs text-muted-foreground">{CONSENT_AGREEMENT_TEXT}</p>

                <div className="grid gap-3 pt-2 sm:grid-cols-2">
                  <div>
                    <Label>Signed by (patient/parent/guardian) *</Label>
                    <Input value={signatureName} onChange={(e) => setSignatureName(e.target.value)} placeholder="Full name" />
                  </div>
                  <label className="mt-6 flex items-center gap-2 text-sm">
                    <Checkbox checked={isGuardian} onCheckedChange={(v) => setIsGuardian(!!v)} />
                    Signed by parent/guardian
                  </label>
                </div>

                <div>
                  <Label>Signature *</Label>
                  <SignaturePad ref={sigRef} />
                </div>
              </section>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button variant="outline" onClick={goBack}>Cancel</Button>
                <Button onClick={() => submit.mutate()} disabled={submit.isPending || !allChecked || !signatureName.trim()}>
                  {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Submit consent & continue
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
