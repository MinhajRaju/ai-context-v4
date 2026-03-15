(function(){
'use strict';

// ════════════════════════════════════════════════════════════
//  ICON HELPER
// ════════════════════════════════════════════════════════════
const ui = () => { setTimeout(() => { if(window.lucide) window.lucide.createIcons(); }, 10); };

const $ = id => document.getElementById(id);
const METHODS = ['GET','POST','PUT','PATCH','DELETE'];
const FICONS = {
  ts:'file-code',tsx:'file-code',js:'file-code-2',jsx:'file-code-2',
  mjs:'file-code-2',cjs:'file-code-2',css:'paintbrush',scss:'paintbrush',
  less:'paintbrush',json:'file-json',md:'file-text',html:'globe',
  xml:'globe',png:'image',jpg:'image',jpeg:'image',svg:'image',
  gif:'image',webp:'image',ico:'image',env:'lock',sh:'terminal',
  lock:'lock',yml:'settings',yaml:'settings',py:'file-code',
  rb:'gem',go:'file-code',rs:'file-code',php:'file-code',
  txt:'file-text',csv:'sheet',sql:'database',
};
const ficon = n => {
  const ic = FICONS[(n.split('.').pop()||'').toLowerCase()] || 'file';
  return `<i data-lucide="${ic}" style="width:13px;height:13px;display:inline-block;vertical-align:middle"></i>`;
};
const esc  = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const escTA = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const fmtSz = b => b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(2)+' MB';

// ════════════════════════════════════════════════════════════
//  STATE
// ════════════════════════════════════════════════════════════
const DEFAULTS = {
  sel:{}, selCount:0, fileCache:{}, apis:[], uid:0,
  ctxType:'feature', output:'',
  history:[], templates:[], envVars:[],
  aiInstructions:{
    bn:[
      'Folder structure দেখে project architecture বোঝো।',
      '"Files Selected" দেখে কোন ফাইলে কাজ করতে হবে।',
      '"File Contents" দেখে existing code ও patterns বোঝো।',
      'API endpoints pattern অনুযায়ী code লেখো।',
      'TypeScript types maintain করো।',
      'Existing code style follow করো।',
    ],
    en:[
      'Understand project architecture from the folder structure.',
      'Check "Files Selected" to see which files need changes.',
      'Read "File Contents" to understand existing code and patterns.',
      'Write code following existing API endpoint patterns.',
      'Maintain TypeScript types throughout.',
      'Follow existing code style and conventions.',
    ],
  },
  model:'claude',
  selFolders: {},  // folder paths selected for structure inclusion in context
  darkMode: false,
  instrLang: 'bn',
  recentFiles: [],
  splitView: false,
  pmCache: null, // { workspaceId, workspaceName, collectionId, colName, envId, envName, requests, envVarMap, ts }
  activeApis: [], // api ids currently shown in main panel
  activeAuthApis: [], // auth/login api ids currently shown in login panel
  ghRepos: [],   // [{ owner, repo, branch, stars, tree:[], ts }]
  ghSel:   {},   // { 'gh:owner/repo/path': true }
};

let S = Object.assign({}, DEFAULTS, { tree:null, fpPath:null });

// ════════════════════════════════════════════════════════════
//  PERSIST / LOAD
// ════════════════════════════════════════════════════════════
const PERSIST_KEYS = ['apis','uid','ctxType','envVars','aiInstructions','model','selFolders','darkMode','instrLang','recentFiles','splitView','templates','pmCache','activeApis','activeAuthApis','ghRepos','ghSel'];
function persist() {
  const d = {};
  PERSIST_KEYS.forEach(k => d[k] = S[k]);
  // also persist task fields
  d.pName = $('pName')?.value || '';
  d.bUrl  = $('bUrl')?.value  || '';
  d.tDesc = $('tDesc')?.value || '';
  d.xNotes= $('xNotes')?.value|| '';
  try { localStorage.setItem('cb4_state', JSON.stringify(d)); } catch {}
}
function loadPersisted() {
  try {
    const d = JSON.parse(localStorage.getItem('cb4_state') || '{}');
    PERSIST_KEYS.forEach(k => { if(d[k] !== undefined) S[k] = d[k]; });
    return d;
  } catch { return {}; }
}
function restoreFields(d) {
  if(!d) return;
  if(d.pName) $('pName').value = d.pName;
  if(d.bUrl)  $('bUrl').value  = d.bUrl;
  if(d.tDesc) $('tDesc').value = d.tDesc;
  if(d.xNotes)$('xNotes').value= d.xNotes;
}

// History (server-side via /api/config to persist across reloads)
async function loadHistory() {
  try {
    const r = await fetch('/api/config');
    const d = await r.json();
    if(d.history) S.history = d.history;
  } catch {}
}
async function saveHistory() {
  try {
    const cfg = await (await fetch('/api/config')).json().catch(()=>({}));
    cfg.history = S.history.slice(0, 20);
    await fetch('/api/config', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(cfg) });
  } catch {}
}

// ════════════════════════════════════════════════════════════
//  TOAST
// ════════════════════════════════════════════════════════════
let toastT;
function toast(msg, type='') {
  clearTimeout(toastT);
  const el=$('toast');
  el.innerHTML = '<i data-lucide="'+(type==='e'?'x-circle':type==='w'?'alert-triangle':'check-circle-2')+'" style="width:15px;height:15px;flex-shrink:0"></i> ' + msg;
  el.className = 'toast v' + (type?' '+type:'');
  ui();
  toastT = setTimeout(() => el.classList.remove('v'), 3200);
}

// ════════════════════════════════════════════════════════════
//  DARK MODE
// ════════════════════════════════════════════════════════════
function applyDark(v) {
  document.documentElement.setAttribute('data-dark', v ? '1' : '0');
  $('hljs-light').disabled = !!v;
  $('hljs-dark').disabled  = !v;
  if($('darkToggle')) $('darkToggle').classList.toggle('on', !!v);
  $('darkBtn').classList.toggle('active', !!v);
  S.darkMode = !!v;
  persist();
}
$('darkBtn').addEventListener('click', () => applyDark(!S.darkMode));
$('darkToggle')?.addEventListener('click', () => applyDark(!S.darkMode));

// ════════════════════════════════════════════════════════════
//  SPLIT VIEW
// ════════════════════════════════════════════════════════════
function applySplit(v) {
  S.splitView = !!v;
  if($('splitView')) $('splitView').style.display = v ? 'flex' : 'none';
  $('mainPanes').style.display = v ? 'none' : 'flex';
  if($('splitBtn')) $('splitBtn').classList.toggle('active', !!v);
  if(v) {
    // Clone active pane content into split right
    const active = document.querySelector('.pane.on');
    if(active) $('splitRight').innerHTML = active.innerHTML;
  }
  persist();
}

// ════════════════════════════════════════════════════════════
//  RESIZABLE LEFT PANEL
// ════════════════════════════════════════════════════════════
(function(){
  const resizer   = $('resizer');
  const leftPanel = $('leftPanel');
  let dragging = false, startX = 0, startW = 0;
  resizer.addEventListener('mousedown', e => {
    dragging = true; startX = e.clientX; startW = leftPanel.offsetWidth;
    resizer.classList.add('active');
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  });
  document.addEventListener('mousemove', e => {
    if(!dragging) return;
    const w = Math.min(480, Math.max(180, startW + e.clientX - startX));
    leftPanel.style.width = w + 'px';
  });
  document.addEventListener('mouseup', () => {
    if(!dragging) return;
    dragging = false;
    resizer.classList.remove('active');
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  });
})();

// ════════════════════════════════════════════════════════════
//  RESIZABLE ENV PANEL (right side)
// ════════════════════════════════════════════════════════════
(function(){
  const envResizer = $('envResizer');
  const envPanel   = $('envPanel');
  if(!envResizer || !envPanel) return;
  let dragging = false, startX = 0, startW = 0;
  envResizer.addEventListener('mousedown', e => {
    dragging = true; startX = e.clientX; startW = envPanel.offsetWidth;
    envResizer.classList.add('active');
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  });
  document.addEventListener('mousemove', e => {
    if(!dragging) return;
    // dragging left = bigger panel (right panel grows left)
    const w = Math.min(440, Math.max(180, startW - (e.clientX - startX)));
    envPanel.style.width = w + 'px';
  });
  document.addEventListener('mouseup', () => {
    if(!dragging) return;
    dragging = false;
    envResizer.classList.remove('active');
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  });
})();


document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('on'));
  t.classList.add('on');
  document.querySelectorAll('.pane').forEach(p => p.classList.remove('on'));
  $('p-'+t.dataset.t).classList.add('on');
  if(t.dataset.t==='hist') renderHistory();
}));
document.querySelectorAll('.cc').forEach(c => c.addEventListener('click', () => {
  document.querySelectorAll('.cc').forEach(x => x.classList.remove('on'));
  c.classList.add('on'); S.ctxType = c.dataset.t; persist();
}));
document.querySelectorAll('.model-btn').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.model-btn').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); S.model = b.dataset.m; persist();
}));

function switchTab(t) {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('on'));
  document.querySelector('.tab[data-t="'+t+'"]')?.classList.add('on');
  document.querySelectorAll('.pane').forEach(p => p.classList.remove('on'));
  $('p-'+t)?.classList.add('on');
  if(t==='hist') renderHistory();
}

// ════════════════════════════════════════════════════════════
//  LEFT PANEL TABS (Files | API List)
// ════════════════════════════════════════════════════════════
document.querySelectorAll('.lpanel-tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.lpanel-tab').forEach(x => x.classList.remove('on'));
  t.classList.add('on');
  document.querySelectorAll('.lpanel-content').forEach(p => p.classList.remove('on'));
  $('lp-'+t.dataset.lp)?.classList.add('on');
  if(t.dataset.lp==='apilist') renderApiTree();
  if(t.dataset.lp==='github') { ghRestoreToken(); renderGhRepoList(); }
}));
$('lpApiImportBtn')?.addEventListener('click', openPostmanModal);

let _apiSrchQ = '';
let _atreeFolderState = {}; // key = full folder path, value = true (open) / false (closed)
$('apiSrchInput')?.addEventListener('input', e => { _apiSrchQ = e.target.value.toLowerCase().trim(); renderApiTree(); });

function renderApiTree() {
  const el = $('atree'); if(!el) return;
  const q = _apiSrchQ;
  if(!S.apis.length) { el.innerHTML='<div class="atree-empty"><i data-lucide="link-2" style="width:20px;height:20px;display:block;margin:0 auto 8px;color:var(--text3)"></i>API এখনো নেই<br><span style="font-size:10px;margin-top:4px;display:block">Import করো বা + Add Endpoint</span></div>'; ui(); return; }
  const mColors={GET:'#10b981',POST:'#3b82f6',PUT:'#f59e0b',PATCH:'#a855f7',DELETE:'#ef4444'};

  // Build nested folder tree from api.folder ("Admin / Users / Sub")
  // Fallback: derive folder from first path segment if api.folder is empty
  const root = { _apis: [], _sub: {} };
  S.apis.forEach(api => {
    migrateApi(api);
    const label = api.desc || api.path || '';
    if(q && !label.toLowerCase().includes(q) && !(api.path||'').toLowerCase().includes(q) && !api.method.toLowerCase().includes(q)) return;
    // Determine folder: use api.folder if set, else derive from path
    let folderPath = api.folder || '';
    if(!folderPath) {
      const pathMatch = (api.path||'').replace(/^\{\{[^}]+\}\}/,'').match(/^\/([^/?\s]+)/);
      if(pathMatch) folderPath = pathMatch[1].charAt(0).toUpperCase() + pathMatch[1].slice(1);
    }
    if(!folderPath) {
      root._apis.push(api);
    } else {
      const parts = folderPath.split(/\s*\/\s*/).filter(Boolean);
      let node = root;
      parts.forEach(part => { if(!node._sub[part]) node._sub[part]={_apis:[],_sub:{}}; node=node._sub[part]; });
      node._apis.push(api);
    }
  });

  function countApis(node) { let c=node._apis.length; Object.values(node._sub).forEach(s=>c+=countApis(s)); return c; }
  if(!countApis(root)) { el.innerHTML='<div class="atree-empty">No match</div>'; ui(); return; }
  el.innerHTML = '';

  function renderApiRow(api, container) {
    const col = mColors[api.method] || '#94a3b8';
    const row = document.createElement('div');
    row.className = 'atree-item'; row.dataset.aid = api.id;
    const isActive = api.isAuth ? S.activeAuthApis.includes(api.id) : S.activeApis.includes(api.id);
    row.classList.toggle('active', isActive);
    const lockColor = api.isAuth ? '#818cf8' : 'var(--text3)';
    row.innerHTML = '<span class="atree-method" style="background:color-mix(in srgb,'+col+' 15%,transparent);color:'+col+'">'+api.method+'</span>'
      +'<span class="atree-name" title="'+(api.desc||api.path||'')+'">'+esc(api.desc||api.path||'—')+'</span>'
      +'<button class="atree-auth-toggle" title="'+(api.isAuth?'Regular API করো':'Login API করো')+'" style="background:none;border:none;cursor:pointer;padding:1px 4px;border-radius:4px;flex-shrink:0;color:'+lockColor+'"><i data-lucide="lock" style="width:11px;height:11px"></i></button>'
      +(isActive?'<span style="font-size:9px;color:var(--green);flex-shrink:0;font-weight:800">●</span>':'')+'';
    row.querySelector('.atree-auth-toggle').addEventListener('click', ev => {
      ev.stopPropagation();
      api.isAuth = !api.isAuth;
      S.activeApis = S.activeApis.filter(id=>id!==api.id);
      S.activeAuthApis = S.activeAuthApis.filter(id=>id!==api.id);
      $('ac-'+api.id)?.remove(); $('aac-'+api.id)?.remove();
      persist(); renderApiTree(); renderApis(); renderAuthApis(); updCnt();
      toast(api.isAuth ? '🔐 Login API' : '🔓 Regular API');
    });
    row.addEventListener('click', ev => {
      if(ev.target.closest('.atree-auth-toggle')) return;
      if(api.isAuth) {
        if(!S.activeAuthApis.includes(api.id)) { api.open=true; S.activeAuthApis.push(api.id); }
        persist();
        switchTab('auth');
        setTimeout(() => {
          const list=$('authApiList');
          if(!$('aac-'+api.id)){
            const c=document.createElement('div'); c.className='acard'; c.id='aac-'+api.id;
            c.innerHTML=apiHTML(api,true);
            const allIds=S.apis.filter(a=>a.isAuth&&S.activeAuthApis.includes(a.id)).map(a=>a.id);
            const pos=allIds.indexOf(api.id); const ex=[...list.querySelectorAll('.acard')];
            if(pos>=ex.length) list.appendChild(c); else list.insertBefore(c,ex[pos]||null);
            bindCard(c,api,true); list.querySelector('.api-empty')?.remove(); ui();
          }
          const card=$('aac-'+api.id);
          if(card){
            // expand if collapsed
            card.classList.remove('cl');
            card.scrollIntoView({behavior:'smooth',block:'center'});
            card.style.outline='2px solid #818cf8';
            setTimeout(()=>{card.style.outline='';},1500);
          }
        }, 60);
      } else {
        if(!S.activeApis.includes(api.id)) { api.open=true; S.activeApis.push(api.id); }
        persist();
        switchTab('apis');
        setTimeout(() => {
          const list=$('apiList');
          if(!$('ac-'+api.id)){
            const c=document.createElement('div'); c.className='acard'; c.id='ac-'+api.id;
            c.innerHTML=apiHTML(api,false);
            const allIds=S.apis.filter(a=>!a.isAuth&&S.activeApis.includes(a.id)).map(a=>a.id);
            const pos=allIds.indexOf(api.id); const ex=[...list.querySelectorAll('.acard')];
            if(pos>=ex.length) list.appendChild(c); else list.insertBefore(c,ex[pos]||null);
            bindCard(c,api,false); list.querySelector('.api-empty')?.remove(); ui();
          }
          const card=$('ac-'+api.id);
          if(card){
            // expand if collapsed
            card.classList.remove('cl');
            card.scrollIntoView({behavior:'smooth',block:'center'});
            card.style.outline='2px solid var(--accent)';
            setTimeout(()=>{card.style.outline='';},1500);
          }
        }, 60);
      }
      renderApiTree();
    });
    container.appendChild(row);
  }

  function renderFolder(nodeObj, container, depth, parentPath) {
    nodeObj._apis.forEach(api => renderApiRow(api, container));
    Object.keys(nodeObj._sub).sort().forEach(folderName => {
      const subNode = nodeObj._sub[folderName];
      const total = countApis(subNode);
      const folderPath = parentPath ? parentPath + '/' + folderName : folderName;
      const isOpen = !!_atreeFolderState[folderPath]; // default closed
      const folderDiv = document.createElement('div'); folderDiv.className='atree-folder';
      const indent = 6 + depth*10;
      folderDiv.innerHTML = '<div class="atree-folder-hd" style="padding-left:'+indent+'px">'
        +'<i data-lucide="folder" style="width:12px;height:12px;color:var(--accent);flex-shrink:0"></i>'
        +'<span class="atree-folder-name">'+esc(folderName)+'</span>'
        +'<span style="font-size:9px;font-family:var(--mono);color:var(--text3)">'+total+'</span>'
        +'<i data-lucide="'+(isOpen?'chevron-down':'chevron-right')+'" style="width:11px;height:11px;color:var(--text3);flex-shrink:0"></i>'
        +'</div><div class="atree-items" style="margin-left:'+(14+depth*8)+'px;display:'+(isOpen?'':'none')+'"></div>';
      const body = folderDiv.querySelector('.atree-items');
      folderDiv.querySelector('.atree-folder-hd').addEventListener('click', () => {
        const open = body.style.display !== 'none';
        _atreeFolderState[folderPath] = !open;
        body.style.display = open ? 'none' : '';
        const ic = folderDiv.querySelector('.atree-folder-hd i:last-child');
        if(ic) ic.dataset.lucide = open ? 'chevron-right' : 'chevron-down';
        ui();
      });
      renderFolder(subNode, body, depth+1, folderPath);
      container.appendChild(folderDiv);
    });
  }

  renderFolder(root, el, 0, '');
  const cnt=$('lpApiCnt'); if(cnt) cnt.textContent=S.apis.length||'';
  ui();
}
// ════════════════════════════════════════════════════════════
//  ENV VAR AUTOCOMPLETE  (type {{ anywhere)
// ════════════════════════════════════════════════════════════
const AC = { _el: null, get el(){ return this._el||(this._el=$('varAc')); }, target: null, selIdx: -1, items: [] };

