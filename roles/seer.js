import { db } from "../firebase-config.js";

export function getSeerHTML(players, checkedId, myPlayerId) {
    let html = `<p style="color:#4cc9f0; font-weight:bold;">🔮 Seherin</p>`;
    if (checkedId && players[checkedId]) {
        return html + `
            <p style="margin-top:15px;">Deine Vision zeigt:</p>
            <h3 style="color:#4cc9f0; margin:10px 0;">${players[checkedId].name} ist: ${players[checkedId].role}</h3>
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
