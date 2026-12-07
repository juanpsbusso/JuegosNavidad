// 1. BANCOS INICIALES (Frases y Personajes)
const DEFAULT_PROMPTS = [
  { cat: "cristiana", text: "Los Tres Reyes Magos siguiendo una estrella fugaz en el desierto" },
  { cat: "cristiana", text: "El Niño Jesús durmiendo en el pesebre rodeado de una vaca y un burro" },
  { cat: "cristiana", text: "El Ángel Gabriel tocando una trompeta gigante en el cielo" },
  { cat: "cristiana", text: "María y José buscando posada golpeando una puerta de madera" },
  { cat: "cristiana", text: "La Estrella de Belén iluminando un establo de noche" },
  { cat: "comida", text: "Una fuente gigante de vitel toné decorada con alcaparras" },
  { cat: "comida", text: "Dos familiares peleando por el último pedazo de pan dulce" },
  { cat: "comida", text: "Un lechón asado en la parrilla con una manzana en la boca" },
  { cat: "comida", text: "Una torre de mantecol y turrones derritiéndose por el calor" },
  { cat: "comida", text: "Brindando con sidra mientras el corcho sale volando hacia el techo" },
  { cat: "general", text: "Papá Noel transpirando en malla porque en Argentina hace 38 grados" },
  { cat: "general", text: "Un gato tirando al piso el árbol de Navidad lleno de luces" },
  { cat: "general", text: "El tío durmiendo la siesta en una reposera después de comer" },
  { cat: "general", text: "Desenredando una bola gigante de luces navideñas" },
  { cat: "general", text: "Abriendo un regalo gigante que adentro tiene un par de medias" }
];

const DEFAULT_CHARACTERS = [
  "Papá Noel", "Lionel Messi", "El Chavo del 8", "Homero Simpson",
  "Gokú", "Darth Vader", "Harry Potter", "Shrek", "Diego Maradona",
  "Batman", "El Grinch", "Mafalda", "Charly García", "Spider-Man",
  "Un Rey Mago", "Bob Esponja", "Piñón Fijo", "La Mona Jiménez"
];

let promptsPool = JSON.parse(localStorage.getItem("navidad_prompts")) || [...DEFAULT_PROMPTS];
let charactersPool = JSON.parse(localStorage.getItem("navidad_chars")) || [...DEFAULT_CHARACTERS];

let roomCode = null;
let playerId = null;
let playerName = null;
let pollInterval = null;
let lastUpdatedAt = 0;
let cachedState = null;
let pendingSubmission = null;

