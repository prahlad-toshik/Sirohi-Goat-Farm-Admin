// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN NOTIFICATION SYSTEM
// VERSION 1.2.0
// PHASE 10 - STEP 7F.11A
// FILE: admin-notifications.js
// ========================================

import {
    app,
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

const DEVICE_COLLECTION =
    COLLECTIONS.ADMIN_DEVICES || "adminDevices";

const DEVICE_STORAGE_KEY =
    `sirohi_admin_device_${ADMIN_UID}`;

const STORAGE_PREFIX =
    `sirohi_admin_${ADMIN_UID}_`;

const STORAGE_KEYS = {

    settings:
        STORAGE_PREFIX + "notification_settings",

    history:
        STORAGE_PREFIX + "notification_history",

    seen:
        STORAGE_PREFIX + "seen_requests"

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
// GLOBAL STATE
// ========================================

let settings = { ...DEFAULT_SETTINGS };

let notifications = [];

let seenRequests = new Set();

let knownRequests = new Set();

let unsubscribeRequests = null;

let unsubscribeDevices = null;

let unsubscribeMessaging = null;

let initialSnapshot = true;

let pendingRequests = 0;

let audioContext = null;

let sessionVersion = 0;

let currentDeviceRegistered = false;

let deviceStateKnown = false;


// ========================================
// ADMIN SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function validSession(version) {

    return isAdmin()

        && sessionVersion === version;

}


// ========================================
// SAFE DOM HELPERS
// ========================================

function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent = value;

    }

}

function setHidden(id, hidden) {

    const element = $(id);

    if (element) {

        element.hidden = hidden;

    }

}

function setDisabled(id, disabled) {

    const element = $(id);

    if (element) {

        element.disabled = disabled;

    }

}

function setChecked(id, checked) {

    const element = $(id);

    if (element) {

        element.checked = checked;

    }

}

function on(id, event, handler) {

    $(id)?.addEventListener(

        event,

        handler

    );

}


// ========================================
// SAFE LOCAL STORAGE
// ========================================

