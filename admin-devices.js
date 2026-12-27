// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN DEVICE MANAGEMENT
// VERSION 1.1.0
// PHASE 10 - LOGIN & REGISTRATION FIX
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
    deleteDoc,
    onSnapshot,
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

let messagingSDK = null;

let messaging = null;

let unsubscribeDevices = null;

let registeredDevices = [];

let processing = false;

let sessionVersion = 0;

let messagingSupported = false;


// ========================================
// ADMIN SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function requireAdmin() {

    if (!isAdmin()) {

        throw new Error("Unauthorized access.");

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

            "FCM support check failed:",

            error.message

        );

        return false;

    }

}


// ========================================
// INITIALIZE MESSAGING
// ========================================

async function initializeMessaging() {

    if (!await checkMessagingSupport()) {

        throw new Error(

            "Push notifications are not supported on this device."

        );

    }

    const sdk = await loadMessagingSDK();

    if (!messaging) {

        messaging = sdk.getMessaging(app);

    }

    return messaging;

}


// ========================================
// CURRENT DEVICE ID
// ========================================

function getCurrentDeviceId() {

    try {

        const id = localStorage.getItem(

            DEVICE_STORAGE_KEY

        );

        return id && /^[a-f0-9]{32}$/.test(id)

            ? id

            : null;

    } catch {

        return null;

    }

}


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

    localStorage.setItem(

        DEVICE_STORAGE_KEY,

        id

    );

    return id;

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
// SERVICE WORKER REGISTRATION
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

        }, 15000);

    });

    return registration;

}


// ========================================
// REGISTER CURRENT DEVICE
// FIRESTORE RULES V4.0.0 COMPATIBLE
// ========================================

