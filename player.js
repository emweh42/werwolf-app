import { db } from "./firebase-config.js";
import { showScreen, saveSession, clearSession, buildVoteSummary, escapeHTML } from "./helpers.js";
import { ROLES_REGISTRY } from "./roles/registry.js";
import { reconnectHost, setupHostPresence } from "./host-lobby.js";

let currentRoomCode = null;
let myPlayerId = null;
let isRoleVisible = false;
let isPlayerListVisible = false;

const myTabToken = Math.random().toString(36).substring(2); // Einmalige ID nur für diesen einen Tab

export function setupPlayer() {
    document.getElementById("btn-join-game").addEventListener("click", joinRoom);
    document.getElementById("btn-player-leave-lobby").addEventListener("click", () => {
        if (!confirm("Möchtest du den Warteraum wirklich verlassen?")) return;
        const playerRef = db.ref(`rooms/${currentRoomCode}/players/${myPlayerId}`);
        playerRef.onDisconnect().cancel().then(() => {
            return playerRef.remove();
        }).then(() => {
            clearSession();
            location.reload();
        });
    });
}

export function reconnectPlayer(roomCode, playerId) {
    db.ref(`rooms/${roomCode}`).once("value").then((snapshot) => {
        const room = snapshot.val();
        if (!room || !room.players || !room.players[playerId]) {
            clearSession();
            return;
        }
        currentRoomCode = roomCode;
        myPlayerId = playerId;
        setupPresence(roomCode, myPlayerId);

        if (room.status === "lobby") {
            document.getElementById("display-player-name").textContent = room.players[playerId].name;
            document.getElementById("player-room-code").textContent = roomCode;
            showScreen("player-lobby-screen");
            listenToRoom(roomCode);
        } else {
            showScreen("game-screen");
            renderPlayerScreen(room);
            listenToRoom(roomCode);
        }
    });
}

// Überwacht die Live-Verbindung des Spielers mit Firebase
function setupPresence(roomCode, playerId) {
    const playerRef = db.ref(`rooms/${roomCode}/players/${playerId}`);
    playerRef.child("activeTab").off();

    db.ref(".info/connected").on("value", async (snap) => {
        if (snap.val() === true) {
            const roomSnap = await db.ref(`rooms/${roomCode}/status`).once("value");
            await playerRef.onDisconnect().cancel();
            if (roomSnap.val() === "lobby") {
                playerRef.onDisconnect().remove();
            } else {
                playerRef.onDisconnect().update({ online: false });
            }
            playerRef.update({ online: true, claimable: false, activeTab: myTabToken });
        }
    });

    // Wenn ein zweiter Tab desselben Spielers geöffnet wird -> alten Tab freundlich sperren!
    playerRef.child("activeTab").on("value", (snap) => {
        if (snap.val() && snap.val() !== myTabToken) {
            alert("Du hast dieses Spiel in einem anderen Tab geöffnet. Dieser Tab wird getrennt.");
            clearSession();
            location.reload();
        }
    });
}


