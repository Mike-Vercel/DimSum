# Stampa automatica delle comande

Quando la cucina accetta un ordine, DIMSUM stampa da solo la comanda su una o più stampanti
del ristorante. La prima stampante supportata è la **Epson TM-T20III** (M267E). Anche le
altre stampanti termiche ESC/POS si possono aggiungere.

## Come funziona

```
 DIMSUM (Vercel)                          Ristorante (rete locale)
 ───────────────                          ─────────────────────────────────────────
 ordine accettato                         computer con «DIMSUM Stampa»
   └─ lavoro di stampa nel database  ◄──── chiede le comande (HTTPS, solo in uscita)
      (stessa transazione)            ───► riceve i byte ESC/POS della comanda
                                            └─ TCP 9100 ──► Epson TM-T20III
                                            ◄── stato carta/coperchio, conferma di stampa
```

- **Perché serve un computer nel locale.** Vercel non può aprire connessioni verso la rete del
  ristorante, e la TM-T20III non supporta Server Direct Print, la funzione con cui una stampante
  scarica da sola le stampe dal server. Un piccolo servizio locale fa da ponte: si collega lui a
  DIMSUM, quindi non serve aprire porte sul router.
- **Comanda sempre creata.** Il lavoro di stampa nasce nella stessa transazione
  dell'accettazione. Se il computer è spento o internet non va, la comanda resta in coda ed esce
  appena il collegamento torna. Dopo 3 ore non esce più: viene segnata «non stampata».
- **Niente doppioni.**
  - Ogni ordine si stampa in automatico una volta sola per stampante: c'è una chiave unica nel
    database.
  - Il servizio locale tiene un registro delle comande già stampate. Se l'esito non arriva a
    DIMSUM (per esempio la rete cade dopo la stampa), la comanda non viene ristampata.
- **Stampa immediata.** Durante l'orario di servizio (da 60 minuti prima dell'apertura a 45
  minuti dopo la chiusura) il servizio resta in attesa e la comanda esce in meno di un secondo.
  A locale chiuso controlla ogni 15 minuti, così il database può spegnersi. Una stampa di prova
  o una ristampa chiesta dal gestionale lo tiene sveglio per 15 minuti.
- **Stato della stampante.** Il servizio chiede alla stampante lo stato in tempo reale (comandi
  DLE EOT): carta finita o quasi, coperchio aperto, errore, irraggiungibile. Senza carta la
  comanda non viene mandata: resta in attesa ed esce da sola, entro pochi secondi da quando
  rimetti il rotolo. In cucina compare l'avviso.
- **Conferma di stampa.** Dopo la comanda il servizio manda il comando `GS ( H` e la stampante
  risponde solo quando la carta è uscita. Le stampanti che non lo supportano lo saltano.

## Codice

| Parte | Dove |
|---|---|
| Documento, impaginazione, tabelle caratteri, driver ESC/POS, elenco modelli | `packages/printing` |
| Coda, rendering, protocollo del servizio locale, gestionale | `apps/web/src/server/services/printing` |
| Aggancio all'accettazione e all'annullamento | `apps/web/src/server/services/orders/commands.ts` |
| API del servizio locale | `POST /api/v1/print-agent/sync` (chiave `Bearer dps_…`) |
| API del gestionale | `/api/v1/admin/printing/*`, `/api/v1/admin/orders/[id]/print` |
| Pagina del gestionale | `/admin/stampanti` |
| Servizio locale (Node.js, nessuna dipendenza) | `apps/web/public/stampa/dimsum-stampa.mjs` |
| Database | tabelle `print_agents`, `printers`, `print_jobs` (migrazione `20261201090000_printing`) |
| Test | `packages/printing/test`, `.../printing/agent-script.test.ts`, `apps/web/e2e/api/printing.spec.ts` |

### Aggiungere una stampante o un protocollo

- **Altra stampante ESC/POS.** Aggiungi un modello in `packages/printing/src/models.ts`, con
  colonne, tabella caratteri e funzioni supportate (taglierina, stato, conferma).
- **Altro linguaggio** (per esempio StarPRNT o Epson ePOS-Print XML). Scrivi un driver accanto
  a `escpos.ts`, che trasforma lo stesso `TicketDocument` in byte.
- **Altro collegamento.** Aggiungi un trasporto in `printBytes` del servizio locale e alzane la
  `VERSION`. I computer installati si aggiornano da soli: DIMSUM annuncia
  `PRINT_AGENT_VERSION` in `agent.ts`, e il test verifica che le due versioni coincidano.

## Configurazione nel ristorante: prima Epson TM-T20III

### 1. La stampante in rete

1. Collega la TM-T20III al router o allo switch del locale con un cavo di rete. Il modello
   Ethernet ha la porta LAN dietro.
2. Accendila. Di serie prende l'indirizzo IP dal router (DHCP).
3. Trova l'indirizzo IP (es. `192.168.1.50`) in uno di questi modi:
   - il **foglio di stato della rete**. Con il cavo collegato, tieni premuto per circa 3 secondi
     il piccolo pulsante sul retro, vicino alla presa di rete. Serve la punta di una penna o una
     graffetta. Esce un foglio con «IP Address»;
   - l'elenco dei dispositivi collegati nella pagina del router (cerca «EPSON»);
   - dal computer del locale, dopo il passo 2: `node dimsum-stampa.mjs cerca`.

   Se l'indirizzo è **192.168.192.168**, la stampante non ha ricevuto un indirizzo dal router e
   usa quello di fabbrica. Assegnale un indirizzo della rete del locale con **EpsonNet Config**
   (gratuito, dal sito Epson), oppure chiedi al tecnico di CWA che indirizzo usa.