function acShow(inp) {
  if(!AC.el) return;
  const val = inp.value || '';
  // Use last known cursor or end of value for textareas (selectionStart can be 0 on some events)
  const cursor = (inp.selectionStart != null && inp.selectionStart > 0) ? inp.selectionStart : val.length;
  const before = val.slice(0, cursor);
  // Match {{ optionally followed by partial word
  const m = before.match(/\{\{(\w*)$/);
  if(!m) { acHide(); return; }
  const q = m[1].toLowerCase();
  AC.items = S.envVars.filter(v => v.k && (!q || v.k.toLowerCase().startsWith(q)));
  // also add baseUrl
  const buVal = $('bUrl')?.value.trim();
  const buItem = {k:'baseUrl', v: buVal||'(from bUrl field)'};
  if(!q||'baseurl'.startsWith(q)) {
    if(!S.envVars.find(e=>e.k==='baseUrl')) AC.items.unshift(buItem);
  }
  if(!AC.items.length) { acHide(); return; }
  AC.target = inp;
  AC.selIdx = 0;
  AC.el.innerHTML = AC.items.map((v,i)=>'<div class="var-ac-item'+(i===0?' sel':'')+'" data-i="'+i+'"><span class="var-ac-key">{{'+esc(v.k)+'}}</span><span class="var-ac-val">'+esc(v.v)+'</span></div>').join('');
  AC.el.querySelectorAll('.var-ac-item').forEach(item => {
    item.addEventListener('mousedown', e => { e.preventDefault(); acAccept(+item.dataset.i); });
  });
  // Position
  const rect = inp.getBoundingClientRect();
  AC.el.style.left = rect.left+'px';
  AC.el.style.top = (rect.bottom+4)+'px';
  AC.el.style.minWidth = Math.max(200, rect.width)+'px';
  AC.el.classList.add('show');
}

function acHide() { if(AC.el) AC.el.classList.remove('show'); AC.target=null; AC.selIdx=-1; }

function acAccept(idx) {
  if(!AC.target) return;
  const item = AC.items[idx]; if(!item) return;
  const val = AC.target.value;
  const cursor = AC.target.selectionStart;
  const before = val.slice(0, cursor);
  const after = val.slice(cursor);
  const newBefore = before.replace(/\{\{(\w*)$/, '{{'+item.k+'}}');
  AC.target.value = newBefore + after;
  AC.target.selectionStart = AC.target.selectionEnd = newBefore.length;
  AC.target.dispatchEvent(new Event('input', {bubbles:true}));
  acHide();
}

function acNav(dir) {
  if(!AC.el || !AC.el.classList.contains('show')) return false;
  AC.selIdx = Math.max(0, Math.min(AC.items.length-1, AC.selIdx+dir));
  AC.el.querySelectorAll('.var-ac-item').forEach((x,i)=>x.classList.toggle('sel',i===AC.selIdx));
  return true;
}

document.addEventListener('click', e => { if(e.target !== AC.target) acHide(); });

// Wire autocomplete to ALL text inputs + textareas dynamically
function wireAC(inp) {
  if(inp._acWired) return; inp._acWired = true;
  inp.addEventListener('input', () => acShow(inp));
  inp.addEventListener('keyup', e => {
    // keyup catches { typed via Shift+[ which may not fire input immediately
    if(e.key==='{' || e.key==='Backspace') acShow(inp);
  });
  inp.addEventListener('focus', () => { if((inp.value||'').includes('{{')) acShow(inp); });
  inp.addEventListener('keydown', e => {
    if(AC.el?.classList.contains('show')) {
      if(e.key==='ArrowDown'){e.preventDefault();acNav(1);}
      else if(e.key==='ArrowUp'){e.preventDefault();acNav(-1);}
      else if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();acAccept(AC.selIdx);}
      else if(e.key==='Escape') acHide();
    }
  });
}

// Observer to wire AC to all future inputs
const acObs = new MutationObserver(() => {
  document.querySelectorAll('input[type=text],input:not([type]),textarea').forEach(wireAC);
});
acObs.observe(document.body, {childList:true, subtree:true});
document.querySelectorAll('input[type=text],input:not([type]),textarea').forEach(wireAC);


// ════════════════════════════════════════════════════════════
//  SSE — Live file watch
// ════════════════════════════════════════════════════════════
const es = new EventSource('/events');
es.onmessage = e => {
  const d = JSON.parse(e.data);
  if(d.type==='tree') { S.tree = d.tree; renderTree(); updateStats(d.tree); }
  if(d.type==='change') {
    const cl=$('clog'); cl.classList.add('v');
    $('cli').innerHTML = ficon('file') + ' ' + d.event + ': ' + d.file;
    ui();
    setTimeout(() => cl.classList.remove('v'), 4000);
    toast('Changed: ' + d.file.split('/').pop());
  }
};
fetch('/api/info').then(r=>r.json()).then(d => {
  $('rbdg').innerHTML = ficon('folder') + ' ' + esc(d.name); ui();
  if(d.settings?.defaultFiles) {
    d.settings.defaultFiles.forEach(p => S.sel[p] = true);
    updateStats(S.tree);
  }
}).catch(()=>{});

function updateStats(t) {
  if(!t) return;
  let f=0,d=0;
  function c(n) { n.type==='file' ? f++ : (d++, (n.children||[]).forEach(c)); }
  c(t); $('sF').textContent=f; $('sD').textContent=d;
}

// ════════════════════════════════════════════════════════════
//  FILE TREE
// ════════════════════════════════════════════════════════════
let searchQ = '';
$('srchInput').addEventListener('input', e => {
  searchQ = e.target.value.trim().toLowerCase();
  renderTree();
});

function nodeMatchesSearch(node, q) {
  if(!q) return true;
  if(node.name.toLowerCase().includes(q)) return true;
  if(node.children) return node.children.some(c => nodeMatchesSearch(c, q));
  return false;
}

function renderTree() {
  const w=$('tw'); w.innerHTML='';
  if(!S.tree){w.innerHTML='<div style="padding:20px;text-align:center;color:var(--text3);font-size:12px;font-family:var(--mono)">No data</div>';return;}
  const root=document.createElement('div'); root.className='tree';
  renderNode(S.tree, root, 0, true); w.appendChild(root); updateSelUI(); ui();
}

function renderNode(node, parent, depth, expanded) {
  if(searchQ && !nodeMatchesSearch(node, searchQ)) return;
  const isDir = node.type==='dir';
  const forceExpand = !!(searchQ);
  const ow   = document.createElement('div');
  const item = document.createElement('div'); item.className='tn'; item.style.paddingLeft=(depth*12)+'px';
  const tch  = document.createElement('span'); tch.className='tch'+(isDir?(expanded||forceExpand?' op':''):' lf');
  tch.innerHTML = '<i data-lucide="chevron-right" style="width:12px;height:12px"></i>';
  const cb = document.createElement('input'); cb.type='checkbox'; cb.className='tcb';
  if(isDir){
    cb.checked=!!(S.selFolders&&S.selFolders[node.path]);
    cb.title='Folder structure context-এ যোগ করো';
    cb.addEventListener('change', ev => {
      ev.stopPropagation();
      if(!S.selFolders) S.selFolders={};
      ev.target.checked ? (S.selFolders[node.path]=true) : delete S.selFolders[node.path];
      persist();
    });
  } else {
    cb.checked=!!S.sel[node.path];
    cb.addEventListener('change', ev => {
      ev.stopPropagation();
      ev.target.checked ? (S.sel[node.path]=true) : delete S.sel[node.path];
      S.selCount = Object.keys(S.sel).length; $('sS').textContent=S.selCount; updateSelUI(); persist();
    });
  }
  const ic = document.createElement('span'); ic.className='ti';
  ic.innerHTML = isDir ? '<i data-lucide="folder" style="width:14px;height:14px;color:var(--accent)"></i>' : ficon(node.name);
  const nm = document.createElement('span'); nm.className='tnm '+(isDir?'d':'f'); nm.textContent=node.name;
  item.append(tch, cb, ic, nm);
  if(isDir && node.children) {
    const bg=document.createElement('span'); bg.className='tbg'; bg.textContent=node.children.length; item.appendChild(bg);

  } else if(!isDir && node.size !== undefined) {
    const sz=document.createElement('span'); sz.className='tsz'; sz.textContent=fmtSz(node.size); item.appendChild(sz);
  }
  ow.appendChild(item);
  let cw=null;
  if(isDir && node.children?.length) {
    cw=document.createElement('div'); cw.className='tchildren';
    cw.style.display=(expanded||forceExpand)?'':'none';
    node.children.forEach(c => renderNode(c, cw, depth+1, depth<2||forceExpand));
    ow.appendChild(cw);
  }
  item.addEventListener('click', ev => {
    if(ev.target.classList.contains('tcb')) return;
    if(isDir && cw) {
      const open=cw.style.display!=='none'; cw.style.display=open?'none':''; tch.classList.toggle('op',!open);
    } else if(!isDir) { openPreview(node); }
  });
  parent.appendChild(ow);
}

function toggleDir(node, checked) {
  if(node.type==='file') checked ? (S.sel[node.path]=true) : delete S.sel[node.path];
  node.children?.forEach(c => toggleDir(c, checked));
}

function updateSelUI() {
  const chips=$('selchips'), area=$('selarea'), paths=Object.keys(S.sel);
  $('sS').textContent = paths.length;
  if(!paths.length) { area.classList.remove('v'); return; }
  area.classList.add('v'); chips.innerHTML='';
  paths.forEach(p => {
    const name=p.split('/').pop();
    const ch=document.createElement('div'); ch.className='sch';
    ch.innerHTML=ficon(name)+' '+esc(name)+' <button onclick="rmSel(\''+p.replace(/\\/g,'\\\\').replace(/'/g,"\\'")+'\')">'+'<i data-lucide="x" style="width:11px;height:11px"></i></button>';
    chips.appendChild(ch);
  });
  ui();
}
window.rmSel=p=>{ delete S.sel[p]; delete S.fileCache[p]; S.selCount=Object.keys(S.sel).length; renderTree(); updateSelUI(); persist(); };

$('expBtn').addEventListener('click', () => { expandAll(S.tree, true); renderTree(); });
$('colBtn').addEventListener('click', () => { expandAll(S.tree, false); renderTree(); });

function expandAll(node, exp) {
  if(!node) return;
  node._exp = exp;
  node.children?.forEach(c => expandAll(c, exp));
}

function renderNodeExpanded(node, parent, depth) {
  if(searchQ && !nodeMatchesSearch(node, searchQ)) return;
  const isDir=node.type==='dir';
  const expanded = node._exp !== false;
  renderNode_inner(node, parent, depth, expanded);
}

// Fix Expand All - rebuild with _exp flags
const _origRenderTree = renderTree;
function renderTree() {
  const w=$('tw'); w.innerHTML='';
  if(!S.tree){w.innerHTML='<div style="padding:20px;text-align:center;color:var(--text3);font-size:12px">No data</div>';return;}
  const root=document.createElement('div'); root.className='tree';
  renderNodeWithExp(S.tree, root, 0); w.appendChild(root); updateSelUI(); ui();
}

function renderNodeWithExp(node, parent, depth) {
  if(searchQ && !nodeMatchesSearch(node, searchQ)) return;
  const isDir=node.type==='dir';
  const expanded = searchQ ? true : (node._exp !== undefined ? node._exp : depth < 2);
  const ow=document.createElement('div');
  const item=document.createElement('div'); item.className='tn'; item.style.paddingLeft=(depth*12)+'px';
  const tch=document.createElement('span'); tch.className='tch'+(isDir?(expanded?' op':''):' lf');
  tch.innerHTML='<i data-lucide="chevron-right" style="width:12px;height:12px"></i>';
  const cb=document.createElement('input'); cb.type='checkbox'; cb.className='tcb';
  if(isDir){
    cb.checked=!!(S.selFolders&&S.selFolders[node.path]);
    cb.title='Folder structure context-এ যোগ করো';
    cb.addEventListener('change',ev=>{
      ev.stopPropagation();
      if(!S.selFolders) S.selFolders={};
      ev.target.checked?(S.selFolders[node.path]=true):delete S.selFolders[node.path];
      persist();
    });
  } else {
    cb.checked=!!S.sel[node.path];
    cb.addEventListener('change',ev=>{
      ev.stopPropagation();
      ev.target.checked?(S.sel[node.path]=true):delete S.sel[node.path];
      S.selCount=Object.keys(S.sel).length; $('sS').textContent=S.selCount; updateSelUI(); persist();
    });
  }
  const ic=document.createElement('span'); ic.className='ti';
  ic.innerHTML=isDir?'<i data-lucide="folder" style="width:14px;height:14px;color:var(--accent)"></i>':ficon(node.name);
  const nm=document.createElement('span'); nm.className='tnm '+(isDir?'d':'f'); nm.textContent=node.name;
  item.append(tch,cb,ic,nm);
  if(isDir&&node.children){const bg=document.createElement('span');bg.className='tbg';bg.textContent=node.children.length;item.appendChild(bg);}
  else if(!isDir&&node.size!==undefined){const sz=document.createElement('span');sz.className='tsz';sz.textContent=fmtSz(node.size);item.appendChild(sz);}
  ow.appendChild(item);
  let cw=null;
  if(isDir&&node.children?.length){
    cw=document.createElement('div'); cw.className='tchildren'; cw.style.display=expanded?'':'none';
    node.children.forEach(c=>renderNodeWithExp(c,cw,depth+1)); ow.appendChild(cw);
  }
  item.addEventListener('click',ev=>{
    if(ev.target.classList.contains('tcb')) return;
    if(isDir&&cw){const open=cw.style.display!=='none';cw.style.display=open?'none':'';tch.classList.toggle('op',!open);node._exp=!open;}
    else if(!isDir) openPreview(node);
  });
  parent.appendChild(ow);
}

$('selAllBtn').addEventListener('click',()=>{if(!S.tree)return;toggleDir(S.tree,true);S.selCount=Object.keys(S.sel).length;$('sS').textContent=S.selCount;renderTree();updateSelUI();persist();});
$('clrSelBtn').addEventListener('click',()=>{S.sel={};S.selFolders={};S.fileCache={};S.selCount=0;$('sS').textContent=0;renderTree();updateSelUI();persist();});

// ════════════════════════════════════════════════════════════
//  RECENT FILES
// ════════════════════════════════════════════════════════════
function addRecent(node) {
  S.recentFiles = S.recentFiles.filter(r=>r.path!==node.path);
  S.recentFiles.unshift({path:node.path, name:node.name});
  if(S.recentFiles.length>8) S.recentFiles.pop();
  renderRecent(); persist();
}
function renderRecent() {
  if(!S.recentFiles.length){$('recentSec').style.display='none';return;}
  $('recentSec').style.display='block';
  const list=$('recentList'); list.innerHTML='';
  S.recentFiles.forEach(r=>{
    const d=document.createElement('div'); d.className='recent-item';
    d.innerHTML=ficon(r.name)+'<span>'+esc(r.name)+'</span>';
    d.addEventListener('click',()=>{ const node=findNode(S.tree,r.path); if(node) openPreview(node); });
    list.appendChild(d);
  });
  ui();
}
function findNode(tree,p){if(!tree)return null;if(tree.path===p)return tree;for(const c of(tree.children||[])){const f=findNode(c,p);if(f)return f;}return null;}

// ════════════════════════════════════════════════════════════
//  FILE PREVIEW
// ════════════════════════════════════════════════════════════
function openPreview(node) {
  S.fpPath=node.path;
  addRecent(node);
  const ext=(node.name.split('.').pop()||'').toLowerCase();
  $('fpIcon').innerHTML=ficon(node.name); $('fpPath').textContent=node.path; $('fpExt').textContent=ext||'file';
  $('fpMeta').innerHTML=''; $('fpBody').innerHTML='<div class="fp-note">Loading...</div>';
  updateFpBtn(node.path); $('fpo').classList.add('v'); ui();
  fetch('/api/file?path='+encodeURIComponent(node.path)).then(r=>r.json()).then(d=>{
    if(d.error){$('fpBody').innerHTML='<div class="fp-note">'+esc(d.error)+'</div>';ui();return;}
    if(d.binary){$('fpBody').innerHTML='<div class="fp-note"><i data-lucide="image" style="width:28px;height:28px"></i><br>Binary file</div>';ui();return;}
    if(d.tooLarge){$('fpBody').innerHTML='<div class="fp-note"><i data-lucide="package" style="width:28px;height:28px"></i><br>Too large ('+fmtSz(d.size)+')</div>';ui();return;}
    const lines=d.content.split('\n');
    $('fpMeta').innerHTML='<span class="fp-stat">Lines: <b>'+lines.length+'</b></span><span class="fp-stat">Size: <b>'+fmtSz(d.size)+'</b></span><span class="fp-stat">Ext: <b>'+ext+'</b></span>';
    // Syntax highlighting
    const pre=document.createElement('pre'); pre.className='fp-code';
    const code=document.createElement('code'); code.className='language-'+ext;
    code.textContent=d.content; pre.appendChild(code);
    $('fpBody').innerHTML=''; $('fpBody').appendChild(pre);
    if(window.hljs){try{hljs.highlightElement(code);}catch{}}
    S.fileCache[node.path]=d.content; ui();
  }).catch(e=>{$('fpBody').innerHTML='<div class="fp-note">'+esc(e.message)+'</div>';ui();});
}
function updateFpBtn(p){
  const btn=$('fpAdd');
  if(!btn) return;
  btn.innerHTML=(S.sel[p]?'<i data-lucide="check" style="width:13px;height:13px"></i> Added':'<i data-lucide="check-square" style="width:13px;height:13px"></i> Add');
  btn.classList.toggle('added',!!S.sel[p]); ui();
}
$('fpAdd').addEventListener('click',()=>{
  if(!S.fpPath) return;
  S.sel[S.fpPath]?(delete S.sel[S.fpPath],delete S.fileCache[S.fpPath],toast('Removed','w')):(S.sel[S.fpPath]=true,toast('Added to context'));
  S.selCount=Object.keys(S.sel).length; $('sS').textContent=S.selCount; updateSelUI(); updateFpBtn(S.fpPath); renderTree(); persist();
});
$('fpCls').addEventListener('click',()=>{$('fpo').classList.remove('v');S.fpPath=null;});
$('fpo').addEventListener('click',ev=>{if(ev.target===$('fpo')){$('fpo').classList.remove('v');S.fpPath=null;}});

// ════════════════════════════════════════════════════════════
//  VOICE
// ════════════════════════════════════════════════════════════
const SR = window.SpeechRecognition||window.webkitSpeechRecognition;
const V  = { recog:null, running:false, btn:null, el:null, base:'', rtimer:null };

function vstxt(t){const e=$('vstxt');if(e){e.innerHTML=t;ui();}}
function vbarSet(r){const b=$('vbar');if(b)r?b.classList.add('rec'):b.classList.remove('rec');}
function btnSet(btn,r){if(btn)r?btn.classList.add('rec'):btn.classList.remove('rec');}
function vStop(){clearTimeout(V.rtimer);V.running=false;btnSet(V.btn,false);vbarSet(false);if(V.recog){try{V.recog.abort();}catch{}V.recog=null;}V.btn=null;V.el=null;V.base='';}

if(!SR){
  vstxt('<i data-lucide="alert-triangle" style="width:13px;height:13px;display:inline;margin-right:4px;color:var(--amber)"></i> Chrome/Edge দরকার');
  document.querySelectorAll('.msm,.tamb').forEach(b=>{b.disabled=true;});
}

// Voice commands
const VOICE_CMDS=[
  {p:/generate\s*(করো|koro|context)/i, fn:()=>{ vStop(); generate(); }},
  {p:/copy\s*(করো|koro)/i, fn:()=>{ vStop(); doCopy(); }},
  {p:/clear\s*(করো|all|সব)/i, fn:()=>{ vStop(); S.sel={};S.fileCache={};S.selCount=0;renderTree();updateSelUI();toast('Selection cleared'); }},
  {p:/dark\s*mode/i, fn:()=>{ vStop(); applyDark(!S.darkMode); toast(S.darkMode?'Dark mode on':'Light mode on'); }},
];

function bindMic(btn,el){
  if(!SR) return;
  btn.addEventListener('click',function(ev){
    ev.preventDefault(); ev.stopPropagation();
    if(V.running&&V.btn===btn){vStop();vstxt('<i data-lucide="square" style="width:13px;height:13px;display:inline;margin-right:4px"></i> থামানো হয়েছে');return;}
    if(V.running) vStop();
    let session={active:true};
    const recog=new SR();
    recog.lang=($('lsel')||{}).value||'bn-BD';
    recog.continuous=true; recog.interimResults=true; recog.maxAlternatives=1;
    V.base=(el.value||'').replace(/\s*\[.*?\]\s*$/,'').trimEnd();
    if(V.base) V.base+=' ';
    V.btn=btn; V.el=el; V.recog=recog; V.running=true;
    recog.onstart=function(){if(!session.active)return;btnSet(btn,true);vbarSet(true);vstxt('<i data-lucide="circle" style="width:12px;height:12px;display:inline;margin-right:4px;color:var(--red)"></i> শুনছি...');};
    recog.onresult=function(e){
      if(!session.active)return;
      let interim='',confirmed=V.base;
      for(let i=e.resultIndex;i<e.results.length;i++){
        const chunk=e.results[i][0].transcript;
        if(e.results[i].isFinal){confirmed+=chunk;if(!confirmed.endsWith(' '))confirmed+=' ';}
        else interim=chunk;
      }
      // Check voice commands
      const fullText=(V.base+interim).trim();
      for(const cmd of VOICE_CMDS){if(cmd.p.test(fullText)){cmd.fn();return;}}
      V.base=confirmed; el.value=V.base+interim;
      el.dispatchEvent(new Event('input',{bubbles:true}));
      if(el.tagName==='TEXTAREA') el.scrollTop=el.scrollHeight;
      vstxt(interim?'<i data-lucide="pen-line" style="width:12px;height:12px;display:inline;margin-right:4px;color:var(--accent)"></i>'+interim:'<i data-lucide="check-circle-2" style="width:12px;height:12px;display:inline;margin-right:4px;color:var(--green)"></i>'+confirmed.trim().slice(-60));
    };
    recog.onerror=function(e){
      if(!session.active)return;
      if(e.error==='no-speech')return;
      if(e.error==='aborted'){session.active=false;return;}
      session.active=false; V.running=false; btnSet(V.btn,false); vbarSet(false); V.btn=null;V.el=null;V.recog=null;V.base='';
      const ERRS={'not-allowed':'❌ Mic permission দাও','audio-capture':'❌ Microphone নেই','network':'❌ Network error','service-not-allowed':'❌ Speech blocked'};
      const msg=ERRS[e.error]||('❌ Error: '+e.error); vstxt(msg); toast(msg,'e');
    };
    recog.onend=function(){
      if(!session.active)return;
      if(V.running&&V.btn===btn){
        V.rtimer=setTimeout(function(){
          if(!V.running||V.btn!==btn)return;
          session.active=false;
          const s2={active:true},r2=new SR();
          r2.lang=recog.lang; r2.continuous=true; r2.interimResults=true; r2.maxAlternatives=1;
          V.recog=r2; r2.onstart=recog.onstart; r2.onresult=recog.onresult; r2.onerror=recog.onerror;
          r2.onend=function(){if(!s2.active)return;if(V.running&&V.btn===btn){session=s2;recog.onend.call(this);}};
          try{r2.start();}catch{vStop();}
        },250);
      }
    };
    try{recog.start();}catch(err){session.active=false;V.running=false;V.btn=null;V.el=null;V.recog=null;vstxt('❌ '+err.message);toast(err.message,'e');}
  });
}
[['mic-pName','pName'],['mic-bUrl','bUrl'],['mic-tDesc','tDesc'],['mic-xNotes','xNotes']].forEach(p=>{const b=$(p[0]),e=$(p[1]);if(b&&e)bindMic(b,e);});
$('lsel')?.addEventListener('change',()=>{if(V.running){vStop();vstxt('ভাষা বদলানো হয়েছে');}});

// ════════════════════════════════════════════════════════════
//  ENV VARS (right panel)
// ════════════════════════════════════════════════════════════
let _envSearchQ = '';
function renderEnvVars(){
  const el=$('envList'); if(!el)return; el.innerHTML='';
  const q = _envSearchQ.toLowerCase().trim();

  // Filter then separate: filled values first, empty second
  const indexed = S.envVars.map((r,i) => ({r, i}))
    .filter(({r}) => !q || r.k.toLowerCase().includes(q) || (r.v||'').toLowerCase().includes(q));
  const filled  = indexed.filter(({r}) => r.v && r.v.trim());
  const empty   = indexed.filter(({r}) => !r.v || !r.v.trim());

  // Update counter badge
  const cnt=$('envCnt'); if(cnt) cnt.textContent = S.envVars.length || '';

  function makeRow({r, i}) {
    const hasVal = !!(r.v && r.v.trim());
    const row = document.createElement('div');
    row.className = 'env-row' + (hasVal ? '' : ' env-row-empty');
    row.dataset.envIdx = i;

    const ind = document.createElement('div');
    ind.className = 'env-row-ind';
    ind.style.background = hasVal ? 'var(--green)' : 'var(--border2)';

    const kInp = document.createElement('input');
    kInp.type='text'; kInp.className='env-key-inp';
    kInp.placeholder='varName'; kInp.value=r.k;
    kInp.setAttribute('data-ek', i);

    const vInp = document.createElement('input');
    vInp.type='text'; vInp.className='env-val-inp';
    vInp.placeholder='value...'; vInp.value=r.v;
    vInp.setAttribute('data-ev', i);

    const del = document.createElement('button');
    del.className='env-del-btn'; del.setAttribute('data-edel', i);
    del.title='Delete';
    del.innerHTML='<i data-lucide="trash-2" style="width:10px;height:10px"></i>';

    row.append(ind, kInp, vInp, del);

    kInp.addEventListener('input', () => {
      S.envVars[i].k = kInp.value; persist();
    });
    vInp.addEventListener('input', () => {
      S.envVars[i].v = cleanStr(vInp.value); persist();
      const hv = !!vInp.value.trim();
      ind.style.background = hv ? 'var(--green)' : 'var(--border2)';
      row.classList.toggle('env-row-empty', !hv);
    });
    del.addEventListener('click', () => {
      S.envVars.splice(i, 1); renderEnvVars(); persist();
    });
    return row;
  }

  if(filled.length) {
    filled.forEach(item => el.appendChild(makeRow(item)));
  }
  if(empty.length) {
    if(filled.length) {
      const div = document.createElement('div');
      div.className='env-divider'; div.textContent='Empty';
      el.appendChild(div);
    }
    empty.forEach(item => el.appendChild(makeRow(item)));
  }
  if(!S.envVars.length) {
    el.innerHTML='<div style="text-align:center;padding:24px 8px;color:var(--text3);font-size:11px;font-family:var(--mono)"><i data-lucide="key" style="width:20px;height:20px;display:block;margin:0 auto 8px;color:var(--border2)"></i>No variables yet<br><span style="font-size:10px">+ বাটন চাপো</span></div>';
  } else if(!indexed.length && q) {
    el.innerHTML='<div style="text-align:center;padding:16px 8px;color:var(--text3);font-size:11px">No match for "'+esc(q)+'"</div>';
  }
  ui();
}

// Wire search input
document.addEventListener('DOMContentLoaded', () => {
  $('envSrchInput')?.addEventListener('input', e => { _envSearchQ = e.target.value; renderEnvVars(); });
});
// Also wire immediately in case DOMContentLoaded already fired
setTimeout(() => {
  $('envSrchInput')?.addEventListener('input', e => { _envSearchQ = e.target.value; renderEnvVars(); });
}, 200);

$('addEnvBtn')?.addEventListener('click',()=>{
  S.envVars.push({k:'',v:''});
  renderEnvVars(); persist();
  const body=document.querySelector('.env-panel-body');
  if(body) setTimeout(()=>body.scrollTop=body.scrollHeight,50);
  setTimeout(()=>{const rows=document.querySelectorAll('.env-key-inp');if(rows.length)rows[rows.length-1].focus();},60);
});

// Clean any string of control characters
function cleanStr(s){ return (s||'').replace(/\r\n/g,'\n').replace(/\r/g,'\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,''); }

function applyEnvVars(text){
  if(!text) return text;
  let out = text;
  const bUrlVal = $('bUrl')?.value.trim();
  if(bUrlVal) out = out.replace(/\{\{baseUrl\}\}/g, bUrlVal);
  S.envVars.forEach(r=>{
    if(r.k.trim()){
      // Clean the env var value before substituting
      const cleanVal = cleanStr(r.v||'');
      out = out.replace(new RegExp('\\{\\{'+r.k.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\}\\}','g'), cleanVal);
    }
  });
  return out;
}

// ════════════════════════════════════════════════════════════
//  AI INSTRUCTIONS EDITOR
// ════════════════════════════════════════════════════════════
function getInstructions(){return S.aiInstructions[S.instrLang]||S.aiInstructions.bn;}
function renderInstructions(){
  const el=$('instrList'); if(!el)return; el.innerHTML='';
  getInstructions().forEach((txt,i)=>{
    const row=document.createElement('div'); row.className='instr-row';
    row.innerHTML='<input type="text" value="'+esc(txt)+'" data-ii="'+i+'"><button class="kvrm" data-idel="'+i+'" style="width:30px;height:30px"><i data-lucide="trash-2" style="width:11px;height:11px"></i></button>';
    el.appendChild(row);
  });
  el.querySelectorAll('[data-ii]').forEach(inp=>inp.oninput=()=>{getInstructions()[+inp.dataset.ii]=inp.value;persist();});
  el.querySelectorAll('[data-idel]').forEach(b=>b.addEventListener('click',()=>{getInstructions().splice(+b.dataset.idel,1);renderInstructions();persist();}));
  ui();
}
$('addInstrBtn').addEventListener('click',()=>{getInstructions().push('');renderInstructions();persist();});
$('instrLangSel').addEventListener('change',e=>{S.instrLang=e.target.value;renderInstructions();persist();});

// ════════════════════════════════════════════════════════════
//  APIs
// ════════════════════════════════════════════════════════════
const newApi = () => ({
  id:++S.uid, open:true, method:'GET', path:'', desc:'', doc:'',
  activeTab:'params', isAuth:false,
  authType:'bearer', authBearer:'{{token}}',
  authBasicUser:'', authBasicPass:'',
  authApiKeyName:'X-Api-Key', authApiKeyVal:'', authApiKeyIn:'header',
  headers:[], params:[],
  bodyMode:'none', bodyRaw:'', bodyRawLang:'json',
  bodyFormData:[], bodyUrlEncoded:[],
  bodyGraphQL:'', bodyGraphQLVars:'',
  // legacy
  notes:'', body:'', resp:'',
  responses:[],
  extractors:[], // [{path:'data.dev_otp', envKey:'otp_code'}]
});

function migrateApi(api) {
  if(!api.bodyMode) {
    if(api.body && api.body.trim()) { api.bodyMode='raw'; api.bodyRaw=api.body; api.bodyRawLang='json'; }
    else api.bodyMode='none';
  }
  if(!api.bodyFormData) api.bodyFormData=[];
  if(!api.bodyUrlEncoded) api.bodyUrlEncoded=[];
  if(api.bodyRaw===undefined) api.bodyRaw='';
  if(!api.bodyRawLang) api.bodyRawLang='json';
  if(!api.bodyGraphQL) api.bodyGraphQL='';
  if(!api.bodyGraphQLVars) api.bodyGraphQLVars='';
  if(!api.extractors) api.extractors=[];
  if(!api.authType) {
    const ah = (api.headers||[]).find(h=>h.k.toLowerCase()==='authorization');
    if(ah && ah.v.startsWith('Bearer ')) { api.authType='bearer'; api.authBearer=ah.v.replace('Bearer ',''); api.headers=api.headers.filter(h=>h.k.toLowerCase()!=='authorization'); }
    else api.authType='none';
  }
  if(!api.activeTab) api.activeTab='params';
  if(!api.headers) api.headers=[];
  if(!api.params) api.params=[];
  if(!api.folder) api.folder='';
  if(api.doc===undefined) api.doc='';
  if(!api.responses){api.responses=[];if((api.resp||'').trim()){api.responses.push({id:Date.now(),status:'200',label:'Success',body:api.resp.trim()});}}
  // Auto-detect isAuth from folder/desc if not explicitly set
  if(api.isAuth===undefined){
    const fl=(api.folder||'').toLowerCase(), dl=(api.desc||'').toLowerCase(), pl=(api.path||'').toLowerCase();
    api.isAuth = /auth|login|logout|register|signup|token|refresh/.test(fl+' '+dl+' '+pl);
  }
  return api;
}

const hdrRow=(id,i,r)=>'<div class="kvrow"><input type="text" placeholder="key" value="'+esc(r.k)+'" data-kk="'+id+'|h|'+i+'"><input type="text" placeholder="value" value="'+esc(r.v)+'" data-kv2="'+id+'|h|'+i+'"><button class="msm" style="width:34px;height:34px" data-km><i data-lucide="mic" style="width:12px;height:12px"></i></button><button class="kvrm" data-rm="'+id+'|h|'+i+'"><i data-lucide="trash-2" style="width:12px;height:12px"></i></button></div>';
const prmRow=(id,i,r)=>'<div class="kvrow"><input type="checkbox" class="param-en" data-pen="'+id+'|'+i+'"'+(r.en!==false?' checked':'')+' style="width:14px;height:14px;accent-color:var(--accent);flex-shrink:0;cursor:pointer"><input type="text" placeholder="key" value="'+esc(r.k)+'" data-kk="'+id+'|p|'+i+'" style="'+(r.en===false?'opacity:.4':'')+'"><input type="text" placeholder="value" value="'+esc(r.v)+'" data-kv2="'+id+'|p|'+i+'" style="'+(r.en===false?'opacity:.4':'')+'"><button class="msm" style="width:34px;height:34px" data-km><i data-lucide="mic" style="width:12px;height:12px"></i></button><button class="kvrm" data-rm="'+id+'|p|'+i+'"><i data-lucide="trash-2" style="width:12px;height:12px"></i></button></div>';
const fdRow=(id,i,r)=>'<div class="kvrow"><input type="checkbox" data-fden="'+id+'|'+i+'"'+(r.en!==false?' checked':'')+' style="width:14px;height:14px;accent-color:var(--accent);flex-shrink:0;cursor:pointer"><input type="text" placeholder="key" value="'+esc(r.k||'')+'" data-kk="'+id+'|fd|'+i+'" style="'+(r.en===false?'opacity:.4':'')+'"><input type="text" placeholder="value" value="'+esc(r.v||'')+'" data-kv2="'+id+'|fd|'+i+'" style="'+(r.en===false?'opacity:.4':'')+'"><button class="kvrm" data-rm="'+id+'|fd|'+i+'"><i data-lucide="trash-2" style="width:12px;height:12px"></i></button></div>';
const ueRow=(id,i,r)=>'<div class="kvrow"><input type="checkbox" data-ueen="'+id+'|'+i+'"'+(r.en!==false?' checked':'')+' style="width:14px;height:14px;accent-color:var(--accent);flex-shrink:0;cursor:pointer"><input type="text" placeholder="key" value="'+esc(r.k||'')+'" data-kk="'+id+'|ue|'+i+'" style="'+(r.en===false?'opacity:.4':'')+'"><input type="text" placeholder="value" value="'+esc(r.v||'')+'" data-kv2="'+id+'|ue|'+i+'" style="'+(r.en===false?'opacity:.4':'')+'"><button class="kvrm" data-rm="'+id+'|ue|'+i+'"><i data-lucide="trash-2" style="width:12px;height:12px"></i></button></div>';
const updCnt=()=>{
  const regular=S.apis.filter(a=>!a.isAuth).length;
  const auth=S.apis.filter(a=>a.isAuth).length;
  $('acnt').textContent=regular;$('atbdg').textContent=regular;
  if($('authcnt')) $('authcnt').textContent=auth;
  if($('authtbdg')) $('authtbdg').textContent=auth;
};

const AUTH_LABELS={none:'No Auth',bearer:'Bearer',basic:'Basic Auth',apikey:'API Key'};

function renderAuthFields(api){
  switch(api.authType){
    case 'bearer':
      return '<div class="auth-field"><label>Token</label><input type="text" data-kv="authBearer" placeholder="{{token}}" value="'+esc(api.authBearer||'')+'"></div>';
    case 'basic':
      return '<div class="frow"><div class="fld auth-field"><label>Username</label><input type="text" data-kv="authBasicUser" placeholder="username" value="'+esc(api.authBasicUser||'')+'"></div>'
        +'<div class="fld auth-field"><label>Password</label><input type="password" data-kv="authBasicPass" placeholder="password" value="'+esc(api.authBasicPass||'')+'"></div></div>';
    case 'apikey':
      return '<div class="frow"><div class="fld auth-field"><label>Key Name</label><input type="text" data-kv="authApiKeyName" placeholder="X-Api-Key" value="'+esc(api.authApiKeyName||'X-Api-Key')+'"></div>'
        +'<div class="fld auth-field"><label>Value</label><input type="text" data-kv="authApiKeyVal" placeholder="your-key" value="'+esc(api.authApiKeyVal||'')+'"></div></div>'
        +'<div class="auth-field"><label>Add To</label>'
        +'<select data-kv="authApiKeyIn" style="width:auto;padding:6px 10px;font-size:12px;border-radius:8px;background:var(--bg2);border:1px solid var(--border);color:var(--text)">'
        +'<option value="header"'+(api.authApiKeyIn==='header'?' selected':'')+'>Header</option>'
        +'<option value="query"'+(api.authApiKeyIn==='query'?' selected':'')+'>Query Param</option></select></div>';
    default:
      return '<div class="body-empty-note"><i data-lucide="shield-off" style="width:20px;height:20px;display:block;margin:0 auto 6px;color:var(--text3)"></i>No authentication</div>';
  }
}

function renderBodyContent(api){
  switch(api.bodyMode){
    case 'raw': {
      return '<div class="code-editor-wrap">'
        +'<div class="code-line-nums" id="cln-'+api.id+'">'+makeLineNums(api.bodyRaw||'')+'</div>'
        +'<div class="code-editor-inner">'
        +'<textarea class="code-ta" id="cta-'+api.id+'" data-kv="bodyRaw" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder=\'{"key":"value"}\'>'+escTA(api.bodyRaw||'')+'</textarea>'
        +'</div>'
        +'<button class="tamb" data-km style="position:absolute;top:8px;right:8px;z-index:5"><i data-lucide="mic" style="width:12px;height:12px"></i></button>'
        +'</div>';
    }
    case 'form-data':
      return '<div class="kvsec"><div class="kvlbl">Form Fields '
        +'<button class="kvadd" data-ak="'+api.id+'|fd"><i data-lucide="plus" style="width:11px;height:11px"></i> Add</button></div>'
        +'<div class="kvlist" id="kvfd-'+api.id+'">'+(api.bodyFormData||[]).map((r,i)=>fdRow(api.id,i,r)).join('')+'</div></div>';
    case 'urlencoded':
      return '<div class="kvsec"><div class="kvlbl">URL Encoded Fields '
        +'<button class="kvadd" data-ak="'+api.id+'|ue"><i data-lucide="plus" style="width:11px;height:11px"></i> Add</button></div>'
        +'<div class="kvlist" id="kvue-'+api.id+'">'+(api.bodyUrlEncoded||[]).map((r,i)=>ueRow(api.id,i,r)).join('')+'</div></div>';
    case 'graphql':
      return '<div class="fld" style="margin-bottom:8px"><label style="font-size:10px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.04em">Query</label>'
        +'<div class="taw"><textarea data-kv="bodyGraphQL" rows="8" style="min-height:160px" placeholder="query { users { id name } }">'+escTA(api.bodyGraphQL||'')+'</textarea></div></div>'
        +'<div class="fld"><label style="font-size:10px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.04em">Variables (JSON)</label>'
        +'<div class="taw"><textarea data-kv="bodyGraphQLVars" rows="4" placeholder=\'{"id": 1}\'>'+escTA(api.bodyGraphQLVars||'')+'</textarea></div></div>';
    default:
      return '<div class="body-empty-note" style="min-height:80px;display:flex;flex-direction:column;align-items:center;justify-content:center"><i data-lucide="package-x" style="width:20px;height:20px;display:block;margin:0 auto 6px;color:var(--text3)"></i><span style="color:var(--text3);font-size:11px">No body — select a mode above</span></div>';
  }
}

function makeLineNums(text) {
  const n = Math.max(1, (text||'').split('\n').length);
  let out = '';
  for(let i=1;i<=n;i++) out+='<span>'+i+'</span>\n';
  return out;
}

function renderBodyPane(api){
  const modes=['none','raw','form-data','urlencoded','graphql'];
  const labels={none:'none',raw:'raw','form-data':'form-data',urlencoded:'x-www-form-urlencoded',graphql:'GraphQL'};
  let html='<div class="bmode-row">';
  modes.forEach(m=>{ html+='<button class="bmode-btn'+(api.bodyMode===m?' on':'')+'" data-bm="'+m+'">'+labels[m]+'</button>'; });
  if(api.bodyMode==='raw'){
    html+='<select class="blang-sel" data-kv="bodyRawLang">'
      +['json','text','xml','html','javascript'].map(l=>'<option value="'+l+'"'+(api.bodyRawLang===l?' selected':'')+'>'+l+'</option>').join('')
      +'</select>';
  }
  html+='</div><div class="body-content-wrap">'+renderBodyContent(api)+'</div>';
  return html;
}


// ── Response Helpers ──────────────────────
function renderResponseList(api){
  const rs=api.responses||[];
  if(!rs.length) return '<div class="resp-empty">No responses — Send test করো বা Add করো</div>';
  return rs.map(function(r,i){
    var sc=String(r.status||'200');
    var isOk=sc.startsWith('2');
    var cls=isOk?'resp-item-ok':'resp-item-err';
    var col=isOk?'#10b981':(sc.startsWith('4')?'#f59e0b':'#ef4444');
    return '<div class="resp-item '+cls+'">'
      +'<div class="resp-item-hd">'
      +'<input type="text" class="resp-status-inp" data-rstatus="'+api.id+'|'+i+'" value="'+esc(sc)+'" placeholder="200" style="width:52px;text-align:center;font-weight:700;color:'+col+';font-size:11px;padding:4px 6px">'
      +'<input type="text" class="resp-label-inp" data-rlabel="'+api.id+'|'+i+'" value="'+esc(r.label||'')+'" placeholder="Label e.g. Success, Invalid Coupon" style="flex:1;font-size:11.5px;padding:4px 8px">'
      +'<button class="resp-del-btn" data-rdel="'+api.id+'|'+i+'"><i data-lucide="x" style="width:11px;height:11px"></i></button>'
      +'</div>'
      +'<textarea class="resp-body-ta" data-rbody="'+api.id+'|'+i+'" rows="4" placeholder="{&quot;key&quot;:&quot;value&quot;}">'+esc(r.body||'')+'</textarea>'
      +'</div>';
  }).join('');
}
function _bindRespEvents(card,api){
  var list=card.querySelector('[id^="rlist-"]'); if(!list)return;
  list.querySelectorAll('[data-rstatus]').forEach(function(inp){
    inp.addEventListener('input',function(){
      var parts=inp.dataset.rstatus.split('|'), i=parts[1];
      if(api.responses[i]){api.responses[i].status=inp.value;
        inp.style.color=inp.value.startsWith('2')?'#10b981':(inp.value.startsWith('4')?'#f59e0b':'#ef4444');
        persist();}
    });
  });
  list.querySelectorAll('[data-rlabel]').forEach(function(inp){
    inp.addEventListener('input',function(){
      var i=inp.dataset.rlabel.split('|')[1];
      if(api.responses[i]){api.responses[i].label=inp.value;persist();}
    });
  });
  list.querySelectorAll('[data-rbody]').forEach(function(ta){
    ta.addEventListener('input',function(){
      var i=ta.dataset.rbody.split('|')[1];
      if(api.responses[i]){api.responses[i].body=ta.value;persist();}
    });
  });
  list.querySelectorAll('[data-rdel]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var i=parseInt(btn.dataset.rdel.split('|')[1]);
      api.responses.splice(i,1);
      _refreshResp(card,api);persist();
    });
  });
}
function _refreshResp(card,api){
  var list=card.querySelector('[id^="rlist-"]');
  if(list){list.innerHTML=renderResponseList(api);_bindRespEvents(card,api);}
  var cnt=card.querySelector('[id^="rcnt-"]');
  if(cnt)cnt.textContent=api.responses.length||'';
  ui();
}
function bindResponseList(card,api){
  card.querySelector('[data-arid]')&&card.querySelector('[data-arid]').addEventListener('click',function(){
    if(!api.responses)api.responses=[];
    api.responses.push({id:++S.uid,status:'200',label:'',body:''});
    _refreshResp(card,api);persist();
  });
  var sb=card.querySelector('[data-srid]');
  if(sb) sb.addEventListener('click',function(){
    var body=sb._respBody||'';
    var status=String(sb._respStatus||'200');
    if(!api.responses)api.responses=[];
    var isOk=status.startsWith('2');
    var label=isOk?'Success':(status.startsWith('4')?'Error '+status:'Server Error '+status);
    api.responses.push({id:++S.uid,status:status,label:label,body:body});
    _refreshResp(card,api);
    sb.style.display='none';persist();
    toast('Response saved ('+status+')');
  });
  _bindRespEvents(card,api);
}

function apiHTML(api, isAuthCard){
  const a=migrateApi(api);
  const mc='m'+a.method;
  const pc=a.params.filter(r=>r.k.trim()).length;
  const hc=a.headers.filter(r=>r.k.trim()).length;
  const bodyOn=a.bodyMode!=='none';
  const bUrlVal = ($('bUrl')?.value||'').trim();
  let displayPath = a.path||'';
  if(displayPath && !displayPath.startsWith('http') && !displayPath.includes('{{baseUrl}}')) {
    displayPath = '{{baseUrl}}' + (displayPath.startsWith('/')?'':'/') + displayPath;
  }
  const accentColor = isAuthCard ? '#818cf8' : 'var(--accent)';

  // Build auth/header requirement chips for card header
  let reqChips = '';
  if(a.authType==='bearer') reqChips += '<span style="font-size:9px;padding:1px 7px;border-radius:4px;background:color-mix(in srgb,#f59e0b 15%,transparent);color:#f59e0b;font-weight:700;font-family:var(--mono);flex-shrink:0">🔑 Bearer Token</span>';
  else if(a.authType==='basic') reqChips += '<span style="font-size:9px;padding:1px 7px;border-radius:4px;background:color-mix(in srgb,#3b82f6 15%,transparent);color:#3b82f6;font-weight:700;font-family:var(--mono);flex-shrink:0">🔑 Basic Auth</span>';
  else if(a.authType==='apikey') reqChips += '<span style="font-size:9px;padding:1px 7px;border-radius:4px;background:color-mix(in srgb,#10b981 15%,transparent);color:#10b981;font-weight:700;font-family:var(--mono);flex-shrink:0">🔑 API Key</span>';
  // detect tenant-id or special headers
  (a.headers||[]).forEach(h=>{
    const k=(h.k||'').toLowerCase();
    if(/tenant|x-tenant|tenantid|tenant-id/.test(k)) reqChips+='<span style="font-size:9px;padding:1px 7px;border-radius:4px;background:color-mix(in srgb,#a855f7 15%,transparent);color:#a855f7;font-weight:700;font-family:var(--mono);flex-shrink:0">🏢 Tenant-ID</span>';
    if(/x-api-key|apikey|api-key/.test(k)) reqChips+='<span style="font-size:9px;padding:1px 7px;border-radius:4px;background:color-mix(in srgb,#10b981 15%,transparent);color:#10b981;font-weight:700;font-family:var(--mono);flex-shrink:0">🔑 '+esc(h.k)+'</span>';
  });

  // active inner tab — default to params (body removed from tabs, shown always below)
  const activeInner = (a.activeTab==='body') ? 'params' : (a.activeTab||'params');

  return '<div class="achd">'
    +'<span class="mb '+mc+'">'+a.method+'</span>'
    +'<span class="apath'+(a.path?'':' emp')+'">'+esc(displayPath||'—')+'</span>'
    +'<span class="adsc">'+esc(a.desc)+'</span>'
    +reqChips
    +(isAuthCard?'<span style="font-size:9px;padding:1px 7px;border-radius:4px;background:color-mix(in srgb,#818cf8 15%,transparent);color:#818cf8;font-weight:700;flex-shrink:0">🔐 Login</span>':'')
    +'<div class="aacts">'+METHODS.map(m=>'<button class="ib'+(a.method===m?' on':'')+'" data-m="'+m+'" style="font-size:9px;font-family:var(--mono);font-weight:800;width:34px">'+m.slice(0,3)+'</button>').join('')
    +'<button class="ib" data-dismiss="'+a.id+'" title="Panel থেকে সরাও (list এ থাকবে)"><i data-lucide="x" style="width:12px;height:12px"></i></button></div>'
    +'<span class="chev"><i data-lucide="chevron-down" style="width:13px;height:13px"></i></span></div>'
    +'<div class="acbdy">'
    // URL + Desc + Doc row
    +'<div class="frow" style="margin-bottom:14px">'
    +'<div class="fld"><label>Full URL</label><div class="im url-inp-wrap"><input type="text" data-kv="path" class="url-var-inp" placeholder="{{baseUrl}}/api/resource" value="'+esc(displayPath)+'"><span class="url-var-mirror" aria-hidden="true"></span><button class="msm im-mic" data-km><i data-lucide="mic" style="width:12px;height:12px"></i></button></div></div>'
    +'<div class="fld"><label>Description</label><div class="im"><input type="text" data-kv="desc" placeholder="Endpoint description" value="'+esc(a.desc)+'"><button class="msm im-mic" data-km><i data-lucide="mic" style="width:12px;height:12px"></i></button></div></div></div>'
    +(a.doc?'<div class="fld" style="margin-bottom:14px"><label>📄 Postman Docs</label><div class="api-doc-box">'+esc(a.doc)+'</div></div>':'')
    // Inner tabs: Params | Auth | Headers
    +'<div class="api-itabs">'
    +'<button class="api-itab'+(activeInner==='params'?' on':'')+'" data-at="params">Params'+(pc?'<span class="itbdg">'+pc+'</span>':'')+'</button>'
    +'<button class="api-itab'+(activeInner==='auth'?' on':'')+'" data-at="auth">Auth <span style="font-size:9px;opacity:.65">'+AUTH_LABELS[a.authType||'none']+'</span></button>'
    +'<button class="api-itab'+(activeInner==='headers'?' on':'')+'" data-at="headers">Headers'+(hc?'<span class="itbdg">'+hc+'</span>':'')+'</button>'
    +'</div>'
    // Params pane
    +'<div class="api-ipane'+(activeInner==='params'?' on':'')+'" data-pane="params">'
    +'<div class="kvsec"><div class="kvlbl">Query Params <button class="kvadd" data-ak="'+a.id+'|p"><i data-lucide="plus" style="width:11px;height:11px"></i> Add</button></div>'
    +'<div class="kvlist" id="kvp-'+a.id+'">'+a.params.map((r,i)=>prmRow(a.id,i,r)).join('')+'</div></div></div>'
    // Auth pane
    +'<div class="api-ipane'+(activeInner==='auth'?' on':'')+'" data-pane="auth">'
    +'<div class="auth-field"><label>Type</label>'
    +'<select class="auth-type-sel" data-kv="authType">'
    +'<option value="none"'+(a.authType==='none'?' selected':'')+'>No Auth</option>'
    +'<option value="bearer"'+(a.authType==='bearer'?' selected':'')+'>Bearer Token</option>'
    +'<option value="basic"'+(a.authType==='basic'?' selected':'')+'>Basic Auth</option>'
    +'<option value="apikey"'+(a.authType==='apikey'?' selected':'')+'>API Key</option>'
    +'</select></div>'
    +'<div class="auth-fields-wrap">'+renderAuthFields(a)+'</div></div>'
    // Headers pane
    +'<div class="api-ipane'+(activeInner==='headers'?' on':'')+'" data-pane="headers">'
    +'<div class="kvsec"><div class="kvlbl">Headers <button class="kvadd" data-ak="'+a.id+'|h"><i data-lucide="plus" style="width:11px;height:11px"></i> Add</button></div>'
    +'<div class="kvlist" id="kvh-'+a.id+'">'+a.headers.map((r,i)=>hdrRow(a.id,i,r)).join('')+'</div></div></div>'
    // ── Body + Test Request — always visible, side by side ──
    +'<div class="api-body-test-row">'
    +'<div class="api-body-col">'
    +'<div class="rtester-lbl" style="margin-bottom:8px"><i data-lucide="file-code" style="width:12px;height:12px"></i> Request Body'+(bodyOn?'<span class="itbdg" style="margin-left:6px">'+a.bodyMode+'</span>':'')+'</div>'
    +'<div class="bmode-row">'+['none','raw','form-data','urlencoded','graphql'].map(m=>'<button class="bmode-btn'+(a.bodyMode===m?' on':'')+'" data-bm="'+m+'">'+m+'</button>').join('')
    +(a.bodyMode==='raw'?'<select class="blang-sel" data-kv="bodyRawLang">'+['json','text','xml','html','javascript'].map(l=>'<option value="'+l+'"'+(a.bodyRawLang===l?' selected':'')+'>'+l+'</option>').join('')+'</select>':'')
    +'</div>'
    +'<div class="body-content-wrap">'+renderBodyContent(a)+'</div>'
    +'</div>'
    +'<div class="api-test-col">'
    +'<div class="rtester-hd"><div class="rtester-lbl"><i data-lucide="zap" style="width:12px;height:12px"></i> Test Request</div>'
    +'<div style="display:flex;gap:6px"><button class="resp-copy-btn ib" data-rcopy="'+a.id+'" title="Response copy করো" style="display:none"><i data-lucide="copy" style="width:11px;height:11px"></i></button><button class="run-btn" data-test="'+a.id+'"><i data-lucide="send" style="width:11px;height:11px"></i> Send</button></div></div>'
    +'<div class="rtest-resp" id="rtest-'+a.id+'"></div>'
    +'<button class="save-resp-btn" data-srid="'+a.id+'" style="display:none"><i data-lucide="plus-circle" style="width:11px;height:11px"></i> Save as Response</button>'
    +'</div>'
    +'</div>'
    +'<div class="api-responses-sec">'
    +'<div class="resp-sec-hd">'
    +'<span class="resp-sec-title"><i data-lucide="layers" style="width:12px;height:12px"></i> Responses <span class="badge-cnt" id="rcnt-'+a.id+'">'+(a.responses.length||'')+'</span></span>'
    +'<button class="add-resp-btn" data-arid="'+a.id+'"><i data-lucide="plus" style="width:11px;height:11px"></i> Add Response</button>'
    +'</div>'
    +'<div class="resp-list" id="rlist-'+a.id+'">'+renderResponseList(a)+'</div>'
    +'</div>'
    +renderExtractorSection(a)+'</div>';
}


// ── Response Extractor Section ────────────────────────────
function renderExtractorSection(a) {
  const rows = (a.extractors||[]).map((ex,i) =>
    '<div class="ext-row" data-extid="'+i+'">'
    +'<span style="font-size:10px;color:var(--text3);font-family:var(--mono);white-space:nowrap">response.</span>'
    +'<input class="ext-inp ext-path" data-xi="'+i+'" data-xf="path" value="'+esc(ex.path||'')+'" placeholder="data.dev_otp" title="JSON path (e.g. data.dev_otp or data.token)"/>'
    +'<span style="font-size:10px;color:var(--text3);padding:0 4px">→</span>'
    +'<span style="font-size:10px;color:var(--text3);font-family:var(--mono);white-space:nowrap">{{</span>'
    +'<input class="ext-inp ext-env" data-xi="'+i+'" data-xf="envKey" value="'+esc(ex.envKey||'')+'" placeholder="otp_code" title="Env variable name"/>'
    +'<span style="font-size:10px;color:var(--text3);font-family:var(--mono);white-space:nowrap">}}</span>'
    +'<button class="ext-del" data-xdel="'+i+'" title="Remove"><i data-lucide="x" style="width:10px;height:10px"></i></button>'
    +'</div>'
  ).join('');
  return '<div class="ext-sec" id="ext-'+a.id+'">'
    +'<div class="ext-hd">'
    +'<span class="ext-title"><i data-lucide="arrow-right-left" style="width:11px;height:11px"></i> Response → Env Extractor'
    +(a.extractors&&a.extractors.length?'<span class="badge-cnt" style="margin-left:4px">'+a.extractors.length+'</span>':'')
    +'</span>'
    +'<button class="ext-add-btn" data-xadd="'+a.id+'" title="Add extractor rule"><i data-lucide="plus" style="width:11px;height:11px"></i> Add Rule</button>'
    +'</div>'
    +(rows?'<div class="ext-rows">'+rows+'</div>':'')
    +'</div>';
}

function bindExtractors(card, api) {
  card.querySelectorAll('[data-xadd]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if(!api.extractors) api.extractors=[];
      api.extractors.push({path:'', envKey:''});
      // Re-render extractor section
      const sec = card.querySelector('.ext-sec');
      if(sec){ sec.outerHTML = renderExtractorSection(api); }
      else { card.querySelector('.api-card-body')?.insertAdjacentHTML('beforeend', renderExtractorSection(api)); }
      bindExtractors(card, api);
      persist(); ui();
    });
  });
  card.querySelectorAll('.ext-inp').forEach(inp => {
    inp.addEventListener('input', e => {
      const i = +e.target.dataset.xi, f = e.target.dataset.xf;
      if(!api.extractors) api.extractors=[];
      if(api.extractors[i]) api.extractors[i][f] = e.target.value.trim();
      persist();
    });
  });
  card.querySelectorAll('[data-xdel]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const i = +e.target.closest('[data-xdel]').dataset.xdel;
      api.extractors.splice(i,1);
      const sec = card.querySelector('.ext-sec');
      if(sec) sec.outerHTML = renderExtractorSection(api);
      bindExtractors(card, api);
      persist(); ui();
    });
  });
}

