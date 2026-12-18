// ============================================
// SIROHI GOAT FARM & BREEDING SETUP
// CUSTOMER BOOKING TRACKING SYSTEM
// FILE: track-booking.js
// VERSION: 1.0.0
// ============================================

import {
    db,
    COLLECTIONS
} from "./firebase-config.js";

import {
    doc,
    getDocFromServer
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ============================================
// CONFIGURATION
// ============================================

const TRACKING_COLLECTION =
    COLLECTIONS.BOOKING_TRACKING
    || "bookingTracking";

const FARM_WHATSAPP = "918619535133";


// ============================================
// APPLICATION STATE
// ============================================

let isLoading = false;

let currentCredentials = null;


// ============================================
// DOM HELPERS
// ============================================

function $(id) {

    return document.getElementById(id);

}


function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent =
            value ?? "—";

    }

}


function setVisible(id, visible) {

    const element = $(id);

    if (element) {

        element.hidden = !visible;

    }

}


// ============================================
// CURRENCY FORMATTER
// ============================================

function formatCurrency(value) {

    if (
        typeof value !== "number"
        || !Number.isFinite(value)
        || value < 0
    ) {

        return "—";

    }

    return new Intl.NumberFormat(

        "en-IN",

        {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2
        }

    ).format(value);

}


// ============================================
// DATE FORMATTER
// ============================================

function formatDate(value) {

    if (!value) return "—";

    try {

        const date =
            typeof value.toDate === "function"
                ? value.toDate()
                : new Date(value);

        if (Number.isNaN(date.getTime())) {

            return "—";

        }

        return new Intl.DateTimeFormat(

            "en-IN",

            {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Kolkata"
            }

        ).format(date);

    } catch {

        return "—";

    }

}


// ============================================
// MESSAGE MANAGEMENT
// ============================================

function showMessage(message, type = "info") {

    const element = $("trackingMessage");

    if (!element) return;

    element.className = `message ${type}`;

    element.textContent = message;

    element.hidden = false;

}


function clearMessage() {

    const element = $("trackingMessage");

    if (!element) return;

    element.textContent = "";

    element.hidden = true;

}


// ============================================
// LOADING MANAGEMENT
// ============================================

function setLoading(loading) {

    isLoading = loading;

    setVisible("loadingSection", loading);

    const button = $("trackBtn");

    const refreshButton = $("refreshBookingBtn");

    if (button) {

        button.disabled = loading;

        button.textContent = loading

            ? "Checking Booking..."

            : "🔍 Track My Booking";

    }

    if (refreshButton) {

        refreshButton.disabled = loading;

    }

}


// ============================================
// VALIDATE TRACKING CREDENTIALS
// ============================================

function validRequestId(value) {

    return typeof value === "string"

        && /^[A-Za-z0-9_-]{1,150}$/.test(value);

}


function validTrackingCode(value) {

    return typeof value === "string"

        && /^[a-f0-9]{64}$/.test(value);

}


// ============================================
// GENERATE TRACKING DOCUMENT ID
// ============================================

async function generateTrackingDocumentId(

    requestId,

    trackingCode

) {

    const input = `${requestId}:${trackingCode}`;

    const bytes = new TextEncoder().encode(input);

    const hash = await crypto.subtle.digest(

        "SHA-256",

        bytes

    );

    return Array.from(new Uint8Array(hash))

        .map(byte => byte.toString(16).padStart(2, "0"))

        .join("");

}


// ============================================
// STATUS BADGE
// ============================================

function updateStatusBadge(id, status) {

    const element = $(id);

    if (!element) return;

    const statusMap = {

        "Pending Approval": "pending",

        "Pending": "pending",

        "Approved": "approved",

        "Confirmed": "confirmed",

        "Completed": "completed",

        "Rejected": "rejected",

        "Cancelled": "cancelled",

        "Unpaid": "unpaid",

        "Partial": "partial",

        "Partially Paid": "partially-paid",

        "Paid": "paid"

    };

    element.className = "status-badge";

    if (statusMap[status]) {

        element.classList.add(statusMap[status]);

    }

    element.textContent = status || "—";

}


