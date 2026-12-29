---
title: Ein Ticket einrichten
slug: organizers/ticket
audience: [organizer, admin]
order: 25
language: de
summary: Der Ticket-Reiter eines Kurses mit direkter Anmeldung oder mit Bewerbung und Zahlung, Ticketarten und Extras mit ihren Preisen, Plätze pro Option, weitere Optionen (Info, MwSt., Nur mit, Ausgeblendet), kostenfreie Ticketarten, Fragen beim Kauf, das Widerrufsrecht, die höchste Zahl an Tickets pro Bestellung, die Ticket-Vorlage eines Programms, die Checkliste vor dem Veröffentlichen, der Verkauf, der Button für andere Websites und der Preis auf der Kursseite.
---

Ein **Ticket** ist das, was eine Person bei der Anmeldung zu einem Kurs wählt. Es besteht aus **Ticketarten** (Ticket Tiers), zum Beispiel „Studierende“, „Regulär“ und „Förderticket“, jede mit eigenem Preis, optionalen **Extras** (Add-ons) wie einem Abschlussessen und wahlweise aus **Fragen**, die beim Kauf beantwortet werden. Wer sich anmeldet, wählt genau eine Ticketart und dazu beliebige Extras; zusammen ergeben ihre Preise den Betrag, der gezahlt wird.

Verkaufst Du einen Online-Kurs, plane ihn überwiegend live, sodass Teilnehmende direkt nachfragen können, und schreib das in die Beschreibung. Bezahlte Kurse, die überwiegend aus Videos, Aufzeichnungen oder Selbststudium bestehen, können in Deutschland eine Zulassung als Fernunterricht brauchen; ohne sie ist der Vertrag ungültig. Klär das vor dem Verkauf mit Deiner Organisation.

## Der Ticket-Reiter

Kurse mit direkter Anmeldung und Kurse mit [Bewerbung und Zahlung](paid-applications.md) haben auf ihrer Verwaltungsseite den Reiter **Ticket**. Links bearbeitest Du die Ticketarten und Extras; rechts, immer im Blick, stehen die Checkliste, der Button **Kurs veröffentlichen** und eine Vorschau **So sieht es beim Kauf aus**. Vorschau und Checkliste folgen jeder Änderung sofort.

## Ticketarten und Preise

- **Ticketart hinzufügen** legt eine Zeile an. Gib ihr einen Namen und einen Preis in Euro; Nachkommastellen gehen mit Komma oder Punkt (zum Beispiel `12,50` oder `12.50`).
- Namen und Preise werden gespeichert, wenn Du das Feld verlässt. Ein Betrag, der kein gültiger Preis ist, wird markiert und nicht gespeichert, und der Kurs lässt sich erst veröffentlichen, wenn Du ihn korrigiert hast.
- Mit den Pfeilen verschiebst Du eine Ticketart nach oben oder unten; in dieser Reihenfolge sehen sie die Käufer:innen. Der Papierkorb löscht sie, nachdem Du bestätigt hast.

## Extras

Unter **Extras** legt **Extra hinzufügen** ein Extra mit Namen und Preis an; Du bearbeitest es wie eine Ticketart. Auf der Kaufseite stehen die Extras unter **Extras** und werden einfach angehakt.

## Plätze pro Option

