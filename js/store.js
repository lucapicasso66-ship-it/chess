/*
 * Scacchi Coach — persistenza locale (CC.store)
 * Dati leggeri (impostazioni, profilo, progressi, partita in corso) in
 * localStorage chiave 'scacchi-coach-v1', sincroni e recuperabili anche
 * a crash. Dati pesanti (cronologia partite + cache analisi, studi,
 * puzzle personali, partite amico, errori) in IndexedDB: localStorage
 * ha ~5 MB e ~110 partite analizzate lo saturavano. hydrate(state)
 * migra i vecchi dati localStorage in IndexedDB in modo idempotente
 * (backup pre-migrazione in IndexedDB, localStorage alleggerito solo
 * dopo verifica); se IndexedDB manca o è bloccato si resta su
 * localStorage con sfratto LRU delle cache analisi più vecchie.
 * In Node (o senza storage) memoria volatile, così i test girano ovunque.
 * Nessun crash su dati corrotti/vecchi: load() ritorna default + recovered.
 */
(function (root) {
  'use strict';

  var KEY = 'scacchi-coach-v1';
  var CORRUPT_KEY = 'scacchi-coach-v1-corrupt'; // copia grezza se load() trova dati illeggibili
  var VERSION = 1;
  var DAY = 24 * 60 * 60 * 1000;
  var INTERVALS = [1, 3, 7, 16, 35]; // giorni, ripetizione dilazionata
  var DEBOUNCE_MS = 300;
  var MAX_GAMES = 500;
  var MAX_MISTAKES = 1000;
  var MAX_SEEN = 3000;
  var MAX_PGN_CHARS = 200 * 1024; // per partita
  var MAX_MOVES = 2000;           // semimosse per partita
  var MAX_IMPORT_CHARS = 32 * 1024 * 1024;
  /* Collezioni pesanti migrate in IndexedDB (vedi hydrate). */
  var HEAVY_FIELDS = ['games', 'studies', 'personalPuzzles', 'friendGames', 'mistakes'];
  var IDB_NAME = 'scacchi-coach-db';
  var IDB_STORE = 'kv';
  var IDB_HEAVY_KEY = 'heavy-v1';
  var IDB_BACKUP_KEY = 'pre-migration-backup-v1';
  var IDB_UNKNOWN_BACKUP_KEY = 'heavy-unknown-backup-v1'; // copia raw di un payload heavy-v1 di forma/v ignota
  /* Sfratto LRU cache analisi: le partite non si cancellano mai da sole,
   * la cache (rigenerabile rianalizzando) sì, oltre questi tetti. */
  var MAX_ANALYSIS_CACHES = 300;
  var ANALYSIS_CACHE_BYTE_BUDGET = 24 * 1024 * 1024; // stima JSON
  /* Fallback localStorage: sotto questa soglia si sfrattano le cache
   * più vecchie PRIMA di sbattere contro la quota (~5 MB). */
  var LS_SOFT_LIMIT_CHARS = 4200000;
  var UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  var FEN_RE = /^[1-8pnbrqkPNBRQK]+(?:\/[1-8pnbrqkPNBRQK]+){7} [wb] (?:-|[KQkq]{1,4}) (?:-|[a-h][36]) \d{1,3} \d{1,4}$/;

  /* ---------------- storage backend ---------------- */

  var memoryStore = {}; // fallback volatile (Node / file:// senza permessi)

  function detectStorage() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return null;
      var probe = KEY + '__probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return localStorage;
    } catch (e) {
      /* Quota piena: la probe in scrittura lancia anche se i dati
       * esistenti sono leggibili. Dichiarare il backend assente
       * farebbe partire l'app su memoria volatile (dati veri
       * ignorati, save "riusciti" nel nulla): se la chiave
       * principale si legge, il backend resta quello vero e gli
       * errori di scrittura li gestisce writeNow (quota/trim).
       * null solo se la lettura e' vuota o negata a sua volta. */
      try {
        var existing = localStorage.getItem(KEY);
        if (typeof existing === 'string' && existing) return localStorage;
      } catch (e2) { /* lettura negata: backend assente */ }
      return null;
    }
  }

  var backend = detectStorage();
  var lastError = null;
  /* Esito dell'ultimo salvataggio, leggibile dalla UI via lastSaveInfo():
   * {ok, trimmed, droppedGames, droppedMistakes, droppedStudies,
   * droppedPuzzles, droppedFriend, droppedCache, droppedSeenReview,
   * reason, at}. trimmed=true significa che su disco è finita una copia
   * tagliata per quota piena e che lo stato in memoria è stato
   * alleggerito allo stesso modo; i contatori dropped* dicono quanti
   * record di ciascun tipo sono caduti in quel taglio (0 se nessuno). */
  var lastSaveInfo = null;
  var recoveredFlag = false; // true se l'ultimo load() ha trovato dati corrotti
  /* Esito copia grezza in CORRUPT_KEY all'ultimo load(): true = copia
   * integrale salvata (o già presente identica), false = corruzione
   * rilevata ma copia integrale NON salvata, null = nessuna corruzione
   * rilevata. La UI lo legge via corruptCopySaved(): senza, il banner
   * prometteva una copia scaricabile anche quando la quota l'aveva
   * impedita. */
  var corruptCopyFlag = null;
  /* Anti-conflitto multi-scheda: revisione (_savedAt sul blob, in
   * fallback _heavy.savedAt dei blob leggeri vecchi) dell'ultimo blob
   * che QUESTA istanza ha letto (load) o scritto con successo.
   * null = mai letto/scritto (primo save senza load: si procede);
   * 0 = load senza marcatore (vuoto/legacy/corrotto). In save(), se
   * su disco c'è una revisione più nuova, un'altra scheda/PWA ha
   * salvato dopo di noi: scrivere sopra cancellerebbe le sue
   * partite/progressi con la nostra copia stantia, quindi si rifiuta
   * (reason 'conflitto-altra-scheda') finché load/import/clear non
   * riallineano. Blob su disco illeggibile o senza marcatore:
   * controllo non determinabile, si procede come prima. */
  var knownSavedAt = null;
  var savedAtFloor = 0;     // max revisione vista/coniata: mint monotono
  var lastMintedSavedAt = 0; // revisione dell'ultimo serialize*()
  var pendingTimer = null;
  var pendingState = null;

  function storageGet(key) {
    var k = key || KEY;
    if (backend) return backend.getItem(k);
    return Object.prototype.hasOwnProperty.call(memoryStore, k) ? memoryStore[k] : null;
  }

  function storageSet(value, key) {
    var k = key || KEY;
    if (backend) backend.setItem(k, value);
    else memoryStore[k] = value;
  }

  function storageRemove(key) {
    var k = key || KEY;
    if (backend) backend.removeItem(k);
    else delete memoryStore[k];
  }

  /* ---------------- IndexedDB (dati pesanti) ----------------
   * Adapter minimo {get,put,del} -> Promise, iniettabile nei test.
   * idbMode: 'unknown' finché hydrate() non ha provato, poi 'idb'
   * oppure 'unavailable' (fallback localStorage pieno). Finché è
   * 'unknown' i save scrivono tutto in localStorage: mai alleggerire
   * prima di sapere che IndexedDB ha davvero i dati. */
  var idbMode = 'unknown';
  var idbAdapter = null;      // adapter iniettato (test) o creato lazy
  var idbAdapterInjected = false;
  var heavyExpectedInIdb = false; // load() ha visto il marcatore _heavy
  var expectedHeavyCounts = null;
  var expectedHeavySig = null; // firma id pesanti attesa dal blob leggero (_heavy.sig)
  var legacyHeavyInLs = false;    // load() ha visto collezioni pesanti in LS
  var lastHeavySig = null;
  var heavyQueueTimer = null;
  var heavyPendingState = null;
  var heavyQueuedJob = null; // job pesanti in coda non ancora partito
  var heavyWriteChain = Promise.resolve();
  var heavyErrorHandler = null;
  var migrationInfo = null;
  /* Timeout hydrate (audit 2026-12-20): se IndexedDB e' appeso,
   * hydrate() si risolve comunque entro HYDRATE_TIMEOUT_MS con un
   * esito degradato esplicito (mode 'localstorage', timedOut/
   * degraded true): app.js sblocca export/reset/import solo alla
   * risoluzione della promise, quindi senza timeout restavano
   * bloccati per sempre. La risoluzione tardiva e' gestita in
   * sicurezza (vedi hydrate/checkLate): applicata solo se i
   * pesanti non sono cambiati dopo il timeout, altrimenti ignorata
   * e segnalata in hydrateStatus()/migrationInfo(), mai
   * sovrascritta sopra dati piu' nuovi o cancellazioni. */
  var HYDRATE_TIMEOUT_MS = 9000;
  var hydrateStatus = null;      // ultimo esito hydrate, via hydrateStatus()
  var hydrateInFlight = null;    // promise hydrate in corso (coalescenza)
  var hydrateInFlightState = null;
  /* Hook quota registrabile (onQuotaPrune): chiamato sincrono su
   * quota piena PRIMA di ridurre/cancellare record o fallire, per
   * liberare spazio ausiliario (tipico: chiavi cc-review-* via
   * pruneReviewKeys()). Default null = no-op sicuro: niente viene
   * cancellato finche' app.js non registra una policy. Il callback
   * riceve {storage, reason:'quota', pruneReviewKeys} e ritorna
   * quante chiavi ha liberato (o true). */
  var quotaPruneHandler = null;
  var quotaPrunedThisSave = 0;
  /* Epoch anti-resurrezione: clear() e importBackup() lo incrementano.
   * Una hydrate() ancora pendente (IndexedDB lento, timeout UI già
   * scaduto) cattura l'epoch all'avvio e abortisce senza toccare
   * stato/storage se nel frattempo l'utente ha azzerato o ripristinato
   * un backup: altrimenti riscriverebbe i vecchi pesanti sopra il
   * reset/import. Le scritture IDB di hydrate passano inoltre dalla
   * stessa heavyWriteChain delle delete di clear()/save pesanti, così
   * l'ordine put->delete (o put->put dell'import) è garantito anche
   * se il clear arriva mentre il put di hydrate è già in coda. */
  var storeEpoch = 0;

  function enqueueIdbWrite(fn) {
    var p = heavyWriteChain.then(fn);
    heavyWriteChain = p.catch(function () { /* l'errore va al chiamante */ });
    return p;
  }

  function realIdbAdapter() {
    if (typeof indexedDB === 'undefined' || !indexedDB) return null;
    var dbPromise = null;
    function openDb() {
      if (!dbPromise) {
        dbPromise = new Promise(function (resolve, reject) {
          var req;
          try { req = indexedDB.open(IDB_NAME, 1); }
          catch (e) { reject(e); return; }
          req.onupgradeneeded = function () {
            var db = req.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
          };
          req.onsuccess = function () {
            var db = req.result;
            db.onversionchange = function () { try { db.close(); } catch (e) {} dbPromise = null; };
            db.onclose = function () { dbPromise = null; };
            resolve(db);
          };
          req.onerror = function () { reject(req.error || new Error('IndexedDB non apribile')); };
          req.onblocked = function () { reject(new Error('IndexedDB bloccato da un’altra scheda')); };
        });
        /* Un open fallito non deve avvelenare i tentativi successivi. */
        dbPromise.catch(function () { dbPromise = null; });
      }
      return dbPromise;
    }
    function tx(mode, run) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var t;
          try { t = db.transaction(IDB_STORE, mode); }
          catch (e) { reject(e); return; }
          var req;
          try { req = run(t.objectStore(IDB_STORE)); }
          catch (e) { reject(e); return; }
          var result;
          if (req) {
            req.onsuccess = function () { result = req.result; };
            req.onerror = function () { reject(req.error || t.error); };
          }
          t.oncomplete = function () { resolve(result); };
          t.onerror = function () { reject(t.error || new Error('Transazione IndexedDB fallita')); };
          t.onabort = function () { reject(t.error || new Error('Transazione IndexedDB annullata')); };
        });
      });
    }
    return {
      get: function (key) { return tx('readonly', function (s) { return s.get(key); }); },
      put: function (key, value) { return tx('readwrite', function (s) { return s.put(value, key); }); },
      del: function (key) { return tx('readwrite', function (s) { return s.delete(key); }); }
    };
  }

  function getIdbAdapter() {
    if (idbAdapterInjected) return idbAdapter;
    if (!idbAdapter) idbAdapter = realIdbAdapter();
    return idbAdapter;
  }

  function extractHeavy(state) {
    var heavy = {};
    HEAVY_FIELDS.forEach(function (f) {
      heavy[f] = (state && Array.isArray(state[f])) ? state[f] : [];
    });
    return heavy;
  }

  function heavyCounts(heavy) {
    var counts = {};
    HEAVY_FIELDS.forEach(function (f) {
      counts[f] = (heavy && Array.isArray(heavy[f])) ? heavy[f].length : 0;
    });
    return counts;
  }

  function heavyIsEmpty(heavy) {
    return HEAVY_FIELDS.every(function (f) {
      return !heavy || !Array.isArray(heavy[f]) || heavy[f].length === 0;
    });
  }

  /* Impronta economica delle collezioni pesanti: evita di riscrivere
   * decine di MB in IndexedDB a ogni mossa (la partita in corso è
   * leggera). Copre id, dimensioni e i campi che cambiano davvero
   * (cache analisi, voto, mosse amico, ripasso errori). */
  /* Hash economico di una stringa per l'impronta: rileva anche cambi
   * a parità di lunghezza (titoli, spiegazioni) senza copiare testi
   * lunghi nella firma a ogni salvataggio. */
  function strSig(v) {
    if (typeof v !== 'string' || !v) return '';
    var h = 5381;
    for (var i = 0; i < v.length; i++) h = ((h << 5) + h + v.charCodeAt(i)) | 0;
    return v.length + '.' + h;
  }

  /* Hash del contenuto di una lista di mosse UCI: la sola lunghezza
   * non vedeva una mossa sostituita a parità di conteggio (import
   * sopra una partita con stesso id/lunghezza, correzione amico). */
  function listSig(v) {
    return Array.isArray(v) && v.length ? strSig(v.join(',')) : '';
  }

  /* Memo firma PGN per record (vedi pgnSig in heavySignature). */
  var pgnSigMemo = (typeof WeakMap === 'function') ? new WeakMap() : null;

  function heavySignature(state) {
    /* Oltre ai campi storici: scalari/stringhe brevi prima omessi
     * (livello, bot/Maia/Max, provenienza, FEN iniziale, accuracy,
     * forma della cache analisi, createdAt/interval/myColor degli
     * altri record). Senza, una modifica a parita' degli altri campi
     * (tipico: import di un backup quasi identico) non riscriveva
     * IndexedDB e al reload il vecchio valore tornava. Costo: solo
     * letture/hash di stringhe corte, niente deep-scan di cache o
     * nodi esplorazione (contenuto coperto da at/hash; il caso
     * residuo lo chiude lastHeavySig=null in importBackup).
     * Formato solo in memoria: cambiarlo forza una riscrittura.
     * Normalizzazione come sanitize (audit 2026-12-20): ogni campo
     * passa dagli stessi cleaner/troncamenti del payload scritto
     * (titolo studio 200, nomi amico 24, white/black 60, spiegazione
     * errori 2000, pgn/mosse cappati, whitelist...), cosi' la firma
     * dello stato vivo combacia con quella del payload sanitizzato
     * e un valore oltre il cap non forza una riscrittura IndexedDB
     * a ogni save. Eccezione: i timestamp restano grezzi (il clamp
     * sanitize usa now+DAY, un tetto mobile: normalizzarli qui
     * farebbe cambiare la firma a ogni save per date future; quel
     * caso lo chiude la baseline live in writeHeavyNow). */
    function gradeSig(gr) {
      if (!isPlainObject(gr)) return '';
      return clampNum(gr.grade, 0, 10, '') + '.' +
        clampNum(gr.accuracy, 0, 100, 0) + '.' +
        clampInt(gr.acpl, 0, 2000, 0);
    }
    function resultSig(v) {
      return ['1-0', '0-1', '1/2-1/2', '*'].indexOf(v) >= 0 ? v : '*';
    }
    function pgnSig(rec) {
      /* Memo esatta per oggetto (audit 2026-12-21 sera): il PGN e'
         l'unico campo lungo della firma (cap 200 KB/record) e
         heavySignature gira a ogni save: con molte partite da
         import ostile (150 x 200 KB) si ri-hashavano ~30 MB a
         ogni mossa salvata. WeakMap record->{pgn,sig}: hit solo
         se la stringa e' identica (===), quindi una mutazione a
         parita' di lunghezza cambia firma come prima; oggetti
         nuovi (payload sanitizzato, hydrate) ricalcolano una
         volta. Nessun campionamento: esattezza invariata. */
      var v = rec && rec.pgn;
      if (pgnSigMemo && rec && typeof rec === 'object') {
        var hit = pgnSigMemo.get(rec);
        if (hit && hit.pgn === v) return hit.sig;
        var pgnM = cleanStr(v, MAX_PGN_CHARS, '');
        var sigM = pgnM.length + ':' + strSig(pgnM);
        pgnSigMemo.set(rec, { pgn: v, sig: sigM });
        return sigM;
      }
      var pgn = cleanStr(v, MAX_PGN_CHARS, '');
      return pgn.length + ':' + strSig(pgn);
    }
    function movesSig(v, cap) {
      var moves = cleanUciList(v);
      if (cap) moves = moves.slice(0, cap);
      return moves.length + ':' + listSig(moves);
    }
    function cacheDegraded(c) {
      if (typeof c.degraded === 'boolean') return c.degraded;
      return (Array.isArray(c.moves) ? c.moves : []).some(function (m) {
        return isPlainObject(m) && (m.degraded || m.degradedAfter ||
          m.skip || m.skipped || m.bound || m.boundAfter ||
          m.engine === 'fallback' || m.engineAfter === 'fallback');
      });
    }
    var parts = [];
    (Array.isArray(state.games) ? state.games : []).forEach(function (g) {
      if (!g) return;
      var moves = cleanUciList(g.movesUci);
      var cacheCap = moves.length ? moves.length : MAX_CACHE_PLIES_PGN_ONLY;
      var maia = cleanBool(g.maia, false);
      var maiaElo = maia ? cleanMaiaElo(g.maiaElo) : null;
      var engineMax = cleanBool(g.engineMax, false);
      var botName = cleanBotName(g.botName) ||
        (maia && maiaElo ? 'Maia ' + maiaElo : null) ||
        (engineMax ? 'Stockfish 19 Max' : null);
      var openingName = typeof g.opening === 'string'
        ? stripTextControls(cleanStr(g.opening, 120, '').replace(/[<>]/g, ''))
        : (isPlainObject(g.opening)
          ? stripTextControls(cleanStr(g.opening.name, 120, '')
              .replace(/[<>]/g, '')) : '');
      parts.push('g' + cleanId(g.id) + ':' + moves.length +
        ':' + listSig(moves) +
        ':' + pgnSig(g) +
        ':' + resultSig(g.result) +
        ':' + (isPlainObject(g.analysisCache) &&
          Array.isArray(g.analysisCache.moves) &&
          g.analysisCache.moves.length
          ? (g.analysisCache.at || 0) + '.' +
            Math.min(g.analysisCache.moves.length, cacheCap) +
            '.' + clampInt(g.analysisCache.ms, 50, 30000, 300) + '.' +
            strSig(cleanEngineName(g.analysisCache.engine)) + '.' +
            (cacheDegraded(g.analysisCache) ? 1 : 0) : 0) +
        ':' + (isPlainObject(g.exploration)
          ? (g.exploration.updatedAt || 0) + '.' +
            Math.min(Array.isArray(g.exploration.nodes)
              ? g.exploration.nodes.length : 0, MAX_EXPLORATION_NODES) + '.' +
            (g.exploration.cursor == null ? '' : g.exploration.cursor) + '.' +
            strSig((cleanStr(g.exploration.hash, 64, '') || '')
              .replace(/[^A-Za-z0-9_-]/g, '')) : '') +
        ':' + gradeSig(g.grade) +
        ':' + gradeSig(g.gradeW) +
        ':' + gradeSig(g.gradeB) +
        ':' + strSig(stripTextControls((cleanStr(g.white, 60, '') || '').replace(/[<>\"]/g, ''))) +
        ':' + strSig(stripTextControls((cleanStr(g.black, 60, '') || '').replace(/[<>\"]/g, ''))) +
        ':' + (typeof g.date === 'number' && isFinite(g.date) ? g.date : 0) +
        ':' + cleanColor(g.playerColor) +
        ':' + cleanMode(g.mode) +
        ':' + strSig(openingName) +
        ':' + strSig(isPlainObject(g.opening)
          ? cleanEcoCode(g.opening.eco) : '') +
        ':' + clampInt(g.hintsUsed, 0, 10000, 0) +
        ':' + (cleanLevel(g.level) == null ? '' : cleanLevel(g.level)) +
        ':' + (cleanGradeSide(g.gradeSide) || '') +
        ':' + strSig(cleanBotId(g.botId)) + ':' + strSig(botName) + ':' +
        strSig(cleanTimeClass(g.botStyle)) +
        ':' + (maia ? 1 : 0) + '.' + (maiaElo || '') + '.' +
        (engineMax ? 1 : 0) + '.' +
        (engineMax ? (cleanEngineMaxMs(g.engineMaxMs) || '') : '') +
        ':' + strSig(cleanSource(g.source)) + ':' +
        strSig(cleanSourceId(g.sourceId)) + ':' +
        strSig(cleanTimeClass(g.timeClass)) +
        ':' + strSig(cleanFen(g.startFen)) + ':' +
        strSig(cleanFen(g.fromFenStart)) +
        ':' + (g.playerSideKnown === false ? 0 : 1));
    });
    (Array.isArray(state.studies) ? state.studies : []).forEach(function (st) {
      if (!st) return;
      var year = (typeof st.year === 'number' && isFinite(st.year))
        ? String(Math.round(st.year)) : cleanTitle(st.year, 20);
      parts.push('s' + cleanId(st.id) + ':' + pgnSig(st) +
        ':' + movesSig(st.movesUci) +
        ':' + strSig(cleanTitle(st.title, 200) || 'Studio senza titolo') +
        ':' + strSig(cleanTitle(st.white, 120)) +
        ':' + strSig(cleanTitle(st.black, 120)) +
        ':' + strSig(cleanTitle(st.event, 200)) +
        ':' + year + ':' + resultSig(st.result) +
        ':' + strSig(cleanFen(st.startFen)) +
        ':' + (st.createdAt || 0));
    });
    (Array.isArray(state.personalPuzzles) ? state.personalPuzzles : [])
      .forEach(function (pz) {
        if (!pz) return;
        parts.push('p' + cleanId(pz.id) + ':' +
          movesSig(pz.moves, MAX_PUZZLE_MOVES) +
          ':' + strSig(cleanFen(pz.fen)) +
          ':' + strSig(cleanTitle(pz.title, 200) || 'Puzzle personale') +
          ':' + (pz.createdAt || 0));
      });
    (Array.isArray(state.friendGames) ? state.friendGames : []).forEach(function (g) {
      if (!g) return;
      var names = isPlainObject(g.names) ? g.names : {};
      function friendName(v, fallback) {
        var n = stripTextControls((cleanStr(v, 24, '') || '')
          .replace(/[<>"']/g, '')).trim();
        return n || fallback;
      }
      parts.push('f' + cleanId(g.id) + ':' +
        movesSig(g.moves, MAX_FRIEND_MOVES) +
        ':' + (g.updatedAt || 0) +
        ':' + ((g.resigned === 'w' || g.resigned === 'b') ? g.resigned : '') +
        ':' + (g.drawAgreed === true ? 1 : 0) +
        ':' + (g.offerDraw === true ? 1 : 0) +
        ':' + ((g.offerBy === 'w' || g.offerBy === 'b') ? g.offerBy : '') +
        ':' + strSig(friendName(names.w, 'Bianco')) +
        ':' + strSig(friendName(names.b, 'Nero')) +
        ':' + ((g.myColor === 'w' || g.myColor === 'b') ? g.myColor : '') +
        ':' + (g.createdAt || 0));
    });
    (Array.isArray(state.mistakes) ? state.mistakes : []).forEach(function (m) {
      if (!m) return;
      var played = isUci(m.playedUci) ? m.playedUci
        : (isUci(m.move) ? m.move : '');
      parts.push('m' + cleanId(m.id) + ':' + (m.due || 0) +
        ':' + clampInt(m.reps, 0, 10000, 0) +
        ':' + clampInt(m.occurrences, 1, 10000, 1) +
        ':' + clampInt(m.lapses, 0, 10000, 0) +
        ':' + (m.lastReviewedAt || 0) + ':' + (m.lastSeenAt || 0) +
        ':' + strSig(cleanFen(m.fen)) + ':' + strSig(played) +
        ':' + strSig(isUci(m.bestUci) ? m.bestUci : '') +
        ':' + strSig((cleanStr(m.sanPlayed, 20) || '')
          .replace(/[^a-zA-Z0-9+#=x-]/g, '')) +
        ':' + strSig((cleanStr(m.sanBest, 20) || '')
          .replace(/[^a-zA-Z0-9+#=x-]/g, '')) +
        ':' + strSig((cleanStr(m.theme, 60) || '')
          .replace(/[^a-zA-Z0-9_-]/g, '')) +
        ':' + strSig(stripTextControls((cleanStr(m.explanation, 2000) || '')
          .replace(/[<>]/g, ''), true)) +
        ':' + clampNum(m.intervalDays, 0, 365, INTERVALS[0]) +
        ':' + (m.createdAt || 0));
    });
    /* Ordine-insensibile (audit 2026-12-19 sera): app.js tiene
     * friendGames decrescenti (recenti in testa) mentre
     * cleanCollection/sanitizeHeavy le riordina crescenti, quindi
     * la firma dello stato vivo non combaciava MAI con quella del
     * payload scritto (lastHeavySig) e ogni save riscriveva
     * IndexedDB per intero. Ordinando le parti (prefisso
     * collezione + id + contenuto: deterministico anche con id
     * duplicati) la firma dipende solo dal contenuto. */
    parts.sort();
    return parts.join('|');
  }

  /* Firma marcatore dei pesanti per il blob leggero: id (puliti,
   * dedup, ordinati) per collezione. Economica anche con 500 partite
   * (niente pgn) e stabile allo sfratto quota di cache/esplorazioni
   * (rigenerabili): se al reload il payload IndexedDB ha id diversi
   * da quelli salvati col leggero, la scrittura pesanti era fallita
   * (quota) e partite nuove mancano: hydrate lo segnala invece di
   * farle sparire in silenzio.
   * Vista FILTRATA con gli stessi predicati di drop dei sanitizer
   * (audit 2026-12-18): prima sig/counts venivano dallo stato grezzo
   * mentre il payload IndexedDB e' sanitizzato, quindi un record
   * che sanitize scarta (studio vuoto, puzzle personale con FEN
   * invalida, errore senza UCI, partita fantasma) o un duplicato
   * produceva un falso mismatch a ogni reload. Qui si replicano
   * solo i predicati economici di sopravvivenza + dedup + cap +
   * timestamp clampati come in sanitize: niente sanitize completo
   * dei pesanti a ogni save leggero. */
  function heavyRecordSurvives(field, r) {
    if (!isPlainObject(r)) return false;
    var firstUci = function (v) {
      return Array.isArray(v) && v.length > 0 && isUci(v[0]);
    };
    if (field === 'games') {
      return firstUci(r.movesUci) ||
        (typeof r.pgn === 'string' && !!r.pgn.trim());
    }
    if (field === 'studies') {
      return firstUci(r.movesUci) ||
        (typeof r.pgn === 'string' && !!r.pgn);
    }
    if (field === 'personalPuzzles') {
      return !!cleanFen(r.fen) && firstUci(r.moves);
    }
    if (field === 'mistakes') {
      return !!cleanFen(r.fen) &&
        (isUci(r.playedUci) || isUci(r.move)) && isUci(r.bestUci);
    }
    return true; /* friendGames: basta l'id pulito, controllato fuori */
  }

  /* Timestamp come lo vedra' cleanCollection sul record sanitizzato
   * (clamp [0, now+DAY], default now/0): il grezzo con date stringa
   * o future sceglieva vincitori/cap diversi dal payload. */
  function heavyMarkerTime(field, r) {
    var cap = Date.now() + DAY;
    function cl(v, fb) { return clampNum(v, 0, cap, fb); }
    if (field === 'games') return cl(r.date, Date.now());
    if (field === 'mistakes') {
      return Math.max(cl(r.createdAt, Date.now()), cl(r.lastSeenAt, 0),
        cl(r.lastReviewedAt, 0));
    }
    if (field === 'friendGames') {
      return Math.max(cl(r.createdAt, Date.now()), cl(r.updatedAt, Date.now()));
    }
    return cl(r.createdAt, Date.now()); /* studies, personalPuzzles */
  }

  /* Selezione id per collezione come sanitizeHeavy: sopravvissuti,
   * dedup per id pulito (vince il timestamp maggiore), cap sui piu'
   * recenti. Ritorna {field: [id...]} non ordinati. */
  function heavyMarkerSelection(heavy) {
    var caps = { games: MAX_GAMES, studies: MAX_STUDIES,
      personalPuzzles: MAX_PERSONAL_PUZZLES, friendGames: MAX_FRIEND_GAMES,
      mistakes: MAX_MISTAKES };
    var out = {};
    HEAVY_FIELDS.forEach(function (f) {
      var byId = Object.create(null), recs = [];
      (heavy && Array.isArray(heavy[f]) ? heavy[f] : []).forEach(function (r, i) {
        var id = (r && typeof r.id === 'string') ? cleanId(r.id) : '';
        if (!id || !heavyRecordSurvives(f, r)) return;
        var t = heavyMarkerTime(f, r);
        var prev = byId[id];
        if (!prev) {
          byId[id] = { id: id, t: t, i: i };
          recs.push(byId[id]);
        } else if (t > prev.t) {
          prev.t = t; prev.i = i;
        }
      });
      if (recs.length > caps[f]) {
        recs.sort(function (a, b) {
          return (a.t - b.t) || (a.i - b.i);
        });
        recs = recs.slice(-caps[f]);
      }
      out[f] = recs.map(function (e) { return e.id; });
    });
    return out;
  }

  function heavyMarkerSignature(heavy) {
    var sel = heavyMarkerSelection(heavy);
    var parts = HEAVY_FIELDS.map(function (f) {
      return f + ':' + sel[f].slice().sort().join(',');
    });
    var joined = parts.join('|');
    return hashSuffix(joined) + '.' + joined.length;
  }

  function heavyMarkerCounts(heavy) {
    var sel = heavyMarkerSelection(heavy);
    var counts = {};
    HEAVY_FIELDS.forEach(function (f) { counts[f] = sel[f].length; });
    return counts;
  }

  /* Sfratto LRU delle cache analisi oltre tetto conteggio/byte stimati:
   * cadono le più vecchie (analysisCache.at), le partite restano.
   * Allinea la memoria e ritorna quante cache sono cadute. */
  function pruneAnalysisCaches(state) {
    if (!state || !Array.isArray(state.games)) return 0;
    var cached = [];
    state.games.forEach(function (g, i) {
      if (g && g.analysisCache) {
        /* Stima economica (~180 byte/semimossa nel JSON reale): niente
         * stringify di MB a ogni salvataggio. moves/lines non-array
         * (cache malformata in memoria, es. da versioni vecchie):
         * niente throw — writeNow chiama qui prima di serialize e
         * un crash bloccherebbe ogni save; la sanitize a valle
         * scarta comunque la cache invalida. */
        var cacheMoves = Array.isArray(g.analysisCache.moves)
          ? g.analysisCache.moves : [];
        var bytes = 200 + cacheMoves.reduce(function (a, m) {
          return a + 220 + ((m && Array.isArray(m.lines))
            ? m.lines.length * 160 : 0);
        }, 0);
        cached.push({ i: i, at: num(g.analysisCache.at, 0), bytes: bytes });
      }
    });
    if (cached.length <= MAX_ANALYSIS_CACHES) {
      var total = cached.reduce(function (a, c) { return a + c.bytes; }, 0);
      if (total <= ANALYSIS_CACHE_BYTE_BUDGET) return 0;
    }
    cached.sort(function (a, b) { return a.at - b.at; }); // più vecchie prima
    var totalBytes = cached.reduce(function (a, c) { return a + c.bytes; }, 0);
    var dropped = 0;
    while (cached.length - dropped > MAX_ANALYSIS_CACHES ||
           totalBytes > ANALYSIS_CACHE_BYTE_BUDGET) {
      var victim = cached[dropped];
      if (!victim) break;
      delete state.games[victim.i].analysisCache;
      totalBytes -= victim.bytes;
      dropped++;
    }
    return dropped;
  }

  /* ---------------- utilità ---------------- */

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function clone(v) {
    if (v === undefined) return undefined;
    return JSON.parse(JSON.stringify(v));
  }

  function makeId(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2, 9);
  }

  function num(v, fallback) {
    return (typeof v === 'number' && isFinite(v)) ? v : fallback;
  }

  /* --- validatori per sanitize/import: tipi sbagliati (es. payload HTML
   * in un campo numerico) vengono scartati/sostituiti, mai trattenuti --- */

  function clampNum(v, min, max, fallback) {
    if (typeof v !== 'number' || !isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, v));
  }

  function clampInt(v, min, max, fallback) {
    var n = clampNum(v, min, max, null);
    return n === null ? fallback : Math.round(n);
  }

  function cleanStr(v, maxLen, fallback) {
    if (typeof v !== 'string') return fallback === undefined ? null : fallback;
    return v.length > maxLen ? v.slice(0, maxLen) : v;
  }

  /* Controllo C0/C1 + override/isolati bidi + BOM (audit
   * 2026-12-22 sera): titoli/nomi da backup o link amico con
   * U+202E rovesciavano visivamente il testo UI (spoofing) e
   * newline/NUL rompevano layout ed export PGN. Rimossi dai campi
   * testo; keepNewline per spiegazioni/commenti (multilinea veri).
   * Lettere RTL, accenti ed emoji ZWJ non sono toccati. */
  function stripTextControls(s, keepNewline) {
    if (typeof s !== 'string') return s;
    var out = s.replace(/[\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
    out = keepNewline
      ? out.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
      : out.replace(/[\t\n\r]/g, ' ')
          .replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
    return out;
  }

  /* Hash sincrono deterministico (due FNV-1a con semi diversi):
   * niente crypto async, stabile tra save/load/import. */
  function hashSuffix(str) {
    var h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x9e3779b9;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    function b36(h) {
      var t = (h >>> 0).toString(36);
      while (t.length < 7) t = '0' + t;
      return t;
    }
    return b36(h1) + b36(h2);
  }

  /* Id record max 64 char: se l'originale pulito supera i 64, NON
   * troncare nudo (due id diversi dopo il 64o char collasserebbero
   * in dedup): prefisso + '-' + hash dell'id originale, totale 64.
   * Id <=64 invariati; il risultato ri-sanitizzato resta se stesso.
   * Eccezione: __proto__/constructor/prototype (da backup ostile)
   * non possono restare id nudi: app.js li userebbe come chiave di
   * studyProgress.games (saveProgress) inquinando Object.prototype.
   * Stesso trattamento hash: id stabile, distinto e innocuo. */
  function cleanId(v) {
    if (typeof v !== 'string') return '';
    /* Scan cappato (audit 2026-12-21 sera): un id ostile da decine
       di MB (entro il cap import 32 MB) costava regex+hash su tutta
       la stringa a preview E commit (~1,3 s desktop same-realm per
       30 MB, di piu' sul telefono) per tenere 64 char. Oltre 1024
       char si pulisce solo la testa e si hasha un campione
       testa+lunghezza+coda: id legittimi (<<1024) invariati bit a
       bit; due id enormi che differiscono solo nel mezzo, a parita'
       di testa/coda/lunghezza, collidono in dedup (solo record
       propri da backup abnorme, mai id veri). */
    if (v.length > 1024) {
      var bigSuffix = hashSuffix(v.slice(0, 512) + '#' + v.length +
        '#' + v.slice(-512));
      var head = v.slice(0, 512).replace(/[^a-zA-Z0-9_-]/g, '');
      return (head || 'id').slice(0, 64 - bigSuffix.length - 1) +
        '-' + bigSuffix;
    }
    var clean = v.replace(/[^a-zA-Z0-9_-]/g, '');
    if (clean === '__proto__' || clean === 'constructor' ||
        clean === 'prototype') {
      return clean + '-' + hashSuffix(v);
    }
    if (clean.length <= 64) return clean;
    var suffix = hashSuffix(v);
    return clean.slice(0, 64 - suffix.length - 1) + '-' + suffix;
  }

  function cleanBool(v, fallback) {
    return typeof v === 'boolean' ? v : fallback;
  }

  /* lastDay canonico 'YYYY-MM-DD' (locale). Formato vecchio app:
   * Date#toDateString() ("Fri Dec 11 2026"): migra invece di azzerare,
   * altrimenti la streak ripartiva da 1 a ogni ricarica. */
  function cleanLastDay(v) {
    if (typeof v !== 'string') return null;
    var s = v.trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      var y = +m[1], mo = +m[2], d = +m[3];
      var dt = new Date(y, mo - 1, d);
      return (dt.getFullYear() === y && dt.getMonth() === mo - 1 &&
        dt.getDate() === d) ? s : null;
    }
    if (/^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2} \d{4}$/.test(s)) {
      var parsed = new Date(s);
      if (!isNaN(parsed.getTime())) {
        var mm = String(parsed.getMonth() + 1), dd = String(parsed.getDate());
        return parsed.getFullYear() + '-' + (mm.length < 2 ? '0' : '') + mm +
          '-' + (dd.length < 2 ? '0' : '') + dd;
      }
    }
    return null;
  }

  function isUci(v) {
    return typeof v === 'string' && UCI_RE.test(v);
  }

  function cleanUciList(v) {
    if (!Array.isArray(v)) return [];
    var out = [];
    for (var i = 0; i < v.length && out.length < MAX_MOVES; i++) {
      if (!isUci(v[i])) break; /* tronca: non ricucire una partita diversa */
      out.push(v[i]);
    }
    return out;
  }

  function cleanFen(v) {
    if (!(typeof v === 'string' && v.length <= 200 && FEN_RE.test(v.trim()))) return null;
    var fen = v.trim(), fields = fen.split(' '), rows = fields[0].split('/');
    var wk = 0, bk = 0, wp = 0, bp = 0, wkPos = null, bkPos = null;
    var board = [];
    for (var i = 0; i < 8; i++) {
      var sum = 0, row = [null, null, null, null, null, null, null, null];
      for (var j = 0; j < rows[i].length; j++) {
        var ch = rows[i][j];
        if (ch >= '1' && ch <= '8') sum += ch.charCodeAt(0) - 48;
        else {
          if (ch === 'K') { wk++; wkPos = [i, sum]; }
          if (ch === 'k') { bk++; bkPos = [i, sum]; }
          if (ch === 'P') wp++;
          if (ch === 'p') bp++;
          if (sum < 8) row[sum] = ch;
          sum++;
          if ((ch === 'p' || ch === 'P') && (i === 0 || i === 7)) return null;
        }
      }
      if (sum !== 8) return null;
      board.push(row);
    }
    if (wk !== 1 || bk !== 1) return null;
    /* Posizioni impossibili che chess.js rifiuterebbe o gestirebbe
       male a valle: re adiacenti (anche in diagonale) e piu' di 8
       pedoni per colore (promozioni incluse: i pedoni non nascono). */
    if (Math.abs(wkPos[0] - bkPos[0]) <= 1 &&
        Math.abs(wkPos[1] - bkPos[1]) <= 1) return null;
    if (wp > 8 || bp > 8) return null;
    /* Audit 2026-12-21 sera: altre tre impossibilita' che chess.js
       NON rifiuta ma esegue male (verificato sul vendor):
       - re del NON-movente sotto scacco: la mossa precedente era
         illegale e chess.js genera la cattura del re (Rxe8,
         dxe8=Q): puzzle/partita ripresa da backup ostile finivano
         senza re. In una posizione legale puo' essere sotto scacco
         solo chi deve muovere.
       - diritto di arrocco senza re/torre in casa: chess.js genera
         O-O teletrasportando il re (d1->g1).
       - casa en-passant incoerente (pedone assente, lato sbagliato,
         casa/origine occupate): chess.js inventa il pedone da
         catturare o lancia "illegal en-passant square" a valle.
       FEN legali (partite, puzzle Lichess, studi) le superano
       tutte: arrocco implica re/torre in casa, l'en-passant segue
       sempre una doppia spinta reale. */
    var turn = fields[1], castle = fields[2], ep = fields[3];
    if (castle.indexOf('K') >= 0 &&
        !(board[7][4] === 'K' && board[7][7] === 'R')) return null;
    if (castle.indexOf('Q') >= 0 &&
        !(board[7][4] === 'K' && board[7][0] === 'R')) return null;
    if (castle.indexOf('k') >= 0 &&
        !(board[0][4] === 'k' && board[0][7] === 'r')) return null;
    if (castle.indexOf('q') >= 0 &&
        !(board[0][4] === 'k' && board[0][0] === 'r')) return null;
    if (ep !== '-') {
      var epFile = ep.charCodeAt(0) - 97;
      if (ep.charAt(1) === '6') {
        if (turn !== 'w' || board[3][epFile] !== 'p' ||
            board[2][epFile] || board[1][epFile]) return null;
      } else {
        if (turn !== 'b' || board[4][epFile] !== 'P' ||
            board[5][epFile] || board[6][epFile]) return null;
      }
    }
    var kingPos = turn === 'w' ? bkPos : wkPos;
    var whiteAttacks = turn === 'w';
    function isAttacker(ch, kinds) {
      if (!ch) return false;
      var isWhite = ch >= 'A' && ch <= 'Z';
      return isWhite === whiteAttacks &&
        kinds.indexOf(ch.toLowerCase()) >= 0;
    }
    var kr = kingPos[0], kc = kingPos[1], dr, dc, r, c;
    /* Pedoni: il bianco attacca verso riga decrescente. */
    var pawnRow = whiteAttacks ? kr + 1 : kr - 1;
    if (pawnRow >= 0 && pawnRow < 8) {
      if (kc > 0 && isAttacker(board[pawnRow][kc - 1], 'p')) return null;
      if (kc < 7 && isAttacker(board[pawnRow][kc + 1], 'p')) return null;
    }
    var knightJumps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1]];
    for (var ki = 0; ki < knightJumps.length; ki++) {
      r = kr + knightJumps[ki][0]; c = kc + knightJumps[ki][1];
      if (r >= 0 && r < 8 && c >= 0 && c < 8 &&
          isAttacker(board[r][c], 'n')) return null;
    }
    var dirs = [[-1, 0, 'rq'], [1, 0, 'rq'], [0, -1, 'rq'], [0, 1, 'rq'],
      [-1, -1, 'bq'], [-1, 1, 'bq'], [1, -1, 'bq'], [1, 1, 'bq']];
    for (var di = 0; di < dirs.length; di++) {
      dr = dirs[di][0]; dc = dirs[di][1]; r = kr + dr; c = kc + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        if (board[r][c]) {
          if (isAttacker(board[r][c], dirs[di][2])) return null;
          break;
        }
        r += dr; c += dc;
      }
    }
    /* Forma canonica (audit 2026-12-22 sera): fullmove 0 (emesso
       da alcuni tool di composizione) passava ma chess.js load()
       lancia "move number must be a positive integer" e a valle
       puzzle/errori con quella FEN venivano scartati in silenzio:
       normalizzato a 1, record conservato. Arrocco dedup/ordine
       KQkq come chess.fen(): confronti stringa e dedup vedono la
       stessa posizione. FEN gia' canoniche bit-identiche. */
    var castleCanon = 'KQkq'.split('').filter(function (ch) {
      return castle.indexOf(ch) >= 0;
    }).join('') || '-';
    var fullmove = parseInt(fields[5], 10);
    if (!(fullmove >= 1)) fullmove = 1;
    return [fields[0], turn, castleCanon, ep,
      String(parseInt(fields[4], 10) || 0), String(fullmove)].join(' ');
  }

  function cleanColor(v) {
    return v === 'b' ? 'b' : 'w';
  }

  function cleanMode(v) {
    /* 'live' è una modalità vera (partita live con amico salvata in
       cronologia): non deve degradare ad 'allenamento' al reload. */
    return (v === 'seria' || v === 'importata' || v === 'allenamento' ||
      v === 'amico' || v === 'live') ? v : 'allenamento';
  }

  /* Identità avversario / provenienza partita: campi che la cronologia
   * (badge, nomi analisi) usa dopo il reload. Vanno persistiti con
   * whitelist strette, non ricostruiti da id codificati o header PGN. */
  function cleanBotName(v) {
    var n = stripTextControls((cleanStr(v, 60, '') || '')
      .replace(/[<>"']/g, '')).trim();
    return n || null;
  }
  function cleanBotId(v) {
    var id = (cleanStr(v, 40, '') || '').replace(/[^A-Za-z0-9_-]/g, '');
    return id || null;
  }
  function cleanSource(v) {
    return (typeof v === 'string' && /^[a-z0-9_-]{1,30}$/.test(v)) ? v : null;
  }
  function cleanSourceId(v) {
    var id = stripTextControls(cleanStr(v, 300, '') || '')
      .replace(/[<>"'\s]/g, '').trim();
    return id || null;
  }
  function cleanTimeClass(v) {
    var tc = (cleanStr(v, 30, '') || '').replace(/[^A-Za-z0-9_-]/g, '');
    return tc || null;
  }
  function cleanMaiaElo(v) {
    var elo = clampInt(v, 600, 2600, null);
    return elo === null ? null : Math.round(elo / 100) * 100;
  }
  function cleanEngineMaxMs(v) {
    return [1000, 3000, 5000, 10000].indexOf(v) >= 0 ? v : null;
  }
  function cleanGradeSide(v) {
    return (v === 'w' || v === 'b') ? v : null;
  }

  function cleanLevel(v) {
    if (v === 'importata' || v === 'amico') return v;
    return clampInt(v, 600, 2800, null);
  }

  function safeKey(k) {
    return typeof k === 'string' && k.length > 0 && k.length <= 120 &&
      k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
  }

  /* Chiavi che sono ID (puzzle seen, studyProgress games/lessons):
     charset stretto come cleanId. NON applicare a safeKey in
     generale: openings.progress usa chiavi 'id:nome linea' con
     due punti/spazi/accenti legittimi e cleanNumMap la serve. */
  function safeIdKey(k) {
    return safeKey(k) && /^[A-Za-z0-9_-]+$/.test(k);
  }

  /* Codice ECO singolo (dataset openings-eco: 'B19', 'C50'): niente
     range/testo libero da backup ostile nel campo eco. */
  function cleanEcoCode(v) {
    return (typeof v === 'string' && /^[A-E][0-9]{2}$/.test(v)) ? v : '';
  }

  /* Mappa chiave -> numero (clampato); chiavi/record invalidi scartati. */
  function cleanNumMap(v, min, max, maxEntries) {
    var out = {};
    if (!isPlainObject(v)) return out;
    /* Cap anche sulle chiavi SCANSIONATE, non solo tenute: con valori
       tutti invalidi il vecchio loop (e Object.keys) attraversava
       l'intera mappa ostile (1M chiavi = freeze import). Scansione
       max 4x maxEntries: una mappa legittima ha quasi solo valori
       validi, quindi il cap morde solo se >75% e' spazzatura, e in
       quel caso perdere eventuali validi in coda e' accettabile.
       for-in + hasOwnProperty: niente array di tutte le chiavi. */
    var scanCap = Math.max(maxEntries * 4, maxEntries);
    var kept = 0, scanned = 0;
    for (var k in v) {
      if (kept >= maxEntries || scanned >= scanCap) break;
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      scanned++;
      if (!safeKey(k)) continue;
      var n = clampNum(v[k], min, max, null);
      if (n !== null) { out[k] = n; kept++; }
    }
    return out;
  }

  /* Scan cappato di una mappa ostile, stesso schema di cleanNumMap:
     for-in con limite sulle chiavi SCANSIONATE (4x maxKept) e su
     quelle TENUTE (maxKept), senza materializzare Object.keys()
     integrale prima del cap (1M chiavi = array + enumerazione
     completa anche per tenere 200 voci: freeze import). visit(k, v)
     ritorna true se la voce e' stata tenuta. Su input normali
     (quasi tutte le chiavi valide) il risultato e' identico al
     vecchio Object.keys().slice(0, maxKept): con chiavi invalide
     in testa lo scan prosegue oltre il vecchio slice per riempire
     maxKept, ma si ferma comunque a 4x maxKept scansioni, quindi
     eventuali valide oltre quel punto cadono (mappe rigenerabili
     o cap di sicurezza: perderle e' accettabile, congelare no). */
  function scanCapped(v, maxKept, visit) {
    var scanCap = Math.max(maxKept * 4, maxKept);
    var kept = 0, scanned = 0;
    for (var k in v) {
      if (kept >= maxKept || scanned >= scanCap) break;
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      scanned++;
      if (visit(k, v[k])) kept++;
    }
  }

  /* Temi scacchiera/pezzi, username import e scala bot: whitelist
   * strette, valori ostili o di vecchie versioni migrati ai default. */
  var BOARD_THEMES = ['verde', 'marrone', 'blu', 'grigio', 'viola', 'notte'];
  var PIECE_THEMES = ['classico', 'contorno', 'pieno'];
  var LEGACY_BOARD_THEMES = { legno: 'marrone', contrasto: 'grigio' };

  function cleanBoardTheme(v) {
    /* Guard lunghezza: trim/toLowerCase su stringa ostile da MB
       copiava tutto per una whitelist di parole da <=7 char. */
    if (typeof v !== 'string' || v.length > 32) return null;
    var s = v.trim().toLowerCase();
    if (LEGACY_BOARD_THEMES[s]) s = LEGACY_BOARD_THEMES[s];
    return BOARD_THEMES.indexOf(s) >= 0 ? s : null;
  }

  function cleanPieceTheme(v) {
    if (typeof v !== 'string' || v.length > 32) return null;
    var s = v.trim().toLowerCase();
    return PIECE_THEMES.indexOf(s) >= 0 ? s : null;
  }

  function cleanUsername(v) {
    if (typeof v !== 'string') return '';
    return v.trim().replace(/^@+/, '').slice(0, 40)
      .replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  }

  function sanitizeBotLadder(v) {
    var src = isPlainObject(v) ? v : {};
    var beaten = [];
    /* Scan cappato (audit 2026-12-21): forEach su array ostile da
       milioni di voci congelava l'import per tenere 16 id. */
    var beatenSrc = Array.isArray(src.beaten) ? src.beaten : [];
    for (var bi = 0; bi < beatenSrc.length && bi < 256 &&
         beaten.length < 16; bi++) {
      var id = beatenSrc[bi];
      if (typeof id !== 'string') continue;
      var clean = id.trim().slice(0, 40).replace(/[^A-Za-z0-9_-]/g, '');
      if (clean && beaten.indexOf(clean) < 0) beaten.push(clean);
    }
    return {
      unlocked: clampInt(src.unlocked, 1, 8, 1),
      beaten: beaten
    };
  }

  /* ---------------- stato di default ---------------- */

  function defaultState() {
    return {
      version: VERSION,
      recovered: false,
      settings: {
        /* theme era la stringa UI ('auto'/'chiaro'/'scuro'): ora è
         * l'oggetto {board,pieces}; il tema UI vive in uiTheme e
         * sanitize migra i vecchi salvataggi senza perderlo. */
        uiTheme: 'auto',
        theme: { board: 'verde', pieces: 'classico' },
        boardTheme: 'verde',
        piecesTheme: 'classico',
        importUsernames: { chesscom: '', lichess: '' },
        sound: true,
        vibrate: true,
        coords: true,
        level: 1300,
        sessionMin: 15,
        autoQueen: false,
        antiBlunder: true,
        showEval: false,
        analysisMs: 300,
        engineMaxMs: 3000,
        freeTc: 'nessuno'
      },
      profile: {
        puzzleRating: 1300,
        themeRatings: {},
        sessions: 0,
        lastDay: null,
        streak: 0
      },
      games: [],
      puzzles: { attempts: 0, solved: 0, byTheme: {}, review: [], seen: {} },
      openings: { progress: {} },
      endgames: { done: {} },
      mistakes: [],
      /* Biblioteca di studio: progresso partite classiche/lezioni,
       * studi PGN importati dall'utente e puzzle personali. */
      studyProgress: { games: {}, lessons: {} },
      studies: [],
      personalPuzzles: [],
      friendGames: [],
      botLadder: { unlocked: 1, beaten: [] },
      currentGame: null,
      stats: {
        gamesPlayed: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        blunders: 0,
        errors: 0,
        accuracySum: 0,
        accuracyCount: 0,
        lastBackupAt: null,
        createdAt: Date.now()
      }
    };
  }

  function sanitizeGrade(g) {
    if (!isPlainObject(g)) return null;
    function phase(p) {
      if (!isPlainObject(p)) return null;
      return {
        grade: clampNum(p.grade, 0, 10, 0),
        accuracy: clampNum(p.accuracy, 0, 100, 0),
        moves: clampInt(p.moves, 0, MAX_MOVES, 0)
      };
    }
    var phases = isPlainObject(g.phases) ? g.phases : {};
    return {
      grade: clampNum(g.grade, 0, 10, null),
      rawGrade: clampNum(g.rawGrade, 0, 10, null),
      accuracy: clampNum(g.accuracy, 0, 100, 0),
      acpl: clampInt(g.acpl, 0, 2000, 0),
      counts: cleanNumMap(g.counts, 0, 10000, 20),
      phases: {
        apertura: phase(phases.apertura),
        mediogioco: phase(phases.mediogioco),
        finale: phase(phases.finale)
      },
      /* Scan cappato prima del filter (audit 2026-12-21): milioni
         di numeri ostili per tenere 8 indici = freeze import. */
      critical: (Array.isArray(g.critical) ? g.critical.slice(0, 64) : [])
        .filter(function (n) { return typeof n === 'number' && isFinite(n); })
        .slice(0, 8).map(function (n) { return Math.round(n); }),
      cappedByBlunder: cleanBool(g.cappedByBlunder, false),
      blunderCap: clampNum(g.blunderCap, 0, 10, null),
      blunders: clampInt(g.blunders, 0, 10000, 0),
      missedMates: clampInt(g.missedMates, 0, 10000, 0),
      onlyMoves: clampInt(g.onlyMoves, 0, 10000, 0),
      bookMoves: clampInt(g.bookMoves, 0, 10000, 0),
      skippedMoves: clampInt(g.skippedMoves, 0, 10000, 0),
      degradedMoves: clampInt(g.degradedMoves, 0, 10000, 0),
      avgDepth: clampNum(g.avgDepth, 0, 100, 0),
      maxWpLoss: clampNum(g.maxWpLoss, 0, 100, 0),
      reliable: cleanBool(g.reliable, true),
      significantMoves: clampInt(g.significantMoves, 0, MAX_MOVES, 0),
      elo: clampInt(g.elo, 300, 3100, null),
      eloLow: clampInt(g.eloLow, 300, 3100, null),
      eloHigh: clampInt(g.eloHigh, 300, 3100, null),
      moves: clampInt(g.moves, 0, MAX_MOVES, 0)
    };
  }


  /* Cache analisi Premium: per mossa solo l'essenziale per riaprire la
   * pagella senza rianalizzare (cp/mate/classe/best/wp/pv corta).
   * Cap rigidi: max MAX_MOVES semimosse (come le partite, altrimenti
   * cache >600 mai riusata in pagella), pv max 6; in quota piena viene
   * scartata PRIMA delle partite (vedi writeNow).
   * Legame alle mosse vere (audit 2026-12-16): una entry per semimossa
   * giocata, quindi sanitizeGame passa plyCap=movesUci.length; senza
   * movesUci (solo PGN) cap prudente MAX_CACHE_PLIES_PGN_ONLY. Prima
   * un backup ostile attaccava 2000 entry (con lines) a una partita
   * da 2 semimosse, x500 partite, senza alcun legame col contenuto. */
  var MAX_CACHE_PLIES_PGN_ONLY = 600;
  var CLS_KEYS = ['brillante','ottima','migliore','buona','imprecisione',
    'errore','blunder','sconosciuta'];
  function cleanEngineName(v) {
    return (v === 'stockfish' || v === 'fallback' || v === 'maia3')
      ? v : null;
  }
  function sanitizeCacheLine(l) {
    if (!isPlainObject(l)) return null;
    var pv = cleanUciList(l.pv).slice(0, 12);
    var uci = isUci(l.uci) ? l.uci : (pv.length ? pv[0] : null);
    if (!uci) return null;
    if (!pv.length) pv = [uci];
    return {
      uci: uci,
      cp: clampInt(l.cp, -2000, 2000, null),
      mate: clampInt(l.mate, -100, 100, null),
      pv: pv,
      depth: clampInt(l.depth, 0, 100, 0),
      bound: cleanBool(l.bound, false)
    };
  }
  /* Cache v3 (v1/v2 accettate e migrate): conserva skip/wasMateMissed/
     depth/engine/degraded e top3 linee per riaprire revisione e
     filtri senza rianalizzare. Audit 2026-12-19 sera (ALTA):
     slimAnalysisCache in app.js scrive v:3, ma qui v3 veniva
     rifiutata e riemessa v:2, quindi a ogni save la cache v3
     spariva dal payload, il batch la ricontava da fare e la
     riscrittura pesanti non si chiudeva mai. Ora v3 e' accettata
     ed emessa, con i campi per-posizione dopo-mossa
     (degradedAfter/engineAfter/boundAfter, piu' bound) che
     analysesFromCache/analysisCacheDegraded leggono. */
  function sanitizeAnalysisCache(c, plyCap) {
    if (!isPlainObject(c) || !Array.isArray(c.moves)) return null;
    if (c.v !== undefined && c.v !== 1 && c.v !== 2 && c.v !== 3) return null;
    var cap = (typeof plyCap === 'number' && isFinite(plyCap))
      ? Math.max(0, Math.min(MAX_MOVES, Math.floor(plyCap)))
      : MAX_MOVES;
    var moves = [];
    for (var i = 0; i < c.moves.length && i < cap; i++) {
      var m = c.moves[i];
      if (!isPlainObject(m)) return null;
      /* Scan cappato (audit 2026-12-21): map/filter su milioni di
         lines ostili (backup entro il cap 32 MB) congelava l'import
         ~6 s per tenere 3 linee; l'app ne scrive al massimo 3. */
      var lines = (Array.isArray(m.lines) ? m.lines.slice(0, 12) : [])
        .map(sanitizeCacheLine).filter(Boolean).slice(0, 3);
      var cleanMove = {
        cp: clampInt(m.cp, -2000, 2000, 0),
        cpAfter: clampInt(m.cpAfter, -2000, 2000, 0),
        mate: clampInt(m.mate, -100, 100, null),
        mateAfter: clampInt(m.mateAfter, -100, 100, null),
        best: isUci(m.best) ? m.best : null,
        second: clampInt(m.second, -2000, 2000, null),
        cls: CLS_KEYS.indexOf(m.cls) >= 0 ? m.cls : 'sconosciuta',
        wp: clampNum(m.wp, 0, 100, 0),
        sac: clampInt(m.sac, 0, 2000, 0),
        book: cleanBool(m.book, false),
        forced: cleanBool(m.forced, false),
        skip: cleanBool(m.skip !== undefined ? m.skip : m.skipped, false),
        wasMateMissed: cleanBool(m.wasMateMissed, false),
        onlyMove: cleanBool(m.onlyMove, false),
        depth: clampInt(m.depth, 0, 100, 0),
        engine: cleanEngineName(m.engine),
        degraded: cleanBool(m.degraded, false),
        lines: lines,
        pv: cleanUciList(m.pv).slice(0, 12)
      };
      /* Campi dopo-mossa solo se non-default: app.js li legge
       * come falsy/null se assenti (analysesFromCache:
       * s.engineAfter || null, !!s.boundAfter), quindi omettere
       * false/null e' semanticamente identico e non gonfia la
       * cache persistita (~70 char/semimossa: rompeva la
       * calibrazione sfratto LRU fallback e pesava in IDB). */
      var engineAfter = cleanEngineName(m.engineAfter);
      if (engineAfter) cleanMove.engineAfter = engineAfter;
      if (m.degradedAfter === true) cleanMove.degradedAfter = true;
      if (m.bound === true) cleanMove.bound = true;
      if (m.boundAfter === true) cleanMove.boundAfter = true;
      moves.push(cleanMove);
    }
    if (!moves.length) return null;
    var eco = null;
    if (isPlainObject(c.eco)) {
      eco = {
        code: cleanEcoCode(c.eco.code),
        name: stripTextControls((cleanStr(c.eco.name, 120, '') || '')
          .replace(/[<>]/g, '')),
        plies: clampInt(c.eco.plies, 0, 600, 0),
        outPly: clampInt(c.eco.outPly, 0, 600, null)
      };
      if (!eco.code && !eco.name) eco = null;
    }
    /* La versione si preserva, non si promuove: una cache v<=2
     * ha metadati vecchi e app.js deve ricalcolarla, non riusarla
     * come v3 solo perche' e' passata da sanitize. Assente = v2
     * (formato storico pre-versionamento esplicito). */
    var cacheV = (c.v === 1 || c.v === 2 || c.v === 3) ? c.v : 2;
    return {
      v: cacheV,
      version: cacheV,
      ms: clampInt(c.ms, 50, 30000, 300),
      at: clampNum(c.at, 0, Date.now() + DAY, Date.now()),
      engine: cleanEngineName(c.engine),
      /* Ricalcolo (solo se degraded assente): una posizione
       * dopo-mossa degradata/bound/fallback degrada il tutto,
       * come posDegraded/analysisCacheDegraded in app.js. */
      degraded: cleanBool(c.degraded,
        moves.some(function (m) {
          return m.degraded || m.degradedAfter || m.skip ||
            m.bound || m.boundAfter ||
            m.engine === 'fallback' || m.engineAfter === 'fallback';
        })),
      depth: clampInt(c.depth, 0, 100,
        moves.reduce(function (a, m) { return Math.max(a, m.depth || 0); }, 0)),
      eco: eco,
      moves: moves
    };
  }

  /* Esplorazione revisione (albero varianti) per partita.
     Contratto canonico persistito:
       {v:1, updatedAt, hash, cursor, nodes:[[id,parent,uci,comment],...]}
     id: intero >=0 o stringa breve; parent: id o -1/null (radice);
     uci: null solo radice; comment max 500. In input accetta anche
     nodi oggetto {id,parent,uci,comment}. Cap 2000 nodi: oltre, si
     conserva radice + antenati del cursor + primi nodi validi.
     Nodi orfani/ciclici/duplicati scartati; cursor invalido -> radice. */
  var MAX_EXPLORATION_NODES = 2000;
  function cleanNodeId(v) {
    if (typeof v === 'number' && isFinite(v) && v >= 0)
      return Math.round(v);
    /* __proto__/constructor/prototype rifiutati, come cleanId non li
       lascia mai nudi: qui i map interni sono Object.create(null),
       ma l'id persistito finisce anche in mappe ordinarie a valle
       (app/tree indicizzano i nodi per id) e inquinerebbe
       Object.prototype. Il nodo cade e i figli restano orfani
       (scartati a loro volta): un'esplorazione ostile si degrada,
       non si esegue. */
    if (typeof v === 'string' && v !== '__proto__' &&
        v !== 'constructor' && v !== 'prototype' &&
        /^[A-Za-z0-9_-]{1,40}$/.test(v)) return v;
    return null;
  }
  function sanitizeExploration(e) {
    if (!isPlainObject(e) || !Array.isArray(e.nodes)) return null;
    var raw = [];
    e.nodes.slice(0, MAX_EXPLORATION_NODES * 2).forEach(function (n) {
      var id, parent, uci, comment;
      if (Array.isArray(n)) {
        id = cleanNodeId(n[0]);
        parent = (n[1] === -1 || n[1] === null || n[1] === undefined)
          ? -1 : cleanNodeId(n[1]);
        uci = isUci(n[2]) ? n[2] : null;
        comment = n[3];
      } else if (isPlainObject(n)) {
        id = cleanNodeId(n.id);
        parent = (n.parent === -1 || n.parent === null ||
          n.parent === undefined) ? -1 : cleanNodeId(n.parent);
        uci = isUci(n.uci) ? n.uci : null;
        comment = n.comment;
      } else return;
      if (id === null || parent === null) return;
      if (parent !== -1 && !uci) return;
      raw.push([id, parent, parent === -1 ? null : uci,
        stripTextControls((cleanStr(comment, 500, '') || '')
          .replace(/[<>]/g, ''), true)]);
    });
    if (!raw.length) return null;
    var byId = Object.create(null);
    raw.forEach(function (n) {
      if (!byId[n[0]]) byId[n[0]] = n;
    });
    /* Validita' catena parent fino a radice senza cicli, O(n) con
       memoizzazione (prima O(n^2): backup grandi congelavano l'app). */
    var chainMemo = Object.create(null);
    function chainOk(n) {
      var path = [], seen = Object.create(null), cur = n, ok;
      while (true) {
        if (!cur) { ok = false; break; }
        if (cur[1] === -1) { ok = true; break; }
        if (chainMemo[cur[0]] !== undefined) { ok = chainMemo[cur[0]]; break; }
        if (seen[cur[0]]) { ok = false; break; }
        seen[cur[0]] = true; path.push(cur);
        cur = byId[cur[1]];
      }
      path.forEach(function (x) { chainMemo[x[0]] = ok; });
      return ok;
    }
    var valid = raw.filter(function (n) {
      return byId[n[0]] === n && chainOk(n);
    });
    if (!valid.length) return null;
    var roots = valid.filter(function (n) { return n[1] === -1; });
    if (!roots.length) return null;
    var rootId = roots[0][0];
    var rootMemo = Object.create(null);
    valid = valid.filter(function (n) {
      var path = [], cur = n, rid = null;
      while (cur) {
        if (rootMemo[cur[0]] !== undefined) { rid = rootMemo[cur[0]]; break; }
        path.push(cur);
        if (cur[1] === -1) { rid = cur[0]; break; }
        cur = byId[cur[1]];
      }
      path.forEach(function (x) { rootMemo[x[0]] = rid; });
      return rid === rootId;
    });
    var cursor = cleanNodeId(e.cursor);
    var validIds = Object.create(null);
    valid.forEach(function (n) { validIds[n[0]] = true; });
    if (cursor === null || !validIds[cursor]) cursor = rootId;
    if (valid.length > MAX_EXPLORATION_NODES) {
      var ancestry = [], cur2 = byId[cursor], g2 = 0;
      while (cur2 && g2++ <= valid.length + 1) {
        ancestry.unshift(cur2);
        if (cur2[1] === -1) break;
        cur2 = byId[cur2[1]];
      }
      /* Catena cursor piu' lunga del cap: radice + ultimi nodi,
         il primo tenuto viene riagganciato alla radice (percorso
         compresso, cursor sempre raggiungibile). */
      if (ancestry.length > MAX_EXPLORATION_NODES) {
        ancestry = [ancestry[0]].concat(
          ancestry.slice(-(MAX_EXPLORATION_NODES - 1)));
        ancestry[1] = [ancestry[1][0], rootId, ancestry[1][2],
          ancestry[1][3]];
        byId[ancestry[1][0]] = ancestry[1];
        valid = valid.map(function (n) {
          return n[0] === ancestry[1][0] ? ancestry[1] : n;
        });
      }
      var keep = Object.create(null);
      ancestry.forEach(function (n) { keep[n[0]] = true; });
      var kept = valid.filter(function (n) { return keep[n[0]]; });
      for (var i = 0; i < valid.length &&
           kept.length < MAX_EXPLORATION_NODES; i++) {
        if (!keep[valid[i][0]]) { kept.push(valid[i]); keep[valid[i][0]] = true; }
      }
      /* Un nodo tenuto il cui parent e' caduto nel cap diventa orfano:
         tienilo solo se l'intera catena e' tenuta. */
      valid = kept.filter(function (n) {
        var c = n, guard = 0;
        while (c && c[1] !== -1 && guard++ <= kept.length + 1) {
          if (!keep[c[1]]) return false;
          c = byId[c[1]];
        }
        return !!c;
      });
      if (!valid.some(function (n) { return n[0] === cursor; }))
        cursor = rootId;
    }
    return {
      v: 1,
      updatedAt: clampNum(e.updatedAt, 0, Date.now() + DAY, Date.now()),
      hash: (cleanStr(e.hash, 64, '') || '')
        .replace(/[^A-Za-z0-9_-]/g, '') || null,
      cursor: cursor,
      nodes: valid.slice(0, MAX_EXPLORATION_NODES)
    };
  }

  function sanitizeGame(g) {
    if (!isPlainObject(g)) return null;
    /* Partita fantasma ({} o solo metadati): senza mosse né PGN non è
     * una partita in cronologia. Prima veniva datata "ora" e nel cap
     * 500 sfrattava partite vere più vecchie. Una partita legittima
     * ha sempre movesUci o pgn (anche solo PGN importato). */
    var movesUci = cleanUciList(g.movesUci);
    var pgn = cleanStr(g.pgn, MAX_PGN_CHARS, '');
    if (!movesUci.length && !(pgn && pgn.trim())) return null;
    var opening = null;
    if (typeof g.opening === 'string') opening = stripTextControls(cleanStr(g.opening, 120).replace(/[<>]/g, ''));
    else if (isPlainObject(g.opening)) {
      opening = {
        name: stripTextControls(cleanStr(g.opening.name, 120, '').replace(/[<>]/g, '')),
        eco: cleanEcoCode(g.opening.eco)
      };
    }
    /* moveAnalyses grezze NON persistite; analysisCache slim sì,
     * con cap rigidi e scarto prioritario in quota piena. */
    var maia = cleanBool(g.maia, false);
    var maiaElo = maia ? cleanMaiaElo(g.maiaElo) : null;
    var engineMax = cleanBool(g.engineMax, false);
    var botName = cleanBotName(g.botName) ||
      (maia && maiaElo ? 'Maia ' + maiaElo : null) ||
      (engineMax ? 'Stockfish 19 Max' : null);
    return {
      id: cleanId(g.id) || makeId('game'),
      date: clampNum(g.date, 0, Date.now() + DAY, Date.now()),
      playerColor: cleanColor(g.playerColor),
      level: cleanLevel(g.level),
      mode: cleanMode(g.mode),
      result: ['1-0', '0-1', '1/2-1/2', '*'].indexOf(g.result) >= 0 ? g.result : '*',
      pgn: pgn,
      movesUci: movesUci,
      grade: sanitizeGrade(g.grade),
      gradeSide: cleanGradeSide(g.gradeSide),
      gradeW: sanitizeGrade(g.gradeW),
      gradeB: sanitizeGrade(g.gradeB),
      /* Cache legata alle semimosse vere: con movesUci il cap e' la
         sua lunghezza; solo-PGN cap prudente (vedi costante). */
      analysisCache: sanitizeAnalysisCache(g.analysisCache,
        movesUci.length ? movesUci.length : MAX_CACHE_PLIES_PGN_ONLY),
      exploration: sanitizeExploration(g.exploration),
      white: stripTextControls((cleanStr(g.white, 60, '') || '').replace(/[<>"]/g, '')) || null,
      black: stripTextControls((cleanStr(g.black, 60, '') || '').replace(/[<>"]/g, '')) || null,
      opening: opening,
      startFen: cleanFen(g.startFen),
      fromFenStart: cleanFen(g.fromFenStart),
      hintsUsed: clampInt(g.hintsUsed, 0, 10000, 0),
      botId: cleanBotId(g.botId),
      botName: botName,
      botStyle: cleanTimeClass(g.botStyle),
      maia: maia,
      maiaElo: maiaElo,
      engineMax: engineMax,
      engineMaxMs: engineMax ? cleanEngineMaxMs(g.engineMaxMs) : null,
      /* false = playerColor è un default arbitrario (PGN incollato):
         il lato utente non è distinguibile, non va indovinato. */
      playerSideKnown: g.playerSideKnown === false ? false : null,
      source: cleanSource(g.source),
      sourceId: cleanSourceId(g.sourceId),
      timeClass: cleanTimeClass(g.timeClass)
    };
  }

  function sanitizeCurrentGame(cg) {
    if (!isPlainObject(cg)) return null;
    /* {} (o record senza contenuto) non è una partita in corso: prima
     * diventava una partita fantasma datata "ora" da riprendere.
     * Richiede mosse, FEN valida (fen/startFen/fromFenStart) o PGN.
     * Eccezione legittima: partita appena iniziata dall'app, che ha
     * fen:null e movesUci:[] ma id, startedAt e playerColor espliciti
     * (vedi startBotGame/#g-start in app.js) — quella va conservata,
     * altrimenti "Riprendi" sparisce al reload prima della 1ª mossa. */
    var cgMoves = cleanUciList(cg.movesUci);
    var cgFen = cleanFen(cg.fen);
    var cgStartFen = cleanFen(cg.startFen);
    var cgFromFen = cleanFen(cg.fromFenStart);
    var cgPgn = cleanStr(cg.pgn, MAX_PGN_CHARS, '');
    var cgId = cleanId(cg.id);
    var justStarted = !!cgId &&
      typeof cg.startedAt === 'number' && isFinite(cg.startedAt) &&
      cg.startedAt > 0 && (cg.playerColor === 'w' || cg.playerColor === 'b');
    if (!cgMoves.length && !cgFen && !cgStartFen && !cgFromFen &&
        !(cgPgn && cgPgn.trim()) && !justStarted) return null;
    var clocks = null;
    if (isPlainObject(cg.clocks)) {
      clocks = {
        w: clampNum(cg.clocks.w, 0, 86400000, 0),
        b: clampNum(cg.clocks.b, 0, 86400000, 0)
      };
    }
    var cgMaia = cleanBool(cg.maia, false);
    var cgMaiaElo = cgMaia ? cleanMaiaElo(cg.maiaElo) : null;
    var cgEngineMax = cleanBool(cg.engineMax, false);
    return {
      id: cgId || makeId('game'),
      playerColor: cleanColor(cg.playerColor),
      level: clampInt(cg.level, 600, 2800, 1300),
      mode: cleanMode(cg.mode),
      tc: ['nessuno', '10+5', '5+3', '3+2'].indexOf(cg.tc) >= 0 ? cg.tc : 'nessuno',
      fen: cgFen,
      pgn: cgPgn,
      movesUci: cgMoves,
      clocks: clocks,
      clockSavedAt: clampNum(cg.clockSavedAt, 0, Date.now() + DAY, 0) || null,
      hintsUsed: clampInt(cg.hintsUsed, 0, 10000, 0),
      startedAt: clampNum(cg.startedAt, 0, Date.now() + DAY, Date.now()),
      orientation: cleanColor(cg.orientation || cg.playerColor),
      startFen: cgStartFen,
      fromFenStart: cgFromFen,
      botId: cleanBotId(cg.botId),
      botName: cleanBotName(cg.botName) ||
        (cgMaia && cgMaiaElo ? 'Maia ' + cgMaiaElo : null) ||
        (cgEngineMax ? 'Stockfish 19 Max' : null),
      botStyle: cleanTimeClass(cg.botStyle),
      maia: cgMaia,
      maiaElo: cgMaiaElo,
      engineMax: cgEngineMax,
      engineMaxMs: cgEngineMax ? cleanEngineMaxMs(cg.engineMaxMs) : null
    };
  }

  function sanitizeMistake(m) {
    /* bestUci/playedUci obbligatorie e UCI valide: senza, il ripasso
     * non può funzionare e il record viene scartato. */
    if (!isPlainObject(m)) return null;
    var fen = cleanFen(m.fen);
    var played = isUci(m.playedUci) ? m.playedUci : (isUci(m.move) ? m.move : null);
    if (!fen || !played || !isUci(m.bestUci)) return null;
    var now = Date.now();
    return {
      id: cleanId(m.id) || makeId('mistake'),
      fen: fen,
      playedUci: played,
      bestUci: m.bestUci,
      sanPlayed: (cleanStr(m.sanPlayed, 20) || '').replace(/[^a-zA-Z0-9+#=x-]/g, '') || null,
      sanBest: (cleanStr(m.sanBest, 20) || '').replace(/[^a-zA-Z0-9+#=x-]/g, '') || null,
      theme: (cleanStr(m.theme, 60) || '').replace(/[^a-zA-Z0-9_-]/g, '') || null,
      explanation: stripTextControls((cleanStr(m.explanation, 2000) || '')
        .replace(/[<>]/g, ''), true) || null,
      due: clampNum(m.due, 0, Date.now() + 365 * DAY, now + INTERVALS[0] * DAY),
      intervalDays: clampNum(m.intervalDays, 0, 365, INTERVALS[0]),
      reps: clampInt(m.reps, 0, 10000, 0),
      lapses: clampInt(m.lapses, 0, 10000, 0),
      occurrences: clampInt(m.occurrences, 1, 10000, 1),
      createdAt: clampNum(m.createdAt, 0, Date.now() + DAY, now),
      lastSeenAt: clampNum(m.lastSeenAt, 0, Date.now() + DAY, null),
      lastReviewedAt: clampNum(m.lastReviewedAt, 0, Date.now() + DAY, null)
    };
  }

  /* --- biblioteca di studio: titoli importati = input ostile potenziale.
   * Lunghezze cappate e <> rimossi qui; la UI fa comunque esc() ovunque. --- */
  var MAX_STUDIES = 100;
  var MAX_PERSONAL_PUZZLES = 500;
  var MAX_PUZZLE_MOVES = 60;

  function cleanTitle(v, maxLen) {
    return stripTextControls((cleanStr(v, maxLen || 200, '') || '')
      .replace(/[<>]/g, '')).trim();
  }

  function sanitizeStudyProgress(sp) {
    var out = { games: {}, lessons: {} };
    if (!isPlainObject(sp)) return out;
    if (isPlainObject(sp.games)) {
      scanCapped(sp.games, 500, function (k, v) {
        if (!safeIdKey(k) || !isPlainObject(v)) return false;
        out.games[k] = {
          ply: clampInt(v.ply, 0, MAX_MOVES, 0),
          done: cleanBool(v.done, false)
        };
        return true;
      });
    }
    if (isPlainObject(sp.lessons)) {
      scanCapped(sp.lessons, 500, function (k, v) {
        if (!safeIdKey(k)) return false;
        /* done: booleano o timestamp di completamento -> normalizza a true */
        if (v === true || (typeof v === 'number' && isFinite(v) && v > 0)) {
          out.lessons[k] = true;
          return true;
        }
        return false;
      });
    }
    return out;
  }

  function sanitizeStudy(s) {
    if (!isPlainObject(s)) return null;
    var movesUci = cleanUciList(s.movesUci);
    var pgn = cleanStr(s.pgn, MAX_PGN_CHARS, '');
    if (!movesUci.length && !pgn) return null; // studio vuoto: inutile
    var year = '';
    if (typeof s.year === 'number' && isFinite(s.year)) year = String(Math.round(s.year));
    else year = cleanTitle(s.year, 20);
    return {
      id: cleanId(s.id) || makeId('study'),
      title: cleanTitle(s.title, 200) || 'Studio senza titolo',
      white: cleanTitle(s.white, 120),
      black: cleanTitle(s.black, 120),
      year: year,
      event: cleanTitle(s.event, 200),
      result: ['1-0', '0-1', '1/2-1/2', '*'].indexOf(s.result) >= 0 ? s.result : '*',
      startFen: cleanFen(s.startFen),
      pgn: pgn,
      movesUci: movesUci,
      createdAt: clampNum(s.createdAt, 0, Date.now() + DAY, Date.now())
    };
  }

  function sanitizePersonalPuzzle(p) {
    if (!isPlainObject(p)) return null;
    var fen = cleanFen(p.fen);
    if (!fen) return null;
    var moves = cleanUciList(p.moves).slice(0, MAX_PUZZLE_MOVES);
    if (!moves.length) return null;
    return {
      id: cleanId(p.id) || makeId('ppuzzle'),
      title: cleanTitle(p.title, 200) || 'Puzzle personale',
      fen: fen,
      moves: moves,
      createdAt: clampNum(p.createdAt, 0, Date.now() + DAY, Date.now())
    };
  }

  /* Partite con un amico via link: nomi e mosse arrivano da un URL
   * potenzialmente manomesso: whitelist stretta, cap 50 partite. */
  var MAX_FRIEND_GAMES = 50;
  var MAX_FRIEND_MOVES = 600;

  function sanitizeFriendGame(g) {
    if (!isPlainObject(g)) return null;
    var id = cleanId(g.id);
    if (!id) return null;
    var names = isPlainObject(g.names) ? g.names : {};
    function cleanName(v, fallback) {
      var n = stripTextControls((cleanStr(v, 24, '') || '')
        .replace(/[<>"']/g, '')).trim();
      return n || fallback;
    }
    return {
      id: id,
      names: { w: cleanName(names.w, 'Bianco'), b: cleanName(names.b, 'Nero') },
      moves: cleanUciList(g.moves).slice(0, MAX_FRIEND_MOVES),
      myColor: (g.myColor === 'w' || g.myColor === 'b') ? g.myColor : null,
      offerDraw: cleanBool(g.offerDraw, false),
      offerBy: (g.offerBy === 'w' || g.offerBy === 'b') ? g.offerBy : null,
      drawAgreed: cleanBool(g.drawAgreed, false),
      resigned: (g.resigned === 'w' || g.resigned === 'b') ? g.resigned : null,
      createdAt: clampNum(g.createdAt, 0, Date.now() + DAY, Date.now()),
      updatedAt: clampNum(g.updatedAt, 0, Date.now() + DAY, Date.now())
    };
  }

  /* Timestamp di recenza per tipo di record pesante: è la chiave di
   * ordinamento per i cap (cadono i più vecchi, non gli ultimi
   * nell'array) e di scelta tra duplicati con lo stesso id.
   * Per gli errori conta l'ultima attività (ripasso/vista), non solo
   * la creazione; per le partite amico l'ultimo aggiornamento. */
  function heavyRecordTime(field, rec) {
    if (!isPlainObject(rec)) return 0;
    if (field === 'games') {
      if (typeof rec.date === 'number' && isFinite(rec.date)) return rec.date;
      var parsed = (typeof rec.date === 'string') ? Date.parse(rec.date) : NaN;
      return isFinite(parsed) ? parsed : 0;
    }
    if (field === 'mistakes') {
      return Math.max(num(rec.createdAt, 0), num(rec.lastSeenAt, 0),
        num(rec.lastReviewedAt, 0));
    }
    if (field === 'friendGames') {
      return Math.max(num(rec.createdAt, 0), num(rec.updatedAt, 0));
    }
    return num(rec.createdAt, 0); // studies, personalPuzzles
  }

  /* Tra due copie dello stesso id vince la più recente; a parità di
   * tempo vince la più ricca (cache analisi/voto per le partite,
   * spiegazione/ripassi per gli errori, più mosse per gli altri):
   * un duplicato vecchio senza cache non deve cancellare l'analisi. */
  function heavyRecordWins(field, rec, prev) {
    function dedupTime(r) {
      var t = heavyRecordTime(field, r);
      if (field === 'games' && r.analysisCache) {
        t = Math.max(t, num(r.analysisCache.at, 0));
      }
      if (field === 'games' && r.exploration) {
        t = Math.max(t, num(r.exploration.updatedAt, 0));
      }
      return t;
    }
    function richness(r) {
      if (field === 'games') {
        return (r.analysisCache ? 4 : 0) + (r.exploration ? 3 : 0) +
          (r.grade ? 2 : 0) + (r.gradeW ? 1 : 0) + (r.gradeB ? 1 : 0);
      }
      if (field === 'mistakes') return r.explanation ? 1 : 0;
      return 0;
    }
    function size(r) {
      if (field === 'games') return (r.movesUci || []).length +
        (r.exploration && r.exploration.nodes
          ? r.exploration.nodes.length : 0);
      if (field === 'mistakes') {
        return num(r.reps, 0) + num(r.occurrences, 0) + num(r.lapses, 0);
      }
      if (field === 'studies') return (r.movesUci || []).length;
      return (r.moves || []).length; // personalPuzzles, friendGames
    }
    var tRec = dedupTime(rec), tPrev = dedupTime(prev);
    if (tRec !== tPrev) return tRec > tPrev;
    if (richness(rec) !== richness(prev)) return richness(rec) > richness(prev);
    return size(rec) > size(prev);
  }

  /* Collezione pesante sanitizzata: dedup per id (vince la copia più
   * recente/ricca), ordinamento cronologico crescente e cap che
   * tiene i più recenti per data, non gli ultimi nell'array.
   * Import enormi: pre-selezione grezza (dedup+sort sui timestamp,
   * senza validare) così la validazione resta limitata a ~2x cap. */
  /* Stessa partita, copie diverse: base = vincitrice per recenza, ma
     exploration e analysisCache si prendono dalla copia piu' recente
     di ciascuna (una revisione nuova non deve sparire perche' l'altra
     copia ha una cache piu' nuova, e viceversa). */
  function mergeGameSubfields(winner, loser) {
    if (!winner || !loser) return winner;
    var out = winner;
    function newer(a, b, key) {
      if (!a) return b || null;
      if (!b) return a;
      return num(b[key], 0) > num(a[key], 0) ? b : a;
    }
    var expl = newer(winner.exploration, loser.exploration, 'updatedAt');
    var cache = newer(winner.analysisCache, loser.analysisCache, 'at');
    /* La cache presa dal loser era cappata sulle SUE mosse: se il
       winner ne ha meno, ritaglia qui o il legame cache/mosse salta
       proprio nel merge duplicati. Clone shallow, mai mutare la
       copia sorgente. */
    if (cache && Array.isArray(cache.moves) &&
        Array.isArray(winner.movesUci) && winner.movesUci.length &&
        cache.moves.length > winner.movesUci.length) {
      cache = Object.assign({}, cache, {
        moves: cache.moves.slice(0, winner.movesUci.length)
      });
    }
    if (expl !== winner.exploration || cache !== winner.analysisCache) {
      out = Object.assign({}, winner);
      out.exploration = expl;
      out.analysisCache = cache;
    }
    return out;
  }

  function cleanCollection(raw, field, cap, sanitizeFn) {
    if (!Array.isArray(raw)) return [];
    var src = raw;
    /* Pre-cap anti-freeze su import enormi: oltre 4x cap non si fa
     * dedup/sort sull'intero array (100k+ record con regex id e
     * confronti congelavano l'app). Si tengono testa+coda (2x cap
     * ciascuna): copre sia l'ordine cronologico crescente (games,
     * studies, mistakes: i recenti sono in coda) sia quello
     * decrescente (friendGames: i recenti sono in testa). Nel cap
     * finale restano comunque i più recenti per data tra i tenuti;
     * record centrali di un import >4x cap possono cadere, ma il
     * cap ne conserverebbe solo una frazione in ogni caso. */
    if (src.length > cap * 4) {
      src = src.slice(0, cap * 2).concat(src.slice(-cap * 2));
    }
    if (src.length >= cap * 4) {
      var rawByKey = {}, rawKeys = [];
      src.forEach(function (rec, i) {
        var recId = isPlainObject(rec) ? cleanId(rec.id) : '';
        var key = recId ? 'id:' + recId : 'idx:' + i;
        if (!rawByKey[key]) { rawByKey[key] = rec; rawKeys.push(key); }
        else if (isPlainObject(rec) && isPlainObject(rawByKey[key]) &&
                 heavyRecordWins(field, rec, rawByKey[key])) {
          rawByKey[key] = rec;
        }
      });
      src = rawKeys.map(function (k, i) { return { rec: rawByKey[k], i: i }; })
        .sort(function (a, b) {
          return (heavyRecordTime(field, a.rec) - heavyRecordTime(field, b.rec)) ||
            (a.i - b.i);
        })
        .slice(-cap * 2)
        .map(function (e) { return e.rec; });
    }
    var byId = Object.create(null), order = [];
    src.forEach(function (rec) {
      var clean = sanitizeFn(rec);
      if (!clean) return;
      var prev = byId[clean.id];
      if (!prev) { byId[clean.id] = clean; order.push(clean.id); }
      else if (heavyRecordWins(field, clean, prev))
        byId[clean.id] = field === 'games'
          ? mergeGameSubfields(clean, prev) : clean;
      else if (field === 'games')
        byId[clean.id] = mergeGameSubfields(prev, clean);
    });
    return order.map(function (id, i) { return { rec: byId[id], i: i }; })
      .sort(function (a, b) {
        return (heavyRecordTime(field, a.rec) - heavyRecordTime(field, b.rec)) ||
          (a.i - b.i);
      })
      .slice(-cap)
      .map(function (e) { return e.rec; });
  }

  /* Ricostruisce lo stato dai soli campi noti e validati: campi extra,
   * tipi sbagliati e stringhe enormi non sopravvivono a load/import/save.
   * Le collezioni pesanti passano da cleanCollection: dedup per id e
   * cap sui più recenti per data (vedi sopra). */
  function sanitize(state) {
    var src = isPlainObject(state) ? state : {};
    var d = defaultState();
    var settings = isPlainObject(src.settings) ? src.settings : {};
    var profile = isPlainObject(src.profile) ? src.profile : {};
    var puzzles = isPlainObject(src.puzzles) ? src.puzzles : {};
    var openings = isPlainObject(src.openings) ? src.openings : {};
    var endgames = isPlainObject(src.endgames) ? src.endgames : {};
    var stats = isPlainObject(src.stats) ? src.stats : {};

    var byTheme = {};
    if (isPlainObject(puzzles.byTheme)) {
      scanCapped(puzzles.byTheme, 200, function (k, v) {
        if (!safeKey(k) || /[^a-zA-Z0-9_-]/.test(k) ||
            !isPlainObject(v)) return false;
        byTheme[k] = {
          attempts: clampInt(v.attempts, 0, 1000000, 0),
          solved: clampInt(v.solved, 0, 1000000, 0)
        };
        return true;
      });
    }

    /* seen canonico {at,success,hints}; formato vecchio app: timestamp nudo.
     * Migra invece di scartare, altrimenti ogni save perdeva i puzzle visti. */
    function seenAt(v) {
      if (typeof v === 'number' && isFinite(v)) return v;
      return isPlainObject(v) ? num(v.at, 0) : 0;
    }
    var seen = Object.create(null);
    if (isPlainObject(puzzles.seen)) {
      /* Scan cappato (scanCapped): prima Object.keys() materializzava
       * l'intera mappa ostile (~1M chiavi) per poi tenere testa+coda.
       * Ora si raccolgono al massimo 4x MAX_SEEN chiavi valide entro
       * 16x MAX_SEEN scansioni e si ordina solo quello: su input
       * normali (seen persistito e' gia' cappato a MAX_SEEN, import
       * legittimi entro 4x) risultato identico. Oltre, si perde la
       * coda invece di conservarla: seen e' rigenerabile e il cap
       * sullo scan vale piu' delle voci piu' recenti di un backup
       * abnorme. */
      var seenKeys = [];
      scanCapped(puzzles.seen, MAX_SEEN * 4, function (k) {
        if (!safeIdKey(k)) return false;
        seenKeys.push(k);
        return true;
      });
      seenKeys.sort(function (a, b) {
        return seenAt(puzzles.seen[a]) - seenAt(puzzles.seen[b]);
      });
      seenKeys.slice(-MAX_SEEN).forEach(function (k) {
        var v = puzzles.seen[k];
        if (typeof v === 'number' && isFinite(v)) {
          seen[k] = { at: clampNum(v, 0, Date.now() + DAY, 0), success: false, hints: 0 };
          return;
        }
        if (!isPlainObject(v)) return;
        seen[k] = {
          at: clampNum(v.at, 0, Date.now() + DAY, 0),
          success: cleanBool(v.success, false),
          hints: clampInt(v.hints, 0, 10, 0)
        };
      });
    }

    /* review canonico: snapshot completo {id,fen,moves,...}. Formato vecchio
     * app {id,due}: si conserva (fen null, snapshot da ricostruire dal DB
     * puzzle) invece di scartarlo a ogni save. Dedup per id, vince l'ultimo. */
    var reviewById = {}, reviewOrder = [];
    (Array.isArray(puzzles.review) ? puzzles.review.slice(-500) : [])
      .forEach(function (r) {
        if (!isPlainObject(r)) return;
        /* cleanId come ogni altro id: charset stretto, cap+hash,
           __proto__/constructor mai nudi (prima l'id review passava
           grezzo: markup/spazi/prototype sopravvivevano al save). */
        var id = (typeof r.id === 'string' || typeof r.id === 'number')
          ? (cleanId(String(r.id)) || null) : null;
        var fen = cleanFen(r.fen);
        if (!fen && id === null) return;
        var entry = {
          id: id,
          fen: fen,
          /* Cap come i puzzle personali (MAX_PUZZLE_MOVES): review
           * vive nel blob LEGGERO localStorage, e 500 entry x 2000
           * UCI (cap generico cleanUciList) da backup ostile erano
           * ~6,7 MB: ogni save leggero in quota, con trim di
           * seen/review interi. Le soluzioni puzzle reali sono
           * poche semimosse. */
          moves: cleanUciList(r.moves).slice(0, MAX_PUZZLE_MOVES),
          rating: clampInt(r.rating, 400, 3000, 1300),
          /* Scan cappato come lines/critical (audit 2026-12-21). */
          themes: (Array.isArray(r.themes) ? r.themes.slice(0, 100) : [])
            .filter(function (t) { return typeof t === 'string'; })
            .slice(0, 10)
            .map(function (t) { return t.slice(0, 60).replace(/[^a-zA-Z0-9_-]/g, ''); })
            .filter(Boolean),
          due: clampNum(r.due, 0, Date.now() + 365 * DAY, Date.now() + DAY),
          intervalDays: clampNum(r.intervalDays, 0, 365, 1)
        };
        var key = id !== null ? 'id:' + id : 'fen:' + fen;
        if (!reviewById[key]) reviewOrder.push(key);
        /* uno snapshot completo non viene degradato da un vecchio {id,due} */
        if (!reviewById[key] || entry.fen || !reviewById[key].fen) {
          reviewById[key] = entry;
        } else {
          reviewById[key].due = entry.due;
        }
      });
    var review = reviewOrder.map(function (k) { return reviewById[k]; });

    var sessionMin = [5, 15, 30].indexOf(settings.sessionMin) >= 0
      ? settings.sessionMin : 15;

    /* settings.theme: oggetto {board,pieces} (nuovo) oppure stringa
     * tema UI (vecchi salvataggi/backup). La stringa migra in uiTheme;
     * board/pieces ricadono su boardTheme/piecesTheme legacy o default. */
    var themeObj = isPlainObject(settings.theme) ? settings.theme : {};
    var boardTheme = cleanBoardTheme(themeObj.board) ||
      cleanBoardTheme(settings.boardTheme) || d.settings.theme.board;
    var piecesTheme = cleanPieceTheme(themeObj.pieces) ||
      cleanPieceTheme(settings.piecesTheme) || d.settings.theme.pieces;
    var uiThemeRaw = typeof settings.uiTheme === 'string' ? settings.uiTheme
      : (typeof settings.theme === 'string' ? settings.theme : null);
    var importUsernames = isPlainObject(settings.importUsernames)
      ? settings.importUsernames : {};

    return {
      version: VERSION,
      recovered: cleanBool(src.recovered, false),
      settings: {
        uiTheme: ['auto', 'chiaro', 'scuro', 'light', 'dark'].indexOf(uiThemeRaw) >= 0
          ? uiThemeRaw : d.settings.uiTheme,
        theme: { board: boardTheme, pieces: piecesTheme },
        boardTheme: boardTheme,
        piecesTheme: piecesTheme,
        importUsernames: {
          chesscom: cleanUsername(importUsernames.chesscom),
          lichess: cleanUsername(importUsernames.lichess)
        },
        sound: cleanBool(settings.sound, d.settings.sound),
        vibrate: cleanBool(settings.vibrate, d.settings.vibrate),
        coords: cleanBool(settings.coords, d.settings.coords),
        level: clampInt(settings.level, 600, 2800, d.settings.level),
        sessionMin: sessionMin,
        autoQueen: cleanBool(settings.autoQueen, d.settings.autoQueen),
        antiBlunder: cleanBool(settings.antiBlunder, d.settings.antiBlunder),
        showEval: cleanBool(settings.showEval, d.settings.showEval),
        analysisMs: [300, 1000, 2000, 5000, 10000].indexOf(settings.analysisMs) >= 0
          ? settings.analysisMs : 300,
        engineMaxMs: [1000, 3000, 5000, 10000].indexOf(settings.engineMaxMs) >= 0
          ? settings.engineMaxMs : 3000,
        freeTc: ['nessuno', '10+5', '5+3', '3+2'].indexOf(settings.freeTc) >= 0
          ? settings.freeTc : 'nessuno',
        maiaElo: Math.min(2600, Math.max(600,
          Math.round(clampInt(settings.maiaElo, 600, 2600, 1500) / 100) * 100))
      },
      profile: {
        puzzleRating: clampInt(profile.puzzleRating, 400, 3000, 1300),
        themeRatings: cleanNumMap(profile.themeRatings, 400, 3000, 200),
        sessions: clampInt(profile.sessions, 0, 1000000, 0),
        lastDay: cleanLastDay(profile.lastDay),
        streak: clampInt(profile.streak, 0, 100000, 0)
      },
      games: cleanCollection(src.games, 'games', MAX_GAMES, sanitizeGame),
      puzzles: {
        attempts: clampInt(puzzles.attempts, 0, 1000000, 0),
        solved: clampInt(puzzles.solved, 0, 1000000, 0),
        byTheme: byTheme,
        review: review,
        seen: seen
      },
      openings: { progress: cleanNumMap(openings.progress, 0, 1000000, 1000) },
      endgames: { done: cleanNumMap(endgames.done, 0, Date.now() + DAY, 1000) },
      mistakes: cleanCollection(src.mistakes, 'mistakes', MAX_MISTAKES,
        sanitizeMistake),
      studyProgress: sanitizeStudyProgress(src.studyProgress),
      studies: cleanCollection(src.studies, 'studies', MAX_STUDIES,
        sanitizeStudy),
      personalPuzzles: cleanCollection(src.personalPuzzles,
        'personalPuzzles', MAX_PERSONAL_PUZZLES, sanitizePersonalPuzzle),
      friendGames: cleanCollection(src.friendGames, 'friendGames',
        MAX_FRIEND_GAMES, sanitizeFriendGame),
      botLadder: sanitizeBotLadder(src.botLadder),
      currentGame: sanitizeCurrentGame(src.currentGame),
      stats: {
        gamesPlayed: clampInt(stats.gamesPlayed, 0, 1000000, 0),
        wins: clampInt(stats.wins, 0, 1000000, 0),
        draws: clampInt(stats.draws, 0, 1000000, 0),
        losses: clampInt(stats.losses, 0, 1000000, 0),
        blunders: clampInt(stats.blunders, 0, 1000000, 0),
        errors: clampInt(stats.errors, 0, 1000000, 0),
        accuracySum: clampNum(stats.accuracySum, 0, 100000000, 0),
        accuracyCount: clampInt(stats.accuracyCount, 0, 1000000, 0),
        lastBackupAt: clampNum(stats.lastBackupAt, 0, Date.now() + DAY, null),
        createdAt: clampNum(stats.createdAt, 0, Date.now() + DAY, d.stats.createdAt)
      }
    };
  }

  /* ---------------- load / save ---------------- */

  /* Revisione di un blob parsato: _savedAt (blob pieni e leggeri
   * nuovi) o _heavy.savedAt (blob leggeri di versioni precedenti).
   * null se assente/non valida: controllo non determinabile. */
  function blobSavedAt(parsed) {
    var best = 0;
    var candidates = [parsed && parsed._savedAt,
      parsed && parsed._heavy && parsed._heavy.savedAt];
    candidates.forEach(function (v) {
      if (typeof v === 'number' && isFinite(v) && v > best) best = v;
    });
    return best > 0 ? best : null;
  }

  /* Revisione del blob su disco: 0 se assente/vuoto, null se presente
   * ma illeggibile o senza marcatore (legacy/corrotto). */
  function diskSavedAt() {
    var raw;
    try { raw = storageGet(); } catch (e) { return null; }
    if (raw === null || raw === undefined || raw === '') return 0;
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return null; }
    if (!isPlainObject(parsed)) return null;
    var rev = blobSavedAt(parsed);
    if (rev !== null && rev > savedAtFloor) savedAtFloor = rev;
    return rev;
  }

  /* true se un'altra scheda ha salvato dopo l'ultimo blob noto a
   * questa istanza. Le scritture proprie aggiornano knownSavedAt
   * (commitSavedAt), quindi save ravvicinati stessa scheda — anche
   * nello stesso millisecondo — non danno mai falso positivo. */
  function hasNewerDiskSavedAt() {
    /* Legge il disco anche con knownSavedAt null (mai load): alza il
     * floor, così la revisione coniata dal save che procede è comunque
     * più nuova di quella su disco e l'altra scheda la rileva. */
    var disk = diskSavedAt();
    if (knownSavedAt === null) return false;
    return disk !== null && disk > knownSavedAt;
  }

  /* Conia la revisione per il prossimo blob: monotona anche a parità
   * di millisecondo o con orologio indietro/futuro (mai <= revisione
   * nota, vista su disco o già coniata). reuseRev (solo hydrate
   * senza cambiamenti) riusa la revisione nota: riscrivere il blob
   * leggero identico a ogni avvio non deve invalidare l'altra
   * scheda aperta. */
  function mintSavedAt(reuseRev) {
    if (typeof reuseRev === 'number' && isFinite(reuseRev) && reuseRev > 0) {
      lastMintedSavedAt = reuseRev;
      if (reuseRev > savedAtFloor) savedAtFloor = reuseRev;
      return reuseRev;
    }
    var rev = Math.max(Date.now(), savedAtFloor + 1, (knownSavedAt || 0) + 1);
    savedAtFloor = rev;
    lastMintedSavedAt = rev;
    return rev;
  }

  /* Da chiamare solo dopo uno storageSet del blob principale riuscito:
   * la revisione coniata dall'ultimo serialize*() è ora quella nota. */
  function commitSavedAt() {
    if (lastMintedSavedAt > 0) knownSavedAt = lastMintedSavedAt;
  }

  function noteTabConflict(storage) {
    lastError = new Error('Dati aggiornati in un’altra scheda: ' +
      'salvataggio rifiutato per non sovrascriverli, ricarica la pagina.');
    lastSaveInfo = Object.assign({ ok: false, trimmed: false },
      noDropped(), { reason: 'conflitto-altra-scheda',
        storage: storage || (idbMode === 'idb' ? 'indexeddb' : 'localstorage'),
        at: Date.now() });
  }

  function load() {
    recoveredFlag = false;
    corruptCopyFlag = null;
    heavyExpectedInIdb = false;
    expectedHeavyCounts = null;
    expectedHeavySig = null;
    legacyHeavyInLs = false;
    var raw;
    try {
      raw = storageGet();
    } catch (e) {
      lastError = e;
      recoveredFlag = true;
      corruptCopyFlag = false; // nessun raw leggibile: nessuna copia salvata
      knownSavedAt = 0;
      var d0 = defaultState();
      d0.recovered = true;
      return d0;
    }
    if (raw === null || raw === undefined || raw === '') {
      knownSavedAt = 0;
      return defaultState();
    }
    try {
      var parsed = JSON.parse(raw);
      if (!isPlainObject(parsed)) throw new Error('stato non valido');
      /* Version presente ma non numerica/finita, <1 o futura: stesso
       * rifiuto di importBackup. Prima una version stringa (es. "999"
       * da formato futuro/corrotto) veniva sanitizzata e il save
       * successivo sovrascriveva il blob come v1; ora scatta il
       * percorso recovered con copia grezza in CORRUPT_KEY.
       * Version ASSENTE resta leniente: blob legacy pre-version.
       * I writer dell'app scrivono sempre version numerica. */
      if (parsed.version !== undefined &&
          (typeof parsed.version !== 'number' ||
           !isFinite(parsed.version) || parsed.version < 1 ||
           parsed.version > VERSION)) {
        throw new Error('versione non supportata');
      }
      var state = sanitize(parsed);
      state.recovered = false;
      /* Marcatore _heavy: le collezioni pesanti stanno in IndexedDB e
       * hydrate() deve ricaricarle. Senza marcatore ma con collezioni
       * piene: salvataggio vecchio da migrare (hydrate lo sposta). */
      heavyExpectedInIdb = isPlainObject(parsed._heavy);
      expectedHeavyCounts = (heavyExpectedInIdb &&
        isPlainObject(parsed._heavy.counts)) ? parsed._heavy.counts : null;
      /* Blob vecchi senza sig: nessun mismatch (migrazione intatta). */
      expectedHeavySig = (heavyExpectedInIdb &&
        typeof parsed._heavy.sig === 'string' && parsed._heavy.sig)
        ? parsed._heavy.sig : null;
      legacyHeavyInLs = !heavyExpectedInIdb && !heavyIsEmpty(extractHeavy(state));
      /* Revisione nota per l'anti-conflitto: marcatore del blob letto,
       * 0 per i blob legacy senza marcatore. */
      var rev = blobSavedAt(parsed);
      knownSavedAt = rev || 0;
      if (rev !== null && rev > savedAtFloor) savedAtFloor = rev;
      return state;
    } catch (e) {
      /* JSON corrotto o versione non supportata: default senza crash.
       * Il dato grezzo viene copiato in CORRUPT_KEY PRIMA che un save
       * possa sovrascrivere la chiave principale, così la UI può avvisare
       * (state.recovered / store.recovered()) e il dato resta recuperabile.
       * L'esito va in corruptCopyFlag: se la copia fallisce (quota) la
       * UI deve dirlo, non promettere un download inesistente. */
      lastError = e;
      recoveredFlag = true;
      knownSavedAt = 0;
      corruptCopyFlag = false;
      if (typeof raw === 'string' && raw) {
        var alreadySaved = false;
        try { alreadySaved = storageGet(CORRUPT_KEY) === raw; } catch (e2) {}
        if (alreadySaved) {
          corruptCopyFlag = true;
        } else {
          try {
            storageSet(raw.slice(0, MAX_IMPORT_CHARS), CORRUPT_KEY);
            /* Oltre il cap la copia è troncata: non è integrale. */
            corruptCopyFlag = raw.length <= MAX_IMPORT_CHARS;
          } catch (e2) {
            corruptCopyFlag = false;
            /* Copia ridotta best-effort (solo raw grandi, tipico quota
             * piena per duplicazione del blob): preserva almeno la
             * testa dei dati per un recupero manuale. Il flag resta
             * false: la copia integrale NON è stata salvata e la UI
             * non deve presentarla come scaricabile/recuperabile. */
            if (raw.length > 262144) {
              try { storageSet(raw.slice(0, 262144), CORRUPT_KEY); }
              catch (e3) { /* best effort: non bloccare l'avvio */ }
            }
          }
        }
      }
      var d = defaultState();
      d.recovered = true;
      return d;
    }
  }

  /* Copia grezza dei dati corrotti salvata da load() in CORRUPT_KEY,
   * o null se non ce n'è. Serve alla UI per offrire un export di
   * recupero: il contenuto NON va mai loggato né mostrato in chiaro
   * senza un'azione esplicita dell'utente (sono i suoi dati). */
  function getCorruptRaw() {
    try {
      var raw = storageGet(CORRUPT_KEY);
      return (typeof raw === 'string' && raw) ? raw : null;
    } catch (e) {
      lastError = e;
      return null;
    }
  }

  function serialize(state) {
    /* Si persiste solo la copia sanitizzata: cap, tipi validati e
     * moveAnalyses rimosse valgono anche per i save normali, non solo
     * per load/import. Lo stato in memoria non viene toccato. */
    var copy = sanitize(state);
    delete copy.recovered; // flag transitorio, non va persistito
    /* Marcatore anti-conflitto anche nel blob pieno (fallback senza
     * IndexedDB): campo extra, sanitize delle versioni vecchie lo
     * ignora. */
    copy._savedAt = mintSavedAt();
    return JSON.stringify(copy);
  }

  /* Versione leggera per localStorage quando i pesanti sono in
   * IndexedDB: collezioni svuotate + marcatore con conteggi, così un
   * load() sa che deve idratare e un backup grezzo resta leggibile. */
  function serializeLight(state, reuseRev) {
    /* Niente sanitize dei pesanti: con 500 partite/300 cache costava
     * ~200ms a ogni save sincrono, per poi buttare le collezioni.
     * Copia shallow con collezioni già vuote (sanitize valida solo i
     * leggeri) e conteggi/sig dalla vista filtrata dei pesanti
     * (heavyMarkerSelection: stessi drop/dedup/cap di sanitizeHeavy). */
    /* Conteggi dalla vista filtrata (stessi predicati del payload
       sanitizzato), non dalle lunghezze grezze cappate: duplicati
       e record scartati da sanitize gonfiavano counts e hydrate
       segnalava un mismatch inesistente. */
    var counts = heavyMarkerCounts(state);
    var lightSrc = {};
    Object.keys(isPlainObject(state) ? state : {}).forEach(function (k) {
      lightSrc[k] = state[k];
    });
    HEAVY_FIELDS.forEach(function (f) {
      lightSrc[f] = [];
    });
    var copy = sanitize(lightSrc);
    delete copy.recovered;
    /* Stessa revisione in _savedAt e _heavy.savedAt: un'unica
     * revisione per blob, leggibile anche dalle versioni vecchie. */
    var rev = mintSavedAt(reuseRev);
    copy._savedAt = rev;
    copy._heavy = { v: 1, where: 'indexeddb', counts: counts,
      sig: heavyMarkerSignature(state), savedAt: rev };
    return JSON.stringify(copy);
  }

  function sanitizeHeavy(heavy) {
    var src = isPlainObject(heavy) ? heavy : {};
    var merged = defaultState();
    HEAVY_FIELDS.forEach(function (f) {
      if (Array.isArray(src[f])) merged[f] = src[f];
    });
    return extractHeavy(sanitize(merged));
  }

  /* Unione idempotente di due copie delle collezioni (migrazione
   * interrotta a metà, doppia esecuzione): per id vince il record più
   * recente; nessun record presente in una delle due copie si perde. */
  function mergeHeavy(a, b) {
    var out = {};
    HEAVY_FIELDS.forEach(function (f) {
      var byId = Object.create(null), order = [];
      [a, b].forEach(function (src) {
        (src && Array.isArray(src[f]) ? src[f] : []).forEach(function (rec) {
          if (!isPlainObject(rec) || !rec.id) return;
          var prev = byId[rec.id];
          if (!prev) { byId[rec.id] = rec; order.push(rec.id); return; }
          /* Vince la copia più recente per tipo (per gli errori
           * contano lastReviewedAt/lastSeenAt, per le partite anche
           * cache/voto): vedi heavyRecordWins. Il cap finale in
           * sanitizeHeavy ordina per data prima di tagliare, così
           * una partita nuova in testa all'array non viene sfrattata. */
          if (heavyRecordWins(f, rec, prev))
            byId[rec.id] = f === 'games' ? mergeGameSubfields(rec, prev) : rec;
          else if (f === 'games')
            byId[rec.id] = mergeGameSubfields(prev, rec);
        });
      });
      out[f] = order.map(function (id) { return byId[id]; });
    });
    return sanitizeHeavy(out);
  }

  /* Stadio quota 'strip PGN' (audit 2026-12-18): il PGN di un
   * record con movesUci non vuoto e' ricostruibile dalle mosse
   * (header in campi separati), quindi in quota si sacrifica PRIMA
   * di ridurre i conteggi/cancellare record. Record solo-PGN
   * (movesUci vuoto) intoccati: li' il PGN e' l'unica copia.
   * Muta le collezioni passate (clone/payload sanitizzato, mai lo
   * stato vivo senza commit); onStrip(field, rec) prima del taglio.
   * Ritorna quanti PGN sono caduti. */
  function stripRedundantPgn(collections, onStrip) {
    var dropped = 0;
    ['games', 'studies'].forEach(function (f) {
      (collections && Array.isArray(collections[f])
        ? collections[f] : []).forEach(function (r) {
        if (r && typeof r.pgn === 'string' && r.pgn &&
            Array.isArray(r.movesUci) && r.movesUci.length) {
          if (onStrip) onStrip(f, r);
          r.pgn = '';
          dropped++;
        }
      });
    });
    return dropped;
  }

  /* Prune chiavi ausiliarie cc-review-* (note/varianti revisione):
   * helper per l'hook quota, NON chiamato di default. Ritorna
   * quante chiavi ha rimosso; limit opzionale. */
  function pruneReviewKeys(limit) {
    var cap = (typeof limit === 'number' && isFinite(limit) && limit > 0)
      ? Math.floor(limit) : Infinity;
    var keys = [];
    try {
      if (backend) {
        if (typeof backend.key !== 'function' ||
            typeof backend.length !== 'number') return 0;
        for (var i = 0; i < backend.length; i++) {
          var k = backend.key(i);
          if (k && k.indexOf('cc-review-') === 0) keys.push(k);
        }
      } else {
        Object.keys(memoryStore).forEach(function (k) {
          if (k.indexOf('cc-review-') === 0) keys.push(k);
        });
      }
    } catch (e) { return 0; }
    var removed = 0;
    keys.slice(0, cap).forEach(function (k) {
      try { storageRemove(k); removed++; } catch (e) {}
    });
    return removed;
  }

  /* Invoca l'hook quota registrato (se c'e'): sincrono, mai lancia.
   * Ritorna quante chiavi risultano liberate (0 = niente da fare,
   * si prosegue con gli sfratti/trim esistenti). */
  function runQuotaPruneHook(storage) {
    if (!quotaPruneHandler) return 0;
    try {
      var r = quotaPruneHandler({ storage: storage, reason: 'quota',
        pruneReviewKeys: pruneReviewKeys });
      if (typeof r === 'number' && isFinite(r) && r > 0)
        return Math.floor(r);
      return r ? 1 : 0;
    } catch (e) { return 0; }
  }

  /* Scrittura pesanti in IndexedDB, serializzata e coalescente.
   * Su quota piena: sfratta TUTTE le cache analisi (rigenerabili),
   * poi i PGN ricostruibili da movesUci, poi se serve le
   * esplorazioni più vecchie a batch crescenti.
   * Sfratto sul clone sanitizzato e commit in memoria solo dopo un
   * put riuscito; avviso via handler e lastSaveInfo, senza mai
   * cancellare partite in silenzio. */
  function writeHeavyNow(state) {
    var adapter = getIdbAdapter();
    if (!adapter) return Promise.reject(new Error('IndexedDB non disponibile'));
    /* La scrittura pesanti è async/debounced: se nel frattempo
     * un'altra scheda ha salvato (revisione su disco più nuova della
     * nota), il nostro payload è stantio e sovrascriverebbe le sue
     * collezioni in IndexedDB. Rifiuta come il save sincrono. */
    if (hasNewerDiskSavedAt()) {
      var conflictErr = new Error('Dati aggiornati in un’altra scheda: ' +
        'scrittura pesanti rifiutata per non sovrascriverli.');
      conflictErr.conflictAltTab = true;
      return Promise.reject(conflictErr);
    }
    var heavy = sanitizeHeavy(extractHeavy(state));
    var payload = { v: 1, savedAt: Date.now(), counts: heavyCounts(heavy), data: heavy };
    /* Baseline = firma dello stato vivo fotografata ORA, in sincrono
     * con la sanitize del payload (audit 2026-12-20): il payload e'
     * sanitize(questo stato), quindi la sua firma normalizzata e'
     * quella viva; usare la firma del payload reintroduceva mismatch
     * per i campi che sanitize trasforma oltre la normalizzazione
     * (date future clampate a now+DAY, id generati) e riscriveva
     * IndexedDB a ogni save. Mutazioni durante il put async non
     * toccano la stringa gia' catturata: la loro firma differira'
     * dalla baseline e il prossimo save riscrive, come deve. */
    var liveSig = heavySignature(state);
    var quotaPrunedHeavy = 0;
    return adapter.put(IDB_HEAVY_KEY, payload).then(function () {
      lastHeavySig = liveSig;
      return { ok: true, droppedCache: 0 };
    }).catch(function (e) {
      if (!isQuotaError(e)) throw e;
      /* Clone/commit: si sfratta sul payload sanitizzato (già copia
       * distaccata dallo stato), NON in memoria. Le cancellazioni in
       * memoria avvengono solo dopo un put riuscito: se anche i retry
       * falliscono, memoria e IndexedDB restano coerenti col payload
       * precedente invece di perdere cache/esplorazioni in silenzio
       * (e la firma diversa le avrebbe poi cancellate anche da IDB). */
      var work = heavy;
      var dropped = 0, droppedExpl = 0, droppedPgn = 0;
      var droppedCacheAt = Object.create(null);
      var droppedExplAt = Object.create(null);
      var droppedPgnSig = { games: Object.create(null),
        studies: Object.create(null) };
      work.games.forEach(function (g) {
        if (g && g.analysisCache) {
          droppedCacheAt[g.id] = num(g.analysisCache.at, 0);
          delete g.analysisCache; dropped++;
        }
      });
      function attempt() {
        return adapter.put(IDB_HEAVY_KEY, {
          v: 1, savedAt: Date.now(), counts: heavyCounts(work), data: work
        });
      }
      function commit() {
        /* Allinea la memoria a ciò che è davvero in IndexedDB, ma
         * solo per le copie sacrificate (stesso id + timestamp): una
         * cache/esplorazione più nuova arrivata in memoria durante i
         * retry non va cancellata; la sua firma differirà da
         * lastHeavySig e verrà riscritta al prossimo save. */
        (Array.isArray(state.games) ? state.games : []).forEach(function (g) {
          if (!g) return;
          if (g.analysisCache &&
              droppedCacheAt[g.id] !== undefined &&
              num(g.analysisCache.at, 0) === droppedCacheAt[g.id]) {
            delete g.analysisCache;
          }
          if (g.exploration &&
              droppedExplAt[g.id] !== undefined &&
              num(g.exploration.updatedAt, 0) === droppedExplAt[g.id]) {
            delete g.exploration;
          }
        });
        /* PGN sacrificati: allinea la memoria solo se il PGN in
           memoria e' ancora quello tagliato (stesso id + impronta);
           un PGN nuovo arrivato durante i retry resta e la firma
           diversa lo riscrive al prossimo save. */
        ['games', 'studies'].forEach(function (f) {
          (Array.isArray(state[f]) ? state[f] : []).forEach(function (r) {
            if (r && droppedPgnSig[f][r.id] !== undefined &&
                strSig(r.pgn) === droppedPgnSig[f][r.id]) {
              r.pgn = '';
            }
          });
        });
        /* Baseline dal payload tagliato: la memoria allineata sopra
         * ha la stessa firma normalizzata, salvo mutazioni arrivate
         * durante i retry (nuove partite: firma diversa, riscrive). */
        lastHeavySig = heavySignature(work);
        var info = Object.assign({ ok: true, trimmed: true }, noDropped(), {
          droppedCache: dropped, droppedAnalysisCaches: dropped,
          droppedExplorations: droppedExpl, droppedPgn: droppedPgn,
          quotaPruned: quotaPrunedHeavy,
          reason: 'quota-indexeddb', storage: 'indexeddb', at: Date.now()
        });
        lastSaveInfo = info;
        if (heavyErrorHandler) {
          try { heavyErrorHandler(info); } catch (e2) {}
        }
        return { ok: true, droppedCache: dropped,
                 droppedExplorations: droppedExpl,
                 droppedPgn: droppedPgn };
      }
      /* Esplorazioni (lavoro utente, dopo le cache rigenerabili):
       * sfratto incrementale delle più vecchie, batch 1,2,4,...:
       * si sacrifica circa il minimo necessario con O(log n) put,
       * invece di cancellarle tutte al primo retry. */
      var quotaPruneTried = false;
      function tryExplorations(batch, lastErr) {
        var candidates = work.games.filter(function (g) {
          return g && g.exploration;
        }).sort(function (a, b) {
          return num(a.exploration.updatedAt, 0) -
            num(b.exploration.updatedAt, 0);
        });
        if (!candidates.length) {
          /* Ultima spiaggia prima del fallimento (mai prima degli
           * sfratti rigenerabili cache/PGN/esplorazioni): hook quota
           * registrato, es. prune cc-review-* in localStorage (la
           * quota origine e' condivisa con IndexedDB). Una volta
           * sola, poi si riprova lo stesso payload tagliato. */
          if (!quotaPruneTried) {
            quotaPruneTried = true;
            quotaPrunedHeavy = runQuotaPruneHook('indexeddb');
            if (quotaPrunedHeavy > 0) {
              return attempt().then(commit).catch(function (e2) {
                if (!isQuotaError(e2)) throw e2;
                throw lastErr;
              });
            }
          }
          throw lastErr;
        }
        candidates.slice(0, batch).forEach(function (g) {
          droppedExplAt[g.id] = num(g.exploration.updatedAt, 0);
          delete g.exploration; droppedExpl++;
        });
        return attempt().then(commit).catch(function (e2) {
          if (!isQuotaError(e2)) throw e2;
          return tryExplorations(batch * 2, e2);
        });
      }
      /* Stadio strip PGN: dopo le cache rigenerabili, PRIMA delle
       * esplorazioni (lavoro utente) e di qualunque riduzione di
       * conteggi: il PGN con movesUci si ricostruisce dalle mosse. */
      function tryPgn(lastErr) {
        droppedPgn = stripRedundantPgn(work, function (f, r) {
          droppedPgnSig[f][r.id] = strSig(r.pgn);
        });
        if (!droppedPgn) return tryExplorations(1, lastErr);
        return attempt().then(commit).catch(function (e2) {
          if (!isQuotaError(e2)) throw e2;
          return tryExplorations(1, e2);
        });
      }
      if (dropped) {
        return attempt().then(commit).catch(function (e2) {
          if (!isQuotaError(e2)) throw e2;
          return tryPgn(e2);
        });
      }
      return tryPgn(e);
    });
  }

  function queueHeavyWrite(state, immediate) {
    heavyPendingState = state;
    if (heavyQueueTimer) { clearTimeout(heavyQueueTimer); heavyQueueTimer = null; }
    var run = function () {
      heavyQueueTimer = null;
      var s = heavyPendingState;
      heavyPendingState = null;
      if (!s) return heavyWriteChain;
      /* Coalescenza anche in coda (audit 2026-12-20, con gli
       * immediate veri): un job accodato ma non ancora partito
       * assorbe lo stato piu' recente invece di scrivere due volte
       * (la seconda fotografia sarebbe identica: writeHeavyNow
       * sanitizza all'esecuzione). Guard epoch: dopo clear/import
       * il job vecchio resta prima della delete nella catena e NON
       * deve assorbire lo stato nuovo, che va in un job dopo. */
      if (heavyQueuedJob && !heavyQueuedJob.started &&
          heavyQueuedJob.epoch === storeEpoch) {
        heavyQueuedJob.state = s;
        return heavyQueuedJob.promise;
      }
      var job = { state: s, started: false, epoch: storeEpoch,
        promise: null };
      job.promise = heavyWriteChain.then(function () {
        job.started = true;
        if (heavyQueuedJob === job) heavyQueuedJob = null;
        return writeHeavyNow(job.state);
      }).catch(function (e) {
        lastError = e;
        var info = Object.assign({ ok: false, trimmed: false }, noDropped(), {
          reason: (e && e.conflictAltTab) ? 'conflitto-altra-scheda'
            : isQuotaError(e) ? 'quota-indexeddb' : 'indexeddb-error',
          storage: 'indexeddb', at: Date.now()
        });
        lastSaveInfo = info;
        if (heavyErrorHandler) {
          try { heavyErrorHandler(info); } catch (e2) {}
        }
        return { ok: false, droppedCache: 0 };
      });
      heavyQueuedJob = job;
      heavyWriteChain = job.promise;
      return heavyWriteChain;
    };
    if (immediate) return run();
    if (typeof setTimeout === 'function') {
      heavyQueueTimer = setTimeout(run, 800);
      if (heavyQueueTimer && typeof heavyQueueTimer.unref === 'function') {
        heavyQueueTimer.unref();
      }
    } else {
      run();
    }
    return heavyWriteChain;
  }

  /* Forza la scrittura pesanti pendente (pagehide, riparazione, reset).
   * Ritorna una Promise che si risolve sempre (mai reject). */
  function flushHeavy() {
    if (heavyPendingState) return queueHeavyWrite(heavyPendingState, true);
    return heavyWriteChain;
  }

  /* Idratazione + migrazione. Da chiamare una volta all'avvio con lo
   * stato di load(): ricarica i pesanti da IndexedDB oppure migra
   * quelli vecchi da localStorage. Si risolve sempre con un esito
   * {mode:'indexeddb'|'localstorage', migrated, counts, error} e non
   * lancia mai: in caso di guasto lo stato resta com'era (dati in
   * memoria/localStorage) e i save restano sul fallback pieno. */
  function hydrateInner(state, ctx) {
    var adapter = getIdbAdapter();
    var legacy = extractHeavy(state);
    var hasLegacy = legacyHeavyInLs && !heavyIsEmpty(legacy);
    /* Epoch catturato ora: se clear()/importBackup() lo incrementano
     * mentre hydrate è pendente, questa hydrate è stantia e abortisce
     * senza toccare stato, localStorage o IndexedDB (niente vecchi
     * pesanti riscritti sopra reset/backup ripristinato). */
    var epoch = storeEpoch;
    function epochChanged() { return epoch !== storeEpoch; }
    /* Mismatch marcatore vs payload IndexedDB: ritorna i dettagli
     * {expectedCounts, actualCounts} o null. Senza sig (blob vecchi)
     * mai mismatch. actualHeavy null = payload ignoto/assente/errore:
     * mismatch solo se ci si aspettava qualcosa. */
    function heavyMismatchInfoFor(actualHeavy) {
      if (!expectedHeavySig) return null;
      if (actualHeavy) {
        if (heavyMarkerSignature(actualHeavy) === expectedHeavySig)
          return null;
      } else if (expectedHeavySig === heavyMarkerSignature({})) {
        return null;
      }
      return { expectedCounts: expectedHeavyCounts,
        actualCounts: actualHeavy ? heavyCounts(actualHeavy) : null };
    }
    function markHeavyMismatch(info) {
      if (!info) return null;
      /* Flag per la UI: state.heavyMismatch === true, dettagli
       * conteggi in state.heavyMismatchInfo (e in migrationInfo). */
      state.heavyMismatch = true;
      state.heavyMismatchInfo = info;
      return info;
    }
    function abortedInfo() {
      migrationInfo = {
        mode: idbMode === 'idb' ? 'indexeddb' : 'localstorage',
        migrated: false, aborted: true,
        timedOut: !!(ctx && ctx.timedOut),
        lateIgnored: !!(ctx && ctx.timedOut),
        degraded: !!(ctx && ctx.timedOut),
        counts: heavyCounts(extractHeavy(state)),
        expectedCounts: expectedHeavyCounts,
        error: 'hydrate-annullata-reset-o-import'
      };
      return migrationInfo;
    }
    function checkEpoch() {
      if (epochChanged()) {
        var err = new Error('Hydrate annullata: reset o import nel frattempo');
        err.hydrateAborted = true;
        throw err;
      }
    }
    /* Risoluzione tardiva dopo il timeout degradato: se i pesanti
     * sono cambiati da quando l'app e' stata sbloccata (aggiunte,
     * cancellazioni, modifiche), questa hydrate e' stantia e va
     * ignorata per intero: applicarla/unirla resusciterebbe record
     * cancellati o sovrascriverebbe dati piu' nuovi. Se nulla e'
     * cambiato, puo' idratare normalmente (late-applied). */
    function checkLate() {
      if (ctx && ctx.timedOut && ctx.sigAtTimeout !== null &&
          heavySignature(state) !== ctx.sigAtTimeout) {
        var err = new Error('Hydrate tardiva ignorata: dati modificati ' +
          'dopo il timeout di caricamento');
        err.hydrateLateIgnored = true;
        throw err;
      }
    }
    if (!adapter) {
      idbMode = 'unavailable';
      var noAdapterMismatch = markHeavyMismatch(heavyMismatchInfoFor(null));
      migrationInfo = { mode: 'localstorage', migrated: false,
        counts: heavyCounts(legacy),
        heavyMismatch: !!noAdapterMismatch,
        heavyMismatchInfo: noAdapterMismatch,
        error: 'indexeddb-assente' };
      return Promise.resolve(migrationInfo);
    }
    return adapter.get(IDB_HEAVY_KEY).then(function (stored) {
      checkEpoch();
      checkLate();
      /* Payload presente ma di forma ignota o versione non supportata
       * (es. scritto da una versione più nuova dell'app): NON va
       * distrutto. Niente put sopra heavy-v1, niente alleggerimento
       * di localStorage, conteggi non azzerati: si resta sul fallback
       * localStorage con i dati legacy in memoria, si segnala
       * l'errore e si copia il raw in una chiave di backup. Solo
       * stored===undefined significa "nessun dato in IndexedDB". */
      var storedValid = isPlainObject(stored) && stored.v === 1 &&
        isPlainObject(stored.data) && HEAVY_FIELDS.every(function (f) {
          return stored.data[f] === undefined || Array.isArray(stored.data[f]);
        });
      if (stored !== undefined && !storedValid) {
        idbMode = 'unavailable';
        lastError = new Error('Payload IndexedDB di forma o versione non supportata');
        var unknownMismatch = markHeavyMismatch(heavyMismatchInfoFor(null));
        migrationInfo = { mode: 'localstorage', migrated: false,
          timedOut: !!(ctx && ctx.timedOut),
          degraded: true,
          counts: heavyCounts(legacy),
          heavyMismatch: !!unknownMismatch,
          heavyMismatchInfo: unknownMismatch,
          error: 'indexeddb-formato-non-supportato' };
        var backupDone = function () { return migrationInfo; };
        try {
          /* In coda con le delete di clear(): un reset successivo
           * cancella anche questa copia, non la precede. */
          return enqueueIdbWrite(function () {
            checkEpoch();
            checkLate();
            return adapter.put(IDB_UNKNOWN_BACKUP_KEY, {
              at: Date.now(), raw: stored
            });
          }).then(backupDone, function (e) {
            return (e && e.hydrateAborted) ? abortedInfo() : backupDone();
          });
        } catch (e) {
          return migrationInfo; // backup best effort, heavy-v1 intatto
        }
      }
      var storedHeavy = storedValid ? sanitizeHeavy(stored.data) : null;
      /* Tombstone reset (audit 2026-12-19 sera): marcatore leggero
       * con sig VUOTA (e counts vuoti, se presenti) + payload
       * IndexedDB non vuoto = lo stato autorevole e' "pesanti
       * vuoti" e il payload e' una copia stantia da non
       * resuscitare. Casi reali: clear() + save dello stato
       * azzerato (app.js) con delete/put-vuoto IndexedDB non
       * completato (tab chiusa, delete fallita), cancellazione di
       * tutte le collezioni o import di backup vuoto con scrittura
       * pesanti persa: in tutti il marcatore vuoto e' stato scritto
       * DOPO la decisione di svuotare (writeNow scrive il leggero
       * prima di accodare i pesanti), quindi vince lui.
       * Perche' non perde dati in scritture perse non-clear: un
       * save con pesanti non vuoti scrive sempre un marcatore con
       * sig non vuota PRIMA della scrittura IndexedDB, quindi una
       * scrittura pesanti persa lascia sig non vuota vs payload
       * vecchio (mismatch segnalato, payload tenuto), mai sig
       * vuota. Resta un caso indistinguibile e accettato: altra
       * scheda che scrive i pesanti in IndexedDB ma il suo leggero
       * fallisce (quota) lasciando il vecchio marcatore vuoto:
       * protocollo "marcatore vince", altrimenti il reset non e'
       * mai durevole. Marcatore ASSENTE non e' tombstone: puo'
       * essere localStorage perso/corrotto con IndexedDB intatto,
       * e li' recuperare i pesanti e' la cosa giusta.
       * Counts incoerenti con la sig vuota (marcatore corrotto):
       * niente tombstone, si ricade nel mismatch ordinario. */
      var expectedCountsEmpty = !expectedHeavyCounts ||
        HEAVY_FIELDS.every(function (f) {
          return !expectedHeavyCounts[f];
        });
      var tombstone = !!expectedHeavySig &&
        expectedHeavySig === heavyMarkerSignature({}) &&
        expectedCountsEmpty && !hasLegacy &&
        !!storedHeavy && !heavyIsEmpty(storedHeavy);
      var tombstoneDeleteFailed = false;
      /* Confronto col payload IndexedDB com'e' (prima di unioni
       * legacy/late): se la scrittura pesanti era fallita per quota,
       * qui ci sono i vecchi id e il marcatore leggero ne attendeva
       * altri: partite nuove perse, da segnalare. La tombstone non
       * e' un mismatch: niente e' andato perso, era un reset. */
      var mismatchInfo = tombstone ? null : heavyMismatchInfoFor(
        storedHeavy || sanitizeHeavy({}));
      var finalHeavy;
      var migrated = false;
      if (tombstone) {
        finalHeavy = sanitizeHeavy({});
      } else if (storedHeavy && hasLegacy) {
        /* Entrambe le copie: migrazione interrotta o salvataggio
         * vecchio sopra uno nuovo. Unione, niente si perde. */
        finalHeavy = mergeHeavy(storedHeavy, legacy);
        migrated = true;
      } else if (storedHeavy) {
        finalHeavy = storedHeavy;
      } else if (hasLegacy) {
        finalHeavy = sanitizeHeavy(legacy);
        migrated = true;
      } else {
        finalHeavy = sanitizeHeavy({});
      }
      /* Si scrive solo per migrare/unire dati legacy oppure se
       * heavy-v1 era assente (stored===undefined): un payload valido
       * già presente non viene riscritto a ogni avvio. */
      var needsWrite = migrated || stored === undefined;
      var chain = Promise.resolve();
      if (migrated) {
        /* Backup pre-migrazione: copia grezza di localStorage dentro
         * IndexedDB prima di alleggerirlo. Best effort ma tentato
         * sempre; localStorage resta intatto finché la scrittura
         * pesanti non è verificata rileggendola. */
        chain = chain.then(function () {
          return enqueueIdbWrite(function () {
            checkEpoch();
            checkLate();
            var raw = null;
            try { raw = storageGet(); } catch (e) {}
            return adapter.put(IDB_BACKUP_KEY, {
              at: Date.now(), counts: heavyCounts(finalHeavy), raw: raw
            });
          }).catch(function (e) {
            if (e && e.hydrateAborted) throw e;
            /* backup best effort */
          });
        });
      }
      if (needsWrite) {
        chain = chain.then(function () {
          /* Stessa catena di delete clear()/save pesanti: se il reset
           * arriva mentre questo put è in coda, checkEpoch lo blocca;
           * se arriva dopo, la sua delete è in coda dopo il put. */
          return enqueueIdbWrite(function () {
            checkEpoch();
            checkLate();
            return adapter.put(IDB_HEAVY_KEY, {
              v: 1, savedAt: Date.now(),
              counts: heavyCounts(finalHeavy), data: finalHeavy
            });
          });
        }).then(function () {
          checkEpoch();
          checkLate();
          return adapter.get(IDB_HEAVY_KEY);
        }).then(function (verify) {
          var ok = verify && isPlainObject(verify.data) &&
            HEAVY_FIELDS.every(function (f) {
              return Array.isArray(verify.data[f]) &&
                verify.data[f].length === finalHeavy[f].length;
            });
          if (!ok) throw new Error('Verifica migrazione IndexedDB fallita');
        });
      }
      if (tombstone && typeof adapter.del === 'function') {
        /* Completa il reset rimasto a meta': via payload stantio e
         * copie di backup (come clear()). In coda sulla stessa
         * catena delle altre scritture, con checkEpoch: un
         * reset/import successivo non viene preceduto. Best
         * effort: se la delete fallisce, lo stato resta vuoto e
         * il marcatore riscritto sotto resta vuoto, quindi la
         * prossima hydrate ritenta la tombstone. Eventuali
         * aggiunte tardive in memoria (mergedLate sotto) si
         * uniscono al vuoto e la loro scrittura e' accodata dopo
         * questa delete: non vengono cancellate. */
        chain = chain.then(function () {
          return enqueueIdbWrite(function () {
            checkEpoch();
            checkLate();
            /* Tutte e tre le chiavi tentate anche se una delete
             * fallisce: un backup rimasto non deve sopravvivere
             * al reset solo perche' il payload era bloccato. */
            var delErr = null;
            function tryDel(k) {
              return adapter.del(k).catch(function (e) {
                if (!delErr) delErr = e;
              });
            }
            return tryDel(IDB_HEAVY_KEY).then(function () {
              return tryDel(IDB_BACKUP_KEY);
            }).then(function () {
              return tryDel(IDB_UNKNOWN_BACKUP_KEY);
            }).then(function () {
              if (delErr) throw delErr;
            });
          }).catch(function (e) {
            if (e && e.hydrateAborted) throw e;
            lastError = e; /* ritentata alla prossima hydrate */
            tombstoneDeleteFailed = true;
          });
        });
      }
      return chain.then(function () {
        checkEpoch();
        checkLate();
        /* Se hydrate è arrivato tardi (timeout UI) e nel frattempo
         * l'utente ha già salvato partite nuove sul fallback, unisci
         * invece di sovrascrivere: niente si perde in nessuna corsa. */
        var current = extractHeavy(state);
        var mergedLate = false;
        if (!heavyIsEmpty(current)) {
          var union = mergeHeavy(finalHeavy, current);
          /* Non solo lunghezze: una modifica a parita' di conteggio
             (mossa amico esistente, voto) deve comunque riscrivere. */
          mergedLate = heavySignature(union) !== heavySignature(finalHeavy);
          finalHeavy = union;
        }
        HEAVY_FIELDS.forEach(function (f) { state[f] = finalHeavy[f]; });
        idbMode = 'idb';
        if (ctx) ctx.applied = true;
        legacyHeavyInLs = false;
        heavyExpectedInIdb = true;
        /* Delete tombstone fallita: payload stantio ancora in
         * IndexedDB, quindi il prossimo save deve riscrivere i
         * pesanti (vuoti o con le aggiunte tardive) invece di
         * fidarsi della firma. */
        lastHeavySig = tombstoneDeleteFailed ? null
          : heavySignature(state);
        /* Solo ora localStorage può alleggerirsi: i pesanti sono
         * verificati in IndexedDB. Se questa scrittura fallisce, il
         * vecchio blob pieno resta e la prossima hydrate riunisce.
         * Anti-conflitto: se un'altra scheda ha salvato durante
         * hydrate (revisione su disco più nuova), non alleggerire
         * sopra il suo blob né accodare i nostri pesanti stantii:
         * il prossimo save verrà rifiutato e un reload riallinea.
         * Senza migrazione/unione tardiva la riscrittura è identica
         * a ciò che abbiamo letto: riusa la revisione nota, così
         * aprire una seconda scheda non invalida la prima. */
        var tabConflict = hasNewerDiskSavedAt();
        var lightWriteOk = false;
        if (tabConflict) {
          noteTabConflict('indexeddb');
        } else {
          var reuseRev = (!migrated && !mergedLate && knownSavedAt > 0)
            ? knownSavedAt : null;
          try {
            storageSet(serializeLight(state, reuseRev));
            commitSavedAt();
            lightWriteOk = true;
          } catch (e) { lastError = e; }
          if (mergedLate) queueHeavyWrite(state, true);
        }
        markHeavyMismatch(mismatchInfo);
        migrationInfo = { mode: 'indexeddb', migrated: migrated,
          timedOut: !!(ctx && ctx.timedOut),
          lateApplied: !!(ctx && ctx.timedOut),
          degraded: false,
          tombstone: tombstone,
          counts: heavyCounts(finalHeavy),
          expectedCounts: expectedHeavyCounts,
          heavyMismatch: !!mismatchInfo,
          heavyMismatchInfo: mismatchInfo, error: null };
        /* Pulizia backup differita: pre-migration-backup-v1 (raw del
         * vecchio blob pieno, anche MB) e heavy-unknown-backup-v1
         * non restano in IndexedDB per sempre, ma si cancellano
         * SOLO a un avvio successivo coerente, mai in quello che ha
         * migrato: e' la rilettura indipendente marcatore+payload
         * dopo un riavvio a provare che migrazione e alleggerimento
         * sono andati a buon fine. Condizioni, tutte necessarie:
         * niente migrazione/unione tardiva in questo avvio (i
         * pesanti in IDB sono quelli letti, non appena scritti o
         * ancora da scrivere), payload heavy-v1 valido presente,
         * sig del marcatore presente e combaciante col payload
         * (mismatchInfo null: senza sig dei blob vecchi nessuna
         * prova, si aspetta l'avvio dopo che serializeLight l'ha
         * scritta), blob leggero riscritto senza conflitto con
         * un'altra scheda, collezioni non vuote (se heavy fosse
         * stato svuotato fuori dall'app, il backup ignoto potrebbe
         * esserne l'unica copia: in dubbio si conserva). In ogni
         * altro caso i backup restano e si riprova al prossimo
         * avvio coerente. Delete su chiave assente = no-op economico
         * (un get() di controllo rileggerebbe il raw da MB a ogni
         * avvio); in coda con le delete di clear() e con checkEpoch,
         * best effort: un fallimento non sporca l'esito hydrate. */
        var backupsCoherent = !migrated && !mergedLate &&
          !tabConflict && lightWriteOk && storedValid &&
          !!expectedHeavySig && !mismatchInfo &&
          !heavyIsEmpty(finalHeavy);
        if (backupsCoherent && typeof adapter.del === 'function') {
          return enqueueIdbWrite(function () {
            checkEpoch();
            checkLate();
            return adapter.del(IDB_BACKUP_KEY).then(function () {
              return adapter.del(IDB_UNKNOWN_BACKUP_KEY);
            });
          }).then(function () { return migrationInfo; },
            function () { return migrationInfo; });
        }
        return migrationInfo;
      });
    }).catch(function (e) {
      /* Tardiva e dati cambiati dopo il timeout: ignorata e
       * segnalata, stato/storage/modo restano quelli degradati
       * (localstorage) con i dati nuovi dell'utente intatti. */
      if (e && e.hydrateLateIgnored) {
        lastError = e;
        migrationInfo = { mode: 'localstorage', migrated: false,
          timedOut: true, degraded: true, lateIgnored: true,
          counts: heavyCounts(extractHeavy(state)),
          expectedCounts: expectedHeavyCounts,
          heavyMismatch: !!state.heavyMismatch,
          error: 'hydrate-tardiva-ignorata-dati-modificati' };
        return migrationInfo;
      }
      /* Reset/import durante hydrate: abort pulito, nessun cambio di
       * modo/stato/storage da parte di questa hydrate stantia. */
      if ((e && e.hydrateAborted) || epochChanged()) return abortedInfo();
      /* IndexedDB bloccato/guasto/quota: fallback onesto. Lo stato in
       * memoria conserva i dati di load(); i save tornano al blob
       * pieno localStorage con sfratto LRU cache. */
      idbMode = 'unavailable';
      lastError = e;
      var catchMismatch = markHeavyMismatch(heavyMismatchInfoFor(null));
      migrationInfo = { mode: 'localstorage', migrated: false,
        counts: heavyCounts(legacy),
        heavyMismatch: !!catchMismatch,
        heavyMismatchInfo: catchMismatch,
        error: String((e && e.message) || e || 'indexeddb-error') };
      return migrationInfo;
    });
  }

  /* hydrate(state, opts?): wrapper con timeout store-level.
   * Contratto compatibile con app.js (che chiama hydrate(state) e
   * sblocca export/reset/import alla risoluzione): la promise si
   * risolve sempre, entro opts.timeoutMs (default 9000, 0 = nessun
   * timeout) anche se IndexedDB e' appeso, con esito degradato
   * esplicito {mode:'localstorage', timedOut:true, degraded:true,
   * error:'indexeddb-timeout', counts, expectedCounts}. Lo stato
   * resta leggibile via hydrateStatus()/migrationInfo() anche dopo:
   * 'timeout' -> 'late-applied' (nulla cambiato, dati arrivati) o
   * 'late-ignored' (dati cambiati, tardiva scartata) o 'aborted'
   * (reset/import nel frattempo). Chiamate concorrenti sullo stesso
   * stato coalescono sulla stessa promise. */
  function hydrate(state, opts) {
    if (hydrateInFlight && hydrateInFlightState === state)
      return hydrateInFlight;
    var timeoutMs = HYDRATE_TIMEOUT_MS;
    if (opts && typeof opts.timeoutMs === 'number' &&
        isFinite(opts.timeoutMs))
      timeoutMs = Math.max(0, Math.min(60000, opts.timeoutMs));
    var status = { state: 'pending', startedAt: Date.now(),
      timeoutMs: timeoutMs, timedOut: false, degraded: false,
      lateApplied: false, lateIgnored: false, error: null };
    hydrateStatus = status;
    var ctx = { timedOut: false, sigAtTimeout: null, applied: false };
    var inner;
    try {
      inner = Promise.resolve(hydrateInner(state, ctx));
    } catch (e) {
      inner = Promise.resolve({ mode: 'localstorage', migrated: false,
        degraded: true, counts: heavyCounts(extractHeavy(state)),
        expectedCounts: expectedHeavyCounts,
        error: String((e && e.message) || e || 'hydrate-error') });
    }
    var wrapper = new Promise(function (resolve) {
      var settled = false;
      var timer = null;
      function finish(info) {
        if (settled) return;
        settled = true;
        if (timer) { clearTimeout(timer); timer = null; }
        resolve(info);
      }
      if (timeoutMs > 0 && typeof setTimeout === 'function') {
        timer = setTimeout(function () {
          timer = null;
          ctx.timedOut = true;
          try { ctx.sigAtTimeout = heavySignature(state); }
          catch (e) { ctx.sigAtTimeout = null; }
          status.timedOut = true;
          if (ctx.applied && migrationInfo) {
            /* Dati gia' applicati, appeso solo un passo finale
             * (pulizia backup): esito vero, non degradato. */
            status.state = 'timeout';
            status.error = 'indexeddb-timeout';
            finish(Object.assign({}, migrationInfo,
              { timedOut: true, latePending: true }));
            return;
          }
          if (idbMode === 'unknown') idbMode = 'unavailable';
          status.state = 'timeout';
          status.degraded = true;
          status.error = 'indexeddb-timeout';
          lastError = new Error('IndexedDB non risponde: caricamento ' +
            'archivio in timeout, dati locali temporaneamente parziali');
          migrationInfo = { mode: 'localstorage', migrated: false,
            timedOut: true, degraded: true, latePending: true,
            counts: heavyCounts(extractHeavy(state)),
            expectedCounts: expectedHeavyCounts,
            heavyMismatch: !!state.heavyMismatch,
            error: 'indexeddb-timeout' };
          finish(migrationInfo);
        }, timeoutMs);
        if (timer && typeof timer.unref === 'function') timer.unref();
      }
      inner.then(function (info) {
        if (!ctx.timedOut) {
          status.state = (info && info.aborted) ? 'aborted' : 'done';
          status.degraded = !!(info && info.mode === 'localstorage');
          status.error = (info && info.error) || null;
          finish(info);
          return;
        }
        /* Settled dopo il timeout: aggiorna lo stato esposto; la
         * promise dell'app e' gia' risolta con l'esito degradato. */
        if (info && info.lateIgnored) {
          status.state = 'late-ignored';
          status.lateIgnored = true;
          status.degraded = true;
        } else if (info && info.aborted) {
          status.state = 'aborted';
          status.lateIgnored = true;
          status.degraded = true;
        } else if (info && info.mode === 'indexeddb') {
          status.state = 'late-applied';
          status.lateApplied = true;
          status.degraded = false;
        } else {
          status.state = 'late-settled-degraded';
          status.degraded = true;
        }
        status.error = (info && info.error) || status.error;
      }, function (e) {
        /* hydrateInner non rigetta per contratto: rete di sicurezza. */
        status.state = ctx.timedOut ? 'late-settled-degraded' : 'done';
        status.degraded = true;
        status.error = String((e && e.message) || e || 'hydrate-error');
        finish({ mode: 'localstorage', migrated: false, degraded: true,
          timedOut: ctx.timedOut,
          counts: heavyCounts(extractHeavy(state)),
          expectedCounts: expectedHeavyCounts, error: status.error });
      });
    });
    hydrateInFlight = wrapper;
    hydrateInFlightState = state;
    /* Coalescenza solo finche' l'inner e' davvero in corso: dopo il
     * timeout la promise e' risolta ma una seconda hydrate sullo
     * stesso stato non deve partire in parallelo alla tardiva. */
    inner.then(function () {
      if (hydrateInFlight === wrapper) {
        hydrateInFlight = null;
        hydrateInFlightState = null;
      }
    }, function () {
      if (hydrateInFlight === wrapper) {
        hydrateInFlight = null;
        hydrateInFlightState = null;
      }
    });
    return wrapper;
  }

  function isQuotaError(e) {
    return !!e && (e.name === 'QuotaExceededError' ||
      e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
  }

  /* Contatori dropped* tutti a zero: forma stabile di lastSaveInfo in
   * ogni esito (ok, errore, quota), così la UI non deve indovinare
   * quali campi esistono. */
  function noDropped() {
    return { droppedGames: 0, droppedMistakes: 0, droppedStudies: 0,
      droppedPuzzles: 0, droppedFriend: 0, droppedCache: 0,
      droppedExplorations: 0, droppedSeenReview: 0, droppedPgn: 0 };
  }

  var prunedExplorations = 0;
  /* immediate=true (save(state,true)/flush): anche i pesanti
   * IndexedDB partono subito, senza il debounce di 800 ms, cosi'
   * marcatore leggero e payload pesanti non restano disallineati
   * se la scheda chiude subito dopo un salvataggio "immediato".
   * Il debounce resta solo per i save non immediati; coalescenza
   * (ultimo stato vince sul timer) e ordine (heavyWriteChain)
   * invariati in queueHeavyWrite. */
  function writeNow(state, immediate) {
    /* Anti-conflitto multi-scheda PRIMA di qualsiasi mutazione
     * (prune cache inclusa) o scrittura leggera/pesante: se un'altra
     * scheda ha salvato dopo il nostro load/ultimo save, rifiuta e
     * lascia disco e memoria intatti. */
    if (hasNewerDiskSavedAt()) {
      noteTabConflict();
      return false;
    }
    prunedExplorations = 0;
    quotaPrunedThisSave = 0;
    /* Sfratto LRU cache oltre tetto, in entrambi i modi: allinea la
     * memoria e viene riportato in lastSaveInfo (mai silenzioso). */
    var prunedCache = pruneAnalysisCaches(state);
    if (idbMode === 'idb') {
      /* Leggeri sincroni in localStorage, pesanti async in IndexedDB
       * solo se cambiati (impronta). Un errore pesanti arriva via
       * onHeavyError/lastSaveInfo, non come crash del save. */
      var lightSaved = function (trimmedQuota, droppedSeenReview) {
        commitSavedAt(); // blob leggero scritto: revisione ora nota
        lastError = null;
        var sig = heavySignature(state);
        var heavyPending = sig !== lastHeavySig;
        if (heavyPending) queueHeavyWrite(state, !!immediate);
        lastSaveInfo = Object.assign(
          { ok: true, trimmed: prunedCache > 0 || trimmedQuota },
          noDropped(), {
            droppedCache: prunedCache,
            droppedAnalysisCaches: prunedCache,
            droppedSeenReview: droppedSeenReview || 0,
            quotaPruned: quotaPrunedThisSave,
            reason: trimmedQuota ? 'quota'
              : (prunedCache > 0 ? 'cache-lru' : null),
            storage: 'indexeddb', heavyPending: heavyPending,
            at: Date.now()
          });
        return true;
      };
      try {
        storageSet(serializeLight(state));
        return lightSaved(false, 0);
      } catch (e) {
        if (!isQuotaError(e)) {
          lastError = e;
          lastSaveInfo = Object.assign({ ok: false, trimmed: false },
            noDropped(), { reason: 'error',
              storage: 'indexeddb', at: Date.now() });
          return false;
        }
        /* Quota localStorage anche col blob leggero: prima via la
         * copia corrotta (può occupare MB e restare per sempre),
         * poi trim progressivo di seen (rigenerabile) e review.
         * Memoria allineata a ciò che finisce su disco; se anche
         * l'ultimo tentativo fallisce, seen/review in memoria
         * vengono ripristinati (niente perdita silenziosa). */
        try { storageRemove(CORRUPT_KEY); } catch (e0) {}
        /* La copia grezza non c'è più: il flag non deve dire il
         * contrario (null = nessuna corruzione rilevata, resta). */
        if (corruptCopyFlag !== null) corruptCopyFlag = false;
        try {
          storageSet(serializeLight(state));
          return lightSaved(true, 0);
        } catch (e1) {
          if (!isQuotaError(e1)) e = e1;
        }
        /* Hook quota registrato (prune cc-review-*): prima di
         * tagliare seen/review. Default no-op: nessun cambio. */
        quotaPrunedThisSave = runQuotaPruneHook('localstorage');
        if (quotaPrunedThisSave > 0) {
          try {
            storageSet(serializeLight(state));
            return lightSaved(true, 0);
          } catch (e1b) {
            if (!isQuotaError(e1b)) e = e1b;
          }
        }
        var puzzles = isPlainObject(state.puzzles) ? state.puzzles : null;
        var savedSeen = puzzles ? puzzles.seen : undefined;
        var savedReview = puzzles ? puzzles.review : undefined;
        var droppedSeenReview = 0;
        var stages = ['seen', 'review'];
        for (var si = 0; si < stages.length && puzzles; si++) {
          if (stages[si] === 'seen' && isPlainObject(puzzles.seen)) {
            droppedSeenReview += Object.keys(puzzles.seen).length;
            puzzles.seen = {};
          } else if (stages[si] === 'review' && Array.isArray(puzzles.review)) {
            droppedSeenReview += puzzles.review.length;
            puzzles.review = [];
          } else {
            continue;
          }
          try {
            storageSet(serializeLight(state));
            return lightSaved(true, droppedSeenReview);
          } catch (e2) {
            e = e2;
            if (!isQuotaError(e2)) break;
          }
        }
        if (puzzles) {
          puzzles.seen = savedSeen;
          puzzles.review = savedReview;
        }
        lastError = e;
        /* Anche se il blob leggero non entra in localStorage, i
           pesanti vanno comunque in IndexedDB: li' spazio c'e'. */
        if (heavySignature(state) !== lastHeavySig)
          queueHeavyWrite(state, !!immediate);
        lastSaveInfo = Object.assign({ ok: false, trimmed: true },
          noDropped(), { reason: isQuotaError(e) ? 'quota' : 'error',
            storage: 'indexeddb', at: Date.now() });
        return false;
      }
    }
    try {
      var payload = serialize(state);
      if (payload.length > LS_SOFT_LIMIT_CHARS) {
        /* Fallback senza IndexedDB: sfratta le cache più vecchie
         * finché il blob rientra, invece di perdere partite in quota. */
        var stripped = 0;
        var cachedGames = (state.games || []).filter(function (g) {
          return g && g.analysisCache;
        }).sort(function (a, b) {
          return num(a.analysisCache.at, 0) - num(b.analysisCache.at, 0);
        });
        for (var ci = 0; ci < cachedGames.length &&
             payload.length > LS_SOFT_LIMIT_CHARS; ci++) {
          delete cachedGames[ci].analysisCache;
          stripped++;
          if (ci % 10 === 9 || ci === cachedGames.length - 1) {
            payload = serialize(state);
          }
        }
        if (stripped) payload = serialize(state);
        prunedCache += stripped;
        if (payload.length > LS_SOFT_LIMIT_CHARS) {
          var explGames = (state.games || []).filter(function (g) {
            return g && g.exploration;
          }).sort(function (a, b) {
            return num(a.exploration.updatedAt, 0) -
              num(b.exploration.updatedAt, 0);
          });
          var strippedExpl = 0;
          for (var ei = 0; ei < explGames.length &&
               payload.length > LS_SOFT_LIMIT_CHARS; ei++) {
            delete explGames[ei].exploration;
            strippedExpl++;
            if (ei % 10 === 9 || ei === explGames.length - 1)
              payload = serialize(state);
          }
          if (strippedExpl) {
            payload = serialize(state);
            prunedExplorations = strippedExpl;
          }
        }
      }
      storageSet(payload);
      commitSavedAt();
      lastError = null;
      lastSaveInfo = Object.assign(
        { ok: true, trimmed: prunedCache > 0 }, noDropped(), {
          droppedCache: prunedCache,
          droppedAnalysisCaches: prunedCache,
          droppedExplorations: prunedExplorations,
          quotaPruned: quotaPrunedThisSave,
          reason: prunedCache > 0 ? 'cache-lru'
            : (prunedExplorations > 0 ? 'quota' : null),
          storage: 'localstorage', at: Date.now()
        });
      return true;
    } catch (e) {
      lastError = e;
      if (!isQuotaError(e)) {
        lastSaveInfo = Object.assign({ ok: false, trimmed: false },
          noDropped(), { reason: 'error', at: Date.now() });
        return false;
      }
      /* Quota piena: riprova con copie via via più alleggerite. Se una
       * copia tagliata viene persistita, lo stato in memoria viene
       * alleggerito allo stesso modo (niente divergenza disco/memoria) e
       * lastSaveInfo segnala trimmed + quanti record sono caduti, così
       * la UI può avvisare l'utente. */
      /* Ordine sacrifici: cache rigenerabili -> PGN ricostruibili
         da movesUci (conteggi pieni) -> riduzione conteggi. */
      var attempts = [
        { games: 500, mistakes: 1000, seen: true, review: true, studies: 100, personalPuzzles: 500, friendGames: 50, stripCache: true },
        { games: 500, mistakes: 1000, seen: true, review: true, studies: 100, personalPuzzles: 500, friendGames: 50, stripCache: true, stripPgn: true },
        { games: 50, mistakes: 200, seen: false, review: true, studies: 20, personalPuzzles: 100, friendGames: 20, stripPgn: true },
        { games: 10, mistakes: 50, seen: false, review: false, studies: 5, personalPuzzles: 20, friendGames: 5, stripPgn: true },
        { games: 0, mistakes: 0, seen: false, review: false, studies: 0, personalPuzzles: 0, friendGames: 0 }
      ];
      for (var i = 0; i < attempts.length; i++) {
        /* Hook quota registrato (prune cc-review-*): dopo gli
         * sfratti rigenerabili a conteggi pieni (cache/PGN, primi
         * due tentativi), prima della riduzione dei conteggi: un
         * tentativo col blob pieno se libera spazio. Default
         * no-op: nessun cambio di comportamento. */
        if (i === 2) {
          quotaPrunedThisSave = runQuotaPruneHook('localstorage');
          if (quotaPrunedThisSave > 0) {
            try {
              storageSet(serialize(state));
              commitSavedAt();
              lastError = null;
              lastSaveInfo = Object.assign(
                { ok: true, trimmed: prunedCache > 0 }, noDropped(), {
                  droppedCache: prunedCache,
                  droppedAnalysisCaches: prunedCache,
                  droppedExplorations: prunedExplorations,
                  quotaPruned: quotaPrunedThisSave,
                  reason: 'quota', storage: 'localstorage',
                  at: Date.now()
                });
              return true;
            } catch (eHook) {
              lastError = eHook;
              if (!isQuotaError(eHook)) break;
            }
          }
        }
        var a = attempts[i];
        try {
          var trimmed = clone(state);
          /* Contatori calcolati PRIMA del taglio, sulle lunghezze
           * originali: è ciò che l'utente perde davvero. */
          var dropped = noDropped();
          function countDropped(arr, cap) {
            return Array.isArray(arr) ? Math.max(0, arr.length - cap) : 0;
          }
          dropped.droppedGames = countDropped(trimmed.games, a.games);
          dropped.droppedMistakes = countDropped(trimmed.mistakes, a.mistakes);
          dropped.droppedStudies = countDropped(trimmed.studies, a.studies);
          dropped.droppedPuzzles =
            countDropped(trimmed.personalPuzzles, a.personalPuzzles);
          dropped.droppedFriend =
            countDropped(trimmed.friendGames, a.friendGames);
          if (a.stripCache !== false && Array.isArray(trimmed.games)) {
            /* Anche le cache delle partite che cadono intere sono
             * perse: contale tutte, non solo quelle stripate. */
            dropped.droppedCache = trimmed.games.filter(function (g) {
              return g && g.analysisCache;
            }).length;
          }
          if (trimmed.puzzles && isPlainObject(trimmed.puzzles)) {
            if (!a.seen && isPlainObject(trimmed.puzzles.seen)) {
              dropped.droppedSeenReview +=
                Object.keys(trimmed.puzzles.seen).length;
            }
            if (!a.review && Array.isArray(trimmed.puzzles.review)) {
              dropped.droppedSeenReview += trimmed.puzzles.review.length;
            }
          }
          /* Tieni i record piu' recenti per tempo, non la coda
             posizionale: friendGames sono ordinate decrescenti e
             slice(-cap) teneva le piu' vecchie scartando le attive. */
          function keepRecent(arr, field, cap) {
            if (cap === 0) return [];
            if (arr.length <= cap) return arr;
            return arr.slice().sort(function (x, y) {
              return heavyRecordTime(field, y) - heavyRecordTime(field, x);
            }).slice(0, cap);
          }
          if (Array.isArray(trimmed.games)) {
            trimmed.games = keepRecent(trimmed.games, 'games', a.games);
          }
          if (Array.isArray(trimmed.mistakes)) {
            trimmed.mistakes = keepRecent(trimmed.mistakes, 'mistakes', a.mistakes);
          }
          if (trimmed.puzzles && isPlainObject(trimmed.puzzles)) {
            if (!a.seen) trimmed.puzzles.seen = {};
            if (!a.review) trimmed.puzzles.review = [];
          }
          if (Array.isArray(trimmed.studies)) {
            trimmed.studies = keepRecent(trimmed.studies, 'studies', a.studies);
          }
          if (Array.isArray(trimmed.personalPuzzles)) {
            trimmed.personalPuzzles =
              keepRecent(trimmed.personalPuzzles, 'personalPuzzles', a.personalPuzzles);
          }
          if (a.stripCache !== false && Array.isArray(trimmed.games)) {
            dropped.droppedExplorations = trimmed.games.filter(function (g) {
              return g && g.exploration;
            }).length;
            trimmed.games = trimmed.games.map(function (g) {
              if (g && (g.analysisCache || g.exploration)) {
                var c2 = clone(g);
                delete c2.analysisCache;
                delete c2.exploration;
                return c2;
              }
              return g;
            });
          }
          if (Array.isArray(trimmed.friendGames)) {
            trimmed.friendGames =
              keepRecent(trimmed.friendGames, 'friendGames', a.friendGames);
          }
          if (a.stripPgn) {
            /* Solo record con movesUci: il solo-PGN resta intatto.
               trimmed e' un clone: la memoria si allinea sotto solo
               se questo tentativo viene persistito. */
            dropped.droppedPgn = stripRedundantPgn(trimmed);
          }
          storageSet(serialize(trimmed));
          commitSavedAt();
          // Allinea la memoria a ciò che è davvero su disco.
          if (Array.isArray(state.games)) state.games = trimmed.games;
          if (Array.isArray(state.mistakes)) state.mistakes = trimmed.mistakes;
          if (Array.isArray(state.studies)) state.studies = trimmed.studies;
          if (Array.isArray(state.personalPuzzles)) {
            state.personalPuzzles = trimmed.personalPuzzles;
          }
          if (Array.isArray(state.friendGames)) {
            state.friendGames = trimmed.friendGames;
          }
          if (state.puzzles && isPlainObject(state.puzzles)) {
            if (!a.seen) state.puzzles.seen = {};
            if (!a.review) state.puzzles.review = [];
          }
          lastError = e;
          lastSaveInfo = Object.assign({ ok: true, trimmed: true },
            dropped, {
              /* Alias storico: la UI esistente legge questo nome. */
              droppedAnalysisCaches: dropped.droppedCache,
              quotaPruned: quotaPrunedThisSave,
              reason: 'quota', at: Date.now()
            });
          return true;
        } catch (e2) {
          lastError = e2;
          if (!isQuotaError(e2)) break;
        }
      }
      /* Nessun taglio è riuscito a persistere: contatori a zero,
       * niente è stato salvato (e la memoria non è stata toccata). */
      lastSaveInfo = Object.assign({ ok: false, trimmed: true },
        noDropped(), { reason: 'quota',
          quotaPruned: quotaPrunedThisSave, at: Date.now() });
      return false;
    }
  }

  /* save(state) debounced; save(state, true) immediato. Ritorna bool:
   * con debounce true = salvataggio accodato; flush() lo forza. */
  function save(state, immediate) {
    if (!isPlainObject(state)) return false;
    if (immediate) {
      if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
      pendingState = null;
      return writeNow(state, true);
    }
    pendingState = state;
    if (pendingTimer) clearTimeout(pendingTimer);
    if (typeof setTimeout === 'function') {
      pendingTimer = setTimeout(function () {
        pendingTimer = null;
        var s = pendingState;
        pendingState = null;
        if (s) writeNow(s, false);
      }, DEBOUNCE_MS);
      // In Node non tenere vivo il processo per un salvataggio pendente.
      if (pendingTimer && typeof pendingTimer.unref === 'function') pendingTimer.unref();
    } else {
      return writeNow(state, false);
    }
    return true;
  }

  /* flush() forza un save pendente (pagehide/chiusura): immediato
   * anche per i pesanti, come save(state, true). */
  function flush() {
    if (!pendingState) return true;
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    var s = pendingState;
    pendingState = null;
    return writeNow(s, true);
  }

  function clear() {
    storeEpoch++; // invalida una hydrate() ancora pendente
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    pendingState = null;
    heavyPendingState = null;
    heavyQueuedJob = null;
    if (heavyQueueTimer) { clearTimeout(heavyQueueTimer); heavyQueueTimer = null; }
    try {
      storageRemove();
      storageRemove(CORRUPT_KEY); // azzeramento esplicito: via anche il backup corrotto
      /* Probe di detectStorage: se un crash l'ha lasciata tra set e
       * remove, non deve restare per sempre dopo un azzera-tutto. */
      try { storageRemove(KEY + '__probe__'); } catch (e) {}
      /* Backend volatile (niente localStorage): le chiavi ausiliarie
       * vivono in memoryStore e il ramo backend qui sotto non le
       * vede; azzera tutto = tutto anche li'. */
      if (!backend) {
        Object.keys(memoryStore).forEach(function (k) {
          if (k.indexOf('cc-review-') === 0 ||
              k === 'scacchi-coach-live-name' ||
              k === 'scacchi-coach-live-guest-id') delete memoryStore[k];
        });
      }
      /* Azzera tutto = tutto: note/varianti revisione (cc-review-*) e
         nome live non devono sopravvivere al reset. */
      try {
        if (backend) {
          var extraKeys = [];
          for (var ki = 0; ki < backend.length; ki++) {
            var kk = backend.key(ki);
            if (kk && (kk.indexOf('cc-review-') === 0 ||
                kk === 'scacchi-coach-live-name' ||
                kk === 'scacchi-coach-live-guest-id')) extraKeys.push(kk);
          }
          extraKeys.forEach(function (k) { backend.removeItem(k); });
        }
      } catch (e) { /* best effort */ }
      /* ID ospite live per-stanza in sessionStorage (cc-live-guest-*):
       * azzera tutto = via anche quelli, altrimenti il reset conserva
       * l'identità guest nelle stanze già aperte in questa sessione. */
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage) {
          var guestKeys = [];
          for (var gi = 0; gi < sessionStorage.length; gi++) {
            var gk = sessionStorage.key(gi);
            if (gk && gk.indexOf('cc-live-guest-') === 0) guestKeys.push(gk);
          }
          guestKeys.forEach(function (k) { sessionStorage.removeItem(k); });
        }
      } catch (e) { /* sessionStorage negato: best effort */ }
      recoveredFlag = false;
      corruptCopyFlag = null;
      /* Reset esplicito: disco vuoto = revisione nota 0. Se un'altra
       * scheda scrive dopo il clear, il prossimo save la rileva come
       * più nuova e non la sovrascrive in silenzio. */
      knownSavedAt = 0;
      lastSaveInfo = null;
      lastHeavySig = null;
      expectedHeavyCounts = null;
      expectedHeavySig = null;
      /* Azzeramento esplicito dell'utente: via anche pesanti e backup
       * pre-migrazione da IndexedDB (async, best effort con catena). */
      var adapter = getIdbAdapter();
      if (adapter) {
        heavyWriteChain = heavyWriteChain.then(function () {
          return adapter.del(IDB_HEAVY_KEY);
        }).then(function () {
          return adapter.del(IDB_BACKUP_KEY);
        }).then(function () {
          /* Anche la copia raw sconosciuta: azzera tutto = tutto. */
          return adapter.del(IDB_UNKNOWN_BACKUP_KEY);
        }).catch(function (e) { lastError = e; });
      }
      return true;
    } catch (e) { lastError = e; return false; }
  }

  /* ---------------- backup export / import ---------------- */

  function exportBackup(state) {
    var copy = sanitize(isPlainObject(state) ? state : defaultState());
    delete copy.recovered;
    /* Strip dei PGN ridondanti sulla COPIA sanitizzata (stato vivo
     * intatto), come lo stadio quota in writeHeavyNow: senza, 500
     * partite + 100 studi con PGN da 200KB l'uno esportavano ben
     * oltre il cap import di 32MB e il backup non era reimportabile.
     * importBackup NON rigenera il campo pgn: conserva movesUci e
     * pgn:''; il PGN si ricostruisce on-demand in app.js
     * (chessFromGame/pgnOfGame da movesUci+startFen, header da
     * white/black/result/date). Il viewer studi usa solo
     * movesUci/startFen/titolo, mai il pgn: anche li' e' ridondante.
     * Perdita dichiarata: commenti, varianti, NAG e header extra
     * (es. ErrorThemes, clock) dei record con movesUci; i record
     * solo-PGN restano integrali. Prima del taglio si salvano nella
     * copia gli header FEN/White/Black se i campi separati mancano
     * (la FEN in header e' l'unica copia della posizione iniziale
     * quando startFen/fromFenStart sono assenti). */
    stripRedundantPgn(copy, function (field, r) {
      function header(name) {
        var m = String(r.pgn).match(
          new RegExp('(?:^|\\s)\\[' + name + '\\s+"([^"]+)"\\]'));
        return m ? m[1] : null;
      }
      if (!r.startFen && !r.fromFenStart) {
        var fen = cleanFen(header('FEN') || '');
        if (fen) r.startFen = fen;
      }
      ['white', 'black'].forEach(function (k) {
        if (r[k]) return;
        var v = (header(k === 'white' ? 'White' : 'Black') || '')
          .replace(/[<>"\[\]\\]/g, '').trim()
          .slice(0, field === 'studies' ? 120 : 60);
        if (v && v !== '?') r[k] = v;
      });
    });
    /* JSON compatto (audit 2026-12-19 sera): il pretty-print
     * gonfiava del ~30-40% un backup gia' vicino al cap import
     * 32MB, rendendolo non reimportabile; app.js comunque
     * riparsa e ristringe compatto prima del download.
     * Oltre ~30MB (margine per l'aux che app.js aggiunge dopo):
     * strip PROGRESSIVO delle cache analisi sulla copia, dalle
     * piu' vecchie (LRU come pruneAnalysisCaches), finche' si
     * rientra: le cache sono rigenerabili rianalizzando, i voti
     * (grade/gradeW/gradeB, campi separati) restano sempre.
     * Contratto invariato (ritorna la stringa JSON; app.js la
     * riparsa, strippa le cache residue contandole, aggiunge
     * aux): l'esito va in wrapper.exportInfo, campo extra che
     * importBackup ignora (retrocompatibile anche con versioni
     * vecchie) e che app.js conserva nel file scaricato.
     * overImportCap=true segnala che anche senza cache il file
     * supera il cap e NON sara' reimportabile. */
    var wrapper = {
      app: 'scacchi-coach',
      version: VERSION,
      exportedAt: new Date().toISOString(),
      state: copy
    };
    var json = JSON.stringify(wrapper);
    var EXPORT_SOFT_LIMIT = 30 * 1024 * 1024;
    if (json.length > EXPORT_SOFT_LIMIT) {
      var candidates = copy.games.filter(function (g) {
        return g && g.analysisCache;
      }).sort(function (a, b) {
        return num(a.analysisCache.at, 0) - num(b.analysisCache.at, 0);
      });
      var strippedCaches = 0;
      /* Stima esatta del risparmio: analysisCache:<json> diventa
       * analysisCache:null, quindi si risparmia len(json)-4 a
       * cache; niente ristringere decine di MB a ogni taglio.
       * Riserva per exportInfo incluso nel conto finale. */
      var estimated = json.length + 128;
      for (var ci = 0; ci < candidates.length &&
           estimated > EXPORT_SOFT_LIMIT; ci++) {
        estimated -= JSON.stringify(candidates[ci].analysisCache).length - 4;
        candidates[ci].analysisCache = null;
        strippedCaches++;
      }
      wrapper.exportInfo = {
        strippedAnalysisCaches: strippedCaches,
        overImportCap: estimated > MAX_IMPORT_CHARS
      };
      json = JSON.stringify(wrapper);
      /* La stima e' esatta a meno di exportInfo (riservato sopra):
       * allinea il segnale alla lunghezza reale (il cambio
       * true/false sposta 1 char: margine 16 evita oscillazioni
       * esattamente sul cap, dove si resta conservativi). */
      if (json.length > MAX_IMPORT_CHARS &&
          !wrapper.exportInfo.overImportCap) {
        wrapper.exportInfo.overImportCap = true;
        json = JSON.stringify(wrapper);
      } else if (json.length <= MAX_IMPORT_CHARS - 16 &&
          wrapper.exportInfo.overImportCap) {
        wrapper.exportInfo.overImportCap = false;
        json = JSON.stringify(wrapper);
      }
    }
    return json;
  }

  function checkObjectField(obj, field) {
    if (obj[field] !== undefined && !isPlainObject(obj[field])) {
      throw new Error('Backup non valido: il campo "' + field + '" deve essere un oggetto.');
    }
  }

  function checkArrayField(obj, field) {
    if (obj[field] !== undefined && !Array.isArray(obj[field])) {
      throw new Error('Backup non valido: il campo "' + field + '" deve essere una lista.');
    }
  }

  /* Ritorna il nuovo stato validato; NON tocca storage né lo stato corrente.
   * In caso di problemi lancia Error con messaggio in italiano.
   * opts.preview === true: parse/validazione/conteggi PURI, zero effetti
   * collaterali interni (epoch, firme pesanti, revisione nota): serve a
   * mostrare i conteggi prima della conferma; se l'utente annulla,
   * l'anti-conflitto multi-scheda resta armato com'era. Senza opts (o
   * con opts.commit) è il commit: applica gli effetti collaterali qui
   * sotto, come sempre. */
  function importBackup(json, opts) {
    var preview = !!(opts && opts.preview === true);
    if (typeof json !== 'string' || !json.trim()) {
      throw new Error('Backup vuoto: incolla o seleziona un file di backup valido.');
    }
    if (json.length > MAX_IMPORT_CHARS) {
      throw new Error('Backup troppo grande: il file supera la dimensione massima importabile.');
    }
    var parsed;
    try {
      parsed = JSON.parse(json);
    } catch (e) {
      throw new Error('Backup illeggibile: il file non contiene JSON valido.');
    }
    if (!isPlainObject(parsed)) {
      throw new Error('Backup non valido: il contenuto deve essere un oggetto JSON.');
    }
    // Formato con wrapper {app, version, state} oppure stato "nudo".
    // Un wrapper con state non-oggetto (es. [] da file troncato/sbagliato)
    // va RIFIUTATO: prima veniva ignorato e il ripristino azzerava i dati.
    var raw = parsed;
    if ('state' in parsed) {
      if (!isPlainObject(parsed.state)) {
        throw new Error('Il campo "state" è danneggiato o vuoto, ripristino rifiutato per non perdere i dati attuali.');
      }
      if (parsed.app !== undefined && parsed.app !== 'scacchi-coach') {
        throw new Error('Questo backup non sembra di Scacchi Coach.');
      }
      raw = parsed.state;
    }
    /* Valida ENTRAMBE le versioni: wrapper e state interno. Prima
     * parsed.version vinceva e un wrapper v1 con state.version 999
     * (formato futuro) veniva importato come se fosse v1. */
    var versions = [];
    if (raw !== parsed && parsed.version !== undefined)
      versions.push(parsed.version);
    if (raw.version !== undefined) versions.push(raw.version);
    if (!versions.length) {
      throw new Error('Backup non valido: manca il numero di versione.');
    }
    for (var vi = 0; vi < versions.length; vi++) {
      var vNum = versions[vi];
      if (typeof vNum !== 'number' || !isFinite(vNum)) {
        throw new Error('Backup non valido: numero di versione non valido.');
      }
      if (vNum > VERSION) {
        throw new Error('Backup di una versione più recente dell\'app (v' + vNum +
          '): aggiorna Scacchi Coach prima di importarlo.');
      }
      if (vNum < 1) {
        throw new Error('Backup non valido: versione ' + vNum + ' non riconosciuta.');
      }
    }
    if (versions.length > 1 && versions[0] !== versions[1]) {
      throw new Error('Backup non valido: versioni incoerenti tra wrapper (v' +
        versions[0] + ') e stato (v' + versions[1] + '), ripristino rifiutato.');
    }
    ['settings', 'profile', 'puzzles', 'openings', 'endgames', 'stats', 'studyProgress', 'botLadder']
      .forEach(function (f) { checkObjectField(raw, f); });
    ['games', 'mistakes', 'studies', 'personalPuzzles', 'friendGames']
      .forEach(function (f) { checkArrayField(raw, f); });
    /* Deve esserci almeno una sezione dati vera: {"version":1} da solo (file
     * troncato/sbagliato) non è un backup e non deve azzerare nulla.
     * Un backup vecchio/parziale con anche una sola sezione resta valido. */
    var knownSections = ['settings', 'profile', 'games', 'puzzles',
      'openings', 'endgames', 'mistakes', 'stats', 'currentGame',
      'studyProgress', 'studies', 'personalPuzzles', 'friendGames', 'botLadder'];
    var hasData = knownSections.some(function (f) {
      return raw[f] !== undefined && raw[f] !== null;
    });
    if (!hasData) {
      throw new Error('Nessuna sezione dati (settings/profile/games) presente, ripristino rifiutato per non perdere i dati attuali.');
    }
    if (raw.currentGame !== undefined && raw.currentGame !== null &&
        !isPlainObject(raw.currentGame)) {
      throw new Error('Backup non valido: il campo "currentGame" è danneggiato.');
    }
    /* Record singoli danneggiati/invalidi non bloccano l'import:
     * sanitize li scarta e applica i cap (500 partite, 1000 errori,
     * tenendo i più recenti). */
    var state = sanitize(raw);
    state.recovered = false;
    /* Backup ostile con centinaia di cache analisi: applica subito
     * tetti conteggio/byte LRU, senza aspettare il primo save (che
     * intanto terrebbe tutto in memoria e nel blob leggero/IDB). */
    pruneAnalysisCaches(state);
    if (preview) return state;
    /* Restore in arrivo: invalida una hydrate() ancora pendente, che
     * altrimenti riscriverebbe i vecchi pesanti sopra il backup appena
     * ripristinato (l'app sostituisce lo stato e salva subito dopo).
     * Solo a import riuscito: un file rifiutato non tocca nulla. */
    storeEpoch++;
    expectedHeavyCounts = null;
    expectedHeavySig = null;
    /* Come clear(): senza azzerare lastHeavySig, un backup con firma
     * pesanti uguale allo stato corrente (differisce solo in campi
     * fuori firma: contenuto cache/esplorazione) non veniva mai
     * riscritto in IndexedDB e al reload hydrate riportava i vecchi
     * pesanti: restore parzialmente revertito in silenzio. */
    lastHeavySig = null;
    /* Restore esplicito: allinea la revisione nota a quella su disco
     * ora, così il save post-import sovrascrive il blob corrente ma
     * un salvataggio di un'altra scheda DOPO l'import viene ancora
     * rilevato come conflitto invece di essere cancellato. */
    var diskRev = diskSavedAt();
    knownSavedAt = diskRev === null ? 0 : diskRev;
    return state;
  }

  /* ---------------- partite ---------------- */

  function addGame(state, game) {
    if (!isPlainObject(state) || !isPlainObject(game)) return null;
    if (!Array.isArray(state.games)) state.games = [];
    var g = sanitizeGame(game);
    if (!g) return null;

    var existing = -1;
    for (var i = 0; i < state.games.length; i++) {
      if (state.games[i] && state.games[i].id === g.id) { existing = i; break; }
    }
    if (existing >= 0) {
      state.games[existing] = g; // aggiornamento: statistiche non raddoppiate
      return g;
    }
    state.games.push(g);
    if (state.games.length > MAX_GAMES) {
      /* Sfratta le piu' vecchie per data, non per posizione: importare
         una partita vecchia non deve cancellarne una recente. */
      state.games.sort(function (a,b){ return heavyRecordTime('games',a)-heavyRecordTime('games',b); });
      state.games = state.games.slice(-MAX_GAMES);
    }
    if (!isPlainObject(state.stats)) state.stats = defaultState().stats;
    state.stats.gamesPlayed = num(state.stats.gamesPlayed, 0) + 1;
    if (g.result === '1/2-1/2') {
      state.stats.draws = num(state.stats.draws, 0) + 1;
    } else if (g.result === '1-0' || g.result === '0-1') {
      var playerWon = (g.result === '1-0' && g.playerColor !== 'b') ||
                      (g.result === '0-1' && g.playerColor === 'b');
      if (playerWon) state.stats.wins = num(state.stats.wins, 0) + 1;
      else state.stats.losses = num(state.stats.losses, 0) + 1;
    }
    if (isPlainObject(g.grade) && typeof g.grade.accuracy === 'number') {
      state.stats.accuracySum = num(state.stats.accuracySum, 0) + g.grade.accuracy;
      state.stats.accuracyCount = num(state.stats.accuracyCount, 0) + 1;
    }
    return g;
  }

  /* ---------------- errori e ripasso dilazionato ---------------- */

  function scheduleReview(mistake, success, now) {
    if (!isPlainObject(mistake)) return mistake;
    var t = num(now, Date.now());
    if (success) {
      var current = num(mistake.intervalDays, 0);
      var next = INTERVALS[INTERVALS.length - 1];
      for (var i = 0; i < INTERVALS.length; i++) {
        if (INTERVALS[i] > current) { next = INTERVALS[i]; break; }
      }
      mistake.intervalDays = next;
      mistake.reps = num(mistake.reps, 0) + 1;
    } else {
      mistake.intervalDays = INTERVALS[0];
      mistake.reps = 0;
      mistake.lapses = num(mistake.lapses, 0) + 1;
    }
    mistake.due = t + mistake.intervalDays * DAY;
    mistake.lastReviewedAt = t;
    return mistake;
  }

  function addMistake(state, mistake) {
    if (!isPlainObject(state) || !isPlainObject(mistake)) return null;
    var clean = sanitizeMistake(mistake);
    if (!clean) return null; // fen/playedUci/bestUci devono essere validi
    if (!Array.isArray(state.mistakes)) state.mistakes = [];
    var now = Date.now();

    for (var i = 0; i < state.mistakes.length; i++) {
      var m = state.mistakes[i];
      if (m && m.fen === clean.fen && (m.playedUci || null) === clean.playedUci) {
        /* Stesso errore già noto (tipico: re-analisi della stessa partita).
         * Aggiorna occorrenze e spiegazione, ma NON resettare la
         * ripetizione dilazionata se l'utente lo ha già ripassato
         * (reps > 0): interval/due/reps restano quelli guadagnati.
         * Reset solo se non è mai stato risolto (reps = 0) oppure se
         * l'ultimo ripasso riuscito è molto vecchio (>180 giorni) e
         * la scadenza è già passata da tempo. */
        ['bestUci', 'sanPlayed', 'sanBest', 'theme', 'explanation'].forEach(function (f) {
          if (clean[f] !== undefined && clean[f] !== null) m[f] = clean[f];
        });
        var reps = clampInt(m.reps, 0, 10000, 0);
        var lastReview = num(m.lastReviewedAt, num(m.createdAt, now));
        var staleSolved = reps > 0 && (now - lastReview) > 180 * DAY &&
          num(m.due, now) <= now;
        if (reps === 0 || staleSolved) {
          m.intervalDays = INTERVALS[0];
          m.due = now + INTERVALS[0] * DAY;
          if (staleSolved) m.reps = 0;
        }
        m.lastSeenAt = now;
        m.occurrences = num(m.occurrences, 1) + 1;
        return m;
      }
    }

    var fresh = clean;
    fresh.occurrences = 1;
    state.mistakes.push(fresh);
    if (state.mistakes.length > MAX_MISTAKES) {
      state.mistakes.sort(function (a,b){ return heavyRecordTime('mistakes',a)-heavyRecordTime('mistakes',b); });
      state.mistakes = state.mistakes.slice(-MAX_MISTAKES);
    }
    return fresh;
  }

  function dueMistakes(state, now) {
    if (!isPlainObject(state) || !Array.isArray(state.mistakes)) return [];
    var t = num(now, Date.now());
    return state.mistakes
      .filter(function (m) { return m && num(m.due, 0) <= t; })
      .sort(function (a, b) { return num(a.due, 0) - num(b.due, 0); });
  }

  /* Niente recordPuzzle qui: era codice morto (nessun chiamante in
   * app.js/test) con formula divergente da updatePuzzleRating di
   * app.js (indizi/errori, clamp 3200, niente themeRatings): la
   * fonte unica del rating puzzle resta app.js. */

  /* ---------------- API pubblica ---------------- */

  root.CC = root.CC || {};
  root.CC.store = {
    KEY: KEY,
    VERSION: VERSION,
    INTERVALS: INTERVALS.slice(),
    load: load,
    /* Idratazione/migrazione IndexedDB all'avvio (Promise, mai reject). */
    hydrate: hydrate,
    flushHeavy: flushHeavy,
    storageMode: function () {
      return idbMode === 'idb' ? 'indexeddb'
        : idbMode === 'unavailable' ? 'localstorage' : 'unknown';
    },
    migrationInfo: function () {
      return migrationInfo ? clone(migrationInfo) : null;
    },
    onHeavyError: function (fn) {
      heavyErrorHandler = (typeof fn === 'function') ? fn : null;
    },
    /* Stato hydrate leggibile anche dopo un timeout degradato:
     * {state:'pending'|'done'|'timeout'|'late-applied'|
     * 'late-ignored'|'late-settled-degraded'|'aborted', timedOut,
     * degraded, lateApplied, lateIgnored, error, timeoutMs} o null
     * se hydrate non e' mai partita. */
    hydrateStatus: function () {
      return hydrateStatus ? clone(hydrateStatus) : null;
    },
    /* Hook quota: fn({storage, reason:'quota', pruneReviewKeys})
     * sincrono, ritorna quante chiavi ha liberato (o true). Chiamato
     * su quota piena prima di ridurre record/fallire. null = rimuovi
     * (default no-op sicuro). */
    onQuotaPrune: function (fn) {
      quotaPruneHandler = (typeof fn === 'function') ? fn : null;
    },
    /* Rimuove le chiavi cc-review-* da localStorage (helper per
     * l'hook quota; mai chiamato di default). Ritorna il conteggio. */
    pruneReviewKeys: pruneReviewKeys,
    save: save,
    flush: flush,
    clear: clear,
    defaultState: defaultState,
    exportBackup: exportBackup,
    importBackup: importBackup,
    addGame: addGame,
    addMistake: addMistake,
    scheduleReview: scheduleReview,
    dueMistakes: dueMistakes,
    lastError: function () { return lastError; },
    /* {ok, trimmed, droppedGames, droppedMistakes, droppedStudies,
     * droppedPuzzles, droppedFriend, droppedCache, droppedSeenReview,
     * reason, at} o null se non è ancora stato salvato nulla: la UI
     * avvisa se trimmed/!ok, con i numeri veri di ciò che è caduto. */
    lastSaveInfo: function () { return lastSaveInfo ? clone(lastSaveInfo) : null; },
    /* true se l'ultimo load() ha trovato dati corrotti (copia grezza in
     * CORRUPT_KEY): la UI può avvisare prima del primo save. */
    recovered: function () { return recoveredFlag; },
    /* true = copia grezza integrale in CORRUPT_KEY, false = corruzione
     * rilevata ma copia integrale non salvata, null = nessuna
     * corruzione rilevata all'ultimo load(). */
    corruptCopySaved: function () { return corruptCopyFlag; },
    /* Dati corrotti grezzi per export di recupero su richiesta
     * esplicita dell'utente; null se assenti. Mai loggarli. */
    getCorruptRaw: getCorruptRaw,
    CORRUPT_KEY: CORRUPT_KEY,
    sanitize: sanitize,
    isPersistent: function () { return !!backend; },
    // Solo per i test: inietta un backend compatibile con localStorage.
    _setStorageForTests: function (fake) {
      backend = fake || null;
      knownSavedAt = null;
      corruptCopyFlag = null;
    },
    /* Solo per i test: adapter IndexedDB finto {get,put,del} (o null
     * per simulare IndexedDB assente) e reset dello stato idbMode. */
    _setIdbAdapterForTests: function (adapter) {
      idbAdapter = adapter || null;
      idbAdapterInjected = true;
      idbMode = 'unknown';
      lastHeavySig = null;
      heavyPendingState = null;
      heavyQueuedJob = null;
      migrationInfo = null;
      hydrateStatus = null;
      hydrateInFlight = null;
      hydrateInFlightState = null;
      quotaPruneHandler = null;
    },
    _heavyForTests: {
      extractHeavy: extractHeavy, mergeHeavy: mergeHeavy,
      pruneAnalysisCaches: pruneAnalysisCaches,
      sanitizeAnalysisCache: sanitizeAnalysisCache,
      sanitizeExploration: sanitizeExploration,
      mergeGameSubfields: mergeGameSubfields,
      heavySignature: heavySignature,
      HYDRATE_TIMEOUT_MS: HYDRATE_TIMEOUT_MS,
      MAX_ANALYSIS_CACHES: MAX_ANALYSIS_CACHES,
      LS_SOFT_LIMIT_CHARS: LS_SOFT_LIMIT_CHARS
    }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.CC.store;
  }
})(typeof window !== 'undefined' ? window : globalThis);
