// Who is who at a glance: each person has a colour and an initial, the same on every phone and the big screen.
import { esc } from './ui.js';
import { sharedColour } from './logic.js';

export const shade = (app, id) => 'p-' + (app.colours()[id] || 'none');
export const shadeOf = (app, who) => 'p-' + sharedColour(who, app.colours());
export const initial = (app, id, cls = '') => {
  const name = app.nameOf(id), face = app.face(id);
  if (face.startsWith('data:image/')) return `<span class="ini face ${shade(app, id)} ${cls}" role="img" aria-label="${esc(name)}" style="background-image:url(${esc(face)})"></span>`;
  return `<span class="ini ${shade(app, id)} ${cls}" role="img" aria-label="${esc(name)}">${esc([...name][0]?.toUpperCase() || '?')}</span>`;
};
// no names on an event means the whole family
export const peopleOn = (app, who) => (who?.length ? who : app.family());
export function initials(app, who, cls = '') {
  const ids = peopleOn(app, who), shown = ids.slice(0, ids.length > 5 ? 4 : 5);
  return `<span class="inis">${shown.map((id) => initial(app, id, cls)).join('')}${ids.length > shown.length ? `<span class="ini p-none ${cls}">+${ids.length - shown.length}</span>` : ''}</span>`;
}
