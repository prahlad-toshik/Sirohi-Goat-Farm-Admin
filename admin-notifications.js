// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN NOTIFICATION SYSTEM
// VERSION 1.0.0
// PHASE 10 - STEP 3
// FILE: admin-notifications.js
// ========================================

import {
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS
} from "./firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import {
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// CONFIGURATION
// ========================================

const $ = id => document.getElementById(id);

const FARM_NAME = "Sirohi Goat Farm";

const MAX_NOTIFICATIONS = 100;

const MAX_SEEN_REQUESTS = 2000;

const TOAST_DURATION = 7000;

const REQUEST_COLLECTION =
    COLLECTIONS.BOOKING_REQUESTS;

const STORAGE_PREFIX =
    `sirohi_admin_${ADMIN_UID}_`;

const STORAGE_KEYS = {

    settings: STORAGE_PREFIX + "notification_settings",

    history: STORAGE_PREFIX + "notification_history",

    seen: STORAGE_PREFIX + "seen_requests"

};


// ========================================
// DEFAULT SETTINGS
// ========================================

const DEFAULT_SETTINGS = {

    liveAlerts: true,

    sound: false,

    browserNotifications: false

};


// ========================================
// GLOBAL VARIABLES
// ========================================

let settings = { ...DEFAULT_SETTINGS };

let notifications = [];

let seenRequests = new Set();

let unsubscribeRequests = null;

let initialSnapshot = true;

let pendingRequests = 0;

let audioContext = null;

let sessionVersion = 0;


// ========================================
// ADMIN SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}


// ========================================
// SAFE LOCAL STORAGE
// ========================================

function readStorage(key, fallback) {

    try {

        const value = localStorage.getItem(key);

        return value ? JSON.parse(value) : fallback;

    } catch {

        return fallback;

    }

}

function writeStorage(key, value) {

    try {

        localStorage.setItem(

            key,

            JSON.stringify(value)

        );

        return true;

    } catch {

        return false;

    }

}


// ========================================
// SAFE HTML
// ========================================

function escapeHTML(value) {

    return String(value ?? "").replace(

        /[&<>"']/g,

        char => ({

            "&": "&amp;",

            "<": "&lt;",

            ">": "&gt;",

            '"': "&quot;",

            "'": "&#39;"

        })[char]

    );

}


// ========================================
// CURRENCY FORMAT
// ========================================

function money(value) {

    return new Intl.NumberFormat("en-IN", {

        style: "currency",

        currency: "INR",

        maximumFractionDigits: 2

    }).format(Number(value) || 0);

}


// ========================================
// DATE FORMAT
// ========================================

function formatDate(value) {

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {

        return "Unknown";

    }

    return date.toLocaleString("en-IN", {

        timeZone: "Asia/Kolkata",

        dateStyle: "medium",

        timeStyle: "short"

    });

}


// ========================================
// SET TEXT
// ========================================

function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent = value;

    }

}


// ========================================
// SETTINGS MESSAGE
// ========================================

function showMessage(message, type = "success") {

    const element = $("notificationSettingsMessage");

    if (!element) return;

    element.textContent = message;

    element.className =

        `notification-message ${type}`;

}


// ========================================
// LOAD LOCAL SETTINGS
// ========================================

function loadLocalData() {

    const savedSettings = readStorage(

        STORAGE_KEYS.settings,

        {}

    ) || {};

    settings = {

        liveAlerts:

            savedSettings.liveAlerts !== false,

        sound:

            savedSettings.sound === true,

        browserNotifications:

            savedSettings.browserNotifications === true

    };

    const history = readStorage(

        STORAGE_KEYS.history,

        []

    );

    notifications = Array.isArray(history)

        ? history.filter(item =>

            item

            && typeof item.id === "string"

            && typeof item.title === "string"

            && typeof item.message === "string"

        ).slice(0, MAX_NOTIFICATIONS)

        : [];

    const seen = readStorage(

        STORAGE_KEYS.seen,

        []

    );

    seenRequests = new Set(

        Array.isArray(seen)

            ? seen.filter(id =>

                typeof id === "string"

            ).slice(-MAX_SEEN_REQUESTS)

            : []

    );

}