// Helper: get value from nested JSON path like "data.dev_otp"
function getNestedVal(obj, path) {
  if(!obj || !path) return undefined;
  return path.split('.').reduce((cur, k) => (cur != null && typeof cur === 'object') ? cur[k] : undefined, obj);
}

// Strip // and /* */ comments from JSON-like strings before sending
function stripJsonComments(str){
  return str
    .replace(/\/\/[^\n\r]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/,(\s*[}\]])/g, '$1')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();
}

function buildRequestBody(api){
  switch(api.bodyMode){
    case 'raw':{
      // Step 1: resolve env vars, then aggressively clean ALL control chars
      let b = cleanStr(applyEnvVars(api.bodyRaw||''));
      if(!b.trim()) return {body:null,ct:null};
      const ctMap={json:'application/json',text:'text/plain',xml:'application/xml',html:'text/html',javascript:'application/javascript'};
      const ct = ctMap[api.bodyRawLang]||'application/json';
      if(api.bodyRawLang==='json'||!api.bodyRawLang){
        // Strip JS comments + trailing commas, then re-encode as clean JSON
        const stripped = stripJsonComments(b);
        try{
          // Parse → re-stringify ensures all unicode escapes are valid
          const parsed = JSON.parse(stripped);
          b = JSON.stringify(parsed);
        } catch {
          // If still invalid — send as-is (user's problem, not ours)
          b = stripped;
        }
      }
      return {body:b, ct};
    }
    case 'urlencoded':{
      const fs=(api.bodyUrlEncoded||[]).filter(r=>r.k&&r.en!==false);
      if(!fs.length) return {body:null,ct:null};
      return {body:fs.map(r=>encodeURIComponent(applyEnvVars(r.k))+'='+encodeURIComponent(applyEnvVars(r.v||''))).join('&'), ct:'application/x-www-form-urlencoded'};
    }
    case 'form-data':{
      const fs=(api.bodyFormData||[]).filter(r=>r.k&&r.en!==false);
      if(!fs.length) return {body:null,ct:null};
      const bd='----FormBoundary'+Math.random().toString(36).slice(2,12);
      const body=fs.map(r=>'--'+bd+'\r\nContent-Disposition: form-data; name="'+applyEnvVars(r.k)+'"\r\n\r\n'+applyEnvVars(r.v||'')).join('\r\n')+'\r\n--'+bd+'--';
      return {body, ct:'multipart/form-data; boundary='+bd};
    }
    case 'graphql':{
      const q=applyEnvVars(api.bodyGraphQL||''); if(!q.trim()) return {body:null,ct:null};
      let vars={}; try{vars=JSON.parse(api.bodyGraphQLVars||'{}');}catch{}
      return {body:JSON.stringify({query:q,variables:vars}), ct:'application/json'};
    }
    default: return {body:null,ct:null};
  }
}

