// Headless-Smoke-Test der App (jsdom). Aufruf: node smoke_test.js  (aus fitness-app/ heraus)
//
// STAND 09.12.2026: Dezember-Zyklus W35-40 mit Haltungsblock Di/Do/Sa (Kopfvorhaltung), Feiertagsluecken
// (23.-26.12., 29.12.-01.01.), Chest-Press optional, Floor Press 2x23. W31-34 bleiben als Historie.
// Zeitmodell kennt jetzt Halten/Dehnen ('30 s halten', je Seite doppelt). Fassung vom 05.11. liegt als
// smoke_test.november.bak.js im Projektordner.
//
// STAND 05.11.2026: November-Zyklus W31-34 (6-8 Wdh., Kurzhanteln und Langhantel nacheinander, Scheiben
// 2x10/8x5/17x2/4x0,5, Kurzhantel max. 30 kg). W27-29 bleiben als Historie. Neu getestet: verschobene
// Einheiten ("Diese Einheit an diesem Tag machen"). Die Fassung vom 15.10. liegt als
// smoke_test.oktober-freitag.bak.js im Projektordner.
//
// STAND 15.10.2026: Umstellung ab W27 auf KRAFT NUR FREITAG + Samstag (Treppe, Liegestuetz, Face Pull).
// W26 (Di/Do/Sa) und W27 Di bleiben als trainierte Historie im Plan. Teil 1 prueft die neue Struktur,
// das Zeitmodell kennt jetzt den Freitag (Weg Dachgeschoss -> Keller, Weste, Langhantel-Umbau).
// Die Fassung vom 03.10. liegt als smoke_test.oktober-vor-freitag.bak.js daneben.
//
// STAND 03.10.2026 auf den Oktober-Zyklus (W26-29, Brustzerrung-Wiedereinstieg) umgestellt.
// Teil 1 prueft jetzt den Stufenplan fuer die Brust; Zeitmodell um Isometrie, Weste-Squat und
// wochenabhaengige Zuschlaege (Kasten nur mit Klimmzug, Scheibenwechsel nur mit Floor Press) erweitert.
// Die September-Fassung liegt als smoke_test.september.bak.js daneben.
//
// STAND 28.08.2026 auf den September-Zyklus (W21-24) umgestellt; Teil 1 um Klimmzug,
// Face Pull, Treppen-Weste und die Physio-Warm-up-Uebungen erweitert.
// STAND 16.08.2026 neu geschrieben. Der alte Test stammte aus dem Juli-Zyklus und pruefte
// Uebungen, die es nicht mehr gibt (einarmiges KB-Rudern, Pallof als C1, Wochen 12-15).
// Er schlug schon vor jeder Aenderung 15x fehl und war damit wertlos.
const { JSDOM } = require("jsdom");
const fs = require("fs");

const html = fs.readFileSync("index.html", "utf8");
const planRaw = fs.readFileSync("plan.json", "utf8");
const plan = JSON.parse(planRaw);

const dom = new JSDOM(html, {
  runScripts: "dangerously",
  url: "https://example.github.io/fitness-app/",
  beforeParse(win) {
    win.fetch = async (url) => {
      if (String(url).includes("plan.json"))
        return { ok: true, json: async () => JSON.parse(planRaw) };
      return { ok: false, status: 404, text: async () => "nf" };
    };
    win.AudioContext = class { resume(){} get currentTime(){return 0}
      createOscillator(){ return {type:"",frequency:{value:0},connect(){return this},start(){},stop(){}} }
      createGain(){ return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){return this}} }
      get destination(){ return {} } };
    win.HTMLDialogElement.prototype.showModal = function(){ this.open = true; };
    win.HTMLDialogElement.prototype.close = function(){ this.open = false; };
  },
});

const w = dom.window, d = w.document;
const fails = [];
const check = (name, cond, detail) => {
  console.log((cond ? "PASS" : "FAIL") + "  " + name + (!cond && detail !== undefined ? "  -> " + detail : ""));
  if (!cond) fails.push(name);
};
const goto = (iso) => { const p = d.querySelector("#datePick"); p.value = iso; p.dispatchEvent(new w.Event("change")); };

/* =================================================================
   TEIL 1 - Planinhalt (unabhaengig von der App)
   ================================================================= */
