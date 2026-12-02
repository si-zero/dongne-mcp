// 관공서 공휴일 (대체공휴일 포함)
// 기준: 2026년 월력요항 + 노동절·제헌절 공휴일 지정(2026.4), 2027년 월력요항(우주항공청, 2026.6.29 발표)
// 선거일·임시공휴일은 지정되면 여기에 추가한다.

export type HolidayKind = "national" | "seollal" | "chuseok" | "substitute" | "election";

export interface Holiday {
  date: string; // YYYY-MM-DD
  name: string;
  kind: HolidayKind;
}

const H = (date: string, name: string, kind: HolidayKind = "national"): Holiday => ({ date, name, kind });

export const HOLIDAYS: Record<number, Holiday[]> = {
  2026: [
    H("2026-01-01", "신정"),
    H("2026-02-16", "설날 연휴", "seollal"),
    H("2026-02-17", "설날", "seollal"),
    H("2026-02-18", "설날 연휴", "seollal"),
    H("2026-03-01", "삼일절"),
    H("2026-03-02", "대체공휴일(삼일절)", "substitute"),
    H("2026-05-01", "노동절"),
    H("2026-05-05", "어린이날"),
    H("2026-05-24", "부처님오신날"),
    H("2026-05-25", "대체공휴일(부처님오신날)", "substitute"),
    H("2026-06-03", "전국동시지방선거", "election"),
    H("2026-06-06", "현충일"),
    H("2026-07-17", "제헌절"),
    H("2026-08-15", "광복절"),
    H("2026-08-17", "대체공휴일(광복절)", "substitute"),
    H("2026-09-24", "추석 연휴", "chuseok"),
    H("2026-09-25", "추석", "chuseok"),
    H("2026-09-26", "추석 연휴", "chuseok"),
    H("2026-10-03", "개천절"),
    H("2026-10-05", "대체공휴일(개천절)", "substitute"),
    H("2026-10-09", "한글날"),
    H("2026-12-25", "성탄절"),
  ],
  2027: [
    H("2027-01-01", "신정"),
    H("2027-02-06", "설날 연휴", "seollal"),
    H("2027-02-07", "설날", "seollal"),
    H("2027-02-08", "설날 연휴", "seollal"),
    H("2027-02-09", "대체공휴일(설날)", "substitute"),
    H("2027-03-01", "삼일절"),
    H("2027-05-01", "노동절"),
    H("2027-05-03", "대체공휴일(노동절)", "substitute"),
    H("2027-05-05", "어린이날"),
    H("2027-05-13", "부처님오신날"),
    H("2027-06-06", "현충일"),
    H("2027-07-17", "제헌절"),
    H("2027-07-19", "대체공휴일(제헌절)", "substitute"),
    H("2027-08-15", "광복절"),
    H("2027-08-16", "대체공휴일(광복절)", "substitute"),
    H("2027-09-14", "추석 연휴", "chuseok"),
    H("2027-09-15", "추석", "chuseok"),
    H("2027-09-16", "추석 연휴", "chuseok"),
    H("2027-10-03", "개천절"),
    H("2027-10-04", "대체공휴일(개천절)", "substitute"),
    H("2027-10-09", "한글날"),
    H("2027-10-11", "대체공휴일(한글날)", "substitute"),
    H("2027-12-25", "성탄절"),
    H("2027-12-27", "대체공휴일(성탄절)", "substitute"),
  ],
};

const byDate = new Map<string, Holiday>();
for (const list of Object.values(HOLIDAYS)) for (const h of list) byDate.set(h.date, h);

export const supportedYears = () => Object.keys(HOLIDAYS).map(Number);
export const holidayOn = (date: string): Holiday | undefined => byDate.get(date);
export const isSeollalOrChuseok = (date: string) => {
  const h = byDate.get(date);
  return !!h && (h.kind === "seollal" || h.kind === "chuseok");
};
export const yearSupported = (date: string) => Number(date.slice(0, 4)) in HOLIDAYS;
