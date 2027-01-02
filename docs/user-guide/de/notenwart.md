# Noten verwalten mit SAM

*Für Notenwartinnen und Notenwarte. Die Bilder stammen aus einer Testumgebung mit
Beispieldaten. Anmelden, Startseite und Menü erklären die [Ersten Schritte](erste-schritte.md);
hier geht es um das, was nur du kannst.*

Am besten arbeitest du am PC: Tabellen und Scans brauchen Platz. Es geht aber alles auch am
Tablet oder Handy.

**So hängt alles zusammen:** Ein **Stück** hat **Stimmen**, jede Stimme hat ihren Scan. Stücke
kommen in eine **Sammlung**: eine Setliste fürs Konzert oder einen Ordner. Erst wenn du die
Sammlung für ein **Ensemble** **freigibst**, sehen dessen Mitglieder die Noten, und zwar jede
und jeder die eigenen Stimmen zuerst.

<img src="images/librarian-home.png" alt="Startseite: nächstes Konzert und der Eingang mit Aktivität und Schnell hochladen" width="720">

Auf der Startseite siehst du das nächste Konzert und darunter zwei Reiter:

- **„Eingang“:** wie viele hochgeladene Dokumente noch zu keinem Stück gehören, was sich im Archiv
  zuletzt getan hat, und **„Schnell hochladen“** für neue Scans. **„Ohne Archivort“** erscheint,
  sobald bei mindestens einer Stimme ein Archivort eingetragen ist.
