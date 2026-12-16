/**
 * Tests for runCode: how an executor's result is turned into a tool output
 * or a thrown error.
 */
import { describe, it, expect, vi } from "vitest";
import { runCode } from "../run-code";
import type { ExecuteResult, Executor } from "../executor";

function executorReturning(result: ExecuteResult): Executor {
  return { execute: vi.fn(async () => result) };
}

describe("runCode", () => {
  it("throws for an empty error and keeps the console output", async () => {
    const executor = executorReturning({
      result: undefined,
      error: "",
      logs: ["before"]
    });

    await expect(
      runCode({ code: "async () => {}", executor, providers: [] })
    ).rejects.toThrow(/^Code execution failed: \n\nConsole output:\nbefore$/);
  });

  it("throws for an empty error without console output", async () => {
    const executor = executorReturning({ result: undefined, error: "" });

    await expect(
      runCode({ code: "async () => {}", executor, providers: [] })
    ).rejects.toThrow(/^Code execution failed: $/);
  });

  it("returns an intentional undefined result as success", async () => {
    const executor = executorReturning({ result: undefined, logs: ["ran"] });

    const output = await runCode({
      code: "async () => undefined",
      executor,
      providers: []
    });

    expect(output).toEqual({ result: undefined, logs: ["ran"] });
  });
});
