import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDtT4J3ldT3akU7uxqsPwp5J48n5IF63ng",
  authDomain: "mesarpg-afd74.firebaseapp.com",
  projectId: "mesarpg-afd74",
  storageBucket: "mesarpg-afd74.firebasestorage.app",
  messagingSenderId: "795379757728",
  appId: "1:795379757728:web:404513e94476bb92444fc5",
  measurementId: "G-B2PLK2K6RC"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);