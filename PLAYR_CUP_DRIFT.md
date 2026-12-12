# Playr Cup i Playr

Det ordinære `testflight`-bygget bruker Supabase. Den gamle lokale demoen
ligger separat som `testflight-demo`. Ingen bygg startes ved å oppdatere koden.

Ved neste iOS-bygg: sjekk at valgt EAS-byggemiljø støtter prosjektets Expo SDK
og kan bygge med Xcode 27 / iOS 27 SDK eller nyere. Apple varsler om dette
kravet fra april 2027. TestFlight-bygg 1.0.2 (80) kan testes som det er.

## Supabase

1. Kjør `Database/add-cup-pilot.sql` én gang hvis cuptabellene ikke finnes.
   Ikke kjør den på en eksisterende installasjon av den gamle piloten.
2. Deploy `cup-planner` med `supabase functions deploy cup-planner --no-verify-jwt --project-ref PROJECT_REF`.
   Funksjonen krever sin egen dedikerte hemmelighet, `CUP_WORKER_SECRET`.
3. Sett `CUP_WORKER_SECRET`, `OPENAI_API_KEY` og `CUP_AGENT_MODEL` som
   Edge Function-secrets. Legg samme arbeiderhemmelighet i Vault under
   `playr_cup_worker_secret` og prosjektets URL under `playr_cup_project_url`.
   Kjør `Database/schedule-cup-pilot.sql` for planlegging hvert minutt.

## Opprette en cup

Kjør `node Database/create-playr-cup.cjs cup.json > cup.sql` med Node 24.
Generatoren validerer v4.41 før den skriver SQL. Cupen opprettes uten
testlag og med stengt påmelding.

- `city`, `organizerClub`, `venueAddress`, `dates.sat`, `dates.sun`,
  `utcOffset`, `minimumRestMinutes` og
  `organizerIds` settes for hver cup. Arrangør-ID-er er Supabase-brukernes UUID-er.
- `venues` har én rad per bane og dag: `day`, `pitch`, `formats`,
  `zones`, `opens_at` og `closes_at`. Bruk tidsstempler med norsk offset.
  Et valgfritt `sponsor_name` vises ved siden av banenummeret i nye puljeoppsett.
  Banekoder er `3er-01` til `3er-04` begge dager, `5er-01` til `5er-08`
  lørdag, `5er-01` til `5er-04` søndag og `7er-01` til `7er-02` søndag.
- Delte `zones` betyr delt fysisk areal. En 7-er som overlapper to 5-er-baner
  skal ha begge sonene. 3-er-banene har egne soner utenfor 11-er-banene.
  Ikke gjett at numrene viser hvilke baner som overlapper.

## Arrangør

Arrangørsiden viser siste utkast, kapasitetsråd og AI-status. AI får bare
kapasitet og validerte alternativer, uten kontaktdata eller lagnavn, og kan
ikke skrive til databasen. Ny påmelding gjør gamle forslag ugyldige.
Med `auto_adjust` kan den dynamiske cupmalen flytte ledige plasser til en
dag og spilleform med venteliste. Den endrer ikke lagets valgte dag eller
spilleform. Planleggeren prøver ekstra kampvinduer på allerede godkjente
baner. Den tar bare i bruk en løsning som gir et komplett kampoppsett
med de eksisterende banesonene, sperrede tidene, hviletiden og manuelle
låser. Den endrer ikke det fysiske banekartet. Arrangøren ser siste
automatiske omfordeling. For faste kampmaler brukes den eksisterende
omfordelingen når den er aktivert. Omfordeling av
lagplasser kan prøves før første publisering og må bevare total lagkapasitet,
kampkravet for hvert lag og allerede bekreftede lagplasser. Forslag kan utebli
selv om det finnes en løsning som den avgrensede planleggeren ikke finner.

Oppsettet sikter mot automatisk publisering én uke før første avspark.
`autoPublishAt` kan velges tidligere. Bare validerte, fullstendige oppsett
publiseres. Ved publisering stenges påmeldingen og kampplanen låses,
også for arrangører. Før publisering kan arrangøren endre bane og tid
med et privat notat og låse kampen mot automatisk flytting.

