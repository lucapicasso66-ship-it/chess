/* Scacchi Coach — js/engine.js
 * Wrapper Stockfish WASM (lite-single) in Web Worker + motore JS di riserva.
 * Contratto: vedi SPEC.md. cp/mate SEMPRE dal punto di vista del Bianco.
 * Nessuna dipendenza obbligatoria: ChessJS usato solo, se presente, per
 * validare la FEN; il fallback ha generazione mosse propria.
 */
(function (root) {
  'use strict';

  /* ================================================================
   * Costanti e utilita'
   * ================================================================ */
  var MATE = 100000;
  var INF = 1000000;
  var FILES = 'abcdefgh';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /* Probabilita' di vittoria (formula Lichess), cp dal lato di chi muove. */
  function winPct(cp) {
    if (!isNum(cp)) return 50;
    cp = clamp(cp, -1500, 1500);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  }

  function turnOfFen(fen) {
    var p = String(fen || '').trim().split(/\s+/);
    return p[1] === 'b' ? 'b' : 'w';
  }

  function chessCtor() {
    var c = root.ChessJS || (typeof ChessJS !== 'undefined' ? ChessJS : null);
    return c && c.Chess ? c.Chess : null;
  }

  /* ================================================================
   * MOTORE DI RISERVA (fallback JS)
   * Scacchiera 64 caselle, indice 0=a8 ... 63=h1.
   * Pezzi: segno = colore (+ bianco, - nero), valore assoluto:
   * 1 pedone, 2 cavallo, 3 alfiere, 4 torre, 5 donna, 6 re.
   * ================================================================ */
  var VAL = [0, 100, 320, 330, 500, 900, 20000];

  /* Tabelle posizionali (Michniewski), righe da traversa 8 a traversa 1,
   * dal punto di vista del Bianco. Per il Nero si specchia la riga. */
  var PST = {
    1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10,
        5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5,
        5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40,
        -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30,
        -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30,
        -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10,
        -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10,
        -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10,
        -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5,
        -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
        -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10,
        -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5,
        -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10,
        -20,-10,-10,-5,-5,-10,-10,-20],
    6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
        -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10,
        20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20]
  };
  var PST_KING_EG = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30,
    -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30,
    -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30,
    -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

  function pstVal(st, piece, sq) {
    var a = Math.abs(piece);
    var table = (a === 6 && st.kingEg) ? PST_KING_EG : PST[a];
    var idx = piece > 0 ? sq : ((7 - (sq >> 3)) << 3) | (sq & 7);
    return VAL[a] + table[idx];
  }

  function sqName(sq) { return FILES[sq & 7] + (8 - (sq >> 3)); }
  function moveUci(m) {
    var u = sqName(m.from) + sqName(m.to);
    if (m.promo) u += 'nbrq'[m.promo - 2];
    return u;
  }

  /* --- parsing FEN --- */
  function parseFen(fen) {
    if (typeof fen !== 'string') throw new Error('FEN non valida');
    var parts = fen.trim().split(/\s+/);
    if (parts.length < 2) throw new Error('FEN non valida');
    var rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('FEN non valida: servono 8 traverse');
    var board = new Int8Array(64);
    var code = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
    var kings = { w: 0, b: 0 };
    var counts = { w: [0,0,0,0,0,0,0], b: [0,0,0,0,0,0,0] };
    var bishopSq = [0, 0]; /* alfieri per colore di casa (parita' r+f) */
    for (var r = 0; r < 8; r++) {
      var f = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (ch >= '1' && ch <= '8') { f += ch.charCodeAt(0) - 48; continue; }
        var a = code[ch.toLowerCase()];
        if (!a || f > 7) throw new Error('FEN non valida: pezzo sconosciuto');
        if (a === 1 && (r === 0 || r === 7)) throw new Error('FEN non valida: pedone in prima/ultima traversa');
        var white = ch === ch.toUpperCase();
        board[r * 8 + f] = white ? a : -a;
        counts[white ? 'w' : 'b'][a]++;
        if (a === 3) bishopSq[(r + f) & 1]++;
        if (a === 6) kings[white ? 'w' : 'b']++;
        f++;
      }
      if (f !== 8) throw new Error('FEN non valida: traversa incompleta');
    }
    if (kings.w !== 1 || kings.b !== 1) throw new Error('FEN non valida: deve esserci un re per colore');
    if (parts[1] !== 'w' && parts[1] !== 'b') throw new Error('FEN non valida: turno');
    if (parts.length > 6) throw new Error('FEN non valida: troppi campi');
    /* FEN evidentemente illegali: rifiutate, non analizzate come se
       fossero posizioni vere. (Diritti di arrocco / en passant
       incoerenti vengono invece normalizzati sotto: sono il refuso
       piu' comune nelle FEN copiate a mano.) */
    ['w', 'b'].forEach(function (c) {
      var n = counts[c], total = n[1]+n[2]+n[3]+n[4]+n[5]+n[6];
      var excess = Math.max(0, n[5]-1) + Math.max(0, n[4]-2) +
                   Math.max(0, n[3]-2) + Math.max(0, n[2]-2);
      if (n[1] > 8 || total > 16 || excess > 8 - n[1]) {
        throw new Error('FEN non valida: materiale impossibile');
      }
    });
    var castling = 0;
    var cstr = parts[2] || '-';
    if (!/^(-|[KQkq]{1,4})$/.test(cstr) ||
        new Set(cstr.replace('-', '')).size !== cstr.replace('-', '').length) {
      throw new Error('FEN non valida: arrocco');
    }
    if (cstr.indexOf('K') >= 0) castling |= 1;
    if (cstr.indexOf('Q') >= 0) castling |= 2;
    if (cstr.indexOf('k') >= 0) castling |= 4;
    if (cstr.indexOf('q') >= 0) castling |= 8;
    /* Normalizzazione onesta: un diritto senza re/torre in casa non
       esiste, viene tolto invece di generare arrocchi fantasma. */
    if (board[60] !== 6) castling &= ~3;
    if (board[4] !== -6) castling &= ~12;
    if (board[63] !== 4) castling &= ~1;
    if (board[56] !== 4) castling &= ~2;
    if (board[7] !== -4) castling &= ~4;
    if (board[0] !== -4) castling &= ~8;
    var turn = parts[1] === 'w' ? 1 : -1;
    var ep = -1;
    if (parts[3] && parts[3] !== '-') {
      if (!/^[a-h][36]$/.test(parts[3])) throw new Error('FEN non valida: en passant');
      var ef = FILES.indexOf(parts[3][0]);
      var er = 8 - parseInt(parts[3][1], 10);
      ep = er * 8 + ef;
      /* Coerenza en passant: traversa giusta per il turno, pedone
         avversario appena avanzato presente, case libere. Se non
         torna, la casa viene ignorata (normalizzazione). */
      var pawnSq = ep + (turn > 0 ? 8 : -8);
      var originSq = ep + (turn > 0 ? -8 : 8);
      var epOk = (turn > 0 ? er === 2 : er === 5) && !board[ep] &&
        board[pawnSq] === -turn && !board[originSq];
      if (!epOk) ep = -1;
    }
    if (parts[4] != null && !/^\d+$/.test(parts[4])) {
      throw new Error('FEN non valida: contatore semimosse');
    }
    if (parts[5] != null && !/^[1-9]\d*$/.test(parts[5])) {
      throw new Error('FEN non valida: numero mossa');
    }
    var half = parts[4] != null ? parseInt(parts[4], 10) : 0;
    var st = {
      board: board,
      turn: turn,
      castling: castling,
      ep: ep,
      half: half,
      /* Conteggi per tipo (entrambi i colori) + alfieri per colore di
         casa: aggiornati da make/unmake, danno il materiale
         insufficiente in O(1) a ogni nodo senza scandire 64 case. */
      mat: [0, counts.w[1] + counts.b[1], counts.w[2] + counts.b[2],
            counts.w[3] + counts.b[3], counts.w[4] + counts.b[4],
            counts.w[5] + counts.b[5], 2],
      bishopSq: bishopSq,
      score: 0,       /* valutazione dal punto di vista del Bianco */
      kingEg: false
    };
    var wk = kingSq(st, 1), bk = kingSq(st, -1);
    if (Math.abs((wk >> 3) - (bk >> 3)) <= 1 &&
        Math.abs((wk & 7) - (bk & 7)) <= 1) {
      throw new Error('FEN non valida: re adiacenti');
    }
    /* Chi non deve muovere non puo' essere sotto scacco: significherebbe
       che la mossa precedente ha lasciato il proprio re in presa. */
    if (isAttacked(st, kingSq(st, -turn), turn)) {
      throw new Error('FEN non valida: re avversario sotto scacco');
    }
    return st;
  }

  function materialInfo(st) {
    var nonPawn = 0, pieces = 0, queens = 0;
    var bishops = 0, knights = 0, bishopColors = 0; /* bitmask colori case */
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (!p) continue;
      pieces++;
      var a = Math.abs(p);
      if (a === 2) { knights++; nonPawn += VAL[a]; }
      else if (a === 3) {
        bishops++; nonPawn += VAL[a];
        bishopColors |= 1 << (((sq >> 3) + (sq & 7)) & 1);
      }
      else if (a === 4) nonPawn += VAL[a];
      else if (a === 5) { queens++; nonPawn += VAL[a]; }
    }
    /* Materiale insufficiente: stessa logica di chess.js
       isInsufficientMaterial() — R vs R; R+A vs R; R+C vs R; soli
       alfieri (qualsiasi numero, anche su entrambi i lati) tutti su
       case dello stesso colore. NON patta: C vs C, C vs A, 2C vs R,
       alfieri su colori opposti (il matto resta possibile). */
    var insufficient =
      pieces === 2 ||
      (pieces === 3 && (bishops === 1 || knights === 1)) ||
      (pieces === bishops + 2 && bishopColors !== 3);
    return { nonPawn: nonPawn, pieces: pieces, queens: queens,
             insufficient: insufficient };
  }

  /* Materiale insufficiente O(1) dai conteggi incrementali: stessa
     logica di materialInfo (niente pedoni/torri/donne; R vs R, R+pezzo
     minore vs R, soli alfieri su case dello stesso colore). */
  function insufficientNow(st) {
    if (!st.mat) return materialInfo(st).insufficient;
    var mat = st.mat;
    if (mat[1] || mat[4] || mat[5]) return false;
    if (2 + mat[2] + mat[3] <= 3) return true;
    return mat[2] === 0 && !(st.bishopSq[0] && st.bishopSq[1]);
  }

  function computeScore(st) {
    var s = 0;
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (p) s += (p > 0 ? 1 : -1) * pstVal(st, p, sq);
    }
    st.score = s;
    return s;
  }

  /* --- attacchi --- */
  var KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  var KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  var BISHOP_D = [[-1,-1],[-1,1],[1,-1],[1,1]];
  var ROOK_D = [[-1,0],[1,0],[0,-1],[0,1]];

  function isAttacked(st, sq, by) {
    var b = st.board, r = sq >> 3, f = sq & 7, i, nr, nf, p;
    /* pedoni: un pedone bianco attacca verso riga-1, quindi sta a riga+1 */
    var pr = by > 0 ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) {
      if (f > 0 && b[pr * 8 + f - 1] === by * 1) return true;
      if (f < 7 && b[pr * 8 + f + 1] === by * 1) return true;
    }
    for (i = 0; i < 8; i++) {
      nr = r + KNIGHT_D[i][0]; nf = f + KNIGHT_D[i][1];
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8 && b[nr * 8 + nf] === by * 2) return true;
      nr = r + KING_D[i][0]; nf = f + KING_D[i][1];
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8 && b[nr * 8 + nf] === by * 6) return true;
    }
    var dirs, d;
    dirs = BISHOP_D;
    for (d = 0; d < 4; d++) {
      nr = r; nf = f;
      while (true) {
        nr += dirs[d][0]; nf += dirs[d][1];
        if (nr < 0 || nr > 7 || nf < 0 || nf > 7) break;
        p = b[nr * 8 + nf];
        if (p) { if (p === by * 3 || p === by * 5) return true; break; }
      }
    }
    dirs = ROOK_D;
    for (d = 0; d < 4; d++) {
      nr = r; nf = f;
      while (true) {
        nr += dirs[d][0]; nf += dirs[d][1];
        if (nr < 0 || nr > 7 || nf < 0 || nf > 7) break;
        p = b[nr * 8 + nf];
        if (p) { if (p === by * 4 || p === by * 5) return true; break; }
      }
    }
    return false;
  }

  function kingSq(st, color) {
    for (var sq = 0; sq < 64; sq++) if (st.board[sq] === color * 6) return sq;
    return -1;
  }
  function inCheck(st, color) { return isAttacked(st, kingSq(st, color), -color); }

  /* --- generazione mosse pseudo-legali --- */
  function genPseudo(st) {
    var b = st.board, turn = st.turn, moves = [];
    function push(from, to, promo, captured, flags) {
      moves.push({ from: from, to: to, promo: promo || 0,
                   captured: captured || 0, flags: flags || 0 });
    }
    for (var sq = 0; sq < 64; sq++) {
      var p = b[sq];
      if (!p || (p > 0) !== (turn > 0)) continue;
      var a = Math.abs(p), r = sq >> 3, f = sq & 7, i, nr, nf, to, q;
      if (a === 1) {
        var dir = turn > 0 ? -1 : 1;
        var startRow = turn > 0 ? 6 : 1;
        var promoRow = turn > 0 ? 0 : 7;
        nr = r + dir;
        if (nr >= 0 && nr < 8 && !b[nr * 8 + f]) {
          to = nr * 8 + f;
          if (nr === promoRow) { for (i = 2; i <= 5; i++) push(sq, to, i, 0, 0); }
          else {
            push(sq, to, 0, 0, 0);
            if (r === startRow && !b[(r + 2 * dir) * 8 + f]) {
              push(sq, (r + 2 * dir) * 8 + f, 0, 0, 1); /* flag 1: doppio passo */
            }
          }
        }
        for (i = -1; i <= 1; i += 2) {
          nf = f + i; nr = r + dir;
          if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
          to = nr * 8 + nf; q = b[to];
          if (q && (q > 0) !== (turn > 0)) {
            if (nr === promoRow) { for (var pr2 = 2; pr2 <= 5; pr2++) push(sq, to, pr2, Math.abs(q), 0); }
            else push(sq, to, 0, Math.abs(q), 0);
          } else if (!q && to === st.ep) {
            push(sq, to, 0, 1, 2); /* flag 2: en passant */
          }
        }
      } else if (a === 2 || a === 6) {
        var offs = a === 2 ? KNIGHT_D : KING_D;
        for (i = 0; i < 8; i++) {
          nr = r + offs[i][0]; nf = f + offs[i][1];
          if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
          to = nr * 8 + nf; q = b[to];
          if (!q) push(sq, to, 0, 0, 0);
          else if ((q > 0) !== (turn > 0)) push(sq, to, 0, Math.abs(q), 0);
        }
        if (a === 6) genCastling(st, sq, push);
      } else {
        var dirs = a === 3 ? BISHOP_D : (a === 4 ? ROOK_D : KING_D);
        for (var d = 0; d < dirs.length; d++) {
          nr = r; nf = f;
          while (true) {
            nr += dirs[d][0]; nf += dirs[d][1];
            if (nr < 0 || nr > 7 || nf < 0 || nf > 7) break;
            to = nr * 8 + nf; q = b[to];
            if (!q) push(sq, to, 0, 0, 0);
            else {
              if ((q > 0) !== (turn > 0)) push(sq, to, 0, Math.abs(q), 0);
              break;
            }
          }
        }
      }
    }
    return moves;
  }

  function genCastling(st, ksq, push) {
    var b = st.board, turn = st.turn;
    var home = turn > 0 ? 60 : 4; /* e1 / e8 */
    if (ksq !== home) return;
    var enemy = -turn;
    var kSide = turn > 0 ? 1 : 4, qSide = turn > 0 ? 2 : 8;
    if ((st.castling & kSide) && b[home + 3] === turn * 4 &&
        !b[home + 1] && !b[home + 2] &&
        !isAttacked(st, home, enemy) && !isAttacked(st, home + 1, enemy) &&
        !isAttacked(st, home + 2, enemy)) {
      push(home, home + 2, 0, 0, 4); /* flag 4: arrocco */
    }
    if ((st.castling & qSide) && b[home - 4] === turn * 4 &&
        !b[home - 1] && !b[home - 2] && !b[home - 3] &&
        !isAttacked(st, home, enemy) && !isAttacked(st, home - 1, enemy) &&
        !isAttacked(st, home - 2, enemy)) {
      push(home, home - 2, 0, 0, 4);
    }
  }

  /* --- make / unmake con punteggio incrementale --- */
  function makeMove(st, m) {
    var b = st.board, turn = st.turn;
    var piece = b[m.from];
    var capSq = (m.flags & 2) ? m.to + (turn > 0 ? 8 : -8) : m.to;
    var capturedPiece = b[capSq];
    var undo = { capturedPiece: capturedPiece, capSq: capSq,
                 castling: st.castling, ep: st.ep, half: st.half, score: st.score };
    var delta = 0;
    delta -= turn * pstVal(st, piece, m.from);
    var placed = m.promo ? turn * m.promo : piece;
    delta += turn * pstVal(st, placed, m.to);
    if (capturedPiece) delta += turn * pstVal(st, capturedPiece, capSq);
    /* pstVal(captured) e' positivo per il colore catturato: rimuoverlo
       dalla valutazione del Bianco equivale a +turn*valore. */
    b[m.from] = 0;
    if (capturedPiece) b[capSq] = 0;
    b[m.to] = placed;
    if (st.mat) {
      if (capturedPiece) {
        st.mat[Math.abs(capturedPiece)]--;
        if (Math.abs(capturedPiece) === 3)
          st.bishopSq[((capSq >> 3) + (capSq & 7)) & 1]--;
      }
      if (m.promo) {
        st.mat[1]--; st.mat[m.promo]++;
        if (m.promo === 3)
          st.bishopSq[((m.to >> 3) + (m.to & 7)) & 1]++;
      } else if (Math.abs(piece) === 3) {
        st.bishopSq[((m.from >> 3) + (m.from & 7)) & 1]--;
        st.bishopSq[((m.to >> 3) + (m.to & 7)) & 1]++;
      }
    }
    if (m.flags & 4) { /* arrocco: muovi anche la torre */
      var rookFrom, rookTo;
      if (m.to > m.from) { rookFrom = m.from + 3; rookTo = m.from + 1; }
      else { rookFrom = m.from - 4; rookTo = m.from - 1; }
      var rook = b[rookFrom];
      delta -= turn * pstVal(st, rook, rookFrom);
      delta += turn * pstVal(st, rook, rookTo);
      b[rookFrom] = 0; b[rookTo] = rook;
      undo.rookFrom = rookFrom; undo.rookTo = rookTo;
    }
    st.score += delta;
    /* diritti di arrocco */
    if (Math.abs(piece) === 6) st.castling &= turn > 0 ? ~3 : ~12;
    if (m.from === 63 || m.to === 63) st.castling &= ~1;
    if (m.from === 56 || m.to === 56) st.castling &= ~2;
    if (m.from === 7 || m.to === 7) st.castling &= ~4;
    if (m.from === 0 || m.to === 0) st.castling &= ~8;
    st.ep = (m.flags & 1) ? (m.from + m.to) / 2 : -1;
    st.half = (Math.abs(piece) === 1 || capturedPiece) ? 0 : st.half + 1;
    st.turn = -turn;
    return undo;
  }

  function unmakeMove(st, m, undo) {
    var b = st.board;
    st.turn = -st.turn;
    var turn = st.turn;
    var placed = b[m.to];
    if (st.mat) {
      if (m.promo) {
        st.mat[m.promo]--; st.mat[1]++;
        if (m.promo === 3)
          st.bishopSq[((m.to >> 3) + (m.to & 7)) & 1]--;
      } else if (Math.abs(placed) === 3) {
        st.bishopSq[((m.to >> 3) + (m.to & 7)) & 1]--;
        st.bishopSq[((m.from >> 3) + (m.from & 7)) & 1]++;
      }
      if (undo.capturedPiece) {
        st.mat[Math.abs(undo.capturedPiece)]++;
        if (Math.abs(undo.capturedPiece) === 3)
          st.bishopSq[((undo.capSq >> 3) + (undo.capSq & 7)) & 1]++;
      }
    }
    b[m.from] = m.promo ? turn * 1 : placed;
    b[m.to] = 0;
    if (undo.capturedPiece) b[undo.capSq] = undo.capturedPiece;
    if (m.flags & 4) {
      b[undo.rookFrom] = b[undo.rookTo];
      b[undo.rookTo] = 0;
    }
    st.castling = undo.castling;
    st.ep = undo.ep;
    st.half = undo.half;
    st.score = undo.score;
  }

  /* Pezzi inchiodati sul re: mappa casella -> {dr,df,dist} dove dist e'
   * la distanza del pezzo attaccante dal re. Una mossa del pezzo
   * inchiodato e' legale solo se resta sul segmento re-attaccante. */
  function computePins(st, ksq, turn) {
    var b = st.board, pins = {}, kr = ksq >> 3, kf = ksq & 7;
    for (var d = 0; d < 8; d++) {
      var dr = KING_D[d][0], df = KING_D[d][1];
      var diag = dr !== 0 && df !== 0;
      var candSq = -1, r = kr, f = kf, dist = 0;
      while (true) {
        r += dr; f += df; dist++;
        if (r < 0 || r > 7 || f < 0 || f > 7) break;
        var p = b[r * 8 + f];
        if (!p) continue;
        if (candSq < 0) {
          if ((p > 0) === (turn > 0)) { candSq = r * 8 + f; continue; }
          break; /* primo pezzo nemico: nessuna inchiodatura */
        }
        if ((p > 0) !== (turn > 0)) {
          var a = Math.abs(p);
          if (a === 5 || (diag && a === 3) || (!diag && a === 4)) {
            pins[candSq] = { dr: dr, df: df, dist: dist };
          }
        }
        break;
      }
    }
    return pins;
  }

  function legalMoves(st, filterFn) {
    var pseudo = genPseudo(st), out = [], turn = st.turn;
    if (filterFn) pseudo = pseudo.filter(filterFn);
    var ksq = kingSq(st, turn);
    var checked = isAttacked(st, ksq, -turn);
    var pins = checked ? null : computePins(st, ksq, turn);
    for (var i = 0; i < pseudo.length; i++) {
      var m = pseudo[i];
      if (!checked && m.from !== ksq && !(m.flags & 2) && !pins[m.from]) {
        out.push(m); /* chiaramente legale */
        continue;
      }
      if (!checked && pins[m.from] && m.from !== ksq && !(m.flags & 2)) {
        var pin = pins[m.from];
        var dr = (m.to >> 3) - (ksq >> 3), df = (m.to & 7) - (ksq & 7);
        var k = pin.dr !== 0 ? dr / pin.dr : df / pin.df;
        if (k >= 1 && k <= pin.dist && dr === k * pin.dr && df === k * pin.df) {
          out.push(m);
        }
        continue;
      }
      var undo = makeMove(st, m);
      if (!isAttacked(st, kingSq(st, turn), -turn)) out.push(m);
      unmakeMove(st, m, undo);
    }
    return out;
  }

  function orderMoves(st, moves) {
    var b = st.board;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], s = 0;
      if (m.captured) s += 10000 + VAL[m.captured] * 10 - VAL[Math.abs(b[m.from])] / 10;
      if (m.promo) s += 9000 + VAL[m.promo];
      m._ord = s;
    }
    moves.sort(function (x, y) { return y._ord - x._ord; });
    return moves;
  }

  /* --- ricerca negamax alpha-beta + quiescence ---
   * Budget nodi/tempo: posizioni assurde (es. 30 donne da FEN libera)
   * fanno esplodere la quiescence sulle catture. Oltre il budget la
   * ricerca ritorna subito la valutazione statica (approssimata):
   * la radice ha sempre una bestmove legale e il thread non si
   * blocca mai oltre ~1,5 s. Il flag e' "sticky" per la singola
   * analisi, cosi' anche lo svolgimento dei loop ai livelli
   * superiori resta istantaneo. */
  var searchBudget = null; /* {deadline, nodes, maxNodes, exhausted} */

  function budgetExhausted() {
    var b = searchBudget;
    if (!b) return false;
    if (b.exhausted) return true;
    b.nodes++;
    if (b.nodes >= b.maxNodes) { b.exhausted = true; return true; }
    if ((b.nodes & 2047) === 0 && Date.now() >= b.deadline) {
      b.exhausted = true;
      return true;
    }
    return false;
  }

  function qsearch(st, alpha, beta, ply) {
    /* Materiale insufficiente raggiunto in ricerca (es. Bxd5 che
       lascia A vs R): patta subito, mai il valore statico del pezzo
       rimasto. Il matto e' impossibile con questo materiale. */
    if (insufficientNow(st)) return { score: 0, pv: [] };
    if (budgetExhausted()) return { score: st.turn * st.score, pv: [] };
    var turn = st.turn;
    var checked = inCheck(st, turn);
    /* Il matto gia' dato prevale sulla regola delle 50 mosse: prima
       si verifica il terminale, poi il contatore. */
    if (checked && !legalMoves(st).length) {
      return { score: -MATE + ply, pv: [] };
    }
    if (st.half >= 100) return { score: 0, pv: [] };
    var standPat = turn * st.score;
    var best = -INF, bestPv = [];
    if (!checked) {
      if (ply >= 24) return { score: standPat, pv: [] };
      best = standPat;
      if (standPat >= beta) return { score: standPat, pv: [] };
      if (standPat > alpha) alpha = standPat;
    }
    var moves = checked
      ? legalMoves(st)
      : legalMoves(st, function (m) { return m.captured || m.promo === 5; });
    if (!moves.length) {
      if (checked) return { score: -MATE + ply, pv: [] };
      /* nessuna cattura: potrebbe essere stallo */
      if (!legalMoves(st).length) return { score: 0, pv: [] };
      return { score: standPat, pv: [] };
    }
    orderMoves(st, moves);
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      /* delta pruning: cattura che non puo' risalire fino ad alpha */
      if (!checked && m.captured && m.promo !== 5 &&
          standPat + VAL[m.captured] + 200 <= alpha) continue;
      var undo = makeMove(st, m);
      var child = qsearch(st, -beta, -alpha, ply + 1);
      unmakeMove(st, m, undo);
      var score = -child.score;
      if (score > best) { best = score; bestPv = [moveUci(m)].concat(child.pv); }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return { score: best, pv: bestPv };
  }

  function search(st, depth, alpha, beta, ply) {
    if (insufficientNow(st)) return { score: 0, pv: [] };
    if (budgetExhausted()) return { score: st.turn * st.score, pv: [] };
    if (depth <= 0) return qsearch(st, alpha, beta, ply);
    var moves = legalMoves(st);
    if (!moves.length) {
      return { score: inCheck(st, st.turn) ? -MATE + ply : 0, pv: [] };
    }
    if (st.half >= 100) return { score: 0, pv: [] };
    orderMoves(st, moves);
    var best = -INF, bestPv = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var undo = makeMove(st, m);
      var child = search(st, depth - 1, -beta, -alpha, ply + 1);
      unmakeMove(st, m, undo);
      var score = -child.score;
      if (score > best) { best = score; bestPv = [moveUci(m)].concat(child.pv); }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return { score: best, pv: bestPv };
  }

  function scoreToLine(score, pv, depth, turn, multipv) {
    /* score: dal lato di chi muove alla radice. Conversione a Bianco. */
    var cp = null, mate = null;
    if (Math.abs(score) > MATE - 1000) {
      var moves;
      if (score > 0) moves = Math.ceil((MATE - score) / 2);
      else moves = -Math.ceil((MATE + score) / 2);
      mate = turn > 0 ? moves : -moves;
    } else {
      cp = Math.round(turn > 0 ? score : -score);
    }
    return { multipv: multipv, depth: depth, cp: cp, mate: mate, pv: pv,
             engine: 'fallback', bound: false };
  }

  /* Esiste una mossa che da' matto subito? Con halfmove >= 100 la
     patta per 50 mosse non va dichiarata prima di averlo chiesto:
     il matto in 1 vince la partita. */
  function hasMateIn1(st, moves) {
    for (var i = 0; i < moves.length; i++) {
      var undo = makeMove(st, moves[i]);
      var mate = inCheck(st, st.turn) && !legalMoves(st).length;
      unmakeMove(st, moves[i], undo);
      if (mate) return true;
    }
    return false;
  }

  /* Streaming analisi: callback opzionale opts.onInfo(snapshot).
     Snapshot immutabile-ish {fen,bestmove,lines,depth,engine,degraded,
     final}; ogni linea {multipv,depth,cp,mate,pv,engine,bound,boundType?}.
     Errori della UI non devono mai rompere la ricerca. */
  function emitInfo(opts, fen, res, final) {
    if (!opts || typeof opts.onInfo !== 'function' || !res) return;
    try {
      opts.onInfo({
        fen: fen, bestmove: res.bestmove || null,
        lines: (res.lines || []).map(function (l) {
          return { multipv: l.multipv, depth: l.depth || 0,
            cp: l.cp != null ? l.cp : null,
            mate: l.mate != null ? l.mate : null,
            pv: (l.pv || []).slice(), engine: l.engine || res.engine || null,
            bound: !!l.bound, boundType: l.boundType || null };
        }),
        depth: res.depth || ((res.lines && res.lines[0] &&
          res.lines[0].depth) || 0),
        engine: res.engine || null, degraded: !!res.degraded,
        final: !!final
      });
    } catch (e) { /* callback UI: mai fatale */ }
  }

  function fallbackAnalyzeSync(fen, opts) {
    opts = opts || {};
    /* cap 256: la selezione debole del fallback valuta TUTTE le
       mosse legali (max teorico 218). Col cap 64 le mosse peggiori
       in posizioni con >64 mosse legali restavano fuori dal pool:
       proprio la fascia blunder che un bot debole deve poter
       scegliere spariva in silenzio. */
    var multipv = clamp(Math.round(opts.multipv || 1), 1, 256);
    var st = parseFen(fen);
    var info = materialInfo(st);
    st.kingEg = info.queens === 0 || info.nonPawn <= 2600;
    computeScore(st);
    var moves = legalMoves(st);
    if (!moves.length) {
      return { bestmove: null, lines: [], engine: 'fallback',
               terminal: inCheck(st, st.turn) ? 'checkmate' : 'stalemate' };
    }
    if (info.insufficient || (st.half >= 100 && !hasMateIn1(st, moves))) {
      return { bestmove: null, lines: [], engine: 'fallback', terminal: 'draw' };
    }
    var depth = (info.nonPawn <= 2000 || info.pieces <= 14) ? 4 : 3;
    /* Piena forza sul fallback: un ply in piu' (5 in mediogioco, 6
       con pochi pezzi). bestMoveFull lo chiama in approfondimento
       iterativo e scarta l'iterazione che esaurisce il budget. */
    if (opts.full) depth = (info.nonPawn <= 2000 || info.pieces <= 14) ? 6 : 5;
    if (isNum(opts.depth)) depth = clamp(Math.round(opts.depth), 1, 6);
    /* Budget duro: mai freeze oltre ~1,5 s, anche con FEN assurde
       e anche a piena forza (opts.full alza solo la profondita'):
       il fallback gira sincrono sul thread UI, quindi un Max da
       10 s senza Stockfish congelerebbe l'app per 10 s. Se
       opts.movetime e' presente (analyze normalizza a 800 ms di
       default) lo si rispetta entro [200, 1500] ms; il percorso
       Stockfish vero non e' toccato da questo cap. */
    var budgetMs = isNum(opts.movetime)
      ? clamp(Math.round(opts.movetime), 200, 1500) : 1200;
    var prevBudget = searchBudget;
    searchBudget = { deadline: Date.now() + budgetMs, nodes: 0,
                     maxNodes: opts.full ? 1500000 : 400000, exhausted: false };
    try {
    var turn = st.turn;
    /* Una passata radice a profondita' d, col budget condiviso.
       Ritorna {results, exhausted}: exhausted = budget finito a
       meta' passata, punteggi misti parziali/statici. */
    function runRoot(d) {
      searchBudget.exhausted = false;
      var rootMoves = moves.slice();
      orderMoves(st, rootMoves);
      var results = [], i, m, undo, child;
      /* Pre-ricerca superficiale per ordinare le mosse alla radice:
         le candidate migliori per prime alzano subito la soglia. */
      if (d >= 3 && rootMoves.length > multipv) {
        var pre = rootMoves.map(function (mv) {
          var u = makeMove(st, mv);
          var c = search(st, d - 2, -INF, INF, 1);
          unmakeMove(st, mv, u);
          return { m: mv, s: -c.score };
        });
        pre.sort(function (x, y) { return y.s - x.s; });
        rootMoves = pre.map(function (x) { return x.m; });
      }
      /* Ricerca radice con soglia: una mossa entra nelle prime
         `multipv` solo se supera la K-esima; la finestra
         beta=-soglia rende il punteggio esatto quando la supera,
         e pota forte quando no. */
      for (i = 0; i < rootMoves.length; i++) {
        m = rootMoves[i];
        var threshold = results.length >= multipv
          ? results[multipv - 1].score : -INF;
        undo = makeMove(st, m);
        child = search(st, d - 1, -INF,
                       threshold === -INF ? INF : -threshold, 1);
        unmakeMove(st, m, undo);
        var score = -child.score;
        if (score > threshold) {
          results.push({ score: score, pv: [moveUci(m)].concat(child.pv) });
          results.sort(function (x, y) { return y.score - x.score; });
          if (results.length > multipv) results.length = multipv;
        }
      }
      return { results: results, exhausted: !!searchBudget.exhausted };
    }
    var finalRun, finalDepth = depth;
    if (multipv > 20 && depth > 2 && !opts.full) {
      /* Pool ampio (selezione debole bot: TUTTE le mosse legali,
         multipv oltre il cap 20 di analyze): a depth 3+ con
         400 ms la passata non si chiudeva mai in mediogioco e i
         punteggi del pool mescolavano ricerche complete, parziali
         e statiche (fasce di perdita incoerenti). Approfondimento
         iterativo sullo stesso budget: si tiene l'ultima
         iterazione COMPLETA (depth dichiarata onesta), quella che
         esaurisce il budget viene scartata. Se gia' depth 2
         esaurisce, resta lei con exhausted/degraded veri. */
      var complete = null;
      for (var iterD = 2; iterD <= depth; iterD++) {
        if (complete && Date.now() >= searchBudget.deadline - 30) break;
        var run = runRoot(iterD);
        if (run.exhausted) {
          if (!complete) { complete = run; finalDepth = iterD; }
          break;
        }
        complete = run;
        finalDepth = iterD;
      }
      finalRun = complete;
    } else {
      finalRun = runRoot(depth);
    }
    var results = finalRun.results;
    /* Budget esaurito senza iterazione completa: la ricerca a
       `finalDepth` NON e' completata (punteggi parziali/statici,
       PV anche di 1 semimossa). Dichiarare la profondita' piena
       sarebbe falso: si dichiara al massimo la lunghezza PV
       effettiva e comunque meno di `finalDepth` (0 se depth 1).
       degraded/exhausted restano veri. */
    var exhaustedFb = !!finalRun.exhausted;
    var lines = results.slice(0, multipv).map(function (r, idx) {
      var lineDepth = exhaustedFb
        ? Math.min(r.pv.length, Math.max(0, finalDepth - 1)) : finalDepth;
      return scoreToLine(r.score, r.pv, lineDepth, turn, idx + 1);
    });
    var fbOut = { bestmove: lines.length ? lines[0].pv[0] : null,
             lines: lines, engine: 'fallback',
             depth: lines.length ? lines[0].depth : 0,
             degraded: exhaustedFb,
             exhausted: exhaustedFb };
    emitInfo(opts, fen, fbOut, true);
    return fbOut;
    } finally {
      searchBudget = prevBudget;
    }
  }

  function fallbackPerft(fen, depth) {
    var st = parseFen(fen);
    computeScore(st);
    function rec(d) {
      if (d === 0) return 1;
      var moves = legalMoves(st), n = 0;
      for (var i = 0; i < moves.length; i++) {
        var undo = makeMove(st, moves[i]);
        n += rec(d - 1);
        unmakeMove(st, moves[i], undo);
      }
      return n;
    }
    return rec(depth);
  }

  /* ================================================================
   * STOCKFISH IN WEB WORKER
   * ================================================================ */
  var worker = null;
  var workerBlobs = [];        /* blob URL da revocare alla chiusura */
  /* Blob WASM/JS gia' decodificati/validati, conservati tra
     ricreazioni worker: niente fetch + atob di ~2,5 MB a ogni
     retry. proven=true solo dopo un handshake riuscito con questi
     blob; un handshake fallito con blob non provati li invalida
     (copia corrotta in cache SW: il prossimo tentativo rifetcha,
     poi il bypass ripara). Purge/repair invalidano sempre. */
  var cachedEngineAssets = null; /* {wasmBlob, jsBlob, embeddedB64,
                                    embeddedJs, proven} */
  var engineMode = null;       /* null | 'stockfish' | 'fallback' */
  var initPromise = null;
  var initGen = 0;             /* incrementato da terminate(): invalida
                                  un handshake ancora in corso */
  var failures = 0;            /* guasti consecutivi: a 2 si resta sul
                                  fallback finche' terminate() esplicito
                                  non riabilita Stockfish */
  var waiters = [];            /* attese handshake:
                                  {match, resolve, reject, timer} */
  var currentSearch = null;    /* ricerca in corso sul worker */
  /* Opzioni UCI gia' applicate al worker corrente: setoption solo
     quando il valore cambia. Cosi' la piena forza (Hash 64) non
     contamina i bot: la ricerca normale successiva richiede Hash
     32 e il ripristino avviene da solo. null = sconosciuto. */
  var appliedOpts = { hash: null, multipv: null, skill: null,
                      limit: null, elo: null };
  var hashMaxMb = null;        /* max Hash dichiarato dal motore */
  var lastEngineUsed = null;   /* 'stockfish' | 'fallback' | null */
  var lastEngineErr = null;    /* {kind, message, at} ultimo fallback */
  var onEngineCb = null;
  var recoveryAttempts = 0;    /* reset automatici dopo fallback sticky */
  var lastRecoveryAt = 0;
  var MAX_RECOVERY_ATTEMPTS = 8;
  var lastBypassAt = 0;        /* anti-doppio bypass ravvicinato */
  var strongRepairDone = false; /* purge totale cache: 1 volta/sessione */

  function engineError(kind, message) {
    var e = new Error(message);
    e.engineKind = kind;
    return e;
  }
  function classifyEngineError(err, fallbackKind) {
    if (err && err.engineKind) return err.engineKind;
    if (err && err.kind) return err.kind;
    var msg = String(err && err.message || err || '');
    if (/abort/i.test(msg) || (err && err.name === 'AbortError')) return 'fetch-wasm-timeout';
    if (/wasm|fetch|network|base64/i.test(msg)) return 'fetch-wasm';
    if (/timeout/i.test(msg)) return 'handshake-timeout';
    if (/worker/i.test(msg)) return 'worker';
    return fallbackKind || 'worker';
  }
  function noteEngine(kind, err, fallbackKind) {
    if (kind !== 'stockfish' && kind !== 'fallback') return;
    lastEngineUsed = kind;
    if (kind === 'stockfish') {
      lastEngineErr = null;
      recoveryAttempts = 0;
    } else if (err) {
      lastEngineErr = {
        kind: classifyEngineError(err, fallbackKind),
        message: String(err && err.message || err),
        at: Date.now()
      };
    }
    if (onEngineCb) {
      try { onEngineCb(kind, lastEngineErr); } catch (e) { /* UI non deve rompere il motore */ }
    }
  }
  function lastEngine() { return lastEngineUsed; }
  function lastEngineError() {
    return lastEngineErr ? { kind: lastEngineErr.kind, message: lastEngineErr.message, at: lastEngineErr.at } : null;
  }
  function onEngine(cb) { onEngineCb = typeof cb === 'function' ? cb : null; }
  function resetFailures() {
    failures = 0;
    recoveryAttempts = 0;
    lastRecoveryAt = 0;
    lastBypassAt = 0;
    strongRepairDone = false;
    /* Retry esplicito: Blob mai provati via (rifetch fresco);
       Blob provati restano, la ricreazione resta istantanea. */
    if (cachedEngineAssets && !cachedEngineAssets.proven)
      invalidateEngineAssets(cachedEngineAssets);
    if (engineMode === 'fallback') engineMode = null;
    if (!worker) initPromise = null;
    return engineMode || null;
  }

  /* Dimensioni attese approssimative della build lite-single
     corrente (JS ~28 KB, WASM ~1,85 MB): intervalli larghi per non
     rompere un aggiornamento futuro, abbastanza stretti da scartare
     copie troncate in cache/quota, che altrimenti falliscono solo
     con un handshake muto. */
  var SF_JS_MIN_BYTES = 12000, SF_JS_MAX_BYTES = 250000;
  var SF_WASM_MIN_BYTES = 900000, SF_WASM_MAX_BYTES = 4000000;
  /* Tetto byte del .b64.txt: base64 del WASM massimo + margine
     per gli a-capo. Usato come cap di lettura in fetchEngineAsset,
     prima ancora della validazione di contenuto. */
  var SF_WASM_B64_MAX_BYTES =
    Math.ceil(SF_WASM_MAX_BYTES / 3) * 4 + 65536;

  function b64ToBytes(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (!clean || clean.length % 4 === 1 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
      throw engineError('fetch-wasm', 'wasm base64 non valido o troncato');
    }
    var bin;
    try { bin = atob(clean); }
    catch (e) {
      throw engineError('fetch-wasm', 'wasm base64 non decodificabile');
    }
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function validateWasmBytes(bytes) {
    if (!bytes || bytes.length < SF_WASM_MIN_BYTES ||
        bytes.length > SF_WASM_MAX_BYTES ||
        bytes[0] !== 0x00 || bytes[1] !== 0x61 ||
        bytes[2] !== 0x73 || bytes[3] !== 0x6d) {
      throw engineError('fetch-wasm',
        'wasm Stockfish troncato o non valido (' +
        (bytes ? bytes.length : 0) + ' byte)');
    }
    return bytes;
  }
  function validateWorkerJs(src) {
    var text = String(src || '');
    if (text.length < SF_JS_MIN_BYTES || text.length > SF_JS_MAX_BYTES ||
        text.indexOf('Stockfish') < 0 ||
        (text.indexOf('processCommand') < 0 &&
         text.indexOf('onmessage') < 0)) {
      throw engineError('fetch-worker',
        'worker Stockfish troncato o non valido (' + text.length + ' byte)');
    }
    return text;
  }
  function b64ToBlob(b64, type) {
    return new Blob([validateWasmBytes(b64ToBytes(b64))], { type: type });
  }

  function cacheEngineAssets(wasmBlob, jsBlob, embeddedB64, embeddedJs) {
    cachedEngineAssets = { wasmBlob: wasmBlob, jsBlob: jsBlob || null,
      embeddedB64: embeddedB64 || null, embeddedJs: embeddedJs || null,
      proven: false };
    return cachedEngineAssets;
  }
  function invalidateEngineAssets(entry) {
    if (!entry || cachedEngineAssets === entry) cachedEngineAssets = null;
  }
  /* Worker da blob conservati: gli URL blob sono usa-e-getta
     (killWorker li revoca), i Blob restano per la prossima
     ricreazione. jsBlob assente (Pages, primo giro): worker JS
     dall'URL normale, solo WASM da blob. */
  function workerFromCachedAssets(entry) {
    var wasmUrl = URL.createObjectURL(entry.wasmBlob);
    var jsUrl = entry.jsBlob ? URL.createObjectURL(entry.jsBlob) : null;
    try {
      return { worker: new Worker((jsUrl || SF_JS_URL) + '#' +
                        encodeURIComponent(wasmUrl)),
               blobs: jsUrl ? [wasmUrl, jsUrl] : [wasmUrl],
               cacheEntry: entry };
    } catch (e) {
      [wasmUrl, jsUrl].forEach(function (u) {
        if (u) { try { URL.revokeObjectURL(u); } catch (e2) {} }
      });
      throw e;
    }
  }

  function isGitHubPages() {
    var host = root.location && root.location.hostname;
    return !!host && /\.github\.io$/i.test(host);
  }

  /* GitHub Pages (pubblicazione text-only, vedi tools/build_pages.py):
   * il binario .wasm non viene pubblicato, al suo posto c'è
   * vendor/stockfish-19-lite-single.wasm.b64.txt. Lo scarichiamo
   * (dalla cache del service worker, offline dopo la prima visita),
   * lo decodifichiamo in Blob e passiamo l'URL blob nell'hash del
   * worker, stesso protocollo del single-file. Fuori da *.github.io
   * questo percorso normale non viene mai preso. */
  var SF_JS_URL = 'vendor/stockfish-19-lite-single.js';
  var SF_WASM_URL = 'vendor/stockfish-19-lite-single.wasm';
  var SF_WASM_B64_URL = 'vendor/stockfish-19-lite-single.wasm.b64.txt';

  /* Lettura con tetto dimensione (stesso schema di maia.js
     fetchAsset): le dimensioni massime attese sono note, una
     copia corrotta in cache o una risposta anomala non deve
     essere scaricata/decodificata intera prima che la
     validazione la scarti. content-length dichiarato oltre il
     tetto: rifiuto senza leggere il body. Body a stream:
     interrotto appena supera il tetto. Senza reader (browser
     vecchi) resta il controllo dichiarato + post-lettura. */
  async function fetchEngineAsset(url, asText, bypassCache, maxBytes) {
    var target = url;
    var opts = {};
    if (bypassCache) {
      target += (url.indexOf('?') >= 0 ? '&' : '?') +
        'sf-repair=' + Date.now() + '-' +
        Math.floor(Math.random() * 1000000000);
      opts.cache = 'no-store';
    }
    var cap = isNum(maxBytes) && maxBytes > 0
      ? maxBytes : SF_WASM_B64_MAX_BYTES;
    var timer = null;
    if (typeof AbortController !== 'undefined') {
      var ctrl = new AbortController();
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { ctrl.abort(); }, bypassCache ? 20000 : 15000);
    }
    try {
      var resp = await fetch(target, opts);
      if (!resp || !resp.ok) {
        throw engineError('fetch-wasm',
          'asset Stockfish non disponibile: ' + url +
          (resp ? ' (HTTP ' + resp.status + ')' : ''));
      }
      var declared = resp.headers && resp.headers.get
        ? Number(resp.headers.get('content-length')) : NaN;
      if (isFinite(declared) && declared > cap) {
        throw engineError('fetch-wasm',
          'asset Stockfish oltre dimensione attesa: ' + url +
          ' (' + declared + ' byte, max ' + cap + ')');
      }
      if (resp.body && resp.body.getReader) {
        var reader = resp.body.getReader();
        var chunks = [], received = 0;
        while (true) {
          var step = await reader.read();
          if (step.done) break;
          received += step.value.byteLength;
          if (received > cap) {
            try {
              var cancelling = reader.cancel();
              if (cancelling && cancelling.catch)
                cancelling.catch(function () {});
            } catch (e) { /* reader gia' chiuso */ }
            throw engineError('fetch-wasm',
              'asset Stockfish oltre dimensione attesa: ' + url +
              ' (oltre ' + cap + ' byte)');
          }
          chunks.push(step.value);
        }
        var bytes = new Uint8Array(received), offset = 0;
        chunks.forEach(function (chunk) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        });
        return asText ? new TextDecoder().decode(bytes) : bytes.buffer;
      }
      if (asText) {
        var text = await resp.text();
        if (text.length > cap) {
          throw engineError('fetch-wasm',
            'asset Stockfish oltre dimensione attesa: ' + url +
            ' (' + text.length + ' byte, max ' + cap + ')');
        }
        return text;
      }
      var buffer = await resp.arrayBuffer();
      if (buffer.byteLength > cap) {
        throw engineError('fetch-wasm',
          'asset Stockfish oltre dimensione attesa: ' + url +
          ' (' + buffer.byteLength + ' byte, max ' + cap + ')');
      }
      return buffer;
    } catch (e) {
      if (e && e.engineKind) throw e;
      if (e && e.name === 'AbortError') {
        throw engineError('fetch-wasm-timeout',
          'download Stockfish troppo lento (>15-20 s): ' + url);
      }
      throw engineError('fetch-wasm', String(e && e.message || e));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function createGitHubPagesWorker() {
    if (cachedEngineAssets && !cachedEngineAssets.embeddedB64)
      return workerFromCachedAssets(cachedEngineAssets);
    var b64 = await fetchEngineAsset(SF_WASM_B64_URL, true, false, SF_WASM_B64_MAX_BYTES);
    /* b64ToBlob valida magic \0asm, decodifica e dimensione: una
       copia troncata in cache fallisce qui, non in handshake muto.
       Il Blob validato resta in memoria per le ricreazioni. */
    var entry = cacheEngineAssets(
      b64ToBlob(b64, 'application/wasm'), null, null, null);
    return workerFromCachedAssets(entry);
  }

  function createEmbeddedWorker() {
    validateWorkerJs(root.__SF_JS_SRC);
    /* Decodifica una volta sola: le stringhe embedded sono le
       stesse a ogni ricreazione (identita'), il Blob si conserva. */
    if (!cachedEngineAssets ||
        cachedEngineAssets.embeddedB64 !== root.__SF_WASM_B64 ||
        cachedEngineAssets.embeddedJs !== root.__SF_JS_SRC) {
      cacheEngineAssets(b64ToBlob(root.__SF_WASM_B64, 'application/wasm'),
        new Blob([root.__SF_JS_SRC], { type: 'text/javascript' }),
        root.__SF_WASM_B64, root.__SF_JS_SRC);
    }
    return workerFromCachedAssets(cachedEngineAssets);
  }

  async function createWorker() {
    if (root.__SF_WASM_B64 && root.__SF_JS_SRC) return createEmbeddedWorker();
    /* Blob completi da un bypass riuscito: ricreazione senza fetch
       anche fuori da Pages. */
    if (cachedEngineAssets && cachedEngineAssets.jsBlob &&
        !cachedEngineAssets.embeddedB64)
      return workerFromCachedAssets(cachedEngineAssets);
    if (isGitHubPages()) return createGitHubPagesWorker();
    return { worker: new Worker(SF_JS_URL), blobs: [] };
  }

  /* Timeout per operazioni Cache Storage (come maia.js): se si
     appendono, init/analisi non devono restare pending per sempre:
     scaduto il timeout si prosegue best-effort col fetch no-store. */
  function withCacheTimeout(promise, ms, fallback) {
    var timer = null;
    return Promise.race([
      Promise.resolve(promise),
      new Promise(function (resolve) {
        timer = setTimeout(function () { resolve(fallback); }, ms);
      })
    ]).then(function (v) { clearTimeout(timer); return v; },
            function (e) { clearTimeout(timer); throw e; });
  }

  /* Il SW serve gli asset cache-first con ignoreSearch: query
     cache-bust e cache:'no-store' da soli NON bypassano una copia
     corrotta già in Cache Storage. Nel retry di riparazione (solo
     online) rimuoviamo prima le sole entry del motore dalle nostre
     cache; il fetch successivo va in rete e il SW rimette in cache
     le copie buone. Offline non si tocca nulla. */
  /* deadline: withCacheTimeout fa proseguire il chiamante allo
     scadere, ma la purge "zombie" continuerebbe in background e
     potrebbe cancellare le entry FRESCHe appena rimesse in cache
     dal fetch di riparazione. Perciò ogni delete viene emesso solo
     se siamo ancora entro la deadline: scaduta, la purge si ferma
     senza toccare nulla (best-effort, come già dichiarato). */
  async function purgeEngineCacheEntriesInner(deadline) {
    var cacheStorage = root.caches ||
      (typeof caches !== 'undefined' ? caches : null);
    if (!cacheStorage || !cacheStorage.keys || !cacheStorage.open) return;
    var names = await cacheStorage.keys();
    if (Date.now() > deadline) return;
    await Promise.all(names
      .filter(function (n) { return /^scacchi-coach-/.test(n); })
      .map(async function (name) {
        var cache = await cacheStorage.open(name);
        var reqs = cache.keys ? await cache.keys() : [];
        if (Date.now() > deadline) return;
        var jobs = [];
        reqs.forEach(function (req) {
          var u = String(req && req.url || req || '');
          if (/\/vendor\/stockfish-19-lite-single\.(?:js|wasm|wasm\.b64\.txt)(?:\?|$)/.test(u)) {
            jobs.push(cache.delete(req, { ignoreSearch: true }));
          }
        });
        /* Anche se keys() non è disponibile, prova le chiavi canoniche. */
        [SF_JS_URL, SF_WASM_URL, SF_WASM_B64_URL].forEach(function (u) {
          jobs.push(cache.delete(u, { ignoreSearch: true }));
        });
        await Promise.all(jobs.map(function (j) {
          return Promise.resolve(j).catch(function () { return false; });
        }));
      }));
  }

  function purgeEngineCacheEntries(timeoutMs) {
    invalidateEngineAssets(); /* riparazione: via anche i Blob in memoria */
    var ms = isNum(timeoutMs) && timeoutMs > 0 ? timeoutMs : 4000;
    return withCacheTimeout(
      purgeEngineCacheEntriesInner(Date.now() + ms), ms, undefined);
  }

  /* Riparazione FORTE: cancella TUTTE le cache dell'app
     (scacchi-coach-*), mai quelle Maia (maia3-*) ne' di altre app.
     Serve quando la corruzione non e' nelle sole entry motore ma
     nella generazione cache intera (profilo vecchio: bypass gia'
     fallito). localStorage/dati utente non vengono toccati.
     Il SW ricrea la cache corrente al primo fetch riuscito. */
  async function purgeAllAppCachesInner(deadline) {
    var cacheStorage = root.caches ||
      (typeof caches !== 'undefined' ? caches : null);
    if (!cacheStorage || !cacheStorage.keys || !cacheStorage.delete) return [];
    var names = await cacheStorage.keys();
    /* stessa guardia anti-zombie di purgeEngineCacheEntriesInner:
       scaduta la deadline non cancellare cache magari ricreate */
    if (Date.now() > deadline) return [];
    var ours = names.filter(function (n) {
      return /^scacchi-coach-/.test(n) && !/^maia3-/.test(n);
    });
    var results = await Promise.all(ours.map(function (n) {
      return Promise.resolve(cacheStorage.delete(n))
        .then(function (ok) { return ok ? n : null; })
        .catch(function () { return null; });
    }));
    return results.filter(Boolean);
  }

  function purgeAllAppCaches() {
    invalidateEngineAssets(); /* riparazione forte: via anche i Blob */
    return withCacheTimeout(
      purgeAllAppCachesInner(Date.now() + 4000), 4000, []);
  }

  function isOnline() {
    var nav = root.navigator ||
      (typeof navigator !== 'undefined' ? navigator : null);
    return !(nav && nav.onLine === false);
  }

  /* Secondo tentativo dopo fetch/handshake fallito: worker JS e
     WASM freschi da rete (no-store + cache-bust, entry cache motore
     rimosse), entrambi validati, worker creato da Blob come nel
     single-file. Su Pages il WASM è il .b64.txt; in locale/PWA si
     ripiega sul binario .wasm. */
  async function createBypassWorker() {
    if (root.__SF_WASM_B64 && root.__SF_JS_SRC) return createEmbeddedWorker();
    await purgeEngineCacheEntries().catch(function () { /* best effort */ });
    var jsPromise = fetchEngineAsset(SF_JS_URL, true, true, SF_JS_MAX_BYTES)
      .then(validateWorkerJs);
    var wasmPromise = (async function () {
      var firstErr = null;
      try {
        var b64 = await fetchEngineAsset(SF_WASM_B64_URL, true, true, SF_WASM_B64_MAX_BYTES);
        return validateWasmBytes(b64ToBytes(b64));
      } catch (e) { firstErr = e; }
      try {
        var buf = await fetchEngineAsset(SF_WASM_URL, false, true, SF_WASM_MAX_BYTES);
        return validateWasmBytes(new Uint8Array(buf));
      } catch (e2) {
        throw engineError('fetch-wasm',
          'retry bypass cache: wasm non recuperato (' +
          String(firstErr && firstErr.message || firstErr) + '; ' +
          String(e2 && e2.message || e2) + ')');
      }
    })();
    var parts = await Promise.all([jsPromise, wasmPromise]);
    /* Asset freschi validati: diventano i Blob conservati per le
       ricreazioni successive (proven solo dopo handshake ok). */
    var entry = cacheEngineAssets(
      new Blob([parts[1]], { type: 'application/wasm' }),
      new Blob([parts[0]], { type: 'text/javascript' }), null, null);
    return workerFromCachedAssets(entry);
  }

  function canBypassCache() {
    if (root.__SF_WASM_B64 && root.__SF_JS_SRC) return true;
    if (typeof fetch === 'undefined') return false;
    var nav = root.navigator ||
      (typeof navigator !== 'undefined' ? navigator : null);
    if (nav && nav.onLine === false) return false;
    /* ensureStockfish puo' richiamare init() subito: non ripetere
       download+handshake bypass a pochi secondi di distanza. Un
       reset esplicito (retry UI) azzera lastBypassAt. */
    return Date.now() - lastBypassAt >= 30000;
  }

  /* Uccide il worker e RIFIUTA tutte le attese handshake pendenti:
     nessuna Promise deve restare appesa (era il bug: onerror prima di
     uciok lasciava init() in attesa per sempre e bloccava la coda). */
  function killWorker(reason) {
    if (worker) {
      try { worker.terminate(); } catch (e) { /* gia' morto */ }
      worker = null;
    }
    if (typeof URL !== 'undefined' && URL.revokeObjectURL) {
      workerBlobs.forEach(function (u) {
        try { URL.revokeObjectURL(u); } catch (e) { /* ignora */ }
      });
    }
    workerBlobs = [];
    appliedOpts = { hash: null, multipv: null, skill: null,
                    limit: null, elo: null };
    hashMaxMb = null;
    var pending = waiters;
    waiters = [];
    pending.forEach(function (w) {
      clearTimeout(w.timer);
      w.reject(reason || new Error('worker Stockfish chiuso'));
    });
  }

  function waitForLine(match, timeoutMs, phase) {
    return new Promise(function (resolve, reject) {
      var w = { match: match, resolve: resolve, reject: reject, timer: null };
      w.timer = setTimeout(function () {
        var i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        reject(engineError('handshake-timeout',
          'timeout handshake Stockfish: nessuna risposta "' +
          (phase || 'uciok') + '" entro ' +
          Math.round(timeoutMs / 1000) + ' s'));
      }, timeoutMs);
      waiters.push(w);
    });
  }

  function onWorkerMessage(e) {
    var line = typeof e.data === 'string' ? e.data : String(e.data || '');
    if (line.indexOf('option name Hash ') === 0) {
      var hm = line.match(/\bmax\s+(\d+)/);
      if (hm) hashMaxMb = parseInt(hm[1], 10) || null;
    }
    for (var i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].match(line)) {
        var w = waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(line);
      }
    }
    if (currentSearch) currentSearch.onLine(line);
  }

  function onWorkerError(ev) {
    var detail = ev && ev.message
      ? 'worker Stockfish in errore: ' + ev.message +
        (ev.filename ? ' (' + ev.filename +
          (ev.lineno ? ':' + ev.lineno : '') + ')' : '')
      : 'worker Stockfish in errore (nessun dettaglio dal browser)';
    /* Errore del worker (es. MIME wasm sbagliato): mai Promise appese.
       killWorker rifiuta le attese handshake, quindi un init() in corso
       cade nel suo catch e risolve 'fallback'. */
    var search = currentSearch;
    currentSearch = null;
    var handshakeInCorso = !!initPromise && !engineMode;
    killWorker(engineError('worker', detail));
    if (search) {
      failures++;
      engineMode = failures >= 2 ? 'fallback' : null;
      initPromise = null;
      noteEngine('fallback', engineError('worker', detail));
      search.fail(engineError('worker', detail));
    } else if (!handshakeInCorso) {
      /* errore a riposo, dopo un init riuscito */
      failures++;
      engineMode = failures >= 2 ? 'fallback' : null;
      initPromise = null;
      noteEngine('fallback', engineError('worker', detail));
    }
    /* se l'handshake era in corso, conteggio e stato li gestisce
       il catch di init() (niente doppio conteggio) */
  }

  /* Un singolo tentativo di avvio: crea il worker (percorso normale
     o bypass cache), handshake uci/isready. Risolve 'stockfish',
     'cancelled' se terminate() è intervenuto, oppure lancia. */
  async function attemptInit(gen, bypass) {
    var created = bypass ? await createBypassWorker() : await createWorker();
    var w = created.worker;
    if (gen !== initGen) {
      /* terminate() mentre scaricavamo gli asset: chiudi SOLO questo
         worker e i suoi blob, mai quello nuovo di un init successivo. */
      try { w.terminate(); } catch (e) { /* gia' morto */ }
      if (typeof URL !== 'undefined' && URL.revokeObjectURL) {
        created.blobs.forEach(function (u) {
          try { URL.revokeObjectURL(u); } catch (e) { /* ignora */ }
        });
      }
      return 'cancelled';
    }
    try {
      worker = w;
      workerBlobs = created.blobs;
      /* handler con identita': eventi di un worker vecchio (dopo
         terminate + nuovo init) vengono ignorati */
      w.onmessage = function (e) { if (worker === w) onWorkerMessage(e); };
      w.onerror = function (ev) { if (worker === w) onWorkerError(ev); };
      /* Timeout adeguati ma non infiniti: il percorso normale da cache
         deve rispondere in pochi secondi; il bypass ha appena
         scaricato e validato gli asset, gli diamo più margine per la
         compilazione WASM su telefoni lenti. */
      var uciOk = waitForLine(function (l) { return l.trim() === 'uciok'; },
                              bypass ? 12000 : 7000, 'uciok');
      /* Se postMessage lancia in sincrono, l'await non viene raggiunto
         e killWorker rifiuterebbe uciOk senza handler: il catch vuoto
         registra un handler, l'await vede comunque il rifiuto. */
      uciOk.catch(function () {});
      w.postMessage('uci');
      await uciOk;
      if (gen !== initGen) return 'cancelled';
      w.postMessage('setoption name Hash value 32');
      w.postMessage('setoption name MultiPV value 1');
      appliedOpts.hash = 32;
      appliedOpts.multipv = 1;
      var ready = waitForLine(function (l) { return l.trim() === 'readyok'; },
                              bypass ? 8000 : 5000, 'readyok');
      ready.catch(function () {});
      w.postMessage('isready');
      await ready;
      if (gen !== initGen) return 'cancelled';

      /* Handshake riuscito con questi Blob: provati, si conservano
         tra ricreazioni worker senza rifetch/ridecodifica. */
      if (created.cacheEntry && cachedEngineAssets === created.cacheEntry)
        created.cacheEntry.proven = true;
    } catch (e) {
      /* Blob mai provati + handshake fallito: possibile copia
         corrotta, non conservarla (il prossimo giro rifetcha e
         il bypass ripara). Blob gia' provati restano. */
      if (created.cacheEntry && !created.cacheEntry.proven)
        invalidateEngineAssets(created.cacheEntry);
      throw e;
    }
    return 'stockfish';
  }

  function init(opts) {
    if (opts && (opts.force || opts.reset)) {
      /* Retry reale dai retry UI / nuova partita: senza questo, dopo
         2 guasti engineMode restava 'fallback' e init() non riprovava
         mai. Se Stockfish e' gia' attivo non si tocca nulla. */
      if (engineMode !== 'stockfish' && !initPromise) resetFailures();
    }
    if (engineMode) return Promise.resolve(engineMode);
    if (initPromise) return initPromise;
    if (typeof Worker === 'undefined') {
      engineMode = 'fallback';
      noteEngine('fallback', engineError('worker', 'Web Worker non disponibile'));
      return Promise.resolve(engineMode);
    }
    var gen = initGen;
    initPromise = (async function () {
      var firstErr = null;
      try {
        var mode = await attemptInit(gen, false);
        if (mode === 'cancelled' || gen !== initGen) return 'fallback';
        /* failures NON si azzera all'handshake normale: due ricerche
           fallite di fila restano due anche se nel mezzo il worker si
           e' riavviato bene. Si azzera a ricerca riuscita, terminate()
           esplicito, o riparazione bypass riuscita qui sotto. */
        engineMode = 'stockfish';
        noteEngine('stockfish');
        return engineMode;
      } catch (err) {
        if (gen !== initGen) return 'fallback';
        firstErr = err;
        killWorker(err);
      }
      /* Profilo vecchio con cache WASM/worker troncata: il percorso
         normale fallisce in handshake/fetch anche con app aggiornata.
         Un solo retry immediato bypassando la cache (solo online, o
         single-file embedded): asset freschi validati, worker Blob. */
      if (canBypassCache() &&
          !(firstErr && firstErr.engineKind === 'fetch-wasm-timeout')) {
        lastBypassAt = Date.now();
        try {
          var repaired = await attemptInit(gen, true);
          if (repaired === 'cancelled') return 'fallback';
          failures = 0; /* riparazione riuscita: guasti precedenti chiusi */
          engineMode = 'stockfish';
          noteEngine('stockfish');
          return engineMode;
        } catch (err2) {
          if (gen !== initGen) return 'fallback';
          killWorker(err2);
          /* Riparazione FORTE, una sola volta per sessione e solo
             online: bypass sulle sole entry motore non e' bastato
             (profilo vecchio), quindi via TUTTE le cache app
             (mai Maia) e retry con asset freschi no-store. */
          if (!strongRepairDone && isOnline() &&
              !(root.__SF_WASM_B64 && root.__SF_JS_SRC)) {
            strongRepairDone = true;
            var purged = [];
            try { purged = await purgeAllAppCaches(); }
            catch (e) { /* best effort: il retry prova comunque */ }
            if (gen !== initGen) return 'fallback';
            lastBypassAt = Date.now();
            try {
              var repaired2 = await attemptInit(gen, true);
              if (repaired2 === 'cancelled' || gen !== initGen)
                return 'fallback';
              failures = 0;
              engineMode = 'stockfish';
              noteEngine('stockfish');
              return engineMode;
            } catch (err3) {
              if (gen !== initGen) return 'fallback';
              killWorker(err3);
              var combined3 = engineError(
                classifyEngineError(err3, 'handshake'),
                'Stockfish non attivo dopo riparazione forte ' +
                '(cache app cancellate: ' + purged.length +
                '); retry no-store fallito: ' +
                String(err3 && err3.message || err3) +
                ' (bypass: ' + String(err2 && err2.message || err2) +
                '; primo tentativo: ' +
                String(firstErr && firstErr.message || firstErr) + ')');
              noteEngine('fallback', combined3, 'handshake');
              failures++;
              engineMode = failures >= 2 ? 'fallback' : null;
              initPromise = null;
              return 'fallback';
            }
          }
          var combined = engineError(
            classifyEngineError(err2, 'handshake'),
            'Stockfish non ha risposto all\'avvio; retry bypass cache fallito: ' +
            String(err2 && err2.message || err2) +
            ' (primo tentativo: ' +
            String(firstErr && firstErr.message || firstErr) + ')');
          noteEngine('fallback', combined, 'handshake');
          failures++;
          engineMode = failures >= 2 ? 'fallback' : null;
          initPromise = null;
          return 'fallback';
        }
      }
      noteEngine('fallback', firstErr, 'handshake');
      failures++;
      /* max 2 tentativi handshake per sessione: al primo guasto la
         prossima analyze riprova, al secondo si resta sul fallback */
      engineMode = failures >= 2 ? 'fallback' : null;
      initPromise = null;
      return 'fallback';
    })();
    return initPromise;
  }

  /* Init con retry immediato e recupero dal fallback sticky.
     - primo init fallito (failures=1, mode null): riprova subito,
       cosi' la mossa corrente puo' ancora essere Stockfish;
     - fallback sticky (2 guasti): reset + retry, ma con backoff
       (5 s per mosse bot/Max, 30 s per analisi in batch) e cap di
       tentativi per sessione; un reset esplicito UI li riabilita. */
  async function ensureStockfish(kind, ctx) {
    var mode = await init();
    /* Operazione annullata (stop/terminate) mentre l'init era in
       corso: niente retry/recovery, o lo zombie resusciterebbe
       worker e handshake appena uccisi dallo stop. */
    if (opCancelled(ctx)) return mode;
    /* Deadline dell'operazione quasi scaduta: niente nuovi retry
       init in serie (era la catena >100 s dell'anti-blunder). */
    if (ctx && (ctx.aborted || Date.now() > ctx.deadlineAt - 1500))
      return mode;
    if (mode === 'stockfish') return mode;
    if (engineMode !== 'fallback' && failures > 0 && failures < 2) {
      mode = await init();
      if (opCancelled(ctx)) return mode;
      if (mode === 'stockfish') return mode;
    }
    if (engineMode === 'fallback' && recoveryAttempts < MAX_RECOVERY_ATTEMPTS) {
      var nowMs = Date.now();
      var cooldown = kind === 'analyze' ? 30000 : 5000;
      if (nowMs - lastRecoveryAt >= cooldown) {
        lastRecoveryAt = nowMs;
        recoveryAttempts++;
        var attempts = recoveryAttempts;
        failures = 0;
        engineMode = null;
        initPromise = null;
        mode = await init();
        /* init riuscito azzera recoveryAttempts via noteEngine;
           se fallisce, conserva il conteggio per il cap. */
        if (mode !== 'stockfish') recoveryAttempts = attempts;
        return mode;
      }
    }
    return mode;
  }

  function parseInfoLine(line, turn) {
    var t = line.split(/\s+/);
    if (t[0] !== 'info') return null;
    var depth = 0, multipv = 1, cp = null, mate = null, pv = null;
    var bound = false, boundType = null;
    for (var i = 1; i < t.length; i++) {
      var tok = t[i];
      if (tok === 'depth') depth = parseInt(t[++i], 10) || 0;
      else if (tok === 'multipv') multipv = parseInt(t[++i], 10);
      else if (tok === 'score') {
        var kind = t[++i], val = parseInt(t[++i], 10);
        /* Ultimo score vince e azzera l'altro: una linea con cp
           E mate insieme (worker confuso) rompeva il contratto
           delle linee fallback (mate => cp null) e i consumatori
           dovevano indovinare quale fosse autoritativo. */
        if (kind === 'cp' && isFinite(val)) { cp = val; mate = null; }
        else if (kind === 'mate' && isFinite(val)) { mate = val; cp = null; }
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') {
          bound = true;
          boundType = t[i + 1] === 'lowerbound' ? 'lower' : 'upper';
        }
      } else if (tok === 'pv') {
        pv = t.slice(i + 1).filter(function (x) {
          return /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(x);
        }).slice(0, 256); /* PV assurda: cap, la valida collectLines */
        break;
      }
    }
    if (!pv || !pv.length) return null;
    if (cp === null && mate === null) return null;
    /* Sanitizzazione valori malformati (worker corrotto/stale):
       multipv fuori 1..20 (il massimo richiesto da analyze) e'
       una linea non nostra, si rifiuta invece di farla entrare
       nelle mappe per multipv; depth negativa/assurda e cp/mate
       oltre i massimi UCI plausibili si cappano, cosi' un cp
       999999 non supera un mate vero in collectLines/coach. */
    if (!isFinite(multipv) || multipv < 1 || multipv > 20) return null;
    depth = clamp(depth, 0, 250);
    if (cp !== null) cp = clamp(cp, -10000, 10000);
    if (mate !== null) mate = clamp(mate, -250, 250);
    var sign = turn === 'w' ? 1 : -1;
    /* Le linee lowerbound/upperbound NON si buttano: quando il tempo
       scade (o arriva uno stop) a meta' iterazione, l'unica linea
       con punteggio per la nuova bestmove puo' essere una bound.
       Buttarla lasciava la bestmove senza punteggio e collect()
       metteva in testa una linea cp/mate null: la pagella la
       leggeva come "risposta del motore incompleta" e moriva.
       Qui la teniamo marcata bound:true; collectLines preferisce
       sempre le linee esatte e usa una bound solo se serve. */
    return {
      multipv: multipv,
      depth: depth,
      cp: cp === null ? null : cp * sign,
      mate: mate === null ? null : mate * sign,
      pv: pv,
      engine: 'stockfish',
      bound: bound,
      boundType: boundType
    };
  }

  /* Assembla il risultato di una ricerca Stockfish dalle linee info
   * raccolte. Contratto duro (regressione "analisi interrotta"):
   *  - lines[0], se esiste, ha SEMPRE cp o mate (mai null/null);
   *  - se non c'e' nessuna linea con punteggio (bestmove senza info,
   *    bestmove (none) su posizione non terminale, sole linee di una
   *    posizione vecchia/illegali) il risultato e' incomplete:true e
   *    chi chiama ripiega sul fallback JS, che un punteggio vero lo
   *    calcola: mai un voto inventato, mai lines[0] vuota spacciata
   *    per valutazione;
   *  - bestmove legale ma senza linea con punteggio, con altre linee
   *    valutate presenti: bestmove resta nel campo bestmove e le
   *    linee valutate restano in testa (bestmoveUnscored:true). */
  function collectLines(fen, linesByPv, boundByPv, bestmove, multipv) {
    var turn = turnOfFen(fen);
    function lineKey(l) {
      var m = l.mate == null ? null : (turn === 'w' ? l.mate : -l.mate);
      if (m != null) return m > 0 ? 100000 - m : -100000 - m;
      if (l.cp == null) return -Infinity;
      return turn === 'w' ? l.cp : -l.cp;
    }
    /* bestmove legale? Se il worker ha risposto per una posizione
       vecchia, non propagare una mossa illegale alla UI. */
    var legal = null;
    try {
      legal = {};
      legalMoves(parseFen(fen)).forEach(function (m) {
        legal[moveUci(m)] = true;
      });
    } catch (e) { legal = null; }
    if (bestmove && legal && !legal[bestmove]) bestmove = null;
    /* PV validata sequenzialmente, tutta: prima si controllava solo
       pv[0] e una coda illegale (linea di una posizione vecchia,
       worker confuso) arrivava a UI/coach, che la seguono mossa per
       mossa. Tronca alla prima mossa illegale: punteggio e pv[0]
       restano, la coda inventata no. Pseudo-legali + sicurezza del
       re dopo la mossa = stessa legalita' di legalMoves (l'arrocco
       controlla gia' il transito in genCastling, l'en passant
       inchiodato cade sul controllo del re), senza rigenerare e
       filtrare tutte le mosse a ogni semimossa: collectLines gira
       anche a ogni snapshot onInfo. */
    function validatedPv(pv) {
      if (!legal) return pv.slice();
      var st, out = [];
      try { st = parseFen(fen); } catch (e) { return pv.slice(); }
      for (var i = 0; i < pv.length; i++) {
        var uci = pv[i];
        if (typeof uci !== 'string' || uci.length < 4) break;
        var from = sqFromName(uci.slice(0, 2));
        var to = sqFromName(uci.slice(2, 4));
        var promo = uci[4] ? 'nbrq'.indexOf(uci[4]) + 2 : 0;
        if (!(from >= 0 && from < 64 && to >= 0 && to < 64) ||
            (uci[4] && promo < 2)) break;
        var pseudo = genPseudo(st), found = null;
        for (var j = 0; j < pseudo.length; j++) {
          if (pseudo[j].from === from && pseudo[j].to === to &&
              (pseudo[j].promo || 0) === promo) {
            found = pseudo[j];
            break;
          }
        }
        if (!found) break;
        var mover = st.turn;
        makeMove(st, found);
        if (isAttacked(st, kingSq(st, mover), -mover)) break;
        out.push(moveUci(found)); /* forma canonica (promozione) */
      }
      return out;
    }
    function usable(map) {
      return Object.keys(map || {})
        .map(function (k) { return map[k]; })
        .filter(function (l) {
          /* mate 0 UCI = lato al tratto gia' mattato alla radice.
             In una ricerca non terminale (il terminale lo dichiara
             preCheck prima di cercare) e' una linea incoerente o
             stale, non un punteggio: si scarta. Tenerla la metteva
             in testa come bestmove e il cap anti-incoerenza sotto
             cappava l'alternativa a cp -1500 (segno pure sbagliato
             col Nero al tratto), inventando un altGap enorme. Se
             era l'unica linea resta incomplete -> fallback vero. */
          return l && l.pv && l.pv.length &&
            (l.cp != null || l.mate != null) && l.mate !== 0;
        })
        .map(function (l) {
          var pv = validatedPv(l.pv);
          if (!pv.length) return null;
          if (pv.length === l.pv.length) return l;
          var copy = {};
          for (var k in l) copy[k] = l[k];
          copy.pv = pv;
          return copy;
        })
        .filter(function (l) { return !!l; });
    }
    var exact = usable(linesByPv);
    var bound = usable(boundByPv);
    /* Solo linee alla profondita' massima raggiunta: mescolare
       profondita' diverse rende secondBest incoerente (puo'
       sembrare migliore della migliore). Eccezione: la linea
       della bestmove, che deve restare prima e invariata anche
       se e' dell'iterazione precedente. */
    var maxDepth = exact.reduce(function (a, l) {
      return Math.max(a, l.depth || 0);
    }, 0);
    var seen = {}, lines = [];
    exact.filter(function (l) { return (l.depth || 0) === maxDepth; })
      .sort(function (x, y) { return lineKey(y) - lineKey(x); })
      .forEach(function (l) {
        if (seen[l.pv[0]]) return;
        seen[l.pv[0]] = true;
        lines.push(l);
      });
    var bestmoveUnscored = false;
    if (bestmove && !seen[bestmove]) {
      var bmLine = exact.filter(function (l) {
        return l.pv[0] === bestmove;
      }).sort(function (x, y) { return (y.depth || 0) - (x.depth || 0); })[0];
      if (!bmLine) {
        /* La bestmove e' nota solo da una linea bound (iterazione
           troncata): il suo punteggio bound e' una stima vera del
           motore, meglio di nessun punteggio. */
        bmLine = bound.filter(function (l) {
          return l.pv[0] === bestmove;
        }).sort(function (x, y) { return (y.depth || 0) - (x.depth || 0); })[0];
      }
      if (bmLine) lines.unshift(bmLine);
      else bestmoveUnscored = true; /* mai linea null in testa */
    } else if (bestmove) {
      lines.sort(function (x, y) {
        if (x.pv[0] === bestmove) return -1;
        if (y.pv[0] === bestmove) return 1;
        return lineKey(y) - lineKey(x);
      });
    }
    if (!lines.length && bound.length) {
      /* Nessuna linea esatta (stop immediato): le bound sono tutto
         cio' che il motore ha detto, con punteggio. Usale. */
      var bSeen = {};
      bound.sort(function (x, y) {
        if (bestmove && x.pv[0] === bestmove) return -1;
        if (bestmove && y.pv[0] === bestmove) return 1;
        return lineKey(y) - lineKey(x);
      }).forEach(function (l) {
        if (bSeen[l.pv[0]]) return;
        bSeen[l.pv[0]] = true;
        lines.push(l);
      });
      if (bestmove && lines.length && lines[0].pv[0] === bestmove)
        bestmoveUnscored = false;
    }
    /* Riempi gli slot MultiPV mancanti: a fine ricerca puo' esserci
       solo la linea 1 alla profondita' massima (d20) e le altre
       all'iterazione precedente (d19) o solo bound. Troncare a una
       linea perde secondBest/onlyMove: meglio le migliori restanti
       (esatte prima delle bound, piu' profonde prima, poi punteggio),
       senza duplicare pv[0] e con la bestmove che resta in testa. */
    var want = multipv || 1;
    if (lines.length && lines.length < want) {
      var inLines = {};
      lines.forEach(function (l) { inLines[l.pv[0]] = true; });
      [exact, bound].forEach(function (pool) {
        pool.slice().sort(function (x, y) {
          return ((y.depth || 0) - (x.depth || 0)) ||
            (lineKey(y) - lineKey(x));
        }).forEach(function (l) {
          if (lines.length >= want || inLines[l.pv[0]]) return;
          inLines[l.pv[0]] = true;
          lines.push(l);
        });
      });
    }
    lines = lines.slice(0, want);
    /* Incoerenza da iterazioni miste: la linea della bestmove puo'
       essere dell'iterazione precedente (d19) mentre una linea
       non-best ha gia' chiuso la successiva (d20) con punteggio
       migliore di lines[0]. Lasciarla cosi' rompe l'invariante
       secondBest <= best (altGap/onlyMove/pickWeakMove leggono
       lines[1] come alternativa peggiore). Cap conservativo al
       punteggio della prima linea: la bestmove scelta dal motore
       implica che a parita' di iterazione l'alternativa non la
       superava; altGap va a 0, niente onlyMove/brillante inventati.
       Non e' un degrado (stessa semantica sera 16/12: il mismatch
       di profondita' da solo non degrada) e lo slot MultiPV resta.
       Il cap NON copia mai il mate della testa sull'alternativa:
       se lines[0] e' mate -3 e l'alternativa dice cp -500, copiarle
       mate -3 inventa un matto che il motore non ha dato per quella
       mossa (UI/classificazione lo tratterebbero come matto vero).
       Si cappa solo in cp equivalente (stessa conversione di
       coach.mateToCp: +-(1500-10*|mate|)), mate:null. */
    if (lines.length > 1) {
      var headKey = lineKey(lines[0]);
      var headCp = lines[0].cp != null ? lines[0].cp
        : (lines[0].mate > 0 ? 1 : -1) *
          (1500 - Math.min(Math.abs(lines[0].mate), 50) * 10);
      for (var li = 1; li < lines.length; li++) {
        if (lineKey(lines[li]) > headKey) {
          lines[li].cp = headCp;
          lines[li].mate = null;
        }
      }
    }
    lines.forEach(function (l, i) {
      l.multipv = i + 1;
      l.engine = 'stockfish';
      l.depth = l.depth || 0;
      l.bound = !!l.bound;
      if (!l.boundType) l.boundType = null;
    });
    if (!bestmove && lines.length) bestmove = lines[0].pv[0];
    if (!lines.length) {
      return { bestmove: bestmove || null, lines: [], depth: 0,
               engine: 'stockfish', incomplete: true, degraded: true };
    }
    var outDepth = lines.reduce(function (a, l) {
      return Math.max(a, l.depth || 0);
    }, 0);
    /* Depth diverse tra slot MultiPV sono la normale fine ricerca
       (linea 1 a d20, linee 2/3 ancora a d19): le profondita' vere
       restano su ogni linea, ma non e' un degrado. Degradato solo
       per punteggio bound o bestmove senza punteggio; fallback e
       incomplete sono marcati dai rispettivi percorsi. */
    var degraded = bestmoveUnscored || lines.some(function (l) {
      return l.bound;
    });
    var out = { bestmove: bestmove, lines: lines, engine: 'stockfish',
                depth: outDepth, degraded: degraded };
    if (bestmoveUnscored) out.bestmoveUnscored = true;
    return out;
  }

  /* Ricerca Stockfish: risolve sempre (mai appesa). In caso di timeout
   * manda stop, attende un attimo, poi riavvia il worker e risponde
   * col fallback per questa richiesta. */
  function stockfishAnalyze(fen, opts) {
    return new Promise(function (resolve) {
      var turn = turnOfFen(fen);
      var linesByPv = {};   /* linee esatte per multipv */
      var boundByPv = {};   /* linee lower/upperbound per multipv */
      var settled = false;
      var stopTimer = null, hardTimer = null;

      function finish(result) {
        if (settled) return;
        settled = true;
        clearTimeout(stopTimer);
        clearTimeout(hardTimer);
        if (search) clearTimeout(search.stopGraceTimer);
        if (currentSearch === search) currentSearch = null;
        resolve(result);
      }
      function fallbackResult(reason) {
        noteEngine('fallback', reason || engineError('worker', 'ricerca Stockfish fallita'));
        /* Piena forza (Max) ripiegata sul JS breve: degraded onesto
           anche se il fallback non ha esaurito il budget, e timeout
           dichiarato se Stockfish e' morto in search-timeout
           (fullShape li propaga; prima Max sembrava pieno). */
        var isSearchTimeout = !!(reason &&
          (reason.engineKind === 'search-timeout' ||
           reason.kind === 'search-timeout'));
        try {
          /* onInfo passato: il fallback emette lo snapshot
             final:true come il percorso Stockfish riuscito e
             quello fallback diretto; senza, chi consuma lo
             streaming restava senza finale proprio nei casi
             incomplete/timeout/errore worker. */
          var fb = fallbackAnalyzeSync(fen, { multipv: opts.multipv, movetime: Math.min(opts.movetime||1000,1000), full:false, onInfo: opts.onInfo }); /* audit sera: mai freeze UI dopo timeout Max */
          if (opts.full) fb.degraded = true;
          if (isSearchTimeout) fb.timeout = true;
          return fb;
        }
        catch (e) {
          var fbErr = { bestmove: null, lines: [], engine: 'fallback',
                   error: String(e && e.message || e) };
          if (opts.full) fbErr.degraded = true;
          if (isSearchTimeout) fbErr.timeout = true;
          emitInfo(opts, fen, fbErr, true);
          return fbErr;
        }
      }
      var search = {
        stopped: false,
        stopGraceTimer: null, /* grace stop utente: vedi stop() */
        onLine: function (line) {
          if (line.indexOf('bestmove') === 0) {
            var bm = line.split(/\s+/)[1];
            var res = collectLines(fen, linesByPv, boundByPv,
              bm && bm !== '(none)' ? bm : null, opts.multipv);
            if (search.stopped) {
              /* Stop utente durante la ricerca attiva: cancelled
                 SEMPRE, anche se la bestmove arriva con linee
                 complete. Coerente con stop in handshake/coda:
                 chi ha annullato (cambio schermata, Annulla analisi)
                 non deve ricevere un risultato/mossa da usare.
                 Nessun percorso in app.js usa stop() per ottenere
                 il parziale: sono tutti annulli (runCleanups,
                 imp-cancel, an-cancel; il retry usa terminate()).
                 Non e' un guasto motore, non contarlo come failure
                 (due annulli rapidi rendevano Stockfish
                 sticky-fallback) e niente bestmove consegnata:
                 bestMoveForLevel dopo stop ritorna null. */
              finish({ bestmove: null, lines: [], engine: null,
                cancelled: true });
              return;
            }
            if (res.incomplete) {
              /* Bestmove senza nessuna linea con punteggio (stop a
                 freddo, worker svegliato male, (none) fuori posto):
                 NON consegnare una risposta vuota con etichetta
                 Stockfish. Il fallback JS valuta davvero la
                 posizione; due incomplete di fila = worker guasto,
                 si spegne e si resta sul fallback. */
              failures++;
              if (failures >= 2) {
                killWorker();
                engineMode = 'fallback';
                initPromise = null;
              }
              finish(fallbackResult(engineError('incomplete',
                'risposta Stockfish senza valutazione (bestmove ' +
                (bm || '?') + ', nessuna linea con punteggio)')));
              return;
            }
            failures = 0; /* ricerca riuscita: azzera i guasti */
            noteEngine('stockfish');
            emitInfo(opts, fen, res, true);
            finish(res);
            return;
          }
          var parsed = parseInfoLine(line, turn);
          if (parsed) {
            var map = parsed.bound ? boundByPv : linesByPv;
            var prev = map[parsed.multipv];
            if (!prev || parsed.depth >= prev.depth) {
              map[parsed.multipv] = parsed;
              /* Streaming MultiPV (fino a 5 per la revisione): snapshot
                 coerente a ogni miglioramento, bestmove provvisoria =
                 prima linea esatta alla profondita' massima. */
              if (opts.onInfo) {
                var snap = collectLines(fen,
                  JSON.parse(JSON.stringify(linesByPv)),
                  JSON.parse(JSON.stringify(boundByPv)),
                  null, opts.multipv);
                if (!snap.incomplete) emitInfo(opts, fen, snap, false);
              }
            }
          }
        },
        fail: function (reason) { finish(fallbackResult(reason)); },
        /* Deadline totale scaduta: chiudi SUBITO senza ricerca
           sincrona di riserva (la UI ha gia' la sua risposta). */
        abort: function (reason) {
          finish({ bestmove: null, lines: [], engine: 'fallback',
                   timeout: true,
                   error: String(reason && reason.message || reason ||
                                 'timeout totale motore') });
        },
        /* Stop utente con worker appeso (grace scaduta senza
           bestmove): chiusura cancelled, mai timeout/fallback e
           nessun conteggio guasti: l'annullo non e' un guasto. */
        cancel: function () {
          finish({ bestmove: null, lines: [], engine: null,
                   cancelled: true });
        }
      };
      currentSearch = search;

      function setOpt(key, name, value) {
        if (appliedOpts[key] === value) return;
        worker.postMessage('setoption name ' + name + ' value ' + value);
        appliedOpts[key] = value;
      }
      try {
        /* Hash: 64 MB in piena forza, 32 normale (mobile: con Maia
           ONNX in RAM, 128 MB di hash WASM sono memoria sprecata); mai oltre il max
           dichiarato dal motore (fallback sicuro su build piccole).
           Il confronto e' sul valore effettivo: tornando ai bot la
           ricerca normale richiede 32 e l'hash viene ripristinato. */
        var hashWanted = opts.hash != null ? opts.hash : 32;
        if (hashMaxMb) hashWanted = Math.min(hashWanted, hashMaxMb);
        setOpt('hash', 'Hash', Math.max(1, hashWanted));
        setOpt('multipv', 'MultiPV', opts.multipv);
        setOpt('skill', 'Skill Level', opts.skill != null ? opts.skill : 20);
        if (opts.elo != null) {
          setOpt('limit', 'UCI_LimitStrength', 'true');
          setOpt('elo', 'UCI_Elo', opts.elo);
        } else {
          setOpt('limit', 'UCI_LimitStrength', 'false');
        }
        worker.postMessage('position fen ' + fen);
        var go = 'go movetime ' + opts.movetime;
        if (opts.depth) go += ' depth ' + opts.depth;
        worker.postMessage(go);
      } catch (e) {
        onWorkerError();
        return;
      }

      /* Utente ha annullato (stop) e Stockfish e' appeso oltre la
         deadline dura: chiusura cancelled, MAI fallback/timeout e
         nessun failures++ (l'annullo non e' un guasto motore; prima
         il timer duro vinceva sulla grace di stop() e consegnava
         un fallback timeout contando un guasto). Il worker appeso
         va comunque ucciso, o la prossima ricerca partirebbe su un
         worker ancora occupato dalla vecchia. */
      function finishStoppedHung() {
        killWorker();
        if (engineMode !== 'fallback') engineMode = null;
        initPromise = null;
        finish({ bestmove: null, lines: [], engine: null,
                 cancelled: true });
      }
      hardTimer = setTimeout(function () {
        if (settled) return;
        if (search.stopped) { finishStoppedHung(); return; }
        /* Stockfish non ha risposto: stop + breve grazia, poi riavvio. */
        try { worker && worker.postMessage('stop'); } catch (e) { /* ignora */ }
        stopTimer = setTimeout(function () {
          if (settled) return;
          /* Stop arrivato durante la grazia del timer duro. */
          if (search.stopped) { finishStoppedHung(); return; }
          killWorker();
          failures++;
          engineMode = failures >= 2 ? 'fallback' : null;
          initPromise = null;
          finish(fallbackResult(engineError('search-timeout', 'timeout ricerca Stockfish')));
        }, 400);
      }, opts.movetime + clamp(opts.movetime, 600, 1500));
    });
  }

  /* ================================================================
   * Coda seriale: una ricerca alla volta.
   * stop() annulla le richieste in coda e quella in corso: la
   * Promise attiva si chiude cancelled (mai col risultato parziale,
   * anche se Stockfish risponde bestmove con linee complete).
   * ================================================================ */
  var queueChain = Promise.resolve();
  var generation = 0;
  var activeOp = null; /* operazione in esecuzione (per l'abort) */
  var pendingOps = []; /* ctx in coda: stop() li chiude subito */

  /* Uccide worker/init/search dell'operazione corrente: nessuna
     ricerca zombie deve tenere occupata la coda o rispondere per
     una posizione vecchia. initGen++ invalida handshake/fetch in
     corso (i loro catch vedono gen cambiata e non toccano stato). */
  function abortCurrentOperation(reason, callerDeadline, userStop) {
    initGen++;
    var search = currentSearch;
    currentSearch = null;
    killWorker(reason);
    if (userStop && search && search.cancel) search.cancel();
    else if (search && search.abort) search.abort(reason);
    else if (search) search.fail(reason);
    engineMode = null;
    initPromise = null;
    /* Stop utente: worker/init uccisi per liberare subito la coda,
       ma NON e' un guasto motore: niente failures++ (niente
       fallback sticky) e niente nota 'fallback' in UI. La prossima
       operazione riavvia l'handshake da zero. */
    if (userStop) return;
    /* Deadline esplicita del chiamante (es. anti-blunder 6 s durante
       compilazione WASM lenta) o interna bot/Max (bestMoveForLevel/
       bestMoveFull): il motore puo' essere sano, non contarla come
       guasto o due abort buttano in fallback sticky. analyze senza
       deadlineMs esplicita resta callerDeadline=false: la sua
       deadline di default copre movetime+avvio+coda con margine,
       scaderla e' un guasto vero e conta. */
    if (!callerDeadline) failures = Math.min(failures + 1, 2);
    noteEngine('fallback', reason, 'timeout');
  }

  /* Coda seriale con DEADLINE DURA TOTALE (attesa in coda + init +
     ricerca), misurata dall'accodamento. Alla scadenza:
       - in coda: risolve col valore di timeout, senza toccare
         l'operazione altrui in corso;
       - in esecuzione: abort worker/init/search, risolve col
         valore di timeout e libera la coda subito, anche se la
         Promise interna (fetch/handshake zombie) si chiude dopo.
     timeoutValue: valore o funzione che lo produce (fallback
     sincrono breve, cosi' bot/Max hanno sempre una mossa legale). */
  function enqueue(fn, cancelledValue, deadlineMs, timeoutValue, callerDeadline) {
    var gen = generation;
    var ctx = {
      gen: gen,
      aborted: false,
      /* stop() utente sull'operazione attiva: la deadline dura che
         scade durante la grace di stop (800 ms) deve chiudere
         cancelled, mai consegnare il valore di timeout (fallback
         con bestmove usabile) a chi ha annullato. */
      userStopped: false,
      deadlineAt: Date.now() + (deadlineMs || 12000)
    };
    var settled = false;
    var timer = null;
    var resolveOuter;
    var outer = new Promise(function (resolve) { resolveOuter = resolve; });
    function settle(value) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (activeOp === ctx) activeOp = null;
      var pi = pendingOps.indexOf(ctx);
      if (pi >= 0) pendingOps.splice(pi, 1);
      resolveOuter(value);
    }
    ctx.cancelQueued = function () { settle(cancelledValue); };
    /* Stop utente sull'operazione ATTIVA (init appeso o ricerca che
       ignora lo stop UCI): chiude subito la Promise esterna col
       valore cancelled e libera la coda, anche se la Promise
       interna zombie (fetch/handshake) si chiude dopo; i suoi
       controlli di generazione le impediscono di toccare lo stato.
       Stesso schema della deadline dura qui sotto. */
    ctx.cancelActive = function () {
      ctx.userStopped = true;
      settle(cancelledValue);
    };
    pendingOps.push(ctx);
    function timeoutResult() {
      try {
        return typeof timeoutValue === 'function'
          ? timeoutValue() : (timeoutValue !== undefined
              ? timeoutValue : cancelledValue);
      } catch (e) { return cancelledValue; }
    }
    timer = setTimeout(function () {
      if (settled) return;
      ctx.aborted = true;
      var wasActive = activeOp === ctx;
      /* Stop utente intervenuto prima della deadline (tipicamente
         durante la grace di 800 ms in attesa della bestmove, con
         worker appeso): vince l'annullo, non il timeout. Niente
         timeoutResult() (fallback con bestmove usabile per
         bot/Max, timeout per analyze), niente failures: chiusura
         cancelled come stop/terminate. Il controllo di generazione
         copre anche stop arrivati senza flag sul ctx attivo. */
      if (ctx.userStopped || gen !== generation) {
        settle(cancelledValue);
        if (wasActive) abortCurrentOperation(engineError('cancelled',
          'operazione annullata dall\'utente'), false, true);
        return;
      }
      var reason = engineError('timeout',
        'timeout totale motore (' +
        Math.round((deadlineMs || 12000) / 1000) +
        ' s: attesa+avvio+ricerca)');
      /* Prima la risposta alla UI, poi la pulizia: un eventuale
         fallback sincrono nel valore di timeout e' breve/budgetato. */
      settle(timeoutResult());
      if (wasActive) abortCurrentOperation(reason, callerDeadline);
    }, deadlineMs || 12000);
    function run() {
      if (settled || ctx.aborted) return;
      if (gen !== generation) { settle(cancelledValue); return; }
      activeOp = ctx;
      var inner;
      try { inner = fn(ctx); }
      catch (e) { settle(cancelledValue); return; }
      Promise.resolve(inner).then(settle, function () {
        settle(cancelledValue);
      });
    }
    queueChain = queueChain.then(run, run).then(function () {
      /* La catena avanza quando l'operazione esterna si chiude
         (anche per deadline), non quando lo zombie interno finisce. */
      return outer;
    });
    return outer;
  }

  function opAborted(ctx) {
    return !!(ctx && (ctx.aborted || Date.now() > ctx.deadlineAt));
  }

  /* stop()/terminate() durante l'handshake: la generazione cambia
     mentre ensureStockfish attende; senza ricontrollo la ricerca
     partirebbe comunque e risolverebbe con una bestmove invece
     di 'cancelled'. */
  function opCancelled(ctx) {
    return !!(ctx && ctx.gen != null && ctx.gen !== generation);
  }

  function normalizeOpts(opts) {
    opts = opts || {};
    return {
      movetime: clamp(Math.round(isNum(opts.movetime) ? opts.movetime : 800), 10, 30000),
      multipv: clamp(Math.round(isNum(opts.multipv) ? opts.multipv : 3), 1, 20),
      skill: isNum(opts.skill) ? clamp(Math.round(opts.skill), 0, 20) : null,
      elo: isNum(opts.elo) ? clamp(Math.round(opts.elo), 1320, 3190) : null,
      depth: isNum(opts.depth) ? clamp(Math.round(opts.depth), 1, 40) : null,
      /* hash normale 32 MB; la piena forza passa 64. Il timer duro
         in stockfishAnalyze scala con movetime (fino a 30 s qui),
         quindi analyze a 10 s non va in falso timeout. */
      hash: isNum(opts.hash) ? clamp(Math.round(opts.hash), 1, 1024) : 32,
      full: !!opts.full,
      deadlineMs: isNum(opts.deadlineMs)
        ? clamp(Math.round(opts.deadlineMs), 500, 60000)
        : (isNum(opts.timeoutMs)
            ? clamp(Math.round(opts.timeoutMs), 500, 60000) : null),
      onInfo: typeof opts.onInfo === 'function' ? opts.onInfo : null
    };
  }

  /* Validazione + posizione terminale. Ritorna un risultato pronto
   * oppure null se si puo' analizzare. */
  function preCheck(fen) {
    var Chess = chessCtor();
    if (Chess) {
      try { new Chess(fen); }
      catch (e) {
        return { bestmove: null, lines: [], engine: null,
                 error: 'Posizione non valida' };
      }
    }
    try {
      var st = parseFen(fen);
      var info = materialInfo(st);
      var moves = legalMoves(st);
      if (!moves.length) {
        return { bestmove: null, lines: [], engine: null,
                 terminal: inCheck(st, st.turn) ? 'checkmate' : 'stalemate' };
      }
      if (info.insufficient || (st.half >= 100 && !hasMateIn1(st, moves))) {
        return { bestmove: null, lines: [], engine: null,
                 terminal: 'draw' };
      }
    } catch (e) {
      return { bestmove: null, lines: [], engine: null,
               error: String(e && e.message || e) };
    }
    return null;
  }

  async function analyzeRaw(fen, opts, ctx) {
    var o = normalizeOpts(opts);
    var pre = preCheck(fen);
    if (pre) return pre;
    var mode = await ensureStockfish('analyze', ctx);
    if (opCancelled(ctx))
      return { bestmove: null, lines: [], engine: null, cancelled: true };
    if (opAborted(ctx))
      return { bestmove: null, lines: [], engine: 'fallback',
               timeout: true, error: 'timeout totale motore' };
    if (mode === 'stockfish' && worker) return stockfishAnalyze(fen, o);
    noteEngine('fallback', lastEngineErr || engineError('worker', 'Stockfish non disponibile'));
    try { return fallbackAnalyzeSync(fen, o); }
    catch (e) {
      return { bestmove: null, lines: [], engine: 'fallback',
               error: String(e && e.message || e) };
    }
  }

  function analyze(fen, opts) {
    var o = normalizeOpts(opts);
    /* Deadline dura totale: deve SEMPRE coprire movetime + avvio
       worker (compilazione WASM su telefono) + attesa in coda.
       Prima era fissa a 12 s: con analisi da 10 s/posizione e init
       lento scadeva a ogni posizione, abortiva e uccideva il
       worker, e la posizione dopo ricominciava da capo (loop:
       12 s a posizione in fallback, analisi apparentemente ferma).
       opts.deadlineMs esplicita (anti-blunder UI: 6 s) resta sovrana. */
    var deadline = o.deadlineMs || Math.max(12000, o.movetime + 10000);
    return enqueue(function (ctx) { return analyzeRaw(fen, opts, ctx); },
      { bestmove: null, lines: [], engine: null, cancelled: true },
      deadline,
      function () {
        noteEngine('fallback',
          engineError('timeout', 'timeout totale motore (' +
            Math.round(deadline / 1000) + ' s)'), 'timeout');
        try {
          var r = fallbackAnalyzeSync(fen, {
            multipv: o.multipv, movetime: Math.min(o.movetime, 1000),
            onInfo: o.onInfo
          });
          r.timeout = true;
          return r;
        } catch (e) {
          return { bestmove: null, lines: [], engine: 'fallback',
                   timeout: true, error: String(e && e.message || e) };
        }
      }, !!o.deadlineMs);
  }

  /* ================================================================
   * Mossa per livello, con errori umani controllati sotto 1400
   * ================================================================ */
  function interp(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (var i = 1; i < points.length; i++) {
      if (x <= points[i][0]) {
        var x0 = points[i - 1][0], y0 = points[i - 1][1];
        var x1 = points[i][0], y1 = points[i][1];
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      }
    }
    return points[points.length - 1][1];
  }
  /* Selezione debole a fasce di perdita win% (punti percentuali):
       buona <=5, imprecisione 5-10, errore 10-20, blunder >20.
     Prima si estrae la fascia con probabilita' per livello, poi la
     mossa dentro la fascia (softmax sulla perdita). Cosi' anche in
     posizioni tranquille — dove le top-10 perdono tutte <2 punti —
     un 600 sbaglia spesso davvero, perche' il pool e' ampio
     (Stockfish MultiPV 20, fallback tutte le mosse legali) e le
     fasce errore/blunder vengono estratte con probabilita' esplicita.
     Se una fascia e' vuota in questa posizione, le probabilita' si
     rinormalizzano sulle fasce disponibili. */
  var BAND_PROB = [ /* [elo, buona, imprecisione, errore, blunder] */
    [600, 0.38, 0.24, 0.20, 0.18],
    [800, 0.48, 0.25, 0.17, 0.10],
    [1000, 0.58, 0.19, 0.15, 0.08],
    [1200, 0.70, 0.17, 0.09, 0.04],
    [1300, 0.76, 0.14, 0.065, 0.035],
    [1500, 0.86, 0.09, 0.035, 0.015],
    [1800, 0.96, 0.032, 0.007, 0.001],
    [2000, 0.98, 0.018, 0.002, 0],
    [2200, 0.992, 0.007, 0.001, 0],
    [2400, 0.997, 0.0025, 0.0005, 0],
    [2800, 1, 0, 0, 0]
  ];
  /* Temperatura dentro la fascia: piu' alta = scelta piu' uniforme. */
  var TEMP = [[600, 9], [800, 7], [1000, 5.5], [1200, 4],
              [1400, 2.6], [1800, 1.2], [2000, 1.0], [2200, 0.7],
              [2400, 0.5], [2800, 0.35]];
  /* Perdita massima (punti win%) accettabile per una mossa scelta:
     evita catastrofi assurde ai livelli medio-alti. */
  var MAXLOSS = [[600, 100], [800, 78], [1000, 68], [1200, 60],
                 [1400, 52], [1800, 38], [2000, 30], [2200, 22],
                 [2400, 16], [2800, 10]];

  function bandProbs(level) {
    var out = [0, 0, 0, 0];
    for (var b = 0; b < 4; b++) {
      out[b] = interp(BAND_PROB.map(function (r) { return [r[0], r[b + 1]]; }), level);
    }
    var sum = out.reduce(function (a, x) { return a + x; }, 0) || 1;
    return out.map(function (x) { return x / sum; });
  }
  function bandOf(loss) {
    return loss <= 5 ? 0 : (loss <= 10 ? 1 : (loss <= 20 ? 2 : 3));
  }

  function lineWinPctForMover(line, turn) {
    if (line.mate != null) {
      var moverMate = turn === 'w' ? line.mate : -line.mate;
      return moverMate > 0 ? 100 : 0;
    }
    if (line.cp == null) return 50;
    return winPct(turn === 'w' ? line.cp : -line.cp);
  }

  /* Distanza del matto, invisibile alla win% (matto in 1 e in 10
     valgono entrambi 100, matto subito e in 10 entrambi 0): senza
     questo termine un bot personalita' 2000 mancava il matto in 1
     ~46% delle volte scegliendo il matto in 10, e in difesa
     accettava il matto in 1 con prob. non trascurabile. Termine
     additivo sulla effLoss DENTRO la fascia (bande win% invariate),
     scalato col livello: piccolo a 600 (un 600 il matto in 1 lo
     manca davvero), grande a 2000+ (li' lo vede quasi sempre).
       moverMate === 1 : bonus (effLoss ridotta)
       moverMate  >  1 : penalita' crescente con la distanza
       moverMate  <= 0 : penalita' decrescente con |distanza|
                         (ritardare il matto subito vale molto) */
  var MATE_DIST_SCALE = [[600, 0.25], [1000, 0.4], [1400, 0.65],
                         [1800, 0.85], [2000, 1], [2400, 1.2],
                         [2800, 1.4]];
  function mateDistanceTerm(moverMate, level) {
    if (moverMate == null) return 0;
    var scale = interp(MATE_DIST_SCALE, level);
    if (moverMate > 0) {
      return scale * (Math.min(moverMate - 1, 12) * 0.35 -
                      (moverMate === 1 ? 1.2 : 0));
    }
    return scale * 4.5 / Math.max(1, Math.abs(moverMate));
  }

  /* ================================================================
   * Personalita' bot: bias di stile dentro la fascia di perdita.
   * La fascia (buona/imprecisione/errore/blunder) viene estratta
   * come sempre dal livello; lo stile sposta solo la scelta DENTRO
   * la fascia, come bonus in punti win% equivalenti nella softmax.
   * Cosi' un aggressivo 1800 resta un 1800: sceglie tra le mosse
   * buone quella che da' scacco, non regala pezzi per "stile".
   * Bias piu' forte ai bassi livelli, dove la personalita' deve
   * vedersi; quasi invisibile ai livelli alti.
   * ================================================================ */
  var STYLES = ['aggressivo', 'posizionale', 'difensivo', 'tricky', 'finalista'];
  var STYLE_STRENGTH = [[600, 10], [1000, 9], [1300, 7], [1800, 4.5], [2400, 2.5]];

  function validStyle(style) {
    return STYLES.indexOf(style) >= 0 ? style : null;
  }

  function sqFromName(name) {
    return (8 - Number(name[1])) * 8 + FILES.indexOf(name[0]);
  }

  function moveFromUci(st, uci) {
    if (typeof uci !== 'string' || uci.length < 4) return null;
    var from = sqFromName(uci.slice(0, 2)), to = sqFromName(uci.slice(2, 4));
    var promo = uci[4] ? 'nbrq'.indexOf(uci[4]) + 2 : 0;
    var moves = legalMoves(st);
    for (var i = 0; i < moves.length; i++) {
      if (moves[i].from === from && moves[i].to === to &&
          (moves[i].promo || 0) === promo) return moves[i];
    }
    return null;
  }

  /* Caselle attaccate dal pezzo in sq (pseudo-legali: basta per
     forchette, controllo centro, zona del re). */
  function attacksFrom(st, sq) {
    var b = st.board, p = b[sq], out = [];
    if (!p) return out;
    var a = Math.abs(p), r = sq >> 3, f = sq & 7, i, nr, nf, q;
    if (a === 1) {
      nr = r + (p > 0 ? -1 : 1);
      for (i = -1; i <= 1; i += 2) {
        nf = f + i;
        if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) out.push(nr * 8 + nf);
      }
    } else if (a === 2 || a === 6) {
      var offs = a === 2 ? KNIGHT_D : KING_D;
      for (i = 0; i < 8; i++) {
        nr = r + offs[i][0]; nf = f + offs[i][1];
        if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) out.push(nr * 8 + nf);
      }
    } else {
      var dirs = a === 3 ? BISHOP_D : (a === 4 ? ROOK_D : KING_D);
      for (var d = 0; d < dirs.length; d++) {
        nr = r; nf = f;
        while (true) {
          nr += dirs[d][0]; nf += dirs[d][1];
          if (nr < 0 || nr > 7 || nf < 0 || nf > 7) break;
          out.push(nr * 8 + nf);
          q = b[nr * 8 + nf];
          if (q) break;
        }
      }
    }
    return out;
  }

  /* Valore dei pezzi di `color` attaccati e non difesi (in presa). */
  function hangingValue(st, color) {
    var total = 0;
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (!p || (p > 0) !== (color > 0) || Math.abs(p) === 6) continue;
      if (isAttacked(st, sq, -color) && !isAttacked(st, sq, color)) {
        total += VAL[Math.abs(p)];
      }
    }
    return total;
  }

  /* Valore dei pezzi nemici attaccati da `color`, x1.5 se indifesi. */
  function threatenedValue(st, color) {
    var total = 0;
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (!p || (p > 0) === (color > 0) || Math.abs(p) === 6) continue;
      if (isAttacked(st, sq, color)) {
        total += VAL[Math.abs(p)] * (isAttacked(st, sq, -color) ? 1 : 1.5);
      }
    }
    return total;
  }

  function materialOf(st, color) {
    var total = 0;
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (p && (p > 0) === (color > 0) && Math.abs(p) !== 6) {
        total += VAL[Math.abs(p)];
      }
    }
    return total;
  }

  function kingShield(st, color) {
    var ksq = kingSq(st, color), kr = ksq >> 3, kf = ksq & 7, n = 0;
    for (var dr = -1; dr <= 1; dr++) for (var df = -1; df <= 1; df++) {
      var r = kr + dr, f = kf + df;
      if (r < 0 || r > 7 || f < 0 || f > 7) continue;
      if (st.board[r * 8 + f] === color * 1) n++;
    }
    return n;
  }

  function isPassedPawn(st, sq, color) {
    var r = sq >> 3, f = sq & 7;
    var step = color > 0 ? -1 : 1;
    for (var nr = r + step; nr >= 0 && nr < 8; nr += step) {
      for (var df = -1; df <= 1; df++) {
        var nf = f + df;
        if (nf < 0 || nf > 7) continue;
        if (st.board[nr * 8 + nf] === -color * 1) return false;
      }
    }
    return true;
  }

  function distSq(a, b) {
    return Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));
  }

  /* Punteggio grezzo di coerenza con lo stile, circa [-10, 10]. */
  function styleScoreMove(st, m, style) {
    var mover = st.turn, enemy = -mover, b = st.board;
    var piece = b[m.from], a = Math.abs(piece);
    var captured = m.captured || 0;
    var enemyKing = kingSq(st, enemy), ownKing = kingSq(st, mover);
    var hangBefore = hangingValue(st, mover);
    var threatBefore = threatenedValue(st, mover);
    var shieldBefore = kingShield(st, mover);
    var matBefore = materialOf(st, mover) - materialOf(st, enemy);
    var wasAttacked = isAttacked(st, m.from, enemy) && a !== 6;
    var pstGain = pstVal(st, m.promo ? mover * m.promo : piece, m.to) -
                  pstVal(st, piece, m.from);
    var homeRow = mover > 0 ? 7 : 0;
    var development = (a === 2 || a === 3) && (m.from >> 3) === homeRow;
    var castling = !!(m.flags & 4);
    var info = materialInfo(st);
    var endgame = info.nonPawn <= 2600 || info.queens === 0;

    var undo = makeMove(st, m);
    var givesCheck = inCheck(st, enemy);
    var destAttacked = isAttacked(st, m.to, enemy);
    var hangAfter = hangingValue(st, mover);
    var threatAfter = threatenedValue(st, mover);
    var shieldAfter = kingShield(st, mover);
    var movedAttacks = attacksFrom(st, m.to);
    var forkTargets = 0, forkValue = 0, kingZone = 0, centerCtrl = 0;
    var center = [27, 28, 35, 36]; /* d5 e5 d4 e4 */
    for (var i = 0; i < movedAttacks.length; i++) {
      var tsq = movedAttacks[i], tp = b[tsq];
      if (tp && (tp > 0) !== (mover > 0) && Math.abs(tp) !== 6) {
        forkTargets++; forkValue += VAL[Math.abs(tp)];
      }
      if (distSq(tsq, enemyKing) <= 1) kingZone++;
      if (center.indexOf(tsq) >= 0) centerCtrl++;
    }
    var onCenter = center.indexOf(m.to) >= 0;
    /* colonna aperta/semiaperta per torre o donna */
    var openFile = false;
    if (a === 4 || a === 5) {
      openFile = true;
      for (var r = 0; r < 8; r++) {
        if (b[r * 8 + (m.to & 7)] === mover * 1) { openFile = false; break; }
      }
    }
    var passed = a === 1 && isPassedPawn(st, m.to, mover);
    var pawnWeak = false;
    if (a === 1) {
      var doubled = false, isolated = true;
      for (var r2 = 0; r2 < 8; r2++) {
        if (r2 !== (m.to >> 3) && b[r2 * 8 + (m.to & 7)] === mover * 1) doubled = true;
        for (var df2 = -1; df2 <= 1; df2 += 2) {
          var nf2 = (m.to & 7) + df2;
          if (nf2 >= 0 && nf2 < 8 && b[r2 * 8 + nf2] === mover * 1) isolated = false;
        }
      }
      pawnWeak = doubled || isolated;
    }
    var pawnShieldPush = a === 1 && distSq(m.from, ownKing) <= 1;
    var sacrifice = destAttacked && VAL[a] > (captured ? VAL[captured] : 0) + 50;
    var discoveredCheck = givesCheck &&
      movedAttacks.indexOf(enemyKing) < 0;
    var kingToCenter = a === 6 &&
      distSq(m.to, 27) + distSq(m.to, 36) < distSq(m.from, 27) + distSq(m.from, 36);
    var proximityGain = distSq(m.from, enemyKing) - distSq(m.to, enemyKing);
    var kingFlankPawn = a === 1 &&
      Math.abs((m.to & 7) - (enemyKing & 7)) <= 1 &&
      ((mover > 0 && (m.to >> 3) <= 3) || (mover < 0 && (m.to >> 3) >= 4));
    unmakeMove(st, m, undo);

    var s = 0;
    if (style === 'aggressivo') {
      if (givesCheck) s += 3;
      if (captured) s += Math.min(2, VAL[captured] / 100 * 0.5);
      if (sacrifice && (givesCheck || forkTargets > 0 || kingZone > 0)) s += 2;
      s += Math.max(-1.5, Math.min(2.5, proximityGain * 0.7));
      s += Math.min(2, kingZone * 0.5);
      if (kingFlankPawn) s += 1.5;
      if (m.promo) s += 1;
      if (castling) s -= 0.5;
    } else if (style === 'posizionale') {
      if (development) s += 2;
      if (castling) s += 2.5;
      if (onCenter) s += 1.5;
      s += Math.min(1.5, centerCtrl * 0.4);
      if (openFile) s += 1.5;
      s += Math.max(-1.5, Math.min(2, pstGain / 50));
      if (captured && VAL[captured] >= VAL[a]) s += 0.5;
      else if (captured) s -= 0.4; /* non aprire linee gratis */
      if (sacrifice) s -= 2;
      if (pawnWeak) s -= 1;
    } else if (style === 'difensivo') {
      s += Math.max(-2, Math.min(4, (hangBefore - hangAfter) / 100 * 1.5));
      if (wasAttacked && !destAttacked) s += 1.5;
      if (castling) s += 2;
      s += (shieldAfter - shieldBefore) * 1.2;
      if (captured && matBefore >= 100) s += 2; /* scambia da vantaggio */
      if (pawnWeak) s -= 2;
      if (pawnShieldPush) s -= 1.5;
      if (sacrifice) s -= 2.5;
      if (givesCheck) s += 0.5;
    } else if (style === 'tricky') {
      s += Math.max(-1, Math.min(3.5, (threatAfter - threatBefore) / 100));
      if (forkTargets >= 2) s += 2.5 + Math.min(1.5, forkValue / 400);
      if (discoveredCheck) s += 3;
      else if (givesCheck) s += 1.5;
      if (sacrifice && (forkTargets > 0 || givesCheck || threatAfter > threatBefore)) s += 1.5;
      if (captured) s += 0.5;
    } else if (style === 'finalista') {
      if (captured === 5) s += 4; /* via le donne */
      else if (captured && matBefore >= -50) s += 1.5; /* semplifica */
      if (kingToCenter) s += endgame ? 2.5 : 0.5;
      if (passed) s += 2.5;
      if (a === 1 && ((mover > 0 && (m.to >> 3) <= 2) ||
                      (mover < 0 && (m.to >> 3) >= 5))) s += 1;
      if (openFile) s += 1;
      if (a === 5 && !captured && !endgame) s -= 0.5;
      if (m.promo) s += 2;
    }
    return Math.max(-10, Math.min(10, s));
  }

  function styleBonus(fen, uci, style, level) {
    style = validStyle(style);
    if (!style) return 0;
    try {
      var st = parseFen(fen);
      var m = moveFromUci(st, uci);
      if (!m) return 0;
      var raw = styleScoreMove(st, m, style);
      return raw / 10 * interp(STYLE_STRENGTH, level);
    } catch (e) { return 0; }
  }

  function pickWeakMove(result, fen, level, style) {
    var turn = turnOfFen(fen);
    var lines = (result.lines || []).filter(function (l) {
      return l.pv && l.pv.length;
    });
    if (!lines.length) return result.bestmove || null;
    if (lines.length === 1) return lines[0].pv[0];
    var scored = lines.map(function (l) {
      var moverMate = l.mate == null ? null : (turn === 'w' ? l.mate : -l.mate);
      return { uci: l.pv[0], wp: lineWinPctForMover(l, turn), moverMate: moverMate };
    });
    var bestWp = Math.max.apply(null, scored.map(function (s) { return s.wp; }));
    scored.forEach(function (s) { s.loss = bestWp - s.wp; });
    var maxLoss = interp(MAXLOSS, level);
    var pool = scored.filter(function (s) {
      if (s.loss > maxLoss) return false;
      /* non regalare matto in 1 da 800 in su, quasi mai nemmeno sotto */
      if (level >= 800 && s.moverMate === -1 && bestWp > 0) return false;
      return true;
    });
    if (!pool.length) pool = [scored[0]];

    /* 1) estrai la fascia tra quelle presenti nella posizione */
    var probs = bandProbs(level);
    var bands = [[], [], [], []];
    pool.forEach(function (s) { bands[bandOf(s.loss)].push(s); });
    var avail = bands.map(function (b, i) { return b.length ? probs[i] : 0; });
    var totP = avail.reduce(function (a, x) { return a + x; }, 0);
    var bandIdx = 0;
    if (totP > 0) {
      var r = Math.random() * totP;
      for (var i = 0; i < 4; i++) {
        r -= avail[i];
        if (r <= 0 && bands[i].length) { bandIdx = i; break; }
        if (i === 3) bandIdx = bands[3].length ? 3 : bandIdx;
      }
      if (!bands[bandIdx].length) {
        /* fallback numerico: prima fascia disponibile */
        bandIdx = bands.findIndex(function (b) { return b.length; });
      }
    }
    var inBand = bands[bandIdx];

    /* 2) dentro la fascia, softmax sulla perdita: preferisce gli
       errori "umani" (appena sopra soglia) alle catastrofi.
       Con personalita', la perdita effettiva si riduce del bonus
       di stile (punti win% equivalenti): la fascia estratta non
       cambia mai, cambia solo quale mossa della fascia esce. */
    var temp = interp(TEMP, level);
    style = validStyle(style);
    var stForStyle = null;
    if (style) {
      try { stForStyle = parseFen(fen); } catch (e) { stForStyle = null; }
    }
    inBand.forEach(function (s) {
      s.effLoss = s.loss + mateDistanceTerm(s.moverMate, level);
      if (style && stForStyle) {
        var m = moveFromUci(stForStyle, s.uci);
        if (m) {
          s.effLoss -= styleScoreMove(stForStyle, m, style) / 10 *
            interp(STYLE_STRENGTH, level);
        }
      }
    });
    var bandMin = Math.min.apply(null, inBand.map(function (s) { return s.effLoss; }));
    var weights = inBand.map(function (s) {
      var w = Math.exp(-(s.effLoss - bandMin) / temp);
      if (s.moverMate === -1) w *= 0.12; /* matto regalato: rarissimo */
      return w;
    });
    var total = weights.reduce(function (a, b) { return a + b; }, 0);
    var r2 = Math.random() * total;
    for (var j = 0; j < inBand.length; j++) {
      r2 -= weights[j];
      if (r2 <= 0) return inBand[j].uci;
    }
    return inBand[inBand.length - 1].uci;
  }

  async function bestMoveRaw(fen, levelElo, style, ctx) {
    var level = clamp(Math.round(isNum(levelElo) ? levelElo : 1300), 600, 2800);
    style = validStyle(style);
    var pre = preCheck(fen);
    if (pre) return null;
    var mode = await ensureStockfish('bestmove', ctx);
    if (opCancelled(ctx)) return null;
    if (opAborted(ctx)) return null;

    /* Senza personalita' i livelli alti usano l'Elo nativo Stockfish
       (multipv 1). Con personalita' serve un pool di candidate anche
       li': MultiPV 20 a tempo/profondita' da livello alto, poi la
       stessa selezione a fasce (a 2000+: 98% fascia buona). */
    if (mode === 'stockfish' && level >= 1400 && !style) {
      var mt = level >= 2400 ? 1000 : (level >= 2000 ? 700 : 500);
      var res = await analyzeRaw(fen, { movetime: mt, multipv: 1, elo: level }, ctx);
      if (res.cancelled) return null; /* stop: nessuna mossa consegnata */
      return res.bestmove || null;
    }
    if (mode === 'fallback' && level >= 2000 && !style) {
      var resF = await analyzeRaw(fen, { multipv: 1 }, ctx);
      if (resF.cancelled) return null;
      return resF.bestmove || null;
    }
    /* Livelli bassi (o fallback sotto 2000): pool AMPIO + scelta a
       fasce di perdita win% (vedi pickWeakMove). Con le sole top-10
       in posizione tranquilla non esistono errori da scegliere e i
       livelli risultavano indistinguibili. Profondita'/tempo ridotti
       ai bassi livelli: il bot "vede" meno lontano, come un umano. */
    var weak;
    if (mode === 'stockfish') {
      var depthCap = level < 800 ? 6 : (level < 1000 ? 7 :
                     (level < 1100 ? 8 : (level < 1200 ? 9 :
                     (level < 1300 ? 10 : (level < 1800 ? 11 :
                     (level < 2000 ? 13 : (level < 2200 ? 15 :
                     (level < 2400 ? 17 : 19))))))));
      var movetime = level < 900 ? 150 : (level < 1200 ? 250 :
                     (level < 1800 ? 350 : (level < 2000 ? 500 :
                     (level < 2200 ? 700 : (level < 2400 ? 900 : 1200)))));
      weak = await analyzeRaw(fen, {
        movetime: movetime, multipv: 20, depth: depthCap
      }, ctx);
    } else {
      /* fallback: valuta TUTTE le mosse legali a profondita' ridotta */
      var legalCount = 20;
      try { legalCount = legalMoves(parseFen(fen)).length; } catch (e) { /* preCheck ha gia' validato */ }
      /* 1100-1999 a depth 3 col pool ampio non completava mai i
         400 ms in mediogioco: punteggi misti e freeze pieno a ogni
         mossa. Depth 2 completa (coerente, ~100 ms tipici) e la
         calibrazione a fasce di perdita resta quella: cambia la
         precisione dei punteggi, non le probabilita' per livello.
         2000+ con personalita': depth 4 tentata in iterativo
         (fallbackAnalyzeSync tiene l'ultima iterazione completa). */
      var fbDepth = level < 2000 ? 2 : 4;
      noteEngine('fallback', lastEngineErr || engineError('worker', 'Stockfish non disponibile'));
      try {
        /* movetime esplicito: senza, il default sincrono e' 1200 ms
           di freeze UI. La selezione a fasce non richiede precisione
           da analisi: 400 ms bastano a ordinare le candidate. */
        weak = fallbackAnalyzeSync(fen, {
          multipv: legalCount, depth: fbDepth, movetime: 400
        });
      } catch (e) {
        return null;
      }
    }
    if (weak && weak.cancelled) return null; /* stop: nessuna mossa */
    if (weak && weak.engine) noteEngine(weak.engine, weak.engine === 'fallback' ? lastEngineErr : null);
    if (!weak.bestmove && !(weak.lines && weak.lines.length)) return null;
    return pickWeakMove(weak, fen, level, style);
  }

  function bestMoveForLevel(fen, levelElo, style) {
    /* Deadline dura 12 s: al timeout una mossa legale dal fallback
       debole, mai null/stuck in partita. callerDeadline=true: e'
       una deadline interna anti-blocco (avvio/compilazione WASM
       lenta inclusa), non un guasto motore: due timeout di avvio
       non devono contare come failures verso il fallback sticky.
       I veri crash contano ancora (incomplete, search-timeout,
       onerror incrementano failures nei loro percorsi). */
    return enqueue(
      function (ctx) { return bestMoveRaw(fen, levelElo, style, ctx); },
      null, 12000,
      function () {
        noteEngine('fallback',
          engineError('timeout', 'timeout totale motore (12 s)'), 'timeout');
        try {
          var legalCount = legalMoves(parseFen(fen)).length;
          if (!legalCount) return null;
          var level = clamp(Math.round(isNum(levelElo) ? levelElo : 1300),
                            600, 2800);
          /* Deadline gia' scaduta: 400 ms sincroni, non 1000, o il
             recupero dal timeout congela la UI un altro secondo.
             Pool ampio a depth 3: fallbackAnalyzeSync lo gira in
             iterativo e tiene l'ultima iterazione completa, mai
             punteggi misti parziali/statici. */
          var weak = fallbackAnalyzeSync(fen, {
            multipv: legalCount, depth: level < 1100 ? 2 : 3,
            movetime: 400
          });
          return pickWeakMove(weak, fen, level, validStyle(style)) ||
                 weak.bestmove || null;
        } catch (e) { return null; }
      }, true); /* callerDeadline: vedi sopra, non e' un guasto */
  }

  /* ================================================================
   * Piena forza: Skill 20, nessun limite Elo, Hash 64 MB, MultiPV 1.
   * Ritorna {uci, bestmove, cp, mate, depth, pv, engine, movetime}
   * con cp/mate dal punto di vista del Bianco (come analyze).
   * uci/bestmove null se terminale o posizione non valida
   * (terminal/error presenti in quel caso). Sul fallback JS:
   * approfondimento iterativo entro 1,5 s sincroni (cap anti-freeze
   * UI, anche se l'utente ha scelto 10 s: quelli valgono solo per
   * Stockfish vero), engine:'fallback' + degraded dichiarato,
   * mai spacciato per Stockfish.
   * ================================================================ */
  function fullShape(res, movetime) {
    var line = res && res.lines && res.lines.length ? res.lines[0] : null;
    var uci = (res && res.bestmove) || (line && line.pv && line.pv[0]) || null;
    /* bestmove senza linea con punteggio (bestmoveUnscored da
       collectLines): lines[0] e' un'ALTRA mossa valutata, il suo
       cp/mate/pv non sono della bestmove consegnata. Attribuirglieli
       mostrava una valutazione inventata per quella mossa: cp/mate
       null, pv = sola bestmove, degraded resta dichiarato sotto. */
    var lineIsUci = !!(line && line.pv && line.pv[0] === uci);
    var out = {
      uci: uci,
      bestmove: uci,
      cp: lineIsUci && line.cp != null ? line.cp : null,
      mate: lineIsUci && line.mate != null ? line.mate : null,
      depth: lineIsUci && line.depth ? line.depth : 0,
      pv: lineIsUci && line.pv.length ? line.pv.slice()
        : (uci ? [uci] : []),
      engine: res && 'engine' in res ? res.engine
        : (engineMode || 'fallback'),
      bound: !!(lineIsUci && line.bound),
      degraded: !!(res && (res.degraded || res.bestmoveUnscored)),
      movetime: movetime
    };
    if (res && res.terminal) out.terminal = res.terminal;
    if (res && res.error) out.error = res.error;
    if (res && res.cancelled) out.cancelled = true;
    if (res && res.timeout) out.timeout = true;
    return out;
  }

  async function bestMoveFullRaw(fen, movetimeMs, ctx) {
    var mt = clamp(Math.round(isNum(movetimeMs) ? movetimeMs : 3000),
                   100, 30000);
    var pre = preCheck(fen);
    if (pre) return fullShape(pre, mt);
    var mode = await ensureStockfish('bestmove', ctx);
    if (opCancelled(ctx))
      return fullShape({ bestmove: null, lines: [], engine: null,
                         cancelled: true }, mt);
    if (opAborted(ctx))
      return fullShape({ bestmove: null, lines: [], engine: 'fallback',
                         timeout: true }, mt);
    if (mode === 'stockfish' && worker) {
      var res = await analyzeRaw(fen, {
        movetime: mt, multipv: 1, skill: 20, hash: 64, full: true
      }, ctx);
      return fullShape(res, mt);
    }
    noteEngine('fallback', lastEngineErr || engineError('worker', 'Stockfish non disponibile'));
    /* Fallback onesto: iterazioni a profondita' crescente, si tiene
       l'ultima completata entro il budget; quella che lo esaurisce
       viene scartata (risultati parziali alla radice). Budget
       sincrono cappato a 1,5 s: oltre congela la UI. */
    var budget = Math.min(mt, 1500);
    var deadline = Date.now() + budget;
    var best = null;
    for (var d = 3; d <= 6; d++) {
      var remaining = deadline - Date.now();
      if (best && remaining <= 50) break;
      var r;
      try {
        r = fallbackAnalyzeSync(fen, {
          multipv: 1, depth: d, full: true,
          movetime: Math.max(200, remaining)
        });
      } catch (e) {
        if (best) break;
        return fullShape({ bestmove: null, lines: [], engine: 'fallback',
                           error: String(e && e.message || e) }, mt);
      }
      if (r.exhausted && best) break;
      best = r;
      if (r.exhausted) break;
      /* matto forzato a favore di chi muove: inutile approfondire */
      var bl = r.lines && r.lines[0];
      if (bl && bl.mate != null &&
          ((fen.split(/\s+/)[1] === 'b') === (bl.mate < 0))) break;
    }
    /* Budget richiesto oltre il cap sincrono: degraded onesto,
       l'etichetta fallback da sola non dice che il tempo e' tagliato. */
    if (best && mt > budget) best.degraded = true;
    return fullShape(best, mt);
  }

  function bestMoveFull(fen, movetimeMs) {
    var mt = clamp(Math.round(isNum(movetimeMs) ? movetimeMs : 3000),
                   100, 30000);
    /* Deadline dura: tempo di calcolo scelto + 3 s per avvio/coda.
       callerDeadline=true come bestMoveForLevel: timeout di avvio/
       compilazione WASM non e' un guasto motore (niente failures
       verso il fallback sticky); crash veri contano nei loro
       percorsi (incomplete/search-timeout/onerror). */
    return enqueue(function (ctx) { return bestMoveFullRaw(fen, mt, ctx); },
      fullShape({ bestmove: null, lines: [], cancelled: true,
                  engine: null }, mt),
      mt + 3000,
      function () {
        noteEngine('fallback',
          engineError('timeout', 'timeout totale motore (' +
            Math.round((mt + 3000) / 1000) + ' s)'), 'timeout');
        try {
          var r = fallbackAnalyzeSync(fen, {
            multipv: 1, depth: 3, movetime: Math.min(mt, 1500)
          });
          r.timeout = true;
          return fullShape(r, mt);
        } catch (e) {
          return fullShape({ bestmove: null, lines: [],
                             engine: 'fallback', timeout: true,
                             error: String(e && e.message || e) }, mt);
        }
      }, true); /* callerDeadline: vedi sopra, non e' un guasto */
  }

  /* ================================================================
   * stop / terminate
   * ================================================================ */
  function cancelQueuedOps() {
    /* Chiude subito le richieste in coda (non quella attiva): prima
       si chiudevano solo quando la catena le raggiungeva, cioe' dopo
       la fine dell'operazione attiva anche se appesa. */
    pendingOps.slice().forEach(function (ctx) {
      if (ctx !== activeOp && ctx.cancelQueued) ctx.cancelQueued();
    });
  }
  /* Grace per la bestmove dopo uno stop UCI: Stockfish sano
     risponde in pochi ms e il worker resta vivo (niente
     ricompilazione WASM a ogni cambio schermata); oltre, il worker
     e' appeso e va ucciso o la Promise si chiuderebbe solo alla
     deadline dura (12 s+) tenendo bloccata la coda. */
  var STOP_GRACE_MS = 800;
  function stop() {
    generation++; /* annulla le richieste ancora in coda */
    cancelQueuedOps();
    var ctx = activeOp;
    if (!ctx) return; /* nessuna operazione attiva: worker a riposo
                         (o init di preload) non si tocca */
    /* Flag prima di tutto: se la deadline dura scade durante la
       grace qui sotto, enqueue chiude cancelled invece di
       consegnare il fallback di timeout. */
    ctx.userStopped = true;
    var reason = engineError('cancelled',
      'operazione annullata dall\'utente');
    if (!currentSearch) {
      /* Operazione attiva senza ricerca: e' in init/handshake (o in
         attesa dell'init). Lo stop UCI non esiste in questa fase e
         un handshake muto chiuderebbe solo a timeout: abort subito
         (initGen++ invalida handshake/fetch, killWorker rifiuta le
         attese), Promise chiusa cancelled, coda libera. Non conta
         come guasto: vedi abortCurrentOperation(userStop). */
      abortCurrentOperation(reason, false, true);
      if (ctx.cancelActive) ctx.cancelActive();
      return;
    }
    var search = currentSearch;
    search.stopped = true;
    if (worker) {
      try { worker.postMessage('stop'); } catch (e) { /* ignora */ }
    }
    if (search.stopGraceTimer) return; /* stop ripetuto: la grace
                                          originale non si allunga */
    search.stopGraceTimer = setTimeout(function () {
      search.stopGraceTimer = null;
      if (currentSearch !== search) return; /* bestmove arrivata:
                                               finish() ha gia' pulito */
      abortCurrentOperation(reason, false, true);
      if (ctx.cancelActive) ctx.cancelActive();
    }, STOP_GRACE_MS);
  }

  function terminate() {
    generation++;
    cancelQueuedOps();
    initGen++; /* un handshake in corso si chiude su 'fallback'
                  senza sovrascrivere questo reset */
    var search = currentSearch;
    currentSearch = null;
    var ctx = activeOp;
    killWorker(new Error('motore terminato'));
    engineMode = null;
    initPromise = null;
    failures = 0;
    recoveryAttempts = 0;
    lastRecoveryAt = 0;
    lastBypassAt = 0;
    /* cancel, non abort/fail: terminate() e' un annullo esplicito
       (retry/reset UI), coerente con stop() e col ramo senza
       ricerca qui sotto (cancelActive = cancelled). Prima la
       ricerca in corso chiudeva timeout/fallback, come fosse un
       guasto, e i caller potevano usarne la mossa. fail inoltre
       calcolerebbe un fallback sincrono (fino a 1,5 s per Max)
       per una posizione gia' scartata. */
    if (search && search.cancel) search.cancel();
    else if (search) search.fail(new Error('motore terminato'));
    else if (ctx && ctx.cancelActive) {
      /* Operazione attiva senza ricerca: e' in fetch asset /
         handshake init. Senza cancelActive la Promise esterna
         restava aperta fino alla deadline dura (15-20 s) e la
         coda bloccata dietro di lei, come stop() gia' evitava.
         Lo zombie interno, quando si assesta, vede generation/
         initGen cambiate (opCancelled) e non tocca lo stato. */
      ctx.cancelActive();
    }
  }

  /* Riparazione manuale (pulsante Progressi): ferma il motore,
     cancella TUTTE le cache app (mai Maia, mai localStorage,
     mai l'archivio partite IndexedDB),
     azzera guasti/backoff. La UI poi forza update SW e ricarica:
     al riavvio asset e WASM arrivano freschi dalla rete. */
  async function repairStockfish() {
    generation++;
    cancelQueuedOps();
    initGen++;
    var search = currentSearch;
    currentSearch = null;
    var ctx = activeOp;
    killWorker(engineError('worker', 'riparazione Stockfish in corso'));
    if (search && search.abort) search.abort(
      engineError('worker', 'riparazione Stockfish in corso'));
    else if (!search && ctx && ctx.cancelActive) {
      /* Come terminate(): attiva in fetch/handshake senza ricerca,
         chiudi subito l'esterna o la coda resta bloccata fino
         alla deadline; lo zombie e' invalidato da generation/initGen. */
      ctx.cancelActive();
    }
    engineMode = null;
    initPromise = null;
    failures = 0;
    recoveryAttempts = 0;
    lastRecoveryAt = 0;
    lastBypassAt = 0;
    strongRepairDone = false;
    invalidateEngineAssets(); /* anche embedded/senza Cache Storage */
    var purged = [];
    try { purged = await purgeAllAppCaches(); }
    catch (e) { /* Cache Storage assente: la UI ricarica comunque */ }
    return { purgedCaches: purged };
  }

  /* ================================================================
   * API pubblica
   * ================================================================ */
  root.CC = root.CC || {};
  root.CC.engine = {
    init: init,
    analyze: analyze,
    bestMoveForLevel: bestMoveForLevel,
    bestMoveFull: bestMoveFull,
    stop: stop,
    terminate: terminate,
    lastEngine: lastEngine,
    lastEngineError: lastEngineError,
    onEngine: onEngine,
    resetFailures: resetFailures,
    repairStockfish: repairStockfish,
    /* per i test */
    _fallbackAnalyze: function (fen, opts) {
      try { return Promise.resolve(fallbackAnalyzeSync(fen, normalizeOpts(opts))); }
      catch (e) {
        return Promise.resolve({ bestmove: null, lines: [], engine: 'fallback',
                                 error: String(e && e.message || e) });
      }
    },
    _fallbackPerft: fallbackPerft,
    _pickWeakMove: pickWeakMove,
    _purgeEngineCacheEntries: purgeEngineCacheEntries,
    _styleBonus: styleBonus,
    _bandProbs: bandProbs,
    _winPct: winPct,
    _parseInfoLine: parseInfoLine,
    _collectLines: collectLines,
    _mode: function () { return engineMode; }
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.CC.engine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
