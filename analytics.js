// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// BUSINESS ANALYTICS ENGINE
// VERSION 1.2.0
// PHASE 11 - ADVANCED REPORT INTEGRATION
// FILE: analytics.js
// ========================================

import {
    auth,
    db,
    ADMIN_UID,
    ANALYTICS_CONFIG,
    ANALYTICS_COLLECTIONS,
    GOAT_STATUS,
    BOOKING_STATUS,
    REQUEST_STATUS,
    PAYMENT_STATUS,
    ACTIVE_BOOKING_STATUS,
    CHART_CONFIG,
    CHART_IDS,
    THEME_COLORS,
    INVENTORY_CHART_COLORS,
    PAYMENT_CHART_COLORS,
    BOOKING_CHART_COLORS,
    EXPORT_CONFIG,
    REPORT_NAMES,
    REPORT_HEADERS,
    validateAnalyticsConfig
} from "./analytics-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import {
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// INITIAL CONFIGURATION
// ========================================

validateAnalyticsConfig();

const $ = id => document.getElementById(id);

const TIMEZONE = "Asia/Kolkata";

const IST_OFFSET = 330 * 60 * 1000;

const DAY_MS = 86400000;

const CURRENCY = new Intl.NumberFormat(

    "en-IN",

    {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2
    }

);


// ========================================
// APPLICATION STATE
// ========================================

let goats = [];

let bookings = [];

let requests = [];

let listeners = [];

let charts = {};

let chartPromise = null;

let renderTimer = null;

let connectionTimer = null;

let reconnectTimer = null;

let reconnectAttempts = 0;

let sessionVersion = 0;

let currentReport = null;

let activePage = "overviewPage";

let ready = {

    goats: false,

    bookings: false,

    requests: false

};

let dateRange = {

    start: null,

    end: null,

    label: "All Time"

};


// ========================================
// ADVANCED EXPORT STATE
// ========================================

const ADVANCED_REPORT_TYPES = Object.freeze({

    monthlySales: "Monthly Sales Summary",

    outstanding: "Outstanding Payments",

    cancellations: "Cancellation Report",

    bookingHistory: "Booking History"

});

let advancedExportModule = null;

let advancedExportPromise = null;

let advancedExportBusy = false;


// ========================================
// SECURITY
// ========================================

function isAdmin() {

    return auth.currentUser?.uid === ADMIN_UID;

}

function requireAdmin() {

    if (!isAdmin()) {

        throw new Error(

            "Unauthorized admin access."

        );

    }

}

function validSession(version) {

    return isAdmin()

        && version === sessionVersion;

}

function allLoaded() {

    return ready.goats

        && ready.bookings

        && ready.requests;

}

function requireReport() {

    requireAdmin();

    if (

        !allLoaded()

        || !currentReport

        || !navigator.onLine

    ) {

        throw new Error(

            "Live reports are not ready."

        );

    }

}


// ========================================
// DOM HELPERS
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

function on(id, event, handler) {

    $(id)?.addEventListener(

        event,

        handler

    );

}

function showMessage(message, type = "success") {

    const element = $("analyticsMessage");

    if (!element) return;

    element.textContent = message;

    element.className = type;

}

function setConnectionStatus(message, type = "") {

    const element = $("connectionStatus");

    if (!element) return;

    element.textContent = message;

    element.className =

        `connection-status ${type}`;

}


// ========================================
// FINANCIAL HELPERS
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

        ? CURRENCY.format(value)

        : "Unavailable";

}

function moneyPaise(value) {

    return money(toRupees(value));

}

function sum(values) {

    return values.reduce(

        (total, value) => {

            const result = total + value;

            if (!Number.isSafeInteger(result)) {

                throw new Error(

                    "Financial total exceeds safe calculation limits."

                );

            }

            return result;

        },

        0

    );

}

function isActiveBooking(booking) {

    return ACTIVE_BOOKING_STATUS.includes(

        booking.status

    );

}


// ========================================
// BOOKING AMOUNT VALIDATION
// ========================================

function getBookingAmounts(booking) {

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

        return null;

    }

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

        received,

        balance,

        paymentStatus,

        legacyPayment:

            booking.totalReceived == null,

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

function formatDate(value) {

    const date = parseDate(value);

    if (!date) return "Not Recorded";

    return date.toLocaleString(

        "en-IN",

        {

            timeZone: TIMEZONE,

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

            timeZone: TIMEZONE,

            dateStyle: "medium",

            timeStyle: "short"

        }

    );

}

function indiaDateKey(date = new Date()) {

    return new Date(

        date.getTime() + IST_OFFSET

    ).toISOString().slice(0, 10);

}

function dateKeyToUTC(key) {

    if (

        typeof key !== "string"

        || !/^\d{4}-\d{2}-\d{2}$/.test(key)

    ) {

        return null;

    }

    const date = new Date(

        key + "T00:00:00+05:30"

    );

    if (

        !Number.isFinite(date.getTime())

        || indiaDateKey(date) !== key

    ) {

        return null;

    }

    return date.getTime();

}

function shiftDateKey(key, days) {

    const timestamp = dateKeyToUTC(key);

    if (timestamp === null) {

        throw new Error("Invalid report date.");

    }

    return indiaDateKey(

        new Date(timestamp + days * DAY_MS)

    );

}

function monthStart(year, month) {

    return new Date(

        Date.UTC(year, month, 1)

    ).toISOString().slice(0, 10);

}


// ========================================
// REPORTING PERIOD
// ========================================

function isFiltered() {

    return dateRange.start !== null

        || dateRange.end !== null;

}

function inDateRange(value) {

    if (!isFiltered()) return true;

    const date = parseDate(value);

    if (!date) return false;

    const timestamp = date.getTime();

    return (

        dateRange.start === null

        || timestamp >= dateRange.start

    ) && (

        dateRange.end === null

        || timestamp < dateRange.end

    );

}


// ========================================
// AUTOMATIC DATE PRESETS
// ========================================

function updateDatePreset(autoApply = false) {

    const preset = $("datePreset")?.value

        || "all";

    const today = indiaDateKey();

    const year = Number(today.slice(0, 4));

    const month = Number(today.slice(5, 7)) - 1;

    let start = "";

    let end = today;

    switch (preset) {

        case "today":

            start = today;

            break;

        case "week": {

            const weekday = new Date(

                today + "T00:00:00Z"

            ).getUTCDay();

            start = shiftDateKey(

                today,

                -((weekday + 6) % 7)

            );

            break;

        }

        case "month":

            start = monthStart(year, month);

            break;

        case "last-month":

            start = monthStart(year, month - 1);

            end = shiftDateKey(

                monthStart(year, month),

                -1

            );

            break;

        case "year":

            start = monthStart(year, 0);

            break;

        case "custom":

            setDisabled("startDate", false);

            setDisabled("endDate", false);

            showMessage(

                "Select your start and end dates, then press Apply Filter."

            );

            return;

        default:

            start = "";

            end = "";

    }

    if ($("startDate")) {

        $("startDate").value = start;

    }

    if ($("endDate")) {

        $("endDate").value = end;

    }

    setDisabled("startDate", true);

    setDisabled("endDate", true);

    if (autoApply) {

        applyDateFilter();

    }

}


