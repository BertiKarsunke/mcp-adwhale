export type AdWhaleConfig = {
  baseUrl: string;
  apiBaseUrl: string;
  loginId?: string;
  loginPassword?: string;
  cookie?: string;
  authHeader?: string;
  csrfToken?: string;
  timeoutMs: number;
};

function readUrl(name: string, fallback: string): string {
  const value = process.env[name]?.trim() || fallback;
  try {
    return new URL(value).toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }
}

function readTimeout(): number {
  const raw = process.env.ADWHALE_TIMEOUT_MS?.trim();
  if (!raw) return 15000;

  const timeout = Number(raw);
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new Error("ADWHALE_TIMEOUT_MS must be a positive number");
  }
  return timeout;
}

export function loadConfig(): AdWhaleConfig {
  const baseUrl = readUrl("ADWHALE_BASE_URL", "https://adwhale.net");

  return {
    baseUrl,
    apiBaseUrl: readUrl("ADWHALE_API_BASE_URL", baseUrl),
    loginId: process.env.ADWHALE_ID?.trim() || undefined,
    loginPassword: process.env.ADWHALE_PASSWORD?.trim() || undefined,
    cookie: process.env.ADWHALE_COOKIE?.trim() || undefined,
    authHeader: process.env.ADWHALE_AUTH_HEADER?.trim() || undefined,
    csrfToken: process.env.ADWHALE_CSRF_TOKEN?.trim() || undefined,
    timeoutMs: readTimeout()
  };
}

export function describeConfig(config: AdWhaleConfig): string {
  return JSON.stringify(
    {
      baseUrl: config.baseUrl,
      apiBaseUrl: config.apiBaseUrl,
      hasLoginCredentials: Boolean(config.loginId && config.loginPassword),
      hasCookie: Boolean(config.cookie),
      hasAuthHeader: Boolean(config.authHeader),
      hasCsrfToken: Boolean(config.csrfToken),
      timeoutMs: config.timeoutMs
    },
    null,
    2
  );
}