const all = plan.sessions.flatMap(s => s.blocks.flatMap(b => b.exercises.map(e => ({s, b, e}))));
const sid = (s) => `${s.week}${s.day}`;
const NEU = plan.sessions.filter(s => s.week >= 35);
const fr = NEU.filter(s => s.day === "Fr");
const saNeu = NEU.filter(s => s.day === "Sa");
const hb = NEU.filter(s => s.day === "Di" || s.day === "Do");
const ORDER = "31Fr,31Sa,32Fr,32Sa,33Fr,33Sa,34Fr,34Sa,35Do,35Fr,35Sa,36Di,36Do,36Fr,36Sa,37Di,37Fr,38Sa,39Di,39Do,39Fr,39Sa,40Di,40Do,40Fr,40Sa";
check("26 Sessions (W31-34 Historie + W35-40)", plan.sessions.length === 26, plan.sessions.length);
check("Reihenfolge der Sessions inkl. Feiertagsluecken", plan.sessions.map(sid).join(",") === ORDER, plan.sessions.map(sid).join(","));
check("Wochen 31-40", JSON.stringify(plan.meta.weeks) === "[31,32,33,34,35,36,37,38,39,40]", JSON.stringify(plan.meta.weeks));
check("Anker week12Monday = 2026-06-29", plan.meta.week12Monday === "2026-06-29", plan.meta.week12Monday);
check("Trainingstage Di, Do, Fr, Sa", JSON.stringify(plan.meta.trainingDays) === '["Di","Do","Fr","Sa"]', JSON.stringify(plan.meta.trainingDays));
check("Historie W34 Fr unveraendert (Floor Press 2x24, RDL 61,8, Chest-Press)",
  (() => { const t = JSON.stringify(plan.sessions.find(x => sid(x) === "34Fr")); return /2x24 kg gesamt/.test(t) && /61,8 kg gesamt/.test(t) && /Chest-Press/.test(t); })());

const perSideWU = plan.sessions.flatMap(s => s.warmup.filter(x => x.perSide).map(x => `W${s.week}${s.day}:${x.name}`));
check("Warm-up: keine 'je Seite'-Uebung", perSideWU.length === 0, perSideWU.join(", "));

const westeKonflikt = [];
plan.sessions.forEach(s => s.blocks.forEach(b => {
  if (b.exercises.length < 2) return;
  const mit = b.exercises.filter(e => /Gewichtsweste/i.test(e.resistance || "")).length;
  if (mit > 0 && mit < b.exercises.length) westeKonflikt.push(`W${s.week} ${s.day} ${b.block}`);
}));
check("Gewichtsweste: im Paar entweder beide oder keine", westeKonflikt.length === 0, westeKonflikt.join(", "));
check("Weste W35-40: nur 15 kg (ein Gewicht pro Woche)",
  NEU.every(s => [...JSON.stringify(s.blocks).matchAll(/Gewichtsweste (\d+) kg/g)].every(m => m[1] === "15")));

const codeKollision = [];
plan.sessions.forEach(s => {
  const codes = s.blocks.flatMap(b => b.exercises.map(e => e.code));
  if (new Set(codes).size !== codes.length) codeKollision.push(`W${s.week} ${s.day}: ${codes.join(",")}`);
});
check("Uebungscodes je Session eindeutig", codeKollision.length === 0, codeKollision.join(" | "));

/* ---- FREITAG W35-40 ---- */
const FR_CODES = "A1 Klimmzug|A2 Kraniozervikale|B1 Kurzhantel-Squat|B2 Band Lateral|C1 Kurzhantel Floor|C2 Band Face Pull|D1 Langhantel Romanian|E1 Langhantel-Rudern";
check("Fr: W35, W36, W37 (am 26./27.12.), W39, W40", fr.map(s => s.week).join(",") === "35,36,37,39,40", fr.map(s => s.week).join(","));
check("Fr: Bloecke A-E, Chest-Press nicht mehr Pflicht", fr.every(s => {
  const t = s.blocks.flatMap(b => b.exercises.map(e => e.code + " " + e.name));
  return t.length === 8 && t.every((x, i) => x.startsWith(FR_CODES.split("|")[i])); }),
  fr.map(s => s.blocks.flatMap(b => b.exercises.map(e => e.code)).join(",")).join(" / "));
check("Fr: Chest-Press und Curl im Optional", fr.every(s => /Chest-Press/.test(s.optional.text) && /Curl/.test(s.optional.text)));
check("Fr: Block 1 im Dachgeschoss, Block 2 im Keller",
  fr.every(s => /DACHGESCHOSS/.test(s.blocks[0].note) && /KELLER/.test(s.blocks[1].note)));
check("Fr: Kurzhanteln nur Bloecke 2-3, Langhantel nur Bloecke 4-5", fr.every(s => s.blocks.every((b, i) =>
  b.exercises.every(e => (/je Hantel/.test(e.resistance) ? (i === 1 || i === 2) : true) &&
                         (/Langhantel [\d,]+ kg/.test(e.resistance) ? (i === 3 || i === 4) : true)))));
