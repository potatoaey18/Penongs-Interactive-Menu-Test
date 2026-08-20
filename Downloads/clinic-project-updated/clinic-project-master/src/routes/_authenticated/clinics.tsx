import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { activateClinicSession } from "@/server/clinic-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Building2, Loader2, Mail, Phone, Plus, Camera, Copy, ArrowRightLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/clinics")({
  head: () => ({
    meta: [
      { title: "Clinics — MedFolio" },
      { name: "description", content: "Manage the clinics you belong to." },
    ],
  }),
  component: Clinics,
});

type ClinicRef = { id: string; name: string; code: string; address?: string; phone?: string; email?: string; logo_url?: string | null };

function Clinics() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data: memberships = [] } = useQuery({
    queryKey: ["my-clinics"],
    queryFn: async () => {
      const { data } = await supabase
        .from("clinic_members")
        .select("role, clinic:clinics(id, name, code, address, phone, email, logo_url)")
        .eq("user_id", user.id)
        .eq("active", true);
      return data ?? [];
    },
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", address: "", phone: "", email: "" });
  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Clinic name is required");
      const { code, ...rest } = form;
      const { data: clinic, error } = await supabase
        .from("clinics")
        .insert({ ...rest, code: code.trim() || undefined, owner_id: user.id })
        .select("id")
        .single();
      if (error) throw error;
      // Jump straight into the clinic you just created rather than leaving
      // the session unscoped.
      await activateClinicSession({ data: { clinicId: clinic.id } });
      await supabase.auth.refreshSession();
    },
    onSuccess: () => {
      toast.success("Clinic created");
      qc.invalidateQueries({ queryKey: ["my-clinics"] });
      setOpen(false);
      setForm({ name: "", code: "", address: "", phone: "", email: "" });
      navigate({ to: "/dashboard" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not create clinic"),
  });

  const activate = useMutation({
    mutationFn: async (clinicId: string) => {
      await activateClinicSession({ data: { clinicId } });
      await supabase.auth.refreshSession();
    },
    onSuccess: () => {
      toast.success("Clinic activated");
      navigate({ to: "/dashboard" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not switch clinics"),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clinics</h1>
          <p className="text-sm text-muted-foreground">Every clinic you belong to. Owners can invite doctors, nurses and receptionists.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-1 h-4 w-4" /> New clinic</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New clinic</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div>
                <Label>Clinic ID (login code)</Label>
                <Input
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="Leave blank to auto-generate"
                />
                <p className="mt-1 text-xs text-muted-foreground">Employees will type this at login, alongside their email and password.</p>
              </div>
              <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label>Address</Label><Textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button onClick={() => create.mutate()} disabled={create.isPending}>
                {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create clinic
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {memberships.length === 0 && (
          <Card className="col-span-full border-dashed">
            <CardContent className="p-10 text-center text-sm text-muted-foreground">
              You don't belong to any clinics yet. Create one to get started.
            </CardContent>
          </Card>
        )}
        {memberships.map((m) => {
          const c = m.clinic as ClinicRef | null;
          if (!c) return null;
          return (
            <Card key={c.id}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div className="flex items-center gap-3">
                  <ClinicLogo clinic={c} canEdit={m.role === "owner"} />
                  <div>
                    <CardTitle className="text-base">{c.name}</CardTitle>
                    <div className="text-xs text-muted-foreground">{c.address || "No address"}</div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(c.code);
                        toast.success("Clinic ID copied");
                      }}
                      className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Clinic ID: <span className="font-mono">{c.code}</span> <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <Badge variant="secondary" className="capitalize">{m.role}</Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <div className="space-y-1.5">
                  {c.phone && <div className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {c.phone}</div>}
                  {c.email && <div className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" /> {c.email}</div>}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => activate.mutate(c.id)}
                  disabled={activate.isPending}
                >
                  {activate.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" />}
                  Work in this clinic
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function ClinicLogo({ clinic, canEdit }: { clinic: ClinicRef; canEdit: boolean }) {
  const qc = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handlePick(file: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const path = `${clinic.id}/logo.${ext}`;
      const up = await supabase.storage.from("clinic-logos").upload(path, file, { upsert: true });
      if (up.error) throw up.error;
      const { data: pub } = supabase.storage.from("clinic-logos").getPublicUrl(path);
      const url = `${pub.publicUrl}?t=${Date.now()}`;
      const { error } = await supabase.from("clinics").update({ logo_url: url }).eq("id", clinic.id);
      if (error) throw error;
      toast.success("Logo updated");
      qc.invalidateQueries({ queryKey: ["my-clinics"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload logo");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="relative">
      <div className="grid h-9 w-9 place-items-center overflow-hidden rounded-md bg-accent text-accent-foreground">
        {clinic.logo_url ? (
          <img src={clinic.logo_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <Building2 className="h-4 w-4" />
        )}
      </div>
      {canEdit && (
        <>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={uploading}
            className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
            title="Change logo"
          >
            {uploading ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Camera className="h-2.5 w-2.5" />}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => handlePick(e.target.files?.[0] ?? null)}
          />
        </>
      )}
    </div>
  );
}
