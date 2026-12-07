// 1. BANCO DE PROMPTS INICIALES (Se guardan en localStorage junto con los que agregues)
const DEFAULT_PROMPTS = [
  // Navidad Cristiana
  { cat: "cristiana", text: "Los Tres Reyes Magos siguiendo una estrella fugaz en el desierto" },
  { cat: "cristiana", text: "El Niño Jesús durmiendo en el pesebre rodeado de una vaca y un burro" },
  { cat: "cristiana", text: "El Ángel Gabriel tocando una trompeta gigante en el cielo" },
  { cat: "cristiana", text: "María y José buscando posada golpeando una puerta de madera" },
  { cat: "cristiana", text: "La Estrella de Belén iluminando un establo de noche" },
  { cat: "cristiana", text: "Melchor, Gaspar y Baltasar trayendo cofres con oro, incienso y mirra" },
  // Comidas Navideñas
  { cat: "comida", text: "Una fuente gigante de vitel toné decorada con alcaparras" },
  { cat: "comida", text: "Dos familiares peleando por el último pedazo de pan dulce" },
  { cat: "comida", text: "Un lechón asado en la parrilla con una manzana en la boca" },
  { cat: "comida", text: "Una torre de mantecol y turrones derritiéndose por el calor" },
  { cat: "comida", text: "Brindando con sidra mientras el corcho sale volando hacia el techo" },
  { cat: "comida", text: "Una ensalada rusa con demasiada mayonesa" },
  // Navidad en General
  { cat: "general", text: "Papá Noel transpirando en malla porque en Argentina hace 38 grados" },
  { cat: "general", text: "Un gato tirando al piso el árbol de Navidad lleno de luces" },
  { cat: "general", text: "El tío durmiendo la siesta en una reposera después de comer" },
  { cat: "general", text: "Desenredando una bola gigante de luces navideñas" },
  { cat: "general", text: "Abriendo un regalo gigante que adentro tiene un par de medias" }
];

let promptsPool = JSON.parse(localStorage.getItem("navidad_prompts")) || [...DEFAULT_PROMPTS];
let peer = null;
let roomCode = null;
let playerId = null;
let playerName = null;
let hostConn = null; // Conexión desde el celular hacia la TV

// Estado del juego almacenado directamente en la memoria de la TV
const gameState = {
  status: "lobby",
  round: 0,
  players: {},      // { playerId: { name, conn } }
  playersOrder: [], // [ playerId1, playerId2, ... ]
  chains: {}        // { ownerId: { 0: {type, authorName, content}, 1: ... } }
};

// Autocompletar código si entró escaneando el QR
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("room")) {
  document.getElementById("input-room-code").value = urlParams.get("room").toUpperCase();
}

function showView(viewId) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById(viewId).classList.add("active");
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

// ==========================================
// MODO TELEVISOR (HOST EN MEMORIA)
// ==========================================
document.getElementById("btn-create-tv").addEventListener("click", () => {
  roomCode = generateRoomCode();
  showView("view-tv");
  document.getElementById("tv-room-code").textContent = roomCode;
  renderPromptsList();

  // Crear nodo PeerJS con prefijo único para evitar colisiones
  peer = new Peer(`NAVIDAD-FAMILIA-${roomCode}`);

  peer.on("open", () => {
    document.getElementById("tv-status-text").textContent = "Sala lista - Esperando celulares";
    const joinUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    new QRCode(document.getElementById("qrcode"), { text: joinUrl, width: 180, height: 180 });
  });

  peer.on("error", err => {
    alert("Error de conexión P2P: " + err.type + ". Recargá la página.");
  });

  // Cuando un celular se conecta a la TV
  peer.on("connection", conn => {
    conn.on("data", data => handleTVMessage(conn, data));
    conn.on("close", () => {
      // Opcional: manejar desconexiones
    });
  });
});