const MODE_LABELS = {
  desvirtuada: "✏️ Dibuja y Desvirtúa",
  char_free: "🎭 Adivinar Personaje (Libre)",
  char_prompt: "🎲 Adivinar Personaje (Con Consigna)",
  number_forehead: "🔢 Adivinar Número (En la frente)"
};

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
  const res = await fetch(`/api/game?room=${code}&t=${Date.now()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function getCompressedDrawingDataUrl() {
  const offscreen = document.createElement("canvas");
  offscreen.width = 260;
  offscreen.height = 260;
  const octx = offscreen.getContext("2d");
  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, 260, 260);
  octx.drawImage(canvas, 0, 0, 260, 260);
  return offscreen.toDataURL("image/jpeg", 0.5);
}

// ==========================================
// INICIO AUTOMÁTICO EN TV (0 CLICS)
// ==========================================
async function startTVMode() {
  roomCode = generateRoomCode();
  showView("view-tv");
  document.getElementById("tv-room-code").textContent = roomCode;
  document.getElementById("tv-url-display").textContent = window.location.host;

  try {
    cachedState = await apiPost(roomCode, { action: "CREATE_ROOM", mode: "desvirtuada" });
    const joinUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    document.getElementById("qrcode").innerHTML =
      `<img src="https://api.qrserver.com/v1/create-qr-code/?size=230x230&data=${encodeURIComponent(joinUrl)}" alt="QR" style="border-radius:14px; display:block; margin:0 auto;" />`;

    pollInterval = setInterval(pollTVState, 1200);
  } catch (err) {
    alert("Error iniciando sala en TV: " + err.message);
  }
}

document.getElementById("btn-create-tv").addEventListener("click", startTVMode);

// Si no trae ?room= en la URL y la pantalla es grande (Smart TV / PC), arranca directo en modo TV
if (!urlParams.get("room") && (urlParams.get("tv") === "1" || window.innerWidth >= 900)) {
  startTVMode();
}

// ==========================================
// BUCLE DE ACTUALIZACIÓN DE LA TV (PASIVA)
// ==========================================
async function pollTVState() {
  try {
    const res = await fetch(`/api/game?room=${roomCode}&t=${Date.now()}`);
    if (res.status === 404 && cachedState) {
      cachedState = await apiPost(roomCode, { action: "SYNC_FROM_TV", state: cachedState });
      return;
    }
    if (!res.ok) return;
    const state = await res.json();
    if (state.updatedAt === lastUpdatedAt) return;
    lastUpdatedAt = state.updatedAt;
    cachedState = state;

    document.getElementById("tv-mode-badge").textContent = MODE_LABELS[state.mode] || "";

    if (state.status === "lobby") {
      showTVSubpanel("tv-lobby");
      updateTVLobbyPlayers(state);
    } else if (state.status === "playing") {
      showTVSubpanel("tv-playing");
      evaluateTVRoundProgress(state);
    } else if (state.status === "char_drawing") {
      showTVSubpanel("tv-playing");
      evaluateTVCharDrawing(state);
    } else if (state.status === "number_writing") {
      showTVSubpanel("tv-playing");
      evaluateTVNumberWriting(state);
    } else if (state.status === "reveal") {
      showTVSubpanel("tv-reveal");
      renderTVDesvirtuadaReveal(state);
    } else if (state.status === "char_guessing") {
      showTVSubpanel("tv-char-guess");
      renderTVCharGuessing(state);
    } else if (state.status === "number_forehead_active") {
      showTVSubpanel("tv-number-active");
      renderTVNumberForehead(state);
    }
  } catch (e) {}
}

function showTVSubpanel(panelId) {
  ["tv-lobby", "tv-playing", "tv-reveal", "tv-char-guess", "tv-number-active"].forEach(id => {
    document.getElementById(id).classList.toggle("hidden", id !== panelId);
  });
}

function updateTVLobbyPlayers(state) {
  const list = document.getElementById("tv-player-list");
  list.innerHTML = "";
  state.playersOrder.forEach(pid => {
    const isHost = pid === state.hostId;
    const li = document.createElement("li");
    li.textContent = `${isHost ? "👑" : "🎅"} ${state.players[pid].name}`;
    list.appendChild(li);
  });
  document.getElementById("player-count").textContent = state.playersOrder.length;
}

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

function evaluateTVCharDrawing(state) {
  document.getElementById("tv-round-title").textContent = "🎨 Dibujando su personaje...";
  const grid = document.getElementById("tv-progress-grid");
  grid.innerHTML = "";
  state.playersOrder.forEach(pid => {
    const done = state.charSubmissions?.[pid] !== undefined;
    const card = document.createElement("div");
    card.className = `player-status-card ${done ? "done" : ""}`;
    card.innerHTML = `<strong>${state.players[pid].name}</strong><br>${done ? "✅ Enviado" : "✏️ Dibujando..."}`;
    grid.appendChild(card);
  });
}

function evaluateTVNumberWriting(state) {
  document.getElementById("tv-round-title").textContent = "🔢 Escribiendo un número secreto para otro...";
  const grid = document.getElementById("tv-progress-grid");
  grid.innerHTML = "";
  state.playersOrder.forEach(pid => {
    const done = state.numberSubmissions?.[pid] !== undefined;
    const card = document.createElement("div");
    card.className = `player-status-card ${done ? "done" : ""}`;
    card.innerHTML = `<strong>${state.players[pid].name}</strong><br>${done ? "✅ Enviado" : "✍️ Escribiendo..."}`;
    grid.appendChild(card);
  });
}

function renderTVDesvirtuadaReveal(state) {
  const ownerId = state.playersOrder[state.revealIndex];
  const ownerName = state.players[ownerId]?.name || "";
  document.getElementById("reveal-owner-title").textContent =
    `Historia #${state.revealIndex + 1} (Empezó con ${ownerName})`;

  const timeline = document.getElementById("reveal-timeline");
  timeline.innerHTML = "";
  for (let s = 0; s <= state.revealStep; s++) {
    const stepData = state.chains[ownerId]?.[s];
    if (!stepData) continue;
    const div = document.createElement("div");
    div.className = "timeline-step";
    div.innerHTML = `<div class="author">${stepData.authorName}</div>` +
      (stepData.type === "text"
        ? `<div class="text-entry">"${stepData.content}"</div>`
        : `<img src="${stepData.content}" />`);
    timeline.appendChild(div);
  }
}

