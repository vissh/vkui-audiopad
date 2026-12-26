# MCP for Codex, Claude Code and OpenCode

[.mcp.json](../../.mcp.json) is the single server-settings source. Claude Code reads it directly; [the generator](../../scripts/mcp-config.mjs) converts it into native formats for the other clients. Derived files are committed, so a clone needs no initial generation.

| Client | Project configuration | Discovery check |
|---|---|---|
| Claude Code | .mcp.json | claude mcp list; /mcp inside a session |
| Codex CLI / desktop / IDE | .codex/config.toml, fully generated | codex mcp list; /mcp inside a session |
| OpenCode 1.x | opencode.json; only its mcp field is generated | opencode mcp list |

Open the repository root and launch CLI clients there. Codex reads project configuration only for a trusted project; restart MCP/the client after changes. Claude Code can request project-server approval through its standard flow; do not auto-approve every server. CLAUDE.md imports AGENTS.md, keeping instructions and MCP references in one source.

Consistency checks cover repository files. User configs, CLI overrides, disabled servers and organization policy can change effective connectivity; CI does not inspect personal settings. Normal setup does not require copying project servers into global configs. Inspect effective settings if same-name overrides conflict. A file/list entry does not prove a working connection; verify available tools in the current session.

## Change server settings

```bash
# Edit commands, versions, arguments or env in .mcp.json, then:
npm run mcp:sync
npm run mcp:check
npm run check
npm test
```

Sync works without installed dependencies (`node scripts/mcp-config.mjs --write`), starts no servers and uses no network. It replaces .codex/config.toml and only the mcp field in opencode.json, preserving other OpenCode settings. Keep personal Codex preferences in user config.toml. Commit source and outputs together. Sandboxes protecting .codex/ may require their normal authorization for that directory write.

Current adapters support local STDIO servers: command, args, env and optional type: stdio. Add both adapters/tests before using a new property or transport. Unknown options and client-specific variable substitution are rejected rather than silently dropped or reinterpreted.

VKUI_VERSION must match @vkontakte/vkui in packages/front/package.json. Update it in the source and run sync when changing VKUI. MCP package versions are pinned in source command arguments and updated there too.

## Prevent divergence

- mcp:check compares the full server set/settings and does not repair files.
- Doctor includes that check; check includes doctor; CI runs check and tests. CI never regenerates configs, so editing a derived setting makes validation fail.
- Tests mutate commands, versions, flags, env, enabled status and server sets; they also cover invalid input, idempotent generation and committed repository files. Codex checks the entire generated TOML; OpenCode compares mcp structurally, independent of JSON formatting.

Enforcing green CI before merge additionally requires required GitHub workflow statuses.

## Chrome smoke checks

chrome-devtools uses --categoryExtensions for installation, reload and extension actions, and --categoryExperimentalThirdParty=true for the React tools exposed by profiling pages. -y prevents npm from waiting for first-download confirmation; --no-usage-statistics disables MCP usage collection. First launch needs the npm registry and Chrome. Users log into VK themselves in the MCP browser; another Chrome profile's cookies may not be available.

For automated installation, use a build path under the client's advertised workspace roots or a stable temporary copy of the unpacked extension. Upgrade checks require the same installation path. The [browser testing guide](browser-checks.md#chrome-smoke-with-an-authenticated-account) also describes manual installation and verification.

A successful build is not evidence of a browser connection. See [fresh install and upgrade](browser-checks.md#fresh-upgrade-and-bundle-identity) and the [console baseline](browser-checks.md#console-baseline).

## Built-in browser and extension tools

Skills supply instructions and references; they do not connect a browser, add extension APIs or grant browser permissions. Use the shared [skill setup](extension-tooling.md#shared-skill-setup), then discover the tools actually exposed in the current agent session.

The desktop app's built-in browser may support ordinary website/local-preview navigation while restricting browser-internal URLs or extension installation. In the November 14, 2026 check, direct `chrome://extensions/` navigation was blocked by an HTTP/HTTPS-only URL policy. A queued request to open a browser panel is not evidence that the page loaded or that an extension was installed. If the interface denies an action, report the exact limit; do not bypass it with native UI, raw CDP, another scheme or an indirect browser command.

The documented Chrome DevTools extension tools and Firefox addon tools operate their own authorized browser profiles. Their availability must be checked independently; installing a skill does not enable an absent MCP server. When using an extension-capable browser, load the full build at a permitted stable path and verify its manifest/assets, UI and background contexts as described in [testing](testing.md). Real VK catalog/playback checks additionally need a VK login in that profile. A localhost rendering with mocked Chrome APIs proves only that preview's behavior.

## React inspection and profiling

The front workspace pins react-devtools-cdt-mcp as a development dependency. Chrome MCP discovers its page-side React group when the profiling frontend is loaded. The shared server flag is enabled for Codex, Claude Code and OpenCode through the generated settings. Restart an existing client after changing this configuration. Check list_3p_developer_tools and execute_3p_developer_tool in the connected session.

Use `npm run build:profile` and [the UI debugging workflow](ui-debugging.md) for safe staging, comparisons and restoring normal assets. Component trees and profiling results establish the connection. Record the actual tool/build used when current-session discovery requires the documented event fallback.

## Firefox extension checks

firefox-devtools pins Mozilla's **@mozilla/firefox-devtools-mcp-moz 0.10.7**, with an explicit module list for pages, snapshots, input, network, console, screenshots, utilities, session management, extensions, script and privileged browser contexts. Public and moz packages are different: the public package can install an addon, but its BiDi navigation cannot open the tested moz-extension:// UI, and it omits list_extensions/privileged tools. The moz build plus MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 provides the supported browser-context tools needed to inspect our addon. This is browser debugging access; use only the dedicated automation profile.

--auto-profile keeps a dedicated MCP profile under ~/.firefox-devtools-mcp/ so VK login can survive interactive sessions. Firefox starts visibly; login happens in that Firefox profile, independently of Chrome. Run one client against that profile at a time. The first tool call needs Firefox and may let Selenium Manager download geckodriver. --firefox-path selects a nonstandard binary; keep machine paths in local overrides, not shared repository settings. No privileged Firefox access or downloads are needed for ordinary check/test/build.

After restarting MCP/the client, inspect tools/list for install_extension, list_extensions, list_privileged_contexts, evaluate_privileged_script, select_page, evaluate_script and console/network tools. Discover their actual schemas: Firefox selects a page before acting; Chrome's pageId/serviceWorkerId arguments are not interchangeable. Upstream main-branch docs can differ from the pinned npm package. See [the Firefox procedure](browser-checks.md#firefox-smoke-through-mcp) and [tooling research](extension-tooling.md).

For repeatable runtime verification without VK, run npm run smoke:firefox after a full build. It uses the same .mcp.json server definition through the official SDK, overrides persistent/visible launch with a temporary headless profile, and cleans up its own session. It starts a separate instance; it does not connect to or close an interactive MCP browser. It is opt-in locally and separate from npm test; CI runs it after both builds with pinned Firefox 159.0.

## Official formats

- [OpenAI: MCP and project config.toml](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
- [Claude Code: MCP and project scope](https://code.claude.com/docs/en/mcp)
- [OpenCode 1.x MCP](https://docs.opencode.ai/docs/mcp-servers/) and [project configuration](https://docs.opencode.ai/docs/config/)

OpenCode 2 uses a different MCP schema (mcp.servers). This repository currently supports the installed OpenCode 1.x line; moving to 2.x requires a separate config/adapter migration and validation.
