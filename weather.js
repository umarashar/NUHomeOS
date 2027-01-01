// The weather at home, from Open-Meteo (free, no key). Only rounded home coordinates are sent.
import { t, locale } from './i18n.js';
import { esc, openSheet, remember, recall } from './ui.js';
import { HOME } from './solat.js';

const KEY = 'homeos-weather';
const FRESH = 30 * 60000, TOO_OLD = 3 * 3600000;
const URL_ = `https://api.open-meteo.com/v1/forecast?latitude=${HOME[0].toFixed(2)}&longitude=${HOME[1].toFixed(2)}&timezone=Asia%2FKuala_Lumpur&forecast_days=5`
  + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'
  + '&hourly=temperature_2m,precipitation_probability,weather_code'
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max';

const saved = () => { try { return JSON.parse(recall(KEY) || 'null'); } catch { return null; } };
// WMO weather codes, in the few kinds that matter here
const kind = (code) => (code >= 95 ? ['⛈️', 'wxStorm'] : code >= 51 ? ['🌧️', 'wxRain'] : code >= 45 ? ['🌫️', 'wxFog'] : code >= 3 ? ['☁️', 'wxCloudy'] : code >= 1 ? ['⛅', 'wxPartly'] : ['☀️', 'wxClear']);
const picture = (code) => `<span aria-hidden="true">${kind(code)[0]}</span>`;
// the clock at home, as Open-Meteo writes it: 2027-01-01T20
const hourAtHome = (now) => new Date(now + 8 * 3600000).toISOString().slice(0, 13);
const say = (when, how) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...how }).format(new Date(when + 'Z'));

// A small button on Home; nothing at all until there is a fairly recent reading.
export function weatherChip(now = Date.now()) {
  const w = saved();
  if (!w || now - w.at > TOO_OLD) return '';
  return `<button type="button" class="weather" data-act="weather">${picture(w.code)}<b>${w.temp}°</b><span>${t('weatherHigh', { n: w.high })}${w.rain >= 30 ? ' · ' + t('weatherRain', { n: w.rain }) : ''}</span><span class="more" aria-hidden="true">›</span></button>`;
}

// Everything behind the button: now, the coming hours and the coming days.
export function openWeather(now = Date.now()) {
  const w = saved();
  if (!w) return;
  const from = hourAtHome(now), today = from.slice(0, 10);
  const hours = (w.hours || []).filter((h) => h.time.slice(0, 13) >= from).slice(0, 12);
  const days = (w.days || []).filter((d) => d.day >= today);
  const fact = (name, value) => (value === undefined || value === null ? '' : `<div><small>${t(name)}</small><b>${esc(value)}</b></div>`);
  openSheet(t('weather'), `<div class="stack wx">
    <div class="wxnow"><span class="pic">${picture(w.code)}</span><div><b>${w.temp}°</b><span>${t(kind(w.code)[1])}</span></div></div>
    <div class="wxfacts">${fact('wxFeels', w.feels === undefined ? null : w.feels + '°')}${fact('wxHumidity', w.humidity === undefined ? null : w.humidity + '%')}${fact('wxWind', w.wind === undefined ? null : w.wind + ' km/h')}${fact('wxUv', w.uv)}</div>
    ${hours.length ? `<p class="label">${t('wxHours')}</p><div class="wxhours">${hours.map((h) => `<div><small>${esc(say(h.time, { hour: 'numeric' }))}</small>${picture(h.code)}<b>${h.temp}°</b><em>${h.rain}%</em></div>`).join('')}</div>` : ''}
    ${days.length ? `<p class="label">${t('wxDays')}</p><ul class="card list">${days.map((d) => `<li class="row"><span class="main"><span class="title">${esc(d.day === today ? t('today') : say(d.day + 'T00:00', { weekday: 'long' }))}</span></span>
      ${picture(d.code)}<em>${d.rain}%</em><span class="wxrange"><b>${d.high}°</b> ${d.low}°</span></li>`).join('')}</ul>` : ''}
    <p class="muted small">${t('wxSource', { time: new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit' }).format(new Date(w.at)) })}</p></div>`);
}

let asking = false;
export async function refreshWeather(done) {
  const w = saved();
  // a reading saved by an older version has no hours in it, so it is fetched again
  if (asking || (w?.hours && Date.now() - w.at < FRESH)) return;
  asking = true;
  try {
    const res = await fetch(URL_);
    if (!res.ok) return;
    const { current: c, hourly: h, daily: d } = await res.json();
    const n = Math.round;
    const out = {
      at: Date.now(), temp: n(c.temperature_2m), code: c.weather_code, feels: n(c.apparent_temperature), humidity: n(c.relative_humidity_2m), wind: n(c.wind_speed_10m),
      high: n(d.temperature_2m_max[0]), rain: d.precipitation_probability_max[0] || 0, uv: n(d.uv_index_max[0]),
      hours: h.time.map((time, i) => ({ time, temp: n(h.temperature_2m[i]), rain: h.precipitation_probability[i] || 0, code: h.weather_code[i] })),
      days: d.time.map((day, i) => ({ day, code: d.weather_code[i], high: n(d.temperature_2m_max[i]), low: n(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i] || 0 })),
    };
    if (![out.temp, out.code, out.high].every(Number.isFinite)) return;
    remember(KEY, JSON.stringify(out));
    done?.();
  } catch { /* no signal: try again later */ } finally { asking = false; }
}
