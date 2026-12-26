# Start working on VK Audiopad

VK Audiopad plays VK Music in Chrome and Firefox. The popup can close while music continues. VK provides the catalog and audio through the browser profile's session. This repository contains the extension, with no server to run.

## First session

1. Read the [repository rules](../AGENTS.md). Open the monorepo root and follow [development setup](../README.md#development) for the pinned runtime, install and first checks.
2. Find the expected result in [product behavior](product/behavior.md). For a first change, pick a reproducible UI defect or a pure function with a test.
3. Choose the relevant [task route](ai/agent-workflow.md#routes-for-common-changes). It points to the contract, affected code and checks. Open [past results](ai/testing.md#dated-evidence) only when you need a specific comparison.

## Find the right context

| Question | Start here |
|---|---|
| Which package owns this behavior? | [Runtime diagram](ai/architecture.md#runtime-contexts) and [frontend layers](ai/architecture.md#front-map) |
| Who sends a command, writes state or observes playback? | [State ownership](ai/state-and-messages.md#storage-and-responsibility) and [command lifecycle](ai/state-and-messages.md#command-lifecycle) |
| How do I change the player, controls or queue? | [Playback and runtime](ai/agent-workflow.md#playback-and-runtime) |
| Where do VK formats, account boundaries and playlist rules live? | [VK data and accounts](ai/agent-workflow.md#vk-data-and-accounts) |
| How do I work on screens, focus or startup speed? | [Frontend](ai/agent-workflow.md#frontend) |
| How do I reproduce a problem or verify a fix? | [Test procedures](ai/testing.md) and [troubleshooting](ai/browser-checks.md#troubleshooting-entry-points) |
| How do I configure tools, maintain docs or ship a release? | [Tools and delivery](ai/agent-workflow.md#tools-and-delivery) |
| What is implemented and what is still open? | [Roadmap](ai/development-roadmap.md). The [readiness review](ai/readiness-review.md) describes revision `5574e83`. |

## Common misunderstandings

- Play/pause goes to the service worker. A handled command does not prove that audio started. Observe media events, `played` and progress.
- Storage contains individual fields. Settings objects group defaults. Editing the current queue and changing the VK library have different effects.
- Offline tests load common source. Production loads its build. If results differ, [verify the installed bundle](ai/browser-checks.md#fresh-upgrade-and-bundle-identity).
- A configured tool may be disconnected. Check [MCP availability](ai/mcp.md) when needed. Local checks work without a connected browser or VK account.

## Documentation language and ownership

Follow the [language and ownership rules](ai/maintenance.md#language-and-avoiding-drift). Keep current behavior, planned work and build-specific observations separate.
