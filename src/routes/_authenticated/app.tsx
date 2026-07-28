import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { MapPin, Users, Calendar as CalIcon, Beaker, Building2, Presentation, Wrench, Trophy, HelpCircle } from "lucide-react";
import { Lightbulb } from "lucide-react";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({ meta: [{ title: "Browse Resources — SRASP" }, { name: "description", content: "Browse and book available campus resources in real time." }] }),
  component: BrowsePage,
});

const typeIcon: Record<string, React.ComponentType<{ className?: string }>> = {
  lab: Beaker,
  classroom: Building2,
  seminar_hall: Presentation,
  equipment: Wrench,
  sports: Trophy,
  other: HelpCircle,
};

type Resource = {
  id: string;
  name: string;
  type: string;
  location: string | null;
  capacity: number | null;
  description: string | null;
  status: string;
};

function BrowsePage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();

  const { data: resources = [], isLoading } = useQuery({
    queryKey: ["resources"],
    queryFn: async () => {
      const { data, error } = await supabase.from("resources").select("*").order("name");
      if (error) throw error;
      return data as Resource[];
    },
  });

  const { data: upcoming = [] } = useQuery({
    queryKey: ["upcoming-bookings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("id, resource_id, start_time, end_time, status")
        .eq("status", "confirmed")
        .gte("end_time", new Date().toISOString());
      if (error) throw error;
      return data;
    },
  });

  const [selected, setSelected] = useState<Resource | null>(null);
  const [open, setOpen] = useState(false);
  const [alternatives, setAlternatives] = useState<Resource[]>([]);
  const [lastAttempt, setLastAttempt] = useState<{ start: string; end: string } | null>(null);

  const findAlternatives = async (input: { resource_id: string; start_time: string; end_time: string }, currentType: string) => {
    const { data: conflicts } = await supabase
      .from("bookings")
      .select("resource_id")
      .eq("status", "confirmed")
      .lt("start_time", input.end_time)
      .gt("end_time", input.start_time);
    const busyIds = new Set((conflicts ?? []).map((c) => c.resource_id));
    const sameType = resources.filter(
      (r) => r.id !== input.resource_id && r.status === "available" && !busyIds.has(r.id) && r.type === currentType,
    );
    const others = resources.filter(
      (r) => r.id !== input.resource_id && r.status === "available" && !busyIds.has(r.id) && r.type !== currentType,
    );
    return [...sameType, ...others].slice(0, 4);
  };

  const book = useMutation({
    mutationFn: async (input: { resource_id: string; start_time: string; end_time: string; purpose: string }) => {
      const { error } = await supabase.from("bookings").insert({ ...input, user_id: user.id });
      if (error) throw error;
      await supabase.from("notifications").insert({
        user_id: user.id,
        type: "confirmation",
        message: `Booking confirmed for ${selected?.name} on ${new Date(input.start_time).toLocaleString()}`,
      });
    },
    onSuccess: () => {
      toast.success("Booking confirmed!");
      setOpen(false);
      setAlternatives([]);
      setLastAttempt(null);
      queryClient.invalidateQueries({ queryKey: ["upcoming-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
    onError: async (e: Error, vars) => {
      toast.error(e.message || "Booking failed");
      if (selected && /conflict|overlap/i.test(e.message)) {
        const alts = await findAlternatives(
          { resource_id: vars.resource_id, start_time: vars.start_time, end_time: vars.end_time },
          selected.type,
        );
        setAlternatives(alts);
        setLastAttempt({ start: vars.start_time, end: vars.end_time });
      }
    },
  });

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selected) return;
    const fd = new FormData(e.currentTarget);
    const schema = z.object({
      date: z.string().min(1),
      start: z.string().min(1),
      end: z.string().min(1),
      purpose: z.string().trim().min(1, "Purpose required").max(500),
    });
    const parsed = schema.safeParse({
      date: fd.get("date"),
      start: fd.get("start"),
      end: fd.get("end"),
      purpose: fd.get("purpose"),
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    const start = new Date(`${parsed.data.date}T${parsed.data.start}`);
    const end = new Date(`${parsed.data.date}T${parsed.data.end}`);
    if (end <= start) return toast.error("End time must be after start time");
    if (start < new Date()) return toast.error("Cannot book in the past");
    book.mutate({
      resource_id: selected.id,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      purpose: parsed.data.purpose,
    });
  };

  const pickAlternative = (r: Resource) => {
    setSelected(r);
    setAlternatives([]);
    toast.info(`Switched to ${r.name}. Confirm to book the same slot.`);
  };

  const isBookedNow = (rid: string) => {
    const now = Date.now();
    return upcoming.some(
      (b) => b.resource_id === rid && new Date(b.start_time).getTime() <= now && new Date(b.end_time).getTime() > now,
    );
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-foreground">Browse Resources</h1>
        <p className="mt-1 text-muted-foreground">Pick a resource and book a slot in seconds.</p>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : resources.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            No resources yet. Ask an admin to add some.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {resources.map((r) => {
            const Icon = typeIcon[r.type] ?? HelpCircle;
            const busy = isBookedNow(r.id);
            const disabled = r.status !== "available";
            return (
              <Card key={r.id} className="transition-all hover:-translate-y-0.5 hover:shadow-md">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg text-primary-foreground" style={{ background: "var(--gradient-brand)" }}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <CardTitle className="text-base">{r.name}</CardTitle>
                        <CardDescription className="capitalize">{r.type.replace("_", " ")}</CardDescription>
                      </div>
                    </div>
                    {disabled ? (
                      <Badge variant="destructive">Maintenance</Badge>
                    ) : busy ? (
                      <Badge variant="secondary">In use</Badge>
                    ) : (
                      <Badge>Available</Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-muted-foreground">
                  {r.location && (
                    <div className="flex items-center gap-2"><MapPin className="h-4 w-4" />{r.location}</div>
                  )}
                  {r.capacity != null && (
                    <div className="flex items-center gap-2"><Users className="h-4 w-4" />Capacity: {r.capacity}</div>
                  )}
                  {r.description && <p className="line-clamp-2">{r.description}</p>}
                  <Dialog open={open && selected?.id === r.id} onOpenChange={(o) => { setOpen(o); if (o) setSelected(r); }}>
                    <DialogTrigger asChild>
                      <Button className="mt-2 w-full" disabled={disabled}>
                        <CalIcon className="mr-2 h-4 w-4" /> Book slot
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Book {selected?.name}</DialogTitle>
                        <DialogDescription>Choose a date and time slot.</DialogDescription>
                      </DialogHeader>
                      <form onSubmit={submit} className="space-y-3">
                        <div>
                          <Label htmlFor="date">Date</Label>
                          <Input id="date" name="date" type="date" min={today} defaultValue={today} required />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <Label htmlFor="start">Start</Label>
                            <Input id="start" name="start" type="time" required />
                          </div>
                          <div>
                            <Label htmlFor="end">End</Label>
                            <Input id="end" name="end" type="time" required />
                          </div>
                        </div>
                        <div>
                          <Label htmlFor="purpose">Purpose</Label>
                          <Textarea id="purpose" name="purpose" required maxLength={500} placeholder="Lecture, project work, meeting…" />
                        </div>
                        <DialogFooter>
                          <Button type="submit" disabled={book.isPending} className="w-full">
                            {book.isPending ? "Booking…" : "Confirm booking"}
                          </Button>
                        </DialogFooter>
                      </form>
                      {alternatives.length > 0 && lastAttempt && (
                        <div className="mt-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
                          <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                            <Lightbulb className="h-4 w-4 text-primary" />
                            Suggested alternatives (free {new Date(lastAttempt.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}–{new Date(lastAttempt.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})
                          </div>
                          <div className="grid gap-2">
                            {alternatives.map((a) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => pickAlternative(a)}
                                className="flex items-center justify-between rounded-md border bg-background px-3 py-2 text-left text-sm hover:border-primary"
                              >
                                <div>
                                  <div className="font-medium">{a.name}</div>
                                  <div className="text-xs text-muted-foreground capitalize">{a.type.replace("_", " ")}{a.location ? ` · ${a.location}` : ""}{a.capacity ? ` · cap ${a.capacity}` : ""}</div>
                                </div>
                                <Badge variant="outline">Available</Badge>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </DialogContent>
                  </Dialog>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}