// ========================================
// APPLY REPORTING PERIOD
// ========================================

function applyDateFilter() {

    if (!isAdmin()) return;

    try {

        const preset = $("datePreset")?.value

            || "all";

        if (preset === "all") {

            dateRange = {

                start: null,

                end: null,

                label: "All Time"

            };

        } else {

            const startKey = $("startDate")?.value;

            const endKey = $("endDate")?.value;

            const start = dateKeyToUTC(startKey);

            const lastDay = dateKeyToUTC(endKey);

            if (

                start === null

                || lastDay === null

                || start > lastDay

            ) {

                throw new Error(

                    "Select a valid reporting period."

                );

            }

            dateRange = {

                start,

                end: lastDay + DAY_MS,

                label: `${startKey} to ${endKey}`

            };

        }

        currentReport = null;

        updateAdvancedReportButtons();

        showAdvancedExportMessage("");

        setText(

            "activeDateRange",

            "Reporting Period: " + dateRange.label

        );

        showMessage("");

        renderAnalytics();

    } catch (error) {

        showMessage(error.message, "error");

    }

}


// ========================================
// CUSTOMER MOBILE NORMALIZATION
// ========================================

function normalizePhone(value) {

    let phone = String(value ?? "")

        .replace(/\D/g, "");

    if (

        phone.length === 12

        && phone.startsWith("91")

    ) {

        phone = phone.slice(2);

    }

    if (

        phone.length === 11

        && phone.startsWith("0")

    ) {

        phone = phone.slice(1);

    }

    return /^[6-9]\d{9}$/.test(phone)

        ? phone

        : "";

}


// ========================================
// PAYMENT HISTORY ANALYSIS
// ========================================

function analyzePaymentHistory(booking, amounts) {

    const entries = Array.isArray(booking.payments)

        ? booking.payments

        : [];

    let datedTotal = 0;

    let undatedEntries = 0;

    let periodTotal = 0;

    let invalidEntries = 0;

    for (const payment of entries) {

        const amount = toPaise(payment?.amount);

        if (amount === null) {

            invalidEntries++;

            continue;

        }

        const date = parseDate(payment?.date);

        if (!date) {

            undatedEntries = sum([

                undatedEntries,

                amount

            ]);

            continue;

        }

        datedTotal = sum([datedTotal, amount]);

        if (inDateRange(date)) {

            periodTotal = sum([

                periodTotal,

                amount

            ]);

        }

    }

    const inconsistent =

        sum([datedTotal, undatedEntries])

            > amounts.received

        || invalidEntries > 0;

    const undatedAmount = inconsistent

        ? 0

        : Math.max(

            0,

            amounts.received - datedTotal

        );

    return {

        received: isFiltered()

            ? inconsistent

                ? 0

                : periodTotal

            : amounts.received,

        allTimeReceived: amounts.received,

        undatedAmount,

        inconsistent,

        invalidEntries

    };

}


// ========================================
// CUSTOMER REPORT
// ========================================

function buildCustomers(records) {

    const customers = new Map();

    for (const booking of records) {

        if (

            booking.status === BOOKING_STATUS.CANCELLED

        ) continue;

        const phone = normalizePhone(

            booking.customerPhone

        );

        const key = phone

            || `booking_${booking.id}`;

        if (!customers.has(key)) {

            customers.set(key, {

                name: String(

                    booking.customerName

                    || "Unknown Customer"

                ),

                phone: phone || "Unavailable",

                bookings: 0,

                received: 0,

                outstanding: 0

            });

        }

        const customer = customers.get(key);

        customer.bookings++;

        if (!booking.amounts) continue;

        customer.received = sum([

            customer.received,

            booking.paymentHistory.received

        ]);

        if (

            isActiveBooking(booking)

            || booking.status === BOOKING_STATUS.COMPLETED

        ) {

            customer.outstanding = sum([

                customer.outstanding,

                booking.amounts.balance

            ]);

        }

    }

    return Array.from(customers.values())

        .sort((a, b) =>

            b.outstanding - a.outstanding

            || a.name.localeCompare(b.name)

        );

}


// ========================================
// BUILD BUSINESS REPORT
// ========================================

function buildReport() {

    const records = bookings.map(booking => {

        const amounts = getBookingAmounts(booking);

        return {

            ...booking,

            amounts,

            saleDate: parseDate(booking.completedAt),

            cancellationDate:

                parseDate(booking.cancelledAt),

            paymentHistory: amounts

                ? analyzePaymentHistory(

                    booking,

                    amounts

                )

                : null

        };

    });

    const validRecords = records.filter(

        booking => booking.amounts !== null

    );

    const invalidRecords = records.filter(

        booking => booking.amounts === null

    );

    const completed = validRecords.filter(

        booking =>

            booking.status === BOOKING_STATUS.COMPLETED

    );

    const filteredSales = completed.filter(

        booking => inDateRange(booking.saleDate)

    );

    const allCancelled = validRecords.filter(

        booking =>

            booking.status === BOOKING_STATUS.CANCELLED

    );

    const cancelled = records.filter(

        booking =>

            booking.status === BOOKING_STATUS.CANCELLED

            && inDateRange(booking.cancellationDate)

    );

    const activeBookings = validRecords.filter(

        booking => isActiveBooking(booking)

    );

    const outstandingRecords = validRecords.filter(

        booking =>

            isActiveBooking(booking)

            || booking.status === BOOKING_STATUS.COMPLETED

    );

    const filteredBookings = records.filter(

        booking => inDateRange(booking.createdAt)

    );

    const paymentRecords = validRecords.filter(

        booking =>

            booking.status !== BOOKING_STATUS.CANCELLED

    );

    const filteredRequests = requests.filter(

        request => inDateRange(request.createdAt)

    );

    const approvedRequests = filteredRequests.filter(

        request =>

            request.status === REQUEST_STATUS.APPROVED

    ).length;

    const available = goats.filter(

        goat => goat.status === GOAT_STATUS.AVAILABLE

    );

    const booked = goats.filter(

        goat => goat.status === GOAT_STATUS.BOOKED

    );

    const sold = goats.filter(

        goat => goat.status === GOAT_STATUS.SOLD

    );

    const salesValue = sum(

        filteredSales.map(

            booking => booking.amounts.price

        )

    );

    const received = sum(

        paymentRecords.map(

            booking => booking.paymentHistory.received

        )

    );

    const outstanding = sum(

        outstandingRecords.map(

            booking => booking.amounts.balance

        )

    );

    const advance = sum(

        paymentRecords.map(

            booking => booking.amounts.advance

        )

    );

    const cancelledPayments = sum(

        allCancelled.map(

            booking => booking.amounts.received

        )

    );

    const stockValue = sum(

        available.map(

            goat => toPaise(goat.price) ?? 0

        )

    );

    return {

        records,

        filteredSales,

        filteredBookings,

        paymentRecords,

        activeBookings,

        customers: buildCustomers(records),

        salesValue,

        received,

        outstanding,

        advance,

        cancelledPayments,

        stockValue,

        salesCount: filteredSales.length,

        averageSale: filteredSales.length

            ? Math.round(

                salesValue / filteredSales.length

            )

            : null,

        conversionRate: filteredRequests.length

            ? approvedRequests

                / filteredRequests.length

                * 100

            : null,

        cancelledCount: cancelled.length,

        inventory: {

            total: goats.length,

            available: available.length,

            booked: booked.length,

            sold: sold.length,

            male: goats.filter(

                goat => goat.gender === "Male"

            ).length,

            female: goats.filter(

                goat => goat.gender === "Female"

            ).length

        },

        quality: {

            invalidRecords: invalidRecords.length,

            missingSaleDates: completed.filter(

                booking => !booking.saleDate

            ).length,

            missingCancellationDates: records.filter(

                booking =>

                    booking.status === BOOKING_STATUS.CANCELLED

                    && !booking.cancellationDate

            ).length,

            completedWithBalance: completed.filter(

                booking => booking.amounts.balance > 0

            ).length,

            inconsistentPayments: paymentRecords.filter(

                booking => booking.paymentHistory.inconsistent

            ).length,

            undatedPayments: sum(

                paymentRecords.map(

                    booking =>

                        booking.paymentHistory.undatedAmount

                )

            ),

            legacyPayments: validRecords.filter(

                booking => booking.amounts.legacyPayment

            ).length,

            storedPaymentMismatch: validRecords.filter(

                booking =>

                    booking.amounts.storedBalanceMismatch

                    || booking.amounts.storedStatusMismatch

            ).length,

            invalidInventoryPrices: available.filter(

                goat => toPaise(goat.price) === null

            ).length

        }

    };

}