// ========================================
// SAVE NOTIFICATION HISTORY
// ========================================

function saveHistory() {

    notifications = notifications.slice(

        0,

        MAX_NOTIFICATIONS

    );

    writeStorage(

        STORAGE_KEYS.history,

        notifications

    );

}


// ========================================
// SAVE SEEN REQUESTS
// ========================================

function saveSeenRequests() {

    const values = Array.from(seenRequests)

        .slice(-MAX_SEEN_REQUESTS);

    seenRequests = new Set(values);

    writeStorage(

        STORAGE_KEYS.seen,

        values

    );

}


// ========================================
// UPDATE CONNECTION STATUS
// ========================================

function updateConnectionStatus(

    message,

    connected = false

) {

    const element = $("notificationConnectionStatus");

    if (!element) return;

    element.textContent = message;

    element.className = connected

        ? "notification-status connected"

        : "notification-status disconnected";

}


// ========================================
// UPDATE STATISTICS
// ========================================

function updateStatistics() {

    const unread = notifications.filter(

        item => !item.read

    ).length;

    setText(

        "totalNotifications",

        notifications.length

    );

    setText(

        "unreadNotifications",

        unread

    );

    setText(

        "notificationPendingRequests",

        pendingRequests

    );

    setText("registeredDeviceCount", 0);

    const badge = $("notificationBadge");

    if (badge) {

        badge.textContent = unread > 99

            ? "99+"

            : unread;

        badge.hidden = unread === 0;

    }

}


// ========================================
// BROWSER PERMISSION STATUS
// ========================================

function updateBrowserPermission() {

    const element = $("browserPermissionStatus");

    const button = $("enableBrowserNotifications");

    if (!element || !button) return;

    if (

        !window.isSecureContext

        || !("Notification" in window)

    ) {

        element.textContent = "Not Supported";

        button.disabled = true;

        return;

    }

    const permission = Notification.permission;

    element.textContent = {

        granted: "Permission Granted",

        denied: "Permission Blocked",

        default: "Permission Required"

    }[permission] || "Unknown";

    button.disabled = permission === "denied";

    button.textContent =

        permission === "granted"

        && settings.browserNotifications

            ? "Enabled"

            : "Enable";

}


// ========================================
// APPLY SETTINGS TO UI
// ========================================

function applySettings() {

    $("enableLiveAlerts").checked =

        settings.liveAlerts;

    $("enableNotificationSound").checked =

        settings.sound;

    updateBrowserPermission();

    setText(

        "notificationMode",

        settings.liveAlerts

            ? "Live Dashboard Alerts"

            : "Live Alerts Disabled"

    );

}


// ========================================
// INITIALIZE NOTIFICATION AUDIO
// ========================================

async function initializeAudio() {

    try {

        const AudioClass =

            window.AudioContext

            || window.webkitAudioContext;

        if (!AudioClass) return false;

        if (

            !audioContext

            || audioContext.state === "closed"

        ) {

            audioContext = new AudioClass();

        }

        if (audioContext.state === "suspended") {

            await audioContext.resume();

        }

        return audioContext.state === "running";

    } catch {

        return false;

    }

}


// ========================================
// PLAY NOTIFICATION SOUND
// ========================================

function playNotificationSound(force = false) {

    if (!isAdmin()) return;

    if (!settings.sound && !force) return;

    if (

        !audioContext

        || audioContext.state !== "running"

    ) return;

    try {

        const notes = [660, 880, 1100];

        const start = audioContext.currentTime;

        notes.forEach((frequency, index) => {

            const oscillator =

                audioContext.createOscillator();

            const gain =

                audioContext.createGain();

            const time = start + index * 0.16;

            oscillator.type = "sine";

            oscillator.frequency.value = frequency;

            gain.gain.setValueAtTime(

                0.001,

                time

            );

            gain.gain.exponentialRampToValueAtTime(

                0.15,

                time + 0.02

            );

            gain.gain.exponentialRampToValueAtTime(

                0.001,

                time + 0.15

            );

            oscillator.connect(gain);

            gain.connect(audioContext.destination);

            oscillator.start(time);

            oscillator.stop(time + 0.16);

        });

    } catch (error) {

        console.warn(

            "Notification sound unavailable:",

            error

        );

    }

}


