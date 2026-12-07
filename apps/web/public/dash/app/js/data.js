// The sample sheet ("Try a sample sheet", the tests and the reel) and the default settings.
// Nothing here is shown unless you load the sample: the app starts empty and waits for your sheet.
// The sample is written exactly the way a spreadsheet copies it: a header row, then one row per task,
// cells split by a tab. With today = Monday 7 Dec 2026 it gives:
// Open 14 · Done 4 (22 %) · Due this week 7 · Late 3; with the limit at 4: Kabir 5 open (2 late, Over by 1), Meera 3, Rohan 3, Zoya 2 (1 late), Ananya 1.
(function () {
  const rows = [
    ['Task', 'Project', 'Owner', 'Due', 'Status'],
    ['Home page design', 'New website', 'Meera', '2 Dec', 'Done'],
    ['Payment page', 'New website', 'Kabir', '4 Dec', 'Doing'],
    ['Product photos', 'Winter sale', 'Zoya', '5 Dec', 'Doing'],
    ['Banner designs', 'Winter sale', 'Kabir', '6 Dec', 'To do'],
    ['Price list', 'Winter sale', 'Ananya', '3 Dec', 'Done'],
    ['Email to customers', 'Winter sale', 'Rohan', '9 Dec', 'To do'],
    ['Login screen', 'Mobile app', 'Kabir', '10 Dec', 'Doing'],
    ['Order tracking', 'Mobile app', 'Kabir', '14 Dec', 'To do'],
    ['App store text', 'Mobile app', 'Ananya', '16 Dec', 'To do'],
    ['Contact form', 'New website', 'Meera', '8 Dec', 'Doing'],
    ['Blog setup', 'New website', 'Meera', '11 Dec', 'To do'],
    ['Instagram posts', 'Winter sale', 'Zoya', '12 Dec', 'To do'],
    ['Push messages', 'Mobile app', 'Rohan', '15 Dec', 'To do'],
    ['Speed test', 'New website', 'Rohan', '13 Dec', 'To do'],
    ['Sale landing page', 'Winter sale', 'Kabir', '9 Dec', 'To do'],
    ['Logo files', 'New website', 'Meera', '1 Dec', 'Done'],
    ['Beta testers list', 'Mobile app', 'Rohan', '30 Nov', 'Done'],
    ['FAQ page', 'New website', 'Meera', '18 Dec', 'To do'],
  ];
  window.DASH_DATA = {
    filmToday: '2026-12-07', // film mode always uses Monday 7 Dec 2026 as today
    sampleRows: rows,
    sampleTSV: rows.map((r) => r.join('\t')).join('\n'),
    settings: { theme: 'auto', accent: 'orange', density: 'comfortable', limit: 4 }, // theme 'auto': dark in film mode, else the system setting; limit: the normal load (open tasks per person)
  };
})();
