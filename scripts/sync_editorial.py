"""Synchronize the reviewed editorial snapshot with the Radar Cruzado API."""
import json
import os
import pathlib
import urllib.error
import urllib.request
from review_news import validate_reviews

root = pathlib.Path(__file__).resolve().parents[1]

radar_url = os.environ["RADAR_URL"].rstrip("/")
token = os.environ["EDITOR_TOKEN"]
user_agent = "RadarCruzado/0.1 (+https://github.com/Felipe-M-dev/radar-cruzado)"

data = json.loads(
    (root / "data/editorial.json").read_text(encoding="utf-8")
)

body = {
    key: data[key]
    for key in ("editorial_at", "players", "events", "news", "needs")
}
reviews_path = root / "data/news_reviews.json"
if reviews_path.exists():
    body["news_reviews"] = json.loads(reviews_path.read_text(encoding="utf-8"))
    validate_reviews(body["news_reviews"])
if len(json.dumps(body, ensure_ascii=False).encode("utf-8")) > 300000:
    raise SystemExit("Editorial payload (including reviews) exceeds 300 KB")



def execute(request, label):
    print(f"=== {label} ===", flush=True)

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            print(f"HTTP: {response.status}")
            print(response.read().decode("utf-8"))
            return True

    except urllib.error.HTTPError as error:
        print(f"HTTP: {error.code}")
        print(f"Server: {error.headers.get('Server')}")
        print(f"CF-Ray: {error.headers.get('CF-Ray')}")
        print(f"Content-Type: {error.headers.get('Content-Type')}")
        detail = error.read(1500).decode("utf-8", errors="replace")
        print(detail.replace(token, "[REDACTED]"))
        return False

    except urllib.error.URLError as error:
        print(f"Connection error: {error.reason}")
        return False


health_request = urllib.request.Request(
    radar_url + "/api/health",
    headers={"User-Agent": user_agent}
)

if not execute(health_request, "HEALTH CHECK"):
    raise SystemExit(1)

editorial_request = urllib.request.Request(
    radar_url + "/api/editorial",
    data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
    headers={
        "User-Agent": user_agent,
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
    }
)

if not execute(editorial_request, "EDITORIAL SYNC"):
    raise SystemExit(1)
