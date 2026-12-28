// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// BUSINESS ANALYTICS ENGINE
// VERSION 1.0.0
// PHASE 11 - STEP 11.5
// FILE: analytics.js
// ========================================

import {
    auth,
    db,
    ADMIN_UID,
    FARM_CONFIG,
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
// GLOBAL CONFIGURATION
// ========================================

validateAnalyticsConfig();

const $ = id => document.getElementById(id);

const TIMEZONE = "Asia/Kolkata";

const IST_OFFSET = 330 * 60 * 1000;

const DAY_MS = 86400000;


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

let sessionVersion = 0;

let activePage = "overviewPage";

let currentReport = null;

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

function allLoaded() {

    return ready.goats

        && ready.bookings

        && ready.requests;

}

function validSession(version) {

    return isAdmin()

        && sessionVersion === version;

}

function requireReport() {

    requireAdmin();

    if (!allLoaded() || !currentReport) {

        throw new Error(
            "Business reports are not ready."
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

function showMessage(

    message,

    type = "success"

) {

    const element = $("analyticsMessage");

    if (!element) return;

    element.textContent = message;

    element.className = type;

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

    if (!validAmount(value)) {

        return null;

    }

    return Math.round(value * 100);

}

function toRupees(value) {

    return value / 100;

}

function money(value) {

    if (!Number.isFinite(value)) {

        return "Unavailable";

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

function formatNumber(value) {

    return new Intl.NumberFormat(

        "en-IN"

    ).format(value);

}

function sum(values) {

    return values.reduce(

        (total, value) => total + value,

        0

    );

}

function isActiveBooking(booking) {

    return ACTIVE_BOOKING_STATUS.includes(

        booking.status

    );

}


// ========================================
// BOOKING FINANCIAL VALIDATION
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

        paymentStatus

    };

}


// ========================================
// DATE CONVERSION
// ========================================

function parseDate(value) {

    try {

        if (!value) return null;

        if (typeof value.toDate === "function") {

            const date = value.toDate();

            return Number.isFinite(date.getTime())

                ? date

                : null;

        }

        if (

            !(value instanceof Date)

            && typeof value !== "string"

        ) {

            return null;

        }

        if (

            typeof value === "string"

            && !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)

        ) {

            return null;

        }

        const date = new Date(value);

        return Number.isFinite(date.getTime())

            ? date

            : null;

    } catch {

        return null;

    }

}

function formatDate(value) {

    const date = parseDate(value);

    if (!date) return "Date unavailable";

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

    if (!date) return "Unavailable";

    return date.toLocaleString(

        "en-IN",

        {

            timeZone: TIMEZONE,

            dateStyle: "medium",

            timeStyle: "short"

        }

    );

}


// ========================================
// INDIAN DATE HELPERS
// ========================================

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

        throw new Error("Invalid date.");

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
// REPORT DATE FILTERING
// ========================================

function inDateRange(value) {

    const date = parseDate(value);

    if (

        dateRange.start === null

        && dateRange.end === null

    ) {

        return true;

    }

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

function getSaleDate(booking) {

    // Only use a dedicated completion timestamp.
    // Do not invent historical sale dates.

    return parseDate(booking.completedAt);

}


// ========================================
// DATE PRESETS
// ========================================

function updateDatePreset() {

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

            const utcDay = new Date(

                today + "T00:00:00Z"

            ).getUTCDay();

            const daysSinceMonday =

                (utcDay + 6) % 7;

            start = shiftDateKey(

                today,

                -daysSinceMonday

            );

            break;

        }

        case "month":

            start = monthStart(year, month);

            break;

        case "last-month":

            start = monthStart(

                year,

                month - 1

            );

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

}


// ========================================
// APPLY DATE FILTER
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

            const startKey =

                $("startDate")?.value;

            const endKey =

                $("endDate")?.value;

            const start = dateKeyToUTC(startKey);

            const lastDay = dateKeyToUTC(endKey);

            if (

                start === null

                || lastDay === null

                || start > lastDay

            ) {

                throw new Error(

                    "Select a valid start and end date."

                );

            }

            dateRange = {

                start,

                end: lastDay + DAY_MS,

                label: `${startKey} to ${endKey}`

            };

        }

        setText(

            "activeDateRange",

            "Reporting Period: " + dateRange.label

        );

        renderAnalytics();

    } catch (error) {

        showMessage(error.message, "error");

    }

}


