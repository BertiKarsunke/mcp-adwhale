#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { AdWhaleClient } from "./adwhale-client.js";
import { describeConfig, loadConfig } from "./config.js";
import type { DateRangePreset, NetworkMetric, NetworkSummary, PlacementMetric, PlacementSummary } from "./report-helpers.js";
import {
  ADWHALE_AD_TYPES,
  ADWHALE_MEDIA_TYPES,
  ADWHALE_PLACEMENT_TYPES,
  CountrySummary,
  DailySummary,
  dataRecords,
  matchingOptions,
  primitiveValue,
  rankNetworks,
  rankPlacements,
  resolveDateRange,
  statusValue,
  summarizeCountryRows,
  summarizeDailyRows,
  summarizeMediaRows,
  summarizeNetworkRows,
  summarizePlacementRows,
  summarizeTotals
} from "./report-helpers.js";

const config = loadConfig();
const client = new AdWhaleClient(config);

const server = new McpServer({
  name: "mcp-adwhale",
  version: "0.1.0"
});

const endpointSchema = z
  .string()
  .min(1)
  .describe("Dashboard API endpoint, such as /service/auth/checkAuth.");

const querySchema = z
  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
  .optional();

const headersSchema = z.record(z.string(), z.string()).optional();
const dateRangeSchema = z.enum([
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "last_month",
  "last_7_days",
  "custom"
]);
const reportTypeSchema = z.enum(["APP_WEB", "DAILY", "NETWORK", "PLACEMENT", "COUNTRY"]);
const performanceMetricSchema = z.enum(["krwRevenue", "krwEcpm", "ctr", "impression", "click", "request"]);

server.registerTool(
  "adwhale_login",
  {
    title: "Login to AdWhale",
    description:
      "Sign in to AdWhale with configured credentials or provided id/password. The returned session cookies are stored in this MCP server process for later tool calls.",
    inputSchema: {
      id: z
        .string()
        .min(1)
        .optional()
        .describe("AdWhale login id. Defaults to ADWHALE_ID from MCP config."),
      password: z
        .string()
        .min(1)
        .optional()
        .describe("AdWhale login password. Defaults to ADWHALE_PASSWORD from MCP config."),
      endpoint: endpointSchema.default("/service/auth/signin"),
      extraFields: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
        .optional()
        .describe("Optional additional form fields to include in the login request."),
      headers: headersSchema
    }
  },
  async ({ id, password, endpoint, extraFields, headers }) =>
    jsonResult(await client.login({ id, password, endpoint, extraFields, headers }))
);

server.registerTool(
  "adwhale_check_auth",
  {
    title: "Check AdWhale Auth",
    description: "Call the AdWhale dashboard auth check endpoint using configured session credentials.",
    inputSchema: {
      endpoint: endpointSchema.default("/service/auth/checkAuth"),
      query: querySchema,
      headers: headersSchema
    }
  },
  async ({ endpoint, query, headers }) => jsonResult(await client.requestJson({ endpoint, query, headers }))
);

server.registerTool(
  "adwhale_find_reports",
  {
    title: "Find AdWhale Reports",
    description: "Call the AdWhale report endpoint with dashboard filters.",
    inputSchema: {
      endpoint: endpointSchema.default("/service/report/findReports"),
      filters: z.record(z.string(), z.unknown()).default({}),
      query: querySchema,
      headers: headersSchema
    }
  },
  async ({ endpoint, filters, query, headers }) =>
    jsonResult(
      await client.requestJson({
        endpoint,
        method: "POST",
        query,
        body: filters,
        headers
      })
    )
);

server.registerTool(
  "adwhale_media_report",
  {
    title: "Find AdWhale Media Report",
    description:
      "Resolve media options by keyword and return a summarized APP/WEB report. Useful for prompts like '이번주 내 프로젝트 매체 데이터 알려줘'.",
    inputSchema: {
      keyword: z.string().min(1).describe("Media label keyword to search, for example the name of your project."),
      dateRange: dateRangeSchema.default("this_week"),
      reportDateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reportDateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      timeZone: z.string().min(1).default("Asia/Seoul"),
      reportType: reportTypeSchema.default("APP_WEB"),
      status: z.string().min(1).default("live"),
      includeRows: z.boolean().default(false)
    }
  },
  async ({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, reportType, status, includeRows }) => {
    const reportContext = await findMediaReport({
      keyword,
      dateRange,
      reportDateFrom,
      reportDateTo,
      timeZone,
      reportType,
      status
    });

    if (keyword && reportContext.mediaMatches.length === 0) {
      return jsonResult({
        status: "not_found",
        keyword,
        mediaMatches: [],
        message: `No media option matched '${keyword}'.`
      });
    }

    return jsonResult({
      status: statusValue(reportContext.report),
      keyword,
      dateRange: reportContext.dateRange,
      reportType,
      mediaMatches: reportContext.mediaMatches,
      rowCount: reportContext.rows.length,
      summary: summarizeRowsByReportType(reportType, reportContext.rows),
      rows: includeRows ? reportContext.rows : undefined
    });
  }
);

