// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADMIN BOOKING REQUEST MANAGEMENT
// VERSION 1.3.0
// PHASE 11 - BUSINESS ANALYTICS SUPPORT
// FILE: booking-requests.js
// ========================================

import {
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS
} from "./firebase-config.js";

import {
    collection,
    doc,
    onSnapshot,
    runTransaction,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";


// ========================================
// GLOBAL VARIABLES
// ========================================

const $ = id => document.getElementById(id);

const REQUEST_COLLECTION =
    COLLECTIONS.BOOKING_REQUESTS;

const LOCK_COLLECTION =
    COLLECTIONS.BOOKING_LOCKS;

const TRACKING_COLLECTION =
    COLLECTIONS.BOOKING_TRACKING;

let requests = [];

let unsubscribeRequests = null;

let requestsLoaded = false;

let listenerVersion = 0;

const processingRequests = new Set();


// ========================================
// SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function requireAdmin() {

    if (!isAdmin()) {

        throw new Error("Unauthorized access.");

    }

}

function requireLiveConnection() {

    if (!requestsLoaded) {

        throw new Error(

            "Wait for live database connection."

        );

    }

}


// ========================================
// HELPER FUNCTIONS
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

function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent = value;

    }

}

function money(value) {

    return new Intl.NumberFormat("en-IN", {

        style: "currency",

        currency: "INR",

        maximumFractionDigits: 2

    }).format(Number(value) || 0);

}

function validMobile(value) {

    return /^[6-9]\d{9}$/.test(

        String(value || "")

    );

}

function validDocumentId(value) {

    return typeof value === "string"

        && value.length > 0

        && value.length <= 1500

        && !value.includes("/")

        && value !== "."

        && value !== "..";

}

function timestampValue(value) {

    try {

        return value?.toMillis?.() || 0;

    } catch {

        return 0;

    }

}


// ========================================
// INDIAN DATE FORMAT
// PHASE 11 - ANALYTICS SUPPORT
// ========================================

function formatDate(value) {

    try {

        if (!value) return "Not Recorded";

        let date;

        if (typeof value.toDate === "function") {

            date = value.toDate();

        } else if (value instanceof Date) {

            date = value;

        } else if (

            typeof value === "string"

            && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)

        ) {

            date = new Date(value);

        } else {

            return "Not Recorded";

        }

        if (!Number.isFinite(date.getTime())) {

            return "Not Recorded";

        }

        return date.toLocaleString("en-IN", {

            timeZone: "Asia/Kolkata",

            dateStyle: "medium",

            timeStyle: "short"

        });

    } catch {

        return "Not Recorded";

    }

}


// ========================================
// CUSTOMER LOCATION
// ========================================

function customerLocation(request) {

    return [

        request.customerCity,

        request.customerDistrict,

        request.customerState,

        request.customerPincode

    ].filter(Boolean).join(", ");

}


// ========================================
// CUSTOMER TRACKING HELPERS
// ========================================

function validTrackingId(value) {

    return typeof value === "string"

        && /^[a-f0-9]{64}$/.test(value);

}

function getTrackingRef(request) {

    // Support legacy booking requests.

    if (!request.trackingId) {

        return null;

    }

    if (!validTrackingId(request.trackingId)) {

        throw new Error(

            "Invalid customer tracking ID."

        );

    }

    if (!TRACKING_COLLECTION) {

        throw new Error(

            "Customer tracking collection unavailable."

        );

    }

    return doc(

        db,

        TRACKING_COLLECTION,

        request.trackingId

    );

}


// ========================================
// READ AND VALIDATE TRACKING DOCUMENT
// ========================================

async function readTrackingDocument(

    transaction,

    request,

    requestId

) {

    const trackingRef = getTrackingRef(request);

    if (!trackingRef) {

        return null;

    }

    const snapshot =

        await transaction.get(trackingRef);

    if (!snapshot.exists()) {

        throw new Error(

            "Customer tracking document is missing."

        );

    }

    const data = snapshot.data();

    if (

        data.requestId !== requestId

        || data.goatId !== request.goatId

        || data.requestStatus !== "Pending Approval"

    ) {

        throw new Error(

            "Customer tracking information does not match."

        );

    }

    return trackingRef;

}