function buildAuthHeaders(api){
  const h={};
  if(api.authType==='bearer'&&api.authBearer) h['Authorization']='Bearer '+applyEnvVars(api.authBearer);
  else if(api.authType==='basic'&&api.authBasicUser) h['Authorization']='Basic '+btoa(applyEnvVars(api.authBasicUser)+':'+applyEnvVars(api.authBasicPass||''));
  else if(api.authType==='apikey'&&api.authApiKeyIn!=='query'&&api.authApiKeyName&&api.authApiKeyVal) h[applyEnvVars(api.authApiKeyName)]=applyEnvVars(api.authApiKeyVal);
  return h;
}

function bindCard(card, api, isAuthCard){
  migrateApi(api);
  const cardIdPrefix = isAuthCard ? 'aac-' : 'ac-';

  // Update body preview helper
  function updateBodyPreview(){
    const wrap=card.querySelector('.api-body-col .body-content-wrap');
    if(wrap && api.bodyMode==='raw'){
      const ta=wrap.querySelector('textarea.code-ta[data-kv="bodyRaw"]');
      if(ta && ta.value !== (api.bodyRaw||'')) {
        ta.value = api.bodyRaw||'';
        // Trigger auto-height + overlay update
        ta.dispatchEvent(new Event('input', {bubbles:true}));
      }
      syncCodeEditor(card, api);
    }
  }

  card.querySelector('.achd').addEventListener('click',ev=>{
    if(ev.target.dataset.m||ev.target.closest('.aacts'))return;
    api.open=!api.open; card.classList.toggle('cl',!api.open);
  });
  card.querySelectorAll('[data-m]').forEach(b=>b.addEventListener('click',ev=>{ev.stopPropagation();api.method=b.dataset.m;
    if(isAuthCard) renderAuthApis(); else renderApis(); updCnt();}));

  // X (dismiss) — remove from panel only, keep in S.apis and list
  card.querySelector('[data-dismiss]')?.addEventListener('click',ev=>{
    ev.stopPropagation();
    if(isAuthCard){ S.activeAuthApis=S.activeAuthApis.filter(id=>id!==api.id); }
    else { S.activeApis=S.activeApis.filter(id=>id!==api.id); }
    card.remove();
    const list=isAuthCard?$('authApiList'):$('apiList');
    if(list && !list.querySelector('.acard')) {
      list.innerHTML=isAuthCard
        ?'<div class="api-empty" style="padding:40px 20px"><i data-lucide="lock" style="width:32px;height:32px;color:#818cf8"></i><div style="margin-top:8px">বাম পাশের <b>API List</b> থেকে 🔐 Login API সিলেক্ট করো</div></div>'
        :'<div class="api-empty" style="padding:40px 20px"><i data-lucide="link-2" style="width:32px;height:32px"></i><div style="margin-top:8px">বাম পাশের <b>API List</b> থেকে endpoint সিলেক্ট করো</div></div>';
      ui();
    }
    renderApiTree(); persist();
    toast('Panel থেকে সরানো হয়েছে (API List এ আছে)');
  });

  // Inner tab switching
  card.querySelectorAll('.api-itab').forEach(t=>t.addEventListener('click',()=>{
    api.activeTab=t.dataset.at;
    card.querySelectorAll('.api-itab').forEach(x=>x.classList.toggle('on',x===t));
    card.querySelectorAll('.api-ipane').forEach(x=>x.classList.toggle('on',x.dataset.pane===api.activeTab));
    persist();
  }));

  // kv field binding
  function bindKV(){
    card.querySelectorAll('[data-kv]').forEach(inp=>{
      const handler=()=>{
        let val = inp.value;
        // For path: strip {{baseUrl}} prefix before storing
        if(inp.dataset.kv==='path'){
          val = val.replace(/^\{\{baseUrl\}\}\/?/, '');
          if(val && !val.startsWith('/')) val = '/' + val;
        }
        // For bodyRaw: strip control characters that cause "Bad control character" JSON errors
        if(inp.dataset.kv==='bodyRaw'){
          val = val.replace(/\r\n/g,'\n').replace(/\r/g,'\n')
                   .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,'');
        }
        api[inp.dataset.kv]=val;
        if(inp.dataset.kv==='authType'){
          card.querySelector('.auth-fields-wrap').innerHTML=renderAuthFields(api);
          bindKV(); bindMics();
          card.querySelectorAll('.api-itab').forEach(t=>{
            if(t.dataset.at==='auth') t.innerHTML='Auth <span style="font-size:9px;opacity:.65">'+AUTH_LABELS[api.authType||'none']+'</span>';
          });
        }
        if(inp.dataset.kv==='path'){
          const pe=card.querySelector('.apath');
          const bUrlVal=($('bUrl')?.value||'').trim();
          const displayVal=api.path?(bUrlVal&&!api.path.includes('{{baseUrl}}')&&!api.path.startsWith('http')?'{{baseUrl}}'+api.path:api.path):'—';
          if(pe){pe.textContent=displayVal;pe.classList.toggle('emp',!api.path);}
        }
        if(inp.dataset.kv==='bodyRaw'||inp.dataset.kv==='bodyMode') updateBodyPreview();
        if(inp.dataset.kv==='bodyRaw') syncCodeEditor(card, api);
        persist();
      };
      inp.oninput=handler; inp.onchange=handler;
    });
  }

  // body mode buttons
  function bindBodyModes(){
    card.querySelectorAll('[data-bm]').forEach(b=>b.addEventListener('click',()=>{
      api.bodyMode=b.dataset.bm;
      // Update bmode-btn active state
      card.querySelectorAll('[data-bm]').forEach(btn=>btn.classList.toggle('on',btn.dataset.bm===api.bodyMode));
      // Update lang selector visibility in bmode-row
      const bmodeRow=card.querySelector('.api-body-col .bmode-row');
      if(bmodeRow){
        let langSel=bmodeRow.querySelector('.blang-sel');
        if(api.bodyMode==='raw'){
          if(!langSel){
            langSel=document.createElement('select'); langSel.className='blang-sel'; langSel.dataset.kv='bodyRawLang';
            ['json','text','xml','html','javascript'].forEach(l=>{const o=document.createElement('option');o.value=l;o.textContent=l;if(api.bodyRawLang===l)o.selected=true;langSel.appendChild(o);});
            langSel.addEventListener('change',()=>{api.bodyRawLang=langSel.value;persist();});
            bmodeRow.appendChild(langSel);
          }
        } else { langSel?.remove(); }
      }
      // Update body content
      const wrap=card.querySelector('.api-body-col .body-content-wrap');
      if(wrap){wrap.innerHTML=renderBodyContent(api); bindAll();}
      // Update body label badge
      const bodyLbl=card.querySelector('.api-body-col .rtester-lbl');
      if(bodyLbl) bodyLbl.innerHTML='<i data-lucide="file-code" style="width:12px;height:12px"></i> Request Body'+(api.bodyMode!=='none'?'<span class="itbdg" style="margin-left:6px">'+api.bodyMode+'</span>':'');
      // Legacy: update body tab badge if present
      card.querySelectorAll('.api-itab').forEach(t=>{
        if(t.dataset.at==='body') t.innerHTML='Body'+(api.bodyMode!=='none'?'<span class="itbdg">'+api.bodyMode+'</span>':'');
      });
      persist(); ui();
    }));
  }

  // KV lists
  function bindKVLists(){
    const tpMap={h:'headers',p:'params',fd:'bodyFormData',ue:'bodyUrlEncoded'};
    const rowFn={h:(i,r)=>hdrRow(api.id,i,r), p:(i,r)=>prmRow(api.id,i,r), fd:(i,r)=>fdRow(api.id,i,r), ue:(i,r)=>ueRow(api.id,i,r)};
    card.querySelectorAll('[data-ak]').forEach(b=>b.onclick=ev=>{
      ev.stopPropagation();
      const[,tp]=b.dataset.ak.split('|');
      (api[tpMap[tp]]||(tp==='h'?api.headers:api.params)).push({k:'',v:'',en:true});
      reKV(tp);
    });
    card.querySelectorAll('[data-rm]').forEach(b=>b.onclick=ev=>{
      ev.stopPropagation();
      const[,tp,i]=b.dataset.rm.split('|');
      const arr=api[tpMap[tp]]; if(arr) arr.splice(+i,1);
      reKV(tp);
    });
    card.querySelectorAll('[data-kk]').forEach(inp=>inp.oninput=()=>{
      const[,tp,i]=inp.dataset.kk.split('|');
      const arr=api[tpMap[tp]]; if(arr&&arr[+i]) arr[+i].k=inp.value; persist();
    });
    card.querySelectorAll('[data-kv2]').forEach(inp=>inp.oninput=()=>{
      const[,tp,i]=inp.dataset.kv2.split('|');
      const arr=api[tpMap[tp]]; if(arr&&arr[+i]) arr[+i].v=inp.value; persist();
    });
    card.querySelectorAll('[data-pen]').forEach(cb=>cb.addEventListener('change',()=>{
      const[,i]=cb.dataset.pen.split('|'); if(api.params[+i]) api.params[+i].en=cb.checked; reKV('p'); persist();
    }));
    card.querySelectorAll('[data-fden]').forEach(cb=>cb.addEventListener('change',()=>{
      const[,i]=cb.dataset.fden.split('|'); if(api.bodyFormData[+i]) api.bodyFormData[+i].en=cb.checked; reKV('fd'); persist();
    }));
    card.querySelectorAll('[data-ueen]').forEach(cb=>cb.addEventListener('change',()=>{
      const[,i]=cb.dataset.ueen.split('|'); if(api.bodyUrlEncoded[+i]) api.bodyUrlEncoded[+i].en=cb.checked; reKV('ue'); persist();
    }));
  }

  function reKV(tp){
    const tpMap={h:'headers',p:'params',fd:'bodyFormData',ue:'bodyUrlEncoded'};
    const rowFn={h:(i,r)=>hdrRow(api.id,i,r),p:(i,r)=>prmRow(api.id,i,r),fd:(i,r)=>fdRow(api.id,i,r),ue:(i,r)=>ueRow(api.id,i,r)};
    const el=card.querySelector('#kv'+tp+'-'+api.id); if(!el) return;
    el.innerHTML=(api[tpMap[tp]]||[]).map((r,i)=>rowFn[tp](i,r)).join('');
    bindKVLists(); bindMics(); ui();
    // update tab badge
    if(tp==='p'||tp==='h'){
      const cnt=(tp==='p'?api.params:api.headers).filter(r=>r.k.trim()).length;
      const tabAt=tp==='p'?'params':'headers';
      const tabLabel=tp==='p'?'Params':'Headers';
      card.querySelectorAll('.api-itab').forEach(t=>{
        if(t.dataset.at===tabAt) t.innerHTML=tabLabel+(cnt?'<span class="itbdg">'+cnt+'</span>':'');
      });
    }
  }

  function bindMics(){
    card.querySelectorAll('.im .msm[data-km],.im .im-mic[data-km]').forEach(m=>{const i=m.closest('.im')?.querySelector('input');if(i)bindMic(m,i);});
    card.querySelectorAll('.taw .tamb[data-km],.taw button[data-km],.code-editor-wrap .tamb[data-km],.code-editor-wrap button[data-km]').forEach(m=>{
      const t=m.closest('.taw,.code-editor-wrap')?.querySelector('textarea');if(t)bindMic(m,t);
    });
    card.querySelectorAll('.kvrow .msm[data-km]').forEach(m=>{const v=m.closest('.kvrow')?.querySelectorAll('input[type=text]')[1];if(v)bindMic(m,v);});
  }

  function syncCodeEditor(card, api) {
    const ta = card.querySelector('#cta-'+api.id);
    if(!ta) return;
    const ln = card.querySelector('#cln-'+api.id);

    function doAutoHeight() {
      ta.style.height = '0px';
      const h = Math.max(280, ta.scrollHeight + 2);
      ta.style.height = h + 'px';
    }
    function updateLineNums() {
      if(!ln) return;
      ln.innerHTML = makeLineNums(ta.value||'');
      ln.style.height = ta.style.height;
      ln.scrollTop = ta.scrollTop;
    }

    if(!ta._scrollSynced) {
      ta._scrollSynced = true;
      ta.addEventListener('scroll', () => { if(ln) ln.scrollTop = ta.scrollTop; });
      ta.addEventListener('input',  () => { doAutoHeight(); updateLineNums(); });
      ta.addEventListener('paste',  () => setTimeout(() => { doAutoHeight(); updateLineNums(); }, 0));
      ta.addEventListener('keydown', e => {
        if(e.key === 'Tab') {
          e.preventDefault();
          const s = ta.selectionStart, end = ta.selectionEnd;
          ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(end);
          ta.selectionStart = ta.selectionEnd = s + 2;
          ta.dispatchEvent(new Event('input', {bubbles:true}));
        }
      });
    }
    doAutoHeight();
    updateLineNums();
  }

  function wrapUrlHighlight(inp) {
    if(!inp || inp._varWrapped) return;
    inp._varWrapped = true;
    const mirror = inp.closest('.url-inp-wrap')?.querySelector('.url-var-mirror');
    if(!mirror) return;

    // Floating tooltip div (singleton per card)
    let tip = card.querySelector('.vvar-tip');
    if(!tip) {
      tip = document.createElement('div');
      tip.className = 'vvar-tip';
      document.body.appendChild(tip);
    }

    function getVarVal(key) {
      const ev = S.envVars.find(e=>e.k===key);
      if(ev) return ev.v;
      if(key==='baseUrl') return $('bUrl')?.value.trim()||'';
      return '';
    }

    function updateMirror() {
      const val = inp.value || '';
      const hasVars = /\{\{/.test(val);
      if(hasVars) {
        const html = val
          .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
          .replace(/\{\{(\w+)\}\}/g, (m, key) => {
            const tipVal = getVarVal(key);
            return '<span class="vvar" data-vkey="'+esc(key)+'">'
              +'{{'+key+'}}</span>';
          });
        mirror.innerHTML = html;
        inp.classList.add('url-text-hide');

        // Wire hover on spans
        mirror.querySelectorAll('.vvar[data-vkey]').forEach(span => {
          span.addEventListener('mouseenter', ev2 => {
            const key = span.dataset.vkey;
            const val2 = getVarVal(key);
            if(!val2) return;
            tip.textContent = val2;
            tip.classList.add('v');
            const r = span.getBoundingClientRect();
            tip.style.left = r.left + 'px';
            tip.style.top = (r.bottom + 6) + 'px';
          });
          span.addEventListener('mouseleave', () => tip.classList.remove('v'));
        });
      } else {
        mirror.innerHTML = '';
        inp.classList.remove('url-text-hide');
      }
    }
    inp.addEventListener('input', () => { if(document.activeElement !== inp) updateMirror(); });
    inp.addEventListener('focus', () => { inp.classList.remove('url-text-hide'); mirror.style.display='none'; tip.classList.remove('v'); });
    inp.addEventListener('blur', () => { mirror.style.display=''; updateMirror(); });
    updateMirror();
  }

  function bindAll(){ bindKV(); bindBodyModes(); bindKVLists(); bindMics(); updateBodyPreview();
    card.querySelectorAll('input.url-var-inp').forEach(wrapUrlHighlight);
    if(api.bodyMode==='raw') syncCodeEditor(card, api);
    bindResponseList(card, api);
    bindExtractors(card, api);
  }

  // Test request
  card.querySelector('[data-test]')?.addEventListener('click',async ev=>{
    ev.stopPropagation();
    const btn=ev.currentTarget;
    const respEl=$('rtest-'+api.id); if(!respEl) return;
    if(!api.path){toast('Path দাও আগে','w');return;}
    btn.disabled=true; btn.textContent='Sending...';

    const resolvedPath=applyEnvVars(api.path);
    const bUrlBase=$('bUrl')?.value.trim()||'';
    let finalUrl=resolvedPath.startsWith('http')?resolvedPath:(bUrlBase+resolvedPath);

    const hdrs={};
    api.headers.filter(r=>r.k.trim()).forEach(r=>hdrs[applyEnvVars(r.k)]=applyEnvVars(r.v));
    Object.assign(hdrs,buildAuthHeaders(api));
    // API key in query
    if(api.authType==='apikey'&&api.authApiKeyIn==='query'&&api.authApiKeyName&&api.authApiKeyVal){
      finalUrl+=(finalUrl.includes('?')?'&':'?')+encodeURIComponent(applyEnvVars(api.authApiKeyName))+'='+encodeURIComponent(applyEnvVars(api.authApiKeyVal));
    }
    const{body:reqBody,ct}=buildRequestBody(api);
    if(ct&&!Object.keys(hdrs).some(k=>k.toLowerCase()==='content-type')) hdrs['Content-Type']=ct;

    try{
      const r=await fetch('/api/proxy',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({url:finalUrl,method:api.method,headers:hdrs,body:reqBody||undefined})});
      const d=await r.json();
      if(d.error){respEl.className='rtest-resp v';respEl.innerHTML='<div class="rtest-status st-5xx">Error</div>'+esc(d.error);}
      else{
        const cls=d.status>=500?'st-5xx':d.status>=400?'st-4xx':'st-2xx';
        // Parse response and auto-extract tokens + existing env var keys
        let envExtractHtml='';
        const TOKEN_RE=/token|key|secret|auth|jwt|bearer|refresh|access|session/i;
        try{
          const parsed=JSON.parse(d.body);
          const fields=[];
          const autoSaved=[];

          // Convert camelCase → snake_case: sessionToken → session_token
          function toSnake(s){ return s.replace(/([A-Z])/g, m => '_'+m.toLowerCase()).replace(/^_/,''); }

          // Smart env var matcher
          function findEnvMatch(responseKey) {
            const rk   = responseKey.toLowerCase();
            const rkSn = toSnake(responseKey).toLowerCase(); // snake_case version

            // Priority 1: exact match
            let found = S.envVars.find(e => e.k === responseKey);
            if(found) return found;

            // Priority 2: snake_case exact (accessToken → access_token)
            found = S.envVars.find(e => e.k.toLowerCase() === rkSn);
            if(found) return found;

            // Priority 3: env key ENDS WITH _<snakeKey> (auth_session_token ends with session_token)
            found = S.envVars.find(e => e.k.toLowerCase().endsWith('_'+rkSn));
            if(found) return found;

            // Priority 4: env key ENDS WITH _<originalKey> (auth_token ends with token)
            found = S.envVars.find(e => e.k.toLowerCase().endsWith('_'+rk));
            if(found) return found;

            // Priority 5: env key CONTAINS snake key as segment
            found = S.envVars.find(e => {
              const ek = e.k.toLowerCase();
              return ek === rkSn || ek.includes('_'+rkSn) || rkSn.includes(ek.replace(/^auth_/,''));
            });
            if(found) return found;

            // Priority 6: broad substring
            found = S.envVars.find(e => e.k.toLowerCase().includes(rkSn) || rkSn.includes(e.k.toLowerCase()));
            return found || null;
          }

          function flatParse(obj,depth){
            if(!obj||typeof obj!=='object'||depth>5)return;
            Object.entries(obj).forEach(([k,v])=>{
              if(v!==null&&typeof v!=='object'&&typeof v!=='boolean'){
                fields.push({k,v:String(v).slice(0,300)});
                const matchedVar  = findEnvMatch(k);
                const isTokenField = TOKEN_RE.test(k) && String(v).length>6;
                if(matchedVar || isTokenField){
                  const savedKey = matchedVar ? matchedVar.k : k;
                  if(matchedVar){
                    matchedVar.v = cleanStr(String(v));
                  } else {
                    const existing = S.envVars.find(e=>e.k===k);
                    const cleanV = cleanStr(String(v));
                    if(existing){ existing.v=cleanV; } else { S.envVars.push({k, v:cleanV}); }
                  }
                  if(!autoSaved.includes(savedKey)) autoSaved.push(savedKey);
                }
              }else if(typeof v==='object'&&!Array.isArray(v)){flatParse(v,depth+1);}
            });
          }
          flatParse(parsed,0);
          // ── Apply user-defined extractors (e.g. data.dev_otp → otp_code) ──
          const extractorSaved = [];
          (api.extractors||[]).forEach(ex => {
            if(!ex.path || !ex.envKey) return;
            const val = getNestedVal(parsed, ex.path);
            if(val === undefined || val === null) return;
            const strVal = cleanStr(String(val));
            const existing = S.envVars.find(e => e.k === ex.envKey);
            if(existing) existing.v = strVal;
            else S.envVars.push({k: ex.envKey, v: strVal});
            extractorSaved.push(ex.envKey);
          });
          if(extractorSaved.length) {
            autoSaved.push(...extractorSaved.filter(k => !autoSaved.includes(k)));
          }
          if(autoSaved.length){
            renderEnvVars(); persist();
            // Toast notification for auto-saved vars
            toast('⚡ Auto-saved: '+autoSaved.slice(0,3).join(', ')+(autoSaved.length>3?' +more':''));
          }
          if(fields.length){
            envExtractHtml='<div style="margin-top:8px;border-top:1px solid var(--border);padding-top:6px">'
              +(autoSaved.length?'<div style="font-size:9px;font-weight:800;color:var(--green);margin-bottom:6px;display:flex;align-items:center;gap:5px"><i data-lucide="check-circle-2" style="width:11px;height:11px"></i>⚡ Auto-saved: '+autoSaved.join(', ')+'</div>':'')
              +'<div style="font-size:9px;font-weight:800;text-transform:uppercase;color:var(--text3);margin-bottom:4px">→ Manual Env Var Save</div>'
              +'<div style="display:flex;flex-wrap:wrap;gap:3px">'
              +fields.map(f=>{const mv=findEnvMatch(f.k);const saved=!!(mv&&mv.v===f.v)||autoSaved.includes(f.k)||(mv&&autoSaved.includes(mv.k));
                return '<button class="env-extract-btn" data-ekey="'+esc(f.k)+'" data-eval="'+esc(f.v)+'" title="'+esc(f.k)+' = '+esc(f.v.slice(0,60))+'" style="padding:2px 7px;border-radius:5px;background:'+(saved?'color-mix(in srgb,var(--green) 12%,transparent)':'var(--bg3)')+';border:1px solid '+(saved?'var(--green)':'var(--border)')+';color:'+(saved?'var(--green)':'var(--text2)')+';font-size:10px;font-family:var(--mono);cursor:pointer">'+(saved?'✓ ':'')+esc(mv?mv.k:f.k)+'</button>';
              }).join('')+'</div></div>';
          }
        }catch{}

        // Stash on Save-as-Response button
        if(d.body){
          let pretty=''; try{pretty=JSON.stringify(JSON.parse(d.body),null,2);}catch{pretty=d.body;}
          api.resp=pretty; persist();
          const sb=card.querySelector('[data-srid]');
          if(sb){sb._respBody=pretty;sb._respStatus=String(d.status||'200');sb.style.display='flex';}
        }
        respEl.className='rtest-resp v';
        respEl.innerHTML='<div class="rtest-status '+cls+'">HTTP '+d.status+' · '+d.time+'ms'
          +(d.status<400?' <span style="font-size:9px;color:var(--green);margin-left:6px">✓ Context এ saved</span>':'')
          +'</div>'+(d.body?'<pre class="code-hl">'+formatJSON(d.body)+'</pre>':'<span style="color:var(--text3)">(empty)</span>')+envExtractHtml;
        // Show copy button
        const copyBtn = card.querySelector('[data-rcopy="'+api.id+'"]');
        if(copyBtn) { copyBtn.style.display='flex'; copyBtn._respBody = d.body||''; }
        respEl.querySelectorAll('.env-extract-btn').forEach(btn=>{
          btn.addEventListener('click',ev=>{
            ev.stopPropagation();
            const k=btn.dataset.ekey, v=btn.dataset.eval;
            const rk=k.toLowerCase();
            const rkSn=k.replace(/([A-Z])/g,m=>'_'+m.toLowerCase()).replace(/^_/,'').toLowerCase();
            let ex = S.envVars.find(e=>e.k===k)
              || S.envVars.find(e=>e.k.toLowerCase()===rkSn)
              || S.envVars.find(e=>e.k.toLowerCase().endsWith('_'+rkSn))
              || S.envVars.find(e=>e.k.toLowerCase().endsWith('_'+rk))
              || S.envVars.find(e=>e.k.toLowerCase().includes(rkSn)||rkSn.includes(e.k.toLowerCase().replace(/^auth_/,'')));
            const savedKey = ex ? ex.k : k;
            const cleanV = cleanStr(v);
            if(ex){ ex.v=cleanV; } else { S.envVars.push({k, v:cleanV}); }
            renderEnvVars(); persist();
            btn.style.background='color-mix(in srgb,var(--green) 12%,transparent)';
            btn.style.borderColor='var(--green)'; btn.style.color='var(--green)';
            btn.textContent='✓ '+savedKey;
            toast('✓ Saved → '+savedKey+' = '+v.slice(0,30));
          });
        });
      }
    }catch(e){respEl.className='rtest-resp v';respEl.textContent='Error: '+e.message;}
    btn.disabled=false;btn.innerHTML='<i data-lucide="zap" style="width:11px;height:11px"></i> Send';ui();
  });

  bindAll();

  // Response copy button
  card.querySelector('[data-rcopy]')?.addEventListener('click', async ev => {
    ev.stopPropagation();
    const btn = ev.currentTarget;
    const body = btn._respBody || '';
    if(!body) return;
    try {
      let pretty = body; try { pretty = JSON.stringify(JSON.parse(body), null, 2); } catch {}
      await navigator.clipboard.writeText(pretty);
      const orig = btn.innerHTML;
      btn.innerHTML = '<i data-lucide="check" style="width:11px;height:11px"></i>'; ui();
      setTimeout(() => { btn.innerHTML = orig; ui(); }, 1800);
      toast('Response copied!');
    } catch { toast('Copy failed', 'e'); }
  });
}

