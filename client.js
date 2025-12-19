const socket = io();
let myName = null;
let isEliminated = false;
let currentRoundNum = 1;

window.joinGame = function() {
    const input = document.getElementById("nameInput");
    if (!input || !input.value.trim()) return;
    myName = input.value.trim();
    socket.emit("registerPlayer", myName);
    document.getElementById("joinScreen").style.display = "none";
    
    const welcome = document.getElementById("welcomeScreen");
    if (welcome) {
        const joinCard = welcome.querySelector(".join-card");
        if(joinCard) joinCard.innerHTML = `<div class="welcome-text">¡Hola ${myName}!</div><div class="welcome-text">Vamos a jugar a</div><div class="title-glow">EL RIVAL MÁS DÉBIL</div>`;
        welcome.style.display = "flex";
        setTimeout(() => {
            welcome.style.display = "none";
            document.getElementById("gameScreen").style.display = "block";
            const header = document.getElementById("playerHeader");
            if(header) header.innerHTML = `<span style="color: #00d2ff; font-size: 22px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">${myName}</span><br><span style="color: #bdc3c7; font-size: 14px; display: block; margin-top: 5px;">ESTÁS JUGANDO A</span><h1 class="glow-title" style="font-size: 24px; margin: 5px 0;">EL RIVAL MÁS DÉBIL</h1>`;
        }, 4000);
    }
};

window.correct = () => {}; window.wrong = () => {}; window.bank = () => {}; window.setPhase = () => {}; window.eliminate = () => {};
socket.on("gameReset", () => location.reload());

socket.on("roundUpdate", (r) => {
    currentRoundNum = r;
    document.getElementById("round").textContent = (r === "FINAL") ? "GRAN FINAL" : `Ronda ${r}`;
    const statusEl = document.getElementById("statusMessage");
    if (statusEl && statusEl.style.display === "block") {
        statusEl.textContent = (r === "FINAL") ? "¡PREPÁRENSE PARA LA GRAN FINAL!" : `En breve comenzaremos con la Ronda ${r}`;
    }
});

