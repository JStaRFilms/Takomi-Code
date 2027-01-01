# CLI reference (`takomi-code`)

The `takomi-code` command runs and manages Takomi Code servers, background services, remote access, threads, workflows, and diagnostics. Run `takomi-code --help` or `takomi-code <command> --help` for full flags.

See [Install Takomi Code](./install.md#command-line) for installation (`curl -fsSL https://raw.githubusercontent.com/JStaRFilms/Takomi-Code/Takomi-Code/scripts/install.sh | sh`, `irm https://raw.githubusercontent.com/JStaRFilms/Takomi-Code/Takomi-Code/scripts/install.ps1 | iex`, or `npx takomi-code@latest`).

## Running and connecting

| Command                                    | Description                                                                                                                      |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `takomi-code [path]` / `takomi-code start` | Start a foreground server and open the web app (optionally in a project directory).                                              |
| `takomi-code serve`                        | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                     |
| `takomi-code app [path]`                   | Open a directory as a project/thread in the running desktop app.                                                                 |
| `takomi-code up`                           | Interactive setup for remote access (T3 Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `takomi-code connect`                      | Manage T3 Connect (`takomi-code connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).            |
| `takomi-code status`                       | Show how other devices can reach this host (`--json`).                                                                           |
| `takomi-code pair`                         | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                    |

## Background service and updates

| Command                        | Description                                                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `takomi-code service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `takomi-code update [version]` | Update `takomi-code` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                           |
| `takomi-code install`          | Install this version as the `takomi-code` command. To install the background service, run `takomi-code service install`.                            |
| `takomi-code uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.t3/userdata` and `service.env`).                                        |

## Threads, projects, and workflows

| Command                | Description                                                                                                                                                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `takomi-code thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `settle`, `unsettle`, `list`; supports `--wait`, `--json`, `--worktree`, `--local`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-takomi-code-thread). |
| `takomi-code project`  | Manage projects on the host (e.g. `takomi-code project add <path> --track <folder>`).                                                                                                                                                                                |
| `takomi-code workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                                                               |

## Environments, auth, themes, and policy

| Command                   | Description                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `takomi-code environment` | Name this environment on every device (`takomi-code environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `takomi-code auth`        | Manage pairing codes, sessions, and T3 Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                         |
| `takomi-code theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                            |
| `takomi-code policy`      | Validate, inspect, sign, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`, `sign`).                                        |

## Diagnostics and maintenance

| Command                     | Description                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `takomi-code doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `takomi-code browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `takomi-code browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `takomi-code trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `takomi-code triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the T3 triage playbook.                    |
| `takomi-code feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