// ========================================
// OVERVIEW RENDERING
// ========================================

function renderOverview(report) {

    setText(

        "totalSalesValue",

        moneyPaise(report.salesValue)

    );

    setText(

        "totalPaymentsReceived",

        moneyPaise(report.received)

    );

    setText(

        "totalOutstanding",

        moneyPaise(report.outstanding)

    );

    setText(

        "availableStockValue",

        moneyPaise(report.stockValue)

    );

    setText("totalGoatsSold", report.salesCount);

    setText(

        "averageSellingPrice",

        moneyPaise(report.averageSale)

    );

    setText(

        "conversionRate",

        report.conversionRate === null

            ? "N/A"

            : report.conversionRate.toFixed(1) + "%"

    );

    setText(

        "cancelledBookings",

        report.cancelledCount

    );

}


// ========================================
// SAFE TABLE RENDERING
// ========================================

function renderTable(id, rows, columns) {

    const body = $(id);

    if (!body) return;

    body.replaceChildren();

    if (!rows.length) {

        const row = body.insertRow();

        const cell = row.insertCell();

        cell.colSpan = columns;

        cell.textContent = "No records found.";

        return;

    }

    for (const values of rows) {

        const row = body.insertRow();

        for (const value of values) {

            const cell = row.insertCell();

            cell.textContent = String(

                value ?? "—"

            );

        }

    }

}


// ========================================
// SALES REPORT
// ========================================

function renderSales(report) {

    setText(

        "salesReportTotal",

        moneyPaise(report.salesValue)

    );

    setText(

        "salesReportCount",

        report.salesCount

    );

    setText(

        "salesReportAverage",

        moneyPaise(report.averageSale)

    );

    renderTable(

        "salesTableBody",

        report.filteredSales.map(booking => [

            booking.id,

            formatDate(booking.saleDate),

            booking.goatName,

            booking.customerName,

            moneyPaise(booking.amounts.price),

            moneyPaise(booking.amounts.received)

        ]),

        6

    );

}


// ========================================
// PAYMENT REPORT
// ========================================

function renderPayments(report) {

    setText(

        "paymentReportReceived",

        moneyPaise(report.received)

    );

    setText(

        "paymentReportAdvance",

        moneyPaise(report.advance)

    );

    setText(

        "paymentReportBalance",

        moneyPaise(report.outstanding)

    );

    setText(

        "cancelledPaymentAmount",

        moneyPaise(report.cancelledPayments)

    );

    renderTable(

        "paymentsTableBody",

        report.paymentRecords.map(booking => [

            booking.id,

            booking.customerName,

            booking.goatName,

            moneyPaise(booking.amounts.price),

            moneyPaise(booking.amounts.received),

            moneyPaise(booking.amounts.balance),

            booking.amounts.paymentStatus

        ]),

        7

    );

}


// ========================================
// INVENTORY REPORT
// ========================================

function renderInventory(report) {

    const inventory = report.inventory;

    setText("inventoryTotal", inventory.total);

    setText("inventoryAvailable", inventory.available);

    setText("inventoryBooked", inventory.booked);

    setText("inventorySold", inventory.sold);

    setText("inventoryMale", inventory.male);

    setText("inventoryFemale", inventory.female);

    renderTable(

        "inventoryTableBody",

        goats.map(goat => [

            goat.name,

            goat.breed,

            goat.gender,

            `${goat.age ?? "—"} Months`,

            `${goat.weight ?? "—"} KG`,

            validAmount(goat.price)

                ? money(goat.price)

                : "Invalid price",

            goat.status

        ]),

        7

    );

}


// ========================================
// CUSTOMER FILTER
// ========================================

function getFilteredCustomers(report) {

    const search = String(

        $("customerSearch")?.value || ""

    ).toLowerCase().trim();

    if (!search) return report.customers;

    return report.customers.filter(customer =>

        customer.name.toLowerCase().includes(search)

        || customer.phone.includes(search)

    );

}


// ========================================
// CUSTOMER REPORT
// ========================================

function renderCustomers(report) {

    setText(

        "totalCustomers",

        report.customers.length

    );

    setText(

        "customersWithBalance",

        report.customers.filter(

            customer => customer.outstanding > 0

        ).length

    );

    setText(

        "customerOutstanding",

        moneyPaise(report.outstanding)

    );

    renderTable(

        "customersTableBody",

        getFilteredCustomers(report).map(customer => [

            customer.name,

            customer.phone,

            customer.bookings,

            moneyPaise(customer.received),

            moneyPaise(customer.outstanding)

        ]),

        5

    );

}


// ========================================
// REPORT SCOPE LABELS
// ========================================

