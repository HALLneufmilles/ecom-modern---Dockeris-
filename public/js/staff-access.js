"use strict";

const staffMessage = document.querySelector("#staff-message");
const staffAccess = document.querySelector("#staff-access");
const staffProfile = document.querySelector("#staff-profile");

async function staffRequest(action, data) {
    const options = data === undefined ? {} : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
    };
    const response = await fetch(`/seller/access/${action}`, options);
    if (!response.ok) {
        const error = new Error("Accès indisponible. Réessayez dans quelques instants.");
        error.status = response.status;
        if (response.status === 401 || response.status === 400) {
            error.message = "Accès refusé. Vérifiez les informations saisies.";
        } else if (response.status === 429) {
            error.message = "Trop de tentatives. Réessayez dans 15 minutes.";
        }
        throw error;
    }
    return action === "profile" ? response.json() : undefined;
}

function showStaffProfile(profile) {
    const fields = staffProfile.querySelectorAll("[data-profile]");
    for (const field of fields) {
        const key = field.dataset.profile;
        field.textContent = key === "fullName" ? profile?.fullName ?? "" : profile?.company?.[key] ?? "";
    }
    staffAccess.classList.toggle("hide", Boolean(profile));
    staffProfile.classList.toggle("hide", !profile);
}

function submitStaffForm(id, action, onSuccess) {
    document.getElementById(id).addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector("button");
        button.disabled = true;
        staffMessage.textContent = "";
        try {
            await staffRequest(action, Object.fromEntries(new FormData(form)));
            form.reset();
            await onSuccess();
        } catch (error) {
            staffMessage.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    });
}

submitStaffForm("staff-login", "login", async () => showStaffProfile(await staffRequest("profile")));
submitStaffForm("staff-activation", "activate", () => {
    document.getElementById("staff-activation").closest("details").open = false;
    staffMessage.textContent = "Mot de passe enregistré. Vous pouvez vous connecter.";
});
submitStaffForm("staff-password-change", "password", () => {
    showStaffProfile();
    staffMessage.textContent = "Mot de passe modifié. Reconnectez-vous.";
});
document.querySelector("#staff-logout").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        await staffRequest("logout", {});
        showStaffProfile();
        staffMessage.textContent = "Vous êtes déconnecté.";
    } catch (error) {
        staffMessage.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});
staffRequest("profile").then(showStaffProfile).catch((error) => {
    if (error.status !== 401) staffMessage.textContent = error.message;
});
