import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PatientFormState = {
  first_name: string;
  last_name: string;
  middle_name: string;
  date_of_birth: string;
  sex: "" | "male" | "female" | "other";
  civil_status: string;
  nationality: string;
  address: string;
  contact_number: string;
  email: string;
  occupation: string;
  philhealth_no: string;
  senior_citizen_id: string;
  pwd_id: string;
  passport_no: string;
  drivers_license_no: string;
  blood_type: string;
  allergies: string;
  existing_conditions: string;
  family_history: string;
  surgical_history: string;
  current_medications: string;
  smoking_history: string;
  alcohol_history: string;
  pregnancy_history: string;
  medical_alerts: string;
  insurance_provider: string;
  insurance_policy_no: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  emergency_contact_relation: string;
  notes: string;
};

export const emptyPatientForm: PatientFormState = {
  first_name: "",
  last_name: "",
  middle_name: "",
  date_of_birth: "",
  sex: "",
  civil_status: "",
  nationality: "",
  address: "",
  contact_number: "",
  email: "",
  occupation: "",
  philhealth_no: "",
  senior_citizen_id: "",
  pwd_id: "",
  passport_no: "",
  drivers_license_no: "",
  blood_type: "",
  allergies: "",
  existing_conditions: "",
  family_history: "",
  surgical_history: "",
  current_medications: "",
  smoking_history: "",
  alcohol_history: "",
  pregnancy_history: "",
  medical_alerts: "",
  insurance_provider: "",
  insurance_policy_no: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
  emergency_contact_relation: "",
  notes: "",
};

export function PatientFormFields({
  form,
  update,
}: {
  form: PatientFormState;
  update: <K extends keyof PatientFormState>(k: K, v: PatientFormState[K]) => void;
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Identity</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="First name" value={form.first_name} onChange={(v) => update("first_name", v)} required />
          <Field label="Last name" value={form.last_name} onChange={(v) => update("last_name", v)} required />
          <Field label="Middle name" value={form.middle_name} onChange={(v) => update("middle_name", v)} />
          <Field label="Date of birth" type="date" value={form.date_of_birth} onChange={(v) => update("date_of_birth", v)} />
          <div>
            <Label>Sex</Label>
            <Select value={form.sex} onValueChange={(v) => update("sex", v as PatientFormState["sex"])}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="male">Male</SelectItem>
                <SelectItem value="female">Female</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Field label="Civil status" value={form.civil_status} onChange={(v) => update("civil_status", v)} />
          <Field label="Nationality" value={form.nationality} onChange={(v) => update("nationality", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Contact</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Contact number" value={form.contact_number} onChange={(v) => update("contact_number", v)} />
          <Field label="Email" type="email" value={form.email} onChange={(v) => update("email", v)} />
          <div className="md:col-span-2">
            <Label>Address</Label>
            <Textarea value={form.address} onChange={(e) => update("address", e.target.value)} rows={2} />
          </div>
          <Field label="Occupation" value={form.occupation} onChange={(v) => update("occupation", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">IDs & insurance</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="PhilHealth number" value={form.philhealth_no} onChange={(v) => update("philhealth_no", v)} />
          <Field label="Senior citizen ID" value={form.senior_citizen_id} onChange={(v) => update("senior_citizen_id", v)} />
          <Field label="PWD ID" value={form.pwd_id} onChange={(v) => update("pwd_id", v)} />
          <Field label="Passport no." value={form.passport_no} onChange={(v) => update("passport_no", v)} />
          <Field label="Driver's license" value={form.drivers_license_no} onChange={(v) => update("drivers_license_no", v)} />
          <Field label="Insurance provider" value={form.insurance_provider} onChange={(v) => update("insurance_provider", v)} />
          <Field label="Insurance policy no." value={form.insurance_policy_no} onChange={(v) => update("insurance_policy_no", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Medical history</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Blood type" value={form.blood_type} onChange={(v) => update("blood_type", v)} placeholder="e.g. O+" />
          <Field label="Medical alerts" value={form.medical_alerts} onChange={(v) => update("medical_alerts", v)} placeholder="Critical warnings" />
          <div>
            <Label>Allergies</Label>
            <Textarea value={form.allergies} onChange={(e) => update("allergies", e.target.value)} rows={2} />
          </div>
          <div>
            <Label>Existing conditions</Label>
            <Textarea value={form.existing_conditions} onChange={(e) => update("existing_conditions", e.target.value)} rows={2} />
          </div>
          <div>
            <Label>Current medications</Label>
            <Textarea value={form.current_medications} onChange={(e) => update("current_medications", e.target.value)} rows={2} />
          </div>
          <div>
            <Label>Family history</Label>
            <Textarea value={form.family_history} onChange={(e) => update("family_history", e.target.value)} rows={2} />
          </div>
          <div>
            <Label>Surgical history</Label>
            <Textarea value={form.surgical_history} onChange={(e) => update("surgical_history", e.target.value)} rows={2} />
          </div>
          <Field label="Smoking history" value={form.smoking_history} onChange={(v) => update("smoking_history", v)} placeholder="e.g. Never, 10 pack-years" />
          <Field label="Alcohol history" value={form.alcohol_history} onChange={(v) => update("alcohol_history", v)} placeholder="e.g. Occasional" />
          <div className="md:col-span-2">
            <Label>Pregnancy history (if applicable)</Label>
            <Textarea value={form.pregnancy_history} onChange={(e) => update("pregnancy_history", e.target.value)} rows={2} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Emergency contact</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Name" value={form.emergency_contact_name} onChange={(v) => update("emergency_contact_name", v)} />
          <Field label="Phone" value={form.emergency_contact_phone} onChange={(v) => update("emergency_contact_phone", v)} />
          <Field label="Relationship" value={form.emergency_contact_relation} onChange={(v) => update("emergency_contact_relation", v)} />
          <div className="md:col-span-2">
            <Label>Notes</Label>
            <Textarea value={form.notes} onChange={(e) => update("notes", e.target.value)} rows={2} />
          </div>
        </CardContent>
      </Card>
    </>
  );
}

export function Field({
  label, value, onChange, type = "text", required, placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <Label>{label}{required && " *"}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} type={type} required={required} placeholder={placeholder} />
    </div>
  );
}
