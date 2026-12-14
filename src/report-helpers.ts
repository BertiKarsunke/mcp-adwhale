export const ADWHALE_MEDIA_TYPES = ["ANDROID", "iOS", "WEB"] as const;
export const ADWHALE_PLACEMENT_TYPES = ["app", "pc_web", "m_web"] as const;
export const ADWHALE_AD_TYPES = [
  "BANNER",
  "INTERSTITIAL",
  "REWARD",
  "REWARD_INTERSTITIAL",
  "NATIVEAD",
  "FLOATING",
  "INPAGE",
  "ICOVER",
  "APP_OPENING",
  "OFFERWALL"
] as const;

export type DateRangePreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "last_month"
  | "last_7_days"
  | "custom";

export type DateRangeInput = {
  preset: DateRangePreset;
  from?: string;
  to?: string;
  timeZone: string;
};

export type DateRange = {
  from: string;
  to: string;
};

export type MediaSummary = {
  media: string;
  request: number;
  response: number;
  impression: number;
  click: number;
  krwRevenue: number;
  fillrate: number;
  ctr: number;
  krwEcpm: number;
};

export type DailySummary = {
  reportDate: string;
  request: number;
  response: number;
  impression: number;
  click: number;
  krwRevenue: number;
  fillrate: number;
  ctr: number;
  krwEcpm: number;
};

export type PerformanceMetric = "krwRevenue" | "krwEcpm" | "ctr" | "impression" | "click" | "request";

export type PlacementMetric = PerformanceMetric;

export type NetworkMetric = PerformanceMetric;

export type PlacementSummary = {
  placement: string;
  placementName: string;
  mediaName: string | null;
  adType: string | null;
  request: number;
  response: number;
  impression: number;
  click: number;
  krwRevenue: number;
  fillrate: number;
  ctr: number;
  krwEcpm: number;
};

export type NetworkSummary = {
  network: string;
  networkName: string;
  request: number;
  response: number;
  impression: number;
  click: number;
  krwRevenue: number;
  fillrate: number;
  ctr: number;
  krwEcpm: number;
};

export type CountrySummary = {
  countryName: string;
  request: number;
  response: number;
  impression: number;
  click: number;
  krwRevenue: number;
  fillrate: number;
  ctr: number;
  krwEcpm: number;
};

export function resolveDateRange(input: DateRangeInput): DateRange {
  if (input.preset === "custom") {
    if (!input.from || !input.to) {
      throw new Error("custom date range requires reportDateFrom and reportDateTo.");
    }
    return { from: input.from, to: input.to };
  }

  const today = todayInTimeZone(input.timeZone);

  if (input.preset === "today") {
    return { from: formatDate(today), to: formatDate(today) };
  }

  if (input.preset === "yesterday") {
    const yesterday = addDays(today, -1);
    return { from: formatDate(yesterday), to: formatDate(yesterday) };
  }

  if (input.preset === "last_7_days") {
    return { from: formatDate(addDays(today, -7)), to: formatDate(addDays(today, -1)) };
  }

  if (input.preset === "this_month") {
    return { from: formatDate(startOfMonth(today)), to: formatDate(endOfMonth(today)) };
  }

  if (input.preset === "last_month") {
    const previousMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
    return { from: formatDate(startOfMonth(previousMonth)), to: formatDate(endOfMonth(previousMonth)) };
  }

  return { from: formatDate(startOfWeek(today)), to: formatDate(today) };
}

export function dataRecords(value: unknown): Record<string, unknown>[] {
  const data = recordValue(value, "data");
  if (!Array.isArray(data)) return [];
  return data.filter(isRecord);
}

export function matchingOptions(
  options: Record<string, unknown>[],
  keyword: string
): Record<string, unknown>[] {
  const loweredKeyword = keyword.toLocaleLowerCase();
  return options.filter((option) => {
    const label = stringValue(option, "label");
    return label.toLocaleLowerCase().includes(loweredKeyword);
  });
}

