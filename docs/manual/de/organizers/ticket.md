---
title: Ein Ticket einrichten
slug: organizers/ticket
audience: [organizer, admin]
order: 25
language: de
summary: Der Ticket-Reiter eines Kurses mit direkter Anmeldung, Ticketarten mit ihren Preisen, kostenfreie Ticketarten, die höchste Zahl an Tickets pro Bestellung, die Checkliste vor dem Veröffentlichen, der Verkauf und der Preis auf der Kursseite.
---

Ein **Ticket** ist das, was eine Person bei der Anmeldung zu einem Kurs wählt. Vorerst besteht es aus **Ticketarten** (Ticket Tiers), zum Beispiel „Studierende“, „Regulär“ und „Förderticket“, jede mit eigenem Preis. Wer sich anmeldet, wählt genau eine; ihr Preis ist das, was für die Teilnahme gezahlt wird.

## Der Ticket-Reiter

Kurse mit direkter Anmeldung haben auf ihrer Verwaltungsseite den Reiter **Ticket**. Links bearbeitest Du die Ticketarten; rechts, immer im Blick, stehen die Checkliste, der Button **Kurs veröffentlichen** und eine Vorschau **So sieht es beim Kauf aus**. Vorschau und Checkliste folgen jeder Änderung sofort.

## Ticketarten und Preise

- **Ticketart hinzufügen** legt eine Zeile an. Gib ihr einen Namen und einen Preis in Euro; Nachkommastellen gehen mit Komma oder Punkt (zum Beispiel `12,50` oder `12.50`).
- Namen und Preise werden gespeichert, wenn Du das Feld verlässt. Ein Betrag, der kein gültiger Preis ist, wird markiert und nicht gespeichert, und der Kurs lässt sich erst veröffentlichen, wenn Du ihn korrigiert hast.
- Mit den Pfeilen verschiebst Du eine Ticketart nach oben oder unten; in dieser Reihenfolge sehen sie die Käufer:innen. Der Papierkorb löscht sie, nachdem Du bestätigt hast.

## Kostenfreie Ticketarten

Eine Ticketart darf 0 € kosten, zum Beispiel für kostenfreie Plätze neben bezahlten. Ist mindestens ein anderer Preis des Kurses höher als 0, ist der Kurs kostenpflichtig, und eine Ticketart für 0 € braucht das Häkchen **Diese Ticketart ist absichtlich kostenlos**. So verschenkt ein vergessener Preis keine Plätze. Änderst Du den Preis, verschwindet das Häkchen wieder.

## Tickets pro Bestellung

Wer kauft, kann in derselben Bestellung weitere Personen anmelden. Unter **Weitere Optionen** unter den Ticketarten legst Du mit **Höchstens Tickets pro Bestellung** fest, wie viele Personen eine Bestellung umfassen darf, die kaufende Person mitgezählt, wenn sie selbst teilnimmt; ohne Änderung sind es 10. Das Feld wird gespeichert, wenn Du es verlässt.

## Checkliste und Veröffentlichen

Die Checkliste nennt alles, was noch zu klären ist, zum Beispiel **Lege mindestens eine Ticketart an.** oder eine Ticketart ohne Namen. Solange sie etwas nennt, bleibt **Kurs veröffentlichen** gesperrt. Zeigt sie **Bereit zur Veröffentlichung**, können Admins und Org-Admins den Kurs direkt dort veröffentlichen. Kursleitungen sehen die Checkliste auch; für sie veröffentlichen Admins und Org-Admins den Kurs.

**Ausgewählte veröffentlichen** unter **Kurse verwalten** prüft dasselbe: Ein Kurs, dessen Ticket noch offene Punkte hat, wird nicht veröffentlicht, und die Meldung nennt ihn. Kurse ohne Ticket werden wie bisher veröffentlicht.

## Verkauf

Sobald der Kurs veröffentlicht ist, öffnet **Jetzt registrieren** auf der Kursseite die Kaufseite mit diesen Ticketarten: siehe [Ein Ticket kaufen](../participants/registration.md#ein-ticket-kaufen). Die Vorschau im Ticket-Reiter ist genau diese Seite; Du kannst dort probehalber auswählen, aber nicht weitergehen. EduHub prüft das Ticket beim Kauf noch einmal, sodass ein Kurs, dessen Ticket noch offene Punkte hat, nichts verkauft, auch wenn er veröffentlicht ist. Eine Ticketart, die schon gekauft wurde, lässt sich nicht mehr löschen. Wer ein Ticket gekauft hat, steht in der Teilnehmendenliste wie alle anderen, die sich direkt registriert haben. Hat jemand anderes das Ticket gekauft, nennt die Spalte **Gekauft von** die kaufende Person, mit einem Link, um ihr zu schreiben; der CSV-Export hat dafür die Spalten **Gekauft von** und **E-Mail der Käufer:in**. Wer von jemand anderem angemeldet wurde, bekommt eine E-Mail, wer sie angemeldet hat, sobald die Bestellung bezahlt ist; ohne Konto ist sie Gast. Die Produkte und Preise der Ticketarten in Stripe werden automatisch aktuell gehalten.

## Der Preis auf der Kursseite

Sobald ein Kurs mit direkter Anmeldung Ticketarten hat, zeigt die Kursseite deren Preise statt des Grundpreises: bei bis zu drei Ticketarten jede mit ihrem Preis, sonst „ab“ dem günstigsten Preis.
