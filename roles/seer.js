import { db } from "../firebase-config.js";

export function getSeerHTML(players, checkedId, myPlayerId, settings = {}) {
    let html = `<p style="color:#4cc9f0; font-weight:bold;">🔮 Seherin</p>`;
    if (checkedId && players[checkedId]) {
        const target = players[checkedId];
        let visionText = "";

        if (settings.seerMode === "role") {
            visionText = `${target.name} ist: ${target.role}`;
        } else {
            // Gesinnung prüfen (Werwolf ist immer böse; Narr nur, wenn aktiviert und noch Narr)
            const isEvil = target.role === "Werwolf" || (target.role === "Narr" && settings.jesterIsEvil);
            visionText = isEvil
                ? `${target.name} ist: <span style="color:#e63946;">😈 BÖSE</span>`
                : `${target.name} ist: <span style="color:#4ade80;">😇 GUT</span>`;
        }

        return html + `
            <p style="margin-top:15px;">Deine Vision zeigt:</p>
            <h3 style="color:#4cc9f0; margin:10px 0;">${visionText}</h3>
            <p style="font-size:0.85rem; color:#aaa;">Warte auf den Erzähler...</p>
        `;
    }

    html += `<p style="font-size:0.9rem; margin:8px 0;">Wähle einen Spieler:</p>`;
    for (let id in players) {
        if (players[id].alive && id !== myPlayerId) {
            html += `<button class="seer-btn" data-id="${id}" style="margin-top:6px;">🔍 ${players[id].name}</button>`;
        }
    }
    return html;
}

export function attachSeerEvents(roomCode) {
    document.querySelectorAll(".seer-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            db.ref(`rooms/${roomCode}/nightData`).update({ seerChecked: btn.getAttribute("data-id") });
        });
    });
}

export function getHostSeerHTML(players, nightData) {
    const seerAlive = Object.values(players).some((p) => p.alive && p.role === "Seherin");
    if (!seerAlive) {
        return `<p style="color:#f59e0b; margin-bottom:12px;">💀 Die Seherin ist bereits tot (Phantom-Runde zur Tarnung).</p>
                <button id="btn-next-phase">Nächste Phase ➡️</button>`;
    }
    const checkedId = nightData?.seerChecked;
    const statusText = checkedId
        ? `<p style="color:#4ade80; margin-bottom:12px;">✅ Seherin hat <strong>${players[checkedId]?.name}</strong> geprüft!</p>`
        : `<p style="color:#aaa; margin-bottom:12px;">⏳ Seherin wählt noch...</p>`;
    return statusText + `<button id="btn-next-phase">Nächste Phase ➡️</button>`;
}

export const renderPlayer = (room, myId) => getSeerHTML(room.players, room.nightData?.seerChecked, myId, room.settings);
export const attachPlayer = (roomCode) => attachSeerEvents(roomCode);
export const renderHost = (room) => getHostSeerHTML(room.players, room.nightData);
