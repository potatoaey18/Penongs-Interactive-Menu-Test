import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Star, Loader2 } from "lucide-react";
import { toast } from "sonner";

export function useFavorite(patientId: string, userId: string) {
  const { data: isFavorite = false, isLoading } = useQuery({
    queryKey: ["favorite", userId, patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("patient_favorites")
        .select("patient_id")
        .eq("user_id", userId)
        .eq("patient_id", patientId)
        .maybeSingle();
      return !!data;
    },
  });

  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: async () => {
      if (isFavorite) {
        const { error } = await supabase.from("patient_favorites").delete().eq("user_id", userId).eq("patient_id", patientId);
        if (error) throw error;
      } else {
        // (user_id, patient_id) is the primary key, so this is naturally
        // idempotent — re-favoriting never creates a duplicate row.
        const { error } = await supabase.from("patient_favorites").upsert({ user_id: userId, patient_id: patientId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["favorite", userId, patientId] });
      qc.invalidateQueries({ queryKey: ["favorites", userId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update favorites"),
  });

  return { isFavorite, isLoading, toggle };
}

export function FavoriteStar({ patientId, userId, size = "icon" }: { patientId: string; userId: string; size?: "icon" | "sm" }) {
  const { isFavorite, toggle } = useFavorite(patientId, userId);
  return (
    <Button
      variant="ghost"
      size="icon"
      className={size === "icon" ? "h-8 w-8" : "h-6 w-6"}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle.mutate(); }}
      disabled={toggle.isPending}
      title={isFavorite ? "Remove from favorites" : "Add to favorites"}
    >
      {toggle.isPending ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Star className={`h-4 w-4 ${isFavorite ? "fill-current text-amber-500" : "text-muted-foreground"}`} />
      )}
    </Button>
  );
}
