"use client";

import { Download, RefreshCw, Search, ShieldCheck, TimerReset } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { competitors } from "./competitor-data";
import { deepCompetitorIntelligence } from "./competitor-intelligence";
import { corporateEvents } from "./corporate-data";
import type { OperationsSnapshot, SourceRun } from "./intelligence-operations";

function download(name: string, content: string, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ageLabel(checkedAt: string | null) {
  if (!checkedAt) return "Never checked";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(checkedAt).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

function buildExecutiveBrief(months: 1 | 6, snapshot: OperationsSnapshot) {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const corporate = corporateEvents.filter((event) => new Date(`${event.announcedAt}T00:00:00Z`) >= cutoff);
  const competitorActivity = Object.values(deepCompetitorIntelligence).flatMap((profile) => profile.activity.map((event) => ({ ...event, competitorId: profile.competitorId }))).filter((event) => new Date(`${event.date}T00:00:00Z`) >= cutoff).sort((left, right) => right.date.localeCompare(left.date));
  const runMap = new Map(snapshot.runs.map((run) => [run.sourceId, run]));
  const healthy = snapshot.sources.filter((source) => runMap.get(source.id)?.status === "healthy").length;
  const stale = snapshot.sources.length - healthy;
  const label = months === 1 ? "30-Day" : "Six-Month";
  const corporateLines = corporate.length ? corporate.map((event) => `- ${event.announcedAt} — ${event.company}: ${event.headline}\n  - Source: ${event.sourceUrl}`).join("\n") : "- No verified corporate events fall inside this period in the current retained dataset.";
  const competitorLines = competitorActivity.length ? competitorActivity.slice(0, 30).map((event) => {
    const company = competitors.find((item) => item.id === event.competitorId)?.name ?? event.competitorId;
    return `- ${event.date} — ${company}: ${event.title}\n  - ${event.summary}\n  - Source: ${event.sourceUrl}`;
  }).join("\n") : "- No dated competitor changes fall inside this period in the current retained dataset.";
  return `# ${label} EHS Market Intelligence Brief\n\n**Generated:** ${now.toISOString()}\n**Window:** ${cutoff.toISOString().slice(0, 10)} through ${now.toISOString().slice(0, 10)}\n**Source registry:** ${snapshot.sources.length} monitored surfaces\n**Source health:** ${healthy} currently verified · ${stale} not checked, blocked, or degraded\n**Persistence:** ${snapshot.persistence === "database" ? "Durable run history connected" : "Database not connected; run history is session-only"}\n\n## Executive Summary\n\nThis export separates verified source events from analyst interpretation. Absence of an event means the current retained evidence set contains no matching record; it does not prove that no change occurred.\n\n## Corporate Activity\n${corporateLines}\n\n## Competitor Movement\n${competitorLines}\n\n## Operating Notes\n- Claims require a named source and retrieval date.\n- Official company statements do not establish product delivery or customer adoption.\n- Regulatory tags remain applicability candidates until reviewed.\n- Confidential internal evidence is excluded until authenticated storage is connected.\n`;
}

export function OperationsWorkspace() {
  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null);
  const [runs, setRuns] = useState<SourceRun[]>([]);
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("All domains");
  const [group, setGroup] = useState("All source groups");
  const [refreshing, setRefreshing] = useState<"" | "priority" | "all">("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/operations", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload: OperationsSnapshot) => { setSnapshot(payload); setRuns(payload.runs); })
      .catch(() => setMessage("Source operations could not be loaded."));
  }, []);

  const runMap = useMemo(() => new Map(runs.map((run) => [run.sourceId, run])), [runs]);
  const domains = useMemo(() => snapshot ? [...new Set(snapshot.sources.map((source) => source.domain))].sort() : [], [snapshot]);
  const groups = useMemo(() => snapshot ? [...new Set(snapshot.sources.map((source) => source.sourceGroup))].sort() : [], [snapshot]);
  const visible = useMemo(() => snapshot?.sources.filter((source) => {
    const text = query.trim().toLowerCase();
    return (domain === "All domains" || source.domain === domain)
      && (group === "All source groups" || source.sourceGroup === group)
      && (!text || [source.name, source.owner, source.coverage, source.domain].join(" ").toLowerCase().includes(text));
  }) ?? [], [domain, group, query, snapshot]);
  const healthy = snapshot?.sources.filter((source) => runMap.get(source.id)?.status === "healthy").length ?? 0;
  const attention = snapshot?.sources.filter((source) => ["blocked", "degraded"].includes(runMap.get(source.id)?.status ?? "")).length ?? 0;

  const refresh = async (scope: "priority" | "all") => {
    setRefreshing(scope);
    setMessage(scope === "all" ? "Checking every registered source…" : "Checking priority live feeds…");
    try {
      const response = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope }) });
      const payload = await response.json() as { runs?: SourceRun[]; refreshedAt?: string; error?: string };
      if (!response.ok || !payload.runs) throw new Error(payload.error ?? "Refresh failed.");
      const next = new Map(runs.map((run) => [run.sourceId, run]));
      payload.runs.forEach((run) => next.set(run.sourceId, run));
      setRuns([...next.values()]);
      setMessage(`${payload.runs.length} sources checked at ${new Date(payload.refreshedAt ?? Date.now()).toLocaleTimeString()}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Refresh failed.");
    } finally {
      setRefreshing("");
    }
  };

  const exportRegister = () => {
    if (!snapshot) return;
    const header = ["source_id", "source", "domain", "group", "owner", "cadence", "status", "last_checked", "url"];
    const rows = snapshot.sources.map((source) => {
      const run = runMap.get(source.id);
      return [source.id, source.name, source.domain, source.sourceGroup, source.owner, source.cadence, run?.status ?? "not-run", run?.checkedAt ?? "", source.url].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",");
    });
    download("market-intelligence-source-register.csv", [header.join(","), ...rows].join("\n"), "text/csv");
  };

  return <section className="ops-console panel">
    <header className="ops-console-head">
      <div><span className="panel-kicker">Source operations</span><h2>Refresh, freshness, and output control</h2></div>
      <div className="ops-actions">
        <button onClick={() => refresh("priority")} disabled={Boolean(refreshing)}><RefreshCw size={13} /> {refreshing === "priority" ? "Refreshing…" : "Refresh priority"}</button>
        <button onClick={() => refresh("all")} disabled={Boolean(refreshing)}><TimerReset size={13} /> {refreshing === "all" ? "Refreshing all…" : "Refresh all"}</button>
      </div>
    </header>
    <div className="ops-kpis">
      <span><b>{snapshot?.sources.length ?? "—"}</b><small>registered surfaces</small></span>
      <span><b>{healthy}</b><small>healthy now</small></span>
      <span><b>{attention}</b><small>need attention</small></span>
      <span className={snapshot?.persistence === "database" ? "connected" : "warning"}><b>{snapshot?.persistence === "database" ? "Connected" : "Not connected"}</b><small>durable run history</small></span>
    </div>
    <div className="ops-export-bar">
      <span><ShieldCheck size={14} /><b>Executive outputs</b><small>Source-linked Markdown and CSV</small></span>
      <button disabled={!snapshot} onClick={() => snapshot && download("ehs-intelligence-30-day-brief.md", buildExecutiveBrief(1, { ...snapshot, runs }))}><Download size={13} /> 30-day brief</button>
      <button disabled={!snapshot} onClick={() => snapshot && download("ehs-intelligence-six-month-brief.md", buildExecutiveBrief(6, { ...snapshot, runs }))}><Download size={13} /> Six-month brief</button>
      <button disabled={!snapshot} onClick={exportRegister}><Download size={13} /> Source register</button>
    </div>
    <div className="ops-filters">
      <label><Search size={13} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sources" /></label>
      <select value={domain} onChange={(event) => setDomain(event.target.value)}><option>All domains</option>{domains.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={group} onChange={(event) => setGroup(event.target.value)}><option>All source groups</option>{groups.map((item) => <option key={item}>{item}</option>)}</select>
      <small>{message || "Run history remains visible after refresh when database storage is connected."}</small>
    </div>
    <div className="ops-source-table">
      <div className="ops-source-row head"><span>Source</span><span>Domain</span><span>Cadence</span><span>Health</span><span>Checked</span></div>
      {visible.map((source) => { const run = runMap.get(source.id); return <div className="ops-source-row" key={source.id}><span><b>{source.name}</b><small>{source.owner} · {source.sourceGroup}</small></span><span>{source.domain}</span><span>{source.cadence}</span><span><mark className={run?.status ?? "not-run"}>{run?.status ?? "not run"}</mark>{run?.httpStatus ? <small>HTTP {run.httpStatus}</small> : null}</span><span>{ageLabel(run?.checkedAt ?? null)}</span></div>; })}
    </div>
  </section>;
}
