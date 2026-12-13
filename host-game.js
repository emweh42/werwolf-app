import { db } from "./firebase-config.js";
import { showScreen, clearSession, buildVoteSummary } from "./helpers.js";
import { ROLES_REGISTRY } from "./roles/registry.js";
import { saveHistorySnapshot, undoLastStep } from "./history.js";
import { listenForPlayers, startNight, setupHostPresence } from "./host-lobby.js";

let currentRoomCode = null;

export function startHostGame(roomCode) {
    currentRoomCode = roomCode;
    showScreen("game-screen");
    db.ref(`rooms/${currentRoomCode}`).off();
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
            applyHeartbreak(updatedPlayers, room.lovers, room.settings);
            updatedPlayers[id].online = true;

            const winMessage = checkWinCondition(updatedPlayers, room.lovers);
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
        "night_intro": "🌙 Das Dorf schläft ein",
        "day": "☀️ Tag (Geheime Wahl)",
        "day_reveal": "⚖️ Wahlergebnis & Urteil",
        "hunter_revenge": "🔫 Letzter Schuss des Jägers",
        "night_lovers": "💘 Liebespaar-Check",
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
            html += mod.renderHost(room);
            isWolfPhase = true;
        } else if (room.status === "night_seer") {
            const mod = await import("./roles/seer.js");
            html += mod.renderHost(room);
        } else if (room.status === "night_witch") {
            const mod = await import("./roles/witch.js");
            html += mod.renderHost(room);
        } else if (room.status === "night_cupid") {
            const mod = await import("./roles/cupid.js");
            html += mod.renderHost(room);
        } else if (room.status === "night_bodyguard") {
            const mod = await import("./roles/bodyguard.js");
            html += mod. renderHost(room);
        } else if (room.status === "night_lovers") {
            html += `<p style="color:#f472b6;margin-bottom:12px;">👀 Sage allen, sie sollen kurz aufs Handy schauen und die Augen wieder schließen.</p>`;
            html += `<button id="btn-next-phase">Weiter ➡️</button>`;
        } else if (room.status === "hunter_revenge") {
            const mod = await import("./roles/hunter.js");
            html += mod.renderHost(room);
        } else if (room.status === "night_intro") {
            html += `<p style="color:#93c5fd; margin-bottom:12px;">🌙 Sage allen Spielern, sie sollen jetzt die Augen schließen und einschlafen.</p>`;
            html += `<button id="btn-next-phase">Nacht beginnen ➡</button>`;
        } else if (room.status === "morning_intro") {
            const night = room.nightData || {};
            const previewDeaths = new Array();
            const formatName = (p) => room.settings?.revealRolesOnDeath ? `${p.name} (${p.role})` : p.name;
            const isProtected = night.finalWolfTarget && night.finalWolfTarget === night.bodyguardProtected;

            if (night.finalWolfTarget && !night.witchSaved && !isProtected && currentPlayers[night.finalWolfTarget]) {
                previewDeaths.push(formatName(currentPlayers[night.finalWolfTarget]));
            }
            if (night.witchPoisonTarget && currentPlayers[night.witchPoisonTarget]) {
                previewDeaths.push(formatName(currentPlayers[night.witchPoisonTarget]));
            }
            const victimIds = [];
            if (night.finalWolfTarget && !night.witchSaved && !isProtected) victimIds.push(night.finalWolfTarget);
            if (night.witchPoisonTarget) victimIds.push(night.witchPoisonTarget);

            if (room.lovers?.length === 2) {
                const [a, b] = room.lovers;
                if (victimIds.includes(a) && !victimIds.includes(b) && currentPlayers[b]?.alive) {
                    previewDeaths.push(formatName(currentPlayers[b]) + " (Liebeskummer)");
                } else if (victimIds.includes(b) && !victimIds.includes(a) && currentPlayers[a]?.alive) {
                    previewDeaths.push(formatName(currentPlayers[a]) + " (Liebeskummer)");
                }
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
            html += buildVoteSummary(currentPlayers, room.dayVotes, "🗳️ Stimmenstand:");
            html += `<button id="btn-reveal-votes" style="margin-top:12px;">📢 Abstimmung beenden & Stimmen aufdecken</button>`;
        } else if (room.status === "day_reveal") {
            html += buildVoteSummary(currentPlayers, room.dayVotes, "🗳️ Stimmenstand:");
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

function attachCommonHostEvents(room) {
    const nextBtn = document.getElementById("btn-next-phase");
    if (nextBtn) {
        nextBtn.addEventListener("click", () => {
            nextBtn.disabled = true;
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
                mod.resolveHunterShot(currentRoomCode, room, checkWinCondition, startNight, applyHeartbreak);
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
    const queue = room.phaseQueue || [];
    const nextStep = queue[queue.indexOf(room.status) + 1] || "day";
    if (nextStep !== "day") return db.ref(`rooms/${currentRoomCode}`).update({ status: nextStep });

    const roster = { ...room.players };
    const nightInfo = room.nightData || {};
    const isProtected = nightInfo.finalWolfTarget && nightInfo.finalWolfTarget === nightInfo.bodyguardProtected;
    const fallen = [];
    let hunterLost = false;
    const labelPerson = (p) => room.settings?.revealRolesOnDeath ? `${p.name} (${p.role})` : p.name;

    const wolfVictim = nightInfo.finalWolfTarget;
    if (wolfVictim && roster[wolfVictim]?.alive && !nightInfo.witchSaved && !isProtected) {
        roster[wolfVictim].alive = false;
        fallen.push(labelPerson(roster[wolfVictim]));
        if (roster[wolfVictim].role === "Jäger") hunterLost = true;
    }

    const poisonVictim = nightInfo.witchPoisonTarget;
    if (poisonVictim && roster[poisonVictim]?.alive) {
        roster[poisonVictim].alive = false;
        fallen.push(labelPerson(roster[poisonVictim]));
        if (roster[poisonVictim].role === "Jäger") hunterLost = true;
    }


    const grief = applyHeartbreak(roster, room.lovers, room.settings);
    if (grief) {
        fallen.push(grief.nameText);
        if (grief.isHunter) hunterLost = true;
    }

    if (hunterLost) {
        return db.ref(`rooms/${currentRoomCode}`).update({
            players: roster,
            lastNightDeaths: fallen,
            hunterTarget: null,
            nextAfterHunter: "day",
            status: "hunter_revenge"
        });
    }

    const victoryText = checkWinCondition(roster, room.lovers);
    db.ref(`rooms/${currentRoomCode}`).update({
        players: roster,
        lastNightDeaths: fallen,
        dayVotes: null,
        status: victoryText ? "game_over" : "day",
        winnerMessage: victoryText || null
    });
}


async function handleDayVote(room, targetId) {
    const roster = { ...room.players };
    const dayNum = room.dayCount || 1;

    if (Object.values(roster).some((p) => p.role === "Narr")) {
        const mod = await import("./roles/jester.js");
        const jesterMsg = mod.checkJesterWin(roster, targetId, dayNum);
        if (jesterMsg) return db.ref(`rooms/${currentRoomCode}`).update({ players: roster, status: "game_over", winnerMessage: jesterMsg });
    }

    let hunterLost = false;
    if (targetId && roster[targetId]) {
        roster[targetId].alive = false;
        if (roster[targetId].role === "Jäger") hunterLost = true;
    }

    const grief = applyHeartbreak(roster, room.lovers, room.settings);
    if (grief && grief.isHunter) hunterLost = true;

    if (hunterLost) {
        return db.ref(`rooms/${currentRoomCode}`).update({ players: roster, hunterTarget: null, nextAfterHunter: "next_night", status: "hunter_revenge" });
    }

    const victoryText = checkWinCondition(roster, room.lovers);
    if (victoryText) {
        db.ref(`rooms/${currentRoomCode}`).update({ players: roster, status: "game_over", winnerMessage: victoryText });
    } else {
        db.ref(`rooms/${currentRoomCode}`).update({
            players: roster,
            dayCount: dayNum + 1
        }).then(() => startNight(currentRoomCode, roster, room.settings, dayNum + 1));
    }
}


export function applyHeartbreak(roster, pair, opts) {
    if (!pair || pair.length !== 2) return null;
    const [firstId, secondId] = pair;
    const first = roster[firstId];
    const second = roster[secondId];
    if (!first || !second) return null;

    let partner = null;
    if (!first.alive && second.alive) partner = second;
    if (!second.alive && first.alive) partner = first;

    if (partner) {
        partner.alive = false;
        const showReason = opts?.revealHeartbreak !== false;
        const roleText = opts?.revealRolesOnDeath ? partner.role : "";
        let info = "";
        if (showReason && roleText) info = ` (aus Liebeskummer gestorben, ${roleText})`;
        else if (showReason) info = " (aus Liebeskummer gestorben)";
        else if (roleText) info = ` (${roleText})`;
        return { nameText: `${partner.name}${info}`, isHunter: partner.role === "Jäger" };
    }
    return null;
}

function checkWinCondition(roster, pair) {
    const aliveEntries = Object.entries(roster).filter(([_, p]) => p.alive);
    if (aliveEntries.length === 0) return "💀 Niemand gewinnt!";

    const aliveIds = aliveEntries.map(([id]) => id);
    if (aliveIds.length === 2 && pair?.length === 2 && aliveIds.every((id) => pair.includes(id))) {
        return "💘 Das Liebespaar gewinnt gemeinsam!";
    }

    const wolves = aliveEntries.filter(([_, p]) => p.role === "Werwolf").length;
    if (wolves === 0) return "🎉 Das Dorf gewinnt!";
    if (aliveEntries.length - wolves <= wolves) return "🐺 Die Werwölfe gewinnen!";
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
        lovers: null,
        nextAfterHunter: null,
        history: null
    }).then(() => {
        setupHostPresence(currentRoomCode);
        document.getElementById("display-room-code").textContent = currentRoomCode;
        showScreen("host-lobby-screen");
        listenForPlayers(currentRoomCode);
    });
}