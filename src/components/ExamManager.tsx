import React, {useMemo, useState} from 'react';
import {Check, CopyPlus, GraduationCap, Pencil, Plus, Search, Trash2, Users, X} from 'lucide-react';
import {FIELD_LIMITS, type AnswerOption, type Exam, type SemesterType} from '../types';
import {getUniqueClasses, groupExamsByClass} from '../utils/examGrouping';
import {extractCleanSubject} from '../utils/subjectExtractor';
import {parseStudentNames} from '../utils/studentListParser';

interface ExamManagerProps {
  exams: Exam[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  onCreateExam: (
    payload: Omit<Exam, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>,
  ) => Promise<void>;
  onUpdateExam: (exam: Exam) => Promise<void>;
  onDeleteExam: (examId: string) => Promise<void>;
  onGoToScanner: (examId: string) => void;
}

const DEFAULT_COUNT = 20;

function makeInitialKey(count: number): AnswerOption[] {
  const opts: AnswerOption[] = ['A', 'B', 'C', 'D'];
  return Array.from({length: count}, (_, i) => opts[i % 4]);
}

export const ExamManager: React.FC<ExamManagerProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  onCreateExam,
  onUpdateExam,
  onDeleteExam,
  onGoToScanner,
}) => {
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [gradeClass, setGradeClass] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [semester, setSemester] = useState<SemesterType>('Ganjil');
  const [questionCount, setQuestionCount] = useState(DEFAULT_COUNT);
  const [optionCount, setOptionCount] = useState<4 | 5>(4);
  const [passingScore, setPassingScore] = useState(75);
  const [answerKey, setAnswerKey] = useState<AnswerOption[]>(() => makeInitialKey(DEFAULT_COUNT));
  const [bulkInput, setBulkInput] = useState('');
  const [studentNamesInput, setStudentNamesInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClassFilter, setSelectedClassFilter] = useState('semua');
  const [isTitleCustomized, setIsTitleCustomized] = useState(false);
  const [isSubjectCustomized, setIsSubjectCustomized] = useState(false);

  const parsedStudentNames = useMemo(() => parseStudentNames(studentNamesInput), [studentNamesInput]);

  const uniqueClasses = useMemo(() => getUniqueClasses(exams), [exams]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exams.filter((e) => {
      if (selectedClassFilter !== 'semua') {
        const cls = e.gradeClass?.trim() || 'Tanpa Kelas';
        if (cls !== selectedClassFilter) return false;
      }
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.subject.toLowerCase().includes(q) ||
        (Boolean(e.gradeClass) && e.gradeClass.toLowerCase().includes(q))
      );
    });
  }, [exams, searchQuery, selectedClassFilter]);

  const groupedExams = useMemo(() => groupExamsByClass(filteredExams), [filteredExams]);

  const openNewForm = () => {
    setEditingExam(null);
    setTitle('');
    setSubject('');
    setGradeClass('');
    setAcademicYear('2026/2027');
    setSemester('Ganjil');
    setQuestionCount(20);
    setOptionCount(4);
    setPassingScore(75);
    setAnswerKey(makeInitialKey(20));
    setBulkInput('');
    setStudentNamesInput('');
    setFormError(null);
    setIsTitleCustomized(false);
    setIsSubjectCustomized(false);
    setIsFormOpen(true);
  };

  const openEditForm = (exam: Exam) => {
    setEditingExam(exam);
    setTitle(exam.title);
    setSubject(exam.subject);
    setGradeClass(exam.gradeClass);
    setAcademicYear(exam.academicYear);
    setSemester(exam.semester);
    setQuestionCount(exam.questionCount);
    setOptionCount(exam.optionCount);
    setPassingScore(exam.passingScore);
    setAnswerKey([...exam.answerKey]);
    setBulkInput('');
    setStudentNamesInput((exam.studentNames ?? []).join('\n'));
    setFormError(null);
    setIsTitleCustomized(true);
    setIsSubjectCustomized(true);
    setIsFormOpen(true);
  };

  const handleSubjectChange = (val: string) => {
    setSubject(val);
    setIsSubjectCustomized(val.trim().length > 0);
    if (!isTitleCustomized) {
      const clean = extractCleanSubject(val);
      setTitle(clean ? `Ujian ${clean}` : '');
    }
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    setIsTitleCustomized(val.trim().length > 0);
    if (!isSubjectCustomized) {
      setSubject(extractCleanSubject(val));
    }
  };

  const handleQuestionCountChange = (nextCount: number) => {
    const clamped = Math.min(FIELD_LIMITS.maxQuestions, Math.max(FIELD_LIMITS.minQuestions, nextCount));
    setQuestionCount(clamped);
    setAnswerKey((prev) => {
      const next = prev.slice(0, clamped);
      while (next.length < clamped) {
        next.push('A');
      }
      return next;
    });
  };

  const handleOptionCountChange = (nextOptCount: 4 | 5) => {
    setOptionCount(nextOptCount);
    if (nextOptCount === 4) {
      setAnswerKey((prev) => prev.map((k) => (k === 'E' ? 'D' : k)));
    }
  };

  const handleApplyBulk = () => {
    const allowed = optionCount === 5 ? /[A-E]/g : /[A-D]/g;
    const matches = bulkInput.toUpperCase().match(allowed);
    if (!matches || matches.length === 0) return;

    setAnswerKey((prev) => {
      const next = [...prev];
      for (let i = 0; i < Math.min(next.length, matches.length); i++) {
        next[i] = matches[i] as AnswerOption;
      }
      return next;
    });
    setBulkInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 2 || subject.trim().length < 2) {
      setFormError('Judul ujian dan mata pelajaran minimal 2 karakter.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingExam) {
        await onUpdateExam({
          ...editingExam,
          title: title.trim(),
          subject: subject.trim(),
          gradeClass: gradeClass.trim() || 'Kelas 8',
          academicYear: academicYear.trim() || '2026/2027',
          semester,
          questionCount,
          optionCount,
          passingScore,
          answerKey: answerKey.slice(0, questionCount),
          studentNames: parsedStudentNames,
        });
      } else {
        await onCreateExam({
          title: title.trim(),
          subject: subject.trim(),
          gradeClass: gradeClass.trim() || 'Kelas 8',
          academicYear: academicYear.trim() || '2026/2027',
          semester,
          questionCount,
          optionCount,
          passingScore,
          answerKey: answerKey.slice(0, questionCount),
          studentNames: parsedStudentNames,
        });
      }
      setIsFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan paket ujian.');
    } finally {
      setIsSaving(false);
    }
  };

  const letters: AnswerOption[] = optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Paket Ujian & Kunci Jawaban</h2>
          <p className="mt-1 text-sm text-slate-600">
            Atur jumlah soal, KKM, dan kunci jawaban pilihan ganda untuk setiap mata pelajaran.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Ujian Baru</span>
        </button>
      </div>

      {isFormOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              {editingExam ? 'Ubah Paket Ujian' : 'Buat Paket Ujian Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              aria-label="Tutup form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Paket Ujian</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.titleMax}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Misal: SAS Informatika, PAS Matematika"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Mata Pelajaran</label>
                <span className="text-[10px] text-teal-700 font-semibold">Otomatis ambil nama mapel</span>
              </div>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.subjectMax}
                value={subject}
                onChange={(e) => handleSubjectChange(e.target.value)}
                placeholder="Misal: Informatika, Matematika"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas / Rombel</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.gradeClassMax}
                value={gradeClass}
                onChange={(e) => setGradeClass(e.target.value)}
                placeholder="Misal: 7A, 8B, atau XII IPA 1"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value as SemesterType)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Ajaran</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.academicYearMax}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026/2027"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Soal</label>
                <input
                  type="number"
                  min={10}
                  max={50}
                  value={questionCount}
                  onChange={(e) => handleQuestionCountChange(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opsi</label>
                <select
                  value={optionCount}
                  onChange={(e) => handleOptionCountChange(Number(e.target.value) === 5 ? 5 : 4)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value={4}>A–D</option>
                  <option value={5}>A–E</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">KKM</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passingScore}
                  onChange={(e) => setPassingScore(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Paste Student Names List */}
          <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-700 shrink-0" />
                <label htmlFor="paste-student-names" className="text-xs font-bold text-slate-900">
                  Tempel Daftar Nama Siswa (Opsional — Sebelum Cetak / Pindai LJK)
                </label>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-teal-800 tabular-nums">
                  {parsedStudentNames.length} Siswa
                </span>
                {studentNamesInput.trim() && (
                  <button
                    type="button"
                    onClick={() => setStudentNamesInput('')}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Bersihkan
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="paste-student-names"
              rows={4}
              value={studentNamesInput}
              onChange={(e) => setStudentNamesInput(e.target.value)}
              placeholder={`Tempel daftar nama siswa dari Excel, Word, atau WhatsApp (1 nama per baris), contoh:\n1. Ahmad Fauzi\n2. Siti Nurhaliza\n3. Budi Santoso`}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Nomor urut otomatis dirapikan. Daftar nama ini langsung dipakai untuk mencetak LJK ber-nama siswa dan memilih nama siswa dengan 1 ketukan saat memindai.
            </p>
          </div>

          {/* Bulk Quick Fill */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tempel Kunci Cepat (Opsional)
              </label>
              <input
                type="text"
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder="Contoh: ACBD ABCD ACBD..."
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-mono uppercase text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleApplyBulk}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:mt-5"
            >
              <CopyPlus className="w-4 h-4" />
              <span>Terapkan</span>
            </button>
          </div>

          {/* Answer Key Grid */}
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">
              Kunci Jawaban ({questionCount} Nomor)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {answerKey.slice(0, questionCount).map((val, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-white"
                >
                  <span className="font-mono tabular-nums text-xs font-bold text-slate-700 w-7">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <div className="flex items-center gap-1">
                    {letters.map((lt) => (
                      <button
                        key={lt}
                        type="button"
                        onClick={() => {
                          const next = [...answerKey];
                          next[idx] = lt;
                          setAnswerKey(next);
                        }}
                        className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                          val === lt
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {lt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Paket Ujian'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Exam Cards Grouped by Class Level */}
      {exams.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-900">Belum Ada Ujian Tersimpan</p>
          <p className="mt-1 text-sm text-slate-600">
            Klik tombol Buat Ujian Baru untuk mulai membuat kunci jawaban.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Class Filter Bar & Search */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama ujian, mapel, atau kelas..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            {/* Segmented Class Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedClassFilter('semua')}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap transition-colors ${
                  selectedClassFilter === 'semua'
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                }`}
              >
                Semua Kelas ({exams.length})
              </button>
              {uniqueClasses.map((cls) => {
                const count = exams.filter((e) => (e.gradeClass?.trim() || 'Tanpa Kelas') === cls).length;
                const isActive = selectedClassFilter === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setSelectedClassFilter(cls)}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {cls} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grouped Exam Sections */}
          {groupedExams.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
              <p className="text-sm font-semibold text-slate-900">Tidak Ada Ujian yang Sesuai</p>
              <p className="mt-1 text-xs text-slate-500">
                Coba sesuaikan kata kunci pencarian atau pilih filter kelas lainnya.
              </p>
            </div>
          ) : (
            groupedExams.map((group) => (
              <section key={group.gradeClass} className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 px-1">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-teal-700" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Kelas {group.gradeClass.replace(/^kelas\s+/i, '')}
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {group.exams.length} Paket Ujian
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.exams.map((exam) => {
                    const isSelected = exam.id === selectedExamId;
                    return (
                      <div
                        key={exam.id}
                        className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                          isSelected ? 'border-teal-600 ring-1 ring-teal-600/20' : 'border-slate-200'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-bold text-slate-900 leading-snug">{exam.title}</h3>
                            {isSelected && (
                              <span className="text-xs font-bold text-teal-700 shrink-0">Aktif</span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                            <span className="font-semibold text-teal-800">{exam.subject}</span>
                            <span aria-hidden="true">·</span>
                            <span>{exam.gradeClass}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {exam.semester} {exam.academicYear}
                            </span>
                            {exam.studentNames && exam.studentNames.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-slate-700 tabular-nums">
                                  {exam.studentNames.length} Siswa
                                </span>
                              </>
                            )}
                          </div>
                          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs tabular-nums">
                            <div>
                              <span className="text-slate-500 block">Jumlah</span>
                              <span className="font-bold text-slate-900">{exam.questionCount} Soal</span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Opsi</span>
                              <span className="font-bold text-slate-900">
                                A–{exam.optionCount === 5 ? 'E' : 'D'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">KKM</span>
                              <span className="font-bold text-slate-900">{exam.passingScore}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectExam(exam.id);
                              onGoToScanner(exam.id);
                            }}
                            className="flex-1 min-h-[44px] rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                          >
                            Pindai LJK
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(exam)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                            aria-label={`Ubah ${exam.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteExam(exam.id)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 transition-colors"
                            aria-label={`Hapus ${exam.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
};
