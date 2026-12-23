# Training

Persönliche Trainings-App für den iPhone-Homescreen (Web-App ohne Server).

- Trainings, Schlaf und Ruhepuls kommen von Coros über intervals.icu.
- Alle Eingaben, das Hintergrundfoto und der API-Schlüssel bleiben auf dem Gerät und gehören nie in dieses Repository.
- Körper-Scans werden auf dem Gerät ausgewertet (MediaPipe in `vendor/`). Bilder verlassen es nie und fehlen in der Datensicherung.
- Optional sperrt ein Code die Scans: Bilder sind dann mit AES-GCM verschlüsselt (`js/lock.js`), Maße werden nur ausgeblendet.
- Echte Karten (OpenStreetMap) laden erst nach Zustimmung.
- `?demo` an die Adresse anhängen zeigt erfundene Beispieldaten.

Tests: `npm test` · Lokal starten: `python3 -m http.server` · Veröffentlichen: GitHub Pages aus dem Hauptordner.
Rechenregeln (Bereitschaft, Wochenplan, Analyse) stehen in `js/logic.js`.
