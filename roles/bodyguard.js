import { db } from "../firebase-config.js";

export function getBodyguardHTML(players, protectedId) {
    let html = `<p style="color:#38bdf8; font-weight:bold;">🛡️ Leibwächter</p>`;

    if (protectedId && players[protectedId]) {
        return html + `
            <p style="margin-top:15px;">Du beschützt heute Nacht:</p>
            <h3 style="color:#38bdf8; margin:10px 0;">🛡️ ${players[protectedId].name}</h3>
            <p style="font-size:0.85rem; color:#aaa;">Warte auf den Erzähler...</p>
        `;
    }

    html += `<p style="font-size:0.9rem; margin:8px 0;">Wen möchtest du vor den Werwölfen schützen?</p>`;
    for (let id in players) {
        if (players[id].alive) {
            html += `<button class="bodyguard-btn" data-id="${id}" style="margin-top:6px; background-color:#0284c7;">
                🛡️ ${players[id].name} schützen
            </button>`;
        }
    }
    return html;
}

export function attachBodyguardEvents(roomCode) {
    document.querySelectorAll(".bodyguard-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.getAttribute("data-id");
            db.ref(`rooms/${roomCode}/nightData`).update({ bodyguardProtected: targetId });
        });
    });
}

export function getHostBodyguardHTML(players, nightData) {
    const alive = Object.values(players).some((p) => p.alive && p.role === "Leibwächter");
    if (!alive) {
        return `<p style="color:#f59e0b; margin-bottom:12px;">💀 Der Leibwächter ist bereits tot (Phantom-Runde zur Tarnung).</p>
                <button id="btn-next-phase">Nächste Phase ➡️</button>`;
    }
    const protectedId = nightData?.bodyguardProtected;
    const statusText = protectedId && players[protectedId]
        ? `<p style="color:#38bdf8; margin-bottom:12px;">✅ Leibwächter schützt <strong>${players[protectedId].name}</strong>!</p>`
        : `<p style="color:#aaa; margin-bottom:12px;">⏳ Leibwächter wählt noch...</p>`;
    return statusText + `<button id="btn-next-phase">Nächste Phase ➡️</button>`;
}

export const renderPlayer = (room) => getBodyguardHTML(room.players, room.nightData?.bodyguardProtected);
export const attachPlayer = (roomCode) => attachBodyguardEvents(roomCode);
export const renderHost = (room) => getHostBodyguardHTML(room.players, room.nightData);
