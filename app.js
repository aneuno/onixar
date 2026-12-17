(() => {
  "use strict";

  const STORAGE_KEY = "onixar.data.v1";
  const DAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  const $ = (id) => document.getElementById(id);
  const todayISO = () => toISO(new Date());
  const toISO = (date) => [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
  const parseISO = (iso) => { const [y,m,d] = iso.split("-").map(Number); return new Date(y,m-1,d); };
  const dateLabel = (iso, opts={weekday:"long",day:"numeric",month:"long",year:"numeric"}) => new Intl.DateTimeFormat("fr-FR",opts).format(parseISO(iso));
  const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "t"+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const dailyRunningTask = {id:"onixar-daily-running",name:"Courir",days:[0,1,2,3,4,5,6],createdAt:"2026-12-17"};
  const dailyTasks = [
    dailyRunningTask,
    {id:"onixar-daily-sport",name:"Sport en général",days:[0,1,2,3,4,5,6],createdAt:"2026-12-17"},
    {id:"onixar-daily-bible",name:"Lire la Bible",days:[0,1,2,3,4,5,6],createdAt:"2026-12-17"},
    {id:"onixar-daily-music",name:"Composition",days:[0,1,2,3,5],createdAt:"2026-12-17",timerMinutes:180}
  ];
  const defaultData = () => ({version:1,tasks:dailyTasks.map(task=>({...task})),done:{},createdAt:new Date().toISOString()});
  let data = loadData();
  let selectedDate = todayISO();
  let historyYear = new Date().getFullYear();
  let historyTaskId = null;
  let toastTimer = null;
  let timerMode = "focus", timerMinutes = 25, timerRemaining = 1500, timerEndsAt = null, timerInterval = null;
  let focusStats = loadFocusStats();
  const COMPOSITION_DURATION_MS = 10800000;
  let compositionSessions = loadCompositionSessions();
  let compositionInterval = null;
  const supabase = window.supabase.createClient(window.ONIXAR_SUPABASE_URL, window.ONIXAR_SUPABASE_KEY);
  let currentUser = null, cloudReady = false, loadedUserId = null, authLoadToken = 0, remoteSaveTimer = null, authMode = "login";

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.tasks) || !parsed.done || typeof parsed.done !== "object") return defaultData();
      parsed.tasks = parsed.tasks.filter(t => t && typeof t.id === "string" && typeof t.name === "string" && Array.isArray(t.days));
      let addedDailyTasks = false;
      dailyTasks.forEach(task => {
        if (!parsed.tasks.some(existing => existing.id === task.id)) {
          parsed.tasks.push({...task});
          addedDailyTasks = true;
        }
      });
      if (addedDailyTasks) localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      return parsed;
    } catch (error) { console.error("Impossible de lire la sauvegarde Onixar", error); return defaultData(); }
  }

  function cloudPayload() { return {version:1,tasks:data.tasks,done:data.done,createdAt:data.createdAt,focusStats,compositionSessions}; }

  function queueCloudSave() {
    if (!cloudReady || !currentUser) return;
    clearTimeout(remoteSaveTimer);
    remoteSaveTimer = setTimeout(async () => {
      const snapshot = cloudPayload();
      const {error} = await supabase.from("user_data").upsert({user_id:currentUser.id,data:snapshot,updated_at:new Date().toISOString()},{onConflict:"user_id"});
      if (error) { console.error("Synchronisation Onixar impossible",error); showToast("Synchronisation impossible. Vérifie ta connexion."); }
    },450);
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); queueCloudSave(); }
    catch (error) { showToast("Sauvegarde impossible : espace de stockage indisponible."); console.error(error); }
  }

  function activeTasks(iso) {
    const day = parseISO(iso).getDay();
    return data.tasks.filter(task => task.days.includes(day));
  }

  function completedSet(iso) {
    return new Set(Array.isArray(data.done[iso]) ? data.done[iso] : []);
  }

  function completion(iso) {
    const tasks = activeTasks(iso), done = completedSet(iso);
    const count = tasks.filter(t => done.has(t.id)).length;
    return {total:tasks.length,count,ratio:tasks.length ? count/tasks.length : 0};
  }

  function isActiveDay(iso) {
    const result = completion(iso);
    return result.count > 0;
  }

  function activityLevel(iso) {
    const result = completion(iso);
    if (!result.total || !result.count) return 0;
    return Math.min(4, Math.max(1, Math.ceil(result.ratio*4)));
  }

  function showToast(message) {
    const el = $("toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function setView(view) {
    document.querySelectorAll(".view").forEach(el => el.classList.toggle("active", el.id === "view-"+view));
    document.querySelectorAll(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === view));
    $("breadcrumb-current").textContent = ({overview:"VUE D'ENSEMBLE",history:"HISTORIQUE",tasks:"MES TÂCHES",focus:"CONCENTRATION"})[view];
    if (view === "focus") renderFocus();
    if (view === "history") renderHistory();
    if (view === "tasks") renderManagedTasks();
    window.scrollTo({top:0,behavior:"smooth"});
  }

  function loadFocusStats() {
    try { return JSON.parse(localStorage.getItem("onixar.focus.v1")) || {}; } catch (_) { return {}; }
  }
  function saveFocusStats() { localStorage.setItem("onixar.focus.v1", JSON.stringify(focusStats)); queueCloudSave(); }
  function loadCompositionSessions() {
    try { return JSON.parse(localStorage.getItem("onixar.composition.v1")) || {}; } catch (_) { return {}; }
  }
  function saveCompositionSessions() {
    localStorage.setItem("onixar.composition.v1", JSON.stringify(compositionSessions));
    queueCloudSave();
  }
  function compositionSession(iso=todayISO()) {
    if (!compositionSessions[iso]) compositionSessions[iso] = {remainingMs:COMPOSITION_DURATION_MS,endsAt:null,completed:false};
    return compositionSessions[iso];
  }
  function formatCompositionTime(ms) {
    const total=Math.max(0,Math.ceil(ms/1000));
    return [Math.floor(total/3600),Math.floor((total%3600)/60),total%60].map(n=>String(n).padStart(2,"0")).join(":");
  }
  function stopCompositionInterval() { if(compositionInterval)clearInterval(compositionInterval); compositionInterval=null; }
  function renderCompositionTimer() {
    const session=compositionSession(), remaining=session.endsAt?Math.max(0,session.endsAt-Date.now()):session.remainingMs;
    document.querySelectorAll("[data-composition-time]").forEach(el=>el.textContent=formatCompositionTime(remaining));
    document.querySelectorAll("[data-composition-action]").forEach(button=>{
      button.textContent=session.completed?"Terminé":session.endsAt?"Mettre en pause":remaining<COMPOSITION_DURATION_MS?"Reprendre":"Commencer";
      button.disabled=session.completed;
    });
    document.querySelectorAll("[data-composition-status]").forEach(el=>el.textContent=session.completed?"3 heures accomplies":session.endsAt?"Composition en cours":"En pause");
  }
  function finishComposition() {
    stopCompositionInterval();
    const session=compositionSession(); session.remainingMs=0;session.endsAt=null;session.completed=true;
    const iso=Object.keys(compositionSessions).find(key=>compositionSessions[key]===session)||todayISO();
    const done=completedSet(iso);done.add("onixar-daily-music");data.done[iso]=Array.from(done);
    save();saveCompositionSessions();renderOverview();renderManagedTasks();showToast("Tes 3 heures de composition sont terminées.");
  }
  function tickComposition() {
    const session=compositionSession();if(!session.endsAt){stopCompositionInterval();renderCompositionTimer();return;}
    session.remainingMs=Math.max(0,session.endsAt-Date.now());
    if(session.remainingMs<=0)finishComposition();else renderCompositionTimer();
  }
  function toggleCompositionTimer() {
    const session=compositionSession();if(session.completed)return;
    if(session.endsAt){session.remainingMs=Math.max(0,session.endsAt-Date.now());session.endsAt=null;stopCompositionInterval();}
    else {if(session.remainingMs<=0)return;session.endsAt=Date.now()+session.remainingMs;stopCompositionInterval();compositionInterval=setInterval(tickComposition,250);}
    saveCompositionSessions();renderCompositionTimer();
  }
  function restoreCompositionTimer() {
    stopCompositionInterval();const session=compositionSession();
    if(session.endsAt){if(session.endsAt<=Date.now())finishComposition();else compositionInterval=setInterval(tickComposition,250);}
    renderCompositionTimer();
  }
  function todayFocusCount() { return Number(focusStats[todayISO()] || 0); }
  function renderFocus() {
    $("focus-count").textContent = todayFocusCount();
    renderTimer();
  }
  function renderTimer() {
    const mins = Math.floor(timerRemaining / 60), secs = timerRemaining % 60;
    $("timer-display").textContent = String(mins).padStart(2,"0") + ":" + String(secs).padStart(2,"0");
    $("timer-start").textContent = timerEndsAt ? "Mettre en pause" : (timerRemaining < timerMinutes * 60 ? "Reprendre" : "Commencer");
    $("timer-start").disabled = false;
    $("timer-label").textContent = timerEndsAt ? "RESTE CONCENTRÉ" : (timerRemaining < timerMinutes * 60 ? "EN PAUSE" : "PRÊT À COMMENCER");
    $("timer-ring").style.setProperty("--timer-progress", (1 - timerRemaining / (timerMinutes * 60)) * 360 + "deg");
  }
  function stopTimerInterval() { if (timerInterval) clearInterval(timerInterval); timerInterval = null; }
  function startTimer() {
    if (timerEndsAt) {
      timerRemaining = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000));
      timerEndsAt = null; stopTimerInterval(); renderTimer(); return;
    }
    timerEndsAt = Date.now() + timerRemaining * 1000;
    stopTimerInterval();
    timerInterval = setInterval(() => {
      timerRemaining = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000));
      renderTimer();
      if (timerRemaining <= 0) finishTimer();
    }, 250);
    renderTimer();
  }
  function finishTimer() {
    stopTimerInterval(); timerEndsAt = null; timerRemaining = timerMinutes * 60;
    if (timerMode === "focus") {
      focusStats[todayISO()] = todayFocusCount() + 1; saveFocusStats();
      showToast("Session terminée. Bien joué !");
      $("focus-count").textContent = todayFocusCount();
      $("timer-hint").textContent = "Une session de plus accomplie. Prends une pause si tu en as besoin.";
    } else showToast("Pause terminée. Tu peux reprendre quand tu veux.");
    renderTimer();
    $("timer-start").disabled = false;
    $("timer-start").textContent = "Recommencer";
  }
  function resetTimer(minutes = timerMinutes, mode = timerMode) {
    stopTimerInterval(); timerEndsAt = null; timerMode = mode; timerMinutes = minutes; timerRemaining = minutes * 60;
    document.querySelectorAll(".timer-mode").forEach(button => button.classList.toggle("active", button.dataset.mode === mode));
    $("timer-hint").textContent = mode === "focus" ? "Éloigne les distractions et concentre-toi sur une seule tâche." : "Profite de cette pause pour respirer et bouger un peu.";
    renderTimer();
  }

  function renderHeader() {
    const now = new Date(), iso = todayISO();
    $("today-long").textContent = DAYS[now.getDay()].toLocaleUpperCase("fr-FR")+" · TON ESPACE, TON RYTHME";
    $("today-short").textContent = dateLabel(iso,{day:"numeric",month:"long",year:"numeric"});
  }

  function renderOverview() {
    const iso = todayISO(), result = completion(iso);
    const list = $("today-task-list"); list.innerHTML = "";
    $("today-empty").hidden = result.total > 0;
    $("day-complete").hidden = !(result.total > 0 && result.count === result.total);
    activeTasks(iso).forEach(task => {
      const done = completedSet(iso).has(task.id);
      const row = document.createElement("div"); row.className = "today-task"+(done?" done":"");
      if(task.id==="onixar-daily-music"){
        const name=document.createElement("span");name.className="task-name";name.textContent="Composition · objectif 3 heures";
        const timer=document.createElement("strong");timer.className="composition-time";timer.dataset.compositionTime="";timer.textContent=formatCompositionTime(compositionSession(iso).remainingMs);
        const action=document.createElement("button");action.type="button";action.className="composition-action";action.dataset.compositionAction="";action.addEventListener("click",toggleCompositionTimer);
        const status=document.createElement("span");status.className="composition-status";status.dataset.compositionStatus="";
        row.classList.add("composition-task");row.append(name,timer,action,status);list.append(row);renderCompositionTimer();return;
      }
      const check = document.createElement("button"); check.className = "check-task"; check.type = "button"; check.setAttribute("aria-label",done?"Marquer comme non terminée":"Marquer comme terminée"); check.innerHTML = done ? "<span>✓</span>" : "";
      check.addEventListener("click", () => toggleTask(iso,task.id));
      const name = document.createElement("span"); name.className = "task-name"; name.textContent = task.name;
      const status = document.createElement("span"); status.className = "task-status"; status.textContent = done ? "TERMINÉ" : "";
      row.append(check,name,status); list.append(row);
    });
    renderMiniCalendar();
  }

  function renderMiniCalendar() {
    const year = new Date().getFullYear(), month = new Date().getMonth();
    $("mini-year").textContent = MONTHS[month]+" "+year;
    const first = new Date(year,month,1), offset = (first.getDay()+6)%7, total = new Date(year,month+1,0).getDate();
    const grid = $("mini-calendar"); grid.innerHTML = "";
    for(let i=0;i<offset;i++){const blank=document.createElement("span");blank.className="mini-day future";blank.style.visibility="hidden";grid.append(blank);}
    let active=0;
    for(let day=1;day<=total;day++){
      const iso=toISO(new Date(year,month,day)), level=activityLevel(iso);
      if(level) active++;
      const cell=document.createElement("span");cell.className="mini-day level-"+level+(iso===todayISO()?" today":"")+(iso>todayISO()?" future":"");
      cell.title=day+" "+MONTHS[month]+" : "+completion(iso).count+"/"+completion(iso).total+" tâche(s)";
      grid.append(cell);
    }
    $("year-completed").textContent=active+" jour"+(active>1?"s":"")+" actif"+(active>1?"s":"")+" ce mois";
  }

  function selectedHistoryTask() {
    return data.tasks.find(task => task.id === historyTaskId) || data.tasks[0] || null;
  }

  function historyTaskDone(iso) {
    const task = selectedHistoryTask();
    return !!task && completedSet(iso).has(task.id);
  }

  function getYearStats(year) {
    let active=0, done=0, best=0, current=0;
    const today = todayISO();
    for(let m=0;m<12;m++){
      const count = new Date(year,m+1,0).getDate();
      for(let d=1;d<=count;d++){
        const iso=toISO(new Date(year,m,d));
        if(iso>today) continue;
        if(historyTaskDone(iso)){active++;done++;current++;best=Math.max(best,current);}
        else current=0;
      }
    }
    return {active,done,best};
  }

  function renderHistory() {
    const selector=$("history-task-select");
    selector.innerHTML="";
    data.tasks.forEach(task=>{
      const option=document.createElement("option");
      option.value=task.id;
      option.textContent=task.name;
      selector.append(option);
    });
    if(!historyTaskId || !data.tasks.some(task=>task.id===historyTaskId)) historyTaskId=data.tasks[0]?.id || null;
    selector.value=historyTaskId || "";
    const year=historyYear, today=todayISO(), stats=getYearStats(year);
    $("history-year").textContent=year;
    $("next-year").disabled=year>=new Date().getFullYear();
    $("history-active").textContent=stats.active;
    $("history-done").textContent=stats.done;
    $("history-best").textContent=stats.best+" j";
    const months=$("heatmap-months");months.innerHTML="";
    MONTHS.forEach((name,m)=>{const label=document.createElement("span");label.textContent=name.slice(0,3);label.style.gridColumn=String(m+1);months.append(label);});
    const grid=$("heatmap");grid.innerHTML="";
    const first=new Date(year,0,1), offset=(first.getDay()+6)%7, total=(new Date(year,11,31)-first)/86400000+1;
    const weeks=Math.ceil((offset+total)/7);
    grid.style.gridTemplateColumns="repeat("+weeks+",13px)";
    for(let i=0;i<offset;i++){const blank=document.createElement("span");blank.className="heat-day empty";grid.append(blank);}
    for(let day=1;day<=total;day++){
      const date=new Date(year,0,day), iso=toISO(date), level=historyTaskDone(iso)?4:0;
      const cell=document.createElement("button");cell.type="button";cell.className="heat-day level-"+level+(iso>today?" future":"")+(iso===selectedDate?" selected":"");
      cell.title=dateLabel(iso)+ " · "+(historyTaskDone(iso)?"Terminé":"Non terminé");
      cell.setAttribute("aria-label",cell.title);cell.addEventListener("click",()=>selectHistoryDay(iso));
      grid.append(cell);
    }
    $("selected-date").textContent=selectedDate===todayISO()?"Aujourd'hui · "+dateLabel(selectedDate):dateLabel(selectedDate);
    const task=selectedHistoryTask();
    $("selected-detail").textContent=task?(historyTaskDone(selectedDate)?"« "+task.name+" » : terminé":"« "+task.name+" » : non terminé"):"Aucune catégorie disponible.";
  }

  function selectHistoryDay(iso) {
    selectedDate=iso;
    const task=selectedHistoryTask();
    $("selected-date").textContent=iso===todayISO()?"Aujourd'hui · "+dateLabel(iso):dateLabel(iso);
    $("selected-detail").textContent=task?(historyTaskDone(iso)?"« "+task.name+" » : terminé":"« "+task.name+" » : non terminé"):"Aucune catégorie disponible.";
    $("heatmap").querySelectorAll(".heat-day").forEach(cell=>cell.classList.toggle("selected",cell.title.startsWith(dateLabel(iso))));
  }

  function renderManagedTasks() {
    const list=$("managed-task-list");list.innerHTML="";
    $("task-total").textContent=data.tasks.length+" tâche"+(data.tasks.length>1?"s":"");
    $("manager-empty").hidden=data.tasks.length>0;
    data.tasks.forEach(task=>{
      const row=document.createElement("div");row.className="managed-task";
      const color=document.createElement("span");color.className="task-color";
      const info=document.createElement("div");info.className="managed-info";
      const name=document.createElement("strong");name.textContent=task.id==="onixar-daily-music"?"Composition · 3 heures":task.name;
      const days=document.createElement("span");days.textContent=task.days.length===7?"Tous les jours":task.days.length===0?"Aucun jour sélectionné":task.days.slice().sort((a,b)=>((a+6)%7)-((b+6)%7)).map(d=>({0:"Dim",1:"Lun",2:"Mar",3:"Mer",4:"Jeu",5:"Ven",6:"Sam"})[d]).join(" · ");
      info.append(name,days);
      row.append(color,info);list.append(row);
    });
  }

  function toggleTask(iso,id) {
    const done=completedSet(iso);
    if(done.has(id)) done.delete(id); else done.add(id);
    data.done[iso]=Array.from(done);
    if(!data.done[iso].length) delete data.done[iso];
    save();renderOverview();
    if($("view-history").classList.contains("active"))renderHistory();
  }

  function exportData() {
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="onixar-sauvegarde-"+todayISO()+".json";a.click();URL.revokeObjectURL(url);
    showToast("Sauvegarde exportée.");
  }

  function importData(file) {
    if(!file)return;
    const reader=new FileReader();
    reader.onload=()=>{
      try{
        const imported=JSON.parse(reader.result);
        if(!imported||!Array.isArray(imported.tasks)||!imported.done||typeof imported.done!=="object")throw new Error("Format invalide");
        if(!window.confirm("Importer cette sauvegarde remplacera les données Onixar de cet appareil. Continuer ?"))return;
        data={version:1,tasks:imported.tasks.filter(t=>t&&typeof t.id==="string"&&typeof t.name==="string"&&Array.isArray(t.days)),done:imported.done,createdAt:imported.createdAt||new Date().toISOString()};
        save();renderAll();showToast("Sauvegarde importée.");
      }catch(error){showToast("Fichier de sauvegarde invalide.");}
      $("import-file").value="";
    };
    reader.readAsText(file);
  }

  function renderAll(){renderHeader();renderOverview();renderManagedTasks();if($("view-history").classList.contains("active"))renderHistory();if($("view-focus").classList.contains("active"))renderFocus();}

  function setAuthMessage(message, isError=false) {
    const el=$("auth-message"); el.textContent=message; el.classList.toggle("error",isError);
  }

  async function enterApp(user) {
    if (loadedUserId===user.id && cloudReady) return;
    const token=++authLoadToken; currentUser=user; cloudReady=false;
    $("github-login").disabled=true; $("github-login").textContent="Chargement de tes données…"; setAuthMessage("Récupération de tes données…");
    const {data:record,error}=await supabase.from("user_data").select("data").eq("user_id",user.id).maybeSingle();
    if(token!==authLoadToken) return;
    if(error) throw error;
    if(record && record.data && Array.isArray(record.data.tasks) && record.data.done && typeof record.data.done==="object") {
      const remote=record.data;
      data={version:1,tasks:remote.tasks.filter(t=>t&&typeof t.id==="string"&&typeof t.name==="string"&&Array.isArray(t.days)),done:remote.done,createdAt:remote.createdAt||new Date().toISOString()};
      dailyTasks.forEach(task=>{if(!data.tasks.some(existing=>existing.id===task.id))data.tasks.push({...task});});
      focusStats=remote.focusStats&&typeof remote.focusStats==="object"?remote.focusStats:{};
      compositionSessions=remote.compositionSessions&&typeof remote.compositionSessions==="object"?remote.compositionSessions:compositionSessions;
    } else {
      const legacyExists=!!localStorage.getItem("onixar.data.v1") && !localStorage.getItem("onixar.cloud.migrated.v1");
      if(!legacyExists) { data=defaultData(); focusStats={}; }
      const payload=cloudPayload();
      const {error:writeError}=await supabase.from("user_data").upsert({user_id:user.id,data:payload,updated_at:new Date().toISOString()},{onConflict:"user_id"});
      if(token!==authLoadToken) return;
      if(writeError) throw writeError;
    }
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data));
    localStorage.setItem("onixar.focus.v1",JSON.stringify(focusStats));
    localStorage.setItem("onixar.composition.v1",JSON.stringify(compositionSessions));
    localStorage.setItem("onixar.cloud.migrated.v1","1");
    loadedUserId=user.id; cloudReady=true;
    $("auth-gate").hidden=true; $("account-button").textContent=(user.email||user.user_metadata?.user_name||"O").slice(0,1).toUpperCase();
    $("account-button").title="Déconnexion · "+(user.email||user.user_metadata?.user_name||"GitHub");
    $("github-login").disabled=false; $("github-login").textContent="Continuer avec GitHub";
    renderAll();
    restoreCompositionTimer();
  }

  async function initializeAuth() {
    $("auth-gate").hidden=false;
    supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT") { authLoadToken++; currentUser=null;cloudReady=false;loadedUserId=null;$("auth-gate").hidden=false;$("account-button").textContent="O"; }
      else if(session?.user) setTimeout(()=>enterApp(session.user).catch(error=>{console.error(error);setAuthMessage("Impossible de charger tes données : "+(error.message||"erreur réseau"),true);$("github-login").disabled=false;}),0);
    });
    const {data:{session},error}=await supabase.auth.getSession();
    if(error) throw error;
    if(session?.user) await enterApp(session.user);
  }

  $("github-login").addEventListener("click",async()=>{
    $("github-login").disabled=true; $("github-login").textContent="Redirection vers GitHub…"; setAuthMessage("");
    const {error}=await supabase.auth.signInWithOAuth({
      provider:"github",
      options:{redirectTo:"https://aneuno.github.io/onixar/",scopes:"read:user user:email"}
    });
    if(error) { setAuthMessage(error.message||"Connexion GitHub impossible.",true); $("github-login").disabled=false; $("github-login").textContent="Continuer avec GitHub"; }
  });

  $("account-button").addEventListener("click",async()=>{
    if(!currentUser)return;
    if(remoteSaveTimer) { clearTimeout(remoteSaveTimer); remoteSaveTimer=null; const {error}=await supabase.from("user_data").upsert({user_id:currentUser.id,data:cloudPayload(),updated_at:new Date().toISOString()},{onConflict:"user_id"}); if(error) showToast("La dernière sauvegarde n’a pas pu être synchronisée."); }
    await supabase.auth.signOut();
  });

  document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>setView(button.dataset.view)));
  document.querySelectorAll("[data-go]").forEach(button=>button.addEventListener("click",()=>setView(button.dataset.go)));
  document.querySelectorAll(".timer-mode").forEach(button => button.addEventListener("click", () => resetTimer(Number(button.dataset.minutes), button.dataset.mode)));
  $("timer-start").addEventListener("click", startTimer);
  $("timer-reset").addEventListener("click", () => resetTimer());
  $("history-task-select").addEventListener("change",event=>{historyTaskId=event.target.value;renderHistory();});
  $("prev-year").addEventListener("click",()=>{historyYear--;selectedDate=historyYear===new Date().getFullYear()?todayISO():historyYear+"-12-31";renderHistory();});
  $("next-year").addEventListener("click",()=>{if(historyYear<new Date().getFullYear()){historyYear++;selectedDate=todayISO();renderHistory();}});
  $("export-button").addEventListener("click",exportData);
  $("import-button").addEventListener("click",()=>$("import-file").click());
  $("import-file").addEventListener("change",event=>importData(event.target.files[0]));
  renderAll();
  initializeAuth().catch(error=>{console.error("Initialisation Supabase impossible",error);setAuthMessage("Connexion au service impossible : "+(error.message||"erreur réseau"),true);});
})();