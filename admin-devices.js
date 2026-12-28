// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN DEVICE MANAGEMENT
// VERSION 1.2.0
// PHASE 10 - STEP 7F.11B
// FILE: admin-devices.js
// ========================================

import {
    app,
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS,
    NOTIFICATION_CONFIG
} from "./firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import {
    collection,
    doc,
    onSnapshot,
    getDocFromServer,
    serverTimestamp,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// CONFIGURATION
// ========================================

const $ = id => document.getElementById(id);

const VAPID_KEY =
    NOTIFICATION_CONFIG.VAPID_KEY;

const DEVICE_COLLECTION =
    COLLECTIONS.ADMIN_DEVICES || "adminDevices";

const DEVICE_STORAGE_KEY =
    `sirohi_admin_device_${ADMIN_UID}`;

const TOKEN_SYNC_INTERVAL =
    60 * 60 * 1000;

const WORKER_TIMEOUT = 15000;


// ========================================
// GLOBAL STATE
// ========================================

let messagingSDK = null;

let messaging = null;

let unsubscribeDevices = null;

let registeredDevices = [];

let processing = false;

let sessionVersion = 0;

let messagingSupported = false;

let deviceStateKnown = false;

let lastTokenSync = 0;

let logoutInProgress = false;

let tokenSyncTimer = null;


// ========================================
// ADMIN SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function requireAdmin() {

    if (!isAdmin()) {

        throw new Error(
            "Unauthorized access."
        );

    }

}

function validSession(version) {

    return isAdmin()

        && version === sessionVersion;

}

