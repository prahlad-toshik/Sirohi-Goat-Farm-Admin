// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN MANAGEMENT SYSTEM
// VERSION 2.1.0
// PHASE 9 - STEP 6
// FILE: admin.js
// ========================================

import {
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS
} from "./firebase-config.js";

import {
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import {
    collection,
    doc,
    onSnapshot,
    serverTimestamp,
    query,
    orderBy,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

//import {
  //  unregisterDeviceBeforeLogout
//} from "./admin-devices.js";

// ========================================
// GLOBAL VARIABLES
// ========================================

let goats = [];
let bookings = [];

let unsubscribeGoats = null;
let unsubscribeBookings = null;

let goatsLoaded = false;
let bookingsLoaded = false;

const $ = id => document.getElementById(id);

const processingBookings = new Set();

const TRACKING_COLLECTION =
    COLLECTIONS.BOOKING_TRACKING;

const GOAT_STATUS = [
    "Available",
    "Booked",
    "Sold"
];

const BOOKING_STATUS = [
    "Pending",
    "Confirmed",
    "Completed",
    "Cancelled"
];

const money = value =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2
    }).format(Number(value) || 0);


// ========================================
// SECURITY HELPERS
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function requireAdmin() {

    if (!isAdmin()) {

        throw new Error("Unauthorized access.");

    }

}

function requireLoaded() {

    if (!goatsLoaded || !bookingsLoaded) {

        throw new Error(
            "Please wait for live farm records to load."
        );

    }

}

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

function safeImageURL(value) {

    if (!value) return "";

    try {

        const url = new URL(value);

        return url.protocol === "https:"
            ? url.href
            : "";

    } catch {

        return "";

    }

}

function validMobile(value) {

    return /^[6-9]\d{9}$/.test(
        String(value ?? "")
    );

}

function validMoney(value) {

    return Number.isFinite(value)

        && value >= 0

        && Number.isSafeInteger(
            Math.round(value * 100)
        )

        && Math.abs(
            value * 100 - Math.round(value * 100)
        ) < 0.000001;

}

function roundMoney(value) {

    return Math.round(value * 100) / 100;

}

function receivedAmount(booking) {

    return Number(

        booking.totalReceived

        ?? booking.advanceAmount

        ?? 0

    );

}

function getBalance(booking) {

    return Math.max(

        0,

        roundMoney(

            Number(booking.goatPrice)

            - receivedAmount(booking)

        )

    );

}

function getPaymentStatus(booking) {

    if (getBalance(booking) === 0) {

        return "Paid";

    }

    if (receivedAmount(booking) > 0) {

        return "Partially Paid";

    }

    return "Unpaid";

}

function isActiveBooking(booking) {

    return ["Pending", "Confirmed"]
        .includes(booking.status);

}


// ========================================
// CUSTOMER TRACKING HELPERS
// PHASE 9 - STEP 6
// ========================================

function validTrackingId(value) {

    return typeof value === "string"

        && /^[a-f0-9]{64}$/.test(value);

}


// ========================================
// VALIDATE PAYMENT RECORDS
// ========================================

function validateBookingPayments(booking) {

    const price = Number(booking.goatPrice);

    const advance = Number(
        booking.advanceAmount ?? 0
    );

    const received = receivedAmount(booking);

    if (

        !validMoney(price)

        || !validMoney(advance)

        || !validMoney(received)

        || advance > received

        || received > price

    ) {

        throw new Error(

            "Invalid booking payment records. Please review this booking."

        );

    }

}


// ========================================
// READ CUSTOMER TRACKING DOCUMENT
// ========================================

async function readBookingTracking(

    transaction,

    booking,

    bookingId

) {

    let trackingId = booking.trackingId;

    // Recover missing tracking reference
    // from the original private request.

    if (!trackingId && booking.requestId) {

        const requestRef = doc(

            db,

            COLLECTIONS.BOOKING_REQUESTS,

            booking.requestId

        );

        const requestSnapshot =

            await transaction.get(requestRef);

        if (!requestSnapshot.exists()) {

            throw new Error(

                "Linked booking request is missing."

            );

        }

        const request = requestSnapshot.data();

        if (

            request.bookingId !== bookingId

            || request.goatId !== booking.goatId

            || request.status !== "Approved"

        ) {

            throw new Error(

                "Linked request does not match booking."

            );

        }

        trackingId = request.trackingId;

    }

    // Support manual and legacy bookings.

    if (!trackingId) {

        return null;

    }

    if (

        !validTrackingId(trackingId)

        || !TRACKING_COLLECTION

    ) {

        throw new Error(

            "Invalid customer tracking configuration."

        );

    }

    const trackingRef = doc(

        db,

        TRACKING_COLLECTION,

        trackingId

    );

    const snapshot =

        await transaction.get(trackingRef);

    if (!snapshot.exists()) {

        throw new Error(

            "Customer tracking record is missing."

        );

    }

    const tracking = snapshot.data();

    if (

        tracking.bookingId !== bookingId

        || tracking.requestId !== booking.requestId

        || tracking.goatId !== booking.goatId

        || tracking.requestStatus !== "Approved"

    ) {

        throw new Error(

            "Customer tracking record does not match booking."

        );

    }

    return trackingRef;

}