// ========================================
// NORMALIZE CUSTOMER MOBILE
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

function analyzePaymentHistory(

    booking,

    amounts

) {

    const entries = Array.isArray(

        booking.payments

    ) ? booking.payments : [];

    let datedTotal = 0;

    let periodTotal = 0;

    let missingDates = 0;

    for (const payment of entries) {

        const amount = toPaise(

            payment?.amount

        );

        if (amount === null) continue;

        const date = parseDate(

            payment?.date

        );

        if (!date) {

            missingDates += amount;

            continue;

        }

        datedTotal += amount;

        if (inDateRange(date)) {

            periodTotal += amount;

        }

    }

    // Do not trust an inconsistent transaction
    // history for date-specific reports.

    const inconsistent =

        datedTotal + missingDates

        > amounts.received;

    const undatedAmount = Math.max(

        0,

        amounts.received - datedTotal

    );

    const filtered = dateRange.start !== null

        || dateRange.end !== null;

    return {

        received: filtered

            ? inconsistent ? 0 : periodTotal

            : amounts.received,

        undatedAmount,

        inconsistent

    };

}


// ========================================
// BUILD CUSTOMER REPORT
// ========================================

function buildCustomers(records) {

    const customers = new Map();

    for (const booking of records) {

        if (

            booking.status ===

            BOOKING_STATUS.CANCELLED

        ) continue;

        const phone = normalizePhone(

            booking.customerPhone

        );

        const key = phone

            || `booking_${booking.id}`;

        if (!customers.has(key)) {

            customers.set(key, {

                name: booking.customerName

                    || "Unknown Customer",

                phone: phone || "Unavailable",

                bookings: 0,

                received: 0,

                outstanding: 0

            });

        }

        const customer = customers.get(key);

        customer.bookings++;

        if (booking.amounts) {

            customer.received +=

                booking.paymentHistory.received;

            if (isActiveBooking(booking)) {

                customer.outstanding +=

                    booking.amounts.balance;

            }

        }

    }

    return Array.from(customers.values())

        .sort((a, b) =>

            b.outstanding - a.outstanding

            || a.name.localeCompare(b.name)

        );

}


// ========================================
// BUILD ANALYTICS REPORT
// ========================================

function buildReport() {

    const records = bookings.map(booking => {

        const amounts = getBookingAmounts(

            booking

        );

        return {

            ...booking,

            amounts,

            saleDate: getSaleDate(booking),

            paymentHistory: amounts

                ? analyzePaymentHistory(

                    booking,

                    amounts

                )

                : null

        };

    });

    const invalidRecords = records.filter(

        booking => !booking.amounts

    );

    const validRecords = records.filter(

        booking => booking.amounts

    );

    const completed = validRecords.filter(

        booking =>

            booking.status === BOOKING_STATUS.COMPLETED

    );

    const filteredSales = completed.filter(

        booking => inDateRange(booking.saleDate)

    );

    const filteredBookings = records.filter(

        booking => inDateRange(booking.createdAt)

    );

    const activeBookings = validRecords.filter(

        booking => isActiveBooking(booking)

    );

    const cancelled = filteredBookings.filter(

        booking =>

            booking.status === BOOKING_STATUS.CANCELLED

    );

    const allCancelled = validRecords.filter(

        booking =>

            booking.status === BOOKING_STATUS.CANCELLED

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

        activeBookings.map(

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

    const customers = buildCustomers(

        records

    );

    return {

        records,

        filteredSales,

        filteredBookings,

        paymentRecords,

        activeBookings,

        customers,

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

            : 0,

        conversionRate: filteredRequests.length

            ? approvedRequests

                / filteredRequests.length

                * 100

            : 0,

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

            undatedPayments: sum(

                paymentRecords.map(

                    booking =>

                        booking.paymentHistory.undatedAmount

                )

            ),

            inconsistentPayments: paymentRecords.filter(

                booking =>

                    booking.paymentHistory.inconsistent

            ).length,

            invalidInventoryPrices: available.filter(

                goat => toPaise(goat.price) === null

            ).length

        }

    };

}


// ========================================
// RENDER OVERVIEW
// ========================================

function renderOverview(report) {

    setText(

        "totalSalesValue",

        money(toRupees(report.salesValue))

    );

    setText(

        "totalPaymentsReceived",

        money(toRupees(report.received))

    );

    setText(

        "totalOutstanding",

        money(toRupees(report.outstanding))

    );

    setText(

        "availableStockValue",

        money(toRupees(report.stockValue))

    );

    setText(

        "totalGoatsSold",

        formatNumber(report.salesCount)

    );

    setText(

        "averageSellingPrice",

        money(toRupees(report.averageSale))

    );

    setText(

        "conversionRate",

        report.conversionRate.toFixed(1) + "%"

    );

    setText(

        "cancelledBookings",

        formatNumber(report.cancelledCount)

    );

}


// ========================================
// SAFE TABLE RENDERING
// ========================================

function renderTable(

    id,

    rows,

    columns

) {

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

            cell.textContent =

                String(value ?? "—");

        }

    }

}