server.registerTool(
  "adwhale_report_overview",
  {
    title: "Get AdWhale Report Overview",
    description:
      "Return the same high-level report overview shown on the AdWhale report page: totals, daily trend, and top APP/WEB, NETWORK, PLACEMENT, COUNTRY rows.",
    inputSchema: {
      keyword: z.string().min(1).optional().describe("Optional media label keyword. Omit for all media."),
      dateRange: dateRangeSchema.default("last_7_days"),
      reportDateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reportDateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      timeZone: z.string().min(1).default("Asia/Seoul"),
      status: z.string().min(1).default("live"),
      metric: performanceMetricSchema.default("krwRevenue"),
      limit: z.number().int().min(1).max(50).default(5),
      includeDailyRows: z.boolean().default(true)
    }
  },
  async ({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, status, metric, limit, includeDailyRows }) => {
    const dailyReport = await findMediaReport({
      keyword,
      dateRange,
      reportDateFrom,
      reportDateTo,
      timeZone,
      reportType: "DAILY",
      status
    });

    if (keyword && dailyReport.mediaMatches.length === 0) {
      return jsonResult({
        status: "not_found",
        keyword,
        mediaMatches: [],
        message: `No media option matched '${keyword}'.`
      });
    }

    const [appWebReport, networkReport, placementReport, countryReport] = await Promise.all([
      findMediaReport({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, reportType: "APP_WEB", status }),
      findMediaReport({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, reportType: "NETWORK", status }),
      findMediaReport({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, reportType: "PLACEMENT", status }),
      findMediaReport({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, reportType: "COUNTRY", status })
    ]);

    const totals = summarizeTotals(dailyReport.rows);
    const appWeb = sortByMetric(summarizeMediaRows(appWebReport.rows), metric).slice(0, limit);
    const networks = sortByMetric(summarizeNetworkRows(networkReport.rows), metric).slice(0, limit);
    const placements = sortByMetric(summarizePlacementRows(placementReport.rows), metric).slice(0, limit);
    const countries = sortByMetric(summarizeCountryRows(countryReport.rows), metric).slice(0, limit);

    return jsonResult({
      status: statusValue(dailyReport.report),
      keyword: keyword ?? "전체",
      dateRange: dailyReport.dateRange,
      metric,
      mediaMatches: dailyReport.mediaMatches,
      totals,
      answer: formatOverviewAnswer({
        keyword: keyword ?? "전체",
        dateRange: dailyReport.dateRange,
        metric,
        totals,
        topMedia: appWeb[0],
        topNetwork: networks[0],
        topPlacement: placements[0],
        topCountry: countries[0]
      }),
      daily: includeDailyRows ? summarizeDailyRows(dailyReport.rows) : undefined,
      top: {
        appWeb,
        networks,
        placements,
        countries
      }
    });
  }
);

server.registerTool(
  "adwhale_best_placement",
  {
    title: "Find Best AdWhale Placement",
    description:
      "Find the best-performing placement for a media keyword. Useful for prompts like '이번주 내 프로젝트 매체에서 가장 성적이 좋은 지면 알려줘'.",
    inputSchema: {
      keyword: z.string().min(1).describe("Media label keyword to search, for example the name of your project."),
      dateRange: dateRangeSchema.default("this_week"),
      reportDateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reportDateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      timeZone: z.string().min(1).default("Asia/Seoul"),
      status: z.string().min(1).default("live"),
      metric: performanceMetricSchema.default("krwRevenue"),
      minImpressions: z.number().min(0).default(0),
      limit: z.number().int().min(1).max(50).default(10)
    }
  },
  async ({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, status, metric, minImpressions, limit }) => {
    const reportContext = await findMediaReport({
      keyword,
      dateRange,
      reportDateFrom,
      reportDateTo,
      timeZone,
      reportType: "PLACEMENT",
      status
    });

    if (reportContext.mediaMatches.length === 0) {
      return jsonResult({
        status: "not_found",
        keyword,
        mediaMatches: [],
        message: `No media option matched '${keyword}'.`
      });
    }

    const placements = summarizePlacementRows(reportContext.rows);
    const rankedPlacements = rankPlacements(placements, metric, minImpressions);
    const bestPlacement = rankedPlacements[0] ?? null;

    return jsonResult({
      status: statusValue(reportContext.report),
      keyword,
      dateRange: reportContext.dateRange,
      metric,
      minImpressions,
      answer: formatBestPlacementAnswer({
        keyword,
        dateRange: reportContext.dateRange,
        metric,
        bestPlacement
      }),
      mediaMatches: reportContext.mediaMatches,
      rowCount: reportContext.rows.length,
      placementCount: placements.length,
      bestPlacement,
      topPlacements: rankedPlacements.slice(0, limit)
    });
  }
);