check("Fr: Block 4 sagt 'Kurzhanteln ABRAEUMEN'", fr.every(s => /ABRAEUMEN/.test(s.blocks[3].note)));
check("Fr: Weste 15 kg in Block 2, Block 3 ohne Weste und 'Weste AUSZIEHEN'",
  fr.every(s => s.blocks[1].exercises.every(e => /Gewichtsweste 15 kg/.test(e.resistance)) &&
    !s.blocks[2].exercises.some(e => /Gewichtsweste/.test(e.resistance)) && /Weste AUSZIEHEN/.test(s.blocks[2].note)));
check("Fr: Warm-up = volles Kraft-Warm-up mit Physio 1 + 2, 30,30,30,30,45,60 s",
  fr.every(s => s.warmup.map(x => x.seconds).join(",") === "30,30,30,30,45,60" &&
    s.warmup.some(x => /Physio 1/.test(x.name)) && s.warmup.some(x => /Physio 2/.test(x.name))));

const nw = (re) => all.filter(x => NEU.includes(x.s) && re.test(x.e.name));
const fmt = (re, rx) => nw(re).map(x => (x.e.resistance.match(rx) || [])[1]).join("/");
check("Squat, Floor Press, RDL, Rudern: 6-8 Wdh.", nw(/Kurzhantel-Squat|Floor Press|Romanian|Langhantel-Rudern/).every(x => x.e.targetReps === "6-8"));
check("KH-Squat 2x30 + Weste 15, 4 Saetze, 4 s, Zughilfen", fmt(/Kurzhantel-Squat/, /^2x(\d+) kg/) === "30/30/30/30/30" &&
  nw(/Kurzhantel-Squat/).every(x => x.e.sets === 4 && /4 s exzentrisch/.test(x.e.resistance) && /ZUGHILFEN/.test(x.e.resistance)));
check("Kein Kurzhantel ueber 30 kg (Herstellergrenze)", all.every(x => { const m = x.e.resistance.match(/^2x(\d+) kg/); return !m || +m[1] <= 30; }));
check("Floor Press 2x23/23/23/23/24, W40 nur nach 8/8/8", fmt(/Floor Press/, /^2x(\d+) kg/) === "23/23/23/23/24" &&
  /NUR nach 8\/8\/8/.test(nw(/Floor Press/)[4].e.resistance), fmt(/Floor Press/, /^2x(\d+) kg/));
check("RDL 63,8/65,8/65,8/63,8/65,8, Steigerung nur bedingt", fmt(/Romanian/, /Langhantel ([\d,]+) kg/) === "63,8/65,8/65,8/63,8/65,8" &&
  nw(/Romanian/).filter(x => /Langhantel 65,8/.test(x.e.resistance)).every(x => /NUR (nach|wenn)/.test(x.e.resistance)), fmt(/Romanian/, /Langhantel ([\d,]+) kg/));
check("Rudern 54,8/54,8/54,8/54,8/55,8, 3 s hoch / 3 s exzentrisch", fmt(/Langhantel-Rudern/, /Langhantel ([\d,]+) kg/) === "54,8/54,8/54,8/54,8/55,8" &&
  nw(/Langhantel-Rudern/).every(x => /3 s hoch, 3 s exzentrisch/.test(x.e.resistance)), fmt(/Langhantel-Rudern/, /Langhantel ([\d,]+) kg/));
const klimm = nw(/Klimmzug/);
check("Klimmzug 3x8 mit 7/7/7/7/8 s, Kasten, kein Hochziehen",
  klimm.map(x => `${x.e.sets}x${x.e.targetReps}/${(x.e.resistance.match(/(\d) s kontrolliert/)||[])[1]}`).join(",") === "3x8/7,3x8/7,3x8/7,3x8/7,3x8/8" &&
  klimm.every(x => /NICHT hochspringen/.test(x.e.resistance) && /KEIN Hochziehen/.test(x.e.resistance)));
check("Face Pull ORANGE (nie ROT/DUNKELGRUEN), Ellbogen auf Schulterhoehe",
  nw(/Face Pull/).every(x => /Band ORANGE/.test(x.e.resistance) && !/ROT|DUNKELGRUEN/.test(x.e.resistance) && /Schulterhoehe/.test(x.e.resistance)));
check("Seitheben GELB", nw(/Lateral Raise/).every(x => /GELB/.test(x.e.resistance)));
check("Bandfarbe immer mit Farbnamen (nie nur 'gruen')", all.every(x => !/Band gruen|Band GRUEN/i.test(x.e.resistance)));
check("BRUST-Schmerzregel in jedem Block mit Brustarbeit", nw(/Floor Press|Liegestütz|Klimmzug/).every(x => /BRUST RECHTS/.test(x.b.note)));

