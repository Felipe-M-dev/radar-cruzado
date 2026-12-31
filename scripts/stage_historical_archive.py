"""Stage the verified normalized historical reference as static assets; no deployment."""
import argparse
import json
from pathlib import Path
import re
import shutil
import tempfile

from import_historical_archive import verify, ROOT, SCHEMA, require

ALLOWED = re.compile(r'(?:index|catalog|sources)\.json|seasons/20(?:1[89]|2[0-6])(?:-players)?\.json|details/20(?:1[89]|2[0-6])/[1-9][0-9]*\.json|profiles/(?:0[0-9]|[12][0-9]|3[01])\.json')


def stage(source, destination):
    source = Path(source).resolve()
    destination = Path(destination).absolute()
    require(not destination.exists() and not destination.is_symlink(), 'Destino ya existe; no se sobrescribe')
    count, size = verify(source)
    manifest = json.loads((source / 'manifest.json').read_bytes())
    require(manifest['schemaVersion'] == SCHEMA, 'Manifest incompatible')
    require(all(ALLOWED.fullmatch(path) for path in manifest['files']), 'Archivo fuera del alcance público')
    require(not any(p.is_symlink() for p in source.rglob('*')), 'No se admiten enlaces simbólicos')
    require(all(path in manifest['files'] for path in ('index.json', 'catalog.json')), 'Índice o catálogo ausente')
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp = Path(tempfile.mkdtemp(prefix='.dc-history-', dir=destination.parent))
    try:
        for relative in [*manifest['files'], 'manifest.json']:
            p = temp / relative
            p.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source / relative, p)
        require(verify(temp) == (count, size), 'Copia no coincide con el origen')
        require(not destination.exists(), 'Destino ya existe; no se sobrescribe')
        temp.rename(destination)
    finally:
        if temp.exists():
            shutil.rmtree(temp)
    return count, size


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source', type=Path)
    args = p.parse_args()
    destination = ROOT / 'public' / 'historical-data'
    count, size = stage(args.source, destination)
    print(f'Archivos preparados: {count} + manifest | Bytes: {size} | Ruta: {destination}')
    print('No se ha desplegado ni realizado ninguna consulta API.')


if __name__ == '__main__':
    main()
