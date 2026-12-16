/* Scacchi Coach — biblioteca di studio offline (testi originali in italiano).
   Contratto: CC.study = { games, lessons }.
   games.notes è indicizzato per ply 1-based (semimossa appena giocata);
   games.quiz[].ply è l'indice 0-based in movesUci (posizione prima della mossa). */
(function (root) {
  "use strict";

  var study = {
    "games": [
      {
        "id": "opera",
        "title": "La partita dell'Opera",
        "white": "Paul Morphy",
        "black": "Duca di Brunswick e Conte Isouard",
        "year": 1858,
        "event": "Parigi (partita amichevole)",
        "result": "1-0",
        "intro": "Morphy gioca contro due avversari in consultazione, durante uno spettacolo all'Opera di Parigi. La lezione è eterna: sviluppo rapido, linee aperte e ogni pezzo che entra in gioco con una minaccia. Il Nero perde tempi e il re resta al centro: punizione inevitabile.",
        "movesUci": [
          "e2e4",
          "e7e5",
          "g1f3",
          "d7d6",
          "d2d4",
          "c8g4",
          "d4e5",
          "g4f3",
          "d1f3",
          "d6e5",
          "f1c4",
          "g8f6",
          "f3b3",
          "d8e7",
          "b1c3",
          "c7c6",
          "c1g5",
          "b7b5",
          "c3b5",
          "c6b5",
          "c4b5",
          "b8d7",
          "e1c1",
          "a8d8",
          "d1d7",
          "d8d7",
          "h1d1",
          "e7e6",
          "b5d7",
          "f6d7",
          "b3b8",
          "d7b8",
          "d1d8"
        ],
        "notes": {
          "5": "d4! Morphy apre il centro subito: chi è avanti nello sviluppo vuole linee aperte.",
          "9": "Dxf3: la donna rientra in gioco e il Nero ha solo indebolito la propria struttura.",
          "12": "Cf6 sviluppa, ma il re nero è ancora al centro e f7 è fragile.",
          "14": "De7 difende f7, però la donna resta passiva e blocca l'alfiere f8.",
          "18": "...b5? Il Nero cerca spazio ma crea bersagli: ora il cavallo può sacrificarsi in b5.",
          "19": "Cxb5! Sacrificio per aprire la diagonale e la colonna d contro il re al centro.",
          "21": "Axb5+ e il Nero deve interporre il cavallo: ogni pezzo bianco entra con tempo.",
          "23": "0-0-0! Arrocco lungo che porta la torre sulla colonna d aperta: sviluppo e attacco insieme.",
          "25": "Txd7! Morphy restituisce materiale per tenere l'iniziativa: conta chi attacca, non chi ha un pezzo in più.",
          "27": "Td1: la seconda torre prende il posto della prima sulla colonna decisiva.",
          "29": "Axd7+ elimina il difensore e prepara il colpo finale.",
          "31": "Db8+!! Sacrificio di donna: il cavallo è costretto a catturare e lascia libera la casa d8.",
          "33": "Td8# — il famoso matto dell'Opera: torre e alfiere, re intrappolato dai suoi stessi pezzi."
        },
        "quiz": [
          {
            "ply": 18,
            "question": "Il Nero ha appena spinto ...b5. Come punisce Morphy il re rimasto al centro?",
            "options": [
              {
                "uci": "c3b5",
                "label": "Cxb5",
                "why": "Sacrificio che apre linee verso il re nero: dopo ...cxb5 segue Axb5+ e le torri entrano sulla colonna d."
              },
              {
                "uci": "a2a4",
                "label": "a4",
                "why": "Spinta tranquilla, ma lascia al Nero il tempo di consolidarsi e magari arroccare."
              },
              {
                "uci": "g5f6",
                "label": "Axf6",
                "why": "Cambia un pezzo attivo e alleggerisce la pressione: il re nero respira."
              }
            ],
            "correctUci": "c3b5"
          },
          {
            "ply": 30,
            "question": "Tocca al Bianco: trova la mossa che forza il matto in due.",
            "options": [
              {
                "uci": "b3b8",
                "label": "Db8+",
                "why": "Sacrificio di donna: il cavallo deve catturare in b8 e la torre dà matto in d8, coperta dall'alfiere g5."
              },
              {
                "uci": "b3c4",
                "label": "Dc4",
                "why": "Mossa sensata ma lenta: il Nero può difendersi e il matto sfuma."
              },
              {
                "uci": "a2a4",
                "label": "a4",
                "why": "Non crea minacce: in attacco ogni tempo conta, qui si regala respiro al difensore."
              }
            ],
            "correctUci": "b3b8"
          }
        ]
      },
      {
        "id": "immortal",
        "title": "La partita immortale",
        "white": "Adolf Anderssen",
        "black": "Lionel Kieseritzky",
        "year": 1851,
        "event": "Londra (partita amichevole)",
        "result": "1-0",
        "intro": "Anderssen sacrifica torri, alfiere e donna per dare matto con i soli pezzi leggeri. È il manifesto del gioco romantico: il materiale conta poco se il re avversario non ha difensori. Oggi il motore trova difese migliori per il Nero, ma la bellezza resta intatta.",
        "movesUci": [
          "e2e4",
          "e7e5",
          "f2f4",
          "e5f4",
          "f1c4",
          "d8h4",
          "e1f1",
          "b7b5",
          "c4b5",
          "g8f6",
          "g1f3",
          "h4h6",
          "d2d3",
          "f6h5",
          "f3h4",
          "h6g5",
          "h4f5",
          "c7c6",
          "g2g4",
          "h5f6",
          "h1g1",
          "c6b5",
          "h2h4",
          "g5g6",
          "h4h5",
          "g6g5",
          "d1f3",
          "f6g8",
          "c1f4",
          "g5f6",
          "b1c3",
          "f8c5",
          "c3d5",
          "f6b2",
          "f4d6",
          "c5g1",
          "e4e5",
          "b2a1",
          "f1e2",
          "b8a6",
          "f5g7",
          "e8d8",
          "f3f6",
          "g8f6",
          "d6e7"
        ],
        "notes": {
          "3": "f4: il Gambetto di Re, un pedone per aprire la colonna f e attaccare subito.",
          "7": "Rf1: il re rinuncia all'arrocco ma resta relativamente coperto; Anderssen pensa solo ad attaccare.",
          "9": "Axb5: Anderssen recupera il pedone e tiene l'iniziativa, il Nero è indietro nello sviluppo.",
          "15": "Ch4 e poi Cf5: il cavallo punta alle case g7 ed e7, vicino al re nero.",
          "19": "g4! Anderssen scaccia il cavallo in h5 (la donna nera in g5 resta dov'è) e apre altre linee, senza curarsi dei pedoni.",
          "23": "h4-h5: i pedoni avanzano come arieti contro la donna nera.",
          "27": "Df3: la donna entra in gioco e minaccia Dxf4 e l'invasione sulle case chiare.",
          "33": "Cd5! Il cavallo si piazza al centro e minaccia Cc7 e Cf6; il Nero prende in b2, lontano dal re.",
          "35": "Ad6!! L'alfiere si offre: se il Nero cattura la torre in g1, le linee verso il suo re si aprono del tutto.",
          "37": "e5! Chiude la diagonale alla donna e minaccia Cf6; il Nero è senza difensori.",
          "39": "Re2: il re bianco cammina tranquillo mentre quello nero è nudo.",
          "41": "Cxg7+ e poi Df6+: i pezzi leggeri tessono la rete di matto.",
          "43": "Df6+!! Sacrificio di donna: il cavallo cattura e l'alfiere dà il matto finale.",
          "45": "Ae7# — matto con alfiere, cavallo e pedone: le torri e la donna sono state tutte sacrificate."
        },
        "quiz": [
          {
            "ply": 32,
            "question": "Il Nero minaccia di prendere materiale. Dove piazza Anderssen il cavallo per stringere la rete?",
            "options": [
              {
                "uci": "c3d5",
                "label": "Cd5",
                "why": "Al centro, con minacce su c7 e f6: il cavallo domina le case chiave vicino al re nero."
              },
              {
                "uci": "c3e2",
                "label": "Ce2",
                "why": "Il cavallo si ritira lontano dal re nero e l'attacco perde il suo pezzo più attivo."
              },
              {
                "uci": "a2a3",
                "label": "a3",
                "why": "Mossa lenta: in pieno attacco regalare un tempo permette al Nero di difendersi."
              }
            ],
            "correctUci": "c3d5"
          },
          {
            "ply": 42,
            "question": "Tocca al Bianco: trova il sacrificio che chiude la partita.",
            "options": [
              {
                "uci": "f3f6",
                "label": "Df6+",
                "why": "Sacrificio di donna: dopo ...Cxf6 l'alfiere dà matto in e7, sostenuto dal cavallo d5."
              },
              {
                "uci": "f3g3",
                "label": "Dg3",
                "why": "La donna si ritira e l'attacco si spegne: il Nero ha materiale in più."
              },
              {
                "uci": "e5e6",
                "label": "e6",
                "why": "Spinta interessante ma non forzante: il re nero trova case di fuga."
              }
            ],
            "correctUci": "f3f6"
          }
        ]
      },
      {
        "id": "evergreen",
        "title": "La partita sempreverde",
        "white": "Adolf Anderssen",
        "black": "Jean Dufresne",
        "year": 1852,
        "event": "Berlino",
        "result": "1-0",
        "intro": "Un altro capolavoro di Anderssen: gambetto Evans, sviluppo fulmineo e una combinazione finale con sacrifici a catena. Steinitz la chiamò \"sempreverde\" perché la sua bellezza non appassisce mai. Nota come ogni pezzo bianco partecipa all'attacco finale.",
        "movesUci": [
          "e2e4",
          "e7e5",
          "g1f3",
          "b8c6",
          "f1c4",
          "f8c5",
          "b2b4",
          "c5b4",
          "c2c3",
          "b4a5",
          "d2d4",
          "e5d4",
          "e1g1",
          "d4d3",
          "d1b3",
          "d8f6",
          "e4e5",
          "f6g6",
          "f1e1",
          "g8e7",
          "c1a3",
          "b7b5",
          "b3b5",
          "a8b8",
          "b5a4",
          "a5b6",
          "b1d2",
          "c8b7",
          "d2e4",
          "g6f5",
          "c4d3",
          "f5h5",
          "e4f6",
          "g7f6",
          "e5f6",
          "h8g8",
          "a1d1",
          "h5f3",
          "e1e7",
          "c6e7",
          "a4d7",
          "e8d7",
          "d3f5",
          "d7e8",
          "f5d7",
          "e8f8",
          "a3e7"
        ],
        "notes": {
          "7": "b4! Il Gambetto Evans: un pedone per guadagnare tempi e costruire il centro con c3 e d4.",
          "11": "d4! Il centro si apre mentre il Nero è ancora indietro nello sviluppo.",
          "13": "0-0: re al sicuro e torre pronta per la colonna e.",
          "15": "Db3 attacca f7 e b7 insieme: il Nero deve difendersi con precisione.",
          "17": "e5! La spinta centrale scaccia la donna f6 e apre la diagonale all'alfiere c1.",
          "21": "Aa3! L'alfiere impedisce l'arrocco nero controllando la diagonale a3-f8.",
          "25": "Da4: la donna resta attiva e il Nero non riesce a mettere il re al sicuro.",
          "29": "Ce4: il cavallo entra al centro e minaccia Cf6+ e Cd6.",
          "31": "Axd3 recupera il pedone con sviluppo: ora tutti i pezzi bianchi sono in gioco.",
          "33": "Cf6+!! Sacrificio di cavallo: apre la colonna e e la diagonale verso il re.",
          "37": "Tad1: anche l'ultima torre entra in gioco, sulla colonna d.",
          "39": "Txe7+! Sacrificio di torre per attirare il cavallo e aprire la strada alla donna.",
          "41": "Dxd7+!! Sacrificio di donna: il re è costretto a uscire allo scoperto.",
          "43": "Af5+ e Ad7+: gli alfieri scacciano il re da una casa all'altra.",
          "47": "Axe7# — matto finale dopo una cascata di sacrifici: sviluppo e coordinazione vincono sul materiale."
        },
        "quiz": [
          {
            "ply": 28,
            "question": "Il cavallo d2 cerca la casa centrale da cui minacciare Cf6+ e Cd6. Dove va?",
            "options": [
              {
                "uci": "d2e4",
                "label": "Ce4",
                "why": "Al centro, con minacce su f6 e d6: il cavallo entra nel cuore della posizione nera."
              },
              {
                "uci": "d2b1",
                "label": "Cb1",
                "why": "Il cavallo torna alla base e l'attacco perde il suo pezzo più attivo."
              },
              {
                "uci": "h2h3",
                "label": "h3",
                "why": "Spinta lenta: il Nero si consolida e il re resta coperto."
              }
            ],
            "correctUci": "d2e4"
          },
          {
            "ply": 40,
            "question": "La torre è stata sacrificata in e7. Come continua l'attacco in modo forzante?",
            "options": [
              {
                "uci": "a4d7",
                "label": "Dxd7+",
                "why": "Sacrificio di donna: il re deve catturare e gli alfieri lo inseguono fino al matto."
              },
              {
                "uci": "a4b5",
                "label": "Db5",
                "why": "La donna si sposta senza scacco: il Nero riorganizza la difesa."
              },
              {
                "uci": "a4c6",
                "label": "Dc6",
                "why": "Minaccia ma non forza: il re nero resta coperto dai suoi pezzi."
              }
            ],
            "correctUci": "a4d7"
          }
        ]
      },
      {
        "id": "capablanca",
        "title": "Capablanca resiste all'attacco Marshall",
        "white": "José Raúl Capablanca",
        "black": "Frank Marshall",
        "year": 1918,
        "event": "New York",
        "result": "1-0",
        "intro": "Marshall presenta il suo famoso sacrificio di pedone nella Spagnola, preparato per anni. Capablanca accetta tutto, difende con freddezza glaciale facendo camminare il re fino a c2, e alla fine il pedone in più e il pedone passato in b7 decidono. Lezione di difesa precisa.",
        "movesUci": [
          "e2e4",
          "e7e5",
          "g1f3",
          "b8c6",
          "f1b5",
          "a7a6",
          "b5a4",
          "g8f6",
          "e1g1",
          "f8e7",
          "f1e1",
          "b7b5",
          "a4b3",
          "e8g8",
          "c2c3",
          "d7d5",
          "e4d5",
          "f6d5",
          "f3e5",
          "c6e5",
          "e1e5",
          "d5f6",
          "e5e1",
          "e7d6",
          "h2h3",
          "f6g4",
          "d1f3",
          "d8h4",
          "d2d4",
          "g4f2",
          "e1e2",
          "c8g4",
          "h3g4",
          "d6h2",
          "g1f1",
          "h2g3",
          "e2f2",
          "h4h1",
          "f1e2",
          "g3f2",
          "c1d2",
          "f2h4",
          "f3h3",
          "a8e8",
          "e2d3",
          "h1f1",
          "d3c2",
          "h4f2",
          "h3f3",
          "f1g1",
          "b3d5",
          "c7c5",
          "d4c5",
          "f2c5",
          "b2b4",
          "c5d6",
          "a2a4",
          "a6a5",
          "a4b5",
          "a5b4",
          "a1a6",
          "b4c3",
          "b1c3",
          "d6b4",
          "b5b6",
          "b4c3",
          "d2c3",
          "h7h6",
          "b6b7",
          "e8e3",
          "d5f7"
        ],
        "notes": {
          "16": "...d5! Nasce l'attacco Marshall: un pedone sacrificato per aprire linee contro il re bianco.",
          "19": "Cxe5 accetta la sfida. Capablanca non ha paura di difendersi con materiale in più.",
          "22": "Cf6: il cavallo rientra e prepara ...Ad6 e ...Cg4 contro il re bianco.",
          "24": "...Ad6: l'alfiere punta su h2, il classico bersaglio dell'attacco Marshall.",
          "26": "...Cg4! Il cavallo entra e prepara ...Dh4 (con minaccia ...Dxh3) e ...Cxf2; la difesa deve essere esatta.",
          "28": "Dh4: la donna si unisce all'attacco, il Bianco è sotto pressione seria.",
          "30": "...Cxf2!! Sacrificio di cavallo: se il re cattura, seguono scacchi devastanti.",
          "31": "Te2! La difesa giusta: la torre copre la seconda traversa e risponde a ogni scacco.",
          "34": "Ah2+ e ...Ag3: gli alfieri neri entrano, ma Capablanca restituisce materiale al momento giusto.",
          "37": "Txf2: il Bianco rende parte del materiale per spegnere l'attacco.",
          "41": "Ad2! Finalmente si sviluppa l'ultimo pezzo: il segnale che l'attacco è finito.",
          "45": "Rd3 e poi Rc2: il re bianco cammina verso la sicurezza sul lato di donna.",
          "51": "Ad5: ora è il Bianco ad attaccare, con il pedone in più e pezzi attivi.",
          "59": "axb5 e Ta6: il pedone passato in b diventa il protagonista del finale.",
          "69": "b7! Il pedone a un passo dalla promozione decide la partita.",
          "71": "Axf7+: Marshall abbandona, il pedone b promuove e il materiale è schiacciante."
        },
        "quiz": [
          {
            "ply": 30,
            "question": "Marshall ha appena sacrificato il cavallo in f2. Come si difende Capablanca?",
            "options": [
              {
                "uci": "e1e2",
                "label": "Te2",
                "why": "La torre copre la seconda traversa e risponde agli scacchi: la difesa precisa che spegne l'attacco."
              },
              {
                "uci": "g1f1",
                "label": "Rf1",
                "why": "Il re si sposta ma il cavallo resta in f2 e l'attacco nero continua a pieno ritmo."
              },
              {
                "uci": "f3f2",
                "label": "Dxf2",
                "why": "La donna cattura ma non spegne l'attacco: seguono ...Dxf2+, ...Ah2+ o ...Axh3, con il re bianco esposto. Te2 invece copre la seconda traversa."
              }
            ],
            "correctUci": "e1e2"
          },
          {
            "ply": 40,
            "question": "L'attacco nero si sta spegnendo. Quale mossa tranquilla segna la svolta?",
            "options": [
              {
                "uci": "c1d2",
                "label": "Ad2",
                "why": "Sviluppa l'ultimo pezzo rimasto indietro: ora il Bianco è coordinato e resta in vantaggio materiale."
              },
              {
                "uci": "f3h3",
                "label": "Dh3",
                "why": "La donna si sposta ma l'alfiere c1 resta fuori gioco e il Nero mantiene iniziativa."
              },
              {
                "uci": "g2g3",
                "label": "g3",
                "why": "Indebolisce le case chiare intorno al re senza risolvere il problema dello sviluppo."
              }
            ],
            "correctUci": "c1d2"
          }
        ]
      },
      {
        "id": "reti",
        "title": "Il matto di Réti",
        "white": "Richard Réti",
        "black": "Savielly Tartakower",
        "year": 1910,
        "event": "Vienna",
        "result": "1-0",
        "intro": "Undici mosse e uno dei matti più famosi della storia. Tartakower afferra un cavallo che sembra gratis, ma il re nero è al centro, la colonna d è aperta e Réti sacrifica la donna per un matto con scacco doppio. Lezione: mai prendere materiale con il re esposto.",
        "movesUci": [
          "e2e4",
          "c7c6",
          "d2d4",
          "d7d5",
          "b1c3",
          "d5e4",
          "c3e4",
          "g8f6",
          "d1d3",
          "e7e5",
          "d4e5",
          "d8a5",
          "c1d2",
          "a5e5",
          "e1c1",
          "f6e4",
          "d3d8",
          "e8d8",
          "d2g5",
          "d8c7",
          "g5d8"
        ],
        "notes": {
          "9": "Dd3: Réti sviluppa la donna e la tiene pronta a entrare in gioco.",
          "10": "...e5: il Nero controbatte al centro, ma il suo re resta in mezzo alla scacchiera.",
          "11": "dxe5 apre la colonna d: la torre bianca, dopo l'arrocco lungo, punterà dritto al re nero.",
          "12": "...Da5+ scacco e attacco al pedone: il Nero recupera materiale ma perde tempi.",
          "13": "Ad2! Para lo scacco sviluppando e attaccando la donna nera: guadagno di tempo.",
          "15": "0-0-0! Arrocco lungo: re al sicuro e torre in d1, sulla colonna aperta verso il re nero.",
          "16": "...Cxe4?? Il cavallo sembra gratis, ma è l'errore fatale: la colonna d e le diagonali si aprono.",
          "17": "Dd8+!! Sacrificio di donna: il re è costretto a catturare in d8, sulla colonna della torre.",
          "19": "Ag5+ scacco doppio: alfiere e torre danno scacco insieme. In partita il re va in c7; anche Re8 è legale, ma segue Td8#.",
          "21": "Ad8# — l'alfiere torna in d8, protetto dalla torre: matto in undici mosse."
        },
        "quiz": [
          {
            "ply": 14,
            "question": "Il Nero ha recuperato il pedone in e5. Come mette Réti la torre sulla colonna decisiva?",
            "options": [
              {
                "uci": "e1c1",
                "label": "O-O-O",
                "why": "Arrocco lungo: re al sicuro e torre in d1, pronta a colpire il re nero rimasto al centro."
              },
              {
                "uci": "d3e2",
                "label": "De2",
                "why": "La donna si sposta ma la torre resta fuori gioco e il Nero si consolida."
              },
              {
                "uci": "c2c3",
                "label": "c3",
                "why": "Mossa lenta: il Nero completa lo sviluppo e il re bianco resta al centro."
              }
            ],
            "correctUci": "e1c1"
          },
          {
            "ply": 16,
            "question": "Il Nero ha appena preso il cavallo in e4. Trova il sacrificio che forza il matto.",
            "options": [
              {
                "uci": "d3d8",
                "label": "Dd8+",
                "why": "Sacrificio di donna: dopo Rxd8 segue Ag5+ scacco doppio e Ad8#."
              },
              {
                "uci": "d1e1",
                "label": "Te1",
                "why": "Attacca il cavallo in e4, non la donna in e5 che è schermata dal cavallo stesso; ma lascia scappare il matto e il Nero salva il cavallo."
              },
              {
                "uci": "d3e4",
                "label": "Dxe4",
                "why": "Non recupera nulla: segue ...Dxe4 e hai dato la donna per il cavallo, restando con la donna in meno. Il pezzo andava sacrificato in modo diverso: Dd8+!!"
              }
            ],
            "correctUci": "d3d8"
          }
        ]
      },
      {
        "id": "fischer",
        "title": "La partita del secolo",
        "white": "Donald Byrne",
        "black": "Robert James Fischer",
        "year": 1956,
        "event": "New York (Rosenwald Memorial)",
        "result": "0-1",
        "intro": "A tredici anni Fischer sacrifica la donna contro uno dei più forti giocatori americani e vince con una serie di scacchi scoperti che raccolgono pezzo dopo pezzo. Una partita di precisione quasi inumana: ogni mossa nera crea una minaccia nuova.",
        "movesUci": [
          "g1f3",
          "g8f6",
          "c2c4",
          "g7g6",
          "b1c3",
          "f8g7",
          "d2d4",
          "e8g8",
          "c1f4",
          "d7d5",
          "d1b3",
          "d5c4",
          "b3c4",
          "c7c6",
          "e2e4",
          "b8d7",
          "a1d1",
          "d7b6",
          "c4c5",
          "c8g4",
          "f4g5",
          "b6a4",
          "c5a3",
          "a4c3",
          "b2c3",
          "f6e4",
          "g5e7",
          "d8b6",
          "f1c4",
          "e4c3",
          "e7c5",
          "f8e8",
          "e1f1",
          "g4e6",
          "c5b6",
          "e6c4",
          "f1g1",
          "c3e2",
          "g1f1",
          "e2d4",
          "f1g1",
          "d4e2",
          "g1f1",
          "e2c3",
          "f1g1",
          "a7b6",
          "a3b4",
          "a8a4",
          "b4b6",
          "c3d1",
          "h2h3",
          "a4a2",
          "g1h2",
          "d1f2",
          "h1e1",
          "e8e1",
          "b6d8",
          "g7f8",
          "f3e1",
          "c4d5",
          "e1f3",
          "f2e4",
          "d8b8",
          "b7b5",
          "h3h4",
          "h7h5",
          "f3e5",
          "g8g7",
          "h2g1",
          "f8c5",
          "g1f1",
          "e4g3",
          "f1e1",
          "c5b4",
          "e1d1",
          "d5b3",
          "d1c1",
          "g3e2",
          "c1b1",
          "e2c3",
          "b1c1",
          "a2c2"
        ],
        "notes": {
          "11": "Db3 attacca d5 e b7: il Bianco gioca in modo naturale, senza sospettare nulla.",
          "16": "...Cbd7 e ...Cb6: i cavalli neri manovrano verso le case deboli del Bianco.",
          "22": "...Ca4! Il cavallo si offre: se Cxa4, segue ...Cxe4 con doppio attacco. Byrne rifiuta ma perde il pedone e4.",
          "26": "...Cxe4: il Nero vince un pedone e il re bianco è ancora al centro.",
          "28": "...Db6: la donna entra in gioco e punta su b2 e f2.",
          "30": "...Cxc3: un altro pedone cade e la struttura bianca si sbriciola.",
          "32": "...Tfe8+ scacco sulla colonna e: il re bianco non può arroccare.",
          "34": "...Ae6!! La mossa immortale: la donna in b6 resta in presa, ma catturarla apre una valanga di scacchi.",
          "35": "Axb6: Byrne cattura la donna, quasi obbligato, e inizia la sequenza forzata.",
          "36": "...Axc4+ scacco diretto dell'alfiere sulla diagonale c4-f1: il re non può arroccare via.",
          "38": "...Ce2+ e ...Cxd4+: il cavallo raccoglie pezzi a ogni scacco.",
          "46": "...axb6: il Nero ha recuperato alfiere e pedoni; per la donna ha due torri, due alfieri, un cavallo e iniziativa totale.",
          "52": "...Txa2: le torri nere invadono la seconda traversa.",
          "60": "...Ad5: gli alfieri dominano le diagonali e il re bianco non ha rifugio.",
          "70": "...Ac5+ e ...Cg3+: la rete si stringe intorno al re bianco.",
          "76": "...Ab3+: l'alfiere copre le case di fuga e prepara il matto finale.",
          "82": "...Tc2# — matto con torre, alfiere e cavallo: la donna bianca in b8 guarda da lontano."
        },
        "quiz": [
          {
            "ply": 21,
            "question": "Tocca al Nero tredicenne: quale mossa sorprendente crea problemi immediati?",
            "options": [
              {
                "uci": "b6a4",
                "label": "Ca4",
                "why": "Il cavallo si offre: se Cxa4 segue Cxe4 con doppio attacco su donna e alfiere; rifiutando, cade il pedone e4."
              },
              {
                "uci": "b6c4",
                "label": "Cc4",
                "why": "Il cavallo entra in c4 senza difensori: la donna bianca in c5 lo cattura con Dxc4 e il Nero perde un pezzo gratis. Ca4 invece crea problemi veri."
              },
              {
                "uci": "g4f3",
                "label": "Axf3",
                "why": "Cambia l'alfiere attivo e alleggerisce la pressione sul centro bianco."
              }
            ],
            "correctUci": "b6a4"
          },
          {
            "ply": 33,
            "question": "La donna nera in b6 è attaccata dall'alfiere c5. Cosa gioca Fischer invece di salvarla?",
            "options": [
              {
                "uci": "g4e6",
                "label": "Ae6",
                "why": "Lascia la donna in presa: dopo Axb6 seguono scacchi scoperti che raccolgono torre, alfieri e pedoni."
              },
              {
                "uci": "b6c7",
                "label": "Dc7",
                "why": "Salva la donna ma perde l'iniziativa: il Bianco consolida e resta in partita."
              },
              {
                "uci": "b6b2",
                "label": "Db2",
                "why": "Non è intrappolata da Tb1 — avrebbe Dxb1+ e altre fughe — ma la donna bianca in a3 la cattura subito con Dxb2, senza ricattura: perdi la donna."
              }
            ],
            "correctUci": "g4e6"
          }
        ]
      },
      {
        "id": "tal",
        "title": "Il sacrificio intuitivo di Tal",
        "white": "Mikhail Botvinnik",
        "black": "Mikhail Tal",
        "year": 1960,
        "event": "Mosca (match mondiale, gara 6)",
        "result": "0-1",
        "intro": "Nella sesta partita del match mondiale Tal sacrifica un cavallo \"a sensazione\": il motore moderno non lo approva del tutto, ma la posizione diventa un inferno pratico per Botvinnik, in zeitnot. È la lezione più famosa sul sacrificio intuitivo: creare problemi concreti vale quanto la verità oggettiva.",
        "movesUci": [
          "c2c4",
          "g8f6",
          "g1f3",
          "g7g6",
          "g2g3",
          "f8g7",
          "f1g2",
          "e8g8",
          "d2d4",
          "d7d6",
          "b1c3",
          "b8d7",
          "e1g1",
          "e7e5",
          "e2e4",
          "c7c6",
          "h2h3",
          "d8b6",
          "d4d5",
          "c6d5",
          "c4d5",
          "d7c5",
          "f3e1",
          "c8d7",
          "e1d3",
          "c5d3",
          "d1d3",
          "f8c8",
          "a1b1",
          "f6h5",
          "c1e3",
          "b6b4",
          "d3e2",
          "c8c4",
          "f1c1",
          "a8c8",
          "g1h2",
          "f7f5",
          "e4f5",
          "d7f5",
          "b1a1",
          "h5f4",
          "g3f4",
          "e5f4",
          "e3d2",
          "b4b2",
          "a1b1",
          "f4f3",
          "b1b2",
          "f3e2",
          "b2b3",
          "c4d4",
          "d2e1",
          "g7e5",
          "h2g1",
          "e5f4",
          "c3e2",
          "c8c1",
          "e2d4",
          "c1e1",
          "g2f1",
          "f5e4",
          "d4e2",
          "f4e5",
          "f2f4",
          "e5f6",
          "b3b7",
          "e4d5",
          "b7c7",
          "d5a2",
          "c7a7",
          "a2c4",
          "a7a8",
          "g8f7",
          "a8a7",
          "f7e6",
          "a7a3",
          "d6d5",
          "g1f2",
          "f6h4",
          "f2g2",
          "e6d6",
          "e2g3",
          "h4g3",
          "f1c4",
          "d5c4",
          "g2g3",
          "d6d5",
          "a3a7",
          "c4c3",
          "a7c7",
          "d5d4"
        ],
        "notes": {
          "14": "...e5: il cuore dell'Indiana di Re, il Nero prepara la rottura ...f5.",
          "19": "d5 chiude il centro: ora la battaglia si sposta sui lati.",
          "30": "...Ch5: il cavallo punta alla casa f4, vicino al re bianco.",
          "34": "...Tc4! La torre si piazza attiva e preme sui pedoni bianchi.",
          "38": "...f5! La rottura tematica: si aprono linee verso il re bianco.",
          "41": "Ta1: Botvinnik minaccia di intrappolare il cavallo h5 con g4. Tal risponde da Tal.",
          "42": "...Cf4!! Il sacrificio intuitivo: il cavallo si offre, prenderlo distrugge la copertura del re.",
          "44": "gxf4 exf4: il pedone f nero diventa un mostro e le case scure crollano.",
          "46": "...Dxb2! Tal prende materiale tenendo l'iniziativa: ogni mossa bianca è un problema nuovo.",
          "48": "...f3! Il pedone avanza e attacca donna e alfiere insieme.",
          "50": "Txb2 fxe2: le donne spariscono, ma i pezzi neri restano attivissimi.",
          "54": "...Ae5+ e ...Af4: gli alfieri dominano le diagonali scure.",
          "58": "...Txc1 e ...Txe1+: semplificazione alle condizioni del Nero.",
          "67": "Txb7: Botvinnik raccoglie pedoni, ma Tal ha il pedone passato e il re attivo.",
          "78": "...d5! Il centro nero avanza e il pedone c diventa decisivo.",
          "90": "...c3: il pedone passato avanza e il Bianco non ha controgioco.",
          "92": "...Rd4: Botvinnik abbandona, il pedone c promuove o costa la torre."
        },
        "quiz": [
          {
            "ply": 47,
            "question": "Dopo il sacrificio, Tal continua a creare minacce. Quale spinta mette in crisi donna e alfiere bianchi?",
            "options": [
              {
                "uci": "f4f3",
                "label": "f3",
                "why": "Il pedone avanza attaccando donna e alfiere: dopo Txb2 segue fxe2 e il Nero resta con pezzi attivissimi."
              },
              {
                "uci": "b2a3",
                "label": "Da3",
                "why": "La donna si ritira e il Bianco può consolidarsi con il pezzo in più."
              },
              {
                "uci": "b2c3",
                "label": "Dxc3",
                "why": "La donna resta esposta e il Bianco guadagna tempi attaccandola."
              }
            ],
            "correctUci": "f4f3"
          },
          {
            "ply": 53,
            "question": "Le donne sono sparite e il Nero è in vantaggio pratico. Quale scacco tiene l'iniziativa?",
            "options": [
              {
                "uci": "g7e5",
                "label": "Ae5+",
                "why": "Scacco che attiva l'alfiere sulle case scure e costringe il re bianco a esporsi ancora."
              },
              {
                "uci": "f5e6",
                "label": "Ae6",
                "why": "Mossa tranquilla che lascia al Bianco il tempo di riorganizzarsi."
              },
              {
                "uci": "c8d8",
                "label": "Td8",
                "why": "La torre si ritira e la pressione sul re bianco svanisce."
              }
            ],
            "correctUci": "g7e5"
          }
        ]
      },
      {
        "id": "kasparov",
        "title": "L'immortale di Kasparov",
        "white": "Garry Kasparov",
        "black": "Veselin Topalov",
        "year": 1999,
        "event": "Wijk aan Zee",
        "result": "1-0",
        "intro": "Kasparov sacrifica entrambe le torri e insegue il re nero da a7 fino a d1, attraverso tutta la scacchiera. Considerata una delle più grandi partite moderne: calcolo profondo, coraggio e una sequenza di scacchi quasi forzata per venti mosse.",
        "movesUci": [
          "e2e4",
          "d7d6",
          "d2d4",
          "g8f6",
          "b1c3",
          "g7g6",
          "c1e3",
          "f8g7",
          "d1d2",
          "c7c6",
          "f2f3",
          "b7b5",
          "g1e2",
          "b8d7",
          "e3h6",
          "g7h6",
          "d2h6",
          "c8b7",
          "a2a3",
          "e7e5",
          "e1c1",
          "d8e7",
          "c1b1",
          "a7a6",
          "e2c1",
          "e8c8",
          "c1b3",
          "e5d4",
          "d1d4",
          "c6c5",
          "d4d1",
          "d7b6",
          "g2g3",
          "c8b8",
          "b3a5",
          "b7a8",
          "f1h3",
          "d6d5",
          "h6f4",
          "b8a7",
          "h1e1",
          "d5d4",
          "c3d5",
          "b6d5",
          "e4d5",
          "e7d6",
          "d1d4",
          "c5d4",
          "e1e7",
          "a7b6",
          "f4d4",
          "b6a5",
          "b2b4",
          "a5a4",
          "d4c3",
          "d6d5",
          "e7a7",
          "a8b7",
          "a7b7",
          "d5c4",
          "c3f6",
          "a4a3",
          "f6a6",
          "a3b4",
          "c2c3",
          "b4c3",
          "a6a1",
          "c3d2",
          "a1b2",
          "d2d1",
          "h3f1",
          "d8d2",
          "b7d7",
          "d2d7",
          "f1c4",
          "b5c4",
          "b2h8",
          "d7d3",
          "h8a8",
          "c4c3",
          "a8a4",
          "d1e1",
          "f3f4",
          "f7f5",
          "b1c1",
          "d3d2",
          "a4a7"
        ],
        "notes": {
          "15": "Ah6! Kasparov offre l'alfiere a quello in fianchetto: dopo ...Axh6 il difensore delle case scure lascia la diagonale a1-h8 e le case scure intorno al re nero restano deboli.",
          "21": "0-0-0: entrambi arroccano lungo, la battaglia sarà sul lato di donna.",
          "27": "Cb3 e Ca5: il cavallo punta a b7 e c6, vicino al re nero.",
          "36": "Aa8: Topalov ritira l'alfiere in angolo, sulla diagonale a8-h1. Resta in gioco, ma lontano dal centro dell'azione: alla prossima Kasparov giocherà Ah3, mettendo il proprio alfiere sulla diagonale c8-h3.",
          "38": "...d5: Topalov controbatte al centro, la posizione esplode.",
          "42": "...d4: il pedone avanza e apre linee, ma anche la strada alle torri bianche.",
          "43": "Cd5! Il cavallo salta su una casa coperta da quattro pezzi per aprire la colonna e.",
          "47": "Txd4!! Il primo sacrificio di torre: Topalov accetta e il re resta senza copertura.",
          "49": "Te7+!! La seconda torre si offre: catturarla con la donna porta a matto, il re deve fuggire.",
          "51": "Dxd4+ Rxa5: il re nero cattura il cavallo e inizia la sua marcia attraverso la scacchiera.",
          "53": "b4+ Ra4: i pedoni bianchi spingono il re nero sempre più lontano dai suoi pezzi.",
          "55": "Dc3! Minaccia matto e costringe il Nero a restituire la donna in d5.",
          "57": "Ta7 e Txb7: Kasparov restituisce anche la seconda torre per tenere gli scacchi.",
          "61": "Dxf6: la donna raccoglie materiale mentre il re nero è intrappolato in campo bianco.",
          "65": "c3+ Rxc3: il re nero arriva fino in c3, circondato dai pedoni avversari.",
          "71": "Af1!! La mossa silenziosa decisiva: l'alfiere copre le fughe e non può essere catturato.",
          "73": "Td7! L'ultima torre si sacrifica e inchioda la torre nera al re.",
          "77": "Dxh8: cade anche la torre h8, il materiale torna a Kasparov con gli interessi.",
          "87": "Da7: Topalov abbandona, il pedone c cade e la donna domina tutto."
        },
        "quiz": [
          {
            "ply": 46,
            "question": "La posizione è esplosiva e il re nero è in a7. Quale sacrificio apre la caccia al re?",
            "options": [
              {
                "uci": "d1d4",
                "label": "Txd4",
                "why": "Sacrificio di torre: dopo cxd4 segue Te7+ e il re nero viene trascinato allo scoperto."
              },
              {
                "uci": "b2b4",
                "label": "b4",
                "why": "Spinta naturale ma lenta: il Nero si consolida e chiude le linee."
              },
              {
                "uci": "f4d4",
                "label": "Dxd4",
                "why": "La donna cattura ma viene scambiata e l'attacco si spegne."
              }
            ],
            "correctUci": "d1d4"
          },
          {
            "ply": 70,
            "question": "Il re nero è arrivato in d1. Quale mossa silenziosa è l'unica che mantiene la vittoria?",
            "options": [
              {
                "uci": "h3f1",
                "label": "Af1",
                "why": "L'alfiere copre le case di fuga e non può essere preso gratis: ...Dxf1 è legale, ma dopo Db3+ il re nero resta intrappolato in mezzo alla scacchiera, con la donna tagliata fuori in f1, e l'attacco bianco resta decisivo. In partita Topalov rifiutò la cattura e Kasparov continuò con Td7."
              },
              {
                "uci": "b2c1",
                "label": "Dc1+",
                "why": "Scacco frettoloso: il re cattura la donna e il Bianco resta senza attacco."
              },
              {
                "uci": "f3f4",
                "label": "f4",
                "why": "Mossa lenta: il Nero si riorganizza con la torre e il pedone c."
              }
            ],
            "correctUci": "h3f1"
          }
        ]
      }
    ],
    "lessons": [
      {
        "id": "opposizione-quadrato",
        "title": "Opposizione e regola del quadrato",
        "category": "Finali",
        "intro": "Nei finali di pedoni il re è un pezzo da combattimento. Due idee decidono quasi tutto: l'opposizione (chi deve muovere cede il passo) e il quadrato (contare se il re raggiunge il pedone passato senza calcolarlo mossa per mossa).",
        "sections": [
          {
            "heading": "L'opposizione",
            "text": "Quando i re sono uno di fronte all'altro con una casa in mezzo, chi deve muovere è in svantaggio: deve spostarsi e lasciare passare l'avversario. Prendere l'opposizione davanti al proprio pedone è spesso la chiave per promuoverlo.",
            "fen": "8/8/8/4k3/8/4K3/4P3/8 w - - 0 1"
          },
          {
            "heading": "Il quadrato del pedone",
            "text": "Disegna il quadrato che ha per lato la distanza del pedone dalla promozione: se il re avversario entra nel quadrato, raggiunge il pedone; se resta fuori, il pedone promuove da solo. Qui con h3 il quadrato è h3-h8-c8-c3: b3 è fuori, ma il re entra in c3/c4. Con h4 il quadrato si restringe a h4-h8-d8-d4 e il re in b3 resta fuori.",
            "fen": "8/8/8/8/8/1k6/7P/K7 w - - 0 1"
          },
          {
            "heading": "Re davanti al pedone",
            "text": "Un re davanti al proprio pedone, con l'opposizione, vince quasi sempre: il re avversario viene spinto indietro e il pedone avanza alle sue spalle. Re dietro al pedone, invece, spesso è solo patta.",
            "fen": "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "8/8/8/8/8/1k6/7P/K7 w - - 0 1",
          "question": "Il pedone h è lontano dal re nero. Quale spinta lo fa promuovere da solo?",
          "options": [
            {
              "uci": "h2h4",
              "label": "h4",
              "why": "Doppio passo: il quadrato si restringe a h4-h8-d8-d4 e il re in b3 resta fuori, non lo raggiunge mai."
            },
            {
              "uci": "h2h3",
              "label": "h3",
              "why": "Un passo solo: il quadrato è h3-h8-c8-c3, b3 è fuori ma il re entra in c3/c4 e cattura il pedone."
            },
            {
              "uci": "a1b1",
              "label": "Rb1",
              "why": "Perdi un tempo decisivo: il re nero entra nel quadrato (c3/c4) e ferma il pedone."
            }
          ],
          "correctUci": "h2h4",
          "why": "h4! Con il doppio passo il quadrato si restringe (h4-h8-d8-d4) e il re nero in b3 ne resta fuori: il pedone promuove senza aiuto."
        }
      },
      {
        "id": "lucena-philidor",
        "title": "Lucena e Philidor: le due posizioni chiave",
        "category": "Finali",
        "intro": "Nei finali di torre con un pedone in più, quasi tutto si riduce a due posizioni modello: Lucena (chi attacca vince costruendo un ponte) e Philidor (chi difende patta tenendo la torre sulla sesta traversa). Conoscerle a memoria salva mezzo punto a partita.",
        "sections": [
          {
            "heading": "La posizione di Lucena",
            "text": "Re davanti al pedone in settima, torre che lo sostiene: il difensore dà scacchi da dietro, ma l'attaccante costruisce un \"ponte\" con la torre sulla quarta traversa e si ripara dagli scacchi. È la posizione vincente modello.",
            "fen": "3K4/3P4/8/8/8/8/k2r4/2R5 w - - 0 1"
          },
          {
            "heading": "La difesa di Philidor",
            "text": "Chi difende tiene la torre sulla sesta traversa (la terza dal suo punto di vista), impedendo al re avversario di avanzare. Solo quando il pedone arriva in sesta la torre scende dietro e dà scacchi da lontano.",
            "fen": "8/8/3r4/8/3PK3/8/8/3R3k b - - 0 1"
          },
          {
            "heading": "Il ponte",
            "text": "Il ponte di Lucena: la torre si piazza sulla quarta traversa, il re esce da dietro il pedone e si ripara dietro la torre dagli scacchi laterali. Poi il pedone promuove.",
            "fen": "8/3P4/3K4/8/2R5/8/5r2/6k1 w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "3K4/3P4/8/8/8/8/k2r4/2R5 w - - 0 1",
          "question": "Posizione di Lucena: il pedone è in d7 e la torre nera dà scacchi. Quale mossa prepara il ponte senza sacrificare la torre?",
          "options": [
            {
              "uci": "c1c4",
              "label": "Tc4",
              "why": "La torre va sulla quarta traversa: da lì farà da ponte, riparando il re dagli scacchi quando uscirà. È il metodo modello da imparare, senza sacrificare la torre."
            },
            {
              "uci": "c1a1",
              "label": "Ta1+",
              "why": "Sacrifica la torre per niente: il re nero la cattura in a1 e resta donna contro torre, molto più lunga del ponte. La tecnica di Lucena tiene la torre e la usa da scudo."
            },
            {
              "uci": "c1d1",
              "label": "Td1",
              "why": "Regala la torre: la torre nera la cattura in d1 e anche promuovendo resta donna contro torre. Col ponte in c4 invece promuovi tenendo la torre."
            }
          ],
          "correctUci": "c1c4",
          "why": "Tc4! È il ponte di Lucena: re in c7, poi Rb6 contro gli scacchi laterali e torre che si interpone in b4 (Tb4) sulla colonna b. Il pedone promuove tenendo la torre: è il metodo modello da imparare."
        }
      },
      {
        "id": "torre-dietro-passato",
        "title": "La torre dietro il pedone passato",
        "category": "Finali",
        "intro": "Regola d'oro di Tarrasch: la torre va dietro il pedone passato, proprio o avversario. Dietro il proprio lo spinge senza doverlo difendere a ogni passo; dietro quello avversario lo attacca man mano che avanza (davanti, invece, lo blocca ma resta inchiodata).",
        "sections": [
          {
            "heading": "Dietro il proprio passato",
            "text": "La torre dietro il pedone lo sostiene lungo tutta la colonna: ogni passo avanti aumenta il raggio d'azione della torre invece di ridurlo.",
            "fen": "8/8/8/8/8/1P6/8/1R2K2k w - - 0 1"
          },
          {
            "heading": "Davanti al passato avversario: blocco",
            "text": "Qui la torre in b1 sta DAVANTI al pedone nero in b2 (nella sua direzione di marcia): lo blocca, ma resta inchiodata a guardarlo. Dietro (sulla colonna dal lato opposto) lo attaccherebbe senza bloccarsi.",
            "fen": "8/8/8/8/8/8/1p6/1R2K2k w - - 0 1"
          },
          {
            "heading": "Davanti è un errore",
            "text": "La torre davanti al proprio pedone lo blocca e deve spostarsi per farlo avanzare, perdendo tempi e spesso restando intrappolata.",
            "fen": "8/8/8/8/1R6/1P6/8/4K2k w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "8/8/8/8/1k6/p7/5K2/7R w - - 0 1",
          "question": "Il pedone nero a3 è passato e sostenuto dal re, ma il Bianco può vincere, non solo pattare. Qual è la mossa vincente?",
          "options": [
            {
              "uci": "h1a1",
              "label": "Ta1",
              "why": "Ta1 blocca il pedone sulla casa di promozione e tiene la patta, ma non vince: il re nero resta vicino a difenderlo e la torre resta inchiodata a guardarlo."
            },
            {
              "uci": "h1b1",
              "label": "Tb1+",
              "why": "Tb1+! Lo scacco allontana il re dal pedone: 1...Ra4 2.Tb3 a2 3.Re2 a1=D 4.Ta3+ Rb4 5.Txa1 e la torre cattura la donna appena promossa. Se invece il re si allontana dal pedone, questo resta indifeso e cade."
            },
            {
              "uci": "h1h3",
              "label": "Th3",
              "why": "Di lato attacca il pedone, ma il re nero lo difende e la torre resta inchiodata a guardarlo: al massimo patta."
            },
            {
              "uci": "f2e2",
              "label": "Re2",
              "why": "Perdi un tempo: il pedone arriva in a2 e la torre deve tornare indietro in fretta."
            }
          ],
          "correctUci": "h1b1",
          "why": "Tb1+! Non bloccare passivamente il pedone: lo scacco costringe il re nero ad allontanarsi dal suo pedone. Dopo 1...Ra4 2.Tb3 a2 3.Re2 a1=D 4.Ta3+ Rb4 5.Txa1 il Bianco resta con torre contro re e vince; se il re si allontana, il pedone indifeso cade."
        }
      },
      {
        "id": "coppia-alfieri",
        "title": "La coppia degli alfieri",
        "category": "Strategia",
        "intro": "Due alfieri che si completano controllano le case di entrambi i colori e diventano fortissimi nelle posizioni aperte e nei finali. Per sfruttarli servono diagonali aperte: rompi il centro e non chiudere la posizione con i pedoni.",
        "sections": [
          {
            "heading": "Diagonali aperte",
            "text": "La coppia degli alfieri vuole linee aperte: ogni pedone centrale che si muove o si cambia aumenta il loro raggio d'azione.",
            "fen": "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1"
          },
          {
            "heading": "Contro i cavalli",
            "text": "I cavalli vogliono case stabili e posizioni chiuse; gli alfieri vogliono spazio. Se hai la coppia, apri il gioco; se hai i cavalli, chiudilo e cerca avamposti.",
            "fen": "r2q1rk1/pp2bppp/2n1pn2/8/3P4/2N1PN2/PP3PPP/R1BQKB1R w KQ - 0 1"
          },
          {
            "heading": "Nel finale",
            "text": "Nel finale la coppia degli alfieri domina da lontano: controlla entrambe le ali e il re avversario non trova case sicure.",
            "fen": "4k3/pp3ppp/8/8/8/8/PP3PPP/2B1KB2 w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1",
          "question": "Hai i due alfieri pronti a entrare in gioco. Quale mossa apre loro le diagonali?",
          "options": [
            {
              "uci": "d2d4",
              "label": "d4",
              "why": "Rottura centrale: apre le diagonali agli alfieri e sfida subito il centro nero."
            },
            {
              "uci": "a2a3",
              "label": "a3",
              "why": "Mossa lenta che non apre nulla: il Nero consolida il centro e i cavalli restano comodi."
            },
            {
              "uci": "b1c3",
              "label": "Cc3",
              "why": "Sviluppo normale, ma non apre il gioco: i cavalli neri restano comodi."
            }
          ],
          "correctUci": "d2d4",
          "why": "d4! Con la coppia degli alfieri si apre il centro: ogni linea aperta aumenta il loro valore."
        }
      },
      {
        "id": "avamposto",
        "title": "L'avamposto del cavallo",
        "category": "Strategia",
        "intro": "Un cavallo su una casa avanzata, sostenuto da un pedone e non attaccabile da pedoni avversari, è un avamposto: domina il campo, non può essere scacciato e costringe l'avversario a difendersi intorno a lui. Cercalo soprattutto in d5, e5, d6, e6.",
        "sections": [
          {
            "heading": "Casa sostenuta",
            "text": "L'avamposto è forte se un pedone lo sostiene: catturarlo costa un pezzo e lascia un pedone passato o una colonna aperta.",
            "fen": "2r1k3/pp3ppp/2p5/8/3P4/5N2/PP3PPP/4K2R w K - 0 1"
          },
          {
            "heading": "Niente pedoni che scacciano",
            "text": "La casa è un vero avamposto solo se nessun pedone avversario può attaccarla: controlla sempre le spinte ...c6, ...f6, ...e6 prima di piazzare il cavallo.",
            "fen": "r2q1rk1/pp2bppp/2n1pn2/3p4/3P4/2N1PN2/PP3PPP/R1BQKB1R w KQ - 0 1"
          },
          {
            "heading": "Il cavallo in d6",
            "text": "Un cavallo in sesta traversa vale spesso più di una torre, ma solo se è sostenuto e non scacciabile: qui in d6 non è difeso da pedoni e la donna nera lo attacca lungo la colonna d, quindi va sostenuto prima di vantarlo.",
            "fen": "r2q1rk1/pp3ppp/2nNpn2/8/3P4/4PN2/PP3PPP/R1BQKB1R w KQ - 0 1"
          }
        ],
        "exercise": {
          "fen": "r3k3/pp2bppp/2p5/8/3P4/5N2/PP3PPP/3RK3 w - - 0 1",
          "question": "Il cavallo f3 cerca una casa stabile. Dove diventa un avamposto?",
          "options": [
            {
              "uci": "f3e5",
              "label": "Ce5",
              "why": "In e5, sostenuto dal pedone d4, attacca c6 e f7 e domina il centro; ma non è eterno: ...f6 lo scaccia, quindi sfruttalo finché dura."
            },
            {
              "uci": "f3d2",
              "label": "Cd2",
              "why": "Il cavallo torna indietro e smette di premere sulla posizione nera."
            },
            {
              "uci": "f3g5",
              "label": "Cg5",
              "why": "Salta avanti senza sostegno: viene scacciato da ...h6 e perde tempi."
            }
          ],
          "correctUci": "f3e5",
          "why": "Ce5! Sostenuto dal pedone d4, attacca c6 e f7; attenzione però: ...f6 lo scaccia, non è un avamposto eterno."
        }
      },
      {
        "id": "case-deboli",
        "title": "Case deboli e il cavallo in d5",
        "category": "Strategia",
        "intro": "Una casa debole è una casa che nessun pedone avversario può più difendere. Occuparla con un cavallo crea una spina nel fianco permanente: l'avversario deve difendere intorno a essa per tutta la partita.",
        "sections": [
          {
            "heading": "Come nasce una casa debole",
            "text": "Ogni spinta di pedone lascia case indifese alle sue spalle. Se il Nero spinge ...c5 e ...e5, la casa d5 diventa debole per sempre.",
            "fen": "r1bqk2r/pp3ppp/2np1n2/2p1p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 1"
          },
          {
            "heading": "Occuparla con il cavallo",
            "text": "Il cavallo è il pezzo ideale per la casa debole: da lì attacca in tutte le direzioni e non può essere scacciato dai pedoni.",
            "fen": "r2q1rk1/pp2bppp/2n1pn2/3Np3/4P3/5N2/PPPP1PPP/R1BQKB1R w KQ - 0 1"
          },
          {
            "heading": "Sfruttarla con le torri",
            "text": "Intorno alla casa debole si accumulano pezzi: torri sulla colonna, donna che punta, e l'avversario crolla sotto la pressione.",
            "fen": "2r1k3/pp3ppp/2n5/3Np3/4P3/8/PP3PPP/3RK3 w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "r1bqkb1r/ppp2ppp/2np1n2/8/2PP4/2N2N2/PP3PPP/R1BQKB1R w KQkq - 0 1",
          "question": "La casa d5 non è più difesa da pedoni neri. Come la occupi?",
          "options": [
            {
              "uci": "c3d5",
              "label": "Cd5",
              "why": "Il cavallo si piazza sulla casa debole, sostenuto dal pedone c4: da lì domina la posizione."
            },
            {
              "uci": "g2g4",
              "label": "g4",
              "why": "Perde un pedone: l'alfiere c8 cattura in g4 lungo la diagonale aperta e nessuno lo difende. Intanto la casa d5 resta vuota."
            },
            {
              "uci": "b2b4",
              "label": "b4",
              "why": "Perde un pedone: il cavallo c6 cattura in b4 senza difensori e la casa debole d5 resta non sfruttata."
            }
          ],
          "correctUci": "c3d5",
          "why": "Cd5! Il cavallo occupa la casa debole sostenuto da c4: il Nero dovrà difendersi intorno a lui."
        }
      },
      {
        "id": "attacco-minoranza",
        "title": "L'attacco di minoranza",
        "category": "Strategia",
        "intro": "Nella struttura Carlsbad (pedoni bianchi c3-d4 contro c6-d5) il Bianco attacca sul lato di donna con b4-b5, anche se lì ha meno pedoni: lo scopo è creare una debolezza permanente, un pedone arretrato o isolato in c6 o d5.",
        "sections": [
          {
            "heading": "La struttura Carlsbad",
            "text": "Pedoni c3 e d4 contro c6 e d5: il piano bianco è b4-b5 per aprire la colonna b e indebolire c6.",
            "fen": "2r1k3/pp3ppp/2p1p3/3p4/3P4/2P1P3/PP3PPP/2R1K3 w - - 0 1"
          },
          {
            "heading": "La rottura b5",
            "text": "Qui il pedone bianco è già in b5 e tocca al Bianco. Se bxc6, non resta un pedone nero arretrato in c6: non c'è un pedone nero in b7 a riprendere, quindi riprende la torre con ...Txc6. Il bersaglio diventa allora la torre nera costretta in c6, da premere insieme al pedone a7 e al pedone d5 (sostenuto da e6). Se invece il Nero avesse preso cxb5, si aprirebbe la colonna c contro d5.",
            "fen": "2r1k3/p4ppp/2p1p3/1P1p4/3P4/2P1P3/P4PPP/2R1K3 w - - 0 1"
          },
          {
            "heading": "Pressione sulla debolezza",
            "text": "Creata la debolezza, le torri raddoppiano sulla colonna b o c e il Nero resta passivo a difenderla: è il classico vantaggio posizionale duraturo.",
            "fen": "1r2k3/p4ppp/2p1p3/3p4/3P4/2P1P3/P4PPP/1R2K3 w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "2r1k3/pp3ppp/2p1p3/3p4/3P4/2P1P3/PP3PPP/2R1K3 w - - 0 1",
          "question": "Struttura Carlsbad: qual è la spinta dell'attacco di minoranza?",
          "options": [
            {
              "uci": "b2b4",
              "label": "b4",
              "why": "Prepara b5: la rottura che crea la debolezza in c6 o apre la colonna c contro d5."
            },
            {
              "uci": "a2a4",
              "label": "a4",
              "why": "Spinta senza seguito: non prepara nessuna rottura e indebolisce b4."
            },
            {
              "uci": "c1b1",
              "label": "Tb1",
              "why": "La torre si sposta ma senza la spinta b4-b5 non c'è nessun bersaglio da attaccare."
            }
          ],
          "correctUci": "b2b4",
          "why": "b4! È l'inizio dell'attacco di minoranza: segue b5 e il Nero resta con una debolezza permanente."
        }
      },
      {
        "id": "pedone-isolato",
        "title": "Il pedone isolato: bloccarlo e attaccarlo",
        "category": "Strategia",
        "intro": "Il pedone isolato (classico: il d5 nero o il d4 bianco) dà spazio e pezzi attivi, ma è debole nel finale. Contro di lui: blocca la casa davanti con un cavallo, cambia i pezzi e attaccalo con le torri.",
        "sections": [
          {
            "heading": "Forza e debolezza",
            "text": "Il pedone isolato sostiene gli avamposti e apre linee ai pezzi, ma non può essere difeso da altri pedoni: nel finale diventa un bersaglio.",
            "fen": "2r1k3/pp3ppp/8/3p4/8/5N2/PP3PPP/4K2R w K - 0 1"
          },
          {
            "heading": "Il blocco",
            "text": "La casa davanti al pedone isolato è un avamposto perfetto: un cavallo lì lo blocca, non può essere scacciato dal pedone e domina il centro.",
            "fen": "2r1k3/pp3ppp/8/3p4/3N4/8/PP3PPP/4K2R b K - 0 1"
          },
          {
            "heading": "Cambiare i pezzi",
            "text": "Chi gioca contro il pedone isolato vuole cambi: meno pezzi ci sono, meno conta l'attività e più conta la debolezza del pedone.",
            "fen": "4k3/pp3ppp/8/3p4/8/8/PP3PPP/4K2R w K - 0 1"
          }
        ],
        "exercise": {
          "fen": "2r1k3/pp2nppp/8/3p4/8/4PN2/PP3PPP/3RK3 w - - 0 1",
          "question": "Il pedone d5 è isolato e il materiale è pari. Dove piazza il cavallo per bloccarlo?",
          "options": [
            {
              "uci": "f3d4",
              "label": "Cd4",
              "why": "Davanti al pedone: lo blocca senza concedere controgioco, occupa un avamposto centrale e non può essere scacciato dal pedone."
            },
            {
              "uci": "f3e5",
              "label": "Ce5",
              "why": "Il cavallo salta avanti ma non blocca d5: ...d4 però costa un pedone (Txd4), quindi il Nero non si libera gratis; resta il controgioco ...Tc1+ da calcolare."
            },
            {
              "uci": "e1f1",
              "label": "Rf1",
              "why": "Mossa lenta e non blocca d5: ...d4 non libera gratis il Nero, perché Txd4 gli costa il pedone (con controgioco ...Tc1+), ma hai ceduto l'iniziativa senza mettere il blocco."
            }
          ],
          "correctUci": "f3d4",
          "why": "Cd4! Blocco classico davanti al pedone isolato: cavallo stabile, pedone fermo e debole, e niente controgioco tipo ...Tc1+ come dopo ...d4 Txd4."
        }
      },
      {
        "id": "re-in-centro",
        "title": "Il re in centro nel finale",
        "category": "Finali",
        "intro": "Appena le donne spariscono, il re smette di essere un bersaglio e diventa un pezzo d'attacco. Centralizzarlo subito è spesso la mossa più importante del finale: un re attivo vale quanto un pedone.",
        "sections": [
          {
            "heading": "Dal rifugio alla battaglia",
            "text": "In apertura il re si nasconde, nel finale combatte: la prima cosa da fare senza donne in campo è portarlo verso il centro.",
            "fen": "8/pp3ppp/8/8/8/8/PP3PPP/4K2k w - - 0 1"
          },
          {
            "heading": "Re attivo contro pedoni",
            "text": "Un re centralizzato attacca i pedoni avversari, sostiene i propri e arriva prima sulle ali: nei finali di pedoni decide la partita.",
            "fen": "8/pp3ppp/4k3/8/4K3/8/PP3PPP/8 w - - 0 1"
          },
          {
            "heading": "Non restare in angolo",
            "text": "Un re rimasto in g1 mentre quello avversario è in e5 gioca con un pezzo in meno: ogni tempo perso a centralizzare si paga.",
            "fen": "8/pp3ppp/8/4k3/8/8/PP3PPP/6K1 w - - 0 1"
          }
        ],
        "exercise": {
          "fen": "4k3/pp3ppp/8/8/8/8/PP3PPP/4K3 w - - 0 1",
          "question": "Finale di pedoni: qual è la prima mossa del re bianco?",
          "options": [
            {
              "uci": "e1e2",
              "label": "Re2",
              "why": "Verso il centro: da e2 il re raggiunge entrambe le ali e sostiene i pedoni."
            },
            {
              "uci": "e1f1",
              "label": "Rf1",
              "why": "Resta sul lato di re, lontano dall'azione: il Nero centralizza per primo."
            },
            {
              "uci": "e1d1",
              "label": "Rd1",
              "why": "Si allontana dal centro e lascia l'iniziativa al re avversario."
            }
          ],
          "correctUci": "e1e2",
          "why": "Re2! Nel finale il re va in centro subito: è un pezzo da combattimento, non da nascondere."
        }
      },
      {
        "id": "sacrificio-qualita",
        "title": "Il sacrificio di qualità",
        "category": "Attacco",
        "intro": "Dare una torre per un pezzo leggero sembra perdere materiale, ma a volte compra cose più preziose: distruggere il difensore chiave, rovinare la struttura pedonale e il riparo del re, ottenere case deboli da attaccare. Il classico è ...Txc3 nella Siciliana. Non è un vantaggio forzato: è compenso pratico, da calcolare caso per caso.",
        "sections": [
          {
            "heading": "Distruggere il difensore",
            "text": "Posizione schematica tipo Dragone, materiale pari: il cavallo c3 difende il pedone e4 e copre il riparo del re bianco in b1. Con ...Txc3 la torre arriva davvero in c3 (colonna c libera) ed elimina il cavallo; la ricattura quasi obbligata è bxc3.",
            "fen": "2rq1rk1/pp1bppb1/3p1np1/4n2p/3NP2P/1BN1BP2/PPP1Q1P1/1K1R3R b - - 0 1"
          },
          {
            "heading": "Compenso posizionale",
            "text": "Dopo ...Txc3 bxc3 il Nero è sotto di qualità (torre per cavallo), ma i pedoni bianchi a2, c2 e c3 sono deboli, la colonna b è aperta verso il re in b1 e la donna nera arriva in a5 attaccando a2 e c3, col cavallo e5 pronto a saltare in c4. Compenso pratico, non matto: se il Bianco consolida, resta con la qualità in più.",
            "fen": "3q1rk1/pp1bppb1/3p1np1/4n2p/3NP2P/1BP1BP2/P1P1Q1P1/1K1R3R b - - 0 2"
          },
          {
            "heading": "Quando non farlo",
            "text": "Stesso materiale, ma re bianco arroccato corto in g1, lontano dal lato di donna: qui ...Txc3 bxc3 rovina pedoni che non proteggono nessun re e non crea un attacco. Senza un bersaglio concreto (re, difensore chiave, debolezza permanente) hai solo perso la qualità.",
            "fen": "2rq1rk1/pp1bppb1/3p1np1/4n2p/3NP2P/1BN1BP2/PPP1Q1P1/R2R2K1 b - - 0 1"
          }
        ],
        "exercise": {
          "fen": "2rq1rk1/pp1bppb1/3p1np1/4n2p/3NP2P/1BN1BP2/PPP1Q1P1/1K1R3R b - - 0 1",
          "question": "Tocca al Nero nella Siciliana, materiale pari: quale sacrificio di qualità rovina struttura e riparo del re bianco in b1?",
          "options": [
            {
              "uci": "c8c3",
              "label": "Txc3",
              "why": "Sacrificio di qualità classico: dopo bxc3 il Bianco ha pedoni deboli in a2, c2 e c3, la colonna b aperta verso il re in b1 e il difensore di e4 eliminato. Compenso pratico da calcolare, non vantaggio forzato: se il Bianco consolida resta con la qualità in più."
            },
            {
              "uci": "a7a6",
              "label": "a6",
              "why": "Mossa lenta: cavallo c3 e riparo b2 restano intatti e il Bianco migliora la posizione, per esempio con g4. Nessuna debolezza creata."
            },
            {
              "uci": "g8h8",
              "label": "Rh8",
              "why": "Non crea nessuna minaccia sul lato di donna: il cavallo c3 continua a difendere e4 e il re bianco resta al riparo. Il momento del sacrificio passa."
            }
          ],
          "correctUci": "c8c3",
          "why": "...Txc3! Il sacrificio di qualità siciliano: difensore eliminato, struttura rovinata e colonna b aperta verso il re. Compenso pratico, da verificare col calcolo: non è vincente per forza."
        }
      },
      {
        "id": "profilassi",
        "title": "La profilassi: pensare per l'avversario",
        "category": "Difesa",
        "intro": "La profilassi è chiedersi, prima di ogni mossa: \"cosa vuole fare l'avversario?\" e impedirglielo in anticipo. Una piccola mossa come a3 o h3, giocata al momento giusto, può togliere all'avversario il suo piano migliore.",
        "sections": [
          {
            "heading": "La domanda giusta",
            "text": "Prima di muovere, guarda la posizione dal lato avversario: qual è la sua minaccia, la sua rottura, la casa che vuole occupare?",
            "fen": "r1bq1rk1/pp3ppp/2n2n2/8/3P4/3BPN2/PP3PPP/R1BQ1RK1 w - - 0 1"
          },
          {
            "heading": "Togliere la casa",
            "text": "Spesso basta un pedone: a3 toglie b4 al cavallo, h3 toglie g4 all'alfiere. Costano un tempo ma risparmiano problemi per tutta la partita.",
            "fen": "r1bq1rk1/pp3ppp/2n2n2/8/8/2N1PN2/PP3PPP/R1BQKB1R w KQ - 0 1"
          },
          {
            "heading": "Non esagerare",
            "text": "Profilassi non vuol dire giocare solo mosse di pedone: ogni a3 e h3 è un tempo e crea debolezze. Si gioca quando la minaccia avversaria è reale e concreta.",
            "fen": "r2q1rk1/pp2bppp/2n1pn2/8/3P4/2N1PN2/PP3PPP/R1BQKB1R w KQ - 0 1"
          }
        ],
        "exercise": {
          "fen": "r1bq1rk1/pp1p1ppp/2n1pn2/8/3P4/3BPN2/PP3PPP/R1BQ1RK1 w - - 0 1",
          "question": "Il cavallo nero c6 vuole saltare in b4 attaccando l'alfiere d3. Come lo impedisci?",
          "options": [
            {
              "uci": "a2a3",
              "label": "a3",
              "why": "Profilassi pura: toglie la casa b4 al cavallo prima che la minaccia si realizzi."
            },
            {
              "uci": "b2b4",
              "label": "b4",
              "why": "Perde un pedone: il cavallo c6 cattura proprio in b4, la casa che volevi togliergli, e attacca anche l'alfiere d3. La profilassi era a3, prima che il cavallo arrivasse."
            },
            {
              "uci": "d1e2",
              "label": "De2",
              "why": "La donna si sposta ma il cavallo arriva in b4 lo stesso e guadagna tempi sull'alfiere."
            }
          ],
          "correctUci": "a2a3",
          "why": "a3! Togli la casa b4 al cavallo in anticipo: è la profilassi, impedire il piano avversario prima che parta."
        }
      },
      {
        "id": "sviluppo-centro",
        "title": "Sviluppo e centro: le regole dell'apertura",
        "category": "Aperture idee",
        "intro": "Tre regole valgono più di qualsiasi memorizzazione: occupa il centro con i pedoni, sviluppa i cavalli prima degli alfieri, arrocca presto e collega le torri. Chi le segue arriva al mediogioco con pezzi attivi e re sicuro.",
        "sections": [
          {
            "heading": "Il centro prima di tutto",
            "text": "Pedoni in e4 e d4 (o e5 e d5) controllano le case centrali e danno spazio ai pezzi. Ogni mossa di apertura dovrebbe servire il centro o lo sviluppo.",
            "fen": "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1"
          },
          {
            "heading": "Cavalli prima degli alfieri",
            "text": "I cavalli hanno case naturali (f3, c3, f6, c6), gli alfieri aspettano di vedere la struttura pedonale. E non muovere lo stesso pezzo due volte senza motivo.",
            "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1"
          },
          {
            "heading": "Arrocca e collega le torri",
            "text": "Re al sicuro e torri collegate: solo dopo si attacca. La maggior parte delle partite perse in apertura nasce da un re rimasto al centro.",
            "fen": "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1"
          }
        ],
        "exercise": {
          "fen": "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1",
          "question": "Dopo 1.e4 e5, qual è lo sviluppo più sano?",
          "options": [
            {
              "uci": "g1f3",
              "label": "Cf3",
              "why": "Cavallo in f3: sviluppa, attacca il pedone e5 e prepara l'arrocco. La mossa più naturale."
            },
            {
              "uci": "d1h5",
              "label": "Dh5",
              "why": "La donna esce troppo presto: viene scacciata da ...Cf6 e ...g6 perdendo tempi."
            },
            {
              "uci": "f2f4",
              "label": "f4",
              "why": "Il gambetto di re è giocabile ma rischioso: indebolisce il re prima di aver sviluppato."
            }
          ],
          "correctUci": "g1f3",
          "why": "Cf3! Sviluppo naturale: cavallo in gioco, attacco a e5 e arrocco in arrivo."
        }
      }
    ]
  };

  root.CC = root.CC || {};
  root.CC.study = study;
  if (typeof module !== "undefined" && module.exports) module.exports = study;
})(typeof window !== "undefined" ? window : globalThis);