function updateReportScope() {

    const periodLabel = isFiltered()

        ? "Selected Period"

        : "All Time";

    const labels = {

        totalSalesValue:

            "Completed Sales — " + periodLabel,

        totalPaymentsReceived:

            "Payments Received — " + periodLabel,

        totalOutstanding:

            "Outstanding Payments — Current",

        paymentReportReceived:

            "Total Received — " + periodLabel,

        paymentReportAdvance:

            "Recorded Advances — All Time",

        paymentReportBalance:

            "Outstanding Balance — Current",

        cancelledPaymentAmount:

            "Cancelled Payments — All Time",

        totalCustomers:

            "Unique Customers — All Time",

        customerOutstanding:

            "Outstanding Payments — Current"

    };

    for (const [id, text] of Object.entries(labels)) {

        const label = $(id)

            ?.closest(".metric-card")

            ?.querySelector("span");

        if (label) {

            label.textContent = text;

        }

    }

    const paymentHeading = $("paymentsTableBody")

        ?.closest(".report-panel")

        ?.querySelector("h2");

    if (paymentHeading) {

        paymentHeading.textContent =

            "Customer Payment Records — Current Balances";

    }

    const customerHeading = $("customersTableBody")

        ?.closest(".report-panel")

        ?.querySelector("h2");

    if (customerHeading) {

        customerHeading.textContent =

            "Customer Accounts — Receipts: " + periodLabel;

    }

    const paymentChartHeading = $(CHART_IDS.PAYMENT_STATUS)

        ?.closest(".chart-card")

        ?.querySelector("h2");

    if (paymentChartHeading) {

        paymentChartHeading.textContent =

            "Payment Status — Current";

    }

    const bookingChartHeading = $(CHART_IDS.BOOKING_STATUS)

        ?.closest(".chart-card")

        ?.querySelector("h2");

    if (bookingChartHeading) {

        bookingChartHeading.textContent =

            "Current Status of Bookings Created in Period";

    }

}


// ========================================
// FINANCIAL DATA QUALITY
// ========================================

function getQualityNotes(report) {

    const quality = report.quality;

    const notes = [

        "Inventory and outstanding balances represent current records.",

        "Recorded advances and customer counts cover all time.",

        "Filtered payment totals use recorded payment timestamps.",

        "The payment table displays cumulative payments and current balances.",

        "Cancelled booking payments are reported separately and require refund reconciliation.",

        "Net profit is not available without verified farm expenses."

    ];

    if (quality.missingSaleDates) {

        notes.push(

            `${quality.missingSaleDates} completed bookings lack reliable completion dates. Their sales are included in all-time totals but excluded from date-filtered reports and monthly charts.`

        );

    }

    if (quality.missingCancellationDates) {

        notes.push(

            `${quality.missingCancellationDates} cancelled bookings lack cancellation dates and cannot be assigned to a reporting period.`

        );

    }

    if (quality.undatedPayments > 0) {

        notes.push(

            `${moneyPaise(quality.undatedPayments)} in recorded payments has no reliable transaction date.`

        );

    }

    if (quality.completedWithBalance) {

        notes.push(

            `${quality.completedWithBalance} completed bookings contain unpaid balances. Review these records.`

        );

    }

    if (quality.invalidRecords) {

        notes.push(

            `${quality.invalidRecords} bookings contain invalid financial amounts and are excluded from monetary calculations.`

        );

    }

    if (quality.inconsistentPayments) {

        notes.push(

            `${quality.inconsistentPayments} bookings contain inconsistent payment histories and are excluded from date-specific receipt calculations.`

        );

    }

    if (quality.storedPaymentMismatch) {

        notes.push(

            `${quality.storedPaymentMismatch} bookings contain stored payment status or balance mismatches. Reports use recalculated balances.`

        );

    }

    if (quality.legacyPayments) {

        notes.push(

            `${quality.legacyPayments} legacy bookings use advance amounts as recorded receipts.`

        );

    }

    if (quality.invalidInventoryPrices) {

        notes.push(

            `${quality.invalidInventoryPrices} available goats have invalid prices and are excluded from inventory valuation.`

        );

    }

    return notes;

}

function renderDataQuality(report) {

    let panel = $("dataQualityPanel");

    if (!panel) {

        panel = document.createElement("div");

        panel.id = "dataQualityPanel";

        panel.className = "security-panel";

        $("overviewPage")?.appendChild(panel);

    }

    panel.replaceChildren();

    const title = document.createElement("h3");

    title.textContent = "Financial Reporting Notes";

    panel.appendChild(title);

    for (const note of getQualityNotes(report)) {

        const paragraph = document.createElement("p");

        paragraph.textContent = note;

        paragraph.style.marginBottom = "10px";

        panel.appendChild(paragraph);

    }

}


// ========================================
// CHART.JS LIBRARY
// ========================================

function loadChartLibrary() {

    if (window.Chart) {

        return Promise.resolve(window.Chart);

    }

    if (chartPromise) return chartPromise;

    chartPromise = new Promise((resolve, reject) => {

        const script = document.createElement("script");

        script.src = CHART_CONFIG.libraryURL;

        script.async = true;

        script.referrerPolicy = "no-referrer";

        const timer = setTimeout(() => {

            script.remove();

            reject(

                new Error("Chart library loading timed out.")

            );

        }, 15000);

        script.onload = () => {

            clearTimeout(timer);

            if (window.Chart) {

                resolve(window.Chart);

            } else {

                reject(

                    new Error("Chart library unavailable.")

                );

            }

        };

        script.onerror = () => {

            clearTimeout(timer);

            script.remove();

            reject(

                new Error("Unable to load charts.")

            );

        };

        document.head.appendChild(script);

    }).catch(error => {

        chartPromise = null;

        throw error;

    });

    return chartPromise;

}


// ========================================
// DESTROY CHARTS
// ========================================

function destroyCharts() {

    for (const chart of Object.values(charts)) {

        try {

            chart.destroy();

        } catch {

            // Chart cleanup.

        }

    }

    charts = {};

}


// ========================================
// MONTHLY SALES DATA
// ========================================

function buildMonthlySales(report) {

    const reference = dateRange.end !== null

        ? new Date(dateRange.end - 1)

        : new Date();

    const key = indiaDateKey(reference);

    const year = Number(key.slice(0, 4));

    const month = Number(key.slice(5, 7)) - 1;

    const months = [];

    const count = ANALYTICS_CONFIG.chartMonths || 12;

    for (let index = count - 1; index >= 0; index--) {

        const date = new Date(

            Date.UTC(year, month - index, 1)

        );

        months.push({

            key: date.toISOString().slice(0, 7),

            label: date.toLocaleDateString(

                "en-IN",

                {

                    month: "short",

                    year: "2-digit",

                    timeZone: "UTC"

                }

            ),

            total: 0

        });

    }

    let outsideWindow = 0;

    let undatedSales = 0;

    for (const booking of report.filteredSales) {

        if (!booking.saleDate) {

            undatedSales = sum([

                undatedSales,

                booking.amounts.price

            ]);

            continue;

        }

        const monthKey = indiaDateKey(

            booking.saleDate

        ).slice(0, 7);

        const target = months.find(

            month => month.key === monthKey

        );

        if (target) {

            target.total = sum([

                target.total,

                booking.amounts.price

            ]);

        } else {

            outsideWindow = sum([

                outsideWindow,

                booking.amounts.price

            ]);

        }

    }

    return {

        labels: months.map(item => item.label),

        values: months.map(item =>

            toRupees(item.total)

        ),

        outsideWindow,

        undatedSales,

        count

    };

}


