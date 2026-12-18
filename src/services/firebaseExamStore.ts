import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  setDoc,
} from 'firebase/firestore';
import type {Exam, ScanResult} from '../types';
import {db} from './firebase';
import {
  loadLocalExams,
  loadLocalResults,
  saveLocalExams,
  saveLocalResults,
} from './localExamStore';

const LEGACY_DEMO_EXAM_ID = 'exam_demo_ipa_8';

export async function fetchExamsCloud(userId: string): Promise<Exam[]> {
  try {
    const colRef = collection(db, 'exams');
    const snap = await getDocs(colRef);
    const exams: Exam[] = [];
    snap.forEach((d) => {
      const data = d.data() as Exam;
      if (data.id && data.id !== LEGACY_DEMO_EXAM_ID) {
        exams.push(data);
      }
    });
    // Sort by createdAtMs desc
    exams.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    saveLocalExams(exams);
    return exams;
  } catch (err) {
    console.warn('Failed to fetch exams from cloud, using local storage cache:', err);
    return loadLocalExams();
  }
}

export async function saveExamCloud(exam: Exam, userId: string): Promise<void> {
  const payload: Exam = {...exam, ownerId: userId, updatedAtMs: Date.now()};
  // Save local first for instant offline responsiveness
  const local = loadLocalExams();
  const next = [payload, ...local.filter((e) => e.id !== payload.id)];
  saveLocalExams(next);

  try {
    const ref = doc(db, 'exams', payload.id);
    await setDoc(ref, payload, {merge: true});
  } catch (err) {
    console.warn('Failed to sync exam to cloud:', err);
  }
}

export async function deleteExamCloud(examId: string, userId: string): Promise<void> {
  const local = loadLocalExams();
  const next = local.filter((e) => e.id !== examId);
  saveLocalExams(next);

  try {
    const ref = doc(db, 'exams', examId);
    await deleteDoc(ref);
  } catch (err) {
    console.warn('Failed to delete exam from cloud:', err);
  }
}

export async function fetchResultsCloud(examId: string, userId: string): Promise<ScanResult[]> {
  try {
    const colRef = collection(db, 'exams', examId, 'results');
    const snap = await getDocs(colRef);
    const results: ScanResult[] = [];
    snap.forEach((d) => {
      const data = d.data() as ScanResult;
      if (data.id) {
        results.push(data);
      }
    });
    results.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    saveLocalResults(examId, results);
    return results;
  } catch (err) {
    console.warn('Failed to fetch results from cloud:', err);
    return loadLocalResults(examId);
  }
}

export async function saveResultCloud(result: ScanResult, userId: string): Promise<void> {
  const payload: ScanResult = {...result, ownerId: userId, updatedAtMs: Date.now()};
  const local = loadLocalResults(payload.examId);
  const next = [payload, ...local.filter((r) => r.id !== payload.id)];
  saveLocalResults(payload.examId, next);

  try {
    const ref = doc(db, 'exams', payload.examId, 'results', payload.id);
    await setDoc(ref, payload, {merge: true});
  } catch (err) {
    console.warn('Failed to sync result to cloud:', err);
  }
}

export async function deleteResultCloud(examId: string, resultId: string, userId: string): Promise<void> {
  const local = loadLocalResults(examId);
  const next = local.filter((r) => r.id !== resultId);
  saveLocalResults(examId, next);

  try {
    const ref = doc(db, 'exams', examId, 'results', resultId);
    await deleteDoc(ref);
  } catch (err) {
    console.warn('Failed to delete result from cloud:', err);
  }
}
