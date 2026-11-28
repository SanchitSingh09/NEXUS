"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Compass,
  Network,
  Building2,
  SearchCode,
  FileText,
  Sparkles,
  Users,
  CheckCircle2,
  Globe2,
  GraduationCap,
  Briefcase,
  Lightbulb,
  Landmark,
  ShieldCheck,
  Calendar,
} from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseDomain, localiseUrgency } from "@/lib/i18n/domain-labels";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { StateView, StatusBadge } from "@/components/ui/GlassPrimitives";
import { HeroNetworkDiagram } from "@/components/landing/HeroNetworkDiagram";
import { SemanticNetworkExplorer } from "@/components/landing/SemanticNetworkExplorer";

type DomainItem = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  _count?: { problems: number };
};

type ProblemItem = {
  id: string;
  title: string;
  description: string;
  geography?: string | null;
  urgency: string;
  status: string;
  createdAt?: string;
  domain?: { slug: string; name: string; icon?: string | null } | null;
};

const PROBLEM_CARDS = [
  {
    title: "Fragmented Problem Discovery",
    body: "Societal challenges are often scattered across communities, organisations, reports, and disconnected platforms.",
    icon: Compass,
  },
  {
    title: "Disconnected Research Ecosystems",
    body: "Relevant research and academic expertise can be difficult to discover outside established institutional networks.",
    icon: GraduationCap,
  },
  {
    title: "Industry–Academia Gap",
    body: "Businesses, researchers, and communities often struggle to identify opportunities for meaningful collaboration.",
    icon: Building2,
  },
  {
    title: "Limited Knowledge Discovery",
    body: "Traditional keyword-based discovery may fail to identify relevant expertise when different stakeholders use different terminology.",
    icon: SearchCode,
  },
];

const APPROACH_STAGES = [
  {
    step: "01",
    title: "Submit Real-World Challenges",
    body: "Individuals, communities, organisations, and institutions contribute societal problems requiring attention, research, or technical expertise.",
    icon: FileText,
  },
  {
    step: "02",
    title: "Intelligent Analysis",
    body: "The platform analyses challenge descriptions using semantic analysis to identify core concepts, domains, context, and required skills.",
    icon: Sparkles,
  },
  {
    step: "03",
    title: "Knowledge Discovery & Matching",
    body: "Knowledge indexing surfaces potentially relevant academic researchers, publications, research institutions, industry professionals, and domain experts.",
    icon: Network,
  },
  {
    step: "04",
    title: "Collaboration & Potential Impact",
    body: "Relevant stakeholders review evidence-backed matches, exchange knowledge, and explore opportunities to co-develop practical solutions.",
    icon: Users,
  },
];

const STAKEHOLDERS = [
  {
    title: "Communities & Problem Contributors",
    subtitle: "Individuals, NGOs, municipalities, and public organisations",
    points: [
      "Bring grounded field issues to a wider knowledge ecosystem",
      "Discover people and organisations working on related challenges",
      "Connect with relevant academic and technical expertise",
    ],
    cta: "Submit a Challenge",
    href: "/problems/new",
    icon: Users,
  },
  {
    title: "Academic Researchers & Universities",
    subtitle: "Faculty, scholars, laboratories, and research institutes",
    points: [
      "Discover real-world societal problems aligned with your research",
      "Identify applied research opportunities and field partners",
      "Build interdisciplinary collaborations across institutions",
    ],
    cta: "Explore Research Opportunities",
    href: "/researchers",
    icon: GraduationCap,
  },
  {
    title: "Industry & Organisations",
    subtitle: "Companies, R&D teams, and engineering practitioners",
    points: [
      "Discover relevant academic research and domain specialists",
      "Identify opportunities for university–industry partnerships",
      "Engage with real-world problems needing technical capabilities",
    ],
    cta: "Join as an Industry Partner",
    href: "/auth/signup",
    icon: Briefcase,
  },
  {
    title: "Domain Experts & Innovators",
    subtitle: "Independent specialists and subject-matter practitioners",
    points: [
      "Find societal challenges aligned with your practical experience",
      "Contribute specialised knowledge to multidisciplinary teams",
      "Collaborate with researchers and civic organisations",
    ],
    cta: "Explore Opportunities",
    href: "/experts",
    icon: Lightbulb,
  },
];

const DIFFERENTIATORS = [
  {
    title: "Challenge-Centred Discovery",
    traditional: "Starts with isolated researcher directories or publication lists.",
    nexus: "Starts with real-world societal problems and organises knowledge around them.",
  },
  {
    title: "Semantic Understanding",
    traditional: "Relies on exact keyword overlap, missing cross-domain terminology.",
    nexus: "Uses semantic embeddings and conceptual indexing to surface non-obvious relevance.",
  },
  {
    title: "Cross-Disciplinary Connections",
    traditional: "Keeps academia, industry, and community portals in separate silos.",
    nexus: "Connects academic researchers, industry practitioners, and field contributors together.",
  },
  {
    title: "Knowledge Indexing & Transparency",
    traditional: "Opaque recommendations without source context or evidence.",
    nexus: "Indexes publications, skills, and projects with grounded evidence explanations.",
  },
  {
    title: "Collaborative Ecosystem",
    traditional: "Ends at a static directory listing.",
    nexus: "Supports structured problem analysis, match review, and multidisciplinary team formation.",
  },
];