// ========================================
// OPEN BOOKING REQUESTS PAGE
// ========================================

function openBookingRequests() {

    if (!isAdmin()) return;

    const button = document.querySelector(

        '[data-page="requestsPage"]'

    );

    if (button) {

        button.click();

    }

}


// ========================================
// SHOW TOAST NOTIFICATION
// ========================================

function showToast(notification) {

    if (!isAdmin()) return;

    const container =

        $("notificationToastContainer");

    if (!container) return;

    const toast = document.createElement("div");

    toast.className = "notification-toast";

    toast.innerHTML = `

        <div class="notification-toast-icon">

            🔔

        </div>

        <div class="notification-toast-content">

            <strong>

                ${escapeHTML(notification.title)}

            </strong>

            <p>

                ${escapeHTML(notification.message)}

            </p>

            <button

                type="button"

                class="notification-toast-open">

                View Requests

            </button>

        </div>

        <button

            type="button"

            class="notification-toast-close"

            aria-label="Close notification">

            ×

        </button>

    `;

    toast.querySelector(

        ".notification-toast-open"

    ).addEventListener("click", () => {

        markNotificationRead(notification.id);

        openBookingRequests();

        toast.remove();

    });

    toast.querySelector(

        ".notification-toast-close"

    ).addEventListener("click", () => {

        toast.remove();

    });

    container.appendChild(toast);

    while (container.children.length > 3) {

        container.firstElementChild.remove();

    }

    setTimeout(() => {

        toast.remove();

    }, TOAST_DURATION);

}


// ========================================
// SHOW BROWSER NOTIFICATION
// FOREGROUND ONLY
// ========================================

function showBrowserNotification(notification) {

    if (!isAdmin()) return;

    if (!settings.browserNotifications) return;

    if (!("Notification" in window)) return;

    if (Notification.permission !== "granted") return;

    try {

        // Do not include customer personal data.

        const browserNotification = new Notification(

            FARM_NAME,

            {

                body: "New farm booking alert. Open the admin panel to review.",

                tag: notification.id

            }

        );

        browserNotification.onclick = () => {

            if (isAdmin()) {

                window.focus();

                markNotificationRead(notification.id);

                openBookingRequests();

            }

            browserNotification.close();

        };

        setTimeout(() => {

            browserNotification.close();

        }, 10000);

    } catch (error) {

        console.warn(

            "System notification unavailable:",

            error

        );

    }

}


// ========================================
// CREATE NEW NOTIFICATION
// ========================================

function addNotification(notification) {

    if (!isAdmin()) return;

    if (notifications.some(

        item => item.id === notification.id

    )) return;

    notifications.unshift({

        ...notification,

        read: false,

        createdAt: new Date().toISOString()

    });

    saveHistory();

    updateStatistics();

    renderNotifications();

    showToast(notification);

    playNotificationSound();

    showBrowserNotification(notification);

}


// ========================================
// PROCESS NEW BOOKING REQUEST
// ========================================

function processNewRequest(id, request) {

    if (!isAdmin()) return;

    if (seenRequests.has(id)) return;

    seenRequests.add(id);

    if (!settings.liveAlerts) return;

    if (request.status !== "Pending Approval") {

        return;

    }

    const goatName = String(

        request.goatName || "Sirohi Goat"

    ).slice(0, 150);

    addNotification({

        id: `booking_${id}`,

        type: "booking",

        requestId: id,

        title: "New Goat Booking Request",

        message:

            `${goatName} — ${money(request.goatPrice)} — Pending Approval`

    });

}


