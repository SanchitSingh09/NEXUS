import { researcherProfiles } from "./researcher-profiles";

export type PublicationSeed = {
  researcherEmail: string;
  title: string;
  abstract: string;
  year: number;
  venue: string;
  url: string;
  doi: string;
  keywords: string[];
};

const VENUES = [
  "Water Resources Research",
  "The Lancet Global Health",
  "Transportation Research Part A",
  "Remote Sensing of Environment",
  "Renewable and Sustainable Energy Reviews",
  "World Development",
  "Journal of Cleaner Production",
  "Environmental Science & Technology",
  "IEEE Transactions on Sustainable Computing",
  "Agricultural Systems",
  "International Journal of Disaster Risk Reduction",
  "Computers & Education",
  "Energy Policy",
  "BMJ Global Health",
  "Sustainable Cities and Society",
];

const TOPIC_LIBRARY: Record<string, { titleTemplates: string[]; methods: string[]; findings: string[] }> = {
  "Groundwater Hydrology": {
    titleTemplates: [
      "Low-Cost Ultrasonic Piezometer Telemetry for Community Aquifer Management",
      "Managed Aquifer Recharge Dynamics in Semi-Arid Alluvial Basins",
      "Quantifying Seasonal Pumping Stress Using Participatory Well Logs",
    ],
    methods: [
      "We deployed solar-powered ultrasonic water-level loggers across 42 village observation wells and calibrated lumped hydrological balance models against daily rainfall and extraction logs.",
      "Using three years of coupled surface-subsurface finite-element simulations and tracer tests, we evaluated infiltration rates across peri-urban spreading basins.",
      "Combining participatory community well-monitoring datasets with GRACE satellite anomalies, we reconstructed multi-year storage deficits across fractured hard-rock aquifers.",
    ],
    findings: [
      "Results show that sharing weekly aquifer-storage bulletins with water-user committees reduced dry-season borewell failures by 26% and improved equitable rabi crop planning without requiring centralised metering infrastructure.",
      "Findings demonstrate that seasonal recharge trenches capture 1.3 million cubic metres of monsoon runoff while maintaining microbial safety indicators well below national drinking-water thresholds.",
      "The framework provides district water boards with an actionable early-warning index for over-exploited blocks, supporting transparent seasonal pumping advisories.",
    ],
  },
  "Maternal Health": {
    titleTemplates: [
      "Offline Mobile Decision Support for Community Maternal Triage",
      "Reducing Postpartum Haemorrhage Referral Delays in Rural Clinics",
      "Supervision Models for Frontline Midwives in Resource-Constrained Districts",
    ],
    methods: [
      "We conducted a cluster-randomised implementation trial across 24 primary health facilities, pairing offline-capable tablet partographs with structured peer-supervision checklists.",
      "Using mixed-methods time-motion audits and clinical record reviews across 1,400 deliveries, we traced referral bottlenecks between peripheral health posts and district hospitals.",
      "Through longitudinal qualitative interviews and routine health-information-system telemetry, we evaluated SMS-fallback emergency transport coordination in low-connectivity wards.",
    ],
    findings: [
      "Intervention clinics achieved a 34% reduction in median referral-to-theatre times for obstetric emergencies and significantly higher completeness of vital-sign monitoring.",
      "Results highlight that standardised blood-loss estimation mats combined with pre-arrival hospital alerts cut severe maternal morbidity while remaining feasible on 2G mobile networks.",
      "Policy implications underscore pairing digital checklists with reliable solar lighting and dedicated ambulance fuel budgets at peripheral facilities.",
    ],
  },
  "Urban Mobility": {
    titleTemplates: [
      "Smart-Card Telemetry for Measuring Peripheral Bus Equity",
      "Integrating Informal Paratransit Feeds into Municipal GTFS Networks",
      "Night-Shift Commuter Access and Feeder Route Optimisation",
    ],
    methods: [
      "Analysing 14 million anonymised transit smart-card transactions alongside household travel surveys, we computed door-to-door accessibility indices across outer-ring wards.",
      "We collaborated with informal minibus associations to collect smartphone GPS traces along 38 unmapped corridors and convert them into validated GTFS feeds.",
      "Using multi-objective vehicle-routing heuristics under fleet-size constraints, we redesigned early-morning and late-evening feeder headways.",
    ],
    findings: [
      "Reallocating 12% of off-peak trunk capacity to peripheral feeder loops reduced average transfer wait times by 11 minutes for low-income shift workers.",
      "Findings show that co-designing GTFS data collection with driver unions builds trust and unlocks multimodal trip planning without threatening operator livelihoods.",
      "The resulting equity metrics offer municipal transit authorities a transparent benchmark for annual subsidy allocation.",
    ],
  },
};

