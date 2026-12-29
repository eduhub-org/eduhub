---
title: Event-Ankündigungen einrichten
slug: organizers/event-announcements
audience: [admin]
order: 70
language: de
summary: Wie Admins den News Room und die Approver für Event-Ankündigungen festlegen, pro Organisation bestimmen, ob ihre Events angekündigt werden, die Entwürfe auf der Seite News-Entwürfe freigeben oder ablehnen, wann freigegebene Ankündigungen gepostet werden, und wie Korrekturen und Absage-Hinweise im Thread erscheinen.
---

Eine **Event-Ankündigung** stellt ein öffentliches Event ein paar Tage vor seinem ersten Termin im **News Room** vor, einem Raum auf dem opencampus.sh-Chatserver. Die Fakten (wann, wo, wer spricht, was Du mitnimmst, der Link) kommen immer aus dem Event selbst; nur eine kurze Einleitung wird generiert. Gepostet wird erst, wenn ein **Approver** den Entwurf freigegeben hat. Die Einstellungen dafür nehmen Admins an zwei Stellen vor; die Entwürfe stehen auf der Seite **News-Entwürfe**.

## News Room und Approver

Unter **Einstellungen** → **Chat** im Bereich **Event-Ankündigungen**:

- **Raum-ID des News Rooms**: die Matrix-Raum-ID des Raums, in dem die Ankündigungen erscheinen. Sie beginnt mit „!“. Du kannst auch einen Link auf den Raum aus Element einfügen; EduHub speichert daraus die Raum-ID. Bleibt das Feld leer, ist die Funktion aus und es wird nichts angekündigt.
- **Approver (E-Mail-Adressen)**: eine Adresse pro Zeile. Diese Personen bekommen neue Entwürfe per E-Mail und entscheiden darüber; die erste Entscheidung zählt.

**Speichern** übernimmt beides. Ist ein Eintrag keine gültige E-Mail-Adresse oder die Raum-ID ungültig, wird nichts gespeichert und EduHub zeigt Dir den fehlerhaften Eintrag.

## Welche Organisationen angekündigt werden

Unter **Einstellungen** → **Organisationen** klappst Du die Zeile einer Organisation auf und setzt im Bereich **Freigeschaltete Funktionen** den Haken bei **Events in opencampus News ankündigen**. Nur für die Events dieser Organisationen entstehen Entwürfe. Neue Organisationen haben den Haken nicht; für opencampus.sh ist er gesetzt.

## Wann ein Entwurf entsteht

Jeden Morgen um 9 Uhr prüft EduHub die Events. Sieben Tage vor dem ersten Termin entsteht ein **Entwurf**, wenn

- das Event und sein Programm veröffentlicht sind,
- seine Organisation den Haken bei **Events in opencampus News ankündigen** hat,
- sein erster Termin noch bevorsteht und
- eine Raum-ID für den News Room eingetragen ist.

Wird ein Event erst später angelegt oder veröffentlicht, entsteht sein Entwurf am nächsten Morgen. Jedes Event bekommt pro News Room nur einen Entwurf.

Die Einleitung schreibt ein Sprachmodell, und zwar nur aus der **Kurzbeschreibung** und den beiden **Info-Blöcken** des Events: auf Deutsch, bei englischen Events auf Englisch. Alle Approver bekommen eine E-Mail mit einem Link auf die Seite **News-Entwürfe**.

## News-Entwürfe

Die Seite **News-Entwürfe** findest Du im Menü unter **Verwaltung**. Jeder Eintrag zeigt das Event, seinen ersten Termin, den Status, wer wann entschieden hat, und eine Vorschau der vollständigen Ankündigung, so wie sie gepostet würde:

- Titel und Einleitung
- 📅 alle Termine, bei mehr als vier Terminen „ab <Datum>, N Termine“
- 📍 der Ort; bei Online-Terminen steht dort nur „Online“, nie der Meeting-Link
- 🎤 die Referent:innen der Termine
- **Das nimmst Du mit** aus den Lernzielen
- der Link zur Eventseite

Eine Zeile, für die das Event keine Angaben hat, fehlt. Termine, Ort und Referent:innen kommen immer aktuell aus dem Event: Änderst Du sie dort, ändert sich auch die Vorschau.

## Freigeben oder ablehnen

Solange über einen Entwurf noch niemand entschieden hat, steht über der Vorschau seine **Intro**:

