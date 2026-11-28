export type InstitutionSeed = {
  name: string;
  type: 'university' | 'research_institute' | 'company' | 'ngo' | 'government';
  country: string;
  city: string;
  website: string;
  description: string;
};

export const institutions: InstitutionSeed[] = [
  // Universities & Research Institutes
  {
    name: "Indian Institute of Technology Delhi",
    type: "university",
    country: "India",
    city: "New Delhi",
    website: "https://www.iitd.ac.in",
    description: "Premier technical university known for research in engineering, technology, and sciences."
  },
  {
    name: "University of Cape Town",
    type: "university",
    country: "South Africa",
    city: "Cape Town",
    website: "https://www.uct.ac.za",
    description: "Africa's leading research university with strong programmes in public health, engineering, and social sciences."
  },
  {
    name: "National University of Singapore",
    type: "university",
    country: "Singapore",
    city: "Singapore",
    website: "https://www.nus.edu.sg",
    description: "Top-ranked Asian university excelling in computing, smart cities, and biomedical research."
  },
  {
    name: "BRAC University",
    type: "university",
    country: "Bangladesh",
    city: "Dhaka",
    website: "https://www.bracu.ac.bd",
    description: "Research-active university affiliated with BRAC, focused on development economics and public health."
  },
  {
    name: "International Water Management Institute",
    type: "research_institute",
    country: "Sri Lanka",
    city: "Colombo",
    website: "https://www.iwmi.cgiar.org",
    description: "Global research organization working on sustainable use of water and land resources."
  },
  {
    name: "Centre for Science and Environment",
    type: "research_institute",
    country: "India",
    city: "New Delhi",
    website: "https://www.cseindia.org",
    description: "Independent public interest research and advocacy organization on environment and development."
  },
  {
    name: "Lagos Business School",
    type: "university",
    country: "Nigeria",
    city: "Lagos",
    website: "https://www.lbs.edu.ng",
    description: "Pan-African management institution with research on African business, innovation, and sustainability."
  },
  {
    name: "Pontificia Universidad Católica de Chile",
    type: "university",
    country: "Chile",
    city: "Santiago",
    website: "https://www.uc.cl",
    description: "Leading research university in Latin America with strong programmes in engineering and social policy."
  },
  // Companies
  {
    name: "Sprinklr Agritech Solutions",
    type: "company",
    country: "India",
    city: "Pune",
    website: "https://www.sprinklragri.example.com",
    description: "AgriTech company building precision-irrigation and soil-sensing tools for smallholder farmers across South Asia."
  },
  {
    name: "Volta Grid Technologies",
    type: "company",
    country: "Kenya",
    city: "Nairobi",
    website: "https://www.voltagrid.example.com",
    description: "Mini-grid developer and energy storage company deploying solar microgrids for rural electrification in East Africa."
  },
  {
    name: "CivicFlow Analytics",
    type: "company",
    country: "United Kingdom",
    city: "London",
    website: "https://www.civicflow.example.com",
    description: "Urban-data analytics firm working with city governments to optimise public transport and waste collection routes."
  },
  {
    name: "HealthBridge Technologies",
    type: "company",
    country: "Ghana",
    city: "Accra",
    website: "https://www.healthbridge.example.com",
    description: "Digital-health company connecting rural health workers with diagnostic tools and electronic health records."
  },
  {
    name: "Kinara Microfinance",
    type: "company",
    country: "India",
    city: "Bengaluru",
    website: "https://www.kinaramfi.example.com",
    description: "Microfinance institution providing collateral-free working-capital loans to micro and small enterprises."
  },
  // NGOs & Government
  {
    name: "Gram Vikas Trust",
    type: "ngo",
    country: "India",
    city: "Bhubaneswar",
    website: "https://www.gramvikas.org",
    description: "NGO working on rural water, sanitation, and habitat development in tribal and remote communities across Odisha."
  },
  {
    name: "National Disaster Management Authority of India",
    type: "government",
    country: "India",
    city: "New Delhi",
    website: "https://ndma.gov.in",
    description: "Apex national body for disaster risk reduction, preparedness, and response coordination."
  }
];
