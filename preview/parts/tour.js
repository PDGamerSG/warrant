(() => {
  const tour = document.getElementById('tour');
  if (!tour) return;
  const list = tour.querySelector('.tour-list');
  const tabs = [...list.querySelectorAll('.tour-tab')];
  const stops = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
  const wide = matchMedia('(min-width:860px)');

  function show(index) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      stops[i].classList.toggle('tour-now', i === index);
    });
  }

  // Tabs only where the list fits beside the picture. Elsewhere every stop stays visible.
  function layout() {
    list.hidden = !wide.matches;
    tour.classList.toggle('tour-on', wide.matches);
    stops.forEach((stop, i) => {
      if (wide.matches) {
        stop.setAttribute('role', 'tabpanel');
        stop.setAttribute('aria-labelledby', tabs[i].id);
        stop.tabIndex = 0;
      } else {
        for (const name of ['role', 'aria-labelledby', 'tabindex']) stop.removeAttribute(name);
      }
    });
  }

  tabs.forEach((tab, i) => tab.addEventListener('click', () => show(i)));
  list.addEventListener('keydown', (event) => {
    const now = tabs.indexOf(document.activeElement);
    const last = tabs.length - 1;
    const next = { ArrowDown: now === last ? 0 : now + 1, ArrowUp: now === 0 ? last : now - 1, Home: 0, End: last }[event.key];
    if (now < 0 || next === undefined) return;
    event.preventDefault();
    show(next);
    tabs[next].focus();
  });

  show(0);
  layout();
  wide.addEventListener('change', layout);
})();
