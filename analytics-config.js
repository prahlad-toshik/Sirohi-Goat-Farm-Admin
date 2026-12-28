// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// BUSINESS ANALYTICS CONFIGURATION
// VERSION 1.0.0
// PHASE 11 - STEP 11.4
// FILE: analytics-config.js
// ========================================


// ========================================
// EXISTING FIREBASE CONFIGURATION
// ========================================

import {
    app,
    auth,
    db,
    ADMIN_UID,
    COLLECTIONS
} from "./firebase-config.js";


// ========================================
// FARM INFORMATION
// ========================================

const FARM_CONFIG = Object.freeze({

    name: "Sirohi Goat Farm & Breeding Setup",

    shortName: "Sirohi Goat Farm",

    owner: "Er. P. K. Toshik",

    location: "Bhanwata, Ajmer, Rajasthan",

    website: "https://sirohigoats.com/",

    phone: "+918619535133",

    whatsapp: "918619535133",

    slogan: "शुद्ध सिरोही • भरोसेमंद ब्रीडिंग",

    currency: "INR",

    locale: "en-IN",

    timezone: "Asia/Kolkata"

});


// ========================================
// ANALYTICS APPLICATION CONFIGURATION
// ========================================

const ANALYTICS_CONFIG = Object.freeze({

    enabled: true,

    version: "1.0.0",

    phase: "11",

    applicationName:
        "Sirohi Goat Farm Business Analytics",

    adminOnly: true,

    readOnly: true,

    realtimeUpdates: true,

    defaultPage: "overviewPage",

    defaultPeriod: "all",

    chartMonths: 12,

    renderDebounceMs: 200,

    connectionTimeoutMs: 20000,

    adminPage: "./admin.html"

});


// ========================================
// FIRESTORE COLLECTION MAPPINGS
// ========================================

const ANALYTICS_COLLECTIONS = Object.freeze({

    GOATS: COLLECTIONS.GOATS,

    BOOKINGS: COLLECTIONS.BOOKINGS,

    BOOKING_REQUESTS:
        COLLECTIONS.BOOKING_REQUESTS,

    NOTIFICATION_LOGS:
        COLLECTIONS.NOTIFICATION_LOGS

});


// ========================================
// GOAT INVENTORY STATUS
// ========================================