// ========================================
// CREATE CHART
// ========================================

function createChart(

    id,

    type,

    labels,

    values,

    colors,

    currency = false

) {

    const canvas = $(id);

    if (!canvas || !window.Chart) return;

    charts[id]?.destroy();

    const isBar = type === "bar";

    const options = {

        responsive: true,

        maintainAspectRatio: false,

        animation: false,

        plugins: {

            legend: {

                display: !isBar,

                position: "bottom"

            },

            tooltip: {

                callbacks: {

                    label: context => {

                        const value = Number(context.raw);

                        return currency

                            ? money(value)

                            : value.toLocaleString("en-IN");

                    }

                }

            }

        }

    };

    if (isBar) {

        options.scales = {

            y: {

                beginAtZero: true,

                ticks: {

                    callback: value => currency

                        ? money(Number(value))

                        : Number(value).toLocaleString("en-IN")

                }

            }

        };

    }

    charts[id] = new window.Chart(

        canvas,

        {

            type,

            data: {

                labels,

                datasets: [{

                    label: currency

                        ? "Sales Value"

                        : "Records",

                    data: values,

                    backgroundColor: colors,

                    borderColor: "#ffffff",

                    borderWidth: 1,

                    borderRadius: isBar ? 5 : 0

                }]

            },

            options

        }

    );

}


// ========================================
// MONTHLY CHART NOTES
// ========================================

function renderMonthlyChartNote(monthly) {

    const canvas = $(CHART_IDS.MONTHLY_SALES);

    const card = canvas?.closest(".chart-card");

    if (!card) return;

    const heading = card.querySelector("h2");

    if (heading) {

        heading.textContent =

            `Monthly Sales — ${monthly.count} Months`;

    }

    let note = $("monthlyChartNote");

    if (!note) {

        note = document.createElement("p");

        note.id = "monthlyChartNote";

        note.style.fontSize = "12px";

        note.style.color = "#64748b";

        note.style.marginTop = "15px";

        card.appendChild(note);

    }

    note.textContent =

        "Uses recorded completion dates within the selected reporting period.";

    if (monthly.outsideWindow > 0) {

        note.textContent +=

            ` ${moneyPaise(monthly.outsideWindow)} in dated sales falls outside this chart window.`;

    }

    if (monthly.undatedSales > 0) {

        note.textContent +=

            ` ${moneyPaise(monthly.undatedSales)} in historical sales has no recorded completion date and cannot be plotted.`;

    }

}


// ========================================
// RENDER CHARTS
// ========================================

async function renderCharts(report) {

    const version = sessionVersion;

    try {

        await loadChartLibrary();

        if (

            !validSession(version)

            || !allLoaded()

            || currentReport !== report

        ) return;

        const monthly = buildMonthlySales(report);

        createChart(

            CHART_IDS.MONTHLY_SALES,

            "bar",

            monthly.labels,

            monthly.values,

            THEME_COLORS.green,

            true

        );

        renderMonthlyChartNote(monthly);

        createChart(

            CHART_IDS.INVENTORY,

            "doughnut",

            ["Available", "Booked", "Sold"],

            [

                report.inventory.available,

                report.inventory.booked,

                report.inventory.sold

            ],

            INVENTORY_CHART_COLORS

        );

        const paymentStatuses = [

            PAYMENT_STATUS.PAID,

            PAYMENT_STATUS.PARTIAL,

            PAYMENT_STATUS.UNPAID

        ];

        createChart(

            CHART_IDS.PAYMENT_STATUS,

            "doughnut",

            paymentStatuses,

            paymentStatuses.map(status =>

                report.paymentRecords.filter(

                    booking =>

                        booking.amounts.paymentStatus === status

                ).length

            ),

            PAYMENT_CHART_COLORS

        );

        const bookingStatuses = [

            BOOKING_STATUS.PENDING,

            BOOKING_STATUS.CONFIRMED,

            BOOKING_STATUS.COMPLETED,

            BOOKING_STATUS.CANCELLED

        ];

        createChart(

            CHART_IDS.BOOKING_STATUS,

            "bar",

            bookingStatuses,

            bookingStatuses.map(status =>

                report.filteredBookings.filter(

                    booking => booking.status === status

                ).length

            ),

            BOOKING_CHART_COLORS

        );

    } catch {

        if (

            validSession(version)

            && currentReport === report

        ) {

            showMessage(

                "Charts unavailable. Financial tables remain accessible.",

                "error"

            );

        }

    }

}


// ========================================
// CSV SECURITY
// ========================================

function csvCell(value) {

    if (

        typeof value === "number"

        && Number.isFinite(value)

    ) {

        return String(value);

    }

    let text = String(value ?? "");

    if (

        /^[\s\uFEFF]*[=+\-@]/.test(text)

        || /^[\t\r\n]/.test(text)

    ) {

        text = "'" + text;

    }

    return '"' +

        text.replace(/"/g, '""') +

        '"';

}


// ========================================
// CSV DOWNLOAD
// ========================================

function downloadCSV(name, headers, rows) {

    requireReport();

    if (EXPORT_CONFIG.enabled === false) {

        throw new Error(

            "Report exports are disabled."

        );

    }

    const lines = [

        headers.map(csvCell).join(","),

        ...rows.map(row =>

            row.map(csvCell).join(",")

        )

    ];

    const blob = new Blob(

        [

            "\uFEFF",

            lines.join("\r\n")

        ],

        {

            type: EXPORT_CONFIG.mimeType

        }

    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =

        `${EXPORT_CONFIG.filePrefix}-${name}-${indiaDateKey()}.csv`;

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => {

        URL.revokeObjectURL(url);

    }, 60000);

    showMessage(

        "CSV report download initiated."

    );

}


// ========================================
// EXPORT SALES
// ========================================

function exportSales() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.SALES,

        [

            ...REPORT_HEADERS.SALES,

            "Reporting Period"

        ],

        currentReport.filteredSales.map(booking => [

            booking.id,

            booking.saleDate

                ? indiaDateKey(booking.saleDate)

                : "Not Recorded",

            booking.goatName,

            booking.customerName,

            toRupees(booking.amounts.price),

            toRupees(booking.amounts.received),

            booking.status,

            dateRange.label

        ])

    );

}


// ========================================
// EXPORT PAYMENTS
// ========================================

