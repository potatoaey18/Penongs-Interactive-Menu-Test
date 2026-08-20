import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { ArrowLeft, ClipboardList, FlaskConical, Pill, Stethoscope, Activity, Plus, Loader2, FileText, ExternalLink, Printer, UploadCloud, Star, Smile, ShieldCheck, Pencil } from "lucide-react";
import { ageFrom, formatDate, formatDateTime, fullName } from "@/lib/format";
import { logAudit } from "@/lib/audit";
import { generatePrescriptionPdf } from "@/lib/rx-pdf";
import { useEffect } from "react";
import { ToothChart } from "@/components/tooth-chart";
import { consentResultKey } from "./patients.$patientId.consent";
import { useFavorite } from "@/components/favorite-star";
import { HealthHistoryTab } from "@/components/health-history-tab";
import { ConsentStatusBadge, PaymentStatusBadge, getConsentStatus, getPaymentStatus, PAYMENT_METHOD_LABELS } from "@/components/status-badges";
import { useConfirm } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated/patients/$patientId")({
  head: () => ({
    meta: [
      { title: "Patient — MedFolio" },
      { name: "description", content: "Patient medical record and history." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PatientDetail,
});

function PatientDetail() {
  const { patientId } = Route.useParams();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();

  useEffect(() => {
    logAudit({ action: "view", entity: "patient", entity_id: patientId });
  }, [patientId]);

  const { data: patient, isLoading } = useQuery({
    queryKey: ["patient", patientId],
    queryFn: async () => {
      const { data } = await supabase.from("patients").select("*, clinic:clinics(id, name)").eq("id", patientId).maybeSingle();
      return data;
    },
  });

  const { data: consultations = [] } = useQuery({
    queryKey: ["consultations", patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("consultations")
        .select("*")
        .eq("patient_id", patientId)
        .order("consult_date", { ascending: false });
      return data ?? [];
    },
  });

  const { data: vitals = [] } = useQuery({
    queryKey: ["vitals", patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("vitals")
        .select("*")
        .eq("patient_id", patientId)
        .order("recorded_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: prescriptions = [] } = useQuery({
    queryKey: ["prescriptions", patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("prescriptions")
        .select("*, items:prescription_items(*)")
        .eq("patient_id", patientId)
        .order("issued_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: labs = [] } = useQuery({
    queryKey: ["labs", patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("lab_results")
        .select("*")
        .eq("patient_id", patientId)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }
  if (!patient) {
    return (
      <div className="p-6">
        <p className="text-sm text-muted-foreground">Patient not found.</p>
        <Button variant="link" onClick={() => navigate({ to: "/patients" })}>
          Back to patients
        </Button>
      </div>
    );
  }

  type EventItem =
    | { kind: "consult"; when: string; title: string; sub: string; id: string }
    | { kind: "vitals"; when: string; title: string; sub: string; id: string }
    | { kind: "rx"; when: string; title: string; sub: string; id: string }
    | { kind: "lab"; when: string; title: string; sub: string; id: string };
  const timeline: EventItem[] = [
    ...consultations.map((c): EventItem => ({
      kind: "consult",
      when: c.consult_date,
      title: "Consultation",
      sub: c.chief_complaint || c.diagnosis || "SOAP recorded",
      id: c.id,
    })),
    ...vitals.map((v): EventItem => ({
      kind: "vitals",
      when: v.recorded_at,
      title: "Vitals recorded",
      sub: [v.bp_systolic && `BP ${v.bp_systolic}/${v.bp_diastolic}`, v.heart_rate && `HR ${v.heart_rate}`, v.temperature_c && `Temp ${v.temperature_c}°C`]
        .filter(Boolean)
        .join(" · "),
      id: v.id,
    })),
    ...prescriptions.map((r): EventItem => ({
      kind: "rx",
      when: r.issued_at,
      title: "Prescription issued",
      sub: (r.items ?? []).map((i: { medicine: string }) => i.medicine).slice(0, 3).join(", "),
      id: r.id,
    })),
    ...labs.map((l): EventItem => ({
      kind: "lab",
      when: l.created_at,
      title: `Lab: ${l.title}`,
      sub: l.category || "Uploaded",
      id: l.id,
    })),
  ].sort((a, b) => new Date(b.when).getTime() - new Date(a.when).getTime());

  const iconOf = { consult: Stethoscope, vitals: Activity, rx: Pill, lab: FlaskConical };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/patients" })}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Patients
        </Button>
        <div className="flex gap-2">
          <FavoriteToggle patientId={patient.id} userId={user.id} />
          <Button asChild variant="outline">
            <Link to="/patients/$patientId/edit" params={{ patientId: patient.id }}>
              <Pencil className="mr-1 h-4 w-4" /> Edit patient
            </Link>
          </Button>
          <NewVitalsDialog patientId={patient.id} userId={user.id} />
          <NewLabDialog patientId={patient.id} clinicId={patient.clinic_id} userId={user.id} />
          <Button asChild>
            <Link to="/consultations/new" search={{ patientId: patient.id }}>
              <ClipboardList className="mr-1 h-4 w-4" /> New consultation
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
              {initialsOf(patient)}
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{fullName(patient)}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span>{ageFrom(patient.date_of_birth) ?? "—"} yrs</span>
                <span className="text-border">·</span>
                <span className="capitalize">{patient.sex ?? "—"}</span>
                <span className="text-border">·</span>
                <span>{patient.contact_number ?? "—"}</span>
                <span className="text-border">·</span>
                <Badge variant="secondary" className="rounded-sm font-normal">
                  {(patient.clinic as { name?: string } | null)?.name ?? "—"}
                </Badge>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-3 text-sm md:grid-cols-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <Info label="Blood type" v={patient.blood_type} />
            <Info label="PhilHealth" v={patient.philhealth_no} />
            <Info label="Allergies" v={patient.allergies} highlight />
            <Info label="Conditions" v={patient.existing_conditions} />
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="overview">
        <TabsList className="h-9 rounded-md bg-muted p-0.5">
          <TabsTrigger value="overview" className="rounded-sm text-xs">Overview</TabsTrigger>
          <TabsTrigger value="health" className="rounded-sm text-xs">Health history</TabsTrigger>
          <TabsTrigger value="timeline" className="rounded-sm text-xs">Timeline</TabsTrigger>
          <TabsTrigger value="dental" className="rounded-sm text-xs">Dental chart</TabsTrigger>
          <TabsTrigger value="txchart" className="rounded-sm text-xs">Treatment chart</TabsTrigger>
          <TabsTrigger value="consults" className="rounded-sm text-xs">Consultations ({consultations.length})</TabsTrigger>
          <TabsTrigger value="rx" className="rounded-sm text-xs">Prescriptions ({prescriptions.length})</TabsTrigger>
          <TabsTrigger value="labs" className="rounded-sm text-xs">Lab results ({labs.length})</TabsTrigger>
          <TabsTrigger value="vitals" className="rounded-sm text-xs">Vitals ({vitals.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Identity & contact</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Info label="Middle name" v={patient.middle_name} />
                <Info label="Civil status" v={patient.civil_status} />
                <Info label="Nationality" v={patient.nationality} />
                <Info label="Occupation" v={patient.occupation} />
                <Info label="Contact number" v={patient.contact_number} />
                <Info label="Email" v={patient.email} />
                <div className="col-span-2"><Info label="Address" v={patient.address} /></div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">IDs & insurance</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Info label="PhilHealth" v={patient.philhealth_no} />
                <Info label="Senior citizen ID" v={patient.senior_citizen_id} />
                <Info label="PWD ID" v={patient.pwd_id} />
                <Info label="Passport no." v={patient.passport_no} />
                <Info label="Driver's license" v={patient.drivers_license_no} />
                <Info label="Insurance provider" v={patient.insurance_provider} />
                <Info label="Insurance policy no." v={patient.insurance_policy_no} />
              </CardContent>
            </Card>

            <Card className="md:col-span-2">
              <CardHeader className="pb-2"><CardTitle className="text-base">Medical history</CardTitle></CardHeader>
              <CardContent className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
                <Info label="Blood type" v={patient.blood_type} />
                <Info label="Medical alerts" v={patient.medical_alerts} highlight />
                <Info label="Allergies" v={patient.allergies} highlight />
                <Info label="Existing conditions" v={patient.existing_conditions} />
                <Info label="Current medications" v={patient.current_medications} />
                <Info label="Family history" v={patient.family_history} />
                <Info label="Surgical history" v={patient.surgical_history} />
                <Info label="Smoking history" v={patient.smoking_history} />
                <Info label="Alcohol history" v={patient.alcohol_history} />
                <Info label="Pregnancy history" v={patient.pregnancy_history} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Emergency contact</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Info label="Name" v={patient.emergency_contact_name} />
                <Info label="Phone" v={patient.emergency_contact_phone} />
                <Info label="Relationship" v={patient.emergency_contact_relation} />
              </CardContent>
            </Card>

            {patient.notes && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Notes</CardTitle></CardHeader>
                <CardContent className="text-sm text-muted-foreground">{patient.notes}</CardContent>
              </Card>
            )}

            <Card className="md:col-span-2">
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-base">Dental chart</CardTitle>
                <TeethSummaryBadge patientId={patient.id} />
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Charted teeth and their conditions live on the <span className="font-medium text-foreground">Dental chart</span> tab.
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="health">
          <HealthHistoryTab patientId={patient.id} clinicId={patient.clinic_id} userId={user.id} />
        </TabsContent>

        <TabsContent value="dental">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Dental chart</CardTitle>
              <p className="text-xs text-muted-foreground">Tap a tooth to record its condition. Saved instantly against this patient.</p>
            </CardHeader>
            <CardContent>
              <ToothChart mode="live" patientId={patient.id} clinicId={patient.clinic_id} userId={user.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="txchart">
          <TreatmentChartTab patientId={patient.id} clinicId={patient.clinic_id} userId={user.id} patientName={fullName(patient)} consultations={consultations} />
        </TabsContent>

        <TabsContent value="timeline">
          <Card>
            <CardContent className="p-4">
              {timeline.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No events yet.</p>
              ) : (
                <ol className="divide-y divide-border">
                  {timeline.map((e) => {
                    const Icon = iconOf[e.kind];
                    return (
                      <li key={e.kind + e.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border bg-muted text-muted-foreground">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <div className="font-medium">{e.title}</div>
                            <div className="shrink-0 text-xs text-muted-foreground">{formatDateTime(e.when)}</div>
                          </div>
                          {e.sub && <div className="truncate text-sm text-muted-foreground">{e.sub}</div>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="consults" className="space-y-3">
          {consultations.length === 0 && <Empty text="No consultations yet." />}
          {consultations.map((c) => (
            <Card key={c.id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {formatDateTime(c.consult_date)} · <span className="text-muted-foreground">{c.consultation_type?.replace("_", " ")}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {c.chief_complaint && <Row label="Chief complaint" v={c.chief_complaint} />}
                {c.history_present_illness && <Row label="HPI" v={c.history_present_illness} />}
                {c.physical_exam && <Row label="Physical exam" v={c.physical_exam} />}
                {c.assessment && <Row label="Assessment" v={c.assessment} />}
                {c.diagnosis && <Row label="Diagnosis" v={c.diagnosis} />}
                {c.treatment_plan && <Row label="Treatment plan" v={c.treatment_plan} />}
                {c.follow_up_date && <Row label="Follow-up" v={formatDate(c.follow_up_date)} />}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="rx" className="space-y-3">
          {prescriptions.length === 0 && <Empty text="No prescriptions yet." />}
          {prescriptions.map((r) => (
            <Card key={r.id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Rx · {formatDate(r.issued_at)}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {(r.items ?? []).map((it: { id: string; medicine: string; dosage?: string | null; frequency?: string | null; duration?: string | null; instructions?: string | null }) => (
                  <div key={it.id} className="rounded-md border border-border p-2">
                    <div className="font-medium">{it.medicine}</div>
                    <div className="text-xs text-muted-foreground">
                      {[it.dosage, it.frequency, it.duration].filter(Boolean).join(" · ")}
                    </div>
                    {it.instructions && <div className="mt-1 text-xs">{it.instructions}</div>}
                  </div>
                ))}
                {r.notes && <p className="text-muted-foreground">{r.notes}</p>}
                <div className="pt-2">
                  <PrintRxButton rx={r} patient={patient} doctorId={user.id} />
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="labs" className="space-y-3">
          {labs.length === 0 && <Empty text="No lab results uploaded yet." />}
          {labs.map((l) => (
            <Card key={l.id}>
              <CardContent className="flex items-center justify-between p-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-border bg-muted text-muted-foreground">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium">{l.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {[l.category, l.result_date ? formatDate(l.result_date) : formatDate(l.created_at)].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                </div>
                <OpenLabButton path={l.file_path} />
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="vitals" className="space-y-3">
          {vitals.length === 0 && <Empty text="No vitals recorded yet." />}
          {vitals.length > 0 && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                      <th className="p-2 font-medium">Recorded</th>
                      <th className="p-2 font-medium">BP</th>
                      <th className="p-2 font-medium">HR</th>
                      <th className="p-2 font-medium">Temp</th>
                      <th className="p-2 font-medium">RR</th>
                      <th className="p-2 font-medium">SpO₂</th>
                      <th className="p-2 font-medium">Weight</th>
                      <th className="p-2 font-medium">Height</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vitals.map((v) => (
                      <tr key={v.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                        <td className="p-2 text-muted-foreground">{formatDateTime(v.recorded_at)}</td>
                        <td className="p-2">{v.bp_systolic ? `${v.bp_systolic}/${v.bp_diastolic ?? "?"}` : "—"}</td>
                        <td className="p-2">{v.heart_rate ?? "—"}</td>
                        <td className="p-2">{v.temperature_c ?? "—"}</td>
                        <td className="p-2">{v.respiratory_rate ?? "—"}</td>
                        <td className="p-2">{v.spo2 ?? "—"}</td>
                        <td className="p-2">{v.weight_kg ?? "—"}</td>
                        <td className="p-2">{v.height_cm ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TeethSummaryBadge({ patientId }: { patientId: string }) {
  const { data } = useQuery({
    queryKey: ["patient-teeth", patientId],
    queryFn: async () => {
      const { data } = await supabase.from("patient_teeth").select("status").eq("patient_id", patientId);
      return data ?? [];
    },
  });
  const charted = (data ?? []).filter((r) => r.status).length;
  return (
    <Badge variant="secondary" className="gap-1">
      <Smile className="h-3 w-3" /> {charted} tooth{charted === 1 ? "" : "s"} charted
    </Badge>
  );
}

type TreatmentRecord = {
  id: string;
  treatment_date: string;
  tooth_numbers: string | null;
  procedure: string;
  amount_charged: number;
  amount_paid: number;
  balance: number;
  payment_method: "cash" | "gcash" | "maya" | "bank" | null;
  payment_bank: string | null;
  payment_reference: string | null;
  refunded: boolean;
  dentist: { full_name: string | null } | null;
  treatment: { name: string; informed_consent_required: boolean } | null;
  informed_consent_id: string | null;
};

type CatalogTreatment = { id: string; name: string; informed_consent_required: boolean; default_price: number | null };
type ConsultRef = { id: string; consult_date: string };

function TreatmentChartTab({
  patientId,
  clinicId,
  userId,
  patientName,
  consultations,
}: {
  patientId: string;
  clinicId: string;
  userId: string;
  patientName: string;
  consultations: ConsultRef[];
}) {
  const qc = useQueryClient();

  // If the user was sent to the full-page consent form (see
  // NewTreatmentRecordDialog.handleSubmit) and it succeeded, its result is
  // waiting in sessionStorage. Finish creating the treatment record here,
  // now that we have a real informed_consent_id to attach to it.
  useEffect(() => {
    const resultRaw = sessionStorage.getItem(consentResultKey(patientId));
    const draftRaw = sessionStorage.getItem(pendingTreatmentKey(patientId));
    if (!resultRaw || !draftRaw) return;
    sessionStorage.removeItem(consentResultKey(patientId));
    sessionStorage.removeItem(pendingTreatmentKey(patientId));
    try {
      const result = JSON.parse(resultRaw) as { consentId: string; treatmentId: string };
      const draft = JSON.parse(draftRaw) as PendingTreatmentDraft;
      if (draft.treatment_id !== result.treatmentId) return;
      (async () => {
        const { error } = await supabase.from("treatment_records").insert({
          patient_id: patientId,
          clinic_id: clinicId,
          consultation_id: draft.consultation_id || null,
          treatment_id: draft.treatment_id || null,
          informed_consent_id: result.consentId,
          tooth_numbers: draft.tooth_numbers || null,
          procedure: draft.procedure.trim(),
          dentist_id: userId,
          treatment_date: draft.date,
          amount_charged: draft.amount_charged ? Number(draft.amount_charged) : 0,
          amount_paid: draft.amount_paid ? Number(draft.amount_paid) : 0,
          payment_method: draft.payment_method || null,
          payment_bank: draft.payment_method === "bank" ? draft.payment_bank.trim() : null,
          payment_reference: draft.payment_reference.trim() || null,
          paid_at: Number(draft.amount_paid) > 0 ? draft.date : null,
          refunded: draft.refunded,
          created_by: userId,
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        await logAudit({ action: "create", entity: "treatment_record", entity_id: patientId, clinic_id: clinicId, metadata: { procedure: draft.procedure } });
        toast.success("Treatment logged");
        qc.invalidateQueries({ queryKey: ["treatment-records", patientId] });
      })();
    } catch {
      // malformed sessionStorage payload — nothing to recover, already cleared above
    }
  }, [patientId, clinicId, userId, qc]);

  const { data: records = [], isLoading } = useQuery({
    queryKey: ["treatment-records", patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("treatment_records")
        .select("id, treatment_date, tooth_numbers, procedure, amount_charged, amount_paid, balance, payment_method, payment_bank, payment_reference, refunded, informed_consent_id, dentist:profiles(full_name), treatment:treatments(name, informed_consent_required)")
        .eq("patient_id", patientId)
        .order("treatment_date", { ascending: false });
      return (data ?? []) as unknown as TreatmentRecord[];
    },
  });

  const { data: catalog = [] } = useQuery({
    queryKey: ["treatments", clinicId],
    queryFn: async () => {
      const { data } = await supabase.from("treatments").select("id, name, informed_consent_required, default_price").eq("clinic_id", clinicId).eq("active", true).order("name");
      return (data ?? []) as CatalogTreatment[];
    },
  });

  const totals = records.reduce(
    (acc, r) => ({ charged: acc.charged + Number(r.amount_charged), paid: acc.paid + Number(r.amount_paid), balance: acc.balance + Number(r.balance) }),
    { charged: 0, paid: 0, balance: 0 },
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-sm">
          <div><span className="text-muted-foreground">Charged:</span> <span className="font-medium">₱{totals.charged.toLocaleString()}</span></div>
          <div><span className="text-muted-foreground">Paid:</span> <span className="font-medium">₱{totals.paid.toLocaleString()}</span></div>
          <div><span className="text-muted-foreground">Balance:</span> <span className={`font-medium ${totals.balance > 0 ? "text-destructive" : ""}`}>₱{totals.balance.toLocaleString()}</span></div>
        </div>
        <NewTreatmentRecordDialog
          patientId={patientId}
          clinicId={clinicId}
          userId={userId}
          patientName={patientName}
          catalog={catalog}
          consultations={consultations}
          onSaved={() => qc.invalidateQueries({ queryKey: ["treatment-records", patientId] })}
        />
      </div>

      {isLoading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
      ) : records.length === 0 ? (
        <Empty text="No treatments logged yet." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">Date</th>
                  <th className="p-2 font-medium">Tooth No./s</th>
                  <th className="p-2 font-medium">Procedure</th>
                  <th className="p-2 font-medium">Dentist/s</th>
                  <th className="p-2 font-medium">Consent</th>
                  <th className="p-2 font-medium">Amount charged</th>
                  <th className="p-2 font-medium">Amount paid</th>
                  <th className="p-2 font-medium">Balance</th>
                  <th className="p-2 font-medium">Payment</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  const consentStatus = getConsentStatus(!!r.treatment?.informed_consent_required, !!r.informed_consent_id);
                  const paymentStatus = getPaymentStatus(Number(r.amount_charged), Number(r.amount_paid), r.refunded);
                  return (
                    <tr key={r.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                      <td className="p-2 text-muted-foreground">{formatDate(r.treatment_date)}</td>
                      <td className="p-2">{r.tooth_numbers || "—"}</td>
                      <td className="p-2">{r.procedure}</td>
                      <td className="p-2">{r.dentist?.full_name ?? "—"}</td>
                      <td className="p-2"><ConsentStatusBadge status={consentStatus} /></td>
                      <td className="p-2">₱{Number(r.amount_charged).toLocaleString()}</td>
                      <td className="p-2">₱{Number(r.amount_paid).toLocaleString()}</td>
                      <td className={`p-2 ${Number(r.balance) > 0 ? "text-destructive" : ""}`}>₱{Number(r.balance).toLocaleString()}</td>
                      <td className="p-2">
                        <div className="flex flex-col gap-1">
                          <PaymentStatusBadge status={paymentStatus} />
                          {r.payment_method && (
                            <span className="text-[10px] text-muted-foreground">
                              {PAYMENT_METHOD_LABELS[r.payment_method]}{r.payment_bank ? ` — ${r.payment_bank}` : ""}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

type PendingTreatmentDraft = {
  treatment_id: string;
  procedure: string;
  tooth_numbers: string;
  consultation_id: string;
  date: string;
  amount_charged: string;
  amount_paid: string;
  payment_method: "" | "cash" | "gcash" | "maya" | "bank";
  payment_bank: string;
  payment_reference: string;
  refunded: boolean;
};

function pendingTreatmentKey(patientId: string) {
  return `pending-treatment:${patientId}`;
}

function NewTreatmentRecordDialog({
  patientId,
  clinicId,
  userId,
  patientName,
  catalog,
  consultations,
  onSaved,
}: {
  patientId: string;
  clinicId: string;
  userId: string;
  patientName: string;
  catalog: CatalogTreatment[];
  consultations: ConsultRef[];
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const emptyFields = {
    treatment_id: "",
    procedure: "",
    tooth_numbers: "",
    consultation_id: "",
    date: new Date().toISOString().slice(0, 10),
    amount_charged: "",
    amount_paid: "",
    payment_method: "" as "" | "cash" | "gcash" | "maya" | "bank",
    payment_bank: "",
    payment_reference: "",
    refunded: false,
  };
  const [f, setF] = useState(emptyFields);

  const selectedTreatment = catalog.find((t) => t.id === f.treatment_id) ?? null;

  async function saveRecord(consentId: string | null) {
    if (!f.procedure.trim()) {
      toast.error("Procedure is required");
      return;
    }
    if (f.payment_method === "bank" && !f.payment_bank.trim()) {
      toast.error("Specify which bank was used");
      return;
    }
    const { error } = await supabase.from("treatment_records").insert({
      patient_id: patientId,
      clinic_id: clinicId,
      consultation_id: f.consultation_id || null,
      treatment_id: f.treatment_id || null,
      informed_consent_id: consentId,
      tooth_numbers: f.tooth_numbers || null,
      procedure: f.procedure.trim(),
      dentist_id: userId,
      treatment_date: f.date,
      amount_charged: f.amount_charged ? Number(f.amount_charged) : 0,
      amount_paid: f.amount_paid ? Number(f.amount_paid) : 0,
      payment_method: f.payment_method || null,
      payment_bank: f.payment_method === "bank" ? f.payment_bank.trim() : null,
      payment_reference: f.payment_reference.trim() || null,
      paid_at: Number(f.amount_paid) > 0 ? f.date : null,
      refunded: f.refunded,
      created_by: userId,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    await logAudit({ action: "create", entity: "treatment_record", entity_id: patientId, clinic_id: clinicId, metadata: { procedure: f.procedure } });
    toast.success("Treatment logged");
    onSaved();
    setOpen(false);
    setF(emptyFields);
  }

  async function handleSubmit() {
    // Close the "Log treatment" dialog before opening the confirm popup.
    // Radix's AlertDialog (used by useConfirm) doesn't reliably layer on
    // top of an already-open Dialog — it can end up rendered but visually
    // stuck behind the entry dialog's overlay, unclickable and silent (no
    // console error), which looks exactly like "nothing happens". Closing
    // first avoids the nested-modal stack entirely; we reopen with the
    // same form state if the user cancels.
    setOpen(false);
    const ok = await confirm({
      title: "Log this treatment?",
      description: "This adds a new entry to the patient's treatment chart.",
      confirmLabel: "Log treatment",
    });
    if (!ok) {
      setOpen(true);
      return;
    }

    if (selectedTreatment?.informed_consent_required) {
      // Treatment-specific consent required: check whether this patient has
      // already consented to this treatment before proceeding.
      const { data: existing } = await supabase
        .from("informed_consents")
        .select("id")
        .eq("patient_id", patientId)
        .eq("treatment_id", selectedTreatment.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existing) {
        await saveRecord(existing.id);
      } else {
        sessionStorage.setItem(pendingTreatmentKey(patientId), JSON.stringify(f));
        navigate({
          to: "/patients/$patientId/consent",
          params: { patientId },
          search: { treatmentId: selectedTreatment.id, consultationId: f.consultation_id || undefined },
        });
      }
      return;
    }
    await saveRecord(null);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm"><Plus className="mr-1 h-4 w-4" /> Add entry</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader><DialogTitle>Log treatment</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Treatment (optional)</Label>
              <Select
                value={f.treatment_id}
                onValueChange={(v) => {
                  const t = catalog.find((c) => c.id === v);
                  setF({ ...f, treatment_id: v, procedure: t?.name ?? f.procedure, amount_charged: t?.default_price != null ? String(t.default_price) : f.amount_charged });
                }}
              >
                <SelectTrigger><SelectValue placeholder="Pick from catalog, or leave blank" /></SelectTrigger>
                <SelectContent>
                  {catalog.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}{t.informed_consent_required ? " (consent required)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedTreatment?.informed_consent_required && (
                <p className="mt-1 flex items-center gap-1 text-xs text-amber-600">
                  <ShieldCheck className="h-3.5 w-3.5" /> This treatment requires informed consent before it can be logged.
                </p>
              )}
            </div>
            <div><Label>Procedure *</Label><Input value={f.procedure} onChange={(e) => setF({ ...f, procedure: e.target.value })} placeholder="e.g. Composite filling" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Tooth No./s</Label><Input value={f.tooth_numbers} onChange={(e) => setF({ ...f, tooth_numbers: e.target.value })} placeholder="e.g. 16, 17" /></div>
              <div><Label>Date</Label><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            </div>
            <div>
              <Label>PX record (optional)</Label>
              <Select value={f.consultation_id} onValueChange={(v) => setF({ ...f, consultation_id: v })}>
                <SelectTrigger><SelectValue placeholder="Link to a consultation" /></SelectTrigger>
                <SelectContent>
                  {consultations.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{formatDate(c.consult_date)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Amount charged</Label><Input type="number" value={f.amount_charged} onChange={(e) => setF({ ...f, amount_charged: e.target.value })} /></div>
              <div><Label>Amount paid</Label><Input type="number" value={f.amount_paid} onChange={(e) => setF({ ...f, amount_paid: e.target.value })} /></div>
            </div>

            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payment</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Payment method</Label>
                  <Select value={f.payment_method} onValueChange={(v) => setF({ ...f, payment_method: v as typeof f.payment_method, payment_bank: v === "bank" ? f.payment_bank : "" })}>
                    <SelectTrigger><SelectValue placeholder="Select method" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="gcash">GCash</SelectItem>
                      <SelectItem value="maya">Maya / PayMaya</SelectItem>
                      <SelectItem value="bank">Bank</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {f.payment_method === "bank" && (
                  <div>
                    <Label>Bank *</Label>
                    <Input value={f.payment_bank} onChange={(e) => setF({ ...f, payment_bank: e.target.value })} placeholder="e.g. BDO" />
                  </div>
                )}
              </div>
              <div>
                <Label>Reference number (optional)</Label>
                <Input value={f.payment_reference} onChange={(e) => setF({ ...f, payment_reference: e.target.value })} placeholder="Receipt / transaction no." />
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Checkbox checked={f.refunded} onCheckedChange={(v) => setF({ ...f, refunded: !!v })} className="h-3.5 w-3.5" />
                This transaction has been refunded
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit}>
              {selectedTreatment?.informed_consent_required ? "Continue to consent" : "Save entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function FavoriteToggle({ patientId, userId }: { patientId: string; userId: string }) {
  const { isFavorite, toggle } = useFavorite(patientId, userId);
  return (
    <Button
      variant="outline"
      size="icon"
      onClick={() => toggle.mutate()}
      disabled={toggle.isPending}
      title={isFavorite ? "Remove from favorites" : "Pin to favorites"}
    >
      <Star className={`h-4 w-4 ${isFavorite ? "fill-current text-amber-500" : "text-muted-foreground"}`} />
    </Button>
  );
}

function initialsOf(p: { first_name: string; last_name: string }) {
  return `${p.first_name?.[0] ?? ""}${p.last_name?.[0] ?? ""}`.toUpperCase() || "?";
}
function Info({ label, v, highlight }: { label: string; v?: string | null; highlight?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-sm font-medium ${highlight && v ? "text-amber-600 dark:text-amber-500" : ""}`}>
        {v || "—"}
      </div>
    </div>
  );
}
function Row({ label, v }: { label: string; v: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="whitespace-pre-wrap">{v}</div>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{text}</div>;
}

function OpenLabButton({ path }: { path: string }) {
  const [loading, setLoading] = useState(false);
  async function open() {
    setLoading(true);
    const { data, error } = await supabase.storage.from("lab-results").createSignedUrl(path, 300);
    setLoading(false);
    if (error || !data) return toast.error("Could not open file");
    logAudit({ action: "download", entity: "lab_result", metadata: { path } });
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }
  return (
    <Button variant="outline" size="sm" onClick={open} disabled={loading}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
      <span className="ml-1">Open</span>
    </Button>
  );
}

function PrintRxButton({ rx, patient, doctorId }: {
  rx: { id: string; issued_at: string; notes: string | null; items?: Array<{ medicine: string; dosage?: string | null; frequency?: string | null; duration?: string | null; instructions?: string | null }> };
  patient: { first_name: string; last_name: string; middle_name?: string | null; date_of_birth?: string | null; sex?: string | null; clinic_id: string; clinic?: unknown };
  doctorId: string;
}) {
  const [busy, setBusy] = useState(false);
  async function print() {
    setBusy(true);
    try {
      const [clinicRes, docRes] = await Promise.all([
        supabase.from("clinics").select("name, address, phone, email, logo_url").eq("id", patient.clinic_id).maybeSingle(),
        supabase.from("profiles").select("full_name, license_no, specialty").eq("id", doctorId).maybeSingle(),
      ]);
      await generatePrescriptionPdf({
        clinic: clinicRes.data ?? {},
        doctor: docRes.data ?? {},
        patient,
        issuedAt: rx.issued_at,
        items: rx.items ?? [],
        notes: rx.notes,
      });
      logAudit({ action: "print", entity: "prescription", entity_id: rx.id, clinic_id: patient.clinic_id });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not generate PDF");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" size="sm" onClick={print} disabled={busy}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
      <span className="ml-1">Print / PDF</span>
    </Button>
  );
}

function NewVitalsDialog({ patientId, userId }: { patientId: string; userId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ bp_systolic: "", bp_diastolic: "", heart_rate: "", temperature_c: "", respiratory_rate: "", spo2: "", weight_kg: "", height_cm: "", blood_sugar: "" });
  const numOrNull = (s: string) => (s === "" ? null : Number(s));
  const m = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("vitals").insert({
        patient_id: patientId,
        recorded_by: userId,
        bp_systolic: numOrNull(f.bp_systolic),
        bp_diastolic: numOrNull(f.bp_diastolic),
        heart_rate: numOrNull(f.heart_rate),
        temperature_c: numOrNull(f.temperature_c),
        respiratory_rate: numOrNull(f.respiratory_rate),
        spo2: numOrNull(f.spo2),
        weight_kg: numOrNull(f.weight_kg),
        height_cm: numOrNull(f.height_cm),
        blood_sugar: numOrNull(f.blood_sugar),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Vitals recorded");
      qc.invalidateQueries({ queryKey: ["vitals", patientId] });
      setOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline"><Activity className="mr-1 h-4 w-4" /> Vitals</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Record vitals</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>BP systolic</Label><Input value={f.bp_systolic} onChange={(e) => setF({ ...f, bp_systolic: e.target.value })} /></div>
          <div><Label>BP diastolic</Label><Input value={f.bp_diastolic} onChange={(e) => setF({ ...f, bp_diastolic: e.target.value })} /></div>
          <div><Label>Heart rate</Label><Input value={f.heart_rate} onChange={(e) => setF({ ...f, heart_rate: e.target.value })} /></div>
          <div><Label>Temp °C</Label><Input value={f.temperature_c} onChange={(e) => setF({ ...f, temperature_c: e.target.value })} /></div>
          <div><Label>Resp rate</Label><Input value={f.respiratory_rate} onChange={(e) => setF({ ...f, respiratory_rate: e.target.value })} /></div>
          <div><Label>SpO₂ %</Label><Input value={f.spo2} onChange={(e) => setF({ ...f, spo2: e.target.value })} /></div>
          <div><Label>Weight kg</Label><Input value={f.weight_kg} onChange={(e) => setF({ ...f, weight_kg: e.target.value })} /></div>
          <div><Label>Height cm</Label><Input value={f.height_cm} onChange={(e) => setF({ ...f, height_cm: e.target.value })} /></div>
          <div><Label>Blood sugar</Label><Input value={f.blood_sugar} onChange={(e) => setF({ ...f, blood_sugar: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending}>
            {m.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewLabDialog({ patientId, clinicId, userId }: { patientId: string; clinicId: string; userId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [f, setF] = useState({ title: "", category: "", result_date: "", notes: "" });

  function pickFile(next: File | null) {
    setFile(next);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(next && next.type.startsWith("image/") ? URL.createObjectURL(next) : null);
  }

  const m = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Pick a file to upload");
      if (!f.title.trim()) throw new Error("Give the result a title");
      const path = `${clinicId}/${patientId}/${Date.now()}-${file.name}`;
      const up = await supabase.storage.from("lab-results").upload(path, file, { upsert: false });
      if (up.error) throw up.error;
      const { data, error } = await supabase.from("lab_results").insert({
        patient_id: patientId,
        clinic_id: clinicId,
        uploaded_by: userId,
        title: f.title,
        category: f.category || null,
        result_date: f.result_date || null,
        notes: f.notes || null,
        file_path: path,
        file_type: file.type,
      }).select("id").single();
      if (error) throw error;
      await logAudit({ action: "upload", entity: "lab_result", entity_id: data?.id, clinic_id: clinicId, metadata: { title: f.title } });
    },
    onSuccess: () => {
      toast.success("Lab result uploaded");
      qc.invalidateQueries({ queryKey: ["labs", patientId] });
      setOpen(false);
      pickFile(null);
      setF({ title: "", category: "", result_date: "", notes: "" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not upload"),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline"><FlaskConical className="mr-1 h-4 w-4" /> Upload lab</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Upload lab result</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Title *</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. CBC, Chest X-ray" /></div>
          <div>
            <Label>Category</Label>
            <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}>
              <SelectTrigger><SelectValue placeholder="Pick category" /></SelectTrigger>
              <SelectContent>
                {["Hematology","Chemistry","Urinalysis","Radiology","Pathology","Microbiology","Cardiology","Other"].map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div><Label>Result date</Label><Input type="date" value={f.result_date} onChange={(e) => setF({ ...f, result_date: e.target.value })} /></div>
          <div><Label>Notes</Label><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          <div>
            <Label>File (PDF or image)</Label>
            <label
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f0 = e.dataTransfer.files?.[0]; if (f0) pickFile(f0); }}
              className={`mt-1 flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed p-4 text-center transition ${dragOver ? "border-primary bg-accent" : "border-border"}`}
            >
              {previewUrl ? (
                <img src={previewUrl} alt="preview" className="max-h-40 rounded object-contain" />
              ) : file ? (
                <div className="flex items-center gap-2 text-sm"><FileText className="h-4 w-4" /> {file.name}</div>
              ) : (
                <div className="flex flex-col items-center gap-1 text-sm text-muted-foreground">
                  <UploadCloud className="h-6 w-6" />
                  <span>Drag & drop or click to choose</span>
                  <span className="text-xs">PDF, JPG, PNG</span>
                </div>
              )}
              <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
            </label>
            {file && <button type="button" className="mt-1 text-xs text-muted-foreground hover:underline" onClick={() => pickFile(null)}>Remove file</button>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending}>
            {m.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            <Plus className="mr-1 h-4 w-4" /> Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  
}
