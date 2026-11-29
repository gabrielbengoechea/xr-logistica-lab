"""Exporta los datos de la API y los pilotos WebXR como archivos para el sitio estático del tablero (GitHub Pages).

Uso (desde la raíz del repositorio, después de `npm run build` en web-dashboard):

    python3 backend/tools/exportar_sitio.py web-dashboard/dist

Escribe en el destino:

- `datos/manifest.json`: la misma respuesta de `GET /api/v1/models/manifest`;
- `datos/inventario.json` y `datos/inventario-<zona>.json`: `GET /api/v1/inventory`, completo y por zona;
- `models/...`: los archivos que nombra el manifest (glb, usdz, fbx y blend);
- `pilotos/...`: los pilotos WebXR (juegos, scripts, íconos y modelos para la web), sin las fuentes de Blender.

Usa la app real con TestClient, así el sitio muestra exactamente lo que serviría el backend.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import tempfile
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "backend"))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402


def slug_zona(zona: str) -> str:
    """Igual que `slugZona` de web-dashboard/src/lib/api.ts: "Pañol" → "panol"."""
    sin_tildes = "".join(c for c in unicodedata.normalize("NFD", zona) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", sin_tildes.lower()).strip("-")


def escribir(destino: Path, datos: object) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


# Lo que no se publica de pilotos/: fuentes de Blender, scripts de generación, pruebas y formatos de intercambio.
EXCLUIR_PILOTOS = {"fuente", "herramientas", "pruebas"}
EXTENSIONES_FUERA = {".blend", ".blend1", ".fbx", ".py"}


def exportar_pilotos(origen: Path, destino: Path) -> int:
    """Copia los pilotos WebXR al sitio y devuelve los bytes copiados. Los .glb completos quedan afuera si hay _web.glb."""
    if not origen.is_dir():
        return 0
    copiados = 0
    for ruta in sorted(origen.rglob("*")):
        rel = ruta.relative_to(origen)
        if not ruta.is_file() or EXCLUIR_PILOTOS & set(rel.parts) or ruta.suffix.lower() in EXTENSIONES_FUERA:
            continue
        if ruta.suffix == ".glb" and not ruta.stem.endswith("_web") and ruta.with_name(f"{ruta.stem}_web.glb").is_file():
            continue
        final = destino / rel
        final.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ruta, final)
        copiados += final.stat().st_size
    return copiados


def exportar(destino: Path) -> tuple[int, int]:
    """Devuelve (activos, bytes de modelos copiados)."""
    with tempfile.TemporaryDirectory() as tmp:
        settings = Settings(db_path=Path(tmp) / "exportar.db")
        with TestClient(create_app(settings)) as cliente:
            manifest = cliente.get("/api/v1/models/manifest").json()
            inventario = cliente.get("/api/v1/inventory").json()
            por_zona = {z: cliente.get("/api/v1/inventory", params={"zone": z}).json() for z in inventario["zones"]}

    escribir(destino / "datos" / "manifest.json", manifest)
    escribir(destino / "datos" / "inventario.json", inventario)
    for zona, datos in por_zona.items():
        escribir(destino / "datos" / f"inventario-{slug_zona(zona)}.json", datos)

    # Primero los pilotos: ya traen los modelos que el manifest nombra en /pilotos/
    copiados = exportar_pilotos(settings.models_dir.parent / "pilotos", destino / "pilotos")
    for activo in manifest["assets"]:
        for url in activo["urls"].values():
            if not url:
                continue
            if url.startswith("/pilotos/"):
                relativo = url.removeprefix("/pilotos/")
                origen = settings.models_dir.parent / "pilotos" / relativo
                final = destino / "pilotos" / relativo
            else:
                relativo = url.removeprefix("/models/")
                origen = settings.models_dir / relativo
                final = destino / "models" / relativo
            if final.is_file():
                continue
            final.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(origen, final)
            copiados += final.stat().st_size
    # GitHub Pages no tiene que procesar el sitio con Jekyll.
    (destino / ".nojekyll").write_text("", encoding="utf-8")
    return len(manifest["assets"]), copiados


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("destino", type=Path, help="Carpeta del sitio compilado (web-dashboard/dist)")
    args = parser.parse_args()
    activos, copiados = exportar(args.destino)
    print(f"{activos} activos y {copiados / 1e6:.1f} MB de modelos y pilotos en {args.destino}")


if __name__ == "__main__":
    main()
