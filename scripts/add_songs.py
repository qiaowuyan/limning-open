import urllib.request
import urllib.parse
import json
from datetime import datetime

TO_ADD = [
    ("慢慢喜欢你", "莫文蔚"),
    ("遥远的歌", "刘惜君"),
    ("聊聊", "周深"),
    ("能解答一切的答案", "周深"),
    ("拙慕", "周深"),
    ("风景", "周深"),
]

def search_song(name, artist):
    q = urllib.parse.quote(f"{name} {artist}")
    url = f"http://localhost:3000/search?keywords={q}&limit=5"
    with urllib.request.urlopen(url) as resp:
        data = json.load(resp)
    songs = data.get("result", {}).get("songs", [])
    for s in songs:
        s_artists = [a["name"] for a in s.get("artists", [])]
        if artist in s_artists and s["name"] == name:
            return s
        if artist in s_artists and name in s["name"]:
            return s
    return songs[0] if songs else None

def parse_song(s):
    pub = s.get("publishTime") or s.get("album", {}).get("publishTime") or 0
    return {
        "id":       s["id"],
        "name":     s["name"],
        "artists":  [a["name"] for a in s.get("artists", [])],
        "album":    s.get("album", {}).get("name", ""),
        "duration": s.get("duration", 0) // 1000,
        "pop":      s.get("popularity", 0),
        "year":     datetime.fromtimestamp(pub / 1000).year if pub else None,
        "alias":    s.get("alias", []),
    }

with open("songs.json", encoding="utf-8") as f:
    songs = json.load(f)
existing_ids = {s["id"] for s in songs}

print("搜索并添加歌曲...\n")
added = []
for name, artist in TO_ADD:
    result = search_song(name, artist)
    if not result:
        print(f"  ✗ 未找到：{name} - {artist}")
        continue
    song = parse_song(result)
    if song["id"] in existing_ids:
        print(f"  = 已存在：{song['name']} - {', '.join(song['artists'])}")
        continue
    songs.append(song)
    existing_ids.add(song["id"])
    added.append(song)
    print(f"  ✓ 添加：{song['name']} - {', '.join(song['artists'])}（{song['year']}）")

with open("songs.json", "w", encoding="utf-8") as f:
    json.dump(songs, f, ensure_ascii=False, indent=2)

print(f"\n新增 {len(added)} 首，songs.json 现共 {len(songs)} 首")
