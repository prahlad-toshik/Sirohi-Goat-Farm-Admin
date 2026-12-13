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
    addDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    serverTimestamp,
    query,
    orderBy,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";


// ========================================
// GLOBAL VARIABLES
// ========================================

let goats = [];
let bookings = [];

let unsubscribeGoats = null;
let unsubscribeBookings = null;

const $ = id => document.getElementById(id);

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
// MESSAGE MANAGEMENT
// ========================================

function showMessage(id, message, error = false) {

    const element = $(id);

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

                showMessage(
                    "loginError",
                    "Unauthorized admin account.",
                    true
                );

                return;
            }

            $("loginForm").reset();

        } catch (error) {

            console.error(error);

            showMessage(
                "loginError",
                "Login failed. Check email and password.",
                true
            );

        } finally {

            $("loginBtn").disabled = false;

            $("loginBtn").textContent =
                "Secure Login";

        }

    }
);


// ========================================
// AUTHENTICATION STATE
// ========================================

onAuthStateChanged(auth, async user => {

    stopListeners();

    if (user && user.uid === ADMIN_UID) {

        $("loginSection").hidden = true;

        $("dashboardSection").hidden = false;

        showPage("dashboardPage");

        loadGoats();

        loadBookings();

    } else {

        $("dashboardSection").hidden = true;

        $("loginSection").hidden = false;

        goats = [];
        bookings = [];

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
// LOGOUT
// ========================================

$("logoutBtn").addEventListener(
    "click",
    async () => {

        try {

            await signOut(auth);

        } catch (error) {

            showMessage(
                "appMessage",
                error.message,
                true
            );

        }

    }
);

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
// NAVIGATION
// ========================================

function showPage(pageId) {

    document.querySelectorAll(".page")
        .forEach(page => {

            page.hidden = true;

        });

    $(pageId).hidden = false;

    document.querySelectorAll("[data-page]")
        .forEach(button => {

            button.classList.toggle(
                "active",
                button.dataset.page === pageId
            );

        });

}

document.querySelectorAll("[data-page]")
    .forEach(button => {

        button.addEventListener("click", () => {

            if (!isAdmin()) return;

            if (button.dataset.page === "addGoatPage") {

                resetGoatForm();

            }

            showPage(button.dataset.page);

        });

    });


// ========================================
// LOAD GOATS IN REAL TIME
// ========================================

function loadGoats() {

    const goatQuery = query(
        collection(db, COLLECTIONS.GOATS),
        orderBy("createdAt", "desc")
    );

    unsubscribeGoats = onSnapshot(
        goatQuery,
        snapshot => {

            goats = snapshot.docs.map(item => ({

                ...item.data(),
                id: item.id

            }));

            updateDashboard();

            renderGoats();

            updateBookingDropdown();

        },
        error => {

            showMessage(
                "appMessage",
                error.message,
                true
            );

        }
    );

}


// ========================================
// DASHBOARD STATISTICS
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
// RENDER GOAT COLLECTION
// ========================================

function renderGoats() {

    const search =
        $("searchGoat").value.toLowerCase().trim();

    const status =
        $("statusFilter").value;

    const gender =
        $("genderFilter").value;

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

        return `

        <article class="goat-card">

            ${image ? `

                <img
                    src="${escapeHTML(image)}"
                    alt="${escapeHTML(goat.name)}"
                    loading="lazy"
                    style="width:100%;height:220px;object-fit:cover;"
                >

            ` : `

                <div style="font-size:65px;text-align:center;padding:30px;">
                    🐐
                </div>

            `}

            <div class="goat-details">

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
                    <strong>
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
// GOAT ACTION BUTTONS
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

            const id = $("goatId").value;

            const imageUrl =
                $("imageUrl").value.trim();

            if (imageUrl && !safeImageURL(imageUrl)) {

                throw new Error(
                    "Please enter a valid HTTPS image URL."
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

                imageUrl: imageUrl,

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

            if (
                !Number.isInteger(goat.age)
                || goat.age < 0
                || !Number.isFinite(goat.weight)
                || goat.weight <= 0
                || !Number.isFinite(goat.price)
                || goat.price < 0
            ) {

                throw new Error(
                    "Invalid age, weight or price."
                );

            }

            if (id) {

                await updateDoc(
                    doc(db, COLLECTIONS.GOATS, id),
                    goat
                );

            } else {

                await addDoc(
                    collection(db, COLLECTIONS.GOATS),
                    {
                        ...goat,
                        createdAt: serverTimestamp()
                    }
                );

            }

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

    if (!isAdmin()) return;

    const hasBooking = bookings.some(
        booking => booking.goatId === id
    );

    if (hasBooking) {

        alert(
            "This goat has booking records. Keep it for booking history."
        );

        return;

    }

    if (!confirm(
        "Are you sure you want to delete this goat?"
    )) return;

    try {

        requireAdmin();

        await deleteDoc(
            doc(db, COLLECTIONS.GOATS, id)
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

    $("formTitle").textContent =
        "Add New Goat";

    showMessage("formMessage", "");

}

$("resetGoatBtn").addEventListener(
    "click",
    resetGoatForm
);


// ========================================
// BOOKING GOAT DROPDOWN
// ========================================

function updateBookingDropdown() {

    const select = $("bookingGoat");

    const selected = select.value;

    select.replaceChildren(
        new Option("Select Goat", "")
    );

    goats.filter(
        goat => goat.status === "Available"
    ).forEach(goat => {

        select.add(
            new Option(
                `${goat.name} - ${money(goat.price)}`,
                goat.id
            )
        );

    });

    select.value = selected;

}


// ========================================
// CREATE BOOKING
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

        try {

            requireAdmin();

            const goatId = $("bookingGoat").value;

            const customerName =
                $("customerName").value.trim();

            const customerPhone =
                $("customerPhone").value.trim();

            const customerLocation =
                $("customerLocation").value.trim();

            const amount =
                Number($("bookingAmount").value);

            const status = $("bookingStatus").value;

            if (!customerName || !customerPhone) {

                throw new Error(
                    "Customer name and phone are required."
                );

            }

            if (
                !Number.isFinite(amount)
                || amount < 0
            ) {

                throw new Error(
                    "Invalid advance amount."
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

            await runTransaction(db, async transaction => {

                const goatSnapshot =
                    await transaction.get(goatRef);

                if (
                    !goatSnapshot.exists()
                    || goatSnapshot.data().status !== "Available"
                ) {

                    throw new Error(
                        "This goat is no longer available."
                    );

                }

                const goat = goatSnapshot.data();

                if (amount > Number(goat.price)) {

                    throw new Error(
                        "Advance cannot exceed goat price."
                    );

                }

                transaction.set(bookingRef, {

                    customerName,

                    customerPhone,

                    customerLocation,

                    goatId,

                    goatName: goat.name,

                    goatPrice: goat.price,

                    advanceAmount: amount,

                    status,

                    createdAt: serverTimestamp(),

                    updatedAt: serverTimestamp()

                });

                const goatStatus =
                    status === "Completed"
                        ? "Sold"
                        : status === "Cancelled"
                            ? "Available"
                            : "Booked";

                transaction.update(goatRef, {

                    status: goatStatus,

                    updatedAt: serverTimestamp()

                });

            });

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
        snapshot => {

            bookings = snapshot.docs.map(item => ({

                ...item.data(),

                id: item.id

            }));

            renderBookings();

        },
        error => {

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
// ========================================

function renderBookings() {

    const container = $("bookingList");

    if (!bookings.length) {

        container.innerHTML =
            "<p>No bookings available.</p>";

        return;

    }

    container.innerHTML = bookings.map(booking => {

        const date =
            booking.createdAt?.toDate()
                .toLocaleDateString("en-IN")
            ?? "Pending";

        const balance =
            Number(booking.goatPrice || 0)
            - Number(booking.advanceAmount || 0);

        return `

        <article class="goat-card"
                 style="padding:20px;margin-top:15px;">

            <h2>
                ${escapeHTML(booking.customerName)}
            </h2>

            <p>
                Goat: ${escapeHTML(booking.goatName)}
            </p>

            <p>
                Mobile: ${escapeHTML(booking.customerPhone)}
            </p>

            <p>
                Location: ${escapeHTML(booking.customerLocation)}
            </p>

            <p>
                Date: ${escapeHTML(date)}
            </p>

            <p>
                Total: ${money(booking.goatPrice)}
            </p>

            <p>
                Advance: ${money(booking.advanceAmount)}
            </p>

            <p>
                Balance: ${money(balance)}
            </p>

            <p>
                Status:
                <strong>
                    ${escapeHTML(booking.status)}
                </strong>
            </p>

            <div class="form-actions">

                ${booking.status === "Pending" ? `

                    <button
                        data-booking="${escapeHTML(booking.id)}"
                        data-status="Confirmed">
                        Confirm
                    </button>

                ` : ""}

                ${["Pending", "Confirmed"].includes(
                    booking.status
                ) ? `

                    <button
                        data-booking="${escapeHTML(booking.id)}"
                        data-status="Completed">
                        Complete
                    </button>

                    <button
                        data-booking="${escapeHTML(booking.id)}"
                        data-status="Cancelled">
                        Cancel
                    </button>

                ` : ""}

            </div>

        </article>

        `;

    }).join("");

}


// ========================================
// BOOKING STATUS ACTIONS
// ========================================

$("bookingList").addEventListener(
    "click",
    async event => {

        const button = event.target.closest(
            "button[data-booking]"
        );

        if (!button || !isAdmin()) return;

        const status = button.dataset.status;

        if (!confirm(
            `Change booking status to ${status}?`
        )) return;

        button.disabled = true;

        try {

            await updateBookingStatus(
                button.dataset.booking,
                status
            );

        } catch (error) {

            showMessage(
                "appMessage",
                error.message,
                true
            );

        } finally {

            button.disabled = false;

        }

    }
);


// ========================================
// UPDATE BOOKING AND GOAT STATUS
// ========================================

async function updateBookingStatus(id, status) {

    requireAdmin();

    const bookingRef = doc(
        db,
        COLLECTIONS.BOOKINGS,
        id
    );

    await runTransaction(db, async transaction => {

        const bookingSnapshot =
            await transaction.get(bookingRef);

        if (!bookingSnapshot.exists()) {

            throw new Error("Booking not found.");

        }

        const booking = bookingSnapshot.data();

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

        if (!allowed[booking.status]?.includes(status)) {

            throw new Error(
                "Invalid booking status change."
            );

        }

        const goatRef = doc(
            db,
            COLLECTIONS.GOATS,
            booking.goatId
        );

        const goatSnapshot =
            await transaction.get(goatRef);

        if (
            !goatSnapshot.exists()
            || goatSnapshot.data().status !== "Booked"
        ) {

            throw new Error(
                "Goat status has changed. Check the goat record."
            );

        }

        const goatStatus =
            status === "Completed"
                ? "Sold"
                : status === "Cancelled"
                    ? "Available"
                    : "Booked";

        transaction.update(bookingRef, {

            status,

            updatedAt: serverTimestamp()

        });

        transaction.update(goatRef, {

            status: goatStatus,

            updatedAt: serverTimestamp()

        });

    });

    showMessage(
        "appMessage",
        "Booking status updated successfully."
    );

}
