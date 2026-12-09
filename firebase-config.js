// --- FIREBASE VERBINDUNG ---
const firebaseConfig = {
    apiKey: "AIzaSyBM6-OeoKygR38ZQK20U6Rr1KhtBQ75njM",
    authDomain: "emwerwolf-online.firebaseapp.com",
    databaseURL: "https://emwerwolf-online-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "emwerwolf-online",
    storageBucket: "emwerwolf-online.firebasestorage.app",
    messagingSenderId: "1045367487362",
    appId: "1:1045367487362:web:88d498ab7901183462ad9b"
};

// Firebase starten und Datenbank-Verbindung speichern
firebase.initializeApp(firebaseConfig);
export const db = firebase.database();