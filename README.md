# dongne-mcp
주소 하나만 넣으면 우리 집 기준 쓰레기 배출 요일·시간·장소와 미수거일을 찾아 톡캘린더에 반복 일정으로 등록하고, 배출 전날 알려주는 AI 에이전트입니다.

## 동네살이 MCP 서버 (dongne-mcp)

주소 하나로 우리 집 기준 쓰레기 배출 요일·시간·장소·미수거일을 알려 주고, 캘린더 반복 일정까지 만들어 주는 MCP 서버입니다. 2026 비 마이 에이전트(Be My Agent) 공모전 출품작입니다.

### 제공 도구

| 도구 | 하는 일 |
| --- | --- |
| `dongne_lookup` | 주소 한 줄 → 배출 규칙 + 앞으로의 배출일(미수거일 반영) + 캘린더 구독 링크 (원스톱) |
| `resolve_address` | 주소·장소명 → 시도·시군구·법정동·행정동 (카카오 로컬 API) |
| `get_disposal_rules` | 시군구·동 → 품목별 요일·시간·장소·방법, 미수거일, 대형폐기물, 문의처, 데이터 기준일 |
| `build_schedule` | 기간 내 배출일, 반복 규칙(RRULE), 제외 날짜, .ics 링크 |
| `get_holidays` | 관공서 공휴일·대체공휴일 (2026, 2027) |

HTTP 엔드포인트

- `POST /mcp` — MCP Streamable HTTP (stateless)
- `GET /calendar.ics?sigungu=성북구&dong=길음1동` — 캘린더 구독용 .ics (미수거일 제외, 전날 알림)
- `GET /healthz`

### 실행

```bash
npm install
cp .env.example .env   # 키 입력 (선택)
npm run dev            # 개발: http://localhost:3000/mcp
npm test               # 기획서 테스트 시나리오 TC-1 ~ TC-7
npm run build && npm start
```

Docker

```bash
docker build -t dongne-mcp .
docker run -p 3000:3000 --env-file .env dongne-mcp
```

환경 변수 (`.env.example` 참고, 키는 저장소에 커밋하지 않습니다)

| 이름 | 설명 |
| --- | --- |
| `KAKAO_REST_API_KEY` | 카카오 로컬 API 키. 없으면 문장에서 구·동을 추출 |
| `PUBLIC_BASE_URL` | 외부 접근 주소 (캘린더 링크 생성용) |
| `MCP_AUTH_TOKEN` | 설정 시 `/mcp`에 `Authorization: Bearer` 필요 |
| `PORT` | 기본 3000 |

### 데이터

- 원본: [행정안전부 생활쓰레기배출정보 표준데이터](https://www.data.go.kr/data/15025450/standard.do) (이용허락범위 제한 없음) → `data/raw/`
- 갱신: 새 CSV를 `data/raw/household_waste_info.csv`로 바꾸고 `npm run build-data`
- 미수거일 문구는 `src/rules.ts`의 사전으로 구조화합니다. 사전에 없는 문구는 원문을 그대로 안내합니다.
- 공휴일은 `src/holidays.ts` (2026 월력요항 + 노동절·제헌절 지정, 2027 월력요항). 임시공휴일은 지정되면 추가합니다.

### 설계 원칙

- LLM은 의도 파악과 문장 정리만 맡고, 주소 매칭·규칙 조회·날짜 계산은 코드로 처리해 같은 입력에 항상 같은 결과를 냅니다.
- 데이터에 없는 지역은 지어내지 않고 구청 문의를 안내하며, 모든 답에 데이터 기준일을 표시합니다.
