import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { SourceControlProviderKind } from "@t3tools/contracts/sourceControl";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as Schema from "effect/Schema";
import { getMessages, msg, type M, type Msg } from "gt-react";
import { StarIcon } from "lucide-react";

import { environmentCatalog } from "../connection/catalog";
import {
  getLocalStorageItem,
  setLocalStorageItem,
  subscribeLocalStorageKey,
} from "../hooks/useLocalStorage";
import {
  ensureClientSettingsHydrated,
  getClientSettings,
  isClientSettingsHydrated,
  persistClientSettingsUpdate,
  subscribeClientSettings,
  subscribeClientSettingsHydration,
} from "../hooks/useSettings";
import { readLocalApi } from "../localApi";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { serverEnvironment } from "../state/server";
import { environmentSession, sessionHasScope } from "../state/session";
import { sourceControlEnvironment } from "../state/sourceControl";
import { toastManager } from "./ui/toast";

// Separate keys so a count written by another tab can never undo a dismissal.
const SENT_KEY = "t3code:github-star-prompt:sent";
type DismissalSetting = "githubStarPromptDismissed" | "takomiStarPromptDismissed";

function starPrompt(
  repository: string,
  dismissedKey: string,
  setting: DismissalSetting,
  title: string | Msg,
  thanks: string | Msg,
) {
  return {
    repository,
    dismissedKey,
    setting,
    title,
    thanks,
    dismissedThisSession: false,
    activeToastId: null as string | null,
    clientSettingsWriteInFlight: false,
    // Older servers can accept the patch but drop the unknown field.
    stampedGenerations: new Map<EnvironmentId, number>(),
  };
}

type StarPrompt = ReturnType<typeof starPrompt>;
const prompts = [
  starPrompt(
    "pingdotgg/t3code",
    "t3code:github-star-prompt:dismissed",
    "githubStarPromptDismissed",
    msg("Enjoying Takomi Code?"),
    msg("It really helps Takomi Code grow."),
  ),
  starPrompt(
    "JStaRFilms/Takomi-Code",
    "t3code:takomi-star-prompt:dismissed",
    "takomiStarPromptDismissed",
    msg("Enjoying Takomi Code?"),
    msg("It really helps Takomi Code grow."),
  ),
];
const PROMPTS_BEFORE_ASKING = 5;
const IDLE_MS = 30_000;
// User-driven actions (send, navigate, type, scroll) start with one of these; touch fires pointerdown.
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "focus"] as const;

interface StarPromptServer {
  readonly environmentId: EnvironmentId;
  /** Null while disconnected. */
  readonly generation: number | null;
  /** Null until the server's settings load. */
  readonly dismissed: Readonly<Record<DismissalSetting, boolean>> | null;
  readonly canWriteSettings: boolean;
}

const starPromptServersAtom = Atom.make((get): ReadonlyArray<StarPromptServer> =>
  [...get(environmentCatalog.catalogValueAtom).entries.keys()].map((environmentId) => {
    const settings = get(serverEnvironment.settingsValueAtom(environmentId));
    return {
      environmentId,
      generation: Option.match(
        AsyncResult.value(get(environmentCatalog.stateAtom(environmentId))),
        {
          onNone: () => null,
          onSome: (connection) => (connection.phase === "connected" ? connection.generation : null),
        },
      ),
      dismissed:
        settings === null
          ? null
          : {
              githubStarPromptDismissed: settings.githubStarPromptDismissed,
              takomiStarPromptDismissed: settings.takomiStarPromptDismissed,
            },
      canWriteSettings: sessionHasScope(
        get(environmentSession.sessionStateAtom(environmentId)),
        AuthSettingsWriteScope,
      ),
    };
  }),
).pipe(Atom.withEquality(Equal.equals), Atom.withLabel("web-github-star-prompt-servers"));

let promptCheckInFlight = false;

function hasActivePrompt(): boolean {
  return prompts.some((prompt) => prompt.activeToastId !== null);
}

function readLocalStorageDismissed(prompt: StarPrompt): boolean {
  try {
    return getLocalStorageItem(prompt.dismissedKey, Schema.Boolean) === true;
  } catch {
    return false;
  }
}

