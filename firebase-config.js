// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// FIREBASE CONFIGURATION
// VERSION 4.0.1
// PHASE 10 - LOGIN FIX
// ========================================

import { initializeApp } from
"https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";

import { getAuth } from
"https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import { getFirestore } from
"https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// FIREBASE PROJECT CONFIGURATION
// ========================================

const firebaseConfig = {

    apiKey: "AIzaSyC8ZWFidyvx_zpAgDdV9lpJAHNTWbojGhM",

    authDomain: "sirohi-goat-farm.firebaseapp.com",

    projectId: "sirohi-goat-farm",

    storageBucket: "sirohi-goat-farm.firebasestorage.app",

    messagingSenderId: "265802773310",

    appId: "1:265802773310:web:afa1d550a03df31f40f26f",

    measurementId: "G-JCFBP50Y24"

};


// ========================================
// INITIALIZE FIREBASE
// ========================================

const app = initializeApp(firebaseConfig);

const auth = getAuth(app);

const db = getFirestore(app);


// ========================================
// AUTHORIZED ADMIN UID
// ========================================

const ADMIN_UID = "TpXxNK1JFUdx2ajD03FUjaWe33w1";


// ========================================
// FIRESTORE COLLECTIONS
// ========================================

const COLLECTIONS = Object.freeze({

    GOATS: "goats",

    BOOKINGS: "bookings",

    SETTINGS: "settings",

    ADMINS: "admins",

    BOOKING_REQUESTS: "bookingRequests",

    BOOKING_LOCKS: "bookingLocks",

    BOOKING_TRACKING: "bookingTracking",

    ADMIN_DEVICES: "adminDevices",

    NOTIFICATION_LOGS: "notificationLogs",

    NOTIFICATION_STATE: "notificationState"

});


// ========================================
// NOTIFICATION CONFIGURATION
// ========================================

const NOTIFICATION_CONFIG = Object.freeze({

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


// ========================================
// EXPORT ALL FIREBASE SERVICES
// ========================================

export {

    app,

    auth,

    db,

    ADMIN_UID,

    COLLECTIONS,

    NOTIFICATION_CONFIG

};
