import { db } from "./firebase-config.js";
import { showScreen, generateRoomCode, shuffleArray } from "./helpers.js";
import { ROLES_REGISTRY } from "./roles/registry.js";

let currentRoomCode = null;

export function setupHost() {
    document.getElementById("btn-create-game").addEventListener("click", createRoom);
    document.getElementById("btn-start-game").addEventListener("click", startGame);
    renderRoleSelector(); // Baut die Rollen-Auswahl automatisch aus registry.js!
}

// Erzeugt die Rollen-Eingabefelder dynamisch aus ROLES_REGISTRY
function renderRoleSelector() {
    const container = document.getElementById("role-selection-container");
    container.innerHTML = "";

    for (let roleName in ROLES_REGISTRY) {
        const cfg = ROLES_REGISTRY[roleName];
        const row = document.createElement("div");
        row.className = "role-row";
        row.innerHTML = `
            <span>${cfg.icon} ${roleName}:</span>
            <input type="number" class="role-count-input" data-role="${roleName}" value="${cfg.defaultCount}" min="0" max="${cfg.maxCount}">
        `;
        container.appendChild(row);
    }
}

function createRoom() {
    const roomCode = generateRoomCode();
    db.ref("rooms/" + roomCode).once("value").then((snapshot) => {
        if (snapshot.exists()) return createRoom();
        db.ref("rooms/" + roomCode).set({ status: "lobby", createdAt: Date.now() }).then(() => {
            currentRoomCode = roomCode;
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
            count++;
            const li = document.createElement("li");
            li.textContent = "👤 " + child.val().name;
            li.style.padding = "6px 0";
            listEl.appendChild(li);
        });
        countEl.textContent = count;
    });
}

function startGame() {
    // Liest alle Rollen-Zahlen automatisch aus den generierten Inputs aus!
    let deck = new Array();
    document.querySelectorAll(".role-count-input").forEach((input) => {
        const roleName = input.getAttribute("data-role");
        const count = parseInt(input.value) || 0;
        for (let i = 0; i < count; i++) deck.push(roleName);
    });

    db.ref(`rooms/${currentRoomCode}/players`).once("value").then((snapshot) => {
        const players = snapshot.val();
        if (!players) return alert("Keine Spieler im Raum!");

        const playerIds = Object.keys(players);
        if (playerIds.length < deck.length) {
            return alert("Zu wenig Spieler für die gewählten Sonderrollen!");
        }

        while (deck.length < playerIds.length) deck.push("Dorfbewohner");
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

        db.ref(`rooms/${currentRoomCode}`).update({
            players: updatedPlayers,
            dayCount: 1
        }).then(() => startNight(updatedPlayers));
    });
}

// Baut die Nacht-Phasen dynamisch aus der Registry!
function startNight(players) {
    const phases = new Array();

    for (let roleName in ROLES_REGISTRY) {
        const phase = ROLES_REGISTRY[roleName].nightPhase;
        const isAliveInGame = Object.values(players).some((p) => p.alive && p.role === roleName);
        if (phase && isAliveInGame && !phases.includes(phase)) {
            phases.push(phase);
        }
    }
    phases.push("day");

    db.ref(`rooms/${currentRoomCode}`).update({
        status: phases[0],
        phaseQueue: phases,
        nightData: null
    });

    showScreen("game-screen");
    renderHostGame();
}

