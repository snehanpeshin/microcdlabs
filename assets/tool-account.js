export async function mountToolAccount() {
  const target = document.querySelector('[data-tool-account]');
  if (target) target.textContent = 'Local mode · Sign-in temporarily unavailable';
  return null;
}
