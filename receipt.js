// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// PROFESSIONAL BOOKING RECEIPT ENGINE
// VERSION 1.0.0
// PHASE 11 - STEP 11.9C
// FILE: receipt.js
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
// FARM CONFIGURATION
// ========================================

const FARM = Object.freeze({

    name: "Sirohi Goat Farm & Breeding Setup",

    shortName: "Sirohi Goat Farm",

    owner: "Er. P. K. Toshik",

    address: "Bhanwata, Ajmer, Rajasthan, India",

    phone: "+91 86195 35133",

    whatsapp: "918619535133",

    website: "https://sirohigoats.com/",

    tagline: "शुद्ध सिरोही • भरोसेमंद ब्रीडिंग",

    receiptPrefix: "SGF",

    logoURL: "./farm-logo.png",

    showGoatImage: false,

    timezone: "Asia/Kolkata"

});


// ========================================
// APPLICATION CONFIGURATION
// ========================================

const CONFIG = Object.freeze({

    version: "1.0.0",

    connectionTimeout: 20000,

    maxReconnectAttempts: 3,

    reconnectDelay: 5000

});


// ========================================
// BOOKING STATUS
// ========================================

const BOOKING_STATUS = Object.freeze({

    PENDING: "Pending",

    CONFIRMED: "Confirmed",

    COMPLETED: "Completed",

    CANCELLED: "Cancelled"

});


// ========================================
// PAYMENT STATUS
// ========================================

const PAYMENT_STATUS = Object.freeze({

    PAID: "Paid",

    PARTIAL: "Partially Paid",

    UNPAID: "Unpaid"

});


// ========================================
// GLOBAL VARIABLES
// ========================================

const $ = id => document.getElementById(id);

let bookings = [];

let unsubscribeBookings = null;

let bookingsLoaded = false;

let currentReceipt = null;

let selectedBookingId = "";

let connectionTimer = null;

let reconnectTimer = null;

let reconnectAttempts = 0;

let sessionVersion = 0;

let receiptGeneration = 0;


// ========================================
// CURRENCY FORMATTER
// ========================================

const currencyFormatter = new Intl.NumberFormat(

    "en-IN",

    {

        style: "currency",

        currency: "INR",

        minimumFractionDigits: 2,

        maximumFractionDigits: 2

    }

);


// ========================================
// SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function requireAdmin() {

    if (!isAdmin()) {

        throw new Error(

            "Unauthorized receipt access."

        );

    }

}

function validSession(version) {

    return isAdmin()

        && version === sessionVersion;

}

function requireReceipt(share = false) {

    requireAdmin();

    if (

        !navigator.onLine

        || !bookingsLoaded

        || !currentReceipt

        || currentReceipt.booking.id !== selectedBookingId

        || $("receiptDocument")?.hidden

    ) {

        throw new Error(

            "Load a live booking receipt first."

        );

    }

    if (

        share

        && currentReceipt.blockSharing

    ) {

        throw new Error(

            "Review the payment record before printing or sharing this receipt."

        );

    }

    return currentReceipt;

}


// ========================================
// DOCUMENT ID VALIDATION
// ========================================

function validDocumentId(value) {

    return typeof value === "string"

        && value.length > 0

        && value.length <= 1500

        && !value.includes("/")

        && value !== "."

        && value !== "..";

}


// ========================================
// DOM HELPERS
// ========================================

function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent = String(

            value ?? "—"

        );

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

function on(id, event, handler) {

    $(id)?.addEventListener(

        event,

        handler

    );

}


// ========================================
// GLOBAL MESSAGE
// ========================================

function showMessage(message, type = "success") {

    const element = $("receiptMessage");

    if (!element) return;

    element.textContent = message;

    element.className =

        `receipt-message no-print ${type}`;

}


// ========================================
// CONNECTION STATUS
// ========================================

function setConnectionStatus(message, type = "") {

    const element = $("receiptConnectionStatus");

    if (!element) return;

    element.textContent = message;

    element.className =

        `connection-status ${type}`;

}


// ========================================
// SAFE DISPLAY VALUE
// ========================================

function displayValue(value, fallback = "Not Recorded") {

    const text = String(value ?? "").trim();

    return text || fallback;

}


// ========================================
// FINANCIAL VALIDATION
// ========================================

function validAmount(value) {

    return typeof value === "number"

        && Number.isFinite(value)

        && value >= 0

        && Number.isSafeInteger(

            Math.round(value * 100)

        )

        && Math.abs(

            value * 100

            - Math.round(value * 100)

        ) < 0.000001;

}

function toPaise(value) {

    return validAmount(value)

        ? Math.round(value * 100)

        : null;

}

function toRupees(value) {

    return value === null

        ? null

        : value / 100;

}

function money(value) {

    return Number.isFinite(value)

        ? currencyFormatter.format(value)

        : "Unavailable";

}

function moneyPaise(value) {

    return money(toRupees(value));

}

function safeAdd(first, second) {

    const result = first + second;

    if (!Number.isSafeInteger(result)) {

        throw new Error(

            "Financial amount exceeds safe calculation limits."

        );

    }

    return result;

}


// ========================================
// BOOKING AMOUNT CALCULATION
// ========================================

