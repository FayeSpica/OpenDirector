const element = id => document.getElementById(id);
const counts = ['copied', 'reused', 'renamed', 'conflict', 'skipped', 'failed'];
let copy;
let locale;
let detection;
let run;
let timer;
let pausing = false;
let error;
let busy = false;

const fill = (id, value) => { element(id).textContent = value ?? ''; };
const show = (id, visible) => { element(id).hidden = !visible; };
const reason = code => copy.reasons[code] ?? copy.reasons.unexpected;
const format = (template, fields) => template.replace(/\{(\w+)\}/g, (_, key) => fields[key]);
const number = value => new Intl.NumberFormat(locale).format(value);

function bytes(value) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const index = Math.min(Math.floor(Math.log2(Math.max(1, value)) / 10), units.length - 1);
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: index ? 1 : 0 }).format(value / 1024 ** index)} ${units[index]}`;
}

function button(id, label, handler, disabled = false) {
  const control = element(id);
  control.hidden = !label;
  control.textContent = label ?? '';
  control.onclick = handler;
  control.disabled = disabled || busy;
}

function details(items, summarize) {
  show('details', items.length > 0);
  element('details').replaceChildren(...items.map(item => {
    const line = document.createElement('li');
    if (item.status === 'conflict' || ['diverged', 'duplicate_id'].includes(item.reason)) line.className = 'conflict';
    line.textContent = summarize(item);
    return line;
  }));
}

function paint() {
  if (!copy) return;
  document.title = copy.title;
  document.documentElement.lang = locale;
  show('paths', false);
  show('progress', false);
  show('counts', false);
  details([], () => '');
  show('error', !!error);
  if (error) fill('error', reason(error));

  if (run?.phase === 'running') {
    fill('title', copy.migrating);
    fill('description', pausing ? copy.pausing : copy.verifying);
    show('progress', true);
    const total = run.total;
    const done = run.results.length;
    fill('progress-label', total ? format(copy.progress, { done: number(done), total: number(total) }) : copy.preparing);
    const completion = element('completion');
    completion.max = total || 1;
    if (total) completion.value = done;
    else completion.removeAttribute('value');
    fill('current', run.current);
    button('secondary', pausing ? copy.pausingButton : copy.pause, pause, pausing);
    button('primary');
  } else if (run) {
    const results = run.results ?? [];
    const retryable = results.some(item => ['conflict', 'skipped', 'failed'].includes(item.status));
    fill('title', run.phase === 'paused' ? copy.paused : copy.summary);
    fill('description', run.phase === 'paused' ? copy.pausedDetail : copy.summaryDetail);
    show('counts', true);
    const list = element('counts');
    list.replaceChildren();
    for (const status of counts) {
      const label = document.createElement('dt');
      const value = document.createElement('dd');
      label.textContent = copy.statuses[status];
      value.textContent = number(results.filter(item => item.status === status).length);
      list.append(label, value);
    }
    details(results.filter(item => item.reason || item.status === 'renamed'), item => item.reason
      ? format(copy.projectIssue, { name: item.name, reason: reason(item.reason) })
      : format(copy.renamedItem, { name: item.name, target: item.targetName }));
    if (run.settingsReason) {
      show('error', true);
      fill('error', format(copy.settingsIssue, { reason: reason(run.settingsReason) }));
    }
    const next = run.phase === 'paused' ? copy.resume : retryable || run.settingsReason ? copy.retry : run.phase === 'error' ? copy.refresh : '';
    button('secondary', next, () => run.phase === 'paused' || run.phase === 'error' ? refresh() : start(true));
    button('primary', copy.openProjects, () => window.migration.action('done', true));
  } else {
    fill('title', detection?.interrupted ? copy.resume : copy.title);
    const total = detection?.total ?? 0;
    const summary = detection?.interrupted ? copy.remaining : copy.found;
    const plural = new Intl.PluralRules(locale).select(total);
    fill('description', total ? format(summary[plural] ?? summary.other, {
      count: number(total), size: bytes(detection.bytes), free: bytes(detection.freeBytes),
    }) + '\n' + copy.preserve + (detection.partialSpace ? '\n' + copy.partialSpace : '') : detection?.error ? '' : copy.none);
    if (detection?.source) {
      show('paths', true);
      fill('source-label', copy.source);
      fill('target-label', copy.target);
      fill('source', detection.source);
      fill('target', detection.target);
    }
    details(detection?.issues ?? [], item => format(copy.projectIssue, { name: item.name, reason: reason(item.reason) }));
    if (detection?.blocker) {
      show('error', true);
      fill('error', reason(detection.blocker));
    }
    const refreshNeeded = detection?.blocker || detection?.error;
    button('secondary', total || refreshNeeded ? copy.later : '', later);
    button('primary', refreshNeeded ? copy.refresh : total ? copy.start : copy.close,
      refreshNeeded ? refresh : total ? () => start(false) : () => window.migration.action('done'));
  }
}

async function refresh() {
  busy = true;
  paint();
  detection = await window.migration.action('detect');
  run = null;
  error = detection?.error;
  busy = false;
  paint();
}

async function start(retry) {
  busy = true;
  error = null;
  paint();
  const state = await window.migration.action('start', retry);
  busy = false;
  if (state && !state.error) {
    run = state;
    error = run.reason;
    if (run.phase === 'running') schedulePoll();
  } else error = state?.error ?? 'unexpected';
  paint();
}

function schedulePoll() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const state = await window.migration.action('status');
    if (state && !state.error) {
      run = state;
      error = run.reason;
      if (run.phase !== 'running') pausing = false;
    } else error = state?.error ?? 'unexpected';
    paint();
    if (run?.phase === 'running') schedulePoll();
  }, 300);
}

async function pause() {
  if (pausing) return;
  pausing = true;
  paint();
  const state = await window.migration.action('pause');
  if (state?.error) {
    pausing = false;
    error = state.error;
    paint();
  }
}

function later() {
  void window.migration.action('later');
}

window.migration.locale(value => {
  ({ locale, messages: copy } = value);
  paint();
});

window.migration.opened(value => {
  detection = value.detection;
  error = detection?.error;
  if (value.active.phase === 'running') {
    run = value.active;
    schedulePoll();
  }
  paint();
  (element('secondary').hidden ? element('primary') : element('secondary')).focus();
});

window.migration.closing(() => {
  if (busy) return;
  if (run?.phase === 'running') void pause();
  else if (run || !detection?.total) void window.migration.action('done', !!run);
  else later();
});