function renderHostGame() {
    const content = document.getElementById("game-content");
    const title = document.getElementById("game-phase-title");

    // Phasen-Titel aus der Registry + Standardphasen zusammensetzen
    const phaseLabels = {
        "day": "☀️ Tag (Geheime Wahl)",
        "day_reveal": "⚖️ Wahlergebnis & Urteil",
        "hunter_revenge": "🔫 Letzter Schuss des Jägers",
        "game_over": "🏆 Spielende"
    };
    for (let roleName in ROLES_REGISTRY) {
        const cfg = ROLES_REGISTRY[roleName];
        if (cfg.nightPhase) phaseLabels[cfg.nightPhase] = cfg.phaseTitle;
    }

    db.ref(`rooms/${currentRoomCode}`).on("value", (snapshot) => {
        const room = snapshot.val();
        if (!room || room.status === "lobby") return;

        const currentPlayers = room.players;
        title.textContent = phaseLabels[room.status] || room.status;

        let html = "<h3>👑 Erzähler-Übersicht</h3><ul style='list-style:none; text-align:left; margin:10px 0;'>";
        for (let id in currentPlayers) {
            const icon = currentPlayers[id].alive ? "❤️" : "💀";
            html += `<li>${icon} <strong>${currentPlayers[id].name}:</strong> ${currentPlayers[id].role}</li>`;
        }
        html += "</ul><hr style='border-color:#333; margin:15px 0;'>";

        if (room.status === "night_wolves") {
            const votes = room.nightData?.wolfVotes || {};
            html += "<p><strong>Stimmen der Werwölfe:</strong></p><ul style='list-style:none; margin:8px 0;'>";
            for (let wolfId in votes) {
                html += `<li>🐺 ${currentPlayers[wolfId]?.name} ➡️ <strong>${currentPlayers[votes[wolfId]]?.name}</strong></li>`;
            }
            html += "</ul><p style='font-size:0.85rem; color:#aaa;'>Logge das finale Opfer ein:</p>";
            for (let id in currentPlayers) {
                if (currentPlayers[id].alive && currentPlayers[id].role !== "Werwolf") {
                    html += `<button class="lock-victim-btn" data-id="${id}" style="margin-top:6px;">🎯 ${currentPlayers[id].name} fressen & Weiter</button>`;
                }
            }
        } else if (room.status === "night_seer") {
            const checkedId = room.nightData?.seerChecked;
            html += checkedId
                ? `<p style="color:#4ade80; margin-bottom:12px;">✅ Seherin hat <strong>${currentPlayers[checkedId]?.name}</strong> geprüft!</p>`
                : `<p style="color:#aaa; margin-bottom:12px;">⏳ Seherin wählt noch...</p>`;
            html += `<button id="btn-next-phase">Nächste Phase ➡️</button>`;
        } else if (room.status === "night_witch") {
            const night = room.nightData || {};
            if (night.witchDone) {
                let info = "Kein Trank eingesetzt.";
                if (night.witchSaved) info = `Opfer (${currentPlayers[night.finalWolfTarget]?.name}) geheilt!`;
                if (night.witchPoisonTarget) info = `${currentPlayers[night.witchPoisonTarget]?.name} vergiftet!`;
                html += `<p style="color:#4ade80; margin-bottom:12px;">✅ Hexe ist fertig! (${info})</p>`;
            } else {
                html += `<p style="color:#aaa; margin-bottom:12px;">⏳ Hexe überlegt noch...</p>`;
            }
            html += `<button id="btn-next-phase">Tag anbrechen lassen ☀️</button>`;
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
                if (currentPlayers[id].alive) {
                    html += `<button class="lynch-btn" data-id="${id}" style="margin-top:6px;">⚖️ ${currentPlayers[id].name} hinrichten</button>`;
                }
            }
            html += `<button id="btn-revote" style="background-color:#d97706; margin-top:12px;">🔄 Gleichstand: Neu abstimmen</button>`;
            html += `<button id="btn-skip-lynch" style="background-color:#444; margin-top:8px;">🕊️ Niemanden hinrichten -> Nächste Nacht</button>`;
        } else if (room.status === "hunter_revenge") {
            const targetId = room.hunterTarget;
            if (targetId && currentPlayers[targetId]) {
                html += `<p style="color:#f59e0b; margin-bottom:12px;">🎯 Der Jäger schießt auf: <strong>${currentPlayers[targetId].name}</strong>!</p>`;
                html += `<button id="btn-confirm-hunter" style="background-color:#d97706;">💥 Schuss ausführen & Weiter</button>`;
            } else {
                html += `<p style="color:#aaa; margin-bottom:12px;">⏳ Der Jäger ist gestorben und wählt sein letztes Opfer...</p>`;
            }
        } else if (room.status === "game_over") {
            html += `<h2 style="color:#4ade80; margin:15px 0;">${room.winnerMessage}</h2>`;
            html += `<button id="btn-close-room" style="background-color:#444; margin-top:10px;">🗑️ Raum schließen & Neu starten</button>`;
        }

        content.innerHTML = html;
        attachHostEvents(room);
    });
}