- **„Ensemble“:** die **Abdeckung**, also wie viele Stücke des Archivs das Ensemble spielen kann und
  welche Stimmen am häufigsten fehlen. Was die Zahlen bedeuten, steht
  [in der Anleitung für Dirigenten](dirigent.md#1-was-kann-das-ensemble-spielen).

## 1. Ein neues Stück anlegen

<img src="images/librarian-new-piece.png" alt="Formular für ein neues Stück" width="720">

1. **„Noten“ → „Neues Stück“**.
2. **Titel** eintragen, dazu möglichst **Komponist**, **Arrangeur**, **Genre** und **Verlag**.
   Fehlt eine Person in der Liste, legst du sie mit dem **+** daneben an.
3. Unter **„Ausgabe und Aufführung“** steht die **Dauer**. Trag sie ein, wenn du sie kennst: Damit
   rechnet SAM aus, wie lange ein Programm dauert.
4. **„Speichern“**.

„Dieses Stück gibt es schon“? Dann ist es mit demselben Titel, Komponisten, Arrangeur und Verlag
bereits im Archiv.

Danach fragt SAM, ob es das Stück **„mit KI-Vorschlägen anreichern“** soll. Das ist freiwillig:
Du siehst die Vorschläge zuerst und entscheidest, was übernommen wird.

## 2. Die Stimmen anlegen

<img src="images/librarian-take-over-parts.png" alt="Stimmen übernehmen: übliche Stimmen zum Antippen" width="720">

Die Stimmen heißen auf der Seite des Stücks **„Instrumentierungen“**. Du musst sie nicht einzeln
eintippen:

- **„Übliche Stimmen“** schlägt vor, was andere Stücke des Verlags oder des Archivs haben.
  Ausgewähltes hat einen Haken; tippe an, was fehlt oder zu viel ist.
- **„Wie ein anderes Stück“** übernimmt die Stimmen eines Stücks, das du aussuchst.
- **„Aus einem Ensemble“** nimmt die Instrumente des Ensembles. Nummern wie 1. und 2. ergänzt du
  danach selbst.

Mit **„Übernehmen“** sind sie angelegt. Einzelne Stimmen ergänzt du mit **„Neue
Instrumentierung“**, mehrere auf einmal mit **„Mehrere“**.

Der **Stift** neben einer Stimme öffnet sie. Dort trägst du für gedruckte Noten den **Archivort**
(z. B. „Schrank A / Fach 3“) und den **Zustand** ein. Den Archivort sehen die Mitglieder unter
„Meine Stimmen“.

## 3. Die Scans dazu

<img src="images/librarian-assign-scans.png" alt="Scans den Stimmen zuordnen, mit Vorschlag aus dem Dateinamen" width="720">

1. Zieh auf der Seite des Stücks **alle Scans auf einmal** in das gestrichelte Feld über den
   Stimmen.
2. SAM schlägt nach dem **Dateinamen** vor, was wohin gehört. Links siehst du die Datei, rechts
   das **Ziel**. Kontrolliere vor allem, wo **„bitte prüfen“** steht.
3. Sagt der Dateiname nichts („scan_0012.pdf“), wählst du das Ziel selbst oder klickst auf
   **„Mit KI analysieren“**.
4. **„… zuordnen“**. Vorher wird nichts gespeichert.

**Tipp:** Benenne die Dateien schon beim Scannen nach Instrument und Nummer, z. B.
„Klarinette 1.pdf“. Dann stimmen die Vorschläge fast immer.

<img src="images/librarian-parts-with-files.png" alt="Stimmenliste: 4 von 8 Stimmen haben eine Datei" width="720">

Danach siehst du, welche Stimmen noch keine Datei haben: Sie sind mit **„fehlt“** markiert, und
**„Nur ohne Datei“** zeigt nur diese.

Die **KI** liest den Inhalt der Datei. Sie läuft nur, wenn du sie startest, und braucht einen
eingerichteten KI-Dienst. Ohne ihn geht alles von Hand.

## 4. Uploads: Dateien, die noch kein Stück haben

<img src="images/librarian-uploads.png" alt="Uploads mit zwei ausgewählten Dokumenten" width="720">

Unter **„Uploads“** lädst du Dateien hoch, die du später einordnen willst.

- **Mehrere für ein Stück:** anhaken, **„Zuordnen“**, das Stück wählen, weiter wie in Schritt 3.
- **Das Stück gibt es noch nicht:** Das Symbol mit den Sternen, **„Mit KI klassifizieren“**, liest
  das Dokument und füllt ein Formular vor: Stück, Komponist, Instrument. Prüf es und klick auf
  **„Anwenden“**.

Hier landen auch die Dateien eines gelöschten Stücks. Brauchst du sie nicht mehr, lösche sie hier.

## 5. Eine Setliste zusammenstellen

<img src="images/librarian-new-setlist.png" alt="Formular für eine neue Setliste" width="480">

1. **„Sammlungen“ → „Neue Sammlung“**, Typ **„Setliste“**. Für alles ohne Termin, z. B. das
   Repertoire, nimmst du **„Ordner“**.
2. **Datum**, **Beginn** und Ort eintragen: So erscheint sie auf der Startseite als nächstes
   Konzert.
3. Das **Ensemble** wählen. Ohne Ensemble kannst du sie nicht freigeben.
4. Speichern, die Sammlung öffnen und mit **„Stück hinzufügen“** und **„Pause hinzufügen“** füllen.
   Die Reihenfolge änderst du durch Ziehen an den drei Strichen.
   Mehrere Stücke auf einmal: Unter **„Noten“** anhaken und unten **„Zu Sammlung hinzufügen“** nehmen.

**„Sichtbar ab“** und **„Sichtbar bis“** begrenzen, wann die Mitglieder eine freigegebene Sammlung
sehen, z. B. von vier Wochen vor dem Konzert bis kurz danach.

## 6. Freigeben

<img src="images/librarian-release.png" alt="Rückfrage vor dem Freigeben" width="720">

Eine neue Sammlung ist **„Nicht freigegeben“**: Nur du, der Admin und die Dirigentinnen und
Dirigenten des Ensembles sehen sie.

1. Auf der Seite der Sammlung auf **„Freigeben“** klicken.
2. Prüfen, für welches Ensemble, und bestätigen.

Ab jetzt sehen die Mitglieder das Programm und ihre Stimmen. Was du danach hinzufügst, sehen sie
sofort. **„Freigabe zurückziehen“** nimmt die Sammlung wieder weg; schon heruntergeladene Noten
bleiben natürlich auf ihren Geräten.

**Zum Anspielen:** Leg einen Ordner für neue Stücke an, gib ihn frei und wähle ihn unter
„Verwaltung → Ensembles → Ensemble bearbeiten“ als **„Sammlung zum Anspielen“**. Danach reicht auf
der Seite eines Stücks ein Klick auf das Abspielen-Symbol, und es ist dabei.

**Nach dem Konzert:** Mit **„Archivieren“** verschwindet eine Sammlung aus den Listen und von der
Startseite, ohne gelöscht zu werden. Unter „Sammlungen“ zeigt der Filter **„Nur archivierte“** sie
wieder, **„Zurückholen“** stellt sie zurück in die Liste. Wer sie sehen darf, ändert sich dadurch
nicht; dafür gibt es „Freigabe zurückziehen“. Lösch eine vergangene Setliste nur, wenn das Konzert
nicht stattfand: Aus ihr weiß SAM, wann ein Stück zuletzt gespielt wurde.

## 7. Mitglieder und Aushilfen

**Neues Mitglied:**

1. **„Mitglieder“ → „Neues Mitglied“**: Name, Instrumente, Kontakt.
2. **„Verwaltung → Ensembles“**, das Ensemble öffnen, **„Mitglied hinzufügen“**: Stimme und
   Instrument wählen. Dieser **Platz** entscheidet, welche Noten jemand sieht.
   Spielt jemand immer die 2. Trompete? Klick unter **„Bevorzugte Stimme“** die Nummern in der
   gewünschten Reihenfolge an, zum Beispiel erst **„2.“**, dann **„3.“**. Ohne Auswahl zählen alle
   Stimmen des Instruments.
3. Den Login legt `<Admin>` an, verknüpft ihn mit dem Mitglied und verschickt den Anmeldelink.
   Ohne Verknüpfung bleibt „Meine Stimmen“ leer.

<img src="images/librarian-substitute.png" alt="Aushilfe mit Stimme, Instrument und Enddatum hinzufügen" width="560">

**Aushilfe:** Beim Hinzufügen die Rolle **„Aushilfe“** wählen und unter **„Bis“** den letzten Tag
eintragen. Ist die Person neu, gib ihren Namen ins Suchfeld ein und klick auf **„Mitglied …
erstellen“**. Eine Aushilfe sieht nur die Stimmen ihres Instruments, keine Partitur, und nach
diesem Tag nichts mehr.

**Pause oder Abschied:** Im Mitglied den Status auf **„Pausiert“** stellen: Der Login bleibt, Noten
gibt es solange keine. **„Ausgeschieden“** trennt den Login sofort; die Kontaktdaten löscht SAM
später von selbst.

In die **Notizen** zu einem Mitglied gehört nur Organisatorisches, nichts zur Gesundheit.

## 8. Noten ohne Login teilen

<img src="images/librarian-share.png" alt="Link teilen, nur Stimmen für Tenorhorn" width="480">

Für eine kurzfristige Aushilfe ohne Login reicht ein Link:

1. Die Sammlung öffnen, **„Link teilen“**.
2. Bei **„Nur Stimmen für“** das Instrument wählen, sonst enthält der Link **alle** Stimmen.
3. **„Link erstellen“**, kopieren und verschicken. Er gilt 30 Tage, wenn du nichts anderes wählst.

**Jeder mit dem Link** kann die Noten herunterladen. Unter **„Meine geteilten Links“** kannst du
ihn jederzeit **widerrufen**.

## 9. Gut zu wissen

- **Nach dem Konzert:** **„GEMA-Setliste“** auf der Seite der Setliste erstellt die Excel-Datei für
  die Meldung. Für mehrere Konzerte auf einmal: **„Sammlungen“ → „GEMA-Setlisten“**, Zeitraum wählen und
  herunterladen. Du bekommst eine ZIP-Datei mit einer Excel-Datei je Konzert.
- **Mitglied sieht seine Noten nicht?** Der Reihe nach prüfen: Ist die Sammlung freigegeben und
  gerade sichtbar? Hat das Mitglied einen Platz im Ensemble, mit dem richtigen Instrument? Ist der
  Status „Aktiv“? Ist der Login verknüpft?
- **Gedruckte Stimme verloren?** Zustand der Stimme auf **„Verloren“** setzen.
- **Rechte:** Scanne und teile nur, was ihr dürft. Den **Rechtestatus** eines Stücks hältst du unter
  „Rechte und GEMA“ fest.
- Fragen? **`<Admin, Kontakt>`**
