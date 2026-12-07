// Print trigger for MONARCH printable reports (kept external so the strict CSP can forbid inline scripts)
(function () { var b = document.getElementById('p'); if (b) b.addEventListener('click', function () { window.print() }); setTimeout(function () { window.print() }, 600) })()
