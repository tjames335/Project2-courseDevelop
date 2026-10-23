export const MIN_PASSWORD = 12;
export function needsPasswordChange(value) {
  return typeof value === 'string' && Array.from(value).length < MIN_PASSWORD;
}
export function validPassword(value) {
  return typeof value === 'string' && !needsPasswordChange(value.trim());
}