function renderApis(){
  const list=$('apiList');
  // Only render non-auth apis that are in activeApis list
  const toShow = S.apis.filter(a => !a.isAuth && S.activeApis.includes(a.id));
  if(!toShow.length){
    list.innerHTML='<div class="api-empty" style="padding:40px 20px">'
      +'<i data-lucide="link-2" style="width:32px;height:32px"></i>'
      +'<div style="margin-top:8px">বাম পাশের <b>API List</b> থেকে endpoint সিলেক্ট করো</div>'
      +'</div>';
    ui();
  } else {
    // Snapshot DOM collapse state before wipe
    const domCollapsed={};
    list.querySelectorAll('.acard[id]').forEach(el=>{domCollapsed[el.id.replace('ac-','')]=el.classList.contains('cl');});
    list.innerHTML='';
    toShow.forEach(api=>{
      const c=document.createElement('div');
      const collapsed=(api.id in domCollapsed)?domCollapsed[api.id]:!api.open;
      c.className='acard'+(collapsed?' cl':'');
      c.id='ac-'+api.id;
      c.innerHTML=apiHTML(api, false);
      list.appendChild(c);
      bindCard(c,api,false);
    });
    ui();
  }
  // Always sync left panel API tree
  renderApiTree();
  const cnt=$('lpApiCnt'); if(cnt) cnt.textContent=S.apis.length||'';
}

function renderAuthApis(){
  const list=$('authApiList'); if(!list) return;
  const toShow = S.apis.filter(a => a.isAuth && S.activeAuthApis.includes(a.id));
  if(!toShow.length){
    list.innerHTML='<div class="api-empty" style="padding:40px 20px">'
      +'<i data-lucide="lock" style="width:32px;height:32px;color:#818cf8"></i>'
      +'<div style="margin-top:8px">বাম পাশের <b>API List</b> থেকে 🔐 Login API সিলেক্ট করো</div>'
      +'</div>';
    ui();
  } else {
    // Snapshot DOM collapse state before wipe
    const domCollapsedA={};
    list.querySelectorAll('.acard[id]').forEach(el=>{domCollapsedA[el.id.replace('aac-','')]=el.classList.contains('cl');});
    list.innerHTML='';
    toShow.forEach(api=>{
      const c=document.createElement('div');
      const collapsed=(api.id in domCollapsedA)?domCollapsedA[api.id]:!api.open;
      c.className='acard'+(collapsed?' cl':'');
      c.id='aac-'+api.id;
      c.innerHTML=apiHTML(api, true);
      list.appendChild(c);
      bindCard(c,api,true);
    });
    ui();
  }
}
$('addApiBtn').addEventListener('click',()=>{
  const a=newApi();
  S.apis.push(a);
  S.activeApis.push(a.id);
  renderApis();updCnt();persist();
  setTimeout(()=>{const c=document.querySelectorAll('#apiList .acard');c[c.length-1]?.scrollIntoView({behavior:'smooth',block:'end'});},50);
});
$('addAuthApiBtn')?.addEventListener('click',()=>{
  const a=newApi(); a.isAuth=true;
  S.apis.push(a);
  S.activeAuthApis.push(a.id);
  renderAuthApis();updCnt();persist();
  setTimeout(()=>{const c=document.querySelectorAll('#authApiList .acard');c[c.length-1]?.scrollIntoView({behavior:'smooth',block:'end'});},50);
});
$('colApisBtn').addEventListener('click',()=>{S.apis.filter(a=>!a.isAuth).forEach(a=>a.open=false);renderApis();});
$('colAuthApisBtn')?.addEventListener('click',()=>{S.apis.filter(a=>a.isAuth).forEach(a=>a.open=false);renderAuthApis();});
$('clrApisBtn').addEventListener('click',()=>{if(!confirm('সব API endpoints delete করবে?'))return;S.apis=[];S.activeApis=[];S.activeAuthApis=[];renderApis();renderAuthApis();updCnt();persist();toast('Cleared','w');});

function formatJSON(str){
  try{return syntaxHighlightJSON(JSON.stringify(JSON.parse(str),null,2));}
  catch{return syntaxHighlightRaw(str);}
}

// Syntax highlight JSON string → HTML
function syntaxHighlightJSON(str) {
  const e = str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return e.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, m => {
    let cls = 'jv'; // value (string)
    if (/^"/.test(m)) {
      cls = /:$/.test(m) ? 'jk' : 'js'; // key vs string value
    } else if (/true|false/.test(m)) {
      cls = 'jb'; // boolean
    } else if (/null/.test(m)) {
      cls = 'jn'; // null
    } else {
      cls = 'jnum'; // number
    }
    return '<span class="'+cls+'">'+m+'</span>';
  });
}