function calculateBookingAmounts(booking) {

    const price = toPaise(

        booking.goatPrice

    );

    const advance = toPaise(

        booking.advanceAmount ?? 0

    );

    const received = toPaise(

        booking.totalReceived

        ?? booking.advanceAmount

        ?? 0

    );

    if (

        price === null

        || advance === null

        || received === null

        || advance > received

        || received > price

    ) {

        throw new Error(

            "This booking contains invalid financial amounts. Review the booking record."

        );

    }

    const additional = received - advance;

    const balance = price - received;

    const paymentStatus =

        balance === 0

            ? PAYMENT_STATUS.PAID

            : received > 0

                ? PAYMENT_STATUS.PARTIAL

                : PAYMENT_STATUS.UNPAID;

    return {

        price,

        advance,

        additional,

        received,

        balance,

        paymentStatus,

        legacyPayment:

            booking.totalReceived == null

            && booking.advanceAmount != null,

        missingPaymentTotal:

            booking.totalReceived == null

            && booking.advanceAmount == null,

        storedBalanceMismatch:

            booking.balanceAmount != null

            && toPaise(booking.balanceAmount) !== balance,

        storedStatusMismatch:

            booking.paymentStatus != null

            && booking.paymentStatus !== paymentStatus

    };

}


// ========================================
// DATE HELPERS
// ========================================

function parseDate(value) {

    try {

        if (!value) return null;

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

            return null;

        }

        return Number.isFinite(date.getTime())

            ? date

            : null;

    } catch {

        return null;

    }

}

function timestampValue(value) {

    return parseDate(value)?.getTime() || 0;

}

function formatDate(value) {

    const date = parseDate(value);

    if (!date) return "Not Recorded";

    return date.toLocaleString(

        "en-IN",

        {

            timeZone: FARM.timezone,

            dateStyle: "medium"

        }

    );

}

function formatDateTime(value) {

    const date = parseDate(value);

    if (!date) return "Not Recorded";

    return date.toLocaleString(

        "en-IN",

        {

            timeZone: FARM.timezone,

            dateStyle: "medium",

            timeStyle: "short"

        }

    );

}


// ========================================
// MOBILE NUMBER NORMALIZATION
// ========================================

function normalizeMobile(value) {

    let number = String(value ?? "")

        .replace(/\D/g, "");

    if (

        number.length === 12

        && number.startsWith("91")

    ) {

        number = number.slice(2);

    }

    if (

        number.length === 11

        && number.startsWith("0")

    ) {

        number = number.slice(1);

    }

    return /^[6-9]\d{9}$/.test(number)

        ? number

        : "";

}

function formatMobile(value) {

    const mobile = normalizeMobile(value);

    return mobile

        ? "+91 " + mobile

        : displayValue(value);

}


// ========================================
// INDIAN NUMBER TO WORDS
// ========================================

const SMALL_NUMBERS = [

    "Zero",

    "One",

    "Two",

    "Three",

    "Four",

    "Five",

    "Six",

    "Seven",

    "Eight",

    "Nine",

    "Ten",

    "Eleven",

    "Twelve",

    "Thirteen",

    "Fourteen",

    "Fifteen",

    "Sixteen",

    "Seventeen",

    "Eighteen",

    "Nineteen"

];

const TENS = [

    "",

    "",

    "Twenty",

    "Thirty",

    "Forty",

    "Fifty",

    "Sixty",

    "Seventy",

    "Eighty",

    "Ninety"

];


// ========================================
// NUMBERS BELOW ONE HUNDRED
// ========================================

function belowHundred(number) {

    if (number < 20) {

        return SMALL_NUMBERS[number];

    }

    const tens = Math.floor(number / 10);

    const units = number % 10;

    return TENS[tens]

        + (

            units

                ? " " + SMALL_NUMBERS[units]

                : ""

        );

}


// ========================================
// NUMBERS BELOW ONE THOUSAND
// ========================================

function belowThousand(number) {

    if (number < 100) {

        return belowHundred(number);

    }

    const hundreds = Math.floor(number / 100);

    const remainder = number % 100;

    return SMALL_NUMBERS[hundreds]

        + " Hundred"

        + (

            remainder

                ? " " + belowHundred(remainder)

                : ""

        );

}


// ========================================
// INDIAN NUMBERING SYSTEM
// ========================================

function numberToIndianWords(number) {

    if (

        !Number.isSafeInteger(number)

        || number < 0

    ) {

        return "Unavailable";

    }

    if (number === 0) {

        return "Zero";

    }

    const parts = [];

    let remaining = number;

    const units = [

        [10000000, "Crore"],

        [100000, "Lakh"],

        [1000, "Thousand"]

    ];

    for (const [divisor, label] of units) {

        if (remaining >= divisor) {

            const amount = Math.floor(

                remaining / divisor

            );

            parts.push(

                numberToIndianWords(amount)

                + " "

                + label

            );

            remaining %= divisor;

        }

    }

    if (remaining > 0) {

        parts.push(

            belowThousand(remaining)

        );

    }

    return parts.join(" ");

}


// ========================================
// CURRENCY AMOUNT TO WORDS
// ========================================

function amountToWords(paise) {

    if (

        !Number.isSafeInteger(paise)

        || paise < 0

    ) {

        return "Unavailable";

    }

    const rupees = Math.floor(paise / 100);

    const remainingPaise = paise % 100;

    let words =

        numberToIndianWords(rupees)

        + (

            rupees === 1

                ? " Rupee"

                : " Rupees"

        );

    if (remainingPaise > 0) {

        words +=

            " and "

            + belowHundred(remainingPaise)

            + (

                remainingPaise === 1

                    ? " Paisa"

                    : " Paise"

            );

    }

    return words + " Only";

}


// ========================================
// PAYMENT HISTORY ANALYSIS
// ========================================

