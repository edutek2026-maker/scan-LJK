import React from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  Power,
  Printer,
  RefreshCw,
} from 'lucide-react';
import type {UpdateCheckStatus} from '../hooks/useAppUpdate';
import type {Exam, ScanResult} from '../types';

type WorkspaceTab = 'scan' | 'exams' | 'results' | 'print';

interface DashboardHomeProps {
  exams: Exam[];
  activeExam: Exam | null;
  results: ScanResult[];
  isOnline: boolean;
  needRefresh: boolean;
  isCheckingUpdate: boolean;
  isUpdating: boolean;
  updateStatus: UpdateCheckStatus;
  lastCheckedAt: number | null;
  onCheckUpdates: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
  onNavigate: (tab: WorkspaceTab) => void;
  onExitApp: () => void;
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  exams,
  activeExam,
  results,
  isOnline,
  needRefresh,
  isCheckingUpdate,
  isUpdating,
  updateStatus,
  lastCheckedAt,
  onCheckUpdates,
  onApplyUpdate,
  onNavigate,
  onExitApp,
}) => {
  const passedCount = results.filter((r) => r.passed).length;

  const formattedCheckedTime = lastCheckedAt
    ? new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastCheckedAt))
    : null;

  const workspaceItems: {
    id: WorkspaceTab;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{className?: string}>;
  }[] = [
    {
      id: 'scan',
      title: 'Pindai Kamera LJK',
      subtitle: 'Koreksi jawaban siswa langsung lewat kamera HP atau galeri',
      icon: Camera,
    },
    {
      id: 'exams',
      title: 'Kelola Ujian & Kunci',
      subtitle: 'Buat paket soal baru dan atur kunci jawaban A–D / A–E',
      icon: ClipboardList,
    },
    {
      id: 'results',
      title: 'Rekap Nilai & CSV',
      subtitle: 'Lihat peringkat, analisis butir soal, dan unduh file Excel',
      icon: FileSpreadsheet,
    },
    {
      id: 'print',
      title: 'Cetak Lembar LJK',
      subtitle: 'Cetak atau unduh format LJK standar yang akurat dipindai',
      icon: Printer,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Official Alkhairaat App Identity Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-emerald-950 text-white rounded-3xl p-6 sm:p-7 shadow-sm border border-emerald-800/40 flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
        <img
          src="/alkhairaat-logo.png"
          alt="Logo Alkhairaat"
          className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl object-contain bg-black/20 p-1.5 border border-emerald-400/40 shadow-lg shrink-0"
        />
        <div className="text-center sm:text-left flex-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-xs font-semibold text-emerald-200 mb-2">
            <span>Identitas Resmi Alkhairaat</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Korektor LJK Alkhairaat
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-emerald-200/90 font-medium">
            Sistem Pemindai Lembar Jawaban Ujian Berbasis Kamera HP (Semua Jenjang)
          </p>
        </div>
      </div>
      {needRefresh ? (
        <section
          aria-live="polite"
          className="rounded-2xl bg-teal-800 text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-teal-700 flex items-center justify-center shrink-0">
              <RefreshCw className={`w-5 h-5 text-white ${isUpdating ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Pembaruan Aplikasi Tersedia</h2>
              <p className="mt-1 text-xs sm:text-sm text-teal-100 leading-relaxed">
                Versi terbaru sudah siap digunakan. Klik tombol Perbarui sebelum mulai mengoreksi lembar jawaban.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isUpdating}
            onClick={() => void onApplyUpdate()}
            className="min-h-[44px] rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-70 transition-colors whitespace-nowrap shrink-0"
          >
            {isUpdating ? 'Memperbarui...' : 'Perbarui Sekarang'}
          </button>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-teal-700 shrink-0">
              {isCheckingUpdate ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {updateStatus === 'checking' && 'Memeriksa pembaruan aplikasi...'}
                {updateStatus === 'up_to_date' && 'Aplikasi sudah menggunakan versi terbaru'}
                {updateStatus === 'offline' && 'Perangkat offline — belum dapat mengecek pembaruan'}
                {(updateStatus === 'idle' || updateStatus === 'update_ready') &&
                  'Status Aplikasi Siap Digunakan'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {formattedCheckedTime
                  ? `Terakhir diperiksa pukul ${formattedCheckedTime}`
                  : 'Pembaruan otomatis dicek saat perangkat terhubung internet'}
                {' · '}
                {isOnline ? 'Online' : 'Offline'}
                {' · '}
                Penyimpanan Lokal (Memori HP)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isCheckingUpdate}
            onClick={() => void onCheckUpdates()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 text-slate-600 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
            <span>{isCheckingUpdate ? 'Memeriksa...' : 'Cek Pembaruan'}</span>
          </button>
        </section>
      )}

      {/* Main Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Active Exam Summary & Primary Launch CTA */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-slate-500">Ujian Aktif Saat Ini</p>
            {activeExam ? (
              <>
                <h2 className="mt-1.5 text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  {activeExam.title}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  {activeExam.subject} · Kelas {activeExam.gradeClass} · {activeExam.questionCount} Soal · KKM{' '}
                  {activeExam.passingScore}
                </p>
              </>
            ) : (
              <>
                <h2 className="mt-1.5 text-xl font-extrabold text-slate-900 tracking-tight">
                  Belum Ada Paket Ujian
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Buat paket ujian dan kunci jawaban terlebih dahulu sebelum memindai lembar jawaban siswa.
                </p>
              </>
            )}

            <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-3 gap-4 tabular-nums">
              <div>
                <p className="text-xs text-slate-500">Paket Ujian</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">{exams.length}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Siswa Dipindai</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">{results.length}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Tuntas KKM</p>
                <p className="mt-1 text-2xl font-extrabold text-teal-700">{passedCount}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            {activeExam ? (
              <button
                type="button"
                onClick={() => onNavigate('scan')}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3 text-sm font-bold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                <Camera className="w-5 h-5" />
                <span>Masuk ke Pemindai LJK</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3 text-sm font-bold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                <ClipboardList className="w-5 h-5" />
                <span>Buat Paket Ujian</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              <span>Lihat Rekap Nilai</span>
            </button>
          </div>
        </section>

        {/* Workspace Menu List */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Halaman Kerja</h2>
          </div>

          <div className="divide-y divide-slate-100 flex-1 flex flex-col justify-between">
            {workspaceItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="w-full min-h-[68px] px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-teal-700 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{item.subtitle}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Exit App Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Tutup Aplikasi</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Menghentikan aktivitas kamera dan mengakhiri sesi aplikasi dengan aman.
          </p>
        </div>
        <button
          type="button"
          onClick={onExitApp}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
        >
          <Power className="w-4 h-4" />
          <span>Keluar Aplikasi</span>
        </button>
      </section>
    </div>
  );
};
