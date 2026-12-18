import * as XLSX from 'xlsx';
import type {AnswerOption, DetectedAnswer, Exam, ScanConfidence, ScanResult} from '../types';

export function calculateExamScore(
  answerKey: AnswerOption[],
  detectedAnswers: DetectedAnswer[],
  passingScore: number,
): {
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  score: number;
  passed: boolean;
} {
  const total = answerKey.length;
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  for (let i = 0; i < total; i++) {
    const key = answerKey[i];
    const student = detectedAnswers[i] ?? 'KOSONG';
    if (student === 'KOSONG' || student === 'GANDA') {
      blankCount++;
    } else if (student === key) {
      correctCount++;
    } else {
      wrongCount++;
    }
  }

  const score = total > 0 ? Math.round((correctCount / total) * 1000) / 10 : 0;
  const passed = score >= passingScore;

  return {
    correctCount,
    wrongCount,
    blankCount,
    score,
    passed,
  };
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function exportResultsToExcel(exam: Exam, results: ScanResult[]): void {
  const summaryData = [
    ['REKAP NILAI UJIAN / ASESMEN SEKOLAH (ALKHAIRAAT)'],
    ['Judul Ujian:', exam.title],
    ['Mata Pelajaran:', exam.subject],
    ['Kelas / Rombel:', exam.gradeClass],
    ['Semester & Tahun:', `${exam.semester} ${exam.academicYear}`],
    ['Jumlah Soal:', exam.questionCount],
    ['KKM:', exam.passingScore],
    ['Total Siswa Dipindai:', results.length],
    [],
  ];

  const tableHeaders = [
    'No',
    'Nama Siswa',
    'Kelas',
    'Mapel',
    'Benar',
    'Salah',
    'Kosong/Ganda',
    'Nilai Akhir',
    'Status KKM',
    'Catatan Pindai',
  ];

  const tableRows = results.map((r, idx) => [
    idx + 1,
    r.studentName,
    r.studentClass,
    r.studentSubject,
    r.correctCount,
    r.wrongCount,
    r.blankCount,
    r.score,
    r.passed ? 'TUNTAS' : 'REMEDIAL',
    r.scanNotes || '-',
  ]);

  const wsData = [...summaryData, tableHeaders, ...tableRows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Nilai');

  const safeTitle = exam.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 35);
  XLSX.writeFile(wb, `rekap-nilai-${safeTitle || 'ujian'}.xlsx`);
}

export function printResultsPdf(): void {
  window.print();
}

export function getConfidenceLabel(confidence: ScanConfidence): string {
  switch (confidence) {
    case 'tinggi':
      return 'Akurasi Tinggi';
    case 'sedang':
      return 'Periksa Sebagian';
    case 'perlu_cek':
      return 'Wajib Verifikasi';
  }
}
