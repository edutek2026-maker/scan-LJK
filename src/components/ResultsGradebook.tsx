import React, {useMemo, useState} from 'react';
import {Download, Printer, Search, Trash2} from 'lucide-react';
import type {Exam, ScanResult} from '../types';
import {groupExamsByClass} from '../utils/examGrouping';
import {exportResultsToExcel, printResultsPdf} from '../utils/scoring';

interface ResultsGradebookProps {
  exams: Exam[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  results: ScanResult[];
  isLoading: boolean;
  onDeleteResult: (examId: string, resultId: string) => Promise<void>;
}

type StatusFilter = 'semua' | 'tuntas' | 'remedial';

export const ResultsGradebook: React.FC<ResultsGradebookProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  results,
  isLoading,
  onDeleteResult,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;
  const groupedExams = useMemo(() => groupExamsByClass(exams), [exams]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return results.filter((r) => {
      if (statusFilter === 'tuntas' && !r.passed) return false;
      if (statusFilter === 'remedial' && r.passed) return false;
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.studentClass.toLowerCase().includes(q) ||
        r.studentSubject.toLowerCase().includes(q)
      );
    });
  }, [results, searchQuery, statusFilter]);

  const summary = useMemo(() => {
    if (results.length === 0) {
      return {count: 0, avg: 0, passedCount: 0, highest: 0};
    }
    const sum = results.reduce((acc, r) => acc + r.score, 0);
    const passedCount = results.filter((r) => r.passed).length;
    const highest = Math.max(...results.map((r) => r.score));
    return {
      count: results.length,
      avg: Math.round((sum / results.length) * 10) / 10,
      passedCount,
      highest,
    };
  }, [results]);

  // Item analysis: percentage of students answering each question correctly
  const itemAnalysis = useMemo(() => {
    if (!activeExam || results.length === 0) return [];
    return activeExam.answerKey.map((key, idx) => {
      let correct = 0;
      for (const r of results) {
        if (r.detectedAnswers[idx] === key) correct++;
      }
      const pct = Math.round((correct / results.length) * 100);
      return {number: idx + 1, key, pct};
    });
  }, [activeExam, results]);

  if (!activeExam) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <h2 className="text-lg font-bold text-slate-900">Belum Ada Rekap Nilai</h2>
        <p className="mt-2 text-sm text-slate-600">
          Buat paket ujian dan pindai lembar jawaban siswa terlebih dahulu.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Exam Picker */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <label htmlFor="rekap-exam-select" className="block text-xs font-semibold text-slate-500">
            Rekap Nilai Ujian
          </label>
          <select
            id="rekap-exam-select"
            value={activeExam.id}
            onChange={(e) => onSelectExam(e.target.value)}
            className="mt-1 w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            {groupedExams.map((group) => (
              <optgroup key={group.gradeClass} label={`Kelas ${group.gradeClass.replace(/^kelas\s+/i, '')}`}>
                {group.exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.subject} · {ex.gradeClass})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={results.length === 0}
            onClick={() => exportResultsToExcel(activeExam, results)}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-40 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Unduh Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            disabled={results.length === 0}
            onClick={() => printResultsPdf()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-40 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / PDF Nilai</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Siswa Dipindai</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.count}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Rata-rata Kelas</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.avg}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Tuntas KKM ({activeExam.passingScore})</p>
          <p className="mt-1 text-2xl font-extrabold text-teal-700">
            {summary.passedCount} / {summary.count}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500">Nilai Tertinggi</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.highest}</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, kelas, atau mapel..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
          {(['semua', 'tuntas', 'remedial'] as StatusFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Student Scores List / Table */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat data nilai siswa...</div>
        ) : filteredResults.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-900">Belum Ada Data Hasil Koreksi</p>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan tab Pindai untuk memfoto lembar jawaban siswa.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredResults.map((r) => {
              const isExpanded = expandedId === r.id;
              return (
                <div key={r.id} className="p-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : r.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 truncate">{r.studentName}</p>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        {r.studentClass} · {r.studentSubject} · Benar {r.correctCount}/
                        {activeExam.questionCount}
                      </p>
                    </button>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <div className="text-right">
                        <p className="text-lg font-extrabold text-slate-900">{r.score}</p>
                        <p
                          className={`text-[11px] font-bold ${
                            r.passed ? 'text-teal-700' : 'text-rose-600'
                          }`}
                        >
                          {r.passed ? 'TUNTAS' : 'REMEDIAL'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteResult(r.examId, r.id)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        aria-label={`Hapus hasil ${r.studentName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <p className="text-xs font-semibold text-slate-600 mb-2">
                        Rincian Jawaban Siswa
                      </p>
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 font-mono text-xs tabular-nums">
                        {r.detectedAnswers.map((ans, idx) => {
                          const key = activeExam.answerKey[idx];
                          const ok = ans === key;
                          return (
                            <div
                              key={idx}
                              className={`rounded-lg border px-1.5 py-1 text-center ${
                                ok
                                  ? 'border-teal-200 bg-teal-50 text-teal-900'
                                  : 'border-rose-200 bg-rose-50 text-rose-900'
                              }`}
                            >
                              <span className="text-[10px] text-slate-500 block">{idx + 1}</span>
                              <span className="font-bold">{ans === 'KOSONG' ? '–' : ans}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Item Analysis (Analisis Butir Soal) */}
      {itemAnalysis.length > 0 && (
        <div className="no-print bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-base font-bold text-slate-900">Analisis Ketuntasan Butir Soal</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Persentase siswa yang menjawab benar pada setiap nomor soal.
          </p>
          <div className="mt-4 grid grid-cols-5 sm:grid-cols-10 gap-2 tabular-nums">
            {itemAnalysis.map((item) => (
              <div
                key={item.number}
                className="rounded-xl border border-slate-200 p-2 text-center bg-slate-50/50"
              >
                <span className="text-[11px] font-mono text-slate-500 block">
                  No.{item.number} ({item.key})
                </span>
                <span
                  className={`text-sm font-bold ${
                    item.pct >= 70
                      ? 'text-teal-700'
                      : item.pct >= 45
                        ? 'text-amber-700'
                        : 'text-rose-600'
                  }`}
                >
                  {item.pct}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Print-Only Formal Gradebook Report Document for PDF / Print */}
      <div className="hidden print:block space-y-4 font-sans text-slate-900 p-6">
        <div className="text-center pb-4 border-b-2 border-slate-900">
          <h1 className="text-xl font-bold uppercase tracking-wide">
            DAFTAR REKAP NILAI HASIL UJIAN / ASESMEN SEKOLAH
          </h1>
          <h2 className="text-lg font-extrabold text-emerald-900 mt-1">ALKHAIRAAT</h2>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs font-medium py-2">
          <div>
            <p><strong className="w-28 inline-block">Judul Ujian:</strong> {activeExam.title}</p>
            <p><strong className="w-28 inline-block">Mata Pelajaran:</strong> {activeExam.subject}</p>
            <p><strong className="w-28 inline-block">Kelas / Rombel:</strong> {activeExam.gradeClass}</p>
          </div>
          <div>
            <p><strong className="w-28 inline-block">Semester:</strong> {activeExam.semester} ({activeExam.academicYear})</p>
            <p><strong className="w-28 inline-block">KKM:</strong> {activeExam.passingScore}</p>
            <p><strong className="w-28 inline-block">Total Siswa:</strong> {results.length}</p>
          </div>
        </div>

        <table className="w-full border-collapse text-xs mt-4">
          <thead>
            <tr className="bg-slate-200 text-slate-900">
              <th className="border border-slate-400 p-2 text-center w-10">No</th>
              <th className="border border-slate-400 p-2 text-left">Nama Siswa</th>
              <th className="border border-slate-400 p-2 text-center w-20">Kelas</th>
              <th className="border border-slate-400 p-2 text-center w-16">Benar</th>
              <th className="border border-slate-400 p-2 text-center w-16">Salah</th>
              <th className="border border-slate-400 p-2 text-center w-20">Nilai Akhir</th>
              <th className="border border-slate-400 p-2 text-center w-24">Status</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r, idx) => (
              <tr key={r.id}>
                <td className="border border-slate-400 p-2 text-center">{idx + 1}</td>
                <td className="border border-slate-400 p-2 font-semibold">{r.studentName}</td>
                <td className="border border-slate-400 p-2 text-center">{r.studentClass}</td>
                <td className="border border-slate-400 p-2 text-center">{r.correctCount}</td>
                <td className="border border-slate-400 p-2 text-center">{r.wrongCount}</td>
                <td className="border border-slate-400 p-2 text-center font-bold">{r.score}</td>
                <td className={`border border-slate-400 p-2 text-center font-bold ${r.passed ? 'text-teal-800' : 'text-rose-700'}`}>
                  {r.passed ? 'TUNTAS' : 'REMEDIAL'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-8 flex justify-between pt-12 text-xs">
          <div className="text-center">
            <p>Mengetahui,</p>
            <p className="font-bold">Kepala Sekolah / Madrasah</p>
            <div className="h-16" />
            <p className="border-b border-slate-800 w-48 mx-auto" />
          </div>
          <div className="text-center">
            <p>Guru Mata Pelajaran,</p>
            <p className="font-bold">{activeExam.subject}</p>
            <div className="h-16" />
            <p className="border-b border-slate-800 w-48 mx-auto" />
          </div>
        </div>
      </div>
    </div>
  );
};
