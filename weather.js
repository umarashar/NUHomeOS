// Today's weather at home, from Open-Meteo (free, no key). Only rounded home coordinates are sent.
import { t } from './i18n.js';
import { remember, recall } from './ui.js';
import { HOME } from './solat.js';

const KEY = 'homeos-weather';
const FRESH = 30 * 60000, TOO_OLD = 3 * 3600000;
const URL_ = `https://api.open-meteo.com/v1/forecast?latitude=${HOME[0].toFixed(2)}&longitude=${HOME[1].toFixed(2)}&current=temperature_2m,weather_code&daily=temperature_2m_max,precipitation_probability_max&timezone=Asia%2FKuala_Lumpur&forecast_days=1`;

const saved = () => { try { return JSON.parse(recall(KEY) || 'null'); } catch { return null; } };
// WMO weather codes, in the few kinds that matter here
const picture = (code) => (code >= 95 ? '⛈️' : code >= 51 ? '🌧️' : code >= 45 ? '🌫️' : code >= 3 ? '☁️' : code >= 1 ? '⛅' : '☀️');

// A small line for Home; nothing at all until there is a fairly recent reading.
export function weatherChip(now = Date.now()) {
  const w = saved();
  if (!w || now - w.at > TOO_OLD) return '';
  return `<span class="weather"><span aria-hidden="true">${picture(w.code)}</span><b>${w.temp}°</b><span>${t('weatherHigh', { n: w.high })}${w.rain >= 30 ? ' · ' + t('weatherRain', { n: w.rain }) : ''}</span></span>`;
}

let asking = false;
export async function refreshWeather(done) {
  const w = saved();
  if (asking || (w && Date.now() - w.at < FRESH)) return;
  asking = true;
  try {
    const res = await fetch(URL_);
    if (!res.ok) return;
    const d = await res.json();
    const out = { at: Date.now(), temp: Math.round(d.current.temperature_2m), code: d.current.weather_code, high: Math.round(d.daily.temperature_2m_max[0]), rain: d.daily.precipitation_probability_max[0] || 0 };
    if (![out.temp, out.code, out.high].every(Number.isFinite)) return;
    remember(KEY, JSON.stringify(out));
    done?.();
  } catch { /* no signal: try again later */ } finally { asking = false; }
}
