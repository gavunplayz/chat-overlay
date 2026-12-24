import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

// Public Firebase web configuration. Secure access with the Realtime Database rules
// documented in README.md; never put service-account credentials in this file.
const firebaseConfig = {
  apiKey: "AIzaSyDpGfFyGPq7yFzlFs05mb0O9qa1KLm8Fs",
  authDomain: "rps-battle-royale-96485.firebaseapp.com",
  databaseURL: "https://rps-battle-royale-96485-default-rtdb.firebaseio.com",
  projectId: "rps-battle-royale-96485",
  storageBucket: "rps-battle-royale-96485.firebasestorage.app",
  messagingSenderId: "649658192514",
  appId: "1:649658192514:web:c8a65945f6d25e201dda9b"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
