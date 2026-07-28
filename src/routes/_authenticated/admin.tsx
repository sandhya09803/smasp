import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import { Package, CalendarCheck, TrendingUp, CheckCircle2, Plus, Trash2, X, Activity, Users as UsersIcon, ShieldCheck } from "lucide-react";
import { Progress } from "@/components/ui/progress";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", context.user.id).eq("role", "admin").maybeSingle();
    if (!data) throw redirect({ to: "/app" });
    return { adminUserId: context.user.id };
  },
  head: () => ({ meta: [{ title: "Admin Dashboard — SRASP" }, { name: "description", content: "Admin monitoring dashboard for resources, bookings, and analytics." }] }),
  component: AdminPage,
});

type Resource = { id: string; name: string; type: string; location: string | null; capacity: number | null; status: string; description: string | null };
type Booking = { id: string; user_id: string; resource_id: string; start_time: string; end_time: string; purpose: string; status: string; resources: { name: string } | null; profiles: { full_name: string } | null };

const CHART_COLORS = ["oklch(0.42 0.14 250)", "oklch(0.62 0.13 165)", "oklch(0.72 0.14 165)", "oklch(0.55 0.16 240)", "oklch(0.75 0.12 85)"];

function AdminPage() {
  const qc = useQueryClient();
  const { adminUserId } = Route.useRouteContext();

  const { data: resources = [] } = useQuery({
    queryKey: ["admin-resources"],
    queryFn: async () => {
      const { data, error } = await supabase.from("resources").select("*").order("name");
      if (error) throw error;
      return data as Resource[];
    },
  });

  const { data: bookings = [] } = useQuery({
    queryKey: ["admin-bookings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("id, user_id, resource_id, start_time, end_time, purpose, status, resources(name), profiles(full_name)")
        .order("start_time", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as unknown as Booking[];
    },
  });

  const now = Date.now();
  const confirmed = bookings.filter((b) => b.status === "confirmed");
  const busyResourceIds = new Set(
    confirmed.filter((b) => new Date(b.start_time).getTime() <= now && new Date(b.end_time).getTime() > now).map((b) => b.resource_id),
  );
  const freeCount = resources.filter((r) => r.status === "available" && !busyResourceIds.has(r.id)).length;

  // Usage per resource
  const usageMap = new Map<string, number>();
  confirmed.forEach((b) => usageMap.set(b.resource_id, (usageMap.get(b.resource_id) ?? 0) + 1));
  const usageData = resources
    .map((r) => ({ name: r.name.length > 14 ? r.name.slice(0, 12) + "…" : r.name, bookings: usageMap.get(r.id) ?? 0 }))
    .sort((a, b) => b.bookings - a.bookings)
    .slice(0, 8);

  // Detailed usage: hours booked (all time) + hours booked in last 7 days for utilization %
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const hoursMap = new Map<string, number>();
  const weekHoursMap = new Map<string, number>();
  confirmed.forEach((b) => {
    const s = new Date(b.start_time).getTime();
    const e = new Date(b.end_time).getTime();
    const dur = Math.max(0, (e - s) / 3600000);
    hoursMap.set(b.resource_id, (hoursMap.get(b.resource_id) ?? 0) + dur);
    const overlapStart = Math.max(s, weekAgo);
    const overlapEnd = Math.min(e, now);
    if (overlapEnd > overlapStart) {
      weekHoursMap.set(b.resource_id, (weekHoursMap.get(b.resource_id) ?? 0) + (overlapEnd - overlapStart) / 3600000);
    }
  });
  const WEEK_AVAILABLE_HOURS = 7 * 12; // 12 bookable hours/day (6:00–18:00)
  const usageRows = resources
    .map((r) => {
      const totalHours = hoursMap.get(r.id) ?? 0;
      const weekHours = weekHoursMap.get(r.id) ?? 0;
      return {
        id: r.id,
        name: r.name,
        type: r.type,
        bookings: usageMap.get(r.id) ?? 0,
        totalHours,
        weekHours,
        utilization: Math.min(100, Math.round((weekHours / WEEK_AVAILABLE_HOURS) * 100)),
        status: r.status,
      };
    })
    .sort((a, b) => b.utilization - a.utilization || b.bookings - a.bookings);

  // Peak hours
  const hours = new Array(24).fill(0);
  confirmed.forEach((b) => hours[new Date(b.start_time).getHours()]++);
  const peakData = hours.map((v, h) => ({ hour: `${h}:00`, bookings: v })).filter((_, i) => i >= 6 && i <= 22);

  // Type distribution
  const typeMap = new Map<string, number>();
  resources.forEach((r) => typeMap.set(r.type, (typeMap.get(r.type) ?? 0) + 1));
  const typeData = Array.from(typeMap.entries()).map(([name, value]) => ({ name: name.replace("_", " "), value }));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Admin Dashboard</h1>
        <p className="mt-1 text-muted-foreground">Monitor and manage resources, bookings, and analytics.</p>
      </div>

      {/* Stats */}
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <StatCard icon={Package} label="Total Resources" value={resources.length} />
        <StatCard icon={CalendarCheck} label="Total Bookings" value={bookings.length} />
        <StatCard icon={CheckCircle2} label="Free Now" value={freeCount} />
        <StatCard icon={TrendingUp} label="Utilization" value={`${resources.length ? Math.round((busyResourceIds.size / resources.length) * 100) : 0}%`} />
      </div>

      <Tabs defaultValue="analytics">
        <TabsList>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="usage">Usage</TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
          <TabsTrigger value="bookings">All Bookings</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
        </TabsList>

        <TabsContent value="analytics" className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Most Booked Resources</CardTitle></CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={usageData}>
                  <XAxis dataKey="name" fontSize={12} />
                  <YAxis fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="bookings" fill={CHART_COLORS[0]} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Peak Booking Hours</CardTitle></CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={peakData}>
                  <XAxis dataKey="hour" fontSize={11} />
                  <YAxis fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="bookings" fill={CHART_COLORS[1]} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Resources by Type</CardTitle></CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={typeData} dataKey="value" nameKey="name" outerRadius={100} label>
                    {typeData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Pie>
                  <Legend />
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="usage" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5" /> Resource Usage</CardTitle>
              <CardDescription>Bookings, hours booked, and 7-day utilization (based on a 12-hour bookable day).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {usageRows.length === 0 && <div className="py-6 text-center text-muted-foreground">No resources yet.</div>}
              {usageRows.map((r) => (
                <div key={r.id} className="rounded-lg border p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-muted-foreground capitalize">{r.type.replace("_", " ")}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-sm">
                      <div><span className="font-semibold">{r.bookings}</span> <span className="text-muted-foreground">bookings</span></div>
                      <div><span className="font-semibold">{r.totalHours.toFixed(1)}h</span> <span className="text-muted-foreground">total</span></div>
                      <div><span className="font-semibold">{r.weekHours.toFixed(1)}h</span> <span className="text-muted-foreground">this week</span></div>
                      <Badge variant={r.utilization >= 70 ? "default" : r.utilization >= 30 ? "secondary" : "outline"}>{r.utilization}%</Badge>
                    </div>
                  </div>
                  <Progress value={r.utilization} className="h-2" />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="resources" className="mt-4">
          <ResourcesManager resources={resources} onChange={() => qc.invalidateQueries({ queryKey: ["admin-resources"] })} />
        </TabsContent>

        <TabsContent value="bookings" className="mt-4">
          <AllBookings bookings={bookings} onChange={() => qc.invalidateQueries({ queryKey: ["admin-bookings"] })} />
        </TabsContent>

        <TabsContent value="users" className="mt-4">
          <UsersManager currentAdminId={adminUserId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 py-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg text-primary-foreground" style={{ background: "var(--gradient-brand)" }}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-2xl font-bold">{value}</div>
          <div className="text-xs text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function ResourcesManager({ resources, onChange }: { resources: Resource[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const schema = z.object({
      name: z.string().trim().min(1).max(120),
      type: z.enum(["classroom", "lab", "seminar_hall", "equipment", "sports", "other"]),
      location: z.string().trim().max(200).optional(),
      capacity: z.string().optional(),
      description: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse({
      name: fd.get("name"),
      type: fd.get("type"),
      location: fd.get("location") || undefined,
      capacity: fd.get("capacity") || undefined,
      description: fd.get("description") || undefined,
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    const { error } = await supabase.from("resources").insert({
      name: parsed.data.name,
      type: parsed.data.type,
      location: parsed.data.location ?? null,
      capacity: parsed.data.capacity ? parseInt(parsed.data.capacity) : null,
      description: parsed.data.description ?? null,
    });
    if (error) return toast.error(error.message);
    toast.success("Resource added");
    setOpen(false);
    onChange();
  };

  const del = async (id: string) => {
    if (!confirm("Delete this resource? All its bookings will be removed.")) return;
    const { error } = await supabase.from("resources").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    onChange();
  };

  const setStatus = async (id: string, status: "available" | "maintenance" | "inactive") => {
    const { error } = await supabase.from("resources").update({ status }).eq("id", id);
    if (error) return toast.error(error.message);
    onChange();
  };

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-1 h-4 w-4" /> Add resource</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New resource</DialogTitle></DialogHeader>
            <form onSubmit={add} className="space-y-3">
              <div><Label htmlFor="name">Name</Label><Input id="name" name="name" required maxLength={120} /></div>
              <div>
                <Label htmlFor="type">Type</Label>
                <Select name="type" defaultValue="classroom">
                  <SelectTrigger id="type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="classroom">Classroom</SelectItem>
                    <SelectItem value="lab">Lab</SelectItem>
                    <SelectItem value="seminar_hall">Seminar Hall</SelectItem>
                    <SelectItem value="equipment">Equipment</SelectItem>
                    <SelectItem value="sports">Sports</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label htmlFor="location">Location</Label><Input id="location" name="location" maxLength={200} /></div>
              <div><Label htmlFor="capacity">Capacity</Label><Input id="capacity" name="capacity" type="number" min={1} /></div>
              <div><Label htmlFor="description">Description</Label><Textarea id="description" name="description" maxLength={500} /></div>
              <DialogFooter><Button type="submit" className="w-full">Create</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="grid gap-3">
        {resources.map((r) => (
          <Card key={r.id}>
            <CardContent className="flex flex-wrap items-center gap-3 py-4">
              <div className="flex-1">
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">{r.type.replace("_", " ")} · {r.location ?? "—"} · cap {r.capacity ?? "n/a"}</div>
              </div>
              <Select value={r.status} onValueChange={(v) => setStatus(r.id, v as "available" | "maintenance" | "inactive")}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="available">Available</SelectItem>
                  <SelectItem value="maintenance">Maintenance</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
              <Button size="sm" variant="destructive" onClick={() => del(r.id)}><Trash2 className="h-4 w-4" /></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function AllBookings({ bookings, onChange }: { bookings: Booking[]; onChange: () => void }) {
  const cancel = async (id: string) => {
    const { error } = await supabase.from("bookings").update({ status: "cancelled" }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Cancelled");
    onChange();
  };
  return (
    <div className="grid gap-2">
      {bookings.length === 0 && <Card><CardContent className="py-8 text-center text-muted-foreground">No bookings yet.</CardContent></Card>}
      {bookings.map((b) => (
        <Card key={b.id}>
          <CardContent className="flex flex-wrap items-center gap-3 py-4 text-sm">
            <div className="flex-1">
              <div className="font-medium">{b.resources?.name}</div>
              <div className="text-xs text-muted-foreground">
                {b.profiles?.full_name ?? "User"} · {new Date(b.start_time).toLocaleString()} → {new Date(b.end_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </div>
              {b.purpose && <div className="mt-1 italic text-muted-foreground">"{b.purpose}"</div>}
            </div>
            <Badge variant={b.status === "confirmed" ? "default" : "secondary"}>{b.status}</Badge>
            {b.status === "confirmed" && (
              <Button size="sm" variant="outline" onClick={() => cancel(b.id)}><X className="h-4 w-4" /></Button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

type UserRow = { id: string; full_name: string | null; department: string | null; roles: string[]; bookingCount: number };
const ROLE_OPTIONS = ["student", "faculty", "staff", "admin"] as const;
type RoleOption = (typeof ROLE_OPTIONS)[number];

function UsersManager({ currentAdminId }: { currentAdminId: string }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const [{ data: profiles, error: pErr }, { data: roles, error: rErr }, { data: bookings, error: bErr }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, department").order("full_name"),
        supabase.from("user_roles").select("user_id, role"),
        supabase.from("bookings").select("user_id"),
      ]);
      if (pErr) throw pErr;
      if (rErr) throw rErr;
      if (bErr) throw bErr;
      const roleMap = new Map<string, string[]>();
      (roles ?? []).forEach((r: { user_id: string; role: string }) => {
        const list = roleMap.get(r.user_id) ?? [];
        list.push(r.role);
        roleMap.set(r.user_id, list);
      });
      const countMap = new Map<string, number>();
      (bookings ?? []).forEach((b: { user_id: string }) => countMap.set(b.user_id, (countMap.get(b.user_id) ?? 0) + 1));
      return (profiles ?? []).map((p) => ({
        id: p.id,
        full_name: p.full_name,
        department: p.department,
        roles: roleMap.get(p.id) ?? [],
        bookingCount: countMap.get(p.id) ?? 0,
      })) as UserRow[];
    },
  });

  const setPrimaryRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: RoleOption }) => {
      const { error: dErr } = await supabase.from("user_roles").delete().eq("user_id", userId);
      if (dErr) throw dErr;
      const { error: iErr } = await supabase.from("user_roles").insert({ user_id: userId, role });
      if (iErr) throw iErr;
    },
    onSuccess: () => {
      toast.success("Role updated");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleAdmin = useMutation({
    mutationFn: async ({ userId, makeAdmin }: { userId: string; makeAdmin: boolean }) => {
      if (makeAdmin) {
        const { error } = await supabase.from("user_roles").insert({ user_id: userId, role: "admin" });
        if (error && !error.message.includes("duplicate")) throw error;
      } else {
        const { error } = await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", "admin");
        if (error) throw error;
      }
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.makeAdmin ? "Admin granted" : "Admin revoked");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (u.full_name ?? "").toLowerCase().includes(q) || (u.department ?? "").toLowerCase().includes(q);
  });

  const adminCount = users.filter((u) => u.roles.includes("admin")).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><UsersIcon className="h-5 w-5" /> Users & Roles</CardTitle>
        <CardDescription>
          {users.length} user{users.length === 1 ? "" : "s"} · {adminCount} admin{adminCount === 1 ? "" : "s"}. Change a user's primary role or grant admin access.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input placeholder="Search by name or department…" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
        {isLoading && <div className="py-6 text-center text-muted-foreground">Loading users…</div>}
        {!isLoading && filtered.length === 0 && <div className="py-6 text-center text-muted-foreground">No users found.</div>}
        {filtered.map((u) => {
          const isSelf = u.id === currentAdminId;
          const isAdmin = u.roles.includes("admin");
          const primary = (u.roles.find((r) => r !== "admin") ?? u.roles[0] ?? "student") as RoleOption;
          return (
            <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
              <div className="flex-1 min-w-[180px]">
                <div className="flex items-center gap-2 font-medium">
                  {u.full_name ?? "Unnamed user"}
                  {isSelf && <Badge variant="outline" className="text-xs">You</Badge>}
                </div>
                <div className="text-xs text-muted-foreground">
                  {u.department ?? "No department"} · {u.bookingCount} booking{u.bookingCount === 1 ? "" : "s"}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {u.roles.length === 0 && <Badge variant="outline">no role</Badge>}
                  {u.roles.map((r) => (
                    <Badge key={r} variant={r === "admin" ? "default" : "secondary"} className="capitalize">{r}</Badge>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={primary}
                  onValueChange={(v) => setPrimaryRole.mutate({ userId: u.id, role: v as RoleOption })}
                >
                  <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLE_OPTIONS.filter((r) => r !== "admin").map((r) => (
                      <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant={isAdmin ? "destructive" : "default"}
                  disabled={isSelf && isAdmin}
                  title={isSelf && isAdmin ? "You cannot revoke your own admin role" : undefined}
                  onClick={() => toggleAdmin.mutate({ userId: u.id, makeAdmin: !isAdmin })}
                >
                  <ShieldCheck className="mr-1 h-4 w-4" />
                  {isAdmin ? "Revoke admin" : "Make admin"}
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}