// ========================================
// CUSTOMER TRACKING BADGE
// ========================================

function renderTrackingBadge(request) {

    if (validTrackingId(request.trackingId)) {

        return `

            <span class="tracking-enabled-badge">

                🔒 Tracking Enabled

            </span>

        `;

    }

    return `

        <span class="tracking-legacy-badge">

            Legacy Request

        </span>

    `;

}


// ========================================
// BOOKING LOCK REFERENCE
// ========================================

function getBookingLockRef(request) {

    if (

        !validDocumentId(request.goatId)

        || !validMobile(request.customerPhone)

    ) {

        throw new Error(

            "Invalid booking lock information."

        );

    }

    const lockId =

        `${request.customerPhone}_${request.goatId}`;

    return doc(

        db,

        LOCK_COLLECTION,

        lockId

    );

}


// ========================================
// REQUEST STATE MANAGEMENT
// ========================================

function setRequestState(state, message = "") {

    const loading = $("requestLoading");

    const empty = $("requestEmpty");

    const error = $("requestError");

    const list = $("requestList");

    if (loading) {

        loading.hidden = state !== "loading";

    }

    if (empty) {

        empty.hidden = state !== "empty";

    }

    if (error) {

        error.hidden = state !== "error";

    }

    if (list) {

        list.hidden = state !== "ready";

    }

    if (state === "error") {

        setText(

            "requestErrorMessage",

            message || "Unable to load booking requests."

        );

    }

}


// ========================================
// MESSAGES
// ========================================

function showMessage(message, error = false) {

    const element =

        $("requestMessage")

        || $("appMessage");

    if (!element) return;

    element.textContent = message;

    element.style.color = error

        ? "#dc2626"

        : "#15803d";

}


// ========================================
// STOP REQUEST LISTENER
// ========================================

export function stopBookingRequests() {

    listenerVersion++;

    if (unsubscribeRequests) {

        unsubscribeRequests();

        unsubscribeRequests = null;

    }

    requests = [];

    requestsLoaded = false;

    processingRequests.clear();

    updateCounters();

    $("requestList")?.replaceChildren();

    $("requestDetailsModal")?.close();

    $("rejectRequestModal")?.close();

    setText(

        "requestConnectionStatus",

        "Disconnected"

    );

    setText(

        "requestResultCount",

        "Not connected"

    );

    showMessage("");

    setRequestState("loading");

}


// ========================================
// LOAD ONLINE REQUESTS
// ========================================

export function loadBookingRequests() {

    if (!isAdmin()) return;

    listenerVersion++;

    const currentVersion = listenerVersion;

    if (unsubscribeRequests) {

        unsubscribeRequests();

        unsubscribeRequests = null;

    }

    requestsLoaded = false;

    setRequestState("loading");

    showMessage("");

    setText(

        "requestResultCount",

        "Loading booking requests..."

    );

    setText(

        "requestConnectionStatus",

        "🟠 Connecting..."

    );

    unsubscribeRequests = onSnapshot(

        collection(db, REQUEST_COLLECTION),

        {

            includeMetadataChanges: true

        },

        snapshot => {

            if (

                !isAdmin()

                || currentVersion !== listenerVersion

            ) return;

            requests = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            requestsLoaded =

                !snapshot.metadata.fromCache

                && !snapshot.metadata.hasPendingWrites;

            let connectionStatus;

            if (requestsLoaded) {

                connectionStatus = "🟢 Live Connected";

            } else if (snapshot.metadata.hasPendingWrites) {

                connectionStatus = "🟠 Synchronizing...";

            } else {

                connectionStatus = "🟠 Cached Data";

            }

            setText(

                "requestConnectionStatus",

                connectionStatus

            );

            updateCounters();

            renderRequests();

        },

        error => {

            if (

                !isAdmin()

                || currentVersion !== listenerVersion

            ) return;

            console.error(

                "Booking request listener:",

                error.code || error.message

            );

            requestsLoaded = false;

            requests = [];

            updateCounters();

            setText(

                "requestConnectionStatus",

                "🔴 Connection Error"

            );

            setText(

                "requestResultCount",

                "Unable to load requests"

            );

            $("requestList")?.replaceChildren();

            setRequestState(

                "error",

                error.message

            );

        }

    );

}