function requireSession(version) {

    if (!validSession(version)) {

        throw new Error(
            "Admin session changed."
        );

    }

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

function setDisabled(id, disabled) {

    const element = $(id);

    if (element) {

        element.disabled = disabled;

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
// STATUS MESSAGES
// ========================================

function showDeviceMessage(

    message,

    type = "success"

) {

    if (!isAdmin()) return;

    const element =

        $("notificationSettingsMessage");

    if (!element) return;

    element.textContent = message;

    element.className =

        `notification-message ${type}`;

}


// ========================================
// LAZY FIREBASE MESSAGING IMPORT
// ========================================

async function loadMessagingSDK() {

    if (!messagingSDK) {

        messagingSDK = await import(

            "https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging.js"

        );

    }

    return messagingSDK;

}


// ========================================
// CHECK MESSAGING SUPPORT
// ========================================

async function checkMessagingSupport() {

    try {

        if (

            !window.isSecureContext

            || !("serviceWorker" in navigator)

            || !("Notification" in window)

            || !("PushManager" in window)

        ) {

            return false;

        }

        const sdk = await loadMessagingSDK();

        return await sdk.isSupported();

    } catch (error) {

        console.warn(

            "FCM support check unavailable:",

            error.code || error.message

        );

        return false;

    }

}


// ========================================
// INITIALIZE FIREBASE MESSAGING
// ========================================

async function initializeMessaging() {

    if (!await checkMessagingSupport()) {

        throw new Error(

            "Push notifications are unsupported on this device."

        );

    }

    const sdk = await loadMessagingSDK();

    if (!messaging) {

        messaging = sdk.getMessaging(app);

    }

    return messaging;

}


// ========================================
// VALIDATE PUBLIC VAPID KEY
// ========================================

function validateVapidKey() {

    if (

        typeof VAPID_KEY !== "string"

        || VAPID_KEY.length < 50

        || VAPID_KEY.includes("PASTE_YOUR")

    ) {

        throw new Error(

            "Public VAPID key is missing or invalid."

        );

    }

}


// ========================================
// CURRENT DEVICE ID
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
// CREATE PERSISTENT DEVICE ID
// ========================================

function getOrCreateDeviceId() {

    const existing = getCurrentDeviceId();

    if (existing) return existing;

    const bytes = crypto.getRandomValues(

        new Uint8Array(16)

    );

    const id = Array.from(bytes)

        .map(byte =>

            byte.toString(16).padStart(2, "0")

        ).join("");

    try {

        localStorage.setItem(

            DEVICE_STORAGE_KEY,

            id

        );

        if (

            localStorage.getItem(

                DEVICE_STORAGE_KEY

            ) !== id

        ) {

            throw new Error(

                "Unable to save device identifier."

            );

        }

    } catch {

        throw new Error(

            "Persistent browser storage is required for device registration."

        );

    }

    return id;

}


// ========================================
// VALIDATE DEVICE ID
// ========================================

function validDeviceId(id) {

    return typeof id === "string"

        && id.length > 0

        && id.length <= 150

        && !id.includes("/")

        && id !== "."

        && id !== "..";

}


// ========================================
// DATE FORMAT
// ========================================

function formatDate(value) {

    try {

        if (!value?.toDate) {

            return "Pending synchronization";

        }

        return value.toDate().toLocaleString(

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
// GET CURRENT DEVICE RECORD
// ========================================

function getCurrentDeviceRecord() {

    const id = getCurrentDeviceId();

    if (!id) return null;

    return registeredDevices.find(

        device => device.id === id

    ) || null;

}


// ========================================
// UPDATE DEVICE COUNTER
// ========================================

function updateDeviceCounter() {

    const count = registeredDevices.filter(

        device => device.enabled === true

    ).length;

    setText(

        "registeredDeviceCount",

        count

    );

}


// ========================================
// UPDATE REGISTRATION STATUS
// ========================================

function updateRegistrationStatus() {

    const current = getCurrentDeviceRecord();

    if (!isAdmin()) {

        setText(

            "backgroundPushStatus",

            "Not Connected"

        );

        return;

    }

    if (!deviceStateKnown) {

        setText(

            "backgroundPushStatus",

            "Checking Device..."

        );

    } else if (!messagingSupported) {

        setText(

            "backgroundPushStatus",

            "Not Supported"

        );

    } else if (

        "Notification" in window

        && Notification.permission !== "granted"

    ) {

        setText(

            "backgroundPushStatus",

            "Permission Required"

        );

    } else if (current?.enabled) {

        setText(

            "backgroundPushStatus",

            "Device Registered"

        );

    } else {

        setText(

            "backgroundPushStatus",

            "Device Not Registered"

        );

    }

    if (!processing && !logoutInProgress) {

        setText(

            "registerCurrentDeviceBtn",

            current?.enabled

                ? "Refresh This Device"

                : "Register This Device"

        );

    }

}


// ========================================
// UPDATE DEVICE CONTROLS
// ========================================

function updateDeviceControls() {

    setDisabled(

        "registerCurrentDeviceBtn",

        !isAdmin()

        || !messagingSupported

        || processing

        || logoutInProgress

    );

    setDisabled(

        "refreshDevicesBtn",

        !isAdmin()

        || processing

        || logoutInProgress

    );

    updateRegistrationStatus();

}


// ========================================
// SERVICE WORKER REGISTRATION
// SINGLE REGISTRATION RESPONSIBILITY
// ========================================

async function getMessagingWorker() {

    const workerURL = new URL(

        NOTIFICATION_CONFIG.SERVICE_WORKER

        || "./firebase-messaging-sw.js",

        import.meta.url

    );

    const scopeURL = new URL(

        "./",

        import.meta.url

    );

    if (workerURL.origin !== location.origin) {

        throw new Error(

            "Invalid service worker origin."

        );

    }

    const existing =

        await navigator.serviceWorker

            .getRegistration(scopeURL.href);

    if (existing) {

        const worker =

            existing.active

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

        if (

            existing.scope === scopeURL.href

            && existing.active?.state === "activated"

        ) {

            return existing;

        }

    }

    const registration =

        await navigator.serviceWorker.register(

            workerURL.href,

            {

                scope: scopeURL.href

            }

        );

    if (

        registration.active?.state === "activated"

    ) {

        return registration;

    }

    await new Promise((resolve, reject) => {

        const timer = setInterval(() => {

            if (

                registration.active?.state

                === "activated"

            ) {

                clearInterval(timer);

                clearTimeout(timeout);

                resolve();

            }

        }, 250);

        const timeout = setTimeout(() => {

            clearInterval(timer);

            reject(

                new Error(

                    "Service worker activation failed."

                )

            );

        }, WORKER_TIMEOUT);

    });

    return registration;

}


// ========================================
// GENERATE OR REFRESH FCM TOKEN
// ========================================

async function getMessagingToken(version) {

    requireSession(version);

    validateVapidKey();

    if (

        !("Notification" in window)

        || Notification.permission !== "granted"

    ) {

        throw new Error(

            "Notification permission is required."

        );

    }

    const instance =

        await initializeMessaging();

    requireSession(version);

    const sdk = await loadMessagingSDK();

    const registration =

        await getMessagingWorker();

    requireSession(version);

    const token = await sdk.getToken(

        instance,

        {

            vapidKey: VAPID_KEY,

            serviceWorkerRegistration:

                registration

        }

    );

    requireSession(version);

    if (

        typeof token !== "string"

        || !token

        || token.length > 4096

    ) {

        throw new Error(

            "FCM token generation failed."

        );

    }

    return token;

}


// ========================================
// SAVE DEVICE RECORD
// FIRESTORE RULES V4.0.0 COMPATIBLE
// ========================================

async function saveDeviceRecord(

    deviceId,

    token,

    version,

    explicitRegistration = false

) {

    requireSession(version);

    const deviceRef = doc(

        db,

        DEVICE_COLLECTION,

        deviceId

    );

    return runTransaction(

        db,

        async transaction => {

            requireSession(version);

            const snapshot =

                await transaction.get(deviceRef);

            requireSession(version);

            if (snapshot.exists()) {

                const existing = snapshot.data();

                if (

                    existing.uid !== ADMIN_UID

                    || existing.platform !== "web"

                ) {

                    throw new Error(

                        "Invalid device ownership."

                    );

                }

                // Automatic synchronization must not
                // reactivate a disabled device.

                if (

                    !explicitRegistration

                    && existing.enabled !== true

                ) {

                    return false;

                }

                // Avoid unnecessary Firestore writes.

                if (

                    existing.token === token

                    && existing.enabled === true

                ) {

                    return true;

                }

                transaction.update(deviceRef, {

                    token,

                    enabled: true,

                    updatedAt: serverTimestamp()

                });

                return true;

            }

            // Automatically refreshing a token must
            // never recreate a removed device.

            if (!explicitRegistration) {

                return false;

            }

            transaction.set(deviceRef, {

                uid: ADMIN_UID,

                token,

                platform: "web",

                enabled: true,

                createdAt: serverTimestamp(),

                updatedAt: serverTimestamp()

            });

            return true;

        }

    );

}


// ========================================
// REGISTER CURRENT DEVICE
// ========================================

async function registerCurrentDevice() {

    if (

        !isAdmin()

        || processing

        || logoutInProgress

    ) return;

    const currentSession = sessionVersion;

    processing = true;

    updateDeviceControls();

    setText(

        "registerCurrentDeviceBtn",

        "Registering..."

    );

    try {

        validateVapidKey();

        if (!("Notification" in window)) {

            throw new Error(

                "Browser notifications are unsupported."

            );

        }

        // Request permission directly from the
        // user's button click for iPad compatibility.

        const permission =

            Notification.permission === "granted"

                ? "granted"

                : await Notification.requestPermission();

        requireSession(currentSession);

        if (permission !== "granted") {

            throw new Error(

                "Notification permission not granted."

            );

        }

        const deviceId = getOrCreateDeviceId();

        const token = await getMessagingToken(

            currentSession

        );

        const saved = await saveDeviceRecord(

            deviceId,

            token,

            currentSession,

            true

        );

        requireSession(currentSession);

        if (!saved) {

            throw new Error(

                "Device registration failed."

            );

        }

        lastTokenSync = Date.now();

        showDeviceMessage(

            "Device registered successfully."

        );

    } catch (error) {

        if (validSession(currentSession)) {

            console.error(

                "Device registration failed:",

                error.code || error.message

            );

            showDeviceMessage(

                error.code || error.message,

                "error"

            );

        }

    } finally {

        processing = false;

        updateDeviceControls();

        renderRegisteredDevices();

    }

}


// ========================================
// AUTOMATIC TOKEN SYNCHRONIZATION
// ========================================

async function synchronizeCurrentToken(

    force = false

) {

    if (

        !isAdmin()

        || processing

        || logoutInProgress

        || !messagingSupported

        || !deviceStateKnown

        || !getCurrentDeviceRecord()?.enabled

    ) return;

    if (

        !("Notification" in window)

        || Notification.permission !== "granted"

    ) {

        updateRegistrationStatus();

        return;

    }

    if (

        !force

        && Date.now() - lastTokenSync

            < TOKEN_SYNC_INTERVAL

    ) return;

    const currentSession = sessionVersion;

    const deviceId = getCurrentDeviceId();

    if (!deviceId) return;

    processing = true;

    updateDeviceControls();

    try {

        const deviceRef = doc(

            db,

            DEVICE_COLLECTION,

            deviceId

        );

        const snapshot =

            await getDocFromServer(deviceRef);

        requireSession(currentSession);

        if (!snapshot.exists()) return;

        const existing = snapshot.data();

        if (

            existing.uid !== ADMIN_UID

            || existing.platform !== "web"

            || existing.enabled !== true

        ) return;

        const token = await getMessagingToken(

            currentSession

        );

        const saved = await saveDeviceRecord(

            deviceId,

            token,

            currentSession,

            false

        );

        requireSession(currentSession);

        if (saved) {

            lastTokenSync = Date.now();

            console.log(

                "Notification token synchronization completed."

            );

        }

    } catch (error) {

        if (validSession(currentSession)) {

            console.warn(

                "Token synchronization unavailable:",

                error.code || error.message

            );

        }

    } finally {

        processing = false;

        updateDeviceControls();

        renderRegisteredDevices();

    }

}


// ========================================
// RENDER REGISTERED DEVICES
// ========================================

function renderRegisteredDevices() {

    const container = $("registeredDevicesList");

    if (!container) return;

    updateDeviceCounter();

    updateRegistrationStatus();

    if (!isAdmin()) {

        container.replaceChildren();

        return;

    }

    if (!deviceStateKnown) {

        container.innerHTML = `

            <div class="notification-empty">

                <h3>Loading Registered Devices...</h3>

            </div>

        `;

        return;

    }

    if (!registeredDevices.length) {

        container.innerHTML = `

            <div class="notification-empty">

                <h3>No Registered Devices</h3>

                <p>

                    Register this device to receive

                    farm notifications.

                </p>

            </div>

        `;

        return;

    }

    const currentId = getCurrentDeviceId();

    container.innerHTML = registeredDevices.map(

        device => {

            const current =

                device.id === currentId;

            return `

                <article

                    class="notification-device-card">

                    <div>

                        <h3>

                            📱 ${

                                device.platform === "android"

                                    ? "Android Device"

                                    : "Web Browser"

                            }

                        </h3>

                        <p>

                            Status:

                            <strong style="color:${
                                device.enabled
                                    ? "#15803d"
                                    : "#dc2626"
                            };">

                                ${

                                    device.enabled

                                        ? "Enabled"

                                        : "Disabled"

                                }

                            </strong>

                        </p>

                        <p>

                            Last Updated:

                            ${escapeHTML(

                                formatDate(

                                    device.updatedAt

                                )

                            )}

                        </p>

                        ${current ? `

                            <p style="color:#15803d;">

                                ✓ Current Device

                            </p>

                        ` : ""}

                    </div>

                    <button

                        type="button"

                        class="notification-danger-btn"

                        data-remove-device="${

                            escapeHTML(device.id)

                        }"

                        ${

                            processing || logoutInProgress

                                ? "disabled"

                                : ""

                        }>

                        Remove Device

                    </button>

                </article>

            `;

        }

    ).join("");

}


// ========================================
// STOP DEVICE LISTENER
// ========================================

function stopDeviceListener() {

    if (unsubscribeDevices) {

        unsubscribeDevices();

        unsubscribeDevices = null;

    }

}


// ========================================
// LOAD REGISTERED DEVICES
// ========================================

function loadRegisteredDevices() {

    if (!isAdmin()) return;

    stopDeviceListener();

    const currentSession = sessionVersion;

    deviceStateKnown = false;

    renderRegisteredDevices();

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

            registeredDevices = snapshot.docs

                .map(item => {

                    const data = item.data();

                    return {

                        id: item.id,

                        uid: data.uid,

                        platform: data.platform,

                        enabled: data.enabled,

                        updatedAt: data.updatedAt

                    };

                })

                .filter(device =>

                    device.uid === ADMIN_UID

                );

            deviceStateKnown = true;

            renderRegisteredDevices();

            updateDeviceControls();

            if (

                messagingSupported

                && !processing

                && !logoutInProgress

                && lastTokenSync === 0

            ) {

                void synchronizeCurrentToken();

            }

        },

        error => {

            if (!validSession(currentSession)) {

                return;

            }

            deviceStateKnown = false;

            registeredDevices = [];

            updateDeviceCounter();

            updateRegistrationStatus();

            const container =

                $("registeredDevicesList");

            if (container) {

                container.textContent =

                    "Unable to load registered devices.";

            }

            showDeviceMessage(

                "Device connection failed: "

                    + (error.code || error.message),

                "error"

            );

        }

    );

}


// ========================================
// DELETE SERVER DEVICE REGISTRATION
// ========================================

async function deleteServerDevice(

    id,

    version

) {

    requireSession(version);

    if (!validDeviceId(id)) {

        throw new Error(

            "Invalid device ID."

        );

    }

    const deviceRef = doc(

        db,

        DEVICE_COLLECTION,

        id

    );

    await runTransaction(

        db,

        async transaction => {

            requireSession(version);

            const snapshot =

                await transaction.get(deviceRef);

            requireSession(version);

            // Missing records do not prevent logout.

            if (!snapshot.exists()) {

                return;

            }

            const device = snapshot.data();

            if (device.uid !== ADMIN_UID) {

                throw new Error(

                    "Unauthorized device removal."

                );

            }

            transaction.delete(deviceRef);

        }

    );

}


// ========================================
// CLEAN LOCAL FCM TOKEN
// ========================================

async function cleanupLocalToken() {

    try {

        if (!await checkMessagingSupport()) {

            return false;

        }

        const instance =

            await initializeMessaging();

        const sdk = await loadMessagingSDK();

        await sdk.deleteToken(instance);

        return true;

    } catch (error) {

        console.warn(

            "Local FCM cleanup unavailable:",

            error.code || error.message

        );

        return false;

    }

}


// ========================================
// REMOVE REGISTERED DEVICE
// ========================================

async function removeDevice(id) {

    requireAdmin();

    const currentSession = sessionVersion;

    const current =

        id === getCurrentDeviceId();

    await deleteServerDevice(

        id,

        currentSession

    );

    requireSession(currentSession);

    registeredDevices =

        registeredDevices.filter(

            device => device.id !== id

        );

    if (current) {

        lastTokenSync = 0;

        const cleaned =

            await cleanupLocalToken();

        requireSession(currentSession);

        if (!cleaned) {

            showDeviceMessage(

                "Server registration removed. Local token cleanup was unavailable.",

                "warning"

            );

            return;

        }

    }

    showDeviceMessage(

        "Device removed successfully."

    );

}


// ========================================
// DEVICE REMOVAL EVENT
// ========================================

$("registeredDevicesList")?.addEventListener(

    "click",

    async event => {

        if (

            !isAdmin()

            || processing

            || logoutInProgress

        ) return;

        const button = event.target.closest(

            "[data-remove-device]"

        );

        if (!button) return;

        if (!confirm(

            "Remove this notification device?"

        )) return;

        processing = true;

        updateDeviceControls();

        button.disabled = true;

        try {

            await removeDevice(

                button.dataset.removeDevice

            );

        } catch (error) {

            showDeviceMessage(

                error.code || error.message,

                "error"

            );

        } finally {

            processing = false;

            updateDeviceControls();

            renderRegisteredDevices();

        }

    }

);


// ========================================
// REGISTER DEVICE BUTTON
// ========================================

$("registerCurrentDeviceBtn")?.addEventListener(

    "click",

    registerCurrentDevice

);


// ========================================
// REFRESH REGISTERED DEVICES
// ========================================

$("refreshDevicesBtn")?.addEventListener(

    "click",

    () => {

        if (

            !isAdmin()

            || processing

            || logoutInProgress

        ) return;

        loadRegisteredDevices();

        showDeviceMessage(

            "Refreshing registered devices."

        );

    }

);


// ========================================
// SECURE LOGOUT DEVICE CLEANUP
// REQUIRED BY ADMIN.JS
// ========================================

export async function unregisterDeviceBeforeLogout() {

    requireAdmin();

    if (processing || logoutInProgress) {

        throw new Error(

            "Device operation is still running."

        );

    }

    const currentSession = sessionVersion;

    logoutInProgress = true;

    processing = true;

    updateDeviceControls();

    try {

        const id = getCurrentDeviceId();

        if (id) {

            await deleteServerDevice(

                id,

                currentSession

            );

            requireSession(currentSession);

            registeredDevices =

                registeredDevices.filter(

                    device => device.id !== id

                );

            await cleanupLocalToken();

        }

        lastTokenSync = 0;

    } catch (error) {

        logoutInProgress = false;

        throw error;

    } finally {

        processing = false;

        updateDeviceControls();

        renderRegisteredDevices();

    }

}


// ========================================
// AUTOMATIC TOKEN SYNC TIMER
// ========================================

function stopTokenSyncTimer() {

    if (tokenSyncTimer) {

        clearInterval(tokenSyncTimer);

        tokenSyncTimer = null;

    }

}

function startTokenSyncTimer() {

    stopTokenSyncTimer();

    tokenSyncTimer = setInterval(() => {

        if (

            isAdmin()

            && document.visibilityState === "visible"

        ) {

            void synchronizeCurrentToken();

        }

    }, TOKEN_SYNC_INTERVAL);

}


// ========================================
// PAGE VISIBILITY
// ========================================

document.addEventListener(

    "visibilitychange",

    () => {

        if (

            !isAdmin()

            || document.visibilityState !== "visible"

        ) return;

        updateRegistrationStatus();

        void synchronizeCurrentToken();

    }

);


// ========================================
// NETWORK RECONNECTION
// ========================================

window.addEventListener(

    "online",

    () => {

        if (!isAdmin()) return;

        void synchronizeCurrentToken();

    }

);


// ========================================
// AUTHENTICATION STATE
// SAFE INITIALIZATION
// ========================================

onAuthStateChanged(auth, async user => {

    sessionVersion++;

    const currentSession = sessionVersion;

    stopDeviceListener();

    stopTokenSyncTimer();

    registeredDevices = [];

    deviceStateKnown = false;

    messagingSupported = false;

    logoutInProgress = false;

    lastTokenSync = 0;

    setText(

        "registeredDeviceCount",

        "0"

    );

    $("registeredDevicesList")?.replaceChildren();

    setDisabled(

        "registerCurrentDeviceBtn",

        true

    );

    setDisabled(

        "refreshDevicesBtn",

        true

    );

    if (

        !user

        || user.uid !== ADMIN_UID

    ) {

        setText(

            "backgroundPushStatus",

            "Not Connected"

        );

        return;

    }

    // Notification UI remains optional.
    // Missing elements must not block login.

    if (!$("registeredDevicesList")) {

        console.warn(

            "Notification device interface unavailable."

        );

        return;

    }

    try {

        setText(

            "backgroundPushStatus",

            "Checking Device..."

        );

        setDisabled(

            "refreshDevicesBtn",

            false

        );

        loadRegisteredDevices();

        const supported =

            await checkMessagingSupport();

        if (!validSession(currentSession)) {

            return;

        }

        messagingSupported = supported;

        updateDeviceControls();

        if (!supported) {

            showDeviceMessage(

                "Background push notifications are unavailable in this browser. Live dashboard alerts remain available.",

                "warning"

            );

            return;

        }

        startTokenSyncTimer();

        // Only synchronize a previously
        // registered and enabled device.

        void synchronizeCurrentToken();

    } catch (error) {

        if (validSession(currentSession)) {

            console.warn(

                "Optional device initialization failed:",

                error.code || error.message

            );

        }

    }

});


// ========================================
// END OF ADMIN-DEVICES.JS
// VERSION 1.2.0
// PHASE 10 - STEP 7F.11B
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
