const views = document.querySelectorAll(".view");
const links = document.querySelectorAll(".menu-item");

// Show the section named in the address bar, or the first one.
function showView() {
    const wanted = location.hash.slice(1);
    const current = [...views].find(v => v.id === wanted) || views[0];

    views.forEach(v => v.hidden = v !== current);
    links.forEach(link => {
        if (link.hash === "#" + current.id) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });
}

window.addEventListener("hashchange", showView);
showView();
// Collection: pick photos, shrink them, and add them as cards.
const CARD_SIZE = 100;
const photoInput = document.getElementById("photo-input");
const binder = document.getElementById("binder");
const message = document.getElementById("collection-message");

document.getElementById("make-new").addEventListener("click", () => photoInput.click());

// Returns a 100x100 copy of the image. The whole picture is kept, not cropped.
async function shrinkImage(file) {
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();

        const canvas = document.createElement("canvas");
        canvas.width = CARD_SIZE;
        canvas.height = CARD_SIZE;

        const scale = Math.min(CARD_SIZE / image.naturalWidth, CARD_SIZE / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        canvas.getContext("2d").drawImage(
            image, (CARD_SIZE - width) / 2, (CARD_SIZE - height) / 2, width, height
        );
        return canvas.toDataURL("image/png");
    } finally {
        URL.revokeObjectURL(url);
    }
}

photoInput.addEventListener("change", async () => {
    const files = [...photoInput.files];
    photoInput.value = "";    // lets the same photo be picked again
    const failed = [];

    for (const file of files) {
        try {
            const picture = document.createElement("img");
            picture.src = await shrinkImage(file);
            picture.alt = file.name;
            picture.width = CARD_SIZE;
            picture.height = CARD_SIZE;

            const card = document.createElement("li");
            card.className = "card";
            card.appendChild(picture);
            binder.appendChild(card);
        } catch {
            failed.push(file.name);
        }
    }

    message.textContent = failed.length
        ? "Could not open: " + failed.join(", ") + ". Try a JPG or PNG."
        : "";
    message.hidden = !failed.length && binder.children.length > 0;
});