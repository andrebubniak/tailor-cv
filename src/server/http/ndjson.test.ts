import { afterEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/core/errors";
import type { Violation } from "@/core/traceability";

import { ndjsonResponse } from "./ndjson";

const request = (signal?: AbortSignal) =>
  new Request("http://localhost/api/test", {
    method: "POST",
    ...(signal && { signal }),
  });

async function lines(response: Response): Promise<unknown[]> {
  const text = await response.text();
  if (text === "") return [];
  expect(text.endsWith("\n")).toBe(true);
  return text
    .slice(0, -1)
    .split("\n")
    .map((line) => JSON.parse(line) as unknown);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ndjsonResponse", () => {
  it("writes each event as one JSON line with the NDJSON content type", async () => {
    const response = ndjsonResponse(async (send) => {
      send({ type: "progress", step: 1 });
      send({ type: "result", text: "a\nb" });
    }, request());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson");
    expect(await lines(response)).toEqual([
      { type: "progress", step: 1 },
      { type: "result", text: "a\nb" },
    ]);
  });

  it("ends an AppError with an error line carrying only its code", async () => {
    const response = ndjsonResponse(async (send) => {
      send({ type: "progress", step: 1 });
      throw new AppError("rate_limited", "raw SDK text");
    }, request());

    expect(await lines(response)).toEqual([
      { type: "progress", step: 1 },
      { type: "error", code: "rate_limited" },
    ]);
  });

  it("lists check_failed violations as code and path, never their detail", async () => {
    const violations: Violation[] = [
      {
        code: "jd_term_not_in_profile",
        path: "cv.summary",
        detail: "Kubernetes",
      },
      {
        code: "unsourced_number",
        path: "cv.experience[0].bullets[1]",
        detail: "30%",
      },
    ];
    const response = ndjsonResponse(async () => {
      throw new AppError("check_failed", violations);
    }, request());

    const text = await response.clone().text();
    expect(text).not.toContain("Kubernetes");
    expect(text).not.toContain("30%");
    expect(await lines(response)).toEqual([
      {
        type: "error",
        code: "check_failed",
        violations: [
          "jd_term_not_in_profile at cv.summary",
          "unsourced_number at cv.experience[0].bullets[1]",
        ],
      },
    ]);
  });

  it("sends check_failed without violations when it has none", async () => {
    const response = ndjsonResponse(async () => {
      throw new AppError("check_failed");
    }, request());

    expect(await lines(response)).toEqual([
      { type: "error", code: "check_failed" },
    ]);
  });

  it("turns any other error into `unknown` and logs it on the server only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("secret internal detail");
    const response = ndjsonResponse(async () => {
      throw error;
    }, request());

    const text = await response.clone().text();
    expect(text).not.toContain("secret");
    expect(await lines(response)).toEqual([{ type: "error", code: "unknown" }]);
    // Only the error's name: its message could quote a CV or a profile.
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]).toEqual([
      "Unexpected error in a streaming route (Error)",
    ]);
  });

  it("logs the type of a thrown value that is not an Error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = ndjsonResponse(async () => {
      throw "secret string";
    }, request());

    expect(await lines(response)).toEqual([{ type: "error", code: "unknown" }]);
    expect(log.mock.calls).toEqual([
      ["Unexpected error in a streaming route (string)"],
    ]);
  });

  it("passes the request signal to the run", async () => {
    const controller = new AbortController();
    let seen: AbortSignal | undefined;
    const response = ndjsonResponse(async (_send, signal) => {
      seen = signal;
    }, request(controller.signal));
    await response.text();

    controller.abort();
    expect(seen?.aborted).toBe(true);
  });

  it("writes nothing more once the request is aborted, and no error line", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new AbortController();
    const response = ndjsonResponse(async (send) => {
      send({ type: "progress", step: 1 });
      controller.abort();
      send({ type: "progress", step: 2 });
      throw new Error("aborted by the client");
    }, request(controller.signal));

    expect(await lines(response)).toEqual([{ type: "progress", step: 1 }]);
    expect(log).not.toHaveBeenCalled();
  });

  it("closes the body as soon as the request is aborted", async () => {
    const controller = new AbortController();
    let finish: () => void = () => {};
    const response = ndjsonResponse(async (send) => {
      send({ type: "progress", step: 1 });
      // The run itself never notices the abort.
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    }, request(controller.signal));

    const reader = response.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe(
      '{"type":"progress","step":1}\n',
    );
    controller.abort();
    expect((await reader.read()).done).toBe(true);
    finish();
  });
});