function joinRoom() {
    const rawName = document.getElementById("input-player-name").value.trim();
    const playerName = escapeHTML(rawName);
    const roomCode = document.getElementById("input-room-code").value.trim().toUpperCase();

    if (playerName === "" || roomCode.length !== 4) {
        return alert("Bitte gib deinen Namen und den 4-stelligen Code ein!");
    }

    db.ref("rooms/" + roomCode).once("value").then((snapshot) => {
        const room = snapshot.val();
        if (!room || !room.status) {
            if (room) db.ref("rooms/" + roomCode).remove();
            return alert("Diesen Raum-Code gibt es nicht!");
        }

        // Ist der Host gerade getrennt? Dann Wiedereinstieg als Host anbieten!
        if (room.hostOnline === false) {
            if (confirm("Der Spielleiter hat die Verbindung verloren. Möchtest du als Spielleiter (Host) wieder einsteigen?")) {
                saveSession({ role: "host", roomCode: roomCode });
                reconnectHost(roomCode);
                return;
            }
        }

        // Prüfen, ob das Spiel schon läuft
        if (room.status !== "lobby") {
            const players = room.players || {};
            // Gibt es einen Platz, den der Host zum Übernehmen freigegeben hat?
            const claimableEntry = Object.entries(players).find(([_, p]) => p.claimable === true);

            if (!claimableEntry) {
                return alert("Dieses Spiel läuft bereits und ist voll!");
            }

            // Freigegebenen Platz übernehmen!
            const [claimedId, claimedPlayer] = claimableEntry;
            if (!confirm(`Möchtest du den freien Platz von "${claimedPlayer.name}" übernehmen?`)) return;

            myPlayerId = claimedId;
            currentRoomCode = roomCode;
            saveSession({ role: "player", roomCode: roomCode, playerId: myPlayerId });

            db.ref(`rooms/${roomCode}/players/${myPlayerId}`).update({
                name: playerName,
                online: true,
                claimable: false,
                activeTab: myTabToken
            }).then(() => {
                setupPresence(roomCode, myPlayerId);
                showScreen("game-screen");
                listenToRoom(roomCode);
            });
            return;
        }

        // Normaler Beitritt in der Lobby
        const newPlayerRef = db.ref(`rooms/${roomCode}/players`).push();
        myPlayerId = newPlayerRef.key;
        currentRoomCode = roomCode;
        saveSession({ role: "player", roomCode: roomCode, playerId: myPlayerId });

        newPlayerRef.set({ name: playerName, alive: true, online: true }).then(() => {
            setupPresence(roomCode, myPlayerId); // Erst NACH dem Speichern des Namens starten!
            document.getElementById("display-player-name").textContent = playerName;
            document.getElementById("player-room-code").textContent = roomCode;
            showScreen("player-lobby-screen");
            listenToRoom(roomCode);
        });

    });
}

function listenToRoom(roomCode) {
    db.ref(`rooms/${roomCode}`).off();
    db.ref(`rooms/${roomCode}`).on("value", (snapshot) => {
        const room = snapshot.val();
        if (!room) {
            db.ref(`rooms/${roomCode}/players/${myPlayerId}`).onDisconnect().cancel().finally(() => {
                alert("Der Spielleiter hat den Raum geschlossen.");
                clearSession();
                location.reload();
            });
            return;
        }
        if (!room.players || !room.players[myPlayerId]) {
            db.ref(`rooms/${roomCode}/players/${myPlayerId}`).onDisconnect().cancel().finally(() => {
                alert("Du wurdest vom Spielleiter aus dem Raum entfernt.");
                clearSession();
                location.reload();
            });
            return;
        }

        // Wenn der Host "Nochmal spielen" drückt -> zurück in den Warteraum!
        if (room.status === "lobby") {
            isRoleVisible = false;
            isPlayerListVisible = false;
            if (room.players && room.players[myPlayerId]) {
                document.getElementById("display-player-name").textContent = room.players[myPlayerId].name;
                document.getElementById("player-room-code").textContent = roomCode;
            }
            showScreen("player-lobby-screen");
            return;
        }
        const playerRef = db.ref(`rooms/${roomCode}/players/${myPlayerId}`);
        playerRef.onDisconnect().cancel().then(() => {
            playerRef.onDisconnect().update({ online: false });
        });
        showScreen("game-screen");
        renderPlayerScreen(room);
    });
}