// ============================================
// TIMELINE HELPERS
// ============================================

function setTimelineStep(id, state = "") {

    const element = $(id);

    if (!element) return;

    element.classList.remove(

        "completed",

        "active",

        "failed"

    );

    if (state) {

        element.classList.add(state);

    }

}


// ============================================
// BOOKING TIMELINE
// ============================================

function updateTimeline(data) {

    const steps = [

        "stepRequested",

        "stepApproved",

        "stepPayment",

        "stepConfirmed",

        "stepCompleted"

    ];

    steps.forEach(id => setTimelineStep(id));

    setTimelineStep("stepRequested", "completed");


    // Rejected request

    if (data.requestStatus === "Rejected") {

        setTimelineStep("stepApproved", "failed");

        return;

    }


    // Waiting for approval

    if (data.requestStatus === "Pending Approval") {

        setTimelineStep("stepApproved", "active");

        return;

    }


    // Approved request

    if (data.requestStatus === "Approved") {

        setTimelineStep("stepApproved", "completed");

    }


    // Payment progress

    if (

        data.paymentStatus === "Paid"

        || data.paymentStatus === "Partially Paid"

        || data.paymentStatus === "Partial"

        || (
            typeof data.totalReceived === "number"
            && data.totalReceived > 0
        )

    ) {

        setTimelineStep("stepPayment", "completed");

    } else if (

        data.requestStatus === "Approved"

        && data.bookingStatus !== "Cancelled"

    ) {

        setTimelineStep("stepPayment", "active");

    }


    // Cancelled booking

    if (data.bookingStatus === "Cancelled") {

        setTimelineStep("stepConfirmed", "failed");

        return;

    }


    // Confirmed booking

    if (

        data.bookingStatus === "Confirmed"

        || data.bookingStatus === "Completed"

    ) {

        setTimelineStep("stepConfirmed", "completed");

    } else if (

        data.requestStatus === "Approved"

        && data.totalReceived > 0

    ) {

        setTimelineStep("stepConfirmed", "active");

    }


    // Completed booking

    if (data.bookingStatus === "Completed") {

        setTimelineStep("stepCompleted", "completed");

    } else if (data.bookingStatus === "Confirmed") {

        setTimelineStep("stepCompleted", "active");

    }

}


// ============================================
// SAFE GOAT IMAGE
// ============================================

function renderGoatImage(imageUrl) {

    const image = $("goatImage");

    if (!image) return;

    image.hidden = true;

    image.removeAttribute("src");

    setVisible("goatPlaceholder", true);

    if (!imageUrl) return;

    try {

        const url = new URL(imageUrl);

        if (url.protocol !== "https:") return;

        image.referrerPolicy = "no-referrer";

        image.onload = () => {

            image.hidden = false;

            setVisible("goatPlaceholder", false);

        };

        image.onerror = () => {

            image.hidden = true;

            setVisible("goatPlaceholder", true);

        };

        image.src = url.href;

    } catch {

        setVisible("goatPlaceholder", true);

    }

}


// ============================================
// RENDER GOAT INFORMATION
// ============================================

function renderGoat(data) {

    setText("goatName", data.goatName);

    setText("goatBreed", data.breed);

    setText("goatGender", data.gender);

    setText(

        "goatPrice",

        formatCurrency(data.goatPrice)

    );

    renderGoatImage(data.imageUrl);

}


// ============================================
// RENDER PAYMENT INFORMATION
// ============================================

