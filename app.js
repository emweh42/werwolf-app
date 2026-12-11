import { setupHost, reconnectHost } from "./host-lobby.js";
import { setupPlayer, reconnectPlayer } from "./player.js";
import { loadSession } from "./helpers.js";

setupHost();
setupPlayer();

// Prüfen, ob der Tab mitten aus einem laufenden Spiel neu geladen wurde
const savedSession = loadSession();
if (savedSession) {
    if (savedSession.role === "host") {
        reconnectHost(savedSession.roomCode);
    } else if (savedSession.role === "player") {
        reconnectPlayer(savedSession.roomCode, savedSession.playerId);
    }
}
