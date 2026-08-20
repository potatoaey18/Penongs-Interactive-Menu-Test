// Reproduces the "HEALTH HISTORY" section of the clinic's own Patient
// Information Record (see PX_RECORD-2.pdf): a two-column Y/N questionnaire.
// Order and wording match the paper form so staff recognize it instantly.

export type HealthHistoryAnswer = "yes" | "no" | null;

export const HEALTH_HISTORY_LEFT: { code: string; label: string }[] = [
  { code: "anemia", label: "Anemia" },
  { code: "herpes", label: "Herpes" },
  { code: "stroke", label: "Stroke" },
  { code: "diabetes", label: "Diabetes" },
  { code: "glaucoma", label: "Glaucoma" },
  { code: "head_injuries", label: "Head Injuries" },
  { code: "tuberculosis", label: "Tuberculosis" },
  { code: "blood_drainers", label: "Blood Drainers" },
  { code: "drug_addiction", label: "Drug Addiction" },
  { code: "rheumatic_fever", label: "Rheumatic Fever" },
  { code: "venereal_disease", label: "Venereal Disease" },
  { code: "tumors_growths", label: "Tumors or Growths" },
  { code: "cardiac_pacemaker", label: "Cardiac Pacemaker" },
  { code: "allergies_hives", label: "Allergies or Hives" },
  { code: "high_blood_pressure", label: "High Blood Pressure" },
];

export const HEALTH_HISTORY_RIGHT: { code: string; label: string }[] = [
  { code: "heart_ailments", label: "Heart Ailments or Attack" },
  { code: "rheumatoid_arthritis", label: "Rheumatoid or Arthritis" },
  { code: "complications_healing", label: "Complications of healing" },
  { code: "xray_cobalt_treatment", label: "X-Ray or Cobalt Treatment" },
  { code: "aids", label: "AIDS or AIDS related complex" },
  { code: "excessive_bleeding", label: "Excessive Bleeding or Hemophilia" },
  { code: "liver_kidney_disease", label: "Liver or Kidney Diseases, Ulcers" },
  { code: "fainting_dizziness", label: "Fainting, Dizziness or Seizures" },
  { code: "chemotherapy", label: "Chemotherapy (Cancer Treatments)" },
  { code: "respiratory_disease", label: "Respiratory Diseases, Emphysema, Asthma" },
  { code: "nervous_disorders", label: "Nervous Disorders, difficulty in swallowing" },
  { code: "pregnant", label: "(WOMEN) Are you pregnant?" },
  { code: "birth_control_pills", label: "(WOMEN) Are you taking any birth control pills?" },
];

export const HEALTH_HISTORY_QUESTION_CODES = [...HEALTH_HISTORY_LEFT, ...HEALTH_HISTORY_RIGHT].map((q) => q.code);

export type HealthHistoryAnswers = Record<string, HealthHistoryAnswer>;

/** Codes flagged for a quick "at a glance" alert strip on the patient header / consultation view. */
export const HIGH_SIGNAL_CODES = new Set([
  "allergies_hives",
  "high_blood_pressure",
  "diabetes",
  "heart_ailments",
  "excessive_bleeding",
  "aids",
  "pregnant",
]);