4. **Consigliato:** nel router fissa quell'indirizzo per la stampante (DHCP «statico», detto
   anche «prenotazione»). Così l'indirizzo non cambia dopo un riavvio. Se la stampante è già
   usata dal gestionale CWA, **non cambiarle l'indirizzo**: usa lo stesso in DIMSUM.

### 2. Il computer del locale

Va bene qualsiasi computer Windows 10/11 sempre acceso negli orari di servizio, anche quello
della cassa. In alternativa un Linux o un Raspberry Pi. Deve essere nella **stessa rete** della
stampante e avere internet.

1. Gestionale DIMSUM → **Stampanti** → **Collega un computer** → dai un nome
   (es. «PC cassa») → **Crea chiave e istruzioni**.
2. Sul computer del locale installa **Node.js LTS** da <https://nodejs.org> (una volta sola).
3. Sempre sul computer del locale, premi **Scarica installazione per Windows**, apri il file e
   conferma la richiesta di amministratore.
   - Il programma si installa in `C:\ProgramData\DIMSUM Stampa`.
   - Parte subito e ripartirà da solo a ogni accensione: è un'attività pianificata che parte
     all'avvio, anche senza nessun utente collegato, e si riavvia se si chiude.
   - Il file di installazione si cancella da solo, perché contiene la chiave.
4. Nel gestionale il computer diventa **Collegato**. Sul computer puoi vedere lo stato delle
   stampanti su <http://localhost:47913>.

### 3. La stampante in DIMSUM

1. Gestionale → **Stampanti** → **Aggiungi stampante**.
2. Compila:
   - **Postazione:** Cucina.
   - **Modello:** Epson TM-T20III.
   - **Computer di stampa:** quello appena collegato.
   - **Tipo di collegamento:** In rete (indirizzo IP).
   - **Indirizzo IP:** quello del foglio di stato.
   - **Porta:** `9100`.
   - **Carta:** 80 mm.
3. Premi **Stampa di prova**. Deve uscire «STAMPA DI PROVA» con accenti ed euro leggibili, e la
   carta deve essere tagliata.
4. Prova vera: fai un ordine di prova dal sito e accettalo dalla Cucina. La comanda esce da sola.

### Più stampanti

Aggiungi altre stampanti allo stesso computer. Per ognuna scegli:

- la **postazione**. «Cassa» stampa anche prezzi e totale, come documento non fiscale.
- le **categorie**. Per esempio il bar riceve solo le bevande; la comanda indica quanti altri
  prodotti ci sono nelle altre postazioni.
- i **tipi di ordine**: solo consegne o solo ritiri.
- il numero di **copie**.

### Convivenza con il gestionale CWA

- DIMSUM **non modifica** le impostazioni della stampante: indirizzo, interfaccia e memory
  switch restano quelli di CWA.
- Ogni comanda usa una connessione breve sulla porta 9100, chiusa subito dopo. Se in quel
  momento sta stampando CWA, DIMSUM riprova dopo pochi secondi.
- Il controllo dello stato apre una connessione di meno di un secondo, una volta al minuto. Se
  dà fastidio a CWA, disattiva «Controlla carta e coperchio» nella stampante (Modifica).
- Se CWA stampa già le comande della cucina sulla stessa stampante, decidi quale dei due le
  stampa. Altrimenti ogni ordine esce due volte. In DIMSUM puoi lasciare la stampa solo a mano
  spegnendo «Stampa da sola quando accetti un ordine».
- Stampante collegata via **USB** al PC con CWA: installala in Windows, condividila
  (Proprietà stampante → Condivisione) e in DIMSUM scegli «Condivisa su Windows». Le comande
  passano dalla coda di stampa di Windows, insieme a quelle di CWA. In questo modo lo stato
  della carta non è disponibile.

### Problemi frequenti

| Problema | Cosa fare |
|---|---|
| Computer «Non risponde» | Il computer è acceso e su internet? Riavvialo: il servizio riparte da solo. |
| «La stampante … non risponde» | Stampante accesa e col cavo di rete? Indirizzo IP giusto (foglio di stato)? Dal computer: `node "C:\ProgramData\DIMSUM Stampa\dimsum-stampa.mjs" stato 192.168.1.50` |
| Non conosco l'IP | Foglio di stato (pulsantino sul retro, 3 secondi), elenco del router, oppure `… dimsum-stampa.mjs cerca` |
| Accenti sbagliati | Modifica → Avanzate → Tabella caratteri: prova PC850 o Windows-1252 |
| Righe che vanno a capo male | Modifica → Avanzate → Caratteri per riga (80 mm = 48, 58 mm = 35) |
| Comanda «Non stampata» | Ristampala dall'ordine (Comande stampate → Ristampa) o da Stampanti → Riprova |
| Chiave persa o finita in mani sbagliate | Stampanti → Rinnova chiave: la vecchia smette subito di funzionare. Reinstalla con la nuova. |

Comandi utili sul computer del locale, da un Prompt dei comandi:

```
cd "C:\ProgramData\DIMSUM Stampa"
node dimsum-stampa.mjs cerca                  cerca le stampanti in rete
node dimsum-stampa.mjs stato 192.168.1.50     carta, coperchio, errori
node dimsum-stampa.mjs prova 192.168.1.50     stampa una prova senza passare da DIMSUM
node dimsum-stampa.mjs disinstalla            toglie l'avvio automatico
```

Il registro del servizio è in `C:\ProgramData\DIMSUM Stampa\logs\dimsum-stampa.log`.