// ========================================
// DASHBOARD & REQUEST COUNTERS
// ========================================

function updateCounters() {

    const total = requests.length;

    const pending = requests.filter(

        item => item.status === "Pending Approval"

    ).length;

    const approved = requests.filter(

        item => item.status === "Approved"

    ).length;

    const rejected = requests.filter(

        item => item.status === "Rejected"

    ).length;


    // Dashboard statistics.

    setText("totalRequestsCount", total);

    setText("pendingRequestsCount", pending);

    setText("approvedRequestsCount", approved);

    setText("rejectedRequestsCount", rejected);


    // Online Requests page statistics.

    setText("requestTotal", total);

    setText("requestPending", pending);

    setText("requestApproved", approved);

    setText("requestRejected", rejected);


    // Navigation notification badge.

    const badge = $("pendingRequestBadge");

    if (badge) {

        badge.textContent = pending;

        badge.hidden = pending === 0;

    }

}


// ========================================
// SEARCH AND FILTER
// ========================================

function getFilteredRequests() {

    const search = (

        $("requestSearch")?.value || ""

    ).trim().toLowerCase();

    const status =

        $("requestStatusFilter")?.value || "";

    const sort =

        $("requestSort")?.value || "latest";

    const filtered = requests.filter(request => {

        const searchable = [

            request.customerName,

            request.customerPhone,

            request.customerWhatsApp,

            request.goatName,

            request.breed,

            request.requestId,

            request.id,

            request.customerCity,

            request.customerDistrict,

            request.customerState,

            request.customerPincode

        ].join(" ").toLowerCase();

        return (

            (!search || searchable.includes(search))

            &&

            (!status || request.status === status)

        );

    });

    filtered.sort((a, b) => {

        switch (sort) {

            case "oldest":

                return timestampValue(a.createdAt)

                    - timestampValue(b.createdAt);

            case "price-high":

                return (Number(b.goatPrice) || 0)

                    - (Number(a.goatPrice) || 0);

            case "price-low":

                return (Number(a.goatPrice) || 0)

                    - (Number(b.goatPrice) || 0);

            default:

                return timestampValue(b.createdAt)

                    - timestampValue(a.createdAt);

        }

    });

    return filtered;

}


// ========================================
// DISPLAY REQUESTS
// ========================================

