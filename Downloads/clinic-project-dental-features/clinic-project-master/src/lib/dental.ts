// FDI (ISO 3950) tooth numbering, laid out to match the grid on the last
// page of PxChart.pdf: permanent teeth 18→11, 21→28 (upper) and 48→41, 31→38
// (lower); primary teeth 55→51, 61→65 (upper) and 85→81, 71→75 (lower).

export const PERMANENT_UPPER_RIGHT = ["18", "17", "16", "15", "14", "13", "12", "11"];
export const PERMANENT_UPPER_LEFT = ["21", "22", "23", "24", "25", "26", "27", "28"];
export const PERMANENT_LOWER_RIGHT = ["48", "47", "46", "45", "44", "43", "42", "41"];
export const PERMANENT_LOWER_LEFT = ["31", "32", "33", "34", "35", "36", "37", "38"];

export const PRIMARY_UPPER_RIGHT = ["55", "54", "53", "52", "51"];
export const PRIMARY_UPPER_LEFT = ["61", "62", "63", "64", "65"];
export const PRIMARY_LOWER_RIGHT = ["85", "84", "83", "82", "81"];
export const PRIMARY_LOWER_LEFT = ["71", "72", "73", "74", "75"];

export const ALL_PERMANENT_TEETH = [...PERMANENT_UPPER_RIGHT, ...PERMANENT_UPPER_LEFT, ...PERMANENT_LOWER_RIGHT, ...PERMANENT_LOWER_LEFT];
export const ALL_PRIMARY_TEETH = [...PRIMARY_UPPER_RIGHT, ...PRIMARY_UPPER_LEFT, ...PRIMARY_LOWER_RIGHT, ...PRIMARY_LOWER_LEFT];

// Legend from PxChart.pdf's Dental Record Chart page.
export const TOOTH_STATUS_GROUPS: { label: string; options: { code: string; label: string; color: string }[] }[] = [
  {
    label: "Condition",
    options: [
      { code: "D", label: "Decayed (caries indicated for filling)", color: "bg-red-500" },
      { code: "M", label: "Missing", color: "bg-zinc-400" },
      { code: "F", label: "Filled", color: "bg-blue-500" },
      { code: "I", label: "Caries indicated for extraction", color: "bg-orange-500" },
      { code: "RF", label: "Root fragment", color: "bg-amber-700" },
      { code: "MO", label: "Missing due to other causes", color: "bg-zinc-300" },
      { code: "Im", label: "Impacted tooth", color: "bg-purple-500" },
    ],
  },
  {
    label: "Restorations & Prosthetics",
    options: [
      { code: "J", label: "Jacket crown", color: "bg-yellow-500" },
      { code: "A", label: "Amalgam filling", color: "bg-slate-500" },
      { code: "AB", label: "Abutment", color: "bg-teal-500" },
      { code: "P", label: "Pontic", color: "bg-cyan-500" },
      { code: "In", label: "Inlay", color: "bg-indigo-500" },
      { code: "Fx", label: "Fixed cure composite", color: "bg-lime-600" },
      { code: "S", label: "Sealants", color: "bg-emerald-500" },
      { code: "Rm", label: "Removable denture", color: "bg-fuchsia-500" },
    ],
  },
  {
    label: "Surgery",
    options: [
      { code: "X", label: "Extraction due to caries", color: "bg-red-700" },
      { code: "XO", label: "Extraction due to other causes", color: "bg-red-400" },
    ],
  },
  {
    label: "Others",
    options: [
      { code: "Present", label: "Present teeth", color: "bg-green-500" },
      { code: "Cm", label: "Congenitally missing", color: "bg-zinc-200" },
      { code: "Sp", label: "Supernumerary", color: "bg-pink-500" },
    ],
  },
];

export const TOOTH_STATUS_MAP: Record<string, { label: string; color: string }> = Object.fromEntries(
  TOOTH_STATUS_GROUPS.flatMap((g) => g.options.map((o) => [o.code, { label: o.label, color: o.color }])),
);

export type ToothRecord = { tooth_number: string; status: string | null; notes?: string | null };

/** Bulk-save a draft tooth map for a freshly created patient. Upserts on
 * (patient_id, tooth_number) so re-running (e.g. a retried submit) never
 * creates duplicate tooth rows. */
export async function saveDraftTeeth(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  params: { patientId: string; clinicId: string; userId: string; teeth: Record<string, string | null> },
) {
  const dentitionOf = (tooth: string) => {
    const first = tooth[0];
    return first === "5" || first === "6" || first === "7" || first === "8" ? "primary" : "permanent";
  };
  const rows = Object.entries(params.teeth)
    .filter(([, status]) => status)
    .map(([tooth_number, status]) => ({
      patient_id: params.patientId,
      clinic_id: params.clinicId,
      tooth_number,
      dentition: dentitionOf(tooth_number),
      status,
      updated_by: params.userId,
    }));
  if (rows.length === 0) return;
  const { error } = await supabase.from("patient_teeth").upsert(rows, { onConflict: "patient_id,tooth_number" });
  if (error) throw error;
}