// ========================================
// START REAL-TIME FIRESTORE LISTENER
// ========================================

function startNotificationListener() {

    if (!isAdmin()) return;

    stopNotificationListener();

    initialSnapshot = true;

    const currentSession = sessionVersion;

    updateConnectionStatus("Connecting...");

    $("notificationLoading").hidden = false;

    $("notificationEmpty").hidden = true;

    unsubscribeRequests = onSnapshot(

        collection(db, REQUEST_COLLECTION),

        { includeMetadataChanges: true },

        snapshot => {

            if (

                !isAdmin()

                || currentSession !== sessionVersion

            ) return;

            // Wait for authoritative server data.

            if (snapshot.metadata.fromCache) {

                updateConnectionStatus(

                    "Waiting for Server"

                );

                return;

            }

            pendingRequests = snapshot.docs.filter(

                item =>

                    item.data().status

                    === "Pending Approval"

            ).length;

            updateConnectionStatus(

                "Connected",

                true

            );

            setText(

                "notificationLastSync",

                formatDate(new Date())

            );

            $("notificationLoading").hidden = true;

            if (initialSnapshot) {

                // Do not alert for all historical requests.

                snapshot.docs.forEach(item => {

                    seenRequests.add(item.id);

                });

                initialSnapshot = false;

                saveSeenRequests();

                updateStatistics();

                renderNotifications();

                return;

            }

            snapshot.docChanges().forEach(change => {

                if (change.type === "added") {

                    processNewRequest(

                        change.doc.id,

                        change.doc.data()

                    );

                }

            });

            saveSeenRequests();

            updateStatistics();

            renderNotifications();

        },

        error => {

            if (

                currentSession !== sessionVersion

                || !isAdmin()

            ) return;

            console.error(

                "Notification listener error:",

                error

            );

            updateConnectionStatus(

                "Connection Failed"

            );

            $("notificationLoading").hidden = true;

            renderNotifications();

            showMessage(

                "Unable to connect to Firebase notifications.",

                "error"

            );

        }

    );

}


// ========================================
// STOP FIRESTORE LISTENER
// ========================================

function stopNotificationListener() {

    sessionVersion++;

    if (unsubscribeRequests) {

        unsubscribeRequests();

        unsubscribeRequests = null;

    }

    initialSnapshot = true;

}


// ========================================
// RENDER NOTIFICATION HISTORY
// ========================================

function renderNotifications() {

    const container = $("notificationList");

    if (!container) return;

    if (!isAdmin()) {

        container.replaceChildren();

        return;

    }

    const filter = $("notificationFilter").value;

    const filtered = notifications.filter(item => {

        if (filter === "unread") {

            return !item.read;

        }

        if (filter === "read") {

            return item.read;

        }

        return true;

    });

    $("notificationEmpty").hidden =

        filtered.length > 0;

    container.innerHTML = filtered.map(item => `

        <article class="notification-item

            ${item.read ? "read" : "unread"}">

            <div class="notification-item-icon">

                ${item.type === "test" ? "🔔" : "🐐"}

            </div>

            <div class="notification-item-content">

                <h3>

                    ${escapeHTML(item.title)}

                </h3>

                <p>

                    ${escapeHTML(item.message)}

                </p>

                <small>

                    ${escapeHTML(

                        formatDate(item.createdAt)

                    )}

                </small>

                <div class="notification-item-actions">

                    ${item.type === "booking" ? `

                        <button

                            type="button"

                            data-notification-action="open"

                            data-id="${escapeHTML(item.id)}">

                            View Request

                        </button>

                    ` : ""}

                    ${!item.read ? `

                        <button

                            type="button"

                            data-notification-action="read"

                            data-id="${escapeHTML(item.id)}">

                            Mark Read

                        </button>

                    ` : ""}

                    <button

                        type="button"

                        data-notification-action="delete"

                        data-id="${escapeHTML(item.id)}">

                        Delete

                    </button>

                </div>

            </div>

            ${!item.read ? `

                <span class="notification-unread-dot">

                </span>

            ` : ""}

        </article>

    `).join("");

}


