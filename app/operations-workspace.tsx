"use client";

import { Download, ExternalLink, RefreshCw, Search, ShieldCheck, TimerReset } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  executiveMovementsForWindow, executiveWindowLabel, executiveWindowPurpose,
  groupExecutiveMovements, type ExecutiveWindowDays,
} from "./executive-movement";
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

function buildExecutiveBrief(days: ExecutiveWindowDays, snapshot: OperationsSnapshot) {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  const movements = executiveMovementsForWindow(days, now);
  const grouped = groupExecutiveMovements(movements);
  const runMap = new Map(snapshot.runs.map((run) => [run.sourceId, run]));
  const healthy = snapshot.sources.filter((source) => runMap.get(source.id)?.status === "healthy").length;
  const stale = snapshot.sources.length - healthy;
  const label = executiveWindowLabel(days);
  const categorySummary = grouped.length ? grouped.map((group) => `- ${group.category}: ${group.events.length}`).join("\n") : "- No retained events fall inside this window.";
  const movementSections = grouped.length ? grouped.map((group) => `## ${group.category}\n${group.events.map((event) => `- **${event.date} — ${event.company}: ${event.title}**\n  - ${event.summary}\n  - Executive implication: ${event.executiveImplication}\n  - Materiality: ${event.materiality}\n  - Source (${event.sourceTier}): ${event.sourceUrl}`).join("\n")}`).join("\n\n") : "## Verified Movement\n- No dated movements fall inside this window in the retained evidence set. This does not prove no change occurred; it identifies a refresh and coverage requirement.";
  return `# ${label} EHS Executive Movement Brief\n\n**Generated:** ${now.toISOString()}\n**Window:** ${cutoff.toISOString().slice(0, 10)} through ${now.toISOString().slice(0, 10)}\n**Purpose:** ${executiveWindowPurpose(days)}\n**Verified movements:** ${movements.length}\n**Source registry:** ${snapshot.sources.length} monitored surfaces\n**Source health:** ${healthy} currently verified · ${stale} not checked, blocked, or degraded\n**Persistence:** ${snapshot.persistence === "database" ? "Durable run history connected" : "Database not connected; run history is session-only"}\n\n## Executive Summary\n${categorySummary}\n\nThis export separates sourced events from analyst interpretation. Absence of an event means the retained evidence set contains no matching record; it does not prove that no change occurred.\n\n${movementSections}\n\n## Operating Notes\n- Claims require a named source, event date, and retrieval record.\n- Official company statements do not establish product delivery, adoption, or comparative superiority.\n- Product availability, packaging, and market applicability require validation.\n- Confidential internal evidence is excluded from this public-safe export.\n`;
}

