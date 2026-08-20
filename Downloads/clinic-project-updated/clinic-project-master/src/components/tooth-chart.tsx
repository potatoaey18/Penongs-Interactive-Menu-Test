import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { X } from "lucide-react";
import {
  PERMANENT_UPPER_RIGHT,
  PERMANENT_UPPER_LEFT,
  PERMANENT_LOWER_RIGHT,
  PERMANENT_LOWER_LEFT,
  PRIMARY_UPPER_RIGHT,
  PRIMARY_UPPER_LEFT,
  PRIMARY_LOWER_RIGHT,
  PRIMARY_LOWER_LEFT,
  TOOTH_STATUS_GROUPS,
  TOOTH_STATUS_MAP,
} from "@/lib/dental";

export type ToothMap = Record<string, string | null>;
type NotesMap = Record<string, string | null>;

type ToothChartProps =
  | {
      /** Draft mode: no patient exists yet (used during patient creation). Fully in-memory. */
      mode: "draft";
      value: ToothMap;
      onChange: (next: ToothMap) => void;
    }
  | {
      /** Live mode: reads/writes public.patient_teeth for an existing patient. */
      mode: "live";
      patientId: string;
      clinicId: string;
      userId: string;
    };

// A small tooth-crown silhouette so each cell reads as "a tooth" rather than
// a plain rectangle, without needing full anatomical per-tooth artwork.
function ToothGlyph({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 28" className="h-4 w-3.5" aria-hidden="true">
      <path
        d="M12 1c-3.5 0-6.5 2-6.5 6 0 3 1 5 1.6 8 .5 2.6 1 6.5 2.6 11.5.3 1 1.6 1 2 0 .9-2.7 1.3-5 1.6-6.8.2 1.8.6 4.1 1.6 6.8.4 1 1.7 1 2 0C18.4 20.5 18.9 16.6 19.4 14c.6-3 1.6-5 1.6-8 0-4-3-6-6.5-6-.9 0-1.6.2-2.5.5C11.6 1.2 10.9 1 10 1z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function ToothChart(props: ToothChartProps) {
  const isDraft = props.mode === "draft";

  let patientId: string | undefined;
  let clinicId: string | undefined;
  let userId: string | undefined;
  let draftValue: ToothMap = {};
  let draftOnChange: ((next: ToothMap) => void) | undefined;
  if (props.mode === "draft") {
    draftValue = props.value;
    draftOnChange = props.onChange;
  } else {
    patientId = props.patientId;
    clinicId = props.clinicId;
    userId = props.userId;
  }

  const { data: rows = [] } = useQuery({
    queryKey: ["patient-teeth", isDraft ? null : patientId],
    queryFn: async () => {
      if (isDraft || !patientId) return [];
      const { data } = await supabase
        .from("patient_teeth")
        .select("tooth_number, status, dentition, notes")
        .eq("patient_id", patientId);
      return data ?? [];
    },
    enabled: !isDraft,
  });

  const map: ToothMap = useMemo(() => {
    if (isDraft) return draftValue;
    const m: ToothMap = {};
    for (const r of rows) m[r.tooth_number] = r.status;
    return m;
  }, [isDraft, draftValue, rows]);

  const notesMap: NotesMap = useMemo(() => {
    const m: NotesMap = {};
    for (const r of rows) m[r.tooth_number] = r.notes ?? null;
    return m;
  }, [rows]);

  const qc = useQueryClient();
  const [selected, setSelected] = useState<{ tooth: string; dentition: "permanent" | "primary" } | null>(null);
  const [draftNote, setDraftNote] = useState("");

  const save = useMutation({
    mutationFn: async ({ tooth, dentition, status, notes }: { tooth: string; dentition: "permanent" | "primary"; status: string | null; notes?: string }) => {
      if (isDraft) {
        draftOnChange?.({ ...draftValue, [tooth]: status });
        return;
      }
      // Upsert on (patient_id, tooth_number) so re-charting a tooth updates
      // the existing row instead of creating a duplicate.
      const { error } = await supabase.from("patient_teeth").upsert(
        {
          patient_id: patientId,
          clinic_id: clinicId,
          tooth_number: tooth,
          dentition,
          status,
          ...(notes !== undefined ? { notes: notes || null } : {}),
          updated_by: userId,
        },
        { onConflict: "patient_id,tooth_number" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      if (!isDraft) qc.invalidateQueries({ queryKey: ["patient-teeth", patientId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update tooth"),
  });

  function selectTooth(tooth: string, dentition: "permanent" | "primary") {
    setSelected({ tooth, dentition });
    setDraftNote(notesMap[tooth] ?? "");
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-md border border-border bg-card p-3">
        <PdaChart
          title="Permanent teeth"
          upperRight={PERMANENT_UPPER_RIGHT}
          upperLeft={PERMANENT_UPPER_LEFT}
          lowerRight={PERMANENT_LOWER_RIGHT}
          lowerLeft={PERMANENT_LOWER_LEFT}
          dentition="permanent"
          map={map}
          notesMap={notesMap}
          selected={selected?.tooth ?? null}
          onSelect={selectTooth}
        />
        <div className="my-4 border-t border-dashed border-border" />
        <PdaChart
          title="Primary (temporary) teeth"
          upperRight={PRIMARY_UPPER_RIGHT}
          upperLeft={PRIMARY_UPPER_LEFT}
          lowerRight={PRIMARY_LOWER_RIGHT}
          lowerLeft={PRIMARY_LOWER_LEFT}
          dentition="primary"
          map={map}
          notesMap={notesMap}
          selected={selected?.tooth ?? null}
          onSelect={selectTooth}
        />
      </div>

      {/* Selected-tooth detail panel sits below the chart (never overlapping
          it) so the chart itself stays fully readable while editing. */}
      {selected && (
        <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-sm font-medium">
              Tooth {selected.tooth} <span className="capitalize text-muted-foreground">({selected.dentition})</span>
            </div>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelected(null)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="mb-3 space-y-2">
            {TOOTH_STATUS_GROUPS.map((g) => (
              <div key={g.label}>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</div>
                <div className="flex flex-wrap gap-1.5">
                  {g.options.map((o) => {
                    const active = map[selected.tooth] === o.code;
                    return (
                      <button
                        key={o.code}
                        type="button"
                        onClick={() =>
                          save.mutate({ tooth: selected.tooth, dentition: selected.dentition, status: active ? null : o.code, notes: draftNote })
                        }
                        className={`flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs transition ${
                          active ? `${o.color} border-transparent text-white` : "border-border text-foreground hover:bg-accent"
                        }`}
                        title={o.label}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-white/80" : o.color}`} />
                        {o.code}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div>
            <Label className="text-xs">Notes / planned or completed treatment</Label>
            <div className="flex gap-2">
              <Textarea
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                rows={2}
                className="text-sm"
                placeholder="e.g. Composite filling planned, MOD surface"
              />
              <Button
                size="sm"
                className="h-auto shrink-0"
                onClick={() => save.mutate({ tooth: selected.tooth, dentition: selected.dentition, status: map[selected.tooth] ?? null, notes: draftNote })}
                disabled={save.isPending}
              >
                Save
              </Button>
            </div>
          </div>
        </div>
      )}

      <Legend />
    </div>
  );
}

/**
 * Reproduces the PDA "DENTITION STATUS AND TREATMENT NEEDS" chart structure:
 * a STATUS row, the tooth-number row (grouped into quadrants with RIGHT /
 * LEFT labels), and a TREATMENT NEEDS row underneath — the same framing as
 * the paper chart, so it stays recognizable rather than becoming a plain row
 * of buttons.
 */
function PdaChart({
  title,
  upperRight,
  upperLeft,
  lowerRight,
  lowerLeft,
  dentition,
  map,
  notesMap,
  selected,
  onSelect,
}: {
  title: string;
  upperRight: string[];
  upperLeft: string[];
  lowerRight: string[];
  lowerLeft: string[];
  dentition: "permanent" | "primary";
  map: ToothMap;
  notesMap: NotesMap;
  selected: string | null;
  onSelect: (tooth: string, dentition: "permanent" | "primary") => void;
}) {
  return (
    <div>
      <div className="mb-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <ArchRow label="STATUS" right={upperRight} left={upperLeft} row="status" dentition={dentition} map={map} notesMap={notesMap} selected={selected} onSelect={onSelect} />
      <ToothNumberRow right={upperRight} left={upperLeft} dentition={dentition} selected={selected} onSelect={onSelect} />
      <ArchRow label="TREATMENT NEEDS" right={upperRight} left={upperLeft} row="needs" dentition={dentition} map={map} notesMap={notesMap} selected={selected} onSelect={onSelect} />

      <div className="my-2 border-t border-border" />

      <ArchRow label="TREATMENT NEEDS" right={lowerRight} left={lowerLeft} row="needs" dentition={dentition} map={map} notesMap={notesMap} selected={selected} onSelect={onSelect} />
      <ToothNumberRow right={lowerRight} left={lowerLeft} dentition={dentition} selected={selected} onSelect={onSelect} />
      <ArchRow label="STATUS" right={lowerRight} left={lowerLeft} row="status" dentition={dentition} map={map} notesMap={notesMap} selected={selected} onSelect={onSelect} />
    </div>
  );
}

function ArchRow({
  label,
  right,
  left,
  row,
  dentition,
  map,
  notesMap,
  selected,
  onSelect,
}: {
  label: string;
  right: string[];
  left: string[];
  row: "status" | "needs";
  dentition: "permanent" | "primary";
  map: ToothMap;
  notesMap: NotesMap;
  selected: string | null;
  onSelect: (tooth: string, dentition: "permanent" | "primary") => void;
}) {
  const teeth = [...right, ...left];
  return (
    <div className="flex items-stretch">
      <div className="flex w-20 shrink-0 items-center justify-end pr-1.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="flex flex-1">
        {teeth.map((tooth, i) => {
          const status = map[tooth];
          const info = status ? TOOTH_STATUS_MAP[status] : null;
          const isSelected = selected === tooth;
          const note = notesMap[tooth];
          return (
            <button
              key={`${row}-${tooth}`}
              type="button"
              onClick={() => onSelect(tooth, dentition)}
              title={info ? `${tooth}: ${info.label}` : tooth}
              className={`h-6 flex-1 border border-border/70 text-[9px] transition ${i === right.length - 1 ? "border-r-2 border-r-foreground/30" : ""} ${
                isSelected ? "ring-2 ring-inset ring-primary" : ""
              } ${row === "status" && info ? `${info.color} text-white` : "bg-background hover:bg-accent"}`}
            >
              {row === "status" && info ? info.code : row === "needs" && note ? "\u2022" : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ToothNumberRow({
  right,
  left,
  dentition,
  selected,
  onSelect,
}: {
  right: string[];
  left: string[];
  dentition: "permanent" | "primary";
  selected: string | null;
  onSelect: (tooth: string, dentition: "permanent" | "primary") => void;
}) {
  const teeth = [...right, ...left];
  return (
    <div className="flex items-stretch">
      <div className="flex w-20 shrink-0 items-center justify-between px-0.5 text-[9px] font-semibold text-muted-foreground">
        <span>R</span>
        <span>L</span>
      </div>
      <div className="flex flex-1">
        {teeth.map((tooth, i) => {
          const isSelected = selected === tooth;
          return (
            <button
              key={`num-${tooth}`}
              type="button"
              onClick={() => onSelect(tooth, dentition)}
              className={`flex h-9 flex-1 flex-col items-center justify-center gap-0.5 border-x border-border/70 text-[10px] font-medium transition hover:bg-accent ${
                i === right.length - 1 ? "border-r-2 border-r-foreground/30" : ""
              } ${isSelected ? "bg-primary/10 text-primary" : "text-foreground"}`}
            >
              <ToothGlyph filled={isSelected} />
              {tooth}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-xs sm:grid-cols-4">
      {TOOTH_STATUS_GROUPS.map((g) => (
        <div key={g.label}>
          <div className="mb-1 font-semibold text-muted-foreground">{g.label}</div>
          <div className="space-y-0.5">
            {g.options.map((o) => (
              <div key={o.code} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${o.color}`} />
                <span>{o.code} – {o.label}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
