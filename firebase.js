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

// Initialize Firebase services.
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

export { app, auth, db };
