import { competitors } from "./competitor-data";
import { deepCompetitorIntelligence } from "./competitor-intelligence";
import { sourceRegistry, type SourceDefinition } from "./source-registry";

export type OperationalSource = SourceDefinition & {
  sourceGroup: "Government" | "Competitor" | "Publication" | "Internal";
};

function sourceId(value: string) {
  return value.toLowerCase().replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 72);
}

function competitorSources(): OperationalSource[] {
  return competitors.flatMap((competitor) => {
    const intelligence = deepCompetitorIntelligence[competitor.id];
    const surfaces = [
      { label: "Official website", url: competitor.officialUrl },
      ...competitor.monitoredSurfaces,
      ...(intelligence?.sources.map((source) => ({ label: source.label, url: source.url })) ?? []),
    ];
    return surfaces.map((surface) => ({
      id: `competitor-${competitor.id}-${sourceId(surface.url)}`,
      name: `${competitor.name} · ${surface.label}`,
      domain: "Competitors" as const,
      owner: competitor.name,
      authority: "Official company" as const,
      transport: "RSS / scan" as const,
      cadence: "Daily / weekly",
      history: "Rolling 12 months + retained snapshots",
      coverage: "Messaging, products, customers, hiring, releases, and corporate change",
      url: surface.url,
      status: "Mapped" as const,
      joinKeys: ["company_id", "canonical_url", "retrieved_at", "content_hash"],
      caveat: "Official company claims require independent corroboration before comparative use.",
      sourceGroup: "Competitor" as const,
    }));
  });
}

export function getOperationalSources(): OperationalSource[] {
  const base = sourceRegistry.map((source) => ({
    ...source,
    sourceGroup: source.authority === "Internal controlled import"
      ? "Internal" as const
      : source.authority === "Approved trade press"
        ? "Publication" as const
        : "Government" as const,
  }));
  const unique = new Map<string, OperationalSource>();
  [...base, ...competitorSources()].forEach((source) => unique.set(source.id, source));
  return [...unique.values()];
}

export type SourceRun = {
  sourceId: string;
  status: "healthy" | "degraded" | "blocked" | "not-run";
  checkedAt: string | null;
  httpStatus: number | null;
  durationMs: number | null;
  detail: string;
};

export type OperationsSnapshot = {
  generatedAt: string;
  persistence: "database" | "not-configured";
  sources: OperationalSource[];
  runs: SourceRun[];
};
