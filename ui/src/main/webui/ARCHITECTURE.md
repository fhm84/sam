# UI Module Architecture

Angular 22 + Optimus UI 2 (community MIT-licensed continuation of PrimeNG v21) frontend for SAM (Sheet music Archiving & Management). Exact versions: `package.json`.

## Tech Stack

| Concern        | Choice                                  |
| -------------- | --------------------------------------- |
| Framework      | Angular 22 (standalone components)      |
| UI Library     | Optimus UI 2 with Aura theme            |
| Styling        | SCSS + CSS custom properties, Tailwind CSS 3 utilities |
| Build          | Angular CLI / `@angular/build`          |
| Test           | Vitest; Playwright for the user guide's walks (`e2e/`, see `docs/user-guide/README.md`) |
| Serving        | Quarkus Quinoa (dev & prod)             |
| API Proxy      | `proxy.conf.json` -> `localhost:8080`   |

## Directory Structure

```
src/app/
├── core/                        # Singleton services (provided in root)
│   ├── api/                     # Pure HTTP wrappers — 1:1 with backend resources
│   │   ├── index.ts             # Barrel export
│   │   ├── sheets-api.service.ts
│   │   ├── instrumentations-api.service.ts
│   │   ├── documents-api.service.ts
│   │   ├── members-api.service.ts
│   │   ├── persons-api.service.ts
│   │   ├── instruments-api.service.ts
│   │   ├── ensembles-api.service.ts
│   │   ├── collections-api.service.ts
│   │   └── …                    # one per resource, see "API Surface"
│   ├── auth/                    # Login config, guards (auth, role, music), AuthService, MyAccessService
│   ├── branding.service.ts      # The band's name + logo (public, fetched once)
│   ├── instrument-options.service.ts # The instrument catalogue, loaded once and shared
│   ├── theme.service.ts         # Dark mode toggle + persistence
│   └── translation.service.ts   # Runtime i18n (EN/DE)
│
├── shared/                      # Reusable UI components, pipes, utils
│   ├── base/                    # Base classes for list pages and forms
│   ├── components/              # Page building blocks and form fields
│   ├── directives/              # Keyboard and overflow helpers
│   ├── pipes/
│   │   └── translate.pipe.ts    # {{ 'key' | translate }} pipe
│   ├── share-dialog/            # Create a share link, used by several features
│   └── utils/                   # Pure helper functions (dates, downloads, documents, …)
│
├── layout/                      # App shell: topbar, sidebar, menu, login-expired dialog
│
├── model/                       # TypeScript types
│   └── datamodels.d.ts          # Auto-generated from API module (do not edit)
│
├── features/                    # Feature modules — self-contained pages
│   ├── home/                    # Start page
│   ├── sheets/                  # incl. explore/
│   ├── collections/
│   ├── my-parts/
│   ├── uploads/
│   ├── shares/
│   ├── public-share/            # Guest page of a share link, no login
│   ├── members/
│   ├── persons/
│   ├── ensembles/
│   ├── instruments/
│   ├── configuration/
│   ├── event-logs/
│   ├── my-data/
│   ├── my-activity/
│   └── user-preferences/
│
├── app.ts                       # Root component: only the router outlet
├── app.routes.ts                # Top-level routes with lazy loading
└── app.config.ts                # Application providers
```

## Layer Rules

### `core/api/` — API Services

Thin HTTP wrappers. Each service maps 1:1 to a backend JAX-RS resource.

**Rules:**
- Only inject `HttpClient`
- Return `Observable<T>` with proper types from `model/datamodels`
- No caching, no transforms, no side effects
- Method naming: `find`, `load`, `create`, `update`, `delete`

**Import via barrel:**
```typescript
import { SheetsApiService } from '../../core/api';
```

### `core/` — Application Services

Singleton services that don't belong to any feature: theme management, auth,
global error handling. `core/` uses neither `features/` nor `shared/components/`.

**Instrument catalogue** (`core/instrument-options.service.ts`): `load()` fetches all
instruments once per session (in pages of `PAGE_SIZE_LIMIT`, which every role may ask for);
forms that open at the same time share the request. `instruments()` and `options()` (label and
ID for a select) are signals, empty until loaded. After writing instruments, call `refresh()`;
the instruments page does so on save and delete, the classification dialog after creating one.
Don't fetch the catalogue in a page: read this service or use `<app-instrument-select>`.

