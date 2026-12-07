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
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText}`);
  }
  return res.json();
}

// Comprime el dibujo a 280x280 JPEG 0.5 (~8 KB) para que nunca falle el envío en móviles
function getCompressedDrawingDataUrl() {
  const offscreen = document.createElement("canvas");
  offscreen.width = 280;
  offscreen.height = 280;
  const octx = offscreen.getContext("2d");
  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, 280, 280);
  octx.drawImage(canvas, 0, 0, 280, 280);
  return offscreen.toDataURL("image/jpeg", 0.5);
}

// ==========================================
// MODO TELEVISOR (ANFITRIÓN)
// ==========================================
document.getElementById("btn-create-tv").addEventListener("click", async () => {
  roomCode = generateRoomCode();
  showView("view-tv");
  document.getElementById("tv-room-code").textContent = roomCode;
  renderPromptsList();

  const initialMode = document.getElementById("tv-game-mode").value;

  try {
    cachedState = await apiPost(roomCode, { action: "CREATE_ROOM", mode: initialMode });
    document.getElementById("tv-status-text").textContent = "Sala lista - Esperando celulares";

    const joinUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    const qrContainer = document.getElementById("qrcode");
    qrContainer.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(joinUrl)}" alt="QR Sala ${roomCode}" style="border-radius:12px; display:block; margin:0 auto;" />`;

    pollInterval = setInterval(pollTVState, 1200);
  } catch (err) {
    alert("No se pudo crear la sala: " + err.message);
  }
});

// Cambiar modo de juego desde la TV
document.getElementById("tv-game-mode").addEventListener("change", async e => {
  const mode = e.target.value;
  document.getElementById("tv-prompts-panel").classList.toggle("hidden", mode !== "desvirtuada");
  if (roomCode) {
    cachedState = await apiPost(roomCode, { action: "SET_MODE", mode });
    lastUpdatedAt = cachedState.updatedAt;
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
      showTVSubpanel("tv-lobby");
      updateTVLobbyPlayers(state);
    } else if (state.status === "playing") {
      showTVSubpanel("tv-playing");
      evaluateTVRoundProgress(state);
    } else if (state.status === "creating_secret") {
      showTVSubpanel("tv-playing");
      evaluateTVSecretCreation(state);
    } else if (state.status === "reveal") {
      if (document.getElementById("tv-reveal").classList.contains("hidden")) {
        showTVReveal();
      }
    } else if (state.status === "secret_playing") {
      showTVSubpanel("tv-secret-active");
      renderTVSecretPlaying(state);
    }
  } catch (e) {}
}

