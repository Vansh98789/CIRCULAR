// One confirmation dialog for anything that can't be undone, used by the page's own
// buttons and by the assistant (site.js), so both ask the same way.

/**
 * Ask the visitor to confirm.
 *
 * :param content: {title, sentence, confirm, decline, details: {label: value}, exact?}
 * :return: A promise of true when the visitor confirms.
 */
export function confirmDialog(content) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.className = "review-sentence";
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const entries = Object.entries(content.details || {});
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        if (label === "Message") description.className = "review-message";
        list.append(term, description);
      }
      dialog.append(list);
    }
    if (content.exact) {
      const exact = document.createElement("details");
      const label = document.createElement("summary");
      label.textContent = "Technical details";
      const text = document.createElement("pre");
      text.textContent = content.exact;
      exact.append(label, text);
      exact.open = !entries.length;
      dialog.append(exact);
    }
    const actions = document.createElement("div");
    actions.className = "review-actions";
    const confirmButton = document.createElement("button");
    confirmButton.className = "review-confirm";
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", () => dialog.close("confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", () => dialog.close("decline"));
    actions.append(declineButton, confirmButton);
    dialog.append(actions);
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