function getTopBarHTML(me, players, settings, initialRoles, lovers) {
    let playerListHTML = "";
    let partnerHTML = "";
    if (isRoleVisible && lovers && lovers.includes(myPlayerId)) {
        const partnerId = lovers.find((id) => id !== myPlayerId);
        const partnerName = players[partnerId]?.name || "?";
        partnerHTML = `\n💘 Verliebt in: ${partnerName}`;
    }
    if (isPlayerListVisible) {
        playerListHTML = `<ul style="list-style:none; text-align:left; margin-top:10px; font-size:0.9rem;">`;
        for (let id in players) {
            const p = players[id];
            const roleInfo = (!p.alive && settings?.revealRolesOnDeath) ? ` (${p.role})` : "";
            playerListHTML += `<li style="padding:3px 0; color:${p.alive ? '#f5f5f5' : '#777'};">${p.alive ? "❤️" : "💀"} ${p.name}${roleInfo}</li>`;
        }
        playerListHTML += `</ul>`;

        // NEU: Übersicht aller Rollen im Spiel (Werwölfe -> Dorfbewohner -> Sonderrollen, untereinander)
        if (initialRoles) {
            const roleNames = Object.keys(initialRoles).sort((a, b) => {
                if (a === "Werwolf") return -1;
                if (b === "Werwolf") return 1;
                if (a === "Dorfbewohner") return -1;
                if (b === "Dorfbewohner") return 1;
                return a.localeCompare(b); // Restliche Sonderrollen alphabetisch
            });

            let rolesListHTML = "";
            roleNames.forEach((roleName) => {
                const count = initialRoles[roleName];
                const icon = ROLES_REGISTRY[roleName]?.icon || "🧑‍🌾";
                const label = (roleName === "Werwolf" && count > 1) ? "Werwölfe" : roleName;
                rolesListHTML += `<div style="padding: 2px 0;">${icon} ${count} ${label}</div>`;
            });

            playerListHTML += `
                <div style="border-top:1px solid #444; margin-top:8px; padding-top:8px; text-align:left; font-size:0.85rem; color:#ccc;">
                    <strong style="display:block; margin-bottom:4px;">🎭 Rollen im Spiel:</strong>
                    ${rolesListHTML}
                </div>
            `;
        }

        playerListHTML += `
            <button id="btn-player-leave-game" style="background:#7f1d1d; color:#fca5a5; font-size:0.8rem; padding:8px; margin-top:10px; width:100%;">
                🚪 Laufendes Spiel verlassen
            </button>
        `;
    }

    return `
        <div style="background:#262626; padding:10px; border-radius:8px; margin-bottom:15px; display:flex; flex-direction:column; gap:8px;">
            <button id="btn-toggle-role" style="background:#333; padding:8px; font-size:0.9rem;">
                ${isRoleVisible ? "🙈 Rolle verstecken" : "👁️ Meine Rolle anzeigen"}
            </button>
            ${ isRoleVisible ? `<p style="font-size:1.1rem;">Deine Rolle: <strong style="color:#e63946;">${ me. role}</strong>${ partnerHTML}${ me. wasJester ? `<br><span style="font-size:0.85rem; color:#aaa;">(Tag 1 ist vorbei – du spielst jetzt für das Dorf!)</span>` : ""}</p>` : ""}
            <button id="btn-toggle-players" style="background:#333; padding:8px; font-size:0.9rem;">
                ${isPlayerListVisible ? "🔼 Spielerliste ausblenden" : "👥 Spielerliste & Rollen anzeigen"}
            </button>
            ${playerListHTML}
        </div>
    `;
}

