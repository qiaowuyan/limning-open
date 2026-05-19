import urllib.request
import json
from datetime import datetime

PLAYLISTS = {
    "深深的歌":     "12198080444",
    "上海演唱会":   "13727505202",
    "广州演唱会":   "17909942264",
}

def fetch_playlist(name, pid):
    url = f"http://localhost:3000/playlist/track/all?id={pid}&limit=500"
    with urllib.request.urlopen(url) as resp:
        data = json.load(resp)
    songs = data.get("songs", [])
    print(f"  {name}: {len(songs)} 首")
    return songs

def parse_song(s):
    return {
        "id":       s["id"],
        "name":     s["name"],
        "artists":  [a["name"] for a in s.get("ar", [])],
        "album":    s["al"]["name"] if s.get("al") else "",
        "duration": s.get("dt", 0) // 1000,
        "pop":      s.get("pop", 0),
        "year":     datetime.fromtimestamp(s["publishTime"] / 1000).year
                    if s.get("publishTime") else None,
        "alias":    s.get("alia", []),
    }

print("拉取歌单...")
seen = {}
for name, pid in PLAYLISTS.items():
    for s in fetch_playlist(name, pid):
        if s["id"] not in seen:
            seen[s["id"]] = parse_song(s)

songs = list(seen.values())
songs.sort(key=lambda x: (-x["pop"], x["name"]))

with open("songs.json", "w", encoding="utf-8") as f:
    json.dump(songs, f, ensure_ascii=False, indent=2)

print(f"\n合并去重后：{len(songs)} 首")
print("已保存到 songs.json")

# 简单统计
years = [s["year"] for s in songs if s["year"]]
print(f"年份跨度：{min(years)} - {max(years)}")
print(f"热度100分：{sum(1 for s in songs if s['pop']==100)} 首")
