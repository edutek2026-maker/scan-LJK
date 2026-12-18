import React, {useCallback, useEffect, useState} from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  Home,
  LogOut,
  Power,
  Printer,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import {useAppUpdate} from './hooks/useAppUpdate';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {
  loadLocalExams,
  loadLocalResults,
  saveLocalExams,
  saveLocalResults,
} from './services/localExamStore';
import {
  auth,
  logoutUser,
  onAuthStateChanged,
  signInWithGoogle,
  type User,
} from './services/firebase';
import {
  deleteExamCloud,
  deleteResultCloud,
  fetchExamsCloud,
  fetchResultsCloud,
  saveExamCloud,
  saveResultCloud,
} from './services/firebaseExamStore';
import type {DetectedAnswer, Exam, ScanConfidence, ScanResult} from './types';
import {calculateExamScore, createSafeId} from './utils/scoring';
import {CameraScanner} from './components/CameraScanner';
import {DashboardHome} from './components/DashboardHome';
import {ErrorBoundary} from './components/ErrorBoundary';
import {ExamManager} from './components/ExamManager';
import {LjkPrintGenerator} from './components/LjkPrintGenerator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {PWAUpdateBanner} from './components/PWAUpdateBanner';
import {ResultsGradebook} from './components/ResultsGradebook';

type AppTab = 'dashboard' | 'scan' | 'exams' | 'results' | 'print';

const NAV_ITEMS: {id: AppTab; label: string; icon: React.ComponentType<{className?: string}>}[] = [
  {id: 'dashboard', label: 'Beranda', icon: Home},
  {id: 'scan', label: 'Pindai', icon: Camera},
  {id: 'exams', label: 'Ujian', icon: ClipboardList},
  {id: 'results', label: 'Rekap', icon: FileSpreadsheet},
  {id: 'print', label: 'Cetak', icon: Printer},
];

