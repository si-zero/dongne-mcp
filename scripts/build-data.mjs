// 행정안전부 생활쓰레기배출정보 표준데이터(CSV, CP949) → data/disposal-rules.json
// 사용법: node scripts/build-data.mjs [csv 경로]
import { readFileSync, writeFileSync } from "node:fs";

const src = process.argv[2] ?? "data/raw/household_waste_info.csv";
const text = new TextDecoder("euc-kr").decode(readFileSync(src));

function parseCsv(input) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const [header, ...body] = parseCsv(text);
const col = (name) => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`컬럼 없음: ${name}`);
  return i;
};
const C = Object.fromEntries(header.map((h) => [h, col(h)]));
const v = (r, name) => (r[C[name]] ?? "").trim();

const rules = body.map((r) => ({
  id: v(r, "관리번호"),
  sido: v(r, "시도명"),
  sigungu: v(r, "시군구명"),
  areaName: v(r, "관리구역명"),
  targetArea: v(r, "관리구역대상지역명"),
  placeType: v(r, "배출장소유형"),
  place: v(r, "배출장소"),
  method: {
    general: v(r, "생활쓰레기배출방법"),
    food: v(r, "음식물쓰레기배출방법"),
    recycle: v(r, "재활용품배출방법"),
    bulky: v(r, "일시적다량폐기물배출방법"),
  },
  bulkyPlace: v(r, "일시적다량폐기물배출장소"),
  days: {
    general: v(r, "생활쓰레기배출요일"),
    food: v(r, "음식물쓰레기배출요일"),
    recycle: v(r, "재활용품배출요일"),
  },
  time: {
    general: [v(r, "생활쓰레기배출시작시각"), v(r, "생활쓰레기배출종료시각")],
    food: [v(r, "음식물쓰레기배출시작시각"), v(r, "음식물쓰레기배출종료시각")],
    recycle: [v(r, "재활용품배출시작시각"), v(r, "재활용품배출종료시각")],
    bulky: [v(r, "일시적다량폐기물배출시작시각"), v(r, "일시적다량폐기물배출종료시각")],
  },
  noCollection: v(r, "미수거일"),
  department: v(r, "관리부서명"),
  phone: v(r, "관리부서전화번호"),
  dataDate: v(r, "데이터기준일자"),
}));

writeFileSync("data/disposal-rules.json", JSON.stringify({ source: "행정안전부 생활쓰레기배출정보 표준데이터 (공공데이터포털 15025450)", count: rules.length, rules }));
console.log(`rules: ${rules.length}, seoul: ${rules.filter((r) => r.sido === "서울특별시").length}`);
