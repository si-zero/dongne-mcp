import express from "express";

// .env가 있으면 읽는다 (Node 20.12+ 내장)
try {
  process.loadEnvFile();
} catch {
  /* .env 없음 */
}
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./mcp.js";
import { findRules, WasteType } from "./rules.js";
import { buildIcs } from "./ics.js";
import { todayKst } from "./schedule.js";
import { ALL_TYPES } from "./service.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

// 선택: MCP_AUTH_TOKEN을 설정하면 /mcp 호출에 Bearer 토큰을 요구한다.
const authToken = process.env.MCP_AUTH_TOKEN;
app.use("/mcp", (req, res, next) => {
  if (!authToken || req.headers.authorization === `Bearer ${authToken}`) return next();
  res.status(401).json({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null });
});

// Stateless Streamable HTTP: 요청마다 서버·트랜스포트를 새로 만든다.
app.post("/mcp", async (req, res) => {
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
});
const notAllowed = (_: express.Request, res: express.Response) =>
  res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
app.get("/mcp", notAllowed);
app.delete("/mcp", notAllowed);

// 캘린더 구독용 .ics
app.get("/calendar.ics", (req, res) => {
  const { sido, sigungu, dong, types } = req.query as Record<string, string | undefined>;
  if (!sigungu) return void res.status(400).send("sigungu is required");
  const found = findRules({ sido, sigungu, dongs: dong ? [dong] : [] });
  if (found.level !== "dong" && found.level !== "sigungu") return void res.status(404).send(found.message);
  const t = (types?.split(",").filter((x) => ALL_TYPES.includes(x as WasteType)) as WasteType[]) || ALL_TYPES;
  res.type("text/calendar; charset=utf-8").send(buildIcs(found.rules[0], todayKst(), t.length ? t : ALL_TYPES));
});

app.get("/healthz", (_req, res) => void res.json({ ok: true }));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`dongne-mcp listening on :${port} (POST /mcp)`);
  console.log(`카카오 주소 검색: ${process.env.KAKAO_REST_API_KEY ? "ON" : "OFF (.env에 KAKAO_REST_API_KEY 필요)"}`);
});
