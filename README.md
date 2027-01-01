# Chemilva Studio

[![Version](https://img.shields.io/github/package-json/v/kent-tokyo/chemilva-studio?label=version)](package.json)
[![CI](https://github.com/kent-tokyo/chemilva-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kent-tokyo/chemilva-studio/actions/workflows/ci.yml?query=branch%3Amain)

**English** | [日本語](README_ja.md) | [简体中文](README_zh.md)

A browser app for chemical product safety work, built on the [Chemilva](https://github.com/kent-tokyo/chemilva) engine. Data stays in your browser. It does not certify legal compliance.

Version 1.14.0: scanned PDFs read with mojifolia; Chemilva 0.13.0; where a line of a received PDF stands on its page; the composition section of a received SDS read line by line by the engine; container stock with a history of movements, work records that open the SDS; works offline after the first visit (installable); tariff candidates for Japanese import and export (chapters 28, 29, 38), US 49 CFR and Japanese road transport checks with SDS section 14 comparison, kept as review reports; comparison of two editions of a regulation list, traced to the products, SDS and labels it reaches; customer and in-house lists checked apart from the legal results; GHS labels from an SDS version (layout in mm, SVG, PDF, A4 sheets, QR and barcode); custom masters you define yourself; received SDS and ingredient tables (PDF, DOCX, XLSX, SDS JSON) with the original kept, confirmation against it, comparison with the earlier version and adoption into a material draft; custom fields and names per language on suppliers, materials, products and substances; SDS drafts with 16 sections from an issued product version, consistency checks, JSON and MHLW exchange formats, A4 print to PDF, comparison of up to two plans against a product version, GHS classification support from your own datasets, and substance search, checks against Japanese regulation lists, batch checks, and versioned suppliers, materials and products. Composition totals per substance come from the engine, and are used for comparison and SDS drafts of products made of materials. Later functions come in later phases ([plan](docs/plan.md), Japanese).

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
2. **Substances**: search a CAS number (e.g. `71-43-2`) or an exact listed name, then **Register** it in the project.
3. **Regulations**: check one substance on a basis date; open a row for sources and data version.
4. **Batch check**: choose a file or paste cells, map the CAS column, **Run check**, download CSV or Excel. Limits: 5 MB, 10,000 rows.
5. **Switch**: use the selector at the top of the sidebar, or press ⌘K / Ctrl+K.
6. **Settings**: choose English, 日本語 or 简体中文.
7. **Back up**: **Settings → Download backup**. To restore, choose the file; it is checked first and added as new projects.
8. **Engine**: **Settings → Run engine check** looks up CAS 71-43-2 with the bundled WASM.

**Formulations**: under **Materials** or **Products**, create a record and add lines, or paste rows such as `108-88-3\t70` or `M-001\t60-70\t%\tmass\tSDS p.3`. **Issue this version** freezes it. After revising a material, **Where used** drafts a switch for each product.

**Custom fields and names**: on a master list, **Custom fields** adds fields named in English, Japanese or Chinese. In a record, **Names in other languages** sets the name shown in each UI or document language.

**Custom masters**: under **Custom masters → New custom master**, define a master such as departments or storage places with your own text, number and date fields. **Edit** on a material or product then offers one record from each master. Records can be imported and exported as CSV or Excel; known codes are updated. A saved field can be renamed or hidden, not deleted.

**Compare**: on a product with an issued version, **Compare formulations** starts plan A or B. Import GHS data under **GHS data**, confirm a record for each substance, then adopt a plan as a new version.

**Received documents**: register a file from a supplier. The composition section is read by the engine (Japanese, English, Chinese, Korean); lines it cannot read are listed until you take them over by hand or mark them as not a component, and a withheld or “balance” amount is never filled in. Where no section is found, lines with a CAS number are offered. For a PDF, pressing a line’s place shows the page with that place marked. Take over what was found (or type it). “Below 1 %”, “1 % or more” and ppm are read as ranges and percent, with the original text kept beside them; where a line leaves the amount open (several CAS numbers, two numbers) you enter it, press **I checked these against the original**, choose the differences from the earlier version and adopt them into a draft of the material. Files are read in the browser and sent nowhere. PDF and DOCX originals are shown by [fumi](https://github.com/kent-tokyo/fumi).

**Labels**: under **Labels**, pick an SDS version and a size. Drag the parts or move them with the arrow keys, fix what **Checks** reports, then download the SVG or **Print / PDF** (one label or an A4 sheet). A revised SDS never changes an existing label.

**Regulation changes**: under **Regulation datasets**, import an earlier and a later registry snapshot (JSON), then **Compare and trace impact**. **Impact** shows each product once with every route, keeps your memo and handling history, and exports CSV. A difference between lists is not called an amendment until you record the publisher's page.

**Lists that are not bundled** (such as China's Catalogue of Hazardous Chemicals): create the snapshot yourself with the [engine's importer](https://github.com/kent-tokyo/chemilva/blob/master/docs/reference/international-regulatory-sources.md), then select all its files at once under **Regulation datasets**. Substance search and batch check of that project then use the dataset retrieved most recently. Check the publisher's terms before use; Studio does not include the list.

**Discontinuation**: the “Where used” tab of a material lists every product and material its loss would reach through current formulations, with their issued SDS, labels and the stock left, as CSV too.

**Trade secrets and phrases**: on a Japanese SDS a component can be notified under a substitute name once you state that the conditions are met; the content is shown in steps of 10 %, the original is kept with the version, and issue is refused while the identity is still written anywhere. Section text can be saved as your own phrases and inserted again.

**United States and China**: a US SDS can withhold a trade secret using the concentration ranges of 29 CFR 1910.1200(i); a China SDS written in another language shows that a Chinese version is required.

**Published H and P wording**: in section 2 of an English or Japanese SDS, enter codes such as `H225 P210` and the published wording is inserted. Codes without a published text and blanks still to be completed are named. Engine: Chemilva 0.13.0.

**PRTR handled amount**: the PRTR record of a site and fiscal year shows the handled amount per listed substance, calculated by the engine from the issue records and formulations. Missing densities, conversion factors and unknown composition are named, not assumed.

**Scanned documents**: a received PDF with no text (up to 20 pages) can be recognised in the browser (Japanese, Simplified Chinese, English). Recognised rows are marked and are never taken over in bulk.

**SDS to revise**: the SDS list names issued SDS whose product has a newer formulation or that a list change reaches, and makes their drafts together with the reason written out; each is checked and issued by hand.

**Customer lists**: under **Customer lists**, import a table of CAS, type (prohibited, report, threshold), threshold, unit and period for one customer, then check the products against that customer. A threshold is judged against the engine's total as within, over, or check by hand; a threshold such as `<0.1` or `≤0.1` says which side is accepted. Products with a part that is not disclosed or not listed are named apart, so that a missing row is not read as clear.

**SDS**: under **SDS → New SDS**, pick an issued product version, jurisdiction and language. Fill each section, add sources, and fix what **Checks** reports; then **Issue this version**. **Print / save as PDF** uses the browser print window (page numbers need Chrome or Edge 131+). Studio checks consistency only, not legal compliance.

**Trade and transport**: under **Trade**, search Japan's tariff or export schedule (chapters 28, 29 and 38 only), compare codes and keep one with your reason. Under **Transport**, look up UN numbers, check a highway load and SDS section 14 against US 49 CFR, or check a Japanese road load of Fire Service Act dangerous goods. Kept answers are printable reports; none is a ruling or a permission to carry.

Clearing the browser's site data deletes your projects. Keep a backup.

**Inventory and work**: under **Inventory**, add storage locations and containers of an issued product version, then record receipts, issues, moves and stocktakes; type or scan a container number to open its SDS. Under **Work and safety**, record a task, its measures and the result of your own assessment method. Studio runs no method and never judges work safe.

**Content surveys and PRTR**: under **Content surveys**, pick issued product versions and CAS numbers and make a customer file (CSV) holding only the columns you tick; hidden materials are never named. It is a general table, not chemSHERPA. Under **PRTR records**, open a site and fiscal year to see what was issued, enter handled, released and transferred amounts, and export the table with its evidence. Studio does not calculate those amounts or submit anything.

**Offline**: after **Settings** shows **Ready to work offline**, the app starts with no network. A new version is applied only when you press **Update**. After another tab saves, a tab left open stops saving until reloaded.

## Deploy

The app is static. For Cloudflare Workers: `npm run build && npx wrangler@4.177.0 deploy`, which also attaches `studio.chemilva.com`. Data is stored per origin, so publish on the final domain from the start: projects do not follow to another address. See [deployment and recovery](docs/deploy.md) and the [release check](docs/release-check.md) before publishing.

## Layout

`src/features` screens, `src/lib/engine` WASM in a Web Worker, `src/lib/db` IndexedDB (Dexie), `src/lib/io` backup format, `src/i18n` dictionaries, `src/components/ui` shadcn/ui.

## License

MIT OR Apache-2.0, at your option: see [LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE) and [NOTICE](NOTICE). The bundled engine includes public data with its own terms: see Chemilva's [third-party notices](https://github.com/kent-tokyo/chemilva/blob/master/THIRD_PARTY_NOTICES.md).
