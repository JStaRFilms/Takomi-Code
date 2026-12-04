import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { afterEach, expect, it, vi } from "vite-plus/test";

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({
  loadRepoEnv: () => ({
    APP_VARIANT: process.env.APP_VARIANT,
    TAKOMI_EXPO_PROJECT_ID: process.env.TAKOMI_EXPO_PROJECT_ID,
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadConfig(variant: string | undefined) {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  return (await import("./app.config.ts")).default;
}

it.each([undefined, "   ", " configured-project "])(
  "excludes Expo Observe from Android autolinking only without a project ID (%j)",
  async (projectId) => {
    vi.stubEnv("TAKOMI_EXPO_PROJECT_ID", projectId);
    const config = await loadConfig("preview");
    expect(config.plugins?.includes("./plugins/withoutAndroidExpoObserve.cjs")).toBe(
      !projectId?.trim(),
    );
  },
);

it.each(["prod", ""])("rejects APP_VARIANT=%j before selecting production IDs", async (value) => {
  await expect(loadConfig(value)).rejects.toThrow(
    "APP_VARIANT must be development, preview, or production.",
  );
});

it.each([
  [undefined, "com.jstarstudios.takomicode"],
  ["development", "com.jstarstudios.takomicode.dev"],
  ["preview", "com.jstarstudios.takomicode.preview"],
  ["production", "com.jstarstudios.takomicode"],
])("keeps Takomi's iOS and Android identifiers for APP_VARIANT=%j", async (value, identifier) => {
  const config = await loadConfig(value);
  expect(config.ios?.bundleIdentifier).toBe(identifier);
  expect(config.android?.package).toBe(identifier);
  expect(config.ios?.appleTeamId).toBeUndefined();
  const host = new URL(DEFAULT_HOSTED_APP_URL).host;
  expect(config.ios?.associatedDomains ?? []).not.toContain(`applinks:${host}`);
  expect(config.android?.intentFilters?.[0]?.data).toEqual([
    { scheme: "https", host, pathPrefix: "/threads/" },
  ]);
});
