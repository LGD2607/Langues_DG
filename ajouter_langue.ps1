param()
$OutputEncoding = [System.Text.Encoding]::UTF8

$languesConnues = @{
    "anglais"    = @{ id="anglais";    nom="Anglais";    code="en"; drapeau="🇬🇧" }
    "espagnol"   = @{ id="espagnol";   nom="Espagnol";   code="es"; drapeau="🇪🇸" }
    "allemand"   = @{ id="allemand";   nom="Allemand";   code="de"; drapeau="🇩🇪" }
    "italien"    = @{ id="italien";    nom="Italien";    code="it"; drapeau="🇮🇹" }
    "francais"   = @{ id="francais";   nom="Français";   code="fr"; drapeau="🇫🇷" }
    "portugais"  = @{ id="portugais";  nom="Portugais";  code="pt"; drapeau="🇵🇹" }
    "neerlandais"= @{ id="neerlandais";nom="Néerlandais";code="nl"; drapeau="🇳🇱" }
    "russe"      = @{ id="russe";      nom="Russe";      code="ru"; drapeau="🇷🇺" }
    "chinois"    = @{ id="chinois";    nom="Chinois";    code="zh"; drapeau="🇨🇳" }
    "japonais"   = @{ id="japonais";   nom="Japonais";   code="ja"; drapeau="🇯🇵" }
    "coreen"     = @{ id="coreen";     nom="Coréen";     code="ko"; drapeau="🇰🇷" }
    "arabe"      = @{ id="arabe";      nom="Arabe";      code="ar"; drapeau="🇸🇦" }
    "grec"       = @{ id="grec";       nom="Grec";       code="el"; drapeau="🇬🇷" }
    "polonais"   = @{ id="polonais";   nom="Polonais";   code="pl"; drapeau="🇵🇱" }
    "suedois"    = @{ id="suedois";    nom="Suédois";    code="sv"; drapeau="🇸🇪" }
    "norvegien"  = @{ id="norvegien";  nom="Norvégien";  code="no"; drapeau="🇳🇴" }
    "danois"     = @{ id="danois";     nom="Danois";     code="da"; drapeau="🇩🇰" }
    "finnois"    = @{ id="finnois";    nom="Finnois";    code="fi"; drapeau="🇫🇮" }
    "turc"       = @{ id="turc";       nom="Turc";       code="tr"; drapeau="🇹🇷" }
    "roumain"    = @{ id="roumain";    nom="Roumain";    code="ro"; drapeau="🇷🇴" }
    "tcheque"    = @{ id="tcheque";    nom="Tchèque";    code="cs"; drapeau="🇨🇿" }
    "hongrois"   = @{ id="hongrois";   nom="Hongrois";   code="hu"; drapeau="🇭🇺" }
    "hebreu"     = @{ id="hebreu";     nom="Hébreu";     code="he"; drapeau="🇮🇱" }
    "hindi"      = @{ id="hindi";      nom="Hindi";      code="hi"; drapeau="🇮🇳" }
    "vietnamien" = @{ id="vietnamien"; nom="Vietnamien"; code="vi"; drapeau="🇻🇳" }
    "thailandais"= @{ id="thailandais";nom="Thaïlandais";code="th"; drapeau="🇹🇭" }
}

function Retirer-Accents([string]$texte) {
    $norm = $texte.Normalize([System.Text.NormalizationForm]::FormD)
    $sb = New-Object System.Text.StringBuilder
    foreach ($c in $norm.ToCharArray()) {
        if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($c) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
            [void]$sb.Append($c)
        }
    }
    return $sb.ToString().Normalize([System.Text.NormalizationForm]::FormC)
}

Write-Host "=== Création complète d'une langue dans Langues_DG ===" -ForegroundColor Cyan
$saisie = Read-Host "Langue à ajouter (ex: espagnol, japonais, portugais...)"
if ([string]::IsNullOrWhiteSpace($saisie)) { Write-Host "Annulé."; exit }

$cle = (Retirer-Accents $saisie.Trim().ToLower()) -replace '\s+', '-'

