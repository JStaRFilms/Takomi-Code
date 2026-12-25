// oxlint-disable effecttsgo/global-date -- A fixed instant keeps calendar-window assertions deterministic.
import { describe, expect, it, vi } from "vite-plus/test";
import type { UsageSource } from "@t3tools/contracts/usage";

import {
  aggregateUsageMonths,
  enumerateMonths,
  formatMonthShort,
  formatPercent,
  formatRelativeHourShort,
  formatTokens,
  makeWindow,
  usageSourceMessages,
} from "./usageFormat.ts";
import { usageSourceMessages as localizedUsageSourceMessages } from "./usageFormatCopy.ts";

function malformedSource(count: number, overrides: Partial<UsageSource> = {}): UsageSource {
  return {
    fingerprint: {
      hostId: "demo-host",
      provider: "codex",
      resolvedHomePath: "/demo/codex",
      volumeId: "demo-volume",
    },
    status: "partial",
    scannedFiles: 1,
    skippedFiles: 0,
    malformedRecords: count,
    distinctSessions: 1,
    message: `${count} malformed or inconsistent usage record(s) were skipped; usage may be incomplete.`,
    ...overrides,
  };
}

describe("usage source messages", () => {
  it("combines different skipped-record counts into one warning", () => {
    const codex = malformedSource(1);
    const claude = malformedSource(11, {
      fingerprint: { ...codex.fingerprint, provider: "claude", resolvedHomePath: "/demo/claude" },
    });

    expect(usageSourceMessages([codex, claude])).toEqual([
      "12 malformed or inconsistent usage record(s) were skipped; usage may be incomplete.",
    ]);
  });
});

describe("token formatting", () => {
  it("uses the app language's decimal separator and keeps English unchanged", () => {
    expect([1_500, 1_250_000, 12_300, 999_999].map((n) => formatTokens(n))).toEqual([
      "1.50K",
      "1.25M",
      "12.3K",
      "1M",
    ]);
    expect([1_500, 1_250_000, 12_300, 999_999].map((n) => formatTokens(n, "de"))).toEqual([
      "1,50K",
      "1,25M",
      "12,3K",
      "1M",
    ]);
  });

  it("rounds halfway values up in every unit", () => {
    expect(
      [2_665, 2_675, 10_350, 100_500, 10_350_000, 999_500, -10_350].map((n) => formatTokens(n)),
    ).toEqual(["2.67K", "2.68K", "10.4K", "101K", "10.4M", "1M", "-10.4K"]);
  });
});

describe("hourly usage formatting", () => {
  it("uses ISO day keys when Intl formats Canadian dates month first", () => {
    const DateTimeFormat = Intl.DateTimeFormat;
    using _legacyFormat = vi
      .spyOn(Intl, "DateTimeFormat")
      .mockImplementation(function (locale, options) {
        return new DateTimeFormat(locale === "en-CA" ? "en-US" : locale, options);
      });

    const now = new Date(2026, 7, 11, 12, 37);
    expect(makeWindow(2, now)).toMatchObject({
      sinceDay: "2026-08-10",
      untilDay: "2026-08-11",
    });
    expect(makeWindow(1, now, "hour")).toMatchObject({
      sinceDay: "2026-08-10",
      untilDay: "2026-08-11",
    });
    expect(
      formatRelativeHourShort(
        "2026-08-11T00:00:00Z",
        "2026-08-11T08:00:00Z",
        "America/Los_Angeles",
      ),
    ).toBe("5 PM yesterday");
  });

  it("builds an exact minute-aligned 24-hour request", () => {
    const window = makeWindow(1, new Date("2026-08-11T12:37:42.123Z"), "hour");

    expect(window.resolution).toBe("hour");
    expect(window.sinceTime).toBe("2026-08-10T12:37:00.000Z");
    expect(window.untilTime).toBe("2026-08-11T12:37:00.000Z");
  });

  it("requests all available history without an hourly range", () => {
    const window = makeWindow(0, new Date("2026-08-11T12:37:42.123Z"));
    expect(window).toMatchObject({ sinceDay: "1970-01-01", resolution: "day" });
    expect(window.sinceTime).toBeUndefined();
  });

  it("groups all-time chart data by month and keeps provider totals", () => {
    const daily = [
      {
        day: "2025-12-31",
        costUsd: 2,
        totalTokens: 20,
        byProvider: new Map([["codex" as const, { costUsd: 2, totalTokens: 20 }]]),
      },
      {
        day: "2026-01-01",
        costUsd: 3,
        totalTokens: 30,
        byProvider: new Map([["codex" as const, { costUsd: 3, totalTokens: 30 }]]),
      },
      {
        day: "2026-01-02",
        costUsd: 4,
        totalTokens: 40,
        byProvider: new Map([["claude" as const, { costUsd: 4, totalTokens: 40 }]]),
      },
    ];
    const months = aggregateUsageMonths(daily);
    expect(months.map((month) => [month.day, month.costUsd, month.totalTokens])).toEqual([
      ["2025-12-01", 2, 20],
      ["2026-01-01", 7, 70],
    ]);
    expect(months[1]?.byProvider.get("codex")?.totalTokens).toBe(30);
    expect(months[1]?.byProvider.get("claude")?.totalTokens).toBe(40);
    expect(enumerateMonths("2025-12-31", "2026-02-01")).toEqual([
      "2025-12-01",
      "2026-01-01",
      "2026-02-01",
    ]);
    expect(formatMonthShort("2025-12-01")).toBe("Dec 2025");
  });

  it("degrades an unknown resolved zone to UTC instead of crashing", () => {
    const resolved = new Intl.DateTimeFormat().resolvedOptions();
    const resolvedOptions = vi
      .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...resolved, timeZone: "Etc/Unknown" });

    try {
      const now = new Date("2026-08-11T12:37:42.123Z");

      expect(makeWindow(1, now, "hour").timeZone).toBe("UTC");
      expect(makeWindow(30, now).timeZone).toBe("UTC");
    } finally {
      resolvedOptions.mockRestore();
    }
  });
});

describe("percent formatting", () => {
  it("keeps a share short of the whole below 100%", () => {
    expect(formatPercent(0.9996)).toBe(">99.9%");
    expect(formatPercent(0.999)).toBe("99.9%");
    expect(formatPercent(1)).toBe("100.0%");
  });
});

describe("token formatting", () => {
  it("moves to the next unit when rounding reaches it", () => {
    expect(formatTokens(999_999)).toBe("1M");
    expect(formatTokens(999_999_999)).toBe("1B");
    expect(formatTokens(-999_999)).toBe("-1M");
  });
});

describe("localized usage source messages", () => {
  it("uses singular and plural copy for skipped malformed records", () => {
    expect(localizedUsageSourceMessages([malformedSource(1)])).toEqual([
      "1 malformed or inconsistent usage record was skipped; usage may be incomplete.",
    ]);
    expect(localizedUsageSourceMessages([malformedSource(2)])).toEqual([
      "2 malformed or inconsistent usage records were skipped; usage may be incomplete.",
    ]);
  });
});
