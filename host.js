import { db } from "./firebase-config.js";
import { showScreen, generateRoomCode, shuffleArray, saveSession, clearSession } from "./helpers.js";
import { ROLES_REGISTRY } from "./roles/registry.js";
import { saveHistorySnapshot, undoLastStep } from "./history.js";

let currentRoomCode = null;
const hostTabToken = Math.random().toString(36).substring(2);

export function setupHost() {
    document.getElementById("btn-create-game").addEventListener("click", createRoom);
    document.getElementById("btn-start-game").addEventListener("click", startGame);
    document.getElementById("btn-host-leave-lobby").addEventListener("click", () => {
        if (!confirm("Möchtest du diese Lobby wirklich schließen und zurück zum Startbildschirm?")) return;
        db.ref(`rooms/${currentRoomCode}`).remove().then(() => {
            clearSession();
            location.reload();
        });
    });
    renderRoleSelector();
}

export function reconnectHost(roomCode) {
    db.ref("rooms/" + roomCode).once("value").then((snapshot) => {
        const room = snapshot.val();
        // Falls der Raum nicht existiert oder ein leerer Geister-Raum ohne Status ist -> aufräumen!
        if (!room || !room.status) {
            db.ref("rooms/" + roomCode).remove();
            clearSession();
            return;
        }
        currentRoomCode = roomCode;
        setupHostPresence(roomCode);
        if (room.status === "lobby") {
            document.getElementById("display-room-code").textContent = roomCode;
            showScreen("host-lobby-screen");
            listenForPlayers(roomCode);
        } else {
            showScreen("game-screen");
            renderHostGame();
        }
    });
}


export function setupHostPresence(roomCode) {
    const roomRef = db.ref(`rooms/${roomCode}`);

    db.ref(".info/connected").on("value", (snap) => {
        if (snap.val() === true) {
            roomRef.onDisconnect().update({ hostOnline: false });
            roomRef.update({ hostOnline: true, hostTabToken: hostTabToken });
        }
    });

    // Verhindert doppelte Host-Tabs
    roomRef.child("hostTabToken").on("value", (snap) => {
        if (snap.val() && snap.val() !== hostTabToken) {
            alert("Du hast die Spielleiter-Ansicht in einem anderen Tab geöffnet. Dieser Tab wird getrennt.");
            clearSession();
            location.reload();
        }
    });
}


function renderRoleSelector() {
    const container = document.getElementById("role-selection-container");
    container.innerHTML = "";

    for (let roleName in ROLES_REGISTRY) {
        const cfg = ROLES_REGISTRY[roleName];
        const row = document.createElement("div");
        row.className = "role-row";
        row.innerHTML = `
            <span>${cfg.icon} ${roleName}:</span>
            <div class="role-controls">
                <button type="button" class="role-btn btn-minus" data-role="${roleName}">-</button>
                <span class="role-val" data-role="${roleName}" data-min="${cfg.minCount || 0}" data-max="${cfg.maxCount}">${cfg.defaultCount}</span>
                <button type="button" class="role-btn btn-plus" data-role="${roleName}">+</button>
            </div>
        `;
        container.appendChild(row);
    }

    container.querySelectorAll(".btn-minus").forEach((btn) => {
        btn.addEventListener("click", () => {
            const span = container.querySelector(`.role-val[data-role="${btn.getAttribute("data-role")}"]`);
            const min = parseInt(span.getAttribute("data-min")) || 0;
            const val = parseInt(span.textContent);
            if (val > min) span.textContent = val - 1;
        });
    });

    container.querySelectorAll(".btn-plus").forEach((btn) => {
        btn.addEventListener("click", () => {
            const span = container.querySelector(`.role-val[data-role="${btn.getAttribute("data-role")}"]`);
            const max = parseInt(span.getAttribute("data-max"));
            const val = parseInt(span.textContent);
            if (val < max) span.textContent = val + 1;
        });
    });
}

function createRoom() {
    const roomCode = generateRoomCode();
    db.ref("rooms/" + roomCode).once("value").then((snapshot) => {
        if (snapshot.exists()) return createRoom();
        db.ref("rooms/" + roomCode).set({ status: "lobby", createdAt: Date.now(), hostOnline: true }).then(() => {
            currentRoomCode = roomCode;
            saveSession({ role: "host", roomCode: roomCode });
            setupHostPresence(roomCode);
            document.getElementById("display-room-code").textContent = roomCode;
            showScreen("host-lobby-screen");
            listenForPlayers(roomCode);
        });
    });
}

