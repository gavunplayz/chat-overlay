// Import the Firebase functions used by the project.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

// Firebase configuration for the Race Racing League project.
const firebaseConfig = {
  apiKey: "AIzaSyCJXVD-K8Yske7pQHFku4PuFsdL6U5Zjzc",
  authDomain: "race-racing-leauge.firebaseapp.com",
  databaseURL: "https://race-racing-leauge-default-rtdb.firebaseio.com",
  projectId: "race-racing-leauge",
  storageBucket: "race-racing-leauge.firebasestorage.app",
  messagingSenderId: "145209402063",
  appId: "1:145209402063:web:b5143c85148384606a8dba"
};

// Diagnostic marker: this should appear in the browser console when this file loads.
console.info("[Chat Overlay] firebase.js loaded", {
  configVersion: "2026-12-24-diagnostic-2",
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  databaseURL: firebaseConfig.databaseURL,
  apiKeyLength: firebaseConfig.apiKey ? firebaseConfig.apiKey.length : 0,
  apiKeyPreview: firebaseConfig.apiKey ? firebaseConfig.apiKey.slice(0, 6) + "…" + firebaseConfig.apiKey.slice(-4) : "MISSING"
});

// Initialize Firebase services.
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

console.info("[Chat Overlay] Firebase services initialized", {
  projectId: app.options.projectId,
  appId: app.options.appId,
  authInitialized: !!auth,
  databaseInitialized: !!db,
  appName: app.name
});

export { app, auth, db };
