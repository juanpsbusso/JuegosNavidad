// api/game.js
const rooms = global.rooms || (global.rooms = {});

export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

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
        mode: body.mode || "desvirtuada", // 'desvirtuada' | 'numero' | 'personaje'
        status: "lobby",
        round: 0,
        players: {},
        playersOrder: [],
        chains: {},       // Para Navidad Desvirtuada
        secretCards: {},  // Para Adivinar Número / Personaje: { creatorId: { label, image, creatorName } }
        assignments: {},  // { holderId: creatorId }
        updatedAt: Date.now()
      };
      return res.status(200).json(rooms[code]);
    }

    // Si Vercel recicló la instancia serverless, recrear estructura básica para no cortar la partida
    if (!rooms[code]) {
      rooms[code] = {
        mode: body.mode || "desvirtuada",
        status: "lobby",
        round: 0,
        players: {},
        playersOrder: [],
        chains: {},
        secretCards: {},
        assignments: {},
        updatedAt: Date.now()
      };
    }

    const game = rooms[code];

    if (action === "SET_MODE") {
      game.mode = body.mode;
    }

    if (action === "JOIN") {
      const { playerId, name } = body;
      game.players[playerId] = { name };
      if (!game.playersOrder.includes(playerId)) {
        game.playersOrder.push(playerId);
      }
    }

    if (action === "START_GAME") {
      game.mode = body.mode || game.mode;

      if (game.mode === "desvirtuada") {
        const { prompts } = body;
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
      } else {
        // Modo 'numero' o 'personaje': todos crean su carta secreta en ronda 1
        game.secretCards = {};
        game.assignments = {};
        game.round = 1;
        game.status = "creating_secret";
      }
    }

    // JUEGO 1: Navidad Desvirtuada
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
        }
      }
    }

    if (action === "FORCE_NEXT") {
      if (game.mode === "desvirtuada") {
        if (game.round < game.playersOrder.length) game.round++;
        else game.status = "reveal";
      } else {
        assignSecretCardsRandomly(game);
      }
    }

    // JUEGO 2: Adivinar Número o Personaje
    if (action === "SUBMIT_SECRET") {
      const { playerId, label, image } = body;
      game.secretCards[playerId] = {
        creatorId: playerId,
        creatorName: game.players[playerId]?.name || "Familiar",
        label,
        image
      };

      // Si todos enviaron su carta secreta, repartir aleatoriamente (derangement: nadie recibe la suya)
      if (Object.keys(game.secretCards).length >= game.playersOrder.length) {
        assignSecretCardsRandomly(game);
      }
    }

    if (action === "RESET_LOBBY") {
      game.status = "lobby";
      game.round = 0;
      game.chains = {};
      game.secretCards = {};
      game.assignments = {};
    }

    game.updatedAt = Date.now();
    return res.status(200).json(game);
  }
}

function assignSecretCardsRandomly(game) {
  const creators = Object.keys(game.secretCards);
  if (creators.length === 0) return;

  if (creators.length === 1) {
    game.assignments[creators[0]] = creators[0];
  } else {
    // Mezclar hasta que a nadie le toque su propia tarjeta
    let receivers = [...creators];
    let valid = false;
    let attempts = 0;
    while (!valid && attempts < 50) {
      receivers.sort(() => Math.random() - 0.5);
      valid = creators.every((cid, i) => cid !== receivers[i]);
      attempts++;
    }
    if (!valid) {
      // Fallback: desplazamiento circular de 1 posición
      receivers = creators.map((_, i) => creators[(i + 1) % creators.length]);
    }
    creators.forEach((cid, i) => {
      game.assignments[receivers[i]] = cid;
    });
  }
  game.status = "secret_playing";
}