async function renderPlayerScreen(room) {
    const content = document.getElementById("game-content");
    const title = document.getElementById("game-phase-title");
    document.getElementById("game-room-code").textContent = currentRoomCode;
    const players = room.players;
    const me = players[myPlayerId];

    let bodyHTML = getTopBarHTML(me, players, room.settings, room.initialRoles, room.lovers);

    if (room.hostOnline === false && room.status !== "game_over") {
        bodyHTML += `
            <div style="background:#78350f; border:2px solid #f59e0b; padding:10px; border-radius:8px; margin-bottom:12px;">
                <p style="font-weight:bold; color:#fde047;">⚠️ Verbindung zum Spielleiter unterbrochen</p>
                <p style="font-size:0.85rem;">Bitte warten, bis der Spielleiter wieder da ist...</p>
            </div>
        `;
    }

    // 1. Jäger-Rache (Sonderunterbrechung)
    if (room.status === "hunter_revenge") {
        title.textContent = "🔫 Letzter Schuss!";
        if (me.role === "Jäger" && !me.alive) {
            const mod = await import("./roles/hunter.js");
            content.innerHTML = bodyHTML + mod.renderPlayer(room, myPlayerId);
            attachCommonEvents(room);
            mod.attachPlayer(currentRoomCode);
        } else {
            content.innerHTML = bodyHTML + `<h2 style="margin:20px 0;">😱 Der Jäger zielt...</h2><p style="color:#aaa;">Der Jäger wählt sein letztes Opfer!</p>`;
            attachCommonEvents(room);
        }
        return;
    }

    // 2. Ausgeschiedene Spieler
    if (!me.alive && room.status !== "game_over") {
        title.textContent = "💀 Ausgeschieden";
        bodyHTML += `<p style="color:#aaa;">Du bist ausgeschieden. Bitte verrate niemandem etwas!</p>`;
        if (room.status === "day_reveal") bodyHTML += buildVoteSummary(players, room.dayVotes, "📢 Wahlergebnis:");
        content.innerHTML = bodyHTML;
        attachCommonEvents(room);
        return;
    }

    if (room.status === "night_lovers") {
        title.textContent = "💘 Liebespaar-Check";
        const lovers = room.lovers || [];
        if (lovers.includes(myPlayerId)) {
            const partnerId = lovers.find((id) => id !== myPlayerId);
            bodyHTML += `<h2 style="color:#f472b6;margin:15px 0;">💘 Du bist verliebt!</h2>
                         <p>Dein Partner ist: <strong>${players[partnerId]?.name}</strong></p>
                         <p style="font-size:0.85rem;color:#aaa;margin-top:8px;">Ihr gewinnt nur noch gemeinsam zu zweit!</p>`;
        } else {
            bodyHTML += `<h2 style="margin:20px 0;">💤 Du bist nicht verliebt</h2>
                         <p style="color:#aaa;">Schließe wieder die Augen und warte auf den Erzähler.</p>`;
        }
        content.innerHTML = bodyHTML;
        attachCommonEvents(room);
        return;
    }

    if (room.status === "night_intro") {
        title.textContent = "🌙 Nacht";
        bodyHTML += `
            <h2 style="margin: 15px 0;">😴 Das Dorf schläft ein...</h2>
            <p style="color:#aaa;">Schließe die Augen und warte auf die Anweisungen des Erzählers.</p>
        `;
        content.innerHTML = bodyHTML;
        attachCommonEvents(room);
        return;
    }

    // 3. Dynamische Nacht-Phasen über die Registry!
    const myRoleConfig = ROLES_REGISTRY[me.role];
    if (room.status.startsWith("night_")) {
        title.textContent = "🌙 Nacht";
        if (myRoleConfig && myRoleConfig.nightPhase === room.status) {
            const mod = await import(myRoleConfig.modulePath);
            content.innerHTML = bodyHTML + mod.renderPlayer(room, myPlayerId);
            attachCommonEvents(room);
            if (mod.attachPlayer) mod.attachPlayer(currentRoomCode, myPlayerId, room);
        } else {
            content.innerHTML = bodyHTML + `<h2 style="margin:20px 0;">😴 Du schläfst...</h2><p style="color:#aaa;">Schließe die Augen und warte auf den Erzähler.</p>`;
            attachCommonEvents(room);
        }
        return;
    }

    // 4. Morgen-Spannung, Tag, Wahlergebnis & Spielende
    if (room.status === "morning_intro") {
        title.textContent = "🌅 Der Morgen graut";
        bodyHTML += `
            <h2 style="margin: 15px 0;">👀 Das Dorf wacht auf!</h2>
            <p style="color:#aaa;">Alle öffnen die Augen. Hört dem Erzähler gespannt zu, was heute Nacht geschehen ist...</p>
        `;
    } else if (room.status === "day") {
        title.textContent = "☀️ Tag (Geheime Wahl)";
        bodyHTML += getSecretDayVoteHTML(players, room.lastNightDeaths || [], room.dayVotes || {});
    } else if (room.status === "day_reveal") {
        title.textContent = "⚖️ Wahlergebnis";
        bodyHTML += buildVoteSummary(players, room.dayVotes, "📢 Wahlergebnis:");
    } else if (room.status === "game_over") {
        title.textContent = "🏆 Spielende";
        let rolesHTML = `<ul style="list-style:none; text-align:left; background:#262626; padding:12px; border-radius:8px; margin:15px 0;">`;
        for (let id in players) {
            const p = players[id];
            rolesHTML += `<li style="padding:4px 0;">${p.alive ? "❤️" : "💀"} <strong>${p.name}:</strong> ${p.role}</li>`;
        }
        rolesHTML += `</ul>`;
        bodyHTML = `
            <h2 style="color:#4ade80; margin:15px 0;">${room.winnerMessage}</h2>
            <h3>🎭 Rollen-Auflösung:</h3>
            ${rolesHTML}
            <button id="btn-player-exit-end" style="background-color:#444; margin-top:10px;">🏠 Zurück zum Startbildschirm</button>
        `;
    }

    content.innerHTML = bodyHTML;
    attachCommonEvents(room);
    if (room.status === "day") attachDayVoteEvents();
}

