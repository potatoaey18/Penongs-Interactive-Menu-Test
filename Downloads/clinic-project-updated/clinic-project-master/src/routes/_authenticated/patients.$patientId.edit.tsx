import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useConfirm } from "@/components/confirm-dialog";
import { PatientFormFields, emptyPatientForm, type PatientFormState } from "@/components/patient-form-fields";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/patients/$patientId/edit")({
  head: () => ({
    meta: [
      { title: "Edit patient — MedFolio" },
      { name: "description", content: "Update this patient's master record." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EditPatient,
});

function EditPatient() {
  const { patientId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const { data: patient, isLoading } = useQuery({
    queryKey: ["patient", patientId],
    queryFn: async () => {
      const { data } = await supabase.from("patients").select("*").eq("id", patientId).maybeSingle();
      return data;
    },
  });

  const [form, setForm] = useState<PatientFormState>(emptyPatientForm);
  const [loaded, setLoaded] = useState(false);

  // Load the existing record's values into the form once, so edits start
  // from what's actually saved rather than a blank slate.
  useEffect(() => {
    if (patient && !loaded) {
      setForm({
        first_name: patient.first_name ?? "",
        last_name: patient.last_name ?? "",
        middle_name: patient.middle_name ?? "",
        date_of_birth: patient.date_of_birth ?? "",
        sex: (patient.sex ?? "") as PatientFormState["sex"],
        civil_status: patient.civil_status ?? "",
        nationality: patient.nationality ?? "",
        address: patient.address ?? "",
        contact_number: patient.contact_number ?? "",
        email: patient.email ?? "",
        occupation: patient.occupation ?? "",
        philhealth_no: patient.philhealth_no ?? "",
        senior_citizen_id: patient.senior_citizen_id ?? "",
        pwd_id: patient.pwd_id ?? "",
        passport_no: patient.passport_no ?? "",
        drivers_license_no: patient.drivers_license_no ?? "",
        blood_type: patient.blood_type ?? "",
        allergies: patient.allergies ?? "",
        existing_conditions: patient.existing_conditions ?? "",
        family_history: patient.family_history ?? "",
        surgical_history: patient.surgical_history ?? "",
        current_medications: patient.current_medications ?? "",
        smoking_history: patient.smoking_history ?? "",
        alcohol_history: patient.alcohol_history ?? "",
        pregnancy_history: patient.pregnancy_history ?? "",
        medical_alerts: patient.medical_alerts ?? "",
        insurance_provider: patient.insurance_provider ?? "",
        insurance_policy_no: patient.insurance_policy_no ?? "",
        emergency_contact_name: patient.emergency_contact_name ?? "",
        emergency_contact_phone: patient.emergency_contact_phone ?? "",
        emergency_contact_relation: patient.emergency_contact_relation ?? "",
        notes: patient.notes ?? "",
      });
      setLoaded(true);
    }
  }, [patient, loaded]);

  function update<K extends keyof PatientFormState>(k: K, v: PatientFormState[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!form.first_name || !form.last_name) throw new Error("Name is required");
      // Update in place — clinic_id is never touched here, so the record
      // stays with the clinic it was created under, and this can never
      // create a second patient row.
      const { error } = await supabase
        .from("patients")
        .update({ ...form, sex: form.sex || null, date_of_birth: form.date_of_birth || null })
        .eq("id", patientId);
      if (error) throw error;
      await logAudit({ action: "update", entity: "patient", entity_id: patientId, clinic_id: patient?.clinic_id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patient", patientId] });
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast.success("Patient updated");
      navigate({ to: "/patients/$patientId", params: { patientId } });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save changes"),
  });

  async function handleSubmit() {
    const ok = await confirm({
      title: "Save changes to this patient?",
      description: "This updates the patient's master record in place.",
      confirmLabel: "Save changes",
    });
    if (ok) mutation.mutate();
  }

  if (isLoading || !loaded) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }
  if (!patient) {
    return (
      <div className="p-6">
        <p className="text-sm text-muted-foreground">Patient not found.</p>
        <Button variant="link" onClick={() => navigate({ to: "/patients" })}>Back to patients</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/patients/$patientId" params={{ patientId }}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back to patient
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Edit patient</h1>
        <p className="text-sm text-muted-foreground">
          Updating {form.first_name} {form.last_name}'s master record.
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

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate({ to: "/patients/$patientId", params: { patientId } })}>
            Cancel
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save changes
          </Button>
        </div>
      </form>
    </div>
  );
}