// Syntax highlight raw body (json/js/text)
function syntaxHighlightRaw(str, lang) {
  if(!str) return '';
  // Escape HTML first
  const e = str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  // Always do token-by-token coloring (preserve comments)
  // Split into comment / string / token segments
  const result = [];
  const src = e;
  let i = 0;
  while(i < src.length) {
    // Single-line comment
    if(src[i]==='/' && src[i+1]==='/') {
      const end = src.indexOf('\n', i);
      const chunk = end===-1 ? src.slice(i) : src.slice(i, end);
      result.push('<span class="jcmt">'+chunk+'</span>');
      i = end===-1 ? src.length : end;
      continue;
    }
    // Multi-line comment
    if(src[i]==='/' && src[i+1]==='*') {
      const end = src.indexOf('*&gt;', i+2); // won't match; use raw
      const end2 = str.indexOf('*/', i+2);
      const rawChunk = end2===-1 ? str.slice(i) : str.slice(i, end2+2);
      const escaped = rawChunk.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      result.push('<span class="jcmt">'+escaped+'</span>');
      i += rawChunk.length;
      continue;
    }
    // String (double or single quote) - work on escaped source
    if(src[i]==='"' || src[i]==="'") {
      const q = src[i];
      let j = i+1, out = q;
      while(j < src.length) {
        if(src[j]==='\\') { out += src[j]+src[j+1]; j+=2; continue; }
        out += src[j];
        if(src[j]===q) { j++; break; }
        j++;
      }
      // Peek ahead for : to detect JSON key
      let rest = src.slice(j);
      const isKey = /^\s*:/.test(rest);
      result.push('<span class="'+(isKey?'jk':'js')+'">'+out+'</span>');
      i = j;
      continue;
    }
    // Number
    const numM = src.slice(i).match(/^-?\d+(?:\.\d+)?(?:[eE][+\-]?\d+)?/);
    if(numM && (i===0 || /[\s,:\[{(]/.test(src[i-1]))) {
      result.push('<span class="jnum">'+numM[0]+'</span>');
      i += numM[0].length;
      continue;
    }
    // Keywords
    const kwM = src.slice(i).match(/^(true|false|null|undefined)\b/);
    if(kwM) {
      const cls = kwM[1]==='true'||kwM[1]==='false' ? 'jb' : 'jn';
      result.push('<span class="'+cls+'">'+kwM[1]+'</span>');
      i += kwM[1].length;
      continue;
    }
    // Punctuation color
    const ch = src[i];
    if('{}[]'.includes(ch)) { result.push('<span class="jpunct">'+ch+'</span>'); i++; continue; }
    // Default
    result.push(ch);
    i++;
  }
  return result.join('');
}

// ════════════════════════════════════════════════════════════
//  cURL IMPORT
// ════════════════════════════════════════════════════════════
function openModal(id){$(id).classList.add('v');}
window.closeModal = id=>{$(id).classList.remove('v');};
$('curlImportBtn').addEventListener('click',()=>{$('curlInput').value='';$('curlStatus').className='import-status';openModal('curlModal');});
$('oasImportBtn').addEventListener('click',()=>{$('oasInput').value='';$('oasStatus').className='import-status';openModal('oasModal');});

function parseCurl(raw){
  raw = raw.replace(/\\\n/g,' ').replace(/\s+/g,' ').trim();
  const api = newApi();
  // Method
  const mMatch = raw.match(/-X\s+([A-Z]+)/i);
  if(mMatch) api.method = mMatch[1].toUpperCase();
  // URL
  const uMatch = raw.match(/curl(?:\s+-\S+)*\s+(https?:\/\/[^\s'"]+)|curl\s+['"](https?:\/\/[^'"]+)['"]/i);
  if(uMatch){
    const url = uMatch[1]||uMatch[2];
    const base = $('bUrl')?.value.trim();
    if(base && url.startsWith(base)) api.path = url.slice(base.length);
    else api.path = url;
  }
  // Headers
  const hMatches = [...raw.matchAll(/-H\s+['"]([^'"]+)['"]/gi)];
  api.headers = [];
  hMatches.forEach(m=>{const[k,v]=(m[1]||'').split(/:\s*/,2);if(k)api.headers.push({k:k.trim(),v:(v||'').trim()});});
  if(!api.headers.length) api.headers=[{k:'Authorization',v:'Bearer {{token}}'}];
  // Body
  const dMatch = raw.match(/-d\s+['"](.+?)['"]\s*(?:-|$)/s) || raw.match(/--data(?:-raw)?\s+['"](.+?)['"]/s);
  if(dMatch){
    api.bodyMode='raw'; api.bodyRawLang='json';
    try{api.bodyRaw=JSON.stringify(JSON.parse(dMatch[1]),null,2);}catch{api.bodyRaw=dMatch[1];}
  }
  if(!api.method||api.method==='GET'&&api.bodyRaw) api.method='POST';
  // Extract auth from headers
  api.headers=(api.headers||[]).filter(h=>{
    if(h.k.toLowerCase()==='authorization'){
      const val=(h.v||'').trim();
      if(val.startsWith('Bearer ')){api.authType='bearer';api.authBearer=val.replace('Bearer ','');return false;}
    }
    return true;
  });
  if(!api.authType) api.authType='none';
  return api;
}

$('curlImportOk').addEventListener('click',()=>{
  const raw=$('curlInput').value.trim();
  if(!raw){toast('cURL command দাও','w');return;}
  try{
    const api=parseCurl(raw);
    S.apis.push(api); S.activeApis.push(api.id); renderApis(); renderAuthApis(); updCnt(); persist();
    $('curlStatus').className='import-status v'; $('curlStatus').textContent='✓ Imported: '+api.method+' '+(api.path||'—');
    setTimeout(()=>closeModal('curlModal'),900);
    toast('cURL imported');
  }catch(e){$('curlStatus').className='import-status v';$('curlStatus').style.color='var(--red)';$('curlStatus').textContent='Error: '+e.message;}
});

// ════════════════════════════════════════════════════════════
//  OpenAPI IMPORT
// ════════════════════════════════════════════════════════════
$('oasImportOk').addEventListener('click',()=>{
  const raw=$('oasInput').value.trim();
  if(!raw){toast('JSON paste করো','w');return;}
  try{
    const spec=JSON.parse(raw);
    const paths=spec.paths||{};
    let count=0;
    Object.entries(paths).forEach(([path,methods])=>{
      Object.entries(methods).forEach(([method,op])=>{
        if(!['get','post','put','patch','delete'].includes(method)) return;
        const api=newApi();
        api.method=method.toUpperCase(); api.path=path;
        api.desc=(op.summary||op.description||'').slice(0,100);
        // headers from security schemes
        if(spec.components?.securitySchemes){
          api.authType='bearer'; api.authBearer='{{token}}';
        }
        // query params
        if(op.parameters){
          api.params=op.parameters.filter(p=>p.in==='query').map(p=>({k:p.name,v:p.example||''}));
        }
        // request body
        if(op.requestBody){
          const content=op.requestBody.content||{};
          const json=content['application/json'];
          if(json?.schema?.example){try{api.bodyMode='raw';api.bodyRawLang='json';api.bodyRaw=JSON.stringify(json.schema.example,null,2);}catch{}}
          else if(json?.example){try{api.bodyMode='raw';api.bodyRawLang='json';api.bodyRaw=JSON.stringify(json.example,null,2);}catch{}}
        }
        S.apis.push(api); S.activeApis.push(api.id); count++;
      });
    });
    renderApis(); renderAuthApis(); updCnt(); persist();
    if(spec.servers?.[0]?.url && !$('bUrl').value) $('bUrl').value=spec.servers[0].url;
    $('oasStatus').className='import-status v'; $('oasStatus').textContent='✓ '+count+' endpoints imported';
    setTimeout(()=>closeModal('oasModal'),1000);
    toast(count+' endpoints imported');
  }catch(e){$('oasStatus').className='import-status v';$('oasStatus').style.color='var(--red)';$('oasStatus').textContent='Error: '+e.message;}
});

// ════════════════════════════════════════════════════════════
//  TEMPLATES
// ════════════════════════════════════════════════════════════
function captureTemplate(name){
  return {
    name, id: Date.now(),
    pName: $('pName')?.value||'', bUrl: $('bUrl')?.value||'',
    tDesc: $('tDesc')?.value||'', xNotes: $('xNotes')?.value||'',
    ctxType: S.ctxType, apis: JSON.parse(JSON.stringify(S.apis)),
    sel: Object.keys(S.sel),
    ts: new Date().toLocaleDateString('bn-BD'),
  };
}
function applyTemplate(tpl){
  if($('pName')) $('pName').value=tpl.pName||'';
  if($('bUrl'))  $('bUrl').value=tpl.bUrl||'';
  if($('tDesc')) $('tDesc').value=tpl.tDesc||'';
  if($('xNotes'))$('xNotes').value=tpl.xNotes||'';
  if(tpl.ctxType){S.ctxType=tpl.ctxType;document.querySelectorAll('.cc').forEach(c=>{c.classList.toggle('on',c.dataset.t===S.ctxType);});}
  if(tpl.apis){S.uid=Math.max(S.uid,...tpl.apis.map(a=>a.id||0));S.apis=tpl.apis;renderApis();renderAuthApis();updCnt();}
  if(tpl.sel){S.sel={};tpl.sel.forEach(p=>S.sel[p]=true);S.selCount=Object.keys(S.sel).length;$('sS').textContent=S.selCount;renderTree();updateSelUI();}
  persist(); toast('Template applied');
}
function renderTemplates(){
  const el=$('tplGrid'); if(!el)return;
  if(!S.templates.length){el.innerHTML='<div class="tpl-empty"><i data-lucide="bookmark-x" style="width:24px;height:24px;margin:0 auto 8px;display:block;color:var(--text3)"></i>No templates saved</div>';ui();return;}
  el.innerHTML='';
  S.templates.forEach((tpl,i)=>{
    const c=document.createElement('div'); c.className='tpl-card';
    c.innerHTML='<div class="tpl-name">'+esc(tpl.name)+'</div><div class="tpl-meta">'+esc(tpl.ts||'')+' · '+((tpl.apis||[]).length)+' APIs · '+(Object.keys(tpl.sel||{}).length||0)+' files</div>'
      +'<button class="tpl-del" data-tdel="'+i+'" title="Delete"><i data-lucide="trash-2" style="width:11px;height:11px"></i></button>';
    c.addEventListener('click',ev=>{if(ev.target.closest('[data-tdel]'))return;applyTemplate(tpl);});
    c.querySelector('[data-tdel]').addEventListener('click',ev=>{ev.stopPropagation();S.templates.splice(i,1);renderTemplates();persist();toast('Deleted','w');});
    el.appendChild(c);
  });
  ui();
}
$('saveTplBtn').addEventListener('click',()=>{
  const name=$('tplName').value.trim();
  if(!name){toast('Name দাও','w');return;}
  S.templates.unshift(captureTemplate(name));
  $('tplName').value=''; renderTemplates(); persist(); toast('Template saved');
});

// ════════════════════════════════════════════════════════════
//  CONTEXT SCORING
// ════════════════════════════════════════════════════════════
function computeScore(){
  const checks=[
    {label:'Task Description', score: $('tDesc')?.value.trim().length>20 ? 100 : Math.min(100, ($('tDesc')?.value.trim().length||0)*5)},
    {label:'Files Selected',   score: Math.min(100, Object.keys(S.sel).length * 20)},
    {label:'API Endpoints',    score: Math.min(100, S.apis.length * 34)},
    {label:'Project Name',     score: $('pName')?.value.trim().length > 0 ? 100 : 0},
    {label:'Extra Notes',      score: $('xNotes')?.value.trim().length > 0 ? 60 : 0},
  ];
  const avg = Math.round(checks.reduce((s,c)=>s+c.score,0)/checks.length);
  return {checks, avg};
}
function renderScore(){
  const sb=$('scoreBar'); const si=$('scoreItems'); const st=$('scoreTot');
  if(!sb||!si||!st) return;
  const {checks,avg}=computeScore();
  sb.style.display='block'; st.textContent=avg+'%';
  si.innerHTML=checks.map(c=>`<div class="score-row"><span class="score-label">${esc(c.label)}</span><div class="score-track"><div class="score-fill" style="width:${c.score}%"></div></div><span class="score-pct">${c.score}%</span></div>`).join('');
}

// ════════════════════════════════════════════════════════════
//  DUPLICATE DETECTION
// ════════════════════════════════════════════════════════════
function checkDuplicates(){
  const dw=$('dupWarn'); const dm=$('dupMsg'); if(!dw||!dm)return;
  const paths=Object.keys(S.sel); const dups=[];
  for(let i=0;i<paths.length;i++){
    for(let j=i+1;j<paths.length;j++){
      const a=S.fileCache[paths[i]]||'', b=S.fileCache[paths[j]]||'';
      if(a&&b&&a===b) dups.push(paths[i].split('/').pop()+' = '+paths[j].split('/').pop());
    }
  }
  if(dups.length){dw.classList.add('v');dm.textContent='Duplicate content: '+dups.join(', ');}
  else dw.classList.remove('v');
}

// ════════════════════════════════════════════════════════════
//  TOKEN COUNT (better estimate)
// ════════════════════════════════════════════════════════════
function estimateTokens(text){
  // Bengali chars are ~2 tokens each, ASCII ~0.25 tokens per char
  let tokens=0;
  for(const ch of text){
    const code=ch.codePointAt(0);
    if(code>0x0980&&code<0x09FF) tokens+=2;       // Bengali
    else if(code>0x0800) tokens+=1.5;              // Other non-ASCII
    else if(/\s/.test(ch)) tokens+=0.1;
    else tokens+=0.25;
  }
  return Math.ceil(tokens);
}

// ════════════════════════════════════════════════════════════
//  GENERATE CONTEXT
// ════════════════════════════════════════════════════════════
function treeText(n,p=''){
  const lines=[n.name+(n.type==='dir'?'/':'')];
  n.children?.forEach((c,i)=>{const last=i===n.children.length-1;const sub=treeText(c,'').split('\n');lines.push(p+(last?'└── ':'├── ')+sub[0]);sub.slice(1).forEach(s=>s&&lines.push(p+(last?'    ':'│   ')+s));});
  return lines.join('\n');
}

// Build tree text only for a specific subtree node
function subTreeText(node, p=''){
  const lines=[node.name+(node.type==='dir'?'/':'')];
  node.children?.forEach((c,i)=>{const last=i===node.children.length-1;const sub=subTreeText(c,'').split('\n');lines.push(p+(last?'└── ':'├── ')+sub[0]);sub.slice(1).forEach(s=>s&&lines.push(p+(last?'    ':'│   ')+s));});
  return lines.join('\n');
}
// Find node by path in tree
function findNodeByPath(tree, targetPath){
  if(!tree) return null;
  if(tree.path===targetPath) return tree;
  for(const c of (tree.children||[])){const r=findNodeByPath(c,targetPath);if(r)return r;}
  return null;
}

const CTX_LABELS={feature:'🆕 New Feature',bug:'🐛 Bug Fix',refactor:'♻️ Refactor',api:'🔗 API Integration',ui:'🎨 UI Change',test:'🧪 Testing'};
const MODEL_HEADERS={
  claude:  '## {section}',
  gpt:     '### {section}',
  gemini:  '**{section}**',
};
const MODEL_FENCE={claude:'```',gpt:'```',gemini:'```'};

async function generate(){
  const pN=$('pName')?.value.trim(), bU=$('bUrl')?.value.trim();
  const task=$('tDesc')?.value.trim(), xN=$('xNotes')?.value.trim();
  const sel=Object.keys(S.sel);
  const ghSel=Object.keys(S.ghSel||{});
  const t0=Date.now();

  // Fetch missing local files
  const toFetch=sel.filter(p=>!S.fileCache[p]);
  if(toFetch.length){
    toast('Loading '+toFetch.length+' files...');
    await Promise.all(toFetch.map(p=>fetch('/api/file?path='+encodeURIComponent(p)).then(r=>r.json()).then(d=>{if(d.content)S.fileCache[p]=d.content;}).catch(()=>{})));
  }

  // Fetch missing GitHub files (lazy) — content বা download_url দিয়ে
  const ghToFetch = ghSel.filter(k => !S.fileCache[k]);
  if(ghToFetch.length){
    toast('GitHub থেকে ' + ghToFetch.length + ' files লোড হচ্ছে...');
    await Promise.all(ghToFetch.map(async key => {
      const m = key.match(/^gh:([^/]+)\/([^/]+)\/(.+)$/);
      if(!m) return;
      const [, owner, repo, filePath] = m;
      try {
        const r = await ghFetch(`/repos/${owner}/${repo}/contents/${filePath}`);
        if(!r.ok) return;
        // Case 1: base64 content (files ≤1MB)
        if(r.data.content && r.data.encoding === 'base64') {
          S.fileCache[key] = atob(r.data.content.replace(/\s/g, ''));
          return;
        }
        // Case 2: large file — server proxy দিয়ে download_url fetch
        if(r.data.download_url) {
          const rawR = await fetch('/api/github-raw', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: getGhToken(), url: r.data.download_url }),
          });
          if(rawR.ok) {
            const rawD = await rawR.json().catch(()=>({}));
            if(rawD.content) S.fileCache[key] = rawD.content;
          }
          return;
        }
        // Case 3: git blob API (private large files)
        if(r.data.sha) {
          const blobR = await ghFetch(`/repos/${owner}/${repo}/git/blobs/${r.data.sha}`);
          if(blobR.ok && blobR.data.content) {
            S.fileCache[key] = atob(blobR.data.content.replace(/\s/g, ''));
          }
        }
      } catch(_) {}
    }));
    persist();
  }

  const mh=h=>(MODEL_HEADERS[S.model]||'## {section}').replace('{section}',h);
  const fence=MODEL_FENCE[S.model]||'```';
  const hr='═'.repeat(60);
  const L=[],ln=s=>L.push(s??'');

  ln(hr); ln('  AI CONTEXT BLOCK — v4.0');
  if(S.model!=='claude') ln('  Model: '+S.model.toUpperCase());
  ln('  '+new Date().toLocaleString('bn-BD')); ln(hr); ln('');

  ln(mh('PROJECT INFO'));
  if(pN) ln('Module   : '+pN);
  if(bU) ln('Base URL : '+applyEnvVars(bU));
  ln('Type     : '+(CTX_LABELS[S.ctxType]||S.ctxType)); ln('');

  if(task){ln(mh('TASK'));ln(applyEnvVars(task));ln('');}
  const selFolderPaths = Object.keys(S.selFolders||{});
  if(S.tree && selFolderPaths.length){
    ln(mh('FOLDER STRUCTURE')); ln('');
    selFolderPaths.forEach(fp=>{
      const node=findNodeByPath(S.tree,fp);
      if(node){ln(fence);ln(subTreeText(node));ln(fence);ln('');}
    });
  }
  if(sel.length || ghSel.length){
    ln(mh('FILES SELECTED'));
    sel.forEach(p=>ln('  • '+p));
    ghSel.forEach(k=>{
      const m=k.match(/^gh:([^/]+\/[^/]+)\/(.+)$/);
      ln('  • [GitHub] '+(m?m[1]+'/'+m[2]:k));
    });
    ln('');
    ln(mh('FILE CONTENTS')); ln('');
    sel.forEach(p=>{
      const ext=p.split('.').pop()||'txt';
      ln('### '+p); ln(fence+ext); ln(S.fileCache[p]||'(unavailable)'); ln(fence); ln('');
    });
    ghSel.forEach(k=>{
      const m=k.match(/^gh:([^/]+\/[^/]+)\/(.+)$/);
      const label=m?('[GitHub] '+m[1]+'/'+m[2]):k;
      const ext=k.split('.').pop()||'txt';
      ln('### '+label); ln(fence+ext); ln(S.fileCache[k]||'(unavailable)'); ln(fence); ln('');
    });
  }
  const activeApiList = S.apis.filter(a => S.activeApis.includes(a.id));
  if(activeApiList.length){
    ln(mh('API ENDPOINTS'));
    activeApiList.forEach((api,i)=>{
      const a=migrateApi(api);
      ln('');
      // Build full URL
      const bUrlGen = ($('bUrl')?.value||'').trim();
      const resolvedPath = applyEnvVars(a.path||'');
      let fullUrl = resolvedPath;
      if(resolvedPath && !resolvedPath.startsWith('http')) {
        const base = applyEnvVars(bUrlGen);
        if(base) fullUrl = base.replace(/\/$/, '') + (resolvedPath.startsWith('/') ? '' : '/') + resolvedPath;
      }
      ln('### ['+(i+1)+'] ['+a.method+'] '+(fullUrl||'—'));
      if(a.desc) ln('Description : '+a.desc);
      // Postman doc
      if((a.doc||'').trim()) { ln('Postman Docs:'); ln(a.doc.trim()); }
      // Auth
      if(a.authType==='bearer'&&a.authBearer) ln('Auth        : Bearer '+applyEnvVars(a.authBearer));
      else if(a.authType==='basic'&&a.authBasicUser) ln('Auth        : Basic '+applyEnvVars(a.authBasicUser)+':***');
      else if(a.authType==='apikey'&&a.authApiKeyName) ln('Auth        : API Key ['+a.authApiKeyIn+'] '+applyEnvVars(a.authApiKeyName)+'='+applyEnvVars(a.authApiKeyVal||''));
      // Headers
      const vh=(a.headers||[]).filter(r=>r.k.trim());
      if(vh.length){ln('Headers:');vh.forEach(r=>ln('  '+r.k+': '+applyEnvVars(r.v)));}
      // Params
      const vp=(a.params||[]).filter(r=>r.k.trim()&&r.en!==false);
      if(vp.length){ln('Params:');vp.forEach(r=>ln('  '+r.k+'='+applyEnvVars(r.v)));}
      const vpOff=(a.params||[]).filter(r=>r.k.trim()&&r.en===false);
      if(vpOff.length){ln('Params (disabled):');vpOff.forEach(r=>ln('  # '+r.k+'='+r.v));}
      // Body
      if(a.bodyMode==='raw'&&(a.bodyRaw||'').trim()){
        ln('Body ('+a.bodyRawLang+'):'); ln(fence+a.bodyRawLang); ln(applyEnvVars(a.bodyRaw.trim())); ln(fence);
      } else if(a.bodyMode==='urlencoded'){
        const fs=(a.bodyUrlEncoded||[]).filter(r=>r.k&&r.en!==false);
        if(fs.length){ln('Body (x-www-form-urlencoded):');fs.forEach(r=>ln('  '+r.k+'='+applyEnvVars(r.v)));}
      } else if(a.bodyMode==='form-data'){
        const fs=(a.bodyFormData||[]).filter(r=>r.k&&r.en!==false);
        if(fs.length){ln('Body (form-data):');fs.forEach(r=>ln('  '+r.k+': '+applyEnvVars(r.v)));}
      } else if(a.bodyMode==='graphql'){
        ln('Body (GraphQL):'); ln(fence+'graphql'); ln(applyEnvVars(a.bodyGraphQL||'')); ln(fence);
        if((a.bodyGraphQLVars||'').trim()){ln('Variables:');ln(fence+'json');ln(a.bodyGraphQLVars.trim());ln(fence);}
      } else if((a.body||'').trim()){
        ln('Body:'); ln(fence+'json'); ln(applyEnvVars(a.body.trim())); ln(fence);
      }
      // Test response
      var allResps=(a.responses||[]).filter(function(r){return (r.body||'').trim();});
      if(allResps.length){
        ln('Responses:');
        allResps.forEach(function(r){
          var sc=String(r.status||'200'),lbl=r.label||sc;
          ln('  ['+sc+'] '+lbl+':');ln(fence+'json');ln(r.body.trim());ln(fence);
        });
      } else if((a.resp||'').trim()){ln('Response:');ln(fence+'json');ln(a.resp.trim());ln(fence);}
    });
    ln('');
  }
  if(xN){ln(mh('EXTRA NOTES'));ln(applyEnvVars(xN));ln('');}

  const instrs=getInstructions();
  if(instrs.length){
    ln(mh('AI INSTRUCTIONS'));
    instrs.forEach((ins,i)=>ln((i+1)+'. '+ins));
    ln('');
  }
  ln(hr);

  S.output=L.join('\n');
  $('outbox').textContent=S.output;
  if($('outboxSplit')) $('outboxSplit').textContent=S.output;

  const tokens=estimateTokens(S.output);
  $('oT').textContent=tokens.toLocaleString();
  $('oF').textContent=sel.length + (ghSel.length ? ' (+'+ghSel.length+' GH)' : '');
  $('oA').textContent=activeApiList.length;
  $('oTime').textContent=(Date.now()-t0)+'ms';
  $('ostats').style.display='flex';

  // Score + dup check
  renderScore(); checkDuplicates();

  // Save to history
  S.history.unshift({
    ts: new Date().toLocaleString('bn-BD'),
    preview: S.output.slice(0,80).replace(/\n/g,' '),
    output: S.output,
    tokens,
  });
  if(S.history.length>20) S.history.pop();
  saveHistory();

  switchTab('out');
  toast('Generated! ~'+tokens.toLocaleString()+' tokens');
}

$('genBtn').addEventListener('click', generate);

// ════════════════════════════════════════════════════════════
//  COPY
// ════════════════════════════════════════════════════════════
async function doCopy(){
  if(!S.output){toast('আগে Generate করো','w');return;}
  try{
    await navigator.clipboard.writeText(S.output);
    const b=$('cpBtn'); b.classList.add('ok');
    b.innerHTML='<i data-lucide="check" style="width:13px;height:13px"></i> Copied!'; ui();
    setTimeout(()=>{b.classList.remove('ok');b.innerHTML='<i data-lucide="copy" style="width:13px;height:13px"></i> Copy';ui();},2000);
    toast('Copied to clipboard!');
  }catch{toast('Copy failed','e');}
}
$('cpBtn').addEventListener('click', doCopy);

// ════════════════════════════════════════════════════════════
//  HISTORY
// ════════════════════════════════════════════════════════════
function renderHistory(){
  const el=$('histList'); if(!el)return;
  if(!S.history.length){el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)">No history yet</div>';return;}
  el.innerHTML='';
  S.history.forEach((h,i)=>{
    const d=document.createElement('div'); d.className='hist-item';
    d.innerHTML='<div class="hist-meta">'+esc(h.ts)+'<br>~'+h.tokens+' tok</div><div class="hist-preview">'+esc(h.preview)+'...</div>'
      +'<button class="hist-del" data-hd="'+i+'" title="Delete"><i data-lucide="trash-2" style="width:13px;height:13px"></i></button>';
    d.addEventListener('click',ev=>{if(ev.target.closest('[data-hd]'))return;S.output=h.output;$('outbox').textContent=h.output;if($('outboxSplit'))$('outboxSplit').textContent=h.output;switchTab('out');toast('Loaded from history');});
    d.querySelector('[data-hd]').addEventListener('click',ev=>{ev.stopPropagation();S.history.splice(i,1);saveHistory();renderHistory();});
    el.appendChild(d);
  });
  ui();
}
$('clrHistBtn').addEventListener('click',()=>{if(!confirm('History clear করবে?'))return;S.history=[];saveHistory();renderHistory();toast('History cleared','w');});

// ════════════════════════════════════════════════════════════
//  EXPORT / IMPORT CONFIG
// ════════════════════════════════════════════════════════════
function exportConfig(){
  const data={
    version:'4.0',
    ts: new Date().toISOString(),
    pName:$('pName')?.value,bUrl:$('bUrl')?.value,
    tDesc:$('tDesc')?.value,xNotes:$('xNotes')?.value,
    ctxType:S.ctxType, apis:S.apis, envVars:S.envVars,
    aiInstructions:S.aiInstructions, model:S.model,
    instrLang:S.instrLang, templates:S.templates,
    sel:Object.keys(S.sel),
  };
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
  a.download='context-builder-config-'+Date.now()+'.json'; a.click();
  toast('Config exported');
}
function importConfig(file){
  if(!file)return;
  const r=new FileReader();
  r.onload=e=>{
    try{
      const d=JSON.parse(e.target.result);
      if(d.pName)$('pName').value=d.pName;
      if(d.bUrl)$('bUrl').value=d.bUrl;
      if(d.tDesc)$('tDesc').value=d.tDesc;
      if(d.xNotes)$('xNotes').value=d.xNotes;
      if(d.ctxType){S.ctxType=d.ctxType;document.querySelectorAll('.cc').forEach(c=>c.classList.toggle('on',c.dataset.t===S.ctxType));}
      if(d.apis){S.uid=Math.max(S.uid,...d.apis.map(a=>a.id||0));S.apis=d.apis;renderApis();renderAuthApis();updCnt();}
      if(d.envVars){S.envVars=d.envVars;renderEnvVars();}
      if(d.aiInstructions){S.aiInstructions=d.aiInstructions;renderInstructions();}
      if(d.model){S.model=d.model;document.querySelectorAll('.model-btn').forEach(b=>b.classList.toggle('on',b.dataset.m===S.model));}
      if(d.selFolders){S.selFolders=d.selFolders;}
      if(d.instrLang){S.instrLang=d.instrLang;$('instrLangSel').value=S.instrLang;}
      if(d.templates){S.templates=d.templates;renderTemplates();}
      if(d.sel){S.sel={};d.sel.forEach(p=>S.sel[p]=true);S.selCount=Object.keys(S.sel).length;$('sS').textContent=S.selCount;renderTree();updateSelUI();}
      persist(); toast('Config imported!');
    }catch(err){toast('Import failed: '+err.message,'e');}
  };
  r.readAsText(file);
}
$('exportBtn').addEventListener('click', exportConfig);
$('exportFull')?.addEventListener('click', exportConfig);
$('importBtnHdr').addEventListener('click',()=>$('importFileHdr').click());
$('importFileHdr').addEventListener('change',e=>{importConfig(e.target.files[0]);e.target.value='';});
$('importFile').addEventListener('change',e=>{importConfig(e.target.files[0]);e.target.value='';});

// ════════════════════════════════════════════════════════════
//  KEYBOARD SHORTCUTS
// ════════════════════════════════════════════════════════════
document.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey||e.metaKey;
  if(e.key==='Escape'){$('fpo').classList.remove('v');S.fpPath=null;document.querySelectorAll('.modal.v').forEach(m=>m.classList.remove('v'));}
  if(ctrl&&e.key==='g'&&!e.shiftKey){e.preventDefault();generate();}
  if(ctrl&&e.shiftKey&&e.key==='C'){e.preventDefault();doCopy();}
  if(ctrl&&e.key==='s'){e.preventDefault();const n=$('tplName')?.value.trim();if(n){S.templates.unshift(captureTemplate(n));renderTemplates();persist();toast('Template saved');}else toast('Template name দাও','w');}
  if(ctrl&&e.key==='f'){e.preventDefault();$('srchInput')?.focus();}
  if(ctrl&&e.key==='d'&&!e.shiftKey){e.preventDefault();S.sel={};S.selFolders={};S.fileCache={};S.selCount=0;renderTree();updateSelUI();persist();}
  if(ctrl&&e.shiftKey&&e.key==='D'){e.preventDefault();applyDark(!S.darkMode);}
  });

// Close modals on outside click
document.querySelectorAll('.modal').forEach(m=>m.addEventListener('click',ev=>{if(ev.target===m)m.classList.remove('v');}));

// ════════════════════════════════════════════════════════════
//  AUTO-SAVE on input
// ════════════════════════════════════════════════════════════
['pName','bUrl','tDesc','xNotes'].forEach(id=>{
  const el=$(id); if(el) el.addEventListener('input',()=>persist());
});

// ════════════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════════════
(async function init(){
  const persisted = loadPersisted();
  restoreFields(persisted);
  await loadHistory();

  // Apply persisted settings
  applyDark(S.darkMode);

  // Restore ctxType
  document.querySelectorAll('.cc').forEach(c=>c.classList.toggle('on',c.dataset.t===S.ctxType));
  // Restore model
  document.querySelectorAll('.model-btn').forEach(b=>b.classList.toggle('on',b.dataset.m===S.model));

  // Restore instrLang
  if($('instrLangSel')) $('instrLangSel').value=S.instrLang;

  renderApis(); renderAuthApis(); updCnt();
  renderTemplates();
  // Sanitize all stored env var values — strip any control chars from previous sessions
  S.envVars.forEach(r => { if(r.v) r.v = cleanStr(r.v); });
  renderEnvVars();
  renderInstructions();
  renderRecent();
  ui();
})();

// ════════════════════════════════════════════════════════════
//  POSTMAN INTEGRATION
// ════════════════════════════════════════════════════════════

// Save / load Postman key (localStorage, not persisted to server for security)
function getPostmanKey() {
  try { return localStorage.getItem('cb4_postman_key') || ''; } catch { return ''; }
}
function setPostmanKey(k) {
  try { localStorage.setItem('cb4_postman_key', k); } catch {}
}

// Init key field from storage
// ── Header Postman key input setup ───────────────────────
const pmKeyEl = $('postmanKey');
if (pmKeyEl) pmKeyEl.value = getPostmanKey() ? '••••••••••••••••' : '';

function hPmSetDot(ok) {
  const dot = $('hPmDot'); if(!dot) return;
  dot.style.display = ok === null ? 'none' : 'block';
  dot.style.background = ok ? 'var(--green)' : 'var(--red)';
  dot.title = ok ? 'Postman connected' : 'Postman not connected';
}
// Show dot if key exists
hPmSetDot(getPostmanKey() ? null : null); // hidden until tested

$('saveTestPostmanKey')?.addEventListener('click', async () => {
  const inp = $('postmanKey');
  const val = inp?.value?.trim();
  if (val && !val.startsWith('•')) {
    setPostmanKey(val);
    inp.value = '••••••••••••••••';
  }
  const key = getPostmanKey();
  if (!key) { toast('Postman API Key দাও', 'w'); return; }
  const btn = $('saveTestPostmanKey');
  const orig = btn.innerHTML;
  btn.innerHTML = '<i data-lucide="loader" style="width:12px;height:12px;animation:spin 1s linear infinite"></i> Testing...';
  btn.disabled = true; ui();
  const r = await pmFetch('/me');
  if (r.ok) {
    hPmSetDot(true);
    toast('✓ Postman connected — ' + (r.data?.user?.fullName || r.data?.user?.username || 'OK'));
  } else {
    hPmSetDot(false);
    toast('✗ ' + (r.error || 'Invalid key'), 'e');
  }
  btn.innerHTML = orig; btn.disabled = false; ui();
});

// ── AI Instructions modal ────────────────────────────────
$('instrBtn')?.addEventListener('click', () => openModal('instrModal'));

// ── Clear Storage modal ──────────────────────────────────
$('clearStorageBtn')?.addEventListener('click', () => openModal('clearStorageModal'));
$('clearStateBtn')?.addEventListener('click', () => {
  if(!confirm('App state (সব API, templates) মুছে যাবে। Continue?')) return;
  try{ localStorage.removeItem('cb4_state'); }catch{}
  location.reload();
});
$('clearPmKeyBtn')?.addEventListener('click', () => {
  if(!confirm('Postman API Key মুছে যাবে।')) return;
  try{ localStorage.removeItem('cb4_postman_key'); }catch{}
  $('postmanKey').value = '';
  hPmSetDot(null);
  closeModal('clearStorageModal');
  toast('Postman key cleared');
});
$('clearAllStorageBtn')?.addEventListener('click', () => {
  if(!confirm('সব localStorage data মুছে যাবে এবং page reload হবে। Sure?')) return;
  try{ localStorage.clear(); }catch{}
  location.reload();
});

// ── Postman API fetch helper ──────────────────────────────
async function pmFetch(endpoint) {
  const key = getPostmanKey();
  if (!key) return { ok: false, error: 'No API key' };
  try {
    const res = await fetch('/api/postman', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: key, endpoint }),
    });
    const d = await res.json();
    if (d.error) return { ok: false, error: d.error };
    if (d.status === 401) return { ok: false, error: 'Invalid API key (401)' };
    if (d.status === 429) return { ok: false, error: 'Rate limit hit — একটু পর try করো' };
    if (d.status >= 400) return { ok: false, error: 'HTTP ' + d.status };
    return { ok: true, data: d.body };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ── Postman modal state ───────────────────────────────────
const PM = { step: 1, workspaceId: null, workspaceName: '', collectionId: null, colName: '', requests: [], envs: [], envVarMap: {} };

// ── Restore PM state from cache on load ──────────────────
(function restorePmCache(){
  if(!S.pmCache) return;
  const c = S.pmCache;
  PM.workspaceId = c.workspaceId; PM.workspaceName = c.workspaceName||'';
  PM.collectionId = c.collectionId; PM.colName = c.colName||'';
  PM.envVarMap = c.envVarMap||{};
  PM.requests = c.requests||[];
  if(c.envVarMap) {
    Object.entries(c.envVarMap).forEach(([k,v])=>{
      if(!k) return;
      const ex = S.envVars.find(e=>e.k===k);
      const cv = cleanStr(String(v||''));
      if(ex) ex.v=cv; else S.envVars.push({k,v:cv});
    });
  }
  // Show Quick Sync button since we have a cache
  setTimeout(()=>{ const b=$('lpQuickSyncBtn'); if(b) b.style.display=''; },100);
})();

function openPostmanModal() {
  const key = getPostmanKey();
  // If we have cached data, show quick-resume panel instead of full flow
  if (key && S.pmCache && S.pmCache.collectionId) {
    pmShowResume();
  } else {
    $('pmResumePane').style.display = 'none';
    $('pmNoKey').style.display = key ? 'none' : 'block';
    $('pmPane1').style.display = key ? 'block' : 'none';
    $('pmPane2').style.display = 'none';
    $('pmPane3').style.display = 'none';
    $('pmFooter').style.display = 'none';
    $('pmSteps').style.display = key ? 'flex' : 'none';
    openModal('postmanModal');
    if (key) pmLoadWorkspaces();
  }
}

function pmShowResume() {
  const c = S.pmCache;
  $('pmResumePane').style.display = 'block';
  $('pmPane1').style.display = 'none';
  $('pmPane2').style.display = 'none';
  $('pmPane3').style.display = 'none';
  $('pmFooter').style.display = 'none';
  $('pmSteps').style.display = 'none';
  $('pmNoKey').style.display = 'none';
  // Fill resume info
  const ts = c.ts ? new Date(c.ts).toLocaleString('bn-BD') : '—';
  $('pmResumeInfo').innerHTML =
    '<div style="display:grid;grid-template-columns:auto 1fr;gap:5px 12px;font-size:12px">'
    +'<span style="color:var(--text3)">Workspace</span><b>'+esc(c.workspaceName||'—')+'</b>'
    +'<span style="color:var(--text3)">Collection</span><b>'+esc(c.colName||'—')+'</b>'
    +'<span style="color:var(--text3)">Environment</span><b>'+esc(c.envName||'None')+'</b>'
    +'<span style="color:var(--text3)">Requests</span><b>'+(c.requests||[]).length+' টি</b>'
    +'<span style="color:var(--text3)">Last sync</span><b>'+ts+'</b>'
    +'</div>';
  openModal('postmanModal');
}

$('postmanImportBtn')?.addEventListener('click', openPostmanModal);

// ── Quick Sync button (one-click re-sync without opening modal) ──
$('lpQuickSyncBtn')?.addEventListener('click', async function() {
  const c = S.pmCache;
  if(!c?.collectionId) { toast('Postman cache নেই — আগে Import করো','w'); return; }
  const btn = $('lpQuickSyncBtn');
  const origHTML = btn.innerHTML;
  btn.innerHTML = '<i data-lucide="loader" style="width:13px;height:13px;animation:spin 1s linear infinite"></i>';
  btn.disabled = true; ui();
  try {
    // 1. Fetch fresh collection
    const r = await pmFetch('/collections/' + c.collectionId);
    if(!r.ok) { toast('Sync failed: '+r.error,'e'); return; }
    const newReqs=[];
    flattenPostmanItems(r.data?.collection?.item||[], newReqs, '');
    PM.requests = newReqs;
    S.pmCache.requests = newReqs;
    S.pmCache.ts = Date.now();
    // 2. Re-fetch env vars if set
    if(c.envId){
      const er = await pmFetch('/environments/'+c.envId);
      if(er.ok){
        const vals=er.data?.environment?.values||[];
        const nm={};
        vals.forEach(v=>{if(v.key)nm[v.key]=v.value||'';});
        PM.envVarMap=nm; S.pmCache.envVarMap=nm;
        vals.forEach(v=>{
          if(!v.key) return;
          const ex=S.envVars.find(e=>e.k===v.key);
          const cv=cleanStr(v.value||'');
          if(ex) ex.v=cv; else S.envVars.push({k:v.key,v:cv});
        });
        renderEnvVars();
      }
    }
    persist();
    // 3. Smart async merge
    const {added, updated} = await pmImportAllRequests(newReqs, {silent:true});
    renderApiTree();
    toast(`✓ Synced — +${added} নতুন, ${updated} updated`);
  } catch(e) {
    toast('Sync error: '+e.message,'e');
  } finally {
    btn.innerHTML = origHTML; btn.disabled = false; ui();
  }
});

window.pmGoStep = function(n) {
  PM.step = n;
  if (n === 3) setTimeout(wirePmSearch, 50);
  $('pmPane1').style.display = n === 1 ? 'block' : 'none';
  $('pmPane2').style.display = n === 2 ? 'block' : 'none';
  $('pmPane3').style.display = n === 3 ? 'flex' : 'none';
  $('pmFooter').style.display = n === 3 ? 'flex' : 'none';
  document.querySelectorAll('.pm-step').forEach(s => {
    const active = +s.dataset.s === n;
    s.style.borderBottomColor = active ? '#ff6c37' : 'transparent';
    s.style.color = active ? '#ff6c37' : 'var(--text3)';
  });
  ui();
};

// ── Resume pane button handlers ───────────────────────────
document.addEventListener('click', async function(ev) {
  // Re-sync same collection
  if (ev.target.closest('#pmResumeRefreshCol')) {
    const c = S.pmCache; if(!c?.collectionId) return;
    const btn = $('pmResumeRefreshCol');
    btn.innerHTML = '<i data-lucide="loader" style="width:13px;height:13px;animation:spin 1s linear infinite"></i> Syncing...';
    btn.disabled = true;
    // Re-fetch collection requests
    const r = await pmFetch('/collections/' + c.collectionId);
    if (!r.ok) { toast('Error: '+r.error,'e'); btn.innerHTML='<i data-lucide="refresh-cw" style="width:13px;height:13px"></i> Same collection re-sync করো'; btn.disabled=false; return; }
    const newRequests = [];
    flattenPostmanItems(r.data?.collection?.item||[], newRequests, '');
    PM.requests = newRequests;
    S.pmCache.requests = newRequests;
    S.pmCache.ts = Date.now();
    // Also re-fetch env if set
    if (c.envId) {
      const er = await pmFetch('/environments/' + c.envId);
      if (er.ok) {
        const vals = er.data?.environment?.values||[];
        const newMap = {};
        vals.forEach(v=>{ if(v.key) newMap[v.key]=v.value||''; });
        PM.envVarMap = newMap; S.pmCache.envVarMap = newMap;
        vals.forEach(v=>{
          if(!v.key) return;
          const ex=S.envVars.find(e=>e.k===v.key);
          const cv=cleanStr(v.value||'');
          if(ex) ex.v=cv; else S.envVars.push({k:v.key,v:cv});
        });
        renderEnvVars();
      }
    }
    persist();
    closeModal('postmanModal');
    btn.innerHTML='<i data-lucide="refresh-cw" style="width:13px;height:13px"></i> Same collection re-sync করো'; btn.disabled=false;
    const {added, updated} = await pmImportAllRequests(newRequests);
    // Show quick-sync button now that we have a cache
    const qsBtn=$('lpQuickSyncBtn'); if(qsBtn) qsBtn.style.display='';
    toast(`Re-synced! +${added} new, ${updated} updated`);
  }

  // Change collection → go to full flow
  if (ev.target.closest('#pmResumeChangeCol')) {
    $('pmResumePane').style.display='none';
    $('pmSteps').style.display='flex';
    $('pmPane1').style.display='block';
    $('pmPane2').style.display='none';
    $('pmPane3').style.display='none';
    $('pmFooter').style.display='none';
    pmLoadWorkspaces();
  }

  // Change env only
  if (ev.target.closest('#pmResumeChangeEnv')) {
    const c = S.pmCache; if(!c) return;
    const btn = $('pmResumeChangeEnv');
    btn.innerHTML='<i data-lucide="loader" style="width:13px;height:13px;animation:spin 1s linear infinite"></i> Loading...';
    btn.disabled=true;
    PM.workspaceId = c.workspaceId;
    await pmFetchEnvironments();
    // Show env selector inline
    const envSel = $('pmEnvSel');
    if(envSel && c.envId) envSel.value = c.envId;
    $('pmEnvRow').style.display='flex';
    // Move env row into resume pane temporarily
    const rp = $('pmResumePane');
    const envRow = $('pmEnvRow');
    if(rp && envRow) {
      rp.appendChild(envRow);
      envRow.style.display='flex';
    }
    btn.innerHTML='<i data-lucide="settings-2" style="width:13px;height:13px"></i> Environment variables update করো'; btn.disabled=false;
  }
});

// Step 1: Load Workspaces
async function pmFetchEnvironments() {
  const wsParam = PM.workspaceId ? '?workspace=' + PM.workspaceId : '';
  const r = await pmFetch('/environments' + wsParam);
  PM.envs = r.ok ? (r.data?.environments || []) : [];
  const sel = $('pmEnvSel');
  if (!sel) return;
  sel.innerHTML = '<option value="">— None —</option>';
  PM.envs.forEach(e => {
    const opt = document.createElement('option');
    opt.value = e.uid || e.id; opt.textContent = e.name;
    sel.appendChild(opt);
  });
  if (PM.envs.length) $('pmEnvRow').style.display = 'flex';
}

async function pmLoadWorkspaces() {
  const el = $('pmWorkspaceList');
  el.innerHTML = '<div class="pm-loader"><i data-lucide="loader" style="width:18px;height:18px;animation:spin 1s linear infinite;display:block;margin:0 auto 8px"></i>Loading workspaces...</div>'; ui();
  const r = await pmFetch('/workspaces');
  if (!r.ok) {
    el.innerHTML = '<div class="pm-loader" style="color:var(--red)">✗ ' + esc(r.error) + '</div>'; ui(); return;
  }
  const workspaces = r.data?.workspaces || [];
  if (!workspaces.length) {
    el.innerHTML = '<div class="pm-loader">No workspaces found</div>'; ui(); return;
  }
  el.innerHTML = '';
  workspaces.forEach(ws => {
    const typeColors = { personal: '#6366f1', team: '#10b981', private: '#f59e0b', public: '#3b82f6' };
    const col = typeColors[ws.type] || '#94a3b8';
    const d = document.createElement('div'); d.className = 'pm-item';
    d.innerHTML = `
      <div class="pm-item-icon" style="background:color-mix(in srgb,${col} 15%,transparent)">
        <i data-lucide="${ws.type === 'team' ? 'users' : 'folder'}" style="width:16px;height:16px;color:${col}"></i>
      </div>
      <div style="flex:1;min-width:0">
        <div class="pm-item-title">${esc(ws.name)}</div>
        <div class="pm-item-meta">${ws.type || 'personal'}</div>
      </div>
      <i data-lucide="chevron-right" style="width:14px;height:14px;color:var(--text3)"></i>`;
    d.addEventListener('click', () => {
      PM.workspaceId = ws.id; PM.workspaceName = ws.name;
      pmGoStep(2); pmLoadCollections(ws.id);
    });
    el.appendChild(d);
  });
  ui();
}

// Step 2: Load Collections
async function pmLoadCollections(wsId) {
  $('pmSelWorkspaceName').textContent = PM.workspaceName;
  const el = $('pmCollectionList');
  el.innerHTML = '<div class="pm-loader"><i data-lucide="loader" style="width:18px;height:18px;animation:spin 1s linear infinite;display:block;margin:0 auto 8px"></i>Loading collections...</div>'; ui();
  const r = await pmFetch('/collections?workspace=' + wsId);
  if (!r.ok) {
    el.innerHTML = '<div class="pm-loader" style="color:var(--red)">✗ ' + esc(r.error) + '</div>'; ui(); return;
  }
  const cols = r.data?.collections || [];
  if (!cols.length) {
    el.innerHTML = '<div class="pm-loader">এই workspace-এ কোনো collection নেই</div>'; ui(); return;
  }
  el.innerHTML = '';
  cols.forEach(col => {
    const d = document.createElement('div'); d.className = 'pm-item';
    d.innerHTML = `
      <div class="pm-item-icon" style="background:color-mix(in srgb,#ff6c37 12%,transparent)">
        <i data-lucide="layers" style="width:16px;height:16px;color:#ff6c37"></i>
      </div>
      <div style="flex:1;min-width:0">
        <div class="pm-item-title">${esc(col.name)}</div>
        <div class="pm-item-meta">uid: ${esc(col.uid || col.id || '')}</div>
      </div>
      <i data-lucide="chevron-right" style="width:14px;height:14px;color:var(--text3)"></i>`;
    d.addEventListener('click', () => {
      PM.collectionId = col.uid || col.id; PM.colName = col.name;
      pmGoStep(3); pmLoadRequests(PM.collectionId);
    });
    el.appendChild(d);
  });
  ui();
}

// Step 3: Load Requests from Collection
async function pmLoadRequests(colId) {
  $('pmSelColName').textContent = PM.colName;
  const el = $('pmRequestList');
  el.innerHTML = '<div class="pm-loader"><i data-lucide="loader" style="width:18px;height:18px;animation:spin 1s linear infinite;display:block;margin:0 auto 8px"></i>Loading requests...</div>'; ui();
  const r = await pmFetch('/collections/' + colId);
  if (!r.ok) {
    el.innerHTML = '<div class="pm-loader" style="color:var(--red)">✗ ' + esc(r.error) + '</div>'; ui(); return;
  }
  PM.requests = [];
  flattenPostmanItems(r.data?.collection?.item || [], PM.requests, '');
  if (!PM.requests.length) {
    el.innerHTML = '<div class="pm-loader">No requests found</div>'; ui(); return;
  }
  PM.requests.forEach(req => req._selected = false); // default: all collapsed/unselected
  if ($('pmSearch')) $('pmSearch').value = '';
  renderPmRequests(); ui();
  // fetch environments in background
  pmFetchEnvironments();
}

// Flatten nested Postman items (folders → requests)
function flattenPostmanItems(items, out, folderPath) {
  items.forEach(item => {
    if (item.item) {
      // It's a folder
      flattenPostmanItems(item.item, out, folderPath ? folderPath + ' / ' + item.name : item.name);
    } else if (item.request) {
      out.push({ ...item, _folder: folderPath, _selected: true });
    }
  });
}

function renderPmRequests(filter) {
  const el = $('pmRequestList'); el.innerHTML = '';
  const q = (filter || ($('pmSearch')?.value || '')).toLowerCase().trim();
  const mColors = { GET:'#10b981', POST:'#3b82f6', PUT:'#f59e0b', PATCH:'#a855f7', DELETE:'#ef4444' };

  // group by folder
  const groups = {}; // folderName -> [{req,idx}]
  PM.requests.forEach((req, i) => {
    const folder = req._folder || '';
    const url = pmGetUrl(req.request?.url);
    const matchStr = (req.name + ' ' + url).toLowerCase();
    if (q && !matchStr.includes(q)) return;
    if (!groups[folder]) groups[folder] = [];
    groups[folder].push({ req, i });
  });

  const folderNames = Object.keys(groups);
  if (!folderNames.length) {
    el.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text3);font-size:12px">No requests found</div>';
    updatePmSummary(); ui(); return;
  }

  folderNames.forEach(folder => {
    const items = groups[folder];
    if (folder) {
      // Folder header (collapsible)
      const folderSel = items.every(({req}) => req._selected);
      const folderId = 'pmf_' + folder.replace(/[^\w]/g,'_');
      const isOpen = q || PM._openFolders?.[folder];
      const fd = document.createElement('div');
      fd.style.cssText = 'margin-bottom:2px';
      fd.innerHTML = `<div class="pm-folder-hd" data-fid="${esc(folder)}" style="display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--bg3);border:1px solid var(--border);border-radius:7px;cursor:pointer;user-select:none;margin-bottom:2px">
        <input type="checkbox" class="tcb" data-fall="${esc(folder)}" ${folderSel?' checked':''} style="flex-shrink:0" onclick="event.stopPropagation()">
        <i data-lucide="folder" style="width:12px;height:12px;color:#f59e0b;flex-shrink:0"></i>
        <span style="font-size:11px;font-weight:700;color:var(--text2);flex:1">${esc(folder)}</span>
        <span style="font-size:9px;font-family:var(--mono);color:var(--text3)">${items.length} req</span>
        <i data-lucide="${isOpen?'chevron-down':'chevron-right'}" style="width:12px;height:12px;color:var(--text3)"></i>
      </div>
      <div id="${folderId}" style="display:${isOpen?'flex':'none'};flex-direction:column;gap:2px;margin-left:16px;margin-bottom:4px"></div>`;
      el.appendChild(fd);
      const fBody = fd.querySelector('#'+folderId);
      items.forEach(({req, i}) => fBody.appendChild(makeReqRow(req, i, mColors)));
      // folder toggle
      fd.querySelector('.pm-folder-hd').addEventListener('click', function(ev) {
        if (ev.target.classList.contains('tcb')) return;
        const fid = this.dataset.fid;
        if (!PM._openFolders) PM._openFolders = {};
        PM._openFolders[fid] = !PM._openFolders[fid];
        renderPmRequests();
      });
      fd.querySelector('[data-fall]').addEventListener('change', function(ev) {
        ev.stopPropagation();
        items.forEach(({req}) => req._selected = this.checked);
        updatePmSummary();
        renderPmRequests();
      });
    } else {
      // Root-level requests (no folder)
      items.forEach(({req, i}) => el.appendChild(makeReqRow(req, i, mColors)));
    }
  });
  updatePmSummary(); ui();
}