// ========================================
// BUILD TRACKING UPDATE
// ========================================

function buildTrackingUpdate(booking) {

    validateBookingPayments(booking);

    if (!BOOKING_STATUS.includes(booking.status)) {

        throw new Error(

            "Invalid booking status."

        );

    }

    return {

        bookingStatus: booking.status,

        goatPrice: Number(booking.goatPrice),

        advanceAmount: Number(

            booking.advanceAmount ?? 0

        ),

        totalReceived: receivedAmount(booking),

        balanceAmount: getBalance(booking),

        paymentStatus: getPaymentStatus(booking),

        transportMethod:

            booking.transportMethod || "",

        updatedAt: serverTimestamp()

    };

}


// ========================================
// CUSTOMER TRACKING BADGE
// ========================================

function renderBookingTrackingBadge(booking) {

    if (validTrackingId(booking.trackingId)) {

        return `

            <span class="tracking-enabled-badge">

                🔒 Tracking Enabled

            </span>

        `;

    }

    return `

        <span class="tracking-legacy-badge">

            ${booking.requestId

                ? "Online Request — Tracking Not Verified"

                : "No Customer Tracking"

            }

        </span>

    `;

}


// ========================================
// MESSAGE MANAGEMENT
// ========================================

function showMessage(id, message, error = false) {

    const element = $(id);

    if (!element) return;

    element.textContent = message;

    element.style.color = error

        ? "#dc2626"

        : "#15803d";

}


// ========================================
// ADMIN LOGIN
// ========================================

$("loginForm").addEventListener(

    "submit",

    async event => {

        event.preventDefault();

        const email = $("email").value.trim();

        const password = $("password").value;

        $("loginBtn").disabled = true;

        $("loginBtn").textContent = "Signing in...";

        showMessage("loginError", "");

        try {

            const result =

                await signInWithEmailAndPassword(

                    auth,

                    email,

                    password

                );

            if (result.user.uid !== ADMIN_UID) {

                await signOut(auth);

                throw new Error(

                    "Unauthorized admin account."

                );

            }

            $("loginForm").reset();

        } catch (error) {

            console.error(error);

            showMessage(

    "loginError",

    "Login failed: " +
        (error.code || error.message),

    true

);

        } finally {

            $("loginBtn").disabled = false;

            $("loginBtn").textContent = "Secure Login";

        }

    }

);


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(auth, async user => {

    stopListeners();

    processingBookings.clear();

    goatsLoaded = false;

    bookingsLoaded = false;

    goats = [];

    bookings = [];

    if (user && user.uid === ADMIN_UID) {

        $("loginSection").hidden = true;

        $("dashboardSection").hidden = false;

        // ========================================
// NOTIFICATION DEEP LINK NAVIGATION
// ========================================

const requestedPage = window.location.hash;

if (requestedPage === "#requestsPage") {

    showPage("requestsPage");

} else if (requestedPage === "#notificationsPage") {

    showPage("notificationsPage");

} else {

    showPage("dashboardPage");

}

        loadGoats();

        loadBookings();

    } else {

        $("dashboardSection").hidden = true;

        $("loginSection").hidden = false;

        $("goatList").replaceChildren();

        $("bookingList").replaceChildren();

        $("bookingGoat").replaceChildren(

            new Option("Select Goat", "")

        );

        $("bookingForm").reset();

        resetGoatForm();

        updateDashboard();

        showMessage("appMessage", "");

        if (user) {

            await signOut(auth);

            showMessage(

                "loginError",

                "Access denied.",

                true

            );

        }

    }

});


// ========================================
// SECURE ADMIN LOGOUT
// VERSION 2.1.1
// NOTIFICATION DEPENDENCY ISOLATION
// ========================================

$("logoutBtn").addEventListener(

    "click",

    async () => {

        const button = $("logoutBtn");

        button.disabled = true;

        try {

            // Load notification module only
            // when logout is requested.

            try {

                const deviceModule =
                    await import("./admin-devices.js");

                if (
                    typeof deviceModule
                        .unregisterDeviceBeforeLogout
                        !== "function"
                ) {

                    throw new Error(
                        "Device cleanup function unavailable."
                    );

                }

                await deviceModule
                    .unregisterDeviceBeforeLogout();

            } catch (deviceError) {

                console.warn(
                    "Notification cleanup failed:",
                    deviceError
                );

                const proceed = confirm(

                    "Notification device cleanup failed. " +
                    "This device may continue receiving notifications. " +
                    "Log out anyway?"

                );

                if (!proceed) return;

            }

            await signOut(auth);

        } catch (error) {

            console.error("Logout error:", error);

            showMessage(

                "appMessage",

                "Logout failed: " + error.message,

                true

            );

        } finally {

            button.disabled = false;

        }

    }

);

// ========================================
// STOP FIREBASE LISTENERS
// ========================================