export function summarizeMediaRows(rows: Record<string, unknown>[]): MediaSummary[] {
  const grouped = new Map<string, MediaSummary>();

  for (const row of rows) {
    const media = stringValue(row, "mediaNameUid") || stringValue(row, "mediaName") || "UNKNOWN";
    const current =
      grouped.get(media) ??
      {
        media,
        request: 0,
        response: 0,
        impression: 0,
        click: 0,
        krwRevenue: 0,
        fillrate: 0,
        ctr: 0,
        krwEcpm: 0
      };

    current.request += numberValue(row, "request");
    current.response += numberValue(row, "response");
    current.impression += numberValue(row, "impression");
    current.click += numberValue(row, "click");
    current.krwRevenue += numberValue(row, "krwRevenue");
    grouped.set(media, current);
  }

  return [...grouped.values()].map((summary) => ({
    ...summary,
    krwRevenue: round(summary.krwRevenue, 2),
    fillrate: summary.request > 0 ? round((summary.response / summary.request) * 100, 2) : 0,
    ctr: summary.impression > 0 ? round((summary.click / summary.impression) * 100, 2) : 0,
    krwEcpm: summary.impression > 0 ? Math.round((summary.krwRevenue / summary.impression) * 1000) : 0
  }));
}

export function summarizeDailyRows(rows: Record<string, unknown>[]): DailySummary[] {
  const grouped = new Map<string, DailySummary>();

  for (const row of rows) {
    const reportDate = stringValue(row, "reportDate") || "UNKNOWN";
    const current =
      grouped.get(reportDate) ??
      {
        reportDate,
        request: 0,
        response: 0,
        impression: 0,
        click: 0,
        krwRevenue: 0,
        fillrate: 0,
        ctr: 0,
        krwEcpm: 0
      };

    addMetrics(current, row);
    grouped.set(reportDate, current);
  }

  return [...grouped.values()].map(finalizeMetrics).sort((left, right) => left.reportDate.localeCompare(right.reportDate));
}

export function summarizeTotals(rows: Record<string, unknown>[]): DailySummary {
  const total: DailySummary = {
    reportDate: "Total",
    request: 0,
    response: 0,
    impression: 0,
    click: 0,
    krwRevenue: 0,
    fillrate: 0,
    ctr: 0,
    krwEcpm: 0
  };

  for (const row of rows) {
    addMetrics(total, row);
  }

  return finalizeMetrics(total);
}

export function summarizePlacementRows(rows: Record<string, unknown>[]): PlacementSummary[] {
  const grouped = new Map<string, PlacementSummary>();

  for (const row of rows) {
    const placement = stringValue(row, "placementNameUid") || stringValue(row, "placementName") || "UNKNOWN";
    const current =
      grouped.get(placement) ??
      {
        placement,
        placementName: stringValue(row, "placementName") || placement,
        mediaName: stringValue(row, "mediaName") || null,
        adType: stringValue(row, "adType") || null,
        request: 0,
        response: 0,
        impression: 0,
        click: 0,
        krwRevenue: 0,
        fillrate: 0,
        ctr: 0,
        krwEcpm: 0
      };

    addMetrics(current, row);
    grouped.set(placement, current);
  }

  return [...grouped.values()].map((summary) => ({
    ...summary,
    krwRevenue: round(summary.krwRevenue, 2),
    fillrate: summary.request > 0 ? round((summary.response / summary.request) * 100, 2) : 0,
    ctr: summary.impression > 0 ? round((summary.click / summary.impression) * 100, 2) : 0,
    krwEcpm: summary.impression > 0 ? Math.round((summary.krwRevenue / summary.impression) * 1000) : 0
  }));
}

