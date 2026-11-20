# ZAWQ Firestore Security Specification (Phase 1)

Target Database: `ai-studio-zawqskincaredisc-689f95a0-a7aa-4b71-a1ef-efca92733c80`  
Project ID: `alert-cascade-78f9p`  
Bootstrapped Admin Email: `dinasaad808@gmail.com` (requires `email_verified == true`)

---

## 1. Data Invariants

1. **Default-Deny Catch-All**: Every path not explicitly matched is denied (`read, write: if false`).
2. **PII Isolation (`/users/{uid}`)**: A user profile containing `email`, `uid`, `displayName`, and privacy preferences may ONLY be read (`get`) and modified by the owning authenticated user (`request.auth.uid == uid`) or a verified admin. Blanket `list` on `/users` is denied for non-admins.
3. **UID Ownership & Master Gate (`/users/{uid}/library/{productId}`)**:
   - Subcollection items require parent `/users/{uid}` document existence (`exists(/databases/$(database)/documents/users/$(uid))`).
   - Only `uid == request.auth.uid` (or a verified admin) may `get`, `list`, `create`, `update`, or `delete` their personal library items.
   - `productId` must match the `{productId}` document ID on both create and update, cannot be mutated on update, `category` is constrained to `['favorite', 'recommend', 'maybe', 'skip', 'wishlist', 'unranked']`, and `updatedAt == request.time`.
4. **Verified Identity & Admin Spoofing Prevention**:
   - Admin access requires `request.auth != null && request.auth.token.email_verified == true` AND either `request.auth.token.email == 'dinasaad808@gmail.com'` or an existing `/admins/{request.auth.uid}` document.
   - Standard write actions across user-generated content (`feed_posts`, `shared_libraries`, likes, comments) require verified users (`email_verified == true`) or strict owner checks without allowing self-assigned privileges (`role`, `isAdmin`).
5. **Catalog Integrity (`/products/{productId}` and `/product_offers/{offerId}`)**:
   - Publicly readable (`get`, `list`), strictly admin-only (`create`, `update`, `delete`).
   - Legacy client-side seeding by anonymous/non-admin users is blocked.
6. **Public Opt-In Shared Libraries (`/shared_libraries/{username}`)**:
   - Readable (`get`, `list`) ONLY when `resource.data.isPublic == true`, or `resource.data.ownerUid == request.auth.uid`, or `isAdmin()`.
   - Writable (`create`, `update`, `delete`) ONLY by the verified user whose `ownerUid == request.auth.uid` (immutable after creation), with `updatedAt == request.time` and bounded `ranks` / `shelves` / string sizes.
   - Legacy shared docs without `ownerUid` (such as `sarah_a`) cannot be overwritten by ordinary users.
7. **Community Feed (`/feed_posts/{postId}`, `/likes/{uid}`, `/comments/{commentId}`, `/comments/{commentId}/likes/{uid}`)**:
   - Publicly readable (`get`, `list`).
   - `feed_posts/{postId}` `create` requires verified user (`email_verified == true`), `authorUid == request.auth.uid`, `likesCount == 0`, `comments == []`, `createdAt == request.time`, `updatedAt == request.time`.
   - `feed_posts/{postId}` `update` and `delete` are strictly restricted to the verified `authorUid` or `isAdmin()` while keeping `authorUid`, `createdAt`, `likesCount`, and `comments` immutable. Shared Tier-2 array/counter overwrites are completely removed.
   - Post Likes (`/feed_posts/{postId}/likes/{uid}`): Doc ID must equal `request.auth.uid`; verified user can create/delete only their own like doc; `update` is denied (`if false`).
   - Comments (`/feed_posts/{postId}/comments/{commentId}`): Verified users can create comments/replies with `authorUid == request.auth.uid` on existing posts; only the verified comment author or admin can edit (`text`, `updatedAt`) or delete their own comment.
   - Comment Likes (`/feed_posts/{postId}/comments/{commentId}/likes/{uid}`): Doc ID must equal `request.auth.uid`; verified user can create/delete only their own comment-like doc; `update` is denied (`if false`).
