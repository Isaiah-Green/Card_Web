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
// Collection: a binder of card slots, each with an optional sleeve behind it.
const SLOTS_PER_PAGE = 15;    // 3 rows of 5
const MAX_SIDE = 600;         // longest side of a saved image, in pixels

const binder = document.getElementById("binder");
const message = document.getElementById("collection-message");
const photoInput = document.getElementById("photo-input");
const sleeveInput = document.getElementById("sleeve-input");
const sleeveButton = document.getElementById("change-sleeve");
const prevButton = document.getElementById("prev-page");
const nextButton = document.getElementById("next-page");
const pageLabel = document.getElementById("page-label");

const cards = [];          // every uploaded picture, in order
const sleeves = {};        // sleeve image for each slot number
let page = 0;              // first page is 0
let pendingSleeve = null;  // picked sleeve image waiting to be placed

// A new empty page appears as soon as the last one is full.
function pageCount() {
    return Math.floor(cards.length / SLOTS_PER_PAGE) + 1;
}

function makeImage(className, src, alt) {
    const image = document.createElement("img");
    image.className = className;
    image.src = src;
    image.alt = alt;
    return image;
}

function renderBinder() {
    binder.replaceChildren();
    for (let i = 0; i < SLOTS_PER_PAGE; i++) {
        const number = page * SLOTS_PER_PAGE + i;
        const slot = document.createElement("li");
        slot.className = "slot";

        if (sleeves[number]) slot.appendChild(makeImage("sleeve", sleeves[number], ""));
        const card = cards[number];
        if (card) slot.appendChild(makeImage("photo", card.src, card.name));
        if (card?.copies) {
            // Pulled cards show how many copies you have when you hover over them.
            slot.tabIndex = 0;
            const badge = document.createElement("span");
            badge.className = "copies";
            badge.textContent = "Copies: " + card.copies;
            slot.appendChild(badge);
        }

        if (pendingSleeve) {
            const pick = document.createElement("button");
            pick.type = "button";
            pick.className = "slot-pick";
            pick.setAttribute("aria-label", "Put sleeve on slot " + (number + 1));
            pick.addEventListener("click", () => {
                sleeves[number] = pendingSleeve;
                setPendingSleeve(null);
            });
            slot.appendChild(pick);
        }
        binder.appendChild(slot);
    }

    pageLabel.textContent = `Page ${page + 1} of ${pageCount()}`;
    prevButton.disabled = page === 0;
    nextButton.disabled = page === pageCount() - 1;
}

// Returns a smaller copy of the image, keeping its shape.
async function shrinkImage(file) {
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();

        const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
    } finally {
        URL.revokeObjectURL(url);
    }
}

function showMessage(text) {
    message.textContent = text;
    message.hidden = text === "";
}

function setPendingSleeve(sleeve) {
    pendingSleeve = sleeve;
    sleeveButton.textContent = sleeve ? "Cancel" : "Change sleeve";
    showMessage(sleeve ? "Now click the slot that should get this sleeve." : "");
    renderBinder();
}

// Opens the file picker straight away, or cancels a sleeve not yet placed.
sleeveButton.addEventListener("click", () => {
    if (pendingSleeve) setPendingSleeve(null);
    else sleeveInput.click();
});
document.getElementById("make-new").addEventListener("click", () => photoInput.click());
prevButton.addEventListener("click", () => { page--; renderBinder(); });
nextButton.addEventListener("click", () => { page++; renderBinder(); });

sleeveInput.addEventListener("change", async () => {
    const file = sleeveInput.files[0];
    sleeveInput.value = "";
    if (!file) return;

    try {
        setPendingSleeve(await shrinkImage(file));
    } catch {
        showMessage("Could not open: " + file.name + ". Try a JPG or PNG.");
    }
});

photoInput.addEventListener("change", async () => {
    const files = [...photoInput.files];
    photoInput.value = "";    // lets the same photo be picked again
    const failed = [];
    setPendingSleeve(null);

    for (const file of files) {
        try {
            cards.push({ src: await shrinkImage(file), name: file.name });
            // Turn to the page that holds the newest card.
            page = Math.floor((cards.length - 1) / SLOTS_PER_PAGE);
            renderBinder();
        } catch {
            failed.push(file.name);
        }
    }

    if (failed.length) showMessage("Could not open: " + failed.join(", ") + ". Try a JPG or PNG.");
});

renderBinder();

// Shared by the Card Maker and the Pack Maker.
const MAX_PACKS = 5;      // each pack uses one token
const MIN_CARDS = 10;
const MAX_CARDS = 30;
const savedCards = [];    // { id, png, title, packId, rate }
const packs = [];         // { id, name, cover }
let nextId = 1;

// A random 8-digit ID that no other pack has.
function makeCode() {
    let code;
    do {
        code = String(10000000 + Math.floor(randomUnit() * 90000000));
    } while (packs.some(pack => pack.code === code));
    return code;
}