**Error toasts** (`core/error.interceptor.ts`): every failed request shows "Request failed",
with the server's `message` as detail for a 400 or 409 (e.g. why a delete was refused). Where
the error body has a `code` (the virus scan), or for a 413, the detail is the app's own text
(`refusalReason`, texts under `errors.codes`), which the upload queue uses, too. A
request whose error the page explains itself (an expected 404) sets
`new HttpContext().set(SKIP_ERROR_TOAST, true)`. A 401 from our own API means the login has
expired: the interceptor reports it to `LoginExpiryService` and `LoginExpiredDialog` (in the
layout) offers a new login that comes back to the page, instead of a toast per request. It
doesn't redirect by itself, so unsaved input can still be copied. Components use the app-wide
`MessageService` (shown by `<p-toast>` in the layout); don't provide a local one.

**The app can't start** (`core/start-failure.ts`): when the server or the login provider doesn't
answer, Angular's start fails (caught in `main.ts`) or the login can't begin (`core/auth/start-login.ts`,
the one place that calls `authorize()`), and the page would stay empty. The user then sees "SAM can't
be reached right now" with a button to try again. It is plain DOM, styled in `styles.scss`, and has its
texts in the file itself: Angular, Optimus UI and the translation files may all be missing then.

**Confirmations** work the same way: inject the app-wide `ConfirmationService` and call
`confirm()`; the one `<p-confirmdialog>` in the layout shows it. Don't provide a local service
or add another `<p-confirmdialog>`: every dialog listening to the same service would open.
The message is plain text: the layout's template shows it as it is, since names in it are typed by
users (Optimus alone would render it as HTML).
The layout closes a pending confirmation on navigation, since the page that asked is gone.
Specs provide `ConfirmationService` in their TestBed providers.

**Dialogs** close on Escape. One with `[closable]` or `[closeOnEscape]` also gets
`appEscapeWhenClosable` (`shared/directives/`), since Optimus looks at both only when the dialog opens.
Where Escape would lose what was typed, bind `[closeOnEscape]` to "nothing typed yet". A `p-drawer` gets
`appEscapeWhenOnTop`, else Escape closes it together with a dialog opened from it.

**Menu labels** are plain text too. `p-menu` and `p-breadcrumb` show them as text unless an item says
`escape: false`, which ESLint rejects. `p-splitButton` does the opposite: pass its items through
`splitMenuItems()` (`shared/utils/menu.utils.ts`).

**Band branding** (`core/branding.service.ts`): signals `name()`, `logoUrl()` and `active()`,
read once from `/api/public/branding` (no token, so the share page can use it). Show the band
next to SAM's own logo, never in its place; when nothing is configured, `active()` is false
and the page looks as before. See [Band Branding](../../../../docs/features/branding.md).

**Roles in the UI** (`core/auth/`): the server enforces every role; the UI only hides
what a user can't use. `AuthService` re-reads the roles whenever the OIDC library stores new
tokens (`NewAuthenticationResult`), so a group change in the provider shows up at the next
silent refresh, without a reload.
- Areas: `AREA_ROLES` in `core/auth/roles.ts` says who may open each restricted area. The
  route guard and the menu read it, so change an area's roles only there.
- Route: `canMatch: [roleGuard(AREA_ROLES.x)]` (`canMatch`, so the lazy chunk isn't loaded
  for users without the role; runs below `authGuard`). Without the role → home page.
