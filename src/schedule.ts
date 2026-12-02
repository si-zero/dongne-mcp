import { holidayOn, isSeollalOrChuseok, yearSupported } from "./holidays.js";
import { DisposalRule, WASTE_LABEL, WEEKDAYS, WasteType } from "./rules.js";

const DAY_MS = 86_400_000;
export const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
export const fmt = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fmt(new Date(toDate(s).getTime() + n * DAY_MS));
export const weekday = (s: string) => toDate(s).getUTCDay();
/** 한국 시간 기준 오늘 */
export const todayKst = () => fmt(new Date(Date.now() + 9 * 3_600_000));

export interface ScheduleEntry {
  date: string;
  weekday: string;
  type: WasteType;
  label: string;
  start: string;
  end: string;
  endsNextDay: boolean;
  status: "ok" | "skip";
  reason?: string;
}

/** 이 날짜에 배출하면 안 되는 이유 (없으면 undefined) */
export function skipReason(rule: DisposalRule, date: string): string | undefined {
  const r = rule.noCollection.rule;
  if (!r) return undefined;
  const wd = weekday(date);
  if (r.weekdays?.includes(wd)) return `매주 ${WEEKDAYS[wd]}요일은 미수거일`;
  const h = holidayOn(date);
  if (r.holidays && h) return `${h.name}(공휴일)은 미수거일`;
  if (r.seollalChuseok && isSeollalOrChuseok(date)) return `${h?.name}은 미수거일`;
  if (r.dayBeforeHoliday) {
    const next = addDays(date, 1);
    const nh = holidayOn(next);
    const allowed = r.dayBeforeHoliday.holidayWeekdays;
    if (nh && (!allowed || allowed.includes(weekday(next))))
      return `다음 날이 ${nh.name}(${Number(next.slice(5, 7))}/${Number(next.slice(8))})이라 미수거일`;
  }
  return undefined;
}

export function buildSchedule(rule: DisposalRule, from: string, days: number, types: WasteType[]): {
  entries: ScheduleEntry[];
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!rule.noCollection.rule && rule.noCollection.text)
    warnings.push(`미수거일 문구("${rule.noCollection.text}")는 자동 계산하지 못해 원문을 확인해야 해요.`);
  const entries: ScheduleEntry[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    if (!yearSupported(date) && !warnings.some((w) => w.startsWith("공휴일")))
      warnings.push(`공휴일 정보는 ${date.slice(0, 4)}년을 아직 지원하지 않아 공휴일 관련 미수거일이 빠질 수 있어요.`);
    const wd = WEEKDAYS[weekday(date)];
    for (const t of types) {
      const s = rule.schedule[t];
      if (!s.days.includes(wd)) continue;
      const reason = skipReason(rule, date);
      entries.push({
        date, weekday: wd, type: t, label: WASTE_LABEL[t],
        start: s.start, end: s.end, endsNextDay: s.endsNextDay,
        status: reason ? "skip" : "ok",
        ...(reason ? { reason } : {}),
      });
    }
  }
  return { entries, warnings };
}

const BYDAY: Record<string, string> = { 일: "SU", 월: "MO", 화: "TU", 수: "WE", 목: "TH", 금: "FR", 토: "SA" };
export const rrule = (days: string[]) => `FREQ=WEEKLY;BYDAY=${days.map((d) => BYDAY[d]).join(",")}`;
