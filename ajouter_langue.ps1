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

Write-Host "=== Ajout rapide d'une langue dans Langues_DG ===" -ForegroundColor Cyan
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

$dossier = Join-Path $PSScriptRoot $id
$dossierFiches = Join-Path $dossier "fiches"

if (Test-Path $dossier) {
    Write-Host "ATTENTION : le dossier '$id' existe déjà !" -ForegroundColor Yellow
} else {
    New-Item -ItemType Directory -Path $dossierFiches -Force | Out-Null
    Write-Host "OK : dossier '$id\fiches' créé." -ForegroundColor Green
}

$modele = Join-Path $PSScriptRoot "italien\index.html"
$cibleIndex = Join-Path $dossier "index.html"
if ((Test-Path $modele) -and (-not (Test-Path $cibleIndex))) {
    $html = Get-Content $modele -Raw -Encoding UTF8
    $html = $html -replace 'langue\s*:\s*"[^"]+"', "langue: `"$codeLangue`""
    $html = $html -replace 'nomLangue\s*:\s*"[^"]+"', "nomLangue: `"$nom`""
    Set-Content $cibleIndex $html -Encoding UTF8 -NoNewline
    Write-Host "OK : '$id\index.html' généré depuis italien\index.html." -ForegroundColor Green
}

$fiche01 = Join-Path $dossierFiches "01-bases_A1.json"
if (-not (Test-Path $fiche01)) {
    $contenuFiche = @"
{
  "id": "${id}_bases_A1",
  "activite": "grammaire",
  "niveau": "A1",
  "theme": "Bases (A1)",
  "themeOrdre": 1,
  "ordre": 1,
  "titre": "Premiers pas",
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
"@
    Set-Content $fiche01 $contenuFiche -Encoding UTF8
    Write-Host "OK : fiche de départ '01-bases_A1.json' créée." -ForegroundColor Green
}

Write-Host ""
Write-Host "Entrée à ajouter dans le tableau 'catalogue' de index.html :" -ForegroundColor Cyan
Write-Host "{ id: `"$id`", nom: `"$nom`", drapeau: `"$drapeau`", dossier: `"$id`" }," -ForegroundColor White
Write-Host ""

$push = Read-Host "Veux-tu faire git add / commit / push maintenant ? (o/n)"
if ($push -eq "o" -or $push -eq "O") {
    git add -A
    git commit -m "ajout langue : $id ($nom)"
    git push
    Write-Host "OK : envoyé sur GitHub !" -ForegroundColor Green
}
