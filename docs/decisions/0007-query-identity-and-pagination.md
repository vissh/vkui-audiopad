# ADR 0007: account-scoped query caches and guarded pagination

Status: accepted for frontend query identity and page application. Broader session/token ownership and runtime persistence remain T09/T11/T12.

## Problem

General, Explore and My music previously shared keys across accounts. Playlist keys omitted owner/context, so equal IDs could display another owner's playlist. Album pagination could apply a late result to the hook's latest link. Page handlers mutated cached/result arrays in place and appended duplicates. A cleared cache could be repopulated by a late mutation.

## Decision

App's SessionQueryProvider mounts a fresh QueryClient and child tree for each stored userId. On retirement it cancels queries and clears the old query/mutation caches. Returning to an earlier account starts a new client. Storage/media ownership is unchanged; remounting UI is not a playback command.

Keep key factories by their page owner. Personal queries include userId. Playlist queries also include ownerId, id, blockId and fromId; album catalog keys include the actual show-all link. Do not put access tokens, action/access hashes or signed media URLs in keys. Artist/search keys already include their user/input and retain that identity.

Token catalog sections, the Home/My music/Explore legacy queries, show-all collections (Albums), owned/library playlists, editable playlist metadata, listening previews and server-backed playlist pages share a 30-second staleTime. Quick activation reuses fresh successful data. Activation after expiry refreshes with cached content retained. Explicit mutation invalidation bypasses freshness and marks inactive queries for their next activation. A new popup/account still creates a fresh client. [Catalog regressions](../../tests/front/home-catalog.test.ts) cover quick return, inactive invalidation and expired-data refresh.

A remote playlist is identified by the account, owner, playlist, block and requesting profile. It can discard embedded preview tracks from the active tab and breadcrumbs because its page always reads the server source. Local blocks, radio and Mix may already have their playable tracks. Keep their embedded snapshots and original query behavior. Playlist edits invalidate previews, edit permissions and stored query pages for that account. [History coverage](../../tests/front/navigation-history.test.ts) checks both classes of routes.

Albums retains loaded pages and their continuation cursor on a quick return. Appending a page preserves the first page's timestamp and any pending invalidation. A successful [playlist follow or unfollow](../../tests/front/library-action-controls.test.ts) or radio subscription change marks the account's show-all collections stale without replacing the active list. Reopening then refreshes the collection. Playlist edits still invalidate the account's collections and refresh active views immediately.

Pagination variables capture the original account, source and request cursor. onSuccess derives its key from those variables, not the hook's latest render. Apply only if the cached source/section and cursor still match. Playlist response ownership must also match. A missing/retired cache is not recreated; an obsolete result leaves the newer snapshot intact.

My music, playlist tracks and the current queue pass playlist metadata with an empty tracks array to the pagination mutation. TanStack Query retains mutation variables after completion, so passing each growing list would retain previous snapshots. The queue command uses the same compact base for identity and cursor checks. Only the response carries the new tracks. Retiring the account tree also disables the current queue's pending page callback. Clearing a query cache alone does not cancel mutation callbacks. [The account-switch regression](../../tests/front/query-identity.test.ts) uses the same shared playlist and continuation cursor under both users.

Build a new result without mutating cached or response arrays. Merge tracks by composite track ID, albums by owner/id, catalog blocks by blockId. Repeated IDs retain their original position and receive updated metadata. Repeated track blocks combine only when their playlist ownership matches. The single-album-block view retains its existing continuation behavior even if a page uses a new container block ID.

The shared InfinityContent controls attempts, not cache writes: only an active list can request data; one automatic attempt per scope/cursor; no replay after errors or repeated/cyclic cursors; explicit retry preserves rows. Pagination reads use networkMode=always/retry=false so offline attempts fail visibly instead of suspending for reconnect. Initial queries retain their existing bounded retries/reconnect behavior.

Initial legacy query fetchers and artist/album section-ID lookups receive the query AbortSignal. Logical query retirement and source guards still protect adoption when an adapter finishes late. Cancellation cannot roll back work already received by VK.

## Limits

A query-client boundary isolates rendered caches, not browser cookies. [ADR 0009](0009-session-owner.md) separately centralizes shared token storage and checks session epochs in token methods. Neither boundary rolls back VK mutations, stops every old legacy/SW request, resets all module-level atoms or implements cross-window cache invalidation. Those remain T09/T11/T12. Library actions are not yet propagated to every cached catalog in every window. Access/permission changes within the same userId also need an explicit invalidation policy.

A mounted list's attempt history is transient; remount starts it again. Cursor/source guards are not a durable server snapshot or pagination guarantee. General initial-query error UI/manual retry, broader live source combinations and Firefox remain separate validation work.

## Evidence

[Query identity](../../tests/front/query-identity.test.ts) first reproduced cross-account and cross-owner cache reuse, then covers original variables, frozen arrays, obsolete cursors and retired-cache completion. [Session client](../../tests/front/query-session.test.ts) cancels/clears an old account and rejects a late adapter result even when it ignores abort. [Merge rules](../../tests/front/page-merge.test.ts) cover ownership, duplicates, metadata and immutable inputs. [Pagination](../../tests/front/pagination.test.ts) covers bounded attempts and actual offline mutation settings. Scoped live observations are recorded separately in the [dated results](../ai/evidence/sessions.md#query-identitycache-follow-up-november-4-2026).
