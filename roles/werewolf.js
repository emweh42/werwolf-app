import { db } from "../firebase-config.js";
import { saveHistorySnapshot } from "../history.js";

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

export function getHostWolfHTML(players, nightData) {
    const votes = nightData?.wolfVotes || {};
    let html = "<p><strong>Stimmen der Werwölfe:</strong></p><ul style='list-style:none; margin:8px 0;'>";
    for (let wolfId in votes) {
        html += `<li>🐺 ${players[wolfId]?.name} ➡️ <strong>${players[votes[wolfId]]?.name}</strong></li>`;
    }
    html += "</ul><p style='font-size:0.85rem; color:#aaa;'>Logge das finale Opfer ein:</p>";
    for (let id in players) {
        if (players[id].alive && players[id].role !== "Werwolf") {
            html += `<button class="lock-victim-btn" data-id="${id}" style="margin-top:6px;">🎯 ${players[id].name} fressen & Weiter</button>`;
        }
    }
    html += `<button class="lock-victim-btn" data-id="" style="background-color:#444; margin-top:10px;">⏭️ Niemanden fressen & Weiter</button>`;
    return html;
}

export function attachHostWolfEvents(roomCode, onNextPhase) {
    document.querySelectorAll(".lock-victim-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const victimId = btn.getAttribute("data-id") || null;
            db.ref(`rooms/${roomCode}`).once("value").then(async (s) => {
                await saveHistorySnapshot(roomCode, s.val());
                await db.ref(`rooms/${roomCode}/nightData`).update({ finalWolfTarget: victimId });
                const updated = await db.ref(`rooms/${roomCode}`).once("value");
                onNextPhase(updated.val());
            });
        });
    });
}

export const renderPlayer = (room, myId) => getWolfHTML(room.players, room.nightData?.wolfVotes || {}, myId);
export const attachPlayer = (roomCode, myId) => attachWolfEvents(roomCode, myId);
export const renderHost = (room) => getHostWolfHTML(room.players, room.nightData);
export const attachHost = (roomCode, onNextPhase) => attachHostWolfEvents(roomCode, onNextPhase);