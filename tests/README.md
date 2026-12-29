# Browser-tester

End-to-end-tester kjørt med Playwright mot en lokal statisk server, med alle
eksterne API-er mocket (`mock.html` injiseres i `index.html`).

## Kjøre

```bash
# bygg testsiden: kopier index.html, bytt CDN-react mot lokale filer og
# injiser mock.html rett før app-scriptet, fjern ev. Google-nøkkel
# (se scripts i historikken), server katalogen:
python3 -m http.server 8741 &
node tests/driveN.mjs
```

Søkeskjermen søker først når «Søk» (`[data-search]`) trykkes (`trips` i `ui.mjs` trykker selv), og viser da reiseforslag; et trykk åpner en reise på kartet, og «Se detaljer» drar opp etappene. Felles steg for dette ligger i `tests/ui.mjs` (`search`, `trips`, `openTrip`, `openDetails`, `toSearch`, `when`, `buffer`) — bruk dem i nye tester. `openTrip` åpner detaljene selv; send `{ details: false }` for å bli stående på kartet.

Testene finner elementene via `data-`-attributter, ikke inline-stiler: `[data-leave]` (avreisetiden), `[data-steptime]`, `[data-dep]`/`[data-deps]` (avgangsvalg, `data-sel="1"` er valgt), `[data-tt]` (Rutetider), `[data-ferryleg]`, `[data-place]`, `[data-start]`, `[data-back]`, `[data-sheet]`, `[data-details]`.

Testene forventer `index.html` med:
- `vendor/react.js` + `vendor/react-dom.js` (React 18 UMD)
- `mock.html`-innholdet injisert før `'use strict'`-scriptet
- `GOOGLE_KEY_DEFAULT=''` (Google-pipeline testes via mock + localStorage-nøkkel)

| Test | Dekker |
|---|---|
| drive.mjs | Mobil fullskjerm, planlegging, deling, delt lenke, SW |
| drive2 | Rutealternativer, bytte, fergenavn A–B |
| drive4 | Min posisjon, via-punkt, ingen pris, avvik, favoritter |
| drive5 | Avreisemodus, ingen språk-/temabryter, avgangschips, ingen avgangsfane — Rutetider fra fergeetappen |
| drive6 | Velg avgang frem/tilbake |
| drive7 | Ingen pris eller kjøretøyvelger; foten har Del + Start, Rutetider på hver fergeetappe |
| drive8 | Slider fjernet, tidsinput, favoritter-persistens |
| drive9 | −5 min buffer, valgt buffer huskes, gamle planer med 5 min går over til standard 0 |
| drive10 | Kaiankomst, favoritter fra/til, standardmodus |
| drive11 | Google-pipeline med kystrute |
| drive12 | Sortering + rød forsinket ankomst |
| drive13 | Ingen klokkeslett-bobler på kartet; ankomst oppdateres ved fergebytte |
| drive14 | Navigasjonsmodus (GPS-simulering) |
| drive15 | Ferge 1 flytter avreise; ferge 2 varsler |
| drive16 | Avreise kl. er presis, ingen fanelinje, iPad stående/liggende/mini + mobil liggende |
| drive17 | Enkel reiseside (ingen chips/beste tider), ingen fullskjerm-/zoomknapper |
| drive18 | Lyse farger, mørk topp |
| drive19 | Auto-oppdatering, omruting, live fartøy, offline-plan |
| drive20 | Tidsmodus: Nå / Innen / Kl. / Ankomst |
| drive21 | Avvist Google-nøkkel: fallback til OSRM + melding |
| drive22 | Feillogg: fangst, visning, kopiering, tømming, sending til /api/log |
| drive23 | TomTom-ruting: brukes først, får avreise-/ankomsttid, reserve uten nøkkel og ved feil |
| drive24 | TomTom-kart + trafikklag: nøkkel fra /api/config, huskes, alltid lys stil, Kartverket i farger uten nøkkel, OSM hvis Kartverket feiler |
| drive25 | Kartet først: ruta i fullskjerm med kort ark, «Se detaljer», sveip opp, dra arket opp/ned, arket huskes over rutetabellen |
| drive26 | Alternative ruter på kartet med reisetid: én etikett per rute, valgt er mørk, trykk bytter reise |
| drive27 | Ingen oppdiktede rutetider: «rutetid ukjent» på kort og etappe, ærlige alternativer beholdes, sanntid tilbake ved neste oppdatering; Entur-vinduet starter ved midnatt norsk tid sommer og vinter |
| drive28 | Fra etter utfylt posisjon: tømt felt fylles ikke igjen, annen start kan skrives og velges, sen GPS overskriver ikke det du skriver, «Min posisjon» i forslagene henter posisjonen |
| drive29 | Navigasjonskartet: dra rundt fritt (følger ikke posisjonen mens du ser), tilbake til posisjonen etter 5 s uten berøring, ◎ hopper tilbake med en gang , ekte fingerdrag holder kartet så lenge fingeren ligger, oppdatering av rutetider bygger ikke kartet på nytt (bruker ekte Leaflet, slår av stubben) |
| drive30 | Fra og til på kartet: nål der du trykker, adresse, «Reis herfra»/«Reis hit» på mobil (Velg på kart og rutekartet) og iPad/PC, ingen søk mens du velger, treg eller manglende adresse, dobbelttrykk/dra/trykk på alternativ rute velger ikke sted (bruker ekte Leaflet) |
| apilog | `api/log.js` uten nettleser: gyldige og ugyldige kall, avkorting, død webhook |
| apiroute | `api/route.js` uten nettleser: validering, nøkkel på serveren, TomTom → OSRM-format, feilkoder |

Screenshots havner i `$SHOT_DIR` (standard `/tmp/ferrynav-shots`).

Alle 30 nettlesertestene skal være grønne. `drive3`, `drive4`, `drive7` og `drive26` planlegger «nå», og mocken har ingen ferger etter kl. 22 — kjørt sent på kvelden feiler de. `node tests/apilog.mjs` og `node tests/apiroute.mjs` kjører uten server. `mock.html` genererer rutetider for i dag og i
morgen i Oslo-tid, slik at fergene har rutetider (uten dem viser appen «rutetid ukjent») og
innstilte avganger havner innenfor rutetabellens vindu uansett når testene kjøres.
