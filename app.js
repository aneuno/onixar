(() => {
  "use strict";
  const STORAGE_KEY = "onixar.data.v1";
  const SYNC_KEY = "onixar.sync.key";
  const DAYS = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"];
  const SHORT_DAYS = ["D","L","M","M","J","V","S"];
  const $ = (id) => document.getElementById(id);
  const localDate = (date = new Date()) => {
    const y = date.getFullYear(), m = String(date.getMonth()+1).padStart(2,"0"), d = String(date.getDate()).padStart(2,"0");
    return y+"-"+m+"-"+d;
  };
  const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : "id-"+Date.now()+"-"+Math.random().toString(36).slice(2));
  const defaultData = () => ({
    version:1,
    tasks:[{id:"music-3h",name:"Musique — 3 heures",category:"Musique",days:[0,1,2,3,5]},{id:"room-clean-2026-12-19",name:"Ménage complet de la chambre",category:"Maison",days:[],dates:["2026-12-19"]}],
    done:{},
    focusStats:{},
    updatedAt:new Date().toISOString()
  });
  let data = loadData();
  function ensureOneOffTask(){
    if(!data.tasks.some(task=>task.id==="room-clean-2026-12-19")){
      data.tasks.push({id:"room-clean-2026-12-19",name:"Ménage complet de la chambre",category:"Maison",days:[],dates:["2026-12-19"]});
    }
  }
  ensureOneOffTask();
  localStorage.setItem(STORAGE_KEY,JSON.stringify(data));
  let activeView = "overview";
  let calendarYear = new Date().getFullYear();
  let historyYear = new Date().getFullYear();
  let selectedCategory = null;
  let selectedTaskId = "";
  let syncReady = false, syncTimer = null, isSyncing = false;
  let timerMode = "focus", timerSeconds = 25*60, timerRemaining = 25*60, timerRunning = false, timerInterval = null, timerEndAt = null;
  const timerDurations = {focus:25*60,short:5*60,long:15*60};
  const timerLabels = {focus:"CONCENTRATION",short:"PAUSE COURTE",long:"PAUSE LONGUE"};

  function loadData(){
    try{
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");
      if(parsed && Array.isArray(parsed.tasks) && parsed.done && typeof parsed.done==="object"){
        return {...defaultData(),...parsed,focusStats:parsed.focusStats||{}};
      }
    }catch(error){console.warn("Données locales illisibles",error);}
    return defaultData();
  }
  function save(){
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data));
    $("saveIndicator").textContent = "Enregistré";
    queueSync();
  }
  function escapeHtml(value){
    return String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  }
  function toast(message){
    const el=$("toast");el.textContent=message;el.classList.add("show");
    clearTimeout(toast.timeout);toast.timeout=setTimeout(()=>el.classList.remove("show"),2400);
  }
  function setView(view){
    activeView=view;
    document.querySelectorAll(".view").forEach(el=>el.classList.toggle("active",el.id==="view-"+view));
    document.querySelectorAll(".nav-link").forEach(el=>el.classList.toggle("active",el.dataset.view===view));
    if(view==="calendar")renderCalendar();
    if(view==="history")renderHistory();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function isScheduled(task,date){
    const d=date instanceof Date?date:new Date(date+"T12:00:00");
    return (Array.isArray(task.dates)&&task.dates.includes(localDate(d))) || (Array.isArray(task.days)&&task.days.includes(d.getDay()));
  }
  function isDone(taskId,date=localDate()){return (data.done[date]||[]).includes(taskId);}
  function setDone(taskId,checked,date=localDate()){
    if(!data.done[date])data.done[date]=[];
    data.done[date]=data.done[date].filter(id=>id!==taskId);
    if(checked)data.done[date].push(taskId);
    if(!data.done[date].length)delete data.done[date];
    save();renderAll();
  }
  function tasksForDate(date=localDate()){return data.tasks.filter(task=>isScheduled(task,date));}
  function taskScheduleLabel(task){
    const dates=Array.isArray(task.dates)?task.dates:[];
    const days=Array.isArray(task.days)?task.days:[];
    if(dates.length)return "Une seule fois · "+dates.map(date=>new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric"}).format(new Date(date+"T12:00:00"))).join(", ");
    if(days.length===7)return "Tous les jours";
    if(days.length)return days.slice().sort((a,b)=>a-b).map(day=>DAYS[day]).join(" · ");
    return "Aucune répétition définie";
  }
  function renderTaskRow(task,date,editable=false){
    const done=isDone(task.id,date);
    return `<div class="task-row ${done?"completed":""}">
      <input class="task-check" type="checkbox" data-task-check="${escapeHtml(task.id)}" data-date="${date}" ${done?"checked":""} aria-label="Valider ${escapeHtml(task.name)}">
      <div class="task-main"><div class="task-name">${escapeHtml(task.name)}</div><div class="task-category">${escapeHtml(task.category||"Sans catégorie")} · ${escapeHtml(taskScheduleLabel(task))}</div></div>
      ${editable?`<div class="task-actions"><button class="mini-action" data-edit-task="${escapeHtml(task.id)}" aria-label="Modifier">Modifier</button><button class="mini-action" data-delete-task="${escapeHtml(task.id)}" aria-label="Supprimer">✕</button></div>`:""}
    </div>`;
  }
  function renderOverview(){
    const today=localDate(), list=tasksForDate(today), completed=list.filter(t=>isDone(t.id,today)).length;
    $("todayCount").textContent=completed+" / "+list.length;
    $("todayCountNote").textContent=list.length? (list.length-completed===0?"Toutes les tâches sont terminées":"Encore "+(list.length-completed)+" à terminer"):"Aucune tâche prévue";
    const pct=list.length?Math.round(completed/list.length*100):0;
    $("todayPercent").textContent=pct+"%";$("todayProgressBar").style.width=pct+"%";
    $("taskDateCaption").textContent=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"long"}).format(new Date(today+"T12:00:00"));
    $("todayTasks").innerHTML=list.length?list.map(t=>renderTaskRow(t,today)).join(""):'<div class="empty-state">Aucune tâche prévue aujourd’hui. Tu peux te reposer ou ajouter une tâche.</div>';
    $("focusToday").textContent=data.focusStats[today]||0;
    $("timerSessions").textContent=(data.focusStats[today]||0)+" session"+((data.focusStats[today]||0)>1?"s":"")+" terminée"+((data.focusStats[today]||0)>1?"s":"")+" aujourd’hui";
  }
  function renderTasks(){
    $("allTaskCount").textContent=data.tasks.length+" tâche"+(data.tasks.length>1?"s":"");
    const sorted=[...data.tasks].sort((a,b)=>a.category.localeCompare(b.category,"fr")||a.name.localeCompare(b.name,"fr"));
    $("allTasks").innerHTML=sorted.length?sorted.map(t=>renderTaskRow(t,localDate(),true)).join(""):'<div class="empty-state">Aucune tâche. Crée ta première tâche.</div>';
  }
  function renderAll(){
    renderOverview();renderTasks();
    $("todayLabel").textContent=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"long"}).format(new Date());
    $("greetingDate").textContent=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date()).toUpperCase();
    if(activeView==="calendar")renderCalendar();
    if(activeView==="history")renderHistory();
  }
  function openTaskDialog(task=null){
    $("taskForm").reset();$("taskId").value=task?.id||"";
    $("taskDialogTitle").textContent=task?"Modifier la tâche":"Nouvelle tâche";
    $("taskName").value=task?.name||"";
    $("taskCategory").value=task?.category||"";
    document.querySelectorAll("#weekdayPicker input").forEach(input=>input.checked=task?task.days.includes(Number(input.value)):false);
    $("taskDialog").showModal();$("taskName").focus();
  }
  function saveTask(event){
    event.preventDefault();
    const id=$("taskId").value,name=$("taskName").value.trim(),category=$("taskCategory").value.trim();
    const days=[...document.querySelectorAll("#weekdayPicker input:checked")].map(el=>Number(el.value));
    if(!name||!category||!days.length){toast("Renseigne le nom, la catégorie et au moins un jour.");return;}
    if(id){const task=data.tasks.find(t=>t.id===id);if(task)Object.assign(task,{name,category,days,dates:[]});}
    else data.tasks.push({id:makeId(),name,category,days,dates:[]});
    save();$("taskDialog").close();renderAll();toast("Tâche enregistrée.");
  }
  function deleteTask(id){
    const task=data.tasks.find(t=>t.id===id);if(!task)return;
    if(!confirm("Supprimer la tâche « "+task.name+" » ? Son historique de validation sera également supprimé."))return;
    data.tasks=data.tasks.filter(t=>t.id!==id);
    Object.keys(data.done).forEach(date=>{data.done[date]=data.done[date].filter(taskId=>taskId!==id);if(!data.done[date].length)delete data.done[date];});
    save();renderAll();toast("Tâche supprimée.");
  }
  function renderCalendar(){
    $("calendarYear").textContent=calendarYear;
    const start=new Date(calendarYear,0,1),end=new Date(calendarYear+1,0,1);
    const offset=start.getDay(),days=Math.round((end-start)/86400000);
    const weeks=Math.ceil((offset+days)/7),wrap=$("yearCalendar");wrap.innerHTML="";
    for(let w=0;w<weeks;w++){
      const week=document.createElement("div");week.className="calendar-week";
      for(let d=0;d<7;d++){
        const index=w*7+d-offset,cell=document.createElement("span");cell.className="day-cell";
        if(index>=0&&index<days){
          const date=new Date(calendarYear,0,index+1),key=localDate(date),scheduled=tasksForDate(key),done=scheduled.filter(t=>isDone(t.id,key)).length;
          const level=done===0?0:done===scheduled.length?3:done/scheduled.length>=.5?2:1;
          cell.classList.add("level-"+level);cell.dataset.date=key;
          cell.title=new Intl.DateTimeFormat("fr-FR",{dateStyle:"full"}).format(date)+": "+done+"/"+scheduled.length+" tâche(s)";
        }else cell.style.visibility="hidden";
        week.appendChild(cell);
      }
      wrap.appendChild(week);
    }
  }
  function yearEntries(year){
    const entries=[];
    Object.entries(data.done).forEach(([date,ids])=>{if(date.startsWith(String(year)))ids.forEach(id=>entries.push({date,id}));});
    return entries;
  }
  function renderHistory(){
    $("historyYear").textContent=historyYear;
    const entries=yearEntries(historyYear),categories=[...new Set(data.tasks.map(t=>t.category))].sort((a,b)=>a.localeCompare(b,"fr"));
    $("categoryHistory").innerHTML=categories.length?categories.map(category=>{
      const ids=new Set(data.tasks.filter(t=>t.category===category).map(t=>t.id));
      const count=entries.filter(e=>ids.has(e.id)).length;
      const possible=data.tasks.filter(t=>t.category===category).reduce((sum,t)=>sum+countScheduledDays(t,historyYear),0);
      const pct=possible?Math.min(100,Math.round(count/possible*100)):0;
      return `<button class="history-category" data-category="${escapeHtml(category)}"><div class="history-category-top"><strong>${escapeHtml(category)}</strong><span>${count} validation(s) · ${pct}%</span></div><div class="history-bar"><span style="width:${pct}%"></span></div></button>`;
    }).join(""):'<div class="empty-state">Ajoute des tâches pour commencer ton historique.</div>';
    if(!selectedCategory||!categories.includes(selectedCategory))selectedCategory=categories[0]||null;
    renderTaskHistory();
  }
  function countScheduledDays(task,year){
    let count=0;const date=new Date(year,0,1),end=new Date(year+1,0,1);
    while(date<end){if(isScheduled(task,date))count++;date.setDate(date.getDate()+1);}return count;
  }
  function renderTaskHistory(){
    const tasks=data.tasks.filter(task=>!selectedCategory||task.category===selectedCategory);
    if(selectedTaskId&&!tasks.some(task=>task.id===selectedTaskId))selectedTaskId="";
    $("historyTaskSelect").innerHTML='<option value="">Toutes les activités</option>'+tasks
      .slice().sort((a,b)=>a.name.localeCompare(b.name,"fr"))
      .map(task=>'<option value="'+escapeHtml(task.id)+'">'+escapeHtml(task.name)+'</option>').join("");
    $("historyTaskSelect").value=selectedTaskId;
    $("historyDetailTitle").textContent=selectedTaskId
      ? "Historique · "+(data.tasks.find(task=>task.id===selectedTaskId)?.name||"Activité")
      : selectedCategory?"Détail · "+selectedCategory:"Historique des activités";
    const visibleTasks=selectedTaskId?tasks.filter(task=>task.id===selectedTaskId):tasks;
    const entries=yearEntries(historyYear);
    $("taskHistory").innerHTML=visibleTasks.length?visibleTasks.map(task=>{
      const dates=entries.filter(entry=>entry.id===task.id).map(entry=>entry.date).sort();
      const scheduled=countScheduledDays(task,historyYear);
      const pct=scheduled?Math.round(dates.length/scheduled*100):0;
      const dateList=dates.length?dates.slice().reverse().map(date=>
        '<span class="history-date">'+new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium"}).format(new Date(date+"T12:00:00"))+'</span>'
      ).join(""):'<span class="muted small">Aucune validation cette année.</span>';
      return '<div class="history-category"><div class="history-category-top"><strong>'+escapeHtml(task.name)+'</strong><span>'+dates.length+' / '+scheduled+' · '+pct+'%</span></div><div class="history-bar"><span style="width:'+Math.min(100,pct)+'%"></span></div><div class="history-dates">'+dateList+'</div></div>';
    }).join(""):'<div class="empty-state">Aucune activité dans cette sélection.</div>';
  }

  function updateTimerDisplay(){
    const min=Math.floor(timerRemaining/60),sec=timerRemaining%60;
    $("timerDisplay").textContent=String(min).padStart(2,"0")+":"+String(sec).padStart(2,"0");
    $("timerMode").textContent=timerLabels[timerMode];
    $("timerProgress").style.width=((timerDurations[timerMode]-timerRemaining)/timerDurations[timerMode]*100)+"%";
    $("timerStart").textContent=timerRunning?"Pause":"Démarrer";
    document.querySelectorAll(".mode-button").forEach(b=>b.classList.toggle("active",b.dataset.mode===timerMode));
  }
  function setTimerMode(mode){
    stopTimer();timerMode=mode;timerSeconds=timerDurations[mode];timerRemaining=timerSeconds;updateTimerDisplay();
  }
  function stopTimer(){timerRunning=false;timerEndAt=null;if(timerInterval)clearInterval(timerInterval);timerInterval=null;updateTimerDisplay();}
  function startTimer(){
    if(timerRunning){stopTimer();return;}
    timerRunning=true;timerEndAt=Date.now()+timerRemaining*1000;
    timerInterval=setInterval(()=>{
      timerRemaining=Math.max(0,Math.ceil((timerEndAt-Date.now())/1000));updateTimerDisplay();
      if(timerRemaining<=0){
        stopTimer();
        if(timerMode==="focus"){
          const today=localDate();data.focusStats[today]=(data.focusStats[today]||0)+1;save();renderOverview();
          toast("Session de concentration terminée.");
        }else toast("Pause terminée.");
      }
    },250);
    updateTimerDisplay();
  }

  // Synchronisation cloud par clé privée : aucune connexion ni compte utilisateur.
  const SUPABASE_URL="https://rcuoxgaobukazticxbzy.supabase.co";
  const SUPABASE_KEY="sb_publishable_aCKH4QL9Q9o1706QlGNf1g_caAo5UzE1";
  async function rpc(name,args={}){
    const response=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+name,{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY},body:JSON.stringify(args)});
    const body=await response.text();if(!response.ok)throw new Error("Erreur serveur ("+response.status+") : "+body.slice(0,180));
    return body?JSON.parse(body):null;
  }
  function cloudPayload(){return {version:1,tasks:data.tasks,done:data.done,focusStats:data.focusStats,updatedAt:data.updatedAt};}
  function applyCloudPayload(payload){
    if(!payload||payload.version!==1||!Array.isArray(payload.tasks)||!payload.done||typeof payload.done!=="object")throw new Error("Les données de cette clé sont invalides.");
    data={...defaultData(),...payload,focusStats:payload.focusStats||{}};
    ensureOneOffTask();
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data));renderAll();
  }
  function setSyncStatus(text,offline=false){
    $("syncStatus").textContent=text;$("syncDot").classList.toggle("offline",offline);
    $("saveIndicator").textContent=text;
  }
  function queueSync(){
    if(!syncReady||isSyncing)return;
    clearTimeout(syncTimer);syncTimer=setTimeout(syncUpload,900);
  }
  async function syncUpload(){
    const key=localStorage.getItem(SYNC_KEY);if(!key||!syncReady||isSyncing)return;
    isSyncing=true;setSyncStatus("Synchronisation…");
    try{await rpc("onixar_save_sync",{p_key:key,p_data:cloudPayload()});setSyncStatus("Synchronisé");}
    catch(error){console.error(error);setSyncStatus("Hors ligne — sauvegarde locale conservée",true);}
    finally{isSyncing=false;}
  }
  async function connectSyncKey(key,confirmReplace=true){
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))throw new Error("Cette clé ne semble pas valide.");
    syncReady=false;setSyncStatus("Connexion…");
    const remote=await rpc("onixar_get_sync",{p_key:key});
    if(remote&&remote.version===1&&Array.isArray(remote.tasks)){
      if(confirmReplace&&!confirm("Cette clé contient déjà des données. Remplacer les données de cet appareil par celles du cloud ?")){setSyncStatus("Synchronisation non modifiée");return false;}
      applyCloudPayload(remote);
    }else{
      await rpc("onixar_save_sync",{p_key:key,p_data:cloudPayload()});
    }
    localStorage.setItem(SYNC_KEY,key);syncReady=true;setSyncStatus("Synchronisé");return true;
  }
  async function createSyncKey(){
    setSyncStatus("Création de la clé…");
    const key=await rpc("onixar_create_sync",{});
    if(typeof key!=="string")throw new Error("Le serveur n’a pas renvoyé de clé valide.");
    await rpc("onixar_save_sync",{p_key:key,p_data:cloudPayload()});
    localStorage.setItem(SYNC_KEY,key);syncReady=true;
    $("syncKeyInput").value=key;$("syncMessage").textContent="Clé créée. Copie-la et conserve-la précieusement.";
    setSyncStatus("Synchronisé");toast("Espace cloud créé.");
  }
  async function initializeSync(){
    const key=localStorage.getItem(SYNC_KEY);if(!key)return;
    try{syncReady=false;const remote=await rpc("onixar_get_sync",{p_key:key});if(remote)applyCloudPayload(remote);ensureOneOffTask();localStorage.setItem(STORAGE_KEY,JSON.stringify(data));syncReady=true;await rpc("onixar_save_sync",{p_key:key,p_data:cloudPayload()});setSyncStatus("Synchronisé");}
    catch(error){console.error(error);syncReady=false;setSyncStatus("Hors ligne — données locales conservées",true);}
  }

  function exportData(){
    const blob=new Blob([JSON.stringify({...data,exportedAt:new Date().toISOString()},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="onixar-sauvegarde-"+localDate()+".json";a.click();URL.revokeObjectURL(url);
  }
  async function importData(file){
    try{
      const parsed=JSON.parse(await file.text());
      if(!parsed||!Array.isArray(parsed.tasks)||!parsed.done||typeof parsed.done!=="object")throw new Error("Format de sauvegarde invalide.");
      if(!confirm("Remplacer toutes les données actuelles par cette sauvegarde ?"))return;
      data={version:1,tasks:parsed.tasks,done:parsed.done,focusStats:parsed.focusStats||{},updatedAt:new Date().toISOString()};
      save();renderAll();toast("Sauvegarde importée.");
    }catch(error){toast(error.message||"Impossible d’importer ce fichier.");}
    $("importFile").value="";
  }

  document.addEventListener("click",event=>{
    const nav=event.target.closest("[data-view]");if(nav)setView(nav.dataset.view);
    const link=event.target.closest("[data-view-link]");if(link)setView(link.dataset.viewLink);
    if(event.target.closest("[data-open-task]"))openTaskDialog();
    const check=event.target.closest("[data-task-check]");if(check)setDone(check.dataset.taskCheck,check.checked,check.dataset.date);
    const edit=event.target.closest("[data-edit-task]");if(edit)openTaskDialog(data.tasks.find(t=>t.id===edit.dataset.editTask));
    const del=event.target.closest("[data-delete-task]");if(del)deleteTask(del.dataset.deleteTask);
    const category=event.target.closest("[data-category]");if(category){selectedCategory=category.dataset.category;selectedTaskId="";renderTaskHistory();}
    const mode=event.target.closest("[data-mode]");if(mode)setTimerMode(mode.dataset.mode);
    if(event.target.closest("[data-close-dialog]"))event.target.closest("dialog").close();
  });
  $("taskForm").addEventListener("submit",saveTask);
  $("timerStart").addEventListener("click",startTimer);
  $("timerReset").addEventListener("click",()=>{stopTimer();timerRemaining=timerDurations[timerMode];updateTimerDisplay();});
  $("prevYear").addEventListener("click",()=>{calendarYear--;renderCalendar();});
  $("nextYear").addEventListener("click",()=>{calendarYear++;renderCalendar();});
  $("historyTaskSelect").addEventListener("change",event=>{selectedTaskId=event.target.value;renderTaskHistory();});
  $("historyPrevYear").addEventListener("click",()=>{historyYear--;renderHistory();});
  $("historyNextYear").addEventListener("click",()=>{historyYear++;renderHistory();});
  $("syncButton").addEventListener("click",()=>{$("syncKeyInput").value=localStorage.getItem(SYNC_KEY)||"";$("syncMessage").textContent="";$("syncDialog").showModal();});
  $("connectSync").addEventListener("click",async()=>{
    const key=$("syncKeyInput").value.trim();if(!key){$("syncMessage").textContent="Colle une clé de synchronisation.";return;}
    $("syncMessage").textContent="Connexion…";
    try{const connected=await connectSyncKey(key);if(connected){$("syncMessage").textContent="Appareil synchronisé.";toast("Synchronisation activée.");}}
    catch(error){$("syncMessage").textContent=error.message;setSyncStatus("Synchronisation indisponible",true);}
  });
  $("createSync").addEventListener("click",async()=>{
    try{await createSyncKey();}catch(error){$("syncMessage").textContent=error.message;setSyncStatus("Synchronisation indisponible",true);}
  });
  $("backupButton").addEventListener("click",()=>$("backupDialog").showModal());
  $("exportData").addEventListener("click",exportData);
  $("importFile").addEventListener("change",event=>{const file=event.target.files?.[0];if(file)importData(file);});
  renderAll();updateTimerDisplay();initializeSync();
})();