import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Building2, Loader2, Plus, ShieldAlert, UserPlus, Copy } from "lucide-react";

// Everything on this page relies on the "clinics: super admin manage" and
// "cm: super admin manage" RLS policies (see
// supabase/migrations/20260817090000_multi_clinic_auth.sql) which give a
// super_admin full read/write on the clinics and clinic_members tables
// regardless of their own clinic membership or active clinic. Nothing here
// touches clinical data (patients, consultations, etc.) — those stay scoped
// to whichever clinic is active for the admin's own session, same as anyone
// else.
export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin console — MedFolio" },
      { name: "description", content: "Manage clinics and employee assignments." },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    const { user } = context as { user: { id: string }; activeClinicId: string | null };
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "super_admin")
      .maybeSingle();
    if (!data) throw redirect({ to: "/dashboard" });
  },
  component: AdminConsole,
});

type ClinicRow = { id: string; name: string; code: string; owner_id: string; deleted_at: string | null };
type MemberRow = { id: string; user_id: string; role: string; active: boolean; profile: { full_name: string | null; email: string | null } | null };

function AdminConsole() {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data: clinics = [], isLoading } = useQuery({
    queryKey: ["admin-clinics"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clinics")
        .select("id, name, code, owner_id, deleted_at")
        .order("name");
      if (error) throw error;
      return (data ?? []) as ClinicRow[];
    },
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", ownerEmail: "" });
  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Clinic name is required");
      if (!form.ownerEmail.trim()) throw new Error("Owner email is required");

      const { data: ownerProfile, error: profileErr } = await supabase
        .from("profiles")
        .select("id, email")
        .ilike("email", form.ownerEmail.trim())
        .maybeSingle();
      if (profileErr || !ownerProfile) {
        throw new Error("No existing MedFolio account found with that email. They need to sign up first.");
      }

      const { error: clinicErr } = await supabase
        .from("clinics")
        .insert({
          name: form.name.trim(),
          code: form.code.trim() || undefined,
          owner_id: ownerProfile.id,
        });
      if (clinicErr) throw clinicErr;

      // NOTE: the `clinics_add_owner_member` DB trigger already inserts
      // (clinic.id, ownerProfile.id, 'owner') into clinic_members the
      // instant the clinics row above is created — that's what was
      // silently breaking clinic creation here before: this used to issue
      // a second plain INSERT of the exact same row, which fails against
      // clinic_members' UNIQUE (clinic_id, user_id) constraint. No second
      // insert needed; the trigger already did it.
    },
    onSuccess: () => {
      toast.success("Clinic created");
      qc.invalidateQueries({ queryKey: ["admin-clinics"] });
      setOpen(false);
      setForm({ name: "", code: "", ownerEmail: "" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not create clinic"),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldAlert className="h-6 w-6 text-primary" /> Admin console
          </h1>
          <p className="text-sm text-muted-foreground">Create clinics and assign employees across the whole system.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-1 h-4 w-4" /> New clinic</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New clinic</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Clinic name *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label>Clinic ID (login code)</Label>
                <Input
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="Leave blank to auto-generate"
                />
              </div>
              <div>
                <Label>Owner email *</Label>
                <Input
                  type="email"
                  value={form.ownerEmail}
                  onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                  placeholder="Must already have a MedFolio account"
                />
              </div>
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

      {isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">Loading clinics…</div>
      ) : clinics.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">No clinics yet.</CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {clinics.map((c) => (
            <ClinicPanel
              key={c.id}
              clinic={c}
              expanded={expanded === c.id}
              onToggle={() => setExpanded((v) => (v === c.id ? null : c.id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ClinicPanel({ clinic, expanded, onToggle }: { clinic: ClinicRow; expanded: boolean; onToggle: () => void }) {
  const qc = useQueryClient();

  const { data: members = [] } = useQuery({
    queryKey: ["admin-clinic-members", clinic.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clinic_members")
        .select("id, user_id, role, active, profile:profiles(full_name, email)")
        .eq("clinic_id", clinic.id)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as unknown as MemberRow[];
    },
    enabled: expanded,
  });

  const [assign, setAssign] = useState({ email: "", role: "doctor" });
  const assignEmployee = useMutation({
    mutationFn: async () => {
      if (!assign.email.trim()) throw new Error("Email is required");
      const { data: person, error: profileErr } = await supabase
        .from("profiles")
        .select("id")
        .ilike("email", assign.email.trim())
        .maybeSingle();
      if (profileErr || !person) {
        throw new Error("No existing MedFolio account found with that email. They need to sign up first.");
      }
      const { error } = await supabase
        .from("clinic_members")
        .upsert(
          { clinic_id: clinic.id, user_id: person.id, role: assign.role as "doctor" | "nurse" | "receptionist" | "owner", active: true },
          { onConflict: "clinic_id,user_id" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Employee assigned");
      qc.invalidateQueries({ queryKey: ["admin-clinic-members", clinic.id] });
      setAssign({ email: "", role: "doctor" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not assign employee"),
  });

  const toggleActive = useMutation({
    mutationFn: async (member: MemberRow) => {
      const { error } = await supabase.from("clinic_members").update({ active: !member.active }).eq("id", member.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-clinic-members", clinic.id] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update access"),
  });

  function copyCode() {
    navigator.clipboard.writeText(clinic.code);
    toast.success("Clinic ID copied");
  }

  return (
    <Card>
      <CardHeader className="cursor-pointer flex-row items-center justify-between space-y-0" onClick={onToggle}>
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-md bg-accent text-accent-foreground">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-base">{clinic.name}</CardTitle>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); copyCode(); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              Clinic ID: <span className="font-mono">{clinic.code}</span> <Copy className="h-3 w-3" />
            </button>
          </div>
        </div>
        {clinic.deleted_at && <Badge variant="destructive">Deleted</Badge>}
      </CardHeader>
      {expanded && (
        <CardContent className="space-y-4 border-t border-border pt-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[200px]">
              <Label className="text-xs">Assign employee by email</Label>
              <Input
                type="email"
                value={assign.email}
                onChange={(e) => setAssign({ ...assign, email: e.target.value })}
                placeholder="employee@example.com"
              />
            </div>
            <div className="w-40">
              <Label className="text-xs">Role</Label>
              <Select value={assign.role} onValueChange={(v) => setAssign({ ...assign, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner">Owner</SelectItem>
                  <SelectItem value="doctor">Doctor</SelectItem>
                  <SelectItem value="nurse">Nurse</SelectItem>
                  <SelectItem value="receptionist">Receptionist</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={() => assignEmployee.mutate()} disabled={assignEmployee.isPending}>
              {assignEmployee.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UserPlus className="mr-1.5 h-4 w-4" />}
              Assign
            </Button>
          </div>

          <div className="space-y-1.5">
            {members.length === 0 && <div className="text-sm text-muted-foreground">No employees yet.</div>}
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{m.profile?.full_name || m.profile?.email || m.user_id}</div>
                  <div className="text-xs text-muted-foreground">{m.profile?.email}</div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant="secondary" className="capitalize">{m.role}</Badge>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">{m.active ? "Active" : "Suspended"}</span>
                    <Switch checked={m.active} onCheckedChange={() => toggleActive.mutate(m)} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
