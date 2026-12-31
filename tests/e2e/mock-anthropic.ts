// A stand-in for the Claude Messages API for the end-to-end tests. Run:
//   node tests/e2e/mock-anthropic.ts [port]
// It answers POST /v1/messages with a recorded fixture streamed as server-sent
// events, the way the SDK's message stream expects, and never opens a
// connection of its own. A request it does not recognise gets an HTTP error,
// so a test can never pass on an answer it did not choose.
// Node runs this file by stripping its types: erasable syntax only.

import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerResponse,
} from "node:http";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const FIXTURES = join(import.meta.dirname, "..", "fixtures");
const PORT = Number(process.argv[2] ?? 4010);
// The key the app is started with; any other key is refused like a bad one.
// SDK 1.14 sends it as a bearer token; older clients use x-api-key.
const API_KEY = "test-key";
const MODEL = "claude-opus-5-5";
const hasTestKey = (headers: IncomingHttpHeaders) =>
  headers.authorization === `Bearer ${API_KEY}` ||
  headers["x-api-key"] === API_KEY;
// Small pieces with a pause between them, so the app's progress steps are
// streamed one by one and a test can watch them tick.
const CHUNK_CHARS = 24;
const CHUNK_DELAY_MS = 10;
// Before the answer ends, so the last progress step stays on screen a moment.
const END_PAUSE_MS = 300;

const read = (...parts: string[]) =>
  readFileSync(join(FIXTURES, ...parts), "utf8");

// The two system prompts, told apart by their opening words.
const EXTRACTION_START = "You read a CV and copy its facts";
const GENERATION_START = "You tailor a CV to a job description";

/** A CV upload and the extraction Claude would return for it. */
type CvFixture = {
  file: string;
  fullName: string;
  reply: string;
  /** The file's bytes, as the app sends them. */
  base64: string;
};

const CVS: CvFixture[] = [
  {
    file: "jane-example-cv.pdf",
    fullName: "Jane Example",
    reply: read("extractions", "jane-example.json"),
  },
  {
    file: "nurse-example-cv.pdf",
    fullName: "Maria Example",
    reply: read("extractions", "nurse-example.json"),
  },
].map((cv) => ({
  ...cv,
  base64: readFileSync(join(FIXTURES, "files", cv.file)).toString("base64"),
}));

const normalise = (text: string) => text.replace(/\r\n/g, "\n").trim();

/** A job description and the generation Claude would return for it. */
const JOBS = ["frontend-en", "backend-pt", "no-company", "nurse-en"].map(
  (name) => ({
    name,
    jobDescription: normalise(read("jds", `${name}.txt`)),
    reply: read("generations", `${name}.json`),
  }),
);

type ContentBlock = {
  type: string;
  text?: string;
  source?: { type?: string; data?: string };
};
type MessageParam = { role: string; content: string | ContentBlock[] };
type MessagesRequest = {
  model?: unknown;
  output_config?: { format?: unknown };
  stream?: boolean;
  system?: unknown;
  messages?: MessageParam[];
};

function textsOf(message: MessageParam | undefined): string[] {
  if (message === undefined) return [];
  if (typeof message.content === "string") return [message.content];
  return message.content.flatMap((block) =>
    block.type === "text" && typeof block.text === "string" ? [block.text] : [],
  );
}

/** The extraction for the uploaded CV: the PDF's exact bytes, or a DOCX's name. */
function extractionFor(request: MessagesRequest): string | undefined {
  const first = request.messages?.[0];
  const blocks = Array.isArray(first?.content) ? first.content : [];
  const pdf = blocks.find((block) => block.type === "document")?.source?.data;
  if (pdf !== undefined) return CVS.find((cv) => cv.base64 === pdf)?.reply;
  const text = textsOf(first).join("\n");
  return CVS.find((cv) => text.includes(cv.fullName))?.reply;
}

