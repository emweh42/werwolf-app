import { db } from "../firebase-config.js";

export function getWitchHTML(players, me, nightData, myPlayerId, settings = {}) {
    const victimId = nightData.finalWolfTarget;
    const victimName = victimId && players[victimId] ? players[victimId].name : "Niemand";
    let html = `<p style="color:#b5179e; font-weight:bold;">🧪 Hexe</p>`;

    if (nightData.witchDone) {
        const actions = [];
        if (nightData.witchSaved) actions.push(`✅ Du hast <strong>${victimName}</strong> gerettet!`);
        if (nightData.witchPoisonTarget) actions.push(`☠️ Du hast <strong>${players[nightData.witchPoisonTarget].name}</strong> vergiftet!`);
        if (actions.length === 0) actions.push("Du hast keinen Trank eingesetzt.");

        return html + `<div style="margin:15px 0;">${actions.join("<br>")}</div><p style="font-size:0.85rem; color:#aaa;">Der Erzähler wurde benachrichtigt. Bitte warten...</p>`;
    }

    html += `<p style="margin:10px 0;">Opfer der Werwölfe: <strong style="color:#e63946;">${victimName}</strong></p>`;

    // Option 1: Heiltrank
    if (nightData.witchSaved) {
        html += `<p style="color:#4ade80; margin-bottom:10px;">✅ ${victimName} wurde geheilt!</p>`;
    } else if (!me.healUsed && victimId) {
        html += `<button id="btn-witch-heal" style="background-color:#2a9d8f; margin-bottom:12px;">💚 Heiltrank (${victimName} retten)</button>`;
    } else {
        html += `<p style="font-size:0.85rem; color:#aaa; margin-bottom:10px;">Heiltrank nicht verfügbar.</p>`;
    }

    // Option 2: Gifttrank
    if (nightData.witchPoisonTarget) {
        html += `<p style="color:#f87171; margin-bottom:10px;">☠️ ${players[nightData.witchPoisonTarget].name} wird vergiftet!</p>`;
    } else if (!me.poisonUsed) {
        html += `<p style="font-size:0.9rem; margin-bottom:6px;">Gifttrank einsetzen:</p>`;
        for (let id in players) {
            if (players[id].alive && id !== myPlayerId) {
                html += `<button class="poison-btn" data-id="${id}" style="margin-top:6px;">☠️ ${players[id].name} vergiften</button>`;
            }
        }
    } else {
        html += `<p style="font-size:0.85rem; color:#aaa;">Gifttrank bereits verbraucht.</p>`;
    }

    const doneLabel = (nightData.witchSaved || nightData.witchPoisonTarget) ? "✅ Zug beenden & Fertig" : "⏭️ Nichts tun & Fertig";
    html += `<button id="btn-witch-skip" style="background-color:#444; margin-top:15px;">${doneLabel}</button>`;
    return html;
}

export function attachWitchEvents(roomCode, myPlayerId, settings = {}) {
    const onePerNight = settings.witchOnePotionPerNight !== false;

    const healBtn = document.getElementById("btn-witch-heal");
    if (healBtn) {
        healBtn.addEventListener("click", () => {
            db.ref(`rooms/${roomCode}/nightData`).update({ witchSaved: true, witchDone: onePerNight });
            db.ref(`rooms/${roomCode}/players/${myPlayerId}`).update({ healUsed: true });
        });
    }

    document.querySelectorAll(".poison-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.getAttribute("data-id");
            db.ref(`rooms/${roomCode}/nightData`).update({ witchPoisonTarget: targetId, witchDone: onePerNight });
            db.ref(`rooms/${roomCode}/players/${myPlayerId}`).update({ poisonUsed: true });
        });
    });

    const skipBtn = document.getElementById("btn-witch-skip");
    if (skipBtn) {
        skipBtn.addEventListener("click", () => {
            db.ref(`rooms/${roomCode}/nightData`).update({ witchDone: true });
        });
    }
}

export function getHostWitchHTML(players, nightData) {
    const witchAlive = Object.values(players).some((p) => p.alive && p.role === "Hexe");
    if (!witchAlive) {
        return `<p style="color:#f59e0b; margin-bottom:12px;">💀 Die Hexe ist bereits tot (Phantom-Runde zur Tarnung).</p>
                <button id="btn-next-phase">Nächste Phase ➡️</button>`;
    }
    const night = nightData || {};
    let statusText = `<p style="color:#aaa; margin-bottom:12px;">⏳ Hexe überlegt noch...</p>`;
    if (night.witchDone) {
        const actions = [];
        if (night.witchSaved) actions.push(`Opfer (${players[night.finalWolfTarget]?.name}) geheilt`);
        if (night.witchPoisonTarget) actions.push(`${players[night.witchPoisonTarget]?.name} vergiftet`);
        const info = actions.length > 0 ? actions.join(" & ") : "Kein Trank eingesetzt";
        statusText = `<p style="color:#4ade80; margin-bottom:12px;">✅ Hexe ist fertig! (${info})</p>`;
    }
    return statusText + `<button id="btn-next-phase">Nächste Phase ➡️</button>`;
}

export const renderPlayer = (room, myId) => getWitchHTML(room.players, room.players[myId], room.nightData || {}, myId, room.settings);
export const attachPlayer = (roomCode, myId, room) => attachWitchEvents(roomCode, myId, room.settings);
export const renderHost = (room) => getHostWitchHTML(room.players, room.nightData);
