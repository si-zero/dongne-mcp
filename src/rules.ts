import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export type WasteType = "general" | "food" | "recycle";
export const WASTE_LABEL: Record<WasteType, string> = { general: "생활쓰레기", food: "음식물쓰레기", recycle: "재활용품" };
export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const; // index = Date.getUTCDay()

interface RawRule {
  id: string; sido: string; sigungu: string; areaName: string; targetArea: string;
  placeType: string; place: string;
  method: { general: string; food: string; recycle: string; bulky: string };
  bulkyPlace: string;
  days: Record<WasteType, string>;
  time: Record<WasteType | "bulky", [string, string]>;
  noCollection: string; department: string; phone: string; dataDate: string;
}

/** 미수거일 문구를 구조화한 규칙. 원문이 사전에 없으면 null(원문만 안내). */
export interface NoCollectionRule {
  weekdays?: number[];          // 이 요일에는 배출하지 않음
  holidays?: boolean;           // 공휴일 당일 배출하지 않음
  seollalChuseok?: boolean;     // 설·추석 연휴 당일 배출하지 않음
  dayBeforeHoliday?: { holidayWeekdays?: number[] }; // 공휴일 전날 배출하지 않음 (해당 공휴일 요일 한정 가능)
}

const norm = (s: string) => s.replace(/\s+/g, "");

// 서울 데이터에 등장하는 미수거일 문구 사전 (공백 제거 후 일치)
const NO_COLLECTION_DICT: Record<string, NoCollectionRule> = {
  [norm("설 명절+추석 명절+공휴일 전날")]: { seollalChuseok: true, dayBeforeHoliday: {} },
  [norm("매주 토요일, 공휴일(수, 목인 경우) 전일, 설 및 추석 명절")]: { weekdays: [6], seollalChuseok: true, dayBeforeHoliday: { holidayWeekdays: [3, 4] } },
  [norm("공휴일, 일요일")]: { weekdays: [0], holidays: true },
  [norm("토요일")]: { weekdays: [6] },
  [norm("토요일, 공휴일")]: { weekdays: [6], holidays: true },
  [norm("토요일+공휴일")]: { weekdays: [6], holidays: true },
  [norm("일요일+법정공휴일")]: { weekdays: [0], holidays: true },
  [norm("토요일 및 공휴일 전일")]: { weekdays: [6], dayBeforeHoliday: {} },
  [norm("공휴일 전날 및 토요일")]: { weekdays: [6], dayBeforeHoliday: {} },
  [norm("토+명절")]: { weekdays: [6], seollalChuseok: true },
  [norm("토+구정연휴+추석연휴")]: { weekdays: [6], seollalChuseok: true },
  [norm("토+일+설연휴+추석연휴")]: { weekdays: [6, 0], seollalChuseok: true },
  [norm("명절")]: { seollalChuseok: true },
  [norm("금요일+토요일")]: { weekdays: [5, 6] },
};

export function parseNoCollection(text: string): NoCollectionRule | null {
  return NO_COLLECTION_DICT[norm(text)] ?? null;
}

/** "일+월+수" → [0,1,3] (정렬) */
export function parseDays(text: string): number[] {
  const set = new Set<number>();
  for (const t of text.split(/[+,\s]+/)) {
    const i = WEEKDAYS.indexOf(t.trim().charAt(0) as (typeof WEEKDAYS)[number]);
    if (t.trim() && i >= 0) set.add(i);
  }
  return [...set].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // 월요일부터
}

export interface DisposalRule {
  sido: string; sigungu: string; areaName: string; targetArea: string;
  place: string; placeType: string;
  schedule: Record<WasteType, { days: string[]; start: string; end: string; endsNextDay: boolean; method: string }>;
  bulky: { method: string; place: string; start: string; end: string };
  noCollection: { text: string; rule: NoCollectionRule | null };
  contact: { department: string; phone: string };
  dataDate: string;
  note?: string;
}

const here = dirname(fileURLToPath(import.meta.url));
const raw: RawRule[] = JSON.parse(readFileSync(join(here, "..", "data", "disposal-rules.json"), "utf8")).rules;

function toRule(r: RawRule, note?: string): DisposalRule {
  const sched = {} as DisposalRule["schedule"];
  for (const t of ["general", "food", "recycle"] as WasteType[]) {
    const [start, end] = r.time[t];
    sched[t] = {
      days: parseDays(r.days[t]).map((d) => WEEKDAYS[d]),
      start, end,
      endsNextDay: !!start && !!end && end <= start,
      method: r.method[t],
    };
  }
  return {
    sido: r.sido, sigungu: r.sigungu, areaName: r.areaName, targetArea: r.targetArea,
    place: r.place, placeType: r.placeType, schedule: sched,
    bulky: { method: r.method.bulky, place: r.bulkyPlace, start: r.time.bulky[0], end: r.time.bulky[1] },
    noCollection: { text: r.noCollection, rule: parseNoCollection(r.noCollection) },
    contact: { department: r.department, phone: r.phone },
    dataDate: r.dataDate,
    ...(note ? { note } : {}),
  };
}