// ========================================
// MARK NOTIFICATION AS READ
// ========================================

function markNotificationRead(id) {

    if (!isAdmin()) return;

    const notification = notifications.find(

        item => item.id === id

    );

    if (!notification) return;

    notification.read = true;

    saveHistory();

    updateStatistics();

    renderNotifications();

}


// ========================================
// DELETE INDIVIDUAL NOTIFICATION
// ========================================

function deleteNotification(id) {

    if (!isAdmin()) return;

    notifications = notifications.filter(

        item => item.id !== id

    );

    saveHistory();

    updateStatistics();

    renderNotifications();

}


// ========================================
// MARK ALL AS READ
// ========================================

$("markAllNotificationsRead").addEventListener(

    "click",

    () => {

        if (!isAdmin()) return;

        notifications.forEach(item => {

            item.read = true;

        });

        saveHistory();

        updateStatistics();

        renderNotifications();

        showMessage("All notifications marked as read.");

    }

);


// ========================================
// CLEAR NOTIFICATION HISTORY
// ========================================

$("clearNotificationsBtn").addEventListener(

    "click",

    () => {

        if (!isAdmin()) return;

        if (!confirm(

            "Clear notification history on this device?"

        )) return;

        notifications = [];

        saveHistory();

        updateStatistics();

        renderNotifications();

        showMessage("Notification history cleared.");

    }

);


// ========================================
// NOTIFICATION FILTER
// ========================================

$("notificationFilter").addEventListener(

    "change",

    renderNotifications

);


// ========================================
// NOTIFICATION ITEM ACTIONS
// ========================================

$("notificationList").addEventListener(

    "click",

    event => {

        if (!isAdmin()) return;

        const button = event.target.closest(

            "[data-notification-action]"

        );

        if (!button) return;

        const id = button.dataset.id;

        const action =

            button.dataset.notificationAction;

        if (action === "read") {

            markNotificationRead(id);

        }

        if (action === "delete") {

            deleteNotification(id);

        }

        if (action === "open") {

            markNotificationRead(id);

            openBookingRequests();

        }

    }

);


// ========================================
// SAVE NOTIFICATION SETTINGS
// ========================================

$("saveNotificationSettings").addEventListener(

    "click",

    async () => {

        if (!isAdmin()) return;

        settings.liveAlerts =

            $("enableLiveAlerts").checked;

        settings.sound =

            $("enableNotificationSound").checked;

        if (settings.sound) {

            await initializeAudio();

        }

        if (!isAdmin()) return;

        const saved = writeStorage(

            STORAGE_KEYS.settings,

            settings

        );

        applySettings();

        showMessage(

            saved

                ? "Notification settings saved successfully."

                : "Settings applied for this session only.",

            saved ? "success" : "warning"

        );

    }

);


// ========================================
// ENABLE BROWSER NOTIFICATIONS
// ========================================

$("enableBrowserNotifications").addEventListener(

    "click",

    async () => {

        if (!isAdmin()) return;

        if (

            !window.isSecureContext

            || !("Notification" in window)

        ) {

            showMessage(

                "Browser notifications are not supported on this device.",

                "error"

            );

            return;

        }

        try {

            const permission =

                await Notification.requestPermission();

            if (!isAdmin()) return;

            settings.browserNotifications =

                permission === "granted";

            writeStorage(

                STORAGE_KEYS.settings,

                settings

            );

            updateBrowserPermission();

            if (permission === "granted") {

                showMessage(

                    "Browser notification permission granted."

                );

            } else {

                showMessage(

                    "Browser notification permission was not granted.",

                    "warning"

                );

            }

        } catch (error) {

            showMessage(

                "Unable to enable browser notifications.",

                "error"

            );

        }

    }

);


