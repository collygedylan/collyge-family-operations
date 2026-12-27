export function getDeviceProfile() {
  const { innerWidth: width, innerHeight: height, visualViewport: viewport } = window;
  const focused = document.activeElement;
  const editing = focused?.matches('input, textarea') || focused?.isContentEditable;
  const inset = viewport && viewport.scale === 1 ? height - viewport.height : 0;
  return {
    deviceClass: width < 768 ? 'phone' : width < 1100 ? 'tablet' : 'laptop',
    orientation: width > height ? 'landscape' : 'portrait',
    pointer: matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine',
    standalonePwa: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    keyboardOpen: Boolean(editing && inset > Math.max(100, height * .15))
  };
}

export function initDeviceScreenDetector(onChange) {
  const root = document.documentElement;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function update() {
    const profile = getDeviceProfile();
    root.dataset.device = profile.deviceClass;
    root.dataset.orientation = profile.orientation;
    root.dataset.pointer = profile.pointer;
    const viewport = window.visualViewport;
    const height = viewport?.scale === 1 ? viewport.height : innerHeight;
    root.style.setProperty('--cfo-vvh', height + 'px');
    onChange?.(profile);
  }
  for (const event of ['resize', 'orientationchange', 'pageshow', 'focusin', 'focusout']) {
    window.addEventListener(event, update, options);
  }
  window.visualViewport?.addEventListener('resize', update, options);
  for (const query of ['(pointer: coarse)', '(display-mode: standalone)']) {
    matchMedia(query).addEventListener('change', update, options);
  }
  update();
  return () => controller.abort();
}
