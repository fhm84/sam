# Shares & Public Access

Resource-scoped share tokens allow specific content to be accessed by unauthenticated users via a URL.
Design rationale: [ADR-0002](../architecture/decisions/adr-0002-resource-scoped-share-tokens.md).

## Share token

A share token links one authenticated creator to one target resource (a single instrumentation, a whole sheet, or a collection). Tokens can carry an optional expiry date and can be revoked at any time.

| Field | Type | Notes |
|-------|------|-------|
| Creator | User ID (OIDC sub) | The authenticated user who created the token |
| Resource type | Enum (`ShareType`) | `INSTRUMENTATION` · `SHEET` · `COLLECTION` |
| Resource ID | UUID | The specific resource being shared |
| Expires at | DateTime | Optional; `null` = no expiry |
| Instruments | Instrument IDs | Collection links only; empty = every part (see below) |
| Revoked at | DateTime | Set on revocation; `null` = active |

## Share management (authenticated)

`GET /api/shares` · `GET /api/shares/all` · `POST /api/shares` · `DELETE /api/shares/{id}`

Creating a share requires the `music_librarian` or `admin` role, or `conductor` for the
collections of ensembles they conduct (ADR-0021; 403 otherwise), and the target resource must
exist (404 otherwise). Listing and revoking are open to every
authenticated user and only touch the caller's own shares. Admins also list everyone's links
(`GET /api/shares/all`, with `creatorName` when the creator's login is linked to a member) and
revoke any of them, so a leaked link, or one of someone who has left, can be shut down.

The share dialog suggests an expiry of 30 days; *7 days*, *1 year* and *never* are the other
choices.

### Instrument-limited collection links

A collection link can be limited to one or more instruments (*Only parts for* in the share
dialog; `instrumentIds` in `CreateShareRequest`). The dialog offers the instruments with parts in
the collection, each with the number of pieces it has parts in
(`GET /api/sheet-collections/{id}/instruments`, for those who may share), e.g. a setlist's trumpet parts for a
substitute, who then sees nothing of the other sections. Several instruments cover doublers
(flute and piccolo) or stand-in parts. The limit:

- lists only those instruments' parts on the guest page, but every piece, with *No part for
  it* where the instrument has nothing to play (*Part without a file yet* where the part has no
  file); the page names the instruments and offers *download all* only when there are files;
- applies to the ZIP (`/download`) and to single parts (`/download/{instrumentationId}`,
  403 for another instrument's part);
- leaves out a full score filed under one of its parts, as substitutes' reading does
  ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)): it would show every other
  section;
- leaves the programme PDF (`/toc`) as it is (without the clock times of the
  [running order](collections.md#running-order), as for every share link).

Other link types can't be limited (400); an unknown instrument answers 404. An instrument an
active link is limited to can't be deleted (409; no cascade: that would widen the link to every
part); revoke the link first. Revoked and expired links don't block the delete, they only lose
the instrument from their limit. The shares list shows the instruments under the resource.

The Angular **shares** page ("Meine geteilten Links" / "My shared links"; in the menu and on the home page only for those
who can create links: librarian, admin, conductors) lists all tokens created by the current user, showing resource label, creation date, expiry, and status. Admins switch between *Mine* and *All*, which adds a *Created by* column. Actions: **copy link** (copies the public URL to clipboard), **revoke** (immediately invalidates the token).

## Public access (unauthenticated)

The guest opens `/share/{token}` (Angular route, no login). It calls these unauthenticated
endpoints, all of which validate the token (unknown → 404; expired/revoked → only the title):

| Endpoint | Returns |
|----------|---------|
| `GET /api/public/shares/{token}` | Share metadata (`PublicShareInfo`) for the landing page |
| `GET /api/public/shares/{token}/download` | Instrumentation: the part (single file or ZIP). Sheet/collection: ZIP of all parts the link covers (`?type=`; by default the `PART` files and those of the parts without a type) |
| `GET /api/public/shares/{token}/toc` | Collection only: table-of-contents PDF |
| `GET /api/public/shares/{token}/download/{instrumentationId}` | Sheet/collection: one part, only if it belongs to the shared resource |
| `GET /api/public/shares/{token}/sheet/{attachmentId}` | Sheet only: one sheet-level attachment |

The Angular **public-share** page renders:
- For an **instrumentation**: sheet title, composer, instrument name, part label, and download links for attached documents.
- For a **sheet**: title, composer, its instrumentations, sheet-level attachments, and a download-all action.
- For a **collection**: programme order, titles, composers, per-part downloads (only the link's instruments if limited), the TOC, and a download-all action when there are files.

## Access logging

Every public-share download (parts, ZIPs, the TOC, sheet attachments) is logged in `event_log` as `SHARE_ACCESSED` with `shareTokenId` set and `userId`/`username` as `null`; opening the landing page (`GET /api/public/shares/{token}`) is not. The event log UI shows "via shared link" with the token ID as a tooltip.

## Related

- [Event Log](event-log.md) — where access is recorded
- [Stakeholders](../stakeholders.md) — guest persona (S5) and share use cases (UC-N6, UC-G1/G2)
