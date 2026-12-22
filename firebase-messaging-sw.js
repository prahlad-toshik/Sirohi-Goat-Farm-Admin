// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// FIREBASE MESSAGING SERVICE WORKER
// VERSION 1.0.0
// PHASE 10 - STEP 5
// FILE: firebase-messaging-sw.js
// ========================================


// ========================================
// FARM CONFIGURATION
// ========================================

const FARM_NAME = "Sirohi Goat Farm";

const ADMIN_URL = new URL(
    "./admin.html#requestsPage",
    self.location.href
).href;


// ========================================
// NOTIFICATION CLICK HANDLER
// REGISTER BEFORE FIREBASE IMPORTS
// ========================================

self.addEventListener(
    "notificationclick",
    event => {

        event.notification.close();

        event.waitUntil(

            (async () => {

                const target = new URL(ADMIN_URL);

                const windows = await clients.matchAll({

                    type: "window",

                    includeUncontrolled: true

                });

                for (const client of windows) {

                    const current = new URL(client.url);

                    if (

                        current.origin === target.origin

                        && current.pathname === target.pathname

                    ) {

                        await client.navigate(ADMIN_URL);

                        return client.focus();

                    }

                }

                return clients.openWindow(ADMIN_URL);

            })()

        );

    }

);


// ========================================
// FIREBASE SDK
// ========================================

importScripts(
    "https://www.gstatic.com/firebasejs/13.5.0/firebase-app-compat.js"
);

importScripts(
    "https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging-compat.js"
);


// ========================================
// FIREBASE CONFIGURATION
// COPY EXACT VALUES FROM firebase-config.js
// ========================================

const firebaseConfig = {

    apiKey: "AIzaSyC8ZWFidyvx_zpAgDdV9lpJAHNTWbojGhM",

    authDomain: "sirohi-goat-farm.firebaseapp.com",

    projectId: "sirohi-goat-farm",

    storageBucket: "sirohi-goat-farm.firebasestorage.app",

    messagingSenderId: "265802773310",

    appId: "1:265802773310:web:afa1d550a03df31f40f26f"

};


// ========================================
// INITIALIZE FIREBASE
// ========================================

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();


// ========================================
// SERVICE WORKER INSTALLATION
// ========================================

self.addEventListener("install", event => {

    event.waitUntil(self.skipWaiting());

});


// ========================================
// SERVICE WORKER ACTIVATION
// ========================================

self.addEventListener("activate", event => {

    event.waitUntil(self.clients.claim());

});


// ========================================
// SAFE NOTIFICATION TAG
// ========================================

function getNotificationTag(data) {

    const requestId = String(

        data?.requestId || ""

    );

    if (/^[A-Za-z0-9_-]{1,150}$/.test(requestId)) {

        return `booking_${requestId}`;

    }

    return "sirohi_farm_alert";

}


// ========================================
// BACKGROUND FCM MESSAGE
// ========================================

messaging.onBackgroundMessage(async payload => {

    // Firebase automatically displays messages
    // containing a notification payload.
    // Avoid displaying a second notification.

    if (payload.notification) {

        return;

    }

    const data = payload.data || {};

    const isBooking =

        data.type === "NEW_BOOKING_REQUEST";

    const title = isBooking

        ? "🐐 New Goat Booking Request"

        : FARM_NAME;

    const body = isBooking

        ? "A new booking request has been received. Open your admin panel to review."

        : "You have a new farm notification.";

    await self.registration.showNotification(

        title,

        {

            body,

            tag: getNotificationTag(data),

            renotify: false,

            requireInteraction: false,

            data: {

                type: isBooking

                    ? "NEW_BOOKING_REQUEST"

                    : "FARM_ALERT"

            }

        }

    );

});


// ========================================
// END OF SERVICE WORKER
// VERSION 1.0.0
// PHASE 10 - STEP 5
// ========================================