function randomUnit() {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

function createPack(name) {
    const pack = { id: nextId++, code: makeCode(), name: name || "Pack " + (packs.length + 1), cover: null };
    packs.push(pack);
    return pack;
}

// Card Maker: everything is drawn on a canvas so it can be saved as a PNG.
{
    const SCALE = 3;    // makes the PNG three times the size of the layout below

    // Shapes are lists of [x, y] corners, matching the drawn border formats.
    const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    const TEMPLATES = {
        banner: {
            width: 354, height: 326,
            art: box(4, 30, 346, 252),
            frames: [box(2, 2, 350, 28), box(4, 30, 346, 252), box(4, 282, 347, 42)],
            outline: box(2, 2, 350, 322),
            fills: { title: box(2, 2, 350, 28), bottom: box(4, 282, 347, 42) },
            areas: { title: box(2, 2, 350, 28), composer: box(4, 282, 347, 42), date: box(4, 282, 347, 42) },
            text: { title: [177, 16, 330, 18], composer: [94, 303, 160, 14], date: [263, 303, 150, 14] }
        },
        plain: {
            width: 376, height: 358,
            art: box(2, 2, 372, 354),
            frames: [box(2, 2, 372, 354)],
            outline: box(2, 2, 372, 354),
            fills: {},
            text: null
        },
        cover: {
            width: 376, height: 358,
            art: box(2, 2, 372, 354),
            frames: [box(2, 2, 372, 354)],
            outline: box(2, 2, 372, 354),
            fills: {},
            areas: { name: box(2, 2, 372, 354) },
            text: { name: [188, 40, 340, 30] }
        },
        hexagon: {
            width: 392, height: 414,
            art: [[196, 32], [389, 208], [196, 384], [3, 208]],
            frames: [
                [[196, 3], [389, 105], [389, 309], [196, 411], [3, 309], [3, 105]],
                [[196, 32], [389, 208], [196, 384], [3, 208]]
            ],
            outline: [[196, 3], [389, 105], [389, 309], [196, 411], [3, 309], [3, 105]],
            fills: {},
            plate: true,    // the title sits in its own little box
            areas: {
                title: [[196, 3], [389, 105], [389, 208], [3, 208], [3, 105]],
                composer: [[3, 208], [389, 208], [389, 309], [196, 411], [3, 309]],
                date: [[3, 208], [389, 208], [389, 309], [196, 411], [3, 309]]
            },
            text: { title: [196, 55, 176, 17], composer: [55, 303, 92, 13], date: [337, 303, 92, 13] }
        }
    };

    const canvas = document.getElementById("card-canvas");
    const artInput = document.getElementById("art-input");
    const textBox = document.getElementById("card-text");
    const note = document.getElementById("maker-message");
    const fields = {
        title: document.getElementById("card-title"),
        composer: document.getElementById("card-composer"),
        date: document.getElementById("card-date"),
        name: document.getElementById("set-name")
    };
    const hints = { title: "Title", composer: "Composer", date: "Date made", name: "Set name" };

    const colors = {
        title: document.getElementById("title-color"),
        bottom: document.getElementById("bottom-color"),
        text: document.getElementById("text-color")
    };
    const shapeColor = document.getElementById("shape-color");
    const shapeSize = document.getElementById("shape-size");
    const deleteButton = document.getElementById("delete-shape");
    const zoomInput = document.getElementById("art-zoom");

    // Corners of each shape, for a radius of 1. A circle is handled separately.
    const ring = (count, radius = () => 1) => Array.from({ length: count }, (_, i) => {
        const angle = -Math.PI / 2 + i * 2 * Math.PI / count;
        return [Math.cos(angle) * radius(i), Math.sin(angle) * radius(i)];
    });
    const SHAPES = {
        square: box(-0.8, -0.8, 1.6, 1.6),
        triangle: ring(3),
        diamond: ring(4),
        hexagon: ring(6),
        star: ring(10, i => i % 2 ? 0.45 : 1)
    };

    let template = TEMPLATES.banner;
    let art = null;          // the uploaded picture
    const view = { x: 0, y: 0, zoom: 1 };    // how the picture is moved and zoomed
    const shapes = [];       // added shapes: { type, x, y, size, color }
    let selected = null;     // the shape or text being edited
    let dragging = null;
    let moved = false;       // stops a drag from also opening the file picker

    function trace(ctx, points) {
        ctx.beginPath();
        points.forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.closePath();
    }

    function traceShape(ctx, shape) {
        if (shape.type === "circle") {
            ctx.beginPath();
            ctx.arc(shape.x, shape.y, shape.size, 0, 2 * Math.PI);
        } else {
            trace(ctx, SHAPES[shape.type].map(([x, y]) => [shape.x + x * shape.size, shape.y + y * shape.size]));
        }
    }

    // Where each piece of text is. Each border style remembers its own positions.
    function textItems(ctx) {
        if (!template.text) return [];
        template.positions ??= {};
        return Object.entries(template.text).map(([name, [x, y, maxWidth, size]]) => {
            const spot = template.positions[name] ??= { x, y };
            const value = fields[name].value.trim();
            ctx.font = `bold ${size}px sans-serif`;
            const width = Math.min(ctx.measureText(value || hints[name]).width, maxWidth);
            return { name, spot, value, width, maxWidth, size };
        });
    }

    const textBoxAt = (item, x, y) => box(x - item.width / 2, y - item.size / 2 - 2, item.width, item.size + 4);

    // Where the picture sits. It always covers the whole centre shape, so the
    // position is limited to how far the picture overhangs.
    function artFrame() {
        const xs = template.art.map(p => p[0]);
        const ys = template.art.map(p => p[1]);
        const left = Math.min(...xs), top = Math.min(...ys);
        const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
        const fit = Math.max(width / art.naturalWidth, height / art.naturalHeight) * view.zoom;
        const w = art.naturalWidth * fit, h = art.naturalHeight * fit;
        const reachX = (w - width) / 2, reachY = (h - height) / 2;
        view.x = Math.min(reachX, Math.max(-reachX, view.x));
        view.y = Math.min(reachY, Math.max(-reachY, view.y));
        return { x: left + (width - w) / 2 + view.x, y: top + (height - h) / 2 + view.y, w, h };
    }

    // forExport leaves out the grey hints and the selection outline.
    function draw(target, forExport) {
        target.width = template.width * SCALE;
        target.height = template.height * SCALE;
        const ctx = target.getContext("2d");
        ctx.scale(SCALE, SCALE);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const paint = (points, color) => {
            trace(ctx, points);
            ctx.fillStyle = color;
            ctx.fill();
        };

        // Card body and its sections. Outside the outline stays see-through.
        paint(template.outline, template === TEMPLATES.hexagon ? colors.bottom.value : "#ffffff");
        for (const [name, points] of Object.entries(template.fills)) paint(points, colors[name].value);

        const xs = template.art.map(p => p[0]);
        const ys = template.art.map(p => p[1]);
        const left = Math.min(...xs), top = Math.min(...ys);
        const width = Math.max(...xs) - left, height = Math.max(...ys) - top;

        paint(template.art, "#ffffff");
        if (art) {
            // Fill the centre shape, trimming whatever hangs over.
            const frame = artFrame();
            ctx.save();
            trace(ctx, template.art);
            ctx.clip();
            ctx.drawImage(art, frame.x, frame.y, frame.w, frame.h);
            ctx.restore();
        } else if (!forExport) {
            ctx.fillStyle = "#8a9099";
            ctx.font = "16px sans-serif";
            ctx.fillText("Click to add a picture", left + width / 2, top + height / 2);
        }

        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 3;
        ctx.lineJoin = "round";
        template.frames.forEach(frame => { trace(ctx, frame); ctx.stroke(); });

        // Shapes go over the border but never outside the card.
        ctx.save();
        trace(ctx, template.outline);
        ctx.clip();
        shapes.forEach(shape => {
            traceShape(ctx, shape);
            ctx.fillStyle = shape.color;
            ctx.fill();
        });
        ctx.restore();

        const texts = textItems(ctx);
        for (const item of texts) {
            const { x, y } = item.spot;
            if (template.plate && item.name === "title" && (item.value || !forExport)) {
                const plate = box(x - item.width / 2 - 12, y - 15, item.width + 24, 30);
                paint(plate, colors.title.value);
                ctx.stroke();
            }
            if (!item.value && forExport) continue;
            ctx.fillStyle = item.value ? colors.text.value : "#8a9099";
            ctx.font = `bold ${item.size}px sans-serif`;
            ctx.fillText(item.value || hints[item.name], x, y, item.maxWidth);
        }

        if (forExport || !selected) return;
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = "#1d6fe0";
        ctx.lineWidth = 2;
        if (selected.type) {
            traceShape(ctx, selected);
            ctx.stroke();
        } else {
            const item = texts.find(text => text.name === selected.name);
            if (item) { trace(ctx, textBoxAt(item, item.spot.x, item.spot.y)); ctx.stroke(); }
        }
    }

    const redraw = () => {
        canvas.style.cursor = art ? "move" : "pointer";
        draw(canvas, false);
    };

    function exportPng() {
        const output = document.createElement("canvas");
        draw(output, true);
        return output.toDataURL("image/png");
    }

    function renderDraft() {
        const list = document.getElementById("draft-pack");
        list.replaceChildren(...savedCards.map(card => {
            const item = document.createElement("li");
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Delete";
            remove.addEventListener("click", () => {
                if (card.packId) removeFromPack(card);
                savedCards.splice(savedCards.indexOf(card), 1);
                renderDraft();
                renderPacks();
            });
            item.append(makeImage("", card.png, card.title || "Untitled card"), remove);
            return item;
        }));
        document.getElementById("draft-empty").hidden = savedCards.length > 0;
    }

    // Card and pack cover designs are kept apart, so switching loses nothing.
    let coverMode = false;
    let parked = { template: TEMPLATES.cover, art: null, shapes: [], view: { x: 0, y: 0, zoom: 1 } };

    document.getElementById("toggle-mode").addEventListener("click", event => {
        coverMode = !coverMode;
        const current = { template, art, shapes: shapes.splice(0), view: { ...view } };
        ({ template, art } = parked);
        shapes.push(...parked.shapes);
        Object.assign(view, parked.view);
        zoomInput.value = view.zoom;
        parked = current;

        event.target.textContent = coverMode ? "Switch to card" : "Switch to pack cover";
        document.getElementById("maker-mode").textContent =
            coverMode ? "Designing a pack cover (plain outline)" : "Designing a card";
        document.querySelector(".templates").hidden = coverMode;
        document.getElementById("style-label").hidden = coverMode;
        textBox.hidden = coverMode || !template.text;
        document.getElementById("pack-fields").hidden = !coverMode;
        document.getElementById("card-colors").hidden = !template.text;
        colors.title.parentElement.hidden = coverMode;
        colors.bottom.parentElement.hidden = coverMode;
        document.getElementById("save-card").textContent = coverMode ? "Save pack cover" : "Save card";
        document.getElementById("draft-heading").hidden = coverMode;
        document.getElementById("draft-pack").hidden = coverMode;
        document.getElementById("draft-empty").hidden = coverMode || savedCards.length > 0;
        note.textContent = "";
        select(null);
    });

    document.querySelectorAll("[data-template]").forEach(button => {
        button.addEventListener("click", () => {
            template = TEMPLATES[button.dataset.template];
            document.querySelectorAll("[data-template]").forEach(other =>
                other.setAttribute("aria-pressed", other === button));
            textBox.hidden = !template.text;
            document.getElementById("card-colors").hidden = !template.text;
            // Pull back any shape that would now be off the card.
            shapes.forEach(shape => {
                if (!inside(template.outline, shape)) {
                    shape.x = template.width / 2;
                    shape.y = template.height / 2;
                }
            });
            select(null);
        });
    });

    const context = canvas.getContext("2d");

    // Mouse or finger position, in card units.
    function pointer(event) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left) / rect.width * template.width,
            y: (event.clientY - rect.top) / rect.height * template.height
        };
    }

    // isPointInPath expects canvas pixels, so scale the point back up.
    const inPath = point => context.isPointInPath(point.x * SCALE, point.y * SCALE);
    function inside(points, point) {
        trace(context, points);
        return inPath(point);
    }

    function select(item) {
        selected = item;
        deleteButton.disabled = !item?.type;
        if (item?.type) {
            shapeColor.value = item.color;
            shapeSize.value = item.size;
        }
        redraw();
    }

    canvas.addEventListener("pointerdown", event => {
        const point = pointer(event);
        // Text is on top, then the newest shape.
        const text = textItems(context).find(item => inside(textBoxAt(item, item.spot.x, item.spot.y), point));
        const shape = !text && [...shapes].reverse().find(s => { traceShape(context, s); return inPath(point); });
        const spot = text ? text.spot : shape;

        moved = false;
        select(text ? { name: text.name } : shape || null);
        if (!spot) {
            // Dragging the picture itself moves it inside the frame.
            if (art && inside(template.art, point)) {
                dragging = { pan: true, startX: point.x, startY: point.y, fromX: view.x, fromY: view.y };
                canvas.setPointerCapture(event.pointerId);
            }
            return;
        }
        moved = true;

        dragging = { text, spot, dx: spot.x - point.x, dy: spot.y - point.y };
        canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", event => {
        if (!dragging) return;
        const point = pointer(event);

        if (dragging.pan) {
            const dx = point.x - dragging.startX, dy = point.y - dragging.startY;
            if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
            view.x = dragging.fromX + dx;
            view.y = dragging.fromY + dy;
            redraw();
            return;
        }
        const { text, spot } = dragging;
        const x = point.x + dragging.dx;
        const y = point.y + dragging.dy;

        // Text must stay in its section; a shape's centre must stay on the card.
        const allowed = (nx, ny) => text
            ? textBoxAt(text, nx, ny).every(([cx, cy]) => inside(template.areas[text.name], { x: cx, y: cy }))
            : inside(template.outline, { x: nx, y: ny });

        // If the full move is blocked, slide along the edge instead.
        if (allowed(x, y)) Object.assign(spot, { x, y });
        else if (allowed(x, spot.y)) spot.x = x;
        else if (allowed(spot.x, y)) spot.y = y;
        redraw();
    });

    const stopDragging = () => { dragging = null; };
    canvas.addEventListener("pointerup", stopDragging);
    canvas.addEventListener("pointercancel", stopDragging);

    // Clicking an empty part of the centre shape opens the file picker.
    canvas.addEventListener("click", event => {
        // With a picture in place, use "Add picture" to swap it.
        if (!art && !moved && inside(template.art, pointer(event))) artInput.click();
    });

    document.querySelectorAll("[data-shape]").forEach(button => {
        button.addEventListener("click", () => {
            const shape = {
                type: button.dataset.shape,
                x: template.width / 2,
                y: template.height / 2,
                size: Number(shapeSize.value),
                color: shapeColor.value
            };
            shapes.push(shape);
            select(shape);
        });
    });
    shapeColor.addEventListener("input", () => {
        if (selected?.type) { selected.color = shapeColor.value; redraw(); }
    });
    shapeSize.addEventListener("input", () => {
        if (selected?.type) { selected.size = Number(shapeSize.value); redraw(); }
    });
    zoomInput.addEventListener("input", () => {
        view.zoom = Number(zoomInput.value);
        redraw();
    });
    deleteButton.addEventListener("click", () => {
        shapes.splice(shapes.indexOf(selected), 1);
        select(null);
    });
    Object.values(colors).forEach(input => input.addEventListener("input", () => redraw()));

    document.getElementById("add-art").addEventListener("click", () => artInput.click());

    artInput.addEventListener("change", async () => {
        const file = artInput.files[0];
        artInput.value = "";
        if (!file) return;

        try {
            const image = new Image();
            image.src = await shrinkImage(file);
            await image.decode();
            art = image;
            Object.assign(view, { x: 0, y: 0, zoom: 1 });
            zoomInput.value = 1;
            note.textContent = "";
            redraw();
        } catch {
            note.textContent = "Could not open that file. Try a JPG or PNG.";
        }
    });

    Object.values(fields).forEach(field => field.addEventListener("input", redraw));

    document.getElementById("save-card").addEventListener("click", () => {
        if (!art) {
            note.textContent = "Add a picture first.";
            return;
        }
        if (!coverMode) {
            savedCards.push({ id: nextId++, png: exportPng(), title: fields.title.value.trim(), packId: null, rate: 0 });
            renderDraft();
            renderPacks();
            note.textContent = "Card saved.";
            return;
        }

        const name = fields.name.value.trim();
        const target = document.getElementById("cover-target");
        let pack = packs.find(p => p.id === Number(target.value));
        if (!name) {
            note.textContent = "Give the set a name first.";
        } else if (!pack && packs.length >= MAX_PACKS) {
            note.textContent = "No pack tokens left. Choose an existing pack or delete one.";
        } else {
            pack ??= createPack(name);
            pack.name = name;
            pack.cover = exportPng();
            renderPacks();
            target.value = pack.id;
            note.textContent = "Cover saved to " + name + ".";
        }
    });

    document.getElementById("download-card").addEventListener("click", () => {
        if (!art) {
            note.textContent = "Add a picture first.";
            return;
        }
        const link = document.createElement("a");
        link.href = exportPng();
        link.download = ((coverMode ? fields.name : fields.title).value.trim() || "card") + ".png";
        link.click();
    });

    redraw();
}

