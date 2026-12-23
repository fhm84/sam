# Code Structure Review — 2026-12-19 (Angular frontend)

Structure review of the Angular app (`ui/src/main/webui/src/app`: 119 TypeScript files,
about 12,000 lines, plus templates) and of [`ARCHITECTURE.md`](../../ui/src/main/webui/ARCHITECTURE.md)
against the code. The focus is on component structure and reuse: large components,
copied markup and logic, and the layer rules. Follows the
[Java review](code-structure-review-2026-12-java.md). Tick ⬜ → ✅ when done. Effort: S (< 1 h),
M (a few hours), L (a day).

**Verdict:** the layering (`core/api` → `shared` → `features`, lazy routes, `AREA_ROLES`
as the one place for roles, signals and control flow syntax) holds and needs no rework.
What's missing is small, reusable components: five pages each do several jobs, and
the same markup is copied from page to page. Reuse so far goes through base classes
(`BaseCrudList`, `BaseForm`, `DocumentHandler`). They share the TypeScript but not
the templates.

## Bugs

- ✅ **F1 The merge button keeps spinning after a failed merge** (S) — the app runs
  zoneless and `Persons` is `OnPush`, but `merging` is a plain field. When
  `mergeInto` fails, `persons.ts:109` sets `merging = false` and nothing redraws the
  view: the button stays disabled and loading until another signal changes. Found by
  reading the code, not reproduced. Make it a signal (see F9 for the general case).
  Done: reproduced by a spec that fails on the old code, `merging` is a signal. Its
  review found a race as well: a merge that finished after Cancel closed the next
  person's merge dialog. Each merge now only finishes the dialog it started in.

## Large components

- ✅ **F2 `sheet-detail` writes its panels twice** (M) — the compact (sidebar drawer)
  and the full layout each have their own copy of the Base data, Documents, Notes and
  Legal panels: `sheet-detail.html:166` and `:503`, about 130 identical lines. The
  template has 1,239 lines and the class 634. One component per panel
  (`app-sheet-base-data`, `app-sheet-documents`, `app-sheet-notes`,
  `app-sheet-legal`) used by both layouts. The parts table is already shared through an
  `ng-template` (`#partsTable`); make it a component as well.
  Done: `sheet-base-data`, `sheet-documents`, `sheet-notes`, `sheet-legal`,
  `sheet-coverage-voices` and `sheet-parts` (table, "only my parts" and the batch
  toolbar) under `features/sheets/`, all `OnPush`. The template is down to 451 lines,
  the class to 411; the page keeps loading, favourites and the dialogs, its dialog state
  now signals, and is `OnPush` too.
- ✅ **F3 `collection-sheets` holds a collection's whole editing workflow** (L) — 617 + 705
  lines, 5 dialogs, 15 subscriptions and about 11 sections separated by `// ──` comments
  (add sheet, add text block, edit, preview, attachment upload, AI setlist assistant,
  AI text drafting, items table). Each dialog becomes its own component with
  inputs and outputs. The items table stays in the parent.
  Done: `add-sheet-dialog` (search, "create another"; the table's lazy load is its only
  search on opening), `sheet-preview-dialog`, `collection-item-dialog` (new text block or
  edit, with a drafted text), `setlist-assistant-dialog`, all `OnPush` under
  `features/collections/`. The page keeps the items table, attachments, reordering and
  drafting: 312 + 262 lines, `OnPush`.
