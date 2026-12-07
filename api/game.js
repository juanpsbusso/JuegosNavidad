// api/game.js
const rooms = global.rooms || (global.rooms = {});

export default function handler(req, res) {
  // Permitir CORS y evitar caché en Vercel
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();

  const { room } = req.query;
  const code = (room || "").toUpperCase();

  // GET: Consultar estado de la sala
  if (req.method === "GET") {
    if (!code || !rooms[code]) {
      return res.status(404).json({ error: "Sala no encontrada" });
    }
    return res.status(200).json(rooms[code]);
  }

  // POST: Ejecutar acciones (crear sala, unir jugador, iniciar, enviar dibujo/frase, avanzar)
  if (req.method === "POST") {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { action } = body;

    if (action === "CREATE_ROOM") {
      rooms[code] = {
        status: "lobby",
        round: 0,
        players: {},
        playersOrder: [],
        chains: {},
        updatedAt: Date.now()
      };
      return res.status(200).json(rooms[code]);
    }

    const game = rooms[code];
    if (!game) return res.status(404).json({ error: "Sala no encontrada" });

    if (action === "JOIN") {
      const { playerId, name } = body;
      game.players[playerId] = { name };
      if (!game.playersOrder.includes(playerId)) {
        game.playersOrder.push(playerId);
      }
    }

    if (action === "START_GAME") {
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
    }

    if (action === "SUBMIT_STEP") {
      const { chainOwnerId, round, stepData } = body;
      if (!game.chains[chainOwnerId]) game.chains[chainOwnerId] = {};
      game.chains[chainOwnerId][round] = stepData;

      // Verificar si todos terminaron esta ronda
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
      if (game.round < game.playersOrder.length) {
        game.round++;
      } else {
        game.status = "reveal";
      }
    }

    game.updatedAt = Date.now();
    return res.status(200).json(game);
  }
}