7 år spiller 3-er, 8–9 år spiller 5-er og 10–11 år spiller 7-er kun søndag.
Ingen lag kan meldes på begge dager. V4.41 fordeler plasser per dag og
spilleform. Påmeldingskøen deler kapasitet mellom årskullene i samme
spilleform og dag, uten faste kvoter. Planleggeren lager kamper fra de
bekreftede påmeldingene per årskull og gjenbruker kampvinduene fra v4.41.
Et årskull må ha minst fem lag for fire unike 3-er-motstandere eller minst
fire og et partall for tre unike 5-er-/7-er-motstandere. Hvis lageret av
kamptider eller antallet motstandere ikke strekker til, viser arrangørflaten
et avvik og publisering stoppes. Ingen trenger å fylle ut `slotAges`.
Signaturtimen kl. 13–14 er sperret på alle baner begge dager.
`registrationClosesAt` kan settes ved opprettelse. Standard er 48 timer
før planlagt publisering. Serveren avviser påmelding og avmelding etter fristen.

## Cupkatalog og arrangør

`Database/add-cup-control-room.sql` er en separat migrasjon for eksisterende
cupinstallasjoner. Den må legges inn før ny klient og planlegger. Nye ordinære
cuper bruker klubbnavn, adresse og dato fra opprettelsen og står skjult til
`public_listing` åpnes. Arrangører tilordnes individuelt per cup. Skjulte
cuper kan få nye utkast, men kampoppsettet kan ikke publiseres verken
manuelt eller automatisk. De vises heller ikke gjennom den eldre cuplisten.

Puljer bygges per spilledag og årskull. Planleggeren velger den minste
praktiske puljestørrelsen fra fire til seks. Fire kamper på 3-er krever
fem eller seks lag. Tre kamper på 5-er/7-er krever fire eller seks lag
så lenge alle kampene spilles internt og mot ulike lag. Ved seks lag
spiller ingen full alle-mot-alle. Oppsettet publiseres ikke hvis antall lag
eller konfliktfrie kamptider ikke strekker til. Geografiske
prioriteringer bruker klubb og feltene i `cup_team_regions` når oppgitt.
En cuparrangør kan fylle inn stedsfeltene for reelt påmeldte lag med
stedsknappen i lagoversikten. Dataene gjelder bare den valgte cupen.
AI mottar bare tall om konflikter og manglende felt, ikke stedsverdier.

For Codespaces: kjør `node Database/prepare-cup-ios-build.cjs` først når
arbeidskopien er klar. Den sjekker Expo SDK 57, appversjon og at demo er av.
Den setter scene-støtte og Xcode 27 bare for TestFlight-byggemiljøet
(scene-støtte er satt i felles appkonfig). Starter ikke bygg.

Rekkefølge før neste TestFlight:

1. Sjekk arbeidskopien i Codespaces før klargjøringspakken pakkes ut. Ikke erstatt
   `App.tsx`, `app.json` eller `eas.json` med den lokale prosjektkopien.
   Kjør `node Database/prepare-cup-header.cjs` for å skjule den vanlige
   appoverskriften bare på cupfanen. Skriptet starter ikke bygg.
   Kjør også `node Database/prepare-match-details.cjs` for å oppdatere
   fullskjermsvisningen for kamp og miniturnering uten å erstatte App.tsx.
   Kjør også `node Database/prepare-cup-links.cjs` for cup-lenkene.
2. Kjør `add-cup-control-room.sql`, `add-cup-facebook.sql` og
   `add-cup-dynamic-capacity.sql` i den rekkefølgen, én gang hver i
   Supabase SQL Editor dersom de ikke er installert.
   Deploy den oppdaterte `cup-planner` og kjør
   `enable-private-cup-puljer.sql`. Den siste spørringen endrer kun
   den lukkede kontrollcupen og åpner ikke påmeldingen. Facebook kan stå av.
3. Etter neste Cron-kjøring: kjør `Database/check-cup-release.sql` i
   Supabase SQL Editor. Kontroller samme revisjon i utkast og cup,
   én firerpulje, seks kamper, en ventelisteplass og `ai_status = ready`.
