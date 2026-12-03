import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import "./remote-mount.js";
import { createServer, remoteTools } from "./server.js";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, accept, mcp-session-id, mcp-protocol-version, authorization",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
};

function withCors(response: Response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function handleMcp(request: Request) {
  if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));

  const accept = request.headers.get("accept") ?? "";
  if (request.method === "GET" && !accept.includes("text/event-stream")) {
    return withCors(Response.json({
      name: "giclee-club",
      transport: "streamable-http",
      tools: remoteTools,
      fileCheck: "local desktop server",
    }));
  }

  const server = createServer(false);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return withCors(await transport.handleRequest(request));
  } finally {
    await transport.close();
    await server.close();
  }
}
