// ========================================
// SIROHI GOAT FARM & BREEDING SETUP
// CUSTOMER BOOKING SYSTEM
// VERSION 1.2.1
// FILE: booking.js
// ========================================

import {
    db,
    COLLECTIONS
} from "./firebase-config.js";

import {
    collection,
    doc,
    getDocFromServer,
    onSnapshot,
    writeBatch,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// FARM CONFIGURATION
// ========================================

const FARM = {

    name: "Sirohi Goat Farm & Breeding Setup",

    owner: "Er. P. K. Toshik",

    location: "Bhanwata, Ajmer, Rajasthan",

    website: "https://sirohigoats.com/",

    whatsapp: "918619535133",

    phone: "+918619535133"

};


// ========================================
// COLLECTION CONFIGURATION
// ========================================

const REQUEST_COLLECTION =

    COLLECTIONS.BOOKING_REQUESTS;

const LOCK_COLLECTION =

    COLLECTIONS.BOOKING_LOCKS;

const TRACKING_COLLECTION =

    COLLECTIONS.BOOKING_TRACKING;


// ========================================
// GLOBAL VARIABLES
// ========================================

const $ = id => document.getElementById(id);

let selectedGoat = null;

let unsubscribeGoat = null;

let isSubmitting = false;

let isSubmitted = false;

let requestRef = null;

let isLive = false;

// ========================================
// PRIVATE TRACKING STATE
// ========================================

let privateTrackingCode = null;

let trackingDocumentId = null;

let trackingRequestId = null;


// ========================================
// URL PARAMETERS
// ========================================

const params = new URLSearchParams(
    window.location.search
);

const goatId = params.get("id")
    || params.get("goatId");


// ========================================
// HELPER FUNCTIONS
// ========================================

function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent = value;

    }

}


function getValue(id) {

    return $(id)?.value?.trim() || "";

}


function setHidden(id, hidden) {

    const element = $(id);

    if (element) {

        element.hidden = hidden;

    }

}


function money(value) {

    return new Intl.NumberFormat("en-IN", {

        style: "currency",

        currency: "INR",

        maximumFractionDigits: 2

    }).format(Number(value) || 0);

}


function safeImageURL(value) {

    try {

        const url = new URL(value);

        return url.protocol === "https:"
            ? url.href
            : "";

    } catch {

        return "";

    }

}


function whatsappURL(message) {

    return `https://wa.me/${FARM.whatsapp}?text=${encodeURIComponent(message)}`;

}


// ========================================
// GENERATE PRIVATE TRACKING CODE
// ========================================

function generatePrivateTrackingCode() {

    const bytes = new Uint8Array(32);

    crypto.getRandomValues(bytes);

    return Array.from(bytes)

        .map(byte =>

            byte.toString(16).padStart(2, "0")

        )

        .join("");

}


// ========================================
// GENERATE SHA-256 TRACKING DOCUMENT ID
// ========================================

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

        .map(byte =>

            byte.toString(16).padStart(2, "0")

        )

        .join("");

}

// ========================================
// GENERATE BOOKING LOCK ID
// ========================================

function generateBookingLockId(goatId, phone) {

    return `${phone}_${goatId}`;

}

// ========================================
// CONTACT LINKS
// ========================================

function setupContactLinks() {

    const message = `Namaste ${FARM.name},

I need assistance with goat booking.

Please share more details.

Thank you.`;

    document.querySelectorAll(

        ".whatsapp-button, " +
        "[data-whatsapp], " +
        "#contactWhatsApp"

    ).forEach(element => {

        element.href = whatsappURL(message);

        element.target = "_blank";

        element.rel = "noopener noreferrer";

    });


    document.querySelectorAll(

        ".call-button, [data-call]"

    ).forEach(element => {

        element.href = `tel:${FARM.phone}`;

    });

}


// ========================================
// PAGE STATES
// ========================================

function showLoading() {

    setHidden("loadingState", false);

    setHidden("errorState", true);

    setHidden("bookingContent", true);

    setHidden("successState", true);

}