function renderRequests() {

    const container = $("requestList");

    if (!container || !isAdmin()) return;

    const filtered = getFilteredRequests();

    setText(

        "requestResultCount",

        `Showing ${filtered.length} of ${requests.length} requests`

    );

    if (!filtered.length) {

        container.replaceChildren();

        if (!requestsLoaded && !requests.length) {

            setRequestState("loading");

        } else {

            setRequestState("empty");

        }

        return;

    }

    setRequestState("ready");

    container.innerHTML = filtered.map(request => {

        const pending =

            request.status === "Pending Approval";

        const color = {

            "Pending Approval": "#d97706",

            Approved: "#15803d",

            Rejected: "#dc2626"

        }[request.status] || "#475569";

        const whatsapp =

            request.customerWhatsApp

            || request.customerPhone;

        const trackingMessage =

            validTrackingId(request.trackingId)

                ? "\nYou can track your booking using your saved private tracking credentials.\n"

                : "";

        const message = `Namaste ${request.customerName},

Thank you for contacting Sirohi Goat Farm.

Booking Request ID: ${request.id}

Goat: ${request.goatName}

Price: ${money(request.goatPrice)}

Status: ${request.status}
${trackingMessage}
Sirohi Goat Farm & Breeding Setup

https://sirohigoats.com/`;

        const whatsappLink = validMobile(whatsapp)

            ? `https://wa.me/91${whatsapp}?text=${encodeURIComponent(message)}`

            : "";

        const disabled =

            !requestsLoaded

            || processingRequests.has(request.id)

                ? "disabled"

                : "";

        return `

        <article class="goat-card"

                 style="padding:22px;margin-bottom:18px;">

            <h2>

                ${escapeHTML(request.customerName)}

            </h2>

            <p>

                <strong>Request ID:</strong>

                ${escapeHTML(request.id)}

            </p>

            <p>

                <strong>Status:</strong>

                <strong style="color:${color}">

                    ${escapeHTML(request.status)}

                </strong>

            </p>

            ${renderTrackingBadge(request)}

            <hr>

            <h3>🐐 Goat Details</h3>

            <p>

                Goat: ${escapeHTML(request.goatName)}

            </p>

            <p>

                Breed: ${escapeHTML(request.breed)}

            </p>

            <p>

                Gender: ${escapeHTML(request.gender)}

            </p>

            <h2 style="color:#123d2e;">

                ${money(request.goatPrice)}

            </h2>

            <hr>

            <h3>👤 Customer Details</h3>

            <p>

                Mobile:

                ${escapeHTML(request.customerPhone)}

            </p>

            <p>

                WhatsApp:

                ${escapeHTML(whatsapp)}

            </p>

            <p>

                Location:

                ${escapeHTML(customerLocation(request))}

            </p>

            <p>

                Transportation:

                ${escapeHTML(request.transportMethod)}

            </p>

            <p>

                Purchase Purpose:

                ${escapeHTML(request.purchasePurpose)}

            </p>

            <p>

                Customer Message:

                ${escapeHTML(request.customerMessage || "—")}

            </p>

            <p>

                <strong>Submitted:</strong>

                ${escapeHTML(formatDate(request.createdAt))}

            </p>

            ${request.status === "Approved" ? `

                <p style="color:#15803d;">

                    <strong>Approved On:</strong>

                    ${escapeHTML(formatDate(request.approvedAt))}

                </p>

            ` : ""}

            ${request.status === "Rejected" ? `

                <p style="color:#dc2626;">

                    <strong>Rejected On:</strong>

                    ${escapeHTML(formatDate(request.rejectedAt))}

                </p>

            ` : ""}

            ${request.bookingId ? `

                <p>

                    <strong>Booking ID:</strong>

                    ${escapeHTML(request.bookingId)}

                </p>

            ` : ""}

            ${request.rejectionReason ? `

                <p style="color:#dc2626;">

                    Reason:

                    ${escapeHTML(request.rejectionReason)}

                </p>

            ` : ""}

            <div class="form-actions"

                 style="flex-wrap:wrap;gap:10px;">

                ${whatsappLink ? `

                    <a href="${escapeHTML(whatsappLink)}"

                       target="_blank"

                       rel="noopener noreferrer"

                       style="

                           background:#15803d;

                           color:white;

                           padding:12px 18px;

                           border-radius:8px;

                           text-decoration:none;

                       ">

                        💬 WhatsApp

                    </a>

                ` : ""}

                ${validMobile(request.customerPhone) ? `

                    <a href="tel:+91${escapeHTML(request.customerPhone)}"

                       style="

                           background:#123d2e;

                           color:white;

                           padding:12px 18px;

                           border-radius:8px;

                           text-decoration:none;

                       ">

                        📞 Call

                    </a>

                ` : ""}

                ${pending ? `

                    <button

                        type="button"

                        data-request-action="approve"

                        data-id="${escapeHTML(request.id)}"

                        ${disabled}

                        style="background:#15803d;">

                        ✔ Approve

                    </button>

                    <button

                        type="button"

                        data-request-action="reject"

                        data-id="${escapeHTML(request.id)}"

                        ${disabled}

                        style="background:#dc2626;">

                        ✖ Reject

                    </button>

                ` : ""}

            </div>

        </article>

        `;

    }).join("");

}


// ========================================
// APPROVE BOOKING REQUEST
// PHASE 11 - ANALYTICS COMPATIBILITY
// ========================================

