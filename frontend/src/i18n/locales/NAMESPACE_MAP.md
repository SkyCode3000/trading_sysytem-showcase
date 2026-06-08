# i18n Namespace Map

This map keeps the flat `en.ts` / `ru.ts` catalog reviewable while the app still relies on a single `TranslationKey` union from `en.ts`.

## Current Shape

| Namespace | Surface | Split Readiness |
| --- | --- | --- |
| `common` | Shared verbs, states, small labels | Keep flat; used across almost every surface. |
| `boot`, `fallback` | App boot and lazy workspace fallback | Keep flat; small and stable. |
| `landing` | Marketing landing page | Candidate for the first namespace split after generated key typing is introduced. |
| `editor`, `chart`, `report` | Studio/editor/chart/report workflow | Split only when the Studio bundle gets a typed namespace loader. |
| `settings` | Settings modal, Telegram, admin-facing settings | Candidate for split by settings tab after key-codegen exists. |
| `telegram`, `notifications` | Delivery and Telegram control surfaces | Keep near `settings` until the settings namespace is split. |
| `aiChat` | Assistant panel, composer, review states | Candidate for isolated namespace because the feature is already folder-scoped. |
| `scan` | Grid Optimizer and scan history | Candidate for split together with optimizer UI modules. |
| `strategyHub`, `passport`, `strategyControl` | Strategy hub, certification, live control | Split as one strategy namespace to avoid cross-file churn. |
| `bots`, `botBuilder` | Bot monitor and bot creation | Split after bot workspace strings are fully audited. |
| `admin`, `database`, `resources`, `roles`, `users`, `invites`, `audit` | Admin workspace | Split only with an admin namespace barrel to preserve permission-sensitive review. |
| `imports`, `collector`, `tradingView` | TradingView library/import workflows | Candidate for a TradingView/imports namespace. |
| `auth` | Auth screens and account flows | Small enough to keep flat for now. |

## Split Decision

Do not split locale files manually yet. The current import pattern gives strong compile-time coverage because `ru.ts` satisfies `Messages` from `en.ts`. A safe split needs one of these first:

- generated `TranslationKey` from all namespace files;
- a typed namespace barrel that preserves `getMessage(language, key)`;
- a lightweight CI check that compares namespace files before build.

Until then, keep product strings flat, use `pnpm run i18n:check` before large locale edits, and update this map when a namespace grows or moves.
