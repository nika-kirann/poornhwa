// Runs before first paint so discreet mode never flashes unblurred covers.
try { if (localStorage.getItem('discreet') === '1') document.documentElement.classList.add('discreet'); } catch (e) { /* storage disabled */ }