export function summarizeNetworkRows(rows: Record<string, unknown>[]): NetworkSummary[] {
  const grouped = new Map<string, NetworkSummary>();

  for (const row of rows) {
    const network = stringValue(row, "networkName") || stringValue(row, "networkId") || "UNKNOWN";
    const current =
      grouped.get(network) ??
      {
        network,
        networkName: stringValue(row, "networkName") || network,
        request: 0,
        response: 0,
        impression: 0,
        click: 0,
        krwRevenue: 0,
        fillrate: 0,
        ctr: 0,
        krwEcpm: 0
      };

    addMetrics(current, row);
    grouped.set(network, current);
  }

  return [...grouped.values()].map((summary) => ({
    ...summary,
    krwRevenue: round(summary.krwRevenue, 2),
    fillrate: summary.request > 0 ? round((summary.response / summary.request) * 100, 2) : 0,
    ctr: summary.impression > 0 ? round((summary.click / summary.impression) * 100, 2) : 0,
    krwEcpm: summary.impression > 0 ? Math.round((summary.krwRevenue / summary.impression) * 1000) : 0
  }));
}

export function summarizeCountryRows(rows: Record<string, unknown>[]): CountrySummary[] {
  const grouped = new Map<string, CountrySummary>();

  for (const row of rows) {
    const countryName = stringValue(row, "countryName") || "UNKNOWN";
    const current =
      grouped.get(countryName) ??
      {
        countryName,
        request: 0,
        response: 0,
        impression: 0,
        click: 0,
        krwRevenue: 0,
        fillrate: 0,
        ctr: 0,
        krwEcpm: 0
      };

    addMetrics(current, row);
    grouped.set(countryName, current);
  }

  return [...grouped.values()].map(finalizeMetrics);
}

export function rankPlacements(
  placements: PlacementSummary[],
  metric: PlacementMetric,
  minImpressions: number
): PlacementSummary[] {
  return placements
    .filter((placement) => placement.impression >= minImpressions)
    .sort((left, right) => right[metric] - left[metric]);
}

export function rankNetworks(
  networks: NetworkSummary[],
  metric: NetworkMetric,
  minImpressions: number
): NetworkSummary[] {
  return networks
    .filter((network) => network.impression >= minImpressions)
    .sort((left, right) => right[metric] - left[metric]);
}

export function primitiveValue(value: unknown, key: string): string | number | boolean | undefined {
  if (!isRecord(value)) return undefined;
  const item = value[key];
  if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
    return item;
  }
  return undefined;
}

export function statusValue(value: unknown): unknown {
  if (!isRecord(value)) return undefined;
  return value.status;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordValue(value: unknown, key: string): unknown {
  if (!isRecord(value)) return undefined;
  return value[key];
}

function stringValue(value: unknown, key: string): string {
  if (!isRecord(value)) return "";
  const item = value[key];
  return typeof item === "string" ? item : "";
}

function numberValue(value: unknown, key: string): number {
  if (!isRecord(value)) return 0;
  const item = value[key];
  const number = typeof item === "number" ? item : typeof item === "string" ? Number(item) : 0;
  return Number.isFinite(number) ? number : 0;
}

function addMetrics(
  summary: {
    request: number;
    response: number;
    impression: number;
    click: number;
    krwRevenue: number;
  },
  row: Record<string, unknown>
): void {
  summary.request += numberValue(row, "request");
  summary.response += numberValue(row, "response");
  summary.impression += numberValue(row, "impression");
  summary.click += numberValue(row, "click");
  summary.krwRevenue += numberValue(row, "krwRevenue");
}

function finalizeMetrics<T extends {
  request: number;
  response: number;
  impression: number;
  click: number;
  krwRevenue: number;
  fillrate: number;
  ctr: number;
  krwEcpm: number;
}>(summary: T): T {
  return {
    ...summary,
    krwRevenue: round(summary.krwRevenue, 2),
    fillrate: summary.request > 0 ? round((summary.response / summary.request) * 100, 2) : 0,
    ctr: summary.impression > 0 ? round((summary.click / summary.impression) * 100, 2) : 0,
    krwEcpm: summary.impression > 0 ? Math.round((summary.krwRevenue / summary.impression) * 1000) : 0
  };
}

function todayInTimeZone(timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    throw new Error(`Failed to resolve current date for time zone ${timeZone}.`);
  }

  return new Date(Date.UTC(year, month - 1, day));
}

function startOfWeek(date: Date): Date {
  const day = date.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDays(date, diffToMonday);
}

function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function endOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
