# Local Takomi releases

The `release/` directory holds locally built installers and APKs. Each local build reserves a
unique attempt under the hidden, gitignored `release/.local-build/` area. It creates
`release/local-<UTC-date>.<build-number>/` only after a target finishes with a nonempty installer
or APK, so retrying never overwrites a working build. Upload selected files to the
[Takomi Code releases](https://github.com/JStaRFilms/Takomi-Code/releases).

## Current release notes

### Takomi Code 0.1.0 preview 1

[Download this preview](https://github.com/JStaRFilms/Takomi-Code/releases/tag/takomi-v0.1.0-preview.1).
Built from commit `23c210b12f72330d9be8b98393b0c4c8b5e536de`. The release tag points to that
build commit; publishing instructions were added afterward.

- `Takomi-Code-0.0.42-x64.exe`: Windows x64 installer with the Pi/Takomi provider and the upstream
  changes included in the audited merge.
- `Takomi-Code-Preview-1.2.1-23c210b1.apk`: standalone Android arm64 preview with the Takomi launch splash.

This is a sideloading preview, not a store release. The Android APK is debug-signed and uses
`com.t3tools.t3code.preview`, which can conflict with another app using that package ID. The
Windows installer is unsigned and its packaged WSL backend is unavailable. Neither app has had a
live install smoke test. No desktop auto-update metadata ships with this preview; install later
builds manually.

## Before building

1. Make sure the checkout contains exactly the code you want to ship:

   ```powershell
   git status --short
   ```

   Uncommitted tracked changes are included. The Android filename ends in `-dirty` when they
   exist; the desktop installer does not mark dirty source, so check Git status yourself.

2. Compare this checkout with both the Takomi fork and upstream T3 Code:

   ```powershell
   vp run dist:local:status
   ```

   This only fetches and reports status. It never merges or resets. Do not update from upstream
   immediately before a release unless you are prepared to resolve and retest Takomi-specific
   behavior.

3. Check the application versions. Local preview builds add a unique date and build number
   automatically; do not bump the source version just to avoid overwriting an earlier attempt.

   - **Desktop:** for a new public base version, update `apps/desktop/package.json` and align the
     corresponding release packages by running:

     ```powershell
     node scripts/update-release-package-versions.ts 1.2.4
     ```

     Replace `1.2.4` with the intended version. Do not reuse a published version for a materially
     different public build.

   - **Mobile:** local previews use `version` from `apps/mobile/app.config.ts` in their filename.
     GitHub stable releases stage the explicit workflow `X.Y.Z` version and its derived Android
     code only in the disposable runner checkout. Do not bump source mobile `2.4.1`, Android
     code `3`, or the iOS build number just to publish a GitHub APK. EAS continues to own its
     separate remote build numbers through `apps/mobile/eas.json`.

4. Review public configuration in the repository-root `.env` or `.env.local` when the build needs
   T3 Connect, Clerk, or relay configuration. Never commit secrets.

Current source versions follow the incoming upstream source: desktop/server `0.1.13` and mobile
`2.4.1`. These defaults are not the public stable release version. Published `0.1.2` history and
assets are unchanged; this source merge builds no replacement artifacts. Choose a new, unused
stable version above the installed release when publishing. Dated local previews remain feedless.

## Build both applications

From the repository root on Windows:

```powershell
vp run dist:local
```

This prints a unique output directory and produces:

- `release/local-<UTC-date>.<build-number>/Takomi-Code-<desktop-version>-preview.<UTC-date>.<build-number>-x64.exe`
- `release/local-<UTC-date>.<build-number>/Takomi-Code-Preview-<mobile-version>-<sha>-<UTC-date>.<build-number>[-dirty].apk`

The desktop version follows upstream's dated preview format, using a local timestamp as the
numeric build number. It is embedded in the installer; the source package versions do not change.
Local previews have no auto-update feed. A new attempt, even in the same millisecond, reserves a
new build number before building. Keep published versions and update metadata on the normal
release workflow; do not treat these preview files as stable update assets. If you build desktop
and Android separately, each command gets a different output directory; run `vp run dist:local`
when you need both files from the same attempt.

Only completed installers and APKs go into the visible output directory. If desktop succeeds but
Android fails, the desktop installer stays available there. A failed target leaves no partial
installable or empty visible directory. The script removes this attempt's staged files on success
or a handled failure, but never removes older releases. Small hidden `.reserved` files keep build
numbers unique after failed attempts. A forcibly terminated process can leave staged files under
`release/.local-build/`.

Build diagnostics stay in the terminal; the script does not save log files. If you redirect output
or save a troubleshooting report, put it under one hidden `release/.logs/` directory instead of
adding loose files to `release/`. `--dry-run` prints the plan without creating files or directories.

## Build one application

Desktop only:

```powershell
vp run dist:local:desktop
```

Android only:

```powershell
vp run dist:local:android
```

The Android build requires Java and the Android SDK (`ANDROID_HOME` or
`%LOCALAPPDATA%\Android\Sdk`). It uses the managed worktree `C:\takomi-local-build` and the
`C:\tp` pnpm virtual store. The script **resets and cleans that worktree**, then copies tracked
files and root `.env` files from this checkout. Before running it, inspect both
`git status --short` here and `git -C C:\takomi-local-build status --short` if that worktree
exists. Back up any work in the managed worktree first; a dirty build worktree is not safe to
reuse without deciding what to discard. The output is a standalone arm64 preview APK, signed
with the generated debug key for direct installation. It does not require Metro.

### Android build failures on Windows

An earlier `2.0.0` preview APK used a one-off build at `C:\b` after CMake object-path failures.
That artifact is historical evidence, not proof that the current workflow succeeds. The repository
now carries native source-path patches, including gesture-handler shadow-node path shortening,
and an Expo Widgets patch. `scripts/local-build.ts` still uses `C:\takomi-local-build`.
No fresh Android build was run during this merge. Verify the maintained workflow from committed
source before describing a new APK as reproducible.

If Gradle reports `File path too long`, `Filename longer than 260 characters`, or an object-file
path under a React Native native module, check that the generated source and CMake build paths
are short. The `C:\tp` virtual store shortens dependency paths, but does not shorten the worktree
part of `C:\takomi-local-build\apps\mobile\android\...`. Moving only the APK output or raising
`CMAKE_OBJECT_PATH_MAX` does not make Windows accept an already overlong object path. Stop and
fix the build at a shorter checkout path; don't patch installed dependencies in the main checkout
and don't report a successful release until the fix can be repeated from clean source.

If Gradle cannot clean a generated directory because a daemon has it open, stop the daemon from
the managed worktree, then retry only after checking what the script will reset:

```powershell
& C:\takomi-local-build\apps\mobile\android\gradlew.bat --stop
```

Do not kill Java or Gradle by broad process matching. Once the build succeeds, check that the APK
exists at the filename printed by `[local-build]` and verify its signature with the Android SDK's
`apksigner verify --verbose --print-certs <path-to-apk>`. A successful Gradle exit without a copied
APK is not a finished build; neither a debug signature nor an APK file proves the app runs on a
device.

## Windows desktop build troubleshooting

The desktop build verifies the packaged server from an isolated temporary directory. If the build
reports that a user-level directory such as `C:\Users\<username>\node_modules` is visible from the
probe directory, use a temporary directory outside the user profile and rerun the build in the
same PowerShell session:

```powershell
New-Item -ItemType Directory -Force C:\t3code-tmp | Out-Null
$env:TEMP = "C:\t3code-tmp"
$env:TMP = "C:\t3code-tmp"
$env:TMPDIR = "C:\t3code-tmp"
vp run dist:local:desktop
```

This can happen even when the command is launched from T3 Code and the working directory is the
repository. Windows chooses the probe location from the temporary-directory environment variables,
not from the terminal's working directory. The variables above affect only the current PowerShell
session.

The warning about a missing WSL `node-pty` prebuild does not fail the build, but the packaged WSL
backend will remain unavailable until a Linux `pty.node` is bundled.

## Publish a local preview

Use a distinct `takomi-v...` tag. The inherited upstream release workflow listens for `v*.*.*`
tags; a fork-specific tag avoids starting its store and registry publishing jobs. GitHub Actions
is not needed to upload local builds.

1. Build from committed source and run the checks below. Note the full build commit and confirm
   that the APK filename contains its short SHA, with no `-dirty` suffix. Install each artifact on
   a test device if you intend to call the release tested. Do not publish a dirty build.
2. Update the current release notes above with the new tag, files, build commit, and limitations.
   Commit the guide and push the branch. The tag should still point to the commit that produced the
   binaries, not to a later documentation-only commit.
3. Authenticate with `gh auth login`. Check that the tag and release do not already exist. From
   the repository root in PowerShell, replace the tag, commit, title, and file names below with
   those of your build:

   ```powershell
   $tag = "takomi-v0.1.0-preview.1"
   $buildCommit = "23c210b12f72330d9be8b98393b0c4c8b5e536de"
   $notes = [regex]::Match((Get-Content release/README.md -Raw), '(?ms)^## Current release notes\r?\n.*?(?=^## Before building)').Value.Trim()
   if (-not $notes) { throw "Missing current release notes" }
   $buildDir = "release/local-<date>.<build-number>" # use the path printed by the build
   $desktop = (Get-ChildItem "$buildDir/Takomi-Code-*-x64.exe").FullName
   $android = (Get-ChildItem "$buildDir/Takomi-Code-Preview-*.apk").FullName
   if (-not $desktop -or -not $android) { throw "Missing local build artifact" }
   gh release create $tag `
     $desktop `
     $android `
     --repo JStaRFilms/Takomi-Code --target $buildCommit `
     --title "Takomi Code 0.1.0 preview 1" --notes $notes --prerelease --draft
   ```

4. Inspect the draft release, check both uploaded asset sizes against the local files, and then
   publish it with `gh release edit $tag --repo JStaRFilms/Takomi-Code --draft=false`. Link to the
   tag-specific release page from the website. Prereleases do not appear at `/releases/latest`.

Only upload the two installables. Local previews do not publish update metadata.

## Stable Android GitHub releases

Use the deliberate fork workflow in
[the release operations guide](../docs/operations/takomi-release.md), not the local preview upload
procedure above. Every numbered stable release must include a verified arm64 APK named
`Takomi-Code-X.Y.Z-android-arm64-v8a.apk` and cover it in `SHA256SUMS` before publication.
The APK is not an Android npm package and needs no Expo or Play Store account. It embeds JavaScript
and disables OTA for this build path. Store submission and EAS/OTA distribution remain separate.

Stable builds use the production package `com.jstarstudios.takomicode` and a dedicated, long-lived
release key. Current debug previews use `com.jstarstudios.takomicode.preview`, so they can stay
installed beside production with separate storage. Verify production pairing and settings before
removing any preview. Historical previews may use yet another package ID. None should be treated
as an in-place production upgrade. Later production APKs must retain the same package and key.

Prepare and test encrypted key backups before the first release. Privately provision
`TAKOMI_ANDROID_KEYSTORE_BASE64`, `TAKOMI_ANDROID_KEYSTORE_PASSWORD`, `TAKOMI_ANDROID_KEY_ALIAS`, and
`TAKOMI_ANDROID_KEY_PASSWORD` only after authorization. Losing the key prevents upgrades for
existing installs. The workflow decodes it only in runner temp storage, keeps credentials away from
Expo/Gradle/bundling, and never uploads the key. Build-only runs remain debug-signed previews and
receive no stable secrets.

Stable version codes use `1 + major * 1000000 + minor * 1000 + patch`; `0.1.2` maps to `1003`.
Minor and patch must be below 1000 and the code must not exceed 2100000000. Source `2.4.1` is not
the GitHub release version and remains unchanged. Preview codes do not promise stable upgrade
ordering. Android requires user confirmation to install the downloaded APK. In-app APK notification
work is separate from release packaging.

The first Linux release build, signature verification with real credentials, and device installation
have not yet been run. Do not describe a new APK as device-tested based on helper unit tests.

## Verification

Before sharing an artifact, run the focused checks relevant to the changes. At minimum:

```powershell
vp run --filter t3 typecheck
vp run --filter @t3tools/web typecheck
vp run --filter @t3tools/mobile typecheck
```

Install and open the APK or desktop installer on a test device before treating it as a release.
