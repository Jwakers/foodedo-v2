// Standard route filename avoids Next.js custom-extension manifest tracing bugs.
// Plain .js entrypoints are excluded from the Capacitor build in next.config.ts.
export { POST } from "@/features/blog/revalidate.server";
