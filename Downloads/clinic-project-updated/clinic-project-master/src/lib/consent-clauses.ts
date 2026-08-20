// Clauses reproduced from the clinic's own Patient Consent Form (Smart
// Smile Dental). Each is tied to a stable key so a completed consent's
// `clauses` JSON records exactly what was initialed/agreed to.
export const CONSENT_CLAUSES: { key: string; title: string; body: string }[] = [
  {
    key: "treatment_consent",
    title: "Treatment consent",
    body: "I consent to any necessary dental treatments after the risks, benefits, and costs have been fully explained to me. These treatments include, but are not limited to, x-rays, cleanings, periodontal treatments, fillings, crowns, bridges, extractions, root canals, dentures, local anesthetics, and surgical procedures.",
  },
  {
    key: "medications",
    title: "Medications",
    body: "I understand that antibiotics, analgesics, and other medications may cause allergic reactions, including redness, swelling, pain, itching, vomiting, or anaphylactic shock.",
  },
  {
    key: "changes_in_treatment_plan",
    title: "Changes in treatment plan",
    body: "I acknowledge that treatment plans may need to be altered due to unforeseen conditions discovered during procedures. I give my permission for necessary changes and agree to cover any additional costs.",
  },
  {
    key: "xrays",
    title: "X-rays",
    body: "I understand that x-rays or radiographs are necessary for diagnosis and treatment planning but do not guarantee treatment success. Complications may arise, requiring changes to the treatment plan.",
  },
  {
    key: "tooth_removal",
    title: "Tooth removal",
    body: "I understand the alternatives to tooth removal, such as root canal therapy, crowns, and periodontal surgery, along with their risks and benefits. I acknowledge that removing teeth may not eliminate all infections and may require further treatment. Potential risks include pain, swelling, infection, dry socket, fractured jaw, and loss of sensation, which may require specialist intervention.",
  },
  {
    key: "crowns_bridges",
    title: "Crowns and bridges",
    body: "I understand that tooth preparation for crowns and bridges may cause nerve irritation, leading to sensitivity. This may require special treatments or root canal therapy. I acknowledge the possibility of color mismatches with artificial teeth and the need to maintain temporary crowns until permanent ones are fitted. Delays in permanent cementation may incur additional charges and require remakes.",
  },
  {
    key: "root_canals",
    title: "Root canals",
    body: "I understand that root canal treatments do not guarantee tooth preservation and that complications can occur. Referral to an endodontist may be necessary, and I agree to cover any additional costs. Despite efforts, a tooth may still require extraction.",
  },
  {
    key: "periodontal_disease",
    title: "Periodontal disease",
    body: "I understand the severity of periodontal disease, which can cause gum and bone loss, potentially leading to tooth loss. Treatment plans may include gum surgery or tooth extraction. I acknowledge that dental procedures may impact my periodontal condition in the future.",
  },
  {
    key: "fillings",
    title: "Fillings",
    body: "I understand the need for care when chewing on new fillings and the potential for temporary sensitivity. More extensive treatments may be required if additional decay or fractures are discovered. Sensitivity may necessitate root canal therapy or extraction.",
  },
  {
    key: "dentures",
    title: "Dentures",
    body: "I understand the importance of timely appointments for denture fitting to avoid poorly fitted dentures. Delays may result in additional charges for remakes or adjustments. A permanent reline, not included in the initial fee, will be needed later.",
  },
  {
    key: "general_consent",
    title: "General consent",
    body: "I authorize dental treatments and understand modifications may be necessary. I accept responsibility for payment regardless of insurance coverage and agree to pay any attorney's fees, collection fees, or court costs incurred to satisfy my financial obligations to the clinic. All treatments were properly explained, and I trust the attending dentist to perform the procedures.",
  },
  {
    key: "non_disparagement",
    title: "Non-disparagement clause",
    body: "By signing this consent form, I agree not to disparage or encourage others to disparage the dental clinic. Disparagement includes publishing false, derogatory, and injurious statements on social media or in any public forum. In the event of a breach, I agree to pay damages of at least ₱1,000,000.00, plus attorney's fees incurred in defense.",
  },
];

export const CONSENT_AGREEMENT_TEXT =
  "I understand that dentistry is not an exact science and that no dentist can guarantee accurate results at all times. By signing below, I acknowledge that I have read, understood, and agree to the terms outlined in this consent form.";
