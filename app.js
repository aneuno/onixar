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
  const defaultData = () => ({version:1,tasks:[],done:{},createdAt:new Date().toISOString()});
  let data = loadData();
  let selectedDate = todayISO();
  let historyYear = new Date().getFullYear();
  let editingId = null;
  let toastTimer = null;
  let timerMode = "focus", timerMinutes = 25, timerRemaining = 1500, timerEndsAt = null, timerInterval = null;
  let focusStats = loadFocusStats();

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.tasks) || !parsed.done || typeof parsed.done !== "object") return defaultData();
      parsed.tasks = parsed.tasks.filter(t => t && typeof t.id === "string" && typeof t.name === "string" && Array.isArray(t.days));
      return parsed;
    } catch (error) { console.error("Impossible de lire la sauvegarde Onixar", error); return defaultData(); }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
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
  function saveFocusStats() { localStorage.setItem("onixar.focus.v1", JSON.stringify(focusStats)); }
  function todayFocusCount() { return Number(focusStats[todayISO()] || 0); }
  function renderFocus() {
    $("focus-count").textContent = todayFocusCount();
    const note = localStorage.getItem("onixar.intention." + todayISO()) || "";
    if ($("daily-intention").value !== note) $("daily-intention").value = note;
    $("intention-count").textContent = $("daily-intention").value.length + " / 240";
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
    const iso = todayISO(), result = completion(iso), percent = Math.round(result.ratio*100);
    $("today-percent").textContent = percent+"%";
    $("today-count").textContent = result.count+" / "+result.total+" tâche"+(result.total>1?"s":"");
    $("today-progress").style.width = percent+"%";
    const list = $("today-task-list"); list.innerHTML = "";
    $("today-empty").hidden = result.total > 0;
    $("day-complete").hidden = !(result.total > 0 && result.count === result.total);
    activeTasks(iso).forEach(task => {
      const done = completedSet(iso).has(task.id);
      const row = document.createElement("div"); row.className = "today-task"+(done?" done":"");
      const check = document.createElement("button"); check.className = "check-task"; check.type = "button"; check.setAttribute("aria-label",done?"Marquer comme non terminée":"Marquer comme terminée"); check.innerHTML = done ? "<span>✓</span>" : "";
      check.addEventListener("click", () => toggleTask(iso,task.id));
      const name = document.createElement("span"); name.className = "task-name"; name.textContent = task.name;
      const status = document.createElement("span"); status.className = "task-status"; status.textContent = done ? "TERMINÉ" : "";
      row.append(check,name,status); list.append(row);
    });
    let activeDays = 0, streak = 0, cursor = parseISO(iso);
    const start = new Date(cursor.getFullYear(),0,1);
    for (let d = new Date(start); d <= cursor; d.setDate(d.getDate()+1)) if (isActiveDay(toISO(d))) activeDays++;
    for (let d = new Date(cursor); isActiveDay(toISO(d)); d.setDate(d.getDate()-1)) streak++;
    $("active-days").textContent = activeDays;
    $("active-days-note").textContent = activeDays ? "Tu as déjà marqué "+activeDays+" jour"+(activeDays>1?"s":"")+" cette année." : "Ton parcours commence ici.";
    $("streak-count").innerHTML = streak+' <small>jour'+(streak>1?"s":"")+"</small>";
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

  function getYearStats(year) {
    let active=0, done=0, best=0, current=0;
    const today = todayISO(), days = new Date(year,11,31).getDate();
    for(let m=0;m<12;m++){
      const count = new Date(year,m+1,0).getDate();
      for(let d=1;d<=count;d++){
        const iso=toISO(new Date(year,m,d));
        if(iso>today) continue;
        const c=completion(iso);
        done+=c.count;
        if(c.count>0){active++;current++;best=Math.max(best,current);} else current=0;
      }
    }
    return {active,done,best};
  }

  function renderHistory() {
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
      const date=new Date(year,0,day), iso=toISO(date), level=activityLevel(iso);
      const cell=document.createElement("button");cell.type="button";cell.className="heat-day level-"+level+(iso>today?" future":"")+(iso===selectedDate?" selected":"");
      cell.title=dateLabel(iso)+ " · "+completion(iso).count+"/"+completion(iso).total+" tâche(s)";
      cell.setAttribute("aria-label",cell.title);cell.addEventListener("click",()=>selectHistoryDay(iso));
      grid.append(cell);
    }
    $("selected-date").textContent=selectedDate===todayISO()?"Aujourd'hui · "+dateLabel(selectedDate):dateLabel(selectedDate);
    const selected=completion(selectedDate);
    $("selected-detail").textContent=selected.count+" tâche"+(selected.count>1?"s":"")+" terminée"+(selected.count>1?"s":"")+" sur "+selected.total+" prévue"+(selected.total>1?"s":"")+" · "+Math.round(selected.ratio*100)+"%";
  }

  function selectHistoryDay(iso) {
    selectedDate=iso;
    const selected=completion(iso);
    $("selected-date").textContent=iso===todayISO()?"Aujourd'hui · "+dateLabel(iso):dateLabel(iso);
    $("selected-detail").textContent=selected.count+" tâche"+(selected.count>1?"s":"")+" terminée"+(selected.count>1?"s":"")+" sur "+selected.total+" prévue"+(selected.total>1?"s":"")+" · "+Math.round(selected.ratio*100)+"%";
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
      const name=document.createElement("strong");name.textContent=task.name;
      const days=document.createElement("span");days.textContent=task.days.length===7?"Tous les jours":task.days.length===0?"Aucun jour sélectionné":task.days.slice().sort((a,b)=>((a+6)%7)-((b+6)%7)).map(d=>({0:"Dim",1:"Lun",2:"Mar",3:"Mer",4:"Jeu",5:"Ven",6:"Sam"})[d]).join(" · ");
      info.append(name,days);
      const actions=document.createElement("div");actions.className="task-actions";
      const edit=document.createElement("button");edit.className="small-action";edit.textContent="Modifier";edit.addEventListener("click",()=>openTaskModal(task));
      const del=document.createElement("button");del.className="small-action delete";del.textContent="Supprimer";del.addEventListener("click",()=>deleteTask(task.id));
      actions.append(edit,del);row.append(color,info,actions);list.append(row);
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

  function openTaskModal(task=null) {
    editingId=task?task.id:null;
    $("modal-title").textContent=task?"Modifier la tâche":"Nouvelle tâche";
    $("task-name").value=task?task.name:"";
    document.querySelectorAll("#weekday-picker input").forEach(input=>input.checked=task?task.days.includes(Number(input.value)):[1,2,3,4,5].includes(Number(input.value)));
    $("task-modal").hidden=false;
    setTimeout(()=>$("task-name").focus(),50);
  }

  function closeTaskModal() {$("task-modal").hidden=true;editingId=null;$("task-form").reset();}
  function saveTask(event) {
    event.preventDefault();
    const name=$("task-name").value.trim();
    const days=Array.from(document.querySelectorAll("#weekday-picker input:checked")).map(input=>Number(input.value));
    if(!name){$("task-name").focus();return;}
    if(!days.length){showToast("Choisis au moins un jour.");return;}
    const wasEditing = Boolean(editingId);
    if(wasEditing){const task=data.tasks.find(t=>t.id===editingId);if(task){task.name=name;task.days=days;}}
    else data.tasks.push({id:uid(),name,days,createdAt:todayISO()});
    save();closeTaskModal();renderManagedTasks();renderOverview();showToast(wasEditing?"Tâche mise à jour.":"Tâche ajoutée à ta routine.");
  }

  function deleteTask(id) {
    const task=data.tasks.find(t=>t.id===id);
    if(!task||!window.confirm("Supprimer « "+task.name+" » de ta routine ? Les validations passées seront conservées dans l'historique."))return;
    data.tasks=data.tasks.filter(t=>t.id!==id);
    save();renderManagedTasks();renderOverview();showToast("Tâche supprimée de ta routine.");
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

  document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>setView(button.dataset.view)));
  document.querySelectorAll("[data-go]").forEach(button=>button.addEventListener("click",()=>setView(button.dataset.go)));
  $("new-task-button").addEventListener("click",()=>openTaskModal());
  document.querySelectorAll(".timer-mode").forEach(button => button.addEventListener("click", () => resetTimer(Number(button.dataset.minutes), button.dataset.mode)));
  $("timer-start").addEventListener("click", startTimer);
  $("timer-reset").addEventListener("click", () => resetTimer());
  $("daily-intention").addEventListener("input", () => {
    const value = $("daily-intention").value;
    localStorage.setItem("onixar.intention." + todayISO(), value);
    $("intention-count").textContent = value.length + " / 240";
  });
  $("empty-new-task").addEventListener("click",()=>openTaskModal());
  $("close-modal").addEventListener("click",closeTaskModal);
  $("cancel-task").addEventListener("click",closeTaskModal);
  $("task-modal").addEventListener("click",event=>{if(event.target===$("task-modal"))closeTaskModal();});
  $("task-form").addEventListener("submit",saveTask);
  $("prev-year").addEventListener("click",()=>{historyYear--;selectedDate=historyYear===new Date().getFullYear()?todayISO():historyYear+"-12-31";renderHistory();});
  $("next-year").addEventListener("click",()=>{if(historyYear<new Date().getFullYear()){historyYear++;selectedDate=todayISO();renderHistory();}});
  $("export-button").addEventListener("click",exportData);
  $("import-button").addEventListener("click",()=>$("import-file").click());
  $("import-file").addEventListener("change",event=>importData(event.target.files[0]));
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("task-modal").hidden)closeTaskModal();});
  renderAll();
})();