function handleTVMessage(conn, data) {
  if (data.type === "JOIN") {
    const pid = data.playerId;
    gameState.players[pid] = { name: data.name, conn };
    if (!gameState.playersOrder.includes(pid)) {
      gameState.playersOrder.push(pid);
    }
    updateTVLobbyPlayers();
    // Enviar estado actual al celular recién conectado
    sendStateToPlayer(pid);
  }

  if (data.type === "SUBMIT_STEP") {
    const { chainOwnerId, round, stepData } = data;
    if (!gameState.chains[chainOwnerId]) gameState.chains[chainOwnerId] = {};
    gameState.chains[chainOwnerId][round] = stepData;
    evaluateTVRoundProgress();
  }
}

function updateTVLobbyPlayers() {
  const list = document.getElementById("tv-player-list");
  list.innerHTML = "";
  gameState.playersOrder.forEach(pid => {
    const li = document.createElement("li");
    li.textContent = `🎅 ${gameState.players[pid].name}`;
    list.appendChild(li);
  });
  document.getElementById("player-count").textContent = gameState.playersOrder.length;
  document.getElementById("btn-start-game").disabled = gameState.playersOrder.length < 2;
}

// Gestión de frases en localStorage
function renderPromptsList() {
  document.getElementById("prompt-total-count").textContent = promptsPool.length;
  const ul = document.getElementById("custom-prompts-list");
  ul.innerHTML = "";
  promptsPool.slice().reverse().forEach((p, revIdx) => {
    const realIdx = promptsPool.length - 1 - revIdx;
    const li = document.createElement("li");
    li.innerHTML = `[${p.cat.toUpperCase()}] ${p.text} <button onclick="deletePrompt(${realIdx})" style="border:none;background:none;color:#b91c1c;cursor:pointer;font-weight:bold;">✕</button>`;
    ul.appendChild(li);
  });
}

window.deletePrompt = function(idx) {
  promptsPool.splice(idx, 1);
  localStorage.setItem("navidad_prompts", JSON.stringify(promptsPool));
  renderPromptsList();
};

document.getElementById("btn-add-prompt").addEventListener("click", () => {
  const cat = document.getElementById("new-prompt-cat").value;
  const text = document.getElementById("new-prompt-text").value.trim();
  if (!text) return;
  promptsPool.push({ cat, text });
  localStorage.setItem("navidad_prompts", JSON.stringify(promptsPool));
  document.getElementById("new-prompt-text").value = "";
  renderPromptsList();
});

// Iniciar Partida
document.getElementById("btn-start-game").addEventListener("click", () => {
  const shuffledPrompts = [...promptsPool].sort(() => Math.random() - 0.5);
  gameState.chains = {};

  gameState.playersOrder.forEach((pid, idx) => {
    const promptObj = shuffledPrompts[idx % shuffledPrompts.length];
    gameState.chains[pid] = {
      0: {
        type: "text",
        authorName: "Consigna Inicial",
        content: promptObj.text
      }
    };
  });

  gameState.round = 1;
  gameState.status = "playing";

  document.getElementById("tv-lobby").classList.add("hidden");
  document.getElementById("tv-playing").classList.remove("hidden");

  broadcastStateToAll();
  evaluateTVRoundProgress();
});

function broadcastStateToAll() {
  gameState.playersOrder.forEach(pid => sendStateToPlayer(pid));
}

function sendStateToPlayer(pid) {
  const player = gameState.players[pid];
  if (!player || !player.conn || !player.conn.open) return;

  if (gameState.status !== "playing") {
    player.conn.send({ type: "STATE_UPDATE", status: gameState.status });
    return;
  }

  const order = gameState.playersOrder;
  const myIdx = order.indexOf(pid);
  const chainOwnerIdx = (myIdx - (gameState.round - 1) + order.length) % order.length;
  const activeChainOwnerId = order[chainOwnerIdx];
  const chain = gameState.chains[activeChainOwnerId];
  const alreadySubmitted = chain[gameState.round] !== undefined;
  const prevStep = chain[gameState.round - 1];

  player.conn.send({
    type: "STATE_UPDATE",
    status: "playing",
    round: gameState.round,
    activeChainOwnerId,
    alreadySubmitted,
    prevStep
  });
}