// Pack Maker: drag saved cards into packs and set the pull rates.
const SAVED_PER_PAGE = 15;
let savedPage = 0;
let openPackId = null;

const packNote = document.getElementById("pack-message");
const cardsIn = pack => savedCards.filter(card => card.packId === pack.id);
const openedPack = () => packs.find(pack => pack.id === openPackId);
const round = number => Math.round(number * 100) / 100;

// Makes the rates add up to "total", keeping their proportions.
function scaleRates(cards, total) {
    const sum = cards.reduce((all, card) => all + card.rate, 0);
    cards.forEach(card => card.rate = sum > 0 ? card.rate / sum * total : total / cards.length);
}

// A new card gets an even share; the others shrink to make room.
function addToPack(card, pack) {
    const members = cardsIn(pack);
    if (card.packId) return;
    if (members.length >= MAX_CARDS) {
        packNote.textContent = pack.name + " is full (" + MAX_CARDS + " cards).";
        return;
    }
    const count = members.length + 1;
    scaleRates(members, 100 * (count - 1) / count);
    card.rate = 100 / count;
    card.packId = pack.id;
    openPackId = pack.id;
    packNote.textContent = "";
    renderPacks();
}

function removeFromPack(card) {
    const pack = packs.find(p => p.id === card.packId);
    card.packId = null;
    card.rate = 0;
    scaleRates(cardsIn(pack), 100);
}

