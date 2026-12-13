import { db } from "../firebase-config.js";

let selectedIds = [];

export function renderPlayer(room) {
    const players = room.players;
    const lovers = room.lovers || [];
    const activeSelection = room.nightData?.cupidPreview || selectedIds;

    if (lovers.length === 2) {
        return `<p style="color:#f472b6;font-weight:bold;">💘 Amor</p>
                <p style="margin:12px 0;">Verkuppelt: <strong>${players[lovers[0]]?.name} & ${players[lovers[1]]?.name}</strong></p>
                <p style="font-size:0.85rem;color:#aaa;">Warte auf den Erzähler...</p>`;
    }

    let html = `<p style="color:#f472b6;font-weight:bold;">💘 Amor (Wähle 2 Personen)</p>`;
    for (let id in players) {
        if (players[id].alive) {
            const active = activeSelection.includes(id);
            html += `<button class="cupid-pick" data-id="${id}" style="margin-top:6px;${active ? 'border:2px solid #f472b6;' : ''}">
                ${active ? "💖" : "🤍"} ${players[id].name}
            </button>`;
        }
    }
    if (activeSelection.length === 2) {
        html += `<button id="btn-cupid-lock" style="background:#db2777;margin-top:12px;">💘 Paar verbinden & Fertig</button>`;
    }
    return html;
}

export function attachPlayer(roomCode, myId, room) {
    document.querySelectorAll(".cupid-pick").forEach((btn) => {
        btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-id");
            selectedIds = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id].slice(-2);
            document.getElementById("game-content").lastElementChild.scrollIntoView({ behavior: "smooth" });
            // Kurzes Neuzeichnen über Firebase-Dummy oder lokalen Trigger
            db.ref(`rooms/${roomCode}/nightData/cupidPreview`).set(selectedIds);
        });
    });

    const lockBtn = document.getElementById("btn-cupid-lock");
    if (lockBtn) {
        lockBtn.addEventListener("click", () => {
            const finalPair = room.nightData?.cupidPreview || selectedIds;
            db.ref(`rooms/${roomCode}`).update({ lovers: finalPair, "nightData/cupidPreview": null }).then(() => { selectedIds = []; });
        });
    }
}

export function renderHost(room) {
    const lovers = room.lovers || [];
    const status = lovers.length === 2
        ? `<p style="color:#f472b6;margin-bottom:12px;">✅ Liebespaar: <strong>${room.players[lovers[0]]?.name} & ${room.players[lovers[1]]?.name}</strong></p>`
        : `<p style="color:#aaa;margin-bottom:12px;">⏳ Amor wählt noch zwei Verliebte...</p>`;
    return status + `<button id="btn-next-phase">Weiter zum Liebespaar-Check ➡️</button>`;
}
