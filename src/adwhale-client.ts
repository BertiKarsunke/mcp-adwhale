import type { AdWhaleConfig } from "./config.js";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type RequestJsonInput = {
  endpoint: string;
  method?: HttpMethod;
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  bodyFormat?: "json" | "form";
  headers?: Record<string, string>;
};

export class AdWhaleClient {
  private readonly cookies = new Map<string, string>();

  constructor(private readonly config: AdWhaleConfig) {
    if (config.cookie) {
      this.setCookieHeader(config.cookie);
    }
  }

  async requestJson(input: RequestJsonInput): Promise<unknown> {
    const method = input.method ?? (input.body === undefined ? "GET" : "POST");
    const url = this.buildUrl(input.endpoint, input.query);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const encodedBody = encodeBody(input.body, input.bodyFormat);

    try {
      const response = await fetch(url, {
        method,
        headers: this.buildHeaders(input.headers, encodedBody.contentType),
        body: encodedBody.body,
        signal: controller.signal
      });

      this.captureResponseCookies(response.headers);

      const text = await response.text();
      const data = parseMaybeJson(text);

      if (!response.ok) {
        throw new Error(
          `AdWhale API failed: ${response.status} ${response.statusText}\n${truncate(
            typeof data === "string" ? data : JSON.stringify(data),
            1000
          )}`
        );
      }

      return data;
    } finally {
      clearTimeout(timeout);
    }
  }

  async login(input: {
    endpoint?: string;
    id?: string;
    password?: string;
    extraFields?: Record<string, string | number | boolean | null | undefined>;
    headers?: Record<string, string>;
  }): Promise<{ response: unknown; session: SessionSnapshot }> {
    const id = input.id ?? this.config.loginId;
    const password = input.password ?? this.config.loginPassword;

    if (!id || !password) {
      throw new Error("AdWhale login requires id/password arguments or ADWHALE_ID/ADWHALE_PASSWORD config.");
    }

    const response = await this.requestJson({
      endpoint: input.endpoint ?? "/service/auth/signin",
      method: "POST",
      bodyFormat: "form",
      body: {
        id,
        password,
        ...input.extraFields
      },
      headers: input.headers
    });

    return {
      response,
      session: this.sessionSnapshot()
    };
  }

  clearSession(): SessionSnapshot {
    this.cookies.clear();
    return this.sessionSnapshot();
  }

  sessionSnapshot(): SessionSnapshot {
    return {
      hasCookie: this.cookies.size > 0,
      cookieNames: [...this.cookies.keys()].sort()
    };
  }

  private buildUrl(
    endpoint: string,
    query?: Record<string, string | number | boolean | null | undefined>
  ): string {
    const url = new URL(endpoint, `${this.config.apiBaseUrl}/`);

    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== null && value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    return url.toString();
  }

  private buildHeaders(extraHeaders?: Record<string, string>, contentType?: string): HeadersInit {
    const headers: Record<string, string> = {
      Accept: "application/json, text/plain, */*",
      Origin: this.config.baseUrl,
      Referer: `${this.config.baseUrl}/`,
      ...extraHeaders
    };

    if (contentType) {
      headers["Content-Type"] = contentType;
    }

    const cookieHeader = this.cookieHeader();
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    if (this.config.authHeader) {
      headers.Authorization = this.config.authHeader;
    }

    if (this.config.csrfToken) {
      headers["X-CSRF-Token"] = this.config.csrfToken;
    }

    return headers;
  }

  private setCookieHeader(cookieHeader: string): void {
    for (const part of cookieHeader.split(";")) {
      const [name, ...valueParts] = part.trim().split("=");
      const value = valueParts.join("=");
      if (name && value) {
        this.cookies.set(name, value);
      }
    }
  }

  private captureResponseCookies(headers: Headers): void {
    for (const setCookie of getSetCookieHeaders(headers)) {
      const parsed = parseSetCookie(setCookie);
      if (!parsed) continue;

      if (parsed.expired) {
        this.cookies.delete(parsed.name);
      } else {
        this.cookies.set(parsed.name, parsed.value);
      }
    }
  }

  private cookieHeader(): string | undefined {
    if (this.cookies.size === 0) return undefined;

    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

export type SessionSnapshot = {
  hasCookie: boolean;
  cookieNames: string[];
};

type EncodedBody = {
  body?: BodyInit;
  contentType?: string;
};

type HeadersWithSetCookie = Headers & {
  getSetCookie?: () => string[];
};

function encodeBody(body: unknown, bodyFormat: RequestJsonInput["bodyFormat"]): EncodedBody {
  if (body === undefined) return {};

  if (bodyFormat === "form") {
    return {
      body: encodeFormBody(body),
      contentType: "application/x-www-form-urlencoded"
    };
  }

  return {
    body: JSON.stringify(body),
    contentType: "application/json"
  };
}

function encodeFormBody(body: unknown): string {
  if (!isRecord(body)) {
    throw new Error("Form body must be an object");
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(body)) {
    if (value !== null && value !== undefined) {
      params.set(key, String(value));
    }
  }
  return params.toString();
}

function getSetCookieHeaders(headers: Headers): string[] {
  const headersWithSetCookie: HeadersWithSetCookie = headers;
  const setCookieHeaders = headersWithSetCookie.getSetCookie?.();
  if (setCookieHeaders && setCookieHeaders.length > 0) {
    return setCookieHeaders;
  }

  const combinedHeader = headers.get("set-cookie");
  return combinedHeader ? splitCombinedSetCookieHeader(combinedHeader) : [];
}

function splitCombinedSetCookieHeader(header: string): string[] {
  const cookies: string[] = [];
  let start = 0;
  let inExpires = false;

  for (let index = 0; index < header.length; index += 1) {
    const char = header[index];
    const upcoming = header.slice(index, index + 8).toLowerCase();

    if (upcoming === "expires=") {
      inExpires = true;
    } else if (inExpires && char === ";") {
      inExpires = false;
    } else if (!inExpires && char === ",") {
      cookies.push(header.slice(start, index).trim());
      start = index + 1;
    }
  }

  cookies.push(header.slice(start).trim());
  return cookies.filter(Boolean);
}

function parseSetCookie(setCookie: string): { name: string; value: string; expired: boolean } | undefined {
  const [cookiePair, ...attributes] = setCookie.split(";").map((part) => part.trim());
  const equalsIndex = cookiePair.indexOf("=");
  if (equalsIndex <= 0) return undefined;

  const name = cookiePair.slice(0, equalsIndex);
  const value = cookiePair.slice(equalsIndex + 1);
  const expired = attributes.some((attribute) => {
    const lower = attribute.toLowerCase();
    if (lower === "max-age=0" || lower === "max-age=-1") return true;
    if (!lower.startsWith("expires=")) return false;

    const expiresAt = Date.parse(attribute.slice("expires=".length));
    return Number.isFinite(expiresAt) && expiresAt <= Date.now();
  });

  return { name, value, expired };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMaybeJson(text: string): unknown {
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function truncate(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
}
