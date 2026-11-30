// Looks (one per shop type) + hand-drawn line icons. All original.

const S = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export const GROUP_ICONS = [
  // chai glass with steam
  S('<path d="M6.5 8h11l-1.5 11.2a2 2 0 0 1-2 1.8h-4a2 2 0 0 1-2-1.8z"/><path d="M7 12h10"/><path d="M10 2.5c-.9 1 .9 1.8 0 3M14 2.5c-.9 1 .9 1.8 0 3"/>'),
  // samosa
  S('<path d="M12 3.5 3.2 19.5h17.6z"/><path d="M12 3.5 9.5 19.5M5.5 15.5l2.2 1M16.5 15.5l2 1"/>'),
  // paratha spiral on tawa
  S('<circle cx="12" cy="12" r="8.5"/><path d="M12 8.2a3.8 3.8 0 1 1-3.8 3.8"/><path d="M12 10.4a1.6 1.6 0 1 1-1.6 1.6"/>'),
  // thali with katoris
  S('<circle cx="12" cy="12" r="9"/><circle cx="8.3" cy="9" r="2.2"/><circle cx="15.7" cy="9" r="2.2"/><path d="M7.5 15.2c1.5 1.6 7.5 1.6 9 0"/>'),
  // roti stack + rice bowl
  S('<path d="M3.5 12.5h17a8.5 7 0 0 1-17 0z"/><path d="M7.2 12.5a4.8 3.9 0 0 1 9.6 0"/><path d="M10 6.5l.6-1.6M13.5 6.2l-.3-1.7"/>'),
  // ladoo pyramid
  S('<circle cx="8" cy="15.5" r="3.6"/><circle cx="16" cy="15.5" r="3.6"/><circle cx="12" cy="8.6" r="3.6"/><path d="M3 20.5h18"/>'),
  // steel dabba
  S('<path d="M9 4.5V3h6v1.5"/><rect x="5.5" y="4.5" width="13" height="5" rx="1.6"/><rect x="5.5" y="9.5" width="13" height="5" rx="1.6"/><rect x="5.5" y="14.5" width="13" height="5.5" rx="1.6"/><path d="M5.5 7H4v10.5h1.5M18.5 7H20v10.5h-1.5"/>'),
  // star
  S('<path d="M12 3.2l2.5 5.4 5.9.7-4.4 4 1.2 5.8L12 16.2l-5.2 2.9L8 13.3l-4.4-4 5.9-.7z"/>'),
];

export const TYPE_ICONS = {
  dhaba: S('<path d="M3.5 11h17"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M8.5 11V9.2a3.5 3.5 0 0 1 7 0V11"/><path d="M12 5.7V4"/><path d="M7 21h10"/>'),
  cafe: S('<path d="M4.5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10.5h1.2a2.5 2.5 0 0 1 0 5h-1.6"/><path d="M8.5 3.5c-.8.9.8 1.6 0 2.7M12.5 3.5c-.8.9.8 1.6 0 2.7"/>'),
  sweets: GROUP_ICONS[5],
  tiffin: GROUP_ICONS[6],
  other: S('<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5 11v9h14v-9"/><path d="M10 20v-5h4v5"/>'),
};

export const BUBBLE = S('<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.4-4.1A8 8 0 1 1 20 11.5z"/>');
export const CLOCK = S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>');
export const PIN = S('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>');

export const LOOKS = {
  dhaba: {
    label: 'Dhaba', look: 'dhaba', kicker: 'Shudh · Garam · Taaza', tag: 'Highway ka asli swaad',
    card: { bg: '#FFF1D2', ink: '#1C120C', a: '#0E3B2C', b: '#F2A20C', c: '#C42E1C', soft: '#6B4A2B' },
  },
  cafe: {
    label: 'Cafe', look: 'cafe', kicker: 'Fresh every day', tag: 'Sip slow. Stay a while.',
    card: { bg: '#F4EEE2', ink: '#1C2A23', a: '#2D5C47', b: '#C59D62', c: '#2D5C47', soft: '#5E6B63' },
  },
  sweets: {
    label: 'Sweets', look: 'sweets', kicker: 'Mithai · Namkeen', tag: 'Har khushi mein kuch meetha',
    card: { bg: '#FFF4EA', ink: '#3A0D22', a: '#8A1450', b: '#E9B23F', c: '#8A1450', soft: '#7A4A5E' },
  },
  tiffin: {
    label: 'Tiffin', look: 'tiffin', kicker: 'Ghar ka khana', tag: 'Ghar jaisa khana, roz',
    card: { bg: '#EEF1F3', ink: '#1B2227', a: '#4A5660', b: '#E0A12A', c: '#3E7B39', soft: '#5D6973' },
  },
  other: {
    label: 'Other', look: 'cafe', kicker: 'Our menu', tag: 'Fresh, simple, tasty',
    card: { bg: '#F4EEE2', ink: '#1C2A23', a: '#2D5C47', b: '#C59D62', c: '#2D5C47', soft: '#5E6B63' },
  },
};