function stopListeners() {

    if (unsubscribeGoats) {

        unsubscribeGoats();

        unsubscribeGoats = null;

    }

    if (unsubscribeBookings) {

        unsubscribeBookings();

        unsubscribeBookings = null;

    }

}

// ========================================
// ADMIN PANEL NAVIGATION
// VERSION 2.1.4
// ========================================

function showPage(pageId) {

    const targetPage =
        document.getElementById(pageId);

    if (!targetPage) {

        console.error(
            "Navigation page not found:",
            pageId
        );

        showMessage(

            "appMessage",

            "Navigation page not found: " + pageId,

            true

        );

        return;

    }

    // Hide all pages except selected page.

    document.querySelectorAll(".page")

        .forEach(page => {

            page.hidden =
                page.id !== pageId;

        });

    targetPage.hidden = false;

    // Update active navigation button.

    document.querySelectorAll("[data-page]")

        .forEach(button => {

            button.classList.toggle(

                "active",

                button.dataset.page === pageId

            );

        });

    window.scrollTo({

        top: 0,

        behavior: "smooth"

    });

}


// ========================================
// GLOBAL NAVIGATION EVENT LISTENER
// ========================================

document.addEventListener("click", event => {

    const button = event.target.closest(

        "[data-page]"

    );

    if (!button) return;

    event.preventDefault();

    if (!isAdmin()) return;

    const pageId = button.dataset.page;

    if (!pageId) return;

    showMessage("appMessage", "");

    showPage(pageId);

    if (pageId === "addGoatPage") {

        resetGoatForm();

    }

});
// ========================================
// LOAD GOATS
// ========================================

function loadGoats() {

    const goatQuery = query(

        collection(db, COLLECTIONS.GOATS),

        orderBy("createdAt", "desc")

    );

    unsubscribeGoats = onSnapshot(

        goatQuery,

        { includeMetadataChanges: true },

        snapshot => {

            if (!isAdmin()) return;

            goats = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            goatsLoaded =

                !snapshot.metadata.fromCache;

            updateDashboard();

            renderGoats();

            updateBookingDropdown();

            renderBookings();

        },

        error => {

            goatsLoaded = false;

            renderBookings();

            showMessage(

                "appMessage",

                error.message,

                true

            );

        }

    );

}


// ========================================
// DASHBOARD
// ========================================

function updateDashboard() {

    const available = goats.filter(

        goat => goat.status === "Available"

    );

    $("totalGoats").textContent =

        goats.length;

    $("availableGoats").textContent =

        available.length;

    $("bookedGoats").textContent =

        goats.filter(

            goat => goat.status === "Booked"

        ).length;

    $("soldGoats").textContent =

        goats.filter(

            goat => goat.status === "Sold"

        ).length;

    $("featuredGoats").textContent =

        goats.filter(

            goat => goat.featured === true

        ).length;

    const stockValue = available.reduce(

        (total, goat) =>

            total + (Number(goat.price) || 0),

        0

    );

    $("stockValue").textContent =

        money(stockValue);

}


// ========================================
// SEARCH AND FILTER
// ========================================

$("searchGoat").addEventListener(

    "input",

    renderGoats

);

$("statusFilter").addEventListener(

    "change",

    renderGoats

);

$("genderFilter").addEventListener(

    "change",

    renderGoats

);


// ========================================
// DISPLAY GOATS
// ========================================

function renderGoats() {

    const search =

        $("searchGoat").value.toLowerCase().trim();

    const status = $("statusFilter").value;

    const gender = $("genderFilter").value;

    const filtered = goats.filter(goat => {

        return (

            String(goat.name ?? "")

                .toLowerCase()

                .includes(search)

            && (!status || goat.status === status)

            && (!gender || goat.gender === gender)

        );

    });

    const container = $("goatList");

    if (!filtered.length) {

        container.innerHTML =

            "<p>No goats found.</p>";

        return;

    }

    container.innerHTML = filtered.map(goat => {

        const image = safeImageURL(goat.imageUrl);

        const color = {

            Available: "#15803d",

            Booked: "#d97706",

            Sold: "#dc2626"

        }[goat.status] || "#475569";

        return `

        <article class="goat-card">

            ${image ? `

                <img

                    src="${escapeHTML(image)}"

                    alt="${escapeHTML(goat.name)}"

                    loading="lazy"

                    style="
                        width:100%;
                        height:220px;
                        object-fit:cover;
                    "

                >

            ` : `

                <div style="
                    font-size:65px;
                    text-align:center;
                    padding:30px;
                ">

                    🐐

                </div>

            `}

            <div class="goat-details"
                 style="padding:18px;">

                <h2>

                    ${escapeHTML(goat.name)}

                    ${goat.featured ? "⭐" : ""}

                </h2>

                <p>

                    Breed: ${escapeHTML(goat.breed)}

                </p>

                <p>

                    Gender: ${escapeHTML(goat.gender)}

                </p>

                <p>

                    Age: ${escapeHTML(goat.age)} Months

                </p>

                <p>

                    Weight: ${escapeHTML(goat.weight)} KG

                </p>

                <h3>

                    ${money(goat.price)}

                </h3>

                <p>

                    Status:

                    <strong style="color:${color}">

                        ${escapeHTML(goat.status)}

                    </strong>

                </p>

                <p>

                    ${escapeHTML(goat.description)}

                </p>

                <div class="form-actions">

                    <button

                        type="button"

                        data-action="edit"

                        data-id="${escapeHTML(goat.id)}">

                        ✏️ Edit

                    </button>

                    <button

                        type="button"

                        data-action="delete"

                        data-id="${escapeHTML(goat.id)}">

                        🗑️ Delete

                    </button>

                </div>

            </div>

        </article>

        `;

    }).join("");

}


