// Icones petites (traç), per a la navegació
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true };
export const ICalendar = () => <svg {...P}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M8 3v4M16 3v4M3.5 10h17" /></svg>;
export const ITicket = () => <svg {...P}><path d="M3.5 8.5V6.5a1.5 1.5 0 0 1 1.5-1.5h14a1.5 1.5 0 0 1 1.5 1.5v2a2.5 2.5 0 0 0 0 5v2a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-2a2.5 2.5 0 0 0 0-5Z" /><path d="M14.5 5.5v13" strokeDasharray="2 2.2" /></svg>;
export const IDish = () => <svg {...P}><path d="M3 17h18M5 17a7 7 0 0 1 14 0M12 8V6.5M10.5 6.5h3" /><path d="M4 20h16" /></svg>;
export const IClock = () => <svg {...P}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
export const IUsers = () => <svg {...P}><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 19a5.5 5.5 0 0 0-2.5-4.6" /></svg>;
export const IGear = () => <svg {...P}><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></svg>;
export const ISheet = () => <svg {...P}><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="M4 9h16M4 14.5h16M10 9v11.5" /></svg>;
export const ICheck = () => <svg {...P} strokeWidth="2.4"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
export const IPerson = () => <svg {...P}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M8 3v4M16 3v4" /><circle cx="12" cy="11.5" r="2.2" /><path d="M8.3 17.5a3.8 3.8 0 0 1 7.4 0" /></svg>;