function makeReqRow(req, i, mColors) {
  const method = (req.request?.method || 'GET').toUpperCase();
  const url = pmGetUrl(req.request?.url);
  const col = mColors[method] || '#94a3b8';
  const d = document.createElement('div');
  d.style.cssText = 'display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg2);margin-bottom:2px';
  d.innerHTML = `<input type="checkbox" class="tcb" data-ri="${i}" ${req._selected?'checked':''} style="flex-shrink:0">
    <span style="background:color-mix(in srgb,${col} 15%,transparent);color:${col};border-radius:4px;padding:1px 7px;font-family:var(--mono);font-size:10px;font-weight:800;min-width:52px;text-align:center;flex-shrink:0">${method}</span>
    <div style="flex:1;min-width:0">
      <div style="font-family:var(--mono);font-size:11px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(url)}">${esc(pmStripBase(url))}</div>
      <div style="font-size:10px;color:var(--text3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(req.name)}</div>
    </div>`;
  d.querySelector('[data-ri]').addEventListener('change', e => {
    PM.requests[+e.target.dataset.ri]._selected = e.target.checked;
    updatePmSummary();
  });
  return d;
}

function pmStripBase(url) {
  if (!url) return '';
  // resolve {{baseUrl}} from PM.envVarMap
  let u = url.replace(/\{\{(\w+)\}\}/g, (m, k) => PM.envVarMap[k] || m);
  const base = ($('bUrl')?.value || '').trim();
  if (base && u.startsWith(base)) return u.slice(base.length) || '/';
  try { return new URL(u).pathname; } catch { return u; }
}

function pmGetUrl(urlObj) {
  if (!urlObj) return '';
  if (typeof urlObj === 'string') return urlObj;
  return urlObj.raw || (urlObj.protocol ? urlObj.protocol + '://' + (urlObj.host||[]).join('.') + '/' + (urlObj.path||[]).join('/') : '');
}

function updatePmSummary() {
  const sel = PM.requests.filter(r => r._selected).length;
  $('pmImportSummary').textContent = sel + ' / ' + PM.requests.length + ' requests selected';
}

// Search listener wired after modal opens
function wirePmSearch() {
  const s = $('pmSearch'); if (!s || s._wired) return; s._wired = true;
  s.addEventListener('input', () => renderPmRequests());
}

window.pmSelectAllRequests = function(v) {
  // only affect currently visible (filtered) requests
  const q = ($('pmSearch')?.value || '').toLowerCase().trim();
  PM.requests.forEach(req => {
    const url = pmGetUrl(req.request?.url);
    const matchStr = (req.name + ' ' + url).toLowerCase();
    if (!q || matchStr.includes(q)) req._selected = v;
  });
  renderPmRequests();
};

// Import environment variables from Postman
document.addEventListener('click', async function(ev) {
  if (!ev.target.closest || !ev.target.closest('#pmImportEnvBtn') && ev.target.id !== 'pmImportEnvBtn') return;
  const envId = $('pmEnvSel')?.value; if (!envId) { toast('Environment select করো', 'w'); return; }
  const btn = $('pmImportEnvBtn'); btn.textContent = 'Importing...'; btn.disabled = true;
  const r = await pmFetch('/environments/' + envId);
  btn.textContent = 'Import Vars'; btn.disabled = false;
  if (!r.ok) { toast('Error: ' + r.error, 'e'); return; }
  const vals = r.data?.environment?.values || [];
  // Build PM.envVarMap for URL stripping
  PM.envVarMap = {};
  vals.forEach(v => { if (v.key) PM.envVarMap[v.key] = v.value || ''; });
  // Save selected env info for cache
  const selEnv = PM.envs.find(e => (e.uid||e.id) === envId);
  PM.selectedEnvId   = envId;
  PM.selectedEnvName = selEnv?.name || envId;
  // Set base URL from {{baseUrl}} env var
  if (PM.envVarMap.baseUrl) {
    if ($('bUrl') && !$('bUrl').value.trim()) $('bUrl').value = PM.envVarMap.baseUrl;
  }
  // Merge into S.envVars (update existing, add new)
  let added = 0;
  vals.forEach(v => {
    if (!v.key) return;
    const exists = S.envVars.find(e => e.k === v.key);
    const cv = cleanStr(v.value || '');
    if (exists) { exists.v = cv; }
    else { S.envVars.push({ k: v.key, v: cv }); added++; }
  });
  renderEnvVars(); persist();
  renderPmRequests(); // re-render to resolve {{baseUrl}} in URLs
  toast(vals.length + ' vars imported (' + added + ' new)!');
});

// Import selected requests
$('pmImportBtn')?.addEventListener('click', () => {
  const selected = PM.requests.filter(r => r._selected);
  if (!selected.length) { toast('কোনো request select করোনি', 'w'); return; }
  const mColors = {};
  const baseUrl = $('bUrl')?.value?.trim() || '';

  selected.forEach(req => {
    const method = (req.request?.method || 'GET').toUpperCase();
    let url = pmGetUrl(req.request?.url);
    // Build a resolve map: PM.envVarMap + bUrl fallback for baseUrl
    const resolveMap = { ...PM.envVarMap };
    const bUrlVal = ($('bUrl')?.value || '').trim();
    if (!resolveMap.baseUrl && bUrlVal) resolveMap.baseUrl = bUrlVal;
    // Resolve {{variables}} using combined resolve map
    let resolvedUrl = url.replace(/\{\{(\w+)\}\}/g, (m, k) => resolveMap[k] !== undefined ? resolveMap[k] : ('{{'+k+'}}'));
    // Remove base URL from path
    let apiPath = resolvedUrl;
    const baseUrl2 = bUrlVal || resolveMap.baseUrl || '';
    if (baseUrl2 && resolvedUrl.startsWith(baseUrl2)) apiPath = resolvedUrl.slice(baseUrl2.length) || '/';
    else if (resolvedUrl.includes('://')) {
      try { const u = new URL(resolvedUrl); apiPath = u.pathname + (u.search||''); } catch {}
    }
    // Re-add {{variable}} placeholders for path variables (fixed regex)
    apiPath = apiPath.replace(/\{\{(\w+)\}\}/g, ':$1');

    const api = newApi();
    api.method  = method;
    api.path    = apiPath || url;
    api.desc    = req.name || '';
    // Store Postman doc (description field)
    const rawDoc = req.request?.description;
    api.doc = typeof rawDoc === 'string' ? rawDoc.trim() : (rawDoc?.content||'').trim();
    // Store Postman folder path for tree grouping
    api.folder  = req._folder || '';
    // Auto-detect auth/login APIs by folder name
    const folderLower = (req._folder||'').toLowerCase();
    const nameLower   = (req.name||'').toLowerCase();
    if(/auth|login|logout|register|signup|token|refresh/.test(folderLower+' '+nameLower)){
      api.isAuth = true;
    }

    // Headers (exclude Authorization — handled by Auth tab)
    const hdrs = (req.request?.header || []).filter(h => !h.disabled && h.key && h.key.toLowerCase() !== 'authorization');
    api.headers = hdrs.map(h => ({ k: h.key, v: h.value || '' }));

    // Query params (with enabled state)
    const urlObj2 = req.request?.url;
    if (urlObj2?.query?.length) {
      api.params = urlObj2.query.map(p => ({ k: p.key||'', v: p.value||'', en: !p.disabled }));
    }
    // Pre-fill URL path params from urlObj.variable
    if (urlObj2?.variable?.length) {
      urlObj2.variable.forEach(v => {
        if (v.key && !S.envVars.find(e => e.k === v.key)) {
          // suggest adding as env var but don't auto-add
        }
      });
    }

    // Body
    const body = req.request?.body;
    if (body) {
      if (body.mode === 'raw' && body.raw) {
        api.bodyMode = 'raw';
        const lang = body.options?.raw?.language || 'json';
        api.bodyRawLang = lang;
        try { api.bodyRaw = JSON.stringify(JSON.parse(body.raw), null, 2); } catch { api.bodyRaw = body.raw; }
      } else if (body.mode === 'urlencoded' && body.urlencoded) {
        api.bodyMode = 'urlencoded';
        api.bodyUrlEncoded = body.urlencoded.filter(p=>!p.disabled).map(p=>({k:p.key||'',v:p.value||'',en:true}));
      } else if (body.mode === 'formdata' && body.formdata) {
        api.bodyMode = 'form-data';
        api.bodyFormData = body.formdata.filter(p=>!p.disabled&&p.type!=='file').map(p=>({k:p.key||'',v:p.value||'',en:true}));
      } else if (body.mode === 'graphql') {
        api.bodyMode = 'graphql';
        api.bodyGraphQL = body.graphql?.query || '';
        api.bodyGraphQLVars = body.graphql?.variables ? JSON.stringify(body.graphql.variables, null, 2) : '';
      }
    }

    // Auth
    const auth = req.request?.auth;
    if (auth?.type === 'bearer') {
      api.authType = 'bearer';
      api.authBearer = auth.bearer?.find(b=>b.key==='token')?.value || '{{token}}';
    } else if (auth?.type === 'basic') {
      api.authType = 'basic';
      api.authBasicUser = auth.basic?.find(b=>b.key==='username')?.value || '';
      api.authBasicPass = auth.basic?.find(b=>b.key==='password')?.value || '';
    } else if (auth?.type === 'apikey') {
      api.authType = 'apikey';
      api.authApiKeyName = auth.apikey?.find(b=>b.key==='key')?.value || 'X-Api-Key';
      api.authApiKeyVal  = auth.apikey?.find(b=>b.key==='value')?.value || '';
      api.authApiKeyIn   = auth.apikey?.find(b=>b.key==='in')?.value || 'header';
    } else {
      const authHdr = (req.request?.header||[]).find(h=>h.key.toLowerCase()==='authorization'&&!h.disabled);
      if(authHdr?.value?.startsWith('Bearer ')){
        api.authType='bearer'; api.authBearer=authHdr.value.replace('Bearer ','');
      } else { api.authType='none'; }
    }

    S.apis.push(api);
    // Do NOT add to activeApis — user picks from left panel
  });

  // ── Save PM cache so next open shows Resume panel ──────
  S.pmCache = {
    workspaceId:   PM.workspaceId,
    workspaceName: PM.workspaceName,
    collectionId:  PM.collectionId,
    colName:       PM.colName,
    envId:         PM.selectedEnvId || null,
    envName:       PM.selectedEnvName || null,
    requests:      PM.requests,
    envVarMap:     PM.envVarMap,
    ts:            Date.now(),
  };

  renderApis(); renderAuthApis(); updCnt(); persist();
  closeModal('postmanModal');
  // Show quick-sync button
  const _qsBtn=$('lpQuickSyncBtn'); if(_qsBtn) _qsBtn.style.display='';
  // Auto-switch to API list in left panel
  document.querySelectorAll('.lpanel-tab').forEach(x=>x.classList.remove('on'));
  document.querySelector('.lpanel-tab[data-lp="apilist"]')?.classList.add('on');
  document.querySelectorAll('.lpanel-content').forEach(x=>x.classList.remove('on'));
  $('lp-apilist')?.classList.add('on');
  renderApiTree();
  switchTab('apis');
  toast(selected.length + ' requests imported from Postman!');
});

// ── pmBuildApi: convert a Postman request → api object ──────
function pmBuildApi(req, resolveMap, bUrlVal, existing) {
  const method = (req.request?.method || 'GET').toUpperCase();
  let url = pmGetUrl(req.request?.url);
  let resolvedUrl = url.replace(/\{\{(\w+)\}\}/g, (m, k) => resolveMap[k] !== undefined ? resolveMap[k] : ('{{'+k+'}}'));
  let apiPath = resolvedUrl;
  const base = bUrlVal || resolveMap.baseUrl || '';
  if (base && resolvedUrl.startsWith(base)) apiPath = resolvedUrl.slice(base.length) || '/';
  else if (resolvedUrl.includes('://')) { try { const u=new URL(resolvedUrl); apiPath=u.pathname+(u.search||''); } catch {} }
  apiPath = apiPath.replace(/\{\{(\w+)\}\}/g, ':$1');

  const api = existing || newApi();
  api.method = method;
  api.path   = apiPath || url;
  api.desc   = req.name || '';
  api.folder = req._folder || '';
  const rawDoc = req.request?.description;
  api.doc = typeof rawDoc === 'string' ? rawDoc.trim() : (rawDoc?.content||'').trim();

  if (!existing) {
    const fl=(req._folder||'').toLowerCase(), nl=(req.name||'').toLowerCase();
    if(/auth|login|logout|register|signup|token|refresh/.test(fl+' '+nl)) api.isAuth=true;
  }
  const hdrs=(req.request?.header||[]).filter(h=>!h.disabled&&h.key&&h.key.toLowerCase()!=='authorization');
  api.headers=hdrs.map(h=>({k:h.key,v:h.value||''}));
  if(req.request?.url?.query?.length) api.params=req.request.url.query.map(p=>({k:p.key||'',v:p.value||'',en:!p.disabled}));
  const body=req.request?.body;
  if(body){
    if(body.mode==='raw'&&body.raw){api.bodyMode='raw';api.bodyRawLang=body.options?.raw?.language||'json';try{api.bodyRaw=JSON.stringify(JSON.parse(body.raw),null,2);}catch{api.bodyRaw=body.raw;}}
    else if(body.mode==='urlencoded'){api.bodyMode='urlencoded';api.bodyUrlEncoded=(body.urlencoded||[]).filter(p=>!p.disabled).map(p=>({k:p.key||'',v:p.value||'',en:true}));}
    else if(body.mode==='formdata'){api.bodyMode='form-data';api.bodyFormData=(body.formdata||[]).filter(p=>!p.disabled&&p.type!=='file').map(p=>({k:p.key||'',v:p.value||'',en:true}));}
    else if(body.mode==='graphql'){api.bodyMode='graphql';api.bodyGraphQL=body.graphql?.query||'';api.bodyGraphQLVars=body.graphql?.variables?JSON.stringify(body.graphql.variables,null,2):'';}
  }
  const auth=req.request?.auth;
  if(auth?.type==='bearer'){api.authType='bearer';api.authBearer=auth.bearer?.find(b=>b.key==='token')?.value||'{{token}}';}
  else if(auth?.type==='basic'){api.authType='basic';api.authBasicUser=auth.basic?.find(b=>b.key==='username')?.value||'';api.authBasicPass=auth.basic?.find(b=>b.key==='password')?.value||'';}
  else if(auth?.type==='apikey'){api.authType='apikey';api.authApiKeyName=auth.apikey?.find(b=>b.key==='key')?.value||'X-Api-Key';api.authApiKeyVal=auth.apikey?.find(b=>b.key==='value')?.value||'';api.authApiKeyIn=auth.apikey?.find(b=>b.key==='in')?.value||'header';}
  else{const ah=(req.request?.header||[]).find(h=>h.key.toLowerCase()==='authorization'&&!h.disabled);if(ah?.value?.startsWith('Bearer ')){api.authType='bearer';api.authBearer=ah.value.replace('Bearer ','');}else api.authType='none';}
  return { api, isNew: !existing, path: apiPath||url };
}

