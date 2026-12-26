# VK Audiopad agent instructions

VK Audiopad is a Manifest V3 extension for VK Music in Chrome and Firefox. Start at the repository root. [Project guide](docs/README.md) · [Task routes](docs/ai/agent-workflow.md#routes-for-common-changes) · [Checks](docs/ai/testing.md)

## Verify the current remote base before work

Before investigation, implementation planning, profiling or editing, fetch the current remote target branch and record its commit SHA. The default target is origin/master. Create new task worktrees from that fetched commit. On task resumption, fetch again, inspect newly added base commits and integrate them while preserving all local work before continuing implementation or baseline measurements. Repeat this check before final validation and opening a PR. If the base moved, resolve overlapping changes and rerun affected checks. A cached local origin/master ref alone does not establish freshness. Resolve failed remote verification before treating the checkout as current.

## Choose the relevant contracts

Before editing, follow the matching rows in the **[task map](docs/ai/agent-workflow.md#routes-for-common-changes)**. Read only the sections that apply. For cross-package work read [architecture](docs/ai/architecture.md) and [state and message ownership](docs/ai/state-and-messages.md).

- [Playback, Media Session, queues, storage and runtime](docs/ai/agent-workflow.md#playback-and-runtime). Send play/pause to the service worker. `played` is observed output. Use `commonUtils.offscreenDocumentSupport()` to select the transport. Chrome uses separate contexts and Firefox shares a background page.
- [VK data, authentication, library and catalogs](docs/ai/agent-workflow.md#vk-data-and-accounts). The background session owner writes credentials. Never replay across account or epoch changes. Preserve legacy FormData and windows-1251 decoding in `packages/common/src/vk-client.ts`.
- [UI, accessibility and performance](docs/ai/agent-workflow.md#frontend). React 19 and VKUI 8 live in `packages/front`. Keep FSD imports downward through public `index.ts` APIs. No same-layer cross-imports or lint exceptions. Apply the [FSD skill](.agents/skills/feature-sliced-design/SKILL.md) for structural changes.
- [Browser, tooling, documentation and releases](docs/ai/agent-workflow.md#tools-and-delivery). For manifest, messaging, lifecycle, storage and browser tasks use the [project extension skill](.agents/skills/browser-extension-development/SKILL.md) before [platform references](docs/ai/extension-tooling.md#skill-selection). Project constraints take precedence.

## Development rules

- Keep strict TypeScript and lint settings in all packages. Explicit `any` is a lint error. Use two spaces, single quotes, no semicolons and minimal English comments.
- Never edit or format `packages/service-worker/src/fetchers/unmask.js` or hand-edit vendored skills. Edit `public/manifest.js` for the manifest and extension version. Edit only `.mcp.json` for [shared MCP settings](docs/ai/mcp.md), then run `npm run mcp:sync`.
- Keep VK credentials, signed URLs, personal data and raw responses out of reports, fixtures and commits. Use [controlled adapters](docs/ai/offline-tests.md) for unit and integration tests. Unexpected fetches fail even when caught. Model intended failures explicitly.
- Maintain project documentation and agent instructions in English. Preserve actual Russian UI labels, localization and vendored sources. Update the [owning document](docs/ai/maintenance.md#ownership) with the change. Add new routes to the task map.

## Startup performance

Fast opening and first useful music on every tab are product requirements. Before adding a blocking request or awaited dependency, blocking on optional enrichment or switching to a slower source, provide comparable production measurements, justify the change and obtain explicit user approval. Approval for another feature does not cover slower startup.

Show ready data immediately. Keep controls, focus and layout stable during background enrichment and reuse fresh account-scoped data. Follow the [startup review](docs/ai/ui-debugging.md#startup-performance-review) and retain the Home and catalog regressions in CI.

## Commands

Use the [pinned runtime and root workspace setup](README.md#development). Run `node scripts/doctor.mjs --runtime-only` before `npm ci`. Reserve `npm install` and lockfile changes for intentional dependency updates. Production consumers resolve `common/dist`, so run `npm run build:common` first when building manually.

- Run **`npm run check` before reporting completion**. It includes doctor, documentation checks, common build, typechecking and lint. Behavioral tests run separately with `npm test`. Test new pure common logic and cover fixes with regression scenarios.
- For cross-package, player command, Vite, manifest or public asset changes, run `./build.sh` then `npm run verify:build`. Follow the [verification guide](docs/ai/testing.md) for additional checks. Report observed results and anything unverified.

## PR history

- **One PR = one commit** relative to the target branch. Include implementation, tests and documentation together. Amend or squash follow-up fixes before pushing.
- Before rewriting a published branch, verify the remote head and preserve unrelated work. Push only the intended PR branch with `--force-with-lease`. Never use plain `--force`.
- Verify the commit count and complete the [handoff checks](docs/ai/agent-workflow.md#before-handoff).