if ($languesConnues.ContainsKey($cle)) {
    $info = $languesConnues[$cle]
    $id         = $info.id
    $nom        = $info.nom
    $codeLangue = $info.code
    $drapeau    = $info.drapeau
    Write-Host "Détection automatique : $drapeau $nom (dossier: $id | code: $codeLangue)" -ForegroundColor Green
} else {
    $id         = $cle
    $nom        = (Get-Culture).TextInfo.ToTitleCase($saisie.Trim().ToLower())
    $codeLangue = if ($cle.Length -ge 2) { $cle.Substring(0, 2) } else { $cle }
    $drapeau    = "🌐"
    Write-Host "Langue non listée, valeurs générées : $drapeau $nom (dossier: $id | code: $codeLangue)" -ForegroundColor Yellow
}

$racine        = $PSScriptRoot
$modeleDir     = Join-Path $racine "italien"
$dossier       = Join-Path $racine $id
$dossierFiches = Join-Path $dossier "fiches"
$dossierAudio  = Join-Path $dossier "audio"

# 1. Dossiers
New-Item -ItemType Directory -Path $dossierFiches -Force | Out-Null
New-Item -ItemType Directory -Path $dossierAudio  -Force | Out-Null
Write-Host "OK : dossiers '$id\fiches' et '$id\audio' prêts." -ForegroundColor Green

