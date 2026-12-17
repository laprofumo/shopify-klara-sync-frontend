import React, { useState, useEffect, useCallback, useRef } from "react";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";
const TZ = "Europe/Zurich";
const yesterday = () => {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dt = new Date(d + "T00:00:00Z"); dt.setUTCDate(dt.getUTCDate() - 1); return dt.toISOString().slice(0,10);
};
const money = n => n == null ? "–" : new Intl.NumberFormat("de-CH", { style:"currency",currency:"CHF" }).format(n / 100);
const stamp = s => s ? new Date(s).toLocaleString("de-CH",{timeZone:TZ}) : "–";
const labels = { matched:"Abgeglichen", difference:"Differenz", review:"Prüfung nötig", missing_shopify:"Shopify-Daten fehlen", missing_klara:"Klara-Referenz fehlt", error:"Abruffehler" };
const effective = d => d?.error ? "error" : d?.status || "missing_shopify";
const statusColor = s => s === "matched" ? "bg-emerald-100 text-emerald-800" : ["error","difference"].includes(s) ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800";
const panel = "bg-white rounded-2xl shadow-sm border border-emerald-100 p-4";
const input = "w-full rounded-xl border border-emerald-200 px-3 py-2 text-sm text-emerald-900 bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-400";
const primary = "w-full rounded-xl py-2.5 text-sm font-semibold bg-emerald-600 text-white disabled:bg-slate-200 disabled:text-slate-500 active:scale-[0.99] transition";
const secondary = "w-full rounded-xl py-2 text-sm font-semibold border border-emerald-200 text-emerald-800 disabled:bg-slate-200 disabled:text-slate-500";
const fields = [["gross","Umsatz brutto"],["vat","MWST"],["giftCards","Gutscheine verkauft"]];
const auditLabels = {shopify_prepared:"Shopify-Tag vorbereitet",shopify_verified:"Shopify-Daten erneut geprüft",shopify_error:"Shopify-Abruffehler",klara_reference_saved:"Klara-Referenz gespeichert",day_ignored:"Tag ausgeblendet",day_restored:"Tag wieder eingeblendet",automatic_changed:"Automatik geändert",scheduler_initialized:"Automatik eingerichtet",import_started:"Historischer Import gestartet",import_completed:"Historischer Import beendet",import_paused:"Import pausiert",booking_blocked:"Buchung blockiert",booking_preview:"Buchungsvorschau erstellt",booking_booked:"Buchung bestätigt",booking_uncertain:"Schreibstatus unklar"};
function App() {
  const [access,setAccess] = useState("");
  const [token,setToken] = useState("");
  const [selectedDate,setSelectedDate] = useState(yesterday);
  const [today,setToday] = useState(null);
  const [openDays,setOpenDays] = useState(null);
  const [history,setHistory] = useState([]);
  const [settings,setSettings] = useState(null);
  const [audit,setAudit] = useState([]);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [reference,setReference] = useState({gross:"",vat:"",giftCards:""});
  const [csv,setCsv] = useState("");
  const [csvName,setCsvName] = useState("");
  const [from,setFrom] = useState("2025-01-01");
  const [to,setTo] = useState("2025-12-31");
  const [historyFrom,setHistoryFrom] = useState(() => {const d=new Date(yesterday()+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-30);return d.toISOString().slice(0,10);});
  const [historyTo,setHistoryTo] = useState(yesterday);
  const [showAudit,setShowAudit] = useState(false);
  const [showHistory,setShowHistory] = useState(false);
  const [showKlara,setShowKlara] = useState(false);
  const [historyLoaded,setHistoryLoaded] = useState(false);
  const requestId = useRef(0);
  const api = useCallback(async (path,method="GET",body,credential=token) => {
    const res=await fetch(API_BASE_URL+path,{method,headers:{"Authorization":"Bearer "+credential,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store",signal:AbortSignal.timeout(120000)});
    let data;try{data=await res.json();}catch{throw Error("Backend nicht erreichbar oder ungültige Antwort.");}
    if(!res.ok)throw Error(data.error||"Fehler "+res.status);return data;
  },[token]);
  const refresh = useCallback(async (date=selectedDate, resetInputs=true) => {
    if(!token||!date)return;
    const id=++requestId.current;
    try{
      const [d,open,info,log]=await Promise.all([api("/api/day/"+date),api("/api/open-days"),api("/api/status"),api("/api/audit")]);
      if(id!==requestId.current)return;
      setToday(d);setOpenDays(open);setSettings(info);setAudit(log);
      if(resetInputs)setReference(Object.fromEntries(fields.map(([k])=>[k,d.klara?(d.klara[k]/100).toFixed(2):""])));
    }catch(e){if(id===requestId.current){setError(e.message);setOpenDays(null);setToday(null);}}
  },[api,selectedDate,token]);
  useEffect(()=>{if(!token)return;setError("");setToday(null);refresh();return()=>{requestId.current++;};},[selectedDate,token,refresh]);
  useEffect(()=>{if(!token)return;const timer=setInterval(()=>refresh(selectedDate,false),20000);return()=>clearInterval(timer);},[refresh,selectedDate,token]);
  async function login(e){
    e.preventDefault();setError("");setBusy(true);
    try{const info=await api("/api/status","GET",undefined,access);if(info.storage!=="sqlite")throw Error("Backend-Version stimmt nicht mit der neuen Anwendung überein.");setSettings(info);setToken(access);setAccess("");}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const run = async (fn,message,{refreshAfter=true}={})=>{
    setBusy(true);setError("");setNotice("");try{await fn();setNotice(message);if(refreshAfter)await refresh(selectedDate,false);}
    catch(e){setError(e.message);await refresh(selectedDate,false);}finally{setBusy(false);}
  };
  const prepare = date => run(()=>api("/api/day/"+date+"/prepare","POST"),"Shopify-Tag vorbereitet. Keine Klara-Buchung erstellt.");
  const ignore = (date,ignored) => run(()=>api("/api/day/"+date+"/ignore","POST",{ignored}),ignored?"Tag ausgeblendet; Daten bleiben gespeichert.":"Tag wieder eingeblendet.");
  const loadHistory = () => run(async()=>{setHistory(await api("/api/days?from="+historyFrom+"&to="+historyTo));setHistoryLoaded(true);},"Historie geladen.",{refreshAfter:false});
  const importJob = settings?.importJob;
  return (
    <div className="min-h-screen bg-emerald-50 flex justify-center">
      <div className="w-full max-w-md px-4 py-6 pb-10">
        <header className="mb-6">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold text-emerald-900">La Profumoteca Sync</h1>
            <span className="text-xs text-emerald-700 bg-emerald-100 px-2 py-1 rounded-full">Shopify → Klara</span>
          </div>
          <p className="text-sm text-emerald-800 mt-1">Automatischer Abgleich von Online-Umsatz und Gutscheinen.</p>
          {token && <button className="mt-2 text-xs underline text-emerald-800" onClick={()=>{setToken("");setToday(null);setOpenDays(null);setAudit([]);setSettings(null);setReference({gross:"",vat:"",giftCards:""});setHistory([]);setHistoryLoaded(false);setShowHistory(false);setCsv("");setCsvName("");setNotice("");setError("");}}>Abmelden</button>}
        </header>
        {error && <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 break-words">{error}</div>}
        {notice && token && <div role="status" className="mb-4 p-3 rounded-xl bg-emerald-100 text-sm text-emerald-900">{notice}</div>}
        {!token ? <section className={panel}>
          <h2 className="text-sm font-semibold text-emerald-900 mb-2">Geschützter Zugriff</h2>
          <form onSubmit={login} className="space-y-3">
            <label className="block text-xs text-emerald-700">Zugangsschlüssel
              <input type="password" autoComplete="current-password" className={input+" mt-1"} value={access} onChange={e=>setAccess(e.target.value)} required />
            </label>
            <button type="submit" disabled={busy||!access} className={primary}>{busy?"Verbinde …":"Anmelden"}</button>
          </form>
        </section> : <>
          <section className="mb-5">
            <div className={panel}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div><h2 className="text-sm font-semibold text-emerald-900">Ausgewählter Tag</h2><p className="text-xs text-emerald-700">{selectedDate}</p></div>
                <span className={"text-xs font-medium px-3 py-1 rounded-full "+statusColor(effective(today))}>{today ? labels[effective(today)] : "Wird geladen …"}</span>
              </div>
              <label className="block text-xs text-emerald-700 mb-3">Datum wählen
                <input type="date" max={yesterday()} value={selectedDate} onChange={e=>e.target.value&&setSelectedDate(e.target.value)} className={input+" mt-1"} />
              </label>
              <div className="grid grid-cols-2 gap-3 mt-2 text-sm">
                {fields.map(([key,label])=><div key={key}><p className="text-emerald-700 text-xs uppercase tracking-wide">{label}</p><p className="font-semibold text-emerald-900">{money(today?.shopify?.[key])}</p></div>)}
                <div><p className="text-xs text-emerald-700 uppercase">Bestellungen</p><p className="font-semibold text-emerald-900">{today?.shopify?.orderCount??"–"}</p></div>
              </div>
              <div className="mt-3 space-y-1 text-xs text-emerald-700">
                <p>Letzte Vorbereitung: {stamp(today?.shopifyAt)}</p>
                <p>Klara-Buchung: <span className="font-semibold">{today?.bookingStatus==="booked"?"gebucht":today?.bookingStatus==="uncertain"||today?.bookingStatus==="reserved"?"manuell prüfen":settings?.klaraConnected?"Vorschau verfügbar – Versand gesperrt":"deaktiviert"}</span></p>
                {today?.ignored&&<p>Tag ausgeblendet. <button className="underline" disabled={busy} onClick={()=>ignore(selectedDate,false)}>Wieder anzeigen</button></p>}
                {today?.error&&<p className="text-red-700">{today.error}</p>}
                {today?.shopify?.warnings?.map(w=><p key={w} className="text-amber-800">{w}</p>)}
                {today?.shopify&&<p>Berechnung nach Bestelldatum, nicht Auszahlungstag. Rückerstattungen und Änderungen separat prüfen.</p>}
              </div>
              <div className="mt-3 space-y-2">
                <button disabled={busy||!selectedDate} onClick={()=>prepare(selectedDate)} className={primary}>{busy?"Bitte warten …":"Shopify-Tagesabschluss vorbereiten"}</button>
                <button disabled={busy||!settings?.klaraConnected||today?.ignored} onClick={()=>run(()=>api("/api/day/"+selectedDate+"/preview","POST"),"Klara-Vorschau erstellt. Keine Buchung ausgelöst.")} className={secondary}>Klara-Buchung prüfen und vorbereiten</button>
                {today?.preview&&<div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900 space-y-2">
                  <p className="font-semibold">Buchungsvorschau (nicht gebucht)</p>
                  {today.preview.expected.map(o=><div key={o.order} className="border-b border-emerald-100 pb-2"><p className="font-semibold">{o.order}</p><p>Soll 1101: {money(o.gross)}</p><p>Haben 3000: {money(o.net)}</p><p>Haben 2200: {money(o.vat)}</p></div>)}
                  <p>Freigabe und MWST-Periodenprüfung erforderlich.</p>
                </div>}
                <button disabled={busy||!settings?.klaraWriteEnabled||!today?.preview||today?.ignored||today?.bookingStatus!=="not_connected"} onClick={()=>{if(window.confirm("Nur diese geprüfte Vorschau tatsächlich in Klara buchen?"))run(()=>api("/api/day/"+selectedDate+"/send","POST",{confirm:true,digest:today.preview.digest}),"Klara-Buchung bestätigt.");}} className={primary}>Tagesabschluss an Klara senden</button>
              </div>
              <div className="mt-4 border-t border-emerald-100 pt-3">
                <button className="w-full text-left text-sm font-semibold text-emerald-900" aria-expanded={showKlara} onClick={()=>setShowKlara(!showKlara)}>Klara-Abgleich {showKlara?"−":"+"}</button>
                {today?.klara&&<div className="mt-2 text-xs text-emerald-900 space-y-2">
                  <div className="grid grid-cols-3 text-emerald-700"><span>Position</span><span className="text-right">Klara</span><span className="text-right">Differenz</span></div>
                  {fields.map(([key,label])=><div key={key} className="grid grid-cols-3 items-center"><span>{label}</span><span className="text-right">{money(today.klara[key])}</span><span className={"text-right "+(today.difference?.[key]?"text-red-700 font-semibold":"")}>{money(today.difference?.[key])}</span></div>)}
                  <p className="text-emerald-700">Differenz = Shopify minus Klara. Referenz: {stamp(today.klaraAt)}</p>
                </div>}
                {showKlara&&<form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();run(()=>api("/api/day/"+selectedDate+"/klara","POST",reference),"Klara-Referenz gespeichert und verglichen.");}}>
                  <p className="text-xs text-emerald-700">Tagesbeträge aus Klara in CHF eingeben. Dies ändert keine Buchung in Klara.</p>
                  {fields.map(([key,label])=><label key={key} className="block text-xs text-emerald-700">{label}<input className={input+" mt-1"} inputMode="decimal" required value={reference[key]} onChange={e=>setReference({...reference,[key]:e.target.value})} placeholder="0.00"/></label>)}
                  <button disabled={busy} className={primary}>Klara-Referenz speichern</button>
                </form>}
              </div>
            </div>
          </section>
          <section className="mb-5 space-y-4">
            <div className={panel}>
              <div className="flex items-center justify-between">
                <div><h2 className="text-sm font-semibold text-emerald-900">Live-Modus</h2><p className="text-xs text-emerald-700">Tagesabschluss automatisch um 02:15 Uhr (Schweiz) vorbereiten.</p></div>
                <button role="switch" aria-label="Automatische Tagesvorbereitung" aria-checked={!!settings?.automatic} disabled={busy||!settings} onClick={()=>run(()=>api("/api/settings/automatic","POST",{enabled:!settings.automatic}),"Automatik gespeichert.")} className={"relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition "+(settings?.automatic?"bg-emerald-500":"bg-slate-300")}><span className={"inline-block h-6 w-6 transform rounded-full bg-white shadow transition "+(settings?.automatic?"translate-x-5":"translate-x-1")}/></button>
              </div>
              <p className="mt-2 text-xs text-emerald-700">Status: <strong>{settings?.automatic?"AKTIV":"INAKTIV"}</strong> • letzte Ausführung: {stamp(settings?.lastAutomatic)}</p>
              {!settings?.shopifyConfigured&&<p className="text-xs text-red-700 mt-2">Shopify-Zugangsdaten fehlen.</p>}
            </div>
            <div className={panel}>
              <h2 className="text-sm font-semibold text-emerald-900 mb-2">Offene Tage</h2>
              {openDays===null?<p className="text-xs text-emerald-700">Status bislang nicht geladen.</p>:openDays.length===0?<p className="text-xs text-emerald-700">Keine gespeicherten offenen Tage. Noch keine Klara-Buchungen über diesen Connector.</p>:<div className="space-y-2 max-h-80 overflow-auto">
                {openDays.map(day=><div key={day.date} className="flex gap-2 items-center justify-between rounded-xl bg-emerald-50 px-3 py-2">
                  <button onClick={()=>setSelectedDate(day.date)} className="text-left"><p className="text-xs font-medium text-emerald-900 underline">{day.date}</p><p className="text-[11px] text-emerald-700">{labels[effective(day)]}</p></button>
                  <div className="flex gap-1"><button disabled={busy} onClick={()=>prepare(day.date)} className="text-[11px] px-2 py-1 rounded-lg bg-emerald-600 text-white disabled:bg-slate-300">Neu laden</button><button disabled={busy} onClick={()=>ignore(day.date,true)} className="text-[11px] px-2 py-1 rounded-lg bg-slate-200 text-slate-800">Ignorieren</button></div>
                </div>)}
              </div>}
            </div>
          </section>
          <section className="mb-5">
            <div className={panel}>
              <h2 className="text-sm font-semibold text-emerald-900 mb-1">Rückwirkender Import 2025</h2>
              <p className="text-xs text-emerald-700 mb-3">Bestellungen 2025 oder einen anderen Zeitraum aus Shopify einsammeln. Bereits vorbereitete Tage bleiben erhalten.</p>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <label className="text-xs text-emerald-700">Von<input type="date" className={input+" mt-1"} value={from} max={yesterday()} onChange={e=>setFrom(e.target.value)}/></label>
                <label className="text-xs text-emerald-700">Bis<input type="date" className={input+" mt-1"} value={to} max={yesterday()} onChange={e=>setTo(e.target.value)}/></label>
              </div>
              {importJob&&<div className="text-xs text-emerald-800 mb-3 space-y-1">
                <p>Zeitraum: {importJob.from} – {importJob.to}</p>
                <progress className="w-full accent-emerald-600" value={importJob.completed} max={importJob.total}/>
                <p>{importJob.completed} von {importJob.total} Tagen • {({running:"Läuft",paused:"Pausiert",completed:"Fertig"})[importJob.state]}</p>
                {importJob.error&&<p className="text-red-700">{importJob.error}</p>}
              </div>}
              <div className="space-y-2">
                <button disabled={busy||importJob?.state==="running"} onClick={()=>run(()=>api("/api/import/run","POST",{from,to}),"Import gestartet bzw. fortgesetzt.")} className={primary}>Daten aus Shopify einsammeln</button>
                <button disabled className={primary} title="Klara-Schreibschnittstelle folgt später">Buchungen 2025 an Klara senden</button>
              </div>
            </div>
          </section>
          <section className="mb-5">
            <div className={panel}>
              <h2 className="text-sm font-semibold text-emerald-900 mb-2">Klara-CSV importieren</h2>
              <p className="text-xs text-emerald-700 mb-2">Pro Tag eine Zeile mit Datum, Bruttoumsatz, MWST und Gutscheinverbindlichkeiten (CHF, ohne Tausendertrennzeichen). Originalexport bei Bedarf auf die Vorlage abbilden. Nur belegte Werte eintragen.</p>
              <a className="text-xs underline text-emerald-800" href={"data:text/csv;charset=utf-8,"+encodeURIComponent("date;gross_chf;vat_chf;gift_cards_chf\n")} download="klara-abgleich-vorlage.csv">CSV-Vorlage herunterladen</a>
              <input aria-label="Klara CSV" type="file" accept=".csv,text/csv" className="block w-full mt-3 text-xs text-emerald-900" onChange={async e=>{const file=e.target.files?.[0];setCsv("");setCsvName("");if(!file)return;if(file.size>150000){setError("Datei ist zu gross.");return;}setCsv(await file.text());setCsvName(file.name);}}/>
              {csvName&&<p className="text-xs mt-2 text-emerald-800">{csvName}</p>}
              <button disabled={busy||!csv} className={primary+" mt-3"} onClick={()=>run(async()=>{const r=await api("/api/klara/import","POST",{csv});setCsv("");setCsvName("");setNotice(r.changed+" geändert, "+r.unchanged+" unverändert.");},"CSV verarbeitet. Nur Abgleichreferenzen wurden gespeichert.")}>CSV importieren</button>
            </div>
          </section>
          <section className="mb-5 space-y-4">
            <div className={panel}>
              <button className="w-full text-left text-sm font-semibold text-emerald-900" aria-expanded={showHistory} onClick={()=>setShowHistory(!showHistory)}>Synchronisationshistorie {showHistory?"−":"+"}</button>
              {showHistory&&<div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2"><label className="text-xs text-emerald-700">Von<input type="date" className={input+" mt-1"} value={historyFrom} onChange={e=>setHistoryFrom(e.target.value)}/></label><label className="text-xs text-emerald-700">Bis<input type="date" className={input+" mt-1"} value={historyTo} onChange={e=>setHistoryTo(e.target.value)}/></label></div>
                <button disabled={busy} className={secondary} onClick={loadHistory}>Historie laden</button>
                {historyLoaded&&history.length===0&&<p className="text-xs text-emerald-700">Keine gespeicherten Daten im Zeitraum.</p>}
                <div className="space-y-2 max-h-80 overflow-auto">{history.map(d=><button key={d.date} onClick={()=>setSelectedDate(d.date)} className="block w-full text-left rounded-lg bg-emerald-50 p-2 text-xs text-emerald-900"><div className="flex justify-between"><strong>{d.date}</strong><span>{money(d.shopify?.gross)}</span></div><div>{labels[effective(d)]}{d.ignored?" • Ausgeblendet":""}</div></button>)}</div>
              </div>}
            </div>
            <div className={panel}>
              <button className="w-full text-left text-sm font-semibold text-emerald-900" aria-expanded={showAudit} onClick={()=>setShowAudit(!showAudit)}>Buchungs- und Fehlerprotokoll {showAudit?"−":"+"}</button>
              {showAudit&&<div className="mt-3 max-h-80 overflow-auto space-y-2">{audit.length===0?<p className="text-xs text-emerald-700">Noch keine Protokolleinträge.</p>:audit.map(a=><div key={a.id} className="p-2 rounded-lg bg-emerald-50 text-xs text-emerald-900"><p className="font-semibold">{auditLabels[a.action]||a.action}</p><p>{stamp(a.at)} {a.date&&" • "+a.date}</p>{a.detail?.message&&<p className="text-red-700">{a.detail.message}</p>}</div>)}</div>}
            </div>
          </section>
          <section>
            <div className={panel}>
              <h2 className="text-sm font-semibold text-emerald-900 mb-2">Einstellungen / Info</h2>
              <div className="text-xs text-emerald-800 space-y-1">
                <p className="font-semibold">Vorgesehene Konten (unverändert):</p><p>Umsatzkonto: 3000</p><p>MWST 8.1%: 2200</p><p>Gutscheinverbindlichkeiten: 2030</p><p>Forderungen Karten / Online: 1101</p>
                <p className="mt-2 text-[11px] text-emerald-700">Zahlungseingänge und Gebühren werden weiterhin direkt in Klara über den Kontoabgleich erfasst. Klara-Schreibzugriff noch deaktiviert.</p>
              </div>
            </div>
          </section>
        </>}
      </div>
    </div>
  );
}
export default App;
