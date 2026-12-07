// api/game.js
const rooms = global.rooms || (global.rooms = {});

const DEFAULT_CHARACTERS = [
  "Papá Noel", "Lionel Messi", "El Chavo del 8", "Homero Simpson",
  "Gokú", "Darth Vader", "Harry Potter", "Shrek", "Diego Maradona",
  "Batman", "El Grinch", "Mafalda", "Charly García", "Spider-Man",
  "La Abuela", "Un Rey Mago", "Frida Kahlo", "Bob Esponja"
];

export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();

  const { room } = req.query;
  const code = (room || "").toUpperCase();

  if (req.method === "GET") {
    if (!code || !rooms[code]) {
      return res.status(404).json({ error: "Sala no encontrada" });
    }
    return res.status(200).json(rooms[code]);
  }

  if (req.method === "POST") {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { action } = body;

    if (action === "CREATE_ROOM") {
      rooms[code] = {
        mode: body.mode || "desvirtuada", // 'desvirtuada' | 'char_free' | 'char_prompt' | 'number_forehead'
        status: "lobby",
        round: 0,
        hostId: null,
        players: {},
        playersOrder: [],
        chains: {},          // Juego 1: Dibuja y Desvirtúa
        charSubmissions: {}, // Juego 2 y 3: { pid: { creatorName, prompt, image } }
        assignedChars: {},   // Juego 3: { pid: "Messi" }
        revealIndex: 0,
        revealStep: 0,
        revealAnswerShown: false,
        numberSubmissions: {}, // Juego 4: { creatorId: "42" }
        numberAssignments: {}, // Juego 4: { holderId: "42" }
        updatedAt: Date.now()
      };
      return res.status(200).json(rooms[code]);
    }

    if (action === "SYNC_FROM_TV" && body.state) {
      rooms[code] = { ...body.state, updatedAt: Date.now() };
      return res.status(200).json(rooms[code]);
    }

    if (!rooms[code]) {
      return res.status(404).json({ error: "Sala no encontrada" });
    }

    const game = rooms[code];

    if (action === "JOIN") {
      const { playerId, name } = body;
      game.players[playerId] = { name };
      if (!game.playersOrder.includes(playerId)) {
        game.playersOrder.push(playerId);
      }
      // El primer jugador conectado se convierte en el Control Remoto VIP
      if (!game.hostId || !game.players[game.hostId]) {
        game.hostId = playerId;
      }
    }

    if (action === "SET_MODE") {
      game.mode = body.mode;
    }

    if (action === "START_GAME") {
      game.mode = body.mode || game.mode;
      game.revealIndex = 0;
      game.revealStep = 0;
      game.revealAnswerShown = false;

      if (game.mode === "desvirtuada") {
        const prompts = body.prompts || [];
        const shuffled = [...prompts].sort(() => Math.random() - 0.5);
        game.chains = {};
        game.playersOrder.forEach((pid, idx) => {
          const promptObj = shuffled[idx % shuffled.length];
          game.chains[pid] = {
            0: { type: "text", authorName: "Consigna Inicial", content: promptObj.text }
          };
        });
        game.round = 1;
        game.status = "playing";
      } else if (game.mode === "char_free") {
        game.charSubmissions = {};
        game.status = "char_drawing";
      } else if (game.mode === "char_prompt") {
        game.charSubmissions = {};
        game.assignedChars = {};
        const pool = (body.characters && body.characters.length > 0) ? body.characters : DEFAULT_CHARACTERS;
        const shuffledChars = [...pool].sort(() => Math.random() - 0.5);
        game.playersOrder.forEach((pid, idx) => {
          game.assignedChars[pid] = shuffledChars[idx % shuffledChars.length];
        });
        game.status = "char_drawing";
      } else if (game.mode === "number_forehead") {
        game.numberSubmissions = {};
        game.numberAssignments = {};
        game.status = "number_writing";
      }
    }

    // JUEGO 1: Dibuja y Desvirtúa
    if (action === "SUBMIT_STEP") {
      const { chainOwnerId, round, stepData } = body;
      if (!game.chains[chainOwnerId]) game.chains[chainOwnerId] = {};
      game.chains[chainOwnerId][round] = stepData;

      const total = game.playersOrder.length;
      let doneCount = 0;
      game.playersOrder.forEach((pid, idx) => {
        const ownerIdx = (idx - (game.round - 1) + total) % total;
        const ownerId = game.playersOrder[ownerIdx];
        if (game.chains[ownerId]?.[game.round] !== undefined) doneCount++;
      });

      if (doneCount === total) {
        if (game.round < total) {
          game.round++;
        } else {
          game.status = "reveal";
          game.revealIndex = 0;
          game.revealStep = 0;
        }
      }
    }

    // JUEGO 2 y 3: Adivinar el Personaje Dibujado
    if (action === "SUBMIT_CHARACTER") {
      const { playerId, prompt, image } = body;
      game.charSubmissions[playerId] = {
        creatorId: playerId,
        creatorName: game.players[playerId]?.name || "Familiar",
        prompt,
        image
      };

      if (Object.keys(game.charSubmissions).length >= game.playersOrder.length) {
        game.status = "char_guessing";
        game.revealIndex = 0;
        game.revealAnswerShown = false;
      }
    }

    // JUEGO 4: Adivinar el Número en la Frente
    if (action === "SUBMIT_NUMBER") {
      const { playerId, numberValue } = body;
      game.numberSubmissions[playerId] = numberValue;

      if (Object.keys(game.numberSubmissions).length >= game.playersOrder.length) {
        assignNumbersDerangement(game);
      }
    }

    // CONTROLES REMOTOS DEL ANFITRIÓN (VIP)
    if (action === "FORCE_NEXT") {
      if (game.status === "playing") {
        if (game.round < game.playersOrder.length) {
          game.round++;
        } else {
          game.status = "reveal";
          game.revealIndex = 0;
          game.revealStep = 0;
        }
      } else if (game.status === "char_drawing") {
        game.status = "char_guessing";
        game.revealIndex = 0;
        game.revealAnswerShown = false;
      } else if (game.status === "number_writing") {
        assignNumbersDerangement(game);
      }
    }

    if (action === "TV_REVEAL_NEXT") {
      if (game.status === "reveal") {
        if (game.revealStep < game.playersOrder.length) {
          game.revealStep++;
        } else if (game.revealIndex + 1 < game.playersOrder.length) {
          game.revealIndex++;
          game.revealStep = 0;
        }
      } else if (game.status === "char_guessing") {
        const totalCards = Object.keys(game.charSubmissions).length;
        if (!game.revealAnswerShown) {
          game.revealAnswerShown = true;
        } else if (game.revealIndex + 1 < totalCards) {
          game.revealIndex++;
          game.revealAnswerShown = false;
        }
      }
    }

    if (action === "RESET_LOBBY") {
      game.status = "lobby";
      game.round = 0;
      game.chains = {};
      game.charSubmissions = {};
      game.assignedChars = {};
      game.numberSubmissions = {};
      game.numberAssignments = {};
      game.revealIndex = 0;
      game.revealStep = 0;
      game.revealAnswerShown = false;
    }

    game.updatedAt = Date.now();
    return res.status(200).json(game);
  }
}

function assignNumbersDerangement(game) {
  const creators = Object.keys(game.numberSubmissions);
  if (creators.length === 0) return;

  if (creators.length === 1) {
    game.numberAssignments[creators[0]] = game.numberSubmissions[creators[0]];
  } else {
    let receivers = [...creators];
    let valid = false;
    let attempts = 0;
    while (!valid && attempts < 50) {
      receivers.sort(() => Math.random() - 0.5);
      valid = creators.every((cid, i) => cid !== receivers[i]);
      attempts++;
    }
    if (!valid) {
      receivers = creators.map((_, i) => creators[(i + 1) % creators.length]);
    }
    creators.forEach((cid, i) => {
      game.numberAssignments[receivers[i]] = game.numberSubmissions[cid];
    });
  }
  game.status = "number_forehead_active";
}
