const shapes = {
  person:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2c0-6 16-6 16 0v2"/>',
  history:'<path d="M3 11a9 9 0 1 1 1.8 6M3 4v7h6M12 7v5l3.5 2"/>',
  globe:'<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.4" ry="9.5"/><path d="M3 12h18"/>',
  save:'<path d="M6 4q0-2 2-2h8q2 0 2 2v17l-6-4-6 4Z"/>',
  trash:'<path d="M4 6h16M9 3h6m-9 3 1 15h10l1-15M10 10v7m4-7v7"/>',
  send:'<path d="m3 3 18 9-18 9 3-9-3-9Zm3 9h15"/>', 
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  chart:'<path d="M4 3v16q0 2 2 2h15M9 15v-5m5 5V4m5 11V8"/>',
  code:'<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14.5 4l-5 16"/>',
  message:'<path d="M20.8 14.8a3 3 0 0 1-3 3H9.4L4 21V6a3 3 0 0 1 3-3h10.8a3 3 0 0 1 3 3Z"/><path d="M8.5 8.5h8M8.5 12.3h5.2"/>',
  upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 14v4q0 3 3 3h10q3 0 3-3v-4"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5m-13 5v3q0 3 3 3h10q3 0 3-3v-3"/>',
  shuffle:'<path d="m18 3 3 3-3 3m0 6 3 3-3 3M3 6h1c6 0 8 12 14 12h3M3 18h1c2.4 0 4-1.9 5.5-3.8M14 9.5C15.6 7.5 16.6 6 19 6h2"/>',
  sparkles:'<path d="M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM18.5 2v5m-2.5-2.5h5M19.5 16v4m-2-2h4"/>',
  donut:'<path d="M12 3a9 9 0 1 0 9 9h-5a4 4 0 1 1-4-4ZM15 3.5V8a5 5 0 0 1 1.2 1.2h4.4A9 9 0 0 0 15 3.5Z"/>',
  bars:'<path d="M4 19V9m8 10V4m8 15v-6" stroke-width="3.1"/>',
  database:'<ellipse cx="12" cy="5.5" rx="8" ry="3.2"/><path d="M4 5.5v13c0 4.2 16 4.2 16 0v-13M4 12c0 4.2 16 4.2 16 0"/>',
  search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  filter:'<path d="M3 6h7m4 0h7M3 18h3m4 0h11M3 12h12m4 0h2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  sort:'<path d="M8 20V4L4 8m12-4v16l4-4"/>',
  down:'<path d="m6 9 6 6 6-6"/>',right:'<path d="m9 6 6 6-6 6"/>',left:'<path d="m15 6-6 6 6 6"/>',
  x:'<path d="m6 6 12 12M6 18 18 6"/>',
  shield:'<path d="M4 5.5 12 2l8 3.5v6q0 6-8 10.5Q4 17.5 4 11.5Z"/><path d="m8.6 12 2.1 2.2 4.8-5"/>',
  file:'<path d="M6 2h8l5 5v14H5V2Zm8 0v6h5M9 12h6m-6 4h4"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  positive:'<path d="M8.4 14c1.6 3.4 5.6 3.4 7.2 0"/>',
  neutral:'<path d="M9 15h6"/>',
  negative:'<path d="M8.4 16c1.6-3.4 5.6-3.4 7.2 0"/>',
};
export function icon(key) {
  const face = ['positive','negative','neutral'].includes(key);
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
    (face ? '<circle cx="12" cy="12" r="9.6"/><path d="M8.8 9.6v.35m6.4-.35v.35" stroke-width="2.4"/>' : '') +
    shapes[key] + '</svg>';
}
