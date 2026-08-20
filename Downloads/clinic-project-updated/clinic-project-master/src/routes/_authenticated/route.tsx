import { createFileRoute, Outlet, redirect, Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { activateClinicSession } from "@/server/clinic-auth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { GlobalSearch } from "@/components/global-search";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LogOut, Settings as SettingsIcon, Moon, Sun, Building2, ShieldCheck, Check, Plus, Loader2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { useTheme } from "@/lib/theme";
import { avatarInitials } from "@/lib/profile";
import { getActiveClinicId } from "@/lib/active-clinic";
import { ConfirmProvider } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    const { data: sessionRes } = await supabase.auth.getSession();
    const activeClinicId = getActiveClinicId(sessionRes.session);
    return { user: data.user, activeClinicId };
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const { user, activeClinicId } = Route.useRouteContext();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { mode, setMode, registerUser } = useTheme();

  useEffect(() => {
    registerUser(user.id);
    return () => registerUser(undefined);
  }, [user.id, registerUser]);

  const { data: profile } = useQuery({
    queryKey: ["profile", user.id],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      return data;
    },
  });

  const { data: activeClinic } = useQuery({
    queryKey: ["active-clinic", activeClinicId],
    queryFn: async () => {
      const { data } = await supabase.from("clinics").select("id, name, code").eq("id", activeClinicId!).maybeSingle();
      return data;
    },
    enabled: Boolean(activeClinicId),
  });

  const { data: isSuperAdmin = false } = useQuery({
    queryKey: ["is-super-admin", user.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "super_admin")
        .maybeSingle();
      return Boolean(data);
    },
  });

  const initials = avatarInitials(profile?.full_name, user.email);

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    toast.success("Signed out");
    navigate({ to: "/auth", replace: true });
  }

  const crumb = pathname.split("/").filter(Boolean).slice(1).join(" / ") || "Dashboard";
  const isDark = document.documentElement.classList.contains("dark");

  return (
    <ConfirmProvider>
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar userId={user.id} isSuperAdmin={isSuperAdmin} />
        <div className="flex flex-1 flex-col">
          <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur">
            <SidebarTrigger />
            <div className="hidden text-sm capitalize text-muted-foreground md:block">{crumb}</div>
            <div className="mx-auto w-full max-w-md md:mx-0">
              <GlobalSearch activeClinicId={activeClinicId} />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title={mode === "system" ? `Following system (${isDark ? "dark" : "light"})` : mode === "dark" ? "Dark mode" : "Light mode"}
                onClick={() => setMode(isDark ? "light" : "dark")}
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>

              {/* Account trigger: clinic name + avatar pill, styled after the
                  reference — this single control is the only entry point
                  into clinic switching. There is no separate forced
                  clinic-selection screen anywhere in the app. */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-2 pl-2 pr-1.5">
                    <span className="hidden max-w-[180px] truncate text-sm font-medium md:inline">
                      {activeClinic ? activeClinic.name : "No clinic selected"}
                    </span>
                    <div className="relative">
                      <Avatar className="h-7 w-7">
                        {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt="" />}
                        <AvatarFallback className="bg-primary text-xs text-primary-foreground">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-emerald-500" />
                    </div>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    {profile?.full_name || user.email}
                    <div className="font-normal normal-case text-muted-foreground/80">{user.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <ClinicSwitcherSection userId={user.id} activeClinicId={activeClinicId} activeClinicName={activeClinic?.name} />
                  <DropdownMenuSeparator />
                  {isSuperAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin">
                        <ShieldCheck className="mr-2 h-4 w-4" /> Admin console
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link to="/settings">
                      <SettingsIcon className="mr-2 h-4 w-4" /> Settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleSignOut}>
                    <LogOut className="mr-2 h-4 w-4" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          {/* No clinic-selection gate here: the outlet always renders.
              Clinic-scoped pages already show their own empty states when
              activeClinicId is null (see each page's `enabled:
              Boolean(activeClinicId)` query guard) — that's a nudge, not a
              barrier to entering the app. */}
          <main className="flex-1">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
    </ConfirmProvider>
  );
}

type ClinicOption = { role: string; clinic: { id: string; name: string; address: string | null } | null };

/**
 * The one and only clinic switcher: current clinic + the list of clinics
 * this account is authorized for (never hard-coded — always from
 * clinic_members), each switchable with a single click, no navigation.
 * Switching calls the same service-role-verified activateClinicSession used
 * everywhere else, then refreshes the session and asks the router to
 * re-run route context (router.invalidate()) so activeClinicId propagates
 * immediately — every query keyed on activeClinicId then refetches for the
 * new clinic automatically.
 */
function ClinicSwitcherSection({ userId, activeClinicId, activeClinicName }: { userId: string; activeClinicId: string | null; activeClinicName?: string }) {
  const router = useRouter();
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);

  const { data: options = [], isLoading } = useQuery({
    queryKey: ["my-clinics", userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("clinic_members")
        .select("role, clinic:clinics(id, name, address)")
        .eq("user_id", userId)
        .eq("active", true);
      return (data ?? []) as ClinicOption[];
    },
  });

  async function handleSwitch(clinicId: string) {
    if (clinicId === activeClinicId) return;
    setSwitchingTo(clinicId);
    try {
      await activateClinicSession({ data: { clinicId } });
      await supabase.auth.refreshSession();
      await router.invalidate();
      toast.success("Clinic switched");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not switch clinics");
    } finally {
      setSwitchingTo(null);
    }
  }

  return (
    <div className="px-1 py-1">
      <div className="px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {activeClinicName ? "Current clinic" : "Clinic"}
      </div>
      {activeClinicName && (
        <div className="mb-1.5 flex items-center gap-2 rounded-sm bg-accent px-2 py-1.5 text-sm">
          <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate font-medium">{activeClinicName}</span>
        </div>
      )}

      {options.length > 1 && (
        <>
          <div className="px-1.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Clinics</div>
          <div className="space-y-0.5">
            {options.map((o) => {
              if (!o.clinic) return null;
              const isActive = o.clinic.id === activeClinicId;
              return (
                <button
                  key={o.clinic.id}
                  type="button"
                  onClick={() => handleSwitch(o.clinic!.id)}
                  disabled={switchingTo !== null}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent disabled:opacity-60"
                >
                  {switchingTo === o.clinic.id ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                  ) : isActive ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                  ) : (
                    <span className="ml-0.5 h-2 w-2 shrink-0 rounded-full border border-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <div className={`truncate ${isActive ? "font-medium" : ""}`}>{o.clinic.name}</div>
                    {o.clinic.address && <div className="truncate text-xs text-muted-foreground">{o.clinic.address}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {!isLoading && options.length === 0 && (
        <div className="px-1.5 py-1 text-xs text-muted-foreground">You don't belong to a clinic yet.</div>
      )}

      <DropdownMenuItem asChild className="mt-1">
        <Link to="/clinics">
          <Plus className="mr-2 h-4 w-4" /> {options.length === 0 ? "Create a clinic" : "Manage clinics"}
        </Link>
      </DropdownMenuItem>
    </div>
  );
}
