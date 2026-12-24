#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

HOST="127.0.0.1"
REBUILD=0
for arg in "$@"; do
  case "$arg" in
    --lan)
      HOST="0.0.0.0"
      ;;
    --rebuild)
      REBUILD=1
      ;;
    *)
      echo "[ATTENTION] Option inconnue : $arg"
      ;;
  esac
done

echo "=============================================="
echo "  KingConvert — Tous vos documents."
echo "  Un seul convertisseur. (100% Local)"
echo "=============================================="

# 1. Vérifier Python
if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERREUR] Python 3 est requis mais introuvable."
  exit 1
fi

# 2. Vérifier / créer l'environnement virtuel et les dépendances Python
if [ ! -d ".venv" ]; then
  echo "[INFO] Création de l'environnement virtuel Python..."
  if command -v uv >/dev/null 2>&1; then
    uv venv --python 3.11 .venv || uv venv .venv
  elif [ -x "$HOME/.hermes/bin/uv" ]; then
    "$HOME/.hermes/bin/uv" venv --python 3.11 .venv || "$HOME/.hermes/bin/uv" venv .venv
  else
    python3 -m venv .venv
  fi
fi

VENV_PY="$PROJECT_DIR/.venv/bin/python"
if ! "$VENV_PY" -c "import fastapi, uvicorn, fitz, docx, openpyxl, pptx, PIL" >/dev/null 2>&1; then
  echo "[INFO] Installation des dépendances Python..."
  if command -v uv >/dev/null 2>&1; then
    uv pip install --python "$VENV_PY" -r requirements.txt
  elif [ -x "$HOME/.hermes/bin/uv" ]; then
    "$HOME/.hermes/bin/uv" pip install --python "$VENV_PY" -r requirements.txt
  else
    "$PROJECT_DIR/.venv/bin/pip" install -r requirements.txt
  fi
fi

# 3. Vérifier LibreOffice
if command -v soffice >/dev/null 2>&1 || command -v libreoffice >/dev/null 2>&1; then
  LO_VER=$(soffice --version 2>/dev/null || libreoffice --version 2>/dev/null || echo "installé")
  echo "[OK] LibreOffice détecté : $LO_VER"
else
  echo "[ATTENTION] LibreOffice n'est pas installé. Les conversions Word/Excel/PowerPoint nécessitent LibreOffice (sudo apt install libreoffice)."
fi

# 4. Vérifier Ghostscript (optionnel)
if command -v gs >/dev/null 2>&1; then
  echo "[OK] Ghostscript détecté : $(gs --version)"
else
  echo "[INFO] Ghostscript non détecté (compression PDF via PyMuPDF uniquement)."
fi

# 5. Vérifier les dépendances frontend & construire si nécessaire
if [ ! -d "frontend/node_modules" ]; then
  echo "[INFO] Installation des dépendances frontend..."
  (cd frontend && npm install)
fi

if [ ! -f "frontend/dist/index.html" ] || [ "$REBUILD" -eq 1 ]; then
  echo "[INFO] Construction de l'interface React..."
  (cd frontend && npm run build)
fi

# 6 & 7. Démarrer FastAPI et servir l'interface web
echo ""
echo "[OK] KingConvert est prêt !"
echo "     Ouvrez votre navigateur à l'adresse :"
echo "     👉 http://localhost:8000"
if [ "$HOST" = "0.0.0.0" ]; then
  LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || true)
  if [ -n "$LAN_IP" ]; then
    echo "     👉 http://${LAN_IP}:8000 (réseau local)"
  else
    echo "     👉 http://<VOTRE_IP_LOCALE>:8000 (réseau local)"
  fi
  echo "     [INFO] Mode --lan actif : accessible depuis les appareils du réseau local."
fi
echo ""
exec "$VENV_PY" -m uvicorn backend.main:app --host "$HOST" --port 8000