function exportPayments() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.PAYMENTS,

        [

            ...REPORT_HEADERS.PAYMENTS,

            "Received in Reporting Period (INR)",

            "Undated Payments (INR)",

            "Payment History Quality",

            "Reporting Period"

        ],

        currentReport.paymentRecords.map(booking => [

            booking.id,

            booking.customerName,

            booking.goatName,

            toRupees(booking.amounts.price),

            toRupees(booking.amounts.advance),

            toRupees(booking.amounts.received),

            toRupees(booking.amounts.balance),

            booking.amounts.paymentStatus,

            booking.status,

            booking.paymentHistory.inconsistent

                && isFiltered()

                ? "Unavailable"

                : toRupees(booking.paymentHistory.received),

            booking.paymentHistory.inconsistent

                ? "Unavailable"

                : toRupees(

                    booking.paymentHistory.undatedAmount

                ),

            booking.paymentHistory.inconsistent

                ? "Review Required"

                : booking.paymentHistory.undatedAmount > 0

                    ? "Missing Dates"

                    : "Consistent",

            dateRange.label

        ])

    );

}


// ========================================
// EXPORT INVENTORY
// ========================================

function exportInventory() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.INVENTORY,

        [

            ...REPORT_HEADERS.INVENTORY,

            "Snapshot Date"

        ],

        goats.map(goat => [

            goat.id,

            goat.name,

            goat.breed,

            goat.gender,

            goat.age,

            goat.weight,

            validAmount(goat.price)

                ? goat.price

                : "Invalid price",

            goat.status,

            indiaDateKey()

        ])

    );

}


// ========================================
// EXPORT CUSTOMERS
// ========================================

function exportCustomers() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.CUSTOMERS,

        [

            "Customer Name",

            "Mobile Number",

            "Total Bookings — All Time",

            "Recorded Payments in Period (INR)",

            "Current Outstanding Balance (INR)",

            "Reporting Period"

        ],

        getFilteredCustomers(currentReport)

            .map(customer => [

                customer.name,

                customer.phone,

                customer.bookings,

                toRupees(customer.received),

                toRupees(customer.outstanding),

                dateRange.label

            ])

    );

}


// ========================================
// EXPORT BUSINESS SUMMARY
// ========================================

function exportSummary() {

    requireReport();

    const report = currentReport;

    const rows = [

        [

            "Completed Sales Value",

            toRupees(report.salesValue),

            dateRange.label

        ],

        [

            "Recorded Payments Received",

            toRupees(report.received),

            dateRange.label

        ],

        [

            "Outstanding Payments",

            toRupees(report.outstanding),

            "Current"

        ],

        [

            "Available Stock Value",

            toRupees(report.stockValue),

            "Current"

        ],

        [

            "Completed Sales",

            report.salesCount,

            dateRange.label

        ],

        [

            "Average Selling Price",

            toRupees(report.averageSale) ?? "N/A",

            dateRange.label

        ],

        [

            "Booking Approval Rate (%)",

            report.conversionRate === null

                ? "N/A"

                : Number(report.conversionRate.toFixed(2)),

            dateRange.label

        ],

        [

            "Cancelled Bookings",

            report.cancelledCount,

            dateRange.label

        ],

        [

            "Cancelled Booking Payments",

            toRupees(report.cancelledPayments),

            "All Time — Refund Review Required"

        ],

        [

            "Report Generated",

            formatDateTime(new Date()),

            "Asia/Kolkata"

        ]

    ];

    for (const note of getQualityNotes(report)) {

        rows.push([

            "Reporting Note",

            note,

            "Data Quality"

        ]);

    }

    downloadCSV(

        REPORT_NAMES.SUMMARY,

        REPORT_HEADERS.SUMMARY,

        rows

    );

}


// ========================================
// SECURE REPORT ACTIONS
// ========================================

function reportAction(handler) {

    return () => {

        try {

            requireReport();

            handler();

        } catch (error) {

            showMessage(error.message, "error");

        }

    };

}


// ========================================
// ADVANCED REPORT BUTTONS
// PHASE 11 - STEP 11.8C
// ========================================

function getAdvancedReportButtons() {

    return Array.from(

        document.querySelectorAll(

            "[data-advanced-report]"

        )

    );

}


// ========================================
// ADVANCED EXPORT MESSAGE
// ========================================

function showAdvancedExportMessage(

    message,

    type = "success"

) {

    const element = $("advancedExportMessage");

    if (!element) return;

    element.textContent = message;

    element.className = type;

}


// ========================================
// UPDATE ADVANCED REPORT BUTTONS
// ========================================

function updateAdvancedReportButtons() {

    const enabled =

        isAdmin()

        && allLoaded()

        && navigator.onLine

        && currentReport !== null

        && advancedExportModule !== null

        && EXPORT_CONFIG.enabled !== false

        && !advancedExportBusy;

    for (const button of getAdvancedReportButtons()) {

        button.disabled = !enabled;

    }

}


// ========================================
// LOAD ADVANCED EXPORT MODULE
// ========================================

async function loadAdvancedExportModule() {

    if (advancedExportModule) {

        return advancedExportModule;

    }

    if (advancedExportPromise) {

        return advancedExportPromise;

    }

    advancedExportPromise = import(

        "./analytics-export.js?v=1.0.0"

    ).then(module => {

        if (

            typeof module.exportAdvancedReport

            !== "function"

        ) {

            throw new Error(

                "Advanced report export function unavailable."

            );

        }

        advancedExportModule = module;

        return module;

    }).catch(error => {

        advancedExportPromise = null;

        advancedExportModule = null;

        throw error;

    });

    return advancedExportPromise;

}


// ========================================
// INITIALIZE ADVANCED REPORTS
// ========================================

async function initializeAdvancedReports() {

    if (!isAdmin()) return;

    if (!getAdvancedReportButtons().length) return;

    const version = sessionVersion;

    updateAdvancedReportButtons();

    try {

        await loadAdvancedExportModule();

        if (!validSession(version)) return;

        updateAdvancedReportButtons();

    } catch (error) {

        if (!validSession(version)) return;

        console.error(

            "Advanced report initialization failed:",

            error.message

        );

        showAdvancedExportMessage(

            "Advanced reports unavailable. Verify analytics-export.js and refresh the page.",

            "error"

        );

        updateAdvancedReportButtons();

    }

}


// ========================================
// EXPORT ADVANCED BUSINESS REPORT
// ========================================

