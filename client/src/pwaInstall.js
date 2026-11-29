let installPrompt = null;
const listeners = new Set();

function notifyListeners() {
  listeners.forEach((listener) => listener(installPrompt));
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  notifyListeners();
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  notifyListeners();
});

export function subscribeToInstallPrompt(listener) {
  listeners.add(listener);
  listener(installPrompt);
  return () => listeners.delete(listener);
}

export function clearInstallPrompt() {
  installPrompt = null;
  notifyListeners();
}
