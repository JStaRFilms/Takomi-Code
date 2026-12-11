# Takomi and Pi

Takomi Code's default Takomi provider runs your installed [Pi](https://pi.dev) coding agent while keeping Pi's models, auth, extensions, skills, context files, and native session history. Takomi and stock Pi are separate provider instances, `takomi` and `pi`, using the same Pi RPC driver. Keep the binary path as `pi`: the `takomi` command launches an interactive harness, not Pi's RPC mode.

## Set up Pi

1. Install Pi on the server machine (via Pi's installer or `npm install -g --ignore-scripts @earendil-works/pi-coding-agent`). Compatibility checks validate the installed package and v3 session format rather than an exact-version allowlist.
2. Run `pi` and `/login` in a terminal on the server (over SSH for remote hosts, or set your model provider's API key in the Pi instance's environment variables).
3. Takomi Code enables **Takomi** by default, including in existing environments after upgrading; stock **Pi** remains optional under **Settings → Providers**. Set **Binary path** if `pi` isn't on `PATH`, or configure **Agent directory** (`PI_CODING_AGENT_DIR`) and **Runtime suite root** if needed.

- In **Launch arguments**, `--provider` must be paired with `--model`. Flags that alter Pi's execution mode or session selection are rejected because Takomi Code manages them.
- Update installer-managed Pi with `pi update`, or via your package manager (e.g. `nix profile upgrade pi`).

## Features and extensions

- **Models, thinking & speed**: Discovers Pi models, thinking levels, and `serviceTiers` (exposed as a speed picker).
- Anthropic's Claude Fable 5.2, Claude Mythos 5.2, and Claude Opus 5.5 get a Fast option without a custom Pi model definition. Fast on Anthropic's Messages API sends `speed`; other selected tiers send `service_tier`. Standard leaves the endpoint's default.
- **Native sessions**: Reopening a thread, rolling it back, or forking it on the same provider uses Pi's session files. Switching providers uses a [portable handoff](./portable-handoffs.md).
- **Resume**: After a stop or usage limit, Resume starts a new turn with the saved conversation and a reference to the interrupted run. It doesn't replay tool calls. If Pi reports a reset time, the usage limit message shows when to retry. Otherwise, check the account's usage or select an available model.
- **Skills & extensions**: Pi user and trusted project skills appear in `$`. Extension `select`, `confirm`, `input`, and `editor` dialogs render in the composer, notifications appear in the activity log, and status text appears near the composer.
- **Subagents**: Takomi Code's `delegate_task` creates full child threads; Pi's example `subagent` extension also displays task progress/results (read-only).
- **Vault & isolation**: The server's `--base-dir` isolates Takomi Code's app database, not Pi or `~/.pi/agent/takomi-vault`. Private input uses a one-use response path owned by the live Pi request; use disposable values until live browser-to-Pi Vault verification passes.

## Permission modes

- **Supervised**: Asks before commands, file edits, and extension tools (reads proceed).
- **Auto-accept edits**: Allows verified workspace edits by Pi's built-in edit and write tools. Other edits, commands, and extension tools ask for approval.
- **Full access**: Allows all tool calls without prompts.

**Auto** is not supported (behaves as Supervised). Changing modes restarts the Pi session and resumes the same conversation. Note that permissions govern Pi tool calls—not an OS sandbox.

## Troubleshooting

- **Untrusted project folder**: If Pi skips project extensions/skills/MCP, run `pi` in that folder on the server (with the same `PI_CODING_AGENT_DIR` if set), run `/trust`, and start a new thread in that worktree. Add `--no-approve` to launch arguments to keep project files disabled without the notice.
- **Discovery fails**: Takomi Code keeps Pi usable with `Pi default` so an interactive session can handle startup prompts.
- **Context window**: Enable **Settings → Appearance → Thread details → Context window** (some model providers report usage only after the first reply completes).
