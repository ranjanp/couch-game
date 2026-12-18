import { modeArt } from "./art.js";
import { MODES } from "./constants.js";

export const byId = id => document.getElementById(id);
export const icon = name => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="/games/splash-league/shared/icons.svg#${name}"/></svg>`;

export function loadIcons() {
  for (const element of document.querySelectorAll("[data-icon]")) {
    element.insertAdjacentHTML("afterbegin", icon(element.dataset.icon));
  }
}

export function modeButtons(onSelect) {
  const buttons = MODES.map((mode, index) => {
    const button = document.createElement("button");
    button.className = "mode";
    button.innerHTML = `${modeArt[index]}<span>${mode.name}</span>`;
    button.title = mode.goal;
    button.onclick = () => onSelect(index);
    return button;
  });
  byId("modes").replaceChildren(...buttons);
  return selected => buttons.forEach((button, index) => {
    button.classList.toggle("selected", selected === index);
    button.setAttribute("aria-pressed", String(selected === index));
  });
}