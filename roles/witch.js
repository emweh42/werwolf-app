import { db } from "../firebase-config.js";

export function getWitchHTML(players, me, nightData, myPlayerId) {
    const victimId = nightData.finalWolfTarget;
    const victimName = victimId && players[victimId] ? players[victimId].name : "Niemand";
    let html = `<p style="color:#b5179e; font-weight:bold;">🧪 Hexe</p>`;

    if (nightData.witchDone) {
        if (nightData.witchSaved) {
            html += `<p style="color:#4ade80; margin:15px 0;">✅ Du hast <strong>${victimName}</strong> gerettet!</p>`;
        } else if (nightData.witchPoisonTarget) {
            html += `<p style="color:#f87171; margin:15px 0;">☠️ Du hast <strong>${players[nightData.witchPoisonTarget].name}</strong> vergiftet!</p>`;
        } else {
            html += `<p style="color:#aaa; margin:15px 0;">Du hast keinen Trank eingesetzt.</p>`;
        }
        return html + `<p style="font-size:0.85rem; color:#aaa;">Der Erzähler wurde benachrichtigt. Bitte warten...</p>`;
    }

    html += `<p style="margin:10px 0;">Opfer der Werwölfe: <strong style="color:#e63946;">${victimName}</strong></p>`;

    if (!me.healUsed && victimId) {
        html += `<button id="btn-witch-heal" style="background-color:#2a9d8f; margin-bottom:12px;">💚 Heiltrank (${victimName} retten)</button>`;
    } else {
        html += `<p style="font-size:0.85rem; color:#aaa; margin-bottom:10px;">Heiltrank nicht verfügbar.</p>`;
    }

    if (!me.poisonUsed) {
        html += `<p style="font-size:0.9rem; margin-bottom:6px;">Oder Gifttrank einsetzen:</p>`;
        for (let id in players) {
            if (players[id].alive && id !== myPlayerId) {
                html += `<button class="poison-btn" data-id="${id}" style="margin-top:6px;">☠️ ${players[id].name} vergiften</button>`;
            }
        }
    } else {
        html += `<p style="font-size:0.85rem; color:#aaa;">Gifttrank bereits verbraucht.</p>`;
    }

    html += `<button id="btn-witch-skip" style="background-color:#444; margin-top:15px;">⏭️ Nichts tun & Fertig</button>`;
    return html;
}

export function attachWitchEvents(roomCode, myPlayerId) {
    const healBtn = document.getElementById("btn-witch-heal");
    if (healBtn) {
        healBtn.addEventListener("click", () => {
            db.ref(`rooms/${roomCode}/nightData`).update({ witchSaved: true, witchDone: true });
            db.ref(`rooms/${roomCode}/players/${myPlayerId}`).update({ healUsed: true });
        });
    }

    document.querySelectorAll(".poison-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.getAttribute("data-id");
            db.ref(`rooms/${roomCode}/nightData`).update({ witchPoisonTarget: targetId, witchDone: true });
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
    const night = nightData || {};
    let statusText = `<p style="color:#aaa; margin-bottom:12px;">⏳ Hexe überlegt noch...</p>`;
    if (night.witchDone) {
        let info = "Kein Trank eingesetzt.";
        if (night.witchSaved) info = `Opfer (${players[night.finalWolfTarget]?.name}) geheilt!`;
        if (night.witchPoisonTarget) info = `${players[night.witchPoisonTarget]?.name} vergiftet!`;
        statusText = `<p style="color:#4ade80; margin-bottom:12px;">✅ Hexe ist fertig! (${info})</p>`;
    }
    return statusText + `<button id="btn-next-phase">Tag anbrechen lassen ☀️</button>`;
}
