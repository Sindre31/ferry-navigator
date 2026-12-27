# ⛴ Fergeplan

Norsk fergeplanlegger for bilturer. Skriv inn hvor du skal — appen finner ruten, oppdager alle fergekryssinger automatisk, henter sanntids fergetider og regner ut når du må dra hjemmefra for å rekke fergen.

**Live:** https://fergeplan.vercel.app *(deployes automatisk fra `main`)*

## Funksjoner

- **Enkel som en reiseplanlegger** — bare navigasjon, med ferger. Ingen faner: skriv hvor du skal i den mørke toppen (Fra er «Min posisjon» som standard; tøm feltet og skriv en annen start — «Min posisjon» øverst i forslagene henter posisjonen tilbake, ingen egen posisjonsknapp), og reiseforslagene kommer rett under, uten søkeknapp. Hvert forslag viser avreise – ankomst, reisetid, etappene som merker (bil › ⛴ fergesamband med avgangstid › bil), en stripe med hver etappe i riktig lengde, «Dra om 12 min» og eventuelle avvik. Én knapp («Dra nå ▾») styrer tid og tid på kaia (standard 0 min — du rekker fergen hvis du er på kaia når den går; velg −5, 5, 10 eller 15)
- **Kartet først** — et trykk på et reiseforslag viser ruta på kart over hele skjermen, med et kort ark nederst: avreise, ankomst, etappene og **Start navigasjon**. Dra arket opp og ned med fingeren — det følger fingeren og legger seg åpent eller lukket (eller trykk «Se detaljer») for hele etappelista: tidskolonne, linje i farger (grå vei, blå overfart), avgangsvalg og «Rutetider» per ferge
- **Velg fra og til på kartet** — trykk på kartet (eller hold inne), så får du adressen og «Reis herfra» / «Reis hit». På mobil: «📍 Velg på kart» under søkefeltene, eller rett på rutekartet. På iPad og PC: rett på kartet til høyre. Velger du bare hvor du skal, starter reisen fra posisjonen din. Finnes det ingen adresse i nærheten, brukes koordinatene, og ruta går fra/til nærmeste vei
- **Navigasjon** — kartet følger posisjonen din. Dra og zoom fritt for å se deg rundt; kartet går tilbake til posisjonen din når det har vært urørt i 5 sekunder (eller trykk ◎ for å hoppe tilbake med en gang)
- **Alle ferger i Norge** — fergekryssinger oppdages automatisk fra rutedata (OpenStreetMap), ingen hardkodet sambandsliste
- **Sanntids rutetider** fra Entur, inkludert driftsavvik og innstilte avganger. Tidene hentes for hele døgnet i norsk tid (vinter- og sommertid), og oppdateres hvert 2,5 minutt og når appen åpnes igjen. Appen finner aldri på avganger: har Entur ingen rutetider for en ferge, står det «rutetid ukjent» på reisen, og tidene regner med at fergen går når du kommer til kaia
- **Tre tidsmodus** — Nå, Avreise (du drar presis på klokkeslettet) og Ankomst (seneste avreise som gir ankomst i tide). «Innen kl.» og via-punkt finnes fortsatt for delte lenker, men ikke på skjermen
- **Rutealternativer** — ferge vs. kjøre rundt når begge er realistiske, som trykkbare kort og linjer med reisetid på kartet. Parallelle fergekorridorer (f.eks. E39 over Anda–Lote) hentes fram ved å prøve ruter via fergekaiene i korridoren, og alternativer skilles på geografi — ikke på reisetid — så to ulike veier som tar like lang tid ikke slås sammen. Bare reelle valg vises: alternativer som tar mye lengre tid enn det beste filtreres bort
- **Velg avgang** — de neste fergeavgangene vises som knapper under hver fergeetappe; velg en annen og hele planen regnes om
- **Alternativene på kartet med tid** — når det finnes flere ruter, får hver rute en etikett med reisetid og antall ferger (den valgte er mørk). Etikettene plasseres der rutene skiller lag, så de ikke havner oppå hverandre. Trykk på en annen rute eller etikett for å bytte reise.
- **Rutetabell neste døgn** — fra «Rutetider» på fergeetappen; fungerer over midnatt, morgendagens avganger merket «I MORGEN»
- **Min posisjon** (GPS), **favoritter og nylige søk**, **delbare lenker** (hele ruten i URL-en)
- **Laget for mobil og iPad** — fullskjerm på mobil (også liggende), og på iPad (begge veier) og PC liste til venstre og stort kart til høyre. Appen går alltid i fullskjerm: på Android og PC ber første trykk nettleseren om fullskjerm (uten statuslinje og adressefelt), og installert på hjemskjermen starter den i fullskjerm. På iPhone har Safari ikke fullskjerm for nettsider — legg appen på hjemskjermen
- **Installerbar PWA** — legg til på hjemskjerm, med offline-fallback via service worker
- Bare norsk og lyst tema — ingen innstillinger å forholde seg til
- **Feillogg på enheten** — de 20 siste feilene listes nederst på plan-skjermen (bare når noe faktisk har feilet) og kan kopieres inn i en feilmelding