# 2. Fichiers de l'application (copiés depuis italien\ et adaptés)
$fichiersTexte = @("index.html", "config.js", "manifest.webmanifest", "sw.js")
foreach ($f in $fichiersTexte) {
    $src = Join-Path $modeleDir $f
    $dst = Join-Path $dossier $f
    if ((Test-Path $src) -and (-not (Test-Path $dst))) {
        $contenu = Get-Content $src -Raw -Encoding UTF8
        $contenu = $contenu -replace 'langue\s*:\s*"[^"]+"', "langue: `"$codeLangue`""
        $contenu = $contenu -replace 'nomLangue\s*:\s*"[^"]+"', "nomLangue: `"$nom`""
        $contenu = $contenu -replace '"italien"', "`"$id`""
        $contenu = $contenu -replace 'Italien', $nom
        $contenu = $contenu -replace 'italien', $id
        Set-Content $dst $contenu -Encoding UTF8 -NoNewline
        Write-Host "OK : '$id\$f' créé et adapté." -ForegroundColor Green
    }
}

foreach ($icon in @("icon-192.png", "icon-512.png")) {
    $src = Join-Path $modeleDir $icon
    $dst = Join-Path $dossier $icon
    if ((Test-Path $src) -and (-not (Test-Path $dst))) {
        Copy-Item $src $dst
        Write-Host "OK : '$id\$icon' copié." -ForegroundColor Green
    }
}

# 3. Fiche d'exercices de départ
$fiche01 = Join-Path $dossierFiches "01-bases_A1.json"
if (-not (Test-Path $fiche01)) {
    @"
{
  "id": "${id}_bases_A1",
  "activite": "grammaire",
  "niveau": "A1",
  "theme": "Bases (A1)",
  "themeOrdre": 1,
  "ordre": 1,
  "titre": "Premiers pas en $nom",
  "description": "Fiche de démarrage pour $nom.",
  "consigne": "Réponds en $nom.",
  "placeholder": "Écris ta réponse...",
  "items": [
    {
      "cat": "essentiels",
      "cible": "Exemple :",
      "depart": "Bonjour",
      "solution": "Bonjour",
      "variantes": [],
      "langueDepart": "$codeLangue",
      "note": "À remplacer par un vrai exercice en $nom."
    }
  ]
}
"@ | Set-Content $fiche01 -Encoding UTF8
    Write-Host "OK : fiche de départ '$id\fiches\01-bases_A1.json' créée." -ForegroundColor Green
}

# 4. Dictionnaire complet de départ
$dico = Join-Path $dossierFiches "dictionnaire.json"
if (-not (Test-Path $dico)) {
    $dateJour = (Get-Date).ToString("yyyy-MM-dd")
    @"
{
  "id": "vocabulaire_dictionnaire_${id}",
  "activite": "dictionnaire",
  "niveau": "A1",
  "titre": "Vocabulaire & Dictionnaire personnel ($nom)",
  "description": "Répertoire unifié de vocabulaire et dictionnaire personnel pour $nom.",
  "filtresBooleens": [
    { "cle": "irreg", "label": "Formes irrégulières / accords particuliers" }
  ],
  "labelDepart": "Entrée :",
  "labelSaisie": "Traduction attendue :",
  "placeholder": "Écris la traduction...",
  "reglesHtml": "<h3>Vocabulaire &amp; Dictionnaire ($nom)</h3><p style=\"font-size:13px;\">Ajoute tes mots au fil de ton apprentissage, classés par <b>catégorie</b>.</p>",
  "items": [
    {
      "id": "voc_001",
      "dateAjout": "$dateJour",
      "cat": "essentiels",
      "sousCat": "salutations",
      "mot": "Bonjour",
      "traduction": "Bonjour",
      "variantesFr": [],
      "variantesIt": [],
      "phrase": "",
      "traductionPhrase": "",
      "irreg": false,
      "accords": "",
      "irreguliersConjugaison": "",
      "note": "Première entrée du dictionnaire $nom : remplace ou ajoute tes mots via l'onglet Dictionnaire ou l'IA."
    }
  ]
}
"@ | Set-Content $dico -Encoding UTF8
    Write-Host "OK : dictionnaire '$id\fiches\dictionnaire.json' créé." -ForegroundColor Green
}

# 5. Catalogue de la langue (catalogue.json)
$catLangue = Join-Path $dossier "catalogue.json"
if (-not (Test-Path $catLangue)) {
    @"
{
  "langue": "$id",
  "totalFiches": 1,
  "fiches": [
    {
      "fichier": "$id/fiches/01-bases_A1.json",
      "id": "${id}_bases_A1",
      "niveau": "A1",
      "theme": "Bases (A1)",
      "themeOrdre": 1,
      "ordre": 1,
      "titre": "Premiers pas en $nom",
      "nbItems": 1
    }
  ]
}
"@ | Set-Content $catLangue -Encoding UTF8
    Write-Host "OK : '$id\catalogue.json' créé." -ForegroundColor Green
}

# 6. Ajout automatique dans langues.json (source unique de vérité)
$languesJsonPath = Join-Path $racine "langues.json"
if (Test-Path $languesJsonPath) {
    $data = Get-Content $languesJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $liste = if ($data -is [array]) { $data } elseif ($data.langues) { $data.langues } else { @($data) }

    if (-not ($liste | Where-Object { param()
$OutputEncoding = [System.Text.Encoding]::UTF8

$languesConnues = @{
    "anglais"    = @{ id="anglais";    nom="Anglais";    code="en"; drapeau="🇬🇧" }
    "espagnol"   = @{ id="espagnol";   nom="Espagnol";   code="es"; drapeau="🇪🇸" }
    "allemand"   = @{ id="allemand";   nom="Allemand";   code="de"; drapeau="🇩🇪" }
    "italien"    = @{ id="italien";    nom="Italien";    code="it"; drapeau="🇮🇹" }
    "francais"   = @{ id="francais";   nom="Français";   code="fr"; drapeau="🇫🇷" }
    "portugais"  = @{ id="portugais";  nom="Portugais";  code="pt"; drapeau="🇵🇹" }
    "neerlandais"= @{ id="neerlandais";nom="Néerlandais";code="nl"; drapeau="🇳🇱" }
    "russe"      = @{ id="russe";      nom="Russe";      code="ru"; drapeau="🇷🇺" }
    "chinois"    = @{ id="chinois";    nom="Chinois";    code="zh"; drapeau="🇨🇳" }
    "japonais"   = @{ id="japonais";   nom="Japonais";   code="ja"; drapeau="🇯🇵" }
    "coreen"     = @{ id="coreen";     nom="Coréen";     code="ko"; drapeau="🇰🇷" }
    "arabe"      = @{ id="arabe";      nom="Arabe";      code="ar"; drapeau="🇸🇦" }
    "grec"       = @{ id="grec";       nom="Grec";       code="el"; drapeau="🇬🇷" }
    "polonais"   = @{ id="polonais";   nom="Polonais";   code="pl"; drapeau="🇵🇱" }
    "suedois"    = @{ id="suedois";    nom="Suédois";    code="sv"; drapeau="🇸🇪" }
    "norvegien"  = @{ id="norvegien";  nom="Norvégien";  code="no"; drapeau="🇳🇴" }
    "danois"     = @{ id="danois";     nom="Danois";     code="da"; drapeau="🇩🇰" }
    "finnois"    = @{ id="finnois";    nom="Finnois";    code="fi"; drapeau="🇫🇮" }
    "turc"       = @{ id="turc";       nom="Turc";       code="tr"; drapeau="🇹🇷" }
    "roumain"    = @{ id="roumain";    nom="Roumain";    code="ro"; drapeau="🇷🇴" }
    "tcheque"    = @{ id="tcheque";    nom="Tchèque";    code="cs"; drapeau="🇨🇿" }
    "hongrois"   = @{ id="hongrois";   nom="Hongrois";   code="hu"; drapeau="🇭🇺" }
    "hebreu"     = @{ id="hebreu";     nom="Hébreu";     code="he"; drapeau="🇮🇱" }
    "hindi"      = @{ id="hindi";      nom="Hindi";      code="hi"; drapeau="🇮🇳" }
    "vietnamien" = @{ id="vietnamien"; nom="Vietnamien"; code="vi"; drapeau="🇻🇳" }
    "thailandais"= @{ id="thailandais";nom="Thaïlandais";code="th"; drapeau="🇹🇭" }
}

function Retirer-Accents([string]$texte) {
    $norm = $texte.Normalize([System.Text.NormalizationForm]::FormD)
    $sb = New-Object System.Text.StringBuilder
    foreach ($c in $norm.ToCharArray()) {
        if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($c) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
            [void]$sb.Append($c)
        }
    }
    return $sb.ToString().Normalize([System.Text.NormalizationForm]::FormC)
}

Write-Host "=== Création complète d'une langue dans Langues_DG ===" -ForegroundColor Cyan
$saisie = Read-Host "Langue à ajouter (ex: espagnol, japonais, portugais...)"
if ([string]::IsNullOrWhiteSpace($saisie)) { Write-Host "Annulé."; exit }

$cle = (Retirer-Accents $saisie.Trim().ToLower()) -replace '\s+', '-'

if ($languesConnues.ContainsKey($cle)) {
    $info = $languesConnues[$cle]
    $id         = $info.id
    $nom        = $info.nom
    $codeLangue = $info.code
    $drapeau    = $info.drapeau
    Write-Host "Détection automatique : $drapeau $nom (dossier: $id | code: $codeLangue)" -ForegroundColor Green
} else {
    $id         = $cle
    $nom        = (Get-Culture).TextInfo.ToTitleCase($saisie.Trim().ToLower())
    $codeLangue = if ($cle.Length -ge 2) { $cle.Substring(0, 2) } else { $cle }
    $drapeau    = "🌐"
    Write-Host "Langue non listée, valeurs générées : $drapeau $nom (dossier: $id | code: $codeLangue)" -ForegroundColor Yellow
}

$racine        = $PSScriptRoot
$modeleDir     = Join-Path $racine "italien"
$dossier       = Join-Path $racine $id
$dossierFiches = Join-Path $dossier "fiches"
$dossierAudio  = Join-Path $dossier "audio"

# 1. Dossiers
New-Item -ItemType Directory -Path $dossierFiches -Force | Out-Null
New-Item -ItemType Directory -Path $dossierAudio  -Force | Out-Null
Write-Host "OK : dossiers '$id\fiches' et '$id\audio' prêts." -ForegroundColor Green

# 2. Fichiers de l'application (copiés depuis italien\ et adaptés)
$fichiersTexte = @("index.html", "config.js", "manifest.webmanifest", "sw.js")
foreach ($f in $fichiersTexte) {
    $src = Join-Path $modeleDir $f
    $dst = Join-Path $dossier $f
    if ((Test-Path $src) -and (-not (Test-Path $dst))) {
        $contenu = Get-Content $src -Raw -Encoding UTF8
        $contenu = $contenu -replace 'langue\s*:\s*"[^"]+"', "langue: `"$codeLangue`""
        $contenu = $contenu -replace 'nomLangue\s*:\s*"[^"]+"', "nomLangue: `"$nom`""
        $contenu = $contenu -replace '"italien"', "`"$id`""
        $contenu = $contenu -replace 'Italien', $nom
        $contenu = $contenu -replace 'italien', $id
        Set-Content $dst $contenu -Encoding UTF8 -NoNewline
        Write-Host "OK : '$id\$f' créé et adapté." -ForegroundColor Green
    }
}

