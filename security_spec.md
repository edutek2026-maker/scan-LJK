# Security Specification — Korektor LJK SMP

## 1. Data Invariants
1. **Exam Ownership**: An `Exam` document under `/exams/{examId}` can only be read, created, updated, or deleted by the verified authenticated teacher whose `request.auth.uid` matches `ownerId`.
2. **Master Gate on Results**: A `ScanResult` document under `/exams/{examId}/results/{resultId}` cannot exist without an existing parent `Exam` at `/exams/{examId}` owned by `request.auth.uid`.
3. **Immutability**: `ownerId` and `createdAt` on both `Exam` and `ScanResult` (and `examId` on `ScanResult`) are immutable after creation.
4. **Strict Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **Bounded Arrays & Strings**: `answerKey` and `detectedAnswers` are strictly bounded to `[10..50]` items, first element must be a string, and every string field enforces explicit `.size()` boundaries.
6. **ID Poisoning Guard**: All `{examId}` and `{resultId}` path variables must match `^[a-zA-Z0-9_-]+$` and length `<= 128`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Creating `/exams/e1` with `request.auth == null`.
2. **Unverified Email Write**: Creating `/exams/e1` when `request.auth.token.email_verified == false`.
3. **Identity Spoofing**: Creating `/exams/e1` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"`.
4. **Shadow Ghost Field**: Creating `/exams/e1` with an extra undeclared field `isAdmin: true`.
5. **ID Poisoning**: Creating `/exams/bad$id_with_1500_chars...` violating `isValidId()`.
6. **Client Timestamp Tampering**: Creating `/exams/e1` with `createdAt` set to a forged past date instead of `request.time`.
7. **Orphaned Result Write**: Creating `/exams/nonexistent/results/r1` where parent exam does not exist.
8. **Cross-Teacher Result Injection**: Creating `/exams/teacherA_exam/results/r1` while signed in as `teacherB`.
9. **Owner Transfer Update**: Updating `/exams/e1` to change `ownerId` or `createdAt`.
10. **Unbounded Array Exhaustion**: Creating `/exams/e1` with `answerKey` of length 500.
11. **Value Type Poisoning**: Updating `score` on a `ScanResult` to `"100"` (string) or `9999` (out of range `0..100`).
12. **Blanket List Scraping**: Listing `/exams` or `/exams/e1/results` without matching `resource.data.ownerId == request.auth.uid`.