/* ---- SAMSTAG ---- */
check("Sa: W35, W36, W38, W39, W40", saNeu.map(s => s.week).join(",") === "35,36,38,39,40", saNeu.map(s => s.week).join(","));
check("Sa: Treppe | Liegestuetz + Face Pull | Flexion + Nacken | Brustdehnung",
  saNeu.every(s => s.blocks.length === 4 && /Treppen/.test(s.blocks[0].exercises[0].name) &&
    /Liegestütz/.test(s.blocks[1].exercises[0].name) && /Face Pull/.test(s.blocks[1].exercises[1].name) &&
    /Kraniozervikale/.test(s.blocks[2].exercises[0].name) && /Nackenstrecker/.test(s.blocks[2].exercises[1].name) &&
    /Brustdehnung/.test(s.blocks[3].exercises[0].name)));
const tr = nw(/Treppen-Aufstieg/);
check("Treppen 14/14/12/13/14, Weste 15 kg, Zielband 159-168", tr.map(x => x.e.sets).join(",") === "14,14,12,13,14" &&
  tr.every(x => /Gewichtsweste 15 kg/.test(x.e.resistance) && /159-168 bpm/.test(x.e.resistance)), tr.map(x => x.e.sets).join(","));
const liege = nw(/Liegestütz/);
check("Liegestuetz voll 3x10, 6 s (W38 5 s), KEIN Hochdruecken",
  liege.map(x => (x.e.resistance.match(/(\d) s ablassen/)||[])[1]).join(",") === "6,6,5,6,6" &&
  liege.every(x => x.e.sets === 3 && x.e.targetReps === "10" && /KEIN Hochdrücken/.test(x.e.resistance) && !/Knien/.test(x.e.name)));

/* ---- HALTUNGSBLOCK (Frank 08./09.12.2026) ---- */
check("Haltungsblock Di/Do: 35Do,36Di,36Do,37Di,39Di,39Do,40Di,40Do", hb.map(sid).join(",") === "35Do,36Di,36Do,37Di,39Di,39Do,40Di,40Do", hb.map(sid).join(","));
check("Di/Do: kein Warm-up, Block 1 Flexion + Nacken, Block 2 Brustdehnung",
  hb.every(s => s.warmup.length === 0 && s.blocks.length === 2 &&
    s.blocks[0].exercises.map(e => e.code + " " + e.name.split(" ")[0]).join(",") === "A1 Kraniozervikale,A2 Nackenstrecker-Dehnung" &&
    s.blocks[1].exercises.map(e => e.code + " " + e.name.split(" ")[0]).join(",") === "B1 Brustdehnung"));
const flex = nw(/Kraniozervikale/);
check("Flexion 4x/normale Woche (W36: Di, Do, Fr, Sa), immer 2x10 a 10 s",
  flex.filter(x => x.s.week === 36).length === 4 && flex.every(x => x.e.sets === 2 && x.e.targetReps === "10" && /10 s halten/.test(x.e.detail)));
check("Flexion: Kopfhoehe = Gesicht waagerecht, keine 'Handtuchrolle' mehr",
  flex.every(x => /Stirn und Kinn waagerecht/.test(x.e.resistance) && !/Handtuchrolle/.test(x.e.resistance)) &&
  /tiefer ist NICHT schwerer|Tiefer ist NICHT schwerer/i.test(flex[0].e.description));
const nack = nw(/Nackenstrecker/), brd = nw(/Brustdehnung/);
check("Dehnungen 3x/normale Woche (W36: Di, Do, Sa)", nack.filter(x => x.s.week === 36).length === 3 && brd.filter(x => x.s.week === 36).length === 3);
check("Nackendehnung 2x30 s, keine Haende hinter dem Kopf", nack.every(x => x.e.sets === 2 && /30 s halten/.test(x.e.detail) && /KEINE Haende hinter dem Kopf/.test(x.e.resistance)));
check("Brustdehnung 2x30 s je Seite, Ellbogen UNTER Schulterhoehe, Ampel",
  brd.every(x => x.e.sets === 2 && x.e.perSide && /30 s halten/.test(x.e.detail) && /UNTER Schulterhoehe/.test(x.e.resistance) && /Schmerz-Ampel/.test(x.e.resistance)));
check("Haltungsuebungen haben Beschreibung (Harman/ACSM)", nack.concat(brd).every(x => /Harman/.test(x.e.description) && /ACSM/.test(x.e.description)));
check("Progression W35 nennt Basisfoto, W40 Kontrollfoto und Auswertung",
  /BASISFOTO/.test(plan.progression.W35) && /KONTROLLFOTO/.test(plan.progression.W40) && /AUSWERTUNG/.test(plan.progression.W40));