// === CONTROL DE FASES ===
socket.on("phaseChanged", (phase) => {
    
    const els = {
        gameScreen: document.getElementById("gameScreen"),
        finalBoard: document.getElementById("finalVisualBoard"),
        elimDashboard: document.getElementById("eliminatedDashboard"),
        timesUp: document.getElementById("timesUpScreen"),
        intermission: document.getElementById("intermissionScreen"),
        bankInfo: document.getElementById("bankInfo"),
        ladder: document.getElementById("ladder"),
        statusMsg: document.getElementById("statusMessage"),
        playersDiv: document.getElementById("players"),
        timer: document.getElementById("timer"),
        finalIntro: document.getElementById("finalIntroScreen"),
        suddenDeath: document.getElementById("suddenDeathScreen"),
        winnerScreen: document.getElementById("winnerScreen")
    };

    const hideAll = () => {
        Object.values(els).forEach(el => { if(el) el.style.display = "none"; });
    };

    // --- PRIORIDADES MÁXIMAS (Bloquean todo) ---
    if (phase === "final_result") {
        hideAll();
        els.winnerScreen.style.display = "flex";
        return;
    }

    if (phase === "sudden_death_intro") {
        hideAll();
        els.suddenDeath.style.display = "flex";
        return;
    }

    if (phase === "final_intro") {
        hideAll();
        els.finalIntro.style.display = "flex";
        return;
    }

    // --- LIMPIEZA DE PANTALLAS ESPECIALES ---
    els.winnerScreen.style.display = "none";
    els.suddenDeath.style.display = "none";
    els.finalIntro.style.display = "none";

    // --- LÓGICA PARA ELIMINADOS (ESPECTADORES) ---
    if (isEliminated) {
        // Ocultamos el juego activo
        els.gameScreen.style.display = "none";
        
        if (phase === "elimination") {
            // Pantalla roja de "Eliminado"
            els.timesUp.style.display = "flex";
            els.elimDashboard.style.display = "none";
            els.bankInfo.style.display = "none";
            els.ladder.style.display = "none";
        } 
        else if (phase === "final") {
            // En la final ven el tablero de óvalos
            els.timesUp.style.display = "none";
            els.elimDashboard.style.display = "none";
            els.finalBoard.style.display = "flex";
            els.bankInfo.style.display = "none";
            els.ladder.style.display = "none";
        }
        else {
            // MODO ESPECTADOR ESTÁNDAR (Ver cuadro rojo + Dinero)
            els.timesUp.style.display = "none";
            els.finalBoard.style.display = "none";
            els.elimDashboard.style.display = "flex";
            
            // ¡AQUÍ ESTÁ LA CORRECCIÓN!: Mostrar dinero y escalera
            els.bankInfo.style.display = "flex";
            els.ladder.style.display = "flex";
        }
        return;
    }

    // --- LÓGICA PARA JUGADORES ACTIVOS ---
    els.elimDashboard.style.display = "none";
    if(phase !== "elimination") els.timesUp.style.display = "none";
    els.intermission.style.display = "none";
    els.playersDiv.style.display = "none";
    els.statusMsg.style.display = "none";

    if (phase === "questions") {
        els.gameScreen.style.display = "block";
        els.bankInfo.style.display = "flex";
        els.ladder.style.display = "flex";
        els.turnMsg.style.display = "block";
        els.timer.style.display = "block";
        els.finalBoard.style.display = "none";
    } 
    else if (phase === "final") {
        hideAll();
        els.finalBoard.style.display = "flex";
    }
    else if (phase === "times_up") {
        els.gameScreen.style.display = "block"; 
        
        // CORRECCIÓN AQUÍ: Forzamos el texto de TIEMPO cada vez que entramos a esta fase
        const title = els.timesUp.querySelector("h1");
        const sub = document.getElementById("timesUpSub");
        
        if (title) title.textContent = "¡TIEMPO!";
        if (sub) sub.textContent = "Es hora de votar...";
        
        els.timesUp.style.display = "flex";
        els.timer.style.display = "none";
        els.bankInfo.style.display = "none";
        els.ladder.style.display = "none";
    }
    else if (phase === "intermission") {
        els.intermission.style.display = "flex";
        els.bankInfo.style.display = "none";
        els.ladder.style.display = "none";
    }
    else if (phase === "voting") {
        els.gameScreen.style.display = "block";
        els.playersDiv.style.display = "flex";
        els.bankInfo.style.display = "none";
        els.ladder.style.display = "none";
    }
    else if (phase === "elimination") {
        els.timesUp.style.display = "flex";
    }
    else {
        // WAITING
        els.gameScreen.style.display = "block";
        els.bankInfo.style.display = "flex";
        els.ladder.style.display = "flex";
        els.timer.style.display = "none";
        if (els.statusMsg) {
            els.statusMsg.textContent = `En breve comenzaremos con la Ronda ${currentRoundNum}`;
            els.statusMsg.style.display = "block";
        }
    }
});

// === ACTUALIZACIÓN DE DATOS FINAL ===
socket.on("finalUpdate", stats => {
    // Rellenar Intro
    const p1Intro = document.getElementById("introP1");
    const p2Intro = document.getElementById("introP2");
    if(p1Intro) p1Intro.textContent = stats.p1.name;
    if(p2Intro) p2Intro.textContent = stats.p2.name;

    // Rellenar Tablero
    document.getElementById("fBoardP1Name").textContent = stats.p1.name;
    document.getElementById("fBoardP2Name").textContent = stats.p2.name;
    renderOvals("fBoardP1Ovals", stats.p1.history);
    renderOvals("fBoardP2Ovals", stats.p2.history);

    // Rellenar Ganador
    if (stats.winner) {
        document.getElementById("winnerNameDisplay").textContent = stats.winner;
        // Agregamos el signo de pesos y formateamos con comas si es un número grande (opcional pero se ve pro)
        document.getElementById("winnerAmountDisplay").textContent = `$${stats.bankedTotal}`;
        
        // Opcional: Si eres el ganador, tu celular vibra de emoción
        if (stats.winner === myName && navigator.vibrate) {
            navigator.vibrate([500, 200, 500, 200, 1000]);
        }
    }
});