- Du kannst das Intro bearbeiten. Die Vorschau zeigt Deine Änderung kurz nachdem Du aufhörst zu tippen. Nur das Intro stammt vom Sprachmodell; prüf es auf Angaben, die nicht im Event stehen.
- **Freigeben** gibt den Entwurf mit dem Intro frei, so wie es gerade im Feld steht.
- **Ablehnen** lehnt ihn ab; das Event wird dann nicht angekündigt.

Beides fragt vorher nach und lässt sich danach nicht mehr ändern. Die erste Entscheidung zählt: Hat schon jemand anderes entschieden, wird Deine Entscheidung nicht gespeichert und die Seite zeigt die getroffene. Danach stehen beim Eintrag der Status und **Entschieden von <Name> am <Datum>**.

Wurde der News Room nach dem Entwurf geändert oder ausgeschaltet, lässt sich der Entwurf nicht mehr freigeben. Für einen neuen News Room entsteht am nächsten Morgen ein neuer Entwurf.

Ein abgelehnter Entwurf bleibt abgelehnt, auch wenn Du das Event änderst. Nur wenn sich sein erster Termin danach verschiebt, entsteht ein neuer Entwurf, sobald der neue erste Termin höchstens sieben Tage entfernt ist, und die Approver bekommen wieder eine E-Mail.

Hat sechs Tage vor dem ersten Termin, am Tag vor dem Posten, noch niemand entschieden, bekommen alle Approver einmal eine Erinnerung per E-Mail. Ohne Freigabe wird nichts gepostet.

## Posten

Eine freigegebene Ankündigung postet der **News-Bot**, ein eigenes Chat-Konto, das nur dort posten darf, im News Room:

- um 9:00 Uhr fünf Tage vor dem ersten Termin,
- sofort, wenn Du sie erst nach diesem Zeitpunkt freigibst,
- aber nie später als 24 Stunden vor dem ersten Termin. Eine später freigegebene Ankündigung wird nicht gepostet.

Die Fakten werden beim Posten aus dem Event übernommen; Änderungen bis dahin sind also enthalten. Danach steht beim Eintrag **Im News Room gepostet am <Datum>**.

Schlägt das Posten fehl, etwa weil der News-Bot nicht im Raum ist oder sein Zugangstoken fehlt, zeigt der Eintrag den Status **Fehlgeschlagen** und den Grund. Behebe die Ursache; am nächsten Morgen um 9:00 Uhr versucht EduHub es erneut, solange der erste Termin mehr als 24 Stunden entfernt ist.

## Korrekturen und Absagen

Nach dem Posten prüft EduHub jeden Morgen um 9:00 Uhr die angekündigten Events, solange noch Termine bevorstehen oder wenn alle Termine gelöscht wurden. Korrekturen gibt es nur bis zum Beginn des ersten Termins.

**Korrekturen:** Ändern sich Uhrzeit oder Ort des ersten Termins, antwortet der News-Bot im Thread der Ankündigung, zum Beispiel mit

- „⚠️ Neue Uhrzeit: Do., 14.01.2027, 18:00–20:00“ oder
- „⚠️ Neuer Ort: Wissenschaftspark, Kiel“,

bei englischen Events auf Englisch. Eine Korrektur braucht keine Freigabe, weil sie keinen generierten Text enthält. Alle Approver bekommen eine E-Mail mit dem geposteten Text. Dieselbe Änderung wird nur einmal korrigiert. Weil EduHub nur einmal am Tag prüft, kann eine Korrektur bis zu einem Tag später erscheinen. Andere Änderungen, etwa an Referent:innen oder weiteren Terminen, lösen keine Korrektur aus.

**Absagen:** Wird ein angekündigtes Event oder sein Programm nicht mehr veröffentlicht, postet EduHub nichts von selbst. Alle Approver bekommen einmal eine E-Mail, und der Eintrag auf der Seite **News-Entwürfe** zeigt, dass das Event nicht mehr veröffentlicht ist. Fällt das Event aus, klickst Du dort auf **Absage-Hinweis im Thread posten**. Nach einer Rückfrage antwortet der News-Bot im Thread der Ankündigung mit „⚠️ Abgesagt: Dieses Event findet nicht wie angekündigt statt.“ (bei englischen Events auf Englisch). Das geht nur einmal; danach steht beim Eintrag **Absage-Hinweis im Thread gepostet am <Datum>**, und es werden keine Korrekturen mehr gepostet. Schlägt das Posten fehl, etwa weil der News-Bot nicht im Raum ist, sagt EduHub das, und Du kannst es noch einmal versuchen.
