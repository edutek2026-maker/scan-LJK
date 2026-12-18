export type AnswerOption = 'A' | 'B' | 'C' | 'D' | 'E';
export type DetectedAnswer = AnswerOption | 'KOSONG' | 'GANDA';
export type SemesterType = 'Ganjil' | 'Genap';
export type ScanConfidence = 'tinggi' | 'sedang' | 'perlu_cek';

export interface Exam {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  gradeClass: string;
  academicYear: string;
  semester: SemesterType;
  questionCount: number;
  optionCount: 4 | 5;
  passingScore: number;
  answerKey: AnswerOption[];
  studentNames?: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ScanResult {
  id: string;
  examId: string;
  ownerId: string;
  studentName: string;
  studentClass: string;
  studentSubject: string;
  detectedAnswers: DetectedAnswer[];
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  score: number;
  passed: boolean;
  confidence: ScanConfidence;
  scanNotes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ScanDetectionResponse {
  studentName: string;
  studentClass: string;
  studentSubject: string;
  answers: DetectedAnswer[];
  uncertainNumbers: number[];
  confidence: ScanConfidence;
  notes: string;
}

export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  titleMin: 2,
  titleMax: 120,
  subjectMin: 2,
  subjectMax: 60,
  gradeClassMin: 1,
  gradeClassMax: 30,
  academicYearMin: 4,
  academicYearMax: 20,
  studentNameMin: 1,
  studentNameMax: 100,
  studentSubjectMin: 1,
  studentSubjectMax: 60,
  studentClassMin: 1,
  studentClassMax: 30,
  scanNotesMax: 300,
  minQuestions: 10,
  maxQuestions: 50,
} as const;