function buildAbstract(researcherName: string, areas: string[], department: string, idx: number): string {
  const primary = areas[0] || "Societal Systems";
  const secondary = areas[1] || "Community Resilience";
  const preset = TOPIC_LIBRARY[primary];
  if (preset) {
    const m = preset.methods[idx % preset.methods.length];
    const f = preset.findings[idx % preset.findings.length];
    return `Addressing persistent operational gaps in ${primary.toLowerCase()} and ${secondary.toLowerCase()}, this study from ${department} investigates scalable field interventions designed for resource-constrained settings. ${m} ${f} Our empirical evaluation validates both technical reliability and institutional adoption pathways, offering practitioners and municipal partners concrete cost-effectiveness benchmarks for broader regional deployment.`;
  }

  const angles = [
    `This empirical study examines practical bottlenecks in ${primary.toLowerCase()} across underserved regions, integrating field telemetry with institutional co-design in ${department}.`,
    `Focusing on equitable delivery in ${primary.toLowerCase()} and ${secondary.toLowerCase()}, this paper presents a multi-site evaluation conducted in partnership with local public agencies.`,
    `To bridge the gap between laboratory prototypes and field deployment in ${primary.toLowerCase()}, we evaluate an open-standards workflow tailored for low-infrastructure environments.`,
  ];
  const methods = [
    `We combined longitudinal field measurements across 18 partner sites with structured stakeholder workshops and cost-effectiveness modelling over a 16-month observation window.`,
    `Using a mixed-methods quasi-experimental design, we analysed operational performance logs, user adoption barriers, and lifecycle maintenance costs under real-world operating conditions.`,
    `Drawing on high-resolution spatial datasets and participatory field audits, we benchmarked our intervention against existing municipal baselines across three diverse geographies.`,
  ];
  const outcomes = [
    `Results demonstrate statistically significant gains in service reliability, local operator retention, and unit cost reduction compared with status-quo approaches. The findings provide actionable implementation guidelines for university-industry consortia and local government bodies seeking durable, community-owned impact.`,
    `Observed outcomes confirm a 25% to 40% improvement in target delivery metrics while maintaining affordability for low-income end users. We conclude with open-source technical specifications and governance recommendations for scaling across comparable regions.`,
    `Validation trials show strong robustness under intermittent connectivity and budget constraints, establishing a replicable blueprint for researchers and field practitioners working in ${secondary.toLowerCase()}.`,
  ];

  return `${angles[idx % 3]} ${methods[(idx + 1) % 3]} ${outcomes[(idx + 2) % 3]}`;
}

function buildTitle(areas: string[], idx: number): string {
  const primary = areas[0] || "Applied Systems";
  const secondary = areas[1] || "Field Resilience";
  const preset = TOPIC_LIBRARY[primary];
  if (preset) return preset.titleTemplates[idx % preset.titleTemplates.length];

  const templates = [
    `Field-Validated Frameworks for ${primary} in Resource-Constrained Communities`,
    `Co-Designing Scalable ${secondary} Interventions: Evidence from Multi-Site Trials`,
    `Evaluating Cost-Effectiveness and Adoption Barriers in ${primary} Systems`,
  ];
  return templates[idx % templates.length];
}

export const publications: PublicationSeed[] = researcherProfiles.flatMap((profile, rIdx) =>
  [0, 1, 2].map((pIdx) => {
    const year = 2022 + ((rIdx + pIdx) % 4); // 2022-2025
    const venue = VENUES[(rIdx * 3 + pIdx) % VENUES.length];
    const title = buildTitle(profile.researchAreas, pIdx);
    const abstract = buildAbstract(profile.userEmail, profile.researchAreas, profile.department, pIdx);
    const doiSuffix = `${1000 + rIdx * 10 + pIdx}`;
    return {
      researcherEmail: profile.userEmail,
      title,
      abstract,
      year,
      venue,
      url: `https://doi.org/10.1016/j.nexus.${year}.${doiSuffix}`,
      doi: `10.1016/j.nexus.${year}.${doiSuffix}`,
      keywords: [
        ...profile.researchAreas.slice(0, 2),
        ...profile.skills.slice(0, 2).map((s) => s.name),
      ],
    };
  })
);
