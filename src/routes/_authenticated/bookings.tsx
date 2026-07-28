import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock, X } from "lucide-react";

export const Route = createFileRoute("/_authenticated/bookings")({
  head: () => ({ meta: [{ title: "My Bookings — SRASP" }, { name: "description", content: "View and manage your resource bookings." }] }),
  component: MyBookingsPage,
});

type Row = {
  id: string;
  start_time: string;
  end_time: string;
  purpose: string;
  status: string;
  resources: { name: string; location: string | null } | null;
};

function MyBookingsPage() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();

  const { data = [], isLoading } = useQuery({
    queryKey: ["my-bookings", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("id, start_time, end_time, purpose, status, resources(name, location)")
        .eq("user_id", user.id)
        .order("start_time", { ascending: false });
      if (error) throw error;
      return data as unknown as Row[];
    },
  });

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("bookings").update({ status: "cancelled" }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Booking cancelled");
      qc.invalidateQueries({ queryKey: ["my-bookings"] });
      qc.invalidateQueries({ queryKey: ["upcoming-bookings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const now = Date.now();

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-bold">My Bookings</h1>
        <p className="mt-1 text-muted-foreground">All slots you've reserved.</p>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : data.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No bookings yet.</CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {data.map((b) => {
            const start = new Date(b.start_time);
            const end = new Date(b.end_time);
            const upcoming = end.getTime() > now && b.status === "confirmed";
            return (
              <Card key={b.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">{b.resources?.name ?? "Resource"}</CardTitle>
                      <CardDescription>{b.resources?.location ?? ""}</CardDescription>
                    </div>
                    <Badge variant={b.status === "cancelled" ? "destructive" : upcoming ? "default" : "secondary"}>
                      {b.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1"><Calendar className="h-4 w-4" />{start.toLocaleDateString()}</div>
                  <div className="flex items-center gap-1"><Clock className="h-4 w-4" />{start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} – {end.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                  {b.purpose && <div className="italic">"{b.purpose}"</div>}
                  {upcoming && (
                    <Button size="sm" variant="outline" className="ml-auto" onClick={() => cancel.mutate(b.id)} disabled={cancel.isPending}>
                      <X className="mr-1 h-4 w-4" /> Cancel
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}