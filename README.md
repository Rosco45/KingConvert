# KingConvert

**« Tous vos documents. Un seul convertisseur. »**

KingConvert est une application web locale, gratuite et hors-ligne de conversion, manipulation et vérification de documents bureautiques. Tous les traitements sont exécutés localement sur votre machine (`http://localhost:8000`) sans aucun envoi vers un serveur externe.

---

## Fonctionnalités principales

### 1. Conversions prises en charge
- **Word / Texte** : `DOCX → PDF`, `DOC → PDF`, `ODT → PDF`, `RTF → PDF`, `DOCX → TXT`, `DOCX → HTML`, `ODT → DOCX`, `DOCX → ODT`
- **Excel / Tableurs** : `XLSX → PDF`, `XLS → PDF`, `ODS → PDF`, `XLSX → CSV`, `XLSX → ODS`, `ODS → XLSX`
- **PowerPoint** : `PPTX → PDF`, `PPT → PDF`, `ODP → PDF`, `PPTX → ODP`
- **PDF** : `PDF → PNG`, `PDF → JPG`, `PDF → TXT`, `PDF → DOCX` (avec avertissement sur la mise en page)
- **Images** : `JPG → PDF`, `PNG → PDF`, `WEBP → PDF`, `TIFF → PDF`

### 2. Boîte à outils PDF complète
- Fusionner plusieurs PDF (avec sélection visuelle des pages)
- Diviser un PDF (par plages, toutes les N pages ou page par page)
- Extraire / Supprimer / Réorganiser / Pivoter des pages
- Ajouter une numérotation de pages
- Ajouter un filigrane texte
- Compresser un PDF (Ghostscript + PyMuPDF)
- Extraire le texte et convertir en images

### 3. Stickers WhatsApp (images & vidéos)
- **Images fixes** (`PNG`, `JPG`, `WEBP`, `TIFF`) → **WebP 512×512 px** (≤ 100 Ko)
- **Vidéos & GIF animés** (`MP4`, `WEBM`, `MOV`, `AVI`, `MKV`, `GIF`) → **WebP animé 512×512 px** (≤ 10 s, ≤ 500 Ko)
- Cadrage **Adapter (fond transparent)** ou **Recadrer au carré**, découpage temporel et aperçu sur damier de transparence.

### 4. Pipeline de fiabilité en 5 étapes
1. **Validation** : signature binaire réelle, intégrité structurelle, refus des fichiers vides/corrompus/protégés.
2. **Préparation** : espace temporaire isolé par tâche, préservation de l'original.
3. **Conversion** : moteur adapté (LibreOffice Headless avec profil isolé, PyMuPDF, Pillow, Ghostscript, FFmpeg).
4. **Validation du résultat** : existence, taille > 0, format conforme, ouverture par le moteur cible.
5. **Contrôle du rendu** : aperçu de page, dimensions, comparaison du nombre de pages.

---

## Prérequis système (Ubuntu / Linux)

- **Python** 3.10+
- **Node.js** 18+ et **npm**
- **LibreOffice** (`sudo apt install libreoffice`)
- **Ghostscript** (`sudo apt install ghostscript`, recommandé pour la compression PDF)
- **FFmpeg** (`sudo apt install ffmpeg`, requis pour les stickers WhatsApp animés)

---

## Installation et démarrage rapide

```bash
git clone <URL_DU_DEPOT>
cd KingConvert
chmod +x start.sh
./start.sh
```

Puis ouvrez votre navigateur sur :
**http://localhost:8000**

Options disponibles :
- `./start.sh --lan` : rend l'application accessible depuis d'autres appareils sur le même réseau local (`0.0.0.0:8000`).
- `./start.sh --rebuild` : force la reconstruction du frontend React.

*(Optionnel) Copiez `.env.example` vers `.env` si vous souhaitez personnaliser la configuration par défaut.*

---

## Exécution des tests automatisés

```bash
cd KingConvert
.venv/bin/pytest -v backend/tests/test_kingconvert.py
```
