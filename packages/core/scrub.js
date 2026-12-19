// Remove personal details from text a visitor typed before it is stored anywhere: phone
// numbers, emails, UPI ids and long digit runs such as Aadhaar or account numbers.
// Prices like 55000 or ₹1,20,000 are kept: they matter for the case and identify no one.
// Names can't be removed reliably by a rule, so feedback never asks for one.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const UPI = /\b[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}\b/g;
// +91 98765 43210, 098765-43210, 9876543210, and any run of 10+ digits with separators.
// The look-arounds stop a match inside a longer number, or inside a price grouped with
// commas (1,20,000), but a comma that just ends a sentence doesn't count.
const PHONE = /(?:\+?91[\s-]?)?(?<!\d|\d,)[6-9](?:[\s-]?\d){9}(?!\d|,\d)/g;
const LONG_DIGITS = /(?<!\d|\d,|₹)\d(?:[\s-]?\d){9,}(?!\d|,\d)/g;

/**
 * Remove personal details from one piece of text.
 *
 * :param text: What the visitor typed.
 * :param max: The most characters to keep.
 * :return: The cleaned text.
 */
export function scrub(text, max = 400) {
  return String(text ?? "")
    .replace(EMAIL, "[email]")
    .replace(UPI, "[upi]")
    .replace(PHONE, "[phone]")
    .replace(LONG_DIGITS, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Say whether text still holds something scrub() would remove.
 */
export function hasPersonalData(text) {
  const s = String(text ?? "");
  return [EMAIL, UPI, PHONE, LONG_DIGITS].some((re) => {
    re.lastIndex = 0;
    const found = re.test(s);
    re.lastIndex = 0;
    return found;
  });
}
