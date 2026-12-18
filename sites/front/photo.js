// Photo of the damage. A camera button in the chat bar; the photo is described by the
// assistant's own model (CIRCULAR's, or the visitor's if they added a key), and only that
// short description joins the case. Shops never get the photo.
import { App } from "./front-page.js";

const MAX_SIDE = 1024;
const PROMPT = "You help decide whether a broken laptop is worth repairing. Look at the photo and describe only what is visible, in at most 3 short lines: the part affected (screen, keyboard, hinge, body, port, battery bulge, liquid marks), how bad it looks, and the brand or model only if printed and readable. If it is not a laptop, say so. Do not guess a price.";
const CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

export class Photo {
  static engine = null;
  static bar = null;
  static input = null;
  static chip = null;

  static mount(bar, input, engine) {
    Photo.engine = engine;
    Photo.bar = bar;
    Photo.input = input;
    const label = document.createElement("label");
    label.className = "photo-btn";
    label.title = "Add a photo of the damage";
    label.innerHTML = CAMERA;
    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/*";
    file.className = "sr-only";
    file.setAttribute("aria-label", "Add a photo of the damage");
    file.addEventListener("change", () => {
      if (file.files[0]) Photo.describe(file.files[0]);
      file.value = "";
    });
    label.append(file);
    bar.prepend(label);
  }

  static showChip(src, text, error = false) {
    Photo.chip?.remove();
    const chip = document.createElement("div");
    chip.className = `photo-chip${error ? " error" : ""}`;
    chip.setAttribute("role", "status");
    if (src) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      chip.append(img);
    }
    const span = document.createElement("span");
    span.textContent = text;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "icon-btn x";
    close.setAttribute("aria-label", "Remove photo");
    close.textContent = "✕";
    close.addEventListener("click", () => {
      chip.remove();
      App.page.setPhotoNotes("");
    });
    chip.append(span, close);
    Photo.bar.before(chip);
    Photo.chip = chip;
  }

  static async toDataUrl(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  }

  static async describe(file) {
    const engine = Photo.engine;
    if (!file.type.startsWith("image/") || file.size > 15 * 1024 * 1024) {
      Photo.showChip(null, "Please use a photo (JPEG or PNG) under 15 MB.", true);
      return;
    }
    const router = engine?.userRouter;
    const funded = Boolean(router?.publisherFunded);
    const key = engine?.byokKey;
    if (!router?.baseUrl || (!funded && (!key || key === "demo"))) {
      Photo.showChip(null, "Photos work once the assistant is connected.", true);
      return;
    }
    let image;
    try {
      image = await Photo.toDataUrl(file);
    } catch {
      Photo.showChip(null, "That photo couldn't be read. Try another one.", true);
      return;
    }
    Photo.showChip(image, "Looking at your photo…");
    const model = engine.modelOverride || engine.top?.network?.config?.llm_config?.model_name;
    try {
      const response = await fetch(`${router.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(funded ? {} : { Authorization: `Bearer ${key}` }) },
        credentials: "omit",
        body: JSON.stringify({
          model,
          max_tokens: 400,
          messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: image } }] }],
        }),
      });
      if (!response.ok) {
        const plain = (response.headers.get("Content-Type") || "").startsWith("text/plain") ? (await response.text()).slice(0, 200) : "";
        Photo.showChip(image, plain || "Couldn't read the photo right now. You can describe the damage instead.", true);
        return;
      }
      const notes = await Photo.readText(response);
      if (!notes.trim()) {
        Photo.showChip(image, "Couldn't read the photo. You can describe the damage instead.", true);
        return;
      }
      App.page.setPhotoNotes(notes);
      Photo.showChip(image, `Photo added: ${notes.replace(/\s+/g, " ").slice(0, 90)}${notes.length > 90 ? "…" : ""}`);
      if (!Photo.input.value.trim()) {
        Photo.input.value = "I added a photo of the damage. ";
      }
      Photo.input.focus();
    } catch {
      Photo.showChip(image, "Couldn't reach the assistant. Check your connection and try again.", true);
    }
  }

  /**
   * Read a chat completion, plain JSON or a server-sent event stream.
   */
  static async readText(response) {
    const type = response.headers.get("Content-Type") || "";
    const raw = await response.text();
    if (!type.includes("event-stream")) {
      try {
        return JSON.parse(raw)?.choices?.[0]?.message?.content || "";
      } catch {
        return "";
      }
    }
    let text = "";
    for (const line of raw.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const chunk = JSON.parse(data);
        text += chunk?.choices?.[0]?.delta?.content || chunk?.choices?.[0]?.message?.content || "";
      } catch {
        // Ignore a partial line.
      }
    }
    return text;
  }
}
