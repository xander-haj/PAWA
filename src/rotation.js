export function degrees(angle) {
  const value = Math.round(angle * 1800 / Math.PI) % 3600
  return ((value + 3600) % 3600 / 10).toLocaleString() + '°'
}
