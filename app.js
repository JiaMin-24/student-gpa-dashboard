const el = id => document.getElementById(id);
const ranges = ['0–1.0','1.01–1.99','2.0–2.99','3.0–3.99','4.0'];
const colors = ['#a93e83','#6650b6','#087f79','#5330ab','#ad6119'];
const pepTalks = [
  'Small steps still move you forward.',
  'A tough result is feedback. Pick one topic to practice next.',
  'One focused study session can make a difference.',
  'Ask a classmate to study together. You can learn from each other.',
  'Notice what improved this term and build on it.',
  'Take a short break, then return with one clear goal.'
];
let pepTalkIndex = 0;
const cheer = el('cheer');
cheer.addEventListener('click', () => {
  pepTalkIndex = (pepTalkIndex + 1) % pepTalks.length;
  el('cat-message').textContent = '“'+pepTalks[pepTalkIndex]+'”';
  cheer.classList.add('cheering');
});
cheer.addEventListener('animationend', () => cheer.classList.remove('cheering'));
function message(id, value, error = false) {
  el(id).textContent = value;
  el(id).classList.toggle('error', error);
}
function renderTrend(points, total) {
  if (!points.length) {
    el('trend').innerHTML = '<p class="empty">The trend appears after the first submission.</p>';
    return;
  }
  const x = index => points.length === 1 ? 285 : 38 + index / (points.length - 1) * 494;
  const y = value => 138 - value / 4 * 120;
  const grid = [0,1,2,3,4].map(value => '<path d="M38 '+y(value)+'H532" stroke="#dae4f3"/><text x="15" y="'+(y(value)+4)+'">'+value+'</text>').join('');
  const path = points.map((value, i) => x(i)+','+y(value)).join(' ');
  const latest = points.at(-1);
  const first = total - points.length + 1;
  el('trend').innerHTML = '<svg viewBox="0 0 550 171" role="img" aria-label="Overall GPA trend. Starts at '+points[0].toFixed(2)+' and ends at '+latest.toFixed(2)+'."><g fill="#50627b" font-size="13">'+grid+'<polyline points="'+path+'" fill="none" stroke="#2457d6" stroke-width="3" stroke-linejoin="round"/><circle cx="'+x(points.length-1)+'" cy="'+y(latest)+'" r="5" fill="#2457d6"/><text x="38" y="161">Submission '+first+'</text>'+(total===first?'':'<text x="532" y="161" text-anchor="end">Submission '+total+'</text>')+'</g></svg>';
}
let nextTerm = 1;
let editing = null;

function termLabel(term) {
  return term <= 6 ? 'Year '+Math.ceil(term/2)+' Sem '+((term-1)%2+1) : 'Earlier entry '+term;
}

function renderEditor() {
  const term = editing?.term ?? nextTerm;
  el('form').hidden = !editing && term > 6;
  el('term-complete').hidden = !el('form').hidden;
  el('form-heading').textContent = editing ? 'Edit saved GPA' : 'Submit your GPA';
  el('current-term').textContent = termLabel(term);
  el('gpa-label').textContent = term === 1 ? 'CGPA' : 'GPA';
  el('term-type-field').hidden = term !== 5 && term !== 6;
  el('term-type').value = editing?.type ?? 'academic';
  el('gpa').value = editing ? editing.gpa.toFixed(2) : '';
  el('cancel-edit').hidden = !editing;
  el('save').textContent = editing ? 'Save changes' : 'Save GPA';
}

