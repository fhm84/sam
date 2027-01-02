# Glossary

The words SAM uses for its things, in the app (`ui/src/main/webui/public/i18n/de.json` and
`en.json`), in the [user guide](user-guide/README.md) and in these docs. A new text uses the word
from this page; a new term gets a row here first.

**Rules**

- One word per thing in each language. Where the archive and the musicians used different words
  for the same thing, the musicians' word wins (**Stück** / **piece**, not "Notenblatt" / "sheet").
- German speaks to the user with *du*. English uses British spelling (colour, programme,
  catalogue, organise) and sentence case for labels ("My parts", "Add to collection").
- The **In the code** column names the class or enum, so a text can be traced to what it means.

## Music

| German | English | In the code | Meaning |
|--------|---------|-------------|---------|
| Stück | piece | `SheetMusicEntity` (API: `SheetMusic`) | One piece of music in the archive, with its parts, documents and data (composer, genre, rights) |
| Noten | sheet music; *Sheets* as the archive's name in the menu | — | Music in general, and the archive as a whole ("Noten" / "Sheets" page). Not used for a single piece |
| Stimme | part | `InstrumentationEntity` | The music for one instrument in a piece, e.g. "Tenorhorn (Bb) · 1." Musicians see "Stimme" / "part" |
| Instrumentierung | instrumentation | `InstrumentationEntity` | The same thing when it is edited in the archive (instrument, clef, part label, archive location) |
| Meine Stimmen | My parts | `MyPartsService` | Every piece with a part for the user's instruments, and that part |
| Ersatzstimme | stand-in part | `VoiceOptionType.ALTERNATE` / `FALLBACK` | A part for another instrument that a musician can play when their own is missing |
| Stimmenbezeichnung | part label | `InstrumentationEntity.partLabel` | Tells parts of the same instrument apart ("1.", "2."); written after the instrument, "Horn (F) · 2." (`partLabel()` in the UI) |
| Archivort | archive location | `InstrumentationEntity.physicalLocation` | Where the printed copy is kept (cabinet, shelf, folder) |
| Anhang | attachment | `AttachmentEntity` | A file linked to a piece or a part: the PDF of a part, a full score, audio, a link |
| Dokument | document | `DocumentEntity` | An uploaded file, linked or not yet |
| Uploads | uploads | `DocumentEntity` without attachment | Uploaded files not yet linked to a piece or a part |
| Favorit | favourite | `FavoriteEntity` | A piece the user marked with the star |
| Entdecken | Explore | `/sheets/explore` | Browsing the archive: a surprise pick, tags, shelves |

## Collections and release

| German | English | In the code | Meaning |
|--------|---------|-------------|---------|
| Sammlung | collection | `SheetCollectionEntity` | Pieces (and text blocks) in a given order, of type folder or setlist |
| Ordner | folder | `CollectionType.FOLDER` | A collection without a date, e.g. the repertoire |
| Setliste | setlist | `CollectionType.SETLIST` | The programme of a concert or event, with a date |
| nächstes Konzert | next concert | `NextConcert` | The soonest setlist dated today or later, on the start page |
| Aufführung | performance | `Performance` | A concert or event at which a piece was played: a past setlist, unless it is a draft ([ADR-0025](architecture/decisions/adr-0025-performance-history.md)) |
| gespielt, zuletzt gespielt | played, last played | `Performance` | What the app says about a piece's performances |
| Ort | venue | `SheetCollectionEntity.venue` | Where a setlist's concert or event takes place |
| Programm | programme | items of a collection | The pieces of a collection, in order |
| Pause | interval | `TextCollectionItemEntity` with a `duration` | A text block that takes minutes |
| Zeit zwischen zwei Stücken | time between two pieces | `SheetCollectionEntity.changeover` | For applause and changing sheets; counted in the setlist's clock times |
| freigeben, freigegeben | release, released | `CollectionVisibility.WHOLE_ENSEMBLE` | A collection the members of its ensemble see. Members see only pieces in released collections ([ADR-0021](architecture/decisions/adr-0021-access-model.md)) |
| archivieren, archiviert | archive, archived | `SheetCollectionEntity.archived` | Take a collection out of the lists without deleting it. Only collections: a piece is in the archive either way |
| Freigabe zurückziehen | withdraw release | `CollectionVisibility.ADMINS_ONLY` | Make it invisible to the members again |
| Nicht freigegeben | not released | `CollectionVisibility.ADMINS_ONLY` | Seen by the music librarian, the admin and the ensemble's conductors; the default |
| Entwurf | draft | `CollectionVisibility.PRIVATE` | Seen only by its creator (and the admin) |
| Zeitraum | period | `visibleFrom` / `visibleUntil` | The days a released collection is visible to the members |
| Zum Anspielen | To try out | `EnsembleEntity.trialCollectionId` | The ensemble's collection of new pieces to try |
| neu | new | — | Added in the last two weeks |