function analyzePaymentHistory(booking, amounts) {

    const entries = Array.isArray(booking.payments)

        ? booking.payments

        : [];

    const records = [];

    let historyTotal = 0;

    let invalidEntries = 0;

    let undatedEntries = 0;

    for (const payment of entries) {

        const amount = toPaise(payment?.amount);

        if (amount === null) {

            invalidEntries++;

            continue;

        }

        const date = parseDate(payment?.date);

        if (!date) {

            undatedEntries++;

        }

        historyTotal = safeAdd(

            historyTotal,

            amount

        );

        records.push({

            amount,

            type: displayValue(

                payment.type,

                "Recorded Payment"

            ),

            date

        });

    }

    records.sort((first, second) => {

        const firstDate =

            first.date?.getTime()

            ?? Number.MAX_SAFE_INTEGER;

        const secondDate =

            second.date?.getTime()

            ?? Number.MAX_SAFE_INTEGER;

        return firstDate - secondDate;

    });

    return {

        records,

        historyTotal,

        invalidEntries,

        undatedEntries,

        unitemizedAmount: Math.max(

            0,

            amounts.received - historyTotal

        ),

        inconsistent:

            historyTotal > amounts.received

            || invalidEntries > 0

    };

}


// ========================================
// RECEIPT WARNINGS
// ========================================

function buildWarnings(booking, amounts, history) {

    const warnings = [];

    let blockSharing = false;

    if (

        !Object.values(BOOKING_STATUS)

            .includes(booking.status)

    ) {

        warnings.push(

            "Booking status is invalid or unavailable."

        );

        blockSharing = true;

    }

    if (amounts.missingPaymentTotal) {

        warnings.push(

            "No recorded payment total or advance amount is available. A zero balance of receipts cannot be independently confirmed."

        );

        blockSharing = true;

    }

    if (amounts.legacyPayment) {

        warnings.push(

            "This is a legacy booking. The recorded advance amount is being used as the total received because no separate payment total exists."

        );

    }

    if (!parseDate(booking.createdAt)) {

        warnings.push(

            "The original booking date is not recorded."

        );

    }

    if (

        booking.status === BOOKING_STATUS.COMPLETED

        && !parseDate(booking.completedAt)

    ) {

        warnings.push(

            "The sale completion date is not recorded."

        );

    }

    if (

        booking.status === BOOKING_STATUS.CANCELLED

        && !parseDate(booking.cancelledAt)

    ) {

        warnings.push(

            "The cancellation date is not recorded."

        );

    }

    if (amounts.storedBalanceMismatch) {

        warnings.push(

            "The stored outstanding balance differs from the recalculated balance. Review the booking record."

        );

        blockSharing = true;

    }

    if (amounts.storedStatusMismatch) {

        warnings.push(

            "The stored payment status differs from the calculated payment status."

        );

        blockSharing = true;

    }

    if (

        booking.status === BOOKING_STATUS.COMPLETED

        && amounts.balance > 0

    ) {

        warnings.push(

            "This booking is marked completed but contains an unpaid balance."

        );

        blockSharing = true;

    }

    if (history.invalidEntries > 0) {

        warnings.push(

            `${history.invalidEntries} payment entries contain invalid amounts.`

        );

        blockSharing = true;

    }

    if (history.historyTotal > amounts.received) {

        warnings.push(

            "The itemized payment history exceeds the recorded total received."

        );

        blockSharing = true;

    }

    if (history.undatedEntries > 0) {

        warnings.push(

            `${history.undatedEntries} payment entries have no reliable payment date.`

        );

    }

    if (history.unitemizedAmount > 0) {

        warnings.push(

            `${moneyPaise(history.unitemizedAmount)} of recorded payments is not supported by itemized payment history.`

        );

    }

    return {

        warnings,

        blockSharing

    };

}


// ========================================
// RECEIPT REFERENCE
// ========================================

function buildReceiptReference(bookingId) {

    if (!validDocumentId(bookingId)) {

        throw new Error("Invalid booking ID.");

    }

    // Full booking ID preserves reference uniqueness.
    // This is a booking statement reference,
    // not a statutory invoice number.

    return `${FARM.receiptPrefix}-${bookingId}`;

}


// ========================================
// BUILD RECEIPT DATA
// ========================================

function buildReceipt(booking) {

    const amounts = calculateBookingAmounts(

        booking

    );

    const history = analyzePaymentHistory(

        booking,

        amounts

    );

    const quality = buildWarnings(

        booking,

        amounts,

        history

    );

    return {

        booking,

        amounts,

        history,

        warnings: quality.warnings,

        blockSharing: quality.blockSharing,

        reference: buildReceiptReference(

            booking.id

        ),

        generatedAt: new Date(),

        cancelled:

            booking.status === BOOKING_STATUS.CANCELLED

    };

}


// ========================================
// STATUS BADGE
// ========================================

function renderBadge(id, label, status) {

    const element = $(id);

    if (!element) return;

    const classes = {

        Pending: "pending",

        Confirmed: "confirmed",

        Completed: "completed",

        Cancelled: "cancelled",

        Paid: "paid",

        "Partially Paid": "partially-paid",

        Unpaid: "unpaid"

    };

    element.className =

        "status-badge "

        + (classes[status] || "error");

    element.textContent =

        label

        + ": "

        + displayValue(status);

}


// ========================================
// FARM LOGO
// ========================================

function renderFarmLogo() {

    const logo = $("receiptFarmLogo");

    if (!logo) return;

    setHidden("receiptFarmLogo", true);

    setHidden("receiptLogoFallback", false);

    logo.removeAttribute("src");

    if (!FARM.logoURL) return;

    try {

        const url = new URL(

            FARM.logoURL,

            window.location.href

        );

        if (

            url.origin !== window.location.origin

            || url.protocol !== "https:"

        ) {

            return;

        }

        logo.onload = () => {

            setHidden("receiptFarmLogo", false);

            setHidden("receiptLogoFallback", true);

        };

        logo.onerror = () => {

            setHidden("receiptFarmLogo", true);

            setHidden("receiptLogoFallback", false);

        };

        logo.src = url.href;

    } catch {

        setHidden("receiptFarmLogo", true);

    }

}