function listenForPlayers(roomCode) {
    const listEl = document.getElementById("host-player-list");
    const countEl = document.getElementById("player-count");

    db.ref(`rooms/${roomCode}/players`).on("value", (snapshot) => {
        listEl.innerHTML = "";
        let count = 0;
        snapshot.forEach((child) => {
            const p = child.val();
            if (!p || !p.name) {
                child.ref.remove(); // Geister-Eintrag ohne Namen sofort löschen
                return;
            }
            count++;
            const li = document.createElement("li");
            li.textContent = "👤 " + p.name;
            li.style.padding = "6px 0";
            listEl.appendChild(li);
        });
        countEl.textContent = count;
    });
}

function startGame() {
    let deck = new Array();
    document.querySelectorAll(".role-val").forEach((span) => {
        const roleName = span.getAttribute("data-role");
        const count = parseInt(span.textContent) || 0;
        for (let i = 0; i < count; i++) deck.push(roleName);
    });

    db.ref(`rooms/${currentRoomCode}/players`).once("value").then((snapshot) => {
        const players = snapshot.val();
        if (!players) return alert("Keine Spieler im Raum!");

        const playerIds = Object.keys(players);
        if (playerIds.length < deck.length) return alert("Zu wenig Spieler für die gewählten Sonderrollen!");

        while (deck.length < playerIds.length) deck.push("Dorfbewohner");

        // Start-Rollenverteilung für die Spieler-Übersicht zählen
        const initialRoles = {};
        deck.forEach((roleName) => {
            initialRoles[roleName] = (initialRoles[roleName] || 0) + 1;
        });

        deck = shuffleArray(deck);

        const updatedPlayers = {};
        playerIds.forEach((id, idx) => {
            const role = deck[idx];
            updatedPlayers[id] = { ...players[id], role: role };
            if (role === "Hexe") {
                updatedPlayers[id].healUsed = false;
                updatedPlayers[id].poisonUsed = false;
            }
        });

        const gameSettings = {
            seerMode: document.getElementById("setting-seer-mode").value,
            jesterIsEvil: document.getElementById("setting-jester-evil").checked,
            witchOnePotionPerNight: document.getElementById("setting-witch-one-potion").checked,
            revealRolesOnDeath: document.getElementById("setting-reveal-roles").checked
        };

        db.ref(`rooms/${currentRoomCode}`).update({
            players: updatedPlayers,
            dayCount: 1,
            settings: gameSettings,
            initialRoles: initialRoles
        }).then(() => startNight(updatedPlayers, gameSettings));
    });
}

function startNight(players, settings = {}) {
    const phases = new Array();
    const revealOnDeath = settings.revealRolesOnDeath === true;

    for (let roleName in ROLES_REGISTRY) {
        const phase = ROLES_REGISTRY[roleName].nightPhase;
        // Wenn Rollen nicht aufgedeckt werden -> Phase läuft auch für tote Rollen weiter!
        const shouldRunPhase = revealOnDeath
            ? Object.values(players).some((p) => p.alive && p.role === roleName)
            : Object.values(players).some((p) => p.role === roleName);

        if (phase && shouldRunPhase && !phases.includes(phase)) phases.push(phase);
    }
    phases.push("morning_intro");
    phases.push("day");

    db.ref(`rooms/${currentRoomCode}`).update({ status: phases[0], phaseQueue: phases, nightData: null });
    showScreen("game-screen");
    renderHostGame();
}

function attachDisconnectEvents(room) {
    document.querySelectorAll(".dc-claim-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-id");
            db.ref(`rooms/${currentRoomCode}/players/${id}`).update({ claimable: true });
        });
    });

    document.querySelectorAll(".dc-kill-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-id");
            const updatedPlayers = { ...room.players };
            updatedPlayers[id].alive = false;
            updatedPlayers[id].online = true;

            const winMessage = checkWinCondition(updatedPlayers);
            if (winMessage) {
                db.ref(`rooms/${currentRoomCode}`).update({ players: updatedPlayers, status: "game_over", winnerMessage: winMessage });
            } else {
                db.ref(`rooms/${currentRoomCode}/players`).set(updatedPlayers);
            }
        });
    });

    document.querySelectorAll(".dc-abort-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (!confirm("Willst du das laufende Spiel wirklich für alle beenden?")) return;
            db.ref(`rooms/${currentRoomCode}`).remove().then(() => {
                clearSession();
                location.reload();
            });
        });
    });
}

