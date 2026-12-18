# Repository Instructions for AI Coding Assistants

Follow [AGENTS.md](../AGENTS.md) in full.

## Mandatory Lucid Admin APP Synchronization

Whenever you add, modify, or rename any user-facing, premium, or configurable feature in Lucid:
1. Register the feature in `server/features.mjs` and `server/features.d.mts` first.
2. Enforce it on the server via `entitlements.enforce` / `entitlements.allowed` (`server/entitlements.mjs`).
3. Gate the client UI via `src/FeatureGate.tsx` supporting all 4 Lucid Admin states: `enabled`, `locked` (lock icon), `disabled` (`"This feature is currently unavailable."`), and `hidden` (omitted from UI), plus runtime clamping of cached local settings.
4. Keep `admin/remote.cjs`, `admin/builder.cjs`, and `admin/verify-build.cjs` updated if you add any `server/*.mjs` module, and run both desktop and Lucid Admin test suites.

## Lucid web version

Every Lucid update also ships the web version. Keep `src/webBridge.ts` in step with `desktop/preload.cjs`, hide desktop-only UI when `window.drift.platform === 'web'`, and run `npm.cmd run package:web` for each release. See the web section of [AGENTS.md](../AGENTS.md).
