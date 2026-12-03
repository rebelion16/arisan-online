// Firebase Configuration
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyCZconNoOlG64xrkd1y7QJ_TIBMNVYdRcU",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "buku-arisan-digital.firebaseapp.com",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "buku-arisan-digital",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "buku-arisan-digital.firebasestorage.app",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "326480255556",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:326480255556:web:a2dccf551e1517946e3a11",
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firestore
export const db = getFirestore(app);

// Initialize Auth
export const auth = getAuth(app);

export default app;
