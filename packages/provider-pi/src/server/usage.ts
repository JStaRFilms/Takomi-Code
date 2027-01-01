import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import {
  parseTimestampMs,
  tokenCount,
  totalTokens,
  type ProviderUsageReader,
  type TranscriptUsageFormat,
  type UsageRecord,
} from "@t3tools/provider-core/server/usage";
import * as HostProcess from "@t3tools/shared/HostProcess";
import type { PiSettings } from "../settings.ts";
import { PI_ARGUMENTS_WITH_VALUES, resolvePiLaunchArgs } from "./mcpInjection.ts";

/** pi-ai's scripted provider for tests and demos: its usage is made up and never billed. */
export const PI_FAUX_PROVIDER = "faux";

const PiScanState = Schema.Struct({
  sessionId: Schema.mutableKey(Schema.String),
  model: Schema.mutableKey(Schema.optionalKey(Schema.String)),
});
const Usage = Schema.Struct({
  input: Schema.optional(Schema.Unknown),
  input_tokens: Schema.optional(Schema.Unknown),
  output: Schema.optional(Schema.Unknown),
  output_tokens: Schema.optional(Schema.Unknown),
  cacheRead: Schema.optional(Schema.Unknown),
  cache_read_input_tokens: Schema.optional(Schema.Unknown),
  cacheWrite: Schema.optional(Schema.Unknown),
  cache_creation_input_tokens: Schema.optional(Schema.Unknown),
  cacheWrite1h: Schema.optional(Schema.Unknown),
  reasoning: Schema.optional(Schema.Unknown),
  reasoning_output_tokens: Schema.optional(Schema.Unknown),
  cost: Schema.optional(Schema.Union([Schema.Number, Schema.Struct({ total: Schema.Unknown })])),
});
const Identity = {
  id: Schema.optional(Schema.NonEmptyString),
  timestamp: Schema.optional(Schema.Unknown),
};
const Model = {
  provider: Schema.optional(Schema.NonEmptyString),
  model: Schema.optional(Schema.NonEmptyString),
};
const Entry = Schema.Union([
  Schema.Struct({ type: Schema.Literal("session"), id: Schema.NonEmptyString }),
  Schema.Struct({ type: Schema.Literal("model_change"), modelId: Schema.NonEmptyString }),
  Schema.Struct({
    ...Identity,
    type: Schema.Literal("message"),
    costUSD: Schema.optional(Schema.Number),
    message: Schema.Union([
      Schema.Struct({
        ...Model,
        role: Schema.Literal("assistant"),
        modelId: Schema.optional(Schema.NonEmptyString),
        timestamp: Schema.optional(Schema.Unknown),
        responseModel: Schema.optional(Schema.NonEmptyString),
        usage: Usage,
      }),
      Schema.Struct({ role: Schema.Literal("toolResult"), usage: Usage }),
    ]),
  }),
  Schema.Struct({ ...Identity, ...Model, type: Schema.Literal("usage"), usage: Usage }),
  Schema.Struct({
    ...Identity,
    type: Schema.Literals(["compaction", "branch_summary"]),
    usage: Usage,
  }),
]);
const decodeEntry = Schema.decodeUnknownOption(Entry);

const timestamp = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : parseTimestampMs(value);

