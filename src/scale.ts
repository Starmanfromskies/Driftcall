// Chat text size and interface zoom, each a level from 1 to 10 saved on this PC.
// Level 5 keeps the default 15px chat text and 100% zoom.
export const levels = 10
export const defaultLevel = 5
const textSizes = [12, 13, 13.5, 14, 15, 16, 17, 18, 19.5, 21]
const zoomFactors = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.2, 1.3, 1.4]

const read = (key: string) => {
  const level = Number(localStorage.getItem(key))
  return Number.isInteger(level) && level >= 1 && level <= levels ? level : defaultLevel
}
export const textLevel = () => read('textScale')
export const zoomLevel = () => read('uiScale')
export const textSize = (level: number) => textSizes[level - 1]
export const zoomFactor = (level: number) => zoomFactors[level - 1]

export function applyTextScale(level = textLevel()) {
  localStorage.setItem('textScale', String(level))
  document.documentElement.style.setProperty('--chat-text', textSize(level) + 'px')
}
// Electron zooms the whole page, so layout, menus and pointer positions stay consistent.
// The launch card has a fixed size in a small window, so zoom applies only once it ends.
export function applyInterfaceScale(level = zoomLevel()) {
  localStorage.setItem('uiScale', String(level))
  window.drift.zoom?.(zoomFactor(level))
}
