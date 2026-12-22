/* Scacchi Coach - coach.js
 * Voti, classificazione mosse, spiegazioni deterministiche in italiano, hint.
 * Convenzione segni: cp/mate in INPUT sempre dal punto di vista del Bianco.
 * Internamente convertiamo per il colore che muove.
 * Nessuna rete, nessuna dipendenza oltre ChessJS (globale, se presente).
 */
(function (root) {
  'use strict';

  /* ---------------- costanti ---------------- */
  var VALUES = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 100000 };
  var PIECE_IT = {
    p: 'il pedone', n: 'il cavallo', b: "l'alfiere",
    r: 'la torre', q: 'la donna', k: 'il re'
  };
  var PIECE_IT_CAP = {
    p: 'Il pedone', n: 'Il cavallo', b: "L'alfiere",
    r: 'La torre', q: 'La donna', k: 'Il re'
  };
  var FILES = 'abcdefgh';

  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function opp(color) { return color === 'w' ? 'b' : 'w'; }
  function colorName(color) { return color === 'w' ? 'Bianco' : 'Nero'; }

  /* ---------------- valutazione ---------------- */

  // Formula Lichess: cp (punto di vista di chi valuta) -> % attesa 0..100
  function winPct(cp) {
    if (!isNum(cp)) return 50;
    var c = clamp(cp, -1500, 1500);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
  }

  // mate dal punto di vista del Bianco: >0 matta il Bianco, <0 matta il Nero.
  // mate in 1 vale piu' di mate in 5. mate===0: ambiguo senza turno -> 0.
  function mateToCp(mate) {
    if (!isNum(mate) || mate === 0) return 0;
    var a = Math.min(Math.abs(mate), 50);
    return (mate > 0 ? 1 : -1) * (1500 - a * 10);
  }

  /* Eval effettiva (Bianco) da mate+cp: il mate e' autoritativo, il
     cp grezzo di una linea mate puo' essere un placeholder (0/null
     da cache o da un caller che non converte). mate===0 ambiguo:
     vale il cp. Usata ovunque serva un cp da mateBest/mateAfter:
     prima solo classifyMove/effectiveWpLoss la rispettavano, e
     ACPL/altGap/explain leggevano il placeholder. */
  function evalCpWhite(mate, cp) {
    if (isNum(mate) && mate !== 0) return mateToCp(mate);
    return isNum(cp) ? cp : null;
  }

  // cp dal punto di vista del Bianco -> cp dal punto di vista di `color`
  function cpFor(color, cpWhite) {
    if (!isNum(cpWhite)) return null;
    return color === 'b' ? -cpWhite : cpWhite;
  }
  function winPctFor(color, cpWhite) {
    var c = cpFor(color, cpWhite);
    return c === null ? null : winPct(c);
  }

  // Accuracy Lichess per singola mossa, wpLoss in punti percentuali 0..100
  function accuracyForWpLoss(wpLoss) {
    if (!isNum(wpLoss)) return 100;
    var a = 103.1668 * Math.exp(-0.04354 * clamp(wpLoss, 0, 100)) - 3.1669;
    return clamp(a, 0, 100);
  }

  var GRADE_TABLE = [
    [50, 3.0], [60, 4.5], [70, 6.0], [75, 6.8], [80, 7.5],
    [85, 8.2], [90, 9.0], [95, 9.6], [98, 9.9], [100, 10.0]
  ];
  function gradeFromAccuracy(acc) {
    if (!isNum(acc)) return 0;
    if (acc <= GRADE_TABLE[0][0]) {
      // sotto 50%: scende verso 0 in modo proporzionale
      return clamp(GRADE_TABLE[0][1] * acc / 50, 0, 10);
    }
    for (var i = 1; i < GRADE_TABLE.length; i++) {
      if (acc <= GRADE_TABLE[i][0]) {
        var x0 = GRADE_TABLE[i - 1][0], y0 = GRADE_TABLE[i - 1][1];
        var x1 = GRADE_TABLE[i][0], y1 = GRADE_TABLE[i][1];
        return y0 + (y1 - y0) * (acc - x0) / (x1 - x0);
      }
    }
    return 10;
  }

  /* ---------------- classificazione mossa ---------------- */

  var CLASS_INFO = {
    brillante:    { label: 'Brillante',    symbol: '!!' },
    ottima:       { label: 'Ottima',       symbol: '!' },
    migliore:     { label: 'Migliore',     symbol: '★' },
    buona:        { label: 'Buona',        symbol: '✓' },
    imprecisione: { label: 'Imprecisione', symbol: '?!' },
    errore:       { label: 'Errore',       symbol: '?' },
    blunder:      { label: 'Blunder',      symbol: '??' },
    sconosciuta:  { label: 'Non valutata', symbol: '–' }
  };

  /*
   * classifyMove({
   *   color:'w'|'b', cpBefore, cpBest, cpAfter,   // cp dal punto di vista del Bianco
   *   isBest:bool, wasMateMissed:bool,
   *   sacrificedValue: cp sacrificati verificati (>0),
   *   secondBestCp / cpSecond / altCp: cp (Bianco) della migliore alternativa,
   *   altWpLoss: wpLoss della migliore alternativa rispetto alla migliore,
   *   onlyMove:bool, forced:bool, book:bool
   * }) -> {key,label,symbol,wpLoss,accuracy,tag?}
   */
  function classifyMove(input) {
    input = input || {};
    var color = input.color === 'b' ? 'b' : 'w';
    /* 'Migliore' (★) significa: la mossa giocata E' la best del
       motore. Se bestUci e mossa giocata sono note e diverse, il
       flag isBest del chiamante non basta (stale/degradato): vince
       il confronto UCI. Senza UCI, vale il flag dichiarato. */
    var playedUciCls = input.uci || input.playedUci || null;
    var bestDifferent = !!(input.bestUci && playedUciCls &&
      input.bestUci !== playedUciCls);
    var isBestMove = !bestDifferent &&
      (!!input.isBest ||
       !!(input.bestUci && playedUciCls && input.bestUci === playedUciCls));
    var degradedCls = !!(input.degraded || input.bound ||
      input.boundAfter || input.degradedBefore || input.degradedAfter);

    var wpLoss;
    var hasEval = true;
    /* wpLoss attesa dai cp/mate della stessa mossa (mate convertito:
       il cp grezzo di una linea mate puo' essere un placeholder).
       Serve anche a smascherare una wpLoss da cache stantia. */
    var refCp = evalCpWhite(input.mateBest, input.cpBest);
    if (refCp === null && isNum(input.cpBefore)) refCp = input.cpBefore;
    var afterCp = evalCpWhite(input.mateAfter, input.cpAfter);
    var cpWpLoss = (refCp === null || afterCp === null) ? null
      : clamp(winPctFor(color, refCp) - winPctFor(color, afterCp), 0, 100);
    if (isNum(input.wpLoss)) {
      wpLoss = clamp(input.wpLoss, 0, 100);
      /* Grossolanamente incoerente con i cp della stessa mossa
         (>10 punti: cache di un'analisi precedente, cp aggiornati
         e wpLoss no, o viceversa): vale il ricalcolo dai cp, o un
         blunder vero esce 'buona' e una mossa sana 'blunder'.
         Borderline rispettata: il chiamante puo' avere arrotondamenti
         o un modello win% leggermente diverso. Il cap isBest sotto
         resta sovrano in entrambi i casi. */
      if (cpWpLoss !== null && Math.abs(wpLoss - cpWpLoss) > 10)
        wpLoss = cpWpLoss;
    } else if (cpWpLoss === null) {
      // Senza valutazione non si inventa un giudizio: solo isBest
      // (dichiarato dal motore) giustifica 'migliore'.
      hasEval = false;
      wpLoss = isBestMove ? 0 : null;
    } else {
      wpLoss = cpWpLoss;
    }
    if (isBestMove && wpLoss !== null) wpLoss = Math.min(wpLoss, 1);

    // Gap rispetto alla migliore alternativa (per brillante/ottima severi)
    var altGap = null;
    /* Clamp 0..100 come i rami cp/lines: un altWpLoss negativo
       inquinava alreadyWon (wpAlt > 100) e bloccava brillante/
       ottima, uno >100 usciva grezzo in altGap. */
    if (isNum(input.altWpLoss)) altGap = clamp(input.altWpLoss, 0, 100);
    else if (isNum(input.secondBestWpLoss))
      altGap = clamp(input.secondBestWpLoss, 0, 100);
    else {
      var altCp = isNum(input.secondBestCp) ? input.secondBestCp
        : (isNum(input.cpSecond) ? input.cpSecond
        : (isNum(input.altCp) ? input.altCp : null));
      var bestCp = evalCpWhite(input.mateBest, input.cpBest);
      if (bestCp === null && isNum(input.cpBefore)) bestCp = input.cpBefore;
      if (altCp !== null && bestCp !== null) {
        altGap = clamp(winPctFor(color, bestCp) - winPctFor(color, altCp), 0, 100);
      }
    }

    // Probabilita' di vittoria della migliore / dell'alternativa (se note)
    var bestCpKnown = evalCpWhite(input.mateBest, input.cpBest);
    if (bestCpKnown === null && isNum(input.cpBefore))
      bestCpKnown = input.cpBefore;
    var wpBest = bestCpKnown !== null ? winPctFor(color, bestCpKnown) : null;
    var wpAlt = (wpBest !== null && altGap !== null) ? wpBest - altGap : null;
    // "Gia' vinta" si giudica dalle ALTERNATIVE, non dalla valutazione
    // pre-mossa: prima di un sacrificio di matto/donna il motore vede gia'
    // la mossa migliore, quindi cpBefore e' sempre altissimo e il
    // brillante diventava irraggiungibile. Conta solo se anche la seconda
    // migliore vince da sola (win% >= 85): li' il sacrificio e' decorativo.
    var alreadyWon = wpAlt !== null && wpAlt >= 85;
    var positionLost = wpBest !== null && wpBest < 20;
    // Matto forzato per chi muove (mate dal punto di vista del Bianco)
    var mateForMover = isNum(input.mateBest) && input.mateBest !== 0 &&
      ((color === 'w' && input.mateBest > 0) || (color === 'b' && input.mateBest < 0));
    /* onlyMove dai dati MultiPV: la migliore tiene (wpLoss<=5) e la
       seconda perde almeno 15 punti win% in piu'. Se il chiamante lo
       dichiara, vale anche senza gap. lines[] top-N accettate. */
    if (altGap === null && Array.isArray(input.lines) && input.lines.length > 1) {
      var l0 = input.lines[0] || {}, l1 = input.lines[1] || {};
      /* mate autoritativo anche nelle lines: il cp di una linea mate
         puo' essere un placeholder (0), e usarlo azzerava altGap
         (matto in 1 vs seconda +300 usciva gap 0, niente onlyMove). */
      var c0 = evalCpWhite(l0.mate, l0.cp);
      var c1 = evalCpWhite(l1.mate, l1.cp);
      if (c0 !== null && c1 !== null)
        altGap = clamp(winPctFor(color, c0) - winPctFor(color, c1), 0, 100);
    }
    var onlyMove = !!input.onlyMove ||
      (altGap !== null && altGap >= 15 && wpLoss !== null && wpLoss <= 5);
    var mateAfterForMover = isNum(input.mateAfter) && input.mateAfter !== 0 &&
      ((color === 'w' && input.mateAfter > 0) ||
       (color === 'b' && input.mateAfter < 0));
    /* Matto DAVVERO dato dalla mossa giocata, anche se non e' la
       bestmove del motore (due matti in 1: ne giochi uno, il motore
       ne preferiva un altro) e mateAfter non e' riportato (la
       posizione dopo e' terminale, cpAfter clampato a +-1500):
       non e' un'occasione mancata. Tre casi distinti:
       - deliveredMate: fenBefore+uci applicata sulla scacchiera e'
         scacco matto. Se applyUci riesce la prova e' AUTORITATIVA
         in entrambi i sensi: se NON e' matto, nessuna euristica cp
         puo' dichiararlo tale (cpAfter>=1400 con mossa non matto e
         mateAfter null = occasione mancata vera, es. matto in 1
         disponibile e giocata una mossa che resta +14).
       - stillForcedMate: mateAfter a favore di chi muove (matto
         forzato ancora in mano, anche se non dato subito): sopprime
         il tag.
       - euristica cpAfter>=1400 (>=1400: mateToCp vale 1490 per
         matto in 1, 1400 = matto in 10): SOLO senza prova
         scacchiera (fen/uci assenti o mossa non applicabile).
       Sovrascrive anche un wasMateMissed dichiarato dal chiamante
       con la stessa logica incompleta. */
    var deliveredMate = false;
    var boardProof = false;
    if (input.fenBefore && playedUciCls) {
      var mateRes = applyUci(input.fenBefore, playedUciCls);
      if (mateRes) {
        boardProof = true;
        deliveredMate = mateRes.chess.isCheckmate();
      }
    }
    var stillForcedMate = mateAfterForMover;
    var playedMate = deliveredMate || stillForcedMate;
    if (!playedMate && !boardProof && isNum(input.cpAfter)) {
      var cpAfterForMover = color === 'w' ? input.cpAfter : -input.cpAfter;
      if (cpAfterForMover >= 1400) playedMate = true;
    }
    var wasMateMissed = !playedMate && (!!input.wasMateMissed ||
      (mateForMover && !mateAfterForMover && !isBestMove));

    var key;
    if (wpLoss === null) {
      key = 'sconosciuta';
    } else if (wpLoss <= 1) {
      var sacrificed = isNum(input.sacrificedValue) ? input.sacrificedValue : 0;
      // Il sacrificio dichiarato dal chiamante puo' essere 0 nei casi di
      // matto/en passant (nessuna cattura legale sulla casa di arrivo):
      // se abbiamo FEN e mossa lo ricalcoliamo noi e teniamo il maggiore.
      if (!input.book && !input.forced && input.fenBefore &&
          (input.uci || input.playedUci)) {
        var ownUci = input.uci || input.playedUci;
        var ownSac = sacrificedValueOf(input.fenBefore, ownUci);
        if (ownSac > sacrificed) sacrificed = ownSac;
        /* Matto: il ricalcolo e' autoritativo anche verso il basso.
           Dxh7# con donna difesa e unico attaccante il re: la cattura
           del re e' illegale, sacrificio 0, non 'Brillante' anche se
           il chiamante dichiara un sacrificio. */
        var ownRes = applyUci(input.fenBefore, ownUci);
        if (ownRes && ownRes.chess.isCheckmate()) sacrificed = ownSac;
      }
      // Brillante: sacrificio significativo (>= 200cp) + mossa migliore o
      // quasi + alternative nettamente peggiori (gap >= 10 punti win%) e
      // non gia' vincenti da sole + non forzata/di libro. Eccezione: il
      // sacrificio che da' matto in 1 e' brillante anche se un'alternativa
      // vince comunque, purche' non matta anch'essa (gap < 2). Il gap
      // deve essere NOTO: con altGap ignoto non si sa se un'alternativa
      // matta/vince uguale, niente brillante inventato.
      var mateSacBrilliant = mateForMover && Math.abs(input.mateBest) === 1 &&
        altGap !== null && altGap >= 2;
      /* onlyMove non blocca: il derivato da altGap (stessa posizione,
         flag non dichiarato) non bloccava, il dichiarato si' —
         sacrificio + unica mossa e' la brillante classica. */
      if (sacrificed >= 200 && (isBestMove || wpLoss <= 1) &&
          !input.forced && !input.book &&
          ((altGap !== null && altGap >= 10 && !alreadyWon) || mateSacBrilliant)) {
        key = 'brillante';
      } else if (!input.forced && !input.book && !positionLost &&
          ((altGap !== null && altGap >= 10) || onlyMove)) {
        // unica mossa che salva/vince, o alternative molto peggiori.
        // In posizione persa l'unica mossa non e' 'ottima': e' solo la migliore.
        key = 'ottima';
      } else if (isBestMove) {
        key = 'migliore';
      } else {
        /* Quasi pari alla best (wpLoss<=1) ma NON la best: 'buona',
           non ★Migliore. Prima 1.d4 con best e4 (wpLoss ~0, anche
           in pagella degradata/bound) usciva ★Migliore mentre il
           testo diceva "Meglio e4": contraddizione. Il degraded
           da solo non declassa una best davvero giocata (la pagella
           lo dichiara gia'), ma non crea una Migliore dal nulla. */
        key = 'buona';
      }
    } else if (wpLoss <= 5) key = 'buona';
    else if (wpLoss <= 10) key = 'imprecisione';
    else if (wpLoss <= 20) key = 'errore';
    else key = 'blunder';

    var out = {
      key: key,
      label: CLASS_INFO[key].label,
      symbol: CLASS_INFO[key].symbol,
      wpLoss: wpLoss === null ? null : Math.round(wpLoss * 10) / 10,
      accuracy: wpLoss === null ? null
        : Math.round(accuracyForWpLoss(wpLoss) * 10) / 10
    };
    if (!hasEval && !isBestMove) out.unknown = true;
    if (wasMateMissed) { out.tag = 'occasione mancata'; out.wasMateMissed = true; }
    if (onlyMove) out.onlyMove = true;
    if (altGap !== null) out.altGap = Math.round(altGap * 10) / 10;
    if (input.book) out.book = true;
    if (input.forced) out.forced = true;
    if (degradedCls) out.degraded = true;
    return out;
  }

  /* ---------------- fase di gioco ---------------- */

  function parseFenBoard(fen) {
    // -> {map: {e4:{type,color}}, turn} oppure null
    if (typeof fen !== 'string') return null;
    var parts = fen.trim().split(/\s+/);
    var rows = parts[0].split('/');
    if (rows.length !== 8) return null;
    var map = {};
    for (var r = 0; r < 8; r++) {
      var rank = 8 - r, file = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (ch >= '1' && ch <= '8') { file += parseInt(ch, 10); continue; }
        var type = ch.toLowerCase();
        if ('pnbrqk'.indexOf(type) === -1 || file > 7) return null;
        map[FILES[file] + rank] = { type: type, color: ch === type ? 'b' : 'w' };
        file++;
      }
      if (file !== 8) return null;
    }
    return {
      map: map,
      turn: parts[1] === 'b' ? 'b' : 'w',
      castling: parts[2] || '-',
      ep: (parts[3] && parts[3] !== '-') ? parts[3] : null
    };
  }

  function nonPawnMaterial(map) {
    var total = 0, queens = 0;
    for (var sq in map) {
      var p = map[sq];
      if (p.type === 'q') queens++;
      if (p.type !== 'p' && p.type !== 'k') total += VALUES[p.type] / 100;
    }
    return { total: total, queens: queens };
  }

  function detectPhase(fen, ply) {
    var parsed = parseFenBoard(fen);
    var p = isNum(ply) ? ply : 0;
    if (!parsed) return p < 20 ? 'apertura' : 'mediogioco';
    var mat = nonPawnMaterial(parsed.map);
    // Finale: poco materiale non pedonale, oppure donne fuori e materiale ridotto
    if (mat.total <= 18) return 'finale';
    if (mat.queens === 0 && mat.total <= 30) return 'finale';
    if (mat.total <= 24 && p >= 40) return 'finale';
    // Apertura: prime mosse, materiale quasi intero, pezzi ancora da sviluppare
    if (p < 20 && mat.total >= 44) {
      var undeveloped = 0;
      var home = { b1: 'n', g1: 'n', c1: 'b', f1: 'b', b8: 'n', g8: 'n', c8: 'b', f8: 'b' };
      for (var sq in home) {
        var pc = parsed.map[sq];
        if (pc && pc.type === home[sq]) undeveloped++;
      }
      if (p < 12 || undeveloped >= 2) return 'apertura';
    }
    return 'mediogioco';
  }

  /* ---------------- voto partita ---------------- */

  /*
   * gradeGame(moveAnalyses, playerColor)
   * moveAnalyses: [{ply,color,san,uci,fenBefore,cpBefore,cpBest,cpAfter,
   *                 bestUci,phase,classification:{key}|key,wpLoss,accuracy,
   *                 forced?,book?}]  cp dal punto di vista del Bianco.
   */
  /* Cap voto proporzionale alla gravita' reale (wpLoss peggiore),
     non solo al conteggio blunder: un blunder da 21 punti non vale
     uno da 80. Blunder extra abbassano ulteriormente. */
  function blunderCapFor(maxWpLoss, blunders) {
    if (!blunders || !isNum(maxWpLoss) || maxWpLoss <= 20) return 10;
    var pts = [[20, 8.8], [30, 8.0], [45, 7.1], [60, 6.3],
               [80, 5.5], [100, 4.8]];
    var cap = pts[pts.length - 1][1];
    for (var i = 1; i < pts.length; i++) {
      if (maxWpLoss <= pts[i][0]) {
        cap = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) *
          (maxWpLoss - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
        break;
      }
    }
    cap -= Math.max(0, blunders - 1) * 0.7;
    return Math.round(clamp(cap, 4.5, 10) * 10) / 10;
  }

  /* Classificazione data dal chiamante/cache grossolanamente
     incoerente con la wpLoss della stessa mossa = stantia (cache di
     un'analisi precedente, soglie cambiate): non rispettarla, vale
     la riclassificazione dai dati. Solo incoerenze nette, con
     margine sulle soglie di classifyMove (brillante/ottima/migliore
     wpLoss<=1, buona<=5, imprecisione 5-10, errore 10-20,
     blunder>20): i casi borderline restano rispettati, perche' il
     chiamante puo' avere dati che qui non arrivano. */
  function staleGivenKey(key, wp) {
    if (!isNum(wp)) return false;
    if (key === 'brillante' || key === 'ottima' || key === 'migliore')
      return wp > 5;
    if (key === 'buona') return wp > 20;
    if (key === 'imprecisione') return wp <= 1 || wp > 20;
    if (key === 'errore') return wp <= 5 || wp > 30;
    if (key === 'blunder') return wp <= 10;
    return false;
  }

  /* Brillante/ottima incoerenti coi dati della stessa mossa =
     stantie (cache di un'analisi precedente): la giocata non e' la
     best dichiarata, oppure (brillante) il sacrificio verificabile
     e' <200cp, oppure (ottima) la seconda migliore vale quanto la
     best (secondBestCp === cpBest: nessun gap, niente ottima).
     Senza evidenza contraria (bestUci/sacrificio/seconda assenti)
     la classificazione data resta: il chiamante puo' avere dati
     che qui non arrivano. Sacrificio verificato con la stessa
     contabilita' di classifyMove: max(dichiarato, da FEN+mossa),
     ma su matto dato vale solo la scacchiera (dichiarato non
     basta, v. Dxh7# difeso). */
  function staleBrillanteOttima(key, m) {
    if (key !== 'brillante' && key !== 'ottima') return false;
    var played = m.uci || m.playedUci;
    if (m.bestUci && played && m.bestUci !== played) return true;
    if (key === 'ottima') {
      var bestCpO = evalCpWhite(m.mateBest, m.cpBest);
      return bestCpO !== null && isNum(m.secondBestCp) &&
        m.secondBestCp === bestCpO;
    }
    var declared = isNum(m.sacrificedValue) ? m.sacrificedValue : null;
    var boardSac = null, boardMate = false;
    if (m.fenBefore && played) {
      var sacRes = applyUci(m.fenBefore, played);
      if (sacRes) {
        boardSac = sacrificedValueOf(m.fenBefore, played);
        boardMate = sacRes.chess.isCheckmate();
      }
    }
    if (boardMate) return boardSac < 200;
    if (declared === null && boardSac === null) return false;
    return Math.max(declared || 0, boardSac || 0) < 200;
  }

  /* Declassamento brillante/ottima stantia: vale la
     riclassificazione dai dati (cls.key); se anche cls dice la
     stessa cosa (es. onlyMove dichiarato ma seconda = best, o
     brillante derivata con best diversa) si scende a migliore
     (giocata = best) o buona (best diversa/ignota). */
  function demoteBrillanteOttima(key, m, cls) {
    if (cls && cls.key && cls.key !== key && cls.key !== 'sconosciuta')
      return cls.key;
    var played = m.uci || m.playedUci;
    return (m.bestUci && played && m.bestUci === played)
      ? 'migliore' : 'buona';
  }

  /* wpLoss effettiva di una mossa analizzata: quella dichiarata se
     coerente coi cp/mate della stessa mossa (o se i cp mancano),
     altrimenti quella ricalcolata da classifyMove (clsWp, gia'
     col cap isBest). Il confronto e' wpLoss<->cp, non wpLoss<->
     clsWp: clsWp e' cappata a 1 per la best giocata, e una wpLoss
     dichiarata alta ma coerente coi cp non e' stantia. */
  function effectiveWpLoss(m, color, clsWp) {
    var refCp = evalCpWhite(m.mateBest, m.cpBest);
    if (refCp === null && isNum(m.cpBefore)) refCp = m.cpBefore;
    var afterCp = evalCpWhite(m.mateAfter, m.cpAfter);
    if (isNum(m.wpLoss)) {
      var declared = clamp(m.wpLoss, 0, 100);
      if (refCp === null || afterCp === null) return declared;
      var cpWp = clamp(winPctFor(color, refCp) -
        winPctFor(color, afterCp), 0, 100);
      return Math.abs(declared - cpWp) <= 10 ? declared
        : (isNum(clsWp) ? clsWp : cpWp);
    }
    return isNum(clsWp) ? clsWp : null;
  }

  /* Filtri revisione: indici nell'array originale.
     filter: 'critical'|'blunder'|'errore'|'imprecisione'|'brillante'|
     'ottima'|'mateMissed'|'onlyMove'|'book'|'skipped'|'all' */
  function filterCritical(moveAnalyses, filter, playerColor) {
    var list = Array.isArray(moveAnalyses) ? moveAnalyses : [];
    var f = filter || 'critical';
    var out = [];
    list.forEach(function (m, idx) {
      if (!m || typeof m !== 'object') return;
      if (playerColor && m.color !== playerColor) return;
      var key = typeof m.classification === 'string' ? m.classification
        : (m.classification && m.classification.key) || m.cls || null;
      var cls = null;
      function ensureCls() {
        if (!cls) cls = classifyMove({
          color: m.color, cpBefore: m.cpBefore, cpBest: m.cpBest,
          cpAfter: m.cpAfter, wpLoss: m.wpLoss,
          isBest: !!(m.bestUci && (m.uci || m.playedUci) &&
            m.bestUci === (m.uci || m.playedUci)),
          wasMateMissed: m.wasMateMissed, mateBest: m.mateBest,
          mateAfter: m.mateAfter, secondBestCp: m.secondBestCp,
          lines: m.lines, onlyMove: m.onlyMove,
          /* Senza questi, classifyMove non puo' verificare il
             sacrificio (fenBefore+uci) ne' usare quello dichiarato:
             le brillanti sparivano dai filtri critical/brillante
             quando la classificazione non era gia' presente. */
          fenBefore: m.fenBefore, uci: m.uci || m.playedUci,
          bestUci: m.bestUci, sacrificedValue: m.sacrificedValue,
          degraded: m.degraded, bound: m.bound, boundAfter: m.boundAfter,
          degradedBefore: m.degradedBefore, degradedAfter: m.degradedAfter,
          forced: m.forced, book: m.book
        });
        return cls;
      }
      if (!key) key = ensureCls().key;
      /* wpLoss effettiva: quella di classifyMove se la wpLoss da
         cache e' grossolanamente incoerente coi cp (stantia, v.
         classifyMove) o manca; altrimenti quella dichiarata. */
      var wp = effectiveWpLoss(m, m.color === 'b' ? 'b' : 'w',
        ensureCls().wpLoss);
      /* Chiave da cache stantia (incoerente con la wpLoss): vale la
         riclassificazione, o un blunder fantasma resta nei critici.
         'sconosciuta' dichiarata va onorata come in gradeGame:
         mai riclassificarla dai cp stantii. */
      if (key !== 'sconosciuta' && staleGivenKey(key, wp) &&
          ensureCls().key !== 'sconosciuta')
        key = ensureCls().key;
      /* Brillante/ottima stantie (best diversa dalla giocata,
         sacrificio verificato <200, seconda = best): fuori dai
         filtri brillante/ottima/critical, vale la riclassificazione.
         Coerente con gradeGame. */
      if (staleBrillanteOttima(key, m))
        key = demoteBrillanteOttima(key, m, ensureCls());
      var hit = false;
      /* Coerenza con gradeGame: forzata/di libro/saltata/non
         valutata non e' una scelta giudicabile, fuori da critical,
         dai filtri per classificazione, da mateMissed e onlyMove
         anche se cache/classificazione stantie dicono altro.
         Restano i filtri espliciti all/book/skipped. */
      var excluded = !!(m.forced || m.book || m.skipped || m.skip ||
        key === 'sconosciuta');
      /* wasMateMissed: solo l'esito di classifyMove e' autoritativo.
         Il flag dichiarato dal chiamante puo' essere un falso positivo
         (matto dato ma non-best: classifyMove lo azzera, v. playedMate);
         riaggiungerlo qui lo farebbe rientrare come occasione mancata. */
      if (f === 'all') hit = true;
      else if (f === 'book') hit = !!m.book;
      else if (f === 'skipped') hit = !!(m.skipped || m.skip);
      else if (excluded && f !== 'sconosciuta') hit = false;
      else if (f === 'critical')
        hit = (wp !== null && wp >= 10) || key === 'blunder' ||
           key === 'brillante' || !!ensureCls().wasMateMissed;
      else if (f === 'mateMissed')
        hit = !!ensureCls().wasMateMissed;
      else if (f === 'onlyMove') hit = !!(m.onlyMove || ensureCls().onlyMove);
      else hit = key === f;
      if (hit) out.push(idx);
    });
    return out;
  }

  function gradeGame(moveAnalyses, playerColor) {
    var color = playerColor === 'b' ? 'b' : 'w';
    var list = Array.isArray(moveAnalyses) ? moveAnalyses : [];
    var counts = { brillante: 0, ottima: 0, migliore: 0, buona: 0, imprecisione: 0, errore: 0, blunder: 0 };
    var phases = { apertura: null, mediogioco: null, finale: null };
    var empty = {
      grade: 0, accuracy: 0, acpl: 0, counts: counts, phases: phases,
      critical: [], cappedByBlunder: false, reliable: false,
      blunders: 0, missedMates: 0, onlyMoves: 0, bookMoves: 0,
      skippedMoves: 0, degradedMoves: 0, avgDepth: 0, maxWpLoss: 0,
      significantMoves: 0, moves: 0, playerColor: color
    };
    if (!list.length) return empty;

    var mine = [];
    list.forEach(function (m, idx) {
      if (!m || typeof m !== 'object') return;
      // Solo mosse dichiaratamente del giocatore: senza colore non si
      // attribuiscono a nessuno (potrebbero essere dell'avversario).
      if (m.color !== color) return;
      mine.push({ m: m, idx: idx });
    });
    if (!mine.length) return empty;

    var wSum = 0, accSum = 0, cplSum = 0, cplN = 0;
    var significant = 0, blunders = 0, missedMates = 0, onlyMoves = 0;
    var bookMoves = 0, skippedMoves = 0, degradedMoves = 0;
    var depthSum = 0, depthN = 0, maxWpLoss = 0;
    var phaseAgg = {
      apertura: { w: 0, acc: 0, sig: 0, moves: 0, blunders: 0, maxWp: 0 },
      mediogioco: { w: 0, acc: 0, sig: 0, moves: 0, blunders: 0, maxWp: 0 },
      finale: { w: 0, acc: 0, sig: 0, moves: 0, blunders: 0, maxWp: 0 }
    };
    var criticalCands = [];

    mine.forEach(function (entry) {
      var m = entry.m;
      var cls = classifyMove({
        color: color,
        cpBefore: m.cpBefore, cpBest: m.cpBest, cpAfter: m.cpAfter,
        wpLoss: isNum(m.wpLoss) ? m.wpLoss : undefined,
        isBest: !!(m.bestUci && (m.uci || m.playedUci) &&
          m.bestUci === (m.uci || m.playedUci)),
        wasMateMissed: !!m.wasMateMissed,
        sacrificedValue: m.sacrificedValue,
        secondBestCp: m.secondBestCp, lines: m.lines,
        mateBest: m.mateBest, mateAfter: m.mateAfter,
        fenBefore: m.fenBefore, uci: m.uci || m.playedUci,
        bestUci: m.bestUci,
        degraded: m.degraded, bound: m.bound, boundAfter: m.boundAfter,
        degradedBefore: m.degradedBefore, degradedAfter: m.degradedAfter,
        onlyMove: !!m.onlyMove,
        forced: !!m.forced, book: !!m.book
      });
      // Rispetta una classificazione gia' calcolata dal chiamante, se presente
      var givenKey = null;
      if (typeof m.classification === 'string') givenKey = m.classification;
      else if (m.classification && typeof m.classification.key === 'string') givenKey = m.classification.key;
      /* 'sconosciuta' dichiarata dal chiamante va onorata: senza,
         riclassificare dai cp (magari stantii) la farebbe rientrare
         in conteggi/ACPL/critici come se fosse stata valutata. */
      /* Classificazione da cache grossolanamente incoerente con la
         wpLoss della mossa (stantia): non rispettarla, vale cls.
         Prima un blunder fantasma con wpLoss 0.2 contava in
         conteggi/critici e una brillante con wpLoss 60 sfuggiva
         al conteggio blunder (e al cap del voto). */
      /* wpLoss effettiva: classifyMove ha gia' scartato una wpLoss
         grossolanamente incoerente coi cp (stantia); qui vale la
         sua se la dichiarata la contraddice, o conteggi/critici/
         cap del voto resterebbero sulla wpLoss vecchia. */
      var wpForKey = effectiveWpLoss(m, color, cls.wpLoss);
      var key = givenKey === 'sconosciuta' ? 'sconosciuta'
        : (givenKey && counts.hasOwnProperty(givenKey) &&
           !(staleGivenKey(givenKey, wpForKey) &&
             cls.key !== 'sconosciuta')) ? givenKey : cls.key;
      // Mossa saltata (motore muto su quella posizione): mai
      // giudicata, peso 0, fuori da conteggi/ACPL/critici.
      if (m.skipped || m.skip) key = 'sconosciuta';
      // Una mossa forzata non e' una scelta e una di libro non e' merito ne'
      // colpa del giocatore: entrambe escluse da conteggi, cap del voto,
      // ACPL e momenti critici (il peso ridotto in accuracy resta).
      var isForced = !!m.forced;
      var isBook = !!m.book;
      /* ★Migliore data dal chiamante/cache ma best diversa dalla
         giocata: declassa a buona (conteggi coerenti col testo
         "Meglio X"). Idem il declassamento forzata/libro: migliore
         solo se la giocata e' davvero la best. */
      var playedUciG = m.uci || m.playedUci;
      var bestDiffG = !!(m.bestUci && playedUciG && m.bestUci !== playedUciG);
      if (key === 'migliore' && bestDiffG) key = 'buona';
      /* Brillante/ottima da cache incoerenti coi dati (best diversa
         dalla giocata, sacrificio verificato <200, seconda = best):
         declassa alla riclassificazione, o i conteggi brillanti/
         ottime restano fantasma. Coerente con filterCritical. */
      if (staleBrillanteOttima(key, m))
        key = demoteBrillanteOttima(key, m, cls);
      if ((isForced || isBook) && (key === 'brillante' || key === 'ottima'))
        key = bestDiffG ? 'buona' : 'migliore';
      if (!isForced && !isBook && counts.hasOwnProperty(key)) {
        counts[key]++;
        if (key === 'blunder') blunders++;
      }

      var wpLoss = wpForKey !== null ? wpForKey : 0;
      if (isBook) bookMoves++;
      if (m.skipped || m.skip) skippedMoves++;
      /* Degradata = QUALSIASI segnale di valutazione non piena,
         non solo m.degraded: bound prima/dopo, degraded
         prima/dopo, motore di riserva prima/dopo. I caller/cache
         non sempre popolano m.degraded aggregato. Conteggio sotto,
         sulle sole mosse significative (denominatore di reliable). */
      var isDegradedMove = !!(m.degraded || m.bound || m.boundAfter ||
        m.degradedBefore || m.degradedAfter ||
        m.engine === 'fallback' || m.engineAfter === 'fallback');
      /* avgDepth solo mosse valutate: una saltata/non valutata con
         depth dichiarata (motore muto) gonfiava la media. */
      if (key !== 'sconosciuta' && isNum(m.depth) && m.depth > 0) {
        depthSum += m.depth; depthN++;
      }
      if (!isForced && !isBook && key !== 'sconosciuta') {
        if (wpLoss > maxWpLoss) maxWpLoss = wpLoss;
        // Solo cls.wasMateMissed: autoritativo (matto dato non-best
        // azzerato da classifyMove anche se m.wasMateMissed dichiarato).
        if (cls.wasMateMissed) missedMates++;
        if (cls.onlyMove || m.onlyMove) onlyMoves++;
      }
      /* Accuracy da cache grossolanamente incoerente con la wpLoss
         effettiva (>15 punti dal modello Lichess: stantia come la
         wpLoss sopra) viene ricalcolata: prima accuracy 100 con
         wpLoss 46 dava rawGrade 10 e accuracy di partita 100%
         nonostante i blunder contati. Borderline rispettata. */
      var acc = isNum(m.accuracy) ? clamp(m.accuracy, 0, 100)
        : accuracyForWpLoss(wpLoss);
      if (Math.abs(acc - accuracyForWpLoss(wpLoss)) > 15)
        acc = accuracyForWpLoss(wpLoss);

      // Peso: mosse forzate escluse, di libro e posizioni gia' decise pesano meno
      var weight = 1;
      var isSig = true;
      if (isForced) { weight = 0; isSig = false; }
      else if (m.book) { weight = 0.1; isSig = false; }
      if (key === 'sconosciuta') { weight = 0; isSig = false; }
      var refCpW = evalCpWhite(m.mateBest, m.cpBest);
      if (refCpW === null && isNum(m.cpBefore)) refCpW = m.cpBefore;
      var wpBefore = winPctFor(color, refCpW);
      if (wpBefore !== null && (wpBefore > 92 || wpBefore < 8)) weight = Math.min(weight, 0.4);
      if (isSig) {
        significant++;
        if (isDegradedMove) degradedMoves++;
      }

      wSum += weight; accSum += acc * weight;

      // Centipawn loss (cap +-1000), dal punto di vista di chi muove
      /* ACPL dai mate se presenti: col cp placeholder di una linea
         mate (0) un matto mancato/subito dava ACPL 0. */
      var ref = cpFor(color, refCpW);
      var aft = cpFor(color, evalCpWhite(m.mateAfter, m.cpAfter));
      if (!isForced && !isBook && key !== 'sconosciuta' &&
          ref !== null && aft !== null) {
        var cpl = clamp(clamp(ref, -1000, 1000) - clamp(aft, -1000, 1000), 0, 1000);
        cplSum += cpl; cplN++;
      }

      var phase = (m.phase && phaseAgg[m.phase]) ? m.phase
        : detectPhase(m.fenBefore, isNum(m.ply) ? m.ply : entry.idx);
      var pa = phaseAgg[phase];
      pa.w += weight; pa.acc += acc * weight; pa.moves++;
      if (!isForced && !isBook && key === 'blunder') pa.blunders++;
      if (!isForced && !isBook && key !== 'sconosciuta' && wpLoss > pa.maxWp)
        pa.maxWp = wpLoss;
      if (isSig) pa.sig++;

      if (!isForced && !isBook && key !== 'sconosciuta' &&
          (wpLoss >= 10 || key === 'blunder' || key === 'brillante' ||
           cls.wasMateMissed)) {
        criticalCands.push({ idx: entry.idx, wpLoss: wpLoss, key: key });
      }
    });

    var accuracy = wSum > 0 ? accSum / wSum : 0;
    var rawGrade = gradeFromAccuracy(accuracy);
    var cap = blunderCapFor(maxWpLoss, blunders);
    var grade = Math.min(rawGrade, cap);

    ['apertura', 'mediogioco', 'finale'].forEach(function (ph) {
      var pa = phaseAgg[ph];
      if (pa.sig < 5 || pa.w === 0) { phases[ph] = null; return; }
      var pAcc = pa.acc / pa.w;
      var pCap = blunderCapFor(pa.maxWp, pa.blunders);
      phases[ph] = {
        grade: Math.round(Math.min(gradeFromAccuracy(pAcc), pCap) * 10) / 10,
        accuracy: Math.round(pAcc * 10) / 10,
        moves: pa.sig
      };
    });

    // Momenti critici: max 8 per impatto, restituiti in ordine di partita.
    // Indici riferiti all'array moveAnalyses originale.
    criticalCands.sort(function (a, b) { return b.wpLoss - a.wpLoss; });
    var critical = criticalCands.slice(0, 8)
      .map(function (c) { return c.idx; })
      .sort(function (a, b) { return a - b; });

    return {
      grade: Math.round(grade * 10) / 10,
      rawGrade: Math.round(rawGrade * 10) / 10,
      accuracy: Math.round(accuracy * 10) / 10,
      acpl: cplN ? Math.round(cplSum / cplN) : 0,
      counts: counts,
      phases: phases,
      critical: critical,
      cappedByBlunder: blunders > 0 && rawGrade > cap,
      blunderCap: blunders > 0 ? cap : null,
      blunders: blunders,
      missedMates: missedMates,
      onlyMoves: onlyMoves,
      bookMoves: bookMoves,
      skippedMoves: skippedMoves,
      degradedMoves: degradedMoves,
      avgDepth: depthN ? Math.round(depthSum / depthN * 10) / 10 : 0,
      maxWpLoss: Math.round(maxWpLoss * 10) / 10,
      /* reliable: campione sufficiente, nessuna saltata e meno di
         meta' delle mosse significative degradate. A meta' o oltre
         il voto poggia soprattutto su bound/fallback: indicativo,
         non affidabile (pagelle pulite o quasi intatte). */
      reliable: significant >= 8 && skippedMoves === 0 &&
        degradedMoves * 2 < significant,
      significantMoves: significant,
      moves: mine.length,
      playerColor: color
    };
  }

  /* ---------------- ChessJS: accesso e utilita' ---------------- */

  function chessCtor() {
    var g = (typeof root !== 'undefined' && root.ChessJS) ||
      (typeof globalThis !== 'undefined' && globalThis.ChessJS) || null;
    if (g && g.Chess) return g.Chess;
    if (typeof require !== 'undefined') {
      var paths = ['../vendor/chess.global.js', './vendor/chess.global.js',
        '../../app/vendor/chess.global.js'];
      for (var i = 0; i < paths.length; i++) {
        try { var mod = require(paths[i]); if (mod && mod.Chess) return mod.Chess; } catch (e) { /* continua */ }
      }
    }
    return null;
  }

  function newChess(fen) {
    var Chess = chessCtor();
    if (!Chess) return null;
    try { return fen ? new Chess(fen) : new Chess(); } catch (e) { return null; }
  }

  function uciParts(uci) {
    if (typeof uci !== 'string' || uci.length < 4) return null;
    return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined };
  }

  // Applica una mossa UCI su una copia; ritorna {chess, move} o null se illegale
  function applyUci(fen, uci) {
    var chess = newChess(fen);
    var parts = uciParts(uci);
    if (!chess || !parts) return null;
    try {
      var move = chess.move(parts);
      return move ? { chess: chess, move: move } : null;
    } catch (e) { return null; }
  }

  // SAN inglese -> notazione italiana (R D T A C)
  function sanIt(san) {
    if (typeof san !== 'string') return '';
    return san.replace(/^[KQRBN]/, function (c) {
      return { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' }[c];
    }).replace(/=([QRBN])/, function (m, c) {
      return '=' + { Q: 'D', R: 'T', B: 'A', N: 'C' }[c];
    });
  }

  // SAN in input: se e' italiana (D/T/A/C, o R=Re) resta com'e'; se e'
  // inglese (K/Q/B/N, promozioni =Q ecc.) viene convertita. La R da
  // sola e' ambigua (Re italiano / Rook inglese): senza UCI si assume
  // italiana (contesto dell'app), con UCI decide la mossa vera
  // (vedi explainMove, che ricalcola la SAN dalla scacchiera).
  // In promozione la R resta inglese (Torre): =R -> =T via sanIt,
  // percio' /=[DTAC]/ non include R.
  function normalizeSanInput(san) {
    if (typeof san !== 'string' || !san) return '';
    if (/^[DTACR]/.test(san) || /=[DTAC]/.test(san)) return san;
    return sanIt(san);
  }

  function sanOf(fen, uci) {
    var r = applyUci(fen, uci);
    return r ? sanIt(r.move.san) : (uci || '');
  }

  // Converte una PV UCI in SAN italiana, fermandosi alla prima illegale
  function pvToSan(fen, pv, maxPlies) {
    if (!Array.isArray(pv) || !pv.length) return [];
    var chess = newChess(fen);
    if (!chess) return [];
    var out = [];
    /* maxPlies 0 = zero mosse, non il default: || lo confondeva
       con assente. */
    var limit = isNum(maxPlies) ? Math.max(0, Math.floor(maxPlies)) : 6;
    for (var i = 0; i < pv.length && i < limit; i++) {
      var parts = uciParts(pv[i]);
      if (!parts) break;
      try { out.push(sanIt(chess.move(parts).san)); } catch (e) { break; }
    }
    return out;
  }

  /* ---------------- attacchi / SEE / tattiche verificate ---------------- */

  function sqToXY(sq) { return { x: FILES.indexOf(sq[0]), y: parseInt(sq[1], 10) - 1 }; }
  function xyToSq(x, y) {
    return (x < 0 || x > 7 || y < 0 || y > 7) ? null : FILES[x] + (y + 1);
  }

  // Case attaccate (pseudo-legali) dal pezzo in `sq`
  function attacksFrom(map, sq) {
    var piece = map[sq];
    if (!piece) return [];
    var pos = sqToXY(sq), out = [];
    var dirs, i, x, y, target;
    if (piece.type === 'p') {
      var dy = piece.color === 'w' ? 1 : -1;
      [-1, 1].forEach(function (dx) {
        var s = xyToSq(pos.x + dx, pos.y + dy);
        if (s) out.push(s);
      });
    } else if (piece.type === 'n' || piece.type === 'k') {
      dirs = piece.type === 'n'
        ? [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]
        : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      dirs.forEach(function (d) {
        var s = xyToSq(pos.x + d[0], pos.y + d[1]);
        if (s) out.push(s);
      });
    } else {
      dirs = [];
      if (piece.type === 'b' || piece.type === 'q') dirs = dirs.concat([[1,1],[1,-1],[-1,1],[-1,-1]]);
      if (piece.type === 'r' || piece.type === 'q') dirs = dirs.concat([[1,0],[-1,0],[0,1],[0,-1]]);
      for (i = 0; i < dirs.length; i++) {
        x = pos.x; y = pos.y;
        while (true) {
          x += dirs[i][0]; y += dirs[i][1];
          target = xyToSq(x, y);
          if (!target) break;
          out.push(target);
          if (map[target]) break; // bloccato dal primo pezzo
        }
      }
    }
    return out;
  }

  function attackersOf(map, sq, byColor) {
    var out = [];
    for (var s in map) {
      if (map[s].color !== byColor) continue;
      if (attacksFrom(map, s).indexOf(sq) !== -1) {
        out.push({ square: s, type: map[s].type, value: VALUES[map[s].type] });
      }
    }
    out.sort(function (a, b) { return a.value - b.value; });
    return out;
  }

  function cloneMap(map) {
    var out = {};
    for (var s in map) out[s] = { type: map[s].type, color: map[s].color };
    return out;
  }

  function kingSqOf(map, color) {
    for (var s in map) if (map[s].type === 'k' && map[s].color === color) return s;
    return null;
  }

  // Promozioni da provare per una cattura fromSq->toSq: tutte e
  // quattro. La sotto-promozione a cavallo puo' essere la migliore
  // per chi cattura (pezzo promosso piu' economico da ricatturare,
  // es. dxe1=C vince la torre difesa dall'alfiere, dxe1=D no).
  function promoTypesFor(map, fromSq, toSq) {
    var piece = map[fromSq];
    if (piece && piece.type === 'p' && (toSq[1] === '8' || toSq[1] === '1'))
      return ['q', 'n', 'r', 'b'];
    return [null];
  }

  // Simula una cattura sulla mappa e verifica la legalita' essenziale:
  // dopo la cattura il proprio re non deve restare sotto scacco. Questo
  // esclude difensori/attaccanti inchiodati (a meno che catturino lungo la
  // linea dell'inchiodatura), catture che non risolvono uno scacco e
  // catture del re di pezzi difesi. epCapturedSq: casa del pedone catturato
  // en passant (diversa dalla casa di arrivo). promoType: pezzo di
  // promozione scelto (default donna se omesso).
  function simulateCapture(map, fromSq, toSq, epCapturedSq, promoType) {
    var piece = map[fromSq];
    if (!piece) return null;
    var target = epCapturedSq ? map[epCapturedSq] : map[toSq];
    if (!target || target.color === piece.color || target.type === 'k') return null;
    var next = cloneMap(map);
    delete next[fromSq];
    if (epCapturedSq) delete next[epCapturedSq];
    var promoted = piece.type === 'p' && (toSq[1] === '8' || toSq[1] === '1');
    var placedType = promoted
      ? (VALUES[promoType] && promoType !== 'p' && promoType !== 'k'
          ? promoType : 'q')
      : piece.type;
    next[toSq] = { type: placedType, color: piece.color };
    var kSq = kingSqOf(next, piece.color);
    if (kSq && attackersOf(next, kSq, opp(piece.color)).length) return null;
    return { board: next, value: VALUES[placedType] };
  }

  // Sequenza di scambi legali su sq: guadagno netto per `side`, che puo'
  // anche fermarsi (floor 0). Gli attaccanti sono ricalcolati a ogni passo,
  // quindi i raggi X (torre dietro torre) emergono da soli.
  function exchangeNet(board, sq, side, valueOnSq) {
    var best = 0;
    var atks = attackersOf(board, sq, side);
    for (var i = 0; i < atks.length; i++) {
      /* Ricattura con promozione: chi cattura sceglie il pezzo
         promosso migliore per se' (donna o sotto-promozione). */
      var promos = promoTypesFor(board, atks[i].square, sq);
      for (var p = 0; p < promos.length; p++) {
        var sim = simulateCapture(board, atks[i].square, sq, null, promos[p]);
        if (!sim) continue; // inchiodato / illegale: non puo' ricatturare
        var gain = valueOnSq - exchangeNet(sim.board, sq, opp(side), sim.value);
        if (gain > best) best = gain;
      }
    }
    return best;
  }

  // Guadagno netto (cp) per `attackerColor` catturando in sq con la mossa
  // fromSq->toSq, ricatture legali incluse. En passant: isEp=true, il
  // pedone catturato sta in toSq[0]+fromSq[1], la ricattura avviene su toSq.
  // promoType: se il chiamante valuta una promozione specifica vale
  // quella; se omesso, chi cattura sceglie la promozione migliore
  // (sotto-promozione inclusa).
  function seeCaptureNet(map, fromSq, toSq, isEp, promoType) {
    var epSq = isEp ? toSq[0] + fromSq[1] : null;
    var captured = epSq ? map[epSq] : map[toSq];
    if (!captured) return 0;
    var attacker = map[fromSq];
    if (!attacker) return -100000;
    var promos = promoType ? [promoType] : promoTypesFor(map, fromSq, toSq);
    var best = null;
    for (var p = 0; p < promos.length; p++) {
      var sim = simulateCapture(map, fromSq, toSq, epSq, promos[p]);
      if (!sim) continue;
      var net = VALUES[captured.type] -
        exchangeNet(sim.board, toSq, opp(attacker.color), sim.value);
      if (best === null || net > best) best = net;
    }
    return best === null ? -100000 : best;
  }

  // Miglior guadagno netto (cp) per `attackerColor` catturando il pezzo in
  // sq, con scambi legali (pin/scacchi rispettati). epSquare: casa en
  // passant della FEN, se il pedone in sq puo' essere catturato en passant.
  // <=0 significa cattura non conveniente o illegale.
  function seeNet(map, sq, attackerColor, epSquare) {
    var target = map[sq];
    if (!target || target.color === attackerColor || target.type === 'k') return 0;
    var best = null;
    attackersOf(map, sq, attackerColor).forEach(function (a) {
      var net = seeCaptureNet(map, a.square, sq, false);
      if (net > -100000 && (best === null || net > best)) best = net;
    });
    // Cattura en passant del pedone appena avanzato di due
    if (target.type === 'p' && epSquare && epSquare[0] === sq[0]) {
      var pos = sqToXY(sq);
      [-1, 1].forEach(function (dx) {
        var fromSq = xyToSq(pos.x + dx, pos.y);
        var pc = fromSq && map[fromSq];
        if (pc && pc.type === 'p' && pc.color === attackerColor) {
          var net = seeCaptureNet(map, fromSq, epSquare, true);
          if (net > -100000 && (best === null || net > best)) best = net;
        }
      });
    }
    return best === null ? 0 : best;
  }

  // Materiale sacrificato dalla mossa uci in fenBefore (cp, >=0): quanto
  // guadagnerebbe l'avversario catturando il pezzo mosso (SEE legale, en
  // passant incluso), al netto di quanto la mossa ha gia' catturato.
  // Caso matto: nessuna cattura e' legale, ma se il pezzo resta en prise
  // (es. Dxh7# con re che potrebbe prendere) il sacrificio conta lo stesso.
  function sacrificedValueOf(fenBefore, uci) {
    var parsed = parseFenBoard(fenBefore);
    var parts = uciParts(uci);
    if (!parsed || !parts) return 0;
    var piece = parsed.map[parts.from];
    if (!piece || piece.type === 'k') return 0;
    var isEp = piece.type === 'p' && parsed.ep === parts.to &&
      !parsed.map[parts.to] && parts.from[0] !== parts.to[0];
    var captured = isEp ? parsed.map[parts.to[0] + parts.from[1]]
      : parsed.map[parts.to];
    var capturedVal = captured ? VALUES[captured.type] : 0;
    var movedVal = parts.promotion ? VALUES[parts.promotion] : VALUES[piece.type];
    var res = applyUci(fenBefore, uci);
    if (!res) return 0;
    var after = parseFenBoard(res.chess.fen());
    if (!after) return 0;
    if (res.chess.isCheckmate()) {
      var atks = attackersOf(after.map, parts.to, opp(piece.color));
      var defended = attackersOf(after.map, parts.to, piece.color).length > 0;
      /* Il re non puo' catturare un pezzo difeso: se e' l'unico
         attaccante (es. Dxh7# difesa dall'alfiere) la cattura e'
         illegale e non c'e' nessun sacrificio. */
      atks = atks.filter(function (a) {
        return !(a.type === 'k' && defended);
      });
      if (!atks.length) return 0; // matto con pezzo al sicuro: nessun sacrificio
      var attackerVal = atks[0].type === 'k' ? 0 : atks[0].value;
      /* Cattura con promozione: se difeso, la ricattura vince il
         pezzo promosso; chi cattura sotto-promuove a cavallo (300),
         non regala una donna da ricatturare. */
      if (atks[0].type === 'p' &&
          promoTypesFor(after.map, atks[0].square, parts.to).length > 1)
        attackerVal = VALUES.n;
      var gain = capturedVal + (defended ? attackerVal : 0) - movedVal;
      return gain < 0 ? -gain : 0;
    }
    var net = seeNet(after.map, parts.to, opp(piece.color), after.ep);
    return Math.max(0, net - capturedVal);
  }

  // Ricerca materiale limitata (solo catture/promozioni, mosse legali vere):
  // scopre deviazioni e sovraccarichi che il SEE su una casa non vede
  // (es. Txf2! devia il re e poi cade la torre). Ritorna il guadagno netto
  // materiale per oppColor rispetto alla posizione iniziale, o null se il
  // budget nodi e' esaurito (in quel caso si ripiega sul SEE).
  function captureSearchNet(fenAfter, moverColor, firstUci, budget) {
    var startMap = parseFenBoard(fenAfter);
    if (!startMap) return null;
    var oppColor = opp(moverColor);
    var startDiff = materialFor(startMap.map, oppColor) -
      materialFor(startMap.map, moverColor);
    var parts = uciParts(firstUci);
    if (!parts) return null;
    var firstPiece = startMap.map[parts.from];
    if (!firstPiece) return null;
    var isEp = firstPiece.type === 'p' && startMap.ep === parts.to &&
      !startMap.map[parts.to] && parts.from[0] !== parts.to[0];
    var epSq = isEp ? parts.to[0] + parts.from[1] : null;
    var captured = epSq ? startMap.map[epSq] : startMap.map[parts.to];
    if (!captured) return null;
    /* Promozione della prima cattura: quella dichiarata in UCI
       (dxe1c non diventa dxe1d nella ricerca). */
    var firstSim = simulateCapture(startMap.map, parts.from, parts.to, epSq,
      parts.promotion);
    if (!firstSim) return null;
    var firstGain = VALUES[captured.type] +
      (firstSim.value > VALUES[firstPiece.type] ? firstSim.value - VALUES.p : 0);

    // Ricerca sulla mappa interna: catture pseudo-legali filtrate dalla
    // sicurezza del re (simulateCapture), niente generazione SAN.
    function search(board, side, depth, diff, alpha, beta) {
      if (budget.nodes-- <= 0) { budget.exhausted = true; return diff; }
      if (depth === 0) return diff;
      var maximizing = side === oppColor;
      var best = diff; // chi muove puo' sempre fermarsi
      if (maximizing) { if (best > alpha) alpha = best; }
      else if (best < beta) beta = best;
      if (alpha >= beta) return best;

      // Genera catture legali di `side` + promozioni senza cattura
      var options = [];
      for (var sq in board) {
        var target = board[sq];
        if (target.color === side || target.type === 'k') continue;
        var atks = attackersOf(board, sq, side);
        for (var i = 0; i < atks.length; i++) {
          var promos = promoTypesFor(board, atks[i].square, sq);
          for (var p = 0; p < promos.length; p++) {
            var sim = simulateCapture(board, atks[i].square, sq, null,
              promos[p]);
            if (!sim) continue;
            var gain = VALUES[target.type] +
              (sim.value > VALUES[atks[i].type] ? sim.value - VALUES.p : 0);
            options.push({ board: sim.board, gain: gain });
          }
        }
      }
      for (var psq in board) {
        var pc = board[psq];
        if (pc.color !== side || pc.type !== 'p') continue;
        var promoRank = side === 'w' ? '7' : '2';
        if (psq[1] !== promoRank) continue;
        var ahead = psq[0] + (side === 'w' ? '8' : '1');
        if (board[ahead]) continue;
        /* Donna e cavallo: la sotto-promozione puo' perdere meno
           se il pezzo promosso viene catturato subito. */
        ['q', 'n'].forEach(function (promoType) {
          var next = cloneMap(board);
          delete next[psq];
          next[ahead] = { type: promoType, color: side };
          var kSq = kingSqOf(next, side);
          if (kSq && attackersOf(next, kSq, opp(side)).length) return;
          options.push({ board: next, gain: VALUES[promoType] - VALUES.p });
        });
      }
      options.sort(function (a, b) { return b.gain - a.gain; });

      for (var j = 0; j < options.length; j++) {
        var delta = maximizing ? options[j].gain : -options[j].gain;
        var v = search(options[j].board, opp(side), depth - 1,
          diff + delta, alpha, beta);
        if (budget.exhausted) return diff;
        if (maximizing) {
          if (v > best) best = v;
          if (best > alpha) alpha = best;
        } else {
          if (v < best) best = v;
          if (best < beta) beta = best;
        }
        if (alpha >= beta) break;
      }
      return best;
    }
    var value = search(firstSim.board, moverColor, 5,
      startDiff + firstGain, -100000, 100000);
    return budget.exhausted ? null : value - startDiff;
  }

  // Dopo la mossa giocata: miglior cattura legale dell'avversario che guadagna
  // materiale davvero (SEE legale + ricerca catture per le deviazioni).
  // Ritorna {san, capturedType, capturedSq, net} o null.
  function bestHangingCapture(fenAfter, moverColor) {
    var chess = newChess(fenAfter);
    var parsed = parseFenBoard(fenAfter);
    if (!chess || !parsed || chess.turn() !== opp(moverColor)) return null;
    var moves;
    try { moves = chess.moves({ verbose: true }); } catch (e) { return null; }
    // 1) SEE legale per ogni cattura dell'avversario
    var entries = [];
    moves.forEach(function (mv) {
      if (!mv.captured) return;
      var isEp = !!(mv.flags && mv.flags.indexOf('e') !== -1);
      entries.push({
        mv: mv,
        capturedSq: isEp ? mv.to[0] + mv.from[1] : mv.to,
        /* Promozione specifica della mossa: dxe1=D e dxe1=C hanno
           netti diversi, la SAN mostrata deve corrispondere. */
        net: seeCaptureNet(parsed.map, mv.from, mv.to, isEp, mv.promotion)
      });
    });
    if (!entries.length) return null;
    // 2) Ricerca catture (deviazioni/inchiodature relative) sui candidati
    // che contano, in entrambe le direzioni:
    //  - verso l'alto: SEE basso ma deviazione vincente (Txf2!);
    //  - verso il basso: SEE alto ma la cattura perde altrove
    //    (Axc4?? Dxd7: alfiere inchiodato relativo alla donna).
    // Nel secondo caso vale il minimo reale tra SEE e ricerca: se catturare
    // costa la donna, il pezzo non e' in presa.
    var budget = { nodes: 160, exhausted: false };
    var targets = [];
    entries.slice().sort(function (a, b) { return b.net - a.net; })
      .slice(0, 2).forEach(function (e) { if (e.net > 0) targets.push(e); });
    entries.slice().sort(function (a, b) {
      return VALUES[b.mv.captured] - VALUES[a.mv.captured];
    }).forEach(function (e) {
      if (targets.length < 4 && e.net < 100 && targets.indexOf(e) === -1) targets.push(e);
    });
    targets.forEach(function (e) {
      if (budget.exhausted) return;
      var searchNet = captureSearchNet(fenAfter, moverColor,
        e.mv.from + e.mv.to + (e.mv.promotion || ''), budget);
      if (searchNet === null) return;
      e.net = e.net >= 100 ? Math.min(e.net, searchNet)
        : Math.max(e.net, searchNet);
    });
    var best = null;
    entries.forEach(function (e) {
      if (e.net > 0 && (!best || e.net > best.net)) {
        best = { san: sanIt(e.mv.san),
          uci: e.mv.from + e.mv.to + (e.mv.promotion || ''),
          capturedType: e.mv.captured, capturedSq: e.capturedSq,
          net: e.net, attackerType: e.mv.piece };
      }
    });
    return best;
  }

  // L'avversario puo' neutralizzare la tattica catturando il pezzo in
  // `toSq` a circa pari materiale (SEE >= -50: es. Ce7+ Cxe7 dxe7, scambio
  // pari e bersagli salvi) senza perdere nessuno dei bersagli in
  // `targetSqs`? Dopo la cattura si guarda anche ogni ricattura sensata:
  // se in una di queste posizioni un bersaglio resta vincibile (SEE > 50,
  // es. il catturante difendeva il bersaglio e lo ha abbandonato, o la
  // ricattura crea l'attacco), la cattura costa il bersaglio e la tattica
  // regge. Solo catture legali: simulateCapture esclude chi e' inchiodato
  // o non risolve uno scacco.
  function captureNeutralizes(map, toSq, moverColor, targetSqs) {
    var oppColor = opp(moverColor);
    var attackers = attackersOf(map, toSq, oppColor);
    for (var i = 0; i < attackers.length; i++) {
     /* Ogni promozione del catturante e' una neutralizzazione
        distinta (scacchiera e valore in presa diversi). */
     var promos = promoTypesFor(map, attackers[i].square, toSq);
     for (var p = 0; p < promos.length; p++) {
      if (seeCaptureNet(map, attackers[i].square, toSq, false,
          promos[p]) < -50) continue;
      var sim = simulateCapture(map, attackers[i].square, toSq, null,
        promos[p]);
      if (!sim) continue;
      var boards = [sim.board];
      attackersOf(sim.board, toSq, moverColor).forEach(function (a) {
        if (seeCaptureNet(sim.board, a.square, toSq, false) < -50) return;
        promoTypesFor(sim.board, a.square, toSq).forEach(function (rp) {
          var r = simulateCapture(sim.board, a.square, toSq, null, rp);
          if (r) boards.push(r.board);
        });
      });
      var losesTarget = boards.some(function (board) {
        return targetSqs.some(function (sq) {
          var t = board[sq];
          return t && t.color === oppColor && t.type !== 'k' &&
            seeNet(board, sq, moverColor) > 50;
        });
      });
      if (!losesTarget) return true;
     }
    }
    return false;
  }

  // Forchetta creata dal pezzo mosso in `toSq`: attacca re+pezzo o 2 pezzi
  // di valore. Gate SEE: il pezzo che forca non deve poter essere catturato
  // a circa pari materiale salvando i bersagli (Cxe7 dxe7 annulla la
  // forchetta anche se lo scambio e' pari) e almeno un bersaglio non-re
  // deve essere davvero vincibile negli scambi. pvDelta (guadagno
  // materiale nella variante principale, se noto) puo' riabilitare una
  // forchetta che il SEE da solo boccia, es. sacrificio con seguito forzato.
  function forkByMovedPiece(fenAfter, toSq, moverColor, pvDelta) {
    var parsed = parseFenBoard(fenAfter);
    if (!parsed) return null;
    var piece = parsed.map[toSq];
    /* Anche il pedone forca (d4-d5 attacca Cc6 e Ae6): stessi gate
       SEE sotto, niente esclusione per tipo. Solo il re resta fuori. */
    if (!piece || piece.color !== moverColor || piece.type === 'k') return null;
    var targets = [];
    attacksFrom(parsed.map, toSq).forEach(function (sq) {
      var t = parsed.map[sq];
      if (!t || t.color === moverColor) return;
      if (t.type === 'k' || VALUES[t.type] >= 300) {
        targets.push({ square: sq, type: t.type, value: VALUES[t.type] });
      }
    });
    if (targets.length < 2) return null;
    var hasKing = targets.some(function (t) { return t.type === 'k'; });
    if (!hasKing) {
      var valuable = targets.filter(function (t) { return t.value >= 300; });
      if (valuable.length < 2) return null;
    }
    var pvProves = isNum(pvDelta) && pvDelta >= 200;
    if (!pvProves) {
      // Il forchettante cade a circa pari materiale e i bersagli si
      // salvano: niente forchetta, anche se lo scambio non perde nulla.
      var targetSqs = targets.filter(function (t) { return t.type !== 'k'; })
        .map(function (t) { return t.square; });
      if (captureNeutralizes(parsed.map, toSq, moverColor, targetSqs)) return null;
      // Almeno un bersaglio deve fruttare materiale negli scambi legali:
      // due pezzi difesi a sufficienza si salvano entrambi.
      var hasRealTarget = targets.some(function (t) {
        return t.type !== 'k' && seeNet(parsed.map, t.square, moverColor) > 50;
      });
      if (!hasRealTarget) return null;
    }
    targets.sort(function (a, b) { return b.value - a.value; });
    return { pieceType: piece.type, fromSq: toSq, targets: targets };
  }

  // Inchiodatura semplice creata dal pezzo scorrevole mosso in `toSq`:
  // sulla stessa linea, dietro un pezzo avversario c'e' il re (assoluta)
  // o un pezzo piu' prezioso (relativa).
  function pinByMovedPiece(fenAfter, toSq, moverColor, pvDelta) {
    var parsed = parseFenBoard(fenAfter);
    if (!parsed) return null;
    var piece = parsed.map[toSq];
    if (!piece || piece.color !== moverColor) return null;
    if (piece.type !== 'b' && piece.type !== 'r' && piece.type !== 'q') return null;
    // Gate SEE (sotto, per linea): se il pezzo che inchioda puo' essere
    // catturato a circa pari materiale senza perdere il pezzo inchiodato
    // o quello dietro, l'inchiodatura non regge un turno.
    var pvProves = isNum(pvDelta) && pvDelta >= 200;
    var pos = sqToXY(toSq);
    var dirs = [];
    if (piece.type === 'b' || piece.type === 'q') dirs = dirs.concat([[1,1],[1,-1],[-1,1],[-1,-1]]);
    if (piece.type === 'r' || piece.type === 'q') dirs = dirs.concat([[1,0],[-1,0],[0,1],[0,-1]]);
    for (var i = 0; i < dirs.length; i++) {
      var x = pos.x, y = pos.y, first = null;
      while (true) {
        x += dirs[i][0]; y += dirs[i][1];
        var sq = xyToSq(x, y);
        if (!sq) break;
        var pc = parsed.map[sq];
        if (!pc) continue;
        if (!first) {
          if (pc.color === moverColor || pc.type === 'k') break;
          first = { square: sq, type: pc.type, value: VALUES[pc.type] };
          continue;
        }
        // secondo pezzo sulla linea
        if (pc.color !== moverColor &&
            (pc.type === 'k' || VALUES[pc.type] > first.value)) {
          if (!pvProves && captureNeutralizes(parsed.map, toSq, moverColor,
              [first.square, sq])) break; // cattura a pari: linea annullata
          return { pieceType: piece.type, pinned: first,
            behind: { square: sq, type: pc.type }, absolute: pc.type === 'k' };
        }
        break;
      }
    }
    return null;
  }

  function materialFor(map, color) {
    var total = 0;
    for (var s in map) {
      if (map[s].color === color && map[s].type !== 'k') total += VALUES[map[s].type];
    }
    return total;
  }

  // Variazione materiale (cp, per moverColor) lungo una PV UCI
  function pvMaterialDelta(fen, pv, moverColor) {
    if (!Array.isArray(pv) || !pv.length) return null;
    var chess = newChess(fen);
    var before = parseFenBoard(fen);
    if (!chess || !before) return null;
    var startDiff = materialFor(before.map, moverColor) - materialFor(before.map, opp(moverColor));
    var played = 0;
    for (var i = 0; i < pv.length && i < 10; i++) {
      var parts = uciParts(pv[i]);
      if (!parts) break;
      try { chess.move(parts); played++; } catch (e) { break; }
    }
    if (!played) return null;
    var after = parseFenBoard(chess.fen());
    if (!after) return null;
    var endDiff = materialFor(after.map, moverColor) - materialFor(after.map, opp(moverColor));
    return endDiff - startDiff;
  }

  function isPassedPawn(map, sq) {
    var piece = map[sq];
    if (!piece || piece.type !== 'p') return false;
    var pos = sqToXY(sq);
    var dir = piece.color === 'w' ? 1 : -1;
    for (var x = pos.x - 1; x <= pos.x + 1; x++) {
      var y = pos.y + dir;
      while (y >= 0 && y <= 7) {
        var s = xyToSq(x, y);
        var pc = s && map[s];
        if (pc && pc.type === 'p' && pc.color !== piece.color) return false;
        y += dir;
      }
    }
    return true;
  }

  function kingSquare(map, color) {
    for (var s in map) if (map[s].type === 'k' && map[s].color === color) return s;
    return null;
  }

  // Scudo pedonale + attaccanti vicino al re: solo fatti misurabili
  function kingExposure(map, color) {
    var kSq = kingSquare(map, color);
    if (!kSq) return null;
    var pos = sqToXY(kSq);
    var shield = 0, shieldSquares = 0;
    var dy = color === 'w' ? 1 : -1;
    [-1, 0, 1].forEach(function (dx) {
      var s = xyToSq(pos.x + dx, pos.y + dy);
      if (!s) return;
      shieldSquares++;
      var pc = map[s];
      if (pc && pc.type === 'p' && pc.color === color) shield++;
    });
    var attackersNear = 0;
    for (var s2 in map) {
      var pc2 = map[s2];
      if (pc2.color === color || pc2.type === 'p' || pc2.type === 'k') continue;
      var atk = attacksFrom(map, s2);
      var near = atk.some(function (a) {
        var ap = sqToXY(a);
        return Math.abs(ap.x - pos.x) <= 1 && Math.abs(ap.y - pos.y) <= 1;
      });
      if (near) attackersNear++;
    }
    return { kingSq: kSq, shield: shield, shieldSquares: shieldSquares, attackersNear: attackersNear };
  }

  /* ---------------- spiegazione mossa ---------------- */

  var RULES = {
    'matto': 'Prima di muovere, controlla sempre scacchi, catture e minacce: i matti si vedono cercando gli scacchi per primi.',
    'pezzo-in-presa': 'Prima di confermare una mossa chiediti: cosa puo\' catturare l\'avversario adesso?',
    'forchetta': 'Cerca gli scacchi che attaccano contemporaneamente un altro pezzo importante.',
    'inchiodatura': 'Quando un pezzo e\' sulla stessa linea del re o della donna, controlla se puo\' davvero muoversi.',
    'materiale': 'Conta sempre attaccanti e difensori prima di entrare in uno scambio.',
    'sicurezza-re': 'Tieni i pedoni davanti al re fermi finche\' non hai un piano chiaro: ogni pedone mosso crea case deboli.',
    'pedone-passato': 'Un pedone passato va spinto e sostenuto: diventa piu\' forte a ogni passo.',
    'colonna-aperta': 'Le torri stanno sulle colonne aperte: da li\' attaccano e entrano in settima.',
    'sviluppo': 'In apertura sviluppa i pezzi leggeri e arrocca presto: il re al centro e\' un bersaglio.',
    'centro': 'Controllare il centro da\' spazio e mobilita\' a tutti i pezzi.',
    'generico': 'Confronta sempre la tua mossa con almeno un\'alternativa prima di giocarla.'
  };

  function fmtPawns(cp) {
    var v = Math.abs(cp) / 100;
    return v.toFixed(1).replace('.', ',');
  }

  /*
   * explainMove({fenBefore, playedUci, bestUci, color?, cpBefore, cpBest,
   *              cpAfter, mateBest?, mateAfter?, pvBest, pvPlayed,
   *              sanPlayed?, sanBest?})
   * cp/mate dal punto di vista del Bianco. -> {title, body, rule, theme}
   */
  function explainMoveUncached(input) {
    input = input || {};
    var fen = input.fenBefore;
    var parsedBefore = parseFenBoard(fen);
    var color = input.color === 'b' || input.color === 'w' ? input.color
      : (parsedBefore ? parsedBefore.turn : 'w');
    var playedUci = input.playedUci || null;
    var bestUci = input.bestUci || null;
    var playedIsBest = !!(playedUci && bestUci && playedUci === bestUci);

    var sanPlayed = normalizeSanInput(input.sanPlayed);
    var sanBest = normalizeSanInput(input.sanBest);

    /* wpLoss dai mate se presenti (cp placeholder di linea mate):
       senza, un matto in 3 mancato con cpBest 0/cpAfter +300 dava
       wpLoss 0 e la spiegazione usciva 'Centro'/'Mossa giocabile'
       invece di 'Matto mancato'. */
    var refCpE = evalCpWhite(input.mateBest, input.cpBest);
    if (refCpE === null && isNum(input.cpBefore)) refCpE = input.cpBefore;
    var afterCpE = evalCpWhite(input.mateAfter, input.cpAfter);
    var wpLoss = (refCpE !== null && afterCpE !== null)
      ? clamp(winPctFor(color, refCpE) - winPctFor(color, afterCpE), 0, 100)
      : null;
    /* Gate titoli "mancata"/posizionali sulla best e "Perdita di
       materiale": se la giocata vale quanto la best (wpLoss nota
       <5) non si dichiara mancata una forchetta/inchiodatura ne'
       un'idea posizionale, ne' persa la partita in materiale: e'
       una mossa giocabile equivalente (es. Txa8+ che vince la donna
       come Cc7+ forchetta, cp 900/900). La wpLoss del gate e' nota
       solo da cpBest/mateBest+cpAfter/mateAfter, o dichiarata dal
       chiamante: il solo cpBefore (fallback di wpLoss sopra) non
       basta a sopprimere la tattica, puo' essere un placeholder di
       cache mentre la tattica e' vera. */
    var gateWpLoss = (evalCpWhite(input.mateBest, input.cpBest) !== null &&
        afterCpE !== null) ? wpLoss
      : (isNum(input.wpLoss) ? clamp(input.wpLoss, 0, 100) : null);
    var missedGate = playedIsBest || gateWpLoss === null || gateWpLoss >= 5;

    var playedRes = playedUci ? applyUci(fen, playedUci) : null;
    var bestRes = bestUci ? applyUci(fen, bestUci) : null;
    // SAN coerente in italiano: se la mossa UCI e' legale, la SAN la
    // calcoliamo noi (input inglese/italiano/ambiguo non conta).
    if (playedRes) sanPlayed = sanIt(playedRes.move.san);
    if (bestRes) sanBest = sanIt(bestRes.move.san);
    var fenAfterPlayed = playedRes ? playedRes.chess.fen() : null;
    var fenAfterBest = bestRes ? bestRes.chess.fen() : null;

    function result(theme, title, body) {
      return { title: title, body: body, rule: RULES[theme] || RULES.generico, theme: theme };
    }
    var prefix = sanPlayed
      ? (playedIsBest ? 'La tua mossa ' + sanPlayed + ': ' : 'Hai giocato ' + sanPlayed + '. ')
      : '';
    var bestPart = (!playedIsBest && sanBest)
      ? ' Meglio ' + sanBest + '.'
      : '';
    // Framing uniforme dei rami posizionali/tattici sulla migliore.
    var bestPrefix = playedIsBest ? prefix
      : (sanPlayed && sanBest ? 'Hai giocato ' + sanPlayed + '. Meglio ' + sanBest + ': '
        : (sanBest ? 'Meglio ' + sanBest + ': ' : prefix));

    // Guadagno materiale nella variante principale della migliore (gate PV
    // per le tattiche: se la PV non guadagna, non si dichiara vincente).
    var deltaBestEarly = pvMaterialDelta(fen, input.pvBest, color);
    var deltaPlayedEarly = pvMaterialDelta(fen, input.pvPlayed, color);

    /* 0. Matto inevitabile: anche la migliore subisce matto forzato.
       Non si incolpa la mossa giocata ne' si suggerisce un'alternativa
       che non salva. */
    var mateBestAgainst = isNum(input.mateBest) && input.mateBest !== 0 &&
      ((color === 'w' && input.mateBest < 0) || (color === 'b' && input.mateBest > 0));
    var mateAfterAgainst = isNum(input.mateAfter) && input.mateAfter !== 0 &&
      ((color === 'w' && input.mateAfter < 0) || (color === 'b' && input.mateAfter > 0));
    // Se perfino la migliore subisce matto forzato, il matto era inevitabile
    // (a meno che la giocata non abbia chiuso la partita in patta/matto).
    var playedEndedOk = false;
    if (fenAfterPlayed) {
      var endChess = newChess(fenAfterPlayed);
      if (endChess && (endChess.isCheckmate() || endChess.isStalemate() || endChess.isDraw())) {
        playedEndedOk = true;
      }
    }
    // Solo se il matto e' confermato ANCHE dopo la giocata: con
    // mateAfter null il matto e' stato evitato, non era inevitabile.
    var mateInevitable = mateBestAgainst && mateAfterAgainst && !playedEndedOk;
    if (!mateInevitable && fenAfterPlayed && fen) {
      // Verifica esaustiva: l'avversario matta in 1 dopo la giocata e
      // avrebbe mattato in 1 dopo QUALSIASI mossa legale.
      var oppMatesIn1 = function (fenPos) {
        var c = newChess(fenPos);
        if (!c) return false;
        var ms = [];
        try { ms = c.moves({ verbose: true }); } catch (e) { return false; }
        return ms.some(function (mv) { return mv.san && mv.san.indexOf('#') !== -1; });
      };
      if (oppMatesIn1(fenAfterPlayed)) {
        var base = newChess(fen);
        var legal = [];
        try { legal = base ? base.moves({ verbose: true }) : []; } catch (e) { legal = []; }
        if (legal.length && legal.every(function (mv) {
          var r = applyUci(fen, mv.from + mv.to + (mv.promotion || ''));
          return r && oppMatesIn1(r.chess.fen());
        })) mateInevitable = true;
      }
    }
    if (mateInevitable) {
      return result('matto', 'Matto inevitabile',
        prefix + 'Il matto era inevitabile: la posizione era gia\' persa e ' +
        'qualunque mossa giocassi l\'avversario aveva un matto forzato. ' +
        'Questa mossa non e\' la causa della sconfitta.');
    }

    /* 1. Matto: dato dalla giocata, evitato, mancato, o subito dopo */
    if (playedRes && playedRes.chess.isCheckmate()) {
      return result('matto', 'Scacco matto',
        prefix + (playedIsBest ? 'e\' matto' : 'Matto') +
        ': il re avversario non ha case di fuga ne\' difese.');
    }
    /* mateAfter assente (undefined) vale come null: nessun matto
       forzato riportato dopo la giocata = evitato. Con ===null i
       caller che omettono il campo perdevano il ramo. */
    /* Giocata = best: non ha evitato nulla, mateAfter omesso e'
       solo un dato incompleto (la best stessa subiva il matto). */
    if (mateBestAgainst && input.mateAfter == null && !playedEndedOk &&
        !playedIsBest) {
      return result('matto', 'Matto evitato',
        prefix + 'La posizione minacciava un matto forzato, ma dopo la tua ' +
        'mossa il matto non e\' piu\' forzato: lo hai evitato' +
        (wpLoss !== null && wpLoss >= 10
          ? ', anche se la posizione resta difficile.'
          : '.'));
    }
    if (mateAfterAgainst && !mateBestAgainst) {
      var mateInAgainst = Math.abs(input.mateAfter);
      return result('matto', 'Matto forzato subito',
        prefix + 'Ora l\'avversario ha un matto forzato in ' + mateInAgainst +
        (mateInAgainst === 1 ? ' mossa.' : ' mosse.') + bestPart);
    }
    var bestIsMate = !!(bestRes && bestRes.chess.isCheckmate());
    var mateBestForMover = isNum(input.mateBest) &&
      ((color === 'w' && input.mateBest > 0) || (color === 'b' && input.mateBest < 0));
    if (bestIsMate && !playedIsBest) {
      return result('matto', 'Matto mancato',
        prefix + 'C\'era matto in una mossa con ' + sanBest + '.');
    }
    if (mateBestForMover && !playedIsBest && wpLoss !== null && wpLoss >= 10) {
      var mateIn = Math.abs(input.mateBest);
      return result('matto', 'Matto mancato',
        prefix + 'Esisteva un matto forzato in ' + mateIn + (mateIn === 1 ? ' mossa' : ' mosse') +
        (sanBest ? ', a partire da ' + sanBest : '') + '.' + bestPart);
    }
    if (fenAfterPlayed) {
      var oppChess = newChess(fenAfterPlayed);
      if (oppChess && !oppChess.isCheckmate() && !oppChess.isStalemate()) {
        var oppMoves = [];
        try { oppMoves = oppChess.moves({ verbose: true }); } catch (e) { oppMoves = []; }
        for (var i = 0; i < oppMoves.length; i++) {
          if (oppMoves[i].san && oppMoves[i].san.indexOf('#') !== -1) {
            return result('matto', 'Matto subito',
              prefix + 'Ora l\'avversario puo\' dare matto con ' + sanIt(oppMoves[i].san) +
              '.' + bestPart);
          }
        }
      }
    }
    /* 2. Pezzo in presa dopo la mossa giocata (cattura legale + SEE > 0).
       Solo se la valutazione conferma una perdita reale: evita sia claim
       contraddetti dal motore sia calcoli inutili sulle mosse buone. */
    if (fenAfterPlayed && !playedIsBest && (wpLoss === null || wpLoss >= 5)) {
      var hang = bestHangingCapture(fenAfterPlayed, color);
      if (hang && hang.net >= 100 && (wpLoss === null || wpLoss >= 5 || hang.net >= 300)) {
        // L'etichetta nomina il pezzo catturato, non il netto SEE:
        // il netto puo' includere seguiti e non coincide col pezzo perso.
        var what = 'perdi ' + PIECE_IT[hang.capturedType];
        return result('pezzo-in-presa', 'Pezzo in presa',
          prefix + PIECE_IT_CAP[hang.capturedType] + ' in ' + hang.capturedSq +
          ' resta in presa: l\'avversario puo\' giocare ' + hang.san + ' e ' + what +
          ' (circa ' + fmtPawns(hang.net) + ' pedoni).' + bestPart);
      }
    }

    /* 3. Forchetta / inchiodatura create dalla mossa migliore.
       Gate wpLoss (missedGate): con giocata equivalente alla best
       non e' "mancata" niente. */
    // Gate PV: se la variante principale (abbastanza lunga) non guadagna
    // materiale, la tattica non e' vincente qualunque cosa dica il SEE.
    var pvContradicts = deltaBestEarly !== null && Array.isArray(input.pvBest) &&
      input.pvBest.length >= 3 && deltaBestEarly <= 0 && !mateBestForMover;
    // Costo materiale nella PV della migliore: una spiegazione posizionale
    // (colonna/centro/sviluppo/pedone passato) non deve nasconderlo.
    // Soglia 150cp: Td1 Axd1 Rxd1 perde qualita' netta -180 (T vs A=320).
    var pvCostNote = (deltaBestEarly !== null && deltaBestEarly <= -150 &&
        !mateBestForMover)
      ? ' Attenzione pero\': nella variante principale perdi circa ' +
        fmtPawns(-deltaBestEarly) + ' pedoni di materiale, quindi il compenso ' +
        'deve arrivare da attivita\' e posizione, non dai pezzi.'
      : '';
    if (bestRes && bestUci && missedGate) {
      var bestTo = bestUci.slice(2, 4);
      var fork = pvContradicts ? null
        : forkByMovedPiece(fenAfterBest, bestTo, color, deltaBestEarly);
      if (fork) {
        var tNames = fork.targets.map(function (t) {
          return PIECE_IT[t.type] + ' in ' + t.square;
        }).join(' e ');
        var forkBody = bestPrefix +
          PIECE_IT[fork.pieceType] + ' crea una forchetta attaccando contemporaneamente ' +
          tNames + '. L\'avversario non puo\' salvare tutto.';
        return result('forchetta', playedIsBest ? 'Forchetta' : 'Forchetta mancata', forkBody);
      }
      var pin = pvContradicts ? null
        : pinByMovedPiece(fenAfterBest, bestTo, color, deltaBestEarly);
      if (pin && (pin.absolute || pin.pinned.value >= 300)) {
        /* Allineamento linea/pezzzo: alfiere su diagonale, torre su
           colonna/traversa, donna sempre. Torre su diagonale o
           alfiere su ortogonale non possono restare sulla linea. */
        var pinDx = Math.abs(FILES.indexOf(pin.behind.square[0]) -
          FILES.indexOf(pin.pinned.square[0]));
        var pinDy = Math.abs(Number(pin.behind.square[1]) -
          Number(pin.pinned.square[1]));
        var pinDiagonal = pinDx === pinDy;
        var pinCanSlide = pin.pinned.type === 'q' ||
          (pin.pinned.type === 'b' && pinDiagonal) ||
          (pin.pinned.type === 'r' && !pinDiagonal);
        var pinBody = bestPrefix +
          PIECE_IT[pin.pinned.type] + ' in ' + pin.pinned.square + ' resta ' +
          ((pin.pinned.type === 'r' || pin.pinned.type === 'q')
            ? 'inchiodata' : 'inchiodato') +
          (pin.absolute
            ? ': dietro c\'e\' il re, quindi non puo\' abbandonare la linea ' +
              'dell\'inchiodatura; ' +
              /* Un cavallo inchiodato in assoluto non puo' muoversi
                 affatto: ogni salto lascia la linea. Anche il pedone
                 si muove solo restando sulla linea (spinta su colonna
                 inchiodata / cattura sulla diagonale inchiodata).
                 Solo i pezzi scorrevoli si spostano lungo la linea. */
              (pin.pinned.type === 'n'
                ? 'un cavallo inchiodato non puo\' muoversi affatto: ' +
                  'ogni salto abbandonerebbe la linea.'
                : pin.pinned.type === 'p'
                  ? 'puo\' muoversi solo se resta sulla linea ' +
                    'dell\'inchiodatura, o catturare il pezzo inchiodante.'
                  : pinCanSlide
                    ? 'al massimo puo\' spostarsi lungo di essa ' +
                      'o catturare il pezzo inchiodante.'
                    : 'non puo\' muoversi affatto: le sue mosse ' +
                      'abbandonerebbero la linea.')
            : ': dietro c\'e\' ' + PIECE_IT[pin.behind.type] + ' in ' + pin.behind.square + '.');
        return result('inchiodatura', playedIsBest ? 'Inchiodatura' : 'Inchiodatura mancata', pinBody);
      }
    }

    /* 4. Forchetta avversaria resa possibile dalla mossa giocata */
    if (fenAfterPlayed && !playedIsBest && (wpLoss === null || wpLoss >= 8)) {
      var oc = newChess(fenAfterPlayed);
      if (oc) {
        var om = [];
        try { om = oc.moves({ verbose: true }); } catch (e2) { om = []; }
        for (var j = 0; j < om.length; j++) {
          // Forchetta sul re = scacco: filtra subito le altre mosse
          if (!om[j].san || (om[j].san.indexOf('+') === -1 && om[j].san.indexOf('#') === -1)) continue;
          var ouci = om[j].from + om[j].to + (om[j].promotion || '');
          var ores = applyUci(fenAfterPlayed, ouci);
          if (!ores) continue;
          var ofork = forkByMovedPiece(ores.chess.fen(), om[j].to, opp(color),
            deltaPlayedEarly !== null ? -deltaPlayedEarly : null);
          if (ofork && ofork.targets.some(function (t) { return t.type === 'k'; })) {
            return result('forchetta', 'Forchetta subita',
              prefix + 'Ora l\'avversario puo\' giocare ' + sanIt(om[j].san) +
              ': forchetta sul re e su ' +
              ofork.targets.filter(function (t) { return t.type !== 'k'; })
                .map(function (t) { return PIECE_IT[t.type] + ' in ' + t.square; }).join(' e ') +
              '.' + bestPart);
          }
        }
      }
    }

    /* 5. Materiale nella variante principale. Gate wpLoss: se la
       giocata vale quanto la best (compensazione/sacrificio) il
       delta materiale della PV troncata non e' una "Perdita di
       materiale / resti sotto". */
    var deltaPlayed = deltaPlayedEarly;
    if (!playedIsBest && (gateWpLoss === null || gateWpLoss >= 5) &&
        deltaPlayed !== null && deltaPlayed <= -200) {
      var pvSan = pvToSan(fen, input.pvPlayed, 6).join(' ');
      return result('materiale', 'Perdita di materiale',
        prefix + 'Nella variante principale (' + pvSan + ') resti sotto di circa ' +
        fmtPawns(-deltaPlayed) + ' pedoni.' + bestPart);
    }
    var deltaBest = deltaBestEarly;
    if (deltaBest !== null && deltaBest >= 200 && missedGate) {
      var pvSanB = pvToSan(fen, input.pvBest, 6).join(' ');
      return result('materiale', playedIsBest ? 'Guadagno di materiale' : 'Materiale mancato',
        bestPrefix +
        'nella variante principale (' + pvSanB + ') guadagni circa ' +
        fmtPawns(deltaBest) + ' pedoni.');
    }

    /* 6. Re esposto dopo la mossa giocata */
    if (fenAfterPlayed && parsedBefore && !playedIsBest &&
        (wpLoss === null || wpLoss >= 8)) {
      var afterMap = parseFenBoard(fenAfterPlayed);
      if (afterMap) {
        var expBefore = kingExposure(parsedBefore.map, color);
        var expAfter = kingExposure(afterMap.map, color);
        if (expAfter && expBefore &&
            expAfter.shield <= 1 && expAfter.shield < expBefore.shield &&
            expAfter.attackersNear >= 1) {
          return result('sicurezza-re', 'Re esposto',
            prefix + 'Indebolisci lo scudo di pedoni davanti al re in ' + expAfter.kingSq +
            ' mentre i pezzi avversari sono gia\' vicini: l\'attacco diventa molto piu\' facile.' +
            bestPart);
        }
      }
    }

    /* 7-10. Idee posizionali della migliore (pedone passato, colonna,
       arrocco/sviluppo, centro): stesso gate wpLoss dei titoli
       "mancata" — con giocata equivalente alla best non si presenta
       l'idea della best come se fosse stata persa; si cade nel
       fallback "Mossa giocabile". Con giocata = best restano. */
    /* 7. Pedone passato creato dalla migliore: solo se non cade gratis
       (gate SEE, es. Txd6) e la PV non lo smentisce. */
    if (missedGate && bestRes && bestRes.move.piece === 'p' && !pvContradicts) {
      var bestMap = parseFenBoard(fenAfterBest);
      if (bestMap && isPassedPawn(bestMap.map, bestUci.slice(2, 4)) &&
          seeNet(bestMap.map, bestUci.slice(2, 4), opp(color), bestMap.ep) <= 0 &&
          !(parsedBefore && isPassedPawn(parsedBefore.map, bestUci.slice(0, 2)))) {
        return result('pedone-passato', 'Pedone passato',
          bestPrefix +
          'crei un pedone passato in ' + bestUci.slice(2, 4) +
          ': nessun pedone avversario puo\' fermarlo sulle colonne vicine.' + pvCostNote);
      }
    }

    /* 8. Torre su colonna aperta / semiaperta con la migliore: solo se la
       colonna davanti alla torre e' davvero libera da pezzi propri. */
    if (missedGate && bestRes && bestRes.move.piece === 'r' && bestUci[0] !== bestUci[2]) {
      var bMap2 = parseFenBoard(fenAfterBest);
      if (bMap2) {
        var file = bestUci[2], ownPawns = 0, enemyPawns = 0;
        for (var s in bMap2.map) {
          var pc3 = bMap2.map[s];
          if (pc3.type === 'p' && s[0] === file) {
            if (pc3.color === color) ownPawns++; else enemyPawns++;
          }
        }
        // Pezzi propri sulla colonna davanti alla torre (verso il campo
        // avversario): la torre e' bloccata, non preme su nulla.
        var rookRank = parseInt(bestUci[3], 10);
        var dirRank = color === 'w' ? 1 : -1;
        var blockedByOwn = false, pathToSeventhClear = true;
        var seventhRank = color === 'w' ? 7 : 2;
        for (var rr = rookRank + dirRank; rr >= 1 && rr <= 8; rr += dirRank) {
          var pcAhead = bMap2.map[file + rr];
          if (pcAhead && pcAhead.color === color) blockedByOwn = true;
          if (pcAhead && ((color === 'w' && rr <= seventhRank) ||
              (color === 'b' && rr >= seventhRank))) pathToSeventhClear = false;
        }
        // "Preme sui pezzi" solo se il primo pezzo in linea sulla
        // colonna (in una delle due direzioni) e' avversario.
        var pressesEnemy = false;
        [1, -1].forEach(function (step) {
          for (var r2 = rookRank + step; r2 >= 1 && r2 <= 8; r2 += step) {
            var pcLine = bMap2.map[file + r2];
            if (pcLine) {
              if (pcLine.color !== color) pressesEnemy = true;
              break;
            }
          }
        });
        if (ownPawns === 0 && !blockedByOwn) {
          return result('colonna-aperta', enemyPawns === 0 ? 'Colonna aperta' : 'Colonna semiaperta',
            bestPrefix +
            'la torre occupa la colonna ' + file +
            (enemyPawns === 0 ? ', completamente aperta' : ', senza pedoni tuoi davanti') +
            (pressesEnemy
              ? ': da li\' preme sui pezzi avversari'
              : ': da li\' controlla la colonna') +
            (pathToSeventhClear && rookRank !== seventhRank
              ? ' e puo\' entrare in ' + (color === 'w' ? 'settima' : 'seconda') + ' traversa.'
              : '.') + pvCostNote);
        }
      }
    }

    /* 9. Arrocco / sviluppo con la migliore */
    if (missedGate && bestRes && bestRes.move.flags &&
        (bestRes.move.flags.indexOf('k') !== -1 || bestRes.move.flags.indexOf('q') !== -1)) {
      return result('sviluppo', 'Arrocco',
          bestPrefix +
        'il re va al sicuro e la torre entra in gioco.' + pvCostNote);
    }
    if (missedGate && bestRes && (bestRes.move.piece === 'n' || bestRes.move.piece === 'b')) {
      var fromRank = bestUci[1];
      if ((color === 'w' && fromRank === '1') || (color === 'b' && fromRank === '8')) {
        // "Prepara l'arrocco" solo se resta il diritto del lato del
        // pezzo sviluppato (b/c = lato di donna, f/g = lato di re) e il
        // re non e' gia' arroccato (es. re in g1/g8 o c1/c8).
        var castling = parsedBefore ? parsedBefore.castling : '-';
        var fromFile = bestUci[0];
        var relevantRight = (fromFile === 'f' || fromFile === 'g')
          ? (color === 'w' ? 'K' : 'k')
          : (fromFile === 'b' || fromFile === 'c')
            ? (color === 'w' ? 'Q' : 'q') : null;
        var hasCastlingRights = !!relevantRight &&
          castling.indexOf(relevantRight) !== -1;
        var kSqBefore = parsedBefore ? kingSqOf(parsedBefore.map, color) : null;
        var alreadyCastled = color === 'w'
          ? (kSqBefore === 'g1' || kSqBefore === 'c1')
          : (kSqBefore === 'g8' || kSqBefore === 'c8');
        return result('sviluppo', 'Sviluppo',
          bestPrefix +
          PIECE_IT[bestRes.move.piece] + ' entra in gioco' +
          (hasCastlingRights && !alreadyCastled
            ? ' e prepara l\'arrocco.'
            : ': un pezzo attivo in piu\' vale piu\' di una mossa di pedone a vuoto.') +
          pvCostNote);
      }
    }

    /* 10. Controllo del centro con la migliore */
    if (missedGate && bestRes && bestRes.move.piece === 'p') {
      var toSq = bestUci.slice(2, 4);
      if (['d4', 'e4', 'd5', 'e5'].indexOf(toSq) !== -1) {
        return result('centro', 'Centro',
          bestPrefix +
          'occupi il centro: piu\' spazio per i tuoi pezzi e meno per l\'avversario.' + pvCostNote);
      }
    }

    /* 11. Fallback onesto: niente tattiche inventate */
    if (playedIsBest) {
      var pvGood = pvToSan(fen, input.pvBest, 6).join(' ');
      return result('generico', 'Mossa migliore',
        prefix + 'e\' la prima scelta del motore' +
        (pvGood ? '. La continuazione principale e\' ' + pvGood + '.' : '.'));
    }
    if (wpLoss !== null && wpLoss <= 5) {
      return result('generico', 'Mossa giocabile',
        prefix + 'La differenza rispetto a ' + (sanBest || 'la migliore') +
        ' e\' piccola: entrambe le mosse sono giocabili, il motore preferisce ' +
        (sanBest || 'l\'alternativa') + ' per ragioni posizionali.');
    }
    var cpDiff = (refCpE !== null && afterCpE !== null)
      ? Math.abs(cpFor(color, refCpE) - cpFor(color, afterCpE)) : null;
    var pvBestSan = pvToSan(fen, input.pvBest, 6).join(' ');
    return result('generico', 'Mossa imprecisa',
      prefix + 'Il motore preferisce ' + (sanBest || 'un\'altra mossa') +
      (cpDiff !== null ? ' di circa ' + fmtPawns(cpDiff) + ' pedoni' : '') +
      ', ma non emerge una tattica semplice da nominare: il vantaggio e\' posizionale' +
      (pvBestSan ? ' e si vede nella variante ' + pvBestSan + '.' : '.'));
  }

  /* Cache spiegazioni: la revisione ri-renderizza le stesse mosse;
     chiave = input serializzato, LRU piccola, output identico. */
  var explainCache = new Map();
  function explainMove(input) {
    var key = null;
    try { key = JSON.stringify(input || {}); } catch (e) { key = null; }
    if (key && explainCache.has(key)) {
      var hit = explainCache.get(key);
      explainCache.delete(key);
      explainCache.set(key, hit);
      return { title: hit.title, body: hit.body, rule: hit.rule, theme: hit.theme };
    }
    var out = explainMoveUncached(input);
    if (key) {
      explainCache.set(key, out);
      if (explainCache.size > 64) {
        explainCache.delete(explainCache.keys().next().value);
      }
      return { title: out.title, body: out.body, rule: out.rule, theme: out.theme };
    }
    return out;
  }

  /* ---------------- lezioni post-partita ---------------- */

  var THEME_LESSON = {
    'pezzo-in-presa': { title: 'Controlla i pezzi in presa',
      body: 'Prima di confermare una mossa chiediti sempre: cosa puo\' catturare l\'avversario adesso?',
      action: 'Riprova le posizioni critiche e fai 10 puzzle su pezzi indifesi.' },
    'forchetta': { title: 'Attenzione alle forchette',
      body: 'Re e pezzi importanti sulla stessa diagonale o a distanza di cavallo sono bersagli da forchetta.',
      action: 'Allenati con puzzle sul tema forchetta.' },
    'inchiodatura': { title: 'Occhio alle inchiodature',
      body: 'Un pezzo davanti al re o alla donna spesso non puo\' muoversi davvero: controlla le linee aperte.',
      action: 'Allenati con puzzle sul tema inchiodatura.' },
    'matto': { title: 'Controlla gli scacchi avversari',
      body: 'Prima di muovere elenca gli scacchi che l\'avversario puo\' darti: e\' li\' che nascono i matti.',
      action: 'Fai puzzle di matto in 1 e in 2 finche\' li vedi al volo.' },
    'materiale': { title: 'Conta attaccanti e difensori',
      body: 'Negli scambi conta chi attacca e chi difende ogni casa prima di catturare.',
      action: 'Rivedi gli scambi della partita nella revisione guidata.' },
    'sicurezza-re': { title: 'Proteggi il re',
      body: 'Arrocca presto e muovi i pedoni davanti al re solo con un motivo concreto.',
      action: 'Nella prossima partita: arrocco entro la mossa 10.' },
    'pedone-passato': { title: 'Spingi i pedoni passati',
      body: 'Un pedone passato sostenuto vale sempre di piu\' man mano che avanza.',
      action: 'Studia i finali di pedoni essenziali.' },
    'colonna-aperta': { title: 'Torri sulle colonne aperte',
      body: 'Quando una colonna si apre, la torre deve occuparla prima dell\'avversario.',
      action: 'Cerca le colonne aperte in ogni posizione di mediogioco.' },
    'sviluppo': { title: 'Sviluppa e arrocca',
      body: 'Pezzi leggeri fuori e re al sicuro: le prime 10 mosse decidono il resto.',
      action: 'Ripassa il tuo repertorio di apertura.' },
    'centro': { title: 'Gioca per il centro',
      body: 'Chi controlla d4/e4/d5/e5 ha piu\' spazio per tutti i pezzi.',
      action: 'Ripassa i piani tipici delle tue aperture.' },
    'generico': { title: 'Confronta le alternative',
      body: 'Prima di muovere individua 2-3 mosse candidate e confrontale: la prima idea non e\' sempre la migliore.',
      action: 'Riprova i momenti critici senza guardare la soluzione.' }
  };

  /* Errore da lezione con gli stessi dati effettivi di
     gradeGame/filterCritical: classificazione/wpLoss da cache
     grossolanamente incoerenti coi cp (stantie) non creano un tema
     dominante in una partita pulita (prima lessons leggeva
     classification/wpLoss grezzi: blunder fantasma -> lezione
     forchette con counts.blunder=0). Senza cp, wpLoss dichiarata
     resta l'unico dato e vale. */
  function lessonErrorInfo(m) {
    var given = typeof m.classification === 'string' ? m.classification
      : (m.classification && m.classification.key) || null;
    if (given === 'sconosciuta') return null;
    var cls = classifyMove({
      color: m.color, cpBefore: m.cpBefore, cpBest: m.cpBest,
      cpAfter: m.cpAfter, wpLoss: m.wpLoss,
      uci: m.uci || m.playedUci, bestUci: m.bestUci,
      fenBefore: m.fenBefore, mateBest: m.mateBest,
      mateAfter: m.mateAfter, forced: m.forced, book: m.book
    });
    var wp = effectiveWpLoss(m, m.color === 'b' ? 'b' : 'w', cls.wpLoss);
    var key = (given && !(staleGivenKey(given, wp) &&
      cls.key !== 'sconosciuta')) ? given : cls.key;
    return { key: key, wp: wp,
      isError: key === 'errore' || key === 'blunder' ||
        (wp !== null && wp > 10) };
  }

  function lessonsFromGame(graded, moveAnalyses, playerColor) {
    graded = graded || {};
    var list = Array.isArray(moveAnalyses) ? moveAnalyses : [];
    var counts = graded.counts || {};
    var lessons = [];
    if (!graded.significantMoves) return lessons; /* tutta teoria/saltata: niente 'partita pulita' */

    // Solo errori del GIOCATORE: quelli dell'avversario non sono lezioni.
    // Colore da argomento o da graded.playerColor (gradeGame lo espone);
    // in mancanza, si deduce dal colore il cui numero di errori coincide
    // con counts (che conta solo il giocatore).
    var color = (playerColor === 'w' || playerColor === 'b') ? playerColor
      : (graded.playerColor === 'w' || graded.playerColor === 'b')
        ? graded.playerColor : null;
    if (!color) {
      var errByColor = { w: 0, b: 0 }, seenColor = { w: false, b: false };
      list.forEach(function (m) {
        if (!m || (m.color !== 'w' && m.color !== 'b')) return;
        seenColor[m.color] = true;
        if (!m.forced && !m.book && !m.skipped && !m.skip) {
          var info = lessonErrorInfo(m);
          if (info && info.isError) errByColor[m.color]++;
        }
      });
      if (seenColor.w || seenColor.b) {
        var total = (counts.errore || 0) + (counts.blunder || 0);
        color = Math.abs(errByColor.w - total) <= Math.abs(errByColor.b - total)
          ? 'w' : 'b';
      }
    }

    // Tema dominante tra errori/blunder (se l'analisi porta un tema)
    var themeCount = {};
    var phaseErrors = { apertura: 0, mediogioco: 0, finale: 0 };
    list.forEach(function (m) {
      /* Saltata/non valutata: mai un errore da lezione, anche con
         classificazione o wpLoss stantie (coerente con gradeGame). */
      if (!m || m.forced || m.book || m.skipped || m.skip) return;
      if (color && m.color !== color) return;
      var info = lessonErrorInfo(m);
      if (!info || !info.isError) return;
      var theme = m.theme || (m.explanation && m.explanation.theme) || null;
      if (theme && THEME_LESSON[theme]) themeCount[theme] = (themeCount[theme] || 0) + 1;
      var ph = m.phase && phaseErrors.hasOwnProperty(m.phase) ? m.phase : null;
      if (ph) phaseErrors[ph]++;
    });
    var mainTheme = null, mainN = 0;
    for (var t in themeCount) {
      if (themeCount[t] > mainN) { mainN = themeCount[t]; mainTheme = t; }
    }

    var errors = (counts.errore || 0) + (counts.blunder || 0);
    // 1. Problema principale
    if (mainTheme) {
      var L = THEME_LESSON[mainTheme];
      lessons.push({ title: L.title,
        body: L.body + (mainN > 1 ? ' In questa partita il tema e\' ricaduto ' + mainN + ' volte.' : ''),
        action: L.action });
    } else if ((counts.blunder || 0) > 0) {
      var nBl = counts.blunder;
      lessons.push({ title: nBl === 1 ? 'Un blunder ha deciso la partita'
          : nBl + ' blunder hanno deciso la partita',
        body: 'La qualita\' complessiva conta, ma ' +
          (nBl === 1 ? 'un solo errore grave puo\'' : 'errori gravi possono') +
          ' ribaltare tutto: rallenta nei momenti critici e ricontrolla scacchi, catture e minacce.',
        action: 'Riprova ' + (nBl === 1 ? 'la posizione del blunder' : 'le posizioni dei blunder') +
          ' finche\' trovi la mossa giusta senza aiuti.' });
    } else if (errors > 0) {
      var worstPhase = null, worstN = 0;
      for (var ph2 in phaseErrors) {
        if (phaseErrors[ph2] > worstN) { worstN = phaseErrors[ph2]; worstPhase = ph2; }
      }
      lessons.push({ title: worstPhase ? 'Errori soprattutto in ' + worstPhase : 'Precisione da migliorare',
        body: 'Nessun disastro, ma ' + errors + (errors === 1 ? ' errore ha' : ' errori hanno') +
          ' pesato sul risultato. La revisione guidata mostra dove.',
        action: 'Rivedi i momenti critici e riprova quelle posizioni.' });
    } else {
      lessons.push({ title: 'Partita pulita',
        body: 'Nessun errore grave: hai controllato le minacce avversarie con continuita\'.',
        action: 'Alza il livello del bot o gioca una partita seria senza aiuti.' });
    }

    // 2. Aspetto positivo da mantenere
    var phases = graded.phases || {};
    var bestPhase = null, bestGrade = -1;
    ['apertura', 'mediogioco', 'finale'].forEach(function (ph) {
      if (phases[ph] && isNum(phases[ph].grade) && phases[ph].grade > bestGrade) {
        bestGrade = phases[ph].grade; bestPhase = ph;
      }
    });
    if ((counts.brillante || 0) > 0) {
      lessons.push({ title: 'Hai trovato una mossa brillante',
        body: 'Il sacrificio calcolato fino in fondo e\' il segno che il calcolo sta migliorando.',
        action: 'Riguarda quella posizione e spiega a voce perche\' funzionava.' });
    } else if (bestPhase && bestGrade >= 7) {
      lessons.push({ title: 'Buon ' + bestPhase,
        body: 'In ' + bestPhase + ' hai giocato con precisione (voto ' +
          String(bestGrade).replace('.', ',') + '): continua con lo stesso approccio.',
        action: 'Mantieni questa fase come punto di forza e lavora sulle altre.' });
    } else if (isNum(graded.accuracy) && graded.accuracy >= 80) {
      lessons.push({ title: 'Buona precisione complessiva',
        body: 'Accuracy ' + String(graded.accuracy).replace('.', ',') +
          '%: poche mosse sprecate in tutta la partita.',
        action: 'Prova lo stesso livello con meno tempo sull\'orologio.' });
    }

    // 3. Allenamento mirato
    if (lessons.length < 3) {
      if (mainTheme && THEME_LESSON[mainTheme]) {
        lessons.push({ title: 'Allenamento consigliato',
          body: 'Prima della prossima partita riprova le posizioni critiche di oggi: torneranno nel ripasso tra 1, 3 e 7 giorni.',
          action: 'Apri "Riprova i miei errori" e risolvile senza suggerimenti.' });
      } else if (graded.critical && graded.critical.length) {
        lessons.push({ title: 'Allenamento consigliato',
          body: 'Le posizioni critiche di questa partita sono gia\' pronte come esercizi.',
          action: 'Usa "Riprova i miei errori": torneranno anche tra 1, 3 e 7 giorni.' });
      } else {
        lessons.push({ title: 'Prossimo passo',
          body: 'Alterna partite e puzzle: la tattica vista nei puzzle deve diventare automatica in partita.',
          action: 'Sessione di oggi: 10 puzzle adattivi e una partita guidata.' });
      }
    }
    return lessons.slice(0, 3);
  }

  /* ---------------- hint progressivi ---------------- */

  var THEME_HINT = {
    fork: 'Cerca una mossa che attacca due pezzi contemporaneamente.',
    forchetta: 'Cerca una mossa che attacca due pezzi contemporaneamente.',
    pin: 'Cerca un pezzo vincolato sulla linea del re o di un pezzo più prezioso: muoverlo espone il pezzo dietro: un cavallo inchiodato non si muove affatto, gli altri solo restando sulla linea, o a caro prezzo.',
    inchiodatura: 'Cerca un pezzo vincolato sulla linea del re o di un pezzo più prezioso: muoverlo espone il pezzo dietro: un cavallo inchiodato non si muove affatto, gli altri solo restando sulla linea, o a caro prezzo.',
    skewer: 'Cerca una linea in cui un pezzo prezioso e\' davanti a uno meno prezioso.',
    infilata: 'Cerca una linea in cui un pezzo prezioso e\' davanti a uno meno prezioso.',
    hangingPiece: 'C\'e\' un pezzo indifeso da catturare.',
    'pezzo-in-presa': 'C\'e\' un pezzo indifeso da catturare.',
    mate: 'Il re avversario è in pericolo: cerca gli scacchi.',
    mateIn1: 'C\'e\' un matto in una mossa: prova tutti gli scacchi.',
    mateIn2: 'C\'e\' un matto in due: la prima mossa puo\' anche essere tranquilla, non per forza uno scacco.',
    matto: 'Il re avversario è in pericolo: cerca gli scacchi.',
    discoveredAttack: 'Muovendo un pezzo puoi scoprire l\'attacco di quello dietro.',
    discoveredCheck: 'Muovendo un pezzo puoi dare scacco scoperto.',
    deflection: 'Puoi deviare un difensore dal suo compito.',
    attraction: 'Puoi attirare un pezzo avversario su una casa sfavorevole.',
    sacrifice: 'Valuta un sacrificio: materiale in cambio di attacco o matto.',
    promotion: 'Un pedone puo\' promuovere o minacciare di farlo.',
    endgame: 'Nel finale attiva il re e spingi i pedoni passati.',
    advantage: 'C\'e\' un modo per ottenere un vantaggio concreto: cerca scacchi, catture e minacce.',
    crushing: 'La posizione avversaria crolla: cerca la mossa piu\' forzante.'
  };

  function zoneOf(sq) {
    if (!sq) return 'sulla scacchiera';
    var x = FILES.indexOf(sq[0]), y = parseInt(sq[1], 10);
    if (x >= 2 && x <= 5 && y >= 3 && y <= 6) return 'al centro';
    if (x >= 5) return 'sul lato di re';
    if (x <= 2) return 'sul lato di donna';
    return 'sulla scacchiera';
  }

  /*
   * hintFor(fen, bestUci, level 1..3, theme?)
   * 1: indizio concettuale (senza pezzo ne' casa)
   * 2: pezzo da muovere + zona
   * 3: mossa completa in notazione italiana
   */
  var hintCache = new Map();
  function hintFor(fen, bestUci, level, theme, opts) {
    var lv = clamp(isNum(level) ? Math.round(level) : 1, 1, 3);
    /* opts non serializzabili (riferimenti circolari, BigInt,
       toJSON/getter che lanciano): la cache si salta, l'hint si
       calcola comunque. Mai un throw per una chiave di cache. */
    var cacheKey = null;
    try {
      cacheKey = [fen, bestUci, lv, theme || '',
        opts ? JSON.stringify(opts) : ''].join('|');
    } catch (e) { cacheKey = null; }
    if (cacheKey !== null && hintCache.has(cacheKey))
      return hintCache.get(cacheKey);
    var out = hintForUncached(fen, bestUci, lv, theme, opts);
    if (cacheKey !== null) {
      hintCache.set(cacheKey, out);
      if (hintCache.size > 64) hintCache.delete(hintCache.keys().next().value);
    }
    return out;
  }

  function hintForUncached(fen, bestUci, lv, theme, opts) {
    var parsed = parseFenBoard(fen);
    var parts = uciParts(bestUci);
    // UCI non legale in questa posizione: nessun suggerimento inventato
    // (niente pezzo/casa/mossa), solo l'indizio tematico se noto.
    var legalRes = (fen && bestUci) ? applyUci(fen, bestUci) : null;
    if (!legalRes) {
      if (lv === 1 && theme && THEME_HINT[theme]) return THEME_HINT[theme];
      return 'Non ho una mossa verificata per questa posizione: cerca ' +
        'nell\'ordine scacchi, catture e minacce, e confronta le candidate.';
    }
    var piece = (parsed && parts) ? parsed.map[parts.from] : null;
    var san = sanIt(legalRes.move.san);

    if (lv === 3) {
      return san ? 'La mossa e\' ' + san + ' (' + bestUci.slice(0, 2) + '-' + bestUci.slice(2, 4) + ').'
        : 'Guarda scacchi, catture e minacce: la mossa migliore e\' forzante.';
    }
    if (lv === 2) {
      if (piece) {
        return 'Guarda ' + PIECE_IT[piece.type] + ' in ' + parts.from +
          ': la mossa giusta e\' sua, ' + zoneOf(parts.to) + '.';
      }
      return 'Concentrati ' + zoneOf(parts && parts.to) + ': li\' c\'e\' la mossa chiave.';
    }
    // livello 1: concetto, verificato se possibile
    if (theme && THEME_HINT[theme]) return THEME_HINT[theme];
    if (bestUci && fen) {
      var res = applyUci(fen, bestUci);
      if (res) {
        if (res.chess.isCheckmate()) return THEME_HINT.mateIn1;
        var mover = parsed ? parsed.turn : 'w';
        if (forkByMovedPiece(res.chess.fen(), bestUci.slice(2, 4), mover)) return THEME_HINT.fork;
        if (pinByMovedPiece(res.chess.fen(), bestUci.slice(2, 4), mover)) return THEME_HINT.pin;
        if (res.move.captured &&
            seeCaptureNet(parsed.map, bestUci.slice(0, 2), bestUci.slice(2, 4),
              !!(res.move.flags && res.move.flags.indexOf('e') !== -1),
              parts && parts.promotion) > 0) {
          return THEME_HINT.hangingPiece;
        }
        if (res.chess.inCheck()) return 'Cerca uno scacco che crea anche una seconda minaccia.';
        var afterParsed = parseFenBoard(res.chess.fen());
        if (res.move.piece === 'p' && afterParsed &&
            isPassedPawn(afterParsed.map, bestUci.slice(2, 4)) &&
            seeNet(afterParsed.map, bestUci.slice(2, 4), opp(mover), afterParsed.ep) <= 0) {
          return 'Un pedone puo\' diventare passato: spingilo e sostienilo.';
        }
      }
    }
    // "Nettamente migliore" solo se il gap con la seconda e' noto e
    // ampio; senza dati (o gap piccolo) non si afferma.
    var gap = null;
    if (opts) {
      if (isNum(opts.wpGap)) gap = opts.wpGap;
      else if (isNum(opts.altWpLoss)) gap = opts.altWpLoss;
      else if (isNum(opts.cpBest) && isNum(opts.cpSecond)) {
        var mover = parsed ? parsed.turn : 'w';
        gap = Math.abs(winPctFor(mover, opts.cpBest) -
                       winPctFor(mover, opts.cpSecond));
      }
    }
    if (gap !== null && gap >= 8) {
      return 'Cerca nell\'ordine: scacchi, catture, minacce. C\'e\' una mossa nettamente migliore delle altre.';
    }
    return 'Cerca nell\'ordine: scacchi, catture, minacce, e confronta le ' +
      'mosse candidate: la migliore potrebbe esserlo di poco.';
  }


  /* Elo di prestazione stimato da accuracy/ACPL: modello onesto a
     interpolazione su punti di riferimento osservati nelle partite
     umane (accuracy 50% ~900, 70% ~1300, 85% ~1750, 95% ~2300),
     corretto dall'ACPL e restituito come INTERVALLO: una sola
     partita non misura un rating, e l'intervallo si allarga con
     poche mosse significative. Non e' un rating ufficiale. */
  function estimateElo(accuracy, acpl, moves) {
    if (!isNum(accuracy)) return null;
    if (isNum(moves) && moves < 15) return null; /* campione minuscolo: niente Elo da GM */
    var pts = [[30,600],[40,750],[50,900],[60,1100],[70,1300],[80,1550],
               [85,1750],[90,2000],[95,2300],[98,2600],[100,2850]];
    var acc = clamp(accuracy, 0, 100), elo = pts[pts.length-1][1];
    for (var i = 1; i < pts.length; i++) {
      if (acc <= pts[i][0]) {
        var a = pts[i-1], b = pts[i];
        elo = a[1] + (b[1]-a[1]) * (acc-a[0]) / (b[0]-a[0]);
        break;
      }
    }
    if (isNum(acpl)) elo += clamp((45 - acpl) * 1.5, -120, 120);
    elo = clamp(Math.round(elo / 10) * 10, 400, 3000);
    var n = isNum(moves) ? moves : 20;
    var width = clamp(260 - n * 4, 90, 230);
    return { elo: elo,
      low: Math.max(300, Math.round((elo - width/2) / 10) * 10),
      high: Math.min(3100, Math.round((elo + width/2) / 10) * 10) };
  }

  /* ---------------- export ---------------- */
  root.CC = root.CC || {};
  root.CC.coach = {
    winPct: winPct,
    mateToCp: mateToCp,
    classifyMove: classifyMove,
    gradeGame: gradeGame,
    filterCritical: filterCritical,
    blunderCapFor: blunderCapFor,
    detectPhase: detectPhase,
    explainMove: explainMove,
    lessonsFromGame: lessonsFromGame,
    hintFor: hintFor,
    // extra utili alla UI
    accuracyForWpLoss: accuracyForWpLoss,
    gradeFromAccuracy: gradeFromAccuracy,
    estimateElo: estimateElo,
    sacrificedValueOf: sacrificedValueOf,
    sanIt: sanIt,
    pvToSan: pvToSan
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CC.coach;
})(typeof window !== 'undefined' ? window : globalThis);