function parseRecord(parsed: unknown, state: typeof PiScanState.Type): readonly UsageRecord[] {
  const decoded = decodeEntry(parsed);
  if (Option.isNone(decoded)) return [];
  const entry = decoded.value;
  if (entry.type === "session") {
    state.sessionId = entry.id;
    return [];
  }
  if (entry.type === "model_change") {
    state.model = entry.modelId;
    return [];
  }
  const source = entry.type === "message" ? entry.message : entry;
  const timestampMs =
    timestamp(entry.timestamp) ?? ("timestamp" in source ? timestamp(source.timestamp) : null);
  if (timestampMs === null) return [];
  // Only entries Pi attributes are skipped. Tool results and summaries name no model, and the last
  // one in the transcript is no proof: a resume on another model writes no model change.
  if ("provider" in source && source.provider === PI_FAUX_PROVIDER) return [];
  const usage = source.usage;
  // Auxiliary tool/summary records lack model attribution; match Pi's breakdown.
  const rateModel =
    entry.type === "usage" || ("role" in source && source.role === "assistant")
      ? (("responseModel" in source ? source.responseModel : undefined) ??
        ("model" in source ? source.model : undefined) ??
        ("modelId" in source ? source.modelId : undefined) ??
        (state.model || "unknown"))
      : undefined;
  // Auxiliary records have no conversation-model attribution in Pi's own breakdown.
  const model =
    rateModel === undefined
      ? "Tools/summaries"
      : "provider" in source && source.provider
        ? `${source.provider}/${rateModel}`
        : rateModel;
  const outputTokens = tokenCount(usage.output ?? usage.output_tokens);
  const totals = {
    uncachedInputTokens: tokenCount(usage.input ?? usage.input_tokens),
    cachedInputTokens: tokenCount(usage.cacheRead ?? usage.cache_read_input_tokens),
    cacheCreationTokens: tokenCount(usage.cacheWrite ?? usage.cache_creation_input_tokens),
    outputTokens,
    reasoningTokens: Math.min(
      outputTokens,
      tokenCount(usage.reasoning ?? usage.reasoning_output_tokens),
    ),
  };
  const cacheCreation1hTokens = Math.min(
    totals.cacheCreationTokens,
    tokenCount(usage.cacheWrite1h),
  );
  const cost =
    typeof usage.cost === "number"
      ? usage.cost
      : (usage.cost?.total ?? ("costUSD" in entry ? entry.costUSD : undefined));
  const reportedCostUsd =
    typeof cost === "number" && Number.isFinite(cost) && cost > 0 ? cost : null;
  if (totalTokens(totals) === 0 && reportedCostUsd === null) return [];
  return [
    {
      // Preserve saved Takomi usage summaries and client provider filters.
      provider: "takomi",
      timestampMs,
      model,
      ...(rateModel === undefined ? {} : { rateModel }),
      sessionId: state.sessionId,
      totals,
      ...(cacheCreation1hTokens > 0 ? { cacheCreation1hTokens } : {}),
      reportedCostUsd,
      speed: "standard",
      // Forks copy IDs verbatim. Timestamp/model avoid unrelated eight-hex-ID collisions.
      dedupeKey:
        entry.id === undefined
          ? null
          : JSON.stringify(["pi", entry.id, entry.timestamp ?? timestampMs, model]),
    },
  ];
}

export const piUsageFormat: TranscriptUsageFormat<typeof PiScanState.Type> = {
  selectFields: {
    type: true,
    id: true,
    timestamp: true,
    provider: true,
    model: true,
    modelId: true,
    usage: true,
    costUSD: true,
    message: {
      role: true,
      provider: true,
      model: true,
      modelId: true,
      timestamp: true,
      responseModel: true,
      usage: true,
    },
  },
  usageMarkers: ['"usage"', '"session"', '"model_change"'],
  parseLine: (line, state) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return [];
    }
    return parseRecord(parsed, state);
  },
  parseProjected: parseRecord,
  state: { initial: () => ({ sessionId: "", model: "" }), schema: PiScanState },
};

export type PiUsageReaderEnv = FileSystem.FileSystem | Path.Path;

