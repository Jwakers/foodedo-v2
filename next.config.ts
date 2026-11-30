import type { NextConfig } from "next";
import blogRedirects from "./config/blog-redirects";
import { assertIosReleaseEnvironment } from "./config/ios-release";

const isCapacitorBuild = process.env.CAPACITOR_BUILD === "true";
if (process.env.FOODEDO_IOS_RELEASE === "true") {
  if (!isCapacitorBuild)
    throw new Error("Use build:ios:release for an iOS release.");
  assertIosReleaseEnvironment(process.env);
}
const requiredPublicEnvironment = [
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_CONVEX_URL",
  "NEXT_PUBLIC_CONVEX_SITE_URL",
];
const missingPublicEnvironment = requiredPublicEnvironment.filter(
  (name) => !process.env[name]?.trim(),
);
if (missingPublicEnvironment.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingPublicEnvironment.join(", ")}`,
  );
}

const convexStoragePattern = new URL(
  "/api/storage/**",
  process.env.NEXT_PUBLIC_CONVEX_URL!,
);

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  // Only the web build discovers editorial entrypoints and its live sitemap.
  pageExtensions: [
    ...(isCapacitorBuild ? ["native.tsx", "native.ts"] : ["web.tsx", "web.ts"]),
    "tsx",
    "ts",
    "jsx",
    // Keep standard web-only route.js entrypoints out of the static native bundle.
    ...(!isCapacitorBuild ? ["js"] : []),
  ],
  env: {
    NEXT_PUBLIC_CAPACITOR_BUILD: String(isCapacitorBuild),
  },
  ...(!isCapacitorBuild
    ? {
        skipTrailingSlashRedirect: true,
        async rewrites() {
          return [
            {
              source: "/ingest/:path*",
              destination: "/api/product-events/:path*",
            },
          ];
        },
        async redirects() {
          return [
            { source: "/pricing", destination: "/faq", permanent: false },
            { source: "/beta", destination: "/", permanent: true },
            {
              source: "/discover/recipe/chicken-tacos-with-salsa",
              destination: "/recipes/chicken-tacos-with-avocado-salsa",
              permanent: true,
            },
            {
              source: "/recipes/chicken-tacos-with-salsa",
              destination: "/recipes/chicken-tacos-with-avocado-salsa",
              permanent: true,
            },
            { source: "/discover", destination: "/recipes", permanent: true },
            {
              source: "/recipes/page/1",
              destination: "/recipes",
              permanent: true,
            },
            {
              source: "/recipes/page/:pageNumber",
              destination: "/recipes?page=:pageNumber",
              permanent: true,
            },
            {
              source: "/discover/recipe/:slug",
              destination: "/recipes/:slug",
              permanent: true,
            },
            // Blog post redirects last so they are easy to spot and maintain.
            ...blogRedirects,
          ];
        },
        async headers() {
          return [
            {
              source: "/.well-known/apple-app-site-association",
              headers: [{ key: "Content-Type", value: "application/json" }],
            },
          ];
        },
      }
    : {}),
  images: {
    // Share a small set of variants across thumbnails, cards and detail views.
    // 1920px still covers the 700px recipe hero on high-density phones.
    deviceSizes: [640, 828, 1200, 1920],
    imageSizes: [64, 128, 256, 384],
    formats: ["image/webp"],
    qualities: [75],
    // Convex image replacements get a new storage URL. Version local image
    // paths when replacing their contents so long-lived caches stay correct.
    minimumCacheTTL: 2_678_400, // 31 days
    remotePatterns: [
      convexStoragePattern,
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
        pathname: `/images/${process.env.SANITY_PROJECT_ID?.trim() || "i8ook8b1"}/${process.env.SANITY_DATASET?.trim() || "production"}/**`,
      },
    ],
    ...(isCapacitorBuild
      ? {
          // The static bundle has no local optimizer. Use the deployed web
          // optimizer rather than downloading full-resolution Convex originals.
          loader: "custom" as const,
          loaderFile: "./src/lib/platform/capacitor/image-loader.ts",
        }
      : {}),
  },
  ...(isCapacitorBuild
    ? {
        // Capacitor production builds package compiled assets in the native app.
        // The regular web build remains server-capable for Vercel.
        output: "export",
      }
    : {}),
};

export default nextConfig;