function handleAdvancedReport(button) {

    if (advancedExportBusy) return;

    const reportType =

        button.dataset.advancedReport;

    const originalText = button.textContent;

    if (

        !Object.hasOwn(

            ADVANCED_REPORT_TYPES,

            reportType

        )

    ) {

        showAdvancedExportMessage(

            "Invalid report type.",

            "error"

        );

        return;

    }

    try {

        requireReport();

        if (!advancedExportModule) {

            throw new Error(

                "Advanced report module is not ready."

            );

        }

        advancedExportBusy = true;

        updateAdvancedReportButtons();

        button.textContent =

            "Preparing report...";

        showAdvancedExportMessage("");

        // Capture the applied reporting period.

        const reportRange = {

            start: dateRange.start,

            end: dateRange.end,

            label: dateRange.label

        };

        // Capture the latest validated report.

        const report = currentReport;

        // Export directly during the click event
        // for improved Safari compatibility.

        const result =

            advancedExportModule.exportAdvancedReport(

                reportType,

                report,

                reportRange

            );

        if (!result?.success) {

            throw new Error(

                "Unable to generate the selected report."

            );

        }

        const reportName =

            ADVANCED_REPORT_TYPES[reportType];

        showAdvancedExportMessage(

            `${reportName}: ${result.records} report rows prepared. CSV download initiated.`,

            "success"

        );

    } catch (error) {

        showAdvancedExportMessage(

            error.message

            || "Unable to export the selected report.",

            "error"

        );

    } finally {

        advancedExportBusy = false;

        button.textContent = originalText;

        updateAdvancedReportButtons();

    }

}


// ========================================
// ANALYTICS NAVIGATION
// ========================================

function showPage(pageId) {

    if (!isAdmin()) return;

    const page = $(pageId);

    if (

        !page

        || !page.classList.contains("analytics-page")

    ) return;

    activePage = pageId;

    document.querySelectorAll(

        ".analytics-page"

    ).forEach(item => {

        item.hidden = item.id !== pageId;

    });

    document.querySelectorAll(

        "[data-analytics-page]"

    ).forEach(button => {

        const selected =

            button.dataset.analyticsPage === pageId;

        button.classList.toggle(

            "active",

            selected

        );

        button.setAttribute(

            "aria-pressed",

            String(selected)

        );

    });

    if (pageId === "overviewPage") {

        requestAnimationFrame(() => {

            for (const chart of Object.values(charts)) {

                chart.resize();

            }

        });

    }

    if (pageId === "reportsPage") {

        updateAdvancedReportButtons();

        void initializeAdvancedReports();

    }

}


// ========================================
// PRINT REPORT
// ========================================

function printReport() {

    requireReport();

    showPage("overviewPage");

    requestAnimationFrame(() => {

        if (

            !isAdmin()

            || !allLoaded()

            || !currentReport

        ) return;

        for (const chart of Object.values(charts)) {

            chart.resize();

        }

        window.print();

    });

}


// ========================================
// MAIN ANALYTICS RENDERER
// ========================================

function renderAnalytics() {

    if (!isAdmin() || !allLoaded()) return;

    try {

        currentReport = buildReport();

        renderOverview(currentReport);

        renderSales(currentReport);

        renderPayments(currentReport);

        renderInventory(currentReport);

        renderCustomers(currentReport);

        updateReportScope();

        renderDataQuality(currentReport);

        setHidden("analyticsLoading", true);

        setHidden("analyticsError", true);

        setHidden("analyticsContent", false);

        setText(

            "lastUpdated",

            formatDateTime(new Date())

        );

        setConnectionStatus(

            "Connected",

            "connected"

        );

        setDisabled("refreshAnalyticsBtn", false);

        clearTimeout(connectionTimer);

        connectionTimer = null;

        reconnectAttempts = 0;

        // PHASE 11 - ADVANCED EXPORTS

        updateAdvancedReportButtons();

        void initializeAdvancedReports();

        void renderCharts(currentReport);

    } catch (error) {

        console.error(

            "Analytics calculation failed:",

            error.message

        );

        showAnalyticsError(

            "Unable to calculate business reports.",

            false

        );

    }

}


// ========================================
// CLEAR LIVE LISTENERS
// ========================================

function stopListeners() {

    sessionVersion++;

    for (const unsubscribe of listeners) {

        try {

            unsubscribe();

        } catch {

            // Listener already closed.

        }

    }

    listeners = [];

    clearTimeout(renderTimer);

    clearTimeout(connectionTimer);

    clearTimeout(reconnectTimer);

    renderTimer = null;

    connectionTimer = null;

    reconnectTimer = null;

    ready = {

        goats: false,

        bookings: false,

        requests: false

    };

    updateAdvancedReportButtons();

}


// ========================================
// CONNECTION ERROR
// ========================================

function showAnalyticsError(

    message,

    retry = false

) {

    stopListeners();

    currentReport = null;

    destroyCharts();

    updateAdvancedReportButtons();

    showAdvancedExportMessage("");

    setHidden("analyticsLoading", true);

    setHidden("analyticsContent", true);

    setHidden("analyticsError", false);

    setText("analyticsErrorMessage", message);

    setConnectionStatus(

        "Connection Failed",

        "error"

    );

    setDisabled("refreshAnalyticsBtn", false);

    if (

        retry

        && isAdmin()

        && navigator.onLine

        && reconnectAttempts < 3

    ) {

        reconnectAttempts++;

        const version = sessionVersion;

        const delay = Math.min(

            30000,

            5000 * reconnectAttempts

        );

        reconnectTimer = setTimeout(() => {

            if (validSession(version)) {

                startAnalytics(false);

            }

        }, delay);

    }

}


// ========================================
// WAIT FOR LIVE SERVER DATA
// ========================================

function waitForServer(version) {

    currentReport = null;

    updateAdvancedReportButtons();

    setConnectionStatus(

        "Waiting for Server",

        "loading"

    );

    setHidden("analyticsContent", true);

    setHidden("analyticsError", true);

    setHidden("analyticsLoading", false);

    setDisabled("refreshAnalyticsBtn", false);

    if (connectionTimer) return;

    connectionTimer = setTimeout(() => {

        connectionTimer = null;

        if (

            validSession(version)

            && !allLoaded()

        ) {

            showAnalyticsError(

                "Live server connection unavailable. Retry when online.",

                true

            );

        }

    }, ANALYTICS_CONFIG.connectionTimeoutMs);

}


// ========================================
// DEBOUNCED LIVE RENDER
// ========================================

function scheduleRender() {

    clearTimeout(renderTimer);

    if (!allLoaded()) return;

    currentReport = null;

    updateAdvancedReportButtons();

    const version = sessionVersion;

    renderTimer = setTimeout(() => {

        if (validSession(version)) {

            renderAnalytics();

        }

    }, ANALYTICS_CONFIG.renderDebounceMs);

}


// ========================================
// FIRESTORE REAL-TIME LISTENER
// ========================================