foreach ($icon in @("icon-192.png", "icon-512.png")) {
    $src = Join-Path $modeleDir $icon
    $dst = Join-Path $dossier $icon
    if ((Test-Path $src) -and (-not (Test-Path $dst))) {
        Copy-Item $src $dst
        Write-Host "OK : '$id\$icon' copié." -ForegroundColor Green
    }
}

# 3. Fiche d'exercices de départ
$fiche01 = Join-Path $dossierFiches "01-bases_A1.json"
if (-not (Test-Path $fiche01)) {
    @"
{
  "id": "${id}_bases_A1",
  "activite": "grammaire",
  "niveau": "A1",
  "theme": "Bases (A1)",
  "themeOrdre": 1,
  "ordre": 1,
  "titre": "Premiers pas en $nom",
  "description": "Fiche de démarrage pour $nom.",
  "consigne": "Réponds en $nom.",
  "placeholder": "Écris ta réponse...",
  "items": [
    {
      "cat": "essentiels",
      "cible": "Exemple :",
      "depart": "Bonjour",
      "solution": "Bonjour",
      "variantes": [],
      "langueDepart": "$codeLangue",
      "note": "À remplacer par un vrai exercice en $nom."
    }
  ]
}
"@ | Set-Content $fiche01 -Encoding UTF8
    Write-Host "OK : fiche de départ '$id\fiches\01-bases_A1.json' créée." -ForegroundColor Green
}

