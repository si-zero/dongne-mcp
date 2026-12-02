import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { resolveAddress } from "./address.js";
import { HOLIDAYS, supportedYears } from "./holidays.js";
import { WasteType, findRules } from "./rules.js";
import { buildSchedule, todayKst } from "./schedule.js";
import { groupTypes } from "./ics.js";
import { ALL_TYPES, calendarUrl, describeEntries, describeRule, lookupByAddress } from "./service.js";

const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const dateArg = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("기준일 YYYY-MM-DD (생략하면 오늘, 한국 시간)");
const typesArg = z.array(z.enum(["general", "food", "recycle"])).describe("general=생활쓰레기, food=음식물, recycle=재활용 (생략하면 전부)");

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "dongne-mcp", version: "1.0.0" },
    {
      instructions:
        "동네살이: 주소 기준 쓰레기 배출 요일·시간·장소·미수거일을 공공데이터로 알려 준다. " +
        "사용자가 주소나 동네를 말하면 먼저 dongne_lookup을 호출하고, 결과의 summary를 바탕으로 답한다. " +
        "데이터 기준일과 문의처를 항상 함께 알려 주고, status가 ambiguous면 후보를 보여 주며 되묻고, not_found면 지어내지 말고 구청 문의를 안내한다. " +
        "일정 등록 요청에는 recurring(반복 규칙)과 skipped_dates를 캘린더 도구에 넘기거나 calendarUrl을 안내한다.",
    },
  );

  server.registerTool(
    "dongne_lookup",
    {
      title: "주소로 배출 규칙 한 번에 조회",
      description: "주소/동네 문장 하나로 배출 규칙, 앞으로의 배출일(미수거일 반영), 캘린더 구독 링크를 한 번에 돌려준다. 대부분의 질문은 이 도구 하나로 충분하다.",
      inputSchema: {
        address: z.string().min(2).describe("예: '서울 성북구 종암동', '성북구 길음1동', 도로명 주소"),
        from_date: dateArg.optional(),
        days: z.number().int().min(1).max(62).optional().describe("며칠치 배출일을 볼지 (기본 7)"),
        types: typesArg.optional(),
      },
    },
    async ({ address, from_date, days, types }) => json(await lookupByAddress(address, from_date, days ?? 7, (types as WasteType[]) ?? ALL_TYPES)),
  );

  server.registerTool(
    "resolve_address",
    {
      title: "주소 → 행정구역",
      description: "주소나 장소명을 시도·시군구·법정동·행정동으로 바꾼다 (카카오 로컬 API, 키가 없으면 문장에서 추출).",
      inputSchema: { address: z.string().min(2) },
    },
    async ({ address }) => json(await resolveAddress(address)),
  );

  server.registerTool(
    "get_disposal_rules",
    {
      title: "배출 규칙 조회",
      description: "시군구와 동 이름으로 생활쓰레기·음식물·재활용 배출 요일·시간·장소·방법, 미수거일, 대형폐기물 안내, 문의처, 데이터 기준일을 조회한다.",
      inputSchema: {
        sigungu: z.string().describe("예: 성북구"),
        sido: z.string().optional().describe("예: 서울특별시 (동명 시군구 구분용)"),
        dong: z.string().optional().describe("법정동 또는 행정동 이름, 예: 종암동"),
      },
    },
    async ({ sigungu, sido, dong }) => {
      const r = findRules({ sido, sigungu, dongs: dong ? [dong] : [] });
      return json({ status: r.level, message: r.message, rules: r.rules, summary: r.rules.map(describeRule).join("\n\n") || undefined });
    },
  );

  server.registerTool(
    "build_schedule",
    {
      title: "배출 일정 계산",
      description: "기간 안의 배출일 목록(미수거일·공휴일 반영), 캘린더 반복 규칙(RRULE), 제외 날짜, .ics 구독 링크를 만든다.",
      inputSchema: {
        sigungu: z.string(),
        sido: z.string().optional(),
        dong: z.string().optional(),
        from_date: dateArg.optional(),
        days: z.number().int().min(1).max(366).optional().describe("기간(일), 기본 14"),
        types: typesArg.optional(),
      },
    },
    async ({ sigungu, sido, dong, from_date, days, types }) => {
      const found = findRules({ sido, sigungu, dongs: dong ? [dong] : [] });
      if (found.level !== "dong" && found.level !== "sigungu")
        return json({ status: found.level, message: found.message, candidates: found.rules.map((r) => r.targetArea) });
      const rule = found.rules[0];
      const t = (types as WasteType[]) ?? ALL_TYPES;
      const from = from_date ?? todayKst();
      const { entries, warnings } = buildSchedule(rule, from, days ?? 14, t);
      return json({
        status: found.level,
        from,
        recurring: groupTypes(rule, t).map((g) => ({ title: g.title, days: g.days, start: g.start, end: g.end, endsNextDay: g.endsNextDay, rrule: g.rrule, timezone: "Asia/Seoul" })),
        skipped_dates: entries.filter((e) => e.status === "skip").map((e) => ({ date: e.date, type: e.type, reason: e.reason })),
        entries,
        summary: describeEntries(entries),
        warnings,
        calendarUrl: calendarUrl(rule, dong, t),
        dataDate: rule.dataDate,
      });
    },
  );

  server.registerTool(
    "get_holidays",
    {
      title: "공휴일 목록",
      description: `관공서 공휴일·대체공휴일 목록 (지원 연도: ${supportedYears().join(", ")})`,
      inputSchema: { year: z.number().int() },
    },
    async ({ year }) => json(HOLIDAYS[year] ? { year, holidays: HOLIDAYS[year] } : { year, holidays: [], message: `${year}년은 아직 지원하지 않아요.` }),
  );

  return server;
}