// ========================================
// RENDER SALES REPORT
// ========================================

function renderSales(report) {

    setText(

        "salesReportTotal",

        money(toRupees(report.salesValue))

    );

    setText(

        "salesReportCount",

        report.salesCount

    );

    setText(

        "salesReportAverage",

        money(toRupees(report.averageSale))

    );

    renderTable(

        "salesTableBody",

        report.filteredSales.map(booking => [

            booking.id,

            formatDate(booking.saleDate),

            booking.goatName,

            booking.customerName,

            money(toRupees(booking.amounts.price)),

            money(toRupees(booking.amounts.received))

        ]),

        6

    );

}


// ========================================
// RENDER PAYMENT REPORT
// ========================================

function renderPayments(report) {

    setText(

        "paymentReportReceived",

        money(toRupees(report.received))

    );

    setText(

        "paymentReportAdvance",

        money(toRupees(report.advance))

    );

    setText(

        "paymentReportBalance",

        money(toRupees(report.outstanding))

    );

    setText(

        "cancelledPaymentAmount",

        money(toRupees(report.cancelledPayments))

    );

    renderTable(

        "paymentsTableBody",

        report.paymentRecords.map(booking => [

            booking.id,

            booking.customerName,

            booking.goatName,

            money(toRupees(booking.amounts.price)),

            money(toRupees(booking.amounts.received)),

            money(toRupees(booking.amounts.balance)),

            booking.amounts.paymentStatus

        ]),

        7

    );

}


// ========================================
// RENDER INVENTORY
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
// FILTER CUSTOMER ACCOUNTS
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
// RENDER CUSTOMER REPORT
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

        money(toRupees(report.outstanding))

    );

    renderTable(

        "customersTableBody",

        getFilteredCustomers(report).map(customer => [

            customer.name,

            customer.phone,

            customer.bookings,

            money(toRupees(customer.received)),

            money(toRupees(customer.outstanding))

        ]),

        5

    );

}


// ========================================
// REPORT SCOPE LABELS
// ========================================

function updateReportScope() {

    const labels = {

        totalOutstanding:

            "Outstanding Payments — Current",

        paymentReportBalance:

            "Outstanding Balance — Current",

        paymentReportAdvance:

            "Recorded Advances — All Time",

        cancelledPaymentAmount:

            "Cancelled Payments — All Time",

        customerOutstanding:

            "Outstanding Payments — Current",

        totalCustomers:

            "Unique Customers — All Time"

    };

    for (const [id, text] of Object.entries(labels)) {

        const label = $(id)

            ?.closest(".metric-card")

            ?.querySelector("span");

        if (label) {

            label.textContent = text;

        }

    }

    const paymentTitle = $("paymentsTableBody")

        ?.closest(".report-panel")

        ?.querySelector("h2");

    if (paymentTitle) {

        paymentTitle.textContent =

            "Current Customer Payment Records";

    }

}