# 4. Dictionnaire complet de départ
$dico = Join-Path $dossierFiches "dictionnaire.json"
if (-not (Test-Path $dico)) {
    $dateJour = (Get-Date).ToString("yyyy-MM-dd")
    @"
{
  "id": "vocabulaire_dictionnaire_${id}",
  "activite": "dictionnaire",
  "niveau": "A1",
  "titre": "Vocabulaire & Dictionnaire personnel ($nom)",
  "description": "Répertoire unifié de vocabulaire et dictionnaire personnel pour $nom.",
  "filtresBooleens": [
    { "cle": "irreg", "label": "Formes irrégulières / accords particuliers" }
  ],
  "labelDepart": "Entrée :",
  "labelSaisie": "Traduction attendue :",
  "placeholder": "Écris la traduction...",
  "reglesHtml": "<h3>Vocabulaire &amp; Dictionnaire ($nom)</h3><p style=\"font-size:13px;\">Ajoute tes mots au fil de ton apprentissage, classés par <b>catégorie</b>.</p>",
  "items": [
    {
      "id": "voc_001",
      "dateAjout": "$dateJour",
      "cat": "essentiels",
      "sousCat": "salutations",
      "mot": "Bonjour",
      "traduction": "Bonjour",
      "variantesFr": [],
      "variantesIt": [],
      "phrase": "",
      "traductionPhrase": "",
      "irreg": false,
      "accords": "",
      "irreguliersConjugaison": "",
      "note": "Première entrée du dictionnaire $nom : remplace ou ajoute tes mots via l'onglet Dictionnaire ou l'IA."
    }
  ]
}
"@ | Set-Content $dico -Encoding UTF8
    Write-Host "OK : dictionnaire '$id\fiches\dictionnaire.json' créé." -ForegroundColor Green
}

