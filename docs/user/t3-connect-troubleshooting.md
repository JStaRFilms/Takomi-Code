# T3 Connect troubleshooting

When a connection fails, open **Settings → Environments**, select the environment, and choose **Details** (**What went wrong** on mobile)—the first failed stage identifies the cause below. On the host itself, run `takomi-code connect status` or check **Settings → Sharing & access**.

## The host's tunnel is offline

T3 Connect could not reach the host's tunnel (host is asleep/offline, Takomi Code isn't running, or outbound port 7844 is blocked).

1. Confirm the host is awake and running Takomi Code.
2. Run `takomi-code connect status` on the host.
3. If the host was offline for 7+ days on an older version, start and update Takomi Code on the host to recreate its tunnel.

## Port 7844 is blocked on the host

`cloudflared` connects outbound to Cloudflare on **TCP and UDP port 7844** (normal web traffic still works when 7844 is blocked).

- **Tailscale exit node**: Run `tailscale set --exit-node=` on the host or allow outbound 7844 on the exit node.
- **Work VPN / firewall**: Allow outbound TCP/UDP 7844, or bypass T3 Connect by adding a direct Tailscale route ([Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways)).

## The tunnel works, but Takomi Code does not answer

The tunnel is up, but Takomi Code didn't respond on `127.0.0.1` (crashed, starting up, port changed, or `T3CODE_HOST` bound only a non-loopback IP).

Restart Takomi Code on the host (`takomi-code service restart` for a background service) and run `takomi-code connect status`.

## Takomi Code on the host returned an error

The host answered but couldn't complete the request. A full disk on the host is one cause.

1. Check that the host has free disk space.
2. Restart Takomi Code on the host (`takomi-code service restart` for a background service).
3. If it keeps failing, copy the diagnostics from **Details** and look for the trace ID in Takomi Code's log on the host.

## The T3 Connect address does not resolve or answer

The host's T3 Connect address failed DNS, TLS, connection, or timed out.

1. Confirm the host is online and run `takomi-code connect status`.
2. If only the host fails, check DNS/VPN/proxy (stale DNS caches clear in ~30 minutes).
3. If the address is missing from public DNS, wait: the host asks T3 Connect to publish it again after 5 minutes, and it can take 30 more to appear everywhere.
4. If the address no longer points to this host, re-link it: toggle **T3 Connect** off and on in **Settings → Sharing & access**, or run `takomi-code connect link` and restart the server.

## This device can't reach T3 Connect

If the app says **T3 Connect did not answer in time**, T3 Connect itself may be slow. Wait a few minutes while Takomi Code retries.

If it keeps failing, or the app says **This device can't reach T3 Connect**, check the client device's network:

1. Check for captive portals or dead Wi-Fi.
2. Check VPN, firewall and DNS filtering.
3. Try another network or add a direct Tailscale route ([Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways)).

## Sign-in, account, or link problems

- **Different account**: Sign in to the same T3 Connect account on both sides (on host: `takomi-code connect logout && takomi-code connect`).
- **T3 Connect disabled on host**: Turn on **Settings → Sharing & access → T3 Connect** or run `takomi-code connect`.
- **Link not yet applied**: Restart Takomi Code on the host (`takomi-code service restart` or restart desktop app).
- **Expired session**: Sign out of T3 Connect and sign back in.
- **Waiting for device approval**: Approve the displayed code from an existing device or run `takomi-code auth connect-device approve <code>` on the host ([Approve new devices](./remote-access.md#approve-new-devices)).
- **Machine limit reached**: Deregister an unused host or [link a paid T3 Chat account](./remote-access.md#more-machines-with-t3-chat), then restart the host.

## The clock is off

T3 Connect uses short-lived signed proofs. Enable automatic date and time on both the host and client device, then retry.

## The host runs an older Takomi Code

Update Takomi Code on the host machine ([Updating Takomi Code](./updating.md)).

## T3 Connect returned an error

| Error                                            | Fix                                                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `environment_link_limit_exceeded` / tunnel limit | Deregister an unused host or link a paid T3 Chat account, then restart the host.                                              |
| `auth_invalid` / `invalid_bearer`                | Run `takomi-code connect login` (or `takomi-code connect logout && takomi-code connect`), then restart the server.            |
| Expired or invalid link proof                    | Sync system clock, update Takomi Code, and restart.                                                                           |
| HTTP 403 (unrecognized)                          | If device approval is on, update the client and approve it; otherwise check proxies/firewalls and save any Cloudflare Ray ID. |
| HTTP 408, 429, or 5xx                            | Temporary—wait a few minutes for automatic retry.                                                                             |

After fixing a permanent error, restart the host (`takomi-code service restart` or restart `takomi-code serve`). If Takomi Code stops when SSH disconnects, see [background-service troubleshooting](./background-service.md#troubleshooting).

## Report a problem

Remove sensitive details before sharing diagnostics in an issue on [GitHub](https://github.com/pingdotgg/t3code/issues) with:

- **Copy diagnostics** from the environment's **Details**
- Output of `takomi-code connect status` on the host
- Trace ID (if shown)
- `~/.t3/userdata/logs/relay-client.ndjson` (tunnel tokens are already stripped)
