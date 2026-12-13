export function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach((screen) => {
        screen.classList.add("hidden");
    });
    document.getElementById(screenId).classList.remove("hidden");
}

// Erzeugt einen 4-stelligen Code aus Buchstaben & Zahlen (ohne verwechselbare Zeichen wie 0/O oder 1/I)
export function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

export function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

// Speichert die aktuelle Sitzung im Browser-Tab
export function saveSession(data) {
    sessionStorage.setItem("werwolf_session", JSON.stringify(data));
}

// Liest eine gespeicherte Sitzung aus (oder gibt null zurück)
export function loadSession() {
    const raw = sessionStorage.getItem("werwolf_session");
    return raw ? JSON.parse(raw) : null;
}

// Löscht die Sitzung (z. B. beim Verlassen des Raums)
export function clearSession() {
    sessionStorage.removeItem("werwolf_session");
}

export function buildVoteSummary(players, votes, titleText) {
    const aliveIds = Object.keys(players).filter((id) => players[id].alive);
    const grouped = {};
    aliveIds.forEach((id) => { grouped[id] = []; });
    Object.entries(votes || {}).forEach(([voter, target]) => {
        if (grouped[target]) grouped[target].push(escapeHTML(players[voter]?.name || "?"));
    });
    aliveIds.sort((a, b) => grouped[b].length - grouped[a].length);

    const items = aliveIds.map((id) => {
        const list = grouped[id];
        const names = list.length ? ` <span style="color:#aaa;font-size:0.85rem;">(${list.join(", ")})</span>` : "";
        return `<li style="padding:4px 0;"><strong>${escapeHTML(players[id].name)}:</strong> ${list.length} Stimmen${names}</li>`;
    }).join("");
    return `<p style="font-weight:bold;margin-bottom:8px;">${titleText}</p><ul style="list-style:none;text-align:left;background:#262626;padding:10px;border-radius:8px;">${items}</ul>`;
}

// Schützt vor fehlerhafter Darstellung durch Sonderzeichen (<, >, &) in Spielernamen
export function escapeHTML(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}