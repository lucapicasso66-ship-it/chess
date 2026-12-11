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
      fromPgn.loadPgn(String(game.pgn));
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
  var m = String(game.pgn).match(new RegExp('^\\[' + name + '\\s+"([^"]*)"\\]', 'm'));
  if (!m) return null;
  var v = m[1].replace(/["\[\]\\]/g, '').trim().slice(0, 60);
  return v && v !== '?' ? v : null;
}
function pgnOfGame(game) {
  var built = chessFromGame(game);
  var chess = built.chess;
  try {
    chess.header('Event', 'Scacchi Coach');
    chess.header('Site', 'Offline');
    try { chess.header('Date', new Date(game.date || now()).toISOString().slice(0, 10).replace(/-/g, '.')); } catch (e) {}
    var imported = game.mode === 'importata' || game.level === 'importata';
    var engineName = 'Motore' + (typeof game.level === 'number' ? ' ' + game.level : '');
    var white, black;
    if (imported) {
      white = pgnHeaderOf(game, 'White') || 'Bianco';
      black = pgnHeaderOf(game, 'Black') || 'Nero';
    } else {
      white = game.playerColor === 'b' ? engineName : 'Tu';
      black = game.playerColor === 'b' ? 'Tu' : engineName;
    }
    chess.header('White', white);
    chess.header('Black', black);
    chess.header('Result', game.result || '*');
    if (built.startFen) { chess.header('SetUp', '1'); chess.header('FEN', built.startFen); }
    return chess.pgn();
  } catch (e) { return game.pgn || ''; }
}
/* Divide un testo PGN in singole partite: con header [Event, ma anche
   partite incollate senza header (nuova sequenza che riparte da "1."). */
function splitPgnGames(text) {
  var chunks = [], cur = [], curHasMoves = false;
  /* anche due partite sulla stessa riga: "... 1-0 1. d4 ..." */
  var normalized = String(text).replace(
    /((?:1-0|0-1|1\/2-1\/2|\*))[ \t]+(?=1\.(?!\d)\s)/g, '$1\n');
  normalized.split(/\r?\n/).forEach(function (line) {
    var isHeader = /^\s*\[[A-Za-z0-9_]+\s+"/.test(line);
    var startsAtOne = /^\s*1\.(?!\d)\s*\S/.test(line);
    if (cur.length && curHasMoves && (startsAtOne || /^\s*\[Event\s+"/.test(line))) {
      chunks.push(cur.join('\n')); cur = []; curHasMoves = false;
    }
    cur.push(line);
    if (!isHeader && /\S/.test(line)) curHasMoves = true;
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
function loadPgnSmart(chess, chunk) {
  try { chess.loadPgn(chunk); return; }
  catch (e) { chess.loadPgn(normalizeItalianSanPgn(chunk)); }
}
/* Risultato onesto: prima la posizione finale (matto/stallo/patta),
   poi il token nel movetext, header solo come ripiego coerente.
   Un header spoofato non deve ribaltare un matto. */
function derivePgnResult(chess, chunk, headers) {
  try {
    if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
    if (chess.isStalemate() || chess.isDraw() ||
        chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) return '1/2-1/2';
  } catch (e) {}
  var movetext = String(chunk)
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ');
  var tokens = movetext.match(/(?:^|\s)(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/g);
  if (tokens && tokens.length) return tokens[tokens.length - 1].trim();
  var h = headers && headers.Result;
  return ['1-0', '0-1', '1/2-1/2', '*'].indexOf(h) >= 0 ? h : '*';
}
function validateFenStrict(fen) {
  if (typeof fen !== 'string') return 'FEN mancante.';
  var parts = fen.trim().split(/\s+/);
  if (parts.length !== 6) return 'FEN incompleta: servono 6 campi (posizione, turno, arrocco, en passant, semimosse, numero mossa).';
  var rows = parts[0].split('/');
  if (rows.length !== 8) return 'FEN non valida: la posizione deve avere 8 traverse.';
  var kings = { w: 0, b: 0 }, kingSq = {};
  for (var r = 0; r < 8; r++) {
    var file = 0;
    for (var i = 0; i < rows[r].length; i++) {
      var ch = rows[r][i];
      if (/[1-8]/.test(ch)) file += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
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
  return { version: 1, settings: { theme: 'auto', boardTheme: 'verde', sound: true, vibrate: true, coords: true, level: 1300, sessionMin: 15, autoQueen: false, antiBlunder: true, analysisMs: 300 },
    profile: { puzzleRating: 1300, themeRatings: {}, sessions: 0, lastDay: null, streak: 0 },
    games: [], puzzles: { attempts: 0, solved: 0, byTheme: {}, review: [], seen: {} },
    openings: { progress: {} }, endgames: { done: {} }, mistakes: [],
    studyProgress: { games: {}, lessons: {} }, studies: [], personalPuzzles: [], friendGames: [],
    currentGame: null, stats: {} };
}
var state = fallbackDefault();
function loadState() {
  try {
    if (CC.store && CC.store.load) { var s = CC.store.load(); if (s && typeof s === 'object') state = mergeState(s); return; }
  } catch (e) { /* corrotto: default */ }
  try {
    var raw = localStorage.getItem('scacchi-coach-v1');
    if (raw) state = mergeState(JSON.parse(raw));
  } catch (e) { state = fallbackDefault(); }
}
function mergeState(s) {
  var d = fallbackDefault();
  function deep(dst, src) { for (var k in src) { if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object' && !Array.isArray(dst[k])) deep(dst[k], src[k]); else dst[k] = src[k]; } return dst; }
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
  if (['auto', 'scuro', 'chiaro', 'dark', 'light'].indexOf(s.theme) < 0) s.theme = 'auto';
  if (['verde', 'legno', 'blu', 'contrasto'].indexOf(s.boardTheme) < 0) s.boardTheme = 'verde';
  s.analysisMs = [300, 1000].indexOf(s.analysisMs) >= 0 ? s.analysisMs : 300;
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
    if (info && info.trimmed && info.ok &&
        ((info.droppedGames || 0) > 0 || (info.droppedMistakes || 0) > 0)) {
      /* Trim per quota riuscito ma con perdite: dirlo esplicitamente,
         non un generico "salvataggio non riuscito" a cose fatte. */
      lastSaveErrorToast = now();
      toast('Spazio pieno: salvate solo le ultime ' + (state.games || []).length +
        ' partite, ' + (info.droppedGames || 0) + ' cancellate' +
        (info.droppedMistakes ? ' e ' + info.droppedMistakes + ' errori cancellati' : '') +
        ': esporta un backup da Progressi.', 8000);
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
function flushSave() {
  var clockChanged = false;
  if (activeClockFlush) { try { clockChanged = !!activeClockFlush(); } catch (e) {} }
  if (saveTimer || clockChanged) { clearTimeout(saveTimer); saveTimer = null; persistNow(); }
}
function settings() { return state.settings || (state.settings = fallbackDefault().settings); }
function applyTheme() {
  var t = settings().theme;
  var dark = t === 'scuro' || t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) || t !== 'chiaro' && t !== 'light' && t !== 'scuro' && t !== 'dark' && t !== 'auto' ? true : false;
  if (t === 'chiaro' || t === 'light') dark = false;
  if (t === 'scuro' || t === 'dark') dark = true;
  if (t === 'auto' && window.matchMedia) dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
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
function toast(msg, ms) {
  var root = $('#toast-root'); if (!root) return;
  var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; root.appendChild(el);
  setTimeout(function () { el.remove(); }, ms || 3200);
}
function modal(html) {
  var root = $('#modal-root');
  root.innerHTML = '<div class="modal-back"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
  var back = root.firstChild;
  back.addEventListener('pointerdown', function (e) { if (e.target === back) closeModal(); });
  return back.querySelector('.modal');
}
function closeModal() { var r = $('#modal-root'); if (r) r.innerHTML = ''; }
function confirmModal(title, body, okLabel) {
  return new Promise(function (resolve) {
    var m = modal('<h2 style="margin-top:0">' + esc(title) + '</h2><p>' + body + '</p>' +
      '<div class="grid2" style="margin-top:16px"><button class="btn" data-x="no">Annulla</button>' +
      '<button class="btn primary" data-x="yes">' + esc(okLabel || 'Conferma') + '</button></div>');
    m.querySelector('[data-x="no"]').onclick = function () { closeModal(); resolve(false); };
    m.querySelector('[data-x="yes"]').onclick = function () { closeModal(); resolve(true); };
  });
}

/* ---------- coach/engine con fallback difensivo ---------- */
function winPct(cp) {
  if (CC.coach && CC.coach.winPct) { try { return CC.coach.winPct(cp); } catch (e) {} }
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamp(cp, -1500, 1500))) - 1);
}
function cpOfLine(line) {
  if (!line) return 0;
  if (line.mate != null) return line.mate > 0 ? 1500 - Math.min(400, Math.abs(line.mate) * 10) : -1500 + Math.min(400, Math.abs(line.mate) * 10);
  return line.cp || 0;
}
function engineReady() { return !!(CC.engine && CC.engine.analyze); }
function updateEngineLabel(kind) {
  var status = $('#engine-status');
  if (status && kind) status.textContent = kind === 'stockfish' ? 'Stockfish offline ✓' : 'motore interno';
}
function analyze(fen, opts) {
  if (engineReady()) {
    return CC.engine.analyze(fen, opts || {}).then(function (r) {
      /* Se un retry ha riattivato Stockfish, l'etichetta non resta stantia. */
      if (r && r.engine) updateEngineLabel(r.engine);
      return r;
    });
  }
  return Promise.reject(new Error('Motore non disponibile'));
}
function bestMove(fen, level) {
  if (CC.engine && CC.engine.bestMoveForLevel) return CC.engine.bestMoveForLevel(fen, level);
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

/* ---------- scacchiera ---------- */
var GLYPH = { wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙', bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟' };
var PIECE_IT = { k: 'Re', q: 'Donna', r: 'Torre', b: 'Alfiere', n: 'Cavallo', p: 'Pedone' };
function Board(container, opts) {
  opts = opts || {};
  this.el = container;
  this.chess = opts.chess || newChess(opts.fen);
  this.orientation = opts.orientation || 'w';
  this.interactive = opts.interactive !== false;      /* bool o funzione() */
  this.movableColor = opts.movableColor || null;     /* 'w'|'b'|null=turno */
  this.onMove = opts.onMove || function () { return true; }; /* async(from,to,promo)->bool: true se applicata dall'esterno */
  this.arrows = []; this.selected = null; this.lastMove = opts.lastMove || null; this.hintSquare = null;
  this.drag = null; this.destroyed = false;
  container.innerHTML = '<div class="board theme-' + esc(settings().boardTheme || 'verde') + '"><div class="squares"></div>' +
    '<svg class="arrows" viewBox="0 0 8 8" preserveAspectRatio="none"><defs>' +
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
  this.boardEl.addEventListener('pointercancel', function () { self.cancelDrag(); });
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
  this.boardEl.className = 'board theme-' + (settings().boardTheme || 'verde');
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
    html += '<div class="' + cls + '" data-sq="' + sq + '" aria-label="' + sq + (piece ? ' ' + PIECE_IT[piece.type] + (piece.color === 'w' ? ' bianco' : ' nero') : '') + '">';
    if (settings().coords) {
      if (fi === 0) html += '<span class="coord rank">' + sq[1] + '</span>';
      if (ri === 7) html += '<span class="coord file">' + sq[0] + '</span>';
    }
    if (legalMap[sq]) html += legalMap[sq].captured ? '<span class="ring"></span>' : '<span class="dot"></span>';
    if (piece) html += '<span class="piece ' + piece.color + (this.drag && this.drag.from === sq && this.drag.moved ? ' drag-src' : '') + '">' + GLYPH[piece.color + piece.type] + '</span>';
    html += '</div>';
  }
  this.squaresEl.innerHTML = html;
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
Board.prototype.setPosition = function (chess, lastMove) { if (chess) this.chess = chess; this.lastMove = lastMove || null; this.selected = null; this.hintSquare = null; this.render(); };
Board.prototype.flip = function () { this.orientation = this.orientation === 'w' ? 'b' : 'w'; this.render(); };
Board.prototype.pointerDown = function (e) {
  if (!this.isInteractive()) return;
  var sq = this.squareAt(e.clientX, e.clientY); if (!sq) return;
  e.preventDefault();
  try { this.boardEl.setPointerCapture(e.pointerId); } catch (err) {}
  if (this.selected && sq !== this.selected) {
    var dest = this.legalFrom(this.selected).filter(function (m) { return m.to === sq; })[0];
    if (dest) { var from = this.selected; this.selected = null; this.tryMove(from, sq); return; }
  }
  if (this.canMovePiece(sq)) {
    this.selected = sq;
    var piece = this.chess.get(sq);
    this.drag = { from: sq, x: e.clientX, y: e.clientY, moved: false, piece: piece };
    this.render();
  } else { this.selected = null; this.render(); }
};
Board.prototype.pointerMove = function (e) {
  if (!this.drag) return;
  var dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
  if (!this.drag.moved && Math.sqrt(dx * dx + dy * dy) > 9) { this.drag.moved = true; this.render(); }
  if (this.drag.moved) {
    if (!this.ghost) {
      this.ghost = document.createElement('div');
      this.ghost.className = 'drag-ghost piece ' + this.drag.piece.color;
      this.ghost.textContent = GLYPH[this.drag.piece.color + this.drag.piece.type];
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
Board.prototype.pointerUp = function (e) {
  if (!this.drag) return;
  var drag = this.drag; this.drag = null;
  if (this.ghost) { this.ghost.remove(); this.ghost = null; }
  if (drag.moved) {
    var sq = this.squareAt(e.clientX, e.clientY);
    this.selected = null;
    if (sq && sq !== drag.from && this.legalFrom(drag.from).some(function (m) { return m.to === sq; })) { this.tryMove(drag.from, sq); return; }
    this.render();
  }
  /* tap semplice: la selezione resta per il secondo tocco */
};
Board.prototype.tryMove = function (from, to) {
  var self = this;
  var piece = this.chess.get(from);
  var isPromo = piece && piece.type === 'p' && (to[1] === '8' || to[1] === '1');
  var doMove = function (promo) {
    Promise.resolve(self.onMove(from, to, promo)).then(function (ok) { if (!ok) self.render(); })
      .catch(function () { self.render(); });
  };
  if (isPromo && !settings().autoQueen) {
    var color = piece.color;
    var m = modal('<h2 style="margin-top:0" class="center">Promuovi a…</h2><div class="promo-row">' +
      ['q', 'r', 'b', 'n'].map(function (t) { return '<button type="button" class="' + color + '" data-promo="' + t + '" aria-label="' + PIECE_IT[t] + '">' + GLYPH[color + t] + '</button>'; }).join('') +
      '</div><button class="btn block" data-promo="">Annulla</button>');
    $$('[data-promo]', m).forEach(function (b) {
      b.onclick = function () { closeModal(); if (b.dataset.promo) doMove(b.dataset.promo); else self.render(); };
    });
  } else doMove(isPromo ? 'q' : undefined);
};
Board.prototype.destroy = function () { this.destroyed = true; if (this.ghost) this.ghost.remove(); };

/* ---------- navigazione ---------- */
var cleanups = [];
function onCleanup(fn) { cleanups.push(fn); }
function runCleanups() { cleanups.forEach(function (f) { try { f(); } catch (e) {} }); cleanups = []; if (CC.engine && CC.engine.stop) { try { CC.engine.stop(); } catch (e) {} } }
var currentScreen = 'oggi';
function go(screen, arg) {
  bumpGen(); runCleanups(); closeModal();
  currentScreen = screen;
  var navFor = { analisi: 'gioca', studio: 'allenati', studioPartita: 'allenati',
    studioLezione: 'allenati', puzzlePersonale: 'allenati', puzzle: 'allenati',
    aperture: 'allenati', apertura: 'allenati', finali: 'allenati', finale: 'allenati',
    strategia: 'allenati', errori: 'allenati', posizione: 'progressi', licenze: 'progressi', amico: 'gioca' };
  $$('#bottomnav button').forEach(function (b) { b.classList.toggle('on', b.dataset.nav === (navFor[screen] || screen)); });
  if (screen !== 'amico' && /^#amico=/.test(String(location.hash || ''))) {
    lastFriendHash = '';
    try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) {}
  }
  var view = $('#view'); view.innerHTML = ''; window.scrollTo(0, 0);
  var fn = SCREENS[screen] || SCREENS.oggi;
  try { fn(view, arg); } catch (e) {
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
  return 'Nessuna debolezza evidente: continua così';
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

/* ---------- OGGI + sessione ---------- */
function screenOggi(view) {
  var min = settings().sessionMin || 15;
  var cg = state.currentGame;
  var solved = state.puzzles.solved || 0, attempts = state.puzzles.attempts || 0;
  view.innerHTML = header('Pronto per oggi?', 'Livello puzzle stimato ' + Math.round(state.profile.puzzleRating || 1300) + ' · ' + weaknessText()) +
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
    '<div class="row spread"><span>Serie di giorni</span><strong>' + (state.profile.streak || 0) + '</strong></div></div>';
  function desc() {
    var m = settings().sessionMin || 15, plan = sessionPlan(m);
    $('#sess-desc').textContent = plan.map(function (p) { return p.count + ' ' + p.label; }).join(' · ') + ' — finibile davvero in ' + m + ' minuti.';
  }
  $$('#sess-min button', view).forEach(function (b) {
    b.onclick = function () { settings().sessionMin = Number(b.dataset.min); save(); $$('#sess-min button', view).forEach(function (x) { x.classList.toggle('on', x === b); }); desc(); };
  });
  desc();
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
      return;
    }
    var type = queue[idx];
    view.innerHTML = '<div class="row spread"><strong>Sessione ' + min + ' min</strong><span class="muted">' + (idx + 1) + ' di ' + queue.length + '</span></div>' +
      '<div class="progress" style="margin:8px 0 4px"><i style="width:' + Math.round(idx / queue.length * 100) + '%"></i></div><div id="sess-slot"></div>' +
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
  }
  step();
}

/* ---------- PUZZLE ---------- */
function pickPuzzle() {
  var all = Array.isArray(CC.puzzles) ? CC.puzzles : [];
  if (!all.length) return null;
  var rating = state.profile.puzzleRating || 1300;
  var seen = (state.puzzles && state.puzzles.seen) || {};
  var pool = all.filter(function (p) { return p && p.fen && Array.isArray(p.moves) && p.moves.length >= 2; });
  var fresh = pool.filter(function (p) { return !seen[p.id]; });
  if (fresh.length > 20) pool = fresh;
  pool.sort(function (a, b) { return Math.abs((a.rating || 1300) - rating) - Math.abs((b.rating || 1300) - rating); });
  var top = pool.slice(0, Math.min(60, pool.length));
  return top[Math.floor(Math.random() * top.length)];
}
function updatePuzzleRating(puzzle, solved, hints) {
  var r = state.profile.puzzleRating || 1300, pr = puzzle.rating || 1300;
  var expected = 1 / (1 + Math.pow(10, (pr - r) / 400));
  var score = solved ? Math.max(0.4, 1 - hints * 0.2) : 0;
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
  if (!chess) { container.innerHTML = '<div class="feedback bad">Puzzle con posizione non valida, saltato.</div>'; return; }
  var userColor = chess.turn() === 'w' ? 'b' : 'w'; /* prima mossa = avversario */
  var idx = 0, hints = 0, errors = 0, finished = false, busy = true, outcome = null;
  var practice = !!opts.practice;
  var ct = compToken(container);
  container.innerHTML = (opts.compact ? '' : header('Puzzle tattico', 'Trova la mossa migliore. Il tema si scopre dopo.')) +
    '<div class="row spread"><span class="chip">Rating puzzle ' + esc(puzzle.rating || '—') + '</span><span class="chip">Tu: ' + Math.round(state.profile.puzzleRating || 1300) + '</span></div>' +
    '<div class="board-wrap"><div id="pz-board"></div></div>' +
    '<div id="pz-msg" class="feedback">Osserva la mossa dell’avversario…</div>' +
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
    if (finished || !ct.alive()) return; finished = true; busy = false; outcome = solved;
    if (!practice) {
      /* Formati canonici dello store: seen {at,success,hints}, review con
         snapshot completo. I vecchi formati venivano scartati a ogni save. */
      state.puzzles.attempts = (state.puzzles.attempts || 0) + 1;
      if (solved) state.puzzles.solved = (state.puzzles.solved || 0) + 1;
      if (!isObj(state.puzzles.seen)) state.puzzles.seen = {};
      state.puzzles.seen[puzzle.id] = { at: now(), success: !!solved, hints: hints };
      updatePuzzleRating(puzzle, solved, hints);
      if (!Array.isArray(state.puzzles.review)) state.puzzles.review = [];
      state.puzzles.review = state.puzzles.review.filter(function (r) {
        return !(isObj(r) && String(r.id) === String(puzzle.id));
      });
      if (!solved) {
        state.puzzles.review.push({
          id: puzzle.id, fen: puzzle.fen, moves: (puzzle.moves || []).slice(),
          rating: puzzle.rating || 1300, themes: (puzzle.themes || []).slice(),
          due: now() + 86400000, intervalDays: 1
        });
      }
      save();
    }
    var themes = (puzzle.themes || []).slice(0, 3).map(function (t) { return '<span class="chip good">' + esc(themeName(t)) + '</span>'; }).join('');
    var desc = (puzzle.themes || []).map(themeDesc).filter(Boolean)[0] || '';
    var line = solutionLine(puzzle);
    say(solved ? 'Risolto ✓' : 'Soluzione', (note ? esc(note) + '<br>' : '') + themes + (desc ? '<p>' + esc(desc) + '</p>' : '') +
      (line ? '<p class="small muted">Linea: ' + esc(line) + '</p>' : '') +
      (practice
        ? '<p class="small muted">Pratica libera: questo riprova non conta per tentativi e rating.</p>'
        : '<p class="small muted">Nuovo rating puzzle: ' + Math.round(state.profile.puzzleRating) + '</p>'), solved ? 'good' : 'warn');
    feedback(solved ? 'good' : 'bad');
    var next = $('#pz-next', container); next.disabled = false;
    var nextClicked = false;
    next.onclick = function () {
      if (nextClicked) return; nextClicked = true; next.disabled = true;
      if (opts.onDone) {
        /* In sessione conta l'esito del primo tentativo, non della pratica. */
        opts.onDone(practice && opts.practiceOutcome != null ? opts.practiceOutcome : solved);
      } else {
        var o2 = {}; for (var k in opts) o2[k] = opts[k];
        delete o2.puzzle; delete o2.practice; delete o2.practiceOutcome;
        renderPuzzle(container, o2);
      }
    };
    board.render();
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
      if (idx >= puzzle.moves.length) { finish(true); return; }
      say('Tocca a te', 'Gioca col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '. Cerca scacchi, catture e minacce.');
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
    busy = true; say('Controllo col motore…', 'Verifico se anche questa mossa vince.');
    return checkAlternative(fenBefore, clone.fen(), userColor).then(function (okAlt) {
      if (!ct.alive() || finished) return false;
      busy = false;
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
    if (CC.coach && CC.coach.hintFor) { try { text = CC.coach.hintFor(chess.fen(), expected, hints, (puzzle.themes || [])[0]); } catch (e) {} }
    if (!text) {
      if (hints === 1) text = 'Cerca scacchi, catture e minacce. Tema nascosto, ma guarda i pezzi indifesi e il re avversario.';
      else if (hints === 2) { text = 'Il pezzo da muovere è in ' + expected.slice(0, 2) + '.'; board.hintSquare = expected.slice(0, 2); }
      else { text = 'La mossa è ' + sanOfUci(chess.fen(), expected) + '.'; board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]); }
    } else if (hints === 2) board.hintSquare = expected.slice(0, 2);
    else if (hints >= 3) board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]);
    say('Indizio ' + hints + '/3', esc(text), 'warn'); board.render();
  };
  $('#pz-solution', container).onclick = function () {
    if (finished || !ct.alive()) return;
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
    var o2 = {}; for (var k in opts) o2[k] = opts[k];
    o2.puzzle = puzzle;
    /* Riprova dopo aver finito (risolto o soluzione vista) = pratica libera:
       niente secondo conteggio di tentativi/risolti/rating sullo stesso puzzle. */
    if (finished || practice) {
      o2.practice = true;
      if (o2.practiceOutcome == null) o2.practiceOutcome = outcome;
    }
    renderPuzzle(container, o2);
  };
  playOpponent();
}
function checkAlternative(fenBefore, fenAfter, userColor) {
  if (!engineReady()) return Promise.resolve(false);
  return Promise.all([
    analyze(fenBefore, { movetime: 500, multipv: 1 }),
    analyze(fenAfter, { movetime: 500, multipv: 1 })
  ]).then(function (res) {
    var bestCp = cpOfLine(res[0].lines && res[0].lines[0]);
    var afterCp = cpOfLine(res[1].lines && res[1].lines[0]);
    var wpBest = userColor === 'w' ? winPct(bestCp) : 100 - winPct(bestCp);
    var wpAfter = userColor === 'w' ? winPct(afterCp) : 100 - winPct(afterCp);
    return wpAfter >= wpBest - 8; /* anche in posizioni pari/difensive: conta il confronto con la migliore, non una soglia assoluta; 8 punti assorbe il rumore del motore di riserva */
  }).catch(function () { return false; });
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
      (opts.onDone ? '<button class="btn primary block" id="mk-next">Avanti</button>' : '');
    state.mistakes = (state.mistakes || []).filter(function (m) { return m.id !== mistake.id; }); save();
    if (opts.onDone) $('#mk-next', container).onclick = function () { opts.onDone(false); };
    return;
  }
  var userColor = chess.turn(), finished = false, hints = 0, busy = false;
  var ct = compToken(container);
  container.innerHTML = (opts.compact ? '' : header('I miei errori', 'Qui avevi sbagliato. Trova la mossa migliore.')) +
    '<div class="row"><span class="chip warn">' + esc(themeName(mistake.theme || 'errore')) + '</span>' +
    (mistake.sanPlayed ? '<span class="chip">Avevi giocato ' + esc(sanIt(mistake.sanPlayed)) + '</span>' : '') + '</div>' +
    '<div class="board-wrap"><div id="mk-board"></div></div>' +
    '<div id="mk-msg" class="feedback">Tocca a te col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + ': trova la mossa che hai mancato.</div>' +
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
    var intervals = [1, 3, 7, 16, 35];
    mistake.reps = ok ? (mistake.reps || 0) + 1 : 0;
    mistake.intervalDays = intervals[clamp(mistake.reps - 1, 0, intervals.length - 1)] || 1;
    if (!ok) mistake.intervalDays = 1;
    mistake.due = now() + mistake.intervalDays * 86400000;
    save();
    msg.className = 'feedback ' + (ok ? 'good' : 'warn');
    msg.innerHTML = '<div class="fb-title">' + (ok ? 'Esatto ✓' : 'La mossa era ' + esc(sanIt(mistake.sanBest || sanOfUci(mistake.fen, mistake.bestUci)))) + '</div>' +
      (mistake.explanation ? '<p>' + esc(mistake.explanation) + '</p>' : '') +
      '<p class="small muted">Questa posizione tornerà tra ' + mistake.intervalDays + (mistake.intervalDays === 1 ? ' giorno' : ' giorni') + '.</p>';
    feedback(ok ? 'good' : 'bad');
    var next = $('#mk-next', container); next.disabled = false;
    var mkNextClicked = false;
    next.onclick = function () {
      if (mkNextClicked) return; mkNextClicked = true; next.disabled = true;
      if (opts.onDone) opts.onDone(ok);
      else { var due = dueMistakes(); if (due.length) renderMistake(container, due[0], opts); else go('allenati'); }
    };
    board.render();
  }
  $('#mk-hint', container).onclick = function () {
    if (finished || busy || !ct.alive()) return; hints++;
    if (hints === 1) { board.hintSquare = (mistake.bestUci || '').slice(0, 2); msg.className = 'feedback warn'; msg.textContent = 'Il pezzo da muovere è evidenziato.'; }
    else { board.setArrows([{ from: mistake.bestUci.slice(0, 2), to: mistake.bestUci.slice(2, 4) }]); msg.className = 'feedback warn'; msg.textContent = 'La mossa è ' + sanOfUci(mistake.fen, mistake.bestUci) + '. Ora giocarla tu.'; }
    board.render();
  };
  $('#mk-show', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    try { var m = applyUci(chess, mistake.bestUci); board.setPosition(chess, m); } catch (e) {}
    board.setArrows([{ from: mistake.bestUci.slice(0, 2), to: mistake.bestUci.slice(2, 4), color: 'rgba(80,160,255,.9)' }]);
    complete(false);
  };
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
    '<div class="board-wrap"><div id="st-board"></div></div><div id="st-opts"></div><div id="st-msg"></div>' +
    '<button class="btn primary block" id="st-next" disabled>Avanti</button>';
  if (chess) { var b = new Board($('#st-board', container), { chess: chess, orientation: chess.turn(), interactive: false }); onCleanup(function () { b.destroy(); }); }
  var answered = false;
  var optsEl = $('#st-opts', container);
  (item.options || []).forEach(function (o, i) {
    var btn = document.createElement('button'); btn.className = 'list-item'; btn.type = 'button';
    btn.innerHTML = '<span><span class="li-title">' + String.fromCharCode(65 + i) + '.</span> ' + esc(o.text) + (o.uci && chess ? ' <span class="muted">(' + esc(sanOfUci(item.fen, o.uci)) + ')</span>' : '') + '</span>';
    btn.onclick = function () {
      if (answered) return; answered = true;
      btn.classList.add('selected');
      btn.style.borderColor = o.correct ? 'var(--accent)' : 'var(--danger)';
      $('#st-msg', container).innerHTML = '<div class="feedback ' + (o.correct ? 'good' : 'bad') + '"><div class="fb-title">' + (o.correct ? 'Piano giusto ✓' : 'Non è il piano migliore') + '</div>' + esc(o.why || '') + '</div>';
      feedback(o.correct ? 'good' : 'bad');
      var next = $('#st-next', container); next.disabled = false;
      var stNextClicked = false;
      next.onclick = function () {
        if (stNextClicked) return; stNextClicked = true; next.disabled = true;
        if (opts.onDone) opts.onDone(!!o.correct); else renderStrategy(container, pickStrategy(), opts);
      };
    };
    optsEl.appendChild(btn);
  });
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
  var chess = newChess(), ply = 0, errors = 0, finished = false;
  var ct = compToken(container), oppTimer = null;
  container.innerHTML = '<p class="muted small">' + esc(op.name) + ' — ' + esc(line.name) + ' · ' + (mode === 'impara' ? 'segui le mosse e il perché' : 'trova tu le mosse del repertorio') + '</p>' +
    '<div class="board-wrap"><div id="op-board"></div></div>' +
    '<div id="op-msg" class="feedback"></div>' +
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
    mvEl.innerHTML = moveListHtml();
    if (ply >= moves.length) {
      finished = true;
      var key = op.id + ':' + line.name;
      if (mode === 'ricorda') { if (!isObj(state.openings.progress)) state.openings.progress = {}; state.openings.progress[key] = numOr(state.openings.progress[key], 0) + 1; save(); }
      msg.className = 'feedback good';
      msg.innerHTML = '<div class="fb-title">Linea completata ✓</div>' + esc(op.plan || 'Ora conosci il piano: sviluppo, sicurezza del re e rottura centrale.');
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
      msg.innerHTML = '<div class="fb-title">Tocca a te</div>Qual è la mossa del repertorio? (La nota si sblocca con Indizio.)';
    }
  }
  function maybeOpponent() {
    if (mode !== 'ricorda' || finished) return;
    if (ply < moves.length && chess.turn() !== op.color) {
      if (oppTimer) clearTimeout(oppTimer);
      oppTimer = ct.later(function () {
        oppTimer = null;
        if (!ct.alive() || finished) return;
        try { var m = applyUci(chess, moves[ply]); ply++; board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); } catch (e) {}
        update();
      }, 500);
    }
  }
  function rebuild(toPly) {
    chess = newChess(); var last = null;
    for (var i = 0; i < toPly && i < moves.length; i++) { try { last = applyUci(chess, moves[i]); } catch (e) { break; } }
    ply = toPly; finished = false; board.setPosition(chess, last); board.chess = chess; update();
  }
  var prev = $('#op-prev', container), next = $('#op-next', container);
  if (prev) prev.onclick = function () { if (ply > 0) rebuild(ply - 1); };
  if (next) next.onclick = function () {
    if (ply < moves.length) { try { var m = applyUci(chess, moves[ply]); ply++; board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); } catch (e) { toast('Mossa della linea non valida'); } update(); }
  };
  var hint = $('#op-hint', container);
  if (hint) hint.onclick = function () {
    var expected = moves[ply]; if (!expected) return;
    board.hintSquare = expected.slice(0, 2);
    board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]); board.render();
    msg.className = 'feedback warn'; msg.textContent = 'La mossa è ' + sanOfUci(chess.fen(), expected) + '.';
  };
  $('#op-restart', container).onclick = function () { errors = 0; if (oppTimer) { clearTimeout(oppTimer); oppTimer = null; } board.setArrows([]); rebuild(0); maybeOpponent(); };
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
  if (!chess) { container.innerHTML = '<div class="feedback bad">Posizione finale non valida.</div>'; return; }
  var userColor = eg.playerColor || chess.turn(), hintsUsed = 0, userMoves = 0, finished = false, busy = false;
  var ct = compToken(container);
  var engineFirst = chess.turn() !== userColor;
  container.innerHTML = (opts.compact ? '<h2>' + esc(eg.title) + '</h2>' : header(eg.title, '')) +
    '<div class="row"><span class="chip ' + (eg.goal === 'patta' ? 'warn' : 'good') + '">Obiettivo: ' + (eg.goal === 'patta' ? 'patta' : 'vittoria') + ' col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '</span></div>' +
    '<p>' + esc(eg.idea || '') + '</p>' +
    '<div class="board-wrap"><div id="eg-board"></div></div>' +
    '<div id="eg-msg" class="feedback">' + (engineFirst ? 'Tocca al motore per primo: osserva la sua mossa (in zugzwang chi muove è in difficoltà), poi tocca a te.' : 'Tocca a te. Gioca contro il motore, che difende sul serio.') + '</div>' +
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
    var next = $('#eg-next', container); next.disabled = false;
    var egNextClicked = false;
    next.onclick = function () {
      if (egNextClicked) return; egNextClicked = true; next.disabled = true;
      if (opts.onDone) opts.onDone(ok); else go('finali');
    };
    board.render();
  }
  function checkEnd() {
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
  function engineTurn() {
    if (finished || !ct.alive() || chess.turn() === userColor) return;
    busy = true; msg.className = 'feedback'; msg.innerHTML = '<span class="spin"></span> Il motore difende…';
    bestMove(chess.fen(), 2000).then(function (uci) {
      busy = false; if (finished || !uci || !ct.alive()) return;
      try { var m = applyUci(chess, uci); board.setPosition(chess, m); feedback(m.captured ? 'capture' : 'move'); } catch (e) { return; }
      if (!checkEnd()) { msg.className = 'feedback'; msg.textContent = (engineFirst && userMoves === 0 ? 'Il motore ha mosso per primo: in zugzwang chi muove è in difficoltà. Ora tocca a te. ' : 'Tocca a te. ') + 'Ricorda l’idea: ' + (eg.idea || 'attiva il re e migliora il pezzo peggiore.'); }
    }).catch(function () { busy = false; if (ct.alive() && !finished) msg.textContent = 'Motore non disponibile per la difesa.'; });
  }
  $('#eg-hint', container).onclick = function () {
    var hints = eg.hints || [];
    var text = hints[Math.min(hintsUsed, hints.length - 1)] || eg.idea || 'Attiva il re: nei finali è un pezzo forte.';
    hintsUsed++;
    msg.className = 'feedback warn'; msg.innerHTML = '<div class="fb-title">Indizio</div>' + esc(text);
    if (engineReady() && hintsUsed >= 2) {
      analyze(chess.fen(), { movetime: 600, multipv: 1 }).then(function (r) {
        if (!ct.alive() || finished) return;
        if (r.bestmove) { board.setArrows([{ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4) }]); msg.innerHTML += '<p>Il motore suggerisce ' + esc(sanOfUci(chess.fen(), r.bestmove)) + '.</p>'; }
      }).catch(function () {});
    }
  };
  $('#eg-check', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    if (isTheoreticalDraw(chess)) {
      complete(eg.goal === 'patta', eg.goal === 'patta'
        ? 'Patta teorica riconosciuta (materiale/struttura): obiettivo raggiunto.'
        : 'Patta teorica: la vittoria non c’è più, riprova.');
      return;
    }
    if (userMoves < 4) { toast('Gioca ancora qualche mossa: l’obiettivo va dimostrato sulla scacchiera.'); return; }
    if (!engineReady()) { toast('Motore non disponibile per la verifica.'); return; }
    msg.innerHTML = '<span class="spin"></span> Verifico col motore…';
    analyze(chess.fen(), { movetime: 900, multipv: 1 }).then(function (r) {
      if (!ct.alive() || finished) return;
      var cp = cpOfLine(r.lines && r.lines[0]);
      var wp = userColor === 'w' ? winPct(cp) : 100 - winPct(cp);
      if (eg.goal === 'vinci' && wp >= 92) complete(true, 'Posizione vinta secondo il motore (' + Math.round(wp) + '%): conversione riuscita.');
      else if (eg.goal === 'patta' && wp >= 30) complete(true, 'Posizione da patta o meglio per te (' + Math.round(wp) + '%): obiettivo sotto controllo.');
      else { msg.className = 'feedback warn'; msg.innerHTML = '<div class="fb-title">Non ancora</div>Valutazione per te: ' + Math.round(wp) + '%. Continua a giocare l’idea chiave.'; }
    }).catch(function () { if (ct.alive() && !finished) msg.textContent = 'Verifica non riuscita.'; });
  };
  $('#eg-retry', container).onclick = function () { renderEndgame(container, eg, opts); };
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
  String(chunk).split(/\n/).forEach(function (line) {
    var m = line.match(/^\[(\w+)\s+"([^"]*)"\]\s*$/);
    if (m) headers[m[1]] = m[2];
  });
  return headers;
}
function cleanImportedTitle(v) {
  var s = String(v == null ? '' : v).replace(/[<>]/g, '').trim();
  return (s && s !== '?' && s !== '-') ? s.slice(0, 200) : '';
}
function pgnTitle(headers) {
  var event = cleanImportedTitle(headers.Event);
  var white = cleanImportedTitle(headers.White), black = cleanImportedTitle(headers.Black);
  if (event && !/^(casual|rated|online|chess\.com|lichess)/i.test(event)) return event;
  if (white || black) return (white || 'Bianco') + ' – ' + (black || 'Nero');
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
  if (!Array.isArray(state.studies)) state.studies = [];
  var chunks = splitPgnGames(text);
  if (!chunks.length) chunks = [text];
  chunks.forEach(function (chunk) {
    if (state.studies.length >= 100) { out.skipped++; return; }
    var headers = parsePgnHeaders(chunk);
    var c = newChess();
    try { loadPgnSmart(c, chunk); } catch (e) { out.invalid++; return; }
    var hist = c.history({ verbose: true });
    if (!hist.length || hist.length > 600) { out.skipped++; return; }
    var movesUci = hist.map(moveUci);
    var startFen = null;
    if (headers.FEN && tryChess(headers.FEN) && headers.FEN !== START_FEN) startFen = headers.FEN;
    else if (hist[0] && hist[0].before !== START_FEN) startFen = hist[0].before;
    var isDup = state.studies.some(function (s) {
      return isObj(s) && (s.movesUci || []).join(' ') === movesUci.join(' ') &&
        (s.startFen || null) === (startFen || null);
    });
    if (isDup) { out.duplicates++; return; }
    state.studies.push({
      id: uid(), title: pgnTitle(headers),
      white: cleanImportedTitle(headers.White), black: cleanImportedTitle(headers.Black),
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
  if (!Array.isArray(state.personalPuzzles)) state.personalPuzzles = [];
  function addPuzzle(title, fen, moves) {
    if (state.personalPuzzles.length >= 500) { out.skipped++; return; }
    if (!fen || validateFenStrict(fen) || !moves.length || moves.length > 60 ||
        !validUciSequence(fen, moves)) { out.invalid++; return; }
    var isDup = state.personalPuzzles.some(function (p) {
      return isObj(p) && p.fen === fen && (p.moves || []).join(' ') === moves.join(' ');
    });
    if (isDup) { out.duplicates++; return; }
    state.personalPuzzles.push({
      id: uid(), title: cleanImportedTitle(title) || 'Puzzle personale',
      fen: fen, moves: moves.slice(), createdAt: now()
    });
    out.added++;
  }
  var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  var fenLines = lines.filter(function (l) { return l.indexOf('|') >= 0; });
  if (fenLines.length) {
    fenLines.forEach(function (line) {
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
  chunks.forEach(function (chunk) {
    var headers = parsePgnHeaders(chunk);
    if (!headers.FEN || !tryChess(headers.FEN)) { out.invalid++; return; }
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
      '<button type="button" class="btn small danger" data-del aria-label="Elimina studio">🗑</button>';
    row.querySelector('.li-main').onclick = function () { go('studioPartita', { kind: 'imported', id: s.id }); };
    row.querySelector('[data-del]').onclick = function () {
      confirmModal('Eliminare lo studio?', '«' + esc(s.title || 'Studio') + '» verrà rimosso dal telefono.', 'Elimina').then(function (ok) {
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
      '<button type="button" class="btn small danger" data-del aria-label="Elimina puzzle">🗑</button>';
    row.querySelector('.li-main').onclick = function () { go('puzzlePersonale', { id: p.id }); };
    row.querySelector('[data-del]').onclick = function () {
      confirmModal('Eliminare il puzzle?', '«' + esc(p.title || 'Puzzle personale') + '» verrà rimosso dal telefono.', 'Elimina').then(function (ok) {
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
    '<label class="switch"><input type="checkbox" id="sg-guess" checked><i></i></label></div>' +
    '<div class="board-wrap"><div id="sg-board"></div></div>' +
    '<div class="progress" aria-hidden="true"><i id="sg-progress" style="width:0%"></i></div>' +
    '<div id="sg-note" class="feedback"></div><div id="sg-quiz"></div>' +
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
      out.push('<button type="button" class="mv mv-btn' + (i === ply - 1 ? ' cur' : '') +
        '" data-ply="' + (i + 1) + '">' + esc(san) + '</button>');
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
    if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest' }); } catch (e) {} }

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
      q.options.forEach(function (o) {
        if (!isObj(o)) return;
        var btn = document.createElement('button');
        btn.className = 'list-item quiz-opt'; btn.type = 'button';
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
    '<div id="sl-ex-opts"></div><div id="sl-ex-msg"></div>';
  boards.push(new Board($('#sl-ex-board', exEl),
    { chess: exChess, orientation: exChess.turn(), interactive: false }));
  var solved = false;
  var optsEl = $('#sl-ex-opts', exEl), msgEl = $('#sl-ex-msg', exEl);
  ex.options.forEach(function (o) {
    if (!isObj(o)) return;
    var btn = document.createElement('button');
    btn.className = 'list-item quiz-opt'; btn.type = 'button';
    var label = o.label || (o.uci ? sanOfUci(ex.fen, o.uci) : '');
    btn.innerHTML = '<span><span class="li-title">' + esc(label) + '</span></span><span>›</span>';
    btn.onclick = function () {
      if (solved) return;
      var correct = o.uci === ex.correctUci;
      btn.classList.add(correct ? 'quiz-correct' : 'quiz-wrong');
      feedback(correct ? 'good' : 'bad');
      if (correct) {
        solved = true;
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
    '<div id="pp-msg" class="feedback">' + (direct ? 'Tocca a te.' : 'Osserva la mossa dell’avversario…') + '</div>' +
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
  function finish(solved) {
    if (finished || !ct.alive()) return;
    finished = true; busy = false;
    say(solved ? 'Risolto ✓' : 'Soluzione',
      (solved ? 'Combinazione trovata. ' : 'Guardarla va bene: l’importante è capire il motivo. ') +
      'Linea: ' + solutionSan(), solved ? 'good' : 'warn');
    feedback(solved ? 'good' : 'bad');
    var back = $('#pp-back', container);
    back.disabled = false;
    back.onclick = function () { go('studio'); };
    board.render();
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
      if (idx >= moves.length) { finish(true); return; }
      say('Tocca a te', 'Gioca col ' + (userColor === 'w' ? 'Bianco' : 'Nero') + '.');
      board.render();
    }, 550);
  }
  $('#pp-hint', container).onclick = function () {
    if (finished || busy || !ct.alive()) return;
    var expected = moves[idx];
    if (!expected) return;
    board.hintSquare = expected.slice(0, 2);
    board.setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4) }]);
    say('Indizio', 'La mossa è ' + sanOfUci(chess.fen(), expected) + '. Ora giocarla tu.', 'warn');
    board.render();
  };
  $('#pp-solution', container).onclick = function () {
    if (finished || !ct.alive()) return;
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
  var n = String(v == null ? '' : v).replace(/[<>"']/g, '').trim().slice(0, 24);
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
function upsertFriendGame(fg) {
  var list = friendGames();
  var idx = -1;
  list.forEach(function (g, i) { if (g.id === fg.id) idx = i; });
  if (idx >= 0) {
    var old = list[idx];
    if (!fg.myColor && old.myColor) fg.myColor = old.myColor;
    if (fg.moves.length < old.moves.length) {
      fg.moves = old.moves; fg.offerDraw = old.offerDraw; fg.offerBy = old.offerBy;
      fg.drawAgreed = old.drawAgreed; fg.resigned = old.resigned;
    }
    fg.createdAt = old.createdAt || fg.createdAt;
    list.splice(idx, 1);
  }
  fg.updatedAt = now();
  list.unshift(fg);
  state.friendGames = list.slice(0, 50);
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
    var m = modal('<h2 style="margin-top:0">Copia il link</h2>' +
      '<p class="muted">Copia tutto il testo qui sotto e mandalo all’amico.</p>' +
      '<textarea id="copy-fallback" readonly>' + esc(text) + '</textarea>' +
      '<button class="btn primary block" id="copy-fallback-ok" style="margin-top:12px">Fatto</button>');
    var ta2 = $('#copy-fallback', m); if (ta2) { ta2.focus(); ta2.select(); }
    $('#copy-fallback-ok', m).onclick = closeModal;
    return true;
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
    upsertFriendGame(fg);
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
    '<label class="field"><span>Giochi col</span></label><div class="seg" id="amico-color">' +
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
        esc(fmtDate(g.updatedAt)) + '</div></button>' +
        '<button type="button" class="btn small danger" data-del="' + esc(g.id) + '" aria-label="Elimina partita">✕</button></div>';
    }).join('')
      : '<div class="card"><p class="muted" style="margin:0">Nessuna partita ancora: creane una e manda il link a un amico.</p></div>');
  bindBack(view);
  $$('#amico-color button', view).forEach(function (b) {
    b.onclick = function () {
      sel.color = b.dataset.v;
      $$('#amico-color button', view).forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  });
  $('#amico-create', view).onclick = function () {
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
    upsertFriendGame(fg);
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
      confirmModal('Eliminare la partita?',
        'La copia salvata su questo telefono viene rimossa. I link già mandati all’amico continuano a funzionare.',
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
  var built = friendChess(fg);
  var chess = built.chess, hist = built.hist;
  var pending = false;   /* cambiamento locale non ancora condiviso */
  var pendingMove = false; /* mossa locale annullabile prima dell'invio */
  var sent = false;      /* già condiviso in questa apertura: niente doppia mossa */
  var orientation = fg.myColor || chess.turn();
  var board = null;

  function status() { return friendStatus(fg, chess); }
  function myTurn() {
    var st = status();
    return !st.over && !!fg.myColor && chess.turn() === fg.myColor;
  }
  function canMove() { return myTurn() && !pending && !sent; }
  function incomingOffer() {
    return fg.offerDraw && !fg.drawAgreed && !status().over &&
      fg.myColor && fg.offerBy && fg.offerBy !== fg.myColor;
  }

  function draw() {
    if (!ct.alive()) return;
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
      banner = '<div class="feedback good"><div class="fb-title">' +
        (pendingMove ? 'Mossa pronta' + (last ? ': ' + esc(sanIt(last.san)) : '')
          : fg.resigned ? 'Abbandono pronto da inviare'
          : fg.drawAgreed ? 'Patta accettata, da inviare'
          : 'Proposta di patta pronta da inviare') + '</div>' +
        (pendingMove ? 'Controllala: puoi annullarla, oppure inviala all’amico col pulsante qui sotto.'
          : 'Inviala all’amico col pulsante qui sotto perché la veda.') + '</div>';
    } else if (sent) {
      banner = '<div class="feedback"><div class="fb-title">✅ Mossa inviata, in attesa</div>' +
        'Ora tocca all’amico: quando ti rimanda il link aggiornato, aprilo per rispondere.</div>';
    } else if (!st.over && fg.myColor && !myTurn()) {
      banner = '<div class="feedback"><div class="fb-title">In attesa dell’amico</div>' +
        'Tocca a ' + esc(fg.names[chess.turn()]) + '. Se non ha ricevuto il link, rimandaglielo col pulsante qui sotto.</div>';
    }

    var mainBtn = '';
    if (pending || (fg.resigned && pending) || fg.drawAgreed && pending)
      mainBtn = '<button class="btn primary block" id="amico-send">📤 Invia mossa all’amico</button>';
    else if (!st.over && fg.myColor && !myTurn() && !sent)
      mainBtn = '<button class="btn primary block" id="amico-send">' +
        (fg.moves.length ? '📤 Rimanda il link all’amico' : '📤 Invia invito all’amico') + '</button>';
    else if (st.over && pending)
      mainBtn = '<button class="btn primary block" id="amico-send">📤 Invia esito all’amico</button>';

    view.innerHTML = backBtn('amico', 'Con un amico') +
      header('👥 ' + fg.names.w + ' vs ' + fg.names.b,
        'Partita a turni via link · ' + hist.length + ' semimosse') +
      '<div class="player-row"><span class="player-name">' + (opp === 'w' ? '♔' : '♚') + ' ' +
        esc(fg.names[opp]) + ' <span class="captured">' + capturedHtml(chess, opp) + '</span></span></div>' +
      '<div class="board-wrap"><div class="board-shell"><div id="amico-board" style="flex:1"></div></div></div>' +
      '<div class="player-row"><span class="player-name">' + (orientation === 'w' ? '♔' : '♚') + ' ' +
        esc(fg.names[orientation]) + ' <span class="captured">' + capturedHtml(chess, orientation) + '</span></span></div>' +
      '<div class="feedback' + (st.over ? ' good' : '') + '" id="amico-status">' +
        '<div class="fb-title">' + esc(st.text) + '</div>' +
        (fg.offerDraw && !st.over && fg.offerBy
          ? '<span class="muted">Proposta di patta di ' + esc(fg.names[fg.offerBy]) + ' in sospeso.</span>' : '') +
      '</div>' + banner + mainBtn +
      '<div class="controls">' +
      (pendingMove && hist.length && !fg.resigned && !fg.drawAgreed
        ? '<button class="btn" id="amico-undo">↩ Annulla mossa</button>' : '') +
      '<button class="btn" id="amico-flip">⇅ Capovolgi</button>' +
      (!st.over && fg.myColor && !sent
        ? '<button class="btn" id="amico-offer" ' + (fg.offerDraw ? 'disabled' : '') + '>½ Proponi patta</button>' +
          '<button class="btn danger" id="amico-resign">🏳 Abbandona</button>' : '') +
      (st.over ? '<button class="btn primary" id="amico-rematch">🔁 Rivincita</button>' +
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
        /* Muovere rifiuta implicitamente una proposta di patta avversaria. */
        if (fg.offerDraw && fg.offerBy !== fg.myColor) { fg.offerDraw = false; fg.offerBy = null; }
        pending = true; pendingMove = true;
        feedback(m.captured ? 'capture' : (chess.inCheck() ? 'check' : 'good'));
        draw();
        return true;
      }
    });
    onCleanup(function () { if (board) board.destroy(); });

    var iamW = $('#amico-iam-w', view), iamB = $('#amico-iam-b', view);
    function chooseColor(c) {
      fg.myColor = c;
      var nm = $('#amico-myname', view);
      if (nm && nm.value.trim()) fg.names[c] = cleanFriendName(nm.value, fg.names[c]);
      orientation = c;
      upsertFriendGame(fg);
      draw();
    }
    if (iamW) iamW.onclick = function () { chooseColor('w'); };
    if (iamB) iamB.onclick = function () { chooseColor('b'); };

    var sendBtn = $('#amico-send', view);
    if (sendBtn) sendBtn.onclick = function () {
      var kind = fg.resigned && fg.resigned === fg.myColor ? 'resign'
        : fg.drawAgreed ? 'drawAccept'
        : (!fg.moves.length ? 'invite' : 'move');
      shareFriendLink(fg, friendShareText(fg, chess, hist, kind)).then(function (shared) {
        if (!shared || !ct.alive()) return;
        upsertFriendGame(fg);
        pending = false; pendingMove = false; sent = true;
        lastFriendHash = '#amico=' + friendPayload(fg);
        try { history.replaceState(null, '', lastFriendHash); } catch (e) {}
        draw();
      });
    };
    var undoBtn = $('#amico-undo', view);
    if (undoBtn) undoBtn.onclick = function () {
      if (!hist.length) return;
      chess.undo(); hist.pop(); fg.moves.pop();
      pendingMove = false;
      if (!fg.offerDraw) pending = false;
      draw();
    };
    $('#amico-flip', view).onclick = function () {
      orientation = orientation === 'w' ? 'b' : 'w'; draw();
    };
    var offerBtn = $('#amico-offer', view);
    if (offerBtn) offerBtn.onclick = function () {
      fg.offerDraw = true; fg.offerBy = fg.myColor;
      pending = true;
      toast('Proposta di patta pronta: inviala col pulsante di invio (con o senza mossa).');
      draw();
    };
    var resignBtn = $('#amico-resign', view);
    if (resignBtn) resignBtn.onclick = function () {
      confirmModal('Abbandonare la partita?',
        'Perdi la partita contro ' + esc(fg.names[fg.myColor === 'w' ? 'b' : 'w']) +
        '. Dovrai inviare il link aggiornato perché l’amico lo veda.',
        'Abbandona').then(function (ok) {
        if (!ok || !ct.alive()) return;
        fg.resigned = fg.myColor;
        pending = true;
        draw();
      });
    };
    var acceptBtn = $('#amico-draw-accept', view);
    if (acceptBtn) acceptBtn.onclick = function () {
      fg.drawAgreed = true; fg.offerDraw = false; fg.offerBy = null;
      pending = true;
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
      var myColor = fg.myColor === 'w' ? 'b' : 'w';
      var ng = {
        id: uid().replace(/[^A-Za-z0-9_-]/g, ''),
        names: { w: fg.names.b, b: fg.names.w },
        moves: [], myColor: fg.myColor ? myColor : null,
        offerDraw: false, offerBy: null, drawAgreed: false, resigned: null,
        createdAt: now(), updatedAt: now()
      };
      upsertFriendGame(ng);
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
      copyText(friendLink(fg), 'Link partita copiato.');
    };
  }
  draw();
}
function friendHashPayload() {
  var h = String(location.hash || '');
  var m = h.match(/^#amico=(.*)$/);
  return m ? (m[1] || ' ') : null;
}


function screenGioca(view, arg) {
  if (arg && arg.resume && state.currentGame) { renderGame(view, state.currentGame); return; }
  if (arg && arg.fromFen) { renderGame(view, arg.fromFen); return; }
  var s = settings();
  var sel = { color: 'w', level: clamp(Math.round(numOr(s.level, 1300)), 600, 2800), tc: 'nessuno', mode: 'allenamento' };
  view.innerHTML = header('Gioca', 'Contro il motore, offline. In allenamento hai consigli e avvisi; in partita seria, nessun aiuto fino alla fine.') +
    '<div class="card"><h3 style="margin-top:0">👥 Con un amico (link)</h3>' +
    '<p class="muted">Partita a turni senza server: fai una mossa e manda il link aggiornato su WhatsApp. Funziona Android e iOS.</p>' +
    '<button class="btn primary block" id="g-friend">Gioca con un amico</button></div>' +
    (state.currentGame ? '<div class="card"><h3 style="margin-top:0">Hai una partita in corso</h3><div class="grid2"><button class="btn primary" id="g-resume">Riprendi</button><button class="btn danger" id="g-discard">Scarta e ricomincia</button></div></div>' : '') +
    '<div class="card"><label class="field"><span>Colore</span></label><div class="seg" id="g-color">' +
    '<button type="button" data-v="w" class="on">♔ Bianco</button><button type="button" data-v="random">Casuale</button><button type="button" data-v="b">♚ Nero</button></div>' +
    '<label class="field"><span>Livello avversario: <strong id="g-level-label">' + sel.level + '</strong> <span class="muted small">(stima interna)</span></span>' +
    '<input type="range" id="g-level" min="600" max="2800" step="100" value="' + sel.level + '"></label>' +
    '<label class="field"><span>Tempo</span></label><div class="seg" id="g-tc">' +
    ['nessuno', '10+5', '5+3', '3+2'].map(function (t) { return '<button type="button" data-v="' + t + '"' + (t === 'nessuno' ? ' class="on"' : '') + '>' + (t === 'nessuno' ? 'Nessuno' : t) + '</button>'; }).join('') + '</div>' +
    '<label class="field"><span>Modalità</span></label><div class="seg" id="g-mode">' +
    '<button type="button" data-v="allenamento" class="on">Allenamento</button><button type="button" data-v="seria">Partita seria</button></div>' +
    '<p class="muted small" id="g-mode-desc">Consigli progressivi, barra di valutazione e avviso anti-blunder attivi. Puoi annullare le mosse.</p>' +
    '<button class="btn primary block" id="g-start" style="margin-top:12px">Inizia partita</button></div>';
  function seg(id, key, after) {
    $$('#' + id + ' button', view).forEach(function (b) {
      b.onclick = function () { sel[key] = b.dataset.v; $$('#' + id + ' button', view).forEach(function (x) { x.classList.toggle('on', x === b); }); if (after) after(); };
    });
  }
  $('#g-friend', view).onclick = function () { go('amico'); };
  seg('g-color', 'color'); seg('g-tc', 'tc');
  seg('g-mode', 'mode', function () {
    $('#g-mode-desc').textContent = sel.mode === 'seria'
      ? 'Nessun aiuto, nessuna valutazione, niente annulla. Analisi e voto solo a partita finita.'
      : 'Consigli progressivi, barra di valutazione e avviso anti-blunder attivi. Puoi annullare le mosse.';
  });
  $('#g-level', view).oninput = function (e) { sel.level = clamp(Number(e.target.value) || 1300, 600, 2800); $('#g-level-label').textContent = sel.level; settings().level = sel.level; save(); };
  if (state.currentGame) {
    $('#g-resume').onclick = function () { renderGame(view, state.currentGame); };
    $('#g-discard').onclick = function () { state.currentGame = null; save(true); go('gioca'); };
  }
  $('#g-start').onclick = function () {
    settings().level = sel.level; save(true);
    var color = sel.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sel.color;
    var tc = TIME_CONTROLS[sel.tc];
    var game = { id: uid(), playerColor: color, level: sel.level, mode: sel.mode, tc: sel.tc,
      fen: null, startFen: null, pgn: '', movesUci: [], clocks: tc ? { w: tc.base, b: tc.base } : null,
      hintsUsed: 0, startedAt: now(), orientation: color };
    state.currentGame = game; save(true);
    renderGame(view, game);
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
    for (var i = 0; i < missing; i++) out += GLYPH[enemy + t];
    diff += (count[color][t] - count[enemy][t]) * val[t];
  });
  return out + (diff > 0 ? ' <strong>+' + diff + '</strong>' : '');
}
function renderGame(view, game) {
  if (!isObj(game)) { go('gioca'); return; }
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
  var clocks = game.clocks ? { w: game.clocks.w, b: game.clocks.b } : null;
  var lastTick = now();
  view.innerHTML =
    '<div class="player-row"><span class="player-name" id="opp-name"></span><span class="clock" id="clock-opp">∞</span></div>' +
    '<div class="board-wrap"><div class="board-shell">' +
    (training ? '<div class="evalbar" id="evalbar" title="Valutazione"><div class="white-part" style="height:50%"></div><span class="eval-label" id="eval-label">0.0</span></div>' : '') +
    '<div id="game-board" style="flex:1"></div></div></div>' +
    '<div class="player-row"><span class="player-name" id="my-name"></span><span class="clock" id="clock-me">∞</span></div>' +
    '<div id="game-msg" class="feedback"></div>' +
    '<div class="controls">' +
    (training ? '<button class="btn" id="btn-hint">💡 Consiglio</button><button class="btn" id="btn-undo">↩ Annulla</button>' : '') +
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
    oppEl.innerHTML = (oppColor === game.playerColor ? 'Tu' : 'Motore ' + esc(game.level)) + ' <span class="captured">' + capturedHtml(chess, oppColor) + '</span>';
    myEl.innerHTML = (orientation === game.playerColor ? 'Tu' : 'Motore ' + esc(game.level)) + ' <span class="captured">' + capturedHtml(chess, orientation) + '</span>';
  }
  function moveList() {
    var hist = chess.history({ verbose: true }), out = [];
    hist.forEach(function (m, i) {
      out.push((i % 2 === 0 ? '<span class="num">' + (i / 2 + 1) + '.</span>' : '') + '<span class="mv' + (i === hist.length - 1 ? ' cur' : '') + '">' + esc(sanIt(m.san)) + '</span>');
    });
    var el = $('#game-moves', view);
    if (!el) return;
    el.innerHTML = out.join(' ') || '<span class="muted">Nessuna mossa ancora</span>';
    el.scrollTop = el.scrollHeight;
  }
  function persist(force) {
    if (!ct.alive()) return;
    if (over && !force) return; /* niente resurrezione di partite finite/scartate */
    game.movesUci = chess.history({ verbose: true }).map(moveUci);
    game.fen = chess.fen(); game.startFen = startFenOf(game); game.fromFenStart = game.startFen;
    game.pgn = pgnOfGame(game); game.orientation = board.orientation;
    game.clocks = clocks ? { w: clocks.w, b: clocks.b } : null;
    state.currentGame = game; save();
  }
  function refresh(last) {
    board.setPosition(chess, last || null);
    names(); moveList(); drawClocks();
    if (typeof syncUndo === 'function') syncUndo();
    if (training) updateEval();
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
  function updateEval() {
    var bar = $('#evalbar', view); if (!bar || !engineReady()) return;
    var token = ++evalToken, fen = chess.fen();
    analyze(fen, { movetime: 350, multipv: 1 }).then(function (r) {
      if (token !== evalToken || over || !ct.alive()) return;
      var line = r.lines && r.lines[0]; if (!line) return;
      var wp = winPct(cpOfLine(line));
      var part = bar.querySelector('.white-part'), lab = $('#eval-label', view);
      if (part) part.style.height = wp + '%';
      if (lab) lab.textContent = line.mate != null ? ('M' + Math.abs(line.mate)) : ((line.cp >= 0 ? '+' : '') + (line.cp / 100).toFixed(1));
    }).catch(function () {});
  }
  function say(html, cls) { if (!ct.alive() || !msg) return; msg.className = 'feedback ' + (cls || ''); msg.innerHTML = html; }
  function statusText() {
    if (over) return;
    say(chess.turn() === game.playerColor
      ? '<div class="fb-title">Tocca a te</div>' + (training ? 'Prima di muovere: scacchi, catture, minacce, pezzi indifesi?' : 'Partita seria: fidati del tuo calcolo.')
      : '<div class="fb-title"><span class="spin"></span> Il motore pensa…</div>');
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
    if (training && settings().antiBlunder && engineReady()) {
      busy = true; syncUndo(); say('<div class="fb-title"><span class="spin"></span> Controllo la mossa…</div>');
      return Promise.all([
        analyze(fenBefore, { movetime: 450, multipv: 1 }),
        analyze(clone.fen(), { movetime: 450, multipv: 1 })
      ]).then(function (res) {
        busy = false; syncUndo();
        if (over || !ct.alive()) return false; /* partita finita/scartata nel frattempo: niente modale ne' mosse */
        var bestCp = cpOfLine(res[0].lines && res[0].lines[0]);
        var afterCp = cpOfLine(res[1].lines && res[1].lines[0]);
        var wpBest = game.playerColor === 'w' ? winPct(bestCp) : 100 - winPct(bestCp);
        var wpAfter = game.playerColor === 'w' ? winPct(afterCp) : 100 - winPct(afterCp);
        var loss = wpBest - wpAfter;
        var bestUci = res[0].bestmove;
        if (loss > 18 && bestUci && bestUci !== uci) {
          var expl = explainSafe({ fenBefore: fenBefore, playedUci: uci, bestUci: bestUci, cpBefore: bestCp, cpAfter: afterCp,
            mateBest: (res[0].lines[0] || {}).mate != null ? res[0].lines[0].mate : null,
            mateAfter: (res[1].lines[0] || {}).mate != null ? res[1].lines[0].mate : null,
            pvBest: (res[0].lines[0] || {}).pv, pvPlayed: [uci].concat((res[1].lines[0] || {}).pv || []) });
          return confirmModal('Sicuro? ⚠',
            'Con <strong>' + esc(sanIt(mv.san)) + '</strong> perdi circa il ' + Math.round(loss) + '% di probabilità di vittoria.' +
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
  function engineTurn() {
    if (over || chess.turn() === game.playerColor) return;
    busy = true; syncUndo(); statusText(); board.render();
    var started = now(), fenAtStart = chess.fen();
    bestMove(fenAtStart, game.level).then(function (uci) {
      var wait = Math.max(0, 350 - (now() - started));
      setTimeout(function () {
        busy = false; syncUndo();
        if (over || !ct.alive() || chess.fen() !== fenAtStart) return;
        if (!uci) { checkGameEnd(); return; }
        var mv;
        try { mv = applyUci(chess, uci); } catch (e) { toast('Il motore ha proposto una mossa non valida.'); return; }
        var opp = game.playerColor === 'w' ? 'b' : 'w';
        if (clocks && TIME_CONTROLS[game.tc]) clocks[opp] += TIME_CONTROLS[game.tc].inc;
        feedback(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move');
        persist(); refresh(mv);
        if (!checkGameEnd()) statusText();
      }, wait);
    }).catch(function () { busy = false; syncUndo(); if (!over && ct.alive()) say('<div class="fb-title">Motore non disponibile</div>Riprova o annulla la mossa.', 'bad'); });
  }
  function checkGameEnd() {
    if (chess.isCheckmate()) {
      var winner = chess.turn() === 'w' ? 'b' : 'w';
      finish(winner === 'w' ? '1-0' : '0-1', winner === game.playerColor ? 'Scacco matto: hai vinto! 🏆' : 'Scacco matto: ha vinto il motore.');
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
      grade: null, opening: null, hintsUsed: game.hintsUsed || 0 };
    saved.pgn = pgnOfGame(saved);
    if (CC.store && CC.store.addGame) { try { CC.store.addGame(state, saved); } catch (e) { state.games.push(saved); } }
    else state.games.push(saved);
    state.currentGame = null; save(true);
    say('<div class="fb-title">' + esc(text) + '</div>Risultato: ' + esc(result) +
      '<div class="grid2" style="margin-top:12px"><button class="btn primary" id="end-analyze">Analizza con voto</button>' +
      '<button class="btn" id="end-new">Nuova partita</button></div>', result === '1/2-1/2' ? 'warn' : 'good');
    var ea = $('#end-analyze', view), en = $('#end-new', view);
    if (ea) ea.onclick = function () { go('analisi', { game: saved }); };
    if (en) en.onclick = function () { go('gioca'); };
    board.render(); drawClocks();
  }
  var hintBtn = $('#btn-hint', view);
  if (hintBtn) hintBtn.onclick = function () {
    if (over || busy || hintBusy || chess.turn() !== game.playerColor) return;
    hintBusy = true;
    if (!engineReady()) { hintBusy = false; toast('Motore non disponibile per i consigli.'); return; }
    hintLevel = Math.min(3, hintLevel + 1); game.hintsUsed = (game.hintsUsed || 0) + 1; persist();
    say('<div class="fb-title"><span class="spin"></span> Cerco un consiglio…</div>');
    analyze(chess.fen(), { movetime: 700, multipv: 3 }).then(function (r) {
      hintBusy = false;
      if (over || !ct.alive()) return;
      var best = r.bestmove; if (!best) return;
      var text = null;
      if (CC.coach && CC.coach.hintFor) { try { text = CC.coach.hintFor(chess.fen(), best, hintLevel); } catch (e) {} }
      if (hintLevel === 1) say('<div class="fb-title">Consiglio 1/3</div>' + esc(text || 'Cerca scacchi, catture e minacce: c’è una mossa nettamente migliore.'), 'warn');
      else if (hintLevel === 2) {
        board.hintSquare = best.slice(0, 2); board.render();
        say('<div class="fb-title">Consiglio 2/3</div>' + esc(text || ('Il pezzo da muovere è in ' + best.slice(0, 2) + '.')), 'warn');
      } else {
        board.setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4) }]);
        var hintMate = (r.lines[0] || {}).mate != null ? r.lines[0].mate : null;
        var expl = explainSafe({ fenBefore: chess.fen(), playedUci: best, bestUci: best, cpBefore: cpOfLine(r.lines && r.lines[0]), cpAfter: cpOfLine(r.lines && r.lines[0]), mateBest: hintMate, mateAfter: hintMate, pvBest: (r.lines[0] || {}).pv });
        say('<div class="fb-title">Consiglio 3/3: ' + esc(sanOfUci(chess.fen(), best)) + '</div>' + esc(text || (expl && (expl.body || expl.title)) || 'È la mossa preferita dal motore: segui la freccia e poi chiediti perché funziona.'), 'warn');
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
    while (chess.history().length && undone < 2) { chess.undo(); undone++; if (chess.turn() === game.playerColor) break; }
    board.setArrows([]); board.hintSquare = null; hintLevel = 0;
    persist(); refresh(null); syncUndo();
    if (chess.turn() !== game.playerColor) { statusText(); engineTurn(); }
    else statusText();
  };
  $('#btn-flip', view).onclick = function () { board.flip(); orientation = board.orientation; persist(); names(); drawClocks(); };
  $('#btn-draw', view).onclick = function () {
    if (over || busy || !ct.alive()) return;
    if (chess.history().length < 20) { say('<div class="fb-title">Troppo presto per la patta</div>Il motore non accetta proposte prima della mossa 10: gioca la posizione.', 'warn'); return; }
    if (!engineReady()) { toast('Motore non disponibile per valutare la patta.'); return; }
    say('<div class="fb-title"><span class="spin"></span> Il motore valuta la proposta…</div>');
    analyze(chess.fen(), { movetime: 600, multipv: 1 }).then(function (r) {
      if (over || !ct.alive()) return;
      var cp = cpOfLine(r.lines && r.lines[0]);
      var wpEngine = game.playerColor === 'w' ? 100 - winPct(cp) : winPct(cp);
      if (wpEngine <= 55) finish('1/2-1/2', 'Il motore accetta la patta. 🤝');
      else { say('<div class="fb-title">Patta rifiutata</div>Il motore si sente in vantaggio e vuole continuare.', 'warn'); }
    }).catch(function () { if (ct.alive()) toast('Valutazione non riuscita.'); });
  };
  $('#btn-resign', view).onclick = function () {
    if (over) return;
    confirmModal('Abbandonare?', 'La partita verrà salvata come sconfitta e potrai comunque analizzarla.', 'Abbandona').then(function (ok) {
      if (ok && !over && ct.alive()) finish(game.playerColor === 'w' ? '0-1' : '1-0', 'Hai abbandonato. Analizziamo dove è girata la partita.');
    });
  };
  $('#btn-new', view).onclick = function () {
    if (!over && chess.history().length) {
      confirmModal('Nuova partita?', 'La partita in corso resta salvata e potrai riprenderla da Oggi.', 'Vai alla nuova').then(function (ok) { if (ok && ct.alive()) { if (!over) { persist(); save(true); } go('gioca'); } });
    } else go('gioca');
  };
  refresh(chess.history({ verbose: true }).slice(-1)[0] || null);
  if (!checkGameEnd()) { statusText(); if (chess.turn() !== game.playerColor) engineTurn(); }
}
function explainSafe(args) {
  if (!args) return null;
  var a = {}; for (var k in args) a[k] = args[k];
  if (!a.playedUci && a.uci) a.playedUci = a.uci;
  if (a.playedUci && Array.isArray(a.pvPlayed) && a.pvPlayed[0] !== a.playedUci)
    a.pvPlayed = [a.playedUci].concat(a.pvPlayed);
  if (CC.coach && CC.coach.explainMove) { try { return CC.coach.explainMove(a); } catch (e) { return null; } }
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
  var key = m.isBest || loss <= 1 ? 'migliore' : loss <= 5 ? 'buona' : loss <= 10 ? 'imprecisione' : loss <= 20 ? 'errore' : 'blunder';
  var labels = { migliore: 'Migliore', buona: 'Buona', imprecisione: 'Imprecisione', errore: 'Errore', blunder: 'Blunder' };
  var symbols = { migliore: '★', buona: '✓', imprecisione: '?!', errore: '?', blunder: '??' };
  return { key: key, label: labels[key], symbol: symbols[key], wpLoss: loss };
}
function gradeSafe(analyses, color) {
  if (CC.coach && CC.coach.gradeGame) { try { return CC.coach.gradeGame(analyses, color); } catch (e) {} }
  var mine = analyses.filter(function (a) { return a.color === color; });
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
function ecoMatch(movesUci) {
  /* CC.eco = [[eco, nome, "uci uci ..."], ...] ordinato per lunghezza
     decrescente; calcoliamo comunque il prefisso più lungo. Assente = null. */
  var list = (CC.eco && Array.isArray(CC.eco)) ? CC.eco : null;
  if (!list || !movesUci || movesUci.length < 2) return null;
  var best = null;
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (!Array.isArray(e) || typeof e[2] !== 'string') continue;
    var seq = e[2].split(/\s+/).filter(Boolean);
    if (seq.length < 2 || seq.length > movesUci.length) continue;
    if (best && seq.length <= best.plies) continue;
    var ok = true;
    for (var k = 0; k < seq.length; k++) if (seq[k] !== movesUci[k]) { ok = false; break; }
    if (ok) best = { code: String(e[0] || ''), name: String(e[1] || ''),
      plies: seq.length, outPly: seq.length < movesUci.length ? seq.length : null };
  }
  return best;
}
function estimateEloSafe(graded) {
  if (!graded || graded.significantMoves === 0) return null;
  if (CC.coach && CC.coach.estimateElo) {
    try { return CC.coach.estimateElo(graded.accuracy, graded.acpl, graded.significantMoves || graded.moves || 20); } catch (e) {}
  }
  return null;
}
function analysisNames(game) {
  var imported = game.mode === 'importata' || game.level === 'importata';
  var engineName = 'Motore' + (typeof game.level === 'number' ? ' ' + game.level : '');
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
function slimAnalysisCache(analyses, ms, eco) {
  return { v: 1, ms: ms, at: now(), eco: eco || null,
    moves: analyses.slice(0, 600).map(function (a) {
      return { cp: Math.round(a.cpBefore || 0), cpAfter: Math.round(a.cpAfter || 0),
        mate: a.mateBest != null ? a.mateBest : null,
        mateAfter: a.mateAfter != null ? a.mateAfter : null,
        best: a.bestUci || null,
        second: a.secondBestCp != null ? Math.round(a.secondBestCp) : null,
        cls: (a.classification && a.classification.key) || 'sconosciuta',
        wp: Math.round((a.wpLoss || 0) * 10) / 10,
        sac: Math.round(a.sacrificedValue || 0),
        book: !!a.book, forced: !!a.forced,
        pv: (a.pvBest || []).slice(0, 6) };
    }) };
}
function analysesFromCache(game, moves) {
  var c = game && game.analysisCache;
  if (!c || !Array.isArray(c.moves) || c.moves.length !== moves.length) return null;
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
      wasMateMissed: false,
      accuracy: clamp(103.1668 * Math.exp(-0.04354 * numOr(s.wp, 0)) - 3.1669, 0, 100),
      pvBest: Array.isArray(s.pv) ? s.pv : [], pvPlayed: [moveUci(m)] };
    a.classification = { key: s.cls || 'sconosciuta',
      label: CLS_LABEL[s.cls] || 'Non valutata', symbol: CLS_ICON[s.cls] || '–',
      wpLoss: a.wpLoss, accuracy: a.accuracy };
    analyses.push(a);
    evals.push({ cp: s.cp, mate: s.mate != null ? s.mate : null,
      bestmove: s.best || null, pv: a.pvBest, secondBestCp: a.secondBestCp });
    if (ply === moves.length - 1)
      evals.push({ cp: s.cpAfter, mate: s.mateAfter != null ? s.mateAfter : null, bestmove: null, pv: [] });
  }
  return { analyses: analyses, evals: evals, eco: c.eco || null, ms: c.ms || 300 };
}
function evalText(cp, mate) {
  if (mate != null && mate !== 0) return (mate > 0 ? '+M' : '−M') + Math.abs(mate);
  var v = (cp || 0) / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',');
}
function pvSanLine(fen, pv, max) {
  var c = tryChess(fen); if (!c || !pv || !pv.length) return '';
  var out = [];
  try {
    pv.slice(0, max || 8).forEach(function (u) {
      var turn = c.turn(), num = Math.floor(c.history().length / 2) + 1;
      var mv = applyUci(c, u);
      out.push((turn === 'w' ? num + '. ' : '') + sanIt(mv.san));
    });
  } catch (e) {}
  return out.join(' ');
}
function annotatedPgn(game, moves, analyses, eco, names) {
  var head = ['[Event "Scacchi Coach — analisi"]', '[Site "Offline"]',
    '[White "' + String(names.w).replace(/"/g, '') + '"]',
    '[Black "' + String(names.b).replace(/"/g, '') + '"]',
    '[Result "' + (game.result || '*') + '"]'];
  if (eco) { head.push('[ECO "' + eco.code + '"]'); head.push('[Opening "' + String(eco.name).replace(/"/g, '') + '"]'); }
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
      .catch(function () { return copyText(text, 'Testo copiato negli appunti.'); });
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
      var chess = newChess(); chess.loadPgn(game.pgn); moves = chess.history({ verbose: true });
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
  var depthMs = [300, 1000].indexOf(settings().analysisMs) >= 0 ? settings().analysisMs : 300;
  var eco = ecoMatch(moves.map(moveUci));
  var storedGame = (state.games || []).filter(function (g) { return g.id === game.id; })[0];
  if (storedGame && storedGame.analysisCache && !game.analysisCache) game.analysisCache = storedGame.analysisCache;
  /* Cache: riapertura istantanea senza motore. */
  if (!(arg && (arg.reanalyze || arg.setup))) {
    var cached = analysesFromCache(game, moves);
    if (cached) {
      var gW = gradeSafe(cached.analyses, 'w'), gB = gradeSafe(cached.analyses, 'b');
      gW.eloEst = estimateEloSafe(gW); gB.eloEst = estimateEloSafe(gB);
      renderReport(view, game, moves, cached.analyses, side === 'w' ? gW : gB, cached.evals,
        { side: side, names: names, eco: cached.eco || eco, ms: cached.ms, cached: true, gradedW: gW, gradedB: gB });
      return;
    }
  }
  var positions = [moves[0].before].concat(moves.map(function (m) { return m.after; }));
  var cancelled = false;
  onCleanup(function () { cancelled = true; });
  var evals = [];
  var i = 0;
  var needsSetup = !!(arg && arg.setup) || game.mode === 'importata' ||
    game.level === 'importata' || game.mode === 'amico';
  function startAnalysis() {
    if (!engineReady()) {
      view.innerHTML = header('Analisi', '') + '<div class="feedback bad"><div class="fb-title">Motore non disponibile</div>Senza motore non posso dare un voto onesto. Ricarica l’app e riprova.</div>' +
        '<button class="btn primary block" id="an-exit-prog">Progressi</button>';
      $('#an-exit-prog', view).onclick = function () { go('progressi'); };
      return;
    }
    settings().analysisMs = depthMs; save();
    view.innerHTML = header('Analisi in corso', 'Il motore esamina ogni posizione (' +
      (depthMs === 1000 ? 'profonda, 1 s' : 'rapida, 0,3 s') + ' a posizione): il voto sarà onesto.') +
      '<div class="card"><div class="progress"><i id="an-bar" style="width:0%"></i></div>' +
      '<p class="muted" id="an-status">Posizione 0 di ' + positions.length + '</p>' +
      '<button class="btn danger block" id="an-cancel">Annulla analisi</button></div>';
    $('#an-cancel', view).onclick = function () { cancelled = true; if (CC.engine.stop) CC.engine.stop(); go('progressi'); };
    next();
  }
  if (needsSetup) {
    var est300 = Math.max(1, Math.round(positions.length * 0.3));
    var est1000 = Math.max(1, Math.round(positions.length * 1.0));
    view.innerHTML = backBtn('progressi', 'Progressi') +
      header('Analisi Premium', esc(names.w) + ' ♔ vs ♚ ' + esc(names.b) + ' · ' + (game.result || '') +
        (eco ? ' · ' + esc(eco.code + ' ' + eco.name) : '')) +
      '<div class="card"><h3 style="margin-top:0">Dal punto di vista di chi?</h3>' +
      '<div class="seg" id="an-side">' +
      '<button type="button" data-v="w" class="' + (side === 'w' ? 'on' : '') + '">♔ ' + esc(names.w) + '</button>' +
      '<button type="button" data-v="b" class="' + (side === 'b' ? 'on' : '') + '">♚ ' + esc(names.b) + '</button></div>' +
      '<p class="muted small">La pagella confronta comunque entrambi i giocatori: questo sceglie voto principale, lezioni e momenti critici.</p>' +
      '<h3>Profondità</h3><div class="seg" id="an-depth">' +
      '<button type="button" data-v="300" class="' + (depthMs === 300 ? 'on' : '') + '">Rapida · 0,3 s/pos<br><span class="small">≈ ' + est300 + ' s totali</span></button>' +
      '<button type="button" data-v="1000" class="' + (depthMs === 1000 ? 'on' : '') + '">Profonda · 1 s/pos<br><span class="small">≈ ' + est1000 + ' s totali</span></button></div>' +
      '<button class="btn primary block" id="an-start" style="margin-top:14px">Avvia analisi</button></div>';
    bindBack(view);
    $$('#an-side button', view).forEach(function (b) { b.onclick = function () {
      side = b.dataset.v;
      $$('#an-side button', view).forEach(function (x) { x.classList.toggle('on', x === b); });
    }; });
    $$('#an-depth button', view).forEach(function (b) { b.onclick = function () {
      depthMs = Number(b.dataset.v);
      $$('#an-depth button', view).forEach(function (x) { x.classList.toggle('on', x === b); });
    }; });
    $('#an-start', view).onclick = function () { startAnalysis(); };
  }
  function next() {
    if (cancelled) return;
    if (i >= positions.length) { buildReport(); return; }
    var bar = $('#an-bar', view), st = $('#an-status', view);
    if (bar) bar.style.width = Math.round(i / positions.length * 100) + '%';
    if (st) st.textContent = 'Posizione ' + (i + 1) + ' di ' + positions.length;
    var fen = positions[i];
    var probe = tryChess(fen);
    if (probe && (probe.isCheckmate() || probe.isStalemate() || probe.isDraw())) {
      var cp = probe.isCheckmate() ? (probe.turn() === 'w' ? -1500 : 1500) : 0;
      evals.push({ cp: cp, bestmove: null, pv: [] }); i++; next(); return;
    }
    analyze(fen, { movetime: depthMs, multipv: 3 }).then(function (r) {
      if (cancelled) return;
      var lines = (r && r.lines) || [];
      var line = lines[0] || {};
      if (!r || !lines.length || (line.cp == null && line.mate == null)) { failAnalysis(new Error('risposta del motore incompleta')); return; }
      evals.push({ cp: cpOfLine(line), mate: line.mate, bestmove: r.bestmove || (line.pv && line.pv[0]) || null,
        pv: line.pv || [], secondBestCp: lines[1] ? cpOfLine(lines[1]) : null,
        lines: lines.map(function (l) { return { cp: cpOfLine(l), mate: l.mate, pv: l.pv || [] }; }) });
      i++; next();
    }).catch(function (err) { failAnalysis(err); });
  }
  function failAnalysis(err) {
    if (cancelled) return;
    cancelled = true;
    /* Mai fabbricare cp=0/voti/errori: analisi interrotta con messaggio chiaro. */
    view.innerHTML = header('Analisi interrotta', '') +
      '<div class="feedback bad"><div class="fb-title">Il motore si è fermato a metà analisi</div>' +
      'Nessun voto è stato salvato: un voto inventato sarebbe peggio di nessun voto. ' + esc((err && err.message) || '') + '</div>' +
      '<div class="grid2"><button class="btn primary" id="an-retry">Riprova analisi</button><button class="btn" id="an-exit-prog">Progressi</button></div>';
    $('#an-retry', view).onclick = function () { go('analisi', { game: game, reanalyze: true, side: side }); };
    $('#an-exit-prog', view).onclick = function () { go('progressi'); };
  }
  function sacrificedValueOf(m) {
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
  var bookPrefixes = null;
  function isBookMove(ply) {
    if (eco && ply < eco.plies) return true;
    if (ply >= 16) return false;
    if (!bookPrefixes) {
      bookPrefixes = {};
      openingsList().forEach(function (op) {
        (op.lines || []).forEach(function (line) {
          var seq = line.movesUci || [];
          for (var k = 1; k <= seq.length; k++) bookPrefixes[seq.slice(0, k).join(' ')] = true;
        });
      });
    }
    var prefix = moves.slice(0, ply + 1).map(moveUci).join(' ');
    return !!bookPrefixes[prefix];
  }
  function buildReport() {
    var analyses = moves.map(function (m, ply) {
      var before = evals[ply], after = evals[ply + 1];
      var wpBefore = m.color === 'w' ? winPct(before.cp) : 100 - winPct(before.cp);
      var wpAfter = m.color === 'w' ? winPct(after.cp) : 100 - winPct(after.cp);
      var wpLoss = Math.max(0, wpBefore - wpAfter);
      var isBest = before.bestmove && moveUci(m) === before.bestmove;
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
        wasMateMissed: !!(mateForMover && !isBest && !mateAfterForMover),
        accuracy: clamp(103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669, 0, 100),
        pvBest: before.pv, pvPlayed: [moveUci(m)].concat(after.pv || []) };
      a.classification = classifySafe(a);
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
        hintsUsed: game.hintsUsed || 0, white: names.w, black: names.b };
      if (!toStore.pgn) toStore.pgn = pgnOfGame(toStore);
      if (CC.store && CC.store.addGame) { try { stored = CC.store.addGame(state, toStore); } catch (e) {} }
      if (!stored) { state.games.push(toStore); stored = toStore; }
    }
    var cache = slimAnalysisCache(analyses, depthMs, eco);
    if (stored) {
      stored.grade = slimGrade(graded);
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
      { side: side, names: names, eco: eco, ms: depthMs, cached: false, gradedW: gradedW, gradedB: gradedB });
  }
  if (!needsSetup) startAnalysis();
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
        : ' · tutta la partita in teoria nota') + '</div></div>'
    : '';
  view.innerHTML = backBtn('progressi', 'Progressi') +
    header('Pagella Premium', esc(names.w) + ' ♔ vs ♚ ' + esc(names.b) + ' · Risultato ' +
      (game.result || '') + ' · ' + levelTxt + (game.hintsUsed ? ' · consigli usati: ' + game.hintsUsed : '') +
      (opts.cached ? ' · analisi salvata' : '') + (opts.ms ? ' · ' + (opts.ms === 1000 ? 'profonda' : 'rapida') : '')) +
    ecoHtml +
    '<div class="seg" id="an-side-toggle">' +
    '<button type="button" data-v="w" class="' + (side === 'w' ? 'on' : '') + '">♔ ' + esc(names.w) + '</button>' +
    '<button type="button" data-v="b" class="' + (side === 'b' ? 'on' : '') + '">♚ ' + esc(names.b) + '</button></div>' +
    '<div class="card center"><div class="muted">Voto di ' + esc(names[side]) + '</div>' +
    '<div class="grade-big">' + (noGrade ? '—' : Number(graded.grade).toFixed(1).replace('.', ',')) + '</div>' +
    (noGrade
      ? '<div><strong>Voto non affidabile</strong>: nessuna mossa significativa da valutare.</div>'
      : '<div>Accuracy <strong>' + Math.round(graded.accuracy) + '%</strong> · perdita media ' +
        Math.round(graded.acpl || 0) + ' cp · Elo stimato <strong>' + eloTxt(graded) + '</strong>*</div>') +
    (!noGrade && graded.cappedByBlunder ? '<p class="small" style="color:var(--warn)">Voto limitato da un blunder decisivo.</p>' : '') +
    (!noGrade && graded.reliable === false ? '<p class="small muted">Campione ridotto: voto indicativo, partita breve.</p>' : '') +
    '<p class="small muted">*Stima da questa sola partita (accuracy + perdita media): intervallo indicativo, non un rating ufficiale.</p></div>' +
    '<h2>Confronto</h2><div class="vs-grid">' + sideCard('w', gradedW) + sideCard('b', gradedB) + '</div>' +
    '<div class="phase-grid" style="margin-top:10px">' + phaseCard('Apertura', graded.phases && graded.phases.apertura) +
    phaseCard('Mediogioco', graded.phases && graded.phases.mediogioco) + phaseCard('Finale', graded.phases && graded.phases.finale) + '</div>' +
    '<h2>Andamento</h2><div class="chart-wrap" id="an-chart"></div>' +
    '<p class="kbd-hint">Probabilità di vittoria del Bianco. Tocca un punto per vedere quella posizione.</p>' +
    (lessons.length ? '<h2>Le 3 lezioni per ' + esc(names[side]) + '</h2>' + lessons.slice(0, 3).map(function (l) {
      return '<div class="lesson"><strong>' + esc(l.title) + '</strong><p>' + esc(l.body) + '</p>' +
        (l.action ? '<p class="small muted">' + esc(l.action) + '</p>' : '') + '</div>';
    }).join('') : '') +
    '<h2>Momenti critici</h2><div id="an-critical"></div>' +
    '<h2>Revisione Premium</h2>' +
    '<div class="eval-wrap"><span class="small muted">♚</span><div class="eval-bar"><i id="an-eval-fill" style="width:50%"></i></div>' +
    '<span class="eval-num" id="an-eval-num">0,00</span></div>' +
    '<div class="board-wrap"><div id="an-board"></div></div>' +
    '<div id="an-detail" class="feedback">Tocca una mossa nella lista o usa le frecce.</div>' +
    '<div class="controls"><button class="btn" id="an-prev">‹ Mossa</button><button class="btn" id="an-next">Mossa ›</button>' +
    '<button class="btn" id="an-flip">⇅ Capovolgi</button><button class="btn" id="an-try">🎯 Prova tu</button></div>' +
    '<div class="controls"><button class="btn" id="an-pv-prev">‹ Variante</button>' +
    '<button class="btn" id="an-pv-next">Linea migliore ›</button>' +
    '<button class="btn primary" id="an-retry">Riprova gli errori</button></div>' +
    '<h3>Tutte le mosse</h3><div class="move-list an-moves" id="an-moves"></div>' +
    '<details class="card"><summary>Perché questo voto?</summary><p class="small muted">' +
    'Il voto deriva dall’accuracy sulla probabilità di vittoria, non dal risultato. Mosse forzate e di libro (repertorio + teoria ECO) pesano poco, un blunder decisivo limita il voto. ' +
    'Accuracy ' + Math.round(graded.accuracy) + '%, blunder ' + (counts.blunder || 0) + ', errori ' + (counts.errore || 0) +
    '. Elo stimato da accuracy e perdita media, mostrato come intervallo perché una partita sola non misura un rating.</p></details>' +
    '<div class="grid2"><button class="btn" id="an-export-pgn">📋 PGN annotato</button>' +
    '<button class="btn" id="an-share">📤 Condividi pagella</button>' +
    '<button class="btn" id="an-reanalyze">🔄 Rianalizza</button>' +
    '<button class="btn primary" id="an-again">Nuova partita</button></div>' +
    '<button class="btn ghost block" id="an-home">Oggi</button>';
  bindBack(view);
  $$('#an-side-toggle button', view).forEach(function (b) {
    b.onclick = function () {
      if (b.dataset.v === side) return;
      renderReport(view, game, moves, analyses, null, evals,
        { side: b.dataset.v, names: names, eco: eco, ms: opts.ms, cached: opts.cached, gradedW: gradedW, gradedB: gradedB });
    };
  });
  /* grafico win% */
  var W = 640, H = 190, pad = 14;
  var pts = evals.map(function (e, i) {
    var x = pad + (W - 2 * pad) * (evals.length <= 1 ? 0 : i / (evals.length - 1));
    var y = pad + (H - 2 * pad) * (1 - winPct(e.cp) / 100);
    return [x, y];
  });
  var critSet = {}; criticalIdx.forEach(function (i) { critSet[i] = true; });
  $('#an-chart', view).innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafico probabilità di vittoria">' +
    '<line x1="' + pad + '" y1="' + H / 2 + '" x2="' + (W - pad) + '" y2="' + H / 2 + '" stroke="var(--border)" stroke-dasharray="5 5"/>' +
    '<polyline fill="none" stroke="var(--accent2)" stroke-width="3" points="' +
    pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
    pts.map(function (p, i) {
      return '<circle data-ply="' + Math.max(0, i - 1) + '" cx="' + p[0] + '" cy="' + p[1] +
        '" r="' + (critSet[i - 1] ? 8 : 10) + '" fill="' + (critSet[i - 1] ? 'var(--danger)' : 'transparent') +
        '" style="cursor:pointer"><title>Mossa ' + Math.ceil(i / 2) + '</title></circle>';
    }).join('') + '</svg>';

  /* revisione: lista mosse, eval bar, PV passo-passo, prova tu */
  var reviewPly = criticalIdx.length ? criticalIdx[0] : 0;
  var pvStep = 0;       /* 0 = posizione prima della mossa; >0 = dentro la linea migliore */
  var tryMode = false;
  var board = new Board($('#an-board', view), {
    chess: tryChess(analyses[reviewPly].fenBefore), orientation: side,
    movableColor: null, interactive: function () { return tryMode; },
    onMove: function (from, to, promo) { return tryUserMove(from, to, promo); }
  });
  onCleanup(function () { board.destroy(); });
  var movesEl = $('#an-moves', view);
  movesEl.innerHTML = analyses.map(function (a, i) {
    var cls = a.classification || {};
    return (i % 2 === 0 ? '<span class="num">' + (i / 2 + 1) + '.</span>' : '') +
      '<button type="button" class="mv-btn cls-' + esc(cls.key || '') +
      (eco && eco.outPly === i ? ' out-theory' : '') + '" data-ply="' + i + '" title="' +
      esc(cls.label || '') + (eco && eco.outPly === i ? ' · fuori teoria' : '') + '">' +
      esc(sanIt(a.san)) + ' ' + esc(cls.symbol || CLS_ICON[cls.key] || '') + '</button>';
  }).join(' ');
  $$('#an-moves .mv-btn', view).forEach(function (b) {
    b.onclick = function () { showPly(Number(b.dataset.ply)); };
  });
  function setEvalBar(cp, mate) {
    var fill = $('#an-eval-fill', view), num = $('#an-eval-num', view);
    if (fill) fill.style.width = clamp(winPct(cp), 0, 100) + '%';
    if (num) num.textContent = evalText(cp, mate);
  }
  function showPly(ply) {
    reviewPly = clamp(ply, 0, analyses.length - 1);
    pvStep = 0; tryMode = false;
    var a = analyses[reviewPly];
    board.movableColor = null;
    board.setPosition(tryChess(a.fenBefore), { from: a.uci.slice(0, 2), to: a.uci.slice(2, 4) });
    var arrows = [{ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4),
      color: a.wpLoss > 10 ? 'rgba(224,90,60,.9)' : 'rgba(120,120,120,.8)' }];
    if (a.bestUci && a.bestUci !== a.uci)
      arrows.push({ from: a.bestUci.slice(0, 2), to: a.bestUci.slice(2, 4), color: 'rgba(70,170,80,.9)' });
    board.setArrows(arrows);
    setEvalBar(a.cpAfter, a.mateAfter);
    $$('#an-moves .mv-btn', view).forEach(function (b) {
      b.classList.toggle('cur', Number(b.dataset.ply) === reviewPly);
    });
    var expl = explainSafe(a);
    var cls = a.classification || {};
    var pvTxt = pvSanLine(a.fenBefore, a.pvBest, 8);
    $('#an-detail', view).innerHTML =
      '<div class="fb-title">' + Math.floor(a.ply / 2 + 1) + (a.color === 'w' ? '. ' : '… ') +
      esc(sanIt(a.san)) + ' <span class="cls-' + esc(cls.key || '') + '">' +
      esc(cls.symbol || CLS_ICON[cls.key] || '') + ' ' + esc(cls.label || '') + '</span>' +
      ' <span class="muted small">(' + esc(names[a.color]) + ')</span></div>' +
      '<p class="small muted">Fase: ' + esc(a.phase) + ' · eval dopo: <strong>' +
      evalText(a.cpAfter, a.mateAfter) + '</strong> · probabilità persa: ' + Math.round(a.wpLoss) + '%' +
      (a.book ? ' · mossa di libro' : '') +
      (eco && eco.outPly === a.ply ? ' · <strong>prima mossa fuori teoria</strong>' : '') +
      (a.bestUci && a.bestUci !== a.uci
        ? ' · migliore: <strong>' + esc(sanOfUci(a.fenBefore, a.bestUci)) + '</strong> (freccia verde)'
        : ' · era la mossa migliore') + '</p>' +
      (pvTxt ? '<p class="small">Linea migliore: <span class="pv-line">' + esc(pvTxt) + '</span></p>' : '') +
      (expl ? '<p>' + esc(expl.body || expl.title || '') + '</p>' +
        (expl.rule ? '<p class="small"><strong>Regola:</strong> ' + esc(expl.rule) + '</p>' : '') : '');
  }
  function showPvStep(step) {
    var a = analyses[reviewPly];
    var pv = (a.pvBest || []).slice(0, 10);
    pvStep = clamp(step, 0, pv.length);
    tryMode = false; board.movableColor = null;
    var c = tryChess(a.fenBefore), last = null;
    try {
      for (var k = 0; k < pvStep; k++) last = applyUci(c, pv[k]);
    } catch (e) { pvStep = k; }
    board.setPosition(c, last);
    board.setArrows(pvStep < pv.length
      ? [{ from: pv[pvStep].slice(0, 2), to: pv[pvStep].slice(2, 4), color: 'rgba(70,170,80,.9)' }] : []);
    setEvalBar(a.cpBefore, a.mateBest);
    $('#an-detail', view).innerHTML =
      '<div class="fb-title">Linea migliore · passo ' + pvStep + ' di ' + pv.length + '</div>' +
      '<p class="pv-line">' + esc(pvSanLine(a.fenBefore, pv, 10)) + '</p>' +
      '<p class="small muted">' + (pvStep === 0
        ? 'Posizione prima di ' + esc(sanIt(a.san)) + '. Avanti per seguire la variante del motore.'
        : 'Eval della linea: ' + evalText(a.cpBefore, a.mateBest) +
          '. Indietro fino a 0 per tornare alla revisione.') + '</p>';
  }
  function tryUserMove(from, to, promo) {
    var a = analyses[reviewPly];
    var c = tryChess(a.fenBefore);
    var mv;
    try { mv = c.move({ from: from, to: to, promotion: promo }); } catch (e) { return Promise.resolve(false); }
    if (!mv) return Promise.resolve(false);
    var uci = moveUci(mv);
    board.setPosition(c, mv); board.setArrows([]);
    var detail = $('#an-detail', view);
    detail.innerHTML = '<div class="fb-title">🎯 ' + esc(sanIt(mv.san)) + '</div>' +
      '<p><span class="spin"></span> Il motore giudica la tua mossa…</p>';
    var probe = tryChess(c.fen());
    var finishTry = function (cpAfter, mateAfter) {
      var wpB = a.color === 'w' ? winPct(a.cpBefore) : 100 - winPct(a.cpBefore);
      var wpA = a.color === 'w' ? winPct(cpAfter) : 100 - winPct(cpAfter);
      var loss = Math.max(0, wpB - wpA);
      var isBest = a.bestUci && uci === a.bestUci;
      if (isBest) loss = Math.min(loss, 1);
      var cls = classifySafe({ color: a.color, cpBefore: a.cpBefore, cpBest: a.cpBefore,
        cpAfter: cpAfter, wpLoss: loss, isBest: !!isBest,
        secondBestCp: a.secondBestCp, fenBefore: a.fenBefore, uci: uci,
        mateBest: a.mateBest, mateAfter: mateAfter });
      setEvalBar(cpAfter, mateAfter);
      detail.innerHTML =
        '<div class="fb-title">🎯 ' + esc(sanIt(mv.san)) + ' <span class="cls-' + esc(cls.key) + '">' +
        esc(cls.symbol || CLS_ICON[cls.key] || '') + ' ' + esc(cls.label) + '</span></div>' +
        '<p class="small muted">Eval dopo la tua mossa: <strong>' + evalText(cpAfter, mateAfter) +
        '</strong> · probabilità persa: ' + Math.round(loss) + '%' +
        (isBest ? ' · è la mossa migliore del motore ✓'
          : loss <= 1 ? ' · pari alla migliore del motore ✓'
          : a.bestUci ? ' · migliore era <strong>' + esc(sanOfUci(a.fenBefore, a.bestUci)) +
            '</strong> (' + evalText(a.cpBefore, a.mateBest) + ')' : '') +
        ' · in partita fu giocata ' + esc(sanIt(a.san)) + '.</p>' +
        '<button class="btn primary" id="an-try-back">Torna alla revisione</button> ' +
        '<button class="btn" id="an-try-again">Prova un’altra mossa</button>';
      $('#an-try-back', view).onclick = function () { showPly(reviewPly); };
      $('#an-try-again', view).onclick = function () { startTry(); };
    };
    if (probe && (probe.isCheckmate() || probe.isStalemate() || probe.isDraw())) {
      finishTry(probe.isCheckmate() ? (probe.turn() === 'w' ? -1500 : 1500) : 0, null);
      return Promise.resolve(true);
    }
    analyze(c.fen(), { movetime: 600, multipv: 1 }).then(function (r) {
      var line = r && r.lines && r.lines[0];
      if (!line || (line.cp == null && line.mate == null)) throw new Error('motore');
      finishTry(cpOfLine(line), line.mate != null ? line.mate : null);
    }).catch(function () {
      detail.innerHTML = '<div class="fb-title">Motore non disponibile</div>' +
        '<p>Non posso giudicare la mossa ora.</p>' +
        '<button class="btn primary" id="an-try-back">Torna alla revisione</button>';
      var b = $('#an-try-back', view);
      if (b) b.onclick = function () { showPly(reviewPly); };
    });
    return Promise.resolve(true);
  }
  function startTry() {
    var a = analyses[reviewPly];
    pvStep = 0; tryMode = true;
    board.movableColor = a.color;
    board.setPosition(tryChess(a.fenBefore), null);
    board.setArrows([]);
    setEvalBar(a.cpBefore, a.mateBest);
    $('#an-detail', view).innerHTML =
      '<div class="fb-title">🎯 Prova tu</div><p>Tocca a ' + esc(names[a.color]) +
      ' (' + (a.color === 'w' ? 'Bianco' : 'Nero') + '): fai una mossa sulla scacchiera. ' +
      'Il motore la giudica senza toccare la partita. In partita fu giocata ' +
      esc(sanIt(a.san)) + '.</p>' +
      '<button class="btn" id="an-try-cancel">Annulla</button>';
    $('#an-try-cancel', view).onclick = function () { showPly(reviewPly); };
  }
  var critEl = $('#an-critical', view);
  if (!criticalIdx.length) critEl.innerHTML = '<div class="feedback good">Nessun momento critico per ' + esc(names[side]) + ': partita solida, senza crolli.</div>';
  criticalIdx.forEach(function (i) {
    var a = analyses[i], cls = a.classification || {};
    var b = document.createElement('button'); b.className = 'critical-item'; b.type = 'button';
    b.innerHTML = '<strong>' + Math.floor(a.ply / 2 + 1) + (a.color === 'w' ? '. ' : '… ') + esc(sanIt(a.san)) + '</strong> ' +
      '<span class="cls-' + esc(cls.key || '') + '">' + esc(cls.symbol || '') + ' ' + esc(cls.label || '') + '</span>' +
      '<span class="muted small"> · −' + Math.round(a.wpLoss) + '% probabilità' +
      (a.bestUci ? ' · meglio ' + esc(sanOfUci(a.fenBefore, a.bestUci)) : '') + '</span>';
    b.onclick = function () { showPly(i); $('#an-board', view).scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    critEl.appendChild(b);
  });
  $$('#an-chart circle', view).forEach(function (c) {
    c.addEventListener('click', function () { showPly(Number(c.dataset.ply)); });
  });
  $('#an-prev', view).onclick = function () { showPly(reviewPly - 1); };
  $('#an-next', view).onclick = function () { showPly(reviewPly + 1); };
  $('#an-flip', view).onclick = function () { board.flip(); };
  $('#an-try', view).onclick = function () { startTry(); };
  $('#an-pv-next', view).onclick = function () { showPvStep(pvStep + 1); };
  $('#an-pv-prev', view).onclick = function () {
    if (pvStep <= 0) showPly(reviewPly); else showPvStep(pvStep - 1);
  };
  $('#an-retry', view).onclick = function () {
    var mine = criticalIdx.filter(function (i) { return analyses[i].color === side; });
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
          { side: side, names: names, eco: eco, ms: opts.ms, cached: opts.cached, gradedW: gradedW, gradedB: gradedB });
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
      '\n♔ ' + names.w + ': voto ' + Number(gradedW.grade).toFixed(1).replace('.', ',') +
      ', accuracy ' + Math.round(gradedW.accuracy) + '%, Elo stimato ' + eloTxt(gradedW) +
      '\n♚ ' + names.b + ': voto ' + Number(gradedB.grade).toFixed(1).replace('.', ',') +
      ', accuracy ' + Math.round(gradedB.accuracy) + '%, Elo stimato ' + eloTxt(gradedB) +
      '\n(Elo stimato da una sola partita, non ufficiale)';
    shareText('Pagella Scacchi Coach', text);
  };
  $('#an-reanalyze', view).onclick = function () {
    go('analisi', { game: game, reanalyze: true, setup: true, side: side });
  };
  $('#an-again', view).onclick = function () { go('gioca'); };
  $('#an-home', view).onclick = function () { go('oggi'); };
  showPly(reviewPly);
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
function screenProgressi(view) {
  var by = (state.puzzles && state.puzzles.byTheme) || {};
  var themes = Object.keys(by).filter(function (k) { return isObj(by[k]) && numOr(by[k].attempts, 0) >= 2; })
    .sort(function (a, b) { return numOr(by[b].attempts, 0) - numOr(by[a].attempts, 0); }).slice(0, 8);
  var games = (Array.isArray(state.games) ? state.games : []).filter(isObj).slice().reverse();
  var gradedGames = games.filter(function (g) { return isObj(g.grade) && typeof g.grade.grade === 'number' && isFinite(g.grade.grade); });
  var avgGrade = gradedGames.length ? (gradedGames.reduce(function (s, g) { return s + g.grade.grade; }, 0) / gradedGames.length) : null;
  view.innerHTML = header('Progressi', weaknessText()) +
    '<div class="grid3"><div class="card center" style="margin:0"><div class="stat-num">' + Math.round(state.profile.puzzleRating || 1300) + '</div><div class="muted small">Rating puzzle</div></div>' +
    '<div class="card center" style="margin:0"><div class="stat-num">' + (avgGrade != null ? avgGrade.toFixed(1).replace('.', ',') : '—') + '</div><div class="muted small">Voto medio</div></div>' +
    '<div class="card center" style="margin:0"><div class="stat-num">' + (state.profile.streak || 0) + '</div><div class="muted small">Giorni di serie</div></div></div>' +
    (themes.length ? '<h2>Precisione per tema</h2><div class="card">' + themes.map(function (t) {
      var acc = Math.round(numOr(by[t].solved, 0) / Math.max(1, numOr(by[t].attempts, 0)) * 100);
      return '<div class="bar-row"><span>' + esc(themeName(t)) + '</span><span class="bar-track"><i style="width:' + acc + '%"></i></span><span>' + acc + '%</span></div>';
    }).join('') + '</div>' : '') +
    '<h2>Partite salvate</h2><div id="pg-games"></div>' +
    '<h2>Impostazioni</h2><div class="card" id="pg-settings"></div>' +
    '<h2>Dati: import / export</h2><div class="card">' +
    '<label class="field"><span>PGN o FEN (incolla qui)</span><textarea id="io-text" placeholder="Incolla un PGN per analizzarlo, o una FEN per studiare la posizione"></textarea></label>' +
    '<div class="grid2"><button class="btn" id="io-import-pgn">Importa PGN</button><button class="btn" id="io-import-fen">Studia FEN</button>' +
    '<button class="btn" id="io-export-pgn">Esporta partite (PGN)</button><button class="btn" id="io-export-backup">Esporta backup</button></div>' +
    '<label class="field"><span>Ripristina backup (file JSON)</span><input type="file" id="io-backup-file" accept=".json,application/json"></label>' +
    '<p class="small muted">Tutto resta sul telefono: nessun account, nessun server. Il backup è l’unico modo per non perdere i progressi se cambi telefono.</p></div>' +
    '<button class="list-item" id="pg-licenses"><span><span class="li-title">Licenze open source</span><br><span class="li-sub">Stockfish, chess.js, puzzle Lichess</span></span><span>›</span></button>';
  var gamesEl = $('#pg-games', view);
  if (!games.length) gamesEl.innerHTML = '<div class="feedback">Nessuna partita ancora: gioca la prima e ricevi la pagella.</div>';
  games.slice(0, 30).forEach(function (g) {
    var b = document.createElement('button'); b.className = 'list-item'; b.type = 'button';
    b.innerHTML = '<span><span class="li-title">' + esc(g.result || '—') + ' · ' + (typeof g.level === 'number' ? 'livello ' + g.level : 'importata') + '</span><br>' +
      '<span class="li-sub">' + fmtDate(g.date) + ' · ' + (g.playerColor === 'b' ? 'Nero' : 'Bianco') + ' · ' + esc(g.mode || '') + ' · ' + gameMovesUci(g).length + ' semimosse</span></span>' +
      '<span>' + (isObj(g.grade) && typeof g.grade.grade === 'number' ? '<strong>' + Number(g.grade.grade).toFixed(1).replace('.', ',') + '</strong>' : '<span class="muted">analizza ›</span>') + '</span>';
    b.onclick = function () { go('analisi', { game: g }); };
    gamesEl.appendChild(b);
  });
  renderSettings($('#pg-settings', view));
  $('#io-export-pgn', view).onclick = function () {
    var pgn = (Array.isArray(state.games) ? state.games : []).filter(isObj).map(function (g) { return pgnOfGame(g); }).filter(Boolean).join('\n\n');
    if (!pgn) { toast('Nessuna partita da esportare.'); return; }
    $('#io-text', view).value = pgn; download('scacchi-coach-partite.pgn', pgn);
  };
  $('#io-export-backup', view).onclick = function () {
    var json;
    try { json = CC.store && CC.store.exportBackup ? CC.store.exportBackup(state) : JSON.stringify(state, null, 2); }
    catch (e) { json = JSON.stringify(state, null, 2); }
    $('#io-text', view).value = json; download('scacchi-coach-backup.json', json, 'application/json');
  };
  $('#io-import-pgn', view).onclick = function () {
    var text = $('#io-text', view).value.trim();
    if (!text) { toast('Incolla prima un PGN.'); return; }
    if (text.length > 300 * 1024) { toast('PGN troppo grande (oltre 300 KB): import rifiutato.'); return; }
    /* Cap per partita (600 semimosse), non sul totale: un file con tante
       partite piccole è legittimo. Totale comunque limitato. */
    var chunks = splitPgnGames(text);
    if (!chunks.length) chunks = [text];
    var imported = [], skipped = 0, duplicates = 0, invalid = 0, totalPlies = 0;
    chunks.forEach(function (chunk, chunkIdx) {
      if (chunkIdx >= 200 || totalPlies > 20000) { skipped++; return; }
      var headers = {};
      chunk.split(/\n/).forEach(function (line) {
        var m = line.match(/^\[(\w+)\s+"([^"]*)"\]\s*$/);
        if (m) headers[m[1]] = m[2];
      });
      var c = newChess();
      try { loadPgnSmart(c, chunk); } catch (e) { invalid++; return; }
      var hist = c.history({ verbose: true });
      if (!hist.length || hist.length > 600 || totalPlies + hist.length > 20000) { skipped++; return; }
      totalPlies += hist.length;
      var startFen = null;
      if (headers.FEN && tryChess(headers.FEN) && headers.FEN !== START_FEN) startFen = headers.FEN;
      else if (hist[0] && hist[0].before !== START_FEN) startFen = hist[0].before;
      var movesUci = hist.map(moveUci);
      var isDup = (state.games || []).some(function (g) {
        /* anche partite solo-PGN: mosse ricostruite dal loro PGN */
        return isObj(g) && gameMovesUci(g).join(' ') === movesUci.join(' ') &&
          (startFenOf(g) || null) === (startFen || null);
      });
      if (isDup) { duplicates++; return; }
      var result = derivePgnResult(c, chunk, headers);
      var g = { id: uid(), date: now(), playerColor: 'w', level: 'importata', mode: 'importata',
        result: result, startFen: startFen, fromFenStart: startFen, pgn: chunk, movesUci: movesUci, grade: null, opening: null };
      g.pgn = pgnOfGame(g);
      if (CC.store && CC.store.addGame) { try { CC.store.addGame(state, g); } catch (e) { state.games.push(g); } }
      else state.games.push(g);
      imported.push(g);
    });
    if (!imported.length) {
      toast(duplicates ? 'Partita già presente: nessun duplicato importato.'
        : invalid ? 'PGN non valido: controlla il testo.'
        : 'Nessuna partita importabile (vuota o oltre 600 semimosse).');
      return;
    }
    save(true);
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
    var file = e.target.files && e.target.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { toast('Backup troppo grande (oltre 3 MB): ripristino rifiutato.'); e.target.value = ''; return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        if (String(reader.result).length > 3 * 1024 * 1024) { toast('Backup troppo grande (oltre 3 MB): ripristino rifiutato.'); return; }
        var imported = CC.store && CC.store.importBackup ? CC.store.importBackup(String(reader.result)) : mergeState(JSON.parse(String(reader.result)));
        confirmModal('Ripristinare il backup?', 'I dati attuali verranno sostituiti da quelli del file.', 'Ripristina').then(function (ok) {
          if (ok) { state = mergeState(imported); save(true); applyTheme(); toast('Backup ripristinato ✓'); go('oggi'); }
        });
      } catch (err) { toast('Backup non valido: ' + (err.message || err)); }
    };
    reader.readAsText(file);
  };
  $('#pg-licenses', view).onclick = function () { go('licenze'); };
}
function renderSettings(el) {
  var s = settings();
  function switchRow(key, label, sub) {
    return '<div class="switch-row"><span><strong>' + label + '</strong>' + (sub ? '<br><span class="muted small">' + sub + '</span>' : '') + '</span>' +
      '<label class="switch"><input type="checkbox" data-set="' + key + '"' + (s[key] ? ' checked' : '') + '><i></i></label></div>';
  }
  el.innerHTML =
    '<label class="field"><span>Tema app</span><select id="set-theme">' +
    [['auto', 'Automatico'], ['scuro', 'Scuro'], ['chiaro', 'Chiaro']].map(function (o) { return '<option value="' + o[0] + '"' + (s.theme === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
    '<label class="field"><span>Tema scacchiera</span><select id="set-board">' +
    [['verde', 'Verde torneo'], ['legno', 'Legno classico'], ['blu', 'Blu-grigio'], ['contrasto', 'Alto contrasto']].map(function (o) { return '<option value="' + o[0] + '"' + (s.boardTheme === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
    switchRow('sound', 'Suoni') + switchRow('vibrate', 'Vibrazione') + switchRow('coords', 'Coordinate sulla scacchiera') +
    switchRow('autoQueen', 'Promuovi sempre a donna', 'Disattivato impari anche le sottopromozioni') +
    switchRow('antiBlunder', 'Avviso anti-blunder', 'Solo in modalità allenamento') +
    '<button class="btn danger block" id="set-reset" style="margin-top:14px">Azzera tutti i dati</button>';
  $('#set-theme', el).onchange = function (e) { s.theme = e.target.value; save(); applyTheme(); };
  $('#set-board', el).onchange = function (e) { s.boardTheme = e.target.value; save(); toast('Tema scacchiera aggiornato.'); };
  $$('[data-set]', el).forEach(function (input) {
    input.onchange = function () { s[input.dataset.set] = input.checked; save(); };
  });
  $('#set-reset', el).onclick = function () {
    confirmModal('Azzerare tutto?', 'Partite, progressi ed errori verranno cancellati dal telefono. Esporta prima un backup se vuoi conservarli.', 'Azzera').then(function (ok) {
      if (ok) { state = fallbackDefault(); save(true); applyTheme(); go('oggi'); }
    });
  };
}
function screenPosizione(view, arg) {
  var fen = arg && arg.fen;
  var chess = tryChess(fen);
  if (!chess) { view.innerHTML = '<div class="feedback bad">Posizione non valida.</div>'; return; }
  view.innerHTML = backBtn('progressi', 'Progressi') + header('Studio posizione', 'Tocca a ' + (chess.turn() === 'w' ? 'Bianco' : 'Nero') + '. Puoi muovere entrambi i colori o chiedere al motore.') +
    '<div class="board-wrap"><div id="pos-board"></div></div>' +
    '<div id="pos-msg" class="feedback">FEN: <span class="small">' + esc(chess.fen()) + '</span></div>' +
    '<div class="controls"><button class="btn primary" id="pos-analyze">Analizza</button><button class="btn" id="pos-undo">↩ Indietro</button>' +
    '<button class="btn" id="pos-flip">⇅ Capovolgi</button><button class="btn" id="pos-play">Gioca da qui</button></div>';
  bindBack(view);
  var ct = compToken(view);
  var board = new Board($('#pos-board', view), {
    chess: chess, orientation: chess.turn(), movableColor: null, interactive: true,
    onMove: function (from, to, promo) {
      var clone = tryChess(chess.fen()); var mv;
      try { mv = applyUci(clone, from + to + (promo || '')); } catch (e) { return Promise.resolve(false); }
      applyUci(chess, from + to + (promo || ''));
      board.setPosition(chess, mv); board.setArrows([]);
      $('#pos-msg', view).innerHTML = 'Ultima mossa: <strong>' + esc(sanIt(mv.san)) + '</strong> · FEN: <span class="small">' + esc(chess.fen()) + '</span>';
      return Promise.resolve(true);
    }
  });
  onCleanup(function () { board.destroy(); });
  $('#pos-analyze', view).onclick = function () {
    if (!engineReady()) { toast('Motore non disponibile.'); return; }
    var msg = $('#pos-msg', view); msg.innerHTML = '<span class="spin"></span> Analizzo…';
    var fenNow = chess.fen();
    analyze(fenNow, { movetime: 1200, multipv: 3 }).then(function (r) {
      if (!ct.alive()) return;
      var lines = (r.lines || []).map(function (l, i) {
        var pvSan = [], c = tryChess(fenNow);
        try { (l.pv || []).slice(0, 6).forEach(function (u) { pvSan.push(sanIt(applyUci(c, u).san)); }); } catch (e) {}
        var evalTxt = l.mate != null ? ('matto in ' + Math.abs(l.mate) + (l.mate > 0 ? ' per il Bianco' : ' per il Nero')) : ((l.cp >= 0 ? '+' : '') + (l.cp / 100).toFixed(2));
        return '<p><strong>' + (i + 1) + '. ' + esc(pvSan[0] || '') + '</strong> <span class="muted">(' + evalTxt + ')</span><br><span class="small muted">' + esc(pvSan.join(' ')) + '</span></p>';
      }).join('');
      msg.innerHTML = '<div class="fb-title">Linee del motore</div>' + (lines || 'Nessuna linea disponibile.');
      if (r.bestmove) board.setArrows([{ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4) }]);
    }).catch(function () { if (ct.alive()) msg.textContent = 'Analisi non riuscita.'; });
  };
  $('#pos-undo', view).onclick = function () { chess.undo(); board.setPosition(chess, null); board.setArrows([]); };
  $('#pos-flip', view).onclick = function () { board.flip(); };
  $('#pos-play', view).onclick = function () {
    var game = { id: uid(), playerColor: chess.turn(), level: clamp(Math.round(numOr(settings().level, 1300)), 600, 2800), mode: 'allenamento', tc: 'nessuno',
      fen: chess.fen(), startFen: chess.fen(), pgn: '', movesUci: [], clocks: null, hintsUsed: 0, startedAt: now(), orientation: chess.turn(), fromFenStart: chess.fen() };
    state.currentGame = game; save(true);
    go('gioca', { fromFen: game });
  };
}
function screenLicenze(view) {
  view.innerHTML = backBtn('progressi', 'Progressi') + header('Licenze open source', 'Scacchi Coach usa componenti liberi: ecco quali e con quali licenze.') +
    '<div class="card"><h3 style="margin-top:0">Stockfish</h3><p>Motore scacchistico, licenza <strong>GPLv3</strong>. Il codice sorgente del motore è disponibile su stockfishchess.org e nel repository stockfish.js. Questa app lo usa senza modifiche, come componente separato.</p></div>' +
    '<div class="card"><h3 style="margin-top:0">chess.js</h3><p>Regole e generazione delle mosse legali, licenza <strong>BSD</strong> (2 clausole).</p></div>' +
    '<div class="card"><h3 style="margin-top:0">Puzzle Lichess</h3><p>Database di puzzle tattici rilasciato da Lichess con licenza <strong>CC0</strong> (dominio pubblico). Nomi delle aperture dal dataset lichess-org/chess-openings, anch’esso CC0.</p></div>' +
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
  amico: screenAmico
};
function moduleCheck() {
  var missing = [];
  if (!ChessCtor()) missing.push('regole scacchi (chess.js)');
  if (!CC.engine) missing.push('motore');
  if (!CC.coach) missing.push('coach');
  if (!CC.store) missing.push('salvataggio');
  if (!Array.isArray(CC.puzzles) || !CC.puzzles.length) missing.push('puzzle');
  if (!CC.content) missing.push('contenuti');
  var el = $('#module-warning');
  if (missing.length && el) {
    el.hidden = false;
    el.textContent = 'Attenzione: moduli non caricati (' + missing.join(', ') + '). Alcune funzioni saranno limitate, ma l’app resta utilizzabile.';
  }
}
function init() {
  loadState();
  applyTheme();
  if (window.matchMedia) {
    try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch (e) {}
  }
  $$('#bottomnav button').forEach(function (b) { b.onclick = function () { go(b.dataset.nav); }; });
  moduleCheck();
  var status = $('#engine-status');
  if (CC.engine && CC.engine.init) {
    /* Primo handshake fallito != fallback per sempre: il motore riprova
       alla prossima analisi; qui ritentiamo anche l'init e aggiorniamo
       l'etichetta, che altrimenti resterebbe "motore interno" stantia. */
    var tryEngineInit = function (attempt) {
      CC.engine.init().then(function (kind) {
        updateEngineLabel(kind);
        if (kind !== 'stockfish' && attempt < 3)
          setTimeout(function () { tryEngineInit(attempt + 1); }, 4000 * (attempt + 1));
      }).catch(function () {
        updateEngineLabel('fallback');
        if (attempt < 3) setTimeout(function () { tryEngineInit(attempt + 1); }, 4000 * (attempt + 1));
      });
    };
    tryEngineInit(0);
  } else if (status) status.textContent = 'motore interno';
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flushSave(); });
  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      if (!reg || !reg.addEventListener) return;
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && navigator.serviceWorker.controller)
            toast('Aggiornamento pronto: riapri l’app per usarlo. La partita in corso non viene interrotta.', 6000);
        });
      });
    }).catch(function () {
      toast('Modalità offline installata non attiva in questo browser: l’app funziona, ma serve connessione per ricaricarla.', 5000);
    });
  }
  window.addEventListener('hashchange', function () {
    var payload = friendHashPayload();
    if (payload && location.hash !== lastFriendHash) {
      lastFriendHash = location.hash;
      go('amico', { payload: payload });
    }
  });
  var friendPayload = friendHashPayload();
  if (friendPayload) {
    lastFriendHash = location.hash;
    go('amico', { payload: friendPayload });
  } else go('oggi');
  setTimeout(warnNotPersistent, 600);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
