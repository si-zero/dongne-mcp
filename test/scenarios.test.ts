// 기획서 5. 테스트 시나리오(TC-1 ~ TC-7)를 그대로 옮긴 테스트. 카카오 키 없이(문장 파싱) 실행된다.
import { beforeAll, describe, expect, it } from "vitest";
import { lookupByAddress } from "../src/service.js";
import { buildIcs } from "../src/ics.js";
import { findRules, areaTokens } from "../src/rules.js";

beforeAll(() => {
  delete process.env.KAKAO_REST_API_KEY;
  process.env.PUBLIC_BASE_URL = "https://example.test";
});

const FROM = "2026-12-21"; // 월요일

describe("기획서 테스트 시나리오", () => {
  it("TC-1 성북구 종암동: 생활·음식물 월·수·금, 재활용 일~금, 18:00~20:00", async () => {
    const r = await lookupByAddress("성북구 종암동 사는데 쓰레기 언제 버려?", FROM);
    expect(r.status).toBe("dong");
    const rule = r.rules[0];
    expect(rule.schedule.general.days).toEqual(["월", "수", "금"]);
    expect(rule.schedule.food.days).toEqual(["월", "수", "금"]);
    expect(rule.schedule.recycle.days).toEqual(["월", "화", "수", "목", "금", "일"]);
    expect([rule.schedule.general.start, rule.schedule.general.end]).toEqual(["18:00", "20:00"]);
    expect(rule.place).toBe("내 집, 내 점포 앞");
    expect(rule.contact.phone).toBe("02-2241-4400");
    expect(rule.dataDate).toBe("2026-11-27");
    expect(r.summary).toContain("데이터 기준일: 2026-11-27");
  });

  it("TC-2 성북구 길음1동: 같은 구에서도 일·화·목", async () => {
    const r = await lookupByAddress("성북구 길음1동은?", FROM);
    expect(r.status).toBe("dong");
    expect(r.rules[0].schedule.general.days).toEqual(["화", "목", "일"]);
    expect(r.rules[0].schedule.recycle.days).toEqual(["월", "수", "금"]);
  });

  it("TC-3 길음1동 캘린더: 반복 일정 + 전날 알림, 품목이 같으면 한 일정으로", () => {
    const rule = findRules({ sigungu: "성북구", dongs: ["길음1동"] }).rules[0];
    const ics = buildIcs(rule, FROM, ["general", "food", "recycle"]);
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=TU,TH,SU");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
    expect(ics).toContain("SUMMARY:생활쓰레기·음식물쓰레기 배출");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("TC-4 길음1동 크리스마스 주: 12/24(목)은 공휴일 전날이라 배출 불가", async () => {
    const r = await lookupByAddress("성북구 길음1동", FROM, 7, ["general"]);
    const d = Object.fromEntries(r.upcoming!.map((e) => [e.date, e]));
    expect(d["2026-12-22"].status).toBe("ok");
    expect(d["2026-12-24"].status).toBe("skip");
    expect(d["2026-12-24"].reason).toContain("성탄절");
    expect(d["2026-12-27"].status).toBe("ok");
    const ics = buildIcs(r.rules[0], FROM, ["general"]);
    expect(ics).toContain("EXDATE;TZID=Asia/Seoul:20261224T180000");
    expect(ics).toContain("EXDATE;TZID=Asia/Seoul:20261231T180000"); // 1/1 신정 전날
  });

  it("TC-5 송파구 방이2동: 일·화·목 18:00~22:00, 토요일·명절 미수거", async () => {
    const r = await lookupByAddress("송파구 방이2동", FROM);
    expect(r.status).toBe("dong");
    const rule = r.rules[0];
    expect(rule.schedule.general.days).toEqual(["화", "목", "일"]);
    expect([rule.schedule.general.start, rule.schedule.general.end]).toEqual(["18:00", "22:00"]);
    expect(rule.noCollection.rule).toMatchObject({ weekdays: [6], seollalChuseok: true });
  });

  it("TC-6 강동구 천호동: 데이터가 없으면 지어내지 않는다", async () => {
    const r = await lookupByAddress("강동구 천호동", FROM);
    expect(r.status).toBe("not_found");
    expect(r.rules).toHaveLength(0);
    expect(r.message).toContain("구청");
  });

  it("TC-7 같은 입력 3회 → 같은 결과", async () => {
    const runs = await Promise.all([1, 2, 3].map(() => lookupByAddress("성북구 종암동", FROM)));
    expect(new Set(runs.map((x) => JSON.stringify(x))).size).toBe(1);
  });
});

describe("경계 사례", () => {
  it("서초구는 같은 동이 도로 기준으로 나뉘면 후보를 보여준다", () => {
    const r = findRules({ sigungu: "서초구", dongs: ["서초3동"] });
    expect(r.level).toBe("ambiguous");
    expect(r.rules.length).toBeGreaterThan(1);
  });
  it("자정을 넘는 배출 시간을 표시한다", () => {
    const r = findRules({ sigungu: "서초구", dongs: ["서초2동"] });
    expect(r.rules[0].schedule.general.endsNextDay).toBe(true);
  });
  it("'상계6.7동' 같은 표기를 동별로 나눈다", () => {
    expect(areaTokens("상계2동, 상계6.7동").map((t) => t.base)).toEqual(["상계2동", "상계6.7동", "상계6동", "상계7동"]);
  });
  it("'중구'처럼 여러 시도에 있는 이름은 되묻는다", () => {
    expect(findRules({ sigungu: "중구" }).level).toBe("ambiguous");
    expect(findRules({ sido: "서울", sigungu: "중구" }).level).toBe("sigungu");
  });
});

describe("동을 못 찾은 주소", () => {
  it("성북구 도로명만 있으면 동 후보만 짧게 돌려준다", async () => {
    const r = await lookupByAddress("서울 성북구 종암로 25", FROM);
    expect(r.status).toBe("ambiguous");
    expect(r.rules).toHaveLength(0);
    expect(r.candidates).toContain("종암동");
  });
});

describe("카카오 주소 검색 연동", () => {
  it("도로명 주소를 카카오 응답의 법정동·행정동으로 매칭한다", async () => {
    const kakaoDoc = {
      address_name: "서울 성북구 종암로 25", x: "127.03599", y: "37.59266",
      address: { region_1depth_name: "서울", region_2depth_name: "성북구", region_3depth_name: "종암동", region_3depth_h_name: "종암동" },
    };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ documents: [kakaoDoc] }))) as typeof fetch;
    process.env.KAKAO_REST_API_KEY = "test-key";
    try {
      const r = await lookupByAddress("서울 성북구 종암로 25", FROM);
      expect(r.address.source).toBe("kakao");
      expect(r.status).toBe("dong");
      expect(r.rules[0].targetArea).toBe("종암동");
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.KAKAO_REST_API_KEY;
    }
  });
});
