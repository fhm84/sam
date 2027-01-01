# Privacy

What personal data a SAM instance holds, where it goes and how long it stays, and a template for
the ensemble's privacy policy. For whoever runs SAM: under the GDPR, the operator (usually the
club) is the controller, not SAM's authors.

This page is general information, not legal advice. Have someone who knows data protection check
the final text.

## Personal data in SAM

| Data | Where | Kept |
|---|---|---|
| Members: name, email, mobile, notes, instruments, ensemble seats, link to their login | `members`, `persons` and seats | Until deleted, or 12 months after leaving (`SAM_MEMBERS_RETENTION_MONTHS`); see [Members](features/members.md#retention) |
| Logins: name, email address, passkeys, groups | Login provider (Pocket ID or Keycloak) | Until an admin deletes the user there; deleting the member in SAM doesn't |
| Joining and leaving an ensemble: who, when, and which login changed it | `event_log` | 12 months; deleted with the member |
| Favourites | `user_favorites` | Until the member leaves |
| Downloads, exports, AI use: who, what, when | `event_log` | 12 months; anonymised when the member leaves ([Event Log](features/event-log.md#retention)) |
| **Changes: which login changed what, when** | `REVINFO.user_id` and the `_AUD` tables ([Audit](architecture/concepts/audit.md)) | **No limit.** Erasing a member deletes the history of their profile, but their user ID stays on the changes they made |
| Creator of a collection or share link (user ID) | `sheet_collections`, `shares` | As long as the collection or link; revoked links stay in the table |
| Requests: IP address, address requested, browser | Caddy's access log ([ADR-0017](architecture/decisions/adr-0017-edge-access-log.md)) | 14 days |
| Everything above except the access log | [Backups](architecture/production-setup.md#5-backups-a-second-machine-pulls-from-the-server) | On the server: the newest 7. On the backup machine: as long as **you** keep them |

The user ID on a change is a random identifier. Once the member and the login are gone, SAM can't
connect it to a name any more, but older backups can.

**Composers and arrangers** are personal data too while they live, usually published. A band
member credited on a sheet stays in the catalogue by name when their profile is deleted.

## What goes to the AI provider

Only when a librarian, admin or conductor starts one of these features; SAM sends nothing on its
own. The published image talks to OpenAI ([context](architecture/context.md)).

| Feature | Sent |
|---|---|
| [Classification](features/ai-classification.md) | Text of page 1, or for a scan its top 20 % and bottom 15 % as a picture. With `SAM_CLASSIFICATION_AGENTIC=true` also similar titles, persons and instruments from the archive, which can include band members' names |
| [Enrichment](features/ai-enrichment.md) | The piece's metadata: title, composer, arranger, publisher, tags, **notes** and the like |
| [Setlist assistant](features/ai-setlist-assistant.md) | The goal as typed, the setlist's titles and composers, and up to 20 matching pieces per search, each with the dates and names of its past setlists |
| Programme text | Title, composer, genre and **notes** of the piece it introduces |

Members' contact details, logins and seats are never sent. A name written or stamped on page 1, or
typed into a piece's notes, is: keep personal remarks out of the notes.

## Before members log in

- [ ] Sign a data processing agreement with every company that handles this data for you: the
      host of a rented server, the AI provider, the mail provider for login codes. Check where they
      process it, how long they keep it and whether they use it for training.
- [ ] Decide how long the backup machine keeps backups, and write that period into the policy.
- [ ] Add SAM to the club's record of processing activities.
- [ ] Publish the policy and link it: `SAM_BRANDING_PRIVACY_URL`, and the imprint with
      `SAM_BRANDING_IMPRINT_URL`, in `.env`. Both show at the foot of every page and of the share
      page ([Band Branding](features/branding.md)). The login page belongs to the login provider and
      doesn't show them.

## Template for the privacy policy

Fill in the `<…>`, and remove what doesn't apply. The periods are SAM's defaults: change them if you
set `SAM_MEMBERS_RETENTION_MONTHS` in `.env`, or `SAM_EVENT_LOG_RETENTION_MONTHS` in the compose
file, which doesn't pass it on by itself.

> **Sheet music archive (SAM).** The controller is `<club, address, contact>`.
>
> **What we store and why.** To give members access to sheet music, we store your name, your login
> (user ID, username and email address at our login service), and the contact details, instruments
> and ensemble seats the music librarian records. We store the sheets you mark as favourites,
> visible only to you. When you download or export sheet music or use an AI feature, we log who did
> it, what, and when (without IP addresses). We also log when you join or leave an ensemble. When you
> change something in the archive, we record
> your user ID with the change, so that mistakes can be traced and undone. To detect and investigate
> attacks, the web server logs every request with your IP address, the time, the address requested
> and your browser.
>
> **Legal basis.** `<for example: your membership (Art. 6(1)(b) GDPR) for access to the music; our
> legitimate interest in a secure and correct archive (Art. 6(1)(f) GDPR) for the logs and the
> change history>`.
>
> **Who receives data.** `<host of the server>` and `<mail provider>` process data for us. To read
> title pages and suggest details of a piece, we send information about the sheet music to
> `<AI provider, country, basis for a transfer outside the EU>`, but no contact details or logins of
> members.
>
> **How long we keep it.** Member data is deleted 12 months after you leave, favourites when you
> leave. Log entries are deleted after 12 months, and no longer carry
> your name once you leave; the web server's entries are deleted after 14 days. The change history
> stays with the archive, but only with your user ID. Backups are deleted after `<period>`; until
> then they can still contain deleted data.
>
> **Your rights.** You can see your member data and favourites under *My data* and your logged
> activity under *My activity*. You have the right to access, correction, deletion, restriction and
> data portability, and to object to processing based on our legitimate interest: contact
> `<music librarian or data protection contact>`. You can also complain to a data protection
> authority, for example `<authority of your state>`.

## When someone asks

| Request | What to do |
|---|---|
| **What do you have about me?** | *My data* and *My activity* show most of it. Also check the login provider's user page, and changes under their user ID (`REVINFO`, only by SQL) |
| **Correct it** | Member form; the email address of the login at the login provider |
| **Delete it** | Delete the member in SAM and the user at the login provider. Note the date: after a restore from an older backup, [both have to be deleted again](architecture/production-setup.md#after-a-restore) |

A breach (a leaked backup, a stolen server): [rotate the secrets](architecture/production-setup.md#7-rotating-keys-and-secrets)
and check whether it must be reported to the authority within 72 hours (GDPR Art. 33).

## Related

- [Copyright and Operator Responsibilities](operator-responsibilities.md) — the rights in the sheet music
- [Security](architecture/concepts/security.md) — who may read personal data in SAM
- [ADR-0004](architecture/decisions/adr-0004-no-ip-logging.md) — why the event log holds no IP addresses