server.registerTool(
  "adwhale_best_network",
  {
    title: "Find Best AdWhale Network",
    description:
      "Find the best-performing network for a media keyword. Useful for prompts like '이번주 내 프로젝트 매체에서 가장 성적이 좋은 네트워크 알려줘'.",
    inputSchema: {
      keyword: z.string().min(1).describe("Media label keyword to search, for example the name of your project."),
      dateRange: dateRangeSchema.default("this_week"),
      reportDateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reportDateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      timeZone: z.string().min(1).default("Asia/Seoul"),
      status: z.string().min(1).default("live"),
      metric: performanceMetricSchema.default("krwRevenue"),
      minImpressions: z.number().min(0).default(0),
      limit: z.number().int().min(1).max(50).default(10)
    }
  },
  async ({ keyword, dateRange, reportDateFrom, reportDateTo, timeZone, status, metric, minImpressions, limit }) => {
    const reportContext = await findMediaReport({
      keyword,
      dateRange,
      reportDateFrom,
      reportDateTo,
      timeZone,
      reportType: "NETWORK",
      status
    });

    if (reportContext.mediaMatches.length === 0) {
      return jsonResult({
        status: "not_found",
        keyword,
        mediaMatches: [],
        message: `No media option matched '${keyword}'.`
      });
    }

    const networks = summarizeNetworkRows(reportContext.rows);
    const rankedNetworks = rankNetworks(networks, metric, minImpressions);
    const bestNetwork = rankedNetworks[0] ?? null;

    return jsonResult({
      status: statusValue(reportContext.report),
      keyword,
      dateRange: reportContext.dateRange,
      metric,
      minImpressions,
      answer: formatBestNetworkAnswer({
        keyword,
        dateRange: reportContext.dateRange,
        metric,
        bestNetwork
      }),
      mediaMatches: reportContext.mediaMatches,
      rowCount: reportContext.rows.length,
      networkCount: networks.length,
      bestNetwork,
      topNetworks: rankedNetworks.slice(0, limit)
    });
  }
);

const selectEndpointByType = {
  environment: "/service/home/getEnvironmentInfo",
  media: "/service/media/findMediaSelectList",
  network: "/service/network/findNetworkSelectList",
  country: "/service/country/findCountrySelectList",
  placement: "/service/placement/findPlacementSelectList"
} as const;

server.registerTool(
  "adwhale_select_options",
  {
    title: "Get AdWhale Select Options",
    description: "Call common AdWhale dashboard select-list endpoints.",
    inputSchema: {
      type: z.enum(["environment", "media", "network", "country", "placement"]),
      endpoint: endpointSchema.optional(),
      query: querySchema,
      body: z.record(z.string(), z.unknown()).optional(),
      headers: headersSchema
    }
  },
  async ({ type, endpoint, query, body, headers }) =>
    jsonResult(
      await client.requestJson({
        endpoint: endpoint ?? selectEndpointByType[type],
        method: body === undefined ? "GET" : "POST",
        query,
        body,
        headers
      })
    )
);

server.registerTool(
  "adwhale_logout",
  {
    title: "Logout from AdWhale",
    description: "Call the AdWhale logout endpoint, then clear the in-process MCP session cookies.",
    inputSchema: {
      endpoint: endpointSchema.default("/service/auth/logout"),
      query: querySchema,
      headers: headersSchema
    }
  },
  async ({ endpoint, query, headers }) => {
    const response = await client.requestJson({ endpoint, query, headers });
    const session = client.clearSession();
    return jsonResult({ response, session });
  }
);

server.registerTool(
  "adwhale_session_status",
  {
    title: "AdWhale Session Status",
    description: "Return sanitized information about the in-process AdWhale session.",
    inputSchema: {}
  },
  async () => jsonResult(client.sessionSnapshot())
);

