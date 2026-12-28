const langueNavigateur = (navigator.languages?.[0] || navigator.language || "en")
    .slice(0, 2)
    .toLowerCase();

const CONFIG_LANGUE = {
    code: "fr",
    nom: "français",
    codeTTS: "fr-FR",
    langue_ref: localStorage.getItem("langue_ref_fle")
        || (langueNavigateur !== "fr" ? langueNavigateur : "en")
};