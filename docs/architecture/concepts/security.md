# Authentication & Authorization

Quarkus OIDC with a self-hosted provider, selected by `sam.oidc.provider` (env `SAM_OIDC_PROVIDER`): **Pocket ID** (default; dev instance and seed in `docker-compose.yml`, see the [Pocket ID plan](../../plans/pocket-id-provider.md)) or **Keycloak 26** (`docker-compose.keycloak.yml`; realm export at `keycloak/sam-realm.json`). See [ADR-0016](../decisions/adr-0016-pocket-id-default-provider.md) (which superseded [ADR-0003](../decisions/adr-0003-self-hosted-keycloak.md)).

| Concern | Mechanism |
|---|---|
| Identity | `Member.userId` = OIDC `sub` claim. No separate User entity — a band member either has a login or doesn't, and a `FORMER` member never has one (setting `FORMER` removes the link, linking one is refused). See [ADR-0001](../decisions/adr-0001-musician-user-linking.md). |
| Ensemble access | Membership lives in the database (`EnsembleMembershipEntity`), not in the token, so neither provider needs per-ensemble groups. `AccessContext` (`@RequestScoped`) holds the caller's roles and the active seats of the member linked to the login (a seat counts while its member is `ACTIVE` and it hasn't passed its `activeUntil` date); `SheetAccessPolicy`, `MemberAccessPolicy` and `CollectionReader` turn that into the rule for what the caller reads ([ADR-0021](../decisions/adr-0021-access-model.md)), applied in every repository query, with released-only reading (`SAM_ACCESS_RELEASED_ONLY`) as the switch for members and substitutes. Hidden items answer 404. How the read path is built, and the checklist for a new read endpoint: [Access Control](access-control.md). Who sees which collection: [Collections](../../features/collections.md#releasing). Share links still reach any collection they name. |
| Roles | `music_librarian` (full archive write access), `admin` (system config). `conductor` is derived, not granted by the provider: `ConductorRoleAugmentor` adds it for an active `CONDUCTOR` seat, and it opens the collection, collection item, share and coverage-compute writes; the services then allow only collections of ensembles the conductor conducts, their own drafts, share links to those collections and their ensembles' coverage (`SheetCollectionService.requireWritable` / `requireMayStore`, 403 otherwise; [ADR-0021](../decisions/adr-0021-access-model.md)). Keycloak: realm roles. Pocket ID: only the SAM-specific groups `sam-music-librarian` / `sam-admin` grant them (`sam.oidc.role-groups`, `RoleGroupsAugmentor`), so a shared Pocket ID's other groups grant nothing in SAM. Pocket ID's groups come from userinfo, cached for at most 1–1.5 minutes (`quarkus.oidc.token-cache.*`); what that means when someone leaves: [production setup](../production-setup.md#mail-and-lost-devices) |
| Personal data | Members' contact details, linked login, last invite time, onboarding state and leaving date go only to `music_librarian` / `admin`. `MemberMapper.toDto` removes them for every other caller (`PersonalDataAccess`), so they don't leak where a member is embedded either (ensemble seats). A sheet's composer and arranger are persons, which hold no personal data ([ADR-0015](../decisions/adr-0015-person-catalogue-and-member-profile.md)). Deleting a member also deletes the audit history of their personal data (`MemberAuditPurge`). Outside a request nothing is removed. Who may read which endpoint: [API surface](../../features/api-surface.md#read-access-by-role) |
| Login lifetime | The UI keeps its tokens in `sessionStorage`: they end with the tab, and a new tab signs in again (without a prompt while the provider's session lasts). In an open tab the access token is renewed with a refresh token. With Pocket ID the UI asks for `offline_access` (`sam.oidc.ui.scope`): otherwise Pocket ID (v3) revokes SAM's tokens when its own session ends, after 20 minutes for someone who chose "Don't stay signed in" (work in SAM doesn't count as activity there) and a day after the sign-in for everyone else. The price: signing out of SAM deletes the refresh token in the browser but doesn't revoke it at Pocket ID; *Sign out everywhere*, disabling or deleting the user does. When the server refuses a login anyway (401), the UI says so and offers a new one (`LoginExpiredDialog`) |
| Token audience | Only tokens meant for SAM are accepted: Pocket ID `aud` must contain the UI client ID (`sam-ui`), Keycloak `aud` must contain `urn:sam:api` (audience mapper on `sam-ui` and `sam-cli`); the `cli`'s Pocket ID token goes to the `m2m` tenant, which requires `urn:sam:api` |
| Public access | `/api/public/shares/{token}/…` endpoints are `@PermitAll` (no `@Authenticated`); the token is validated manually in `PublicShareResourceImpl` / `ShareService`. `/api/public/branding` (the band's name and logo, [Band Branding](../../features/branding.md)) is public too and serves only configured files |
| Ops/diagnostic access | `/q/info`, `/q/metrics`, `/q/health` are unauthenticated by design, isolated onto a separate management port (`:9000`) rather than `@Authenticated`'s `/api/*` surface. See [ADR-0007](../decisions/adr-0007-management-interface.md) |
| Machine access | The `cli` module authenticates as the provider's `sam-cli` client via OIDC client-credentials — no user login involved. Keycloak: a confidential client whose service account holds `music_librarian`; Pocket ID: an API permission on `urn:sam:api`, checked by the `m2m` tenant. See `cli/README.md`, "Server URL and authentication". |

`CurrentUserService` (`@RequestScoped`) is the single injection point for identity in business logic — wraps the user ID, username and role checks. Inject this instead of `JsonWebToken` directly.

`AccessContext` builds on it for the music: the linked member's active seats, their own and stand-in instruments (My Parts, highlighted parts, "download my parts"). Business code asks `AccessContext` or `CurrentUserService.isLibrarianOrAdmin()` rather than checking roles itself (`ArchitectureTest.roleChecksOnlyInSecurity`).

All `*ResourceImpl` classes carry `@Authenticated` at class level. Write methods additionally carry `@RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})` (plus `Roles.CONDUCTOR` where conductors may write). Writes that only touch the caller's own data have none: marking personal favourites (sheets the caller may read, ADR-0021) and revoking one's own shares. API interface definitions in the `api` module remain role-free so they can be used as REST clients in the `cli` module.

## Member–User linking (admin UI)

Admins can link a `Member` profile to an authenticated account via the member edit form. The link is the `userId` field (OIDC subject claim) on `MemberEntity`.

Dedicated endpoints (admin-only):
- `PUT /api/members/{id}/user/{userId}` — sets the link
- `DELETE /api/members/{id}/user` — clears the link

The general `PUT /api/members/{id}` (used by the form save) intentionally leaves `userId` alone (`MemberService.updateMember`), so a librarian updating a member's name can never accidentally clear an existing link.

User lookup for the admin search autocomplete goes through `UserDirectory`, one implementation per provider, picked by `sam.oidc.provider`. `AdminUsersResource` (`GET /api/admin/users?search=`, `GET /api/admin/users/{id}`, `GET /api/admin/users/directory`) is restricted to the `admin` role; user IDs are the provider's `sub`.

- **Pocket ID** (`PocketIdUserDirectory`): calls Pocket ID's `GET /api/admin/users` with an API key (`X-API-KEY`), set as `SAM_OIDC_POCKET_ID_API_KEY` (optional `SAM_OIDC_POCKET_ID_URL` if SAM reaches Pocket ID under another address than the issuer URL). The key needs only the `users:read` scope (Pocket ID v3; created under *My account → Developers → API keys → Manage → Create API key*, permissions *Custom* with only *Users: Read*): it reads every user's name, email address and groups but can't change anything, issue login codes or touch clients and groups (all checked: 403). A v2 key, or one with *Full access*, acts as a full admin of Pocket ID and every app behind it, so narrow such a key: on its page under *Manage*, permissions *Custom* with only *Users: Read*. Its value stays, so `.env` doesn't change. A key acts as the admin who created it, narrowed to its scope: it stops working when that account loses admin rights, is disabled or deleted, and when it expires (Pocket ID requires an expiry and mails the owner a week before, if mail is on). It lives only in the server's env, is never logged (errors name the HTTP status, never the key), and is **optional**: without it, `GET /directory` answers `searchable: false`, search answers 501, and the member form asks for the user's ID instead (an admin copies it from the user's page in Pocket ID). Dev uses the static key of `docker-compose.yml`.
  - **Rotating the key:** in Pocket ID, *My account → Developers → API keys → Manage*, the key's *Rotate* (new expiry, and a grace period during which the old token still works), or a new key as above. Set it as `SAM_OIDC_POCKET_ID_API_KEY`, restart `sam-server`, check that the member form's user search works, then revoke the old key (if it was a new one). Rotate at least before it expires and whenever the server or its `.env` may have been exposed. Pick a long expiry (the form suggests 30 days); a lapsed key turns the member form's search into an error until it is replaced.
- **Keycloak** (`KeycloakUserDirectory`): the Keycloak Admin REST API via `quarkus-keycloak-admin-rest-client`, authenticated with client credentials as the confidential `sam-backend` client (role `view-users` only; dev secret in `oidc/keycloak.properties`). In production, configure `KEYCLOAK_ADMIN_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_BACKEND_CLIENT_ID` (default `sam-backend`), and `KEYCLOAK_BACKEND_CLIENT_SECRET`.

A failing provider API (unreachable, rejected key) answers 502.

## Testing

Test profile: `%test.quarkus.oidc.enabled=false`. Auth-specific tests use `@TestSecurity` from `quarkus-test-security`.

- `RoleEnforcementTest` calls every role-restricted write as a user without the role (403) and with it.
- `ReadAccessTest` finds every GET endpoint of the `api` module by reflection (interfaces and sub-resource locators) and needs an entry for it in its table, saying who may call it; it then calls each one anonymously, as a plain login, as librarian and as admin. A new read endpoint without an entry fails the test.
- `SheetAccessPolicyTest` pins which sheets a member reads with `sam.access.released-only` on.
- More read-path guards (substitutes, own parts, collection rules, ArchUnit rules): [Access Control](access-control.md#guards).

## Related

- [Access Control](access-control.md) — the read path: context, policies, readers, `forCaller`
- [Stakeholders §6](../../stakeholders.md#6-access-control-model) — role matrices and the access model's tiers
- [Shares & Public Access feature](../../features/shares.md) — the unauthenticated share-token path
- [Storage & Deduplication](storage-and-deduplication.md#document-storage) — the virus scan of uploads and stored files ([ADR-0024](../decisions/adr-0024-virus-scan.md))
- [Deployment](../deployment.md) — OIDC config endpoint and env vars