// ========================================
// DATA QUALITY WARNINGS
// ========================================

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

    title.textContent = "Reporting Notes";

    panel.appendChild(title);

    const notes = [

        "Inventory and outstanding balances are current figures.",

        "Customer counts and recorded advances cover all time.",

        "Payment totals use recorded payment dates when a date filter is active.",

        "Cancelled booking receipts are shown separately and are not net of refunds."

    ];

    if (report.quality.missingSaleDates) {

        notes.push(

            `${report.quality.missingSaleDates} completed bookings lack a reliable completion date. They are included in all-time sales but excluded from date-specific sales and monthly charts.`

        );

    }

    if (report.quality.undatedPayments > 0) {

        notes.push(

            `${money(toRupees(report.quality.undatedPayments))} in recorded payments lacks reliable payment dates.`

        );

    }

    if (report.quality.invalidRecords) {

        notes.push(

            `${report.quality.invalidRecords} bookings contain invalid financial records and are excluded from monetary calculations.`

        );

    }

    if (report.quality.inconsistentPayments) {

        notes.push(

            `${report.quality.inconsistentPayments} bookings have inconsistent payment histories. Their transaction histories are excluded from date-specific receipts.`

        );

    }

    if (report.quality.invalidInventoryPrices) {

        notes.push(

            `${report.quality.invalidInventoryPrices} available goats have invalid prices and are excluded from stock valuation.`

        );

    }

    for (const note of notes) {

        const paragraph = document.createElement("p");

        paragraph.textContent = note;

        paragraph.style.marginBottom = "10px";

        panel.appendChild(paragraph);

    }

}


// ========================================
// LOAD CHART.JS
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

                new Error("Unable to load chart library.")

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
// DESTROY EXISTING CHARTS
// ========================================

function destroyCharts() {

    Object.values(charts).forEach(chart => {

        try {

            chart.destroy();

        } catch {

            // Optional chart cleanup.

        }

    });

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

        const monthKey = date.toISOString().slice(0, 7);

        months.push({

            key: monthKey,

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

    for (const booking of report.filteredSales) {

        if (!booking.saleDate) continue;

        const key = indiaDateKey(

            booking.saleDate

        ).slice(0, 7);

        const item = months.find(

            month => month.key === key

        );

        if (item) {

            item.total += booking.amounts.price;

        }

    }

    return {

        labels: months.map(item => item.label),

        values: months.map(item =>

            toRupees(item.total)

        )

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

    const existing = charts[id];

    if (existing) {

        existing.destroy();

    }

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

                            : formatNumber(value);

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

                        : formatNumber(Number(value))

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

                    borderWidth: 1,

                    borderColor: "#ffffff",

                    borderRadius: isBar ? 5 : 0

                }]

            },

            options

        }

    );

}


// ========================================
// RENDER ALL CHARTS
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

        if (validSession(version)) {

            showMessage(

                "Charts unavailable. Financial reports and tables remain accessible.",

                "error"

            );

        }

    }

}


// ========================================
// CSV FORMULA INJECTION PROTECTION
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
// DOWNLOAD CSV
// ========================================

function downloadCSV(

    name,

    headers,

    rows

) {

    requireReport();

    const lines = [

        headers.map(csvCell).join(","),

        ...rows.map(row =>

            row.map(csvCell).join(",")

        )

    ];

    const csv =

        "\uFEFF" +

        lines.join("\r\n");

    const blob = new Blob(

        [csv],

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

        "Report exported successfully."

    );

}


// ========================================
// EXPORT SALES REPORT
// ========================================

function exportSales() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.SALES,

        REPORT_HEADERS.SALES,

        currentReport.filteredSales.map(booking => [

            booking.id,

            booking.saleDate

                ? indiaDateKey(booking.saleDate)

                : "Date unavailable",

            booking.goatName,

            booking.customerName,

            toRupees(booking.amounts.price),

            toRupees(booking.amounts.received),

            booking.status

        ])

    );

}


// ========================================
// EXPORT PAYMENT REPORT
// ========================================

function exportPayments() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.PAYMENTS,

        [

            ...REPORT_HEADERS.PAYMENTS,

            "Received in Reporting Period (INR)",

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

            toRupees(booking.paymentHistory.received),

            dateRange.label

        ])

    );

}


// ========================================
// EXPORT INVENTORY REPORT
// ========================================

function exportInventory() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.INVENTORY,

        REPORT_HEADERS.INVENTORY,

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

            goat.status

        ])

    );

}


// ========================================
// EXPORT CUSTOMER REPORT
// ========================================

function exportCustomers() {

    requireReport();

    downloadCSV(

        REPORT_NAMES.CUSTOMERS,

        REPORT_HEADERS.CUSTOMERS,

        getFilteredCustomers(currentReport)

            .map(customer => [

                customer.name,

                customer.phone,

                customer.bookings,

                toRupees(customer.received),

                toRupees(customer.outstanding)

            ])

    );

}


// ========================================
// EXPORT BUSINESS SUMMARY
// ========================================

