import React, {useEffect, useMemo, useState} from 'react';
import {Download, Printer, Users} from 'lucide-react';
import type {Exam} from '../types';
import {extractCleanSubject} from '../utils/subjectExtractor';

interface LjkPrintGeneratorProps {
  exam: Exam | null;
}

function renderCanonicalLjkDataUrl(exam: Exam, studentName = ''): string {
  const canvas = document.createElement('canvas');
  const width = 1240;
  const height = 1754; // A4 @ 150dpi
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const letters = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  const questionNumbers = Array.from({length: exam.questionCount}, (_, i) => i + 1);
  const colSize = Math.ceil(exam.questionCount / (exam.questionCount > 30 ? 3 : 2));
  const columns: number[][] = [];
  for (let i = 0; i < questionNumbers.length; i += colSize) {
    columns.push(questionNumbers.slice(i, i + colSize));
  }

  const cleanSubject = extractCleanSubject(exam.subject || exam.title);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 4 fiducial corner markers matching localOmrScanner.ts (m=48, ms=36 -> center=66)
  ctx.fillStyle = '#0f172a';
  const m = 48;
  const ms = 36;
  ctx.fillRect(m, m, ms, ms);
  ctx.fillRect(width - m - ms, m, ms, ms);
  ctx.fillRect(m, height - m - ms, ms, ms);
  ctx.fillRect(width - m - ms, height - m - ms, ms, ms);

  // Outer frame
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.strokeRect(104, 58, width - 208, height - 116);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LEMBAR JAWABAN ULANGAN PILIHAN GANDA (LJK)', width / 2, 118);

  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText(
    `${exam.title}  •  ${cleanSubject}  •  ${exam.gradeClass}  •  Semester ${exam.semester} ${exam.academicYear}`,
    width / 2,
    154,
  );

  // Divider
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(130, 178);
  ctx.lineTo(width - 130, 178);
  ctx.stroke();

  // Student Identity Boxes
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('Nama :', 136, 222);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(225, 194, 530, 42);

  if (studentName.trim()) {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(studentName.trim().slice(0, 38), 238, 222);
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Kelas :', 780, 222);
  ctx.strokeRect(865, 194, 240, 42);
  if (studentName.trim() && exam.gradeClass) {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(exam.gradeClass.slice(0, 18), 878, 222);
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Mapel :', 136, 278);
  ctx.strokeRect(225, 250, 300, 42);
  if (studentName.trim() && cleanSubject) {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(cleanSubject.slice(0, 22), 238, 278);
  }

  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('Petunjuk: Beri tanda silang (X) di dalam kotak pilihan jawaban.', 545, 278);

  // Questions Grid with Square Boxes for "X" answers
  const gridTop = 340;
  const gridWidth = width - 272;
  const colCount = columns.length;
  const colWidth = gridWidth / colCount;
  const rowHeight = Math.min(62, Math.floor((height - 440) / colSize));

  columns.forEach((col, colIdx) => {
    const startX = 136 + colIdx * colWidth;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(startX, gridTop - 22, colWidth - 18, col.length * rowHeight + 34);

    col.forEach((num, rowIdx) => {
      const cy = gridTop + rowIdx * rowHeight + 22;
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 21px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${String(num).padStart(2, '0')}.`, startX + 54, cy + 7);

      letters.forEach((letter, lIdx) => {
        const cx = startX + 94 + lIdx * 48;
        const boxSize = 28;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - boxSize / 2, cy - boxSize / 2, boxSize, boxSize);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(letter, cx, cy + 6);
      });
    });
  });

  ctx.textAlign = 'center';
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    'Pastikan keempat kotak hitam di sudut kertas terlihat saat difoto menggunakan Korektor LJK.',
    width / 2,
    height - 80,
  );

  return canvas.toDataURL('image/png');
}

export const LjkPrintGenerator: React.FC<LjkPrintGeneratorProps> = ({exam}) => {
  const studentList = useMemo(() => exam?.studentNames ?? [], [exam?.studentNames]);
  const [printMode, setPrintMode] = useState<'blank' | 'named'>(() =>
    studentList.length > 0 ? 'named' : 'blank',
  );
  const [previewStudentIndex, setPreviewStudentIndex] = useState(0);
  const [batchPrintUrls, setBatchPrintUrls] = useState<{name: string; url: string}[] | null>(null);

  useEffect(() => {
    setBatchPrintUrls(null);
    setPreviewStudentIndex(0);
    setPrintMode(studentList.length > 0 ? 'named' : 'blank');
  }, [exam?.id, studentList.length]);

  const safeIndex = Math.min(previewStudentIndex, Math.max(0, studentList.length - 1));
  const activeStudentName = printMode === 'named' ? studentList[safeIndex] ?? '' : '';

  const sheetUrl = useMemo(() => {
    if (!exam || typeof document === 'undefined') return '';
    return renderCanonicalLjkDataUrl(exam, activeStudentName);
  }, [exam, activeStudentName]);

  if (!exam) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <h2 className="text-lg font-bold text-slate-900">Belum Ada Paket Ujian</h2>
        <p className="mt-2 text-sm text-slate-600">
          Buat atau pilih paket ujian terlebih dahulu pada tab Ujian untuk mencetak lembar LJK yang sesuai.
        </p>
      </div>
    );
  }

  const handleDownloadPng = () => {
    if (!sheetUrl) return;
    const a = document.createElement('a');
    a.href = sheetUrl;
    const studentSlug = activeStudentName
      ? `-${activeStudentName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : '';
    a.download = `ljk-${exam.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${studentSlug}-${exam.questionCount}soal.png`;
    a.click();
  };

  const handlePrintSingle = () => {
    setBatchPrintUrls(null);
    window.setTimeout(() => window.print(), 60);
  };

  const handlePrintAllNamed = () => {
    if (studentList.length === 0) return;
    const pages = studentList.map((name) => ({
      name,
      url: renderCanonicalLjkDataUrl(exam, name),
    }));
    setBatchPrintUrls(pages);
    window.setTimeout(() => window.print(), 150);
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Template LJK Kotak Silang (X)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Format A4 dengan kotak segi empat khusus untuk tanda silang (X) serta 4 penanda sudut presisi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Unduh PNG</span>
            </button>
            <button
              type="button"
              onClick={handlePrintSingle}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-teal-700 bg-white px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50 transition-colors"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>{activeStudentName ? 'Cetak Lembar Ini' : 'Cetak LJK (A4)'}</span>
            </button>
            {studentList.length > 0 && (
              <button
                type="button"
                onClick={handlePrintAllNamed}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>Cetak Semua ({studentList.length} Siswa)</span>
              </button>
            )}
          </div>
        </div>

        {studentList.length > 0 && (
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setPrintMode('named')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  printMode === 'named'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                LJK Ber-Nama ({studentList.length} Siswa)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrintMode('blank');
                  setBatchPrintUrls(null);
                }}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  printMode === 'blank'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                LJK Kosong
              </button>
            </div>

            {printMode === 'named' && (
              <div className="flex items-center gap-2 min-w-0">
                <label htmlFor="preview-student-select" className="text-xs font-semibold text-slate-600 shrink-0">
                  Pratinjau Siswa:
                </label>
                <select
                  id="preview-student-select"
                  value={safeIndex}
                  onChange={(e) => setPreviewStudentIndex(Number(e.target.value))}
                  className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none max-w-xs"
                >
                  {studentList.map((name, idx) => (
                    <option key={`${idx}-${name}`} value={idx}>
                      {idx + 1}. {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Single Sheet Screen Preview + Default Print Target */}
      {!batchPrintUrls ? (
        <div className="print-only-sheet bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 shadow-sm max-w-3xl mx-auto">
          {sheetUrl && (
            <img
              src={sheetUrl}
              alt={`Template LJK ${exam.title}${activeStudentName ? ` - ${activeStudentName}` : ''}`}
              className="w-full h-auto rounded-lg border border-slate-100"
            />
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="no-print bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <p className="text-xs sm:text-sm font-medium text-teal-900">
              Menampilkan {batchPrintUrls.length} lembar LJK siap cetak (1 siswa per halaman A4).
            </p>
            <button
              type="button"
              onClick={() => setBatchPrintUrls(null)}
              className="text-xs font-bold text-teal-800 hover:underline shrink-0"
            >
              Kembali ke Pratinjau Tunggal
            </button>
          </div>

          {batchPrintUrls.map((page, idx) => (
            <div
              key={`${idx}-${page.name}`}
              className="print-only-sheet print-page-break bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 shadow-sm max-w-3xl mx-auto"
            >
              <img
                src={page.url}
                alt={`LJK ${page.name}`}
                className="w-full h-auto rounded-lg border border-slate-100"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