function makeSlot(src, alt) {
    const slot = document.createElement("li");
    slot.className = "slot";
    if (src) slot.appendChild(makeImage("", src, alt));
    return slot;
}

function makeButton(label, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.addEventListener("click", onClick);
    return button;
}

function allowDrop(element, pack) {
    element.addEventListener("dragover", event => {
        event.preventDefault();
        element.classList.add("drag-over");
    });
    element.addEventListener("dragleave", () => element.classList.remove("drag-over"));
    element.addEventListener("drop", event => {
        event.preventDefault();
        element.classList.remove("drag-over");
        const id = Number(event.dataTransfer.getData("text/plain"));
        const card = savedCards.find(c => c.id === id);
        const target = pack || openedPack();
        if (card && target) addToPack(card, target);
    });
}

function renderSaved() {
    const free = savedCards.filter(card => !card.packId);
    const pages = Math.max(1, Math.ceil(free.length / SAVED_PER_PAGE));
    savedPage = Math.min(savedPage, pages - 1);

    const slots = [];
    for (let i = 0; i < SAVED_PER_PAGE; i++) {
        const card = free[savedPage * SAVED_PER_PAGE + i];
        const slot = makeSlot(card?.png, card?.title || "Untitled card");
        if (card) {
            // Dragging works with a mouse; clicking also works on phones.
            const button = makeButton("Add " + (card.title || "card") + " to the open pack", () => {
                const pack = openedPack();
                if (pack) addToPack(card, pack);
                else packNote.textContent = "Make or select a pack first.";
            });
            button.draggable = true;
            button.addEventListener("dragstart", event => event.dataTransfer.setData("text/plain", card.id));
            slot.appendChild(button);
        }
        slots.push(slot);
    }
    document.getElementById("saved-binder").replaceChildren(...slots);
    document.getElementById("saved-label").textContent = `Page ${savedPage + 1} of ${pages}`;
    document.getElementById("saved-prev").disabled = savedPage === 0;
    document.getElementById("saved-next").disabled = savedPage === pages - 1;
}