// ── pmImportAllRequests: async chunked, smart merge ───────
async function pmImportAllRequests(requests, opts={}) {
  if(!requests || !requests.length) return { added:0, updated:0 };
  const bUrlVal = ($('bUrl')?.value || '').trim();
  const resolveMap = { ...PM.envVarMap };
  if (!resolveMap.baseUrl && bUrlVal) resolveMap.baseUrl = bUrlVal;

  const CHUNK = 30; // process N requests per frame to avoid blocking UI
  let added=0, updated=0;

  for(let i=0; i<requests.length; i+=CHUNK){
    const chunk = requests.slice(i, i+CHUNK);
    chunk.forEach(req => {
      // Smart match: by postman name+folder (most stable) OR path+method fallback
      const name = req.name||'';
      const folder = req._folder||'';
      const existing = S.apis.find(a =>
        (a.desc===name && a.folder===folder) ||
        (() => {
          // path+method fallback — compute quickly
          const m=(req.request?.method||'GET').toUpperCase();
          let u=pmGetUrl(req.request?.url);
          let ru=u.replace(/\{\{(\w+)\}\}/g,(x,k)=>resolveMap[k]!==undefined?resolveMap[k]:('{{'+k+'}}'));
          let ap=ru; const base=bUrlVal||resolveMap.baseUrl||'';
          if(base&&ru.startsWith(base)) ap=ru.slice(base.length)||'/';
          else if(ru.includes('://')) try{const pu=new URL(ru);ap=pu.pathname+(pu.search||'');}catch{}
          ap=ap.replace(/\{\{(\w+)\}\}/g,':$1');
          return a.path===ap && a.method===m;
        })()
      );
      const { api, isNew } = pmBuildApi(req, resolveMap, bUrlVal, existing||null);
      if(isNew){ S.apis.push(api); added++; }
      else updated++;
    });
    // Yield to browser between chunks — prevent UI hang
    if(i+CHUNK < requests.length) await new Promise(r=>setTimeout(r,0));
  }

  renderApis(); renderAuthApis(); updCnt(); persist();
  if(!opts.silent){
    document.querySelectorAll('.lpanel-tab').forEach(x=>x.classList.remove('on'));
    document.querySelector('.lpanel-tab[data-lp="apilist"]')?.classList.add('on');
    document.querySelectorAll('.lpanel-content').forEach(x=>x.classList.remove('on'));
    $('lp-apilist')?.classList.add('on');
    renderApiTree(); switchTab('apis');
  }
  return { added, updated };
}

// ════════════════════════════════════════════════════════════
//  GITHUB INTEGRATION
// ════════════════════════════════════════════════════════════

function getGhToken() {
  try { return localStorage.getItem('cb4_gh_token') || ''; } catch { return ''; }
}
function setGhToken(k) {
  try { localStorage.setItem('cb4_gh_token', k); } catch {}
}

function ghRestoreToken() {
  const el = $('ghToken'); if (!el) return;
  el.value = getGhToken() ? '••••••••••••••••' : '';
}

function ghSetDot(ok) {
  const dot = $('ghTokenDot'); if (!dot) return;
  dot.style.display   = ok === null ? 'none' : 'block';
  dot.style.background = ok ? 'var(--green)' : 'var(--red)';
  dot.title = ok ? 'GitHub connected' : 'Token invalid';
}

// Token save & test
$('saveGhToken')?.addEventListener('click', async () => {
  try {
    const inp = $('ghToken');
    const val = inp?.value?.trim();
    if (val && !val.startsWith('•')) setGhToken(val);
    inp.value = '••••••••••••••••';
    const token = getGhToken();
    if (!token) {
      ghSetDot(true);
      toast('Public repo mode (token ছাড়া)');
      return;
    }
    const btn = $('saveGhToken');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i data-lucide="loader" style="width:12px;height:12px;animation:spin 1s linear infinite"></i>';
    btn.disabled = true; ui();
    const r = await ghFetch('/user');
    btn.innerHTML = orig; btn.disabled = false; ui();
    if (r.ok) {
      ghSetDot(true);
      toast('✓ GitHub connected — ' + (r.data?.login || 'OK'));
    } else {
      ghSetDot(false);
      toast('✗ ' + (r.error || 'Invalid token'), 'e');
    }
  } catch(e) { toast('Error: ' + e.message, 'e'); }
});

// Core fetch helper — proxies through /api/github
async function ghFetch(endpoint) {
  const token = getGhToken();
  try {
    const res = await fetch('/api/github', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, endpoint }),
    });
    // HTML response guard — server not running বা endpoint নেই
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, error: 'Server থেকে JSON আসেনি — node index.js চালু আছে?' };
    }
    const d = await res.json();
    if (d.error)          return { ok: false, error: d.error };
    if (d.status === 401) return { ok: false, error: 'Token invalid (401) — Settings এ নতুন token দাও' };
    if (d.status === 403) {
      const msg = d.body?.message || '';
      if (msg.includes('Resource not accessible'))
        return { ok: false, error: 'Token এ "repo" scope নেই — github.com/settings/tokens এ repo scope যোগ করো' };
      return { ok: false, error: 'Access denied (403) — token এ repo scope আছে?' };
    }
    if (d.status === 404) {
      const msg = d.body?.message || '';
      if (!getGhToken())
        return { ok: false, error: 'Private repo/branch — token দাও (Settings > GitHub tab)' };
      return { ok: false, error: 'পাওয়া যায়নি (404) — repo/branch টা private? token এ repo scope আছে?' };
    }
    if (d.status >= 400)  return { ok: false, error: 'HTTP ' + d.status + (d.body?.message ? ': ' + d.body.message : '') };
    if (d.rateLimit?.remaining) {
      const ri = $('ghRateInfo'), rv = $('ghRate');
      if (ri && rv) {
        ri.style.display = '';
        rv.textContent = d.rateLimit.remaining + '/' + (d.rateLimit.limit || '60');
      }
    }
    return { ok: true, data: d.body, rateLimit: d.rateLimit };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// repo URL → { owner, repo } parse করো
function parseRepoInput(input) {
  input = (input || '').trim();
  const urlM = input.match(/github\.com\/([^/\s]+)\/([^/\s?#]+)/);
  if (urlM) return { owner: urlM[1], repo: urlM[2].replace(/\.git$/, '') };
  const shortM = input.match(/^([^/\s]+)\/([^/\s]+)$/);
  if (shortM) return { owner: shortM[1], repo: shortM[2].replace(/\.git$/, '') };
  return null;
}

// Repo load: meta → branches → tree
async function ghLoadRepo(owner, repo, forceBranch) {
  const ghTw = $('ghTw');
  try {
    ghTw.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text3);font-size:12px">'
      + '<i data-lucide="loader" style="width:20px;height:20px;animation:spin 1s linear infinite;display:block;margin:0 auto 10px"></i>'
      + 'Loading repo...</div>';
    $('ghStats').style.display = 'none';
    ui();

  // 1. Repo meta
  const repoR = await ghFetch(`/repos/${owner}/${repo}`);
  if (!repoR.ok) {
    ghTw.innerHTML = `<div style="padding:24px;text-align:center;color:var(--red);font-size:12px">${esc(repoR.error)}</div>`;
    return;
  }
  const defaultBranch = forceBranch || repoR.data.default_branch || 'main';

  // 2. Branches list
  const branchR = await ghFetch(`/repos/${owner}/${repo}/branches?per_page=100`);
  const branches = branchR.ok ? (branchR.data || []) : [{ name: defaultBranch }];
  const branchRow = $('ghBranchRow');
  const branchSel = $('ghBranchSel');
  if (branchRow && branchSel) {
    branchRow.style.display = 'flex';
    branchSel.innerHTML = branches.map(b =>
      `<option value="${esc(b.name)}" ${b.name === defaultBranch ? 'selected' : ''}>${esc(b.name)}</option>`
    ).join('') || `<option value="${esc(defaultBranch)}">${esc(defaultBranch)}</option>`;
  }

  // 3. File tree (recursive — one API call)
  const treeR = await ghFetch(
    `/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`
  );
  if (!treeR.ok) {
    ghTw.innerHTML = `<div style="padding:24px;text-align:center;color:var(--red);font-size:12px">${esc(treeR.error)}</div>`;
    return;
  }

  const files = (treeR.data.tree || []).filter(i => i.type === 'blob');
  const truncated = treeR.data.truncated;

  // Cache করো
  const existing = (S.ghRepos || []).find(r => r.owner === owner && r.repo === repo);
  const entry = {
    owner, repo,
    branch: defaultBranch,
    stars:  repoR.data.stargazers_count || 0,
    desc:   repoR.data.description || '',
    tree:   files,
    ts:     Date.now(),
  };
  if (!S.ghRepos) S.ghRepos = [];
  if (existing) Object.assign(existing, entry);
  else S.ghRepos.unshift(entry);
  if (S.ghRepos.length > 8) S.ghRepos.pop();
  persist();

  renderGhTree(owner, repo, files);
  renderGhRepoList();

  const ghF = $('ghF');
  if (ghF) ghF.textContent = files.length + (truncated ? '+' : '');
  $('ghStats').style.display = '';
  if (truncated) toast('ℹ️ Tree truncated (100K+ files) — সব files নাও দেখাতে পারে', 'w');
  else toast(`✓ ${owner}/${repo} — ${files.length} files loaded`);
  } catch(e) {
    if (ghTw) ghTw.innerHTML = `<div style="padding:24px;text-align:center;color:var(--red);font-size:12px">${esc(e.message)}</div>`;
    toast('Error: ' + e.message, 'e');
  }
}

// Branch switch listener
$('ghBranchSel')?.addEventListener('change', async (e) => {
  try {
    const cur = (S.ghRepos || [])[0]; if (!cur) return;
    const branch = e.target.value;
    const prefix = `gh:${cur.owner}/${cur.repo}/`;
    Object.keys(S.ghSel || {}).forEach(k => { if (k.startsWith(prefix)) delete S.ghSel[k]; });
    await ghLoadRepo(cur.owner, cur.repo, branch);
  } catch(err) { toast('Branch switch error: ' + err.message, 'e'); }
});

// Refresh button
$('ghRefreshBtn')?.addEventListener('click', async () => {
  try {
    const cur = (S.ghRepos || [])[0]; if (!cur) return;
    const branch = $('ghBranchSel')?.value || cur.branch;
    await ghLoadRepo(cur.owner, cur.repo, branch);
  } catch(err) { toast('Refresh error: ' + err.message, 'e'); }
});

// Load button
$('ghLoadBtn')?.addEventListener('click', async () => {
  try {
    const raw = $('ghRepoInput')?.value?.trim();
    if (!raw) { toast('Repo URL বা owner/repo দাও', 'w'); return; }
    const parsed = parseRepoInput(raw);
    if (!parsed) { toast('Format সঠিক নয় — e.g. facebook/react', 'e'); return; }
    $('ghRepoInput').value = `${parsed.owner}/${parsed.repo}`;
    await ghLoadRepo(parsed.owner, parsed.repo);
  } catch(err) { toast('Load error: ' + err.message, 'e'); }
});

$('ghRepoInput')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') $('ghLoadBtn')?.click();
});

// ── Folder open/close state ───────────────────────────────
const _ghFolderOpen = {};
let   _ghSearchQ    = '';

$('ghSrchInput')?.addEventListener('input', e => {
  _ghSearchQ = e.target.value.toLowerCase().trim();
  const cur = (S.ghRepos || [])[0];
  if (cur) renderGhTree(cur.owner, cur.repo, cur.tree);
});

// Render full tree
function renderGhTree(owner, repo, files) {
  const el = $('ghTw'); if (!el) return;
  const q      = _ghSearchQ;
  const prefix = `gh:${owner}/${repo}/`;

  const filtered = q ? files.filter(f => f.path.toLowerCase().includes(q)) : null;
  const show     = filtered || files;

  if (!show.length) {
    el.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text3);font-size:12px">No files found</div>';
    return;
  }

  // Build folder → files map
  const folders = {};
  show.forEach(f => {
    const parts = f.path.split('/');
    const dir   = parts.length > 1 ? parts.slice(0, -1).join('/') : '__root__';
    if (!folders[dir]) folders[dir] = [];
    folders[dir].push(f);
  });

  el.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'tree';

  if (q) {
    // Flat list when searching
    show.slice(0, 300).forEach(f => root.appendChild(makeGhRow(f, prefix, 0)));
  } else {
    renderGhFolder(folders, '__root__', root, prefix, 0, '');
  }

  el.appendChild(root);

  // Update selected count
  const ghS = $('ghS');
  if (ghS) ghS.textContent = Object.keys(S.ghSel || {}).length;
  ui();
}

function renderGhFolder(folders, dir, container, prefix, depth, dirPath) {
  // Files in this dir
  (folders[dir] || []).forEach(f => {
    container.appendChild(makeGhRow(f, prefix, depth));
  });
  // Sub-folders
  const subDirs = Object.keys(folders)
    .filter(k => {
      if (k === '__root__') return false;
      const parent = k.includes('/') ? k.split('/').slice(0, -1).join('/') : '__root__';
      return parent === dir || (dir === '__root__' && !k.includes('/'));
    })
    .sort();

  subDirs.forEach(sub => {
    const name  = sub.split('/').pop();
    const isOpen = !!_ghFolderOpen[sub];
    const total  = (folders[sub] || []).length;

    const wrap = document.createElement('div');
    const hd   = document.createElement('div');
    hd.className = 'tn';
    hd.style.paddingLeft = (depth * 12) + 'px';

    const chev = document.createElement('span');
    chev.className = 'tch' + (isOpen ? ' op' : '');
    chev.innerHTML = '<i data-lucide="chevron-right" style="width:12px;height:12px"></i>';

    const ic = document.createElement('span'); ic.className = 'ti';
    ic.innerHTML = '<i data-lucide="folder" style="width:14px;height:14px;color:var(--accent)"></i>';

    const nm = document.createElement('span'); nm.className = 'tnm d'; nm.textContent = name;
    const bg = document.createElement('span'); bg.className = 'tbg'; bg.textContent = total;

    hd.append(chev, ic, nm, bg);
    wrap.appendChild(hd);

    const children = document.createElement('div');
    children.className = 'tchildren';
    children.style.display = isOpen ? '' : 'none';
    renderGhFolder(folders, sub, children, prefix, depth + 1, sub);
    wrap.appendChild(children);

    hd.addEventListener('click', () => {
      const open = children.style.display !== 'none';
      children.style.display = open ? 'none' : '';
      chev.classList.toggle('op', !open);
      _ghFolderOpen[sub] = !open;
    });
    container.appendChild(wrap);
  });
}

function makeGhRow(f, prefix, depth) {
  const key      = prefix + f.path;
  const selected = !!(S.ghSel || {})[key];
  const name     = f.path.split('/').pop();

  const ow   = document.createElement('div');
  const item = document.createElement('div');
  item.className = 'tn';
  item.style.paddingLeft = (depth * 12) + 'px';

  const chev = document.createElement('span');
  chev.className = 'tch lf';
  chev.innerHTML = '<i data-lucide="chevron-right" style="width:12px;height:12px"></i>';

  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.className = 'tcb'; cb.checked = selected;
  cb.addEventListener('change', ev => {
    ev.stopPropagation();
    if (!S.ghSel) S.ghSel = {};
    ev.target.checked ? (S.ghSel[key] = true) : delete S.ghSel[key];
    const ghS = $('ghS');
    if (ghS) ghS.textContent = Object.keys(S.ghSel).length;
    const cnt = $('lpGhCnt');
    if (cnt) cnt.textContent = Object.keys(S.ghSel).length || '';
    persist();
  });

  const ic = document.createElement('span'); ic.className = 'ti';
  ic.innerHTML = ficon(name);

  const nm = document.createElement('span'); nm.className = 'tnm f'; nm.textContent = name;
  nm.title = f.path;

  const sz = document.createElement('span'); sz.className = 'tsz';
  if (f.size) sz.textContent = fmtSz(f.size);

  item.append(chev, cb, ic, nm, sz);

  // Click → preview
  item.addEventListener('click', ev => {
    if (ev.target === cb) return;
    const m = prefix.match(/^gh:([^/]+)\/([^/]+)\/$/);
    if (m) openGhPreview(m[1], m[2], f);
  });

  ow.appendChild(item);
  return ow;
}

// File preview — lazy fetch then show in existing modal
async function openGhPreview(owner, repo, f) {
  const key = `gh:${owner}/${repo}/${f.path}`;
  if (S.fileCache[key]) { showGhModal(f.path, S.fileCache[key]); return; }

  toast('Fetching file...');
  try {
    const r = await ghFetch(`/repos/${owner}/${repo}/contents/${f.path}`);
    if (!r.ok) { toast(r.error, 'e'); return; }

    let content = null;

    // Case 1: base64 content (≤1MB)
    if (r.data.content && r.data.encoding === 'base64') {
      content = atob(r.data.content.replace(/\s/g, ''));
    }
    // Case 2: large file — server proxy দিয়ে download_url fetch
    else if (r.data.download_url) {
      const rawR = await fetch('/api/github-raw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: getGhToken(), url: r.data.download_url }),
      });
      if (rawR.ok) {
        const rawD = await rawR.json().catch(() => ({}));
        if (rawD.content) content = rawD.content;
      }
    }
    // Case 3: git blob (private large)
    else if (r.data.sha) {
      const blobR = await ghFetch(`/repos/${owner}/${repo}/git/blobs/${r.data.sha}`);
      if (blobR.ok && blobR.data.content) {
        content = atob(blobR.data.content.replace(/\s/g, ''));
      }
    }

    if (!content) { toast('File content পাওয়া গেলো না', 'e'); return; }
    S.fileCache[key] = content;
    persist();
    showGhModal(f.path, content);
  } catch(e) {
    toast('Decode error: ' + e.message, 'e');
  }
}

function showGhModal(path, content) {
  const ext = path.split('.').pop() || 'txt';
  $('fpIcon').innerHTML = ficon(path);
  $('fpPath').textContent = '[GitHub] ' + path;
  $('fpExt').textContent  = ext;
  const lines = content.split('\n');
  $('fpMeta').innerHTML =
    `<span class="fp-stat">Lines: <b>${lines.length}</b></span>`
    + `<span class="fp-stat">Size: <b>${fmtSz(content.length)}</b></span>`
    + `<span class="fp-stat" style="color:var(--accent)">GitHub</span>`;
  const pre  = document.createElement('pre'); pre.className = 'fp-code';
  const code = document.createElement('code'); code.className = 'language-' + ext;
  code.textContent = content; pre.appendChild(code);
  $('fpBody').innerHTML = ''; $('fpBody').appendChild(pre);
  if (window.hljs) { try { hljs.highlightElement(code); } catch {} }

  // Override the Add/Remove button to use ghSel
  const addBtn = $('fpAdd');
  if (addBtn) {
    // Find the repo prefix for this path
    const ghEntry = (S.ghRepos || []).find(r =>
      (S.ghRepos || []).some(x => x.owner && x.repo)
    ) || (S.ghRepos || [])[0];
    if (ghEntry) {
      const key = `gh:${ghEntry.owner}/${ghEntry.repo}/${path}`;
      const inSel = !!(S.ghSel || {})[key];
      addBtn.innerHTML = inSel
        ? '<i data-lucide="check" style="width:13px;height:13px"></i> Added'
        : '<i data-lucide="check-square" style="width:13px;height:13px"></i> Add';
      addBtn.classList.toggle('added', inSel);
      // Replace onclick
      addBtn._ghKey = key;
      addBtn._ghOverride = true;
      ui();
    }
  }

  $('fpo').classList.add('v'); ui();
}

// Override fpAdd for GitHub files
$('fpAdd')?.addEventListener('click', function() {
  if (!this._ghOverride) return;
  const key = this._ghKey; if (!key) return;
  if (!S.ghSel) S.ghSel = {};
  if (S.ghSel[key]) {
    delete S.ghSel[key];
    delete S.fileCache[key];
    toast('Removed from context', 'w');
  } else {
    S.ghSel[key] = true;
    toast('GitHub file added to context');
  }
  const ghS = $('ghS');
  if (ghS) ghS.textContent = Object.keys(S.ghSel).length;
  const cnt = $('lpGhCnt');
  if (cnt) cnt.textContent = Object.keys(S.ghSel).length || '';
  this._ghOverride = false;
  this._ghKey = null;
  persist();
  // Re-render current repo tree
  const cur = (S.ghRepos || [])[0];
  if (cur) renderGhTree(cur.owner, cur.repo, cur.tree);
});

// Saved repos chips
function renderGhRepoList() {
  const el = $('ghRepoList'); if (!el) return;
  if (!(S.ghRepos || []).length) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = '';

  const title = document.createElement('div');
  title.style.cssText = 'font-size:9px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:5px';
  title.textContent = 'Recent repos';
  el.appendChild(title);

  const row = document.createElement('div');
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px';

  S.ghRepos.forEach((r, i) => {
    const selCount = Object.keys(S.ghSel || {}).filter(k => k.startsWith(`gh:${r.owner}/${r.repo}/`)).length;

    const chip = document.createElement('div');
    chip.className = 'sch';
    chip.style.cssText = 'border-radius:5px;font-size:10px;padding:3px 6px 3px 8px;gap:4px;cursor:default;align-items:center;display:flex';

    // Click area — repo name
    const nameSpan = document.createElement('span');
    nameSpan.style.cssText = 'cursor:pointer;display:flex;align-items:center;gap:4px';
    nameSpan.innerHTML = `<i data-lucide="github" style="width:10px;height:10px"></i>${esc(r.owner + '/' + r.repo)}`;
    if (selCount) {
      nameSpan.innerHTML += `<span style="background:var(--accent);color:#fff;border-radius:3px;padding:0 4px;font-size:9px">${selCount}</span>`;
    }
    nameSpan.addEventListener('click', () => {
      $('ghRepoInput').value = `${r.owner}/${r.repo}`;
      renderGhTree(r.owner, r.repo, r.tree);
      const branchSel = $('ghBranchSel');
      const branchRow = $('ghBranchRow');
      if (branchRow) branchRow.style.display = 'flex';
      if (branchSel) branchSel.value = r.branch || 'main';
      const ghF = $('ghF'); if (ghF) ghF.textContent = r.tree.length;
      $('ghStats').style.display = '';
    });

    // X button — repo remove করো
    const xBtn = document.createElement('button');
    xBtn.style.cssText = 'background:none;border:none;padding:0 0 0 2px;cursor:pointer;color:var(--text3);display:flex;align-items:center;line-height:1';
    xBtn.innerHTML = '<i data-lucide="x" style="width:10px;height:10px"></i>';
    xBtn.title = 'Remove repo';
    xBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      // Repo list থেকে সরাও
      S.ghRepos.splice(i, 1);
      // এই repo র selected files ও clear করো
      const prefix = `gh:${r.owner}/${r.repo}/`;
      Object.keys(S.ghSel || {}).forEach(k => { if (k.startsWith(prefix)) delete S.ghSel[k]; });
      // fileCache থেকেও সরাও
      Object.keys(S.fileCache || {}).forEach(k => { if (k.startsWith(prefix)) delete S.fileCache[k]; });
      persist();
      renderGhRepoList();
      // Tree clear করো যদি এই repo টা active ছিল
      const ghInput = $('ghRepoInput');
      if (ghInput?.value === `${r.owner}/${r.repo}`) {
        ghInput.value = '';
        const ghTw = $('ghTw');
        if (ghTw) ghTw.innerHTML = '<div style="padding:28px 16px;text-align:center;color:var(--text3);font-size:12px;line-height:1.8"><i data-lucide="github" style="width:28px;height:28px;display:block;margin:0 auto 10px;color:var(--border2)"></i>repo URL দাও এবং Load চাপো</div>';
        $('ghStats').style.display = 'none';
        $('ghBranchRow').style.display = 'none';
        ui();
      }
      // Badge update
      const cnt = $('lpGhCnt');
      if (cnt) cnt.textContent = Object.keys(S.ghSel || {}).length || '';
      const ghS = $('ghS');
      if (ghS) ghS.textContent = Object.keys(S.ghSel || {}).length;
      toast(`${r.owner}/${r.repo} removed`, 'w');
    });

    chip.appendChild(nameSpan);
    chip.appendChild(xBtn);
    row.appendChild(chip);
  });

  el.appendChild(row);
  ui();
}

// Init on load — restore any saved GitHub data
(function ghInit() {
  ghRestoreToken();
  if ((S.ghRepos || []).length) {
    renderGhRepoList();
    // Badge update
    const cnt = $('lpGhCnt');
    const total = Object.keys(S.ghSel || {}).length;
    if (cnt) cnt.textContent = total || '';
  }
})();

})(); // end IIFE
