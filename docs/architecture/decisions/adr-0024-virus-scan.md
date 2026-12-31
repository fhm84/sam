# ADR-0024: Uploads are scanned by ClamAV, and refused when they can't be

**Status:** accepted

## Context

Only librarians, admins and conductors upload, so the risk isn't an attacker from outside. It is
an infected file from somewhere else (a publisher's mail, a download) that SAM then hands to
musicians from the band's own address, as a download or through a share link. The allow-list of
file types doesn't help against a harmful PDF.

## Decision

- **ClamAV, as a container of its own.** `sam-server` sends each file over an internal network.
  A small client of our own speaks its protocol (`ClamAvScanner`, one command): it needs no
  library, and tells "infected" from "not scanned" as strictly as we want.
- **Opt-in** (`sam.antivirus.enabled`). ClamAV needs more memory than the rest of SAM together;
  small installations and development go without.
- **Fail closed.** Only a plain "OK" counts as clean. An upload that couldn't be scanned
  completely (ClamAV doesn't answer, runs into a limit, takes too long) is refused with 503.
  Reading and downloading go on, and `sam-server` starts and stays ready without ClamAV.
- **The stored file is scanned, right after the write,** before anything else opens it. ClamAV
  answers only once it has the whole file, so scanning the upload on its way in gains nothing.
  Reading it back through the storage wrapper also works for S3 and encrypted storage
  ([ADR-0011](adr-0011-stored-document-encryption.md)). A refused file is deleted at once.
- **Files that are already stored are never deleted automatically.** An admin
  can have them scanned; a finding is reported, and the admin decides: scanners raise false alarms,
  and the file may be the only copy.
- **The stored files are scanned again once a month,** at night: new signatures find malware in old
  files, and nobody would think of the button. A finding raises an alert for a week at most, so that
  a file kept as a false alarm doesn't hide other problems.
- **PDFs that need a password to open are accepted.** ClamAV can't look inside, but refusing them
  (`AlertEncrypted`) would turn away legitimate files. A password that only forbids printing or
  copying doesn't get in ClamAV's way.

## Consequences

- An upload takes longer: ClamAV needs about 4 seconds for 50 MB of scans. Once a day, uploads
  wait about 10 seconds more while ClamAV loads new signatures; loading them next to the old ones
  would avoid that, for twice the memory.
- While ClamAV is down, nobody can upload. The restart policy brings it back when it dies, and the
  Configuration page and the alerts show it, as well as signatures that no longer update.
- A scanner that knows signatures finds known malware, not a new, targeted attack. Nor
  does it find anything in a PDF that needs a password to open.
- ClamAV's size limit has to stay above SAM's largest upload (`docker/clamav/clamd.conf`).

Set up: [Production Setup](../production-setup.md#virus-scan-optional). How an upload runs:
[Storage & Deduplication](../concepts/storage-and-deduplication.md).
