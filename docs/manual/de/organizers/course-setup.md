---
title: Einen Kurs einrichten
slug: organizers/course-setup
audience: [organizer, admin]
order: 10
language: de
summary: Kurs anlegen, eindeutige Titel, Beschreibung und Einstellungen, Anmeldearten, Zertifikate und Veröffentlichen.
---

## Einen Kurs anlegen

Nur Org-Admins und Admins können Kurse anlegen. Öffne **Kurse verwalten**, wähle den Reiter des Programms, zu dem der Kurs gehört, und klicke auf **Kurs hinzufügen** (oder **Event hinzufügen** / **Degree hinzufügen**). Der Kurs wird sofort als **Unbenannter Kurs** angelegt, mit dem Standard-Anmeldeschluss des Programms und einem Online-Ort. Alles Weitere füllst Du danach aus.

Du kannst den Kurs auch vom [Assistenten](assistant.md) anlegen und seine Texte entwerfen lassen.

### Wenn es noch kein Programm gibt

Jeder Kurs gehört zu einem Programm. Siehst Du noch kein Programm dieser Art, zeigt **Kurse verwalten** das an und bietet **Kursprogramm anlegen** (oder **Veranstaltungsprogramm anlegen** / **Studiengangsprogramm anlegen**). Klicke darauf und bestätige mit **Anlegen**. Verwaltest Du mehrere Organisationen, wählst Du vorher, zu welcher das Programm gehört. Der Knopf erscheint nur, solange keine Deiner Organisationen ein Programm dieser Art hat; danach werden weitere Programme unter **Einstellungen → Programme** angelegt (von Org-Admins, die die Einstellungen verwalten dürfen, und von Plattform-Admins). Das Programm wird als **Neues Programm** angelegt; Titel, Zeiträume und weitere Einstellungen änderst Du danach. Den Knopf siehst Du nur für die Programmarten, die Du verwalten darfst. Sonst bitte einen Plattform-Admin, das Programm anzulegen.

### Kurstitel müssen eindeutig sein

In einem Kurs- oder Degree-Programm braucht jeder Kurs einen eigenen Titel. Groß- und Kleinschreibung und Leerzeichen am Anfang oder Ende zählen nicht als Unterschied. Ist der Titel schon vergeben, siehst Du: „In diesem Programm gibt es schon „…“. Titel müssen innerhalb eines Programms eindeutig sein.“ Event-Programme sind ausgenommen: Mehrere Events dürfen denselben Titel haben.

## Texte und Grunddaten

Auf dem Reiter **Beschreibung** der Verwaltungsseite füllst Du aus:

- **Kurzbeschreibung** (bis zu 500 Zeichen), oben auf der Kursseite.
- **Info-Block 1** und **Info-Block 2**, jeweils mit Überschrift und Text.
- **Wochentag**, **Startzeit** und **Endzeit**, wenn der Kurs regelmäßig stattfindet.
- **Sprache** des Kurses.
- **Max. Teilnehmendenanzahl**. Leer lassen heißt: keine Begrenzung. Ist der Kurs voll, können sich Interessierte nur noch auf die Warteliste setzen.
- **Veranstaltungsort**: Füge mit **Ort hinzufügen** pro Ort einen **Link oder Adresse** hinzu, zum Beispiel ein Online-Meeting oder einen Raum. Den Link zu einem Online-Meeting sehen nur die Teilnehmenden des Kurses (bestätigt, angemeldet oder abgeschlossen), die Kursleitung, Org-Admins mit Berechtigung für das Programm und Admins; alle anderen sehen nur „Online“.

**Lernziele** werden nur bei Kursen mit Leistungsnachweis angezeigt.

### Live-Vorschau

Neben dem Formular siehst Du unter **So sehen andere die Seite** die öffentliche Seite des Kurses, Events oder Degrees, auch bevor sie veröffentlicht ist. Die Vorschau zeigt Deine Eingaben sofort, noch bevor sie gespeichert sind, und umrandet den Teil, den Du gerade bearbeitest. Gespeichert wird weiterhin jedes Feld automatisch.