function renderEntries(entries) {
  el('entry-history').hidden = !entries.length;
  el('entries').replaceChildren(...entries.map(entry => {
    const row = document.createElement('li');
    const details = document.createElement('div');
    const title = document.createElement('strong');
    const value = document.createElement('p');
    const button = document.createElement('button');
    const label = termLabel(entry.term);
    title.textContent = label;
    const type = entry.term === 1 ? 'CGPA' : entry.type === 'internship' ? 'Internship GPA' : 'Academic GPA';
    value.textContent = type+' '+entry.gpa.toFixed(2);
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = 'Edit';
    button.setAttribute('aria-label','Edit '+label);
    button.addEventListener('click',() => {
      if (busy) return;
      editing = entry;
      message('status','');
      renderEditor();
      el('gpa').focus();
    });
    details.append(title,value);
    row.append(details,button);
    return row;
  }));
}
function render(data) {
  nextTerm = data.nextTerm;
  editing = null;
  renderEditor();
  renderEntries(data.entries);
  const {students, submissions, average, counts, trend, personal} = data;
  el('mean').textContent = average === null ? '—' : average.toFixed(2);
  el('students').textContent = students;
  el('submissions').textContent = submissions;
  el('personal').textContent = personal?.average.toFixed(2) ?? '—';
  el('personal-count').textContent = personal ? personal.count +' '+ (personal.count === 1 ? 'submission' : 'submissions') : 'No submissions yet';
  let angle = 0;
  const stops = counts.map((count, index) => {
    const start = angle;
    angle += students ? count / students * 360 : 0;
    return colors[index]+' '+start+'deg '+angle+'deg';
  });
  el('pie').style.background = students ? 'conic-gradient('+stops.join(',')+')' : '#e9eef6';
  el('legend').innerHTML = ranges.map((label,index) => '<li><span class="dot" style="background:'+colors[index]+'"></span>'+label+'<strong>'+(students ? (counts[index]/students*100).toFixed(1) : '0')+'%</strong></li>').join('');
  const largest = Math.max(1,...counts);
  el('bars').innerHTML = ranges.map((label,index) => '<div class="barrow" role="listitem"><span>'+label+'</span><div class="track" aria-hidden="true"><div class="fill" style="background:'+colors[index]+';width:'+(100*counts[index]/largest)+'%"></div></div><strong>'+counts[index]+'</strong></div>').join('');
  renderTrend(trend, submissions);
}
let registering = false;
let busy = false;
function setMode(value) {
  registering = value;
  el('account-title').textContent = value ? 'Create an account' : 'Sign in';
  el('account-submit').textContent = value ? 'Create account' : 'Sign in';
  el('account-toggle').textContent = value ? 'Back to sign in' : 'Create an account';
  el('password').autocomplete = value ? 'new-password' : 'current-password';
  el('username-help').hidden = !value;
  el('password-help').hidden = !value;
  el('password').value = '';
  message('account-status','');
}
function showAccount() {
  el('account').hidden = false;
  el('dashboard').hidden = true;
  el('signed-in').textContent = '';
  el('gpa').value = '';
  el('code').value = '';
  el('import-panel').open = false;
  message('status','');
  message('import-status','');
}
async function call(route, payload = {}) {
  const response = await fetch('/api/'+route,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !['register','login'].includes(route)) showAccount();
    throw new Error(data.error || 'Please try again.');
  }
  return data;
}
function showDashboard(data) {
  render(data);
  el('signed-in').textContent = 'Signed in as '+data.username;
  el('dashboard').hidden = false;
  el('account').hidden = true;
  try { el('code').value = localStorage.getItem('gpa-student-code') ?? ''; } catch {}
}
async function run(button, status, pending, action) {
  if (busy) return;
  busy = true;
  el(button).disabled = true;
  message(status,pending);
  try {
    await action();
  } catch (error) {
    message(el('account').hidden ? status : 'account-status',
      error instanceof TypeError ? 'Could not connect. Please try again.' : error.message,true);
  } finally {
    busy = false;
    el(button).disabled = false;
  }
}
el('account-toggle').addEventListener('click',()=>{ if (!busy) setMode(!registering); });
el('account-form').addEventListener('submit',event=>{
  event.preventDefault();
  run('account-submit','account-status',registering?'Creating account…':'Signing in…',async()=>{
    await call(registering?'register':'login',{username:el('username').value,password:el('password').value});
    el('password').value = '';
    showDashboard(await call('dashboard'));
  });
});
el('form').addEventListener('submit',event=>{
  event.preventDefault();
  const isEditing = Boolean(editing);
  const term = editing?.term ?? nextTerm;
  const type = el('term-type-field').hidden ? 'academic' : el('term-type').value;
  run('save','status','Saving GPA…',async()=>{
    render(await call(isEditing ? 'edit' : 'submit',{gpa:el('gpa').value,term,type}));
    message('status',isEditing ? 'Changes saved.' : 'GPA saved.');
    if (isEditing || el('form').hidden) el('form-heading').focus();
  });
});
el('cancel-edit').addEventListener('click',()=>{
  if (busy) return;
  editing = null;
  message('status','');
  renderEditor();
  el('form-heading').focus();
});
el('import-form').addEventListener('submit',event=>{
  event.preventDefault();
  run('import','import-status','Linking submissions…',async()=>{
    render(await call('import',{code:el('code').value.trim()}));
    el('code').value = '';
    try { localStorage.removeItem('gpa-student-code'); } catch {}
    message('import-status','Previous submissions linked.');
  });
});
el('logout').addEventListener('click',()=>{
  run('logout','status','Signing out…',async()=>{
    await call('logout');
    showAccount();
    el('username').value = '';
    setMode(false);
    message('account-status','Signed out.');
  });
});
run('account-submit','account-status','Loading…',async()=>{
  try { showDashboard(await call('dashboard')); }
  catch (error) {
    if (error.message !== 'Sign in to continue.') throw error;
  }
  message('account-status','');
});
