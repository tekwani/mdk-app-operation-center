import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ROUTE_TABLE, toPluginManifest } from "./route-table";

const meta = { name: "op-centre-lite", version: "0.0.0", description: "test" };
const manifest = toPluginManifest(meta);
const routeById = (id: string) => {
  const route = manifest.routes.find((entry) => entry.id === id);
  if (route === undefined) throw new Error(`no route ${id}`);
  return route;
};

/** A route's `http.responses`, failing the test when a response has no description. */
const responsesOf = (id: string) =>
  z
    .object({ responses: z.record(z.string(), z.looseObject({ description: z.string() })) })
    .parse(routeById(id).http).responses;

// The validator `mdk validate app` runs on plugin/mdk-plugin.json.
const load = createRequire(import.meta.url);
const runtime: unknown = load("@tetherto/mdk-app-runtime");
type Validation = { ok: boolean; errors: unknown[]; warnings: unknown[] };
type Validate = (table: unknown, opts: { strict: boolean }) => Validation;
const hasValidator = (value: unknown): value is { validateRouteTable: Validate } =>
  typeof value === "object" &&
  value !== null &&
  "validateRouteTable" in value &&
  typeof value.validateRouteTable === "function";
if (!hasValidator(runtime)) throw new Error("the app runtime's validateRouteTable is missing");
const { validateRouteTable } = runtime;

describe("toPluginManifest", () => {
  it("passes MDK's route-table schema in strict mode with no warnings", () => {
    expect(validateRouteTable(manifest, { strict: true })).toEqual({
      ok: true,
      errors: [],
      warnings: [],
    });
  });

  it("stamps routeTableVersion so a schema finding fails validation", () => {
    expect(manifest.routeTableVersion).toBe("1");
  });

  it("lists a route's error codes as an array", () => {
    expect(routeById("op-centre-lite.miner-logs").errors).toEqual([
      "ERR_MINER_NOT_FOUND",
      "ERR_LOGS_UNSUPPORTED",
      "ERR_LOGS_FAILED",
    ]);
  });

  it("describes each error status with the codes that answer with it", () => {
    expect(routeById("op-centre-lite.miner-logs").http).toMatchObject({
      responses: {
        404: { description: "ERR_MINER_NOT_FOUND: no miner with this id" },
        501: {
          description: "ERR_LOGS_UNSUPPORTED: this miner's worker has no `downloadLogs` command",
        },
        502: { description: "ERR_LOGS_FAILED: the worker did not produce the archive" },
      },
    });
  });

  it("joins codes that share a status into one description", () => {
    const responses = responsesOf("op-centre-lite.history");
    expect(Object.keys(responses)).toEqual(["200", "400"]);
    expect(responses["400"]?.description.split("; ").map((line) => line.split(":")[0])).toEqual([
      "ERR_HISTORY_WINDOW_INCOMPLETE",
      "ERR_HISTORY_WINDOW_INVALID",
      "ERR_HISTORY_WINDOW_TOO_LARGE",
    ]);
  });

  it("gives a route without errors only its described 200 response", () => {
    const route = routeById("op-centre-lite.config");
    expect(route.errors).toBeUndefined();
    expect(Object.keys(responsesOf("op-centre-lite.config"))).toEqual(["200"]);
  });

  it("describes the 200 response of every route, stream routes included", () => {
    for (const { id } of ROUTE_TABLE) {
      expect(responsesOf(id)["200"]?.description).toBe("OK");
    }
    expect(ROUTE_TABLE.some((route) => route.stream === true)).toBe(true);
  });
});
