import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  BarChart3,
  Bell,
  Layers,
  Shield,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SRASP — Smart Resource Allocation & Sharing Platform" },
      {
        name: "description",
        content:
          "Real-time, conflict-free booking of classrooms, labs, halls, and equipment for colleges, universities, and organizations.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  const features = [
    { icon: Calendar, title: "Real-time Availability", desc: "See every free slot at a glance across every resource on campus." },
    { icon: CheckCircle2, title: "Zero Double-Bookings", desc: "Database-level conflict detection guarantees clean, exclusive slots." },
    { icon: Bell, title: "Smart Notifications", desc: "Instant confirmations, rejections, and reminders 30 min before use." },
    { icon: BarChart3, title: "Admin Analytics", desc: "Utilization graphs, peak-hour insights, and data-driven decisions." },
    { icon: Layers, title: "Any Resource", desc: "Labs, classrooms, halls, projectors, sports gear — all in one place." },
    { icon: Shield, title: "Role-based Access", desc: "Students, faculty, staff, and admins each get the right controls." },
  ];

  return (
    <div className="min-h-screen" style={{ background: "var(--gradient-hero)" }}>
      {/* Nav */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" className="flex items-center gap-2">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg font-bold text-primary-foreground"
            style={{ background: "var(--gradient-brand)" }}
          >
            SR
          </div>
          <span className="text-lg font-semibold text-foreground">SRASP</span>
        </Link>
        <div className="flex items-center gap-3">
          {signedIn ? (
            <Button onClick={() => navigate({ to: "/app" })}>Open App</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => navigate({ to: "/auth" })}>Sign in</Button>
              <Button onClick={() => navigate({ to: "/auth", search: { mode: "signup" } as never })}>
                Get started
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Hero */}
      <main>
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-10 text-center md:pt-20">
          <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-medium text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
            Built for colleges, universities & organizations
          </div>
          <h1 className="mx-auto max-w-3xl text-4xl font-bold leading-tight tracking-tight text-foreground md:text-6xl">
            Smart Resource Allocation &{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{ backgroundImage: "var(--gradient-brand)" }}
            >
              Sharing Platform
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
            Replace notebooks and Excel sheets with a real-time, conflict-free booking system for
            every classroom, lab, hall, and piece of equipment on campus.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button
              size="lg"
              onClick={() => navigate({ to: signedIn ? "/app" : "/auth" })}
              className="shadow-lg"
            >
              {signedIn ? "Open dashboard" : "Get started free"}
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#features">See features</a>
            </Button>
          </div>

          {/* Stats */}
          <div className="mx-auto mt-16 grid max-w-3xl grid-cols-3 gap-6">
            {[
              { k: "0", v: "Double bookings" },
              { k: "24/7", v: "Real-time access" },
              { k: "100%", v: "Transparent usage" },
            ].map((s) => (
              <div
                key={s.v}
                className="rounded-xl border border-border bg-card p-5 text-center"
                style={{ boxShadow: "var(--shadow-elevated)" }}
              >
                <div
                  className="bg-clip-text text-3xl font-bold text-transparent"
                  style={{ backgroundImage: "var(--gradient-brand)" }}
                >
                  {s.k}
                </div>
                <div className="mt-1 text-sm text-muted-foreground">{s.v}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="mb-2 text-center text-3xl font-bold text-foreground">
            Everything you need to run resources
          </h2>
          <p className="mb-12 text-center text-muted-foreground">
            Designed for students, faculty, staff, and administrators.
          </p>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div
                key={f.title}
                className="group rounded-2xl border border-border bg-card p-6 transition-all hover:-translate-y-1 hover:shadow-lg"
              >
                <div
                  className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg text-primary-foreground"
                  style={{ background: "var(--gradient-brand)" }}
                >
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mb-1 font-semibold text-foreground">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-4xl px-6 pb-24">
          <div
            className="rounded-3xl p-10 text-center text-primary-foreground"
            style={{ background: "var(--gradient-brand)", boxShadow: "var(--shadow-elevated)" }}
          >
            <h3 className="text-2xl font-bold md:text-3xl">Ready to modernize your campus?</h3>
            <p className="mx-auto mt-3 max-w-xl opacity-90">
              Create an account, add your resources, and let everyone book in seconds.
            </p>
            <Button
              size="lg"
              variant="secondary"
              className="mt-6"
              onClick={() => navigate({ to: signedIn ? "/app" : "/auth" })}
            >
              {signedIn ? "Open dashboard" : "Sign up now"}
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} SRASP · Smart Resource Allocation & Sharing Platform
      </footer>
    </div>
  );
}