"Freigabe" and "freigeben" mean **only** this. Sharing a link is "teilen" (below).

## Sharing and records

| German | English | In the code | Meaning |
|--------|---------|-------------|---------|
| teilen, geteilter Link | share, shared link | `ShareEntity` | A link that opens one piece, part or collection without a login ([ADR-0002](architecture/decisions/adr-0002-resource-scoped-share-tokens.md)) |
| Meine geteilten Links | My shared links | `/shares` page | The links a user created, to see and revoke them |
| Link widerrufen | revoke link | `ShareEntity.revokedAt` | The link stops working |
| Ereignisprotokoll | event log | `EventLogEntity` | Downloads, exports, shared links and AI calls (the admin's view) |
| Meine Aktivität | My activity | `EventLogEntity`, own entries | The same, limited to the user's own entries |
| Meine Daten | My data | `/me/member`, `PersonalDataAccess` | What SAM stores about the user |

## People and ensembles

| German | English | In the code | Meaning |
|--------|---------|-------------|---------|
| Notenwart | music librarian | role `music_librarian` | Looks after the archive; may change everything in it |
| Admin | admin | role `admin` | Runs SAM (configuration, event log) |
| Dirigent | conductor | `EnsembleRole.CONDUCTOR` | Plans the ensemble's collections and may share them |
| Mitglied | member | `MemberEntity` | A person in the band, with contact details, instruments and login |
| Person | person | `PersonEntity` | Anyone credited on a piece (composer, arranger), and every member |
| Ensemble | ensemble | `EnsembleEntity` | A group that plays together, with its voices and members |
| Platz (im Ensemble) | seat | `EnsembleMembershipEntity` | A member's place in an ensemble, as member, guest, substitute or conductor |
| Bevorzugte Stimme | preferred part | `EnsembleMembershipEntity.preferredParts` | Which of their instrument's parts a member plays, by number and best first: "2., sonst 3." / "2., else 3." |
| Aushilfe | substitute | `EnsembleRole.SUBSTITUTE` | Plays in when someone is missing |
| Gast | guest | `EnsembleRole.GUEST` | Plays along for a while |
| Ganzes Archiv sehen | Sees whole archive | `MemberEntity.fullArchiveAccess` | A member who sees every piece, not only the released ones (board, section leaders) |
| Stimmen (des Ensembles) | voices | `EnsembleVoiceEntity` | The parts an ensemble plays, e.g. "1. Trompete"; for each, the instruments that may play it (options) |
| Abdeckung | coverage | `CoverageSnapshotEntity`, `CoverageStatus` | Whether a piece has parts for all of an ensemble's voices |

## Rights

| German | English | In the code | Meaning |
|--------|---------|-------------|---------|
| GEMA | GEMA | `gemaReportable`, `GemaSetlistService` | German collecting society; setlists of performed pieces are reported to it |
| ISWC | ISWC | `iswc` | International code of a musical work |
| Rechtestatus | rights status | `RightsStatus` | Whether a piece may be archived, digitised and handed out |

## Words we don't use

| Instead of | Say | Why |
|------------|-----|-----|
| Notenblatt, Notensatz / sheet (one entry) | Stück / piece | One word for musicians and the archive |
| Freigabe, Freigabelink (for a link) | geteilter Link / shared link | "Freigabe" is the release of a collection |
| Besetzung (for coverage) | Abdeckung / coverage | "Besetzung" is the line-up of an ensemble |
| Eingangskorb, Staging area (as a name) | Uploads | The name in the menu; *Eingang* / *Inbox* is the librarian's tab on the start page |
| Zugriffsprotokoll | Ereignisprotokoll / event log | The name in the menu |
| Setlist (German) | Setliste | One spelling |

## Open points

- **Stimme** means a piece's part and an ensemble's voice. They are the two sides of the same
  thing, and band members say "Stimme" for both, so it stays for now. If it confuses, the
  ensemble's list could be called "Besetzung".
- **Instrumentierung** and **Stimme** name one thing for two audiences.
- The types of a voice option (`PRIMARY`, `ALTERNATE`, `FALLBACK`) are shown untranslated in the
  ensemble settings.
