import { resolveAddress, ResolvedAddress } from "./address.js";
import { DisposalRule, RuleLookup, WASTE_LABEL, WasteType, findRules } from "./rules.js";
import { buildSchedule, ScheduleEntry, todayKst } from "./schedule.js";
import { groupTypes } from "./ics.js";

export const ALL_TYPES: WasteType[] = ["general", "food", "recycle"];

export function calendarUrl(rule: DisposalRule, dong: string | undefined, types: WasteType[] = ALL_TYPES): string | undefined {
  const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (!base) return undefined;
  const q = new URLSearchParams({ sido: rule.sido, sigungu: rule.sigungu, ...(dong ? { dong } : {}), types: types.join(",") });
  return `${base}/calendar.ics?${q}`;
}

const timeText = (s: { start: string; end: string; endsNextDay: boolean }) =>
  s.start ? `${s.start}~${s.endsNextDay ? "다음 날 " : ""}${s.end}` : "시간 정보 없음";

/** 규칙을 사람이 읽는 문장으로 (항상 같은 입력 → 같은 문장) */
export function describeRule(rule: DisposalRule): string {
  const lines = [`📍 ${rule.sido} ${rule.sigungu} ${rule.targetArea !== "없음" ? rule.targetArea : ""}`.trim()];
  for (const g of groupTypes(rule, ALL_TYPES))
    lines.push(`- ${g.types.map((t) => WASTE_LABEL[t]).join("·")}: ${g.days.join("·")} ${timeText(g)}`);
  lines.push(`- 배출 장소: ${rule.place || "정보 없음"}`);
  if (rule.noCollection.text) lines.push(`- 미수거일: ${rule.noCollection.text}`);
  if (rule.note) lines.push(`- 참고: ${rule.note}`);
  lines.push(`- 문의: ${rule.contact.department} ${rule.contact.phone}`);
  lines.push(`- 데이터 기준일: ${rule.dataDate} (행정안전부 생활쓰레기배출정보 표준데이터)`);
  return lines.join("\n");
}

export function describeEntries(entries: ScheduleEntry[]): string {
  return entries
    .map((e) => `${e.date.slice(5).replace("-", "/")}(${e.weekday}) ${e.label} ${e.status === "ok" ? `${e.start}~${e.endsNextDay ? "다음 날 " : ""}${e.end}` : `❌ 배출 불가 — ${e.reason}`}`)
    .join("\n");
}

export interface LookupResult {
  status: RuleLookup["level"] | "address_unknown";
  message: string;
  address: ResolvedAddress;
  rules: DisposalRule[];
  candidates?: string[];
  summary?: string;
  upcoming?: ScheduleEntry[];
  warnings?: string[];
  calendarUrl?: string;
}

export function lookupRules(addr: { sido?: string; sigungu?: string; bdong?: string; hdong?: string }): RuleLookup | null {
  if (!addr.sigungu) return null;
  return findRules({ sido: addr.sido, sigungu: addr.sigungu, dongs: [addr.bdong, addr.hdong].filter(Boolean) as string[] });
}

/** 원스톱: 주소 → 규칙 → 다가오는 배출일 → 캘린더 링크 */
export async function lookupByAddress(address: string, fromDate?: string, days = 7, types: WasteType[] = ALL_TYPES): Promise<LookupResult> {
  const resolved = await resolveAddress(address);
  const found = lookupRules(resolved);
  if (!found)
    return { status: "address_unknown", address: resolved, rules: [], message: "주소에서 구(시·군) 이름을 찾지 못했어요. '성북구 종암동'처럼 구와 동을 함께 알려 주세요." };
  const base: LookupResult = { status: found.level, message: found.message, address: resolved, rules: found.rules };
  if (found.level !== "dong" && found.level !== "sigungu") {
    // 후보가 많으면 규칙 전체 대신 동 이름 후보만 돌려준다
    if (found.rules.length > 3) {
      const candidates = found.rules.map((r) => r.targetArea);
      return { ...base, rules: [], candidates, summary: `${found.message}\n후보: ${candidates.join(", ")}` };
    }
    if (found.rules.length) base.summary = found.rules.map(describeRule).join("\n\n");
    return base;
  }
  const rule = found.rules[0];
  const from = fromDate ?? todayKst();
  const { entries, warnings } = buildSchedule(rule, from, days, types);
  return {
    ...base,
    summary: `${describeRule(rule)}\n\n🗓️ ${from}부터 ${days}일간 배출일\n${describeEntries(entries)}`,
    upcoming: entries,
    warnings,
    calendarUrl: calendarUrl(rule, resolved.bdong ?? resolved.hdong, types),
  };
}
