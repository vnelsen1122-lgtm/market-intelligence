import postgres from "postgres";
import type { SourceRun } from "./intelligence-operations";

const databaseUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
const sql = databaseUrl ? postgres(databaseUrl, { max: 1, idle_timeout: 20 }) : null;

async function ensureSchema() {
  if (!sql) return;
  await sql`
    create table if not exists intelligence_source_runs (
      id bigserial primary key,
      source_id text not null,
      status text not null,
      checked_at timestamptz not null,
      http_status integer,
      duration_ms integer,
      detail text not null
    )
  `;
  await sql`create index if not exists intelligence_source_runs_source_checked_idx on intelligence_source_runs (source_id, checked_at desc)`;
}

export function persistenceConfigured() {
  return Boolean(sql);
}

export async function saveSourceRuns(runs: SourceRun[]) {
  if (!sql || !runs.length) return;
  await ensureSchema();
  await sql.begin(async (transaction) => {
    for (const run of runs) {
      await transaction`
        insert into intelligence_source_runs (source_id, status, checked_at, http_status, duration_ms, detail)
        values (${run.sourceId}, ${run.status}, ${run.checkedAt ?? new Date().toISOString()}, ${run.httpStatus}, ${run.durationMs}, ${run.detail})
      `;
    }
  });
}

export async function latestSourceRuns(): Promise<SourceRun[]> {
  if (!sql) return [];
  await ensureSchema();
  const rows = await sql`
    select distinct on (source_id)
      source_id as "sourceId",
      status,
      checked_at::text as "checkedAt",
      http_status as "httpStatus",
      duration_ms as "durationMs",
      detail
    from intelligence_source_runs
    order by source_id, checked_at desc
  `;
  return rows.map((row) => ({
    sourceId: String(row.sourceId),
    status: row.status as SourceRun["status"],
    checkedAt: row.checkedAt ? String(row.checkedAt) : null,
    httpStatus: row.httpStatus == null ? null : Number(row.httpStatus),
    durationMs: row.durationMs == null ? null : Number(row.durationMs),
    detail: String(row.detail),
  }));
}