function showTVSubpanel(panelId) {
  ["tv-lobby", "tv-playing", "tv-reveal", "tv-secret-active"].forEach(id => {
    document.getElementById(id).classList.toggle("hidden", id !== panelId);
  });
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

// Iniciar Partida (Juego 1 o Juego 2)
document.getElementById("btn-start-game").addEventListener("click", async () => {
  const mode = document.getElementById("tv-game-mode").value;
  cachedState = await apiPost(roomCode, { action: "START_GAME", mode, prompts: promptsPool });
  lastUpdatedAt = cachedState.updatedAt;

  showTVSubpanel("tv-playing");
  if (mode === "desvirtuada") {
    evaluateTVRoundProgress(cachedState);
  } else {
    evaluateTVSecretCreation(cachedState);
  }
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

function evaluateTVSecretCreation(state) {
  const label = state.mode === "numero" ? "un número" : "un personaje";
  document.getElementById("tv-round-title").textContent = `✍️ Escribí y dibujá ${label} secreto`;

  const grid = document.getElementById("tv-progress-grid");
  grid.innerHTML = "";

  state.playersOrder.forEach(pid => {
    const done = state.secretCards?.[pid] !== undefined;
    const card = document.createElement("div");
    card.className = `player-status-card ${done ? "done" : ""}`;
    card.innerHTML = `<strong>${state.players[pid].name}</strong><br>${done ? "✅ Enviado" : "🎨 Dibujando..."}`;
    grid.appendChild(card);
  });
}

function renderTVSecretPlaying(state) {
  document.getElementById("tv-secret-heading").textContent =
    state.mode === "numero" ? "🔢 ¡Adivinen su Número!" : "🎭 ¡Adivinen su Personaje!";
  document.getElementById("tv-secret-gallery").classList.add("hidden");

  const grid = document.getElementById("tv-secret-players");
  grid.innerHTML = "";
  state.playersOrder.forEach(pid => {
    const card = document.createElement("div");
    card.className = "player-status-card done";
    card.innerHTML = `<strong>${state.players[pid].name}</strong><br>📱 Tiene su tarjeta secreta`;
    grid.appendChild(card);
  });
}

document.getElementById("btn-reveal-all-secrets").addEventListener("click", () => {
  const gallery = document.getElementById("tv-secret-gallery");
  gallery.innerHTML = "";
  gallery.classList.remove("hidden");

  cachedState.playersOrder.forEach(holderId => {
    const creatorId = cachedState.assignments[holderId];
    const secret = cachedState.secretCards[creatorId];
    if (!secret) return;
    const holderName = cachedState.players[holderId]?.name || "Jugador";
    const div = document.createElement("div");
    div.className = "timeline-step";
    div.innerHTML = `
      <div class="author">Le tocó a: <strong>${holderName}</strong><br>(Hecho por ${secret.creatorName})</div>
      <img src="${secret.image}" />
      <div class="text-entry">"${secret.label}"</div>
    `;
    gallery.appendChild(div);
  });
});

document.getElementById("btn-force-next").addEventListener("click", async () => {
  cachedState = await apiPost(roomCode, { action: "FORCE_NEXT" });
  lastUpdatedAt = cachedState.updatedAt;
  if (cachedState.status === "reveal") {
    showTVReveal();
  } else if (cachedState.status === "secret_playing") {
    showTVSubpanel("tv-secret-active");
    renderTVSecretPlaying(cachedState);
  } else {
    evaluateTVRoundProgress(cachedState);
  }
});

async function resetToLobby() {
  cachedState = await apiPost(roomCode, { action: "RESET_LOBBY" });
  lastUpdatedAt = cachedState.updatedAt;
  showTVSubpanel("tv-lobby");
  updateTVLobbyPlayers(cachedState);
}

document.getElementById("btn-back-lobby-1").addEventListener("click", resetToLobby);
document.getElementById("btn-back-lobby-2").addEventListener("click", resetToLobby);

// Revelación paso a paso en la TV (Juego 1)
let revealChainIdx = 0;
let revealStepIdx = 0;

function showTVReveal() {
  showTVSubpanel("tv-reveal");
  revealChainIdx = 0;
  revealStepIdx = 0;
  document.getElementById("btn-back-lobby-1").classList.add("hidden");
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
    } else {
      document.getElementById("btn-back-lobby-1").classList.remove("hidden");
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
let currentGameMode = "desvirtuada";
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
  currentGameMode = state.mode || "desvirtuada";

  if (state.status === "lobby") {
    renderedTurnKey = "";
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "¡Ya estás adentro! Mirá la tele para empezar.";
    return;
  }

  if (state.status === "reveal") {
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "🎉 ¡Terminamos! Mirá la tele para ver los resultados.";
    return;
  }

  // JUEGO 2: Fase de crear Número o Personaje secreto
  if (state.status === "creating_secret") {
    if (state.secretCards?.[playerId] !== undefined) {
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "✅ ¡Enviado! Esperando al resto de la familia...";
      return;
    }

    const turnKey = `secret_create_${state.mode}`;
    if (renderedTurnKey === turnKey) return;
    renderedTurnKey = turnKey;

    setPhonePanel("phone-draw");
    document.getElementById("phone-secret-input-box").classList.remove("hidden");
    const secretInput = document.getElementById("phone-secret-text");
    secretInput.value = "";

    if (state.mode === "numero") {
      document.getElementById("phone-draw-label").textContent = "Escribí un NÚMERO y dibujalo:";
      document.getElementById("phone-draw-prompt").textContent = "Ej: 25, 1986, 100...";
      secretInput.placeholder = "Escribí el número acá...";
    } else {
      document.getElementById("phone-draw-label").textContent = "Escribí un PERSONAJE y dibujalo:";
      document.getElementById("phone-draw-prompt").textContent = "Ej: Messi, Papá Noel, El Chavo...";
      secretInput.placeholder = "Escribí el nombre del personaje...";
    }
    clearCanvas();
    return;
  }

  // JUEGO 2: Fase de jugar con el personaje/número asignado
  if (state.status === "secret_playing") {
    const assignedCreatorId = state.assignments?.[playerId];
    const secret = state.secretCards?.[assignedCreatorId];
    if (!secret) return;

    setPhonePanel("phone-secret-card");
    document.getElementById("phone-assigned-header").textContent =
      state.mode === "numero" ? "Tu NÚMERO asignado es:" : "Tu PERSONAJE asignado es:";
    // Siempre mostramos la frase/número escrito debajo del dibujo por si el dibujo no se entiende
    document.getElementById("phone-assigned-label").textContent = secret.label;
    document.getElementById("phone-assigned-img").src = secret.image;
    return;
  }

  // JUEGO 1: Dibuja y Desvirtúa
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

    const turnKey = `${state.round}_${currentChainOwnerId}`;
    if (renderedTurnKey === turnKey) return;
    renderedTurnKey = turnKey;

    const prevStep = chain[state.round - 1];
    if (state.round % 2 === 1) {
      setPhonePanel("phone-draw");
      document.getElementById("phone-secret-input-box").classList.add("hidden");
      document.getElementById("phone-draw-label").textContent = "Dibujá esto:";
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
// CANVAS TÁCTIL, TODA LA GAMA DE COLORES Y ENVÍO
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
  ctx.lineWidth = Number(document.getElementById("brush-size").value) || 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = currentColor;
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();
});

window.addEventListener("pointerup", () => { drawing = false; });

// Botones de color rápido
document.querySelectorAll(".color-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentColor = btn.dataset.color;
    document.getElementById("full-color-picker").value = currentColor;
  });
});

