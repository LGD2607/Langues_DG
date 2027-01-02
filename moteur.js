const MODELE_GEMINI_DEFAUT = "gemini-3.5-flash-lite";
let MODELE_GEMINI = localStorage.getItem("atelier_langues_modele_auto") || MODELE_GEMINI_DEFAUT;

async function detecterModeleGeminiRecent(forcer = false){
    const cle = (localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    if(!cle) return MODELE_GEMINI;
    const derniere = Number(localStorage.getItem("atelier_langues_modele_auto_ts") || 0);
    if(!forcer && Date.now() - derniere < 86400000 && localStorage.getItem("atelier_langues_modele_auto")) return MODELE_GEMINI;
    try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cle)}`);
        if(!r.ok) return MODELE_GEMINI;
        const data = await r.json();
        const eligibles = (data.models || [])
            .filter(x => (x.supportedGenerationMethods || []).includes("generateContent") && /gemini-\d+(\.\d+)?-flash(-lite)?$/i.test(x.name.replace("models/", "")))
            .map(x => x.name.replace("models/", ""));
        const versionScore = n => {
            const mv = n.match(/gemini-(\d+)(?:\.(\d+))?/i);
            const maj = mv ? Number(mv[1]) : 0;
            const min = mv && mv[2] ? Number(mv[2]) : 0;
            const estLite = /flash-lite$/i.test(n) ? 1 : 0;
            return maj * 10000 + min * 100 + estLite;
        };
        eligibles.sort((a, b) => versionScore(b) - versionScore(a));
        if(eligibles.length){
            MODELE_GEMINI = eligibles[0];
            localStorage.setItem("atelier_langues_modele_auto", MODELE_GEMINI);
            localStorage.setItem("atelier_langues_modele_auto_ts", String(Date.now()));
        }
    } catch(_){}
    return MODELE_GEMINI;
}
// Auto-détection désactivée au chargement : on reste sur gemini-3.5-flash-lite tant qu'il fonctionne
// --- Gestion de la langue de référence (ex: "fr" par défaut, dynamique pour le FLE) ---
const NOMS_LANGUES_REF = {
    fr: { nom: "français", codeTTS: "fr-FR" },
    en: { nom: "anglais", codeTTS: "en-US" },
    es: { nom: "espagnol", codeTTS: "es-ES" },
    it: { nom: "italien", codeTTS: "it-IT" },
    pt: { nom: "portugais", codeTTS: "pt-PT" },
    de: { nom: "allemand", codeTTS: "de-DE" },
    ja: { nom: "japonais", codeTTS: "ja-JP" }
};

function getLangueRef(){
    const code = (
        localStorage.getItem("langue_ref")
        || (typeof CONFIG_LANGUE !== "undefined" && CONFIG_LANGUE.langue_ref)
        || "fr"
    ).slice(0, 2).toLowerCase();
    return { code, ...(NOMS_LANGUES_REF[code] || NOMS_LANGUES_REF.fr) };
}
// --- Accepte uniquement le mot/groupe manquant dans une phrase à trou ---
function extraireReponseCourte(item){
    if(!item) return null;
    if(item.cible && typeof item.cible === "string"){
        const c = item.cible.trim();
        if(c && !/^(traduis|conjugue|compl[eè]te|r[eé]ponds|transforme)\b/i.test(c) && !c.endsWith(":")){
            return c;
        }
    }
    if(!item.depart || !item.solution) return null;
    const dep = item.depart.trim();
    const sol = item.solution.trim();
    let idxOuv = dep.indexOf("("), idxFer = dep.indexOf(")", idxOuv + 1);
    if(idxOuv === -1 || idxFer === -1){
        const matchTrou = dep.match(/_{2,}|\.{3,}|…/);
        if(!matchTrou) return null;
        idxOuv = matchTrou.index;
        idxFer = matchTrou.index + matchTrou[0].length - 1;
    }

    const net = s => String(s || "").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
    const avant = net(dep.slice(0, idxOuv));
    const apres = net(dep.slice(idxFer + 1)).replace(/[.!?]+$/g, "").trim();
    const solNet = net(sol).replace(/[.!?]+$/g, "").trim();

    const sLow = solNet.toLowerCase();
    const aLow = avant.toLowerCase();
    const pLow = apres.toLowerCase();

    if(aLow && !sLow.startsWith(aLow)) return null;
    if(pLow && !sLow.endsWith(pLow)) return null;

    const debut = aLow ? avant.length : 0;
    const fin = pLow ? solNet.length - apres.length : solNet.length;
    const extrait = solNet.slice(debut, fin).replace(/^[,;:\s]+|[,;:\s]+$/g, "").trim();
    return extrait || null;
}
const echecsModeleSession = new Map();
// ============================================================================
// MOTEUR ATELIER LANGUES (Version optimisée 2026-12)
// ============================================================================

const CFG = Object.assign({
    langue: "it", prefixeLangue: "atelier_it_",
    githubOwner: "LGD2607", githubRepo: "Langues_DG", githubRef: "HEAD",
    dossierFiches: "fiches", dossierSauvegardes: "Sauvegardes",
    descGist: "Atelier Italien dictionnaire",
    nomLangue: "italien", nomApp: "Atelier Italien", codeVoix: "it-IT",
    articles: ["il", "lo", "la", "i", "gli", "le", "un", "uno", "una", "les", "des", "une"],
    articlesApos: ["l", "un", "dell", "all"],
    regroupeFormes: true, promptExtra: "", socle: null, cheminSW: "sw.js"
}, window.CONFIG_LANGUE || {});

const GITHUB_OWNER = CFG.githubOwner;
const GITHUB_REPO  = CFG.githubRepo;
const GITHUB_REF   = CFG.githubRef;
function regexDossier(d){ return new RegExp("^" + d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\/[^/]+\\.json$", "i"); }

const LISTE_MODELES_FREE_PAR_DEFAUT = [MODELE_GEMINI];

const SOCLE_ITALIEN = [
  {
    "id": "vocabulaire_dictionnaire_A2",
    "activite": "dictionnaire",
    "niveau": "A2",
    "titre": "Vocabulaire & Dictionnaire personnel (FR ↔ IT)",
    "description": "Répertoire unifié de vocabulaire et dictionnaire personnel.",
    "categories": [
      { "valeur": "general", "label": "Général", "sousCategories": [] }
    ],
    "items": [
      { "id": "voc_001", "cat": "general", "mot": "la testa", "traduction": "la tête" }
    ]
  }
];
const SOCLE_FICHES_DEFAUT = Array.isArray(CFG.socle) ? CFG.socle : SOCLE_ITALIEN;

let fiches = [];
let ficheActuelle = null;
let itemsFiltres = [];
let courant = null;
let sensCourant = "FR_IT";
let bonnes = 0;
let total = 0;


const CLE_CTX_SESSION = CFG.prefixeLangue + "contexte_actif";
function obtenirContexteActif(){
    const inp = document.getElementById("dicoContexte");
    if(inp && inp.value.trim()) return inp.value.trim();
    const sel = document.getElementById("rapideContexte");
    if(sel && sel.value && sel.value !== "__AUTRE__") return sel.value.trim();
    try { return sessionStorage.getItem(CLE_CTX_SESSION) || ""; } catch(e){ return ""; }
}
function memoriserContexteActif(val){
    const v = String(val || "").trim();
    try { sessionStorage.setItem(CLE_CTX_SESSION, v); } catch(e){}
    const inp = document.getElementById("dicoContexte");
    if(inp && inp.value !== v) inp.value = v;
    const sel = document.getElementById("rapideContexte");
    if(sel){
        const opt = Array.from(sel.options).find(o => o.value === v);
        if(opt) sel.value = v;
        else if(v){
            let custom = sel.querySelector('option[data-custom="1"]');
            if(!custom){
                custom = document.createElement("option");
                custom.dataset.custom = "1";
                sel.insertBefore(custom, sel.querySelector('option[value="__AUTRE__"]'));
            }
            custom.value = v;
            custom.textContent = "📍 " + v;
            sel.value = v;
        } else sel.value = "";
    }
}

function optionsContextesHtml(valActuelle, dico){
    const base = [
        `Cours d'${CFG.nomLangue}`,
        "Conversation",
        "Film / Série",
        "Lecture / Article",
        "Discussion",
        "Voyage"
    ];
    const connus = new Set(base);
    (dico?.items || []).forEach(x => { if(x.contexte && x.contexte.trim()) connus.add(x.contexte.trim()); });
    const v = String(valActuelle || "").trim();
    if(v) connus.add(v);
    return `<option value="">(Contexte…)</option>` +
        Array.from(connus).map(c => `<option value="${esc(c)}"${c === v ? " selected" : ""}>📍 ${esc(c)}</option>`).join("") +
        `<option value="__NOUVEAU_CTX__">+ Nouveau contexte…</option>`;
}

function onChangementRapideContexte(){
    const sel = document.getElementById("rapideContexte");
    if(!sel) return;
    if(sel.value === "__AUTRE__"){
        const saisie = prompt("Précise le contexte (ex : Film avec Marco, Cours du mardi, Café…) :", obtenirContexteActif());
        memoriserContexteActif(saisie || "");
    } else {
        memoriserContexteActif(sel.value);
    }
}

const elDateAjout = document.getElementById("dicoDateAjout");
if(elDateAjout) elDateAjout.value = new Date().toISOString().slice(0, 10);

// ============================================================================
// NORMALISATION LINGUISTIQUE (ACCENTS & CONTRACTIONS)
// ============================================================================