# 5. Catalogue de la langue (catalogue.json)
$catLangue = Join-Path $dossier "catalogue.json"
if (-not (Test-Path $catLangue)) {
    @"
{
  "langue": "$id",
  "totalFiches": 1,
  "fiches": [
    {
      "fichier": "$id/fiches/01-bases_A1.json",
      "id": "${id}_bases_A1",
      "niveau": "A1",
      "theme": "Bases (A1)",
      "themeOrdre": 1,
      "ordre": 1,
      "titre": "Premiers pas en $nom",
      "nbItems": 1
    }
  ]
}
"@ | Set-Content $catLangue -Encoding UTF8
    Write-Host "OK : '$id\catalogue.json' créé." -ForegroundColor Green
}

# 6. Ajout automatique dans index.html racine (tableau catalogue)
$rootIndex = Join-Path $racine "index.html"
if (Test-Path $rootIndex) {
    $html = Get-Content $rootIndex -Raw -Encoding UTF8
    if (-not $html.Contains("id: `"$id`"")) {
        $nouvelleEntree = "{ id: `"$id`", nom: `"$nom`", drapeau: `"$drapeau`", dossier: `"$id`" },"
        $modifie = [regex]::Replace(
            $html,
            '(\{[^\}]*"?(?:espagnol|anglais|italien)"?[^\}]*\},?)',
            "`$1`r`n  $nouvelleEntree",
            1
        )
        if ($modifie -ne $html) {
            Set-Content $rootIndex $modifie -Encoding UTF8 -NoNewline
            Write-Host "OK : $drapeau $nom ajouté automatiquement dans index.html racine !" -ForegroundColor Green
        } else {
            Write-Host "ATTENTION : ajoute manuellement cette ligne dans index.html : $nouvelleEntree" -ForegroundColor Yellow
        }
    } else {
        Write-Host "Info : '$id' est déjà présent dans index.html racine." -ForegroundColor Yellow
    }
}

Write-Host ""
$push = Read-Host "Envoyer automatiquement sur GitHub maintenant ? (o/n)"
if ($push -eq "o" -or $push -eq "O") {
    git add -A
    git commit -m "ajout complet langue : $id ($nom)"
    git push
    Write-Host "OK : $drapeau $nom est en ligne sur GitHub ! (Attends ~30s puis Ctrl+Shift+R)" -ForegroundColor Green
}
.id -eq $id })) {
        $modele = $liste | Select-Object -First 1
        $nouvelle = $modele | ConvertTo-Json | ConvertFrom-Json

        $nouvelle.id = $id
        $nouvelle.nom = $nom
        $nouvelle.dossier = "$id/"
        if ($nouvelle.PSObject.Properties.Name -contains "code")    { $nouvelle.code = $codeLangue }
        if ($nouvelle.PSObject.Properties.Name -contains "drapeau") { $nouvelle.drapeau = $drapeau }
        if ($nouvelle.PSObject.Properties.Name -contains "emoji")   { $nouvelle.emoji = $drapeau }
        if ($nouvelle.PSObject.Properties.Name -contains "langue")  { $nouvelle.langue = $codeLangue }

        if ($data -is [array]) {
            $data = @($data) + $nouvelle
        } elseif ($data.langues) {
            $data.langues = @($data.langues) + $nouvelle
        }

        $data | ConvertTo-Json -Depth 10 | Set-Content $languesJsonPath -Encoding UTF8
        Write-Host "OK : $drapeau $nom ajouté dans langues.json (source unique) !" -ForegroundColor Green
    } else {
        Write-Host "Info : '$id' est déjà présent dans langues.json." -ForegroundColor Yellow
    }
} else {
    Write-Host "ATTENTION : langues.json introuvable à la racine." -ForegroundColor Red
}

Write-Host ""
$push = Read-Host "Envoyer automatiquement sur GitHub maintenant ? (o/n)"
if ($push -eq "o" -or $push -eq "O") {
    git add -A
    git commit -m "ajout complet langue : $id ($nom)"
    git push
    Write-Host "OK : $drapeau $nom est en ligne sur GitHub ! (Attends ~30s puis Ctrl+Shift+R)" -ForegroundColor Green
}