async function approveRequest(id) {

    requireAdmin();

    requireLiveConnection();

    if (!validDocumentId(id)) {

        throw new Error("Invalid request ID.");

    }

    const adminUid = auth.currentUser.uid;

    const requestRef = doc(

        db,

        REQUEST_COLLECTION,

        id

    );

    const bookingRef = doc(

        collection(db, COLLECTIONS.BOOKINGS)

    );

    await runTransaction(

        db,

        async transaction => {

            requireAdmin();


            // ========================================
            // READ BOOKING REQUEST
            // ========================================

            const requestSnapshot =

                await transaction.get(requestRef);

            if (!requestSnapshot.exists()) {

                throw new Error(

                    "Booking request not found."

                );

            }

            const request = requestSnapshot.data();

            if (request.status !== "Pending Approval") {

                throw new Error(

                    "This request has already been processed."

                );

            }

            if (!validDocumentId(request.goatId)) {

                throw new Error("Invalid goat ID.");

            }


            // ========================================
            // READ GOAT DOCUMENT
            // ========================================

            const goatRef = doc(

                db,

                COLLECTIONS.GOATS,

                request.goatId

            );

            const goatSnapshot =

                await transaction.get(goatRef);

            if (!goatSnapshot.exists()) {

                throw new Error(

                    "Goat record no longer exists."

                );

            }

            const goat = goatSnapshot.data();


            // ========================================
            // VERIFY BOOKING LOCK
            // ========================================

            const lockRef =

                getBookingLockRef(request);

            const lockSnapshot =

                await transaction.get(lockRef);

            if (

                lockSnapshot.exists()

                && lockSnapshot.data().requestId !== id

            ) {

                throw new Error(

                    "Booking lock belongs to another request."

                );

            }


            // ========================================
            // VERIFY GOAT AVAILABILITY
            // ========================================

            if (

                goat.status !== "Available"

                || goat.activeBookingId

            ) {

                throw new Error(

                    "This goat is already booked or sold."

                );

            }


            // ========================================
            // VERIFY GOAT PRICE
            // ========================================

            const price = Number(goat.price);

            if (

                !Number.isFinite(price)

                || price <= 0

                || !Number.isSafeInteger(

                    Math.round(price * 100)

                )

                || Math.abs(

                    price * 100

                    - Math.round(price * 100)

                ) > 0.000001

            ) {

                throw new Error(

                    "Invalid goat price."

                );

            }

            if (price !== Number(request.goatPrice)) {

                throw new Error(

                    "Goat price has changed. Contact the customer before creating a new booking."

                );

            }


            // ========================================
            // VERIFY CUSTOMER DETAILS
            // ========================================

            const name = String(

                request.customerName || ""

            ).trim();

            const location = customerLocation(request);

            if (

                name.length < 2

                || name.length > 100

                || !validMobile(request.customerPhone)

                || !location

                || request.termsAccepted !== true

            ) {

                throw new Error(

                    "Invalid customer request details."

                );

            }


            // ========================================
            // READ CUSTOMER TRACKING DOCUMENT
            // ========================================

            const trackingRef =

                await readTrackingDocument(

                    transaction,

                    request,

                    id

                );

            requireAdmin();


            // ========================================
            // ALL TRANSACTION READS COMPLETE
            // BEGIN DATABASE WRITES
            // ========================================


            // ========================================
            // CREATE OFFICIAL BOOKING
            // PHASE 11 - LIFECYCLE TIMESTAMPS
            // ========================================

            transaction.set(bookingRef, {

                requestId: id,

                trackingId:

                    request.trackingId || null,

                customerName: name,

                customerPhone:

                    request.customerPhone,

                customerWhatsApp:

                    validMobile(request.customerWhatsApp)

                        ? request.customerWhatsApp

                        : request.customerPhone,

                customerLocation: location,

                customerState:

                    request.customerState || "",

                customerDistrict:

                    request.customerDistrict || "",

                customerCity:

                    request.customerCity || "",

                customerPincode:

                    request.customerPincode || "",

                transportMethod:

                    request.transportMethod || "",

                purchasePurpose:

                    request.purchasePurpose || "",

                customerMessage:

                    request.customerMessage || "",


                // ====================================
                // GOAT INFORMATION
                // ====================================

                goatId: request.goatId,

                goatName: goat.name,

                goatPrice: price,


                // ====================================
                // FINANCIAL INFORMATION
                // ====================================

                advanceAmount: 0,

                totalReceived: 0,

                balanceAmount: price,

                paymentStatus: "Unpaid",

                payments: [],


                // ====================================
                // BOOKING INFORMATION
                // ====================================

                status: "Pending",

                source: "Online Booking",


                // ====================================
                // ANALYTICS LIFECYCLE TIMESTAMPS
                // ====================================

                completedAt: null,

                cancelledAt: null,

                createdAt: serverTimestamp(),

                updatedAt: serverTimestamp()

            });


            // ========================================
            // RESERVE GOAT INVENTORY
            // ========================================

            transaction.update(goatRef, {

                status: "Booked",

                activeBookingId: bookingRef.id,

                bookingCount:

                    Number(goat.bookingCount || 0) + 1,

                updatedAt: serverTimestamp()

            });


            // ========================================
            // UPDATE ORIGINAL CUSTOMER REQUEST
            // ========================================

            transaction.update(requestRef, {

                status: "Approved",

                bookingId: bookingRef.id,

                approvedBy: adminUid,

                approvedAt: serverTimestamp(),

                updatedAt: serverTimestamp()

            });


            // ========================================
            // RELEASE BOOKING REQUEST LOCK
            // ========================================

            if (lockSnapshot.exists()) {

                transaction.delete(lockRef);

            }


            // ========================================
            // SYNCHRONIZE CUSTOMER TRACKING
            // KEEP EXISTING TRACKING SCHEMA
            // ========================================

            if (trackingRef) {

                transaction.update(

                    trackingRef,

                    {

                        bookingId: bookingRef.id,

                        requestStatus: "Approved",

                        bookingStatus: "Pending",

                        goatPrice: price,

                        advanceAmount: 0,

                        totalReceived: 0,

                        balanceAmount: price,

                        paymentStatus: "Unpaid",

                        rejectionReason: "",

                        cancellationReason: "",

                        updatedAt: serverTimestamp()

                    }

                );

            }

        }

    );

    showMessage(

        "Request approved successfully. Booking created and goat reserved."

    );

}


