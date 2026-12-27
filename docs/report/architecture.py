from PIL import Image, ImageDraw, ImageFont

S = 2
W, H = 1500, 625
INK = (17, 17, 17)
MUTED = (110, 110, 110)
FILL = (255, 255, 255)
SOFT = (244, 244, 244)
LINE = (17, 17, 17)
BORDER = (150, 150, 150)

REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def font(path, size):
    return ImageFont.truetype(path, size * S)

img = Image.new("RGB", (W * S, H * S), FILL)
d = ImageDraw.Draw(img)

def box(x1, y1, x2, y2, lines, fill=FILL, radius=10, border=BORDER, width=2, pad=10):
    d.rounded_rectangle([x1 * S, y1 * S, x2 * S, y2 * S], radius=radius * S, fill=fill, outline=border, width=width * S)
    total = 0
    sizes = []
    for i, (text, kind) in enumerate(lines):
        f = font(BOLD if kind == "b" else REG, 15 if kind == "b" else 13)
        sizes.append((text, f))
        total += (19 if kind == "b" else 17) * S
    y = (y1 + y2) / 2 * S - total / 2
    for text, f in sizes:
        w = d.textlength(text, font=f)
        d.text(((x1 + x2) / 2 * S - w / 2, y), text, font=f, fill=INK)
        y += (19 if f.size > 13 * S else 17) * S

def arrow(points, dashed=False, both=False):
    pts = [(p[0] * S, p[1] * S) for p in points]
    if dashed:
        for i in range(len(pts) - 1):
            (x1, y1), (x2, y2) = pts[i], pts[i + 1]
            dist = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
            n = max(1, int(dist / (12 * S)))
            for k in range(n):
                a = k / n
                b = (k + 0.55) / n
                d.line([(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a), (x1 + (x2 - x1) * b, y1 + (y2 - y1) * b)], fill=LINE, width=2 * S)
    else:
        d.line(pts, fill=LINE, width=2 * S, joint="curve")
    def head(p_from, p_to):
        x1, y1 = p_from
        x2, y2 = p_to
        L = 11 * S
        w = 5 * S
        dx, dy = x2 - x1, y2 - y1
        n = (dx * dx + dy * dy) ** 0.5
        ux, uy = dx / n, dy / n
        d.polygon([(x2, y2), (x2 - ux * L - uy * w, y2 - uy * L + ux * w), (x2 - ux * L + uy * w, y2 - uy * L - ux * w)], fill=LINE)
    head(pts[-2], pts[-1])
    if both:
        head(pts[1], pts[0])

def label(x, y, text, anchor="mm"):
    f = font(REG, 12)
    w = d.textlength(text, font=f)
    h = 16 * S
    px = x * S
    if anchor == "mm":
        px -= w / 2
    d.rectangle([px - 4 * S, y * S - h / 2, px + w + 4 * S, y * S + h / 2], fill=FILL)
    d.text((px, y * S - h / 2 + 1 * S), text, font=f, fill=MUTED)

box(30, 40, 300, 130, [("Angular 20 app", "b"), ("rider + driver", ""), ("English + Arabic (RTL), dark + light", "")], fill=SOFT)
box(30, 170, 300, 240, [("API Gateway  :8888", "b"), ("routing, JWT check, rate limits", "")])
box(30, 280, 155, 345, [("Eureka  :8761", "b"), ("discovery", "")])
box(175, 280, 300, 345, [("Config  :8889", "b"), ("config-repo", "")])

d.rounded_rectangle([355 * S, 40 * S, 1015 * S, 430 * S], radius=14 * S, outline=BORDER, width=2 * S, fill=FILL)
d.text((372 * S, 52 * S), "Services  ·  Spring Boot 3  ·  Java 21", font=font(BOLD, 13), fill=INK)

services = [
    ("auth  :8081", "accounts, OTP, Google, JWT,\npassword reset, profiles"),
    ("user  :8082", "roles, vehicles,\ndriver profiles"),
    ("ride  :8083", "lifecycle, dispatch,\nfare offers, breadcrumbs"),
    ("location  :8084", "positions, geospatial\nqueries"),
    ("pricing  :8085", "fares per vehicle type,\npromos, surge"),
    ("payment  :8086", "payments, receipts,\nStripe gateway, earnings"),
    ("rating  :8088", "ride ratings,\ndriver averages"),
    ("map  :8089", "routing, place search"),
    ("notification  :8090", "in-app, websocket,\nemail"),
]
cw, ch = 200, 100
for i, (title, body) in enumerate(services):
    col, row = i % 3, i // 3
    x1 = 375 + col * (cw + 18)
    y1 = 80 + row * (ch + 20)
    lines = [(title, "b")] + [(l, "") for l in body.split("\n")]
    box(x1, y1, x1 + cw, y1 + ch, lines)

box(1110, 40, 1460, 150, [("PostgreSQL", "b"), ("7 databases, 17 tables", ""), ("15 Flyway migrations", "")])
box(1110, 180, 1460, 250, [("MongoDB", "b"), ("location_db, 2dsphere index", "")])
box(1110, 280, 1460, 350, [("Redis", "b"), ("token checks, caches, rate limits", "")])
box(1110, 380, 1460, 470, [("Kafka", "b"), ("ride-events, payment-events", "")])
box(1110, 500, 1460, 590, [("External", "b"), ("OpenStreetMap, OSRM, Nominatim", ""), ("Stripe (optional), SMTP", "")], fill=SOFT)

arrow([(165, 130), (165, 170)])
arrow([(300, 205), (355, 205)])
label(327, 192, "HTTP")

arrow([(90, 240), (90, 280)], dashed=True)
label(90, 262, "lookup")
arrow([(237, 240), (237, 280)], dashed=True)
label(237, 262, "config")

arrow([(1015, 95), (1110, 95)])
label(1062, 82, "own schema")
arrow([(1015, 215), (1110, 215)])
label(1062, 202, "location")
arrow([(1015, 315), (1110, 315)])
label(1062, 302, "caches")
arrow([(1015, 425), (1110, 425)], both=True)
label(1062, 412, "events")
arrow([(1285, 470), (1285, 500)], dashed=True, both=True)
label(1285, 485, "HTTPS")

img.save("architecture.png")
print("wrote architecture.png", img.size)
