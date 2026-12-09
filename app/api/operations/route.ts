import { NextResponse } from "next/server";
import { getOperationalSources, type SourceRun } from "../../intelligence-operations";
import { latestSourceRuns, persistenceConfigured, saveSourceRuns } from "../../intelligence-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function checkSource(sourceId: string, url: string): Promise<SourceRun> {
  if (!url) return { sourceId, status: "blocked", checkedAt: new Date().toISOString(), httpStatus: null, durationMs: 0, detail: "Controlled source requires an approved storage connector." };
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: controller.signal,
      headers: { "User-Agent": "MarketIntelligenceSourceHealth/1.0" },
    });
    await response.body?.cancel();
    const healthy = response.ok;
    return {
      sourceId,
      status: healthy ? "healthy" : response.status === 401 || response.status === 403 ? "blocked" : "degraded",
      checkedAt: new Date().toISOString(),
      httpStatus: response.status,
      durationMs: Date.now() - started,
      detail: healthy ? "Source responded successfully." : `Source returned HTTP ${response.status}.`,
    };
  } catch (error) {
    return {
      sourceId,
      status: "degraded",
      checkedAt: new Date().toISOString(),
      httpStatus: null,
      durationMs: Date.now() - started,
      detail: error instanceof Error && error.name === "AbortError" ? "Source check timed out." : "Source could not be reached.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET() {
  const sources = getOperationalSources();
  const storedRuns = await latestSourceRuns().catch(() => []);
  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    persistence: persistenceConfigured() ? "database" : "not-configured",
    sources,
    runs: storedRuns,
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { sourceId?: string; scope?: "all" | "priority"; domain?: string };
  const allSources = getOperationalSources();
  const domainSources = body.domain ? allSources.filter((source) => source.domain === body.domain) : allSources;
  const selected = body.sourceId
    ? allSources.filter((source) => source.id === body.sourceId)
    : body.scope === "all"
      ? domainSources
      : domainSources.filter((source) => source.status === "Live" || source.status === "Ready" || source.sourceGroup === "Publication").slice(0, 24);
  if (!selected.length) return NextResponse.json({ error: "No matching sources." }, { status: 400 });

  const runs: SourceRun[] = [];
  for (let index = 0; index < selected.length; index += 8) {
    runs.push(...await Promise.all(selected.slice(index, index + 8).map((source) => checkSource(source.id, source.url))));
  }
  await saveSourceRuns(runs).catch(() => undefined);
  return NextResponse.json({
    refreshedAt: new Date().toISOString(),
    persistence: persistenceConfigured() ? "database" : "not-configured",
    sources: selected.map(({ id, name, domain }) => ({ id, name, domain })),
    runs,
  });
}