function showBooking() {

    if (isSubmitted) return;

    setHidden("loadingState", true);

    setHidden("errorState", true);

    setHidden("bookingContent", false);

    setHidden("successState", true);

}


function showError(message) {

    if (isSubmitted) return;

    setHidden("loadingState", true);

    setHidden("bookingContent", true);

    setHidden("successState", true);

    setHidden("errorState", false);

    setText("errorMessage", message);

    const errorState = $("errorState");

    if (errorState && !$("errorMessage")) {

        const paragraph =
            errorState.querySelector("p");

        if (paragraph) {

            paragraph.textContent = message;

        }

    }

}


// ========================================
// FORM MESSAGES
// ========================================

function showMessage(message, type = "error") {

    let element = $("formMessage");

    if (!element && $("bookingForm")) {

        element = document.createElement("div");

        element.id = "formMessage";

        element.setAttribute("role", "alert");

        $("bookingForm").prepend(element);

    }

    if (!element) return;

    element.hidden = false;

    element.className = `form-message ${type}`;

    element.textContent = message;

}


function clearMessage() {

    const element = $("formMessage");

    if (element) {

        element.textContent = "";

        element.hidden = true;

    }

}


// ========================================
// SUBMIT BUTTON STATE
// ========================================

function updateSubmitButton() {

    const button = $("submitBookingBtn");

    if (!button) return;

    button.disabled =

        isSubmitting

        || isSubmitted

        || !isLive

        || !selectedGoat

        || selectedGoat.status !== "Available";

    button.textContent = isSubmitting

        ? "Submitting Request..."

        : "Submit Booking Request";

}


// ========================================
// GOAT IMAGE
// ========================================

function renderGoatImage(goat) {

    const element = $("goatImage");

    if (!element) return;

    const url = safeImageURL(goat.imageUrl);

    if (element instanceof HTMLImageElement) {

        if (url) {

            element.src = url;

            element.alt = goat.name || "Sirohi Goat";

            element.hidden = false;

        } else {

            element.removeAttribute("src");

            element.hidden = true;

        }

        element.onerror = () => {

            element.hidden = true;

        };

        return;

    }

    element.replaceChildren();

    if (!url) {

        const placeholder =
            document.createElement("div");

        placeholder.className = "image-placeholder";

        placeholder.textContent = "🐐";

        element.appendChild(placeholder);

        return;

    }

    const image = document.createElement("img");

    image.src = url;

    image.alt = goat.name || "Sirohi Goat";

    image.onerror = () => {

        const placeholder =
            document.createElement("div");

        placeholder.className = "image-placeholder";

        placeholder.textContent = "🐐";

        image.replaceWith(placeholder);

    };

    element.appendChild(image);

}


// ========================================
// DISPLAY GOAT DETAILS
// ========================================

function renderGoat(goat) {

    setText("goatName", goat.name);

    setText("goatBreed", `${goat.breed} Breed`);

    setText("goatGender", goat.gender);

    setText("goatAge", `${goat.age} Months`);

    setText("goatWeight", `${goat.weight} KG`);

    setText("goatPrice", money(goat.price));

    setText("goatDescription", goat.description || "");

    setText("goatStatus", goat.status);

    setText("goatBreedInfo", goat.breed || "—");
    

    const idElement = $("goatId");

    if (idElement) {

        if (idElement instanceof HTMLInputElement) {

            idElement.value = goat.id;

        } else {

            idElement.textContent = goat.id;

        }

    }

    const status = $("goatStatus");

    if (status) {

        const statusClass = {

            Available: "available",

            Booked: "booked",

            Sold: "sold"

        }[goat.status] || "";

        status.className =
            `status-badge ${statusClass}`;

    }

    renderGoatImage(goat);

    updateBookingSummary();

    updateSubmitButton();

}


// ========================================
// BOOKING SUMMARY
// ========================================

function updateBookingSummary() {

    if (!selectedGoat) return;

    setText("summaryGoatName", selectedGoat.name);

    setText("summaryGoat", selectedGoat.name);

    setText("summaryPrice", money(selectedGoat.price));

    setText("summaryGoatPrice", money(selectedGoat.price));

    setText("summaryTotal", money(selectedGoat.price));

    setText("summaryTransport", "To be confirmed");

    setText("summaryStatus", "Pending Approval");

}


