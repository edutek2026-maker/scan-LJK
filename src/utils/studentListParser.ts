/**
 * Parses pasted student lists from WhatsApp, Word, or Excel/Sheets
 * (supports newlines, tabs, numbering like "1. Nama", "02) Nama", "- Nama", or comma lists).
 */
export function parseStudentNames(rawText: string): string[] {
  const normalized = rawText.trim();
  if (!normalized) return [];

  // Split by newline first; if only one line and contains commas/semicolons, split by those too
  const rawLines = normalized.includes('\n')
    ? normalized.split(/\r?\n/)
    : normalized.split(/[;,]+/);

  const seen = new Set<string>();
  const names: string[] = [];

  for (const rawLine of rawLines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Handle Excel tab-separated columns (e.g. "1\tAhmad Fauzi" or "202601\tAhmad Fauzi\t7A")
    if (line.includes('\t')) {
      const cells = line
        .split('\t')
        .map((c) => c.trim())
        .filter(Boolean);
      const nonNumericCell = cells.find((c) => /[a-zA-Z]/.test(c) && !/^(?:kelas|kls|l|p)\s*\d*$/i.test(c));
      line = nonNumericCell ?? cells[cells.length - 1] ?? '';
    }

    // Strip leading numbering or bullet markers ("1. ", "1) ", "01 - ", "- ", "• ")
    line = line
      .replace(/^\d{1,4}\s*[.):\-–]\s*/, '')
      .replace(/^[•*\-–]+\s*/, '')
      .trim();

    if (!line || /^\d+$/.test(line)) continue;

    const cleanName = line.slice(0, 100);
    const key = cleanName.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(cleanName);
    }
  }

  return names;
}
