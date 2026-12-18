import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {auth, db} from '../firebase';
import {
  FIELD_LIMITS,
  type AnswerOption,
  type DetectedAnswer,
  type Exam,
  type ScanConfidence,
  type ScanResult,
  type SemesterType,
} from '../types';
import {calculateExamScore, createSafeId} from '../utils/scoring';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

function sanitizeStr(value: string, maxLen: number, fallback: string): string {
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

export async function listUserExams(uid: string): Promise<Exam[]> {
  const path = 'exams';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        title: String(data.title ?? ''),
        subject: String(data.subject ?? ''),
        gradeClass: String(data.gradeClass ?? ''),
        academicYear: String(data.academicYear ?? ''),
        semester: (data.semester === 'Genap' ? 'Genap' : 'Ganjil') as SemesterType,
        questionCount: Number(data.questionCount ?? 20),
        optionCount: (Number(data.optionCount) === 5 ? 5 : 4) as 4 | 5,
        passingScore: Number(data.passingScore ?? 75),
        answerKey: Array.isArray(data.answerKey) ? (data.answerKey as AnswerOption[]) : [],
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createExamInFirestore(
  uid: string,
  payload: Omit<Exam, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>,
): Promise<Exam> {
  const examId = createSafeId('exam');
  const path = `exams/${examId}`;
  const questionCount = Math.min(
    FIELD_LIMITS.maxQuestions,
    Math.max(FIELD_LIMITS.minQuestions, Math.round(payload.questionCount)),
  );
  const optionCount: 4 | 5 = payload.optionCount === 5 ? 5 : 4;
  const answerKey = payload.answerKey.slice(0, questionCount);
  while (answerKey.length < questionCount) {
    answerKey.push('A');
  }

  const docData = {
    ownerId: uid,
    title: sanitizeStr(payload.title, FIELD_LIMITS.titleMax, 'Ujian Pilihan Ganda'),
    subject: sanitizeStr(payload.subject, FIELD_LIMITS.subjectMax, 'Umum'),
    gradeClass: sanitizeStr(payload.gradeClass, FIELD_LIMITS.gradeClassMax, 'Kelas 8'),
    academicYear: sanitizeStr(payload.academicYear, FIELD_LIMITS.academicYearMax, '2026/2027'),
    semester: payload.semester === 'Genap' ? 'Genap' : 'Ganjil',
    questionCount,
    optionCount,
    passingScore: Math.min(100, Math.max(0, Number(payload.passingScore) || 75)),
    answerKey,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'exams', examId), docData);
    const now = Date.now();
    return {
      id: examId,
      ownerId: uid,
      title: docData.title,
      subject: docData.subject,
      gradeClass: docData.gradeClass,
      academicYear: docData.academicYear,
      semester: docData.semester as SemesterType,
      questionCount: docData.questionCount,
      optionCount: docData.optionCount,
      passingScore: docData.passingScore,
      answerKey: docData.answerKey,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExamInFirestore(
  exam: Exam,
): Promise<Exam> {
  const path = `exams/${exam.id}`;
  const questionCount = Math.min(
    FIELD_LIMITS.maxQuestions,
    Math.max(FIELD_LIMITS.minQuestions, Math.round(exam.questionCount)),
  );
  const optionCount: 4 | 5 = exam.optionCount === 5 ? 5 : 4;
  const answerKey = exam.answerKey.slice(0, questionCount);
  while (answerKey.length < questionCount) {
    answerKey.push('A');
  }

  const updateData = {
    title: sanitizeStr(exam.title, FIELD_LIMITS.titleMax, 'Ujian Pilihan Ganda'),
    subject: sanitizeStr(exam.subject, FIELD_LIMITS.subjectMax, 'Umum'),
    gradeClass: sanitizeStr(exam.gradeClass, FIELD_LIMITS.gradeClassMax, 'Kelas 8'),
    academicYear: sanitizeStr(exam.academicYear, FIELD_LIMITS.academicYearMax, '2026/2027'),
    semester: exam.semester === 'Genap' ? 'Genap' : 'Ganjil',
    questionCount,
    optionCount,
    passingScore: Math.min(100, Math.max(0, Number(exam.passingScore) || 75)),
    answerKey,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'exams', exam.id), updateData);
    return {
      ...exam,
      ...updateData,
      semester: updateData.semester as SemesterType,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExamInFirestore(examId: string): Promise<void> {
  const path = `exams/${examId}`;
  try {
    await deleteDoc(doc(db, 'exams', examId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listExamResults(uid: string, examId: string): Promise<ScanResult[]> {
  const path = `exams/${examId}/results`;
  try {
    const q = query(
      collection(db, 'exams', examId, 'results'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        examId: String(data.examId ?? examId),
        ownerId: String(data.ownerId ?? uid),
        studentName: String(data.studentName ?? 'Siswa'),
        studentSubject: String(data.studentSubject ?? data.studentNumber ?? '-'),
        studentClass: String(data.studentClass ?? '-'),
        detectedAnswers: Array.isArray(data.detectedAnswers)
          ? (data.detectedAnswers as DetectedAnswer[])
          : [],
        correctCount: Number(data.correctCount ?? 0),
        wrongCount: Number(data.wrongCount ?? 0),
        blankCount: Number(data.blankCount ?? 0),
        score: Number(data.score ?? 0),
        passed: Boolean(data.passed),
        confidence: (data.confidence ?? 'sedang') as ScanConfidence,
        scanNotes: String(data.scanNotes ?? ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveScanResultInFirestore(
  uid: string,
  exam: Exam,
  input: {
    id?: string;
    studentName: string;
    studentSubject: string;
    studentClass: string;
    detectedAnswers: DetectedAnswer[];
    confidence: ScanConfidence;
    scanNotes: string;
  },
): Promise<ScanResult> {
  const resultId = input.id && FIELD_LIMITS.idPattern.test(input.id) ? input.id : createSafeId('res');
  const path = `exams/${exam.id}/results/${resultId}`;

  const normalizedAnswers = input.detectedAnswers.slice(0, exam.questionCount);
  while (normalizedAnswers.length < exam.questionCount) {
    normalizedAnswers.push('KOSONG');
  }

  const metrics = calculateExamScore(exam.answerKey, normalizedAnswers, exam.passingScore);

  const payload = {
    examId: exam.id,
    ownerId: uid,
    studentName: sanitizeStr(input.studentName, FIELD_LIMITS.studentNameMax, 'Siswa Tanpa Nama'),
    studentSubject: sanitizeStr(input.studentSubject, FIELD_LIMITS.studentSubjectMax, exam.subject),
    studentClass: sanitizeStr(input.studentClass, FIELD_LIMITS.studentClassMax, exam.gradeClass),
    detectedAnswers: normalizedAnswers,
    correctCount: metrics.correctCount,
    wrongCount: metrics.wrongCount,
    blankCount: metrics.blankCount,
    score: metrics.score,
    passed: metrics.passed,
    confidence: input.confidence,
    scanNotes: input.scanNotes.trim().slice(0, FIELD_LIMITS.scanNotesMax),
    updatedAt: serverTimestamp(),
  };

  try {
    if (input.id) {
      await updateDoc(doc(db, 'exams', exam.id, 'results', resultId), {
        studentName: payload.studentName,
        studentSubject: payload.studentSubject,
        studentClass: payload.studentClass,
        detectedAnswers: payload.detectedAnswers,
        correctCount: payload.correctCount,
        wrongCount: payload.wrongCount,
        blankCount: payload.blankCount,
        score: payload.score,
        passed: payload.passed,
        confidence: payload.confidence,
        scanNotes: payload.scanNotes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'exams', exam.id, 'results', resultId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    const now = Date.now();
    return {
      id: resultId,
      examId: exam.id,
      ownerId: uid,
      studentName: payload.studentName,
      studentSubject: payload.studentSubject,
      studentClass: payload.studentClass,
      detectedAnswers: payload.detectedAnswers,
      correctCount: payload.correctCount,
      wrongCount: payload.wrongCount,
      blankCount: payload.blankCount,
      score: payload.score,
      passed: payload.passed,
      confidence: payload.confidence,
      scanNotes: payload.scanNotes,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteScanResultInFirestore(examId: string, resultId: string): Promise<void> {
  const path = `exams/${examId}/results/${resultId}`;
  try {
    await deleteDoc(doc(db, 'exams', examId, 'results', resultId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
