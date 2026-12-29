// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// ADVANCED BUSINESS REPORT EXPORT
// VERSION 1.0.0
// PHASE 11 - STEP 11.8A
// FILE: analytics-export.js
// ========================================

import {
    auth,
    ADMIN_UID,
    FARM_CONFIG,
    EXPORT_CONFIG,
    BOOKING_STATUS
} from "./analytics-config.js";


// ========================================
// SECURITY
// ========================================

function requireAdmin() {

    if (auth.currentUser?.uid !== ADMIN_UID) {

        throw new Error(

            "Unauthorized report access."

        );

    }

}


// ========================================
// CURRENCY CONVERSION
// ========================================

function toRupees(value) {

    if (!Number.isSafeInteger(value)) {

        throw new Error(

            "Invalid financial report amount."

        );

    }

    return value / 100;

}

function addAmounts(first, second) {

    const total = first + second;

    if (!Number.isSafeInteger(total)) {

        throw new Error(

            "Financial total exceeds safe limits."

        );

    }

    return total;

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

function indiaDateKey(value = new Date()) {

    const date = parseDate(value);

    if (!date) return "Not Recorded";

    return new Date(

        date.getTime() + 330 * 60 * 1000

    ).toISOString().slice(0, 10);

}

function formatDate(value) {

    const date = parseDate(value);

    if (!date) return "Not Recorded";

    return date.toLocaleString("en-IN", {

        timeZone: "Asia/Kolkata",

        dateStyle: "medium",

        timeStyle: "short"

    });

}

function inReportPeriod(value, range) {

    if (

        range.start === null

        && range.end === null

    ) {

        return true;

    }

    const date = parseDate(value);

    if (!date) return false;

    const timestamp = date.getTime();

    return (

        range.start === null

        || timestamp >= range.start

    ) && (

        range.end === null

        || timestamp < range.end

    );

}


// ========================================
// VALIDATE REPORT CONTEXT
// ========================================

function validateContext(report, range) {

    requireAdmin();

    if (

        !report

        || !Array.isArray(report.records)

        || !Array.isArray(report.filteredSales)

        || !range

        || typeof range.label !== "string"

    ) {

        throw new Error(

            "Live business reports are unavailable."

        );

    }

    for (const key of ["start", "end"]) {

        if (

            range[key] !== null

            && !Number.isFinite(range[key])

        ) {

            throw new Error(

                "Invalid reporting period."

            );

        }

    }

    if (

        range.start !== null

        && range.end !== null

        && range.start >= range.end

    ) {

        throw new Error(

            "Invalid report date range."

        );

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
// CSV FILE GENERATOR
// ========================================

function downloadCSV(name, headers, rows) {

    requireAdmin();

    if (!EXPORT_CONFIG.enabled) {

        throw new Error(

            "Report exports are disabled."

        );

    }

    if (!rows.length) {

        throw new Error(

            "No matching records available for export."

        );

    }

    const csv = [

        headers.map(csvCell).join(","),

        ...rows.map(row =>

            row.map(csvCell).join(",")

        )

    ].join("\r\n");

    const blob = new Blob(

        [

            "\uFEFF",

            csv

        ],

        {

            type: "text/csv;charset=utf-8;"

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

    return {

        success: true,

        reportName: name,

        records: rows.length

    };

}


// ========================================
// MONTHLY SALES SUMMARY
// ========================================

function exportMonthlySales(report, range) {

    validateContext(report, range);

    const months = new Map();

    let undatedSales = 0;

    let undatedCount = 0;

    for (const booking of report.filteredSales) {

        if (!booking.amounts) continue;

        const date = parseDate(

            booking.saleDate

        );

        if (!date) {

            undatedCount++;

            undatedSales = addAmounts(

                undatedSales,

                booking.amounts.price

            );

            continue;

        }

        const key = indiaDateKey(date).slice(0, 7);

        if (!months.has(key)) {

            months.set(key, {

                count: 0,

                sales: 0,

                received: 0,

                balance: 0

            });

        }

        const month = months.get(key);

        month.count++;

        month.sales = addAmounts(

            month.sales,

            booking.amounts.price

        );

        month.received = addAmounts(

            month.received,

            booking.amounts.received

        );

        month.balance = addAmounts(

            month.balance,

            booking.amounts.balance

        );

    }

    const rows = Array.from(months.entries())

        .sort(([first], [second]) =>

            first.localeCompare(second)

        )

        .map(([month, data]) => [

            month,

            data.count,

            toRupees(data.sales),

            toRupees(data.received),

            toRupees(data.balance),

            toRupees(

                Math.round(data.sales / data.count)

            ),

            range.label

        ]);

    if (undatedCount > 0) {

        rows.push([

            "Completion Date Not Recorded",

            undatedCount,

            toRupees(undatedSales),

            "Not Allocated",

            "Not Allocated",

            toRupees(

                Math.round(

                    undatedSales / undatedCount

                )

            ),

            range.label

        ]);

    }

    return downloadCSV(

        "Monthly-Sales-Summary",

        [

            "Sale Completion Month",

            "Completed Bookings",

            "Sales Value (INR)",

            "Cumulative Receipts Against Sales (INR)",

            "Current Balance Against Sales (INR)",

            "Average Sale Value (INR)",

            "Reporting Period"

        ],

        rows

    );

}


// ========================================
// OUTSTANDING PAYMENT REPORT
// ========================================

function exportOutstanding(report, range) {

    validateContext(report, range);

    const outstanding = report.records.filter(

        booking =>

            booking.amounts

            && booking.amounts.balance > 0

            && [

                BOOKING_STATUS.PENDING,

                BOOKING_STATUS.CONFIRMED,

                BOOKING_STATUS.COMPLETED

            ].includes(booking.status)

    );

    outstanding.sort((first, second) =>

        second.amounts.balance

        - first.amounts.balance

    );

    return downloadCSV(

        "Outstanding-Payments",

        [

            "Booking ID",

            "Customer Name",

            "Mobile Number",

            "Customer Location",

            "Goat Name",

            "Booking Date",

            "Booking Value (INR)",

            "Total Received (INR)",

            "Outstanding Balance (INR)",

            "Booking Status",

            "Payment Status",

            "Report Scope",

            "Snapshot Date"

        ],

        outstanding.map(booking => [

            booking.id,

            booking.customerName,

            booking.customerPhone,

            booking.customerLocation,

            booking.goatName,

            formatDate(booking.createdAt),

            toRupees(booking.amounts.price),

            toRupees(booking.amounts.received),

            toRupees(booking.amounts.balance),

            booking.status,

            booking.amounts.paymentStatus,

            "Current Outstanding Balances",

            indiaDateKey()

        ])

    );

}


// ========================================
// CANCELLATION REPORT
// ========================================

function exportCancellations(report, range) {

    validateContext(report, range);

    const cancelled = report.records.filter(

        booking =>

            booking.status === BOOKING_STATUS.CANCELLED

            && inReportPeriod(

                booking.cancellationDate

                ?? booking.cancelledAt,

                range

            )

    );

    return downloadCSV(

        "Cancellation-Report",

        [

            "Booking ID",

            "Customer Name",

            "Mobile Number",

            "Goat Name",

            "Booking Date",

            "Cancellation Date",

            "Booking Value (INR)",

            "Recorded Receipts (INR)",

            "Settlement Status",

            "Reporting Period"

        ],

        cancelled.map(booking => [

            booking.id,

            booking.customerName,

            booking.customerPhone,

            booking.goatName,

            formatDate(booking.createdAt),

            formatDate(

                booking.cancellationDate

                ?? booking.cancelledAt

            ),

            booking.amounts

                ? toRupees(booking.amounts.price)

                : "Review Required",

            booking.amounts

                ? toRupees(booking.amounts.received)

                : "Review Required",

            !booking.amounts

                ? "Invalid Financial Record"

                : booking.amounts.received > 0

                    ? "Refund Reconciliation Required"

                    : "No Recorded Receipts",

            range.label

        ])

    );

}


// ========================================
// COMPLETE BOOKING HISTORY REPORT
// ========================================

function exportBookingHistory(report, range) {

    validateContext(report, range);

    const records = report.records.filter(

        booking => inReportPeriod(

            booking.createdAt,

            range

        )

    );

    return downloadCSV(

        "Booking-History",

        [

            "Booking ID",

            "Request ID",

            "Booking Source",

            "Customer Name",

            "Mobile Number",

            "Customer Location",

            "Goat Name",

            "Booking Value (INR)",

            "Advance Amount (INR)",

            "Total Received (INR)",

            "Remaining Booking Balance (INR)",

            "Payment Status",

            "Booking Status",

            "Booking Created",

            "Sale Completed",

            "Booking Cancelled",

            "Transportation",

            "Data Quality",

            "Reporting Period"

        ],

        records.map(booking => [

            booking.id,

            booking.requestId || "",

            booking.source || "Not Recorded",

            booking.customerName,

            booking.customerPhone,

            booking.customerLocation,

            booking.goatName,

            booking.amounts

                ? toRupees(booking.amounts.price)

                : "Unavailable",

            booking.amounts

                ? toRupees(booking.amounts.advance)

                : "Unavailable",

            booking.amounts

                ? toRupees(booking.amounts.received)

                : "Unavailable",

            booking.status === BOOKING_STATUS.CANCELLED

                ? "Not Applicable"

                : booking.amounts

                    ? toRupees(booking.amounts.balance)

                    : "Unavailable",

            booking.amounts

                ? booking.amounts.paymentStatus

                : "Review Required",

            booking.status,

            formatDate(booking.createdAt),

            formatDate(booking.completedAt),

            formatDate(booking.cancelledAt),

            booking.transportMethod || "",

            !booking.amounts

                ? "Invalid Financial Record"

                : booking.paymentHistory?.inconsistent

                    ? "Payment History Review Required"

                    : booking.paymentHistory?.undatedAmount > 0

                        ? "Payment Dates Missing"

                        : "Amounts Validated",

            range.label

        ])

    );

}


// ========================================
// ADVANCED REPORT ROUTER
// ========================================

const REPORT_HANDLERS = Object.freeze({

    monthlySales: exportMonthlySales,

    outstanding: exportOutstanding,

    cancellations: exportCancellations,

    bookingHistory: exportBookingHistory

});

function exportAdvancedReport(type, report, range) {

    validateContext(report, range);

    if (!Object.hasOwn(REPORT_HANDLERS, type)) {

        throw new Error("Invalid report type.");

    }

    return REPORT_HANDLERS[type](

        report,

        range

    );

}


// ========================================
// MODULE EXPORTS
// ========================================

export {

    exportAdvancedReport,

    exportMonthlySales,

    exportOutstanding,

    exportCancellations,

    exportBookingHistory

};


// ========================================
// INITIALIZATION COMPLETE
// ========================================

console.log(

    FARM_CONFIG.shortName

    + " Advanced Reports v1.0.0 initialized."

);


// ========================================
// END OF ANALYTICS-EXPORT.JS
// VERSION 1.0.0
// PHASE 11 - STEP 11.8A
// ========================================
