import { SIDO_ALIASES, knownSigungu, normalizeSido } from "./rules.js";

export interface ResolvedAddress {
  sido?: string;
  sigungu?: string;
  bdong?: string; // 법정동
  hdong?: string; // 행정동
  addressName?: string;
  x?: number; y?: number;
  source: "kakao" | "text";
}

const KAKAO = "https://dapi.kakao.com/v2/local/search";

async function kakaoGet(path: string, query: string, key: string): Promise<any> {
  const res = await fetch(`${KAKAO}/${path}?query=${encodeURIComponent(query)}&size=1`, {
    headers: { Authorization: `KakaoAK ${key}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Kakao ${path} ${res.status}`);
  return res.json();
}

function fromKakaoAddress(doc: any): ResolvedAddress | null {
  const a = doc?.address;
  if (!a) return null;
  return {
    sido: normalizeSido(a.region_1depth_name),
    sigungu: a.region_2depth_name?.split(" ").pop(), // "성남시 분당구" → "분당구"
    bdong: a.region_3depth_name || undefined,
    hdong: a.region_3depth_h_name || undefined,
    addressName: doc.address_name,
    x: Number(doc.x), y: Number(doc.y),
    source: "kakao",
  };
}

/** 카카오 로컬 API로 주소(또는 장소명)를 행정구역으로 바꾼다. */
async function resolveWithKakao(text: string, key: string): Promise<ResolvedAddress | null> {
  const addr = await kakaoGet("address.json", text, key);
  const hit = fromKakaoAddress(addr.documents?.[0]);
  if (hit) return hit;
  const kw = await kakaoGet("keyword.json", text, key);
  const place = kw.documents?.[0];
  if (!place?.address_name) return null;
  const again = await kakaoGet("address.json", place.address_name, key);
  return fromKakaoAddress(again.documents?.[0]);
}

const clean = (t: string) => t.replace(/^[^0-9A-Za-z가-힣.]+|[^0-9A-Za-z가-힣.]+$/g, "").replace(/(은|는|에서|에|의)$/u, "");

/** 키 없이 문장에서 시도·시군구·동을 뽑는다 (테스트·대체 경로). */
export function resolveFromText(text: string): ResolvedAddress {
  const out: ResolvedAddress = { source: "text" };
  for (const rawTok of text.split(/\s+/)) {
    const t = rawTok.replace(/[?!,.。]+$/u, "");
    if (!out.sido) {
      const s = SIDO_ALIASES[t] ?? (/(특별시|광역시|특별자치시|특별자치도|도)$/.test(t) ? normalizeSido(t) : undefined);
      if (s) { out.sido = s; continue; }
    }
    const c = clean(t);
    if (!out.sigungu && (knownSigungu(c) || /^[가-힣]{1,5}(구|군)$/.test(c))) { out.sigungu = c; continue; }
    if (out.sigungu && !out.bdong && /^[가-힣]+[0-9.]*(동|가|읍|면)$/.test(c)) { out.bdong = c; continue; }
    // 조사가 붙은 경우 ("길음1동은")
    const m = t.match(/^([가-힣]+[0-9.]*(동|가|읍|면))(은|는|이|에|에서|의)?[?!]*$/u);
    if (out.sigungu && !out.bdong && m) out.bdong = m[1];
  }
  return out;
}

export async function resolveAddress(text: string, kakaoKey = process.env.KAKAO_REST_API_KEY): Promise<ResolvedAddress> {
  const local = resolveFromText(text);
  if (kakaoKey) {
    try {
      const k = await resolveWithKakao(text, kakaoKey);
      if (k?.sigungu) return k;
    } catch {
      /* 카카오 호출 실패 시 문장 파싱 결과로 진행 */
    }
  }
  return local;
}