function renderTVCharGuessing(state) {
  const keys = Object.keys(state.charSubmissions || {});
  if (keys.length === 0) return;
  const idx = Math.min(state.revealIndex, keys.length - 1);
  const item = state.charSubmissions[keys[idx]];

  document.getElementById("tv-char-counter").textContent = `Dibujo ${idx + 1} de ${keys.length}`;
  document.getElementById("tv-char-author").textContent = item.creatorName;
  document.getElementById("tv-char-image").src = item.image;

  const ansEl = document.getElementById("tv-char-answer");
  ansEl.textContent = item.prompt;
  ansEl.classList.toggle("hidden", !state.revealAnswerShown);
}

function renderTVNumberForehead(state) {
  const grid = document.getElementById("tv-number-players");
  grid.innerHTML = "";
  state.playersOrder.forEach(pid => {
    const card = document.createElement("div");
    card.className = "player-status-card done";
    card.innerHTML = `<strong>${state.players[pid].name}</strong><br>📱 Tiene su número asignado`;
    grid.appendChild(card);
  });
}

// ==========================================
// MODO CELULAR + MANDO REMOTO VIP
// ==========================================
let currentPhoneRound = 0;
let currentChainOwnerId = null;
let currentGameMode = "desvirtuada";
let renderedTurnKey = "";
let foreheadRevealed = false;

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
    if (pendingSubmission) {
      const updated = await apiPost(roomCode, pendingSubmission);
      handlePhoneStateUpdate(updated);
      return;
    }

    const res = await fetch(`/api/game?room=${roomCode}&t=${Date.now()}`);
    if (!res.ok) return;
    const state = await res.json();

    if (!state.players?.[playerId]) {
      await apiPost(roomCode, { action: "JOIN", playerId, name: playerName });
      return;
    }

    handlePhoneStateUpdate(state);
  } catch (e) {}
}

function handlePhoneStateUpdate(state) {
  currentGameMode = state.mode || "desvirtuada";
  updateVIPRemoteBar(state);

  if (state.status === "lobby") {
    pendingSubmission = null;
    renderedTurnKey = "";
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent =
      state.hostId === playerId
        ? "Sos el Anfitrión 👑. Elegí el juego abajo y tocá Empezar."
        : "¡Ya estás adentro! Esperando que el anfitrión inicie la partida...";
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
    if (chain?.[state.round] !== undefined) {
      pendingSubmission = null;
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "✅ ¡Recibido! Esperando al resto...";
      return;
    }
    if (pendingSubmission) return;

    const turnKey = `desv_${state.round}_${currentChainOwnerId}`;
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
    return;
  }

  if (state.status === "reveal") {
    pendingSubmission = null;
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "🎉 ¡Mirá la tele para ver cómo se desvirtuaron los dibujos!";
    return;
  }

  // JUEGO 2 y 3: Dibujar Personaje (Libre o Con Consigna)
  if (state.status === "char_drawing") {
    if (state.charSubmissions?.[playerId] !== undefined) {
      pendingSubmission = null;
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "✅ ¡Dibujo enviado! Esperando al resto...";
      return;
    }
    if (pendingSubmission) return;

    const turnKey = `char_${state.mode}`;
    if (renderedTurnKey === turnKey) return;
    renderedTurnKey = turnKey;

    setPhonePanel("phone-draw");
    clearCanvas();

    if (state.mode === "char_free") {
      document.getElementById("phone-draw-label").textContent = "Modo Libre:";
      document.getElementById("phone-draw-prompt").textContent = "Escribí un personaje y dibujalo";
      document.getElementById("phone-secret-input-box").classList.remove("hidden");
      document.getElementById("phone-secret-text").value = "";
    } else {
      const assigned = state.assignedChars?.[playerId] || "Papá Noel";
      document.getElementById("phone-draw-label").textContent = "Tu personaje secreto a dibujar es:";
      document.getElementById("phone-draw-prompt").textContent = assigned;
      document.getElementById("phone-secret-input-box").classList.add("hidden");
    }
    return;
  }

  if (state.status === "char_guessing") {
    pendingSubmission = null;
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "🎭 ¡Mirá la tele y adiviná qué personaje dibujó cada uno!";
    return;
  }

  // JUEGO 4: Escribir Número para otro
  if (state.status === "number_writing") {
    if (state.numberSubmissions?.[playerId] !== undefined) {
      pendingSubmission = null;
      setPhonePanel("phone-wait");
      document.getElementById("phone-wait-msg").textContent = "✅ ¡Número enviado! Esperando al resto...";
      return;
    }
    if (pendingSubmission) return;

    const turnKey = "num_write";
    if (renderedTurnKey === turnKey) return;
    renderedTurnKey = turnKey;

    setPhonePanel("phone-number-write");
    document.getElementById("phone-number-input").value = "";
    return;
  }

  // JUEGO 4: Celular en la frente (Pantalla bloqueada hasta tocar)
  if (state.status === "number_forehead_active") {
    pendingSubmission = null;
    setPhonePanel("phone-forehead");
    const myNumber = state.numberAssignments?.[playerId] ?? "?";
    document.getElementById("forehead-number-display").textContent = myNumber;
    return;
  }
}