Das Feld **Plätze** neben dem Preis begrenzt, wie viele von einer Ticketart oder einem Extra verkauft werden können, zum Beispiel 40 Plätze beim Abendessen. Lass es leer für keine Grenze. Sobald eine Option eine Grenze oder einen Kauf hat, zeigt die Zeile, wie viele **verkauft** sind, wie viele **im Bezahlvorgang** sind (gerade von jemandem reserviert, der bezahlt) und wie viele noch **frei** sind. Auf der Kaufseite steht **Nur noch 3**, wenn nur noch wenige frei sind, und **Ausverkauft**, wenn keine mehr frei sind. Bei Kursen mit Bewerbung und Zahlung halten diese Grenzen niemanden vom Bewerben ab: siehe [Plätze und Grenzen](paid-applications.md#plaetze-und-grenzen).

## Weitere Optionen

**Weitere Optionen** unter jeder Ticketart und jedem Extra enthält, was selten gebraucht wird:

- **Info für Käufer:innen**: eine Erklärung, die sich über das (i) neben dem Namen öffnet.
- **MwSt.**: wie die Organisation (Standard), 19 %, 7 % oder befreit, zum Beispiel ein Abendessen mit 19 % bei einem steuerbefreiten Kurs. Stripe und die Rechnung zeigen jede Option mit ihrer eigenen MwSt.
- **Nur mit** (nur bei Extras): Das Extra wird nur angeboten, wenn eine der angehakten Ticketarten oder eines der angehakten Extras gewählt ist, zum Beispiel das Abendessen nur mit dem Ticket „Regulär“. Ist nichts angehakt, gibt es das Extra zu jedem Ticket. Ein Extra kann nur von Optionen abhängen, die selbst keine Bedingung haben.
- **Ausgeblendet**: Die Option wird nicht mehr angeboten, bleibt aber im Editor und in bisherigen Käufen erhalten.

## Optionen ändern, wenn schon verkauft wurde

Eine Option, die schon gekauft wurde (oder gerade bezahlt wird), lässt sich nicht mehr löschen: Ihr Papierkorb ist gesperrt, blende sie stattdessen unter **Weitere Optionen** aus. Name und Preis kannst Du weiter ändern; ein neuer Preis gilt nur für neue Käufe, bisherige Käufe behalten ihren Preis.

## Kostenfreie Ticketarten

Eine Ticketart darf 0 € kosten, zum Beispiel für kostenfreie Plätze neben bezahlten. Ist mindestens ein anderer Preis des Kurses höher als 0, ist der Kurs kostenpflichtig, und eine Ticketart für 0 € braucht das Häkchen **Diese Ticketart ist absichtlich kostenlos**. So verschenkt ein vergessener Preis keine Plätze. Änderst Du den Preis, verschwindet das Häkchen wieder.

## Fragen

Unter **Fragen** fragst Du beim Kauf ab, was Du über jede teilnehmende Person wissen musst, zum Beispiel den Studiengang, eine T-Shirt-Größe oder ob Fotos in Ordnung sind. **Frage hinzufügen** legt eine an; das geht, sobald der Kurs eine Ticketart hat.

- Gib den Text der Frage ein und wähle den Antworttyp: **Kurzer Text**, **Langer Text**, **Eins auswählen**, **Mehrere auswählen** oder ein **Ja/Nein-Häkchen**.
- Bei **Eins auswählen** und **Mehrere auswählen** gibst Du die Antworten zur Auswahl ein, eine pro Zeile. Eine solche Frage braucht mindestens zwei.
- **Pflichtfrage** heißt, dass es ohne Antwort nicht weitergeht. Ein Ja/Nein-Häkchen als Pflicht (**Muss angehakt werden**) muss angehakt werden, zum Beispiel als Zustimmung.
- **Nur bei:** beschränkt eine Frage auf bestimmte Ticketarten (oder Zusatzoptionen). Hakst Du nichts an, wird die Frage immer gestellt; hakst Du etwas an, nur denen, die eine davon gewählt haben.
- Texte werden gespeichert, wenn Du das Feld verlässt, alles andere sofort. Mit den Pfeilen änderst Du die Reihenfolge, der Papierkorb löscht eine Frage, nachdem Du bestätigt hast. Bereits gegebene Antworten auf eine gelöschte Frage bleiben gespeichert, werden aber nicht mehr angezeigt.
- Bei einem Kurs, der schon verkauft wird, pausiert eine neue Frage den Verkauf, bis sie ihren Text (und bei einer Auswahlfrage zwei Antworten) hat: EduHub verkauft nur ein Ticket, dessen Checkliste leer ist. Fülle sie also gleich aus.

Frag nicht nach Allergien, Unverträglichkeiten oder anderen Angaben zur Gesundheit: Sie sind besonders geschützt, und wer für andere kauft, kann ihnen nicht für sie zustimmen. Gibt es Essen, frag nur nach der Auswahl, zum Beispiel mit **Eins auswählen**: „Vegan“, „Vegetarisch“, „Mit Fleisch“.

Die Vorschau zeigt die Fragen unter **Über Dich** so, wie Käufer:innen sie sehen, auch Fragen, die nur bei einer bestimmten Ticketart erscheinen.

## Widerrufsrecht

Sobald ein Preis höher als 0 ist, legst Du unter **Widerrufsrecht** fest, ob Verbraucher:innen ihre Bestellung binnen 14 Tagen widerrufen können:

- **14 Tage Widerrufsrecht**: Das ist bei Kursen und Degree-Programmen voreingestellt.
- **Kein Widerrufsrecht: Freizeitveranstaltung mit festem Termin**: Das Gesetz erlaubt das nur für Freizeitangebote wie ein Konzert oder eine Feier. Für Kurse, Workshops und Fachkonferenzen passt es in der Regel nicht. Frag im Zweifel Deine Organisation.

Bei Events ist nichts vorausgewählt: Ein bezahltes Event lässt sich erst veröffentlichen und verkaufen, wenn Du gewählt hast. Die Auswahl wird sofort gespeichert und steht auf der Kaufseite vor der Bezahlung. Eine Änderung gilt nur für neue Bestellungen; bisherige behalten, was beim Kauf galt.

Widerruft jemand, storniert EduHub alle Tickets der Bestellung und erstattet den vollen Betrag, auch wenn schon Termine stattgefunden haben. Du musst nichts tun: siehe [Wenn jemand den Vertrag widerruft](registrations.md#wenn-jemand-den-vertrag-widerruft).

## Tickets pro Bestellung

Wer kauft, kann in derselben Bestellung weitere Personen anmelden. Unter **Weitere Optionen** am Ende des Editors, unter den Fragen legst Du mit **Höchstens Tickets pro Bestellung** fest, wie viele Personen eine Bestellung umfassen darf, die kaufende Person mitgezählt, wenn sie selbst teilnimmt; ohne Änderung sind es 10. Das Feld wird gespeichert, wenn Du es verlässt. Bei Kursen mit Bewerbung und Zahlung gibt es das Feld nicht: Alle bewerben sich nur für sich selbst.

## Checkliste und Veröffentlichen

Die Checkliste nennt alles, was noch zu klären ist, zum Beispiel **Lege mindestens eine Ticketart an.**, eine Ticketart ohne Namen, eine Frage ohne Text oder eine Auswahlfrage mit weniger als zwei Antworten. Solange sie etwas nennt, bleibt **Kurs veröffentlichen** gesperrt. Zeigt sie **Bereit zur Veröffentlichung**, können Admins und Org-Admins den Kurs direkt dort veröffentlichen. Kursleitungen sehen die Checkliste auch; für sie veröffentlichen Admins und Org-Admins den Kurs.

**Ausgewählte veröffentlichen** unter **Kurse verwalten** prüft dasselbe: Ein Kurs, dessen Ticket noch offene Punkte hat, wird nicht veröffentlicht, und die Meldung nennt ihn. Ein Kurs mit **Zahlung** braucht immer ein Ticket. Kostenfreie Kurse mit direkter Anmeldung kannst Du auch ohne Ticket veröffentlichen.

## Verkauf

Sobald ein Kurs mit direkter Anmeldung veröffentlicht ist, öffnet **Jetzt registrieren** auf der Kursseite die Kaufseite mit diesen Ticketarten: siehe [Ein Ticket kaufen](../participants/registration.md#ein-ticket-kaufen). Die Vorschau im Ticket-Reiter ist genau diese Seite; Du kannst dort probehalber auswählen, aber nicht weitergehen. EduHub prüft das Ticket beim Kauf noch einmal, sodass ein Kurs, dessen Ticket noch offene Punkte hat, nichts verkauft, auch wenn er veröffentlicht ist. Wer ein Ticket gekauft hat, steht in der Anmeldeliste wie alle anderen, die sich direkt registriert haben, mit einer Spalte **Ticket** für die gekaufte Ticketart und einer Spalte pro Frage mit der Antwort. Auf schmalen Bildschirmen fehlen einige dieser Spalten: Klappe die Zeile auf, um unter **Ticket** Ticketart, Extras und alle Antworten zu sehen. Die Teilnahmeliste als CSV hat dieselben Spalten. Hat jemand anderes das Ticket für eine Person gekauft, nennt die Spalte **Gekauft von** die kaufende Person, mit einem Link, um ihr zu schreiben, und in der Spalte **Zahlung** steht **Über Käufer:in**, denn die Zahlung steht in deren Zeile; der CSV-Export hat dafür die Spalten **Gekauft von** und **E-Mail der Käufer:in**. Wer von jemand anderem angemeldet wurde, bekommt eine E-Mail, wer sie angemeldet hat, sobald die Bestellung bezahlt ist; ohne Konto ist sie Gast. Die Produkte und Preise der Ticketarten und Extras in Stripe werden automatisch aktuell gehalten.

## Ein Button für Deine Website

Unter **Button für Deine Website**, am Ende des Editors, bekommst Du einen Button, mit dem Du das Ticket auf einer beliebigen anderen Website anbietest, zum Beispiel auf Eurer Homepage. Er öffnet die Kaufseite des Kurses in EduHub in einem neuen Tab; dort wird gewählt, angemeldet und bezahlt. Der Abschnitt erscheint, sobald der Kurs eine Ticketart hat, und der Button funktioniert, sobald der Kurs veröffentlicht ist.

1. Wähle die **Sprache** des Buttons und der Kaufseite.
2. Trage wahlweise die **Adresse der Seite mit dem Button** ein. Dann zeigt EduHub nach dem Kauf einen Link zurück zu dieser Seite. Dafür muss die Website für das Programm freigegeben sein; ob sie es ist, steht unter dem Feld. Ohne Freigabe funktioniert der Button trotzdem, nur der Link zurück fehlt.
3. **Button-Code kopieren** kopiert das HTML für Deine Website. Hat sie schon einen Button, nimm **Nur Link kopieren** und trage den Link dort ein.

EduHub speichert diese Angaben nicht: Für eine andere Seite oder Sprache kopierst Du den Code einfach neu.

Admins und Org-Admins geben Websites unter **Programme** frei: Klappe die Zeile des Programms auf und trage sie unter **Websites mit Ticket-Button** ein, zum Beispiel `https://example.org`. Es zählt die genaue Adresse, `https://www.example.org` ist also eine eigene Website. Bei Degree-Programmen gibt es das Feld nicht.

## Ticket-Vorlage pro Programm

Admins und Org-Admins können ein Ticket einmal für ein ganzes Programm vorbereiten. Klappe unter **Programme** die Zeile eines Programms auf: Die Karte **Ticket-Vorlage** (nicht bei Degree-Programmen) hat denselben Editor wie der Ticket-Reiter, mit Ticketarten, Extras, Fragen, **Widerrufsrecht** und **Höchstens Tickets pro Bestellung**. Die Checkliste zeigt **Die Vorlage ist vollständig**, sobald nichts mehr fehlt; es gibt keinen Knopf zum Veröffentlichen und keine Zahlen zu verkauften Plätzen, denn eine Vorlage verkauft nichts.

Wird ein Kurs oder Event des Programms auf direkte Anmeldung oder auf Bewerbung mit Zahlung gestellt und hat noch kein Ticket, bekommt er eine Kopie der Vorlage, einmal: auch wenn er gleich mit einer solchen Anmeldeart angelegt oder aus einem anderen Programm hierher kopiert wird. Bedingungen (**Nur mit**) zeigen auf die kopierten Optionen. Danach gehört das Ticket dem Kurs: Bearbeite es im Ticket-Reiter. Spätere Änderungen an der Vorlage ändern keine schon kopierten Tickets, und ein Kurs, der schon ein Ticket hat, behält es. Kurse, die schon vor der Vorlage eine solche Anmeldeart hatten, bekommen keine Kopie, außer ihre Anmeldeart wird geändert, zum Beispiel auf eine kostenfreie Bewerbung, und wieder zurückgestellt.

## Der Preis auf der Kursseite

Sobald ein Kurs mit direkter Anmeldung oder mit Bewerbung und Zahlung Ticketarten hat, zeigt die Kursseite deren Preise: bei bis zu drei Ticketarten jede mit ihrem Preis, sonst „ab“ dem günstigsten Preis.
