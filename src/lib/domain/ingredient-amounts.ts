const displayFractions: Record<string, number> = {
  "¼": 1 / 4,
  "½": 1 / 2,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

/** Interpret display counts only; this does not change scaling or stored amounts. */
export function parseDisplayQuantity(value: string): number | null {
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
  const vulgar = value.match(/^(\d+)?\s*([¼½¾⅓⅔⅛⅜⅝⅞])$/);
  if (vulgar) return Number(vulgar[1] ?? 0) + displayFractions[vulgar[2]];
  const fraction = value.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (!fraction || Number(fraction[3]) === 0) return null;
  return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
}

/** Shared shopping-list count-unit rule; measurement abbreviations stay invariant. */
export function formatCountUnit(unit: string, quantity: number) {
  if (quantity <= 1) return unit;
  return unit.replace(
    /\b(tin|can|clove|head|packet|handful|slice|piece|pack|bunch)$/i,
    (countUnit) =>
      countUnit.toLowerCase() === "bunch" ? "bunches" : `${countUnit}s`,
  );
}
