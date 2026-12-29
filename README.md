# mcp-adwhale

**English** | [한국어](README.ko.md)

Local MCP server for calling AdWhale dashboard APIs from an MCP client.

Ask questions like "이번주 내 프로젝트 매체에서 가장 성적이 좋은 지면 알려줘" from Claude, Codex, or any MCP client and get AdWhale report data back. Runs over stdio.

## Requirements

- Node.js >= 20
- An AdWhale account (ID/password) or a logged-in browser session cookie

## Setup

```bash
npm install
npm run build
```

## NPM package

After the package is published, MCP clients can run it with `npx`:

```bash
npx -y mcp-adwhale
```

Before publishing a new version:

```bash
npm run build
npm pack --dry-run
npm publish --access public
```

You can either log in through configured MCP credentials or seed the server with a browser session cookie.

For MCP login, configure the base URL and credentials:

```bash
export ADWHALE_BASE_URL="https://adwhale.net"
export ADWHALE_ID="your-adwhale-id"
export ADWHALE_PASSWORD="your-adwhale-password"
```

Then call `adwhale_login` with no arguments:

```json
{}
```

The server stores the returned session cookies in memory and reuses them for later MCP tool calls.

To seed authentication from a logged-in browser session instead:

```bash
export ADWHALE_BASE_URL="https://adwhale.net"
export ADWHALE_COOKIE="_real_adwhale_center=..."
```

The value must be in `name=value` form. Copy the `_real_adwhale_center` cookie from DevTools > Application > Cookies > `https://adwhale.net`; the value alone will not authenticate.

Optional:

```bash
export ADWHALE_API_BASE_URL="https://adwhale.net"
export ADWHALE_AUTH_HEADER="Bearer ..."
export ADWHALE_CSRF_TOKEN="..."
```

## MCP config

Published npm package:

```json
{
  "mcpServers": {
    "adwhale": {
      "command": "npx",
      "args": ["-y", "mcp-adwhale"],
      "env": {
        "ADWHALE_BASE_URL": "https://adwhale.net",
        "ADWHALE_ID": "your-adwhale-id",
        "ADWHALE_PASSWORD": "your-adwhale-password"
      }
    }
  }
}
```

JSON-style MCP clients:

```json
{
  "mcpServers": {
    "adwhale": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-adwhale/dist/index.js"],
      "env": {
        "ADWHALE_BASE_URL": "https://adwhale.net",
        "ADWHALE_ID": "your-adwhale-id",
        "ADWHALE_PASSWORD": "your-adwhale-password"
      }
    }
  }
}
```

Codex/GPT `config.toml` style:

```toml
[mcp_servers.adwhale]
command = "npx"
args = ["-y", "mcp-adwhale"]
startup_timeout_sec = 15

[mcp_servers.adwhale.env]
ADWHALE_BASE_URL = "https://adwhale.net"
ADWHALE_ID = "your-adwhale-id"
ADWHALE_PASSWORD = "your-adwhale-password"
# Optional if you want to seed an existing browser session instead of calling adwhale_login.
# ADWHALE_COOKIE = "_real_adwhale_center=..."
```

Local development path:

```toml
[mcp_servers.adwhale]
command = "node"
args = ["/absolute/path/to/mcp-adwhale/dist/index.js"]
startup_timeout_sec = 15

[mcp_servers.adwhale.env]
ADWHALE_BASE_URL = "https://adwhale.net"
ADWHALE_ID = "your-adwhale-id"
ADWHALE_PASSWORD = "your-adwhale-password"
# Optional if you want to seed an existing browser session instead of calling adwhale_login.
# ADWHALE_COOKIE = "_real_adwhale_center=..."
```

With this config, call `adwhale_login` with `{}` to create the session. The password is only read from the MCP process environment; `adwhale://config` reports only whether credentials are configured.

## Tools

- `adwhale_check_auth`: calls the dashboard auth endpoint.
- `adwhale_login`: signs in with configured credentials or provided `id`/`password`, stores response cookies in memory.
- `adwhale_logout`: calls logout and clears in-memory session cookies.
- `adwhale_session_status`: reports sanitized in-memory session state.
- `adwhale_find_reports`: calls the report endpoint with filters.
- `adwhale_report_overview`: mirrors the AdWhale report page with totals, daily trend rows, and top APP/WEB, NETWORK, PLACEMENT, COUNTRY rankings. Defaults to the UI's "최근7일" range.
- `adwhale_media_report`: resolves media options by keyword and returns a summarized media report. Example prompt: "이번주 내 프로젝트 매체 데이터".
- `adwhale_best_placement`: resolves media options by keyword, fetches a placement report, and returns the best placement plus a ready-to-read answer. Example prompt: "이번주 내 프로젝트 매체에서 가장 성적이 좋은 지면 알려줘".
- `adwhale_best_network`: resolves media options by keyword, fetches a network report, and returns the best network plus a ready-to-read answer. Example prompt: "이번주 내 프로젝트 매체에서 가장 성적이 좋은 네트워크 알려줘".
- `adwhale_select_options`: calls common select-list endpoints.
- `adwhale_api_request`: escape hatch for any dashboard API endpoint.

Media report example:

```json
{
  "keyword": "내 프로젝트",
  "dateRange": "this_week"
}
```

Report overview example:

```json
{}
```

This defaults to all media and `dateRange=last_7_days`, matching the report page's `최근7일` button. Use `keyword` to narrow the overview to a media name.

Best placement example:

```json
{}
```

Pass your project name as `keyword` (shown as `내 프로젝트` in the example above); `dateRange` defaults to `this_week` and `metric` to `krwRevenue`. You can change the ranking metric with `metric`, for example `krwEcpm`, `ctr`, `impression`, `click`, or `request`.

Best network example:

```json
{}
```

This uses the same defaults and ranking metrics as `adwhale_best_placement`.

The endpoint defaults are based on the AdWhale app bundle observed in Chrome:

- `/service/auth/signin`
- `/service/auth/checkAuth`
- `/service/report/findReports`
- `/service/home/getEnvironmentInfo`
- `/service/media/findMediaSelectList`
- `/service/network/findNetworkSelectList`
- `/service/country/findCountrySelectList`
- `/service/placement/findPlacementSelectList`

## Security

- Never commit real credentials or cookies. `.env` and `.env.*` are git-ignored; keep secrets in your MCP client's `env` block or shell environment.
- Session cookies are kept in memory only and are cleared on `adwhale_logout` or process exit.
- `adwhale_api_request` can call any dashboard endpoint with your session. Only expose this server to MCP clients you trust.