4. Kjør `npm run build:web` i Codespaces for å sjekke webeksporten
   (den publiserer ikke til Netlify). Klargjør Xcode med skriptet over.
   Start bygg først når de øvrige stegene
   er verifisert. Test arrangør og en konto uten arrangørrett på mobil.

## Puljevisning på TestFlight

Pakk ut `playr-cup-visning.zip` i Codespaces. Kjør på nytt
`node Database/prepare-cup-links.cjs` slik at cupfanen følger appens tema.
Deploy den nye `cup-planner`. Kjør deretter
`Database/refresh-private-cup-pool-details.sql` i Supabase SQL Editor.
Den ber planleggeren oppdatere eldre utkast for de ti private testcupene,
uten å endre påmelding, arrangørtilgang eller publisering.

Vent på planleggeren og kjør `Database/check-cup-test-suite.sql` igjen.
For oppdaterte utkast skal `kamper_med_pulje` være lik `kamper`, og
`privat` skal fortsatt være true. Uferdige puljer kan fortsatt gi
`komplett = false`. Bruk Drammen til å kontrollere et fullt oppsett,
Tønsberg til ventelisten og Skien til automatisk kapasitetsendring.

## Automatisk spilledag

Kjør `Database/add-cup-auto-day.sql` én gang etter Facebook-migrasjonen
og før nytt klientbygg. Nye påmeldinger til den dynamiske cupmalen med
aldersklasser tildeles en dag på serveren, også fra eldre klienter som
fortsatt sender et dagvalg. Lagets alder og idrett hentes fra lagprofilen.
Ledig kapasitet og muligheten til å fylle puljer prioriteres; ved full cup
kan laget få en ventelisteplass. Ingen settes opp begge dager, og 7-er
spilles kun søndag. Det tildeles fortløpende, ikke ved å flytte allerede
påmeldte lag. Den lokale demoen er ikke den ordinære påmeldingsflyten.

## Min cupdag

Kjør `Database/add-cup-day-share.sql` én gang etter
kontrollromsmigrasjonen. Deploy `cup-day` med `--no-verify-jwt`.
Den returnerer kun lagprogram for en gyldig, tilfeldig delingslenke til
et offentlig og publisert oppsett. Den gir ikke tilgang til lagkontakter,
andre kampoppsett eller arrangørdata. Delingslenken kan videresendes.
Nettsiden ligger på `https://playrmatch.com/min-cupdag/`, krever
webpublisering på Netlify og er ikke ment for søkemotorindeksering.

Arrangør kan lagre oppmøte (standard 30 minutter før lagets første
kamp) og en HTTPS-lenke til banekartet under «Oppmøte og banekart».
Treneren deler lenken fra «Mine påmeldinger» etter publisering.

Med `CUP_MAIL_ENABLED=0` kan arrangøren åpne «Test mottakerlista» i en
gruppe i de private syntetiske testcupene. Adressene er fiktive og
bekreftelsesknappen deaktivert. Ingen e-postfunksjon kalles i denne testen.
Den virkelige, publiserte mottakerflyten må i tillegg testes kontrollert
før ordinær e-postutsending aktiveres.

Påmeldingsavgift skal gjelde alle ordinære Playr Cuper. Hovedarbeidsbok
v4.41, fanen «Cupøkonomi», B6–B8, bruker 690 kr (3-er), 1 190 kr (5-er)
og 1 490 kr (7-er) per lag. Rad 29 merker disse som testpriser. Bekreft
beløpene og betalingsflyten før de brukes i påmelding; ingen beløp er
aktivert i appen med denne pakken.

## PDF fra puljer

`playr-cup-grupper-pdf.zip` erstatter den forrige PDF-designpakken. Den
bruker appens eksisterende maskotter og Playr-merke, fjerner arenaadressen
fra PDF og viser «gruppe» i klienten. Deploy `cup-pool-mail` og
`cup-planner` for oppdatert ordlyd i e-post og nye planleggingsmeldinger.
Ingen databaseskjemaendringer er nødvendig for denne pakken.

