import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  ImagePlus,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AnswerOption,
  DetectedAnswer,
  Exam,
  ScanConfidence,
  ScanDetectionResponse,
} from '../types';
import {scanLjkLocally} from '../utils/localOmrScanner';
import {calculateExamScore, getConfidenceLabel} from '../utils/scoring';
import {groupExamsByClass} from '../utils/examGrouping';
import {extractCleanSubject} from '../utils/subjectExtractor';

interface CameraScannerProps {
  exams: Exam[];
  selectedExamId: string;
  scannedStudentNames?: string[];
  onSelectExam: (examId: string) => void;
  onSaveResult: (payload: {
    exam: Exam;
    studentName: string;
    studentSubject: string;
    studentClass: string;
    detectedAnswers: DetectedAnswer[];
    confidence: ScanConfidence;
    scanNotes: string;
  }) => Promise<void>;
}

async function compressImageToBase64(
  source: HTMLVideoElement | Blob,
): Promise<{base64: string; mimeType: string; previewUrl: string}> {
  const maxDim = 1600;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas gambar tidak tersedia.');

  if (source instanceof HTMLVideoElement) {
    const vw = source.videoWidth || 1280;
    const vh = source.videoHeight || 720;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  } else {
    const imgUrl = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal memuat gambar LJK.'));
        el.src = imgUrl;
      });
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  return {
    base64: dataUrl,
    mimeType: 'image/jpeg',
    previewUrl: dataUrl,
  };
}

