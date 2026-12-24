// The mascot, drawn as a picture the card renderer can place (the app's own
// Owl component needs the theme's CSS, which a card has no access to). The
// lighter blues are for the dark cards, so the owl stays readable on navy.
const OWL_BODY = "M100 32 C140 32 158 58 157 90 C166 126 162 168 140 192 Q100 212 60 192 C38 168 34 126 43 90 C42 58 60 32 100 32 Z";
const OWL_FACE = "M100 80 C88 63 57 61 47.5 81 C40 101 58 125 100 143 C142 125 160 101 152.5 81 C143 61 112 63 100 80 Z";
const OWL_WING = "M-11 0 C-15 20 -12 44 -1 58 C3 63 9 61 11 54 C16 36 15 16 11 2 C7 -6 -7 -6 -11 0 Z";

export function owlSvg(dark = false): string {
  const body = dark ? "#3b5bb0" : "#26428b";
  const wing = dark ? "#2d4690" : "#1f336e";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><g transform="translate(0 -18)"><rect x="76" y="193" width="16" height="10" rx="5" fill="#e3af64"/><rect x="108" y="193" width="16" height="10" rx="5" fill="#e3af64"/><path fill="${body}" d="${OWL_BODY}"/><clipPath id="c"><path d="${OWL_BODY}"/></clipPath><g clip-path="url(#c)"><ellipse cx="100" cy="186" rx="33" ry="32" fill="#f4f6fb"/></g><g transform="translate(50 128) scale(-1 1)"><path fill="${wing}" d="${OWL_WING}"/></g><g transform="translate(150 128)"><path fill="${wing}" d="${OWL_WING}"/></g><path fill="#f4f6fb" d="${OWL_FACE}"/><g transform="translate(49.16 76.22) scale(.82)"><circle cx="29" cy="29" r="24.7" fill="#f4f6fb"/><circle cx="95" cy="29" r="24.7" fill="#f4f6fb"/><circle cx="31" cy="31" r="11" fill="#14214a"/><circle cx="34.8" cy="27.2" r="3.6" fill="#fff"/><circle cx="93" cy="31" r="11" fill="#14214a"/><circle cx="96.8" cy="27.2" r="3.6" fill="#fff"/><g fill="none" stroke="#e3af64" stroke-width="8.4"><circle cx="29" cy="29" r="24.7"/><circle cx="95" cy="29" r="24.7"/><path d="M52.6 24 Q62 15.5 71.4 24" stroke-width="6.4" stroke-linecap="round"/></g></g><path fill="#e3af64" d="M95 121 Q100 119.4 105 121 L101.2 130.5 Q100 132.6 98.8 130.5 Z"/></g></svg>`;
}