function exportSummary() {

    requireReport();

    const report = currentReport;

    downloadCSV(

        REPORT_NAMES.SUMMARY,

        REPORT_HEADERS.SUMMARY,

        [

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

                toRupees(report.averageSale),

                dateRange.label

            ],

            [

                "Booking Approval Rate (%)",

                Number(report.conversionRate.toFixed(2)),

                dateRange.label

            ],

            [

                "Cancelled Booking Payments",

                toRupees(report.cancelledPayments),

                "All Time — Refund Review Required"

            ],

            [

                "Completed Bookings Without Sale Date",

                report.quality.missingSaleDates,

                "All Time"

            ],

            [

                "Payments Without Reliable Dates",

                toRupees(report.quality.undatedPayments),

                "All Time"

            ],

            [

                "Invalid Financial Records",

                report.quality.invalidRecords,

                "All Time"

            ]

        ]

    );

}


// ========================================
// SAFE REPORT ACTION
// ========================================

function reportAction(handler) {

    return () => {

        try {

            handler();

        } catch (error) {

            showMessage(

                error.message,

                "error"

            );

        }

    };

}


// ========================================
// ANALYTICS NAVIGATION
// ========================================

function showPage(pageId) {

    if (!isAdmin()) return;

    const target = $(pageId);

    if (

        !target

        || !target.classList.contains(

            "analytics-page"

        )

    ) return;

    activePage = pageId;

    document.querySelectorAll(

        ".analytics-page"

    ).forEach(page => {

        page.hidden = page.id !== pageId;

    });

    document.querySelectorAll(

        "[data-analytics-page]"

    ).forEach(button => {

        const active =

            button.dataset.analyticsPage === pageId;

        button.classList.toggle(

            "active",

            active

        );

        button.setAttribute(

            "aria-pressed",

            String(active)

        );

    });

    if (pageId === "overviewPage") {

        requestAnimationFrame(() => {

            Object.values(charts).forEach(chart => {

                chart.resize();

            });

        });

    }

}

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
// PRINT BUSINESS OVERVIEW
// ========================================

function printReport() {

    requireReport();

    showPage("overviewPage");

    requestAnimationFrame(() => {

        if (!isAdmin()) return;

        Object.values(charts).forEach(chart => {

            chart.resize();

        });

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

        setDisabled(

            "refreshAnalyticsBtn",

            false

        );

        clearTimeout(connectionTimer);

        connectionTimer = null;

        void renderCharts(currentReport);

    } catch (error) {

        console.error(

            "Analytics calculation failed."

        );

        showAnalyticsError(

            "Unable to calculate business reports."

        );

    }

}


// ========================================
// CONNECTION STATUS
// ========================================

function setConnectionStatus(

    message,

    type = ""

) {

    const element = $("connectionStatus");

    if (!element) return;

    element.textContent = message;

    element.className =

        `connection-status ${type}`;

}


// ========================================
// SHOW ANALYTICS ERROR
// ========================================

function showAnalyticsError(message) {

    currentReport = null;

    clearTimeout(renderTimer);

    clearTimeout(connectionTimer);

    renderTimer = null;

    connectionTimer = null;

    setHidden("analyticsLoading", true);

    setHidden("analyticsContent", true);

    setHidden("analyticsError", false);

    setText("analyticsErrorMessage", message);

    setConnectionStatus(

        "Connection Failed",

        "error"

    );

    setDisabled(

        "refreshAnalyticsBtn",

        false

    );

}


// ========================================
// DEBOUNCED RENDER
// ========================================

function scheduleRender() {

    clearTimeout(renderTimer);

    if (!allLoaded()) return;

    const version = sessionVersion;

    renderTimer = setTimeout(() => {

        if (validSession(version)) {

            renderAnalytics();

        }

    }, ANALYTICS_CONFIG.renderDebounceMs);

}


// ========================================
// STOP FIREBASE LISTENERS
// ========================================

function stopListeners() {

    sessionVersion++;

    listeners.forEach(unsubscribe => {

        try {

            unsubscribe();

        } catch {

            // Listener already closed.

        }

    });

    listeners = [];

    clearTimeout(renderTimer);

    clearTimeout(connectionTimer);

    renderTimer = null;

    connectionTimer = null;

    ready = {

        goats: false,

        bookings: false,

        requests: false

    };

}


// ========================================
// ATTACH FIRESTORE LISTENER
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

                currentReport = null;

                setConnectionStatus(

                    "Waiting for Server",

                    "loading"

                );

                setHidden("analyticsContent", true);

                setHidden("analyticsLoading", false);

                return;

            }

            const records = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            if (key === "goats") {

                goats = records;

            }

            if (key === "bookings") {

                bookings = records;

            }

            if (key === "requests") {

                requests = records;

            }

            ready[key] = true;

            scheduleRender();

        },

        error => {

            if (!validSession(version)) return;

            ready[key] = false;

            stopListeners();

            showAnalyticsError(

                "Unable to read farm records. " +

                (error.code || "Connection error")

            );

        }

    );

    listeners.push(unsubscribe);

}