/** 관리구역대상지역명 → 동 토큰 목록 ({base, note}) */
export function areaTokens(target: string): { base: string; note?: string }[] {
  const out: { base: string; note?: string }[] = [];
  for (const piece of target.split(/[+,]/)) {
    const p = piece.trim();
    if (!p) continue;
    const m = p.match(/^([^\s(]+?)(?:\s*일부)?\s*(?:\((.*)\))?$/);
    const base = (m?.[1] ?? p).trim();
    const note = [p.includes("일부") ? "일부 지역" : "", m?.[2] ?? ""].filter(Boolean).join(" · ") || undefined;
    out.push({ base, note });
    // "상계6.7동" → 상계6동, 상계7동
    const dot = base.match(/^(\D+)(\d+(?:\.\d+)+)(동|가)$/);
    if (dot) for (const n of dot[2].split(".")) out.push({ base: `${dot[1]}${n}${dot[3]}`, note });
  }
  return out;
}

export const SIDO_ALIASES: Record<string, string> = {
  서울: "서울특별시", 부산: "부산광역시", 대구: "대구광역시", 인천: "인천광역시", 광주: "광주광역시",
  대전: "대전광역시", 울산: "울산광역시", 세종: "세종특별자치시", 경기: "경기도", 강원: "강원특별자치도",
  충북: "충청북도", 충남: "충청남도", 전북: "전북특별자치도", 전남: "전라남도", 경북: "경상북도", 경남: "경상남도",
  제주: "제주특별자치도",
};
const sidoNames = new Set(raw.map((r) => r.sido));
export function normalizeSido(s?: string): string | undefined {
  if (!s) return undefined;
  const t = s.trim();
  if (sidoNames.has(t)) return t;
  if (SIDO_ALIASES[t]) return SIDO_ALIASES[t];
  for (const name of sidoNames) if (name.startsWith(t)) return name;
  return t;
}

export function sidosForSigungu(sigungu: string): string[] {
  return [...new Set(raw.filter((r) => r.sigungu === sigungu).map((r) => r.sido))];
}
export const knownSigungu = (name: string) => raw.some((r) => r.sigungu === name);

export type MatchLevel = "dong" | "sigungu" | "ambiguous" | "not_found";
export interface RuleLookup {
  level: MatchLevel;
  rules: DisposalRule[];
  message: string;
  query: { sido?: string; sigungu: string; dongs: string[] };
}

const sameSchedule = (a: DisposalRule, b: DisposalRule) =>
  JSON.stringify([a.schedule, a.noCollection.text, a.place]) === JSON.stringify([b.schedule, b.noCollection.text, b.place]);

/** 시군구 + 동(법정동/행정동 후보) → 배출 규칙 */
export function findRules(input: { sido?: string; sigungu: string; dongs?: string[] }): RuleLookup {
  const sigungu = input.sigungu.trim();
  let sido = normalizeSido(input.sido);
  const dongs = (input.dongs ?? []).map((d) => d.trim()).filter(Boolean);
  const query = { sido, sigungu, dongs };

  if (!sido) {
    const cands = sidosForSigungu(sigungu);
    if (cands.length === 1) sido = cands[0];
    else if (cands.length > 1)
      return { level: "ambiguous", rules: [], query, message: `'${sigungu}'는 여러 시도에 있어요(${cands.join(", ")}). 시도를 함께 알려 주세요.` };
  }
  const inGu = raw.filter((r) => r.sigungu === sigungu && (!sido || r.sido === sido));
  if (inGu.length === 0)
    return { level: "not_found", rules: [], query: { ...query, sido }, message: `${sido ?? ""} ${sigungu}의 배출 정보가 표준데이터에 없어요. 구청 청소 담당 부서에 문의해 주세요.`.trim() };

  if (dongs.length) {
    const hits: DisposalRule[] = [];
    for (const r of inGu) {
      const tok = areaTokens(r.targetArea).find((t) => dongs.includes(t.base));
      if (tok) hits.push(toRule(r, tok.note));
    }
    if (hits.length === 1 || (hits.length > 1 && hits.every((h) => sameSchedule(h, hits[0]))))
      return { level: "dong", rules: [hits[0]], query: { ...query, sido }, message: `${sido} ${sigungu} ${dongs[0]} 기준 배출 규칙이에요.` };
    if (hits.length > 1)
      return { level: "ambiguous", rules: hits, query: { ...query, sido }, message: `같은 동 안에서도 구역별로 규칙이 달라요. 아래 구역 설명(도로·단지)을 보고 해당하는 것을 골라 주세요.` };
  }
  if (inGu.length === 1)
    return { level: "sigungu", rules: [toRule(inGu[0])], query: { ...query, sido }, message: `${sido} ${sigungu}는 구 전체에 같은 배출 규칙이 적용돼요.` };
  const all = inGu.map((r) => toRule(r));
  if (all.every((h) => sameSchedule(h, all[0])))
    return { level: "sigungu", rules: [all[0]], query: { ...query, sido }, message: `${sido} ${sigungu}는 구역이 나뉘어 있지만 배출 요일·시간이 모두 같아요.` };
  return {
    level: "ambiguous", rules: all, query: { ...query, sido },
    message: dongs.length
      ? `${dongs.join("/")}에 해당하는 구역을 찾지 못했어요. 아래 구역 중 해당하는 곳을 알려 주세요.`
      : `${sigungu}는 동마다 배출 요일이 달라요. 동 이름을 알려 주세요.`,
  };
}