// ========================================
// GOAT ACTIONS
// ========================================

$("goatList").addEventListener(

    "click",

    event => {

        const button = event.target.closest(

            "button[data-action]"

        );

        if (!button || !isAdmin()) return;

        const id = button.dataset.id;

        if (button.dataset.action === "edit") {

            editGoat(id);

        }

        if (button.dataset.action === "delete") {

            deleteGoat(id);

        }

    }

);


// ========================================
// ADD OR UPDATE GOAT
// ========================================

$("goatForm").addEventListener(

    "submit",

    async event => {

        event.preventDefault();

        const button = $("saveGoatBtn");

        button.disabled = true;

        button.textContent = "Saving...";

        try {

            requireAdmin();

            requireLoaded();

            const id = $("goatId").value;

            const imageUrl =

                $("imageUrl").value.trim();

            if (

                imageUrl

                && !safeImageURL(imageUrl)

            ) {

                throw new Error(

                    "Enter a valid HTTPS image URL."

                );

            }

            const goat = {

                name: $("name").value.trim(),

                breed: $("breed").value,

                gender: $("gender").value,

                age: Number($("age").value),

                weight: Number($("weight").value),

                price: Number($("price").value),

                status: $("status").value,

                imageUrl,

                description:

                    $("description").value.trim(),

                featured: $("featured").checked,

                updatedAt: serverTimestamp()

            };

            if (!goat.name) {

                throw new Error(

                    "Goat name is required."

                );

            }

            if (!GOAT_STATUS.includes(goat.status)) {

                throw new Error(

                    "Invalid goat status."

                );

            }

            if (

                $("age").value === ""

                || $("weight").value === ""

                || $("price").value === ""

                || !Number.isInteger(goat.age)

                || goat.age < 0

                || !Number.isFinite(goat.weight)

                || goat.weight <= 0

                || !validMoney(goat.price)

            ) {

                throw new Error(

                    "Invalid age, weight or price."

                );

            }

            const goatRef = id

                ? doc(db, COLLECTIONS.GOATS, id)

                : doc(

                    collection(db, COLLECTIONS.GOATS)

                );

            await runTransaction(

                db,

                async transaction => {

                    requireAdmin();

                    if (id) {

                        const snapshot =

                            await transaction.get(goatRef);

                        if (!snapshot.exists()) {

                            throw new Error(

                                "Goat not found."

                            );

                        }

                        const existing = snapshot.data();

                        const activeBooking =

                            bookings.some(booking =>

                                booking.goatId === id

                                && isActiveBooking(booking)

                            );

                        if (

                            existing.activeBookingId

                            || activeBooking

                            || existing.status === "Booked"

                            || existing.status === "Sold"

                        ) {

                            if (

                                goat.status !== existing.status

                            ) {

                                throw new Error(

                                    "Change this goat status through Booking Management."

                                );

                            }

                        } else if (

                            goat.status !== "Available"

                        ) {

                            throw new Error(

                                "Use Booking Management to reserve or sell a goat."

                            );

                        }

                        transaction.update(

                            goatRef,

                            goat

                        );

                    } else {

                        if (goat.status !== "Available") {

                            throw new Error(

                                "New goats must be Available."

                            );

                        }

                        transaction.set(goatRef, {

                            ...goat,

                            activeBookingId: null,

                            bookingCount: 0,

                            createdAt: serverTimestamp()

                        });

                    }

                }

            );

            resetGoatForm();

            showMessage(

                "formMessage",

                id

                    ? "Goat updated successfully."

                    : "New goat added successfully."

            );

        } catch (error) {

            showMessage(

                "formMessage",

                error.message,

                true

            );

        } finally {

            button.disabled = false;

            button.textContent = "Save Goat";

        }

    }

);


// ========================================
// EDIT GOAT
// ========================================

function editGoat(id) {

    const goat = goats.find(

        item => item.id === id

    );

    if (!goat) return;

    $("goatId").value = goat.id;

    $("name").value = goat.name ?? "";

    $("breed").value = goat.breed ?? "Sirohi";

    $("gender").value = goat.gender ?? "Male";

    $("age").value = goat.age ?? "";

    $("weight").value = goat.weight ?? "";

    $("price").value = goat.price ?? "";

    $("status").value =

        goat.status ?? "Available";

    $("imageUrl").value =

        goat.imageUrl ?? "";

    $("description").value =

        goat.description ?? "";

    $("featured").checked =

        goat.featured === true;

    $("status").disabled = true;

    $("formTitle").textContent =

        "Edit Goat Details";

    showMessage("formMessage", "");

    showPage("addGoatPage");

    window.scrollTo({

        top: 0,

        behavior: "smooth"

    });

}