/* ---- ZEITBUDGET (Franks Regel 28.08.2026) -------------------------------
   normale Wdh. = 3 s | Exzentrik t s = 4 + t | exzentrisch-only: Liegestuetz t + 4, Klimmzug t + 8
   Treppen = 54,7 s je Auf-/Abstieg (gemessen 27.08.2026) | Wechsel im Paar +8 s | Blockwechsel +40 s
   FREITAG zusaetzlich: Kasten 30 s, Weg Dachgeschoss -> Keller 45 s (Frank: 90 s hin und zurueck),
   Weste anlegen 30 s, Langhantel RDL -> Rudern umbauen 30 s, Goblet-Finish 30 + 2x10x7 + 60 s.
   AB W31: Weste aus + Kurzhanteln umstecken 60 s, Kurzhanteln abraeumen + Langhantel laden 90 s.
   Freitag hat kein Zeitlimit (Frank 15.10.2026) - die Grenze 65 min ist nur ein Plausibilitaetsanker. */
const NORM = 3, SWITCH = 8, BLOCK = 40, TREPPE = 54.7;
const BUDGET = { Di: 45 * 60, Do: 45 * 60, Sa: 45 * 60, Fr: 65 * 60 };
const HB_MAX = 10 * 60;  // Haltungsblock Di/Do: Zusage an Frank ca. 8 min
const tempoOf = (r) => { const m = (r || "").match(/(\d+)\s*s\s*(exzentrisch|kontrolliert ablassen|ablassen)/); return m ? +m[1] : 0; };
const oberReps = (t) => { const m = String(t || "").match(/(\d+)\s*$/); return m ? +m[1] : 1; };
function repSeconds(e) {
  const t = tempoOf(e.resistance);
  const hold = (String(e.detail || "").match(/(\d+)\s*s halten/) || [])[1];
  if (hold) return +hold * (e.perSide ? 2 : 1);   // Halten/Dehnen: Haltezeit x Wdh., je Seite doppelt
  if (/Kraniozervikale/.test(e.name)) return 10;
  if (/Isometrisch/.test(e.name)) return 10;
  if (/Klimmzug/.test(e.name)) return t + 8;
  if (/Liegestütz/.test(e.name)) return t + 4;
  return t ? 4 + t : NORM;
}
function posten(s) {
  const out = [["Warm-up (+20 s Umbau)", s.warmup.reduce((a, x) => a + x.seconds * (x.perSide ? 2 : 1), 0) + 20]];
  s.blocks.forEach((b, i) => {
    const add = i > 0 ? BLOCK : 0;
    const pause = (String(b.pause).match(/(\d+)\s*s/) || [0, 45])[1] * 1;
    const names = b.exercises.map(e => e.name.split(" (")[0]).join(" + ");
    if (b.exercises.some(e => /Treppen-Aufstieg/.test(e.name))) {
      out.push([`${b.block}: ${names} (${b.exercises[0].sets}x) + 3 min Gehpause`, b.exercises[0].sets * TREPPE + 180 + add]);
      return;
    }
    const work = b.exercises.map(e => oberReps(e.targetReps) * repSeconds(e));
    let t;
    if (b.exercises.length > 1) {
      const totalWork = b.exercises.reduce((a, e, k) => a + e.sets * work[k], 0);
      const nSets = b.exercises.reduce((a, e) => a + e.sets, 0);
      t = totalWork + (nSets - 1) * (pause + SWITCH);
    } else {
      t = b.exercises[0].sets * work[0] + (b.exercises[0].sets - 1) * pause;
    }
    out.push([`${b.block}: ${names}` + (add ? " (inkl. 40 s Blockwechsel)" : ""), t + add]);
  });
  const ex = s.blocks.flatMap(b => b.exercises.map(e => e.name)).join("|");
  if (/Klimmzug/.test(ex)) out.push(["Kasten stellen", 30]);
  if (s.day === "Di" && /Floor Press/.test(ex)) out.push(["Scheibenwechsel Squat -> Floor Press", 30]);
  if (s.day === "Do" && /Romanian/.test(ex)) out.push(["Scheibenwechsel Rudern -> RDL", 60]);
  if (s.day === "Fr") {
    out.push(["Weg Dachgeschoss -> Keller", 45]);
    out.push(["Gewichtsweste anlegen (Block 2)", 30]);
    if (s.week >= 31) {
      out.push(["Weste aus + Kurzhanteln umstecken (Block 3)", 60]);
      out.push(["Kurzhanteln abraeumen + Langhantel auf RDL laden (Block 4)", 90]);
    }
    out.push(["Langhantel umbauen RDL -> Rudern", 30]);
  }
  const ft = (s.finish && s.finish.text) || "";
  if (/Goblet/.test(ft)) out.push(["Finish: Weste anlegen + Goblet 2x10 a 7 s + Pause", 30 + 2 * 10 * 7 + 60]);
  else if (/Weste-Squat/.test(ft)) out.push(["Finish: Weste anlegen + Weste-Squat 2x12 a 7 s + Pause", 30 + 2 * 12 * 7 + 60]);
  return out;
}
const sessionSeconds = (s) => posten(s).reduce((a, p) => a + p[1], 0);
const mmss = (x) => `${Math.floor(x/60)}:${String(Math.round(x)%60).padStart(2,"0")}`;
const zeiten = plan.sessions.map(s => ({ id: `W${s.week} ${s.day}`, day: s.day, sec: Math.round(sessionSeconds(s)) }));
const zuLang = zeiten.filter(x => x.sec > BUDGET[x.day]);
check("Keine Einheit ueber ihrem Rahmen (Di/Do/Sa 45 min, Fr 65 min)", zuLang.length === 0,
  zuLang.map(x => `${x.id} ${mmss(x.sec)}`).join(", "));