## Datakilder

| Tjeneste | Brukes til |
|---|---|
| [Entur](https://developer.entur.org/) | Adressesøk (geocoder), fergetider, avvik og kanselleringer (journey-planner v3) |
| [TomTom Routing](https://developer.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) *(valgfritt)* | Primær bilruting **med trafikk**: kjøretiden regnes for tidspunktet turen faktisk starter (historisk trafikk fram i tid, sanntid for «Nå») — aktiveres med `TOMTOM_KEY` på Vercel |
| [Google Maps Directions](https://developers.google.com/maps/documentation/javascript/directions) *(valgfritt)* | Bilruting med alternativer og fergedeteksjon når TomTom ikke er satt opp — aktiveres med API-nøkkel |
| [OSRM](http://project-osrm.org/) (demoserver) | Bilruting (siste reserve, uten trafikk) |
| [TomTom Maps](https://developer.tomtom.com/map-display-api/documentation/product-information/introduction) + [Traffic](https://developer.tomtom.com/traffic-api/documentation/product-information/introduction) *(valgfritt)* | Kart med trafikkflyt live oppå — aktiveres med `TOMTOM_MAP_KEY` på Vercel |
| [Kartverket](https://kartkatalog.geonorge.no/) (topokart i farger) + [Leaflet](https://leafletjs.com/) | Kartfliser uten TomTom-nøkkel (gratis, ingen nøkkel), og kartvisning |

Rutingen prøves i rekkefølgen **TomTom → Google → OSRM**.

**TomTom** går via `api/route.js`, en serverless-funksjon som holder nøkkelen på serveren og svarer i samme format som OSRM. Sett den opp slik: lag en gratis nøkkel på [developer.tomtom.com](https://developer.tomtom.com/), legg den inn som miljøvariabelen `TOMTOM_KEY` i Vercel-prosjektet (Settings → Environment Variables) og deploy på nytt. Appen sender med avreisetidspunktet (`Kl.`), ankomsttidspunktet (`Ankomst kl.`) eller «nå» (`Nå`, `Innen kl.`), så kjøretiden tar hensyn til rushtid. Uten nøkkel svarer funksjonen 503, og appen går rett videre til Google/OSRM resten av økten. Et søk bruker 2–8 TomTom-kall (hovedrute, ferjefri rute, eventuelt bom-/motorveifrie ruter og omveier via fergekaier) — sjekk at det passer med gratiskvoten.

**Kartet** bruker TomTom (lys stil og trafikkflyt live) når `api/config.js` gir ut en kartnøkkel fra miljøvariabelen `TOMTOM_MAP_KEY`, ellers Kartverkets topokart i farger (med OpenStreetMap som reserve hvis Kartverket-flisene ikke laster). Kartfliser hentes rett fra nettleseren, så denne nøkkelen *er* synlig for brukerne — bruk derfor en egen nøkkel, ikke `TOMTOM_KEY`, og begrens den til appens domene hvis TomTom-kontoen tillater det. Den ligger ikke i repoet (som er offentlig) og kan byttes i Vercel uten kodeendring. Nøkkelen huskes på enheten, så kartet vises med TomTom også offline og uten et ekstra hopp ved neste besøk. Flisene er 512 px (en fjerdedel så mange forespørsler som 256 px), men kart + trafikk teller begge mot TomTom-kvoten.

Øvrige kall gjøres direkte fra nettleseren. Kall som flere rutealternativer deler (fergekai-oppslag, rutetider, kaier i korridoren) caches i økten, og rutegeometri hentes som kodet polylinje, så ett søk Bergen–Ålesund koster 33 forespørsler / 1,6 MB i stedet for 54 / 5,2 MB — et nytt søk på samme tur koster 8. Google-ruting aktiveres med en API-nøkkel (Maps JavaScript API + Directions API): åpne appen én gang med `?gkey=DIN_NØKKEL` (lagres lokalt i nettleseren), eller sett `GOOGLE_KEY_DEFAULT` i `index.html` for alle brukere. Husk å begrense nøkkelen til appens domene i Google Cloud Console. Uten nøkkel brukes OSRM.

Feil lagres på enheten **og** sendes til `/api/log` — en liten serverless-funksjon (`api/log.js`) som skriver én linje til deployments runtime-logg. Den finner du i Vercel: Deployment → Logs, eller `vercel logs <deployment>`. Ingenting lagres i noen database, og Vercel beholder runtime-logger bare en kort periode — sett miljøvariabelen `LOG_WEBHOOK` til en Slack-, Discord- eller webhook.site-URL hvis du vil at de skal overleve lenger.

| URL-parameter | Effekt |
|---|---|
| `?logurl=https://…` | send feilene et annet sted i stedet |
| `?logurl=off` | behold dem bare på enheten |
| `?logurl=` | tilbake til `/api/log` |

Forespørsels-URL-er kortes ned til vert + sti før logging, siden de inneholder koordinater. Endepunktet er åpent, så det tar bare POST, avviser kropper over 4 KB, og logger kun de feltene appen sender — avkortet.

> **Merk:** OSRM-demoserveren har ingen oppetidsgaranti; ved jevn bruk bør rutingen flyttes til en betalt tjeneste eller egen OSRM-instans.

## Teknisk

Hele appen er **én HTML-fil** (`index.html`): React 18 (UMD fra CDN, `React.createElement`, ingen byggesteg), Leaflet 1.9, håndskrevet CSS og én skrift (DM Sans). I tillegg:

- `manifest.json` + `icons/` — PWA-manifest og app-ikoner
- `sw.js` — service worker (network-first, offline-fallback)
- `api/log.js` — serverless-funksjon som tar imot feilloggen (Vercel, ingen konfigurasjon)
- `api/route.js` — TomTom-ruting med trafikk (Vercel, krever `TOMTOM_KEY`)
- `api/config.js` — gir ut kartnøkkelen (`TOMTOM_MAP_KEY`) til nettleseren
- `project/`, `chats/` — original designeksport fra Claude Design (historikk, brukes ikke av appen)

### Kjøre lokalt

Ingen avhengigheter eller byggesteg — server mappen statisk:

```bash
npx serve .          # eller: python3 -m http.server 8000
```

Åpne `http://localhost:8000`. API-ene (Entur/OSRM) er CORS-åpne og fungerer rett fra localhost.

### Deploy

Statisk site — pushes til `main` og Vercel deployer automatisk (ingen build command, output directory `.`). Filer i `api/` blir automatisk serverless-funksjoner ved siden av de statiske filene; `LOG_WEBHOOK` settes eventuelt under Settings → Environment Variables.