// ========================================
// REJECT BOOKING REQUEST
// ========================================

async function rejectRequest(id) {

    requireAdmin();

    requireLiveConnection();

    if (!validDocumentId(id)) {

        throw new Error("Invalid request ID.");

    }

    const adminUid = auth.currentUser.uid;

    const input = prompt(

        "Enter the customer-visible reason for rejecting this request:"

    );

    if (input === null) return;

    const reason = input.trim();

    if (!reason || reason.length > 500) {

        throw new Error(

            "Enter a rejection reason within 500 characters."

        );

    }

    const requestRef = doc(

        db,

        REQUEST_COLLECTION,

        id

    );

    await runTransaction(

        db,

        async transaction => {

            requireAdmin();


            // ========================================
            // READ BOOKING REQUEST
            // ========================================

            const snapshot =

                await transaction.get(requestRef);

            if (!snapshot.exists()) {

                throw new Error(

                    "Request not found."

                );

            }

            const request = snapshot.data();

            if (

                request.status !== "Pending Approval"

            ) {

                throw new Error(

                    "Request has already been processed."

                );

            }


            // ========================================
            // VERIFY BOOKING LOCK
            // ========================================

            const lockRef =

                getBookingLockRef(request);

            const lockSnapshot =

                await transaction.get(lockRef);


            // ========================================
            // READ CUSTOMER TRACKING DOCUMENT
            // ========================================

            const trackingRef =

                await readTrackingDocument(

                    transaction,

                    request,

                    id

                );

            requireAdmin();


            // ========================================
            // ALL TRANSACTION READS COMPLETE
            // BEGIN DATABASE WRITES
            // ========================================


            // ========================================
            // UPDATE REQUEST STATUS
            // ========================================

            transaction.update(requestRef, {

                status: "Rejected",

                rejectionReason: reason,

                rejectedBy: adminUid,

                rejectedAt: serverTimestamp(),

                updatedAt: serverTimestamp()

            });


            // ========================================
            // RELEASE MATCHING BOOKING LOCK
            // ========================================

            if (

                lockSnapshot.exists()

                && lockSnapshot.data().requestId === id

            ) {

                transaction.delete(lockRef);

            }


            // ========================================
            // SYNCHRONIZE CUSTOMER TRACKING
            // ========================================

            if (trackingRef) {

                transaction.update(

                    trackingRef,

                    {

                        requestStatus: "Rejected",

                        bookingStatus: "",

                        bookingId: "",

                        paymentStatus: "Unpaid",

                        rejectionReason: reason,

                        updatedAt: serverTimestamp()

                    }

                );

            }

        }

    );

    showMessage(

        "Booking request rejected successfully."

    );

}


