/* Scacchi Coach - maia.js
 * Maia-3 5M (fp16) nel browser con ONNX Runtime Web (WASM, 1 thread).
 *
 * Modello e runtime NON sono nel repository: al primo uso vengono
 * scaricati (circa 21,5 MB totali) e salvati in Cache Storage, cosi'
 * dalle volte successive Maia funziona offline. Il caricamento e'
 * pigro: niente viene scaricato finche' download()/predict() non
 * vengono chiamati.
 *
 * Contratto del modello (export fp16 bqrio/maia3-onnx dei pesi
 * ufficiali CSSLab Maia3-5M, licenza AGPL-3.0):
 *   tokens    float32 [1,64,12]  posizione corrente, one-hot pezzi
 *   elo_self  float32 [1]        Elo di chi muove
 *   elo_oppo  float32 [1]        Elo dell'avversario
 *   logits_move  float32 [1,4352] policy sul vocabolario Maia3
 *   logits_value float32 [1,3]    [sconfitta, patta, vittoria]
 * Gli Elo sono float32: nessun BigInt64Array, quindi niente problema
 * int64 su Safari/WebKit. L'export fp16 replica internamente la
 * storia di 8 posizioni con la posizione corrente: predict() usa
 * solo la posizione corrente (limite dichiarato, vedi status()).
 *
 * Encoding (specifica Maia3, implementata qui da zero):
 * - caselle in ordine a1=0..h8=63 (rank*8+file);
 * - 12 canali [P,N,B,R,Q,K] del Bianco poi del Nero;
 * - se muove il Nero la scacchiera viene specchiata (colori scambiati
 *   e traverse ribaltate) e anche le mosse del vocabolario sono nella
 *   cornice specchiata;
 * - vocabolario 4352: 0..4095 from*64+to, 4096..4351 promozioni
 *   32*from_file+4*to_file+promo (q,r,b,n) da traversa 7 a 8.
 */
