// Standard route filename avoids Next.js custom-extension manifest tracing bugs.
// Native uses route.native.ts; plain .js entrypoints are excluded from that build.
export { webSitemapResponse as GET } from "@/features/blog/sitemap-response.server";