- Menu: give an item in `app-menu.ts` `roles: AREA_ROLES.x`; `withRoles()` drops it, and a
  group left without items. `when: false` drops an item for another reason (the "Noten"
  browser without the whole archive, "Meine Freigaben" for those who can't create share links).
  Ask `MyAccessService` for these rules
  (`showsArchive()`, `managesCollections()`) instead of repeating them.
- Actions: inject `AuthService` as `protected readonly auth` and wrap create/edit/delete,
  upload, share, AI and reorder controls in `@if (auth.canWrite())` (`isAdmin()` for
  admin-only). Reading, downloading, favourites and own shares stay visible to everyone.
- Music access (ADR-0021): `MyAccessService` loads `/api/me/access` once per page load.
  Without a seat and without the whole archive (`noMusic()`), `musicGuard` (`canMatch` on the
  music routes) sends the user home, where `Home` explains why,
  and the menu drops its `music: true` items and shows the `music: false` ones (own data). A
  failed load shows the full UI; the server returns nothing to them anyway. Specs stub it with
  `{ provide: MyAccessService, useValue: { noMusic: signal(false) } }`.
- Specs of components that inject `AuthService`: add `provideAuthStub()` from
  `core/auth/auth.testing.ts` (a music librarian), `provideAuthStub([])` for a plain
  musician, or `provideAuthStub([Roles.ADMIN])`. `home.spec.ts` renders the page per role.
- Who may use which route: [API surface](../../../../docs/features/api-surface.md#read-access-by-role).

### `shared/` — Reusable Pieces

Components, directives, pipes, and utility functions used across multiple features.

**Rules:**
- May use `core/`, including `core/api/`; never `features/`
- Utility functions in `shared/utils/` must be pure (no Angular DI)

**Page building blocks** (`shared/components/`), used instead of copying the markup:
- `<app-page-header [title] [subtitle]>`: a list page's toolbar with its `h1`; the page's
  actions (search, filters, "New") go between the tags and appear on the right. Both inputs
  are already translated.
- `<app-search-input [placeholder] (queryChange)>`: the search field with its icon.
  `queryChange` emits the trimmed text once typing pauses (300 ms), so the page loads straight
  from it (`BaseCrudList.onSearch`). The same text emits again, so retyping a query retries a
  failed search. `[value]` shows a search the page restores or resets.
- `<app-sheet-search [selected] [lastSheet] (chosen)>`: a searchable table of sheets, for dialogs that
  link or move documents.
- `<app-part-download [sheetId] [part] [standIn] (preview)>`: a part in a list of pieces, as a button that
  downloads its file, with an eye that asks the page to show it in its one preview dialog (My Parts, a
  collection's "My parts" column).
- `<app-bulk-assign-dialog [docs] [forSheet] [(visible)] (assigned)>`: assigns several documents to one
  sheet and its parts, with a part suggested from each file name. The Uploads page lets the user choose
  the sheet; a sheet's page gives its own (`forSheet`).
- `<app-document-preview-dialog [(doc)]>`: shows a PDF or image, open while `doc` is set; offer it where
  `canPreview(mimeType)` (`shared/utils/document.utils`).
- `<app-document-viewer [doc]>`: the PDF or image itself, in that dialog and in
  `<app-document-split-view [doc]>`, which puts it beside a form.
- `<app-row-actions>`: a table row's action buttons, folded into a menu on phones.
- `<app-upload-progress [uploads]>`: the files being uploaded, each with its progress.

**Form fields** (`shared/components/`), controls for `formControlName` or `ngModel`; inside
`p-floatlabel variant="on"` give the label `for` = their `inputId`:
- `<app-instrument-select>`: a searchable select of the instrument catalogue; its value is the
  instrument ID. Inputs `inputId`, `placeholder`, `showClear`, `appendTo`.
- `<app-person-picker>`: searches the person catalogue as the user types. Its value is a
  `Person`, text typed but not chosen, or `null`; the `chosenPerson` validator rejects the
  text (`personOf()` gets the person to save). Only the latest search's answer is shown, and
  leaving the field with the exact name of a listed person chooses them. `allowCreate` offers
  to create a person of a name nobody has, `forceSelection` clears text that matches nobody,
  `excludeIds` hides persons, `searchFn` replaces the search (e.g. persons without a member
  profile), and `(selected)` reports a chosen or created person.
- `<p-select appBestMatchFirst>` (`shared/directives/`, also for `p-multiselect`): a search lists the
  best match first ("horn" → "Horn (F)" before "Alt-Horn (F)"). Every instrument picker uses it, with
  `filterBy="label,aliases"` and options from `instrumentOption()`. A list that filters by itself
  calls `bestMatches()` from `shared/utils/best-match.utils`.
- `<p-autocomplete appEnterAddsEntry>` (`shared/directives/`): for a field that collects typed
  entries (tags, aliases). Without it, Enter adds the entry and submits the form too.
- `<app-person-form>`: the person dialog's form, used by the persons page and by the sheet
  form's "+" next to composer and arranger.

### `model/` — Types

- `datamodels.d.ts` is **generated** from the `api` module's DTOs by `typescript-generator-maven-plugin`
  (`ui/pom.xml`, profile `-Pgenerate-ts`, not part of normal builds). Do not edit manually.
- Add manual type extensions as separate `.ts` files if needed.

### `features/` — Feature Modules

Each directory is a self-contained feature with its own components, routes,
and optionally feature-specific services.

**Rules:**
- Can import from `core/`, `shared/`, `model/`
- **Never** import from another feature: what two features need goes to `shared/` (a
  component) or `core/` (a service)
- Lazy-load each feature: `app.routes.ts` points `loadChildren` to its `<feature>.routes.ts`

**Internal structure (when a feature grows):**
```
features/sheets/
├── sheets.ts                  # List/overview component (entry point)
├── sheets.routes.ts           # Child routes (optional)
├── sheet-detail.ts            # Page piece made of panel components (both layouts)
├── sheet-documents/           # One panel per folder: input()/output(), OnPush
│   ├── sheet-documents.ts
│   ├── sheet-documents.html
│   └── sheet-documents.scss
└── sheet-list/                # The list page's pieces: table and cards share a base
    ├── sheet-list-view.ts     #   directive (inputs and outputs once), sheet-table/, sheet-cards/
    ├── sheet-selection.ts     #   the sheets chosen for a bulk action; selection-bar/ acts on them
    └── …                      #   letter-filter/, sheet-filter-panel/, active-filters/ (sheet-filters.ts: their state)
```

**Routes:** `<feature>.routes.ts` exports `<FEATURE>_ROUTES` and names its components directly.

**Pages and panels:** a page loads the data and coordinates; its panels get inputs and report through
outputs, without services. A panel with a workflow of its own (e.g. `ensembles/voice-options.ts`) may
inject services, but stays in its feature and gets the ID it works on as an input.

**State** stays as close to its use as possible: signals in the component, a service in the feature
when several of its parts need it, `core/` only for what the whole app shares. No state library.

`npm run lint` runs `scripts/check-layers.mjs`, which resolves every relative import in
`src/app` (lazy ones and specs too) and fails on one these rules forbid.

## API Surface

The `core/api/` services cover the full backend API:

| Service                     | Base Path                                              | Resources         |
| --------------------------- | ------------------------------------------------------ | ----------------- |
| `SheetsApiService`          | `/api/sheets`                                          | CRUD + coverage   |
| `InstrumentationsApiService`| `/api/sheets/{sheetId}/instrumentations`               | CRUD + bulk       |
| `DocumentsApiService`       | `/api/documents`, also sub-resource of sheets/instrum. | list, download, upload |
| `MembersApiService`         | `/api/members`, `/api/me/member`                       | CRUD, login link, own data |
| `PersonsApiService`         | `/api/persons`                                         | CRUD              |
| `InstrumentsApiService`     | `/api/instruments`                                     | CRUD              |
| `EnsemblesApiService`       | `/api/ensembles`                                       | CRUD + voices + voice options |
| `CollectionsApiService`     | `/api/sheet-collections`, `/api/me/collections`        | CRUD + items, exports, own parts, next concert |
| `SharesApiService`          | `/api/shares`, `/api/public/shares`                    | create, list, revoke; the guest page |
| `MyPartsApiService`         | `/api/me/parts`                                        | own parts         |
| `EventLogsApiService`       | `/api/event-logs`, `/api/me/event-logs`                | list, own activity |
| `AdminUsersApiService`      | `/api/admin/users`                                     | user search for the login link |
| `AdminStorageApiService`    | `/api/admin/storage`                                   | integrity check   |
| `BookletsApiService`        | `/api/booklets`                                        | CRUD + sheets — planned, no backend yet (unused) |

`DocumentsApiService` is parameterized by base path since the backend mounts
it at three different locations (top-level, under sheets, under instrumentations).

## Theming

- Optimus UI Aura theme with `darkModeSelector: '.dark'`
- The user's colour scheme (`core/color-scheme.service.ts`) replaces the preset in the `Optimus` service's
  `theme`. Don't call `Theme.setPreset()` at startup: Optimus applies its configured theme after that
- `autofocus` only where a component sets it: `core/optimus-autofocus.ts`, called in `main.ts`, keeps
  Optimus from marking every button and field, which made the browser focus the first one on a page
- Custom design tokens via `--sam-*` CSS variables in `styles.scss`
- Dark mode toggled by `ThemeService` (adds/removes `.dark` on `<html>`)
- Colours: `--sam-*` tokens (`--sam-bg`, `--sam-surface`, `--sam-hover`, `--sam-border`, `--sam-text*`) or the
  theme's semantic `--p-*` ones (`--p-primary-color`, `--p-content-border-color`), which switch with
  `.dark`. Not the palette steps (`--p-surface-50`, `--p-primary-50`, …): they stay light in dark
  mode. A tint of the primary colour: `color-mix(in srgb, var(--p-primary-color) 8%, transparent)`
- Tailwind's `dark:` follows `.dark` as well (`darkMode` in `tailwind.config.js`), for the few colours
  no token covers, such as `text-[var(--p-orange-600)] dark:text-[var(--p-orange-400)]`
- Phone width: a grid column that holds long text is `minmax(0, 1fr)`, not `1fr`, else the text
  widens the page; document lists use the global `.doc-row` (name shortens, the rest wraps below it)
- Persisted to `localStorage`, defaults to system preference
- Fonts ship with the app (`@fontsource-variable/dm-sans`, `@openng/icons`, both `@use`d in `styles.scss`). Load nothing from third-party hosts at runtime: it would hand every visitor's IP address to them, the public share page included
- In production the edge sends a Content-Security-Policy (`docker/Caddyfile`): scripts only from the app's own files (no inline `<script>`, no `on…=` handlers, no `eval`), styles also inline (the UI library writes its theme at runtime), images from the app, `data:` and `blob:`, frames only the app and `blob:` (document previews), and network calls only to the app and the login host. The production build therefore doesn't inline critical CSS (`angular.json`): its stylesheet loader is an inline script. The dev server sends no CSP, so check new resource types on a production build

## Internationalization (i18n)

- **Runtime i18n** via `TranslationService` in `core/` — no build-time localization
- Translation files: `public/i18n/en.json` and `public/i18n/de.json`
- Use dotted key paths: `"nav.sheets"`, `"nav.admin.ensembles"`, etc.
- In templates: `{{ 'key.path' | translate }}` or `[attr.aria-label]="'key' | translate"`
- In TypeScript: `inject(TranslationService).t('key.path')`
- Values in a text: write `{name}` in the JSON and pass them, `t('key', { name: person.name })` or
  `{{ 'key' | translate: { name: person.name } }}`. Never `.replace()` them yourself: it fills only
  the first match, and `$&` in a value is a pattern to it. `npm run lint` rejects that and `{{name}}`
- Optimus UI component labels are auto-configured from the `optimus` section of each locale file
- Locale is persisted to `localStorage` (`sam-locale`) and defaults to browser language
- To add a new locale: create `public/i18n/<locale>.json` and add the code to `SUPPORTED_LOCALES` in `translation.service.ts` (and to `languages` in `scripts/check-i18n.mjs`)
- `npm run lint` also runs `scripts/check-i18n.mjs`: both files have the same keys, value types and placeholders, no empty text, and every key named literally in `src/app` exists. Keys built at runtime (`'sheets.genres.' + genre`) are not checked
- Terms: [docs/glossary.md](../../../../docs/glossary.md) (Stück / piece, freigeben / release, teilen / share, …); a new term gets a row there first
- Wording: German uses *du*; English uses British spelling (colour, programme, catalogue, organise) and sentence case for labels ("My parts", "Add to collection"), with abbreviations and proper names kept as they are (GEMA, PDF, "C major")

## Going back

- **A list in the address:** the sheet list writes its state to the query parameters and reads it from
  there (`features/sheets/sheet-list/sheet-list-params.ts`). It replaces the history entry, so
  "back" leaves the list instead of undoing one filter.
- **Return to the opener:** open the sheet form or a sheet's page with `state: OPENED_IN_APP`
  (`features/sheets/opener.ts`); `injectLeavePage()` then goes back in history, else to a fallback.
- **Unsaved changes** (`core/unsaved-changes.ts`): a full-page form gets `unsavedChangesGuard` as its
  route's `canDeactivate` and calls `warnBeforeUnload(this)`; `BaseForm.hasUnsavedChanges()` compares the
  form's values with those it was filled with.

## Conventions

- **File naming:** Angular's current convention — `sheets.ts` not `sheets.component.ts`
- **Components:** Standalone (no NgModules)
- **Routing:** `app.routes.ts` lazy-loads each feature's routes with `loadChildren`; single pages
  (`explore`, the public share page) with `loadComponent`
- **Styles:** Component SCSS + global `styles.scss` for tokens and resets
- **Accessibility:** anything clickable is a `<button>` or a link (`routerLink` when it
  navigates), never a `div` or `span` with `(click)`. A button that looks like a link gets
  `.link-button`; a card's title that opens the card, `.plain-button` (the card's own click
  stays for the mouse). An icon-only button gets `[ariaLabel]` as well as its tooltip, since a
  tooltip is no name. Every dialog's and drawer's close button, every panel's fold button and
  every chip's remove button has one already (`core/optimus-pass-through.ts`). ESLint's template
  accessibility rules are errors, and `npm run lint` allows no warnings.
- **Types:** Always use generated types from `model/datamodels` — no `any` and no `as unknown as`
  (ESLint: UUIDs are already `string`). Where the model differs from the wire format — a
  `LocalDate` typed `Date` but sent as `2027-03-31`, a `Duration` typed `long` but sent as an
  ISO string — disable the rule on that line and say why.
- **Dates:** a server `LocalDate` goes through `shared/utils/date.utils`:
  `fromLocalDateString` for a date picker, `toLocalDateString` back. Never `new Date(value)`:
  that is UTC midnight, the day before west of UTC.
- **Formats** follow the language chosen in SAM, British for English: the pipes `localDate`,
  `localDateTime` and `fileSize` (`shared/pipes/format.pipes`) in templates, in code
  `TranslationService.formatLocale()` for the functions behind them and for any `Intl` call.
  Date pickers take theirs from the `optimus` block of the language files. So no date pattern in a
  template, no `dateFormat` on a date picker, and not Angular's `date` and `number` pipes: they
  know only American formats here and don't follow a switch of the language.
- **Read access** is the server's job ([access control](../../../../docs/architecture/concepts/access-control.md));
  the UI only hides what a user can't use, through `AuthService` and `MyAccessService`.
- **Change detection:** every component is `OnPush` (ESLint rejects `Eager`). A field that a
  template reads and the class changes is a signal: a plain field set in a callback (a request's
  `next` or `error`, a timer) doesn't redraw the view, so a Save button stays disabled and
  spinning after a failed request. Don't change a `Set`, `Map` or array in place; set a new one.
  A form's own state (`form.invalid`, a control's value) isn't a signal: `BaseForm` redraws on
  `form.events`. A form outside `BaseForm` is redrawn by the user's input only, so after setting
  a value in a callback also change a signal the template reads.
- **What a form still needs:** Save stays usable while the form is invalid, so that a click can say
  what is missing: `BaseForm.onSave()` then sets `saveRefused` and puts the cursor into the first
  invalid field; the template shows the field's message from `saveRefused()` on. A required field's
  label ends in `*` and its input has `aria-required`. The sheet form does this; the other forms
  still disable Save.
- **Long forms** show the usual fields first and fold the rest into named groups. A group opens by
  itself when one of its fields has a value, and its heading lists what is in it. The controls belong
  to the form whether their group is open or not, so nothing is lost on saving. See `sheet-form`.
- **Dialogs** with their own state are components next to the page that opens them (e.g.
  `features/collections/add-sheet-dialog/`): `visible = model(false)`, inputs for what they
  work on, an output when they changed something (the page reloads). They reset in an
  `effect` when opened. The page binds `[(visible)]` to a signal of its own.
- **Panel header actions:** put buttons into `<ng-template pTemplate="icons">` (Optimus `Panel`
  has no other header slot; an unknown type such as `headeractions` silently becomes the
  content template and renders below the body). Import `PrimeTemplate` from
  `@openng/optimus-ui/api` in the component, and keep the `ng-template` a direct child of
  `p-panel` — Panel collects its templates once, so one inside `@if` never shows. Put the
  `@if` inside the template instead.
- **File downloads:** request the blob with `observe: 'response'` and save it with
  `saveDownload(response, fallbackName)` from `shared/utils/download.utils`. It takes the name
  from `Content-Disposition` (the encoded `filename*=utf-8''…` the document download sends, or
  the plain `filename="…"` of the exports) and uses the fallback only when the server names none.
  An attachment's file name comes from the server or its `displayName`; it has no `filename` field.
  The server builds document names itself ("<title> – <instrument>"), in the app language that
  `core/locale.interceptor.ts` sends as `Accept-Language` on every `/api/` request.
