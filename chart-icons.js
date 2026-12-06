const paths = {
 summary:'<path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7Z"/>',
 overview:'<path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/>',
 dossier:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2Z"/>',
 history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-5v6l4 2"/>',
 settings:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 body:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/>',
 symptoms:'<circle cx="12" cy="12" r="6"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3m0-14-3 3M8 16l-3 3m5-9h1m3 2h1m-4 3h1"/>',
 illness:'<path d="m5 11 6-6a5.5 5.5 0 0 1 8 8l-6 6a5.5 5.5 0 0 1-8-8Z"/><path d="m8 8 8 8"/>',
 metrics:'<path d="M3 3v17h18M6 14l4-5 4 3 5-7"/>',
 mental:'<path d="M7 21v-4a8 8 0 1 1 12-6l2 4h-3v4h-5v2"/>',
 cycle:'<path d="M12 2C10 7 5 12 5 16a7 7 0 0 0 14 0c0-4-5-10-7-14Z"/>',
 pregnancy:'<path d="M9 19c-4-3-4-8 0-10m6 1c5 2 6 8 1 10-3 2-7 1-9-2"/><circle cx="13" cy="6" r="3"/>',
 temperature:'<path d="M10 14.5V5a2.5 2.5 0 0 1 5 0v9.5a5 5 0 1 1-5 0Z"/><path d="M12.5 7v10"/><circle cx="12.5" cy="18.3" r="1.6"/>',
 pulse:'<path d="M12 21C7 17 2 13 2 8a5 5 0 0 1 10-2A5 5 0 0 1 22 8c0 5-5 9-10 13Z"/><path d="M5 12h4l2-4 2 7 2-4h4"/>',
 physical:'<circle cx="12" cy="12" r="9"/><path d="M8 14q4 5 8 0m-8-5h1m6 0h1"/>',
 mind:'<path d="M12 20C5 20 2 16 2 11c5 0 9 3 10 8 2-5 5-8 10-8 0 5-4 9-10 9Z"/><path d="M12 16c-4-4-4-8 0-13 4 5 4 9 0 13Z"/>'
};
export function icon(name) {
 return '<svg class="qh-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name] || paths.body)+'</svg>';
}
