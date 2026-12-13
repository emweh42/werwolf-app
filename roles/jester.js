export function checkJesterWin(players, lynchedId, currentDay) {
    if (lynchedId && players[lynchedId]?.role === "Narr" && currentDay === 1) {
        players[lynchedId].alive = false;
        return `🤡 ${players[lynchedId].name} (Narr) wurde an Tag 1 hingerichtet und gewinnt alleine!`;
    }
    if (currentDay === 1) {
        for (let id in players) {
            if (players[id].role === "Narr") {
                players[id].role = "Dorfbewohner";
                players[id].wasJester = true;
            }
        }
    }
    return null;
}
