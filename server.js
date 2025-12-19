const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const questionsList = require("./questions"); 

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

// VARIABLES
let currentRound = 1;
let players = []; 
let turnOrder = []; 
let turnIndex = 0;  
let stats = {}; 
let votes = {};
let detailedVotes = [];
let playerSockets = {};

let gamePhase = "waiting"; 

const chain = [1, 2, 5, 10, 20, 50, 100];
let chainIndex = -1;
let bankedTotal = 0;

let currentQuestionIndex = 0; 
const ROUND_TIME = 20; 
let timeLeft = ROUND_TIME;
let timerInterval = null;

// FINAL
let isFinal = false;
let finalStats = {
    p1: { name: "", score: 0, history: [] },
    p2: { name: "", score: 0, history: [] },
    winner: null,
    bankedTotal: 0,
    suddenDeathActive: false
};

// HELPERS
function getCurrentPlayer() {
  if (turnOrder.length === 0) return null;
  return turnOrder[turnIndex % turnOrder.length];
}

function advanceTurn() {
  if (turnOrder.length === 0) return;
  turnIndex = (turnIndex + 1) % turnOrder.length;
  io.emit("turnUpdate", getCurrentPlayer());
}

function emitNextQuestion() {
    if (currentQuestionIndex >= questionsList.length) currentQuestionIndex = 0; 
    const q = questionsList[currentQuestionIndex];
    io.emit("questionUpdate", q); 
}

function emitPhase() { io.emit("phaseChanged", gamePhase); }
function emitPlayers() { io.emit("playersUpdated", players); }
function emitRound() { io.emit("roundUpdate", currentRound); }

function emitBankState() {
  io.emit("bankState", {
    chain, chainIndex, currentChainValue: chainIndex >= 0 ? chain[chainIndex] : 0, bankedTotal
  });
}

function emitRanking() {
  const ranking = players.map(name => ({
    name,
    correct: stats[name]?.correct || 0,
    wrong: stats[name]?.wrong || 0,
    bankCount: stats[name]?.bankCount || 0,
    bankAmount: stats[name]?.bankAmount || 0
  }));
  io.emit("rankingUpdate", ranking);
  emitStatsAnalysis(); 
}

function emitStatsAnalysis() {
    if (players.length === 0) return;
    const sorted = [...players].sort((a, b) => {
        const statA = stats[a]; const statB = stats[b];
        if (statA.correct !== statB.correct) return statB.correct - statA.correct;
        if (statA.wrong !== statB.wrong) return statA.wrong - statB.wrong;
        return statB.bankAmount - statA.bankAmount;
    });
    io.emit("statsAnalysis", { strongest: sorted[0], weakest: sorted[sorted.length - 1] });
}

function emitFinalState() {
    finalStats.bankedTotal = bankedTotal; 
    io.emit("finalUpdate", finalStats);
}

// SOCKET
io.on("connection", (socket) => {
  socket.emit("phaseChanged", gamePhase);
  socket.emit("bankState", { chain, chainIndex, currentChainValue: chainIndex >= 0 ? chain[chainIndex] : 0, bankedTotal });
  
  if (gamePhase === "questions" || gamePhase === "final") {
      socket.emit("turnUpdate", getCurrentPlayer());
      socket.emit("questionUpdate", questionsList[currentQuestionIndex]);
  } else {
      socket.emit("turnUpdate", null); 
  }
  
  if(isFinal) emitFinalState();
  emitRanking();

  socket.on("registerPlayer", (name) => {
    if (!players.includes(name)) {
      players.push(name);
      turnOrder.push(name); 
      playerSockets[socket.id] = name; 
      if (!stats[name]) stats[name] = { correct: 0, wrong: 0, bankAmount: 0, bankCount: 0 };
      emitPlayers(); emitRanking();
    }
  });

  socket.on("resetGame", () => {
      currentRound = 1; players = []; turnOrder = []; turnIndex = 0;
      stats = {}; votes = {}; detailedVotes = []; playerSockets = {};
      gamePhase = "waiting"; chainIndex = -1; bankedTotal = 0;
      isFinal = false;
      finalStats = { p1: { name: "", score: 0, history: [] }, p2: { name: "", score: 0, history: [] }, winner: null, bankedTotal: 0, suddenDeathActive: false };
      io.emit("gameReset");
  });

  socket.on("setPhase", (phase) => {
    gamePhase = phase;
    emitPhase();
    if (phase === "questions") {
        emitNextQuestion();
        io.emit("turnUpdate", getCurrentPlayer());
        startTimer();
    } else {
        clearInterval(timerInterval);
    }
  });

  socket.on("correctAnswer", () => {
    if (isFinal) { handleFinalAnswer(true); } 
    else {
        const player = getCurrentPlayer();
        if (player && stats[player]) stats[player].correct++;
        if (chainIndex < chain.length - 1) chainIndex++;
        currentQuestionIndex++; emitNextQuestion(); emitBankState(); emitRanking(); advanceTurn(); 
    }
  });

  socket.on("wrongAnswer", () => {
    if (isFinal) { handleFinalAnswer(false); } 
    else {
        const player = getCurrentPlayer();
        if (player && stats[player]) stats[player].wrong++;
        chainIndex = -1; currentQuestionIndex++; emitNextQuestion(); emitBankState(); emitRanking(); advanceTurn(); 
    }
  });

  socket.on("bank", () => {
    if (isFinal) return; 
    const player = getCurrentPlayer();
    if (chainIndex >= 0) {
      const amount = chain[chainIndex];
      bankedTotal += amount;
      if (player && stats[player]) { stats[player].bankAmount += amount; stats[player].bankCount++; }
      chainIndex = -1; emitBankState(); emitRanking();
    }
  });

  socket.on("vote", (target) => {
    const voterName = playerSockets[socket.id];
    if (voterName && players.includes(voterName)) {
        votes[target] = (votes[target] || 0) + 1;
        const alreadyVoted = detailedVotes.find(v => v.voter === voterName);
        if (!alreadyVoted) detailedVotes.push({ voter: voterName, target: target });
        io.emit("votesUpdated", { counts: votes, details: detailedVotes });
    }
  });

  socket.on("eliminatePlayer", (name) => {
    players = players.filter(p => p !== name);
    turnOrder = turnOrder.filter(p => p !== name);
    if (turnIndex >= turnOrder.length) turnIndex = 0;
    votes = {}; detailedVotes = []; io.emit("playerEliminated", name);
    players.forEach(p => { if(stats[p]) { stats[p].correct=0; stats[p].wrong=0; stats[p].bankCount=0; stats[p].bankAmount=0; } });
    emitPlayers(); emitRanking(); 
    
    if (players.length === 2) {
        isFinal = true;
        currentRound = "FINAL";

        turnIndex = 0;

        emitRound();
        finalStats = {
            p1: { name: players[0], score: 0, history: [] },
            p2: { name: players[1], score: 0, history: [] },
            winner: null,
            bankedTotal: bankedTotal,
            suddenDeathActive: false
        };
        io.emit("turnUpdate", players[0]); 
        emitFinalState();
        gamePhase = "elimination"; 
        emitPhase();
        setTimeout(() => { gamePhase = "final_intro"; emitPhase(); }, 4000);
        clearInterval(timerInterval);
    } else {
        currentRound++; emitRound(); chainIndex = -1; timeLeft = Math.max(ROUND_TIME - ((currentRound-1) * 5), 10); 
        emitBankState(); gamePhase = "elimination"; emitPhase();
        setTimeout(() => { gamePhase = "waiting"; emitPhase(); io.emit("turnUpdate", null); }, 4000);
    }
  });
});