// ========================================
// DELETE GOAT
// ========================================

async function deleteGoat(id) {

    try {

        requireAdmin();

        requireLoaded();

        const hasBooking = bookings.some(

            booking => booking.goatId === id

        );

        if (hasBooking) {

            throw new Error(

                "This goat has booking history and cannot be deleted."

            );

        }

        if (!confirm(

            "Are you sure you want to delete this goat?"

        )) return;

        const goatRef = doc(

            db,

            COLLECTIONS.GOATS,

            id

        );

        await runTransaction(

            db,

            async transaction => {

                requireAdmin();

                const snapshot =

                    await transaction.get(goatRef);

                if (!snapshot.exists()) {

                    throw new Error(

                        "Goat not found."

                    );

                }

                const goat = snapshot.data();

                if (

                    goat.activeBookingId

                    || Number(goat.bookingCount || 0) > 0

                    || goat.status !== "Available"

                ) {

                    throw new Error(

                        "Goat has booking history or is not available."

                    );

                }

                transaction.delete(goatRef);

            }

        );

        showMessage(

            "appMessage",

            "Goat deleted successfully."

        );

    } catch (error) {

        showMessage(

            "appMessage",

            error.message,

            true

        );

    }

}


// ========================================
// RESET GOAT FORM
// ========================================

function resetGoatForm() {

    $("goatForm").reset();

    $("goatId").value = "";

    $("description").value = "";

    $("status").value = "Available";

    $("status").disabled = true;

    $("formTitle").textContent =

        "Add New Goat";

    showMessage("formMessage", "");

}

$("resetGoatBtn").addEventListener(

    "click",

    resetGoatForm

);


// ========================================
// BOOKING DROPDOWN
// ========================================

function updateBookingDropdown() {

    const select = $("bookingGoat");

    const selected = select.value;

    select.replaceChildren(

        new Option("Select Goat", "")

    );

    goats.filter(goat =>

        goat.status === "Available"

        && !goat.activeBookingId

    ).forEach(goat => {

        select.add(

            new Option(

                `${goat.name} - ${money(goat.price)}`,

                goat.id

            )

        );

    });

    select.value = Array.from(select.options)

        .some(option => option.value === selected)

        ? selected

        : "";

}


// ========================================
// CREATE MANUAL BOOKING
// ========================================

$("bookingForm").addEventListener(

    "submit",

    async event => {

        event.preventDefault();

        const button =

            event.target.querySelector(

                'button[type="submit"]'

            );

        button.disabled = true;

        button.textContent = "Saving...";

        try {

            requireAdmin();

            requireLoaded();

            const goatId = $("bookingGoat").value;

            const customerName =

                $("customerName").value.trim();

            const customerPhone =

                $("customerPhone").value.trim();

            const customerLocation =

                $("customerLocation").value.trim();

            const amount =

                Number($("bookingAmount").value);

            const status =

                $("bookingStatus").value;

            if (!goatId) {

                throw new Error(

                    "Please select a goat."

                );

            }

            if (!customerName) {

                throw new Error(

                    "Customer name is required."

                );

            }

            if (!validMobile(customerPhone)) {

                throw new Error(

                    "Enter a valid 10-digit Indian mobile number."

                );

            }

            if (!customerLocation) {

                throw new Error(

                    "Customer location is required."

                );

            }

            if (

                $("bookingAmount").value === ""

                || !validMoney(amount)

            ) {

                throw new Error(

                    "Invalid advance amount."

                );

            }

            if (

                !["Pending", "Confirmed"].includes(status)

            ) {

                throw new Error(

                    "New bookings must be Pending or Confirmed."

                );

            }

            const goatRef = doc(

                db,

                COLLECTIONS.GOATS,

                goatId

            );

            const bookingRef = doc(

                collection(db, COLLECTIONS.BOOKINGS)

            );

            await runTransaction(

                db,

                async transaction => {

                    requireAdmin();

                    const goatSnapshot =

                        await transaction.get(goatRef);

                    if (!goatSnapshot.exists()) {

                        throw new Error(

                            "Goat not found."

                        );

                    }

                    const goat = goatSnapshot.data();

                    if (

                        goat.status !== "Available"

                        || goat.activeBookingId

                    ) {

                        throw new Error(

                            "This goat is no longer available."

                        );

                    }

                    const price = Number(goat.price);

                    if (!validMoney(price)) {

                        throw new Error(

                            "Invalid goat price."

                        );

                    }

                    if (amount > price) {

                        throw new Error(

                            "Advance cannot exceed goat price."

                        );

                    }

                    const balance =

                        roundMoney(price - amount);

                    transaction.set(bookingRef, {

                        requestId: null,

                        trackingId: null,

                        source: "Manual Booking",

                        customerName,

                        customerPhone,

                        customerLocation,

                        goatId,

                        goatName: goat.name,

                        goatPrice: price,

                        advanceAmount: amount,

                        totalReceived: amount,

                        balanceAmount: balance,

                        paymentStatus:

                            balance === 0

                                ? "Paid"

                                : amount > 0

                                    ? "Partially Paid"

                                    : "Unpaid",

                        payments: amount > 0 ? [

                            {

                                amount,

                                type: "Advance",

                                date: new Date().toISOString()

                            }

                        ] : [],

                        status,

                        createdAt: serverTimestamp(),

                        updatedAt: serverTimestamp()

                    });

                    transaction.update(goatRef, {

                        status: "Booked",

                        activeBookingId: bookingRef.id,

                        bookingCount:

                            Number(goat.bookingCount || 0) + 1,

                        updatedAt: serverTimestamp()

                    });

                }

            );

            $("bookingForm").reset();

            showMessage(

                "appMessage",

                "Booking saved successfully."

            );

        } catch (error) {

            showMessage(

                "appMessage",

                error.message,

                true

            );

        } finally {

            button.disabled = false;

            button.textContent = "Save Booking";

        }

    }

);