function renderOvals(containerId, history) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = "";
    const totalSlots = Math.max(5, history.length + 1); 
    for (let i = 0; i < totalSlots; i++) {
        const oval = document.createElement("div");
        oval.className = "oval";
        if (i < history.length) {
            oval.classList.add(history[i] ? "correct" : "wrong");
        }
        container.appendChild(oval);
    }
}

// ... Resto de eventos estándar sin cambios ...
socket.on("turnUpdate", (currentPlayerName) => {
    // Hemos eliminado la alerta visual "ES TU TURNO"
    // Pero mantenemos la vibración (opcional) para que el jugador sepa que le toca sin ver un banner
    if (!isEliminated && currentPlayerName === myName) {
        if (navigator.vibrate) {
            navigator.vibrate(200); // Una vibración corta y sutil
        }
    }
});
socket.on("bankState", (state) => {
    document.getElementById("bankedTotal").textContent = `$${state.bankedTotal}`;
    document.getElementById("currentChain").textContent = `$${state.currentChainValue}`;
    const ladder = document.getElementById("ladder");
    if(ladder) {
        ladder.innerHTML = "";
        [...state.chain].reverse().forEach((amount, index) => {
            const originalIndex = state.chain.length - 1 - index;
            const step = document.createElement("div");
            step.className = "step";
            step.textContent = `$${amount}`;
            if (originalIndex === state.chainIndex) step.classList.add("active-step");
            if (originalIndex < state.chainIndex) step.classList.add("passed-step");
            ladder.appendChild(step);
        });
    }
});
socket.on("playersUpdated", (list) => {
    if (isEliminated) return;
    const pDiv = document.getElementById("players");
    if (pDiv) {
        pDiv.innerHTML = "<h3>¿Quién es el rival más débil?</h3>";
        list.forEach(name => {
            if (name === myName) return;
            const btn = document.createElement("button");
            btn.className = "vote-btn";
            btn.textContent = name;
            btn.onclick = () => {
                socket.emit("vote", name);
                const allBtns = pDiv.querySelectorAll("button");
                allBtns.forEach(b => { b.disabled = true; b.style.opacity = "0.5"; });
                pDiv.innerHTML += "<p style='margin-top:20px; color:#2ecc71'>Voto registrado.</p>";
            };
            pDiv.appendChild(btn);
        });
    }
});
socket.on("timerUpdate", t => { if (!isEliminated) document.getElementById("timer").textContent = `⏱ ${t}`; });
socket.on("playerEliminated", (name) => {
    const alertScreen = document.getElementById("timesUpScreen");
    const alertTitle = alertScreen.querySelector("h1");
    const alertSub = document.getElementById("timesUpSub");
    alertScreen.style.display = "flex";
    if (name === myName) {
        isEliminated = true;
        alertTitle.textContent = "¡OH NO!";
        alertSub.innerHTML = "Eres el rival más débil...<br>adiós ☹️";
        const finalMsg = document.getElementById("eliminatedFinalMsg");
        if(finalMsg) finalMsg.textContent = `${myName} fuiste el rival más débil de la Ronda ${currentRoundNum}`;
        document.getElementById("players").style.display = "none";
        document.getElementById("timer").style.display = "none";
        document.getElementById("statusMessage").style.display = "none";
        document.getElementById("turnMessage").style.display = "none";
        document.getElementById("playerHeader").style.display = "none";
        document.getElementById("bankInfo").style.display = "none";
        document.getElementById("ladder").style.display = "none";
        document.getElementById("gameScreen").style.display = "none"; 
    } else {
        alertTitle.textContent = "ELIMINADO";
        alertSub.textContent = `${name} ha sido el rival más débil`;
    }
});