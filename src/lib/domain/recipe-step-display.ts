/** Shared by the visible method and its structured-data links. */
export function recipeStepAnchor(index: number) {
  return `step-${index + 1}`;
}

/** Use only existing instruction text, rather than inventing editorial titles. */
export function recipeStepName(text: string) {
  const normalized = text.trim().replace(/\s+/g, " ");
  const sentences = new Intl.Segmenter("en-GB", { granularity: "sentence" });
  const opening =
    sentences
      .segment(normalized)
      [Symbol.iterator]()
      .next()
      .value?.segment.trim() ?? normalized;
  if (opening.length <= 100) return opening;
  const excerpt = opening.slice(0, 100).replace(/\s+\S*$/, "");
  return `${excerpt}…`;
}