// ========================================
// LOAD BOOKINGS
// ========================================

function loadBookings() {

    const bookingQuery = query(

        collection(db, COLLECTIONS.BOOKINGS),

        orderBy("createdAt", "desc")

    );

    unsubscribeBookings = onSnapshot(

        bookingQuery,

        { includeMetadataChanges: true },

        snapshot => {

            if (!isAdmin()) return;

            bookings = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            bookingsLoaded =

                !snapshot.metadata.fromCache;

            renderBookings();

        },

        error => {

            bookingsLoaded = false;

            renderBookings();

            showMessage(

                "appMessage",

                error.message,

                true

            );

        }

    );

}


// ========================================
// DISPLAY BOOKINGS
// PHASE 9 CUSTOMER TRACKING
// ========================================

function renderBookings() {

    if (!isAdmin()) return;

    const container = $("bookingList");

    if (!bookings.length) {

        container.innerHTML =

            "<p>No bookings available.</p>";

        return;

    }

    container.innerHTML = bookings.map(booking => {

        const date =

            booking.createdAt?.toDate?.()

                .toLocaleDateString("en-IN")

            ?? "Pending";

        const received = receivedAmount(booking);

        const balance = getBalance(booking);

        const paymentStatus =

            getPaymentStatus(booking);

        const paymentColor = {

            Paid: "#15803d",

            "Partially Paid": "#d97706",

            Unpaid: "#dc2626"

        }[paymentStatus];

        const bookingColor = {

            Pending: "#d97706",

            Confirmed: "#15803d",

            Completed: "#14532d",

            Cancelled: "#dc2626"

        }[booking.status] || "#475569";

        const active = isActiveBooking(booking);

        const disabled =

            processingBookings.has(booking.id)

            || !goatsLoaded

            || !bookingsLoaded

                ? "disabled"

                : "";

        return `

        <article class="goat-card"

                 style="padding:20px;margin-top:15px;">

            <h2>

                ${escapeHTML(booking.customerName)}

            </h2>

            ${renderBookingTrackingBadge(booking)}

            <p>

                <strong>Booking ID:</strong>

                ${escapeHTML(booking.id)}

            </p>

            ${booking.requestId ? `

                <p>

                    <strong>Request ID:</strong>

                    ${escapeHTML(booking.requestId)}

                </p>

            ` : ""}

            <p>

                Source:

                ${escapeHTML(

                    booking.source || "Manual Booking"

                )}

            </p>

            <hr>

            <h3>🐐 Goat Information</h3>

            <p>

                Goat:

                ${escapeHTML(booking.goatName)}

            </p>

            <h3>👤 Customer Information</h3>

            <p>

                Mobile:

                ${escapeHTML(booking.customerPhone)}

            </p>

            <p>

                Location:

                ${escapeHTML(booking.customerLocation)}

            </p>

            <p>

                Date:

                ${escapeHTML(date)}

            </p>

            ${booking.transportMethod ? `

                <p>

                    Transportation:

                    ${escapeHTML(booking.transportMethod)}

                </p>

            ` : ""}

            <hr>

            <h3>💳 Payment Information</h3>

            <p>

                Total Amount:

                <strong>

                    ${money(booking.goatPrice)}

                </strong>

            </p>

            <p>

                Advance:

                ${money(booking.advanceAmount)}

            </p>

            <p>

                Total Received:

                <strong style="color:#15803d;">

                    ${money(received)}

                </strong>

            </p>

            <p>

                Remaining Balance:

                <strong style="color:#dc2626;">

                    ${money(balance)}

                </strong>

            </p>

            <p>

                Payment Status:

                <strong style="color:${paymentColor};">

                    ${paymentStatus}

                </strong>

            </p>

            <p>

                Booking Status:

                <strong style="color:${bookingColor};">

                    ${escapeHTML(booking.status)}

                </strong>

            </p>

            ${booking.status === "Cancelled"

                && received > 0 ? `

                <p style="color:#dc2626;">

                    ⚠️ Refund or advance settlement

                    requires manual reconciliation.

                </p>

            ` : ""}

            <div class="form-actions"

                 style="flex-wrap:wrap;gap:10px;">

                ${booking.status === "Pending" ? `

                    <button

                        type="button"

                        data-booking="${escapeHTML(booking.id)}"

                        data-status="Confirmed"

                        ${disabled}>

                        ✔ Confirm

                    </button>

                ` : ""}

                ${booking.status !== "Cancelled"

                    && balance > 0 ? `

                    <button

                        type="button"

                        data-booking="${escapeHTML(booking.id)}"

                        data-status="Payment"

                        ${disabled}>

                        💰 Add Payment

                    </button>

                ` : ""}

                ${active && balance === 0 ? `

                    <button

                        type="button"

                        data-booking="${escapeHTML(booking.id)}"

                        data-status="Completed"

                        ${disabled}>

                        ✔ Complete

                    </button>

                ` : ""}

                ${active ? `

                    <button

                        type="button"

                        data-booking="${escapeHTML(booking.id)}"

                        data-status="Cancelled"

                        ${disabled}>

                        ✖ Cancel

                    </button>

                ` : ""}

                ${validMobile(booking.customerPhone) ? `

                    <a

                        href="tel:+91${escapeHTML(booking.customerPhone)}"

                        class="tracking-page-link">

                        📞 Call Customer

                    </a>

                ` : ""}

            </div>

        </article>

        `;

    }).join("");

}