function readStorage(key, fallback) {

    try {

        const value = localStorage.getItem(key);

        return value

            ? JSON.parse(value)

            : fallback;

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
// GET CURRENT DEVICE ID
// ========================================

function getCurrentDeviceId() {

    try {

        const id = localStorage.getItem(

            DEVICE_STORAGE_KEY

        );

        return id

            && /^[a-f0-9]{32}$/.test(id)

                ? id

                : null;

    } catch {

        return null;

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

    return new Intl.NumberFormat(

        "en-IN",

        {

            style: "currency",

            currency: "INR",

            maximumFractionDigits: 2

        }

    ).format(Number(value) || 0);

}


// ========================================
// DATE FORMAT
// ========================================

function formatDate(value) {

    try {

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {

            return "Unknown";

        }

        return date.toLocaleString(

            "en-IN",

            {

                timeZone: "Asia/Kolkata",

                dateStyle: "medium",

                timeStyle: "short"

            }

        );

    } catch {

        return "Unknown";

    }

}


// ========================================
// SETTINGS MESSAGE
// ========================================

function showMessage(

    message,

    type = "success"

) {

    const element =

        $("notificationSettingsMessage");

    if (!element) return;

    element.textContent = message;

    element.className =

        `notification-message ${type}`;

}


// ========================================
// CONNECTION STATUS
// ========================================

function updateConnectionStatus(

    message,

    connected = false

) {

    const element =

        $("notificationConnectionStatus");

    if (!element) return;

    element.textContent = message;

    element.className = connected

        ? "notification-status connected"

        : "notification-status disconnected";

}


// ========================================
// LOAD LOCAL DATA
// ========================================

function loadLocalData() {

    const saved = readStorage(

        STORAGE_KEYS.settings,

        {}

    ) || {};

    settings = {

        liveAlerts:

            saved.liveAlerts !== false,

        sound:

            saved.sound === true,

        browserNotifications:

            saved.browserNotifications === true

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

    const values = Array.from(

        seenRequests

    ).slice(-MAX_SEEN_REQUESTS);

    seenRequests = new Set(values);

    writeStorage(

        STORAGE_KEYS.seen,

        values

    );

}


// ========================================
// SAVE SETTINGS
// ========================================

function saveSettings() {

    return writeStorage(

        STORAGE_KEYS.settings,

        settings

    );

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

    const element =

        $("browserPermissionStatus");

    const button =

        $("enableBrowserNotifications");

    if (!element || !button) return;

    if (!isAdmin()) {

        button.disabled = true;

        element.textContent = "Not Connected";

        return;

    }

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

    button.disabled =

        permission === "denied";

    button.textContent =

        settings.browserNotifications

        && permission === "granted"

            ? "Enabled"

            : "Enable";

}


// ========================================
// BACKGROUND PUSH STATUS
// ========================================

function updateBackgroundStatus() {

    const element =

        $("backgroundPushStatus");

    if (!element) return;

    if (!deviceStateKnown) {

        element.textContent = "Checking Device...";

        return;

    }

    element.textContent = currentDeviceRegistered

        ? "Device Registered"

        : "Device Not Registered";

}


// ========================================
// APPLY SETTINGS
// ========================================

function applySettings() {

    setChecked(

        "enableLiveAlerts",

        settings.liveAlerts

    );

    setChecked(

        "enableNotificationSound",

        settings.sound

    );

    updateBrowserPermission();

    updateBackgroundStatus();

    setText(

        "notificationMode",

        settings.liveAlerts

            ? "Live Dashboard Alerts"

            : "Live Alerts Disabled"

    );

}


// ========================================
// ENABLE NOTIFICATION CONTROLS
// ========================================

function enableControls(enabled) {

    const ids = [

        "enableLiveAlerts",

        "enableNotificationSound",

        "saveNotificationSettings",

        "testNotificationBtn",

        "disableNotificationsBtn",

        "markAllNotificationsRead",

        "clearNotificationsBtn",

        "notificationFilter"

    ];

    ids.forEach(id => {

        setDisabled(id, !enabled);

    });

    if (enabled) {

        updateBrowserPermission();

    } else {

        setDisabled(

            "enableBrowserNotifications",

            true

        );

    }

}


// ========================================
// INITIALIZE AUDIO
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

        if (

            audioContext.state === "suspended"

        ) {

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

            oscillator.frequency.value =

                frequency;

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

            gain.connect(

                audioContext.destination

            );

            oscillator.start(time);

            oscillator.stop(time + 0.16);

        });

    } catch (error) {

        console.warn(

            "Notification audio unavailable."

        );

    }

}


// ========================================
// OPEN BOOKING REQUESTS
// ========================================

function openBookingRequests() {

    if (!isAdmin()) return;

    document.querySelector(

        '[data-page="requestsPage"]'

    )?.click();

}


// ========================================
// SHOW TOAST
// ========================================

function showToast(notification) {

    if (!isAdmin()) return;

    const container =

        $("notificationToastContainer");

    if (!container) return;

    const toast =

        document.createElement("div");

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

            ${notification.type === "booking" ? `

                <button

                    type="button"

                    class="notification-toast-open">

                    View Requests

                </button>

            ` : ""}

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

    )?.addEventListener("click", () => {

        markNotificationRead(notification.id);

        openBookingRequests();

        toast.remove();

    });

    toast.querySelector(

        ".notification-toast-close"

    )?.addEventListener("click", () => {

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
// FOREGROUND BROWSER NOTIFICATION
// ========================================

function showBrowserNotification(notification) {

    if (!isAdmin()) return;

    if (!settings.browserNotifications) return;

    // Registered devices already receive FCM.
    // Avoid an additional local system alert.

    if (

        !deviceStateKnown

        || currentDeviceRegistered

    ) return;

    if (

        !("Notification" in window)

        || Notification.permission !== "granted"

    ) return;

    try {

        const browserNotification =

            new Notification(

                FARM_NAME,

                {

                    body:

                        notification.type === "test"

                            ? "Farm test notification."

                            : "New booking alert. Open the admin panel to review.",

                    tag: notification.id

                }

            );

        browserNotification.onclick = () => {

            if (isAdmin()) {

                window.focus();

                markNotificationRead(

                    notification.id

                );

                if (

                    notification.type === "booking"

                ) {

                    openBookingRequests();

                }

            }

            browserNotification.close();

        };

        setTimeout(() => {

            browserNotification.close();

        }, 10000);

    } catch {

        console.warn(

            "Foreground system notification unavailable."

        );

    }

}


// ========================================
// ADD NOTIFICATION
// ========================================

function addNotification(

    notification,

    displayAlert = true

) {

    if (!isAdmin()) return false;

    if (

        notifications.some(

            item => item.id === notification.id

        )

    ) {

        return false;

    }

    notifications.unshift({

        ...notification,

        read: false,

        createdAt:

            notification.createdAt

            || new Date().toISOString()

    });

    saveHistory();

    updateStatistics();

    renderNotifications();

    if (displayAlert) {

        showToast(notification);

        playNotificationSound();

        showBrowserNotification(notification);

    }

    return true;

}


// ========================================
// VALIDATE REQUEST ID
// ========================================

function validRequestId(id) {

    return typeof id === "string"

        && /^[A-Za-z0-9_-]{1,150}$/.test(id);

}


// ========================================
// PROCESS BOOKING ALERT
// SHARED FIRESTORE / FCM DEDUPLICATION
// ========================================

function processBookingAlert(

    id,

    request = {},

    source = "firestore"

) {

    if (!isAdmin()) return;

    if (!validRequestId(id)) return;

    if (seenRequests.has(id)) return;

    seenRequests.add(id);

    saveSeenRequests();

    if (!settings.liveAlerts) return;

    if (

        source === "firestore"

        && request.status !== "Pending Approval"

    ) {

        return;

    }

    let message =

        "A new booking request has been received.";

    if (request.goatName) {

        const goatName = String(

            request.goatName

        ).slice(0, 150);

        message =

            `${goatName} — ${money(request.goatPrice)} — Pending Approval`;

    }

    addNotification({

        id: `booking_${id}`,

        type: "booking",

        requestId: id,

        title: "New Goat Booking Request",

        message,

        source

    });

}


// ========================================
// START FIRESTORE LISTENER
// ========================================

function startNotificationListener() {

    if (!isAdmin()) return;

    if (unsubscribeRequests) {

        unsubscribeRequests();

        unsubscribeRequests = null;

    }

    const currentSession = sessionVersion;

    initialSnapshot = true;

    knownRequests = new Set();

    updateConnectionStatus("Connecting...");

    setHidden(

        "notificationLoading",

        false

    );

    setHidden(

        "notificationEmpty",

        true

    );

    unsubscribeRequests = onSnapshot(

        collection(db, REQUEST_COLLECTION),

        {

            includeMetadataChanges: true

        },

        snapshot => {

            if (!validSession(currentSession)) {

                return;

            }

            if (snapshot.metadata.fromCache) {

                updateConnectionStatus(

                    "Waiting for Server"

                );

                return;

            }

            pendingRequests =

                snapshot.docs.filter(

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

            setHidden(

                "notificationLoading",

                true

            );

            if (initialSnapshot) {

                // Establish a baseline without
                // alerting for old booking requests.

                snapshot.docs.forEach(item => {

                    knownRequests.add(item.id);

                    seenRequests.add(item.id);

                });

                initialSnapshot = false;

                saveSeenRequests();

                updateStatistics();

                renderNotifications();

                return;

            }

            // Compare the full authoritative
            // snapshot to avoid missing documents
            // first received through local cache.

            snapshot.docs.forEach(item => {

                if (

                    !knownRequests.has(item.id)

                ) {

                    knownRequests.add(item.id);

                    processBookingAlert(

                        item.id,

                        item.data(),

                        "firestore"

                    );

                }

            });

            updateStatistics();

            renderNotifications();

        },

        error => {

            if (!validSession(currentSession)) {

                return;

            }

            console.error(

                "Notification listener failed:",

                error.code

            );

            updateConnectionStatus(

                "Connection Failed"

            );

            setHidden(

                "notificationLoading",

                true

            );

            renderNotifications();

            showMessage(

                "Unable to load live booking alerts.",

                "error"

            );

        }

    );

}


// ========================================
// MONITOR CURRENT REGISTERED DEVICE
// ========================================

function startDeviceMonitor() {

    if (!isAdmin()) return;

    if (unsubscribeDevices) {

        unsubscribeDevices();

        unsubscribeDevices = null;

    }

    const currentSession = sessionVersion;

    unsubscribeDevices = onSnapshot(

        collection(db, DEVICE_COLLECTION),

        {

            includeMetadataChanges: true

        },

        snapshot => {

            if (

                !validSession(currentSession)

                || snapshot.metadata.fromCache

            ) return;

            const currentId =

                getCurrentDeviceId();

            currentDeviceRegistered =

                snapshot.docs.some(item => {

                    const device = item.data();

                    return item.id === currentId

                        && device.uid === ADMIN_UID

                        && device.enabled === true;

                });

            deviceStateKnown = true;

            updateBackgroundStatus();

        },

        error => {

            if (!validSession(currentSession)) {

                return;

            }

            deviceStateKnown = false;

            updateBackgroundStatus();

            console.warn(

                "Device monitoring unavailable:",

                error.code

            );

        }

    );

}


// ========================================
// FOREGROUND FCM MESSAGE HANDLING
// NO SERVICE WORKER REGISTRATION HERE
// ========================================

async function startForegroundMessaging() {

    if (!isAdmin()) return;

    const currentSession = sessionVersion;

    try {

        if (

            !window.isSecureContext

            || !("serviceWorker" in navigator)

            || !("Notification" in window)

        ) return;

        const sdk = await import(

            "https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging.js"

        );

        if (!await sdk.isSupported()) {

            return;

        }

        if (!validSession(currentSession)) {

            return;

        }

        const messaging = sdk.getMessaging(app);

        if (unsubscribeMessaging) {

            unsubscribeMessaging();

        }

        unsubscribeMessaging = sdk.onMessage(

            messaging,

            payload => {

                if (

                    !validSession(currentSession)

                ) return;

                const data = payload.data || {};

                if (

                    data.type ===

                    "NEW_BOOKING_REQUEST"

                ) {

                    processBookingAlert(

                        data.requestId,

                        {},

                        "fcm"

                    );

                }

            }

        );

        console.log(

            "Foreground FCM listener initialized."

        );

    } catch (error) {

        console.warn(

            "Optional foreground FCM unavailable:",

            error.code || error.message

        );

    }

}


// ========================================
// STOP NOTIFICATION SERVICES
// ========================================

function stopServices() {

    sessionVersion++;

    if (unsubscribeRequests) {

        unsubscribeRequests();

        unsubscribeRequests = null;

    }

    if (unsubscribeDevices) {

        unsubscribeDevices();

        unsubscribeDevices = null;

    }

    if (unsubscribeMessaging) {

        unsubscribeMessaging();

        unsubscribeMessaging = null;

    }

    initialSnapshot = true;

    knownRequests = new Set();

    currentDeviceRegistered = false;

    deviceStateKnown = false;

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

    const filter =

        $("notificationFilter")?.value || "all";

    const filtered = notifications.filter(

        item => {

            if (filter === "unread") {

                return !item.read;

            }

            if (filter === "read") {

                return item.read;

            }

            return true;

        }

    );

    setHidden(

        "notificationEmpty",

        filtered.length > 0

    );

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
// DELETE NOTIFICATION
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

on(

    "markAllNotificationsRead",

    "click",

    () => {

        if (!isAdmin()) return;

        notifications.forEach(item => {

            item.read = true;

        });

        saveHistory();

        updateStatistics();

        renderNotifications();

        showMessage(

            "All notifications marked as read."

        );

    }

);


// ========================================
// CLEAR HISTORY
// ========================================

on(

    "clearNotificationsBtn",

    "click",

    () => {

        if (!isAdmin()) return;

        if (!confirm(

            "Clear notification history on this device?"

        )) return;

        notifications = [];

        // Retain seen request IDs to avoid
        // recreating previously deleted alerts.

        saveHistory();

        updateStatistics();

        renderNotifications();

        showMessage(

            "Notification history cleared."

        );

    }

);


// ========================================
// NOTIFICATION FILTER
// ========================================

on(

    "notificationFilter",

    "change",

    renderNotifications

);


// ========================================
// NOTIFICATION ITEM ACTIONS
// ========================================

on(

    "notificationList",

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

on(

    "saveNotificationSettings",

    "click",

    async () => {

        if (!isAdmin()) return;

        const currentSession = sessionVersion;

        settings.liveAlerts =

            $("enableLiveAlerts")?.checked

            ?? true;

        settings.sound =

            $("enableNotificationSound")?.checked

            ?? false;

        let audioReady = true;

        if (settings.sound) {

            audioReady = await initializeAudio();

        }

        if (!validSession(currentSession)) {

            return;

        }

        const saved = saveSettings();

        applySettings();

        if (!audioReady) {

            showMessage(

                "Settings applied. Sound is currently unavailable.",

                "warning"

            );

            return;

        }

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

on(

    "enableBrowserNotifications",

    "click",

    async () => {

        if (!isAdmin()) return;

        const currentSession = sessionVersion;

        if (

            !window.isSecureContext

            || !("Notification" in window)

        ) {

            showMessage(

                "Browser notifications are unsupported.",

                "error"

            );

            return;

        }

        try {

            const permission =

                await Notification.requestPermission();

            if (!validSession(currentSession)) {

                return;

            }

            settings.browserNotifications =

                permission === "granted";

            saveSettings();

            updateBrowserPermission();

            showMessage(

                permission === "granted"

                    ? "Browser notification permission granted."

                    : "Notification permission was not granted.",

                permission === "granted"

                    ? "success"

                    : "warning"

            );

        } catch {

            showMessage(

                "Unable to enable browser notifications.",

                "error"

            );

        }

    }

);


// ========================================
// DISABLE LOCAL LIVE ALERTS
// DOES NOT REMOVE BACKGROUND PUSH DEVICE
// ========================================

on(

    "disableNotificationsBtn",

    "click",

    () => {

        if (!isAdmin()) return;

        settings.liveAlerts = false;

        settings.sound = false;

        settings.browserNotifications = false;

        saveSettings();

        applySettings();

        $("notificationToastContainer")

            ?.replaceChildren();

        showMessage(

            "Live alerts disabled. To stop background push notifications, remove this device from Registered Devices.",

            "warning"

        );

    }

);


// ========================================
// LOCAL TEST NOTIFICATION
// ========================================

on(

    "testNotificationBtn",

    "click",

    async () => {

        if (!isAdmin()) return;

        const currentSession = sessionVersion;

        const audioReady =

            await initializeAudio();

        if (!validSession(currentSession)) {

            return;

        }

        addNotification({

            id: `test_${Date.now()}`,

            type: "test",

            title: "Test Notification",

            message:

                "Sirohi Goat Farm live notification system is working.",

            source: "local"

        });

        if (audioReady && !settings.sound) {

            playNotificationSound(true);

        }

        showMessage(

            audioReady

                ? "Local test alert generated successfully."

                : "Local test alert generated. Sound unavailable."

        );

    }

);


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(auth, user => {

    stopServices();

    try {

        if (

            user

            && user.uid === ADMIN_UID

        ) {

            loadLocalData();

            applySettings();

            enableControls(true);

            updateStatistics();

            renderNotifications();

            startNotificationListener();

            startDeviceMonitor();

            // Optional messaging must never
            // block the main admin login.

            void startForegroundMessaging();

        } else {

            notifications = [];

            seenRequests = new Set();

            pendingRequests = 0;

            settings = {

                ...DEFAULT_SETTINGS

            };

            if (audioContext) {

                audioContext.close()

                    .catch(() => {});

                audioContext = null;

            }

            $("notificationList")

                ?.replaceChildren();

            $("notificationToastContainer")

                ?.replaceChildren();

            enableControls(false);

            setHidden(

                "notificationLoading",

                true

            );

            setHidden(

                "notificationEmpty",

                false

            );

            updateStatistics();

            updateConnectionStatus(

                "Not Connected"

            );

            setText(

                "notificationLastSync",

                "Not Connected"

            );

            setText(

                "notificationMode",

                "Not Connected"

            );

            setText(

                "backgroundPushStatus",

                "Not Connected"

            );

            showMessage("");

        }

    } catch (error) {

        console.error(

            "Notification initialization failed:",

            error

        );

        updateConnectionStatus(

            "Initialization Failed"

        );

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

            updateBackgroundStatus();

        }

    }

);


// ========================================
// AUDIO ACTIVATION BY USER INTERACTION
// ========================================

document.addEventListener(

    "pointerdown",

    () => {

        if (

            isAdmin()

            && settings.sound

            && audioContext?.state !== "running"

        ) {

            void initializeAudio();

        }

    },

    {

        passive: true

    }

);


// ========================================
// END OF ADMIN-NOTIFICATIONS.JS
// VERSION 1.2.0
// PHASE 10 - STEP 7F.11A
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
