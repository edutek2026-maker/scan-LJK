import type {Exam, ScanResult} from '../types';

const EXAMS_KEY = 'korektor_ljk_local_exams_v1';
const RESULTS_KEY = 'korektor_ljk_local_results_v1';
const LEGACY_DEMO_EXAM_ID = 'exam_demo_ipa_8';

export function loadLocalExams(): Exam[] {
  try {
    const raw = localStorage.getItem(EXAMS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const cleaned = (parsed as Exam[]).filter((exam) => exam.id !== LEGACY_DEMO_EXAM_ID);
    if (cleaned.length !== parsed.length) {
      saveLocalExams(cleaned);
      removeLegacyDemoResults();
    }
    return cleaned;
  } catch {
    return [];
  }
}

function removeLegacyDemoResults(): void {
  try {
    const raw = localStorage.getItem(RESULTS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, ScanResult[]>;
    if (parsed && LEGACY_DEMO_EXAM_ID in parsed) {
      delete parsed[LEGACY_DEMO_EXAM_ID];
      localStorage.setItem(RESULTS_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore storage errors
  }
}

export function saveLocalExams(exams: Exam[]): void {
  try {
    localStorage.setItem(EXAMS_KEY, JSON.stringify(exams));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalResults(examId: string): ScanResult[] {
  try {
    const raw = localStorage.getItem(RESULTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, ScanResult[]>;
    return Array.isArray(parsed[examId]) ? parsed[examId] : [];
  } catch {
    return [];
  }
}

export function saveLocalResults(examId: string, results: ScanResult[]): void {
  try {
    const raw = localStorage.getItem(RESULTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, ScanResult[]>) : {};
    parsed[examId] = results;
    localStorage.setItem(RESULTS_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}
