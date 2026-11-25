// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath }));
import { POST } from "../../src/app/api/sanity/revalidate/route.web";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const event = {
  _type: "post",
  _id: "published-post",
  slug: "new-post",
  previousSlug: "old-post",
};
function request(body: unknown = event, authorization = "Bearer test-secret") {
  return new Request("https://example.com/api/sanity/revalidate", {
    method: "POST",
    headers: { authorization },
    body: JSON.stringify(body),
  });
}
test("authenticates and invalidates sitemap, index and both changed slug paths", async () => {
  vi.stubEnv("SANITY_REVALIDATE_SECRET", "test-secret");
  expect((await POST(request())).status).toBe(200);
  expect(revalidatePath.mock.calls.map(([path]) => path)).toEqual([
    "/sitemap.xml",
    "/blog",
    "/blog/new-post",
    "/blog/old-post",
  ]);
});
test("rejects missing configuration, bad secrets, malformed bodies and drafts before invalidation", async () => {
  vi.stubEnv("SANITY_REVALIDATE_SECRET", "");
  expect((await POST(request())).status).toBe(503);
  vi.stubEnv("SANITY_REVALIDATE_SECRET", "test-secret");
  for (const token of ["", "Bearer wrong", "test-secret"])
    expect((await POST(request(event, token))).status).toBe(401);
  for (const body of [
    {},
    { ...event, _id: "drafts.post" },
    { ...event, slug: "../admin" },
    { ...event, _type: "recipe" },
  ])
    expect((await POST(request(body))).status).toBe(400);
  expect(
    (
      await POST(
        new Request("https://example.com", {
          method: "POST",
          headers: { authorization: "Bearer test-secret" },
          body: "{",
        }),
      )
    ).status,
  ).toBe(400);
  expect(revalidatePath).not.toHaveBeenCalled();
});
test("unpublishing invalidates the previous path and duplicate slugs only invalidate once", async () => {
  vi.stubEnv("SANITY_REVALIDATE_SECRET", "test-secret");
  expect((await POST(request({ ...event, slug: null }))).status).toBe(200);
  expect(revalidatePath).toHaveBeenCalledWith("/blog/old-post");
  revalidatePath.mockClear();
  await POST(request({ ...event, previousSlug: event.slug }));
  expect(revalidatePath).toHaveBeenCalledTimes(3);
});
