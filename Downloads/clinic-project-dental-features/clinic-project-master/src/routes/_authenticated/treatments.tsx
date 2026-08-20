import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Plus, ShieldCheck, Stethoscope } from "lucide-react";

export const Route = createFileRoute("/_authenticated/treatments")({
  head: () => ({
    meta: [
      { title: "Treatments — MedFolio" },
      { name: "description", content: "Manage your clinic's treatment catalog and informed consent requirements." },
    ],
  }),
  component: TreatmentsPage,
});

type Treatment = { id: string; name: string; category: string | null; default_price: number | null; informed_consent_required: boolean; active: boolean };

function TreatmentsPage() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();

  const { data: clinics = [] } = useQuery({
    queryKey: ["my-clinics"],
    queryFn: async () => {
      const { data } = await supabase.from("clinic_members").select("clinic:clinics(id, name)").eq("user_id", user.id).eq("active", true);
      return (data ?? []).map((r) => r.clinic as { id: string; name: string } | null).filter((c): c is { id: string; name: string } => !!c);
    },
  });
  const [clinicId, setClinicId] = useState<string>("");
  const activeClinicId = clinicId || clinics[0]?.id || "";

  const { data: treatments = [], isLoading } = useQuery({
    queryKey: ["treatments", activeClinicId],
    queryFn: async () => {
      const { data } = await supabase.from("treatments").select("*").eq("clinic_id", activeClinicId).order("name");
      return (data ?? []) as Treatment[];
    },
    enabled: !!activeClinicId,
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", category: "", default_price: "", informed_consent_required: false });
  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Treatment name is required");
      const { error } = await supabase.from("treatments").insert({
        clinic_id: activeClinicId,
        name: form.name.trim(),
        category: form.category.trim() || null,
        default_price: form.default_price ? Number(form.default_price) : null,
        informed_consent_required: form.informed_consent_required,
        created_by: user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Treatment added");
      qc.invalidateQueries({ queryKey: ["treatments", activeClinicId] });
      setOpen(false);
      setForm({ name: "", category: "", default_price: "", informed_consent_required: false });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add treatment"),
  });

  const toggleConsent = useMutation({
    mutationFn: async (t: Treatment) => {
      const { error } = await supabase.from("treatments").update({ informed_consent_required: !t.informed_consent_required }).eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["treatments", activeClinicId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update"),
  });

  const toggleActive = useMutation({
    mutationFn: async (t: Treatment) => {
      const { error } = await supabase.from("treatments").update({ active: !t.active }).eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["treatments", activeClinicId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update"),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Stethoscope className="h-6 w-6 text-primary" /> Treatments
          </h1>
          <p className="text-sm text-muted-foreground">
            Your clinic's procedure catalog. Mark a treatment "Informed Consent Required" to have the system collect signed consent before it proceeds.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button disabled={!activeClinicId}><Plus className="mr-1 h-4 w-4" /> New treatment</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New treatment</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Root canal therapy" /></div>
              <div><Label>Category</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Endodontics" /></div>
              <div><Label>Default price (₱)</Label><Input type="number" value={form.default_price} onChange={(e) => setForm({ ...form, default_price: e.target.value })} /></div>
              <label className="flex items-start gap-2.5 rounded-md border border-border p-2.5">
                <Checkbox
                  checked={form.informed_consent_required}
                  onCheckedChange={(v) => setForm({ ...form, informed_consent_required: !!v })}
                  className="mt-0.5"
                />
                <div>
                  <div className="text-sm font-medium">Informed Consent Required</div>
                  <div className="text-xs text-muted-foreground">
                    When enabled, staff will be redirected to the Informed Consent Form before this treatment can be logged.
                  </div>
                </div>
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button onClick={() => create.mutate()} disabled={create.isPending}>
                {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Add treatment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">Loading…</div>
      ) : treatments.length === 0 ? (
        <Card className="border-dashed"><CardContent className="p-10 text-center text-sm text-muted-foreground">No treatments yet. Add your first one above.</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {treatments.map((t) => (
            <Card key={t.id} className={!t.active ? "opacity-60" : ""}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    {t.name}
                    {t.informed_consent_required && (
                      <Badge variant="secondary" className="gap-1"><ShieldCheck className="h-3 w-3" /> Consent required</Badge>
                    )}
                    {!t.active && <Badge variant="outline">Inactive</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {t.category || "Uncategorized"}{t.default_price != null && ` · ₱${t.default_price.toLocaleString()}`}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Checkbox checked={t.informed_consent_required} onCheckedChange={() => toggleConsent.mutate(t)} />
                    Consent required
                  </label>
                  <Button variant="ghost" size="sm" onClick={() => toggleActive.mutate(t)}>
                    {t.active ? "Deactivate" : "Reactivate"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
