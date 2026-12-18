---
title: Event-Ankündigungen einrichten
slug: organizers/event-announcements
audience: [admin]
order: 70
language: de
summary: Wie Admins den News Channel und die Approver für Event-Ankündigungen festlegen und pro Organisation bestimmen, ob ihre Events angekündigt werden.
---

Eine **Event-Ankündigung** stellt ein öffentliches Event ein paar Tage vor seinem ersten Termin im **News Channel** vor, einem Raum auf dem opencampus.sh-Chatserver. Die Fakten (wann, wo, wer spricht, was Du mitnimmst, der Link) kommen immer aus dem Event selbst; nur eine kurze Einleitung wird generiert. Gepostet wird erst, wenn ein **Approver** den Entwurf freigegeben hat. Die Einstellungen dafür nehmen Admins an zwei Stellen vor.

## News Channel und Approver

Unter **Einstellungen** → **Chat** im Bereich **Event-Ankündigungen**:

- **Raum-ID des News Channels**: die Matrix-Raum-ID des Raums, in dem die Ankündigungen erscheinen. Sie beginnt mit „!“. Du kannst auch einen Link auf den Raum aus Element einfügen; EduHub speichert daraus die Raum-ID. Bleibt das Feld leer, ist die Funktion aus und es wird nichts angekündigt.
- **Approver (E-Mail-Adressen)**: eine Adresse pro Zeile. Diese Personen bekommen neue Entwürfe per E-Mail und entscheiden darüber; die erste Entscheidung zählt.

**Speichern** übernimmt beides. Ist ein Eintrag keine gültige E-Mail-Adresse oder die Raum-ID ungültig, wird nichts gespeichert und EduHub zeigt Dir den fehlerhaften Eintrag.

## Welche Organisationen angekündigt werden

Unter **Einstellungen** → **Organisationen** klappst Du die Zeile einer Organisation auf und setzt im Bereich **Freigeschaltete Funktionen** den Haken bei **Events in opencampus News ankündigen**. Nur für die Events dieser Organisationen entstehen Entwürfe. Neue Organisationen haben den Haken nicht; für opencampus.sh ist er gesetzt.
