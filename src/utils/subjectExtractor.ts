/**
 * Extracts the pure subject name (e.g. "Informatika" from "SAS Informatika",
 * "PAS Matematika", "PTS Bahasa Indonesia", "Sumatif Akhir Semester IPA", etc.)
 * without mutating multi-word subject names like "Bahasa Indonesia" or "IPA Terpadu".
 */
const EXAM_PREFIX_PATTERNS: RegExp[] = [
  /^(?:asesmen|assesmen)\s+sumatif\s+(?:akhir|tengah)\s+(?:semester|tahun|jenjang)\s*[:\-–/]*\s*/i,
  /^sumatif\s+(?:akhir|tengah)\s+(?:semester|tahun|jenjang)\s*[:\-–/]*\s*/i,
  /^penilaian\s+(?:akhir|tengah)\s+(?:semester|tahun)\s*[:\-–/]*\s*/i,
  /^ulangan\s+(?:akhir|tengah)\s+(?:semester|tahun)\s*[:\-–/]*\s*/i,
  /^ulangan\s+(?:harian|umum|blok)\s*[:\-–/]*\s*/i,
  /^ujian\s+(?:sekolah|madrasah|nasional|akhir|tengah|semester|harian|praktik|praktek)\s*[:\-–/]*\s*/i,
  /^(?:try\s*out|asesmen|sumatif|evaluasi|latihan|ulangan|ujian|soal|paket|ljk)\s*[:\-–/]*\s*/i,
  /^(?:sas|sts|pas|pts|pat|uas|uts|uh|ph|us|um|un|to|asaj|asa|psaj|psat|psas)\b\s*[:\-–/]*\s*/i,
  /^(?:ganjil|genap|semester\s*(?:1|2|i|ii|ganjil|genap))\s*[:\-–/]*\s*/i,
];

const EXAM_SUFFIX_PATTERNS: RegExp[] = [
  /\s*[-–/]*\s*(?:semester\s*(?:1|2|i|ii|ganjil|genap)|ganjil|genap)\s*$/i,
  /\s*[-–/]*\s*(?:kelas|kls)\s*[0-9ivx]+\s*[a-z]*\s*$/i,
  /\s*[-–/]*\s*(?:20\d{2}\s*[/\-]\s*20\d{2})\s*$/i,
];

export function extractCleanSubject(rawInput: string): string {
  let cleaned = rawInput.trim();
  if (!cleaned) return '';

  // Iteratively strip leading exam prefixes (e.g. "Paket SAS Informatika" -> "Informatika")
  let changed = true;
  let guard = 0;
  while (changed && guard < 6) {
    changed = false;
    guard++;
    for (const pattern of EXAM_PREFIX_PATTERNS) {
      const next = cleaned.replace(pattern, '').trim();
      if (next && next !== cleaned) {
        cleaned = next;
        changed = true;
      }
    }
  }

  // Strip trailing semester/class/year markers if attached
  for (const suffixPattern of EXAM_SUFFIX_PATTERNS) {
    const next = cleaned.replace(suffixPattern, '').trim();
    if (next) {
      cleaned = next;
    }
  }

  return cleaned || rawInput.trim();
}
