import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ROUTE_TABLE, toPluginManifest } from "./route-table";
import { API_ROUTES, containerLayoutRoute, minerLogsRoute } from "./routes";

const appRoot = fileURLToPath(new URL("../../", import.meta.url));
const ERROR_CODE = /^ERR_[A-Z0-9_]+$/;

/** `/api/containers/:id/layout` matches `/api/containers/x/layout`. */
const matches = (pattern: string, path: string): boolean =>
  new RegExp(`^${pattern.replaceAll(/:[a-z]+/gi, "[^/]+")}$`).test(path);

const pathParamsOf = (path: string): string[] =>
  [...path.matchAll(/:([a-z]+)/gi)].map((match) => match[1] ?? "");

describe("ROUTE_TABLE", () => {
  it("gives every route a unique id and method + path", () => {
    const ids = ROUTE_TABLE.map((route) => route.id);
    const endpoints = ROUTE_TABLE.map((route) => `${route.method} ${route.path}`);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(endpoints).size).toBe(endpoints.length);
    for (const id of ids) expect(id).toMatch(/^op-centre-lite\.[a-z-]+$/);
  });

  it("serves every route the UI calls", () => {
    const paths = ROUTE_TABLE.map((route) => route.path);
    for (const path of Object.values(API_ROUTES)) expect(paths).toContain(path);
    expect(paths.some((path) => matches(path, containerLayoutRoute("c-1")))).toBe(true);
    expect(paths.some((path) => matches(path, minerLogsRoute("m-1")))).toBe(true);
  });

  it("points every route at a controller the plugin has", () => {
    const missing = ROUTE_TABLE.map((route) => route.handler).filter(
      (handler) => !existsSync(`${appRoot}plugin/controllers/${handler}.js`),
    );
    expect(missing).toEqual([]);
  });

  it("declares a path schema with exactly the path's parameters", () => {
    const declared = ROUTE_TABLE.map((route) => [
      route.id,
      Object.keys(route.pathParams?.shape ?? {}),
    ]);
    const expected = ROUTE_TABLE.map((route) => [route.id, pathParamsOf(route.path)]);
    expect(declared).toEqual(expected);
  });

  it("guards writes: POST, signed in, a body, and the commands-off error", () => {
    const unguarded = ROUTE_TABLE.filter((route) => {
      const write = route.safety === "write";
      if ((route.method === "POST") !== write) return true;
      if (!write) return false;
      return (
        route.auth !== true ||
        route.body === undefined ||
        route.errors?.ERR_COMMANDS_DISABLED?.status !== 403
      );
    }).map((route) => route.id);
    expect(unguarded).toEqual([]);
  });

  it("names every error code in SCREAMING_SNAKE with an error status and a description", () => {
    const malformed = ROUTE_TABLE.flatMap((route) =>
      Object.entries(route.errors ?? {})
        .filter(
          ([code, { status, description }]) =>
            !ERROR_CODE.test(code) || status < 400 || status > 599 || description === "",
        )
        .map(([code]) => `${route.id} ${code}`),
    );
    expect(malformed).toEqual([]);
  });

  it("gives JSON routes a response schema and stream routes a content type", () => {
    const incomplete = ROUTE_TABLE.filter((route) =>
      route.stream === true ? route.contentType === "" : route.response === undefined,
    ).map((route) => route.id);
    expect(incomplete).toEqual([]);
  });
});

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

  it("matches the committed plugin/mdk-plugin.json", () => {
    const committed: unknown = JSON.parse(readFileSync(`${appRoot}plugin/mdk-plugin.json`, "utf8"));
    const pkg = z
      .object({ name: z.string(), version: z.string() })
      .parse(JSON.parse(readFileSync(`${appRoot}package.json`, "utf8")));
    const { description } = z.object({ description: z.string() }).parse(committed);

    expect(
      JSON.parse(
        JSON.stringify(toPluginManifest({ name: pkg.name, version: pkg.version, description })),
      ),
    ).toEqual(committed);
  });
});
