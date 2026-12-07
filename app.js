// 1. BANCO DE PROMPTS INICIALES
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
let roomCode = null;
let playerId = null;
let playerName = null;
let pollInterval = null;
let lastUpdatedAt = 0;
let cachedState = null;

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

async function apiPost(code, payload) {
  const res = await fetch(`/api/game?room=${code}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error("Error de servidor");
  return res.json();
}

// ==========================================
// MODO TELEVISOR (ANFITRIÓN)
// ==========================================
document.getElementById("btn-create-tv").addEventListener("click", async () => {
  roomCode = generateRoomCode();
  showView("view-tv");
  document.getElementById("tv-room-code").textContent = roomCode;
  renderPromptsList();

  try {
    cachedState = await apiPost(roomCode, { action: "CREATE_ROOM" });
    document.getElementById("tv-status-text").textContent = "Sala lista - Esperando celulares";

    const joinUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    const qrContainer = document.getElementById("qrcode");
    qrContainer.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(joinUrl)}" alt="QR Sala ${roomCode}" style="border-radius:12px; display:block; margin:0 auto;" />`;

    // Consultar actualizaciones cada 1.2 segundos
    pollInterval = setInterval(pollTVState, 1200);
  } catch (err) {
    alert("No se pudo crear la sala. Revisá que exista el archivo api/game.js en Vercel.");
  }
});

async function pollTVState() {
  try {
    const res = await fetch(`/api/game?room=${roomCode}`);
    if (!res.ok) return;
    const state = await res.json();
    if (state.updatedAt === lastUpdatedAt) return;
    lastUpdatedAt = state.updatedAt;
    cachedState = state;

    if (state.status === "lobby") {
      updateTVLobbyPlayers(state);
    } else if (state.status === "playing") {
      evaluateTVRoundProgress(state);
    } else if (state.status === "reveal") {
      if (document.getElementById("tv-reveal").classList.contains("hidden")) {
        showTVReveal();
      }
    }
  } catch (e) {
    // Reintenta en el próximo ciclo silenciosamente
  }
}

