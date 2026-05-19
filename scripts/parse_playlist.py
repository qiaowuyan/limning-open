import urllib.request
import json
from datetime import datetime

playlist_id = "12198080444"
url = f"http://localhost:3000/playlist/track/all?id={playlist_id}&limit=200"

with urllib.request.urlopen(url) as resp:
    data = json.load(resp)

songs = data.get("songs", [])
print(f"共 {len(songs)} 首歌\n")
print(f"{'#':<4} {'歌名':<25} {'专辑':<25} {'时长':<8} {'热度':<6} {'年份'}")
print("-" * 85)

for i, s in enumerate(songs, 1):
    name = s["name"]
    album = s["al"]["name"] if s.get("al") else ""
    dt_ms = s.get("dt", 0)
    mins, secs = divmod(dt_ms // 1000, 60)
    duration = f"{mins}:{secs:02d}"
    pop = s.get("pop", 0)
    pub_ts = s.get("publishTime", 0)
    year = datetime.fromtimestamp(pub_ts / 1000).year if pub_ts else "?"
    print(f"{i:<4} {name:<25} {album:<25} {duration:<8} {pop:<6} {year}")
