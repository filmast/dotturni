# Dotturni

App per i turni mensili di un reparto. Le pagine (`docs/`) stanno su GitHub Pages, i dati e le email su Google Apps Script (`google/`). Costo: zero, entro i limiti gratuiti.

In questo archivio **non ci devono essere nomi, turni, email o altri dati di persone**: è pubblico.

- `docs/config.js`: indirizzo del servizio Google. È l'unico file da modificare per collegare le due parti.
- `docs/logica.js`: regole di accesso. Lo stesso codice è incluso in `google/Codice.gs`, che è quello che decide.
- `docs/engine.js`: generatore del turno e controllo delle regole.
- `google/Codice.gs`: file unico da incollare nell'editor di Apps Script. È generato dai sorgenti.

## Aggiornare
Pagine: basta modificare i file in `docs/`. Servizio Google: incolla il nuovo `Codice.gs`, poi Esegui il deployment, Gestisci deployment, matita, Versione: Nuova versione. Così l'indirizzo non cambia.

## Limiti da conoscere
100 destinatari email al giorno e 30 richieste contemporanee con un account Google gratuito.

Revisione grafica guidata da [unslop](https://github.com/heydamir/unslop) di Damir Sokolovsky, CC BY 4.0. Carattere Figtree, licenza OFL. PDF con jsPDF, licenza MIT.
