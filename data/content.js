/* Scacchi Coach — contenuti didattici offline (testi originali in italiano).
   Contratto: CC.content = { openings, endgames, strategy, themesIt } (vedi SPEC.md).
   Nelle aperture movesUci è la sequenza completa di semimosse dalla posizione iniziale;
   notes è indicizzato per ply (0 = prima mossa del Bianco). */
(function (root) {
  "use strict";

  var openings = [
    {
      id: "italiana",
      name: "Partita Italiana (Bianco)",
      color: "w",
      eco: "C50-C57",
      idea: "Sviluppo naturale: l'alfiere in c4 punta sul pedone f7, il punto più debole del Nero perché difeso solo dal re. Controlli il centro con e4 e d4 senza indebolirti, arrochi presto e poi attacchi sul lato di re o spingi al centro.",
      plan: "Mediogioco: completa lo sviluppo (Cc3 o Cbd2, Te1, a4 o h3), prepara la rottura d4 o il trasferimento del cavallo via f1-g3/h2. Se il Nero arroca corto, l'alfiere c4 e la spinta d4-d5 aprono linee verso il suo re. Non avere fretta di attaccare: prima pezzi attivi, poi rottura centrale.",
      traps: [
        {
          title: "Da evitare: la trappola di Blackburne (3...Cd4?!)",
          line: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "c6d4", "f3e5", "d8g5", "e5f7", "g5g2", "h1f1", "g2e4", "c4e2", "d4f3"],
          text: "Se il Nero gioca 3...Cd4?! non prendere in e5: dopo 4.Cxe5? Dg5! la donna attacca cavallo e pedone g2 insieme, e si finisce matti con ...Cf3#. Contro 3...Cd4 gioca tranquillo 4.0-0 o 4.Cxd4 exd4 5.c3 e stai meglio."
        },
        {
          title: "Da usare: punisci ...Cxd5?! nella Due Cavalli (fegatello)",
          line: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "f3g5", "d7d5", "e4d5", "f6d5", "g5f7", "e8f7", "d1f3", "f7e6", "b1c3"],
          text: "Contro la Difesa dei Due Cavalli, 4.Cg5 attacca f7. La risposta corretta del Nero è 4...d5 5.exd5 Ca5!, che allontana l'alfiere. Se invece riprende 5...Cxd5?!, il sacrificio 6.Cxf7! Rxf7 7.Df3+ lascia il re nero esposto al centro: vantaggio chiaro per il Bianco, circa +1 secondo il motore, ma non un attacco decisivo: il Nero può ancora difendersi, per esempio con ...Re6 e ...Ce7."
        }
      ],
      lines: [
        {
          name: "Giuoco Piano tranquillo (c3 e d3)",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3", "d7d6", "e1g1", "e8g8"],
          notes: {
            4: "Ac4: l'alfiere punta su f7, difeso solo dal re nero. È il cuore dell'Italiana.",
            6: "c3 prepara d4: vuoi costruire un centro forte con due pedoni, ma senza fretta.",
            8: "d3 invece di d4 subito: tieni il centro elastico, sviluppi tutto e decidi dopo dove rompere.",
            10: "Arrocca presto: re al sicuro, poi Te1, Cbd2-f1-g3 e solo dopo la rottura d4."
          }
        },
        {
          name: "Gambetto Evans",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "b2b4", "c5b4", "c2c3", "b4a5", "d2d4", "e5d4"],
          notes: {
            6: "b4! Offri un pedone per deviare l'alfiere e guadagnare tempi: l'obiettivo non è il pedone, è il centro e l'attacco rapido.",
            8: "c3 prepara d4: non caccia l'alfiere in a5 (il pedone c3 attacca b4 e d4, non a5), ma costruisce il centro e minaccia di guadagnare tempi con Db3 o Ad2 contro l'alfiere esposto.",
            10: "d4 apre il centro mentre i pezzi neri sono indietro: con l'Evans si gioca per l'iniziativa, non per il materiale."
          }
        },
        {
          name: "Attacco Möller semplificato (c3, d4)",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d4", "e5d4", "c3d4", "c5b4"],
          notes: {
            6: "c3 prepara la spinta d4 in un colpo solo, con il centro sostenuto.",
            8: "d4: apri il centro mentre l'alfiere c5 è esposto e dovrai guadagnare tempi attaccandolo.",
            10: "cxd4: centro di pedoni e4+d4, pezzi liberi. Il Nero dà scacco con ...Ab4+ per frenarti: rispondi Cc3 o Cbd2 e continua lo sviluppo."
          }
        },
        {
          name: "Contro la Due Cavalli (3...Cf6, gioco tranquillo)",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8c5", "c2c3", "e8g8", "e1g1", "d7d6"],
          notes: {
            6: "d3 evita le complicazioni tattiche di 4.Cg5: posizione solida, stessa struttura del Giuoco Piano.",
            8: "c3 prepara d4 al momento giusto e toglie al cavallo nero la casa d4.",
            10: "Arrocco fatto: ora Te1, Cbd2 e piano lento sul centro e sul lato di re."
          }
        }
      ]
    },
    {
      id: "e5",
      name: "Contro 1.e4: 1...e5 (Nero)",
      color: "b",
      eco: "C45, C50-C99",
      idea: "Risposta classica e formativa: occupi il centro, sviluppi i pezzi sulle case naturali e lotti per la rottura ...d5. Impari le strutture più importanti degli scacchi aperti: sviluppo rapido, re arroccato, controllo del centro.",
      plan: "Mediogioco: completa lo sviluppo (Ae7 o Ac5, 0-0, Te8, c6, Af8-g7 o h6), poi prepara ...d5 per liberarti. Se il Bianco chiude il centro, manovra con i cavalli e attacca sul lato dove hai più spazio. Non restare passivo: la rottura centrale è la tua liberazione.",
      traps: [
        {
          title: "Da evitare: il matto di Legal (non prendere la donna)",
          line: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "d7d6", "b1c3", "c8g4", "h2h3", "g4h5", "f3e5", "h5d1", "c4f7", "e8e7", "c3d5"],
          text: "Se inchiodi il cavallo con ...Ag4 e il Bianco gioca Cxe5, non catturare la donna con ...Axd1??: dopo Axf7+ Re7 Cd5 è matto. E anche prendere il cavallo con ...Cxe5 (o ...dxe5) non ti salva: dopo Dxh5 il Bianco ha un attacco fortissimo, valutazione circa +2,3 per lui, con il tuo re esposto al centro. La vera difesa è prima: sviluppa ...Cf6 invece di inchiodare con ...Ag4 così presto."
        },
        {
          title: "Da usare: l'Arca di Noè contro la Spagnola",
          line: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4", "d7d6", "d2d4", "b7b5", "a4b3", "c6d4", "f3d4", "e5d4", "d1d4", "c7c5", "d4d5", "c8e6", "d5c6", "e6d7", "c6d5", "c5c4"],
          text: "Se il Bianco apre il centro troppo presto con d4 e poi riprende di donna, la spinta ...c5 guadagna tempi sulla donna e ...c4 intrappola l'alfiere in b3: non ha più case sicure (Aa4 e Axc4 perdono l'alfiere). Lezione: l'alfiere spagnolo va tenuto con una via di fuga, e tu devi cercarla per chiuderla."
        }
      ],
      lines: [
        {
          name: "Contro l'Italiana (Giuoco Piano)",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3", "d7d6", "e1g1", "e8g8"],
          notes: {
            5: "Ac5 sviluppa con pressione su f2 e contesta il centro: sviluppo naturale, niente debolezze.",
            9: "d6 sostiene e5 e libera l'alfiere c8: struttura solida da cui preparare ...a6, ...Aa7 e la rottura ...d5.",
            11: "Arrocco: re al sicuro. Ora Te8, h6, a6-Aa7 e manovra lenta verso ...d5."
          }
        },
        {
          name: "Contro la Spagnola (Morphy, ...a6)",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4", "g8f6", "e1g1", "f8e7", "f1e1", "b7b5"],
          notes: {
            5: "a6 chiede subito all'alfiere cosa vuole fare e prepara ...b5 per guadagnare spazio sul lato di donna.",
            7: "Cf6 attacca e4: ogni mossa deve creare una minaccia o sviluppare con tempo.",
            9: "Ae7 prepara l'arrocco e difende il cavallo: sviluppo armonioso prima di tutto.",
            11: "b5 guadagna spazio e caccia l'alfiere in b3: ora 0-0, d6, Ca5 o Cb8-d7, c5 e la lotta per la rottura ...d5."
          }
        },
        {
          name: "Contro la Scozzese",
          movesUci: ["e2e4", "e7e5", "g1f3", "b8c6", "d2d4", "e5d4", "f3d4", "g8f6", "b1c3", "f8b4", "d4c6", "b7c6"],
          notes: {
            5: "exd4 accetti l'apertura del centro: la Scozzese si gioca con pezzi attivi, non aggrappandosi al pedone.",
            9: "Ab4 inchioda il cavallo c3 e prepara l'arrocco: sviluppo con minaccia.",
            11: "bxc6: struttura con pedoni centrali forti. Ora 0-0 e la rottura ...d5, il tema chiave di tutte le aperture aperte: colpire il centro prima che si consolidi."
          }
        }
      ]
    },
    {
      id: "caro-kann",
      name: "Contro 1.e4: Caro-Kann (Nero)",
      color: "b",
      eco: "B10-B19",
      idea: "Difesa solida e strutturata: sfidi il centro con ...d5 sostenuto da c6, e a differenza della Francese l'alfiere c8 esce fuori dalla catena pedonale prima che si chiuda. Struttura sana, pochi punti deboli, finale spesso favorevole.",
      plan: "Mediogioco: completa lo sviluppo (Cf6, Ae7, 0-0, Te8), poi colpisci il centro bianco con ...c5. Se il Bianco spinge e5, attacca la catena alla base con ...c5 e ...f6. La tua forza è la struttura: scambia i pezzi, evita debolezze e il finale ti sorride.",
      traps: [
        {
          title: "Da evitare: il matto in d6 (sviluppa prima l'alfiere)",
          line: ["e2e4", "c7c6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4", "b8d7", "d1e2", "g8f6", "e4d6"],
          text: "Se dopo ...Cbd7 il Bianco gioca De2 e tu sviluppi ...Cgf6??, il cavallo salta in d6 ed è matto: il pedone e7 è inchiodato dalla donna sulla colonna e e il re non ha case di fuga. La difesa migliore è ...Cdf6. Anche ...Cb6 evita il matto, ma è sensibilmente peggiore: il cavallo finisce sul bordo e perde tempo. In entrambi i casi il cavallo lascia la casa d7, così dopo Cd6+ hai Dxd6 o Rd7 e il matto sparisce. Anche ...e6 chiude la colonna e, ma ...Cdf6 sviluppa senza indebolire ed è la scelta da ricordare."
        },
        {
          title: "Da evitare: chiudere l'alfiere c8 (variante Avanzata)",
          line: ["e2e4", "c7c6", "d2d4", "d7d5", "e4e5", "e7e6", "g1f3", "c6c5", "c2c3", "b8c6", "f1d3"],
          text: "Nella Avanzata, ...e6 prima di aver sviluppato l'alfiere c8 lo condanna a restare chiuso dietro i pedoni: è l'errore che la Caro-Kann nasce per evitare. Gioca prima ...Af5, e solo dopo ...e6."
        }
      ],
      lines: [
        {
          name: "Classica (3.Cc3 dxe4 4.Cxe4 Af5)",
          movesUci: ["e2e4", "c7c6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4", "c8f5", "e4g3", "f5g6", "h2h4", "h7h6"],
          notes: {
            1: "c6 prepara ...d5 sostenuto: sfidi il centro senza indebolire la struttura.",
            7: "Af5! L'alfiere esce prima di giocare ...e6: è tutta la differenza con la Francese.",
            9: "Ag6 conserva l'alfiere: il Bianco lo caccia con h4-h5, tu rispondi h6 e gli dai la casa h7.",
            11: "h6 crea il rifugio in h7 per l'alfiere. Ora Cf6, Cd7, e6, Ad6 o Ae7 e arrocco."
          }
        },
        {
          name: "Avanzata (3.e5 Af5)",
          movesUci: ["e2e4", "c7c6", "d2d4", "d7d5", "e4e5", "c8f5", "g1f3", "e7e6", "f1e2", "b8d7", "e1g1", "g8e7"],
          notes: {
            5: "Af5 prima di ...e6: l'alfiere fuori dalla catena è il vantaggio della Caro-Kann sulla Francese.",
            7: "Ora e6 chiude la struttura con l'alfiere già fuori: catena solida, piano ...c5 contro la base d4.",
            11: "Ce7 va verso f5 o g6 e lascia libera la casa f6 per la rottura ...f6 contro il pedone e5."
          }
        },
        {
          name: "Attacco Panov (4.c4)",
          movesUci: ["e2e4", "c7c6", "d2d4", "d7d5", "e4d5", "c6d5", "c2c4", "g8f6", "b1c3", "e7e6", "g1f3", "f8b4"],
          notes: {
            7: "Cf6 sviluppa e attacca il centro: contro il Panov servono pezzi attivi, il Bianco ha spazio e iniziativa.",
            11: "Ab4 inchioda il cavallo c3 e prepara l'arrocco: se il Bianco isola il pedone d4, bloccalo e attaccarlo nel finale."
          }
        }
      ]
    },
    {
      id: "slava",
      name: "Contro 1.d4: Difesa Slava (Nero)",
      color: "b",
      eco: "D10-D19",
      idea: "Sostieni d5 con c6 senza chiudere l'alfiere c8: come nella Caro-Kann, l'alfiere esce in f5 o g4 prima che ...e6 lo imprigioni. Struttura solidissima, controgioco con ...dxc4 e ...b5 o con la rottura ...c5.",
      plan: "Mediogioco: se prendi in c4, difendi il pedone con ...b5 e sviluppa con ...Af5, ...e6, ...Cbd7, ...Ae7, 0-0. Se il Bianco impedisce ...b5 con a4, restituisci il pedone e colpisci il centro con ...c5. Obiettivo: struttura sana, pezzi attivi, niente debolezze permanenti.",
      traps: [
        {
          title: "Da evitare: ...Ag4 precoce (Ce5 e Db3)",
          line: ["d2d4", "d7d5", "c2c4", "c7c6", "g1f3", "g8f6", "b1c3", "c8g4", "f3e5", "g4f5", "c4d5", "c6d5", "d1b3"],
          text: "Sviluppare l'alfiere in g4 troppo presto permette Ce5 con tempo e poi Db3, che attacca insieme b7 e d5: due debolezze, una sola donna. Prima ...dxc4 e ...Af5, oppure aspetta che il Bianco si impegni con e3."
        },
        {
          title: "Da usare: punisci e4 precoce difendendo c4",
          line: ["d2d4", "d7d5", "c2c4", "c7c6", "b1c3", "d5c4", "e2e4", "b7b5", "a2a4", "b5b4", "c3a2", "g8f6", "e4e5", "f6d5", "f1c4", "e7e6", "g1f3", "c6c5"],
          text: "Se il Bianco cerca di riprendersi c4 con e4 e a4, difendi il pedone con ...b5-b4 cacciando il cavallo, centralizza con ...Cd5 e poi rompi con ...c5 contro il centro bianco. Attenzione alla promessa: il pedone in più non resta, il Bianco lo recupera con Ac4 e il materiale torna pari, anzi la valutazione finale è di vantaggio chiaro per il Bianco, circa +0,8: il suo centro è forte. Il guadagno vero è solo pratico: cavallo bianco fuori gioco in a2 e una posizione attiva da giocare, non un pedone gratis né una posizione pari."
        }
      ],
      lines: [
        {
          name: "Principale (3.Cf3 Cf6 4.Cc3 dxc4)",
          movesUci: ["d2d4", "d7d5", "c2c4", "c7c6", "g1f3", "g8f6", "b1c3", "d5c4", "a2a4", "c8f5", "e2e3", "e7e6"],
          notes: {
            3: "c6 sostiene d5 e tiene aperta la diagonale dell'alfiere c8: è l'idea della Slava.",
            7: "dxc4 prende il pedone quando il cavallo c3 è già impegnato: ora il Bianco deve spendere tempi per riprenderlo.",
            9: "Af5 sviluppa l'alfiere fuori dalla catena prima di ...e6, come nella Caro-Kann.",
            11: "e6 completa la struttura: ora Cbd7, Ae7, 0-0 e controgioco con ...c5 o ...e5."
          }
        },
        {
          name: "Variante di Scambio (4.cxd5 cxd5)",
          movesUci: ["d2d4", "d7d5", "c2c4", "c7c6", "c4d5", "c6d5", "b1c3", "g8f6", "g1f3", "b8c6", "c1f4", "c8f5"],
          notes: {
            5: "cxd5 riprendi col pedone c: struttura simmetrica ma sana, alfiere c8 libero di uscire.",
            11: "Af5 specchia l'alfiere bianco: sviluppo completo e pari. Piano: e6, Ad6 o Ae7, 0-0, Tc8 e pressione sulla colonna c."
          }
        },
        {
          name: "Contro 4.e3 (alfiere in f5)",
          movesUci: ["d2d4", "d7d5", "c2c4", "c7c6", "g1f3", "g8f6", "e2e3", "c8f5", "b1c3", "e7e6", "f3h4", "f5g6"],
          notes: {
            7: "Af5: con e3 il Bianco chiude il suo alfiere c1, tu sviluppi il tuo fuori dalla catena. Vantaggio strutturale.",
            11: "Ag6 conserva l'alfiere dalla caccia Ch4: se il Bianco lo prende, la colonna h si apre verso il suo re."
          }
        }
      ]
    }
  ];

  var endgames = [
    { id: "matto-donna-1", title: "Matto con la donna in una mossa", fen: "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "La donna copre le case di fuga, il tuo re la protegge: il matto è in g7.",
      hints: ["Cerca uno scacco da cui il re nero non può scappare.", "La donna deve arrivare vicino al re, protetta dal tuo re."],
      solutionUci: ["f7g7"] },
    { id: "donna-contro-re", title: "Donna contro re: la tecnica", fen: "8/8/8/4k3/8/3QK3/8/8 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Restringi il re avversario con la donna a distanza di cavallo, avvicina il tuo re e spingilo sul bordo. Attenzione allo stallo quando è in angolo senza mosse.",
      hints: ["Tieni la donna a distanza di cavallo dal re nero: gli togli le case senza dargli scacco.", "Quando il re è sul bordo, avvicina il tuo re e dai matto con la donna protetta."] },
    { id: "matto-torre-1", title: "Matto con la torre in una mossa", fen: "k7/8/1K6/8/8/8/8/2R5 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Il tuo re copre le case di fuga a7 e b7, la torre chiude l'ultima traversa.",
      hints: ["Il re nero è in angolo: chiudi la traversa con la torre."],
      solutionUci: ["c1c8"] },
    { id: "torre-contro-re", title: "Torre contro re: la tecnica", fen: "8/8/8/4k3/8/4K3/8/4R3 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "La torre taglia il re avversario su una traversa o colonna, il tuo re si avvicina e lo spinge sul bordo, poi scacco finale protetto dal re.",
      hints: ["Usa la torre come un muro: chiudi il re nero in una zona sempre più piccola.", "Quando i re sono uno di fronte all'altro, dai scacco con la torre e guadagna una traversa."] },
    { id: "re-pedone-re-davanti", title: "Re davanti al pedone: si vince", fen: "8/8/3K4/3P4/8/8/8/3k4 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Regola d'oro: se il tuo re è davanti al pedone e ha raggiunto la sesta traversa, il pedone promuove sempre, chiunque muova.",
      hints: ["Avanza col re, non col pedone: il re apre la strada.", "Porta il re in d7 o e7 e il pedone arriva in d8 senza ostacoli."] },
    { id: "opposizione-patta", title: "Opposizione: difendi la patta", fen: "8/8/8/4k3/8/4K3/4P3/8 w - - 0 1", goal: "patta", playerColor: "w",
      idea: "Il re nero in e5 è davanti al tuo pedone e hai tu la mossa: è lui ad avere l'opposizione, il tuo re deve cedere il passo. Ma il pedone è ancora in e2 e il re nero non può avvicinarsi: muovi il re di lato, mantieni la distanza e pattate.",
      hints: ["Muovi il re di lato, in d3 o in f3: il pedone resta in e2, protetto dal tuo re.", "Spingi il pedone solo quando il re nero si allontana: finché resta in e5, la posizione è patta."] },
    { id: "pedone-torre-patta", title: "Pedone di torre: la patta in angolo", fen: "8/8/8/8/8/1k6/p7/K7 b - - 0 1", goal: "patta", playerColor: "w",
      idea: "Sei il difensore: il tuo re in a1 è nell'angolo del pedone di torre nero e da lì non ti caccia nessuno. Se il re nero si allontana, catturi il pedone in a2; se si avvicina troppo, è stallo. Resta in angolo e pattate.",
      hints: ["Resta in a1 o vai in b1: l'angolo è la tua fortezza, non abbandonarla.", "Se il re nero lascia l'angolo, cattura il pedone in a2 col re: resta re contro re, patta."] },
    { id: "pedone-torre-vinci", title: "Pedone di torre con re lontano: si vince", fen: "8/P7/1K6/8/8/8/8/7k w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Il pedone di torre patta solo se il re difensore arriva in angolo. Qui il re nero è lontanissimo: promuovi e poi matto di donna.",
      hints: ["Promuovi subito: il re nero non arriva in tempo.", "Dopo la promozione usa la tecnica donna contro re."] },
    { id: "regola-quadrato-vinci", title: "Regola del quadrato: il pedone scappa", fen: "8/8/8/3P4/8/8/8/K6k w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Disegna il quadrato del pedone (da d5 a d8 a h8 a h5): il re nero in h1 è fuori dal quadrato, quindi il pedone promuove da solo, senza aiuto del re.",
      hints: ["Spingi il pedone a ogni mossa: il re nero è fuori dal quadrato.", "Non serve il tuo re: corri dritto a promozione."] },
    { id: "regola-quadrato-patta", title: "Regola del quadrato: entra nel quadrato", fen: "8/8/8/8/3p4/8/8/K6k w - - 0 1", goal: "patta", playerColor: "w",
      idea: "Il pedone nero in d4 ha il quadrato d4-a4-a1-d1: il tuo re in a1 è dentro il quadrato, quindi raggiunge il pedone in tempo. Corri in diagonale verso di lui.",
      hints: ["Muovi il re in diagonale verso il pedone: Kb2, poi Kc3.", "Sei dentro il quadrato: arrivi in tempo per catturarlo."] },
    { id: "lucena", title: "Posizione di Lucena: costruisci il ponte", fen: "1K1k4/1P6/8/8/8/8/2R5/3r4 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Torre e pedone in settima contro torre si vince costruendo il ponte: porta la torre in quarta traversa, esci col re, e quando la torre nera dà scacco interponi la tua torre a proteggere il re.",
      hints: ["Prima mossa chiave: torre in c4, la traversa del ponte.", "Esci col re da b8, e sugli scacchi da dietro interponi la torre."] },
    { id: "philidor", title: "Difesa Philidor: torre sulla sesta", fen: "4k3/8/4r3/4P3/4K3/8/8/4R3 b - - 0 1", goal: "patta", playerColor: "b",
      idea: "La difesa che salva i finali di torre: tieni la torre sulla sesta traversa finché il pedone non avanza in e6, poi vai dietro e dai scacchi da lontano. Il re bianco non può superare la tua torre. Attenzione però a dove sulla sesta: in d6 o f6, accanto al pedone, la torre viene catturata con exd6 o exf6 e perdi; tienila lontana dal pedone, per esempio in a6, b6 o h6.",
      hints: ["Tieni la torre sulla sesta traversa ma lontana dal pedone (a6, b6, h6): in d6 o f6 il pedone la cattura.", "Quando il pedone arriva in e6, porta la torre in prima traversa e dai scacchi da dietro."] },
    { id: "philidor-bianco", title: "Difesa Philidor col Bianco", fen: "r7/8/8/4k3/4p3/4R3/8/4K3 w - - 0 1", goal: "patta", playerColor: "w",
      idea: "Stessa difesa a colori invertiti: la tua torre sulla terza traversa impedisce al re nero di avanzare. Se il pedone spinge in e3, vai dietro con la torre e dai scacchi. Anche qui, sulla terza traversa tieni la torre lontana dal pedone: in d3 o f3 viene catturata con exd3 o exf3.",
      hints: ["Tieni la torre sulla terza traversa ma lontana dal pedone, non in d3 o f3 dove viene catturata: è il muro che ferma il re nero.", "Solo quando il pedone avanza in e3, sposta la torre dietro e scacca da lontano."] },
    { id: "torre-dietro-pedone", title: "Torre dietro il pedone passato", fen: "7k/8/5P2/8/8/8/8/K4R2 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "La torre dietro il pedone passato lo sostiene a ogni passo: spingi f7 e poi f8, la torre copre la promozione.",
      hints: ["Spingi il pedone: la torre in f1 lo protegge da dietro.", "Regola generale: le torri vanno dietro i pedoni passati, tuoi e avversari."] },
    { id: "donna-contro-pedone", title: "Donna contro pedone in settima", fen: "3Q4/8/8/8/8/8/3p4/K3k3 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Pedone centrale in settima difeso dal re, il tuo re lontanissimo in a1: non puoi catturare il pedone subito, perché Dxd2+ Rxd2 è patta. La tecnica vera: scacchi con la donna finché il re nero è costretto davanti al suo pedone in d1, in quel momento il pedone non può promuovere e tu guadagni un tempo per avvicinare il re. Ripeti finché il re arriva e il pedone cade.",
      hints: ["Comincia con uno scacco, per esempio Dh4+: costringi il re nero a muoversi intorno al pedone.", "Quando il re nero finisce davanti al pedone in d1, non dare scacco: avvicina il tuo re da a1. Poi ricomincia con gli scacchi."] },
    { id: "donna-pedone-torre-patta", title: "Pedone di torre lontano: patta", fen: "8/8/8/8/8/7K/pk6/7Q b - - 0 1", goal: "patta", playerColor: "b",
      idea: "Il pedone di torre in settima, con la donna bianca lontana, promuove: anche se la cattura, resta re contro re. Conosci le eccezioni: pedone di torre e pedone di alfiere possono pattare contro la donna.",
      hints: ["Promuovi subito in a1: la donna bianca può solo catturarla.", "Dopo la cattura resta re contro re: patta."] },
    { id: "alfiere-pedone-vinci", title: "Alfiere e pedone: promuovi", fen: "7k/8/8/8/8/8/2P5/KB6 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Il re nero è troppo lontano: spingi il pedone, l'alfiere copre le case critiche e promuovi a donna.",
      hints: ["Corri col pedone: il re nero non arriva.", "Tieni l'alfiere sulla diagonale che copre la casa di promozione."] },
    { id: "alfiere-colore-sbagliato", title: "Alfiere del colore sbagliato: patta", fen: "k7/P7/KB6/8/8/8/8/8 w - - 0 1", goal: "patta", playerColor: "w",
      idea: "Pedone di torre in a7 e alfiere che non controlla la casa di promozione a8, perché a8 è del colore opposto alle case del tuo alfiere: il re nero in angolo non si caccia, è patta teorica. Il pedone a7 è difeso dall'alfiere in b6, quindi Rxa7 è illegale finché l'alfiere resta sulla diagonale a7-g1; e le mosse che lo tolgono da quella diagonale sono stallo. Il re nero non si sloggia dall'angolo: riconoscila per non sprecare energie, e cercala quando sei tu a difendere.",
      hints: ["L'alfiere in b6 controlla a7 e c7, ma non a8: senza controllare la casa di promozione non puoi sloggiare il re nero.", "Ac7, Ad8 e Aa5 sono stallo: il re nero non ha mosse legali. Qualunque strada scegli, è patta."] },
    { id: "cavallo-pedone-vinci", title: "Cavallo e pedone: promuovi", fen: "7k/8/8/8/8/8/2P5/KN6 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Re nero lontanissimo: il pedone corre a promozione e il cavallo copre le case che servono.",
      hints: ["Spingi il pedone a ogni mossa.", "Usa il cavallo per coprire la casa di promozione se il re nero si avvicina."] },
    { id: "cavallo-ferma-pedone", title: "Il cavallo ferma il pedone", fen: "8/8/8/8/1N6/8/p7/K6k w - - 0 1", goal: "patta", playerColor: "w",
      idea: "Il cavallo in b4 controlla a2: cattura il pedone e resta re e cavallo contro re, patta. Il cavallo è lento: deve arrivare prima che il pedone promuova.",
      hints: ["Cattura il pedone in a2 col cavallo.", "Re e cavallo contro re non danno matto: patta assicurata."] },
    { id: "pedone-passato-esterno", title: "Pedone passato esterno", fen: "5k2/5ppp/8/8/P7/8/5PPP/5K2 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Il pedone a4 è passato ed esterno: il re nero deve correre a fermarlo sul lato di donna, e il tuo re entra dall'altra parte a mangiare i pedoni del lato di re. È uno dei temi più importanti dei finali di pedoni.",
      hints: ["Spingi il pedone a: il re nero è costretto a inseguirlo.", "Mentre lui è lontano, entra col tuo re sul lato di re e cattura i pedoni."] },
    { id: "zugzwang", title: "Zugzwang: chi muove perde", fen: "2k5/8/2K5/2P5/8/8/8/8 b - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Tocca al Nero e ha solo due mosse, entrambe perdenti: se va in d8, rispondi Rb7 e il pedone arriva in c7 e promuove; se va in b8, rispondi Rb6, ricrei lo zugzwang e poi spingi c6-c7. Questo è lo zugzwang: l'obbligo di muovere è una condanna.",
      hints: ["Aspetta la mossa del Nero: può andare solo in d8 o in b8.", "Se il re nero va in d8, gioca Rb7; se va in b8, gioca Rb6 e poi spingi il pedone in c6."] },
    { id: "due-pedoni-connessi", title: "Due pedoni connessi in sesta", fen: "7k/8/2PP4/8/8/8/8/K7 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Due pedoni affiancati in sesta traversa battono anche una torre: spingili alternati, si proteggono a vicenda e uno promuove.",
      hints: ["Avanza i pedoni alternati: c7 e d7, poi uno dei due promuove.", "Non spingere uno solo troppo avanti: devono restare affiancati e proteggersi."] },
    { id: "corsa-pedoni", title: "Corsa di pedoni: chi promuove prima", fen: "8/8/8/P6p/8/8/8/K6k w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Conta le mosse: il tuo pedone promuove in tre mosse, il suo in quattro, e la nuova donna controlla la casa di promozione avversaria lungo la diagonale.",
      hints: ["Spingi a6, a7, a8=donna senza perdere un tempo.", "La donna in a8 copre h1: il pedone nero non promuove più."] },
    { id: "donna-contro-torre", title: "Donna contro torre", fen: "8/8/8/4k3/8/3QK3/8/4r3 w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "La donna vince contro la torre, ma serve tecnica: dai scacchi, avvicina il re e cerca la forchetta che attacca re e torre insieme. Sei sotto scacco: prima metti il re al sicuro.",
      hints: ["Esci dallo scacco avvicinando il re alla torre nera.", "Cerca scacchi che attaccano anche la torre: la forchetta donna è l'arma decisiva."] },
    { id: "torre-pedone-settima", title: "Torre e pedone in settima", fen: "6K1/6P1/8/8/8/8/2R5/3k3r w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Attenzione: il re in g8 occupa proprio la casa di promozione, il pedone non può promuovere finché il re resta lì. Sposta il re (Rf7) liberando g8 e tenendo difeso il pedone: poi promuovi a donna e vinci donna contro torre, anche se il Nero cattura la tua torre o dà scacchi.",
      hints: ["Non puoi promuovere subito: in g8 c'è il tuo re. Prima Rf7, che libera g8 e difende il pedone g7.", "Poi promuovi in g8 a donna: se il Nero prende la torre in c2 o dà scacco, la donna contro torre vince comunque."] },
    { id: "alfiere-ferma-pedone", title: "L'alfiere ferma il pedone", fen: "8/8/8/8/8/8/p7/KB5k w - - 0 1", goal: "patta", playerColor: "w",
      idea: "L'alfiere in b1 controlla a2 sulla diagonale: cattura il pedone e resta re e alfiere contro re, patta. L'alfiere ferma i pedoni da lontano, sulla sua diagonale.",
      hints: ["Cattura il pedone in a2 con l'alfiere.", "Re e alfiere contro re non danno matto: patta."] },
    { id: "torre-contro-pedone", title: "Torre contro pedone in settima", fen: "k7/8/8/8/8/8/p7/6KR w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Il pedone in a2 è a un passo dalla promozione e il tuo re in g1 blocca la prima traversa alla torre. Sposta il re, per esempio in h2: così liberi la traversa. Il Nero promuove subito ...a1=D, ma catturi la nuova donna con Txa1. Poi è torre contro re. La torre contro pedone vince quasi sempre, purché controlli la casa di promozione.",
      hints: ["Muovi il re da g1, per esempio Rh2: devi liberare la prima traversa alla torre.", "Il Nero promuove ...a1=D: cattura la nuova donna con Txa1, poi matto di torre."] },
    { id: "pedone-in-settima-re", title: "Pedone in settima col re vicino", fen: "8/2P5/2K5/8/8/8/8/7k w - - 0 1", goal: "vinci", playerColor: "w",
      idea: "Pedone in settima e re che lo sostiene, re avversario lontano: promuovi e dai matto di donna.",
      hints: ["Promuovi subito in c8.", "Poi usa la tecnica donna contro re: restringi e matto sul bordo."] }
  ];

  var strategy = [
    { id: "pezzo-peggiore-italiana", title: "Migliora il pezzo peggiore", fen: "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 2 7",
      question: "Hai arroccato e il centro è stabile, ma cavallo b1 e alfiere c1 sono ancora a casa. Qual è il piano migliore?",
      options: [
        { uci: "f3g5", text: "Cg5 — attacco immediato su f7", correct: false, why: "Cg5 viene cacciato da h6 e il cavallo deve tornare indietro: attacco prematuro con metà pezzi ancora a casa, perdi solo tempi." },
        { uci: "b1d2", text: "Cbd2 — sviluppo il cavallo verso f1-g3", correct: true, why: "Il cavallo b1 è il pezzo peggiore: in d2 sostiene e4 e prepara il trasferimento Cf1-g3 o la rottura d4. Regola: prima migliora il pezzo peggiore, poi attacca." },
        { uci: "d1d2", text: "Dd2 — collego i pezzi pesanti", correct: false, why: "Dd2 blocca l'alfiere c1 e non sviluppa nessun pezzo: dopo ...Ab6 e ...Ag4 la donna deve già spostarsi. Il problema vero, i pezzi del lato di donna fermi, resta." },
        { uci: "c1g5", text: "Ag5 — inchiodo il cavallo f6", correct: false, why: "Ag5 è giocabile, ma ...h6 e ...g5 cacciano l'alfiere guadagnando tempi e spazio sul lato di re. È vero che ...g5 indebolisce il re nero, ma intanto il tuo alfiere deve ritirarsi in g3 e il cavallo b1 resta a casa: hai sviluppato il pezzo sbagliato." }
      ] },
    { id: "attacco-minoranza", title: "Attacco di minoranza", fen: "r2qrnk1/1p2bppp/2p1bn2/p2p2B1/3P4/P1NBPN2/1PQ2PPP/1R3RK1 w - - 1 13",
      question: "Struttura del Gambetto di Donna: sul lato di donna hai due pedoni contro tre. Qual è il piano classico?",
      options: [
        { uci: "e3e4", text: "e4 — apro subito il centro", correct: false, why: "e4 dxe4 apre il centro quando i pezzi neri sono pronti e la colonna e è loro: gli dai controgioco gratis. Il tuo piano è sul lato di donna, non al centro." },
        { uci: "c2b3", text: "Db3 — pressione su b7 e d5", correct: false, why: "Db3 è giocabile, ma ...Ce4 attacca il cavallo c3 e dopo Axe7 Dxe7 Dc2 la pressione su b7 svanisce: non hai creato nessuna debolezza permanente. Il piano è b4-b5 contro c6." },
        { uci: "b2b4", text: "b4 — preparo b5 contro il pedone c6", correct: true, why: "È l'attacco di minoranza: b4-b5 costringe il Nero a creare un pedone debole in c6 o una casa debole, che poi attacchi con i pezzi. Se prende axb4, riprendi axb4 e spingi b5 lo stesso." },
        { uci: "a3a4", text: "a4 — blocco il pedone a5", correct: false, why: "a4 è giocabile ma rinuncia al piano: blocchi il tuo stesso attacco di minoranza e indebolisci la casa b4. La debolezza va creata nel campo avversario, non nel tuo." }
      ] },
    { id: "avamposto-cavallo", title: "Avamposto per il cavallo", fen: "r2q1rk1/pb1n1ppp/1p2pn2/8/1bBP4/2N2N2/PP2QPPP/R1BR2K1 w - - 4 12",
      question: "Il pedone d4 sostiene la casa e5 e nessun pedone nero può cacciarne un pezzo. Come la sfrutti?",
      options: [
        { uci: "f3e5", text: "Ce5 — cavallo in avamposto al centro", correct: true, why: "e5 è un avamposto perfetto: sostenuto dal pedone d4, nessun pedone nero lo attacca, e il cavallo irradia su c6, d7, f7 e g6. Se il Nero lo scambia, dxe5 apre il centro a tuo favore." },
        { uci: "c1g5", text: "Ag5 — inchiodo il cavallo f6", correct: false, why: "Ag5 è giocabile, ma ...Axc3 bxc3 ti lascia un pedone debole in c3, senza difensori, e l'inchiodatura non crea minacce: hai ignorato la casa forte e5." },
        { uci: "a2a3", text: "a3 — caccio l'alfiere b4", correct: false, why: "a3 Axc3 bxc3: hai perso un tempo per restare con un pedone debole in c3, senza difensori. L'alfiere b4 non minacciava nulla, la casa e5 sì che andava occupata." },
        { uci: "e2c2", text: "Dc2 — preparo l'attacco su h7", correct: false, why: "Dc2 è lenta e senza l'alfiere sulla diagonale è una minaccia vuota: il Nero gioca ...Tc8 e ...Cd5 e si libera. Prima occupa l'avamposto, poi pensa all'attacco." }
      ] },
    { id: "base-catena", title: "Attacca la base della catena", fen: "r1bq1rk1/pppn2bp/3p2p1/3Ppn2/PPP1N3/B4N2/4BPPP/R2Q1RK1 w - - 1 13",
      question: "Catena pedonale tipo Indiana di Re: il Nero attacca sul lato di re, tu hai spazio sul lato di donna. Dove colpisci la sua struttura?",
      options: [
        { uci: "g2g4", text: "g4 — attacco il cavallo f5", correct: false, why: "g4 apre linee sul lato di re, esattamente dove il Nero sta attaccando e dove sta il tuo re: gli fai il favore di aprire la sua zona d'attacco." },
        { uci: "h2h4", text: "h4 — creo controgioco sul lato di re", correct: false, why: "h4 indebolisce il tuo re e non crea minacce: il Nero continua il suo attacco e tu hai perso un tempo prezioso sul lato dove sei più forte." },
        { uci: "b4b5", text: "b5 — guadagno spazio sul lato di donna", correct: true, why: "Anche b5 è un piano valido: guadagna spazio sul lato di donna, dove sei più forte, e prepara comunque la rottura c5. La rottura immediata c5 contro la base d6 è l'altra strada corretta: entrambe colpiscono la struttura nera dalla parte giusta." },
        { uci: "c4c5", text: "c5 — attacco d6, la base della catena", correct: true, why: "Le catene si attaccano alla base: c5 colpisce d6, che sostiene il pedone e5. Se il Nero prende o tiene, si aprono linee sul lato di donna dove hai più spazio, mentre il suo attacco sul lato di re resta senza bersagli aperti." }
      ] },
    { id: "semplifica-in-vantaggio", title: "Semplifica quando sei in vantaggio", fen: "3q1rk1/pp3ppp/8/8/8/2P5/PP3PPP/3QR1K1 w - - 0 1",
      question: "Sei in vantaggio di un pedone con donne e torri in campo. Qual è la strada più sicura verso la vittoria?",
      options: [
        { uci: "d1d7", text: "Dd7 — attacco i pedoni neri", correct: false, why: "Dd7?? Dxd7: perdi la donna gratis (la torre e1 non copre d7) e la partita si ribalta. In vantaggio non serve attaccare i pedoni, serve togliere controgioco." },
        { uci: "d1d8", text: "Dxd8 — cambio le donne e gioco il finale di torri", correct: true, why: "Il meccanismo è questo: dopo Dxd8 Txd8 resta un finale di torri con un pedone in più, senza scacchi perpetui né attacchi ai tuoi pedoni. Centralizzi il re, porti la torre dietro il pedone c (Tc1) e prepari c4-c5: attento, finché resta il pedone nero in b7 quel pedone non è ancora passato e la torre in e1 non lo sostiene, va prima neutralizzato il pedone b7. Poi vinci con tecnica. Ogni cambio in vantaggio avvicina la vittoria." },
        { uci: "d1b3", text: "Db3 — pressione su b7 e f7", correct: false, why: "Db3 lascia la donna nera attiva: ...Dd2 attacca b2 e f2 e il controgioco ti costringe a difendere. Con un pedone in più, la donna avversaria è la fonte di tutti i rischi." },
        { uci: "c3c4", text: "c4 — creo subito un pedone passato", correct: false, why: "c4 è giocabile, ma la donna nera resta in campo con scacchi e attacchi ai pedoni: il pedone passato si crea dopo i cambi, quando nessuno può più disturbarti." }
      ] },
    { id: "colonna-aperta", title: "Occupa la colonna aperta", fen: "r4rk1/pp3ppp/2nqpn2/3p4/3P4/2NQPN2/PP3PPP/R4RK1 w - - 2 12",
      question: "La colonna c è semiaperta e senza pedoni: chi la occupa per primo detta il gioco. Come la sfrutti?",
      options: [
        { uci: "f1c1", text: "Tfc1 — torre sulla colonna c, preparo il raddoppio", correct: true, why: "Sulla colonna semiaperta vince chi arriva per primo e raddoppia: Tfc1 contesta la colonna, minaccia pressione su c6 e prepara Tac1-c2. Il Nero deve spendere pezzi a difendere la colonna invece di attaccare." },
        { uci: "e3e4", text: "e4 — apro il centro", correct: false, why: "e4 dxe4 apre il centro e libera i pezzi neri, che erano passivi: hai regalato controgioco e abbandonato la colonna c, il tuo vero vantaggio." },
        { uci: "b2b4", text: "b4 — guadagno spazio sul lato di donna", correct: false, why: "b4 Cxb4 perde un pedone gratis: lo spazio non vale un pedone, e intanto la colonna c resta vuota per la torre nera." },
        { uci: "a1d1", text: "Tad1 — torre sulla colonna d", correct: false, why: "Tad1 è giocabile e quasi pari, ma la colonna d è chiusa dai pedoni d4 e d5: la torre guarda un muro. Il Nero contesta la colonna c con ...Tfc8 e dovrai comunque rispondere Tdc1: tanto vale occupare subito la colonna aperta con Tfc1." }
      ] },
    { id: "settima-traversa", title: "Invadi la settima traversa", fen: "7k/pp3pp1/7r/8/8/7P/P4PP1/4R1K1 w - - 0 1",
      question: "Finale di torri a materiale pari, pedoni neri ancora in settima. Qual è la mossa più forte?",
      options: [
        { uci: "e1e5", text: "Te5 — torre centrale", correct: false, why: "Te5 è giocabile e centrale, ma non attacca nulla: il Nero difende tutto con ...Tb6 e la settima resta da conquistare. La forza della torre è sulle traverse dove stanno i pedoni avversari." },
        { uci: "g2g3", text: "g3 — creo spazio per il re", correct: false, why: "g3 è giocabile e l'invasione in e7 resta possibile anche dopo ...Tb6, ma è un tempo regalato: il Nero si organizza e la torre in settima arriva con meno effetto. Prima occupa la settima, poi attiva il re." },
        { uci: "e1e7", text: "Te7 — torre in settima ad attaccare b7 e f7", correct: true, why: "La torre in settima attacca i pedoni b7 e f7 e taglia fuori il re nero: il Nero deve difenderli con re e torre e resta passivo. Non è un pedone vinto automaticamente, ma è la pressione giusta: prima occupa la settima, poi raccogli i frutti." },
        { uci: "a2a4", text: "a4 — creo un pedone passato", correct: false, why: "a4 è giocabile e Te7 resta possibile anche dopo ...Ta6, ma è lento: non crea minacce e lascia al Nero il tempo di coordinarsi. Prima l'invasione in settima, poi i pedoni." }
      ] },
    { id: "pedone-isolato", title: "Pressione sul pedone isolato", fen: "r1b2rk1/1pq1n1pp/p1nb1p2/3p4/8/1N1BBN2/PPP2PPP/R2QR1K1 w - - 2 14",
      question: "Il pedone nero in d5 è isolato: nessun pedone lo difende, devono farlo i pezzi. Come lo attacchi?",
      options: [
        { uci: "d1d2", text: "Dd2 — collego le torri", correct: false, why: "Dd2 è passiva e permette ...Ag4, che attacca il cavallo f3 senza inchiodatura: intanto il pedone isolato resta tranquillo e i pezzi neri si attivano." },
        { uci: "b3d4", text: "Cbd4 — blocco il pedone col cavallo", correct: false, why: "Cbd4 è giocabile, quasi pari, e blocca l'isolato; ma dopo lo scambio in d4 l'alfiere nero si attiva con ...Ag4: bloccare senza attaccare lascia al Nero più controgioco dei pezzi rispetto a c4." },
        { uci: "h2h3", text: "h3 — mossa d'attesa", correct: false, why: "h3 è giocabile, quasi pari, ma non tocca il pedone isolato e permette ...Ce5 con controgioco centrale: il bersaglio è d5, e c4 lo attacca subito invece di aspettare." },
        { uci: "c2c4", text: "c4 — attacco l'isolato alla base", correct: true, why: "Contro il pedone isolato la ricetta è blocca, attacca, scambia: c4 lo colpisce subito. Se prende dxc4, riprendi con l'alfiere e le diagonali si aprono per i tuoi alfieri; se tiene, i suoi pezzi restano passivi a difenderlo." }
      ] },
    { id: "coppia-alfieri", title: "Apri la posizione per gli alfieri", fen: "2r2rk1/pbqn1ppp/1p2pn2/6B1/3P4/2PB1N2/P3QPPP/2R2RK1 w - - 1 15",
      question: "Hai la coppia degli alfieri contro l'alfiere b7 e due cavalli. Il centro è ancora chiuso dai pedoni d4 ed e6 e la casa d5 è vuota: come prepari l'apertura senza regalare il pedone centrale?",
      options: [
        { uci: "d4d5", text: "d5 — spingo il pedone centrale", correct: false, why: "d5 viene catturato dall'alfiere b7, dal pedone e6 o dal cavallo f6, e non hai nessuna ricattura: perdi il pedone centrale senza aprire le diagonali. La rottura va preparata." },
        { uci: "g5f6", text: "Axf6 — scambio l'alfiere col cavallo", correct: false, why: "Axf6 Cxf6 (o gxf6) è giocabile ma rinunciataria: cedi metà della coppia degli alfieri, il tuo vantaggio strutturale, senza ottenere nulla in cambio. Con c4 invece prepari la rottura e gli alfieri restano entrambi." },
        { uci: "c3c4", text: "c4 — controllo d5 e preparo la rottura", correct: true, why: "La coppia degli alfieri vale di più a posizione aperta, ma d5 va preparata: c4 controlla d5 e sostiene la futura spinta d5, che aprirebbe il centro e le diagonali. Se il Nero cattura con Dxc4, riprendi Axc4 e resti con entrambi gli alfieri; se gioca ...b5, cxb5 apre la colonna c e la diagonale dell'alfiere d3." },
        { uci: "e2d2", text: "Dd2 — mossa d'attesa", correct: false, why: "Dd2 è passiva e permette ...Ce4 con tempo, attaccando donna e alfiere g5: aspettare lascia al Nero il tempo di consolidarsi e neutralizzare gli alfieri. La rottura va preparata subito con c4." }
      ] },
    { id: "re-attivo-finale", title: "Re attivo nel finale", fen: "5k2/pp3ppp/8/8/8/PP6/5PPP/2K5 w - - 0 1",
      question: "Finale di pedoni a materiale pari: il re è un pezzo da combattimento. Dove lo porti?",
      options: [
        { uci: "f2f4", text: "f4 — spingo sul lato di re", correct: false, why: "f4 perde un tempo nella corsa dei re e crea una debolezza in e4 e g4: il re nero arriva al centro per primo e attacca i tuoi pedoni." },
        { uci: "c1c2", text: "Rc2 — re verso il centro, pedoni fermi", correct: true, why: "Nel finale il re va al centro e verso i pedoni avversari, senza muovere i tuoi pedoni che creerebbero debolezze. Da c2 il re prosegue in c3-d4 e arriva prima del re nero: chi attiva il re per primo vince i finali di pedoni." },
        { uci: "g2g3", text: "g3 — creo spazio sul lato di re", correct: false, why: "g3 non attiva il re e indebolisce f3 e h3: la battaglia è al centro, dove stanno i re, e ogni spinta di pedone è un tempo perso." },
        { uci: "a3a4", text: "a4 — spingo sul lato di donna", correct: false, why: "a4 indebolisce b4 e lascia il re fuori gioco in c1: il re nero entra al centro indisturbato e i tuoi pedoni diventano bersagli." }
      ] },
    { id: "torre-dietro-passato", title: "Torre dietro il pedone passato", fen: "7k/5pp1/1r2p2p/1P6/8/7P/5PP1/4R1K1 w - - 0 1",
      question: "Hai un pedone passato in b5 bloccato dalla torre nera in b6, e la tua torre è lontana in e1. Qual è il suo posto giusto?",
      options: [
        { uci: "f2f4", text: "f4 — gioco attivo sul lato di re", correct: false, why: "f4 abbandona il pedone passato: la torre nera lo cattura in b5 e la tua carta vincente sparisce." },
        { uci: "e1e5", text: "Te5 — torre centrale attiva", correct: false, why: "Te5 è giocabile e attiva, ma difende il pedone solo di lato: la torre nera resta in b6 a bloccarlo e l'avanzata b6-b7 non è sostenuta. Dietro il pedone la torre lo sostiene a ogni passo." },
        { uci: "g1h2", text: "Rh2 — metto il re al sicuro", correct: false, why: "Rh2 perde un tempo e la torre nera cattura il pedone in b5: il re non era in pericolo, il pedone passato sì." },
        { uci: "e1b1", text: "Tb1 — dietro il pedone passato", correct: true, why: "Regola di Tarrasch: la torre va dietro il pedone passato. Da b1 lo difende, così la torre nera non può catturarlo senza perdere lo scambio, e quando si sposta il pedone avanza in b6-b7 sempre sostenuto." }
      ] },
    { id: "rottura-lato-re", title: "Rottura sul lato di re", fen: "r1bq1rk1/pppnnpbp/3p2p1/3Pp3/2P1P3/2N1B3/PP2BPPP/R2QNRK1 b - - 4 10",
      question: "Indiana di Re: il Bianco ha chiuso il centro e guadagna spazio sul lato di donna. Come crei controgioco sul lato di re?",
      options: [
        { uci: "f7f5", text: "f5 — rottura contro il centro e il lato di re", correct: true, why: "f5 è la rottura chiave dell'Indiana di Re: attacca il pedone e4, apre la colonna f alla torre e la diagonale all'alfiere g7. Senza questa rottura resti schiacciato sul lato di donna senza controgioco." },
        { uci: "c7c6", text: "c6 — attacco il pedone d5", correct: false, why: "c6 dxc6 Cxc6 Dd6 guadagna un tempo al Bianco e non crea controgioco: hai aperto il lato di donna, dove lui è più forte." },
        { uci: "g8h8", text: "Rh8 — mossa profilattica", correct: false, why: "Rh8 è giocabile e quasi pari: toglie il re dalla diagonale e f5 resta possibile anche dopo. Ma è un tempo speso senza creare controgioco, e il Bianco intanto guadagna spazio con Cd3 e c5: la rottura f5 va preparata, non rimandata all'infinito." },
        { uci: "d7f6", text: "Cf6 — torno col cavallo", correct: false, why: "Cf6 blocca l'alfiere g7 e soprattutto il pedone f7: hai chiuso da solo la rottura f5, l'unica fonte di controgioco." }
      ] },
    { id: "sviluppo-prima-attacco", title: "Sviluppo prima dell'attacco", fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
      question: "Partita Italiana, tocca al Nero. L'alfiere bianco punta su f7. Qual è la priorità?",
      options: [
        { uci: "d8f6", text: "Df6 — difendo f7 con la donna", correct: false, why: "Df6 sviluppa la donna troppo presto: Cc3 e Cd5 la cacciano con tempi e il Bianco si sviluppa gratis. La donna non è un pezzo da sviluppo in apertura." },
        { uci: "d7d6", text: "d6 — difendo e5 e aspetto", correct: false, why: "d6 è passiva: Cc3 e d4 guadagnano il centro e lo sviluppo gratis, e l'alfiere c8 resta chiuso. Cf6 è più attiva perché attacca subito e4 e prepara ...d5." },
        { uci: "g8f6", text: "Cf6 — sviluppo attaccando e4", correct: true, why: "Cf6 sviluppa un pezzo con minaccia: attacca il pedone e4, prepara l'arrocco e la rottura ...d5. Prima sviluppo e sicurezza del re, poi l'attacco: è la Difesa dei Due Cavalli." },
        { uci: "c6a5", text: "Ca5 — caccio l'alfiere c4", correct: false, why: "Ca5 perde tempi: Ce5 attacca f7 e dopo ...Cxc4 Cxc4 il Bianco ha il centro e lo sviluppo, tu un cavallo fuori gioco sul bordo." }
      ] },
    { id: "casa-debole", title: "Occupa la casa debole", fen: "r4rk1/1ppq1pp1/2np1n1p/p7/2P1p3/1PP1N1P1/PB1QPPKP/R4R2 w - - 0 15",
      question: "Nessun pedone nero controlla la casa d5: il pedone e4 guarda d3 e f3, il pedone d6 guarda c5 ed e5. Come la sfrutti?",
      options: [
        { uci: "b3b4", text: "b4 — attacco sul lato di donna", correct: false, why: "b4 Cg4 attacca il cavallo e3, e dopo c5 Cxe3 la tua struttura si indebolisce: hai aperto il gioco dalla parte sbagliata e la casa d5 resta vuota." },
        { uci: "e3d5", text: "Cd5 — cavallo nella casa debole", correct: true, why: "d5 è una casa debole classica: nessun pedone può cacciarne il cavallo, che da lì attacca f6, c7, b6 ed e7 e blocca il centro nero. Le case deboli vanno occupate dai cavalli prima che spariscano." },
        { uci: "a1b1", text: "Tab1 — preparo b4", correct: false, why: "Tab1 è giocabile ma lenta: il Nero gioca ...a4 e crea controgioco sul lato di donna mentre la casa d5 aspetta. Le case deboli si occupano subito." },
        { uci: "f2f4", text: "f4 — apro il lato di re", correct: false, why: "f4 exf3+ apre il re e indebolisce e3; ricatture legali exf3, Rxf3 o Txf3: hai creato una debolezza tua invece di sfruttare la sua in d5." }
      ] },
    { id: "alfiere-cattivo", title: "Rianima l'alfiere cattivo", fen: "rn3rk1/pp1b2pp/2p1pn2/3p1p1q/2PP4/NP3NP1/P1Q1PPBP/R4R1K b - - 4 13",
      question: "Stonewall olandese: il tuo alfiere d7 è chiuso dietro i pedoni c6, d5 ed e6. Come lo rendi utile?",
      options: [
        { uci: "c6c5", text: "c5 — apro la diagonale dell'alfiere", correct: false, why: "c5 dxc5 apre le diagonali agli alfieri bianchi e lascia il tuo ancora chiuso: hai aperto la posizione per l'avversario, non per te." },
        { uci: "h5e8", text: "De8 — torno con la donna", correct: false, why: "De8 è passiva e blocca proprio la casa di transito dell'alfiere: la donna deve restare attiva sul lato di re, è l'alfiere a dover cambiare diagonale." },
        { uci: "f6e4", text: "Ce4 — cavallo centrale", correct: false, why: "Ce4 è giocabile, ma il Bianco risponde Ce5 con un avamposto forte e il tuo alfiere resta sepolto dietro la catena: il problema strutturale non è risolto." },
        { uci: "d7e8", text: "Ae8 — alfiere verso g6 e h5", correct: true, why: "L'alfiere cattivo si cura cambiandogli diagonale: da e8 va in g6 o h5, fuori dalla catena pedonale, dove attacca e sostiene l'attacco sul lato di re. Un alfiere chiuso dietro i propri pedoni è un pedone in meno." }
      ] },
    { id: "profilassi", title: "Profilassi: impedisci il piano avversario", fen: "2r2rk1/1pqbbppp/p1nppn2/8/3NPP2/2N1B1Q1/PPP1B1PP/3R1RK1 w - - 9 13",
      question: "Siciliana: il cavallo nero in c6 vuole saltare in b4, attaccando a2, c2 e d3. Come lo impedisci mentre migliori la posizione?",
      options: [
        { uci: "a2a3", text: "a3 — tolgo la casa b4 al cavallo", correct: true, why: "Profilassi significa chiedersi cosa vuole fare l'avversario e impedirlo prima: a3 toglie la casa b4 al cavallo e prepara b4 per guadagnare spazio. Una mossa piccola che cancella un piano intero." },
        { uci: "d1d3", text: "Td3 — centralizzo la torre", correct: false, why: "Td3 è giocabile, ma ...Cb4 arriva lo stesso e attacca a2, c2 e proprio la torre in d3, costringendola a spostarsi: hai mosso un pezzo ignorando la minaccia avversaria, e a3 dovrai giocarla comunque." },
        { uci: "f4f5", text: "f5 — spingo subito sul lato di re", correct: false, why: "f5 è giocabile ma prematura: il Nero si sposta con ...Rh8, la spinta non crea minacce immediate e la casa b4 resta libera per il cavallo. Prima togli il controgioco avversario con a3, poi spingi." },
        { uci: "b2b4", text: "b4 — guadagno spazio sul lato di donna", correct: false, why: "b4 Cxb4 perde un pedone gratis: il cavallo che volevi tenere lontano cattura proprio il pedone che hai spinto." }
      ] },
    { id: "diagonale", title: "Apri la diagonale", fen: "r2q1rk1/bpp2pp1/p1npbn1p/4p3/4P3/2PP1N1P/PPBN1PP1/R1BQR1K1 b - - 3 11",
      question: "Il tuo alfiere in a7 già preme su f2 lungo la diagonale a7-g1, ma il centro è chiuso e i pezzi sono passivi. Quale rottura centrale libera la posizione?",
      options: [
        { uci: "d8e7", text: "De7 — collego le torri", correct: false, why: "De7 è giocabile ma lenta: il Bianco gioca Cf1 e d4 e consolida il centro, mentre tu resti passivo." },
        { uci: "b7b5", text: "b5 — guadagno spazio sul lato di donna", correct: false, why: "b5 non tocca il centro e lascia il Bianco libero di giocare d4 per primo: l'alfiere a7 resta senza sostegno centrale." },
        { uci: "d6d5", text: "d5 — rottura centrale", correct: true, why: "d5 fa tre cose insieme: attacca il pedone e4, dà sostegno centrale alla pressione dell'alfiere a7 su f2 e libera i tuoi pezzi. Se il Bianco prende exd5, riprendi con la donna al centro e la pressione su f2 diventa reale." },
        { uci: "c6d4", text: "Cd4 — cavallo centrale con minaccia", correct: false, why: "Cd4 cxd4 perde un pezzo per un pedone: anche se il pedone e5 e l'alfiere a7 difendono d4, le ricatture ...exd4 o ...Axd4 non bastano e il Bianco ha vinto un pezzo per un pedone." }
      ] },
    { id: "scambio-favorevole", title: "Scambio favorevole: prima del tempo avversario", fen: "rnbqk2r/ppp1bppp/4pn2/6B1/3PN3/8/PPP2PPP/R2QKBNR w KQkq - 1 6",
      question: "Francese: il cavallo bianco in e4 non è difeso e il tuo alfiere g5 è inchiodato sul cavallo f6. Qual è l'idea giusta?",
      options: [
        { uci: "g5h4", text: "Ah4 — conservo l'alfiere", correct: false, why: "Ah4 Cxe4 vince un pezzo intero: il cavallo e4 non era difeso e ritirando l'alfiere gli hai lasciato il tempo di catturarlo gratis." },
        { uci: "g1f3", text: "Cf3 — completo lo sviluppo", correct: false, why: "Cf3 Cxe4 perde lo stesso pezzo: sviluppare senza guardare le minacce è come non sviluppare affatto." },
        { uci: "d1d3", text: "Dd3 — difendo il cavallo", correct: false, why: "Dd3 difende e4, ma non attacca h7: il cavallo in e4 blocca la diagonale d3-h7. E non risolve il problema: dopo ...Cxe4 Dxe4 il Nero gioca ...Dxd4, vince il pedone d4 e resta in vantaggio. Difendere con la donna non basta: c'era lo scambio Axf6 prima del tempo avversario." },
        { uci: "g5f6", text: "Axf6 — scambio prima che mi cacci con tempo", correct: true, why: "Axf6 elimina il cavallo che attacca e4 prima che ...Cxe4 lo vinca con tempo. La ricattura naturale è ...Axf6 con l'alfiere e7 (non gxf6: la struttura pedonale resta intatta), ma il cavallo e4 è salvo e l'inchiodatura è sparita. Scambiare al momento giusto vale più che conservare la coppia degli alfieri a ogni costo." }
      ] }
  ];

  var themesIt = {
    advancedPawn: { name: "Pedone avanzato", text: "Un pedone vicino alla promozione crea minacce continue: spingilo o usalo come leva per aprire linee." },
    advantage: { name: "Vantaggio", text: "La mossa che porta a un vantaggio chiaro: materiale, attacco o finale vinto." },
    anastasiaMate: { name: "Matto di Anastasia", text: "Cavallo e torre chiudono il re sul bordo: il cavallo copre le case di fuga, la torre dà matto sulla colonna." },
    arabianMate: { name: "Matto arabo", text: "Torre e cavallo danno matto in angolo: il cavallo protegge la torre e copre la casa di fuga." },
    attackingF2F7: { name: "Attacco a f2/f7", text: "Il pedone f7 (o f2) è difeso solo dal re: è il bersaglio classico degli attacchi in apertura." },
    attraction: { name: "Attrazione", text: "Attiri un pezzo avversario su una casa sfavorevole, spesso con un sacrificio, per poi colpirlo." },
    backRankMate: { name: "Matto sull'ultima traversa", text: "Il re arroccato è intrappolato dai suoi pedoni: la torre o la donna danno matto sull'ultima traversa. Crea sempre una via di fuga con h3 o g3." },
    bishopEndgame: { name: "Finale di alfieri", text: "Finale con alfieri: conta il colore delle case dei pedoni e l'attività dell'alfiere." },
    bodenMate: { name: "Matto di Boden", text: "Due alfieri incrociati danno matto al re arroccato sul lato di donna, dopo un sacrificio che apre le diagonali." },
    capturingDefender: { name: "Rimozione del difensore", text: "Cattura o allontana il pezzo che difende il bersaglio: senza difensore, il bersaglio cade." },
    clearance: { name: "Liberazione di linea", text: "Sposti un pezzo che ostruisce la linea di un altro, spesso con sacrificio, per liberare l'attacco." },
    crushing: { name: "Schiacciante", text: "La mossa porta a un vantaggio decisivo e immediato: l'avversario non ha più difese." },
    defensiveMove: { name: "Mossa difensiva", text: "Non sempre si attacca: qui la mossa giusta è l'unica che para la minaccia avversaria." },
    deflection: { name: "Deviazione", text: "Costringi un difensore ad abbandonare il suo compito: se si sposta, il pezzo che difendeva cade." },
    discoveredAttack: { name: "Attacco scoperto", text: "Muovi un pezzo e scopri l'attacco di quello dietro: due minacce in una mossa sola." },
    doubleBishopMate: { name: "Matto dei due alfieri", text: "I due alfieri su diagonali incrociate chiudono ogni via di fuga al re." },
    doubleCheck: { name: "Scacco doppio", text: "Due pezzi danno scacco insieme: non si può parare né catturare, il re deve muoversi." },
    dovetailMate: { name: "Matto a coda di rondine", text: "La donna dà matto vicino al re, con le case di fuga bloccate dai suoi stessi pezzi." },
    endgame: { name: "Finale", text: "Posizione di finale: re attivo, pedoni passati e precisione contano più della tattica." },
    enPassant: { name: "Presa en passant", text: "La cattura speciale del pedone che ha appena avanzato di due case: si può fare solo subito." },
    exposedKing: { name: "Re esposto", text: "Il re avversario è senza copertura: scacchi e aperture di linee lo travolgono." },
    fork: { name: "Forchetta", text: "Un pezzo attacca due bersagli insieme: l'avversario può salvarne solo uno. Il cavallo è il re delle forchette." },
    hangingPiece: { name: "Pezzo in presa", text: "Un pezzo non difeso può essere catturato gratis: prima di muovere, controlla sempre cosa è in presa." },
    hookMate: { name: "Matto con l'uncino", text: "Torre, cavallo e pedone cooperano per il matto: il pedone protegge la torre e chiude la fuga." },
    interference: { name: "Interferenza", text: "Interponi un pezzo tra l'attaccante e il suo bersaglio, interrompendo la difesa o l'attacco avversario." },
    intermezzo: { name: "Mossa intermedia", text: "Prima di riprendere, inserisci uno scacco o una minaccia: cambi l'ordine delle mosse a tuo favore." },
    kingsideAttack: { name: "Attacco sul lato di re", text: "Attacco contro il re arroccato corto: apri linee con i pedoni e porta i pezzi pesanti." },
    knightEndgame: { name: "Finale di cavalli", text: "Finale con cavalli: conta la vicinanza ai pedoni, il cavallo è lento a cambiare lato." },
    long: { name: "Lungo", text: "Puzzle con soluzione lunga: calcola tutta la sequenza prima di muovere." },
    mate: { name: "Matto", text: "La sequenza porta a scacco matto forzato." },
    mateIn1: { name: "Matto in 1", text: "Trova il matto in una mossa: cerca scacchi che coprono ogni fuga." },
    mateIn2: { name: "Matto in 2", text: "Matto forzato in due mosse: spesso la prima è uno scacco o un sacrificio." },
    mateIn3: { name: "Matto in 3", text: "Matto forzato in tre mosse: calcola le difese avversarie una a una." },
    mateIn4: { name: "Matto in 4", text: "Matto forzato in quattro mosse: visualizza la posizione finale e risali indietro." },
    middlegame: { name: "Mediogioco", text: "Posizione di mediogioco: tattica e piani si intrecciano." },
    oneMove: { name: "Una mossa", text: "Puzzle da una sola mossa: riconoscimento immediato del motivo tattico." },
    opening: { name: "Apertura", text: "Trappola o tattica in apertura: punisci lo sviluppo sbagliato dell'avversario." },
    pawnEndgame: { name: "Finale di pedoni", text: "Finale di soli pedoni: opposizione, quadrato e pedoni passati decidono tutto." },
    pin: { name: "Inchiodatura", text: "Un pezzo non può muoversi perché dietro c'è un pezzo più importante: attaccalo di nuovo e cade." },
    promotion: { name: "Promozione", text: "Il pedone promuove, spesso con scacco o con sottopromozione a cavallo per dare forchetta." },
    queenEndgame: { name: "Finale di donne", text: "Finale con le donne: scacchi perpetui e pedoni passati sono le armi principali." },
    queenRookEndgame: { name: "Finale con donne e torri", text: "Finale con donne e/o torri in campo: attività dei pezzi pesanti e sicurezza del re decidono." },
    queensideAttack: { name: "Attacco sul lato di donna", text: "Attacco sul lato di donna: colonne aperte e pedoni deboli sono i bersagli." },
    quietMove: { name: "Mossa tranquilla", text: "La mossa vincente non è uno scacco né una cattura: crea una minaccia che non si può parare." },
    rookEndgame: { name: "Finale di torri", text: "Finale di torri: torre attiva dietro il pedone passato, Lucena e Philidor sono le posizioni chiave." },
    sacrifice: { name: "Sacrificio", text: "Cedi materiale per attacco, matto o recupero maggiore: calcola fino alla fine prima di sacrificare." },
    short: { name: "Breve", text: "Puzzle con soluzione breve: esattamente due mosse tue." },
    skewer: { name: "Infilata", text: "Come l'inchiodatura ma al contrario: il pezzo importante è davanti e deve spostarsi, scoprendo quello dietro." },
    smotheredMate: { name: "Matto affogato", text: "Il cavallo dà matto al re circondato dai suoi stessi pezzi, spesso dopo un sacrificio di donna in g8." },
    trappedPiece: { name: "Pezzo intrappolato", text: "Un pezzo avversario non ha più case di fuga: attaccalo e lo vinci." },
    veryLong: { name: "Molto lungo", text: "Puzzle molto lungo: serve calcolo profondo e pazienza." },
    xRayAttack: { name: "Attacco a raggi X", text: "Un pezzo attacca attraverso un altro pezzo: la minaccia si rivela quando quello davanti si sposta o viene catturato." },
    zugzwang: { name: "Zugzwang", text: "Chi deve muovere perde: ogni mossa peggiora la posizione. Tipico dei finali di pedoni." },
    master: { name: "Partita di maestro", text: "Posizione tratta da una partita di un maestro: cerca la mossa che ha deciso la partita vera." },
    masterVsMaster: { name: "Maestro contro maestro", text: "Posizione da una partita tra maestri: la soluzione è la mossa giocata in partita, spesso profonda." },
    discoveredCheck: { name: "Scacco scoperto", text: "Muovi un pezzo e scopri lo scacco di quello dietro: il re deve rispondere allo scacco e il pezzo mosso crea una seconda minaccia." },
    pillsburysMate: { name: "Matto di Pillsbury", text: "Torre e alfiere danno matto al re arroccato: la torre scaccia sull'ultima traversa, l'alfiere copre la casa di fuga." },
    operaMate: { name: "Matto dell'Opera", text: "Torre e alfiere come nella famosa partita dell'Opera di Morphy: l'alfiere copre la fuga, la torre dà matto sull'ultima traversa." },
    epauletteMate: { name: "Matto a spalline", text: "La donna dà matto davanti al re, con le case di fuga ai lati bloccate dai suoi stessi pezzi, come due spalline." },
    killBoxMate: { name: "Matto nella scatola", text: "Donna e torre rinchiudono il re in una scatola di case controllate e danno matto sul bordo." },
    blindSwineMate: { name: "Matto dei maiali ciechi", text: "Due torri raddoppiate sulla settima traversa travolgono il re: scacchi alternati e pedoni che cadono." },
    cornerMate: { name: "Matto in angolo", text: "Il re è intrappolato in angolo: un pezzo copre le fughe e l'altro dà il matto finale." },
    triangleMate: { name: "Matto a triangolo", text: "Donna e torre formano un triangolo intorno al re sul bordo, chiudendo ogni casa di fuga." },
    swallowstailMate: { name: "Matto a coda di rondine (diagonale)", text: "La donna dà matto vicino al re, con le fughe diagonali bloccate dai suoi stessi pezzi: come il matto a coda di rondine classico." },
    morphysMate: { name: "Matto di Morphy", text: "Alfiere e torre danno matto al re sul bordo: l'alfiere copre le fughe diagonali, la torre chiude la colonna." },
    collinearMove: { name: "Mossa collineare", text: "Un pezzo si muove lungo la stessa linea dell'attaccante avversario, restando sulla traiettoria per parare o contrattaccare." },
    vukovicMate: { name: "Matto di Vukovic", text: "Torre e cavallo danno matto al re sul bordo: il cavallo copre le case di fuga, la torre dà matto sulla traversa." },
    balestraMate: { name: "Matto della balestra", text: "Donna e alfiere sulla stessa diagonale danno matto al re in angolo: l'alfiere sostiene la donna da lontano." }
  };

  root.CC = root.CC || {};
  root.CC.content = { openings: openings, endgames: endgames, strategy: strategy, themesIt: themesIt };
  if (typeof module !== "undefined" && module.exports) module.exports = root.CC.content;
})(typeof window !== "undefined" ? window : globalThis);
