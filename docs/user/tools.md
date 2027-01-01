# MCP servers and skills

In **Settings → Tools**, select the environment and **All projects**. Choose **Add server** for a new configuration or **Found in your agents → Add** to copy an existing one. Both apply to the whole environment. For [one project](#per-project), ask an agent to add the server there.

Mark credentials **Secret**. Supply keys and sign in again on each host. To connect another app to Takomi Code see [Outside agents](./outside-agents.md).

Command servers normally start on demand. Enable **Start with every session** for file watchers or ports. Codex picks up changes on the next message after background work finishes. For stale tools or startup failures run **Restart agent session** in the command palette.

## MCP servers

To edit `~/.t3/userdata/settings.json` on the host, use lowercase names starting with a letter, up to 48 letters, digits, underscores or hyphens. Names `t3-code` and `t3-code-direct` are reserved. Use variable references for secrets. Invalid JSON can reset behavior to defaults until fixed.

```json
{
  "mcpServers": {
    "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] },
    "github": {
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" }
    }
  }
}
```

A missing host variable skips the server. Check the server log and [service environment](./background-service.md#configure-the-service-environment). Preserve `"valueRedacted": true` entries and set secrets again after renaming. To disable a server use `"enabled": false`.

For OAuth choose **Sign in** and finish in the browser. If registration is required, enter **OAuth client** in Settings. For sign-in managed by an individual agent, leave the server in that agent's own config.

These servers come on top of the ones each agent loads from its own config, which Takomi Code never
edits. Claude, Codex, Grok Build, OpenCode, GitHub Copilot and the ACP agents (such as Kiro and Antigravity) get
them. An ACP agent that doesn't support URL servers gets only the command ones, plus the servers
Takomi Code signed in to through the MCP gateway. OpenCode 1.x gets
them only when Takomi Code starts the OpenCode server, not on one set by URL. Muse Code does not get these servers.

Interactive sessions on the Pi driver, including Takomi, connect directly to Streamable HTTP
servers with a credential-free URL and no configured headers. The driver skips direct URLs that
use host environment variables. For shared servers it connects to over HTTP, Pi loads tools,
not MCP resources or prompts.

The MCP gateway handles servers that need OAuth or configured headers such as `Authorization`
or `X-API-Key`, unless the environment’s managed policy disables it. For OAuth, sign in under **Settings → Tools** or from the
thread's sign-in notice. If Takomi Code has an OAuth sign-in, it uses that instead of a configured
`Authorization` header. Otherwise, the gateway can use static headers for servers without an
OAuth client configured. Static header routes require HTTPS or plain HTTP to loopback. They do
not accept URLs with user info, a query string, a fragment or host environment variables. The
gateway does not follow redirects.

Pi gets the gateway address and its own session credential, not the upstream headers or OAuth
credentials. Use **Secret** in **Settings → Tools** rather than exporting a key in the server's
environment, which Pi may inherit. If the server rejects its static headers, check those values
in **Settings → Tools**. There's no OAuth retry or sign-in prompt for a rejected static key.

Pi 0.99 or later can also start plain command servers itself. For commands with configured
environment variables or host environment references in their command or arguments, Takomi Code starts
the server on the host through the gateway. Pi gets only the route and its session credential,
not the configured values. If managed policy disables the gateway, those servers are unavailable
in Pi. Keep server names distinct from `t3_code` and `t3_code_direct` and avoid `__` in names. `--no-mcp`
turns off shared servers in Pi. Changes to the shared catalog take effect when the session reopens;
a revoked gateway route stops serving calls immediately.

## Skills

`"disabledSkills": ["grill-me"]` hides those skills from agents on the environment. Use each skill's
exact name. Only Claude, Codex, Grok Build, OpenCode and GitHub Copilot apply it; other agents
have no way to hide one skill, so they can still use it.

## Per project

Select a project in **Settings → Tools** to edit, remove or sign in to its existing servers. To add a server manually, use the project ID under `projectSettingsOverrides` in `settings.json`.

```json
{
  "projectSettingsOverrides": {
    "<project id>": {
      "mcpServers": {
        "linear": { "enabled": false },
        "tracker": { "command": "tracker-mcp" }
      },
      "disabledSkills": { "grill-me": false, "prepare-pr": true }
    }
  }
}
```

A server with a command or URL is added to the project, replacing an environment server of the same
name. One with only `"enabled"` switches an environment server off or on for the project. Under
`disabledSkills`, `true` hides a skill in the project and `false` brings back one the environment
hides.