function normaliser(txt, garderAccents = false){
    let s = (txt || "").toLowerCase();
    if(!garderAccents){
        s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    return s
        .replace(/[.,!?;:()«»"“”„]/g, "")
        .replace(/[’‘`]/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

function normaliserAnglais(txt){
    let s = normaliser(txt);
    const contractions = [
        [/\bi'm\b/g, "i am"], [/\byou're\b/g, "you are"], [/\bhe's\b/g, "he is"],
        [/\bshe's\b/g, "she is"], [/\bit's\b/g, "it is"], [/\bwe're\b/g, "we are"],
        [/\bthey're\b/g, "they are"], [/\bcan't\b/g, "cannot"], [/\bwon't\b/g, "will not"],
        [/\bdon't\b/g, "do not"], [/\bdoesn't\b/g, "does not"], [/\bdidn't\b/g, "did not"],
        [/\bisn't\b/g, "is not"], [/\baren't\b/g, "are not"], [/\bwasn't\b/g, "was not"],
        [/\bweren't\b/g, "were not"], [/\bhaven't\b/g, "have not"], [/\bhasn't\b/g, "has not"],
        [/\bhadn't\b/g, "had not"], [/\bwouldn't\b/g, "would not"], [/\bcouldn't\b/g, "could not"],
        [/\bshouldn't\b/g, "should not"], [/\bi've\b/g, "i have"], [/\byou've\b/g, "you have"],
        [/\bwe've\b/g, "we have"], [/\bthey've\b/g, "they have"], [/\bi'll\b/g, "i will"],
        [/\byou'll\b/g, "you will"], [/\bhe'll\b/g, "he will"], [/\bshe'll\b/g, "she will"],
        [/\bwe'll\b/g, "we will"], [/\bthey'll\b/g, "they will"], [/\bi'd\b/g, "i would"],
        [/\bthere's\b/g, "there is"], [/\bthat's\b/g, "that is"], [/\bwhat's\b/g, "what is"]
    ];
    for(const [rx, rep] of contractions) s = s.replace(rx, rep);
    return s.replace(/'/g, "");
}

function slugifier(txt){
    return (txt || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "") || "element";
}

function pauseMs(ms){ return new Promise(resolve => setTimeout(resolve, ms)); }
function toggleDrawer(id){
    const el = document.getElementById(id);
    if(el) el.style.display = (el.style.display === "block") ? "none" : "block";
}

// ============================================================================
// NORMALISATION & CHARGEMENT RAPIDE (CATALOGUE PARALLÈLE + CACHE LOCAL)
// ============================================================================

function normaliserCategories(rawCats){
    if(!Array.isArray(rawCats) || rawCats.length === 0){
        return [{ valeur: "general", label: "Général", sousCategories: [] }];
    }
    return rawCats.map(c => ({
        valeur: c.valeur || slugifier(c.label),
        label: c.label || c.valeur,
        rappel: c.rappel || "",
        rappelOral: c.rappelOral || "",
        sousCategories: Array.isArray(c.sousCategories)
            ? c.sousCategories.map(sc => ({
                sousSousCategories: Array.isArray(sc.sousSousCategories) ? sc.sousSousCategories.map(ssc => ({ valeur: ssc.valeur, label: ssc.label })) : [],
                valeur: sc.valeur || slugifier(sc.label),
                label: sc.label || sc.valeur
            }))
            : []
    }));
}

function normaliserFicheJson(raw){
    if(!raw || !Array.isArray(raw.items)) return null;
    const id = raw.id || ((raw.activite || "activite") + "_" + (raw.niveau || "A2"));
    const categories = normaliserCategories(raw.categories);
    const extraireSegmentCible = (dep, sol) => {
        const d = String(dep || "").trim(), s = String(sol || "").trim();
        if(!d || !s || !/\([^)]+\)/.test(d)) return s;
        const motsD = d.replace(/\([^)]+\)/g, " __TROU__ ").split(/\s+/).filter(Boolean);
        const motsS = s.split(/\s+/).filter(Boolean);
        let debut = 0;
        while(debut < motsD.length && debut < motsS.length && motsD[debut] !== "__TROU__" && motsD[debut].toLowerCase() === motsS[debut].toLowerCase()) debut++;
        let finD = motsD.length - 1, finS = motsS.length - 1;
        while(finD > debut && finS >= debut && motsD[finD] !== "__TROU__" && motsD[finD].toLowerCase() === motsS[finS].toLowerCase()){ finD--; finS--; }
        const extrait = motsS.slice(debut, finS + 1).join(" ").replace(/^[.,;:!?]+|[.,;:!?]+$/g, "");
        return extrait || s;
    };
    const items = raw.items.map((it, idx) => {
        const estEx = Boolean(!it.mot && !it.traduction && it.depart && it.solution);
        const sol = it.solution || it.reponse || it.mot || "";
        const motIt = it.mot || (estEx ? extraireSegmentCible(it.depart, sol) : sol);
        const tradFr = it.traduction || it.depart || "";
        const cible = it.cible || it.formeCible || it.temps || "";
        return {
            id: it.id || `${id}_${idx + 1}`,
            cat: it.cat || categories[0].valeur,
            sousCat: it.sousCat || "",
            sousSousCat: it.sousSousCat || "",
            mot: motIt,
            traduction: tradFr,
            depart: it.depart || tradFr,
            solution: sol,
            cible: cible,
            variantesFr: Array.isArray(it.variantesFr) ? it.variantesFr : [],
            variantesIt: Array.isArray(it.variantesIt) ? it.variantesIt : (Array.isArray(it.variantesCible) ? it.variantesCible : (Array.isArray(it.variantes) ? it.variantes : [])),
            phrase: it.phrase || it.exemple || (estEx ? sol : ""),
            traductionPhrase: it.traductionPhrase || "",
            langueDepart: it.langueDepart || "",
            accords: it.accords || "",
            irreguliersConjugaison: it.irreguliersConjugaison || "",
            note: it.note || "",
            dateAjout: it.dateAjout || "",
            contexte: it.contexte || "",
            aCompleter: Boolean(it.aCompleter),
            exercice: estEx,
            maj: Number(it.maj) || 0
        };
    }).filter(it => it.aCompleter || (it.depart && it.solution) || (it.mot && it.traduction));

    if(!items.length) return null;
    return {
        id,
        activite: raw.activite || id,
        niveau: raw.niveau || "A2",
        titre: raw.titre || id,
        description: raw.description || "",
        theme: raw.theme || "",
        themeOrdre: Number(raw.themeOrdre) || 0,
        ordre: Number(raw.ordre) || 0,
        consigne: raw.consigne || "",
        placeholder: raw.placeholder || "",
        cours: (raw.cours && Array.isArray(raw.cours.sections)) ? raw.cours : null,
        categories,
        items
    };
}

function ajouterOuRemplacerFiche(ficheNorm){
    const idx = fiches.findIndex(f => f && f.id === ficheNorm.id);
    if(idx !== -1){
        if(ficheNorm.activite === "dictionnaire"){
            ficheNorm.items = fusionnerItemsDico(fiches[idx].items, ficheNorm.items);
            fiches[idx] = ficheNorm;
            sauverLocal();
        } else fiches[idx] = ficheNorm;
    } else fiches.push(ficheNorm);
}

function appliquerSauvegardeJson(data){
    if(!data || typeof data !== "object") return;
    if(typeof data.bonnes === "number") bonnes = data.bonnes;
    if(typeof data.total === "number") total = data.total;
    if(Array.isArray(data.fiches)){
        data.fiches.forEach(rawF => {
            const norm = normaliserFicheJson(rawF);
            if(norm) ajouterOuRemplacerFiche(norm);
        });
    }
    const sc = document.getElementById("bonnes");
    const st = document.getElementById("total");
    if(sc) sc.textContent = String(bonnes);
    if(st) st.textContent = String(total);
}

const CLE_CACHE_FICHES = CFG.prefixeLangue + "cache_fiches_v1";

function sauverCacheFiches(){
    try {
        const grammaire = fiches.filter(f => f.activite !== "dictionnaire");
        if(grammaire.length) localStorage.setItem(CLE_CACHE_FICHES, JSON.stringify(grammaire));
    } catch(e){}
}

function chargerCacheFiches(){
    try {
        const raw = localStorage.getItem(CLE_CACHE_FICHES);
        if(!raw) return 0;
        const arr = JSON.parse(raw);
        let n = 0;
        if(Array.isArray(arr)){
            arr.forEach(f => { const norm = normaliserFicheJson(f); if(norm){ ajouterOuRemplacerFiche(norm); n++; } });
        }
        return n;
    } catch(e){ return 0; }
}

async function chargerJsonDepuisGitHub(){
    const statutEl = document.getElementById("statutSeance");
    if(statutEl) statutEl.textContent = "Chargement des fiches...";

    const estLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const baseRaw = estLocal ? ".." : `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_REF}`;
    const dossierLangue = CFG.dossierFiches.split("/")[0]; // "italien" ou "anglais"
    let cheminsFiches = [];

    try {
        // 1. Tentative rapide via catalogue.json (1 seule requête au lieu de l'API Trees)
        const catResp = await fetch(`${baseRaw}/${dossierLangue}/catalogue.json`, { cache: "no-cache" });
        if(catResp.ok){
            const catData = await catResp.json();
            cheminsFiches = (catData.fiches || []).map(f => f.fichier).filter(Boolean);
        } else {
            // 2. Repli sur l'API GitHub Trees si catalogue.json n'existe pas encore
            const treeUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/git/trees/${GITHUB_REF}?recursive=1`;
            const treeResp = await fetch(treeUrl, { cache: "no-store" });
            if(!treeResp.ok) throw new Error(`API GitHub HTTP ${treeResp.status}`);
            const treeData = await treeResp.json();
            cheminsFiches = (treeData.tree || [])
                .filter(b => b.type === "blob" && regexDossier(CFG.dossierFiches).test(b.path))
                .map(b => b.path)
                .sort();
        }

        // 3. Téléchargement parallèle de toutes les fiches (Promise.all)
        const resultats = await Promise.all(
            cheminsFiches.map(async chemin => {
                try {
                    const r = await fetch(`${baseRaw}/${chemin}`, { cache: "no-cache" });
                    return r.ok ? await r.json() : null;
                } catch(_){ return null; }
            })
        );

        let nbFiches = 0;
        for(const data of resultats){
            const ficheNorm = normaliserFicheJson(data);
            if(ficheNorm){
                // Conserver les exercices supplémentaires (_perso_) déjà présents dans le cache local
                const existante = (fiches || []).find(x => x && x.id === ficheNorm.id);
                if(existante && Array.isArray(existante.items)){
                    const idsOfficiels = new Set((ficheNorm.items || []).map(it => it.id));
                    existante.items.forEach(it => {
                        if(it && String(it.id || "").includes("_perso_") && !idsOfficiels.has(it.id)){
                            ficheNorm.items.push(it);
                            idsOfficiels.add(it.id);
                        }
                    });
                }
                ajouterOuRemplacerFiche(ficheNorm);
                nbFiches++;
            }
        }

        try {
            const dicoResp = await fetch(`${baseRaw}/${CFG.dossierFiches}/dictionnaire.json`, { cache: "no-cache" });
            if(dicoResp.ok){
                const baseDico = await dicoResp.json();
                fusionnerDictionnaireBase(baseDico);
            }
        } catch(_){}

        fiches = fiches.filter(Boolean); if(nbFiches > 0) sauverCacheFiches();
        peuplerSelectFiches();
        changerFiche();

        if(statutEl) statutEl.textContent = `Prêt : ${nbFiches} fiche(s) chargée(s).`;
    } catch(err){
        peuplerSelectFiches();
        changerFiche();
        if(statutEl) statutEl.textContent = `Mode hors ligne / cache local actif (${err.message}).`;
    }
}

function ouvertureSeanceFichiers(){ document.getElementById("inputOuvertureJson").click(); }

async function traiterOuvertureJson(event){
    const files = Array.from(event.target.files || []);
    if(!files.length) return;
    let nb = 0;
    for(const f of files){
        try {
            const data = JSON.parse(await f.text());
            if(Array.isArray(data.fiches)){ appliquerSauvegardeJson(data); nb++; }
            else {
                const norm = normaliserFicheJson(data);
                if(norm){ ajouterOuRemplacerFiche(norm); nb++; }
            }
        } catch(_){}
    }
    peuplerSelectFiches();
    changerFiche();
    document.getElementById("statutSeance").textContent = `${nb} fichier(s) JSON local(aux) chargé(s).`;
    event.target.value = "";
}

function enregistrerSauvegarde(){
    const payload = {
        dateSauvegarde: new Date().toISOString().slice(0, 10),
        bonnes,
        total,
        fiches
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sauvegarde_${CFG.nomLangue}_${payload.dateSauvegarde}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
}

// ============================================================================
// NAVIGATION, FILTRES & EXERCICE
// ============================================================================

function peuplerSelectFiches(){ fiches = (fiches || []).filter(Boolean);
    const cecrl = document.getElementById("filtreCecrl").value;
    const sel = document.getElementById("selectFiche");
    const ancienId = sel.value;
    const fichesValides = (fiches || []).filter(f => f && typeof f === "object");
    const visibles = cecrl === "TOUS" ? fichesValides : fichesValides.filter(f => f.niveau === cecrl);
    const liste = visibles.length ? visibles : fichesValides;

    sel.innerHTML = "";
    const themeDe = f => (f && f.theme) || ((f && f.activite === "dictionnaire") ? "Vocabulaire" : "Autres exercices");
    const rangTheme = f => (f && f.themeOrdre) || ((f && f.activite === "dictionnaire") ? 900 : 950);

    // Tri global par thème puis ordre interne avant regroupement
    const triees = liste.slice().sort((x, y) =>
        rangTheme(x) - rangTheme(y) ||
        (x.ordre || 0) - (y.ordre || 0) ||
        String(x.niveau).localeCompare(String(y.niveau)) ||
        x.titre.localeCompare(y.titre)
    );

    const groupes = new Map();
    triees.forEach(f => {
        const t = themeDe(f);
        if(!groupes.has(t)) groupes.set(t, []);
        groupes.get(t).push(f);
    });

    groupes.forEach((l, t) => {
        const og = document.createElement("optgroup");
        og.label = t;
        l.forEach(f => {
            const opt = document.createElement("option");
            opt.value = f.id;
            opt.textContent = `[${f.niveau}] ${f.titre} (${f.items.length})`;
            og.appendChild(opt);
        });
        sel.appendChild(og);
    });

    let dernier = "";
    try { dernier = localStorage.getItem(CFG.prefixeLangue + "derniere_fiche") || ""; } catch(e){}
    if(!ficheChoisieParUtilisateur && dernier && liste.some(f => f.id === dernier)) sel.value = dernier;
    else if(ancienId && liste.some(f => f.id === ancienId)) sel.value = ancienId;
}

let ficheChoisieParUtilisateur = false;
document.getElementById("selectFiche").addEventListener("change", e => {
    ficheChoisieParUtilisateur = true;
    try { localStorage.setItem(CFG.prefixeLangue + "derniere_fiche", e.target.value); } catch(x){}
});

function filtrerParCecrl(){ peuplerSelectFiches(); changerFiche(); }

function changerFiche(){ fiches = (fiches || []).filter(Boolean);
    const idSel = document.getElementById("selectFiche").value;
    ficheActuelle = fiches.find(f => f && f.id === idSel) || fiches[0] || null;
    if(!ficheActuelle) return;

    document.getElementById("ficheDescription").textContent = ficheActuelle.description || "";
    rendreCours();
    majBoutonFiche();
    document.getElementById("reponse").placeholder = ficheActuelle.placeholder || "Écris la réponse attendue...";
    const selSens = document.getElementById("filtreSens");
    if(selSens && selSens.parentElement) selSens.parentElement.style.display = (ficheActuelle.items || []).some(estVocabulaire) ? "" : "none";

    const selCat = document.getElementById("filtreType");
    selCat.innerHTML = `<option value="TOUTES">Toutes les catégories</option>`;
    (ficheActuelle.categories || []).forEach(c => {
        const opt = document.createElement("option");
        opt.value = c.valeur;
        opt.textContent = c.label;
        selCat.appendChild(opt);
    });

    onChangementCategorieFiltre();
}

function onChangementCategorieFiltre(){
    const catVal = document.getElementById("filtreType").value;
    const blocSous = document.getElementById("blocSousCategorie");
    const selSous = document.getElementById("filtreSousType");
    const catObj = (ficheActuelle?.categories || []).find(c => c.valeur === catVal);
    const sousCats = catObj?.sousCategories || [];

    if(catVal !== "TOUTES" && sousCats.length){
        selSous.innerHTML = `<option value="TOUTES">Toutes les sous-catégories</option>`;
        sousCats.forEach(sc => {
            const opt = document.createElement("option");
            opt.value = sc.valeur;
            opt.textContent = sc.label;
            selSous.appendChild(opt);
        });
        blocSous.style.display = "inline-block";
    } else {
        selSous.innerHTML = `<option value="TOUTES">Toutes les sous-catégories</option>`;
        blocSous.style.display = "none";
    }
    appliquerFiltres();
}

function appliquerFiltres(){
    if(!ficheActuelle) return;
    const catVal = document.getElementById("filtreType").value;
    const sousVal = document.getElementById("filtreSousType").value;

    itemsFiltres = (ficheActuelle.items || []).filter(it => {
        if(catVal !== "TOUTES" && it.cat !== catVal) return false;
        if(sousVal !== "TOUTES" && it.sousCat !== sousVal) return false;
        if(it.aCompleter) return false;
        return true;
    });

    document.getElementById("compteurFiltre").textContent = `${itemsFiltres.length} élément(s)`;
    nouvelleQuestion();
}

function nouvelleQuestion(focus){
    const boxApercu = document.getElementById("apercuTraduction");
    if(boxApercu){ boxApercu.style.display = "none"; boxApercu.innerHTML = ""; }
    if(!itemsFiltres.length){
        courant = null;
        document.getElementById("phraseDepart").textContent = "Aucun élément dans ce filtre";
        document.getElementById("formeCible").textContent = "";
        return;
    }

    // Pioche sans remise (mélange Fisher-Yates) pour éviter les répétitions
    if(!window._fileQuiz || window._fileQuiz.length === 0 || window._fileQuizRef !== itemsFiltres){
        window._fileQuizRef = itemsFiltres;
        window._fileQuiz = itemsFiltres.slice();
        for(let k = window._fileQuiz.length - 1; k > 0; k--){
            const j = Math.floor(Math.random() * (k + 1));
            [window._fileQuiz[k], window._fileQuiz[j]] = [window._fileQuiz[j], window._fileQuiz[k]];
        }
        if(courant && window._fileQuiz.length > 1 && window._fileQuiz[0] === courant){
            [window._fileQuiz[0], window._fileQuiz[1]] = [window._fileQuiz[1], window._fileQuiz[0]];
        }
    }
    courant = window._fileQuiz.shift();
    const sensConfig = document.getElementById("filtreSens").value;
    sensCourant = sensConfig === "MIXTE"
        ? (Math.random() < 0.5 ? "FR_IT" : "IT_FR")
        : sensConfig;

    const estDico = estVocabulaire(courant);
    let departTxt = "";
    let cibleTxt = "";

    if(estDico){
        if(sensCourant === "IT_FR"){
            departTxt = courant.mot;
            cibleTxt = `Traduire en ${getLangueRef().nom}`;
        } else {
            departTxt = courant.traduction;
            cibleTxt = "Traduire en " + CFG.nomLangue;
        }
    } else {
        departTxt = courant.depart;
        cibleTxt = courant.cible || (ficheActuelle && ficheActuelle.consigne) || "Réponse attendue";
    }

    document.getElementById("phraseDepart").textContent = departTxt;
    document.getElementById("formeCible").textContent = cibleTxt;
    const catObj = (ficheActuelle.categories || []).find(c => c.valeur === courant.cat);
    const zr = document.getElementById("zoneRappel"), rb = document.getElementById("rappelBox");
    if(!estDico && catObj && catObj.rappel){
        zr.style.display = "block";
        rb.innerHTML = mdCours(catObj.rappel);
        rb.style.display = document.getElementById("rappelAuto").checked ? "block" : "none";
    } else { zr.style.display = "none"; rb.style.display = "none"; }
    document.getElementById("reponse").value = "";
    document.getElementById("message").textContent = "";
    document.getElementById("message").className = "";
    if(focus === true) document.getElementById("reponse").focus();
}

function estVocabulaire(item){ return Boolean(item.mot && item.traduction) && !item.exercice; }

function obtenirReponsesAcceptees(item){
    const estDico = estVocabulaire(item);
    if(estDico){
        if(sensCourant === "IT_FR") return [item.traduction, ...(item.variantesFr || [])].filter(Boolean);
        return [item.mot, ...(item.variantesIt || [])].filter(Boolean);
    }
    return [item.solution, ...(item.variantesIt || [])].filter(Boolean);
}

function verifier(){
    if(!courant) return;
    const brute = document.getElementById("reponse").value;
    const saisie = normaliser(brute);
    const attendues = obtenirReponsesAcceptees(courant);
    const courte = (typeof extraireReponseCourte === "function") ? extraireReponseCourte(courant) : null;
    if(courte && !attendues.some(a => normaliser(a) === normaliser(courte))){
        attendues.push(courte);
    }

    const ok = attendues.some(a => {
        if(normaliser(a) === saisie) return true;
        if(estVocabulaire(courant) && sansArticle(a) === sansArticle(brute)) return true;
        if(CFG.langue === "en" && normaliserAnglais(a) === normaliserAnglais(brute)) return true;
        return false;
    });

    // Vérification fine de l'accentuation italienne (ex: perché, città)
    let alerteAccent = "";
    if(ok && CFG.langue === "it"){
        const saisieAcc = normaliser(brute, true).replace(/'/g, "");
        const exactAcc = attendues.some(a => normaliser(a, true).replace(/'/g, "") === saisieAcc);
        if(!exactAcc && /[àèéìòù]/.test(attendues[0].toLowerCase())){
            alerteAccent = ` <span style="color:#b36b00;">(Attention à l'accent : <b>${esc(attendues[0])}</b>)</span>`;
        }
    }

    total++;
    if(ok) bonnes++;
    if(typeof enregistrerResultatSrs === "function") enregistrerResultatSrs(courant, ok);
    document.getElementById("bonnes").textContent = String(bonnes);
    document.getElementById("total").textContent = String(total);

    const msg = document.getElementById("message");
    msg.className = ok ? "success" : "error";
    const extra = [
        courant.phrase ? `Exemple : <i>${courant.phrase}</i>` : "",
        courant.accords ? `Accords : ${courant.accords}` : "",
        (courant.dateAjout || courant.contexte) ? `Contexte : ${[(courant.dateAjout || "").slice(0, 10), courant.contexte].filter(Boolean).join(" · ")}` : "",
        courant.note ? `Note : ${courant.note}` : ""
    ].filter(Boolean).join("<br>");

    msg.innerHTML = ok
        ? `<b>Correct !</b> (${esc(attendues[0])})${alerteAccent}${extra ? "<br>" + extra : ""}`
        : (() => { window._derniereErreurQuiz = { question: courant.dep || courant.fr || courant.phrase || courant.mot || "", saisie: brute, attendu: attendues[0] || "" }; return `<b>Attendu :</b> ${esc(attendues.join(" / "))}${extra ? "<br>" + extra : ""}<div style="margin-top:6px;"><button type="button" class="btn-mini" onclick="expliquerErreurGemini()">💡 Pourquoi ? (Gemini)</button><div id="explicationErreurGemini" style="margin-top:4px;font-size:12px;"></div></div>`; })();
    if(document.getElementById("audioAuto")?.checked) parler("mot");
}

// ============================================================================
// DICTIONNAIRE, CONFIGURATION API & SÉQUENCE :FREE (Clés partagées inter-langues)
// ============================================================================

const CLE_TOKENS_STORAGE = "atelier_langues_tokens_liste";
const CLE_TOKEN_ACTIF_STORAGE = "atelier_langues_token_actif_id";

const REGEX_MODELE_NON_CHAT = /(toolcall|rerank|embed|lyria|transcribe|voice|s2\.1|s3-pro)/i;
function obtenirListeModelesFree(){
    const txt = (document.getElementById("apiListeFreeTextarea")?.value || "").trim();
    if(!txt) return (LISTE_MODELES_FREE_PAR_DEFAUT.slice()).filter(id => id && !REGEX_MODELE_NON_CHAT.test(id));
    return txt.split(/\r?\n/).map(l => l.trim()).filter(l => l && !REGEX_MODELE_NON_CHAT.test(l));
}



const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

function deduireUrlDepuisToken(){ return URL_GEMINI; }
function nomFournisseur(url){
    const u = (url || "").toLowerCase();
    if(u.includes("huggingface")) return "Hugging Face";
    if(u.includes("openrouter")) return "Gemini";
    return "Autre";
}
function modeleActuelSaisi(){
    const select = document.getElementById("apiModelSelect");
    const input = document.getElementById("apiModelInput");
    return (select && select.value && select.value !== "__CUSTOM__") ? select.value.trim() : (input?.value || "").trim();
}
function lireListeTokens(){
    try { return JSON.parse(localStorage.getItem(CLE_TOKENS_STORAGE) || localStorage.getItem("atelier_it_tokens_liste") || "[]"); } catch(e){ return []; }
}
function ecrireListeTokens(liste){
    try { localStorage.setItem(CLE_TOKENS_STORAGE, JSON.stringify(liste)); } catch(e){}
}
function rafraichirSelectTokens(selectionId = null){
    const select = document.getElementById("apiTokenSelect");
    if(!select) return;
    const tokens = lireListeTokens();
    const actifId = selectionId !== null ? selectionId : (localStorage.getItem(CLE_TOKEN_ACTIF_STORAGE) || localStorage.getItem("atelier_it_token_actif_id") || "");
    select.innerHTML = '<option value="">-- Clé saisie manuellement --</option>';
    tokens.forEach(t => {
        const opt = document.createElement("option");
        opt.value = t.id;
        opt.textContent = `${t.nom} · ${nomFournisseur(t.url || deduireUrlDepuisToken(t.token))} (${t.token ? t.token.slice(0, 8) + "..." : "vide"})`;
        select.appendChild(opt);
    });
    select.value = (actifId && tokens.some(t => t.id === actifId)) ? actifId : "";
}
function changerTokenSelectionne(){
    const id = (document.getElementById("apiTokenSelect")?.value || "");
    try { localStorage.setItem(CLE_TOKEN_ACTIF_STORAGE, id); } catch(e){}
    if(id){
        const trouve = lireListeTokens().find(t => t.id === id);
        if(trouve){
            if(document.getElementById("apiTokenInput")) document.getElementById("apiTokenInput").value = trouve.token;
            const urlT = trouve.url || deduireUrlDepuisToken(trouve.token);
            if(document.getElementById("apiUrlInput")) document.getElementById("apiUrlInput").value = urlT;
            let modT = trouve.modele;
            if(!modT) modT = MODELE_GEMINI;
            if(document.getElementById("apiModelInput")) document.getElementById("apiModelInput").value = modT;
            synchroniserSelectAvecModele(modT);
        }
    }
    sauvegarderConfigApi();
}
function synchroniserSelectAvecModele(modele){
    const select = document.getElementById("apiModelSelect");
    const input = document.getElementById("apiModelInput");
    const existe = Array.from(select.options).some(o => o.value === modele);
    select.value = existe ? modele : "__CUSTOM__";
    input.style.display = existe ? "none" : "inline-block";
}
function chargerConfigApi(){
    const ta = document.getElementById("apiListeFreeTextarea");
    try {
        const savedToken = localStorage.getItem("atelier_langues_token") || localStorage.getItem("atelier_it_token");
        const savedUrl = localStorage.getItem("atelier_langues_url") || localStorage.getItem("atelier_it_url");
        const savedModel = localStorage.getItem("atelier_langues_model") || localStorage.getItem("atelier_it_model");
        const savedFallback = localStorage.getItem("atelier_langues_fallback") || localStorage.getItem("atelier_it_fallback");
        const savedDelai = localStorage.getItem("atelier_langues_delai_fallback") || localStorage.getItem("atelier_it_delai_fallback");
        const savedListe = localStorage.getItem("atelier_langues_liste_free") || localStorage.getItem("atelier_it_liste_free");

        if(savedToken) if(document.getElementById("apiTokenInput")) document.getElementById("apiTokenInput").value = savedToken;
        if(savedUrl) if(document.getElementById("apiUrlInput")) document.getElementById("apiUrlInput").value = savedUrl.trim();
        const modeleInitial = (savedModel && savedModel.trim()) ? savedModel.trim() : MODELE_GEMINI;
        if(document.getElementById("apiModelInput")) document.getElementById("apiModelInput").value = modeleInitial;
        synchroniserSelectAvecModele(modeleInitial);
        if(savedFallback !== null) document.getElementById("apiFallbackAuto").checked = (savedFallback === "true");
        if(savedDelai !== null) document.getElementById("apiDelaiFallback").value = savedDelai;
        if(ta) ta.value = (savedListe && savedListe.trim()) ? savedListe : LISTE_MODELES_FREE_PAR_DEFAUT.join("\n");
    } catch(e){
        if(ta) ta.value = LISTE_MODELES_FREE_PAR_DEFAUT.join("\n");
    }
    rafraichirSelectTokens();
    const selTok = document.getElementById("apiTokenSelect");
    if(selTok && selTok.value) changerTokenSelectionne();
}
function sauvegarderConfigApi(){
    try {
        const select = document.getElementById("apiModelSelect");
        const inputModele = document.getElementById("apiModelInput");
        const modeleActif = (select && select.value && select.value !== "__CUSTOM__") ? select.value.trim() : (inputModele.value || "").trim();
        localStorage.setItem("atelier_langues_token", (document.getElementById("apiTokenInput")?.value || localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_langues_token") || "").trim());
        localStorage.setItem("atelier_langues_url", (document.getElementById("apiUrlInput")?.value || localStorage.getItem("atelier_langues_url") || "").trim());
        localStorage.setItem("atelier_langues_model", modeleActif);
        localStorage.setItem("atelier_langues_fallback", String(Boolean(document.getElementById("apiFallbackAuto")?.checked)));
        localStorage.setItem("atelier_langues_delai_fallback", document.getElementById("apiDelaiFallback")?.value || "1000");
        localStorage.setItem("atelier_langues_liste_free", document.getElementById("apiListeFreeTextarea")?.value || "");
        const idActif = document.getElementById("apiTokenSelect")?.value;
        if(idActif){
            const tokens = lireListeTokens();
            const t = tokens.find(x => x.id === idActif);
            if(t){
                t.url = (document.getElementById("apiUrlInput")?.value || localStorage.getItem("atelier_langues_url") || "").trim();
                t.modele = modeleActif;
                ecrireListeTokens(tokens);
            }
        }
    } catch(e){}
}

function extraireMessageErreurApi(texteBrut, status){
    if(!texteBrut) return `HTTP ${status}`;
    try {
        const j = JSON.parse(texteBrut);
        return `HTTP ${status} : ${j?.error?.message || j?.message || texteBrut}`;
    } catch(_){ return `HTTP ${status} : ${texteBrut.slice(0, 180)}`; }
}

function reparerJsonTronque(s){
    let inStr = false, esc = false, pile = [], sortie = "";
    for(const c of s){
        sortie += c;
        if(esc){ esc = false; continue; }
        if(c === "\\" && inStr){ esc = true; continue; }
        if(c === '"'){ inStr = !inStr; continue; }
        if(inStr) continue;
        if(c === "{" || c === "[") pile.push(c === "{" ? "}" : "]");
        else if((c === "}" || c === "]") && pile.length) pile.pop();
    }
    if(inStr) sortie += '"';
    sortie = sortie.replace(/[,:\s]+$/, "").replace(/,?\s*"[^"]*"\s*$/, m => /:\s*$/.test(m) ? "" : m);
    return sortie + pile.reverse().join("");
}

function extraireObjetJsonDepuisTexte(texteBrut){
    if(!texteBrut || typeof texteBrut !== "string") throw new Error("Réponse texte vide");
    let propre = texteBrut.replace(/<think>[\s\S]*?<\/think>/gi, "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const debut = propre.indexOf("{");
    if(debut === -1) throw new Error("pas de JSON dans la réponse");
    const fin = propre.lastIndexOf("}");
    const candidat = (fin > debut) ? propre.slice(debut, fin + 1) : propre.slice(debut);
    try { return JSON.parse(candidat); }
    catch(e){
        const reparee = JSON.parse(reparerJsonTronque(propre.slice(debut)));
        if(!reparee.mot_cible && !reparee.mot_it && !reparee.traduction_fr) throw new Error("JSON tronqué sans les champs essentiels");
        return reparee;
    }
}

async function appelerUnModele(apiUrl, token, modele, promptComplet){
    const estBionicLocal = /^http:\/\/(localhost|127\.0\.0\.1):1234/i.test(String(apiUrl || ""));
    if(estBionicLocal){
        apiUrl = URL_BIONIC_LOCAL;
        token = "bionic";
    } else {
        apiUrl = String(apiUrl || "").trim().replace(/^http:\/\//i, "https://").replace(/\/+$/, "");
        token = String(token || "").replace(/\s+/g, "");
    }

    const headers = { "Content-Type": "application/json" }; if (token) { if (apiUrl.includes("generativelanguage.googleapis.com") && !apiUrl.includes("/openai/")) { headers["x-goog-api-key"] = token; } else { headers["Authorization"] = `Bearer ${token}`; } }
    if(apiUrl.includes("openrouter.ai")){
        headers["HTTP-Referer"] = window.location.origin && window.location.origin !== "null" ? window.location.origin : "https://localhost";
        headers["X-Title"] = CFG.nomApp;
    }

    const payant = !estModeleGratuit(modele), urlOr = apiUrl.includes("openrouter.ai");
    if(payant && urlOr){
        const c = lireCoutApi(), plafond = lirePlafondApi();
        if(c.total >= plafond) throw new Error(`plafond de dépense atteint (${fmtCout(c.total)} sur ${plafond} $)`);
        if(usageRun.echecsPayants >= 2) throw new Error("2 échecs payants dans cette série : arrêt pour limiter les frais");
    }

    const contenuPrompt = promptComplet;
    const essais = !urlOr ? [null] : [{ enabled: false }, { effort: "none", exclude: true }, { effort: "none" }, null];
    let resp, corpsTexte;
    for(const r of essais){
        try {
            resp = await fetch(apiUrl, {
                method: "POST",
                headers,
                signal: AbortSignal.timeout(25000),
                body: JSON.stringify({
                    model: modele,
                    messages: [{ role: "user", content: contenuPrompt }],
                    temperature: 0.2,
                    max_tokens: urlOr ? (payant ? 240 : 260) : 600,
                    ...(r ? { reasoning: r } : {})
                })
            });
            corpsTexte = await resp.text();
        } catch(err){
            if(err?.name === "TimeoutError" || err?.name === "AbortError"){
                throw new Error("délai dépassé sur l'API distante (25 s)");
            }
            throw err;
        }
        if(resp.ok || resp.status !== 400 || !/reason|effort/i.test(corpsTexte)) break;
    }
    if(!resp.ok){
        let m = extraireMessageErreurApi(corpsTexte, resp.status);
        if(resp.redirected) m += ` — redirection vers ${resp.url}`;
        throw new Error(m);
    }

    const data = JSON.parse(corpsTexte);
    if(data?.error) throw new Error(data.error.message || "Erreur JSON API");
    comptabiliser(modele, data.usage);

    try {
        const msg = data?.choices?.[0]?.message || {};
        const brut = (typeof msg.content === "string" && msg.content.trim()) ? msg.content : "";
        const texte = String(brut);
        if(!texte || !texte.trim()) throw new Error("Réponse vide du modèle");
        return extraireObjetJsonDepuisTexte(texte);
    } catch(e){ if(payant) usageRun.echecsPayants++; throw e; }
}

async function executerAvecSequenceFree(apiUrl, token, candidats, promptComplet, delaiMs, onEtape, validerFn){
    candidats = (candidats || []).filter(c => !REGEX_MODELE_NON_CHAT.test(typeof c === "string" ? c : (c?.id || "")));
    candidats = candidats.filter(c => {
        const id = typeof c === "string" ? c : (c?.id || "");
        return (echecsModeleSession.get(id) || 0) < 2;
    });
    if(!candidats.length) throw new Error("aucun modèle utilisable dans ce mode");
    let derniereErreur = null;
    const erreurs = [];
    for(let i = 0; i < candidats.length; i++){
        const modele = candidats[i];
        if(onEtape) onEtape(i + 1, candidats.length, modele);
        try {
            const resultat = await appelerUnModele(apiUrl, token, modele, promptComplet);
            if(validerFn) validerFn(resultat);
            return { resultat, modeleUtilise: modele };
        } catch(err){
            derniereErreur = err;
            erreurs.push(`${modele} → ${err.message}`);
            if(i < candidats.length - 1 && delaiMs > 0) await pauseMs(delaiMs);
        }
    }
    if(erreurs.length > 1) throw new Error(erreurs.slice(0, 3).join(" | "));
    throw derniereErreur || new Error("Aucun modèle disponible");
}



function slugifierCategorie(txt){
    return String(txt || "").trim().toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function formaterLabelCategorie(txt){
    const s = String(txt || "").trim().replace(/_/g, " ");
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

function resumerCategoriesPourPrompt(dico){
    return (dico.categories || []).map(c => {
        const subs = (c.sousCategories || []).map(sc => sc.valeur).join(",");
        return subs ? `${c.valeur}[${subs}]` : c.valeur;
    }).join(", ");
}

function assurerCategorieEtSousCat(dico, catBrute, sousCatBrute){
    if(!Array.isArray(dico.categories)) dico.categories = [];
    const catNettoyee = String(catBrute || "").split("[")[0].split(",")[0].trim();
    let catVal = slugifierCategorie(catNettoyee);
    if(!catVal) return { cat: dico.categories[0]?.valeur || "general", sousCat: "" };
    let catObj = dico.categories.find(c => c.valeur === catVal || slugifierCategorie(c.label) === catVal);
    if(!catObj){
        catObj = { valeur: catVal, label: formaterLabelCategorie(catBrute), sousCategories: [] };
        dico.categories.push(catObj);
    }
    if(!Array.isArray(catObj.sousCategories)) catObj.sousCategories = [];
    let sousVal = slugifierCategorie(sousCatBrute);
    if(!sousVal) return { cat: catObj.valeur, sousCat: "" };
    let sousObj = catObj.sousCategories.find(sc => sc.valeur === sousVal || slugifierCategorie(sc.label) === sousVal);
    if(!sousObj){
        sousObj = { valeur: sousVal, label: formaterLabelCategorie(sousCatBrute) };
        catObj.sousCategories.push(sousObj);
    }
    return { cat: catObj.valeur, sousCat: sousObj.valeur };
}

function construirePromptDico(motSaisi, sens, listeCats){
    const cadresVariete = [
        "dans une conversation quotidienne (avec tu/vous ou nous)",
        "au restaurant, au café ou en faisant les courses",
        "en voyage, à l'hôtel ou dans les transports",
        "au travail, pendant une réunion ou un appel",
        "à la maison, en famille ou entre amis",
        "sous forme de question naturelle",
        "sous forme de phrase négative",
        "en exprimant un projet futur ou une envie",
        "en racontant une anecdote au passé (sans utiliser acheter/prendre)"
    ];
    const cadreChoisi = cadresVariete[Math.floor(Math.random() * cadresVariete.length)];
    const dir = sens === "FR_VERS_CIBLE"
        ? `du FRANÇAIS vers l'${CFG.nomLangue.toUpperCase()}`
        : sens === "CIBLE_VERS_FR"
            ? `de l'${CFG.nomLangue.toUpperCase()} vers le FRANÇAIS`
            : `français <-> ${CFG.nomLangue}`;
    return `Traduis et crée la fiche dictionnaire UNIQUEMENT pour l'entrée : "${motSaisi}" (${dir}).
Réponds par un objet JSON strict sans markdown :
- "mot_cible" : traduction/forme en ${CFG.nomLangue} de "${motSaisi}" (avec article défini si nom commun, ou à l'infinitif si verbe).
- "traduction_fr" : 2 à 3 synonymes français les plus courants de "${motSaisi}", du plus usuel au moins usuel (séparés par des virgules, sans termes rares).
- "categorie_suggeree" : choisis UNE SEULE catégorie parmi : ${listeCats}, strictement cohérente avec la nature grammaticale (un nom ou adjectif ne va jamais dans les verbes/expressions).
- "sous_categorie_suggeree" : 1 thème général en français (1 mot) sans répéter le mot ni la catégorie.
- "sous_sous_categorie_suggeree" : OBLIGATOIRE, jamais vide : 1 sous-secteur précis en français (1 à 2 mots) rattaché à sous_categorie_suggeree (ex. "Véhicules", "Santé & soins", "Émotions", "Infractions", "Actions courantes").
- "phrase_cible" : courte phrase naturelle et concrète en ${CFG.nomLangue}, située ${cadreChoisi}, qui doit OBLIGATOIREMENT contenir exactement le mot "mot_cible" (ou sa forme conjuguée/accordée), jamais un synonyme. Varie les sujets (je, tu, nous, vous, ils) et les temps. INTERDIT : les tournures génériques et répétitives comme "il a acheté / elle a acheté / ha comprato / he bought / she bought / j'aime".
- "phrase_fr" : traduction française de cette phrase.
- "accords" : genre/nombre ou type grammatical (ex. "féminin singulier").
- "pluriel" : forme plurielle avec son article si c'est un nom commun (ex. "le mani"), sinon "".
- "irreguliers_conjugaison" : formes irrégulières si verbe irrégulier, sinon "".
- "est_irregulier" : true si le genre, le pluriel ou la conjugaison est irrégulier, sinon false.
- "note" : signaler impérativement toute irrégularité de genre (ex. -a masculin, -o féminin), de pluriel (en donnant la forme exacte avec article, ex. le mani, le uova) ou de conjugaison, ou un piège d'usage ; sinon laisser "".
{"mot_cible":"","traduction_fr":"","categorie_suggeree":"","sous_categorie_suggeree":"","sous_sous_categorie_suggeree":"","phrase_cible":"","phrase_fr":"","accords":"","pluriel":"","irreguliers_conjugaison":"","est_irregulier":false,"note":""}`.trim();
}

async function preremplirFicheAuto(){
    const inpMot = document.getElementById("dicoMotAuto");
    const motSaisi = (inpMot?.value || "").trim();
    const sens = document.getElementById("dicoSensAuto")?.value || "AUTO";
    const token = (localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || document.getElementById("apiTokenInput")?.value || "").trim();
    const apiUrl = (document.getElementById("apiUrlInput")?.value || "").trim();
    const modelePrincipal = modeleActuelSaisi();
    const delaiMs = Number(document.getElementById("apiDelaiFallback")?.value || "1000");
    const statut = document.getElementById("statutAutoFill");
    const btnAuto = document.querySelector('[onclick*="preremplirFicheAuto"]');

    if(!motSaisi){ if(statut){ statut.style.color = "#b00000"; statut.textContent = "Saisis d'abord un mot."; } inpMot?.focus(); return; }

    const candidats = await construireCandidatsSelonMode(modelePrincipal);
    if(!token){
        if(statut){ statut.style.color = "#b00000"; statut.textContent = "Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés)."; }
        return;
    }

    const txtBtnOrig = btnAuto ? btnAuto.textContent : "";
    if(btnAuto){ btnAuto.disabled = true; btnAuto.textContent = "⏳ Génération..."; }
    if(statut){ statut.style.color = "#003366"; statut.textContent = `Recherche IA pour « ${motSaisi} »...`; }

    sauvegarderConfigApi();
    const dico = obtenirOuCreerDictionnairePerso();
    const listeCats = resumerCategoriesPourPrompt(dico);
    const promptComplet = construirePromptDico(motSaisi, sens, listeCats);
    usageRun = { jetons: 0, cout: 0, appels: 0, echecsPayants: 0 };

    try {
        const validerCoherence = obj => {
            const mc = String(obj.mot_cible || obj.mot_it || "").trim().toLowerCase();
            if(!mc || (!/fiocco/i.test(motSaisi) && /fiocco/i.test(mc)))
                throw new Error("Réponse hors sujet du modèle");
        };
        const { resultat: fiche, modeleUtilise } = await executerAvecSequenceFree(
            apiUrl, token, candidats, promptComplet, delaiMs,
            (idx, total, m) => { statut.style.color = "#003366"; statut.textContent = `Essai ${idx}/${total} via ${m}...`; },
            validerCoherence
        );

        document.getElementById("dicoMotIt").value = fiche.mot_cible || fiche.mot_it || "";
        document.getElementById("dicoTradFr").value = fiche.traduction_fr || "";
        document.getElementById("dicoPhraseIt").value = fiche.phrase_cible || fiche.phrase_it || "";
        document.getElementById("dicoPhraseFr").value = fiche.phrase_fr || "";
        const accBase = String(fiche.accords || "").trim();
        const plur = String(fiche.pluriel || "").trim();
        document.getElementById("dicoAccords").value = (plur && !accBase.toLowerCase().includes(plur.toLowerCase()))
            ? (accBase ? `${accBase}, plur. ${plur}` : `plur. ${plur}`)
            : accBase;
        document.getElementById("dicoIrregConj").value = fiche.irreguliers_conjugaison || "";
        const notePropre = /12 mots max/i.test(fiche.note || "") ? "" : (fiche.note || "");
        document.getElementById("dicoNote").value = notePropre;
        document.getElementById("dicoEstIrreg").checked = Boolean(fiche.est_irregulier);
        if(fiche.categorie_suggeree){
            const { cat, sousCat } = assurerCategorieEtSousCat(dico, fiche.categorie_suggeree, fiche.sous_categorie_suggeree);
            sauverLocal();
            const selCat = document.getElementById("dicoCat");
            if(!Array.from(selCat.options).some(o => o.value === cat)){
                const cObj = dico.categories.find(c => c.valeur === cat);
                const o = document.createElement("option");
                o.value = cat; o.textContent = cObj ? cObj.label : cat;
                selCat.appendChild(o);
            }
            selCat.value = cat;
            actualiserSelectSousCatFormulaire(sousCat || null);
        }
        if(modeleUtilise !== modelePrincipal){
            if(document.getElementById("apiModelInput")) document.getElementById("apiModelInput").value = modeleUtilise;
            synchroniserSelectAvecModele(modeleUtilise);
            sauvegarderConfigApi();
        }
        statut.style.color = "#0b6e29";
        statut.textContent = `Fiche préremplie avec « ${modeleUtilise} ».`;
    } catch(err){
        if(statut){
            statut.style.color = "#b00000";
            statut.textContent = `Échec après ${candidats.length} modèle(s) → ${err.message}`;
        }
    } finally {
        if(btnAuto){ btnAuto.disabled = false; btnAuto.textContent = txtBtnOrig; }
    }
}

function obtenirOuCreerDictionnairePerso(){
    let dico = fiches.find(f => f.activite === "dictionnaire");
    if(!dico){
        dico = normaliserFicheJson(SOCLE_FICHES_DEFAUT[0]);
        fiches.push(dico);
    }
    return dico;
}

function fusionnerDictionnaireBase(baseRawData){
    const base = normaliserFicheJson(baseRawData);
    if(!base) return 0;
    const dico = obtenirOuCreerDictionnairePerso();
    let modifie = false;
    (base.categories || []).forEach(c => {
        const existante = (dico.categories || []).find(x => x.valeur === c.valeur);
        if(!existante){
            if(c.valeur === "irreguliers") dico.categories.unshift(JSON.parse(JSON.stringify(c)));
            else dico.categories.push(JSON.parse(JSON.stringify(c)));
            modifie = true;
        } else if(Array.isArray(c.sousCategories)){
            existante.sousCategories = existante.sousCategories || [];
            c.sousCategories.forEach(sc => {
                if(!existante.sousCategories.some(x => x.valeur === sc.valeur)){
                    existante.sousCategories.push(JSON.parse(JSON.stringify(sc)));
                    modifie = true;
                }
            });
        }
    });
    const sup = lireSupprimes();
    const cleBase = x => normaliser((x.mot || "") + "|" + (x.traduction || "")); const connus = new Set((dico.items || []).map(cleBase));
    let ajoutes = 0;
    (base.items || []).forEach(i => {
        if(!sup[i.id] && !connus.has(cleBase(i))){
            dico.items.push(JSON.parse(JSON.stringify(i)));
            connus.add(cleBase(i));
            ajoutes++;
            modifie = true;
        }
    });
    if(modifie){
        sauverLocal();
        if(typeof planifierSync === "function") planifierSync();
    }
    return ajoutes;
}

function ouvrirFormulaireAjoutDico(){
    const dico = obtenirOuCreerDictionnairePerso();
    const s = document.getElementById("dicoCat");
    s.innerHTML = "";
    dico.categories.forEach(c => {
        const o = document.createElement("option");
        o.value = c.valeur; o.textContent = c.label;
        s.appendChild(o);
    });
    actualiserSelectSousCatFormulaire();
    toggleDrawer("ajoutDicoBox");
}

function creerSousCategorieInteractive(dico, catVal){
    const catObj = (dico.categories || []).find(c => c.valeur === catVal);
    if(!catObj) return "";
    const nom = prompt(`Nouvelle sous-catégorie dans « ${catObj.label} » :`);
    if(!nom || !nom.trim()) return "";
    const { sousCat } = assurerCategorieEtSousCat(dico, catVal, nom.trim());
    dicoModifie = true;
    sauverLocal();
    return sousCat;
}

function actualiserSelectSousCatFormulaire(sousSel = null){
    const dico = obtenirOuCreerDictionnairePerso();
    const cat = dico.categories.find(c => c.valeur === document.getElementById("dicoCat").value);
    const sel = document.getElementById("dicoSousCat");
    sel.innerHTML = `<option value="">(Aucune sous-catégorie)</option>`;
    (cat?.sousCategories || []).forEach(sc => {
        const o = document.createElement("option");
        o.value = sc.valeur; o.textContent = sc.label;
        sel.appendChild(o);
    });
    const optNew = document.createElement("option");
    optNew.value = "__NOUVELLE__"; optNew.textContent = "+ Nouvelle sous-catégorie…";
    sel.appendChild(optNew);
    if(sousSel) sel.value = sousSel;
}

document.getElementById("dicoSousCat")?.addEventListener("change", e => {
    if(e.target.value !== "__NOUVELLE__") return;
    const dico = obtenirOuCreerDictionnairePerso();
    const catVal = document.getElementById("dicoCat").value;
    const creee = creerSousCategorieInteractive(dico, catVal);
    actualiserSelectSousCatFormulaire(creee || "");
});

function ajouterEntreeDictionnaire(){
    const mot = document.getElementById("dicoMotIt").value.trim();
    const traduction = document.getElementById("dicoTradFr").value.trim();
    if(!mot || !traduction) return;

    const dico = obtenirOuCreerDictionnairePerso();
    dico.items.unshift({
        id: "voc_" + Date.now(),
        cat: document.getElementById("dicoCat").value,
        sousCat: document.getElementById("dicoSousCat").value,
        mot,
        traduction,
        depart: traduction,
        solution: mot,
        phrase: document.getElementById("dicoPhraseIt").value.trim(),
        traductionPhrase: document.getElementById("dicoPhraseFr").value.trim(),
        accords: document.getElementById("dicoAccords").value.trim(),
        irreguliersConjugaison: document.getElementById("dicoIrregConj").value.trim(),
        note: document.getElementById("dicoNote").value.trim(),
        dateAjout: document.getElementById("dicoDateAjout").value || new Date().toISOString().slice(0, 10),
        contexte: (document.getElementById("dicoContexte")?.value || obtenirContexteActif()).trim(),
        maj: Date.now()
    });
    memoriserContexteActif(document.getElementById("dicoContexte")?.value || obtenirContexteActif());
    sauverLocal();

    document.getElementById("msgAjoutDico").textContent = `Ajouté : ${mot} ↔ ${traduction}`;
    ["dicoMotAuto", "dicoMotIt", "dicoTradFr", "dicoPhraseIt", "dicoPhraseFr", "dicoAccords", "dicoIrregConj", "dicoNote"].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.value = "";
    });
    const chkIrreg = document.getElementById("dicoEstIrreg");
    if(chkIrreg) chkIrreg.checked = false;
    const stAuto = document.getElementById("statutAutoFill");
    if(stAuto) stAuto.textContent = "";
    document.getElementById("dicoMotAuto")?.focus();
    peuplerSelectFiches();
    changerFiche();
}

document.getElementById("reponse").addEventListener("keydown", function(e){
    if(e.key === "Enter") verifier();
});

// ============================================================================
// SAUVEGARDE LOCALE, AJOUT RAPIDE, AUDIO
// ============================================================================
const CLE_DICO_LOCAL = CFG.prefixeLangue + "dico_v1";
const CLE_VOIX = CFG.prefixeLangue + "voix";
const FEM = /elsa|isabella|alice|federica|paola|elena|emma|samantha|karen|victoria|zira|aria|jenny|hazel|susan|am[eé]lie|audrey|julie|hortense|denise|female|femme/i;
const MASC = /diego|luca|cosimo|giorgio|daniel|alex|david|mark|guy|ryan|thomas|paul|henri|claude|male|homme/i;

function fusionnerItemsDico(existants, entrants){
    const res = existants.slice();
    const cle = i => normaliser((i.mot || "") + "|" + (i.traduction || ""));
    entrants.forEach(e => {
        const k = res.findIndex(x => x.id === e.id || (cle(x) === cle(e) && cle(e) !== "|"));
        if(k === -1) res.push(e);
        else {
            const ancien = res[k], ma = ancien.maj || 0, mb = e.maj || 0;
            const gagnant = (mb > ma || (mb === ma && ancien.aCompleter && !e.aCompleter)) ? e : ancien;
            const perdant = gagnant === e ? ancien : e;
            ["cat", "sousCat", "sousSousCat", "phrase", "traductionPhrase", "accords", "variantesIt", "variantesFr", "dateAjout", "contexte", "irreguliersConjugaison"].forEach(f => {
                const v = gagnant[f], w = perdant[f];
                const vide = x => x == null || x === "" || (Array.isArray(x) && !x.length);
                if(vide(v) && !vide(w)) gagnant[f] = w;
            });
            res[k] = gagnant;
        }
    });
    const supprimes = lireSupprimes();
    return res.filter(i => !supprimes[i.id]);
}

function sauverLocal(){
    try {
        const d = fiches.find(f => f.activite === "dictionnaire");
        if(d) localStorage.setItem(CLE_DICO_LOCAL, JSON.stringify(d));
    } catch(e){}
    majBadgeRapide();
    if(document.body.classList.contains("vue-dico") && idEdition === null) rendreDico();
    planifierSync();
}

function chargerLocal(){
    try {
        const raw = localStorage.getItem(CLE_DICO_LOCAL);
        if(!raw) return;
        const n = normaliserFicheJson(JSON.parse(raw));
        if(n) ajouterOuRemplacerFiche(n);
    } catch(e){}
}

function majBadgeRapide(){
    const d = fiches.find(f => f.activite === "dictionnaire");
    const n = d ? d.items.filter(i => i.aCompleter).length : 0;
    const el = document.getElementById("nbAttente");
    if(el) el.textContent = String(n);
}

function statutRapide(txt, couleur){
    const el = document.getElementById("statutRapide");
    if(el){ el.textContent = txt; el.style.color = couleur || "#333"; }
}

function ajoutRapide(){
    const inp = document.getElementById("rapideMot");
    const txt = inp.value.trim();
    if(!txt) return;
    const dico = obtenirOuCreerDictionnairePerso();
    const existant = dico.items.find(i => sansArticle(i.mot || "") === sansArticle(txt));
    if(existant && !confirm(`« ${existant.mot} » existe déjà (${existant.traduction || "à compléter"}).\nAjouter comme homonyme ?`)){ inp.value = ""; return; }
    dico.items.unshift({
        id: "voc_" + Date.now(), cat: dico.categories[0].valeur, sousCat: "",
        mot: txt, traduction: "", depart: "", solution: "", phrase: "", traductionPhrase: "",
        accords: "", irreguliersConjugaison: "", note: "", variantesFr: [], variantesIt: [],
        dateAjout: new Date().toISOString().slice(0, 10), contexte: obtenirContexteActif(), aCompleter: true, maj: Date.now()
    });
    inp.value = "";
    sauverLocal();
    statutRapide("Noté : " + txt, "#0b6e29");
    inp.focus();
}

async function completerEnAttente(){
    const dico = obtenirOuCreerDictionnairePerso();
    const liste = dico.items.filter(i => i.aCompleter);
    if(!liste.length){ statutRapide("Rien à compléter.", "#555"); return; }
    const token = (localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || document.getElementById("apiTokenInput")?.value || "").trim();
    const apiUrl = (document.getElementById("apiUrlInput")?.value || localStorage.getItem("atelier_langues_url") || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions").trim();
    if(!token){
        statutRapide("Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés).", "#b00000");
        return;
    }
    let candidats = [];
    try {
        candidats = await construireCandidatsSelonMode(modeleActuelSaisi());
    } catch(e) {
        statutRapide("Erreur modèles IA : " + (e.message || e), "#b00000");
        return;
    }
    const delaiMs = Number(document.getElementById("apiDelaiFallback")?.value || "1000");
    usageRun = { jetons: 0, cout: 0, appels: 0, echecsPayants: 0 };
    let ok = 0, ko = 0, derniereErr = "";

    for(let k = 0; k < liste.length; k++){
        const it = liste[k];
        statutRapide(`Complétion ${k + 1}/${liste.length} : ${it.mot}…`, "#003366");
        const prompt = construirePromptDico(it.mot, "AUTO", resumerCategoriesPourPrompt(dico));
        try {
            const validerDico = obj => {
                if(!(obj.mot_cible || obj.mot_it) || !obj.traduction_fr || !(obj.phrase_cible || obj.phrase_it))
                    throw new Error("Réponse sans phrase");
            };
            const { resultat: f } = await executerAvecSequenceFree(apiUrl, token, candidats, prompt, delaiMs, null, validerDico);
            const motCible = f.mot_cible || f.mot_it;
            it.mot = motCible; it.traduction = f.traduction_fr;
            it.depart = it.traduction; it.solution = it.mot;
            it.phrase = f.phrase_cible || f.phrase_it || ""; it.traductionPhrase = f.phrase_fr || "";
            it.accords = f.accords || ""; it.irreguliersConjugaison = f.irreguliers_conjugaison || "";
            it.note = f.note || "";
            if(f.categorie_suggeree){
                const { cat, sousCat } = assurerCategorieEtSousCat(dico, f.categorie_suggeree, f.sous_categorie_suggeree);
                it.cat = cat;
                if(sousCat) it.sousCat = sousCat;
            }
            it.aCompleter = false;
            it.maj = Date.now();
            ok++;
            sauverLocal();
        } catch(e){ ko++; derniereErr = e.message; }
        await pauseMs(300);
    }
    statutRapide(`${ok} complété(s)` + (ko ? `, ${ko} échec(s) → ${derniereErr}` : "") + resumeUsage(), ko ? "#b00000" : "#0b6e29");
    peuplerSelectFiches();
    changerFiche();
}

// --- Audio : 2 voix par langue
let voixCache = [];
let slotVoix = 1;
function lireVoixPrefs(){ try { return JSON.parse(localStorage.getItem(CLE_VOIX) || "{}"); } catch(e){ return {}; } }
function genreVoix(v){ return FEM.test(v.name) ? "F" : (MASC.test(v.name) ? "H" : "?"); }
function voixDeLangue(l2){ const lg = (l2 === "it" ? CFG.langue : l2).toLowerCase(); return voixCache.filter(v => v.lang.toLowerCase().replace("_", "-").startsWith(lg)); }
function peuplerSelectsVoix(){
    const prefs = lireVoixPrefs();
    ["it", "fr"].forEach(l2 => {
        const vs = voixDeLangue(l2);
        [1, 2].forEach(n => {
            const sel = document.getElementById(`voix_${l2}_${n}`);
            if(!sel) return;
            sel.innerHTML = "";
            vs.forEach(v => {
                const o = document.createElement("option");
                o.value = v.name; o.textContent = `${v.name} [${genreVoix(v)}] · ${v.lang}`;
                sel.appendChild(o);
            });
            let choix = prefs[`${l2}_${n}`];
            if(!choix || !vs.some(v => v.name === choix)){
                const voulu = n === 1 ? "F" : "H";
                const t = vs.find(v => genreVoix(v) === voulu) || vs[n - 1] || vs[0];
                choix = t ? t.name : "";
            }
            sel.value = choix;
        });
    });
}
function memoVoix(){
    const prefs = {};
    ["it", "fr"].forEach(l2 => [1, 2].forEach(n => {
        const sel = document.getElementById(`voix_${l2}_${n}`);
        if(sel) prefs[`${l2}_${n}`] = sel.value;
    }));
    try { localStorage.setItem(CLE_VOIX, JSON.stringify(prefs)); } catch(e){}
}
function basculerVoix(){
    slotVoix = slotVoix === 1 ? 2 : 1;
    document.getElementById("btnVoix").textContent = "Voix " + slotVoix;
}
function parlerTexte(txt, l2, slotForce){
    if(!txt || !("speechSynthesis" in window)) return;
    if(!voixCache.length){
        voixCache = speechSynthesis.getVoices();
        if(voixCache.length) peuplerSelectsVoix();
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt);
    const s = slotForce || slotVoix || 1;
    const nom = document.getElementById(`voix_${l2}_${s}`)?.value;
    const codeLang = (l2 === "it" && CFG.codeVoix ? CFG.codeVoix : (l2 === "it" ? "it-IT" : "fr-FR")); const pref = codeLang.toLowerCase().slice(0,2); const vNom = voixCache.find(x => x.name === nom && x.lang && x.lang.toLowerCase().startsWith(pref)); const v = vNom || voixCache.find(x => x.lang && x.lang.toLowerCase().startsWith(pref) && /natural|online|google/i.test(x.name)) || voixCache.find(x => x.lang && x.lang.toLowerCase().startsWith(pref));
    if(v){ u.voice = v; u.lang = v.lang; } else u.lang = l2 === "it" ? CFG.codeVoix : "fr-FR";
    const vit = parseFloat(document.getElementById("vVitesse")?.value);
    u.rate = (!isNaN(vit) && vit > 0) ? vit : 1.0;
    speechSynthesis.speak(u);
}
function parler(quoi){
    if(!courant) return;
    if(quoi === "mot"){ const depNonFr = (courant.langueDepart && courant.langueDepart !== "fr") || /[^\u0000-\u024F\s.,!?\x27"-]/.test(courant.depart || ""); parlerTexte((depNonFr && courant.depart) ? courant.depart : (courant.mot || courant.solution), "it"); }
    else if(quoi === "phrase") parlerTexte(courant.phrase, "it");
    else if(estVocabulaire(courant)) parlerTexte(courant.traduction, "fr");
}
if("speechSynthesis" in window){
    speechSynthesis.onvoiceschanged = () => { voixCache = speechSynthesis.getVoices(); peuplerSelectsVoix(); };
    voixCache = speechSynthesis.getVoices();
    peuplerSelectsVoix();
}
document.getElementById("rapideMot").addEventListener("keydown", e => { if(e.key === "Enter") ajoutRapide(); });

// --- Synchronisation entre appareils (Gist GitHub secret)
const CLE_GH_TOKEN = "atelier_langues_gh_token";
const CLE_GIST_ID = CFG.prefixeLangue + "gist_id";
const DESC_GIST = CFG.descGist;
const FICHIER_GIST = "dictionnaire.json";
let enSync = false, minuterieSync = null;

function lireGhToken(){ return localStorage.getItem(CLE_GH_TOKEN) || localStorage.getItem("github_gist_token") || localStorage.getItem("gist_token") || localStorage.getItem("atelier_it_gh_token") || ""; }

function statutSync(t, c){
    const e = document.getElementById("statutSync");
    if(e){ e.innerHTML = t; e.style.color = c || "#333"; }
    const m = document.getElementById("syncMini");
    if(m){ m.textContent = t.startsWith("Synchronisé") ? "☁✓" : (t.startsWith("Échec") ? "☁⚠" : "☁…"); m.title = t; }
}
function planifierSync(){
    if(enSync){
        statutSync("Synchronisation déjà en cours…", "#003366");
        return;
    }
    if(!lireGhToken()){
        statutSync("⚠ Token GitHub manquant - <a href='../index.html'>page accueil</a>", "#b00000");
        return;
    }
    clearTimeout(minuterieSync);
    minuterieSync = setTimeout(syncGist, 3000);
}
async function ghFetch(url, opts = {}){
    const r = await fetch(url, { ...opts, headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + lireGhToken(),
        "Content-Type": "application/json" } });
    if(!r.ok){
        const e = new Error(r.status === 401 ? "jeton refuse (401) - <a href='../index.html'>page accueil</a>" : "GitHub HTTP " + r.status);
        e.status = r.status;
        throw e;
    }
    return r.json();
}
async function syncGist(){
    if(enSync){
        statutSync("Synchronisation déjà en cours…", "#003366");
        return;
    }
    if(!lireGhToken()){
        statutSync("⚠ Token GitHub manquant - <a href='../index.html'>page accueil</a>", "#b00000");
        return;
    }
    if(!navigator.onLine){ statutSync("Hors ligne : synchro à la reconnexion.", "#b36b00"); return; }
    enSync = true;
    statutSync("Synchronisation…", "#003366");
    try {
        let id = localStorage.getItem(CLE_GIST_ID);
        if(!id){
            const liste = await ghFetch("https://api.github.com/gists?per_page=100");
            const g = liste.find(x => x.description === DESC_GIST && x.files && x.files[FICHIER_GIST]);
            if(g){ id = g.id; localStorage.setItem(CLE_GIST_ID, id); }
        }
        const dico = obtenirOuCreerDictionnairePerso();
        let distant = { categories: [], items: [] };
        if(id){
            const g = await ghFetch("https://api.github.com/gists/" + id);
            const f = g.files[FICHIER_GIST];
            if(f){
                let txt = f.content;
                if(f.truncated) txt = await (await fetch(f.raw_url)).text();
                try { distant = JSON.parse(txt); } catch(e){}
            }
        }
        const cle = a => JSON.stringify(a.map(i => [i.id, !!i.aCompleter, i.mot, i.traduction, i.cat || "", i.sousCat || "", i.sousSousCat || "", i.phrase || "", i.traductionPhrase || ""]).sort());
        const avantLocal = cle(dico.items);
        const n = normaliserFicheJson({ id: dico.id, activite: "dictionnaire", categories: distant.categories, items: distant.items });
        const sd = distant.supprimes || {};
        const sm = { ...sd, ...lireSupprimes() };
        ecrireSupprimes(sm);
        const cleS = o => JSON.stringify(Object.keys(o).sort());
        if(n){
            dico.items = fusionnerItemsDico(dico.items, n.items);
            n.categories.forEach(c => {
                let loc = dico.categories.find(x => x.valeur === c.valeur);
                if(!loc){ dico.categories.push(c); return; }
                if(!Array.isArray(loc.sousCategories)) loc.sousCategories = [];
                (c.sousCategories || []).forEach(sc => {
                    let locSc = loc.sousCategories.find(x => x.valeur === sc.valeur);
                    if(!locSc){ loc.sousCategories.push(sc); return; }
                    if(!Array.isArray(locSc.sousSousCategories)) locSc.sousSousCategories = [];
                    (sc.sousSousCategories || []).forEach(ssc => {
                        if(!locSc.sousSousCategories.some(x => x.valeur === ssc.valeur)) locSc.sousSousCategories.push(ssc);
                    });
                });
            });
        }
        dico.items = dico.items.filter(i => !sm[i.id]);
        // Nettoyage automatique des catégories et sous-catégories vides (0 mot)
        const catModifiees = (() => {
            const avantCats = JSON.stringify(dico.categories || []);
            (dico.categories || []).forEach(c => {
                if(Array.isArray(c.sousCategories)){
                    c.sousCategories = c.sousCategories.filter(sc =>
                        dico.items.some(i => i.cat === c.valeur && i.sousCat === sc.valeur)
                    );
                }
            });
            dico.categories = (dico.categories || []).filter(c =>
                dico.items.some(i => i.cat === c.valeur) || (c.sousCategories && c.sousCategories.length > 0)
            );
            return JSON.stringify(dico.categories) !== avantCats;
        })();
        // --- Synchronisation des exercices supplémentaires (_perso_) dans le Gist ---
        const exSupLoc = (() => { try { return JSON.parse(localStorage.getItem("atelier_langues_ex_supprimes") || "{}"); } catch(e){ return {}; } })();
        const exSupDist = distant.exercicesPersoSupprimes || {};
        const exSupMerged = { ...exSupDist, ...exSupLoc };
        try { localStorage.setItem("atelier_langues_ex_supprimes", JSON.stringify(exSupMerged)); } catch(e){}

        const exDist = distant.exercicesPerso || {};
        let exLocalModifie = false;
        const collecterExPerso = () => {
            const out = {};
            (fiches || []).forEach(fiche => {
                if(!fiche || fiche.activite === "dictionnaire") return;
                const perso = (fiche.items || []).filter(it => String(it.id || "").includes("_perso_") && !exSupMerged[it.id]);
                if(perso.length) out[fiche.id] = perso;
            });
            return out;
        };
        const exAvantLocal = JSON.stringify(collecterExPerso());
        Object.keys(exDist).forEach(fid => {
            const fiche = (fiches || []).find(x => x && x.id === fid);
            if(!fiche) return;
            const idsLoc = new Set((fiche.items || []).map(it => it.id));
            (exDist[fid] || []).forEach(it => {
                if(it && it.id && !exSupMerged[it.id] && !idsLoc.has(it.id)){
                    fiche.items.push(it);
                    idsLoc.add(it.id);
                    exLocalModifie = true;
                }
            });
        });
        // Retirer localement les exercices marqués supprimés
        (fiches || []).forEach(fiche => {
            if(!fiche || fiche.activite === "dictionnaire") return;
            const avant = fiche.items.length;
            fiche.items = (fiche.items || []).filter(it => !exSupMerged[it.id]);
            if(fiche.items.length !== avant) exLocalModifie = true;
        });
        if(exLocalModifie) sauverCacheFiches();
        const exMerged = collecterExPerso();
        const exChange = JSON.stringify(exMerged) !== JSON.stringify(exDist) || cleS(exSupMerged) !== cleS(exSupDist);

        if(cle(dico.items) !== cle(distant.items || []) || cleS(sm) !== cleS(sd) || catModifiees || JSON.stringify(dico.categories) !== JSON.stringify(distant.categories || []) || exChange){
            const contenu = JSON.stringify({ version: 2, maj: new Date().toISOString(), categories: dico.categories, items: dico.items, supprimes: sm, exercicesPerso: exMerged, exercicesPersoSupprimes: exSupMerged }, null, 1);
            const corps = JSON.stringify({ description: DESC_GIST, public: false, files: { [FICHIER_GIST]: { content: contenu } } });
            if(id) await ghFetch("https://api.github.com/gists/" + id, { method: "PATCH", body: corps });
            else {
                const cree = await ghFetch("https://api.github.com/gists", { method: "POST", body: corps });
                localStorage.setItem(CLE_GIST_ID, cree.id);
            }
        }
        sauverLocal();
        if(cle(dico.items) !== avantLocal || exLocalModifie){ peuplerSelectFiches(); changerFiche(); }
        statutSync("Synchronisé ✓ " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }), "#0b6e29");
    } catch(e){
        statutSync("Échec synchro : " + e.message, "#b00000");
    } finally { enSync = false; }
}
document.addEventListener("visibilitychange", () => { if(!document.hidden) syncGist(); });
window.addEventListener("online", syncGist);

// --- Mot sans article et détection de doublons
const ART_MOTS = new RegExp("^(" + CFG.articles.join("|") + ")\\s+", "i");
const ART_APOS = new RegExp("^(" + CFG.articlesApos.join("|") + ")['’]\\s*", "i");
function articleRetire(t){ return String(t == null ? "" : t).trim().replace(ART_APOS, "").replace(ART_MOTS, ""); }
function sansArticle(t){ return normaliser(articleRetire(t).toLowerCase()); }
function estPlurielIt(ka, kb){
    return (/i$/.test(ka) && !/i$/.test(kb)) || (/e$/.test(ka) && !/[ie]$/.test(kb)) || (/a$/.test(ka) && /o$/.test(kb));
}
function cleTrad(t){ return sansArticle(String(t || "").replace(/\(.*?\)/g, "")); }
function ecartUn(a, b){
    if(Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, e = 0;
    while(i < a.length && j < b.length){
        if(a[i] === b[j]){ i++; j++; continue; }
        if(++e > 1) return false;
        if(a.length > b.length) i++; else if(a.length < b.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
}
function lireIgnores(){ try { return JSON.parse(localStorage.getItem(CFG.prefixeLangue + "doublons_ignores") || "{}"); } catch(e){ return {}; } }
function groupesDoublons(){
    const items = obtenirOuCreerDictionnairePerso().items, ign = lireIgnores(), g = [], parCle = new Map();
    items.forEach(i => { const k = sansArticle(i.mot); if(k){ if(!parCle.has(k)) parCle.set(k, []); parCle.get(k).push(i); } });
    parCle.forEach(l => {
        if(l.length < 2) return;
        const compat = l.filter(a => l.some(b => b !== a && (!a.traduction || !b.traduction ||
            cleTrad(a.traduction).includes(cleTrad(b.traduction)) || cleTrad(b.traduction).includes(cleTrad(a.traduction)))));
        if(compat.length > 1) g.push({ type: "doublon", items: compat });
    });
    items.filter(i => i.aCompleter).forEach(p => {
        const kp = sansArticle(p.mot);
        if(kp.length < 4) return;
        items.forEach(o => { const ko = sansArticle(o.mot); if(o !== p && ko && ko !== kp && ecartUn(kp, ko)) g.push({ type: "faute", items: [p, o] }); });
    });
    const fin = CFG.regroupeFormes ? items.filter(i => !i.aCompleter && i.mot) : [], rac = k => k.replace(/[aeiou]+$/, "");
    for(let x = 0; x < fin.length; x++) for(let y = x + 1; y < fin.length; y++){
        const a = fin[x], b = fin[y], ka = sansArticle(a.mot), kb = sansArticle(b.mot);
        if(ka.length < 4 || kb.length < 4 || ka === kb || rac(ka) !== rac(kb) || rac(ka).length < 3) continue;
        const lien = (a.variantesIt || []).some(v => sansArticle(v) === kb) || (b.variantesIt || []).some(v => sansArticle(v) === ka);
        const ta = cleTrad(a.traduction), tb = cleTrad(b.traduction);
        if(lien || (ta && tb && (ta.includes(tb) || tb.includes(ta)))) g.push({ type: "forme", items: estPlurielIt(ka, kb) ? [b, a] : [a, b] });
    }
    return g.filter(x => !ign[x.items.map(i => i.id).sort().join("|")]);
}
let groupesAffiches = [];
function ouvrirDoublons(){
    const pan = document.getElementById("panneauDoublons");
    if(pan.style.display === "block"){ pan.style.display = "none"; return; }
    groupesAffiches = groupesDoublons();
    const riche = i => ["traduction", "phrase", "accords", "note"].filter(f => i[f]).length;
    pan.innerHTML = groupesAffiches.length ? groupesAffiches.map((g, n) => {
        if(g.type === "forme"){
            const [sg, pl] = g.items;
            return `<div class="carte-dico cd-attente" data-g="${n}"><div class="cd-meta"><b>Même mot : singulier et pluriel</b></div>
<div>${esc(sg.mot)} — ${esc(sg.traduction)}<br>${esc(pl.mot)} — ${esc(pl.traduction)}</div>
<div class="cd-meta">Résultat : <b>${esc(sg.mot)} / ${esc(pl.mot)}</b> — ${esc(sg.traduction)} / ${esc(pl.traduction)}</div>
<button type="button" data-g-action="regrouper">Regrouper en une entrée</button> <button type="button" data-g-action="ignorer">Pas liés</button></div>`;
        }
        const meilleur = g.items.reduce((a, b) => riche(b) > riche(a) ? b : a);
        return `<div class="carte-dico cd-attente" data-g="${n}"><div class="cd-meta"><b>${g.type === "doublon" ? "Doublon probable" : "Faute de frappe possible"}</b> · choisissez le mot à garder</div>` +
            g.items.map(i => `<label style="display:block;margin:4px 0;"><input type="radio" name="g${n}" value="${esc(i.id)}"${i === meilleur ? " checked" : ""}> <b>${esc(i.mot)}</b> — ${esc(i.traduction || "(à compléter)")} <span class="cd-meta">${esc((i.dateAjout || "").slice(0, 10))}</span></label>`).join("") +
            `<button type="button" data-g-action="fusion">Garder la sélection, supprimer les autres</button> <button type="button" data-g-action="ignorer">Pas des doublons</button></div>`;
    }).join("") : '<div style="padding:12px;color:#0b6e29;">Aucun doublon détecté ✓</div>';
    pan.style.display = "block";
}
document.getElementById("panneauDoublons").addEventListener("click", e => {
    const b = e.target.closest("[data-g-action]");
    if(!b) return;
    const carte = b.closest("[data-g]"), g = groupesAffiches[Number(carte.dataset.g)];
    if(!g) return;
    if(b.dataset.gAction === "ignorer"){
        const ign = lireIgnores(); ign[g.items.map(i => i.id).sort().join("|")] = 1;
        try { localStorage.setItem(CFG.prefixeLangue + "doublons_ignores", JSON.stringify(ign)); } catch(x){}
    } else if(b.dataset.gAction === "regrouper"){
        const [sg, pl] = g.items, dico = obtenirOuCreerDictionnairePerso(), sup = lireSupprimes();
        const r = i => ["phrase", "traductionPhrase", "accords", "note"].filter(f => i[f]).length;
        const garde = r(pl) >= r(sg) ? pl : sg, autre = garde === pl ? sg : pl;
        const bas = t => t ? t.charAt(0).toLowerCase() + t.slice(1) : t;
        const mots = [bas(sg.mot), bas(pl.mot)], trads = [sg.traduction, pl.traduction];
        garde.mot = mots.join(" / ");
        garde.traduction = trads[0] === trads[1] ? trads[0] : trads.join(" / ");
        const uniq = l => [...new Set(l.filter(Boolean))];
        garde.variantesIt = uniq([...mots, ...mots.map(articleRetire), ...(sg.variantesIt || []), ...(pl.variantesIt || [])]);
        garde.variantesFr = uniq([...trads, ...trads.map(articleRetire), ...(sg.variantesFr || []), ...(pl.variantesFr || [])]);
        ["phrase", "traductionPhrase", "accords", "dateAjout", "contexte"].forEach(f => { if(!garde[f] && autre[f]) garde[f] = autre[f]; });
        if(garde.depart) garde.depart = garde.traduction;
        if(garde.solution) garde.solution = garde.mot;
        dico.items = dico.items.filter(i => i.id !== autre.id); sup[autre.id] = Date.now();
        garde.maj = Date.now(); ecrireSupprimes(sup); dicoModifie = true; sauverLocal();
    } else {
        const id = carte.querySelector("input:checked").value;
        const dico = obtenirOuCreerDictionnairePerso();
        const garde = dico.items.find(i => i.id === id);
        const sup = lireSupprimes();
        g.items.filter(i => i.id !== id).forEach(o => {
            ["phrase", "traductionPhrase", "accords", "irreguliersConjugaison", "dateAjout", "contexte"].forEach(f => { if(!garde[f] && o[f]) garde[f] = o[f]; });
            ["variantesIt", "variantesFr"].forEach(f => { garde[f] = [...new Set([...(garde[f] || []), ...(o[f] || [])])]; });
            dico.items = dico.items.filter(i => i.id !== o.id); sup[o.id] = Date.now();
        });
        garde.maj = Date.now(); ecrireSupprimes(sup); dicoModifie = true; sauverLocal();
    }
    document.getElementById("panneauDoublons").style.display = "none";
    ouvrirDoublons(); rendreDico();
});

// --- Vue « Dictionnaire » consultable
const CLE_SUPPR = CFG.prefixeLangue + "supprimes";
let idEdition = null, dicoModifie = false;
function lireSupprimes(){ try { return JSON.parse(localStorage.getItem(CLE_SUPPR) || "{}"); } catch(e){ return {}; } }
function ecrireSupprimes(o){ try { localStorage.setItem(CLE_SUPPR, JSON.stringify(o)); } catch(e){} }
function esc(t){ return String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function afficherVue(v){
    const actif = (v === "dico");
    document.body.classList.toggle("vue-dico", actif);
    document.body.classList.toggle("vue-voiture", v === "voiture");
    document.getElementById("ongQuiz").classList.toggle("actif", v === "quiz");
    document.getElementById("ongDico").classList.toggle("actif", actif);
    document.getElementById("ongVoiture").classList.toggle("actif", v === "voiture");
    if(v !== "voiture") arreterVoiture(); else preparerVoiture();
    if(v === "quiz" && dicoModifie){ dicoModifie = false; idEdition = null; peuplerSelectFiches(); changerFiche(); }
    if(actif){
        const dico = obtenirOuCreerDictionnairePerso();
        const sel = document.getElementById("dicoFiltreCat");
        const ancien = sel.value;
        sel.innerHTML = '<option value="TOUTES">Toutes les catégories</option>' +
            dico.categories.map(c => `<option value="${esc(c.valeur)}">${esc(c.label)}</option>`).join("");
        if(ancien) sel.value = ancien;
        rendreDico();
    }
}
function infoHomonyme(items, it){
    const cle = sansArticle(it.mot || "");
    if(!cle) return { total: 1, num: 1 };
    const groupe = items.filter(x => sansArticle(x.mot || "") === cle);
    if(groupe.length < 2) return { total: 1, num: 1 };
    groupe.sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")));
    return { total: groupe.length, num: groupe.findIndex(x => x.id === it.id) + 1 };
}
function rendreDico(){
    const dico = obtenirOuCreerDictionnairePerso();
    const q = normaliser(document.getElementById("dicoRecherche").value);
    const q2 = sansArticle(document.getElementById("dicoRecherche").value);
    const cat = document.getElementById("dicoFiltreCat").value || "TOUTES";
    const tri = document.getElementById("dicoTri").value;
    const horodatage = i => { const m = String(i.id || "").match(/(\d{10,13})/); if (m) return parseInt(m[1], 10); const d = Date.parse(i.dateAjout || ""); return isNaN(d) ? 0 : d; };
    const nbSp = document.getElementById("nbSansPhrase");
    if(nbSp) nbSp.textContent = String(dico.items.filter(i => !i.aCompleter && (!String(i.phrase || "").trim() || !String(i.traductionPhrase || "").trim() || !String(i.sousCat || "").trim() || !String(i.sousSousCat || "").trim())).length);
    let items = dico.items.filter(i => {
        if(cat !== "TOUTES" && i.cat !== cat) return false;
        if(tri === "sans_phrase" && String(i.phrase || "").trim() && String(i.traductionPhrase || "").trim()) return false;
        if(!q) return true;
        const h = normaliser([i.mot, i.traduction, i.accords, i.irreguliersConjugaison, i.contexte, i.cat, i.sousCat, i.sousSousCat, String(i.sousCat || "").replace(/_/g, " "), String(i.sousSousCat || "").replace(/_/g, " ")].join(" "));
        return h.includes(q) || (q2 && h.includes(q2));
    });
    const attente = items.filter(i => i.aCompleter);
    items = items.filter(i => !i.aCompleter);
    if(tri === "az") items.sort((a, b) => sansArticle(a.mot).localeCompare(sansArticle(b.mot), CFG.langue));
    else if(tri === "fr") items.sort((a, b) => sansArticle(a.traduction).localeCompare(sansArticle(b.traduction), "fr"));
    else items.sort((a, b) => horodatage(b) - horodatage(a));
    document.getElementById("nbDoublons").textContent = String(groupesDoublons().length);
    const MAX = 200;
    const optsCat = sel => dico.categories.map(c => `<option value="${esc(c.valeur)}"${c.valeur === sel ? " selected" : ""}>${esc(c.label)}</option>`).join("");
    const optsSousSousCat = (catVal, scVal, sel) => {
        const catObj = (dico.categories || []).find(c => c.valeur === catVal);
        const scObj = (catObj && Array.isArray(catObj.sousCategories)) ? catObj.sousCategories.find(s => s.valeur === scVal) : null;
        const listeSsc = (scObj && Array.isArray(scObj.sousSousCategories)) ? scObj.sousSousCategories : [];
        let html = `<option value="">(Sous-secteur…)</option>`;
        listeSsc.forEach(ssc => {
            html += `<option value="${esc(ssc.valeur)}"${ssc.valeur === sel ? " selected" : ""}>${esc(ssc.label)}</option>`;
        });
        if(sel && !listeSsc.some(ssc => ssc.valeur === sel)){
            html += `<option value="${esc(sel)}" selected>${esc(sel)}</option>`;
        }
        return html;
    };
    const optsSousCat = (catVal, subSel) => {
        const catObj = dico.categories.find(c => c.valeur === catVal);
        const subs = catObj?.sousCategories || [];
        return `<option value="">(Sous-catégorie)</option>` +
            subs.map(sc => `<option value="${esc(sc.valeur)}"${sc.valeur === subSel ? " selected" : ""}>${esc(sc.label)}</option>`).join("") +
            `<option value="__NOUVELLE__">+ Nouvelle sous-catégorie…</option>`;
    };
    const carte = (i, enAttente) => {
        if(i.id === idEdition) return `<div class="carte-dico" data-id="${esc(i.id)}">
<input data-f="mot" value="${esc(i.mot)}" placeholder="Mot (${CFG.nomLangue})">
<input data-f="traduction" value="${esc(i.traduction)}" placeholder="Traduction (français)">
<select data-f="cat">${optsCat(i.cat)}</select>
<select data-f="sousCat">${optsSousCat(i.cat, i.sousCat)}</select>
<input data-f="sousSousCat" value="${esc(i.sousSousCat || "")}" placeholder="Sous-secteur (optionnel : aliments, partie_cycle...)">
<input data-f="accords" value="${esc(i.accords || "")}" placeholder="Accords / Genre / Pluriel">
<input data-f="phrase" value="${esc(i.phrase)}" placeholder="Phrase d'exemple">
<input data-f="traductionPhrase" value="${esc(i.traductionPhrase)}" placeholder="Traduction de la phrase">
<input data-f="irreguliersConjugaison" value="${esc(i.irreguliersConjugaison || "")}" placeholder="Irréguliers / Conjugaison / Auxiliaire">
<input type="date" data-f="dateAjout" value="${esc((i.dateAjout || "").slice(0, 10))}" title="Date d'ajout">
<select data-f="contexte">${optionsContextesHtml(i.contexte, dico)}</select>
<input data-f="note" value="${esc(i.note)}" placeholder="Note">
<button type="button" data-action="save">✔ Enregistrer</button> <button type="button" data-action="cancel">Annuler</button></div>`;
        const actions = `<span class="cd-actions"><button type="button" data-action="regen" title="Régénérer par IA">✨</button> <button type="button" data-action="edit" title="Modifier">✏️</button> <button type="button" data-action="del" title="Supprimer">🗑</button></span>`;
        const h = infoHomonyme(dico.items, i); const motAffiche = esc(i.mot) + (h.total > 1 ? `<sup>${h.num}</sup>` : ""); if(enAttente) return `<div class="carte-dico cd-attente" data-id="${esc(i.id)}"><div class="cd-it">${motAffiche} ${actions}</div><div class="cd-meta">À compléter · noté le ${esc((i.dateAjout || "").slice(0, 10) || "?")}${i.contexte ? " · 📍 " + esc(i.contexte) : ""}</div></div>`;
        return `<div class="carte-dico" data-id="${esc(i.id)}"><div class="cd-it">${motAffiche} <button type="button" data-parler="mot">🔊</button> ${actions}</div>
<div class="cd-fr">${esc(i.traduction)}</div>
<div class="cd-meta"><select data-cat="1">${optsCat(i.cat)}</select> <select data-souscat="1">${optsSousCat(i.cat, i.sousCat)}</select> <select data-sousouscat="1" title="Sous-secteur">${optsSousSousCat(i.cat, i.sousCat, i.sousSousCat)}</select>${i.dateAjout ? " · " + esc((i.dateAjout || "").slice(0, 10)) : ""} <select data-contexte="1" title="Contexte d'apprentissage">${optionsContextesHtml(i.contexte, dico)}</select>${i.accords ? " · " + esc(i.accords) : ""}</div>
${i.phrase ? `<div class="cd-phrase">${esc(i.phrase)} <button type="button" data-parler="phrase">🔊</button>${i.traductionPhrase ? `<br><span style="font-style:normal;color:#555;">${esc(i.traductionPhrase)}</span>` : ""}</div>` : ""}
${i.irreguliersConjugaison ? `<div class="cd-note">Irrégulier : ${esc(i.irreguliersConjugaison)}</div>` : ""}${i.note ? `<div class="cd-note">${esc(i.note)}</div>` : ""}</div>`;
    };
    document.getElementById("dicoCompte").textContent =
        `${items.length} mot(s)` + (attente.length ? ` · ${attente.length} à compléter` : "") + (items.length > MAX ? ` · affichage des ${MAX} premiers` : "");
    const liste = document.getElementById("dicoListe");
    liste.classList.toggle("masquer", document.getElementById("dicoMasquer").checked);
    liste.innerHTML = attente.map(i => carte(i, true)).join("") + items.slice(0, MAX).map(i => carte(i, false)).join("") ||
        '<div style="padding:16px;color:#555;">Aucun mot trouvé.</div>';
}
async function regenererFicheIa(it, btn){
    const cleGemini = (document.getElementById("geminiApiKey")?.value || localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    if(!cleGemini){
        statutRapide("Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés).", "#b00000");
        return;
    }
    const modeleGemini = MODELE_GEMINI;
    const dico = obtenirOuCreerDictionnairePerso();
    const txtOrig = btn ? btn.textContent : "✨";
    if(btn){ btn.disabled = true; btn.textContent = "⏳"; }
    statutRapide(`Régénération Gemini : ${it.mot}…`, "#003366");
    try {
        const prompt = construirePromptDico(it.mot, "CIBLE_VERS_FR", resumerCategoriesPourPrompt(dico));
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modeleGemini}:generateContent?key=${encodeURIComponent(cleGemini)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(45000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.3, maxOutputTokens: 4096, responseMimeType: "application/json" }
            })
        });
        if(!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        const texte = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        const matchJson = texte.match(/\{[\s\S]*\}/);
        if(!matchJson) throw new Error("Réponse JSON introuvable.");
        const f = JSON.parse(matchJson[0]);
        if(!(f.mot_cible || f.mot_it) || !f.traduction_fr || !(f.phrase_cible || f.phrase_it))
            throw new Error("Réponse sans phrase");

        const motCible = f.mot_cible || f.mot_it;
        it.mot = motCible;
        it.traduction = f.traduction_fr;
        it.depart = it.traduction;
        it.solution = it.mot;
        it.phrase = f.phrase_cible || f.phrase_it || "";
        it.traductionPhrase = f.phrase_fr || "";
        it.accords = f.accords || "";
        it.irreguliersConjugaison = f.irreguliers_conjugaison || "";
        it.note = f.note || "";
        if((!it.cat || it.cat === "general" || !String(it.sousCat || "").trim()) && (f.categorie_suggeree || f.sous_categorie_suggeree)){
            const { cat, sousCat } = assurerCategorieEtSousCat(dico, f.categorie_suggeree || it.cat, f.sous_categorie_suggeree);
            if(cat && (!it.cat || it.cat === "general")) it.cat = cat;
            if(sousCat && !String(it.sousCat || "").trim()) it.sousCat = sousCat;
        }
        const rawSsc = String(f.sous_sous_categorie_suggeree || f.sous_sous_categorie || f.sousSousCat || "").trim();
        if(rawSsc){
            const valSsc = slugifierCategorie(rawSsc);
            it.sousSousCat = valSsc;
            const catObj = (dico.categories || []).find(c => c.valeur === it.cat);
            const scObj = (catObj && Array.isArray(catObj.sousCategories)) ? catObj.sousCategories.find(s => s.valeur === it.sousCat) : null;
            if(scObj){
                if(!Array.isArray(scObj.sousSousCategories)) scObj.sousSousCategories = [];
                if(!scObj.sousSousCategories.some(x => x.valeur === valSsc)) scObj.sousSousCategories.push({ valeur: valSsc, label: rawSsc });
            }
        }
        it.aCompleter = false;
        it.maj = Date.now();
        sauverLocal();
        rendreDico();
        statutRapide(`Fiche régénérée avec Gemini : ${it.mot}`, "#0b6e29");
    } catch(e){
        statutRapide(`Échec régénération (${it.mot}) : ${e.message}`, "#b00000");
    } finally {
        if(btn){ btn.disabled = false; btn.textContent = txtOrig; }
    }
}

document.getElementById("dicoListe").addEventListener("click", e => {
    const c = e.target.closest(".carte-dico");
    if(!c) return;
    const dico = obtenirOuCreerDictionnairePerso();
    const it = dico.items.find(x => x.id === c.dataset.id);
    if(!it) return;
    const btnRegen = e.target.closest('[data-action="regen"]');
    if(btnRegen){ regenererFicheIa(it, btnRegen); return; }
    const act = e.target.closest("[data-action]");
    if(act){
        const a = act.dataset.action;
        if(a === "edit"){ idEdition = it.id; rendreDico(); }
        else if(a === "cancel"){ idEdition = null; rendreDico(); }
        else if(a === "save"){
            c.querySelectorAll("[data-f]").forEach(el => { it[el.dataset.f] = el.value.trim(); });
            if(it.depart) it.depart = it.traduction;
            if(it.solution) it.solution = it.mot;
            if(it.mot && it.traduction) it.aCompleter = false;
            it.maj = Date.now(); idEdition = null; dicoModifie = true;
            sauverLocal(); rendreDico();
        } else if(a === "del"){
            if(!confirm(`Supprimer « ${it.mot} » du dictionnaire ?`)) return;
            dico.items = dico.items.filter(x => x.id !== it.id);
            const sup = lireSupprimes(); sup[it.id] = Date.now(); ecrireSupprimes(sup);
            dicoModifie = true; sauverLocal(); rendreDico();
        }
        return;
    }
    if(e.target.closest("input,select")) return;
    const bp = e.target.closest("[data-parler]");
    if(bp){ parlerTexte(bp.dataset.parler === "phrase" ? it.phrase : it.mot, "it"); return; }
    c.classList.toggle("revele");
});
document.getElementById("dicoListe").addEventListener("change", e => {
    const carteEl = e.target.closest(".carte-dico");
    if(!carteEl) return;
    const dico = obtenirOuCreerDictionnairePerso();
    const it = dico.items.find(x => x.id === carteEl.dataset.id);
    if(!it) return;

    const selCat = e.target.closest("select[data-cat]");
    if(selCat){
        it.cat = selCat.value; it.sousCat = ""; it.sousSousCat = ""; it.maj = Date.now(); dicoModifie = true;
        sauverLocal(); rendreDico();
        return;
    }
    const selSousSousCat = e.target.closest("select[data-sousouscat]");
    if(selSousSousCat){
        it.sousSousCat = selSousSousCat.value; it.maj = Date.now(); dicoModifie = true;
        sauverLocal(); rendreDico();
        return;
    }
    const selCtxCarte = e.target.closest("select[data-contexte]");
    if(selCtxCarte){
        let val = selCtxCarte.value;
        if(val === "__NOUVEAU_CTX__"){
            val = (prompt("Nouveau contexte (ex : Film avec Marco, Cours du mardi…) :", it.contexte || "") || "").trim();
        }
        it.contexte = val; it.maj = Date.now(); dicoModifie = true;
        sauverLocal(); rendreDico();
        return;
    }
    const selEditCtx = e.target.closest('select[data-f="contexte"]');
    if(selEditCtx && selEditCtx.value === "__NOUVEAU_CTX__"){
        const val = (prompt("Nouveau contexte (ex : Film avec Marco, Cours du mardi…) :", it.contexte || "") || "").trim();
        selEditCtx.innerHTML = optionsContextesHtml(val, dico);
        selEditCtx.value = val;
        return;
    }
    const selSous = e.target.closest("select[data-souscat]");
    if(selSous){
        let val = selSous.value;
        if(val === "__NOUVELLE__") val = creerSousCategorieInteractive(dico, it.cat);
        it.sousCat = val; it.maj = Date.now(); dicoModifie = true;
        sauverLocal(); rendreDico();
        return;
    }
    const selEditCat = e.target.closest('select[data-f="cat"]');
    if(selEditCat){
        const selEditSous = carteEl.querySelector('select[data-f="sousCat"]');
        if(selEditSous){
            const catObj = dico.categories.find(c => c.valeur === selEditCat.value);
            selEditSous.innerHTML = `<option value="">(Sous-catégorie)</option>` +
                (catObj?.sousCategories || []).map(sc => `<option value="${esc(sc.valeur)}">${esc(sc.label)}</option>`).join("") +
                `<option value="__NOUVELLE__">+ Nouvelle sous-catégorie…</option>`;
        }
        return;
    }
    const selEditSous = e.target.closest('select[data-f="sousCat"]');
    if(selEditSous && selEditSous.value === "__NOUVELLE__"){
        const catActuelle = carteEl.querySelector('select[data-f="cat"]')?.value || it.cat;
        const val = creerSousCategorieInteractive(dico, catActuelle);
        const catObj = dico.categories.find(c => c.valeur === catActuelle);
        selEditSous.innerHTML = `<option value="">(Sous-catégorie)</option>` +
            (catObj?.sousCategories || []).map(sc => `<option value="${esc(sc.valeur)}"${sc.valeur === val ? " selected" : ""}>${esc(sc.label)}</option>`).join("") +
            `<option value="__NOUVELLE__">+ Nouvelle sous-catégorie…</option>`;
    }
});

// --- Mode écoute (voiture)
const CLE_VOITURE = CFG.prefixeLangue + "voiture";
const voiture = { actif: false, token: 0, file: [], idx: 0, annule: null };
let verrou = null;
function lireReglagesVoiture(){ try { return JSON.parse(localStorage.getItem(CLE_VOITURE) || "{}"); } catch(e){ return {}; } }
function memoVoiture(){
    const r = {};
    ["vSource", "vFiche", "vCat", "vSousCat", "vContexte", "vDate", "vOrdre", "vPauseRep", "vPauseRepet", "vVitesse"].forEach(id => { r[id] = document.getElementById(id).value; });
    ["vMotIt", "vBoucle", "vRappel", "vNote"].forEach(id => { r[id] = document.getElementById(id).checked; });
    try { localStorage.setItem(CLE_VOITURE, JSON.stringify(r)); } catch(e){}
}
function majSourceVoiture(){
    const gram = document.getElementById("vSource").value === "gram";
    document.querySelectorAll(".opt-dico").forEach(e => { e.style.display = gram ? "none" : ""; });
    document.querySelectorAll(".opt-gram").forEach(e => { e.style.display = gram ? "" : "none"; });
    document.getElementById("vOrdre").innerHTML = gram
        ? '<option value="serie">Par rubrique (série)</option><option value="alea">Aléatoire</option>'
        : '<option value="alea">Aléatoire</option><option value="recent">Plus récents d\'abord</option><option value="az">Alphabétique</option>';
    if(gram){
        const gs = fiches.filter(f => f.activite !== "dictionnaire" && f.items.some(i => i.exercice));
        document.getElementById("vFiche").innerHTML = gs.map(f => `<option value="${esc(f.id)}">${esc((f.theme ? f.theme + " · " : "") + f.titre)}</option>`).join("");
    }
    remplirCatsVoiture();
    voiture.file = []; voiture.idx = 0;
}
function remplirSousCatsVoiture(){
    const gram = document.getElementById("vSource").value === "gram";
    const lbl = document.getElementById("lblVSousCat");
    const sel = document.getElementById("vSousCat");
    if(!lbl || !sel) return;
    const catVal = document.getElementById("vCat").value;
    if(gram || !catVal || catVal === "TOUTES"){
        lbl.style.display = "none";
        sel.innerHTML = '<option value="TOUTES">Toutes</option>';
        return;
    }
    const catObj = obtenirOuCreerDictionnairePerso().categories.find(c => c.valeur === catVal);
    const subs = catObj?.sousCategories || [];
    sel.innerHTML = '<option value="TOUTES">Toutes</option>' + subs.map(s => `<option value="${esc(s.valeur)}">${esc(s.label)}</option>`).join("");
    lbl.style.display = subs.length ? "" : "none";
}

function remplirContextesVoiture(){
    const sel = document.getElementById("vContexte");
    if(!sel) return;
    const ancien = sel.value;
    const dico = obtenirOuCreerDictionnairePerso();
    const base = [
        `Cours d'${CFG.nomLangue}`,
        "Conversation",
        "Film / Série",
        "Lecture / Article",
        "Discussion",
        "Voyage"
    ];
    const connus = new Set(base);
    (dico?.items || []).forEach(x => { if(x.contexte && x.contexte.trim()) connus.add(x.contexte.trim()); });
    sel.innerHTML = '<option value="TOUS">Tous les contextes</option>' +
        Array.from(connus).map(c => `<option value="${esc(c)}">📍 ${esc(c)}</option>`).join("");
    if(ancien && Array.from(sel.options).some(o => o.value === ancien)) sel.value = ancien;
}
function assurerRechercheVoiture(){
    if(document.getElementById("vRecherche")) return;
    const selDate = document.getElementById("vDate");
    if(!selDate || !selDate.parentElement) return;
    const lbl = document.createElement("label");
    lbl.style.marginLeft = "6px";
    lbl.innerHTML = 'Thème <input id="vRecherche" type="search" placeholder="ex: partie cycle, atelier…" style="width:185px;padding:6px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:inherit;background:#fff;box-sizing:border-box;">';
    selDate.parentElement.insertAdjacentElement("afterend", lbl);
    const inp = document.getElementById("vRecherche");
    if(inp){
        inp.addEventListener("input", () => {
            voiture.file = [];
            voiture.idx = 0;
        });
    }
}
function remplirDatesVoiture(){
    assurerRechercheVoiture();
    const sel = document.getElementById("vDate");
    if(!sel) return;
    const ancien = sel.value;
    const dico = obtenirOuCreerDictionnairePerso();
    const ctx = document.getElementById("vContexte")?.value || "TOUS";
    const cat = document.getElementById("vCat")?.value || "TOUTES";
    const sousCat = document.getElementById("vSousCat")?.value || "TOUTES";
    const comptes = new Map();
    (dico?.items || []).forEach(x => {
        if(x.aCompleter || !x.mot || !x.traduction) return;
        if(ctx !== "TOUS" && (x.contexte || "").trim() !== ctx) return;
        if(cat !== "TOUTES" && x.cat !== cat) return;
        if(cat !== "TOUTES" && sousCat !== "TOUTES" && x.sousCat !== sousCat) return;
        const d = (x.dateAjout || "").trim().slice(0, 10);
        if(d) comptes.set(d, (comptes.get(d) || 0) + 1);
    });
    const dates = Array.from(comptes.keys()).sort((a, b) => b.localeCompare(a));
    sel.innerHTML =
        '<option value="TOUTES">Toutes les dates</option>' +
        '<option value="AUJOURDHUI">Aujourd\'hui</option>' +
        '<option value="7J">7 derniers jours</option>' +
        '<option value="30J">30 derniers jours</option>' +
        dates.map(d => `<option value="${esc(d)}">📅 ${esc(d)} (${comptes.get(d)})</option>`).join("");
    sel.value = (ancien && Array.from(sel.options).some(o => o.value === ancien)) ? ancien : "TOUTES";
}

function remplirCatsVoiture(){
    const gram = document.getElementById("vSource").value === "gram";
    const cats = gram ? ((fiches.find(f => f && f.id === document.getElementById("vFiche").value) || {}).categories || []) : obtenirOuCreerDictionnairePerso().categories;
    document.getElementById("vCat").innerHTML = '<option value="TOUTES">Toutes</option>' + cats.map(c => `<option value="${esc(c.valeur)}">${esc(c.label)}</option>`).join("");
    remplirSousCatsVoiture();
    remplirContextesVoiture();
    remplirDatesVoiture();
}
function preparerVoiture(){
    const r = lireReglagesVoiture();
    if(r.vSource) document.getElementById("vSource").value = r.vSource;
    majSourceVoiture();
    if(r.vFiche && [...document.getElementById("vFiche").options].some(o => o.value === r.vFiche)){ document.getElementById("vFiche").value = r.vFiche; remplirCatsVoiture(); }
    Object.keys(r).forEach(id => {
        if(id === "vSource" || id === "vFiche") return;
        const el = document.getElementById(id);
        if(!el) return;
        if(typeof r[id] === "boolean") el.checked = r[id]; else el.value = r[id];
    });
    if(!document.getElementById("vCat").value) document.getElementById("vCat").value = "TOUTES";
    remplirSousCatsVoiture();
    if(r.vSousCat && [...document.getElementById("vSousCat").options].some(o => o.value === r.vSousCat)){
        document.getElementById("vSousCat").value = r.vSousCat;
    }
    remplirContextesVoiture();
    if(r.vContexte && [...document.getElementById("vContexte").options].some(o => o.value === r.vContexte)){
        document.getElementById("vContexte").value = r.vContexte;
    }
    remplirDatesVoiture();
    if(r.vDate && [...document.getElementById("vDate").options].some(o => o.value === r.vDate)){
        document.getElementById("vDate").value = r.vDate;
    }
}
function langueDepart(it){
    if(it.langueDepart === "fr") return "fr";
    if(["it", "en", "cible"].includes(it.langueDepart)) return "it";
    return /^\s*(traduis|écris|ecris)/i.test(it.cible || "") ? "fr" : "it";
}
function construireFileGrammaire(){
    const fiche = fiches.find(f => f && f.id === document.getElementById("vFiche").value);
    if(!fiche) return [];
    const cat = document.getElementById("vCat").value, ordre = document.getElementById("vOrdre").value;
    let l = fiche.items.filter(i => i.exercice && i.depart && i.solution && (cat === "TOUTES" || i.cat === cat));
    if(ordre === "alea"){
        for(let k = l.length - 1; k > 0; k--){ const j = Math.floor(Math.random() * (k + 1)); [l[k], l[j]] = [l[j], l[k]]; }
    } else {
        const rang = i => Math.max(0, (fiche.categories || []).findIndex(c => c.valeur === i.cat));
        l = l.map((i, k) => [i, k]).sort((x, y) => rang(x[0]) - rang(y[0]) || x[1] - y[1]).map(x => x[0]);
    }
    return l;
}
function afficherGram(it, etat, principal, secondaire){
    document.getElementById("vEtat").textContent = etat;
    document.getElementById("vMain").textContent = principal;
    document.getElementById("vSub").textContent = secondaire || "";
    document.getElementById("vCompteur").textContent = `${voiture.idx + 1} / ${voiture.file.length}`;
}
async function tourGrammaire(it, ok){
    const cat = (voiture.fiche.categories || []).find(c => c.valeur === it.cat);
    if(document.getElementById("vOrdre").value === "serie" && it.cat !== voiture.derniereCat){
        voiture.derniereCat = it.cat;
        if(cat && document.getElementById("vRappel").checked){
            afficherGram(it, "Nouvelle rubrique", cat.label, cat.rappel);
            await parlerPromesse(cat.label + (cat.rappelOral ? ". " + cat.rappelOral : ""), "fr", 1); if(!ok()) return;
            await attendreVoiture(1.5); if(!ok()) return;
        }
    }
    afficherGram(it, "Écoute et réponds", it.depart, it.cible);
    if(it.cible){ await parlerPromesse(it.cible.replace(/\s*:\s*$/, ""), "fr", 1); if(!ok()) return; }
    await parlerPromesse(it.depart, langueDepart(it), 1); if(!ok()) return;
    const mots = it.solution.trim().split(/\s+/).length;
    await attendreVoiture((parseFloat(document.getElementById("vPauseRep").value) || 4) + 0.35 * mots); if(!ok()) return;
    afficherGram(it, "Réponse — répète", it.solution, it.note);
    await parlerPromesse(it.solution, "it", 2); if(!ok()) return;
    await attendreVoiture(document.getElementById("vPauseRepet").value); if(!ok()) return;
    if(document.getElementById("vNote").checked && it.note) await parlerPromesse(it.note, "fr", 1);
}
function construireFileVoiture(){
    if(document.getElementById("vSource").value === "gram") return construireFileGrammaire();
    const dico = obtenirOuCreerDictionnairePerso();
    const cat = document.getElementById("vCat").value;
    const sousCat = document.getElementById("vSousCat")?.value || "TOUTES";
    const ctx = document.getElementById("vContexte")?.value || "TOUS";
    const dateFiltre = document.getElementById("vDate")?.value || "TOUTES";
    const auj = new Date().toISOString().slice(0, 10);
    const limiteJours = j => new Date(Date.now() - j * 86400000).toISOString().slice(0, 10);
    const okDate = d => {
        if(dateFiltre === "TOUTES") return true;
        if(!d) return false;
        if(dateFiltre === "AUJOURDHUI") return d === auj;
        if(dateFiltre === "7J") return d >= limiteJours(7);
        if(dateFiltre === "30J") return d >= limiteJours(30);
        return d === dateFiltre;
    };
    const ordre = document.getElementById("vOrdre").value;
        const qTheme = normaliser(document.getElementById("vRecherche")?.value || "");
    const okTheme = i => {
        if(!qTheme) return true;
        const h = normaliser([i.mot, i.traduction, i.cat, i.sousCat, i.sousSousCat, String(i.sousCat || "").replace(/_/g, " "), String(i.sousSousCat || "").replace(/_/g, " "), i.contexte].join(" "));
        return h.includes(qTheme);
    };
    const l = dico.items.filter(i => !i.aCompleter && i.mot && i.traduction && (cat === "TOUTES" || i.cat === cat) && (cat === "TOUTES" || sousCat === "TOUTES" || i.sousCat === sousCat) && (ctx === "TOUS" || (i.contexte || "").trim() === ctx) && okDate((i.dateAjout || "").trim().slice(0, 10)) && okTheme(i));
    if(ordre === "alea"){
        for(let k = l.length - 1; k > 0; k--){ const j = Math.floor(Math.random() * (k + 1)); [l[k], l[j]] = [l[j], l[k]]; }
    } else if(ordre === "recent"){
        const h = i => parseInt(String(i.id || "").replace(/\D/g, ""), 10) || 0;
        l.sort((a, b) => h(b) - h(a));
    } else l.sort((a, b) => sansArticle(a.mot).localeCompare(sansArticle(b.mot), CFG.langue));
    return l;
}
async function verrouEcran(on){
    try {
        if(on && "wakeLock" in navigator) verrou = await navigator.wakeLock.request("screen");
        else if(verrou){ await verrou.release(); verrou = null; }
    } catch(e){}
}
document.addEventListener("visibilitychange", () => { if(!document.hidden && voiture.actif) verrouEcran(true); });
function parlerPromesse(txt, l2, slot){
    return new Promise(res => {
        if(!txt || !("speechSynthesis" in window)){ res(); return; }
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(txt);
        const nom = document.getElementById(`voix_${l2}_${slot || slotVoix}`)?.value;
        const v = voixCache.find(x => x.name === nom);
        if(v){ u.voice = v; u.lang = v.lang; } else u.lang = l2 === "it" ? CFG.codeVoix : "fr-FR";
        u.rate = parseFloat(document.getElementById("vVitesse").value) || 0.9;
        u.onend = u.onerror = () => res();
        speechSynthesis.speak(u);
    });
}
function attendreVoiture(sec){
    return new Promise(res => {
        const t = setTimeout(res, Math.max(0.5, parseFloat(sec) || 4) * 1000);
        voiture.annule = () => { clearTimeout(t); res(); };
    });
}
function afficherVoiture(it, etat, phase){
    document.getElementById("vEtat").textContent = etat;
    if(phase === "fr"){
        document.getElementById("vMain").textContent = it.traduction;
        document.getElementById("vSub").textContent = "";
    } else if(phase === "it"){
        document.getElementById("vMain").textContent = it.mot;
        const repere = [(it.dateAjout || "").slice(0, 10), it.contexte ? "📍 " + it.contexte : ""].filter(Boolean).join(" · ");
        document.getElementById("vSub").textContent = repere ? `${it.traduction} (${repere})` : it.traduction;
    } else if(phase === "phrase_fr"){
        document.getElementById("vMain").textContent = it.mot;
        document.getElementById("vSub").textContent = it.traductionPhrase || "";
    } else {
        document.getElementById("vMain").textContent = it.phrase || it.mot;
        document.getElementById("vSub").textContent = it.traductionPhrase || it.traduction;
    }
    document.getElementById("vCompteur").textContent = `${voiture.idx + 1} / ${voiture.file.length}`;
}
async function boucleVoiture(token){
    const ok = () => voiture.actif && voiture.token === token;
    while(ok()){
        if(voiture.idx >= voiture.file.length){
            if(!document.getElementById("vBoucle").checked){ arreterVoiture("Terminé"); return; }
            voiture.file = construireFileVoiture(); voiture.idx = 0;
            if(!voiture.file.length){ arreterVoiture("Aucun mot disponible"); return; }
        }
        const it = voiture.file[voiture.idx];
        if(voiture.source === "gram"){ await tourGrammaire(it, ok); if(!ok()) return; voiture.idx++; continue; }

        // 1. Mot en français -> pause -> Mot dans la langue cible
        afficherVoiture(it, `Mot · traduis en ${CFG.nomLangue}…`, "fr");
        await parlerPromesse(it.traduction, "fr"); if(!ok()) return;
        await attendreVoiture(document.getElementById("vPauseRep").value); if(!ok()) return;
        afficherVoiture(it, "Mot · écoute puis répète", "it");
        await parlerPromesse(it.mot, "it"); if(!ok()) return;

        // 2. Phrase d'exemple en français (si présente) -> pause -> Phrase d'exemple dans la langue cible
        if(it.phrase){
            await attendreVoiture(Math.min(2, parseFloat(document.getElementById("vPauseRepet").value) || 2)); if(!ok()) return;
            if(it.traductionPhrase){
                afficherVoiture(it, `Exemple · traduis en ${CFG.nomLangue}…`, "phrase_fr");
                await parlerPromesse(it.traductionPhrase, "fr"); if(!ok()) return;
                const motsPh = it.phrase.trim().split(/\s+/).length;
                await attendreVoiture((parseFloat(document.getElementById("vPauseRep").value) || 4) + 0.25 * motsPh); if(!ok()) return;
            }
            afficherVoiture(it, "Exemple · écoute puis répète", "phrase_it");
            await parlerPromesse(it.phrase, "it"); if(!ok()) return;
        }
        await attendreVoiture(document.getElementById("vPauseRepet").value); if(!ok()) return;
        voiture.idx++;
    }
}
function lancerVoiture(){
    memoVoiture();
    voiture.source = document.getElementById("vSource").value;
    voiture.fiche = fiches.find(f => f && f.id === document.getElementById("vFiche").value) || null;
    voiture.derniereCat = null;
    if(voiture.source === "gram" && !voiture.fiche){ document.getElementById("vEtat").textContent = "Aucune fiche de grammaire chargée."; return; }
    if(!voiture.file.length || voiture.idx >= voiture.file.length){ voiture.file = construireFileVoiture(); voiture.idx = 0; }
    if(!voiture.file.length){ document.getElementById("vEtat").textContent = "Aucun mot disponible."; return; }
    voiture.actif = true; voiture.token++;
    document.getElementById("vPlay").textContent = "⏸";
    verrouEcran(true);
    boucleVoiture(voiture.token);
}
function arreterVoiture(msg){
    const etaitActif = voiture.actif;
    voiture.actif = false; voiture.token++;
    if(voiture.annule) voiture.annule();
    if("speechSynthesis" in window) speechSynthesis.cancel();
    verrouEcran(false);
    const b = document.getElementById("vPlay");
    if(b) b.textContent = "▶";
    if(msg || etaitActif){ const e = document.getElementById("vEtat"); if(e) e.textContent = msg || "En pause"; }
}
function basculerLectureVoiture(){ if(voiture.actif) arreterVoiture(); else lancerVoiture(); }
function sauterVoiture(delta){
    if(!voiture.file.length) return;
    const relance = voiture.actif;
    voiture.token++; if(voiture.annule) voiture.annule();
    if("speechSynthesis" in window) speechSynthesis.cancel();
    voiture.idx = Math.max(0, Math.min(voiture.file.length - 1, voiture.idx + delta));
    afficherVoiture(voiture.file[voiture.idx], "Prêt", "fr");
    if(relance){ voiture.token++; boucleVoiture(voiture.token); }
}
function suivantVoiture(){ sauterVoiture(1); }
function precedentVoiture(){ sauterVoiture(-1); }
document.getElementById("vSource").addEventListener("change", () => { majSourceVoiture(); memoVoiture(); });
document.getElementById("vFiche").addEventListener("change", () => { remplirCatsVoiture(); voiture.file = []; voiture.idx = 0; memoVoiture(); });
["vCat", "vSousCat", "vContexte", "vDate", "vOrdre", "vPauseRep", "vPauseRepet", "vVitesse", "vMotIt", "vBoucle", "vRappel", "vNote"].forEach(id => {
    const el = document.getElementById(id);
    if(!el) return;
    el.addEventListener("change", () => {
        if(id === "vCat"){ remplirSousCatsVoiture(); remplirDatesVoiture(); }
        if(id === "vSousCat" || id === "vContexte") remplirDatesVoiture();
        memoVoiture();
        if(id === "vCat" || id === "vSousCat" || id === "vContexte" || id === "vDate" || id === "vOrdre"){ voiture.file = []; voiture.idx = 0; }
    });
});

// --- Cours de grammaire
function mdCours(t){ return esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"); }
function rendreCours(){
    const box = document.getElementById("coursBox");
    const c = ficheActuelle && ficheActuelle.cours;
    if(!c){ box.style.display = "none"; box.dataset.fiche = ""; return; }
    box.style.display = "block";
    if(box.dataset.fiche === ficheActuelle.id) return;
    box.dataset.fiche = ficheActuelle.id;
    box.open = false;
    document.getElementById("coursTitre").textContent = "📘 " + (c.titre || "Cours");
    document.getElementById("coursContenu").innerHTML = c.sections.map(sec => {
        let h = `<h4>${esc(sec.titre || "")}</h4>`;
        if(sec.texte) h += String(sec.texte).split(/\n\s*\n/).map(par => `<p>${mdCours(par)}</p>`).join("");
        if(Array.isArray(sec.points) && sec.points.length) h += "<ul>" + sec.points.map(pt => `<li>${mdCours(pt)}</li>`).join("") + "</ul>";
        if(sec.tableau && Array.isArray(sec.tableau.lignes)){
            h += '<div class="cours-table"><table>' +
                (Array.isArray(sec.tableau.entetes) ? "<tr>" + sec.tableau.entetes.map(e => `<th>${esc(e)}</th>`).join("") + "</tr>" : "") +
                sec.tableau.lignes.map(l => "<tr>" + l.map(cell => `<td>${mdCours(cell)}</td>`).join("") + "</tr>").join("") +
                "</table></div>";
        }
        if(Array.isArray(sec.exemples)) h += sec.exemples.map(x => `<div class="cours-ex"><span class="ex-it">${esc(x.cible || x.it)}</span> <button type="button" data-ex="${esc(x.cible || x.it)}" title="Écouter">🔊</button><div class="ex-fr">${esc(x.fr || "")}</div></div>`).join("");
        if(sec.astuce) h += `<div class="cours-astuce">💡 ${mdCours(sec.astuce)}</div>`;
        return `<section>${h}</section>`;
    }).join("");
}
document.getElementById("coursContenu").addEventListener("click", e => {
    const b = e.target.closest("[data-ex]");
    if(b) parlerTexte(b.dataset.ex, "it");
});

const CLE_RAPPEL_AUTO = CFG.prefixeLangue + "rappel_auto";
function basculerRappel(){
    const rb = document.getElementById("rappelBox");
    rb.style.display = rb.style.display === "none" ? "block" : "none";
}
function majRappelAuto(){
    try { localStorage.setItem(CLE_RAPPEL_AUTO, document.getElementById("rappelAuto").checked ? "1" : "0"); } catch(e){}
    if(courant) document.getElementById("rappelBox").style.display = document.getElementById("rappelAuto").checked ? "block" : "none";
}
try { document.getElementById("rappelAuto").checked = localStorage.getItem(CLE_RAPPEL_AUTO) === "1"; } catch(e){}

// --- Mode simple / complet (préfixé par langue)
const CLE_MODE = CFG.prefixeLangue + "mode";
function appliquerMode(simple){
    document.body.classList.toggle("simple", simple);
    const b = document.getElementById("btnMode");
    if(b) b.innerHTML = simple ? '⚙<span class="lib"> Réglages</span>' : '✕<span class="lib"> Mode simple</span>';
    try { localStorage.setItem(CLE_MODE, simple ? "simple" : "complet"); } catch(e){}
}
function basculerMode(){ appliquerMode(!document.body.classList.contains("simple")); }
(function(){
    let m = null;
    try { m = localStorage.getItem(CLE_MODE); } catch(e){}
    if(/[?&]simple/.test(location.search)) m = "simple";
    else if(/[?&]complet/.test(location.search)) m = "complet";
    appliquerMode(m === "simple");
})();

// --- Sélecteur de fiche lisible
function majBoutonFiche(){
    const b = document.getElementById("btnFiche");
    if(!b) return;
    b.innerHTML = ficheActuelle
        ? `<span class="badge-niv">${esc(ficheActuelle.niveau)}</span><span class="fb-titre">${esc(ficheActuelle.titre)}</span><span class="fb-fleche">▾</span>`
        : 'Choisir une fiche <span class="fb-fleche">▾</span>';
}
function rendreSelecteurFiches(){
    const sel = document.getElementById("selectFiche"), q = normaliser(document.getElementById("sfRecherche").value);
    let html = "";
    sel.querySelectorAll("optgroup").forEach(og => {
        const lignes = [...og.children].filter(op => !q || normaliser(og.label + " " + op.textContent).includes(q));
        if(!lignes.length) return;
        html += `<div class="sf-theme">${esc(og.label)}</div>` + lignes.map(op => {
            const f = fiches.find(x => x && x.id === op.value);
            if(!f) return "";
            const n = f.items.length, unite = f.activite === "dictionnaire" ? (n > 1 ? "mots" : "mot") : (n > 1 ? "exercices" : "exercice");
            return `<button type="button" class="sf-fiche${op.value === sel.value ? " actif" : ""}" data-id="${esc(f.id)}"><span class="badge-niv">${esc(f.niveau)}</span><span class="sf-titre">${esc(f.titre)}</span><span class="sf-meta">${n} ${unite}${f.cours ? " · 📘 cours" : ""}</span></button>`;
        }).join("");
    });
    document.getElementById("sfListe").innerHTML = html || '<div style="padding:16px;color:#555;">Aucune fiche trouvée.</div>';
}
function fermerSelecteurFiches(){ document.getElementById("selecteurFiches").style.display = "none"; }
function ouvrirSelecteurFiches(){
    let o = document.getElementById("selecteurFiches");
    if(!o){
        o = document.createElement("div");
        o.id = "selecteurFiches";
        o.innerHTML = '<div class="sf-panneau"><div class="sf-tete"><input type="search" id="sfRecherche" placeholder="Rechercher une fiche…" autocomplete="off"><button type="button" id="sfFermer" aria-label="Fermer">✕</button></div><div id="sfListe"></div></div>';
        document.body.appendChild(o);
        o.addEventListener("click", e => {
            if(e.target === o || e.target.id === "sfFermer"){ fermerSelecteurFiches(); return; }
            const b = e.target.closest(".sf-fiche");
            if(!b) return;
            const sel = document.getElementById("selectFiche");
            sel.value = b.dataset.id;
            sel.dispatchEvent(new Event("change"));
            fermerSelecteurFiches();
        });
        document.getElementById("sfRecherche").addEventListener("input", rendreSelecteurFiches);
        document.addEventListener("keydown", e => { if(e.key === "Escape") fermerSelecteurFiches(); });
    }
    document.getElementById("sfRecherche").value = "";
    rendreSelecteurFiches();
    o.style.display = "block";
    const actif = o.querySelector(".sf-fiche.actif"); if(actif) actif.scrollIntoView({ block: "center" });
}
(function installerSelecteurFiches(){
    const sel = document.getElementById("selectFiche");
    if(!sel) return;
    const st = document.createElement("style");
    st.textContent = `.fiche-btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:8px 12px;border:1px solid #8ea3b8;border-radius:10px;background:#eef3fa;font-size:15px;max-width:100%;text-align:left;cursor:pointer}
.fb-titre{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fb-fleche{flex:none;color:#4a5b6c}
.badge-niv{background:#003366;color:#fff;border-radius:6px;padding:2px 7px;font-size:12px;font-weight:bold;flex:none}
#selecteurFiches{display:none;position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.45)}
.sf-panneau{position:absolute;left:0;right:0;bottom:0;top:6%;max-width:640px;margin:0 auto;background:#fff;border-radius:16px 16px 0 0;display:flex;flex-direction:column;overflow:hidden}
.sf-tete{display:flex;gap:8px;padding:10px;border-bottom:1px solid #dde4ec}.sf-tete input{flex:1;padding:10px;font-size:16px}.sf-tete button{min-width:48px;font-size:18px;border:1px solid #8ea3b8;border-radius:8px;background:#fff}
#sfListe{overflow-y:auto;padding:0 10px 28px}
.sf-theme{position:sticky;top:0;z-index:1;background:#003366;color:#fff;font-weight:bold;padding:9px 10px;margin:14px -10px 6px;font-size:14px;letter-spacing:.3px}
.sf-fiche{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;align-items:center;width:100%;text-align:left;padding:12px;margin:6px 0;border:1px solid #cfd8e3;border-radius:10px;background:#fff;font-size:16px;cursor:pointer}
.sf-fiche.actif{border-color:#003366;background:#eaf1fb;box-shadow:inset 4px 0 0 #003366}
.sf-titre{font-weight:600}.sf-meta{grid-column:2;font-size:12px;color:#5b6b7c}`;
    document.head.appendChild(st);
    sel.style.cssText = "position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;";
    const b = document.createElement("button");
    b.type = "button"; b.id = "btnFiche"; b.className = "fiche-btn"; b.onclick = ouvrirSelecteurFiches;
    sel.parentNode.insertBefore(b, sel.nextSibling);
})();

// --- Export vers Anki
const CLE_ANKI = CFG.prefixeLangue + "anki_exportes";
function lireAnkiExportes(){ try { return JSON.parse(localStorage.getItem(CLE_ANKI) || "{}"); } catch(e){ return {}; } }
function champAnki(t){ return String(t == null ? "" : t).replace(/\t/g, " ").replace(/\r?\n/g, " "); }
function noteAnki(i){
    const e = x => esc(champAnki(x));
    let recto = `<b>${e(i.traduction)}</b>`;
    if(i.traductionPhrase) recto += `<br><i>${e(i.traductionPhrase)}</i>`;
    recto += `<!--${CFG.langue}:${champAnki(i.id).replace(/-+/g, "_")}-->`;
    let verso = `<b>${e(i.mot)}</b>`;
    if(i.phrase) verso += `<br><i>${e(i.phrase)}</i>`;
    const gram = [i.accords, i.irreguliersConjugaison].filter(Boolean).join(" • ");
    if(gram) verso += `<br><small>${e(gram)}</small>`;
    if(i.note) verso += `<br><small>${e(i.note)}</small>`;
    const tags = [CFG.nomLangue, i.cat].filter(Boolean).map(t => String(t).replace(/\s+/g, "_")).join(" ");
    return [recto, verso, tags].join("\t");
}
function motsPourAnki(tout){
    const deja = lireAnkiExportes();
    return obtenirOuCreerDictionnairePerso().items.filter(i => !i.aCompleter && i.mot && i.traduction && (tout || !deja[i.id]));
}
function rendrePanneauAnki(msg){
    const nNouveaux = motsPourAnki(false).length, nTotal = motsPourAnki(true).length;
    const nomPaquet = CFG.nomLangue.charAt(0).toUpperCase() + CFG.nomLangue.slice(1);
    document.getElementById("panneauAnki").innerHTML = `<div class="carte-dico cd-attente">
<div class="cd-meta"><b>Export vers Anki</b> · ${nNouveaux} mot(s) pas encore exporté(s), ${nTotal} au total</div>
${msg ? `<div style="margin:6px 0;color:#0b6e29;">${esc(msg)}</div>` : ""}
<button type="button" data-anki="nouveaux"${nNouveaux ? "" : " disabled"}>Exporter les nouveaux (${nNouveaux})</button>
<button type="button" data-anki="tout">Tout exporter (${nTotal})</button>
<div class="cd-note" style="margin-top:8px;">Dans Anki : <b>Fichier → Importer</b>, type « Basique (et carte inversée) », paquet « ${esc(nomPaquet)} », cochez « Autoriser le HTML dans les champs ».</div></div>`;
}
function telechargerAnki(tout){
    const l = motsPourAnki(tout);
    if(!l.length){ rendrePanneauAnki("Rien de nouveau à exporter."); return; }
    const texte = "#separator:tab\n#html:true\n#tags column:3\n" + l.map(noteAnki).join("\n") + "\n";
    const blob = new Blob([texte], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `anki_${CFG.nomLangue}_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    const deja = lireAnkiExportes();
    l.forEach(i => { deja[i.id] = Date.now(); });
    try { localStorage.setItem(CLE_ANKI, JSON.stringify(deja)); } catch(e){}
    rendrePanneauAnki(`${l.length} mot(s) exporté(s) : ${a.download}.`);
}
(function installerExportAnki(){
    const barre = document.querySelector("#vueDico .dico-outils"), apres = document.getElementById("panneauDoublons") || barre;
    if(!barre) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn-mini"; b.textContent = "🎴 Anki";
    b.onclick = () => { const p = document.getElementById("panneauAnki"); if(p.style.display === "block"){ p.style.display = "none"; } else { rendrePanneauAnki(); p.style.display = "block"; } };
    barre.appendChild(b);
    const p = document.createElement("div");
    p.id = "panneauAnki"; p.style.display = "none";
    p.addEventListener("click", e => { const x = e.target.closest("[data-anki]"); if(x) telechargerAnki(x.dataset.anki === "tout"); });
    apres.after(p);
})();

const VERSION_MOTEUR = "2026-12-06";
(function afficherVersion(){
    const d = document.createElement("div");
    d.id = "versionMoteur";
    d.style.cssText = "text-align:center;font-size:11px;color:#8a97a5;margin:18px 0 10px;";
    d.textContent = `moteur ${VERSION_MOTEUR} · ${CFG.nomLangue}`;
    document.body.appendChild(d);
})();

// --- Mode d'API, compteur de dépenses et plafond (partagés inter-langues)
const CLE_MODE_API = "atelier_langues_mode_api", CLE_COUT_API = "atelier_langues_cout_api", CLE_PLAFOND_API = "atelier_langues_plafond_api", CLE_IDS_GRATUITS = "atelier_langues_ids_gratuits";
let usageRun = { jetons: 0, cout: 0, appels: 0, echecsPayants: 0 };
function lireModeApi(){ try { const m = localStorage.getItem(CLE_MODE_API) || localStorage.getItem("atelier_it_mode_api"); return ["gratuit", "mixte", "payant"].includes(m) ? m : "mixte"; } catch(e){ return "mixte"; } }
function lireJson(cle, defaut){ try { return JSON.parse(localStorage.getItem(cle) || "") || defaut; } catch(e){ return defaut; } }
function lireCoutApi(){ return { total: 0, jetons: 0, appels: 0, raisonnement: 0, parModele: {} }; } // dele: {} }, c); }
function lirePlafondApi(){ return 0; }
function estModeleGratuit(m){ return true; }
function fmtCout(x){ return Number(x || 0).toLocaleString("fr-FR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + " $"; }
function resumeUsage(){ return usageRun.appels ? ` · ${usageRun.appels} appel(s), ${usageRun.jetons.toLocaleString("fr-FR")} jetons, ${fmtCout(usageRun.cout)}` : ""; }
function comptabiliser(modele, u){
    if(!u) return;
    const cout = Number(u.cost) || 0, pj = Number(u.prompt_tokens) || 0, cj = Number(u.completion_tokens) || 0, rj = Number(u.completion_tokens_details?.reasoning_tokens) || 0;
    const c = lireCoutApi();
    c.total += cout; c.jetons += pj + cj; c.appels++; c.raisonnement += rj;
    const m = c.parModele[modele] || (c.parModele[modele] = { appels: 0, jetons: 0, cout: 0, raisonnement: 0 });
    m.appels++; m.jetons += pj + cj; m.cout += cout; m.raisonnement += rj;
    try { localStorage.setItem(CLE_COUT_API, JSON.stringify(c)); } catch(e){}
    usageRun.jetons += pj + cj; usageRun.cout += cout; usageRun.appels++;
    majAffichageCout();
}
async function construireCandidatsSelonMode(modelePrincipal){

    if(!(document.getElementById("apiUrlInput")?.value || localStorage.getItem("atelier_langues_url") || "").includes("openrouter.ai")){
        const m = modelePrincipal || localStorage.getItem("atelier_langues_modele") || localStorage.getItem("gemini_model") || MODELE_GEMINI; return [m].filter(Boolean);
    }
    const mode = lireModeApi();
    const gratuits = obtenirListeModelesFree().filter(estModeleGratuit);
    if(estModeleGratuit(modelePrincipal) && !gratuits.includes(modelePrincipal)) gratuits.unshift(modelePrincipal);
    const payant = estModeleGratuit(modelePrincipal) ? [] : [modelePrincipal];
    const distants = (mode === "payant")
        ? payant
        : (mode === "gratuit" ? gratuits.slice(0, 8) : [...gratuits.slice(0, 8), ...payant]);

    return distants;
}
const LIBELLES_MODE = { gratuit: ["🆓", "Gratuit seulement"], mixte: ["🆓→💲", "Gratuit d'abord, payant en dernier recours"], payant: ["💲", "Payant seulement"] };
function majAffichageCout(){}
// installerModeApi retiré : l'appli utilise uniquement Gemini


// ============================================================================
// INITIALISATION & TEST LOCAL UBUNTU
// ============================================================================

function initialiserApplication(){
    fiches = SOCLE_FICHES_DEFAUT.map(normaliserFicheJson).filter(Boolean);
    chargerCacheFiches(); // Affichage immédiat depuis le cache local
    chargerLocal();
    majBadgeRapide();
    peuplerSelectFiches();
    changerFiche();
}

async function chargerCategoriesCommunes(){
    try {
        const resp = await fetch("../categories.json", { cache: "no-store" });
        if(!resp.ok) return;
        const communes = await resp.json();
        if(!Array.isArray(communes)) return;
        const dico = obtenirOuCreerDictionnairePerso();
        const existantes = Array.isArray(dico.categories) ? dico.categories : [];
        const fusion = communes.map(c => {
            const loc = existantes.find(x => x.valeur === c.valeur || slugifierCategorie(x.label) === slugifierCategorie(c.label));
            const subs = (c.sousCategories || []).map(s => ({ ...s }));
            if(loc && Array.isArray(loc.sousCategories)){
                loc.sousCategories.forEach(ls => {
                    const existant = subs.find(s => s.valeur === ls.valeur || slugifierCategorie(s.label) === slugifierCategorie(ls.label));
                    if(!existant){
                        subs.push({ ...ls });
                    } else if(ls.valeur !== existant.valeur){
                        (dico.items || []).forEach(it => {
                            if(it.cat === c.valeur && it.sousCat === ls.valeur) it.sousCat = existant.valeur;
                        });
                    }
                });
            }
            return { valeur: c.valeur, label: c.label, sousCategories: subs };
        });
        existantes.forEach(loc => {
            if(loc.valeur !== "general" && loc.valeur !== "quotidien_cuisine" && !fusion.some(c => c.valeur === loc.valeur)){
                fusion.push(loc);
            }
        });
        dico.categories = fusion;
        (dico.items || []).forEach(it => {
            if(it.cat === "quotidien_cuisine"){
                it.cat = ["aliments", "ustensiles_preparation"].includes(it.sousCat) ? "cuisine" : "quotidien";
            }
        });
        sauverLocal();
    } catch(e){}
}

chargerConfigApi();
initialiserApplication();
memoriserContexteActif(obtenirContexteActif());
chargerCategoriesCommunes().then(() => { peuplerSelectFiches(); changerFiche(); });
chargerJsonDepuisGitHub().then(() => { chargerLocal(); return chargerCategoriesCommunes(); }).then(() => { majBadgeRapide(); peuplerSelectFiches(); changerFiche(); syncGist(); }).catch(() => { syncGist(); });
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register(CFG.cheminSW).catch(() => {});

// ============================================================================
// GRILLE D'AJOUT D'EXERCICES DANS LES FICHES
// ============================================================================

function ouvrirFormulaireAjoutExercices(){
    const box = document.getElementById("ajoutExBox");
    if(!box) return;
    const selFiche = document.getElementById("exFicheSelect");
    const grammaire = fiches.filter(f => f.activite !== "dictionnaire");
    selFiche.innerHTML = "";
    grammaire.forEach(f => {
        const opt = document.createElement("option");
        opt.value = f.id;
        opt.textContent = `${f.niveau ? "[" + f.niveau + "] " : ""}${f.titre}`;
        selFiche.appendChild(opt);
    });
    const ficheCourante = document.getElementById("selectFiche")?.value;
    if(ficheCourante && grammaire.some(f => f.id === ficheCourante)){
        selFiche.value = ficheCourante;
    }
    if(selFiche && !selFiche.dataset.syncBound){
        selFiche.dataset.syncBound = "1";
        selFiche.addEventListener("change", () => {
            const tbodySync = document.getElementById("grilleExBody");
            if(tbodySync) tbodySync.innerHTML = "";
            majCategoriesAjoutEx();
            const tbAfter = document.getElementById("grilleExBody");
            if(tbAfter && !tbAfter.children.length){
                for(let i = 0; i < 5; i++) ajouterLigneGrilleEx();
            }
            const msgSync = document.getElementById("msgAjoutEx");
            if(msgSync) msgSync.textContent = "";
        });
    }
    majCategoriesAjoutEx();
    const selCatQuiz = document.getElementById("filtreType");
    const selCatAjout = document.getElementById("exCatSelect");
    if(selCatQuiz && selCatAjout && !selCatQuiz.dataset.syncAjoutBound){
        selCatQuiz.dataset.syncAjoutBound = "1";
        selCatQuiz.addEventListener("change", () => {
            const boxAjout = document.getElementById("ajoutExBox");
            if(boxAjout && boxAjout.style.display !== "none"){
                const catVal = selCatQuiz.value;
                if(Array.from(selCatAjout.options).some(o => o.value === catVal)){
                    selCatAjout.value = catVal;
                }
            }
        });
    }
    if(selCatAjout && selCatQuiz && !selCatAjout.dataset.syncQuizBound){
        selCatAjout.dataset.syncQuizBound = "1";
        selCatAjout.addEventListener("change", () => {
            const catVal = selCatAjout.value;
            if(Array.from(selCatQuiz.options).some(o => o.value === catVal) && selCatQuiz.value !== catVal){
                selCatQuiz.value = catVal;
                if(typeof onChangementCategorieFiltre === "function"){
                    onChangementCategorieFiltre();
                }
            }
        });
    }
    const tbody = document.getElementById("grilleExBody");
    if(tbody && !tbody.children.length){
        for(let i = 0; i < 5; i++) ajouterLigneGrilleEx();
    }
    document.getElementById("msgAjoutEx").textContent = "";
    box.style.display = "block";
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function majCategoriesAjoutEx(){
    const ficheId = document.getElementById("exFicheSelect")?.value;
    const selCat = document.getElementById("exCatSelect");
    if(!selCat) return;
    const f = fiches.find(x => x && x.id === ficheId);
    selCat.innerHTML = "";
    const cats = (f?.categories && f.categories.length) ? f.categories : [{ valeur: "general", label: "Général" }];
    cats.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c.valeur;
        opt.textContent = c.label || c.valeur;
        selCat.appendChild(opt);
    });
    const catActive = document.getElementById("filtreType")?.value;
    if(catActive && cats.some(c => c.valeur === catActive)){
        selCat.value = catActive;
    }
    const lblCat = document.getElementById("exCatLabel");
    if(lblCat){
        const optSel = selCat.options[selCat.selectedIndex];
        lblCat.textContent = optSel ? optSel.textContent : (selCat.value || "—");
    }
}

function ajouterLigneGrilleEx(dep = "", sol = "", consigne = "", note = ""){
    const tbody = document.getElementById("grilleExBody");
    if(!tbody) return;
    const tr = document.createElement("tr");
    tr.innerHTML = `
        <td style="border:1px solid #cfd8e3; padding:4px;"><input type="text" class="ex-dep" value="${dep.replace(/"/g, "&quot;")}" placeholder="Ex : Parle plus lentement !" style="width:100%; box-sizing:border-box; padding:6px;"></td>
        <td style="border:1px solid #cfd8e3; padding:4px;"><input type="text" class="ex-sol" value="${sol.replace(/"/g, "&quot;")}" placeholder="Ex : Parla più lentamente!" style="width:100%; box-sizing:border-box; padding:6px;"></td>
        <td style="border:1px solid #cfd8e3; padding:4px;"><input type="text" class="ex-cible" value="${consigne.replace(/"/g, "&quot;")}" placeholder="Ex : Traduis :" style="width:100%; box-sizing:border-box; padding:6px;"></td>
        <td style="border:1px solid #cfd8e3; padding:4px;"><input type="text" class="ex-note" value="${note.replace(/"/g, "&quot;")}" placeholder="Ex : Verbe en -are" style="width:100%; box-sizing:border-box; padding:6px;"></td>
        <td style="border:1px solid #cfd8e3; padding:4px; text-align:center;"><button type="button" class="btn-mini" onclick="this.closest('tr').remove()" title="Supprimer la ligne">✕</button></td>
    `;
    tbody.appendChild(tr);
}

function reinitialiserGrilleEx(){
    const tbody = document.getElementById("grilleExBody");
    if(!tbody) return;
    tbody.innerHTML = "";
    for(let i = 0; i < 5; i++) ajouterLigneGrilleEx();
    document.getElementById("msgAjoutEx").textContent = "";
}

function validerGrilleExercices(){
    const ficheId = document.getElementById("exFicheSelect")?.value;
    const cat = document.getElementById("exCatSelect")?.value || "general";
    const langueDepart = document.getElementById("exLangueDepart")?.value || "fr";
    const f = fiches.find(x => x && x.id === ficheId);
    const msg = document.getElementById("msgAjoutEx");
    if(!f){ msg.style.color = "#b00000"; msg.textContent = "Fiche introuvable."; return; }

    const lignes = Array.from(document.querySelectorAll("#grilleExBody tr"));
    let ajouts = 0;
    lignes.forEach(tr => {
        const dep = tr.querySelector(".ex-dep")?.value.trim() || "";
        const sol = tr.querySelector(".ex-sol")?.value.trim() || "";
        const cible = tr.querySelector(".ex-cible")?.value.trim() || "";
        const note = tr.querySelector(".ex-note")?.value.trim() || "";
        if(!dep || !sol) return;
        const brut = {
            id: `${f.id}_perso_${Date.now()}_${ajouts + 1}`,
            cat,
            exercice: true,
            langueDepart,
            depart: dep,
            solution: sol,
            cible,
            note,
            maj: Date.now()
        };
        const norm = normaliserFicheJson({ id: f.id, activite: f.activite, categories: f.categories, items: [brut] });
        if(norm && norm.items.length){
            f.items.push(norm.items[0]);
            ajouts++;
        }
    });

    if(!ajouts){
        msg.style.color = "#b00000";
        msg.textContent = "Remplis au moins une ligne (Départ + Solution).";
        return;
    }
    sauverCacheFiches();
    sauverLocal();
    if(document.getElementById("selectFiche")?.value === f.id){
        changerFiche();
    }
    if(typeof syncGist === "function" && typeof lireGhToken === "function" && lireGhToken().trim()) syncGist();
    reinitialiserGrilleEx();
    msg.style.color = "#0b6e29";
    msg.textContent = `${ajouts} exercice(s) ajouté(s) dans « ${f.titre} » !`;
}

function exporterFicheExActuelle(){
    const ficheId = document.getElementById("exFicheSelect")?.value;
    const f = fiches.find(x => x && x.id === ficheId);
    if(!f) return;
    const contenu = JSON.stringify(f, null, 2) + "\n";
    const blob = new Blob([contenu], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${f.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
}


async function completerMotsSansPhrase(){
    const dico = obtenirOuCreerDictionnairePerso();
    const liste = dico.items.filter(i => !i.aCompleter && (!String(i.phrase || "").trim() || !String(i.traductionPhrase || "").trim() || !String(i.sousCat || "").trim() || !String(i.sousSousCat || "").trim()));
    if(!liste.length){ statutRapide("Tous les mots ont déjà une phrase !", "#0b6e29"); return; }
    const token = (localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || document.getElementById("apiTokenInput")?.value || "").trim();
    const apiUrl = (document.getElementById("apiUrlInput")?.value || localStorage.getItem("atelier_langues_url") || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions").trim();
    if(!token){
        statutRapide("Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés).", "#b00000");
        return;
    }
    let candidats = [];
    try {
        candidats = await construireCandidatsSelonMode(modeleActuelSaisi());
    } catch(e) {
        statutRapide("Erreur modèles IA : " + (e.message || e), "#b00000");
        return;
    }
    const delaiMs = Number(document.getElementById("apiDelaiFallback")?.value || "1000");
    usageRun = { jetons: 0, cout: 0, appels: 0, echecsPayants: 0 };
    let ok = 0, ko = 0, derniereErr = "";

    for(let k = 0; k < liste.length; k++){
        const it = liste[k];
        statutRapide(`Ajout phrase ${k + 1}/${liste.length} : ${it.mot}…`, "#003366");
        const prompt = construirePromptDico(`${it.mot} (${it.traduction})`, "AUTO", resumerCategoriesPourPrompt(dico));
        try {
            const { resultat: f } = await executerAvecSequenceFree(apiUrl, token, candidats, prompt, delaiMs);
            const phCible = f.phrase_cible || f.phrase_it || "";
            const phFr = f.phrase_fr || "";
            if(!phCible || !phFr) throw new Error("Phrase manquante");
            it.phrase = phCible;
            it.traductionPhrase = phFr;
            if(!String(it.sousCat || "").trim() && (f.categorie_suggeree || f.categorie || f.sous_categorie_suggeree || f.sous_categorie || f.sousCat)){ const resCat = assurerCategorieEtSousCat(dico, f.categorie_suggeree || f.categorie || it.cat, f.sous_categorie_suggeree || f.sous_categorie || f.sousCat); if(resCat.cat) it.cat = resCat.cat; if(resCat.sousCat) it.sousCat = resCat.sousCat; } if(!String(it.sousSousCat || "").trim() && (f.sous_sous_categorie_suggeree || f.sous_sous_categorie || f.sousSousCat)){
                const rawSsc = String(f.sous_sous_categorie_suggeree || f.sous_sous_categorie || f.sousSousCat).trim();
                const valSsc = slugifierCategorie(rawSsc);
                it.sousSousCat = valSsc;
                const catObj = (dico.categories || []).find(c => c.valeur === it.cat);
                const scObj = (catObj && Array.isArray(catObj.sousCategories)) ? catObj.sousCategories.find(s => s.valeur === it.sousCat) : null;
                if(scObj){
                    if(!Array.isArray(scObj.sousSousCategories)) scObj.sousSousCategories = [];
                    if(!scObj.sousSousCategories.some(x => x.valeur === valSsc)) scObj.sousSousCategories.push({ valeur: valSsc, label: rawSsc });
                }
            } if(!String(it.note || "").trim() && f.note) it.note = f.note;
            if(!String(it.accords || "").trim() && f.accords) it.accords = f.accords;
            if(!String(it.irreguliersConjugaison || "").trim() && f.irreguliers_conjugaison) it.irreguliersConjugaison = f.irreguliers_conjugaison;
            it.maj = Date.now();
            ok++;
            sauverLocal();
            rendreDico();
        } catch(e){ ko++; derniereErr = e.message; }
        await pauseMs(300);
    }
    statutRapide(`${ok} phrase(s) ajoutée(s)` + (ko ? `, ${ko} échec(s) → ${derniereErr}` : "") + resumeUsage(), ko ? "#b00000" : "#0b6e29");
    rendreDico();
}


function basculerApercuTraduction(){
    const box = document.getElementById("apercuTraduction");
    if(!box || !courant) return;
    if(box.style.display === "block"){
        box.style.display = "none";
        return;
    }
    const attendu = sensCourant === "IT_FR"
        ? (courant.traduction || courant.depart || "")
        : (courant.mot || courant.solution || "");
    const variantes = sensCourant === "IT_FR"
        ? (courant.variantesFr || [])
        : (courant.variantesIt || []);
    let html = `<div><b>Réponse écrite :</b> <span style="color:#003366; font-weight:bold;">${esc(attendu)}</span></div>`;
    if(variantes.length){
        html += `<div style="font-size:13px; color:#555; margin-top:3px;"><b>Variantes :</b> ${esc(variantes.join(" / "))}</div>`;
    }
    if(courant.phrase && courant.phrase !== attendu){
        html += `<div style="font-size:13px; color:#333; margin-top:4px;"><b>Exemple :</b> <i>${esc(courant.phrase)}</i>${courant.traductionPhrase ? " — " + esc(courant.traductionPhrase) : ""}</div>`;
    }
    if(courant.dateAjout || courant.contexte){
        html += `<div style="font-size:13px; color:#555; margin-top:4px;"><b>Contexte :</b> ${esc([(courant.dateAjout || "").slice(0, 10), courant.contexte].filter(Boolean).join(" · "))}</div>`;
    }
    if(courant.note){
        html += `<div style="font-size:13px; color:#555; margin-top:4px;"><b>Note :</b> ${esc(courant.note)}</div>`;
    }
    box.innerHTML = html;
    box.style.display = "block";
}

document.getElementById("dicoMotAuto")?.addEventListener("keydown", e => { if(e.key === "Enter"){ e.preventDefault(); preremplirFicheAuto(); } });

// --- Synchronisation automatique à l'ouverture et au retour au premier plan ---
window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
        if (typeof syncGist === "function" && typeof lireGhToken === "function" && lireGhToken()) {
            syncGist();
        }
    }, 800);
});

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && typeof syncGist === "function" && typeof lireGhToken === "function" && lireGhToken()) {
        syncGist();
    }
});

// --- Génération automatique d'exercices via Bionic local ---
async function genererExercicesBionic(){
    const ficheId = document.getElementById("exFicheSelect")?.value;
    const cat = document.getElementById("exCatSelect")?.value || "general";
    const langueDepart = document.getElementById("exLangueDepart")?.value || "fr";
    const msg = document.getElementById("msgAjoutEx");
    const tbody = document.getElementById("grilleExBody");
    const f = fiches.find(x => x && x.id === ficheId);

    if(!f || !tbody){
        if(msg){ msg.style.color = "#b00000"; msg.textContent = "Fiche introuvable."; }
        return;
    }

    const cleGemini = (document.getElementById("geminiApiKey")?.value || localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    if(!cleGemini){
        if(msg){ msg.style.color = "#b00000"; msg.textContent = "Renseigne d'abord ta clé API Gemini dans les paramètres."; }
        return;
    }
    const modeleGemini = MODELE_GEMINI;
    if(msg){ msg.style.color = "#555"; msg.textContent = "Génération des exercices avec Gemini en cours…"; }

    const nomCat = (f.categories || []).find(c => c.valeur === cat)?.label || cat;
    const regle = (f.regle || f.description || f.resume || "").toString().slice(0, 1500);
    const exemplesExistants = (f.items || []).slice(0, 20).map(it => it.phrase || it.mot || it.dep || "").filter(Boolean).join(" | ");
    const sens = langueDepart === "fr"
        ? `${getLangueRef().nom} -> ${CFG.nomLangue}`
        : `${CFG.nomLangue} -> ${getLangueRef().nom}`;

    const prompt = `Tu es un professeur expert de ${CFG.nomLangue}. Sois 100 % rigoureux et factuel.
Génère entre 6 et 8 exercices UNIQUEMENT pour la catégorie ciblée ci-dessous :
- Titre : ${f.titre}
- Niveau : ${f.niveau || "A1-B1"}
- Catégorie ciblée (OBLIGATOIRE) : ${nomCat}
- Sens de traduction : ${sens}
${regle ? "- Règle / contenu : " + regle : ""}
${exemplesExistants ? "- Exemples déjà présents (NE PAS RÉPÉTER) : " + exemplesExistants : ""}

RÈGLES STRICTES :
1. Chaque exercice doit illustrer EXACTEMENT la catégorie « ${nomCat} » (ne mélange jamais futur simple, futur antérieur et conditionnel ; ne mélange jamais verbes en -isc- et autres irréguliers).
2. N'utilise JAMAIS de verbe régulier si la fiche porte sur des verbes irréguliers.
3. N'invente JAMAIS de règles étymologiques ou de « familles » imaginaires dans "note". Donne uniquement la forme exacte (ex: "andare → io vado" ou "vedere → ho visto").
4. Si le sens est ${CFG.nomLangue} -> ${getLangueRef().nom}, ou si la fiche demande de conjuguer, reste court, naturel et sans faute d'accord.

Réponds UNIQUEMENT par un tableau JSON valide, sans texte autour, sans balises markdown, au format exact :
[
  {"dep": "phrase à traduire ou à compléter", "sol": "solution exacte", "cible": "verbe / temps / point exact", "note": "règle courte et vérifiée"}
]
/no_think`;

    try {
        const urlGemini = `https://generativelanguage.googleapis.com/v1beta/models/${modeleGemini}:generateContent?key=${encodeURIComponent(cleGemini)}`;
        const resp = await fetch(urlGemini, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(60000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt.replace("/no_think", "").trim() }] }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 4096 }
            })
        });
        if(!resp.ok) throw new Error("Erreur HTTP Gemini " + resp.status);
        const data = await resp.json();
        let texte = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        texte = texte.replace(/<think>[\s\S]*?<\/think>/gi, "")
                     .replace(/```(?:json)?/gi, "")
                     .replace(/```/g, "")
                     .trim();
        let exercices = null;
        try {
            const direct = JSON.parse(texte);
            exercices = Array.isArray(direct) ? direct : (direct?.exercices || direct?.items || null);
        } catch(_){}
        if(!Array.isArray(exercices)){
            const mArr = texte.match(/\[[\s\S]*\]/);
            if(mArr){
                exercices = JSON.parse(mArr[0]);
            } else {
                const mObj = texte.match(/\{[\s\S]*\}/);
                if(mObj){
                    const parsed = JSON.parse(mObj[0]);
                    exercices = Array.isArray(parsed) ? parsed : (parsed?.exercices || parsed?.items || null);
                }
            }
        }
        if(!Array.isArray(exercices) || !exercices.length){
            console.warn("Réponse brute Gemini :", texte);
            throw new Error("Réponse JSON introuvable.");
        }

        const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.,;:!?¿¡"'()«»]/g, "").replace(/\s+/g, " ").trim();
        const dejaVus = new Set();
        (f.items || []).forEach(it => {
            [it.phrase, it.mot, it.dep, it.sol, it.fr, it.cible].forEach(v => {
                const n = norm(v);
                if(n) dejaVus.add(n);
            });
        });

        let nbDoublons = 0;
        const filtres = exercices.filter(ex => {
            const nDep = norm(ex.dep);
            const nSol = norm(ex.sol);
            if((nDep && dejaVus.has(nDep)) || (nSol && dejaVus.has(nSol))){
                nbDoublons++;
                return false;
            }
            if(nDep) dejaVus.add(nDep);
            if(nSol) dejaVus.add(nSol);
            return true;
        });

        tbody.innerHTML = "";
        filtres.forEach(ex => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><input type="text" class="ex-dep" style="width:100%;box-sizing:border-box;"></td>
                <td><input type="text" class="ex-sol" style="width:100%;box-sizing:border-box;"></td>
                <td><input type="text" class="ex-cible" style="width:100%;box-sizing:border-box;"></td>
                <td><input type="text" class="ex-note" style="width:100%;box-sizing:border-box;"></td>
            `;
            const depVal = String(ex.dep || ex.depart || ex.question || "").trim();
            const solVal = String(ex.sol || ex.solution || ex.reponse || "").trim();
            let cibleVal = String(ex.cible || ex.mot_cible || ex.mot || ex.reponse_courte || "").trim();
            if(!cibleVal && typeof extraireReponseCourte === "function"){
                cibleVal = extraireReponseCourte({ depart: depVal, solution: solVal }) || "";
            }
            tr.querySelector(".ex-dep").value = depVal;
            tr.querySelector(".ex-sol").value = solVal;
            tr.querySelector(".ex-cible").value = cibleVal;
            tr.querySelector(".ex-note").value = String(ex.note || ex.explication || "").trim();
            tbody.appendChild(tr);
        });

        if(msg){
            msg.style.color = "#0b6e29";
            msg.textContent = `${filtres.length} exercice(s) inédit(s) ajouté(s)${nbDoublons ? ` (${nbDoublons} doublon(s) ignoré(s))` : ""}. Relis puis clique sur « Enregistrer dans la fiche ».`;
        }
    } catch(err){
        if(msg){
            msg.style.color = "#b00000";
            msg.textContent = "Erreur Gemini : " + (err?.message || err);
        }
    }
}

// --- Étape 2 : Bandeau pédagogique (révisions dues & détection de maîtrise) ---
window.majBandeauPedagogique = function(){
    if(typeof lireSrs !== "function") return;
    const zoneQuiz = document.getElementById("message")?.parentElement;
    if(!zoneQuiz) return;

    let bandeau = document.getElementById("bandeauPedagogique");
    if(!bandeau){
        bandeau = document.createElement("div");
        bandeau.id = "bandeauPedagogique";
        bandeau.style.cssText = "margin:10px 0;padding:10px 12px;border-radius:8px;font-size:13px;border:1px solid #d0d7de;background:#f6f8fa;color:#24292f;display:none;";
        zoneQuiz.insertBefore(bandeau, zoneQuiz.firstChild);
    }

    const data = lireSrs();
    const maintenant = Date.now();
    const items = Object.values(data.items || {});
    const nbDus = items.filter(it => it.prochaineRev && it.prochaineRev <= maintenant).length;

    const cats = data.cats || {};
    let catMaitrisee = null;
    for(const [nom, st] of Object.entries(cats)){
        const totalCat = (st.r || 0) + (st.e || 0);
        if(totalCat >= 10){
            const taux = Math.round((st.r / totalCat) * 100);
            if(taux >= 90){
                catMaitrisee = { nom, taux, totalCat };
                break;
            }
        }
    }

    const morceaux = [];
    if(nbDus > 0){
        morceaux.push(`<span>🔄 <b>${nbDus}</b> révision${nbDus > 1 ? "s" : ""} due${nbDus > 1 ? "s" : ""} aujourd'hui</span>`);
    }
    if(catMaitrisee){
        morceaux.push(
            `<div style="margin-top:6px;padding:6px 8px;border-radius:6px;background:#dafbe1;color:#116329;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">` +
            `<span>🎉 Tu maîtrises <b>${catMaitrisee.nom}</b> (${catMaitrisee.taux} % sur ${catMaitrisee.totalCat} essais).</span>` +
            `<button type="button" class="btn-mini" onclick="if(typeof genererExercicesBionic==='function')genererExercicesBionic();">✨ Générer des exercices plus durs (Gemini)</button>` +
            `</div>`
        );
    }

    if(morceaux.length){
        bandeau.innerHTML = morceaux.join("");
        bandeau.style.display = "block";
    } else {
        bandeau.style.display = "none";
    }
};

if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", () => window.majBandeauPedagogique());
} else {
    window.majBandeauPedagogique();
}

