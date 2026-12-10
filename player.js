import { db } from "./firebase-config.js";
import { showScreen } from "./helpers.js";
import { getWolfHTML, attachWolfEvents } from "./roles/werewolf.js";
import { getSeerHTML, attachSeerEvents } from "./roles/seer.js";
import { getWitchHTML, attachWitchEvents } from "./roles/witch.js";
import { getHunterHTML, attachHunterEvents } from "./roles/hunter.js";

let currentRoomCode = null;
let myPlayerId = null;
let isRoleVisible = false;
let isPlayerListVisible = false;

export function setupPlayer() {
    document.getElementById("btn-join-game").addEventListener("click", joinRoom);
}

function joinRoom() {
    const playerName = document.getElementById("input-player-name").value.trim();
    const roomCode = document.getElementById("input-room-code").value.trim().toUpperCase();

    if (playerName === "" || roomCode.length !== 4) {
        return alert("Bitte gib deinen Namen und den 4-stelligen Code ein!");
    }

    db.ref("rooms/" + roomCode).once("value").then((snapshot) => {
        if (!snapshot.exists()) return alert("Diesen Raum-Code gibt es nicht!");

        const newPlayerRef = db.ref(`rooms/${roomCode}/players`).push();
        myPlayerId = newPlayerRef.key;
        currentRoomCode = roomCode;

        newPlayerRef.set({ name: playerName, alive: true }).then(() => {
            document.getElementById("display-player-name").textContent = playerName;
            document.getElementById("player-room-code").textContent = roomCode;
            showScreen("player-lobby-screen");
            listenToRoom(roomCode);
        });
    });
}

function listenToRoom(roomCode) {
    db.ref(`rooms/${roomCode}`).on("value", (snapshot) => {
        const room = snapshot.val();
        if (!room || room.status === "lobby") return;
        showScreen("game-screen");
        renderPlayerScreen(room);
    });
}

// Einklappbare Kopfleiste: Eigene Rolle + Spielerliste (Status)
function getTopBarHTML(me, players) {
    let playerListHTML = "";
    if (isPlayerListVisible) {
        playerListHTML = `<ul style="list-style:none; text-align:left; margin-top:10px; font-size:0.9rem;">`;
        for (let id in players) {
            const p = players[id];
            playerListHTML += `<li style="padding:3px 0; color:${p.alive ? '#f5f5f5' : '#777'};">
                ${p.alive ? "❤️" : "💀"} ${p.name}
            </li>`;
        }
        playerListHTML += `</ul>`;
    }

    return `
        <div style="background:#262626; padding:10px; border-radius:8px; margin-bottom:15px; display:flex; flex-direction:column; gap:8px;">
            <button id="btn-toggle-role" style="background:#333; padding:8px; font-size:0.9rem;">
                ${isRoleVisible ? "🙈 Rolle verstecken" : "👁️ Meine Rolle anzeigen"}
            </button>
            ${isRoleVisible ? `<p style="font-size:1.1rem;">Deine Rolle: <strong style="color:#e63946;">${me.role}</strong></p>` : ""}
            
            <button id="btn-toggle-players" style="background:#333; padding:8px; font-size:0.9rem;">
                ${isPlayerListVisible ? "🔼 Spielerliste ausblenden" : "👥 Spielerliste anzeigen"}
            </button>
            ${playerListHTML}
        </div>
    `;
}

function renderPlayerScreen(room) {
    const content = document.getElementById("game-content");
    const title = document.getElementById("game-phase-title");
    const players = room.players;
    const me = players[myPlayerId];

    let bodyHTML = getTopBarHTML(me, players);

    // Wenn die Jäger-Rache aktiv ist
    if (room.status === "hunter_revenge") {
        title.textContent = "🔫 Letzter Schuss!";
        if (me.role === "Jäger" && !me.alive) {
            bodyHTML += getHunterHTML(players, myPlayerId);
            content.innerHTML = bodyHTML;
            attachCommonEvents(room);
            attachHunterEvents(currentRoomCode);
        } else {
            bodyHTML += `<h2 style="margin:20px 0;">😱 Der Jäger zielt...</h2><p style="color:#aaa;">Der Jäger ist gestorben und wählt sein letztes Opfer!</p>`;
            content.innerHTML = bodyHTML;
            attachCommonEvents(room);
        }
        return;
    }

    // Normale Ansicht für bereits ausgeschiedene Spieler
    if (!me.alive && room.status !== "game_over") {
        title.textContent = "💀 Ausgeschieden";
        bodyHTML += `<p style="color:#aaa;">Du bist ausgeschieden. Bitte verrate niemandem etwas!</p>`;
        if (room.status === "day_reveal") bodyHTML += getVoteRevealHTML(players, room.dayVotes || {});
        content.innerHTML = bodyHTML;
        attachCommonEvents(room);
        return;
    }


    if (room.status === "night_wolves") {
        title.textContent = "🌙 Nacht";
        bodyHTML += me.role === "Werwolf" ? getWolfHTML(players, room.nightData?.wolfVotes || {}, myPlayerId) : getSleepHTML();
    } else if (room.status === "night_seer") {
        title.textContent = "🌙 Nacht";
        bodyHTML += me.role === "Seherin" ? getSeerHTML(players, room.nightData?.seerChecked, myPlayerId) : getSleepHTML();
    } else if (room.status === "night_witch") {
        title.textContent = "🌙 Nacht";
        bodyHTML += me.role === "Hexe" ? getWitchHTML(players, me, room.nightData || {}, myPlayerId) : getSleepHTML();
    } else if (room.status === "day") {
        title.textContent = "☀️ Tag (Geheime Wahl)";
        bodyHTML += getSecretDayVoteHTML(players, room.lastNightDeaths || [], room.dayVotes || {});
    } else if (room.status === "day_reveal") {
        title.textContent = "⚖️ Wahlergebnis";
        bodyHTML += getVoteRevealHTML(players, room.dayVotes || {});
    } else if (room.status === "game_over") {
        title.textContent = "🏆 Spielende";
        let rolesHTML = `<ul style="list-style:none; text-align:left; background:#262626; padding:12px; border-radius:8px; margin:15px 0;">`;
        for (let id in players) {
            const p = players[id];
            const icon = p.alive ? "❤️" : "💀";
            rolesHTML += `<li style="padding:4px 0;">${icon} <strong>${p.name}:</strong> ${p.role}</li>`;
        }
        rolesHTML += `</ul>`;

        bodyHTML = `
            <h2 style="color:#4ade80; margin:15px 0;">${room.winnerMessage}</h2>
            <h3>🎭 Rollen-Auflösung:</h3>
            ${rolesHTML}
            <p style="color:#aaa; font-size:0.9rem;">Warte auf den Spielleiter für eine neue Runde.</p>
        `;
    }

    content.innerHTML = bodyHTML;
    attachCommonEvents(room);

    // Rollenspezifische Events anhängen
    if (me.alive) {
        if (room.status === "night_wolves" && me.role === "Werwolf") attachWolfEvents(currentRoomCode, myPlayerId);
        if (room.status === "night_seer" && me.role === "Seherin") attachSeerEvents(currentRoomCode);
        if (room.status === "night_witch" && me.role === "Hexe") attachWitchEvents(currentRoomCode, myPlayerId);
        if (room.status === "day") attachDayVoteEvents();
    }
}

