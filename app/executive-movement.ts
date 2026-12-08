import { competitors } from "./competitor-data";
import { deepCompetitorIntelligence } from "./competitor-intelligence";
import { corporateEvents } from "./corporate-data";

export type ExecutiveWindowDays = 30 | 60 | 180;

export type MovementCategory =
  | "Platform & product"
  | "Feature & module"
  | "AI & automation"
  | "Corporate transaction"
  | "Partnership & ecosystem"
  | "Leadership & expansion"
  | "Messaging & brand"
  | "Press release";

export type ExecutiveMovement = {
  id: string;
  date: string;
  company: string;
  title: string;
  summary: string;
  category: MovementCategory;
  eventType: string;
  sourceUrl: string;
  sourceTier: "Official company" | "Official investor" | "Regulatory filing";
  materiality: "High" | "Medium";
  affectedDomains: string[];
  executiveImplication: string;
};

const categoryOrder: MovementCategory[] = [
  "Platform & product",
  "Feature & module",
  "AI & automation",
  "Corporate transaction",
  "Partnership & ecosystem",
  "Leadership & expansion",
  "Messaging & brand",
  "Press release",
];

function classifyMovement(type: string, title: string, summary: string): MovementCategory {
  const text = `${type} ${title} ${summary}`.toLowerCase();
  if (/acqui|merger|investment|divest|separation|carve.?out|ownership/.test(text)) return "Corporate transaction";
  if (/artificial intelligence|\bai\b|copilot|assistant|predictive|machine learning/.test(text)) return "AI & automation";
  if (/platform|suite|product launch|new product|launches|launched/.test(text)) return "Platform & product";
  if (/feature|module|workflow|release|integration|capabilit/.test(text)) return "Feature & module";
  if (/partner|ecosystem|alliance|marketplace/.test(text)) return "Partnership & ecosystem";
  if (/leadership|appoint|chief |ceo|president|expansion|office|region/.test(text)) return "Leadership & expansion";
  if (/rebrand|rename|messaging|positioning|campaign|identity/.test(text)) return "Messaging & brand";
  return "Press release";
}

function implication(category: MovementCategory, company: string, title: string) {
  const frames: Record<MovementCategory, string> = {
    "Platform & product": `${company} is changing the breadth or packaging of its platform; validate buyer, module, migration, and commercial implications.`,
    "Feature & module": `${company} is adding or changing workflow depth; determine availability, packaging, adoption, and competitive overlap.`,
    "AI & automation": `${company} is advancing an AI narrative or capability; separate demonstrated workflow value from announcement language.`,
    "Corporate transaction": `${company} has a material ownership or portfolio event; monitor integration, retention, investment pace, and cross-sell evidence.`,
    "Partnership & ecosystem": `${company} is extending delivery or distribution through an ecosystem move; test whether the partnership changes product reach or buyer access.`,
    "Leadership & expansion": `${company} is adding leadership or market capacity; monitor whether hiring and geographic expansion translate into a changed go-to-market motion.`,
    "Messaging & brand": `${company} is changing how it defines the category or buyer problem; compare the new language with prior snapshots and active campaigns.`,
    "Press release": `${company} published a potentially material update; confirm the underlying product, customer, or corporate change before using it competitively.`,
  };
  return `${frames[category]} Event: ${title}`;
}

export function allExecutiveMovements(): ExecutiveMovement[] {
  const transactionMovements: ExecutiveMovement[] = corporateEvents.map((event) => ({
    id: `corporate-${event.id}`,
    date: event.announcedAt,
    company: event.company,
    title: event.headline,
    summary: event.fact,
    category: classifyMovement(event.type, event.headline, event.fact),
    eventType: event.type,
    sourceUrl: event.sourceUrl,
    sourceTier: event.sourceTier,
    materiality: "High",
    affectedDomains: [event.domain],
    executiveImplication: event.boardImplication,
  }));

  const competitorMovements: ExecutiveMovement[] = Object.values(deepCompetitorIntelligence).flatMap((profile) => {
    const company = competitors.find((item) => item.id === profile.competitorId)?.name ?? profile.competitorId;
    return profile.activity.map((event, index) => {
      const category = classifyMovement(event.type, event.title, event.summary);
      return {
        id: `competitor-${profile.competitorId}-${event.date}-${index}`,
        date: event.date,
        company,
        title: event.title,
        summary: event.summary,
        category,
        eventType: event.type,
        sourceUrl: event.sourceUrl,
        sourceTier: "Official company" as const,
        materiality: (["Corporate transaction", "Platform & product", "AI & automation"] as MovementCategory[]).includes(category) ? "High" as const : "Medium" as const,
        affectedDomains: profile.domains,
        executiveImplication: implication(category, company, event.title),
      };
    });
  });

  const unique = new Map<string, ExecutiveMovement>();
  [...transactionMovements, ...competitorMovements].forEach((event) => {
    const key = `${event.company.toLowerCase()}|${event.date}|${event.title.toLowerCase()}`;
    if (!unique.has(key)) unique.set(key, event);
  });
  return [...unique.values()].sort((left, right) => right.date.localeCompare(left.date));
}

export function executiveMovementsForWindow(days: ExecutiveWindowDays, asOf = new Date()) {
  const cutoff = new Date(asOf.getTime());
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  return allExecutiveMovements().filter((event) => {
    const observed = new Date(`${event.date}T00:00:00Z`);
    return !Number.isNaN(observed.getTime()) && observed >= cutoff && observed <= asOf;
  });
}

export function groupExecutiveMovements(events: ExecutiveMovement[]) {
  return categoryOrder.map((category) => ({
    category,
    events: events.filter((event) => event.category === category),
  })).filter((group) => group.events.length);
}

export function executiveWindowLabel(days: ExecutiveWindowDays) {
  if (days === 30) return "30-Day";
  if (days === 60) return "60-Day";
  return "Six-Month";
}

export function executiveWindowPurpose(days: ExecutiveWindowDays) {
  if (days === 30) return "Immediate executive update: launches, releases, announcements, and urgent changes.";
  if (days === 60) return "Emerging pattern review: repeated messaging, feature direction, campaign momentum, and competitive response.";
  return "Strategic trajectory: platform evolution, transactions, partnerships, leadership shifts, and portfolio direction.";
}
