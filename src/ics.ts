import { DisposalRule, WASTE_LABEL, WasteType } from "./rules.js";
import { addDays, buildSchedule, rrule } from "./schedule.js";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const stamp = (date: string, time: string) => `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
// RFC 5545: 75 옥텟 줄 접기 (UTF-8 기준)
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > 73) { out.push(cur); cur = " "; bytes = 1; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n");
}

/** 같은 요일·시간의 품목을 한 일정으로 묶는다 */
export function groupTypes(rule: DisposalRule, types: WasteType[]) {
  const groups: { types: WasteType[]; days: string[]; start: string; end: string; endsNextDay: boolean }[] = [];
  for (const t of types) {
    const s = rule.schedule[t];
    if (!s.days.length || !s.start) continue;
    const g = groups.find((x) => x.start === s.start && x.end === s.end && x.days.join() === s.days.join());
    if (g) g.types.push(t);
    else groups.push({ types: [t], days: s.days, start: s.start, end: s.end, endsNextDay: s.endsNextDay });
  }
  return groups.map((g) => ({ ...g, title: `${g.types.map((t) => WASTE_LABEL[t]).join("·")} 배출`, rrule: rrule(g.days) }));
}

/** 반복 일정 + 미수거일 제외(EXDATE) + 전날 알림이 들어간 .ics */
export function buildIcs(rule: DisposalRule, from: string, types: WasteType[], horizonDays = 366): string {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//dongne-mcp//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(`${rule.sigungu} ${rule.targetArea} 쓰레기 배출`)}`, "X-WR-TIMEZONE:Asia/Seoul",
    "BEGIN:VTIMEZONE", "TZID:Asia/Seoul", "BEGIN:STANDARD", "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:KST", "END:STANDARD", "END:VTIMEZONE",
  ];
  const { entries } = buildSchedule(rule, from, horizonDays, types);
  for (const g of groupTypes(rule, types)) {
    const mine = entries.filter((e) => g.types.includes(e.type));
    const first = mine[0]?.date;
    if (!first) continue;
    const skipped = [...new Set(mine.filter((e) => e.status === "skip").map((e) => e.date))];
    const endDate = g.endsNextDay ? addDays(first, 1) : first;
    const uid = `${rule.sido}-${rule.sigungu}-${rule.areaName}-${g.types.join("-")}`.replace(/\s+/g, "");
    const desc = [
      `배출 장소: ${rule.place}`,
      ...g.types.map((t) => `${WASTE_LABEL[t]}: ${rule.schedule[t].method}`),
      `미수거일: ${rule.noCollection.text}`,
      `문의: ${rule.contact.department} ${rule.contact.phone}`,
      `출처: 행정안전부 생활쓰레기배출정보 표준데이터 (기준일 ${rule.dataDate})`,
    ].join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${Buffer.from(uid).toString("base64url")}@dongne-mcp`,
      `DTSTAMP:${stamp(from, "00:00")}Z`,
      `DTSTART;TZID=Asia/Seoul:${stamp(first, g.start)}`,
      `DTEND;TZID=Asia/Seoul:${stamp(endDate, g.end)}`,
      `RRULE:${g.rrule};UNTIL=${addDays(from, horizonDays).replace(/-/g, "")}T000000Z`,
      ...skipped.map((d) => `EXDATE;TZID=Asia/Seoul:${stamp(d, g.start)}`),
      `SUMMARY:${esc(g.title)}`,
      `LOCATION:${esc(rule.place)}`,
      `DESCRIPTION:${esc(desc)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(`내일 ${g.title}`)}`, "TRIGGER:-P1D", "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
