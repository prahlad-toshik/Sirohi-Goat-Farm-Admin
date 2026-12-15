import {
    db,
    COLLECTIONS
} from "./firebase-config.js";

import {
    collection,
    onSnapshot,
    query,
    orderBy
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// SIROHI GOAT FARM
// LIVE GOAT COLLECTION
// VERSION 1.0.0
// ========================================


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
// GLOBAL VARIABLES
// ========================================

let goats = [];

let unsubscribeGoats = null;

let selectedGoatId = null;

let isLive = false;

const $ = id => document.getElementById(id);


// ========================================
// CURRENCY FORMAT
// ========================================

function money(value) {

    return new Intl.NumberFormat("en-IN", {

        style: "currency",

        currency: "INR",

        maximumFractionDigits: 2

    }).format(Number(value) || 0);

}


// ========================================
// SECURITY HELPERS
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


// ========================================
// WHATSAPP INTEGRATION
// ========================================

function whatsappURL(message) {

    if (!/^91\d{10}$/.test(FARM.whatsapp)) {

        return null;

    }

    return `https://wa.me/${FARM.whatsapp}?text=${encodeURIComponent(message)}`;

}
// ========================================
// ONLINE BOOKING URL
// ========================================

function goatBookingURL(goat) {

    const url = new URL(
        "./booking.html",
        window.location.href
    );

    url.searchParams.set(
        "goatId",
        goat.id
    );

    return url.href;

}


function generalWhatsAppURL() {

    return whatsappURL(

        `Namaste ${FARM.name},

I am interested in purchasing Sirohi goats.

Please share available goats, prices and booking details.

Thank you.`

    );

}


function goatWhatsAppURL(goat) {

    const message = `Namaste ${FARM.name},

I am interested in this goat:

Goat Name: ${goat.name}
Goat ID: ${goat.id}
Breed: ${goat.breed}
Gender: ${goat.gender}
Age: ${goat.age} Months
Weight: ${goat.weight} KG
Price: ${money(goat.price)}
Status: ${goat.status}

Please share current availability, booking and transportation details.

Website: ${FARM.website}

Thank you.`;

    return whatsappURL(message);

}


// ========================================
// CONTACT LINKS
// ========================================

function setupContactLinks() {

    const url = generalWhatsAppURL();

    document.querySelectorAll(

        ".floating-whatsapp, " +
        "#heroWhatsApp, " +
        "#contactWhatsApp, " +
        "[data-whatsapp]"

    ).forEach(element => {

        if (url) {

            element.href = url;

            element.target = "_blank";

            element.rel = "noopener noreferrer";

        } else {

            element.hidden = true;

        }

    });

    document.querySelectorAll(

        ".call-button, [data-call]"

    ).forEach(element => {

        if (/^\+91\d{10}$/.test(FARM.phone)) {

            element.href = `tel:${FARM.phone}`;

        } else {

            element.hidden = true;

        }

    });

}


// ========================================
// CONNECTION STATUS
// ========================================

function setConnectionStatus(message, status) {

    const element = $("connectionStatus");

    if (!element) return;

    element.textContent = message;

    element.className =
        `connection-status ${status}`;

}


// ========================================
// LOADING STATE
// ========================================

function showLoading() {

    if ($("loadingState")) {

        $("loadingState").hidden = false;

    }

    if ($("emptyState")) {

        $("emptyState").hidden = true;

    }

    if ($("errorState")) {

        $("errorState").hidden = true;

    }

    if ($("goatGrid")) {

        $("goatGrid").hidden = true;

    }

    setConnectionStatus(
        "Connecting...",
        ""
    );

}


function hideLoading() {

    if ($("loadingState")) {

        $("loadingState").hidden = true;

    }

}


// ========================================
// FIREBASE REAL-TIME CONNECTION
// ========================================

function loadGoats() {

    if (unsubscribeGoats) {

        unsubscribeGoats();

        unsubscribeGoats = null;

    }

    isLive = false;

    showLoading();

    const goatQuery = query(

        collection(db, COLLECTIONS.GOATS),

        orderBy("createdAt", "desc")

    );

    unsubscribeGoats = onSnapshot(

        goatQuery,

        { includeMetadataChanges: true },

        snapshot => {

            goats = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            isLive = !snapshot.metadata.fromCache;

            hideLoading();

            if ($("errorState")) {

                $("errorState").hidden = true;

            }

            setConnectionStatus(

                isLive
                    ? "● Live Collection"
                    : "● Cached Collection",

                isLive
                    ? "online"
                    : "offline"

            );

            updateStatistics();

try {

    renderGoats();

} catch (error) {

    console.error(
        "Collection rendering error:",
        error
    );

    setText(
        "resultCount",
        error.message
    );

}

try {

    renderFeaturedGoats();

} catch (error) {

    console.error(
        "Featured goats error:",
        error
    );

}

try {

    refreshOpenModal();

} catch (error) {

    console.error(
        "Modal update error:",
        error
    );

}

        },

        error => {

            console.error(
                "Firestore error:",
                error
            );

            isLive = false;

            hideLoading();

            setConnectionStatus(
                "Connection Error",
                "error"
            );

            if ($("errorState")) {

                $("errorState").hidden = false;

            }

            if ($("goatGrid")) {

                $("goatGrid").hidden = true;

            }

            if ($("featuredSection")) {

                $("featuredSection").hidden = true;

            }

            if ($("emptyState")) {

                $("emptyState").hidden = true;

            }

            closeModal();

        }

    );

}


// ========================================
// INVENTORY STATISTICS
// ========================================

function setText(id, value) {

    const element = $(id);

    if (element) {

        element.textContent = value;

    }

}


function updateStatistics() {

    const available = goats.filter(

        goat => goat.status === "Available"

    ).length;

    const booked = goats.filter(

        goat => goat.status === "Booked"

    ).length;

    const sold = goats.filter(

        goat => goat.status === "Sold"

    ).length;

    setText("totalGoats", goats.length);

    setText("availableGoats", available);

    setText("bookedGoats", booked);

    setText("soldGoats", sold);

}


// ========================================
// STATUS BADGES
// ========================================

function getStatusClass(status) {

    switch (status) {

        case "Available":

            return "available";

        case "Booked":

            return "booked";

        case "Sold":

            return "sold";

        default:

            return "";

    }

}


// ========================================
// GOAT IMAGE TEMPLATE
// ========================================

function goatImage(goat) {

    const image = safeImageURL(
        goat.imageUrl
    );

    if (image) {

        return `

            <img
                src="${escapeHTML(image)}"
                alt="${escapeHTML(goat.name)}"
                loading="lazy"
                decoding="async"
            >

        `;

    }

    return `

        <div class="image-placeholder">

            🐐

        </div>

    `;

}


// ========================================
// GOAT CARD TEMPLATE
// ========================================

function createGoatCard(goat) {

    const available =
        goat.status === "Available";

    const whatsapp =
        goatWhatsAppURL(goat);

    return `

    <article class="goat-card">

        <div class="goat-actions">

    <button
        type="button"
        class="details-button"
        data-goat-id="${escapeHTML(goat.id)}">

        View Details

    </button>

    ${available ? `

        <a
            class="booking-button"
            href="${escapeHTML(goatBookingURL(goat))}">

            📋 Book Now

        </a>

        ${whatsapp ? `

            <a
                class="whatsapp-button"
                href="${escapeHTML(whatsapp)}"
                target="_blank"
                rel="noopener noreferrer">

                💬 WhatsApp Enquiry

            </a>

        ` : ""}

    ` : `

        <button
            type="button"
            class="unavailable-button"
            disabled>

            ${escapeHTML(goat.status)}

        </button>

    `}

</div>

        <div class="goat-details">

            <h2 class="goat-name">

                ${escapeHTML(goat.name)}

            </h2>

            <p class="goat-breed">

                ${escapeHTML(goat.breed)} Breed

            </p>

            <div class="goat-info">

                <div class="info-item">

                    <span>Gender</span>

                    <strong>

                        ${escapeHTML(goat.gender)}

                    </strong>

                </div>

                <div class="info-item">

                    <span>Age</span>

                    <strong>

                        ${escapeHTML(goat.age)} Months

                    </strong>

                </div>

                <div class="info-item">

                    <span>Weight</span>

                    <strong>

                        ${escapeHTML(goat.weight)} KG

                    </strong>

                </div>

                <div class="info-item">

                    <span>Breed</span>

                    <strong>

                        ${escapeHTML(goat.breed)}

                    </strong>

                </div>

            </div>

            <p class="goat-description">

                ${escapeHTML(
                    goat.description || ""
                )}

            </p>

            <div class="goat-price">

                ${money(goat.price)}

            </div>

            <div class="goat-actions">

                <button
                    type="button"
                    class="details-button"
                    data-goat-id="${escapeHTML(goat.id)}">

                    View Details

                </button>

                ${available && whatsapp ? `

                    <a
                        class="whatsapp-button"
                        href="${escapeHTML(whatsapp)}"
                        target="_blank"
                        rel="noopener noreferrer">

                        💬 Enquire Now

                    </a>

                ` : `

                    <button
                        type="button"
                        class="unavailable-button"
                        disabled>

                        ${available
                            ? "Contact Unavailable"
                            : escapeHTML(goat.status)}

                    </button>

                `}

            </div>

        </div>

    </article>

    `;

}


// ========================================
// FEATURED GOATS
// ========================================

function renderFeaturedGoats() {

    const container = $("featuredGrid");

    const section = $("featuredSection");

    if (!container) return;

    const featured = goats.filter(

        goat =>

            goat.featured === true

            && goat.status === "Available"

    );

    if (section) {

        section.hidden =
            featured.length === 0;

    }

    container.innerHTML = featured

        .map(createGoatCard)

        .join("");

}


// ========================================
// SEARCH AND FILTER HELPERS
// ========================================

function filterValue(...ids) {

    for (const id of ids) {

        const element = $(id);

        if (element) {

            return element.value;

        }

    }

    return "";

}


// ========================================
// FILTER GOATS
// ========================================

function getFilteredGoats() {

    const search = filterValue(

        "searchGoat",

        "searchInput"

    ).toLowerCase().trim();

    const gender = filterValue(
        "genderFilter"
    );

    const status = filterValue(
        "statusFilter"
    );

    const sort = filterValue(

        "sortFilter",

        "sortBy"

    );

    let result = goats.filter(goat => {

        const searchable = [

            goat.name,

            goat.breed,

            goat.gender,

            goat.description,

            goat.id

        ].join(" ").toLowerCase();

        return (

            (!search || searchable.includes(search))

            && (

                !gender

                || gender.toLowerCase() === "all"

                || goat.gender === gender

            )

            && (

                !status

                || status.toLowerCase() === "all"

                || goat.status === status

            )

        );

    });


    // SORT COLLECTION

    switch (sort) {

        case "price-low":

        case "priceAsc":

        case "price-asc":

            result.sort(

                (a, b) =>

                    Number(a.price) - Number(b.price)

            );

            break;


        case "price-high":

        case "priceDesc":

        case "price-desc":

            result.sort(

                (a, b) =>

                    Number(b.price) - Number(a.price)

            );

            break;


        case "weight-high":

        case "weightDesc":

        case "weight-desc":

            result.sort(

                (a, b) =>

                    Number(b.weight) - Number(a.weight)

            );

            break;


        case "age-low":

        case "ageAsc":

        case "age-asc":

            result.sort(

                (a, b) =>

                    Number(a.age) - Number(b.age)

            );

            break;


        case "featured":

            result.sort(

                (a, b) =>

                    Number(b.featured === true)

                    - Number(a.featured === true)

            );

            break;


        default:

            result.sort(

                (a, b) =>

                    (b.createdAt?.seconds || 0)

                    - (a.createdAt?.seconds || 0)

            );

    }

    return result;

}


// ========================================
// DISPLAY COLLECTION
// ========================================

function renderGoats() {

    const container =
        $("goatGrid")
        || $("goatList")
        || $("collectionGrid")
        || $("goatsGrid");

    const emptyState = $("emptyState");

    if (!container) {

        console.error(
            "Goat collection container not found."
        );

        setText(
            "resultCount",
            "Error: Goat collection container not found."
        );

        return;

    }

    try {

        const filtered = getFilteredGoats();

        console.log("Total goats:", goats.length);
        console.log("Filtered goats:", filtered.length);

        hideLoading();

        setText(
            "resultCount",
            `Showing ${filtered.length} of ${goats.length} goats`
        );

        if (!filtered.length) {

            container.innerHTML = "";
            container.hidden = true;

            if (emptyState) {

                emptyState.hidden = false;

            }

            return;

        }

        if (emptyState) {

            emptyState.hidden = true;

        }

        container.innerHTML = filtered
            .map(createGoatCard)
            .join("");

        container.hidden = false;

        container.removeAttribute("hidden");

        container.style.display = "grid";

        console.log("Goat cards rendered successfully.");

    } catch (error) {

        console.error("Goat rendering error:", error);

        setText(
            "resultCount",
            `Unable to display goats: ${error.message}`
        );

    }

}
// ========================================
// RESET FILTERS
// ========================================

function resetFilters() {

    [

        "searchGoat",

        "searchInput",

        "genderFilter",

        "statusFilter",

        "sortFilter",

        "sortBy"

    ].forEach(id => {

        const element = $(id);

        if (!element) return;

        if (element.tagName === "SELECT") {

            element.selectedIndex = 0;

        } else {

            element.value = "";

        }

    });

    renderGoats();

}


// ========================================
// GOAT DETAILS MODAL
// ========================================

function openGoatModal(id) {

    const goat = goats.find(

        item => item.id === id

    );

    const modal = $("goatModal");

    const content = $("modalContent");

    if (!goat || !modal || !content) return;

    selectedGoatId = id;

    const whatsapp = goatWhatsAppURL(goat);

    setText("modalTitle", goat.name);

    content.innerHTML = `

        ${goatImage(goat)}

        <p>

            <span class="status-badge ${getStatusClass(goat.status)}">

                ${escapeHTML(goat.status)}

            </span>

        </p>

        <h3>Goat Information</h3>

        <p>

            <strong>Breed:</strong>

            ${escapeHTML(goat.breed)}

        </p>

        <p>

            <strong>Gender:</strong>

            ${escapeHTML(goat.gender)}

        </p>

        <p>

            <strong>Age:</strong>

            ${escapeHTML(goat.age)} Months

        </p>

        <p>

            <strong>Weight:</strong>

            ${escapeHTML(goat.weight)} KG

        </p>

        <p>

            <strong>Goat ID:</strong>

            ${escapeHTML(goat.id)}

        </p>

        <p>

            <strong>Description:</strong>

            ${escapeHTML(
                goat.description || "Contact farm for details."
            )}

        </p>

        <div class="goat-price">

            ${money(goat.price)}

        </div>

        <p>

            📍 ${escapeHTML(FARM.location)}

        </p>

        <p>

            Please confirm availability and transportation

            charges before making any advance payment.

        </p>

        <div class="goat-actions">

    ${goat.status === "Available" ? `

        <a
            class="booking-button"
            href="${escapeHTML(goatBookingURL(goat))}">

            📋 Book This Goat

        </a>

        ${whatsapp ? `

            <a
                class="whatsapp-button"
                href="${escapeHTML(whatsapp)}"
                target="_blank"
                rel="noopener noreferrer">

                💬 WhatsApp Enquiry

            </a>

        ` : ""}

    ` : `

        <button
            type="button"
            class="unavailable-button"
            disabled>

            ${escapeHTML(goat.status)}

        </button>

    `}

    ${/^\+91\d{10}$/.test(FARM.phone) ? `

        <a
            class="call-button"
            href="tel:${FARM.phone}">

            📞 Call Farm

        </a>

    ` : ""}

</div>

    `;

    if (!modal.open) {

        modal.showModal();

    }

}


// ========================================
// CLOSE MODAL
// ========================================

function closeModal() {

    const modal = $("goatModal");

    if (modal?.open) {

        modal.close();

    }

    selectedGoatId = null;

}


// ========================================
// LIVE MODAL UPDATES
// ========================================

function refreshOpenModal() {

    if (!selectedGoatId) return;

    if (!$("goatModal")?.open) {

        selectedGoatId = null;

        return;

    }

    const goat = goats.find(

        item => item.id === selectedGoatId

    );

    if (goat) {

        openGoatModal(selectedGoatId);

    } else {

        closeModal();

    }

}


// ========================================
// IMAGE ERROR HANDLING
// ========================================

document.addEventListener(

    "error",

    event => {

        const image = event.target;

        if (!(image instanceof HTMLImageElement)) {

            return;

        }

        if (!image.closest(

            ".goat-card, #modalContent"

        )) {

            return;

        }

        const placeholder =

            document.createElement("div");

        placeholder.className =

            "image-placeholder";

        placeholder.textContent = "🐐";

        image.replaceWith(placeholder);

    },

    true

);


// ========================================
// GOAT CARD CLICK EVENTS
// ========================================

document.addEventListener(

    "click",

    event => {

        const button = event.target.closest(

            "[data-goat-id]"

        );

        if (button) {

            openGoatModal(

                button.dataset.goatId

            );

        }

    }

);


// ========================================
// FILTER EVENTS
// ========================================

[

    "searchGoat",

    "searchInput"

].forEach(id => {

    $(id)?.addEventListener(

        "input",

        renderGoats

    );

});


[

    "genderFilter",

    "statusFilter",

    "sortFilter",

    "sortBy"

].forEach(id => {

    $(id)?.addEventListener(

        "change",

        renderGoats

    );

});


$("resetFilters")?.addEventListener(

    "click",

    resetFilters

);


$("resetButton")?.addEventListener(

    "click",

    resetFilters

);


// ========================================
// MODAL EVENTS
// ========================================

$("closeModal")?.addEventListener(

    "click",

    closeModal

);


$("modalClose")?.addEventListener(

    "click",

    closeModal

);


document.querySelector(

    ".modal-close"

)?.addEventListener(

    "click",

    closeModal

);


$("goatModal")?.addEventListener(

    "close",

    () => {

        selectedGoatId = null;

    }

);


// ========================================
// RETRY FIREBASE CONNECTION
// ========================================

$("retryButton")?.addEventListener(

    "click",

    loadGoats

);


// ========================================
// NETWORK STATUS
// ========================================

window.addEventListener(

    "offline",

    () => {

        isLive = false;

        setConnectionStatus(

            "Offline — Last Known Data",

            "offline"

        );

    }

);


window.addEventListener(

    "online",

    loadGoats

);


// ========================================
// BACK TO TOP BUTTON
// ========================================

const backToTop =

    $("backToTop")

    || document.querySelector(".back-to-top");


if (backToTop) {

    backToTop.hidden = true;

    window.addEventListener(

        "scroll",

        () => {

            backToTop.hidden =

                window.scrollY < 400;

        },

        { passive: true }

    );

    backToTop.addEventListener(

        "click",

        () => {

            window.scrollTo({

                top: 0,

                behavior: "smooth"

            });

        }

    );

}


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

loadGoats();


// ========================================
// END OF COLLECTION.JS
// ========================================