// ========================================
// LOAD GOAT FROM FIREBASE
// ========================================

function loadGoat() {

    showLoading();

    if (

        !goatId

        || goatId.includes("/")

        || goatId.length > 150

    ) {

        showError(

            "No valid goat selected. Please select a goat from our Live Collection."

        );

        return;

    }

    if (unsubscribeGoat) {

        unsubscribeGoat();

    }

    const goatRef = doc(

        db,

        COLLECTIONS.GOATS,

        goatId

    );

    unsubscribeGoat = onSnapshot(

        goatRef,

        { includeMetadataChanges: true },

        snapshot => {

            if (isSubmitted) return;

            isLive = !snapshot.metadata.fromCache;

            if (!snapshot.exists()) {

                selectedGoat = null;

                showError(

                    "This goat is no longer listed in our collection."

                );

                return;

            }

            selectedGoat = {

                ...snapshot.data(),

                id: snapshot.id

            };

            if (selectedGoat.status !== "Available") {

                showError(

                    `This goat is currently ${selectedGoat.status}. Please select another available goat.`

                );

                return;

            }

            showBooking();

            renderGoat(selectedGoat);

            if (!isLive) {

                showMessage(

                    "Waiting for live availability verification.",

                    "warning"

                );

            } else if (!isSubmitting) {

                clearMessage();

            }

        },

        error => {

            console.error("Goat loading error:", error);

            isLive = false;

            selectedGoat = null;

            updateSubmitButton();

            showError(

                "Unable to load goat details. Please check your connection and try again."

            );

        }

    );

}
// ========================================
// DISPLAY TRACKING CREDENTIALS
// ========================================

function showTrackingCredentials(requestId) {

    const container = document.getElementById(

        "trackingCredentials"

    );

    const requestInput = document.getElementById(

        "successTrackingRequestId"

    );

    const codeInput = document.getElementById(

        "successTrackingCode"

    );

    if (

        !container

        || !requestInput

        || !codeInput

        || !privateTrackingCode

    ) return;


    requestInput.value = requestId;

    codeInput.value = privateTrackingCode;

    container.hidden = false;

}


// ========================================
// CUSTOMER VALIDATION
// ========================================

function validateForm() {

    const customer = {

        name: getValue("customerName"),

        phone: getValue("customerPhone"),

        whatsapp: getValue("customerWhatsApp"),

        state: getValue("customerState"),

        district: getValue("customerDistrict"),

        city: getValue("customerCity"),

        pincode: getValue("customerPincode"),

        transportMethod: getValue("transportMethod"),

        purchasePurpose: getValue("purchasePurpose"),

        message: getValue("customerMessage")

    };


    if (customer.name.length < 2

        || customer.name.length > 100) {

        throw new Error(

            "Please enter a valid customer name."

        );

    }


    if (!/^[6-9]\d{9}$/.test(customer.phone)) {

        throw new Error(

            "Please enter a valid 10-digit Indian mobile number."

        );

    }


    if (

        customer.whatsapp

        && !/^[6-9]\d{9}$/.test(customer.whatsapp)

    ) {

        throw new Error(

            "Please enter a valid WhatsApp number."

        );

    }


    if (!customer.whatsapp) {

        customer.whatsapp = customer.phone;

    }


    if (!customer.state) {

        throw new Error("Please select your state.");

    }


    if (!customer.district) {

        throw new Error("Please enter your district.");

    }


    if (!customer.city) {

        throw new Error("Please enter your city or village.");

    }


    if (!/^[1-9]\d{5}$/.test(customer.pincode)) {

        throw new Error(

            "Please enter a valid 6-digit PIN code."

        );

    }


    if (!customer.transportMethod) {

        throw new Error(

            "Please select a transportation method."

        );

    }


    if (!customer.purchasePurpose) {

        throw new Error(

            "Please select your purchase purpose."

        );

    }


    if (customer.message.length > 1000) {

        throw new Error(

            "Please keep your message within 1000 characters."

        );

    }


    if (

        [

            customer.state,

            customer.district,

            customer.city,

            customer.transportMethod,

            customer.purchasePurpose

        ].some(value => value.length > 150)

    ) {

        throw new Error(

            "One or more fields exceed the allowed length."

        );

    }


    if (!$("acceptTerms")?.checked) {

        throw new Error(

            "Please accept the booking terms and conditions."

        );

    }

    return customer;

}