export default function HomePage() {
  const { t, locale } = useI18n();
  const domains = useApiQuery<DomainItem[]>("/domains?limit=8");
  const problems = useApiQuery<ProblemItem[]>("/problems?limit=6");
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  return (
    <div className="divide-y divide-slate-800/80">
      {/* SECTION 2: HERO */}
      <section className="relative bg-[radial-gradient(ellipse_at_top_left,rgba(99,102,241,0.09),transparent_58%)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-center">
            <div className="lg:col-span-7 max-w-2xl space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/90 px-3.5 py-1 text-xs font-medium text-indigo-300">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t("home.badge")}</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] xl:text-[3rem] font-bold tracking-normal text-white leading-[1.15]">
                Turning Real-World Challenges
                <br className="hidden sm:inline" /> into Collaborative Solutions.
              </h1>

              <p className="text-base sm:text-lg text-slate-200 font-medium leading-relaxed max-w-xl">
                Connecting real-world societal challenges with the people, research, and expertise capable of addressing them.
              </p>

              <p className="text-sm sm:text-[15px] text-slate-400 leading-relaxed max-w-xl">
                NEXUS Match uses semantic analysis and knowledge indexing to discover relevant research, identify expertise, and create opportunities for collaboration across universities, industries, and communities.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Link
                  href="/problems/new"
                  className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{t("home.submitChallenge")}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/problems"
                  className="inline-flex items-center justify-center h-11 px-5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {t("home.exploreChallenges")}
                </Link>
                <Link
                  href="#how-it-works"
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                >
                  <span>Discover How It Works</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <HeroNetworkDiagram />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: THE PROBLEM WE ARE ADDRESSING */}
      <section id="problem" className="bg-slate-950/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
              Why This Platform Exists
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Great Ideas Exist. The Right Connections Are Often Missing.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Communities and public institutions face urgent challenges every day, while universities and industries hold deep specialised knowledge. Yet the two rarely meet systematically.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {PROBLEM_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-3"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-indigo-300">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold text-white">{card.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">{card.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 4: OUR APPROACH — HOW IT WORKS */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-10">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            How It Works
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            One Ecosystem. From Problems to Possibilities.
          </h2>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            A structured four-stage workflow designed to surface relevant expertise and support collaboration—without making automated promises.
          </p>
        </div>

        <div className="relative">
          {/* Desktop connector line */}
          <div
            className="hidden lg:block absolute top-11 left-12 right-12 h-px bg-slate-800"
            aria-hidden="true"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 relative">
            {APPROACH_STAGES.map((stage) => {
              const Icon = stage.icon;
              return (
                <div
                  key={stage.step}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-4 relative"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-950 border border-indigo-500/40 text-indigo-300">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-500">
                      STAGE {stage.step}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white">{stage.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">{stage.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 5: INTELLIGENT MATCHING — CORE TECHNOLOGY */}
      <section id="technology" className="bg-slate-950/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
                Semantic Analysis &amp; Knowledge Indexing
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Beyond Keywords. Discover Connections Through Meaning.
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Traditional keyword search misses valuable expertise when communities and researchers describe the same issue using different vocabulary.
              </p>
              <p className="text-sm text-slate-400 leading-relaxed">
                For example, a challenge describing urban flooding can relate conceptually to hydrology, climate resilience, urban infrastructure, geographic information systems, environmental engineering, and smart cities.
              </p>
              <div className="pt-2">
                <Link
                  href="/ai-transparency"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-300 hover:text-indigo-200"
                >
                  Read how matching &amp; verification work
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <SemanticNetworkExplorer />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: WHO IS THIS PLATFORM FOR? */}
      <section id="stakeholders" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-10">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            Stakeholders
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            An Open Ecosystem for Every Problem Solver.
          </h2>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Built around the communities that experience challenges and the researchers, institutions, and practitioners equipped to investigate them.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {STAKEHOLDERS.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.title}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-indigo-300">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-white">{s.title}</h3>
                      <p className="text-xs text-slate-400">{s.subtitle}</p>
                    </div>
                  </div>
                  <ul className="space-y-2 pt-1">
                    {s.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2 text-sm text-slate-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <Link
                    href={s.href}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-300 hover:text-indigo-200"
                  >
                    {s.cta}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 7: EXPLORE SOCIETAL CHALLENGES (REAL DATABASE DATA) */}
      <section id="challenges" className="bg-slate-950/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
                Live Platform Submissions
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Explore the Challenges That Need Attention.
              </h2>
              <p className="text-sm text-slate-300">
                Real challenges retrieved directly from the platform database across supported domains.
              </p>
            </div>
            <Link
              href="/problems"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-300 hover:text-indigo-200 shrink-0"
            >
              Explore All Challenges
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          {/* Domain tags from real database */}
          {domains.data && domains.data.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="Active challenge domains">
              {domains.data.map((d) => (
                <Link
                  key={d.id}
                  href={`/domains/${d.slug}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/80 hover:border-indigo-500/40 text-xs text-slate-300 hover:text-white transition-colors"
                >
                  <span aria-hidden="true">{d.icon || "🌐"}</span>
                  <span>{localiseDomain(d.slug, d.name, t)}</span>
                </Link>
              ))}
            </div>
          )}

          <StateView
            loading={problems.loading}
            error={problems.error}
            data={problems.data}
            isEmpty={problems.data?.length === 0}
            onRetry={problems.refetch}
            emptyTitle="Welcoming New Societal Challenges"
            emptyDescription="No public challenges are currently listed. Submit a grounded challenge to connect with researchers and domain experts."
            emptyAction={
              <Link
                href="/problems/new"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
              >
                {t("home.submitChallenge")}
              </Link>
            }
            skeletonCount={3}
          >
            {(items) => (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {items.map((p) => (
                  <article
                    key={p.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 flex flex-col justify-between hover:border-slate-700 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          label={localiseUrgency(p.urgency, t)}
                          variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                        />
                        {p.domain && (
                          <span className="text-xs text-indigo-300 font-medium truncate">
                            {localiseDomain(p.domain.slug, p.domain.name, t)}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-semibold text-white line-clamp-2">
                        {p.title}
                      </h3>

                      <div>
                        <p className="text-sm text-slate-300 line-clamp-3 leading-relaxed">
                          {p.description}
                        </p>
                        {isIndic && (
                          <TranslationToggle
                            originalText={p.description}
                            targetLocale={indicLocale}
                            variant="compact"
                            className="mt-1.5"
                          />
                        )}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-400">
                      <div className="flex items-center gap-3 min-w-0">
                        {p.geography && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Globe2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{p.geography}</span>
                          </span>
                        )}
                        {p.createdAt && (
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                            {new Date(p.createdAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/problems/${p.id}`}
                        className="text-indigo-300 hover:text-indigo-200 font-medium shrink-0"
                      >
                        View Challenge →
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </StateView>
        </div>
      </section>

      {/* SECTION 8: COLLABORATION & PARTNERSHIPS */}
      <section id="collaboration" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
              Cross-Sector Ecosystem
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Connecting Knowledge with Real-World Action.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Complex societal challenges rarely fit inside a single discipline or organisation. They require academic depth, operational engineering, local context, and institutional coordination.
            </p>
            <blockquote className="border-l-2 border-indigo-500 pl-4 text-sm font-medium text-slate-200">
              The most meaningful solutions can emerge when different forms of expertise work together.
            </blockquote>
          </div>

          <div className="lg:col-span-7">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {[
                { label: "Universities", role: "Faculty & student research groups", icon: GraduationCap },
                { label: "Research Institutions", role: "Domain laboratories & literature", icon: SearchCode },
                { label: "Industry Partners", role: "Engineering & deployment capacity", icon: Briefcase },
                { label: "Communities & NGOs", role: "Lived context & field priorities", icon: Users },
                { label: "Public Sector", role: "Municipal & civic infrastructure", icon: Landmark },
                { label: "Independent Experts", role: "Specialised technical advisory", icon: Lightbulb },
              ].map((actor) => {
                const Icon = actor.icon;
                return (
                  <div
                    key={actor.label}
                    className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2"
                  >
                    <Icon className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-white">{actor.label}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{actor.role}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 9: WHY THIS PLATFORM IS DIFFERENT */}
      <section id="why-nexus" className="bg-slate-950/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-8">
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
              Platform Architecture
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Built to Connect Problems with Relevant Knowledge.
            </h2>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
            <div className="hidden md:grid md:grid-cols-12 border-b border-slate-800 bg-slate-900/90 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <div className="col-span-3">Dimension</div>
              <div className="col-span-4">Conventional Portals</div>
              <div className="col-span-5 text-indigo-300">NEXUS Match Approach</div>
            </div>
            <div className="divide-y divide-slate-800">
              {DIFFERENTIATORS.map((row) => (
                <div key={row.title} className="grid grid-cols-1 md:grid-cols-12 gap-3 px-6 py-4 text-sm">
                  <div className="md:col-span-3 font-semibold text-white">{row.title}</div>
                  <div className="md:col-span-4 text-slate-400">{row.traditional}</div>
                  <div className="md:col-span-5 text-slate-200">{row.nexus}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 10: CLOSING CALL TO ACTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 px-6 py-12 sm:px-12 text-center space-y-6">
          <h2 className="text-2xl sm:text-4xl font-bold text-white tracking-tight max-w-2xl mx-auto">
            Every Meaningful Solution Begins with a Problem Worth Solving.
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Bring forward a challenge, discover relevant expertise, and become part of a collaborative ecosystem working towards real-world impact.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Link
              href="/problems/new"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
            >
              {t("home.submitChallenge")}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/auth/signup"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-700 bg-slate-950/80 hover:bg-slate-800 text-slate-100 text-sm font-semibold transition-colors"
            >
              Join the Ecosystem
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
