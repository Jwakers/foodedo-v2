import { siteUrl } from "@/lib/seo/site-url";

export function GET() {
  return new Response(
    `User-agent: *\nAllow: /\nSitemap: ${siteUrl("/sitemap.xml")}\n`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
}
