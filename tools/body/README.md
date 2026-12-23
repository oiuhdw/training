Erzeugt `assets/body.dat` (gzip) aus MakeHuman-Dateien. Nur nötig, wenn die Figur geändert wird.

Benötigt numpy und einen Ordner mit `base.obj` sowie den Formzielen `universal-{male,female}-young-{maxmuscle,averagemuscle}-averageweight.target` und `caucasian-{male,female}-young.target` aus dem MakeHuman-Repository (CC0).

    python3 shape.py ORDNER && python3 muscles.py ORDNER ../../assets/body.dat

Die Reihenfolge der Muskeln (`IDS`) muss zu `MUSCLES` in `js/body3d.js` passen.