function startTimer() {
  if (isFinal) return; 
  clearInterval(timerInterval);
  timeLeft = Math.max(ROUND_TIME - ((currentRound - 1) * 5), 5); 
  timerInterval = setInterval(() => {
    timeLeft--; io.emit("timerUpdate", timeLeft);
    if (timeLeft <= 0) {
      clearInterval(timerInterval);
      gamePhase = "times_up"; emitPhase();
      setTimeout(() => { gamePhase = "intermission"; emitPhase(); }, 4000);
    }
  }, 1000);
}

// === LÓGICA DE FINAL CON GANE MATEMÁTICO ===
function handleFinalAnswer(isCorrect) {
    if (finalStats.winner) return;

    const currentPlayer = getCurrentPlayer();
    let pKey = (currentPlayer === finalStats.p1.name) ? 'p1' : 'p2';
    
    finalStats[pKey].history.push(isCorrect);
    if (isCorrect) finalStats[pKey].score++;
    
    const p1 = finalStats.p1;
    const p2 = finalStats.p2;

    let winnerFound = false;

    // --- ESCENARIO 1: PRIMERAS 5 RONDAS (Gane Matemático) ---
    // Si estamos dentro de los primeros 5 tiros
    if (p1.history.length <= 5 || p2.history.length <= 5) {
        
        // Tiros restantes para cada uno
        const p1Remaining = 5 - p1.history.length;
        const p2Remaining = 5 - p2.history.length;

        // Máximo puntaje posible que pueden alcanzar
        const p1MaxPossible = p1.score + Math.max(0, p1Remaining);
        const p2MaxPossible = p2.score + Math.max(0, p2Remaining);

        // CHEQUEO MATEMÁTICO:
        // Si P1 ya tiene más puntos que el máximo que P2 podría lograr: P1 Gana
        if (p1.score > p2MaxPossible) {
            declareWinner(p1.name);
            winnerFound = true;
        }
        // Si P2 ya tiene más puntos que el máximo que P1 podría lograr: P2 Gana
        else if (p2.score > p1MaxPossible) {
            declareWinner(p2.name);
            winnerFound = true;
        }
    }
    
    // --- ESCENARIO 2: MUERTE SÚBITA (Rondas > 5) ---
    // Solo entramos aquí si ambos ya tiraron al menos 5 veces
    else if (p1.history.length > 5 && p2.history.length > 5) {
        
        // Chequeo de Muerte Súbita: Deben haber tirado la misma cantidad de veces
        if (p1.history.length === p2.history.length) {
            if (p1.score > p2.score) { declareWinner(p1.name); winnerFound = true; }
            else if (p2.score > p1.score) { declareWinner(p2.name); winnerFound = true; }
        }
    }

    // --- ALERTA DE MUERTE SÚBITA ---
    // Si llegamos al tiro 5 de ambos, y hay empate, lanzamos la alerta
    if (!winnerFound && !finalStats.suddenDeathActive) {
        if (p1.history.length === 5 && p2.history.length === 5 && p1.score === p2.score) {
             finalStats.suddenDeathActive = true;
             gamePhase = "sudden_death_intro";
             emitPhase();
             setTimeout(() => {
                 gamePhase = "final"; 
                 emitPhase();
             }, 4000);
        }
    }

    emitFinalState();
    
    if (!winnerFound) {
        currentQuestionIndex++; emitNextQuestion(); advanceTurn();
    }
}

function declareWinner(name) {
    finalStats.winner = name;
    finalStats.bankedTotal = bankedTotal;
    gamePhase = "final_result"; 
    emitPhase();
}

server.listen(3000, () => {
  console.log("Servidor listo en http://localhost:3000");
});

const PORT = process.env.PORT || 3000; // Usa el puerto de la nube o el 3000 local

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);
});