// ========================================
// RECEIPT ACTION BUTTONS
// ========================================

function updateReceiptActions() {

    const ready =

        isAdmin()

        && navigator.onLine

        && bookingsLoaded

        && currentReceipt !== null

        && currentReceipt.booking.id === selectedBookingId

        && !$("receiptDocument")?.hidden

        && !currentReceipt.blockSharing;

    setDisabled(

        "printReceiptBtn",

        !ready

    );

    setDisabled(

        "saveReceiptPdfBtn",

        !ready

    );

    setDisabled(

        "copyReceiptBtn",

        !ready

    );

    const mobile = currentReceipt

        ? normalizeMobile(

            currentReceipt.booking.customerWhatsApp

        ) || normalizeMobile(

            currentReceipt.booking.customerPhone

        )

        : "";

    setDisabled(

        "whatsappReceiptBtn",

        !ready || !mobile

    );

}


// ========================================
// BOOKING SELECTION CONTROLS
// ========================================

function updateSelectionControls() {

    const ready =

        isAdmin()

        && bookingsLoaded

        && navigator.onLine;

    setDisabled(

        "receiptBookingSelect",

        !ready || !bookings.length

    );

    setDisabled(

        "loadReceiptBtn",

        !ready

        || !validDocumentId(

            $("receiptBookingSelect")?.value

        )

    );

}


// ========================================
// RENDER PAYMENT HISTORY
// ========================================

function renderPaymentHistory(receipt) {

    const body = $("receiptPaymentHistory");

    if (!body) return;

    body.replaceChildren();

    const entries = receipt.history.records;

    if (!entries.length) {

        const row = body.insertRow();

        const cell = row.insertCell();

        cell.colSpan = 4;

        cell.textContent =

            "No itemized payment history recorded.";

    } else {

        entries.forEach((payment, index) => {

            const row = body.insertRow();

            const values = [

                index + 1,

                formatDateTime(payment.date),

                payment.type,

                moneyPaise(payment.amount)

            ];

            for (const value of values) {

                const cell = row.insertCell();

                cell.textContent = String(value);

            }

        });

    }

    setText(

        "receiptHistoryTotal",

        moneyPaise(receipt.history.historyTotal)

    );

}


// ========================================
// RENDER RECEIPT WARNINGS
// ========================================

function renderWarnings(receipt) {

    const container = $("receiptWarningText");

    if (container) {

        container.replaceChildren();

        for (const warning of receipt.warnings) {

            const paragraph =

                document.createElement("p");

            paragraph.textContent = warning;

            container.appendChild(paragraph);

        }

        if (receipt.blockSharing) {

            const paragraph =

                document.createElement("p");

            const strong =

                document.createElement("strong");

            strong.textContent =

                "Printing and sharing are disabled until the financial record is reviewed.";

            paragraph.appendChild(strong);

            container.appendChild(paragraph);

        }

    }

    setHidden(

        "receiptWarningPanel",

        !receipt.warnings.length

    );

}


// ========================================
// RENDER PAYMENT SUMMARY
// ========================================

function renderPaymentSummary(receipt) {

    const { amounts } = receipt;

    setText(

        "receiptGoatPrice",

        moneyPaise(amounts.price)

    );

    setText(

        "receiptTotalAmount",

        moneyPaise(amounts.price)

    );

    setText(

        "receiptAdvanceAmount",

        moneyPaise(amounts.advance)

    );

    setText(

        "receiptAdditionalAmount",

        moneyPaise(amounts.additional)

    );

    setText(

        "receiptTotalReceived",

        moneyPaise(amounts.received)

    );

    setText(

        "receiptAmountWords",

        amountToWords(amounts.received)

    );

    const balanceRow = $("receiptBalanceRow");

    if (balanceRow) {

        balanceRow.className =

            "payment-row balance-row";

    }

    if (receipt.cancelled) {

        setText(

            "receiptBalanceLabel",

            "Outstanding Balance"

        );

        setText(

            "receiptBalanceAmount",

            "Not Applicable"

        );

        balanceRow?.classList.add(

            "cancelled"

        );

    } else {

        setText(

            "receiptBalanceLabel",

            "Outstanding Balance"

        );

        setText(

            "receiptBalanceAmount",

            moneyPaise(amounts.balance)

        );

        if (amounts.balance === 0) {

            balanceRow?.classList.add("paid");

        }

    }

    setHidden(

        "receiptCancellationPanel",

        !receipt.cancelled

    );

}


// ========================================
// RENDER CUSTOMER INFORMATION
// ========================================

function renderCustomerInformation(booking) {

    setText(

        "receiptCustomerName",

        displayValue(booking.customerName)

    );

    setText(

        "receiptCustomerPhone",

        formatMobile(booking.customerPhone)

    );

    setText(

        "receiptCustomerWhatsApp",

        formatMobile(

            booking.customerWhatsApp

            || booking.customerPhone

        )

    );

    setText(

        "receiptCustomerLocation",

        displayValue(booking.customerLocation)

    );

    setText(

        "receiptTransportMethod",

        displayValue(booking.transportMethod)

    );

}


// ========================================
// RENDER GOAT INFORMATION
// ========================================

function renderGoatInformation(booking) {

    setText(

        "receiptGoatName",

        displayValue(booking.goatName)

    );

    setText(

        "receiptGoatId",

        displayValue(booking.goatId)

    );

    // Booking records do not currently guarantee
    // a historical goat photo.
    // Avoid showing a potentially incorrect
    // current inventory image on a receipt.

    setHidden(

        "receiptGoatImagePanel",

        true

    );

    $("receiptGoatImage")?.removeAttribute(

        "src"

    );

}