function getGroupedVoteSummaryHTML(players, dayVotes) {
    const livingIds = Object.keys(players).filter((id) => players[id].alive);
    const totalVotes = Object.keys(dayVotes).length;

    const votersByTarget = {};
    livingIds.forEach((id) => { votersByTarget[id] = new Array(); });

    for (let voterId in dayVotes) {
        const targetId = dayVotes[voterId];
        if (votersByTarget[targetId]) {
            votersByTarget[targetId].push(players[voterId]?.name || "?");
        }
    }

    livingIds.sort((a, b) => votersByTarget[b].length - votersByTarget[a].length);

    let html = `<p style="font-weight:bold; margin-bottom:8px;">🗳️ Stimmenstand (${totalVotes}/${livingIds.length} abgegeben):</p>`;
    html += `<ul style="list-style:none; text-align:left; background:#262626; padding:10px; border-radius:8px;">`;
    livingIds.forEach((id) => {
        const voters = votersByTarget[id];
        const voterNames = voters.length > 0 ? ` <span style="color:#aaa; font-size:0.85rem;">(${voters.join(", ")})</span>` : "";
        html += `<li style="padding:4px 0;"><strong>${players[id].name}:</strong> ${voters.length} Stimmen${voterNames}</li>`;
    });
    return html + `</ul>`;
}

function attachHostEvents(room) {
    document.querySelectorAll(".lock-victim-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const victimId = btn.getAttribute("data-id");
            db.ref(`rooms/${currentRoomCode}/nightData`).update({ finalWolfTarget: victimId }).then(() => {
                db.ref(`rooms/${currentRoomCode}`).once("value").then((s) => goToNextPhase(s.val()));
            });
        });
    });

    const nextBtn = document.getElementById("btn-next-phase");
    if (nextBtn) nextBtn.addEventListener("click", () => goToNextPhase(room));

    const revealBtn = document.getElementById("btn-reveal-votes");
    if (revealBtn) revealBtn.addEventListener("click", () => db.ref(`rooms/${currentRoomCode}`).update({ status: "day_reveal" }));

    const revoteBtn = document.getElementById("btn-revote");
    if (revoteBtn) revoteBtn.addEventListener("click", () => db.ref(`rooms/${currentRoomCode}`).update({ dayVotes: null, status: "day" }));

    document.querySelectorAll(".lynch-btn").forEach((btn) => {
        btn.addEventListener("click", () => handleDayVote(room, btn.getAttribute("data-id")));
    });

    const skipBtn = document.getElementById("btn-skip-lynch");
    if (skipBtn) skipBtn.addEventListener("click", () => handleDayVote(room, null));

    const confirmHunterBtn = document.getElementById("btn-confirm-hunter");
    if (confirmHunterBtn) confirmHunterBtn.addEventListener("click", () => resolveHunterShot(room));

    const closeBtn = document.getElementById("btn-close-room");
    if (closeBtn) closeBtn.addEventListener("click", () => db.ref(`rooms/${currentRoomCode}`).remove().then(() => location.reload()));
}