- ✅ **F4 `uploads`, `sheets` and `classification-dialog` too** (L) — `uploads` 598 + 528
  lines with 27 signals, `sheets` 556 + 526, `classification-dialog` 544 + 369. Split
  them along the same lines after F2 and F3 (the upload list vs. the sheet picker, the
  sheets table vs. its filters, the classification steps).
  Done so far (`uploads`): `sheet-target-dialog` picks a sheet and its parts for the upload
  target or to link a document; `document-split-view` is the document preview beside a form,
  used by it and by `classification-dialog` (one copy instead of two). The page is 239 + 185
  lines. `sheets`: the list is `sheet-table` or `sheet-cards` (one base, `SheetListView`:
  a page of sheets in, the user's choices out), plus `letter-filter` and
  `sheet-filter-panel`, all under `features/sheets/sheet-list/`. The page keeps the filter
  state, loading and the drawer and dialog; it is 418 + 198 lines. The table no longer loads
  the first page a second time. `classification-dialog`: one component per step
  (`sheet-step`, `person-field` for composer and arranger, `part-step` with the document type,
  `existing-parts-picker`), each with a `model()` of its step's value; whether the form is complete
  and the request it sends are plain functions in `classification-form.ts`. The dialog is
  203 + 83 lines.

## Copied markup

- ✅ **F5 Page header in 12 copies** (S) — the toolbar with `h1` title and subtitle is
  written out in `collections`, `ensembles`, `ensemble-detail-page`, `event-logs`,
  `instruments`, `members`, `my-parts-page`, `persons`, `shares-page`, `explore-page`,
  `sheets` and `uploads`. Seven of them add the same search field and six a "New"
  button. An
  `<app-page-header [title] [subtitle]>` with a slot for the actions, and an
  `<app-search-input (search)>` that debounces itself (`BaseCrudList` does it today).
  Done in nine pages (`my-parts-page` and `shares-page` have no toolbar, and
  `ensemble-detail-page` has a back button instead of a title). The output is
  `queryChange`: `search` is also a native DOM event.
- ✅ **F6 One confirm dialog per page** (S) — `<p-confirmdialog />` in 16 templates and
  `providers: [ConfirmationService]` in 17 components. Provide `ConfirmationService`
  once in `app.config.ts` and put one `<p-confirmdialog />` in the layout, as for
  `MessageService` and `<p-toast>`. Check the dialogs nested in a drawer (sheet detail
  in the sheets list) still open in front.
  Done. Since the dialog now outlives the page that asked, the layout closes a pending
  confirmation on navigation; otherwise its "Yes" ran in the destroyed page and did
  nothing.
- ✅ **F7 `DocumentHandler` is sheet code in `shared`** (S–M) — used only by
  `sheet-detail`, `sheet-form-page` and `instrumentation-documents`, and it uses
  `sheets.detail.*` translation keys. Move it to `features/sheets`. Better still, turn
  it into an `<app-document-list [basePath]>` component that also owns the
  drop zone and list markup the three templates repeat.
  Moved to `features/sheets` with F10. With F2 the sheet's documents panel is one
  component, `<app-sheet-documents [sheetId] [dropZone] [linkActions]>`, used by the
  sheet detail (both layouts) and the sheet's edit page; only it and
  `instrumentation-documents` (a part's list, with selection) extend `DocumentHandler`.

## Copied logic

- ✅ **F8 Person and instrument lookups in every form** (M):
  - The person autocomplete is written five times: `sheet-form`, `member-form`,
    `ensemble-memberships`, `classification-dialog`, and the merge dialog in `persons`.
    Only `ensemble-memberships` guards against an older, slower answer replacing the
    newer one. The others can show stale suggestions while typing.
  - "Load all instruments and add `instrumentLabel`" is done in six places
    (`member-form`, `ensemble-memberships`, `instrumentation-form`, `voice-option-form`,
    `voice-options`, `classification-dialog`), refetched every time a form opens.

  Add `<app-person-picker>` and `<app-instrument-select>` as `ControlValueAccessor`s
  in `shared/components`, with `switchMap` for the search. The instrument options can
  come from a small cached store in `core/` (`core/api` stays without caching). The
  sheet search (`collection-sheets`, `sheets`, `uploads`, `classification-dialog`) is a
  candidate for the same treatment.
  Done for persons and instruments; the sheet search is left as it is.
  - `InstrumentOptionsService` in `core/` loads the catalogue once per session, in pages
    of 500. Most forms asked for 1000 at once, which only librarians and admins may do; the
    sheets filter, which musicians also use, asked for 500 and would have missed any
    instrument past that. Saving or deleting an instrument, and a classification that
    creates one, refresh it.
  - `<app-instrument-select>` replaced the copied select in the part, voice option,
    membership and upload forms; the member form, voice options, the sheets filter and the
    classification dialog read the service.
  - `<app-person-picker>` is used by the sheet form, member form, merge dialog and
    classification dialog. `ensemble-memberships` has no person autocomplete: it lists
    persons without a member profile under its own search, which already guarded against
    older answers.

## Change detection

- ✅ **F9 OnPush in only part of the app, plain fields everywhere** (M) — no `zone.js`, so
  only signals, template events and `markForCheck` trigger a redraw. 24 components
  (mostly forms, the sheet detail and the layout) still use the default strategy and
  get redrawn on every tick. 71 plain fields change at runtime. A plain field set in
  an HTTP callback updates an `OnPush` view only by luck (F1). `BaseForm.saving` is such a
  field: today it works only because the forms aren't `OnPush`. Move state that
  changes in callbacks to signals (`saving`, `dialogVisible`, `editingItem` in the base
  classes first), then make `OnPush` the rule and add the ESLint rule
  `@angular-eslint/prefer-on-push-component-change-detection`.
  - **Bug, same as F1:** dialogs inside `OnPush` pages keep their Save or Upload button
    disabled and spinning after a failed request, because a plain flag is reset only in
    the error callback. Found in the review of the F1 fix:
    - `collection-sheets.ts`: `saving` (add sheet, add text block, edit) and
      `uploadingAttachment`, under the `OnPush` collection detail page;
    - `ensemble-memberships.ts` and `voice-options.ts`: `saving`, under the `OnPush`
      ensemble detail page.

    Fix them with the splits in F3 and F4. ✅ Fixed in F3: the three flags are signals in
    the new dialogs and in both ensemble components (now `OnPush`); specs make a request
    fail late and check that the button works again.

  Done: the last 20 components (forms, sheet pages, layout) are `OnPush` and ESLint rejects
  `ChangeDetectionStrategy.Eager`. Every field a template reads and the class changes is a
  signal, in the base classes too (`BaseForm.saving`; `BaseCrudList`'s dialog and paging state).
  A reactive form isn't a signal, so `BaseForm` marks its view on `form.events`: without it, the
  sheet page's Save button in the toolbar kept its old state when a value was set in a callback.
  Specs cover both.

## Layer rules

- ✅ **F10 The rules in `ARCHITECTURE.md` are broken in three places** (S):
  - `sheets/sheet-form.ts:19` imports `PersonForm` from `features/persons` ("never import
    from another feature"). Move `PersonForm` to `shared/components`, or ask the person
    picker (F8) to offer "create new".
  - `shared/base/document-handler.ts` and `shared/share-dialog/share-dialog.ts` inject
    `core/api` services ("no dependencies on `core/api`"). F7 fixes the first. For the
    second, either pass the calls in, or relax the rule to "shared components may use
    `core/api`, never `features/`". The rule is stricter than needed.

  Then enforce whatever stays, e.g. with `eslint-plugin-boundaries` or
  `no-restricted-imports` patterns, like `ArchitectureTest` does for the server.
  Done. `PersonForm` moved to `shared/components/person-form`, `DocumentHandler` to
  `features/sheets`, and the `shared/` rule now reads "may use `core/`, including
  `core/api/`; never `features/`". `scripts/check-layers.mjs` runs in `npm run lint`
  (no new dependency): a feature importing another feature, `shared/` importing a feature,
  or `core/` importing a feature or `shared/components` fails it.

## Smaller items

- ✅ **F11 Placeholders filled in by hand** (S) — `TranslationService.t(key)` takes no
  parameters, so 30 calls do `.replace('{name}', …)`. Some use `.replace`, which only
  replaces the first match, others `.replaceAll`. Add `t(key, params)` (and
  `| translate: params`).
  Done: all 31 calls pass their values. Placeholders are `{name}` throughout (seven texts had
  `{{name}}`), filled in one pass, so a value with `{…}` or `$&` in it shows as it is.
  `check-i18n.mjs` rejects `{{…}}` and placeholders filled by hand.
- ✅ **F12 Two input/output styles** (S) — 29 `@Input()` / `@Output()` decorators next to 20
  `input()` / `output()` / `model()` signals. Migrate with the Angular schematic
  (`ng generate @angular/core:signal-input-migration`, `…:output-migration`), which
  also helps F9.
  Done: both schematics (31 inputs, 11 outputs); ESLint's `prefer-signals` (inputs) and
  `prefer-output-emitter-ref` keep it that way. Specs set inputs with
  `fixture.componentRef.setInput`, which also runs `ngOnChanges` as the app does. The one
  input the component wrote to, `sheet-detail`'s `autoEnrich`, keeps its once-only prompt
  in a private flag.

## Accessibility

- ✅ **F13 Keyboard and screen reader gaps flagged by ESLint** (M) — all 53 lint warnings
  (`npm run lint`, also shown as annotations on PRs) are accessibility rules, in 16
  templates. About 30 are real:
  - Clickable cards are `div (click)`: sheet, ensemble, explore and collection cards can't
    be reached or opened with the keyboard.
  - Pseudo-links without `href` (`<a (click)>`, `<span (click)>`): "Recompute coverage",
    "Clear filters", "Show more" on text blocks, collection names. Tab skips them. Use
    buttons, or real links (`routerLink`, which also opens in a new tab).
  - Filter labels aren't tied to their select (`for` + `inputId`): genre, type, event
    type, transposition, share expiry, relink type.
  - Icon-only buttons without a name: the colour swatches in the collection form, the
    "×" on member instrument chips. Add `aria-label`.

  False positives: a `<label>` wrapping `p-checkbox` works (tell the rule through its
  `controlComponents` option), and the mobile menu's backdrop isn't meant to be focusable
  (disable the rule on that line with the reason). Then run ESLint with
  `--max-warnings 0` so new warnings fail CI.

  One dedicated PR **after F2–F4**: the splits move most of these templates, so fixing
  them earlier would mean doing it twice. Until then, new components don't add new
  warnings. Check each fix with Tab, Enter and Space in the browser.

  Done: the four rules are errors and ESLint runs with `--max-warnings 0`. Explore cards
  are buttons. Sheet and ensemble cards hold buttons of their own, so their title is the
  button and a click elsewhere on the card stays the mouse's way in (`.plain-button`).
  Collection names are `routerLink`s; the other pseudo-links are `.link-button`s. Drop
  zones and the menu's group toggle take Enter and Space. Beyond the lint findings: about 60
  icon-only buttons were named only by their tooltip, which a screen reader doesn't read; they
  now carry `ariaLabel` as well, like the row-action kebab, the split-button arrows, the
  view-mode toggles and the breadcrumb's home link. The close button of Optimus dialogs
  and drawers, the fold button of panels and the remove button of chips had no name either;
  `core/optimus-pass-through.ts` names them everywhere. The person picker names its suggestions button.

## Not recommended

- **A generic "CRUD page" component wrapping `p-table`.** The column and body templates
  differ per page. A wrapper ends up forwarding all of `p-table`'s templates and inputs.
  F5, F6 and F8 give most of the gain with small pieces. `BaseCrudList` can stay for the
  list state, or become a function returning signals (`createCrudList(api, …)`) once F9
  is done. Not urgent.

## Order

1. F1, F6 (small, F1 is a bug).
2. F5, F8: the shared pieces the splits below will use.
3. F2, then F3, then F4.
4. F9 alongside the splits: each new component starts `OnPush` with signal inputs (F12).
5. F7, F10, F11 whenever the files are touched anyway.
6. F13 after the splits, as its own PR.

## Outlook: customisable dashboards

Small, self-contained components are also what a configurable home page needs. The
planned [home dashboard](../plans/home-dashboard.md) (#193) and the
[archive dashboard](../roadmap.md#archive-dashboard--idea) idea are lists of cards (KPI
row, activity feed, next concert, most-missing voices, one voice away). The
[Explore view](../features/search-discovery.md#explore-view) already shows its shelves as
separate blocks. If each card is a component that loads its own data, the dashboard
only arranges them, and letting users choose and arrange cards becomes a small step.

What that needs beyond the component split:

- **Self-contained widgets.** Each card gets at most a few inputs (an ensemble ID),
  loads its own data, and shows its own loading, empty and error states. It doesn't
  read state from the page around it.
- **A widget registry.** One list per widget: ID, title key, which roles see it
  (`AREA_ROLES` / `MyAccessService`, as the menu does), default size, and a
  lazily loaded component (`loadComponent`, rendered with `NgComponentOutlet`).
- **A default layout per role.** A musician sees "my parts" and the next concert, a
  librarian the inbox counts. That is the whole first version: fixed layouts, no
  editing.
- **Per-user layouts, later.** Show, hide and reorder cards (drag and drop with the CDK).
  The other UI preferences (theme, layout, language) live in `localStorage`. A
  dashboard layout should roam between phone and laptop, so it belongs on the server
  (a small `user_preference` table or a JSON column keyed by user ID), with the default
  layout as the fallback when a widget has been removed or the role changed.
- **Authorisation stays on the server.** Hiding a widget is cosmetic, like the menu. Every
  widget endpoint checks the caller as any other read does (ADR-0021).

Suggestion: build #193 from self-contained widget components with a fixed layout per
role, so the registry exists from the start. Decide on user-editable layouts once the
band has used the fixed version for a while. That needs a roadmap entry of its own.