// ========================================
// RENDER BOOKING REFERENCES
// ========================================

function renderReferences(receipt) {

    const { booking } = receipt;

    setText(

        "receiptNumber",

        receipt.reference

    );

    setText(

        "receiptGeneratedAt",

        formatDateTime(receipt.generatedAt)

    );

    setText(

        "receiptBookingId",

        booking.id

    );

    setText(

        "receiptBookingDate",

        formatDateTime(booking.createdAt)

    );

    setText(

        "receiptBookingSource",

        displayValue(booking.source)

    );

    let lifecycleDate = "Not Applicable";

    if (

        booking.status === BOOKING_STATUS.COMPLETED

    ) {

        lifecycleDate = formatDateTime(

            booking.completedAt

        );

    }

    if (

        booking.status === BOOKING_STATUS.CANCELLED

    ) {

        lifecycleDate = formatDateTime(

            booking.cancelledAt

        );

    }

    setText(

        "receiptLifecycleDate",

        lifecycleDate

    );

}


// ========================================
// MAIN RECEIPT RENDERER
// ========================================

function renderReceipt(booking) {

    requireAdmin();

    if (!bookingsLoaded || !navigator.onLine) {

        throw new Error(

            "A live database connection is required."

        );

    }

    currentReceipt = null;

    setHidden("receiptDocument", true);

    updateReceiptActions();

    const receipt = buildReceipt(booking);

    selectedBookingId = booking.id;

    currentReceipt = receipt;

    renderReferences(receipt);

    renderBadge(

        "receiptBookingStatus",

        "Booking Status",

        booking.status

    );

    if (receipt.cancelled) {

        renderBadge(

            "receiptPaymentStatus",

            "Recorded Payment Status",

            receipt.amounts.paymentStatus

        );

    } else {

        renderBadge(

            "receiptPaymentStatus",

            "Payment Status",

            receipt.amounts.paymentStatus

        );

    }

    renderCustomerInformation(booking);

    renderGoatInformation(booking);

    renderPaymentSummary(receipt);

    renderPaymentHistory(receipt);

    renderWarnings(receipt);

    setHidden("receiptLoading", true);

    setHidden("receiptError", true);

    setHidden("receiptEmpty", true);

    setHidden("receiptDocument", false);

    setHidden("receiptActions", false);

    updateReceiptActions();

    if (receipt.blockSharing) {

        showMessage(

            "Receipt loaded with financial inconsistencies. Review the warnings.",

            "warning"

        );

    } else {

        showMessage(

            "Booking receipt generated successfully."

        );

    }

}


// ========================================
// CLEAR PRIVATE RECEIPT DATA
// ========================================

function clearReceiptDocument() {

    receiptGeneration++;

    currentReceipt = null;

    const ids = [

        "receiptNumber",

        "receiptGeneratedAt",

        "receiptBookingId",

        "receiptBookingDate",

        "receiptBookingSource",

        "receiptLifecycleDate",

        "receiptCustomerName",

        "receiptCustomerPhone",

        "receiptCustomerWhatsApp",

        "receiptTransportMethod",

        "receiptCustomerLocation",

        "receiptGoatName",

        "receiptGoatId",

        "receiptGoatPrice",

        "receiptTotalAmount",

        "receiptAdvanceAmount",

        "receiptAdditionalAmount",

        "receiptTotalReceived",

        "receiptBalanceAmount",

        "receiptAmountWords",

        "receiptHistoryTotal"

    ];

    for (const id of ids) {

        setText(id, "—");

    }

    setText(

        "receiptBookingStatus",

        "Booking Status: —"

    );

    setText(

        "receiptPaymentStatus",

        "Payment Status: —"

    );

    $("receiptPaymentHistory")?.replaceChildren();

    $("receiptWarningText")?.replaceChildren();

    $("receiptGoatImage")?.removeAttribute("src");

    setHidden("receiptGoatImagePanel", true);

    setHidden("receiptWarningPanel", true);

    setHidden("receiptCancellationPanel", true);

    setHidden("receiptDocument", true);

    setHidden("receiptActions", true);

    updateReceiptActions();

}


// ========================================
// FILTER BOOKINGS
// ========================================

function getFilteredBookings() {

    const search = String(

        $("receiptBookingSearch")?.value || ""

    ).trim().toLowerCase();

    return bookings.filter(booking => {

        if (!search) return true;

        const searchable = [

            booking.id,

            booking.customerName,

            booking.customerPhone,

            booking.customerWhatsApp,

            booking.customerLocation,

            booking.goatName,

            booking.status,

            booking.source

        ].join(" ").toLowerCase();

        return searchable.includes(search);

    });

}


// ========================================
// RENDER BOOKING DROPDOWN
// ========================================

function renderBookingOptions(preferredId = "") {

    const select = $("receiptBookingSelect");

    if (!select) return;

    const previous =

        preferredId

        || select.value

        || selectedBookingId;

    const filtered = getFilteredBookings();

    select.replaceChildren();

    const placeholder =

        document.createElement("option");

    placeholder.value = "";

    placeholder.textContent =

        filtered.length

            ? "Choose a booking..."

            : "No matching bookings";

    select.appendChild(placeholder);

    for (const booking of filtered) {

        const option =

            document.createElement("option");

        option.value = booking.id;

        const name = displayValue(

            booking.customerName,

            "Unknown Customer"

        );

        const goat = displayValue(

            booking.goatName,

            "Goat"

        );

        const price = validAmount(

            booking.goatPrice

        )

            ? money(booking.goatPrice)

            : "Review Price";

        option.textContent =

            `${name} | ${goat} | ${price} | ${displayValue(booking.status)}`;

        select.appendChild(option);

    }

    if (

        filtered.some(

            booking => booking.id === previous

        )

    ) {

        select.value = previous;

    }

    updateSelectionControls();

}


