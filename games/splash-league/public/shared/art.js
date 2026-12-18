import { COLORS } from "./constants.js";

const ink = "#102f46";
const svg = (art, size = 100) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 2}" height="${size * 2}" viewBox="0 0 ${size} ${size}" fill="${ink}" stroke="${ink}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${art}</svg>`;

export const ball = svg(`
  <circle cx="50" cy="50" r="46" fill="#fffdf5"/>
  <g stroke="none">
    <path fill="#ff554e" d="M45 36Q10 52 12 76Q-5 53 12 23Q26 12 45 36"/>
    <path fill="#ffce27" d="M45 36Q49 14 31 8Q60 -5 83 18Q61 15 45 36"/>
    <path fill="#2a9fff" d="M45 36Q88 29 96 52Q94 83 65 94Q81 62 45 36"/>
    <path fill="#10cfa9" d="M45 36Q22 76 44 96Q34 95 26 89Q18 68 45 36"/>
    <path fill="${ink}" opacity=".15" d="M9 70Q76 100 91 30Q107 74 65 94Q32 104 9 70"/>
    <ellipse cx="43" cy="35" rx="10" ry="8" fill="#fff"/>
    <path d="M18 34Q23 23 33 19" stroke="#fff" stroke-width="6" fill="none" opacity=".8"/>
  </g><circle cx="50" cy="50" r="46" fill="none" stroke-width="6"/>`);

export const crown = svg(`
  <path fill="#ffcf2c" d="M17 78L6 29L32 46L50 15L68 46L94 29L82 78Z"/>
  <path fill="#fff68a" stroke="none" d="M16 41L34 54L51 24L39 64H22Z"/>
  <path fill="#ffad25" d="M16 70H84V83H16Z"/>
  <g fill="#ffeb54"><circle cx="8" cy="29" r="6"/><circle cx="50" cy="15" r="7"/><circle cx="92" cy="29" r="6"/></g>
  <path fill="#ff585d" d="M50 43L59 54L50 64L41 54Z"/>`);

export const duck = svg(`
  <path fill="#ffdd30" d="M81 53Q89 75 67 87Q51 95 26 88Q5 83 6 50Q19 62 37 54C21 25 44 6 65 10Q91 16 81 53Z"/>
  <path fill="#ffab1c" stroke="none" d="M10 62Q34 92 80 67Q76 90 42 89Q15 89 10 62"/>
  <path fill="#ff8036" d="M75 39Q90 44 96 38Q101 56 83 56L73 52Z"/>
  <circle cx="66" cy="31" r="4"/><ellipse fill="#ff8b54" stroke="none" cx="59" cy="43" rx="7" ry="4"/>
  <path fill="#fff06a" d="M54 62C28 51 25 71 19 64Q30 85 54 71" stroke="#e69723" stroke-width="3"/>
  <path d="M42 27Q45 19 54 19" stroke="#ffffbb" stroke-width="6" fill="none"/>`);

export const modeArt = [ball, crown, duck];

const eyes = `<g><ellipse cx="60" cy="69" rx="3" ry="5"/><ellipse cx="100" cy="69" rx="3" ry="5"/></g>`;
const blush = `<g fill="#ff8280" opacity=".75" stroke="none"><ellipse cx="50" cy="80" rx="8" ry="4"/><ellipse cx="110" cy="80" rx="8" ry="4"/></g>`;
const smile = `<path fill="none" d="M69 83Q76 90 80 82Q85 90 91 83" stroke-width="3"/><path d="M76 78H84L80 82Z" stroke-width="2"/>`;
const muzzle = `<ellipse fill="#ffefcc" stroke="none" cx="80" cy="84" rx="23" ry="14"/>${smile}`;
const shades = `<path d="M36 59L41 66Q44 84 62 81Q73 80 76 65H84Q87 80 98 81Q116 84 119 66L124 59Q80 54 36 59Z" fill="#0e2e47"/>
  <path fill="#388bb2" stroke="none" d="M45 62L60 61L49 73ZM90 61L107 62L94 75Z"/>
  <path stroke="white" d="M55 63L49 69M101 63L95 69M108 64L104 68M62 64L58 68" stroke-width="3"/>`;
const faces = [
  ["#ffa436", `<path fill="#ffae39" d="M34 64L30 19Q31 11 39 15L67 34M93 34L121 15Q129 11 130 19L126 64"/>
    <path fill="#ff7863" stroke="none" d="M40 48L38 24L59 39M101 39L122 24L120 48"/>`, `
    <path fill="#e36a24" stroke="none" d="M63 33L68 47L72 31M75 31L80 51L85 31M88 31L92 47L97 33M35 76L49 81L36 83M124 76L111 81L123 83"/>
    <path fill="#fff0c8" stroke="none" d="M41 87Q57 92 68 79Q80 68 92 79Q103 92 119 87Q90 123 41 87"/>
    ${shades}<path fill="#ff7761" d="M72 86Q80 111 88 86" stroke-width="3"/>${smile}
    <path d="M30 79L43 83M29 90L46 88M130 79L117 83M131 90L114 88" stroke-width="3"/>`],
  ["#173e5b", "", `<path fill="#fffdf2" stroke="none" d="M80 62C55 31 29 72 50 93Q80 114 110 93C131 72 105 31 80 62Z"/>
    ${eyes}${blush}<path d="M68 80Q80 68 92 80L80 88Z" fill="#ffb22d" stroke-width="3"/>
    <g transform="rotate(12 80 40)"><circle cx="78" cy="17" r="5" fill="#ffd935"/>
    <path d="M39 41Q41 16 80 17Q115 17 119 44Z" fill="#ff5c50"/>
    <path fill="#fff0df" d="M58 42Q62 16 80 17Q94 19 97 41Z" stroke-width="3"/>
    <path d="M73 43Q122 29 135 47Q117 57 73 43Z" fill="#ff7760"/></g>`],
  ["#fff6eb", `<path fill="#fff6eb" d="M45 50C-6 1 47 -21 64 36M96 36C113 -21 166 1 115 50"/>
    <path stroke="#ff9ba3" d="M38 14L54 41M122 14L106 41" stroke-width="10"/>`, `${eyes}${blush}${smile}<g fill="#ff91a1" stroke-width="3"><circle cx="114" cy="42" r="11"/><circle cx="126" cy="36" r="10"/><circle cx="121" cy="41" r="5" fill="#ffe541"/></g>`],
  ["#80df68", "", `<g fill="#80df68"><circle cx="54" cy="42" r="21"/><circle cx="106" cy="42" r="21"/></g>
    <path fill="#80df68" stroke="none" d="M38 49Q80 40 122 49V72H38Z"/>
    <g fill="white" stroke="none"><circle cx="54" cy="42" r="15"/><circle cx="106" cy="42" r="15"/></g>
    <circle cx="56" cy="44" r="6"/><circle cx="104" cy="44" r="6"/>${blush}<path d="M59 69Q80 75 101 69Q80 101 59 69" fill="#fc7279"/>`],
  ["#c68959", `<g fill="#e59b5a"><circle cx="45" cy="39" r="14"/><circle cx="115" cy="39" r="14"/></g>`,
    `${eyes}${muzzle}<path fill="#ff534d" d="M35 49L22 31L39 35Q79 15 124 42L124 54Q81 33 35 60L20 62Z"/>
    <path d="M41 76L28 72M44 85L25 87M119 76L132 72M116 85L135 87" stroke-width="3"/>`],
  ["#fffbef", `<circle cx="45" cy="37" r="19"/><circle cx="115" cy="37" r="19"/>`, `<ellipse cx="57" cy="65" rx="13" ry="16" transform="rotate(22 57 65)"/><ellipse cx="103" cy="65" rx="13" ry="16" transform="rotate(-22 103 65)"/>
    <path d="M56 62V64M104 62V64" stroke="white" stroke-width="6"/>${smile}${blush}<path fill="#43c883" d="M82 38Q93 10 116 20Q113 36 82 38Z"/>`],
  ["#ffda45", `<path fill="#ff992f" d="M59 43Q40 8 74 25Q66 0 99 12L87 40Z"/>`,
    `${eyes}<g stroke="none" fill="#ff753d"><circle cx="45" cy="80" r="10"/><circle cx="115" cy="80" r="10"/></g>
    <path d="M67 77Q81 62 94 77Q83 81 80 93Z" fill="#ff9239"/><path d="M61 40L79 52L87 41" fill="none" stroke="#fff28d" stroke-width="6"/>`],
  ["#c9ebf3", "", `<path fill="#709afa" d="M35 58Q80 31 125 58L125 72Q80 47 35 72Z"/>
    <g fill="#64e4eb"><circle cx="59" cy="65" r="17"/><circle cx="101" cy="65" r="17"/></g>${eyes}${muzzle}
    <path stroke="white" stroke-width="5" d="M51 60L56 55M93 60L98 55"/><path d="M52 86L26 82M54 91L32 96M108 86L134 82M106 91L128 96" stroke-width="3"/>`],
];

export function swimmer(look, color) {
  const [fur, ears, face] = faces[look];
  const ring = COLORS[color].primary;
  return svg(`
    <ellipse fill="${ring}" cx="80" cy="107" rx="73" ry="40"/>
    <path fill="#fffefa" stroke="none" d="M25 83L45 75L54 98L32 112ZM135 83L115 75L106 98L128 112Z"/>
    <ellipse fill="${ink}" cx="80" cy="102" rx="56" ry="23"/>
    ${ears}<path fill="${fur}" d="M34 74Q31 31 80 30Q129 31 126 74Q126 111 80 111Q34 111 34 74Z"/>
    ${face}
    <path fill="${ring}" d="M8 100Q17 122 80 119Q143 122 152 100C163 164 -3 164 8 100Z"/>
    <path fill="#fffefa" stroke="none" d="M34 117Q44 120 57 121L61 144Q48 143 36 138ZM126 117Q116 120 103 121L99 144Q112 143 124 138Z"/>
    <path fill="${ink}" fill-opacity=".16" stroke="none" d="M10 110C31 143 129 143 150 110C143 155 17 155 10 110Z"/>
    <path d="M64 126Q81 128 91 126M16 102Q16 97 21 94" stroke="white" stroke-opacity=".85" fill="none" stroke-width="5"/>
    <g fill="${fur}"><ellipse cx="48" cy="107" rx="13" ry="10" transform="rotate(17 48 107)"/><ellipse cx="112" cy="107" rx="13" ry="10" transform="rotate(-17 112 107)"/></g>
  `, 160);
}