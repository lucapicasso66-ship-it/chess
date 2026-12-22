/* Scacchi Coach — UI. Contratti in ../SPEC.md. Vanilla JS, offline. */
(function () {
'use strict';
var CC = window.CC = window.CC || {};
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function now() { return Date.now(); }
function uid() { return 'id' + now().toString(36) + Math.random().toString(36).slice(2, 8); }
function ChessCtor() { return (window.ChessJS && window.ChessJS.Chess) || null; }
function newChess(fen) { var C = ChessCtor(); if (!C) throw new Error('Libreria scacchi non caricata'); return fen ? new C(fen) : new C(); }
function tryChess(fen) { try { return newChess(fen); } catch (e) { return null; } }

/* SAN inglese -> italiano: K Q R B N -> R D T A C (solo lettera pezzo e promozione) */
function sanIt(san) {
  if (!san) return '';
  var map = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
  var s = String(san);
  s = s.replace(/=([KQRBN])/g, function (m, p) { return '=' + map[p]; });
  if (/^[KQRBN]/.test(s)) s = map[s[0]] + s.slice(1);
  return s;
}
function uciParts(uci) { return uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined } : null; }
function moveUci(m) { return m ? m.from + m.to + (m.promotion || '') : ''; }
function applyUci(chess, uci) { var p = uciParts(uci); return chess.move({ from: p.from, to: p.to, promotion: p.promotion }); }
function sanOfUci(fen, uci) { var c = tryChess(fen); if (!c || !uci) return uci || ''; try { return sanIt(applyUci(c, uci).san); } catch (e) { return uci; } }
function fmtClock(ms) {
  if (ms == null || !isFinite(ms)) return '∞';
  ms = Math.max(0, ms); var s = Math.ceil(ms / 1000), m = Math.floor(s / 60); s = s % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}
function fmtDate(ts) { try { return new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }); } catch (e) { return ''; } }
/* Cronologia: anno + ora, altrimenti partite di mesi/anni diversi si confondono. */
function fmtDateTime(ts) {
  try {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) +
      ' · ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}
/* Giorno canonico 'YYYY-MM-DD' locale (formato che lo store conserva).
   Il vecchio toDateString() veniva scartato a ogni save: streak azzerata. */
function dayKey(d) {
  d = d || new Date();
  var m = String(d.getMonth() + 1), dd = String(d.getDate());
  return d.getFullYear() + '-' + (m.length < 2 ? '0' : '') + m + '-' + (dd.length < 2 ? '0' : '') + dd;
}
function cleanDayKey(v) {
  if (typeof v !== 'string') return null;
  var s = v.trim(), m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    var dt = new Date(+m[1], +m[2] - 1, +m[3]);
    return dayKey(dt) === s ? s : null;
  }
  if (/^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2} \d{4}$/.test(s)) {
    var parsed = new Date(s);
    if (!isNaN(parsed.getTime())) return dayKey(parsed);
  }
  return null;
}
/* Serie attiva solo se l'ultimo giorno è oggi o ieri: una streak
   vecchia non va mostrata come se fosse ancora viva. */
function activeStreak() {
  var pr = (typeof state !== 'undefined' && state && state.profile) || {};
  var last = cleanDayKey(pr.lastDay);
  if (!last) return 0;
  var y = new Date(); y.setDate(y.getDate() - 1);
  return (last === dayKey() || last === dayKey(y))
    ? Math.max(0, Math.floor(numOr(pr.streak, 0))) : 0;
}
function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function numOr(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
/* Token di generazione UI: ogni navigazione/re-render lo incrementa; i callback
   async di schermate vecchie si accorgono di essere stale e non toccano nulla. */
var uiGen = 0;
function bumpGen() { return ++uiGen; }
function compToken(container) {
  if (container.__ccTimers) container.__ccTimers.forEach(function (t) { clearTimeout(t); });
  container.__ccTimers = [];
  var tok = (container.__ccGen = (container.__ccGen || 0) + 1), gen = uiGen;
  return { alive: function () { return container.__ccGen === tok && uiGen === gen; },
           later: function (fn, ms) { var t = setTimeout(fn, ms); container.__ccTimers.push(t); return t; } };
}
var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function startFenOf(game) {
  if (!game) return null;
  var f = game.startFen || game.fromFenStart || null;
  if (!f && game.pgn) {
    /* Lo store puo' scartare startFen ma conserva il PGN: recupera l'header FEN. */
    var m = String(game.pgn).match(/^\[FEN\s+"([^"]+)"\]/m);
    if (m) f = m[1];
  }
  if (f && tryChess(f) && f !== START_FEN) return f;
  return null;
}
function chessFromGame(game) {
  var sf = startFenOf(game);
  var chess = sf ? tryChess(sf) : newChess();
  if (!chess) chess = newChess();
  var moves = [];
  var list = Array.isArray(game && game.movesUci) ? game.movesUci : [];
  if (!list.length && game && game.pgn) {
    /* Partita solo-PGN (movesUci vuota, es. da backup vecchio): le mosse
       stanno nel PGN, ricostruiscile da lì invece di esportare il vuoto. */
    try {
      var fromPgn = newChess();
      loadPgnSmart(fromPgn, String(game.pgn)); /* PGN italiano solo-PGN */
      var hist = fromPgn.history({ verbose: true });
      if (hist.length) {
        if (!sf && hist[0].before !== START_FEN) sf = hist[0].before;
        return { chess: fromPgn, moves: hist, ok: true, startFen: sf };
      }
    } catch (e) { /* PGN illeggibile: resta la posizione iniziale */ }
  }
  try { list.forEach(function (u) { moves.push(applyUci(chess, u)); }); }
  catch (e) { return { chess: chess, moves: moves, ok: false, startFen: sf }; }
  return { chess: chess, moves: moves, ok: true, startFen: sf };
}
function gameMovesUci(game) {
  if (game && Array.isArray(game.movesUci) && game.movesUci.length) return game.movesUci;
  try { return chessFromGame(game).moves.map(moveUci); } catch (e) { return []; }
}
function pgnHeaderOf(game, name) {
  if (!game || !game.pgn) return null;
  /* Header anche sulla stessa riga degli altri ('[White "A"] [Black "B"] 1. e4'):
     ancorare a inizio riga perdeva Black (mostrato 'Nero') e teneva White. */
  var m = String(game.pgn).match(new RegExp('(?:^|\\s)\\[' + name + '\\s+"([^"]*)"\\]'));
  if (!m) return null;
  var v = m[1].replace(/["\[\]\\]/g, '').trim().slice(0, 60);
  return v && v !== '?' ? v : null;
}
/* Valore tag PGN sicuro: niente newline/parentesi/virgolette che
   possano iniettare header falsi nel PGN esportato. */
function cleanPgnTag(v) {
  return String(v == null ? '' : v).replace(/[\r\n\[\]"]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function pgnOfGame(game) {
  var built = chessFromGame(game);
  var chess = built.chess;
  try {
    chess.header('Event', 'Scacchi Coach');
    chess.header('Site', 'Offline');
    try { chess.header('Date', new Date(game.date || now()).toISOString().slice(0, 10).replace(/-/g, '.')); } catch (e) {}
    var imported = game.mode === 'importata' || game.level === 'importata' ||
      ((game.mode === 'amico' || game.mode === 'live') && (game.white || game.black));
    var engineName = game.botName || ('Motore' + (typeof game.level === 'number' ? ' ' + game.level : ''));
    var white, black;
    if (imported) {
      white = game.white || pgnHeaderOf(game, 'White') || 'Bianco';
      black = game.black || pgnHeaderOf(game, 'Black') || 'Nero';
    } else {
      white = game.playerColor === 'b' ? engineName : 'Tu';
      black = game.playerColor === 'b' ? 'Tu' : engineName;
    }
    chess.header('White', cleanPgnTag(white) || 'Bianco');
    chess.header('Black', cleanPgnTag(black) || 'Nero');
    chess.header('Result', game.result || '*');
    if (built.startFen) { chess.header('SetUp', '1'); chess.header('FEN', built.startFen); }
    return chess.pgn();
  } catch (e) { return game.pgn || ''; }
}
/* Divide un testo PGN in singole partite: con header [Event, ma anche
   partite incollate senza header (nuova sequenza che riparte da "1."). */
function splitPgnGames(text) {
  var chunks = [], cur = [], curHasMoves = false, braceDepth = 0;
  /* anche due partite sulla stessa riga: "... 1-0 1. d4 ..." */
  var normalized = String(text).replace(
    /((?:1-0|0-1|1\/2-1\/2|\*))[ \t]+(?=1\.(?!\d)\s)/g, '$1\n');
  normalized.split(/\r?\n/).forEach(function (line) {
    var isHeader = /^\s*\[[A-Za-z0-9_]+\s+"/.test(line);
    var startsAtOne = /^\s*1\.(?!\d)\s*\S/.test(line);
    /* Nuova partita anche se il blocco header non inizia con [Event]:
       qualsiasi header dopo il movetext apre un nuovo chunk (prima gli
       header della seconda partita finivano attaccati alla prima).
       Dentro un commento {} multilinea non si splitta mai: una riga
       "1. ..." nel commento non è una nuova partita. */
    if (braceDepth === 0 && cur.length && curHasMoves && (startsAtOne || isHeader)) {
      chunks.push(cur.join('\n')); cur = []; curHasMoves = false;
    }
    cur.push(line);
    if (!isHeader && /\S/.test(line)) curHasMoves = true;
    /* Profondità graffe a fine riga (fuori da stringhe e commenti ;). */
    var inQuote = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"' && line[i - 1] !== '\\') inQuote = !inQuote;
      else if (!inQuote && ch === ';' && braceDepth === 0) break;
      else if (!inQuote && ch === '{') braceDepth++;
      else if (!inQuote && ch === '}' && braceDepth > 0) braceDepth--;
    }
  });
  if (cur.join('').trim()) chunks.push(cur.join('\n'));
  return chunks.map(function (c) { return c.trim(); }).filter(Boolean);
}
/* PGN in notazione italiana (R D T A C) -> inglese per chess.js.
   Rileva l'italiano da D/T/A/C come iniziale di pezzo o promozione;
   solo allora R significa Re (K) e non Torre. Header intatti. */
function normalizeItalianSanPgn(text) {
  var lines = String(text).split(/\r?\n/);
  var moveLines = lines.filter(function (l) { return !/^\s*\[[A-Za-z0-9_]+\s+"/.test(l); }).join(' ');
  var italian = /(?:^|[\s.])(?:[DTAC][a-h1-8x]|[DTAC][a-h][a-h1-8x])/.test(moveLines) ||
    /=[DTAC]\b/.test(moveLines);
  if (!italian) return String(text);
  var map = { R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N' };
  return lines.map(function (line) {
    if (/^\s*\[[A-Za-z0-9_]+\s+"/.test(line)) return line;
    return line
      .replace(/=([DTAC])(?=[+#\s]|$)/g, function (m, p) { return '=' + map[p]; })
      .replace(/(^|[\s.])([RDTAC])(?=[a-h1-8x])/g, function (m, pre, p) { return pre + map[p]; });
  }).join('\n');
}
/* Cap PRIMA del parser (chess.js PEG): conta le semimosse della linea
   principale senza farsi ingannare da header, commenti {} e ;,
   varianti () anche annidate, NAG e numeri di mossa attaccati
   ('1.e4', '12...Qh4+'). Conteggio prudente: varianti/commenti non
   contano verso le 600 semimosse (un PGN annotato normale non viene
   rifiutato), ma un tetto alto sui token totali e sulla profondita'
   delle varianti ferma gli input patologici prima del parser. */
var PGN_MAX_PLIES = 600;
function pgnExceedsPlyCap(text, maxPlies) {
  var cap = maxPlies || PGN_MAX_PLIES;
  var str = String(text == null ? '' : text);
  var plies = 0, totalTokens = 0, varDepth = 0, braceDepth = 0;
  var i = 0, n = str.length;
  function isMoveToken(tok) {
    if (!tok) return false;
    if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') return false;
    if (/^\$\d+$/.test(tok)) return false; /* NAG */
    var m = tok.match(/^\d+\.(\.\.)?(.*)$/);
    if (m) tok = m[2] || '';
    if (!tok || tok === '...' || tok === '..') return false;
    return true;
  }
  while (i < n) {
    var ch = str[i];
    if (braceDepth > 0) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
      i++; continue;
    }
    if (ch === '{') { braceDepth = 1; i++; continue; }
    if (ch === ';') { while (i < n && str[i] !== '\n') i++; continue; }
    if (ch === '[' && varDepth === 0) {
      /* Header [Tag "valore"]: salta fino a ] fuori dalle virgolette. */
      i++;
      var inQuote = false;
      while (i < n) {
        if (str[i] === '"' && str[i - 1] !== '\\') inQuote = !inQuote;
        else if (str[i] === ']' && !inQuote) { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === '(') { varDepth++; if (varDepth > 100) return true; i++; continue; }
    if (ch === ')') { if (varDepth > 0) varDepth--; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    var j = i;
    while (j < n && !/[\s(){};\[\]]/.test(str[j])) j++;
    var tok = str.slice(i, j); i = j;
    if (isMoveToken(tok)) {
      totalTokens++;
      if (totalTokens > 20000) return true;
      if (varDepth === 0) { plies++; if (plies > cap) return true; }
    }
  }
  return false;
}
function loadPgnSmart(chess, chunk) {
  try { chess.loadPgn(chunk); return; }
  catch (e) { chess.loadPgn(normalizeItalianSanPgn(chunk)); }
}
/* Risultato onesto: matto/stallo/materiale insufficiente sono fatti
   della posizione e vincono su tutto (un header spoofato non ribalta
   un matto). Triplice ripetizione e 50 mosse sono solo RECLAMABILI:
   se il PGN dichiara 1-0 (token o header) quel risultato resta, la
   patta reclamabile è solo un ripiego senza dichiarazione. */
function derivePgnResult(chess, chunk, headers) {
  try {
    if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
    if (chess.isStalemate() || chess.isInsufficientMaterial()) return '1/2-1/2';
  } catch (e) {}
  var movetext = String(chunk)
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ');
  var tokens = movetext.match(/(?:^|\s)(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/g);
  if (tokens && tokens.length) return tokens[tokens.length - 1].trim();
  var h = headers && headers.Result;
  if (['1-0', '0-1', '1/2-1/2', '*'].indexOf(h) >= 0) return h;
  try {
    if (chess.isDraw() || chess.isThreefoldRepetition()) return '1/2-1/2';
  } catch (e) {}
  return '*';
}
function validateFenStrict(fen) {
  if (typeof fen !== 'string') return 'FEN mancante.';
  var parts = fen.trim().split(/\s+/);
  if (parts.length !== 6) return 'FEN incompleta: servono 6 campi (posizione, turno, arrocco, en passant, semimosse, numero mossa).';
  var rows = parts[0].split('/');
  if (rows.length !== 8) return 'FEN non valida: la posizione deve avere 8 traverse.';
  var kings = { w: 0, b: 0 }, kingSq = {}, boardSq = {};
  for (var r = 0; r < 8; r++) {
    var file = 0;
    for (var i = 0; i < rows[r].length; i++) {
      var ch = rows[r][i];
      if (/[1-8]/.test(ch)) file += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
        boardSq['abcdefgh'[file] + (8 - r)] = ch;
        if (ch === 'K' || ch === 'k') { var col = ch === 'K' ? 'w' : 'b'; kings[col]++; kingSq[col] = [file, 7 - r]; }
        if ((ch === 'p' || ch === 'P') && (r === 0 || r === 7)) return 'FEN non valida: pedone in prima/ultima traversa.';
        file++;
      } else return 'FEN non valida: carattere non riconosciuto "' + ch + '".';
    }
    if (file !== 8) return 'FEN non valida: ogni traversa deve sommare a 8 case.';
  }
  if (kings.w !== 1 || kings.b !== 1) return 'FEN non valida: serve esattamente un re per colore.';
  if (Math.abs(kingSq.w[0] - kingSq.b[0]) <= 1 && Math.abs(kingSq.w[1] - kingSq.b[1]) <= 1)
    return 'FEN non valida: i re non possono essere adiacenti.';
  if (parts[1] !== 'w' && parts[1] !== 'b') return 'FEN non valida: il turno deve essere w o b.';
  if (!/^(-|[KQkq]{1,4})$/.test(parts[2])) return 'FEN non valida: campo arrocco errato.';
  if (parts[2] !== '-') {
    /* Arrocco fantasma: ogni diritto richiede re e torre sulle case
       giuste, e niente diritti duplicati. */
    var castleReq = { K: ['e1', 'K', 'h1', 'R'], Q: ['e1', 'K', 'a1', 'R'],
      k: ['e8', 'k', 'h8', 'r'], q: ['e8', 'k', 'a8', 'r'] };
    var seenCastle = {};
    for (var ci = 0; ci < parts[2].length; ci++) {
      var right = parts[2][ci], req = castleReq[right];
      if (seenCastle[right] || boardSq[req[0]] !== req[1] ||
          boardSq[req[2]] !== req[3])
        return 'FEN non valida: diritto di arrocco ' + right +
          ' senza re e torre sulle case giuste.';
      seenCastle[right] = true;
    }
  }
  if (!/^(-|[a-h][36])$/.test(parts[3])) return 'FEN non valida: campo en passant errato.';
  if (!/^\d+$/.test(parts[4]) || !/^[1-9]\d*$/.test(parts[5])) return 'FEN non valida: contatori errati.';
  var c = tryChess(fen.trim());
  if (!c) return 'FEN non valida.';
  /* il lato che NON deve muovere non puo' essere sotto scacco */
  var flipped = parts.slice(); flipped[1] = parts[1] === 'w' ? 'b' : 'w'; flipped[3] = '-';
  var cf = tryChess(flipped.join(' '));
  if (cf && cf.inCheck()) return 'FEN non valida: il lato che non deve muovere è sotto scacco.';
  return null;
}
function slimGrade(graded) {
  if (!graded) return null;
  var elo = graded.eloEst || null;
  return { grade: graded.grade, accuracy: graded.accuracy, acpl: graded.acpl || 0,
    elo: elo ? elo.elo : null, eloLow: elo ? elo.low : null, eloHigh: elo ? elo.high : null,
    counts: graded.counts || {}, phases: graded.phases || {},
    critical: (graded.critical || []).slice(0, 8),
    cappedByBlunder: !!graded.cappedByBlunder, reliable: graded.reliable !== false,
    significantMoves: typeof graded.significantMoves === 'number' ? graded.significantMoves : null };
}

/* ---------- stato ---------- */
function fallbackDefault() {
  return { version: 1, settings: { theme: { board: 'verde', pieces: 'classico' }, uiTheme: 'auto', boardTheme: 'verde', sound: true, vibrate: true, coords: true, level: 1300, sessionMin: 15, autoQueen: false, antiBlunder: true, analysisMs: 300, engineMaxMs: 3000, maiaElo: 1500, freeTc: 'nessuno' },
    profile: { puzzleRating: 1300, themeRatings: {}, sessions: 0, lastDay: null, streak: 0 },
    games: [], puzzles: { attempts: 0, solved: 0, byTheme: {}, review: [], seen: {} },
    openings: { progress: {} }, endgames: { done: {} }, mistakes: [],
    studyProgress: { games: {}, lessons: {} }, studies: [], personalPuzzles: [], friendGames: [],
    currentGame: null, stats: {}, botLadder: { unlocked: 1, beaten: [] }, importUsernames: { chesscom: '', lichess: '' } };
}
var state = fallbackDefault();
var storeRecovered = false;
var hydratePending = false; /* archivio grande non ancora caricato: export/reset/ripristino bloccati */
function heavyMismatchFlag() {
  return !!((state && state.heavyMismatch) ||
    (typeof window !== 'undefined' && window.__heavyMismatch) ||
    (CC.store && CC.store.heavyMismatch));
}
function hydrateGuard() {
  if (!hydratePending) return false;
  toast('Sto ancora caricando partite e progressi dall’archivio di questo dispositivo: ' +
    'aspetta qualche secondo, così export/reset/ripristino/cancellazioni/import ' +
    'non usano dati incompleti (la fusione dell’archivio li farebbe resuscitare).', 7000);
  return true;
}
/* Chiavi ausiliarie fuori dallo stato (note/varianti revisione, nome e
   ID ospite live): stessa pulizia del reset (store.clear) anche al
   ripristino backup, altrimenti note e nome vecchi sopravvivono. */
function clearAuxStorageKeys() {
  try {
    var keys = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && (k.indexOf('cc-review-') === 0 ||
          k === 'scacchi-coach-live-name' ||
          k === 'scacchi-coach-live-guest-id')) keys.push(k);
    }
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  } catch (e) {}
  try {
    var guestKeys = [];
    for (var j = 0; j < sessionStorage.length; j++) {
      var gk = sessionStorage.key(j);
      if (gk && gk.indexOf('cc-live-guest-') === 0) guestKeys.push(gk);
    }
    guestKeys.forEach(function (k) { try { sessionStorage.removeItem(k); } catch (e) {} });
  } catch (e) {}
}
/* Backup aux: note/varianti revisione (cc-review-v1-* + indice) e
   nome live vivono fuori dallo stato; senza includerli nel backup
   un ripristino su altro dispositivo li perdeva (clearAux li cancella
   e basta). Campo 'aux' a fianco di 'state' nel JSON: i vecchi
   backup senza aux importano come prima, i vecchi client ignorano
   il campo in piu'. Guest-id live NON incluso: e' per-stanza/sessione. */
function auxStorageKeyOk(k) {
  return k === 'cc-review-index-v1' || k === 'scacchi-coach-live-name' ||
    /^cc-review-v1-[A-Za-z0-9_-]{1,64}$/.test(k);
}
var lastAuxCollectDropped = 0; /* scarti ultimo collect: export li segnala */
function collectAuxStorage() {
  var aux = {}, total = 0;
  lastAuxCollectDropped = 0;
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k || !auxStorageKeyOk(k)) continue;
      var v = localStorage.getItem(k);
      if (typeof v !== 'string' || v.length > 1024 * 1024) {
        lastAuxCollectDropped++; continue;
      }
      if (Object.keys(aux).length >= 64 || total + v.length > 2 * 1024 * 1024) {
        lastAuxCollectDropped++; continue;
      }
      aux[k] = v; total += v.length;
    }
  } catch (e) {}
  return aux;
}
function restoreAuxStorage(aux) {
  if (!isObj(aux)) return 0;
  var restored = 0, total = 0;
  Object.keys(aux).forEach(function (k) {
    var v = aux[k];
    /* Backup ostile/corrotto: solo chiavi note/nome, solo stringhe,
       tetti su conteggio e dimensione (budget revisione ~1,5 MiB). */
    if (!auxStorageKeyOk(k) || typeof v !== 'string') return;
    if (v.length > 1024 * 1024 || restored >= 64 ||
        total + v.length > 2 * 1024 * 1024) return;
    if (k === 'scacchi-coach-live-name' && v.length > 128) return;
    try { localStorage.setItem(k, v); restored++; total += v.length; }
    catch (e) {}
  });
  return restored;
}
function loadState() {
  try {
    if (CC.store && CC.store.load) { var s = CC.store.load(); storeRecovered = !!(s && s.recovered) || !!(CC.store.recovered && CC.store.recovered()); if (s && typeof s === 'object') state = mergeState(s); return; }
  } catch (e) { /* corrotto: default */ }
  try {
    var raw = localStorage.getItem('scacchi-coach-v1');
    if (raw) state = mergeState(JSON.parse(raw));
  } catch (e) { state = fallbackDefault(); }
}
function mergeState(s) {
  var d = fallbackDefault();
  function deep(dst, src) { for (var k in src) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object' && !Array.isArray(dst[k])) deep(dst[k], src[k]); else dst[k] = src[k]; } return dst; }
  try { return repairState(deep(d, isObj(s) ? s : {})); } catch (e) { return d; }
}
/* Stato corrotto/vecchio non deve mai crashare l'app (in particolare Progressi,
   dove stanno export e reset): ripara tipi e range in modo difensivo. */
function repairState(st) {
  var d = fallbackDefault();
  if (!isObj(st)) return d;
  ['settings', 'profile', 'puzzles', 'openings', 'endgames', 'stats'].forEach(function (k) { if (!isObj(st[k])) st[k] = d[k]; });
  var s = st.settings;
  s.level = clamp(Math.round(numOr(s.level, 1300)), 600, 2800);
  s.sessionMin = [5, 15, 30].indexOf(s.sessionMin) >= 0 ? s.sessionMin : 15;
  if (typeof s.theme === 'string') { if (!s.uiTheme) s.uiTheme = s.theme; s.theme = { board: s.boardTheme || 'verde', pieces: 'classico' }; }
  if (!isObj(s.theme)) s.theme = { board: 'verde', pieces: 'classico' };
  if (['verde','marrone','legno','blu','grigio','viola','notte','contrasto'].indexOf(s.theme.board) < 0) s.theme.board = 'verde';
  if (['classico','contorno','pieno'].indexOf(s.theme.pieces) < 0) s.theme.pieces = 'classico';
  s.boardTheme = s.theme.board;
  if (s.uiTheme === 'dark') s.uiTheme = 'scuro';
  if (s.uiTheme === 'light') s.uiTheme = 'chiaro';
  if (['auto', 'scuro', 'chiaro'].indexOf(s.uiTheme) < 0) s.uiTheme = 'auto';
  if (!isObj(st.botLadder)) st.botLadder = { unlocked: 1, beaten: [] };
  st.botLadder.unlocked = clamp(Math.floor(numOr(st.botLadder.unlocked, 1)), 1, 8);
  var knownBotIds = (typeof BOTS !== 'undefined' && Array.isArray(BOTS))
    ? BOTS.map(function (b) { return b.id; }) : null;
  var seenBeaten = {};
  st.botLadder.beaten = (Array.isArray(st.botLadder.beaten) ? st.botLadder.beaten : [])
    .filter(function (x) {
      if (typeof x !== 'string' || seenBeaten[x]) return false;
      if (knownBotIds && knownBotIds.indexOf(x) < 0) return false;
      seenBeaten[x] = true; return true;
    }).slice(0, knownBotIds ? knownBotIds.length : 32);
  if (!isObj(st.importUsernames)) st.importUsernames = { chesscom:'', lichess:'' };
  st.importUsernames.chesscom = String(st.importUsernames.chesscom || '').slice(0,40);
  st.importUsernames.lichess = String(st.importUsernames.lichess || '').slice(0,40);
  s.analysisMs = [300, 1000, 2000, 5000, 10000].indexOf(s.analysisMs) >= 0 ? s.analysisMs : 300;
  s.engineMaxMs = [1000, 3000, 5000, 10000].indexOf(s.engineMaxMs) >= 0 ? s.engineMaxMs : 3000;
  s.maiaElo = clamp(Math.round(numOr(s.maiaElo, 1500) / 100) * 100, 600, 2600);
  s.freeTc = ['nessuno', '10+5', '5+3', '3+2'].indexOf(s.freeTc) >= 0 ? s.freeTc : 'nessuno';
  ['sound', 'vibrate', 'coords', 'autoQueen', 'antiBlunder'].forEach(function (k) { s[k] = !!s[k]; });
  var pr = st.profile;
  pr.puzzleRating = clamp(Math.round(numOr(pr.puzzleRating, 1300)), 400, 3200);
  pr.sessions = Math.max(0, Math.floor(numOr(pr.sessions, 0)));
  pr.streak = Math.max(0, Math.floor(numOr(pr.streak, 0)));
  if (!isObj(pr.themeRatings)) pr.themeRatings = {};
  var pz = st.puzzles;
  pz.attempts = Math.max(0, Math.floor(numOr(pz.attempts, 0)));
  pz.solved = Math.max(0, Math.floor(numOr(pz.solved, 0)));
  if (!isObj(pz.byTheme)) pz.byTheme = {};
  Object.keys(pz.byTheme).forEach(function (k) {
    var v = pz.byTheme[k];
    if (!isObj(v)) { delete pz.byTheme[k]; return; }
    v.attempts = Math.max(0, Math.floor(numOr(v.attempts, 0)));
    v.solved = Math.max(0, Math.floor(numOr(v.solved, 0)));
  });
  if (!Array.isArray(pz.review)) pz.review = [];
  pz.review = pz.review.filter(isObj);
  if (!isObj(pz.seen)) pz.seen = {};
  /* Migra in memoria i formati vecchi (timestamp nudo) a quello canonico. */
  Object.keys(pz.seen).forEach(function (k) {
    var v = pz.seen[k];
    if (typeof v === 'number' && isFinite(v)) pz.seen[k] = { at: v, success: false, hints: 0 };
    else if (!isObj(v)) delete pz.seen[k];
  });
  pr.lastDay = cleanDayKey(pr.lastDay);
  if (!isObj(st.openings.progress)) st.openings.progress = {};
  Object.keys(st.openings.progress).forEach(function (k) {
    st.openings.progress[k] = Math.max(0, Math.floor(numOr(st.openings.progress[k], 0)));
  });
  if (!isObj(st.endgames.done)) st.endgames.done = {};
  function fixMoves(g) {
    g.movesUci = (Array.isArray(g.movesUci) ? g.movesUci : []).filter(function (u) {
      return typeof u === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u);
    });
  }
  if (!Array.isArray(st.games)) st.games = [];
  st.games = st.games.filter(isObj);
  st.games.forEach(function (g) {
    fixMoves(g); delete g.moveAnalyses;
    if (g.grade !== null && !isObj(g.grade)) g.grade = null;
    if (g.startFen && !tryChess(g.startFen)) g.startFen = null;
    if (g.fromFenStart && !tryChess(g.fromFenStart)) g.fromFenStart = null;
  });
  if (!Array.isArray(st.mistakes)) st.mistakes = [];
  st.mistakes = st.mistakes.filter(function (m) { return isObj(m) && typeof m.fen === 'string' && !!tryChess(m.fen); });
  st.mistakes.forEach(function (m) {
    if (typeof m.bestUci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m.bestUci)) m.bestUci = null;
    m.due = numOr(m.due, now());
    m.reps = Math.max(0, Math.floor(numOr(m.reps, 0)));
  });
  /* Biblioteca di studio: tipi difensivi, i dettagli li valida lo store. */
  if (!isObj(st.studyProgress)) st.studyProgress = { games: {}, lessons: {} };
  if (!isObj(st.studyProgress.games)) st.studyProgress.games = {};
  if (!isObj(st.studyProgress.lessons)) st.studyProgress.lessons = {};
  Object.keys(st.studyProgress.games).forEach(function (k) {
    var v = st.studyProgress.games[k];
    if (!isObj(v)) { delete st.studyProgress.games[k]; return; }
    v.ply = Math.max(0, Math.floor(numOr(v.ply, 0)));
    v.done = !!v.done;
  });
  if (!Array.isArray(st.studies)) st.studies = [];
  st.studies = st.studies.filter(isObj);
  st.studies.forEach(function (s) { fixMoves(s); });
  if (!Array.isArray(st.personalPuzzles)) st.personalPuzzles = [];
  st.personalPuzzles = st.personalPuzzles.filter(function (p) {
    return isObj(p) && typeof p.fen === 'string' && !!tryChess(p.fen) &&
      Array.isArray(p.moves) && p.moves.length > 0;
  });
  st.personalPuzzles.forEach(function (p) {
    p.moves = p.moves.filter(function (u) {
      return typeof u === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u);
    });
  });
  st.personalPuzzles = st.personalPuzzles.filter(function (p) { return p.moves.length > 0; });
  if (!Array.isArray(st.friendGames)) st.friendGames = [];
  st.friendGames = st.friendGames.filter(function (g) {
    return isObj(g) && typeof g.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(g.id);
  }).slice(0, 50);
  st.friendGames.forEach(function (g) {
    if (!isObj(g.names)) g.names = {};
    g.names.w = cleanFriendName(g.names.w, 'Bianco');
    g.names.b = cleanFriendName(g.names.b, 'Nero');
    g.moves = (Array.isArray(g.moves) ? g.moves : []).filter(function (u) {
      return typeof u === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u);
    }).slice(0, 600);
    if (g.myColor !== 'w' && g.myColor !== 'b') g.myColor = null;
    g.offerDraw = !!g.offerDraw; g.drawAgreed = !!g.drawAgreed;
    if (g.offerBy !== 'w' && g.offerBy !== 'b') g.offerBy = null;
    if (g.resigned !== 'w' && g.resigned !== 'b') g.resigned = null;
    g.createdAt = numOr(g.createdAt, now()); g.updatedAt = numOr(g.updatedAt, g.createdAt);
  });
  if (st.currentGame !== null && !isObj(st.currentGame)) st.currentGame = null;
  if (isObj(st.currentGame)) {
    var cg = st.currentGame;
    fixMoves(cg);
    if (cg.playerColor !== 'w' && cg.playerColor !== 'b') cg.playerColor = 'w';
    if (cg.orientation !== 'w' && cg.orientation !== 'b') cg.orientation = cg.playerColor;
    if (typeof cg.level === 'number') cg.level = clamp(Math.round(cg.level), 600, 2800);
    if (cg.mode !== 'seria') cg.mode = 'allenamento';
    if (cg.startFen && !tryChess(cg.startFen)) cg.startFen = null;
    if (cg.fromFenStart && !tryChess(cg.fromFenStart)) cg.fromFenStart = null;
    if (cg.clocks !== null && !(isObj(cg.clocks) && isFinite(cg.clocks.w) && isFinite(cg.clocks.b))) cg.clocks = null;
    cg.hintsUsed = Math.max(0, Math.floor(numOr(cg.hintsUsed, 0)));
  }
  return st;
}
var saveTimer = null, warnedNotPersistent = false, lastSaveErrorToast = 0;
function warnNotPersistent() {
  if (warnedNotPersistent) return;
  try {
    if (CC.store && CC.store.isPersistent && CC.store.isPersistent() === false) {
      warnedNotPersistent = true;
      toast('Attenzione: il salvataggio su questo dispositivo non è persistente. Esporta spesso un backup da Progressi.', 6000);
    }
  } catch (e) {}
}
function persistNow() {
  var ok = true, info = null;
  try {
    if (CC.store && CC.store.save) {
      ok = CC.store.save(state, true);
      if (CC.store.lastSaveInfo) info = CC.store.lastSaveInfo();
      if (ok !== false && !(info && info.trimmed && info.ok) &&
          CC.store.lastError && CC.store.lastError()) ok = false;
    } else localStorage.setItem('scacchi-coach-v1', JSON.stringify(state));
  } catch (e) { ok = false; }
  warnNotPersistent();
  if (now() - lastSaveErrorToast > 10000) {
    var droppedCache = info ? (info.droppedCache || info.droppedAnalysisCaches || 0) : 0;
    if (info && info.reason === 'conflitto-altra-scheda') {
      lastSaveErrorToast = now();
      toast('Dati aggiornati in un\'altra scheda: ricarica la pagina per non perdere le modifiche.', 8000);
    } else if (info && info.trimmed && info.ok &&
        ((info.droppedGames || 0) > 0 || (info.droppedMistakes || 0) > 0 ||
         (info.droppedStudies || 0) > 0 || (info.droppedPuzzles || 0) > 0 ||
         (info.droppedFriend || 0) > 0 || droppedCache > 0 ||
         (info.droppedPgn || 0) > 0 ||
         (info.droppedExplorations || 0) > 0 ||
         (info.droppedSeenReview || 0) > 0)) {
      /* Trim per quota riuscito ma con perdite: dirlo esplicitamente,
         non un generico "salvataggio non riuscito" a cose fatte. */
      lastSaveErrorToast = now();
      var lost = [];
      if (info.droppedGames) lost.push(info.droppedGames + ' partite');
      if (info.droppedMistakes) lost.push(info.droppedMistakes + ' errori');
      if (info.droppedStudies) lost.push(info.droppedStudies + ' studi');
      if (info.droppedPuzzles) lost.push(info.droppedPuzzles + ' puzzle personali');
      if (info.droppedFriend) lost.push(info.droppedFriend + ' partite con amici');
      if (droppedCache) lost.push(droppedCache + ' analisi salvate (cache)');
      if (info.droppedPgn) lost.push(info.droppedPgn + ' PGN salvati');
      if (info.droppedExplorations) lost.push(info.droppedExplorations + ' esplorazioni/varianti salvate');
      if (info.droppedSeenReview) lost.push(info.droppedSeenReview + ' record puzzle (visti/ripasso)');
      toast('Spazio pieno: per salvare ho dovuto cancellare ' + lost.join(', ') +
        '. Esporta un backup da Progressi.', 8000);
    } else if (ok === false) {
      lastSaveErrorToast = now();
      toast('Salvataggio non riuscito (spazio pieno?): esporta un backup da Progressi.', 6000);
    }
  }
  return ok;
}
function save(immediate) {
  if (immediate) { clearTimeout(saveTimer); saveTimer = null; persistNow(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(function () { saveTimer = null; persistNow(); }, 250);
}
/* Hook della partita in corso: allinea l'orologio (tempo trascorso
   dall'ultima mossa) allo stato prima del salvataggio su chiusura. */
var activeClockFlush = null;
function flushSave(force) {
  var clockChanged = false;
  if (activeClockFlush) { try { clockChanged = !!activeClockFlush(); } catch (e) {} }
  /* Sempre, non solo con timer pendente: i leggeri vanno in
   * localStorage subito e la coda pesanti IndexedDB viene forzata,
   * così chiusura/riparazione/aggiornamento non perdono l'ultima
   * partita o analisi. */
  if (force === true || saveTimer || clockChanged) {
    clearTimeout(saveTimer); saveTimer = null;
    persistNow();
  }
  try {
    if (CC.store && CC.store.flushHeavy)
      return Promise.resolve(CC.store.flushHeavy()).catch(function () {});
  } catch (e) {}
  return Promise.resolve();
}
function settings() { return state.settings || (state.settings = fallbackDefault().settings); }
function boardThemeName() {
  var t = settings().theme;
  var v = isObj(t) ? t.board : settings().boardTheme;
  return ['verde','marrone','legno','blu','grigio','viola','notte','contrasto'].indexOf(v) >= 0 ? v : 'verde';
}
function pieceSetName() {
  var t = settings().theme;
  var v = isObj(t) ? t.pieces : 'classico';
  return ['classico','contorno','pieno'].indexOf(v) >= 0 ? v : 'classico';
}
function setBoardTheme(board, pieces) {
  var s = settings();
  if (!isObj(s.theme)) s.theme = { board: 'verde', pieces: 'classico' };
  if (board) s.theme.board = board;
  if (pieces) s.theme.pieces = pieces;
  s.boardTheme = s.theme.board; s.piecesTheme = s.theme.pieces;
  $$('.board').forEach(function (b) {
    b.className = b.className.replace(/theme-\S+/g, 'theme-' + boardThemeName())
      .replace(/pieces-\S+/g, 'pieces-' + pieceSetName());
    if (!/pieces-/.test(b.className)) b.className += ' pieces-' + pieceSetName();
  });
}
function applyTheme() {
  var s = settings();
  var t = s.uiTheme || s.appTheme || (typeof s.theme === 'string' ? s.theme : 'auto');
  var dark = true;
  if (t === 'chiaro' || t === 'light') dark = false;
  else if (t === 'auto' && window.matchMedia) dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  /* Barra del browser/PWA allineata al tema scelto (anche manuale,
     non solo prefers-color-scheme): aggiorna tutti i meta. */
  $$('meta[name="theme-color"]').forEach(function (m) {
    m.setAttribute('content', dark ? '#101613' : '#f3f1e7');
  });
}

/* ---------- feedback sonoro/vibrazione ---------- */
var audioCtx = null;
function beep(freq, dur) {
  if (!settings().sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    var o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = freq; o.type = 'sine'; g.gain.setValueAtTime(0.12, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) {}
}
function feedback(kind) {
  if (settings().vibrate && navigator.vibrate) { try { navigator.vibrate(kind === 'capture' || kind === 'check' ? [25, 40, 25] : 18); } catch (e) {} }
  beep(kind === 'check' ? 880 : kind === 'capture' ? 520 : kind === 'good' ? 740 : kind === 'bad' ? 220 : 440, 0.12);
}
/* Annunci screen reader (aria-live polite): mossa avversario,
   scacco, risultato. Il toast resta assertive per gli avvisi. */
var announceTimer = null;
function announce(msg) {
  var el = $('#sr-live'); if (!el || !msg) return;
  if (announceTimer) clearTimeout(announceTimer);
  el.textContent = '';
  announceTimer = setTimeout(function () {
    announceTimer = null; el.textContent = msg;
  }, 40);
}
function clearAnnounce() {
  if (announceTimer) { clearTimeout(announceTimer); announceTimer = null; }
  var el = $('#sr-live'); if (el) el.textContent = '';
}
function toast(msg, ms) {
  var root = $('#toast-root'); if (!root) return;
  var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; root.appendChild(el);
  setTimeout(function () { el.remove(); }, ms || 3200);
}
/* 16: nuovo esercizio/partita: scroll alla board (o all’inizio) e
   focus non invasivo su titolo/stato, per tastiera e screen reader. */
function revealStart(root, focusSelector) {
  if (!root || !root.querySelector) return;
  try {
    var focusEl = focusSelector ? $(focusSelector, root)
      : root.querySelector('h1,h2,[aria-live="polite"]');
    var scrollEl = root.querySelector('.board-wrap') || focusEl || root;
    if (scrollEl && scrollEl.scrollIntoView) scrollEl.scrollIntoView({ block: 'start' });
    if (focusEl) {
      if (!focusEl.hasAttribute('tabindex')) focusEl.setAttribute('tabindex', '-1');
      try { focusEl.focus({ preventScroll: true }); } catch (e) { focusEl.focus(); }
    }
  } catch (e) {}
}
/* Focus perso dopo un re-render (pulsante rimosso/disabilitato):
   ripristinalo solo se era perso, mai rubarlo a un controllo vivo
   (flussi touch: niente salti di focus/scroll a sorpresa). */
function focusIsLost() {
  var a = document.activeElement;
  return !a || a === document.body || !a.isConnected || !!a.disabled;
}
function refocusAfterRender(root, selector) {
  if (!root || !focusIsLost()) return;
  var el = selector ? $(selector, root)
    : root.querySelector('h1,h2,[aria-live="polite"]');
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
}
/* Re-render totale di una view (amico-link draw()): cattura il focus
   prima di distruggere il DOM e ripristinalo dopo, come gia' fa il
   draw() live. Focus fuori dalla view: non si ruba nulla. */
function captureFocusIn(root, board) {
  var ae = document.activeElement;
  if (!ae || !root || !root.contains || !root.contains(ae)) return null;
  if (ae.id) {
    var saved = { id: ae.id };
    if ((ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') &&
        typeof ae.value === 'string') saved.value = ae.value;
    return saved;
  }
  if (ae.dataset && ae.dataset.sq) return { sq: ae.dataset.sq };
  if (board && board.squaresEl && board.squaresEl.contains(ae))
    return { sq: board.focusSq };
  return null;
}
function restoreFocusIn(root, saved, fallbackSelector) {
  if (!root || !saved) return false;
  var el = null;
  try {
    el = saved.id ? $('#' + saved.id, root)
      : saved.sq ? root.querySelector('[data-sq="' + saved.sq + '"]') : null;
  } catch (e) {}
  if ((!el || el.disabled) && fallbackSelector) {
    try { el = $(fallbackSelector, root); } catch (e) { el = null; }
  }
  if (!el || el.disabled || !el.focus) return false;
  if (typeof saved.value === 'string' && 'value' in el &&
      el.value !== saved.value) el.value = saved.value;
  try { el.focus({ preventScroll: true }); }
  catch (e) { try { el.focus(); } catch (e2) { return false; } }
  return true;
}
function focusCtaIfLost(el) {
  if (el && !el.disabled && focusIsLost()) {
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
  }
}
/* Barra di progresso: larghezza e aria-valuenow sempre insieme. */
function setBarPct(bar, pct) {
  if (!bar) return;
  var v = clamp(Math.round(numOr(pct, 0)), 0, 100);
  bar.style.width = v + '%';
  var wrap = bar.parentElement;
  if (wrap && wrap.getAttribute && wrap.getAttribute('role') === 'progressbar')
    wrap.setAttribute('aria-valuenow', String(v));
}
/* 17: autoscroll liste solo se l’utente era già vicino al fondo. */
function listNearBottom(el) {
  return !el || (el.scrollHeight - el.scrollTop - el.clientHeight < 80);
}
function autoscrollList(el, wasNearBottom) {
  if (el && wasNearBottom) el.scrollTop = el.scrollHeight;
}
var modalOnClose = null, modalPrevFocus = null, modalFocusStack = [];
var modalScrollLockDepth = 0, modalPrevBodyOverflow = null;
function lockModalScroll() {
  if (modalScrollLockDepth > 0) { modalScrollLockDepth++; return; }
  modalScrollLockDepth = 1;
  try {
    if (document.body) {
      modalPrevBodyOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
    }
  } catch (e) {}
}
function unlockModalScroll(force) {
  if (force) modalScrollLockDepth = 0;
  else if (modalScrollLockDepth > 0) modalScrollLockDepth--;
  if (modalScrollLockDepth > 0) return;
  try {
    if (document.body && modalPrevBodyOverflow != null)
      document.body.style.overflow = modalPrevBodyOverflow;
  } catch (e) {}
  modalPrevBodyOverflow = null;
}
function modalTrapKeydown(e) {
  var root = $('#modal-root');
  var box = root && root.querySelector ? root.querySelector('.modal') : null;
  if (!box) return;
  if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
  if (e.key !== 'Tab') return;
  var f = $$('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])', box)
    .filter(function (x) { return !x.disabled; });
  if (!f.length) { e.preventDefault(); return; }
  var first = f[0], last = f[f.length - 1];
  if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
function modal(html, onClose) {
  var root = $('#modal-root');
  if (modalOnClose) { var prev = modalOnClose; modalOnClose = null; try { prev(); } catch (e) {} } /* seconda modale: la prima si chiude risolta, mai orfana */
  /* Stack dei focus precedenti: se il focus attuale è body/disconnesso
     o dentro la modale precedente (promozione -> anti-blunder), si
     eredita l’ultimo bersaglio valido invece di perdere il focus. */
  var active = document.activeElement;
  var inherited = modalFocusStack.length
    ? modalFocusStack[modalFocusStack.length - 1] : null;
  if (!active || active === document.body || !active.isConnected ||
      (root && root.contains && root.contains(active)))
    active = (inherited && inherited.isConnected) ? inherited : null;
  if (root && root.firstChild && modalFocusStack.length)
    modalFocusStack.pop(); /* modale sostituita: la sua entry non resta orfana */
  modalFocusStack.push(active || null);
  modalPrevFocus = active || null;
  modalOnClose = onClose || null;
  if (!(root && root.firstChild) && modalScrollLockDepth === 0) lockModalScroll(); /* sostituzione: lock gia' attivo, niente doppio conteggio */
  document.addEventListener('keydown', modalTrapKeydown, true);
  root.innerHTML = '<div class="modal-back"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
  var back = root.firstChild, box = back.querySelector('.modal');
  var title = box.querySelector('h1,h2,h3');
  if (title) { if (!title.id) title.id = 'modal-title'; box.setAttribute('aria-labelledby', title.id); }
  else box.setAttribute('aria-label', 'Finestra di dialogo');
  back.addEventListener('pointerdown', function (e) { if (e.target === back) closeModal(); });
  /* Trap Tab/Escape su document (modalTrapKeydown): vale anche se il
     focus è finito su body tra una modale e l’altra. */
  var focusEl = box.querySelector('button,input,select,textarea') || box;
  if (focusEl === box) box.setAttribute('tabindex', '-1');
  setTimeout(function () { try { focusEl.focus(); } catch (e) {} }, 0);
  return box;
}
function modalOpen() { var r = $('#modal-root'); return !!(r && r.firstChild); }
function closeModal() {
  var r = $('#modal-root'), h = modalOnClose;
  var wasOpen = !!(r && r.firstChild) || modalFocusStack.length > 0;
  modalOnClose = null;
  if (!wasOpen) { unlockModalScroll(true); if (h) h(); return; } /* nessuna modale: niente furto di focus */
  if (r) r.innerHTML = '';
  unlockModalScroll(); /* ultima modale chiusa: scroll ripristinato */
  document.removeEventListener('keydown', modalTrapKeydown, true);
  /* Ripristina l’ultimo focus ancora connesso dello stack; elementi
     disconnessi (board ridisegnata) si saltano, con fallback alla
     casa focalizzabile della board o al titolo: mai focus su body. */
  var target = modalFocusStack.length ? modalFocusStack.pop() : modalPrevFocus;
  while (target && !target.isConnected && modalFocusStack.length)
    target = modalFocusStack.pop();
  if (!target || !target.isConnected)
    target = document.querySelector('.board [data-sq][tabindex="0"]') ||
      document.querySelector('#view h1');
  modalPrevFocus = modalFocusStack.length
    ? modalFocusStack[modalFocusStack.length - 1] : null;
  if (target && target.isConnected && target.focus) {
    if (target.tagName === 'H1' && !target.hasAttribute('tabindex'))
      target.setAttribute('tabindex', '-1');
    try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) {} }
  }
  if (h) h();
}
function confirmModal(title, body, okLabel) {
  return new Promise(function (resolve) {
    var m = modal('<h2 style="margin-top:0">' + esc(title) + '</h2><p>' + body + '</p>' +
      '<div class="grid2" style="margin-top:16px"><button class="btn" data-x="no">Annulla</button>' +
      '<button class="btn primary" data-x="yes">' + esc(okLabel || 'Conferma') + '</button></div>',
      function () { resolve(false); });
    m.querySelector('[data-x="no"]').onclick = function () { modalOnClose = null; closeModal(); resolve(false); };
    m.querySelector('[data-x="yes"]').onclick = function () { modalOnClose = null; closeModal(); resolve(true); };
  });
}
/* Nuova partita: se ce n'è una in corso con mosse, chiedere prima di
   sovrascriverla. Partita appena creata (0 mosse): nessuna conferma. */
function confirmOverwriteCurrentGame() {
  var cur = state.currentGame;
  var n = cur ? gameMovesUci(cur).length : 0;
  if (!cur || !n) return Promise.resolve(true);
  return confirmModal('Sovrascrivere la partita in corso?',
    'Hai una partita in corso (' + n +
    (n === 1 ? ' semimossa' : ' semimosse') +
    '): iniziandone una nuova verrà sostituita e non potrai riprenderla.',
    'Nuova partita');
}

/* ---------- coach/engine con fallback difensivo ---------- */
function winPct(cp) {
  if (CC.coach && CC.coach.winPct) { try { return CC.coach.winPct(cp); } catch (e) {} }
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamp(cp, -1500, 1500))) - 1);
}
function cpOfLine(line) {
  if (!line) return 0;
  /* mate=0: lato mattato non deducibile, niente -1500 inventato:
     vale il cp se c'e', altrimenti 0 (come evalText: 'Matto'). */
  if (line.mate === 0) return typeof line.cp === 'number' ? line.cp : 0;
  if (line.mate != null) return line.mate > 0 ? 1500 - Math.min(400, Math.abs(line.mate) * 10) : -1500 + Math.min(400, Math.abs(line.mate) * 10);
  return line.cp || 0;
}
function engineReady() { return !!(CC.engine && CC.engine.analyze); }
function engineErrorText(err) {
  if (!err) return '';
  var kinds = {
    'fetch-wasm': 'download del motore non riuscito',
    'fetch-wasm-timeout': 'download del motore troppo lento',
    'handshake-timeout': 'Stockfish non ha risposto all’avvio',
    'search-timeout': 'Stockfish non ha risposto nella ricerca',
    'incomplete': 'Stockfish ha risposto senza valutazione',
    'worker': 'errore del worker Stockfish',
    'fetch-worker': 'worker Stockfish scaricato troncato/non valido',
    'timeout': 'timeout totale del motore',
    'handshake': 'avvio Stockfish fallito'
  };
  return kinds[err.kind] || err.message || 'Stockfish non disponibile';
}
var swAppVersion = null;
function updateEngineLabel(kind) {
  var status = $('#engine-status');
  if (!status) return;
  if (!kind && CC.engine && CC.engine.lastEngine) kind = CC.engine.lastEngine();
  var versionNote = swAppVersion ? ' Versione app ' + swAppVersion + '.' : '';
  if (!kind) {
    if (versionNote) status.title = 'Motore in verifica.' + versionNote;
    return;
  }
  /* Live region (index.html): riscrivere lo stesso testo a ogni
     ricerca lo farebbe riannunciare; annuncia solo il cambio. */
  var label = kind === 'stockfish' ? 'Stockfish attivo ✓' : 'motore di riserva';
  if (status.textContent !== label) status.textContent = label;
  if (kind === 'stockfish') {
    status.title = 'Stockfish è attivo e ha calcolato l’ultima ricerca.' + versionNote;
  } else {
    var err = CC.engine && CC.engine.lastEngineError ? CC.engine.lastEngineError() : null;
    status.title = 'Motore di riserva attivo' + (err ? ': ' + engineErrorText(err) : '') +
      '. Stockfish verrà riprovato automaticamente.' + versionNote;
  }
}
function syncEngineLabel() {
  if (CC.engine && CC.engine.lastEngine) updateEngineLabel(CC.engine.lastEngine());
}

/* ---------- aggiornamenti service worker ----------
   Il SW serve tutto cache-first per evitare skew index/asset: senza un
   flusso esplicito, però, una nuova versione può restare "waiting" a
   lungo (profilo vecchio bloccato su motore di riserva, profilo nuovo
   ok). Qui forziamo controlli freschi di sw.js, applichiamo subito se
   non c'è una partita attiva e rimandiamo in modo esplicito se c'è.
   localStorage (partite/progressi) non viene toccato dal reload. */
var liveGameActive = false;
function createServiceWorkerUpdateManager(deps) {
  deps = deps || {};
  var nav = deps.navigatorObj || (typeof navigator !== 'undefined' ? navigator : null);
  var loc = deps.locationObj || (typeof location !== 'undefined' ? location : null);
  var sessionStore = deps.sessionStorageObj ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  var localStore = deps.localStorageObj ||
    (typeof localStorage !== 'undefined' ? localStorage : null);
  var toastFn = deps.toast || function () {};
  var hasActiveGame = deps.hasActiveGame || function () { return false; };
  var flushFn = deps.flushSave || function () {};
  var saveFn = deps.save || function () {};
  var onStatus = deps.onStatus || function () {};
  var reloadFn = deps.reload || function () {
    if (loc && loc.reload) loc.reload();
  };
  var fetchFn = deps.fetchFn ||
    (typeof fetch !== 'undefined' ? fetch : null);
  var MessageChannelCtor = deps.MessageChannelCtor ||
    (typeof MessageChannel !== 'undefined' ? MessageChannel : null);
  var nowFn = deps.now || function () { return Date.now(); };
  var setTimeoutFn = deps.setTimeoutFn || setTimeout;
  var clearTimeoutFn = deps.clearTimeoutFn || clearTimeout;
  var throttleMs = deps.throttleMs == null ? 3600000 : deps.throttleMs; /* check visibilità/online: max 1/h; freddo e manuale forzano */

  var RELOAD_GUARD_KEY = 'scacchi-coach-sw-reload-once';
  var PENDING_KEY = 'scacchi-coach-sw-update-pending';
  var INSTALL_FAIL_KEY = 'scacchi-coach-sw-install-failed';
  var INSTALL_FAIL_BACKOFF_MS = 24 * 3600000;

  var registration = null;
  var waitingWorker = null;
  var installingWorker = null;
  var currentVersion = null;
  var waitingVersion = null;
  var statusCode = 'idle';
  var statusText = 'Verifica aggiornamenti…';
  var started = false;
  var applying = false;
  var reloading = false;
  var pendingReload = false;
  var lastCheckAt = 0;
  var checkPromise = null;
  var deferredToastShown = false;
  var precacheToastShown = false;
  var blockedToastShown = false;
  var afterGameToastShown = false;
  var afterGameTimer = null;
  var applyFallbackTimer = null;
  var settledCheckDone = false;
  var hadControllerAtStart = null; /* null finche' start() non lo rileva */

  function storageGet(store, key) {
    try { return store ? store.getItem(key) : null; } catch (e) { return null; }
  }
  function storageSet(store, key, value) {
    try { if (store) store.setItem(key, String(value)); } catch (e) {}
  }
  function storageRemove(store, key) {
    try { if (store) store.removeItem(key); } catch (e) {}
  }
  function installFailBackoff() {
    try {
      var info = JSON.parse(storageGet(localStore, INSTALL_FAIL_KEY) || 'null');
      if (info && isFinite(info.until) && info.until > nowFn()) return info;
    } catch (e) {}
    return null;
  }
  function recordInstallFailure(worker) {
    /* Solo aggiornamenti (controller presente): un primo install
       fallito offline deve poter riprovare subito. Versione del
       worker fallito se risponde, altrimenti 'unknown': in entrambi
       i casi niente update forzato automatico per ~24h (ogni retry
       riscarica tutto il precache). Check manuale bypassa. */
    if (!controller()) return;
    queryVersion(worker).then(function (v) {
      storageSet(localStore, INSTALL_FAIL_KEY, JSON.stringify({
        version: v || 'unknown', at: nowFn(),
        until: nowFn() + INSTALL_FAIL_BACKOFF_MS
      }));
    }).catch(function () {});
  }
  function snapshot() {
    return {
      status: statusCode,
      statusText: statusText,
      currentVersion: currentVersion,
      waitingVersion: waitingVersion,
      hasWaiting: !!waitingWorker,
      pendingReload: pendingReload,
      applying: applying,
      registration: registration
    };
  }
  function setStatus(code, text) {
    statusCode = code;
    statusText = text;
    try { onStatus(snapshot()); } catch (e) {}
  }
  function supported() {
    /* Build a file singolo: niente SW da registrare (il flag e'
       iniettato da build_single), gli aggiornamenti non esistono. */
    var win = deps.windowObj ||
      (typeof window !== 'undefined' ? window : null);
    if (win && win.__CC_SINGLE_FILE) return false;
    return !!(nav && nav.serviceWorker && loc &&
      (loc.protocol === 'http:' || loc.protocol === 'https:'));
  }
  function controller() {
    return nav && nav.serviceWorker ? nav.serviceWorker.controller : null;
  }
  function queryVersion(worker) {
    if (!worker || !worker.postMessage || !MessageChannelCtor)
      return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      var channel;
      try { channel = new MessageChannelCtor(); }
      catch (e) { resolve(null); return; }
      var timer = setTimeoutFn(function () {
        if (!done) { done = true; resolve(null); }
      }, 900);
      channel.port1.onmessage = function (event) {
        if (done) return;
        done = true;
        clearTimeoutFn(timer);
        var data = event && event.data;
        resolve(data && data.type === 'APP_VERSION' && data.version
          ? String(data.version) : null);
      };
      try {
        worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
      } catch (e) {
        if (!done) { done = true; clearTimeoutFn(timer); resolve(null); }
      }
    });
  }
  function versionFromPrecacheStatus() {
    /* Le versioni vecchie del SW non rispondono a GET_VERSION, ma
       servono precache-status.json dalla propria cache: è la versione
       realmente attiva in quel profilo. */
    if (!fetchFn || !controller()) return Promise.resolve(null);
    return Promise.resolve()
      /* Niente cache:'no-store': bypasserebbe il SW e leggerebbe la
         versione sul server, non quella attiva in questo profilo. */
      .then(function () { return fetchFn('precache-status.json'); })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (j) { return j && j.version ? String(j.version) : null; })
      .catch(function () { return null; });
  }
  function refreshVersions() {
    var jobs = [];
    var active = controller() || (registration && registration.active);
    if (active) {
      jobs.push(queryVersion(active).then(function (v) {
        if (v) { currentVersion = v; setStatus(statusCode, statusText); return v; }
        return versionFromPrecacheStatus().then(function (fallback) {
          if (fallback) { currentVersion = fallback; setStatus(statusCode, statusText); }
          return fallback;
        });
      }));
    }
    if (waitingWorker) {
      jobs.push(queryVersion(waitingWorker).then(function (v) {
        if (v) { waitingVersion = v; setStatus(statusCode, statusText); }
        return v;
      }));
    }
    return Promise.all(jobs);
  }
  function clearPendingAndGuardIfSettled() {
    /* Solo dopo un controllo completato: prima, un waiting non ancora
       esposto dalla registration non deve far perdere il guard anti-loop. */
    if (!settledCheckDone) return;
    if (waitingWorker || installingWorker || pendingReload || applying) return;
    storageRemove(localStore, PENDING_KEY);
    storageRemove(sessionStore, RELOAD_GUARD_KEY);
    deferredToastShown = false;
    blockedToastShown = false;
  }
  function inspectRegistration() {
    if (!registration) return;
    if (registration.waiting && controller()) {
      handleWaiting(registration.waiting, false);
      return;
    }
    if (registration.installing) {
      watchInstalling(registration.installing);
      setStatus('installing', 'Aggiornamento in download…');
      return;
    }
    if (!pendingReload && !applying)
      setStatus('current', 'Nessun aggiornamento in attesa.');
    clearPendingAndGuardIfSettled();
    refreshVersions();
  }
  function watchInstalling(worker) {
    if (!worker || installingWorker === worker) return;
    installingWorker = worker;
    if (worker.addEventListener) {
      worker.addEventListener('statechange', function () {
        if (worker.state === 'installed') {
          installingWorker = null;
          storageRemove(localStore, INSTALL_FAIL_KEY);
          if (controller()) handleWaiting(registration && registration.waiting || worker, false);
          else {
            setStatus('installed', 'App pronta anche offline.');
            clearPendingAndGuardIfSettled();
            refreshVersions();
          }
        } else if (worker.state === 'redundant') {
          installingWorker = null;
          recordInstallFailure(worker);
          if (!waitingWorker && !pendingReload)
            setStatus('current', 'Nessun aggiornamento in attesa.');
        }
      });
    }
  }
  function deferForGame() {
    afterGameToastShown = false;
    storageSet(localStore, PENDING_KEY, nowFn());
    setStatus('deferred-game',
      'Aggiornamento pronto: verrà applicato a fine partita/analisi o alla prossima apertura.');
    if (!deferredToastShown) {
      deferredToastShown = true;
      toastFn('Aggiornamento pronto: non interrompo la partita. ' +
        'Verrà applicato a fine partita/analisi o alla prossima apertura; ' +
        'puoi controllarlo da Progressi.', 8000);
    }
    return false;
  }
  function reloadOnce() {
    if (reloading) return false;
    reloading = true;
    storageRemove(localStore, PENDING_KEY);
    /* save PRIMA del flush: save(true) riaccoda i pesanti (800 ms),
       il flush subito dopo li forza: l'ultimo persist e' su disco
       prima del reload. Se flushFn non ritorna una Promise (test/
       vecchi caller) il comportamento resta sincrono come prima. */
    try { saveFn(true); } catch (e) {}
    var flushed = null;
    try { flushed = flushFn(); } catch (e) {}
    setStatus('reloading', 'Aggiornamento applicato: ricarico l’app…');
    if (flushed && typeof flushed.then === 'function') {
      var done = false;
      var goReload = function () { if (!done) { done = true; reloadFn(); } };
      var timer = setTimeoutFn(goReload, 2500); /* mai bloccati sul flush */
      Promise.resolve(flushed).then(function () {
        if (timer) clearTimeoutFn(timer);
        goReload();
      }, function () {
        if (timer) clearTimeoutFn(timer);
        goReload();
      });
    } else reloadFn();
    return true;
  }
  function applyWaiting(manual) {
    if (pendingReload && !waitingWorker) {
      if (hasActiveGame()) return deferForGame();
      storageSet(sessionStore, RELOAD_GUARD_KEY, nowFn());
      return reloadOnce();
    }
    if (!waitingWorker) return false;
    if (applying || reloading) return true;
    if (hasActiveGame()) return deferForGame();
    if (!manual && storageGet(sessionStore, RELOAD_GUARD_KEY)) {
      setStatus('blocked-loop',
        'Aggiornamento pronto ma non ricarico di nuovo in automatico: ' +
        'applicalo da Progressi.');
      if (!blockedToastShown) {
        blockedToastShown = true;
        toastFn('Aggiornamento pronto: per evitare ricariche ripetute, ' +
          'applicalo da Progressi → Versione e aggiornamenti.', 8000);
      }
      return false;
    }
    applying = true;
    storageSet(sessionStore, RELOAD_GUARD_KEY, nowFn());
    storageRemove(localStore, PENDING_KEY);
    setStatus('applying', 'Applico l’aggiornamento…');
    try { saveFn(true); } catch (e) {}
    try { flushFn(); } catch (e) {}
    try { waitingWorker.postMessage({ type: 'SKIP_WAITING' }); }
    catch (e) {
      applying = false;
      setStatus('error', 'Aggiornamento non applicato: riprova da Progressi.');
      return false;
    }
    /* controllerchange è il segnale normale. Se non arriva (worker già
       attivo, browser lento), una sola ricarica di ripiego: il guard in
       sessionStorage impedisce il loop se la versione resta waiting. */
    if (applyFallbackTimer) clearTimeoutFn(applyFallbackTimer);
    applyFallbackTimer = setTimeoutFn(function () {
      if (applying && !reloading) reloadOnce();
    }, 8000);
    return true;
  }
  function handleWaiting(worker, manual) {
    if (!worker) return false;
    waitingWorker = worker;
    pendingReload = false;
    refreshVersions();
    if (!controller()) {
      setStatus('installed', 'App pronta anche offline.');
      return false;
    }
    setStatus('waiting', 'Aggiornamento pronto.');
    return applyWaiting(!!manual);
  }
  function maybeApply(reason) {
    if (waitingWorker) return handleWaiting(waitingWorker, false);
    if (pendingReload) return applyWaiting(false);
    return false;
  }
  function cancelScheduledAfterGame() {
    if (afterGameTimer) clearTimeoutFn(afterGameTimer);
    afterGameTimer = null;
  }
  function scheduleAfterGame() {
    if (!waitingWorker && !pendingReload) return false;
    if (afterGameTimer) clearTimeoutFn(afterGameTimer);
    if (!afterGameToastShown) {
      afterGameToastShown = true;
      toastFn('Partita finita: applico l’aggiornamento tra pochi secondi. ' +
        'Inizia subito una rivincita o l’analisi per rimandarlo.', 8000);
    }
    afterGameTimer = setTimeoutFn(function () {
      afterGameTimer = null;
      /* Se nel frattempo è partita una rivincita, hasActiveGame()
         rimanda di nuovo senza interromperla. */
      maybeApply('after-game');
    }, deps.afterGameDelayMs == null ? 8000 : deps.afterGameDelayMs);
    return true;
  }
  function check(force, opts) {
    if (!supported()) {
      setStatus('unsupported', 'Aggiornamenti offline non disponibili in questo browser.');
      return Promise.resolve(snapshot());
    }
    if (!registration) return Promise.resolve(snapshot());
    var backoff = !(opts && opts.manual) ? installFailBackoff() : null;
    if (backoff) {
      if (!waitingWorker && !pendingReload)
        setStatus('install-failed-backoff',
          'Ultimo aggiornamento non installato (versione ' +
          (backoff.version || 'sconosciuta') + '): non forzo nuovi ' +
          'tentativi automatici per circa 24 ore (il browser può ' +
          'comunque riprovare da solo alla riapertura); controlla ora ' +
          'da Progressi per riprovare subito.');
      return Promise.resolve(snapshot());
    }
    var t = nowFn();
    if (!force && t - lastCheckAt < throttleMs)
      return checkPromise || Promise.resolve(snapshot());
    if (checkPromise && !force) return checkPromise;
    lastCheckAt = t;
    setStatus(waitingWorker ? 'waiting' : 'checking',
      waitingWorker ? 'Aggiornamento pronto.' : 'Controllo aggiornamenti…');
    var p;
    try { p = registration.update(); }
    catch (e) { p = Promise.reject(e); }
    checkPromise = Promise.resolve(p).then(function () {
      checkPromise = null;
      settledCheckDone = true;
      inspectRegistration();
      return refreshVersions().then(function () { return snapshot(); });
    }).catch(function () {
      checkPromise = null;
      lastCheckAt = 0; /* fallito (offline): il ritorno online riprova subito, niente throttle 1h */
      if (!waitingWorker && !pendingReload)
        setStatus('check-failed',
          'Controllo aggiornamenti non riuscito (rete assente?): riprovo alla prossima apertura.');
      return snapshot();
    });
    return checkPromise;
  }
  function onControllerChange() {
    if (reloading) return;
    storageRemove(localStore, INSTALL_FAIL_KEY); /* un SW nuovo e' attivo: il backoff non serve piu' */
    var wasApplying = applying;
    /* Prima installazione: la pagina non era controllata e il claim
       iniziale scatena controllerchange. Non e' un aggiornamento:
       niente reload (perderebbe stato transiente a meta' uso). */
    if (hadControllerAtStart === false && !wasApplying) {
      hadControllerAtStart = true;
      refreshVersions();
      return;
    }
    hadControllerAtStart = true;
    applying = false;
    if (applyFallbackTimer) { clearTimeoutFn(applyFallbackTimer); applyFallbackTimer = null; }
    waitingWorker = null;
    waitingVersion = null;
    refreshVersions();
    if (hasActiveGame() && !wasApplying) {
      /* Un altro tab ha attivato la nuova versione: questa pagina ha
         ancora il codice vecchio, ma non ricarichiamo a metà partita. */
      pendingReload = true;
      deferForGame();
      return;
    }
    if (!storageGet(sessionStore, RELOAD_GUARD_KEY))
      storageSet(sessionStore, RELOAD_GUARD_KEY, nowFn());
    reloadOnce();
  }
  function start() {
    if (started) return Promise.resolve(snapshot());
    started = true;
    try { hadControllerAtStart = !!(nav.serviceWorker && nav.serviceWorker.controller); }
    catch (e) { hadControllerAtStart = true; }
    if (!supported()) {
      setStatus('unsupported', 'Aggiornamenti offline non disponibili in questo browser.');
      return Promise.resolve(snapshot());
    }
    if (nav.serviceWorker.addEventListener) {
      nav.serviceWorker.addEventListener('controllerchange', onControllerChange);
      /* Precache incompleto dal SW: dillo una volta, chiaro. */
      nav.serviceWorker.addEventListener('message', function (event) {
        var data = event && event.data;
        if (!data || data.type !== 'PRECACHE_INCOMPLETE' ||
            precacheToastShown) return;
        precacheToastShown = true;
        toastFn('Download offline incompleto: alcuni file (motore o ' +
          'icone) mancano nella cache di questo dispositivo. ' +
          'Riconnettiti e ricarica la pagina per completarlo; ' +
          'con la connessione l’app funziona normalmente.', 8000);
      });
    }
    setStatus('checking', 'Controllo aggiornamenti…');
    var registerPromise;
    try {
      /* updateViaCache:'none': sw.js non deve arrivare dalla HTTP cache,
         altrimenti il profilo vecchio continua a vedere il vecchio SW. */
      registerPromise = nav.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    } catch (e) {
      registerPromise = Promise.reject(e);
    }
    return Promise.resolve(registerPromise).then(function (reg) {
      registration = reg;
      if (reg && reg.addEventListener) {
        reg.addEventListener('updatefound', function () {
          if (reg.installing) {
            setStatus('installing', 'Aggiornamento in download…');
            watchInstalling(reg.installing);
          }
        });
      }
      inspectRegistration();
      refreshVersions();
      /* Controllo esplicito a ogni apertura, non solo quello implicito
         e lento del browser. */
      return check(true);
    }).catch(function () {
      setStatus('error',
        'Modalità offline non attiva in questo browser: l’app funziona, ma serve connessione per ricaricarla.');
      toastFn('Modalità offline installata non attiva in questo browser: ' +
        'l’app funziona, ma serve connessione per ricaricarla.', 5000);
      return snapshot();
    });
  }
  function onVisible() {
    /* Riapertura/ritorno in primo piano: ricontrolla (throttle) e, se
       un aggiornamento era rimandato per la partita, applicalo ora
       che non c'è più una partita attiva. */
    if (waitingWorker || pendingReload) maybeApply('visible');
    return check(false);
  }
  return {
    start: start,
    check: check,
    applyWaiting: applyWaiting,
    handleWaiting: handleWaiting,
    maybeApply: maybeApply,
    scheduleAfterGame: scheduleAfterGame,
    cancelScheduledAfterGame: cancelScheduledAfterGame,
    onVisible: onVisible,
    status: snapshot,
    _setRegistration: function (reg) { registration = reg; }
  };
}
function hasActiveGameForSwUpdate() {
  /* Una partita salvata ma non aperta a schermo sopravvive al reload
     (sta in localStorage): blocca solo la partita davvero in corso.
     Anche un'analisi a schermo non va interrotta da una ricarica. */
  return !!liveGameActive || currentScreen === 'analisi' ||
    !!(state && state.currentGame && currentScreen === 'gioca');
}
var swUpdateManager = createServiceWorkerUpdateManager({
  toast: toast,
  hasActiveGame: hasActiveGameForSwUpdate,
  flushSave: flushSave,
  save: save,
  onStatus: function (info) {
    if (info && info.currentVersion) swAppVersion = info.currentVersion;
    syncEngineLabel();
    renderSwDiagnostics();
  }
});
CC.swUpdate = swUpdateManager;
CC.createServiceWorkerUpdateManager = createServiceWorkerUpdateManager;
function engineDiagnosticText() {
  var kind = CC.engine && CC.engine.lastEngine ? CC.engine.lastEngine() : null;
  if (kind === 'stockfish') return 'Stockfish attivo ✓';
  if (kind === 'fallback') {
    var err = CC.engine && CC.engine.lastEngineError
      ? CC.engine.lastEngineError() : null;
    /* Motivo SPECIFICO: fase e dettaglio (fetch HTTP/size, timeout
       uciok/readyok, errore worker), non un generico "non attivo". */
    var detail = err
      ? engineErrorText(err) +
        (err.message && err.message !== engineErrorText(err)
          ? ' — ' + String(err.message).slice(0, 300) : '')
      : 'motivo non registrato';
    return 'motore di riserva (Stockfish non attivo): ' + detail;
  }
  return 'verifica in corso…';
}
function renderSwDiagnostics() {
  var el = typeof document !== 'undefined' ? $('#pg-version') : null;
  if (!el || !swUpdateManager) return;
  var info = swUpdateManager.status();
  var version = info.currentVersion || swAppVersion;
  var waiting = info.waitingVersion
    ? ' · nuova versione ' + esc(info.waitingVersion) : '';
  el.innerHTML =
    '<h3 style="margin-top:0">Versione e aggiornamenti</h3>' +
    '<p>Versione app: <strong>' + esc(version || 'verifica in corso…') + '</strong><br>' +
    'Motore: <strong>' + esc(engineDiagnosticText()) + '</strong><br>' +
    'Aggiornamento: ' + esc(info.statusText || '—') + waiting + '</p>' +
    '<button class="btn primary block" id="pg-sw-check">' +
    (info.hasWaiting || info.pendingReload ? 'Applica aggiornamento' : 'Controlla aggiornamenti') +
    '</button>' +
    '<button class="btn block" id="pg-repair-stockfish" style="margin-top:8px">' +
    '🔧 Ripara Stockfish</button>' +
    '<p class="muted small">Gli aggiornamenti non cancellano partite, progressi o backup: ' +
    'i dati restano su questo dispositivo. Se una partita è in corso, l’aggiornamento aspetta la fine.</p>' +
    '<p class="muted small">🔧 Ripara Stockfish cancella solo le cache dell’app ' +
    '(non il modello Maia, non partite/progressi nell’archivio di questo dispositivo), forza il controllo ' +
    'aggiornamenti e ricarica: serve se resta “motore di riserva”. Richiede connessione.</p>';
  var btn = $('#pg-sw-check', el);
  if (btn) btn.onclick = function () {
    var nowInfo = swUpdateManager.status();
    if (nowInfo.hasWaiting || nowInfo.pendingReload) {
      if (!swUpdateManager.applyWaiting(true))
        toast('Aggiornamento rimandato: finisci prima la partita in corso.', 6000);
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Controllo in corso…';
    swUpdateManager.check(true, { manual: true }).then(function (after) {
      renderSwDiagnostics();
      if (!after.hasWaiting && !after.pendingReload)
        toast(after.status === 'check-failed'
          ? 'Controllo non riuscito: controlla la connessione e riprova.'
          : 'Nessun aggiornamento in attesa' +
            (after.currentVersion ? ' (versione ' + after.currentVersion + ')' : '') + '.',
          5000);
    });
  };
  var repairBtn = $('#pg-repair-stockfish', el);
  if (repairBtn) repairBtn.onclick = function () {
    /* Offline la riparazione cancellerebbe le cache senza poter
       riscaricare nulla: blocca PRIMA di disabilitare/purgare. */
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('Sei offline: Ripara Stockfish richiede connessione. Riconnettiti e riprova.', 6000);
      return;
    }
    repairBtn.disabled = true;
    repairBtn.textContent = '🔧 Riparazione in corso…';
    /* Dati prima di tutto: salva e svuota la coda di scrittura;
       localStorage e archivio partite (IndexedDB) NON vengono cancellati dalla riparazione. */
    try { flushSave(true); } catch (e) {}
    try { save(true); } catch (e) {}
    var repair = (CC.engine && CC.engine.repairStockfish)
      ? CC.engine.repairStockfish()
      : Promise.resolve(null);
    Promise.resolve(repair).catch(function () { return null; })
      .then(function () {
        /* Forza update SW (sw.js fresco), poi ricarica in ogni caso:
           senza cache app, index/asset/WASM arrivano dalla rete. */
        var check = swUpdateManager
          ? swUpdateManager.check(true, { manual: true }).catch(function () { return null; })
          : Promise.resolve(null);
        return Promise.race([
          check,
          new Promise(function (r) { setTimeout(r, 8000); })
        ]);
      })
      .then(function () {
        try { flushSave(true); } catch (e) {}
        location.reload();
      });
  };
}
function analyze(fen, opts) {
  if (engineReady()) {
    return CC.engine.analyze(fen, opts || {}).then(function (r) {
      /* Se un retry ha riattivato Stockfish, l'etichetta non resta stantia. */
      if (r && (r.engine === 'stockfish' || r.engine === 'fallback'))
        updateEngineLabel(r.engine);
      return r;
    });
  }
  return Promise.reject(new Error('Motore non disponibile'));
}
/* Analisi di UNA posizione per pagella/batch: deadline esplicita
   proporzionata al movetime (mai la vecchia trappola dei 12 s fissi
   con ricerche da 10 s), watchdog UI indipendente e UN retry con
   worker fresco se la risposta e' incompleta/in timeout.
   Regressione 2026-12-11 (telefono reale, "Analisi interrotta...
   risposta del motore incompleta", etichetta Stockfish attivo):
   - a Rapida/Profonda (300/1000 ms, il default) il retry NON
     partiva (depthMs<=1000 lanciava subito): una singola risposta
     transitoria vuota/cancellata uccideva tutta la pagella;
   - un risultato in timeout ma con linee valutate dal fallback JS
     veniva rifiutato in blocco (r.timeout), buttando una
     valutazione vera;
   - il retry chiamava engine.stop(): generation++ annullava le
     richieste in coda e lo 'stop' poteva far rispondere il worker
     per la ricerca vecchia. Ora il retry usa terminate(): worker
     fresco, nessuna bestmove stantia da consumare.
   Se anche il retry fallisce lancia: chi chiama SALTA la posizione
   e continua (voto sul resto, nota in UI), non muore tutta
   l'analisi per una posizione. */
function analyzePosition(fen, depthMs, isCancelled) {
  function scored(r) {
    var lines = (r && r.lines) || [], line = lines[0] || {};
    return lines.length && (line.cp != null || line.mate != null);
  }
  function attempt(ms) {
    var watchdogMs = ms + 30000;
    return Promise.race([
      analyze(fen, { movetime: ms, multipv: 3, deadlineMs: ms + 20000 }),
      new Promise(function (resolve, reject) {
        setTimeout(function () {
          reject(new Error('watchdog analisi: nessuna risposta entro ' +
            Math.round(watchdogMs / 1000) + ' s'));
        }, watchdogMs);
      })
    ]).then(function (r) {
      if (!scored(r))
        throw new Error((r && r.error) || 'risposta del motore incompleta');
      /* Timeout ma valutazione vera (fallback JS): si usa, marcata
         degradata. Mai buttare un punteggio reale per un flag. */
      if (r.timeout || r.cancelled) r.degradedRetry = true;
      return r;
    });
  }
  return attempt(depthMs).catch(function (err) {
    /* Annullata dall'utente (cambio schermata): niente retry,
       niente terminate() che ucciderebbe il motore della nuova
       schermata. */
    if (isCancelled && isCancelled()) throw err;
    /* Retry SEMPRE, anche a 300/1000 ms, con worker fresco:
       terminate() uccide worker/init/ricerca stantia e la
       posizione riparte da zero (deadline del retry copre la
       ricompilazione WASM). 1 s di ricerca: abbastanza per una
       linea con punteggio anche su telefono lento. */
    if (CC.engine && CC.engine.terminate) {
      try { CC.engine.terminate(); } catch (e) {}
    } else if (CC.engine && CC.engine.stop) {
      try { CC.engine.stop(); } catch (e) {}
    }
    return attempt(1000).then(function (r) { r.degradedRetry = true; return r; },
      function (err2) {
        throw new Error('posizione non valutata dopo retry con worker fresco: ' +
          ((err2 && err2.message) || err2 || '') +
          ' (primo tentativo: ' + ((err && err.message) || err || '') + ')');
      });
  });
}
function bestMove(fen, level, style) {
  if (CC.engine && CC.engine.bestMoveForLevel) {
    return Promise.resolve(CC.engine.bestMoveForLevel(fen, level, style)).then(function (uci) {
      syncEngineLabel();
      return uci;
    });
  }
  /* fallback: cattura migliore o mossa casuale legale */
  return new Promise(function (resolve) {
    var c = tryChess(fen); if (!c) return resolve(null);
    var moves = c.moves({ verbose: true }); if (!moves.length) return resolve(null);
    var val = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    moves.sort(function (a, b) { return (val[b.captured] || 0) - (val[a.captured] || 0); });
    var top = moves.filter(function (m) { return (val[m.captured] || 0) === (val[moves[0].captured] || 0); });
    resolve(moveUci(top[Math.floor(Math.random() * top.length)]));
  });
}

/* ---------- Stockfish al massimo: opzioni, stime, piena forza ---------- */
var ANALYSIS_OPTIONS = [
  { ms: 300, label: 'Rapida', per: '0,3 s' },
  { ms: 1000, label: 'Profonda', per: '1 s' },
  { ms: 2000, label: 'Massima', per: '2 s' },
  { ms: 5000, label: 'Estrema', per: '5 s' },
  { ms: 10000, label: 'Mostruosa', per: '10 s' }
];
var ENGINE_MAX_OPTIONS = [1000, 3000, 5000, 10000];
function validAnalysisMs(ms) {
  ms = Number(ms);
  return ANALYSIS_OPTIONS.some(function (o) { return o.ms === ms; }) ? ms : 300;
}
function validEngineMaxMs(ms) {
  ms = Number(ms);
  return ENGINE_MAX_OPTIONS.indexOf(ms) >= 0 ? ms : 3000;
}
function analysisOption(ms) {
  ms = validAnalysisMs(ms);
  return ANALYSIS_OPTIONS.filter(function (o) { return o.ms === ms; })[0];
}
function fmtDuration(sec) {
  sec = Math.max(1, Math.round(Number(sec) || 0));
  if (sec < 60) return sec + ' s';
  var min = Math.floor(sec / 60), rest = sec % 60;
  if (min < 60) return min + ' min' + (rest ? ' ' + rest + ' s' : '');
  var h = Math.floor(min / 60);
  return h + ' h ' + String(min % 60).padStart(2, '0') + ' min';
}
function analysisEstimateSec(positions, ms) {
  return Math.max(1, Math.round((Number(positions) || 0) * validAnalysisMs(ms) / 1000));
}
/* Conferma esplicita solo oltre 5 minuti stimati: sotto, niente attrito. */
function confirmLongAnalysis(estSec, what) {
  if (estSec <= 300) return Promise.resolve(true);
  return confirmModal('Analisi molto lunga ⏳',
    (what || 'Questa analisi') + ' durerà circa <strong>' + fmtDuration(estSec) + '</strong> ' +
    'con la profondità scelta. Tieni l’app aperta e il dispositivo in carica: ' +
    'se chiudi o cambi schermata, l’analisi si interrompe senza voto.<br><br>Parto comunque?',
    'Parto comunque');
}
function normalizeFullResult(r) {
  if (!r) return null;
  if (typeof r === 'string') return { uci: r };
  var line = (r.lines && r.lines[0]) || r.line || {};
  return {
    uci: r.uci || r.bestmove || r.move || (line.pv && line.pv[0]) || null,
    depth: r.depth != null ? r.depth : (line.depth != null ? line.depth : null),
    cp: r.cp != null ? r.cp : (line.cp != null ? line.cp : null),
    mate: r.mate != null ? r.mate : (line.mate != null ? line.mate : null),
    pv: r.pv || line.pv || [],
    engine: r.engine || null,
    degraded: !!r.degraded
  };
}
/* Piena forza: usa bestMoveFull del motore se presente; altrimenti degrada
   onestamente ad analyze() lungo (mai indebolimento a livello) e lo segnala. */
function bestMoveFull(fen, ms) {
  ms = validEngineMaxMs(ms);
  if (CC.engine && CC.engine.bestMoveFull) {
    return Promise.resolve(CC.engine.bestMoveFull(fen, ms)).then(function (r) {
      syncEngineLabel();
      return normalizeFullResult(r);
    });
  }
  if (engineReady()) {
    return analyze(fen, { movetime: ms, multipv: 1 }).then(function (r) {
      var out = normalizeFullResult(r);
      if (out) out.degraded = true;
      return out;
    });
  }
  return bestMove(fen, 2800).then(function (uci) {
    return uci ? { uci: uci, degraded: true, engine: 'fallback' } : null;
  });
}
/* ---------- Maia umano: modello neurale human-like (CC.maia) ----------
   Contratto: CC.maia {status(), download(onProgress), predict(fen,selfElo,oppoElo)
   -> {uci, top, wdl}, isCached()}. Il modulo js/maia.js si carica lazy al
   primo uso; il modello (~22 MB) si scarica una volta e poi resta in cache
   per l'offline. Se Maia non c'è o fallisce, lo diciamo: mai Stockfish
   spacciato per Maia. */
function validMaiaElo(elo) {
  return clamp(Math.round(numOr(Number(elo), 1500) / 100) * 100, 600, 2600);
}
var maiaScriptPromise = null;
function loadMaiaModule() {
  if (CC.maia && CC.maia.predict) return Promise.resolve(CC.maia);
  if (maiaScriptPromise) return maiaScriptPromise;
  maiaScriptPromise = new Promise(function (resolve, reject) {
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return; settled = true;
      maiaScriptPromise = null;
      reject(new Error('Modulo Maia: caricamento bloccato (timeout)'));
    }, 30000);
    var sc = document.createElement('script');
    sc.src = 'js/maia.js';
    sc.onload = function () {
      if (settled) return; settled = true; clearTimeout(timer);
      if (CC.maia && CC.maia.predict) resolve(CC.maia);
      else { maiaScriptPromise = null; reject(new Error('Modulo Maia caricato ma incompleto')); }
    };
    sc.onerror = function () {
      if (settled) return; settled = true; clearTimeout(timer);
      maiaScriptPromise = null;
      reject(new Error('Modulo Maia non disponibile in questa build'));
    };
    document.head.appendChild(sc);
  });
  return maiaScriptPromise;
}
function maiaProgressPct(p) {
  var v = null;
  if (typeof p === 'number') v = p;
  else if (isObj(p)) {
    if (typeof p.percent === 'number') v = p.percent;
    else if (typeof p.progress === 'number') v = p.progress;
    else if (typeof p.loaded === 'number' && typeof p.total === 'number' && p.total > 0) v = p.loaded / p.total;
    else if (typeof p.ratio === 'number') v = p.ratio;
  }
  if (v == null || !isFinite(v)) return null;
  if (v > 1) v = v / 100;
  return clamp(Math.round(v * 100), 0, 100);
}
/* Gate progresso a scaglioni: il download Maia riporta ogni percento;
   toast (assertive) e say() aria-live a ogni % sono spam per screen
   reader e schermo. Lascia passare 0, poi ogni `step` punti, e 100. */
function progressGate(step) {
  var last = -step;
  return function (pct) {
    if (pct - last >= step || (pct >= 100 && last < 100)) {
      last = pct; return true;
    }
    return false;
  };
}
function maiaCached(api) {
  /* isCached/status possono essere sincroni o Promise: normalizza. */
  var checks = [];
  try { if (api && api.isCached) checks.push(Promise.resolve(api.isCached())); } catch (e) {}
  try { if (api && api.status) checks.push(Promise.resolve(api.status())); } catch (e) {}
  if (!checks.length) return Promise.resolve(false);
  return Promise.all(checks.map(function (p) { return p.catch(function () { return null; }); }))
    .then(function (vals) {
      return vals.some(function (v) {
        if (v === true) return true;
        /* Attenzione: 'not-downloaded' contiene 'downloaded': match ancorato. */
        var readyRe = /^(cached|ready|downloaded|pronto|offline|complete|done)$/i;
        if (typeof v === 'string') return readyRe.test(v.trim());
        if (isObj(v)) return !!(v.cached || v.downloaded || v.ready || v.isCached ||
          readyRe.test(String(v.state || v.status || '').trim()));
        return false;
      });
    });
}
function downloadMaia(onProgress) {
  return loadMaiaModule().then(function (api) {
    if (!api.download) throw new Error('Download Maia non disponibile');
    return Promise.resolve(api.download(function (p) {
      var pct = maiaProgressPct(p);
      if (onProgress && pct != null) onProgress(pct);
    })).then(function () { return api; });
  });
}
function ensureMaiaReady(onProgress) {
  return loadMaiaModule().then(function (api) {
    return maiaCached(api).then(function (cached) {
      if (cached) return api;
      return downloadMaia(onProgress);
    });
  });
}
function normalizeMaiaTop(top, fen) {
  var out = [], seen = {};
  (Array.isArray(top) ? top : []).forEach(function (t) {
    var uci = null, prob = null;
    if (typeof t === 'string') uci = t;
    else if (Array.isArray(t)) { uci = t[0]; prob = t[1]; }
    else if (isObj(t)) {
      uci = t.uci || t.move || t.san || null;
      prob = t.prob != null ? t.prob : (t.p != null ? t.p :
        (t.probability != null ? t.probability : t.percent));
    }
    uci = String(uci || '').toLowerCase();
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) || seen[uci]) return;
    var c = tryChess(fen); if (!c) return;
    var mv;
    try { mv = applyUci(c, uci); } catch (e) { return; }
    seen[uci] = true;
    prob = Number(prob);
    if (!isFinite(prob) || prob < 0) prob = 0;
    if (prob > 1) prob = prob / 100;
    out.push({ uci: uci, prob: prob, san: sanIt(mv.san) });
  });
  out.sort(function (a, b) { return b.prob - a.prob; });
  return out;
}
function normalizeMaiaWdl(wdl) {
  if (!wdl) return null;
  var w, d, l;
  if (Array.isArray(wdl)) { w = wdl[0]; d = wdl[1]; l = wdl[2]; }
  else if (isObj(wdl)) {
    w = wdl.w != null ? wdl.w : wdl.win;
    d = wdl.d != null ? wdl.d : wdl.draw;
    l = wdl.l != null ? wdl.l : wdl.loss;
  }
  w = Number(w); d = Number(d); l = Number(l);
  if (![w, d, l].every(function (x) { return isFinite(x) && x >= 0; })) return null;
  var sum = w + d + l;
  if (sum <= 0) return null;
  return { w: w / sum, d: d / sum, l: l / sum };
}
/* Campionamento umano: lo fa già predict() di maia.js con
   temperature 0,9 (leggermente più decisa dell'originale) su TUTTA la
   distribuzione: qui si usa pred.uci così com'è, senza ricampionare
   una seconda volta sulle top-8 (doppio campionamento = distribuzione
   distorta). top/prob/WDL servono solo per la visualizzazione. */
function sampleMaiaMove(pred, fen) {
  if (!pred) return null;
  var top = normalizeMaiaTop(pred.top, fen);
  var chosen = null;
  if (pred.uci) {
    var wanted = String(pred.uci).toLowerCase();
    chosen = top.filter(function (t) { return t.uci === wanted; })[0] ||
      normalizeMaiaTop([{ uci: wanted,
        prob: pred.p != null ? pred.p : pred.prob }], fen)[0] || null;
  }
  if (!chosen) chosen = top[0] || null; /* predict senza uci valida: la più probabile */
  if (!chosen) return null;
  if (!top.length) top = [chosen];
  return { uci: chosen.uci, san: chosen.san, prob: chosen.prob,
    top: top.slice(0, 3), wdl: normalizeMaiaWdl(pred.wdl) };
}
var maiaWorkInFlight = {}; /* single-flight per FEN+livelli */
function maiaPredictMove(fen, selfElo, oppoElo, onProgress) {
  /* Timeout di inattivita' su tutto il percorso (modulo, cache,
     download, inferenza): il progresso del download lo resetta.
     Senza, un download/inferenza appesi lasciavano busy=true e la
     partita bloccata senza retry. Single-flight lato app: un
     Riprova dopo il timeout NON accoda un secondo predict dietro
     quello appeso in maia.js, riusa lo stesso lavoro (se alla fine
     risponde, la mossa arriva al retry). Cache liberata a lavoro
     concluso: la prossima posizione ripredice da zero. */
  var key = fen + '|' + validMaiaElo(selfElo) + '|' + validMaiaElo(oppoElo);
  var entry = maiaWorkInFlight[key];
  if (!entry) {
    entry = { cbs: [], lastProgressAt: now(), work: null };
    maiaWorkInFlight[key] = entry;
    var progressAll = function (p) {
      entry.lastProgressAt = now();
      var pct = typeof p === 'number' ? p : maiaProgressPct(p);
      if (pct == null) return;
      entry.cbs.slice().forEach(function (cb) {
        try { cb(pct); } catch (e) {}
      });
    };
    entry.work = ensureMaiaReady(progressAll).then(function (api) {
      entry.lastProgressAt = now();
      return Promise.resolve(api.predict(fen, validMaiaElo(selfElo),
        validMaiaElo(oppoElo),
        { temperature: 0.9, topK: 50, onProgress: progressAll }));
    }).then(function (pred) {
      var sampled = sampleMaiaMove(pred, fen);
      if (!sampled) throw new Error('Maia non ha proposto una mossa valida');
      return sampled;
    });
    var clearEntry = function () {
      if (maiaWorkInFlight[key] === entry) delete maiaWorkInFlight[key];
    };
    entry.work.then(clearEntry, clearEntry);
  }
  if (onProgress) entry.cbs.push(onProgress);
  var timer = null, settled = false;
  function detach() {
    settled = true;
    if (timer) clearTimeout(timer);
    if (onProgress) {
      var ix = entry.cbs.indexOf(onProgress);
      if (ix >= 0) entry.cbs.splice(ix, 1);
    }
  }
  return Promise.race([entry.work, new Promise(function (resolve, reject) {
    var arm = function () {
      timer = setTimeout(function () {
        if (settled) return;
        /* Progresso recente (download vivo): aspetta ancora. */
        if (now() - entry.lastProgressAt < 45000) { arm(); return; }
        reject(new Error(
          'Maia non risponde da 45 s (download o inferenza bloccati)'));
      }, 45000);
    };
    arm();
  })]).then(function (r) { detach(); return r; },
    function (e) { detach(); throw e; });
}
function pvSanList(fen, pv, max) {
  var c = tryChess(fen); if (!c || !Array.isArray(pv)) return [];
  var out = [];
  for (var i = 0; i < pv.length && out.length < (max || 8); i++) {
    try { out.push(sanIt(applyUci(c, pv[i]).san)); } catch (e) { break; }
  }
  return out;
}
function evalText(cp, mate) {
  if (mate === 0) return 'Matto'; /* lato mattato non deducibile da mate=0 */
  if (mate != null) return (mate > 0 ? 'Matto in ' : 'Matto subito in ') + Math.abs(mate) + (mate > 0 ? ' per il Bianco' : ' per il Nero');
  if (cp == null) return '';
  return (cp >= 0 ? '+' : '−') + Math.abs(cp / 100).toFixed(2).replace('.', ',') + ' (Bianco)';
}

/* ---------- scacchiera ---------- */
var GLYPH = { wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙', bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟' };
var GLYPH_OUTLINE = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };
var GLYPH_FILLED = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
function glyphFor(color, type) {
  var set = pieceSetName();
  if (set === 'contorno') return GLYPH_OUTLINE[type] || '?';
  if (set === 'pieno') return GLYPH_FILLED[type] || '?';
  return GLYPH[color + type] || '?';
}
var PIECE_IT = { k: 'Re', q: 'Donna', r: 'Torre', b: 'Alfiere', n: 'Cavallo', p: 'Pedone' };
function pieceLabelIt(piece) {
  if (!piece) return 'vuota';
  var fem = piece.type === 'q' || piece.type === 'r'; /* Donna/Torre femminili */
  return PIECE_IT[piece.type] + ' ' + (piece.color === 'w'
    ? (fem ? 'bianca' : 'bianco') : (fem ? 'nera' : 'nero'));
}
function Board(container, opts) {
  opts = opts || {};
  this.el = container;
  this.chess = opts.chess || newChess(opts.fen);
  this.orientation = opts.orientation || 'w';
  this.interactive = opts.interactive === undefined ? true : opts.interactive; /* bool o funzione(): NON collassare a true */
  this.staticNonInteractive = opts.interactive === false; /* solo false statico: funzione che torna false resta navigabile */
  this.movableColor = opts.movableColor || null;     /* 'w'|'b'|null=turno */
  this.onMove = opts.onMove || function () { return true; }; /* async(from,to,promo)->bool: true se applicata dall'esterno */
  this.arrows = []; this.selected = null; this.lastMove = opts.lastMove || null; this.hintSquare = null;
  this.drag = null; this.destroyed = false;
  this.focusSq = this.orientation === 'w' ? 'e2' : 'e7';
  container.innerHTML = '<div class="board theme-' + esc(boardThemeName()) + ' pieces-' + esc(pieceSetName()) + '"><div class="squares"></div>' +
    '<svg class="arrows" aria-hidden="true" viewBox="0 0 8 8" preserveAspectRatio="none"><defs>' +
    '<marker id="ah-' + uid() + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>' +
    '</defs><g class="arrow-layer"></g></svg></div>';
  this.boardEl = container.querySelector('.board');
  this.squaresEl = container.querySelector('.squares');
  this.arrowLayer = container.querySelector('.arrow-layer');
  this.markerId = container.querySelector('marker').id;
  var self = this;
  this.boardEl.addEventListener('pointerdown', function (e) { self.pointerDown(e); });
  this.boardEl.addEventListener('pointermove', function (e) { self.pointerMove(e); });
  this.boardEl.addEventListener('pointerup', function (e) { self.pointerUp(e); });
  this.boardEl.addEventListener('pointercancel', function (e) { self.pointerCancel(e); });
  this.boardEl.addEventListener('keydown', function (e) { self.keyDown(e); });
  this.render();
}
Board.prototype.isInteractive = function () { return typeof this.interactive === 'function' ? !!this.interactive() : !!this.interactive; };
Board.prototype.squareAt = function (clientX, clientY) {
  var r = this.boardEl.getBoundingClientRect();
  var fx = (clientX - r.left) / r.width, fy = (clientY - r.top) / r.height;
  if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return null;
  var file = Math.floor(fx * 8), rank = Math.floor(fy * 8);
  if (this.orientation === 'w') return 'abcdefgh'[file] + (8 - rank);
  return 'abcdefgh'[7 - file] + (rank + 1);
};
Board.prototype.canMovePiece = function (sq) {
  if (!this.isInteractive()) return false;
  var p = this.chess.get(sq); if (!p) return false;
  if (p.color !== this.chess.turn()) return false;
  if (this.movableColor && p.color !== this.movableColor) return false;
  return true;
};
Board.prototype.legalFrom = function (sq) { try { return this.chess.moves({ square: sq, verbose: true }); } catch (e) { return []; } };
Board.prototype.render = function () {
  if (this.destroyed) return;
  this.boardEl.className = 'board theme-' + boardThemeName() + ' pieces-' + pieceSetName();
  var files = this.orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  var ranks = this.orientation === 'w' ? '87654321' : '12345678';
  var legal = this.selected ? this.legalFrom(this.selected) : [];
  var legalMap = {}; legal.forEach(function (m) { legalMap[m.to] = m; });
  var checkSq = null;
  try {
    if (this.chess.inCheck()) {
      var b = this.chess.board();
      for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) { var pc = b[r][f]; if (pc && pc.type === 'k' && pc.color === this.chess.turn()) checkSq = pc.square; }
    }
  } catch (e) {}
  var hadFocus = this.squaresEl.contains(document.activeElement);
  if (this.staticNonInteractive) {
    var piecesW = [], piecesB = [];
    for (var pr = 8; pr >= 1; pr--) for (var pf = 0; pf < 8; pf++) {
      var psq = 'abcdefgh'[pf] + pr, pp = this.chess.get(psq);
      if (pp) (pp.color === 'w' ? piecesW : piecesB)
        .push(pieceLabelIt(pp) + ' ' + psq);
    }
    this.boardEl.setAttribute('role', 'img');
    this.boardEl.setAttribute('aria-label', 'Scacchiera, turno del ' +
      (this.chess.turn() === 'w' ? 'Bianco' : 'Nero') + '. Bianco: ' +
      (piecesW.join(', ') || 'nessun pezzo') + '. Nero: ' +
      (piecesB.join(', ') || 'nessun pezzo') + '.');
  } else {
    this.boardEl.removeAttribute('role');
    this.boardEl.removeAttribute('aria-label');
  }
  var html = '';
  for (var ri = 0; ri < 8; ri++) for (var fi = 0; fi < 8; fi++) {
    var sq = files[fi] + ranks[ri];
    var isLight = ('abcdefgh'.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;
    var piece = this.chess.get(sq);
    var cls = 'sq ' + (isLight ? 'light' : 'dark');
    if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) cls += ' last';
    if (this.selected === sq) cls += ' selected';
    if (checkSq === sq) cls += ' check';
    if (this.hintSquare === sq) cls += ' hint-from';
    if (this.staticNonInteractive) {
      html += '<div class="' + cls + '" data-sq="' + sq + '" aria-hidden="true">';
    } else {
      html += '<div class="' + cls + '" data-sq="' + sq + '" role="button"' +
        /* Roving tabindex anche se non interattiva ora (turno motore/
           partita finita): la board resta raggiungibile e navigabile
           da tastiera; Enter/Space resta gated da isInteractive(). */
        ' tabindex="' + (sq === this.focusSq ? '0' : '-1') +
        '" aria-pressed="' + (this.selected === sq ? 'true' : 'false') +
        '" aria-label="' + sq + ' ' + pieceLabelIt(piece) +
        (checkSq === sq ? ', sotto scacco' : '') +
        (this.selected === sq ? ', selezionata' : '') +
        (legalMap[sq] ? (legalMap[sq].captured ? ', cattura possibile' : ', mossa legale') : '') + '">';
    }
    if (settings().coords) {
      if (fi === 0) html += '<span class="coord rank" aria-hidden="true">' + sq[1] + '</span>';
      if (ri === 7) html += '<span class="coord file" aria-hidden="true">' + sq[0] + '</span>';
    }
    if (legalMap[sq]) html += legalMap[sq].captured ? '<span class="ring" aria-hidden="true"></span>' : '<span class="dot" aria-hidden="true"></span>';
    if (piece) html += '<span class="piece ' + piece.color + (this.drag && this.drag.from === sq && this.drag.moved ? ' drag-src' : '') + '" aria-hidden="true">' + glyphFor(piece.color, piece.type) + '</span>';
    html += '</div>';
  }
  this.squaresEl.innerHTML = html;
  if (hadFocus) { var fe = this.squaresEl.querySelector('[data-sq="' + this.focusSq + '"]'); if (fe) fe.focus(); }
  this.renderArrows();
};
Board.prototype.renderArrows = function () {
  var self = this;
  function xy(sq) {
    var f = 'abcdefgh'.indexOf(sq[0]), r = Number(sq[1]) - 1;
    if (self.orientation === 'w') return [f + 0.5, 7 - r + 0.5];
    return [7 - f + 0.5, r + 0.5];
  }
  this.arrowLayer.innerHTML = (this.arrows || []).map(function (a) {
    var p1 = xy(a.from), p2 = xy(a.to);
    var dx = p2[0] - p1[0], dy = p2[1] - p1[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
    var ex = p2[0] - dx / len * 0.32, ey = p2[1] - dy / len * 0.32;
    return '<line x1="' + p1[0] + '" y1="' + p1[1] + '" x2="' + ex + '" y2="' + ey + '" stroke="' + (a.color || 'rgba(60,160,70,.85)') +
      '" stroke-width="0.17" stroke-linecap="round" marker-end="url(#' + self.markerId + ')"/>';
  }).join('');
};
Board.prototype.setArrows = function (arrows) { this.arrows = arrows || []; this.renderArrows(); };
Board.prototype.setPosition = function (chess, lastMove) { if (this.drag) this.cancelDrag(); /* posizione cambiata sotto un drag (secondo dito: Annulla/Patta/...): niente commit nel contesto nuovo */ if (chess) this.chess = chess; this.lastMove = lastMove || null; this.selected = null; this.hintSquare = null; this.arrows = []; this.render(); }; /* frecce indizio mai stantie: chi le vuole (revisione) le reimposta dopo */
Board.prototype.flip = function () { if (this.drag) this.cancelDrag(); this.orientation = this.orientation === 'w' ? 'b' : 'w'; this.render(); };
Board.prototype.tapSquare = function (sq, withDrag, e) {
  this.focusSq = sq;
  if (this.selected && sq !== this.selected) {
    var dest = this.legalFrom(this.selected).filter(function (m) { return m.to === sq; })[0];
    if (dest) { var from = this.selected; this.selected = null; this.tryMove(from, sq); return; }
  }
  if (this.canMovePiece(sq)) {
    this.selected = sq;
    if (withDrag) this.drag = { from: sq, x: e.clientX, y: e.clientY, moved: false,
      piece: this.chess.get(sq), pointerId: e ? e.pointerId : null,
      fen: this.chess.fen(), orientation: this.orientation }; /* snapshot: commit solo nello stesso contesto */
    this.render();
  } else { this.selected = null; this.render(); }
};
Board.prototype.keyDown = function (e) {
  if (modalOpen()) return; /* tastiera dietro una modale: niente mosse */
  var sqEl = e.target && e.target.closest ? e.target.closest('[data-sq]') : null;
  var sq = sqEl ? sqEl.dataset.sq : this.focusSq;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (this.isInteractive()) this.tapSquare(sq, false, null);
    return;
  }
  var dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  var d = dirs[e.key]; if (!d) return;
  e.preventDefault();
  var f = 'abcdefgh'.indexOf(sq[0]), r = Number(sq[1]);
  var df = this.orientation === 'w' ? d[0] : -d[0];
  var dr = this.orientation === 'w' ? d[1] : -d[1];
  f = clamp(f + df, 0, 7); r = clamp(r + dr, 1, 8);
  this.focusSq = 'abcdefgh'[f] + r;
  this.render();
  var el = this.squaresEl.querySelector('[data-sq="' + this.focusSq + '"]');
  if (el) el.focus();
};
Board.prototype.pointerDown = function (e) {
  /* Solo pointer primario e pulsante sinistro/tocco: un secondo dito
     o il tasto destro non devono rubare selezione e drag. */
  if (e.isPrimary === false) return;
  if (e.button != null && e.button !== 0) return;
  if (this.drag) return;
  if (modalOpen()) return;
  if (!this.isInteractive()) return;
  var sq = this.squareAt(e.clientX, e.clientY); if (!sq) return;
  e.preventDefault();
  try { this.boardEl.setPointerCapture(e.pointerId); } catch (err) {}
  this.tapSquare(sq, true, e);
};
Board.prototype.pointerMove = function (e) {
  if (this.destroyed || !this.drag) return;
  if (this.drag.pointerId != null && e.pointerId !== this.drag.pointerId) return;
  var dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
  if (!this.drag.moved && Math.sqrt(dx * dx + dy * dy) > 9) { this.drag.moved = true; this.render(); }
  if (this.drag.moved) {
    if (!this.ghost) {
      this.ghost = document.createElement('div');
      this.ghost.className = 'drag-ghost piece ' + this.drag.piece.color;
      this.ghost.setAttribute('aria-hidden', 'true');
      this.ghost.textContent = glyphFor(this.drag.piece.color, this.drag.piece.type);
      var size = this.boardEl.getBoundingClientRect().width / 8;
      this.ghost.style.fontSize = (size * 0.92) + 'px';
      document.body.appendChild(this.ghost);
    }
    this.ghost.style.left = e.clientX + 'px'; this.ghost.style.top = e.clientY + 'px';
  }
};
Board.prototype.cancelDrag = function () {
  if (this.ghost) { this.ghost.remove(); this.ghost = null; }
  this.drag = null; this.render();
};
Board.prototype.pointerCancel = function (e) {
  if (this.drag && this.drag.pointerId != null && e.pointerId !== this.drag.pointerId) return;
  this.cancelDrag();
};
Board.prototype.pointerUp = function (e) {
  if (this.destroyed || !this.drag) return;
  if (this.drag.pointerId != null && e.pointerId !== this.drag.pointerId) return;
  var drag = this.drag; this.drag = null;
  if (this.ghost) { this.ghost.remove(); this.ghost = null; }
  /* Contesto cambiato durante il drag (Annulla/Capovolgi/Patta/Abbandona
     con un secondo dito, o modale aperta): abortisci, non rivalutare
     legalFrom sulla posizione nuova. */
  if (modalOpen() || drag.fen !== this.chess.fen() || drag.orientation !== this.orientation) {
    this.selected = null; this.render(); return;
  }
  if (drag.moved) {
    var sq = this.squareAt(e.clientX, e.clientY);
    this.selected = null;
    if (sq && sq !== drag.from && this.legalFrom(drag.from).some(function (m) { return m.to === sq; })) { this.tryMove(drag.from, sq); return; }
    this.render();
  }
  /* tap semplice: la selezione resta per il secondo tocco */
};
Board.prototype.tryMove = function (from, to) {
  if (this.destroyed) return;
  var self = this;
  var piece = this.chess.get(from);
  var isPromo = piece && piece.type === 'p' && (to[1] === '8' || to[1] === '1');
  var doMove = function (promo) {
    if (self.destroyed) return; /* modale promozione dopo cambio schermata */
    Promise.resolve(self.onMove(from, to, promo)).then(function (ok) { if (!ok) self.render(); })
      .catch(function () { self.render(); });
  };
  if (isPromo && !settings().autoQueen) {
    var color = piece.color;
    var m = modal('<h2 style="margin-top:0" class="center">Promuovi a…</h2><div class="promo-row">' +
      ['q', 'r', 'b', 'n'].map(function (t) { return '<button type="button" class="' + color + '" data-promo="' + t + '" aria-label="' + PIECE_IT[t] + '">' + glyphFor(color, t) + '</button>'; }).join('') +
      '</div><button class="btn block" data-promo="">Annulla</button>',
      function () { self.render(); });
    $$('[data-promo]', m).forEach(function (b) {
      b.onclick = function () { modalOnClose = null; closeModal(); if (b.dataset.promo) doMove(b.dataset.promo); else self.render(); };
    });
  } else doMove(isPromo ? 'q' : undefined);
};
Board.prototype.destroy = function () {
  this.destroyed = true;
  this.selected = null;
  if (this.drag || this.ghost) this.cancelDrag(); /* ghost via, drag null; render() e' gia' gated da destroyed */
};

/* ---------- navigazione ---------- */
var cleanups = [];
function onCleanup(fn) { cleanups.push(fn); }
function runCleanups() { cleanups.forEach(function (f) { try { f(); } catch (e) {} }); cleanups = []; if (CC.engine && CC.engine.stop) { try { CC.engine.stop(); } catch (e) {} } }
var currentScreen = 'oggi';
function syncAriaPressed(root) {
  $$('.seg button:not([role="tab"])', root || document).forEach(function (b) {
    b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
  });
  $$('.theme-swatch', root || document).forEach(function (b) {
    b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
  });
}
var liveExitGuard = null; /* screenLive lo registra: conferma uscita riusata da nav/back/Esci */
function go(screen, arg) {
  /* Partita live in corso: bottom-nav/back non la abbandonano in
     silenzio, stessa conferma del pulsante Esci. */
  /* Anche live->live con codice diverso (hash cambiato a mano o
     nuovo invito) abbandona la stanza: stessa conferma. */
  var liveToOtherRoom = screen === 'live' && arg && arg.code &&
    window.__ccLiveCode && String(arg.code).toUpperCase() !==
      String(window.__ccLiveCode).toUpperCase();
  if (currentScreen === 'live' && (screen !== 'live' || liveToOtherRoom) &&
      liveExitGuard && !(arg && arg.skipLiveGuard)) {
    var guardPromise = liveExitGuard();
    if (guardPromise) {
      guardPromise.then(function (ok) {
        if (ok) {
          var arg2 = {};
          if (isObj(arg)) for (var k in arg) arg2[k] = arg[k];
          arg2.skipLiveGuard = true;
          go(screen, arg2);
        } else if (liveToOtherRoom && window.__ccLiveCode) {
          /* Annullato: l'hash non deve puntare alla stanza nuova
             mentre resti in quella vecchia. */
          try {
            history.replaceState(null, '', '#live=' + window.__ccLiveCode);
          } catch (e) {}
        }
      });
      return;
    }
  }
  clearAnnounce(); /* annuncio SR della schermata vecchia mai stantio sulla nuova */
  flushSave(); /* orologio partita: scala il tempo prima di lasciare la schermata */
  bumpGen(); runCleanups(); closeModal();
  currentScreen = screen;
  var navFor = { analisi: 'progressi', partita: 'progressi', revisione: 'progressi', studio: 'allenati', studioPartita: 'allenati',
    studioLezione: 'allenati', puzzlePersonale: 'allenati', puzzle: 'allenati',
    aperture: 'allenati', apertura: 'allenati', finali: 'allenati', finale: 'allenati',
    strategia: 'allenati', errori: 'allenati', posizione: 'progressi', licenze: 'progressi', amico: 'gioca', live: 'gioca', importa: 'progressi' };
  $$('#bottomnav button').forEach(function (b) {
    var on = b.dataset.nav === (navFor[screen] || screen);
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (screen !== 'amico' && screen !== 'live' && /^#(amico|live)=/.test(String(location.hash || ''))) {
    lastFriendHash = '';
    try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) {}
  }
  var view = $('#view'); view.innerHTML = ''; window.scrollTo(0, 0);
  var fn = SCREENS[screen] || SCREENS.oggi;
  try {
    fn(view, arg); syncAriaPressed(view);
    /* Focus sul titolo: chi usa screen reader/tastiera riparte da
       inizio schermata, non dal pulsante nav appena premuto. */
    var titleEl = view.querySelector('h1');
    if (titleEl) {
      titleEl.setAttribute('tabindex', '-1');
      try { titleEl.focus({ preventScroll: true }); } catch (e) { titleEl.focus(); }
    }
    /* Usciti dalla partita: se un aggiornamento era rimandato, ora si
       può applicare senza interrompere il gioco. Analisi e nuova
       partita invece lo rimandano ancora, senza ricariche a sorpresa. */
    if (swUpdateManager && (screen === 'gioca' || screen === 'live' || screen === 'analisi'))
      swUpdateManager.cancelScheduledAfterGame();
    else if (swUpdateManager)
      setTimeout(function () { swUpdateManager.maybeApply('navigation'); }, 0);
  } catch (e) {
    view.innerHTML = '<div class="card"><h1>Qualcosa è andato storto</h1><p class="muted">' + esc(e.message || e) + '</p>' +
      '<button class="btn primary block" onclick="location.reload()">Ricarica</button></div>';
  }
}
function header(title, sub) { return '<h1>' + esc(title) + '</h1>' + (sub ? '<p class="muted">' + esc(sub) + '</p>' : ''); }
function backBtn(screen, label) { return '<button class="btn small ghost" data-back="' + screen + '">‹ ' + esc(label || 'Indietro') + '</button>'; }
function bindBack(root) { $$('[data-back]', root).forEach(function (b) { b.onclick = function () { go(b.dataset.back); }; }); }
function dueMistakes() { var t = now(); return (Array.isArray(state.mistakes) ? state.mistakes : []).filter(function (m) { return isObj(m) && m.bestUci && (!m.due || m.due <= t); }); }
function weaknessText() {
  var by = (state.puzzles && state.puzzles.byTheme) || {}, worst = null, worstAcc = 1.01;
  Object.keys(by).forEach(function (k) { var v = by[k]; if (isObj(v) && numOr(v.attempts, 0) >= 4) { var acc = numOr(v.solved, 0) / v.attempts; if (acc < worstAcc) { worstAcc = acc; worst = k; } } });
  if (worst) return 'Tema debole: ' + themeName(worst) + ' (' + Math.round(worstAcc * 100) + '% risolti)';
  if (dueMistakes().length) return dueMistakes().length + ' tuoi errori da ripassare';
  var attempts = (state.puzzles && state.puzzles.attempts) || 0;
  if (attempts < 12) return 'Ancora pochi dati per individuare un punto debole: gioca puzzle e partite';
  return 'Nessuna debolezza evidente nei temi con almeno 4 tentativi';
}
function themeName(key) {
  var t = CC.content && CC.content.themesIt && CC.content.themesIt[key];
  if (!t) return key;
  return typeof t === 'string' ? t : (t.name || t.title || key);
}
function themeDesc(key) {
  var t = CC.content && CC.content.themesIt && CC.content.themesIt[key];
  return t && typeof t === 'object' ? (t.description || t.desc || t.text || '') : '';
}
/* I temi Lichess arrivano in ordine alfabetico: vantaggio/fase/
   lunghezza/master non devono rubare chip, descrizione e indizio
   ai motivi tattici specifici. A puzzle finito mateInN va in alto;
   nell'indizio L1 invece e' uno spoiler (dice gia' l'esito), quindi
   si preferisce un motivo tattico non-mate. */
var PUZZLE_THEME_LOW = { advantage: 1, crushing: 1, opening: 1,
  middlegame: 1, endgame: 1, bishopEndgame: 1, knightEndgame: 1,
  pawnEndgame: 1, queenEndgame: 1, queenRookEndgame: 1,
  rookEndgame: 1, oneMove: 1, short: 1, long: 1, veryLong: 1,
  master: 1, masterVsMaster: 1 };
function puzzleThemeRank(key, forHint) {
  key = String(key || '');
  if (/^mateIn\d+$/.test(key)) return forHint ? 90 : 0;
  if (key === 'mate') return forHint ? 85 : 1;
  if (/Mate$/.test(key)) return forHint ? 50 : 5;
  if (PUZZLE_THEME_LOW[key]) return 100;
  return 10;
}
function sortedPuzzleThemes(themes, forHint) {
  return (Array.isArray(themes) ? themes : [])
    .filter(function (t) { return typeof t === 'string' && t; })
    .map(function (t, i) { return { t: t, i: i, r: puzzleThemeRank(t, forHint) }; })
    .sort(function (a, b) { return a.r - b.r || a.i - b.i; })
    .map(function (x) { return x.t; });
}
function hintPuzzleTheme(themes) {
  var sorted = sortedPuzzleThemes(themes, true);
  for (var i = 0; i < sorted.length; i++)
    if (puzzleThemeRank(sorted[i], true) < 85) return sorted[i];
  /* Restano solo mate/mateInN e temi generici: meglio il generico
     (vantaggio/fase) dello spoiler; solo mate = nessun tema, il
     coach ragiona sulla posizione senza dire l'esito. */
  for (var j = 0; j < sorted.length; j++)
    if (PUZZLE_THEME_LOW[sorted[j]]) return sorted[j];
  return null;
}

function recoveredBannerHtml() {
  if (!storeRecovered) return '';
  var hasRaw = false, copySaved = null;
  try { hasRaw = !!(CC.store && CC.store.CORRUPT_KEY && localStorage.getItem(CC.store.CORRUPT_KEY)); } catch (e) {}
  try {
    if (CC.store && CC.store.corruptCopySaved != null)
      copySaved = typeof CC.store.corruptCopySaved === 'function'
        ? CC.store.corruptCopySaved() : CC.store.corruptCopySaved;
  } catch (e) { copySaved = null; }
  if (copySaved === false) {
    return '<div class="feedback bad"><div class="fb-title">⚠ Dati salvati non leggibili</div>' +
      'All’avvio i dati su questo dispositivo erano corrotti o di una versione non supportata e ' +
      'l’app è ripartita da zero. Attenzione: la copia grezza dei dati precedenti NON è stata salvata, ' +
      'quindi non posso fartela scaricare e quei dati potrebbero non essere recuperabili. ' +
      'Esporta subito un backup dei dati attuali da Progressi.' +
      '</div>';
  }
  return '<div class="feedback bad"><div class="fb-title">⚠ Dati salvati non leggibili</div>' +
    'All’avvio i dati su questo dispositivo erano corrotti o di una versione non supportata: ' +
    'l’app è ripartita da zero senza cancellare la copia grezza.' +
    (hasRaw ? '<button class="btn block" id="recovered-export" style="margin-top:10px">Scarica copia grezza dei dati</button>' : '') +
    '</div>';
}
function bindRecoveredBanner(view) {
  var b = $('#recovered-export', view);
  if (b) b.onclick = function () {
    try {
      var raw = localStorage.getItem(CC.store.CORRUPT_KEY) || '';
      download('scacchi-coach-dati-grezzi.json', raw, 'application/json');
    } catch (e) { toast('Copia grezza non disponibile.'); }
  };
}
/* ---------- OGGI + sessione ---------- */
function screenOggi(view) {
  var min = settings().sessionMin || 15;
  var cg = state.currentGame;
  var solved = state.puzzles.solved || 0, attempts = state.puzzles.attempts || 0;
  view.innerHTML = recoveredBannerHtml() + header('Pronto per oggi?', 'Livello puzzle stimato ' + Math.round(state.profile.puzzleRating || 1300) + ' · ' + weaknessText()) +
    '<div class="hero"><h2 style="margin-top:0">Sessione del giorno</h2>' +
    '<div class="seg" id="sess-min">' + [5, 15, 30].map(function (m) { return '<button type="button" data-min="' + m + '" class="' + (m === min ? 'on' : '') + '">' + m + ' min</button>'; }).join('') + '</div>' +
    '<p class="muted" id="sess-desc"></p>' +
    '<button class="btn primary block" id="sess-start">Inizia sessione</button></div>' +
    (cg ? '<div class="card"><h3 style="margin-top:0">Partita in corso</h3><p class="muted">Contro livello ' + esc(cg.level) + ' · ' + (Array.isArray(cg.movesUci) ? cg.movesUci.length : 0) + ' semimosse giocate</p>' +
      '<div class="grid2"><button class="btn primary" id="resume-game">Riprendi</button><button class="btn danger" id="discard-game">Scarta</button></div></div>' : '') +
    '<h2>Azioni rapide</h2><div class="grid3">' +
    '<button class="btn" id="quick-puzzle">♟ Puzzle</button>' +
    '<button class="btn" id="quick-game">♞ Partita</button>' +
    '<button class="btn" id="quick-mistake">↺ Errore' + (dueMistakes().length ? ' (' + dueMistakes().length + ')' : '') + '</button></div>' +
    '<div class="card"><div class="row spread"><span>Sessioni completate</span><strong>' + (state.profile.sessions || 0) + '</strong></div>' +
    '<div class="row spread"><span>Puzzle risolti</span><strong>' + solved + (attempts ? ' / ' + attempts : '') + '</strong></div>' +
    '<div class="row spread"><span>Partite salvate</span><strong>' + (state.games || []).length + '</strong></div>' +
    '<div class="row spread"><span>Serie di giorni</span><strong>' + activeStreak() + '</strong></div></div>';
  function desc() {
    var m = settings().sessionMin || 15, plan = sessionPlan(m);
    $('#sess-desc').textContent = plan.map(function (p) { return p.count + ' ' + p.label; }).join(' · ') + ' — finibile davvero in ' + m + ' minuti.';
  }
  $$('#sess-min button', view).forEach(function (b) {
    b.onclick = function () { settings().sessionMin = Number(b.dataset.min); save(); $$('#sess-min button', view).forEach(function (x) { x.classList.toggle('on', x === b); }); desc(); };
  });
  desc();
  bindRecoveredBanner(view);
  $('#sess-start').onclick = function () { startSession(settings().sessionMin || 15); };
  if (cg) {
    $('#resume-game').onclick = function () { go('gioca', { resume: true }); };
    $('#discard-game').onclick = function () { confirmModal('Scartare la partita?', 'La partita in corso verrà eliminata.', 'Scarta').then(function (ok) { if (ok) { state.currentGame = null; save(true); go('oggi'); } }); };
  }
  $('#quick-puzzle').onclick = function () { go('puzzle'); };
  $('#quick-game').onclick = function () { go('gioca'); };
  $('#quick-mistake').onclick = function () { go('errori'); };
}
function sessionPlan(min) {
  if (min <= 5) return [{ type: 'puzzle', count: 3, label: 'puzzle' }, { type: 'mistake', count: 1, label: 'tuo errore' }];
  if (min <= 15) return [{ type: 'puzzle', count: 6, label: 'puzzle' }, { type: 'mistake', count: 2, label: 'tuoi errori' }, { type: 'endgame', count: 1, label: 'finale' }, { type: 'strategy', count: 1, label: 'strategia' }];
  return [{ type: 'puzzle', count: 10, label: 'puzzle' }, { type: 'mistake', count: 3, label: 'tuoi errori' }, { type: 'opening', count: 1, label: 'apertura' }, { type: 'endgame', count: 1, label: 'finale' }, { type: 'strategy', count: 2, label: 'strategia' }];
}
function startSession(min) {
  var queue = [];
  sessionPlan(min).forEach(function (p) { for (var i = 0; i < p.count; i++) queue.push(p.type); });
  var idx = 0, results = { ok: 0, tot: 0 }, attempted = 0;
  function step() {
    bumpGen(); runCleanups();
    var view = $('#view'); view.innerHTML = '';
    if (idx >= queue.length) {
      /* Saltare tutto non conta: sessione/streak solo con almeno meta' esercizi tentati. */
      var counted = attempted * 2 >= queue.length && attempted > 0;
      if (counted) {
        var today = dayKey();
        state.profile.lastDay = cleanDayKey(state.profile.lastDay);
        if (state.profile.lastDay !== today) {
          var yDate = new Date(); yDate.setDate(yDate.getDate() - 1);
          state.profile.streak = state.profile.lastDay === dayKey(yDate) ? (state.profile.streak || 0) + 1 : 1;
          state.profile.lastDay = today;
        }
        state.profile.sessions = (state.profile.sessions || 0) + 1; save(true);
      }
      view.innerHTML = header(counted ? 'Sessione completata' : 'Sessione saltata', counted ? 'Bravo: lavoro vero, non punti gratis.' : 'Hai saltato quasi tutto: la sessione non conta per serie e statistiche. Riprova quando hai 5 minuti veri.') +
        '<div class="card center"><div class="stat-num">' + results.ok + '/' + results.tot + '</div><p class="muted">esercizi riusciti · ' + esc(weaknessText()) + '</p></div>' +
        '<div class="grid2"><button class="btn primary" id="s-home">Torna a Oggi</button><button class="btn" id="s-game">Gioca una partita</button></div>';
      $('#s-home').onclick = function () { go('oggi'); };
      $('#s-game').onclick = function () { go('gioca'); };
      revealStart(view);
      return;
    }
    var type = queue[idx];
    view.innerHTML = '<div class="row spread"><strong>Sessione ' + min + ' min</strong><span class="muted">' + (idx + 1) + ' di ' + queue.length + '</span></div>' +
      '<div class="progress" role="progressbar" aria-label="Avanzamento sessione" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(idx / queue.length * 100) + '" style="margin:8px 0 4px"><i style="width:' + Math.round(idx / queue.length * 100) + '%"></i></div><div id="sess-slot"></div>' +
      '<button class="btn ghost block" id="sess-skip">Salta esercizio</button><button class="btn ghost block" id="sess-quit">Termina sessione</button>';
    var slot = $('#sess-slot', view);
    /* Idempotenza per step: doppio tap su Salta/Avanti (anche quello
       dell'esercizio, via onDone) avanza una volta sola. */
    var advanced = false;
    function advance(fn) { if (advanced) return; advanced = true; fn(); }
    var done = function (ok) {
      advance(function () { results.tot++; attempted++; if (ok) results.ok++; idx++; step(); });
    };
    $('#sess-skip').onclick = function () {
      advance(function () { idx++; step(); });
    };
    $('#sess-quit').onclick = function () { advance(function () { go('oggi'); }); };
    try {
      if (type === 'puzzle') renderPuzzle(slot, { onDone: done, compact: true });
      else if (type === 'mistake') { if (dueMistakes().length) renderMistake(slot, dueMistakes()[0], { onDone: done }); else renderPuzzle(slot, { onDone: done, compact: true }); }
      else if (type === 'endgame') renderEndgame(slot, pickEndgame(), { onDone: done, compact: true });
      else if (type === 'strategy') renderStrategy(slot, pickStrategy(), { onDone: done });
      else if (type === 'opening') renderOpeningTrainer(slot, pickOpeningLine(), 'ricorda', { onDone: done });
      else renderPuzzle(slot, { onDone: done, compact: true });
    } catch (e) { slot.innerHTML = '<div class="feedback warn">Esercizio non disponibile: ' + esc(e.message) + '</div>'; }
    revealStart(view); /* ogni passo: board/inizio in vista, focus sullo stato */
  }
  step();
}

/* ---------- PUZZLE ---------- */
function pickPuzzle() {
  var all = Array.isArray(CC.puzzles) ? CC.puzzles : [];
  if (!all.length) return null;
  /* Ripasso scaduto prima di tutto: la coda review era scritta ma mai letta. */
  var review = (state.puzzles && Array.isArray(state.puzzles.review)) ? state.puzzles.review : [];
  var due = review.filter(function (r) { return isObj(r) && r.id != null && numOr(r.due, 0) <= now(); })
    .sort(function (a, b) { return numOr(a.due,0) - numOr(b.due,0); });
  for (var di = 0; di < due.length; di++) {
    var hit = all.filter(function (p) { return String(p.id) === String(due[di].id); })[0];
    if (hit) return hit;
  }
  var rating = state.profile.puzzleRating || 1300;
  var seen = (state.puzzles && state.puzzles.seen) || {};
  var pool = all.filter(function (p) { return p && p.fen && Array.isArray(p.moves) && p.moves.length >= 2; });
  var fresh = pool.filter(function (p) { return !seen[p.id]; });
  if (fresh.length > 20) pool = fresh;
  pool.sort(function (a, b) { return Math.abs((a.rating || 1300) - rating) - Math.abs((b.rating || 1300) - rating); });
  var top = pool.slice(0, Math.min(60, pool.length));
  return top[Math.floor(Math.random() * top.length)];
}
function updatePuzzleRating(puzzle, solved, hints, errors) {
  var r = state.profile.puzzleRating || 1300, pr = puzzle.rating || 1300;
  var expected = 1 / (1 + Math.pow(10, (pr - r) / 400));
  /* Indizi ed errori abbassano il punteggio: un successo assistito
     o dopo tentativi sbagliati non gonfia il rating come uno pulito. */
  var score = solved
    ? Math.max(0.2, 1 - (hints || 0) * 0.2 - (errors || 0) * 0.2) : 0;
  state.profile.puzzleRating = clamp(Math.round(r + 32 * (score - expected)), 400, 3200);
  if (!isObj(state.puzzles.byTheme)) state.puzzles.byTheme = {};
  (puzzle.themes || []).forEach(function (t) {
    var by = state.puzzles.byTheme[t];
    if (!isObj(by)) by = state.puzzles.byTheme[t] = { attempts: 0, solved: 0 };
    by.attempts++; if (solved) by.solved++;
  });
}
function renderPuzzle(container, opts) {
  opts = opts || {};
  var puzzle = opts.puzzle || pickPuzzle();
  if (!puzzle) { container.innerHTML = '<div class="feedback warn"><div class="fb-title">Nessun puzzle disponibile</div>Il database dei puzzle non è caricato.</div>'; if (opts.onDone) container.innerHTML += '<button class="btn primary block" id="pz-next">Avanti</button>', $('#pz-next', container).onclick = function () { opts.onDone(false); }; return; }
  var chess = tryChess(puzzle.fen);
  if (!chess) {
    /* Via d'uscita anche fuori sessione: senza pulsante restava
       solo il back, e in sessione contava come esercizio saltato. */
    container.innerHTML = '<div class="feedback bad">Puzzle con posizione non valida, saltato.</div>' +
      '<button class="btn primary block" id="pz-next">Avanti</button>';
    $('#pz-next', container).onclick = function () {
      if (opts.onDone) opts.onDone(false);
      else { var o2 = {}; for (var k in opts) o2[k] = opts[k]; delete o2.puzzle; renderPuzzle(container, o2); }
    };
    return;
  }
  var userColor = chess.turn() === 'w' ? 'b' : 'w'; /* prima mossa = avversario */
  var idx = 0, hints = Math.max(0, Math.floor(numOr(opts.carryHints, 0))),
    errors = Math.max(0, Math.floor(numOr(opts.carryErrors, 0))),
    finished = false, busy = true, outcome = null, checkingAlt = false;
  var practice = !!opts.practice;
  /* Soluzione vista (anche solo in playback, prima della fine):
     Riprova non azzera l'esito. Il tentativo conta una volta sola
     come non risolto (rating/SRS), poi Riprova diventa pratica. */
  var solutionSeen = !!opts.solutionSeen;
  var ct = compToken(container);
  container.innerHTML = (opts.compact ? '' : header('Puzzle tattico', 'Trova la mossa migliore. Il tema si scopre dopo.')) +
    '<div class="row spread"><span class="chip">Rating puzzle ' + esc(puzzle.rating || '—') + '</span><span class="chip" id="pz-my-rating">Tu: ' + Math.round(state.profile.puzzleRating || 1300) + '</span></div>' +
    '<div class="board-wrap"><div id="pz-board"></div></div>' +
    '<div id="pz-msg" class="feedback" aria-live="polite">Osserva la mossa dell’avversario…</div>' +
    '<div class="controls"><button class="btn" id="pz-hint">💡 Indizio</button><button class="btn" id="pz-solution">Soluzione</button>' +
    '<button class="btn" id="pz-retry">↺ Riprova</button><button class="btn primary" id="pz-next" disabled>Avanti</button></div>';
  var msg = $('#pz-msg', container);
  var board = new Board($('#pz-board', container), {
    chess: chess, orientation: userColor, movableColor: userColor,
    interactive: function () { return !busy && !finished && chess.turn() === userColor; },
    onMove: function (from, to, promo) { return puzzleMove(from, to, promo); }
  });
  onCleanup(function () { board.destroy(); });
  function say(title, body, cls) { msg.className = 'feedback ' + (cls || ''); msg.innerHTML = '<div class="fb-title">' + esc(title) + '</div>' + (body ? '<div>' + body + '</div>' : ''); }
  function finish(solved, note) {
    if (finished || !ct.alive()) return;
    if (solutionSeen && !practice) {
      solved = false;
      note = note || 'Avevi visto la soluzione: questo tentativo conta come non risolto (una sola volta), il puzzle torna nel ripasso.';
    }
    finished = true; busy = false; outcome = solved;
    if (!practice) {
      /* Formati canonici dello store: seen {at,success,hints}, review con
         snapshot completo. I vecchi formati venivano scartati a ogni save. */
      state.puzzles.attempts = (state.puzzles.attempts || 0) + 1;
      if (solved) state.puzzles.solved = (state.puzzles.solved || 0) + 1;
      if (!isObj(state.puzzles.seen)) state.puzzles.seen = {};
      state.puzzles.seen[puzzle.id] = { at: now(), success: !!solved, hints: hints };
      /* Un solo addebito a fine tentativo: gli errori non scalano
         il rating uno a uno (score 0 se non risolto, errori/indizi
         riducono solo il punteggio di un successo). finish e'
         idempotente (guard finished): niente doppio penalty. */
      updatePuzzleRating(puzzle, solved, hints, errors);
      if (!Array.isArray(state.puzzles.review)) state.puzzles.review = [];
      state.puzzles.review = state.puzzles.review.filter(function (r) {
        return !(isObj(r) && String(r.id) === String(puzzle.id));
      });
      if (!solved || hints >= 3 || errors > 0) {
        /* Assistito/sbagliato prima: non e' un ricordo perfetto,
           il puzzle torna nel ripasso anche se alla fine risolto. */
        state.puzzles.review.push({
          id: puzzle.id, fen: puzzle.fen, moves: (puzzle.moves || []).slice(),
          rating: puzzle.rating || 1300, themes: (puzzle.themes || []).slice(),
          due: now() + 86400000, intervalDays: 1
        });
      }
      save();
    }
    var themes = sortedPuzzleThemes(puzzle.themes, false).slice(0, 3).map(function (t) { return '<span class="chip good">' + esc(themeName(t)) + '</span>'; }).join('');
    var desc = sortedPuzzleThemes(puzzle.themes, false).map(themeDesc).filter(Boolean)[0] || '';
    var line = solutionLine(puzzle);
    say(solved ? 'Risolto ✓' : 'Soluzione', (note ? esc(note) + '<br>' : '') + themes + (desc ? '<p>' + esc(desc) + '</p>' : '') +
      (line ? '<p class="small muted">Linea: ' + esc(line) + '</p>' : '') +
      (practice
        ? '<p class="small muted">Pratica libera: questo riprova non conta per tentativi e rating.</p>'
        : '<p class="small muted">Il tuo nuovo rating: ' + Math.round(state.profile.puzzleRating) + '</p>'), solved ? 'good' : 'warn');
    feedback(solved ? 'good' : 'bad');
    var myRatingEl = $('#pz-my-rating', container);
    if (myRatingEl) myRatingEl.textContent = 'Tu: ' + Math.round(state.profile.puzzleRating || 1300);
    var hintB = $('#pz-hint', container), solB = $('#pz-solution', container);
    if (hintB) hintB.disabled = true; if (solB) solB.disabled = true;
    var next = $('#pz-next', container); next.disabled = false;
    var nextClicked = false;
    next.onclick = function () {
      if (nextClicked) return; nextClicked = true; next.disabled = true;
      if (opts.onDone) {
        /* In sessione conta l'esito del primo tentativo, non della pratica;
           con errori o mossa rivelata dall'indizio non e' perfetto. */
        opts.onDone(practice && opts.practiceOutcome != null ? opts.practiceOutcome
          : (solved && errors === 0 && hints < 3));
      } else {
        var o2 = {}; for (var k in opts) o2[k] = opts[k];
        delete o2.puzzle; delete o2.practice; delete o2.practiceOutcome;
        delete o2.carryHints; delete o2.carryErrors; delete o2.solutionSeen;
        renderPuzzle(container, o2);
      }
    };
    board.render();
    focusCtaIfLost(next);
  }
  function solutionLine(p) {
    var c = tryChess(p.fen); if (!c) return '';
    var out = [];
    try { p.moves.forEach(function (u, i) { var m = applyUci(c, u); out.push((i % 2 === 0 ? '' : '') + sanIt(m.san)); }); } catch (e) {}
    return out.join(' ');
  }
  function playOpponent() {
    if (idx >= puzzle.moves.length) { finish(true); return; }
    busy = true; board.render();
    ct.later(function () {
      if (!ct.alive() || finished) return;
      try { var m = applyUci(chess, puzzle.moves[idx]); idx++; board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); }
      catch (e) { finish(false, 'Sequenza del puzzle non valida.'); return; }
      busy = false;
      if (idx >= puzzle.moves.length) { finish(true, 'Avversario: ' + sanIt(m.san) + '.'); return; }
      say('Tocca a te', 'Avversario: ' + sanIt(m.san) + '. Gioca col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '. Cerca scacchi, catture e minacce.');
      board.render();
    }, 550);
  }
  function puzzleMove(from, to, promo) {
    if (finished || busy || !ct.alive()) return Promise.resolve(false);
    var uci = from + to + (promo || '');
    var expected = puzzle.moves[idx];
    var fenBefore = chess.fen();
    var clone = tryChess(fenBefore); var mv;
    try { mv = applyUci(clone, uci); } catch (e) { return Promise.resolve(false); }
    if (uci === expected || (expected && uci.slice(0, 4) === expected.slice(0, 4) && !expected[4])) {
      applyUci(chess, uci); idx++; board.setPosition(chess, mv); feedback(mv.captured ? 'capture' : 'move');
      if (idx >= puzzle.moves.length) finish(true);
      else { say('Giusto ✓', 'Continua la combinazione…', 'good'); playOpponent(); }
      return Promise.resolve(true);
    }
    /* alternativa: accettata se il motore la valuta (quasi) altrettanto vincente */
    busy = true; checkingAlt = true;
    var retryBtn = $('#pz-retry', container);
    if (retryBtn) retryBtn.disabled = true; /* niente Riprova durante il controllo */
    say('Controllo col motore…', 'Verifico se anche questa mossa vince.');
    return checkAlternative(fenBefore, clone.fen(), userColor).then(function (okAlt) {
      if (!ct.alive() || finished) return false;
      busy = false; checkingAlt = false;
      var rb = $('#pz-retry', container); if (rb) rb.disabled = false;
      if (okAlt == null) {
        say('Controllo non riuscito', 'Il motore non ha risposto: riprova la mossa, non conta come errore.', 'warn');
        board.render();
        return false;
      }
      if (okAlt) {
        applyUci(chess, uci); board.setPosition(chess, mv);
        finish(true, 'Mossa diversa dalla soluzione, ma il motore conferma che vince lo stesso. Ottimo occhio.');
        return true;
      }
      errors++; feedback('bad');
      say('Non è questa', errors >= 2 ? 'Usa un indizio o guarda la soluzione: poi questo puzzle tornerà nel ripasso.' : 'Riprova: cosa minaccia l’avversario, cosa è indifeso?', 'bad');
      board.render();
      return false;
    });
  }
  $('#pz-hint', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    hints = Math.min(3, hints + 1);
    var expected = puzzle.moves[idx];
    var text = null;
    if (CC.coach && CC.coach.hintFor) { try { text = CC.coach.hintFor(chess.fen(), expected, hints, hintPuzzleTheme(puzzle.themes)); } catch (e) {} }
    if (!text) {
      if (hints === 1) text = 'Cerca scacchi, catture e minacce. Tema nascosto, ma guarda i pezzi indifesi e il re avversario.';
      else if (hints === 2) { text = 'Il pezzo da muovere è in ' + expected.slice(0, 2) + '.'; board.hintSquare = expected.slice(0, 2); }
      else { text = 'La mossa è ' + sanOfUci(chess.fen(), expected) + '.'; board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]); }
    } else if (hints === 2) board.hintSquare = expected.slice(0, 2);
    else if (hints >= 3) board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]);
    say('Indizio ' + hints + '/3', esc(text), 'warn'); board.render();
  };
  $('#pz-solution', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    solutionSeen = true; /* da subito: Riprova durante il playback non aggira */
    busy = true;
    var step = function () {
      if (!ct.alive() || finished) return;
      if (idx >= puzzle.moves.length) { finish(false, 'Guardare la soluzione va bene: l’importante è capire il motivo.'); return; }
      try { var m = applyUci(chess, puzzle.moves[idx]); idx++; board.setPosition(chess, m); } catch (e) { finish(false); return; }
      ct.later(step, 650);
    };
    say('Soluzione', 'Segui la sequenza sulla scacchiera…', 'warn'); step();
  };
  $('#pz-retry', container).onclick = function () {
    if (checkingAlt) return; /* controllo alternativa in corso: aspetta il verdetto */
    var o2 = {}; for (var k in opts) o2[k] = opts[k];
    o2.puzzle = puzzle;
    /* Riprova dopo aver finito (risolto o soluzione vista) = pratica libera:
       niente secondo conteggio di tentativi/risolti/rating sullo stesso puzzle. */
    if (finished || practice) {
      o2.practice = true;
      if (o2.practiceOutcome == null) o2.practiceOutcome = !!(outcome && errors === 0 && hints < 3);
      delete o2.carryHints; delete o2.carryErrors; delete o2.solutionSeen;
    } else if (solutionSeen) {
      /* Playback interrotto con Riprova: l'esito resta 'soluzione
         vista' e verra' contato una volta alla fine del riprova. */
      o2.solutionSeen = true;
      o2.carryHints = hints; o2.carryErrors = errors;
      toast('Hai visto la soluzione: questo tentativo conta come non risolto, poi riprovi in pratica libera.');
    } else if (hints > 0 || errors > 0 || idx > 1) {
      /* Riprova a meta' tentativo: indizi/errori/progresso non si
         azzerano, altrimenti rating e ripasso si aggirano gratis. */
      o2.carryHints = hints; o2.carryErrors = errors;
      toast('Riprova con gli stessi indizi ed errori contati: niente azzeramento.');
    }
    renderPuzzle(container, o2);
  };
  if (opts.compact) revealStart(container, '#pz-msg');
  else {
    /* Puzzle standalone: in cima alla view, cosi' '‹ Allenati' e il
       titolo restano visibili (revealStart scrollava alla board e
       spingeva il back sopra il viewport, a ingresso e dopo Avanti). */
    try { window.scrollTo(0, 0); } catch (e) {}
    if (msg) {
      if (!msg.hasAttribute('tabindex')) msg.setAttribute('tabindex', '-1');
      try { msg.focus({ preventScroll: true }); } catch (e) { try { msg.focus(); } catch (e2) {} }
    }
  }
  playOpponent();
}
function checkAlternative(fenBefore, fenAfter, userColor) {
  /* true = alternativa valida, false = non valida,
     null = dati assenti (cancelled/timeout/linee vuote): non giudicare. */
  /* Matto alternativo (mateIn1 con piu' matti possibili): fatto
     locale, accettato senza motore anche se non e' la mossa registrata. */
  var afterProbe = (typeof tryChess === 'function') ? tryChess(fenAfter) : null;
  if (afterProbe && afterProbe.isCheckmate()) return Promise.resolve(true);
  if (!engineReady()) return Promise.resolve(null);
  return Promise.all([
    analyze(fenBefore, { movetime: 500, multipv: 1 }),
    analyze(fenAfter, { movetime: 500, multipv: 1 })
  ]).then(function (res) {
    var before = res[0] || {}, after = res[1] || {};
    /* Matto dato dall'utente: dopo la sua mossa tocca all'avversario
       ed e' scacco matto. analyze ritorna lines:[] terminale. */
    if (after.terminal === 'checkmate') return true;
    var bestLine = before.lines && before.lines[0];
    if (!bestLine || before.cancelled || before.timeout) return null;
    var afterCp;
    var afterLine = after.lines && after.lines[0];
    /* Dati inaffidabili (degraded/bound) o motori diversi tra prima e
       dopo: confronto non valido, non giudicare (null = riprova). */
    if (before.degraded || before.degradedRetry || bestLine.bound ||
        (afterLine && (after.degraded || after.degradedRetry ||
          afterLine.bound || before.engine !== after.engine)))
      return null;
    if (afterLine) {
      if (after.cancelled || after.timeout) return null;
      afterCp = cpOfLine(afterLine);
    } else if (after.terminal === 'stalemate' || after.terminal === 'draw') {
      afterCp = 0; /* patta forzata: si confronta con la migliore */
    } else return null;
    var bestCp = cpOfLine(bestLine);
    var wpBest = userColor === 'w' ? winPct(bestCp) : 100 - winPct(bestCp);
    var wpAfter = userColor === 'w' ? winPct(afterCp) : 100 - winPct(afterCp);
    return wpAfter >= wpBest - 8; /* anche in posizioni pari/difensive: conta il confronto con la migliore, non una soglia assoluta; 8 punti assorbe il rumore del motore di riserva */
  }).catch(function () { return null; });
}

/* ---------- RIPASSO ERRORI ---------- */
function renderMistake(container, mistake, opts) {
  opts = opts || {};
  if (!mistake) {
    container.innerHTML = '<div class="feedback good"><div class="fb-title">Nessun errore da ripassare</div>Quando sbaglierai in partita, le posizioni torneranno qui al momento giusto.</div>' +
      (opts.onDone ? '<button class="btn primary block" id="mk-next">Avanti</button>' : '');
    if (opts.onDone) $('#mk-next', container).onclick = function () { opts.onDone(true); };
    return;
  }
  var chess = tryChess(mistake.fen);
  if (!chess || !mistake.bestUci) {
    container.innerHTML = '<div class="feedback warn">Posizione salvata incompleta, rimossa dal ripasso.</div>' +
      '<button class="btn primary block" id="mk-next">Avanti</button>';
    state.mistakes = (state.mistakes || []).filter(function (m) { return m.id !== mistake.id; }); save();
    $('#mk-next', container).onclick = function () {
      if (opts.onDone) opts.onDone(false);
      else { var due = dueMistakes(); if (due.length) renderMistake(container, due[0], opts); else go('allenati'); }
    };
    return;
  }
  var userColor = chess.turn(), finished = false, hints = 0, busy = false;
  var ct = compToken(container);
  container.innerHTML = (opts.compact ? '' : header('I miei errori', 'Qui avevi sbagliato. Trova la mossa migliore.')) +
    '<div class="row"><span class="chip warn">' + esc(themeName(mistake.theme || 'errore')) + '</span>' +
    (mistake.sanPlayed ? '<span class="chip">Avevi giocato ' + esc(sanIt(mistake.sanPlayed)) + '</span>' : '') + '</div>' +
    '<div class="board-wrap"><div id="mk-board"></div></div>' +
    '<div id="mk-msg" class="feedback" aria-live="polite">Tocca a te col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + ': trova la mossa che hai mancato.</div>' +
    '<div class="controls"><button class="btn" id="mk-hint">💡 Indizio</button><button class="btn" id="mk-show">Mostra</button>' +
    '<button class="btn primary" id="mk-next" disabled>Avanti</button></div>';
  var msg = $('#mk-msg', container);
  var board = new Board($('#mk-board', container), {
    chess: chess, orientation: userColor, movableColor: userColor,
    interactive: function () { return !finished && !busy; },
    onMove: function (from, to, promo) {
      if (finished || busy) return Promise.resolve(false);
      var uci = from + to + (promo || '');
      var clone = tryChess(chess.fen()); var mv;
      try { mv = applyUci(clone, uci); } catch (e) { return Promise.resolve(false); }
      var judge = function (ok) {
        busy = false;
        if (finished || !ct.alive()) return false;
        if (ok == null) {
          msg.className = 'feedback warn';
          msg.innerHTML = '<div class="fb-title">Controllo non riuscito</div>Il motore non ha risposto: riprova la mossa.';
          board.render(); return false;
        }
        if (ok) {
          applyUci(chess, uci); board.setPosition(chess, mv); complete(true);
          return true;
        }
        feedback('bad');
        msg.className = 'feedback bad';
        msg.innerHTML = '<div class="fb-title">Non ancora</div>' + esc(mistake.explanation || 'Quella mossa non risolve il problema. Cerca scacchi, catture e minacce.');
        board.render(); return false;
      };
      if (uci === mistake.bestUci || (mistake.bestUci && uci.slice(0, 4) === mistake.bestUci.slice(0, 4) && !mistake.bestUci[4])) return Promise.resolve(judge(true));
      busy = true;
      msg.className = 'feedback'; msg.textContent = 'Controllo col motore…';
      return checkAlternative(mistake.fen, clone.fen(), userColor).then(judge);
    }
  });
  onCleanup(function () { board.destroy(); });
  function complete(ok) {
    if (finished || !ct.alive()) return;
    finished = true; busy = false;
    /* Indizio che rivela pezzo/mossa: successo assistito, la SRS
       NON avanza (reps fermi, ricontrollo domani) e in sessione
       non conta come ricordo perfetto. */
    var assisted = ok && hints > 0;
    var cleanOk = ok && !assisted;
    var intervals = [1, 3, 7, 16, 35];
    mistake.reps = cleanOk ? (mistake.reps || 0) + 1 : (ok ? (mistake.reps || 0) : 0);
    mistake.intervalDays = intervals[clamp(mistake.reps - 1, 0, intervals.length - 1)] || 1;
    if (!cleanOk) mistake.intervalDays = 1;
    mistake.due = now() + mistake.intervalDays * 86400000;
    save();
    msg.className = 'feedback ' + (ok ? 'good' : 'warn');
    msg.innerHTML = '<div class="fb-title">' + (assisted ? 'Esatto, ma con indizio' : ok ? 'Esatto ✓' : 'La mossa era ' + esc(sanIt(mistake.sanBest || sanOfUci(mistake.fen, mistake.bestUci)))) + '</div>' +
      (assisted ? '<p>Con l’indizio non conta come ricordo perfetto: la posizione torna presto, senza avanzare nel ripasso.</p>' : '') +
      (mistake.explanation ? '<p>' + esc(mistake.explanation) + '</p>' : '') +
      '<p class="small muted">Questa posizione tornerà tra ' + mistake.intervalDays + (mistake.intervalDays === 1 ? ' giorno' : ' giorni') + '.</p>';
    feedback(ok ? 'good' : 'bad');
    $('#mk-hint', container).disabled = true;
    $('#mk-show', container).disabled = true;
    var next = $('#mk-next', container); next.disabled = false;
    var mkNextClicked = false;
    next.onclick = function () {
      if (mkNextClicked) return; mkNextClicked = true; next.disabled = true;
      if (opts.onDone) opts.onDone(cleanOk);
      else { var due = dueMistakes(); if (due.length) renderMistake(container, due[0], opts); else go('allenati'); }
    };
    board.render();
    focusCtaIfLost(next);
  }
  $('#mk-hint', container).onclick = function () {
    if (finished || busy || !ct.alive()) return; hints++;
    if (hints === 1) { board.hintSquare = (mistake.bestUci || '').slice(0, 2); msg.className = 'feedback warn'; msg.textContent = 'Il pezzo da muovere è evidenziato.'; }
    else { board.setArrows([{ from: mistake.bestUci.slice(0, 2), to: mistake.bestUci.slice(2, 4) }]); msg.className = 'feedback warn'; msg.textContent = 'La mossa è ' + sanOfUci(mistake.fen, mistake.bestUci) + '. Ora giocala tu.'; }
    board.render();
  };
  $('#mk-show', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    try { var m = applyUci(chess, mistake.bestUci); board.setPosition(chess, m); } catch (e) {}
    board.setArrows([{ from: mistake.bestUci.slice(0, 2), to: mistake.bestUci.slice(2, 4), color: 'rgba(80,160,255,.9)' }]);
    complete(false);
  };
  refocusAfterRender(container, '#mk-msg');
}

/* ---------- STRATEGIA ---------- */
function pickStrategy() {
  var all = (CC.content && CC.content.strategy) || [];
  return all.length ? all[Math.floor(Math.random() * all.length)] : null;
}
function renderStrategy(container, item, opts) {
  opts = opts || {};
  if (!item) { container.innerHTML = '<div class="feedback warn">Esercizi di strategia non disponibili.</div>'; if (opts.onDone) { var ct0 = compToken(container); ct0.later(function () { if (ct0.alive()) opts.onDone(false); }, 600); } return; }
  var chess = tryChess(item.fen);
  container.innerHTML = header(item.title || 'Strategia', item.question || 'Qual è il piano migliore?') +
    '<div class="board-wrap"><div id="st-board"></div></div><div id="st-opts"></div><div id="st-msg" aria-live="polite"></div>' +
    '<button class="btn primary block" id="st-next" disabled>Avanti</button>';
  if (chess) { var b = new Board($('#st-board', container), { chess: chess, orientation: chess.turn(), interactive: false }); onCleanup(function () { b.destroy(); }); }
  var answered = false;
  var optionBtns = [];
  var optsEl = $('#st-opts', container);
  shuffledQuizOptions('strategy:' + item.id, item.options || []).forEach(function (entry, i) {
    var o = entry.opt;
    var btn = document.createElement('button'); btn.className = 'list-item'; btn.type = 'button';
    btn.innerHTML = '<span><span class="li-title">' + String.fromCharCode(65 + i) + '.</span> ' + esc(o.text) + (o.uci && chess ? ' <span class="muted">(' + esc(sanOfUci(item.fen, o.uci)) + ')</span>' : '') + '</span>';
    var optLabel = String.fromCharCode(65 + i) + '. ' + o.text +
      (o.uci && chess ? ' (' + sanOfUci(item.fen, o.uci) + ')' : '');
    optionBtns.push({ btn: btn, opt: o, label: optLabel });
    btn.onclick = function () {
      if (answered) return; answered = true;
      /* Dopo la risposta le opzioni si chiudono davvero (disabled,
         non solo guard JS) e l'esito e' nell'aria-label: il solo
         colore del bordo non lo dice a uno screen reader. Il
         pulsante focalizzato disabilitato perde il focus:
         focusCtaIfLost(next) sotto lo recupera. */
      optionBtns.forEach(function (entry) {
        entry.btn.disabled = true;
        entry.btn.setAttribute('aria-label', entry.label +
          (entry.opt.correct ? ' — risposta corretta'
            : entry.btn === btn ? ' — risposta sbagliata' : ''));
      });
      btn.classList.add('selected');
      btn.style.borderColor = o.correct ? 'var(--accent)' : 'var(--danger)';
      $('#st-msg', container).innerHTML = '<div class="feedback ' + (o.correct ? 'good' : 'bad') + '"><div class="fb-title">' + (o.correct ? 'Piano giusto ✓' : 'Non è il piano migliore') + '</div>' + esc(o.why || '') + '</div>';
      feedback(o.correct ? 'good' : 'bad');
      var next = $('#st-next', container); next.disabled = false;
      focusCtaIfLost(next);
      var stNextClicked = false;
      next.onclick = function () {
        if (stNextClicked) return; stNextClicked = true; next.disabled = true;
        if (opts.onDone) opts.onDone(!!o.correct); else renderStrategy(container, pickStrategy(), opts);
      };
    };
    optsEl.appendChild(btn);
  });
  refocusAfterRender(container, 'h1');
}

/* ---------- APERTURE ---------- */
function openingsList() { return (CC.content && CC.content.openings) || []; }
function pickOpeningLine() {
  var ops = openingsList(); if (!ops.length) return null;
  var op = ops[Math.floor(Math.random() * ops.length)];
  var line = (op.lines || [])[Math.floor(Math.random() * (op.lines || []).length)];
  return line ? { opening: op, line: line } : null;
}
function trapLineSan(line) {
  /* Le linee trappola in content.js sono array UCI: convertile in SAN
     italiano numerato. Accetta anche stringa separata da spazi/virgole. */
  if (!line) return '';
  var toks = Array.isArray(line)
    ? line.map(function (t) { return String(t).trim(); }).filter(Boolean)
    : String(line).trim().split(/[\s,]+/).filter(Boolean);
  if (!toks.length || !toks.every(function (t) { return /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t); }))
    return Array.isArray(line) ? toks.join(' ') : String(line);
  var c = newChess(), out = [];
  try {
    toks.forEach(function (u, i) {
      var m = applyUci(c, u);
      out.push((i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + sanIt(m.san));
    });
    return out.join(' ');
  } catch (e) { return toks.join(' '); }
}
function screenAperture(view) {
  var ops = openingsList();
  view.innerHTML = backBtn('allenati', 'Allenati') + header('Aperture', 'Repertorio piccolo e capito: idee e piani, non memoria cieca.');
  if (!ops.length) { view.innerHTML += '<div class="feedback warn">Contenuti aperture non caricati.</div>'; bindBack(view); return; }
  ops.forEach(function (op) {
    var el = document.createElement('div'); el.className = 'card';
    el.innerHTML = '<div class="row spread"><h3 style="margin:0">' + esc(op.name) + '</h3><span class="chip">' + esc(op.eco || '') + ' · ' + (op.color === 'w' ? 'Bianco' : 'Nero') + '</span></div>' +
      '<p>' + esc(op.idea || '') + '</p><p class="muted small">' + esc(op.plan || '') + '</p><div class="op-lines"></div>' +
      ((op.traps || []).length ? '<details style="margin-top:8px"><summary>Trappole da conoscere (' + op.traps.length + ')</summary>' +
        op.traps.map(function (t) { return '<p><strong>' + esc(t.title) + '</strong><br><span class="muted">' + esc(trapLineSan(t.line)) + '</span><br>' + esc(t.text || '') + '</p>'; }).join('') + '</details>' : '');
    var linesEl = el.querySelector('.op-lines');
    (op.lines || []).forEach(function (line) {
      var key = op.id + ':' + line.name;
      var prog = isObj(state.openings.progress) ? state.openings.progress[key] : null;
      var b = document.createElement('button'); b.className = 'list-item'; b.type = 'button';
      b.innerHTML = '<span><span class="li-title">' + esc(line.name) + '</span><br><span class="li-sub">' + (line.movesUci || []).length + ' semimosse' + (prog ? ' · ricordata ' + esc(prog) + ' volte' : '') + '</span></span><span>›</span>';
      b.onclick = function () { go('apertura', { opening: op, line: line }); };
      linesEl.appendChild(b);
    });
    view.appendChild(el);
  });
  bindBack(view);
}
function screenApertura(view, arg) {
  if (!arg || !arg.opening || !arg.line) { go('aperture'); return; }
  view.innerHTML = backBtn('aperture', 'Aperture') + header(arg.opening.name, arg.line.name) +
    '<div class="seg" id="op-mode"><button type="button" data-m="impara" class="on">Impara</button><button type="button" data-m="ricorda">Ricorda</button></div>' +
    '<div id="op-slot" style="margin-top:10px"></div>';
  bindBack(view);
  var slot = $('#op-slot', view);
  function setMode(m) {
    $$('#op-mode button', view).forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
    bumpGen(); runCleanups(); renderOpeningTrainer(slot, arg, m, {});
  }
  $$('#op-mode button', view).forEach(function (b) { b.onclick = function () { setMode(b.dataset.m); }; });
  renderOpeningTrainer(slot, arg, 'impara', {});
}
function renderOpeningTrainer(container, arg, mode, opts) {
  opts = opts || {};
  if (!arg || !arg.opening || !arg.line) { container.innerHTML = '<div class="feedback warn">Apertura non disponibile.</div>'; if (opts.onDone) { var ct0 = compToken(container); ct0.later(function () { if (ct0.alive()) opts.onDone(false); }, 600); } return; }
  var op = arg.opening, line = arg.line, moves = line.movesUci || [], notes = line.notes || {};
  var chess = newChess(), ply = 0, errors = 0, finished = false, progressCounted = false;
  var hintedPlies = {}; /* indizio contato una sola volta per posizione */
  var ct = compToken(container), oppTimer = null, lastOppSan = null;
  container.innerHTML = '<p class="muted small">' + esc(op.name) + ' — ' + esc(line.name) + ' · ' + (mode === 'impara' ? 'segui le mosse e il perché' : 'trova tu le mosse del repertorio') + '</p>' +
    '<div class="board-wrap"><div id="op-board"></div></div>' +
    '<div id="op-msg" class="feedback" aria-live="polite"></div>' +
    '<div class="controls">' +
    (mode === 'impara' ? '<button class="btn" id="op-prev">‹ Indietro</button><button class="btn primary" id="op-next">Avanti ›</button><button class="btn" id="op-restart">↺ Da capo</button>' : '<button class="btn" id="op-hint">💡 Indizio</button><button class="btn" id="op-restart">↺ Da capo</button>') +
    (opts.onDone ? '<button class="btn primary" id="op-done" disabled>Avanti</button>' : '') + '</div>' +
    '<div class="move-list" id="op-moves"></div>';
  var msg = $('#op-msg', container);
  var board = new Board($('#op-board', container), {
    chess: chess, orientation: op.color || 'w', movableColor: op.color || 'w',
    interactive: function () { return mode === 'ricorda' && !finished && chess.turn() === op.color; },
    onMove: function (from, to, promo) {
      if (finished || !ct.alive()) return Promise.resolve(false);
      var uci = from + to + (promo || ''), expected = moves[ply];
      if (uci === expected || (expected && uci.slice(0, 4) === expected.slice(0, 4) && !expected[4])) {
        var m = applyUci(chess, expected); ply++; board.setPosition(chess, m); feedback('move'); update();
        maybeOpponent(); return Promise.resolve(true);
      }
      errors++; feedback('bad');
      msg.className = 'feedback bad';
      /* In Ricorda non rivelare risposta/nota al primo errore: solo su Indizio. */
      msg.innerHTML = '<div class="fb-title">Fuori repertorio</div>' + (errors >= 2
        ? 'Qui il piano prevede ' + esc(sanOfUci(chess.fen(), expected)) + '. ' + esc(notes[ply] || notes[String(ply)] || '')
        : 'Non è la mossa del repertorio: riprova, o usa Indizio se sei bloccato.');
      board.render(); return Promise.resolve(false);
    }
  });
  onCleanup(function () { if (oppTimer) clearTimeout(oppTimer); board.destroy(); });
  function moveListHtml() {
    var c = newChess(), out = [];
    try {
      moves.slice(0, ply).forEach(function (u, i) {
        var m = applyUci(c, u);
        out.push((i % 2 === 0 ? '<span class="num">' + (i / 2 + 1) + '.</span>' : '') + '<span class="mv' + (i === ply - 1 ? ' cur' : '') + '">' + esc(sanIt(m.san)) + '</span>');
      });
    } catch (e) {}
    return out.join(' ') || '<span class="muted">Posizione iniziale</span>';
  }
  function noteFor(p) { return notes[p] || notes[String(p)] || ''; }
  function update() {
    if (!ct.alive()) return;
    var mvEl = $('#op-moves', container); if (!mvEl) return;
    var prevB = $('#op-prev', container), nextB = $('#op-next', container);
    /* Focus catturato PRIMA di disabilitare: disabilitare l'elemento
       focalizzato sposta il focus su body e il controllo dopo
       non vedrebbe piu' chi lo aveva. */
    var focusedNav = document.activeElement;
    if (prevB) prevB.disabled = ply <= 0;
    if (nextB) nextB.disabled = ply >= moves.length;
    /* Pulsante appena disabilitato col focus sopra: passalo all'altro. */
    if (prevB && nextB &&
        ((prevB.disabled && focusedNav === prevB && !nextB.disabled) ||
         (nextB.disabled && focusedNav === nextB && !prevB.disabled)))
      (focusedNav === prevB ? nextB : prevB).focus();
    mvEl.innerHTML = moveListHtml();
    if (ply >= moves.length) {
      finished = true;
      var hintB = $('#op-hint', container); if (hintB) hintB.disabled = true;
      var key = op.id + ':' + line.name;
      if (mode === 'ricorda' && errors === 0 && !progressCounted) {
        /* Solo ricordo pulito (niente errori/indizi), una volta sola:
           Da capo + ricompleta non gonfia il contatore. */
        progressCounted = true;
        if (!isObj(state.openings.progress)) state.openings.progress = {};
        state.openings.progress[key] = numOr(state.openings.progress[key], 0) + 1; save();
      }
      msg.className = 'feedback good';
      msg.innerHTML = '<div class="fb-title">Linea completata ✓</div>' + (lastOppSan ? 'Avversario: ' + esc(lastOppSan) + '. ' : '') + esc(op.plan || 'Ora conosci il piano: sviluppo, sicurezza del re e rottura centrale.');
      lastOppSan = null;
      var doneBtn = $('#op-done', container);
      if (doneBtn) {
        doneBtn.disabled = false;
        var opDoneClicked = false;
        doneBtn.onclick = function () {
          if (opDoneClicked) return; opDoneClicked = true; doneBtn.disabled = true;
          opts.onDone(errors === 0);
        };
      }
      return;
    }
    var nextSan = sanOfUci(chess.fen(), moves[ply]);
    if (mode === 'impara') {
      msg.className = 'feedback';
      msg.innerHTML = '<div class="fb-title">Prossima mossa: ' + esc(nextSan) + '</div>' + esc(noteFor(ply) || 'Osserva cosa migliora questa mossa: sviluppo, centro o sicurezza del re.');
    } else if (chess.turn() === op.color) {
      msg.className = 'feedback';
      msg.innerHTML = '<div class="fb-title">Tocca a te</div>' + (lastOppSan ? 'Avversario: ' + esc(lastOppSan) + '. ' : '') + 'Qual è la mossa del repertorio? (La nota si sblocca con Indizio.)';
      lastOppSan = null;
    }
  }
  function maybeOpponent() {
    if (mode !== 'ricorda' || finished) return;
    if (ply < moves.length && chess.turn() !== op.color) {
      if (oppTimer) clearTimeout(oppTimer);
      oppTimer = ct.later(function () {
        oppTimer = null;
        if (!ct.alive() || finished) return;
        try { var m = applyUci(chess, moves[ply]); ply++; lastOppSan = sanIt(m.san); board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); } catch (e) {}
        update();
      }, 500);
    }
  }
  function rebuild(toPly) {
    chess = newChess(); var last = null;
    for (var i = 0; i < toPly && i < moves.length; i++) { try { last = applyUci(chess, moves[i]); } catch (e) { break; } }
    ply = toPly; finished = false; lastOppSan = null;
    /* Da capo/indietro: Avanti (sessione) si disabilita e il vecchio
       handler muore, altrimenti si salta l'esercizio senza finirlo. */
    var doneBtn = $('#op-done', container);
    if (doneBtn) { doneBtn.disabled = true; doneBtn.onclick = null; }
    var hintB2 = $('#op-hint', container); if (hintB2) hintB2.disabled = false;
    board.setPosition(chess, last); board.chess = chess; update();
  }
  var prev = $('#op-prev', container), next = $('#op-next', container);
  if (prev) prev.onclick = function () { if (ply > 0) rebuild(ply - 1); };
  if (next) next.onclick = function () {
    if (ply < moves.length) { try { var m = applyUci(chess, moves[ply]); ply++; board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); } catch (e) { toast('Mossa della linea non valida'); } update(); }
  };
  var hint = $('#op-hint', container);
  if (hint) hint.onclick = function () {
    var expected = moves[ply]; if (!expected || finished) return;
    if (chess.turn() !== op.color) return; /* indizio solo al tuo turno */
    if (!hintedPlies[ply]) {
      hintedPlies[ply] = true;
      errors++; /* indizio che rivela la mossa = non ricordata da solo, una volta per posizione */
    }
    board.hintSquare = expected.slice(0, 2);
    board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]); board.render();
    msg.className = 'feedback warn'; msg.textContent = 'La mossa è ' + sanOfUci(chess.fen(), expected) + '.';
  };
  $('#op-restart', container).onclick = function () {
    /* Da capo in Ricorda NON azzera errori/indizi gia' fatti. */
    if (mode !== 'ricorda') errors = 0;
    if (oppTimer) { clearTimeout(oppTimer); oppTimer = null; }
    board.setArrows([]); rebuild(0); maybeOpponent();
  };
  update(); maybeOpponent();
}

/* ---------- FINALI ---------- */
function endgamesList() { return (CC.content && CC.content.endgames) || []; }
function pickEndgame() { var all = endgamesList(); return all.length ? all[Math.floor(Math.random() * all.length)] : null; }
function screenFinali(view) {
  var all = endgamesList();
  view.innerHTML = backBtn('allenati', 'Allenati') + header('Finali essenziali', 'Pochi finali capiti bene valgono più di un’enciclopedia.');
  if (!all.length) view.innerHTML += '<div class="feedback warn">Contenuti finali non caricati.</div>';
  all.forEach(function (eg) {
    var done = state.endgames.done && state.endgames.done[eg.id];
    var b = document.createElement('button'); b.className = 'list-item'; b.type = 'button';
    b.innerHTML = '<span><span class="li-title">' + esc(eg.title) + '</span><br><span class="li-sub">Obiettivo: ' + (eg.goal === 'patta' ? 'tieni la patta' : 'vinci') + ' col ' + (eg.playerColor === 'b' ? 'Nero' : 'Bianco') + (done ? ' · completato ✓' : '') + '</span></span><span>›</span>';
    b.onclick = function () { go('finale', eg); };
    view.appendChild(b);
  });
  bindBack(view);
}
function renderEndgame(container, eg, opts) {
  opts = opts || {};
  if (!eg) { container.innerHTML = '<div class="feedback warn">Finale non disponibile.</div>'; if (opts.onDone) { var ct0 = compToken(container); ct0.later(function () { if (ct0.alive()) opts.onDone(false); }, 600); } return; }
  var chess = tryChess(eg.fen);
  if (!chess) {
    container.innerHTML = '<div class="feedback bad">Posizione finale non valida.</div>' +
      '<button class="btn primary block" id="eg-next">Avanti</button>';
    $('#eg-next', container).onclick = function () {
      if (opts.onDone) opts.onDone(false); else go('finali');
    };
    return;
  }
  var userColor = eg.playerColor || chess.turn(), hintsUsed = 0, userMoves = 0, finished = false, busy = false;
  var ct = compToken(container);
  var engineFirst = chess.turn() !== userColor;
  container.innerHTML = (opts.compact ? '<h2>' + esc(eg.title) + '</h2>' : header(eg.title, '')) +
    '<div class="row"><span class="chip ' + (eg.goal === 'patta' ? 'warn' : 'good') + '">Obiettivo: ' + (eg.goal === 'patta' ? 'patta' : 'vittoria') + ' col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '</span></div>' +
    '<p>' + esc(eg.idea || '') + '</p>' +
    '<div class="board-wrap"><div id="eg-board"></div></div>' +
    '<div id="eg-msg" class="feedback" aria-live="polite">' + (engineFirst ? 'Tocca al motore per primo: osserva la sua mossa' + (eg.id === 'zugzwang' ? ' (in zugzwang chi muove è in difficoltà)' : '') + ', poi tocca a te.' : 'Tocca a te. Gioca contro il motore, che difende sul serio.') + '</div>' +
    '<div class="controls"><button class="btn" id="eg-hint">💡 Indizio</button><button class="btn" id="eg-check">Verifica obiettivo</button>' +
    '<button class="btn" id="eg-retry">↺ Riprova</button><button class="btn primary" id="eg-next" disabled>Avanti</button></div>';
  var msg = $('#eg-msg', container);
  var board = new Board($('#eg-board', container), {
    chess: chess, orientation: userColor, movableColor: userColor,
    interactive: function () { return !finished && !busy && chess.turn() === userColor; },
    onMove: function (from, to, promo) {
      if (finished || busy || !ct.alive()) return Promise.resolve(false);
      var clone = tryChess(chess.fen()); var mv;
      try { mv = applyUci(clone, from + to + (promo || '')); } catch (e) { return Promise.resolve(false); }
      applyUci(chess, from + to + (promo || '')); userMoves++;
      board.setPosition(chess, mv); feedback(mv.captured ? 'capture' : chess.inCheck() ? 'check' : 'move');
      if (!checkEnd()) engineTurn();
      return Promise.resolve(true);
    }
  });
  onCleanup(function () { board.destroy(); });
  function complete(ok, text) {
    if (finished || !ct.alive()) return; finished = true; busy = false;
    if (ok) { if (!isObj(state.endgames.done)) state.endgames.done = {}; state.endgames.done[eg.id] = now(); save(); }
    msg.className = 'feedback ' + (ok ? 'good' : 'bad');
    msg.innerHTML = '<div class="fb-title">' + (ok ? 'Obiettivo raggiunto ✓' : 'Obiettivo mancato') + '</div>' + esc(text || eg.idea || '');
    feedback(ok ? 'good' : 'bad');
    $('#eg-hint', container).disabled = true;
    $('#eg-check', container).disabled = true;
    var next = $('#eg-next', container); next.disabled = false;
    var egNextClicked = false;
    next.onclick = function () {
      if (egNextClicked) return; egNextClicked = true; next.disabled = true;
      if (opts.onDone) opts.onDone(ok); else go('finali');
    };
    board.render();
    focusCtaIfLost(next);
  }
  function checkEnd() {
    /* Niente freezeClocks qui: e' locale a screenLive, chiamarla
       lanciava ReferenceError a ogni finale terminale e complete()
       non partiva mai (esercizio bloccato, Avanti disabilitato). */
    if (chess.isCheckmate()) {
      var winner = chess.turn() === 'w' ? 'b' : 'w';
      complete(eg.goal === 'vinci' && winner === userColor, winner === userColor ? 'Scacco matto: tecnica pulita.' : 'Sei stato mattato: riprova ragionando sull’idea chiave.');
      return true;
    }
    if (chess.isStalemate() || chess.isDraw() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) {
      complete(eg.goal === 'patta', eg.goal === 'patta' ? 'Patta tenuta: difesa corretta.' : 'Patta: la vittoria è sfuggita, riprova.');
      return true;
    }
    return false;
  }
  function egRetrySay() {
    msg.className = 'feedback bad';
    msg.innerHTML = '<div class="fb-title">⚠ Motore non disponibile per la difesa</div>' +
      '<div style="margin-top:10px"><button class="btn primary" id="eg-engine-retry">↻ Riprova motore</button></div>';
    var rb = $('#eg-engine-retry', container);
    if (rb) rb.onclick = function () { if (!finished && ct.alive()) engineTurn(); };
  }
  function engineTurn() {
    if (finished || !ct.alive() || chess.turn() === userColor) return;
    busy = true; msg.className = 'feedback'; msg.innerHTML = '<span class="spin"></span> Il motore difende…';
    bestMove(chess.fen(), 2000).then(function (uci) {
      busy = false; if (finished || !ct.alive()) return;
      if (!uci) { egRetrySay(); return; }
      try { var m = applyUci(chess, uci); board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); } catch (e) { egRetrySay(); return; }
      if (!checkEnd()) { msg.className = 'feedback'; msg.textContent = 'Avversario: ' + sanIt(m.san) + '. ' + (engineFirst && userMoves === 0 ? 'Il motore ha mosso per primo' + (eg.id === 'zugzwang' ? ': in zugzwang chi muove è in difficoltà' : '') + '. Ora tocca a te. ' : 'Tocca a te. ') + 'Ricorda l’idea: ' + (eg.idea || 'attiva il re e migliora il pezzo peggiore.'); }
      else msg.innerHTML += ' Avversario: ' + esc(sanIt(m.san)) + '.';
    }).catch(function () { busy = false; if (ct.alive() && !finished) egRetrySay(); });
  }
  $('#eg-hint', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    if (chess.turn() !== userColor) { toast('Tocca al motore: indizio al tuo turno.'); return; }
    var hints = eg.hints || [];
    var text = hints[Math.min(hintsUsed, hints.length - 1)] || eg.idea || 'Attiva il re: nei finali è un pezzo forte.';
    hintsUsed++;
    msg.className = 'feedback warn'; msg.innerHTML = '<div class="fb-title">Indizio</div>' + esc(text);
    if (engineReady() && hintsUsed >= 2) {
      var hintFen = chess.fen();
      analyze(hintFen, { movetime: 600, multipv: 1 }).then(function (r) {
        if (!ct.alive() || finished || busy || chess.fen() !== hintFen) return;
        if (r.bestmove) { board.setArrows([{ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4) }]); msg.innerHTML += '<p>Il motore suggerisce ' + esc(sanOfUci(chess.fen(), r.bestmove)) + '.</p>'; }
      }).catch(function () {});
    }
  };
  $('#eg-check', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    if (chess.turn() !== userColor) { toast('Tocca al motore: verifica al tuo turno.'); return; }
    if (isTheoreticalDraw(chess)) {
      complete(eg.goal === 'patta', eg.goal === 'patta'
        ? 'Patta teorica riconosciuta (materiale/struttura): obiettivo raggiunto.'
        : 'Patta teorica: la vittoria non c’è più, riprova.');
      return;
    }
    if (userMoves < 4) { toast('Gioca ancora qualche mossa: l’obiettivo va dimostrato sulla scacchiera.'); return; }
    if (!engineReady()) { toast('Motore non disponibile per la verifica.'); return; }
    busy = true; /* niente mosse/indizi mentre la verifica è in volo */
    var checkFen = chess.fen();
    msg.innerHTML = '<span class="spin"></span> Verifico col motore…';
    analyze(checkFen, { movetime: 900, multipv: 1 }).then(function (r) {
      busy = false;
      if (!ct.alive() || finished || chess.fen() !== checkFen) return;
      var line = r && r.lines && r.lines[0];
      /* Linee vuote/cancelled/timeout o senza cp/mate: nessuna prova,
         obiettivo NON completato (cpOfLine(null)=0 dava win% 50 e
         completava da solo l'obiettivo patta). */
      if (!line || r.cancelled || r.timeout || r.degraded ||
          r.degradedRetry || line.bound ||
          (line.cp == null && line.mate == null)) {
        msg.className = 'feedback warn';
        msg.innerHTML = '<div class="fb-title">Verifica non riuscita</div>' +
          'Il motore non ha dato una valutazione: obiettivo non dimostrato, riprova.';
        return;
      }
      var cp = cpOfLine(line);
      var wp = userColor === 'w' ? winPct(cp) : 100 - winPct(cp);
      if (eg.goal === 'vinci' && wp >= 92) complete(true, 'Posizione vinta secondo il motore (' + Math.round(wp) + '%): conversione riuscita.');
      else if (eg.goal === 'patta' && wp >= 30) complete(true, 'Posizione da patta o meglio per te (' + Math.round(wp) + '%): obiettivo sotto controllo.');
      else { msg.className = 'feedback warn'; msg.innerHTML = '<div class="fb-title">Non ancora</div>Valutazione per te: ' + Math.round(wp) + '%. Continua a giocare l’idea chiave.'; }
    }).catch(function () { busy = false; if (ct.alive() && !finished) msg.textContent = 'Verifica non riuscita.'; });
  };
  $('#eg-retry', container).onclick = function () { renderEndgame(container, eg, opts); };
  refocusAfterRender(container, '#eg-msg');
  if (chess.turn() !== userColor) engineTurn();
}

/* ---------- ALLENATI ---------- */
function screenAllenati(view) {
  var due = dueMistakes().length;
  view.innerHTML = header('Allenati', weaknessText()) +
    '<button class="list-item" data-go="puzzle"><span><span class="li-title">♟ Puzzle tattici</span><br><span class="li-sub">Adattivi al tuo rating (' + Math.round(state.profile.puzzleRating || 1300) + '), con il perché</span></span><span>›</span></button>' +
    '<button class="list-item" data-go="aperture"><span><span class="li-title">♜ Aperture</span><br><span class="li-sub">Italiana, 1…e5, Caro-Kann, Slava: impara e ricorda</span></span><span>›</span></button>' +
    '<button class="list-item" data-go="finali"><span><span class="li-title">♔ Finali essenziali</span><br><span class="li-sub">Lucena, Philidor, opposizione e altri, contro il motore</span></span><span>›</span></button>' +
    '<button class="list-item" data-go="strategia"><span><span class="li-title">◎ Strategia</span><br><span class="li-sub">Scegli il piano giusto e capisci perché</span></span><span>›</span></button>' +
    '<button class="list-item" data-go="errori"><span><span class="li-title">↺ I miei errori</span><br><span class="li-sub">' + (due ? due + ' posizioni da ripassare ora' : 'Niente in scadenza: ottimo') + '</span></span><span>›</span></button>' +
    '<button class="list-item" data-go="studio"><span><span class="li-title">📚 Biblioteca di studio</span><br><span class="li-sub">Partite classiche commentate, lezioni di teoria, i tuoi studi e puzzle</span></span><span>›</span></button>';
  $$('[data-go]', view).forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
}
function screenPuzzle(view) { view.innerHTML = backBtn('allenati', 'Allenati') + '<div id="slot"></div>'; bindBack(view); renderPuzzle($('#slot', view), {}); }
function screenErrori(view) {
  view.innerHTML = backBtn('allenati', 'Allenati') + '<div id="slot"></div>'; bindBack(view);
  var due = dueMistakes();
  if (!due.length && (state.mistakes || []).length) {
    var next = Math.min.apply(null, state.mistakes.map(function (m) { return m.due || now(); }));
    $('#slot', view).innerHTML = header('I miei errori', '') + '<div class="feedback good"><div class="fb-title">Tutto ripassato ✓</div>Prossima posizione in scadenza: ' + esc(new Date(next).toLocaleDateString('it-IT')) + '.</div>';
    return;
  }
  renderMistake($('#slot', view), due[0] || null, {});
}
function screenStrategia(view) { view.innerHTML = backBtn('allenati', 'Allenati') + '<div id="slot"></div>'; bindBack(view); renderStrategy($('#slot', view), pickStrategy(), {}); }
function screenFinale(view, eg) { view.innerHTML = backBtn('finali', 'Finali') + '<div id="slot"></div>'; bindBack(view); renderEndgame($('#slot', view), eg, {}); }

/* ---------- BIBLIOTECA DI STUDIO ---------- */
/* Contratto data/study.js: CC.study = { games: [...], lessons: [...] }.
 * Se il modulo manca (file non ancora presente o non caricato) la
 * biblioteca degrada con grazia: restano studi e puzzle personali. */
function studyData() {
  var s = isObj(CC.study) ? CC.study : {};
  return {
    games: (Array.isArray(s.games) ? s.games : []).filter(function (g) {
      return isObj(g) && Array.isArray(g.movesUci) && g.movesUci.length;
    }),
    lessons: (Array.isArray(s.lessons) ? s.lessons : []).filter(isObj)
  };
}
function studyProgress() {
  if (!isObj(state.studyProgress)) state.studyProgress = { games: {}, lessons: {} };
  if (!isObj(state.studyProgress.games)) state.studyProgress.games = {};
  if (!isObj(state.studyProgress.lessons)) state.studyProgress.lessons = {};
  return state.studyProgress;
}
function gameProgress(id) {
  var p = studyProgress().games[id];
  return isObj(p) ? p : null;
}
function progressBadge(id, totalPlies) {
  var p = gameProgress(id);
  if (!p) return '';
  if (p.done) return ' <span class="chip good">completata ✓</span>';
  if (p.ply > 0) return ' <span class="chip warn">riprendi da mossa ' +
    (Math.floor(p.ply / 2) + 1) + (totalPlies ? ' di ' + Math.ceil(totalPlies / 2) : '') + '</span>';
  return '';
}
function parsePgnHeaders(chunk) {
  var headers = {};
  /* Header anche multipli sulla stessa riga ('[White "Io"] [Black "X"]')
     e anche seguiti dal movetext sulla stessa riga: si consumano in
     sequenza dall'inizio, finché inizia il movetext. */
  var lines = String(chunk).split(/\n/);
  for (var li = 0; li < lines.length; li++) {
    var rest = lines[li], consumed = false, m;
    while ((m = rest.match(/^\s*\[(\w+)\s+"([^"]*)"\]\s*/))) {
      headers[m[1]] = m[2];
      rest = rest.slice(m[0].length);
      consumed = true;
    }
    if (consumed) { if (/\S/.test(rest)) break; continue; }
    if (/^\s*(\{|;|$)/.test(rest)) continue; /* commenti/righe vuote */
    break; /* movetext: gli header sono finiti */
  }
  return headers;
}
function cleanImportedTitle(v, maxLen) {
  /* Cap allineati allo store: titolo/evento 200, nomi giocatori 120. */
  var s = String(v == null ? '' : v).replace(/[<>]/g, '').trim();
  return (s && s !== '?' && s !== '-') ? s.slice(0, maxLen || 200) : '';
}
function pgnTitle(headers) {
  var event = cleanImportedTitle(headers.Event);
  var white = cleanImportedTitle(headers.White, 120), black = cleanImportedTitle(headers.Black, 120);
  if (event && !/^(casual|rated|online|chess\.com|lichess)/i.test(event)) return event;
  if (white || black) return ((white || 'Bianco') + ' – ' + (black || 'Nero')).slice(0, 200);
  return event || 'Studio senza titolo';
}
function validUciSequence(fen, moves) {
  var c = tryChess(fen);
  if (!c || !Array.isArray(moves) || !moves.length) return false;
  try {
    for (var i = 0; i < moves.length; i++) applyUci(c, moves[i]);
    return true;
  } catch (e) { return false; }
}
function readFileInto(file, textarea) {
  if (!file) return;
  if (file.size > 1024 * 1024) { toast('File troppo grande (oltre 1 MB): import rifiutato.'); return; }
  var reader = new FileReader();
  reader.onload = function () {
    textarea.value = String(reader.result || '');
    toast('File caricato: controlla il testo e premi Importa.');
  };
  reader.onerror = function () { toast('Lettura del file non riuscita.'); };
  reader.readAsText(file);
}
/* Import studi PGN (multi-partita) in state.studies, cap 100. */
function importStudies(text) {
  var out = { added: 0, duplicates: 0, skipped: 0, invalid: 0 };
  if (hydrateGuard()) return out; /* dedup su archivio incompleto = duplicati */
  if (!Array.isArray(state.studies)) state.studies = [];
  var chunks = splitPgnGames(text);
  if (!chunks.length) chunks = [text];
  var studyKeys = new Set();
  state.studies.forEach(function (st) {
    if (isObj(st)) studyKeys.add((st.startFen || '') + '\n' +
      (st.movesUci || []).join(' '));
  });
  chunks.forEach(function (chunk, chunkIdx) {
    if (chunkIdx >= 200) { out.skipped++; return; } /* cap come Progressi */
    if (state.studies.length >= 100) { out.skipped++; return; }
    var headers = parsePgnHeaders(chunk);
    if (pgnExceedsPlyCap(chunk, PGN_MAX_PLIES)) { out.skipped++; return; }
    var c = newChess();
    try { loadPgnSmart(c, chunk); } catch (e) { out.invalid++; return; }
    var hist = c.history({ verbose: true });
    if (!hist.length || hist.length > 600) { out.skipped++; return; }
    var movesUci = hist.map(moveUci);
    var startFen = null;
    if (headers.FEN && tryChess(headers.FEN) && headers.FEN !== START_FEN) startFen = headers.FEN;
    else if (hist[0] && hist[0].before !== START_FEN) startFen = hist[0].before;
    var studyKey = (startFen || '') + '\n' + movesUci.join(' ');
    if (studyKeys.has(studyKey)) { out.duplicates++; return; }
    studyKeys.add(studyKey);
    state.studies.push({
      id: uid(), title: pgnTitle(headers),
      white: cleanImportedTitle(headers.White, 120), black: cleanImportedTitle(headers.Black, 120),
      year: cleanImportedTitle(headers.Date).slice(0, 4),
      event: cleanImportedTitle(headers.Event),
      result: derivePgnResult(c, chunk, headers),
      startFen: startFen, pgn: chunk.slice(0, 200 * 1024),
      movesUci: movesUci, createdAt: now()
    });
    out.added++;
  });
  return out;
}
/* Import puzzle personali, due formati:
 * 1) righe "FEN | mossa1 mossa2 ..." in UCI;
 * 2) PGN con header [FEN "..."] e mosse (anche multi-partita).
 * Semantica tipo Lichess: la prima mossa è dell'avversario, poi tocca a
 * te; con una sola mossa, quella è direttamente la soluzione. */
function importPersonalPuzzles(text) {
  var out = { added: 0, duplicates: 0, skipped: 0, invalid: 0 };
  if (hydrateGuard()) return out;
  if (!Array.isArray(state.personalPuzzles)) state.personalPuzzles = [];
  var puzzleKeys = new Set();
  state.personalPuzzles.forEach(function (pp) {
    if (isObj(pp)) puzzleKeys.add(pp.fen + '\n' + (pp.moves || []).join(' '));
  });
  function addPuzzle(title, fen, moves) {
    if (state.personalPuzzles.length >= 500) { out.skipped++; return; }
    if (!fen || validateFenStrict(fen) || !moves.length || moves.length > 60 ||
        !validUciSequence(fen, moves)) { out.invalid++; return; }
    var puzzleKey = fen + '\n' + moves.join(' ');
    if (puzzleKeys.has(puzzleKey)) { out.duplicates++; return; }
    puzzleKeys.add(puzzleKey);
    state.personalPuzzles.push({
      id: uid(), title: cleanImportedTitle(title) || 'Puzzle personale',
      fen: fen, moves: moves.slice(), createdAt: now()
    });
    out.added++;
  }
  var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  var fenLines = lines.filter(function (l) { return l.indexOf('|') >= 0; });
  if (fenLines.length) {
    fenLines.forEach(function (line, lineIdx) {
      if (lineIdx >= 200) { out.skipped++; return; } /* cap come Progressi */
      var parts = line.split('|');
      var fen = (parts[0] || '').trim();
      var moves = (parts.slice(1).join(' ') || '').trim().split(/[\s,]+/).filter(Boolean);
      if (!moves.every(function (u) { return /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u); })) {
        out.invalid++; return;
      }
      addPuzzle('Puzzle personale', fen, moves);
    });
    return out;
  }
  var chunks = splitPgnGames(text);
  if (!chunks.length) chunks = [text];
  chunks.forEach(function (chunk, chunkIdx) {
    if (chunkIdx >= 200) { out.skipped++; return; } /* cap come Progressi */
    var headers = parsePgnHeaders(chunk);
    if (!headers.FEN || !tryChess(headers.FEN)) { out.invalid++; return; }
    if (pgnExceedsPlyCap(chunk, PGN_MAX_PLIES)) { out.skipped++; return; }
    var c = newChess();
    try { loadPgnSmart(c, chunk); } catch (e) { out.invalid++; return; }
    var hist = c.history({ verbose: true });
    if (!hist.length) { out.skipped++; return; }
    addPuzzle(pgnTitle(headers), headers.FEN, hist.map(moveUci));
  });
  return out;
}
function importResultToast(out, nounSing, nounPlur) {
  if (!out.added) {
    toast(out.duplicates ? 'Già presente: nessun duplicato importato.'
      : out.invalid ? 'Import non riuscito: controlla il formato.'
      : 'Niente da importare (vuoto, troppo lungo o limite raggiunto).');
    return false;
  }
  toast(out.added + ' ' + (out.added === 1 ? nounSing : nounPlur) + ' importat' +
    (out.added === 1 ? 'o' : 'i') +
    (out.duplicates ? ', ' + out.duplicates + ' duplicati saltati' : '') +
    (out.skipped + out.invalid ? ', ' + (out.skipped + out.invalid) + ' saltati' : '') + '.');
  return true;
}
function screenStudio(view) {
  var data = studyData();
  var studies = (Array.isArray(state.studies) ? state.studies : []).filter(isObj);
  var myPuzzles = (Array.isArray(state.personalPuzzles) ? state.personalPuzzles : []).filter(isObj);
  view.innerHTML = backBtn('allenati', 'Allenati') +
    header('Biblioteca di studio', 'Partite classiche, teoria e materiale tuo: tutto offline, con il perché.') +
    '<h2>Partite classiche commentate</h2><div id="st-games"></div>' +
    '<h2>Lezioni di teoria</h2><div id="st-lessons"></div>' +
    '<h2>I miei studi</h2><div id="st-mine"></div>' +
    '<div class="card"><h3 style="margin-top:0">Importa studi PGN</h3>' +
    '<p class="muted small">Incolla uno o più PGN (anche un intero file di partite): li ritrovi qui sopra e li sfogli mossa per mossa. Massimo 100 studi salvati.</p>' +
    '<label class="field"><span>PGN degli studi</span><textarea id="st-import-text" placeholder="[Event &quot;La mia partita&quot;]&#10;[White &quot;Io&quot;] [Black &quot;Avversario&quot;]&#10;&#10;1. e4 e5 2. Cf3 …"></textarea></label>' +
    '<label class="field"><span>…oppure da file .pgn</span><input type="file" id="st-import-file" accept=".pgn,.txt,text/plain"></label>' +
    '<button class="btn primary block" id="st-import-btn">Importa studi</button></div>' +
    '<h2>Puzzle personali</h2><div id="st-mypuzzles"></div>' +
    '<div class="card"><h3 style="margin-top:0">Importa puzzle personali</h3>' +
    '<p class="muted small">Due formati accettati. Come su Lichess, <strong>la prima mossa è dell’avversario</strong> e poi tocca a te trovare la soluzione; se dai <strong>una sola mossa</strong>, quella è direttamente la soluzione da trovare.</p>' +
    '<p class="muted small">Formato 1, una riga per puzzle: <code>FEN | mosse UCI</code></p>' +
    '<pre class="study-example">6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1 | e1e8</pre>' +
    '<p class="muted small">Formato 2: PGN con header FEN (anche più puzzle nello stesso testo):</p>' +
    '<pre class="study-example">[Event "Matto in uno"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"]\n\n1. Te8# 1-0</pre>' +
    '<label class="field"><span>Puzzle (righe FEN | mosse, oppure PGN con FEN)</span><textarea id="st-puzzle-text" placeholder="FEN | e1e8"></textarea></label>' +
    '<label class="field"><span>…oppure da file</span><input type="file" id="st-puzzle-file" accept=".pgn,.txt,text/plain"></label>' +
    '<button class="btn primary block" id="st-puzzle-btn">Importa puzzle</button></div>';
  bindBack(view);

  var gamesEl = $('#st-games', view);
  if (!data.games.length) {
    gamesEl.innerHTML = '<div class="feedback warn">Partite classiche non caricate in questa versione. Intanto puoi importare i tuoi studi qui sotto.</div>';
  }
  data.games.forEach(function (g) {
    var b = document.createElement('button'); b.className = 'list-item'; b.type = 'button';
    var players = [g.white, g.black].filter(Boolean).join(' – ');
    b.innerHTML = '<span><span class="li-title">' + esc(g.title || players || 'Partita classica') + '</span>' +
      progressBadge(g.id, g.movesUci.length) + '<br><span class="li-sub">' +
      esc(players) + (g.year ? ' · ' + esc(g.year) : '') + (g.event ? ' · ' + esc(g.event) : '') +
      (g.result ? ' · ' + esc(g.result) : '') + ' · ' + Math.ceil(g.movesUci.length / 2) + ' mosse' +
      ((g.quiz || []).length ? ' · ' + g.quiz.length + ' quiz' : '') + '</span></span><span>›</span>';
    b.onclick = function () { go('studioPartita', { kind: 'classic', id: g.id }); };
    gamesEl.appendChild(b);
  });

  var lessonsEl = $('#st-lessons', view);
  if (!data.lessons.length) {
    lessonsEl.innerHTML = '<div class="feedback warn">Lezioni di teoria non caricate in questa versione.</div>';
  }
  var byCat = {};
  data.lessons.forEach(function (l) {
    var cat = typeof l.category === 'string' && l.category ? l.category : 'Teoria';
    (byCat[cat] = byCat[cat] || []).push(l);
  });
  Object.keys(byCat).forEach(function (cat) {
    var h = document.createElement('h3'); h.textContent = cat; lessonsEl.appendChild(h);
    byCat[cat].forEach(function (l) {
      var done = !!studyProgress().lessons[l.id];
      var b = document.createElement('button'); b.className = 'list-item'; b.type = 'button';
      b.innerHTML = '<span><span class="li-title">' + esc(l.title || 'Lezione') + '</span>' +
        (done ? ' <span class="chip good">completata ✓</span>' : '') + '<br><span class="li-sub">' +
        esc(cat) + (l.exercise ? ' · con esercizio finale' : '') + '</span></span><span>›</span>';
      b.onclick = function () { go('studioLezione', { id: l.id }); };
      lessonsEl.appendChild(b);
    });
  });

  var mineEl = $('#st-mine', view);
  if (!studies.length) {
    mineEl.innerHTML = '<div class="feedback">Nessuno studio importato: incolla un PGN qui sotto, per esempio una partita tua o di un libro.</div>';
  }
  studies.slice().reverse().forEach(function (s) {
    var row = document.createElement('div'); row.className = 'list-item';
    var players = [s.white, s.black].filter(Boolean).join(' – ');
    row.innerHTML = '<button type="button" class="li-main"><span class="li-title">' + esc(s.title || 'Studio') + '</span>' +
      progressBadge(s.id, (s.movesUci || []).length) + '<br><span class="li-sub">' +
      esc(players) + (s.year ? ' · ' + esc(s.year) : '') + (s.result && s.result !== '*' ? ' · ' + esc(s.result) : '') +
      ' · ' + Math.ceil((s.movesUci || []).length / 2) + ' mosse</span></button>' +
      '<button type="button" class="btn small danger" data-del aria-label="Elimina studio ' + esc(s.title || 'Studio') + '">🗑</button>';
    row.querySelector('.li-main').onclick = function () { go('studioPartita', { kind: 'imported', id: s.id }); };
    row.querySelector('[data-del]').onclick = function () {
      if (hydrateGuard()) return; /* mergeHeavy farebbe resuscitare lo studio */
      confirmModal('Eliminare lo studio?', '«' + esc(s.title || 'Studio') + '» verrà rimosso da questo dispositivo.', 'Elimina').then(function (ok) {
        if (!ok) return;
        state.studies = state.studies.filter(function (x) { return x.id !== s.id; });
        delete studyProgress().games[s.id];
        save(true); toast('Studio eliminato.'); go('studio');
      });
    };
    mineEl.appendChild(row);
  });

  var myPzEl = $('#st-mypuzzles', view);
  if (!myPuzzles.length) {
    myPzEl.innerHTML = '<div class="feedback">Nessun puzzle personale: importane qui sotto da un libro, da un corso o dalle tue partite.</div>';
  }
  myPuzzles.slice().reverse().forEach(function (p) {
    var row = document.createElement('div'); row.className = 'list-item';
    var direct = (p.moves || []).length === 1;
    row.innerHTML = '<button type="button" class="li-main"><span class="li-title">' + esc(p.title || 'Puzzle personale') + '</span><br>' +
      '<span class="li-sub">' + (direct ? 'Trova la mossa vincente' :
        'Soluzione in ' + Math.ceil(((p.moves || []).length - 1) / 2) + ' mosse tue') + '</span></button>' +
      '<button type="button" class="btn small danger" data-del aria-label="Elimina puzzle ' + esc(p.title || 'Puzzle personale') + '">🗑</button>';
    row.querySelector('.li-main').onclick = function () { go('puzzlePersonale', { id: p.id }); };
    row.querySelector('[data-del]').onclick = function () {
      if (hydrateGuard()) return;
      confirmModal('Eliminare il puzzle?', '«' + esc(p.title || 'Puzzle personale') + '» verrà rimosso da questo dispositivo.', 'Elimina').then(function (ok) {
        if (!ok) return;
        state.personalPuzzles = state.personalPuzzles.filter(function (x) { return x.id !== p.id; });
        save(true); toast('Puzzle eliminato.'); go('studio');
      });
    };
    myPzEl.appendChild(row);
  });

  $('#st-import-file', view).onchange = function (e) {
    readFileInto(e.target.files && e.target.files[0], $('#st-import-text', view));
    e.target.value = '';
  };
  $('#st-import-btn', view).onclick = function () {
    var text = $('#st-import-text', view).value.trim();
    if (!text) { toast('Incolla prima un PGN.'); return; }
    if (text.length > 300 * 1024) { toast('Testo troppo grande (oltre 300 KB): import rifiutato.'); return; }
    var out = importStudies(text);
    if (importResultToast(out, 'studio', 'studi')) { save(true); go('studio'); }
  };
  $('#st-puzzle-file', view).onchange = function (e) {
    readFileInto(e.target.files && e.target.files[0], $('#st-puzzle-text', view));
    e.target.value = '';
  };
  $('#st-puzzle-btn', view).onclick = function () {
    var text = $('#st-puzzle-text', view).value.trim();
    if (!text) { toast('Incolla prima i puzzle.'); return; }
    if (text.length > 300 * 1024) { toast('Testo troppo grande (oltre 300 KB): import rifiutato.'); return; }
    var out = importPersonalPuzzles(text);
    if (importResultToast(out, 'puzzle personale', 'puzzle personali')) { save(true); go('studio'); }
  };
}

/* Opzioni quiz mescolate: nei dati la corretta è sempre la prima
   (28/28), in render va mescolata. Ordine casuale ma stabile nella
   sessione per chiave (re-render/update non la ri-mescolano), con
   indice originale tracciato su ogni opzione restituita. */
var quizOrderCache = {};
function shuffledQuizOptions(key, options) {
  var opts = (Array.isArray(options) ? options : []).filter(isObj);
  var cached = quizOrderCache[key];
  if (!Array.isArray(cached) || cached.length !== opts.length ||
      cached.some(function (i) { return i < 0 || i >= opts.length; })) {
    cached = opts.map(function (_, i) { return i; });
    for (var i = cached.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = cached[i]; cached[i] = cached[j]; cached[j] = t;
    }
    quizOrderCache[key] = cached;
  }
  return cached.map(function (origIndex) {
    return { opt: opts[origIndex], origIndex: origIndex };
  });
}

/* Visore partita di studio: classiche commentate (note + quiz) e studi
 * importati (solo mosse). Progresso salvato per id, ripresa automatica. */
function screenStudioPartita(view, arg) {
  arg = arg || {};
  var game = null;
  if (arg.kind === 'imported') {
    game = (state.studies || []).filter(function (s) { return isObj(s) && s.id === arg.id; })[0] || null;
  } else if (arg.game && isObj(arg.game)) {
    game = arg.game;
  } else {
    game = studyData().games.filter(function (g) { return g.id === arg.id; })[0] || null;
  }
  if (!game || !Array.isArray(game.movesUci) || !game.movesUci.length) {
    view.innerHTML = backBtn('studio', 'Biblioteca') +
      '<div class="feedback warn">Partita di studio non trovata o senza mosse.</div>';
    bindBack(view); return;
  }
  var startFen = (game.startFen && tryChess(game.startFen)) ? game.startFen : null;
  /* Precalcola SAN italiano e tronca a un'eventuale mossa illegale. */
  var moves = [], sans = [];
  (function () {
    var c = startFen ? tryChess(startFen) : newChess();
    if (!c) return;
    for (var i = 0; i < game.movesUci.length; i++) {
      try {
        var m = applyUci(c, game.movesUci[i]);
        moves.push(game.movesUci[i]); sans.push(sanIt(m.san));
      } catch (e) { break; }
    }
  })();
  if (!moves.length) {
    view.innerHTML = backBtn('studio', 'Biblioteca') +
      '<div class="feedback bad">Le mosse di questa partita non sono valide.</div>';
    bindBack(view); return;
  }
  var notes = isObj(game.notes) ? game.notes : {};
  var quizzes = {};
  (Array.isArray(game.quiz) ? game.quiz : []).forEach(function (q) {
    if (isObj(q) && typeof q.ply === 'number' && q.ply >= 0 && q.ply < moves.length &&
        Array.isArray(q.options) && q.options.length) quizzes[q.ply] = q;
  });
  var players = [game.white, game.black].filter(Boolean).join(' – ');
  var subtitle = [players, game.year, game.event, game.result].filter(Boolean).join(' · ');
  var saved = gameProgress(game.id);
  var ply = 0;
  if (saved && !saved.done && saved.ply > 0) ply = clamp(saved.ply, 0, moves.length);
  var guessMode = true, answeredQuiz = {}, quizFeedback = null;
  var ct = compToken(view);

  view.innerHTML = backBtn('studio', 'Biblioteca') +
    header(game.title || players || 'Partita di studio', subtitle) +
    (game.intro ? '<div class="card"><p style="margin:0">' + esc(game.intro) + '</p></div>' : '') +
    '<div class="switch-row"><span><strong>Modalità indovina</strong><br><span class="muted small">Ai momenti chiave scegli tu la mossa prima di vederla</span></span>' +
    '<label class="switch"><input type="checkbox" id="sg-guess" checked aria-label="Modalità indovina"><i></i></label></div>' +
    '<div class="board-wrap"><div id="sg-board"></div></div>' +
    '<div class="progress" aria-hidden="true"><i id="sg-progress" style="width:0%"></i></div>' +
    '<div id="sg-note" class="feedback"></div><div id="sg-quiz" aria-live="polite"></div>' +
    '<div class="controls study-controls">' +
    '<button class="btn" id="sg-start" aria-label="Inizio">⏮</button>' +
    '<button class="btn" id="sg-prev" aria-label="Mossa indietro">◀</button>' +
    '<button class="btn primary" id="sg-next" aria-label="Mossa avanti">▶</button>' +
    '<button class="btn" id="sg-end" aria-label="Fine">⏭</button>' +
    '<button class="btn" id="sg-flip" aria-label="Capovolgi scacchiera">⇅</button></div>' +
    '<div class="move-list" id="sg-moves"></div>';
  bindBack(view);

  var chess = startFen ? tryChess(startFen) : newChess();
  var board = new Board($('#sg-board', view), { chess: chess, orientation: 'w', interactive: false });
  onCleanup(function () { board.destroy(); });

  function pendingQuiz() {
    return (guessMode && quizzes[ply] && !answeredQuiz[ply]) ? quizzes[ply] : null;
  }
  function saveProgress() {
    var p = studyProgress().games[game.id] || {};
    p.ply = ply;
    if (ply >= moves.length) p.done = true;
    studyProgress().games[game.id] = p;
    save();
  }
  function positionAt(n) {
    var c = startFen ? tryChess(startFen) : newChess(), last = null;
    for (var i = 0; i < n; i++) { try { last = applyUci(c, moves[i]); } catch (e) { break; } }
    return { chess: c, last: last };
  }
  function moveListHtml() {
    var out = [];
    sans.forEach(function (san, i) {
      if (i % 2 === 0) out.push('<span class="num">' + (i / 2 + 1) + '.</span>');
      var masked = guessMode && i >= ply; /* non rivelare risposte quiz */
      out.push('<button type="button" class="mv mv-btn' + (i === ply - 1 ? ' cur' : '') +
        '" data-ply="' + (i + 1) + '"' + (masked ? ' disabled aria-label="Mossa da indovinare"' : '') + '>' +
        (masked ? '•••' : esc(san)) + '</button>');
    });
    return out.join(' ');
  }
  function update() {
    if (!ct.alive()) return;
    var pos = positionAt(ply);
    chess = pos.chess;
    board.setPosition(chess, pos.last);
    var bar = $('#sg-progress', view);
    if (bar) bar.style.width = Math.round(ply / moves.length * 100) + '%';
    var movesEl = $('#sg-moves', view);
    movesEl.innerHTML = moveListHtml();
    $$('[data-ply]', movesEl).forEach(function (b) {
      b.onclick = function () { goTo(Number(b.dataset.ply)); };
    });
    var cur = movesEl.querySelector('.mv.cur');
    if (cur) {
      /* Scroll SOLO dentro la lista (come revisione): scrollIntoView
         trascinava anche la pagina e la board usciva dallo schermo. */
      var curTop = cur.offsetTop - movesEl.offsetTop;
      if (curTop < movesEl.scrollTop) movesEl.scrollTop = curTop;
      else if (curTop + cur.offsetHeight > movesEl.scrollTop + movesEl.clientHeight)
        movesEl.scrollTop = curTop + cur.offsetHeight - movesEl.clientHeight;
    }

    var noteEl = $('#sg-note', view);
    if (ply === 0) {
      noteEl.className = 'feedback';
      noteEl.innerHTML = '<div class="fb-title">Posizione iniziale</div>' +
        esc(game.intro ? 'Avanti con ▶: a ogni mossa importante trovi il perché.' :
          'Sfogliala con ▶ o tocca una mossa nella lista.');
    } else {
      var note = notes[ply] || notes[String(ply)] || '';
      var moveLabel = (Math.floor((ply - 1) / 2) + 1) + ((ply - 1) % 2 === 0 ? '. ' : '… ') + sans[ply - 1];
      noteEl.className = 'feedback' + (ply >= moves.length ? ' good' : '');
      noteEl.innerHTML = '<div class="fb-title">' + esc(moveLabel) +
        (ply >= moves.length ? ' · Fine partita' + (game.result ? ' (' + esc(game.result) + ')' : '') + ' ✓' : '') + '</div>' +
        (note ? esc(note) : '<span class="muted">Nessuna nota per questa mossa: chiediti cosa è cambiato — centro, sicurezza del re, pezzo peggiore.</span>');
    }

    var quizEl = $('#sg-quiz', view);
    var q = pendingQuiz();
    if (quizFeedback) {
      quizEl.innerHTML = '<div class="feedback ' + (quizFeedback.correct ? 'good' : 'warn') + '">' +
        '<div class="fb-title">' + (quizFeedback.correct ? 'Esatto ✓' : 'Non era quella') +
        ' — in partita: ' + esc(quizFeedback.san) + '</div>' +
        (quizFeedback.chosenWhy ? '<p>' + esc(quizFeedback.chosenWhy) + '</p>' : '') +
        (!quizFeedback.correct && quizFeedback.correctWhy
          ? '<p><strong>Perché la mossa giocata funziona:</strong> ' + esc(quizFeedback.correctWhy) + '</p>' : '') +
        '</div>';
    } else if (q) {
      quizEl.innerHTML = '<div class="feedback warn"><div class="fb-title">Tocca a te: indovina la mossa</div>' +
        '<p>' + esc(q.question || 'Qual è la mossa migliore qui?') + '</p><div id="sg-quiz-opts"></div></div>';
      var optsEl = $('#sg-quiz-opts', quizEl);
      shuffledQuizOptions('game:' + game.id + ':' + ply + ':' + (q.correctUci || ''), q.options)
      .forEach(function (entry) {
        var o = entry.opt;
        var btn = document.createElement('button');
        btn.className = 'list-item quiz-opt'; btn.type = 'button';
        btn.dataset.origIndex = entry.origIndex;
        var label = o.label || (o.uci ? sanOfUci(chess.fen(), o.uci) : '');
        btn.innerHTML = '<span><span class="li-title">' + esc(label) + '</span></span><span>›</span>';
        btn.onclick = function () { answerQuiz(q, o); };
        optsEl.appendChild(btn);
      });
    } else {
      quizEl.innerHTML = '';
    }

    $('#sg-start', view).disabled = ply === 0;
    $('#sg-prev', view).disabled = ply === 0;
    $('#sg-next', view).disabled = ply >= moves.length || !!q;
    $('#sg-end', view).disabled = ply >= moves.length;
    saveProgress();
    /* L'elemento cliccato puo' essere stato rimosso (opzione quiz,
       mossa in lista ricreata) o disabilitato (Fine/Avanti a fine
       partita): focus su body = tastiera/SR persi. Ripristina solo
       se perso davvero, mai rubarlo a un controllo vivo. */
    if (focusIsLost()) {
      var focusTarget = (q && !quizFeedback)
        ? quizEl.querySelector('.quiz-opt')
        : quizFeedback
          ? (!$('#sg-next', view).disabled ? $('#sg-next', view) : $('#sg-prev', view))
          : movesEl.querySelector('[data-ply="' + ply + '"]:not([disabled])') ||
            (!$('#sg-next', view).disabled ? $('#sg-next', view) : $('#sg-prev', view));
      focusCtaIfLost(focusTarget);
    }
  }
  function answerQuiz(q, chosen) {
    if (!ct.alive() || answeredQuiz[ply]) return;
    var correctOpt = q.options.filter(function (o) { return isObj(o) && o.uci === q.correctUci; })[0];
    var isCorrect = chosen.uci === q.correctUci;
    answeredQuiz[ply] = true;
    quizFeedback = {
      correct: isCorrect, san: sans[ply] || '',
      chosenWhy: chosen.why || '',
      correctWhy: correctOpt ? (correctOpt.why || '') : ''
    };
    feedback(isCorrect ? 'good' : 'bad');
    ply = Math.min(moves.length, ply + 1); /* risposta -> why + avanza */
    update();
  }
  function goTo(target) {
    if (!ct.alive()) return;
    target = clamp(Math.round(target), 0, moves.length);
    /* In modalità indovina non si salta oltre un quiz non ancora risposto:
       ci si ferma al quiz, così la mossa non viene rivelata prima. */
    if (guessMode && target > ply) {
      var quizPlys = Object.keys(quizzes).map(Number).sort(function (a, b) { return a - b; });
      for (var i = 0; i < quizPlys.length; i++) {
        var qp = quizPlys[i];
        if (!answeredQuiz[qp] && target > qp && ply <= qp) {
          if (target > qp + 0 && ply < qp) toast('Prima indovina la mossa al momento chiave.');
          target = qp;
          break;
        }
      }
    }
    if (target === ply) { update(); return; }
    quizFeedback = null;
    ply = target;
    update();
  }
  $('#sg-start', view).onclick = function () { goTo(0); };
  $('#sg-prev', view).onclick = function () { goTo(ply - 1); };
  $('#sg-next', view).onclick = function () { if (!pendingQuiz()) goTo(ply + 1); };
  $('#sg-end', view).onclick = function () { goTo(moves.length); };
  $('#sg-flip', view).onclick = function () { board.flip(); };
  $('#sg-guess', view).onchange = function (e) {
    guessMode = !!e.target.checked;
    quizFeedback = null;
    update();
  };
  update();
}

/* Visore lezione di teoria: sezioni con scacchiera + esercizio finale. */
function screenStudioLezione(view, arg) {
  arg = arg || {};
  var lesson = (arg.lesson && isObj(arg.lesson)) ? arg.lesson
    : studyData().lessons.filter(function (l) { return l.id === arg.id; })[0] || null;
  if (!lesson) {
    view.innerHTML = backBtn('studio', 'Biblioteca') +
      '<div class="feedback warn">Lezione non trovata.</div>';
    bindBack(view); return;
  }
  var alreadyDone = !!studyProgress().lessons[lesson.id];
  view.innerHTML = backBtn('studio', 'Biblioteca') +
    header(lesson.title || 'Lezione', lesson.category || '') +
    (alreadyDone ? '<p><span class="chip good">completata ✓</span></p>' : '') +
    (lesson.intro ? '<div class="card"><p style="margin:0">' + esc(lesson.intro) + '</p></div>' : '') +
    '<div id="sl-sections"></div><div id="sl-exercise"></div>';
  bindBack(view);
  var boards = [];
  onCleanup(function () { boards.forEach(function (b) { b.destroy(); }); });
  var secEl = $('#sl-sections', view);
  (Array.isArray(lesson.sections) ? lesson.sections : []).forEach(function (sec, i) {
    if (!isObj(sec)) return;
    var card = document.createElement('div'); card.className = 'card';
    card.innerHTML = (sec.heading ? '<h3 style="margin-top:0">' + esc(sec.heading) + '</h3>' : '') +
      (sec.text ? '<p>' + esc(sec.text) + '</p>' : '') +
      (sec.fen && tryChess(sec.fen) ? '<div class="board-wrap"><div id="sl-board-' + i + '"></div></div>' : '');
    secEl.appendChild(card);
    if (sec.fen && tryChess(sec.fen)) {
      var c = tryChess(sec.fen);
      boards.push(new Board($('#sl-board-' + i, card),
        { chess: c, orientation: c.turn(), interactive: false }));
    }
  });

  var exEl = $('#sl-exercise', view);
  var ex = isObj(lesson.exercise) ? lesson.exercise : null;
  function markDone() {
    studyProgress().lessons[lesson.id] = true;
    save(true);
  }
  if (!ex || !ex.fen || !tryChess(ex.fen) || !Array.isArray(ex.options) || !ex.options.length) {
    exEl.innerHTML = '<button class="btn primary block" id="sl-done">' +
      (alreadyDone ? 'Segnata come completata ✓' : 'Segna lezione come completata') + '</button>';
    $('#sl-done', exEl).onclick = function () {
      markDone(); toast('Lezione completata ✓'); go('studio');
    };
    return;
  }
  var exChess = tryChess(ex.fen);
  exEl.innerHTML = '<h2>Esercizio finale</h2><p>' +
    esc(ex.question || 'Trova la mossa migliore.') + '</p>' +
    '<div class="board-wrap"><div id="sl-ex-board"></div></div>' +
    '<div id="sl-ex-opts"></div><div id="sl-ex-msg" aria-live="polite"></div>';
  boards.push(new Board($('#sl-ex-board', exEl),
    { chess: exChess, orientation: exChess.turn(), interactive: false }));
  var solved = false;
  var optionBtns = [];
  var optsEl = $('#sl-ex-opts', exEl), msgEl = $('#sl-ex-msg', exEl);
  shuffledQuizOptions('lesson:' + lesson.id + ':' + (ex.correctUci || ''), ex.options)
  .forEach(function (entry) {
    var o = entry.opt;
    var btn = document.createElement('button');
    btn.className = 'list-item quiz-opt'; btn.type = 'button';
    btn.dataset.origIndex = entry.origIndex;
    var label = o.label || (o.uci ? sanOfUci(ex.fen, o.uci) : '');
    btn.innerHTML = '<span><span class="li-title">' + esc(label) + '</span></span><span>›</span>';
    btn.onclick = function () {
      if (solved) return;
      var correct = o.uci === ex.correctUci;
      btn.classList.add(correct ? 'quiz-correct' : 'quiz-wrong');
      feedback(correct ? 'good' : 'bad');
      if (correct) {
        solved = true;
        /* Opzioni chiuse davvero (come Strategia): niente tappe morte
           da tastiera, esito anche in aria-label, non solo a colori. */
        optionBtns.forEach(function (entry) {
          entry.btn.disabled = true;
          entry.btn.setAttribute('aria-label', entry.label +
            (entry.opt.uci === ex.correctUci
              ? ' — risposta corretta' : ' — risposta sbagliata'));
        });
        markDone();
        msgEl.innerHTML = '<div class="feedback good"><div class="fb-title">Esatto ✓ Lezione completata</div>' +
          esc(o.why || ex.why || '') +
          '<button class="btn primary block" id="sl-back" style="margin-top:10px">Torna alla biblioteca</button></div>';
        $('#sl-back', msgEl).onclick = function () { go('studio'); };
      } else {
        msgEl.innerHTML = '<div class="feedback bad"><div class="fb-title">Non è questa</div>' +
          esc(o.why || 'Riprova: guarda cosa minaccia l’avversario e qual è il tuo pezzo peggiore.') + '</div>';
      }
    };
    optionBtns.push({ btn: btn, opt: o, label: label });
    optsEl.appendChild(btn);
  });
}

/* Puzzle personale: prima mossa avversario (tipo Lichess), oppure mossa
 * singola = soluzione diretta. Niente rating: è materiale tuo. */
function screenPuzzlePersonale(view, arg) {
  arg = arg || {};
  var puzzle = (state.personalPuzzles || []).filter(function (p) {
    return isObj(p) && p.id === arg.id;
  })[0] || null;
  view.innerHTML = backBtn('studio', 'Biblioteca') + '<div id="slot"></div>';
  bindBack(view);
  if (!puzzle) {
    $('#slot', view).innerHTML = '<div class="feedback warn">Puzzle personale non trovato.</div>';
    return;
  }
  renderPersonalPuzzle($('#slot', view), puzzle);
}
function renderPersonalPuzzle(container, puzzle) {
  var chess = tryChess(puzzle.fen);
  var moves = (Array.isArray(puzzle.moves) ? puzzle.moves : []).slice();
  if (!chess || !moves.length || !validUciSequence(puzzle.fen, moves)) {
    container.innerHTML = '<div class="feedback bad">Puzzle con posizione o sequenza non valida.</div>';
    return;
  }
  var direct = moves.length === 1;
  var userColor = direct ? chess.turn() : (chess.turn() === 'w' ? 'b' : 'w');
  var idx = 0, errors = 0, finished = false, busy = !direct;
  var ct = compToken(container);
  container.innerHTML = header(puzzle.title || 'Puzzle personale',
      direct ? 'Trova la mossa vincente.' : 'L’avversario muove per primo: poi trova la combinazione.') +
    '<div class="row"><span class="chip">Tu: ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '</span></div>' +
    '<div class="board-wrap"><div id="pp-board"></div></div>' +
    '<div id="pp-msg" class="feedback" aria-live="polite">' + (direct ? 'Tocca a te.' : 'Osserva la mossa dell’avversario…') + '</div>' +
    '<div class="controls"><button class="btn" id="pp-hint">💡 Indizio</button>' +
    '<button class="btn" id="pp-solution">Soluzione</button>' +
    '<button class="btn" id="pp-retry">↺ Riprova</button>' +
    '<button class="btn primary" id="pp-back" disabled>Biblioteca</button></div>';
  var msg = $('#pp-msg', container);
  var board = new Board($('#pp-board', container), {
    chess: chess, orientation: userColor, movableColor: userColor,
    interactive: function () { return !busy && !finished && chess.turn() === userColor; },
    onMove: function (from, to, promo) {
      if (finished || busy || !ct.alive()) return Promise.resolve(false);
      var uci = from + to + (promo || ''), expected = moves[idx];
      var clone = tryChess(chess.fen()), mv;
      try { mv = applyUci(clone, uci); } catch (e) { return Promise.resolve(false); }
      if (uci === expected || (expected && uci.slice(0, 4) === expected.slice(0, 4) && !expected[4])) {
        applyUci(chess, expected); idx++;
        board.setPosition(chess, mv); board.setArrows([]);
        feedback(mv.captured ? 'capture' : 'move');
        if (idx >= moves.length) finish(true);
        else { say('Giusto ✓', 'Continua la combinazione…', 'good'); playOpponent(); }
        return Promise.resolve(true);
      }
      /* Matto alternativo: accettato come risolto anche se diverso
         dalla mossa registrata (stesso percorso del puzzle tattico). */
      if (clone.isCheckmate()) {
        applyUci(chess, uci); board.setPosition(chess, mv); board.setArrows([]);
        feedback('capture'); finish(true, 'Scacco matto con una mossa diversa dalla linea registrata: conta lo stesso. ');
        return Promise.resolve(true);
      }
      errors++; feedback('bad');
      say('Non è questa', errors >= 2
        ? 'Usa un indizio o guarda la soluzione, poi riprovalo da capo.'
        : 'Riprova: cerca scacchi, catture e minacce.', 'bad');
      board.render();
      return Promise.resolve(false);
    }
  });
  onCleanup(function () { board.destroy(); });
  function say(title, body, cls) {
    msg.className = 'feedback ' + (cls || '');
    msg.innerHTML = '<div class="fb-title">' + esc(title) + '</div>' + (body ? '<div>' + esc(body) + '</div>' : '');
  }
  function solutionSan() {
    var c = tryChess(puzzle.fen), out = [];
    try { moves.forEach(function (u) { out.push(sanIt(applyUci(c, u).san)); }); } catch (e) {}
    return out.join(' ');
  }
  function finish(solved, note) {
    if (finished || !ct.alive()) return;
    finished = true; busy = false;
    say(solved ? 'Risolto ✓' : 'Soluzione',
      (note || (solved ? 'Combinazione trovata. ' : 'Guardarla va bene: l’importante è capire il motivo. ')) +
      'Linea: ' + solutionSan(), solved ? 'good' : 'warn');
    feedback(solved ? 'good' : 'bad');
    $('#pp-hint', container).disabled = true;
    $('#pp-solution', container).disabled = true;
    var back = $('#pp-back', container);
    back.disabled = false;
    back.onclick = function () { go('studio'); };
    board.render();
    focusCtaIfLost(back);
  }
  function playOpponent() {
    if (idx >= moves.length) { finish(true); return; }
    busy = true; board.render();
    ct.later(function () {
      if (!ct.alive() || finished) return;
      try {
        var m = applyUci(chess, moves[idx]); idx++;
        board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move');
      } catch (e) { finish(false); return; }
      busy = false;
      if (idx >= moves.length) { finish(true, 'Avversario: ' + sanIt(m.san) + '. '); return; }
      say('Tocca a te', 'Avversario: ' + sanIt(m.san) + '. Gioca col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '.');
      board.render();
    }, 550);
  }
  $('#pp-hint', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    var expected = moves[idx];
    if (!expected) return;
    board.hintSquare = expected.slice(0, 2);
    board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]);
    say('Indizio', 'La mossa è ' + sanOfUci(chess.fen(), expected) + '. Ora giocala tu.', 'warn');
    board.render();
  };
  $('#pp-solution', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    busy = true;
    say('Soluzione', 'Segui la sequenza sulla scacchiera…', 'warn');
    var step = function () {
      if (!ct.alive() || finished) return;
      if (idx >= moves.length) { finish(false); return; }
      try {
        var m = applyUci(chess, moves[idx]); idx++;
        board.setPosition(chess, m);
      } catch (e) { finish(false); return; }
      ct.later(step, 650);
    };
    step();
  };
  $('#pp-retry', container).onclick = function () { renderPersonalPuzzle(container, puzzle); };
  refocusAfterRender(container, '#pp-msg');
  if (!direct) playOpponent();
}

/* ---------- GIOCA ---------- */
var TIME_CONTROLS = { nessuno: null, '10+5': { base: 600000, inc: 5000 }, '5+3': { base: 300000, inc: 3000 }, '3+2': { base: 180000, inc: 2000 } };
/* ---------- gioca con un amico via link (nessun server) ----------
 * Lo stato completo della partita viaggia nel fragment URL:
 *   #amico=<base64url(JSON {v:1,id,names:{w,b},moves:[uci...],
 *          offerDraw:bool,offerBy:'w'|'b'|null,drawAgreed:bool,
 *          resigned:'w'|'b'|null})>
 * Chi riceve il link apre, fa una mossa e rimanda il link aggiornato
 * (WhatsApp ecc.). Android e iOS, browser o PWA installata: il fragment
 * non viene mai mandato a un server. */
var FRIEND_MAX_MOVES = 600;
var lastFriendHash = '';

function cleanFriendName(v, fallback) {
  var n = String(v == null ? '' : v).replace(/[<>'"\r\n\[\]]/g, '').trim().slice(0, 24);
  return n || fallback || 'Amico';
}
function b64urlEncode(str) {
  var bytes;
  if (typeof TextEncoder !== 'undefined') bytes = new TextEncoder().encode(str);
  else {
    var utf8 = unescape(encodeURIComponent(str));
    bytes = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
  }
  var bin = '';
  for (var j = 0; j < bytes.length; j += 8192)
    bin += String.fromCharCode.apply(null, bytes.subarray(j, j + 8192));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  var bin = atob(b64); /* lancia se non è base64 valido */
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  return decodeURIComponent(escape(bin));
}
function friendPayload(fg) {
  return b64urlEncode(JSON.stringify({
    v: 1, id: fg.id,
    names: { w: fg.names.w, b: fg.names.b },
    moves: fg.moves,
    offerDraw: !!fg.offerDraw,
    offerBy: fg.offerBy || null,
    drawAgreed: !!fg.drawAgreed,
    resigned: fg.resigned || null
  }));
}
function friendLink(fg) {
  var base = String(location.href || '').split('#')[0];
  return base + '#amico=' + friendPayload(fg);
}
/* Valida un payload da link: struttura, cap, nomi ripuliti e soprattutto
 * sequenza di mosse interamente legale. Lancia Error con messaggio chiaro. */
function friendDecode(payload) {
  if (typeof payload !== 'string' || !payload || payload.length > 30000)
    throw new Error('Link partita troppo lungo o vuoto.');
  var obj;
  try { obj = JSON.parse(b64urlDecode(payload)); }
  catch (e) { throw new Error('Link partita non valido: non riesco a leggerlo. Chiedi all’amico di rimandartelo.'); }
  if (!isObj(obj) || obj.v !== 1)
    throw new Error('Link partita di una versione non riconosciuta.');
  if (typeof obj.id !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(obj.id))
    throw new Error('Link partita non valido: identificativo mancante.');
  if (!Array.isArray(obj.moves) || obj.moves.length > FRIEND_MAX_MOVES)
    throw new Error('Link partita non valido: troppe mosse.');
  var names = isObj(obj.names) ? obj.names : {};
  var fg = {
    id: obj.id,
    names: { w: cleanFriendName(names.w, 'Bianco'), b: cleanFriendName(names.b, 'Nero') },
    moves: [],
    myColor: null,
    offerDraw: obj.offerDraw === true,
    offerBy: (obj.offerBy === 'w' || obj.offerBy === 'b') ? obj.offerBy : null,
    drawAgreed: obj.drawAgreed === true,
    resigned: (obj.resigned === 'w' || obj.resigned === 'b') ? obj.resigned : null,
    createdAt: now(), updatedAt: now()
  };
  var chess = newChess();
  for (var i = 0; i < obj.moves.length; i++) {
    var u = obj.moves[i];
    if (typeof u !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u))
      throw new Error('Link partita danneggiato: mossa ' + (i + 1) + ' illeggibile.');
    try { applyUci(chess, u); }
    catch (e) { throw new Error('Link partita danneggiato: la mossa ' + (i + 1) + ' non è legale in quella posizione.'); }
    fg.moves.push(u);
  }
  return fg;
}
function friendChess(fg) {
  var chess = newChess(), hist = [];
  fg.moves.forEach(function (u) { hist.push(applyUci(chess, u)); });
  return { chess: chess, hist: hist };
}
function friendResult(fg, chess) {
  if (fg.resigned) return fg.resigned === 'w' ? '0-1' : '1-0';
  if (fg.drawAgreed) return '1/2-1/2';
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  if (chess.isStalemate() || chess.isDraw() || chess.isThreefoldRepetition() ||
      chess.isInsufficientMaterial()) return '1/2-1/2';
  return '*';
}
function friendStatus(fg, chess) {
  var res = friendResult(fg, chess);
  if (fg.resigned) return { over: true, result: res,
    text: fg.names[fg.resigned] + ' ha abbandonato. Vince ' +
      fg.names[fg.resigned === 'w' ? 'b' : 'w'] + ' (' + res + ').' };
  if (fg.drawAgreed) return { over: true, result: res, text: 'Patta concordata (1/2-1/2).' };
  if (chess.isCheckmate()) return { over: true, result: res,
    text: 'Scacco matto! Vince ' + fg.names[chess.turn() === 'w' ? 'b' : 'w'] + ' (' + res + ').' };
  if (res === '1/2-1/2') return { over: true, result: res,
    text: chess.isStalemate() ? 'Stallo: patta (1/2-1/2).' : 'Patta (1/2-1/2).' };
  var turn = chess.turn();
  return { over: false, result: '*', turn: turn,
    text: 'Tocca a ' + fg.names[turn] + ' (' + (turn === 'w' ? 'Bianco' : 'Nero') + ')' +
      (chess.inCheck() ? ' — scacco!' : '') + '.' };
}
function friendGames() {
  if (!Array.isArray(state.friendGames)) state.friendGames = [];
  return state.friendGames;
}
/* Salva/aggiorna la partita locale: un link con più mosse (o stessa
 * lunghezza ma flag nuovi: patta/abbandono) sostituisce la copia vecchia;
 * un link vecchio non fa mai retrocedere la partita. myColor locale resta. */
function isMovePrefix(short, long) {
  if (short.length > long.length) return false;
  for (var i = 0; i < short.length; i++) if (short[i] !== long[i]) return false;
  return true;
}
/* Cap 50 senza cancellare in silenzio le partite vive: cadono prima le
   finite/vecchie/senza colore, poi le più vecchie non giocate; la partita
   appena aggiornata e quelle in corso col tuo colore sono protette. */
function trimFriendGames(list, keepId) {
  if (list.length <= 50) return list;
  function rank(g) {
    var over = false;
    try { over = friendStatus(g, friendChess(g).chess).over; } catch (e) { over = true; }
    if (g.id === keepId) return 4;
    if (!over && g.myColor && g.moves.length) return 3;
    if (!over && g.moves.length) return 2;
    if (!over) return 1;
    return 0;
  }
  var sorted = list.slice().sort(function (a, b) {
    return rank(b) - rank(a) || (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  var kept = sorted.slice(0, 50), dropped = sorted.slice(50);
  var lostLive = dropped.filter(function (g) { return rank(g) >= 2; }).length;
  if (lostLive) toast('Limite 50 partite con amici: ' + lostLive +
    ' partite in corso più vecchie sono state rimosse per fare spazio.', 7000);
  return kept.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
}
function upsertFriendGame(fg) {
  /* Durante hydratePending la lista è incompleta: salvare ora
     verrebbe fuso/resuscitato da mergeHeavy. La partita resta in
     memoria (link/mossa condivisibili), si persiste al prossimo
     upsert a caricamento finito. */
  if (typeof hydrateGuard === 'function' && hydrateGuard()) return fg;
  var list = friendGames();
  var idx = -1;
  list.forEach(function (g, i) { if (g.id === fg.id) idx = i; });
  if (idx >= 0 && list[idx] !== fg) {
    var old = list[idx];
    /* Esito locale terminale (abbandono/patta concordata): un link
       vecchio a parità di mosse non lo azzera mai (partita resuscitata),
       e mosse extra dopo l'esito sono una storia divergente. */
    var oldTerminal = !!(old.resigned || old.drawAgreed);
    var divergent = (!isMovePrefix(old.moves, fg.moves) && !isMovePrefix(fg.moves, old.moves)) ||
      (oldTerminal && fg.moves.length > old.moves.length &&
        isMovePrefix(old.moves, fg.moves));
    if (divergent) {
      /* Stesso id, storie diverse (link forkato/manomesso): non
         sovrascrivere la copia locale, salva il link come copia separata. */
      fg = JSON.parse(JSON.stringify(fg));
      var copiaSuffix = '-copia-' + uid().replace(/[^A-Za-z0-9_-]/g, '');
      fg.id = fg.id.slice(0, Math.max(1, 64 - copiaSuffix.length)) + copiaSuffix;
      fg.myColor = fg.myColor || null;
      fg.createdAt = fg.createdAt || now();
      toast('Questo link diverge dalla partita salvata con lo stesso codice: ' +
        'l’ho salvato come copia separata, la tua partita non è stata toccata.', 7000);
      idx = -1;
    } else {
      if (!fg.myColor && old.myColor) fg.myColor = old.myColor;
      if (isMovePrefix(fg.moves, old.moves)) {
        /* Link vecchio o a parita' di mosse: nomi e proposta patta
           locali non regrediscono a quelli del link. */
        fg.names = old.names;
        fg.offerDraw = old.offerDraw; fg.offerBy = old.offerBy;
      }
      if (fg.moves.length < old.moves.length) {
        fg.moves = old.moves; fg.offerDraw = old.offerDraw; fg.offerBy = old.offerBy;
        fg.drawAgreed = old.drawAgreed; fg.resigned = old.resigned;
      } else if (oldTerminal) {
        fg.resigned = old.resigned; fg.drawAgreed = old.drawAgreed;
        fg.offerDraw = old.offerDraw; fg.offerBy = old.offerBy;
      }
      fg.createdAt = old.createdAt || fg.createdAt;
      list.splice(idx, 1);
    }
  } else if (idx >= 0) {
    list.splice(idx, 1);
  }
  fg.updatedAt = now();
  list.unshift(fg);
  state.friendGames = trimFriendGames(list, fg.id);
  save(true);
  return fg;
}
function copyText(text, okMsg) {
  function done() { toast(okMsg || 'Copiato negli appunti.'); return true; }
  if (navigator.clipboard && navigator.clipboard.writeText)
    return navigator.clipboard.writeText(text).then(done).catch(function () { return copyFallback(); });
  return Promise.resolve(copyFallback());
  function copyFallback() {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (ok) return done();
    } catch (e) {}
    /* Copia automatica fallita: NON dichiarare inviato. Solo il
       pulsante esplicito 'Ho copiato e inviato' conferma; chiudere
       la finestra = non inviato, il pulsante di invio resta vivo. */
    return new Promise(function (resolve) {
      var settled = false;
      var m = modal('<h2 style="margin-top:0">Copia il link</h2>' +
        '<p class="muted">La copia automatica non è riuscita. Copia tutto il testo qui sotto, mandalo all’amico, poi conferma.</p>' +
        '<textarea id="copy-fallback" readonly aria-label="Testo da copiare e inviare all’amico">' + esc(text) + '</textarea>' +
        '<button class="btn primary block" id="copy-fallback-ok" style="margin-top:12px">Ho copiato e inviato</button>' +
        '<button class="btn block" id="copy-fallback-no" style="margin-top:8px">Non ancora</button>',
        function () { if (!settled) { settled = true; resolve(false); } });
      var ta2 = $('#copy-fallback', m); if (ta2) { ta2.focus(); ta2.select(); }
      $('#copy-fallback-ok', m).onclick = function () {
        settled = true; modalOnClose = null; closeModal(); resolve(true);
      };
      $('#copy-fallback-no', m).onclick = function () { closeModal(); };
    });
  }
}
/* Condividi il link: foglio di condivisione del sistema (WhatsApp ecc.)
 * se disponibile, altrimenti appunti. Ritorna true se l'utente ha
 * condiviso/copiato, false se ha annullato il foglio. */
function shareFriendLink(fg, text) {
  var url = friendLink(fg);
  if (navigator.share) {
    return navigator.share({ title: 'Scacchi Coach — partita con un amico', text: text, url: url })
      .then(function () { return true; })
      .catch(function (e) {
        if (e && e.name === 'AbortError') return false;
        return copyText(text + '\n' + url, 'Link copiato: incollalo nella chat con l’amico.');
      });
  }
  return copyText(text + '\n' + url, 'Link copiato: incollalo nella chat con l’amico.');
}
function friendShareText(fg, chess, hist, kind) {
  var st = friendStatus(fg, chess);
  var last = hist.length ? hist[hist.length - 1] : null;
  var lastLabel = last
    ? (Math.floor((hist.length - 1) / 2) + 1) + ((hist.length - 1) % 2 === 0 ? '. ' : '… ') + sanIt(last.san)
    : null;
  if (kind === 'invite')
    return '♟️ Ti sfido a scacchi su Scacchi Coach! Giochi col ' +
      (chess.turn() === 'w' ? 'Bianco' : 'Nero') + ': apri il link e fai la tua mossa.';
  if (kind === 'resign')
    return '🏳️ ' + fg.names[fg.resigned] + ' ha abbandonato: hai vinto tu. Apri il link per la rivincita!';
  if (kind === 'drawAccept')
    return '🤝 Patta accettata. Apri il link per vedere la partita e chiedere la rivincita.';
  if (st.over)
    return '♟️ ' + (lastLabel ? 'Ho giocato ' + lastLabel + '. ' : '') + st.text +
      ' Apri il link per vedere la partita.';
  var t = '♟️ Scacchi Coach: ' + (lastLabel ? 'ho giocato ' + lastLabel + '. ' : '');
  if (fg.offerDraw) t += 'Ti propongo patta. ';
  t += 'Tocca a te, ' + fg.names[chess.turn()] + ': apri il link e rispondi!';
  return t;
}
function friendPgn(fg) {
  var built = friendChess(fg), chess = built.chess;
  try {
    chess.header('Event', 'Scacchi Coach — partita con un amico');
    chess.header('Site', 'Link a turni');
    chess.header('White', fg.names.w);
    chess.header('Black', fg.names.b);
    chess.header('Result', friendResult(fg, chess));
    return chess.pgn();
  } catch (e) { return ''; }
}

function screenAmico(view, arg) {
  if (arg && arg.payload) {
    var fg;
    try { fg = friendDecode(arg.payload); }
    catch (e) {
      view.innerHTML = backBtn('gioca', 'Gioca') +
        '<div class="card"><h1>Link non valido</h1><p>' + esc(e.message || e) + '</p>' +
        '<p class="muted">Nessun dato è stato modificato. Chiedi all’amico di rimandarti il link completo, senza tagliarlo.</p>' +
        '<button class="btn primary block" id="amico-err-back">Vai a Gioca</button></div>';
      bindBack(view);
      $('#amico-err-back', view).onclick = function () { go('gioca'); };
      return;
    }
    fg = upsertFriendGame(fg);
    renderFriendGame(view, fg);
    return;
  }
  if (arg && arg.game) { renderFriendGame(view, arg.game); return; }

  var sel = { color: 'w' };
  var list = friendGames();
  view.innerHTML = backBtn('gioca', 'Gioca') +
    header('👥 Con un amico (link)',
      'Partita a turni senza server e senza account: fai una mossa, manda il link aggiornato su WhatsApp, l’amico apre e risponde. Funziona Android e iOS, browser o app installata.') +
    '<div class="card"><h3 style="margin-top:0">Nuova partita</h3>' +
    '<label class="field"><span>Il tuo nome</span>' +
    '<input type="text" id="amico-name" maxlength="24" placeholder="Io" autocomplete="name"></label>' +
    '<div class="field"><span>Giochi col</span></div><div class="seg" id="amico-color" role="group" aria-label="Colore partita con amico">' +
    '<button type="button" data-v="w" class="on">♔ Bianco</button>' +
    '<button type="button" data-v="random">Casuale</button>' +
    '<button type="button" data-v="b">♚ Nero</button></div>' +
    '<p class="muted small">Col Bianco fai subito la prima mossa e poi condividi il link. Col Nero condividi l’invito e l’amico apre col Bianco.</p>' +
    '<button class="btn primary block" id="amico-create">Crea partita</button></div>' +
    '<h2>Le tue partite con amici</h2>' +
    (list.length ? list.map(function (g) {
      var st;
      try { st = friendStatus(g, friendChess(g).chess); }
      catch (e) { st = { text: 'Partita danneggiata' }; }
      var mine = g.myColor && !st.over && st.turn === g.myColor;
      return '<div class="list-item"><button type="button" class="li-main" data-open="' + esc(g.id) + '">' +
        '<div class="li-title">' + esc(g.names.w) + ' ♔ vs ♚ ' + esc(g.names.b) +
        (mine ? ' <span class="chip good">tocca a te</span>' : '') + '</div>' +
        '<div class="li-sub">' + esc(st.text) + ' · ' + g.moves.length + ' semimosse · ' +
        esc(fmtDateTime(g.updatedAt)) + '</div></button>' +
        '<button type="button" class="btn small danger" data-del="' + esc(g.id) + '" aria-label="Elimina partita ' + esc(g.names.w) + ' contro ' + esc(g.names.b) + '">✕</button></div>';
    }).join('')
      : '<div class="card"><p class="muted" style="margin:0">Nessuna partita ancora: creane una e manda il link a un amico.</p></div>');
  bindBack(view);
  $$('#amico-color button', view).forEach(function (b) {
    b.onclick = function () {
      sel.color = b.dataset.v;
      $$('#amico-color button', view).forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  });
  $('#amico-name', view).onkeydown = function (e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#amico-create', view).click(); }
  };
  $('#amico-create', view).onclick = function () {
    var createBtn = $('#amico-create', view);
    if (createBtn.disabled) return;
    createBtn.disabled = true;
    var myColor = sel.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sel.color;
    var myName = cleanFriendName($('#amico-name', view).value, 'Io');
    var fg = {
      id: uid().replace(/[^A-Za-z0-9_-]/g, ''),
      names: { w: 'Amico', b: 'Amico' },
      moves: [], myColor: myColor,
      offerDraw: false, offerBy: null, drawAgreed: false, resigned: null,
      createdAt: now(), updatedAt: now()
    };
    fg.names[myColor] = myName;
    fg = upsertFriendGame(fg);
    renderFriendGame(view, fg);
  };
  $$('[data-open]', view).forEach(function (b) {
    b.onclick = function () {
      var g = friendGames().filter(function (x) { return x.id === b.dataset.open; })[0];
      if (g) renderFriendGame(view, g);
    };
  });
  $$('[data-del]', view).forEach(function (b) {
    b.onclick = function () {
      if (hydrateGuard()) return;
      confirmModal('Eliminare la partita?',
        'La copia salvata su questo dispositivo viene rimossa. I link già mandati all’amico continuano a funzionare.',
        'Elimina').then(function (ok) {
        if (!ok) return;
        state.friendGames = friendGames().filter(function (x) { return x.id !== b.dataset.del; });
        save(true); go('amico');
      });
    };
  });
}

function renderFriendGame(view, fg) {
  var ct = compToken(view);
  var built;
  try { built = friendChess(fg); }
  catch (e) {
    /* Copia salvata corrotta/illegale: messaggio chiaro, niente crash. */
    view.innerHTML = backBtn('amico', 'Con un amico') +
      '<div class="card"><h1>Partita non leggibile</h1>' +
      '<p>La copia salvata di questa partita contiene mosse non valide ' +
      'e non può essere aperta. Le altre partite non sono toccate: ' +
      'puoi eliminarla dall’elenco.</p>' +
      '<button class="btn primary block" id="amico-bad-back">Torna all’elenco</button></div>';
    bindBack(view);
    $('#amico-bad-back', view).onclick = function () { go('amico'); };
    return;
  }
  var chess = built.chess, hist = built.hist;
  var pending = false;   /* cambiamento locale non ancora condiviso */
  var pendingMove = false; /* mossa locale annullabile prima dell'invio */
  var sent = false;      /* già condiviso in questa apertura: niente doppia mossa */
  var sentWhat = null;   /* invite|move|offer|resign|drawAccept|link: wording banner onesto */
  var orientation = fg.myColor || chess.turn();
  var board = null;
  var lastStatusText = null; /* announce SR solo su cambio stato */
  /* Una sola registrazione: draw() ricrea la board a ogni render,
     registrarla li' accumulava cleanup duplicati. */
  onCleanup(function () { if (board) board.destroy(); });

  function status() { return friendStatus(fg, chess); }
  function myTurn() {
    var st = status();
    return !st.over && !!fg.myColor && chess.turn() === fg.myColor;
  }
  function offerPendingOnly() {
    return pending && !pendingMove && fg.offerDraw &&
      fg.offerBy === fg.myColor && !fg.resigned && !fg.drawAgreed;
  }
  function canMove() {
    /* Proposta patta standalone (pronta o gia' inviata) al proprio
       turno NON blocca la mossa: si muove e si (ri)invia tutto. */
    return myTurn() && (!pending || offerPendingOnly()) &&
      (!sent || sentWhat === 'offer');
  }
  function incomingOffer() {
    return fg.offerDraw && !fg.drawAgreed && !status().over &&
      fg.myColor && fg.offerBy && fg.offerBy !== fg.myColor;
  }

  function draw() {
    if (!ct.alive()) return;
    /* draw() ricrea tutta la view: senza cattura il focus tastiera/SR
       cadeva su body a ogni mossa o pulsante (come nel live prima
       del fix 2026-12-19). */
    var prevFocus = captureFocusIn(view, board);
    var st = status();
    var opp = orientation === 'w' ? 'b' : 'w';
    var last = hist.length ? hist[hist.length - 1] : null;
    var movesHtml = hist.map(function (m, i) {
      return (i % 2 === 0 ? '<span class="num">' + (i / 2 + 1) + '.</span> ' : '') +
        '<span class="mv' + (i === hist.length - 1 ? ' cur' : '') + '">' + esc(sanIt(m.san)) + '</span>';
    }).join(' ');

    var banner = '';
    if (!fg.myColor && !st.over) {
      banner = '<div class="feedback warn"><div class="fb-title">Chi sei in questa partita?</div>' +
        '<label class="field"><span>Il tuo nome (opzionale)</span>' +
        '<input type="text" id="amico-myname" maxlength="24" placeholder="Io"></label>' +
        '<div class="grid2"><button class="btn primary" id="amico-iam-w">♔ Sono il Bianco</button>' +
        '<button class="btn primary" id="amico-iam-b">♚ Sono il Nero</button></div></div>';
    } else if (incomingOffer() && !pending && !sent) {
      banner = '<div class="feedback warn"><div class="fb-title">🤝 ' +
        esc(fg.names[fg.offerBy]) + ' ti propone patta</div>' +
        '<div class="grid2"><button class="btn primary" id="amico-draw-accept">Accetta patta</button>' +
        '<button class="btn" id="amico-draw-reject">Rifiuta e gioca</button></div></div>';
    } else if (pending) {
      /* Esito pendente (abbandono/patta/matto) ha priorità sulla
         'Mossa pronta': è quello che l'amico deve ricevere. Copia
         link resta attiva: serve proprio a inviare il pendente. */
      var pendingOutcome = fg.resigned ? 'Abbandono pronto da inviare'
        : fg.drawAgreed ? 'Patta accettata, da inviare'
        : st.over ? 'Esito pronto da inviare' : null;
      banner = '<div class="feedback good"><div class="fb-title">' +
        (pendingOutcome || (pendingMove ? 'Mossa pronta' + (last ? ': ' + esc(sanIt(last.san)) : '')
          : 'Proposta di patta pronta da inviare')) + '</div>' +
        (pendingOutcome ? 'Invia l’esito all’amico col pulsante qui sotto (o copia il link) perché lo veda: la rivincita si sblocca dopo l’invio.'
          : pendingMove ? 'Controllala: puoi annullarla, oppure inviala all’amico col pulsante qui sotto.'
          : 'Inviala all’amico col pulsante qui sotto perché la veda.') + '</div>';
    } else if (sent) {
      banner = '<div class="feedback"><div class="fb-title">✅ ' +
        (sentWhat === 'invite' ? 'Invito inviato, in attesa'
          : sentWhat === 'offer' && myTurn() ? 'Proposta di patta inviata: ora fai la tua mossa'
          : sentWhat === 'offer' ? 'Proposta di patta inviata, in attesa'
          : sentWhat === 'resign' ? 'Abbandono inviato'
          : sentWhat === 'drawAccept' ? 'Patta accettata e inviata'
          : sentWhat === 'link' ? 'Link inviato, in attesa'
          : 'Mossa inviata, in attesa') + '</div>' +
        (sentWhat === 'offer' && myTurn()
          ? 'La proposta è partita da sola: gioca la mossa e inviala, la proposta resta valida.'
          : 'Ora tocca all’amico: quando ti rimanda il link aggiornato, aprilo per rispondere.') + '</div>';
    } else if (!st.over && fg.myColor && !myTurn()) {
      banner = '<div class="feedback"><div class="fb-title">In attesa dell’amico</div>' +
        'Tocca a ' + esc(fg.names[chess.turn()]) + '. Se non ha ricevuto il link, rimandaglielo col pulsante qui sotto.</div>';
    }

    var mainBtn = '';
    if (pending && (fg.resigned || fg.drawAgreed || st.over))
      mainBtn = '<button class="btn primary block" id="amico-send">📤 Invia esito all’amico</button>';
    else if (pending)
      mainBtn = '<button class="btn primary block" id="amico-send">📤 ' +
        (pendingMove ? 'Invia mossa all’amico' : 'Invia proposta all’amico') + '</button>';
    else if (!st.over && fg.myColor && !myTurn() && !sent)
      mainBtn = '<button class="btn primary block" id="amico-send">' +
        (fg.moves.length ? '📤 Rimanda il link all’amico' : '📤 Invia invito all’amico') + '</button>';

    view.innerHTML = backBtn('amico', 'Con un amico') +
      header('👥 ' + fg.names.w + ' vs ' + fg.names.b,
        'Partita a turni via link · ' + hist.length + ' semimosse') +
      '<div class="player-row"><span class="player-name">' + (opp === 'w' ? '♔' : '♚') + ' ' +
        esc(fg.names[opp]) + ' <span class="captured">' + capturedHtml(chess, opp) + '</span></span></div>' +
      '<div class="board-wrap"><div class="board-shell"><div id="amico-board" style="flex:1"></div></div></div>' +
      '<div class="player-row"><span class="player-name">' + (orientation === 'w' ? '♔' : '♚') + ' ' +
        esc(fg.names[orientation]) + ' <span class="captured">' + capturedHtml(chess, orientation) + '</span></span></div>' +
      '<div class="feedback' + (st.over ? ' good' : '') + '" id="amico-status" aria-live="polite" tabindex="-1">' +
        '<div class="fb-title">' + esc(st.text) + '</div>' +
        (fg.offerDraw && !st.over && fg.offerBy
          ? '<span class="muted">Proposta di patta di ' + esc(fg.names[fg.offerBy]) + ' in sospeso.</span>' : '') +
      '</div>' + banner + mainBtn +
      '<div class="controls">' +
      (pendingMove && hist.length && !fg.resigned && !fg.drawAgreed
        ? '<button class="btn" id="amico-undo">↩ Annulla mossa</button>' : '') +
      '<button class="btn" id="amico-flip">⇅ Capovolgi</button>' +
      (!st.over && fg.myColor && (!sent || sentWhat === 'offer')
        ? '<button class="btn" id="amico-offer" ' +
          (fg.offerDraw ? 'disabled title="Patta già proposta"' : !fg.moves.length ? 'disabled title="Disponibile dopo la prima mossa"' : '') + '>½ Proponi patta</button>' +
          '<button class="btn danger" id="amico-resign" ' +
          (!fg.moves.length ? 'disabled title="Disponibile dopo la prima mossa"' : '') + '>🏳 Abbandona</button>' : '') +
      (st.over ? '<button class="btn primary" id="amico-rematch"' +
        (pending ? ' disabled title="Prima invia l’esito all’amico"' : '') + '>🔁 Rivincita</button>' +
        '<button class="btn primary" id="amico-analyze">📊 Analizza partita</button>' : '') +
      '<button class="btn" id="amico-pgn">📋 Copia PGN</button>' +
      '<button class="btn" id="amico-copy-link">🔗 Copia link</button>' +
      '</div>' +
      '<div class="move-list" id="amico-moves">' +
        (movesHtml || '<span class="muted">Nessuna mossa ancora.</span>') + '</div>';
    bindBack(view);

    if (board) board.destroy();
    board = new Board($('#amico-board', view), {
      chess: chess, orientation: orientation,
      movableColor: fg.myColor,
      interactive: function () { return canMove(); },
      lastMove: last,
      onMove: function (from, to, promo) {
        if (!canMove()) return false;
        var m;
        try { m = chess.move({ from: from, to: to, promotion: promo }); }
        catch (e) { return false; }
        if (!m) return false;
        hist.push(m);
        fg.moves.push(moveUci(m));
        /* Muovere rifiuta implicitamente una proposta di patta avversaria.
           Snapshot completo per Annulla mossa: offerta (sua o mia),
           pending e sent devono tornare com'erano, altrimenti dopo
           l'annullo la board restava bloccata senza Accetta/Rifiuta
           (pending=true) o la proposta gia' inviata risultava da
           reinviare. */
        fg._offerBeforeMove = { offerDraw: fg.offerDraw, offerBy: fg.offerBy,
          pending: pending, sent: sent, sentWhat: sentWhat };
        if (fg.offerDraw && fg.offerBy !== fg.myColor) { fg.offerDraw = false; fg.offerBy = null; }
        pending = true; pendingMove = true; sent = false; sentWhat = null;
        feedback(m.captured ? 'capture' : (chess.inCheck() ? 'check' : 'good'));
        draw();
        return true;
      }
    });
    if (prevFocus && prevFocus.sq) { board.focusSq = prevFocus.sq; board.render(); }
    var iamW = $('#amico-iam-w', view), iamB = $('#amico-iam-b', view);
    function chooseColor(c) {
      fg.myColor = c;
      var nm = $('#amico-myname', view);
      if (nm && nm.value.trim()) fg.names[c] = cleanFriendName(nm.value, fg.names[c]);
      orientation = c;
      fg = upsertFriendGame(fg);
      draw();
    }
    if (iamW) iamW.onclick = function () { chooseColor('w'); };
    if (iamB) iamB.onclick = function () { chooseColor('b'); };
    var myNameIn = $('#amico-myname', view);
    if (myNameIn) myNameIn.onkeydown = function (e) {
      /* Enter: nome confermato, focus alla scelta colore (l'azione
         principale qui e' scegliere chi sei, non un colore a caso). */
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (iamW) iamW.focus(); }
    };

    var sendBtn = $('#amico-send', view);
    var sharingFriend = false;
    if (sendBtn) sendBtn.onclick = function () {
      if (sharingFriend) return;
      /* Disabilitare il pulsante focalizzato fa cadere il focus su
         body subito: ricordalo per ripristinarlo dopo lo share. */
      var sendWasFocused = document.activeElement === sendBtn;
      sharingFriend = true; sendBtn.disabled = true;
      var kind = fg.resigned && fg.resigned === fg.myColor ? 'resign'
        : fg.drawAgreed ? 'drawAccept'
        : (!fg.moves.length ? 'invite' : 'move');
      var what = fg.resigned ? 'resign'
        : fg.drawAgreed ? 'drawAccept'
        : pendingMove ? 'move'
        : !fg.moves.length ? 'invite'
        : (pending && fg.offerDraw ? 'offer' : 'link');
      shareFriendLink(fg, friendShareText(fg, chess, hist, kind)).then(function (shared) {
        sharingFriend = false;
        if (!shared || !ct.alive()) {
          if (sendBtn) { sendBtn.disabled = false; if (sendWasFocused) sendBtn.focus(); }
          return;
        }
        upsertFriendGame(fg);
        pending = false; pendingMove = false; sent = true; sentWhat = what;
        lastFriendHash = '#amico=' + friendPayload(fg);
        try { history.replaceState(null, '', lastFriendHash); } catch (e) {}
        draw();
        if (sendWasFocused)
          restoreFocusIn(view, { id: 'amico-status' }, '#amico-send, #amico-status');
      });
    };
    var undoBtn = $('#amico-undo', view);
    if (undoBtn) undoBtn.onclick = function () {
      if (!hist.length) return;
      chess.undo(); hist.pop(); fg.moves.pop();
      if (fg._offerBeforeMove) {
        fg.offerDraw = fg._offerBeforeMove.offerDraw;
        fg.offerBy = fg._offerBeforeMove.offerBy;
        pending = !!fg._offerBeforeMove.pending;
        sent = !!fg._offerBeforeMove.sent;
        sentWhat = fg._offerBeforeMove.sentWhat || null;
        fg._offerBeforeMove = null;
      } else {
        pending = !!(fg.offerDraw && fg.offerBy === fg.myColor);
        sent = false; sentWhat = null;
      }
      pendingMove = false;
      draw();
    };
    $('#amico-flip', view).onclick = function () {
      var nm = $('#amico-myname', view);
      var typedName = nm ? nm.value : null;
      orientation = orientation === 'w' ? 'b' : 'w'; draw();
      var nm2 = $('#amico-myname', view);
      if (nm2 && typedName != null) nm2.value = typedName;
    };
    var offerBtn = $('#amico-offer', view);
    if (offerBtn) offerBtn.onclick = function () {
      if (!fg.moves.length) { toast('Prima fai o ricevi la prima mossa: la partita non è ancora iniziata.'); return; }
      fg.offerDraw = true; fg.offerBy = fg.myColor;
      pending = true;
      toast('Proposta di patta pronta: inviala col pulsante di invio (con o senza mossa).');
      draw();
    };
    var resignBtn = $('#amico-resign', view);
    if (resignBtn) resignBtn.onclick = function () {
      if (!fg.moves.length) { toast('Prima fai o ricevi la prima mossa: la partita non è ancora iniziata.'); return; }
      confirmModal('Abbandonare la partita?',
        'Perdi la partita contro ' + esc(fg.names[fg.myColor === 'w' ? 'b' : 'w']) +
        '. Dovrai inviare il link aggiornato perché l’amico lo veda.',
        'Abbandona').then(function (ok) {
        if (!ok || !ct.alive()) return;
        fg.resigned = fg.myColor;
        pending = true; pendingMove = false; sent = false; sentWhat = null;
        draw();
      });
    };
    var acceptBtn = $('#amico-draw-accept', view);
    if (acceptBtn) acceptBtn.onclick = function () {
      fg.drawAgreed = true; fg.offerDraw = false; fg.offerBy = null;
      pending = true; pendingMove = false; sent = false; sentWhat = null;
      draw();
    };
    var rejectBtn = $('#amico-draw-reject', view);
    if (rejectBtn) rejectBtn.onclick = function () {
      fg.offerDraw = false; fg.offerBy = null;
      toast('Patta rifiutata: fai la tua mossa e inviala.');
      draw();
    };
    var rematchBtn = $('#amico-rematch', view);
    if (rematchBtn) rematchBtn.onclick = function () {
      if (pending) { toast('Prima invia l’esito all’amico: poi la rivincita.'); return; }
      var myColor = fg.myColor === 'w' ? 'b' : 'w';
      var ng = {
        id: uid().replace(/[^A-Za-z0-9_-]/g, ''),
        names: { w: fg.names.b, b: fg.names.w },
        moves: [], myColor: fg.myColor ? myColor : null,
        offerDraw: false, offerBy: null, drawAgreed: false, resigned: null,
        createdAt: now(), updatedAt: now()
      };
      ng = upsertFriendGame(ng);
      renderFriendGame(view, ng);
    };
    var analyzeBtn = $('#amico-analyze', view);
    if (analyzeBtn) analyzeBtn.onclick = function () {
      go('analisi', { game: { id: 'friend-' + fg.id, date: fg.updatedAt || now(),
        playerColor: fg.myColor || 'w', level: 'amico', mode: 'amico',
        result: friendResult(fg, chess), pgn: friendPgn(fg),
        movesUci: fg.moves.slice(), grade: null, opening: null, hintsUsed: 0,
        white: fg.names.w, black: fg.names.b } });
    };
    $('#amico-pgn', view).onclick = function () {
      copyText(friendPgn(fg), 'PGN copiato negli appunti.');
    };
    $('#amico-copy-link', view).onclick = function () {
      /* Copiare il link con un cambiamento pendente E' l'invio:
         stessa marcatura del pulsante Invia, altrimenti rivincita
         e banner restavano bloccati su 'da inviare'. */
      var what = fg.resigned ? 'resign'
        : fg.drawAgreed ? 'drawAccept'
        : pendingMove ? 'move'
        : !fg.moves.length ? 'invite'
        : (pending && fg.offerDraw ? 'offer' : 'link');
      copyText(friendLink(fg), 'Link partita copiato.').then(function (ok) {
        if (!ok || !pending || !ct.alive()) return;
        upsertFriendGame(fg);
        pending = false; pendingMove = false; sent = true; sentWhat = what;
        lastFriendHash = '#amico=' + friendPayload(fg);
        try { history.replaceState(null, '', lastFriendHash); } catch (e) {}
        draw();
      });
    };
    /* Focus ripristinato sull'elemento equivalente (o Invia/stato se
       sparito: es. Annulla mossa, Accetta patta, scelta colore) e
       stato annunciato allo screen reader solo quando cambia. */
    restoreFocusIn(view, prevFocus, '#amico-send, #amico-status');
    if (lastStatusText !== null && lastStatusText !== st.text)
      announce(st.text);
    lastStatusText = st.text;
  }
  draw();
}
function friendHashPayload() {
  var h = String(location.hash || '');
  var m = h.match(/^#amico=(.*)$/);
  return m ? (m[1] || ' ') : null;
}


/* ---------- BOT CON PERSONALITÀ + SCALA ---------- */
var BOTS = [
  { id: 'pippo', name: 'Pippo il Temerario', avatar: '🐣', level: 700, style: 'aggressivo', desc: 'Attacca tutto, difende poco. Perfetto per iniziare la scala.' },
  { id: 'marta', name: 'Marta la Muraglia', avatar: '🧱', level: 900, style: 'difensivo', desc: 'Chiude tutto e aspetta il tuo errore. Pazienza richiesta.' },
  { id: 'teo', name: 'Teo il Tricky', avatar: '🦊', level: 1100, style: 'tricky', desc: 'Trappole, forchette e trucchi tattici a ogni mossa.' },
  { id: 'sara', name: 'Sara la Stratega', avatar: '♟️', level: 1300, style: 'posizionale', desc: 'Case deboli, avamposti e pressione lenta ma costante.' },
  { id: 'bruno', name: 'Bruno il Cannoniere', avatar: '💣', level: 1500, style: 'aggressivo', desc: 'Sacrifici e attacco al re: se sopravvivi, vinci.' },
  { id: 'elena', name: 'Elena la Chirurga', avatar: '🎯', level: 1700, style: 'finalista', desc: 'Semplifica e ti stritola in finale senza pietà.' },
  { id: 'viktor', name: 'Viktor il Professore', avatar: '🎓', level: 1950, style: 'posizionale', desc: 'Profilassi e controllo totale della scacchiera.' },
  { id: 'astra', name: 'Astra la Maestra', avatar: '👑', level: 2200, style: 'tricky', desc: 'La vetta della scala: tattica e posizione insieme.' }
];
function botById(id) { return BOTS.filter(function (b) { return b.id === id; })[0] || null; }
function botLadder() {
  if (!isObj(state.botLadder)) state.botLadder = { unlocked: 1, beaten: [] };
  state.botLadder.unlocked = clamp(Math.floor(numOr(state.botLadder.unlocked, 1)), 1, BOTS.length);
  if (!Array.isArray(state.botLadder.beaten)) state.botLadder.beaten = [];
  return state.botLadder;
}
var startGameBusy = false; /* anti doppio tap avvio (bot/Max/libero) */
function startBotGame(bot, color) {
  if (startGameBusy) return;
  startGameBusy = true;
  confirmOverwriteCurrentGame().then(function (ok) {
    startGameBusy = false;
    if (!ok) return;
    var game = { id: 'bot-' + bot.id + '-' + uid(), playerColor: color || 'w', level: bot.level, mode: 'allenamento',
      tc: 'nessuno', fen: null, startFen: null, pgn: '', movesUci: [], clocks: null,
      hintsUsed: 0, startedAt: now(), orientation: color || 'w',
      botId: bot.id, botName: bot.name, botStyle: bot.style };
    state.currentGame = game; save(true);
    go('gioca', { resume: true });
  });
}
function botLadderHtml() {
  var lad = botLadder();
  return '<div class="card"><h3 style="margin-top:0">🏆 Sfida i bot — la scala</h3>' +
    '<p class="muted">Scala da 700 a 2200: batti un bot per sbloccare il successivo. Ogni bot ha uno stile vero nel motore, non solo un livello.</p>' +
    '<div class="bot-grid">' + BOTS.map(function (bot, i) {
      var unlocked = i < lad.unlocked, beaten = lad.beaten.indexOf(bot.id) >= 0;
      return '<button type="button" class="bot-card' + (unlocked ? '' : ' locked') + (beaten ? ' beaten' : '') +
        '" data-bot="' + bot.id + '"' + (unlocked ? '' : ' disabled') + '>' +
        '<span class="bot-avatar">' + bot.avatar + '</span><span class="bot-meta">' +
        '<span class="bot-name">' + esc(bot.name) + (beaten ? ' ✓ battuto' : '') + '</span><br>' +
        '<span class="bot-sub">Livello ' + bot.level + ' · ' + esc(bot.style) + ' — ' + esc(bot.desc) + '</span></span>' +
        '<span>' + (unlocked ? '›' : '🔒') + '</span></button>';
    }).join('') + '</div>' +
    '<p class="muted small">Progresso: ' + lad.beaten.length + '/' + BOTS.length + ' bot battuti.</p></div>';
}
function bindBotLadder(view) {
  $$('[data-bot]', view).forEach(function (b) {
    b.onclick = function () {
      var bot = botById(b.dataset.bot); if (!bot) return;
      var m = modal('<h2 style="margin-top:0">' + bot.avatar + ' ' + esc(bot.name) + '</h2>' +
        '<p>Livello ' + bot.level + ' · stile ' + esc(bot.style) + '<br><span class="muted">' + esc(bot.desc) + '</span></p>' +
        '<p>Con che colore giochi?</p><div class="grid3">' +
        '<button class="btn primary" data-c="w">♔ Bianco</button>' +
        '<button class="btn" data-c="random">Casuale</button>' +
        '<button class="btn" data-c="b">♚ Nero</button></div>' +
        '<button class="btn block" data-c="" style="margin-top:10px">Annulla</button>');
      $$('[data-c]', m).forEach(function (x) {
        x.onclick = function () {
          closeModal();
          if (!x.dataset.c) return;
          startBotGame(bot, x.dataset.c === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : x.dataset.c);
        };
      });
    };
  });
}

/* ---------- IMPORT PARTITE ONLINE ---------- */
function importUsernames() {
  var s = settings();
  if (!isObj(s.importUsernames)) s.importUsernames = { chesscom: '', lichess: '' };
  if (isObj(state.importUsernames)) {
    if (!s.importUsernames.chesscom) s.importUsernames.chesscom = state.importUsernames.chesscom || '';
    if (!s.importUsernames.lichess) s.importUsernames.lichess = state.importUsernames.lichess || '';
  }
  return s.importUsernames;
}
function pgnMetaHeader(game, name) {
  var m = String((game && game.pgn) || '').match(new RegExp('(?:^|\\s)\\[' + name + '\\s+"([^"]*)"\\]'));
  return m ? m[1] : null;
}
function importedSource(g) {
  return g.source || pgnMetaHeader(g, 'Source') || null;
}
function isOnlineImported(g) {
  var src = importedSource(g);
  return src === 'chesscom' || src === 'lichess';
}
function gameErrorThemes(g) {
  if (isObj(g.errorThemes)) return g.errorThemes;
  var raw = pgnMetaHeader(g, 'ErrorThemes'), out = {};
  if (raw) raw.split(',').forEach(function (part) {
    var kv = part.split(':');
    if (kv[0] && isFinite(Number(kv[1]))) out[kv[0]] = Number(kv[1]);
  });
  return out;
}
function cleanUsername(u) { return String(u || '').trim().replace(/^@/, '').slice(0, 40); }
function fetchTextLimited(url, opts, maxChars) {
  maxChars = maxChars || 8 * 1024 * 1024;
  var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var timer = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;
  var o = {}; opts = opts || {};
  for (var k in opts) o[k] = opts[k];
  if (controller) o.signal = controller.signal;
  return fetch(url, o).then(function (r) {
    /* Il timer NON si ferma agli header: resta attivo finché il body
       è stato letto tutto, altrimenti un body appeso blocca per sempre. */
    if (r.status === 404) throw new Error('Username non trovato: controlla il nome e riprova.');
    if (r.status === 429) throw new Error('Troppi download ravvicinati (limite del sito): aspetta un minuto e riprova.');
    if (!r.ok) throw new Error('Il sito ha risposto con errore ' + r.status + '. Riprova tra poco.');
    var len = Number(r.headers && r.headers.get ? r.headers.get('content-length') : 0);
    if (len && len > maxChars) throw new Error('Risposta del sito troppo grande: import rifiutato.');
    if (!r.body || !r.body.getReader) {
      /* Senza reader non c'e' tetto incrementale: r.text() leggerebbe
         un body arbitrariamente grande in memoria. Accetta solo una
         dimensione dichiarata entro il tetto (gia' verificata sopra);
         content-length assente/non valido = rifiuto. */
      if (!len) throw new Error('Risposta del sito troppo grande o senza dimensione dichiarata: import rifiutato.');
      return r.text();
    }
    var reader = r.body.getReader(), chunks = [], total = 0, decoder = new TextDecoder();
    return (function pump() {
      return reader.read().then(function (step) {
        if (step.done) return chunks.join('') + decoder.decode();
        total += step.value.byteLength;
        if (total > maxChars) { try { reader.cancel(); } catch (e) {} throw new Error('Risposta del sito troppo grande: import rifiutato.'); }
        chunks.push(decoder.decode(step.value, { stream: true }));
        return pump();
      });
    })();
  }).then(function (text) {
    if (timer) clearTimeout(timer);
    if (String(text).length > maxChars) throw new Error('Risposta del sito troppo grande: import rifiutato.');
    return String(text);
  }).catch(function (e) {
    if (timer) clearTimeout(timer);
    if (e && /Username|Troppi|errore|troppo grande/.test(e.message || '')) throw e;
    if (e && e.name === 'AbortError')
      throw new Error('Download troppo lento (oltre 15 secondi): riprova con una connessione migliore.');
    throw new Error('Rete non disponibile: l’import richiede connessione (il resto dell’app resta offline).');
  });
}
function fetchJson(url, opts) {
  return fetchTextLimited(url, opts).then(function (text) {
    try { return JSON.parse(text); }
    catch (e) { throw new Error('Risposta del sito non leggibile: riprova tra poco.'); }
  });
}
function gameFromImportedPgn(pgn, meta) {
  if (pgnExceedsPlyCap(pgn, PGN_MAX_PLIES)) return null;
  var c = newChess();
  try { loadPgnSmart(c, pgn); } catch (e) { return null; }
  var hist = c.history({ verbose: true });
  if (!hist.length || hist.length > 600) return null;
  var g = { id: uid(), date: meta.date || now(), playerColor: meta.side,
    level: 'importata', mode: 'importata', result: meta.result || derivePgnResult(c, pgn, {}),
    startFen: hist[0].before !== START_FEN ? hist[0].before : null,
    fromFenStart: hist[0].before !== START_FEN ? hist[0].before : null,
    pgn: '', movesUci: hist.map(moveUci), grade: null, opening: null, hintsUsed: 0,
    white: meta.white, black: meta.black, source: meta.source, sourceId: meta.sourceId || null,
    timeClass: meta.timeClass || null, sourceUrl: meta.url || null };
  var eco = ecoMatch(g.movesUci);
  if (eco) g.opening = { eco: eco.code, name: eco.name };
  g.pgn = '[Source "' + meta.source + '"]\n' +
    (meta.sourceId ? '[SourceId "' + String(meta.sourceId).replace(/["\[\]]/g, '') + '"]\n' : '') +
    (meta.timeClass ? '[TimeClass "' + String(meta.timeClass).replace(/["\[\]]/g, '') + '"]\n' : '') +
    pgnOfGame(g);
  return g;
}
/* sourceId online prefissati per sorgente (chesscom:/lichess:): lo
   stesso id grezzo su due siti non collide più. Compatibilità: i
   vecchi record senza prefisso generano entrambe le varianti, così
   il dedup li riconosce comunque. */
function sourceIdVariants(sid, source) {
  if (!sid) return [];
  sid = String(sid);
  var m = sid.match(/^(chesscom|lichess):(.+)$/);
  if (m) return [sid, m[2]];
  if (source === 'chesscom' || source === 'lichess')
    return [sid, source + ':' + sid];
  return [sid];
}
function addImportedGames(list) {
  var added = [], duplicates = 0;
  /* Chiavi dedup precalcolate una volta (niente quadratico):
     sourceIds, mosse+nomi di tutte, mosse+nomi solo senza sourceId.
     Semantica invariata: con entrambi gli sourceId decide SOLO
     sourceId; senza, decidono mosse+nomi. */
  var sourceIds = new Set(), allKeys = new Set(), noIdKeys = new Set();
  function dedupKey(moves, white, black, startFen) {
    /* startFen nella chiave: stesse mosse da posizioni diverse
       (studio/finale) non sono la stessa partita. */
    return (startFen || '') + '\n' + (moves || []).join(' ') + '\n' +
      (white || '') + '\n' + (black || '');
  }
  (state.games || []).forEach(function (x) {
    if (!isObj(x)) return;
    var xsid = x.sourceId || pgnMetaHeader(x, 'SourceId');
    var key = dedupKey(gameMovesUci(x), x.white, x.black, startFenOf(x));
    allKeys.add(key);
    if (xsid) sourceIdVariants(xsid, importedSource(x))
      .forEach(function (v) { sourceIds.add(v); });
    else noIdKeys.add(key);
  });
  list.forEach(function (g) {
    if (!g) return;
    var gsid = g.sourceId || pgnMetaHeader(g, 'SourceId');
    var key = dedupKey(g.movesUci, g.white, g.black,
      g.startFen || startFenOf(g));
    /* Vecchio record senza sorgente nota: prova anche la variante
       senza prefisso prima di dichiararla partita nuova. */
    if (gsid && !sourceIds.has(gsid)) {
      var altSid = sourceIdVariants(gsid, g.source || importedSource(g))
        .filter(function (v) { return sourceIds.has(v); })[0];
      if (altSid) gsid = altSid;
    }
    var dup = gsid
      ? (sourceIds.has(gsid) || noIdKeys.has(key))
      : allKeys.has(key);
    if (dup) { duplicates++; return; }
    if (CC.store && CC.store.addGame) { try { CC.store.addGame(state, g); } catch (e) { state.games.push(g); } }
    else state.games.push(g);
    allKeys.add(key);
    if (gsid) sourceIdVariants(gsid, g.source || importedSource(g))
      .forEach(function (v) { sourceIds.add(v); });
    else noIdKeys.add(key);
    added.push(g);
  });
  if (added.length) save(true);
  return { added: added, duplicates: duplicates };
}
function importChessCom(username, max) {
  var u = encodeURIComponent(username.toLowerCase());
  return fetchJson('https://api.chess.com/pub/player/' + u + '/games/archives').then(function (data) {
    var archives = ((data && data.archives) || []).filter(function (a) {
      return typeof a === 'string' &&
        /^https:\/\/api\.chess\.com\/pub\/player\/[A-Za-z0-9_-]+\/games\/\d{4}\/(0[1-9]|1[0-2])$/.test(a);
    });
    if (!archives.length) throw new Error('Nessun archivio partite per questo username Chess.com.');
    var collected = [], visitedMonths = 0, collectedBytes = 0;
    var MAX_PGN_CHARS = 512 * 1024, MAX_COLLECTED_CHARS = 8 * 1024 * 1024;
    function next(idx) {
      /* Cap mesi visitati: account dormiente/varianti non devono
         scaricare anni di archivi vuoti per trovare max partite.
         Cap anche sui byte raccolti: 24 mesi di PGN enormi non
         devono restare in memoria (centinaia di MB). */
      if (collected.length >= max || idx < 0 || visitedMonths >= 24 ||
          collectedBytes >= MAX_COLLECTED_CHARS)
        return Promise.resolve(collected);
      visitedMonths++;
      return fetchJson(archives[idx]).then(function (month) {
        ((month && month.games) || []).slice().reverse().forEach(function (g) {
          if (collected.length >= max || !g.pgn) return;
          var pgnLen = String(g.pgn).length;
          if (pgnLen > MAX_PGN_CHARS) return; /* PGN singolo abnorme: scartato in raccolta */
          if (collectedBytes + pgnLen > MAX_COLLECTED_CHARS) return;
          collectedBytes += pgnLen;
          /* Solo i campi che servono: il resto del mese si libera. */
          collected.push({ pgn: g.pgn, rules: g.rules, white: g.white,
            black: g.black, end_time: g.end_time,
            time_class: g.time_class, url: g.url });
        });
        return next(idx - 1);
      });
    }
    return next(archives.length - 1);
  }).then(function (games) {
    return games.map(function (g) {
      if (g.rules && g.rules !== 'chess') return null; /* varianti escluse */
      var w = (g.white && g.white.username) || '', b = (g.black && g.black.username) || '';
      var isW = w.toLowerCase() === username.toLowerCase();
      var isB = b.toLowerCase() === username.toLowerCase();
      if (!isW && !isB) return null;
      var side = isW ? 'w' : 'b';
      var result = '*';
      var wr = g.white && g.white.result, br = g.black && g.black.result;
      if (wr === 'win') result = '1-0'; else if (br === 'win') result = '0-1';
      else if (['agreed','repetition','stalemate','insufficient','timevsinsufficient','50move'].indexOf(wr) >= 0 ||
               ['agreed','repetition','stalemate','insufficient','timevsinsufficient','50move'].indexOf(br) >= 0)
        result = '1/2-1/2';
      else if (wr === 'checkmated' || wr === 'resigned' || wr === 'timeout' || wr === 'abandoned') result = '0-1';
      else if (br === 'checkmated' || br === 'resigned' || br === 'timeout' || br === 'abandoned') result = '1-0';
      else return null; /* partita non finita o esito sconosciuto */
      return gameFromImportedPgn(g.pgn, { side: side, white: w, black: b, result: result,
        date: g.end_time ? g.end_time * 1000 : now(), source: 'chesscom',
        sourceId: g.url ? 'chesscom:' + g.url : null,
        timeClass: g.time_class || null, url: g.url || null });
    }).filter(Boolean);
  });
}
function importLichess(username, max) {
  var url = 'https://lichess.org/api/games/user/' + encodeURIComponent(username) +
    '?max=' + max + '&pgnInJson=true&opening=true';
  return fetchTextLimited(url, { headers: { Accept: 'application/x-ndjson' } }).then(function (text) {
    var out = [];
    String(text).split(/\n/).forEach(function (line) {
      if (!line.trim()) return;
      var g; try { g = JSON.parse(line); } catch (e) { return; }
      if (!g.pgn) return;
      if (g.variant && g.variant !== 'standard') return;
      var finished = ['mate','resign','timeout','draw','stalemate','outoftime','cheat','variantEnd'].indexOf(g.status) >= 0;
      if (!finished && !g.winner) return; /* in corso/abortita: non è patta */
      var wp = g.players && g.players.white, bp = g.players && g.players.black;
      var w = (wp && wp.user && wp.user.name) || '';
      var b = (bp && bp.user && bp.user.name) || '';
      var isW = w.toLowerCase() === username.toLowerCase();
      var isB = b.toLowerCase() === username.toLowerCase();
      if (!isW && !isB) return;
      var side = isW ? 'w' : 'b';
      var result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
      var parsed = gameFromImportedPgn(g.pgn, { side: side, white: w, black: b, result: result,
        date: g.createdAt || now(), source: 'lichess',
        sourceId: g.id ? 'lichess:' + g.id : null,
        timeClass: g.speed || null, url: g.id ? 'https://lichess.org/' + g.id : null });
      if (parsed && g.opening && g.opening.eco)
        parsed.opening = { eco: g.opening.eco, name: g.opening.name || '' };
      if (parsed) out.push(parsed);
    });
    if (!out.length) throw new Error('Nessuna partita trovata per questo username Lichess.');
    return out;
  });
}
/* Triplice ripetizione lungo la partita: una Chess fresca da FEN non
   ha storia e non la vede. Chiave posizione = pezzi+turno+arrocco+
   en passant (solo se una cattura en passant è davvero possibile,
   altrimenti la casa EP non distingue la posizione). Ritorna un array
   di booleani parallelo a positions: true dalla terza occorrenza. */
function repetitionFlags(positions) {
  var counts = {};
  return (positions || []).map(function (fen) {
    var parts = String(fen || '').split(/\s+/);
    var ep = parts[3] || '-';
    if (ep !== '-') {
      var rows = (parts[0] || '').split('/');
      var file = 'abcdefgh'.indexOf(ep[0]);
      var pawnRank = parts[1] === 'w' ? 3 : 4; /* riga FEN dei pedoni che catturano */
      var pawn = parts[1] === 'w' ? 'P' : 'p';
      var row = rows[pawnRank] || '', expanded = '';
      for (var i = 0; i < row.length; i++)
        expanded += /[1-8]/.test(row[i]) ? '        '.slice(0, Number(row[i])) : row[i];
      if (expanded[file - 1] !== pawn && expanded[file + 1] !== pawn) ep = '-';
    }
    var key = parts.slice(0, 3).join(' ') + ' ' + ep;
    counts[key] = (counts[key] || 0) + 1;
    return counts[key] >= 3;
  });
}
/* Patta per ripetizione SOLO se e' l'esito finale: ultima posizione
   e risultato dichiarato patta. Se la partita prosegue oltre la
   terza occorrenza (o finisce decisiva), la posizione va analizzata
   col motore normalmente: cp=0 forzato falsava voto ed errori. */
function isFinalRepetitionDraw(repeated, i, positions, result) {
  return !!(repeated && repeated[i] && positions &&
    i === positions.length - 1 && result === '1/2-1/2');
}
/* Matto in 1 disponibile: la patta da semimosse (halfmove>=100)
   non deve shortcuttare a cp=0 una posizione vincente col matto:
   la valuta il motore (il matto in 1 vince sulla claim di patta). */
function hasMateInOne(probe) {
  try {
    return probe.moves({ verbose: true }).some(function (m) {
      return typeof m.san === 'string' && m.san.indexOf('#') >= 0;
    });
  } catch (e) { return false; }
}
function isTerminalDrawProbe(probe) {
  return !!(probe && (probe.isStalemate() ||
    (probe.isDraw() && !hasMateInOne(probe))));
}
/* Metadati mossa condivisi pagella/batch: forzata, sacrificio, libro.
   Prima il batch metteva forced/sacrificedValue a zero e book solo
   ECO: voti batch diversi dalla pagella sulla stessa partita. */
function sacrificedValueOfMove(m) {
  var val = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
  var movedVal = val[m.piece] || 0, capturedVal = val[m.captured] || 0;
  if (!movedVal) return 0;
  var after = tryChess(m.after); if (!after) return 0;
  var captures = after.moves({ verbose: true }).filter(function (x) { return x.to === m.to && x.captured; });
  if (!captures.length) return 0;
  captures.sort(function (a, b) { return (val[a.piece] || 0) - (val[b.piece] || 0); });
  var attacker = captures[0], attackerVal = val[attacker.piece] || 0;
  var defended = false;
  try {
    var sim = tryChess(m.after);
    applyUci(sim, attacker.from + attacker.to + (attacker.promotion || ''));
    defended = sim.moves({ verbose: true }).some(function (x) { return x.to === m.to && x.captured; });
  } catch (e) {}
  var gainIfCaptured = capturedVal + (defended ? attackerVal : 0) - movedVal;
  return gainIfCaptured < 0 ? -gainIfCaptured : 0;
}
var bookPrefixesCache = null;
function isBookMoveFor(moves, eco, ply) {
  if (eco && ply < eco.plies) return true;
  if (ply >= 16) return false;
  if (!bookPrefixesCache) {
    bookPrefixesCache = {};
    openingsList().forEach(function (op) {
      (op.lines || []).forEach(function (line) {
        var seq = line.movesUci || [];
        for (var k = 1; k <= seq.length; k++)
          bookPrefixesCache[seq.slice(0, k).join(' ')] = true;
      });
    });
  }
  var prefix = moves.slice(0, ply + 1).map(moveUci).join(' ');
  return !!bookPrefixesCache[prefix];
}
function analysisMoveMeta(moves, eco, m, ply) {
  var legalCount = 99;
  try { legalCount = newChess(m.before).moves().length; } catch (e) {}
  return { forced: legalCount <= 1, onlyMove: legalCount <= 1,
    sacrificedValue: sacrificedValueOfMove(m),
    book: isBookMoveFor(moves, eco, ply) };
}
/* Analisi batch: riusa motore/classificazione/cache della pagella. */
function analyzeOneGame(game, ms, isCancelled, onPos) {
  var built = chessFromGame(game), moves = built.moves;
  if (!moves.length) return Promise.resolve(null);
  var cachedBatch = analysesFromCache(game, moves);
  if (cachedBatch && !cachedBatch.degraded &&
      cachedBatch.engine !== 'fallback') {
    return Promise.resolve({ analyses: cachedBatch.analyses, moves: moves,
      cached: true, degraded: false });
  } /* cache degradata/di riserva: il batch la rifa', non la conta fatta */
  var positions = [moves[0].before].concat(moves.map(function (m) { return m.after; }));
  var repeated = repetitionFlags(positions);
  var evals = [], i = 0, skippedPositions = 0, consecutiveSkips = 0;
  var maxSkips = Math.max(2, Math.floor(positions.length / 4));
  function step() {
    if (isCancelled()) return Promise.reject(new Error('annullata'));
    if (i >= positions.length) return Promise.resolve();
    if (onPos) onPos(i, positions.length);
    var probe = tryChess(positions[i]);
    if (probe && (probe.isCheckmate() || isTerminalDrawProbe(probe))) {
      consecutiveSkips = 0; /* posizione risolta senza motore: non e' un salto */
      evals.push({ cp: probe.isCheckmate() ? (probe.turn() === 'w' ? -1500 : 1500) : 0, bestmove: null, pv: [] });
      i++; return step();
    }
    if (isFinalRepetitionDraw(repeated, i, positions, game.result)) {
      /* Ultima posizione, patta per ripetizione come esito finale. */
      consecutiveSkips = 0;
      evals.push({ cp: 0, bestmove: null, pv: [] });
      i++; return step();
    }
    return analyzePosition(positions[i], ms, isCancelled).then(function (r) {
      consecutiveSkips = 0;
      var lines = (r && r.lines) || [], line = lines[0] || {};
      if (!lines.length || (line.cp == null && line.mate == null)) throw new Error('risposta motore incompleta');
      var posEngine = r.engine || line.engine || null;
      evals.push({ cp: cpOfLine(line), mate: line.mate,
        bestmove: r.bestmove || (line.pv && line.pv[0]) || null, pv: line.pv || [],
        secondBestCp: lines[1] ? cpOfLine(lines[1]) : null,
        engine: posEngine, bound: !!line.bound,
        degraded: !!(r.degraded || r.degradedRetry || r.timeout ||
          r.cancelled || line.bound || posEngine === 'fallback') });
      i++; return step();
    }).catch(function (err) {
      if (isCancelled()) throw err;
      /* Come in pagella: salta la posizione e continua; solo
         motore morto (3 di fila) o troppi salti fanno fallire
         QUESTA partita del batch, non tutto il batch. */
      skippedPositions++; consecutiveSkips++;
      if (consecutiveSkips >= 3 || skippedPositions > maxSkips) throw err;
      evals.push({ cp: null, mate: null, bestmove: null, pv: [],
        secondBestCp: null, skipped: true, engine: null, degraded: true });
      i++; return step();
    });
  }
  return step().then(function () {
    var eco = ecoMatch(moves.map(moveUci));
    var analyses = moves.map(function (m, ply) {
      var before = evals[ply], after = evals[ply + 1];
      var skipped = !!(before.skipped || after.skipped ||
        before.cp == null || after.cp == null);
      var wpB = m.color === 'w' ? winPct(before.cp) : 100 - winPct(before.cp);
      var wpA = m.color === 'w' ? winPct(after.cp) : 100 - winPct(after.cp);
      var wpLoss = skipped ? 0 : Math.max(0, wpB - wpA);
      var isBest = !skipped && before.bestmove && moveUci(m) === before.bestmove;
      if (isBest) wpLoss = Math.min(wpLoss, 1);
      var phase = 'mediogioco';
      if (CC.coach && CC.coach.detectPhase) { try { phase = CC.coach.detectPhase(m.before, ply); } catch (e) {} }
      else phase = ply < 20 ? 'apertura' : 'mediogioco';
      var meta = analysisMoveMeta(moves, eco, m, ply);
      var mateForMover = before.mate != null &&
        ((m.color === 'w' && before.mate > 0) || (m.color === 'b' && before.mate < 0));
      var mateAfterForMover = after.mate != null &&
        ((m.color === 'w' && after.mate > 0) || (m.color === 'b' && after.mate < 0));
      var a = { ply: ply, color: m.color, san: m.san, uci: moveUci(m), playedUci: moveUci(m),
        fenBefore: m.before, fenAfter: m.after, cpBefore: before.cp, cpBest: before.cp, cpAfter: after.cp,
        bestUci: before.bestmove, phase: phase, wpLoss: wpLoss, isBest: !!isBest,
        secondBestCp: before.secondBestCp, sacrificedValue: meta.sacrificedValue,
        forced: meta.forced, onlyMove: meta.onlyMove,
        book: meta.book, mateBest: before.mate != null ? before.mate : null,
        mateAfter: after.mate != null ? after.mate : null,
        wasMateMissed: !skipped && !!(mateForMover && !isBest && !mateAfterForMover),
        engine: before.engine || null, engineAfter: after.engine || null,
        bound: !!before.bound, boundAfter: !!after.bound,
        degradedBefore: !!(before.degraded || before.skipped),
        degradedAfter: !!(after.degraded || after.skipped),
        degraded: !!(before.degraded || after.degraded || skipped),
        skipped: skipped,
        accuracy: skipped ? 0
          : clamp(103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669, 0, 100),
        pvBest: before.pv, pvPlayed: [moveUci(m)].concat(after.pv || []) };
      a.classification = skipped
        ? { key: 'sconosciuta', label: 'Non valutata', symbol: '–', wpLoss: 0 }
        : classifySafe(a);
      return a;
    });
    var side = game.playerColor === 'b' ? 'b' : 'w';
    var gW = gradeSafe(analyses, 'w'), gB = gradeSafe(analyses, 'b');
    gW.eloEst = estimateEloSafe(gW); gB.eloEst = estimateEloSafe(gB);
    game.grade = slimGrade(side === 'w' ? gW : gB);
    game.gradeSide = side;
    game.gradeW = slimGrade(gW); game.gradeB = slimGrade(gB);
    game.analysisCache = slimAnalysisCache(analyses, ms, eco,
      { degraded: skippedPositions > 0 });
    if (eco) game.opening = { eco: eco.code, name: eco.name };
    var themes = {};
    analyses.forEach(function (a) {
      if (a.color === side && a.wpLoss > 10 && a.bestUci && a.bestUci !== a.uci) {
        var expl = explainSafe(a);
        var theme = (expl && expl.theme) || a.classification.key;
        themes[theme] = (themes[theme] || 0) + 1;
      }
    });
    game.errorThemes = themes;
    var themeHdr = '[ErrorThemes "' + Object.keys(themes).map(function (t) {
      return t.replace(/[^A-Za-z0-9_-]/g, '') + ':' + themes[t];
    }).join(',') + '"]';
    game.pgn = /^\[ErrorThemes\s+"/m.test(game.pgn || '')
      ? String(game.pgn).replace(/^\[ErrorThemes\s+"[^"]*"\]/m, themeHdr)
      : themeHdr + '\n' + (game.pgn || '');
    save(true);
    return { analyses: analyses, moves: moves, cached: false,
      skippedPositions: skippedPositions,
      degraded: !!(game.analysisCache && game.analysisCache.degraded) };
  });
}
function importSummary(games) {
  var analyzed = games.filter(function (g) { return isObj(g.grade); });
  if (!analyzed.length) return null;
  var acc = analyzed.reduce(function (s, g) { return s + numOr(g.grade.accuracy, 0); }, 0) / analyzed.length;
  var blunders = analyzed.reduce(function (s, g) {
    return s + numOr(g.grade.counts && g.grade.counts.blunder, 0);
  }, 0);
  var phases = {};
  analyzed.forEach(function (g) {
    var ph = g.grade.phases || {};
    Object.keys(ph).forEach(function (k) {
      if (ph[k] && typeof ph[k].accuracy === 'number') {
        phases[k] = phases[k] || { sum: 0, n: 0 };
        phases[k].sum += ph[k].accuracy; phases[k].n++;
      }
    });
  });
  var worstPhase = null, worstAcc = 101;
  Object.keys(phases).forEach(function (k) {
    var a = phases[k].sum / phases[k].n;
    if (a < worstAcc) { worstAcc = a; worstPhase = k; }
  });
  var openings = Object.create(null);
  games.forEach(function (g) {
    var name = g.opening ? ((g.opening.eco || '') + ' ' + (g.opening.name || '')).trim() : 'Apertura non riconosciuta';
    openings[name] = openings[name] || { n: 0, w: 0, d: 0, l: 0 };
    openings[name].n++;
    var won = (g.result === '1-0' && g.playerColor === 'w') || (g.result === '0-1' && g.playerColor === 'b');
    var lost = (g.result === '0-1' && g.playerColor === 'w') || (g.result === '1-0' && g.playerColor === 'b');
    if (won) openings[name].w++; else if (lost) openings[name].l++; else openings[name].d++;
  });
  var themes = Object.create(null);
  analyzed.forEach(function (g) {
    Object.keys(gameErrorThemes(g)).forEach(function (t) { themes[t] = (themes[t] || 0) + gameErrorThemes(g)[t]; });
  });
  return { n: analyzed.length, accuracy: Math.round(acc),
    blundersPerGame: Math.round(blunders / analyzed.length * 10) / 10,
    worstPhase: worstPhase, worstPhaseAcc: Math.round(worstAcc),
    openings: Object.keys(openings).sort(function (a, b) { return openings[b].n - openings[a].n; })
      .slice(0, 6).map(function (k) { return { name: k, stats: openings[k] }; }),
    themes: Object.keys(themes).sort(function (a, b) { return themes[b] - themes[a]; })
      .slice(0, 6).map(function (k) { return { name: themeName(k), n: themes[k] }; }) };
}
function screenImporta(view) {
  var names = importUsernames();
  var imported = (state.games || []).filter(function (g) { return isObj(g) && isOnlineImported(g); });
  var cancelled = false;
  var batchRunning = false; /* guardia anti doppio avvio (doppio tap/conferma) */
  var downloading = false;
  onCleanup(function () { cancelled = true; });
  view.innerHTML = backBtn('progressi', 'Progressi') +
    header('Importa partite', 'Scarica le tue partite da Chess.com e Lichess e analizzale tutte: pattern, fasi deboli, aperture e temi di errore. Privacy: lo username viene inviato solo al sito scelto per scaricare le partite pubbliche; analisi e dati restano su questo dispositivo.') +
    '<div class="card"><label class="field"><span>Username Chess.com</span>' +
    '<input type="text" id="imp-cc" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="es. hikaru" value="' + esc(names.chesscom) + '"></label>' +
    '<label class="field"><span>Username Lichess</span>' +
    '<input type="text" id="imp-li" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="es. DrNykterstein" value="' + esc(names.lichess) + '"></label>' +
    '<div class="field"><span>Quante partite recenti</span></div><div class="seg" id="imp-n" role="group" aria-label="Quante partite recenti importare">' +
    [10, 25, 50].map(function (n) { return '<button type="button" data-v="' + n + '"' + (n === 25 ? ' class="on"' : '') + '>' + n + '</button>'; }).join('') +
    '</div><button class="btn primary block" id="imp-go">⬇ Scarica partite</button>' +
    '<div id="imp-status" style="margin-top:10px" aria-live="polite" tabindex="-1"></div></div>' +
    '<div id="imp-actions"></div><div id="imp-summary"></div>';
  bindBack(view);
  var maxN = 25;
  $$('#imp-n button', view).forEach(function (b) {
    b.onclick = function () { maxN = Number(b.dataset.v); $$('#imp-n button', view).forEach(function (x) { x.classList.toggle('on', x === b); }); };
  });
  function status(html, cls) {
    var el = $('#imp-status', view); if (el) el.innerHTML = '<div class="feedback ' + (cls || '') + '">' + html + '</div>';
  }
  function renderActions() {
    var el = $('#imp-actions', view); if (!el) return;
    var list = (state.games || []).filter(function (g) { return isObj(g) && isOnlineImported(g); });
    var todo = list.filter(function (g) {
      /* Cache v<3 (metadati batch vecchi): da ricalcolare. */
      return !g.analysisCache || g.analysisCache.v !== 3 ||
        analysisCacheDegraded(g);
    });
    var positions = todo.reduce(function (sum, g) { return sum + gameMovesUci(g).length + 1; }, 0);
    var depthMs = validAnalysisMs(settings().analysisMs);
    el.innerHTML = list.length
      ? '<div class="card"><h3 style="margin-top:0">Partite importate: ' + list.length + '</h3>' +
        '<p class="muted">' + (list.length - todo.length) + ' già analizzate, ' + todo.length + ' da analizzare.</p>' +
        (todo.length ? '<h3>Profondità analisi</h3><div class="seg seg-wrap" id="imp-depth">' +
          ANALYSIS_OPTIONS.map(function (o) {
            return '<button type="button" data-v="' + o.ms + '" aria-pressed="' + (depthMs === o.ms) + '" class="' +
              (depthMs === o.ms ? 'on' : '') + '">' + o.label + ' · ' + o.per + '/pos<br>' +
              '<span class="small">≈ ' + fmtDuration(analysisEstimateSec(positions, o.ms)) + ' totali</span></button>';
          }).join('') + '</div>' +
          '<p class="muted small">Stima a profondità ' + analysisOption(depthMs).label + ': circa <strong>' +
          fmtDuration(analysisEstimateSec(positions, depthMs)) + '</strong> per ' + positions +
          ' posizioni. Tieni l’app aperta e il dispositivo in carica.</p>' +
          '<button class="btn primary block" id="imp-analyze">📊 Analizza importate (' + todo.length + ')</button>' : '') +
        '<div id="imp-progress" style="margin-top:10px"></div></div>'
      : '';
    $$('#imp-depth button', view).forEach(function (b) {
      b.disabled = batchRunning || downloading;
      b.onclick = function () {
        if (batchRunning || downloading) return;
        settings().analysisMs = validAnalysisMs(Number(b.dataset.v)); save();
        renderActions();
        /* renderActions ricrea i pulsanti: focus sul nuovo selezionato */
        var nb = $('#imp-depth button[data-v="' + b.dataset.v + '"]', view);
        if (nb) nb.focus();
      };
    });
    var btn = $('#imp-analyze', view);
    /* Durante il download Analizza e' disabilitato: avviarlo ora
       farebbe distruggere progresso/Annulla dal renderActions di
       fine download. */
    if (btn) btn.disabled = batchRunning || downloading;
    if (btn) btn.onclick = function () {
      if (batchRunning || downloading) return;
      batchRunning = true; /* prenota subito: la conferma è async */
      /* Profondità congelata all'avvio: cambiarla a batch in corso
         non deve mescolare profondità diverse nello stesso batch. */
      var frozenDepthMs = validAnalysisMs(settings().analysisMs);
      var est = analysisEstimateSec(positions, frozenDepthMs);
      confirmLongAnalysis(est, 'L’analisi batch di ' + todo.length + ' partite').then(function (ok) {
        if (ok) batchAnalyze(todo, frozenDepthMs);
        else { batchRunning = false; var ab = $('#imp-analyze', view); if (ab) { ab.disabled = false; ab.focus(); } }
      });
    };
    renderSummary(list);
  }
  function renderSummary(list) {
    var el = $('#imp-summary', view); if (!el) return;
    var sum = importSummary(list || []);
    if (!sum) { el.innerHTML = ''; return; }
    var maxOpen = Math.max.apply(null, sum.openings.map(function (o) { return o.stats.n; }).concat([1]));
    el.innerHTML = '<div class="card import-summary"><h3 style="margin-top:0">📈 I tuoi pattern (' + sum.n + ' partite analizzate)</h3>' +
      '<div class="grid3"><div class="center"><div class="stat-num">' + sum.accuracy + '%</div><div class="muted small">Accuracy media</div></div>' +
      '<div class="center"><div class="stat-num">' + String(sum.blundersPerGame).replace('.', ',') + '</div><div class="muted small">Blunder / partita</div></div>' +
      '<div class="center"><div class="stat-num">' + esc(sum.worstPhase || '—') + '</div><div class="muted small">Fase peggiore' +
      (sum.worstPhase ? ' (' + sum.worstPhaseAcc + '%)' : '') + '</div></div></div>' +
      (sum.openings.length ? '<h3>Aperture più frequenti</h3>' + sum.openings.map(function (o) {
        return '<div class="bar-row"><span>' + esc(o.name) + '</span><span class="bar-track"><i style="width:' +
          Math.round(o.stats.n / maxOpen * 100) + '%"></i></span><span>' + o.stats.n + ' · +' + o.stats.w + ' =' + o.stats.d + ' −' + o.stats.l + '</span></div>';
      }).join('') : '') +
      (sum.themes.length ? '<h3>Temi di errore ricorrenti</h3>' + sum.themes.map(function (t) {
        return '<span class="chip warn">' + esc(t.name) + ' ×' + t.n + '</span>';
      }).join('') : '') + '</div>';
  }
  function batchAnalyze(todo, frozenDepthMs) {
    var depthMs = validAnalysisMs(frozenDepthMs != null ? frozenDepthMs : settings().analysisMs);
    if (!engineReady()) {
      batchRunning = false;
      status('Motore non disponibile per l’analisi batch.', 'bad');
      focusCtaIfLost($('#imp-analyze', view)); return;
    }
    batchRunning = true;
    cancelled = false;
    /* Blocca controlli che potrebbero riavviare/cambiare profondità. */
    $$('#imp-depth button', view).forEach(function (b) { b.disabled = true; });
    var analyzeBtn = $('#imp-analyze', view); if (analyzeBtn) analyzeBtn.disabled = true;
    var goBtn = $('#imp-go', view); if (goBtn) goBtn.disabled = true;
    var wakeLock = null, wakeReleased = false;
    if (navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request('screen').then(function (wl) {
        if (wakeReleased) { try { wl.release(); } catch (e) {} }
        else wakeLock = wl;
      }).catch(function () {});
    }
    function releaseWake() {
      wakeReleased = true;
      if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
    }
    var prog = $('#imp-progress', view);
    var idx = 0, done = 0, failed = 0;
    if (prog) prog.innerHTML = '<div class="progress" role="progressbar" aria-label="Avanzamento analisi batch" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="imp-bar" style="width:0%"></i></div>' +
      '<p class="muted" id="imp-prog-txt"></p><button class="btn danger block" id="imp-cancel">Annulla analisi</button>';
    var cancelBtn = $('#imp-cancel', view);
    if (cancelBtn) cancelBtn.onclick = function () { cancelled = true; if (CC.engine.stop) CC.engine.stop(); };
    /* I controlli appena disabilitati avevano il focus: spostalo su
       Annulla invece di lasciarlo cadere su body per tutto il batch. */
    focusCtaIfLost(cancelBtn);
    function nextGame() {
      if (cancelled || idx >= todo.length) {
        batchRunning = false;
        releaseWake();
        var goBtn2 = $('#imp-go', view);
        if (goBtn2 && !downloading) goBtn2.disabled = false;
        var endMsg = cancelled ? 'Analisi annullata: ' + done + ' partite completate e salvate.'
          : 'Analisi completata: ' + done + ' partite' + (failed ? ', ' + failed + ' fallite' : '') + '.';
        status(endMsg, cancelled ? 'warn' : 'good');
        /* Navigato via durante il batch: niente annuncio stantio
           sulla schermata nuova (status() e' gia' no-op senza DOM). */
        if ($('#imp-status', view)) announce(endMsg);
        renderActions();
        refocusAfterRender(view, '#imp-status .feedback');
        return;
      }
      var game = todo[idx];
      var bar = $('#imp-bar', view), txt = $('#imp-prog-txt', view);
      if (bar) setBarPct(bar, idx / todo.length * 100);
      if (txt) txt.textContent = 'Partita ' + (idx + 1) + ' di ' + todo.length + '…';
      analyzeOneGame(game, depthMs, function () { return cancelled; },
        function (pos, total) {
          var b2 = $('#imp-bar', view), t2 = $('#imp-prog-txt', view);
          if (b2) setBarPct(b2, ((idx + pos / Math.max(1, total)) / todo.length) * 100);
          if (t2) t2.textContent = 'Partita ' + (idx + 1) + ' di ' + todo.length +
            ' · posizione ' + (pos + 1) + ' di ' + total + '…';
        })
        .then(function () { done++; idx++; nextGame(); })
        .catch(function (e) {
          if (cancelled || (e && e.message === 'annullata')) { nextGame(); return; }
          failed++; idx++; nextGame();
        });
    }
    nextGame();
  }
  $('#imp-go', view).onclick = function () {
    if (hydrateGuard()) return;
    if (batchRunning) { status('Analisi batch in corso: aspetta che finisca prima di scaricare altre partite.', 'warn'); return; }
    if (downloading) return;
    var cc = cleanUsername($('#imp-cc', view).value), li = cleanUsername($('#imp-li', view).value);
    if (!cc && !li) { status('Inserisci almeno uno username (Chess.com o Lichess).', 'warn'); return; }
    /* Username salvati SOLO dopo un download riuscito di quella
       sorgente: un campo vuoto non cancella l'altro username
       salvato e uno username sbagliato non resta memorizzato. */
    downloading = true;
    var btn = $('#imp-go', view); btn.disabled = true;
    var ab0 = $('#imp-analyze', view); if (ab0) ab0.disabled = true;
    $$('#imp-depth button', view).forEach(function (b) { b.disabled = true; });
    status('<span class="spin"></span> Scarico le partite…');
    /* #imp-go appena disabilitato aveva il focus: sullo status
       (live region focalizzabile), non su body. */
    focusCtaIfLost($('#imp-status', view));
    var jobs = [];
    if (cc) jobs.push(importChessCom(cc, maxN).then(function (g) { return { src: 'Chess.com', key: 'chesscom', user: cc, games: g }; }));
    if (li) jobs.push(importLichess(li, maxN).then(function (g) { return { src: 'Lichess', key: 'lichess', user: li, games: g }; }));
    Promise.all(jobs.map(function (p) {
      return p.catch(function (e) { return { error: e.message || String(e) }; });
    })).then(function (results) {
      downloading = false;
      btn.disabled = batchRunning; /* mai riabilitare il download durante il batch */
      var all = [], errors = [], namesChanged = false;
      results.forEach(function (r) {
        if (r.error) errors.push(r.error);
        else {
          all = all.concat(r.games);
          if (r.key && r.user && names[r.key] !== r.user) {
            names[r.key] = r.user; namesChanged = true;
          }
        }
      });
      if (namesChanged) save();
      if (!all.length) {
        status(esc(errors.join(' ') || 'Nessuna partita scaricata.'), 'bad');
        if (!batchRunning) renderActions(); /* riabilita Analizza */
        focusCtaIfLost(btn);
        return;
      }
      var res = addImportedGames(all);
      status('Scaricate ' + all.length + ' partite: <strong>' + res.added.length + ' nuove</strong>' +
        (res.duplicates ? ', ' + res.duplicates + ' già presenti' : '') +
        (errors.length ? '<br>' + esc(errors.join(' ')) : '') +
        '<br>Ora analizzale per vedere i tuoi pattern.', 'good');
      if (!batchRunning) renderActions();
      focusCtaIfLost(btn);
    });
  };
  ['imp-cc', 'imp-li'].forEach(function (id) {
    var inp = $('#' + id, view);
    if (inp) inp.onkeydown = function (e) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#imp-go', view).click(); }
    };
  });
  renderActions();
}

/* ---------- PARTITA LIVE CON AMICO (PeerJS/WebRTC) ----------
 * Protocollo affidabile v2 (retrocompatibile col v1 senza ply):
 * - ogni mossa {t:'move',ply,uci,fen,gid} aspetta {t:'ack',ply};
 *   ritrasmissione a 2s/5s/10s, poi state-sync completo. Duplicati
 *   ri-ackati senza riapplicare; gap di ply -> sync-request.
 * - heartbeat ping/pong ogni 5s, timeout 12s: stato onesto,
 *   reconnect automatico (guestId persistente: l'host sostituisce
 *   la vecchia connessione dello stesso guest, niente "terzo
 *   incomodo" per chi rientra).
 * - sync bidirezionale ply/hash: chi è indietro si allinea; l'host
 *   è autorevole in divergenza, ma una mossa guest non ackata
 *   viene ritrasmessa finché non è nello stato dell'host.
 * - rate limit anti-flood generosi: move/ack/sync-ok 30/5s, room-full
 *   nel bucket controlli, state/hello/sync-request critici 5/5s;
 *   le risposte sync identiche entro 600ms sono coalescate. Una
 *   partita normale (mosse alternate + retry) sta larghissima sotto.
 * Doppio trasporto: WebRTC + relay pub/sub ntfy.sh (topic derivati
 * dal codice stanza, -h2g / -g2h). Ogni messaggio porta mid univoco
 * e srcId/destId: invio su entrambi i canali, ricezione deduplicata.
 * Se WebRTC muore (NAT simmetrico, TURN pubblico debole) la partita
 * continua sul relay con status onesto "canale di riserva". */
var LIVE_PREFIX = 'scacchi-coach-';
var LIVE_ICE = { iceServers: [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.mozilla.com:3478' },
  /* TURN pubblico di default PeerJS (credenziali pubbliche della
     libreria, nessuna chiave segreta): senza, reti simmetriche
     restano bloccate su "Mi collego…" per sempre. */
  { urls: 'turn:0.peerjs.com:3478', username: 'peerjs', credential: 'peerjsp' }
] };
function liveCode() {
  var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', out = '';
  var buf = new Uint32Array(8);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(buf);
  else for (var j = 0; j < 8; j++) buf[j] = Math.floor(Math.random() * 4294967296);
  for (var i = 0; i < 8; i++) out += chars[buf[i] % chars.length];
  return out;
}
function liveHashCode() {
  var m = String(location.hash || '').match(/^#live=([A-Za-z0-9]{4,10})$/);
  return m ? m[1].toUpperCase() : null;
}
function screenLive(view, arg) {
  var joinCode = String((arg && arg.code) || liveHashCode() || '').toUpperCase();
  view.innerHTML = backBtn('gioca', 'Gioca') +
    header('⚡ Partita live con un amico', 'Stanza in tempo reale via WebRTC (PeerJS gratuito) con canale di riserva ntfy se la rete blocca WebRTC: crea un codice, mandalo al tuo amico, giocate con orologio 10+0 e, se volete, parlate a voce durante la partita.') +
    '<div id="live-root"></div>';
  bindBack(view);
  var root = $('#live-root', view);
  var ct = compToken(view);
  var peer = null, conn = null, chess = newChess(), board = null;
  var myColor = 'w', isHost = false, code = '', oppName = 'Amico';
  var myName = 'Io';
  try { myName = cleanFriendName(localStorage.getItem('scacchi-coach-live-name'), 'Io'); } catch (e) {}
  var myGuestId = 'g-' + uid() + '-' + Math.random().toString(36).slice(2, 10);
  /* ID per-stanza (sessionStorage): stabile per reload/reconnect nella
     stessa stanza, ma non correlabilile tra stanze diverse e non
     sopravvive alla chiusura della scheda. Il vecchio ID persistente
     in localStorage viene rimosso. */
  try { localStorage.removeItem('scacchi-coach-live-guest-id'); } catch (e) {}
  function guestIdForRoom(roomCode) {
    var key = 'cc-live-guest-' + roomCode;
    try {
      var saved = String(sessionStorage.getItem(key) || '');
      if (/^[A-Za-z0-9-]{8,64}$/.test(saved)) { myGuestId = saved; return; }
      myGuestId = 'g-' + uid() + '-' + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem(key, myGuestId);
    } catch (e) { /* sessionStorage negato: ID solo in memoria */ }
  }
  var over = false, resultText = '', offerBy = null, clocks = { w: 600000, b: 600000 };
  var resultCode = '*', historyId = 'live-' + uid(), gid = 'gm-' + uid();
  var turnStartedAt = now(), clockTimer = null, chat = [], statusMsg = '';
  var pendingRematchGid = null; /* rivincita ricevuta prima della fine/mossa ackata */
  var chatLocalSeq = 0;
  var destroyed = false, lobbyBusy = false, autoJoined = false;
  /* --- stato connessione/protocollo --- */
  var connState = 'idle'; /* idle|connecting|connected|reconnecting|offline|failed */
  var connDownAnnounced = false; /* announce caduta/ripristino una volta sola */
  var everConnected = false, oppGuestId = null, awaitingSync = false;
  var lastSeenAt = 0, peerGen = 0, peerOpen = false;
  var candidates = []; /* connessioni in attesa di hello (host) */
  var pendingMove = null; /* {ply,uci,fen,clocks,turnStartedAt,attempts,timer} */
  var heartbeatTimer = null, reconnectTimer = null, syncTimer = null;
  var connTimeoutTimer = null, peerTimeoutTimer = null;
  var reconnectAttempts = 0, connectAttempts = 0, joinAttempts = 0, roomFull = false;
  var lastStateSentAt = 0, lastSyncCheckAt = 0, lastOppMoveText = '';
  var chatMsgTimes = [], ctrlMsgTimes = [], critMsgTimes = [], pingMsgTimes = [], pongMsgTimes = [];
  var moveMsgTimes = []; /* bucket generoso move/ack/sync-ok */
  var lastSyncSent = { key: '', at: 0, to: null }; /* coalescing risposte sync */
  var clockAnnounced30 = false, clockAnnounced10 = false;
  /* --- trasporto relay ntfy (fallback) --- */
  var relayES = null, relayCode = '', lastRelaySeenAt = 0, relayEverSeen = false;
  var relayErrors = 0, relayHelloTimer = null, relayPingTimer = null;
  var midCounter = 0, seenMids = [], seenMidSet = Object.create(null);
  /* --- chiamata vocale live (solo audio, PeerJS/WebRTC) ---
     Il microfono parte SOLO dopo un click esplicito: chi chiama
     preme "Chiama a voce", l'altro deve accettare. Nessuna
     registrazione. L'host crea sempre la MediaConnection (niente
     collisioni se entrambi premono insieme); l'invito viaggia sul
     canale dati/relay già autenticato dalla stanza. */
  var voiceState = 'idle'; /* idle|requesting|incoming|connecting|active */
  var voiceCall = null, voiceStream = null, voiceMuted = false;
  var voiceStatus = '', voiceTimer = null, voiceRemotePeerId = '';
  var voiceGen = 0, voiceAudioBlocked = false, oppPeerId = '';
  var voiceAudio = document.createElement('audio');
  voiceAudio.autoplay = true;
  voiceAudio.setAttribute('playsinline', '');
  voiceAudio.style.display = 'none';
  view.appendChild(voiceAudio);
  function clampClocks(c) {
    if (!c || !isFinite(c.w) || !isFinite(c.b)) return null;
    return { w: clamp(Math.round(c.w), 0, 600000), b: clamp(Math.round(c.b), 0, 600000) };
  }
  function clampTurnStarted(v) {
    var t = Number(v), n = now();
    return isFinite(t) ? clamp(t, n - 300000, n + 300000) : n;
  }
  function movesUci() { return chess.history({ verbose: true }).map(moveUci); }
  function plyOf() { return chess.history().length; }
  function hashMoves(list) {
    var h = 5381, s = list.join(' ');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + ':' + list.length;
  }
  function myHash() { return hashMoves(movesUci()); }

  function voiceSupported() {
    return !!(navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      peerAvailable());
  }
  function voicePeerReady() {
    return !!(peer && peerOpen && !peer.destroyed && peer.id);
  }
  function validPeerId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
  }
  function clearVoiceTimer() {
    if (voiceTimer) { clearTimeout(voiceTimer); voiceTimer = null; }
  }
  function stopVoiceTracks(stream) {
    var st = stream || voiceStream;
    if (st && st.getTracks) st.getTracks().forEach(function (t) {
      try { t.stop(); } catch (e) {}
    });
    if (!stream || stream === voiceStream) voiceStream = null;
  }
  function endVoice(notify, msg, redraw) {
    voiceGen++;
    clearVoiceTimer();
    var call = voiceCall;
    voiceCall = null;
    if (call) { try { call.close(); } catch (e) {} }
    stopVoiceTracks();
    try { voiceAudio.pause(); } catch (e) {}
    voiceAudio.srcObject = null;
    voiceState = 'idle';
    voiceMuted = false;
    voiceRemotePeerId = '';
    voiceAudioBlocked = false;
    if (msg) voiceStatus = msg;
    if (notify && code && oppGuestId) send({ t: 'voice-end' });
    if (redraw !== false && !destroyed && code) draw();
  }
  function voiceMicError(err) {
    var name = err && err.name ? String(err.name) : '';
    if (name === 'NotAllowedError' || name === 'SecurityError')
      return 'Microfono negato: consenti il microfono per questo sito e riprova.';
    if (name === 'NotFoundError' || name === 'OverconstrainedError')
      return 'Nessun microfono trovato su questo dispositivo.';
    if (name === 'NotReadableError')
      return 'Microfono occupato da un’altra app: chiudila e riprova.';
    return 'Microfono non disponibile in questo browser.';
  }
  function acquireVoiceMic(gen) {
    if (voiceStream && voiceStream.active &&
        (voiceState === 'requesting' || voiceState === 'connecting'))
      return Promise.resolve(voiceStream);
    if (!voiceSupported())
      return Promise.reject(new Error('unsupported'));
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    }).then(function (stream) {
      /* Solo requesting (mia chiamata) o connecting (accettata):
         se nel frattempo e' diventato incoming/idle lo stream si
         scarta subito, il microfono non resta acceso in attesa. */
      if (destroyed || gen !== voiceGen ||
          (voiceState !== 'requesting' && voiceState !== 'connecting')) {
        stopVoiceTracks(stream);
        throw new Error('cancelled');
      }
      voiceStream = stream;
      voiceStream.getAudioTracks().forEach(function (t) {
        t.enabled = !voiceMuted;
        t.onended = function () {
          if (voiceStream === stream && voiceState !== 'idle')
            endVoice(true, 'Microfono scollegato: chiamata chiusa.');
        };
      });
      return stream;
    });
  }
  function armVoiceTimer(ms, fn) {
    clearVoiceTimer();
    var gen = voiceGen;
    voiceTimer = setTimeout(function () {
      voiceTimer = null;
      if (!destroyed && gen === voiceGen) fn();
    }, ms);
  }
  function attachVoiceCall(call) {
    voiceCall = call;
    call.on('stream', function (remoteStream) {
      if (destroyed || voiceCall !== call) return;
      clearVoiceTimer();
      voiceState = 'active';
      voiceStatus = 'In chiamata con ' + oppName + '.';
      voiceAudio.srcObject = remoteStream;
      var playPromise = null;
      try { playPromise = voiceAudio.play(); } catch (e) {}
      if (playPromise && playPromise.catch) playPromise.catch(function () {
        if (voiceCall === call && voiceState === 'active') {
          voiceAudioBlocked = true;
          voiceStatus = 'Chiamata attiva: premi “Attiva audio” per sentire ' + oppName + '.';
          draw();
        }
      });
      announce('Chiamata vocale attiva con ' + oppName + '.');
      draw();
    });
    call.on('close', function () {
      if (destroyed || voiceCall !== call) return;
      endVoice(false, voiceState === 'active'
        ? 'Chiamata terminata.' : 'Chiamata vocale chiusa prima di partire.');
    });
    call.on('error', function () {
      if (destroyed || voiceCall !== call) return;
      endVoice(false, 'Chiamata vocale non riuscita: la rete blocca l’audio WebRTC. La partita continua.');
    });
  }
  function startHostVoiceCall(remotePeerId) {
    if (!isHost || destroyed || voiceState === 'idle') return;
    if (!voicePeerReady() || !voiceStream || !validPeerId(remotePeerId)) {
      endVoice(true, 'Chiamata vocale non avviabile: manca la connessione WebRTC diretta.');
      return;
    }
    voiceState = 'connecting';
    voiceStatus = 'Collego la voce con ' + oppName + '…';
    var call = null;
    try {
      call = peer.call(remotePeerId, voiceStream, {
        metadata: { voice: true, code: code, guestId: myGuestId }
      });
    } catch (e) { call = null; }
    if (!call) {
      endVoice(true, 'Chiamata vocale non avviata: riprova tra qualche secondo.');
      return;
    }
    attachVoiceCall(call);
    armVoiceTimer(20000, function () {
      if (voiceState === 'connecting')
        endVoice(true, 'Voce non collegata entro 20 secondi: rete o browser dell’amico bloccano l’audio. La partita continua.');
    });
    draw();
  }
  function requestVoice() {
    if (voiceState !== 'idle' || destroyed) return;
    if (!oppGuestId || !connAlive()) {
      voiceStatus = 'Aspetta che l’amico entri in stanza, poi potrete parlare.';
      draw(); return;
    }
    if (!voiceSupported()) {
      voiceStatus = 'Questo browser non consente il microfono qui: prova Chrome/Safari aggiornato.';
      draw(); return;
    }
    if (!voicePeerReady()) {
      voiceStatus = 'Voce non pronta: serve la connessione WebRTC diretta, il solo canale di riserva non basta.';
      draw(); return;
    }
    voiceState = 'requesting';
    voiceStatus = 'Attivo il microfono…';
    voiceMuted = false;
    var gen = ++voiceGen;
    draw();
    acquireVoiceMic(gen).then(function () {
      if (destroyed || gen !== voiceGen || voiceState !== 'requesting') return;
      if (!send({ t: 'voice-invite', peerId: peer.id, name: myName })) {
        endVoice(false, 'Invito vocale non inviato: connessione assente.');
        return;
      }
      voiceStatus = 'Chiamata inviata a ' + oppName + ': deve accettare.';
      announce('Chiamata vocale inviata a ' + oppName + '.');
      armVoiceTimer(30000, function () {
        if (voiceState === 'requesting')
          endVoice(true, oppName + ' non ha risposto. Se non vede la chiamata, deve aggiornare/ricaricare l’app.');
      });
      draw();
    }).catch(function (err) {
      if (destroyed || gen !== voiceGen) return;
      if (err && err.message === 'cancelled') return;
      endVoice(false, voiceMicError(err));
    });
  }
  function acceptVoice() {
    if (voiceState !== 'incoming' || destroyed) return;
    if (!voicePeerReady()) {
      send({ t: 'voice-decline', reason: 'webrtc' });
      endVoice(false, 'Voce non pronta: manca la connessione WebRTC diretta.');
      return;
    }
    voiceState = 'connecting';
    voiceStatus = 'Attivo il microfono…';
    voiceMuted = false;
    var gen = ++voiceGen;
    var remotePeerId = voiceRemotePeerId || oppPeerId;
    /* Timer anche durante il prompt microfono: connecting senza
       stream non resta appeso per sempre se il prompt viene
       ignorato. endVoice invalida la generazione: un permesso
       concesso dopo la scadenza viene scartato da acquireVoiceMic. */
    armVoiceTimer(30000, function () {
      if (voiceState === 'connecting' && !voiceStream) {
        send({ t: 'voice-decline', reason: 'timeout' });
        endVoice(false, 'Microfono non attivato entro 30 secondi: chiamata chiusa.');
      }
    });
    draw();
    acquireVoiceMic(gen).then(function () {
      if (destroyed || gen !== voiceGen || voiceState !== 'connecting') return;
      if (!send({ t: 'voice-accept', peerId: peer.id })) {
        endVoice(false, 'Risposta vocale non inviata: connessione assente.');
        return;
      }
      voiceStatus = 'Collego la voce con ' + oppName + '…';
      if (isHost) startHostVoiceCall(remotePeerId);
      else {
        armVoiceTimer(20000, function () {
          if (voiceState === 'connecting')
            endVoice(true, 'Voce non collegata entro 20 secondi: rete o browser bloccano l’audio. La partita continua.');
        });
        draw();
      }
    }).catch(function (err) {
      if (destroyed || gen !== voiceGen) return;
      if (err && err.message === 'cancelled') return;
      send({ t: 'voice-decline', reason: 'mic' });
      endVoice(false, voiceMicError(err));
    });
  }
  function onVoiceInvite(m) {
    var remotePeerId = validPeerId(m.peerId) ? m.peerId : '';
    /* Invito arrivato prima dell'hello (relay/WebRTC in ordine
       diverso): senza oppGuestId la validazione metadata della
       MediaConnection rifiuterebbe la chiamata. srcId e' timbrato
       dal mittente e gia' filtrato dal trasporto; si accetta solo
       il formato guestId noto e solo se mancava. */
    if (!oppGuestId && typeof m.srcId === 'string' &&
        /^[A-Za-z0-9-]{8,64}$/.test(m.srcId)) {
      oppGuestId = m.srcId;
      if (m.name) oppName = cleanFriendName(m.name, 'Amico');
    }
    /* Inviti simultanei, lato host: il mio invito e' quello canonico
       (il guest lo auto-accetta). Un decline 'busy' qui ucciderebbe
       quell'auto-accept quando arriva dopo; ignora l'invito guest
       e aspetta il suo voice-accept. Idem in connecting (duplicato
       o incrocio): mai busy contro una chiamata gia' in partenza. */
    if ((isHost && voiceState === 'requesting') ||
        voiceState === 'connecting') return;
    /* Inviti simultanei: ho già consentito premendo Chiama. Se sono
       guest accetto l'invito dell'host e l'host crea la chiamata;
       se sono host, il mio invito resta quello valido. */
    if (voiceState === 'requesting' && !isHost && voiceStream) {
      clearVoiceTimer();
      voiceRemotePeerId = remotePeerId;
      voiceState = 'connecting';
      voiceStatus = 'Collego la voce con ' + oppName + '…';
      send({ t: 'voice-accept', peerId: peer && peer.id });
      armVoiceTimer(20000, function () {
        if (voiceState === 'connecting')
          endVoice(true, 'Voce non collegata entro 20 secondi. La partita continua.');
      });
      draw();
      return;
    }
    if (voiceState !== 'idle' &&
        !(voiceState === 'requesting' && !isHost)) {
      send({ t: 'voice-decline', reason: 'busy' });
      return;
    }
    /* Guest stava ancora chiedendo il permesso microfono: l'invito
       dell'host diventa una normale chiamata in arrivo da accettare.
       Invalida l'acquisizione pendente (voiceGen++): quando il
       prompt si risolve, lo stream viene scartato invece di
       lasciare il microfono acceso prima dell'accettazione. */
    if (voiceState === 'requesting') { voiceGen++; stopVoiceTracks(); }
    voiceState = 'incoming';
    voiceRemotePeerId = remotePeerId;
    voiceStatus = oppName + ' vuole parlare a voce.';
    announce(oppName + ' vuole parlare a voce. Puoi accettare o rifiutare.');
    toast('🎙️ ' + oppName + ' vuole parlare a voce', 6000);
    feedback('move');
    armVoiceTimer(30000, function () {
      if (voiceState === 'incoming') {
        send({ t: 'voice-decline', reason: 'timeout' });
        endVoice(false, 'Chiamata di ' + oppName + ' persa.');
      }
    });
    draw();
  }
  function onVoiceAccept(m) {
    if (voiceState !== 'requesting') return;
    clearVoiceTimer();
    voiceRemotePeerId = validPeerId(m.peerId) ? m.peerId : oppPeerId;
    voiceState = 'connecting';
    voiceStatus = oppName + ' ha accettato: collego la voce…';
    if (isHost) startHostVoiceCall(voiceRemotePeerId);
    else {
      armVoiceTimer(20000, function () {
        if (voiceState === 'connecting')
          endVoice(true, 'Voce non collegata entro 20 secondi. La partita continua.');
      });
      draw();
    }
  }
  function toggleVoiceMute() {
    if (!voiceStream || (voiceState !== 'active' && voiceState !== 'connecting')) return;
    voiceMuted = !voiceMuted;
    voiceStream.getAudioTracks().forEach(function (t) { t.enabled = !voiceMuted; });
    voiceStatus = voiceMuted ? 'Microfono spento.' : 'Microfono attivo.';
    draw();
  }
  function voiceCardHtml() {
    var title = '🎙️ Voce live';
    var body = '', buttons = '';
    if (voiceState === 'incoming') {
      body = '<strong>' + esc(oppName) + ' vuole parlare a voce.</strong>' +
        '<div class="muted small">Il microfono si attiva solo se accetti. Nessuna registrazione.</div>';
      buttons = '<button class="btn primary" id="live-voice-accept">Accetta</button>' +
        '<button class="btn" id="live-voice-decline">Rifiuta</button>';
    } else if (voiceState === 'requesting') {
      body = esc(voiceStatus || ('Chiamata inviata a ' + oppName + '…'));
      buttons = '<button class="btn danger" id="live-voice-cancel">Annulla chiamata</button>';
    } else if (voiceState === 'connecting') {
      body = esc(voiceStatus || 'Collego la voce…');
      buttons = '<button class="btn" id="live-voice-mute"' +
        (voiceStream ? '' : ' disabled') + '>' +
        (voiceMuted ? '🎙️ Riattiva microfono' : '🔇 Silenzia') + '</button>' +
        '<button class="btn danger" id="live-voice-end">Chiudi</button>';
    } else if (voiceState === 'active') {
      body = '<strong>In chiamata con ' + esc(oppName) + '</strong>' +
        '<div class="muted small">' + esc(voiceStatus || 'Microfono attivo.') + '</div>';
      buttons = (voiceAudioBlocked
          ? '<button class="btn primary" id="live-voice-audio">🔊 Attiva audio</button>' : '') +
        '<button class="btn" id="live-voice-mute">' +
        (voiceMuted ? '🎙️ Riattiva microfono' : '🔇 Silenzia') + '</button>' +
        '<button class="btn danger" id="live-voice-end">Chiudi chiamata</button>';
    } else {
      var ready = !!(oppGuestId && connAlive() && voiceSupported() && voicePeerReady());
      var hint = !oppGuestId
        ? 'Disponibile appena l’amico entra in stanza.'
        : !voiceSupported()
          ? 'Microfono/WebRTC non disponibile in questo browser.'
          : !voicePeerReady()
            ? 'In attesa della connessione WebRTC diretta: il canale di riserva da solo non trasporta la voce.'
            : 'Parlate mentre giocate. Il microfono parte solo dopo invito e accettazione; nessuna registrazione.';
      body = '<div class="muted small">' + esc(voiceStatus || hint) + '</div>';
      buttons = '<button class="btn primary" id="live-voice-call"' +
        (ready ? '' : ' disabled') + '>🎙️ Chiama a voce</button>';
    }
    /* Niente aria-live sul contenitore ricostruito a ogni draw:
       gli annunci voce passano gia' da announce(). */
    return '<div class="card voice-card">' +
      '<div class="voice-head"><strong>' + title + '</strong>' +
      (voiceState === 'active' ? '<span class="voice-live">● LIVE</span>' : '') + '</div>' +
      '<div class="voice-body">' + body + '</div>' +
      '<div class="voice-actions">' + buttons + '</div></div>';
  }
  /* Rate limit separati per bucket. Anche i critici hanno un tetto
     anti-flood generoso per la partita normale: state/hello/
     sync-request max 5 in 5 s (sync iniziale e riconnessioni ci
     stanno), ping/pong coalescati a 1/s (heartbeat legittimo 5 s),
     move/ack/sync-ok max 30 in 5 s: mosse legittime alternate e
     retry (2/5/10s) non ci arrivano mai, un flood sì. */
  function rateOk(bucketName) {
    var n = now();
    var conf = {
      chat: { list: chatMsgTimes, windowMs: 5000, max: 20 },
      ctrl: { list: ctrlMsgTimes, windowMs: 5000, max: 30 },
      crit: { list: critMsgTimes, windowMs: 5000, max: 5 },
      move: { list: moveMsgTimes, windowMs: 5000, max: 30 },
      ping: { list: pingMsgTimes, windowMs: 1000, max: 1 },
      pong: { list: pongMsgTimes, windowMs: 1000, max: 1 }
    }[bucketName] || { list: ctrlMsgTimes, windowMs: 5000, max: 30 };
    var bucket = conf.list.filter(function (t) { return n - t < conf.windowMs; });
    if (bucketName === 'chat') chatMsgTimes = bucket;
    else if (bucketName === 'crit') critMsgTimes = bucket;
    else if (bucketName === 'move') moveMsgTimes = bucket;
    else if (bucketName === 'ping') pingMsgTimes = bucket;
    else if (bucketName === 'pong') pongMsgTimes = bucket;
    else ctrlMsgTimes = bucket;
    if (bucket.length >= conf.max) return false;
    bucket.push(n);
    return true;
  }
  /* Cap dimensione: uno state legittimo (600 mosse) sta in ~5 KB;
     oltre 16 KB serializzati e' flood/corruzione, si scarta. */
  function liveMsgTooBig(m) {
    try { return JSON.stringify(m).length > 16384; }
    catch (e) { return true; }
  }
  function webrtcAlive() { return !!(conn && conn.open); }
  /* Relay vivo = abbiamo ricevuto qualcosa dall'avversario via ntfy
     di recente (ping relay ogni 15s, soglia 45s). */
  function relayAlive() {
    return !!(relayES && lastRelaySeenAt && now() - lastRelaySeenAt < 45000);
  }
  /* "Connesso" per tutta la UI = almeno un trasporto consegna. */
  function connAlive() { return webrtcAlive() || relayAlive(); }
  function relayOnly() { return !webrtcAlive() && relayAlive(); }
  function stampMsg(obj, destOverride) {
    var m = {};
    Object.keys(obj).forEach(function (k) { m[k] = obj[k]; });
    if (!m.mid) m.mid = myGuestId + ':' + (++midCounter) + ':' + now().toString(36);
    m.srcId = myGuestId;
    var dest = destOverride || (isHost ? oppGuestId : 'host');
    if (dest) m.destId = dest;
    return m;
  }
  function seenMid(mid) {
    if (!mid) return false;
    /* mid non valido/oltre 128 char: scarta il messaggio (true =
       gia' visto), non memorizzare stringhe enormi nel dedupe. */
    if (typeof mid !== 'string' || mid.length > 128) return true;
    if (seenMidSet[mid]) return true;
    seenMidSet[mid] = 1;
    seenMids.push(mid);
    if (seenMids.length > 500) {
      seenMids.splice(0, seenMids.length - 500).forEach(function (x) {
        delete seenMidSet[x];
      });
    }
    return false;
  }
  function relayTopic(dir) {
    return 'scacchi-coach-' + String(code).toLowerCase() + '-' + dir;
  }
  function relaySendRaw(m, onFail) {
    /* onFail opzionale (solo chat): il POST relay e' async, senza
       questo un fallimento restava invisibile e il messaggio
       sembrava inviato. Altri messaggi: retry/sync li coprono. */
    var failOnce = function () {
      relayErrors++;
      if (onFail) { var f = onFail; onFail = null; try { f(); } catch (e) {} }
    };
    if (!code || typeof fetch !== 'function') {
      if (onFail) { try { onFail(); } catch (e) {} }
      return false;
    }
    var topic = relayTopic(isHost ? 'h2g' : 'g2h');
    try {
      fetch('https://ntfy.sh/' + topic, {
        method: 'POST', body: JSON.stringify(m), keepalive: true
      }).then(function (r) {
        if (r && !r.ok) failOnce();
      }).catch(failOnce);
      return true;
    } catch (e) { failOnce(); return false; }
  }
  function sendTo(c, obj, destOverride) {
    /* Relay SOLO fallback: se la DataConnection mirata e' aperta e
       consegna, niente copia sul relay pubblico ntfy (mosse/chat non
       devono passarci quando WebRTC funziona). c===null e' il
       percorso relay esplicito (hello di riaggancio, state a guest
       relay-only): li' il relay e' il canale scelto. */
    var m = stampMsg(obj, destOverride);
    var ok = false;
    if (c && c.open) { try { c.send(m); ok = true; } catch (e) {} }
    if (!ok && relaySendRaw(m)) ok = true;
    return ok;
  }
  /* send(obj, opts): opts.relay===false = solo WebRTC (ping 5s),
     opts.webrtc===false = solo relay esplicito (ping relay 15s per
     tenere vivo il rilevamento fallback, room-full mirato, pong a
     ping relay), opts.dest = destId esplicito. Default: WebRTC se
     la DataConnection e' aperta e consegna, relay solo fallback. */
  function send(obj, opts) {
    opts = opts || {};
    var m = stampMsg(obj, opts.dest);
    var ok = false;
    if (opts.webrtc !== false && conn && conn.open) {
      try { conn.send(m); ok = true; } catch (e) {}
    }
    if (!ok && opts.relay !== false &&
        relaySendRaw(m, opts.onRelayFail)) ok = true;
    return ok;
  }
  function startRelay() {
    if (!code || relayCode === code && relayES) return;
    stopRelay();
    if (typeof EventSource !== 'function') return;
    relayCode = code;
    var topic = relayTopic(isHost ? 'g2h' : 'h2g');
    try { relayES = new EventSource('https://ntfy.sh/' + topic + '/sse'); }
    catch (e) { relayES = null; return; }
    relayES.onmessage = function (ev) {
      if (destroyed || relayCode !== code) return;
      var outer;
      try { outer = JSON.parse(ev.data); } catch (e) { return; }
      if (!outer || outer.event !== 'message' || typeof outer.message !== 'string') return;
      var m;
      try { m = JSON.parse(outer.message); } catch (e) { return; }
      onRelayData(m);
    };
    relayES.onerror = function () {
      /* EventSource si ricollega da solo; contiamo solo per status. */
      relayErrors++;
    };
    startHeartbeat();
    /* Guest: hello sul relay finché l'host non risponde (e dopo ogni
       caduta): è così che la partita parte anche senza WebRTC. */
    if (relayHelloTimer) clearInterval(relayHelloTimer);
    relayHelloTimer = setInterval(function () {
      if (destroyed || !code) return;
      if (!isHost && !relayAlive() && !roomFull) sendHello(null);
      if (isHost && everConnected && !relayAlive() && !webrtcAlive()) {
        /* Host: un hello/state periodico riaggancia il guest rientrato. */
        sendHello(null);
      }
    }, 10000); /* 10s: gentile coi rate limit del relay pubblico */
    if (relayPingTimer) clearInterval(relayPingTimer);
    relayPingTimer = setInterval(function () {
      if (destroyed || !code || !everConnected) return;
      send({ t: 'ping', ts: now(), ply: plyOf(), hash: myHash(), gid: gid },
        { webrtc: false });
    }, 15000);
  }
  function stopRelay() {
    if (relayES) { try { relayES.close(); } catch (e) {} relayES = null; }
    if (relayHelloTimer) { clearInterval(relayHelloTimer); relayHelloTimer = null; }
    if (relayPingTimer) { clearInterval(relayPingTimer); relayPingTimer = null; }
    relayCode = '';
  }
  function onRelayData(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (liveMsgTooBig(m)) return;
    if (m.srcId && m.srcId === myGuestId) return; /* eco proprio */
    if (seenMid(m.mid)) return; /* già arrivato via WebRTC */
    if (isHost) {
      /* Broadcast g2h: parla solo il guest accettato; un hello di un
         altro guest è un candidato (o terzo incomodo -> room-full). */
      if (m.t === 'hello') { acceptRelayHello(m); return; }
      if (!oppGuestId || m.srcId !== oppGuestId) return;
      if (m.destId && m.destId !== 'host' && m.destId !== myGuestId) return;
    } else {
      /* Broadcast h2g: ignora messaggi per un altro guest; il
         room-full mirato a me invece va processato. */
      if (m.destId && m.destId !== myGuestId) return;
      if (oppGuestId) {
        /* Come l'host: parla solo l'avversario noto. Chi conosce il
           codice stanza non puo' iniettare mosse/chat fingendosi lui. */
        if (m.srcId !== oppGuestId) return;
      } else if (!((m.t === 'hello' || m.t === 'voice-invite' ||
                    m.t === 'room-full') &&
                   /* room-full/voice-invite pre-hello SOLO se mirati a
                      me: senza destId chiunque conosca il codice
                      stanza poteva buttarmi fuori o farmi squillare.
                      L'invito legittimo e' sempre mirato: stampMsg
                      mette destId=oppGuestId e requestVoice richiede
                      oppGuestId noto. L'hello host puo' invece non
                      avere destId (host che non mi conosce ancora). */
                   (m.t === 'hello' || m.destId === myGuestId) &&
                   typeof m.srcId === 'string' &&
                   /^[A-Za-z0-9-]{8,64}$/.test(m.srcId))) {
        /* Prima dell'hello host: solo presentazione/invito vocale
           (e room-full mirato a me, altrimenti resterei appeso in
           una stanza occupata) con srcId presente e ben formato. */
        return;
      }
    }
    lastRelaySeenAt = now();
    relayEverSeen = true;
    onData(m, null, 'relay');
  }
  function acceptRelayHello(m) {
    if (!rateOk('crit')) return; /* hello relay: stesso tetto anti-flood */
    /* Stesso formato guestId del resto del protocollo (guestIdForRoom,
       srcId pre-hello): niente id con caratteri arbitrari che poi
       finiscono in destId/mid. */
    var guestId = (typeof m.guestId === 'string' &&
      /^[A-Za-z0-9-]{8,64}$/.test(m.guestId)) ? m.guestId : '';
    if (!guestId) return;
    var sameGuest = oppGuestId && guestId === oppGuestId;
    var oppLive = connAlive() && lastSeenAt && now() - lastSeenAt < 20000;
    if (oppGuestId && !sameGuest && oppLive) {
      /* Terzo incomodo via relay: room-full mirato al suo guestId,
         il guest legittimo lo ignora (destId diverso). */
      send({ t: 'room-full' }, { webrtc: false, dest: guestId });
      return;
    }
    lastRelaySeenAt = now();
    relayEverSeen = true;
    oppGuestId = guestId;
    sendHello(null);
    onHello(m, null);
  }
  function connStatusText() {
    if (pendingMove) {
      return connAlive()
        ? 'Mossa inviata, attendo conferma dell’amico…' +
          (relayOnly() ? ' (canale di riserva)' : '')
        : 'Mossa in coda: la invio appena la connessione torna.';
    }
    if (connState === 'connected' && relayOnly())
      return 'Connesso con ' + oppName + ' (canale di riserva) ✓';
    if (statusMsg) return statusMsg;
    if (connState === 'connected' && connAlive()) return 'Connesso con ' + oppName + ' ✓';
    if (connState === 'connecting') return isHost ? 'Creo la stanza…' : 'Mi collego alla stanza ' + code + '…';
    if (connState === 'reconnecting') return 'Connessione caduta: mi ricollego…';
    if (connState === 'failed') return 'Connessione non riuscita: premi Riprova o usa la modalità link.';
    if (connState === 'offline') return 'Non connesso.';
    return code ? 'In attesa dell’amico…' : '';
  }
  function announceConnDown() {
    if (connDownAnnounced || destroyed || !everConnected) return;
    connDownAnnounced = true;
    announce('Connessione caduta: mi ricollego…');
  }
  function announceConnUp() {
    if (!connDownAnnounced || destroyed) return;
    connDownAnnounced = false;
    announce('Connessione ripristinata.');
  }
  function updateConnUI() {
    var el = $('#live-conn', root);
    if (el) el.textContent = connStatusText();
    var rb = $('#live-reconnect', root);
    if (rb) rb.hidden = connAlive() && connState === 'connected';
  }
  function setStatus(msg, redraw) {
    statusMsg = msg || '';
    if (redraw) draw(); else updateConnUI();
  }
  function persistName() {
    try { localStorage.setItem('scacchi-coach-live-name', myName); } catch (e) {}
  }
  function setLiveHash() {
    if (!code) return;
    window.__ccLiveCode = code;
    try { history.replaceState(null, '', location.href.split('#')[0] + '#live=' + code); } catch (e) {}
  }
  /* ---------- mossa pendente: ack / retry / coda ---------- */
  function clearPending() {
    if (pendingMove && pendingMove.timer) clearTimeout(pendingMove.timer);
    pendingMove = null;
  }
  function schedulePendingRetry() {
    if (!pendingMove || destroyed) return;
    if (pendingMove.timer) clearTimeout(pendingMove.timer);
    var delays = [2000, 5000, 10000, 15000];
    var d = delays[Math.min(Math.max(pendingMove.attempts - 1, 0), delays.length - 1)];
    pendingMove.timer = setTimeout(function () {
      if (destroyed || !pendingMove) return;
      transmitPending(true);
    }, d);
  }
  function transmitPending(isRetry) {
    if (!pendingMove || destroyed) return;
    var sent = send({ t: 'move', ply: pendingMove.ply, uci: pendingMove.uci,
      fen: pendingMove.fen, gid: gid, clocks: pendingMove.clocks,
      turnStartedAt: pendingMove.turnStartedAt });
    if (sent) {
      pendingMove.attempts++;
      if (isRetry && pendingMove.attempts >= 3) {
        /* Ack mai arrivato: manda lo stato completo, chi è indietro
           si allinea e conferma con sync-ok/ack. */
        sendState();
        requestSync('pending-retry');
      }
      setStatus('', false);
    } else {
      setStatus('', false); /* testo derivato: mossa in coda */
      if (connState === 'connected') markDisconnected('send-failed');
    }
    schedulePendingRetry();
    updateConnUI();
  }
  function queuePendingMove(uci) {
    clearPending();
    pendingMove = { ply: plyOf(), uci: uci, fen: chess.fen(),
      clocks: { w: clocks.w, b: clocks.b }, turnStartedAt: turnStartedAt,
      attempts: 0, timer: null };
    transmitPending(false);
  }
  /* ---------- sync bidirezionale ---------- */
  function stateMsg() {
    var list = movesUci();
    return { t: 'state', ply: list.length, hash: hashMoves(list), gid: gid,
      moves: list, fen: chess.fen(),
      hostColor: isHost ? myColor : (myColor === 'w' ? 'b' : 'w'),
      names: isHost ? { host: myName, guest: oppName } : { host: oppName, guest: myName },
      clocks: clocks, turnStartedAt: turnStartedAt, over: over,
      resultText: resultText, resultCode: resultCode, offerBy: offerBy };
  }
  /* Coalescing: stessa risposta sync (stesso tipo/ply/hash/gid, stessa
     destinazione) entro 600ms = duplicato, non rinviarla (anti
     amplificazione da sync-request/state ripetuti). Chi aspetta
     riprova a 3s, quindi una risposta persa si recupera comunque. */
  function syncRespCoalesced(kind, toConn, extra) {
    var key = kind + '|' + gid + '|' + plyOf() + '|' + myHash() + '|' + (extra || '');
    var n = now();
    if (lastSyncSent.key === key && lastSyncSent.to === toConn &&
        n - lastSyncSent.at < 600) return true;
    lastSyncSent = { key: key, at: n, to: toConn };
    return false;
  }
  function sendState(toConn) {
    if (syncRespCoalesced('state', toConn,
        (over ? resultCode : '') + '|' + (offerBy || ''))) return true;
    lastStateSentAt = now();
    var okState = toConn ? sendTo(toConn, stateMsg()) : send(stateMsg());
    if (!okState) lastSyncSent.at = 0; /* invio fallito: retry libero */
    return okState;
  }
  function sendSyncOk(toConn) {
    if (syncRespCoalesced('sync-ok', toConn, '')) return true;
    var list = movesUci();
    var msg = { t: 'sync-ok', ply: list.length, hash: hashMoves(list), gid: gid,
      lastUci: list.length ? list[list.length - 1] : null };
    var okSync = toConn ? sendTo(toConn, msg) : send(msg);
    if (!okSync) lastSyncSent.at = 0;
    return okSync;
  }
  function requestSync(reason) {
    if (destroyed || !code) return;
    awaitingSync = true;
    send({ t: 'sync-request', ply: plyOf(), hash: myHash(), gid: gid,
      pendingPly: pendingMove ? pendingMove.ply : null, reason: reason || '' });
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      if (destroyed || !awaitingSync) return;
      if (connAlive()) requestSync('retry');
      else scheduleReconnect(500);
    }, 3000);
  }
  function clearAwaitingSync() {
    awaitingSync = false;
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  }
  function validateStateMoves(m) {
    if (!Array.isArray(m.moves) || m.moves.length > 600) return null;
    var c = newChess();
    for (var i = 0; i < m.moves.length; i++) {
      var u = m.moves[i];
      if (typeof u !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) return null;
      try { applyUci(c, u); } catch (e) { return null; }
    }
    return c;
  }
  function isPrefix(shorter, longer) {
    if (shorter.length > longer.length) return false;
    for (var i = 0; i < shorter.length; i++) if (shorter[i] !== longer[i]) return false;
    return true;
  }
  function applyState(m) {
    /* Stato di una partita precedente (pre-rivincita) ritardato dal relay:
       non deve resuscitare. Eccezione: sync iniziale senza mosse locali. */
    if (m.gid && gid && m.gid !== gid && plyOf() > 0 && everConnected) return;
    var c = validateStateMoves(m);
    if (!c) { requestSync('bad-state'); return; }
    var theirPly = m.moves.length, myPly = plyOf(), mine = movesUci();
    var sameHash = hashMoves(m.moves) === hashMoves(mine);
    if (theirPly < myPly && !m.over) {
      /* L'altro è indietro: se ho una mossa non ackata la ritrasmetto,
         altrimenti gli mando il mio stato (con throttle anti-loop). */
      clearAwaitingSync();
      if (pendingMove && pendingMove.ply === myPly) transmitPending(true);
      else if (now() - lastStateSentAt > 2000) sendState();
      return;
    }
    if (theirPly === myPly && sameHash && !m.over) {
      clearAwaitingSync();
      if (pendingMove && m.moves[pendingMove.ply - 1] === pendingMove.uci) {
        clearPending(); setStatus('', false);
      }
      sendSyncOk();
      return;
    }
    /* Stato più avanti o divergente: accetto se viene dall'host
       (autorevole), se estende esattamente la mia storia, o se
       stavo aspettando la sync iniziale/riconnessione. */
    var fromHost = !isHost;
    var extendsMine = isPrefix(mine, m.moves);
    if (!fromHost && !extendsMine && !awaitingSync && theirPly <= myPly && !m.over) {
      sendState(); /* host autorevole: rimando il mio stato */
      return;
    }
    var hadPending = pendingMove;
    var wasOver = over;
    chess = c;
    if (m.gid && typeof m.gid === 'string') gid = m.gid.slice(0, 64);
    if (m.hostColor === 'w' || m.hostColor === 'b')
      myColor = isHost ? m.hostColor : (m.hostColor === 'w' ? 'b' : 'w');
    if (m.names) oppName = cleanFriendName(isHost ? m.names.guest : m.names.host, 'Amico');
    var cc = clampClocks(m.clocks); if (cc) clocks = cc;
    turnStartedAt = clampTurnStarted(m.turnStartedAt);
    /* m.over: clocks arrivano gia' congelati dal mittente (endGame),
       niente seconda deduzione da turnStartedAt. */
    over = !!m.over; resultText = String(m.resultText || '').slice(0, 120);
    if (m.resultCode === '1-0' || m.resultCode === '0-1' || m.resultCode === '1/2-1/2')
      resultCode = m.resultCode;
    offerBy = (!over && (m.offerBy === 'w' || m.offerBy === 'b')) ? m.offerBy : null;
    clearAwaitingSync();
    if (hadPending) {
      if (m.moves[hadPending.ply - 1] === hadPending.uci) clearPending();
      else if (theirPly >= hadPending.ply || over) {
        clearPending();
        toast('La tua mossa non è stata accettata: posizione risincronizzata con l’amico.');
      } else transmitPending(true);
    }
    if (over) { liveGameActive = false; saveLiveHistory(); }
    if (!wasOver && over && resultText) announce(resultText);
    setStatus('', false);
    sendSyncOk();
    draw();
    applyPendingRematch();
  }
  function handleSyncRequest(m, fromConn) {
    var theirPly = Number(m.ply), myPly = plyOf();
    if (!isFinite(theirPly)) { sendState(fromConn); return; }
    if (m.needState || theirPly < myPly) { sendState(fromConn); return; }
    if (theirPly === myPly) {
      if (m.hash === myHash()) sendSyncOk(fromConn);
      else sendState(fromConn); /* divergenza: host vince, guest rimanda e riceve */
      return;
    }
    /* L'altro è più avanti: chiedo il suo stato. */
    sendTo(fromConn, { t: 'sync-request', ply: myPly, hash: myHash(), gid: gid,
      needState: true, reason: 'behind' });
    awaitingSync = true;
  }
  function checkPlyHash(theirPly, theirHash) {
    if (!isFinite(theirPly) || destroyed) return;
    if (now() - lastSyncCheckAt < 4000) return;
    var myPly = plyOf();
    if (theirPly === myPly && theirHash === myHash()) {
      if (pendingMove && theirPly >= pendingMove.ply) {
        clearPending(); updateConnUI(); applyPendingRematch();
      }
      clearAwaitingSync();
      return;
    }
    lastSyncCheckAt = now();
    if (theirPly < myPly) {
      if (pendingMove) transmitPending(true);
      else if (now() - lastStateSentAt > 2000) sendState();
    } else requestSync('ply-hash');
  }
  /* ---------- heartbeat / reconnect ---------- */
  function pingNow() {
    /* Ping WebRTC ogni 5s; il relay ha il suo ping ogni 15s
       (limiti ntfy: niente POST a raffica). */
    if (!webrtcAlive()) return;
    send({ t: 'ping', ts: now(), ply: plyOf(), hash: myHash(), gid: gid },
      { relay: false });
  }
  function startHeartbeat() {
    if (heartbeatTimer) return;
    heartbeatTimer = setInterval(function () {
      if (destroyed) { clearInterval(heartbeatTimer); heartbeatTimer = null; return; }
      if (!connAlive()) return;
      /* Timeout: 12s se WebRTC è il canale vivo, 45s se resta solo
         il relay (ping 15s). Se il relay ha parlato di recente la
         connessione è viva anche con WebRTC morto. */
      var limit = webrtcAlive() ? 12000 : 45000;
      if (everConnected && lastSeenAt && now() - lastSeenAt > limit &&
          !relayAlive()) {
        markDisconnected('heartbeat-timeout');
        return;
      }
      pingNow();
    }, 5000);
  }
  function markDisconnected(reason) {
    var old = conn;
    conn = null;
    if (old) { try { old.close(); } catch (e) {} }
    if (destroyed || !code) return;
    if (relayAlive()) {
      /* WebRTC morto ma relay vivo: partita continua sul canale di
         riserva, WebRTC si ritenta in background senza disturbare. */
      connState = 'connected';
      statusMsg = '';
      draw();
      scheduleReconnect(4000);
      return;
    }
    connState = everConnected ? 'reconnecting' : 'offline';
    statusMsg = reason === 'heartbeat-timeout'
      ? 'Connessione persa (nessuna risposta da 12s): mi ricollego…'
      : 'Connessione caduta: mi ricollego…';
    announceConnDown();
    draw();
    scheduleReconnect(600);
  }
  function scheduleReconnect(delay) {
    if (destroyed || !code || reconnectTimer || roomFull) return;
    reconnectTimer = setTimeout(function () {
      reconnectTimer = null;
      reconnectNow(false);
    }, delay == null ? 1000 : delay);
  }
  function reconnectNow(manual) {
    if (destroyed || !code) return;
    startRelay();
    if (webrtcAlive()) { pingNow(); requestSync('manual'); updateConnUI(); return; }
    if (relayAlive() && !manual) { requestSync('relay'); updateConnUI(); return; }
    if (manual) {
      roomFull = false;
      reconnectAttempts = 0; connectAttempts = 0; joinAttempts = 0;
      if (!relayAlive()) sendHello(null); /* ripresentati anche sul relay */
      if (conn && !conn.open) { /* tentativo appeso: chiudilo e riparti */
        var stale = conn; conn = null;
        try { stale.close(); } catch (e) {}
      }
    }
    if (!relayAlive()) {
      connState = everConnected ? 'reconnecting' : 'connecting';
      statusMsg = '';
      draw();
    }
    if (!peerAvailable()) {
      if (!relayAlive()) {
        connState = 'connecting';
        statusMsg = 'WebRTC non disponibile: provo il canale di riserva…';
        draw();
      }
      return;
    }
    if (!peer || peer.destroyed) { createPeer(); return; }
    if (!peerOpen || peer.disconnected) {
      try { peer.reconnect(); } catch (e) {}
      armPeerTimeout();
      return;
    }
    if (!isHost) connectToHost();
    else if (!relayAlive())
      setStatus('In attesa che l’amico si ricolleghi… (codice ' + code + ')', false);
  }
  function armPeerTimeout() {
    if (peerTimeoutTimer) clearTimeout(peerTimeoutTimer);
    var gen = peerGen;
    peerTimeoutTimer = setTimeout(function () {
      if (destroyed || gen !== peerGen || peerOpen) return;
      /* Broker PeerJS non risponde da 15s: ricrea il peer da zero.
         Se il relay consegna, niente fallimento: si gioca di riserva. */
      connectAttempts++;
      if (!relayAlive()) statusMsg = 'Il servizio di connessione non risponde (tentativo ' +
        connectAttempts + '/3): riprovo…';
      if (voiceState !== 'idle')
        endVoice(false, 'Chiamata vocale chiusa per riconnessione.', false);
      try { if (peer) peer.destroy(); } catch (e) {}
      peer = null; peerOpen = false;
      if (relayAlive()) { connState = 'connected'; statusMsg = ''; draw(); return; }
      if (connectAttempts >= 3) {
        connState = 'failed'; lobbyBusy = false;
        statusMsg = 'Connessione al servizio live non riuscita dopo 3 tentativi. ' +
          'Controlla la rete e premi Riprova, oppure usa la modalità link.';
        draw();
        return;
      }
      draw();
      scheduleReconnect(1200);
    }, 15000);
  }
  function armConnTimeout(c) {
    if (connTimeoutTimer) clearTimeout(connTimeoutTimer);
    connTimeoutTimer = setTimeout(function () {
      if (destroyed || conn !== c || c.open) return;
      /* Guest: "Mi collego…" da 15s senza open = ICE/broker bloccato.
         Chiudi e ritenta, max 3 tentativi automatici, poi onesto. */
      connectAttempts++;
      try { c.close(); } catch (e) {}
      if (conn === c) conn = null;
      if (relayAlive()) {
        /* WebRTC bloccato ma relay vivo: connesso di riserva. */
        connState = 'connected'; statusMsg = ''; lobbyBusy = false;
        draw();
        return;
      }
      if (connectAttempts >= 3) {
        connState = 'failed'; lobbyBusy = false;
        var ice = iceStateOf(c);
        statusMsg = 'Collegamento all’amico non riuscito dopo 3 tentativi' +
          (ice ? ' (stato rete: ' + ice + ')' : '') +
          '. Uno dei due è su una rete che blocca WebRTC: premi Riprova, ' +
          'cambia rete (Wi-Fi/dati) o usa la modalità link.';
        draw();
        return;
      }
      connState = 'reconnecting';
      statusMsg = 'Collegamento lento (tentativo ' + connectAttempts + '/3): riprovo…';
      draw();
      scheduleReconnect(1000);
    }, 15000);
  }
  function iceStateOf(c) {
    try {
      var pc = c && c.peerConnection;
      return pc ? String(pc.iceConnectionState || pc.connectionState || '') : '';
    } catch (e) { return ''; }
  }
  function onVisibleOrOnline() {
    if (destroyed || !code) return;
    /* Tab in background: i timer sono stati strozzati, dai una
       finestra di grazia prima di dichiarare timeout. */
    if (connAlive()) {
      lastSeenAt = Math.max(lastSeenAt, now() - 6000);
      pingNow();
      requestSync('visible');
    } else scheduleReconnect(300);
  }
  function visHandler() { if (document.visibilityState === 'visible') onVisibleOrOnline(); }
  function onlineHandler() { onVisibleOrOnline(); }
  document.addEventListener('visibilitychange', visHandler);
  window.addEventListener('online', onlineHandler);
  function cleanup() {
    /* Avvisa l'altro PRIMA del teardown (conn/relay chiudono sotto):
       senza, restava con invito/chiamata appesa fino a timeout. */
    if (code && oppGuestId && voiceState !== 'idle') {
      if (voiceState === 'incoming')
        send({ t: 'voice-decline', reason: 'declined' });
      else send({ t: 'voice-end' });
    }
    destroyed = true;
    if (liveExitGuard === confirmLiveExit) liveExitGuard = null;
    liveGameActive = false;
    if (clockTimer) clearInterval(clockTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    [reconnectTimer, syncTimer, connTimeoutTimer, peerTimeoutTimer].forEach(function (t) {
      if (t) clearTimeout(t);
    });
    clearPending();
    endVoice(false, '', false);
    if (voiceAudio.parentNode) voiceAudio.parentNode.removeChild(voiceAudio);
    stopRelay();
    document.removeEventListener('visibilitychange', visHandler);
    window.removeEventListener('online', onlineHandler);
    candidates.forEach(function (c) { try { c.close(); } catch (e) {} });
    candidates = [];
    try { if (conn) conn.close(); } catch (e) {}
    try { if (peer) peer.destroy(); } catch (e) {}
    if (window.__ccLiveCode === code) window.__ccLiveCode = '';
    if (board) board.destroy();
  }
  function confirmLiveExit() {
    if (code && !over && plyOf() > 0)
      return confirmModal('Uscire dalla partita live?',
        'La partita è in corso: per rientrare ti servirà di nuovo il codice stanza.',
        'Esci');
    return null; /* lobby/partita finita/0 mosse: uscita libera */
  }
  liveExitGuard = confirmLiveExit;
  onCleanup(cleanup);
  function peerAvailable() { return typeof window.Peer === 'function'; }
  function relayAvailable() {
    return typeof EventSource === 'function' && typeof fetch === 'function';
  }
  var lobbyHostColor = 'w', lobbyTypedCode = '';
  var autoJoinTimer = null, autoJoinCancelled = false;
  function showLobby(msg) {
    lobbyBusy = false; /* rientro in lobby dopo errore: pulsanti vivi */
    connState = 'idle';
    /* Rientro in lobby da una stanza fallita (es. non trovata):
       teardown completo, altrimenti relay/hello e orologio della
       stanza morta restavano vivi e un hello tardivo poteva
       dirottare la lobby in una partita fantasma. */
    if (code) {
      stopRelay();
      if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
      [reconnectTimer, syncTimer, connTimeoutTimer, peerTimeoutTimer]
        .forEach(function (t) { if (t) clearTimeout(t); });
      reconnectTimer = syncTimer = connTimeoutTimer = peerTimeoutTimer = null;
      clearPending(); clearAwaitingSync();
      peerGen++; /* handler del vecchio peer inerti */
      candidates.forEach(function (c) { try { c.close(); } catch (e) {} });
      candidates = [];
      try { if (conn) conn.close(); } catch (e) {}
      conn = null;
      try { if (peer) peer.destroy(); } catch (e) {}
      peer = null; peerOpen = false;
      if (board) { board.destroy(); board = null; }
      code = ''; oppGuestId = null; oppPeerId = '';
      everConnected = false; roomFull = false; statusMsg = '';
      liveGameActive = false;
      if (window.__ccLiveCode) window.__ccLiveCode = '';
    }
    root.innerHTML =
      (msg ? '<div class="feedback warn">' + esc(msg) + '</div>' : '') +
      (!peerAvailable() && !relayAvailable()
        ? '<div class="feedback bad"><div class="fb-title">Live non disponibile</div>PeerJS non è caricato e manca anche il canale di riserva. Usa la modalità <strong>Con un amico (link)</strong>: funziona ovunque, anche offline a turni.</div>'
        : '<div class="card"><label class="field"><span>Il tuo nome</span>' +
          '<input type="text" id="live-name" maxlength="24" value="' + esc(myName) + '"></label>' +
          '<div class="field"><span>Colore (se crei tu la stanza)</span></div><div class="seg" id="live-color" role="group" aria-label="Colore stanza live">' +
          '<button type="button" data-v="w" class="' + (lobbyHostColor === 'w' ? 'on' : '') + '">♔ Bianco</button><button type="button" data-v="b" class="' + (lobbyHostColor === 'b' ? 'on' : '') + '">♚ Nero</button></div>' +
          '<button class="btn primary block" id="live-create">Crea stanza</button></div>' +
          '<div class="card"><label class="field"><span>Codice stanza dell’amico</span>' +
          '<input type="text" id="live-join-code" maxlength="10" autocapitalize="characters" autocorrect="off" spellcheck="false" style="text-transform:uppercase" placeholder="Es. K7QX2M" value="' + esc(lobbyTypedCode || joinCode) + '"></label>' +
          '<button class="btn primary block" id="live-join">' +
          (joinCode ? 'Entra nella stanza ' + esc(joinCode) : 'Entra nella stanza') + '</button>' +
          (joinCode ? '<p class="muted small">Invito rilevato dal link: mi collego da solo tra un attimo, oppure premi il pulsante.</p>' : '') +
          '<p class="muted small">Serve connessione per entrambi. Privacy: il broker gratuito PeerJS vede codice stanza e dati di connessione, e con WebRTC i due dispositivi si scambiano gli indirizzi IP (i server STUN/TURN gratuiti di Google, Cloudflare, Mozilla e PeerJS vedono IP e metadati di connessione). L’identificativo guest è generato per questa stanza e non ti segue nelle altre. Le mosse passano anche da un relay pubblico gratuito (ntfy.sh) su topic derivati dal codice stanza: chi conosce il codice può leggerle e anche scrivere sul topic, fingendosi un giocatore (impersonare mosse/chat: il filtro per ID ferma solo chi scrive alla cieca, perché gli ID viaggiano in chiaro sul topic e chi lo legge può copiarli; il codice è l’unica chiave, tienilo segreto). ntfy conserva inoltre i messaggi in cache sul suo server per un po’ (non è un canale effimero né cifrato end-to-end). La voce live è solo audio WebRTC tra i due dispositivi, parte solo dopo invito e accettazione e non viene registrata dall’app. Se la connessione cade, si ricollega da sola e la posizione si risincronizza.</p></div>');
    if (!peerAvailable() && !relayAvailable()) return;
    var hostColor = lobbyHostColor;
    $$('#live-color button', root).forEach(function (b) {
      b.onclick = function () { hostColor = b.dataset.v; lobbyHostColor = hostColor; $$('#live-color button', root).forEach(function (x) { x.classList.toggle('on', x === b); }); };
    });
    $('#live-join-code', root).onkeydown = function (e) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#live-join', root).click(); }
    };
    $('#live-name', root).onkeydown = function (e) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#live-create', root).click(); }
    };
    /* Auto-join #live=: se tocchi nome/codice, decidi tu quando entrare. */
    ['live-name', 'live-join-code'].forEach(function (id) {
      var inp = $('#' + id, root);
      if (!inp) return;
      var cancelAuto = function () {
        autoJoinCancelled = true;
        if (autoJoinTimer) { clearTimeout(autoJoinTimer); autoJoinTimer = null; }
      };
      inp.addEventListener('focus', cancelAuto);
      inp.addEventListener('input', cancelAuto);
      if (id === 'live-join-code') inp.addEventListener('input', function () {
        inp.removeAttribute('aria-invalid');
      });
    });
    $('#live-create', root).onclick = function () {
      autoJoinCancelled = true;
      if (autoJoinTimer) { clearTimeout(autoJoinTimer); autoJoinTimer = null; }
      if (lobbyBusy) return;
      lobbyBusy = true;
      $('#live-create', root).disabled = true; $('#live-join', root).disabled = true;
      myName = cleanFriendName($('#live-name', root).value, 'Io'); persistName();
      createRoom(hostColor);
    };
    $('#live-join', root).onclick = function () {
      autoJoinCancelled = true;
      if (autoJoinTimer) { clearTimeout(autoJoinTimer); autoJoinTimer = null; }
      if (lobbyBusy) return;
      myName = cleanFriendName($('#live-name', root).value, 'Io'); persistName();
      var c = String($('#live-join-code', root).value || '').trim().toUpperCase();
      lobbyTypedCode = c;
      if (!/^[A-Z0-9]{4,10}$/.test(c)) {
        showLobby('Codice non valido: servono 4–10 lettere/numeri.');
        var badIn = $('#live-join-code', root);
        if (badIn) {
          badIn.setAttribute('aria-invalid', 'true');
          try { badIn.focus(); badIn.select(); } catch (e) {}
        }
        announce('Codice non valido: servono da 4 a 10 lettere o numeri.');
        return;
      }
      lobbyBusy = true;
      $('#live-create', root).disabled = true; $('#live-join', root).disabled = true;
      joinRoom(c);
    };
    /* Deep link #live=CODICE: join automatico (una volta sola), ma
       annullato se l’utente ha focalizzato/modificato nome o codice.
       Nome e codice si leggono dagli input al momento del join. */
    if (joinCode && /^[A-Z0-9]{4,10}$/.test(joinCode) && !autoJoined) {
      autoJoined = true;
      autoJoinTimer = setTimeout(function () {
        autoJoinTimer = null;
        if (destroyed || lobbyBusy || code || autoJoinCancelled) return;
        var nameIn = $('#live-name', root), codeIn = $('#live-join-code', root);
        if (nameIn) { myName = cleanFriendName(nameIn.value, 'Io'); persistName(); }
        var c = codeIn
          ? String(codeIn.value || '').trim().toUpperCase() : joinCode;
        if (!/^[A-Z0-9]{4,10}$/.test(c)) c = joinCode;
        lobbyTypedCode = c;
        lobbyBusy = true;
        joinRoom(c);
      }, 400);
    }
  }
  function remaining(color) {
    if (over || chess.history().length === 0) return clocks[color];
    return color === chess.turn() ? Math.max(0, clocks[color] - (now() - turnStartedAt)) : clocks[color];
  }
  function freezeClocks() {
    /* A fine partita l'orologio del lato al tratto si congela al
       valore vero: senza, remaining() tornava al valore di inizio
       turno e il tempo "risaliva" a partita finita. */
    if (over || !chess.history().length) return;
    clocks[chess.turn()] = remaining(chess.turn());
  }
  function liveClockLabel(who, ms) {
    return 'Tempo ' + (who === 'me' ? 'tuo' : 'avversario') + ': ' + fmtClock(ms);
  }
  function paintLiveClocks() {
    var co = $('#live-clock-opp', root), cm = $('#live-clock-me', root);
    if (!co || !cm) return;
    var oppMs = remaining(myColor === 'w' ? 'b' : 'w'), myMs = remaining(myColor);
    co.textContent = fmtClock(oppMs); cm.textContent = fmtClock(myMs);
    co.classList.toggle('low', oppMs < 30000);
    cm.classList.toggle('low', myMs < 30000);
    var oppColor2 = myColor === 'w' ? 'b' : 'w';
    co.classList.toggle('active', !over && chess.history().length > 0 &&
      chess.turn() === oppColor2);
    cm.classList.toggle('active', !over && chess.history().length > 0 &&
      chess.turn() === myColor);
    var la = liveClockLabel('opp', oppMs), lb = liveClockLabel('me', myMs);
    if (co.getAttribute('aria-label') !== la) co.setAttribute('aria-label', la);
    if (cm.getAttribute('aria-label') !== lb) cm.setAttribute('aria-label', lb);
    /* Annuncio a 30s/10s del PROPRIO tempo, ri-armato se il tempo
       risale sopra soglia+isteresi (incremento/sincronizzazione) e
       solo mentre il mio orologio corre (mio turno). */
    if (myMs > 35000) clockAnnounced30 = false;
    if (myMs > 15000) clockAnnounced10 = false;
    if (!over && chess.history().length && chess.turn() === myColor) {
      if (myMs <= 10000 && !clockAnnounced10) {
        clockAnnounced10 = clockAnnounced30 = true;
        announce('Ti restano 10 secondi.');
      } else if (myMs <= 30000 && !clockAnnounced30) {
        clockAnnounced30 = true;
        announce('Ti restano 30 secondi.');
      }
    }
  }
  function pushChat(m) {
    chat.push(m);
    if (chat.length > 100) chat = chat.slice(-100);
    var cl = $('#live-chat', root);
    if (cl) {
      var chatWasNear = listNearBottom(cl);
      if (chat.length === 1) cl.innerHTML = '';
      var row = document.createElement('p');
      var strong = document.createElement('strong');
      strong.textContent = m.who + ':';
      row.appendChild(strong);
      row.appendChild(document.createTextNode(' ' + m.text));
      cl.appendChild(row);
      while (cl.children.length > 100) cl.removeChild(cl.firstChild);
      autoscrollList(cl, chatWasNear);
    }
  }
  function draw() {
    if (destroyed || !ct.alive()) return;
    liveGameActive = !over && !!code;
    if (over && swUpdateManager) swUpdateManager.scheduleAfterGame();
    var last = chess.history({ verbose: true }).slice(-1)[0] || null;
    var prevMovesEl = $('#live-moves', root), prevChatEl = $('#live-chat', root);
    var movesWasNear = listNearBottom(prevMovesEl);
    var chatWasNear2 = listNearBottom(prevChatEl);
    var prevMovesScroll = prevMovesEl ? prevMovesEl.scrollTop : 0;
    var prevChatScroll = prevChatEl ? prevChatEl.scrollTop : 0;
    var prevChatInput = $('#live-chat-in', root);
    var prevChatText = prevChatInput ? prevChatInput.value : '';
    var prevChatFocused = !!(prevChatInput &&
      document.activeElement === prevChatInput);
    var prevChatSelStart = null, prevChatSelEnd = null;
    if (prevChatFocused) {
      try {
        prevChatSelStart = prevChatInput.selectionStart;
        prevChatSelEnd = prevChatInput.selectionEnd;
      } catch (e) {}
    }
    /* Focus generico (board/pulsanti, es. Accetta voce): il
       re-render lo distruggeva a ogni draw. Chat esclusa: ha gia'
       il suo ripristino con selezione qui sopra/sotto. */
    var prevFocusId = null, prevFocusSq = null;
    var ae = document.activeElement;
    if (ae && ae !== prevChatInput && root.contains(ae)) {
      if (ae.id) prevFocusId = ae.id;
      else if (ae.dataset && ae.dataset.sq) prevFocusSq = ae.dataset.sq;
    }
    if (!prevFocusSq && board && board.squaresEl &&
        board.squaresEl.contains(ae)) prevFocusSq = board.focusSq;
    var turnTxt = over ? esc(resultText || 'Partita finita')
      : !oppGuestId ? 'In attesa che l’amico entri in stanza…'
      : chess.turn() === myColor ? 'Tocca a te' : 'Tocca a ' + esc(oppName) + '…';
    var connected = connAlive() && connState === 'connected';
    var compact = everConnected || plyOf() > 0;
    var codeCard = compact
      ? '<div class="card live-bar"><span class="live-bar-code">⚡ ' + esc(code) + '</span>' +
        '<button class="btn small" id="live-share">📤 Invito</button>' +
        '<button class="btn small" id="live-copy">Copia codice</button>' +
        '<button class="btn small" id="live-sync">↻ Risincronizza</button>' +
        '<button class="btn small primary" id="live-reconnect"' + (connected ? ' hidden' : '') + '>🔌 Riprova / Riconnetti</button>' +
        '<span class="muted small" id="live-conn">' + esc(connStatusText()) + '</span></div>'
      : '<div class="card" style="text-align:center"><div class="muted small">Codice stanza</div>' +
        '<div class="live-code">' + esc(code) + '</div>' +
        '<div class="grid2"><button class="btn" id="live-share">📤 Condividi invito</button>' +
        '<button class="btn" id="live-copy">Copia codice</button></div>' +
        '<p class="muted small" id="live-conn">' + esc(connStatusText()) + '</p>' +
        '<div class="grid2"><button class="btn" id="live-sync">↻ Risincronizza</button>' +
        '<button class="btn primary" id="live-reconnect"' + (connected ? ' hidden' : '') + '>🔌 Riprova / Riconnetti</button></div></div>';
    root.innerHTML = codeCard +
      '<div class="feedback live-turn' + (over ? ' warn' : chess.turn() === myColor ? ' good' : '') + '" id="live-turn" tabindex="-1">' +
      '<div class="fb-title">' + turnTxt + '</div>' +
      (lastOppMoveText && !over ? '<p class="live-banner">' + esc(lastOppMoveText) + '</p>' : '') +
      (pendingMove ? '<p class="muted small">' + esc(connStatusText()) + '</p>' : '') +
      (!connected && everConnected && !over
        ? '<p class="muted small">Connessione assente: le mosse restano in coda e partono da sole quando torna.</p>' : '') +
      '</div>' +
      '<div class="player-row"><span class="player-name">' + esc(oppName) + ' (' + (myColor === 'w' ? 'Nero' : 'Bianco') + ')</span>' +
      '<span class="clock' + (remaining(myColor === 'w' ? 'b' : 'w') < 30000 ? ' low' : '') +
      (!over && chess.history().length && chess.turn() !== myColor ? ' active' : '') + '" id="live-clock-opp" aria-label="' + liveClockLabel('opp', remaining(myColor === 'w' ? 'b' : 'w')) + '">' + fmtClock(remaining(myColor === 'w' ? 'b' : 'w')) + '</span></div>' +
      '<div class="board-wrap live-board-wrap"><div id="live-board"></div></div>' +
      '<div class="player-row"><span class="player-name">' + esc(myName) + ' (' + (myColor === 'w' ? 'Bianco' : 'Nero') + ')</span>' +
      '<span class="clock' + (remaining(myColor) < 30000 ? ' low' : '') +
      (!over && chess.history().length && chess.turn() === myColor ? ' active' : '') + '" id="live-clock-me" aria-label="' + liveClockLabel('me', remaining(myColor)) + '">' + fmtClock(remaining(myColor)) + '</span></div>' +
      (offerBy && offerBy !== myColor && !over
        ? '<div class="feedback warn"><p>' + esc(oppName) + ' propone patta.</p><div class="grid2">' +
          '<button class="btn primary" id="live-draw-yes">Accetta patta</button>' +
          '<button class="btn" id="live-draw-no">Rifiuta</button></div></div>'
        : '') +
      voiceCardHtml() +
      '<div class="controls"><button class="btn" id="live-draw"' +
      (over || !connected || !oppGuestId || offerBy === myColor ? ' disabled' : '') + '>½ Patta</button>' +
      '<button class="btn danger" id="live-resign"' +
      (over || !oppGuestId ? ' disabled' : '') + '>🏳 Abbandona</button>' +
      '<button class="btn" id="live-rematch"' +
      (over && connected && !pendingMove ? ''
        : ' disabled title="' + (pendingMove
          ? 'Aspetta la conferma dell’ultima mossa'
          : 'Disponibile a partita finita e connessi') + '"') + '>↻ Rivincita</button>' +
      '<button class="btn" id="live-leave">Esci</button></div>' +
      '<div class="move-list" id="live-moves"></div>' +
      '<div class="chat-log" id="live-chat">' + (chat.length ? chat.map(function (m) {
        return '<p><strong>' + esc(m.who) + ':</strong> ' + esc(m.text) + '</p>';
      }).join('') : '<p class="muted">Chat della partita (passa anche dal relay pubblico ntfy.sh, come le mosse).</p>') + '</div>' +
      '<div class="row"><input type="text" id="live-chat-in" maxlength="200" aria-label="Messaggio chat partita live" placeholder="Scrivi un messaggio…" style="flex:1">' +
      '<button class="btn" id="live-chat-send">Invia</button></div>';
    if (board) board.destroy();
    board = new Board($('#live-board', root), {
      chess: chess, orientation: myColor, movableColor: myColor,
      interactive: function () {
        return !over && !!oppGuestId && !pendingMove && chess.turn() === myColor; /* oppGuestId: hello vero, everConnected puo' accendersi da solo */
      },
      onMove: function (from, to, promo) {
        /* Rivalidazione completa: la board può essere stale. */
        if (!oppGuestId) { toast('Aspetta che l\'amico entri in stanza.'); return Promise.resolve(false); }
        if (over) { toast('Partita finita.'); return Promise.resolve(false); }
        if (pendingMove) { toast('Aspetta la conferma della mossa precedente.'); return Promise.resolve(false); }
        if (chess.turn() !== myColor) { toast('Non è il tuo turno.'); return Promise.resolve(false); }
        var uci = from + to + (promo || '');
        var clone = tryChess(chess.fen());
        try { applyUci(clone, uci); } catch (e) { return Promise.resolve(false); }
        clocks[myColor] = remaining(myColor);
        applyUci(chess, uci);
        turnStartedAt = now(); offerBy = null; lastOppMoveText = '';
        feedback(chess.inCheck() ? 'check' : 'move');
        checkEnd();
        if (!connAlive() && everConnected)
          toast('Sei disconnesso: mossa in coda, la invio appena torna la connessione.');
        queuePendingMove(uci);
        draw();
        return Promise.resolve(true);
      }
    });
    if (prevFocusSq) board.focusSq = prevFocusSq;
    board.lastMove = last; board.render();
    var hist = chess.history({ verbose: true }), out = [];
    hist.forEach(function (m, i) {
      out.push((i % 2 === 0 ? '<span class="num">' + (i / 2 + 1) + '.</span>' : '') +
        '<span class="mv' + (i === hist.length - 1 ? ' cur' : '') + '">' + esc(sanIt(m.san)) + '</span>');
    });
    var ml = $('#live-moves', root);
    if (ml) {
      ml.innerHTML = out.join(' ') || '<span class="muted">Nessuna mossa ancora</span>';
      if (movesWasNear) autoscrollList(ml, true); else ml.scrollTop = prevMovesScroll;
    }
    var cl = $('#live-chat', root);
    if (cl) { if (chatWasNear2) autoscrollList(cl, true); else cl.scrollTop = prevChatScroll; }
    var chatIn = $('#live-chat-in', root);
    if (chatIn && prevChatText) chatIn.value = prevChatText;
    if (chatIn && prevChatFocused) {
      try { chatIn.focus({ preventScroll: true }); }
      catch (e) { try { chatIn.focus(); } catch (e2) {} }
      if (prevChatSelStart != null) {
        try {
          chatIn.setSelectionRange(
            Math.min(prevChatSelStart, chatIn.value.length),
            Math.min(prevChatSelEnd == null ? prevChatSelStart : prevChatSelEnd,
              chatIn.value.length));
        } catch (e) {}
      }
    }
    $('#live-share', root).onclick = function () {
      var link = location.href.split('#')[0] + '#live=' + code;
      shareText('Partita live Scacchi Coach',
        '♟️ Giochiamo live a scacchi! Apri il link e gioca con me: ' + link + ' (codice ' + code + ')');
    };
    $('#live-copy', root).onclick = function () { copyText(code, 'Codice copiato: ' + code); };
    var syncBtn = $('#live-sync', root);
    if (syncBtn) syncBtn.onclick = function () {
      if (connAlive()) { pingNow(); requestSync('manual'); toast('Risincronizzazione richiesta.'); }
      else reconnectNow(true);
    };
    var recBtn = $('#live-reconnect', root);
    if (recBtn) recBtn.onclick = function () { reconnectNow(true); };
    var voiceCallBtn = $('#live-voice-call', root);
    if (voiceCallBtn) voiceCallBtn.onclick = requestVoice;
    var voiceAcceptBtn = $('#live-voice-accept', root);
    if (voiceAcceptBtn) voiceAcceptBtn.onclick = acceptVoice;
    var voiceDeclineBtn = $('#live-voice-decline', root);
    if (voiceDeclineBtn) voiceDeclineBtn.onclick = function () {
      send({ t: 'voice-decline', reason: 'declined' });
      endVoice(false, 'Chiamata rifiutata.');
    };
    var voiceCancelBtn = $('#live-voice-cancel', root);
    if (voiceCancelBtn) voiceCancelBtn.onclick = function () {
      endVoice(true, 'Chiamata annullata.');
    };
    var voiceEndBtn = $('#live-voice-end', root);
    if (voiceEndBtn) voiceEndBtn.onclick = function () {
      endVoice(true, 'Chiamata terminata.');
    };
    var voiceMuteBtn = $('#live-voice-mute', root);
    if (voiceMuteBtn) voiceMuteBtn.onclick = toggleVoiceMute;
    var voiceAudioBtn = $('#live-voice-audio', root);
    if (voiceAudioBtn) voiceAudioBtn.onclick = function () {
      var pp = null;
      try { pp = voiceAudio.play(); } catch (e) {}
      if (pp && pp.then) pp.then(function () {
        voiceAudioBlocked = false;
        voiceStatus = 'Audio attivo.';
        draw();
      }).catch(function () {
        voiceStatus = 'Audio ancora bloccato dal browser: controlla volume e permessi.';
        draw();
      });
    };
    $('#live-draw', root).onclick = function () {
      if (over || !connAlive() || !oppGuestId || offerBy === myColor) return;
      if (!send({ t: 'draw-offer' })) { toast('Non connesso: proposta non inviata.'); return; }
      offerBy = myColor; toast('Proposta di patta inviata.'); draw();
    };
    var dy = $('#live-draw-yes', root), dn = $('#live-draw-no', root);
    if (dy) dy.onclick = function () {
      if (!send({ t: 'draw-accept' })) toast('Non connesso: la patta si risincronizza al rientro.');
      endGame('Patta concordata 🤝', '1/2-1/2');
    };
    if (dn) dn.onclick = function () { offerBy = null; send({ t: 'draw-decline' }); draw(); };
    $('#live-resign', root).onclick = function () {
      if (over) return;
      confirmModal('Abbandonare?', 'La partita live verrà chiusa come sconfitta.', 'Abbandona').then(function (ok) {
        if (!ok || destroyed || over) return;
        if (!send({ t: 'resign' })) toast('Non connesso: abbandono registrato, si risincronizza al rientro.');
        endGame('Hai abbandonato. Ha vinto ' + oppName + '.', myColor === 'w' ? '0-1' : '1-0');
      });
    };
    $('#live-rematch', root).onclick = function () {
      if (!over || !connAlive()) return;
      if (pendingMove) { toast('Aspetta la conferma dell’ultima mossa.'); return; }
      /* Gid deterministico: se entrambi premono Rivincita insieme,
         derivano lo stesso gid e restano nella stessa partita. */
      var newGid = nextRematchGid(gid);
      if (!send({ t: 'rematch', gid: newGid })) { toast('Non connesso: rivincita non inviata.'); return; }
      resetGame(myColor === 'w' ? 'b' : 'w', newGid);
      toast('Rivincita: colori invertiti.');
    };
    $('#live-leave', root).onclick = function () {
      var guardPromise = confirmLiveExit();
      if (guardPromise) {
        guardPromise.then(function (ok) {
          if (ok && !destroyed) { cleanup(); go('gioca', { skipLiveGuard: true }); }
        });
        return;
      }
      cleanup(); go('gioca', { skipLiveGuard: true });
    };
    function sendChat() {
      var input = $('#live-chat-in', root);
      var text = String(input.value || '').trim().slice(0, 200);
      if (!text) return;
      /* Id locale: con testi duplicati il fail relay deve togliere
         QUESTO messaggio, non l'occorrenza piu' recente uguale. */
      var localId = 'c' + (++chatLocalSeq);
      var sentOk = send({ t: 'chat', text: text }, {
        onRelayFail: function () {
          /* Solo percorso relay fallito (WebRTC consegna da solo):
             togli il messaggio dalla chat, rimetti il testo nel
             campo se non ne hai gia' scritto un altro, e dillo. */
          if (destroyed) return;
          for (var ci = chat.length - 1; ci >= 0; ci--) {
            if (chat[ci].localId === localId) {
              chat.splice(ci, 1); break;
            }
          }
          draw();
          var inp2 = $('#live-chat-in', root);
          var restored = false;
          if (inp2 && !inp2.value) { inp2.value = text; restored = true; }
          toast('Messaggio non inviato (canale di riserva non ' +
            'raggiungibile): ' + (restored
              ? 'testo ripristinato, riprova.'
              : 'il campo contiene già altro testo, quello non ' +
                'inviato non è stato ripristinato.'), 6000);
        }
      });
      if (!sentOk) {
        toast('Non connesso: messaggio non inviato.');
        return; /* testo resta nel campo */
      }
      input.value = '';
      pushChat({ who: myName, text: text, localId: localId });
    }
    $('#live-chat-send', root).onclick = sendChat;
    $('#live-chat-in', root).onkeydown = function (e) { if (e.key === 'Enter' && !e.isComposing) sendChat(); };
    if (prevFocusId || prevFocusSq) {
      var focusEl = null;
      try {
        focusEl = prevFocusId ? $('#' + prevFocusId, root)
          : root.querySelector('[data-sq="' + prevFocusSq + '"]');
      } catch (e) {}
      /* Pulsante sparito/disabilitato/nascosto nel re-render
         (Patta appena proposta, Accetta voce, Riconnetti a
         connessione tornata): fallback sul riquadro turno, mai
         focus su body. Come draw() amico-link. */
      if (!focusEl || focusEl.disabled || focusEl.hidden)
        focusEl = $('#live-turn', root);
      if (focusEl && !focusEl.disabled) {
        try { focusEl.focus({ preventScroll: true }); }
        catch (e) { try { focusEl.focus(); } catch (e2) {} }
      }
    }
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(function () {
      if (destroyed || !ct.alive()) { clearInterval(clockTimer); return; }
      if (!$('#live-clock-opp', root) || !$('#live-clock-me', root)) return;
      paintLiveClocks();
      if (!over && chess.history().length && remaining(chess.turn()) <= 0) {
        var loser = chess.turn();
        send({ t: 'flag' });
        endGame(loser === myColor ? 'Tempo scaduto: hai perso.' : 'Tempo scaduto per ' + oppName + ': hai vinto! 🏆',
          loser === 'w' ? '0-1' : '1-0');
      }
    }, 250);
  }
  function saveLiveHistory() {
    var movesUci2 = chess.history({ verbose: true }).map(moveUci);
    if (!movesUci2.length) return;
    var entry = { id: historyId, date: now(), playerColor: myColor,
      level: 'amico', mode: 'live', result: resultCode, startFen: null,
      fromFenStart: null, pgn: '', movesUci: movesUci2, grade: null,
      opening: null, hintsUsed: 0,
      white: myColor === 'w' ? myName : oppName,
      black: myColor === 'b' ? myName : oppName };
    try { var ecoL = ecoMatch(movesUci2);
      if (ecoL) entry.opening = { eco: ecoL.code, name: ecoL.name }; } catch (e) {}
    entry.pgn = pgnOfGame(entry);
    var existing = (state.games || []).filter(function (g) { return g.id === historyId; })[0];
    if (existing) {
      var keepGrade = existing.grade, keepCache = existing.analysisCache;
      var keepGradeSide = existing.gradeSide, keepW = existing.gradeW, keepB = existing.gradeB;
      Object.keys(entry).forEach(function (k) { existing[k] = entry[k]; });
      existing.grade = keepGrade; existing.analysisCache = keepCache;
      existing.gradeSide = keepGradeSide; existing.gradeW = keepW; existing.gradeB = keepB;
    } else if (CC.store && CC.store.addGame) {
      try { CC.store.addGame(state, entry); } catch (e) { state.games.push(entry); }
    } else state.games.push(entry);
    save(true);
  }
  function applyPendingRematch() {
    if (!pendingRematchGid || !over || pendingMove || destroyed)
      return false;
    var rgid = pendingRematchGid;
    pendingRematchGid = null;
    resetGame(myColor === 'w' ? 'b' : 'w', rgid);
    toast(oppName + ' chiede la rivincita: colori invertiti.');
    return true;
  }
  function endGame(text, code2) {
    if (over) return;
    freezeClocks();
    over = true; closeModal(); resultText = text; liveGameActive = false;
    announce(text); /* fine non via mossa: abbandono/patta/tempo */
    if (code2) resultCode = code2;
    clearPending();
    saveLiveHistory();
    draw();
    if (swUpdateManager) swUpdateManager.scheduleAfterGame();
    applyPendingRematch();
  }
  function nextRematchGid(oldGid) {
    var base = String(oldGid || 'gm');
    var m = base.match(/^(.*)-r(\d+)$/);
    var next = m ? m[1] + '-r' + (Number(m[2]) + 1) : base + '-r1';
    if (next.length > 64) {
      /* Tronca la base, non il contatore: entrambi derivano uguale. */
      var suffix = next.slice(next.lastIndexOf('-r'));
      next = next.slice(0, 64 - suffix.length) + suffix;
    }
    return next;
  }
  function resetGame(newMyColor, newGid) {
    chess = newChess(); myColor = newMyColor; over = false; resultText = '';
    resultCode = '*'; historyId = 'live-' + uid();
    if (newGid) gid = String(newGid).slice(0, 64);
    offerBy = null; pendingRematchGid = null;
    clocks = { w: 600000, b: 600000 }; turnStartedAt = now();
    clockAnnounced30 = clockAnnounced10 = false;
    lastOppMoveText = '';
    clearPending(); clearAwaitingSync();
    liveGameActive = !!code;
    draw();
  }
  function checkEnd() {
    /* Congela l'orologio PRIMA di over=true (come endGame): senza,
       remaining() tornava al valore di inizio turno e il tempo del
       lato al tratto "risaliva" a partita finita per matto/patta. */
    if (chess.isCheckmate() || chess.isStalemate() || chess.isDraw() ||
        chess.isThreefoldRepetition() || chess.isInsufficientMaterial())
      freezeClocks();
    if (chess.isCheckmate()) {
      var winner = chess.turn() === 'w' ? 'b' : 'w';
      over = true; resultCode = winner === 'w' ? '1-0' : '0-1';
      resultText = winner === myColor ? 'Scacco matto: hai vinto! 🏆' : 'Scacco matto: ha vinto ' + oppName + '.';
      saveLiveHistory();
    } else if (chess.isStalemate() || chess.isDraw() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) {
      over = true; resultText = 'Patta.'; resultCode = '1/2-1/2';
      saveLiveHistory();
    }
    /* Rivincita bufferizzata: applica a fine partita, ma non in
       sincrono: chi chiama checkEnd deve ancora accodare la mossa
       vincente (pendingMove) o mandare l'ack. Al tick dopo, se la
       mossa e' in attesa ack, ci pensano ack/sync-ok. */
    if (over && pendingRematchGid)
      setTimeout(function () { applyPendingRematch(); }, 0);
  }
  function handleMove(m) {
    var uci = String(m.uci || '');
    var theirPly = Number(m.ply);
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) { requestSync('bad-uci'); return; }
    if (m.gid && m.gid !== gid && plyOf() > 0) { requestSync('gid-mismatch'); return; }
    var myPly = plyOf();
    if (isFinite(theirPly) && theirPly <= myPly) {
      /* Duplicato (retry del mittente): ri-acka, non riapplicare. */
      if (movesUci()[theirPly - 1] === uci) send({ t: 'ack', ply: theirPly, gid: gid });
      else if (isHost) sendState();
      else requestSync('dup-divergent');
      return;
    }
    if (isFinite(theirPly) && theirPly > myPly + 1) {
      /* Gap: manca almeno una mossa, chiedi lo stato completo. */
      statusMsg = 'Mossa mancante rilevata: risincronizzo…';
      requestSync('gap');
      draw();
      return;
    }
    if (over) { send({ t: 'ack', ply: theirPly, gid: gid }); return; }
    if (chess.turn() === myColor) {
      /* Fuori turno: divergenza, risincronizza senza applicare. */
      if (isHost) sendState(); else requestSync('out-of-turn');
      return;
    }
    if (myPly >= 600) return;
    var clone = tryChess(chess.fen());
    try { applyUci(clone, uci); }
    catch (e) {
      toast('Mossa non valida ricevuta: risincronizzo la posizione.');
      if (isHost) sendState(); else requestSync('illegal');
      return;
    }
    if (m.fen && clone.fen() !== String(m.fen)) {
      /* Posizione divergente prima della mossa: non applicare. */
      if (isHost) sendState(); else requestSync('fen-mismatch');
      return;
    }
    var played = applyUci(chess, uci);
    var mc = clampClocks(m.clocks);
    if (mc) clocks = mc;
    turnStartedAt = clampTurnStarted(m.turnStartedAt);
    offerBy = null;
    var san = sanIt(played && played.san ? played.san : uci);
    lastOppMoveText = '♟ ' + oppName + ' ha giocato ' + san +
      (chess.inCheck() ? ' — scacco!' : '');
    feedback(chess.inCheck() ? 'check' : 'move');
    checkEnd();
    send({ t: 'ack', ply: plyOf(), gid: gid });
    announce(lastOppMoveText + (over ? '. ' + resultText : '. Tocca a te.'));
    toast(lastOppMoveText, 4200);
    setStatus('', false);
    draw();
  }
  function onHello(m, c) {
    oppName = cleanFriendName(m.name, 'Amico');
    if (m.guestId) oppGuestId = String(m.guestId).slice(0, 64);
    if (validPeerId(m.peerId)) oppPeerId = m.peerId;
    everConnected = true;
    connState = 'connected';
    reconnectAttempts = 0; connectAttempts = 0; joinAttempts = 0;
    lastSeenAt = now();
    statusMsg = '';
    lobbyBusy = false;
    checkPlyHash(Number(m.ply), m.hash);
    if (isHost) sendState(c);
    else if (!awaitingSync) requestSync('hello');
    if (pendingMove) transmitPending(true);
    draw();
  }
  function onData(m, c, via) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (liveMsgTooBig(m)) return;
    /* Sorgente verificata: solo la connessione corrente parla;
       un candidato host può solo presentarsi con hello. Il relay
       (c===null, via==='relay') è già filtrato in onRelayData. */
    if (via !== 'relay' && c !== conn) {
      if (isHost && m.t === 'hello' && candidates.indexOf(c) >= 0 &&
          rateOk('crit')) acceptCandidate(c, m);
      return;
    }
    /* Dedupe doppio canale: stesso mid già processato via relay.
       (Il relay deduplica a sua volta in onRelayData.) */
    if (via !== 'relay' && seenMid(m.mid)) return;
    /* Anti-flood anche sui critici, prima di toccare lastSeenAt/
       connState: un flood non deve tenere viva la connessione. */
    if ((m.t === 'state' || m.t === 'hello' || m.t === 'sync-request' ||
        m.t === 'sync') && !rateOk('crit')) return;
    if (m.t === 'ping' && !rateOk('ping')) return;
    if (m.t === 'pong' && !rateOk('pong')) return;
    /* move/ack/sync-ok: bucket generoso condiviso 30/5s (prima
       illimitati: flood = draw/ack a raffica e connessione tenuta
       viva). Una mossa scartata si recupera via retry/sync. */
    if ((m.t === 'move' || m.t === 'ack' || m.t === 'sync-ok') &&
        !rateOk('move')) return;
    if (m.t === 'room-full' && !rateOk('ctrl')) return;
    lastSeenAt = now();
    var wasConnected = connState === 'connected';
    if (!wasConnected) {
      connState = 'connected'; everConnected = true;
      announceConnUp();
    }
    var oppColor = myColor === 'w' ? 'b' : 'w';
    switch (m.t) {
      case 'hello': onHello(m, c); break;
      case 'ping':
        /* Pong sullo stesso canale del ping: niente POST relay ogni 5s. */
        send({ t: 'pong', ts: m.ts, ply: plyOf(), hash: myHash(), gid: gid },
          via === 'relay' ? { webrtc: false } : { relay: false });
        checkPlyHash(Number(m.ply), m.hash);
        /* Riconnessione vista solo da ping/pong: UI aggiornata
           subito (draw pieno solo alla transizione, poi leggero). */
        if (!wasConnected) draw(); else updateConnUI();
        break;
      case 'pong':
        checkPlyHash(Number(m.ply), m.hash);
        if (!wasConnected) draw(); else updateConnUI();
        break;
      case 'move': handleMove(m); break;
      case 'ack':
        if (pendingMove && Number(m.ply) >= pendingMove.ply) {
          clearPending();
          setStatus('Connesso con ' + oppName + ' ✓ — mossa confermata.', false);
          draw();
          applyPendingRematch();
        }
        break;
      case 'sync-ok':
        clearAwaitingSync();
        if (pendingMove && Number(m.ply) >= pendingMove.ply &&
            (Number(m.ply) > pendingMove.ply || m.lastUci === pendingMove.uci)) {
          clearPending(); draw(); applyPendingRematch();
        } else updateConnUI();
        break;
      case 'state': applyState(m); break;
      case 'sync-request': handleSyncRequest(m, c); break;
      case 'sync': /* vecchio client v1 */
        if (isHost) sendState(c); else requestSync('legacy');
        break;
      case 'room-full':
        roomFull = true;
        clearAwaitingSync();
        connState = 'failed';
        statusMsg = 'Stanza già occupata da un altro giocatore. Se sei tu rientrato, ' +
          'aspetta qualche secondo e premi Riprova.';
        draw();
        break;
      case 'draw-offer':
        if (!rateOk('ctrl') || over || offerBy) return;
        offerBy = oppColor;
        announce(oppName + ' propone patta.');
        draw();
        break;
      case 'draw-accept':
        if (!rateOk('ctrl') || over || offerBy !== myColor) return;
        endGame('Patta concordata 🤝', '1/2-1/2');
        break;
      case 'draw-decline':
        if (!rateOk('ctrl') || over || offerBy !== myColor) return;
        offerBy = null; toast(oppName + ' ha rifiutato la patta.'); draw();
        break;
      case 'resign':
        if (!rateOk('ctrl') || over) return;
        endGame(oppName + ' ha abbandonato: hai vinto! 🏆', oppColor === 'w' ? '0-1' : '1-0');
        break;
      case 'flag':
        if (!rateOk('ctrl') || over) return;
        if (remaining(oppColor) > 2000) return;
        endGame('Tempo scaduto per ' + oppName + ': hai vinto! 🏆', oppColor === 'w' ? '0-1' : '1-0');
        break;
      case 'rematch': {
        /* Rivincita simultanea: ho gia' resettato con lo stesso gid
           deterministico (colori gia' invertiti una volta): ignora,
           niente seconda inversione. */
        if (!over && m.gid && m.gid === gid) break;
        if (!rateOk('ctrl')) return;
        var rematchGid = typeof m.gid === 'string' && m.gid
          ? m.gid.slice(0, 64) : null;
        if (!over || pendingMove) {
          /* Arrivata presto (fine non ancora vista qui, o ultima
             mossa non ackata): bufferizza, non perderla. Parte da
             sola a partita finita e mossa confermata. */
          if (rematchGid && rematchGid !== gid) {
            pendingRematchGid = rematchGid;
            toast('Rivincita di ' + oppName +
              ' ricevuta: parte appena la partita è chiusa.');
          }
          break;
        }
        resetGame(myColor === 'w' ? 'b' : 'w', m.gid);
        toast(oppName + ' chiede la rivincita: colori invertiti.');
        break;
      }
      case 'voice-invite':
        if (!rateOk('ctrl')) return;
        onVoiceInvite(m);
        break;
      case 'voice-accept':
        if (!rateOk('ctrl')) return;
        onVoiceAccept(m);
        break;
      case 'voice-decline':
        if (!rateOk('ctrl')) return;
        /* 'busy' stantio da inviti simultanei: se sono gia' in
           connecting (auto-accept guest o accept ricevuto) non deve
           uccidere la chiamata in partenza. */
        if (m.reason === 'busy' && voiceState === 'connecting') break;
        if (voiceState === 'requesting' || voiceState === 'connecting')
          endVoice(false, m.reason === 'busy'
            ? oppName + ' è già in chiamata o sta chiamando.'
            : m.reason === 'mic'
              ? oppName + ' non può attivare il microfono: chiamata vocale non partita.'
              : m.reason === 'webrtc'
                ? oppName + ' non ha la connessione WebRTC diretta per la voce.'
                : m.reason === 'timeout'
                  ? 'Chiamata vocale scaduta senza risposta da ' + oppName + '.'
                  : oppName + ' ha rifiutato la chiamata vocale.');
        break;
      case 'voice-end':
        if (!rateOk('ctrl')) return;
        if (voiceState !== 'idle')
          endVoice(false, voiceState === 'incoming'
            ? 'Chiamata di ' + oppName + ' annullata.'
            : 'Chiamata terminata da ' + oppName + '.');
        break;
      case 'chat': {
        if (!rateOk('chat')) return;
        var text = String(m.text || '').trim().slice(0, 200);
        if (text) {
          pushChat({ who: oppName, text: text });
          announce(oppName + ': ' + text);
        }
        break;
      }
      default: break;
    }
  }
  function sendHello(c) {
    sendTo(c, { t: 'hello', name: myName, guestId: myGuestId,
      peerId: peer && peer.id ? peer.id : '',
      ply: plyOf(), hash: myHash(), gid: gid, isHost: isHost });
  }
  function acceptCandidate(c, hello) {
    candidates = candidates.filter(function (x) { return x !== c; });
    var sameGuest = hello.guestId && oppGuestId &&
      String(hello.guestId) === oppGuestId;
    var oldDead = !connAlive() ||
      (lastSeenAt && now() - lastSeenAt > 20000);
    if (connAlive() && oppGuestId && !sameGuest && !oldDead) {
      /* Terzo incomodo vero: stanza occupata da un altro guest vivo.
         dest mirato: sul relay broadcast il guest legittimo lo ignora. */
      sendTo(c, { t: 'room-full' }, hello.guestId ? String(hello.guestId) : undefined);
      /* Chiusura ritardata: chiudere subito può perdere il messaggio. */
      setTimeout(function () { try { c.close(); } catch (e) {} }, 400);
      return;
    }
    if (conn && conn !== c) { try { conn.close(); } catch (e) {} }
    conn = c;
    connState = 'connected';
    lastSeenAt = now();
    sendHello(c);
    onHello(hello, c);
  }
  function wireConn(c, isCandidate) {
    if (!isCandidate) conn = c;
    else {
      /* Cap candidati in attesa di hello: oltre 4 chiudi il nuovo,
         i primi in coda restano (niente sfratto del legittimo). */
      if (candidates.length >= 4) { try { c.close(); } catch (e) {} return; }
      candidates.push(c);
    }
    var helloTimer = null;
    if (isCandidate) {
      helloTimer = setTimeout(function () {
        candidates = candidates.filter(function (x) { return x !== c; });
        if (conn !== c) { try { c.close(); } catch (e) {} }
      }, 15000);
    }
    c.on('open', function () {
      if (destroyed) return;
      if (isCandidate && conn !== c) return; /* aspetta hello per decidere */
      if (conn !== c) return;
      if (connTimeoutTimer) { clearTimeout(connTimeoutTimer); connTimeoutTimer = null; }
      /* Guest: open WebRTC non basta, connesso vero solo a hello/state
         dell'host (una stanza occupata risponde room-full). */
      connState = isHost ? 'connected' : 'connecting';
      if (isHost) everConnected = true;
      lastSeenAt = now();
      connectAttempts = 0; reconnectAttempts = 0;
      sendHello(c);
      if (!isHost) requestSync('open');
      if (pendingMove) transmitPending(true);
      startHeartbeat();
      setStatus('', false);
      draw();
    });
    c.on('data', function (m) {
      if (helloTimer && conn === c) { clearTimeout(helloTimer); helloTimer = null; }
      onData(m, c);
    });
    c.on('close', function () {
      if (helloTimer) clearTimeout(helloTimer);
      candidates = candidates.filter(function (x) { return x !== c; });
      if (conn !== c || destroyed) return; /* vecchia conn: non toccare lo stato nuovo */
      conn = null;
      if (relayAlive()) {
        /* Solo WebRTC è caduto: si continua sul canale di riserva. */
        connState = 'connected'; statusMsg = '';
        draw();
        scheduleReconnect(4000);
        return;
      }
      if (connState === 'failed') { draw(); return; }
      connState = everConnected ? 'reconnecting' : 'offline';
      statusMsg = everConnected
        ? 'Connessione caduta: mi ricollego…'
        : 'Connessione chiusa prima di partire: premi Riprova.';
      announceConnDown();
      draw();
      if (everConnected) scheduleReconnect(800);
    });
    c.on('error', function (err) {
      if (conn !== c || destroyed) return;
      if (relayAlive()) { scheduleReconnect(4000); return; }
      var type = err && err.type ? String(err.type) : '';
      statusMsg = 'Errore di connessione' + (type ? ' (' + type + ')' : '') +
        ': riprovo automaticamente…';
      draw();
      scheduleReconnect(1200);
    });
    /* ICE fallita/disconnected: diagnostica visibile, non silenzio. */
    try {
      var pc = c.peerConnection;
      if (pc && pc.addEventListener) {
        pc.addEventListener('iceconnectionstatechange', function () {
          if (destroyed || conn !== c) return;
          var st = String(pc.iceConnectionState || '');
          if (st === 'failed') {
            if (relayAlive()) { draw(); scheduleReconnect(4000); return; }
            statusMsg = 'Rete bloccata tra i due dispositivi (ICE failed): ' +
              'provo il canale di riserva, o cambia rete / usa la modalità link. Riprovo…';
            draw();
            scheduleReconnect(1500);
          } else if (st === 'disconnected' && !relayAlive()) {
            statusMsg = 'Connessione instabile (ICE disconnected)…';
            updateConnUI();
          }
        });
      }
    } catch (e) {}
  }
  function peerError(err) {
    var type = err && err.type ? String(err.type) : '';
    var detail = type ? ' [' + type + ']' : '';
    if (type === 'peer-unavailable') return 'Stanza non trovata: controlla il codice e che l’amico abbia creato la stanza.' + detail;
    if (type === 'unavailable-id') return 'Codice già in uso: riprova, ne genero un altro.' + detail;
    if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed')
      return 'Rete PeerJS non raggiungibile: controlla la connessione o usa la modalità link.' + detail;
    if (type === 'browser-incompatible') return 'Browser senza WebRTC: usa la modalità link.' + detail;
    return 'Errore live: ' + ((err && err.message) || type || 'sconosciuto') + detail + '. Puoi usare la modalità link.';
  }
  function connectToHost() {
    if (destroyed || isHost || !peer || !peerOpen) return;
    if (conn && (conn.open || connState === 'connecting' && !relayAlive())) return; /* niente doppie connessioni */
    if (!relayAlive()) { connState = 'connecting'; statusMsg = ''; draw(); }
    var c;
    try { c = peer.connect(LIVE_PREFIX + code, { reliable: true }); }
    catch (e) {
      if (relayAlive()) return;
      statusMsg = 'Collegamento non avviato: premi Riprova.';
      connState = 'failed'; draw(); return;
    }
    wireConn(c, false);
    armConnTimeout(c);
  }
  function createPeer() {
    if (!peerAvailable()) {
      /* Solo relay: la partita può partire lo stesso via ntfy. */
      peer = null; peerOpen = false;
      if (!relayAlive()) {
        connState = 'connecting';
        statusMsg = isHost
          ? 'Stanza pronta (canale di riserva): condividi il codice ' + code
          : 'Mi collego alla stanza ' + code + ' (canale di riserva)…';
        draw();
      }
      return;
    }
    var gen = ++peerGen;
    peerOpen = false;
    try {
      peer = isHost
        ? new window.Peer(LIVE_PREFIX + code, { config: LIVE_ICE })
        : new window.Peer(undefined, { config: LIVE_ICE });
    } catch (e) {
      if (relayAvailable()) {
        peer = null; peerOpen = false;
        connState = 'connecting';
        statusMsg = 'WebRTC non disponibile: uso il canale di riserva…';
        draw();
        return;
      }
      connState = 'failed';
      showLobby('Live non disponibile in questo browser: usa la modalità link.');
      return;
    }
    armPeerTimeout();
    peer.on('open', function () {
      if (destroyed || gen !== peerGen) return;
      peerOpen = true;
      connectAttempts = 0;
      if (peerTimeoutTimer) { clearTimeout(peerTimeoutTimer); peerTimeoutTimer = null; }
      if (isHost) {
        if (!relayAlive()) {
          if (!everConnected) statusMsg = 'Stanza pronta: condividi il codice ' + code;
          else statusMsg = 'Stanza riaperta: aspetto che l’amico si ricolleghi…';
        } else statusMsg = '';
        connState = connAlive() ? 'connected' : 'idle';
        draw();
      } else connectToHost();
    });
    peer.on('connection', function (c) {
      if (destroyed || gen !== peerGen) { try { c.close(); } catch (e) {} return; }
      if (!isHost) { try { c.close(); } catch (e) {} return; }
      wireConn(c, true); /* decide l'hello: stesso guest o stanza libera */
    });
    peer.on('call', function (call) {
      var md = call && call.metadata ? call.metadata : {};
      var valid = !destroyed && gen === peerGen && !isHost &&
        voiceState === 'connecting' && !!voiceStream && !voiceCall &&
        md.voice === true && md.code === code &&
        String(md.guestId || '') === String(oppGuestId || '');
      if (!valid) { try { call.close(); } catch (e) {} return; }
      attachVoiceCall(call);
      try { call.answer(voiceStream); }
      catch (e) {
        endVoice(true, 'Risposta vocale non riuscita in questo browser.');
      }
    });
    peer.on('disconnected', function () {
      if (destroyed || gen !== peerGen) return;
      peerOpen = false;
      if (!relayAlive()) statusMsg = 'Servizio di connessione perso: mi ricollego…';
      updateConnUI();
      try { peer.reconnect(); } catch (e) {}
      armPeerTimeout();
    });
    peer.on('error', function (err) {
      if (destroyed || gen !== peerGen) return;
      var type = err && err.type;
      if (type === 'unavailable-id' && isHost) {
        if (!everConnected && plyOf() === 0) { createRoom(myColor); return; }
        statusMsg = 'Codice stanza ancora occupato sul server: riprovo… [unavailable-id]';
        draw();
        scheduleReconnect(3000);
        return;
      }
      if (type === 'peer-unavailable' && !isHost) {
        if (conn && !conn.open) { /* conn morta: liberala per il retry */
          var dead = conn; conn = null;
          try { dead.close(); } catch (e) {}
        }
        if (relayAlive()) { connState = 'connected'; statusMsg = ''; draw(); return; }
        joinAttempts++;
        if (everConnected || joinAttempts < 3) {
          connState = 'reconnecting';
          statusMsg = everConnected
            ? 'Stanza non ancora riaperta dall’amico: riprovo…'
            : 'Stanza non trovata (tentativo ' + joinAttempts + '/3): ' +
              'verifica che l’amico abbia creato la stanza, riprovo…';
          draw();
          scheduleReconnect(2500);
        } else {
          lobbyBusy = false;
          showLobby(peerError(err));
        }
        return;
      }
      lobbyBusy = false;
      connState = connAlive() ? 'connected' : 'failed';
      statusMsg = relayAlive() ? '' : peerError(err);
      draw();
    });
  }
  function resetRelayState() {
    stopRelay();
    lastRelaySeenAt = 0; relayEverSeen = false; relayErrors = 0;
    seenMids = []; seenMidSet = Object.create(null);
    roomFull = false;
  }
  function createRoom(hostColor) {
    isHost = true; myColor = hostColor; code = liveCode(); guestIdForRoom(code);
    chess = newChess(); over = false; clocks = { w: 600000, b: 600000 };
    clockAnnounced30 = clockAnnounced10 = false;
    turnStartedAt = now(); gid = 'gm-' + uid(); historyId = 'live-' + uid();
    everConnected = false; oppGuestId = null; oppPeerId = ''; lastOppMoveText = '';
    endVoice(false, '', false);
    clearPending(); clearAwaitingSync(); resetRelayState();
    connState = 'connecting'; statusMsg = 'Creo la stanza…';
    setLiveHash();
    draw();
    startRelay();
    createPeer();
  }
  function joinRoom(c) {
    isHost = false; code = c; myColor = 'b'; guestIdForRoom(code);
    chess = newChess(); over = false; clocks = { w: 600000, b: 600000 };
    clockAnnounced30 = clockAnnounced10 = false;
    turnStartedAt = now(); historyId = 'live-' + uid();
    everConnected = false; oppGuestId = null; oppPeerId = ''; lastOppMoveText = '';
    endVoice(false, '', false);
    joinAttempts = 0; connectAttempts = 0;
    clearPending(); resetRelayState();
    connState = 'connecting'; statusMsg = '';
    setLiveHash();
    draw();
    startRelay();
    sendHello(null); /* presentati subito sul relay, WebRTC in parallelo */
    createPeer();
  }
  showLobby('');
}


/* ---------- MAIA UMANO: card in Gioca ---------- */
function maiaCardHtml(sel) {
  return '<div class="card maia-card"><h3 style="margin-top:0">🧠 Maia umano</h3>' +
    '<p class="muted">Non Stockfish indebolito: una rete neurale addestrata su partite umane ' +
    'che gioca <strong>come un umano</strong> al livello scelto, errori compresi. ' +
    'La pagella finale resta di Stockfish.</p>' +
    '<label class="field"><span>Livello Maia: <strong id="g-maia-label">' + sel.maiaElo + '</strong> ' +
    '<span class="muted small">(umano stimato, 600–2600)</span></span>' +
    '<input type="range" id="g-maia-elo" min="600" max="2600" step="100" value="' + sel.maiaElo + '"></label>' +
    '<div class="field"><span>Colore</span></div><div class="seg" id="g-maia-color" role="group" aria-label="Colore contro Maia">' +
    '<button type="button" data-v="w" class="on">♔ Bianco</button><button type="button" data-v="random">Casuale</button><button type="button" data-v="b">♚ Nero</button></div>' +
    '<div class="field"><span>Modalità</span></div><div class="seg" id="g-maia-mode" role="group" aria-label="Modalità contro Maia">' +
    '<button type="button" data-v="allenamento" class="on">Allenamento con aiuti</button>' +
    '<button type="button" data-v="seria">Seria, senza aiuti</button></div>' +
    '<p class="muted small" id="g-maia-desc">Allenamento: consigli, anti-blunder, probabilità delle mosse umane ' +
    'che Maia sta considerando e valutazione umana W/D/L.</p>' +
    '<p class="muted small">Download al primo uso: modello da <strong>Hugging Face</strong> ' +
    'e runtime ONNX da <strong>jsDelivr</strong> (entrambi vedono indirizzo IP e tipo di browser, ' +
    'come ogni sito). Dopo il download Maia gira su questo dispositivo, anche offline.</p>' +
    '<p class="muted small" id="g-maia-status" aria-live="polite" tabindex="-1">Controllo il modello Maia…</p>' +
    '<div class="progress maia-progress" id="g-maia-progress" role="progressbar" aria-label="Download modello Maia" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><i style="width:0%"></i></div>' +
    '<button class="btn primary block" id="g-maia-start" style="margin-top:12px">🧠 Gioca contro Maia ' + sel.maiaElo + '</button></div>';
}
function bindMaiaCard(view, sel) {
  var statusEl = $('#g-maia-status', view), startBtn = $('#g-maia-start', view);
  var progEl = $('#g-maia-progress', view), progBar = progEl ? progEl.querySelector('i') : null;
  var cached = null, busy = false;
  function setStatus(text) { if (statusEl) statusEl.textContent = text; }
  function refreshStartLabel() {
    if (!startBtn || busy) return;
    startBtn.textContent = cached
      ? '🧠 Gioca contro Maia ' + sel.maiaElo
      : '⬇ Scarica Maia (~22 MB) e gioca';
  }
  function refreshStatus() {
    loadMaiaModule().then(function (api) { return maiaCached(api); })
      .then(function (isCached) {
        cached = isCached;
        if (busy) return; /* download in corso: non sovrascrivere stato/pulsante */
        setStatus(cached
          ? '✓ Modello Maia già scaricato: gioca anche offline.'
          : 'Primo uso: scarico il modello (~22 MB, meglio in Wi-Fi). Dopo resta su questo dispositivo e funziona offline.');
        refreshStartLabel();
      })
      .catch(function (e) {
        cached = false;
        if (busy) return;
        setStatus('⚠ ' + (e && e.message ? e.message : 'Maia non disponibile') +
          '. Puoi riprovare: senza modello non parto, e non uso Stockfish al suo posto.');
        refreshStartLabel();
      });
  }
  var eloInput = $('#g-maia-elo', view);
  if (eloInput) eloInput.oninput = function (e) {
    sel.maiaElo = validMaiaElo(Number(e.target.value));
    var lab = $('#g-maia-label', view); if (lab) lab.textContent = sel.maiaElo;
    settings().maiaElo = sel.maiaElo; save();
    refreshStartLabel();
  };
  function segMaia(id, key, after) {
    $$('#' + id + ' button', view).forEach(function (b) {
      b.onclick = function () {
        sel[key] = b.dataset.v;
        $$('#' + id + ' button', view).forEach(function (x) {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        });
        if (after) after();
      };
    });
  }
  segMaia('g-maia-color', 'maiaColor');
  segMaia('g-maia-mode', 'maiaMode', function () {
    var d = $('#g-maia-desc', view);
    if (d) d.textContent = sel.maiaMode === 'seria'
      ? 'Seria: nessun consiglio e nessuna probabilità fino alla fine. Pagella Stockfish a partita finita.'
      : 'Allenamento: consigli, anti-blunder, probabilità delle mosse umane che Maia sta considerando e valutazione umana W/D/L.';
  });
  if (startBtn) startBtn.onclick = function () {
    if (busy) return;
    busy = true; /* NON disabilitare prima della conferma: il pulsante
       disabilitato perde il focus e la modale non puo' ripristinarlo */
    /* Token schermata: se durante il download cambi schermata (o parti
       con un'altra partita) il completamento non deve dirottarti né
       sovrascrivere currentGame: solo un toast. */
    var startGen = uiGen;
    function stillHere() {
      return startGen === uiGen && currentScreen === 'gioca' &&
        startBtn.isConnected !== false;
    }
    confirmOverwriteCurrentGame().then(function (ok) {
      if (!ok) { busy = false; startBtn.disabled = false; startBtn.focus(); return; }
      startBtn.disabled = true;
      /* Pulsante disabilitato col focus sopra: sullo status live,
         cosi' download/errore si sentono senza focus su body. */
      focusCtaIfLost(statusEl);
      var color = sel.maiaColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sel.maiaColor;
      var elo = validMaiaElo(sel.maiaElo);
      settings().maiaElo = elo; save(true);
      if (!cached) {
        setStatus('Scarico il modello Maia (~22 MB)…');
        if (progEl) progEl.hidden = false;
        startBtn.textContent = '⬇ Download Maia…';
      }
      var lastMaiaPct = -1;
      ensureMaiaReady(function (pct) {
        if (!stillHere()) return;
        if (progBar) setBarPct(progBar, pct);
        /* Status e' aria-live: aggiornalo a scaglioni del 10%, non a
           ogni percento (la barra ha gia' il suo progressbar). */
        if (pct >= 100 || pct - lastMaiaPct >= 10) {
          lastMaiaPct = pct;
          setStatus('Scarico il modello Maia… ' + pct + '%');
        }
        startBtn.textContent = '⬇ Download Maia… ' + pct + '%';
      }).then(function () {
        cached = true;
        if (!stillHere()) {
          busy = false;
          toast('Maia scaricata ✓ Torna in Gioca per iniziare la partita.');
          return;
        }
        /* Id codificato maia<elo>-…: maia/maiaElo/botName non sopravvivono
           al sanitize dello store, l'id sì (stesso trucco di bot e Max). */
        var game = { id: 'maia' + elo + '-' + uid(), playerColor: color, level: elo,
          mode: sel.maiaMode, tc: 'nessuno', fen: null, startFen: null, pgn: '', movesUci: [],
          clocks: null, hintsUsed: 0, startedAt: now(), orientation: color,
          maia: true, maiaElo: elo, botName: 'Maia ' + elo };
        state.currentGame = game; save(true);
        renderGame(view, game);
      }).catch(function (e) {
        busy = false;
        if (!stillHere()) {
          toast('Maia non scaricata: riprova da Gioca con connessione attiva.');
          return;
        }
        startBtn.disabled = false;
        if (progEl) progEl.hidden = true;
        setStatus('⚠ Download Maia non riuscito: ' + (e && e.message ? e.message : 'errore di rete') +
          '. Controlla la connessione e riprova: la partita non è partita.');
        toast('Maia non scaricata: riprova con connessione attiva.');
        refreshStartLabel();
        focusCtaIfLost(startBtn);
      });
    });
  };
  refreshStatus();
}
function screenGioca(view, arg) {
  if (arg && arg.resume && state.currentGame) { renderGame(view, state.currentGame); return; }
  if (arg && arg.fromFen) { renderGame(view, arg.fromFen); return; }
  var s = settings();
  var sel = { color: 'w', level: clamp(Math.round(numOr(s.level, 1300)), 600, 2800),
    tc: ['nessuno', '10+5', '5+3', '3+2'].indexOf(s.freeTc) >= 0 ? s.freeTc : 'nessuno', mode: 'allenamento',
    maxMs: validEngineMaxMs(s.engineMaxMs), maxColor: 'w', maxMode: 'seria',
    maiaElo: validMaiaElo(s.maiaElo), maiaColor: 'w', maiaMode: 'allenamento' };
  view.innerHTML = header('Gioca', 'Contro il motore, offline. In allenamento hai consigli e avvisi; in partita seria, nessun aiuto fino alla fine.') +
    (state.currentGame ? '<div class="card"><h3 style="margin-top:0">Hai una partita in corso</h3><div class="grid2"><button class="btn primary" id="g-resume">Riprendi</button><button class="btn danger" id="g-discard">Scarta e ricomincia</button></div></div>' : '') +
    '<div class="card"><h3 style="margin-top:0">👥 Con un amico (link)</h3>' +
    '<p class="muted">Partita a turni senza server: fai una mossa e manda il link aggiornato su WhatsApp. Funziona Android e iOS.</p>' +
    '<button class="btn primary block" id="g-friend">Gioca con un amico</button>' +
    '<button class="btn block" id="g-live" style="margin-top:8px">⚡ Partita live con amico</button></div>' +
    '<button class="list-item" id="g-history"><span><span class="li-title">🕘 Cronologia partite</span><br>' +
    '<span class="li-sub">Rivedi le mosse e analizza qualsiasi partita passata</span></span><span>›</span></button>' +
    '<div class="card max-card"><h3 style="margin-top:0">🔥 Stockfish al massimo</h3>' +
    '<p class="muted">Piena forza, nessuno sconto: Stockfish 19 lite single-thread su questo dispositivo, ' +
    'livello sovrumano. Più secondi gli dai a mossa, più a fondo calcola — e più consuma batteria.</p>' +
    ((CC.engine && CC.engine.bestMoveFull) ? '' :
      '<p class="muted small">Nota: in questa build la piena forza dedicata non è ancora disponibile: ' +
      'userò un’analisi lunga senza indebolimento a livello.</p>') +
    '<div class="field"><span>Tempo di calcolo a mossa</span></div><div class="seg" id="g-max-ms" role="group" aria-label="Tempo di calcolo Stockfish Max">' +
    ENGINE_MAX_OPTIONS.map(function (ms) {
      return '<button type="button" data-v="' + ms + '" aria-pressed="' + (sel.maxMs === ms) + '" class="' +
        (sel.maxMs === ms ? 'on' : '') + '">' + (ms / 1000) + ' s</button>';
    }).join('') + '</div>' +
    '<div class="field"><span>Colore</span></div><div class="seg" id="g-max-color" role="group" aria-label="Colore contro Stockfish Max">' +
    '<button type="button" data-v="w" class="on">♔ Bianco</button><button type="button" data-v="random">Casuale</button><button type="button" data-v="b">♚ Nero</button></div>' +
    '<div class="field"><span>Modalità</span></div><div class="seg" id="g-max-mode" role="group" aria-label="Modalità contro Stockfish Max">' +
    '<button type="button" data-v="seria" class="on">Seria, senza aiuti</button>' +
    '<button type="button" data-v="allenamento">Allenamento con aiuti</button></div>' +
    '<p class="muted small" id="g-max-desc">Seria: nessun consiglio, nessuna valutazione fino alla fine. ' +
    'In allenamento hai eval profonda (2 s), linea migliore e anti-blunder.</p>' +
    '<button class="btn primary block" id="g-max-start" style="margin-top:12px">🔥 Sfida Stockfish 19 Max</button></div>' +
    maiaCardHtml(sel) +
    botLadderHtml() +
    '<div class="card"><h3 style="margin-top:0">♟ Livello libero</h3>' +
    '<p class="muted">Scegli colore, livello dell’avversario, tempo e modalità.</p>' +
    '<div class="field"><span>Colore</span></div><div class="seg" id="g-color" role="group" aria-label="Colore livello libero">' +
    '<button type="button" data-v="w" class="on">♔ Bianco</button><button type="button" data-v="random">Casuale</button><button type="button" data-v="b">♚ Nero</button></div>' +
    '<label class="field"><span>Livello avversario: <strong id="g-level-label">' + sel.level + '</strong> <span class="muted small">(stima interna)</span></span>' +
    '<input type="range" id="g-level" min="600" max="2800" step="100" value="' + sel.level + '"></label>' +
    '<div class="field"><span>Tempo</span></div><div class="seg" id="g-tc" role="group" aria-label="Tempo livello libero">' +
    ['nessuno', '10+5', '5+3', '3+2'].map(function (t) { return '<button type="button" data-v="' + t + '" aria-pressed="' + (sel.tc === t) + '"' + (sel.tc === t ? ' class="on"' : '') + '>' + (t === 'nessuno' ? 'Nessuno' : t) + '</button>'; }).join('') + '</div>' +
    '<div class="field"><span>Modalità</span></div><div class="seg" id="g-mode" role="group" aria-label="Modalità livello libero">' +
    '<button type="button" data-v="allenamento" class="on">Allenamento</button><button type="button" data-v="seria">Partita seria</button></div>' +
    '<p class="muted small" id="g-mode-desc">Consigli progressivi, barra di valutazione e avviso anti-blunder attivi. Puoi annullare le mosse.</p>' +
    '<button class="btn primary block" id="g-start" style="margin-top:12px">Inizia partita</button></div>';
  function seg(id, key, after) {
    $$('#' + id + ' button', view).forEach(function (b) {
      b.onclick = function () { sel[key] = b.dataset.v; $$('#' + id + ' button', view).forEach(function (x) { x.classList.toggle('on', x === b); }); if (after) after(); };
    });
  }
  $('#g-friend', view).onclick = function () { go('amico'); };
  $('#g-live', view).onclick = function () { go('live'); };
  var gh = $('#g-history', view);
  if (gh) gh.onclick = function () { go('progressi', { history: true }); };
  bindBotLadder(view);
  bindMaiaCard(view, sel);
  seg('g-color', 'color');
  seg('g-tc', 'tc', function () { settings().freeTc = sel.tc; save(); });
  seg('g-mode', 'mode', function () {
    $('#g-mode-desc').textContent = sel.mode === 'seria'
      ? 'Nessun aiuto, nessuna valutazione, niente annulla. Analisi e voto solo a partita finita.'
      : 'Consigli progressivi, barra di valutazione e avviso anti-blunder attivi. Puoi annullare le mosse.';
  });
  $('#g-level', view).oninput = function (e) { sel.level = clamp(Number(e.target.value) || 1300, 600, 2800); $('#g-level-label').textContent = sel.level; settings().level = sel.level; save(); };
  if (state.currentGame) {
    $('#g-resume').onclick = function () { renderGame(view, state.currentGame); };
    $('#g-discard').onclick = function () {
      confirmModal('Scartare la partita in corso?',
        'La partita verrà eliminata e non potrai riprenderla.', 'Scarta')
        .then(function (ok) {
          if (ok) { state.currentGame = null; save(true); go('gioca'); }
        });
    };
  }
  seg('g-max-ms', 'maxMs', function () {
    sel.maxMs = validEngineMaxMs(Number(sel.maxMs));
    settings().engineMaxMs = sel.maxMs; save();
    $$('#g-max-ms button', view).forEach(function (x) {
      x.setAttribute('aria-pressed', String(Number(x.dataset.v) === sel.maxMs));
    });
  });
  seg('g-max-color', 'maxColor');
  seg('g-max-mode', 'maxMode', function () {
    var d = $('#g-max-desc', view);
    if (d) d.textContent = sel.maxMode === 'seria'
      ? 'Seria: nessun consiglio, nessuna valutazione fino alla fine. Pagella completa a partita finita.'
      : 'Allenamento: eval profonda (2 s), linea migliore visibile, consigli e anti-blunder attivi.';
  });
  $('#g-max-start').onclick = function () {
    if (startGameBusy) return;
    startGameBusy = true; /* disabilita solo dopo la conferma (focus modale) */
    confirmOverwriteCurrentGame().then(function (ok) {
      startGameBusy = false;
      if (!ok) { var mb = $('#g-max-start', view); if (mb) { mb.disabled = false; mb.focus(); } return; }
      var mb2 = $('#g-max-start', view); if (mb2) mb2.disabled = true;
      sel.maxMs = validEngineMaxMs(Number(sel.maxMs));
      settings().engineMaxMs = sel.maxMs; save(true);
      var color = sel.maxColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sel.maxColor;
      /* Id codificato max<ms>-…: engineMax/botName non sopravvivono al
         sanitize dello store, l'id sì (stesso trucco dei bot della scala). */
      var game = { id: 'max' + sel.maxMs + '-' + uid(), playerColor: color, level: 2800,
        mode: sel.maxMode, tc: 'nessuno', fen: null, startFen: null, pgn: '', movesUci: [],
        clocks: null, hintsUsed: 0, startedAt: now(), orientation: color,
        engineMax: true, engineMaxMs: sel.maxMs, botName: 'Stockfish 19 Max' };
      state.currentGame = game; save(true);
      renderGame(view, game);
    });
  };
  $('#g-start').onclick = function () {
    if (startGameBusy) return;
    startGameBusy = true; /* disabilita solo dopo la conferma (focus modale) */
    confirmOverwriteCurrentGame().then(function (ok) {
      startGameBusy = false;
      if (!ok) { var sb = $('#g-start', view); if (sb) { sb.disabled = false; sb.focus(); } return; }
      var sb2 = $('#g-start', view); if (sb2) sb2.disabled = true;
      settings().level = sel.level; settings().freeTc = sel.tc; save(true);
      var color = sel.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sel.color;
      var tc = TIME_CONTROLS[sel.tc];
      var game = { id: uid(), playerColor: color, level: sel.level, mode: sel.mode, tc: sel.tc,
        fen: null, startFen: null, pgn: '', movesUci: [], clocks: tc ? { w: tc.base, b: tc.base } : null,
        hintsUsed: 0, startedAt: now(), orientation: color };
      state.currentGame = game; save(true);
      renderGame(view, game);
    });
  };
}
function capturedHtml(chess, color) {
  var start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  var count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  chess.board().forEach(function (row) { row.forEach(function (pc) { if (pc && pc.type !== 'k') count[pc.color][pc.type]++; }); });
  var enemy = color === 'w' ? 'b' : 'w', out = '', diff = 0;
  var val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  ['q', 'r', 'b', 'n', 'p'].forEach(function (t) {
    var missing = Math.max(0, start[t] - count[enemy][t]);
    for (var i = 0; i < missing; i++) out += glyphFor(enemy, t);
    diff += (count[color][t] - count[enemy][t]) * val[t];
  });
  return out + (diff > 0 ? ' <strong>+' + diff + '</strong>' : '');
}
function renderGame(view, game) {
  if (!isObj(game)) { go('gioca'); return; }
  if (!game.botId && typeof game.id === 'string' && game.id.indexOf('bot-') === 0) {
    var derivedBot = BOTS.filter(function (b) { return game.id.indexOf('bot-' + b.id + '-') === 0; })[0];
    if (derivedBot) { game.botId = derivedBot.id; game.botName = derivedBot.name; game.botStyle = derivedBot.style; }
  }
  if (!game.engineMax && typeof game.id === 'string') {
    var maxMatch = game.id.match(/^max(1000|3000|5000|10000)-/);
    if (maxMatch) {
      game.engineMax = true;
      game.engineMaxMs = Number(maxMatch[1]);
      game.botName = 'Stockfish 19 Max';
      game.level = 2800;
    }
  }
  if (game.engineMax) {
    game.engineMaxMs = validEngineMaxMs(game.engineMaxMs || settings().engineMaxMs);
    game.botName = game.botName || 'Stockfish 19 Max';
  }
  if (!game.maia && typeof game.id === 'string') {
    var maiaMatch = game.id.match(/^maia(600|700|800|900|1000|1100|1200|1300|1400|1500|1600|1700|1800|1900|2000|2100|2200|2300|2400|2500|2600)-/);
    if (maiaMatch) {
      game.maia = true;
      game.maiaElo = Number(maiaMatch[1]);
      game.botName = 'Maia ' + game.maiaElo;
      game.level = game.maiaElo;
    }
  }
  if (game.maia) {
    game.maiaElo = validMaiaElo(game.maiaElo || game.level || settings().maiaElo);
    game.botName = game.botName || ('Maia ' + game.maiaElo);
    game.level = game.maiaElo;
  }
  if (!Array.isArray(game.movesUci)) game.movesUci = [];
  /* Partita da FEN: la posizione iniziale va salvata e rigiocata da li'. */
  if (!game.startFen && game.fromFenStart) game.startFen = game.fromFenStart;
  if (!game.startFen && !game.movesUci.length && game.fen && game.fen !== START_FEN && tryChess(game.fen)) game.startFen = game.fen;
  var built = chessFromGame(game);
  var chess = built.chess;
  if (!built.ok) {
    toast('Partita salvata danneggiata: tengo le mosse valide (' + built.moves.length + ').');
    game.movesUci = built.moves.map(moveUci);
  }
  game.startFen = built.startFen;
  var ct = compToken(view);
  var training = game.mode !== 'seria';
  var orientation = game.orientation || game.playerColor;
  var over = false, busy = false, hintLevel = 0, evalToken = 0, hintBusy = false;
  var evalMax = training && !!game.engineMax;
  var lastEngineInfo = '';
  var maiaInfoHtml = '';
  var clocks = game.clocks ? { w: clamp(game.clocks.w, 0, 3600000), b: clamp(game.clocks.b, 0, 3600000) } : null;
  var clockAnnounced30 = false, clockAnnounced10 = false;
  var lastTick = now();
  var resumeFlagLoser = null;
  if (!game.clockSavedAt && game.pgn) {
    var csa = String(game.pgn).match(/^\[ClockSavedAt\s+"(\d+)"\]/m);
    if (csa) game.clockSavedAt = Number(csa[1]);
  }
  if (clocks && game.clockSavedAt && chess.history().length) {
    /* L'orologio continua anche navigando via / chiudendo: scala il
       tempo trascorso dal salvataggio al lato che doveva muovere. */
    var elapsed = Math.max(0, now() - Number(game.clockSavedAt));
    if (elapsed > 0) {
      clocks[chess.turn()] = Math.max(0, clocks[chess.turn()] - elapsed);
      if (clocks[chess.turn()] <= 0) resumeFlagLoser = chess.turn();
    }
  }
  view.innerHTML =
    '<div class="player-row"><span class="player-name" id="opp-name"></span><span class="clock" id="clock-opp">∞</span></div>' +
    '<div class="board-wrap"><div class="board-shell">' +
    (training ? '<div class="evalbar' + (orientation === 'b' ? ' flipped' : '') + '" id="evalbar" title="Valutazione" role="img" aria-label="Valutazione: in calcolo"><div class="white-part" style="height:50%"></div><span class="eval-label" id="eval-label" aria-hidden="true">…</span></div>' : '') +
    '<div id="game-board" style="flex:1"></div></div></div>' +
    '<div class="player-row"><span class="player-name" id="my-name"></span><span class="clock" id="clock-me">∞</span></div>' +
    '<div id="game-msg" class="feedback" aria-live="polite" role="status"></div>' +
    (training ? '<div id="eval-line" class="feedback eval-line" style="display:none"></div>' : '') +
    (training && game.maia ? '<div id="maia-line" class="feedback maia-line" style="display:none"></div>' : '') +
    '<div class="controls">' +
    (training ? '<button class="btn" id="btn-hint">💡 Consiglio</button><button class="btn" id="btn-undo">↩ Annulla</button>' +
      '<button class="btn' + (evalMax ? ' primary' : '') + '" id="btn-eval-max" aria-pressed="' + evalMax + '">🔥 Eval max</button>' : '') +
    '<button class="btn" id="btn-flip">⇅ Capovolgi</button><button class="btn" id="btn-draw">½ Patta</button>' +
    '<button class="btn danger" id="btn-resign">🏳 Abbandona</button><button class="btn" id="btn-new">Nuova</button></div>' +
    '<div class="move-list" id="game-moves"></div>';
  var msg = $('#game-msg', view);
  var board = new Board($('#game-board', view), {
    chess: chess, orientation: orientation, movableColor: game.playerColor,
    interactive: function () { return !over && !busy && chess.turn() === game.playerColor; },
    onMove: function (from, to, promo) { return userMove(from, to, promo); }
  });
  onCleanup(function () {
    board.destroy(); clearInterval(clockTimer);
    if (activeClockFlush === syncClockForSave) activeClockFlush = null;
  });
  /* Su pagehide/visibilitychange: scala il tempo pensato dall'ultima mossa
     e mettilo nello stato, così alla ripresa non si riguadagna tempo. */
  function syncClockForSave() {
    if (!clocks || over || !ct.alive()) return false;
    if (!chess.history().length) return false;
    var t = now(), dt = t - lastTick;
    if (dt <= 0) return false;
    lastTick = t;
    clocks[chess.turn()] = Math.max(0, clocks[chess.turn()] - dt);
    game.clocks = { w: clocks.w, b: clocks.b };
    game.clockSavedAt = t;
    game.pgn = '[ClockSavedAt "' + t + '"]\n' +
      String(game.pgn || '').replace(/^\[ClockSavedAt\s+"\d+"\]\s*\n?/m, '');
    game.movesUci = chess.history({ verbose: true }).map(moveUci);
    game.fen = chess.fen();
    state.currentGame = game;
    drawClocks();
    return true;
  }
  activeClockFlush = syncClockForSave;
  function names() {
    var oppEl = $('#opp-name', view), myEl = $('#my-name', view);
    if (!oppEl || !myEl) return;
    var oppColor = orientation === 'w' ? 'b' : 'w';
    oppEl.innerHTML = (oppColor === game.playerColor ? 'Tu' : esc(game.botName || ('Motore ' + game.level))) + ' <span class="captured">' + capturedHtml(chess, oppColor) + '</span>';
    myEl.innerHTML = (orientation === game.playerColor ? 'Tu' : esc(game.botName || ('Motore ' + game.level))) + ' <span class="captured">' + capturedHtml(chess, orientation) + '</span>';
  }
  function moveList() {
    var hist = chess.history({ verbose: true }), out = [];
    hist.forEach(function (m, i) {
      out.push((i % 2 === 0 ? '<span class="num">' + (i / 2 + 1) + '.</span>' : '') + '<span class="mv' + (i === hist.length - 1 ? ' cur' : '') + '">' + esc(sanIt(m.san)) + '</span>');
    });
    var el = $('#game-moves', view);
    if (!el) return;
    var wasNear = listNearBottom(el);
    el.innerHTML = out.join(' ') || '<span class="muted">Nessuna mossa ancora</span>';
    autoscrollList(el, wasNear);
  }
  function persist(force) {
    if (!ct.alive()) return;
    if (over && !force) return; /* niente resurrezione di partite finite/scartate */
    game.movesUci = chess.history({ verbose: true }).map(moveUci);
    game.fen = chess.fen(); game.startFen = startFenOf(game); game.fromFenStart = game.startFen;
    game.pgn = pgnOfGame(game); game.orientation = board.orientation;
    game.clocks = clocks ? { w: clocks.w, b: clocks.b } : null;
    game.clockSavedAt = clocks ? now() : null;
    if (clocks) game.pgn = '[ClockSavedAt "' + game.clockSavedAt + '"]\n' + game.pgn;
    lastTick = now();
    state.currentGame = game; save();
  }
  function syncEvalbarOrientation() {
    var bar = $('#evalbar', view);
    if (bar) bar.classList.toggle('flipped',
      (board ? board.orientation : orientation) === 'b');
  }
  function refresh(last, evalOpts) {
    syncEvalbarOrientation();
    board.setPosition(chess, last || null);
    names(); moveList(); drawClocks();
    if (typeof syncUndo === 'function') syncUndo();
    if (training) updateEval(evalOpts);
  }
  function drawClocks() {
    var oppColor = orientation === 'w' ? 'b' : 'w';
    var co = $('#clock-opp', view), cm = $('#clock-me', view);
    if (!co || !cm) return;
    co.textContent = clocks ? fmtClock(clocks[oppColor]) : '∞';
    cm.textContent = clocks ? fmtClock(clocks[orientation]) : '∞';
    co.classList.toggle('active', !over && chess.turn() === oppColor);
    cm.classList.toggle('active', !over && chess.turn() === orientation);
    co.classList.toggle('low', !!clocks && clocks[oppColor] < 30000);
    cm.classList.toggle('low', !!clocks && clocks[orientation] < 30000);
    /* Aria-label per colore (flip incluso), aggiornato solo se cambia:
       niente churn per lo screen reader a ogni tick. */
    [[co, oppColor], [cm, orientation]].forEach(function (pair) {
      var label = clocks
        ? 'Tempo ' + (pair[1] === game.playerColor ? 'tuo' : 'avversario') +
          ' (' + (pair[1] === 'w' ? 'Bianco' : 'Nero') + '): ' + fmtClock(clocks[pair[1]])
        : 'Orologio disattivato';
      if (pair[0].getAttribute('aria-label') !== label)
        pair[0].setAttribute('aria-label', label);
    });
    /* Annuncio a 30s/10s del PROPRIO tempo, ri-armato se l'incremento
       lo riporta sopra soglia+isteresi, solo col mio orologio in corsa. */
    if (clocks && clocks[game.playerColor] > 35000) clockAnnounced30 = false;
    if (clocks && clocks[game.playerColor] > 15000) clockAnnounced10 = false;
    if (clocks && !over && chess.history().length && chess.turn() === game.playerColor) {
      var mine = clocks[game.playerColor];
      if (mine <= 10000 && !clockAnnounced10) {
        clockAnnounced10 = clockAnnounced30 = true;
        announce('Ti restano 10 secondi.');
      } else if (mine <= 30000 && !clockAnnounced30) {
        clockAnnounced30 = true;
        announce('Ti restano 30 secondi.');
      }
    }
  }
  var clockTimer = setInterval(function () {
    if (!ct.alive()) { clearInterval(clockTimer); return; }
    if (!clocks || over) { lastTick = now(); return; }
    var t = now(), dt = t - lastTick; lastTick = t;
    if (chess.history().length === 0) return;
    clocks[chess.turn()] -= dt;
    if (clocks[chess.turn()] <= 0) {
      clocks[chess.turn()] = 0;
      var loser = chess.turn();
      finish(loser === 'w' ? '0-1' : '1-0', loser === game.playerColor ? 'Tempo scaduto: hai perso.' : 'Tempo scaduto per il motore: hai vinto!');
    }
    drawClocks();
  }, 200);
  function updateEval(opts) {
    opts = opts || {};
    var bar = $('#evalbar', view); if (!bar || !engineReady()) return;
    syncEvalbarOrientation();
    /* Eval profonda solo al tuo turno: non deve ritardare la mossa del motore
       nella coda seriale; si aggiorna appena tocca a te. Alla ripresa
       (opts.force) pero' ricalcola subito anche fuori turno, rapida:
       mai restare sul placeholder/0.0 di una posizione ripresa. */
    var myTurn = chess.turn() === game.playerColor;
    var evalBox0 = $('#eval-line', view);
    if (evalBox0) {
      /* Mai linea stantia di un'altra posizione/turno: fuori turno
         o eval rapida si nasconde, al proprio turno si marca il
         ricalcolo finche' la nuova linea non arriva. */
      if (!evalMax || !myTurn) evalBox0.style.display = 'none';
      else {
        evalBox0.style.display = '';
        evalBox0.innerHTML = '<div class="fb-title">🔥 Valutazione profonda (2 s)</div>' +
          '<span class="spin"></span> Ricalcolo sulla posizione corrente…';
      }
    }
    if (evalMax && !myTurn && !opts.force) return;
    var token = ++evalToken, fen = chess.fen();
    function retryOnce() {
      if (!opts.force || opts.retried) return;
      setTimeout(function () {
        if (!over && ct.alive() && chess.fen() === fen)
          updateEval({ force: true, retried: true });
      }, 800);
    }
    analyze(fen, { movetime: evalMax && myTurn ? 2000 : 350, multipv: 1 }).then(function (r) {
      if (token !== evalToken || over || !ct.alive() || chess.fen() !== fen) return;
      var line = r.lines && r.lines[0];
      if (!line || r.cancelled) {
        var boxFail = $('#eval-line', view);
        if (boxFail) boxFail.style.display = 'none';
        retryOnce(); return;
      }
      var wp = winPct(cpOfLine(line));
      var part = bar.querySelector('.white-part'), lab = $('#eval-label', view);
      if (part) part.style.height = wp + '%';
      if (lab) lab.textContent = line.mate === 0 ? 'Matto'
        : line.mate != null ? ((line.mate > 0 ? '+M' : '\u2212M') + Math.abs(line.mate))
        : line.cp == null ? '…'
        : ((line.cp >= 0 ? '+' : '−') + Math.abs(line.cp / 100).toFixed(1).replace('.', ','));
      /* Evalbar leggibile da screen reader (role=img): etichetta
         riscritta solo quando il valore cambia davvero. */
      var evalLabel = line.mate === 0 ? 'Valutazione: matto'
        : line.mate != null ? 'Valutazione: matto in ' + Math.abs(line.mate) +
            ' per il ' + (line.mate > 0 ? 'Bianco' : 'Nero')
        : line.cp == null ? 'Valutazione: in calcolo'
        : 'Valutazione: ' + (line.cp >= 0 ? '+' : '−') +
            Math.abs(line.cp / 100).toFixed(1).replace('.', ',') + ' (' +
            (Math.abs(line.cp) < 50 ? 'pari'
              : line.cp > 0 ? 'Bianco meglio' : 'Nero meglio') + ')';
      if (bar.getAttribute('aria-label') !== evalLabel)
        bar.setAttribute('aria-label', evalLabel);
      var box = $('#eval-line', view);
      if (box) {
        if (evalMax && chess.turn() === game.playerColor) {
          var pv = pvSanList(fen, line.pv || (r.bestmove ? [r.bestmove] : []), 8);
          box.style.display = '';
          box.innerHTML = '<div class="fb-title">🔥 Valutazione profonda (2 s)' +
            (line.depth ? ' · profondità ' + esc(line.depth) : '') + '</div>' +
            esc(evalText(line.cp, line.mate)) +
            (pv.length ? '<br>Linea migliore: <strong>' + esc(pv.join(' ')) + '</strong>' : '');
        } else box.style.display = 'none';
      }
    }).catch(function () {
      if (token === evalToken) {
        var boxErr = $('#eval-line', view);
        if (boxErr) boxErr.style.display = 'none';
      }
      retryOnce();
    });
  }
  function say(html, cls) {
    if (!ct.alive() || !msg) return;
    var cn = 'feedback ' + (cls || '');
    /* game-msg e' aria-live: stesso contenuto non si ri-annuncia. */
    if (msg.className === cn && msg.innerHTML === html) return;
    msg.className = cn; msg.innerHTML = html;
  }
  function renderMaiaInfo() {
    var box = $('#maia-line', view);
    if (!box) return;
    if (training && maiaInfoHtml) { box.style.display = ''; box.innerHTML = maiaInfoHtml; }
    else box.style.display = 'none';
  }
  function statusText(note) {
    if (over) return;
    say(chess.turn() === game.playerColor
      ? '<div class="fb-title">Tocca a te</div>' + (note ? esc(note) + '<br>' : '') + (training ? 'Prima di muovere: scacchi, catture, minacce, pezzi indifesi?' : 'Partita seria: fidati del tuo calcolo.') +
        (lastEngineInfo ? '<br><span class="muted small">' + esc(lastEngineInfo) + '</span>' : '')
      : '<div class="fb-title"><span class="spin"></span> ' +
        (game.engineMax ? 'Stockfish Max calcola a piena forza (' + (game.engineMaxMs / 1000) + ' s)…'
          : game.maia ? esc(game.botName) + ' pensa come un umano…'
          : 'Il motore pensa…') + '</div>' + (note ? esc(note) + '<br>' : '') +
        (lastEngineInfo ? '<span class="muted small">' + esc(lastEngineInfo) + '</span>' : ''));
  }
  function userMove(from, to, promo) {
    if (over || busy || !ct.alive()) return Promise.resolve(false);
    var uci = from + to + (promo || '');
    var fenBefore = chess.fen();
    var clone = tryChess(fenBefore); var mv;
    try { mv = applyUci(clone, uci); } catch (e) { return Promise.resolve(false); }
    var commit = function () {
      if (over || !ct.alive()) return false;
      applyUci(chess, uci);
      if (clocks && TIME_CONTROLS[game.tc]) clocks[game.playerColor] += TIME_CONTROLS[game.tc].inc;
      hintLevel = 0; board.setArrows([]); board.hintSquare = null;
      feedback(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move');
      persist(); refresh(mv);
      if (!checkGameEnd()) { statusText(); engineTurn(); }
      return true;
    };
    if (clone.isCheckmate()) return Promise.resolve(commit());
    var terminalDraw = clone.isStalemate() || clone.isDraw();
    if (!terminalDraw) {
      /* Triplice ripetizione: il clone da FEN ha perso la storia e
         non la vede. Si ricostruiscono le posizioni dalla partita
         vera (mosse già giocate) + la mossa candidata. */
      var histPos = chess.history({ verbose: true });
      var allPos = histPos.length
        ? [histPos[0].before].concat(histPos.map(function (m) { return m.after; }))
        : [fenBefore];
      allPos.push(clone.fen());
      var repFlags = repetitionFlags(allPos);
      if (repFlags[repFlags.length - 1]) terminalDraw = true;
    }
    if (training && settings().antiBlunder && engineReady()) {
      busy = true; syncUndo(); say('<div class="fb-title"><span class="spin"></span> Controllo la mossa…</div>');
      /* Deadline DURA 6 s per l'intero controllo: le due analyze
         sono in coda seriale e con Stockfish guasto l'init in serie
         bloccava la mossa >100 s. Scaduti i 6 s (o senza dati
         affidabili) la mossa passa: mai "Controllo la mossa…" eterno. */
      var antiBlunderCheck = Promise.all([
        analyze(fenBefore, { movetime: 450, multipv: 1, deadlineMs: 6000 }),
        analyze(clone.fen(), { movetime: 450, multipv: 1, deadlineMs: 6000 })
      ]);
      var antiBlunderTimeout = new Promise(function (resolve) {
        setTimeout(function () { resolve(null); }, 6000);
      });
      return Promise.race([antiBlunderCheck, antiBlunderTimeout])
      .then(function (res) {
        busy = false; syncUndo();
        if (over || !ct.alive()) return false; /* partita finita/scartata nel frattempo: niente modale ne' mosse */
        if (!res || !res[0] ||
            !(res[0].lines && res[0].lines[0]) ||
            res[0].timeout || res[0].cancelled ||
            (!terminalDraw && (!res[1] ||
              !(res[1].lines && res[1].lines[0]) ||
              res[1].timeout || res[1].cancelled)))
          return commit(); /* timeout/dati assenti: lascia passare */
        /* Motori diversi o una linea degraded/bound: il confronto
           best-vs-after non e' affidabile, niente modale (come
           timeout/cancelled): la mossa passa. */
        var lineBefore = res[0].lines[0];
        var lineAfter = terminalDraw ? null : res[1].lines[0];
        if (res[0].degraded || res[0].degradedRetry || lineBefore.bound ||
            (!terminalDraw && ((res[0].engine || null) !== (res[1].engine || null) ||
              res[1].degraded || res[1].degradedRetry || lineAfter.bound)))
          return commit();
        var bestCp = cpOfLine(res[0].lines && res[0].lines[0]);
        /* Stallo/patta regalata: nessuna linea dopo, eval 0 da
           confrontare con la migliore (prima passava in silenzio). */
        var afterCp = terminalDraw ? 0
          : cpOfLine(res[1].lines && res[1].lines[0]);
        var wpBest = game.playerColor === 'w' ? winPct(bestCp) : 100 - winPct(bestCp);
        var wpAfter = game.playerColor === 'w' ? winPct(afterCp) : 100 - winPct(afterCp);
        var loss = wpBest - wpAfter;
        var bestUci = res[0].bestmove;
        var mateAfter = terminalDraw ? null : (res[1].lines[0] || {}).mate;
        if (mateAfter != null && ((game.playerColor === 'w' && mateAfter > 0) ||
            (game.playerColor === 'b' && mateAfter < 0))) return commit();
        if (loss > 18 && bestUci && bestUci !== uci) {
          var expl = explainSafe({ fenBefore: fenBefore, playedUci: uci, bestUci: bestUci, cpBefore: bestCp, cpAfter: afterCp,
            mateBest: (res[0].lines[0] || {}).mate != null ? res[0].lines[0].mate : null,
            mateAfter: mateAfter,
            pvBest: (res[0].lines[0] || {}).pv,
            pvPlayed: [uci].concat(terminalDraw ? [] : ((res[1].lines[0] || {}).pv || [])) });
          return confirmModal('Sicuro? ⚠',
            'Con <strong>' + esc(sanIt(mv.san)) + '</strong> ' +
            (terminalDraw ? 'la partita finisce patta subito (stallo/patta/ripetizione): ' : '') +
            'perdi circa il ' + Math.round(loss) + '% di probabilità di vittoria.' +
            (expl ? '<br><br>' + esc(expl.body || expl.title || '') : '') +
            '<br><br>Vuoi ripensarci o giocare comunque?', 'Gioca comunque').then(function (ok) {
              if (over || !ct.alive()) return false;
              if (ok) return commit();
              statusText(); board.render(); return false;
            });
        }
        return commit();
      }).catch(function () { busy = false; syncUndo(); if (over || !ct.alive()) return false; return commit(); });
    }
    return Promise.resolve(commit());
  }
  function engineRetrySay(text) {
    var drawB0 = $('#btn-draw', view); if (drawB0) drawB0.disabled = true;
    /* Motore muto/illegale: mai partita bloccata senza uscita. */
    say('<div class="fb-title">⚠ ' + esc(text) + '</div>' +
      '<div style="margin-top:10px"><button class="btn primary" id="engine-retry">↻ Riprova motore</button></div>', 'bad');
    var rb = $('#engine-retry', view);
    if (rb) rb.onclick = function () { if (!over && ct.alive()) engineTurn(); };
  }
  function engineTurn(note) {
    if (over || chess.turn() === game.playerColor) return;
    var drawB2 = $('#btn-draw', view); if (drawB2) drawB2.disabled = false;
    busy = true; syncUndo(); statusText(note); board.render();
    var started = now(), fenAtStart = chess.fen();
    var maiaGate = progressGate(10);
    var movePromise = game.maia
      ? maiaPredictMove(fenAtStart, game.maiaElo, settings().level, function (pct) {
          if (ct.alive() && !over && maiaGate(pct)) say('<div class="fb-title"><span class="spin"></span> Scarico il modello Maia… ' + pct + '%</div>');
        }).then(function (r) { r.maia = true; return r; })
      : game.engineMax
      ? bestMoveFull(fenAtStart, game.engineMaxMs)
      : bestMove(fenAtStart, game.level, game.botStyle || null)
          .then(function (uci) { return uci ? { uci: uci } : null; });
    movePromise.then(function (res) {
      var uci = res && res.uci;
      if (game.maia && res && res.maia) {
        var pctChosen = Math.round((res.prob || 0) * 100);
        lastEngineInfo = 'Ultima mossa: ' + game.botName + ' ✓' +
          (training && pctChosen ? ' (scelta umana: ' + res.san + ', ' + pctChosen + '%)' : '');
        if (training) {
          var topHtml = (res.top || []).map(function (t) {
            return '<span class="chip' + (t.uci === res.uci ? ' good' : '') + '">' +
              esc(t.san) + ' ' + Math.round(t.prob * 100) + '%</span>';
          }).join(' ');
          var wdlHtml = res.wdl
            ? '<br>Valutazione umana per ' + esc(game.botName) + ': vittoria ' +
              Math.round(res.wdl.w * 100) + '% · patta ' + Math.round(res.wdl.d * 100) +
              '% · sconfitta ' + Math.round(res.wdl.l * 100) + '%'
            : '';
          maiaInfoHtml = '<div class="fb-title">🧠 Mosse umane probabili per ' + esc(game.botName) + '</div>' +
            topHtml + wdlHtml +
            '<br><span class="muted small">Ha giocato <strong>' + esc(res.san) + '</strong>: ' +
            'campionata dalla distribuzione umana, non sempre la più probabile.</span>';
        }
      }
      syncEngineLabel();
      var usedFallback = !game.maia && ((res && res.engine === 'fallback') ||
        (CC.engine && CC.engine.lastEngine && CC.engine.lastEngine() === 'fallback'));
      if (usedFallback) {
        var ferr = CC.engine && CC.engine.lastEngineError ? CC.engine.lastEngineError() : null;
        lastEngineInfo = '⚠ Ultima mossa dal motore di riserva, non Stockfish' +
          (ferr ? ' (' + engineErrorText(ferr) + ')' : '') +
          '. Riprovo Stockfish alla prossima mossa.';
      } else if (!game.engineMax && !game.maia) {
        lastEngineInfo = 'Ultima mossa: Stockfish ✓';
      }
      if (game.engineMax && res) {
        var bits = [];
        if (res.depth) bits.push('profondità ' + res.depth);
        var et = evalText(res.cp, res.mate);
        if (et) bits.push('valutazione ' + et);
        if (res.engine === 'fallback') bits.push('motore interno di riserva, non Stockfish');
        else if (res.degraded) bits.push('piena forza dedicata non disponibile: analisi lunga senza indebolimento');
        lastEngineInfo = bits.length
          ? (usedFallback ? '⚠ ' : '') + 'Ultima mossa ' +
            (usedFallback ? 'motore di riserva' : 'Stockfish Max') + ': ' + bits.join(' · ') +
            (usedFallback ? '. Riprovo Stockfish alla prossima mossa.' : '')
          : lastEngineInfo;
      }
      var wait = Math.max(0, 350 - (now() - started));
      setTimeout(function () {
        busy = false; syncUndo();
        if (over || !ct.alive() || chess.fen() !== fenAtStart) return;
        if (!uci) {
          if (!checkGameEnd()) engineRetrySay('Il motore non ha risposto.');
          return;
        }
        var mv;
        try { mv = applyUci(chess, uci); } catch (e) {
          engineRetrySay('Il motore ha proposto una mossa non valida.');
          return;
        }
        var opp = game.playerColor === 'w' ? 'b' : 'w';
        if (clocks && TIME_CONTROLS[game.tc]) clocks[opp] += TIME_CONTROLS[game.tc].inc;
        feedback(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move');
        persist(); refresh(mv); renderMaiaInfo();
        if (!checkGameEnd()) {
          /* game-msg aria-live annuncia gia': niente announce duplicato */
          statusText('Avversario: ' + sanIt(mv.san) +
            (chess.inCheck() ? ', scacco' : '') + '.');
        }
      }, wait);
    }).catch(function (e) {
      busy = false; syncUndo();
      if (over || !ct.alive()) return;
      if (game.maia) {
        var drawB1 = $('#btn-draw', view); if (drawB1) drawB1.disabled = true;
        say('<div class="fb-title">⚠ Maia non disponibile</div>' +
          esc(e && e.message ? e.message : 'Download o inferenza Maia falliti') +
          '. Non uso Stockfish al suo posto.' +
          '<div style="margin-top:10px"><button class="btn primary" id="maia-retry">↻ Riprova Maia</button></div>', 'bad');
        var rb = $('#maia-retry', view);
        if (rb) rb.onclick = function () { if (!over && ct.alive()) engineTurn(); };
      } else {
        engineRetrySay('Motore non disponibile.');
      }
    });
  }
  function checkGameEnd() {
    if (chess.isCheckmate()) {
      var winner = chess.turn() === 'w' ? 'b' : 'w';
      finish(winner === 'w' ? '1-0' : '0-1', winner === game.playerColor ? 'Scacco matto: hai vinto! 🏆' : 'Scacco matto: ha vinto ' + (game.botName || 'il motore') + '.');
      return true;
    }
    if (chess.isStalemate()) { finish('1/2-1/2', 'Stallo: patta.'); return true; }
    if (chess.isThreefoldRepetition()) { finish('1/2-1/2', 'Patta per ripetizione.'); return true; }
    if (chess.isInsufficientMaterial()) { finish('1/2-1/2', 'Patta per materiale insufficiente.'); return true; }
    if (chess.isDraw()) { finish('1/2-1/2', 'Patta (regola delle 50 mosse).'); return true; }
    return false;
  }
  function finish(result, text) {
    if (over || !ct.alive()) return; over = true; busy = false; syncUndo();
    if (activeClockFlush === syncClockForSave) activeClockFlush = null;
    closeModal(); /* sopprimi modali pendenti (anti-blunder/promozione) */
    persist(true);
    var saved = { id: game.id || uid(), date: now(), playerColor: game.playerColor, level: game.level,
      mode: game.mode, result: result, startFen: startFenOf(game), fromFenStart: startFenOf(game), pgn: '',
      movesUci: chess.history({ verbose: true }).map(moveUci),
      grade: null, opening: null, hintsUsed: game.hintsUsed || 0, botId: game.botId || null, botName: game.botName || null, botStyle: game.botStyle || null,
      engineMax: !!game.engineMax, engineMaxMs: game.engineMax ? game.engineMaxMs : null,
      maia: !!game.maia, maiaElo: game.maia ? game.maiaElo : null,
      white: game.playerColor === 'w' ? 'Tu' : (game.botName || 'Motore'),
      black: game.playerColor === 'b' ? 'Tu' : (game.botName || 'Motore') };
    try { var ecoF = ecoMatch(saved.movesUci);
      if (ecoF) saved.opening = { eco: ecoF.code, name: ecoF.name }; } catch (e) {}
    saved.pgn = pgnOfGame(saved);
    if (CC.store && CC.store.addGame) { try { CC.store.addGame(state, saved); } catch (e) { state.games.push(saved); } }
    else state.games.push(saved);
    state.currentGame = null;
    var botMsg = '';
    if (game.botId) {
      var bot = botById(game.botId), lad = botLadder();
      var playerWon = (result === '1-0' && game.playerColor === 'w') || (result === '0-1' && game.playerColor === 'b');
      if (bot && playerWon) {
        if (lad.beaten.indexOf(bot.id) < 0) lad.beaten.push(bot.id);
        var idx = BOTS.indexOf(bot);
        if (idx + 1 < BOTS.length && lad.unlocked < idx + 2) {
          lad.unlocked = idx + 2;
          botMsg = '<br>🔓 Hai sbloccato ' + esc(BOTS[idx + 1].name) + '!';
        } else if (idx === BOTS.length - 1) botMsg = '<br>👑 Scala completata: sei il campione!';
      }
    }
    save(true);
    /* Niente announce: game-msg aria-live dice gia' esito+risultato */
    say('<div class="fb-title">' + esc(text) + '</div>Risultato: ' + esc(result) + botMsg +
      '<div class="grid2" style="margin-top:12px"><button class="btn primary" id="end-analyze">Analizza con voto</button>' +
      '<button class="btn" id="end-new">Nuova partita</button></div>' +
      ((game.botId || game.engineMax || game.maia) ? '<button class="btn block" id="end-rematch" style="margin-top:8px">↻ Rivincita contro ' + esc(game.botName || 'il bot') + '</button>' : ''),
      result === '1/2-1/2' ? 'warn' : 'good');
    var ea = $('#end-analyze', view), en = $('#end-new', view), er = $('#end-rematch', view);
    if (ea) ea.onclick = function () { go('analisi', { game: saved }); };
    if (en) en.onclick = function () { go('gioca'); };
    if (er) er.onclick = function () {
      if (game.maia) {
        var mcolor = game.playerColor === 'w' ? 'b' : 'w';
        var mg = { id: 'maia' + game.maiaElo + '-' + uid(), playerColor: mcolor, level: game.maiaElo,
          mode: game.mode, tc: 'nessuno', fen: null, startFen: null, pgn: '', movesUci: [],
          clocks: null, hintsUsed: 0, startedAt: now(), orientation: mcolor,
          maia: true, maiaElo: game.maiaElo, botName: 'Maia ' + game.maiaElo };
        state.currentGame = mg; save(true); renderGame(view, mg); return;
      }
      if (game.engineMax) {
        var color = game.playerColor === 'w' ? 'b' : 'w';
        var ng = { id: 'max' + game.engineMaxMs + '-' + uid(), playerColor: color, level: 2800,
          mode: game.mode, tc: 'nessuno', fen: null, startFen: null, pgn: '', movesUci: [],
          clocks: null, hintsUsed: 0, startedAt: now(), orientation: color,
          engineMax: true, engineMaxMs: game.engineMaxMs, botName: 'Stockfish 19 Max' };
        state.currentGame = ng; save(true); renderGame(view, ng); return;
      }
      var b = botById(game.botId); if (b) startBotGame(b, game.playerColor === 'w' ? 'b' : 'w');
    };
    ['btn-hint', 'btn-undo', 'btn-draw', 'btn-resign', 'btn-eval-max'].forEach(function (id) {
      var b = $('#' + id, view); if (b) b.disabled = true;
    });
    /* Focus sul controllo appena disabilitato (Patta accettata,
       Abbandona dalla modale): va sulla CTA di fine partita,
       come puzzle/finale/errore. Focus altrove: non si ruba. */
    focusCtaIfLost($('#end-analyze', view));
    var evalBoxEnd = $('#eval-line', view);
    if (evalBoxEnd) evalBoxEnd.style.display = 'none';
    board.render(); drawClocks();
    /* Fine partita: un aggiornamento rimandato può partire ora
       (breve attesa: se l'utente chiede subito la rivincita, il
       manager vede la nuova partita attiva e rimanda ancora). */
    if (swUpdateManager) swUpdateManager.scheduleAfterGame();
  }
  var evalMaxBtn = $('#btn-eval-max', view);
  if (evalMaxBtn) evalMaxBtn.onclick = function () {
    evalMax = !evalMax;
    evalToken++; /* invalida analisi in corso con la vecchia profondità */
    evalMaxBtn.classList.toggle('primary', evalMax);
    evalMaxBtn.setAttribute('aria-pressed', String(evalMax));
    var box = $('#eval-line', view);
    if (box && !evalMax) box.style.display = 'none';
    toast(evalMax ? '🔥 Eval max attiva: 2 s a posizione, linea migliore visibile.'
      : 'Eval rapida attiva.');
    if (!over) updateEval({ force: true });
  };
  var hintBtn = $('#btn-hint', view);
  if (hintBtn) hintBtn.onclick = function () {
    if (over) { toast('Partita finita: il consiglio non serve più.'); return; }
    if (busy || hintBusy) { toast('Aspetta un attimo: il motore sta già calcolando.'); return; }
    if (chess.turn() !== game.playerColor) { toast('Tocca al motore: il consiglio arriva al tuo turno.'); return; }
    if (hintLevel >= 3) {
      /* Gia' al massimo: niente ri-analisi ne' hintsUsed gonfiato. */
      toast('Consiglio già al massimo (3/3): la mossa è già indicata.');
      return;
    }
    hintBusy = true;
    if (!engineReady()) { hintBusy = false; toast('Motore non disponibile per i consigli.'); return; }
    /* Contato solo se davvero mostrato: livello/contatore salgono
       dopo il controllo anti-stale, non alla richiesta. */
    var hintFen = chess.fen(), hintLvl = Math.min(3, hintLevel + 1);
    say('<div class="fb-title"><span class="spin"></span> Cerco un consiglio…</div>');
    analyze(hintFen, { movetime: 700, multipv: 3 }).then(function (r) {
      hintBusy = false;
      /* Anti-stale: se la posizione e' cambiata (mossa/undo) mentre
         il motore calcolava, freccia e testo vecchi non si applicano. */
      if (over || !ct.alive() || chess.fen() !== hintFen ||
          chess.turn() !== game.playerColor) return;
      var best = r.bestmove;
      if (!best || r.cancelled) { say('Consiglio non disponibile ora.', 'bad'); return; }
      hintLevel = hintLvl; game.hintsUsed = (game.hintsUsed || 0) + 1; persist();
      var text = null;
      if (CC.coach && CC.coach.hintFor) { try { text = CC.coach.hintFor(hintFen, best, hintLvl); } catch (e) {} }
      if (hintLvl === 1) say('<div class="fb-title">Consiglio 1/3</div>' + esc(text || 'Cerca scacchi, catture e minacce: c’è una mossa nettamente migliore.'), 'warn');
      else if (hintLvl === 2) {
        board.hintSquare = best.slice(0, 2); board.render();
        say('<div class="fb-title">Consiglio 2/3</div>' + esc(text || ('Il pezzo da muovere è in ' + best.slice(0, 2) + '.')), 'warn');
      } else {
        board.setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4) }]);
        var hintMate = (r.lines[0] || {}).mate != null ? r.lines[0].mate : null;
        var expl = explainSafe({ fenBefore: hintFen, playedUci: best, bestUci: best, cpBefore: cpOfLine(r.lines && r.lines[0]), cpAfter: cpOfLine(r.lines && r.lines[0]), mateBest: hintMate, mateAfter: hintMate, pvBest: (r.lines[0] || {}).pv });
        say('<div class="fb-title">Consiglio 3/3: ' + esc(sanOfUci(hintFen, best)) + '</div>' + esc(text || (expl && (expl.body || expl.title)) || 'È la mossa preferita dal motore: segui la freccia e poi chiediti perché funziona.'), 'warn');
      }
    }).catch(function () { hintBusy = false; if (!over && ct.alive()) say('Consiglio non disponibile ora.', 'bad'); });
  };
  var undoBtn = $('#btn-undo', view);
  function hasPlayerMove() {
    return chess.history({ verbose: true }).some(function (m) { return m.color === game.playerColor; });
  }
  function syncUndo() { if (undoBtn) undoBtn.disabled = over || busy || !hasPlayerMove(); }
  if (undoBtn) undoBtn.onclick = function () {
    if (busy || over || !ct.alive()) return;
    if (!hasPlayerMove()) { toast('Nessuna tua mossa da annullare: aspetta la prima mossa del motore e gioca la tua.'); syncUndo(); return; }
    var undone = 0;
    var incMs = (clocks && TIME_CONTROLS[game.tc]) ? TIME_CONTROLS[game.tc].inc : 0;
    while (chess.history().length && undone < 2) {
      var histNow = chess.history({ verbose: true });
      var undoneColor = histNow.length ? histNow[histNow.length - 1].color : null;
      chess.undo(); undone++;
      /* Niente farming dell'incremento: ogni semimossa annullata
         restituisce il suo incremento (il tempo pensato resta speso). */
      if (incMs && undoneColor) clocks[undoneColor] = Math.max(0, clocks[undoneColor] - incMs);
      if (chess.turn() === game.playerColor) break;
    }
    board.setArrows([]); board.hintSquare = null; hintLevel = 0;
    lastEngineInfo = ''; maiaInfoHtml = ''; renderMaiaInfo();
    persist(); refresh(chess.history({ verbose: true }).slice(-1)[0] || null); syncUndo();
    var lastLeft = chess.history({ verbose: true }).slice(-1)[0];
    var undoNote = 'Mossa annullata.' + (lastLeft ? ' Ultima mossa rimasta: ' + sanIt(lastLeft.san) + '.' : ' Nessuna mossa in partita.');
    if (chess.turn() !== game.playerColor) engineTurn(undoNote);
    else statusText(undoNote);
  };
  $('#btn-flip', view).onclick = function () { board.flip(); orientation = board.orientation; syncEvalbarOrientation(); persist(); names(); drawClocks(); };
  $('#btn-draw', view).onclick = function () {
    if (!ct.alive()) return;
    if (over) { toast('Partita finita: niente patta da proporre.'); return; }
    if (busy) { toast('Aspetta un attimo: il motore sta già calcolando.'); return; }
    if ($('#engine-retry', view) || $('#maia-retry', view)) {
      toast('Prima riprova il motore: la proposta di patta cancellerebbe il pulsante Riprova.');
      return;
    }
    if (chess.history().length < 20) { say('<div class="fb-title">Troppo presto per la patta</div>Il motore non accetta proposte prima della mossa 10: gioca la posizione.', 'warn'); return; }
    if (!engineReady()) { toast('Motore non disponibile per valutare la patta.'); return; }
    var drawFen = chess.fen();
    busy = true; syncUndo();
    say('<div class="fb-title"><span class="spin"></span> Il motore valuta la proposta…</div>');
    analyze(drawFen, { movetime: 600, multipv: 1 }).then(function (r) {
      busy = false; syncUndo();
      /* Anti-stale: niente finish() su una posizione gia' superata. */
      if (over || !ct.alive() || chess.fen() !== drawFen) return;
      var line = r && r.lines && r.lines[0];
      if (!line || r.cancelled || r.timeout || r.degraded ||
          r.degradedRetry || line.bound) {
        say('<div class="fb-title">Valutazione non riuscita</div>Il motore non ha dato un giudizio affidabile: la partita continua, riprova tra qualche mossa.', 'warn');
        return;
      }
      var cp = cpOfLine(line);
      var wpEngine = game.playerColor === 'w' ? 100 - winPct(cp) : winPct(cp);
      if (wpEngine <= 55) finish('1/2-1/2', 'Il motore accetta la patta. 🤝');
      else { say('<div class="fb-title">Patta rifiutata</div>Il motore si sente in vantaggio e vuole continuare.', 'warn'); }
    }).catch(function () {
      busy = false; syncUndo();
      if (ct.alive() && !over) toast('Valutazione non riuscita.');
    });
  };
  $('#btn-resign', view).onclick = function () {
    if (over) { toast('Partita già finita.'); return; }
    if (busy) { toast('Aspetta un attimo: il motore sta già calcolando.'); return; }
    confirmModal('Abbandonare?', 'La partita verrà salvata come sconfitta e potrai comunque analizzarla.', 'Abbandona').then(function (ok) {
      if (ok && !over && ct.alive()) finish(game.playerColor === 'w' ? '0-1' : '1-0', 'Hai abbandonato. Analizziamo dove è girata la partita.');
    });
  };
  $('#btn-new', view).onclick = function () {
    if (!over && chess.history().length) {
      confirmModal('Nuova partita?', 'La partita in corso resta salvata e potrai riprenderla da Oggi.', 'Vai alla nuova').then(function (ok) { if (ok && ct.alive()) { if (!over) { persist(); save(true); } go('gioca'); } });
    } else go('gioca');
  };
  refresh(chess.history({ verbose: true }).slice(-1)[0] || null, { force: true }); /* ripresa: eval ricalcolata subito */
  revealStart(view, '#game-msg');
  if (resumeFlagLoser) {
    finish(resumeFlagLoser === 'w' ? '0-1' : '1-0',
      resumeFlagLoser === game.playerColor ? 'Tempo scaduto mentre eri via: hai perso.' : 'Tempo scaduto per il motore mentre eri via: hai vinto!');
  } else if (!checkGameEnd()) { statusText(); if (chess.turn() !== game.playerColor) engineTurn(); }
}
function explainSafe(args) {
  if (!args) return null;
  var a = {}; for (var k in args) a[k] = args[k];
  if (!a.playedUci && a.uci) a.playedUci = a.uci;
  if (a.playedUci && Array.isArray(a.pvPlayed) && a.pvPlayed[0] !== a.playedUci)
    a.pvPlayed = [a.playedUci].concat(a.pvPlayed);
  if (CC.coach && CC.coach.explainMove) {
    try {
      var expl = CC.coach.explainMove(a);
      /* Il ramo 'perdita di materiale' del coach guarda solo il delta
         materiale della PV troncata, senza gate sulla valutazione:
         su una mossa di libro (1.e4, eval +0,29) diceva 'resti sotto
         di circa 2,0 pedoni'. Se la probabilità persa è minima, quel
         testo è falso: sostituiscilo con uno coerente con l'eval. */
      if (expl && expl.theme === 'materiale' &&
          /resti sotto/.test(expl.body || '') &&
          typeof a.wpLoss === 'number' && a.wpLoss <= 5) {
        var evalTxt = typeof a.cpAfter === 'number'
          ? ' La valutazione dopo la mossa è ' +
            (a.cpAfter >= 0 ? '+' : '−') +
            Math.abs(a.cpAfter / 100).toFixed(2).replace('.', ',') +
            ' per il Bianco.'
          : '';
        return { title: a.book ? 'Mossa di libro' : 'Mossa giocabile',
          body: (a.book
            ? 'È una mossa di teoria nota: non perdi materiale, la posizione resta in equilibrio.'
            : 'La differenza rispetto alla migliore è piccola: non è una perdita di materiale.') + evalTxt,
          rule: expl.rule, theme: a.book ? 'libro' : 'generico' };
      }
      return expl;
    } catch (e) { return null; }
  }
  return null;
}
function isTheoreticalDraw(chess) {
  try {
    if (chess.isInsufficientMaterial()) return true;
    var pieces = [];
    chess.board().forEach(function (row) { row.forEach(function (pc) { if (pc && pc.type !== 'k') pieces.push(pc); }); });
    if (pieces.length === 1 && (pieces[0].type === 'b' || pieces[0].type === 'n')) return true;
    /* Alfiere del colore sbagliato + pedone di torre contro re solo: patta teorica. */
    if (pieces.length === 2) {
      var bishop = pieces.filter(function (x) { return x.type === 'b'; })[0];
      var pawn = pieces.filter(function (x) { return x.type === 'p'; })[0];
      if (bishop && pawn && bishop.color === pawn.color && (pawn.square[0] === 'a' || pawn.square[0] === 'h')) {
        var promo = pawn.square[0] + (pawn.color === 'w' ? '8' : '1');
        var promoLight = ('abcdefgh'.indexOf(promo[0]) + Number(promo[1])) % 2 === 1;
        var bishopLight = ('abcdefgh'.indexOf(bishop.square[0]) + Number(bishop.square[1])) % 2 === 1;
        if (promoLight !== bishopLight) return true;
      }
    }
  } catch (e) {}
  return false;
}

/* ---------- ANALISI / PAGELLA ---------- */
function classifySafe(m) {
  if (CC.coach && CC.coach.classifyMove) { try { return CC.coach.classifyMove(m); } catch (e) {} }
  var loss = m.wpLoss || 0;
  var key = (m.isBest && !(m.bestUci && m.uci && m.bestUci !== m.uci)) ? 'migliore' : loss <= 1 ? 'buona' : loss <= 5 ? 'buona' : loss <= 10 ? 'imprecisione' : loss <= 20 ? 'errore' : 'blunder';
  var labels = { migliore: 'Migliore', buona: 'Buona', imprecisione: 'Imprecisione', errore: 'Errore', blunder: 'Blunder' };
  var symbols = { migliore: '★', buona: '✓', imprecisione: '?!', errore: '?', blunder: '??' };
  return { key: key, label: labels[key], symbol: symbols[key], wpLoss: loss };
}
function gradeSafe(analyses, color) {
  if (CC.coach && CC.coach.gradeGame) { try { return CC.coach.gradeGame(analyses, color); } catch (e) {} }
  var mine = analyses.filter(function (a) {
    return a.color === color && !a.skipped &&
      !(a.classification && a.classification.key === 'sconosciuta');
  });
  var acc = mine.length ? mine.reduce(function (s, a) { return s + a.accuracy; }, 0) / mine.length : 0;
  var blunders = mine.filter(function (a) { return a.classification && a.classification.key === 'blunder'; }).length;
  var grade = clamp(3 + (acc - 50) / 50 * 7, 0, 10);
  if (blunders === 1) grade = Math.min(grade, 7.8); else if (blunders === 2) grade = Math.min(grade, 6.8); else if (blunders >= 3) grade = Math.min(grade, 5.8);
  var counts = {}; mine.forEach(function (a) { var k = a.classification.key; counts[k] = (counts[k] || 0) + 1; });
  return { grade: Math.round(grade * 10) / 10, accuracy: Math.round(acc), acpl: 0, counts: counts,
    phases: { apertura: null, mediogioco: null, finale: null },
    critical: analyses.map(function (a, i) { return a.color === color && a.wpLoss > 12 ? i : -1; }).filter(function (i) { return i >= 0; }),
    cappedByBlunder: blunders > 0, reliable: mine.length >= 8, significantMoves: mine.length };
}
/* ---------- ANALISI PREMIUM: helper ---------- */
var CLS_ICON = { brillante: '!!', ottima: '!', migliore: '★', buona: '✓',
  imprecisione: '?!', errore: '?', blunder: '??', sconosciuta: '–' };
var CLS_LABEL = { brillante: 'Brillante', ottima: 'Ottima', migliore: 'Migliore',
  buona: 'Buona', imprecisione: 'Imprecisione', errore: 'Errore',
  blunder: 'Blunder', sconosciuta: 'Non valutata' };
var ecoIndexCache = { list: null, byKey: null };
function ecoMatch(movesUci) {
  var list = (CC.eco && Array.isArray(CC.eco)) ? CC.eco : null;
  if (!list || !movesUci || !movesUci.length) return null;
  if (ecoIndexCache.list !== list) {
    var byKey = {};
    list.forEach(function (e) {
      if (!Array.isArray(e) || typeof e[2] !== 'string') return;
      var seq = e[2].split(/\s+/).filter(Boolean);
      if (!seq.length) return;
      var key = seq.length > 1 ? seq[0] + ' ' + seq[1] : seq[0];
      (byKey[key] = byKey[key] || []).push({ code: String(e[0] || ''), name: String(e[1] || ''), seq: seq });
    });
    Object.keys(byKey).forEach(function (k) {
      byKey[k].sort(function (a, b) { return b.seq.length - a.seq.length; });
    });
    ecoIndexCache = { list: list, byKey: byKey };
  }
  var candidates = (movesUci.length > 1
    ? ecoIndexCache.byKey[movesUci[0] + ' ' + movesUci[1]] : null) ||
    ecoIndexCache.byKey[movesUci[0]] || [];
  for (var i = 0; i < candidates.length; i++) {
    var cand = candidates[i], seq = cand.seq;
    if (seq.length > movesUci.length) continue;
    var ok = true;
    for (var k = 0; k < seq.length; k++) if (seq[k] !== movesUci[k]) { ok = false; break; }
    if (ok) return { code: cand.code, name: cand.name, plies: seq.length,
      outPly: seq.length < movesUci.length ? seq.length : null };
  }
  return null;
}
function estimateEloSafe(graded) {
  if (!graded || graded.significantMoves === 0) return null;
  if (CC.coach && CC.coach.estimateElo) {
    try { return CC.coach.estimateElo(graded.accuracy, graded.acpl, graded.significantMoves || graded.moves || 20); } catch (e) {}
  }
  return null;
}
/* Record vecchi (pre-persistenza identità): recupera bot/Maia/Max da
   id codificato e source/sourceId/timeClass da header PGN, così badge
   e nomi restano giusti anche per la cronologia già salvata. */
function normalizeGameIdentity(g) {
  if (!isObj(g)) return g;
  var id = typeof g.id === 'string' ? g.id : '';
  if (!g.maia) {
    var mm = id.match(/^maia(600|700|800|900|1000|1100|1200|1300|1400|1500|1600|1700|1800|1900|2000|2100|2200|2300|2400|2500|2600)-/);
    if (mm) { g.maia = true; g.maiaElo = Number(mm[1]); }
  }
  if (g.maia && !g.botName) g.botName = 'Maia ' + (g.maiaElo || g.level || '');
  if (!g.engineMax) {
    var xm = id.match(/^max(1000|3000|5000|10000)-/);
    if (xm) { g.engineMax = true; g.engineMaxMs = Number(xm[1]); }
  }
  if (g.engineMax && !g.botName) g.botName = 'Stockfish 19 Max';
  if (!g.botId && id.indexOf('bot-') === 0 && typeof BOTS !== 'undefined') {
    var bot = BOTS.filter(function (b) { return id.indexOf('bot-' + b.id + '-') === 0; })[0];
    if (bot) { g.botId = bot.id; g.botName = g.botName || bot.name; g.botStyle = g.botStyle || bot.style; }
  }
  if (!g.source) g.source = pgnMetaHeader(g, 'Source') || null;
  if (!g.sourceId) g.sourceId = pgnMetaHeader(g, 'SourceId') || null;
  if (!g.timeClass) g.timeClass = pgnMetaHeader(g, 'TimeClass') || null;
  return g;
}
function analysisNames(game) {
  normalizeGameIdentity(game);
  var imported = game.mode === 'importata' || game.level === 'importata';
  var engineName = game.botName || ('Motore' + (typeof game.level === 'number' ? ' ' + game.level : ''));
  var w = game.white || pgnHeaderOf(game, 'White') || null;
  var b = game.black || pgnHeaderOf(game, 'Black') || null;
  if (!w) w = imported ? 'Bianco' : (game.playerColor === 'b' ? engineName : 'Tu');
  if (!b) b = imported ? 'Nero' : (game.playerColor === 'b' ? 'Tu' : engineName);
  return { w: String(w).slice(0, 40), b: String(b).slice(0, 40) };
}
function defaultAnalysisSide(game, names) {
  if (game.mode === 'amico' && (game.playerColor === 'w' || game.playerColor === 'b')) return game.playerColor;
  var mine = /^(tu|io)$/i;
  if (mine.test(names.w)) return 'w';
  if (mine.test(names.b)) return 'b';
  if (game.mode !== 'importata' && game.level !== 'importata' &&
      (game.playerColor === 'w' || game.playerColor === 'b')) return game.playerColor;
  return 'w';
}
function slimAnalysisCache(analyses, ms, eco, meta) {
  meta = meta || {};
  /* Engine/degraded/bound PER POSIZIONE (prima/dopo ogni mossa):
     mai etichettare tutte le mosse col lastEngine() finale, che
     nascondeva le posizioni valutate dal motore di riserva o con
     linea bound. Il complessivo è degradato se anche UNA posizione
     è fallback/bound/degradata/saltata. */
  function posDegraded(a, after) {
    var eng = after ? a.engineAfter : a.engine;
    var flag = after ? a.degradedAfter : a.degradedBefore;
    if (flag == null && !after) flag = a.degraded;
    return !!(flag || a.skipped || eng === 'fallback' ||
      (after ? a.boundAfter : a.bound));
  }
  var anyFallback = analyses.some(function (a) {
    return a.engine === 'fallback' || a.engineAfter === 'fallback';
  });
  var anyStockfish = analyses.some(function (a) {
    return a.engine === 'stockfish' || a.engineAfter === 'stockfish';
  });
  var engine = anyFallback ? 'fallback'
    : anyStockfish ? 'stockfish'
    : meta.engine ||
      (CC.engine && CC.engine.lastEngine ? CC.engine.lastEngine() : null);
  var degraded = !!meta.degraded || engine === 'fallback' ||
    analyses.some(function (a) {
      return posDegraded(a, false) || posDegraded(a, true);
    });
  /* Niente slice a 600: una cache tronca non combacia mai con la
     partita e non viene mai riusata, ma il batch la contava fatta. */
  /* v3: metadati batch allineati alla pagella (forced/sacrificio/
     libro); le cache v<=2 si ricalcolano, non si riusano. */
  return { v: 3, ms: ms, at: now(), eco: eco || null,
    engine: engine || null, degraded: degraded,
    moves: analyses.map(function (a) {
      return { cp: Math.round(a.cpBefore || 0), cpAfter: Math.round(a.cpAfter || 0),
        mate: a.mateBest != null ? a.mateBest : null,
        mateAfter: a.mateAfter != null ? a.mateAfter : null,
        best: a.bestUci || null,
        second: a.secondBestCp != null ? Math.round(a.secondBestCp) : null,
        cls: (a.classification && a.classification.key) || 'sconosciuta',
        wp: Math.round((a.wpLoss || 0) * 10) / 10,
        sac: Math.round(a.sacrificedValue || 0),
        book: !!a.book, forced: !!a.forced, skip: !!a.skipped,
        degraded: posDegraded(a, false), degradedAfter: posDegraded(a, true),
        engine: a.engine || null, engineAfter: a.engineAfter || null,
        bound: !!a.bound, boundAfter: !!a.boundAfter,
        pv: (a.pvBest || []).slice(0, 6) };
    }) };
}
function analysisCacheDegraded(g) {
  var c = g && g.analysisCache;
  if (!c) return false;
  if (c.degraded || c.engine === 'fallback') return true;
  return Array.isArray(c.moves) && c.moves.some(function (m) {
    return m && (m.skip || m.degraded || m.degradedAfter ||
      m.bound || m.boundAfter ||
      m.engine === 'fallback' || m.engineAfter === 'fallback');
  });
}
function analysesFromCache(game, moves) {
  var c = game && game.analysisCache;
  if (!c || c.v !== 3 || !Array.isArray(c.moves) ||
      c.moves.length !== moves.length) return null;
  var analyses = [], evals = [];
  for (var ply = 0; ply < moves.length; ply++) {
    var m = moves[ply], s = c.moves[ply];
    if (!s || typeof s.cp !== 'number') return null;
    var phase = 'mediogioco';
    if (CC.coach && CC.coach.detectPhase) { try { phase = CC.coach.detectPhase(m.before, ply); } catch (e) {} }
    var a = { ply: ply, color: m.color, san: m.san, uci: moveUci(m), playedUci: moveUci(m),
      fenBefore: m.before, fenAfter: m.after,
      cpBefore: s.cp, cpBest: s.cp, cpAfter: s.cpAfter,
      bestUci: s.best || null, phase: phase,
      wpLoss: numOr(s.wp, 0), isBest: !!(s.best && s.best === moveUci(m)),
      secondBestCp: s.second != null ? s.second : null,
      sacrificedValue: numOr(s.sac, 0), forced: !!s.forced, onlyMove: !!s.forced,
      book: !!s.book, mateBest: s.mate != null ? s.mate : null,
      mateAfter: s.mateAfter != null ? s.mateAfter : null,
      engine: s.engine || null, engineAfter: s.engineAfter || null,
      bound: !!s.bound, boundAfter: !!s.boundAfter,
      degradedBefore: !!(s.degraded || s.skip || s.bound ||
        s.engine === 'fallback'),
      degradedAfter: !!(s.degradedAfter || s.skip || s.boundAfter ||
        s.engineAfter === 'fallback'),
      degraded: !!(s.degraded || s.degradedAfter || s.skip ||
        s.bound || s.boundAfter ||
        s.engine === 'fallback' || s.engineAfter === 'fallback'),
      wasMateMissed: false, skipped: !!s.skip,
      accuracy: s.skip ? 0
        : clamp(103.1668 * Math.exp(-0.04354 * numOr(s.wp, 0)) - 3.1669, 0, 100),
      pvBest: Array.isArray(s.pv) ? s.pv : [], pvPlayed: [moveUci(m)] };
    a.classification = { key: s.cls || 'sconosciuta',
      label: CLS_LABEL[s.cls] || 'Non valutata', symbol: CLS_ICON[s.cls] || '–',
      wpLoss: a.wpLoss, accuracy: a.accuracy };
    analyses.push(a);
    evals.push({ cp: s.skip ? null : s.cp, mate: s.mate != null ? s.mate : null,
      bestmove: s.best || null, pv: a.pvBest, secondBestCp: a.secondBestCp,
      skipped: !!s.skip, engine: a.engine, bound: a.bound,
      degraded: a.degradedBefore });
    if (ply === moves.length - 1)
      evals.push({ cp: s.cpAfter, mate: s.mateAfter != null ? s.mateAfter : null,
        bestmove: null, pv: [], engine: a.engineAfter, bound: a.boundAfter,
        degraded: a.degradedAfter, skipped: !!s.skip });
  }
  return { analyses: analyses, evals: evals, eco: c.eco || null,
    ms: c.ms || 300, degraded: !!c.degraded || c.engine === 'fallback' ||
      analyses.some(function (a) { return a.degraded; }),
    engine: c.engine || null };
}
function evalTextShort(cp, mate) {
  if (cp == null && mate == null) return '—';
  if (mate === 0) return 'Matto';
  if (mate != null && mate !== 0) return (mate > 0 ? '+M' : '−M') + Math.abs(mate);
  var v = (cp || 0) / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',');
}
function pvSanLine(fen, pv, max) {
  var c = tryChess(fen); if (!c || !pv || !pv.length) return '';
  var out = [];
  var fenParts = String(fen).trim().split(/\s+/);
  var moveNum = parseInt(fenParts[5], 10);
  if (!isFinite(moveNum) || moveNum < 1) moveNum = 1;
  try {
    pv.slice(0, max || 8).forEach(function (u, i) {
      var turn = c.turn();
      var mv = applyUci(c, u);
      var prefix = turn === 'w' ? moveNum + '. ' : (i === 0 ? moveNum + '… ' : '');
      out.push(prefix + sanIt(mv.san));
      if (turn === 'b') moveNum++;
    });
  } catch (e) {}
  return out.join(' ');
}
function annotatedPgn(game, moves, analyses, eco, names) {
  var head = ['[Event "Scacchi Coach — analisi"]', '[Site "Offline"]',
    '[White "' + (cleanPgnTag(names.w) || 'Bianco') + '"]',
    '[Black "' + (cleanPgnTag(names.b) || 'Nero') + '"]',
    '[Result "' + (game.result || '*') + '"]'];
  if (eco) { head.push('[ECO "' + cleanPgnTag(eco.code) + '"]'); head.push('[Opening "' + cleanPgnTag(eco.name) + '"]'); }
  var sf = startFenOf(game);
  if (sf) { head.push('[SetUp "1"]'); head.push('[FEN "' + sf + '"]'); }
  var parts = [];
  analyses.forEach(function (a, i) {
    if (i % 2 === 0) parts.push((i / 2 + 1) + '.');
    var cls = a.classification || {};
    var ev = a.mateAfter != null && a.mateAfter !== 0
      ? '#' + a.mateAfter : ((a.cpAfter || 0) / 100).toFixed(2);
    var comment = '[%eval ' + ev + '] ' + (cls.label || '') + ' ' + (cls.symbol || '');
    if (a.bestUci && a.bestUci !== a.uci) comment += '; migliore ' + sanOfUci(a.fenBefore, a.bestUci);
    if (eco && eco.outPly === i) comment += '; prima mossa fuori teoria';
    parts.push(moves[i].san + ' {' + comment + '}');
  });
  parts.push(game.result || '*');
  return head.join('\n') + '\n\n' + parts.join(' ') + '\n';
}
function shareText(title, text) {
  if (navigator.share) {
    return navigator.share({ title: title, text: text })
      .then(function () { return true; })
      .catch(function (e) {
        /* Annullare il foglio di condivisione non deve copiare. */
        if (e && e.name === 'AbortError') return false;
        return copyText(text, 'Testo copiato negli appunti.');
      });
  }
  return copyText(text, 'Testo copiato negli appunti.');
}
function screenAnalisi(view, arg) {
  var game = arg && arg.game;
  if (!game) { view.innerHTML = header('Analisi', 'Nessuna partita selezionata.') + '<button class="btn primary block" id="an-go">Vai a Gioca</button>'; $('#an-go').onclick = function () { go('gioca'); }; return; }
  var moves = [];
  try {
    if (Array.isArray(game.movesUci) && game.movesUci.length) {
      var built = chessFromGame(game);
      if (!built.ok) throw new Error('mosse non valide dalla posizione iniziale');
      moves = built.moves;
    } else if (game.pgn) {
      var chess = newChess(); loadPgnSmart(chess, game.pgn); moves = chess.history({ verbose: true });
      var hdrFen = null;
      try { hdrFen = chess.header().FEN || null; } catch (e) {}
      if (hdrFen && !game.startFen) game.startFen = hdrFen;
    }
  } catch (e) {
    view.innerHTML = '<div class="feedback bad">Partita non leggibile: ' + esc(e.message) + '</div>' +
      '<div class="grid2"><button class="btn primary" id="an-exit-game">Vai a Gioca</button><button class="btn" id="an-exit-prog">Progressi</button></div>';
    $('#an-exit-game', view).onclick = function () { go('gioca'); };
    $('#an-exit-prog', view).onclick = function () { go('progressi'); };
    return;
  }
  if (!moves.length) {
    view.innerHTML = header('Analisi', '') + '<div class="feedback warn"><div class="fb-title">Nessuna mossa da analizzare</div>La partita è vuota (per esempio patta accettata a mossa 0): non c’è un voto da dare.</div>' +
      '<div class="grid2"><button class="btn primary" id="an-exit-game">Gioca una partita</button><button class="btn" id="an-exit-prog">Progressi</button></div>';
    $('#an-exit-game', view).onclick = function () { go('gioca'); };
    $('#an-exit-prog', view).onclick = function () { go('progressi'); };
    return;
  }
  var names = analysisNames(game);
  var side = (arg && (arg.side === 'w' || arg.side === 'b')) ? arg.side : defaultAnalysisSide(game, names);
  var depthMs = validAnalysisMs(settings().analysisMs);
  var eco = ecoMatch(moves.map(moveUci));
  var storedGame = (state.games || []).filter(function (g) { return g.id === game.id; })[0];
  if (storedGame && storedGame.analysisCache && !game.analysisCache) game.analysisCache = storedGame.analysisCache;
  /* Cache: riapertura istantanea senza motore. */
  if (!(arg && (arg.reanalyze || arg.setup))) {
    var cached = analysesFromCache(game, moves);
    if (cached) {
      var gW = gradeSafe(cached.analyses, 'w'), gB = gradeSafe(cached.analyses, 'b');
      gW.eloEst = estimateEloSafe(gW); gB.eloEst = estimateEloSafe(gB);
      /* Collega pagella e Cronologia: se il voto salvato manca o
         risulta 'non assegnato' ma la cache da' un voto vero,
         risincronizza grade/gradeW/gradeB/gradeSide e salva. */
      var syncTarget = storedGame ||
        (state.games || []).filter(function (g) { return g.id === game.id; })[0];
      var gradedSync = side === 'w' ? gW : gB;
      if (syncTarget && gradedSync.significantMoves > 0 &&
          !hasAssignedGrade(syncTarget)) {
        syncTarget.grade = slimGrade(gradedSync);
        syncTarget.gradeSide = side;
        syncTarget.gradeW = slimGrade(gW);
        syncTarget.gradeB = slimGrade(gB);
        game.grade = syncTarget.grade;
        game.gradeSide = side;
        game.gradeW = syncTarget.gradeW;
        game.gradeB = syncTarget.gradeB;
        save(true);
      }
      renderReport(view, game, moves, cached.analyses, side === 'w' ? gW : gB, cached.evals,
        { side: side, names: names, eco: cached.eco || eco, ms: cached.ms, cached: true,
          degraded: cached.degraded, gradedW: gW, gradedB: gB });
      return;
    }
  }
  var positions = [moves[0].before].concat(moves.map(function (m) { return m.after; }));
  var repeated = repetitionFlags(positions);
  var cancelled = false;
  onCleanup(function () { cancelled = true; });
  var evals = [];
  var i = 0;
  var needsSetup = !!(arg && (arg.setup || arg.fromHistory)) || game.mode === 'importata' ||
    game.level === 'importata' || game.mode === 'amico' || game.mode === 'live';
  var analysisTimer = null, analysisStartedAt = 0, posStartedAt = 0, degradedCount = 0;
  var skippedPositions = 0, consecutiveSkips = 0, analysisWakeLock = null,
    analysisWakeReleased = false;
  /* Tetto salti: oltre, il voto sul resto non e' piu' onesto.
     3 fallimenti consecutivi = motore morto: fermati subito
     invece di macinare retry+riavvii su ogni posizione. */
  var maxSkips = Math.max(2, Math.floor(positions.length / 4));
  function releaseAnalysisWakeLock() {
    analysisWakeReleased = true;
    if (analysisWakeLock) {
      try { analysisWakeLock.release(); } catch (e) {}
      analysisWakeLock = null;
    }
  }
  onCleanup(releaseAnalysisWakeLock);
  function stopAnalysisTimer() {
    if (analysisTimer) { clearInterval(analysisTimer); analysisTimer = null; }
  }
  onCleanup(stopAnalysisTimer);
  var analysisStarted = false;
  function startAnalysis() {
    if (analysisStarted) return;
    analysisStarted = true;
    var startBtn = $('#an-start', view);
    /* NON disabilitare prima della conferma lunga: focus modale */
    var est = analysisEstimateSec(positions.length, depthMs);
    confirmLongAnalysis(est, 'L’analisi ' + analysisOption(depthMs).label.toLowerCase() +
      ' di ' + positions.length + ' posizioni').then(function (ok) {
      if (ok) { var sb0 = $('#an-start', view); if (sb0) sb0.disabled = true; startAnalysisNow(); }
      else { analysisStarted = false; var sb = $('#an-start', view); if (sb) { sb.disabled = false; sb.focus(); } if (!needsSetup) go('progressi'); }
    });
  }
  function startAnalysisNow() {
    if (!engineReady()) {
      view.innerHTML = header('Analisi', '') + '<div class="feedback bad"><div class="fb-title">Motore non disponibile</div>Senza motore non posso dare un voto onesto. Ricarica l’app e riprova.</div>' +
        '<button class="btn primary block" id="an-exit-prog">Progressi</button>';
      $('#an-exit-prog', view).onclick = function () { go('progressi'); };
      return;
    }
    settings().analysisMs = depthMs; save();
    /* Schermo acceso durante l'analisi: a schermo spento Android
       strozza worker e timer, la ricerca sfora ogni deadline e la
       posizione risulta "incompleta". Come nel batch import. */
    if (navigator.wakeLock && navigator.wakeLock.request) {
      analysisWakeReleased = false;
      navigator.wakeLock.request('screen').then(function (wl) {
        if (analysisWakeReleased) { try { wl.release(); } catch (e) {} }
        else analysisWakeLock = wl;
      }).catch(function () {});
    }
    view.innerHTML = header('Analisi in corso', 'Il motore esamina ogni posizione (' +
      analysisOption(depthMs).label.toLowerCase() + ', ' + analysisOption(depthMs).per +
      ' a posizione, stima totale ≈ ' + fmtDuration(analysisEstimateSec(positions.length, depthMs)) +
      '): il voto sarà onesto.') +
      '<div class="card"><div class="progress" role="progressbar" aria-label="Avanzamento analisi" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="an-bar" style="width:0%"></i></div>' +
      '<p class="muted" id="an-status" aria-live="polite" tabindex="-1">Posizione 0 di ' + positions.length + '</p>' +
      '<p class="muted small" id="an-detail"></p>' +
      '<button class="btn danger block" id="an-cancel">Annulla analisi</button></div>';
    /* #an-start disabilitato/rimosso col focus: su Annulla, non body.
       Lo status live annuncia solo il cambio posizione (next());
       tempo trascorso/rimasto sta in #an-detail non-live, altrimenti
       il timer da 500 ms parlerebbe in continuazione. */
    focusCtaIfLost($('#an-cancel', view));
    $('#an-cancel', view).onclick = function () {
      cancelled = true; stopAnalysisTimer();
      if (CC.engine.stop) CC.engine.stop(); go('progressi');
    };
    /* Progresso vivo: a 5-10 s/posizione una barra ferma sembra un
       blocco. Aggiorna ogni 500 ms tempo trascorso, stima rimasta e
       avanzamento frazionario dentro la posizione corrente. */
    analysisStartedAt = now(); posStartedAt = analysisStartedAt;
    stopAnalysisTimer();
    analysisTimer = setInterval(function () {
      if (cancelled) { stopAnalysisTimer(); return; }
      var bar = $('#an-bar', view), st = $('#an-detail', view);
      if (!bar || !st) { stopAnalysisTimer(); return; }
      var elapsed = (now() - analysisStartedAt) / 1000;
      var inPos = Math.min(1, (now() - posStartedAt) / Math.max(1, depthMs));
      var frac = Math.min(1, (i + inPos) / positions.length);
      setBarPct(bar, frac * 100);
      var remain = Math.max(0, (positions.length - i) * depthMs / 1000 -
        (now() - posStartedAt) / 1000);
      st.textContent = 'Trascorso ' + fmtDuration(elapsed) +
        ' · circa ' + fmtDuration(remain) + ' rimasti' +
        (degradedCount ? ' · ' + degradedCount + ' posizioni degradate/di riserva' : '') +
        (skippedPositions ? ' · ' + skippedPositions + ' saltate (motore muto)' : '');
    }, 500);
    next();
  }
  if (needsSetup) {
    /* stime per opzione calcolate inline sotto */
    view.innerHTML = backBtn('progressi', 'Progressi') +
      header('Analisi Premium', names.w + ' ♔ vs ♚ ' + names.b + ' · ' + (game.result || '') +
        (eco ? ' · ' + eco.code + ' ' + eco.name : '')) +
      '<div class="card"><h3 style="margin-top:0">Dal punto di vista di chi?</h3>' +
      '<div class="seg" id="an-side">' +
      '<button type="button" data-v="w" class="' + (side === 'w' ? 'on' : '') + '">♔ ' + esc(names.w) + '</button>' +
      '<button type="button" data-v="b" class="' + (side === 'b' ? 'on' : '') + '">♚ ' + esc(names.b) + '</button></div>' +
      '<p class="muted small">La pagella confronta comunque entrambi i giocatori: questo sceglie voto principale, lezioni e momenti critici.</p>' +
      '<h3>Profondità</h3><div class="seg seg-wrap" id="an-depth">' +
      ANALYSIS_OPTIONS.map(function (o) {
        return '<button type="button" data-v="' + o.ms + '" aria-pressed="' + (depthMs === o.ms) + '" class="' +
          (depthMs === o.ms ? 'on' : '') + '">' + o.label + ' · ' + o.per + '/pos<br>' +
          '<span class="small">≈ ' + fmtDuration(analysisEstimateSec(positions.length, o.ms)) + ' totali</span></button>';
      }).join('') + '</div>' +
      '<p class="muted small">Oltre 5 minuti stimati chiedo conferma prima di partire. ' +
      'La scelta resta ricordata per le prossime analisi e per il batch import.</p>' +
      '<button class="btn primary block" id="an-start" style="margin-top:14px">Avvia analisi</button>' +
      '<button class="btn block" id="an-review-only" style="margin-top:8px">♟ Rivedi subito senza analisi</button></div>';
    bindBack(view);
    $$('#an-side button', view).forEach(function (b) { b.onclick = function () {
      side = b.dataset.v;
      $$('#an-side button', view).forEach(function (x) { x.classList.toggle('on', x === b); });
    }; });
    $$('#an-depth button', view).forEach(function (b) { b.onclick = function () {
      depthMs = validAnalysisMs(Number(b.dataset.v));
      settings().analysisMs = depthMs; save();
      $$('#an-depth button', view).forEach(function (x) {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', String(x === b));
      });
    }; });
    $('#an-start', view).onclick = function () { startAnalysis(); };
    var reviewOnlyBtn = $('#an-review-only', view);
    if (reviewOnlyBtn) reviewOnlyBtn.onclick = function () { go('revisione', { game: game }); };
  }
  function next() {
    if (cancelled) return;
    if (i >= positions.length) { buildReport(); return; }
    var bar = $('#an-bar', view), st = $('#an-status', view);
    if (bar) setBarPct(bar, i / positions.length * 100);
    if (st) st.textContent = 'Posizione ' + (i + 1) + ' di ' + positions.length;
    posStartedAt = now();
    var fen = positions[i];
    var probe = tryChess(fen);
    if (probe && (probe.isCheckmate() || isTerminalDrawProbe(probe))) {
      consecutiveSkips = 0; /* posizione risolta senza motore: non e' un salto */
      var cp = probe.isCheckmate() ? (probe.turn() === 'w' ? -1500 : 1500) : 0;
      evals.push({ cp: cp, bestmove: null, pv: [] }); i++; next(); return;
    }
    if (isFinalRepetitionDraw(repeated, i, positions, game.result)) {
      /* Ultima posizione, patta per ripetizione come esito finale. */
      consecutiveSkips = 0;
      evals.push({ cp: 0, bestmove: null, pv: [] }); i++; next(); return;
    }
    analyzePosition(fen, depthMs, function () { return cancelled; }).then(function (r) {
      if (cancelled) return;
      consecutiveSkips = 0;
      var lines = (r && r.lines) || [];
      var line = lines[0] || {};
      var posEngine = (r && r.engine) || line.engine || null;
      var posDegraded = !!(r && (r.degraded || r.degradedRetry ||
        r.timeout || r.cancelled)) || !!line.bound ||
        posEngine === 'fallback';
      if (posDegraded) degradedCount++;
      evals.push({ cp: cpOfLine(line), mate: line.mate, bestmove: r.bestmove || (line.pv && line.pv[0]) || null,
        pv: line.pv || [], secondBestCp: lines[1] ? cpOfLine(lines[1]) : null,
        engine: posEngine, bound: !!line.bound, degraded: posDegraded,
        lines: lines.map(function (l) { return { cp: cpOfLine(l), mate: l.mate, pv: l.pv || [] }; }) });
      i++; next();
    }).catch(function (err) {
      if (cancelled) return;
      /* Una posizione problematica NON uccide l'analisi: si salta,
         si segna, si continua. Le mosse adiacenti restano fuori
         dal voto (classificazione 'sconosciuta', peso 0) e la
         pagella dichiara quante posizioni sono state saltate.
         Solo motore morto (3 di fila) o troppi salti fermano
         tutto, con messaggio chiaro e nessun voto inventato. */
      skippedPositions++; consecutiveSkips++;
      if (consecutiveSkips >= 3 || skippedPositions > maxSkips) {
        failAnalysis(new Error('motore non risponde su troppe posizioni (' +
          skippedPositions + ' saltate su ' + positions.length + '): ' +
          ((err && err.message) || err || '')));
        return;
      }
      evals.push({ cp: null, mate: null, bestmove: null, pv: [],
        secondBestCp: null, lines: [], skipped: true,
        engine: null, degraded: true });
      i++; next();
    });
  }
  function failAnalysis(err) {
    if (cancelled) return;
    cancelled = true; stopAnalysisTimer(); releaseAnalysisWakeLock();
    /* Mai fabbricare cp=0/voti/errori: analisi interrotta con messaggio chiaro. */
    view.innerHTML = header('Analisi interrotta', '') +
      '<div class="feedback bad"><div class="fb-title">Il motore si è fermato a metà analisi</div>' +
      'Nessun voto è stato salvato: un voto inventato sarebbe peggio di nessun voto. ' + esc((err && err.message) || '') + '</div>' +
      '<div class="grid2"><button class="btn primary" id="an-retry">Riprova analisi</button><button class="btn" id="an-exit-prog">Progressi</button></div>';
    $('#an-retry', view).onclick = function () { go('analisi', { game: game, reanalyze: true, side: side }); };
    $('#an-exit-prog', view).onclick = function () { go('progressi'); };
    announce('Analisi interrotta: il motore si è fermato a metà.');
    refocusAfterRender(view, 'h1');
  }
  function sacrificedValueOf(m) { return sacrificedValueOfMove(m); }
  function isBookMove(ply) { return isBookMoveFor(moves, eco, ply); }
  function buildReport() {
    stopAnalysisTimer(); releaseAnalysisWakeLock();
    announce('Analisi completata: pagella pronta.');
    var analyses = moves.map(function (m, ply) {
      var before = evals[ply], after = evals[ply + 1];
      /* Posizione saltata (motore muto anche dopo retry): la mossa
         non viene giudicata. cp null, classificazione
         'sconosciuta' (peso 0 nel voto), wpLoss 0 solo come
         segnaposto numerico: nessun voto inventato. */
      var skipped = !!(before.skipped || after.skipped ||
        before.cp == null || after.cp == null);
      var wpBefore = m.color === 'w' ? winPct(before.cp) : 100 - winPct(before.cp);
      var wpAfter = m.color === 'w' ? winPct(after.cp) : 100 - winPct(after.cp);
      var wpLoss = skipped ? 0 : Math.max(0, wpBefore - wpAfter);
      var isBest = !skipped && before.bestmove && moveUci(m) === before.bestmove;
      if (isBest) wpLoss = Math.min(wpLoss, 1);
      var legalCount = 99;
      try { legalCount = newChess(m.before).moves().length; } catch (e) {}
      var mateBest = before.mate != null ? before.mate : null;
      var mateForMover = mateBest != null && ((m.color === 'w' && mateBest > 0) || (m.color === 'b' && mateBest < 0));
      var mateAfterForMover = after.mate != null && ((m.color === 'w' && after.mate > 0) || (m.color === 'b' && after.mate < 0));
      var phase = 'mediogioco';
      if (CC.coach && CC.coach.detectPhase) { try { phase = CC.coach.detectPhase(m.before, ply); } catch (e) {} }
      else phase = ply < 20 ? 'apertura' : 'mediogioco';
      var a = { ply: ply, color: m.color, san: m.san, uci: moveUci(m), playedUci: moveUci(m),
        fenBefore: m.before, fenAfter: m.after,
        cpBefore: before.cp, cpBest: before.cp, cpAfter: after.cp, bestUci: before.bestmove, phase: phase,
        wpLoss: wpLoss, isBest: !!isBest,
        secondBestCp: before.secondBestCp != null ? before.secondBestCp : null,
        sacrificedValue: sacrificedValueOf(m),
        forced: legalCount <= 1, onlyMove: legalCount <= 1,
        book: isBookMove(ply),
        mateBest: mateBest, mateAfter: after.mate != null ? after.mate : null,
        wasMateMissed: !skipped && !!(mateForMover && !isBest && !mateAfterForMover),
        engine: before.engine || null, engineAfter: after.engine || null,
        bound: !!before.bound, boundAfter: !!after.bound,
        degradedBefore: !!(before.degraded || before.skipped),
        degradedAfter: !!(after.degraded || after.skipped),
        degraded: !!(before.degraded || after.degraded || skipped),
        skipped: skipped,
        accuracy: skipped ? 0
          : clamp(103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669, 0, 100),
        pvBest: before.pv, pvPlayed: [moveUci(m)].concat(after.pv || []) };
      a.classification = skipped
        ? { key: 'sconosciuta', label: 'Non valutata', symbol: '–', wpLoss: 0 }
        : classifySafe(a);
      return a;
    });
    var gradedW = gradeSafe(analyses, 'w'), gradedB = gradeSafe(analyses, 'b');
    gradedW.eloEst = estimateEloSafe(gradedW); gradedB.eloEst = estimateEloSafe(gradedB);
    var graded = side === 'w' ? gradedW : gradedB;
    /* salva voti entrambi i lati + cache analisi + errori gravi del lato scelto */
    var stored = (state.games || []).filter(function (g) { return g.id === game.id; })[0];
    if (!stored && game.id) {
      var toStore = { id: game.id, date: game.date || now(), playerColor: side,
        level: game.level, mode: game.mode, result: game.result || '*',
        startFen: startFenOf(game), fromFenStart: startFenOf(game),
        pgn: game.pgn || '', movesUci: moves.map(moveUci), grade: null,
        opening: eco ? { eco: eco.code, name: eco.name } : null,
        hintsUsed: game.hintsUsed || 0, white: names.w, black: names.b,
        botId: game.botId || null, botName: game.botName || null, botStyle: game.botStyle || null,
        maia: !!game.maia, maiaElo: game.maia ? game.maiaElo : null,
        engineMax: !!game.engineMax, engineMaxMs: game.engineMax ? game.engineMaxMs : null,
        playerSideKnown: game.playerSideKnown === false ? false : null,
        source: game.source || null, sourceId: game.sourceId || null,
        timeClass: game.timeClass || null };
      if (!toStore.pgn) toStore.pgn = pgnOfGame(toStore);
      if (CC.store && CC.store.addGame) { try { stored = CC.store.addGame(state, toStore); } catch (e) {} }
      if (!stored) { state.games.push(toStore); stored = toStore; }
    }
    var cache = slimAnalysisCache(analyses, depthMs, eco,
      { degraded: skippedPositions > 0 || degradedCount > 0 });
    if (stored) {
      /* Sincronizza la copia con la partita analizzata ora: una copia
         amico salvata a un'analisi precedente non deve restare
         congelata alle mosse di allora. */
      stored.movesUci = moves.map(moveUci);
      if (game.result) stored.result = game.result;
      if (game.pgn) stored.pgn = game.pgn;
      stored.grade = slimGrade(graded);
      stored.gradeSide = side;
      stored.gradeW = slimGrade(gradedW); stored.gradeB = slimGrade(gradedB);
      stored.analysisCache = cache;
      stored.white = names.w; stored.black = names.b;
      if (eco) stored.opening = { eco: eco.code, name: eco.name };
      delete stored.moveAnalyses;
      var sf = startFenOf(game);
      if (sf) { stored.startFen = sf; stored.fromFenStart = sf; if (!stored.pgn) stored.pgn = pgnOfGame(stored); }
    }
    game.grade = graded; game.analysisCache = cache;
    analyses.forEach(function (a) {
      if (a.color === side && a.wpLoss > 10 && a.bestUci && a.bestUci !== a.uci) {
        var expl = explainSafe(a);
        var mistake = { id: uid(), fen: a.fenBefore, playedUci: a.uci, bestUci: a.bestUci,
          sanPlayed: a.san, sanBest: sanOfUci(a.fenBefore, a.bestUci),
          theme: (expl && expl.theme) || a.classification.key,
          explanation: expl ? ((expl.title ? expl.title + '. ' : '') + (expl.body || '') + (expl.rule ? ' Regola: ' + expl.rule : '')) : 'La mossa migliore era ' + sanOfUci(a.fenBefore, a.bestUci) + '.',
          due: now() + 86400000, intervalDays: 1, reps: 0, createdAt: now() };
        if (CC.store && CC.store.addMistake) { try { CC.store.addMistake(state, mistake); } catch (e) {} }
        else if (!state.mistakes.some(function (x) { return x.fen === mistake.fen && x.playedUci === mistake.playedUci; })) state.mistakes.push(mistake);
      }
    });
    save(true);
    renderReport(view, game, moves, analyses, graded, evals,
      { side: side, names: names, eco: eco, ms: depthMs, cached: false, gradedW: gradedW, gradedB: gradedB,
        degraded: cache.degraded,
        skippedPositions: skippedPositions, totalPositions: positions.length });
  }
  if (!needsSetup) startAnalysis();
}
/* ---------- REVISIONE SINGOLA PARTITA + ESPLORAZIONE VARIANTI ----------
   Board-first: la scacchiera è sempre giocabile (entrambi i colori) da
   qualsiasi semimossa; giocare crea/segue una variante nell'albero
   (CC.tree se presente, shadow-state locale come fonte di rendering e
   fallback: l'API esterna è chiamata best-effort con firme tolleranti,
   istanza o namespace, così un disallineamento non rompe la revisione).
   Varianti e note si salvano in localStorage per partita (hash mosse). */
function reviewHash(str) {
  var h = 5381;
  for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
function reviewStorageKey(game, moves) {
  var sig = (game && game.id ? game.id : '') + '|' + (startFenOf(game) || START_FEN) +
    '|' + moves.map(moveUci).join(' ');
  return 'cc-review-v1-' + reviewHash(sig);
}
function createReviewTree(startFen, mainlineUci) {
  var nodes = {}, counter = 0;
  function mkNode(parent, uci, san, fen, original) {
    var id = original ? 'o' + (parent ? nodes[parent].ply + 1 : 0) : 'v' + (++counter) + '-' + uid();
    var n = { id: id, parent: parent || null, uci: uci || null, san: san || null,
      fen: fen, ply: parent ? nodes[parent].ply + 1 : 0, children: [],
      original: !!original, extId: null };
    nodes[id] = n;
    if (parent) nodes[parent].children.push(id);
    return n;
  }
  var root = mkNode(null, null, null, startFen || START_FEN, true);
  var cur = root, chess = tryChess(root.fen) || newChess();
  (mainlineUci || []).forEach(function (u) {
    var mv = applyUci(chess, u);
    cur = mkNode(cur.id, u, mv.san, chess.fen(), true);
  });
  var ext = null;
  if (CC.tree && CC.tree.createTree) {
    try { ext = CC.tree.createTree(startFen || START_FEN, (mainlineUci || []).slice()); } catch (e) { ext = null; }
  }
  var RT = { nodes: nodes, rootId: root.id, currentId: root.id, ext: ext,
    startFen: startFen || START_FEN, mainlineUci: (mainlineUci || []).slice() };
  RT.extCall = function (name, args) {
    args = args || [];
    try {
      if (ext && typeof ext[name] === 'function') return ext[name].apply(ext, args);
      if (CC.tree && typeof CC.tree[name] === 'function' && ext)
        return CC.tree[name].apply(CC.tree, [ext].concat(args));
    } catch (e) { return undefined; }
    return undefined;
  };
  RT.syncExtIds = function () {
    if (!ext || !CC.tree || !CC.tree.nodeAt) return;
    (function walk(shadow, extId) {
      shadow.extId = extId;
      var en = CC.tree.nodeAt(ext, extId);
      if (!en) return;
      shadow.children.forEach(function (cid) {
        var cn = nodes[cid], match = null;
        (en.children || []).forEach(function (eid) {
          var ecn = CC.tree.nodeAt(ext, eid);
          if (ecn && ecn.uci === cn.uci) match = eid;
        });
        if (match != null) walk(cn, match);
      });
    })(root, ext.rootId != null ? ext.rootId : 0);
  };
  RT.syncExtIds();
  RT.node = function (id) { return nodes[id || RT.currentId] || root; };
  RT.path = function (id) {
    var out = [], n = RT.node(id), seen = {};
    while (n && !seen[n.id]) { seen[n.id] = 1; out.unshift(n); n = n.parent ? nodes[n.parent] : null; }
    return out;
  };
  RT.originalNodeAtDepth = function (depth) {
    var n = root;
    while (n && n.ply < depth) {
      var next = null;
      n.children.forEach(function (cid) { if (nodes[cid].original) next = nodes[cid]; });
      n = next;
    }
    return n || root;
  };
  RT.goNode = function (id) { if (nodes[id]) RT.currentId = id; return RT.node(); };
  RT.goParent = function () {
    var n = RT.node();
    if (n.parent) { RT.currentId = n.parent; RT.extCall('goParent', [n.extId]); }
    return RT.node();
  };
  RT.goChild = function (id) {
    var n = RT.node();
    var cid = id && n.children.indexOf(id) >= 0 ? id : n.children[0];
    if (cid) {
      RT.currentId = cid;
      var cn = nodes[cid];
      RT.extCall('goChild', [n.extId, cn.extId]);
    }
    return RT.node();
  };
  RT.goStart = function () { RT.currentId = root.id; RT.extCall('goStart'); return RT.node(); };
  RT.goBranchEnd = function () {
    var n = RT.node(), guard = 0;
    while (n.children.length && nodes[n.children[0]] && guard++ < 2000) n = nodes[n.children[0]];
    RT.currentId = n.id; RT.extCall('goBranchEnd', [RT.node().extId]);
    return n;
  };
  RT.goOriginalPly = function (depth) {
    var n = RT.originalNodeAtDepth(depth);
    RT.currentId = n.id;
    RT.extCall('goOriginalPly', [depth]);
    return n;
  };
  RT.play = function (uci) {
    var n = RT.node();
    var existing = null;
    n.children.forEach(function (cid) { if (nodes[cid].uci === uci) existing = nodes[cid]; });
    if (existing) { RT.goChild(existing.id); return existing; }
    if (Object.keys(nodes).length >= 2000 || n.children.length >= 32 || n.ply >= 600) return null;
    var c = tryChess(n.fen); if (!c) return null;
    var mv;
    try { mv = applyUci(c, uci); } catch (e) { return null; }
    var child = mkNode(n.id, uci, mv.san, c.fen(), false);
    RT.currentId = child.id;
    var r = RT.extCall('playUci', [n.extId, uci]);
    if (typeof r === 'string' || typeof r === 'number') child.extId = r;
    else if (r && (r.id != null)) child.extId = r.id;
    return child;
  };
  RT.insertLine = function (ucis) {
    var list = (ucis || []).filter(Boolean);
    RT.extCall('insertLine', [RT.node().extId, list.slice()]);
    var last = RT.node();
    list.forEach(function (u) { var n = RT.play(u); if (n) last = n; });
    return last;
  };
  RT.promote = function (id) {
    var path = RT.path(id || RT.currentId);
    path.forEach(function (n, i) {
      if (!i || !n.parent) return;
      var sibs = nodes[n.parent].children;
      var idx = sibs.indexOf(n.id);
      if (idx > 0) { sibs.splice(idx, 1); sibs.unshift(n.id); }
    });
    var n = RT.node(id);
    if (RT.extCall('makeMainline', [n.extId]) === undefined)
      RT.extCall('promote', [n.extId]);
    return n;
  };
  RT.deleteSubtree = function (id) {
    var n = nodes[id];
    if (!n || !n.parent || n.original) return false;
    RT.extCall('deleteSubtree', [n.extId]);
    var parent = nodes[n.parent];
    parent.children = parent.children.filter(function (c) { return c !== id; });
    (function wipe(x) {
      (nodes[x] ? nodes[x].children.slice() : []).forEach(wipe);
      delete nodes[x];
    })(id);
    if (!nodes[RT.currentId]) RT.currentId = parent.id;
    return true;
  };
  RT.serializeShadow = function () {
    return { v: 1, counter: counter, currentId: RT.currentId,
      nodes: Object.keys(nodes).map(function (id) {
        var n = nodes[id];
        return { id: n.id, parent: n.parent, uci: n.uci, san: n.san, fen: n.fen,
          ply: n.ply, children: n.children.slice(), original: n.original };
      }) };
  };
  RT.restoreShadow = function (data) {
    if (!isObj(data) || !Array.isArray(data.nodes) || !data.nodes.length ||
        data.nodes.length > 2000) return false;
    var fresh = {};
    for (var i = 0; i < data.nodes.length; i++) {
      var s = data.nodes[i];
      if (!isObj(s) || typeof s.id !== 'string' || !tryChess(s.fen)) return false;
      fresh[s.id] = { id: s.id, parent: s.parent || null, uci: s.uci || null,
        san: s.san || null, fen: s.fen, ply: numOr(s.ply, 0),
        children: Array.isArray(s.children) ? s.children.filter(function (c) { return typeof c === 'string'; }) : [],
        original: !!s.original, extId: null };
    }
    /* La linea originale salvata deve coincidere con questa partita. */
    var orig = Object.keys(fresh).map(function (id) { return fresh[id]; })
      .filter(function (n) { return n.original && n.uci; })
      .sort(function (a, b) { return a.ply - b.ply; })
      .map(function (n) { return n.uci; });
    if (orig.join(' ') !== RT.mainlineUci.join(' ')) return false;
    /* Validazione strutturale: parent esistente, children coerenti,
       niente cicli (un ciclo freezerebbe path/render), cap figli. */
    var ids = Object.keys(fresh);
    for (var vi = 0; vi < ids.length; vi++) {
      var vn = fresh[ids[vi]];
      if (vn.parent && !fresh[vn.parent]) return false;
      if (vn.children.length > 32) return false;
      var seenUp = {}, up = vn;
      while (up && up.parent) {
        if (seenUp[up.id]) return false;
        seenUp[up.id] = 1;
        up = fresh[up.parent];
        if (Object.keys(seenUp).length > 600) return false;
      }
      vn.children = vn.children.filter(function (c) {
        return !!fresh[c] && fresh[c].parent === vn.id;
      });
    }
    var rootNode = Object.keys(fresh).map(function (id) { return fresh[id]; })
      .filter(function (n) { return !n.parent; })[0];
    if (!rootNode) return false;
    RT.nodes = nodes = fresh;
    RT.rootId = rootNode.id; root = rootNode;
    counter = numOr(data.counter, 1000);
    RT.currentId = fresh[data.currentId] ? data.currentId : rootNode.id;
    RT.syncExtIds();
    return true;
  };
  RT.pgn = function (headers, notes) {
    if (notes) Object.keys(notes).forEach(function (id) {
      if (nodes[id]) RT.extCall('setComment', [nodes[id].extId, notes[id]]);
    });
    var extPgn = RT.extCall('treeToPgn', [headers || {}]);
    if (typeof extPgn !== 'string' || extPgn.indexOf('1.') < 0)
      extPgn = RT.extCall('treeToPgn');
    if (typeof extPgn === 'string' && extPgn.trim().length > 10) return extPgn;
    function moveLabel(n, forceNum) {
      var parent = nodes[n.parent];
      var f = String(parent ? parent.fen : RT.startFen).split(/\s+/);
      var turn = f[1] || 'w', num = parseInt(f[5], 10) || 1;
      var label = turn === 'w' ? num + '. ' : (forceNum ? num + '... ' : '');
      var note = notes && notes[n.id] ? ' {' + String(notes[n.id]).replace(/[{}]/g, '') + '}' : '';
      return label + sanIt(n.san) + note;
    }
    function line(node, forceFirst) {
      var parts = [], first = true;
      while (node.children.length) {
        var child = nodes[node.children[0]];
        parts.push(moveLabel(child, first && forceFirst));
        node.children.slice(1).forEach(function (cid) {
          var alt = nodes[cid];
          parts.push('(' + moveLabel(alt, true) +
            (alt.children.length ? ' ' + line(alt, false) : '') + ')');
        });
        node = child; first = false;
      }
      return parts.join(' ');
    }
    var head = Object.keys(headers || {}).map(function (k) {
      return '[' + k + ' "' + cleanPgnTag(headers[k]) + '"]';
    });
    return head.join('\n') + (head.length ? '\n\n' : '') +
      line(root, true) + ' ' + ((headers && headers.Result) || '*') + '\n';
  };
  return RT;
}
function buildGameMoves(game) {
  var moves = [];
  if (Array.isArray(game.movesUci) && game.movesUci.length) {
    var built = chessFromGame(game);
    if (!built.ok) throw new Error('mosse non valide dalla posizione iniziale');
    moves = built.moves;
  } else if (game.pgn) {
    var chess = newChess(); loadPgnSmart(chess, game.pgn);
    moves = chess.history({ verbose: true });
    var hdrFen = null;
    try { hdrFen = chess.header().FEN || null; } catch (e) {}
    if (hdrFen && !game.startFen) game.startFen = hdrFen;
  }
  return moves;
}
function mountReview(rootEl, ctx) {
  var view = ctx.view, game = ctx.game, moves = ctx.moves;
  var analyses = ctx.analyses || null, evals = ctx.evals || null;
  var names = ctx.names, side = ctx.side || 'w', eco = ctx.eco || null;
  var startFen = moves.length ? moves[0].before : (startFenOf(game) || START_FEN);
  var RT = createReviewTree(startFen, moves.map(moveUci));
  var notes = {}, judgments = {};
  var storageKey = reviewStorageKey(game, moves);
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (e) {}
  if (isObj(saved)) {
    if (isObj(saved.notes)) notes = saved.notes;
    if (saved.tree) RT.restoreShadow(saved.tree);
    if (saved.ext != null && CC.tree && CC.tree.deserialize) {
      try {
        var restored = CC.tree.deserialize(saved.ext, startFen, moves.map(moveUci));
        if (restored) { RT.ext = restored; RT.syncExtIds(); }
      } catch (e) {}
    }
  }
  var mode = 'review';
  var reviewPly = ctx.initialPly != null ? clamp(ctx.initialPly, 0, Math.max(0, moves.length - 1)) : 0;
  var showBefore = false;
  var orientation = side;
  var autoplayTimer = null;
  var evalCache = {}, evalSeq = 0, evalTimer = null;
  var liveEval = null, deepEval = null, deepBaseId = null;
  var pendingJudge = null;
  var opponent = { kind: 'off', level: validMaiaElo(settings().maiaElo || settings().level || 1500), busy: false };
  var opponentPendingNodeId = null; /* nodo in attesa della risposta avversaria */
  var opponentGen = 0; /* spegnere/cambiare avversario invalida la risposta in volo */
  var deepPendingFen = null; /* approfondimento in corso: spinner da svuotare a cambio posizione */
  var saveTimer = null, destroyed = false;
  function hasReviewContent() {
    if (Object.keys(notes).length) return true;
    return Object.keys(RT.nodes).some(function (id) { return !RT.nodes[id].original; });
  }
  /* GC: le chiavi cc-review-* non crescono senza limite (una per
     partita rivista, decine di KB l'una). Indice leggero con i tempi;
     budget PRIMA della scrittura: max 40 revisioni e ~1,5 MiB totali
     (stima UTF-16, chiave+valore) incluso il payload in arrivo, cosi'
     la scrittura nuova non sbatte sulla quota per colpa delle vecchie.
     In modalita' aggressiva (quota gia' colpita) libera almeno quanto
     serve al payload, sempre dalle piu' vecchie. */
  var REVIEW_BYTE_BUDGET = 1536 * 1024;
  function reviewKeyBytes(k) {
    var v = '';
    try { v = localStorage.getItem(k) || ''; } catch (e) {}
    return (k.length + v.length) * 2;
  }
  function pruneReviewKeys(reserveBytes, aggressive) {
    try {
      var index = {};
      try { index = JSON.parse(localStorage.getItem('cc-review-index-v1') || '{}') || {}; } catch (e) {}
      if (!isObj(index)) index = {};
      index[storageKey] = now();
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('cc-review-v1-') === 0) keys.push(k);
      }
      /* Piu' vecchie prima; senza indice = piu' vecchie di tutte. */
      keys.sort(function (a, b) { return (index[a] || 0) - (index[b] || 0); });
      var reserve = Math.max(0, reserveBytes || 0);
      var others = keys.filter(function (k) { return k !== storageKey; });
      var total = reserve + others.reduce(function (sum, k) {
        return sum + reviewKeyBytes(k);
      }, 0);
      var count = others.length + 1; /* inclusa la chiave in scrittura */
      var freed = 0;
      others.forEach(function (k) {
        var overBudget = total > REVIEW_BYTE_BUDGET || count > 40;
        var needFree = aggressive && freed < reserve;
        if (!overBudget && !needFree) return;
        var bytes = reviewKeyBytes(k);
        try { localStorage.removeItem(k); } catch (e) { return; }
        delete index[k];
        total -= bytes; freed += bytes; count--;
      });
      Object.keys(index).forEach(function (k) {
        if (k !== storageKey && keys.indexOf(k) < 0) delete index[k];
      });
      try { localStorage.setItem('cc-review-index-v1', JSON.stringify(index)); }
      catch (e) { /* indice best-effort: mai far fallire il salvataggio */ }
    } catch (e) {}
  }
  var persistWarned = false;
  function writePersist() {
    /* Note di nodi eliminati: via prima di scrivere, non gonfiano
       il payload per sempre. */
    Object.keys(notes).forEach(function (id) {
      if (!RT.nodes[id]) delete notes[id];
    });
    /* Senza note ne' varianti non si scrive nulla (prima ogni apertura
       di revisione creava una chiave da decine di KB mai sfrattata);
       se il contenuto e' stato cancellato tutto, via anche la chiave. */
    if (!hasReviewContent()) {
      try { localStorage.removeItem(storageKey); } catch (e) {}
      return;
    }
    Object.keys(notes).forEach(function (id) {
      if (RT.nodes[id]) RT.extCall('setComment', [RT.nodes[id].extId, notes[id]]);
    });
    var extSer = RT.extCall('serialize');
    var payload = JSON.stringify({
      notes: notes, tree: RT.serializeShadow(),
      ext: extSer === undefined ? null : extSer, at: now()
    });
    var payloadBytes = (storageKey.length + payload.length) * 2;
    pruneReviewKeys(payloadBytes, false);
    if (payloadBytes > REVIEW_BYTE_BUDGET && !persistWarned) {
      persistWarned = true;
      toast('Varianti e note di questa revisione sono molto grandi: ' +
        'potrebbero non salvarsi tutte su questo dispositivo. Esporta il PGN con varianti.', 8000);
      var savedEl = $('.rv-saved', rootEl);
      if (savedEl) savedEl.textContent =
        '⚠ Revisione oltre il budget di salvataggio: esporta il PGN con varianti.';
    }
    try {
      localStorage.setItem(storageKey, payload);
    } catch (e) {
      /* Quota nonostante il budget (altri dati pieni): sfratta le
         revisioni piu' vecchie e riprova UNA volta sola. */
      pruneReviewKeys(payloadBytes, true);
      localStorage.setItem(storageKey, payload);
    }
  }
  function flushPersist() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try { writePersist(); } catch (e) {
      /* Mai silenzio: l'utente deve sapere che note/varianti
         potrebbero non essere salvate. */
      if (!persistWarned) {
        persistWarned = true;
        toast('Salvataggio varianti/note non riuscito (spazio pieno?): ' +
          'esporta il PGN con varianti per non perderle.', 8000);
      }
      var el = $('.rv-saved', rootEl);
      if (el) el.textContent = 'Salvataggio varianti non riuscito (spazio?)';
    }
  }
  function persist() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        writePersist();
        var el = $('.rv-saved', rootEl);
        if (el && hasReviewContent()) el.textContent = 'Varianti e note salvate su questo dispositivo ✓';
      } catch (e) {
        var el2 = $('.rv-saved', rootEl);
        if (el2) el2.textContent = 'Salvataggio varianti non riuscito (spazio?)';
      }
    }, 350);
  }
  rootEl.innerHTML =
    '<div class="eval-wrap"><span class="small muted">♚</span>' +
    '<div class="eval-bar"><i class="rv-eval-fill" style="width:50%"></i></div>' +
    '<span class="eval-num rv-eval-num">—</span></div>' +
    '<div class="board-wrap"><div class="rv-board"></div></div>' +
    '<div class="rv-status feedback" aria-live="polite" tabindex="-1"></div>' +
    '<div class="seg rv-beforeafter" role="group" aria-label="Posizione prima o dopo la mossa">' +
    '<button type="button" data-v="before" aria-pressed="false">Prima della mossa</button>' +
    '<button type="button" data-v="after" class="on" aria-pressed="true">Dopo la mossa</button></div>' +
    '<div class="controls rv-nav">' +
    '<button class="btn" data-act="start" title="Inizio">⏮ Inizio</button>' +
    '<button class="btn" data-act="prev" title="Mossa precedente">‹ Prec</button>' +
    '<button class="btn" data-act="auto" title="Riproduzione automatica" aria-pressed="false">▶ Auto</button>' +
    '<button class="btn" data-act="next" title="Mossa successiva">Succ ›</button>' +
    '<button class="btn" data-act="end" title="Fine partita">Fine ⏭</button>' +
    '<button class="btn" data-act="error" title="Prossimo errore">⚠ Errore</button>' +
    '<button class="btn" data-act="flip" title="Capovolgi scacchiera">⇅ Gira</button>' +
    '<button class="btn primary" data-act="explore" title="Esplora varianti">🌿 Esplora</button></div>' +
    '<div class="card rv-explore" hidden>' +
    '<div class="rv-crumb" aria-label="Percorso variante"></div>' +
    '<div class="rv-alts"></div>' +
    '<div class="controls rv-branch-nav">' +
    '<button class="btn" data-act="bparent">‹ Indietro ramo</button>' +
    '<button class="btn" data-act="bchild">Avanti ramo ›</button>' +
    '<button class="btn" data-act="bend">Fine ramo ⏭</button>' +
    '<button class="btn" data-act="boriginal">↩ Torna alla partita</button>' +
    '<button class="btn" data-act="bpromote">⬆ Promuovi variante</button>' +
    '<button class="btn danger" data-act="bdelete">🗑 Elimina variante</button></div>' +
    '<div class="rv-opp"><label class="field"><span>Avversario automatico in variante</span>' +
    '<select class="rv-opp-kind"><option value="off">Spento (muovo entrambi i colori)</option>' +
    '<option value="sf">Stockfish (livello)</option>' +
    '<option value="maia">Maia umano (Elo)</option></select></label>' +
    '<label class="field"><span>Livello / Elo avversario: <strong class="rv-opp-label">' + opponent.level + '</strong></span>' +
    '<input type="range" class="rv-opp-level" min="600" max="2600" step="100" value="' + opponent.level + '"></label>' +
    '<p class="small muted rv-opp-note">Con avversario attivo, dopo ogni tua mossa in variante risponde lui. Maia si scarica al primo uso (~22 MB da Hugging Face + runtime da jsDelivr) se non è già in cache.</p></div></div>' +
    '<div class="card rv-engine"><h3 style="margin-top:0">Motore · posizione corrente</h3>' +
    '<div class="rv-live muted small">Valutazione in arrivo…</div>' +
    '<div class="rv-lines"></div>' +
    '<div class="controls rv-deep">' +
    '<button class="btn" data-deep="5000">🔬 Approfondisci 5 s</button>' +
    '<button class="btn" data-deep="10000">🔬 Approfondisci 10 s</button></div>' +
    '<div class="rv-deep-out"></div></div>' +
    '<h3>Mosse della partita</h3><div class="rv-moves" role="list" aria-label="Mosse della partita"></div>' +
    (evals && evals.length > 1
      ? '<h3>Andamento</h3><div class="chart-wrap rv-chart"></div>' +
        '<p class="kbd-hint">Probabilità di vittoria del Bianco. Tocca un punto: vai a quella mossa e la scacchiera si centra.</p>'
      : '') +
    '<div class="card"><label class="field"><span>Nota su questa posizione / mossa</span>' +
    '<textarea class="rv-note" rows="2" placeholder="Scrivi qui: si salva da sola su questo dispositivo"></textarea></label>' +
    '<p class="small muted rv-saved"></p>' +
    '<div class="grid2"><button class="btn" data-act="pgn-copy">📋 Copia PGN con varianti</button>' +
    '<button class="btn" data-act="pgn-download">⬇ Scarica PGN varianti</button></div></div>';
  var board = new Board($('.rv-board', rootEl), {
    chess: tryChess(startFen), orientation: orientation,
    movableColor: null, interactive: function () { return !opponent.busy; },
    onMove: function (from, to, promo) { return userPlay(from, to, promo); }
  });
  function onPageHideFlush() { flushPersist(); }
  window.addEventListener('pagehide', onPageHideFlush);
  onCleanup(function () {
    destroyed = true;
    window.removeEventListener('pagehide', onPageHideFlush);
    flushPersist(); /* note/varianti degli ultimi 350ms non si perdono */
    if (autoplayTimer) clearInterval(autoplayTimer);
    if (evalTimer) clearTimeout(evalTimer);
    board.destroy();
  });
  function currentFen() {
    if (mode === 'explore') return RT.node().fen;
    var m = moves[reviewPly];
    return m ? (showBefore ? m.before : m.after) : startFen;
  }
  function currentNodeId() {
    if (mode === 'explore') return RT.currentId;
    return RT.originalNodeAtDepth(reviewPly + (showBefore ? 0 : 1)).id;
  }
  function setEvalBar(cp, mate) {
    var fill = $('.rv-eval-fill', rootEl), num = $('.rv-eval-num', rootEl);
    if (cp == null && mate == null) {
      if (fill) fill.style.width = '50%';
      if (num) num.textContent = '…';
      return;
    }
    if (fill) fill.style.width = clamp(winPct(cp), 0, 100) + '%';
    if (num) num.textContent = evalTextShort(cp, mate);
  }
  function stopAutoplay() {
    if (autoplayTimer) { clearInterval(autoplayTimer); autoplayTimer = null; }
    var b = $('[data-act="auto"]', rootEl);
    if (b) { b.textContent = '▶ Auto'; b.setAttribute('aria-pressed', 'false'); }
    var stEl = $('.rv-status', rootEl);
    if (stEl) stEl.setAttribute('aria-live', 'polite');
  }
  function showPly(ply, opts) {
    opts = opts || {};
    stopAutoplayIfUser(opts);
    mode = 'review';
    reviewPly = clamp(ply, 0, Math.max(0, moves.length - 1));
    RT.goOriginalPly(reviewPly + (showBefore ? 0 : 1));
    renderAll();
    requestEval(currentFen(), {});
    if (opts.scrollBoard) {
      var reducedMotion = false;
      try { reducedMotion = !!(window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
      $('.rv-board', rootEl).scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    }
  }
  function stopAutoplayIfUser(opts) { if (!opts.keepAuto) stopAutoplay(); }
  function enterExplore(nodeId) {
    stopAutoplay();
    mode = 'explore';
    if (nodeId) RT.goNode(nodeId);
    else RT.goOriginalPly(reviewPly + (showBefore ? 0 : 1));
    renderAll();
    requestEval(currentFen(), {});
  }
  function userPlay(from, to, promo) {
    if (opponent.busy) return Promise.resolve(false);
    stopAutoplay();
    var baseId = currentNodeId();
    var baseFen = currentFen();
    var probe = tryChess(baseFen);
    if (!probe) return Promise.resolve(false);
    var mv;
    try { mv = probe.move({ from: from, to: to, promotion: promo }); } catch (e) { return Promise.resolve(false); }
    if (!mv) return Promise.resolve(false);
    var uci = moveUci(mv);
    var beforeEval = evalCache[baseFen + '|3'] || null;
    if (beforeEval && (beforeEval.degraded ||
        beforeEval.engine === 'fallback')) beforeEval = null;
    var cpBefore = beforeEval && beforeEval.lines[0] ? cpOfLine(beforeEval.lines[0]) : null;
    var mateBefore = beforeEval && beforeEval.lines[0] ? beforeEval.lines[0].mate : null;
    if (mode === 'review' && analyses && analyses[reviewPly] && !showBefore) {
      /* Giocando dopo la mossa: il giudizio parte dall'eval della posizione. */
    }
    mode = 'explore';
    RT.goNode(baseId);
    var node = RT.play(uci);
    if (!node) return Promise.resolve(false);
    pendingJudge = { nodeId: node.id, uci: uci, san: mv.san, color: mv.color,
      fenBefore: baseFen, cpBefore: cpBefore, mateBefore: mateBefore,
      bestUci: beforeEval ? beforeEval.bestmove : null,
      secondBestCp: beforeEval && beforeEval.lines[1] ? cpOfLine(beforeEval.lines[1]) : null };
    if (opponent.kind === 'off') opponentPendingNodeId = null;
    persist();
    renderAll();
    requestEval(node.fen, { immediate: true, judge: pendingJudge });
    maybeOpponentMove(node);
    return Promise.resolve(true);
  }
  function maybeOpponentMove(afterNode) {
    if (opponent.kind === 'off' || opponent.busy) return;
    var fen = afterNode.fen, c = tryChess(fen);
    if (!c || c.isCheckmate() || c.isStalemate() || c.isDraw()) {
      if (opponentPendingNodeId === afterNode.id) opponentPendingNodeId = null;
      return;
    }
    opponentPendingNodeId = afterNode.id;
    opponent.busy = true;
    renderStatus();
    var nodeIdAtStart = afterNode.id;
    var genAtStart = opponentGen, kindAtStart = opponent.kind;
    var maiaGate = progressGate(25);
    var work = opponent.kind === 'maia'
      ? maiaPredictMove(fen, opponent.level, opponent.level, function (pct) {
          if (!destroyed && maiaGate(pct)) toast('Scarico Maia… ' + pct + '%');
        }).then(function (r) { return r && r.uci; })
      : bestMove(fen, opponent.level);
    Promise.resolve(work).then(function (uci) {
      opponent.busy = false;
      if (genAtStart !== opponentGen || opponent.kind === 'off') {
        /* Spento (o cambiato) mentre pensava: risposta scartata.
           Se ora e' attivo un altro avversario sullo stesso nodo,
           tocca a lui muovere. */
        if (opponentPendingNodeId === nodeIdAtStart)
          opponentPendingNodeId = null;
        if (!destroyed && opponent.kind !== 'off' &&
            RT.currentId === nodeIdAtStart && mode === 'explore')
          maybeOpponentMove(RT.node());
        else if (!destroyed) renderAll();
        return;
      }
      if (destroyed || !uci) {
        if (opponentPendingNodeId === nodeIdAtStart) opponentPendingNodeId = null;
        renderAll(); return;
      }
      if (RT.currentId !== nodeIdAtStart || mode !== 'explore') {
        /* Navigato via mentre pensava: risposta scartata, ma il nodo
           resta pendente e al rientro renderAll richiama l'avversario. */
        renderAll(); return;
      }
      opponentPendingNodeId = null;
      var node = RT.play(uci);
      if (node) {
        pendingJudge = null;
        persist();
        renderAll();
        requestEval(node.fen, { immediate: true });
        announce('Avversario ha giocato ' + sanIt(node.san));
      } else renderAll();
    }).catch(function (err) {
      opponent.busy = false;
      if (opponentPendingNodeId === nodeIdAtStart) opponentPendingNodeId = null;
      if (!destroyed && genAtStart === opponentGen && opponent.kind !== 'off') {
        toast(kindAtStart === 'maia'
          ? 'Maia non disponibile: ' + ((err && err.message) || err) + '. Non uso Stockfish al suo posto.'
          : 'Avversario Stockfish non disponibile ora.', 6000);
        renderAll();
      }
    });
  }
  function requestEval(fen, opts) {
    opts = opts || {};
    /* In testa, anche su cache-hit/deep/giudizio: un debounce
       pendente non deve partire dopo e invalidare (evalSeq)
       l'approfondimento o il giudizio appena richiesti. */
    if (evalTimer) { clearTimeout(evalTimer); evalTimer = null; }
    var multipv = opts.multipv || 3, ms = opts.ms || 700;
    var key = fen + '|' + multipv + (opts.deep ? '|deep' + ms : '');
    var cachedEval = evalCache[fen + '|3'];
    if (cachedEval && (cachedEval.degraded ||
        cachedEval.engine === 'fallback')) {
      /* Cache degradata/di riserva: si rivaluta, non si riusa come pulita. */
      delete evalCache[fen + '|3'];
      cachedEval = null;
    }
    if (!opts.deep && cachedEval && multipv === 3 &&
        (cachedEval.lines.length || cachedEval.terminal)) {
      evalSeq++; /* invalida ricerche in volo (anche deep su altra posizione) */
      applyEvalResult(fen, cachedEval, opts);
      return;
    }
    var run = function () {
      if (destroyed) return;
      var seq = ++evalSeq;
      var liveEl = $('.rv-live', rootEl);
      if (liveEl && !opts.deep) liveEl.innerHTML = '<span class="spin"></span> Stockfish valuta la posizione…';
      if (opts.deep) {
        deepPendingFen = fen;
        var out = $('.rv-deep-out', rootEl);
        if (out) out.innerHTML = '<p><span class="spin"></span> Approfondimento ' +
          Math.round(ms / 1000) + ' s, MultiPV 5…</p>';
      }
      analyze(fen, { movetime: ms, multipv: multipv, deadlineMs: ms + 20000 })
        .then(function (r) {
          if (destroyed || seq !== evalSeq) return;
          var lines = ((r && r.lines) || []).filter(function (l) {
            return l && (l.cp != null || l.mate != null) && l.pv && l.pv.length;
          });
          var probe = tryChess(fen);
          var terminal = (r && r.terminal) ||
            (probe && probe.isCheckmate() ? 'checkmate'
              : probe && (probe.isStalemate() || probe.isDraw()) ? 'draw' : null);
          var result = { fen: fen, lines: lines, terminal: terminal,
            bestmove: (r && r.bestmove) ||
            (lines[0] && lines[0].pv[0]) || null,
            depth: lines[0] ? lines[0].depth : (r && r.depth), engine: r && r.engine,
            degraded: !!(r && (r.degraded || r.degradedRetry ||
              r.timeout || r.cancelled)) ||
              (r && r.engine === 'fallback') ||
              lines.some(function (l) { return !!l.bound; }) };
          /* Vuoto non terminale (motore muto) e risultati degradati/
             di riserva/bound: non cachare, cosi' un nuovo tentativo
             puo' davvero rivalutare con Stockfish. */
          if (!opts.deep && (lines.length || terminal)) {
            if (!result.degraded) evalCache[fen + '|3'] = result;
          }
          applyEvalResult(fen, result, opts);
        }).catch(function () {
          if (destroyed || seq !== evalSeq) return;
          var liveEl2 = $('.rv-live', rootEl);
          if (liveEl2 && !opts.deep)
            liveEl2.textContent = 'Motore non disponibile per la valutazione live.';
          if (opts.deep) {
            if (deepPendingFen === fen) deepPendingFen = null;
            var out2 = $('.rv-deep-out', rootEl);
            if (out2) out2.innerHTML = '<p class="muted">Approfondimento non riuscito: motore muto.</p>';
          }
        });
    };
    if (opts.immediate || opts.deep) run();
    else evalTimer = setTimeout(run, 250);
  }
  function applyEvalResult(fen, result, opts) {
    opts = opts || {};
    if (opts.deep) {
      if (fen !== currentFen()) return; /* deep stantio: niente A sopra B */
      if (deepPendingFen === fen) deepPendingFen = null;
      deepEval = result;
      renderDeep();
      return;
    }
    if (fen !== currentFen()) return; /* race: posizione cambiata, niente eval stantia */
    liveEval = result;
    renderEngine();
    var line = result.lines[0];
    if (line) setEvalBar(cpOfLine(line), line.mate);
    else if (result.terminal === 'checkmate') {
      var tc = tryChess(fen);
      setEvalBar(tc && tc.turn() === 'w' ? -1500 : 1500,
        tc && tc.turn() === 'w' ? -1 : 1);
    } else if (result.terminal) setEvalBar(0, null);
    if (opts.judge && pendingJudge && opts.judge.nodeId === pendingJudge.nodeId) {
      judgeMove(pendingJudge, result);
    }
  }
  function judgeMove(j, afterResult) {
    var line = afterResult.lines[0];
    var cpAfter, mateAfter;
    if (line) {
      cpAfter = cpOfLine(line); mateAfter = line.mate != null ? line.mate : null;
    } else if (afterResult.terminal === 'checkmate' ||
        (function () { var c = tryChess(afterResult.fen);
          return c && c.isCheckmate(); })()) {
      /* Mossa mattante in variante: giudizio sintetico, non assente. */
      cpAfter = j.color === 'w' ? 1500 : -1500;
      mateAfter = j.color === 'w' ? 1 : -1;
    } else if (afterResult.terminal ||
        (function () { var c = tryChess(afterResult.fen);
          return c && (c.isStalemate() || c.isDraw()); })()) {
      cpAfter = 0; mateAfter = null; /* stallo/patta in variante */
    } else return; /* vuoto non terminale: nessun giudizio inventato */
    var finish = function (cpBefore, mateBefore, bestUci, secondBestCp) {
      var wpB = j.color === 'w' ? winPct(cpBefore) : 100 - winPct(cpBefore);
      var wpA = j.color === 'w' ? winPct(cpAfter) : 100 - winPct(cpAfter);
      var loss = Math.max(0, wpB - wpA);
      var isBest = !!(bestUci && j.uci === bestUci);
      if (isBest) loss = Math.min(loss, 1);
      var cls = classifySafe({ color: j.color, cpBefore: cpBefore, cpBest: cpBefore,
        cpAfter: cpAfter, wpLoss: loss, isBest: isBest,
        secondBestCp: secondBestCp, fenBefore: j.fenBefore, uci: j.uci,
        mateBest: mateBefore, mateAfter: mateAfter });
      if (!isBest && cls && cls.key === 'migliore')
        cls = { key: 'ottima', label: 'Quasi migliore', symbol: '!', wpLoss: loss };
      judgments[j.nodeId] = { san: j.san, cls: cls, loss: loss,
        cpBefore: cpBefore, cpAfter: cpAfter, mateAfter: mateAfter,
        bestUci: bestUci, fenBefore: j.fenBefore, isBest: isBest };
      if (pendingJudge && pendingJudge.nodeId === j.nodeId) pendingJudge = null;
      if (!destroyed) renderStatus();
    };
    if (j.cpBefore != null) {
      finish(j.cpBefore, j.mateBefore, j.bestUci, j.secondBestCp);
    } else {
      /* Eval prima mancante: calcolala ora, ma solo per il giudizio. */
      analyze(j.fenBefore, { movetime: 700, multipv: 3, deadlineMs: 27000 })
        .then(function (r) {
          var lines = ((r && r.lines) || []).filter(function (l) { return l && (l.cp != null || l.mate != null); });
          if (!lines.length || destroyed) return;
          var judgeDegraded = !!(r && (r.degraded || r.timeout ||
            r.cancelled)) || (r && r.engine === 'fallback') ||
            lines.some(function (l) { return !!l.bound; });
          if (!judgeDegraded)
            evalCache[j.fenBefore + '|3'] = { fen: j.fenBefore, lines: lines,
              bestmove: (r && r.bestmove) || (lines[0].pv && lines[0].pv[0]),
              depth: lines[0].depth, engine: r && r.engine, degraded: false };
          finish(cpOfLine(lines[0]), lines[0].mate != null ? lines[0].mate : null,
            (r && r.bestmove) || (lines[0].pv && lines[0].pv[0]),
            lines[1] ? cpOfLine(lines[1]) : null);
        }).catch(function () {});
    }
  }
  /* Focus revisione: i re-render (linee motore, breadcrumb, card
     explore che si nasconde) distruggono l'elemento focalizzato.
     Cattura un selettore stabile prima e rifocalizza l'equivalente
     dopo; se sparito/nascosto/disabilitato, fallback a .rv-status.
     Se il focus e' sopravvissuto visibile, non toccare nulla. */
  function captureRvFocus() {
    var a = document.activeElement;
    if (!a || a === document.body || !rootEl.contains(a) || !a.dataset) return null;
    var escAttr = function (v) { return String(v).replace(/["\\]/g, ''); };
    if (a.dataset.line != null) {
      var cls = a.classList.contains('rv-line-insert') ? 'rv-line-insert'
        : a.classList.contains('rv-pv-token') ? 'rv-pv-token' : 'rv-line-play';
      return '.' + cls + '[data-line="' + escAttr(a.dataset.line) + '"]' +
        (a.dataset.step != null ? '[data-step="' + escAttr(a.dataset.step) + '"]' : '');
    }
    if (a.dataset.node) return '[data-node="' + escAttr(a.dataset.node) + '"]';
    if (a.dataset.act) return '[data-act="' + escAttr(a.dataset.act) + '"]';
    if (a.dataset.ply != null && a.classList.contains('rv-mv'))
      return '.rv-mv[data-ply="' + escAttr(a.dataset.ply) + '"]';
    if (a.dataset.deep != null) return '[data-deep="' + escAttr(a.dataset.deep) + '"]';
    if (a.dataset.v) return '.rv-beforeafter [data-v="' + escAttr(a.dataset.v) + '"]';
    return null;
  }
  function restoreRvFocus(sel) {
    if (!sel) return;
    var a = document.activeElement;
    var lost = !a || a === document.body || !a.isConnected || !!a.disabled ||
      (a.closest && a.closest('[hidden]'));
    if (!lost) return; /* focus sopravvissuto: niente furto */
    var el = null;
    try { el = $(sel, rootEl); } catch (e) {}
    if (!el || el.disabled || (el.closest && el.closest('[hidden]')))
      el = $('.rv-status', rootEl);
    if (el && el.focus) {
      try { el.focus({ preventScroll: true }); }
      catch (e) { try { el.focus(); } catch (e2) {} }
    }
  }
  function renderEngine() {
    var focusSel = captureRvFocus();
    var liveEl = $('.rv-live', rootEl), linesEl = $('.rv-lines', rootEl);
    if (!liveEl || !linesEl) return;
    var fen = currentFen();
    var c = tryChess(fen);
    if (c && (c.isCheckmate() || c.isStalemate() || c.isDraw())) {
      liveEl.textContent = c.isCheckmate()
        ? 'Scacco matto: vince il ' + (c.turn() === 'w' ? 'Nero' : 'Bianco') + '.'
        : 'Patta.';
      linesEl.innerHTML = '';
      restoreRvFocus(focusSel);
      return;
    }
    if (!liveEval || liveEval.fen !== fen || !liveEval.lines.length) {
      liveEl.innerHTML = '<span class="spin"></span> Stockfish valuta la posizione…';
      linesEl.innerHTML = '';
      restoreRvFocus(focusSel);
      return;
    }
    var top = liveEval.lines[0];
    liveEl.innerHTML = 'Eval <strong>' + evalTextShort(cpOfLine(top), top.mate) + '</strong>' +
      (liveEval.depth ? ' · profondità ' + liveEval.depth : '') +
      ' · MultiPV 3 · tocca al ' + (c && c.turn() === 'w' ? 'Bianco' : 'Nero') +
      (liveEval.engine === 'fallback' ? ' · <span class="muted">(motore di riserva)</span>' : '');
    linesEl.innerHTML = liveEval.lines.slice(0, 3).map(function (l, i) {
      var pvTxt = pvSanLine(fen, l.pv, 7);
      return '<div class="rv-line"><button type="button" class="btn small rv-line-play" data-line="' + i +
        '" title="Gioca la prima mossa di questa linea"><strong>' + (i + 1) + '. ' +
        esc(sanOfUci(fen, l.pv[0])) + '</strong> ' + esc(evalTextShort(cpOfLine(l), l.mate)) + '</button>' +
        '<span class="pv-line small">' + esc(pvTxt) + '</span>' +
        '<button type="button" class="btn small ghost rv-line-insert" data-line="' + i +
        '" title="Inserisci tutta la linea come variante navigabile">🌿 Inserisci linea</button></div>';
    }).join('');
    $$('.rv-line-play', linesEl).forEach(function (b) {
      b.onclick = function () {
        var l = liveEval.lines[Number(b.dataset.line)];
        if (!l || !l.pv.length) return;
        var p = uciParts(l.pv[0]);
        userPlay(p.from, p.to, p.promotion);
      };
    });
    $$('.rv-line-insert', linesEl).forEach(function (b) {
      b.onclick = function () {
        var l = liveEval.lines[Number(b.dataset.line)];
        if (!l) return;
        stopAutoplay();
        mode = 'explore';
        RT.goNode(currentNodeId());
        RT.insertLine(l.pv.slice(0, 12));
        persist();
        renderAll();
        requestEval(currentFen(), { immediate: true });
        toast('Linea del motore inserita come variante: navigala con Indietro/Avanti ramo.');
      };
    });
    restoreRvFocus(focusSel);
  }
  function renderDeep() {
    var focusSel = captureRvFocus();
    var out = $('.rv-deep-out', rootEl);
    if (!out || !deepEval) return;
    var fen = deepEval.fen;
    var lines = deepEval.lines.slice(0, 5);
    if (!lines.length) { out.innerHTML = '<p class="muted">Nessuna linea dall’approfondimento.</p>'; restoreRvFocus(focusSel); return; }
    var best = lines[0];
    var playedTxt = '';
    if (mode === 'review' && analyses && analyses[reviewPly] && showBefore) {
      var a = analyses[reviewPly];
      playedTxt = '<p class="small">In partita: <strong>' + esc(sanIt(a.san)) + '</strong> → eval ' +
        evalTextShort(a.cpAfter, a.mateAfter) + ' · migliore qui: <strong>' +
        esc(sanOfUci(fen, best.pv[0])) + '</strong> ' + evalTextShort(cpOfLine(best), best.mate) +
        (a.bestUci === best.pv[0] ? ' (confermata)' : '') + '.</p>';
    } else if (mode === 'review' && analyses && analyses[reviewPly]) {
      var a2 = analyses[reviewPly];
      playedTxt = '<p class="small">Mossa giocata: <strong>' + esc(sanIt(a2.san)) + '</strong>' +
        (a2.bestUci && a2.bestUci !== a2.uci
          ? ' · migliore era <strong>' + esc(sanOfUci(a2.fenBefore, a2.bestUci)) + '</strong>'
          : ' · era la migliore') +
        '. Qui ora la migliore è <strong>' + esc(sanOfUci(fen, best.pv[0])) + '</strong> ' +
        evalTextShort(cpOfLine(best), best.mate) + '.</p>';
    }
    out.innerHTML = '<h4>Approfondimento MultiPV 5' +
      (deepEval.depth ? ' · profondità ' + deepEval.depth : '') + '</h4>' + playedTxt +
      lines.map(function (l, li) {
        var c = tryChess(fen), tokens = [];
        (l.pv || []).slice(0, 10).forEach(function (u, i) {
          var mv;
          try { mv = applyUci(c, u); } catch (e) { return; }
          tokens.push('<button type="button" class="chip rv-pv-token" data-line="' + li +
            '" data-step="' + (i + 1) + '" title="Vai a questa posizione della linea">' +
            esc(sanIt(mv.san)) + '</button>');
        });
        return '<div class="rv-line"><strong>' + (li + 1) + '. ' + esc(evalTextShort(cpOfLine(l), l.mate)) +
          '</strong> ' + tokens.join(' ') + '</div>';
      }).join('') +
      '<p class="small muted">Tocca una mossa della linea per entrarci come variante navigabile.</p>';
    $$('.rv-pv-token', out).forEach(function (b) {
      b.onclick = function () {
        var l = lines[Number(b.dataset.line)];
        if (!l) return;
        stopAutoplay();
        mode = 'explore';
        RT.goNode(deepBaseId || currentNodeId());
        RT.insertLine(l.pv.slice(0, Number(b.dataset.step)));
        persist();
        renderAll();
        requestEval(currentFen(), { immediate: true });
      };
    });
    restoreRvFocus(focusSel);
  }
  function renderStatus() {
    var el = $('.rv-status', rootEl);
    if (!el) return;
    if (opponent.busy) {
      el.innerHTML = '<div class="fb-title"><span class="spin"></span> ' +
        (opponent.kind === 'maia' ? 'Maia ' + opponent.level : 'Stockfish ' + opponent.level) +
        ' sta pensando…</div>';
      return;
    }
    if (mode === 'explore') {
      var n = RT.node();
      var j = judgments[n.id];
      var branch = n.original ? 'Linea della partita' : 'Variante';
      el.innerHTML = '<div class="fb-title">🌿 ' + branch +
        (n.san ? ' · ' + Math.ceil(n.ply / 2) + (n.ply % 2 ? '. ' : '… ') + esc(sanIt(n.san)) : ' · inizio') +
        '</div>' +
        (j ? '<p class="small">Giudizio mossa: <span class="cls-' + esc(j.cls.key) + '">' +
          esc(j.cls.symbol || CLS_ICON[j.cls.key] || '') + ' ' + esc(j.cls.label) + '</span>' +
          ' · eval ' + evalTextShort(j.cpAfter, j.mateAfter) +
          ' · probabilità persa ' + Math.round(j.loss) + '%' +
          (j.isBest ? ' · è la migliore del motore ✓'
            : j.bestUci ? ' · migliore: <strong>' + esc(sanOfUci(j.fenBefore, j.bestUci)) + '</strong>' : '') +
          '</p>' : '') +
        '<p class="small muted">Muovi qualsiasi colore sulla scacchiera per continuare la variante, ' +
        'oppure naviga il ramo. La partita originale non viene toccata.</p>';
      return;
    }
    var m = moves[reviewPly];
    if (!m) { el.innerHTML = 'Nessuna mossa.'; return; }
    var a = analyses && analyses[reviewPly];
    var title = Math.floor(reviewPly / 2 + 1) + (m.color === 'w' ? '. ' : '… ') +
      esc(sanIt(m.san)) + ' <span class="muted small">(' + esc(names[m.color]) + ')</span>';
    if (!a) {
      el.innerHTML = '<div class="fb-title">' + title + '</div>' +
        '<p class="small muted">Posizione ' + (showBefore ? 'prima della' : 'dopo la') + ' mossa · ' +
        (reviewPly + 1) + ' di ' + moves.length + ' semimosse. ' +
        'Muovi sulla scacchiera per esplorare cosa potevi fare, oppure analizza la partita per voto e giudizio su ogni mossa.</p>';
      return;
    }
    var cls = a.classification || {};
    var expl = a.skipped ? null : explainSafe(a);
    var pvTxt = a.skipped ? '' : pvSanLine(a.fenBefore, a.pvBest, 8);
    el.innerHTML = '<div class="fb-title">' + title +
      ' <span class="cls-' + esc(cls.key || '') + '">' +
      esc(cls.symbol || CLS_ICON[cls.key] || '') + ' ' + esc(cls.label || '') + '</span></div>' +
      (a.skipped
        ? '<p class="small muted">Mossa non valutata dal motore (esclusa dal voto).</p>'
        : '<p class="small muted">Eval dopo: <strong>' + evalTextShort(a.cpAfter, a.mateAfter) +
          '</strong> · probabilità persa: ' + Math.round(a.wpLoss) + '%' +
          (a.book ? ' · mossa di libro' : '') +
          (eco && eco.outPly === a.ply ? ' · <strong>prima mossa fuori teoria</strong>' : '') +
          (a.bestUci && a.bestUci !== a.uci
            ? ' · migliore: <strong>' + esc(sanOfUci(a.fenBefore, a.bestUci)) + '</strong> (freccia verde)'
            : ' · era la mossa migliore') + '</p>') +
      (pvTxt ? '<p class="small">Linea migliore: <span class="pv-line">' + esc(pvTxt) + '</span></p>' : '') +
      (expl ? '<p>' + esc(expl.body || expl.title || '') + '</p>' +
        (expl.rule ? '<p class="small"><strong>Regola:</strong> ' + esc(expl.rule) + '</p>' : '') : '') +
      '<p class="small muted">Vuoi provare altro? Muovi direttamente sulla scacchiera: parte una variante da qui.</p>';
  }
  function renderBreadcrumb() {
    var focusSel = captureRvFocus();
    var crumb = $('.rv-crumb', rootEl), alts = $('.rv-alts', rootEl);
    if (!crumb || !alts) return;
    var path = RT.path(RT.currentId);
    crumb.innerHTML = '<span class="small muted">Percorso:</span> ' + path.map(function (n) {
      var label = n.san ? (Math.ceil(n.ply / 2) + (n.ply % 2 ? '. ' : '… ') + sanIt(n.san)) : 'Inizio';
      return '<button type="button" class="chip rv-crumb-chip' +
        (n.id === RT.currentId ? ' on' : '') + (n.original ? '' : ' variant') +
        '" data-node="' + esc(n.id) + '">' + esc(label) +
        (notes[n.id] ? ' 📝' : '') + '</button>';
    }).join(' ');
    $$('.rv-crumb-chip', crumb).forEach(function (b) {
      b.onclick = function () {
        stopAutoplay(); mode = 'explore'; RT.goNode(b.dataset.node);
        renderAll(); requestEval(currentFen(), {});
      };
    });
    var cur = RT.node();
    var nextChips = cur.children.map(function (cid) {
      var cn = RT.nodes[cid];
      return '<button type="button" class="chip rv-alt" data-node="' + esc(cid) + '">' +
        (cn.original ? '♟ ' : '🌿 ') + esc(sanIt(cn.san)) + '</button>';
    }).join(' ');
    var sibChips = '';
    if (cur.parent) {
      sibChips = RT.nodes[cur.parent].children.filter(function (cid) { return cid !== cur.id; })
        .map(function (cid) {
          var cn = RT.nodes[cid];
          return '<button type="button" class="chip rv-alt" data-node="' + esc(cid) + '">' +
            (cn.original ? '♟ partita: ' : '🌿 alternativa: ') + esc(sanIt(cn.san)) + '</button>';
        }).join(' ');
    }
    alts.innerHTML =
      (nextChips ? '<div class="small muted">Da qui puoi continuare con:</div><div>' + nextChips + '</div>' : '') +
      (sibChips ? '<div class="small muted">Alternative a questa mossa:</div><div>' + sibChips + '</div>' : '');
    $$('.rv-alt', alts).forEach(function (b) {
      b.onclick = function () {
        stopAutoplay(); mode = 'explore'; RT.goNode(b.dataset.node);
        renderAll(); requestEval(currentFen(), {});
      };
    });
    var del = $('[data-act="bdelete"]', rootEl);
    if (del) del.disabled = !cur.parent || cur.original;
    var prom = $('[data-act="bpromote"]', rootEl);
    if (prom) prom.disabled = cur.original && RT.path(cur.id).every(function (n) { return n.original; });
    restoreRvFocus(focusSel);
  }
  function renderMoveList() {
    var el = $('.rv-moves', rootEl);
    if (!el) return;
    var rows = [];
    for (var i = 0; i < moves.length; i += 2) {
      var cells = [i, i + 1].map(function (ply) {
        if (ply >= moves.length) return '<span class="rv-mv-empty"></span>';
        var m = moves[ply], a = analyses && analyses[ply];
        var cls = a && a.classification ? a.classification : null;
        var nodeId = RT.originalNodeAtDepth(ply + 1).id;
        return '<button type="button" class="mv-btn rv-mv' +
          (cls ? ' cls-' + esc(cls.key || '') : '') +
          (eco && eco.outPly === ply ? ' out-theory' : '') +
          '" data-ply="' + ply + '" title="' + esc(cls ? cls.label : 'Rivedi questa mossa') +
          '" aria-label="Mossa ' + (Math.floor(ply / 2) + 1) +
          (ply % 2 ? ' del Nero' : ' del Bianco') + ': ' + esc(sanIt(m.san)) +
          (cls && cls.label ? ', classificazione: ' + esc(cls.label) : '') +
          (notes[nodeId] ? ', con nota' : '') + '">' +
          esc(sanIt(m.san)) + (cls ? ' ' + esc(cls.symbol || CLS_ICON[cls.key] || '') : '') +
          (notes[nodeId] ? ' 📝' : '') + '</button>';
      }).join('');
      rows.push('<div class="rv-mv-row" role="listitem"><span class="num" aria-hidden="true">' + (i / 2 + 1) + '.</span>' + cells + '</div>');
    }
    el.innerHTML = rows.join('');
    $$('.rv-mv', el).forEach(function (b) {
      b.onclick = function () { showPly(Number(b.dataset.ply)); };
    });
    /* Roving tabindex: frecce/Home/End spostano focus E selezione
       (showPly), Tab entra una volta sola sulla mossa corrente.
       onkeydown (proprietà) = niente handler duplicati a re-render. */
    el.onkeydown = function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.rv-mv') : null;
      if (!btn || !el.contains(btn)) return;
      var cur = Number(btn.dataset.ply), target = null;
      if (e.key === 'ArrowRight') target = cur + 1;
      else if (e.key === 'ArrowLeft') target = cur - 1;
      else if (e.key === 'ArrowDown') target = cur + 2;
      else if (e.key === 'ArrowUp') target = cur - 2;
      else if (e.key === 'Home') target = 0;
      else if (e.key === 'End') target = moves.length - 1;
      else return;
      e.preventDefault();
      target = clamp(target, 0, moves.length - 1);
      if (target === cur) return;
      showPly(target);
      var next = el.querySelector('.rv-mv[data-ply="' + target + '"]');
      if (next) { try { next.focus({ preventScroll: true }); } catch (err) { next.focus(); } }
    };
    markMoveList();
  }
  function markMoveList() {
    var el = $('.rv-moves', rootEl);
    if (!el) return;
    var curPly = mode === 'review' ? reviewPly
      : Math.min(moves.length - 1, Math.max(0, RT.node().ply - 1));
    $$('.rv-mv', el).forEach(function (b) {
      var on = Number(b.dataset.ply) === curPly;
      var branchPoint = on && mode === 'explore' && !RT.node().original;
      b.classList.toggle('cur', on && !branchPoint);
      b.tabIndex = on ? 0 : -1; /* roving: solo la corrente è tabbabile */
      b.classList.toggle('branch-point', branchPoint);
      /* aria-current solo quando e' vero: 'false' su ogni altra
         mossa e' rumore per lo screen reader. */
      if (on && !branchPoint) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
      if (branchPoint) b.title = 'Punto di diramazione: sei in variante da qui';
      else {
        var aCls = analyses && analyses[Number(b.dataset.ply)];
        b.title = (aCls && aCls.classification) ? aCls.classification.label : 'Rivedi questa mossa';
      }
      if (on) {
        /* Scroll SOLO dentro la lista: mai la pagina (board fuori schermo). */
        var top = b.offsetTop - el.offsetTop;
        if (top < el.scrollTop) el.scrollTop = top;
        else if (top + b.offsetHeight > el.scrollTop + el.clientHeight)
          el.scrollTop = top + b.offsetHeight - el.clientHeight;
      }
    });
    var marker = $('.rv-chart-marker', rootEl);
    if (marker && evals && evals.length > 1) {
      var W = 640, pad = 14;
      var idx = mode === 'review' ? reviewPly + (showBefore ? 0 : 1) : RT.node().ply;
      idx = clamp(idx, 0, evals.length - 1);
      var x = pad + (W - 2 * pad) * (idx / (evals.length - 1));
      marker.setAttribute('x1', x); marker.setAttribute('x2', x);
    }
  }
  function renderChart() {
    var el = $('.rv-chart', rootEl);
    if (!el || !evals) return;
    var W = 640, H = 190, pad = 14, lastCp = 0;
    var pts = evals.map(function (e, i) {
      if (e.cp != null) lastCp = e.cp;
      return [pad + (W - 2 * pad) * (evals.length <= 1 ? 0 : i / (evals.length - 1)),
        pad + (H - 2 * pad) * (1 - winPct(lastCp) / 100)];
    });
    var crit = {};
    (ctx.criticalIdx || []).forEach(function (i) { crit[i] = true; });
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafico probabilità di vittoria">' +
      '<line x1="' + pad + '" y1="' + H / 2 + '" x2="' + (W - pad) + '" y2="' + H / 2 + '" stroke="var(--border)" stroke-dasharray="5 5"/>' +
      '<polyline fill="none" stroke="var(--accent2)" stroke-width="3" points="' +
      pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
      '<line class="rv-chart-marker" x1="' + pad + '" x2="' + pad + '" y1="4" y2="' + (H - 4) +
      '" stroke="var(--warn)" stroke-width="2.5"/>' +
      pts.map(function (p, i) {
        return '<circle data-ply="' + clamp(i - 1, 0, moves.length - 1) + '" cx="' + p[0] + '" cy="' + p[1] +
          '" r="11" fill="' + (crit[i - 1] ? 'var(--danger)' : 'transparent') +
          '" style="cursor:pointer"><title>Mossa ' + Math.ceil(i / 2) + '</title></circle>';
      }).join('') + '</svg>';
    $$('circle', el).forEach(function (c) {
      c.addEventListener('click', function () {
        showPly(Number(c.dataset.ply), { scrollBoard: true });
      });
    });
  }
  function renderAll() {
    var focusSel = captureRvFocus();
    var fen = currentFen();
    /* Approfondimento di un'altra posizione: pannello via, mai
       linee stantie sopra la posizione corrente. */
    if (deepEval && deepEval.fen !== fen) {
      deepEval = null; deepBaseId = null;
      var deepOut = $('.rv-deep-out', rootEl);
      if (deepOut) deepOut.innerHTML = '';
    }
    if (deepPendingFen && deepPendingFen !== fen) {
      /* Spinner deep di un'altra posizione: via, il risultato
         arrivera' stantio e verra' scartato (evalSeq). */
      deepPendingFen = null; deepBaseId = null;
      var deepOut2 = $('.rv-deep-out', rootEl);
      if (deepOut2) deepOut2.innerHTML = '';
    }
    var last = null, arrows = [];
    if (mode === 'explore') {
      var n = RT.node();
      if (n.uci) last = { from: n.uci.slice(0, 2), to: n.uci.slice(2, 4) };
    } else {
      var m = moves[reviewPly];
      if (m) {
        last = { from: m.from, to: m.to };
        var a = analyses && analyses[reviewPly];
        if (!showBefore) {
          arrows.push({ from: m.from, to: m.to,
            color: a && a.wpLoss > 10 ? 'rgba(224,90,60,.9)' : 'rgba(120,120,120,.8)' });
        }
        if (a && a.bestUci && a.bestUci !== moveUci(m)) {
          arrows.push({ from: a.bestUci.slice(0, 2), to: a.bestUci.slice(2, 4),
            color: 'rgba(70,170,80,.9)' });
        }
      }
    }
    board.orientation = orientation;
    board.movableColor = null;
    board.setPosition(tryChess(fen), last);
    board.setArrows(arrows);
    $$('.rv-beforeafter button', rootEl).forEach(function (b) {
      var on = mode !== 'explore' && (b.dataset.v === 'before') === showBefore;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = mode === 'explore';
      b.title = mode === 'explore' ? 'In variante: usa Indietro/Avanti ramo' : '';
    });
    var exploreCard = $('.rv-explore', rootEl);
    if (exploreCard) exploreCard.hidden = mode !== 'explore';
    var exploreBtn = $('[data-act="explore"]', rootEl);
    if (exploreBtn) exploreBtn.textContent = mode === 'explore' ? '🌿 In variante' : '🌿 Esplora';
    var errBtn = $('[data-act="error"]', rootEl);
    if (errBtn) errBtn.disabled = !analyses;
    if (mode === 'review' && analyses && analyses[reviewPly]) {
      var aa = analyses[reviewPly];
      setEvalBar(showBefore ? aa.cpBefore : aa.cpAfter,
        showBefore ? aa.mateBest : aa.mateAfter);
    } else if (liveEval && liveEval.fen === fen && liveEval.lines.length) {
      setEvalBar(cpOfLine(liveEval.lines[0]), liveEval.lines[0].mate);
    } else {
      setEvalBar(null, null); /* niente eval stantia della variante */
    }
    renderStatus();
    if (mode === 'explore') renderBreadcrumb();
    markMoveList();
    /* Rientro sul nodo col turno avversario (navigazione indietro/
       avanti mentre pensava, risposta scartata): richiama l'avversario
       invece di restare bloccati per sempre su quel nodo. */
    if (mode === 'explore' && opponentPendingNodeId &&
        RT.currentId === opponentPendingNodeId &&
        opponent.kind !== 'off' && !opponent.busy && !destroyed)
      maybeOpponentMove(RT.node());
    var noteEl = $('.rv-note', rootEl);
    if (noteEl && document.activeElement !== noteEl)
      noteEl.value = notes[currentNodeId()] || '';
    renderEngine();
    restoreRvFocus(focusSel);
  }
  /* controlli */
  $$('.rv-beforeafter button', rootEl).forEach(function (b) {
    b.onclick = function () {
      showBefore = b.dataset.v === 'before';
      mode = 'review';
      RT.goOriginalPly(reviewPly + (showBefore ? 0 : 1));
      renderAll();
      requestEval(currentFen(), {});
    };
  });
  $$('.rv-nav [data-act]', rootEl).forEach(function (b) {
    b.onclick = function () {
      var act = b.dataset.act;
      if (act === 'start') { showBefore = true; showPly(0); }
      else if (act === 'prev') {
        if (mode === 'explore') { RT.goParent(); renderAll(); requestEval(currentFen(), {}); }
        else showPly(reviewPly - 1);
      } else if (act === 'next') {
        if (mode === 'explore') { RT.goChild(); renderAll(); requestEval(currentFen(), {}); }
        else showPly(reviewPly + 1);
      } else if (act === 'end') { showBefore = false; showPly(moves.length - 1); }
      else if (act === 'flip') { orientation = orientation === 'w' ? 'b' : 'w'; board.flip(); }
      else if (act === 'explore') enterExplore();
      else if (act === 'error') {
        if (!analyses) { toast('Analizza prima la partita: gli errori li segna il motore.'); return; }
        stopAutoplay();
        var errs = analyses.map(function (a, i) {
          return (!a.skipped && (a.wpLoss > 10 ||
            (a.classification && (a.classification.key === 'errore' ||
              a.classification.key === 'blunder')))) ? i : -1;
        }).filter(function (i) { return i >= 0; });
        if (!errs.length) { toast('Nessun errore grave in questa partita.'); return; }
        var nextErr = errs.filter(function (i) { return i > reviewPly; })[0];
        showPly(nextErr != null ? nextErr : errs[0], { scrollBoard: true });
      } else if (act === 'auto') {
        if (autoplayTimer) { stopAutoplay(); return; }
        mode = 'review'; showBefore = false;
        if (reviewPly >= moves.length - 1) reviewPly = 0;
        b.textContent = '⏸ Pausa'; b.setAttribute('aria-pressed', 'true');
        renderAll();
        /* Durante l'autoplay lo stato cambia ogni 1,3 s: niente
           annunci screen reader a raffica. */
        var stAuto = $('.rv-status', rootEl);
        if (stAuto) stAuto.setAttribute('aria-live', 'off');
        autoplayTimer = setInterval(function () {
          if (destroyed || reviewPly >= moves.length - 1) { stopAutoplay(); return; }
          reviewPly++;
          RT.goOriginalPly(reviewPly + 1);
          renderAll();
          requestEval(currentFen(), {});
        }, 1300);
      }
    };
  });
  $$('.rv-branch-nav [data-act]', rootEl).forEach(function (b) {
    b.onclick = function () {
      var act = b.dataset.act;
      stopAutoplay();
      if (act === 'bparent') RT.goParent();
      else if (act === 'bchild') RT.goChild();
      else if (act === 'bend') RT.goBranchEnd();
      else if (act === 'boriginal') {
        var path = RT.path(RT.currentId);
        var orig = path.filter(function (n) { return n.original; }).pop() || RT.node(RT.rootId);
        showBefore = false;
        showPly(clamp(orig.ply - 1, 0, moves.length - 1), { scrollBoard: true });
        return;
      } else if (act === 'bpromote') {
        RT.promote(RT.currentId);
        persist();
        toast('Variante promossa a linea principale dell’albero (la partita originale resta segnata ♟).');
      } else if (act === 'bdelete') {
        var n = RT.node();
        if (n.original || !n.parent) { toast('La linea della partita non si elimina.'); return; }
        confirmModal('Eliminare questa variante?',
          'Elimino <strong>' + esc(sanIt(n.san)) + '</strong> e tutto ciò che segue nel ramo. ' +
          'La partita originale non viene toccata.', 'Elimina variante').then(function (ok) {
          if (!ok || destroyed) return;
          if (RT.deleteSubtree(n.id)) { persist(); renderAll(); requestEval(currentFen(), {}); }
        });
        return;
      }
      renderAll();
      requestEval(currentFen(), {});
    };
  });
  var oppKind = $('.rv-opp-kind', rootEl), oppLevel = $('.rv-opp-level', rootEl);
  if (oppKind) oppKind.onchange = function () {
    opponent.kind = oppKind.value;
    opponentGen++; /* risposta del vecchio avversario: scartata */
    if (opponent.kind === 'off') opponentPendingNodeId = null;
    toast(opponent.kind === 'off' ? 'Avversario automatico spento: muovi entrambi i colori.'
      : 'Avversario automatico attivo: risponde dopo ogni tua mossa in variante.');
    if (opponent.kind !== 'off' && mode === 'explore' && !opponent.busy) {
      /* Attivazione a turno avversario (hai gia' mosso con avversario
         spento, o sei rientrato sul nodo pendente): muove subito. */
      var fenNow = currentFen(), probeNow = tryChess(fenNow);
      var oppTurn = probeNow && probeNow.turn() !== side;
      if ((opponentPendingNodeId && RT.currentId === opponentPendingNodeId) ||
          oppTurn)
        maybeOpponentMove(RT.node());
    }
  };
  if (oppLevel) oppLevel.oninput = function () {
    opponent.level = validMaiaElo(Number(oppLevel.value));
    var lab = $('.rv-opp-label', rootEl);
    if (lab) lab.textContent = opponent.level;
  };
  $$('[data-deep]', rootEl).forEach(function (b) {
    b.onclick = function () {
      deepBaseId = currentNodeId();
      deepEval = null;
      requestEval(currentFen(), { deep: true, ms: Number(b.dataset.deep),
        multipv: 5, immediate: true });
    };
  });
  var noteEl = $('.rv-note', rootEl);
  var noteNodeId = null; /* nodo catturato al focus: la nota resta sua
     anche se la posizione cambia mentre il campo è focalizzato */
  if (noteEl) noteEl.addEventListener('focus', function () {
    stopAutoplay(); noteNodeId = currentNodeId();
  });
  if (noteEl) noteEl.addEventListener('blur', function () { noteNodeId = null; });
  var noteMarkTimer = null;
  if (noteEl) noteEl.addEventListener('input', function () {
    stopAutoplay(); /* scrivere una nota ferma l'autoplay */
    var id = noteNodeId || currentNodeId();
    if (noteEl.value.trim()) notes[id] = noteEl.value.slice(0, 2000);
    else delete notes[id];
    persist();
    /* Indicatore 📝 su lista mosse/breadcrumb senza aspettare un
       cambio posizione (debounced; il focus resta nella textarea). */
    if (noteMarkTimer) clearTimeout(noteMarkTimer);
    noteMarkTimer = setTimeout(function () {
      noteMarkTimer = null;
      if (destroyed) return;
      renderMoveList();
      if (mode === 'explore') renderBreadcrumb();
    }, 400);
  });
  function pgnHeaders() {
    var h = { Event: 'Scacchi Coach — revisione', Site: 'Offline',
      White: names.w, Black: names.b, Result: game.result || '*' };
    if (eco) { h.ECO = eco.code; h.Opening = eco.name; }
    if (startFen && startFen !== START_FEN) { h.SetUp = '1'; h.FEN = startFen; }
    return h;
  }
  $$('[data-act="pgn-copy"], [data-act="pgn-download"]', rootEl).forEach(function (b) {
    b.onclick = function () {
      var pgn = RT.pgn(pgnHeaders(), notes);
      if (b.dataset.act === 'pgn-copy')
        copyText(pgn, 'PGN con varianti e note copiato.');
      else download('scacchi-coach-revisione.pgn', pgn);
    };
  });
  renderMoveList();
  renderChart();
  renderAll();
  requestEval(currentFen(), {});
  return { showPly: showPly, enterExplore: enterExplore, stopAutoplay: stopAutoplay,
    flushPersist: flushPersist, tree: RT };
}
function screenRevisione(view, arg) {
  var game = arg && arg.game;
  if (!game) { go('progressi'); return; }
  var moves;
  try { moves = buildGameMoves(game); } catch (e) {
    view.innerHTML = '<div class="feedback bad">Partita non leggibile: ' + esc(e.message) + '</div>' +
      '<button class="btn primary block" id="rv-exit">Progressi</button>';
    $('#rv-exit', view).onclick = function () { go('progressi'); };
    return;
  }
  if (!moves.length) {
    view.innerHTML = header('Revisione', '') +
      '<div class="feedback warn">Partita senza mosse: niente da rivedere.</div>' +
      '<button class="btn primary block" id="rv-exit">Progressi</button>';
    $('#rv-exit', view).onclick = function () { go('progressi'); };
    return;
  }
  var names = analysisNames(game);
  var side = defaultAnalysisSide(game, names);
  var eco = ecoMatch(moves.map(moveUci));
  var hasCache = !!analysesFromCache(game, moves);
  view.innerHTML = backBtn('progressi', 'Progressi') +
    header('Revisione partita', names.w + ' ♔ vs ♚ ' + names.b + ' · ' +
      (game.result || '*') + (eco ? ' · ' + eco.code + ' ' + eco.name : '') +
      ' · ' + moves.length + ' semimosse') +
    '<div class="grid2"><button class="btn primary" id="rv-analyze">' +
    (hasCache ? '📊 Apri pagella salvata' : '📊 Analizza / Approfondisci') + '</button>' +
    '<button class="btn" id="rv-hub">Azioni partita</button></div>' +
    '<div id="rv-root"></div>';
  bindBack(view);
  $('#rv-analyze', view).onclick = function () {
    go('analisi', { game: game, fromHistory: !hasCache, side: side });
  };
  $('#rv-hub', view).onclick = function () { go('partita', { game: game }); };
  mountReview($('#rv-root', view), { view: view, game: game, moves: moves,
    analyses: null, evals: null, names: names, side: side, eco: eco,
    criticalIdx: [], initialPly: 0 });
}
function screenPartita(view, arg) {
  var game = arg && arg.game;
  if (!game) { go('progressi'); return; }
  var moves = [];
  try { moves = buildGameMoves(game); } catch (e) { moves = []; }
  var names = analysisNames(game);
  var side = defaultAnalysisSide(game, names);
  var eco = moves.length ? ecoMatch(moves.map(moveUci)) : null;
  var opening = historyOpeningText(game);
  if (syncGradeFromCache(game)) save(true);
  var hasCache = moves.length ? !!analysesFromCache(game, moves) : false;
  view.innerHTML = backBtn('progressi', 'Progressi') +
    header(names.w + ' ♔ vs ♚ ' + names.b,
      (game.result || '*') + ' · ' + fmtDateTime(game.date) + ' · ' +
      historyBadge(game) + ' · ' + Math.ceil(moves.length / 2) + ' mosse' +
      (opening ? ' · ' + opening : '')) +
    (hasAssignedGrade(game)
      ? '<div class="card center"><div class="muted">' + gradeLabelOf(game) + '</div>' +
        '<div class="grade-big">' + Number(game.grade.grade).toFixed(1).replace('.', ',') + '</div></div>'
      : '') +
    '<div class="card"><h3 style="margin-top:0">Cosa vuoi fare con questa partita?</h3>' +
    '<button class="btn primary block" id="pt-review"' + (moves.length ? '' : ' disabled') +
    '>♟ Rivedi subito (senza analisi)</button>' +
    '<p class="small muted">Scacchiera subito: scorri le mosse, gioca varianti da qualsiasi punto, ' +
    'fatti rispondere da Stockfish o Maia, note e PGN con varianti.</p>' +
    '<button class="btn block" id="pt-analyze"' + (moves.length ? '' : ' disabled') + '>' +
    (hasCache ? '📊 Apri pagella / Approfondisci' : '📊 Analizza / Approfondisci') + '</button>' +
    '<p class="small muted">' + (hasCache
      ? 'Analisi già salvata: si apre subito, con revisione board-first e pagella.'
      : 'Voto, accuracy, errori, momenti critici e lezioni. Scegli tu lato e profondità.') + '</p>' +
    '<div class="grid2"><button class="btn" id="pt-pgn-copy">📋 Copia PGN</button>' +
    '<button class="btn" id="pt-pgn-download">⬇ Scarica PGN</button></div>' +
    '<button class="btn danger block" id="pt-delete" style="margin-top:10px">🗑 Elimina partita</button></div>';
  bindBack(view);
  var reviewBtn = $('#pt-review', view);
  if (reviewBtn) reviewBtn.onclick = function () { go('revisione', { game: game }); };
  var analyzeBtn = $('#pt-analyze', view);
  if (analyzeBtn) analyzeBtn.onclick = function () {
    go('analisi', { game: game, fromHistory: !hasCache, side: side });
  };
  $('#pt-pgn-copy', view).onclick = function () {
    copyText(pgnOfGame(game), 'PGN della partita copiato.');
  };
  $('#pt-pgn-download', view).onclick = function () {
    download('scacchi-coach-partita.pgn', pgnOfGame(game));
  };
  $('#pt-delete', view).onclick = function () {
    if (hydrateGuard()) return; /* mergeHeavy farebbe resuscitare la partita */
    confirmModal('Eliminare questa partita?',
      'Elimino <strong>' + esc(names.w) + ' vs ' + esc(names.b) + '</strong> dalla cronologia' +
      (game._friend ? ' e dalle partite con amici' : '') +
      '. Non si può annullare (il backup resta l’unica copia).', 'Elimina partita')
      .then(function (ok) {
        if (!ok) return;
        var removed = false;
        if (Array.isArray(state.games)) {
          var before = state.games.length;
          state.games = state.games.filter(function (g) { return !isObj(g) || g.id !== game.id; });
          removed = state.games.length !== before;
        }
        if (game._friend || String(game.id || '').indexOf('friend-') === 0) {
          var fid = String(game.id).replace(/^friend-/, '');
          var list = friendGames();
          var beforeF = list.length;
          state.friendGames = list.filter(function (g) { return !isObj(g) || g.id !== fid; });
          removed = removed || state.friendGames.length !== beforeF;
        }
        try { localStorage.removeItem(reviewStorageKey(game, moves)); } catch (e) {}
        save(true);
        toast(removed ? 'Partita eliminata dalla cronologia.' : 'Partita non trovata in cronologia.');
        go('progressi');
      });
  };
}
function renderReport(view, game, moves, analyses, graded, evals, opts) {
  opts = opts || {};
  var names = opts.names || analysisNames(game);
  var side = opts.side || defaultAnalysisSide(game, names);
  var eco = opts.eco || ecoMatch(moves.map(moveUci));
  var gradedW = opts.gradedW || gradeSafe(analyses, 'w');
  var gradedB = opts.gradedB || gradeSafe(analyses, 'b');
  if (!gradedW.eloEst) gradedW.eloEst = estimateEloSafe(gradedW);
  if (!gradedB.eloEst) gradedB.eloEst = estimateEloSafe(gradedB);
  graded = side === 'w' ? gradedW : gradedB;
  /* Stesso collegamento pagella->Cronologia anche fuori dal
     percorso cache: mai 'voto non assegnato' in lista se qui
     un voto vero c'e'. Solo se manca/non assegnato: non
     sovrascrive un voto gia' salvato cambiando lato a schermo. */
  if (graded.significantMoves > 0 && game.id) {
    var storedForGrade = (state.games || []).filter(function (g) {
      return g.id === game.id;
    })[0];
    if (storedForGrade && !hasAssignedGrade(storedForGrade)) {
      storedForGrade.grade = slimGrade(graded);
      storedForGrade.gradeSide = side;
      storedForGrade.gradeW = slimGrade(gradedW);
      storedForGrade.gradeB = slimGrade(gradedB);
      game.grade = storedForGrade.grade;
      game.gradeSide = side;
      save(true);
    }
  }
  var counts = graded.counts || {};
  function countChipsFor(g) {
    return [['brillante', 'Brillanti'], ['ottima', 'Ottime'], ['migliore', 'Migliori'],
      ['buona', 'Buone'], ['imprecisione', 'Imprecisioni'], ['errore', 'Errori'], ['blunder', 'Blunder']]
      .filter(function (p) { return (g.counts || {})[p[0]]; })
      .map(function (p) { return '<span class="chip cls-' + p[0] + '">' + CLS_ICON[p[0]] + ' ' + p[1] + ': ' + g.counts[p[0]] + '</span>'; }).join('');
  }
  function eloTxt(g) {
    return g.eloEst ? '≈ ' + g.eloEst.low + '–' + g.eloEst.high : '—';
  }
  function sideCard(color, g) {
    var noG = g.significantMoves === 0;
    return '<div class="card' + (side === color ? ' side-on' : '') + '">' +
      '<div class="muted small">' + (color === 'w' ? '♔ Bianco' : '♚ Nero') + '</div>' +
      '<strong>' + esc(names[color]) + '</strong>' +
      '<div class="stat-num">' + (noG ? '—' : Number(g.grade).toFixed(1).replace('.', ',')) + '</div>' +
      '<div class="vs-row"><span>Accuracy</span><strong>' + Math.round(g.accuracy) + '%</strong></div>' +
      '<div class="vs-row"><span>Perdita media</span><strong>' + Math.round(g.acpl || 0) + ' cp</strong></div>' +
      '<div class="vs-row"><span>Elo stimato*</span><strong>' + eloTxt(g) + '</strong></div>' +
      '<div style="margin-top:6px">' + countChipsFor(g) + '</div></div>';
  }
  function phaseCard(name, ph) {
    return '<div class="card"><div class="muted small">' + name + '</div>' +
      (ph && ph.grade != null ? '<div class="stat-num">' + Number(ph.grade).toFixed(1).replace('.', ',') + '</div><div class="muted small">' + Math.round(ph.accuracy || 0) + '% accuracy</div>'
        : '<div class="stat-num">—</div><div class="muted small">troppe poche mosse</div>') + '</div>';
  }
  var lessons = [];
  if (CC.coach && CC.coach.lessonsFromGame) { try { lessons = CC.coach.lessonsFromGame(graded, analyses, side) || []; } catch (e) {} }
  var criticalIdx = (graded.critical && graded.critical.length ? graded.critical :
    analyses.map(function (a, i) { return a.color === side && a.wpLoss > 12 ? i : -1; }).filter(function (i) { return i >= 0; })).slice(0, 8);
  var noGrade = graded.significantMoves === 0;
  var levelTxt = typeof game.level === 'number' ? 'contro livello ' + game.level
    : game.mode === 'amico' || game.level === 'amico' ? 'partita con un amico' : 'partita importata';
  var ecoHtml = eco
    ? '<div class="card"><div class="muted small">Apertura</div><strong>' + esc(eco.code + ' ' + eco.name) + '</strong>' +
      '<div class="muted small">Teoria seguita per ' + eco.plies + ' semimosse' +
      (eco.outPly != null && analyses[eco.outPly]
        ? ' · prima mossa fuori teoria: <strong>' + Math.floor(eco.outPly / 2 + 1) +
          (analyses[eco.outPly].color === 'w' ? '. ' : '… ') + esc(sanIt(analyses[eco.outPly].san)) + '</strong>'
        : ' · tutta la partita segue questa linea ECO nota (teoria di apertura: non significa che ogni mossa fosse la migliore)') + '</div></div>'
    : '';
  var skippedMoves = analyses.filter(function (a) { return a.skipped; }).length;
  var degradedMoves = analyses.filter(function (a) {
    return !a.skipped && (a.degraded || a.bound || a.boundAfter ||
      a.engine === 'fallback' || a.engineAfter === 'fallback');
  }).length;
  var degradedHtml = (opts.degraded || degradedMoves) && degradedMoves
    ? '<div class="feedback warn"><div class="fb-title">⚠ Analisi degradata' +
      (opts.cached ? ' (salvata)' : '') + ': ' + degradedMoves +
      (degradedMoves === 1 ? ' mossa valutata' : ' mosse valutate') +
      ' dal motore di riserva, con linea bound o dopo un retry</div>' +
      'Il voto resta indicativo su quelle posizioni: usa 🔄 Rianalizza ' +
      'quando Stockfish è attivo per una pagella pulita. ' +
      'Il batch import non conta questa cache come analisi fatta.</div>'
    : ((opts.degraded && !skippedMoves)
      ? '<div class="feedback warn"><div class="fb-title">⚠ Analisi degradata' +
        (opts.cached ? ' (salvata)' : '') + '</div>' +
        'Alcune posizioni non sono state valutate da Stockfish a piena ' +
        'qualità: usa 🔄 Rianalizza per una pagella pulita.</div>'
      : '');
  var skippedHtml = skippedMoves
    ? '<div class="feedback warn"><div class="fb-title">⚠ ' + skippedMoves +
      (skippedMoves === 1 ? ' mossa non valutata' : ' mosse non valutate') + '</div>' +
      'Il motore non ha risposto ' +
      (opts.skippedPositions != null
        ? 'su ' + opts.skippedPositions + ' posizioni '
        : 'su alcune posizioni ') +
      'anche dopo un retry con worker fresco: quelle mosse sono segnate – ' +
      'e NON contano nel voto, che è calcolato solo sulle mosse valutate. ' +
      'Rianalizza per riprovare a valutarle tutte.</div>'
    : '';
  view.innerHTML = backBtn('progressi', 'Progressi') +
    header('Revisione e pagella', names.w + ' ♔ vs ♚ ' + names.b + ' · Risultato ' +
      (game.result || '') + ' · ' + levelTxt + (game.hintsUsed ? ' · consigli usati: ' + game.hintsUsed : '') +
      (opts.cached ? ' · analisi salvata' : '') +
      (opts.ms ? ' · ' + analysisOption(opts.ms).label.toLowerCase() +
        ' (' + analysisOption(opts.ms).per + '/pos)' : '')) +
    '<div class="seg rv-tabs" role="tablist" aria-label="Revisione o pagella">' +
    '<button type="button" data-tab="review" class="on" role="tab" id="an-tab-review" aria-controls="an-review-tab" aria-selected="true" tabindex="0">♟ Revisione</button>' +
    '<button type="button" data-tab="grade" role="tab" id="an-tab-grade" aria-controls="an-grade-tab" aria-selected="false" tabindex="-1">📊 Pagella' +
    (noGrade ? '' : ' · ' + Number(graded.grade).toFixed(1).replace('.', ',')) + '</button></div>' +
    '<div id="an-review-tab" role="tabpanel" aria-labelledby="an-tab-review" tabindex="0"><div id="an-review-root"></div></div>' +
    '<div id="an-grade-tab" role="tabpanel" aria-labelledby="an-tab-grade" tabindex="0" hidden>' +
    ecoHtml +
    skippedHtml +
    degradedHtml +
    '<div class="seg" id="an-side-toggle">' +
    '<button type="button" data-v="w" class="' + (side === 'w' ? 'on' : '') + '">♔ ' + esc(names.w) + '</button>' +
    '<button type="button" data-v="b" class="' + (side === 'b' ? 'on' : '') + '">♚ ' + esc(names.b) + '</button></div>' +
    '<div class="card center"><div class="muted">Voto di ' + esc(names[side]) + '</div>' +
    '<div class="grade-big">' + (noGrade ? '—' : Number(graded.grade).toFixed(1).replace('.', ',')) + '</div>' +
    (noGrade
      ? '<div><strong>' + (analyses.length && analyses.every(function (a) { return a.book; })
          ? 'Partita tutta in teoria nota'
          : 'Voto non affidabile') + '</strong>: nessuna mossa significativa da valutare, voto non assegnato.</div>'
      : '<div>Accuracy <strong>' + Math.round(graded.accuracy) + '%</strong> · perdita media ' +
        Math.round(graded.acpl || 0) + ' cp · Elo stimato <strong>' + eloTxt(graded) + '</strong>*</div>') +
    (!noGrade && graded.cappedByBlunder ? '<p class="small" style="color:var(--warn)">Voto limitato da un blunder decisivo.</p>' : '') +
    (!noGrade && graded.reliable === false ? '<p class="small muted">Campione ridotto: voto indicativo, partita breve.</p>' : '') +
    '<p class="small muted">*Stima da questa sola partita (accuracy + perdita media): intervallo indicativo, non un rating ufficiale.</p></div>' +
    '<h2>Confronto</h2><div class="vs-grid">' + sideCard('w', gradedW) + sideCard('b', gradedB) + '</div>' +
    '<div class="phase-grid" style="margin-top:10px">' + phaseCard('Apertura', graded.phases && graded.phases.apertura) +
    phaseCard('Mediogioco', graded.phases && graded.phases.mediogioco) + phaseCard('Finale', graded.phases && graded.phases.finale) + '</div>' +
    (lessons.length ? '<h2>Le 3 lezioni per ' + esc(names[side]) + '</h2>' + lessons.slice(0, 3).map(function (l) {
      return '<div class="lesson"><strong>' + esc(l.title) + '</strong><p>' + esc(l.body) + '</p>' +
        (l.action ? '<p class="small muted">' + esc(l.action) + '</p>' : '') + '</div>';
    }).join('') : '') +
    '<h2>Momenti critici</h2><div id="an-critical"></div>' +
    '<button class="btn primary block" id="an-retry" style="margin-top:10px">🎯 Riprova gli errori</button>' +
    '<details class="card"><summary>Perché questo voto?</summary><p class="small muted">' +
    'Il voto deriva dall’accuracy sulla probabilità di vittoria, non dal risultato. Mosse forzate e di libro (repertorio + teoria ECO) pesano poco, un blunder decisivo limita il voto. ' +
    'Accuracy ' + Math.round(graded.accuracy) + '%, blunder ' + (counts.blunder || 0) + ', errori ' + (counts.errore || 0) +
    '. Elo stimato da accuracy e perdita media, mostrato come intervallo perché una partita sola non misura un rating.</p></details>' +
    '<div class="grid2"><button class="btn" id="an-export-pgn">📋 PGN annotato</button>' +
    '<button class="btn" id="an-share">📤 Condividi pagella</button>' +
    '<button class="btn" id="an-reanalyze">🔄 Rianalizza</button>' +
    '<button class="btn primary" id="an-again">Nuova partita</button></div>' +
    '<button class="btn ghost block" id="an-home">Oggi</button></div>';
  bindBack(view);
  var reviewApi = mountReview($('#an-review-root', view), {
    view: view, game: game, moves: moves, analyses: analyses, evals: evals,
    names: names, side: side, eco: eco, criticalIdx: criticalIdx,
    initialPly: criticalIdx.length ? criticalIdx[0] : 0
  });
  function setTab(tab, focusTab) {
    /* Sotto la Pagella l'autoplay non deve continuare a muovere la
       revisione nascosta (e a chiedere eval) in background. */
    if (tab !== 'review' && reviewApi && reviewApi.stopAutoplay) reviewApi.stopAutoplay();
    $$('.rv-tabs button', view).forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1; /* roving tabindex */
      if (on && focusTab) b.focus();
    });
    $('#an-review-tab', view).hidden = tab !== 'review';
    $('#an-grade-tab', view).hidden = tab !== 'grade';
  }
  $$('.rv-tabs button', view).forEach(function (b, idx, tabs) {
    b.onclick = function () { setTab(b.dataset.tab); };
    b.onkeydown = function (e) {
      var next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(idx + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(idx - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); setTab(next.dataset.tab, true); }
    };
  });
  $$('#an-side-toggle button', view).forEach(function (b) {
    b.onclick = function () {
      if (b.dataset.v === side) return;
      /* Il remount ricarica note/varianti da localStorage: flush
         sincrono del debounce (350 ms) o l'ultima nota si perde. */
      if (reviewApi && reviewApi.flushPersist) reviewApi.flushPersist();
      renderReport(view, game, moves, analyses, null, evals,
        { side: b.dataset.v, names: names, eco: eco, ms: opts.ms, cached: opts.cached,
          degraded: opts.degraded, skippedPositions: opts.skippedPositions,
          gradedW: gradedW, gradedB: gradedB });
      setTab('grade');
      var nb = $('#an-side-toggle button[data-v="' + b.dataset.v + '"]', view);
      if (nb) nb.focus();
    };
  });
  var critEl = $('#an-critical', view);
  if (!criticalIdx.length) critEl.innerHTML = '<div class="feedback good">Nessun momento critico per ' + esc(names[side]) + ': partita solida, senza crolli.</div>';
  criticalIdx.forEach(function (i) {
    var a = analyses[i], cls = a.classification || {};
    var b = document.createElement('button'); b.className = 'critical-item'; b.type = 'button';
    b.innerHTML = '<strong>' + Math.floor(a.ply / 2 + 1) + (a.color === 'w' ? '. ' : '… ') + esc(sanIt(a.san)) + '</strong> ' +
      '<span class="cls-' + esc(cls.key || '') + '">' + esc(cls.symbol || '') + ' ' + esc(cls.label || '') + '</span>' +
      '<span class="muted small"> · −' + Math.round(a.wpLoss) + '% probabilità' +
      (a.bestUci ? ' · meglio ' + esc(sanOfUci(a.fenBefore, a.bestUci)) : '') + '</span>';
    b.onclick = function () {
      setTab('review');
      reviewApi.showPly(i, { scrollBoard: true });
      /* Il pulsante resta nel tab Pagella nascosto: focus sullo stato
         della revisione, non perso su body. */
      refocusAfterRender(view, '.rv-status');
      var st = $('.rv-status', view);
      if (st && document.activeElement !== st) {
        if (!st.hasAttribute('tabindex')) st.setAttribute('tabindex', '-1');
        try { st.focus({ preventScroll: true }); } catch (e) {}
      }
    };
    critEl.appendChild(b);
  });
  $('#an-retry', view).onclick = function () {
    var mine = criticalIdx.filter(function (i) {
      var k = analyses[i].classification && analyses[i].classification.key;
      return analyses[i].color === side && k !== 'brillante' && k !== 'ottima' && k !== 'migliore';
    });
    if (!mine.length) { toast('Nessun errore grave da riprovare in questa partita.'); return; }
    var queue = mine.slice(), qi = 0;
    (function step() {
      bumpGen(); runCleanups();
      var v = $('#view');
      if (qi >= queue.length) {
        v.innerHTML = header('Fatto ✓', 'Errori riprovati: ora entrano anche nel ripasso dilazionato.') +
          '<button class="btn primary block" id="retry-home">Torna a Oggi</button>';
        $('#retry-home').onclick = function () { go('oggi'); };
        return;
      }
      v.innerHTML = header('Riprova gli errori', (qi + 1) + ' di ' + queue.length) +
        '<div id="retry-slot"></div><button class="btn ghost block" id="retry-quit">Torna alla pagella</button>';
      $('#retry-quit').onclick = function () {
        renderReport(v, game, moves, analyses, graded, evals,
          { side: side, names: names, eco: eco, ms: opts.ms, cached: opts.cached,
            degraded: opts.degraded, skippedPositions: opts.skippedPositions,
            gradedW: gradedW, gradedB: gradedB });
      };
      var a = analyses[queue[qi]];
      var expl = explainSafe(a);
      renderMistake($('#retry-slot', v), {
        id: 'retry-' + a.ply, fen: a.fenBefore, playedUci: a.uci, bestUci: a.bestUci,
        sanPlayed: a.san, sanBest: sanOfUci(a.fenBefore, a.bestUci),
        theme: (expl && expl.theme) || 'errore',
        explanation: expl ? ((expl.body || '') + (expl.rule ? ' Regola: ' + expl.rule : '')) : '',
        due: now(), intervalDays: 1, reps: 0, createdAt: now()
      }, { compact: true, onDone: function () { qi++; step(); } });
    })();
  };
  $('#an-export-pgn', view).onclick = function () {
    copyText(annotatedPgn(game, moves, analyses, eco, names),
      'PGN annotato copiato: eval e classificazioni inclusi.');
  };
  $('#an-share', view).onclick = function () {
    var text = '♟️ Scacchi Coach — Pagella\n' + names.w + ' ♔ vs ♚ ' + names.b +
      ' · ' + (game.result || '') + (eco ? '\n' + eco.code + ' ' + eco.name : '') +
      '\n♔ ' + names.w + ': ' + (gradedW.significantMoves ? 'voto ' + Number(gradedW.grade).toFixed(1).replace('.', ',') + ', accuracy ' + Math.round(gradedW.accuracy) + '%, Elo stimato ' + eloTxt(gradedW) : 'voto non assegnato (solo teoria)') +
      '\n♚ ' + names.b + ': ' + (gradedB.significantMoves ? 'voto ' + Number(gradedB.grade).toFixed(1).replace('.', ',') + ', accuracy ' + Math.round(gradedB.accuracy) + '%, Elo stimato ' + eloTxt(gradedB) : 'voto non assegnato (solo teoria)') +
      '\n(Elo stimato da una sola partita, non ufficiale)';
    shareText('Pagella Scacchi Coach', text);
  };
  $('#an-reanalyze', view).onclick = function () {
    go('analisi', { game: game, reanalyze: true, setup: true, side: side });
  };
  $('#an-again', view).onclick = function () { go('gioca'); };
  $('#an-home', view).onclick = function () { go('oggi'); };
  refocusAfterRender(view, 'h1');
}

/* ---------- PROGRESSI / IMPOSTAZIONI / DATI ---------- */
function download(name, text, type) {
  try {
    var blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  } catch (e) { toast('Download non riuscito: copia il testo dalla casella.'); }
}

/* ---------- Cronologia partite unificata ----------
   Una sola lista: partite giocate in app (bot/Maia/Stockfish Max/
   livello libero), importate (Chess.com/Lichess/PGN) e con amici
   (link a turni + live finite, salvate in state.games). Le partite
   amico-link vivono in state.friendGames: qui vengono convertite
   al volo senza duplicarle in state.games (dedup per id). */
function historyKind(g) {
  if (!g) return 'app';
  if (g.mode === 'live') return 'amico';
  if (g.mode === 'amico' || g.level === 'amico') return 'amico';
  if (g.mode === 'importata' || g.level === 'importata' ||
      g.source === 'chesscom' || g.source === 'lichess') return 'importata';
  return 'app';
}
function historyBadge(g) {
  normalizeGameIdentity(g);
  if (g.maia) return '🧠 Maia ' + (g.maiaElo || g.level || '');
  if (g.engineMax) return '♞ Stockfish Max' +
    (g.engineMaxMs ? ' ' + (g.engineMaxMs / 1000) + 's' : '');
  if (g.botName) return '🤖 ' + g.botName +
    (typeof g.level === 'number' ? ' · ' + g.level : '');
  if (g.mode === 'live') return '⚡ Live con amico';
  if (g.mode === 'amico' || g.level === 'amico') return '👥 Amico (link)';
  if (g.source === 'chesscom') return '⬇ Chess.com' + (g.timeClass ? ' · ' + g.timeClass : '');
  if (g.source === 'lichess') return '⬇ Lichess' + (g.timeClass ? ' · ' + g.timeClass : '');
  if (g.mode === 'importata' || g.level === 'importata') return '⬇ Importata (PGN)';
  if (typeof g.level === 'number') return '♟ Motore livello ' + g.level;
  return '♟ In app';
}
function friendGameAsHistory(fg) {
  var chess = null, result = '*', pgn = '';
  /* friendPgn ricostruisce le mosse: con mosse salvate illegali lancia
     fuori dal suo try interno, quindi va protetto qui con fallback. */
  try { chess = friendChess(fg).chess; result = friendResult(fg, chess); pgn = friendPgn(fg); }
  catch (e) { pgn = ''; }
  return { id: 'friend-' + fg.id, date: fg.updatedAt || fg.createdAt || now(),
    playerColor: fg.myColor || 'w', level: 'amico', mode: 'amico',
    result: result, pgn: pgn, movesUci: (fg.moves || []).slice(),
    grade: null, opening: null, hintsUsed: 0,
    white: fg.names && fg.names.w, black: fg.names && fg.names.b,
    playerSideKnown: !!fg.myColor,
    _friend: true, _inProgress: result === '*' };
}
function historyEntries() {
  var seen = Object.create(null), out = [];
  (Array.isArray(state.games) ? state.games : []).filter(isObj).forEach(function (g) {
    if (g.id && seen[g.id]) return;
    if (g.id) seen[g.id] = g;
    out.push(g);
  });
  friendGames().filter(isObj).forEach(function (fg) {
    if (!fg.moves || !fg.moves.length) return;
    var h = friendGameAsHistory(fg);
    var stored = seen[h.id];
    if (stored) {
      /* Copia analisi in state.games: se la partita viva è andata
         avanti (più mosse, mosse diverse o esito nuovo) sincronizza
         la copia invece di mostrare lo snapshot congelato; voto e
         cache della vecchia sequenza non valgono più. */
      var storedMoves = Array.isArray(stored.movesUci) ? stored.movesUci : [];
      var movesChanged = h.movesUci.length > storedMoves.length ||
        (h.movesUci.length === storedMoves.length &&
          h.movesUci.join(' ') !== storedMoves.join(' '));
      if (movesChanged || (stored.result || '*') !== h.result) {
        if (movesChanged) {
          stored.movesUci = h.movesUci; stored.pgn = h.pgn;
          stored.grade = null; stored.gradeW = null; stored.gradeB = null;
          stored.gradeSide = null; stored.analysisCache = null;
        }
        stored.result = h.result; stored.date = h.date;
        stored.white = h.white; stored.black = h.black;
        save(true);
      }
      return;
    }
    seen[h.id] = h;
    out.push(h);
  });
  out.sort(function (a, b) { return (b.date || 0) - (a.date || 0); });
  return out;
}
function historyOpeningText(g) {
  if (g.opening && (g.opening.name || g.opening.eco))
    return ((g.opening.eco || '') + ' ' + (g.opening.name || '')).trim();
  try {
    var eco = ecoMatch(gameMovesUci(g));
    if (eco) return eco.code + ' ' + eco.name;
  } catch (e) {}
  return '';
}

/* Lato del voto principale: gradeSide salvato, oppure deducibile se
   grade coincide (voto+accuracy) con uno solo tra gradeW/gradeB.
   Altrimenti null: non si inventa. */
function gradeSideOf(g) {
  if (!isObj(g)) return null;
  if (g.gradeSide === 'w' || g.gradeSide === 'b') return g.gradeSide;
  if (!isObj(g.grade) || typeof g.grade.grade !== 'number') return null;
  function matches(sideGrade) {
    return isObj(sideGrade) && typeof sideGrade.grade === 'number' &&
      Math.abs(sideGrade.grade - g.grade.grade) < 0.001 &&
      Math.abs(numOr(sideGrade.accuracy, -1) - numOr(g.grade.accuracy, -2)) < 0.001;
  }
  var mw = matches(g.gradeW), mb = matches(g.gradeB);
  if (mw && !mb) return 'w';
  if (mb && !mw) return 'b';
  return null;
}
/* Lato dell'utente, se distinguibile: nomi Tu/Io, oppure playerColor
   quando è davvero il lato utente (app/amico/live/import online).
   PGN incollato a mano: playerColor è un default arbitrario -> null. */
function userSideOf(g) {
  if (!isObj(g)) return null;
  normalizeGameIdentity(g);
  var names = analysisNames(g);
  if (/^(tu|io)$/i.test(names.w)) return 'w';
  if (/^(tu|io)$/i.test(names.b)) return 'b';
  if (g.playerSideKnown === false) return null;
  var manualPgn = (g.mode === 'importata' || g.level === 'importata') &&
    g.source !== 'chesscom' && g.source !== 'lichess';
  if (manualPgn) return null;
  return (g.playerColor === 'w' || g.playerColor === 'b') ? g.playerColor : null;
}
/* Voto del lato utente per la media: gradeW/gradeB del suo lato se
   presenti, altrimenti grade solo se il suo lato è noto e coincide.
   Non distinguibile -> escluso dalla media, non indovinato. */
function userGradeOf(g) {
  var side = userSideOf(g);
  if (!side) return null;
  var sideGrade = side === 'w' ? g.gradeW : g.gradeB;
  if (isObj(sideGrade) && typeof sideGrade.grade === 'number' && isFinite(sideGrade.grade) &&
      sideGrade.significantMoves !== 0)
    return sideGrade.grade;
  if (gradeSideOf(g) === side && hasAssignedGrade(g))
    return g.grade.grade;
  return null;
}
/* Voto assegnato davvero: significantMoves 0 = pagella 'voto non
   assegnato' (tutta teoria/libro), la lista non deve mostrare 10,0. */
function hasAssignedGrade(g) {
  return isObj(g) && isObj(g.grade) && typeof g.grade.grade === 'number' &&
    isFinite(g.grade.grade) && g.grade.significantMoves !== 0;
}
/* Ripara il collegamento voto<->Cronologia: cache analisi presente
   ma grade assente/'non assegnato' -> ricalcola il voto dalla cache
   (come fa la pagella) e lo salva sulla partita. */
function syncGradeFromCache(g) {
  if (!isObj(g) || hasAssignedGrade(g) || !g.analysisCache) return false;
  try {
    var built = chessFromGame(g);
    if (!built.ok || !built.moves.length) return false;
    var cached = analysesFromCache(g, built.moves);
    if (!cached) return false;
    var gW = gradeSafe(cached.analyses, 'w');
    var gB = gradeSafe(cached.analyses, 'b');
    var side = gradeSideOf(g) || defaultAnalysisSide(g, analysisNames(g));
    var graded = side === 'w' ? gW : gB;
    if (!graded.significantMoves) {
      side = side === 'w' ? 'b' : 'w';
      graded = side === 'w' ? gW : gB;
    }
    if (!graded.significantMoves) return false;
    gW.eloEst = estimateEloSafe(gW); gB.eloEst = estimateEloSafe(gB);
    g.grade = slimGrade(graded);
    g.gradeSide = side;
    g.gradeW = slimGrade(gW);
    g.gradeB = slimGrade(gB);
    return true;
  } catch (e) { return false; }
}
function gradeLabelOf(g) {
  var side = gradeSideOf(g);
  if (side) return 'voto ' + (side === 'w' ? '♔ Bianco' : '♚ Nero');
  var user = userSideOf(g);
  /* Lato voto ignoto: mostra solo da che lato eri, senza attribuirlo. */
  return user ? 'voto · eri ' + (user === 'w' ? '♔' : '♚') : 'voto';
}
function screenProgressi(view, arg) {
  var gradeRepaired = false;
  (Array.isArray(state.games) ? state.games : []).forEach(function (g) {
    if (syncGradeFromCache(g)) gradeRepaired = true;
  });
  if (gradeRepaired) save(true);
  var by = (state.puzzles && state.puzzles.byTheme) || {};
  var themes = Object.keys(by).filter(function (k) { return isObj(by[k]) && numOr(by[k].attempts, 0) >= 2; })
    .sort(function (a, b) { return numOr(by[b].attempts, 0) - numOr(by[a].attempts, 0); }).slice(0, 8);
  var games = (Array.isArray(state.games) ? state.games : []).filter(isObj).slice().reverse();
  var userGrades = games.map(userGradeOf).filter(function (v) { return v != null; });
  var avgGrade = userGrades.length ? (userGrades.reduce(function (s, v) { return s + v; }, 0) / userGrades.length) : null;
  view.innerHTML = recoveredBannerHtml() + header('Progressi', weaknessText()) +
    '<div class="grid3"><div class="card center" style="margin:0"><div class="stat-num">' + Math.round(state.profile.puzzleRating || 1300) + '</div><div class="muted small">Rating puzzle</div></div>' +
    '<div class="card center" style="margin:0"><div class="stat-num">' + (avgGrade != null ? avgGrade.toFixed(1).replace('.', ',') : '—') + '</div><div class="muted small">Voto medio (tuo lato)</div></div>' +
    '<div class="card center" style="margin:0"><div class="stat-num">' + activeStreak() + '</div><div class="muted small">Giorni di serie</div></div></div>' +
    (themes.length ? '<h2>Precisione per tema</h2><div class="card">' + themes.map(function (t) {
      var acc = clamp(Math.round(numOr(by[t].solved, 0) / Math.max(1, numOr(by[t].attempts, 0)) * 100), 0, 100);
      return '<div class="bar-row"><span>' + esc(themeName(t)) + '</span><span class="bar-track"><i style="width:' + acc + '%"></i></span><span>' + acc + '%</span></div>';
    }).join('') + '</div>' : '') +
    '<div class="card"><h3 style="margin-top:0">⬇ Importa partite online</h3>' +
    '<p class="muted">Chess.com e Lichess: scarica, analizza in batch e scopri i tuoi pattern.</p>' +
    '<button class="btn primary block" id="pg-import">Importa partite</button></div>' +
    '<h2 id="pg-history" tabindex="-1">🕘 Cronologia partite</h2>' +
    '<p class="muted small">Tutte le partite: giocate in app, importate e con amici. ' +
    'Tocca una partita: puoi rivederla subito sulla scacchiera con varianti, ' +
    'oppure analizzarla per voto ed errori.</p>' +
    '<div class="seg seg-wrap" id="pg-hist-filter">' +
    '<button type="button" data-f="tutte" class="on">Tutte</button>' +
    '<button type="button" data-f="app">Giocate in app</button>' +
    '<button type="button" data-f="importata">Importate</button>' +
    '<button type="button" data-f="amico">Amici / live</button></div>' +
    '<div id="pg-games" style="margin-top:10px"></div>' +
    '<h2>Impostazioni</h2><div class="card" id="pg-settings"></div>' +
    '<div class="card" id="pg-version"></div>' +
    '<h2>Dati: import / export</h2>' +
    (hydratePending
      ? '<div class="feedback warn"><div class="fb-title">Caricamento dati in corso…</div>' +
        'Export, ripristino e azzeramento sono bloccati finché partite e progressi ' +
        'non sono caricati del tutto: un backup ora sarebbe incompleto.</div>' : '') +
    (heavyMismatchFlag()
      ? '<div class="feedback bad"><div class="fb-title">⚠ Archivio dati incoerente</div>' +
        'I conteggi salvati non coincidono con l’archivio grande di questo dispositivo: ' +
        'qualche partita potrebbe non essere visibile. Esporta subito un backup ' +
        'e non azzerare i dati finché non hai verificato.</div>' : '') +
    '<div class="card">' +
    '<label class="field"><span>PGN o FEN (incolla qui)</span><textarea id="io-text" placeholder="Incolla un PGN per analizzarlo, o una FEN per studiare la posizione"></textarea></label>' +
    '<div class="grid2"><button class="btn" id="io-import-pgn">Importa PGN</button><button class="btn" id="io-import-fen">Studia FEN</button>' +
    '<button class="btn" id="io-export-pgn"' + (hydratePending ? ' disabled' : '') + '>Esporta partite (PGN)</button>' +
    '<button class="btn" id="io-export-backup"' + (hydratePending ? ' disabled' : '') + '>Esporta backup</button></div>' +
    '<label class="field"><span>Ripristina backup (file JSON)</span><input type="file" id="io-backup-file" accept=".json,application/json"' +
    (hydratePending ? ' disabled' : '') + '></label>' +
    '<p class="small muted" id="pg-storage-info"></p>' +
    '<p class="small muted">Partite, progressi e analisi restano su questo dispositivo. Fanno eccezione le funzioni online: ' +
    'il controllo automatico degli aggiornamenti contatta il server che ospita l’app (vede indirizzo IP e tipo di browser, come ogni sito); ' +
    'il modello Maia si scarica solo su tua richiesta da Hugging Face (modello) e jsDelivr (runtime ONNX), che vedono IP e tipo di browser; ' +
    'import partite (username inviato a Chess.com/Lichess) e partita live (broker PeerJS, relay pubblico ntfy.sh e avversario vedono mosse, chat e dati di connessione/IP; chi ha il codice stanza può anche scrivere sul relay fingendosi un giocatore, e ntfy conserva i messaggi in cache sul suo server) partono solo se le avvii tu. ' +
    'Il backup è l’unico modo per non perdere i progressi se cambi dispositivo, ma è un file <strong>JSON in chiaro, non cifrato</strong>: chiunque abbia il file può leggerne partite, progressi e note, conservalo come un documento privato.</p></div>' +
    '<button class="list-item" id="pg-licenses"><span><span class="li-title">Licenze open source</span><br><span class="li-sub">Stockfish, chess.js, puzzle Lichess, PeerJS, Maia, ONNX Runtime</span></span><span>›</span></button>';
  var gamesEl = $('#pg-games', view);
  bindRecoveredBanner(view);
  var allHistory = historyEntries();
  var histFilter = 'tutte';
  var shownGames = 30;
  function renderGamesList(focusIndex) {
    var list = allHistory.filter(function (g) {
      return histFilter === 'tutte' || historyKind(g) === histFilter;
    });
    gamesEl.innerHTML = '';
    if (!list.length) {
      gamesEl.innerHTML = '<div class="feedback">' +
        (allHistory.length ? 'Nessuna partita in questa categoria.'
          : 'Nessuna partita ancora: gioca la prima e la ritrovi qui, pronta da analizzare.') +
        '</div>';
      return;
    }
    var gameBtns = [];
    list.slice(0, shownGames).forEach(function (g) {
      var names = analysisNames(g);
      var opening = historyOpeningText(g);
      var nMoves = gameMovesUci(g).length;
      var b = document.createElement('button'); b.className = 'list-item'; b.type = 'button';
      b.innerHTML = '<span><span class="li-title">' +
        esc(names.w) + ' ♔ vs ♚ ' + esc(names.b) + ' · ' + esc(g.result || '*') +
        (g._inProgress ? ' <span class="chip">in corso</span>' : '') + '</span><br>' +
        '<span class="li-sub">' + fmtDateTime(g.date) + ' · ' + esc(historyBadge(g)) +
        (userSideOf(g) ? ' · eri ' + (userSideOf(g) === 'b' ? 'Nero' : 'Bianco') : '') +
        ' · ' + Math.ceil(nMoves / 2) + ' mosse' +
        (opening ? ' · ' + esc(opening) : '') + '</span></span>' +
        '<span>' + (hasAssignedGrade(g)
          ? '<strong>' + Number(g.grade.grade).toFixed(1).replace('.', ',') + '</strong><br>' +
            '<span class="muted small">' + gradeLabelOf(g) + ' ›</span>'
          : (isObj(g.grade) && g.grade.significantMoves === 0
            ? '<strong>—</strong><br><span class="muted small">voto non assegnato ›</span>'
            : '<span class="muted">analizza ›</span>')) + '</span>';
      b.onclick = function () { go('partita', { game: g }); };
      gamesEl.appendChild(b);
      gameBtns.push(b);
    });
    /* Focus sulla PRIMA partita appena rivelata da "Mostra altre":
       niente salto in fondo alla lista né focus perso. */
    if (typeof focusIndex === 'number' && gameBtns.length)
      gameBtns[Math.min(focusIndex, gameBtns.length - 1)].focus();
    if (list.length > shownGames) {
      var more = document.createElement('button');
      more.className = 'btn block'; more.type = 'button';
      more.textContent = 'Mostra altre partite (' + (list.length - shownGames) + ' rimanenti)';
      more.onclick = function () {
        var firstNew = shownGames; shownGames += 30;
        renderGamesList(firstNew);
      };
      gamesEl.appendChild(more);
    }
  }
  $$('#pg-hist-filter button', view).forEach(function (b) {
    b.onclick = function () {
      histFilter = b.dataset.f; shownGames = 30;
      $$('#pg-hist-filter button', view).forEach(function (x) {
        x.classList.toggle('on', x === b);
      });
      renderGamesList();
    };
  });
  renderGamesList();
  (function fillStorageInfo() {
    var el = $('#pg-storage-info', view);
    if (el) el.textContent = storageInfoText();
    setTimeout(function () {
      var el2 = $('#pg-storage-info', view);
      if (el2) el2.textContent = storageInfoText();
    }, 800);
  })();
  renderSettings($('#pg-settings', view));
  renderSwDiagnostics();
  $('#pg-import', view).onclick = function () { go('importa'); };
  $('#io-export-pgn', view).onclick = function () {
    if (hydrateGuard()) return;
    /* historyEntries: include anche le amico-link non ancora
       analizzate (vivono in friendGames, non in state.games). */
    var pgn = historyEntries().map(function (g) { return pgnOfGame(g); }).filter(Boolean).join('\n\n');
    if (!pgn) { toast('Nessuna partita da esportare.'); return; }
    download('scacchi-coach-partite.pgn', pgn);
  };
  $('#io-export-backup', view).onclick = function () {
    if (hydrateGuard()) return;
    if (!isObj(state.stats)) state.stats = {};
    state.stats.lastBackupAt = now(); /* anche dentro il backup esportato */
    var json, stripped = 0, auxDropped = 0;
    try { json = CC.store && CC.store.exportBackup ? CC.store.exportBackup(state) : JSON.stringify(state); }
    catch (e) { json = JSON.stringify(state); }
    try {
      var parsed = JSON.parse(json);
      var root = isObj(parsed.state) ? parsed.state : parsed;
      (root.games || []).forEach(function (g) {
        if (g && g.analysisCache) { delete g.analysisCache; stripped++; }
      });
      parsed.aux = collectAuxStorage();
      auxDropped = lastAuxCollectDropped;
      json = JSON.stringify(parsed);
    } catch (e) {}
    var mb = json.length / (1024 * 1024);
    download('scacchi-coach-backup.json', json, 'application/json');
    save(true);
    var infoEl = $('#pg-storage-info', view);
    if (infoEl) infoEl.textContent = storageInfoText();
    toast('Backup esportato (' + mb.toFixed(1).replace('.', ',') + ' MB, JSON in chiaro non cifrato: conservalo in un posto privato)' +
      (stripped ? ': cache analisi esclusa (' + stripped + '), si rigenera rianalizzando' : '') +
      (auxDropped ? '. Attenzione: ' + auxDropped + ' note/varianti di revisione NON incluse nel backup (troppo grandi)' : '') +
      (json.length > 32 * 1024 * 1024
        ? '. Attenzione: oltre 32 MB, questo backup non sarà reimportabile: riduci studi/partite.'
        : mb > 3 ? '. Attenzione: file grande, conservalo con cura.' : '.'), 8000);
  };
  $('#io-import-pgn', view).onclick = function () {
    if (hydrateGuard()) return;
    var text = $('#io-text', view).value.trim();
    if (!text) { toast('Incolla prima un PGN.'); return; }
    if (text.length > 300 * 1024) { toast('PGN troppo grande (oltre 300 KB): import rifiutato.'); return; }
    /* Cap per partita (600 semimosse), non sul totale: un file con tante
       partite piccole è legittimo. Totale comunque limitato. */
    var chunks = splitPgnGames(text);
    if (!chunks.length) chunks = [text];
    var imported = [], skipped = 0, duplicates = 0, invalid = 0, totalPlies = 0;
    /* Chiavi dedup precalcolate una volta (niente quadratico, e
       gameMovesUci non riparsa il PGN a ogni confronto). */
    var pgnSourceIds = new Set(), pgnAllKeys = new Set(), pgnNoIdKeys = new Set();
    (state.games || []).forEach(function (g) {
      if (!isObj(g)) return;
      var xsid = g.sourceId || pgnMetaHeader(g, 'SourceId');
      var key = (startFenOf(g) || '') + '\n' + gameMovesUci(g).join(' ');
      pgnAllKeys.add(key);
      if (xsid) sourceIdVariants(xsid, importedSource(g))
        .forEach(function (v) { pgnSourceIds.add(v); });
      else pgnNoIdKeys.add(key);
    });
    chunks.forEach(function (chunk, chunkIdx) {
      if (chunkIdx >= 200 || totalPlies > 20000) { skipped++; return; }
      /* parsePgnHeaders: header anche sulla stessa riga/movetext
         ('[White "Audit Bianco1"] [Black "Audit Nero2"] 1. e4'),
         altrimenti Black si perdeva e restava il fallback 'Nero'. */
      var headers = parsePgnHeaders(chunk);
      if (pgnExceedsPlyCap(chunk, PGN_MAX_PLIES)) { skipped++; return; }
      var c = newChess();
      try { loadPgnSmart(c, chunk); } catch (e) { invalid++; return; }
      var hist = c.history({ verbose: true });
      if (!hist.length || hist.length > 600 || totalPlies + hist.length > 20000) { skipped++; return; }
      totalPlies += hist.length;
      var startFen = null;
      if (headers.FEN && tryChess(headers.FEN) && headers.FEN !== START_FEN) startFen = headers.FEN;
      else if (hist[0] && hist[0].before !== START_FEN) startFen = hist[0].before;
      var movesUci = hist.map(moveUci);
      var chunkSourceId = headers.SourceId || null;
      var pgnKey = (startFen || '') + '\n' + movesUci.join(' ');
      if (chunkSourceId && !pgnSourceIds.has(chunkSourceId)) {
        var altChunkSid = sourceIdVariants(chunkSourceId, headers.Source)
          .filter(function (v) { return pgnSourceIds.has(v); })[0];
        if (altChunkSid) chunkSourceId = altChunkSid;
      }
      var isDup = chunkSourceId
        ? (pgnSourceIds.has(chunkSourceId) || pgnNoIdKeys.has(pgnKey))
        : pgnAllKeys.has(pgnKey);
      if (isDup) { duplicates++; return; }
      var result = derivePgnResult(c, chunk, headers);
      /* Data dal PGN se valida (YYYY.MM.DD / YYYY-MM-DD, data vera,
         non futura): altrimenti oggi. I commenti PGN non vengono
         conservati: pgnOfGame rigenera il PGN dalle mosse. */
      var pgnDate = now();
      var dm = String(headers.Date || '').trim().match(/^(\d{4})[.-](\d{2})[.-](\d{2})$/);
      if (dm) {
        var dy = Number(dm[1]), dmo = Number(dm[2]), dd = Number(dm[3]);
        var dt = new Date(Date.UTC(dy, dmo - 1, dd, 12));
        if (dy >= 1800 && dt.getUTCFullYear() === dy &&
            dt.getUTCMonth() === dmo - 1 && dt.getUTCDate() === dd &&
            dt.getTime() <= now()) pgnDate = dt.getTime();
      }
      var g = { id: uid(), date: pgnDate, playerColor: 'w', level: 'importata', mode: 'importata',
        result: result, startFen: startFen, fromFenStart: startFen, pgn: chunk, movesUci: movesUci, grade: null, opening: null,
        white: cleanImportedTitle(headers.White, 120), black: cleanImportedTitle(headers.Black, 120),
        playerSideKnown: false,
        source: headers.Source || null, sourceId: chunkSourceId,
        timeClass: headers.TimeClass || null };
      g.pgn = pgnOfGame(g);
      if (CC.store && CC.store.addGame) { try { CC.store.addGame(state, g); } catch (e) { state.games.push(g); } }
      else state.games.push(g);
      pgnAllKeys.add(pgnKey);
      if (chunkSourceId) sourceIdVariants(chunkSourceId, headers.Source)
        .forEach(function (v) { pgnSourceIds.add(v); });
      else pgnNoIdKeys.add(pgnKey);
      imported.push(g);
    });
    if (!imported.length) {
      toast(duplicates ? 'Partita già presente: nessun duplicato importato.'
        : invalid ? 'PGN non valido: controlla il testo.'
        : 'Nessuna partita importabile (vuota o oltre 600 semimosse).');
      return;
    }
    save(true);
    /* Aggiorna subito la cronologia dietro la conferma: conteggio e
       lista non devono restare stantii finche' non scegli. */
    allHistory = historyEntries(); renderGamesList();
    var storageInfoEl = $('#pg-storage-info', view);
    if (storageInfoEl) storageInfoEl.textContent = storageInfoText();
    var note = imported.length + (imported.length === 1 ? ' partita importata' : ' partite importate') +
      (duplicates ? ', ' + duplicates + ' duplicati saltati' : '') +
      (skipped + invalid ? ', ' + (skipped + invalid) + ' saltate' : '') + '.';
    if (imported.length === 1) {
      confirmModal('PGN importato', note + ' Vuoi analizzarla ora? Potrai scegliere lato e profondità.', 'Analizza').then(function (ok) {
        if (ok) go('analisi', { game: imported[0] }); else go('progressi');
      });
    } else { toast(note); go('progressi'); }
  };
  $('#io-import-fen', view).onclick = function () {
    var text = $('#io-text', view).value.trim();
    var fenErr = validateFenStrict(text);
    if (fenErr) { toast(fenErr); return; }
    var c = tryChess(text);
    if (!c) { toast('FEN non valida.'); return; }
    go('posizione', { fen: c.fen() });
  };
  $('#io-backup-file', view).onchange = function (e) {
    if (hydrateGuard()) { e.target.value = ''; return; }
    var file = e.target.files && e.target.files[0]; if (!file) return;
    if (file.size > 32 * 1024 * 1024) { toast('Backup troppo grande (oltre 32 MB): ripristino rifiutato.'); e.target.value = ''; return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        if (String(reader.result).length > 32 * 1024 * 1024) { toast('Backup troppo grande (oltre 32 MB): ripristino rifiutato.'); return; }
        var backupJson = String(reader.result);
        var backupAux = null;
        try {
          var backupParsed = JSON.parse(backupJson);
          if (isObj(backupParsed) && isObj(backupParsed.aux))
            backupAux = backupParsed.aux;
        } catch (e) {}
        /* Preview PURA per i conteggi: nessun effetto sullo stato finché
           non confermi (annulla = niente). Il commit vero avviene solo
           dopo la conferma, con importBackup(json) senza preview. */
        var preview = CC.store && CC.store.importBackup
          ? CC.store.importBackup(backupJson, { preview: true })
          : mergeState(JSON.parse(backupJson));
        var cnt = function (s, f) {
          var v = s && s[f];
          return Array.isArray(v) ? v.length
            : (typeof v === 'number' && isFinite(v) ? v : 0);
        };
        var emptyFile = !cnt(preview, 'games') && !cnt(preview, 'studies') &&
          !cnt(preview, 'mistakes') && !cnt(preview, 'friendGames');
        confirmModal('Ripristinare il backup?',
          'Nel file: ' + cnt(preview, 'games') + ' partite, ' +
          cnt(preview, 'studies') + ' studi, ' + cnt(preview, 'mistakes') +
          ' errori. Ora hai: ' + cnt(state, 'games') + ' partite, ' +
          cnt(state, 'studies') + ' studi, ' + cnt(state, 'mistakes') +
          ' errori. I dati attuali verranno sostituiti.' +
          (emptyFile ? ' Attenzione: il file sembra vuoto.' : ''),
          'Ripristina').then(function (ok) {
          if (!ok) return; /* annulla: preview pura, nessun effetto */
          try {
            var imported = CC.store && CC.store.importBackup
              ? CC.store.importBackup(backupJson) : preview;
            state = mergeState(imported);
            clearAuxStorageKeys(); /* come il reset: via note revisione/nome live/guest-id vecchi */
            var auxExpected = isObj(backupAux)
              ? Object.keys(backupAux).filter(function (k) {
                  return auxStorageKeyOk(k) &&
                    typeof backupAux[k] === 'string';
                }).length : 0;
            var auxRestored = restoreAuxStorage(backupAux); /* vecchi backup senza aux: no-op */
            if (state && state.aux) delete state.aux; /* aux non e' stato */
            save(true); applyTheme();
            toast('Backup ripristinato ✓' +
              (auxExpected > auxRestored
                ? ' Attenzione: ' + (auxExpected - auxRestored) +
                  ' note/varianti di revisione non ripristinate ' +
                  '(troppo grandi o non valide).' : ''),
              auxExpected > auxRestored ? 8000 : 3200);
            go('oggi');
          } catch (err) { toast('Backup non valido: ' + (err.message || err)); }
        });
      } catch (err) { toast('Backup non valido: ' + (err.message || err)); }
      e.target.value = '';
    };
    reader.onerror = function () { e.target.value = ''; };
    reader.readAsText(file);
  };
  $('#pg-licenses', view).onclick = function () { go('licenze'); };
  if (arg && arg.history) {
    /* Ingresso da Gioca: porta davvero alla lista, non in cima a Progressi. */
    setTimeout(function () {
      var h = $('#pg-history', view);
      if (!h) return;
      var reduced = false;
      try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
      if (h.scrollIntoView) {
        try { h.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); }
        catch (e) { h.scrollIntoView(); }
      }
      try { h.focus({ preventScroll: true }); } catch (e) { try { h.focus(); } catch (e2) {} }
    }, 0);
  }
}
function renderSettings(el) {
  var s = settings();
  function switchRow(key, label, sub) {
    return '<div class="switch-row"><span><label for="set-' + key + '"><strong>' + label + '</strong></label>' + (sub ? '<br><span class="muted small">' + sub + '</span>' : '') + '</span>' +
      '<label class="switch"><input type="checkbox" id="set-' + key + '" aria-label="' + label + '" data-set="' + key + '"' + (s[key] ? ' checked' : '') + '><i></i></label></div>';
  }
  var boardThemes = [['verde','Verde','#eeeed2','#769656'],['marrone','Marrone','#f0d9b5','#946f51'],
    ['legno','Legno','#f0d9b5','#b58863'],['blu','Blu','#dee3e6','#6f8fae'],
    ['grigio','Grigio','#e8e8e8','#8a8f98'],['viola','Viola','#e6def2','#7d6ba8'],
    ['notte','Notte','#9db4c8','#2e4055'],['contrasto','Contrasto','#ffffff','#3a3a3a']];
  var pieceSets = [['classico','Classico','♔♕♖♗♘♙ ♚♛♜♝♞♟'],
    ['contorno','Contorno','♔♕♖♗♘♙'],['pieno','Pieno','♚♛♜♝♞♟']];
  el.innerHTML =
    '<label class="field"><span>Tema app</span><select id="set-theme">' +
    [['auto', 'Automatico'], ['scuro', 'Scuro'], ['chiaro', 'Chiaro']].map(function (o) { return '<option value="' + o[0] + '"' + ((s.uiTheme || s.appTheme || 'auto') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
    '<h3>Tema scacchiera</h3><div class="theme-preview" id="set-boards">' +
    boardThemes.map(function (t) {
      var cells = '';
      for (var i = 0; i < 8; i++) cells += '<i style="background:' + (((i + Math.floor(i / 4)) % 2) ? t[3] : t[2]) + '"></i>';
      return '<button type="button" class="theme-swatch' + (boardThemeName() === t[0] ? ' on' : '') + '" data-board="' + t[0] + '">' +
        '<span class="mini">' + cells + '</span>' + t[1] + '</button>';
    }).join('') + '</div>' +
    '<h3>Set pezzi</h3><div class="theme-preview" id="set-pieces">' +
    pieceSets.map(function (t) {
      return '<button type="button" class="theme-swatch' + (pieceSetName() === t[0] ? ' on' : '') + '" data-pieces="' + t[0] + '">' +
        '<span class="piece-preview">' + t[2] + '</span><br>' + t[1] + '</button>';
    }).join('') + '</div>' +
    '<div class="board-wrap" style="max-width:280px"><div id="theme-demo"></div></div>' +
    switchRow('sound', 'Suoni') + switchRow('vibrate', 'Vibrazione') + switchRow('coords', 'Coordinate sulla scacchiera') +
    switchRow('autoQueen', 'Promuovi sempre a donna', 'Disattivato impari anche le sottopromozioni') +
    switchRow('antiBlunder', 'Avviso anti-blunder', 'Solo in modalità allenamento') +
    '<button class="btn danger block" id="set-reset" style="margin-top:14px"' +
    (hydratePending ? ' disabled' : '') + '>Azzera tutti i dati</button>' +
    (hydratePending ? '<p class="small muted">Azzeramento bloccato finché il caricamento dati non finisce.</p>' : '');
  $('#set-theme', el).onchange = function (e) { s.uiTheme = e.target.value; save(); applyTheme(); };
  var demoChess = newChess(); /* posizione iniziale pulita */
  var demoBoard = new Board($('#theme-demo', el), { chess: demoChess, orientation: 'w', interactive: false });
  onCleanup(function () { demoBoard.destroy(); });
  $$('[data-board]', el).forEach(function (b) {
    b.onclick = function () {
      setBoardTheme(b.dataset.board, null); save();
      $$('[data-board]', el).forEach(function (x) { x.classList.toggle('on', x === b); });
      demoBoard.render(); toast('Tema scacchiera aggiornato.');
    };
  });
  $$('[data-pieces]', el).forEach(function (b) {
    b.onclick = function () {
      setBoardTheme(null, b.dataset.pieces); save();
      $$('[data-pieces]', el).forEach(function (x) { x.classList.toggle('on', x === b); });
      demoBoard.render(); toast('Set pezzi aggiornato.');
    };
  });
  $$('[data-set]', el).forEach(function (input) {
    input.onchange = function () {
      s[input.dataset.set] = input.checked; save();
      if (input.dataset.set === 'coords') demoBoard.render();
    };
  });
  $('#set-reset', el).onclick = function () {
    if (hydrateGuard()) return;
    confirmModal('Azzerare tutto?', 'Partite, progressi ed errori verranno cancellati da questo dispositivo. Esporta prima un backup se vuoi conservarli.', 'Azzera').then(function (ok) {
      if (ok) {
        state = fallbackDefault();
        /* clear() prima del save: via archivio pesante IndexedDB,
           backup corrotto e salvataggi pendenti; poi si persiste
           lo stato azzerato (l'ordine inverso cancellerebbe anche lui). */
        try { if (CC.store && CC.store.clear) CC.store.clear(); } catch (e) {}
        clearAuxStorageKeys();
        save(true); applyTheme(); go('oggi');
      }
    });
  };
}
/* Linee analisi posizione: terminali detti per quello che sono
   (matto/stallo, non "nessuna linea"), linee senza cp/mate scartate
   (non +0,00 inventato), motore etichettato senza ambiguita'
   (Stockfish attivo vs motore di riserva) ed eval lato Bianco. */
function positionAnalysisHtml(r, fen) {
  var probe = tryChess(fen);
  if (probe && probe.isCheckmate()) {
    var winner = probe.turn() === 'w' ? 'Nero' : 'Bianco';
    return { html: '<div class="fb-title">Scacco matto</div>' +
      'Vince il ' + winner + ': la posizione è terminale, ' +
      'non c’è nessuna linea da calcolare.', bestmove: null, terminal: true };
  }
  if (probe && (probe.isStalemate() || probe.isDraw() ||
      probe.isInsufficientMaterial())) {
    return { html: '<div class="fb-title">' +
      (probe.isStalemate() ? 'Stallo: patta' : 'Patta') + '</div>' +
      'Posizione terminale: non c’è nessuna linea da calcolare.',
      bestmove: null, terminal: true };
  }
  var lines = ((r && r.lines) || []).filter(function (l) {
    return l && (l.cp != null || l.mate != null) && l.pv && l.pv.length;
  });
  if (!lines.length) {
    return { html: '<div class="fb-title">Analisi non riuscita</div>' +
      'Il motore non ha dato linee valutate: riprova tra un attimo.',
      bestmove: null };
  }
  var engineLabel = r && r.engine === 'fallback' ? 'motore di riserva'
    : r && r.engine === 'stockfish' ? 'Stockfish attivo' : 'motore';
  var degraded = !!(r && (r.degraded || r.degradedRetry || r.timeout ||
    r.cancelled)) || lines.some(function (l) { return !!l.bound; });
  var linesHtml = lines.map(function (l, i) {
    var pvSan = [], c = tryChess(fen);
    try {
      (l.pv || []).slice(0, 6).forEach(function (u) {
        pvSan.push(sanIt(applyUci(c, u).san));
      });
    } catch (e) {}
    return '<p><strong>' + (i + 1) + '. ' + esc(pvSan[0] || '') +
      '</strong> <span class="muted">(' + esc(evalText(l.cp, l.mate)) +
      ')</span><br><span class="small muted">' + esc(pvSan.join(' ')) +
      '</span></p>';
  }).join('');
  return { html: '<div class="fb-title">Linee del ' + engineLabel +
      '</div>' +
      (degraded ? '<p class="small muted">Valutazione degradata ' +
        '(timeout o linea bound): prendila come indicativa.</p>' : '') +
      linesHtml,
    bestmove: (r && r.bestmove) || lines[0].pv[0] || null };
}
function screenPosizione(view, arg) {
  var fen = arg && arg.fen;
  var chess = tryChess(fen);
  if (!chess) {
    view.innerHTML = backBtn('progressi', 'Progressi') +
      '<div class="feedback bad">Posizione non valida.</div>' +
      '<button class="btn primary block" id="pos-exit">Vai a Progressi</button>';
    bindBack(view);
    $('#pos-exit', view).onclick = function () { go('progressi'); };
    return;
  }
  view.innerHTML = backBtn('progressi', 'Progressi') + header('Studio posizione', 'Tocca a ' + (chess.turn() === 'w' ? 'Bianco' : 'Nero') + '. Puoi muovere entrambi i colori o chiedere al motore.') +
    '<div class="board-wrap"><div id="pos-board"></div></div>' +
    '<div id="pos-msg" class="feedback" aria-live="polite" tabindex="-1"></div>' +
    '<p class="muted small" id="pos-fen"></p>' +
    '<div class="controls"><button class="btn primary" id="pos-analyze">Analizza</button><button class="btn" id="pos-undo" disabled>↩ Indietro</button>' +
    '<button class="btn" id="pos-flip">⇅ Capovolgi</button><button class="btn" id="pos-play">Gioca da qui</button></div>';
  bindBack(view);
  var ct = compToken(view);
  var posToken = 0, posAnalyzing = false;
  var board = new Board($('#pos-board', view), {
    chess: chess, orientation: chess.turn(), movableColor: null, interactive: true,
    onMove: function (from, to, promo) {
      var clone = tryChess(chess.fen()); var mv;
      try { mv = applyUci(clone, from + to + (promo || '')); } catch (e) { return Promise.resolve(false); }
      applyUci(chess, from + to + (promo || ''));
      posToken++; /* invalida un'analisi in corso sulla vecchia posizione */
      board.setPosition(chess, mv); board.setArrows([]);
      renderPosMsg('Ultima mossa: <strong>' + esc(sanIt(mv.san)) + '</strong>');
      return Promise.resolve(true);
    }
  });
  onCleanup(function () { board.destroy(); });
  function renderPosMsg(prefix) {
    var msgEl = $('#pos-msg', view); if (!msgEl) return;
    /* Live region: solo ultima mossa e chi tocca. La FEN intera
       letta a ogni mossa e' inutilizzabile: sta in #pos-fen,
       elemento separato non-live. */
    msgEl.innerHTML = (prefix ? prefix + ' · ' : '') +
      'Tocca a <strong>' + (chess.turn() === 'w' ? 'Bianco' : 'Nero') + '</strong>';
    var fenEl = $('#pos-fen', view);
    if (fenEl) fenEl.textContent = 'FEN: ' + chess.fen();
    var undoB = $('#pos-undo', view);
    if (undoB) {
      var undoWasFocused = document.activeElement === undoB;
      undoB.disabled = !chess.history().length;
      if (undoB.disabled && undoWasFocused) msgEl.focus();
    }
  }
  renderPosMsg('');
  $('#pos-analyze', view).onclick = function () {
    if (posAnalyzing) return; /* doppio tap: una sola analisi in volo */
    var msg = $('#pos-msg', view);
    var fenNow = chess.fen();
    var terminal = positionAnalysisHtml(null, fenNow);
    if (terminal.terminal) {
      posToken++; board.setArrows([]);
      msg.innerHTML = terminal.html;
      return;
    }
    if (!engineReady()) { toast('Motore non disponibile.'); return; }
    posAnalyzing = true;
    msg.innerHTML = '<span class="spin"></span> Analizzo…';
    var token = ++posToken;
    analyze(fenNow, { movetime: 1200, multipv: 3 }).then(function (r) {
      posAnalyzing = false;
      if (!ct.alive() || token !== posToken || chess.fen() !== fenNow) return;
      var out = positionAnalysisHtml(r, fenNow);
      msg.innerHTML = out.html;
      if (out.bestmove) board.setArrows([{ from: out.bestmove.slice(0, 2), to: out.bestmove.slice(2, 4) }]);
      else board.setArrows([]);
    }).catch(function () {
      posAnalyzing = false;
      if (ct.alive() && token === posToken && chess.fen() === fenNow)
        msg.textContent = 'Analisi non riuscita.';
    });
  };
  $('#pos-undo', view).onclick = function () {
    if (!chess.history().length) return;
    posToken++;
    var undoneMv = chess.undo();
    var histLeft = chess.history({ verbose: true });
    board.setPosition(chess, histLeft.length ? histLeft[histLeft.length - 1] : null);
    board.setArrows([]);
    renderPosMsg(undoneMv ? 'Annullata: <strong>' + esc(sanIt(undoneMv.san)) + '</strong>' : '');
  };
  $('#pos-flip', view).onclick = function () { board.flip(); };
  $('#pos-play', view).onclick = function () {
    confirmOverwriteCurrentGame().then(function (ok) {
      if (!ok || !ct.alive()) return;
      var game = { id: uid(), playerColor: chess.turn(), level: clamp(Math.round(numOr(settings().level, 1300)), 600, 2800), mode: 'allenamento', tc: 'nessuno',
        fen: chess.fen(), startFen: chess.fen(), pgn: '', movesUci: [], clocks: null, hintsUsed: 0, startedAt: now(), orientation: chess.turn(), fromFenStart: chess.fen() };
      state.currentGame = game; save(true);
      go('gioca', { fromFen: game });
    });
  };
}
function screenLicenze(view) {
  view.innerHTML = backBtn('progressi', 'Progressi') + header('Licenze open source', 'Scacchi Coach usa componenti liberi: ecco quali e con quali licenze.') +
    '<div class="card"><h3 style="margin-top:0">Stockfish</h3><p>Motore scacchistico, licenza <strong>GPLv3</strong>. Il codice sorgente del motore è disponibile su stockfishchess.org e nel repository stockfish.js. Questa app lo usa senza modifiche, come componente separato.</p></div>' +
    '<div class="card"><h3 style="margin-top:0">chess.js</h3><p>Regole e generazione delle mosse legali, licenza <strong>BSD</strong> (2 clausole).</p></div>' +
    '<div class="card"><h3 style="margin-top:0">Puzzle Lichess</h3><p>Database di puzzle tattici rilasciato da Lichess con licenza <strong>CC0</strong> (dominio pubblico). Nomi delle aperture dal dataset lichess-org/chess-openings, anch’esso CC0.</p></div>' +
    '<div class="card"><h3 style="margin-top:0">PeerJS</h3><p>Connessione live con un amico via WebRTC (client 1.5.5 incluso nell’app), licenza <strong>MIT</strong>, Copyright (c) PeerJS contributors.</p></div>' +
    '<div class="card"><h3 style="margin-top:0">Maia-3 5M</h3><p>Modello neurale che prevede mosse umane a un dato Elo, scaricato al primo uso. Licenza <strong>AGPL-3.0</strong> (CSSLab, University of Toronto).</p></div>' +
    '<div class="card"><h3 style="margin-top:0">ONNX Runtime Web</h3><p>Runtime di inferenza per Maia, scaricato al primo uso. Licenza <strong>MIT</strong>, Copyright (c) Microsoft Corporation.</p></div>' +
    '<div class="card"><h3 style="margin-top:0">Contenuti didattici</h3><p>Spiegazioni, repertorio, finali ed esercizi di strategia sono testi originali scritti per questa app, in italiano.</p></div>';
  bindBack(view);
}

/* ---------- avvio ---------- */
var SCREENS = {
  oggi: screenOggi, allenati: screenAllenati, gioca: screenGioca, progressi: screenProgressi,
  puzzle: screenPuzzle, aperture: screenAperture, apertura: screenApertura, finali: screenFinali,
  finale: screenFinale, strategia: screenStrategia, errori: screenErrori, analisi: screenAnalisi,
  posizione: screenPosizione, licenze: screenLicenze,
  studio: screenStudio, studioPartita: screenStudioPartita,
  studioLezione: screenStudioLezione, puzzlePersonale: screenPuzzlePersonale,
  amico: screenAmico, importa: screenImporta, live: screenLive,
  partita: screenPartita, revisione: screenRevisione
};
function moduleCheck() {
  var missing = [];
  if (!ChessCtor()) missing.push('regole scacchi (chess.js)');
  if (!CC.engine) missing.push('motore');
  if (!CC.coach) missing.push('coach');
  if (!CC.store) missing.push('salvataggio');
  if (!Array.isArray(CC.puzzles) || !CC.puzzles.length) missing.push('puzzle');
  if (!CC.content) missing.push('contenuti');
  if (!Array.isArray(CC.eco) || !CC.eco.length) missing.push('aperture ECO');
  if (!isObj(CC.study) || !Array.isArray(CC.study.games) ||
      !Array.isArray(CC.study.lessons)) missing.push('biblioteca di studio');
  var el = $('#module-warning');
  if (missing.length && el) {
    el.hidden = false;
    el.textContent = 'Attenzione: moduli non caricati (' + missing.join(', ') + '). Alcune funzioni saranno limitate, ma l’app resta utilizzabile.';
  }
}
/* Storage persistente: best effort, mai bloccante. Senza, il browser
   può sfrattare localStorage/Cache sotto pressione di spazio. */
var storagePersisted = null, storageEstimate = null;
function requestPersistentStorage() {
  try {
    if (!navigator.storage) return;
    if (navigator.storage.persist) {
      Promise.resolve(navigator.storage.persist()).then(function (ok) {
        storagePersisted = !!ok;
      }).catch(function () {});
    }
    if (navigator.storage.estimate) {
      Promise.resolve(navigator.storage.estimate()).then(function (est) {
        storageEstimate = est || null;
      }).catch(function () {});
    }
  } catch (e) {}
}
/* Byte leggibili: mai '146484 MB', quota grande in GB. */
function formatBytesIt(bytes) {
  var b = numOr(bytes, 0);
  if (b < 1024) return Math.round(b) + ' B';
  if (b < 1024 * 1024) return Math.round(b / 1024) + ' KB';
  if (b < 1024 * 1024 * 1024)
    return (b / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  if (b < 1024 * 1024 * 1024 * 1024)
    return (b / (1024 * 1024 * 1024)).toFixed(1).replace('.', ',') + ' GB';
  return (b / (1024 * 1024 * 1024 * 1024)).toFixed(1).replace('.', ',') + ' TB';
}
function storageInfoText() {
  var bits = [];
  try {
    var mode = CC.store && CC.store.storageMode ? CC.store.storageMode() : null;
    if (mode === 'indexeddb') {
      bits.push('partite e analisi nell’archivio grande (IndexedDB): ' +
        (Array.isArray(state.games) ? state.games.length : 0) +
        ' partite in cronologia, tetto 500');
    } else if (mode === 'localstorage') {
      bits.push('archivio grande non disponibile: dati nel piccolo archivio ' +
        'del browser, le analisi salvate più vecchie vengono sfrattate ' +
        'automaticamente quando lo spazio finisce');
    }
  } catch (e) {}
  if (storagePersisted === true) bits.push('archiviazione persistente attiva ✓');
  else if (storagePersisted === false) bits.push('archiviazione non persistente: il browser potrebbe cancellare i dati, esporta backup regolari');
  if (storageEstimate && isFinite(storageEstimate.usage)) {
    bits.push('spazio usato ≈ ' + formatBytesIt(storageEstimate.usage) +
      (isFinite(storageEstimate.quota) && storageEstimate.quota > 0
        ? ' su ≈ ' + formatBytesIt(storageEstimate.quota) + ' disponibili' : ''));
  }
  var lastBackup = state.stats && state.stats.lastBackupAt;
  bits.push(lastBackup ? 'ultimo backup: ' + fmtDateTime(lastBackup) : 'nessun backup esportato finora');
  var text = bits.join(' · ') + '.';
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function init() {
  loadState();
  requestPersistentStorage();
  applyTheme();
  if (window.matchMedia) {
    try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch (e) {}
  }
  $$('#bottomnav button').forEach(function (b) { b.onclick = function () { go(b.dataset.nav); }; });
  document.addEventListener('click', function () { setTimeout(function () { syncAriaPressed(document); }, 0); });
  moduleCheck();
  var status = $('#engine-status');
  if (CC.engine && CC.engine.onEngine) {
    CC.engine.onEngine(function (kind) { updateEngineLabel(kind); });
  }
  if (CC.engine && CC.engine.init) {
    /* Primo handshake fallito != fallback per sempre: il motore riprova
       alla prossima analisi; qui ritentiamo anche l'init e aggiorniamo
       l'etichetta, che altrimenti resterebbe "motore interno" stantia. */
    var tryEngineInit = function (attempt) {
      /* reset reale: dopo 2 guasti il fallback era sticky e init()
         senza reset non riprovava mai davvero. */
      CC.engine.init(attempt ? { reset: true } : undefined).then(function (kind) {
        updateEngineLabel(kind);
        if (kind !== 'stockfish' && attempt < 3)
          setTimeout(function () { tryEngineInit(attempt + 1); }, 4000 * (attempt + 1));
      }).catch(function () {
        syncEngineLabel();
        if (!CC.engine.lastEngine || !CC.engine.lastEngine()) updateEngineLabel('fallback');
        if (attempt < 3) setTimeout(function () { tryEngineInit(attempt + 1); }, 4000 * (attempt + 1));
      });
    };
    tryEngineInit(0);
  } else if (status) status.textContent = 'motore di riserva';
  window.addEventListener('pagehide', function () { flushSave(true); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushSave(true);
    else if (document.visibilityState === 'visible' && swUpdateManager)
      swUpdateManager.onVisible();
  });
  window.addEventListener('pageshow', function () {
    if (swUpdateManager) swUpdateManager.onVisible();
  });
  window.addEventListener('online', function () {
    if (swUpdateManager) swUpdateManager.check(false);
  });
  if (swUpdateManager) swUpdateManager.start();
  window.addEventListener('hashchange', function () {
    var payload = friendHashPayload();
    if (payload && location.hash !== lastFriendHash) {
      lastFriendHash = location.hash;
      go('amico', { payload: payload });
      return;
    }
    var lc = liveHashCode();
    if (lc && (currentScreen !== 'live' || window.__ccLiveCode !== lc))
      go('live', { code: lc });
  });
  var friendPayload = friendHashPayload();
  var liveCode0 = liveHashCode();
  function firstScreen() {
    if (friendPayload) {
      lastFriendHash = location.hash;
      go('amico', { payload: friendPayload });
    } else if (liveCode0) go('live', { code: liveCode0 });
    else go('oggi');
    setTimeout(warnNotPersistent, 600);
  }
  /* Idratazione IndexedDB (cronologia/cache analisi) PRIMA della prima
   * schermata: altrimenti Progressi mostrerebbe zero partite e un
   * save precoce potrebbe sovrascrivere i pesanti con liste vuote.
   * Timeout di sicurezza: se IndexedDB è appeso, si parte comunque
   * con lo stato localStorage e i save restano sul fallback pieno
   * finché hydrate non si risolve. */
  if (CC.store && CC.store.onHeavyError) {
    CC.store.onHeavyError(function (info) {
      if (info && info.ok && (info.droppedCache || info.droppedExplorations ||
          info.droppedPgn)) {
        var lostHeavy = [];
        if (info.droppedCache) lostHeavy.push(info.droppedCache + ' analisi salvate (cache, rigenerabili)');
        if (info.droppedExplorations) lostHeavy.push(info.droppedExplorations + ' esplorazioni/varianti salvate');
        if (info.droppedPgn) lostHeavy.push(info.droppedPgn + ' PGN salvati');
        toast('Spazio pieno: ho cancellato ' + lostHeavy.join(' e ') +
          '. Le partite sono salve. Esporta un backup da Progressi.', 8000);
      } else if (info && !info.ok) {
        toast('Salvataggio partite non riuscito (spazio pieno?): ' +
          'esporta subito un backup da Progressi.', 8000);
      }
    });
  }
  if (CC.store && CC.store.hydrate) {
    hydratePending = true;
    var view0 = $('#view');
    if (view0) view0.innerHTML = '<div class="card"><p><span class="spin"></span> Carico partite e progressi…</p></div>';
    var started = false;
    var startOnce = function () { if (!started) { started = true; firstScreen(); } };
    setTimeout(startOnce, 4000);
    Promise.resolve(CC.store.hydrate(state)).then(function (info) {
      hydratePending = false;
      state = repairState(state);
      if ((info && info.heavyMismatch) || heavyMismatchFlag()) {
        toast('⚠ Archivio dati incoerente: qualche partita potrebbe non essere ' +
          'visibile. Esporta subito un backup da Progressi e non azzerare i dati.', 9000);
      }
      ['io-export-pgn', 'io-export-backup', 'io-backup-file', 'set-reset']
        .forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.disabled = false;
        });
      if (info && info.migrated) {
        toast('Dati spostati nell’archivio grande di questo dispositivo: ' +
          ((info.counts && info.counts.games) || 0) +
          ' partite in cronologia, niente perso ✓', 6000);
      } else if (info && info.mode === 'localstorage' &&
                 info.expectedCounts && info.expectedCounts.games > 0) {
        toast('Archivio grande non accessibile: partite temporaneamente ' +
          'non visibili, non cancellare i dati del sito ed esporta un backup.', 9000);
      } else if (info && info.expectedCounts &&
                 info.expectedCounts.games > 0 &&
                 (!info.counts || info.counts.games === 0)) {
        toast('Attenzione: la cronologia risulta vuota ma era attese ' +
          info.expectedCounts.games + ' partite. Esporta un backup e non azzerare i dati.', 9000);
      }
      /* Hydrate finito dopo il timeout di 4 s: la schermata dati
         gia' a schermo mostra ancora lo stato localStorage (zero
         partite). Ridisegnala con i dati veri, ma mai sopra una
         modale o una partita/live in corso. */
      var wasStarted = started;
      startOnce();
      if (wasStarted && !modalOpen() && !hasActiveGameForSwUpdate() &&
          (currentScreen === 'oggi' || currentScreen === 'progressi' ||
           currentScreen === 'allenati'))
        go(currentScreen);
    }).catch(function () { hydratePending = false; startOnce(); });
  } else {
    firstScreen();
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