function renderHostGame() {
    const content = document.getElementById("game-content");
    const title = document.getElementById("game-phase-title");

    const phaseLabels = {
        "day": "☀️ Tag (Geheime Wahl)",
        "day_reveal": "⚖️ Wahlergebnis & Urteil",
        "hunter_revenge": "🔫 Letzter Schuss des Jägers",
        "morning_intro": "🌅 Das Dorf erwacht",
        "game_over": "🏆 Spielende"
    };
    for (let roleName in ROLES_REGISTRY) {
        if (ROLES_REGISTRY[roleName].nightPhase) phaseLabels[ROLES_REGISTRY[roleName].nightPhase] = ROLES_REGISTRY[roleName].phaseTitle;
    }

    db.ref(`rooms/${currentRoomCode}`).on("value", async (snapshot) => {
        const room = snapshot.val();
        if (!room || room.status === "lobby") return;

        const currentPlayers = room.players;
        document.getElementById("game-room-code").textContent = currentRoomCode;
        title.textContent = phaseLabels[room.status] || room.status;

        // Prüfen, ob ein lebender Spieler die Verbindung verloren hat
        let disconnectHTML = "";
        if (room.status !== "game_over") {
            for (let id in currentPlayers) {
                const p = currentPlayers[id];
                if (p.alive && p.online === false) {
                    disconnectHTML += `
                        <div style="background:#7f1d1d; border:2px solid #ef4444; padding:12px; border-radius:8px; margin-bottom:15px;">
                            <p style="font-weight:bold; margin-bottom:8px;">⚠️ Verbindung zu ${p.name} abgebrochen!</p>
                            ${p.claimable
                                ? `<p style="color:#fde047; font-size:0.9rem; margin-bottom:8px;">🔓 Platz ist freigegeben – warte auf Wiedereinstieg...</p>`
                                : `<button class="dc-claim-btn" data-id="${id}" style="background:#d97706; margin-bottom:6px; width:100%;">🔓 Platz zum Übernehmen freigeben</button>`
                            }
                            <button class="dc-kill-btn" data-id="${id}" style="background:#b91c1c; margin-bottom:6px; width:100%;">💀 ${p.name} eliminieren & weiterspielen</button>
                            <button class="dc-abort-btn" style="background:#333; width:100%;">🛑 Ganzes Spiel beenden</button>
                        </div>
                    `;
                }
            }
        }

        let html = disconnectHTML + "<h3>👑 Erzähler-Übersicht</h3><ul style='list-style:none; text-align:left; margin:10px 0;'>";
        for (let id in currentPlayers) {
            const p = currentPlayers[id];
            const statusIcon = !p.alive ? "💀" : (p.online === false ? "🔌" : "❤️");
            html += `<li>${statusIcon} <strong>${p.name}:</strong> ${p.role}</li>`;
        }
        html += "</ul><hr style='border-color:#333; margin:15px 0;'>";

        // Wenn jemand getrennt ist -> Spiel pausieren und NUR das Warnbanner + Übersicht zeigen!
        if (disconnectHTML !== "") {
            content.innerHTML = html + `<p style="color:#aaa;">⏸️ Spiel pausiert, bis das Verbindungsproblem gelöst ist.</p>`;
            attachDisconnectEvents(room);
            return;
        }

        let isWolfPhase = false;
        if (room.status === "night_wolves") {
            const mod = await import("./roles/werewolf.js");
            html += mod.getHostWolfHTML(currentPlayers, room.nightData);
            isWolfPhase = true;
        } else if (room.status === "night_seer") {
            const mod = await import("./roles/seer.js");
            html += mod.getHostSeerHTML(currentPlayers, room.nightData);
        } else if (room.status === "night_witch") {
            const mod = await import("./roles/witch.js");
            html += mod.getHostWitchHTML(currentPlayers, room.nightData);
        } else if (room.status === "hunter_revenge") {
            const mod = await import("./roles/hunter.js");
            html += mod.getHostHunterHTML(currentPlayers, room);
        } else if (room.status === "morning_intro") {
            const night = room.nightData || {};
            const previewDeaths = new Array();
            const formatName = (p) => room.settings?.revealRolesOnDeath ? `${p.name} (${p.role})` : p.name;

            if (night.finalWolfTarget && !night.witchSaved && currentPlayers[night.finalWolfTarget]) {
                previewDeaths.push(formatName(currentPlayers[night.finalWolfTarget]));
            }
            if (night.witchPoisonTarget && currentPlayers[night.witchPoisonTarget]) {
                previewDeaths.push(formatName(currentPlayers[night.witchPoisonTarget]));
            }

            html += `<p style="color:#fde047; margin-bottom:8px;">🤫 <strong>Vorschau für dich als Erzähler:</strong></p>`;
            html += previewDeaths.length > 0
                ? `<p style="color:#e63946; margin-bottom:12px;">Opfer der Nacht: <strong>${previewDeaths.join(", ")}</strong></p>`
                : `<p style="color:#4ade80; margin-bottom:12px;">Niemand ist gestorben!</p>`;
            html += `<p style="font-size:0.85rem; color:#aaa; margin-bottom:12px;">Baue jetzt Spannung auf! Die Spieler sehen die Opfer noch nicht.</p>`;
            html += `<button id="btn-next-phase">📢 Opfer verkünden & Tag starten ☀️</button>`;
        } else if (room.status === "day") {
            const deaths = room.lastNightDeaths || new Array();
            html += deaths.length > 0
                ? `<p style="color:#e63946; margin-bottom:10px;">💀 Heute Nacht gestorben: <strong>${deaths.join(", ")}</strong></p>`
                : `<p style="color:#4ade80; margin-bottom:10px;">🎉 Niemand ist heute Nacht gestorben!</p>`;
            html += getGroupedVoteSummaryHTML(currentPlayers, room.dayVotes || {});
            html += `<button id="btn-reveal-votes" style="margin-top:12px;">📢 Abstimmung beenden & Stimmen aufdecken</button>`;
        } else if (room.status === "day_reveal") {
            html += getGroupedVoteSummaryHTML(currentPlayers, room.dayVotes || {});
            html += `<p style="font-size:0.85rem; color:#aaa; margin:10px 0 6px;">Urteil fällen oder bei Gleichstand neu wählen:</p>`;
            for (let id in currentPlayers) {
                if (currentPlayers[id].alive) html += `<button class="lynch-btn" data-id="${id}" style="margin-top:6px;">⚖️ ${currentPlayers[id].name} hinrichten</button>`;
            }
            html += `<button id="btn-revote" style="background-color:#d97706; margin-top:12px;">🔄 Gleichstand: Neu abstimmen</button>`;
            html += `<button id="btn-skip-lynch" style="background-color:#444; margin-top:8px;">🕊️ Niemanden hinrichten -> Nächste Nacht</button>`;
        } else if (room.status === "game_over") {
            html += `<h2 style="color:#4ade80; margin:15px 0;">${room.winnerMessage}</h2>`;
            html += `<button id="btn-play-again" style="background-color:#2a9d8f; margin-top:10px;">🔄 Nochmal spielen (Zurück in die Lobby)</button>`;
            html += `<button id="btn-close-room" style="background-color:#444; margin-top:8px;">🗑️ Raum schließen & Beenden</button>`;
        }
        // Undo-Button anzeigen, wenn es einen Verlauf gibt
        const hasHistory = room.history && room.history.length > 0;
        if (hasHistory) {
            html += `<button id="btn-host-undo" style="background-color:#374151; color:#e5e7eb; font-size:0.85rem; padding:10px; margin-top:12px;">
                        ↩️ Letzten Schritt rückgängig (${room.history.length})
                     </button>`;
        }

        if (room.status !== "game_over") {
            html += `<hr style="border-color:#333; margin:20px 0 10px;">
                     <button id="btn-host-abort-game" style="background-color:#262626; color:#aaa; font-size:0.85rem; padding:10px;">🛑 Spiel abbrechen & Raum schließen</button>`;
        }

        content.innerHTML = html;
        attachCommonHostEvents(room);

        if (isWolfPhase) {
            const mod = await import("./roles/werewolf.js");
            mod.attachHostWolfEvents(currentRoomCode, goToNextPhase);
        }
    });
}