- Mit **Desktop** und **Handy** wechselst Du die Größe der Vorschau.
- Auf dem Handy wechselst Du mit **Bearbeiten** und **Vorschau** zwischen Formular und Seite. Deine Eingaben bleiben dabei erhalten.
- Die Vorschau zeigt, was Leute sehen, die nicht eingeloggt sind. Anmelden, Bewerben und Kaufen funktionieren dort nicht, und Links führen nirgendwohin.

## Einstellungen in der Kursliste

Weitere Einstellungen ändern Org-Admins und Admins in der aufgeklappten Zeile des Kurses unter **Kurse verwalten**:

- **Anmeldeart**: Schalte **Externe Anmeldung**, **Bewerbungsprozess**, **Fragebogen** oder **Zahlung** ein. Ein Bewerbungsprozess enthält immer einen Fragebogen. Kombinierst Du ihn mit Zahlung, bezahlen die Leute gleich bei der Bewerbung: siehe [Bewerbungen mit Zahlung](paid-applications.md). Die Zeile **Anmeldeart** fasst das Ergebnis zusammen, zum Beispiel „Direkte Zulassung mit kurzem Text“.
- **Bewerbungsfragebogen**: der Formbricks-Fragebogen, mit dem sich Leute auf einen kostenfreien Kurs mit Bewerbungsprozess bewerben. Ist weder hier noch als Standard im Programm einer eingetragen, schreiben sie ein **Motivationsschreiben**. Bei direkter Anmeldung gibt es keinen Formbricks-Fragebogen; dort schreiben die Leute einen kurzen Text, wenn **Fragebogen** eingeschaltet ist.
- **Preise** für kostenpflichtige Kurse legst Du nur im [Ticket](ticket.md) fest. Schaltest Du **Zahlung** ein, führt Dich **Zum Ticket** direkt dorthin. Degrees haben kein Ticket, deshalb lässt sich **Zahlung** bei ihnen nicht einschalten.
- **Teilnehmenden-Chat**: ob der Kurs einen Kurs-Chat hat.
- **Freie Plätze auf der Seite des Angebots anzeigen**.
- **E-Mail-Vorlagen**, darunter, wann die Terminerinnerung verschickt wird: aus, oder 2 Stunden bis 1 Woche vor dem ersten Termin. Bei Kursen mit Bewerbung und Zahlung gibt es zwei E-Mails für eine eingegangene Bewerbung: **Bewerbung erhalten (kostenpflichtig)** mit dem Gesamtbetrag und **Bewerbung erhalten**, wenn es nichts zu bezahlen gab. Endet eine bezahlte Bewerbung, bevor sie angenommen ist, geht **Bezahlte Bewerbung abgelehnt** oder **Bezahlte Bewerbung zurückgezogen** raus, mit dem Betrag, der erstattet wird; **Bewerbung abgelehnt** gilt dort nur, wenn es nichts zu bezahlen gab. Kurse mit direkter Anmeldung, die Tickets verkaufen, nutzen entsprechend **Bezahlung bestätigt** mit dem Gesamtbetrag, auch bei einer Lastschrift, die noch eingezogen wird, und **Registrierung bestätigt**, wenn es nichts zu bezahlen gab. Wer nur Tickets für andere kauft, bekommt **Ticket-Bestellung bestätigt** mit allen Tickets der Bestellung.
- **Bescheinigungen vergeben**: welche Zertifikate der Kurs vergeben kann (Teilnahmenachweis, Leistungszertifikat), die ECTS-Punkte und die **Maximal verpassten Sitzungen**.

## Veröffentlichen

Ein Kurs erscheint erst im Katalog, wenn er veröffentlicht ist. Wähle ihn unter **Kurse verwalten** aus und klicke auf **Ausgewählte veröffentlichen**; mit **Ausgewählte zurückziehen** nimmst Du ihn wieder offline. Ein Kurs oder Event lässt sich erst veröffentlichen, wenn er mindestens eine Kursleitung hat (bei einem Event eine:n Organisator:in) und, falls er ein Ticket hat, dessen Checkliste leer ist (siehe [Ein Ticket einrichten](ticket.md#checkliste-und-veroeffentlichen)). Die Spalte **Veröffentlicht** zeigt veröffentlichte Kurse mit einem grünen Punkt.

## Nächste Schritte

- Lege die Termine des Kurses an: [Termine](sessions.md).
- Sobald sich Leute anmelden: [Anmeldungen bearbeiten](registrations.md).
