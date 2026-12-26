import type { PowerId } from '../game/powers';

/**
 * Original, fully procedural gear silhouettes for the level-clear hex cards
 * and the compact HUD power badge. Inline SVG only: no external requests,
 * no third-party characters or trademarks.
 */

const SVG_OPEN =
  '<svg class="gear-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const SVG_CLOSE = '</svg>';

const WEB_ICON = `${SVG_OPEN}
  <path d="M32 7 55 20v24L32 57 9 44V20L32 7Z" opacity=".28"/>
  <path d="M15 25 32 32l17-7M15 39l17-7 17 7"/>
  <path d="M22 12v40M42 12v40" opacity=".55"/>
  <path d="M32 17v30M24 32h16" stroke-width="3.4"/>
  <path d="M32 17 36 23h-8l4-6ZM32 47l-4-6h8l-4 6Z" fill="currentColor" stroke="none"/>
  <circle cx="32" cy="32" r="4.5" fill="currentColor" stroke="none"/>
${SVG_CLOSE}`;

const MECH_ICON = `${SVG_OPEN}
  <path d="M32 6 52 14v18c0 12-8.4 20.4-20 26C20.4 52.4 12 44 12 32V14l20-8Z" fill="currentColor" fill-opacity=".14"/>
  <path d="M18 17 32 11l14 6v12l-5 4H23l-5-4V17Z" fill="currentColor" fill-opacity=".26"/>
  <path d="M23 25h7M34 25h7" stroke-width="4.2"/>
  <path d="M32 29v7M27 37h10M20 41l-5 6M44 41l5 6"/>
  <path d="M26 44h12v7l-6 4-6-4v-7Z" fill="currentColor" fill-opacity=".38"/>
${SVG_CLOSE}`;

const STORM_ICON = `${SVG_OPEN}
  <path d="M25 10h14l3 9H22l3-9Z" fill="currentColor" fill-opacity=".38"/>
  <path d="M22 19h20v7H22z" fill="currentColor" fill-opacity=".65"/>
  <path d="M29 26h6v22h-6z" fill="currentColor" fill-opacity=".35"/>
  <path d="M20 48h24l4 7H16l4-7Z" fill="currentColor" fill-opacity=".38"/>
  <path d="M41 23 30 39h6l-5 15 14-20h-7l3-11Z" fill="currentColor" stroke="none"/>
  <path d="M12 14 8 10M52 14l4-4M10 27H5M54 27h5" opacity=".6"/>
${SVG_CLOSE}`;

const SOVEREIGN_ICON = `${SVG_OPEN}
  <path d="M32 7 50 13v18c0 11-7.4 19-18 25-10.6-6-18-14-18-25V13L32 7Z" fill="currentColor" fill-opacity=".13"/>
  <path d="M19 24l6 6 7-11 7 11 6-6-2.6 19H21.6L19 24Z" fill="currentColor" fill-opacity=".36"/>
  <circle cx="32" cy="34" r="4.5" fill="currentColor" stroke="none"/>
  <path d="M22 49h20M26 53h12" stroke-width="2.2" opacity=".7"/>
${SVG_CLOSE}`;

const FIST_ICON = `${SVG_OPEN}
  <path d="M17 27c0-5 3-8 7-8h3v-4c0-3 2-5 5-5s5 2 5 5v4h3c4 0 7 3 7 8v12c0 8-5 14-14 14H26c-6 0-9-4-9-10V27Z" fill="currentColor" fill-opacity=".22"/>
  <path d="M24 24v12M32 23v13M40 24v12M48 27v10" stroke-width="2.2" opacity=".7"/>
  <path d="M18 42h30v7c0 5-4 8-9 8H25c-5 0-7-3-7-8v-7Z" fill="currentColor" fill-opacity=".42"/>
  <path d="M32 16v7" stroke-width="2.2"/>
${SVG_CLOSE}`;

const GEAR_ICONS: Record<PowerId, string> = {
  web: WEB_ICON,
  mech: MECH_ICON,
  storm: STORM_ICON,
  sovereign: SOVEREIGN_ICON,
  fist: FIST_ICON,
};

export function powerGearIcon(id: PowerId): string {
  return GEAR_ICONS[id];
}