function getGroupedVoteSummaryHTML(players, dayVotes) {
    const livingIds = Object.keys(players).filter((id) => players[id].alive);
    const votersByTarget = {};
    livingIds.forEach((id) => { votersByTarget[id] = new Array(); });
    for (let voterId in dayVotes) {
        if (votersByTarget[dayVotes[voterId]]) votersByTarget[dayVotes[voterId]].push(players[voterId]?.name || "?");
    }
    livingIds.sort((a, b) => votersByTarget[b].length - votersByTarget[a].length);

    let html = `<p style="font-weight:bold; margin-bottom:8px;">🗳️ Stimmenstand (${Object.keys(dayVotes).length}/${livingIds.length} abgegeben):</p><ul style="list-style:none; text-align:left; background:#262626; padding:10px; border-radius:8px;">`;
    livingIds.forEach((id) => {
        const voters = votersByTarget[id];
        const names = voters.length > 0 ? ` <span style="color:#aaa; font-size:0.85rem;">(${voters.join(", ")})</span>` : "";
        html += `<li style="padding:4px 0;"><strong>${players[id].name}:</strong> ${voters.length} Stimmen${names}</li>`;
    });
    return html + `</ul>`;
}

function attachCommonHostEvents(room) {
    const nextBtn = document.getElementById("btn-next-phase");
    if (nextBtn) {
        nextBtn.addEventListener("click", () => {
            saveHistorySnapshot(currentRoomCode, room).then(() => goToNextPhase(room));
        });
    }

    const revealBtn = document.getElementById("btn-reveal-votes");
    if (revealBtn) {
        revealBtn.addEventListener("click", () => {
            saveHistorySnapshot(currentRoomCode, room).then(() => {
                db.ref(`rooms/${currentRoomCode}`).update({ status: "day_reveal" });
            });
        });
    }

    const revoteBtn = document.getElementById("btn-revote");
    if (revoteBtn) {
        revoteBtn.addEventListener("click", () => {
            db.ref(`rooms/${currentRoomCode}`).update({ dayVotes: null, status: "day" });
        });
    }

    document.querySelectorAll(".lynch-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.getAttribute("data-id");
            saveHistorySnapshot(currentRoomCode, room).then(() => handleDayVote(room, targetId));
        });
    });

    const skipBtn = document.getElementById("btn-skip-lynch");
    if (skipBtn) {
        skipBtn.addEventListener("click", () => {
            saveHistorySnapshot(currentRoomCode, room).then(() => handleDayVote(room, null));
        });
    }

    const confirmHunterBtn = document.getElementById("btn-confirm-hunter");
    if (confirmHunterBtn) {
        confirmHunterBtn.addEventListener("click", () => {
            saveHistorySnapshot(currentRoomCode, room).then(async () => {
                const mod = await import("./roles/hunter.js");
                mod.resolveHunterShot(currentRoomCode, room, checkWinCondition, startNight);
            });
        });
    }

    const undoBtn = document.getElementById("btn-host-undo");
    if (undoBtn) {
        undoBtn.addEventListener("click", () => {
            if (!confirm("Möchtest du wirklich zum vorherigen Schritt zurückkehren?")) return;
            undoLastStep(currentRoomCode, room);
        });
    }

    const abortGameBtn = document.getElementById("btn-host-abort-game");
    if (abortGameBtn) {
        abortGameBtn.addEventListener("click", () => {
            if (!confirm("⚠️ Achtung: Willst du das laufende Spiel wirklich für ALLE Spieler abbrechen?")) return;
            const roomRef = db.ref(`rooms/${currentRoomCode}`);
            roomRef.onDisconnect().cancel().then(() => {
                clearSession();
                return roomRef.remove();
            }).then(() => location.reload());
        });
    }

    const playAgainBtn = document.getElementById("btn-play-again");
    if (playAgainBtn) {
        playAgainBtn.addEventListener("click", () => resetRoomToLobby(room));
    }

    const closeBtn = document.getElementById("btn-close-room");
    if (closeBtn) {
        closeBtn.addEventListener("click", () => {
            const roomRef = db.ref(`rooms/${currentRoomCode}`);
            roomRef.onDisconnect().cancel().then(() => {
                clearSession();
                return roomRef.remove();
            }).then(() => location.reload());
        });
    }
}

