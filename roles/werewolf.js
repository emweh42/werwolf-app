import { db } from "../firebase-config.js";

export function getWolfHTML(players, votes, myPlayerId) {
    const fellowWolves = Object.entries(players)
        .filter(([id, p]) => p.alive && p.role === "Werwolf" && id !== myPlayerId)
        .map(([_, p]) => p.name);

    const voteCounts = {};
    Object.values(votes).forEach((targetId) => {
        voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
    });

    let html = `<p style="color:#e63946; font-weight:bold;">🐺 Werwolf-Jagd</p>`;
    if (fellowWolves.length > 0) {
        html += `<p style="font-size:0.85rem; color:#aaa; margin-top:4px;">Mit-Wölfe: <strong>${fellowWolves.join(", ")}</strong></p>`;
    }

    html += `<div style="display:flex; flex-direction:column; gap:8px; margin-top:12px;">`;
    for (let id in players) {
        if (players[id].alive && players[id].role !== "Werwolf") {
            const count = voteCounts[id] || 0;
            const isMyChoice = votes[myPlayerId] === id;
            html += `<button class="vote-btn" data-id="${id}" style="${isMyChoice ? 'border: 2px solid white;' : ''}">
                ${players[id].name} (${count} Stimmen) ${isMyChoice ? '✅' : ''}
            </button>`;
        }
    }
    return html + `</div>`;
}

export function attachWolfEvents(roomCode, myPlayerId) {
    document.querySelectorAll(".vote-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            db.ref(`rooms/${roomCode}/nightData/wolfVotes/${myPlayerId}`).set(btn.getAttribute("data-id"));
        });
    });
}
