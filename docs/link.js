// Funki-Link: alles, was ein Handy oder ein Funki zum Loslegen braucht, in einer Zeile.
//
//   https://senseldeez.github.io/Funki/#f=<server>~<benutzer>~<passwort>~<kennung>~<funki>[~<name>]
//
// <server> = host[:mqtts-port[:wss-port]]. Ein Punkt am Ende steht für ".emqxsl.com" (EMQX Cloud),
// das spart Platz im QR-Code. Jedes Feld ist URL-kodiert, "~" trennt die Felder.
// Derselbe Text steckt im QR-Code hinten am Funki (ohne Namen) und ist der "Funki-Code", den man beim
// Einrichten des Geräts einfügt (mit Namen). Die Firmware liest ihn in net.cpp (parseCode).
import CFG from './config.js';

const EMQX = 'emqxsl.com';
const esc = (s) => encodeURIComponent(String(s ?? '')).replace(/~/g, '%7E');

// Gleiche Regel wie in der Firmware: "Küche oben" -> "kueche-oben"
export function devId(name) {
  return String(name).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function defaultWsPort(host) {
  return /hivemq\.(cloud|com)$/i.test(host) ? 8884 : 8084;
}

// Was jemand als Server einträgt ("wss://abc.emqxsl.com:8084/mqtt", "abc.emqxsl.com" …) -> {host, wport?}
export function parseServerInput(s) {
  s = String(s || '').trim();
  const m = s.match(/^(?:[a-z]+:\/\/)?([^\/:\s]+)(?::(\d+))?/i);
  if (!m) return null;
  const host = m[1].toLowerCase();
  const port = m[2] ? +m[2] : 0;
  return { host, wport: /^wss?:/i.test(s) && port ? port : 0, mport: /^mqtts?:/i.test(s) && port ? port : 0 };
}

export function wsUrl(server) {
  return `wss://${server.host}:${server.wport || defaultWsPort(server.host)}/mqtt`;
}

function serverField(sv) {
  let h = sv.host.endsWith('.' + EMQX) ? sv.host.slice(0, -EMQX.length) : sv.host;
  const mp = sv.mport || 8883, wp = sv.wport || defaultWsPort(sv.host);
  if (wp !== defaultWsPort(sv.host)) h += `:${mp}:${wp}`;
  else if (mp !== 8883) h += `:${mp}`;
  return h;
}

// fam = {server:{host,mport,wport,user,pass}, prefix}; funki = {id, name}
export function makeFragment(fam, funki, withName) {
  const parts = [serverField(fam.server), fam.server.user, fam.server.pass, fam.prefix, funki.id];
  if (withName) parts.push(funki.name);
  return 'f=' + parts.map(esc).join('~');
}
export function makeLink(fam, funki, withName = false) {
  return CFG.site + '#' + makeFragment(fam, funki, withName);
}

// liest "#f=…", einen ganzen Link oder nur den Teil nach "f="; null, wenn es kein Funki-Code ist
export function parseLink(text) {
  let s = String(text || '').trim();
  const m = s.match(/(?:^|[#&?])f=([^&\s]*)/);
  if (!m) return null;
  s = m[1];
  const p = s.split('~').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (p.length < 5 || !p[0] || !p[3] || !p[4]) return null;
  const [hp, user, pass, prefix, id, name] = p;
  let [host, mp, wp] = hp.split(':');
  if (host.endsWith('.')) host += EMQX;
  return { server: { host: host.toLowerCase(), mport: +mp || 8883, wport: +wp || 0, user, pass }, prefix, id, name: name || '' };
}