function isDismissedAnywhere(prompt: StarPrompt): boolean {
  return (
    prompt.dismissedThisSession ||
    readLocalStorageDismissed(prompt) ||
    getClientSettings()[prompt.setting] ||
    appAtomRegistry
      .get(starPromptServersAtom)
      .some((server) => server.dismissed?.[prompt.setting] === true)
  );
}

// Asking before a connected server reports its settings could repeat a prompt it already dismissed.
function isWaitingForServerSettings(): boolean {
  return appAtomRegistry
    .get(starPromptServersAtom)
    .some((server) => server.generation !== null && server.dismissed === null);
}

/** Copies a dismissal found in any store to local storage, client settings, and every connected server. */
function syncDismissal(prompt: StarPrompt): void {
  if (!isDismissedAnywhere(prompt)) return;
  prompt.dismissedThisSession = true;
  if (!readLocalStorageDismissed(prompt)) {
    try {
      setLocalStorageItem(prompt.dismissedKey, true, Schema.Boolean);
    } catch {}
  }
  // A write before hydration would start it, and a failed hydration notifies this listener again.
  if (
    isClientSettingsHydrated() &&
    !getClientSettings()[prompt.setting] &&
    !prompt.clientSettingsWriteInFlight
  ) {
    prompt.clientSettingsWriteInFlight = true;
    void persistClientSettingsUpdate((current) => ({ ...current, [prompt.setting]: true }))
      .catch(() => undefined)
      .finally(() => {
        prompt.clientSettingsWriteInFlight = false;
      });
  }
  for (const { environmentId, generation, dismissed, canWriteSettings } of appAtomRegistry.get(
    starPromptServersAtom,
  )) {
    if (generation === null || dismissed?.[prompt.setting] !== false || !canWriteSettings) continue;
    if (prompt.stampedGenerations.get(environmentId) === generation) continue;
    prompt.stampedGenerations.set(environmentId, generation);
    void runAtomCommand(
      appAtomRegistry,
      serverEnvironment.updateSettings,
      { environmentId, input: { patch: { [prompt.setting]: true } } },
      { label: "dismiss GitHub star prompt", reportFailure: false, reportDefect: false },
    );
  }
  if (prompt.activeToastId !== null) {
    const id = prompt.activeToastId;
    prompt.activeToastId = null;
    toastManager.close(id);
  }
}

function dismiss(prompt: StarPrompt): void {
  prompt.dismissedThisSession = true;
  syncDismissal(prompt);
}

/** Keeps a dismissal from any tab, client, or server in sync with the others while the app runs. */
export function startGitHubStarPromptSync(): () => void {
  const sync = () => prompts.forEach(syncDismissal);
  const unsubscribes = [
    appAtomRegistry.subscribe(starPromptServersAtom, sync),
    subscribeClientSettings(sync),
    subscribeClientSettingsHydration(sync),
    ...prompts.map((prompt) => subscribeLocalStorageKey(prompt.dismissedKey, sync)),
  ];
  sync();
  return () => {
    for (const unsubscribe of unsubscribes) unsubscribe();
  };
}

// Every close path (buttons, swipe, Escape, cross-tab sync) runs `onClose`; `dismiss` is idempotent.
function showStarPrompt(prompt: StarPrompt, environmentId: EnvironmentId, m: M) {
  let closed = false;
  const close = () => toastManager.close(id);
  const openInBrowser = () => {
    close();
    void readLocalApi()
      ?.shell.openExternal(`https://github.com/${prompt.repository}`)
      .catch(() => undefined);
  };
  const starInPlace = async () => {
    toastManager.update(id, { actionProps: { children: m(msg("Starring…")), disabled: true } });
    if (await starRepository(prompt, environmentId)) {
      if (closed) return;
      if (prompt.activeToastId === id) prompt.activeToastId = null;
      // Thank them in place: a closing and opening toast would slide under the confetti.
      dismiss(prompt);
      toastManager.update(id, {
        type: "success",
        title: m(msg("Thanks for the star!")),
        description: m(prompt.thanks),
        timeout: 5_000,
        actionProps: undefined,
        data: {},
      });
      celebrate();
      return;
    }
    if (closed) return;
    // Browsers block new tabs once the click's activation expires; desktop opens through its bridge.
    if (window.desktopBridge || navigator.userActivation?.isActive !== false)
      return openInBrowser();
    toastManager.update(id, {
      actionProps: { children: m(msg("Open GitHub")), onClick: openInBrowser },
    });
  };
  const id = toastManager.add({
    title: m(prompt.title),
    description: m(msg("Give us a star on GitHub to let us know!")),
    timeout: 0,
    onClose: () => {
      closed = true;
      if (prompt.activeToastId === id) prompt.activeToastId = null;
      dismiss(prompt);
    },
    actionProps: { children: m(msg("Star on GitHub")), onClick: () => void starInPlace() },
    data: {
      actionLayout: "stacked-end",
      leadingIcon: <StarIcon aria-hidden className="size-4 text-warning-foreground" />,
      secondaryActionProps: { children: m(msg("Dismiss")), onClick: close },
      secondaryActionVariant: "ghost",
    },
  });
  prompt.activeToastId = id ?? null;
}

