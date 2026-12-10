import re, os, io

src = io.open("original.html", encoding="utf-8").read()

os.makedirs("game/css", exist_ok=True)
os.makedirs("game/js", exist_ok=True)

# Extract the <style> block
style = re.search(r"<style>(.*?)</style>", src, re.S).group(1)
io.open("game/css/styles.css", "w", encoding="utf-8").write(style.strip() + "\n")

# Extract inline <script> blocks (no src attribute)
names = [
    "00-boot", "01-state", "02-audio", "03-world", "04-vehicles",
    "05-character", "06-pedestrians", "07-autorigger", "08-animator",
    "09-rigstudio", "10-mocapstudio", "11-controls", "12-main",
]
blocks = re.findall(r"<script>(.*?)</script>", src, re.S)
print("inline scripts found:", len(blocks))
assert len(blocks) == len(names), "unexpected script count"
for name, body in zip(names, blocks):
    # de-indent 4 spaces
    lines = [l[4:] if l.startswith("    ") else l for l in body.strip("\n").split("\n")]
    io.open("game/js/%s.js" % name, "w", encoding="utf-8").write("\n".join(lines) + "\n")

print("done")
