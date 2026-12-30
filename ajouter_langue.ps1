param()
$OutputEncoding = [System.Text.Encoding]::UTF8

$languesConnues = @{
    "anglais"     = @{ id="anglais";     nom="Anglais";     code="en"; voix="en-GB"; drapeau="🇬🇧"; couleur="#1f4e9c" }
    "espagnol"    = @{ id="espagnol";    nom="Espagnol";    code="es"; voix="es-ES"; drapeau="🇪🇸"; couleur="#c60b1e" }
    "allemand"    = @{ id="allemand";    nom="Allemand";    code="de"; voix="de-DE"; drapeau="🇩🇪"; couleur="#dd0000" }
    "italien"     = @{ id="italien";     nom="Italien";     code="it"; voix="it-IT"; drapeau="🇮🇹"; couleur="#008c45" }
    "francais"    = @{ id="francais";    nom="Français";    code="fr"; voix="fr-FR"; drapeau="🇫🇷"; couleur="#0055a4" }
    "portugais"   = @{ id="portugais";   nom="Portugais";   code="pt"; voix="pt-PT"; drapeau="🇵🇹"; couleur="#006600" }
    "neerlandais" = @{ id="neerlandais"; nom="Néerlandais"; code="nl"; voix="nl-NL"; drapeau="🇳🇱"; couleur="#ae1c28" }
    "russe"       = @{ id="russe";       nom="Russe";       code="ru"; voix="ru-RU"; drapeau="🇷🇺"; couleur="#0039a6" }
    "chinois"     = @{ id="chinois";     nom="Chinois";     code="zh"; voix="zh-CN"; drapeau="🇨🇳"; couleur="#de2910" }
    "japonais"    = @{ id="japonais";    nom="Japonais";    code="ja"; voix="ja-JP"; drapeau="🇯🇵"; couleur="#bc002d" }
    "coreen"      = @{ id="coreen";      nom="Coréen";      code="ko"; voix="ko-KR"; drapeau="🇰🇷"; couleur="#0047a0" }
    "arabe"       = @{ id="arabe";       nom="Arabe";       code="ar"; voix="ar-SA"; drapeau="🇸🇦"; couleur="#006c35" }
    "grec"        = @{ id="grec";        nom="Grec";        code="el"; voix="el-GR"; drapeau="🇬🇷"; couleur="#0d5eaf" }
    "polonais"    = @{ id="polonais";    nom="Polonais";    code="pl"; voix="pl-PL"; drapeau="🇵🇱"; couleur="#dc143c" }
    "suedois"     = @{ id="suedois";     nom="Suédois";     code="sv"; voix="sv-SE"; drapeau="🇸🇪"; couleur="#006aa7" }
    "norvegien"   = @{ id="norvegien";   nom="Norvégien";   code="no"; voix="nb-NO"; drapeau="🇳🇴"; couleur="#ba0c2f" }
    "danois"      = @{ id="danois";      nom="Danois";      code="da"; voix="da-DK"; drapeau="🇩🇰"; couleur="#c60c30" }
    "finnois"     = @{ id="finnois";     nom="Finnois";     code="fi"; voix="fi-FI"; drapeau="🇫🇮"; couleur="#003580" }
    "turc"        = @{ id="turc";        nom="Turc";        code="tr"; voix="tr-TR"; drapeau="🇹🇷"; couleur="#e30a17" }
    "roumain"     = @{ id="roumain";     nom="Roumain";     code="ro"; voix="ro-RO"; drapeau="🇷🇴"; couleur="#002b7f" }
    "tcheque"     = @{ id="tcheque";     nom="Tchèque";     code="cs"; voix="cs-CZ"; drapeau="🇨🇿"; couleur="#11457e" }
    "hongrois"    = @{ id="hongrois";    nom="Hongrois";    code="hu"; voix="hu-HU"; drapeau="🇭🇺"; couleur="#477050" }
    "hebreu"      = @{ id="hebreu";      nom="Hébreu";      code="he"; voix="he-IL"; drapeau="🇮🇱"; couleur="#0038b8" }
    "hindi"       = @{ id="hindi";       nom="Hindi";       code="hi"; voix="hi-IN"; drapeau="🇮🇳"; couleur="#ff9933" }
    "vietnamien"  = @{ id="vietnamien";  nom="Vietnamien";  code="vi"; voix="vi-VN"; drapeau="🇻🇳"; couleur="#da251d" }
    "thailandais" = @{ id="thailandais"; nom="Thaïlandais"; code="th"; voix="th-TH"; drapeau="🇹🇭"; couleur="#241d4f" }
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

Write-Host "=== Ajout / Mise à jour générique d'une langue dans Langues_DG ===" -ForegroundColor Cyan
$saisie = Read-Host "Langue à ajouter (ex: espagnol, japonais, portugais...)"
if ([string]::IsNullOrWhiteSpace($saisie)) { Write-Host "Annulé."; exit }

$cle = (Retirer-Accents $saisie.Trim().ToLower()) -replace '\s+', '-'

if ($languesConnues.ContainsKey($cle)) {
    $info       = $languesConnues[$cle]
    $id         = $info.id
    $nom        = $info.nom
    $codeLangue = $info.code
    $voix       = $info.voix
    $drapeau    = $info.drapeau
    $couleur    = $info.couleur
    Write-Host "Détection auto : $drapeau $nom (dossier: $id | code: $codeLangue | voix: $voix)" -ForegroundColor Green
} else {
    $id         = $cle
    $nom        = (Get-Culture).TextInfo.ToTitleCase($saisie.Trim().ToLower())
    $codeLangue = if ($cle.Length -ge 2) { $cle.Substring(0, 2) } else { $cle }
    $voix       = "$codeLangue-$($codeLangue.ToUpper())"
    $drapeau    = "🌐"
    $couleur    = "#334155"
    Write-Host "Langue personnalisée : $drapeau $nom (dossier: $id | code: $codeLangue | voix: $voix)" -ForegroundColor Yellow
}

$codeMaj       = $codeLangue.ToUpper()
$racine        = $PSScriptRoot
$modeleDir     = Join-Path $racine "italien"
$dossier       = Join-Path $racine $id
$dossierFiches = Join-Path $dossier "fiches"
$dossierAudio  = Join-Path $dossier "audio"

# 1. Arborescence
New-Item -ItemType Directory -Path $dossierFiches -Force | Out-Null
New-Item -ItemType Directory -Path $dossierAudio  -Force | Out-Null
Write-Host "OK : dossiers '$id\fiches' et '$id\audio' prêts." -ForegroundColor Green

# 2. Fichiers de l'application (copiés depuis italien\ et 100% nettoyés)
$fichiersTexte = @("index.html", "config.js", "manifest.webmanifest", "sw.js")
foreach ($f in $fichiersTexte) {
    $src = Join-Path $modeleDir $f
    $dst = Join-Path $dossier $f
    if (Test-Path $src) {
        $contenu = Get-Content $src -Raw -Encoding UTF8
        $contenu = $contenu -replace 'Atelier Italien', "Atelier $nom"
        $contenu = $contenu -replace 'Italien', $nom
        $contenu = $contenu -replace 'italien', $id
        $contenu = $contenu -replace 'FR ↔ IT', "FR ↔ $codeMaj"
        $contenu = $contenu -replace 'FR/IT', "FR/$codeMaj"
        $contenu = $contenu -replace 'langue\s*:\s*["'']it["'']', "langue: `"$codeLangue`""
        $contenu = $contenu -replace 'lang\s*:\s*["'']it["'']', "lang: `"$codeLangue`""
        $contenu = $contenu -replace 'codeLangue\s*:\s*["'']it["'']', "codeLangue: `"$codeLangue`""
        $contenu = $contenu -replace 'langueCible\s*:\s*["'']it["'']', "langueCible: `"$codeLangue`""
        $contenu = $contenu -replace 'nomLangue\s*:\s*["''][^"'']+["'']', "nomLangue: `"$nom`""
        $contenu = $contenu -replace 'voix\s*:\s*["'']it-IT["'']', "voix: `"$voix`""
        $contenu = $contenu -replace 'it-IT', $voix

        Set-Content $dst $contenu -Encoding UTF8 -NoNewline
        Write-Host "OK : '$id\$f' généré et nettoyé." -ForegroundColor Green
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

# 3. Fiche d'exercices de départ (ne remplace pas si elle existe déjà)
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
  "placeholder": "Écris ta réponse en $nom...",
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
    Write-Host "OK : '$id\fiches\01-bases_A1.json' créée." -ForegroundColor Green
}

# 4. Dictionnaire de départ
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
      "note": "Première entrée du dictionnaire $nom : ajoute tes mots via l'onglet Dictionnaire ou l'IA."
    }
  ]
}
"@ | Set-Content $dico -Encoding UTF8
    Write-Host "OK : '$id\fiches\dictionnaire.json' créé." -ForegroundColor Green
}