async function goToNextPhase(room) {
    const queue = room.phaseQueue || new Array();
    const nextStatus = queue[queue.indexOf(room.status) + 1] || "day";
    if (nextStatus !== "day") return db.ref(`rooms/${currentRoomCode}`).update({ status: nextStatus });

    const players = { ...room.players };
    const night = room.nightData || {};
    const deadNames = new Array();
    let hunterDied = false;
    const formatName = (p) => room.settings?.revealRolesOnDeath ? `${p.name} (${p.role})` : p.name;

    for (const victimId of [night.finalWolfTarget, night.witchPoisonTarget]) {
        if (victimId && players[victimId]?.alive && !(victimId === night.finalWolfTarget && night.witchSaved)) {
            players[victimId].alive = false;
            deadNames.push(formatName(players[victimId]));
            if (players[victimId].role === "Jäger") hunterDied = true;
        }
    }

    if (hunterDied) {
        return db.ref(`rooms/${currentRoomCode}`).update({ players, lastNightDeaths: deadNames, hunterTarget: null, nextAfterHunter: "day", status: "hunter_revenge" });
    }

    const winMessage = checkWinCondition(players);
    db.ref(`rooms/${currentRoomCode}`).update({ players, lastNightDeaths: deadNames, dayVotes: null, status: winMessage ? "game_over" : "day", winnerMessage: winMessage || null });
}

