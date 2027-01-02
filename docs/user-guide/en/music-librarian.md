# Managing sheet music with SAM

*For music librarians. The pictures come from a test environment with example data. Signing in, the
start page and the menu are explained in [Getting started](getting-started.md); this page is about
what only you can do.*

A computer works best: tables and scans need room. But everything works on a tablet or phone, too.

**How it fits together:** A **piece** has **parts**, and each part has its scan. Pieces go into a
**collection**: a setlist for a concert, or a folder. Only when you **release** the collection to an
**ensemble** do its members see the music, each of them their own parts first.

<img src="images/librarian-home.png" alt="Start page: next concert and the inbox with activity and quick upload" width="720">

The start page shows the next concert and two tabs below it:

- **“Inbox”:** how many uploaded documents belong to no piece yet, what happened in the archive
  lately, and **“Quick upload”** for new scans. **“No archive location”** appears once at least one
  part has an archive location.
- **“Ensemble”:** the **coverage**, i.e. how many pieces of the archive the ensemble can play and
  which voices are missing most often. The [conductors' guide](conductor.md#1-what-can-the-ensemble-play)
  explains the numbers.

## 1. Add a new piece

<img src="images/librarian-new-piece.png" alt="Form for a new piece" width="720">

1. **“Sheets” → “New piece”**.
2. Enter the **title** and, if you can, the **composer**, **arranger**, **genre** and **publisher**.
   If a person isn't in the list, add them with the **+** beside it.
3. The **duration** is under **“Edition and performance”**. Enter it if you know it: SAM uses it to
   work out how long a programme takes.
4. **“Save”**.

“This piece already exists”? Then the archive has it already, with the same title, composer, arranger
and publisher.

SAM then asks whether to **“enrich”** the piece **“with AI suggestions”**. That is optional: you see
the suggestions first and decide what to take.

## 2. Add its parts

<img src="images/librarian-take-over-parts.png" alt="Take over parts: usual parts to tap" width="720">

On the piece's page, the parts are called **“Instrumentations”**. You don't have to type them in one
by one:

- **“Usual parts”** suggests what other pieces of the publisher or the archive have. Chosen ones have
  a tick; tap what is missing or too much.
- **“Same as another piece”** takes the parts of a piece you pick.
- **“From an ensemble”** takes the ensemble's instruments. You add numbers such as 1. and 2.
  yourself afterwards.

**“Take over”** creates them. Add a single part with **“New instrumentation”**, or many at once with
**“Several”**.

The **pencil** beside a part opens it. For printed music, enter the **archive location** (e.g.
“Cabinet A / Shelf 3”) and the **condition** there. Members see the archive location under “My parts”.

## 3. Add the scans

<img src="images/librarian-assign-scans.png" alt="Assigning scans to parts, suggested from the file name" width="720">

1. On the piece's page, drop **all scans at once** into the dashed area above the parts.
2. SAM suggests from the **file name** what goes where. The file is on the left, its **target** on the
   right. Check above all where it says **“please check”**.
3. If the file name says nothing (“scan_0012.pdf”), choose the target yourself or click **“Analyse
   with AI”**.
4. **“Assign …”**. Nothing is saved before that.

**Tip:** Name the files after instrument and number when you scan them, e.g. “Clarinet 1.pdf”. Then
the suggestions are nearly always right.

<img src="images/librarian-parts-with-files.png" alt="List of parts: 4 of 8 parts have a file" width="720">

Afterwards you see which parts still have no file: they are marked **“missing”**, and **“Only without
a file”** shows just those.

The **AI** reads the file's content. It runs only when you start it, and it needs an AI service to be
set up. Without one, everything can be done by hand.

## 4. Uploads: files without a piece

<img src="images/librarian-uploads.png" alt="Uploads with two selected documents" width="720">

Under **“Uploads”** you upload files that you want to sort in later.

- **Several for one piece:** tick them, **“Assign”**, choose the piece, then go on as in step 3.
- **The piece doesn't exist yet:** the icon with the stars, **“Classify with AI”**, reads the document
  and fills in a form: piece, composer, instrument. Check it and click **“Apply”**.

The files of a deleted piece end up here, too. Delete them here if you no longer need them.

## 5. Put a setlist together

<img src="images/librarian-new-setlist.png" alt="Form for a new setlist" width="480">

1. **“Collections” → “New collection”**, type **“Setlist”**. For anything without a date, such as the
   repertoire, use **“Folder”**.
2. Enter **date**, **start time** and venue: the start page then shows it as the next concert.
3. Choose the **ensemble**. Without one you can't release it.
4. Save, open the collection and fill it with **“Add piece”** and **“Add interval”**. Drag the three
   lines to change the order.
   For several pieces at once, tick them under **“Sheets”** and choose **“Add to collection”** at the
   bottom.

**“Visible from”** and **“Visible until”** limit when members see a released collection, e.g. from
four weeks before the concert until shortly after.

## 6. Release it

<img src="images/librarian-release.png" alt="Question before releasing" width="720">

A new collection is **“Not released”**: only you, the admin and the ensemble's conductors see it.

1. Click **“Release”** on the collection's page.
2. Check which ensemble it is for, and confirm.

From now on the members see the programme and their parts. Whatever you add later they see at once.
**“Withdraw release”** takes the collection away again; music they have downloaded stays on their
devices, of course.

**To try out:** Create a folder for new pieces, release it and choose it as the **“Collection for
trying out pieces”** under “Admin → Ensembles → Edit ensemble”. After that, one click on the play icon
on a piece's page adds the piece to it.

**After the concert:** **“Archive”** takes a collection out of the lists and off the home page
without deleting it. Under “Collections”, the filter **“Archived only”** shows it again, and
**“Bring back”** returns it to the list. Who may see it stays the same; for that, there is
“Withdraw release”. Delete a past setlist only if the concert didn't take place: SAM takes from it
when a piece was last played.

## 7. Members and substitutes

**New member:**

1. **“Members” → “New member”**: name, instruments, contact.
2. **“Admin → Ensembles”**, open the ensemble, **“Add member”**: choose voice and instrument. This
   **seat** decides which music someone sees.
   Someone always plays 2nd trumpet? Under **“Preferred part”**, click the numbers in the order you
   want, for example first **“2.”**, then **“3.”**. Without a choice, all parts of the instrument
   count.
3. `<admin>` creates the login, links it to the member and sends the login link. Without the link to
   the member, “My parts” stays empty.

<img src="images/librarian-substitute.png" alt="Adding a substitute with voice, instrument and end date" width="560">

**Substitute:** When adding them, choose the role **“Substitute”** and enter the last day under
**“Until”**. If the person is new, type their name into the search field and click **“Create member
…”**. A substitute sees only the parts of their instrument, no full score, and nothing after that day.

**Pausing or leaving:** Set the member's status to **“Paused”**: the login stays, but there is no
music meanwhile. **“Former”** unlinks the login at once; SAM deletes the contact data later by itself.

A member's **notes** are for organisational things only, nothing about health.

## 8. Share music without a login

<img src="images/librarian-share.png" alt="Share link, only parts for the Tenorhorn" width="480">

For a last-minute substitute without a login, a link will do:

1. Open the collection, **“Share link”**.
2. Choose the instrument under **“Only parts for”**, otherwise the link contains **every** part.
3. **“Create link”**, copy it and send it. It works for 30 days unless you choose something else.

**Anyone with the link** can download the music. You can **revoke** it at any time under **“My shared
links”**.

## 9. Good to know

- **After the concert:** **“GEMA setlist”** on the setlist's page creates the Excel file for the
  report. For several concerts at once: **“Collections” → “GEMA setlists”**, choose the period and
  download. You get a ZIP file with one Excel file per concert.
- **A member doesn't see their music?** Check in this order: Is the collection released and visible
  right now? Does the member have a seat in the ensemble, with the right instrument? Is the status
  “Active”? Is the login linked?
- **Printed part lost?** Set the part's condition to **“Lost”**.
- **Rights:** Scan and share only what you are allowed to. You record a piece's **rights status**
  under “Rights and GEMA”.
- Questions? **`<admin, contact>`**
