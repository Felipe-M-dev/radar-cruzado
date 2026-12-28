"""Generate deployment-only absolute SEO metadata from the existing RADAR_URL variable."""
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
import re

START = "<!-- site-metadata:start -->"
END = "<!-- site-metadata:end -->"


def public_origin(value):
    parsed = urlsplit(value.strip())
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or
            parsed.password or parsed.port is not None or parsed.path not in ("", "/") or
            parsed.query or parsed.fragment or not re.fullmatch(r"[a-zA-Z0-9.-]+", parsed.hostname) or
            "." not in parsed.hostname):
        raise ValueError("RADAR_URL debe ser una URL HTTPS de origen, sin ruta ni credenciales")
    return f"https://{parsed.hostname.lower()}/"


def render_metadata(html, base):
    if html.count(START) != 1 or html.count(END) != 1 or html.index(START) >= html.index(END):
        raise ValueError("Marcadores SEO no encontrados o duplicados")
    origin = escape(base, quote=True)
    image = escape(base + "social-card.png", quote=True)
    block = f'''{START}
  <link rel="canonical" href="{origin}">
  <meta property="og:url" content="{origin}">
  <meta property="og:image" content="{image}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Datos Cruzados · Fútbol UC, datos y análisis">
  <meta name="twitter:image" content="{image}">
  {END}'''
    return html[:html.index(START)] + block + html[html.index(END)+len(END):]


def write_site_metadata(public_dir, value):
    public = Path(public_dir)
    base = public_origin(value)
    index = public / "index.html"
    html = render_metadata(index.read_text(encoding="utf-8"), base)
    sitemap = ('<?xml version="1.0" encoding="UTF-8"?>\n'
               '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
               f'  <url><loc>{escape(base)}</loc></url>\n'
               '</urlset>\n')
    robots = (public / "robots.txt").read_text(encoding="utf-8")
    robots = "\n".join(line for line in robots.splitlines() if not line.lower().startswith("sitemap:")).rstrip()
    # Write only the deploy checkout; no hash routes or invented domains.
    index.write_text(html, encoding="utf-8", newline="\n")
    (public / "sitemap.xml").write_text(sitemap, encoding="utf-8", newline="\n")
    (public / "robots.txt").write_text(robots + "\nSitemap: " + base + "sitemap.xml\n", encoding="utf-8", newline="\n")