check("Haltungsblock Di/Do hoechstens 10 min", zeiten.filter(x => x.day === "Di" || x.day === "Do").every(x => x.sec <= HB_MAX),
  zeiten.filter(x => x.day === "Di" || x.day === "Do").map(x => `${x.id} ${mmss(x.sec)}`).join(", "));
console.log("      Dauer je Einheit: " + zeiten.map(x => `${x.id} ${mmss(x.sec)}`).join(" | "));
if (process.env.POSTEN) plan.sessions.forEach(s => posten(s).forEach(p => console.log(`POSTEN\tW${s.week} ${s.day}\t${p[0]}\t${mmss(p[1])}`)));

// Lasten muessen aus dem Scheibeninventar baubar sein (ab 05.11.2026: 2x10, 8x5, 17x2, 4x0,5 kg)
// Kurzhantel-Paar: je Scheibensorte 4 Stueck -> je Seite max 0x10, 2x5, 4x2, 1x0,5; Herstellergrenze 30 kg.
const proSeite = new Set();
for (let a=0;a<=1;a++) for (let b=0;b<=4;b++) for (let c=0;c<=8;c++) for (let e=0;e<=2;e++)
  proSeite.add(10*a + 5*b + 2*c + 0.5*e);
const lhBaubar = new Set([...proSeite].map(x => +(7.8 + 2*x).toFixed(1)));
const khProSeite = new Set();
for (let b=0;b<=2;b++) for (let c=0;c<=4;c++) for (let e=0;e<=1;e++) khProSeite.add(5*b + 2*c + 0.5*e);
const khBaubar = new Set([...khProSeite].map(x => +(2 + 2*x).toFixed(1)).filter(x => x <= 30));
const lastFehler = [];
plan.sessions.forEach(s => s.blocks.forEach(b => b.exercises.forEach(e => {
  const r = e.resistance || "";
  let m = r.match(/Langhantel ([\d,]+) kg gesamt/);
  if (m) { const v = +m[1].replace(",", "."); if (!lhBaubar.has(v)) lastFehler.push(`W${s.week} ${s.day} LH ${v}`); }
  m = r.match(/^2x([\d,]+) kg gesamt je Hantel/);
  if (m) { const v = +m[1].replace(",", "."); if (!khBaubar.has(v)) lastFehler.push(`W${s.week} ${s.day} KH ${v}`); }
})));
check("Alle Lasten baubar", lastFehler.length === 0, lastFehler.join(", "));
// Gesamtgewicht und Scheibenaufteilung muessen zusammenpassen (ab W31)
const aufteilung = [];
nw(/./).forEach(x => {
  const r = x.e.resistance || "";
  let m = r.match(/^2x([\d,]+) kg gesamt je Hantel \(Stange 2 kg \+ je Seite ([^)]+)\)/) ||
          r.match(/Langhantel ([\d,]+) kg gesamt \(Stange 7,8 kg \+ je Seite ([^)]+)\)/);
  if (!m) return;
  const seite = m[2].split("+").reduce((a, t) => { const k = t.trim().match(/(\d+)x([\d,]+)/); return a + (+k[1]) * (+k[2].replace(",", ".")); }, 0);
  const stange = /je Hantel/.test(r) ? 2 : 7.8;
  if (Math.abs(stange + 2 * seite - +m[1].replace(",", ".")) > 0.01) aufteilung.push(`W${x.s.week} ${x.e.name}: ${m[1]} vs ${(stange + 2*seite).toFixed(1)}`);
});
check("Scheibenaufteilung ergibt das angegebene Gesamtgewicht", aufteilung.length === 0, aufteilung.join(" | "));