function getSecretDayVoteHTML(players, deaths, dayVotes) {
    const deathText = deaths.length > 0
        ? `<p style="color:#e63946; margin:10px 0;">💀 Heute Nacht gestorben: <strong>${deaths.join(", ")}</strong></p>`
        : `<p style="color:#4ade80; margin:10px 0;">🎉 Niemand ist heute Nacht gestorben!</p>`;

    let html = `<h2 style="margin: 8px 0;">Dorfgericht</h2>${deathText}<div style="display:flex; flex-direction:column; gap:8px; margin-top:10px;">`;
    for (let id in players) {
        if (players[id].alive) {
            const isMyChoice = dayVotes[myPlayerId] === id;
            html += `<button class="day-vote-btn" data-id="${id}" style="${isMyChoice ? 'border: 2px solid white;' : ''}">⚖️ ${players[id].name} ${isMyChoice ? '✅' : ''}</button>`;
        }
    }
    return html + `</div>`;
}

function attachCommonEvents(room) {
    const roleBtn = document.getElementById("btn-toggle-role");
    if (roleBtn) roleBtn.addEventListener("click", () => { isRoleVisible = !isRoleVisible; renderPlayerScreen(room); });

    const listBtn = document.getElementById("btn-toggle-players");
    if (listBtn) listBtn.addEventListener("click", () => { isPlayerListVisible = !isPlayerListVisible; renderPlayerScreen(room); });

    const leaveGameBtn = document.getElementById("btn-player-leave-game");
    if (leaveGameBtn) {
        leaveGameBtn.addEventListener("click", () => {
            if (!confirm("⚠️ Willst du das laufende Spiel wirklich verlassen? Der Spielleiter wird benachrichtigt.")) return;
            db.ref(`rooms/${currentRoomCode}/players/${myPlayerId}`).update({ online: false }).then(() => {
                clearSession();
                location.reload();
            });
        });
    }

    const exitEndBtn = document.getElementById("btn-player-exit-end");
    if (exitEndBtn) {
        exitEndBtn.addEventListener("click", () => {
            const playerRef = db.ref(`rooms/${currentRoomCode}/players/${myPlayerId}`);
            playerRef.onDisconnect().cancel().then(() => {
                return playerRef.update({ online: false });
            }).then(() => {
                clearSession();
                location.reload();
            });
        });
    }
}

function attachDayVoteEvents() {
    document.querySelectorAll(".day-vote-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            db.ref(`rooms/${currentRoomCode}/dayVotes/${myPlayerId}`).set(btn.getAttribute("data-id"));
        });
    });
}
