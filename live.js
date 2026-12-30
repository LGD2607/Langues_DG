(function(){
    const PREFIXES = {
        italien:  { prefix: "atelier_it_", lang: "it-IT", nom: "Italien" },
        anglais:  { prefix: "atelier_en_", lang: "en-GB", nom: "Anglais" },
        espagnol: { prefix: "atelier_es_", lang: "es-ES", nom: "Espagnol" },
        japonais: { prefix: "atelier_ja_", lang: "ja-JP", nom: "Japonais" },
        fle:      { prefix: "atelier_fle_", lang: "fr-FR", nom: "Français (FLE)" }
    };

    let langueActive = null;
    let languesFaites = new Set();
    let dernieresExpressions = [];

    function getCleGemini(){
        return (localStorage.getItem("gemini_api_key") || localStorage.getItem("atelier_api_key") || "").trim();
    }
    function getModeleGemini(){
        return localStorage.getItem("atelier_langues_modele_auto") || "gemini-3.5-flash-lite";
    }

    function getLanguesActives(){
        // 1. Lire directement les cartes de langues actuellement affichées sur la page d'accueil
        const visibles = Array.from(document.querySelectorAll("a[href]"))
            .filter(a => a.offsetParent !== null)
            .map(a => {
                const h = (a.getAttribute("href") || "").toLowerCase();
                return Object.keys(PREFIXES).find(id => h.includes(id + "/"));
            })
            .filter(Boolean);
        if(visibles.length) return [...new Set(visibles)];
        // 2. Sinon repli sur localStorage
        try {
            const prefs = JSON.parse(localStorage.getItem("atelier_langues_actives") || "null");
            if (Array.isArray(prefs) && prefs.length) return prefs.filter(id => PREFIXES[id]);
        } catch(_){}
        return Object.keys(PREFIXES);
    }

    let recActif = null;
    let btnRecActif = null;

    function demarrerDictee(langCode, targetId, btn){
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if(!SR){ alert("La dictée vocale n'est pas disponible sur ce navigateur."); return; }
        if(recActif && btnRecActif === btn){
            recActif.stop();
            return;
        }
        if(recActif){ recActif.stop(); }

        const rec = new SR();
        rec.lang = langCode;
        rec.continuous = true;
        rec.interimResults = false;
        const txtOrig = btn.textContent;
        recActif = rec;
        btnRecActif = btn;
        btn.textContent = "🔴";
        btn.title = "Clique pour arrêter la dictée";

        rec.onresult = e => {
            const el = document.getElementById(targetId);
            if(!el) return;
            for(let i = e.resultIndex; i < e.results.length; i++){
                if(e.results[i].isFinal){
                    const txt = e.results[i][0].transcript.trim();
                    if(txt) el.value = (el.value ? el.value.trimEnd() + " " : "") + txt;
                }
            }
            el.style.height = "auto";
            el.style.height = el.scrollHeight + "px";
        };
        rec.onend = () => {
            if(btnRecActif === btn){
                btn.textContent = txtOrig;
                btn.title = "Dicter";
                recActif = null;
                btnRecActif = null;
            }
        };
        rec.onerror = () => {
            if(btnRecActif === btn){
                btn.textContent = txtOrig;
                recActif = null;
                btnRecActif = null;
            }
        };
        rec.start();
    }

    function ajouterExpressionsAuDico(langId, expressions){
        const cfg = PREFIXES[langId];
        if(!cfg || !expressions.length) return 0;
        const cleCache = cfg.prefix + "cache_fiches_v1";
        const cleDico = cfg.prefix + "dico_v1";
        const auj = new Date().toISOString().slice(0, 10);
        const now = Date.now();

        const normItem = (exp, idx) => {
            const mot = (exp.mot || "").trim();
            const trad = (exp.fr || exp.traduction || "").trim();
            if(!mot) return null;
            return {
                id: "live_" + now + "_" + idx,
                mot,
                traduction: trad,
                phrase: (exp.phrase || "").trim(),
                traductionPhrase: (exp.traductionPhrase || "").trim(),
                note: (exp.note || "").trim(),
                accords: "",
                irreguliersConjugaison: "",
                variantesFr: trad ? [trad] : [],
                variantesIt: [mot],
                cat: "general",
                sousCat: "conversation",
                sousSousCat: "",
                contexte: "Live",
                dateAjout: auj,
                aCompleter: false,
                maj: now
            };
        };

        // 1. Mettre à jour le dictionnaire direct (atelier_xx_dico_v1)
        let dicoDirect = null;
        try { dicoDirect = JSON.parse(localStorage.getItem(cleDico) || "null"); } catch(_){ dicoDirect = null; }
        if(!dicoDirect || !Array.isArray(dicoDirect.items)){
            dicoDirect = { id: "vocabulaire_dictionnaire", activite: "dictionnaire", titre: "Dictionnaire personnel", categories: [], items: [] };
        }

        // 2. Mettre à jour aussi le cache des fiches (atelier_xx_cache_fiches_v1)
        let fiches = [];
        try { fiches = JSON.parse(localStorage.getItem(cleCache) || "[]"); } catch(_){ fiches = []; }
        let dicoCache = fiches.find(f => f && f.activite === "dictionnaire");
        if(!dicoCache){
            dicoCache = { id: "vocabulaire_dictionnaire", activite: "dictionnaire", titre: "Dictionnaire personnel", categories: [], items: [] };
            fiches.unshift(dicoCache);
        }
        if(!Array.isArray(dicoCache.items)) dicoCache.items = [];

        let ajouts = 0;
        expressions.forEach((exp, idx) => {
            const item = normItem(exp, idx);
            if(!item) return;
            const motLow = item.mot.toLowerCase();
            const existeDirect = dicoDirect.items.some(it => (it.mot || "").toLowerCase() === motLow);
            const existeCache = dicoCache.items.some(it => (it.mot || "").toLowerCase() === motLow);
            if(!existeDirect) dicoDirect.items.unshift(item);
            if(!existeCache) dicoCache.items.unshift(item);
            if(!existeDirect || !existeCache) ajouts++;
        });

        localStorage.setItem(cleDico, JSON.stringify(dicoDirect));
        localStorage.setItem(cleCache, JSON.stringify(fiches));
        return ajouts;
    }

    function majPastilles(){
        const cont = document.getElementById("liveLangPastilles");
        if(!cont) return;
        const actives = getLanguesActives();
        if(!langueActive || !actives.includes(langueActive)) langueActive = actives[0] || "italien";
        cont.innerHTML = actives.map(id => {
            const cfg = PREFIXES[id];
            const actif = id === langueActive;
            const fait = languesFaites.has(id);
            const style = actif
                ? "background:#003366;color:#fff;border:1px solid #003366;"
                : "background:#f4f7fb;color:#003366;border:1px solid #b8c9de;";
            return `<button type="button" data-lang="${id}" style="padding:6px 12px;border-radius:16px;font-size:13px;font-weight:600;cursor:pointer;${style}">${cfg.nom}${fait ? " ✓" : ""}</button>`;
        }).join("");
        cont.querySelectorAll("button").forEach(b => {
            b.addEventListener("click", () => {
                langueActive = b.dataset.lang;
                const cibleLabel = document.getElementById("liveLangCibleLabel");
                if(cibleLabel) cibleLabel.textContent = PREFIXES[langueActive].nom;
                majPastilles();
            });
        });
        const cibleLabel = document.getElementById("liveLangCibleLabel");
        if(cibleLabel && PREFIXES[langueActive]) cibleLabel.textContent = PREFIXES[langueActive].nom;
    }

    async function traduirePropositionLive(){
        const st = document.getElementById("liveStatut");
        const fr = (document.getElementById("liveSceneFr")?.value || "").trim();
        const propEl = document.getElementById("liveProposition");
        const cle = getCleGemini();
        if(!fr){ st.textContent = "Saisis ou dicte d'abord une scène en français."; return; }
        if(!cle){ st.textContent = "Ajoute d'abord ta clé API Gemini dans « ⚙ Mes clés »."; return; }
        const cfg = PREFIXES[langueActive];
        const btn = document.getElementById("liveBtnTraduire");
        if(btn) btn.disabled = true;
        st.textContent = `Traduction en ${cfg.nom}…`;
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(getModeleGemini())}:generateContent?key=${encodeURIComponent(cle)}`;
            const prompt = `Traduis naturellement cette phrase en ${cfg.nom}. Réponds uniquement par la phrase traduite, sans guillemets ni explication :\n${fr}`;
            const r = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }],
                    generationConfig: { temperature: 0.2, thinkingConfig: { thinkingBudget: 0 } }
                })
            });
            if(!r.ok) throw new Error(`HTTP ${r.status}`);
            const data = await r.json();
            const txt = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
            if(propEl && txt){
                propEl.value = txt;
                propEl.style.height = "auto";
                propEl.style.height = propEl.scrollHeight + "px";
            }
            st.textContent = "";
        } catch(err){
            st.textContent = "Erreur Gemini : " + (err.message || err);
        } finally {
            if(btn) btn.disabled = false;
        }
    }

    async function corrigerLive(){
        const st = document.getElementById("liveStatut");
        const res = document.getElementById("liveResultat");
        const fr = (document.getElementById("liveSceneFr")?.value || "").trim();
        const prop = (document.getElementById("liveProposition")?.value || "").trim();
        const cle = getCleGemini();
        if(!fr){ st.textContent = "Saisis ou dicte d'abord une scène en français."; return; }
        if(!cle){ st.textContent = "Ajoute d'abord ta clé API Gemini dans « ⚙ Mes clés »."; return; }

        const cfg = PREFIXES[langueActive];
        st.textContent = `Correction en ${cfg.nom} (${getModeleGemini()})…`;
        res.innerHTML = "";

        const prompt = `Tu es professeur de ${cfg.nom}.
Scène en français : "${fr}"
Proposition de l'élève : "${prop || "(aucune proposition, donne directement la phrase naturelle)"}"

Réponds UNIQUEMENT en JSON valide (sans markdown) avec ce format exact :
{
  "correction": "phrase naturelle en ${cfg.nom}",
  "explication": "explication courte en français (2 phrases max)",
  "expressions": [
    { "mot": "mot ou expression en ${cfg.nom}", "fr": "traduction courte", "phrase": "phrase d'exemple en ${cfg.nom}", "traductionPhrase": "traduction fr", "note": "nuance ou accord" }
  ]
}`;

        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(getModeleGemini())}:generateContent?key=${encodeURIComponent(cle)}`;
            const r = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }],
                    generationConfig: { temperature: 0.3, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 } }
                })
            });
            if(!r.ok) throw new Error(`HTTP ${r.status}`);
            const data = await r.json();
            const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
            const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, ""));
            dernieresExpressions = Array.isArray(parsed.expressions) ? parsed.expressions : [];
            languesFaites.add(langueActive);
            majPastilles();

            const listeHtml = dernieresExpressions.map((e, i) => `
                <label style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px solid #eee;cursor:pointer;">
                    <input type="checkbox" class="live-exp-chk" data-idx="${i}" checked style="margin-top:3px;">
                    <span><b>${e.mot || ""}</b> — ${e.fr || ""}${e.note ? ` <em style="color:#555;font-size:12px;">(${e.note})</em>` : ""}<br><span style="font-size:12px;color:#444;">${e.phrase || ""}</span></span>
                </label>`).join("");

            const autres = getLanguesActives().filter(id => id !== langueActive);
            const boutonsSuite = autres.map(id => `<button type="button" class="live-suite-btn" data-lang="${id}" style="padding:5px 10px;border-radius:14px;border:1px solid #003366;background:#fff;color:#003366;font-size:12px;cursor:pointer;">Continuer en ${PREFIXES[id].nom}${languesFaites.has(id) ? " ✓" : ""}</button>`).join(" ");

            res.innerHTML = `
                <div style="background:#f6f9fc;border:1px solid #d5e1ee;border-radius:8px;padding:12px;margin-top:10px;">
                    <div style="font-size:15px;font-weight:700;color:#003366;margin-bottom:4px;">${parsed.correction || ""}</div>
                    <div style="font-size:13px;color:#333;margin-bottom:10px;">${parsed.explication || ""}</div>
                    ${dernieresExpressions.length ? `<div style="margin-bottom:8px;"><b style="font-size:13px;">Expressions à ajouter au dictionnaire (${cfg.nom}) :</b>${listeHtml}</div><button type="button" id="liveBtnAjouter" style="padding:7px 14px;border:none;border-radius:6px;background:#0b6e29;color:#fff;font-weight:600;cursor:pointer;">+ Ajouter la sélection (${cfg.nom})</button>` : ""}
                    ${autres.length ? `<div style="margin-top:12px;padding-top:8px;border-top:1px solid #d5e1ee;display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><span style="font-size:12px;color:#555;">Même scène :</span>${boutonsSuite}</div>` : ""}
                </div>`;
            st.textContent = "";

            const btnAdd = document.getElementById("liveBtnAjouter");
            if(btnAdd){
                btnAdd.addEventListener("click", () => {
                    const sel = Array.from(res.querySelectorAll(".live-exp-chk:checked")).map(c => dernieresExpressions[Number(c.dataset.idx)]).filter(Boolean);
                    const n = ajouterExpressionsAuDico(langueActive, sel);
                    btnAdd.textContent = `✓ ${n} ajouté(s) à ${cfg.nom}`;
                    btnAdd.disabled = true;
                });
            }
            res.querySelectorAll(".live-suite-btn").forEach(b => {
                b.addEventListener("click", () => {
                    langueActive = b.dataset.lang;
                    const propEl = document.getElementById("liveProposition");
                    if(propEl) propEl.value = "";
                    majPastilles();
                    res.innerHTML = "";
                    if(propEl) propEl.focus();
                });
            });
        } catch(err){
            st.textContent = "Erreur Gemini : " + (err.message || err);
        }
    }

    function monterLiveAccueil(){
        if(document.getElementById("sectionLiveAccueil")) return;
        const wrap = document.createElement("section");
        wrap.id = "sectionLiveAccueil";
        wrap.style.cssText = "max-width:720px;margin:18px auto;padding:14px 16px;background:#fff;border:1px solid #d5e1ee;border-radius:10px;box-shadow:0 2px 6px rgba(0,0,0,0.04);";
        wrap.innerHTML = `
            <details>
                <summary style="cursor:pointer;font-weight:700;color:#003366;font-size:15px;">🎙 Live multilingue (une scène FR → plusieurs langues)</summary>
                <div style="margin-top:12px;">
                    <label style="font-size:13px;font-weight:600;color:#333;display:block;margin-bottom:4px;">1. Scène en français :</label>
                    <div style="display:flex;gap:6px;margin-bottom:10px;">
                        <textarea id="liveSceneFr" rows="2" placeholder="Ex : Je vais chercher du pain avant de partir..." style="flex:1;padding:8px 10px;border:1px solid #bbb;border-radius:6px;font-size:14px;resize:vertical;overflow:hidden;line-height:1.4;font-family:inherit;"></textarea>
                        <button type="button" id="liveMicFr" title="Dicter en français" style="padding:8px 12px;border:1px solid #bbb;border-radius:6px;background:#f8f8f8;cursor:pointer;">🎤</button>
                    </div>
                    <div style="font-size:13px;font-weight:600;color:#333;margin-bottom:6px;">2. Choisir la langue :</div>
                    <div id="liveLangPastilles" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;"></div>
                    <label style="font-size:13px;font-weight:600;color:#333;display:block;margin-bottom:4px;">3. Ta traduction en <span id="liveLangCibleLabel">Italien</span> (optionnel) :</label>
                    <div style="display:flex;gap:6px;margin-bottom:10px;">
                        <textarea id="liveProposition" rows="2" placeholder="Écris ou dicte ta proposition..." style="flex:1;padding:8px 10px;border:1px solid #bbb;border-radius:6px;font-size:14px;resize:vertical;overflow:hidden;line-height:1.4;font-family:inherit;"></textarea>
                        <button type="button" id="liveMicCible" title="Dicter dans la langue cible" style="padding:8px 12px;border:1px solid #bbb;border-radius:6px;background:#f8f8f8;cursor:pointer;">🎤</button>
                        <button type="button" id="liveBtnTraduire" title="Compléter la traduction depuis la scène en français" style="padding:8px 10px;border:1px solid #003366;border-radius:6px;background:#f4f7fb;color:#003366;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;">✨ Traduire</button>
                    </div>
                    <button type="button" id="liveBtnCorriger" style="padding:8px 16px;border:none;border-radius:6px;background:#003366;color:#fff;font-weight:600;cursor:pointer;">Corriger &amp; extraire</button>
                    <span id="liveStatut" style="margin-left:10px;font-size:13px;color:#555;"></span>
                    <div id="liveResultat"></div>
                </div>
            </details>`;
        const main = document.querySelector("main") || document.body;
        main.appendChild(wrap);
        majPastilles();

        document.getElementById("liveMicFr").addEventListener("click", function(){ demarrerDictee("fr-FR", "liveSceneFr", this); });
        document.getElementById("liveMicCible").addEventListener("click", function(){ demarrerDictee(PREFIXES[langueActive]?.lang || "it-IT", "liveProposition", this); });
        ["liveSceneFr", "liveProposition"].forEach(id => {
            const el = document.getElementById(id);
            if(!el) return;
            el.addEventListener("input", () => { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; });
        });
        document.getElementById("liveBtnTraduire").addEventListener("click", traduirePropositionLive);
        document.getElementById("liveBtnCorriger").addEventListener("click", corrigerLive);
    }

    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", monterLiveAccueil);
    else monterLiveAccueil(); setTimeout(majPastilles, 400); setTimeout(majPastilles, 1200);
})();