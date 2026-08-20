import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2, HeartPulse, AlertTriangle } from "lucide-react";
import { useConfirm } from "@/components/confirm-dialog";
import {
  HEALTH_HISTORY_LEFT,
  HEALTH_HISTORY_RIGHT,
  HIGH_SIGNAL_CODES,
  type HealthHistoryAnswer,
  type HealthHistoryAnswers,
} from "@/lib/health-history";

type HealthHistoryRow = {
  answers: HealthHistoryAnswers;
  others_text: string | null;
  medications_taken: string | null;
  last_physical_exam: string | null;
  last_dental_treatment: string | null;
  last_full_mouth_xray: string | null;
};

const emptyExtras = { others_text: "", medications_taken: "", last_physical_exam: "", last_dental_treatment: "", last_full_mouth_xray: "" };

export function HealthHistoryTab({ patientId, clinicId, userId }: { patientId: string; clinicId: string; userId: string }) {
  const qc = useQueryClient();
  const confirm = useConfirm();

  const { data, isLoading } = useQuery({
    queryKey: ["health-history", patientId],
    queryFn: async () => {
      const { data } = await supabase.from("patient_health_history").select("*").eq("patient_id", patientId).maybeSingle();
      return data as HealthHistoryRow | null;
    },
  });

  const [answers, setAnswers] = useState<HealthHistoryAnswers>({});
  const [extras, setExtras] = useState(emptyExtras);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (data && !loaded) {
      setAnswers(data.answers ?? {});
      setExtras({
        others_text: data.others_text ?? "",
        medications_taken: data.medications_taken ?? "",
        last_physical_exam: data.last_physical_exam ?? "",
        last_dental_treatment: data.last_dental_treatment ?? "",
        last_full_mouth_xray: data.last_full_mouth_xray ?? "",
      });
      setLoaded(true);
    } else if (!data && !isLoading) {
      setLoaded(true);
    }
  }, [data, isLoading, loaded]);

  function setAnswer(code: string, value: HealthHistoryAnswer) {
    setAnswers((a) => ({ ...a, [code]: a[code] === value ? null : value }));
  }

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("patient_health_history").upsert(
        { patient_id: patientId, clinic_id: clinicId, answers, ...extras, updated_by: userId },
        { onConflict: "patient_id" },
      );
      if (error) throw error;
      await import("@/lib/audit").then(({ logAudit }) => logAudit({ action: "update", entity: "patient", entity_id: patientId, clinic_id: clinicId, metadata: { section: "health_history" } }));
    },
    onSuccess: () => {
      toast.success("Health history saved");
      qc.invalidateQueries({ queryKey: ["health-history", patientId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save health history"),
  });

  async function handleSave() {
    const ok = await confirm({
      title: "Save health history?",
      description: "This updates the patient's saved health history record.",
      confirmLabel: "Save",
    });
    if (ok) save.mutate();
  }

  const flagged = Object.entries(answers)
    .filter(([code, v]) => v === "yes" && HIGH_SIGNAL_CODES.has(code))
    .map(([code]) => [...HEALTH_HISTORY_LEFT, ...HEALTH_HISTORY_RIGHT].find((q) => q.code === code)?.label)
    .filter(Boolean);

  if (isLoading || !loaded) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="space-y-4">
      {flagged.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-medium">Flagged for clinical attention</div>
            <div className="text-xs">{flagged.join(" · ")}</div>
          </div>
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <HeartPulse className="h-4 w-4 text-primary" /> Health history
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Mark "Y" for Yes, "N" for No if the patient has/had any of the following.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid gap-x-8 gap-y-1 md:grid-cols-2">
            <div className="space-y-1">
              {HEALTH_HISTORY_LEFT.map((q) => (
                <YesNoRow key={q.code} label={q.label} value={answers[q.code] ?? null} onChange={(v) => setAnswer(q.code, v)} />
              ))}
            </div>
            <div className="space-y-1">
              {HEALTH_HISTORY_RIGHT.map((q) => (
                <YesNoRow key={q.code} label={q.label} value={answers[q.code] ?? null} onChange={(v) => setAnswer(q.code, v)} />
              ))}
            </div>
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <Label>Others</Label>
            <Textarea rows={2} value={extras.others_text} onChange={(e) => setExtras({ ...extras, others_text: e.target.value })} placeholder="Any other condition not listed above" />
          </div>

          <div className="mt-4 grid gap-4 border-t border-border pt-4 md:grid-cols-2">
            <div>
              <Label>Medications taken</Label>
              <Input value={extras.medications_taken} onChange={(e) => setExtras({ ...extras, medications_taken: e.target.value })} />
            </div>
            <div>
              <Label>Last physical exam</Label>
              <Input value={extras.last_physical_exam} onChange={(e) => setExtras({ ...extras, last_physical_exam: e.target.value })} />
            </div>
            <div>
              <Label>Last dental treatment</Label>
              <Input value={extras.last_dental_treatment} onChange={(e) => setExtras({ ...extras, last_dental_treatment: e.target.value })} />
            </div>
            <div>
              <Label>Last full mouth x-ray</Label>
              <Input value={extras.last_full_mouth_xray} onChange={(e) => setExtras({ ...extras, last_full_mouth_xray: e.target.value })} />
            </div>
          </div>

          <div className="mt-4 flex justify-end border-t border-border pt-4">
            <Button onClick={handleSave} disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save health history
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function YesNoRow({ label, value, onChange }: { label: string; value: HealthHistoryAnswer; onChange: (v: "yes" | "no") => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md px-1.5 py-1 text-sm hover:bg-accent/50">
      <span className="text-foreground">{label}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange("yes")}
          className={`grid h-6 w-6 place-items-center rounded border text-[11px] font-semibold transition ${
            value === "yes" ? "border-emerald-600 bg-emerald-600 text-white" : "border-border text-muted-foreground hover:bg-accent"
          }`}
          aria-pressed={value === "yes"}
          aria-label={`${label}: Yes`}
        >
          Y
        </button>
        <button
          type="button"
          onClick={() => onChange("no")}
          className={`grid h-6 w-6 place-items-center rounded border text-[11px] font-semibold transition ${
            value === "no" ? "border-rose-600 bg-rose-600 text-white" : "border-border text-muted-foreground hover:bg-accent"
          }`}
          aria-pressed={value === "no"}
          aria-label={`${label}: No`}
        >
          N
        </button>
      </div>
    </div>
  );
}
