import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { ToothChart, type ToothMap } from "@/components/tooth-chart";
import { saveDraftTeeth } from "@/lib/dental";
import { useConfirm } from "@/components/confirm-dialog";
import { PatientFormFields, emptyPatientForm, type PatientFormState } from "@/components/patient-form-fields";
import { NoActiveClinicNotice } from "@/components/no-active-clinic-notice";

export const Route = createFileRoute("/_authenticated/patients/new")({
  head: () => ({
    meta: [
      { title: "New patient — MedFolio" },
      { name: "description", content: "Register a new patient in your active clinic." },
    ],
  }),
  component: NewPatient,
});

function NewPatient() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, activeClinicId } = Route.useRouteContext();
  const confirm = useConfirm();

  const [form, setForm] = useState<PatientFormState>(emptyPatientForm);
  function update<K extends keyof PatientFormState>(k: K, v: PatientFormState[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  const [teeth, setTeeth] = useState<ToothMap>({});

  const mutation = useMutation({
    mutationFn: async () => {
      if (!activeClinicId) throw new Error("Select a clinic before adding patients");
      if (!form.first_name || !form.last_name) throw new Error("Name is required");
      const payload = {
        ...form,
        clinic_id: activeClinicId,
        sex: form.sex || null,
        date_of_birth: form.date_of_birth || null,
        created_by: user.id,
      };
      const { data, error } = await supabase.from("patients").insert(payload).select("id").single();
      if (error) throw error;
      // Establish the patient's initial dental chart in the same workflow —
      // no separate trip to another section required. Upserts on
      // (patient_id, tooth_number), so this is also safe to run again.
      await saveDraftTeeth(supabase, { patientId: data.id, clinicId: activeClinicId, userId: user.id, teeth });
      await import("@/lib/audit").then(({ logAudit }) => logAudit({ action: "create", entity: "patient", entity_id: data.id, clinic_id: activeClinicId }));
      return data.id;
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast.success("Patient registered");
      navigate({ to: "/patients/$patientId", params: { patientId: id } });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save patient"),
  });

  async function handleSubmit() {
    const ok = await confirm({
      title: "Save new patient?",
      description: "This will create a new patient record in your active clinic.",
      confirmLabel: "Save patient",
    });
    if (ok) mutation.mutate();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">New patient</h1>
        <p className="text-sm text-muted-foreground">
          Register a new medical record. You can complete extra fields later.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
        className="space-y-4"
      >
        <PatientFormFields form={form} update={update} />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dental chart</CardTitle>
            <p className="text-xs text-muted-foreground">
              Optional — chart the patient's current tooth conditions now, or leave blank and fill it in from the Patient Master Record later. Tap a tooth to set its status.
            </p>
          </CardHeader>
          <CardContent>
            <ToothChart mode="draft" value={teeth} onChange={setTeeth} />
          </CardContent>
        </Card>

        <div className="flex items-center justify-between gap-3">
          {!activeClinicId ? (
            <NoActiveClinicNotice action="Saving a new patient" />
          ) : (
            <span />
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => navigate({ to: "/patients" })}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending || !activeClinicId}>
              {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save patient
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
