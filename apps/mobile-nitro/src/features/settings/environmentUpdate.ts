import { createRuntimeCommand } from "@t3tools/client-runtime/state/runtime";
import { ServerUpdateDistributionUnknownError } from "@t3tools/client-runtime/state/server";
import type { ServerDistribution } from "@t3tools/contracts/environment";
import { cliReleaseChannelOf, SERVER_DISTRIBUTIONS } from "@t3tools/shared/cliRelease";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Schema from "effect/Schema";
import { msg } from "gt-i18n";

import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { m } from "../../i18n/messages.ts";
import { newerRelease, Release, releasesFromFeed } from "./environmentUpdate.logic.ts";

export class ReleaseNotFoundError extends Schema.TaggedError<ReleaseNotFoundError>()(
  "ReleaseNotFoundError",
  { channel: Schema.String },
) {
  override get message() {
    return m(msg`No ${{ channel: this.channel }} release was found.`);
  }
}

const get = (url: string, accept: string) =>
  HttpClient.get(url, { headers: { Accept: accept } }).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
  );

/**
 * The RN app's release lookup: public release pages first, which avoid the anonymous API quota
 * shared by devices on one network, then the API index when the feed holds no release on the channel.
 */
const findEnvironmentUpdate = Effect.fn("NitroSettings.findEnvironmentUpdate")(function* (
  currentVersion: string,
  distribution: ServerDistribution | undefined,
) {
  if (distribution === undefined) return yield* new ServerUpdateDistributionUnknownError();
  const { repository } = SERVER_DISTRIBUTIONS[distribution];
  const releasesUrl = `https://github.com/${repository}/releases`;
  const stable = cliReleaseChannelOf(currentVersion) === "stable";
  const first = stable
    ? [
        yield* get(`${releasesUrl}/latest`, "application/json").pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Release)),
        ),
      ]
    : releasesFromFeed(
        yield* get(`${releasesUrl}.atom`, "application/atom+xml").pipe(
          Effect.flatMap((response) => response.text),
        ),
      );
  let result = newerRelease(currentVersion, first);
  for (let page = 1; result === undefined; page++) {
    const releases = yield* get(
      `https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`,
      "application/vnd.github+json",
    ).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(Release))));
    result = newerRelease(currentVersion, releases);
    if (releases.length < 100) break;
  }
  if (result === undefined) {
    return yield* new ReleaseNotFoundError({ channel: cliReleaseChannelOf(currentVersion) });
  }
  return result;
});

interface EnvironmentRelease {
  readonly version: string;
  readonly distribution: ServerDistribution | undefined;
}

export const checkEnvironmentUpdate = createRuntimeCommand(connectionAtomRuntime, {
  label: "nitro:settings:check-environment-update",
  concurrency: {
    mode: "singleFlight",
    key: ({ version, distribution }: EnvironmentRelease) => `${distribution}:${version}`,
  },
  execute: ({ version, distribution }: EnvironmentRelease) =>
    findEnvironmentUpdate(version, distribution).pipe(Effect.timeout("20 seconds")),
});
