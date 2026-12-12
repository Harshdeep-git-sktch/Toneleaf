"""Package only the portable app and reviewed resources. Never bundle the database."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
FILES = """
.gitignore README.md run.mjs run.py bundle.py requirements.txt Toneleaf.ipynb
app/screen.html app/api/vault/route.ts db/schema.ts lib/local.mjs lib/vault.mjs
ml/train.py ml/multilingual.py ml/chat.py
public/assets/logo.svg public/assets/moods.svg public/assets/inter.woff2 public/assets/inter-license.txt
public/account.mjs public/app.mjs public/chat.mjs public/crypto.mjs public/engine.mjs
public/icons.mjs public/indic.mjs public/report.mjs public/style.css
public/model.json public/indic.json public/report.json public/indic-report.json public/assistant.json
public/sample-feedback.csv public/multilingual.csv
tests/reference.json tests/indic-reference.json tests/test.mjs tests/plus.mjs
""".split()

def bundle():
    files = FILES + [str(p.relative_to(ROOT)) for p in sorted((ROOT/"drizzle").glob("*.sql"))]
    dest = ROOT / "public" / "Toneleaf-source.zip"
    with ZipFile(dest, "w", ZIP_DEFLATED, compresslevel=9) as out:
        for item in files:
            out.write(ROOT / item, "Toneleaf/" + Path(item).as_posix())
    print("Source archive ready", len(files), "files")

if __name__ == "__main__":
    bundle()
