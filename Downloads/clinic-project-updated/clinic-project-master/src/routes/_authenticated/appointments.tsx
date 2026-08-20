import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { CalendarClock, Loader2, Plus, ChevronLeft, ChevronRight, Stethoscope, Search, Pencil } from "lucide-react";
import { formatDate, fullName } from "@/lib/format";
import { logAudit } from "@/lib/audit";
import { useConfirm } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated/appointments")({
  head: () => ({
    meta: [
      { title: "Appointments — MedFolio" },
      { name: "description", content: "Book and manage appointments for your active clinic." },
    ],
  }),
  component: AppointmentsPage,
});

type ApptStatus = "scheduled" | "confirmed" | "checked_in" | "completed" | "cancelled" | "no_show";
type ApptRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: ApptStatus;
  reason: string | null;
  notes?: string | null;
  patient: { id: string; first_name: string; last_name: string } | null;
  clinic: unknown;
  doctor_id: string | null;
};

const STATUS_STYLES: Record<ApptStatus, string> = {
  scheduled: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  confirmed: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  checked_in: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  completed: "bg-muted text-muted-foreground",
  cancelled: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  no_show: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
};

function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - x.getDay());
  return x;
}

/**
 * Groups a day's appointments into overlap clusters via a start-time sweep:
 * an appointment joins the current cluster if it starts before the latest
 * end time seen so far in that cluster, otherwise it starts a new cluster.
 * Each cluster renders as a horizontal row so appointments sharing a time
 * slot (e.g. two 9:00 AM bookings) sit side by side instead of stacking.
 */
function clusterOverlapping(items: ApptRow[]): ApptRow[][] {
  const sorted = [...items].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const clusters: ApptRow[][] = [];
  let currentCluster: ApptRow[] = [];
  let clusterMaxEnd = -Infinity;
  for (const item of sorted) {
    const start = new Date(item.starts_at).getTime();
    const end = new Date(item.ends_at || item.starts_at).getTime();
    if (currentCluster.length > 0 && start < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, end);
    } else {
      if (currentCluster.length > 0) clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = end;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);
  return clusters;
}

