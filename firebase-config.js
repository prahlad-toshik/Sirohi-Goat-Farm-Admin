// Sirohi Goat Farm & Breeding Setup
// Firebase Configuration

import { initializeApp } from
"https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";

import { getAuth } from
"https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import { getFirestore } from
"https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

// Firebase Project Configuration

const firebaseConfig = {
    apiKey: "AIzaSyC8ZWFidyvx_zpAgDdV9lpJAHNTWbojGhM",
    authDomain: "sirohi-goat-farm.firebaseapp.com",
    projectId: "sirohi-goat-farm",
    storageBucket: "sirohi-goat-farm.firebasestorage.app",
    messagingSenderId: "265802773310",
    appId: "1:265802773310:web:afa1d550a03df31f40f26f",
    measurementId: "G-JCFBP50Y24"
};

// Initialize Firebase

const app = initializeApp(firebaseConfig);

// Firebase Authentication

const auth = getAuth(app);

// Cloud Firestore Database

const db = getFirestore(app);

// Authorized Admin UID

const ADMIN_UID = "TpXxNK1JFUdx2ajD03FUjaWe33w1";

// Collection Names

const COLLECTIONS = Object.freeze({
    GOATS: "goats",
    BOOKINGS: "bookings",
    SETTINGS: "settings",
    ADMINS: "admins",
    BOOKING_REQUESTS: "bookingRequests",
    BOOKING_LOCKS: "bookingLocks",
    BOOKING_TRACKING: "bookingTracking",
    ADMIN_DEVICES: "adminDevices",
    NOTIFICATION_LOGS: "notificationLogs"
});

// Export Firebase Services

export {
    app,
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS
};
