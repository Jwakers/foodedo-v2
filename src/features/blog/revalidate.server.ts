import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const slug = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9-]+$/)
  .nullish();
const eventSchema = z.object({
  _type: z.literal("post"),
  _id: z
    .string()
    .min(1)
    .refine((id) => !/^(drafts|versions)\./.test(id)),
  slug,
  previousSlug: slug,
});

export async function POST(request: Request) {
  const secret = process.env.SANITY_REVALIDATE_SECRET?.trim();
  if (!secret)
    return Response.json(
      { error: "Webhook is not configured." },
      { status: 503 },
    );

  // Hash both values to compare fixed-length buffers, including wrong-length tokens.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (
    !timingSafeEqual(
      digest(request.headers.get("authorization") ?? ""),
      digest(`Bearer ${secret}`),
    )
  )
    return Response.json({ error: "Unauthorized." }, { status: 401 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const event = eventSchema.safeParse(payload);
  if (!event.success)
    return Response.json({ error: "Invalid post event." }, { status: 400 });

  const paths = [
    ...new Set([
      "/sitemap.xml",
      "/blog",
      ...[event.data.slug, event.data.previousSlug]
        .filter((value): value is string => Boolean(value))
        .map((value) => `/blog/${value}`),
    ]),
  ];
  for (const path of paths) revalidatePath(path);
  return Response.json({ revalidated: paths });
}