function evaluateTVRoundProgress() {
  const totalPlayers = gameState.playersOrder.length;
  const isDrawingRound = gameState.round % 2 === 1;
  document.getElementById("tv-round-title").textContent =
    `Ronda ${gameState.round} de ${totalPlayers}: ${isDrawingRound ? "✏️ ¡A Dibujar!" : "🤔 ¿Qué es este dibujo?"}`;

  const grid = document.getElementById("tv-progress-grid");
  grid.innerHTML = "";
  let completedCount = 0;

  gameState.playersOrder.forEach((pid, idx) => {
    const chainOwnerIdx = (idx - (gameState.round - 1) + totalPlayers) % totalPlayers;
    const chainOwnerId = gameState.playersOrder[chainOwnerIdx];
    const stepDone = gameState.chains[chainOwnerId]?.[gameState.round] !== undefined;

    if (stepDone) completedCount++;

    const card = document.createElement("div");
    card.className = `player-status-card ${stepDone ? "done" : ""}`;
    card.innerHTML = `<strong>${gameState.players[pid].name}</strong><br>${stepDone ? "✅ Listo" : "⏳ Pensando..."}`;
    grid.appendChild(card);
  });

  if (completedCount === totalPlayers) {
    advanceRoundOrReveal();
  }
}

function advanceRoundOrReveal() {
  if (gameState.round < gameState.playersOrder.length) {
    gameState.round++;
    broadcastStateToAll();
    evaluateTVRoundProgress();
  } else {
    gameState.status = "reveal";
    broadcastStateToAll();
    showTVReveal();
  }
}

document.getElementById("btn-force-next").addEventListener("click", advanceRoundOrReveal);

// Revelación paso a paso en la TV
let revealChainIdx = 0;
let revealStepIdx = 0;

function showTVReveal() {
  document.getElementById("tv-playing").classList.add("hidden");
  document.getElementById("tv-reveal").classList.remove("hidden");
  revealChainIdx = 0;
  revealStepIdx = 0;
  renderRevealStep();
}

function renderRevealStep() {
  const ownerId = gameState.playersOrder[revealChainIdx];
  const ownerName = gameState.players[ownerId].name;
  document.getElementById("reveal-owner-title").textContent = `Historia #${revealChainIdx + 1} (Empezó con ${ownerName})`;

  const timeline = document.getElementById("reveal-timeline");
  if (revealStepIdx === 0) timeline.innerHTML = "";

  const stepData = gameState.chains[ownerId][revealStepIdx];
  if (stepData) {
    const div = document.createElement("div");
    div.className = "timeline-step";
    div.innerHTML = `<div class="author">${stepData.authorName}</div>` +
      (stepData.type === "text"
        ? `<div class="text-entry">"${stepData.content}"</div>`
        : `<img src="${stepData.content}" />`);
    timeline.appendChild(div);
  }

  if (revealStepIdx >= gameState.playersOrder.length) {
    document.getElementById("btn-reveal-step").classList.add("hidden");
    if (revealChainIdx + 1 < gameState.playersOrder.length) {
      document.getElementById("btn-next-chain").classList.remove("hidden");
    }
  }
}

document.getElementById("btn-reveal-step").addEventListener("click", () => {
  revealStepIdx++;
  renderRevealStep();
});

document.getElementById("btn-next-chain").addEventListener("click", () => {
  revealChainIdx++;
  revealStepIdx = 0;
  document.getElementById("btn-next-chain").classList.add("hidden");
  document.getElementById("btn-reveal-step").classList.remove("hidden");
  renderRevealStep();
});

// ==========================================
// MODO CELULAR (CLIENTE P2P)
// ==========================================
let currentPhoneRound = 0;
let currentChainOwnerId = null;