function renderShelf() {
    const slots = [];
    for (let i = 0; i < MAX_PACKS; i++) {
        const pack = packs[i];
        const slot = makeSlot(pack?.cover, pack?.name);
        if (pack) {
            const button = makeButton("Open " + pack.name, () => { openPackId = pack.id; renderPacks(); });
            if (!pack.cover) button.textContent = pack.name;
            allowDrop(slot, pack);
            slot.appendChild(button);
            slot.classList.toggle("selected", pack.id === openPackId);
        }
        slots.push(slot);
    }
    document.getElementById("pack-shelf").replaceChildren(...slots);
}

// Says what is stopping a pack from being opened, or "" if it is ready.
function packProblem(pack) {
    const members = cardsIn(pack);
    const total = members.reduce((all, card) => all + card.rate, 0);
    if (members.length < MIN_CARDS) return `Add ${MIN_CARDS - members.length} more cards.`;
    if (members.some(card => card.rate <= 0)) return "Every card needs a rate above 0.";
    if (Math.abs(total - 100) > 0.15) return "Rates must add up to 100%.";
    return "";
}

function renderStatus() {
    const pack = openedPack();
    const members = cardsIn(pack);
    const total = members.reduce((all, card) => all + card.rate, 0);
    document.getElementById("pack-status").textContent =
        `${pack.name}: ${members.length} of ${MAX_CARDS} cards, total ${round(total)}%. ` + (packProblem(pack) || "Ready.");
}

