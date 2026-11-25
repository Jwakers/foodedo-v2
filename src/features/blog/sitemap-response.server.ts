import { connection } from "next/server";
import { blogSitemap } from "@/features/blog/sitemap.server";
import { sitemapResponse } from "@/lib/seo/sitemap-response";

export async function webSitemapResponse() {
  // Avoid deployment adapters treating prerendered XML as a permanent static
  // asset. Explicit Sanity (60s) and catalogue (30m) data caches still apply.
  await connection();
  const response = sitemapResponse(await blogSitemap());
  response.headers.set("Cache-Control", "no-store");
  return response;
}