function setPhonePanel(panelId) {
  document.querySelectorAll(".phone-panel").forEach(p => p.classList.add("hidden"));
  document.getElementById(panelId).classList.remove("hidden");
}

// ==========================================
// CONTROLES DEL MANDO REMOTO VIP (SOLO HOST)
// ==========================================
function updateVIPRemoteBar(state) {
  const bar = document.getElementById("vip-remote-bar");
  if (state.hostId !== playerId) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");

  const lobbyDiv = document.getElementById("vip-lobby-controls");
  const playingDiv = document.getElementById("vip-playing-controls");
  const revealDiv = document.getElementById("vip-reveal-controls");

  lobbyDiv.classList.toggle("hidden", state.status !== "lobby");
  playingDiv.classList.toggle("hidden", !["playing", "char_drawing", "number_writing"].includes(state.status));
  revealDiv.classList.toggle("hidden", !["reveal", "char_guessing", "number_forehead_active"].includes(state.status));

  if (state.status === "lobby") {
    document.getElementById("vip-game-mode").value = state.mode;
    document.getElementById("vip-btn-start").disabled = state.playersOrder.length < 2;
    const addBox = document.getElementById("vip-add-box");
    addBox.classList.toggle("hidden", !["desvirtuada", "char_prompt"].includes(state.mode));
    document.getElementById("vip-new-item-input").placeholder =
      state.mode === "char_prompt" ? "Sumar nuevo personaje..." : "Sumar nueva frase para dibujar...";
  }

  if (["reveal", "char_guessing", "number_forehead_active"].includes(state.status)) {
    const nextBtn = document.getElementById("vip-btn-reveal-next");
    nextBtn.classList.toggle("hidden", state.status === "number_forehead_active");
    nextBtn.textContent = state.status === "char_guessing" && !state.revealAnswerShown
      ? "👀 Revelar Nombre en TV"
      : "Siguiente en TV ➡️";
  }
}

document.getElementById("vip-game-mode").addEventListener("change", async e => {
  await apiPost(roomCode, { action: "SET_MODE", mode: e.target.value });
});

document.getElementById("vip-btn-add-item").addEventListener("click", () => {
  const input = document.getElementById("vip-new-item-input");
  const val = input.value.trim();
  if (!val) return;

  if (currentGameMode === "char_prompt") {
    charactersPool.push(val);
    localStorage.setItem("navidad_chars", JSON.stringify(charactersPool));
    alert(`Personaje "${val}" agregado.`);
  } else {
    promptsPool.push({ cat: "custom", text: val });
    localStorage.setItem("navidad_prompts", JSON.stringify(promptsPool));
    alert(`Frase "${val}" agregada.`);
  }
  input.value = "";
});

document.getElementById("vip-btn-start").addEventListener("click", async () => {
  const mode = document.getElementById("vip-game-mode").value;
  const state = await apiPost(roomCode, {
    action: "START_GAME",
    mode,
    prompts: promptsPool,
    characters: charactersPool
  });
  handlePhoneStateUpdate(state);
});

document.getElementById("vip-btn-force-next").addEventListener("click", async () => {
  const state = await apiPost(roomCode, { action: "FORCE_NEXT" });
  handlePhoneStateUpdate(state);
});

document.getElementById("vip-btn-reveal-next").addEventListener("click", async () => {
  const state = await apiPost(roomCode, { action: "TV_REVEAL_NEXT" });
  handlePhoneStateUpdate(state);
});

document.getElementById("vip-btn-reset-lobby").addEventListener("click", async () => {
  foreheadRevealed = false;
  updateForeheadUI();
  const state = await apiPost(roomCode, { action: "RESET_LOBBY" });
  handlePhoneStateUpdate(state);
});

// ==========================================
// INTERACCIÓN PANTALLA EN LA FRENTE
// ==========================================
function updateForeheadUI() {
  const shield = document.getElementById("forehead-cover");
  const lockedDiv = document.getElementById("forehead-locked-content");
  const revDiv = document.getElementById("forehead-revealed-content");

  shield.classList.toggle("locked", !foreheadRevealed);
  shield.classList.toggle("revealed", foreheadRevealed);
  lockedDiv.classList.toggle("hidden", foreheadRevealed);
  revDiv.classList.toggle("hidden", !foreheadRevealed);
}

