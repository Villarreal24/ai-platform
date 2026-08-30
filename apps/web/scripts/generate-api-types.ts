#!/usr/bin/env bun
import { spawn } from "node:child_process";
import { resolve, dirname } from "node:path";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const API_URL = process.env.API_URL ?? "http://localhost:8000";
const SCHEMA_URL = `${API_URL}/openapi.json`;
const HERE = dirname(fileURLToPath(import.meta.url));
const OUTPUT = resolve(HERE, "../src/shared/api/types.ts");

async function checkApi() {
  try {
    const response = await fetch(SCHEMA_URL);
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(
      `Failed to reach the API at ${API_URL}\n` +
        `Error: ${message}\n` +
        `Make sure the API is running: bun run dev:api`
    );
    return false;
  }
}

async function main() {
  if (!(await checkApi())) {
    process.exit(1);
  }

  await mkdir(dirname(OUTPUT), { recursive: true });

  console.log(`Generating TS types from ${SCHEMA_URL}`);
  console.log(`Output: ${OUTPUT}`);

  const child = spawn(
    "npx",
    ["-y", "openapi-typescript", SCHEMA_URL, "--output", OUTPUT],
    { stdio: "inherit" }
  );

  await new Promise<void>((resolve, reject) => {
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`openapi-typescript exited with code ${code}`));
    });
  });

  console.log("Done. Generated types are committed alongside the change.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
