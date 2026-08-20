import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { activateClinicSession } from "@/server/clinic-auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Building2, Loader2, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/select-clinic")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Select clinic — MedFolio" },
      { name: "description", content: "Choose which clinic to work in." },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: SelectClinic,
});

type Membership = { role: string; clinic: { id: string; name: string; address?: string | null } | null };

function SelectClinic() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();

  const { data: memberships = [], isLoading } = useQuery({
    queryKey: ["my-clinics", user.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("clinic_members")
        .select("role, clinic:clinics(id, name, address)")
        .eq("user_id", user.id)
        .eq("active", true);
      return (data ?? []) as Membership[];
    },
  });

  const activate = useMutation({
    mutationFn: async (clinicId: string) => {
      await activateClinicSession({ data: { clinicId } });
      await supabase.auth.refreshSession();
    },
    onSuccess: () => {
      toast.success("Clinic activated");
      navigate({ to: "/dashboard" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not switch clinics"),
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-lg flex-col gap-4 px-6 py-16">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Select a clinic</h1>
          <p className="text-sm text-muted-foreground">
            Your account belongs to more than one clinic — pick which one to work in. You can switch anytime from the account menu.
          </p>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Loading your clinics…</div>
        ) : memberships.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              You're not assigned to any clinic yet. Ask your clinic owner or a super admin to add you, or create your own clinic from the Clinics page.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {memberships.map((m) => {
              const c = m.clinic;
              if (!c) return null;
              return (
                <Card key={c.id} className="transition-colors hover:border-primary/40">
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <div className="grid h-9 w-9 place-items-center rounded-md bg-accent text-accent-foreground">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-medium">{c.name}</div>
                        <div className="text-xs text-muted-foreground">{c.address || "No address"}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="capitalize">{m.role}</Badge>
                      <Button
                        size="sm"
                        onClick={() => activate.mutate(c.id)}
                        disabled={activate.isPending}
                      >
                        {activate.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                        Use this clinic <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