// ========================================
// DISABLE ALL LIVE ALERTS
// ========================================

$("disableNotificationsBtn").addEventListener(

    "click",

    () => {

        if (!isAdmin()) return;

        settings.liveAlerts = false;

        settings.sound = false;

        settings.browserNotifications = false;

        writeStorage(

            STORAGE_KEYS.settings,

            settings

        );

        applySettings();

        $("notificationToastContainer")

            .replaceChildren();

        showMessage("Live notifications disabled.");

    }

);


// ========================================
// TEST NOTIFICATION
// ========================================

$("testNotificationBtn").addEventListener(

    "click",

    async () => {

        if (!isAdmin()) return;

        const audioReady = await initializeAudio();

        if (!isAdmin()) return;

        addNotification({

            id: `test_${Date.now()}`,

            type: "test",

            title: "Test Notification",

            message:

                "Sirohi Goat Farm notification system is working."

        });

        if (audioReady && !settings.sound) {

            playNotificationSound(true);

        }

        showMessage(

            audioReady

                ? "Test alert generated."

                : "Test alert generated. Audio is unavailable."

        );

    }

);


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(auth, user => {

    stopNotificationListener();

    if (user && user.uid === ADMIN_UID) {

        loadLocalData();

        applySettings();

        updateStatistics();

        renderNotifications();

        startNotificationListener();

    } else {

        notifications = [];

        seenRequests = new Set();

        pendingRequests = 0;

        settings = { ...DEFAULT_SETTINGS };

        if (audioContext) {

            audioContext.close().catch(() => {});

            audioContext = null;

        }

        $("notificationList").replaceChildren();

        $("notificationToastContainer")

            .replaceChildren();

        $("notificationLoading").hidden = true;

        $("notificationEmpty").hidden = false;

        updateStatistics();

        updateConnectionStatus("Not Connected");

        setText(

            "notificationLastSync",

            "Not Connected"

        );

        showMessage("");

    }

});


// ========================================
// PAGE VISIBILITY
// ========================================

document.addEventListener(

    "visibilitychange",

    () => {

        if (

            isAdmin()

            && document.visibilityState === "visible"

        ) {

            updateBrowserPermission();

        }

    }

);

// ========================================
// FIREBASE SERVICE WORKER REGISTRATION
// PHASE 10 - STEP 5
// ========================================

let messagingServiceWorker = null;

async function registerMessagingServiceWorker() {

    if (!isAdmin()) {

        return null;

    }

    if (

        !window.isSecureContext

        || !("serviceWorker" in navigator)

    ) {

        console.warn(

            "Service workers are not supported."

        );

        return null;

    }

    try {

        const workerURL = new URL(

            "./firebase-messaging-sw.js",

            import.meta.url

        );

        const scopeURL = new URL(

            "./",

            import.meta.url

        );

        // Avoid replacing an unrelated service worker.

        const existing = await navigator.serviceWorker
            .getRegistration(scopeURL.href);

        if (existing) {

            const worker = existing.active

                || existing.waiting

                || existing.installing;

            if (

                worker

                && worker.scriptURL !== workerURL.href

            ) {

                throw new Error(

                    "Another service worker is already registered."

                );

            }

        }

        messagingServiceWorker =

            await navigator.serviceWorker.register(

                workerURL.href,

                {

                    scope: scopeURL.href

                }

            );

        console.log(

            "Firebase messaging service worker registered:",

            messagingServiceWorker.scope

        );

        return messagingServiceWorker;

    } catch (error) {

        console.error(

            "Service worker registration failed:",

            error

        );

        return null;

    }

}


// ========================================
// REGISTER FOR AUTHORIZED ADMIN
// ========================================

onAuthStateChanged(auth, user => {

    if (user && user.uid === ADMIN_UID) {

        registerMessagingServiceWorker();

    }

});

// ========================================
// END OF ADMIN-NOTIFICATIONS.JS
// VERSION 1.0.0
// PHASE 10 - STEP 3
// ========================================