document.getElementById("btn-join-phone").addEventListener("click", () => {
  roomCode = document.getElementById("input-room-code").value.trim().toUpperCase();
  playerName = document.getElementById("input-player-name").value.trim();
  if (roomCode.length !== 4 || !playerName) return alert("Completá el código de 4 letras y tu nombre.");

  // Recuperar o crear ID persistente por si se bloquea el celu
  playerId = localStorage.getItem("navidad_pid") || ("p_" + Math.random().toString(36).substring(2, 9));
  localStorage.setItem("navidad_pid", playerId);

  showView("view-phone");
  document.getElementById("phone-player-name").textContent = playerName;
  document.getElementById("phone-wait-msg").textContent = "Conectando con la tele...";

  peer = new Peer();
  peer.on("open", () => {
    hostConn = peer.connect(`NAVIDAD-FAMILIA-${roomCode}`, { reliable: true });

    hostConn.on("open", () => {
      hostConn.send({ type: "JOIN", playerId, name: playerName });
    });

    hostConn.on("data", data => {
      if (data.type === "STATE_UPDATE") handlePhoneStateUpdate(data);
    });

    hostConn.on("close", () => {
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "Se cortó la conexión con la tele. Recargá la página para volver a entrar.";
    });
  });

  peer.on("error", () => {
    alert("No se encontró la sala en la tele. Revisá el código de 4 letras.");
    showView("view-home");
  });
});

function handlePhoneStateUpdate(state) {
  if (state.status === "lobby") {
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "¡Ya estás adentro! Mirá la tele para empezar.";
    return;
  }

  if (state.status === "reveal") {
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "🎉 ¡Terminamos! Mirá la tele para ver los resultados.";
    return;
  }

  if (state.status === "playing") {
    currentPhoneRound = state.round;
    currentChainOwnerId = state.activeChainOwnerId;

    if (state.alreadySubmitted) {
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "✅ ¡Enviado! Esperando al resto de la familia...";
      return;
    }

    if (currentPhoneRound % 2 === 1) {
      setPhonePanel("phone-draw");
      document.getElementById("phone-draw-prompt").textContent = state.prevStep.content;
      clearCanvas();
    } else {
      setPhonePanel("phone-guess");
      document.getElementById("phone-incoming-img").src = state.prevStep.content;
      document.getElementById("phone-guess-input").value = "";
    }
  }
}

function setPhonePanel(panelId) {
  document.querySelectorAll(".phone-panel").forEach(p => p.classList.add("hidden"));
  document.getElementById(panelId).classList.remove("hidden");
}

// ==========================================
// CANVAS TÁCTIL Y ENVÍO
// ==========================================
const canvas = document.getElementById("draw-canvas");
const ctx = canvas.getContext("2d");
let drawing = false;
let currentColor = "#111111";

function clearCanvas() {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}
clearCanvas();

function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (clientX - rect.left) * (canvas.width / rect.width),
    y: (clientY - rect.top) * (canvas.height / rect.height)
  };
}

canvas.addEventListener("pointerdown", e => {
  drawing = true;
  const pos = getPos(e);
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y);
});

canvas.addEventListener("pointermove", e => {
  if (!drawing) return;
  const pos = getPos(e);
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.strokeStyle = currentColor;
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();
});

window.addEventListener("pointerup", () => { drawing = false; });

document.querySelectorAll(".color-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentColor = btn.dataset.color;
  });
});

document.getElementById("btn-clear-canvas").addEventListener("click", clearCanvas);

document.getElementById("btn-submit-drawing").addEventListener("click", () => {
  const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
  hostConn.send({
    type: "SUBMIT_STEP",
    chainOwnerId: currentChainOwnerId,
    round: currentPhoneRound,
    stepData: { type: "image", authorName: playerName, content: dataUrl }
  });
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "✅ ¡Dibujo enviado! Esperando al resto...";
});

document.getElementById("btn-submit-guess").addEventListener("click", () => {
  const guess = document.getElementById("phone-guess-input").value.trim();
  if (!guess) return alert("Escribí qué creés que es el dibujo.");
  hostConn.send({
    type: "SUBMIT_STEP",
    chainOwnerId: currentChainOwnerId,
    round: currentPhoneRound,
    stepData: { type: "text", authorName: playerName, content: guess }
  });
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "✅ ¡Respuesta enviada! Esperando al resto...";
});
