import { db } from "../firebase-config.js";

export function getHunterHTML(players, myPlayerId) {
    let html = `
        <p style="color:#f59e0b; font-weight:bold; font-size:1.2rem;">🔫 Du bist gestorben – aber du bist der Jäger!</p>
        <p style="margin:10px 0;">Wähle sofort eine Person, die du mit in den Tod reißt:</p>
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:12px;">
    `;

    for (let id in players) {
        if (players[id].alive && id !== myPlayerId) {
            html += `<button class="hunter-shoot-btn" data-id="${id}" style="background-color:#d97706;">
                🎯 ${players[id].name} erschießen
            </button>`;
        }
    }
    return html + `</div>`;
}

export function attachHunterEvents(roomCode) {
    document.querySelectorAll(".hunter-shoot-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.getAttribute("data-id");
            db.ref(`rooms/${roomCode}`).update({ hunterTarget: targetId });
        });
    });
}

export function getHostHunterHTML(players, room) {
    const targetId = room.hunterTarget;
    if (targetId && players[targetId]) {
        return `
            <p style="color:#f59e0b; margin-bottom:12px;">🎯 Der Jäger schießt auf: <strong>${players[targetId].name}</strong>!</p>
            <button id="btn-confirm-hunter" style="background-color:#d97706;">💥 Schuss ausführen & Weiter</button>
        `;
    }
    return `<p style="color:#aaa; margin-bottom:12px;">⏳ Der Jäger ist gestorben und wählt sein letztes Opfer...</p>`;
}

export function resolveHunterShot(roomCode, room, checkWinCondition, startNight, applyHeartbreak) {
    const players = { ...room.players };
    const targetId = room.hunterTarget;
    const deadNames = room.lastNightDeaths ? [...room.lastNightDeaths] : new Array();

    if (targetId && players[targetId]?.alive) {
        players[targetId].alive = false;
        if (room.nextAfterHunter === "day") {
            const roleInfo = room.settings?.revealRolesOnDeath ? `, ${players[targetId].role}` : "";
            deadNames.push(`${players[targetId].name} (vom Jäger erschossen${roleInfo})`);
        }

        // Sofort prüfen, ob das Jäger-Opfer verliebt war -> Partner stirbt direkt mit!
        if (applyHeartbreak) {
            const grief = applyHeartbreak(players, room.lovers, room.settings);
            if (grief && room.nextAfterHunter === "day") {
                deadNames.push(grief.nameText);
            }
        }
    }

    const winMessage = checkWinCondition(players, room.lovers);
    if (winMessage) {
        db.ref(`rooms/${roomCode}`).update({
            players: players,
            lastNightDeaths: deadNames,
            hunterTarget: null,
            status: "game_over",
            winnerMessage: winMessage
        });
        return;
    }

    if (room.nextAfterHunter === "day") {
        db.ref(`rooms/${roomCode}`).update({
            players: players,
            lastNightDeaths: deadNames,
            dayVotes: null,
            hunterTarget: null,
            status: "day"
        });
    } else {
        const currentDay = room.dayCount || 1;
        db.ref(`rooms/${roomCode}`).update({
            players: players,
            hunterTarget: null,
            dayCount: currentDay + 1
        }).then(() => startNight(roomCode, players, room.settings, currentDay + 1));
    }
}

export const renderPlayer = (room, myId) => getHunterHTML(room.players, myId);
export const attachPlayer = (roomCode) => attachHunterEvents(roomCode);
export const renderHost = (room) => getHostHunterHTML(room.players, room);
