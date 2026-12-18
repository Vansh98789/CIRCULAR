// WhatsApp booking links.
//
// Many Indian repair shops run on WhatsApp, not booking software, so CIRCULAR's booking
// step is a pre-filled message the visitor sends themselves. The link carries only what
// the visitor confirmed in the dialog: the laptop, the problem and the option they chose.
// It never carries the visitor's name or number; WhatsApp sends from their own account.

const MAX_FIELD = 160;

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_FIELD);
}

/**
 * Write the booking message.
 *
 * :param input: {shopName, device, issue, option, price, preferredTime?, source?}
 * :return: The message text.
 */
export function bookingMessage(input) {
  const lines = [
    `Hello ${clean(input.shopName)},`,
    `I found you on CIRCULAR and would like to book a repair.`,
    `Laptop: ${clean(input.device)}`,
    `Problem: ${clean(input.issue)}`,
    `Option: ${clean(input.option)}${input.price ? ` (listed ${clean(input.price)})` : ""}`,
  ];
  if (clean(input.preferredTime)) {
    lines.push(`Preferred time: ${clean(input.preferredTime)}`);
  }
  lines.push("Could you confirm the price and when I can bring it in?");
  return lines.join("\n");
}

/**
 * Build the wa.me link. With no number (a demo shop), WhatsApp opens the message and
 * lets the visitor choose the recipient, so no stranger is messaged by mistake.
 *
 * :param phone: Digits such as "919876543210", or null.
 * :param message: The message text.
 * :return: The https://wa.me/ URL.
 */
export function whatsappLink(phone, message) {
  const digits = phone ? String(phone).replace(/\D/g, "") : "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
