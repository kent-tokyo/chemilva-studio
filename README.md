# Chemilva Studio

**English** | [日本語](README_ja.md) | [简体中文](README_zh.md)

A browser app for chemical product safety work, built on the [Chemilva](https://github.com/kent-tokyo/chemilva) engine. Data stays in your browser. It does not certify legal compliance.

Version 0.1.0 (Phase 01): projects, backup and restore, language switching and an engine check. Substance search, formulations and documents come in later phases ([plan](docs/plan.md), Japanese).

## Run it

Needs Node 22.13 or later (see `.nvmrc`) and npm 10.

```sh
npm ci
npm run dev                      # http://localhost:5173
```

## Check it

```sh
npm run lint
npm run typecheck
npm test                         # unit tests and the contract test on the real WASM
npm run build
npx playwright install chromium  # first time only
npm run test:e2e
```

## Use it

1. **Projects**: create a project with **New project**, or try the sample. Sample data is stored apart from yours.
2. **Switch**: use the selector at the top of the sidebar, or press ⌘K / Ctrl+K.
3. **Settings**: choose English, 日本語 or 简体中文.
4. **Back up**: **Settings → Download backup**. To restore, choose the file; it is checked first and added as new projects.
5. **Engine**: **Settings → Run engine check** looks up CAS 71-43-2 with the bundled WASM.

Clearing the browser's site data deletes your projects. Keep a backup.

## Layout

`src/features` screens, `src/lib/engine` WASM in a Web Worker, `src/lib/db` IndexedDB (Dexie), `src/lib/io` backup format, `src/i18n` dictionaries, `src/components/ui` shadcn/ui.