async function registerCurrentDevice() {

    requireAdmin();

    if (processing) return;

    const currentSession = sessionVersion;

    processing = true;

    setDisabled(

        "registerCurrentDeviceBtn",

        true

    );

    setText(

        "registerCurrentDeviceBtn",

        "Registering..."

    );

    try {

        if (

            !VAPID_KEY

            || VAPID_KEY.includes("PASTE_YOUR")

        ) {

            throw new Error(

                "Public VAPID key is missing."

            );

        }

        if (!("Notification" in window)) {

            throw new Error(

                "Browser notifications are unsupported."

            );

        }

        const permission =

            await Notification.requestPermission();

        if (permission !== "granted") {

            throw new Error(

                "Notification permission not granted."

            );

        }

        requireAdmin();

        const instance =

            await initializeMessaging();

        const sdk = await loadMessagingSDK();

        const registration =

            await getMessagingWorker();

        const deviceId = getOrCreateDeviceId();

        const token = await sdk.getToken(

            instance,

            {

                vapidKey: VAPID_KEY,

                serviceWorkerRegistration:

                    registration

            }

        );

        if (!token) {

            throw new Error(

                "FCM token generation failed."

            );

        }

        requireAdmin();

        if (currentSession !== sessionVersion) {

            throw new Error(

                "Admin session changed."

            );

        }

        const deviceRef = doc(

            db,

            DEVICE_COLLECTION,

            deviceId

        );

        // Preserve createdAt on repeated registration.

        await runTransaction(

            db,

            async transaction => {

                requireAdmin();

                const snapshot =

                    await transaction.get(deviceRef);

                if (

                    currentSession !== sessionVersion

                ) {

                    throw new Error(

                        "Admin session changed."

                    );

                }

                if (snapshot.exists()) {

                    transaction.update(deviceRef, {

                        token,

                        enabled: true,

                        updatedAt: serverTimestamp()

                    });

                } else {

                    transaction.set(deviceRef, {

                        uid: ADMIN_UID,

                        token,

                        platform: "web",

                        enabled: true,

                        createdAt: serverTimestamp(),

                        updatedAt: serverTimestamp()

                    });

                }

            }

        );

        showDeviceMessage(

            "Device registered successfully."

        );

    } catch (error) {

        console.error(

            "Device registration failed:",

            error.code || error.message

        );

        showDeviceMessage(

            error.code || error.message,

            "error"

        );

    } finally {

        processing = false;

        setText(

            "registerCurrentDeviceBtn",

            "Register This Device"

        );

        setDisabled(

            "registerCurrentDeviceBtn",

            !isAdmin() || !messagingSupported

        );

    }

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
// RENDER REGISTERED DEVICES
// ========================================

function renderRegisteredDevices() {

    const container = $("registeredDevicesList");

    if (!container) return;

    updateDeviceCounter();

    if (!isAdmin()) {

        container.replaceChildren();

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

                            ${

                                device.enabled

                                    ? "Enabled"

                                    : "Disabled"

                            }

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

                        ${processing ? "disabled" : ""}>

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

    unsubscribeDevices = onSnapshot(

        collection(db, DEVICE_COLLECTION),

        { includeMetadataChanges: true },

        snapshot => {

            if (

                !isAdmin()

                || currentSession !== sessionVersion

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

                .filter(

                    device => device.uid === ADMIN_UID

                );

            renderRegisteredDevices();

        },

        error => {

            console.error(

                "Device listener failed:",

                error.code

            );

            if (!isAdmin()) return;

            showDeviceMessage(

                "Unable to load registered devices: "

                    + (error.code || error.message),

                "error"

            );

        }

    );

}


// ========================================
// REMOVE REGISTERED DEVICE
// ========================================

async function removeDevice(id) {

    requireAdmin();

    if (

        typeof id !== "string"

        || !id

        || id.includes("/")

        || id.length > 150

    ) {

        throw new Error("Invalid device ID.");

    }

    const current =

        id === getCurrentDeviceId();

    await deleteDoc(

        doc(db, DEVICE_COLLECTION, id)

    );

    if (current) {

        try {

            const instance =

                await initializeMessaging();

            const sdk = await loadMessagingSDK();

            await sdk.deleteToken(instance);

        } catch (error) {

            console.warn(

                "Local token cleanup failed:",

                error.message

            );

            showDeviceMessage(

                "Server registration removed. "

                + "Local token cleanup failed.",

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
// SAFE HTML ELEMENT CHECK
// ========================================

$("registeredDevicesList")?.addEventListener(

    "click",

    async event => {

        if (!isAdmin() || processing) return;

        const button = event.target.closest(

            "[data-remove-device]"

        );

        if (!button) return;

        if (!confirm(

            "Remove this notification device?"

        )) return;

        processing = true;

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
// REFRESH DEVICE BUTTON
// ========================================

$("refreshDevicesBtn")?.addEventListener(

    "click",

    loadRegisteredDevices

);


// ========================================
// SECURE LOGOUT DEVICE CLEANUP
// ========================================

export async function unregisterDeviceBeforeLogout() {

    requireAdmin();

    if (processing) {

        throw new Error(

            "Device operation is still running."

        );

    }

    const id = getCurrentDeviceId();

    if (!id) return;

    await deleteDoc(

        doc(db, DEVICE_COLLECTION, id)

    );

    try {

        if (await checkMessagingSupport()) {

            const instance =

                await initializeMessaging();

            const sdk = await loadMessagingSDK();

            await sdk.deleteToken(instance);

        }

    } catch (error) {

        console.warn(

            "Local notification cleanup failed:",

            error.message

        );

    }

}


// ========================================
// AUTHENTICATION STATE
// SAFE INITIALIZATION
// ========================================

onAuthStateChanged(auth, async user => {

    sessionVersion++;

    const currentSession = sessionVersion;

    stopDeviceListener();

    registeredDevices = [];

    messagingSupported = false;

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

        return;

    }

    // Notification UI is optional.
    // Missing elements must not block admin login.

    if (!$("registeredDevicesList")) {

        console.warn(

            "Notification device interface unavailable."

        );

        return;

    }

    try {

        setDisabled(

            "refreshDevicesBtn",

            false

        );

        loadRegisteredDevices();

        const supported =

            await checkMessagingSupport();

        if (

            currentSession !== sessionVersion

            || !isAdmin()

        ) return;

        messagingSupported = supported;

        setDisabled(

            "registerCurrentDeviceBtn",

            !supported || processing

        );

        if (!supported) {

            showDeviceMessage(

                "Background push notifications are "

                + "unavailable in this browser. "

                + "Live dashboard alerts remain available.",

                "warning"

            );

        }

    } catch (error) {

        console.warn(

            "Optional notification initialization failed:",

            error.message

        );

    }

});


// ========================================
// END OF ADMIN-DEVICES.JS
// VERSION 1.1.0
// ========================================