// ========================================
// REQUEST ACTIONS
// ========================================

$("requestList")?.addEventListener(

    "click",

    async event => {

        const button = event.target.closest(

            "button[data-request-action]"

        );

        if (!button || !isAdmin()) return;

        const id = button.dataset.id;

        const action = button.dataset.requestAction;

        if (!validDocumentId(id)) return;

        if (

            action !== "approve"

            && action !== "reject"

        ) return;

        if (processingRequests.has(id)) return;

        if (!requestsLoaded) {

            showMessage(

                "Wait for live database connection.",

                true

            );

            return;

        }

        processingRequests.add(id);

        renderRequests();

        try {

            if (action === "approve") {

                if (!confirm(

                    "Approve this request and reserve the goat?"

                )) return;

                await approveRequest(id);

            }

            if (action === "reject") {

                await rejectRequest(id);

            }

        } catch (error) {

            console.error(

                "Booking request action failed:",

                error.code || error.message

            );

            if (isAdmin()) {

                showMessage(

                    error.message,

                    true

                );

            }

        } finally {

            processingRequests.delete(id);

            renderRequests();

        }

    }

);


// ========================================
// FILTER EVENTS
// ========================================

$("requestSearch")?.addEventListener(

    "input",

    renderRequests

);

$("requestStatusFilter")?.addEventListener(

    "change",

    renderRequests

);

$("requestSort")?.addEventListener(

    "change",

    renderRequests

);


// ========================================
// REFRESH REQUESTS
// ========================================

$("refreshRequestsBtn")?.addEventListener(

    "click",

    () => {

        if (!isAdmin()) return;

        if (processingRequests.size > 0) {

            showMessage(

                "A booking operation is still running.",

                true

            );

            return;

        }

        loadBookingRequests();

    }

);


// ========================================
// RETRY REQUEST CONNECTION
// ========================================

$("retryRequestsBtn")?.addEventListener(

    "click",

    () => {

        if (

            !isAdmin()

            || processingRequests.size > 0

        ) return;

        loadBookingRequests();

    }

);


// ========================================
// RESET REQUEST FILTERS
// ========================================

$("resetRequestFilters")?.addEventListener(

    "click",

    () => {

        if (!isAdmin()) return;

        if ($("requestSearch")) {

            $("requestSearch").value = "";

        }

        if ($("requestStatusFilter")) {

            $("requestStatusFilter").value = "";

        }

        if ($("requestSort")) {

            $("requestSort").value = "latest";

        }

        renderRequests();

    }

);


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(auth, user => {

    if (user && user.uid === ADMIN_UID) {

        loadBookingRequests();

    } else {

        stopBookingRequests();

    }

});


// ========================================
// INITIALIZATION COMPLETE
// ========================================

console.log(

    "Sirohi Goat Farm Booking Requests v1.3.0 initialized."

);


// ========================================
// END OF BOOKING-REQUESTS.JS
// VERSION 1.3.0
// PHASE 11 - STEP 11.6B
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
