# Da dove arrivano i clienti

Gestionale → **Statistiche** → «Da dove arrivano» mostra quattro riquadri: **Locandina**,
**Instagram**, **TikTok** e **Sito web**. «Sito web» raccoglie tutto il resto: diretto, Google,
WhatsApp, Facebook e altri siti, con il dettaglio. Per ogni riquadro: visite, persone, ordini,
incasso, conversione (ordini / persone), clienti nuovi ed eventuali campagne.

## Link da usare

| Dove | Link |
|---|---|
| Bio di Instagram | `https://dimsum.impatto.agency/ig` |
| Bio di TikTok | `https://dimsum.impatto.agency/tt` |
| QR della locandina | `https://dimsum.impatto.agency/qr` |

- Aggiungi un nome per distinguere una campagna: `/qr/natale`, `/ig/storie` o `/tt/video-ravioli`.
  In Statistiche compare come «Locandina (QR) · natale».
- Il QR (PNG da 1600 px oppure SVG per la stampa) si scarica da Statistiche → «Link da usare».
- I link portano alla home (redirect temporanei in `next.config.ts`, quindi la destinazione si
  può cambiare senza ristampare il QR).
- Altri canali: qualsiasi link con `?utm_source=…&utm_campaign=…` viene contato con quel nome.

## Come viene riconosciuta la provenienza

`apps/web/src/lib/traffic.ts` (con test). Si controlla in questo ordine:

1. il link tracciato (`utm_source`);
2. il browser interno dell'app di Instagram, TikTok o Facebook, anche senza link;
3. il sito di provenienza: Google, WhatsApp, Instagram, ecc. Gli altri siti finiscono in «Altri siti».
4. Se non c'è niente di tutto questo, la visita è «Diretto».

Funzionamento:

- `TrafficBeacon` (root layout) manda la prima pagina di ogni sessione a `POST /api/v1/visits`. La
  rimanda quando si apre un link tracciato. Non vengono contate le pagine di gestionale, rider e
  tracking.
- Il server salva la visita in `site_visits`: niente IP in chiaro, nessun dato personale. Usa due cookie di prima
  parte:
  - `dimsum.vid`: codice casuale, 6 mesi;
  - `dimsum.src`: ultima provenienza diversa da «Diretto», 30 giorni.
- All'ordine, `dimsum.src` viene copiato in `orders.trafficSource` / `trafficCampaign`.
- Le visite si cancellano dopo circa 13 mesi (cron giornaliero, `purgeExpiredData`).
- I cookie sono elencati nella cookie policy.

## Ordine fatto da un altro browser (link aperto in Instagram, ordine da Chrome)

L'ordine va comunque a chi ha portato la persona:

1. Dentro il browser di Instagram o TikTok ogni indirizzo porta con sé `?da=instagram` o
   `?da=tiktok`. Con «Apri in Chrome / nel browser» la provenienza passa al nuovo browser.
2. Se l'ordine arriva senza provenienza, il server cerca una visita tracciata dello stesso telefono
   negli ultimi 3 giorni: stessa rete (impronta HMAC dell'IP, non reversibile) e stesso sistema
   (iOS, Android…). L'impronta resta salvata solo 3 giorni (cron giornaliero). La privacy policy
   lo spiega.

## Limiti

- Chi scansiona un QR vecchio che porta all'indirizzo semplice risulta «Sito web».
- Il collegamento per rete e telefono è una stima: chi nel frattempo cambia rete, per esempio
  passa dal Wi-Fi ai dati, o ordina da un computer, risulta «Sito web».