// ========================================
// SUBMIT BOOKING REQUEST
// VERSION 1.2.1
// ========================================

async function submitBooking(event) {

    event.preventDefault();

    if (isSubmitting || isSubmitted) return;

    clearMessage();

    // ========================================
    // VALIDATE CUSTOMER INFORMATION
    // ========================================

    let customer;

    try {

        customer = validateForm();

    } catch (error) {

        showMessage(

            error.message ||
            "Please check your booking details."

        );

        return;

    }


    // ========================================
    // VERIFY LIVE CONNECTION
    // ========================================

    if (

        !selectedGoat

        || !isLive

        || selectedGoat.status !== "Available"

    ) {

        showMessage(

            "Live goat availability could not be verified."

        );

        return;

    }


    isSubmitting = true;

    updateSubmitButton();


    try {

        // ========================================
        // VERIFY GOAT FROM FIRESTORE SERVER
        // ========================================

        const goatRef = doc(

            db,

            COLLECTIONS.GOATS,

            selectedGoat.id

        );

        const latestSnapshot =

            await getDocFromServer(goatRef);


        if (!latestSnapshot.exists()) {

            throw new Error(

                "This goat is no longer available."

            );

        }


        const latestGoat = {

            ...latestSnapshot.data(),

            id: latestSnapshot.id

        };


        if (

            latestGoat.status !== "Available"

            || latestGoat.activeBookingId

        ) {

            throw new Error(

                "This goat has already been booked or sold."

            );

        }


        // ========================================
        // VALIDATE GOAT PRICE
        // ========================================

        const price = Number(latestGoat.price);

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

                "Please contact the farm to confirm the goat price."

            );

        }


        if (price !== Number(selectedGoat.price)) {

            selectedGoat = latestGoat;

            renderGoat(selectedGoat);

            throw new Error(

                "The goat price has changed. Please review the updated price and submit again."

            );

        }


        // ========================================
        // GENERATE UNIQUE REQUEST ID
        // ========================================

        if (!requestRef) {

            requestRef = doc(

                collection(

                    db,

                    REQUEST_COLLECTION

                )

            );

        }


        const requestId = requestRef.id;


        // ========================================
        // GENERATE PRIVATE TRACKING CREDENTIALS
        // ========================================

        if (

            !privateTrackingCode

            || !trackingDocumentId

            || trackingRequestId !== requestId

        ) {

            privateTrackingCode =

                generatePrivateTrackingCode();


            trackingDocumentId =

                await generateTrackingDocumentId(

                    requestId,

                    privateTrackingCode

                );


            trackingRequestId = requestId;

        }


        // ========================================
        // PREPARE BOOKING REQUEST DOCUMENT
        // ========================================

        const bookingRequest = {

            requestId: requestId,

            trackingId: trackingDocumentId,

            goatId: latestGoat.id,

            goatName: latestGoat.name || "",

            breed: latestGoat.breed || "",

            gender: latestGoat.gender || "",

            goatPrice: price,

            customerName: customer.name,

            customerPhone: customer.phone,

            customerWhatsApp: customer.whatsapp,

            customerState: customer.state,

            customerDistrict: customer.district,

            customerCity: customer.city,

            customerPincode: customer.pincode,

            transportMethod: customer.transportMethod,

            purchasePurpose: customer.purchasePurpose,

            customerMessage: customer.message,

            termsAccepted: true,

            status: "Pending Approval",

            paymentStatus: "Unpaid",

            source: "Online Booking",

            createdAt: serverTimestamp()

        };


        // ========================================
        // DUPLICATE BOOKING PREVENTION
        // ========================================

        const lockId = generateBookingLockId(

            latestGoat.id,

            customer.phone

        );


        const lockRef = doc(

            db,

            LOCK_COLLECTION,

            lockId

        );


        const bookingLock = {

            lockId: lockId,

            requestId: requestId,

            goatId: latestGoat.id,

            customerPhone: customer.phone,

            createdAt: serverTimestamp()

        };


        // ========================================
        // CUSTOMER TRACKING DOCUMENT
        // ========================================

        const trackingRef = doc(

            db,

            TRACKING_COLLECTION,

            trackingDocumentId

        );


        const trackingData = {

            requestId: requestId,

            bookingId: "",

            requestStatus: "Pending Approval",

            bookingStatus: "",

            goatId: bookingRequest.goatId,

            goatName: bookingRequest.goatName,

            breed: bookingRequest.breed,

            gender: bookingRequest.gender,

            imageUrl: latestGoat.imageUrl || "",

            goatPrice: bookingRequest.goatPrice,

            advanceAmount: 0,

            totalReceived: 0,

            balanceAmount: bookingRequest.goatPrice,

            paymentStatus: "Unpaid",

            transportMethod:

                bookingRequest.transportMethod,

            deliveryStatus: "Not Dispatched",

            rejectionReason: "",

            cancellationReason: "",

            createdAt: serverTimestamp(),

            updatedAt: serverTimestamp()

        };


        // ========================================
        // ATOMIC FIRESTORE WRITE BATCH
        // ========================================

        // Always create a fresh batch.

        const batch = writeBatch(db);


        // 1. Save private customer request.

        batch.set(

            requestRef,

            bookingRequest

        );


        // 2. Create duplicate prevention lock.

        batch.set(

            lockRef,

            bookingLock

        );


        // 3. Create customer tracking document.

        batch.set(

            trackingRef,

            trackingData

        );


        // ========================================
        // COMMIT ONLY ONCE
        // ========================================

        await batch.commit();


        // ========================================
        // MARK SUBMISSION SUCCESSFUL
        // ========================================

        isSubmitted = true;


        // Stop goat availability listener.

        if (unsubscribeGoat) {

            unsubscribeGoat();

            unsubscribeGoat = null;

        }


        // ========================================
        // DISPLAY SUCCESS PAGE
        // ========================================

        showSuccess(

            requestId,

            customer,

            latestGoat

        );


        // Display private tracking credentials.

        showTrackingCredentials(requestId);


        console.info(

            "Booking request submitted successfully."

        );


    } catch (error) {

        console.error(

            "Booking request error:",

            error

        );


        if (isSubmitted) {

            alert(

                "Your booking request was saved, but the success page could not be displayed. Please contact the farm for assistance. Request ID: "

                + requestRef.id

            );

        } else if (error.code === "permission-denied") {

            showMessage(

                "Your booking request could not be submitted. " +

                "You may already have an active request for this goat, " +

                "or booking permissions may be unavailable. " +

                "Please contact our farm for assistance."

            );

        } else if (

            error.code === "unavailable"

            || error.code === "deadline-exceeded"

        ) {

            showMessage(

                "The booking server could not confirm your submission. " +

                "Please check your internet connection and contact the farm if the problem continues."

            );

        } else {

            showMessage(

                error.message

                || "Unable to submit booking request."

            );

        }

    } finally {

        isSubmitting = false;

        updateSubmitButton();

    }

}