function goToNextPhase(room) {
    const queue = room.phaseQueue || new Array();
    const nextStatus = queue[queue.indexOf(room.status) + 1] || "day";

    if (nextStatus !== "day") {
        db.ref(`rooms/${currentRoomCode}`).update({ status: nextStatus });
        return;
    }

    const players = { ...room.players };
    const night = room.nightData || {};
    const deadNames = new Array();
    let hunterDied = false;

    if (night.finalWolfTarget && !night.witchSaved && players[night.finalWolfTarget]?.alive) {
        players[night.finalWolfTarget].alive = false;
        deadNames.push(players[night.finalWolfTarget].name);
        if (players[night.finalWolfTarget].role === "Jäger") hunterDied = true;
    }
    if (night.witchPoisonTarget && players[night.witchPoisonTarget]?.alive) {
        players[night.witchPoisonTarget].alive = false;
        deadNames.push(players[night.witchPoisonTarget].name);
        if (players[night.witchPoisonTarget].role === "Jäger") hunterDied = true;
    }

    if (hunterDied) {
        db.ref(`rooms/${currentRoomCode}`).update({
            players: players,
            lastNightDeaths: deadNames,
            hunterTarget: null,
            nextAfterHunter: "day",
            status: "hunter_revenge"
        });
        return;
    }

    const winMessage = checkWinCondition(players);
    db.ref(`rooms/${currentRoomCode}`).update({
        players: players,
        lastNightDeaths: deadNames,
        dayVotes: null,
        status: winMessage ? "game_over" : "day",
        winnerMessage: winMessage || null
    });
}

function handleDayVote(room, lynchedId) {
    const players = { ...room.players };
    const currentDay = room.dayCount || 1;

    if (lynchedId && players[lynchedId]?.role === "Narr" && currentDay === 1) {
        players[lynchedId].alive = false;
        db.ref(`rooms/${currentRoomCode}`).update({
            players: players,
            status: "game_over",
            winnerMessage: `🤡 ${players[lynchedId].name} (Narr) wurde an Tag 1 hingerichtet und gewinnt alleine!`
        });
        return;
    }

    let hunterDied = false;
    if (lynchedId && players[lynchedId]) {
        players[lynchedId].alive = false;
        if (players[lynchedId].role === "Jäger") hunterDied = true;
    }

    if (currentDay === 1) {
        for (let id in players) {
            if (players[id].role === "Narr") players[id].role = "Dorfbewohner";
        }
    }

    if (hunterDied) {
        db.ref(`rooms/${currentRoomCode}`).update({
            players: players,
            hunterTarget: null,
            nextAfterHunter: "next_night",
            status: "hunter_revenge"
        });
        return;
    }

    const winMessage = checkWinCondition(players);
    if (winMessage) {
        db.ref(`rooms/${currentRoomCode}`).update({ players: players, status: "game_over", winnerMessage: winMessage });
    } else {
        db.ref(`rooms/${currentRoomCode}`).update({ players: players, dayCount: currentDay + 1 }).then(() => startNight(players));
    }
}

function resolveHunterShot(room) {
    const players = { ...room.players };
    const targetId = room.hunterTarget;
    const deadNames = room.lastNightDeaths ? [...room.lastNightDeaths] : new Array();

    if (targetId && players[targetId]?.alive) {
        players[targetId].alive = false;
        if (room.nextAfterHunter === "day") {
            deadNames.push(`${players[targetId].name} (vom Jäger erschossen)`);
        }
    }

    const winMessage = checkWinCondition(players);
    if (winMessage) {
        db.ref(`rooms/${currentRoomCode}`).update({
            players: players,
            lastNightDeaths: deadNames,
            hunterTarget: null,
            status: "game_over",
            winnerMessage: winMessage
        });
        return;
    }

    if (room.nextAfterHunter === "day") {
        db.ref(`rooms/${currentRoomCode}`).update({
            players: players,
            lastNightDeaths: deadNames,
            dayVotes: null,
            hunterTarget: null,
            status: "day"
        });
    } else {
        const currentDay = room.dayCount || 1;
        db.ref(`rooms/${currentRoomCode}`).update({
            players: players,
            hunterTarget: null,
            dayCount: currentDay + 1
        }).then(() => startNight(players));
    }
}

function checkWinCondition(players) {
    const livingPlayers = Object.values(players).filter((p) => p.alive);
    const livingWolves = livingPlayers.filter((p) => p.role === "Werwolf").length;
    const livingVillagers = livingPlayers.length - livingWolves;

    if (livingWolves === 0) return "🎉 Das Dorf gewinnt! Alle Werwölfe wurden besiegt.";
    if (livingVillagers === 0) return "🐺 Die Werwölfe gewinnen! Alle Dorfbewohner wurden ausgelöscht.";
    return null;
}
