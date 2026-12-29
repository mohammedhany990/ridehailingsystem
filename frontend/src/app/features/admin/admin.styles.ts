export const ADMIN_STYLES = `
  :host { display: block; }
  h1 { font-size: 22px; letter-spacing: -0.02em; margin: 0; }
  h2 { font-size: 15px; margin: 0 0 10px; }
  .sub { color: var(--text-dim); font-size: 13px; margin: 4px 0 0; }
  .tabs {
    display: flex; gap: 6px; overflow-x: auto; padding: 12px 0 4px; margin-bottom: 16px;
    scrollbar-width: none; border-bottom: 1px solid var(--line);
  }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs a {
    flex: 0 0 auto; padding: 8px 14px; border-radius: 999px; text-decoration: none;
    color: var(--text-dim); font-size: 13px; font-weight: 600; border: 1px solid transparent;
  }
  .tabs a.active { color: var(--text); background: var(--brand-soft); border-color: var(--line); }
  .panel {
    background: var(--bg-card); border: 1px solid var(--line); border-radius: var(--radius-md);
    padding: 14px; margin-bottom: 14px;
  }
  .toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
  .field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
  .field > span { font-size: 11.5px; color: var(--text-dim); font-weight: 600; letter-spacing: 0.02em; }
  input, select, textarea {
    background: var(--bg); border: 1px solid var(--field-line); border-radius: var(--radius-sm);
    padding: 9px 11px; font-size: 13.5px; color: var(--text); width: 100%; min-width: 0;
  }
  textarea { min-height: 84px; resize: vertical; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line);
    background: transparent; color: var(--text-dim); font-size: 12.5px; font-weight: 600;
  }
  .chip.on { background: var(--brand-soft); color: var(--text); border-color: var(--brand); }
  .btn {
    border: 1px solid var(--line); background: var(--bg-elev); color: var(--text);
    border-radius: var(--radius-sm); padding: 9px 14px; font-size: 13px; font-weight: 600;
  }
  .btn.primary { background: var(--brand); border-color: var(--brand); color: #fff; }
  .btn.danger { background: var(--danger-soft); border-color: var(--danger); color: var(--danger); }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn:active:not(:disabled) { transform: scale(0.98); }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .row {
    display: grid; grid-template-columns: 1.7fr 0.8fr 0.9fr auto; gap: 12px; align-items: center;
    background: var(--bg-card); border: 1px solid var(--line); border-radius: var(--radius-md);
    padding: 12px 14px; text-decoration: none; color: inherit;
    transition: border-color var(--dur-fast), transform var(--dur-fast) var(--ease-out);
  }
  .row:hover { border-color: var(--brand); }
  .row:active { transform: scale(0.995); }
  .row .who { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .row .who strong { font-size: 13.5px; font-weight: 700; }
  .row .who span { font-size: 12px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row .money { font-size: 13.5px; font-weight: 700; text-align: end; }
  .row .when { font-size: 12px; color: var(--text-dim); }
  .row .chev { color: var(--text-faint); font-size: 18px; }
  .pill {
    display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px;
    font-size: 11px; font-weight: 700; letter-spacing: 0.02em; border: 1px solid var(--line);
    background: var(--bg-elev); color: var(--text-dim); white-space: nowrap;
  }
  .pill.REQUESTED { color: var(--warn); border-color: var(--warn); }
  .pill.ACCEPTED { color: var(--brand-strong); border-color: var(--brand); }
  .pill.IN_PROGRESS { color: var(--accent); border-color: var(--accent); }
  .pill.COMPLETED { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
  .pill.CANCELLED { color: var(--danger); border-color: var(--danger); }
  .pill.SUCCEEDED { color: var(--accent); border-color: var(--accent); }
  .pill.PENDING { color: var(--warn); border-color: var(--warn); }
  .pill.FAILED { color: var(--danger); border-color: var(--danger); }
  .empty { text-align: center; color: var(--text-dim); font-size: 13.5px; padding: 34px 12px; }
  .pager { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 12px; }
  .pager span { font-size: 12.5px; color: var(--text-dim); }
  .sheet-backdrop {
    position: fixed; inset: 0; background: rgba(4, 7, 12, 0.62); z-index: 900;
    display: grid; place-items: center; padding: 16px;
  }
  .sheet {
    width: 100%; max-width: 440px; background: var(--bg-elev); border: 1px solid var(--line);
    border-radius: var(--radius-lg); padding: 20px; box-shadow: var(--shadow-lg);
  }
  .sheet h3 { margin: 0 0 6px; font-size: 16px; }
  .sheet p.hint { margin: 0 0 14px; color: var(--text-dim); font-size: 12.5px; }
  .sheet .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; }
  .kv { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; font-size: 13px; }
  .kv dt { color: var(--text-dim); }
  .kv dd { margin: 0; font-weight: 600; text-align: end; overflow-wrap: anywhere; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  .timeline { list-style: none; margin: 0; padding: 0 0 0 14px; border-inline-start: 1px solid var(--line); }
  .timeline li { position: relative; padding: 0 0 14px 14px; }
  .timeline li::before {
    content: ''; position: absolute; inset-inline-start: -21px; top: 3px; width: 9px; height: 9px;
    border-radius: 50%; background: var(--brand); box-shadow: 0 0 0 3px var(--bg-card);
  }
  .timeline .step { font-size: 13px; font-weight: 700; }
  .timeline .meta { font-size: 11.5px; color: var(--text-dim); }
  .timeline .note { font-size: 12.5px; margin-top: 3px; }
  .audit-item { border-bottom: 1px solid var(--line); padding: 10px 0; }
  .audit-item:last-child { border-bottom: none; }
  .audit-item .top { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; }
  .audit-item .top strong { font-size: 13px; }
  .audit-item .reason { font-size: 13px; margin-top: 4px; }
  .audit-item .meta { font-size: 11.5px; color: var(--text-dim); margin-top: 3px; }
  .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 720px) {
    .row { grid-template-columns: 1fr auto; grid-template-areas: 'who money' 'when when'; row-gap: 8px; }
    .row .who { grid-area: who; }
    .row .money { grid-area: money; }
    .row .when { grid-area: when; }
    .row .chev { display: none; }
    .grid-2 { grid-template-columns: 1fr; }
  }
`;
