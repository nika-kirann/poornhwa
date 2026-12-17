// Runs before first paint so saved preferences never flash: discreet mode and the colour mood.
try {
  var d = document.documentElement;
  if (localStorage.getItem('discreet') === '1') d.classList.add('discreet');
  var mood = localStorage.getItem('mood');
  if (mood === 'amethyst' || mood === 'noir') d.setAttribute('data-mood', mood);
} catch (e) { /* storage disabled */ }