function renderEditor() {
    const pack = openedPack();
    document.getElementById("pack-editor").hidden = !pack;
    if (!pack) return;
    document.getElementById("edit-name").value = pack.name;
    document.getElementById("pack-id").textContent = pack.code;

    const members = cardsIn(pack);
    const slots = [];
    for (let i = 0; i < Math.max(MIN_CARDS, Math.min(MAX_CARDS, members.length + 1)); i++) {
        const card = members[i];
        const item = document.createElement("li");
        const frame = document.createElement("div");
        frame.className = "slot";
        item.appendChild(frame);

        if (card) {
            frame.appendChild(makeImage("", card.png, card.title || "Untitled card"));

            const rate = document.createElement("label");
            rate.className = "rate";
            const input = document.createElement("input");
            input.type = "number";
            input.min = "0.01";
            input.max = "100";
            input.step = "0.01";
            input.value = round(card.rate);
            input.setAttribute("aria-label", "Pull rate for " + (card.title || "card"));
            input.addEventListener("input", () => { card.rate = Number(input.value); renderStatus(); });
            rate.append(input, "%");

            const remove = makeButton("Remove from pack", () => { removeFromPack(card); renderPacks(); });
            remove.className = "remove-card";
            remove.textContent = "Remove";
            item.append(rate, remove);
        }
        slots.push(item);
    }
    document.getElementById("pack-cards").replaceChildren(...slots);
    renderStatus();
}

function renderPacks() {
    const left = MAX_PACKS - packs.length;
    document.getElementById("tokens").textContent = `Pack tokens left: ${left} of ${MAX_PACKS}`;
    document.getElementById("new-pack").disabled = left === 0;

    // The "Save cover to" list in the Card Maker.
    const target = document.getElementById("cover-target");
    const chosen = target.value;
    const options = packs.map(pack => new Option(pack.name, pack.id));
    if (left > 0) options.unshift(new Option("New pack (uses 1 token)", "new"));
    target.replaceChildren(...options);
    if (options.some(option => option.value === chosen)) target.value = chosen;

    renderSaved();
    renderShelf();
    renderEditor();
    renderLibrary();
}

document.getElementById("new-pack").addEventListener("click", () => {
    openPackId = createPack().id;
    renderPacks();
});
document.getElementById("saved-prev").addEventListener("click", () => { savedPage--; renderSaved(); });
document.getElementById("saved-next").addEventListener("click", () => { savedPage++; renderSaved(); });
document.getElementById("edit-name").addEventListener("change", event => {
    openedPack().name = event.target.value.trim() || openedPack().name;
    renderPacks();
});
document.getElementById("even-split").addEventListener("click", () => {
    const members = cardsIn(openedPack());
    members.forEach(card => card.rate = 100 / members.length);
    renderEditor();
});
document.getElementById("delete-pack").addEventListener("click", () => {
    cardsIn(openedPack()).forEach(card => { card.packId = null; card.rate = 0; });
    packs.splice(packs.indexOf(openedPack()), 1);
    openPackId = null;
    renderPacks();
});
// Open: browse the packs, then open one.
const OPENS_PER_DAY = 3;    // pack opens each user gets per day
const CARDS_PER_OPEN = 5;   // cards pulled from one pack

