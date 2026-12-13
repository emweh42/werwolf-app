import { db } from "./firebase-config.js";
import { showScreen, generateRoomCode, shuffleArray, saveSession, clearSession } from "./helpers.js";
import { ROLES_REGISTRY } from "./roles/registry.js";
import { startHostGame } from "./host-game.js";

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
            startHostGame(roomCode);
        }
    });
}


export function setupHostPresence(roomCode) {
    const roomRef = db.ref(`rooms/${roomCode}`);

    db.ref(".info/connected").on("value", async (snap) => {
        if (snap.val() === true) {
            const currentSnap = await roomRef.once("value");
            const isLobby = currentSnap.val()?.status === "lobby";
            await roomRef.onDisconnect().cancel();
            isLobby ? roomRef.onDisconnect().remove() : roomRef.onDisconnect().update({ hostOnline: false });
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

export function listenForPlayers(roomCode) {
    const listEl = document.getElementById("host-player-list");
    const countEl = document.getElementById("player-count");
    db.ref(`rooms/${roomCode}/players`).on("value", (snapshot) => {
        listEl.innerHTML = "";
        let count = 0;
        snapshot.forEach((child) => {
            const p = child.val();
            if (!p || !p.name) {
                child.ref.remove();
                return;
            }
            count++;
            const li = document.createElement("li");
            li.style.cssText = "padding:6px 0; display:flex; justify-content:space-between; align-items:center;";
            li.innerHTML = `<span>👤 ${p.name}</span><button type="button" class="kick-lobby-btn" style="width:auto; padding:4px 10px; margin:0; background:#7f1d1d; font-size:0.8rem;">❌</button>`;
            li.querySelector(".kick-lobby-btn").addEventListener("click", () => {
                if (confirm(`"${p.name}" wirklich aus der Lobby entfernen?`)) child.ref.remove();
            });
            listEl.appendChild(li);
        });
        countEl.textContent = count;
    });
}

function startGame() {
    db.ref("rooms/" + currentRoomCode + "/players").off();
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
            revealRolesOnDeath: document.getElementById("setting-reveal-roles").checked,
            revealHeartbreak: document.getElementById("setting-reveal-heartbreak").checked
        };

        db.ref(`rooms/${currentRoomCode}`).update({
            players: updatedPlayers,
            dayCount: 1,
            settings: gameSettings,
            initialRoles: initialRoles,
            lovers: null
        }).then(() => {
            setupHostPresence(currentRoomCode);
            return startNight(currentRoomCode, updatedPlayers, gameSettings, 1);
        }).then(() => {
        startHostGame(currentRoomCode);
        });
    });
}

export function startNight(roomCode, players, settings = {}, dayCount = 1) {
    const activeCode = roomCode || currentRoomCode;
    const phases = ["night_intro"];
    const revealOnDeath = settings?.revealRolesOnDeath === true;

    for (const roleName in ROLES_REGISTRY) {
        const cfg = ROLES_REGISTRY[roleName];
        if (!cfg.nightPhase) continue;
        if (cfg.firstNightOnly && dayCount > 1) continue;

        const roleExists = revealOnDeath
            ? Object.values(players).some((p) => p.alive && p.role === roleName)
            : Object.values(players).some((p) => p.role === roleName);

        if (roleExists && !phases.includes(cfg.nightPhase)) {
            phases.push(cfg.nightPhase);
            if (cfg.nightPhase === "night_cupid") phases.push("night_lovers");
        }
    }

    phases.push("morning_intro", "day");

    return db.ref(`rooms/${activeCode}`).update({
        status: phases[0],
        phaseQueue: phases,
        nightData: null
    });
}
