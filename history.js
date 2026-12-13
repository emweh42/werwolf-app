import { db } from "./firebase-config.js";

// Speichert den aktuellen Raum-Zustand vor einer Änderung auf den Verlaufs-Stapel
export function saveHistorySnapshot(roomCode, room) {
    // Wir kopieren alle spielrelevanten Felder (ohne history selbst, damit es nicht verschachtelt!)
    const snapshot = {
        status: room.status ?? null,
        players: room.players ?? null,
        dayCount: room.dayCount ?? 1,
        phaseQueue: room.phaseQueue ?? null,
        nightData: room.nightData ?? null,
        dayVotes: room.dayVotes ?? null,
        lastNightDeaths: room.lastNightDeaths ?? null,
        winnerMessage: room.winnerMessage ?? null,
        lovers: room.lovers ?? null,
        hunterTarget: room.hunterTarget ?? null,
        nextAfterHunter: room.nextAfterHunter ?? null,
        settings: room.settings ?? null,
        initialRoles: room.initialRoles ?? null
    };

    const cleanSnapshot = JSON.parse(JSON.stringify(snapshot));
    const currentHistory = room.history ? [...room.history] : new Array();
    currentHistory.push(cleanSnapshot);

    // Maximal die letzten 10 Schritte merken
    if (currentHistory.length > 10) {
        currentHistory.shift();
    }

    return db.ref(`rooms/${roomCode}/history`).set(currentHistory);
}

// Stellt den letzten gespeicherten Zustand wieder her
export function undoLastStep(roomCode, room) {
    const currentHistory = room.history ? [...room.history] : new Array();
    if (currentHistory.length === 0) return;

    const previousState = currentHistory.pop();
    previousState.history = currentHistory; // Gekürzten Stapel mitschreiben

    return db.ref(`rooms/${roomCode}`).update(previousState);
}