const badUrl = plan.exercises.filter(e => e.video && !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(e.video))
  .map(e => `${e.name} -> ${e.video}`);
check("Alle Video-URLs wohlgeformt", badUrl.length === 0, badUrl.join(" | "));
check("Jede Uebung ab W35 hat eine Beschreibung", nw(/./).every(x => !!x.e.description),
  nw(/./).filter(x => !x.e.description).map(x => x.e.name).join(", "));

const ueber90 = plan.sessions.flatMap(s => s.blocks.flatMap(b => b.exercises))
  .filter(e => /Overhead|Schulterdrücken|Frontheben|Schrägbank/i.test(e.name)).map(e => e.name);
check("Kein Ueberkopfdruecken / Frontheben", ueber90.length === 0, ueber90.join(", "));
check("meta.rules nennt die Physio-Ausnahme",
  /Physio verordneten/.test(plan.meta.rules) && /Schmerz-Ampel/.test(plan.meta.rules), plan.meta.rules);


/* =================================================================
   TEIL 2 - App-Verhalten
   ================================================================= */
setTimeout(() => {
  const host = () => d.querySelector("#blocksHost").textContent;
  const label = () => d.querySelector("#sessionLabel").textContent;
  const keine = () => !d.querySelector("#noSession").classList.contains("hidden");

  // Historie bleibt aufrufbar
  goto("2026-12-04");
  check("04.12.2026 = Fr W34 (Historie)", label().includes("Fr") && label().includes("34"), label());
  goto("2026-12-08");
  check("Di 08.12.2026: keine Einheit (Zyklus startet Do 10.12.)", keine());

  goto("2026-12-10");
  check("Do 10.12.2026 = Do W35 (Haltungsblock)", label().includes("Do") && label().includes("35"), label());
  check("Do 10.12.: Codes A1,A2,B1", [...d.querySelectorAll(".excode")].map(x => x.textContent).join(",") === "A1,A2,B1");
  check("Do 10.12.: Warm-up leer, Timer stuerzt nicht ab", d.querySelectorAll("#warmupList li").length === 0 &&
    w.eval("buildTimerQueue(currentSession)").length === 0);
  check("Do 10.12.: Ausstattung nennt Haltungsblock, nicht 'Langhantel-Tag'",
    d.querySelector("#equipList").textContent.includes("Haltungsblock") && !d.querySelector("#equipList").textContent.includes("Langhantel-Tag"));
  check("Do 10.12.: Brustdehnung 'je Seite'", host().includes("Brustdehnung") && /Seite/i.test(host()));

  goto("2026-12-11");
  check("Fr 11.12.2026 = Fr W35", label().includes("Fr") && label().includes("35"), label());
  check("Fr W35: Codes A1,A2,B1,B2,C1,C2,D1,E1", [...d.querySelectorAll(".excode")].map(x => x.textContent).join(",") === "A1,A2,B1,B2,C1,C2,D1,E1");
  check("Fr W35: Floor Press 2x23, RDL 63,8", host().includes("2x23 kg gesamt je Hantel") && host().includes("Langhantel 63,8 kg"));
  check("Fr W35: Chest-Press im Optional", d.querySelector("#finishCard").textContent.includes("Chest-Press"));
  check("Fr W35: Ausstattung nennt ABRÄUMEN", d.querySelector("#equipList").textContent.includes("ABRÄUMEN"));
  const setCodes = [...d.querySelectorAll(".setrow")].map(r => r.dataset.code);
  check("Gerenderte Set-Zeilen eindeutig", new Set(setCodes).size === setCodes.length, setCodes.join(","));
  check("Warm-up Fr: 6 Eintraege", d.querySelectorAll("#warmupList li").length === 6);

  goto("2026-12-12");
  check("Sa 12.12.2026 = Sa W35, 14 Treppen-Felder", label().includes("35") && d.querySelectorAll('.setrow[data-code="A1"] input[data-set]').length === 14);
  check("Sa W35: Haltungsblock sichtbar (C1, C2, D1)", ["C1","C2","D1"].every(c => d.querySelector(`.setrow[data-code="${c}"]`)));
  check("Sa W35: Ausstattung nennt Treppenhaus", d.querySelector("#equipList").textContent.includes("Treppenhaus"));

  // Feiertage
  goto("2026-12-22");
  check("Di 22.12. = Haltungsblock W37", label().includes("Di") && label().includes("37"), label());
  ["2026-12-24","2026-12-26","2026-12-27","2026-12-29","2026-12-31","2027-01-01"].forEach(dt => {
    goto(dt); check(`${dt}: kein Training (Feiertage)`, keine());
  });
  // Weihnachts-Freitag: geplant 25.12., gemacht am So 27.12. (Frank 09.12.2026)
  goto("2026-12-25");
  check("Fr 25.12. = Fr W37 (Platzhalter fuer 26./27.12.)", label().includes("Fr") && label().includes("37"), label());
  goto("2026-12-27");
  const optsX = [...d.querySelectorAll("#moveSelect option")].map(o => o.value);
  check("So 27.12.: Fr W37 steht zur Auswahl", optsX.includes("37|Fr"), optsX.slice(0,4).join(","));
  d.querySelector("#moveSelect").value = "37|Fr";
  d.querySelector("#btnMoveHere").click();
  check("So 27.12.: zeigt Fr W37 (verschoben)", label().includes("37") && label().includes("verschoben"), label());
  const eX = w.eval("collectEntry()");
  check("So 27.12.: Log unter 2026-12-27 mit Woche 37 / Fr", eX.date === "2026-12-27" && eX.week === 37 && eX.day === "Fr", JSON.stringify([eX.date, eX.week, eX.day]));
  w.localStorage.removeItem("ffp_moved_2026-12-27"); w.localStorage.removeItem("ffp_draft_2026-12-27");
  goto("2027-01-01");
  check("01.01.2027: Hinweis nennt naechste Einheit Sa 02.01.2027", d.querySelector("#noSessionMsg").textContent.includes("02.01.2027"),
    d.querySelector("#noSessionMsg").textContent);
  goto("2027-01-02");
  check("Sa 02.01.2027 = Sa W38, 12 Treppen-Felder", label().includes("38") && d.querySelectorAll('.setrow[data-code="A1"] input[data-set]').length === 12);
  goto("2027-01-08");
  check("Fr 08.01.2027 = Fr W39", label().includes("Fr") && label().includes("39"), label());
  goto("2027-01-16");
  check("Sa 16.01.2027 = Sa W40 (letzte Einheit)", label().includes("Sa") && label().includes("40"), label());

  // Reps eintragen und einsammeln
  goto("2026-12-10");
  const inp = d.querySelector('.setrow[data-code="A1"] input[data-set="0"]');
  inp.value = "10"; inp.dispatchEvent(new w.Event("input"));
  const entry = w.eval("collectEntry()");
  check("collectEntry Do: A1 = Flexion, Woche 35, Tag Do", entry.entries.A1 && /Kraniozervikale/.test(entry.entries.A1.name) &&
    entry.week === 35 && entry.day === "Do", JSON.stringify([entry.week, entry.day]));
  w.localStorage.removeItem("ffp_draft_2026-12-10");

  // "Letztes Mal" ueber den Namen, auch wenn die Flexion frueher freitags unter A2 lief
  w.eval(`LOGS["2026-12-04"] = {date:"2026-12-04", week:34, day:"Fr", entries:{
            A2:{name:"Kraniozervikale Flexion", reps:["10","10"], note:""}}};`);
  const lr = JSON.parse(w.eval(`JSON.stringify(lastResult("A1","Do",35,"Kraniozervikale Flexion"))`));
  check("lastResult Do A1 findet Fr-A2 vom 04.12.", lr && lr.date === "2026-12-04", JSON.stringify(lr));

  // Verschieben: Freitag am Donnerstag
  goto("2026-12-17");
  check("Do 17.12. = Haltungsblock W36", label().includes("Do") && label().includes("36"), label());

  // Regressionstest zum Datenverlust vom 06./11./13.08.2026
  goto("2026-12-11");
  w.eval(`
    currentSession = JSON.parse(JSON.stringify(currentSession));
    currentSession.blocks[1].exercises[0].code = "A1";
    renderBlocks(currentSession);
  `);
  const rows = [...d.querySelectorAll('.setrow[data-code="A1"]')];
  check("Testaufbau: zwei setrows mit Code A1", rows.length === 2, rows.length);
  rows[0].querySelector('input[data-set="0"]').value = "11";
  rows[1].querySelector('input[data-set="0"]').value = "22";
  const e2 = w.eval("collectEntry()");
  check("Kollision: erste Eingabe bleibt erhalten", e2.entries.A1 && e2.entries.A1.reps[0] === "11", JSON.stringify(e2.entries.A1));
  check("Kollision: zweite Eingabe landet unter A1#2", e2.entries["A1#2"] && e2.entries["A1#2"].reps[0] === "22", JSON.stringify(e2.entries["A1#2"]));

  goto("2026-12-13");
  check("So 13.12. = kein Trainingstag", keine());

  console.log(fails.length ? `\n${fails.length} FEHLER` : "\nALLE TESTS BESTANDEN");
  process.exit(fails.length ? 1 : 0);
}, 300);
