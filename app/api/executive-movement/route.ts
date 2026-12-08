import { NextRequest, NextResponse } from "next/server";
import {
  allExecutiveMovements, executiveMovementsForWindow, executiveWindowLabel,
  executiveWindowPurpose, groupExecutiveMovements, type ExecutiveWindowDays,
} from "../../executive-movement";

export const dynamic = "force-dynamic";

function parseWindow(value: string | null): ExecutiveWindowDays {
  if (value === "30") return 30;
  if (value === "180" || value === "6m") return 180;
  return 60;
}

export async function GET(request: NextRequest) {
  const days = parseWindow(request.nextUrl.searchParams.get("days"));
  const generatedAt = new Date();
  const events = executiveMovementsForWindow(days, generatedAt);
  const allEvents = allExecutiveMovements();
  return NextResponse.json({
    status: "retained-evidence",
    generatedAt: generatedAt.toISOString(),
    window: {
      days,
      label: executiveWindowLabel(days),
      purpose: executiveWindowPurpose(days),
    },
    coverage: {
      latestRetainedEvent: allEvents[0]?.date ?? null,
      monitoredEventCount: allEvents.length,
      windowEventCount: events.length,
      boundary: "Events are source-linked retained evidence. An empty window identifies a collection or freshness gap; it does not prove no movement occurred.",
    },
    categories: groupExecutiveMovements(events).map((group) => ({
      category: group.category,
      count: group.events.length,
    })),
    events,
  });
}