// ========================================
// BOOKING SUCCESS
// ========================================

function showSuccess(requestId, customer, goat) {

    setHidden("loadingState", true);

    setHidden("errorState", true);

    setHidden("bookingContent", true);

    setHidden("successState", false);


    setText("requestId", requestId);

    setText("successRequestId", requestId);

    setText("successCustomerName", customer.name);

    setText("successGoatName", goat.name);

    setText("successPrice", money(goat.price));

    setText("successGoatPrice", money(goat.price));

    setText("successStatus", "Pending Approval");


    const message = `Namaste ${FARM.name},

I have submitted a goat booking request.

Booking Request ID: ${requestId}

Customer Name: ${customer.name}

Goat Name: ${goat.name}

Goat Price: ${money(goat.price)}

Location: ${customer.city}, ${customer.district}, ${customer.state}

Transportation: ${customer.transportMethod}

Booking Status: Pending Approval

Please confirm availability and further booking details.

Thank you.`;

    const whatsappButton = $("successWhatsApp");

    if (whatsappButton) {

        whatsappButton.href = whatsappURL(message);

        whatsappButton.target = "_blank";

        whatsappButton.rel = "noopener noreferrer";

    }


    window.scrollTo({

        top: 0,

        behavior: "smooth"

    });

}


// ========================================
// COPY REQUEST ID
// ========================================