Designoppdateringen `playr-cup-pdf-design.zip` endrer bare PDF-layouten.
Pakk den ut i Codespaces og deploy `cup-pool-mail` på nytt for å bruke
den nye malen i e-postvedlegg. Ingen SQL eller ny Expo-pakke er nødvendig
for designoppdateringen. Appens PDF-mal blir med i neste klientbygg.

Etter utpakking av PDF-pakken i Codespaces, kjør
`npx expo install expo-print expo-sharing --npm` og `npm run build:web`.
Ikke overskriv eksisterende pakkefiler med en lokal kopi. Dette krever et
nytt TestFlight-bygg fordi deling og utskrift bruker native Expo-moduler.
Det trengs ingen ny Supabase-migrasjon for PDF. Test oversikt og én pulje
fra en privat cup; begge skal være merket utkast. På iOS og Android åpnes
delingsmenyen, på web åpnes nettleserens utskriftsdialog.

For direkte e-post: Kjør `Database/add-cup-pool-mail.sql` én gang før
deploy av Edge Function `cup-pool-mail`. Funksjonen verifiserer selv
brukerens Supabase-token og arrangørtilgangen. Legg `RESEND_API_KEY` og
`CUP_MAIL_FROM` (avsender på et bekreftet domene) som hemmeligheter i
Supabase, ikke i Expo eller Git. La `CUP_MAIL_ENABLED` stå av til avsender
og en kontrollert utsending med egne bekreftede e-postadresser er klar.
Med funksjonen deployet kan mottakerlista forhåndsvises også mens sending
er av. Private testcuper kan ikke brukes til direkte utsending.

E-post sendes først etter bekreftelse, og bare for publisert kampoppsett
med puljenummer og lag-ID-er i planleggerens interne utkast. Appen viser
den bekreftede e-posten til lagets Playr-konto. Kontakter uten bekreftet
adresse blir ikke inkludert. Ved feil eller uavklart status, sjekk
leverandørloggen før ny sending. Funksjonen sender ikke automatisk på nytt.

## Facebook (av til det aktiveres)

Kjør `node Database/prepare-cup-links.cjs` i Codespaces for å koble appen til
cup-lenker uten å erstatte App.tsx. Kjør
`Database/add-cup-facebook.sql` etter kontrollromsmigrasjonen og før
klienten som bruker den. Deploy `cup-facebook` med JWT-verifisering på
gatewayen avslått; funksjonen krever samme worker-hemmelighet som planleggeren.
Legg inn `CUP_FACEBOOK_PAGE_ID`, `CUP_FACEBOOK_PAGE_TOKEN` og
`CUP_FACEBOOK_GRAPH_VERSION` som Supabase Edge Function Secrets. Verdiene
skal ikke legges i Git eller i Expo. Meta-kontoen må ha lov til å publisere
som Facebook-siden. Publiser nettsiden (`/cup/`) og verifiser nett og
app-lenken med nytt klientbygg. Installer deretter `schedule-cup-facebook.sql`.
Sett `CUP_FACEBOOK_ENABLED=1` først når riktig side og lenke er verifisert.
Oppgitt Facebook-side har ID `61595268825193` i lenken. Bekreft ID-en
uten å publisere ved å sende POST til `cup-facebook?check=1` med den
eksisterende `x-cup-worker-secret`-headeren. `page_verified` bekrefter
sideidentiteten, men er ikke en test av publiseringstillatelsen.

Køen opprettes for offentlige cuper med by og åpen påmelding. Hver cup har
ett åpningsinnlegg og ett per nye terskel på ti bekreftede lag. Venteliste-
og testlag teller ikke. Bare lagsnavn som er tillatt av påmelderen, deles;
ingen kontaktopplysninger eller kalenderutkast sendes. Mottatt Facebook-ID
lagres i `cup_facebook_posts`. Ved manglende kvittering eller feil, sjekk
selve Facebook-siden før et forsøk settes tilbake til ventende; det sendes
ikke på nytt automatisk. Lukkede eller skjulte cuper sendes ikke.

AI lager også et meldingsutkast som arrangøren kan redigere og publisere i
appen. Bare påmeldte lag ser meldingen, og det sendes ikke push eller SMS.
Cupmalen grupperer foreløpig etter dag og spilleform, og
publisering krever at alle kampplassene i den gjeldende planen har lag.
