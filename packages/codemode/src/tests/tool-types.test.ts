/**
 * Tests for generateTypes edge cases (AI SDK dependent).
 * Core schema conversion tests (both JSON Schema and Zod paths) live in
 * schema-conversion.test.ts.
 * sanitizeToolName tests live in utils.test.ts.
 *
 * Each test uses toBe with the exact expected output so these tests
 * double as documentation for the output format.
 */
import { describe, it, expect } from "vitest";
import { generateTypes } from "../tool-types";
import { fromJSONSchema, z } from "zod";
import { jsonSchema } from "ai";
import type { ToolSet } from "ai";
import type { ToolDescriptors } from "../tool-types";

// Helper: cast loosely-typed tool objects for generateTypes
function genTypes(tools: Record<string, unknown>): string {
  return generateTypes(tools as unknown as ToolSet);
}

describe("generateTypes edge cases", () => {
  it("should handle empty tool set", () => {
    expect(generateTypes({})).toBe("declare const codemode: {}");
  });

  it("should handle MCP tools with input and output schemas (fromJSONSchema)", () => {
    const inputSchema = {
      type: "object" as const,
      properties: {
        city: { type: "string" as const, description: "City name" },
        units: {
          type: "string" as const,
          enum: ["celsius", "fahrenheit"],
          description: "Temperature units"
        },
        includeForecast: { type: "boolean" as const }
      },
      required: ["city"]
    };

    const outputSchema = {
      type: "object" as const,
      properties: {
        temperature: {
          type: "number" as const,
          description: "Current temp"
        },
        humidity: { type: "number" as const },
        conditions: { type: "string" as const },
        forecast: {
          type: "array" as const,
          items: {
            type: "object" as const,
            properties: {
              day: { type: "string" as const },
              high: { type: "number" as const },
              low: { type: "number" as const }
            }
          }
        }
      },
      required: ["temperature", "conditions"]
    };

    const tools: ToolDescriptors = {
      getWeather: {
        description: "Get weather for a city",
        inputSchema: fromJSONSchema(inputSchema),
        outputSchema: fromJSONSchema(outputSchema)
      }
    };

    // The input schema is an open object (no `additionalProperties: false`):
    // its type has the index signature, as the output type has.
    const result = generateTypes(tools);

    expect(result).toBe(
      [
        "type GetWeatherInput = {",
        "    /** City name */",
        "    city: string;",
        "    /** Temperature units */",
        '    units?: "celsius" | "fahrenheit";',
        "    includeForecast?: boolean;",
        "    [key: string]: unknown;",
        "}",
        "type GetWeatherOutput = {",
        "    /** Current temp */",
        "    temperature: number;",
        "    humidity?: number;",
        "    conditions: string;",
        "    forecast?: Array<{",
        "        day?: string;",
        "        high?: number;",
        "        low?: number;",
        "        [key: string]: unknown;",
        "    }>;",
        "    [key: string]: unknown;",
        "}",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Get weather for a city",
        "\t * @param input.city - City name",
        "\t * @param input.units - Temperature units",
        "\t */",
        "\tgetWeather: (input: GetWeatherInput) => Promise<GetWeatherOutput>;",
        "}"
      ].join("\n")
    );
  });

  it("should handle null inputSchema gracefully", () => {
    const result = genTypes({
      broken: { description: "Broken tool", inputSchema: null }
    });

    expect(result).toBe(
      [
        "type BrokenInput = unknown",
        "type BrokenOutput = unknown",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Broken tool",
        "\t */",
        "\tbroken: (input: BrokenInput) => Promise<BrokenOutput>;",
        "}"
      ].join("\n")
    );
  });

  it("should handle undefined inputSchema gracefully", () => {
    const result = genTypes({
      broken: { description: "Broken tool", inputSchema: undefined }
    });

    expect(result).toBe(
      [
        "type BrokenInput = unknown",
        "type BrokenOutput = unknown",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Broken tool",
        "\t */",
        "\tbroken: (input: BrokenInput) => Promise<BrokenOutput>;",
        "}"
      ].join("\n")
    );
  });

  it("should handle string inputSchema gracefully", () => {
    const result = genTypes({
      broken: { description: "Broken tool", inputSchema: "not a schema" }
    });

    expect(result).toBe(
      [
        "type BrokenInput = unknown",
        "type BrokenOutput = unknown",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Broken tool",
        "\t */",
        "\tbroken: (input: BrokenInput) => Promise<BrokenOutput>;",
        "}"
      ].join("\n")
    );
  });

  it("should isolate errors: one throwing tool does not break others", () => {
    const throwingSchema = {
      get jsonSchema(): never {
        throw new Error("Schema explosion");
      }
    };

    const tools = {
      good1: {
        description: "Good first",
        inputSchema: jsonSchema({
          type: "object" as const,
          properties: { a: { type: "string" as const } }
        })
      },
      bad: {
        description: "Bad tool",
        inputSchema: throwingSchema
      },
      good2: {
        description: "Good second",
        inputSchema: jsonSchema({
          type: "object" as const,
          properties: { b: { type: "number" as const } }
        })
      }
    };

    const result = genTypes(tools);

    // The bad tool falls back to unknown types; good tools are unaffected
    expect(result).toBe(
      [
        "type Good1Input = {",
        "    a?: string;",
        "}",
        "type Good1Output = unknown",
        "type BadInput = unknown",
        "type BadOutput = unknown",
        "type Good2Input = {",
        "    b?: number;",
        "}",
        "type Good2Output = unknown",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Good first",
        "\t */",
        "\tgood1: (input: Good1Input) => Promise<Good1Output>;",
        "",
        "\t/**",
        "\t * Bad tool",
        "\t */",
        "\tbad: (input: BadInput) => Promise<BadOutput>;",
        "",
        "\t/**",
        "\t * Good second",
        "\t */",
        "\tgood2: (input: Good2Input) => Promise<Good2Output>;",
        "}"
      ].join("\n")
    );
  });

  it("types outputs from the value the schema produces, not its input", () => {
    const tools = {
      getStats: {
        description: "Get stats",
        inputSchema: z.object({ limit: z.number().default(10) }),
        outputSchema: z.object({
          count: z.number().default(0),
          total: z.string().pipe(z.coerce.number())
        })
      },
      getLength: {
        description: "Get length",
        inputSchema: z.object({}),
        outputSchema: z.string().transform((s) => s.length)
      }
    };

    // `.default()` is required on the way out, `.pipe()` yields the piped
    // type, and `.transform()` can't be represented so falls back to unknown.
    expect(genTypes(tools)).toBe(
      [
        "type GetStatsInput = {",
        "    limit?: number;",
        "}",
        "type GetStatsOutput = {",
        "    count: number;",
        "    total: number;",
        "}",
        "type GetLengthInput = {}",
        "type GetLengthOutput = unknown",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Get stats",
        "\t */",
        "\tgetStats: (input: GetStatsInput) => Promise<GetStatsOutput>;",
        "",
        "\t/**",
        "\t * Get length",
        "\t */",
        "\tgetLength: (input: GetLengthInput) => Promise<GetLengthOutput>;",
        "}"
      ].join("\n")
    );
  });
});

