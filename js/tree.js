/* Scacchi Coach - tree.js
 * Albero varianti puro per revisione partita: linea originale + rami
 * esplorati (mosse alternative, linee motore, continuazioni libere).
 * Nodo = posizione DOPO la mossa; children[0] = continuazione principale.
 * Nessuna dipendenza oltre ChessJS (globale). Browser + Node.
 */
(function (root) {
  'use strict';

  var LIMITS = { nodes: 2000, depth: 600, children: 32, comment: 500 };
  var UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  function ChessCtor() {
    var c = root.ChessJS && root.ChessJS.Chess;
    if (!c) throw new Error('ChessJS non disponibile');
    return c;
  }
  function clampInt(x, lo, hi, dflt) {
    x = Number(x);
    if (!isFinite(x)) return dflt;
    return Math.max(lo, Math.min(hi, Math.round(x)));
  }
  function cleanText(s, cap) {
    if (typeof s !== 'string') return '';
    return s.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, cap);
  }
  function cleanSrc(s) {
    s = cleanText(s, 32).trim();
    return s || 'user';
  }
  function cleanEval(e) {
    if (!e || typeof e !== 'object') return null;
    /* Solo numeri veri: Number(true)===1 e Number('150')===150
       trasformavano dati malformati in eval inventate, fino a
       [%eval #1] nel PGN esportato. Serialize produce numeri. */
    function num(x) { return typeof x === 'number' && isFinite(x); }
    var out = {};
    if (num(e.cp)) out.cp = clampInt(e.cp, -100000, 100000, 0);
    if (num(e.mate) && e.mate !== 0)
      out.mate = clampInt(e.mate, -1000, 1000, 0);
    if (out.cp === undefined && out.mate === undefined) return null;
    if (num(e.depth)) out.depth = clampInt(e.depth, 0, 100, 0);
    return out;
  }
  function hashOf(startFen, mainlineUci) {
    var s = String(startFen) + '|' + (mainlineUci || []).join(' ');
    var h1 = 0x811c9dc5, h2 = 5381;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = ((h2 * 33) ^ c) >>> 0;
    }
    return ('0000000' + h1.toString(16)).slice(-8) +
           ('0000000' + h2.toString(16)).slice(-8);
  }
  function nodeCount(tree) { return Object.keys(tree.nodes).length; }

  function makeNode(id, parent, uci, san, fen, ply, original, src) {
    return {
      id: id, parent: parent, children: [], lastChild: null,
      uci: uci, san: san, fen: fen, ply: ply,
      gamePly: original ? ply : null, original: !!original,
      src: src || (original ? 'game' : 'user'),
      comment: '', eval: null
    };
  }

  // Applica UCI su FEN; ritorna {uci(normalizzata), san, fen} o null.
  function applyUci(fen, uci) {
    if (typeof uci !== 'string' || !UCI_RE.test(uci)) return null;
    var Chess = ChessCtor();
    var tries = [uci];
    if (uci.length === 4) tries.push(uci + 'q'); // promozione: default donna
    for (var i = 0; i < tries.length; i++) {
      var u = tries[i];
      try {
        var ch = new Chess(fen);
        var mv = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4),
                           promotion: u[4] || undefined });
        if (mv) return { uci: u, san: mv.san, fen: ch.fen() };
      } catch (e) { /* mossa illegale: prova prossima / null */ }
    }
    return null;
  }
  function validFen(fen) {
    try { new (ChessCtor())(fen); return true; } catch (e) { return false; }
  }

  /* ---------------- creazione ---------------- */
  function createTree(startFen, mainlineUci) {
    var fen = (typeof startFen === 'string' && startFen.trim()) ? startFen.trim() : START_FEN;
    if (!validFen(fen)) throw new Error('FEN iniziale non valida');
    var moves = Array.isArray(mainlineUci) ? mainlineUci : [];
    if (moves.length > LIMITS.depth) throw new Error('linea originale troppo lunga');
    var tree = {
      v: 1, startFen: fen, rootId: 0, nextId: 1,
      hash: null, originalLength: moves.length, nodes: {}
    };
    tree.nodes[0] = makeNode(0, null, null, null, fen, 0, true, 'game');
    var cur = tree.nodes[0], normMoves = [];
    for (var i = 0; i < moves.length; i++) {
      var r = applyUci(cur.fen, moves[i]);
      if (!r) throw new Error('mossa originale illegale: ' + moves[i]);
      normMoves.push(r.uci);
      var n = makeNode(tree.nextId++, cur.id, r.uci, r.san, r.fen, i + 1, true, 'game');
      tree.nodes[n.id] = n;
      cur.children.push(n.id);
      cur.lastChild = n.id;
      cur = n;
    }
    /* Hash sulle UCI normalizzate (promozione a7a8 -> a7a8q): prima
       serialize->deserialize falliva se il chiamante ricostruiva la
       mainline dai nodi (normalizzata) invece che dall'input grezzo.
       Mainline gia' normalizzate: hash invariato. */
    tree.hash = hashOf(fen, normMoves);
    return tree;
  }

  /* ---------------- accesso / navigazione ---------------- */
  function nodeAt(tree, id) {
    if (!tree || !tree.nodes) return null;
    return tree.nodes[id] || null;
  }
  function pathTo(tree, id) {
    var out = [], seen = {}, n = nodeAt(tree, id);
    while (n && !seen[n.id]) { seen[n.id] = 1; out.unshift(n); n = nodeAt(tree, n.parent); }
    return out;
  }
  function mainlineIds(tree) {
    var out = [], n = nodeAt(tree, tree.rootId), seen = {};
    while (n && !seen[n.id]) {
      seen[n.id] = 1; out.push(n.id);
      n = n.children.length ? nodeAt(tree, n.children[0]) : null;
    }
    return out;
  }
  function originalIds(tree) {
    var out = [], n = nodeAt(tree, tree.rootId), seen = {};
    while (n && !seen[n.id]) {
      seen[n.id] = 1; out.push(n.id);
      var next = null;
      for (var i = 0; i < n.children.length; i++) {
        var c = nodeAt(tree, n.children[i]);
        if (c && c.original) { next = c; break; }
      }
      n = next;
    }
    return out;
  }
  function goParent(tree, id) {
    var n = nodeAt(tree, id);
    return n && n.parent !== null && n.parent !== undefined ? n.parent : null;
  }
  function goChild(tree, id, child) {
    var n = nodeAt(tree, id);
    if (!n || !n.children.length) return null;
    var target = null;
    if (child === undefined || child === null) {
      target = (n.lastChild !== null && n.children.indexOf(n.lastChild) >= 0)
        ? n.lastChild : n.children[0];
    } else if (n.children.indexOf(child) >= 0) target = child;
    else if (typeof child === 'number' && n.children[child] !== undefined) target = n.children[child];
    if (target === null) return null;
    n.lastChild = target;
    return target;
  }
  function goStart(tree) { return tree.rootId; }
  function goBranchEnd(tree, id) {
    var n = nodeAt(tree, id), seen = {};
    if (!n) return null;
    while (n.children.length && !seen[n.id]) {
      seen[n.id] = 1;
      n = nodeAt(tree, n.children[0]);
      if (!n) break;
    }
    return n ? n.id : null;
  }
  function goOriginalPly(tree, ply) {
    ply = clampInt(ply, 0, LIMITS.depth, 0);
    var ids = originalIds(tree);
    return ply < ids.length ? ids[ply] : null;
  }

  /* ---------------- modifiche ---------------- */
  function playUci(tree, fromId, uci, src) {
    var from = nodeAt(tree, fromId);
    if (!from) return null;
    var r = applyUci(from.fen, uci);
    if (!r) return null;
    for (var i = 0; i < from.children.length; i++) {
      var c = nodeAt(tree, from.children[i]);
      if (c && c.uci === r.uci) { from.lastChild = c.id; return c; }
    }
    if (from.ply + 1 > LIMITS.depth) return null;
    if (from.children.length >= LIMITS.children) return null;
    if (nodeCount(tree) >= LIMITS.nodes) return null;
    var n = makeNode(tree.nextId++, from.id, r.uci, r.san, r.fen,
                     from.ply + 1, false, cleanSrc(src));
    tree.nodes[n.id] = n;
    from.children.push(n.id);
    from.lastChild = n.id;
    return n;
  }
  function insertLine(tree, fromId, uciArray, src) {
    var from = nodeAt(tree, fromId);
    if (!from || !Array.isArray(uciArray)) return null;
    // Pre-validazione atomica: nessuna mossa inserita se la linea è illegale.
    var fen = from.fen, norm = [];
    for (var i = 0; i < uciArray.length; i++) {
      var r = applyUci(fen, uciArray[i]);
      if (!r) return null;
      norm.push(r.uci); fen = r.fen;
    }
    if (from.ply + norm.length > LIMITS.depth) return null;
    /* Precalcolo atomico dei limiti: si segue il prefisso gia'
       presente (dedupe, nessun nodo nuovo); dal primo ramo nuovo
       in poi ogni mossa crea un nodo (un nodo nuovo non ha figli
       da dedupare). Se nodi totali o figli del punto di diramazione
       sforano, si ritorna null SENZA aver mutato nulla: prima
       playUci inseriva un prefisso parziale (nodi + lastChild)
       e poi ritornava null al limite. */
    var probe = from, newNodes = 0;
    for (var k = 0; k < norm.length; k++) {
      var existing = null;
      for (var c = 0; c < probe.children.length; c++) {
        var child = nodeAt(tree, probe.children[c]);
        if (child && child.uci === norm[k]) { existing = child; break; }
      }
      if (existing) { probe = existing; continue; }
      if (probe.children.length >= LIMITS.children) return null;
      newNodes = norm.length - k;
      break;
    }
    if (nodeCount(tree) + newNodes > LIMITS.nodes) return null;
    var cur = from;
    for (var j = 0; j < norm.length; j++) {
      cur = playUci(tree, cur.id, norm[j], src);
      if (!cur) return null; // irraggiungibile: limiti pre-verificati
    }
    return cur;
  }
  function promote(tree, id) {
    var n = nodeAt(tree, id);
    if (!n || n.parent === null || n.parent === undefined) return false;
    var p = nodeAt(tree, n.parent);
    var i = p.children.indexOf(id);
    if (i < 0) return false;
    if (i > 0) { p.children.splice(i, 1); p.children.unshift(id); }
    p.lastChild = id;
    return true;
  }
  function makeMainline(tree, id) {
    var path = pathTo(tree, id);
    if (!path.length) return false;
    for (var i = 1; i < path.length; i++) promote(tree, path[i].id);
    return true;
  }
  function subtreeIds(tree, id) {
    var out = [], stack = [id], seen = {};
    while (stack.length) {
      var cur = stack.pop();
      if (seen[cur]) continue;
      var n = nodeAt(tree, cur);
      if (!n) continue;
      seen[cur] = 1; out.push(cur);
      for (var i = 0; i < n.children.length; i++) stack.push(n.children[i]);
    }
    return out;
  }
  function hasOriginal(tree, ids, skipId) {
    for (var i = 0; i < ids.length; i++) {
      if (ids[i] === skipId) continue;
      var n = nodeAt(tree, ids[i]);
      if (n && n.original) return true;
    }
    return false;
  }
  function deleteSubtree(tree, id) {
    var n = nodeAt(tree, id);
    if (!n || id === tree.rootId || n.original) return false;
    var ids = subtreeIds(tree, id);
    if (hasOriginal(tree, ids, id)) return false;
    var p = nodeAt(tree, n.parent);
    if (p) {
      p.children = p.children.filter(function (c) { return c !== id; });
      if (p.lastChild === id) p.lastChild = p.children.length ? p.children[0] : null;
    }
    ids.forEach(function (x) { delete tree.nodes[x]; });
    return ids.length;
  }
  function truncate(tree, id) {
    var n = nodeAt(tree, id);
    if (!n) return false;
    var ids = [];
    n.children.forEach(function (c) { ids = ids.concat(subtreeIds(tree, c)); });
    if (hasOriginal(tree, ids, null)) return false;
    ids.forEach(function (x) { delete tree.nodes[x]; });
    n.children = []; n.lastChild = null;
    return ids.length;
  }
  function setComment(tree, id, text) {
    var n = nodeAt(tree, id);
    if (!n) return false;
    n.comment = cleanText(text, LIMITS.comment);
    return true;
  }
  function setEval(tree, id, ev) {
    var n = nodeAt(tree, id);
    if (!n) return false;
    n.eval = cleanEval(ev);
    return true;
  }

  /* ---------------- serializzazione ---------------- */
  function serialize(tree) {
    var nodes = Object.keys(tree.nodes).map(function (k) { return tree.nodes[k]; })
      .sort(function (a, b) { return a.id - b.id; })
      .map(function (n) {
        var o = { id: n.id, p: n.parent, u: n.uci, ch: n.children.slice() };
        if (n.lastChild !== null) o.lc = n.lastChild;
        if (!n.original && n.src && n.src !== 'user') o.src = n.src;
        if (n.comment) o.c = n.comment;
        if (n.eval) o.e = n.eval;
        return o;
      });
    return { v: 1, startFen: tree.startFen, hash: tree.hash, nodes: nodes };
  }

  function deserialize(data, startFen, mainlineUci) {
    try {
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
      if (data.v !== 1 || !Array.isArray(data.nodes)) return null;
      if (data.nodes.length > LIMITS.nodes) return null;
      var fen = (typeof startFen === 'string' && startFen.trim()) ? startFen.trim() : START_FEN;
      var moves = Array.isArray(mainlineUci) ? mainlineUci : [];
      if (data.startFen !== undefined && data.startFen !== fen) return null;
      /* createTree normalizza le UCI prima dell'hash: mainline grezza
         (a7a8) e normalizzata (a7a8q) danno lo stesso hash. Mosse
         illegali: throw -> catch -> null, come prima. */
      var tree = createTree(fen, moves);
      if (data.hash !== tree.hash) return null;
      var origIds = originalIds(tree);
      var byId = {};
      for (var i = 0; i < data.nodes.length; i++) {
        var d = data.nodes[i];
        if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
        if (!Number.isInteger(d.id) || d.id < 0 || d.id > LIMITS.nodes * 2) return null;
        if (byId[d.id]) return null;
        byId[d.id] = d;
      }
      // Nodi originali devono coincidere con la partita ricostruita.
      for (var oi = 0; oi < origIds.length; oi++) {
        var od = byId[origIds[oi]], on = tree.nodes[origIds[oi]];
        if (!od || od.p !== on.parent || (od.u || null) !== on.uci) return null;
      }
      // Varianti in ordine di id: genitore già presente, mossa legale.
      var sorted = data.nodes.slice().sort(function (a, b) { return a.id - b.id; });
      for (var j = 0; j < sorted.length; j++) {
        var nd = sorted[j];
        if (origIds.indexOf(nd.id) >= 0) continue;
        if (!Number.isInteger(nd.p) || !tree.nodes[nd.p]) return null;
        if (typeof nd.u !== 'string' || !UCI_RE.test(nd.u)) return null;
        var parent = tree.nodes[nd.p];
        if (parent.ply + 1 > LIMITS.depth) return null;
        if (parent.children.length >= LIMITS.children) return null;
        if (nodeCount(tree) >= LIMITS.nodes) return null;
        // dedupe fratelli anche da dati ostili
        var dup = parent.children.some(function (cid) {
          return tree.nodes[cid] && tree.nodes[cid].uci === nd.u;
        });
        if (dup) return null;
        var r = applyUci(parent.fen, nd.u);
        if (!r || r.uci !== nd.u) return null;
        var node = makeNode(nd.id, nd.p, r.uci, r.san, r.fen,
                            parent.ply + 1, false, cleanSrc(nd.src));
        tree.nodes[nd.id] = node;
        parent.children.push(nd.id);
        if (nd.id >= tree.nextId) tree.nextId = nd.id + 1;
      }
      // Ordine figli, lastChild, commenti, eval (sanitizzati).
      for (var k = 0; k < sorted.length; k++) {
        var sd = sorted[k], sn = tree.nodes[sd.id];
        if (!sn) return null;
        if (Array.isArray(sd.ch)) {
          if (sd.ch.length > LIMITS.children) return null;
          var perm = sd.ch.filter(function (c) { return sn.children.indexOf(c) >= 0; });
          if (perm.length === sn.children.length &&
              new Set(perm).size === perm.length) sn.children = perm;
        }
        if (Number.isInteger(sd.lc) && sn.children.indexOf(sd.lc) >= 0) sn.lastChild = sd.lc;
        else if (sn.children.length && sn.lastChild === null) sn.lastChild = sn.children[0];
        if (typeof sd.c === 'string') sn.comment = cleanText(sd.c, LIMITS.comment);
        sn.eval = cleanEval(sd.e);
      }
      return tree;
    } catch (e) { return null; }
  }

  /* ---------------- PGN con varianti (RAV) ---------------- */
  function moveLabel(tree, node) {
    var parts = tree.startFen.split(/\s+/);
    var startTurn = parts[1] === 'b' ? 'b' : 'w';
    var startFull = clampInt(parts[5], 1, 10000, 1);
    var p = node.ply; // 1-based per i nodi-mossa
    var isWhite, num;
    if (startTurn === 'w') {
      isWhite = (p % 2 === 1);
      num = startFull + Math.floor((p - 1) / 2);
    } else {
      isWhite = (p % 2 === 0);
      num = startFull + Math.floor(p / 2);
    }
    return { num: num, white: isWhite };
  }
  function commentText(node, opts) {
    var bits = [];
    if (opts.eval !== false && node.eval) {
      if (node.eval.mate !== undefined) bits.push('[%eval #' + node.eval.mate + ']');
      else if (node.eval.cp !== undefined)
        bits.push('[%eval ' + (node.eval.cp / 100).toFixed(2) + ']');
    }
    if (opts.comments !== false && node.comment) {
      bits.push(node.comment.replace(/[{}]/g, ' ').replace(/\s+/g, ' ').trim());
    }
    bits = bits.filter(Boolean);
    return bits.length ? ' {' + bits.join(' ') + '}' : '';
  }
  // Emette la linea principale da `node` (escluso) in poi; le varianti
  // (children[1:]) vanno in parentesi subito dopo la mossa principale.
  function emitLine(tree, node, opts, forceNumber) {
    var tokens = [], cur = node, first = true;
    while (cur.children.length) {
      var main = nodeAt(tree, cur.children[0]);
      if (!main) break;
      var lab = moveLabel(tree, main);
      var prefix = lab.white ? lab.num + '. ' :
        ((first && forceNumber) ? lab.num + '... ' : '');
      tokens.push(prefix + main.san + commentText(main, opts));
      for (var i = 1; i < cur.children.length; i++) {
        var alt = nodeAt(tree, cur.children[i]);
        if (!alt) continue;
        var alab = moveLabel(tree, alt);
        var aprefix = alab.white ? alab.num + '. ' : alab.num + '... ';
        var inner = aprefix + alt.san + commentText(alt, opts);
        var rest = emitLine(tree, alt, opts, true);
        tokens.push('(' + inner + (rest ? ' ' + rest : '') + ')');
      }
      cur = main; first = false;
    }
    return tokens.join(' ');
  }
  function treeToPgn(tree, headers, opts) {
    opts = opts || {};
    headers = (headers && typeof headers === 'object' && !Array.isArray(headers)) ? headers : {};
    var order = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
    /* Result whitelist: finisce anche nudo in coda al movetext,
     * dove un valore ostile tipo '1-0 } {evil' iniettava un
     * commento PGN e rendeva l'export malformato. */
    function cleanResult(v) {
      return ['1-0', '0-1', '1/2-1/2', '*'].indexOf(v) >= 0 ? v : '*';
    }
    var result = cleanResult(headers.Result || opts.result || '*');
    var out = [], seen = {};
    function headerLine(k, v) {
      v = cleanText(String(v === undefined || v === null ? '' : v), 200)
        .replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return '[' + k + ' "' + v + '"]';
    }
    order.forEach(function (k) {
      if (headers[k] !== undefined) {
        out.push(headerLine(k, k === 'Result' ? result : headers[k]));
        seen[k] = 1;
      }
    });
    if (!seen.Result) out.push(headerLine('Result', result));
    /* SetUp/FEN sono riservati: li genera treeToPgn da startFen qui
       sotto. Prima un headers ostile li emetteva PRIMA di quelli veri
       (doppio header FEN/SetUp, il primo vince in molti parser: PGN
       esportato con posizione iniziale sbagliata). Cap anche su
       numero/lunghezza chiavi extra: headers enormi gonfiavano
       l'export senza limite. */
    var extraCount = 0;
    Object.keys(headers).forEach(function (k) {
      if (seen[k] || k === 'SetUp' || k === 'FEN' ||
          extraCount >= 32 || k.length > 64 ||
          !/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) return;
      extraCount++;
      out.push(headerLine(k, headers[k]));
    });
    var parts = tree.startFen.split(/\s+/);
    if (tree.startFen !== START_FEN && parts.length >= 4) {
      out.push(headerLine('SetUp', '1'));
      out.push(headerLine('FEN', tree.startFen));
    }
    var rootNode = nodeAt(tree, tree.rootId);
    var body = '';
    var rc = commentText(rootNode, opts).trim();
    if (rc) body += rc + ' ';
    body += emitLine(tree, rootNode, opts, true);
    body = (body ? body + ' ' : '') + result;
    // wrap a ~80 colonne senza spezzare i commenti in modo distruttivo
    var lines = [], line = '';
    body.split(' ').forEach(function (w) {
      if (line && (line + ' ' + w).length > 80) { lines.push(line); line = w; }
      else line = line ? line + ' ' + w : w;
    });
    if (line) lines.push(line);
    return out.join('\n') + '\n\n' + lines.join('\n') + '\n';
  }

  root.CC = root.CC || {};
  root.CC.tree = {
    LIMITS: LIMITS, START_FEN: START_FEN,
    createTree: createTree, nodeAt: nodeAt, pathTo: pathTo,
    mainlineIds: mainlineIds, originalIds: originalIds,
    playUci: playUci, insertLine: insertLine,
    goParent: goParent, goChild: goChild, goStart: goStart,
    goBranchEnd: goBranchEnd, goOriginalPly: goOriginalPly,
    promote: promote, makeMainline: makeMainline,
    deleteSubtree: deleteSubtree, truncate: truncate,
    setComment: setComment, setEval: setEval,
    serialize: serialize, deserialize: deserialize,
    treeToPgn: treeToPgn, hashOf: hashOf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CC.tree;
})(typeof window !== 'undefined' ? window : globalThis);
