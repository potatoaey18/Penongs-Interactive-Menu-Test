import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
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

export function ToothChart(props: ToothChartProps) {
  const isDraft = props.mode === "draft";

  const { data: rows = [] } = useQuery({
    queryKey: ["patient-teeth", isDraft ? null : props.patientId],
    queryFn: async () => {
      if (isDraft) return [];
      const { data } = await supabase
        .from("patient_teeth")
        .select("tooth_number, status, dentition")
        .eq("patient_id", props.patientId);
      return data ?? [];
    },
    enabled: !isDraft,
  });

  const liveMap: ToothMap = useMemo(() => {
    const m: ToothMap = {};
    for (const r of rows) m[r.tooth_number] = r.status;
    return m;
  }, [rows]);

  const map = isDraft ? props.value : liveMap;
  const qc = useQueryClient();

  const setStatus = useMutation({
    mutationFn: async ({ tooth, dentition, status }: { tooth: string; dentition: "permanent" | "primary"; status: string | null }) => {
      if (isDraft) {
        props.onChange({ ...props.value, [tooth]: status });
        return;
      }
      // Upsert on (patient_id, tooth_number) so re-charting a tooth updates the
      // existing row instead of creating a duplicate.
      const { error } = await supabase.from("patient_teeth").upsert(
        {
          patient_id: props.patientId,
          clinic_id: props.clinicId,
          tooth_number: tooth,
          dentition,
          status,
          updated_by: props.userId,
        },
        { onConflict: "patient_id,tooth_number" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      if (!isDraft) qc.invalidateQueries({ queryKey: ["patient-teeth", props.patientId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update tooth"),
  });

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Permanent teeth</div>
        <ToothRow left="Right" right="Left" top={PERMANENT_UPPER_RIGHT} topRev bottom={PERMANENT_UPPER_LEFT} map={map} dentition="permanent" onPick={(t, s) => setStatus.mutate({ tooth: t, dentition: "permanent", status: s })} />
        <ToothRow left="Right" right="Left" top={PERMANENT_LOWER_RIGHT} topRev bottom={PERMANENT_LOWER_LEFT} map={map} dentition="permanent" onPick={(t, s) => setStatus.mutate({ tooth: t, dentition: "permanent", status: s })} />
      </div>
      <div className="space-y-3">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Primary (temporary) teeth</div>
        <ToothRow left="Right" right="Left" top={PRIMARY_UPPER_RIGHT} topRev bottom={PRIMARY_UPPER_LEFT} map={map} dentition="primary" onPick={(t, s) => setStatus.mutate({ tooth: t, dentition: "primary", status: s })} />
        <ToothRow left="Right" right="Left" top={PRIMARY_LOWER_RIGHT} topRev bottom={PRIMARY_LOWER_LEFT} map={map} dentition="primary" onPick={(t, s) => setStatus.mutate({ tooth: t, dentition: "primary", status: s })} />
      </div>
      <Legend />
    </div>
  );
}

function ToothRow({
  top,
  topRev,
  bottom,
  map,
  dentition,
  onPick,
}: {
  left: string;
  right: string;
  top: string[];
  topRev?: boolean;
  bottom: string[];
  map: ToothMap;
  dentition: "permanent" | "primary";
  onPick: (tooth: string, status: string | null) => void;
}) {
  const teeth = topRev ? [...top, ...bottom] : [...top, ...bottom];
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-muted/30 p-2">
      {teeth.map((tooth) => (
        <ToothCell key={tooth} tooth={tooth} status={map[tooth] ?? null} dentition={dentition} onPick={onPick} />
      ))}
    </div>
  );
}

function ToothCell({
  tooth,
  status,
  dentition,
  onPick,
}: {
  tooth: string;
  status: string | null;
  dentition: "permanent" | "primary";
  onPick: (tooth: string, status: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const info = status ? TOOTH_STATUS_MAP[status] : null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={info ? `${tooth}: ${info.label}` : tooth}
          className={`flex h-11 w-9 flex-col items-center justify-center rounded border text-[11px] font-medium transition ${
            info ? `${info.color} text-white border-transparent` : "border-border bg-background text-foreground hover:bg-accent"
          }`}
        >
          <span>{tooth}</span>
          {status && <span className="text-[9px] opacity-90">{status}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="center">
        <div className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">Tooth {tooth} ({dentition})</div>
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {TOOTH_STATUS_GROUPS.map((g) => (
            <div key={g.label}>
              <div className="px-1 text-[10px] font-semibold uppercase text-muted-foreground">{g.label}</div>
              <div className="mt-1 grid grid-cols-2 gap-1">
                {g.options.map((o) => (
                  <button
                    key={o.code}
                    type="button"
                    onClick={() => { onPick(tooth, o.code); setOpen(false); }}
                    className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs hover:bg-accent ${status === o.code ? "bg-accent" : ""}`}
                  >
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${o.color}`} />
                    <span className="truncate">{o.code} — {o.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {status && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-1.5 w-full text-xs text-muted-foreground"
            onClick={() => { onPick(tooth, null); setOpen(false); }}
          >
            Clear
          </Button>
        )}
      </PopoverContent>
    </Popover>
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
