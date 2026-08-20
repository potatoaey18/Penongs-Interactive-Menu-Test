import { Badge } from "@/components/ui/badge";
import { ShieldCheck, ShieldAlert, ShieldOff, Wallet, CircleDollarSign, CheckCircle2, RotateCcw } from "lucide-react";

export type ConsentStatus = "not_required" | "required" | "completed";

export function getConsentStatus(requiresConsent: boolean, hasConsent: boolean): ConsentStatus {
  if (!requiresConsent) return "not_required";
  return hasConsent ? "completed" : "required";
}

const CONSENT_STYLES: Record<ConsentStatus, { label: string; className: string; icon: typeof ShieldCheck }> = {
  not_required: { label: "Not required", className: "bg-muted text-muted-foreground", icon: ShieldOff },
  required: { label: "Consent required", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400", icon: ShieldAlert },
  completed: { label: "Consent completed", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", icon: ShieldCheck },
};

export function ConsentStatusBadge({ status }: { status: ConsentStatus }) {
  const s = CONSENT_STYLES[status];
  const Icon = s.icon;
  return (
    <Badge variant="outline" className={`gap-1 border-transparent ${s.className}`}>
      <Icon className="h-3 w-3" /> {s.label}
    </Badge>
  );
}

export type PaymentStatus = "unpaid" | "partial" | "paid" | "refunded";

export function getPaymentStatus(amountCharged: number, amountPaid: number, refunded: boolean): PaymentStatus {
  if (refunded) return "refunded";
  if (amountPaid <= 0) return "unpaid";
  if (amountPaid >= amountCharged) return "paid";
  return "partial";
}

const PAYMENT_STYLES: Record<PaymentStatus, { label: string; className: string; icon: typeof Wallet }> = {
  unpaid: { label: "Unpaid", className: "bg-rose-500/10 text-rose-700 dark:text-rose-400", icon: Wallet },
  partial: { label: "Partially paid", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400", icon: CircleDollarSign },
  paid: { label: "Paid", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", icon: CheckCircle2 },
  refunded: { label: "Refunded", className: "bg-slate-500/10 text-slate-700 dark:text-slate-400", icon: RotateCcw },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const s = PAYMENT_STYLES[status];
  const Icon = s.icon;
  return (
    <Badge variant="outline" className={`gap-1 border-transparent ${s.className}`}>
      <Icon className="h-3 w-3" /> {s.label}
    </Badge>
  );
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  gcash: "GCash",
  maya: "Maya",
  bank: "Bank",
};
