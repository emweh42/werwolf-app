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
