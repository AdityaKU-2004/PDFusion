(function () {
  try {
    var stored = localStorage.getItem('pdfusion-theme');
    var theme = stored ? JSON.parse(stored).state?.theme : 'dark';
    var root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
    } else {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