// ========================================
// DIRECT BOOKING RECEIPT LINK
// ========================================

function getRequestedBookingId() {

    try {

        const params = new URLSearchParams(

            window.location.hash.slice(1)

        );

        const id = params.get("bookingId");

        return validDocumentId(id)

            ? id

            : "";

    } catch {

        return "";

    }

}


// ========================================
// UPDATE RECEIPT URL
// ========================================

function updateReceiptURL(id) {

    if (!validDocumentId(id)) return;

    try {

        const params = new URLSearchParams();

        params.set(

            "bookingId",

            id

        );

        window.history.replaceState(

            null,

            "",

            window.location.pathname

            + window.location.search

            + "#"

            + params.toString()

        );

    } catch {

        // Receipt remains available
        // if browser history modification fails.

    }

}


// ========================================
// LOAD SELECTED RECEIPT
// ========================================

function loadSelectedReceipt(id = "") {

    try {

        requireAdmin();

        if (

            !bookingsLoaded

            || !navigator.onLine

        ) {

            throw new Error(

                "Live booking data is not available."

            );

        }

        const bookingId =

            id

            || $("receiptBookingSelect")?.value;

        if (!validDocumentId(bookingId)) {

            throw new Error(

                "Select a valid booking."

            );

        }

        const booking = bookings.find(

            item => item.id === bookingId

        );

        if (!booking) {

            throw new Error(

                "The selected booking was not found."

            );

        }

        clearReceiptDocument();

        selectedBookingId = bookingId;

        renderReceipt(booking);

        updateReceiptURL(bookingId);

    } catch (error) {

        clearReceiptDocument();

        setHidden("receiptEmpty", false);

        showMessage(

            error.message,

            "error"

        );

    }

}


// ========================================
// STOP FIREBASE LISTENER
// ========================================

function stopBookingListener() {

    sessionVersion++;

    if (unsubscribeBookings) {

        unsubscribeBookings();

        unsubscribeBookings = null;

    }

    clearTimeout(connectionTimer);

    clearTimeout(reconnectTimer);

    connectionTimer = null;

    reconnectTimer = null;

    bookingsLoaded = false;

    updateSelectionControls();

    updateReceiptActions();

}


// ========================================
// CONNECTION ERROR
// ========================================

function showConnectionError(

    message,

    retry = false

) {

    stopBookingListener();

    clearReceiptDocument();

    bookings = [];

    renderBookingOptions();

    setConnectionStatus(

        "Connection Failed",

        "error"

    );

    setHidden("receiptLoading", true);

    setHidden("receiptEmpty", true);

    setHidden("receiptError", false);

    setText(

        "receiptErrorMessage",

        message

    );

    setDisabled(

        "refreshReceiptBtn",

        false

    );

    if (

        retry

        && isAdmin()

        && navigator.onLine

        && reconnectAttempts < CONFIG.maxReconnectAttempts

    ) {

        reconnectAttempts++;

        const version = sessionVersion;

        reconnectTimer = setTimeout(() => {

            if (validSession(version)) {

                startBookingListener(false);

            }

        }, CONFIG.reconnectDelay * reconnectAttempts);

    }

}


// ========================================
// WAIT FOR AUTHORITATIVE SERVER RECORDS
// ========================================

function waitForServer(version) {

    bookingsLoaded = false;

    bookings = [];

    clearReceiptDocument();

    renderBookingOptions();

    setConnectionStatus(

        "Waiting for Server",

        "loading"

    );

    setHidden("receiptLoading", false);

    setHidden("receiptEmpty", true);

    setHidden("receiptError", true);

    setDisabled(

        "refreshReceiptBtn",

        false

    );

    if (connectionTimer) return;

    connectionTimer = setTimeout(() => {

        connectionTimer = null;

        if (

            validSession(version)

            && !bookingsLoaded

        ) {

            showConnectionError(

                "Live booking records are unavailable. Check your internet connection.",

                true

            );

        }

    }, CONFIG.connectionTimeout);

}


// ========================================
// START FIREBASE BOOKING LISTENER
// ========================================