server.registerTool(
  "adwhale_api_request",
  {
    title: "Call AdWhale API",
    description: "Call any AdWhale dashboard API endpoint. Use this to discover exact route prefixes.",
    inputSchema: {
      endpoint: endpointSchema,
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
      query: querySchema,
      body: z.unknown().optional(),
      headers: headersSchema
    }
  },
  async ({ endpoint, method, query, body, headers }) =>
    jsonResult(await client.requestJson({ endpoint, method, query, body, headers }))
);

server.registerResource("adwhale_config", "adwhale://config", {
  title: "AdWhale MCP Config",
  description: "Sanitized runtime configuration for the AdWhale MCP server.",
  mimeType: "application/json"
}, async (uri) => ({
  contents: [
    {
      uri: uri.href,
      mimeType: "application/json",
      text: describeConfig(config)
    }
  ]
}));

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function jsonResult(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2)
      }
    ]
  };
}

async function ensureAuthInfo(): Promise<unknown> {
  const checked = await tryCheckAuth();
  if (checked) return checked;

  await client.login({});
  const rechecked = await tryCheckAuth();
  if (rechecked) return rechecked;

  throw new Error("AdWhale login succeeded but checkAuth did not return auth data.");
}

async function tryCheckAuth(): Promise<unknown | undefined> {
  try {
    const response = await client.requestJson({ endpoint: "/service/auth/checkAuth" });
    const authInfo = primitiveValue(response, "status") === 200 && dataFromResponse(response);
    return authInfo || undefined;
  } catch {
    return undefined;
  }
}

function dataFromResponse(response: unknown): unknown | undefined {
  if (!response || typeof response !== "object" || Array.isArray(response)) return undefined;
  return "data" in response ? response.data : undefined;
}

type MediaReportInput = {
  keyword?: string;
  dateRange: DateRangePreset;
  reportDateFrom?: string;
  reportDateTo?: string;
  timeZone: string;
  reportType: "APP_WEB" | "DAILY" | "NETWORK" | "PLACEMENT" | "COUNTRY";
  status: string;
};

async function findMediaReport(input: MediaReportInput): Promise<{
  dateRange: { from: string; to: string };
  mediaMatches: Record<string, unknown>[];
  report: unknown;
  rows: Record<string, unknown>[];
}> {
  const authInfo = await ensureAuthInfo();
  const userConnectizCd = primitiveValue(authInfo, "userConnectizCd");

  if (userConnectizCd === undefined) {
    throw new Error("AdWhale auth response did not include userConnectizCd.");
  }

  const mediaMatches = input.keyword
    ? matchingOptions(
        dataRecords(
          await client.requestJson({
            endpoint: selectEndpointByType.media,
            query: { userConnectizCd, status: input.status }
          })
        ),
        input.keyword
      )
    : [];
  const dateRange = resolveDateRange({
    preset: input.dateRange,
    from: input.reportDateFrom,
    to: input.reportDateTo,
    timeZone: input.timeZone
  });

  if (input.keyword && mediaMatches.length === 0) {
    return { dateRange, mediaMatches, report: undefined, rows: [] };
  }

  const report = await client.requestJson({
    endpoint: "/service/report/findReports",
    method: "POST",
    body: {
      reportDateFrom: dateRange.from,
      reportDateTo: dateRange.to,
      userConnectizCd,
      reportType: input.reportType,
      mediaCds: input.keyword
        ? mediaMatches.map((match) => primitiveValue(match, "value")).filter((value) => value !== undefined)
        : null,
      mediaName: input.keyword ?? "전체",
      networkCds: null,
      networkName: "전체",
      placementCds: null,
      placementName: "전체",
      countryCds: null,
      countryName: "전체",
      mediaTypes: [...ADWHALE_MEDIA_TYPES],
      placementTypes: [...ADWHALE_PLACEMENT_TYPES],
      adTypes: [...ADWHALE_AD_TYPES]
    }
  });

  return { dateRange, mediaMatches, report, rows: dataRecords(report) };
}

function summarizeRowsByReportType(
  reportType: "APP_WEB" | "DAILY" | "NETWORK" | "PLACEMENT" | "COUNTRY",
  rows: Record<string, unknown>[]
) {
  switch (reportType) {
    case "DAILY":
      return summarizeDailyRows(rows);
    case "NETWORK":
      return summarizeNetworkRows(rows);
    case "PLACEMENT":
      return summarizePlacementRows(rows);
    case "COUNTRY":
      return summarizeCountryRows(rows);
    case "APP_WEB":
      return summarizeMediaRows(rows);
  }
}

