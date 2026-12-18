import type {Exam} from '../types';

export interface ExamClassGroup {
  gradeClass: string;
  exams: Exam[];
}

export function groupExamsByClass(exams: Exam[]): ExamClassGroup[] {
  const map = new Map<string, Exam[]>();
  for (const exam of exams) {
    const rawClass = exam.gradeClass?.trim() || 'Tanpa Kelas';
    const list = map.get(rawClass) ?? [];
    list.push(exam);
    map.set(rawClass, list);
  }

  return Array.from(map.entries())
    .map(([gradeClass, groupExams]) => ({
      gradeClass,
      exams: groupExams,
    }))
    .sort((a, b) =>
      a.gradeClass.localeCompare(b.gradeClass, 'id', {
        numeric: true,
        sensitivity: 'base',
      }),
    );
}

export function getUniqueClasses(exams: Exam[]): string[] {
  const set = new Set<string>();
  for (const exam of exams) {
    const c = exam.gradeClass?.trim();
    if (c) set.add(c);
  }
  return Array.from(set).sort((a, b) =>
    a.localeCompare(b, 'id', {numeric: true, sensitivity: 'base'}),
  );
}