(function (root) {
  'use strict';

  var MODEL = {
    name: 'Maia3-5M fp16',
    url: 'https://huggingface.co/bqrio/maia3-onnx/resolve/main/maia3-5m.fp16.onnx',
    bytes: 10755531,
    sha256: 'ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa'
  };
  var ORT_VERSION = '1.20.1';
  var ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@' +
    ORT_VERSION + '/dist/';
  var ASSETS = [
    { key: 'model', url: MODEL.url, bytes: MODEL.bytes,
      sha256: MODEL.sha256, type: 'application/octet-stream' },
    { key: 'ortJs', url: ORT_BASE + 'ort.wasm.min.js', bytes: 49026,
      sha256: 'e66568724f8848e57cc2a56e4bea3a5b86ce3ff81b2da11eac8ed7ab02b27bd4',
      type: 'text/javascript' },
    { key: 'ortMjs', url: ORT_BASE + 'ort-wasm-simd-threaded.mjs',
      bytes: 24618,
      sha256: '745eb7c0ce6f18a6aa521971b2877babc7ffb27eecb58ab3bc6e5ef4692672e8',
      type: 'text/javascript' },
    { key: 'ortWasm', url: ORT_BASE + 'ort-wasm-simd-threaded.wasm',
      bytes: 11246032,
      sha256: '207d02be4591c156b0a98f024f3d58005b5b04c92274d759fb390338c63559ea',
      type: 'application/wasm' }
  ];
  var TOTAL_BYTES = ASSETS.reduce(function (a, x) { return a + x.bytes; }, 0);
  /* Nome cache fuori dal prefisso 'scacchi-coach-': l'activate del
   * service worker cancella le vecchie cache dell'app a ogni update,
   * e il modello da 21 MB non deve essere riscaricato per questo. */
  var CACHE_NAME = 'maia3-5m-assets-v1';
  var FILES = 'abcdefgh';
  var PIECE_CHANNEL = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
  var PROMOS = ['q', 'r', 'b', 'n'];

  var state = {
    phase: 'idle', /* idle|downloading|loading|ready|error */
    cached: null,  /* null = non ancora controllato */
    loaded: false,
    progress: 0,
    error: null,
    provider: null
  };
  var session = null;
  var ortRef = null;
  var downloadPromise = null;
  var downloadListeners = []; /* onProgress di TUTTI i chiamanti */
  var downloadDone = 0;       /* byte gia' riportati (per chi si aggancia dopo) */
  var loadPromise = null;
  var predictChain = Promise.resolve(); /* serializza le inferenze */
  var FETCH_IDLE_MS = 30000;   /* download appeso: abort dopo 30 s senza chunk */
  var PREDICT_IDLE_MS = 45000; /* predict appeso: reject dopo 45 s senza progresso */
  var memoryAssets = {}; /* fallback senza Cache Storage */
  /* Generazione: incrementata a ogni reset post-timeout (differito
     a lavoro assestato, vedi predict). Predict e ensureSession
     catturano la generazione di partenza: un watchdog vecchio non
     deve resettare la sessione nuova creata dal retry, e una
     creazione zombie tardiva non deve sovrascrivere la sessione.
     resetEpoch: solo _reset() dei test lo incrementa, per rendere
     no-op un reset differito schedulato prima del reset stesso. */
  var generation = 0;
  var resetEpoch = 0;
  /* Fast-fail dopo timeout di un predict PARTITO (sess.run/create/
     download appesi): finche' il lavoro zombie non si assesta, i
     nuovi predict rifiutano subito invece di accodarsi dietro lo
     zombie fino al watchdog lungo (4x idle) per poi fallire comunque.
     Legato alla generazione: il reset differito a lavoro assestato
     incrementa generation e il fast-fail si spegne da solo. */
  var broken = null; /* {gen, message} */
  var wasmPathsCache = null; /* blob URL ORT creati una volta sola */

  /* Timeout per operazioni Cache Storage: se si appendono, il
     download non deve restare pending per sempre. */
  function withCacheTimeout(promise, ms, fallback) {
    return Promise.race([
      Promise.resolve(promise),
      new Promise(function (resolve) {
        setTimeout(function () { resolve(fallback); }, ms);
      })
    ]);
  }

  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  /* ---------------- encoding / vocabolario ---------------- */

  function squareName(sq) { return FILES[sq & 7] + ((sq >> 3) + 1); }

  function moveIndex(uci) {
    if (!uci || uci.length < 4) return -1;
    var fromFile = FILES.indexOf(uci[0]);
    var fromRank = uci.charCodeAt(1) - 49;
    var toFile = FILES.indexOf(uci[2]);
    var toRank = uci.charCodeAt(3) - 49;
    if (fromFile < 0 || toFile < 0 || fromRank < 0 || fromRank > 7 ||
        toRank < 0 || toRank > 7) return -1;
    if (uci.length >= 5) {
      var promo = PROMOS.indexOf(uci[4]);
      if (promo < 0 || fromRank !== 6 || toRank !== 7) return -1;
      return 4096 + 32 * fromFile + 4 * toFile + promo;
    }
    return (fromRank * 8 + fromFile) * 64 + (toRank * 8 + toFile);
  }

  function indexMove(index) {
    if (!isNum(index) || index < 0 || index >= 4352) return null;
    index = Math.floor(index);
    if (index < 4096) {
      return squareName(Math.floor(index / 64)) + squareName(index % 64);
    }
    var rest = index - 4096;
    var fromFile = Math.floor(rest / 32);
    var toFile = Math.floor((rest % 32) / 4);
    return FILES[fromFile] + '7' + FILES[toFile] + '8' + PROMOS[rest % 4];
  }

  function mirrorUci(uci) {
    if (!uci || uci.length < 4) return uci;
    return uci[0] + (9 - Number(uci[1])) + uci[2] +
      (9 - Number(uci[3])) + uci.slice(4);
  }

  /* FEN -> Float32Array(64*12). Con Nero al tratto specchia colori e
   * traverse, come da specifica: il modello vede sempre il Bianco
   * muovere "in salita". */
  function encodeFen(fen) {
    if (typeof fen !== 'string') throw new Error('Maia: FEN mancante');
    var parts = fen.trim().split(/\s+/);
    var rows = (parts[0] || '').split('/');
    if (rows.length !== 8) throw new Error('Maia: FEN non valida');
    var blackToMove = parts[1] === 'b';
    var tokens = new Float32Array(64 * 12);
    for (var ri = 0; ri < 8; ri++) {
      var rank = 7 - ri; /* traversa 8..1 */
      var file = 0;
      var row = rows[ri];
      for (var ci = 0; ci < row.length; ci++) {
        var ch = row[ci];
        if (ch >= '1' && ch <= '8') { file += Number(ch); continue; }
        var channel = PIECE_CHANNEL[ch.toLowerCase()];
        if (channel === undefined || file > 7)
          throw new Error('Maia: FEN non valida');
        var isWhite = ch === ch.toUpperCase();
        var outRank = blackToMove ? 7 - rank : rank;
        var ownBlock = blackToMove ? !isWhite : isWhite;
        var sq = outRank * 8 + file;
        tokens[sq * 12 + channel + (ownBlock ? 0 : 6)] = 1;
        file++;
      }
      if (file !== 8) throw new Error('Maia: FEN non valida');
    }
    return { tokens: tokens, blackToMove: blackToMove };
  }

  function legalMoves(fen) {
    var ChessCtor = root.ChessJS && root.ChessJS.Chess;
    if (!ChessCtor)
      throw new Error('Maia: chess.js non caricato (mosse legali)');
    var chess = new ChessCtor(fen);
    return chess.moves({ verbose: true }).map(function (m) {
      return m.from + m.to + (m.promotion || '');
    });
  }

  /* Matto in 1 disponibile? Con halfmove >= 100 la patta per 50
     mosse non va dichiarata prima di averlo chiesto: il matto in
     1 vince la partita (stessa logica di engine.preCheck). */
  function hasMateIn1(fen) {
    var ChessCtor = root.ChessJS && root.ChessJS.Chess;
    if (!ChessCtor) return false;
    try {
      var chess = new ChessCtor(fen);
      var moves = chess.moves({ verbose: true });
      for (var i = 0; i < moves.length; i++) {
        chess.move(moves[i]);
        var mate = chess.isCheckmate();
        chess.undo();
        if (mate) return true;
      }
    } catch (e) { return false; }
    return false;
  }

  /* Patta terminale gia' sulla scacchiera, o null se si puo'
     predire: materiale insufficiente (R vs R, R+A/C vs R, soli
     alfieri su case dello stesso colore: stessa logica di
     engine.materialInfo/chess.js) oppure halfmove >= 100 senza
     matto in 1. Le mosse legali esistono ancora in questi casi,
     quindi il solo controllo legalMoves non basta: senza questo
     rifiuto predict scaricava il modello e prediceva una mossa in
     una partita gia' patta. */
  function terminalDrawReason(fen) {
    var parts = String(fen || '').trim().split(/\s+/);
    var rows = (parts[0] || '').split('/');
    if (rows.length !== 8) return null; /* FEN invalida: altrove */
    var pieces = 0, bishops = 0, knights = 0, bishopColors = 0;
    for (var r = 0; r < 8; r++) {
      var file = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (ch >= '1' && ch <= '8') { file += Number(ch); continue; }
        var type = ch.toLowerCase();
        if (PIECE_CHANNEL[type] === undefined) return null;
        pieces++;
        if (type === 'b') {
          bishops++;
          bishopColors |= 1 << ((r + file) & 1);
        } else if (type === 'n') knights++;
        file++;
      }
      if (file !== 8) return null;
    }
    var insufficient =
      pieces === 2 ||
      (pieces === 3 && (bishops === 1 || knights === 1)) ||
      (pieces === bishops + 2 && bishopColors !== 3);
    if (insufficient) return 'materiale insufficiente';
    var half = /^\d+$/.test(parts[4] || '') ? parseInt(parts[4], 10) : 0;
    if (half >= 100 && !hasMateIn1(fen)) return 'regola delle 50 mosse';
    return null;
  }

  function softmax(values) {
    var max = -Infinity;
    for (var i = 0; i < values.length; i++) {
      if (typeof values[i] !== 'number' || isNaN(values[i]) ||
          values[i] === Infinity)
        throw new Error('Maia: output non finito dal modello');
      if (values[i] > max) max = values[i];
    }
    if (!isFinite(max))
      throw new Error('Maia: output non finito dal modello');
    var out = new Array(values.length);
    var sum = 0;
    for (var j = 0; j < values.length; j++) {
      out[j] = Math.exp(values[j] - max);
      sum += out[j];
    }
    for (var k = 0; k < values.length; k++) out[k] /= sum;
    return out;
  }

  /* Logits -> distribuzione sulle sole mosse legali (rinormalizzata). */
  function policyFromLogits(logits, fen) {
    if (!logits || logits.length !== 4352)
      throw new Error('Maia: output policy inatteso');
    var blackToMove = /\sb\s/.test(' ' + fen + ' ');
    var legal = legalMoves(fen);
    if (!legal.length) return [];
    var scored = legal.map(function (uci) {
      var lookup = blackToMove ? mirrorUci(uci) : uci;
      var idx = moveIndex(lookup);
      return { uci: uci, logit: idx >= 0 ? logits[idx] : -Infinity };
    });
    var probs = softmax(scored.map(function (s) { return s.logit; }));
    scored.forEach(function (s, i) { s.p = probs[i]; delete s.logit; });
    scored.sort(function (a, b) { return b.p - a.p; });
    return scored;
  }

  function wdlFromLogits(logits) {
    if (!logits || logits.length !== 3)
      throw new Error('Maia: output valore inatteso');
    var p = softmax([logits[0], logits[1], logits[2]]);
    return { loss: p[0], draw: p[1], win: p[2] };
  }

  /* ---------------- download + cache ---------------- */

  function cacheAvailable() {
    return typeof caches !== 'undefined' && !!caches.open;
  }

  function assetRequest(asset) {
    return new Request(asset.url, { mode: 'cors' });
  }

  function isCached() {
    /* Solo Cache Storage conta: asset completi in memoria (put
       fallito per quota, o download di questa sessione) NON sono
       offline dopo un reload e non devono dichiararsi cached,
       in linea con state.cached di download(). */
    if (!cacheAvailable()) { state.cached = false; return Promise.resolve(false); }
    /* Stessi timeout di download(): una Cache Storage appesa non
       deve lasciare isCached() pending per sempre (open/match
       scaduti = non in cache, false onesto). */
    return withCacheTimeout(caches.open(CACHE_NAME), 15000, null)
      .then(function (cache) {
        if (!cache) return [false];
        return Promise.all(ASSETS.map(function (asset) {
          return withCacheTimeout(cache.match(assetRequest(asset)),
            15000, null).then(function (hit) {
            return !!hit;
          }, function () { return false; });
        }));
      }).then(function (hits) {
        state.cached = hits.every(Boolean);
        return state.cached;
      }).catch(function () {
        /* Errore Cache Storage: non dichiarare cached uno stato
           vecchio (true di un controllo precedente) che status()
           continuerebbe a mostrare. */
        state.cached = false;
        return false;
      });
  }

  function sha256Hex(buffer) {
    if (!root.crypto || !root.crypto.subtle || !root.crypto.subtle.digest)
      return Promise.resolve(null);
    return root.crypto.subtle.digest('SHA-256', buffer).then(function (hash) {
      return Array.prototype.map.call(new Uint8Array(hash), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    }).catch(function () { return null; });
  }

  /* Fail-closed: ortJs/ortMjs sono codice eseguito da blob, modello
     e ortWasm alimentano il runtime: senza crypto.subtle (contesto
     non sicuro) la sola dimensione non basta ad accettarli. */
  function shaUnavailableError(asset) {
    return new Error('Maia: verifica SHA-256 non disponibile ' +
      '(crypto.subtle assente, serve un contesto sicuro HTTPS/' +
      'localhost): asset ' + asset.key + ' rifiutato, non accettato ' +
      'per la sola dimensione');
  }

  function fetchAsset(asset, report, idleMs) {
    var idle = isNum(idleMs) && idleMs > 0 ? idleMs : FETCH_IDLE_MS;
    var controller = typeof AbortController !== 'undefined'
      ? new AbortController() : null;
    var timedOut = false;
    var timer = null;
    function arm() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timedOut = true;
        if (controller) { try { controller.abort(); } catch (e) {} }
      }, idle);
    }
    function disarm() { if (timer) { clearTimeout(timer); timer = null; } }
    arm();
    var init = { mode: 'cors' };
    if (controller) init.signal = controller.signal;
    return fetch(asset.url, init).then(function (response) {
      arm();
      if (!response.ok)
        throw new Error('Maia: download fallito (' + response.status +
          ') per ' + asset.key);
      if (!response.body || !response.body.getReader) {
        var declared = response.headers && response.headers.get
          ? Number(response.headers.get('content-length')) : NaN;
        if (isFinite(declared) && declared > asset.bytes)
          throw new Error('Maia: download oltre dimensione attesa per ' + asset.key);
        return response.arrayBuffer().then(function (buffer) {
          report(buffer.byteLength);
          return buffer;
        });
      }
      var reader = response.body.getReader();
      var chunks = [];
      var received = 0;
      function pump() {
        return reader.read().then(function (step) {
          if (step.done) {
            var out = new Uint8Array(received);
            var offset = 0;
            chunks.forEach(function (chunk) {
              out.set(chunk, offset);
              offset += chunk.byteLength;
            });
            return out.buffer;
          }
          arm(); /* progresso: il timer di inattivita' riparte */
          received += step.value.byteLength;
          if (received > asset.bytes) { try { reader.cancel(); } catch(e){} throw new Error('Maia: download oltre dimensione attesa per '+asset.key); }
          chunks.push(step.value);
          report(step.value.byteLength);
          return pump();
        });
      }
      return pump();
    }).then(function (buffer) {
      disarm();
      if (buffer.byteLength !== asset.bytes)
        throw new Error('Maia: dimensione inattesa per ' + asset.key +
          ' (' + buffer.byteLength + ' invece di ' + asset.bytes + ')');
      return sha256Hex(buffer).then(function (hex) {
        if (!hex) throw shaUnavailableError(asset);
        if (hex !== asset.sha256)
          throw new Error('Maia: hash non corrispondente per ' + asset.key);
        return buffer;
      });
    }).catch(function (err) {
      disarm();
      if (timedOut)
        throw new Error('Maia: download interrotto, nessuna risposta da ' +
          Math.round(idle / 1000) + ' s per ' + asset.key);
      throw err;
    });
  }

  function download(onProgress) {
    if (state.loaded) return Promise.resolve(status());
    if (downloadPromise) {
      /* Download gia' in corso (es. avviato dalla UI): il secondo
         chiamante non deve perdere i progressi, altrimenti il suo
         timer di inattivita' scatta a vuoto durante un download
         lento ma sano. Registralo e dagli subito lo stato attuale. */
      if (typeof onProgress === 'function') {
        downloadListeners.push(onProgress);
        try {
          onProgress({ loaded: downloadDone, total: TOTAL_BYTES,
            ratio: state.progress });
        } catch (e) { /* callback UI: mai bloccare il download */ }
      }
      return downloadPromise;
    }
    state.phase = 'downloading';
    state.error = null;
    downloadDone = 0;
    downloadListeners = typeof onProgress === 'function' ? [onProgress] : [];
    function report(n) {
      downloadDone += n;
      state.progress = clamp(downloadDone / TOTAL_BYTES, 0, 1);
      downloadListeners.slice().forEach(function (cb) {
        try {
          cb({ loaded: downloadDone, total: TOTAL_BYTES,
            ratio: state.progress });
        } catch (e) { /* callback UI: mai bloccare il download */ }
      });
    }
    var cachePromise = cacheAvailable()
      ? withCacheTimeout(caches.open(CACHE_NAME), 15000, null)
          .catch(function () { return null; })
      : Promise.resolve(null);
    var myDownload = cachePromise.then(function (cache) {
      var chain = Promise.resolve();
      ASSETS.forEach(function (asset) {
        chain = chain.then(function () {
          if (memoryAssets[asset.key]) {
            report(asset.bytes);
            return null;
          }
          var fromCache = cache
            ? withCacheTimeout(cache.match(assetRequest(asset)), 15000, null)
                .catch(function () { return null; })
            : Promise.resolve(null);
          return fromCache.then(function (hit) {
            function store(buffer) {
              memoryAssets[asset.key] = buffer;
              if (!cache) return null;
              return withCacheTimeout(cache.put(assetRequest(asset),
                new Response(buffer, {
                  headers: { 'Content-Type': asset.type,
                    'Content-Length': String(buffer.byteLength) }
                })), 30000, null).catch(function () { /* quota: resta in memoria */ });
            }
            if (!hit) return fetchAsset(asset, report).then(store);
            return withCacheTimeout(hit.arrayBuffer(), 30000, null)
              .then(function (buffer) {
              if (!buffer) return fetchAsset(asset, report).then(store);
              if (buffer.byteLength !== asset.bytes)
                return fetchAsset(asset, report).then(store);
              /* Cache hit: la sola dimensione non basta (entry
                 corrotta/sostituita a parita' di byte). Verifica lo
                 SHA-256 come per il download; su mismatch cancella
                 l'entry e riscarica. Senza SubtleCrypto (hex null)
                 fail-closed: errore chiaro, entry conservata per un
                 contesto sicuro futuro, niente esecuzione cieca. */
              return sha256Hex(buffer).then(function (hex) {
                if (!hex) throw shaUnavailableError(asset);
                if (hex === asset.sha256) {
                  memoryAssets[asset.key] = buffer;
                  report(asset.bytes);
                  return null;
                }
                var del = cache && cache.delete
                  ? cache.delete(assetRequest(asset))
                      .catch(function () { return false; })
                  : Promise.resolve(false);
                return del.then(function () {
                  return fetchAsset(asset, report).then(store);
                });
              });
              });
          });
        });
      });
      return chain.then(function () {
        /* cached=true solo se OGNI asset risulta davvero in Cache
           Storage: un put fallito (quota) lascia il modello solo in
           memoria e non deve spacciarsi per offline. */
        if (!cache) return false;
        return Promise.all(ASSETS.map(function (asset) {
          return withCacheTimeout(cache.match(assetRequest(asset)), 15000, null)
            .then(function (hit) { return !!hit; },
              function () { return false; });
        })).then(function (hits) { return hits.every(Boolean); });
      });
    }).then(function (cached) {
      /* Solo se siamo ancora il download corrente: un reset puo'
         averci sostituito mentre eravamo appesi. */
      if (downloadPromise === myDownload) {
        state.cached = cached;
        state.progress = 1;
        if (state.phase === 'downloading') state.phase = 'idle';
        downloadPromise = null;
        downloadListeners = [];
      }
      return status();
    }).catch(function (err) {
      if (downloadPromise === myDownload) {
        state.phase = 'error';
        state.error = String(err && err.message || err);
        downloadPromise = null;
        downloadListeners = [];
      }
      throw err;
    });
    downloadPromise = myDownload;
    return downloadPromise;
  }

  /* ---------------- runtime + sessione ---------------- */

  function loadOrtScript() {
    if (root.ort && root.ort.InferenceSession) return Promise.resolve(root.ort);
    if (typeof document === 'undefined') {
      /* Node (test): onnxruntime-node se installato, mai nel browser. */
      try {
        /* eslint-disable-next-line no-undef */
        var nodeOrt = require('onnxruntime-node');
        return Promise.resolve(nodeOrt);
      } catch (e) {
        return Promise.reject(new Error(
          'Maia: ONNX Runtime non disponibile in questo ambiente'));
      }
    }
    var blob = new Blob([memoryAssets.ortJs], { type: 'text/javascript' });
    var url = URL.createObjectURL(blob);
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.onload = function () {
        URL.revokeObjectURL(url);
        if (root.ort && root.ort.InferenceSession) resolve(root.ort);
        else reject(new Error('Maia: ONNX Runtime non inizializzato'));
      };
      script.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Maia: caricamento ONNX Runtime fallito'));
      };
      document.head.appendChild(script);
    });
  }

  function ensureSession(onProgress) {
    if (session) return Promise.resolve(session);
    var gen = generation;
    if (loadPromise) {
      /* Caricamento gia' in corso: aggancia comunque onProgress al
         download sottostante, o il timer del chiamante scatta a vuoto. */
      if (downloadPromise) download(onProgress);
      return loadPromise;
    }
    loadPromise = download(onProgress).then(function () {
      state.phase = 'loading';
      return loadOrtScript();
    }).then(function (ort) {
      ortRef = ort;
      if (ort.env && ort.env.wasm) {
        /* 1 thread: GitHub Pages non manda COOP/COEP, niente
         * SharedArrayBuffer. Niente proxy worker: meno memoria su iOS. */
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        if (typeof document !== 'undefined') {
          /* Blob URL creati una volta sola: ricrearli a ogni sessione
             copiava ~11 MB di WASM e perdeva gli URL vecchi. */
          if (!wasmPathsCache) {
            wasmPathsCache = {
              mjs: URL.createObjectURL(new Blob([memoryAssets.ortMjs],
                { type: 'text/javascript' })),
              wasm: URL.createObjectURL(new Blob([memoryAssets.ortWasm],
                { type: 'application/wasm' }))
            };
          }
          ort.env.wasm.wasmPaths = wasmPathsCache;
        }
      }
      return ort.InferenceSession.create(memoryAssets.model, {
        /* Browser: WASM. Node (solo test): provider CPU nativo. */
        executionProviders: typeof document === 'undefined'
          ? ['cpu'] : ['wasm'],
        graphOptimizationLevel: 'all'
      });
    }).then(function (created) {
      if (gen !== generation) {
        /* Reset mentre creavamo: questa sessione e' zombie, non deve
           sovrascrivere quella del retry. */
        if (created && created.release) { try { created.release(); } catch (e) {} }
        throw new Error('Maia: caricamento annullato da un reset');
      }
      session = created;
      state.loaded = true;
      state.phase = 'ready';
      state.provider = typeof document === 'undefined' ? 'cpu' : 'wasm';
      state.error = null;
      loadPromise = null;
      return session;
    }).catch(function (err) {
      if (gen === generation) {
        state.phase = 'error';
        state.error = String(err && err.message || err);
        loadPromise = null;
      }
      throw err;
    });
    return loadPromise;
  }

  function status() {
    return {
      state: state.phase,
      cached: state.cached,
      loaded: state.loaded,
      downloading: state.phase === 'downloading',
      progress: state.progress,
      error: state.error,
      provider: state.provider,
      broken: !!(broken && broken.gen === generation),
      engine: 'maia3',
      model: MODEL.name,
      modelBytes: MODEL.bytes,
      runtimeBytes: TOTAL_BYTES - MODEL.bytes,
      totalBytes: TOTAL_BYTES,
      history: 'current-only',
      license: 'AGPL-3.0 (pesi Maia3); MIT (ONNX Runtime)'
    };
  }

  /* predict(fen, selfElo, oppoElo, opts?)
   * opts: { temperature (default 1 = campiona come un umano;
   *         0 = mossa piu' probabile), topK (default 10),
   *         onProgress } */
  function predict(fen, selfElo, oppoElo, opts) {
    opts = opts || {};
    var self = clamp(isNum(selfElo) ? selfElo : 1500, 400, 3000);
    var oppo = clamp(isNum(oppoElo) ? oppoElo : self, 400, 3000);
    var encoded;
    try {
      encoded = encodeFen(fen);
      /* Validazione vera PRIMA di scaricare/caricare ~21 MB:
         encodeFen accetta scacchiera vuota/pedone in ottava/turno x. */
      if (!legalMoves(fen).length)
        throw new Error('Maia: nessuna mossa legale in questa posizione');
      /* Patta terminale (materiale insufficiente / 50 mosse senza
         matto in 1): rifiuta PRIMA di download e inferenza, con
         errore terminale chiaro invece di una mossa predetta in
         una partita gia' finita. */
      var drawReason = terminalDrawReason(fen);
      if (drawReason) {
        var drawErr = new Error('Maia: posizione terminale (patta: ' +
          drawReason + '), nessuna mossa da predire');
        drawErr.terminal = 'draw';
        throw drawErr;
      }
    }
    catch (e) { return Promise.reject(e); } /* mai throw sincrono */
    /* Fast-fail broken: un predict precedente e' scaduto col lavoro
       vero ancora appeso (sess.run/create/download zombie). Accodarsi
       significherebbe aspettare il watchdog lungo per fallire comunque
       (o partire in parallelo con doppia sessione): rifiuta subito,
       il chiamante ripiega su un altro motore. Tradeoff dichiarato:
       se lo zombie si assesta un attimo dopo, questo predict ha gia'
       fallito; il successivo ricrea la sessione e funziona. */
    if (broken && broken.gen === generation) {
      var brokenErr = new Error('Maia: inferenza precedente bloccata ' +
        '(' + broken.message + '), Maia non disponibile finche\' il ' +
        'lavoro appeso non si assesta');
      brokenErr.broken = true;
      return Promise.reject(brokenErr);
    }
    var idleMs = isNum(opts.timeoutMs) && opts.timeoutMs > 0
      ? opts.timeoutMs : PREDICT_IDLE_MS;
    var gen = generation;
    var started = false; /* run() partito davvero (non solo in coda) */
    var abandoned = false; /* watchdog in coda scattato: chiamante gia'
                              sbloccato con errore, lavoro da saltare */
    var timer = null, rejectIdle = null, settled = false;
    function arm() {
      if (settled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        if (rejectIdle) rejectIdle(new Error(
          'Maia: nessuna risposta da ' + Math.round(idleMs / 1000) +
          ' s (download o inferenza bloccati)'));
      }, idleMs);
    }
    function onProgress(p) {
      arm(); /* il download avanza: non e' bloccato */
      if (typeof opts.onProgress === 'function') opts.onProgress(p);
    }
    function run() {
      /* Scaduto in coda per watchdog: il chiamante ha gia' ricevuto
         l'errore, eseguire ora predictRun sarebbe inferenza (e
         onProgress) per nessuno, e ritarderebbe la coda sana.
         Salta tutto: started resta false, quindi niente reset
         differito da questo timeout (vedi sotto). */
      if (abandoned) return Promise.reject(new Error(
        'Maia: in attesa da troppo tempo (inferenza precedente bloccata)'));
      /* Generazione aggiornata all'avvio vero: se un reset differito
         e' scattato mentre eravamo in coda, il nostro eventuale
         timeout deve poter schedulare il suo reset. */
      gen = generation;
      started = true;
      arm();
      return predictRun(fen, self, oppo, encoded, opts, onProgress);
    }
    /* Serializzato: un predict appeso non si sovrappone al successivo;
       la catena segue il lavoro vero, non il timeout del chiamante. */
    var work = predictChain.then(run, run);
    predictChain = work.then(function () {}, function () {});
    /* In coda il timer di inattivita' non parte (un download lento
       davanti e' legittimo), ma un watchdog lungo si': se il predict
       precedente resta appeso per sempre in sess.run(), quelli in
       coda devono comunque chiudersi con un errore, non restare
       pending in eterno. run() riarma il timer corto normale. */
    timer = setTimeout(function () {
      abandoned = true; /* se run() non e' ancora partito, saltera' */
      if (rejectIdle) rejectIdle(new Error(
        'Maia: in attesa da troppo tempo (inferenza precedente bloccata)'));
    }, idleMs * 4);
    return Promise.race([work, new Promise(function (resolve, reject) {
      rejectIdle = reject;
    })]).then(function (r) {
      settled = true; if (timer) clearTimeout(timer); return r;
    }, function (e) {
      settled = true; if (timer) clearTimeout(timer);
      /* Timeout: il chiamante si sblocca subito, ma il lavoro vero
         (download / InferenceSession.create / sess.run) puo' essere
         zombie. NON azzerare catena/load/download ora: un retry
         partirebbe in parallelo con doppia create/download. Il
         reset e' differito a lavoro assestato; nel frattempo il
         retry predict si accoda alla stessa catena e download()
         si aggancia alla stessa Promise. Se lo zombie non si
         assesta mai, i watchdog in coda chiudono comunque i
         chiamanti con un errore (anti-blocco UI preservato). */
      /* Niente reset per un timeout da watchdog in coda (mai partito):
         run() saltera' predictRun (flag abandoned), quindi questo
         predict non crea sessioni e un suo reset differito potrebbe
         solo uccidere quella sana del retry. Se invece il lavoro
         partito si appende, il suo timeout idle schedula. */
      if (started &&
          e && /Maia: (nessuna risposta|in attesa)/.test(String(e.message||e)) &&
          gen === generation) {
        /* Solo il timeout della generazione corrente schedula: il
           watchdog di un predict in coda di prima del reset non deve
           uccidere la sessione nuova creata dal retry. Guardie di
           identita': catena/load/download azzerati solo se sono
           ancora quelli del timeout (un retry in coda ha gia'
           allungato la catena: non va tagliata, serializza lui). */
        var chainAtTimeout = predictChain;
        var loadAtTimeout = loadPromise;
        var downloadAtTimeout = downloadPromise;
        var epochAtTimeout = resetEpoch;
        var generationAtTimeout = generation;
        var sessionAtTimeout = session;
        var timeoutMessage = String(e.message || e);
        /* Fast-fail da subito (vedi predict): lo zombie tiene la
           catena, i nuovi predict non devono accodarsi dietro.
           status onesto gia' ora, non solo a lavoro assestato. */
        broken = { gen: generation, message: timeoutMessage };
        state.phase = 'error'; state.error = timeoutMessage;
        var resetAfterSettle = function () {
          if (epochAtTimeout !== resetEpoch) return;
          /* Un altro reset e' gia' scattato dopo questo timeout
             (doppio timeout): la sessione presente puo' essere
             quella nuova e sana del retry, non va uccisa. */
          if (generationAtTimeout !== generation) return;
          generation++;
          if (predictChain === chainAtTimeout)
            predictChain = Promise.resolve();
          if (loadPromise === loadAtTimeout) loadPromise = null;
          if (downloadPromise === downloadAtTimeout) {
            downloadPromise = null;
            downloadListeners = [];
          }
          /* La sessione presente ora e' quella del lavoro scaduto
             (o creata da lui in ritardo, sessionAtTimeout null): il
             retry in coda non e' ancora partito, la ricrea lui da
             zero. Se invece e' cambiata rispetto al timeout, e'
             di qualcun altro: non rilasciarla ne' azzerarla. */
          if (session && sessionAtTimeout && session !== sessionAtTimeout)
            return;
          if (session && session.release) {
            try { session.release(); } catch (e2) {}
          }
          session = null; state.loaded = false;
          state.phase = 'error'; state.error = timeoutMessage;
        };
        work.then(resetAfterSettle, resetAfterSettle);
      }
      throw e;
    });
  }

  function predictRun(fen, self, oppo, encoded, opts, onProgress) {
    var sessUsed = null;
    return ensureSession(onProgress).then(function (sess) {
      sessUsed = sess;
      var feeds = {
        tokens: new ortRef.Tensor('float32', encoded.tokens, [1, 64, 12]),
        elo_self: new ortRef.Tensor('float32', Float32Array.of(self), [1]),
        elo_oppo: new ortRef.Tensor('float32', Float32Array.of(oppo), [1])
      };
      return sess.run(feeds);
    }).then(function (outputs) {
      var policy = policyFromLogits(outputs.logits_move.data, fen);
      if (!policy.length)
        throw new Error('Maia: nessuna mossa legale in questa posizione');
      var temperature = isNum(opts.temperature) ? opts.temperature : 1;
      var chosen = policy[0];
      if (temperature > 0) {
        var weights = policy.map(function (entry) {
          return Math.pow(entry.p, 1 / temperature);
        });
        var sum = weights.reduce(function (a, b) { return a + b; }, 0);
        var roll = Math.random() * sum;
        for (var i = 0; i < policy.length; i++) {
          roll -= weights[i];
          if (roll <= 0) { chosen = policy[i]; break; }
        }
      }
      var topK = clamp(Math.floor(isNum(opts.topK) ? opts.topK : 10), 1, 50);
      return {
        uci: chosen.uci,
        p: chosen.p,
        top: policy.slice(0, topK).map(function (entry) {
          return { uci: entry.uci, p: entry.p };
        }),
        wdl: wdlFromLogits(outputs.logits_value.data),
        engine: 'maia3',
        selfElo: self,
        oppoElo: oppo
      };
    }).catch(function (err) {
      /* sess.run() (o output malformati) che LANCIA, non appeso:
         la sessione e' rotta (abort/OOM del runtime WASM) e
         riusarla faceva fallire ogni predict successivo con
         stato ready/loaded ed error null, senza recupero fino
         al reload. Rilascia e azzera SOLO la sessione usata da
         questo predict (serializzato dalla predictChain, nessun
         retry concorrente la sta usando): il prossimo predict
         la ricrea dagli asset gia' in memoria, senza riscaricare.
         Errori di ensureSession (download/create, sessUsed null)
         hanno gia' il loro stato error in ensureSession. Se il
         predict era scaduto in timeout, il reset differito in
         predict() vede session gia' azzerata e resta coerente. */
      if (sessUsed && session === sessUsed) {
        if (session.release) {
          try { session.release(); } catch (e) { /* gia' morta */ }
        }
        session = null;
        state.loaded = false;
        state.phase = 'error';
        state.error = String(err && err.message || err);
        state.provider = null;
      }
      throw err;
    });
  }

  root.CC = root.CC || {};
  root.CC.maia = {
    status: status,
    download: download,
    predict: predict,
    isCached: isCached,
    _internals: {
      encodeFen: encodeFen,
      moveIndex: moveIndex,
      indexMove: indexMove,
      mirrorUci: mirrorUci,
      policyFromLogits: policyFromLogits,
      wdlFromLogits: wdlFromLogits,
      legalMoves: legalMoves,
      terminalDrawReason: terminalDrawReason,
      fetchAsset: fetchAsset,
      FETCH_IDLE_MS: FETCH_IDLE_MS,
      PREDICT_IDLE_MS: PREDICT_IDLE_MS,
      ASSETS: ASSETS,
      TOTAL_BYTES: TOTAL_BYTES,
      CACHE_NAME: CACHE_NAME,
      /* Solo test Node: inietta modello/runtime gia' scaricati. */
      _setAssets: function (assets) {
        Object.keys(assets || {}).forEach(function (key) {
          memoryAssets[key] = assets[key];
        });
      },
      _reset: function () {
        resetEpoch++; /* reset differiti pre-reset: no-op */
        generation++;
        broken = null;
        session = null;
        loadPromise = null;
        downloadPromise = null;
        predictChain = Promise.resolve();
        memoryAssets = {};
        state.phase = 'idle';
        state.cached = null;
        state.loaded = false;
        state.progress = 0;
        state.error = null;
        state.provider = null;
      }
    }
  };

  if (typeof module !== 'undefined' && module.exports)
    module.exports = root.CC.maia;
})(typeof window !== 'undefined' ? window : globalThis);
