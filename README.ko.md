# mcp-adwhale

[English](README.md) | **한국어**

MCP 클라이언트에서 AdWhale 대시보드 API를 호출하는 로컬 MCP 서버입니다.

Claude, Codex 등 MCP 클라이언트에서 "이번주 내 프로젝트 매체에서 가장 성적이 좋은 지면 알려줘" 같은 질문을 하면 AdWhale 리포트 데이터를 받아 답합니다. stdio로 동작합니다.

## 요구사항

- Node.js 20 이상
- AdWhale 계정(ID/비밀번호) 또는 로그인된 브라우저의 세션 쿠키

## 설치

```bash
npm install
npm run build
```

## NPM 패키지

배포된 패키지는 MCP 클라이언트에서 `npx`로 바로 실행할 수 있습니다.

```bash
npx -y mcp-adwhale
```

새 버전을 배포하기 전:

```bash
npm run build
npm pack --dry-run
npm publish --access public
```

## 인증

인증은 두 가지 방법 중 하나를 쓰면 됩니다. MCP 설정에 넣은 계정으로 로그인하거나, 브라우저 세션 쿠키를 넣어 시작합니다.

### 1) 계정으로 로그인

base URL과 계정 정보를 설정합니다.

```bash
export ADWHALE_BASE_URL="https://adwhale.net"
export ADWHALE_ID="your-adwhale-id"
export ADWHALE_PASSWORD="your-adwhale-password"
```

그다음 `adwhale_login`을 인자 없이 호출합니다.

```json
{}
```

서버는 응답으로 받은 세션 쿠키를 메모리에 저장하고 이후 tool 호출에 재사용합니다.

### 2) 브라우저 세션 쿠키 사용

로그인된 브라우저 세션으로 인증을 시작할 수도 있습니다.

```bash
export ADWHALE_BASE_URL="https://adwhale.net"
export ADWHALE_COOKIE="_real_adwhale_center=..."
```

값은 반드시 `이름=값` 형식이어야 합니다. DevTools > Application > Cookies > `https://adwhale.net`에서 `_real_adwhale_center` 쿠키를 복사하세요. 값만 넣으면 인증되지 않습니다.

### 선택 환경변수

```bash
export ADWHALE_API_BASE_URL="https://adwhale.net"
export ADWHALE_AUTH_HEADER="Bearer ..."
export ADWHALE_CSRF_TOKEN="..."
```

## MCP 설정

배포된 npm 패키지 사용:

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

JSON 설정을 쓰는 MCP 클라이언트(로컬 빌드):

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

Codex/GPT `config.toml` 형식:

```toml
[mcp_servers.adwhale]
command = "npx"
args = ["-y", "mcp-adwhale"]
startup_timeout_sec = 15

[mcp_servers.adwhale.env]
ADWHALE_BASE_URL = "https://adwhale.net"
ADWHALE_ID = "your-adwhale-id"
ADWHALE_PASSWORD = "your-adwhale-password"
# adwhale_login 대신 기존 브라우저 세션을 쓰려면(선택)
# ADWHALE_COOKIE = "_real_adwhale_center=..."
```

로컬 개발 경로:

```toml
[mcp_servers.adwhale]
command = "node"
args = ["/absolute/path/to/mcp-adwhale/dist/index.js"]
startup_timeout_sec = 15

[mcp_servers.adwhale.env]
ADWHALE_BASE_URL = "https://adwhale.net"
ADWHALE_ID = "your-adwhale-id"
ADWHALE_PASSWORD = "your-adwhale-password"
# adwhale_login 대신 기존 브라우저 세션을 쓰려면(선택)
# ADWHALE_COOKIE = "_real_adwhale_center=..."
```

이 설정에서는 `adwhale_login`을 `{}`로 호출해 세션을 만듭니다. 비밀번호는 MCP 프로세스 환경변수에서만 읽으며, `adwhale://config`는 계정 정보가 설정됐는지 여부만 알려 줍니다.