function sortByMetric<T extends { [key in PlacementMetric]: number }>(items: T[], metric: PlacementMetric): T[] {
  return [...items].sort((left, right) => right[metric] - left[metric]);
}

function formatOverviewAnswer(input: {
  keyword: string;
  dateRange: { from: string; to: string };
  metric: PlacementMetric;
  totals: DailySummary;
  topMedia?: { media: string } | null;
  topNetwork?: NetworkSummary | null;
  topPlacement?: PlacementSummary | null;
  topCountry?: CountrySummary | null;
}): string {
  const target = input.keyword === "전체" ? "전체 매체" : `${input.keyword} 매체`;
  const topParts = [
    input.topMedia ? `APP/WEB 1위 ${input.topMedia.media}` : undefined,
    input.topNetwork ? `네트워크 1위 ${input.topNetwork.networkName}` : undefined,
    input.topPlacement ? `지면 1위 ${input.topPlacement.placementName}` : undefined,
    input.topCountry ? `국가 1위 ${input.topCountry.countryName}` : undefined
  ].filter(Boolean);

  return [
    `${input.dateRange.from}~${input.dateRange.to} 기준 ${target} 리포트는 매출 ${formatNumber(
      input.totals.krwRevenue
    )} KRW, eCPM ${formatNumber(input.totals.krwEcpm)}, request ${formatNumber(
      input.totals.request
    )}, response ${formatNumber(input.totals.response)}, impression ${formatNumber(
      input.totals.impression
    )}, click ${formatNumber(input.totals.click)}입니다.`,
    `${metricLabel(input.metric)} 기준 ${topParts.join(", ")}입니다.`
  ].join(" ");
}

function formatBestPlacementAnswer(input: {
  keyword: string;
  dateRange: { from: string; to: string };
  metric: PlacementMetric;
  bestPlacement: PlacementSummary | null;
}): string {
  if (!input.bestPlacement) {
    return `${input.dateRange.from}~${input.dateRange.to} 기준 ${input.keyword} 매체에서 조건에 맞는 지면 데이터가 없습니다.`;
  }

  const placement = input.bestPlacement;
  return [
    `${input.dateRange.from}~${input.dateRange.to} 기준 ${input.keyword} 매체에서 ${metricLabel(input.metric)}이 가장 좋은 지면은 ${placement.placementName}입니다.`,
    `매체 ${placement.mediaName ?? "-"}, 광고유형 ${placement.adType ?? "-"}, 매출 ${formatNumber(
      placement.krwRevenue
    )} KRW, impression ${formatNumber(placement.impression)}, click ${formatNumber(placement.click)}, CTR ${
      placement.ctr
    }%, fillrate ${placement.fillrate}%, KRW eCPM ${formatNumber(placement.krwEcpm)}입니다.`
  ].join(" ");
}

function formatBestNetworkAnswer(input: {
  keyword: string;
  dateRange: { from: string; to: string };
  metric: NetworkMetric;
  bestNetwork: NetworkSummary | null;
}): string {
  if (!input.bestNetwork) {
    return `${input.dateRange.from}~${input.dateRange.to} 기준 ${input.keyword} 매체에서 조건에 맞는 네트워크 데이터가 없습니다.`;
  }

  const network = input.bestNetwork;
  return [
    `${input.dateRange.from}~${input.dateRange.to} 기준 ${input.keyword} 매체에서 ${metricLabel(input.metric)}이 가장 좋은 네트워크는 ${network.networkName}입니다.`,
    `매출 ${formatNumber(network.krwRevenue)} KRW, impression ${formatNumber(
      network.impression
    )}, click ${formatNumber(network.click)}, CTR ${network.ctr}%, fillrate ${
      network.fillrate
    }%, KRW eCPM ${formatNumber(network.krwEcpm)}입니다.`
  ].join(" ");
}

function metricLabel(metric: PlacementMetric | NetworkMetric): string {
  switch (metric) {
    case "krwRevenue":
      return "KRW 매출";
    case "krwEcpm":
      return "KRW eCPM";
    case "ctr":
      return "CTR";
    case "impression":
      return "impression";
    case "click":
      return "click";
    case "request":
      return "request";
  }
}

function formatNumber(value: number): string {
  return value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

main().catch((error) => {
  console.error("Fatal error in mcp-adwhale:", error);
  process.exit(1);
});
