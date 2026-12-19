// Mounts the CIRCULAR assistant into the app card, adds the quick-start chips and the
// photo button to its composer, and asks before a booking. Adapted from the
// agentify-website skill's templates/site.js.
import { App, BOOKING_DIALOG } from "./front-page.js";
import { Photo } from "./photo.js";
import { confirmDialog } from "./dialog.js";

export class AssistantMount {
  static GREETING = "Hi! What's going on with your laptop? Tell me the brand, roughly how old it is, and what happened.";

  static DIALOGS = {
    book_on_whatsapp: BOOKING_DIALOG,
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      const engine = booted.engine;
      AssistantMount.engine = engine;
      AssistantMount.defaultReview = engine.onActionConfirm;
      engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = engine.onConsent;
      engine.onConsent = AssistantMount.consent;
      App.page.observeShops(engine.trace);
      AssistantMount.enhanceComposer(engine);
      // Feedback goes to CIRCULAR's own proxy, so it's offered only when that proxy runs.
      if (engine.userRouter?.publisherFunded && engine.userRouter.baseUrl) {
        App.page.feedbackUrl = new URL("feedback", `${engine.userRouter.baseUrl.replace(/\/$/, "")}/`).href;
      }
      const needsKey = AssistantMount.needsKey(engine);
      if (needsKey) {
        status.className = "assistant-alert";
        status.textContent = "The assistant is offline right now. Add your own AI key below to use it.";
        document.querySelector("#agent-app .byok")?.setAttribute("open", "");
      } else {
        status.textContent = "Assistant ready.";
        AssistantMount.greet();
      }
      return engine;
    } catch (error) {
      status.className = "assistant-alert";
      status.textContent = "The assistant couldn't load. Please refresh the page.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Put the quick-start chips above the composer, the photo button inside it, and wire
   * the header's New chat button to the runtime's own.
   */
  static enhanceComposer(engine) {
    const bar = document.querySelector("#agent-app .ns-inputbar");
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!bar || !input || !send) return;
    input.placeholder = "Describe the problem…";
    input.setAttribute("aria-label", "Describe your laptop's problem");
    input.setAttribute("enterkeyhint", "send");

    const chips = document.getElementById("chips");
    if (chips) {
      bar.before(chips);
      chips.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-prompt]");
        if (!button || send.disabled) return;
        input.value = button.dataset.prompt;
        send.click();
      });
      const hide = () => { chips.hidden = true; };
      send.addEventListener("click", hide);
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") hide(); });
    }

    Photo.mount(bar, input, engine);

    document.getElementById("reset-chat")?.addEventListener("click", () => {
      document.getElementById("ns-newchat")?.click();
      App.page.resetCase();
      if (chips) chips.hidden = false;
      AssistantMount.greet();
      input.focus();
    });
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await confirmDialog(content);
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
  }

  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    const { refusal, ...shown } = details;
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: shown,
      refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static reviewDetails(action, args) {
    if (action === "book_on_whatsapp") {
      const check = App.page.checkBooking(args);
      if (!check.ok) {
        return { refusal: check.reason };
      }
      return App.page.bookingDetails(check);
    }
    return {};
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