function getSleepHTML() {
    return `<h2 style="margin:20px 0;">😴 Du schläfst...</h2><p style="color:#aaa;">Schließe die Augen und warte auf den Erzähler.</p>`;
}

// Geheime Tag-Abstimmung (zeigt KEINE Stimmenzahlen der anderen an!)
function getSecretDayVoteHTML(players, deaths, dayVotes) {
    const deathText = deaths.length > 0
        ? `<p style="color:#e63946; margin:10px 0;">💀 Heute Nacht gestorben: <strong>${deaths.join(", ")}</strong></p>`
        : `<p style="color:#4ade80; margin:10px 0;">🎉 Niemand ist heute Nacht gestorben!</p>`;

    let html = `<h2 style="margin: 8px 0;">Dorfgericht</h2>${deathText}`;
    html += `<p style="font-size:0.9rem; color:#aaa; margin-bottom:10px;">Geheime Abstimmung – wähle deinen Verdächtigen:</p>`;
    html += `<div style="display:flex; flex-direction:column; gap:8px;">`;

    for (let id in players) {
        if (players[id].alive) {
            const isMyChoice = dayVotes[myPlayerId] === id;
            html += `<button class="day-vote-btn" data-id="${id}" style="${isMyChoice ? 'border: 2px solid white;' : ''}">
                ⚖️ ${players[id].name} ${isMyChoice ? '✅ (Deine Wahl)' : ''}
            </button>`;
        }
    }
    return html + `</div>`;
}

// Öffentliche Enthüllung aller Stimmen gruppiert nach Kandidat
function getVoteRevealHTML(players, dayVotes) {
    const livingIds = Object.keys(players).filter((id) => players[id].alive);
    const votersByTarget = {};
    livingIds.forEach((id) => { votersByTarget[id] = new Array(); });

    for (let voterId in dayVotes) {
        const targetId = dayVotes[voterId];
        if (votersByTarget[targetId]) {
            votersByTarget[targetId].push(players[voterId]?.name || "?");
        }
    }

    // Nach meisten Stimmen sortieren
    livingIds.sort((a, b) => votersByTarget[b].length - votersByTarget[a].length);

    let html = `<h3 style="margin-bottom:10px;">📢 Wahlergebnis:</h3>`;
    html += `<ul style="list-style:none; text-align:left; background:#262626; padding:12px; border-radius:8px;">`;
    livingIds.forEach((id) => {
        const voters = votersByTarget[id];
        const voterNames = voters.length > 0
            ? ` <span style="color:#aaa; font-size:0.85rem;">(${voters.join(", ")})</span>`
            : "";
        html += `<li style="padding:4px 0;"><strong>${players[id].name}:</strong> ${voters.length} Stimmen${voterNames}</li>`;
    });
    return html + `</ul><p style="font-size:0.85rem; color:#aaa; margin-top:12px;">Der Erzähler verkündet nun das Urteil...</p>`;
}

function attachCommonEvents(room) {
    const roleBtn = document.getElementById("btn-toggle-role");
    if (roleBtn) roleBtn.addEventListener("click", () => { isRoleVisible = !isRoleVisible; renderPlayerScreen(room); });

    const listBtn = document.getElementById("btn-toggle-players");
    if (listBtn) listBtn.addEventListener("click", () => { isPlayerListVisible = !isPlayerListVisible; renderPlayerScreen(room); });
}

function attachDayVoteEvents() {
    document.querySelectorAll(".day-vote-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            db.ref(`rooms/${currentRoomCode}/dayVotes/${myPlayerId}`).set(btn.getAttribute("data-id"));
        });
    });
}