// ========================================
// BOOKING ACTION BUTTONS
// DUPLICATE ACTION PROTECTION
// ========================================

$("bookingList").addEventListener(

    "click",

    async event => {

        const button = event.target.closest(

            "button[data-booking]"

        );

        if (!button || !isAdmin()) return;

        const id = button.dataset.booking;

        const status = button.dataset.status;

        if (processingBookings.has(id)) {

            return;

        }

        processingBookings.add(id);

        renderBookings();

        try {

            requireAdmin();

            requireLoaded();

            if (status === "Payment") {

                await addPayment(id);

            } else {

                if (!confirm(

                    `Change booking status to ${status}?`

                )) return;

                await updateBookingStatus(

                    id,

                    status

                );

            }

        } catch (error) {

            console.error(error);

            showMessage(

                "appMessage",

                error.message,

                true

            );

        } finally {

            processingBookings.delete(id);

            renderBookings();

        }

    }

);


// ========================================
// ADD ADDITIONAL PAYMENT
// CUSTOMER TRACKING SYNCHRONIZATION
// ========================================

async function addPayment(id) {

    requireAdmin();

    requireLoaded();

    const booking = bookings.find(

        item => item.id === id

    );

    if (!booking) {

        throw new Error(

            "Booking not found."

        );

    }

    validateBookingPayments(booking);

    const input = prompt(

        `Remaining balance: ${money(getBalance(booking))}\nEnter received payment amount:`

    );

    if (input === null) return;

    const amount = Number(input);

    if (!validMoney(amount) || amount <= 0) {

        throw new Error(

            "Enter a valid payment amount."

        );

    }

    if (!confirm(

        `Record payment of ${money(amount)}?`

    )) return;

    const bookingRef = doc(

        db,

        COLLECTIONS.BOOKINGS,

        id

    );

    const paymentEntry = {

        amount,

        type: "Additional Payment",

        date: new Date().toISOString()

    };

    await runTransaction(

        db,

        async transaction => {

            requireAdmin();

            // Read official booking.

            const snapshot =

                await transaction.get(bookingRef);

            if (!snapshot.exists()) {

                throw new Error(

                    "Booking not found."

                );

            }

            const current = snapshot.data();

            validateBookingPayments(current);

            if (current.status === "Cancelled") {

                throw new Error(

                    "Cannot add payment to a cancelled booking."

                );

            }

            const balance = getBalance(current);

            if (amount > balance) {

                throw new Error(

                    "Payment cannot exceed remaining balance."

                );

            }

            // Read tracking before database writes.

            const trackingRef =

                await readBookingTracking(

                    transaction,

                    current,

                    id

                );

            const totalReceived = roundMoney(

                receivedAmount(current) + amount

            );

            const remaining = roundMoney(

                Number(current.goatPrice)

                - totalReceived

            );

            const paymentStatus =

                remaining === 0

                    ? "Paid"

                    : "Partially Paid";

            const payments =

                Array.isArray(current.payments)

                    ? [...current.payments]

                    : [];

            if (

                !Array.isArray(current.payments)

                && Number(current.advanceAmount) > 0

            ) {

                payments.push({

                    amount:

                        Number(current.advanceAmount),

                    type: "Original Advance",

                    date:

                        current.createdAt?.toDate?.()

                            .toISOString() ?? null

                });

            }

            payments.push(paymentEntry);

            // Prepare official booking update.

            const update = {

                totalReceived,

                balanceAmount: remaining,

                paymentStatus,

                payments,

                updatedAt: serverTimestamp()

            };

            // Recover tracking reference if missing.

            if (trackingRef) {

                update.trackingId = trackingRef.id;

            }

            const updatedBooking = {

                ...current,

                ...update

            };

            // Update official booking.

            transaction.update(

                bookingRef,

                update

            );

            // Synchronize customer tracking.

            if (trackingRef) {

                transaction.update(

                    trackingRef,

                    buildTrackingUpdate(

                        updatedBooking

                    )

                );

            }

        }

    );

    showMessage(

        "appMessage",

        "Payment recorded successfully."

    );

}