## Tools

| Tool | 설명 |
|---|---|
| `adwhale_check_auth` | 대시보드 인증 확인 API를 호출합니다. |
| `adwhale_login` | 설정된 계정 또는 전달한 `id`/`password`로 로그인하고, 응답 쿠키를 메모리에 저장합니다. |
| `adwhale_logout` | 로그아웃을 호출하고 메모리의 세션 쿠키를 지웁니다. |
| `adwhale_session_status` | 메모리의 세션 상태를 민감정보 없이 알려 줍니다. |
| `adwhale_find_reports` | 필터를 넣어 리포트 API를 호출합니다. |
| `adwhale_report_overview` | AdWhale 리포트 화면처럼 합계, 일별 추이, APP/WEB·NETWORK·PLACEMENT·COUNTRY 상위 순위를 반환합니다. 기본 기간은 화면의 "최근7일"입니다. |
| `adwhale_media_report` | 키워드로 매체를 찾아 요약 매체 리포트를 반환합니다. 예시 질문은 "이번주 내 프로젝트 매체 데이터"입니다. |
| `adwhale_best_placement` | 키워드로 매체를 찾아 지면 리포트를 조회하고, 가장 좋은 지면과 바로 읽을 수 있는 답변을 반환합니다. 예시 질문은 "이번주 내 프로젝트 매체에서 가장 성적이 좋은 지면 알려줘"입니다. |
| `adwhale_best_network` | 키워드로 매체를 찾아 네트워크 리포트를 조회하고, 가장 좋은 네트워크와 바로 읽을 수 있는 답변을 반환합니다. 예시 질문은 "이번주 내 프로젝트 매체에서 가장 성적이 좋은 네트워크 알려줘"입니다. |
| `adwhale_select_options` | 공통 선택 목록 API(`type`: environment, media, network, country, placement)를 호출합니다. |
| `adwhale_api_request` | 임의의 대시보드 API를 호출하는 범용 tool입니다. |

매체 리포트 예시:

```json
{
  "keyword": "내 프로젝트",
  "dateRange": "this_week"
}
```

리포트 개요 예시:

```json
{}
```

기본값은 전체 매체, `dateRange=last_7_days`로 리포트 화면의 `최근7일` 버튼과 같습니다. 특정 매체로 좁히려면 `keyword`를 넣으세요.

최고 지면 예시:

```json
{}
```

`keyword`에는 본인 프로젝트 이름을 넣으세요(위 예시의 `내 프로젝트` 자리). `dateRange` 기본값은 `this_week`, `metric` 기본값은 `krwRevenue`입니다. 순위 기준은 `metric`으로 바꿀 수 있습니다. 예: `krwEcpm`, `ctr`, `impression`, `click`, `request`.

최고 네트워크 예시:

```json
{}
```

`adwhale_best_placement`와 같은 기본값과 순위 기준을 씁니다.

기본 API 경로는 Chrome에서 확인한 AdWhale 앱 번들을 기준으로 합니다.

- `/service/auth/signin`
- `/service/auth/checkAuth`
- `/service/report/findReports`
- `/service/home/getEnvironmentInfo`
- `/service/media/findMediaSelectList`
- `/service/network/findNetworkSelectList`
- `/service/country/findCountrySelectList`
- `/service/placement/findPlacementSelectList`

## 보안

- 실제 계정 정보나 쿠키를 절대 커밋하지 마세요. `.env`와 `.env.*`는 git에서 제외돼 있습니다. 비밀값은 MCP 클라이언트의 `env` 블록이나 셸 환경변수에 두세요.
- 세션 쿠키는 메모리에만 보관되며 `adwhale_logout` 호출이나 프로세스 종료 시 지워집니다.
- `adwhale_api_request`는 사용자 세션으로 모든 대시보드 API를 호출할 수 있습니다. 신뢰하는 MCP 클라이언트에만 이 서버를 연결하세요.
