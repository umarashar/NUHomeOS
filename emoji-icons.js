// Draws the line icon wherever an icon slot holds an emoji, so every screen (and anything saved earlier) looks the same.
// Only the slots made for icons are touched: what people type is left as they typed it.
import { EMOJI } from './icons.js';
import { lineIcon } from './pictures.js';

const SLOTS = '.pic, .em, .ini, .heart, .rocket, .moon, .confetti span';
export const iconFor = (mark) => EMOJI[String(mark).replace(/[\uFE0E\uFE0F]/g, '').trim()];

function draw(el) {
  if (el.firstElementChild) return;
  const key = iconFor(el.textContent);
  if (key) el.innerHTML = lineIcon(key);
}
const look = (node) => {
  if (node.nodeType !== 1) return;
  if (node.matches(SLOTS)) draw(node);
  node.querySelectorAll(SLOTS).forEach(draw);
};

export function watchIcons(root = document.body) {
  look(root);
  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.target.nodeType === 1 && c.target.matches(SLOTS)) draw(c.target);
      c.addedNodes.forEach(look);
    }
  }).observe(root, { childList: true, subtree: true });
}