const librarySearch = document.getElementById("pack-search");
const libraryMessage = document.getElementById("library-message");
const opener = document.getElementById("opener");
const stage = document.getElementById("opener-stage");
const hint = document.getElementById("opener-hint");
const skipButton = document.getElementById("opener-skip");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

// Opens used today (the day changes at midnight UTC). This only remembers the
// count in this browser; the database will enforce the real limit later.
const today = () => new Date().toISOString().slice(0, 10);
let opens = { day: today(), count: 0 };
try {
    const saved = JSON.parse(localStorage.getItem("opens"));
    if (saved?.day === today()) opens = saved;
} catch { /* no saved count */ }

const opensLeft = () => OPENS_PER_DAY - (opens.day === today() ? opens.count : 0);

function recordOpen() {
    opens = { day: today(), count: (opens.day === today() ? opens.count : 0) + 1 };
    try { localStorage.setItem("opens", JSON.stringify(opens)); } catch { /* ignore */ }
}

function renderLibrary() {
    document.getElementById("opens-left").textContent =
        `Opens left today: ${opensLeft()} of ${OPENS_PER_DAY}`;

    const query = librarySearch.value.trim().toLowerCase();
    const found = packs.filter(pack =>
        !query || pack.name.toLowerCase().includes(query) || pack.code.includes(query));

    libraryMessage.textContent = !packs.length
        ? "No packs yet. Make one in Pack Maker."
        : !found.length ? "Couldn't find pack with that ID or name." : "";

    document.getElementById("library").replaceChildren(...found.map(pack => {
        const item = document.createElement("li");
        item.className = "tile-item";

        const tile = makeButton("Open " + pack.name + ", ID " + pack.code, () => tryOpen(pack));
        tile.className = "tile";
        tile.classList.toggle("not-ready", Boolean(packProblem(pack)));

        if (pack.cover) {
            tile.appendChild(makeImage("", pack.cover, ""));
        } else {
            const placeholder = document.createElement("div");
            placeholder.className = "placeholder";
            placeholder.textContent = pack.name;
            tile.appendChild(placeholder);
        }

        const caption = document.createElement("span");
        caption.className = "tile-caption";
        const name = document.createElement("strong");
        name.textContent = pack.name;
        const code = document.createElement("small");
        code.textContent = "ID " + pack.code;
        caption.append(name, code);
        tile.appendChild(caption);

        item.appendChild(tile);
        return item;
    }));
}

librarySearch.addEventListener("input", renderLibrary);

function tryOpen(pack) {
    const problem = packProblem(pack);
    if (problem) {
        libraryMessage.textContent = `${pack.name} isn't ready to open. ${problem}`;
    } else if (opensLeft() <= 0) {
        libraryMessage.textContent = "No opens left today. Come back tomorrow.";
    } else {
        libraryMessage.textContent = "";
        openPack(pack);
    }
}

// Picks one card, where each card's chance is its rate.
function pickCard(members) {
    const total = members.reduce((all, card) => all + card.rate, 0);
    let roll = randomUnit() * total;
    for (const card of members) {
        roll -= card.rate;
        if (roll < 0) return card;
    }
    return members[members.length - 1];
}

// The overlay. "session" changes whenever it closes or is skipped, which stops any
// animation that is still running.
let session = 0;
let phase = "closed";    // "animating", "cards", "summary" or "closed"
let pulled = [];
let advanceCards = null;

const wait = ms => new Promise(resolve => setTimeout(resolve, reduceMotion.matches ? 0 : ms));

function packFace(pack, className) {
    const face = document.createElement("div");
    face.className = "pack-face " + className;
    if (pack.cover) face.style.backgroundImage = `url("${pack.cover}")`;
    else face.textContent = pack.name;
    return face;
}

function closeOpener() {
    session++;
    phase = "closed";
    advanceCards = null;
    opener.classList.remove("show");
    setTimeout(() => {
        if (!opener.classList.contains("show")) {
            opener.hidden = true;
            stage.replaceChildren();
        }
    }, reduceMotion.matches ? 0 : 300);
}

