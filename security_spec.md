# Security Specification — Creando la vida que sueño

## 1. Data Invariants
1. Only the authorized owner (`celymadu@gmail.com` with `email_verified == true` and matching `request.auth.uid`) may read or write any document.
2. Every document under `/users/{userId}/...` must carry `ownerId == request.auth.uid == userId`.
3. Public registration and cross-account access are strictly denied.
4. All numeric amounts (`amount`, `limitAmount`, `targetAmount`) must be strictly positive numbers; `savedAmount >= 0`.
5. Currency is restricted strictly to `ARS`, `USD`, or `EUR`.
6. Once a `Goal` transitions to `status == "completed"`, further updates are blocked (terminal state locking).
7. `GoalContribution` records are immutable after creation to preserve financial history integrity.
8. `createdAt` and `updatedAt` must match `request.time` on creation/update; `createdAt` and `ownerId` are immutable.
9. `UserSecurity` never stores a plaintext PIN—only a salted `scrypt` hash and salt.
10. `Invoice` documents require strictly valid `date` (`YYYY-MM-DD`), `period` (`YYYY-MM`), `year` (`YYYY`), bounded string lengths, and `amount > 0`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read on `/users/{uid}/transactions/tx1` -> `PERMISSION_DENIED`.
2. Authenticated user with different email (`other@gmail.com`) writing `/users/{uid}/transactions/tx1` -> `PERMISSION_DENIED`.
3. Authenticated user with `email == 'celymadu@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`.
4. Owner creating transaction with ghost field `{ isAdmin: true }` -> `PERMISSION_DENIED`.
5. Owner creating transaction with invalid currency `{ currency: 'MXN' }` -> `PERMISSION_DENIED`.
6. Owner creating transaction with negative amount `{ amount: -100 }` -> `PERMISSION_DENIED`.
7. Owner creating transaction with malformed date `{ date: '2026/12/01' }` -> `PERMISSION_DENIED`.
8. Owner updating transaction `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. Owner injecting 1.5KB string into `transactionId` path parameter -> `PERMISSION_DENIED`.
10. Owner injecting oversized `description` (> 120 chars) -> `PERMISSION_DENIED`.
11. Owner updating a `Goal` whose existing `status` is `'completed'` -> `PERMISSION_DENIED`.
12. Owner updating an immutable `GoalContribution` -> `PERMISSION_DENIED`.
