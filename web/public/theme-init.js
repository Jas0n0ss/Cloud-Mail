// 首帧前应用外观，避免闪烁（单独成文件，CSP 不允许内联脚本）
(function () {
  var p = localStorage.getItem('cm.theme') || 'system';
  var dark = p === 'dark' || (p === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.classList.add('dark');
})();
