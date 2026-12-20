// Small +254 tag shown in front of the field while a local phone number is typed.
export function looksLikePhone(value) {
  return /^[0-9][0-9\s]*$/.test(value.trim());
}

export default function PhonePrefix({ value }) {
  if (!looksLikePhone(value)) return null;
  return <span aria-hidden="true" className="shrink-0 rounded-md bg-mall-700 px-2 py-0.5 text-xs font-semibold text-cream/80">+254</span>;
}