async function copyRequestId() {

    const requestId =

        $("requestId")?.textContent

        || $("successRequestId")?.textContent;

    if (!requestId) return;

    try {

        await navigator.clipboard.writeText(

            requestId.trim()

        );

        const button =

            $("copyRequestId")

            || $("copyRequestIdBtn");

        if (button) {

            button.textContent = "✓ Copied";

            setTimeout(() => {

                button.textContent = "Copy ID";

            }, 2000);

        }

    } catch {

        alert(`Booking Request ID: ${requestId}`);

    }

}


// ========================================
// MOBILE NUMBER INPUT
// ========================================

[

    "customerPhone",

    "customerWhatsApp",

    "customerPincode"

].forEach(id => {

    const element = $(id);

    if (!element) return;

    element.addEventListener("input", () => {

        const maxLength =

            id === "customerPincode" ? 6 : 10;

        element.value = element.value

            .replace(/\D/g, "")

            .slice(0, maxLength);

    });

});


// ========================================
// NETWORK CONNECTION
// ========================================

window.addEventListener("offline", () => {

    isLive = false;

    updateSubmitButton();

    if (!isSubmitted) {

        showMessage(

            "You are offline. Please reconnect to submit your request.",

            "warning"

        );

    }

});


window.addEventListener("online", () => {

    if (!isSubmitted && !isSubmitting) {

        loadGoat();

    }

});

// ========================================
// COPY PRIVATE TRACKING DETAILS
// ========================================

document.getElementById("copyTrackingBtn")

    ?.addEventListener("click", async () => {

        const requestId = document.getElementById(

            "successTrackingRequestId"

        )?.value;

        const code = document.getElementById(

            "successTrackingCode"

        )?.value;

        const message = document.getElementById(

            "trackingCopyMessage"

        );

        if (!requestId || !code) return;


        const trackingDetails = [

            "SIROHI GOAT FARM & BREEDING SETUP",

            "",

            `Booking Request ID: ${requestId}`,

            `Private Tracking Code: ${code}`,

            "",

            "Track your booking:",

            new URL(

                "./track-booking.html",

                window.location.href

            ).href,

            "",

            "Keep your tracking code private."

        ].join("\n");


        try {

            await navigator.clipboard.writeText(

                trackingDetails

            );

            if (message) {

                message.textContent =

                    "✓ Tracking details copied successfully.";

            }

        } catch {

            if (message) {

                message.textContent =

                    "Please select and copy your tracking details manually.";

            }

        }

    });


// ========================================
// EVENT LISTENERS
// ========================================

$("bookingForm")?.addEventListener(

    "submit",

    submitBooking

);


$("copyRequestId")?.addEventListener(

    "click",

    copyRequestId

);


$("copyRequestIdBtn")?.addEventListener(

    "click",

    copyRequestId

);


$("retryButton")?.addEventListener(

    "click",

    loadGoat

);


$("transportMethod")?.addEventListener(

    "change",

    updateBookingSummary

);


// ========================================
// COPYRIGHT YEAR
// ========================================

setText(

    "currentYear",

    new Date().getFullYear()

);


// ========================================
// INITIALIZE APPLICATION
// ========================================

setupContactLinks();

loadGoat();


// ========================================
// END OF BOOKING.JS
// ========================================