document.getElementById("forehead-cover").addEventListener("click", () => {
  foreheadRevealed = !foreheadRevealed;
  if (foreheadRevealed && navigator.vibrate) {
    navigator.vibrate(120); // Pequeña vibración de confirmación cuando ya está en la frente
  }
  updateForeheadUI();
});

// ==========================================
// CANVAS TÁCTIL CON DESHACER ÚLTIMO TRAZO (UNDO)
// ==========================================
const canvas = document.getElementById("draw-canvas");
const ctx = canvas.getContext("2d");
let drawing = false;
let currentColor = "#111111";
let strokeHistory = [];

function saveCanvasSnapshot() {
  if (strokeHistory.length > 25) strokeHistory.shift();
  strokeHistory.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
}

function clearCanvas() {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  strokeHistory = [];
  saveCanvasSnapshot();
}
clearCanvas();

document.getElementById("btn-undo-stroke").addEventListener("click", () => {
  if (strokeHistory.length <= 1) return;
  strokeHistory.pop(); // Quitar estado actual
  const prev = strokeHistory[strokeHistory.length - 1];
  ctx.putImageData(prev, 0, 0);
});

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

window.addEventListener("pointerup", () => {
  if (drawing) {
    drawing = false;
    saveCanvasSnapshot();
  }
});

document.querySelectorAll(".color-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentColor = btn.dataset.color;
    document.getElementById("full-color-picker").value = currentColor;
  });
});

document.getElementById("full-color-picker").addEventListener("input", e => {
  document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
  currentColor = e.target.value;
});

document.getElementById("btn-clear-canvas").addEventListener("click", clearCanvas);

// ==========================================
// ENVÍOS DE JUGADORES (CON REINTENTO SEGURO)
// ==========================================
document.getElementById("btn-submit-drawing").addEventListener("click", async () => {
  const dataUrl = getCompressedDrawingDataUrl();

  if (currentGameMode === "char_free" || currentGameMode === "char_prompt") {
    const promptVal = currentGameMode === "char_free"
      ? document.getElementById("phone-secret-text").value.trim()
      : document.getElementById("phone-draw-prompt").textContent.trim();

    if (!promptVal) return alert("Escribí primero el nombre del personaje.");

    pendingSubmission = {
      action: "SUBMIT_CHARACTER",
      playerId,
      prompt: promptVal,
      image: dataUrl
    };
    setPhonePanel("phone-wait");
    document.getElementById("phone-wait-msg").textContent = "⏳ Enviando personaje a la tele...";
    try {
      const state = await apiPost(roomCode, pendingSubmission);
      handlePhoneStateUpdate(state);
    } catch (e) {}
    return;
  }

  // Dibuja y Desvirtúa
  pendingSubmission = {
    action: "SUBMIT_STEP",
    chainOwnerId: currentChainOwnerId,
    round: currentPhoneRound,
    stepData: { type: "image", authorName: playerName, content: dataUrl }
  };
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "⏳ Enviando dibujo a la tele...";
  try {
    const state = await apiPost(roomCode, pendingSubmission);
    handlePhoneStateUpdate(state);
  } catch (e) {}
});

document.getElementById("btn-submit-guess").addEventListener("click", async () => {
  const guess = document.getElementById("phone-guess-input").value.trim();
  if (!guess) return alert("Escribí qué creés que es el dibujo.");

  pendingSubmission = {
    action: "SUBMIT_STEP",
    chainOwnerId: currentChainOwnerId,
    round: currentPhoneRound,
    stepData: { type: "text", authorName: playerName, content: guess }
  };
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "⏳ Enviando respuesta a la tele...";
  try {
    const state = await apiPost(roomCode, pendingSubmission);
    handlePhoneStateUpdate(state);
  } catch (e) {}
});

document.getElementById("btn-submit-number").addEventListener("click", async () => {
  const num = document.getElementById("phone-number-input").value.trim();
  if (!num) return alert("Escribí un número.");

  foreheadRevealed = false;
  updateForeheadUI();

  pendingSubmission = {
    action: "SUBMIT_NUMBER",
    playerId,
    numberValue: num
  };
  setPhonePanel("phone-wait");
  document.getElementById("phone-wait-msg").textContent = "⏳ Enviando número secreto...";
  try {
    const state = await apiPost(roomCode, pendingSubmission);
    handlePhoneStateUpdate(state);
  } catch (e) {}
});
