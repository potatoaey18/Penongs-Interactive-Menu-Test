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
import { Loader2, Plus, ShieldCheck, Stethoscope, Pencil } from "lucide-react";
import { useConfirm } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated/treatments")({
  head: () => ({
    meta: [
      { title: "Treatments — MedFolio" },
      { name: "description", content: "Manage your active clinic's treatment catalog and informed consent requirements." },
    ],
  }),
  component: TreatmentsPage,
});

type Treatment = { id: string; name: string; category: string | null; default_price: number | null; informed_consent_required: boolean; active: boolean };
const emptyForm = { name: "", category: "", default_price: "", informed_consent_required: false };

function TreatmentsPage() {
  const { user, activeClinicId } = Route.useRouteContext();
  const qc = useQueryClient();
  const confirm = useConfirm();

  const { data: treatments = [], isLoading } = useQuery({
    queryKey: ["treatments", activeClinicId],
    queryFn: async () => {
      const { data } = await supabase.from("treatments").select("*").eq("clinic_id", activeClinicId!).order("name");
      return (data ?? []) as Treatment[];
    },
    enabled: Boolean(activeClinicId),
  });

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(t: Treatment) {
    setEditingId(t.id);
    setForm({
      name: t.name,
      category: t.category ?? "",
      default_price: t.default_price != null ? String(t.default_price) : "",
      informed_consent_required: t.informed_consent_required,
    });
    setOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Treatment name is required");
      const payload = {
        name: form.name.trim(),
        category: form.category.trim() || null,
        default_price: form.default_price ? Number(form.default_price) : null,
        informed_consent_required: form.informed_consent_required,
      };
      if (editingId) {
        // Update in place — never inserts a second row for the same treatment.
        const { error } = await supabase.from("treatments").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("treatments").insert({ ...payload, clinic_id: activeClinicId, created_by: user.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Treatment updated" : "Treatment added");
      qc.invalidateQueries({ queryKey: ["treatments", activeClinicId] });
      setOpen(false);
      setEditingId(null);
      setForm(emptyForm);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save treatment"),
  });

  async function handleSave() {
    setOpen(false);
    const ok = await confirm({
      title: editingId ? "Save changes to this treatment?" : "Add this treatment?",
      description: editingId
        ? "This updates the treatment catalog entry. Existing treatment records that reference it keep their own logged details."
        : undefined,
      confirmLabel: editingId ? "Save changes" : "Add treatment",
    });
    if (ok) save.mutate();
    else setOpen(true);
  }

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

  async function handleToggleActive(t: Treatment) {
    if (t.active) {
      const ok = await confirm({
        title: "Deactivate this treatment?",
        description: `"${t.name}" will no longer be selectable for new treatment records. Existing records referencing it are unaffected.`,
      });
      if (!ok) return;
    }
    toggleActive.mutate(t);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Stethoscope className="h-6 w-6 text-primary" /> Treatments
          </h1>
          <p className="text-sm text-muted-foreground">
            Your active clinic's procedure catalog. Mark a treatment "Informed Consent Required" to have the system collect signed consent before it proceeds.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button disabled={!activeClinicId} onClick={openCreate}><Plus className="mr-1 h-4 w-4" /> New treatment</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{editingId ? "Edit treatment" : "New treatment"}</DialogTitle></DialogHeader>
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
              <Button onClick={handleSave} disabled={save.isPending}>
                {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {editingId ? "Save changes" : "Add treatment"}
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
                  <Button variant="ghost" size="sm" onClick={() => openEdit(t)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleToggleActive(t)}>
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
