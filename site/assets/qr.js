(() => {
  const meta = window.SITE_META || {};
  const fallbackUrl = 'https://bloom.natpolymat.workers.dev/';
  const url = typeof meta.url === 'string' && meta.url ? meta.url : fallbackUrl;

  const qrUrl = document.getElementById('qrUrl');
  const qrImage = document.getElementById('qrImage');
  const qrLead = document.getElementById('qrLead');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const printBtn = document.getElementById('printBtn');

  if (qrUrl) {
    qrUrl.href = url;
    qrUrl.textContent = typeof meta.urlLabel === 'string' && meta.urlLabel
      ? meta.urlLabel
      : url.replace(/^https?:\/\//, '');
  }
  if (qrImage && typeof meta.appName === 'string' && meta.appName) {
    qrImage.alt = `QR-код со ссылкой на ${meta.appName}`;
  }
  if (qrLead && typeof meta.qrLead === 'string' && meta.qrLead) {
    qrLead.textContent = meta.qrLead;
  }
  document.title = `${meta.qrTitle || meta.appName || 'AI Task Designer'} — QR-код для аудитории`;

  function updateFullscreenLabel() {
    if (!fullscreenBtn) return;
    fullscreenBtn.textContent = document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'Во весь экран';
  }

  if (fullscreenBtn) {
    if (!document.fullscreenEnabled) {
      fullscreenBtn.hidden = true;
    } else {
      fullscreenBtn.addEventListener('click', async () => {
        try {
          if (document.fullscreenElement) {
            await document.exitFullscreen();
          } else {
            await document.documentElement.requestFullscreen();
          }
        } catch {
          // Браузер может запретить полноэкранный режим — экран с QR продолжает работать.
        }
      });
      document.addEventListener('fullscreenchange', updateFullscreenLabel);
      updateFullscreenLabel();
    }
  }

  if (printBtn) {
    printBtn.addEventListener('click', () => window.print());
  }
})();