function MainWorkspace({onExitApp}: {onExitApp: () => void}) {
  const isOnline = useOnlineStatus();
  const {
    needRefresh,
    isChecking: isCheckingUpdate,
    isUpdating,
    bannerDismissed,
    lastCheckStatus: updateStatus,
    lastCheckedAt,
    checkForUpdates,
    applyUpdate,
    dismissBanner,
  } = useAppUpdate();
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);

  const [exams, setExams] = useState<Exam[]>(() => loadLocalExams());
  const [selectedExamId, setSelectedExamId] = useState<string>(() => {
    const initialExams = loadLocalExams();
    return initialExams[0]?.id ?? '';
  });
  const [results, setResults] = useState<ScanResult[]>(() => {
    const initialExams = loadLocalExams();
    return initialExams[0]?.id ? loadLocalResults(initialExams[0].id) : [];
  });
  const [loadingResults, setLoadingResults] = useState(false);

  // Monitor Firebase Auth State & Sync Cloud Exams
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setIsAuthLoading(false);
      if (user) {
        setIsCloudSyncing(true);
        try {
          const cloudExams = await fetchExamsCloud(user.uid);
          setExams(cloudExams);
          setSelectedExamId((prev) =>
            cloudExams.some((e) => e.id === prev) ? prev : cloudExams[0]?.id ?? '',
          );
        } finally {
          setIsCloudSyncing(false);
        }
      } else {
        const localExams = loadLocalExams();
        setExams(localExams);
        setSelectedExamId((prev) =>
          localExams.some((e) => e.id === prev) ? prev : localExams[0]?.id ?? '',
        );
      }
    });
    return () => unsubscribe();
  }, []);

  const refreshExams = useCallback(async () => {
    if (currentUser) {
      setIsCloudSyncing(true);
      try {
        const cloudExams = await fetchExamsCloud(currentUser.uid);
        setExams(cloudExams);
        setSelectedExamId((prev) =>
          cloudExams.some((e) => e.id === prev) ? prev : cloudExams[0]?.id ?? '',
        );
      } finally {
        setIsCloudSyncing(false);
      }
    } else {
      const localExams = loadLocalExams();
      setExams(localExams);
      setSelectedExamId((prev) =>
        localExams.some((e) => e.id === prev) ? prev : localExams[0]?.id ?? '',
      );
    }
  }, [currentUser]);

  // Load results for selected exam
  const refreshResults = useCallback(async () => {
    if (!selectedExamId) {
      setResults([]);
      return;
    }
    setLoadingResults(true);
    try {
      if (currentUser) {
        const cloudRes = await fetchResultsCloud(selectedExamId, currentUser.uid);
        setResults(cloudRes);
      } else {
        setResults(loadLocalResults(selectedExamId));
      }
    } finally {
      setLoadingResults(false);
    }
  }, [selectedExamId, currentUser]);

  useEffect(() => {
    void refreshResults();
  }, [refreshResults]);

  const handleCreateExam = async (
    payload: Omit<Exam, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>,
  ) => {
    const now = Date.now();
    const created: Exam = {
      ...payload,
      id: createSafeId('exam'),
      ownerId: currentUser ? currentUser.uid : 'local_teacher',
      createdAtMs: now,
      updatedAtMs: now,
    };
    if (currentUser) {
      await saveExamCloud(created, currentUser.uid);
    } else {
      const next = [created, ...exams];
      saveLocalExams(next);
      setExams(next);
    }
    setSelectedExamId(created.id);
    await refreshExams();
  };

  const handleUpdateExam = async (updated: Exam) => {
    const saved: Exam = {
      ...updated,
      ownerId: currentUser ? currentUser.uid : updated.ownerId || 'local_teacher',
      updatedAtMs: Date.now(),
    };
    if (currentUser) {
      await saveExamCloud(saved, currentUser.uid);
    } else {
      const next = exams.map((e) => (e.id === saved.id ? saved : e));
      saveLocalExams(next);
      setExams(next);
    }
    await refreshExams();
  };

  const handleDeleteExam = async (examId: string) => {
    if (currentUser) {
      await deleteExamCloud(examId, currentUser.uid);
    } else {
      const remaining = exams.filter((e) => e.id !== examId);
      saveLocalExams(remaining);
      setExams(remaining);
    }
    if (selectedExamId === examId) {
      const remaining = exams.filter((e) => e.id !== examId);
      setSelectedExamId(remaining[0]?.id ?? '');
    }
    await refreshExams();
  };

  const handleSaveScanResult = async (payload: {
    exam: Exam;
    studentName: string;
    studentSubject: string;
    studentClass: string;
    detectedAnswers: DetectedAnswer[];
    confidence: ScanConfidence;
    scanNotes: string;
  }) => {
    const metrics = calculateExamScore(
      payload.exam.answerKey,
      payload.detectedAnswers,
      payload.exam.passingScore,
    );
    const now = Date.now();
    const saved: ScanResult = {
      id: createSafeId('res'),
      examId: payload.exam.id,
      ownerId: currentUser ? currentUser.uid : 'local_teacher',
      studentName: payload.studentName,
      studentSubject: payload.studentSubject,
      studentClass: payload.studentClass,
      detectedAnswers: payload.detectedAnswers,
      correctCount: metrics.correctCount,
      wrongCount: metrics.wrongCount,
      blankCount: metrics.blankCount,
      score: metrics.score,
      passed: metrics.passed,
      confidence: payload.confidence,
      scanNotes: payload.scanNotes,
      createdAtMs: now,
      updatedAtMs: now,
    };

    if (currentUser) {
      await saveResultCloud(saved, currentUser.uid);
    } else {
      const next = [saved, ...results];
      saveLocalResults(payload.exam.id, next);
      setResults(next);
    }
    await refreshResults();
  };

  const handleDeleteResult = async (examId: string, resultId: string) => {
    if (currentUser) {
      await deleteResultCloud(examId, resultId, currentUser.uid);
    } else {
      const next = results.filter((r) => r.id !== resultId);
      saveLocalResults(examId, next);
      setResults(next);
    }
    await refreshResults();
  };

  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;

  const activeTabIndex = NAV_ITEMS.findIndex((item) => item.id === activeTab);
  const prevTab = activeTabIndex > 0 ? NAV_ITEMS[activeTabIndex - 1] : null;
  const nextTab = activeTabIndex < NAV_ITEMS.length - 1 ? NAV_ITEMS[activeTabIndex + 1] : null;

  const goToTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 md:pb-12">
      {/* Sticky Top Update Banner + App Header */}
      <div className="no-print sticky top-0 z-30">
        <PWAUpdateBanner
          visible={needRefresh && !bannerDismissed && activeTab !== 'dashboard'}
          isUpdating={isUpdating}
          onApplyUpdate={applyUpdate}
          onDismiss={dismissBanner}
        />
        <header className="bg-white/90 backdrop-blur-md border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4">
            {/* Zone 1: Brand Title with Official Logo */}
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('dashboard');
              }}
              className="flex items-center gap-2.5 text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 group"
            >
              <img
                src="/alkhairaat-logo.png"
                alt="Logo Alkhairaat"
                className="w-8 h-8 rounded-lg object-contain shadow-sm border border-emerald-800/20 shrink-0"
              />
              <span className="truncate">Korektor LJK Alkhairaat</span>
            </a>

            {/* Zone 2: Desktop Single-Line Navigation */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-teal-700 text-teal-800 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Sync Status, Google Sign-In & PWA Install */}
            <div className="flex items-center gap-2.5 shrink-0">
              {currentUser ? (
                <div className="flex items-center gap-2">
                  <div className="hidden lg:flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl">
                    <UserIcon className="w-3.5 h-3.5 text-teal-700" />
                    <span className="truncate max-w-[120px]">{currentUser.displayName || currentUser.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void logoutUser()}
                    title="Keluar Akun Google"
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5 text-slate-500" />
                    <span className="hidden sm:inline">Keluar</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="min-h-[38px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors shadow-sm"
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>Sinkronisasi Google</span>
                </button>
              )}
              <PWAInstallButton />
            </div>
          </div>
        </header>
      </div>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
        {/* Compact Workspace Heading + Top Back/Next Controls */}
        <div className="no-print mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {activeTab === 'dashboard' && 'Beranda Korektor LJK Alkhairaat'}
              {activeTab === 'scan' && 'Pemindai Lembar Jawaban Kamera'}
              {activeTab === 'exams' && 'Kelola Ujian & Kunci Jawaban'}
              {activeTab === 'results' && 'Rekap Nilai & Analisis Soal'}
              {activeTab === 'print' && 'Cetak Lembar LJK Standar'}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
              {currentUser
                ? `Sinkronisasi Cloud Aktif · Masuk sebagai ${currentUser.displayName || currentUser.email}`
                : 'Penyimpanan lokal aktif · Masuk dengan Google untuk sinkronisasi antar perangkat'}
              {isCloudSyncing && ' · Menyinkronkan...'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!prevTab}
              onClick={() => prevTab && goToTab(prevTab.id)}
              title={prevTab ? `Kembali ke ${prevTab.label}` : 'Sudah di menu pertama'}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>
            <button
              type="button"
              disabled={!nextTab}
              onClick={() => nextTab && goToTab(nextTab.id)}
              title={nextTab ? `Lanjut ke ${nextTab.label}` : 'Sudah di menu terakhir'}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-teal-700 bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>

        {activeTab === 'dashboard' && (
          <DashboardHome
            exams={exams}
            activeExam={activeExam}
            results={results}
            isOnline={isOnline}
            needRefresh={needRefresh}
            isCheckingUpdate={isCheckingUpdate}
            isUpdating={isUpdating}
            updateStatus={updateStatus}
            lastCheckedAt={lastCheckedAt}
            onCheckUpdates={() => checkForUpdates(false)}
            onApplyUpdate={applyUpdate}
            onNavigate={(tab) => setActiveTab(tab)}
            onExitApp={onExitApp}
          />
        )}

        {activeTab === 'scan' && (
          <CameraScanner
            exams={exams}
            selectedExamId={selectedExamId}
            scannedStudentNames={results.map((r) => r.studentName)}
            onSelectExam={setSelectedExamId}
            onSaveResult={handleSaveScanResult}
          />
        )}

        {activeTab === 'exams' && (
          <ExamManager
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExam={setSelectedExamId}
            onCreateExam={handleCreateExam}
            onUpdateExam={handleUpdateExam}
            onDeleteExam={handleDeleteExam}
            onGoToScanner={(examId) => {
              setSelectedExamId(examId);
              setActiveTab('scan');
            }}
          />
        )}

        {activeTab === 'results' && (
          <ResultsGradebook
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExam={setSelectedExamId}
            results={results}
            isLoading={loadingResults}
            onDeleteResult={handleDeleteResult}
          />
        )}

        {activeTab === 'print' && <LjkPrintGenerator exam={activeExam} />}

        {/* Bottom Back & Next Tab Stepper */}
        <div className="no-print mt-7 pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={!prevTab}
            onClick={() => prevTab && goToTab(prevTab.id)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>{prevTab ? `Back: ${prevTab.label}` : 'Back'}</span>
          </button>

          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {activeTabIndex + 1} / {NAV_ITEMS.length}
          </span>

          <button
            type="button"
            disabled={!nextTab}
            onClick={() => nextTab && goToTab(nextTab.id)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <span>{nextTab ? `Next: ${nextTab.label}` : 'Next'}</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar (Natural Thumb Zone, <= 15% mobile height) */}
      <nav
        aria-label="Navigasi Utama"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center transition-colors ${
                  isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="mt-1 text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="no-print fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Mode Offline — Data tersimpan di perangkat</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [isExited, setIsExited] = useState(false);

  const handleExitApp = () => {
    setIsExited(true);
    try {
      window.close();
    } catch {
      // Browser security may block script-triggered window.close(); exited view remains active.
    }
  };

  return (
    <ErrorBoundary>
      {isExited ? (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-7 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-800 text-rose-400 flex items-center justify-center mx-auto mb-4">
              <Power className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-extrabold tracking-tight text-white">
              Sesi Aplikasi Telah Ditutup
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Kamera dan proses aplikasi sudah dihentikan. Jika jendela belum tertutup otomatis oleh browser HP Anda, silakan tutup tab ini atau usap (swipe) aplikasi dari daftar aplikasi terbaru.
            </p>
            <button
              type="button"
              onClick={() => setIsExited(false)}
              className="mt-6 min-h-[44px] w-full rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-500 transition-colors"
            >
              Buka Kembali Aplikasi
            </button>
          </div>
        </div>
      ) : (
        <main className="min-h-screen">
          <MainWorkspace onExitApp={handleExitApp} />
        </main>
      )}
    </ErrorBoundary>
  );
}
