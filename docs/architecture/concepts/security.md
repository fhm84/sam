# Authentication & Authorization

Quarkus OIDC with a self-hosted provider, selected by `sam.oidc.provider` (env `SAM_OIDC_PROVIDER`): **Pocket ID** (default; dev instance and seed in `docker-compose.yml`, see the [Pocket ID plan](../../plans/pocket-id-provider.md)) or **Keycloak 26** (`docker-compose.keycloak.yml`; realm export at `keycloak/sam-realm.json`). See [ADR-0016](../decisions/adr-0016-pocket-id-default-provider.md) (which superseded [ADR-0003](../decisions/adr-0003-self-hosted-keycloak.md)).

| Concern | Mechanism |
|---|---|
| Identity | `Member.userId` = OIDC `sub` claim. No separate User entity — a band member either has a login or doesn't, and a `FORMER` member never has one (setting `FORMER` removes the link, linking one is refused). See [ADR-0001](../decisions/adr-0001-musician-user-linking.md). |
| Ensemble access | Membership lives in the database (`EnsembleMembershipEntity`), not in the token, so neither provider needs per-ensemble groups. `AccessContext` (`@RequestScoped`) holds the caller's roles and the active seats of the member linked to the login (a seat counts while its member is `ACTIVE` and it hasn't passed its `activeUntil` date: paused and former members read nothing); `SheetAccessPolicy.reader()` turns that into a `SheetReader`, the one rule for which sheets a caller reads ([ADR-0021](../decisions/adr-0021-access-model.md)): the whole archive for `admin`, `music_librarian`, conductors and members with full archive access (a flag on the member profile, counted only with an active seat), otherwise the sheets in collections released to the caller's ensembles, within the collection's visibility window if it has one. It applies only with `sam.access.released-only` (`SAM_ACCESS_RELEASED_ONLY`, off by default); until then every login reads the whole archive. Every read of sheets goes through it in the repositories (lists, search, explore, surprise pick, letters, tags, My Parts, person credits; `SheetReader.sqlCondition` for native SQL), and a sheet's own endpoints call `SheetService.requireReadable` first (404 for a sheet the caller may not read, also for its parts, files, coverage, collections and export). A part is reached only through its own sheet (`InstrumentationService.requireOnSheet`), and batch downloads leave out attachments of unreadable sheets. Members follow the same switch (`MemberAccessPolicy`, `MemberReader`): everyone but `music_librarian` and `admin` sees only the members and rosters of their own ensembles. `GET /api/me/access` tells the UI whether the caller reads the whole archive and has an active seat; without either, the UI shows only their own pages and explains on the home page that nothing is released to them yet. `SheetCollection.visibility` is enforced on the logged-in endpoints: `WHOLE_ENSEMBLE` (released; needs the collection's ensemble) every login, or with released-only reading on the members of that ensemble plus `music_librarian`, `admin`, conductors and full archive access; `ADMINS_ONLY` (not released, the default) `music_librarian`, `admin` and the conductors of the collection's ensemble; `PRIVATE` its creator and `admin` (librarians too while no creator is recorded, i.e. collections from before `createdBy`); a hidden collection answers 404, for reads and writes (`CollectionReader` holds the rule, `SheetCollectionService.requireVisible`, list filters in `SheetCollectionRepository`). The creator is the `sub` recorded in `createdBy`. Share links still reach any collection they name. |
| Roles | `music_librarian` (full archive write access), `admin` (system config). Keycloak: realm roles. Pocket ID: only the SAM-specific groups `sam-music-librarian` / `sam-admin` grant them (`sam.oidc.role-groups`, `RoleGroupsAugmentor`), so a shared Pocket ID's other groups grant nothing in SAM. Pocket ID's groups come from userinfo, cached for at most 1–1.5 minutes (`quarkus.oidc.token-cache.*`); what that means when someone leaves: [production setup](../production-setup.md#mail-and-lost-devices) |
| Personal data | Members' contact details, linked login, last invite time, onboarding state and leaving date go only to `music_librarian` / `admin`. `MemberMapper.toDto` removes them for every other caller (`PersonalDataAccess`), so they don't leak where a member is embedded either (ensemble seats). A sheet's composer and arranger are persons, which hold no personal data ([ADR-0015](../decisions/adr-0015-person-catalogue-and-member-profile.md)). Deleting a member also deletes the audit history of their personal data (`MemberAuditPurge`). Outside a request nothing is removed. Who may read which endpoint: [API surface](../../features/api-surface.md#read-access-by-role) |
| Token audience | Only tokens meant for SAM are accepted: Pocket ID `aud` must contain the UI client ID (`sam-ui`), Keycloak `aud` must contain `urn:sam:api` (audience mapper on `sam-ui` and `sam-cli`); the `cli`'s Pocket ID token goes to the `m2m` tenant, which requires `urn:sam:api` |
| Public access | `/api/public/shares/{token}/…` endpoints are `@PermitAll` (no `@Authenticated`); the token is validated manually in `PublicShareResourceImpl` / `ShareService`. `/api/public/branding` (the band's name and logo, [Band Branding](../../features/branding.md)) is public too and serves only configured files |
| Ops/diagnostic access | `/q/info`, `/q/metrics`, `/q/health` are unauthenticated by design, isolated onto a separate management port (`:9000`) rather than `@Authenticated`'s `/api/*` surface. See [ADR-0007](../decisions/adr-0007-management-interface.md) |
| Machine access | The `cli` module authenticates as the provider's `sam-cli` client via OIDC client-credentials — no user login involved. Keycloak: a confidential client whose service account holds `music_librarian`; Pocket ID: an API permission on `urn:sam:api`, checked by the `m2m` tenant. See `cli/README.md`, "Server URL and authentication". |

`CurrentUserService` (`@RequestScoped`) is the single injection point for identity in business logic — wraps the user ID, username and role checks. Inject this instead of `JsonWebToken` directly.

`MyPartsService` extends this pattern for the personalized sheet view: it calls `currentUserService.getUserId()` to look up the linked `MemberEntity`, collects all instrument IDs from the member's `EnsembleMembershipEntity` records (seats), and returns only sheets that contain at least one matching instrumentation. Conductor seats (null instrument) are skipped automatically.

All `*ResourceImpl` classes carry `@Authenticated` at class level. Write methods additionally carry `@RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})`. API interface definitions in the `api` module remain role-free so they can be used as REST clients in the `cli` module.

## Member–User linking (admin UI)

Admins can link a `Member` profile to an authenticated account via the member edit form. The link is the `userId` field (OIDC subject claim) on `MemberEntity`.

Dedicated endpoints (admin-only):
- `PUT /api/members/{id}/user/{userId}` — sets the link
- `DELETE /api/members/{id}/user` — clears the link

The general `PUT /api/members/{id}` (used by the form save) intentionally leaves `userId` alone (`MemberService.updateMember`), so a librarian updating a member's name can never accidentally clear an existing link.

User lookup for the admin search autocomplete goes through `UserDirectory`, one implementation per provider, picked by `sam.oidc.provider`. `AdminUsersResource` (`GET /api/admin/users?search=`, `GET /api/admin/users/{id}`, `GET /api/admin/users/directory`) is restricted to the `admin` role; user IDs are the provider's `sub`.

- **Pocket ID** (`PocketIdUserDirectory`): calls Pocket ID's `GET /api/users` with an API key (`X-API-KEY`), set as `SAM_OIDC_POCKET_ID_API_KEY` (optional `SAM_OIDC_POCKET_ID_URL` if SAM reaches Pocket ID under another address than the issuer URL). Pocket ID API keys cannot be scoped: the key acts with full admin rights on Pocket ID and every app behind it. So it lives only in the server's env, is never logged (errors name the HTTP status, never the key), and is **optional**: without it, `GET /directory` answers `searchable: false`, search answers 501, and the member form asks for the user's ID instead (an admin copies it from the user's page in Pocket ID). Dev uses the static key of `docker-compose.yml`.
  - **Rotating the key:** in Pocket ID, *Settings → Administration → API Keys* (`/settings/admin/api-keys`), create a new key (with an expiry), set it as `SAM_OIDC_POCKET_ID_API_KEY`, restart `sam-server`, check that the member form's user search works, then revoke the old key. Rotate at least when it expires and whenever the server or its `.env` may have been exposed.
- **Keycloak** (`KeycloakUserDirectory`): the Keycloak Admin REST API via `quarkus-keycloak-admin-rest-client`, authenticated with client credentials as the confidential `sam-backend` client (role `view-users` only; dev secret in `oidc/keycloak.properties`). In production, configure `KEYCLOAK_ADMIN_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_BACKEND_CLIENT_ID` (default `sam-backend`), and `KEYCLOAK_BACKEND_CLIENT_SECRET`.

A failing provider API (unreachable, rejected key) answers 502.

## Testing

Test profile: `%test.quarkus.oidc.enabled=false`. Auth-specific tests use `@TestSecurity` from `quarkus-test-security`.

- `RoleEnforcementTest` calls every role-restricted write as a user without the role (403) and with it.
- `ReadAccessTest` finds every GET endpoint of the `api` module by reflection (interfaces and sub-resource locators) and needs an entry for it in its table, saying who may call it; it then calls each one anonymously, as a plain login, as librarian and as admin. A new read endpoint without an entry fails the test.
- `SheetAccessPolicyTest` pins which sheets a member reads with `sam.access.released-only` on.

## Related

- [Stakeholders §6](../../stakeholders.md#6-access-control-model) — role matrices (today vs target) and open access-control questions
- [Shares & Public Access feature](../../features/shares.md) — the unauthenticated share-token path
- [Deployment](../deployment.md) — OIDC config endpoint and env vars
