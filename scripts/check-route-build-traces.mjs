import assert from "node:assert/strict";
import { lstat, readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// next build can succeed with missing trace entries that Vercel later fails to package.
// Check every compiled route handler so newly added endpoints cannot bypass this guard.
async function routeTraces(directory) {
  const traces = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = resolve(directory, entry.name);
    if (entry.isDirectory()) traces.push(...(await routeTraces(file)));
    else if (entry.name === "route.js.nft.json") traces.push(file);
  }
  return traces;
}
for (const tracePath of await routeTraces(resolve(".next/server/app"))) {
  const route = dirname(tracePath);
  const { files } = JSON.parse(await readFile(tracePath, "utf8"));
  const missing = (
    await Promise.all(
      files.map(async (file) => {
        try {
          await lstat(resolve(dirname(tracePath), file));
          return null;
        } catch {
          return file;
        }
      }),
    )
  ).filter(Boolean);
  assert.equal(
    missing.length,
    0,
    `${route} deployment trace references missing files:\n${missing.join("\n")}`,
  );
  console.log(
    `Verified all ${files.length} deployment trace files for ${route}.`,
  );
}
