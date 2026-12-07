# Efergy

## Überblick

Diese Integration bringt die **Efergy**-Energiemonitore (Engage Hub, Elite, e2 mit einem Engage-Hub) in
Gladys. Die Integration liest die **Efergy-Engage-Cloud-API** mit einem Anwendungstoken deines Engage-Kontos, wie die
Home-Assistant-Integration `efergy`, und legt ein Gladys-Gerät für deinen Haushalt an:

- die **Live-Leistung** des Haushalts, und die Leistung jedes Sensors, wenn der Hub mehrere hat (eine
  zweite Zange, ein Erzeugungskanal);
- die **Energie** und die **Kosten** des Tages, der Woche und des Monats;
- die **Prognose** des Monats (Energie und Kosten) und das in Engage eingestellte **Monatsbudget**;
- ob der **Hub online** ist, und die Uhrzeit seiner **letzten Messung**.

Dazu kommen ein **Dashboard-Widget**, zwei **Szenenauslöser** (Leistung über einer Schwelle, Hub offline)
und eine **Szenenaktion** (der Energiebericht, mit einem fertigen Satz für eine Nachricht). Die Integration
**liest nur** und ändert nichts an deinem Hub oder in deinem Engage-Konto.

> **Ohne die Hardware entwickelt**: Diese Integration wurde anhand der Open-Source-Bibliothek `pyefergy`
> und der echten API-Antworten aus ihren Tests geschrieben, ohne Efergy-Hub und ohne Engage-Konto.
> Rückmeldungen sind im Gladys-Forum oder in den GitHub-Issues willkommen.
>
> Diese Integration ist nicht mit Efergy verbunden.

## Voraussetzungen

- Gladys Assistant **5.1.0** oder neuer.
- Ein Efergy-Hub, der mit **Efergy Engage** verbunden ist (die Messwerte erscheinen in der Engage-App oder
  im Webportal).
- Ein **Anwendungstoken** des Engage-Kontos: Öffne im Engage-Webportal **Settings**, dann **App tokens**,
  und füge ein Token hinzu.
- Internetzugang für Gladys: Die Messwerte kommen aus der Efergy-Cloud (`engage.efergy.com`).

## Konfiguration

1. Öffne in Gladys **Integrationen**, suche **Efergy** (oder nutze **Von GitHub installieren** mit
   `https://github.com/guim31/gladys-efergy`) und installiere sie.
