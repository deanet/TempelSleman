# Security Specification — TempelSleman Download Analytics

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every path outside `/download_events/{eventId}` is denied for all reads and writes.
2. **Append-Only Telemetry**: Documents in `/download_events/{eventId}` can only be created with the exact 19 schema fields (`hasAll` + `hasOnly`), strict string size bounds, allowed `deviceType` enum (`Desktop`, `Mobile`, `Tablet`, `Bot`), valid document ID (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and Firestore server timestamp `createdAt == request.time`.
3. **Immutable Logs**: `allow update: if false;` prevents any modification of recorded events, even by admins.
4. **Admin-Only PII / Log Access**: `get`, `list`, and `delete` require `request.auth != null && request.auth.token.email_verified == true && request.auth.token.email == 'dhanuxe@gmail.com'`. Visitor IP, GeoIP, and UA logs are never readable by anonymous or non-admin users.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Field Injection**: Valid event payload plus `isAdmin: true` on `create`.
2. **Client Timestamp Forgery**: `create` with a client-supplied `createdAt` timestamp not equal to `request.time`.
3. **Invalid Device Enum**: `create` with `deviceType: "SmartFridge"`.
4. **Oversized String DoW Attack**: `create` with `isp` length 5000 chars (`> 120`).
5. **Poisoned Document ID**: `create` with `eventId = "../admin/.."` or 200-char ID.
6. **Missing Required Field**: `create` omitting `ip` or `referrer`.
7. **Type Confusion**: `create` with `appVersion: 112` (number instead of string).
8. **Empty String Bypass**: `create` with `fileName: ""`.
9. **Unverified Admin Email Spoof**: `get`/`list` with `email == 'dhanuxe@gmail.com'` and `email_verified == false`.
10. **Authenticated Non-Admin Read**: `list` or `get` as another verified Google account (`other@gmail.com`).
11. **Anonymous Read / Delete**: `list` or `delete` with `request.auth == null`.
12. **Log Tampering via Update**: Admin or non-admin attempting `update` on an existing `/download_events/{eventId}` document.
