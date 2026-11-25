import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Exercise real Next production caching with an isolated, read-only CMS fixture.
const root = fileURLToPath(new URL("../", import.meta.url));
const scratch = await mkdtemp(path.join(tmpdir(), "foodedo-blog-cache-"));
const stateFile = path.join(scratch, "state.json");
const port = Number(process.env.BLOG_CACHE_TEST_PORT || 3104);
const base = `http://127.0.0.1:${port}`;
const artifacts = ["server/app", "cache/fetch-cache"];
const captured = [];
let server;
let output = "";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function state(patch) {
  const value = JSON.parse(await readFile(stateFile, "utf8"));
  await writeFile(stateFile, JSON.stringify({ ...value, ...patch }));
}
async function get(route) {
  const response = await fetch(`${base}${route}`);
  assert.equal(response.status, 200, route);
  return response.text();
}
async function webhook(slug, token = "fixture-secret") {
  return fetch(`${base}/api/sanity/revalidate`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ _type: "post", _id: "fixture-post", slug }),
  });
}
async function eventually(check, message) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await delay(100);
  }
  throw new Error(message);
}
try {
  for (const artifact of artifacts) {
    await cp(path.join(root, ".next", artifact), path.join(scratch, artifact), {
      recursive: true,
    });
    captured.push(artifact);
  }
  await writeFile(
    stateFile,
    JSON.stringify({
      offsetMs: 0,
      version: 1,
      published: [],
      requests: {},
      blogPosts: [],
    }),
  );
  server = spawn(
    process.execPath,
    [
      "--import",
      fileURLToPath(
        new URL(
          "./fixtures/public-recipes-cache-provider.mjs",
          import.meta.url,
        ),
      ),
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        PUBLIC_RECIPE_CACHE_TEST_STATE: stateFile,
        SANITY_REVALIDATE_SECRET: "fixture-secret",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stdout.on("data", (chunk) => {
    output += chunk;
  });
  server.stderr.on("data", (chunk) => {
    output += chunk;
  });
  await eventually(async () => {
    try {
      return (await fetch(`${base}/robots.txt`)).ok;
    } catch {
      return false;
    }
  }, "Server did not start");
  assert.equal((await webhook("cache-test-new-post")).status, 200);
  assert.ok(!(await get("/sitemap.xml")).includes("cache-test-new-post"));
  const first = {
    _id: "fixture-first",
    title: "Cache test newly published post",
    slug: "cache-test-new-post",
    publishedAt: "2026-11-25T10:00:00Z",
    _updatedAt: "2026-11-25T10:05:00Z",
    body: [],
  };
  await state({ blogPosts: [first], offsetMs: 61_000 });
  await eventually(
    async () =>
      (await get("/sitemap.xml")).includes(
        `/blog/${first.slug}</loc><lastmod>${new Date(first._updatedAt).toISOString()}</lastmod>`,
      ),
    "60-second CMS refresh did not add the new post with correct lastmod",
  );
  const second = {
    ...first,
    _id: "fixture-second",
    slug: "cache-test-webhook-post",
    title: "Published through webhook",
    _updatedAt: "2026-11-25T10:10:00Z",
  };
  await state({ blogPosts: [second, first] });
  assert.equal((await webhook(second.slug, "wrong")).status, 401);
  assert.ok(
    !(await get("/sitemap.xml")).includes(second.slug),
    "Unauthorized webhook invalidated the cache",
  );
  assert.equal((await webhook(second.slug)).status, 200);
  const sitemap = await get("/sitemap.xml");
  assert.ok(
    sitemap.includes(
      `/blog/${second.slug}</loc><lastmod>${new Date(second._updatedAt).toISOString()}</lastmod>`,
    ),
  );
  await eventually(
    async () => (await get("/blog")).includes(second.title),
    "Blog index did not refresh",
  );
  assert.ok((await get(`/blog/${second.slug}`)).includes(second.title));
  const response = await fetch(`${base}/sitemap.xml`);
  assert.equal(response.headers.get("cache-control"), "no-store");
  console.log(
    "PASS: new posts appear after 60-second data expiry and immediately after an authenticated webhook, with CMS lastmod; blog index/article refresh; bad secret rejected.",
  );
} catch (error) {
  console.error(output);
  throw error;
} finally {
  if (server?.exitCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(timer);
  }
  for (const artifact of captured) {
    await rm(path.join(root, ".next", artifact), {
      recursive: true,
      force: true,
    });
    await cp(path.join(scratch, artifact), path.join(root, ".next", artifact), {
      recursive: true,
    });
  }
  await rm(scratch, { recursive: true, force: true });
}