describe("generateTypes type alias collisions", () => {
  const byId = {
    description: "Get a user by id",
    inputSchema: z.object({ id: z.string() }),
    outputSchema: z.object({ name: z.string() })
  };
  const byEmail = {
    description: "Get a user by email",
    inputSchema: jsonSchema({
      type: "object" as const,
      properties: { email: { type: "string" as const } },
      required: ["email"]
    })
  };
  const byOrg = {
    description: "Get a user by org",
    inputSchema: z.object({ org: z.number() })
  };

  it("gives get_user and getUser distinct aliases in one block", () => {
    expect(genTypes({ get_user: byId, getUser: byEmail })).toBe(
      [
        "type GetUserInput = {",
        "    id: string;",
        "}",
        "type GetUserOutput = {",
        "    name: string;",
        "}",
        "type GetUser2Input = {",
        "    email: string;",
        "}",
        "type GetUser2Output = unknown",
        "",
        "declare const codemode: {",
        "\t/**",
        "\t * Get a user by id",
        "\t */",
        "\tget_user: (input: GetUserInput) => Promise<GetUserOutput>;",
        "",
        "\t/**",
        "\t * Get a user by email",
        "\t */",
        "\tgetUser: (input: GetUser2Input) => Promise<GetUser2Output>;",
        "}"
      ].join("\n")
    );
  });

  it("keeps an existing getUser2 alias in either order", () => {
    const after = genTypes({
      get_user: byId,
      getUser: byEmail,
      getUser2: byOrg
    });
    const before = genTypes({
      getUser2: byOrg,
      get_user: byId,
      getUser: byEmail
    });

    for (const result of [after, before]) {
      expect(result).toContain(
        "\tget_user: (input: GetUserInput) => Promise<GetUserOutput>;"
      );
      expect(result).toContain(
        "\tgetUser: (input: GetUser3Input) => Promise<GetUser3Output>;"
      );
      expect(result).toContain(
        "\tgetUser2: (input: GetUser2Input) => Promise<GetUser2Output>;"
      );
      expect(result).toContain("type GetUserInput = {\n    id: string;\n}");
      expect(result).toContain("type GetUser3Input = {\n    email: string;\n}");
      expect(result).toContain("type GetUser2Input = {\n    org: number;\n}");
      expect(result.match(/^type GetUserInput =/gm)).toHaveLength(1);
      expect(result.match(/^type GetUser2Input =/gm)).toHaveLength(1);
      expect(result.match(/^type GetUser3Input =/gm)).toHaveLength(1);
    }
  });

  it("gives a colliding tool on the fallback path its own alias", () => {
    const throwingSchema = {
      get jsonSchema(): never {
        throw new Error("Schema explosion");
      }
    };
    const result = genTypes({
      get_user: byId,
      getUser: { description: "Broken", inputSchema: throwingSchema }
    });

    expect(result).toContain("type GetUser2Input = unknown");
    expect(result).toContain("type GetUser2Output = unknown");
    expect(result).toContain(
      "\tgetUser: (input: GetUser2Input) => Promise<GetUser2Output>;"
    );
    expect(result.match(/^type GetUserInput =/gm)).toHaveLength(1);
  });

  it("uses the same aliases under a custom namespace", () => {
    const result = generateTypes(
      { get_user: byId, getUser: byEmail } as unknown as ToolSet,
      "users"
    );

    expect(result).toContain("declare const users: {");
    expect(result).toContain(
      "\tgetUser: (input: GetUser2Input) => Promise<GetUser2Output>;"
    );
  });
});