# 5. Catalogue de la langue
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
    $liste = @(Get-Content $languesJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json)
    if (-not ($liste | Where-Object { $_.id -eq $id })) {
        $nouvelle = [PSCustomObject]@{
            id      = $id
            nom     = $nom
            drapeau = $drapeau
            couleur = $couleur
            dossier = "$id/"
            desc    = "Dictionnaire, grammaire, quiz, écoute"
        }
        $liste = @($liste) + $nouvelle
        $liste | ConvertTo-Json -Depth 4 | Set-Content $languesJsonPath -Encoding UTF8
        Write-Host "OK : $drapeau $nom ajouté dans langues.json (source unique)." -ForegroundColor Green
    } else {
        Write-Host "Info : '$id' est déjà présent dans langues.json." -ForegroundColor Yellow
    }
}

Write-Host ""
$push = Read-Host "Envoyer automatiquement sur GitHub maintenant ? (o/n)"
if ($push -eq "o" -or $push -eq "O") {
    git add -A
    git commit -m "ajout/maj generique langue : $id ($nom)"
    git push
    Write-Host "OK : $drapeau $nom est sur GitHub ! (Attends ~30s puis Ctrl+Shift+R)" -ForegroundColor Green
}

$dstIndex = Join-Path $dossier "index.html"
if (Test-Path $dstIndex) {
    $idxHtml = Get-Content $dstIndex -Raw -Encoding UTF8
    if ($idxHtml -notmatch 'rel="icon"' -and $idxHtml -match '(?i)</head>') {
        $idxHtml = [regex]::Replace($idxHtml, '(?i)</head>', "    <link rel=`"icon`" href=`"data:,`">`r`n</head>", 1)
        [System.IO.File]::WriteAllText((Resolve-Path $dstIndex), $idxHtml, (New-Object System.Text.UTF8Encoding($false)))
    }
}