function renderPayment(data) {

    const approved =

        data.requestStatus === "Approved";

    setVisible("paymentSection", approved);

    if (!approved) return;

    setText(

        "totalAmount",

        formatCurrency(data.goatPrice)

    );

    setText(

        "advanceAmount",

        formatCurrency(data.advanceAmount)

    );

    setText(

        "totalReceived",

        formatCurrency(data.totalReceived)

    );

    setText(

        "balanceAmount",

        formatCurrency(data.balanceAmount)

    );

    updateStatusBadge(

        "paymentStatus",

        data.paymentStatus

    );

}


// ============================================
// RENDER TRANSPORT INFORMATION
// ============================================

function renderTransport(data) {

    const available = Boolean(

        data.transportMethod

        || data.deliveryStatus

    );

    setVisible("transportSection", available);

    setText(

        "transportMethod",

        data.transportMethod

    );

    setText(

        "deliveryStatus",

        data.deliveryStatus

        || "Not updated"

    );

}


// ============================================
// RENDER REJECTION OR CANCELLATION
// ============================================

function renderRejection(data) {

    const rejected =

        data.requestStatus === "Rejected";

    const cancelled =

        data.bookingStatus === "Cancelled";

    setVisible(

        "rejectionSection",

        rejected || cancelled

    );

    if (rejected) {

        setText(

            "rejectionTitle",

            "Booking Request Rejected"

        );

        setText(

            "rejectionReason",

            data.rejectionReason

            || "Please contact our farm for assistance."

        );

    } else if (cancelled) {

        setText(

            "rejectionTitle",

            "Booking Cancelled"

        );

        setText(

            "rejectionReason",

            data.cancellationReason

            || "Please contact our farm for assistance."

        );

    } else {

        setText("rejectionReason", "");

    }

}


// ============================================
// WHATSAPP SUPPORT
// ============================================

function updateWhatsApp(data = null) {

    const button = $("whatsappSupport");

    if (!button) return;

    let message =

        "Hello Sirohi Goat Farm,\n"

        + "I need assistance with my booking.";

    if (data) {

        message +=

            `\n\nRequest ID: ${data.requestId}`;

        if (data.bookingId) {

            message +=

                `\nBooking ID: ${data.bookingId}`;

        }

        if (data.goatName) {

            message +=

                `\nGoat: ${data.goatName}`;

        }

    }

    button.href =

        `https://wa.me/${FARM_WHATSAPP}`

        + `?text=${encodeURIComponent(message)}`;

}


// ============================================
// RENDER COMPLETE BOOKING
// ============================================

function renderBooking(data) {

    const status =

        data.requestStatus === "Approved"

            ? data.bookingStatus || "Approved"

            : data.requestStatus;

    updateStatusBadge("bookingStatus", status);

    setText("resultRequestId", data.requestId);

    setText("resultBookingId", data.bookingId);

    setText(

        "requestDate",

        formatDate(data.createdAt)

    );

    setText(

        "lastUpdated",

        formatDate(data.updatedAt || data.createdAt)

    );

    updateTimeline(data);

    renderGoat(data);

    renderPayment(data);

    renderTransport(data);

    renderRejection(data);

    updateWhatsApp(data);

    setVisible("bookingResult", true);

}


// ============================================
// CLEAR PREVIOUS BOOKING RESULT
// ============================================

function clearBookingResult() {

    setVisible("bookingResult", false);

    setVisible("paymentSection", false);

    setVisible("transportSection", false);

    setVisible("rejectionSection", false);

    const resultFields = [

        "resultRequestId",

        "resultBookingId",

        "requestDate",

        "lastUpdated",

        "goatName",

        "goatBreed",

        "goatGender",

        "goatPrice",

        "totalAmount",

        "advanceAmount",

        "totalReceived",

        "balanceAmount",

        "transportMethod",

        "deliveryStatus",

        "rejectionReason"

    ];

    resultFields.forEach(id => setText(id, "—"));

    updateStatusBadge("bookingStatus", "");

    updateStatusBadge("paymentStatus", "");

    renderGoatImage(null);

    updateWhatsApp();

}


