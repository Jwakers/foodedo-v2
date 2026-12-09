import type { BlogArticle } from "./content";
import guideContent from "./guides.json";

type BodyPart = { text: string; href?: string };

function sectionBody(body: string | BodyPart[][], sectionIndex: number) {
  const paragraphs = typeof body === "string" ? [[{ text: body }]] : body;
  return paragraphs.map((parts, paragraphIndex) => ({
    _type: "block" as const,
    _key:
      paragraphIndex === 0
        ? `body-${sectionIndex}`
        : `body-${sectionIndex}-${paragraphIndex}`,
    style: "normal",
    markDefs: parts.flatMap((part, partIndex) =>
      part.href
        ? [{ _type: "link", _key: `inline-${partIndex}`, href: part.href }]
        : [],
    ),
    children: parts.map((part, partIndex) => ({
      _type: "span" as const,
      text: part.text,
      ...(part.href ? { marks: [`inline-${partIndex}`] } : {}),
    })),
  }));
}

export const localGuides = guideContent.map((guide) => {
  const article: BlogArticle & { indexExcerpt: string } = {
    _id: `guide:${guide.slug}`,
    slug: guide.slug,
    title: guide.title,
    excerpt: guide.excerpt,
    seoDescription: guide.seoDescription,
    indexExcerpt: guide.indexExcerpt,
    body: guide.sections.flatMap((section, index) => [
      {
        _type: "block" as const,
        _key: `heading-${index}`,
        style: "h2",
        children: [{ _type: "span" as const, text: section.heading }],
      },
      ...sectionBody(section.body, index),
      ...("link" in section && section.link
        ? [
            {
              _type: "block" as const,
              _key: `link-${index}`,
              style: "normal",
              markDefs: [
                {
                  _type: "link",
                  _key: `example-${index}`,
                  href: section.link.href,
                },
              ],
              children: [
                {
                  _type: "span" as const,
                  text: section.link.label,
                  marks: [`example-${index}`],
                },
              ],
            },
          ]
        : []),
    ]),
  };
  return article;
});

export function getLocalGuide(slug: string) {
  return localGuides.find((guide) => guide.slug === slug);
}