export const piUsageReader = {
  kind: "transcripts",
  provider: "takomi",
  format: piUsageFormat,
  // T3 Code stores a Pi thread by its file, which Pi names `<timestamp>_<session id>.jsonl`.
  sessionIdOf: (file) => /(?:^|[\\/])[^\\/_]*_([^\\/]+)\.jsonl$/u.exec(file)?.[1],
  // Pi model IDs are `<provider>/<rate model>`.
  rateModel: (model) => model.slice(model.indexOf("/") + 1),
  directories: Effect.fn("piUsageReader.directories")(function* ({ config, environment }) {
    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const home = yield* HostProcess.HomeDirectory;
    const platform = yield* HostProcess.Platform;
    const launchHome = piHome(environment, home, platform);
    const sessionDirArg = config === undefined ? undefined : piLaunchSessionDir(config.launchArgs);
    const launchDir =
      sessionDirArg === undefined ? undefined : expandHomePath(sessionDirArg, launchHome);
    const directories: { dir: string }[] =
      launchDir !== undefined && path.isAbsolute(launchDir)
        ? [{ dir: path.resolve(launchDir) }]
        : [];
    const agentDir = config?.homePath.trim();
    const effectiveEnvironment = agentDir
      ? { ...environment, PI_CODING_AGENT_DIR: agentDir }
      : environment;
    const sessionDir = yield* resolvePiSessionsDir(effectiveEnvironment, launchHome);
    const exists = (dir: string) => fs.exists(dir).pipe(Effect.orElseSucceed(() => false));
    const configuredRoot = effectiveEnvironment.PI_CODING_AGENT_DIR;
    if (effectiveEnvironment.PI_CODING_AGENT_SESSION_DIR) {
      return [...directories, { dir: sessionDir }];
    }
    if (configuredRoot) {
      const root = path.resolve(expandHomePath(configuredRoot, launchHome));
      if (sessionDir === path.join(root, "sessions") && !(yield* exists(sessionDir))) {
        const nested = path.join(root, "agent", "sessions");
        if (yield* exists(nested)) return [...directories, { dir: nested }];
        if (yield* exists(root)) return [...directories, { dir: root }];
      }
      return [...directories, { dir: sessionDir }];
    }
    const legacy = path.join(launchHome, ".pi", "sessions");
    const defaultDir = path.join(launchHome, ".pi", "agent", "sessions");
    return [
      ...directories,
      { dir: sessionDir !== defaultDir || (yield* exists(sessionDir)) ? sessionDir : legacy },
    ];
  }),
} satisfies ProviderUsageReader<PiSettings, PiUsageReaderEnv>;

export function piLaunchSessionDir(launchArgs: string): string | undefined {
  const resolved = resolvePiLaunchArgs(launchArgs);
  if (!resolved.ok) return undefined;
  let sessionDir: string | undefined;
  for (let index = 0; index < resolved.args.length; index += 1) {
    const arg = resolved.args[index];
    if (arg === undefined || !PI_ARGUMENTS_WITH_VALUES.has(arg)) continue;
    index += 1;
    if (arg === "--session-dir") sessionDir = resolved.args[index] || undefined;
  }
  return sessionDir;
}

/** The home Pi resolves `~` against: the instance's HOME (USERPROFILE on Windows), else the host's. */
export function piHome(
  environment: NodeJS.ProcessEnv,
  hostHome: string,
  platform: NodeJS.Platform,
): string {
  return (platform === "win32" ? environment.USERPROFILE : environment.HOME) || hostHome;
}

const decodePiSessionDirSetting = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ sessionDir: Schema.optional(Schema.String) })),
);

/** Where Pi stores session JSONL files for a provider environment, matching Pi's own lookup. */
export const resolvePiSessionsDir = Effect.fn("resolvePiSessionsDir")(function* (
  environment: NodeJS.ProcessEnv,
  home: string,
) {
  const path = yield* Path.Path;
  const sessionDir = environment.PI_CODING_AGENT_SESSION_DIR;
  if (sessionDir) return path.resolve(expandHomePath(sessionDir, home));
  const agentDirEnv = environment.PI_CODING_AGENT_DIR;
  const agentDir = path.resolve(
    agentDirEnv ? expandHomePath(agentDirEnv, home) : path.join(home, ".pi", "agent"),
  );
  const settings = yield* (yield* FileSystem.FileSystem)
    .readFileString(path.join(agentDir, "settings.json"))
    .pipe(Effect.orElseSucceed(() => ""));
  const configured = Option.getOrUndefined(decodePiSessionDirSetting(settings))?.sessionDir;
  // A relative global sessionDir follows each launch's cwd, so only an absolute one names one folder.
  const settingsDir = configured ? expandHomePath(configured, home) : undefined;
  if (settingsDir !== undefined && path.isAbsolute(settingsDir)) return path.resolve(settingsDir);
  return path.join(agentDir, "sessions");
});