function updateTVLobbyPlayers(state) {
  const list = document.getElementById("tv-player-list");
  list.innerHTML = "";
  state.playersOrder.forEach(pid => {
    const li = document.createElement("li");
    li.textContent = `🎅 ${state.players[pid].name}`;
    list.appendChild(li);
  });
  document.getElementById("player-count").textContent = state.playersOrder.length;
  document.getElementById("btn-start-game").disabled = state.playersOrder.length < 2;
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
document.getElementById("btn-start-game").addEventListener("click", async () => {
  cachedState = await apiPost(roomCode, { action: "START_GAME", prompts: promptsPool });
  lastUpdatedAt = cachedState.updatedAt;
  document.getElementById("tv-lobby").classList.add("hidden");
  document.getElementById("tv-playing").classList.remove("hidden");
  evaluateTVRoundProgress(cachedState);
});

function evaluateTVRoundProgress(state) {
  const totalPlayers = state.playersOrder.length;
  const isDrawingRound = state.round % 2 === 1;
  document.getElementById("tv-round-title").textContent =
    `Ronda ${state.round} de ${totalPlayers}: ${isDrawingRound ? "✏️ ¡A Dibujar!" : "🤔 ¿Qué es este dibujo?"}`;

  const grid = document.getElementById("tv-progress-grid");
  grid.innerHTML = "";

  state.playersOrder.forEach((pid, idx) => {
    const chainOwnerIdx = (idx - (state.round - 1) + totalPlayers) % totalPlayers;
    const chainOwnerId = state.playersOrder[chainOwnerIdx];
    const stepDone = state.chains[chainOwnerId]?.[state.round] !== undefined;

    const card = document.createElement("div");
    card.className = `player-status-card ${stepDone ? "done" : ""}`;
    card.innerHTML = `<strong>${state.players[pid].name}</strong><br>${stepDone ? "✅ Listo" : "⏳ Pensando..."}`;
    grid.appendChild(card);
  });
}

document.getElementById("btn-force-next").addEventListener("click", async () => {
  cachedState = await apiPost(roomCode, { action: "FORCE_NEXT" });
  lastUpdatedAt = cachedState.updatedAt;
  if (cachedState.status === "reveal") {
    showTVReveal();
  } else {
    evaluateTVRoundProgress(cachedState);
  }
});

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
  const ownerId = cachedState.playersOrder[revealChainIdx];
  const ownerName = cachedState.players[ownerId].name;
  document.getElementById("reveal-owner-title").textContent = `Historia #${revealChainIdx + 1} (Empezó con ${ownerName})`;

  const timeline = document.getElementById("reveal-timeline");
  if (revealStepIdx === 0) timeline.innerHTML = "";

  const stepData = cachedState.chains[ownerId][revealStepIdx];
  if (stepData) {
    const div = document.createElement("div");
    div.className = "timeline-step";
    div.innerHTML = `<div class="author">${stepData.authorName}</div>` +
      (stepData.type === "text"
        ? `<div class="text-entry">"${stepData.content}"</div>`
        : `<img src="${stepData.content}" />`);
    timeline.appendChild(div);
  }

  if (revealStepIdx >= cachedState.playersOrder.length) {
    document.getElementById("btn-reveal-step").classList.add("hidden");
    if (revealChainIdx + 1 < cachedState.playersOrder.length) {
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
// MODO CELULAR (CLIENTE)
// ==========================================
let currentPhoneRound = 0;
let currentChainOwnerId = null;
let renderedTurnKey = "";

document.getElementById("btn-join-phone").addEventListener("click", async () => {
  roomCode = document.getElementById("input-room-code").value.trim().toUpperCase();
  playerName = document.getElementById("input-player-name").value.trim();
  if (roomCode.length !== 4 || !playerName) return alert("Completá el código de 4 letras y tu nombre.");

  playerId = localStorage.getItem("navidad_pid") || ("p_" + Math.random().toString(36).substring(2, 9));
  localStorage.setItem("navidad_pid", playerId);

  try {
    const state = await apiPost(roomCode, { action: "JOIN", playerId, name: playerName });
    showView("view-phone");
    document.getElementById("phone-player-name").textContent = playerName;
    handlePhoneStateUpdate(state);

    pollInterval = setInterval(pollPhoneState, 1200);
  } catch (err) {
    alert("No se encontró esa sala en la tele. Revisá el código de 4 letras.");
  }
});

async function pollPhoneState() {
  try {
    const res = await fetch(`/api/game?room=${roomCode}`);
    if (!res.ok) return;
    const state = await res.json();
    if (state.updatedAt === lastUpdatedAt) return;
    lastUpdatedAt = state.updatedAt;
    handlePhoneStateUpdate(state);
  } catch (e) {}
}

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
    const order = state.playersOrder;
    const myIdx = order.indexOf(playerId);
    const chainOwnerIdx = (myIdx - (state.round - 1) + order.length) % order.length;
    currentChainOwnerId = order[chainOwnerIdx];
    currentPhoneRound = state.round;

    const chain = state.chains[currentChainOwnerId];
    const alreadySubmitted = chain?.[state.round] !== undefined;

    if (alreadySubmitted) {
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "✅ ¡Enviado! Esperando al resto de la familia...";
      return;
    }

    // Evitar borrar el canvas mientras el jugador está dibujando
    const turnKey = `${state.round}_${currentChainOwnerId}`;
    if (renderedTurnKey === turnKey) return;
    renderedTurnKey = turnKey;

    const prevStep = chain[state.round - 1];
    if (state.round % 2 === 1) {
      setPhonePanel("phone-draw");
      document.getElementById("phone-draw-prompt").textContent = prevStep.content;
      clearCanvas();
    } else {
      setPhonePanel("phone-guess");
      document.getElementById("phone-incoming-img").src = prevStep.content;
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

document.getElementById("btn-submit-drawing").addEventListener("click", async () => {
  const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "Enviando dibujo...";

  const state = await apiPost(roomCode, {
    action: "SUBMIT_STEP",
    chainOwnerId: currentChainOwnerId,
    round: currentPhoneRound,
    stepData: { type: "image", authorName: playerName, content: dataUrl }
  });
  lastUpdatedAt = state.updatedAt;
  handlePhoneStateUpdate(state);
});

document.getElementById("btn-submit-guess").addEventListener("click", async () => {
  const guess = document.getElementById("phone-guess-input").value.trim();
  if (!guess) return alert("Escribí qué creés que es el dibujo.");
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "Enviando respuesta...";

  const state = await apiPost(roomCode, {
    action: "SUBMIT_STEP",
    chainOwnerId: currentChainOwnerId,
    round: currentPhoneRound,
    stepData: { type: "text", authorName: playerName, content: guess }
  });
  lastUpdatedAt = state.updatedAt;
  handlePhoneStateUpdate(state);
});
