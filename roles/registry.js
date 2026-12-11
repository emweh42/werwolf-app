export const ROLES_REGISTRY = {
    "Werwolf": {
        icon: "🐺",
        defaultCount: 1,
        minCount: 1,
        maxCount: 99,
        nightPhase: "night_wolves",
        phaseTitle: "🐺 Werwölfe erwachen",
        modulePath: "./roles/werewolf.js"
    },
    "Seherin": {
        icon: "🔮",
        defaultCount: 1,
        maxCount: 1,
        nightPhase: "night_seer",
        phaseTitle: "🔮 Seherin erwacht",
        modulePath: "./roles/seer.js"
    },
    "Hexe": {
        icon: "🧪",
        defaultCount: 1,
        maxCount: 1,
        nightPhase: "night_witch",
        phaseTitle: "🧪 Hexe erwacht",
        modulePath: "./roles/witch.js"
    },
    "Narr": {
        icon: "🤡",
        defaultCount: 0,
        maxCount: 99,
        nightPhase: null,
        modulePath: "./roles/jester.js"
    },
    "Jäger": {
        icon: "🔫",
        defaultCount: 0,
        maxCount: 99,
        nightPhase: null,
        modulePath: "./roles/hunter.js"
    }
};