// ========================================
// UPDATE BOOKING STATUS
// CUSTOMER TRACKING SYNCHRONIZATION
// ========================================

async function updateBookingStatus(id, status) {

    requireAdmin();

    requireLoaded();

    if (!BOOKING_STATUS.includes(status)) {

        throw new Error(

            "Invalid booking status."

        );

    }

    const bookingRef = doc(

        db,

        COLLECTIONS.BOOKINGS,

        id

    );

    await runTransaction(

        db,

        async transaction => {

            requireAdmin();

            // Read official booking.

            const bookingSnapshot =

                await transaction.get(bookingRef);

            if (!bookingSnapshot.exists()) {

                throw new Error(

                    "Booking not found."

                );

            }

            const booking = bookingSnapshot.data();

            validateBookingPayments(booking);

            // Validate booking status transition.

            const allowed = {

                Pending: [

                    "Confirmed",

                    "Completed",

                    "Cancelled"

                ],

                Confirmed: [

                    "Completed",

                    "Cancelled"

                ]

            };

            if (

                !allowed[booking.status]?.includes(status)

            ) {

                throw new Error(

                    "Invalid booking status change."

                );

            }

            // Require full payment before completion.

            if (

                status === "Completed"

                && getBalance(booking) > 0

            ) {

                throw new Error(

                    "Collect the remaining payment before completing the booking."

                );

            }

            // Read goat inventory record.

            const goatRef = doc(

                db,

                COLLECTIONS.GOATS,

                booking.goatId

            );

            const goatSnapshot =

                await transaction.get(goatRef);

            if (!goatSnapshot.exists()) {

                throw new Error(

                    "Goat record not found."

                );

            }

            const goat = goatSnapshot.data();

            if (goat.status !== "Booked") {

                throw new Error(

                    "Goat is not currently booked."

                );

            }

            if (

                goat.activeBookingId

                && goat.activeBookingId !== id

            ) {

                throw new Error(

                    "Goat belongs to another booking."

                );

            }

            // Compatibility with legacy bookings.

            if (!goat.activeBookingId) {

                const activeBookings = bookings.filter(

                    item =>

                        item.goatId === booking.goatId

                        && isActiveBooking(item)

                );

                if (

                    activeBookings.length !== 1

                    || activeBookings[0].id !== id

                ) {

                    throw new Error(

                        "Legacy booking conflict. Review existing booking records."

                    );

                }

            }

            // Read customer tracking record.

            const trackingRef =

                await readBookingTracking(

                    transaction,

                    booking,

                    id

                );

            // Determine goat inventory status.

            const goatStatus =

                status === "Completed"

                    ? "Sold"

                    : status === "Cancelled"

                        ? "Available"

                        : "Booked";

            // Prepare updated official booking.

            const update = {

                status,

                totalReceived:

                    receivedAmount(booking),

                balanceAmount:

                    getBalance(booking),

                paymentStatus:

                    getPaymentStatus(booking),

                updatedAt: serverTimestamp()

            };

            if (trackingRef) {

                update.trackingId = trackingRef.id;

            }

            const updatedBooking = {

                ...booking,

                ...update

            };

            // Update official booking.

            transaction.update(

                bookingRef,

                update

            );

            // Update goat inventory.

            transaction.update(goatRef, {

                status: goatStatus,

                activeBookingId:

                    goatStatus === "Booked"

                        ? id

                        : null,

                bookingCount:

                    Math.max(

                        1,

                        Number(goat.bookingCount || 0)

                    ),

                updatedAt: serverTimestamp()

            });

            // Synchronize customer tracking.

            if (trackingRef) {

                const trackingUpdate =

                    buildTrackingUpdate(

                        updatedBooking

                    );

                if (status === "Cancelled") {

                    trackingUpdate.cancellationReason =

                        receivedAmount(booking) > 0

                            ? "Booking cancelled. Please contact the farm regarding payment settlement."

                            : "Booking cancelled. Please contact the farm for assistance.";

                }

                transaction.update(

                    trackingRef,

                    trackingUpdate

                );

            }

        }

    );

    showMessage(

        "appMessage",

        "Booking status updated successfully."

    );

}


// ========================================
// END OF ADMIN.JS
// VERSION 2.1.0
// PHASE 9 - STEP 6
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