export function OperationsWorkspace() {
  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null);
  const [runs, setRuns] = useState<SourceRun[]>([]);
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("All domains");
  const [group, setGroup] = useState("All source groups");
  const [status, setStatus] = useState("All statuses");
  const [refreshing, setRefreshing] = useState<"" | "priority" | "all">("");
  const [refreshingSource, setRefreshingSource] = useState("");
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
    const runStatus = runMap.get(source.id)?.status ?? "not-run";
    return (domain === "All domains" || source.domain === domain)
      && (group === "All source groups" || source.sourceGroup === group)
      && (status === "All statuses" || runStatus === status)
      && (!text || [source.name, source.owner, source.coverage, source.domain].join(" ").toLowerCase().includes(text));
  }) ?? [], [domain, group, query, runMap, snapshot, status]);
  const healthy = snapshot?.sources.filter((source) => runMap.get(source.id)?.status === "healthy").length ?? 0;
  const attention = snapshot?.sources.filter((source) => ["blocked", "degraded"].includes(runMap.get(source.id)?.status ?? "")).length ?? 0;
  const unchecked = Math.max(0, (snapshot?.sources.length ?? 0) - healthy - attention);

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
      const available = payload.runs.filter((run) => run.status === "healthy").length;
      const review = payload.runs.length - available;
      setMessage(`${payload.runs.length} checked · ${available} available${review ? ` · ${review} need review` : ""} · ${new Date(payload.refreshedAt ?? Date.now()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Refresh failed.");
    } finally {
      setRefreshing("");
    }
  };

  const refreshOne = async (sourceId: string, sourceName: string) => {
    setRefreshingSource(sourceId);
    setMessage(`Checking ${sourceName}…`);
    try {
      const response = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceId }) });
      const payload = await response.json() as { runs?: SourceRun[]; refreshedAt?: string; error?: string };
      if (!response.ok || !payload.runs?.[0]) throw new Error(payload.error ?? "Source check failed.");
      const run = payload.runs[0];
      setRuns((current) => [...new Map([...current, run].map((item) => [item.sourceId, item])).values()]);
      const label = run.status === "healthy" ? "available" : run.status === "blocked" ? "blocked" : "needs review";
      setMessage(`${sourceName}: ${label} · ${new Date(payload.refreshedAt ?? Date.now()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Source check failed.");
    } finally {
      setRefreshingSource("");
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
      <div><span className="panel-kicker">Sources</span><h2>Status and refresh history</h2></div>
      <div className="ops-actions">
        <button onClick={() => refresh("priority")} disabled={Boolean(refreshing)}><RefreshCw size={13} /> {refreshing === "priority" ? "Checking…" : "Check priority"}</button>
        <button onClick={() => refresh("all")} disabled={Boolean(refreshing)}><TimerReset size={13} /> {refreshing === "all" ? "Checking all…" : "Check all"}</button>
      </div>
    </header>
    <div className="ops-kpis">
      <span><b>{snapshot?.sources.length ?? "—"}</b><small>sources</small></span>
      <span><b>{healthy}</b><small>available</small></span>
      <span><b>{attention}</b><small>need review · {unchecked} unchecked</small></span>
      <span className={snapshot?.persistence === "database" ? "connected" : "warning"}><b>{snapshot?.persistence === "database" ? "Saved" : "Session only"}</b><small>refresh history</small></span>
    </div>
    <div className="ops-export-bar">
      <span><ShieldCheck size={14} /><b>Exports</b><small>Each file includes its source links</small></span>
      <button disabled={!snapshot} onClick={() => snapshot && download("ehs-executive-movement-30-day.md", buildExecutiveBrief(30, { ...snapshot, runs }))}><Download size={13} /> 30-day brief</button>
      <button disabled={!snapshot} onClick={() => snapshot && download("ehs-executive-movement-60-day.md", buildExecutiveBrief(60, { ...snapshot, runs }))}><Download size={13} /> 60-day brief</button>
      <button disabled={!snapshot} onClick={() => snapshot && download("ehs-executive-movement-six-month.md", buildExecutiveBrief(180, { ...snapshot, runs }))}><Download size={13} /> Six-month brief</button>
      <button disabled={!snapshot} onClick={exportRegister}><Download size={13} /> Source register</button>
    </div>
    <div className="ops-filters">
      <label><Search size={13} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sources" /></label>
      <select value={domain} onChange={(event) => setDomain(event.target.value)}><option>All domains</option>{domains.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={group} onChange={(event) => setGroup(event.target.value)}><option>All source groups</option>{groups.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={status} onChange={(event) => setStatus(event.target.value)}><option>All statuses</option><option value="healthy">Available</option><option value="degraded">Needs review</option><option value="blocked">Blocked</option><option value="not-run">Not checked</option></select>
      <small>{message || "Check sources to update availability and response details."}</small>
    </div>
    <div className="ops-source-table">
      <div className="ops-source-row head"><span>Source</span><span>Domain</span><span>Cadence</span><span>Status</span><span>Checked</span><span>Result</span></div>
      {visible.map((source) => { const run = runMap.get(source.id); return <div className="ops-source-row" key={source.id}><span><b>{source.name}</b><small>{source.owner} · {source.sourceGroup}</small></span><span>{source.domain}</span><span>{source.cadence}</span><span><mark className={run?.status ?? "not-run"}>{run?.status === "healthy" ? "available" : run?.status === "degraded" ? "review" : run?.status === "blocked" ? "blocked" : "not checked"}</mark>{run?.httpStatus ? <small>HTTP {run.httpStatus}</small> : null}</span><span title={run?.checkedAt ?? "Never checked"}>{ageLabel(run?.checkedAt ?? null)}</span><span className="ops-result"><small title={run?.detail ?? source.caveat}>{run?.detail ?? source.caveat}</small><span>{run?.durationMs != null && <small>{run.durationMs} ms</small>}<button onClick={() => refreshOne(source.id, source.name)} disabled={Boolean(refreshing) || Boolean(refreshingSource)}><RefreshCw className={refreshingSource === source.id ? "refresh-spin" : ""} size={11} /> Check</button>{source.url && <a href={source.url} target="_blank" rel="noreferrer">Open <ExternalLink size={10} /></a>}</span></span></div>; })}
    </div>
  </section>;
}
