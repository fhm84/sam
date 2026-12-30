# Runtime Views

Sequence diagrams for the four core workflows. The narrative version of each flow lives
in [Stakeholders §5](../../stakeholders.md#5-key-flows). The static structure is in
[Building Blocks](../building-blocks.md#inside-the-server).

What runs without anyone clicking: [Background Jobs and Time Zone](background-jobs.md).

| Flow | Summary |
|------|---------|
| [1 — AI-assisted archival](#flow-1-ai-assisted-archival) | Scan → upload → classify → review → apply → record location/condition |
| [2 — Concert programme check](#flow-2-concert-programme-check) | Coverage badges → per-voice breakdown → build setlist |
| [3 — Musician gets their parts](#flow-3-musician-gets-their-parts) | Home → released collection → own parts highlighted → download my parts |
| [4 — Share creation & guest access](#flow-4-share-creation-and-guest-access) | Create token (optionally for some instruments) → distribute URL → unauthenticated download → event log |

## Flow 1: AI-assisted archival

A new physical score, archived by the music librarian.

```mermaid
sequenceDiagram
    actor Lib as Music librarian
    participant UI as SAM UI
    participant Server as SAM Server
    participant LLM as LLM provider

    Lib->>UI: scans score to PDF,<br/>uploads to staging area
    UI->>Server: POST /api/documents
    Server-->>UI: document stored (unlinked)

    Lib->>UI: clicks "Classify"
    UI->>Server: POST /api/documents/{id}/classify
    Server->>Server: extract text (PDFBox)
    alt text extraction insufficient (scanned/image-only)
        Server->>LLM: vision fallback
        LLM-->>Server: detected metadata
    end
    Server->>Server: match persons/instruments<br/>(pg_trgm trigram similarity)
    Server-->>UI: SheetClassification
    UI-->>Lib: review form pre-filled

    Lib->>UI: adjusts fields, confirms
    UI->>Server: POST /api/documents/{id}/apply
    Server->>Server: create/resolve Sheet,<br/>create Instrumentation,<br/>link Attachment
    Server-->>UI: ClassificationApplyResult
    UI-->>Lib: sheet detail opens

    Lib->>UI: opens instrumentation,<br/>enters physical location,<br/>sets condition = GOOD
    UI->>Server: PUT /api/sheets/{sheetId}/instrumentations/{id}
    Server-->>UI: saved
```

## Flow 2: Concert programme check

The conductor checks what the ensemble can play and builds a setlist.

```mermaid
sequenceDiagram
    actor Cond as Conductor
    participant UI as SAM UI
    participant Server as SAM Server

    Cond->>UI: opens Sheets list
    UI->>Server: GET /api/sheets?ensemble={id}
    Server-->>UI: sheets + snapshot badges
    UI-->>Cond: list with COMPLETE / PLAYABLE / INCOMPLETE badges

    Cond->>UI: clicks incomplete piece
    UI->>Server: GET /api/sheets/{id}/coverage?ensemble={id}
    Server->>Server: live evaluation
    Server-->>UI: coverage detail<br/>(missing voices, score breakdown)
    UI-->>Cond: shows coverage detail

    Cond->>UI: creates setlist
    UI->>Server: POST /api/sheet-collections
    Cond->>UI: adds pieces
    UI->>Server: POST /api/sheet-collections/{id}/items
    Server-->>UI: setlist ready
```

## Flow 3: Musician gets their parts

A member with a linked login and an active seat, with released-only reading on
(`SAM_ACCESS_RELEASED_ONLY`, [Access Control](../concepts/access-control.md)): they read the
collections released to their ensemble, inside their visibility window, and the pieces in them.

```mermaid
sequenceDiagram
    actor Mus as Musician
    participant UI as SAM UI
    participant Server as SAM Server

    Mus->>UI: logs in, home page
    UI->>Server: GET /api/me/access
    Server-->>UI: archive access, seat,<br/>own and stand-in instruments
    UI->>Server: GET /api/me/collections
    Server->>Server: collections released to the<br/>caller's ensembles, window holds today
    Server-->>UI: upcoming first, then by name
    UI->>Server: GET /api/me/collections/next-concert
    Server-->>UI: soonest dated setlist (204: none)
    UI->>Server: GET /api/sheet-collections/{id}/items
    Server-->>UI: its programme with the own parts
    UI-->>Mus: next concert, their collections,<br/>"Zum Anspielen", My Parts

    Mus->>UI: opens a collection
    UI->>Server: GET /api/sheet-collections/{id}
    Server->>Server: requireVisible<br/>(hidden = 404)
    Server-->>UI: collection
    UI->>Server: GET /api/sheet-collections/{id}/items
    Server->>Server: own and stand-in parts per piece,<br/>parts a substitute doesn't read left out
    Server-->>UI: items with myInstrumentations /<br/>standInInstrumentations
    UI-->>Mus: programme, own parts highlighted

    alt one part
        Mus->>UI: opens a part file
        UI->>Server: GET /api/documents/{id}
        Server->>Server: document checked against its own sheet
        Server-->>UI: file (404 if not readable)
    else the whole programme
        Mus->>UI: "Download my parts"<br/>(ZIP, with stand-in parts, or one PDF)
        UI->>Server: GET /api/sheet-collections/{id}/my-parts?standIn=&format=
        Server->>Server: caller's parts in setlist order,<br/>only the files they read
        Server-->>UI: ZIP or merged PDF<br/>(204 when no part has a file)
    end
    UI-->>Mus: file download
```

Outside a collection, the *My Parts* page (`GET /api/me/parts`) lists every readable piece with a
part for their instruments, and where the printed copy of each part is. Members with full
archive access, and everyone while released-only reading is off, also search the whole archive
(`GET /api/sheets?q=`).

## Flow 4: Share creation and guest access

A librarian, admin or conductor shares a setlist with a substitute who has no login, limited
to the substitute's instrument ([Shares](../../features/shares.md)).

```mermaid
sequenceDiagram
    actor Lib as Librarian or conductor
    participant UI as SAM UI
    participant Server as SAM Server
    actor Guest

    Lib->>UI: collection → Share
    UI->>Server: GET /api/sheet-collections/{id}/instruments
    Server-->>UI: instruments with parts,<br/>number of pieces each
    Lib->>UI: picks expiry,<br/>optionally "Only parts for" instruments
    UI->>Server: POST /api/shares<br/>(resource, expiresAt, instrumentIds)
    Server->>Server: create token, creator = caller,<br/>store instrument limit
    Server-->>UI: ShareResponse
    UI-->>Lib: public URL shown

    Lib->>Guest: sends the link,<br/>e.g. via a messenger

    Guest->>UI: opens /share/{token} (no login)
    UI->>Server: GET /api/public/shares/{token}
    Server->>Server: unknown = 404,<br/>expired/revoked = title only
    Server-->>UI: PublicShareInfo<br/>(only the limited instruments' parts)
    UI-->>Guest: programme, every piece,<br/>"No part for it" where none

    Guest->>UI: downloads one part or all
    UI->>Server: GET /api/public/shares/{token}/download[/{instrumentationId}]
    Server->>Server: validate token,<br/>another instrument's part = 403,<br/>full scores filed under a part left out
    Server->>Server: event_log SHARE_ACCESSED<br/>(shareTokenId set,<br/>userId/username null)
    Server-->>UI: part file or ZIP
    UI-->>Guest: file download
```

The landing page itself is not logged; downloads, the programme PDF (`/toc`) and single
sheet attachments are. Links to a single part or a sheet work the same way, without the
instrument limit (400 if one is given).