const GOAT_STATUS = Object.freeze({

    AVAILABLE: "Available",

    BOOKED: "Booked",

    SOLD: "Sold"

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
// ONLINE REQUEST STATUS
// ========================================

const REQUEST_STATUS = Object.freeze({

    PENDING: "Pending Approval",

    APPROVED: "Approved",

    REJECTED: "Rejected"

});


// ========================================
// PAYMENT STATUS
// ========================================

const PAYMENT_STATUS = Object.freeze({

    UNPAID: "Unpaid",

    PARTIAL: "Partially Paid",

    PAID: "Paid"

});


// ========================================
// ACTIVE BOOKING STATUS
// ========================================

const ACTIVE_BOOKING_STATUS = Object.freeze([

    BOOKING_STATUS.PENDING,

    BOOKING_STATUS.CONFIRMED

]);


// ========================================
// GOAT GENDER
// ========================================

const GOAT_GENDER = Object.freeze({

    MALE: "Male",

    FEMALE: "Female"

});


// ========================================
// FINANCIAL REPORTING CONFIGURATION
// ========================================

const FINANCIAL_CONFIG = Object.freeze({

    currency: "INR",

    currencySymbol: "₹",

    locale: "en-IN",

    decimalPlaces: 2,

    minimumFractionDigits: 0,

    maximumFractionDigits: 2,

    currencyScale: 100,

    // Completed bookings represent sales.

    salesStatus: BOOKING_STATUS.COMPLETED,

    // Exclude cancelled bookings from active
    // customer outstanding balances.

    excludeCancelledFromOutstanding: true,

    // Cancelled booking payments require
    // separate refund reconciliation.

    separateCancelledPayments: true,

    // Inventory value is current inventory,
    // independent of historical date filters.

    inventoryUsesCurrentStock: true,

    // Never assume advanceAmount is additional
    // to totalReceived.

    receivedAmountField: "totalReceived",

    legacyReceivedAmountField: "advanceAmount",

    bookingPriceField: "goatPrice",

    inventoryPriceField: "price",

    // Profit reporting requires expense data.

    profitCalculationEnabled: false,

    expenseTrackingEnabled: false,

    refundTrackingEnabled: false,

    taxCalculationEnabled: false

});


// ========================================
// DATE REPORTING POLICY
// ========================================

const DATE_CONFIG = Object.freeze({

    timezone: FARM_CONFIG.timezone,

    locale: FARM_CONFIG.locale,

    weekStartsOn: 1,

    defaultPreset: "all",

    bookingCreatedField: "createdAt",

    bookingUpdatedField: "updatedAt",

    bookingCompletedField: "completedAt",

    requestCreatedField: "createdAt",

    paymentArrayField: "payments",

    paymentDateField: "date",

    paymentAmountField: "amount",

    // Do not silently treat updatedAt
    // as the actual sale completion date.

    allowUpdatedAtAsSaleDate: false,

    allowCreatedAtAsSaleDate: false,

    // Report undated historical records
    // separately when date filtering.

    includeUndatedRecordsInAllTime: true,

    includeUndatedRecordsInDateRange: false,

    // Historical payments without timestamps
    // must not be assigned artificial dates.

    allowEstimatedPaymentDates: false

});


// ========================================
// REPORTING PERIOD OPTIONS
// ========================================

const REPORT_PERIODS = Object.freeze({

    ALL: "all",

    TODAY: "today",

    WEEK: "week",

    MONTH: "month",

    LAST_MONTH: "last-month",

    YEAR: "year",

    CUSTOM: "custom"

});


// ========================================
// MONTH LABELS
// ========================================

const MONTH_NAMES = Object.freeze([

    "January",

    "February",

    "March",

    "April",

    "May",

    "June",

    "July",

    "August",

    "September",

    "October",

    "November",

    "December"

]);

const SHORT_MONTH_NAMES = Object.freeze([

    "Jan",

    "Feb",

    "Mar",

    "Apr",

    "May",

    "Jun",

    "Jul",

    "Aug",

    "Sep",

    "Oct",

    "Nov",

    "Dec"

]);


// ========================================
// BRAND AND CHART COLORS
// ========================================

const THEME_COLORS = Object.freeze({

    primary: "#14532d",

    primaryDark: "#052e16",

    primaryLight: "#dcfce7",

    gold: "#d4af37",

    green: "#15803d",

    blue: "#2563eb",

    orange: "#d97706",

    red: "#dc2626",

    purple: "#7c3aed",

    grey: "#64748b",

    text: "#1e293b",

    grid: "#e2e8f0",

    white: "#ffffff"

});


// ========================================
// CHART.JS CONFIGURATION
// ========================================

const CHART_CONFIG = Object.freeze({

    enabled: true,

    // Pinned Chart.js version.
    // Load separately from Firebase.

    libraryURL:
        "https://cdn.jsdelivr.net/npm/chart.js@4.4.9/dist/chart.umd.min.js",

    responsive: true,

    maintainAspectRatio: false,

    animationDuration: 500,

    defaultFontFamily:

        '-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',

    defaultFontSize: 12,

    legendPosition: "bottom",

    borderWidth: 2,

    salesChartType: "bar",

    inventoryChartType: "doughnut",

    paymentsChartType: "doughnut",

    bookingsChartType: "bar",

    salesColor: THEME_COLORS.green,

    salesBorderColor: THEME_COLORS.primary

});


// ========================================
// INVENTORY CHART COLORS
// ========================================

const INVENTORY_CHART_COLORS = Object.freeze([

    THEME_COLORS.green,

    THEME_COLORS.orange,

    THEME_COLORS.red

]);


// ========================================
// PAYMENT CHART COLORS
// ========================================

const PAYMENT_CHART_COLORS = Object.freeze([

    THEME_COLORS.green,

    THEME_COLORS.orange,

    THEME_COLORS.red

]);


// ========================================
// BOOKING CHART COLORS
// ========================================

const BOOKING_CHART_COLORS = Object.freeze([

    THEME_COLORS.orange,

    THEME_COLORS.blue,

    THEME_COLORS.green,

    THEME_COLORS.red

]);


// ========================================
// CHART ELEMENT IDS
// ========================================

const CHART_IDS = Object.freeze({

    MONTHLY_SALES: "monthlySalesChart",

    INVENTORY: "inventoryChart",

    PAYMENT_STATUS: "paymentStatusChart",

    BOOKING_STATUS: "bookingStatusChart"

});


// ========================================
// CSV EXPORT CONFIGURATION
// ========================================

const EXPORT_CONFIG = Object.freeze({

    enabled: true,

    encoding: "UTF-8",

    includeBOM: true,

    separator: ",",

    lineEnding: "\r\n",

    filePrefix: "Sirohi-Goat-Farm",

    mimeType: "text/csv;charset=utf-8;",

    includeHeaders: true,

    protectFormulaInjection: true,

    includeReportDate: true,

    exportFilteredRecords: true,

    requireAdmin: true

});


// ========================================
// REPORT FILE NAMES
// ========================================

const REPORT_NAMES = Object.freeze({

    SALES: "Sales-Report",

    PAYMENTS: "Payment-Report",

    INVENTORY: "Inventory-Report",

    CUSTOMERS: "Customer-Report",

    SUMMARY: "Business-Summary",

    BOOKINGS: "Booking-Report"

});


// ========================================
// CSV COLUMN HEADERS
// ========================================

const REPORT_HEADERS = Object.freeze({

    SALES: Object.freeze([

        "Booking ID",

        "Sale Completion Date",

        "Goat Name",

        "Customer Name",

        "Sale Value (INR)",

        "Recorded Payments (INR)",

        "Booking Status"

    ]),

    PAYMENTS: Object.freeze([

        "Booking ID",

        "Customer Name",

        "Goat Name",

        "Booking Value (INR)",

        "Advance Amount (INR)",

        "Total Received (INR)",

        "Outstanding Balance (INR)",

        "Payment Status",

        "Booking Status"

    ]),

    INVENTORY: Object.freeze([

        "Goat ID",

        "Goat Name",

        "Breed",

        "Gender",

        "Age (Months)",

        "Weight (KG)",

        "Price (INR)",

        "Inventory Status"

    ]),

    CUSTOMERS: Object.freeze([

        "Customer Name",

        "Mobile Number",

        "Total Bookings",

        "Recorded Payments (INR)",

        "Outstanding Balance (INR)"

    ]),

    SUMMARY: Object.freeze([

        "Metric",

        "Value",

        "Reporting Period"

    ])

});


// ========================================
// PRINT CONFIGURATION
// ========================================

const PRINT_CONFIG = Object.freeze({

    enabled: true,

    paperSize: "A4",

    orientation: "portrait",

    includeFarmName: true,

    includeOwnerName: true,

    includeReportPeriod: true,

    includePrintDate: true,

    includeCharts: true,

    includeFinancialDisclaimer: true

});


// ========================================
// RECEIPT CONFIGURATION
// RESERVED FOR PHASE 11 RECEIPTS
// ========================================

const RECEIPT_CONFIG = Object.freeze({

    enabled: false,

    receiptPrefix: "SGF",

    title: "Booking Payment Receipt",

    includeFarmName: true,

    includeFarmAddress: true,

    includeCustomerName: true,

    includeGoatDetails: true,

    includePaymentDetails: true,

    includeBookingId: true,

    includeOutstandingAmount: true,

    includeSignature: true,

    isTaxInvoice: false,

    footerMessage:

        "Thank you for choosing Sirohi Goat Farm & Breeding Setup."

});


// ========================================
// CUSTOMER REPORT CONFIGURATION
// ========================================

const CUSTOMER_CONFIG = Object.freeze({

    groupingField: "customerPhone",

    normalizeIndianPhone: true,

    groupUnknownPhoneByBookingId: true,

    includeCancelledBookings: false,

    includeCustomerMobileInExport: true,

    searchFields: Object.freeze([

        "customerName",

        "customerPhone"

    ])

});


// ========================================
// SECURITY CONFIGURATION
// ========================================

const SECURITY_CONFIG = Object.freeze({

    requireAuthentication: true,

    requireAdminUID: true,

    adminUID: ADMIN_UID,

    allowFirestoreWrites: false,

    allowPublicReports: false,

    allowPublicCustomerData: false,

    storeCustomerReportsLocally: false,

    clearDataOnLogout: true,

    clearChartsOnLogout: true,

    escapeHTML: true,

    protectCSVFormulaInjection: true,

    avoidLoggingCustomerInformation: true

});


// ========================================
// FINANCIAL DATA QUALITY MESSAGES
// ========================================

const DATA_QUALITY_MESSAGES = Object.freeze({

    MISSING_COMPLETION_DATE:

        "Some completed bookings do not contain a confirmed sale completion date.",

    MISSING_PAYMENT_DATE:

        "Some recorded payments do not contain reliable transaction dates.",

    LEGACY_PAYMENT_RECORD:

        "Some legacy bookings use advanceAmount as the recorded received amount.",

    CANCELLED_PAYMENT:

        "Payments associated with cancelled bookings require manual refund reconciliation.",

    INVALID_FINANCIAL_RECORD:

        "One or more booking records contain invalid financial values.",

    PROFIT_UNAVAILABLE:

        "Net profit cannot be calculated without verified purchase costs and operating expenses.",

    CURRENT_INVENTORY:

        "Inventory statistics represent current stock, regardless of the selected reporting period."

});


// ========================================
// VALIDATE ANALYTICS CONFIGURATION
// ========================================

function validateAnalyticsConfig() {

    if (!app || !auth || !db) {

        throw new Error(

            "Firebase services are unavailable."

        );

    }

    if (

        typeof ADMIN_UID !== "string"

        || !ADMIN_UID.trim()

    ) {

        throw new Error(

            "Authorized admin UID is missing."

        );

    }

    const requiredCollections = [

        "GOATS",

        "BOOKINGS",

        "BOOKING_REQUESTS"

    ];

    for (const key of requiredCollections) {

        const value =

            ANALYTICS_COLLECTIONS[key];

        if (

            typeof value !== "string"

            || !value.trim()

        ) {

            throw new Error(

                "Missing analytics collection: "

                + key

            );

        }

    }

    return true;

}


// ========================================
// EXPORT CONFIGURATION
// ========================================

export {

    // Existing Firebase services

    app,

    auth,

    db,

    ADMIN_UID,

    COLLECTIONS,

    // Farm and application settings

    FARM_CONFIG,

    ANALYTICS_CONFIG,

    ANALYTICS_COLLECTIONS,

    // Status definitions

    GOAT_STATUS,

    BOOKING_STATUS,

    REQUEST_STATUS,

    PAYMENT_STATUS,

    ACTIVE_BOOKING_STATUS,

    GOAT_GENDER,

    // Financial and date configuration

    FINANCIAL_CONFIG,

    DATE_CONFIG,

    REPORT_PERIODS,

    MONTH_NAMES,

    SHORT_MONTH_NAMES,

    // Charts and visual settings

    THEME_COLORS,

    CHART_CONFIG,

    CHART_IDS,

    INVENTORY_CHART_COLORS,

    PAYMENT_CHART_COLORS,

    BOOKING_CHART_COLORS,

    // Reports and exports

    EXPORT_CONFIG,

    REPORT_NAMES,

    REPORT_HEADERS,

    PRINT_CONFIG,

    RECEIPT_CONFIG,

    CUSTOMER_CONFIG,

    // Security and validation

    SECURITY_CONFIG,

    DATA_QUALITY_MESSAGES,

    validateAnalyticsConfig

};


// ========================================
// END OF ANALYTICS-CONFIG.JS
// VERSION 1.0.0
// PHASE 11 - STEP 11.4
// SIROHI GOAT FARM & BREEDING SETUP
// ========================================