function startBookingListener(manual = true) {

    if (!isAdmin()) return;

    if (manual) {

        reconnectAttempts = 0;

    }

    stopBookingListener();

    clearReceiptDocument();

    bookings = [];

    renderBookingOptions();

    const version = sessionVersion;

    showMessage("");

    setHidden("receiptLoading", false);

    setHidden("receiptError", true);

    setHidden("receiptEmpty", true);

    setDisabled("refreshReceiptBtn", true);

    setConnectionStatus(

        "Connecting...",

        "loading"

    );

    if (!navigator.onLine) {

        showConnectionError(

            "Internet connection unavailable."

        );

        return;

    }

    try {

        unsubscribeBookings = onSnapshot(

            collection(

                db,

                COLLECTIONS.BOOKINGS

            ),

            {

                includeMetadataChanges: true

            },

            snapshot => {

                if (!validSession(version)) return;

                if (

                    snapshot.metadata.fromCache

                    || snapshot.metadata.hasPendingWrites

                ) {

                    waitForServer(version);

                    return;

                }

                bookings = snapshot.docs.map(item => ({

                    ...item.data(),

                    id: item.id

                }));

                bookings.sort((first, second) =>

                    timestampValue(second.createdAt)

                    - timestampValue(first.createdAt)

                );

                bookingsLoaded = true;

                reconnectAttempts = 0;

                clearTimeout(connectionTimer);

                connectionTimer = null;

                setConnectionStatus(

                    "Connected",

                    "connected"

                );

                setHidden("receiptLoading", true);

                setHidden("receiptError", true);

                setDisabled(

                    "refreshReceiptBtn",

                    false

                );

                const preferredId =

                    selectedBookingId

                    || getRequestedBookingId();

                renderBookingOptions(preferredId);

                if (preferredId) {

                    const booking = bookings.find(

                        item => item.id === preferredId

                    );

                    if (booking) {

                        try {

                            renderReceipt(booking);

                        } catch (error) {

                            clearReceiptDocument();

                            setHidden(

                                "receiptEmpty",

                                false

                            );

                            showMessage(

                                error.message,

                                "error"

                            );

                        }

                    } else {

                        clearReceiptDocument();

                        selectedBookingId = "";

                        setHidden(

                            "receiptEmpty",

                            false

                        );

                        showMessage(

                            "The requested booking is unavailable.",

                            "warning"

                        );

                    }

                } else {

                    setHidden(

                        "receiptEmpty",

                        false

                    );

                    if (!bookings.length) {

                        showMessage(

                            "No booking records are available.",

                            "warning"

                        );

                    }

                }

                updateSelectionControls();

                updateReceiptActions();

            },

            error => {

                if (!validSession(version)) return;

                const code = error.code || "unknown";

                const retry = [

                    "unavailable",

                    "deadline-exceeded",

                    "aborted",

                    "internal"

                ].includes(code);

                console.error(

                    "Receipt listener failed:",

                    code

                );

                showConnectionError(

                    "Unable to load booking records: " + code,

                    retry

                );

            }

        );

        waitForServer(version);

    } catch {

        showConnectionError(

            "Unable to initialize the receipt system."

        );

    }

}


// ========================================
// BUILD CUSTOMER PAYMENT SUMMARY
// ========================================

function buildReceiptSummary(receipt) {

    const { booking, amounts } = receipt;

    const lines = [

        FARM.name,

        "BOOKING & PAYMENT STATEMENT",

        "",

        `Receipt Reference: ${receipt.reference}`,

        `Generated On: ${formatDateTime(receipt.generatedAt)}`,

        `Booking ID: ${booking.id}`,

        `Booking Date: ${formatDate(booking.createdAt)}`,

        "",

        `Customer: ${displayValue(booking.customerName)}`,

        `Goat: ${displayValue(booking.goatName)}`,

        `Booking Status: ${displayValue(booking.status)}`,

        `Recorded Payment Status: ${amounts.paymentStatus}`,

        "",

        `Booking Amount: ${moneyPaise(amounts.price)}`,

        `Advance Payment: ${moneyPaise(amounts.advance)}`,

        `Additional Payments: ${moneyPaise(amounts.additional)}`,

        `Total Recorded Payments: ${moneyPaise(amounts.received)}`,

        `Outstanding Balance: ${receipt.cancelled ? "Not Applicable" : moneyPaise(amounts.balance)}`,

        "",

        `Amount in Words: ${amountToWords(amounts.received)}`

    ];

    if (receipt.cancelled) {

        lines.push(

            "",

            "This booking has been cancelled. Recorded payments require separate refund or settlement reconciliation."

        );

    }

    if (receipt.warnings.length) {

        lines.push(

            "",

            "Record Notes:"

        );

        for (const warning of receipt.warnings) {

            lines.push("- " + warning);

        }

    }

    lines.push(

        "",

        "Payments are subject to verification against actual payment records.",

        "This is a booking statement, not a GST tax invoice.",

        "",

        FARM.owner,

        FARM.address,

        `Contact: ${FARM.phone}`,

        FARM.website,

        "",

        FARM.tagline

    );

    return lines.join("\n");

}


// ========================================
// PRINT RECEIPT
// ========================================

function printReceipt() {

    try {

        const receipt = requireReceipt(true);

        const booking = receipt.booking;

        if (receipt.warnings.length) {

            const confirmed = confirm(

                "This receipt contains historical record warnings. Continue printing the booking statement?"

            );

            if (!confirmed) return;

        }

        requireReceipt(true);

        document.title =

            `Booking Receipt - ${booking.id}`;

        window.print();

    } catch (error) {

        showMessage(

            error.message,

            "error"

        );

    }

}


// ========================================
// SAVE RECEIPT AS PDF
// ========================================

function saveReceiptPDF() {

    // Browser-native print facility.
    // Choose Save as PDF or the iPad
    // print preview sharing option.

    printReceipt();

}


// ========================================
// SHARE RECEIPT ON WHATSAPP
// ========================================

function shareReceiptOnWhatsApp() {

    try {

        const receipt = requireReceipt(true);

        const { booking } = receipt;

        const mobile = normalizeMobile(

            booking.customerWhatsApp

        ) || normalizeMobile(

            booking.customerPhone

        );

        if (!mobile) {

            throw new Error(

                "No valid customer WhatsApp number is recorded."

            );

        }

        const confirmed = confirm(

            `Share the payment summary for ${displayValue(booking.customerName)} with +91 ${mobile}?`

        );

        if (!confirmed) return;

        requireReceipt(true);

        const message = buildReceiptSummary(

            receipt

        );

        const url =

            `https://wa.me/91${mobile}?text=${encodeURIComponent(message)}`;

        const link = document.createElement("a");

        link.href = url;

        link.target = "_blank";

        link.rel = "noopener noreferrer";

        document.body.appendChild(link);

        link.click();

        link.remove();

        showMessage(

            "WhatsApp sharing opened. Review the message before sending."

        );

    } catch (error) {

        showMessage(

            error.message,

            "error"

        );

    }

}


// ========================================
// COPY RECEIPT SUMMARY
// ========================================