// One burst out of the toast. The library loads only here, and its canvas stops when done.
function celebrate() {
  void import("canvas-confetti")
    .then(({ default: confetti }) =>
      confetti({
        particleCount: 160,
        spread: 360,
        startVelocity: 38,
        gravity: 1.6,
        ticks: 140,
        origin: { x: 0.83, y: 0.15 },
        disableForReducedMotion: true,
      }),
    )
    .catch(() => undefined);
}

// Resolves after IDLE_MS without input while this window has focus.
function waitForIdle() {
  return new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Input inside another app or an embedded frame never reaches us; the next focus restarts.
        if (!document.hasFocus() || document.activeElement?.matches("iframe, webview")) return;
        for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, restart, true);
        resolve();
      }, IDLE_MS);
    };
    for (const type of ACTIVITY_EVENTS) {
      window.addEventListener(type, restart, { capture: true, passive: true });
    }
    restart();
  });
}

// The server's GitHub account stands in for the user's; it may not be theirs on a shared server.
const starInput = (prompt: StarPrompt, environmentId: EnvironmentId) => ({
  environmentId,
  input: {
    provider: SourceControlProviderKind.make("github"),
    host: "github.com",
    repository: prompt.repository,
  },
});

async function alreadyStarred(prompt: StarPrompt, environmentId: EnvironmentId) {
  const result = await runAtomCommand(
    appAtomRegistry,
    sourceControlEnvironment.checkStarred,
    starInput(prompt, environmentId),
    { label: "check GitHub star", reportFailure: false, reportDefect: false },
  );
  return result._tag === "Success" ? result.value : undefined;
}

async function starRepository(prompt: StarPrompt, environmentId: EnvironmentId) {
  const result = await runAtomCommand(
    appAtomRegistry,
    sourceControlEnvironment.star,
    starInput(prompt, environmentId),
    { label: "star on GitHub", reportFailure: false, reportDefect: false },
  );
  return result._tag === "Success" && result.value;
}

/** After five sends, offer one repository at a time once the user is idle. */
export async function recordPromptSent(environmentId: EnvironmentId): Promise<void> {
  if (promptCheckInFlight || hasActivePrompt() || prompts.every(isDismissedAnywhere)) return;
  try {
    const sent = (getLocalStorageItem(SENT_KEY, Schema.Number) ?? 0) + 1;
    setLocalStorageItem(SENT_KEY, sent, Schema.Number);
    if (sent <= PROMPTS_BEFORE_ASKING) return;
  } catch {
    // Storage that cannot be read or written cannot track prompt counts reliably, so never ask.
    return;
  }
  promptCheckInFlight = true;
  try {
    const canAsk = (prompt: StarPrompt) =>
      !isDismissedAnywhere(prompt) && !isWaitingForServerSettings();
    const hydrated = await ensureClientSettingsHydrated().then(
      () => true,
      () => false,
    );
    if (!hydrated) return;
    for (const prompt of prompts) {
      if (!canAsk(prompt)) continue;
      const starred = await alreadyStarred(prompt, environmentId);
      if (starred === undefined) continue;
      if (starred) {
        dismiss(prompt);
        continue;
      }
      await waitForIdle();
      // Another tab or server can dismiss while the check or the idle wait runs.
      const m = await getMessages();
      if (canAsk(prompt)) showStarPrompt(prompt, environmentId, m);
      return;
    }
  } finally {
    promptCheckInFlight = false;
  }
}