async function openPack(pack) {
    const mine = ++session;
    const members = cardsIn(pack);
    recordOpen();

    // New cards go straight to the Collection (and cannot be put in packs).
    // A card you already own is not added again; its copy count goes up instead.
    pulled = Array.from({ length: CARDS_PER_OPEN }, () => {
        const card = pickCard(members);
        const owned = cards.find(item => item.sourceId === card.id);
        if (owned) {
            owned.copies++;
            return { card, isNew: false, copies: owned.copies };
        }
        cards.push({ src: card.png, name: card.title || "Untitled card", sourceId: card.id, copies: 1 });
        return { card, isNew: true, copies: 1 };
    });
    if (pulled.some(entry => entry.isNew)) page = Math.floor((cards.length - 1) / SLOTS_PER_PAGE);
    renderBinder();
    renderLibrary();

    const art = document.createElement("div");
    art.className = "pack-art enter";
    const flash = document.createElement("div");
    flash.className = "flash";
    art.append(packFace(pack, "bottom"), packFace(pack, "top"), flash);
    stage.replaceChildren(art);

    phase = "animating";
    hint.textContent = "";
    skipButton.textContent = "Skip";
    opener.hidden = false;
    void opener.offsetWidth;    // lets the fade-in start from invisible
    opener.classList.add("show");
    skipButton.focus();

    await wait(700);
    if (session !== mine) return;
    art.classList.replace("enter", "shake");
    await wait(900);
    if (session !== mine) return;
    art.classList.replace("shake", "tear");
    await wait(800);
    if (session !== mine) return;
    showCards(mine);
}

// One card at a time. Swipe (or click, or use the arrow keys) for the next one.
function showCards(mine) {
    phase = "cards";
    skipButton.textContent = "Skip";
    let index = 0;
    let busy = false;
    const deck = document.createElement("div");
    deck.className = "deck";
    stage.replaceChildren(deck);

    // Turn off the browser's own image dragging, which would cancel the swipe.
    const cardImage = card => {
        const image = makeImage("", card.png, card.title || "Untitled card");
        image.draggable = false;
        return image;
    };

    function draw() {
        if (index >= pulled.length) return showSummary();
        const entry = pulled[index];
        hint.textContent = `Card ${index + 1} of ${pulled.length}. ` + (entry.isNew
            ? "New! Added to your Collection."
            : `Duplicate. You now have ${entry.copies} copies.`);
        const front = cardImage(entry.card);
        const behind = pulled[index + 1] && cardImage(pulled[index + 1].card);
        behind?.classList.add("behind");
        deck.replaceChildren(...[behind, front].filter(Boolean));
        enableSwipe(front);
    }

    async function advance(direction) {
        if (busy) return;
        busy = true;
        const front = deck.lastElementChild;
        front.style.transition = "transform 0.3s ease-in, opacity 0.3s";
        front.style.transform = `translateX(${direction * innerWidth}px) rotate(${direction * 25}deg)`;
        front.style.opacity = 0;
        await wait(300);
        if (session !== mine) return;
        index++;
        busy = false;
        draw();
    }

    function enableSwipe(front) {
        let startX = null;
        let distance = 0;
        front.addEventListener("pointerdown", event => {
            startX = event.clientX;
            distance = 0;
            front.setPointerCapture(event.pointerId);
            front.style.transition = "none";
        });
        front.addEventListener("pointermove", event => {
            if (startX === null) return;
            distance = event.clientX - startX;
            front.style.transform = `translateX(${distance}px) rotate(${distance / 25}deg)`;
        });
        front.addEventListener("pointerup", () => {
            if (startX === null) return;
            startX = null;
            // A long swipe or a simple tap goes to the next card.
            if (Math.abs(distance) > 80 || Math.abs(distance) < 5) {
                advance(distance < 0 ? -1 : 1);
            } else {
                front.style.transition = "transform 0.2s";
                front.style.transform = "";
            }
        });
        front.addEventListener("pointercancel", () => {
            startX = null;
            front.style.transition = "transform 0.2s";
            front.style.transform = "";
        });
    }

    advanceCards = advance;
    draw();
}

function showSummary() {
    phase = "summary";
    advanceCards = null;
    const fresh = pulled.filter(entry => entry.isNew).length;
    const dupes = pulled.length - fresh;
    hint.textContent = `${fresh} new card${fresh === 1 ? "" : "s"} added to your Collection.` +
        (dupes ? ` ${dupes} duplicate${dupes === 1 ? " was" : "s were"} counted as copies instead.` : "");
    skipButton.textContent = "Done";

    const list = document.createElement("ul");
    list.className = "summary";
    list.replaceChildren(...pulled.map(entry => {
        const item = document.createElement("li");
        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = entry.isNew ? "New" : `Duplicate (${entry.copies} copies)`;
        item.append(makeImage("", entry.card.png, entry.card.title || "Untitled card"), tag);
        return item;
    }));
    stage.replaceChildren(list);
    skipButton.focus();
}

skipButton.addEventListener("click", () => {
    if (phase === "summary") {
        closeOpener();
    } else if (phase !== "closed") {
        session++;    // stops the animation or card flow
        showSummary();
    }
});

document.addEventListener("keydown", event => {
    if (opener.hidden) return;
    if (event.key === "Escape") skipButton.click();
    else if (event.key === "ArrowRight") advanceCards?.(1);
    else if (event.key === "ArrowLeft") advanceCards?.(-1);
});

allowDrop(document.getElementById("pack-cards"));
renderPacks();