2. Gib in der **Konfiguration** der Integration ein:
   - **Anwendungstoken**: das in Engage erzeugte Token;
   - **Angezeigte Währung**: die Währung des Tarifs deines Engage-Kontos (standardmäßig Euro). Efergy
     berechnet die Kosten selbst; Gladys zeigt nur diese Währung daneben an;
   - **Aktualisierungsintervall der Leistung**: 30 Sekunden bis 5 Minuten (standardmäßig 1 Minute, siehe
     [API-Kontingente](#api-kontingente));
   - **Sprache der Namen und Meldungen**: die Sprache der Namen des neuen Geräts und des Satzes der
     Szenenaktion (standardmäßig Französisch).
3. Klicke auf **Verbindung testen**: Die Meldung nennt die Zahl der Hubs und Leistungssensoren.
4. Öffne den Tab **Entdecken** und füge das Gerät **Efergy** hinzu. Vorher wird nichts gelesen.

Das Token wird in der Gladys-Konfiguration der Integration gespeichert; es erscheint nie in den Protokollen.

## Gerät

Der Haushalt wird ein Gerät namens **Efergy**.

| Funktion                | Gladys-Typ                 | Einheit | Aktualisiert    |
| ----------------------- | -------------------------- | ------- | --------------- |
| Leistung                | Energiesensor, Leistung    | W       | im Intervall    |
| Energie heute           | Energiesensor, Energie     | kWh     | alle 10 Minuten |
| Energie diese Woche     | Energiesensor, Energie     | kWh     | alle 10 Minuten |
| Energie diesen Monat    | Energiesensor, Energie     | kWh     | alle 10 Minuten |
| Kosten heute            | Währung                    | Währung | alle 10 Minuten |
| Kosten diese Woche      | Währung                    | Währung | alle 10 Minuten |
| Kosten diesen Monat     | Währung                    | Währung | alle 10 Minuten |
| Monatsprognose (kWh)    | Energiesensor, Energie     | kWh     | alle 10 Minuten |
| Monatsprognose (Kosten) | Währung                    | Währung | alle 10 Minuten |
| Monatsbudget            | Währung                    | Währung | alle 10 Minuten |
| Hub online              | Eingang (1 = online)       |         | im Intervall    |
| Letzte Messung          | Text (`2026-12-07 14:32`)  |         | im Intervall    |
| Sensor `<sid>`          | Energiesensor, Leistung    | W       | im Intervall    |
| Erzeugung `<sid>`       | Energieerzeugung, Leistung | W       | im Intervall    |

- Tag, Woche und Monat sind die von Efergy, in der Zeitzone von Gladys. Diese Summen beginnen mit jedem
  neuen Zeitraum bei 0 und werden daher als **Energie**-Werte veröffentlicht, nicht als Zählerstand, damit die
  Energieüberwachung von Gladys sie nicht doppelt zählt.
- Kosten, Prognose und Budget brauchen einen in Engage eingestellten **Tarif** und ein **Budget**; ohne
  sie bleiben diese Funktionen leer.
- Die **Sensor**-Funktionen gibt es nur, wenn der Hub **mehrere** Leistungssensoren hat: eine pro Sensor,
  benannt nach seiner Efergy-Kennung (`sid`). Ein Sensor, der seit 10 Minuten schweigt, behält seinen
  letzten Wert.
- **Hub online** fällt auf 0, wenn die letzte Messung älter als 10 Minuten ist oder die Efergy-Cloud den
  Hub nicht erreicht; die Leistung wird dann nicht aktualisiert.

### Währung

Gladys kennt drei Währungseinheiten: Euro, Pfund Sterling und Dollar (jeder Dollar). Die Integration
schreibt einmal ins Protokoll, wenn Efergy die Kosten in einer anderen Währung als der eingestellten
berechnet.

## Widget

Widget **Efergy**: Füge im Dashboard ein Widget hinzu, wähle **Efergy** und in seinen Einstellungen den
Haushalt. Es zeigt die Live-Leistung und die Energie des Tages (sie folgen jeder Messung), die Kosten des
Tages und des Monats, die Monatsprognose, das Monatsbudget als Anzeige (grün, orange ab 80 %, rot ab
100 %) und ob der Hub online ist, mit der Uhrzeit seiner letzten Messung. Die Einstellung **Ausblenden**
entfernt Kosten, Prognose, Budget oder Hub-Status.

## Szenenauslöser

Im Szeneneditor, Auslöser „Integrationen“:

- **Efergy: Leistung über einer Schwelle**: Wähle den Haushalt und eine Schwelle (500 W bis 12 kW). Die
  Szene startet **einmal**, wenn die Leistung die Schwelle nach oben überschreitet, und erst wieder, nachdem
  die Leistung 10 % unter die Schwelle gefallen ist. Nie bei der ersten Messung nach einem Start. Variablen:
  die Leistung (W) und die Schwelle (W). Anders als ein Geräteauslöser „Leistung über 3000 W“ löst er nicht
  bei jeder Messung erneut aus, solange die Leistung hoch bleibt.
- **Efergy: Hub offline**: Die Szene startet einmal, wenn der Hub keine Messwerte mehr sendet (10 Minuten
  ohne Messung, oder die Cloud erreicht den Hub nicht). Variablen: die Uhrzeit der letzten Messung und die
  Minuten ohne Messung.

## Szenenaktion

**Efergy: Energiebericht** (bei den Aktionen „Integrationen“ des Szeneneditors) liest die Summen (höchstens
eine Minute alt) und gibt sie an die nächsten Schritte der Szene:

| Ergebnis                   |
| -------------------------- |
| Energie heute (kWh)        |
| Kosten heute               |
| Energie diesen Monat (kWh) |
| Kosten diesen Monat        |
| Monatsprognose (Kosten)    |
| Budget verbraucht (%)      |
| Aktuelle Leistung (W)      |
| Zusammenfassung            |

Der Satz lautet „Heute: 38,21 kWh (5,27 €). Diesen Monat: 402,75 kWh (58,90 €). Monatsprognose: 107,54 €.
23,6 % des Budgets verbraucht.“ in der Sprache der Konfiguration. Ein Ergebnis, das Efergy nicht liefert
(kein Tarif, kein Budget), bleibt leer; ganz ohne Energie schlägt die Aktion fehl (die Szene läuft weiter).

## Szenenbeispiele

- **Zu viel Leistung**: Auslöser **Efergy: Leistung über einer Schwelle** bei 6 kW → Nachricht senden
  „6 kW Bezug ({{Leistung}} W): Backofen und Wärmepumpe gleichzeitig?“.
- **Hub stumm**: Auslöser **Efergy: Hub offline** → Nachricht senden „Der Efergy-Hub schweigt seit
  {{letzte Messung}}“.
- **Wochenbericht**: jeden Sonntag um 20 Uhr → **Efergy: Energiebericht** → die Zusammenfassung senden.
- **Budget im Blick**: jeden Tag um 21 Uhr → **Efergy: Energiebericht** → „Nur fortfahren, wenn“ das
  verbrauchte Budget über 90 liegt → Nachricht senden.

## API-Kontingente

Engage zählt die Aufrufe eines Tokens pro Tag (Fehler „calls per day allowed limit“), ohne das Limit zu
veröffentlichen. Die Home-Assistant-Integration liest ihre Sensoren alle 30 Sekunden. Diese Integration
bleibt darunter:

- die Live-Leistung: ein Aufruf pro Intervall (standardmäßig 1 Minute, mindestens 30 Sekunden), plus einer
  für die Sensoren, wenn der Hub mehrere hat;
- Energie, Kosten, Prognose und Budget: 8 Aufrufe alle 10 Minuten (oder im Intervall, wenn es länger ist);
- der Haushalt (Hubs und Sensoren) beim Start, alle 6 Stunden und auf Anfrage (Tab Entdecken, Verbindung
  testen); nichts, bevor das Gerät hinzugefügt ist;
- nach einem `HTTP 429` **kein Aufruf** für die von Efergy verlangte Zeit (`Retry-After`), oder eine Pause,
  die sich bei jeder Ablehnung verdoppelt, bis zu 30 Minuten;
- nach dem Tageslimit eine Pause von einer Stunde, die sich bis zu 6 Stunden verdoppelt;
- nach einem abgelehnten Token kein Aufruf, bis die Konfiguration erneut gespeichert wird.

Bei 1 Minute sind das etwa 2.600 Aufrufe pro Tag (4.000 mit mehreren Sensoren). Die Integration liest nur
die Daten deines eigenen Haushalts, mit deinem Token, wie die Engage-App.

## Fehlerbehebung

- **„Efergy lehnt das Token ab“**: Erzeuge in Engage ein neues Token (Settings, App tokens), füge es ein
  und speichere.
- **„Das Token hat sein Tageslimit erreicht“**: Wähle ein längeres Intervall; die Messungen laufen nach
  der Pause von selbst weiter.
- **„Die Efergy-Cloud antwortet nicht“**: Die Integration versucht es in jedem Intervall erneut; prüfe den
  Internetzugang von Gladys und ob Engage in seiner App funktioniert.
- **„Hub online“ auf 0**: Der Hub sendet nichts an Efergy (Stromversorgung, Netzwerkkabel, Batterien des
  Senders); prüfe die Engage-App.
- **Kosten leer**: Stelle in Engage einen Tarif ein. **Budget leer**: Stelle in Engage ein Monatsbudget
  ein.

Die Protokolle der Integration zeigen nur Start, Verbindung, Probleme und deren Ende. Jede Messung
erscheint auf der Debug-Ebene (`LOG_LEVEL=debug`).

## Einschränkungen

- **Nur Cloud**: Die Integration nutzt die Efergy-Engage-API; der lokale Funk der Sender wird nicht
  gelesen.
- **Nur lesen**: Nichts ist von Gladys aus steuerbar, Budget und Tarif werden in Engage eingestellt.
- Die Monatsprognose folgt der `getForecast`-Antwort von Efergy, deren Monatsform nicht an einem echten
  Konto geprüft werden konnte.
- Gas, Temperatur und andere Kanäle, die keine Leistung sind, werden nicht gelesen.
- **Ohne die Hardware entwickelt**: Die Werte wurden nur an den veröffentlichten Antworten der API
  geprüft, und die Efergy-Cloud war beim Schreiben nicht erreichbar. Rückmeldungen sind willkommen.
