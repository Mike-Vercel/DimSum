# Da dove arrivano i clienti

Gestionale → **Statistiche** → «Da dove arrivano»: per ogni provenienza mostra visite, persone
diverse, ordini, incasso, conversione (ordini / persone) e nuovi clienti nel periodo scelto.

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
- Il server salva la visita in `site_visits` senza IP né dati personali. Usa due cookie di prima
  parte:
  - `dimsum.vid`: codice casuale, 6 mesi;
  - `dimsum.src`: ultima provenienza diversa da «Diretto», 30 giorni.
- All'ordine, `dimsum.src` viene copiato in `orders.trafficSource` / `trafficCampaign`.
- Le visite si cancellano dopo circa 13 mesi (cron giornaliero, `purgeExpiredData`).
- I cookie sono elencati nella cookie policy.

## Limiti

- Chi scansiona un QR vecchio che porta all'indirizzo semplice risulta «Diretto».
- Chi apre il link nell'app di Instagram e poi ordina da Chrome è un'altra persona per il sito.
  L'ordine risulta «Diretto», salvo che riapra da un link.