function buildSampleFilledSheetBlob(exam: Exam): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const width = 1240;
  const height = 1754;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 4 fiducial corner markers matching LjkPrintGenerator.tsx
  ctx.fillStyle = '#0f172a';
  const m = 48;
  const ms = 36;
  ctx.fillRect(m, m, ms, ms);
  ctx.fillRect(width - m - ms, m, ms, ms);
  ctx.fillRect(m, height - m - ms, ms, ms);
  ctx.fillRect(width - m - ms, height - m - ms, ms, ms);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.strokeRect(104, 58, width - 208, height - 116);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LEMBAR JAWABAN ULANGAN PILIHAN GANDA (LJK)', width / 2, 118);

  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText(
    `${exam.title}  •  ${exam.subject}  •  ${exam.gradeClass}  •  Semester ${exam.semester} ${exam.academicYear}`,
    width / 2,
    154,
  );

  ctx.textAlign = 'left';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('Nama : Raka Pratama', 136, 222);
  ctx.fillText(`Kelas : ${exam.gradeClass}`, 780, 222);
  ctx.fillText(`Mapel : ${exam.subject}`, 136, 278);

  const letters = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  const colCount = exam.questionCount > 30 ? 3 : 2;
  const colSize = Math.ceil(exam.questionCount / colCount);
  const gridTop = 340;
  const gridWidth = width - 272;
  const colWidth = gridWidth / colCount;
  const rowHeight = Math.min(62, Math.floor((height - 440) / colSize));

  for (let i = 0; i < exam.questionCount; i++) {
    const colIdx = Math.floor(i / colSize);
    const rowIdx = i % colSize;
    const startX = 136 + colIdx * colWidth;
    const cy = gridTop + rowIdx * rowHeight + 22;

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${String(i + 1).padStart(2, '0')}.`, startX + 54, cy + 7);

    const keyOpt = exam.answerKey[i] ?? 'A';
    const altIdx = (letters.indexOf(keyOpt) + 1) % letters.length;
    const chosen = i % 5 === 4 ? letters[altIdx] : keyOpt;

    letters.forEach((lt, lIdx) => {
      const cx = startX + 94 + lIdx * 48;
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, Math.PI * 2);
      if (lt === chosen) {
        ctx.fillStyle = '#0f172a';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#334155';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lt, cx, cy + 6);
      }
    });
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Gagal membuat sampel LJK.'))),
      'image/jpeg',
      0.92,
    );
  });
}

export const CameraScanner: React.FC<CameraScannerProps> = ({
  exams,
  selectedExamId,
  scannedStudentNames = [],
  onSelectExam,
  onSaveResult,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const [scanEngine, setScanEngine] = useState<'ai' | 'local'>('ai');
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Review state after scan
  const [reviewAnswers, setReviewAnswers] = useState<DetectedAnswer[] | null>(null);
  const [uncertainNumbers, setUncertainNumbers] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<ScanConfidence>('tinggi');
  const [scanNotes, setScanNotes] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentClass, setStudentClass] = useState(activeExam?.gradeClass || '');
  const [studentSubject, setStudentSubject] = useState(() =>
    activeExam ? extractCleanSubject(activeExam.subject || activeExam.title) : '',
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const groupedExams = useMemo(() => groupExamsByClass(exams), [exams]);

  const rosterStudents = useMemo(() => {
    const names = activeExam?.studentNames ?? [];
    const scannedSet = new Set(scannedStudentNames.map((n) => n.trim().toLowerCase()));
    const unscanned: string[] = [];
    const scanned: string[] = [];
    for (const name of names) {
      if (scannedSet.has(name.trim().toLowerCase())) {
        scanned.push(name);
      } else {
        unscanned.push(name);
      }
    }
    return {total: names.length, unscanned, scanned};
  }, [activeExam?.studentNames, scannedStudentNames]);

  useEffect(() => {
    if (activeExam) {
      setStudentSubject(extractCleanSubject(activeExam.subject || activeExam.title));
      setStudentClass(activeExam.gradeClass);
    }
  }, [activeExam?.id, activeExam?.subject, activeExam?.title, activeExam?.gradeClass]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Pilih Foto LJK.');
      return;
    }

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: {ideal: 'environment'},
          width: {ideal: 1920},
          height: {ideal: 1080},
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {torch?: boolean};
        setTorchSupported(Boolean(caps.torch));
      }
    } catch {
      setCameraError(
        'Izin kamera belum aktif atau kamera belakang tidak ditemukan. Anda tetap bisa memakai tombol Ambil / Pilih Foto LJK.',
      );
    }
  }, [stopCamera]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {aiConfigured?: boolean} | null) => {
        if (active && data && data.aiConfigured === false) {
          setScanEngine('local');
        }
      })
      .catch(() => {
        if (active) setScanEngine('local');
      });

    return () => {
      active = false;
      stopCamera();
    };
  }, [stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch errors
    }
  };

  const runScanRequest = async (
    base64: string,
    mimeType: string,
    previewUrl: string,
    overrideEngine?: 'ai' | 'local',
  ) => {
    if (!activeExam) return;
    const engine = overrideEngine ?? scanEngine;
    setPreviewImage(previewUrl);
    setIsScanning(true);
    setScanError(null);
    setSavedBanner(null);

    try {
      let data: ScanDetectionResponse;

      if (engine === 'local') {
        data = await scanLjkLocally(previewUrl, activeExam.questionCount, activeExam.optionCount);
      } else {
        const res = await fetch('/api/scan-ljk', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            imageBase64: base64,
            mimeType,
            questionCount: activeExam.questionCount,
            optionCount: activeExam.optionCount,
            examTitle: activeExam.title,
          }),
        });

        const json = (await res.json()) as ScanDetectionResponse & {error?: string};
        if (!res.ok) {
          throw new Error(json.error || 'Gagal menganalisis lembar jawaban.');
        }
        data = json;
      }

      setStudentName(data.studentName || '');
      setStudentClass(data.studentClass || activeExam.gradeClass);
      setStudentSubject(
        extractCleanSubject(data.studentSubject || activeExam.subject || activeExam.title),
      );
      setReviewAnswers(data.answers);
      setUncertainNumbers(data.uncertainNumbers || []);
      setConfidence(data.confidence || 'sedang');
      setScanNotes(data.notes || '');
      stopCamera();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memindai.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleCaptureCamera = async () => {
    if (!videoRef.current || !cameraActive) return;
    try {
      const {base64, mimeType, previewUrl} = await compressImageToBase64(videoRef.current);
      await runScanRequest(base64, mimeType, previewUrl);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Gagal menangkap foto dari kamera.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const {base64, mimeType, previewUrl} = await compressImageToBase64(file);
      await runScanRequest(base64, mimeType, previewUrl);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Gagal memproses file foto.');
    }
  };

  const handleTestSampleSheet = async () => {
    if (!activeExam) return;
    try {
      const blob = await buildSampleFilledSheetBlob(activeExam);
      const {base64, mimeType, previewUrl} = await compressImageToBase64(blob);
      await runScanRequest(base64, mimeType, previewUrl);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Gagal membuat sampel LJK.');
    }
  };

  const resetReview = () => {
    setReviewAnswers(null);
    setPreviewImage(null);
    setScanError(null);
    setUncertainNumbers([]);
    setScanNotes('');
    setStudentName('');
    setStudentClass(activeExam?.gradeClass || '');
    setStudentSubject(
      activeExam ? extractCleanSubject(activeExam.subject || activeExam.title) : '',
    );
    void startCamera();
  };

  const handleOverrideAnswer = (index: number, nextVal: DetectedAnswer) => {
    if (!reviewAnswers) return;
    const copy = [...reviewAnswers];
    copy[index] = nextVal;
    setReviewAnswers(copy);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam || !reviewAnswers) return;
    setIsSaving(true);
    setScanError(null);
    try {
      const fallbackSubject = extractCleanSubject(activeExam.subject || activeExam.title);
      await onSaveResult({
        exam: activeExam,
        studentName: studentName.trim() || 'Siswa Tanpa Nama',
        studentClass: studentClass.trim() || activeExam.gradeClass,
        studentSubject: studentSubject.trim() || fallbackSubject,
        detectedAnswers: reviewAnswers,
        confidence,
        scanNotes,
      });
      setSavedBanner(`Nilai ${studentName.trim() || 'Siswa'} berhasil disimpan.`);
      setReviewAnswers(null);
      setPreviewImage(null);
      setStudentName('');
      setStudentClass(activeExam.gradeClass);
      setStudentSubject(fallbackSubject);
      setUncertainNumbers([]);
      setScanNotes('');
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Gagal menyimpan hasil koreksi.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!activeExam) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <h2 className="text-lg font-bold text-slate-900">Pilih atau Buat Paket Ujian</h2>
        <p className="mt-2 text-sm text-slate-600">
          Sebelum memindai lembar jawaban, siapkan minimal satu ujian dan kunci jawaban pada tab Ujian.
        </p>
      </div>
    );
  }

  const optionsList: AnswerOption[] =
    activeExam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

  const scoreMetrics = reviewAnswers
    ? calculateExamScore(activeExam.answerKey, reviewAnswers, activeExam.passingScore)
    : null;

  return (
    <div className="space-y-5">
      {/* Active Exam & Mode Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <label htmlFor="scanner-exam-select" className="block text-xs font-semibold text-slate-500">
            Paket Ujian Aktif (Dikelompokkan Per Jenjang Kelas)
          </label>
          <select
            id="scanner-exam-select"
            value={activeExam.id}
            onChange={(e) => onSelectExam(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            {groupedExams.map((group) => (
              <optgroup key={group.gradeClass} label={`Kelas ${group.gradeClass.replace(/^kelas\s+/i, '')}`}>
                {group.exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.subject} · {ex.questionCount} Soal)
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setScanEngine('ai')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                scanEngine === 'ai'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mode AI Kamera
            </button>
            <button
              type="button"
              onClick={() => setScanEngine('local')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                scanEngine === 'local'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mode OMR Offline
            </button>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-slate-600 tabular-nums shrink-0">
            <span>{activeExam.questionCount} Soal</span>
            <span aria-hidden="true">·</span>
            <span>Opsi A–{activeExam.optionCount === 5 ? 'E' : 'D'}</span>
            <span aria-hidden="true">·</span>
            <span>KKM {activeExam.passingScore}</span>
          </div>
        </div>
      </div>

      {savedBanner && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0" />
            <span>{savedBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSavedBanner(null)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-teal-700 hover:bg-teal-100"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {scanError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Pemindaian Tidak Berhasil</p>
              <p className="mt-0.5 text-rose-800">{scanError}</p>
            </div>
          </div>
          {scanEngine === 'ai' && previewImage && (
            <button
              type="button"
              onClick={() => {
                setScanEngine('local');
                void runScanRequest(previewImage, 'image/jpeg', previewImage, 'local');
              }}
              className="min-h-[40px] rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Pindai Pakai OMR Offline
            </button>
          )}
        </div>
      )}

      {/* Scanner Viewport OR Review Mode */}
      {!reviewAnswers ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Optical Viewfinder */}
          <div className="lg:col-span-7 bg-slate-950 rounded-2xl overflow-hidden relative flex flex-col justify-between min-h-[380px] sm:min-h-[460px]">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`absolute inset-0 w-full h-full object-cover ${
                cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            />

            {previewImage && isScanning && (
              <img
                src={previewImage}
                alt="Pratinjau LJK yang sedang dipindai"
                className="absolute inset-0 w-full h-full object-contain bg-slate-950 opacity-75"
              />
            )}

            {/* Alignment Frame Overlay */}
            <div className="relative z-10 p-4 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent">
              <span className="text-xs font-medium text-white/90">
                {cameraActive ? 'Sejajarkan 4 sudut LJK ke bingkai' : 'Kamera Siap Dipakai'}
              </span>
              {torchSupported && cameraActive && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl px-3 text-xs font-semibold transition-colors ${
                    torchOn ? 'bg-amber-400 text-slate-950' : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Flashlight className="w-4 h-4 mr-1.5" />
                  <span>{torchOn ? 'Lampu Nyala' : 'Lampu'}</span>
                </button>
              )}
            </div>

            {cameraActive && !isScanning && (
              <div className="relative z-10 flex-1 flex items-center justify-center p-6 pointer-events-none">
                <div className="w-full max-w-sm aspect-[3/4] border-2 border-dashed border-teal-400/80 rounded-xl relative">
                  <span className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-teal-400 rounded-tl-md" />
                  <span className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-teal-400 rounded-tr-md" />
                  <span className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-teal-400 rounded-bl-md" />
                  <span className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-teal-400 rounded-br-md" />
                </div>
              </div>
            )}

            {!cameraActive && !isScanning && (
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 text-center">
                <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center text-teal-300 mb-4">
                  <Camera className="w-8 h-8" />
                </div>
                <h3 className="text-base font-bold text-white">Aktifkan Kamera HP Anda</h3>
                <p className="mt-1.5 text-xs text-slate-300 max-w-xs leading-relaxed">
                  {cameraError ||
                    'Arahkan kamera ke lembar jawaban siswa. Pastikan cahaya terang dan tidak terpotong.'}
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="mt-5 min-h-[48px] rounded-xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white hover:bg-teal-500 transition-colors"
                >
                  Buka Kamera Belakang
                </button>
              </div>
            )}

            {isScanning && (
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 bg-slate-950/60 backdrop-blur-[2px] text-center">
                <RefreshCw className="w-9 h-9 text-teal-400 animate-spin mb-3" />
                <p className="text-sm font-semibold text-white">Membaca Jawaban LJK...</p>
                <p className="mt-1 text-xs text-slate-300">
                  Mendeteksi identitas siswa & {activeExam.questionCount} nomor soal
                </p>
              </div>
            )}

            {/* Bottom Thumb-Zone Controls */}
            <div className="relative z-10 p-4 bg-gradient-to-t from-black/85 via-black/55 to-transparent flex flex-col sm:flex-row gap-2.5">
              {cameraActive ? (
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => void handleCaptureCamera()}
                  className="flex-1 min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-sm font-bold text-white hover:bg-teal-500 disabled:opacity-50 transition-colors"
                >
                  <Camera className="w-5 h-5" />
                  <span>Ambil Foto & Koreksi</span>
                </button>
              ) : null}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />

              <button
                type="button"
                disabled={isScanning}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/25 disabled:opacity-50 transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Pilih / Foto LJK</span>
              </button>
            </div>
          </div>

          {/* Right Column: Quick Tips & Real End-to-End Sample Test */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Panduan Pemindaian Cepat</h3>
              <ol className="mt-3 space-y-2.5 text-sm text-slate-600">
                <li className="flex gap-2.5">
                  <span className="font-mono font-bold text-teal-700">01.</span>
                  <span>Letakkan LJK di meja yang terang dan rata tanpa lipatan tajam.</span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-mono font-bold text-teal-700">02.</span>
                  <span>Pastikan seluruh 4 sudut kotak hitam dan kolom jawaban masuk ke bingkai kamera.</span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-mono font-bold text-teal-700">03.</span>
                  <span>Setelah terbaca, nilai otomatis dihitung dan Anda bisa koreksi manual bila ada nomor buram.</span>
                </li>
              </ol>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-700">Uji Coba Tanpa Kertas</p>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Ingin mengetes akurasi pemindaian langsung dari layar ini? Buat contoh LJK terisi lalu pindai dengan mesin AI.
              </p>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => void handleTestSampleSheet()}
                className="mt-3 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-teal-700" />
                <span>Pindai Contoh LJK Terisi</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Review & Instant Score Confirmation Form */
        <form onSubmit={(e) => void handleConfirmSave(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Score Summary + Student Info */}
          <div className="lg:col-span-5 space-y-5">
            {scoreMetrics && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Nilai Akhir Siswa</p>
                    <p className="mt-1 text-4xl font-extrabold text-slate-900 tabular-nums">
                      {scoreMetrics.score}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block text-xs font-bold ${
                        scoreMetrics.passed ? 'text-teal-700' : 'text-rose-700'
                      }`}
                    >
                      {scoreMetrics.passed ? 'TUNTAS KKM' : 'PERLU REMEDIAL'}
                    </span>
                    <p className="mt-1 text-xs text-slate-500">
                      {getConfidenceLabel(confidence)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3 text-center tabular-nums">
                  <div>
                    <p className="text-xs text-slate-500">Benar</p>
                    <p className="text-lg font-bold text-teal-700">{scoreMetrics.correctCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Salah</p>
                    <p className="text-lg font-bold text-rose-600">{scoreMetrics.wrongCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Kosong/Ganda</p>
                    <p className="text-lg font-bold text-amber-600">{scoreMetrics.blankCount}</p>
                  </div>
                </div>

                {scanNotes && (
                  <p className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                    Catatan foto: {scanNotes}
                  </p>
                )}
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Identitas Siswa</h3>
                {rosterStudents.total > 0 && (
                  <span className="text-[11px] font-semibold text-teal-700 tabular-nums">
                    Sisa {rosterStudents.unscanned.length} / {rosterStudents.total} siswa
                  </span>
                )}
              </div>

              {rosterStudents.total > 0 && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 space-y-2.5">
                  <div>
                    <label
                      htmlFor="quick-student-select"
                      className="block text-[11px] font-bold text-teal-900 mb-1"
                    >
                      Pilih Cepat dari Daftar Siswa (Tanpa Ketik)
                    </label>
                    <select
                      id="quick-student-select"
                      value={
                        (activeExam.studentNames ?? []).includes(studentName) ? studentName : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) setStudentName(e.target.value);
                      }}
                      className="w-full min-h-[42px] rounded-lg border border-teal-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="">-- Pilih Nama Siswa --</option>
                      {rosterStudents.unscanned.length > 0 && (
                        <optgroup label="Belum Dipindai">
                          {rosterStudents.unscanned.map((name) => (
                            <option key={`un-${name}`} value={name}>
                              {name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {rosterStudents.scanned.length > 0 && (
                        <optgroup label="Sudah Dipindai">
                          {rosterStudents.scanned.map((name) => (
                            <option key={`sc-${name}`} value={name}>
                              ✓ {name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  {rosterStudents.unscanned.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {rosterStudents.unscanned.slice(0, 6).map((name) => {
                        const isPicked = studentName.trim().toLowerCase() === name.toLowerCase();
                        return (
                          <button
                            key={`chip-${name}`}
                            type="button"
                            onClick={() => setStudentName(name)}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                              isPicked
                                ? 'bg-teal-700 text-white'
                                : 'bg-white border border-slate-200 text-slate-700 hover:border-teal-400 hover:text-teal-800'
                            }`}
                          >
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nama</label>
                <input
                  type="text"
                  required
                  list="roster-student-datalist"
                  maxLength={100}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder={
                    rosterStudents.total > 0
                      ? 'Ketuk pilihan di atas atau ketik nama siswa'
                      : 'Masukkan nama siswa'
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                {rosterStudents.total > 0 && (
                  <datalist id="roster-student-datalist">
                    {(activeExam.studentNames ?? []).map((name) => (
                      <option key={`dl-${name}`} value={name} />
                    ))}
                  </datalist>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-600">Kelas</label>
                    <span className="text-[10px] text-teal-700 font-semibold">Otomatis dari Ujian</span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={studentClass || activeExam.gradeClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    placeholder="Contoh: 8A"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-600">Mapel</label>
                    <span className="text-[10px] text-teal-700 font-semibold">Otomatis dari Ujian</span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={studentSubject || activeExam.subject}
                    onChange={(e) => setStudentSubject(e.target.value)}
                    placeholder="Contoh: Matematika"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              {previewImage && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-slate-500 mb-1.5">Foto Lembar Jawaban</p>
                  <img
                    src={previewImage}
                    alt="Foto hasil pindai LJK"
                    className="w-full max-h-48 object-contain rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Interactive Verification Grid */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Verifikasi Jawaban Per Nomor</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ketuk huruf untuk mengubah jawaban jika terdapat pembacaan yang ragu.
                  </p>
                </div>
                {uncertainNumbers.length > 0 && (
                  <span className="text-xs font-semibold text-amber-700">
                    Periksa nomor: {uncertainNumbers.join(', ')}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[480px] overflow-y-auto pr-1">
                {reviewAnswers.map((ans, idx) => {
                  const num = idx + 1;
                  const key = activeExam.answerKey[idx];
                  const isCorrect = ans === key;
                  const isFlagged = uncertainNumbers.includes(num) || ans === 'KOSONG' || ans === 'GANDA';

                  return (
                    <div
                      key={num}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                        isFlagged
                          ? 'border-amber-300 bg-amber-50/50'
                          : isCorrect
                            ? 'border-slate-200 bg-white'
                            : 'border-rose-200 bg-rose-50/30'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-xs font-bold text-slate-700 w-6">
                          {String(num).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            isCorrect ? 'text-teal-700' : 'text-rose-700'
                          }`}
                        >
                          {isCorrect ? 'Benar' : `Kunci: ${key}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {optionsList.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleOverrideAnswer(idx, opt)}
                            className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                              ans === opt
                                ? opt === key
                                  ? 'bg-teal-700 text-white'
                                  : 'bg-rose-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleOverrideAnswer(idx, 'KOSONG')}
                          title="Tandai Kosong"
                          className={`px-1.5 h-8 rounded-lg text-[10px] font-semibold transition-colors ${
                            ans === 'KOSONG' || ans === 'GANDA'
                              ? 'bg-amber-500 text-white'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {ans === 'GANDA' ? '2x' : '–'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={resetReview}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Pindai Ulang
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan & Lanjut Siswa Berikutnya'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