function AppointmentsPage() {
  const { user, activeClinicId } = Route.useRouteContext();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [q, setQ] = useState("");
  const weekEnd = useMemo(() => {
    const e = new Date(weekStart);
    e.setDate(e.getDate() + 7);
    return e;
  }, [weekStart]);

  const { data: appts = [], isLoading } = useQuery({
    queryKey: ["appointments", weekStart.toISOString(), user.id, activeClinicId],
    queryFn: async () => {
      const { data } = await supabase
        .from("appointments")
        .select("id, starts_at, ends_at, status, reason, notes, patient:patients(id, first_name, last_name), clinic:clinics(id, name), doctor_id")
        .eq("clinic_id", activeClinicId!)
        .gte("starts_at", weekStart.toISOString())
        .lt("starts_at", weekEnd.toISOString())
        .order("starts_at", { ascending: true });
      return (data ?? []) as unknown as ApptRow[];
    },
    enabled: Boolean(activeClinicId),
  });

  const needle = q.trim().toLowerCase();
  const filteredAppts = needle
    ? appts.filter((a) => {
        const haystack = [a.patient ? fullName(a.patient) : "", a.reason].filter(Boolean).join(" ").toLowerCase();
        return haystack.includes(needle);
      })
    : appts;

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });

  const byDay = days.map((d) => ({
    date: d,
    clusters: clusterOverlapping(
      filteredAppts.filter((a) => new Date(a.starts_at).toDateString() === d.toDateString()),
    ),
  }));

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Appointments</h1>
          <p className="text-sm text-muted-foreground">Weekly view for your active clinic.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => { const d = new Date(weekStart); d.setDate(d.getDate() - 7); setWeekStart(d); }}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setWeekStart(startOfWeek(new Date()))}>Today</Button>
          <Button variant="outline" size="icon" onClick={() => { const d = new Date(weekStart); d.setDate(d.getDate() + 7); setWeekStart(d); }}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <NewAppointmentDialog userId={user.id} clinicId={activeClinicId} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          {formatDate(days[0].toISOString())} — {formatDate(days[6].toISOString())}
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter this week by patient or reason…"
            className="h-8 pl-8 text-sm"
          />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {byDay.map(({ date, clusters }) => (
          <Card key={date.toDateString()} className="min-h-[180px]">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                {date.toLocaleDateString(undefined, { weekday: "short" })}
                <span className="ml-1 text-muted-foreground">{date.getDate()}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {isLoading ? (
                <div className="text-xs text-muted-foreground">Loading…</div>
              ) : clusters.length === 0 ? (
                <div className="text-xs text-muted-foreground">No appointments.</div>
              ) : (
                clusters.map((cluster, i) => (
                  // Appointments that share or overlap a time slot render in
                  // a horizontal row so all of them stay visible side by
                  // side, instead of an arbitrarily tall vertical stack.
                  <div
                    key={i}
                    className="grid gap-1.5"
                    style={{ gridTemplateColumns: `repeat(${cluster.length}, minmax(0, 1fr))` }}
                  >
                    {cluster.map((a) => {
                      const time = new Date(a.starts_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                      return <ApptItem key={a.id} appt={a} time={time} patient={a.patient} clinicId={activeClinicId} />;
                    })}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function ApptItem({ appt, time, patient, clinicId }: { appt: ApptRow; time: string; patient: { id: string; first_name: string; last_name: string } | null; clinicId: string | null }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editOpen, setEditOpen] = useState(false);

  const set = useMutation({
    mutationFn: async (status: ApptStatus) => {
      const { error } = await supabase.from("appointments").update({ status }).eq("id", appt.id);
      if (error) throw error;
      await logAudit({ action: "update", entity: "appointment", entity_id: appt.id, clinic_id: clinicId ?? undefined, metadata: { status } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["appointments"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  async function handleStatusChange(status: ApptStatus) {
    if (status === "cancelled") {
      const ok = await confirm({
        title: "Cancel this appointment?",
        description: `This marks ${patient ? fullName(patient) : "the patient"}'s appointment at ${time} as cancelled. The patient will need to be rebooked separately.`,
        confirmLabel: "Cancel appointment",
        cancelLabel: "Keep appointment",
        destructive: true,
      });
      if (!ok) return;
    }
    set.mutate(status);
  }

  const clinicName = (appt.clinic as { name?: string } | null)?.name;
  const canStart = patient && appt.status !== "completed" && appt.status !== "cancelled" && appt.status !== "no_show";
  return (
    <div className="min-w-0 rounded-md border border-border p-2">
      <div className="flex items-center justify-between gap-1">
        <div className="text-xs font-medium text-muted-foreground">{time}</div>
        <div className="flex items-center gap-1">
          <Badge className={STATUS_STYLES[appt.status]} variant="outline">{appt.status.replace("_", " ")}</Badge>
          <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => setEditOpen(true)} title="Edit appointment">
            <Pencil className="h-3 w-3" />
          </Button>
        </div>
      </div>
      {patient ? (
        <Link to="/patients/$patientId" params={{ patientId: patient.id }} className="mt-1 block truncate text-sm font-medium hover:underline">
          {fullName(patient)}
        </Link>
      ) : <div className="text-sm">—</div>}
      {appt.reason && <div className="truncate text-xs text-muted-foreground">{appt.reason}</div>}
      {clinicName && <div className="text-[10px] uppercase tracking-wide text-muted-foreground/70">{clinicName}</div>}
      <div className="mt-2 space-y-1.5">
        <Select value={appt.status} onValueChange={(v) => handleStatusChange(v as ApptStatus)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(["scheduled","confirmed","checked_in","completed","cancelled","no_show"] as ApptStatus[]).map((s) => (
              <SelectItem key={s} value={s} className="capitalize">{s.replace("_"," ")}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canStart && (
          <Button asChild size="sm" variant="outline" className="h-7 w-full text-xs">
            <Link to="/consultations/new" search={{ patientId: patient!.id, appointmentId: appt.id }}>
              <Stethoscope className="mr-1 h-3.5 w-3.5" /> Start consultation
            </Link>
          </Button>
        )}
      </div>
      <EditAppointmentDialog open={editOpen} onOpenChange={setEditOpen} appt={appt} clinicId={clinicId} />
    </div>
  );
}

function EditAppointmentDialog({ open, onOpenChange, appt, clinicId }: { open: boolean; onOpenChange: (v: boolean) => void; appt: ApptRow; clinicId: string | null }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const start = new Date(appt.starts_at);
  const durationMin = Math.round((new Date(appt.ends_at).getTime() - start.getTime()) / 60000) || 30;
  const [f, setF] = useState({
    date: start.toISOString().slice(0, 10),
    time: start.toTimeString().slice(0, 5),
    duration: String(durationMin),
    reason: appt.reason ?? "",
    notes: appt.notes ?? "",
  });

  const save = useMutation({
    mutationFn: async () => {
      const starts = new Date(`${f.date}T${f.time}:00`);
      const ends = new Date(starts.getTime() + Number(f.duration) * 60_000);
      // Update in place — this edits the existing appointment row rather
      // than creating a new one, so history and any linked consultation
      // stay attached to the same record.
      const { error } = await supabase
        .from("appointments")
        .update({ starts_at: starts.toISOString(), ends_at: ends.toISOString(), reason: f.reason || null, notes: f.notes || null })
        .eq("id", appt.id);
      if (error) throw error;
      await logAudit({ action: "update", entity: "appointment", entity_id: appt.id, clinic_id: clinicId ?? undefined, metadata: { rescheduled: true } });
    },
    onSuccess: () => {
      toast.success("Appointment updated");
      qc.invalidateQueries({ queryKey: ["appointments"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save changes"),
  });

  async function handleSave() {
    // See handleSubmit in patients.$patientId.tsx for why the dialog closes
    // before the confirm popup: an AlertDialog opened while this Dialog is
    // still open can render stuck behind its overlay — visible in the DOM
    // but not on screen or clickable, with no console error.
    onOpenChange(false);
    const ok = await confirm({ title: "Save changes to this appointment?", confirmLabel: "Save changes" });
    if (ok) save.mutate();
    else onOpenChange(true);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Edit appointment</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Date</Label><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            <div><Label>Time</Label><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
            <div><Label>Duration (min)</Label><Input type="number" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} /></div>
          </div>
          <div><Label>Reason</Label><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
          <div><Label>Notes</Label><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewAppointmentDialog({ userId, clinicId }: { userId: string; clinicId: string | null }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    patient_id: "",
    date: new Date().toISOString().slice(0, 10),
    time: "09:00",
    duration: "30",
    reason: "",
    notes: "",
  });

  const { data: patients = [] } = useQuery({
    queryKey: ["patients-for-appt", clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data } = await supabase.from("patients").select("id, first_name, last_name").eq("clinic_id", clinicId!).is("deleted_at", null).order("last_name").limit(500);
      return data ?? [];
    },
  });

  const m = useMutation({
    mutationFn: async () => {
      if (!clinicId || !f.patient_id) throw new Error("Pick a patient");
      const starts = new Date(`${f.date}T${f.time}:00`);
      const ends = new Date(starts.getTime() + Number(f.duration) * 60_000);
      const { data, error } = await supabase.from("appointments").insert({
        clinic_id: clinicId, patient_id: f.patient_id, doctor_id: userId, created_by: userId,
        starts_at: starts.toISOString(), ends_at: ends.toISOString(),
        reason: f.reason || null, notes: f.notes || null,
      }).select("id").single();
      if (error) throw error;
      await logAudit({ action: "create", entity: "appointment", entity_id: data.id, clinic_id: clinicId });
    },
    onSuccess: () => {
      toast.success("Appointment booked");
      qc.invalidateQueries({ queryKey: ["appointments"] });
      setOpen(false);
      setF({ patient_id: "", date: new Date().toISOString().slice(0, 10), time: "09:00", duration: "30", reason: "", notes: "" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not book"),
  });

  async function handleBook() {
    setOpen(false);
    const ok = await confirm({ title: "Book this appointment?", confirmLabel: "Book appointment" });
    if (ok) m.mutate();
    else setOpen(true);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!clinicId}><CalendarClock className="mr-1 h-4 w-4" /> New appointment</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Book appointment</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Patient</Label>
            <Select value={f.patient_id} onValueChange={(v) => setF({ ...f, patient_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select patient" /></SelectTrigger>
              <SelectContent>
                {patients.map((p) => <SelectItem key={p.id} value={p.id}>{fullName(p)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Date</Label><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            <div><Label>Time</Label><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
            <div><Label>Duration (min)</Label><Input type="number" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} /></div>
          </div>
          <div><Label>Reason</Label><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Follow-up" /></div>
          <div><Label>Notes</Label><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={handleBook} disabled={m.isPending}>
            {m.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<Plus className="mr-1 h-4 w-4" />Book
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}