async function copyReceiptSummary() {

    try {

        const receipt = requireReceipt(true);

        if (!navigator.clipboard?.writeText) {

            throw new Error(

                "Clipboard access is unavailable. Open the receipt in Safari over HTTPS."

            );

        }

        const version = sessionVersion;

        const generation = receiptGeneration;

        const summary = buildReceiptSummary(

            receipt

        );

        await navigator.clipboard.writeText(

            summary

        );

        if (

            validSession(version)

            && generation === receiptGeneration

        ) {

            showMessage(

                "Booking payment summary copied successfully."

            );

        }

    } catch (error) {

        if (isAdmin()) {

            showMessage(

                error.message

                || "Unable to copy the payment summary.",

                "error"

            );

        }

    }

}


// ========================================
// CLEAR APPLICATION DATA
// ========================================

function clearApplicationData() {

    stopBookingListener();

    clearReceiptDocument();

    bookings = [];

    selectedBookingId = "";

    reconnectAttempts = 0;

    if ($("receiptBookingSearch")) {

        $("receiptBookingSearch").value = "";

    }

    $("receiptBookingSelect")?.replaceChildren();

    setDisabled(

        "receiptBookingSelect",

        true

    );

    setDisabled("loadReceiptBtn", true);

    showMessage("");

    setConnectionStatus(

        "Disconnected",

        "disconnected"

    );

    setHidden("receiptApp", true);

    setHidden("receiptDocument", true);

    setHidden("receiptActions", true);

    document.title =

        "Booking Receipt | Sirohi Goat Farm";

}


// ========================================
// SEARCH EVENTS
// ========================================

on(

    "receiptBookingSearch",

    "input",

    () => {

        if (!isAdmin() || !bookingsLoaded) {

            return;

        }

        renderBookingOptions();

    }

);


// ========================================
// BOOKING SELECTION EVENTS
// ========================================

on(

    "receiptBookingSelect",

    "change",

    () => {

        if (!isAdmin()) return;

        const id =

            $("receiptBookingSelect")?.value || "";

        if (id !== selectedBookingId) {

            clearReceiptDocument();

            selectedBookingId = "";

            setHidden("receiptEmpty", false);

            showMessage("");

        }

        updateSelectionControls();

    }

);


// ========================================
// GENERATE RECEIPT EVENT
// ========================================

on(

    "loadReceiptBtn",

    "click",

    () => loadSelectedReceipt()

);


// ========================================
// RECEIPT ACTION EVENTS
// ========================================

on(

    "printReceiptBtn",

    "click",

    printReceipt

);

on(

    "saveReceiptPdfBtn",

    "click",

    saveReceiptPDF

);

on(

    "whatsappReceiptBtn",

    "click",

    shareReceiptOnWhatsApp

);

on(

    "copyReceiptBtn",

    "click",

    () => {

        void copyReceiptSummary();

    }

);


// ========================================
// REFRESH EVENTS
// ========================================

on(

    "refreshReceiptBtn",

    "click",

    () => startBookingListener(true)

);

on(

    "retryReceiptBtn",

    "click",

    () => startBookingListener(true)

);


// ========================================
// INTERNET CONNECTION EVENTS
// ========================================

window.addEventListener("online", () => {

    if (isAdmin()) {

        startBookingListener(true);

    }

});

window.addEventListener("offline", () => {

    if (!isAdmin()) return;

    showConnectionError(

        "Internet connection unavailable. Reconnect to access live receipts."

    );

});


// ========================================
// BOOKING LINK CHANGE
// ========================================

window.addEventListener("hashchange", () => {

    if (!isAdmin() || !bookingsLoaded) return;

    const id = getRequestedBookingId();

    if (!id) return;

    if ($("receiptBookingSearch")) {

        $("receiptBookingSearch").value = "";

    }

    renderBookingOptions(id);

    loadSelectedReceipt(id);

});


// ========================================
// PRINT SECURITY CHECK
// ========================================

window.addEventListener("beforeprint", () => {

    try {

        requireReceipt(true);

    } catch {

        setHidden(

            "receiptDocument",

            true

        );

    }

});

window.addEventListener("afterprint", () => {

    if (

        isAdmin()

        && bookingsLoaded

        && currentReceipt

    ) {

        setHidden(

            "receiptDocument",

            false

        );

        updateReceiptActions();

    }

    document.title =

        "Booking Receipt | Sirohi Goat Farm";

});


// ========================================
// BROWSER PAGE RESTORATION
// ========================================

window.addEventListener("pageshow", event => {

    if (!event.persisted) return;

    if (!isAdmin()) {

        clearApplicationData();

        setHidden("receiptAuthLoading", true);

        setHidden("receiptAccessDenied", false);

    } else {

        startBookingListener(true);

    }

});


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(

    auth,

    user => {

        clearApplicationData();

        setHidden("receiptAuthLoading", true);

        if (

            user

            && user.uid === ADMIN_UID

        ) {

            setHidden(

                "receiptAccessDenied",

                true

            );

            setHidden(

                "receiptApp",

                false

            );

            renderFarmLogo();

            selectedBookingId =

                getRequestedBookingId();

            startBookingListener(true);

        } else {

            setHidden(

                "receiptApp",

                true

            );

            setHidden(

                "receiptAccessDenied",

                false

            );

        }

    },

    error => {

        console.error(

            "Receipt authentication failed:",

            error.code || "unknown"

        );

        clearApplicationData();

        setHidden("receiptAuthLoading", true);

        setHidden("receiptAccessDenied", false);

    }

);


// ========================================
// INITIALIZATION COMPLETE
// ========================================

console.log(

    "Sirohi Goat Farm Receipt Engine v1.0.0 initialized."

);


// ========================================
// END OF RECEIPT.JS
// VERSION 1.0.0
// PHASE 11 - STEP 11.9C
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