// --- Étape 3 : Explication courte des erreurs via Gemini ---
window.expliquerErreurGemini = async function(){
    const zone = document.getElementById("explicationErreurGemini");
    if(!zone) return;
    const cleGemini = (document.getElementById("geminiApiKey")?.value || localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    if(!cleGemini){
        zone.style.color = "#b00000";
        zone.textContent = "Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés).";
        return;
    }
    const ctx = window._derniereErreurQuiz;
    if(!ctx) return;

    zone.style.color = "#555";
    zone.textContent = "Explication en cours…";

    const modeleGemini = MODELE_GEMINI;
    const prompt = `Tu es un professeur de ${typeof CFG !== "undefined" && CFG.nomLangue ? CFG.nomLangue : "langues"}. Explique en ${({fr:"français",it:"italien",en:"anglais",es:"espagnol",de:"allemand"})[localStorage.getItem("langue_ref")||"fr"]||"français"}, en 2 phrases maximum, pourquoi la réponse de l'élève est fausse et quelle est la règle à retenir.\nQuestion : ${ctx.question}\nRéponse de l'élève : ${ctx.saisie}\nBonne réponse : ${ctx.attendu}`;

    try {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modeleGemini}:generateContent?key=${encodeURIComponent(cleGemini)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(45000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 800 }
            })
        });
        if(!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        const texte = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        zone.style.color = "#1f2328";
        zone.textContent = texte || "Aucune explication reçue.";
    } catch (err) {
        zone.style.color = "#b00000";
        zone.textContent = "Erreur Gemini : " + (err?.message || err);
    }
};