// ============================================
// FETCH BOOKING FROM FIRESTORE
// ============================================

async function trackBooking(

    requestId,

    trackingCode

) {

    if (isLoading) return;

    clearMessage();

    clearBookingResult();

    currentCredentials = null;


    // Validate request ID

    if (!validRequestId(requestId)) {

        showMessage(

            "Please enter a valid booking request ID.",

            "error"

        );

        return;

    }


    // Validate private tracking code

    if (!validTrackingCode(trackingCode)) {

        showMessage(

            "Please enter your valid private tracking code.",

            "error"

        );

        return;

    }

    setLoading(true);

    try {

        const trackingDocumentId =

            await generateTrackingDocumentId(

                requestId,

                trackingCode

            );


        const trackingRef = doc(

            db,

            TRACKING_COLLECTION,

            trackingDocumentId

        );


        // Always retrieve current server data.

        const snapshot =

            await getDocFromServer(trackingRef);


        if (!snapshot.exists()) {

            showMessage(

                "Booking not found. Please check your "

                + "request ID and private tracking code.",

                "error"

            );

            return;

        }

        const data = snapshot.data();


        // Verify returned request.

        if (data.requestId !== requestId) {

            showMessage(

                "Unable to verify booking credentials.",

                "error"

            );

            return;

        }


        // Store credentials in memory only.

        currentCredentials = {

            requestId,

            trackingCode

        };

        renderBooking(data);

        $("trackingCode").value = "";

        showMessage(

            "Booking details retrieved successfully.",

            "success"

        );

        $("bookingResult")?.scrollIntoView({

            behavior: "smooth",

            block: "start"

        });

    } catch (error) {

        currentCredentials = null;

        clearBookingResult();

        if (

            error.code === "permission-denied"

            || error.code === "not-found"

        ) {

            showMessage(

                "Unable to find your booking. Please verify "

                + "your credentials or contact our farm.",

                "error"

            );

        } else if (

            error.code === "unavailable"

            || error.code === "deadline-exceeded"

        ) {

            showMessage(

                "Unable to connect to the server. "

                + "Please check your internet connection.",

                "warning"

            );

        } else {

            showMessage(

                "Unable to retrieve booking details. "

                + "Please try again.",

                "error"

            );

        }

    } finally {

        setLoading(false);

    }

}


// ============================================
// TRACKING FORM SUBMISSION
// ============================================

$("trackingForm")?.addEventListener(

    "submit",

    async event => {

        event.preventDefault();

        const requestId =

            $("requestId").value.trim();

        const trackingCode =

            $("trackingCode").value.trim().toLowerCase();

        await trackBooking(

            requestId,

            trackingCode

        );

    }

);


// ============================================
// REFRESH BOOKING
// ============================================

$("refreshBookingBtn")?.addEventListener(

    "click",

    async () => {

        if (!currentCredentials) return;

        await trackBooking(

            currentCredentials.requestId,

            currentCredentials.trackingCode

        );

    }

);


// ============================================
// TRACK ANOTHER BOOKING
// ============================================

function resetTracking() {

    currentCredentials = null;

    $("trackingForm")?.reset();

    clearMessage();

    clearBookingResult();

}


$("trackAnotherBtn")?.addEventListener(

    "click",

    () => {

        if (isLoading) return;

        resetTracking();

        $("requestId")?.focus();

        window.scrollTo({

            top: 0,

            behavior: "smooth"

        });

    }

);


// ============================================
// CLEAR SENSITIVE DATA ON PAGE EXIT
// ============================================

window.addEventListener(

    "pagehide",

    () => {

        resetTracking();

    }

);


// ============================================
// INITIALIZE APPLICATION
// ============================================

function initialize() {

    setText(

        "currentYear",

        new Date().getFullYear()

    );

    clearMessage();

    clearBookingResult();

    setLoading(false);

    updateWhatsApp();

}


initialize();


// ============================================
// END OF FILE
// ============================================
