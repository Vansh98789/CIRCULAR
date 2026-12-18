// Optional photo step. The visitor's own vision model describes visible damage, and only
// that short text joins the case. The photo goes only to the model provider the visitor
// chose, on their key, like their chat messages. It never goes to a shop site.
import { App } from "./front-page.js";

const MAX_SIDE = 1024;
const PROMPT = "You help decide whether a broken laptop is worth repairing. Look at the photo and describe only what is visible, in at most 4 short lines: the part affected (screen, keyboard, hinge, body, port, battery bulge, liquid marks), how bad it looks, and the brand or model only if printed and readable. If it is not a laptop, say so. Do not guess a price.";

export class Photo {
  static engine = null;

  static attach(engine) {
    Photo.engine = engine;
    const input = document.getElementById("photo-input");
    const button = document.getElementById("photo-describe");
    if (!input || !button) return;
    input.addEventListener("change", () => Photo.preview(input.files[0]));
    button.addEventListener("click", () => Photo.describe(input.files[0]));
    Photo.syncModelField();
  }

  // Default the vision model to the chat's own model: Gemini models read images.
  static syncModelField() {
    const field = document.getElementById("photo-model");
    if (!field || field.value) return;
    const engine = Photo.engine;
    field.value = engine?.modelOverride || engine?.top?.network?.config?.llm_config?.model_name || "";
  }

  static status(text, error = false) {
    const el = document.getElementById("photo-status");
    el.textContent = text;
    el.classList.toggle("error", error);
  }

  static preview(file) {
    const img = document.getElementById("photo-preview");
    if (!file) {
      img.hidden = true;
      return;
    }
    img.src = URL.createObjectURL(file);
    img.hidden = false;
    Photo.status("Photo ready. It stays in this browser until you choose to describe it.");
  }

  /**
   * Shrink the photo to at most MAX_SIDE pixels and encode it as JPEG, to keep the request small.
   */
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
    if (!file) {
      Photo.status("Choose a photo first.", true);
      return;
    }
    if (!file.type.startsWith("image/") || file.size > 15 * 1024 * 1024) {
      Photo.status("Use a JPEG or PNG photo under 15 MB.", true);
      return;
    }
    const key = engine?.byokKey;
    const router = engine?.userRouter?.baseUrl;
    if (!engine || !key || key === "demo" || !router || engine.userRouter.publisherFunded) {
      Photo.status("Add your AI provider key in AI model settings below first.", true);
      return;
    }
    Photo.syncModelField();
    const model = document.getElementById("photo-model").value.trim();
    if (!model) {
      Photo.status("Enter a vision model name.", true);
      return;
    }
    Photo.status("Describing the photo with your model…");
    try {
      const image = await Photo.toDataUrl(file);
      const response = await fetch(`${router.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        credentials: "omit",
        body: JSON.stringify({
          model,
          max_tokens: 300,
          messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: image } }] }],
        }),
      });
      if (!response.ok) {
        const text = (await response.text()).slice(0, 200);
        Photo.status(`The model could not read the photo (HTTP ${response.status}). Try a vision model such as a Gemini model. ${text}`, true);
        return;
      }
      const data = await response.json();
      const notes = data?.choices?.[0]?.message?.content;
      if (typeof notes !== "string" || !notes.trim()) {
        Photo.status("The model gave no description. Try another vision model.", true);
        return;
      }
      App.page.setPhotoNotes(notes);
      Photo.status("Added to your case. The assistant will use these notes; shops only see the text the assistant writes.");
    } catch (error) {
      Photo.status(`Could not reach the model: ${error.message}`, true);
    }
  }
}
