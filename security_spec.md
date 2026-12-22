# Security Specification — رصيد المصنع (Factory Balance)

## 1. Data Invariants
1. Every factory sheet under `/users/{userId}/sheets/{sheetId}` belongs exclusively to `userId` (`ownerId == request.auth.uid`), and writes require `request.auth.token.email_verified == true`.
2. Every inventory item under `/users/{userId}/sheets/{sheetId}/items/{itemId}` can only exist under an existing parent sheet belonging to `userId`, with `ownerId == userId` and `sheetId == sheetId`.
3. Every snapshot under `/users/{userId}/sheets/{sheetId}/snapshots/{snapshotId}` can only exist under an existing parent sheet belonging to `userId`, with `ownerId == userId` and `sheetId == sheetId`.
4. All IDs match `^[a-zA-Z0-9_\-]+$` with maximum length 64 (or 128 for UIDs).
5. All string fields enforce explicit `.size()` upper bounds synced with `firebase-blueprint.json`.
6. All numeric quantities are finite numbers within safe factory bounds (`>= -100000000 && <= 100000000`).
7. Timestamps `createdAt` and `updatedAt` are strictly validated against `request.time`.
8. Immutable identity and timestamp fields (`id`, `ownerId`, `sheetId`, `createdAt`) can never be changed on update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail)
1. **Unauthenticated read/write**: Read `/users/u1/sheets/default` with `auth = null`.
2. **Cross-user get**: User `u2` reads `/users/u1/sheets/default/items/NH1`.
3. **Cross-user list**: User `u2` lists `/users/u1/sheets/default/items`.
4. **Email spoofing / unverified email**: User with `email_verified: false` creates a sheet.
5. **Owner ID spoofing**: User `u1` creates an item with `ownerId: "u2"`.
6. **Sheet ID mismatch**: User `u1` creates an item at `/users/u1/sheets/s1/items/NH1` with `sheetId: "s2"`.
7. **Shadow field injection**: User `u1` updates an item adding `isAdmin: true` or `extraField: "x"`.
8. **ID poisoning**: Create document with ID length > 64 or containing spaces/slashes.
9. **String size exhaustion**: Create an item with `name` of 5,000 characters.
10. **Value poisoning**: Update `shears` to a string `"999"` instead of a number.
11. **Timestamp tampering**: Create an item with backdated `createdAt`.
12. **Immutable field mutation**: Update an existing item changing `ownerId` or `createdAt`.