async function handleDayVote(room, lynchedId) {
    const players = { ...room.players };
    const currentDay = room.dayCount || 1;

    // Narr-Prüfung nur nachladen, wenn überhaupt ein Narr mitspielt!
    if (Object.values(players).some((p) => p.role === "Narr")) {
        const mod = await import("./roles/jester.js");
        const jesterWin = mod.checkJesterWin(players, lynchedId, currentDay);
        if (jesterWin) return db.ref(`rooms/${currentRoomCode}`).update({ players, status: "game_over", winnerMessage: jesterWin });
    }

    let hunterDied = false;
    if (lynchedId && players[lynchedId]) {
        players[lynchedId].alive = false;
        if (players[lynchedId].role === "Jäger") hunterDied = true;
    }

    if (hunterDied) {
        return db.ref(`rooms/${currentRoomCode}`).update({ players, hunterTarget: null, nextAfterHunter: "next_night", status: "hunter_revenge" });
    }

    const winMessage = checkWinCondition(players);
    if (winMessage) {
        db.ref(`rooms/${currentRoomCode}`).update({ players, status: "game_over", winnerMessage: winMessage });
    } else {
        db.ref(`rooms/${currentRoomCode}`).update({ players, dayCount: currentDay + 1 }).then(() => startNight(players, room.settings));
    }
}

function checkWinCondition(players) {
    const livingPlayers = Object.values(players).filter((p) => p.alive);

    // 1. Niemand hat überlebt -> Unentschieden / Niemand gewinnt!
    if (livingPlayers.length === 0) {
        return "💀 Niemand gewinnt! Alle Bewohner und Werwölfe sind gefallen.";
    }

    const livingWolves = livingPlayers.filter((p) => p.role === "Werwolf").length;

    // 2. Alle Werwölfe tot -> Dorf gewinnt
    if (livingWolves === 0) {
        return "🎉 Das Dorf gewinnt! Alle Werwölfe wurden besiegt.";
    }

    // 3. Alle Dorfbewohner/Sonderrollen tot -> Werwölfe gewinnen
    if (livingPlayers.length - livingWolves === 0) {
        return "🐺 Die Werwölfe gewinnen! Alle Dorfbewohner wurden ausgelöscht.";
    }

    return null;
}

// Setzt den Raum und alle Spieler für eine neue Runde in die Lobby zurück
function resetRoomToLobby(room) {
    // Alten Spiel-Listener sauber beenden, bevor wir in die Lobby zurückkehren
    db.ref(`rooms/${currentRoomCode}`).off();

    const resetPlayers = {};
    for (let id in room.players) {
        // Nur Spieler behalten, die noch online sind!
        if (room.players[id].online !== false) {
            resetPlayers[id] = {
                name: room.players[id].name,
                alive: true,
                online: true,
                activeTab: room.players[id].activeTab || null
            };
        }
    }


    db.ref(`rooms/${currentRoomCode}`).update({
        status: "lobby",
        players: resetPlayers,
        dayCount: null,
        phaseQueue: null,
        nightData: null,
        dayVotes: null,
        lastNightDeaths: null,
        winnerMessage: null,
        hunterTarget: null,
        nextAfterHunter: null,
        history: null
    }).then(() => {
        setupHostPresence(currentRoomCode);
        document.getElementById("display-room-code").textContent = currentRoomCode;
        showScreen("host-lobby-screen");
        listenForPlayers(currentRoomCode);
    });
}