/** The generation for the job description in the first user message. */
function generationFor(request: MessagesRequest): string | undefined {
  const text = textsOf(request.messages?.[0]).join("\n");
  const match = /<job_description>\n([\s\S]*)\n<\/job_description>/.exec(text);
  if (match?.[1] === undefined) return undefined;
  const sent = normalise(match[1]);
  return JOBS.find((job) => job.jobDescription === sent)?.reply;
}

function replyFor(request: MessagesRequest): string | undefined {
  if (typeof request.system !== "string") return undefined;
  if (request.system.startsWith(EXTRACTION_START)) {
    return extractionFor(request);
  }
  if (request.system.startsWith(GENERATION_START)) {
    return generationFor(request);
  }
  return undefined;
}

function sendError(
  response: ServerResponse,
  status: number,
  type: string,
  message: string,
): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify({ type: "error", error: { type, message } }));
}

/** Splits by code points, so a piece never ends inside a surrogate pair. */
function chunks(text: string): string[] {
  const points = Array.from(text);
  const pieces: string[] = [];
  for (let i = 0; i < points.length; i += CHUNK_CHARS) {
    pieces.push(points.slice(i, i + CHUNK_CHARS).join(""));
  }
  return pieces;
}

let messageCount = 0;

async function streamReply(
  response: ServerResponse,
  reply: string,
): Promise<void> {
  messageCount += 1;
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
    "request-id": `req_mock_${messageCount}`,
  });
  const send = (event: string, data: object) =>
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  send("message_start", {
    type: "message_start",
    message: {
      id: `msg_mock_${messageCount}`,
      type: "message",
      role: "assistant",
      model: MODEL,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      stop_details: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    },
  });
  send("content_block_start", {
    type: "content_block_start",
    index: 0,
    content_block: { type: "text", text: "" },
  });
  for (const piece of chunks(reply)) {
    if (response.destroyed) return;
    send("content_block_delta", {
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: piece },
    });
    await sleep(CHUNK_DELAY_MS);
  }
  await sleep(END_PAUSE_MS);
  if (response.destroyed) return;
  send("content_block_stop", { type: "content_block_stop", index: 0 });
  send("message_delta", {
    type: "message_delta",
    delta: { stop_reason: "end_turn", stop_sequence: null, stop_details: null },
    usage: { output_tokens: chunks(reply).length },
  });
  send("message_stop", { type: "message_stop" });
  response.end();
}

const server = createServer((request, response) => {
  const { method, url = "" } = request;
  const path = url.split("?")[0];

  if (method === "GET" && path === "/health") {
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("ok");
    return;
  }
  if (method !== "POST" || path !== "/v1/messages") {
    sendError(
      response,
      404,
      "not_found_error",
      `No route for ${method} ${path}`,
    );
    return;
  }
  if (!hasTestKey(request.headers)) {
    sendError(response, 401, "authentication_error", "invalid API key");
    return;
  }

  const body: Buffer[] = [];
  request.on("data", (part: Buffer) => body.push(part));
  request.on("end", () => {
    let parsed: MessagesRequest;
    try {
      parsed = JSON.parse(
        Buffer.concat(body).toString("utf8"),
      ) as MessagesRequest;
    } catch {
      sendError(response, 400, "invalid_request_error", "body is not JSON");
      return;
    }
    if (parsed.stream !== true) {
      sendError(
        response,
        400,
        "invalid_request_error",
        "only streaming is mocked",
      );
      return;
    }
    // What client.ts always sends: the fixed model and a JSON output format.
    if (parsed.model !== MODEL || parsed.output_config?.format == null) {
      sendError(
        response,
        400,
        "invalid_request_error",
        `expected model ${MODEL} with output_config.format`,
      );
      return;
    }
    const reply = replyFor(parsed);
    if (reply === undefined) {
      console.error("mock-anthropic: no fixture matches this request");
      sendError(
        response,
        400,
        "invalid_request_error",
        "mock-anthropic has no fixture for this request",
      );
      return;
    }
    streamReply(response, reply).catch((error: unknown) => {
      console.error("mock-anthropic: stream failed", error);
      response.destroy();
    });
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`mock-anthropic listening on http://127.0.0.1:${PORT}`);
});

const stop = () => server.close(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
