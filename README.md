# Market Intelligence

An evidence-backed internal system for EHS market, compliance, enforcement, injury, sustainability, contractor-management, corporate, and competitive intelligence.

The application is organized around governed dimensions—NAICS, organization, geography, time, authority, and product—so records can be cross-indexed without losing source lineage or coverage boundaries.

## Safety boundaries

- Uses demonstration content only.
- Does not include Ocean project content, configuration, secrets, or Vercel linkage.
- Does not import uploaded customer, injury, enforcement, or competitor records.
- Keeps every future intelligence record traceable to a source, date, and confidence level.

## Local development

```bash
pnpm install
pnpm dev
```

## Source operations

The Data Operations workspace maintains the source register, checks priority or all public source surfaces, and exports source-linked 30-day and six-month briefs. Add either `DATABASE_URL` or `POSTGRES_URL` in Vercel to retain source-check history across deployments; without one, refreshes still run but their results are session-only.

Production access is intended to remain behind Vercel Deployment Protection. Confidential uploads require authenticated object storage and are not persisted by the current browser-only intake preview.