// Selector de toda la gama de colores
document.getElementById("full-color-picker").addEventListener("input", e => {
  document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
  currentColor = e.target.value;
});

document.getElementById("btn-clear-canvas").addEventListener("click", clearCanvas);

// Enviar dibujo (sirve tanto para Dibuja y Desvirtúa como para Número/Personaje)
document.getElementById("btn-submit-drawing").addEventListener("click", async () => {
  const dataUrl = getCompressedDrawingDataUrl();

  if (currentGameMode !== "desvirtuada") {
    const label = document.getElementById("phone-secret-text").value.trim();
    if (!label) {
      return alert(currentGameMode === "numero" ? "Escribí primero el número." : "Escribí primero el nombre del personaje.");
    }
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "Enviando dibujo...";

    try {
      const state = await apiPost(roomCode, {
        action: "SUBMIT_SECRET",
        mode: currentGameMode,
        playerId,
        label,
        image: dataUrl
      });
      lastUpdatedAt = state.updatedAt;
      handlePhoneStateUpdate(state);
    } catch (err) {
      alert("Error al enviar: " + err.message);
      setPhonePanel("phone-draw");
    }
    return;
  }

  // Modo Dibuja y Desvirtúa
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "Enviando dibujo...";

  try {
    const state = await apiPost(roomCode, {
      action: "SUBMIT_STEP",
      mode: "desvirtuada",
      chainOwnerId: currentChainOwnerId,
      round: currentPhoneRound,
      stepData: { type: "image", authorName: playerName, content: dataUrl }
    });
    lastUpdatedAt = state.updatedAt;
    handlePhoneStateUpdate(state);
  } catch (err) {
    alert("Error al enviar el dibujo: " + err.message);
    setPhonePanel("phone-draw");
  }
});

document.getElementById("btn-submit-guess").addEventListener("click", async () => {
  const guess = document.getElementById("phone-guess-input").value.trim();
  if (!guess) return alert("Escribí qué creés que es el dibujo.");
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "Enviando respuesta...";

  try {
    const state = await apiPost(roomCode, {
      action: "SUBMIT_STEP",
      mode: "desvirtuada",
      chainOwnerId: currentChainOwnerId,
      round: currentPhoneRound,
      stepData: { type: "text", authorName: playerName, content: guess }
    });
    lastUpdatedAt = state.updatedAt;
    handlePhoneStateUpdate(state);
  } catch (err) {
    alert("Error al enviar la respuesta: " + err.message);
    setPhonePanel("phone-guess");
  }
});
