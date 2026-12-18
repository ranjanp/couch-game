// Crisp SVG food warrior previews & icons shared by host podium and phone controller

import { FOOD_CHARS, PALETTES } from "./constants.js";

export function renderFoodSvg(charIdx, colorIdx, { size = 84, showBlade = true } = {}) {
  const ch = FOOD_CHARS[charIdx % FOOD_CHARS.length] || FOOD_CHARS[0];
  const pal = PALETTES[colorIdx % PALETTES.length] || PALETTES[0];

  let bodyMarkup = "";
  switch (ch.id) {
    case "maki":
      bodyMarkup = `
        <circle cx="50" cy="52" r="30" fill="${ch.shell}" stroke="#201518" stroke-width="4"/>
        <circle cx="50" cy="52" r="23" fill="${ch.body}"/>
        <circle cx="48" cy="49" r="10.5" fill="${ch.inner}"/>
        <circle cx="58" cy="58" r="5.5" fill="${ch.inner2}"/>
        <circle cx="45" cy="46" r="3" fill="#ff9e8a" opacity="0.7"/>
      `;
      break;
    case "avo":
      bodyMarkup = `
        <path d="M50 20 C68 20 80 39 78 58 C76 74 65 82 50 82 C35 82 24 74 22 58 C20 39 32 20 50 20Z" fill="${ch.shell}" stroke="#201518" stroke-width="4"/>
        <path d="M50 26 C64 26 73 41 71 57 C70 69 61 76 50 76 C39 76 30 69 29 57 C27 41 36 26 50 26Z" fill="${ch.body}"/>
        <ellipse cx="50" cy="60" rx="11.5" ry="12.5" fill="${ch.inner}"/>
        <ellipse cx="47" cy="56" rx="4" ry="5" fill="#b8764b" opacity="0.65"/>
      `;
      break;
    case "donut":
      bodyMarkup = `
        <circle cx="50" cy="52" r="30" fill="${ch.shell}" stroke="#201518" stroke-width="4"/>
        <path d="M50 24 C67 24 78 36 77 52 C77 58 72 60 69 57 C66 64 59 68 50 67 C41 68 35 63 31 58 C27 61 23 57 23 52 C22 36 33 24 50 24Z" fill="${ch.body}"/>
        <circle cx="50" cy="52" r="9.5" fill="#231921" stroke="#201518" stroke-width="3"/>
        <rect x="33" y="34" width="6" height="2.8" rx="1.4" fill="#ffe159" transform="rotate(-24 36 35)"/>
        <rect x="59" y="33" width="6.5" height="2.8" rx="1.4" fill="#5be3ff" transform="rotate(25 62 34)"/>
        <rect x="64" y="47" width="6" height="2.8" rx="1.4" fill="#ffffff" transform="rotate(-35 67 48)"/>
        <rect x="30" y="49" width="6" height="2.8" rx="1.4" fill="#7cf78c" transform="rotate(30 33 50)"/>
      `;
      break;
    case "boba":
      bodyMarkup = `
        <rect x="53" y="13" width="7" height="24" rx="3" fill="${pal.primary}" stroke="#201518" stroke-width="3" transform="rotate(11 56 25)"/>
        <path d="M27 36 L73 36 L67 79 C66 82 62 83 50 83 C38 83 34 82 33 79 Z" fill="${ch.body}" stroke="#201518" stroke-width="4" stroke-linejoin="round"/>
        <ellipse cx="50" cy="36" rx="25" ry="7.5" fill="#fff8ee" stroke="#201518" stroke-width="3.5"/>
        <circle cx="40" cy="72" r="4.5" fill="${ch.inner}"/>
        <circle cx="50" cy="74" r="4.5" fill="${ch.inner}"/>
        <circle cx="60" cy="72" r="4.5" fill="${ch.inner}"/>
        <circle cx="45" cy="65" r="4" fill="${ch.inner}"/>
        <circle cx="55" cy="65" r="4" fill="${ch.inner}"/>
      `;
      break;
    case "bao":
      bodyMarkup = `
        <path d="M21 58 C21 36 35 23 50 22 C65 23 79 36 79 58 C79 74 68 81 50 81 C32 81 21 74 21 58Z" fill="${ch.body}" stroke="#201518" stroke-width="4"/>
        <path d="M44 25 Q50 32 56 25 M38 29 Q50 36 62 29" fill="none" stroke="#d9cbb3" stroke-width="3" stroke-linecap="round"/>
        <circle cx="34" cy="60" r="4.5" fill="#ff9eb5" opacity="0.65"/>
        <circle cx="66" cy="60" r="4.5" fill="#ff9eb5" opacity="0.65"/>
      `;
      break;
    case "melon":
      bodyMarkup = `
        <path d="M20 62 A32 32 0 0 0 80 62 L50 22 Z" fill="${ch.shell}" stroke="#201518" stroke-width="4" stroke-linejoin="round"/>
        <path d="M25 60 A27 27 0 0 0 75 60 L50 26 Z" fill="${ch.inner}"/>
        <path d="M29 58 A23 23 0 0 0 71 58 L50 28 Z" fill="${ch.body}"/>
        <ellipse cx="42" cy="58" rx="2" ry="3.2" fill="#201518"/>
        <ellipse cx="50" cy="63" rx="2" ry="3.2" fill="#201518"/>
        <ellipse cx="58" cy="58" rx="2" ry="3.2" fill="#201518"/>
      `;
      break;
    case "taco":
      bodyMarkup = `
        <path d="M20 60 C20 34 33 24 50 24 C67 24 80 34 80 60" fill="${ch.inner2}" stroke="#201518" stroke-width="3.5"/>
        <circle cx="37" cy="36" r="5" fill="${ch.inner}"/>
        <circle cx="62" cy="36" r="5" fill="${ch.inner}"/>
        <circle cx="50" cy="31" r="5" fill="#ffe159"/>
        <path d="M18 60 C18 40 32 32 50 32 C68 32 82 40 82 60 C82 74 70 80 50 80 C30 80 18 74 18 60Z" fill="${ch.body}" stroke="#201518" stroke-width="4"/>
        <circle cx="34" cy="66" r="2.2" fill="${ch.shell}"/>
        <circle cx="50" cy="71" r="2.2" fill="${ch.shell}"/>
        <circle cx="66" cy="65" r="2.2" fill="${ch.shell}"/>
      `;
      break;
    case "mochi":
    default:
      bodyMarkup = `
        <path d="M50 24 Q55 13 64 16 Q59 25 50 24Z" fill="#3bb559" stroke="#201518" stroke-width="2.5"/>
        <rect x="21" y="25" width="58" height="54" rx="18" fill="${ch.body}" stroke="#201518" stroke-width="4"/>
        <rect x="27" y="31" width="46" height="42" rx="13" fill="${ch.inner2}" opacity="0.4"/>
        <circle cx="33" cy="60" r="4.5" fill="#ff9eb5" opacity="0.65"/>
        <circle cx="67" cy="60" r="4.5" fill="#ff9eb5" opacity="0.65"/>
      `;
      break;
  }

  // Expressive eyes positioned cleanly on the character
  const eyeY = ch.id === "melon" ? 49 : ch.id === "taco" ? 54 : ch.id === "boba" ? 52 : 48;
  const eyes = `
    <circle cx="40" cy="${eyeY}" r="4.6" fill="#1a1216"/>
    <circle cx="60" cy="${eyeY}" r="4.6" fill="#1a1216"/>
    <circle cx="38.5" cy="${eyeY - 1.6}" r="1.7" fill="#ffffff"/>
    <circle cx="58.5" cy="${eyeY - 1.6}" r="1.7" fill="#ffffff"/>
    <path d="M46 ${eyeY + 5} Q50 ${eyeY + 9.5} 54 ${eyeY + 5}" fill="none" stroke="#1a1216" stroke-width="2.6" stroke-linecap="round"/>
  `;

  // Colored headband/aura ring so team/player identity pops immediately
  const ring = `
    <circle cx="50" cy="52" r="43" fill="none" stroke="${pal.primary}" stroke-width="5" stroke-dasharray="18 8" opacity="0.9"/>
    <path d="M26 30 Q50 22 74 30" fill="none" stroke="${pal.primary}" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="75" cy="29" r="5" fill="${pal.primary}" stroke="#201518" stroke-width="2.2"/>
  `;

  const blade = showBlade
    ? `<path d="M77 65 Q92 50 86 33 Q79 44 71 58 Z" fill="#f7fbff" stroke="${pal.primary}" stroke-width="2.5" stroke-linejoin="round"/>`
    : "";

  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <ellipse cx="50" cy="88" rx="28" ry="6" fill="rgba(0,0,0,0.34)"/>
    ${ring}
    ${bodyMarkup}
    ${eyes}
    ${blade}
  </svg>`;
}