// ========================================
// START ANALYTICS SERVICES
// ========================================

function startAnalytics() {

    if (!isAdmin()) return;

    stopListeners();

    const version = sessionVersion;

    currentReport = null;

    goats = [];

    bookings = [];

    requests = [];

    destroyCharts();

    setHidden("analyticsLoading", false);

    setHidden("analyticsContent", true);

    setHidden("analyticsError", true);

    setDisabled("refreshAnalyticsBtn", true);

    setConnectionStatus(

        "Connecting...",

        "loading"

    );

    showMessage("");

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

        connectionTimer = setTimeout(() => {

            if (

                validSession(version)

                && !allLoaded()

            ) {

                stopListeners();

                showAnalyticsError(

                    "Connection timed out. Please try again."

                );

            }

        }, ANALYTICS_CONFIG.connectionTimeoutMs);

    } catch {

        stopListeners();

        showAnalyticsError(

            "Unable to initialize analytics."

        );

    }

}


// ========================================
// CLEAR PRIVATE ANALYTICS DATA
// ========================================

function clearAnalyticsData() {

    stopListeners();

    destroyCharts();

    goats = [];

    bookings = [];

    requests = [];

    currentReport = null;

    [

        "salesTableBody",

        "paymentsTableBody",

        "inventoryTableBody",

        "customersTableBody",

        "dataQualityPanel"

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

    setText("lastUpdated", "—");

    showMessage("");

    setHidden("analyticsContent", true);

    setHidden("analyticsApp", true);

}


// ========================================
// DATE FILTER EVENTS
// ========================================

on(

    "datePreset",

    "change",

    updateDatePreset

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

        updateDatePreset();

        applyDateFilter();

    }

);


// ========================================
// REFRESH EVENTS
// ========================================

on(

    "refreshAnalyticsBtn",

    "click",

    startAnalytics

);

on(

    "retryAnalyticsBtn",

    "click",

    startAnalytics

);


// ========================================
// CUSTOMER SEARCH EVENT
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
// SALES EXPORT EVENTS
// ========================================

on(

    "exportSalesBtn",

    "click",

    reportAction(exportSales)

);

on(

    "downloadSalesReport",

    "click",

    reportAction(exportSales)

);


// ========================================
// PAYMENT EXPORT EVENTS
// ========================================

on(

    "exportPaymentsBtn",

    "click",

    reportAction(exportPayments)

);

on(

    "downloadPaymentReport",

    "click",

    reportAction(exportPayments)

);


// ========================================
// INVENTORY EXPORT EVENTS
// ========================================

on(

    "exportInventoryBtn",

    "click",

    reportAction(exportInventory)

);

on(

    "downloadInventoryReport",

    "click",

    reportAction(exportInventory)

);


// ========================================
// CUSTOMER EXPORT EVENTS
// ========================================

on(

    "exportCustomersBtn",

    "click",

    reportAction(exportCustomers)

);

on(

    "downloadCustomerReport",

    "click",

    reportAction(exportCustomers)

);


// ========================================
// SUMMARY AND PRINT EVENTS
// ========================================

on(

    "downloadSummaryReport",

    "click",

    reportAction(exportSummary)

);

on(

    "printReportBtn",

    "click",

    reportAction(printReport)

);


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

            updateDatePreset();

            showPage(

                ANALYTICS_CONFIG.defaultPage

            );

            startAnalytics();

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
// PAGE RESTORATION SECURITY
// ========================================

window.addEventListener(

    "pageshow",

    event => {

        if (!event.persisted) return;

        if (!isAdmin()) {

            clearAnalyticsData();

            setHidden("accessDenied", false);

        } else {

            startAnalytics();

        }

    }

);


// ========================================
// END OF ANALYTICS.JS
// VERSION 1.0.0
// PHASE 11 - STEP 11.5
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