// --- CRÉATION DE FICHE PERSO VIA GEMINI (stockage localStorage) ---
function cleFichesPerso(){
    const id = (typeof CFG !== "undefined" && (CFG.codeLangue || CFG.nomLangue)) ? (CFG.codeLangue || CFG.nomLangue) : "defaut";
    return "fiches_perso_" + String(id).toLowerCase().replace(/[^a-z0-9]/g, "_");
}

function chargerFichesPerso(){
    try {
        const raw = localStorage.getItem(cleFichesPerso());
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch { return []; }
}

function sauvegarderFichesPerso(liste){
    localStorage.setItem(cleFichesPerso(), JSON.stringify((liste || []).filter(Boolean)));
}

window.creerFichePersoGemini = async function(){
    const cleGemini = (document.getElementById("geminiApiKey")?.value || localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    if(!cleGemini){
        alert("Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés).");
        return;
    }
    const theme = prompt("Thème de la fiche à créer (ex : vocabulaire du restaurant, se présenter, katakana de base) :");
    if(!theme || !theme.trim()) return;
    const niveau = (prompt("Niveau (A1, A2, B1, B2) :", "A1") || "A1").trim().toUpperCase();
    const nb = Math.min(20, Math.max(4, parseInt(prompt("Nombre d'éléments (4 à 20) :", "10"), 10) || 10));

    const modeleGemini = MODELE_GEMINI;
    const nomLangue = (typeof CFG !== "undefined" && CFG.nomLangue) ? CFG.nomLangue : "langue cible";
    const langueRef = ({fr:"français",it:"italien",en:"anglais",es:"espagnol",de:"allemand"})[localStorage.getItem("langue_ref")||"fr"] || "français";

    const promptIa = `Tu es un professeur expert de ${nomLangue}.
Crée une fiche de révision complète de ${nb} éléments pour le niveau ${niveau} sur le thème : « ${theme.trim()} ».
Langue d'explication : ${langueRef}.

Réponds UNIQUEMENT par un tableau JSON valide, sans texte autour ni balises markdown, au format exact :
[
  {"depart": "mot ou caractère en ${nomLangue}", "solution": "traduction ou transcription exacte", "exemple": "courte phrase ou mot d'exemple en ${nomLangue}", "note": "règle courte ou précision utile"}
]`;

    const msg = document.getElementById("msgGen") || document.getElementById("statutChargement");
    if(msg){ msg.style.color = "#555"; msg.textContent = "Création de la fiche avec Gemini en cours…"; }

    try {
        const urlGem = `https://generativelanguage.googleapis.com/v1beta/models/${modeleGemini}:generateContent?key=${encodeURIComponent(cleGemini)}`;
        const bodyGem = JSON.stringify({
            contents: [{ parts: [{ text: promptIa }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 4096, responseMimeType: "application/json" }
        });
        let resp;
        for(let tentative = 1; tentative <= 3; tentative++){
            resp = await fetch(urlGem, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: AbortSignal.timeout(45000),
                body: bodyGem
            });
            if(resp.ok || (resp.status !== 503 && resp.status !== 429) || tentative === 3) break;
            if(msg){ msg.textContent = `Gemini surchargé (HTTP ${resp.status}), nouvelle tentative ${tentative + 1}/3…`; }
            await new Promise(r => setTimeout(r, 2000 * tentative));
        }
        if(!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        const texte = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        const m = texte.match(/\[[\s\S]*\]/);
        if(!m) throw new Error("Réponse JSON introuvable.");
        const items = JSON.parse(m[0]).filter(Boolean);
        if(!items.length) throw new Error("Fiche vide.");

        const nouvelleFiche = {
            id: "perso_" + Date.now(),
            titre: "⭐ " + theme.trim(),
            niveau: niveau,
            perso: true,
            langueDepart: (typeof CFG !== "undefined" && CFG.codeLangue) ? CFG.codeLangue : "cible",
            items: items
        };

        const existantes = chargerFichesPerso();
        existantes.push(nouvelleFiche);
        sauvegarderFichesPerso(existantes);

        if(msg){ msg.style.color = "#1a7f37"; msg.textContent = `Fiche « ${nouvelleFiche.titre} » créée (${items.length} éléments).`; }
        alert(`Fiche « ${nouvelleFiche.titre} » enregistrée dans ce navigateur (${items.length} éléments). Recharge la page pour la voir dans la liste.`);
    } catch (err) {
        if(msg){ msg.style.color = "#b00000"; msg.textContent = "Erreur création fiche : " + (err?.message || err); }
        else alert("Erreur création fiche : " + (err?.message || err));
    }
};

// --- AJOUT DE VOCABULAIRE PAR THÈME DIRECTEMENT DANS LE DICTIONNAIRE (zéro doublon) ---
window.ajouterVocabulaireThemeGemini = async function(){
    const cleGemini = (document.getElementById("geminiApiKey")?.value || localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    if(!cleGemini){
        alert("Renseigne d'abord ta clé API Gemini sur la page d'accueil (⚙ Mes clés).");
        return;
    }

    const dernierTheme = localStorage.getItem("atelier_dernier_theme_vocab") || "";
    const theme = prompt("Thème de vocabulaire à ajouter au dictionnaire (ex : le restaurant, la moto, les émotions) :", dernierTheme);
    if(!theme || !theme.trim()) return;
    localStorage.setItem("atelier_dernier_theme_vocab", theme.trim());
    const niveau = (prompt("Niveau (A1, A2, B1, B2) :", "A1") || "A1").trim().toUpperCase();
    const nb = Math.min(20, Math.max(4, parseInt(prompt("Nombre de mots à ajouter (4 à 20) :", "10"), 10) || 10));

    const modeleGemini = MODELE_GEMINI;
    const nomLangue = (typeof CFG !== "undefined" && CFG.nomLangue) ? CFG.nomLangue : "langue cible";
    const langueRef = ({fr:"français",it:"italien",en:"anglais",es:"espagnol",de:"allemand"})[localStorage.getItem("langue_ref")||"fr"] || "français";

    // Détection automatique de la clé du dictionnaire de la langue active
    const cleDico = (typeof CFG !== "undefined" && CFG.cleDico)
        ? CFG.cleDico
        : (Object.keys(localStorage).find(k => k.includes("_dico_")) || `atelier_${(CFG?.codeLangue || "langue")}_dico_v1`);

    let dico = { items: [] };
    try {
        const raw = localStorage.getItem(cleDico);
        if(raw) dico = JSON.parse(raw);
        if(!Array.isArray(dico.items)) dico.items = [];
    } catch { dico = { items: [] }; }

    // Réutilisation dynamique des catégories existantes (source unique de vérité)
    const catsExistantes = new Set();
    const motsExistants = new Set();
    const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

    dico.items.forEach(it => {
        if(!it) return;
        if(it.cat) catsExistantes.add(`${it.cat}${it.sousCat ? " > " + it.sousCat : ""}${it.sousSousCat ? " > " + it.sousSousCat : ""}`);
        if(it.mot) motsExistants.add(norm((it.mot || "") + "|" + (it.traduction || "")));
        if(it.depart) motsExistants.add(norm(it.depart));
    });

    const listeCats = Array.from(catsExistantes).slice(0, 60).join(", ");
    const motsTheme = theme.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const motsPrioritaires = [];
    const motsAutres = [];
    dico.items.forEach(it => {
        if(!it || !it.mot) return;
        const mTxt = String(it.mot).trim();
        const zone = [it.cat, it.sousCat, it.sousSousCat, it.mot, it.traduction].join(" ").toLowerCase();
        if(motsTheme.length && motsTheme.some(w => zone.includes(w))) motsPrioritaires.push(mTxt);
        else motsAutres.push(mTxt);
    });
    const exemplesDejaPresents = [...new Set([...motsPrioritaires, ...motsAutres])].slice(0, 400).join(", ");

    const promptIa = `Tu es un professeur expert de ${nomLangue}.
Génère ${nb} mots ou expressions essentiels de niveau ${niveau} sur le thème : « ${theme.trim()} ».
Langue de traduction/explication : ${langueRef}.
${listeCats ? "Catégories déjà présentes dans le dictionnaire (RÉUTILISE-LES en priorité) : " + listeCats : ""}
${exemplesDejaPresents ? "Mots déjà présents (NE PAS RÉPÉTER) : " + exemplesDejaPresents : ""}

Réponds UNIQUEMENT par un tableau JSON valide, sans texte autour ni balises markdown, au format exact :
[
  {
    "mot": "mot exact en ${nomLangue}",
    "traduction": "traduction exacte en ${langueRef}",
    "cat": "nom|verbe|adjectif|expression|autre",
    "sousCat": "sous_categorie_en_snake_case", "sousSousCat": "sous_secteur_existant_ou_vide",
    "exemple": "courte phrase naturelle en ${nomLangue} (UNIQUE et VARIÉE : ne répète ni la structure ni le verbe des autres mots du lot ; varie les sujets/personnes, les temps et les formes : affirmative, négative, question ; vérifie la conjugaison)", "exempleTrad": "traduction exacte et fidèle de cette phrase en ${langueRef} (MÊME personne, MÊME temps et MÊME mode : ex. impératif -> impératif, jamais impératif -> je)",
    "note": "précision grammaticale ou d'usage courte"
  }
]`;

    const msg = document.getElementById("msgGen") || document.getElementById("statutChargement");
    if(msg){ msg.style.color = "#555"; msg.textContent = "Ajout du vocabulaire dans le dictionnaire avec Gemini…"; }

    try {
        const urlGem = `https://generativelanguage.googleapis.com/v1beta/models/${modeleGemini}:generateContent?key=${encodeURIComponent(cleGemini)}`;
        const bodyGem = JSON.stringify({
            contents: [{ parts: [{ text: promptIa }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 4096, responseMimeType: "application/json" }
        });
        let resp;
        for(let tentative = 1; tentative <= 3; tentative++){
            resp = await fetch(urlGem, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: AbortSignal.timeout(45000),
                body: bodyGem
            });
            if(resp.ok || (resp.status !== 503 && resp.status !== 429) || tentative === 3) break;
            if(msg){ msg.textContent = `Gemini surchargé (HTTP ${resp.status}), nouvelle tentative ${tentative + 1}/3…`; }
            await new Promise(r => setTimeout(r, 2000 * tentative));
        }
        if(!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        const texte = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").replace(/```json|```/gi, "").trim();
        let nouveaux = null;
        try {
            const parsed = JSON.parse(texte);
            nouveaux = Array.isArray(parsed)
                ? parsed
                : (Array.isArray(parsed?.mots) ? parsed.mots : (Array.isArray(parsed?.items) ? parsed.items : Object.values(parsed).find(Array.isArray)));
        } catch {
            const mArr = texte.match(/\[[\s\S]*\]/);
            if(mArr) nouveaux = JSON.parse(mArr[0]);
        }
        if(!Array.isArray(nouveaux)) throw new Error("Réponse JSON introuvable (aperçu : " + texte.slice(0, 150) + ")");
        nouveaux = nouveaux.filter(Boolean);

        let ajoutes = 0;
        let doublons = 0;
        nouveaux.forEach(item => {
            const cleMot = norm((item.mot || "") + "|" + (item.traduction || ""));
            if(!cleMot) return;
            if(motsExistants.has(cleMot)) {
                doublons++;
                return;
            }
            motsExistants.add(cleMot);
            dico.items.push({
                id: "dico_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
                mot: String(item.mot || "").trim(), sousSousCat: String(item.sousSousCat || "").trim(),
                traduction: String(item.traduction || "").trim(),
                cat: String(item.cat || "nom").trim(),
                sousCat: String(item.sousCat || "").trim(), contexte: String(item.contexte || theme).trim(),
                phrase: String(item.exemple || "").trim(), traductionPhrase: String(item.exempleTrad || "").trim(),
                note: String(item.note || "").trim(),
                niveau: niveau,
                dateAjout: new Date().toISOString().slice(0, 10)
            });
            ajoutes++;
        });

        localStorage.setItem(cleDico, JSON.stringify(dico));
        const resume = `${ajoutes} mot(s) ajouté(s) au dictionnaire${doublons ? ` (${doublons} doublon(s) ignoré(s))` : ""}.`;
        if(msg){ msg.style.color = "#1a7f37"; msg.textContent = resume; }
        alert(resume + " Recharge la page pour rafraîchir l'affichage du dictionnaire.");
    } catch (err) {
        if(msg){ msg.style.color = "#b00000"; msg.textContent = "Erreur ajout vocabulaire : " + (err?.message || err); }
        else alert("Erreur ajout vocabulaire : " + (err?.message || err));
    }
};


// --- BOUTONS GÉNÉRIQUES GEMINI (Grammaire & Vocabulaire par thème) ---
(function initBoutonsGemini(){
    function inserer(){
        if(document.getElementById("barreBoutonsGemini")) return true;
        const ancre = Array.from(document.querySelectorAll("button")).find(b => /doublons|anki/i.test(b.textContent || ""))
                   || document.getElementById("btnChargerFichesGithub")
                   || document.querySelector('button[onclick*="chargerFiches"]')
                   || document.getElementById("statutChargement");
        if(!ancre || !ancre.parentNode) return false;

        const bar = document.createElement("span");
        bar.id = "barreBoutonsGemini";
        bar.style.cssText = "display:inline-flex; flex-wrap:wrap; gap:6px; margin-left:6px; vertical-align:middle;";

        const btnGram = document.createElement("button");
        btnGram.type = "button";
        btnGram.className = "btn-mini";
        btnGram.textContent = "📘 Nouvelle fiche de grammaire (Gemini)";
        btnGram.onclick = () => window.creerFichePersoGemini && window.creerFichePersoGemini();

        const btnVocab = document.createElement("button");
        btnVocab.type = "button";
        btnVocab.className = "btn-mini";
        btnVocab.textContent = "📚 Ajouter vocabulaire par thème (Gemini)";
        btnVocab.onclick = () => window.ajouterVocabulaireThemeGemini && window.ajouterVocabulaireThemeGemini();

        bar.appendChild(btnGram);
        bar.appendChild(btnVocab);
        ancre.parentNode.insertBefore(bar, ancre.nextSibling);
        return true;
    }

    if(!inserer()){
        document.addEventListener("DOMContentLoaded", inserer);
        window.addEventListener("load", inserer);
        setTimeout(inserer, 500);
        setTimeout(inserer, 1500);
    }
})();

document.addEventListener("DOMContentLoaded", () => {
    const cle = (localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    const champ = document.getElementById("apiTokenInput");
    if(cle && champ && !champ.value) champ.value = cle;
});
// Contrôle automatique des clés API et GitHub à l'ouverture
window.addEventListener("DOMContentLoaded", () => {
    const aGemini = !!(localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    const aGithub = (typeof lireGhToken === "function") ? !!lireGhToken().trim() : false;
    if (!aGemini || !aGithub) {
        const manquants = [];
        if (!aGemini) manquants.push("clé Gemini");
        if (!aGithub) manquants.push("jeton GitHub");
        const bandeau = document.createElement("div");
        bandeau.style.cssText = "background:#fef2f2;color:#991b1b;border:1px solid #fecaca;padding:8px 14px;margin:8px 0;border-radius:6px;font-size:0.95em;text-align:center;";
        bandeau.innerHTML = "⚠ Configuration incomplète (" + ((!aGemini && !aGithub) ? "clé Gemini et jeton GitHub manquants" : (!aGemini ? "clé Gemini manquante" : "jeton GitHub manquant")) + ") — <a href='../index.html' style='color:#991b1b;font-weight:bold;text-decoration:underline;'>configurer sur la page d'accueil</a>.";
        document.body.prepend(bandeau);
    }
});
// Génération centralisée de la barre d'actions (seance-bar)
window.addEventListener("DOMContentLoaded", () => {
    // 1. Masquer définitivement la seance-bar
    const seanceBar = document.querySelector(".seance-bar");
    if (seanceBar) { seanceBar.innerHTML = ""; seanceBar.style.display = "none"; }

    // 2. Remonter Synchro + Sauvegarde / Export sur la ligne .barre-rapide
    const rapide = document.querySelector(".barre-rapide");
    if (rapide && !document.getElementById("blocSyncRapide")) {
        const wrap = document.createElement("span");
        wrap.id = "blocSyncRapide";
        wrap.style.cssText = "display:inline-flex; align-items:center; gap:6px; margin-left:8px;";
        wrap.innerHTML = `
            <button type="button" class="btn-ouverture" style="background:#003366;color:#fff;border-color:#003366;" onclick="syncGist()" title="Force la synchronisation entre le PC, le téléphone et la tablette via ton Gist GitHub.">☁ Synchro</button>
            <details style="display:inline-block; font-size:13px;">
                <summary style="cursor:pointer; color:#555; padding:4px 8px;">Sauvegarde / Export</summary>
                <div style="position:absolute; z-index:99; background:#fff; border:1px solid #d5e0ee; border-radius:8px; padding:8px; display:flex; flex-direction:column; gap:6px; box-shadow:0 4px 12px rgba(0,0,0,0.12);">
                    <button type="button" class="btn-save" onclick="enregistrerSauvegarde()" title="Télécharge une copie de sécurité au format .json sur ton appareil.">Enregistrer</button>
                    <button type="button" onclick="exporterVersGemini()">Exporter</button>
                </div>
            </details>
        `;
        rapide.appendChild(wrap);
    }

    // 3. Placer "+ Ajouter un mot" uniquement dans le Dictionnaire (à côté de #dicoCompte)
    const dicoCompte = document.getElementById("dicoCompte");
    if (dicoCompte && !document.getElementById("btnAjoutMotDico")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "btnAjoutMotDico";
        btn.className = "btn-mini";
        btn.style.marginLeft = "10px";
        btn.title = "Ajoute une nouvelle fiche de vocabulaire dans ton dictionnaire personnel.";
        btn.textContent = "+ Ajouter un mot";
        btn.onclick = () => { if (typeof ouvrirFormulaireAjoutDico === "function") ouvrirFormulaireAjoutDico(); };
        dicoCompte.appendChild(btn);
    }
});
// Synchronisation automatique en arrière-plan à la fermeture ou au changement d'onglet
let _syncAutoEnCours = false;
function lancerSyncAutoFermeture() {
    if (_syncAutoEnCours) return;
    if (typeof syncGist === "function" && typeof lireGhToken === "function" && lireGhToken().trim()) {
        _syncAutoEnCours = true;
        try { syncGist(); } catch (e) {}
        setTimeout(() => { _syncAutoEnCours = false; }, 5000);
    }
}
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") lancerSyncAutoFermeture();
});
window.addEventListener("pagehide", lancerSyncAutoFermeture);
// Mini-barre Retour / Grammaire en mode focus (body.simple)
window.addEventListener("DOMContentLoaded", () => {
    if (document.querySelector(".focus-bar")) return;
    const bar = document.createElement("div");
    bar.className = "focus-bar";
    bar.innerHTML = `
        <button type="button" onclick="basculerMode()" title="Revenir aux onglets, réglages et barre d'actions">← Retour</button>
        <button type="button" onclick="if (typeof basculerRappel === 'function') basculerRappel();" title="Afficher ou masquer le rappel grammatical">📖 Grammaire</button>
    `;
    document.body.prepend(bar);
});
// Place "+ Ajouter des exercices" directement sur la ligne de l'exercice en cours (#compteurFiltre)
window.addEventListener("DOMContentLoaded", () => {
    const compteur = document.getElementById("compteurFiltre");
    if (!compteur || document.getElementById("btnAjoutExLocal")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnAjoutExLocal";
    btn.className = "btn-mini";
    btn.style.marginLeft = "10px";
    btn.title = "Ajoute de nouveaux exercices dans la fiche en cours.";
    btn.textContent = "+ Ajouter des exercices";
    btn.onclick = () => { if (typeof ouvrirFormulaireAjoutExercices === "function") ouvrirFormulaireAjoutExercices(); };
    compteur.after(btn);
    if (!document.getElementById("btnRenouvExLocal")) {
        const btnR = document.createElement("button");
        btnR.type = "button";
        btnR.id = "btnRenouvExLocal";
        btnR.className = "btn-mini";
        btnR.style.marginLeft = "6px";
        btnR.title = "Supprime les exercices ajoutés sur cette fiche et ouvre la grille pour en générer de nouveaux.";
        btnR.textContent = "↻ Renouveler";
        btnR.onclick = () => { if (typeof renouvelerSupplementsFiche === "function") renouvelerSupplementsFiche(); };
        btn.after(btnR);
    }
});

function renouvelerSupplementsFiche(){
    const ficheId = document.getElementById("selectFiche")?.value;
    const f = (fiches || []).find(x => x && x.id === ficheId);
    if(!f || f.activite === "dictionnaire") return;
    const persos = (f.items || []).filter(it => String(it.id || "").includes("_perso_"));
    if(!persos.length){
        if(typeof ouvrirFormulaireAjoutExercices === "function") ouvrirFormulaireAjoutExercices();
        return;
    }
    if(!confirm(`Supprimer les ${persos.length} exercice(s) supplémentaire(s) de « ${f.titre} » pour les renouveler ?`)) return;
    const sup = (() => { try { return JSON.parse(localStorage.getItem("atelier_langues_ex_supprimes") || "{}"); } catch(e){ return {}; } })();
    persos.forEach(it => { if(it.id) sup[it.id] = Date.now(); });
    try { localStorage.setItem("atelier_langues_ex_supprimes", JSON.stringify(sup)); } catch(e){}
    f.items = (f.items || []).filter(it => !String(it.id || "").includes("_perso_"));
    sauverCacheFiches();
    sauverLocal();
    changerFiche();
    if(typeof syncGist === "function" && typeof lireGhToken === "function" && lireGhToken().trim()) syncGist();
    if(typeof ouvrirFormulaireAjoutExercices === "function") ouvrirFormulaireAjoutExercices();
}

// --- Saisie vocale (micro) pour répondre aux exercices ---
(function initBoutonMicro(){
    function monter(){
        const input = document.getElementById("reponse");
        if(!input || document.getElementById("btnMicroReponse")) return;
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if(!SR) return;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "btnMicroReponse";
        btn.className = "btn-mini";
        btn.style.marginLeft = "6px";
        btn.style.fontSize = "15px";
        btn.title = "Répondre à l'oral (reconnaissance vocale)";
        btn.textContent = "🎤";

        let recog = null;
        let ecoute = false;

        const mapLang = { it: "it-IT", en: "en-GB", es: "es-ES", de: "de-DE", pt: "pt-PT", fr: "fr-FR" };

        btn.addEventListener("click", () => {
            if(ecoute && recog){
                try { recog.stop(); } catch(e){}
                return;
            }
            const code = (typeof CFG !== "undefined" && CFG.langue) ? String(CFG.langue).toLowerCase() : "it";
            recog = new SR();
            recog.lang = mapLang[code] || code;
            recog.interimResults = false;
            recog.maxAlternatives = 1;

            recog.onstart = () => {
                ecoute = true;
                btn.textContent = "🔴";
                btn.title = "Écoute en cours… clique pour arrêter";
            };
            recog.onresult = (ev) => {
                const txt = ev.results?.[0]?.[0]?.transcript || "";
                if(txt){
                    input.value = txt.trim();
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                    input.focus();
                }
            };
            recog.onerror = () => {
                ecoute = false;
                btn.textContent = "🎤";
                btn.title = "Répondre à l'oral (reconnaissance vocale)";
            };
            recog.onend = () => {
                ecoute = false;
                btn.textContent = "🎤";
                btn.title = "Répondre à l'oral (reconnaissance vocale)";
            };
            try { recog.start(); } catch(e){ ecoute = false; btn.textContent = "🎤"; }
        });

        input.after(btn);
    }
    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", monter);
    else monter();
})();

// --- Injection factorisée de la grille d'ajout d'exercices (source unique pour toutes les langues) ---
function injecterGrilleAjoutEx(){
    // Supprime tout éventuel reliquat statique
    document.querySelectorAll("#ajoutExBox").forEach(el => el.remove());

    const html = `
<div id="ajoutExBox" class="drawer-box" style="display:none; margin-top:18px;">
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <h3 style="margin:0;">Grille d'ajout d'exercices dans une fiche</h3>
        <button type="button" class="btn-voir-rep" onclick="toggleDrawer('ajoutExBox')">Fermer</button>
    </div>
    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
        <label><b>Fiche :</b> <select id="exFicheSelect" onchange="majCategoriesAjoutEx()"></select></label>
        <span id="exCatRappel" style="font-size:13px; color:#003366; background:#eef3fa; padding:4px 8px; border-radius:6px; border:1px solid #cfd8e3;"><b>Catégorie cible :</b> <span id="exCatLabel">—</span></span>
        <select id="exCatSelect" style="display:none;"></select>
        <label><b>Sens :</b>
            <select id="exLangueDepart">
                <option value="fr">Départ en ${getLangueRef().nom} (traduction)</option>
                <option value="cible">Départ en langue cible (trous / transformation)</option>
            </select>
        </label>
        <button type="button" class="btn-mini" onclick="ajouterLigneGrilleEx()">+ Ligne</button>
        <button type="button" class="btn-mini" onclick="exporterFicheExActuelle()">Exporter cette fiche (.json)</button>
    </div>
    <div style="overflow-x:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:14px; background:#fff;">
            <thead>
                <tr style="background:#eef3fa; color:#003366;">
                    <th style="border:1px solid #cfd8e3; padding:6px; text-align:left;">Phrase de départ *</th>
                    <th style="border:1px solid #cfd8e3; padding:6px; text-align:left;">Solution attendue *</th>
                    <th style="border:1px solid #cfd8e3; padding:6px; text-align:left;">Mot simple / cible</th>
                    <th style="border:1px solid #cfd8e3; padding:6px; text-align:left;">Note / règle (optionnel)</th>
                    <th style="border:1px solid #cfd8e3; padding:6px; width:36px;"></th>
                </tr>
            </thead>
            <tbody id="grilleExBody"></tbody>
        </table>
    </div>
    <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:10px;">
        <button type="button" class="action-btn primary-btn" style="margin:0;" onclick="validerGrilleExercices()">Enregistrer dans la fiche</button>
        <button type="button" class="btn-mini" onclick="genererExercicesBionic()" title="Demande à Gemini de générer automatiquement des exercices couvrant tous les cas de la fiche sélectionnée.">✨ Générer avec Gemini</button>
        <button type="button" class="btn-mini" onclick="reinitialiserGrilleEx()">Vider la grille</button>
        <span id="msgAjoutEx" style="font-size:13px; color:#0b6e29; font-weight:bold;"></span>
    </div>
</div>`;

    document.body.insertAdjacentHTML("beforeend", html);

    const selCatQuiz = document.getElementById("filtreType");
    if(selCatQuiz && !selCatQuiz.dataset.syncAjoutBound){
        selCatQuiz.dataset.syncAjoutBound = "1";
        selCatQuiz.addEventListener("change", () => {
            if(typeof majCategoriesAjoutEx === "function"){
                majCategoriesAjoutEx();
            }
        });
    }
}

if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", injecterGrilleAjoutEx);
} else {
    injecterGrilleAjoutEx();
}

// ============================================================================
// ERGONOMIE MOBILE : masquer le haut au focus clavier + compacter + anti-zoom
// ============================================================================
(function installerErgonomieMobile(){
    if(document.getElementById("styleErgonomieMobile")) return;

    const st = document.createElement("style");
    st.id = "styleErgonomieMobile";
    st.textContent = `
@media (max-width: 768px) {
    /* Levier 3 : empêcher le zoom automatique iOS / Android sur le champ de réponse */
    #reponse {
        font-size: 16px !important;
    }

    /* Levier 2 : compacter les marges et aligner les boutons sur mobile */
    header {
        padding: 8px 12px !important;
    }
    .barre-rapide {
        padding: 6px 8px !important;
        gap: 4px !important;
    }
    .container {
        padding: 10px !important;
    }
    .action-btn {
        padding: 8px 10px !important;
        font-size: 14px !important;
    }

    /* Levier 1 : masquer le haut quand le clavier est ouvert (#reponse actif) */
    body.clavier-ouvert header,
    body.clavier-ouvert .barre-rapide,
    body.clavier-ouvert .seance-bar,
    body.clavier-ouvert .nav-bar,
    body.clavier-ouvert .filtres,
    body.clavier-ouvert #filtres,
    body.clavier-ouvert .fiche-meta,
    body.clavier-ouvert #fiche-meta,
    body.clavier-ouvert #coursBox,
    body.clavier-ouvert .voix-box {
        display: none !important;
    }
    body.clavier-ouvert .container {
        margin-top: 4px !important;
        padding-top: 6px !important;
    }
}
`;
    document.head.appendChild(st);

    // Suivi du focus sur #reponse pour activer / désactiver body.clavier-ouvert
    const attacherFocusReponse = () => {
        const inp = document.getElementById("reponse");
        if(!inp || inp.dataset.ergoMobileOk) return;
        inp.dataset.ergoMobileOk = "1";
        inp.addEventListener("focus", () => {
            document.body.classList.add("clavier-ouvert");
            setTimeout(() => {
                inp.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 150);
        });
        inp.addEventListener("blur", () => {
            setTimeout(() => {
                document.body.classList.remove("clavier-ouvert");
            }, 150);
        });
    };

    if(document.readyState === "loading"){
        document.addEventListener("DOMContentLoaded", attacherFocusReponse);
    } else {
        attacherFocusReponse();
    }
})();
// ============================================================================
// QUOTIDIEN LIVE (2 étapes : 🎤 Scène -> Traduction/Correction DG -> Candidats)
// ============================================================================
const _qlState = {
    etape: 1,
    rec: null,
    actif: false,
    cibleMicro: null,
    candidats: [],
    correction: null
};

function qlLireCleGemini(){
    return (
        localStorage.getItem("gemini_api_key") ||
        localStorage.getItem("atelier_api_key") ||
        document.getElementById("apiTokenInput")?.value ||
        ""
    ).trim();
}

function qlSetStatut(msg, couleur = "#003366"){
    const el = document.getElementById("qlStatut");
    if(el){ el.style.color = couleur; el.textContent = msg; }
}

function qlBasculerMicro(champId, langCode){
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SR){
        qlSetStatut("Reconnaissance vocale indisponible ici : saisis ou colle le texte.", "#b00000");
        return;
    }
    if(_qlState.actif){
        try { _qlState.rec.stop(); } catch(e){}
        _qlState.actif = false;
        qlSetStatut("Micro arrêté.", "#555");
        return;
    }
    const rec = new SR();
    rec.lang = langCode;
    rec.continuous = true;
    rec.interimResults = true;

    const champ = document.getElementById(champId);
    const baseTxt = (champ?.value || "").trim();
    let finalSegment = "";

    rec.onresult = (ev) => {
        let interim = "";
        for(let i = ev.resultIndex; i < ev.results.length; i++){
            const tr = ev.results[i][0]?.transcript || "";
            if(ev.results[i].isFinal) finalSegment += (finalSegment ? " " : "") + tr.trim();
            else interim += tr;
        }
        if(champ){
            const joint = [baseTxt, finalSegment, interim].filter(Boolean).join(" ").replace(/\s+/g, " ");
            champ.value = joint;
        }
    };
    rec.onerror = (ev) => {
        _qlState.actif = false;
        qlSetStatut("Erreur micro : " + (ev.error || "inconnue"), "#b00000");
    };
    rec.onend = () => {
        _qlState.actif = false;
        if(champ && finalSegment){
            champ.value = [baseTxt, finalSegment].filter(Boolean).join(" ").replace(/\s+/g, " ");
        }
    };

    _qlState.rec = rec;
    _qlState.actif = true;
    _qlState.cibleMicro = champId;
    qlSetStatut(`🎤 Écoute en cours (${langCode})…`, "#0b6e29");
    rec.start();
}

function qlValiderEtape1(){
    if(_qlState.actif && _qlState.rec){ try { _qlState.rec.stop(); } catch(e){} }
    const scene = (document.getElementById("qlScene")?.value || "").trim();
    if(!scene){
        qlSetStatut("Décris d'abord ce que tu fais à l'étape 1.", "#b00000");
        return;
    }
    document.getElementById("qlEtape2Box").style.display = "block";
    document.getElementById("qlTradProp")?.focus();
    qlSetStatut("Étape 1 validée. Propose ta traduction (micro ou texte) puis clique sur Corriger DG.", "#003366");
}

function qlExtraireJson(texte){
    const propre = String(texte || "").replace(/```json|```/gi, "").trim();
    const m = propre.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : propre);
}

async function qlCorrigerDG(){
    if(_qlState.actif && _qlState.rec){ try { _qlState.rec.stop(); } catch(e){} }
    const scene = (document.getElementById("qlScene")?.value || "").trim();
    const prop = (document.getElementById("qlTradProp")?.value || "").trim();
    if(!scene || !prop){
        qlSetStatut("Renseigne la scène (étape 1) et ta proposition de traduction (étape 2).", "#b00000");
        return;
    }
    const cle = qlLireCleGemini();
    if(!cle){
        qlSetStatut("Clé API Gemini manquante (page d'accueil / réglages).", "#b00000");
        return;
    }

    const dico = (typeof obtenirOuCreerDictionnairePerso === "function") ? obtenirOuCreerDictionnairePerso() : null;
    const catsRef = (dico && typeof resumerCategoriesPourPrompt === "function") ? resumerCategoriesPourPrompt(dico) : "général";
    const nomLangue = (typeof CFG !== "undefined" && CFG.nomLangue) ? CFG.nomLangue : "italien";
    const codeLangue = (typeof CFG !== "undefined" && CFG.langue) ? CFG.langue : "it";
    const modele = MODELE_GEMINI;

    const prompt = [
        `Tu es un professeur de ${nomLangue} (${codeLangue}) pour francophones.`,
        `Scène du quotidien (FR) : ${scene}`,
        `Proposition de traduction de l'utilisateur : ${prop}`,
        `Arbre de catégories existant à réutiliser en priorité : ${catsRef}`,
        `Règles strictes :`,
        `- Corrige la proposition de façon naturelle.`,
        `- Liste variantes courantes / faux amis éventuels.`,
        `- Explication courte (temps, accord, préposition, registre).`,
        `- Dans "candidats", ne garde QUE des mots unitaires utiles (article + nom, infinitif si verbe) et des expressions exceptionnelles/singulières (idiomes, tournures non littérales, faux amis). EXCLURE les phrases banales composables mot à mot.`,
        `Réponds en JSON strict uniquement :`,
        `{"corrige":"","variantes":[],"faux_amis":[],"explication":"","candidats":[{"type":"mot|expression","cible":"","fr":"","cat":"","sousCat":"","sousSousCat":""}]}`
    ].join("\n");

    qlSetStatut("⏳ Correction DG en cours…", "#003366");
    try {
        let dataObj = null;
        if(typeof executerAvecSequenceFree === "function" && typeof construireCandidatsSelonMode === "function"){
            const apiUrl = (document.getElementById("apiUrlInput")?.value || localStorage.getItem("atelier_langues_url") || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions").trim();
            const candidatsMod = await construireCandidatsSelonMode(modele);
            const delai = Number(document.getElementById("apiDelaiFallback")?.value || "1000");
            const { resultat } = await executerAvecSequenceFree(apiUrl, cle, candidatsMod, prompt, delai, null, o => {
                if(!o || !o.corrige) throw new Error("JSON incomplet");
            });
            dataObj = resultat;
        } else {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent?key=${encodeURIComponent(cle)}`;
            const resp = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }],
                    generationConfig: { temperature: 0.2 }
                })
            });
            if(!resp.ok) throw new Error("HTTP " + resp.status);
            const raw = await resp.json();
            const txt = raw?.candidates?.[0]?.content?.parts?.[0]?.text || "";
            dataObj = qlExtraireJson(txt);
        }

        _qlState.correction = dataObj;
        _qlState.candidats = Array.isArray(dataObj.candidats) ? dataObj.candidats : [];
        qlAfficherResultat();
        qlSetStatut("Correction prête. Coche les exceptions à ajouter.", "#0b6e29");
    } catch(err){
        qlSetStatut("Erreur correction DG : " + (err.message || err), "#b00000");
    }
}

function qlAfficherResultat(){
    const box = document.getElementById("qlResultatBox");
    const c = _qlState.correction;
    if(!box || !c) return;

    const vars = Array.isArray(c.variantes) && c.variantes.length ? c.variantes.join(" · ") : "—";
    const amis = Array.isArray(c.faux_amis) && c.faux_amis.length ? c.faux_amis.join(" · ") : "—";
    const listHtml = _qlState.candidats.length
        ? _qlState.candidats.map((item, idx) => {
            const catTxt = [item.cat, item.sousCat, item.sousSousCat].filter(Boolean).join(" > ");
            return `<label style="display:block; margin:4px 0;">
                <input type="checkbox" class="ql-chk-cand" data-idx="${idx}" checked>
                <b>[${esc(item.type || "mot")}]</b> ${esc(item.cible || "")} — ${esc(item.fr || "")}
                ${catTxt ? `<span style="color:#555; font-size:12px;">(${esc(catTxt)})</span>` : ""}
            </label>`;
        }).join("")
        : `<div style="color:#666;">Aucun candidat exceptionnel détecté.</div>`;

    box.innerHTML = `
        <div style="padding:10px; border:1px solid #cfd8e3; border-radius:8px; background:#fff;">
            <div><b>Correction naturelle :</b> ${esc(c.corrige || "")}</div>
            <div style="margin-top:4px;"><b>Variantes :</b> ${esc(vars)}</div>
            <div style="margin-top:4px;"><b>Faux amis :</b> ${esc(amis)}</div>
            <div style="margin-top:4px;"><b>Explication :</b> ${esc(c.explication || "")}</div>
            <div style="margin-top:10px;"><b>Candidats (exceptions uniquement) :</b>${listHtml}</div>
            <button type="button" class="action-btn primary-btn" style="margin-top:10px;" onclick="qlAjouterAuDictionnaire()">+ Dictionnaire (sélection)</button>
        </div>`;
    box.style.display = "block";
}

function qlAjouterAuDictionnaire(){
    const dico = (typeof obtenirOuCreerDictionnairePerso === "function") ? obtenirOuCreerDictionnairePerso() : null;
    if(!dico){ qlSetStatut("Dictionnaire introuvable.", "#b00000"); return; }
    const checks = Array.from(document.querySelectorAll(".ql-chk-cand:checked"));
    if(!checks.length){ qlSetStatut("Coche au moins un élément.", "#b00000"); return; }

    const today = new Date().toISOString().slice(0, 10);
    let ajoutes = 0;

    checks.forEach(chk => {
        const item = _qlState.candidats[Number(chk.dataset.idx)];
        if(!item || !item.cible) return;
        let cat = item.cat || "general";
        let sousCat = item.sousCat || "";
        let sousSousCat = item.sousSousCat || "";
        if(typeof assurerCategorieEtSousCat === "function"){
            const resCat = assurerCategorieEtSousCat(dico, cat, sousCat);
            cat = resCat.cat || cat;
            sousCat = resCat.sousCat || sousCat;
        }
        dico.items.push({
            id: "ql_" + Date.now() + "_" + ajoutes,
            mot: String(item.cible).trim(),
            traduction: String(item.fr || "").trim(),
            depart: String(item.fr || "").trim(),
            solution: String(item.cible).trim(),
            cat,
            sousCat,
            sousSousCat,
            dateAjout: today,
            contexte: "Quotidien live",
            maj: Date.now()
        });
        ajoutes++;
    });

    if(typeof sauverLocal === "function") sauverLocal();
    if(typeof peuplerSelectFiches === "function") peuplerSelectFiches();
    if(typeof changerFiche === "function") changerFiche();
    qlSetStatut(`${ajoutes} élément(s) ajouté(s) avec contexte "Quotidien live" (${today}).`, "#0b6e29");
}

function injecterQuotidienLive(){
    if(document.getElementById("quotidienLiveBox")) return;
    const langCible = (typeof CFG !== "undefined" && CFG.langue) ? `${CFG.langue}-${(CFG.langue || "it").toUpperCase()}` : "it-IT";
    const html = `
<div id="quotidienLiveBox" class="drawer-box" style="display:none; margin-top:16px;">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
        <h3 style="margin:0;">Quotidien live (2 étapes)</h3>
        <button type="button" class="btn-voir-rep" onclick="toggleDrawer('quotidienLiveBox')">Fermer</button>
    </div>
    <div>
        <label><b>Étape 1 — Scène en direct (FR)</b></label>
        <textarea id="qlScene" rows="2" style="width:100%; margin-top:4px;" placeholder="Décris ce que tu fais en temps réel…"></textarea>
        <div style="margin-top:6px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-mini" onclick="qlBasculerMicro('qlScene','fr-FR')">🎤 Dicter scène</button>
            <button type="button" class="btn-mini" onclick="qlValiderEtape1()">Valider l'étape 1 →</button>
        </div>
    </div>
    <div id="qlEtape2Box" style="display:none; margin-top:12px;">
        <label><b>Étape 2 — Proposition de traduction</b></label>
        <textarea id="qlTradProp" rows="2" style="width:100%; margin-top:4px;" placeholder="Propose ta traduction…"></textarea>
        <div style="margin-top:6px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-mini" onclick="qlBasculerMicro('qlTradProp','${langCible}')">🎤 Dicter traduction</button>
            <button type="button" class="action-btn primary-btn" onclick="qlCorrigerDG()">Corriger DG</button>
        </div>
    </div>
    <div id="qlResultatBox" style="display:none; margin-top:12px;"></div>
    <div id="qlStatut" style="margin-top:8px; font-size:13px;"></div>
</div>`;
    document.body.insertAdjacentHTML("beforeend", html);

    const barre = document.querySelector(".seance-bar") || document.querySelector(".barre-rapide");
    if(barre && !document.getElementById("btnQuotidienLive")){
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "btnQuotidienLive";
        btn.className = "btn-ajout-dico";
        btn.textContent = "🎙 Quotidien live";
        btn.onclick = () => {
            if(typeof toggleDrawer === "function") toggleDrawer("quotidienLiveBox");
            else {
                const b = document.getElementById("quotidienLiveBox");
                if(b) b.style.display = b.style.display === "none" ? "block" : "none";
            }
        };
        barre.appendChild(btn);
    }
}

if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", injecterQuotidienLive);
} else {
    injecterQuotidienLive();
}



// Vue autonome "Quotidien live" (4e onglet au même niveau que Quiz, Dictionnaire, Écoute)
(function installerVueLiveAutonome(){
    function injecterCss(){
        if(document.getElementById("cssVueLive")) return;
        const st = document.createElement("style");
        st.id = "cssVueLive";
        st.textContent = `
            body.vue-live #vueDico,
            body.vue-live #vueVoiture,
            body.vue-live #coursBox,
            body.vue-live .nav-bar,
            body.vue-live .fiche-meta,
            body.vue-live #fiche-meta,
            body.vue-live .filtres,
            body.vue-live #filtres,
            body.vue-live .container,
            body.vue-live #score,
            body.vue-live .seance-bar,
            body.vue-live #statutSync { display: none !important; }
            #quotidienLiveBox { display: none; }
            body.vue-live #quotidienLiveBox {
                display: block !important;
                max-width: 900px;
                margin: 14px auto;
                background: #fff;
                border: 1px solid #cfd8e3;
                border-radius: 12px;
                padding: 16px;
            }
        `;
        document.head.appendChild(st);
    }

    function brancherAfficherVue(){
        if(typeof window.afficherVue !== "function" || window.afficherVue._avecLive) return;
        const orig = window.afficherVue;
        window.afficherVue = function(v){
            const estLive = (v === "live");
            document.body.classList.toggle("vue-live", estLive);
            const btn = document.getElementById("btnQuotidienLive");
            if(btn) btn.classList.toggle("actif", estLive);
            if(estLive){
                document.body.classList.remove("vue-dico", "vue-voiture");
                ["ongQuiz", "ongDico", "ongVoiture"].forEach(id => document.getElementById(id)?.classList.remove("actif"));
                if(typeof arreterVoiture === "function") arreterVoiture();
                return;
            }
            orig(v);
        };
        window.afficherVue._avecLive = true;
    }

    function monter(){
        injecterCss();
        brancherAfficherVue();
        const conteneur = document.querySelector(".onglets");
        const box = document.getElementById("quotidienLiveBox");
        if(!conteneur || !box) return;

        let btn = document.getElementById("btnQuotidienLive");
        if(!btn){
            btn = document.createElement("button");
            btn.type = "button";
            btn.id = "btnQuotidienLive";
        }
        btn.textContent = "🎙 Live";
        btn.title = "Quotidien live : décrire une scène, proposer une traduction, correction DG et ajout des exceptions.";
        btn.className = "";
        btn.style.cssText = "";
        btn.onclick = () => window.afficherVue("live");

        const ongVoiture = document.getElementById("ongVoiture");
        if(ongVoiture && ongVoiture.parentElement === conteneur) ongVoiture.after(btn);
        else if(btn.parentElement !== conteneur) conteneur.appendChild(btn);

        // Le bouton "Fermer" interne ramène au Quiz
        const btnFermer = box.querySelector("button");
        if(btnFermer && /fermer/i.test(btnFermer.textContent)){
            btnFermer.onclick = () => window.afficherVue("quiz");
        }
    }

    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", monter);
    else monter();
    window.addEventListener("load", () => setTimeout(monter, 200));
})();

// Injection automatique de #statutSync sous la seance-bar pour toutes les langues
window.addEventListener("DOMContentLoaded", () => {
    if (!document.getElementById("statutSync")) {
        const barre = document.querySelector(".seance-bar");
        if (barre) {
            const div = document.createElement("div");
            div.id = "statutSync";
            div.style.cssText = "font-size:13px; text-align:center; margin:4px 0;";
            barre.insertAdjacentElement("afterend", div);
        }
    }
});

// Synchronisation automatique fiable (focus, reconnexion réseau) avec anti-rebond de 15 s
(function initAutoSyncFiable(){
    let dernierDeclenchement = 0;
    function tenterSync(){
        if (typeof syncGist !== "function" || typeof enSync !== "undefined" && enSync) return;
        if (!navigator.onLine) return;
        const maintenant = Date.now();
        if (maintenant - dernierDeclenchement < 15000) return;
        dernierDeclenchement = maintenant;
        syncGist();
    }
    window.addEventListener("focus", tenterSync);
    window.addEventListener("online", tenterSync);
})();