function listenToCollection(

    collectionName,

    key,

    version

) {

    const unsubscribe = onSnapshot(

        collection(db, collectionName),

        {

            includeMetadataChanges: true

        },

        snapshot => {

            if (!validSession(version)) return;

            if (

                snapshot.metadata.fromCache

                || snapshot.metadata.hasPendingWrites

            ) {

                ready[key] = false;

                waitForServer(version);

                return;

            }

            const records = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            switch (key) {

                case "goats":

                    goats = records;

                    break;

                case "bookings":

                    bookings = records;

                    break;

                case "requests":

                    requests = records;

                    break;

            }

            ready[key] = true;

            scheduleRender();

        },

        error => {

            if (!validSession(version)) return;

            const code = error.code || "unknown";

            const canRetry = [

                "unavailable",

                "deadline-exceeded",

                "aborted",

                "internal"

            ].includes(code);

            showAnalyticsError(

                "Unable to read live farm records: " + code,

                canRetry

            );

        }

    );

    listeners.push(unsubscribe);

}


// ========================================
// START ANALYTICS SERVICES
// ========================================

function startAnalytics(manual = true) {

    if (!isAdmin()) return;

    if (manual) {

        reconnectAttempts = 0;

    }

    stopListeners();

    const version = sessionVersion;

    currentReport = null;

    goats = [];

    bookings = [];

    requests = [];

    destroyCharts();

    advancedExportBusy = false;

    updateAdvancedReportButtons();

    showAdvancedExportMessage("");

    setHidden("analyticsLoading", false);

    setHidden("analyticsContent", true);

    setHidden("analyticsError", true);

    setDisabled("refreshAnalyticsBtn", true);

    setConnectionStatus(

        "Connecting...",

        "loading"

    );

    showMessage("");

    if (!navigator.onLine) {

        showAnalyticsError(

            "Internet connection unavailable.",

            false

        );

        return;

    }

    try {

        listenToCollection(

            ANALYTICS_COLLECTIONS.GOATS,

            "goats",

            version

        );

        listenToCollection(

            ANALYTICS_COLLECTIONS.BOOKINGS,

            "bookings",

            version

        );

        listenToCollection(

            ANALYTICS_COLLECTIONS.BOOKING_REQUESTS,

            "requests",

            version

        );

        waitForServer(version);

        void initializeAdvancedReports();

    } catch {

        showAnalyticsError(

            "Unable to initialize analytics.",

            false

        );

    }

}


// ========================================
// CLEAR PRIVATE DATA
// ========================================

function clearAnalyticsData() {

    stopListeners();

    destroyCharts();

    goats = [];

    bookings = [];

    requests = [];

    currentReport = null;

    reconnectAttempts = 0;

    advancedExportBusy = false;

    showAdvancedExportMessage("");

    updateAdvancedReportButtons();

    dateRange = {

        start: null,

        end: null,

        label: "All Time"

    };

    [

        "salesTableBody",

        "paymentsTableBody",

        "inventoryTableBody",

        "customersTableBody",

        "dataQualityPanel",

        "monthlyChartNote"

    ].forEach(id => {

        $(id)?.replaceChildren();

    });

    document.querySelectorAll(

        ".metric-card strong"

    ).forEach(element => {

        element.textContent = "—";

    });

    if ($("customerSearch")) {

        $("customerSearch").value = "";

    }

    if ($("datePreset")) {

        $("datePreset").value = "all";

    }

    updateDatePreset(false);

    setText(

        "activeDateRange",

        "Reporting Period: All Time"

    );

    setText("lastUpdated", "—");

    showMessage("");

    setHidden("analyticsContent", true);

    setHidden("analyticsApp", true);

}


// ========================================
// NAVIGATION EVENTS
// ========================================

document.querySelectorAll(

    "[data-analytics-page]"

).forEach(button => {

    button.addEventListener("click", () => {

        showPage(

            button.dataset.analyticsPage

        );

    });

});


// ========================================
// DATE FILTER EVENTS
// ========================================

on(

    "datePreset",

    "change",

    () => updateDatePreset(true)

);

on(

    "applyDateFilter",

    "click",

    applyDateFilter

);

on(

    "resetDateFilter",

    "click",

    () => {

        if ($("datePreset")) {

            $("datePreset").value = "all";

        }

        updateDatePreset(true);

    }

);


// ========================================
// CONNECTION EVENTS
// ========================================

on(

    "refreshAnalyticsBtn",

    "click",

    () => startAnalytics(true)

);

on(

    "retryAnalyticsBtn",

    "click",

    () => startAnalytics(true)

);

window.addEventListener("online", () => {

    if (isAdmin()) {

        startAnalytics(true);

    }

});

window.addEventListener("offline", () => {

    if (!isAdmin()) return;

    showAnalyticsError(

        "Internet connection unavailable. Reports will reconnect when online.",

        false

    );

});


// ========================================
// CUSTOMER SEARCH
// ========================================

on(

    "customerSearch",

    "input",

    () => {

        if (

            isAdmin()

            && allLoaded()

            && currentReport

        ) {

            renderCustomers(currentReport);

        }

    }

);


// ========================================
// STANDARD CSV AND PRINT BUTTONS
// ========================================

const reportActions = {

    exportSalesBtn: exportSales,

    downloadSalesReport: exportSales,

    exportPaymentsBtn: exportPayments,

    downloadPaymentReport: exportPayments,

    exportInventoryBtn: exportInventory,

    downloadInventoryReport: exportInventory,

    exportCustomersBtn: exportCustomers,

    downloadCustomerReport: exportCustomers,

    downloadSummaryReport: exportSummary,

    printReportBtn: printReport

};

for (const [id, action] of Object.entries(reportActions)) {

    on(

        id,

        "click",

        reportAction(action)

    );

}


// ========================================
// ADVANCED REPORT CLICK EVENTS
// ========================================

for (const button of getAdvancedReportButtons()) {

    button.disabled = true;

    button.addEventListener(

        "click",

        () => {

            handleAdvancedReport(button);

        }

    );

}


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(

    auth,

    user => {

        clearAnalyticsData();

        setHidden("authLoading", true);

        if (

            user

            && user.uid === ADMIN_UID

        ) {

            setHidden("accessDenied", true);

            setHidden("analyticsApp", false);

            showPage(

                ANALYTICS_CONFIG.defaultPage

            );

            startAnalytics(true);

        } else {

            setHidden("accessDenied", false);

            setHidden("analyticsApp", true);

        }

    },

    () => {

        clearAnalyticsData();

        setHidden("authLoading", true);

        setHidden("accessDenied", false);

    }

);


// ========================================
// PAGE RESTORATION
// ========================================

window.addEventListener(

    "pageshow",

    event => {

        if (!event.persisted) return;

        if (!isAdmin()) {

            clearAnalyticsData();

            setHidden("accessDenied", false);

        } else {

            startAnalytics(true);

        }

    }

);


// ========================================
// INITIALIZATION COMPLETE
// ========================================

console.log(

    "Sirohi Goat Farm Analytics v1.2.0 initialized."

);


// ========================================
// END OF ANALYTICS.JS
// VERSION 1.2.0
// PHASE 11 - STEP 11.8C
// ADVANCED BUSINESS REPORT INTEGRATION
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
