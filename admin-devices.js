// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN DEVICE MANAGEMENT
// VERSION 1.0.0
// PHASE 10 - STEP 6
// FILE: admin-devices.js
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
    getApp
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";

import {
    getMessaging,
    getToken,
    deleteToken,
    isSupported
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging.js";

import {
    collection,
    doc,
    setDoc,
    deleteDoc,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// CONFIGURATION
// ========================================

const $ = id => document.getElementById(id);

const VAPID_KEY =
    "BL_nUuOT5Z9ywZrYWz4a4QkcMbj5kdJRCvGGVAXDJ7NZOj7M8wEpJAxzPk2pzaKLSCKeWcn_gSxi0Fu3mq9iL3U";

const DEVICE_COLLECTION =
    COLLECTIONS.ADMIN_DEVICES;

const DEVICE_STORAGE_KEY =
    `sirohi_admin_device_${ADMIN_UID}`;

let messaging = null;

let unsubscribeDevices = null;

let registeredDevices = [];

let processing = false;

let sessionVersion = 0;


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
// STATUS MESSAGE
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
// DEVICE INFORMATION
// ========================================

function getDeviceName() {

    const ua = navigator.userAgent;

    if (

        /iPad/i.test(ua)

        || (

            navigator.platform === "MacIntel"

            && navigator.maxTouchPoints > 1

        )

    ) {

        return "Apple iPad";

    }

    if (/iPhone/i.test(ua)) {

        return "Apple iPhone";

    }

    if (/Android/i.test(ua)) {

        return "Android Device";

    }

    if (/Windows/i.test(ua)) {

        return "Windows Computer";

    }

    if (/Macintosh/i.test(ua)) {

        return "Apple Mac";

    }

    return "Web Browser";

}

function getBrowserName() {

    const ua = navigator.userAgent;

    if (/Edg|EdgiOS|EdgA/i.test(ua)) {

        return "Microsoft Edge";

    }

    if (/Chrome|CriOS/i.test(ua)) {

        return "Google Chrome";

    }

    if (/Firefox|FxiOS/i.test(ua)) {

        return "Firefox";

    }

    if (/Safari/i.test(ua)) {

        return "Safari";

    }

    return "Other Browser";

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
// CHECK FCM SUPPORT
// ========================================

async function checkMessagingSupport() {

    try {

        return window.isSecureContext

            && "serviceWorker" in navigator

            && "Notification" in window

            && await isSupported();

    } catch {

        return false;

    }

}


// ========================================
// INITIALIZE FIREBASE MESSAGING
// ========================================

async function initializeMessaging() {

    if (!await checkMessagingSupport()) {

        throw new Error(

            "Firebase push messaging is not supported on this device."

        );

    }

    if (!messaging) {

        messaging = getMessaging(getApp());

    }

    return messaging;

}


// ========================================
// GET MESSAGING SERVICE WORKER
// ========================================

async function getMessagingWorker() {

    const workerURL = new URL(

        "./firebase-messaging-sw.js",

        import.meta.url

    );

    const scopeURL = new URL(

        "./",

        import.meta.url

    );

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

    const registration =

        await navigator.serviceWorker.register(

            workerURL.href,

            {

                scope: scopeURL.href

            }

        );

    if (registration.active) {

        return registration;

    }

    // Wait for worker activation.

    await new Promise((resolve, reject) => {

        const timer = setInterval(() => {

            if (registration.active) {

                clearInterval(timer);

                clearTimeout(timeout);

                resolve();

            }

        }, 250);

        const timeout = setTimeout(() => {

            clearInterval(timer);

            reject(new Error(

                "Service worker activation timed out."

            ));

        }, 15000);

    });

    return registration;

}


// ========================================
// REGISTER CURRENT DEVICE
// ========================================

async function registerCurrentDevice() {

    requireAdmin();

    if (processing) return;

    const button = $("registerCurrentDeviceBtn");

    const currentSession = sessionVersion;

    processing = true;

    button.disabled = true;

    button.textContent = "Registering...";

    let tokenGenerated = false;

    let registrationSaved = false;

    try {

        if (!DEVICE_COLLECTION) {

            throw new Error(

                "ADMIN_DEVICES collection is not configured."

            );

        }

        if (

            !VAPID_KEY

            || VAPID_KEY.includes("PASTE_YOUR")

        ) {

            throw new Error(

                "Please configure your public VAPID key."

            );

        }

        if (

            !window.isSecureContext

            || !("Notification" in window)

        ) {

            throw new Error(

                "Browser notifications are not supported."

            );

        }

        // Request permission directly from user action.

        const permission =

            await Notification.requestPermission();

        if (permission !== "granted") {

            throw new Error(

                "Notification permission was not granted."

            );

        }

        requireAdmin();

        if (currentSession !== sessionVersion) {

            throw new Error("Admin session changed.");

        }

        const messagingInstance =

            await initializeMessaging();

        const registration =

            await getMessagingWorker();

        const deviceId = getOrCreateDeviceId();

        const token = await getToken(

            messagingInstance,

            {

                vapidKey: VAPID_KEY,

                serviceWorkerRegistration: registration

            }

        );

        if (!token) {

            throw new Error(

                "Unable to generate FCM device token."

            );

        }

        tokenGenerated = true;

        requireAdmin();

        if (currentSession !== sessionVersion) {

            throw new Error("Admin session changed.");

        }

        const deviceRef = doc(

            db,

            DEVICE_COLLECTION,

            deviceId

        );

        await setDoc(deviceRef, {

            deviceId,

            adminUid: ADMIN_UID,

            token,

            deviceName: getDeviceName(),

            browser: getBrowserName(),

            platform: "Web",

            enabled: true,

            updatedAt: serverTimestamp()

        });

        registrationSaved = true;

        if (

            currentSession === sessionVersion

            && isAdmin()

        ) {

            showDeviceMessage(

                "Device registered successfully."

            );

        }

    } catch (error) {

        // Attempt cleanup if registration failed.

        if (

            tokenGenerated

            && !registrationSaved

            && messaging

        ) {

            try {

                await deleteToken(messaging);

            } catch {

                console.warn(

                    "Local token cleanup failed."

                );

            }

        }

        if (isAdmin()) {

            showDeviceMessage(

                error.message,

                "error"

            );

        }

    } finally {

        processing = false;

        button.textContent = "Register This Device";

        button.disabled = !isAdmin();

    }

}


// ========================================
// UPDATE REGISTERED DEVICE COUNTER
// ========================================

function updateDeviceCounter() {

    $("registeredDeviceCount").textContent =

        registeredDevices.filter(

            device => device.enabled === true

        ).length;

}


// ========================================
// DISPLAY REGISTERED DEVICES
// ========================================

function renderRegisteredDevices() {

    const container = $("registeredDevicesList");

    if (!isAdmin()) {

        container.replaceChildren();

        return;

    }

    updateDeviceCounter();

    if (!registeredDevices.length) {

        container.innerHTML = `

            <div class="notification-empty">

                <h3>No Registered Devices</h3>

                <p>

                    Register this device to prepare

                    it for push notifications.

                </p>

            </div>

        `;

        return;

    }

    const currentDeviceId = getCurrentDeviceId();

    container.innerHTML = registeredDevices.map(device => {

        const current = device.id === currentDeviceId;

        return `

            <article class="notification-device-card">

                <div>

                    <h3>

                        📱 ${escapeHTML(device.deviceName)}

                    </h3>

                    <p>

                        Browser:

                        ${escapeHTML(device.browser)}

                    </p>

                    <p>

                        Platform:

                        ${escapeHTML(device.platform)}

                    </p>

                    <p>

                        Status:

                        ${device.enabled ? "Enabled" : "Disabled"}

                    </p>

                    <p>

                        Updated:

                        ${escapeHTML(formatDate(device.updatedAt))}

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

                    data-remove-device="${escapeHTML(device.id)}"

                    ${processing ? "disabled" : ""}>

                    Remove Device

                </button>

            </article>

        `;

    }).join("");

}


// ========================================
// LOAD REGISTERED DEVICES
// ========================================

function loadRegisteredDevices() {

    requireAdmin();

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

            // Do not retain tokens in the display array.

            registeredDevices = snapshot.docs.map(item => {

                const data = item.data();

                return {

                    id: item.id,

                    deviceName: data.deviceName,

                    browser: data.browser,

                    platform: data.platform,

                    enabled: data.enabled,

                    updatedAt: data.updatedAt

                };

            });

            renderRegisteredDevices();

        },

        () => {

            if (

                isAdmin()

                && currentSession === sessionVersion

            ) {

                showDeviceMessage(

                    "Unable to load registered devices. Check Firestore rules.",

                    "error"

                );

            }

        }

    );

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
// REMOVE REGISTERED DEVICE
// ========================================

async function removeDevice(id) {

    requireAdmin();

    if (!/^[a-f0-9]{32}$/.test(id)) {

        throw new Error("Invalid device ID.");

    }

    const current = id === getCurrentDeviceId();

    // Remove authorization from Firestore first.

    await deleteDoc(

        doc(db, DEVICE_COLLECTION, id)

    );

    if (current) {

        try {

            const instance =

                await initializeMessaging();

            await deleteToken(instance);

        } catch {

            showDeviceMessage(

                "Device authorization removed, but local token cleanup failed.",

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
// DEVICE REMOVAL BUTTON
// ========================================

$("registeredDevicesList").addEventListener(

    "click",

    async event => {

        if (!isAdmin() || processing) return;

        const button = event.target.closest(

            "[data-remove-device]"

        );

        if (!button) return;

        if (!confirm(

            "Remove this device from farm notifications?"

        )) return;

        processing = true;

        button.disabled = true;

        try {

            await removeDevice(

                button.dataset.removeDevice

            );

        } catch (error) {

            showDeviceMessage(

                error.message,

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

$("registerCurrentDeviceBtn").addEventListener(

    "click",

    registerCurrentDevice

);


// ========================================
// REFRESH DEVICES BUTTON
// ========================================

$("refreshDevicesBtn").addEventListener(

    "click",

    () => {

        if (!isAdmin()) return;

        loadRegisteredDevices();

    }

);


// ========================================
// LOGOUT DEVICE CLEANUP
// ========================================

export async function unregisterDeviceBeforeLogout() {

    requireAdmin();

    if (processing) {

        throw new Error(

            "Please wait for device registration to finish."

        );

    }

    const id = getCurrentDeviceId();

    if (!id) return;

    // Firestore deletion must happen before sign-out.

    await deleteDoc(

        doc(db, DEVICE_COLLECTION, id)

    );

    try {

        if (await checkMessagingSupport()) {

            const instance =

                await initializeMessaging();

            await deleteToken(instance);

        }

    } catch {

        console.warn(

            "Local FCM token cleanup failed."

        );

    }

}


// ========================================
// ADMIN AUTHENTICATION STATE
// ========================================

onAuthStateChanged(auth, async user => {

    sessionVersion++;

    const currentSession = sessionVersion;

    stopDeviceListener();

    registeredDevices = [];

    $("registeredDeviceCount").textContent = "0";

    $("registeredDevicesList").replaceChildren();

    $("registerCurrentDeviceBtn").disabled = true;

    $("refreshDevicesBtn").disabled = true;

    if (

        !user

        || user.uid !== ADMIN_UID

    ) {

        return;

    }

    if (!DEVICE_COLLECTION) {

        showDeviceMessage(

            "Device collection configuration is missing.",

            "error"

        );

        return;

    }

    $("refreshDevicesBtn").disabled = false;

    loadRegisteredDevices();

    const supported = await checkMessagingSupport();

    if (

        currentSession !== sessionVersion

        || !isAdmin()

    ) return;

    $("registerCurrentDeviceBtn").disabled =

        !supported || processing;

    if (!supported) {

        showDeviceMessage(

            "Push notifications are unavailable in this browser. Live dashboard alerts remain available.",

            "warning"

        );

    }

});


// ========================================
// END OF ADMIN-DEVICES.JS
// VERSION 1.0.0
// PHASE 10 - STEP 6
// ========================================
