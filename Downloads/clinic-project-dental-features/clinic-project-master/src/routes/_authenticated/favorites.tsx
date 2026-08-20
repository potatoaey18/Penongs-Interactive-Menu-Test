import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FavoriteStar } from "@/components/favorite-star";
import { ageFrom, formatDate, fullName } from "@/lib/format";
import { Star } from "lucide-react";

export const Route = createFileRoute("/_authenticated/favorites")({
  head: () => ({
    meta: [
      { title: "Favorites — MedFolio" },
      { name: "description", content: "Patients you've pinned to your favorites." },
    ],
  }),
  component: FavoritesPage,
});

type FavoritePatient = {
  patient: {
    id: string;
    first_name: string;
    last_name: string;
    middle_name: string | null;
    date_of_birth: string | null;
    sex: string | null;
    contact_number: string | null;
    updated_at: string;
    clinic: { name: string } | null;
  } | null;
};

function FavoritesPage() {
  const { user } = Route.useRouteContext();

  const { data = [], isLoading } = useQuery({
    queryKey: ["favorites", "all", user.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("patient_favorites")
        .select("patient:patients(id, first_name, last_name, middle_name, date_of_birth, sex, contact_number, updated_at, clinic:clinics(name))")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      return (data ?? []) as unknown as FavoritePatient[];
    },
  });

  const favorites = data.map((r) => r.patient).filter((p): p is NonNullable<FavoritePatient["patient"]> => !!p);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Star className="h-6 w-6 fill-current text-amber-500" /> Favorites
        </h1>
        <p className="text-sm text-muted-foreground">
          {isLoading ? "Loading…" : `${favorites.length} pinned patient${favorites.length === 1 ? "" : "s"}`}
        </p>
      </div>

      {isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">Loading…</div>
      ) : favorites.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            No favorites yet. Tap the star on any patient to pin them here for quick access.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {favorites.map((p) => (
            <Card key={p.id}>
              <CardContent className="flex items-center justify-between gap-3 p-3">
                <div className="flex items-center gap-3">
                  <FavoriteStar patientId={p.id} userId={user.id} />
                  <Link to="/patients/$patientId" params={{ patientId: p.id }} className="hover:text-primary">
                    <div className="font-medium">{fullName(p)}</div>
                    <div className="text-xs text-muted-foreground">
                      {ageFrom(p.date_of_birth) ?? "—"} yrs · {p.sex ?? "—"} · {p.contact_number ?? "—"}
                    </div>
                  </Link>
                </div>
                <div className="flex items-center gap-3">
                  {p.clinic && <Badge variant="secondary" className="rounded-sm font-normal">{p.clinic.name}</Badge>}
                  <span className="text-xs text-muted-foreground">{formatDate(p.updated_at)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
