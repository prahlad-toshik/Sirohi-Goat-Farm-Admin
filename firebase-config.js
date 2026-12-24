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

// ========================================
// FIRESTORE COLLECTIONS
// VERSION 4.0.0
// PHASE 10 - NOTIFICATION SYSTEM
// ========================================

export const COLLECTIONS = Object.freeze({

    // Goat Inventory
    GOATS: "goats",

    // Official Bookings
    BOOKINGS: "bookings",

    // Farm Settings
    SETTINGS: "settings",

    // Admin Records
    ADMINS: "admins",

    // Online Booking Requests
    BOOKING_REQUESTS: "bookingRequests",

    // Duplicate Booking Prevention
    BOOKING_LOCKS: "bookingLocks",

    // Customer Booking Tracking
    BOOKING_TRACKING: "bookingTracking",

    // Registered Notification Devices
    ADMIN_DEVICES: "adminDevices",

    // Notification Delivery History
    NOTIFICATION_LOGS: "notificationLogs",

    // Notification Processing State
    NOTIFICATION_STATE: "notificationState"

});

// Export Firebase Services

export {
    app,
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS
};

// ========================================
// NOTIFICATION CONFIGURATION
// ========================================

export const NOTIFICATION_CONFIG = Object.freeze({

    ENABLED: true,

    VERSION: "1.0.0",

    PROJECT_ID: "sirohi-goat-farm",

    SENDER_ID: "265802773310",

    WORKER_URL:
        "https://sirohi-goat-notifications.goatcare6.workers.dev",

    VAPID_KEY:
        "BL_nUuOT5Z9ywZrYWz4a4QkcMbj5kdJRCvGGVAXDJ7NZOj7M8wEpJAxzPk2pzaKLSCKeWcn_gSxi0Fu3mq9iL3U",

    SERVICE_WORKER:
        "./firebase-messaging-sw.js",

    DEFAULT_SOUND: true,

    DEFAULT_BOOKING_ALERTS: true,

    MAX_NOTIFICATION_HISTORY: 50

});
