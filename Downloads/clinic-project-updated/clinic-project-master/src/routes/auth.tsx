import { createFileRoute, Link, useNavigate, useSearch, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Stethoscope, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { activateClinicSession } from "@/server/clinic-auth";
import { toast } from "sonner";

const searchSchema = z.object({
  mode: z.enum(["signin", "signup"]).optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Sign in — MedFolio" },
      { name: "description", content: "Sign in to your MedFolio clinic account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/dashboard" });
  },
  component: AuthPage,
});

function AuthPage() {
  const search = useSearch({ from: "/auth" });
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">(search.mode ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (search.mode) setMode(search.mode);
  }, [search.mode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/dashboard",
            data: { full_name: fullName },
          },
        });
        if (error) throw error;
        toast.success("Account created. Next, add your clinic.");
        // Brand-new accounts don't belong to a clinic yet, so there's
        // nothing for the auth-token hook to scope them to. Send them to
        // self-service clinic creation instead of the (clinic-scoped) dashboard.
        navigate({ to: "/clinics" });
      } else {
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError || !signInData.user) throw new Error("Invalid email or password.");

        // No forced clinic-selection screen: the app is fully browsable
        // right after sign-in. As a convenience, if this account belongs to
        // exactly one clinic, activate it silently in the background so
        // clinic-scoped pages already have data on first paint — but this
        // never blocks navigation, and never redirects anywhere but the
        // dashboard. Accounts with zero or multiple clinics land on the
        // dashboard too and pick/switch their clinic from the profile menu.
        try {
          const { data: memberships } = await supabase
            .from("clinic_members")
            .select("clinic_id")
            .eq("user_id", signInData.user.id)
            .eq("active", true)
            .limit(2);
          if (memberships && memberships.length === 1) {
            await activateClinicSession({ data: { clinicId: memberships[0].clinic_id } });
            await supabase.auth.refreshSession();
          }
        } catch {
          // Best-effort only — an unscoped session is fine; the person can
          // pick a clinic from the profile menu whenever they like.
        }

        toast.success("Welcome back.");
        navigate({ to: "/dashboard" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-md flex-col px-6 py-12">
        <Link to="/" className="mb-10 inline-flex items-center gap-2 font-semibold tracking-tight">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Stethoscope className="h-4 w-4" />
          </div>
          MedFolio
        </Link>

        <Card className="border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-2xl tracking-tight">
              {mode === "signup" ? "Create your account" : "Sign in"}
            </CardTitle>
            <CardDescription>
              {mode === "signup"
                ? "Start managing patients in minutes."
                : "Welcome back — sign in to continue."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="name">Full name</Label>
                  <Input
                    id="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Juan Dela Cruz"
                    required
                  />
                </div>
              )}
              {mode === "signin" && (
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  If your account has access to more than one clinic, you'll pick which one to work in from your profile menu after signing in.
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@clinic.com"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {mode === "signup" ? "Create account" : "Sign in"}
              </Button>
            </form>

            <p className="text-center text-sm text-muted-foreground">
              {mode === "signup" ? "Already have an account? " : "New to MedFolio? "}
              <button
                type="button"
                onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                {mode === "signup" ? "Sign in" : "Create one"}
              </button>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}