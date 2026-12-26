export function wireInstaller(button, dialog) {
  let offer;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    offer = event;
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    dialog.close();
    button.hidden = true;
  });
  button.hidden = standalone();
  button.onclick = async () => {
    if (!offer) return showSteps(dialog);
    const current = offer;
    offer = null;
    try {
      await current.prompt();
      await current.userChoice;
    } catch (error) {
      showSteps(dialog, error.name);
    }
  };
}

function standalone() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function showSteps(dialog, issue) {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const steps = dialog.querySelector('#ios-steps');
  steps.hidden = !apple;
  const instructions = apple ? 'Open this page in Safari, then follow these steps.'
    : 'Open the browser menu and choose Install app or Add to Home screen if available.';
  const reason = issue ? 'The install prompt could not open (' + issue + '). ' : '';
  dialog.querySelector('#install-hint').textContent = reason + instructions;
  dialog.showModal();
}