8. **Legacy Freeze (`/user_library/{docId}`)**:
   - Legacy pre-authentication documents are frozen for verified admins only so historical records are neither leaked, overwritten, nor lost before Phase 2 migration.
9. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on newly created/updated documents are validated against `request.time`.
10. **ID & Payload Bounds**: Every single-document target validates `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars), and every string/list field enforces bounded `.size()`.

---

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

| # | Attack Category | Target Path | Malicious Payload / Request | Why It Must Fail |
|---|---|---|---|---|
| 1 | **Identity Spoofing** | `/users/victim_uid` | `attacker_uid` attempts `create` or `get` on `/users/victim_uid` with `{ uid: "victim_uid", ... }` | `request.auth.uid != "victim_uid"` and `uid == request.auth.uid` invariant fails. |
| 2 | **PII Enumeration (`list`)** | `/users` | Non-admin signed-in user executes `getDocs(collection(db, "users"))` | `allow list: if isAdmin();` blocks all non-admin user directory scraping. |
| 3 | **Email Spoofing (Unverified Admin)** | `/products/hacked-prod` | User with `token.email: "dinasaad808@gmail.com"` and `email_verified: false` attempts `setDoc` | `isAdmin()` requires `request.auth.token.email_verified == true`. |
| 4 | **Shadow Ghost Field Injection** | `/users/user_1` | Owner attempts `setDoc` with extra field `{ ..., role: "admin", isAdmin: true }` | `keys().hasOnly([...])` on `create` and `affectedKeys().hasOnly([...])` on `update` reject ghost fields. |
| 5 | **Client Timestamp Spoofing** | `/users/user_1/library/lrp-effaclar` | Owner attempts `setDoc` with `{ productId: "lrp-effaclar", category: "favorite", updatedAt: "2099-01-01T00:00:00Z" }` | `incoming().updatedAt == request.time` rejects non-server timestamps. |
| 6 | **ID Poisoning (>128 chars / invalid chars)** | `/users/user_1/library/bad$id...` | Owner writes document with ID containing `$` or length `> 128` | `isValidId(productId)` rejects invalid/oversized IDs. |
| 7 | **Cross-User Subcollection Hijack** | `/users/victim_uid/library/p1` | `attacker_uid` attempts `get` or `setDoc` inside `victim_uid`'s personal library | `isOwner(uid)` fails (`attacker_uid != victim_uid`). |
| 8 | **Unauthenticated Personal Write** | `/users/user_1/library/p1` | Unauthenticated guest (`auth == null`) attempts `setDoc` or `deleteDoc` | `isSignedIn()` fails on all personal writes. |
| 9 | **Shared Library Hijack / Legacy Takeover** | `/shared_libraries/sarah_a` | Non-owner authenticated user attempts `setDoc` on `/shared_libraries/sarah_a` with `{ ownerUid: "attacker_uid", ... }` | Existing doc lacks `existing().ownerUid == request.auth.uid`, blocking takeover. |
| 10 | **Private Shared Library Leak** | `/shared_libraries/private_user` | Non-owner queries `shared_libraries` where `isPublic == false` | `allow get, list` requires `resource.data.isPublic == true || resource.data.ownerUid == request.auth.uid || isAdmin()`. |
| 11 | **Feed Manipulation / Cross-User Comment & Like Tampering** | `/feed_posts/post_abc` | Verified user tries to mutate `likesCount`/`comments` on `/feed_posts/post_abc`, edit/delete another user's comment, or toggle another user's `/likes/{otherUid}` | Author-only post updates; immutable `likesCount`/`comments`; per-UID `likes/{uid}` and author-locked `comments/{commentId}`. |
| 12 | **Catalog Poisoning / Oversized Payload** | `/products/p1` | Non-admin user attempts `setDoc` on `/products/p1` or admin/user sends >2000-char description or unapproved status | Non-admin catalog writes are denied; schema size & enum guards block malformed payloads. |
